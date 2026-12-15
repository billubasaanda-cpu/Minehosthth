import { unzipSync, strFromU8 } from 'fflate';
import type { GeneratedRepoFile } from './minecraftGenerator';

const GITHUB_API_BASE = 'https://api.github.com';
const MAX_LOG_ZIP_BYTES = 10 * 1024 * 1024; // 10 MB safety ceiling
const MAX_EXTRACTED_LOG_BYTES = 5 * 1024 * 1024; // 5 MB extracted ceiling

export interface GitHubUserProfile {
  id: number;
  login: string;
  name: string | null;
  avatarUrl: string;
  htmlUrl: string;
}

export interface GitHubRepoSummary {
  id: number;
  name: string;
  fullName: string;
  owner: string;
  private: boolean;
  defaultBranch: string;
  htmlUrl: string;
  updatedAt: string;
  description: string | null;
}

export interface GitHubWorkflowRunSummary {
  id: number;
  runNumber: number;
  name: string;
  status: 'queued' | 'in_progress' | 'completed' | 'waiting' | 'requested' | 'pending' | string;
  conclusion: string | null;
  htmlUrl: string;
  createdAt: string;
  runStartedAt: string | null;
  updatedAt: string;
  event: string;
}

export interface GitHubJobStep {
  name: string;
  status: string;
  conclusion: string | null;
  number: number;
}

export interface GitHubJobSummary {
  id: number;
  name: string;
  status: string;
  conclusion: string | null;
  startedAt: string | null;
  completedAt: string | null;
  htmlUrl: string;
  steps: GitHubJobStep[];
}

export interface GitHubArtifactSummary {
  id: number;
  name: string;
  sizeInBytes: number;
  expired: boolean;
  createdAt: string;
}

export function validateRepoSegment(value: string, label: string): string {
  const clean = value.trim();
  if (!/^[a-zA-Z0-9._-]{1,100}$/.test(clean) || clean === '.' || clean === '..') {
    throw new Error(`Invalid GitHub ${label}.`);
  }
  return clean;
}

export class GitHubApiError extends Error {
  public readonly statusCode: number;
  constructor(message: string, statusCode: number) {
    super(message);
    this.name = 'GitHubApiError';
    this.statusCode = statusCode;
  }
}

export class GitHubClient {
  private readonly fetchImpl: typeof fetch;

  constructor(fetchImpl?: typeof fetch) {
    this.fetchImpl = fetchImpl ?? fetch;
  }

  private async requestJson<T>(token: string, apiPath: string, init?: RequestInit): Promise<T> {
    const res = await this.fetchImpl(`${GITHUB_API_BASE}${apiPath}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'MineHost-GitHub',
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
        ...(init?.headers as Record<string, string> | undefined),
      },
      signal: AbortSignal.timeout(15_000),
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
      const msg = typeof parsed.message === 'string' ? parsed.message : `GitHub API error (${res.status})`;
      throw new GitHubApiError(msg, res.status);
    }

    return parsed as T;
  }

  public async getAuthenticatedUser(token: string): Promise<GitHubUserProfile> {
    const data = await this.requestJson<{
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

  public async listRepositories(token: string): Promise<GitHubRepoSummary[]> {
    const rows = await this.requestJson<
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

    return (Array.isArray(rows) ? rows : []).map((r) => ({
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
  }

  public async createRepository(
    token: string,
    params: { name: string; description?: string; isPrivate: boolean },
  ): Promise<GitHubRepoSummary> {
    const cleanName = validateRepoSegment(params.name, 'repository name');
    const created = await this.requestJson<{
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
        name: cleanName,
        description: (params.description || 'Minecraft PaperMC server automated by MineHost GitHub').slice(0, 200),
        private: params.isPrivate,
        auto_init: true,
      }),
    });

    return {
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
  }

  public async getRepoFileText(
    token: string,
    ownerRaw: string,
    repoRaw: string,
    filePath: string,
  ): Promise<{ content: string; sha: string } | null> {
    const owner = validateRepoSegment(ownerRaw, 'owner');
    const repo = validateRepoSegment(repoRaw, 'repository');
    const encodedPath = filePath
      .split('/')
      .map((s) => encodeURIComponent(s))
      .join('/');

    try {
      const data = await this.requestJson<{ content?: string; encoding?: string; sha?: string }>(
        token,
        `/repos/${owner}/${repo}/contents/${encodedPath}`,
      );
      if (!data.content || !data.sha) return null;
      const decoded = Buffer.from(data.content.replace(/\n/g, ''), 'base64').toString('utf8');
      return { content: decoded, sha: data.sha };
    } catch (err) {
      if (err instanceof GitHubApiError && err.statusCode === 404) {
        return null;
      }
      throw err;
    }
  }

  public async commitGeneratedFiles(
    token: string,
    ownerRaw: string,
    repoRaw: string,
    branch: string,
    files: GeneratedRepoFile[],
    commitMessage: string,
  ): Promise<{ committedPaths: string[]; commitCount: number }> {
    const owner = validateRepoSegment(ownerRaw, 'owner');
    const repo = validateRepoSegment(repoRaw, 'repository');
    const committedPaths: string[] = [];

    for (const file of files) {
      const existing = await this.getRepoFileText(token, owner, repo, file.path);
      if (existing && existing.content === file.content) {
        committedPaths.push(file.path);
        continue;
      }

      const encodedPath = file.path
        .split('/')
        .map((s) => encodeURIComponent(s))
        .join('/');

      await this.requestJson(token, `/repos/${owner}/${repo}/contents/${encodedPath}`, {
        method: 'PUT',
        body: JSON.stringify({
          message: `${commitMessage} (${file.path})`,
          content: Buffer.from(file.content, 'utf8').toString('base64'),
          branch,
          ...(existing?.sha ? { sha: existing.sha } : {}),
        }),
      });
      committedPaths.push(file.path);
    }

    return { committedPaths, commitCount: committedPaths.length };
  }

  public async commitWorkspaceFilesAtomic(
    token: string,
    ownerRaw: string,
    repoRaw: string,
    branch: string,
    files: Array<{ path: string; base64Content: string }>,
    commitMessage: string,
  ): Promise<{
    commitSha: string;
    commitUrl: string;
    repoUrl: string;
    branch: string;
    uploadedCount: number;
    uploadedPaths: string[];
  }> {
    const owner = validateRepoSegment(ownerRaw, 'owner');
    const repo = validateRepoSegment(repoRaw, 'repository');
    if (files.length === 0) {
      throw new Error('No application files available to publish.');
    }

    const encodedBranch = branch
      .split('/')
      .map((s) => encodeURIComponent(s))
      .join('/');

    let headSha: string;
    try {
      const refData = await this.requestJson<{ object?: { sha?: string } }>(
        token,
        `/repos/${owner}/${repo}/git/ref/heads/${encodedBranch}`,
      );
      if (!refData.object?.sha) {
        throw new GitHubApiError(`Branch "${branch}" could not be resolved on ${owner}/${repo}.`, 404);
      }
      headSha = refData.object.sha;
    } catch (err) {
      if (err instanceof GitHubApiError && (err.statusCode === 404 || err.statusCode === 409)) {
        throw new GitHubApiError(
          `Repository "${owner}/${repo}" branch "${branch}" is empty or missing. Initialize it with a README or create a new repository first.`,
          err.statusCode,
        );
      }
      throw err;
    }

    const commitData = await this.requestJson<{ tree?: { sha?: string } }>(
      token,
      `/repos/${owner}/${repo}/git/commits/${headSha}`,
    );
    const baseTreeSha = commitData.tree?.sha;
    if (!baseTreeSha) {
      throw new GitHubApiError('Unable to read base Git tree for target branch.', 500);
    }

    // Create Git blobs in small parallel batches (supports both UTF-8 code and binary PNG assets)
    const treeEntries: Array<{ path: string; mode: '100644'; type: 'blob'; sha: string }> = [];
    const BATCH_SIZE = 6;
    for (let i = 0; i < files.length; i += BATCH_SIZE) {
      const batch = files.slice(i, i + BATCH_SIZE);
      const blobs = await Promise.all(
        batch.map(async (file) => {
          const blob = await this.requestJson<{ sha?: string }>(
            token,
            `/repos/${owner}/${repo}/git/blobs`,
            {
              method: 'POST',
              body: JSON.stringify({
                content: file.base64Content,
                encoding: 'base64',
              }),
            },
          );
          if (!blob.sha) {
            throw new GitHubApiError(`Failed to create Git blob for ${file.path}.`, 500);
          }
          return {
            path: file.path,
            mode: '100644' as const,
            type: 'blob' as const,
            sha: blob.sha,
          };
        }),
      );
      treeEntries.push(...blobs);
    }

    // Build a new Git tree layered on base_tree (preserves existing Minecraft workflow/config files)
    const newTree = await this.requestJson<{ sha?: string }>(
      token,
      `/repos/${owner}/${repo}/git/trees`,
      {
        method: 'POST',
        body: JSON.stringify({
          base_tree: baseTreeSha,
          tree: treeEntries,
        }),
      },
    );
    if (!newTree.sha) {
      throw new GitHubApiError('Failed to create Git tree on GitHub.', 500);
    }

    // Create a single atomic commit
    const createdCommit = await this.requestJson<{ sha?: string; html_url?: string }>(
      token,
      `/repos/${owner}/${repo}/git/commits`,
      {
        method: 'POST',
        body: JSON.stringify({
          message: commitMessage,
          tree: newTree.sha,
          parents: [headSha],
        }),
      },
    );
    if (!createdCommit.sha) {
      throw new GitHubApiError('Failed to create Git commit on GitHub.', 500);
    }

    // Advance branch ref without force-push
    await this.requestJson(token, `/repos/${owner}/${repo}/git/refs/heads/${encodedBranch}`, {
      method: 'PATCH',
      body: JSON.stringify({
        sha: createdCommit.sha,
        force: false,
      }),
    });

    const repoUrl = `https://github.com/${owner}/${repo}`;
    const commitUrl = createdCommit.html_url || `${repoUrl}/commit/${createdCommit.sha}`;
    return {
      commitSha: createdCommit.sha,
      commitUrl,
      repoUrl,
      branch,
      uploadedCount: treeEntries.length,
      uploadedPaths: treeEntries.map((e) => e.path),
    };
  }

  public async dispatchServerWorkflow(
    token: string,
    ownerRaw: string,
    repoRaw: string,
    ref: string,
    inputs: { mc_version: string; ram_mb: string; max_minutes: string },
  ): Promise<void> {
    return this.dispatchNamedWorkflow(token, ownerRaw, repoRaw, 'minehost-server.yml', ref, inputs);
  }

  public async dispatchNamedWorkflow(
    token: string,
    ownerRaw: string,
    repoRaw: string,
    workflowFile: string,
    ref: string,
    inputs: Record<string, string>,
  ): Promise<void> {
    const owner = validateRepoSegment(ownerRaw, 'owner');
    const repo = validateRepoSegment(repoRaw, 'repository');
    const wf = validateRepoSegment(workflowFile, 'workflow file');
    await this.requestJson(
      token,
      `/repos/${owner}/${repo}/actions/workflows/${wf}/dispatches`,
      {
        method: 'POST',
        body: JSON.stringify({
          ref,
          inputs,
        }),
      },
    );
  }

  public async listServerWorkflowRuns(
    token: string,
    ownerRaw: string,
    repoRaw: string,
  ): Promise<GitHubWorkflowRunSummary[]> {
    return this.listNamedWorkflowRuns(token, ownerRaw, repoRaw, 'minehost-server.yml');
  }

  public async listNamedWorkflowRuns(
    token: string,
    ownerRaw: string,
    repoRaw: string,
    workflowFile: string,
  ): Promise<GitHubWorkflowRunSummary[]> {
    const owner = validateRepoSegment(ownerRaw, 'owner');
    const repo = validateRepoSegment(repoRaw, 'repository');
    const wf = validateRepoSegment(workflowFile, 'workflow file');
    try {
      const data = await this.requestJson<{
        workflow_runs?: Array<{
          id: number;
          run_number: number;
          name: string;
          status: string;
          conclusion: string | null;
          html_url: string;
          created_at: string;
          run_started_at: string | null;
          updated_at: string;
          event: string;
        }>;
      }>(token, `/repos/${owner}/${repo}/actions/workflows/${wf}/runs?per_page=10`);

      return (data.workflow_runs ?? []).map((r) => ({
        id: r.id,
        runNumber: r.run_number,
        name: r.name,
        status: r.status,
        conclusion: r.conclusion,
        htmlUrl: r.html_url,
        createdAt: r.created_at,
        runStartedAt: r.run_started_at,
        updatedAt: r.updated_at,
        event: r.event,
      }));
    } catch (err) {
      if (err instanceof GitHubApiError && err.statusCode === 404) {
        return [];
      }
      throw err;
    }
  }

  public async listRunArtifacts(
    token: string,
    ownerRaw: string,
    repoRaw: string,
    runId: number,
  ): Promise<GitHubArtifactSummary[]> {
    const owner = validateRepoSegment(ownerRaw, 'owner');
    const repo = validateRepoSegment(repoRaw, 'repository');
    const data = await this.requestJson<{
      artifacts?: Array<{
        id: number;
        name: string;
        size_in_bytes: number;
        expired: boolean;
        created_at: string;
      }>;
    }>(token, `/repos/${owner}/${repo}/actions/runs/${runId}/artifacts`);

    return (data.artifacts ?? []).map((a) => ({
      id: a.id,
      name: a.name,
      sizeInBytes: a.size_in_bytes,
      expired: Boolean(a.expired),
      createdAt: a.created_at,
    }));
  }

  public async downloadApkFromArtifact(
    token: string,
    ownerRaw: string,
    repoRaw: string,
    artifactId: number,
  ): Promise<{ fileName: string; bytes: Uint8Array }> {
    const owner = validateRepoSegment(ownerRaw, 'owner');
    const repo = validateRepoSegment(repoRaw, 'repository');
    const res = await this.fetchImpl(
      `${GITHUB_API_BASE}/repos/${owner}/${repo}/actions/artifacts/${artifactId}/zip`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
          'User-Agent': 'MineHost-GitHub',
        },
        redirect: 'follow',
        signal: AbortSignal.timeout(30_000),
      },
    );

    if (!res.ok) {
      throw new GitHubApiError(`Unable to download APK artifact (${res.status}).`, res.status);
    }

    const zipBuf = new Uint8Array(await res.arrayBuffer());
    if (zipBuf.byteLength > 25 * 1024 * 1024) {
      throw new GitHubApiError('APK artifact exceeded 25 MB safety limit.', 413);
    }

    const files = unzipSync(zipBuf);
    const apkEntryName = Object.keys(files).find((name) => name.toLowerCase().endsWith('.apk'));
    if (!apkEntryName || !files[apkEntryName]) {
      throw new GitHubApiError('No .apk file found inside GitHub Actions artifact.', 404);
    }

    return {
      fileName: apkEntryName.split('/').pop() || 'MineHost-App.apk',
      bytes: files[apkEntryName],
    };
  }

  public async getRunJobs(
    token: string,
    ownerRaw: string,
    repoRaw: string,
    runId: number,
  ): Promise<GitHubJobSummary[]> {
    const owner = validateRepoSegment(ownerRaw, 'owner');
    const repo = validateRepoSegment(repoRaw, 'repository');
    const data = await this.requestJson<{
      jobs?: Array<{
        id: number;
        name: string;
        status: string;
        conclusion: string | null;
        started_at: string | null;
        completed_at: string | null;
        html_url: string;
        steps?: Array<{
          name: string;
          status: string;
          conclusion: string | null;
          number: number;
        }>;
      }>;
    }>(token, `/repos/${owner}/${repo}/actions/runs/${runId}/jobs`);

    return (data.jobs ?? []).map((j) => ({
      id: j.id,
      name: j.name,
      status: j.status,
      conclusion: j.conclusion,
      startedAt: j.started_at,
      completedAt: j.completed_at,
      htmlUrl: j.html_url,
      steps: (j.steps ?? []).map((s) => ({
        name: s.name,
        status: s.status,
        conclusion: s.conclusion,
        number: s.number,
      })),
    }));
  }

  public async cancelWorkflowRun(
    token: string,
    ownerRaw: string,
    repoRaw: string,
    runId: number,
  ): Promise<void> {
    const owner = validateRepoSegment(ownerRaw, 'owner');
    const repo = validateRepoSegment(repoRaw, 'repository');
    await this.requestJson(token, `/repos/${owner}/${repo}/actions/runs/${runId}/cancel`, {
      method: 'POST',
    });
  }

  public async getWorkflowRunLogs(
    token: string,
    ownerRaw: string,
    repoRaw: string,
    runId: number,
  ): Promise<{ available: boolean; lines: string[]; note: string }> {
    const owner = validateRepoSegment(ownerRaw, 'owner');
    const repo = validateRepoSegment(repoRaw, 'repository');

    const res = await this.fetchImpl(`${GITHUB_API_BASE}/repos/${owner}/${repo}/actions/runs/${runId}/logs`, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'MineHost-GitHub',
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(20_000),
    });

    if (res.status === 404 || res.status === 410) {
      return {
        available: false,
        lines: [],
        note: 'GitHub Actions publishes downloadable log archives once a job finishes. While the server is actively running, view real-time step progress above or open the live GitHub Actions run viewer.',
      };
    }

    if (!res.ok) {
      throw new GitHubApiError(`Unable to fetch workflow logs (${res.status}).`, res.status);
    }

    const arrayBuf = await res.arrayBuffer();
    if (arrayBuf.byteLength > MAX_LOG_ZIP_BYTES) {
      return {
        available: true,
        lines: ['Log archive exceeded 10 MB in-browser safety cap. Open the GitHub Actions run page to inspect full logs.'],
        note: 'Truncated due to size cap.',
      };
    }

    const unzipped = unzipSync(new Uint8Array(arrayBuf));
    let totalExtracted = 0;
    const allLines: string[] = [];

    const sortedNames = Object.keys(unzipped).sort();
    for (const fileName of sortedNames) {
      if (!fileName.endsWith('.txt')) continue;
      const bytes = unzipped[fileName];
      if (!bytes || bytes.byteLength === 0) continue;
      if (totalExtracted + bytes.byteLength > MAX_EXTRACTED_LOG_BYTES) {
        allLines.push('--- [Log output truncated at 5 MB safety limit] ---');
        break;
      }
      totalExtracted += bytes.byteLength;
      const text = strFromU8(bytes);
      const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
      allLines.push(`=== ${fileName} ===`, ...lines.slice(-250));
    }

    return {
      available: true,
      lines: allLines.slice(-400),
      note: `Extracted ${allLines.length} lines from GitHub Actions run #${runId}.`,
    };
  }

  public async getReleaseByTag(
    token: string,
    ownerRaw: string,
    repoRaw: string,
    tagRaw: string,
  ): Promise<{ htmlUrl: string; apkDownloadUrl: string | null; apkSizeBytes: number | null } | null> {
    const owner = validateRepoSegment(ownerRaw, 'owner');
    const repo = validateRepoSegment(repoRaw, 'repository');
    const tag = validateRepoSegment(tagRaw, 'release tag');

    try {
      const rel = await this.requestJson<{
        html_url?: string;
        assets?: Array<{ name?: string; browser_download_url?: string; size?: number }>;
      }>(token, `/repos/${owner}/${repo}/releases/tags/${encodeURIComponent(tag)}`);
      const apkAsset = (rel.assets ?? []).find((a) => (a.name || '').toLowerCase().endsWith('.apk'));
      return {
        htmlUrl: rel.html_url || `https://github.com/${owner}/${repo}/releases/tag/${encodeURIComponent(tag)}`,
        apkDownloadUrl: apkAsset?.browser_download_url || null,
        apkSizeBytes: typeof apkAsset?.size === 'number' ? apkAsset.size : null,
      };
    } catch (err) {
      if (err instanceof GitHubApiError && err.statusCode === 404) {
        return null;
      }
      throw err;
    }
  }
}
