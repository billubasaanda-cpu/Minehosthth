import {
  CURATED_PLUGINS,
  GITHUB_ACTIONS_HARD_LIMIT_MINUTES,
  SAFE_MAX_SESSION_MINUTES,
  SUPPORTED_MC_VERSIONS,
  computeSessionTiming,
  createDefaultServerConfig,
  generateAllServerFiles,
  validateServerConfig,
  type GeneratedRepoFile,
  type MineHostServerConfig,
} from '../../server/lib/minecraftGenerator';
import {
  analyzeServerPerformance,
  applyOptimizationPatch,
  computeConfigDiff,
  sanitizeLiveTelemetry,
  type LiveServerTelemetry,
  type NetworkDiagnosticsResult,
  type OptimizationBackupSnapshot,
  type OptimizationConfigPatch,
} from '../../server/lib/performanceOptimizer';
import type {
  GitHubJobSummary,
  GitHubRepoSummary,
  GitHubUserProfile,
  GitHubWorkflowRunSummary,
} from '../types/minehost';

const GITHUB_API_BASE = 'https://api.github.com';
const TOKEN_STORAGE_KEY = 'minehost_apk_github_token_v1';
const USER_CACHE_STORAGE_KEY = 'minehost_apk_github_user_v1';
const SERVER_WORKFLOW_FILE = 'minehost-server.yml';
const APK_WORKFLOW_FILE = 'build-minehost-apk.yml';
const APK_RELEASE_TAG = 'minehost-apk-latest';

export const GITHUB_TOKEN_CREATE_URL =
  'https://github.com/settings/tokens/new?description=MineHost+Android+App&scopes=repo,workflow,read:user';

let cachedUser: GitHubUserProfile | null = null;
let cachedUserToken: string | null = null;

export class DirectGitHubError extends Error {
  public readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'DirectGitHubError';
    this.status = status;
  }
}

export function isStandaloneApkMode(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname.toLowerCase();
  const flagged = Boolean(
    (window as unknown as { __MINEHOST_STANDALONE_APK__?: boolean }).__MINEHOST_STANDALONE_APK__,
  );
  const envFlag =
    typeof import.meta !== 'undefined' &&
    Boolean((import.meta as unknown as { env?: Record<string, string> }).env?.['VITE_STANDALONE_APK'] === 'true');
  return flagged || envFlag || host === 'appassets.androidplatform.net' || window.location.protocol === 'file:';
}

export function getStoredGitHubToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(TOKEN_STORAGE_KEY);
    return raw && raw.trim() ? raw.trim() : null;
  } catch {
    return null;
  }
}

export function disconnectDirectGitHubToken(): void {
  cachedUser = null;
  cachedUserToken = null;
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    window.localStorage.removeItem(USER_CACHE_STORAGE_KEY);
  } catch {
    // ignore storage failures
  }
}

function encodeUtf8Base64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function decodeUtf8Base64(b64: string): string {
  const clean = b64.replace(/\s+/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

async function ghRequest<T>(token: string, apiPath: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${GITHUB_API_BASE}${apiPath}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers as Record<string, string> | undefined),
    },
  });

  if (res.status === 204) {
    return {} as T;
  }

  const text = await res.text();
  let parsed: Record<string, unknown> = {};
  try {
    parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    parsed = { message: text.slice(0, 200) };
  }

  if (!res.ok) {
    const msg = typeof parsed['message'] === 'string' ? parsed['message'] : `GitHub API error (${res.status})`;
    if (res.status === 401) {
      disconnectDirectGitHubToken();
    }
    throw new DirectGitHubError(msg, res.status);
  }

  return parsed as T;
}

async function fetchUserProfile(token: string): Promise<GitHubUserProfile> {
  const data = await ghRequest<{
    id: number;
    login: string;
    name: string | null;
    avatar_url: string;
    html_url: string;
  }>(token, '/user');

  return {
    id: data.id,
    login: data.login,
    name: data.name ?? null,
    avatarUrl: data.avatar_url,
    htmlUrl: data.html_url,
  };
}

export async function connectDirectGitHubToken(rawToken: string): Promise<GitHubUserProfile> {
  const token = rawToken.trim();
  if (!token || token.length < 20) {
    throw new DirectGitHubError('Please paste a valid GitHub Personal Access Token (ghp_... or github_pat_...).', 400);
  }
  const profile = await fetchUserProfile(token);
  cachedUser = profile;
  cachedUserToken = token;
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
    window.localStorage.setItem(USER_CACHE_STORAGE_KEY, JSON.stringify(profile));
  }
  return profile;
}

async function getRepoFileText(
  token: string,
  owner: string,
  repo: string,
  filePath: string,
): Promise<{ sha: string; content: string } | null> {
  const encodedPath = filePath
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  try {
    const data = await ghRequest<{ sha?: string; content?: string; encoding?: string }>(
      token,
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}`,
    );
    if (!data.sha || typeof data.content !== 'string') return null;
    const content = data.encoding === 'base64' ? decodeUtf8Base64(data.content) : data.content;
    return { sha: data.sha, content };
  } catch (err) {
    if (err instanceof DirectGitHubError && err.status === 404) {
      return null;
    }
    throw err;
  }
}

async function commitGeneratedFilesDirect(
  token: string,
  owner: string,
  repo: string,
  branch: string,
  files: GeneratedRepoFile[],
  commitMessage: string,
): Promise<{ committedPaths: string[]; commitCount: number }> {
  const committedPaths: string[] = [];
  for (const file of files) {
    const existing = await getRepoFileText(token, owner, repo, file.path);
    if (existing && existing.content === file.content) {
      continue;
    }
    const encodedPath = file.path
      .split('/')
      .map((seg) => encodeURIComponent(seg))
      .join('/');
    await ghRequest(
      token,
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}`,
      {
        method: 'PUT',
        body: JSON.stringify({
          message: commitMessage,
          content: encodeUtf8Base64(file.content),
          branch,
          ...(existing?.sha ? { sha: existing.sha } : {}),
        }),
      },
    );
    committedPaths.push(file.path);
  }
  return { committedPaths, commitCount: committedPaths.length };
}

function mapRun(r: {
  id: number;
  run_number: number;
  name?: string | null;
  status?: string | null;
  conclusion?: string | null;
  html_url: string;
  created_at: string;
  run_started_at?: string | null;
  updated_at: string;
  event?: string;
}): GitHubWorkflowRunSummary {
  return {
    id: r.id,
    runNumber: r.run_number,
    name: r.name || 'MineHost Workflow',
    status: r.status || 'queued',
    conclusion: r.conclusion ?? null,
    htmlUrl: r.html_url,
    createdAt: r.created_at,
    runStartedAt: r.run_started_at ?? null,
    updatedAt: r.updated_at,
    event: r.event || 'workflow_dispatch',
  };
}

async function listWorkflowRunsDirect(
  token: string,
  owner: string,
  repo: string,
  workflowFile: string,
): Promise<GitHubWorkflowRunSummary[]> {
  try {
    const data = await ghRequest<{
      workflow_runs?: Array<{
        id: number;
        run_number: number;
        name?: string | null;
        status?: string | null;
        conclusion?: string | null;
        html_url: string;
        created_at: string;
        run_started_at?: string | null;
        updated_at: string;
        event?: string;
      }>;
    }>(
      token,
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/actions/workflows/${encodeURIComponent(workflowFile)}/runs?per_page=10`,
    );
    return (data.workflow_runs || []).map(mapRun);
  } catch (err) {
    if (err instanceof DirectGitHubError && err.status === 404) {
      return [];
    }
    throw err;
  }
}

async function getRunJobsDirect(
  token: string,
  owner: string,
  repo: string,
  runId: number,
): Promise<GitHubJobSummary[]> {
  const data = await ghRequest<{
    jobs?: Array<{
      id: number;
      name: string;
      status: string;
      conclusion: string | null;
      started_at: string | null;
      completed_at: string | null;
      html_url: string;
      steps?: Array<{ name: string; status: string; conclusion: string | null; number: number }>;
    }>;
  }>(
    token,
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/actions/runs/${runId}/jobs`,
  );

  return (data.jobs || []).map((j) => ({
    id: j.id,
    name: j.name,
    status: j.status,
    conclusion: j.conclusion,
    startedAt: j.started_at,
    completedAt: j.completed_at,
    htmlUrl: j.html_url,
    steps: (j.steps || []).map((s) => ({
      name: s.name,
      status: s.status,
      conclusion: s.conclusion,
      number: s.number,
    })),
  }));
}

function deriveStatus(
  latestRun: GitHubWorkflowRunSummary | null,
  jobs: GitHubJobSummary[],
): 'offline' | 'starting' | 'online' {
  if (!latestRun || latestRun.status === 'completed') return 'offline';
  if (
    latestRun.status === 'queued' ||
    latestRun.status === 'waiting' ||
    latestRun.status === 'requested' ||
    latestRun.status === 'pending'
  ) {
    return 'starting';
  }
  if (latestRun.status === 'in_progress') {
    const runningMcStep = jobs.some((job) =>
      job.steps.some((step) => step.name.toLowerCase().includes('run papermc') && step.status === 'in_progress'),
    );
    return runningMcStep ? 'online' : 'starting';
  }
  return 'offline';
}

function requireToken(): string {
  const token = getStoredGitHubToken();
  if (!token) {
    throw new DirectGitHubError('GitHub account is not connected. Tap Connect GitHub to link your account.', 401);
  }
  return token;
}

export async function directGitHubApiFetch<T>(
  rawPath: string,
  options?: { method?: 'GET' | 'POST' | 'PUT' | 'DELETE'; body?: unknown },
): Promise<T> {
  const method = (options?.method || 'GET').toUpperCase();
  const body = (options?.body ?? {}) as Record<string, unknown>;
  const urlObj = new URL(rawPath, 'https://appassets.androidplatform.net');
  const pathname = urlObj.pathname;

  // --- Public / Local Pure Compute Routes ---
  if (pathname === '/api/meta' && method === 'GET') {
    return {
      supportedVersions: SUPPORTED_MC_VERSIONS,
      curatedPlugins: CURATED_PLUGINS,
      defaultConfig: createDefaultServerConfig(),
      hardLimitMinutes: GITHUB_ACTIONS_HARD_LIMIT_MINUTES,
      safeMaxMinutes: SAFE_MAX_SESSION_MINUTES,
      oauthConfigured: true,
      callbackUrl: '',
    } as T;
  }

  if (pathname === '/api/preview-files' && method === 'POST') {
    const cfg = validateServerConfig((body['config'] ?? body) as Partial<MineHostServerConfig>);
    return { config: cfg, files: generateAllServerFiles(cfg) } as T;
  }

  if (pathname === '/api/auth/status' && method === 'GET') {
    const token = getStoredGitHubToken();
    if (!token) {
      return { connected: false, oauthConfigured: true, callbackUrl: '', user: null } as T;
    }
    if (cachedUser && cachedUserToken === token) {
      return { connected: true, oauthConfigured: true, callbackUrl: '', user: cachedUser } as T;
    }
    try {
      const profile = await fetchUserProfile(token);
      cachedUser = profile;
      cachedUserToken = token;
      return { connected: true, oauthConfigured: true, callbackUrl: '', user: profile } as T;
    } catch {
      return { connected: false, oauthConfigured: true, callbackUrl: '', user: null } as T;
    }
  }

  if (pathname === '/api/auth/logout' && method === 'POST') {
    disconnectDirectGitHubToken();
    return { ok: true } as T;
  }

  if (pathname === '/api/optimizer/analyze' && method === 'POST') {
    const config = validateServerConfig((body['config'] ?? {}) as Partial<MineHostServerConfig>);
    const consoleTail = Array.isArray(body['consoleTail'])
      ? (body['consoleTail'] as unknown[]).map((line) => String(line))
      : undefined;
    const telemetry = sanitizeLiveTelemetry(body['telemetry'], consoleTail);
    const networkDiag =
      body['networkDiag'] && typeof body['networkDiag'] === 'object'
        ? (body['networkDiag'] as NetworkDiagnosticsResult)
        : null;
    const analysis = analyzeServerPerformance(config, telemetry, networkDiag);
    return { analysis, telemetry } as T;
  }

  if (pathname === '/api/optimizer/network-check' && method === 'POST') {
    const config = validateServerConfig((body['config'] ?? {}) as Partial<MineHostServerConfig>);
    const samples: number[] = [];
    for (let i = 0; i < 3; i += 1) {
      const start = performance.now();
      try {
        await fetch(`${GITHUB_API_BASE}/rate_limit`, { method: 'GET' });
        samples.push(Math.round(performance.now() - start));
      } catch {
        // ignore failed sample
      }
    }
    const avgMs = samples.length > 0 ? Math.round(samples.reduce((a, b) => a + b, 0) / samples.length) : null;
    const minMs = samples.length > 0 ? Math.min(...samples) : null;
    const maxMs = samples.length > 0 ? Math.max(...samples) : null;
    const jitterMs = minMs !== null && maxMs !== null ? maxMs - minMs : null;
    const loss = Math.round(((3 - samples.length) / 3) * 100);
    const result: NetworkDiagnosticsResult = {
      checkedAt: new Date().toISOString(),
      targetHost: 'api.github.com',
      targetPort: 443,
      targetSource: 'warden_signaling',
      dnsMs: null,
      resolvedIp: null,
      probesSent: 3,
      probesSucceeded: samples.length,
      packetLossPct: loss,
      avgRttMs: avgMs,
      minRttMs: minMs,
      maxRttMs: maxMs,
      jitterMs,
      tcpStable: samples.length === 3 && (jitterMs ?? 0) < 80,
      compressionAudit: {
        paperThreshold: config.optimization?.networkCompressionThreshold ?? 256,
        geyserCompression: config.optimization?.geyserCompressionLevel ?? 6,
        networkingMode: config.networkingMode,
        recommendation:
          avgMs === null
            ? 'Unable to reach GitHub API from this phone. Check mobile data or Wi-Fi.'
            : avgMs <= 120
            ? `Device HTTPS link is healthy (${avgMs} ms avg).`
            : `Elevated network latency (${avgMs} ms avg). Physical distance to GitHub runners cannot be eliminated by config alone.`,
      },
      clientSideDisclaimer:
        'Standalone Android APK measures real HTTPS RTT from your device; start the server to inspect live TPS/MSPT.',
    };
    return { networkDiag: result } as T;
  }

  // --- Authenticated GitHub Direct Routes ---
  if (pathname === '/api/github/repos' && method === 'GET') {
    const token = requireToken();
    const rows = await ghRequest<
      Array<{
        id: number;
        name: string;
        full_name: string;
        owner: { login: string };
        private: boolean;
        default_branch: string;
        html_url: string;
        updated_at: string;
        description: string | null;
      }>
    >(token, '/user/repos?sort=updated&per_page=100&affiliation=owner,collaborator');
    const repos: GitHubRepoSummary[] = (Array.isArray(rows) ? rows : []).map((r) => ({
      id: r.id,
      name: r.name,
      fullName: r.full_name,
      owner: r.owner.login,
      private: Boolean(r.private),
      defaultBranch: r.default_branch || 'main',
      htmlUrl: r.html_url,
      updatedAt: r.updated_at,
      description: r.description ?? null,
    }));
    return { repos } as T;
  }

  if (pathname === '/api/github/repos' && method === 'POST') {
    const token = requireToken();
    const name = typeof body['name'] === 'string' ? body['name'].trim() : '';
    if (!name) throw new DirectGitHubError('Repository name is required.', 400);
    const created = await ghRequest<{
      id: number;
      name: string;
      full_name: string;
      owner: { login: string };
      private: boolean;
      default_branch: string;
      html_url: string;
      updated_at: string;
      description: string | null;
    }>(token, '/user/repos', {
      method: 'POST',
      body: JSON.stringify({
        name,
        description: typeof body['description'] === 'string' ? body['description'].trim() : 'MineHost Minecraft Server',
        private: body['isPrivate'] !== false,
        auto_init: true,
      }),
    });
    const repo: GitHubRepoSummary = {
      id: created.id,
      name: created.name,
      fullName: created.full_name,
      owner: created.owner.login,
      private: Boolean(created.private),
      defaultBranch: created.default_branch || 'main',
      htmlUrl: created.html_url,
      updatedAt: created.updated_at,
      description: created.description ?? null,
    };
    return { repo } as T;
  }

  const repoMatch = pathname.match(/^\/api\/github\/repos\/([^/]+)\/([^/]+)\/(.+)$/);
  if (!repoMatch) {
    throw new DirectGitHubError(`Unsupported endpoint in standalone APK mode: ${pathname}`, 404);
  }

  const owner = decodeURIComponent(repoMatch[1]);
  const repo = decodeURIComponent(repoMatch[2]);
  const subPath = repoMatch[3];
  const token = requireToken();

  if (subPath === 'config' && method === 'GET') {
    const [configFile, workflowFile] = await Promise.all([
      getRepoFileText(token, owner, repo, 'minehost.config.json'),
      getRepoFileText(token, owner, repo, `.github/workflows/${SERVER_WORKFLOW_FILE}`),
    ]);
    let parsedConfig: MineHostServerConfig | null = null;
    if (configFile?.content) {
      try {
        parsedConfig = validateServerConfig(JSON.parse(configFile.content) as Partial<MineHostServerConfig>);
      } catch {
        parsedConfig = null;
      }
    }
    return {
      configExists: Boolean(parsedConfig),
      workflowDeployed: Boolean(workflowFile),
      config: parsedConfig,
    } as T;
  }

  if (subPath === 'deploy-files' && method === 'POST') {
    const branch = typeof body['branch'] === 'string' && body['branch'].trim() ? body['branch'].trim() : 'main';
    const config = validateServerConfig((body['config'] ?? {}) as Partial<MineHostServerConfig>);
    const files = generateAllServerFiles(config);
    const result = await commitGeneratedFilesDirect(
      token,
      owner,
      repo,
      branch,
      files,
      `chore(minehost): update PaperMC ${config.mcVersion} server & GitHub Actions workflow`,
    );
    return {
      ok: true,
      config,
      committedPaths: result.committedPaths,
      commitCount: result.commitCount,
    } as T;
  }

  if (subPath === 'server/status' && method === 'GET') {
    const maxMinutes = Number(urlObj.searchParams.get('maxMinutes')) || 330;
    const runs = await listWorkflowRunsDirect(token, owner, repo, SERVER_WORKFLOW_FILE);
    const latestRun = runs[0] ?? null;
    const jobs = latestRun ? await getRunJobsDirect(token, owner, repo, latestRun.id).catch(() => []) : [];
    const serverStatus = deriveStatus(latestRun, jobs);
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
      const liveFile = await getRepoFileText(token, owner, repo, 'minehost-live.json').catch(() => null);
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

    return {
      serverStatus,
      latestRun,
      jobs,
      runs,
      timing,
      liveConnection,
    } as T;
  }

  if (subPath === 'server/start' && method === 'POST') {
    const branch = typeof body['branch'] === 'string' && body['branch'].trim() ? body['branch'].trim() : 'main';
    const config = validateServerConfig((body['config'] ?? {}) as Partial<MineHostServerConfig>);
    const existingRuns = await listWorkflowRunsDirect(token, owner, repo, SERVER_WORKFLOW_FILE);
    const alreadyActive = existingRuns.find((r) => r.status !== 'completed');
    if (alreadyActive) {
      throw new DirectGitHubError(
        `Workflow run #${alreadyActive.runNumber} is already ${alreadyActive.status}. Stop or restart it instead.`,
        409,
      );
    }
    await ghRequest(
      token,
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/actions/workflows/${SERVER_WORKFLOW_FILE}/dispatches`,
      {
        method: 'POST',
        body: JSON.stringify({
          ref: branch,
          inputs: {
            mc_version: config.mcVersion,
            ram_mb: String(config.ramMb),
            max_minutes: String(config.maxSessionMinutes),
          },
        }),
      },
    );
    return {
      ok: true,
      message: `Dispatched GitHub Actions workflow on ${owner}/${repo} (${branch}) for up to ${config.maxSessionMinutes} minutes.`,
    } as T;
  }

  if (subPath === 'server/stop' && method === 'POST') {
    const runs = await listWorkflowRunsDirect(token, owner, repo, SERVER_WORKFLOW_FILE);
    const activeRuns = runs.filter((r) => r.status !== 'completed');
    if (activeRuns.length === 0) {
      return { ok: true, message: 'No active server workflow run is currently executing.' } as T;
    }
    await Promise.all(
      activeRuns.map((run) =>
        ghRequest(
          token,
          `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/actions/runs/${run.id}/cancel`,
          { method: 'POST' },
        ),
      ),
    );
    return {
      ok: true,
      cancelledRunIds: activeRuns.map((r) => r.id),
      message: `Cancellation requested for ${activeRuns.length} active workflow run(s).`,
    } as T;
  }

  if (subPath === 'server/restart' && method === 'POST') {
    const branch = typeof body['branch'] === 'string' && body['branch'].trim() ? body['branch'].trim() : 'main';
    const config = validateServerConfig((body['config'] ?? {}) as Partial<MineHostServerConfig>);
    const runs = await listWorkflowRunsDirect(token, owner, repo, SERVER_WORKFLOW_FILE);
    const activeRuns = runs.filter((r) => r.status !== 'completed');
    if (activeRuns.length > 0) {
      await Promise.all(
        activeRuns.map((run) =>
          ghRequest(
            token,
            `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/actions/runs/${run.id}/cancel`,
            { method: 'POST' },
          ),
        ),
      );
      await new Promise((resolve) => setTimeout(resolve, 1500));
    }
    await ghRequest(
      token,
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/actions/workflows/${SERVER_WORKFLOW_FILE}/dispatches`,
      {
        method: 'POST',
        body: JSON.stringify({
          ref: branch,
          inputs: {
            mc_version: config.mcVersion,
            ram_mb: String(config.ramMb),
            max_minutes: String(config.maxSessionMinutes),
          },
        }),
      },
    );
    return {
      ok: true,
      message: `Restart requested on ${owner}/${repo} (${branch}): cancelled ${activeRuns.length} run(s) and started a new session.`,
    } as T;
  }

  const logsMatch = subPath.match(/^runs\/(\d+)\/logs$/);
  if (logsMatch && method === 'GET') {
    const runId = Number(logsMatch[1]);
    const [jobs, liveFile] = await Promise.all([
      getRunJobsDirect(token, owner, repo, runId).catch(() => []),
      getRepoFileText(token, owner, repo, 'minehost-live.json').catch(() => null),
    ]);

    const lines: string[] = [];
    for (const job of jobs) {
      lines.push(`=== Job: ${job.name} (${job.status}${job.conclusion ? ` / ${job.conclusion}` : ''}) ===`);
      for (const step of job.steps) {
        lines.push(`  [${step.number}] ${step.name} — ${step.conclusion || step.status}`);
      }
    }
    if (liveFile?.content) {
      try {
        const parsed = JSON.parse(liveFile.content) as Record<string, unknown>;
        if (Array.isArray(parsed['consoleTail']) && parsed['consoleTail'].length > 0) {
          lines.push('', '=== Live PaperMC Console Tail ===');
          for (const entry of parsed['consoleTail']) {
            lines.push(String(entry));
          }
        }
      } catch {
        // ignore invalid json
      }
    }
    return {
      available: lines.length > 0,
      lines,
      note: 'Showing live GitHub Actions step summary & PaperMC console tail directly from GitHub. Tap "View on GitHub" for full raw ZIP logs.',
    } as T;
  }

  if (subPath === 'optimizer/backup' && method === 'GET') {
    const backupFile = await getRepoFileText(token, owner, repo, 'minehost-config-backup.json').catch(() => null);
    if (!backupFile?.content) return { backup: null } as T;
    try {
      const parsed = JSON.parse(backupFile.content) as Partial<OptimizationBackupSnapshot>;
      if (!parsed.config || typeof parsed.config !== 'object') return { backup: null } as T;
      return {
        backup: {
          id: typeof parsed.id === 'string' ? parsed.id : 'repo-backup',
          createdAt: typeof parsed.createdAt === 'string' ? parsed.createdAt : new Date().toISOString(),
          reason: typeof parsed.reason === 'string' ? parsed.reason : 'Saved before optimization',
          config: validateServerConfig(parsed.config),
        },
      } as T;
    } catch {
      return { backup: null } as T;
    }
  }

  if (subPath === 'optimizer/apply' && method === 'POST') {
    const branch = typeof body['branch'] === 'string' && body['branch'].trim() ? body['branch'].trim() : 'main';
    const reason =
      typeof body['reason'] === 'string' && body['reason'].trim()
        ? body['reason'].trim().slice(0, 120)
        : 'Performance optimization applied';
    const previousConfig = validateServerConfig(
      (body['previousConfig'] ?? body['config'] ?? {}) as Partial<MineHostServerConfig>,
    );
    const nextConfig = body['patch']
      ? validateServerConfig(applyOptimizationPatch(previousConfig, body['patch'] as OptimizationConfigPatch))
      : validateServerConfig((body['nextConfig'] ?? previousConfig) as Partial<MineHostServerConfig>);

    const diff = computeConfigDiff(previousConfig, nextConfig);
    if (diff.entries.length === 0) {
      return {
        ok: true,
        changedCount: 0,
        config: previousConfig,
        backup: null,
        diff: [],
        requiresRestart: false,
        message: 'All targeted settings are already optimized — no files were modified.',
      } as T;
    }

    const backup: OptimizationBackupSnapshot = {
      id: `bkp-${Date.now()}`,
      createdAt: new Date().toISOString(),
      reason,
      config: previousConfig,
    };
    const filesToCommit: GeneratedRepoFile[] = [
      {
        path: 'minehost-config-backup.json',
        content: JSON.stringify(backup, null, 2) + '\n',
        description: 'Automatic configuration backup saved before applying performance optimization',
      },
      ...generateAllServerFiles(nextConfig),
    ];
    const commitResult = await commitGeneratedFilesDirect(
      token,
      owner,
      repo,
      branch,
      filesToCommit,
      `perf(minehost): ${reason} (${diff.entries.length} settings tuned with backup)`,
    );
    return {
      ok: true,
      changedCount: diff.entries.length,
      config: nextConfig,
      backup,
      diff: diff.entries,
      requiresRestart: diff.requiresRestart,
      commitCount: commitResult.commitCount,
      committedPaths: commitResult.committedPaths,
      message: `Backed up previous config and committed ${diff.entries.length} optimization change(s) to ${owner}/${repo}.`,
    } as T;
  }

  if (subPath === 'optimizer/restore' && method === 'POST') {
    const branch = typeof body['branch'] === 'string' && body['branch'].trim() ? body['branch'].trim() : 'main';
    const currentConfig = validateServerConfig((body['currentConfig'] ?? {}) as Partial<MineHostServerConfig>);
    let backupConfig: MineHostServerConfig | null = null;
    let backupCreatedAt = '';
    const backupFile = await getRepoFileText(token, owner, repo, 'minehost-config-backup.json').catch(() => null);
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
    if (!backupConfig && body['backupConfig'] && typeof body['backupConfig'] === 'object') {
      backupConfig = validateServerConfig(body['backupConfig'] as Partial<MineHostServerConfig>);
    }
    if (!backupConfig) {
      throw new DirectGitHubError('No previous configuration backup was found to restore.', 404);
    }
    const diff = computeConfigDiff(currentConfig, backupConfig);
    const commitResult = await commitGeneratedFilesDirect(
      token,
      owner,
      repo,
      branch,
      generateAllServerFiles(backupConfig),
      'revert(minehost): restore previous server configuration backup',
    );
    return {
      ok: true,
      config: backupConfig,
      restoredFrom: backupCreatedAt || null,
      diff: diff.entries,
      requiresRestart: diff.requiresRestart,
      commitCount: commitResult.commitCount,
      message: `Restored previous configuration and committed ${commitResult.commitCount} file(s) to ${owner}/${repo}.`,
    } as T;
  }

  if (subPath === 'apk/status' && method === 'GET') {
    const runs = await listWorkflowRunsDirect(token, owner, repo, APK_WORKFLOW_FILE);
    const latestRun = runs[0] ?? null;
    let releaseDownloadUrl: string | null = null;
    let releaseUrl: string | null = null;
    try {
      const rel = await ghRequest<{
        html_url?: string;
        assets?: Array<{ name: string; browser_download_url: string; size: number; updated_at: string }>;
      }>(token, `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/releases/tags/${APK_RELEASE_TAG}`);
      releaseUrl = rel.html_url || null;
      const apkAsset = (rel.assets || []).find((a) => a.name.toLowerCase().endsWith('.apk'));
      if (apkAsset) {
        releaseDownloadUrl = apkAsset.browser_download_url;
      }
    } catch {
      // release not created yet
    }
    return {
      latestRun,
      artifact: null,
      releaseDownloadUrl,
      releaseUrl,
    } as T;
  }

  if (subPath === 'apk/build' && method === 'POST') {
    const branch = typeof body['branch'] === 'string' && body['branch'].trim() ? body['branch'].trim() : 'main';
    await ghRequest(
      token,
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/actions/workflows/${APK_WORKFLOW_FILE}/dispatches`,
      {
        method: 'POST',
        body: JSON.stringify({ ref: branch }),
      },
    );
    return {
      ok: true,
      message: `Triggered APK rebuild on ${owner}/${repo}. New MineHost-App.apk will publish to GitHub Releases in ~2 minutes.`,
    } as T;
  }

  throw new DirectGitHubError(`This action is available from the web dashboard (${subPath}).`, 400);
}
