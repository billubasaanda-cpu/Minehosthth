import crypto from 'node:crypto';
import express, { type Request, type Response } from 'express';
import { GitHubApiError, GitHubClient, type GitHubJobSummary, type GitHubWorkflowRunSummary } from '../lib/githubClient';
import {
  CURATED_PLUGINS,
  GITHUB_ACTIONS_HARD_LIMIT_MINUTES,
  SAFE_MAX_SESSION_MINUTES,
  SUPPORTED_MC_VERSIONS,
  computeSessionTiming,
  createDefaultServerConfig,
  generateAllServerFiles,
  validateServerConfig,
  type MineHostServerConfig,
} from '../lib/minecraftGenerator';
import {
  APK_ARTIFACT_NAME,
  APK_RELEASE_TAG,
  APK_WORKFLOW_FILENAME,
  generateAndroidApkFiles,
} from '../lib/apkBuilderGenerator';
import {
  analyzeServerPerformance,
  applyOptimizationPatch,
  computeConfigDiff,
  sanitizeLiveTelemetry,
  type LiveServerTelemetry,
  type NetworkDiagnosticsResult,
  type OptimizationBackupSnapshot,
  type OptimizationConfigPatch,
} from '../lib/performanceOptimizer';
import { runNetworkDiagnostics } from '../lib/networkDiagnostics';
import {
  collectWorkspaceAppFiles,
  summarizePublishManifest,
  validateGitBranchName,
  validatePublishTargetDir,
} from '../lib/fullAppPublisher';
import {
  SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
  consumeOAuthState,
  createOAuthState,
  deleteSession,
  getRedirectUri,
  getSession,
  isAllowedRequestOrigin,
  renderOAuthCallbackHtml,
  saveSession,
  type OAuthSessionEntry,
} from '../lib/oauthHelpers';

const GITHUB_AUTHORIZE_URL = 'https://github.com/login/oauth/authorize';
const GITHUB_TOKEN_URL = 'https://github.com/login/oauth/access_token';
const GITHUB_OAUTH_SCOPE = 'repo workflow read:user';

const BASE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/',
};

const STATE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/auth/callback',
};

interface AuthedRequest extends Request {
  ghSession?: OAuthSessionEntry;
}

export function deriveServerRuntimeStatus(
  latestRun: GitHubWorkflowRunSummary | null,
  jobs: GitHubJobSummary[],
): 'offline' | 'starting' | 'online' {
  if (!latestRun) return 'offline';
  if (latestRun.status === 'completed') return 'offline';
  if (latestRun.status === 'queued' || latestRun.status === 'waiting' || latestRun.status === 'requested' || latestRun.status === 'pending') {
    return 'starting';
  }
  if (latestRun.status === 'in_progress') {
    const runningMcStep = jobs.some((job) =>
      job.steps.some(
        (step) =>
          step.name.toLowerCase().includes('run papermc') && step.status === 'in_progress',
      ),
    );
    return runningMcStep ? 'online' : 'starting';
  }
  return 'offline';
}

export function registerMineHostRoutes(app: express.Express, github = new GitHubClient()): void {
  const isOAuthConfigured = (): boolean =>
    Boolean(process.env['GITHUB_CLIENT_ID']?.trim() && process.env['GITHUB_CLIENT_SECRET']?.trim());

  const requireOriginOnMutation = (req: Request, res: Response, next: express.NextFunction): void => {
    if (!isAllowedRequestOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Forbidden origin for authenticated mutation.' });
      return;
    }
    next();
  };

  const requireGitHubSession = (req: AuthedRequest, res: Response, next: express.NextFunction): void => {
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const session = getSession(sid);
    if (!session) {
      res.status(401).json({ error: 'GitHub account is not connected. Please connect via GitHub OAuth.' });
      return;
    }
    req.ghSession = session;
    next();
  };

  const handleRouteError = (res: Response, err: unknown): void => {
    if (err instanceof GitHubApiError) {
      const safeStatus = err.statusCode === 502 || err.statusCode === 503 || err.statusCode === 504 ? 500 : err.statusCode;
      res.status(safeStatus).json({ error: err.message });
      return;
    }
    const msg = err instanceof Error ? err.message : 'Unexpected server error.';
    res.status(400).json({ error: msg });
  };

  // --- 1. GitHub OAuth 2.0 Flow (Popup-Safe, APP_URL-Derived, Browser-Bound State) ---
  app.get('/api/auth/url', (_req, res) => {
    const clientId = process.env['GITHUB_CLIENT_ID']?.trim();
    const clientSecret = process.env['GITHUB_CLIENT_SECRET']?.trim();
    if (!clientId || !clientSecret) {
      res.status(400).json({
        error: 'GitHub OAuth is not configured yet. Add GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET in Settings > Secrets.',
        callbackUrl: getRedirectUri('/auth/callback'),
      });
      return;
    }

    const { state, nonce } = createOAuthState();
    res.cookie(STATE_COOKIE_NAME, nonce, {
      ...STATE_COOKIE_OPTIONS,
      maxAge: 10 * 60 * 1000,
    });

    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: getRedirectUri('/auth/callback'),
      response_type: 'code',
      scope: GITHUB_OAUTH_SCOPE,
      state,
    });

    res.json({ url: `${GITHUB_AUTHORIZE_URL}?${params.toString()}` });
  });

  app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
    const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
    const errorDesc = typeof req.query['error_description'] === 'string' ? req.query['error_description'] : undefined;
    const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
    const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
    const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

    res.clearCookie(STATE_COOKIE_NAME, STATE_COOKIE_OPTIONS);

    if (error || !code || !consumeOAuthState(state, stateNonce)) {
      res
        .status(400)
        .type('html')
        .send(renderOAuthCallbackHtml(false, errorDesc || error || 'Invalid or expired OAuth state.'));
      return;
    }

    try {
      const tokenResp = await fetch(GITHUB_TOKEN_URL, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': 'MineHost-GitHub',
        },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          client_id: process.env['GITHUB_CLIENT_ID']?.trim() || '',
          client_secret: process.env['GITHUB_CLIENT_SECRET']?.trim() || '',
          code,
          redirect_uri: getRedirectUri('/auth/callback'),
        }),
        signal: AbortSignal.timeout(15_000),
      });

      const tokenData = (await tokenResp.json().catch(() => ({}))) as {
        access_token?: string;
        error?: string;
        error_description?: string;
      };

      if (!tokenResp.ok || !tokenData.access_token) {
        throw new Error(tokenData.error_description || tokenData.error || 'GitHub token exchange failed.');
      }

      const user = await github.getAuthenticatedUser(tokenData.access_token);
      const sessionId = crypto.randomBytes(32).toString('hex');
      saveSession(sessionId, tokenData.access_token, user);

      res.cookie(SESSION_COOKIE_NAME, sessionId, {
        ...BASE_COOKIE_OPTIONS,
        maxAge: 7 * 24 * 60 * 60 * 1000,
      });
      res.type('html').send(renderOAuthCallbackHtml(true));
    } catch (err) {
      console.error('[MineHost GitHub] OAuth callback error:', err);
      res
        .status(500)
        .type('html')
        .send(renderOAuthCallbackHtml(false, err instanceof Error ? err.message : 'GitHub token exchange failed.'));
    }
  });

  app.get('/api/auth/status', (req, res) => {
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const session = getSession(sid);
    res.json({
      connected: Boolean(session),
      oauthConfigured: isOAuthConfigured(),
      callbackUrl: getRedirectUri('/auth/callback'),
      user: session ? session.user : null,
    });
  });

  app.post('/api/auth/logout', requireOriginOnMutation, (req, res) => {
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    deleteSession(sid);
    res.clearCookie(SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);
    res.json({ ok: true });
  });

  // --- 2. Public Metadata & Live File Generator Preview ---
  app.get('/api/meta', (_req, res) => {
    res.json({
      supportedVersions: SUPPORTED_MC_VERSIONS,
      curatedPlugins: CURATED_PLUGINS,
      defaultConfig: createDefaultServerConfig(),
      hardLimitMinutes: GITHUB_ACTIONS_HARD_LIMIT_MINUTES,
      safeMaxMinutes: SAFE_MAX_SESSION_MINUTES,
      oauthConfigured: isOAuthConfigured(),
      callbackUrl: getRedirectUri('/auth/callback'),
    });
  });

  app.post('/api/preview-files', (req, res) => {
    try {
      const config = validateServerConfig((req.body?.config ?? req.body ?? {}) as Partial<MineHostServerConfig>);
      const files = generateAllServerFiles(config);
      res.json({ config, files });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  // --- 3. Authenticated GitHub Repositories & Server Automation ---
  app.get('/api/github/repos', requireGitHubSession, async (req: AuthedRequest, res) => {
    try {
      const repos = await github.listRepositories(req.ghSession!.accessToken);
      res.json({ repos });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/github/repos', requireOriginOnMutation, requireGitHubSession, async (req: AuthedRequest, res) => {
    try {
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      const description = typeof req.body?.description === 'string' ? req.body.description.trim() : undefined;
      const isPrivate = req.body?.isPrivate !== false;
      if (!name) {
        res.status(400).json({ error: 'Repository name is required.' });
        return;
      }
      const repo = await github.createRepository(req.ghSession!.accessToken, { name, description, isPrivate });
      res.status(201).json({ repo });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.get('/api/github/repos/:owner/:repo/config', requireGitHubSession, async (req: AuthedRequest, res) => {
    try {
      const owner = String(req.params['owner'] || '');
      const repo = String(req.params['repo'] || '');
      const [configFile, workflowFile] = await Promise.all([
        github.getRepoFileText(req.ghSession!.accessToken, owner, repo, 'minehost.config.json'),
        github.getRepoFileText(req.ghSession!.accessToken, owner, repo, '.github/workflows/minehost-server.yml'),
      ]);

      let parsedConfig: MineHostServerConfig | null = null;
      if (configFile?.content) {
        try {
          parsedConfig = validateServerConfig(JSON.parse(configFile.content) as Partial<MineHostServerConfig>);
        } catch {
          parsedConfig = null;
        }
      }

      res.json({
        configExists: Boolean(parsedConfig),
        workflowDeployed: Boolean(workflowFile),
        config: parsedConfig,
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post(
    '/api/github/repos/:owner/:repo/deploy-files',
    requireOriginOnMutation,
    requireGitHubSession,
    async (req: AuthedRequest, res) => {
      try {
        const owner = String(req.params['owner'] || '');
        const repo = String(req.params['repo'] || '');
        const branch = typeof req.body?.branch === 'string' && req.body.branch.trim() ? req.body.branch.trim() : 'main';
        const config = validateServerConfig((req.body?.config ?? {}) as Partial<MineHostServerConfig>);
        const files = generateAllServerFiles(config);

        const result = await github.commitGeneratedFiles(
          req.ghSession!.accessToken,
          owner,
          repo,
          branch,
          files,
          `chore(minehost): update PaperMC ${config.mcVersion} server & GitHub Actions workflow`,
        );

        res.json({
          ok: true,
          config,
          committedPaths: result.committedPaths,
          commitCount: result.commitCount,
        });
      } catch (err) {
        handleRouteError(res, err);
      }
    },
  );

  app.get('/api/github/repos/:owner/:repo/server/status', requireGitHubSession, async (req: AuthedRequest, res) => {
    try {
      const owner = String(req.params['owner'] || '');
      const repo = String(req.params['repo'] || '');
      const maxMinutes = Number(req.query['maxMinutes']) || 330;

      const runs = await github.listServerWorkflowRuns(req.ghSession!.accessToken, owner, repo);
      const latestRun = runs[0] ?? null;
      let jobs: GitHubJobSummary[] = [];

      if (latestRun) {
        jobs = await github.getRunJobs(req.ghSession!.accessToken, owner, repo, latestRun.id).catch(() => []);
      }

      const serverStatus = deriveServerRuntimeStatus(latestRun, jobs);
      const timing =
        latestRun && serverStatus !== 'offline'
          ? computeSessionTiming(latestRun.runStartedAt || latestRun.createdAt, maxMinutes)
          : null;

      let liveConnection: {
        runId: number;
        provider: string;
        javaAddress: string;
        bedrockHost: string;
        bedrockPort: number;
        bedrockAddress: string;
        updatedAt: string;
        listeningPorts?: string;
        consoleTail?: string[];
        telemetry?: LiveServerTelemetry | null;
      } | null = null;

      if (latestRun && serverStatus !== 'offline') {
        const liveFile = await github
          .getRepoFileText(req.ghSession!.accessToken, owner, repo, 'minehost-live.json')
          .catch(() => null);
        if (liveFile?.content) {
          try {
            const parsed = JSON.parse(liveFile.content) as Record<string, unknown>;
            if (Number(parsed['runId']) === latestRun.id) {
              const consoleTail = Array.isArray(parsed['consoleTail'])
                ? parsed['consoleTail'].map((line) => String(line))
                : undefined;
              liveConnection = {
                runId: Number(parsed['runId']),
                provider: String(parsed['provider'] || ''),
                javaAddress: String(parsed['javaAddress'] || ''),
                bedrockHost: String(parsed['bedrockHost'] || ''),
                bedrockPort: Number(parsed['bedrockPort']) || 19132,
                bedrockAddress: String(parsed['bedrockAddress'] || ''),
                updatedAt: String(parsed['updatedAt'] || ''),
                listeningPorts: typeof parsed['listeningPorts'] === 'string' ? parsed['listeningPorts'] : undefined,
                consoleTail,
                telemetry: sanitizeLiveTelemetry(parsed['telemetry'], consoleTail),
              };
            }
          } catch {
            liveConnection = null;
          }
        }
      }

      res.json({
        serverStatus,
        latestRun,
        jobs,
        runs,
        timing,
        liveConnection,
      });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post(
    '/api/github/repos/:owner/:repo/server/start',
    requireOriginOnMutation,
    requireGitHubSession,
    async (req: AuthedRequest, res) => {
      try {
        const owner = String(req.params['owner'] || '');
        const repo = String(req.params['repo'] || '');
        const ref = typeof req.body?.branch === 'string' && req.body.branch.trim() ? req.body.branch.trim() : 'main';
        const config = validateServerConfig((req.body?.config ?? {}) as Partial<MineHostServerConfig>);

        const existingRuns = await github.listServerWorkflowRuns(req.ghSession!.accessToken, owner, repo);
        const alreadyActive = existingRuns.find((r) => r.status !== 'completed');
        if (alreadyActive) {
          res.status(409).json({
            error: `Workflow run #${alreadyActive.runNumber} is already ${alreadyActive.status}. Stop or restart it instead.`,
          });
          return;
        }

        await github.dispatchServerWorkflow(req.ghSession!.accessToken, owner, repo, ref, {
          mc_version: config.mcVersion,
          ram_mb: String(config.ramMb),
          max_minutes: String(config.maxSessionMinutes),
        });

        res.json({
          ok: true,
          message: `Dispatched GitHub Actions workflow on ${owner}/${repo} (${ref}) for up to ${config.maxSessionMinutes} minutes.`,
        });
      } catch (err) {
        handleRouteError(res, err);
      }
    },
  );

  app.post(
    '/api/github/repos/:owner/:repo/server/stop',
    requireOriginOnMutation,
    requireGitHubSession,
    async (req: AuthedRequest, res) => {
      try {
        const owner = String(req.params['owner'] || '');
        const repo = String(req.params['repo'] || '');
        const runs = await github.listServerWorkflowRuns(req.ghSession!.accessToken, owner, repo);
        const activeRuns = runs.filter((r) => r.status !== 'completed');

        if (activeRuns.length === 0) {
          res.json({ ok: true, message: 'No active server workflow run is currently executing.' });
          return;
        }

        await Promise.all(
          activeRuns.map((run) => github.cancelWorkflowRun(req.ghSession!.accessToken, owner, repo, run.id)),
        );

        res.json({
          ok: true,
          cancelledRunIds: activeRuns.map((r) => r.id),
          message: `Cancellation requested for ${activeRuns.length} active workflow run(s).`,
        });
      } catch (err) {
        handleRouteError(res, err);
      }
    },
  );

  app.post(
    '/api/github/repos/:owner/:repo/server/restart',
    requireOriginOnMutation,
    requireGitHubSession,
    async (req: AuthedRequest, res) => {
      try {
        const owner = String(req.params['owner'] || '');
        const repo = String(req.params['repo'] || '');
        const ref = typeof req.body?.branch === 'string' && req.body.branch.trim() ? req.body.branch.trim() : 'main';
        const config = validateServerConfig((req.body?.config ?? {}) as Partial<MineHostServerConfig>);

        const runs = await github.listServerWorkflowRuns(req.ghSession!.accessToken, owner, repo);
        const activeRuns = runs.filter((r) => r.status !== 'completed');

        if (activeRuns.length > 0) {
          await Promise.all(
            activeRuns.map((run) => github.cancelWorkflowRun(req.ghSession!.accessToken, owner, repo, run.id)),
          );
          await new Promise((resolve) => setTimeout(resolve, 1500));
        }

        await github.dispatchServerWorkflow(req.ghSession!.accessToken, owner, repo, ref, {
          mc_version: config.mcVersion,
          ram_mb: String(config.ramMb),
          max_minutes: String(config.maxSessionMinutes),
        });

        res.json({
          ok: true,
          message: `Restart requested on ${owner}/${repo} (${ref}): cancelled ${activeRuns.length} active run(s) and dispatched a new workflow session.`,
        });
      } catch (err) {
        handleRouteError(res, err);
      }
    },
  );

  app.get(
    '/api/github/repos/:owner/:repo/runs/:runId/logs',
    requireGitHubSession,
    async (req: AuthedRequest, res) => {
      try {
        const owner = String(req.params['owner'] || '');
        const repo = String(req.params['repo'] || '');
        const runId = Number(req.params['runId']);
        if (!Number.isInteger(runId) || runId <= 0) {
          res.status(400).json({ error: 'Invalid workflow run ID.' });
          return;
        }
        const result = await github.getWorkflowRunLogs(req.ghSession!.accessToken, owner, repo, runId);
        res.json(result);
      } catch (err) {
        handleRouteError(res, err);
      }
    },
  );

  // --- 4. Standalone Android APK Builder & GitHub Releases Upload ---
  app.post(
    '/api/github/repos/:owner/:repo/apk/build',
    requireOriginOnMutation,
    requireGitHubSession,
    async (req: AuthedRequest, res) => {
      try {
        const owner = String(req.params['owner'] || '');
        const repo = String(req.params['repo'] || '');
        const branch = validateGitBranchName(typeof req.body?.branch === 'string' ? req.body.branch : 'main');
        const appName = typeof req.body?.appName === 'string' ? req.body.appName : 'MineHost';

        // Bundle BOTH the complete MineHost web app source AND the self-contained Android Gradle project
        // so GitHub Actions compiles the exact ditto React UI directly inside MineHost-App.apk and uploads it to Releases.
        const workspaceFiles = collectWorkspaceAppFiles(process.cwd());
        const apkFiles = generateAndroidApkFiles({ appName });

        const mergedByPath = new Map<string, string>();
        for (const f of workspaceFiles) {
          mergedByPath.set(f.path, f.base64Content);
        }
        for (const f of apkFiles) {
          mergedByPath.set(f.path, Buffer.from(f.content, 'utf8').toString('base64'));
        }

        const commitPayload = Array.from(mergedByPath.entries()).map(([filePath, base64Content]) => ({
          path: filePath,
          base64Content,
        }));

        await github.commitWorkspaceFilesAtomic(
          req.ghSession!.accessToken,
          owner,
          repo,
          branch,
          commitPayload,
          'feat(minehost): bundle standalone Android APK v3.0 project & GitHub Releases build workflow',
        );

        // Give GitHub a moment to register a newly committed workflow file before dispatch
        let dispatchErr: unknown = null;
        for (let attempt = 0; attempt < 3; attempt += 1) {
          await new Promise((resolve) => setTimeout(resolve, attempt === 0 ? 1500 : 2500));
          try {
            await github.dispatchNamedWorkflow(
              req.ghSession!.accessToken,
              owner,
              repo,
              APK_WORKFLOW_FILENAME,
              branch,
              {},
            );
            dispatchErr = null;
            break;
          } catch (err) {
            dispatchErr = err;
          }
        }
        if (dispatchErr) {
          throw dispatchErr;
        }

        res.json({
          ok: true,
          uploadedFiles: commitPayload.length,
          message: `Uploaded complete app + Android APK v3.0 builder (${commitPayload.length} files) to ${owner}/${repo} and started APK compilation. Ready in ~90–120 seconds.`,
        });
      } catch (err) {
        handleRouteError(res, err);
      }
    },
  );

  app.get(
    '/api/github/repos/:owner/:repo/apk/status',
    requireGitHubSession,
    async (req: AuthedRequest, res) => {
      try {
        const owner = String(req.params['owner'] || '');
        const repo = String(req.params['repo'] || '');
        const [runs, release] = await Promise.all([
          github.listNamedWorkflowRuns(
            req.ghSession!.accessToken,
            owner,
            repo,
            APK_WORKFLOW_FILENAME,
          ),
          github
            .getReleaseByTag(req.ghSession!.accessToken, owner, repo, APK_RELEASE_TAG)
            .catch(() => null),
        ]);
        const latestRun = runs[0] ?? null;
        let artifact: { id: number; name: string; sizeInBytes: number; createdAt: string } | null = null;

        if (latestRun && latestRun.status === 'completed' && latestRun.conclusion === 'success') {
          const artifacts = await github
            .listRunArtifacts(req.ghSession!.accessToken, owner, repo, latestRun.id)
            .catch(() => []);
          const found = artifacts.find((a) => !a.expired && a.name === APK_ARTIFACT_NAME) ?? artifacts.find((a) => !a.expired);
          if (found) {
            artifact = {
              id: found.id,
              name: found.name,
              sizeInBytes: found.sizeInBytes,
              createdAt: found.createdAt,
            };
          }
        }

        res.json({
          latestRun,
          artifact,
          releaseUrl: release?.htmlUrl ?? null,
          releaseDownloadUrl: release?.apkDownloadUrl ?? null,
          releaseSizeBytes: release?.apkSizeBytes ?? null,
        });
      } catch (err) {
        handleRouteError(res, err);
      }
    },
  );

  app.get(
    '/api/github/repos/:owner/:repo/apk/download/:artifactId',
    requireGitHubSession,
    async (req: AuthedRequest, res) => {
      try {
        const owner = String(req.params['owner'] || '');
        const repo = String(req.params['repo'] || '');
        const artifactId = Number(req.params['artifactId']);
        if (!Number.isInteger(artifactId) || artifactId <= 0) {
          res.status(400).json({ error: 'Invalid artifact ID.' });
          return;
        }
        const apk = await github.downloadApkFromArtifact(req.ghSession!.accessToken, owner, repo, artifactId);
        res.setHeader('Content-Type', 'application/vnd.android.package-archive');
        res.setHeader('Content-Disposition', `attachment; filename="${apk.fileName.replace(/[^a-zA-Z0-9._-]/g, '_')}"`);
        res.setHeader('Content-Length', String(apk.bytes.byteLength));
        res.send(Buffer.from(apk.bytes));
      } catch (err) {
        handleRouteError(res, err);
      }
    },
  );

  // --- 5. Performance Optimizer Diagnostics, Real Network Probes, Safe Backup & Restore ---
  app.post('/api/optimizer/analyze', (req, res) => {
    try {
      const config = validateServerConfig((req.body?.config ?? {}) as Partial<MineHostServerConfig>);
      const consoleTail = Array.isArray(req.body?.consoleTail)
        ? (req.body.consoleTail as unknown[]).map((line) => String(line))
        : undefined;
      const telemetry = sanitizeLiveTelemetry(req.body?.telemetry, consoleTail);
      const networkDiag =
        req.body?.networkDiag && typeof req.body.networkDiag === 'object'
          ? (req.body.networkDiag as NetworkDiagnosticsResult)
          : null;

      const analysis = analyzeServerPerformance(config, telemetry, networkDiag);
      res.json({ analysis, telemetry });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post('/api/optimizer/network-check', async (req, res) => {
    try {
      const config = validateServerConfig((req.body?.config ?? {}) as Partial<MineHostServerConfig>);
      const targetAddress = typeof req.body?.targetAddress === 'string' ? req.body.targetAddress.trim() : '';
      const rawSource = req.body?.targetSource;
      const targetSource: NetworkDiagnosticsResult['targetSource'] | undefined =
        rawSource === 'live_java' ||
        rawSource === 'live_bedrock' ||
        rawSource === 'configured' ||
        rawSource === 'warden_signaling'
          ? rawSource
          : undefined;

      const result = await runNetworkDiagnostics({
        config,
        targetAddress: targetAddress || undefined,
        targetSource,
      });
      res.json({ networkDiag: result });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.get(
    '/api/github/repos/:owner/:repo/optimizer/backup',
    requireGitHubSession,
    async (req: AuthedRequest, res) => {
      try {
        const owner = String(req.params['owner'] || '');
        const repo = String(req.params['repo'] || '');
        const backupFile = await github
          .getRepoFileText(req.ghSession!.accessToken, owner, repo, 'minehost-config-backup.json')
          .catch(() => null);
        if (!backupFile?.content) {
          res.json({ backup: null });
          return;
        }
        try {
          const parsed = JSON.parse(backupFile.content) as Partial<OptimizationBackupSnapshot>;
          if (!parsed.config || typeof parsed.config !== 'object') {
            res.json({ backup: null });
            return;
          }
          const backup: OptimizationBackupSnapshot = {
            id: typeof parsed.id === 'string' ? parsed.id : 'repo-backup',
            createdAt: typeof parsed.createdAt === 'string' ? parsed.createdAt : new Date().toISOString(),
            reason: typeof parsed.reason === 'string' ? parsed.reason : 'Saved before optimization',
            config: validateServerConfig(parsed.config),
          };
          res.json({ backup });
        } catch {
          res.json({ backup: null });
        }
      } catch (err) {
        handleRouteError(res, err);
      }
    },
  );

  app.post(
    '/api/github/repos/:owner/:repo/optimizer/apply',
    requireOriginOnMutation,
    requireGitHubSession,
    async (req: AuthedRequest, res) => {
      try {
        const owner = String(req.params['owner'] || '');
        const repo = String(req.params['repo'] || '');
        const branch = typeof req.body?.branch === 'string' && req.body.branch.trim() ? req.body.branch.trim() : 'main';
        const reason =
          typeof req.body?.reason === 'string' && req.body.reason.trim()
            ? req.body.reason.trim().slice(0, 120)
            : 'Performance optimization applied';

        const previousConfig = validateServerConfig(
          (req.body?.previousConfig ?? req.body?.config ?? {}) as Partial<MineHostServerConfig>,
        );

        const nextConfig = req.body?.patch
          ? validateServerConfig(applyOptimizationPatch(previousConfig, req.body.patch as OptimizationConfigPatch))
          : validateServerConfig((req.body?.nextConfig ?? previousConfig) as Partial<MineHostServerConfig>);

        const diff = computeConfigDiff(previousConfig, nextConfig);
        if (diff.entries.length === 0) {
          res.json({
            ok: true,
            changedCount: 0,
            config: previousConfig,
            backup: null,
            diff: [],
            requiresRestart: false,
            message: 'All targeted settings are already optimized — no files were modified.',
          });
          return;
        }

        const backup: OptimizationBackupSnapshot = {
          id: `bkp-${Date.now()}`,
          createdAt: new Date().toISOString(),
          reason,
          config: previousConfig,
        };

        const generatedFiles = generateAllServerFiles(nextConfig);
        const filesToCommit = [
          {
            path: 'minehost-config-backup.json',
            content: JSON.stringify(backup, null, 2) + '\n',
            description: 'Automatic configuration backup saved before applying performance optimization',
          },
          ...generatedFiles,
        ];

        const commitResult = await github.commitGeneratedFiles(
          req.ghSession!.accessToken,
          owner,
          repo,
          branch,
          filesToCommit,
          `perf(minehost): ${reason} (${diff.entries.length} setting${diff.entries.length === 1 ? '' : 's'} tuned with backup)`,
        );

        res.json({
          ok: true,
          changedCount: diff.entries.length,
          config: nextConfig,
          backup,
          diff: diff.entries,
          requiresRestart: diff.requiresRestart,
          commitCount: commitResult.commitCount,
          committedPaths: commitResult.committedPaths,
          message: `Backed up previous config and committed ${diff.entries.length} optimization change(s) to ${owner}/${repo}.`,
        });
      } catch (err) {
        handleRouteError(res, err);
      }
    },
  );

  app.post(
    '/api/github/repos/:owner/:repo/optimizer/restore',
    requireOriginOnMutation,
    requireGitHubSession,
    async (req: AuthedRequest, res) => {
      try {
        const owner = String(req.params['owner'] || '');
        const repo = String(req.params['repo'] || '');
        const branch = typeof req.body?.branch === 'string' && req.body.branch.trim() ? req.body.branch.trim() : 'main';
        const currentConfig = validateServerConfig((req.body?.currentConfig ?? {}) as Partial<MineHostServerConfig>);

        let backupConfig: MineHostServerConfig | null = null;
        let backupCreatedAt = '';

        const backupFile = await github
          .getRepoFileText(req.ghSession!.accessToken, owner, repo, 'minehost-config-backup.json')
          .catch(() => null);

        if (backupFile?.content) {
          try {
            const parsed = JSON.parse(backupFile.content) as Partial<OptimizationBackupSnapshot>;
            if (parsed.config && typeof parsed.config === 'object') {
              backupConfig = validateServerConfig(parsed.config);
              backupCreatedAt = typeof parsed.createdAt === 'string' ? parsed.createdAt : '';
            }
          } catch {
            backupConfig = null;
          }
        }

        if (!backupConfig && req.body?.backupConfig && typeof req.body.backupConfig === 'object') {
          backupConfig = validateServerConfig(req.body.backupConfig as Partial<MineHostServerConfig>);
        }

        if (!backupConfig) {
          res.status(404).json({ error: 'No previous configuration backup was found to restore.' });
          return;
        }

        const diff = computeConfigDiff(currentConfig, backupConfig);
        const restoredFiles = generateAllServerFiles(backupConfig);
        const commitResult = await github.commitGeneratedFiles(
          req.ghSession!.accessToken,
          owner,
          repo,
          branch,
          restoredFiles,
          'revert(minehost): restore previous server configuration backup',
        );

        res.json({
          ok: true,
          config: backupConfig,
          restoredFrom: backupCreatedAt || null,
          diff: diff.entries,
          requiresRestart: diff.requiresRestart,
          commitCount: commitResult.commitCount,
          message: `Restored previous configuration and committed ${commitResult.commitCount} file(s) to ${owner}/${repo}.`,
        });
      } catch (err) {
        handleRouteError(res, err);
      }
    },
  );

  // --- 6. Complete Web Application GitHub Publisher (Atomic Git Tree Commit) ---
  app.get('/api/publisher/manifest', (req, res) => {
    try {
      const targetDir = typeof req.query['targetDir'] === 'string' ? req.query['targetDir'] : undefined;
      const files = collectWorkspaceAppFiles(process.cwd(), targetDir);
      const manifest = summarizePublishManifest(files);
      res.json({ ok: true, manifest });
    } catch (err) {
      handleRouteError(res, err);
    }
  });

  app.post(
    '/api/github/repos/:owner/:repo/publish-web-app',
    requireOriginOnMutation,
    requireGitHubSession,
    async (req: AuthedRequest, res) => {
      try {
        const owner = String(req.params['owner'] || '');
        const repo = String(req.params['repo'] || '');
        const branch = validateGitBranchName(typeof req.body?.branch === 'string' ? req.body.branch : 'main');
        const targetDir = validatePublishTargetDir(
          typeof req.body?.targetDir === 'string' ? req.body.targetDir : undefined,
        );
        const rawMessage = typeof req.body?.commitMessage === 'string' ? req.body.commitMessage.trim() : '';
        const commitMessage = (
          rawMessage || 'feat(minehost): publish complete MineHost GitHub web application & deployment configs'
        ).slice(0, 140);

        const files = collectWorkspaceAppFiles(process.cwd(), targetDir);
        const manifest = summarizePublishManifest(files);

        const result = await github.commitWorkspaceFilesAtomic(
          req.ghSession!.accessToken,
          owner,
          repo,
          branch,
          files.map((f) => ({ path: f.path, base64Content: f.base64Content })),
          commitMessage,
        );

        res.json({
          ok: true,
          ...result,
          categories: manifest.categories,
          totalBytes: manifest.totalBytes,
          message: `Published complete web application (${result.uploadedCount} files) to ${owner}/${repo} on branch ${branch}.`,
        });
      } catch (err) {
        handleRouteError(res, err);
      }
    },
  );
}
