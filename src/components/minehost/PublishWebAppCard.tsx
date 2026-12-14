import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FolderCode,
  Github,
  Info,
  Loader2,
  ShieldCheck,
  UploadCloud,
} from 'lucide-react';
import { apiFetch } from '../../lib/minehostApi';
import type { GitHubRepoSummary } from '../../types/minehost';

interface PublishManifestFile {
  path: string;
  sizeBytes: number;
  category: 'frontend' | 'backend' | 'assets' | 'config' | 'deployment';
}

interface PublishManifestSummary {
  totalFiles: number;
  totalBytes: number;
  categories: Record<'frontend' | 'backend' | 'assets' | 'config' | 'deployment', number>;
  files: PublishManifestFile[];
  excludedProtections: string[];
}

interface PublishResult {
  commitSha: string;
  commitUrl: string;
  repoUrl: string;
  branch: string;
  uploadedCount: number;
  uploadedPaths: string[];
  totalBytes: number;
  message: string;
}

interface PublishWebAppCardProps {
  connected: boolean;
  selectedRepo: GitHubRepoSummary | null;
  onConnectGitHub: () => void;
  onNotify?: (notice: { type: 'success' | 'error' | 'info'; message: string }) => void;
}

function formatKb(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export function PublishWebAppCard({
  connected,
  selectedRepo,
  onConnectGitHub,
  onNotify,
}: PublishWebAppCardProps) {
  const [manifest, setManifest] = useState<PublishManifestSummary | null>(null);
  const [loadingManifest, setLoadingManifest] = useState(false);
  const [showFiles, setShowFiles] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [result, setResult] = useState<PublishResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadManifest = useCallback(async () => {
    setLoadingManifest(true);
    try {
      const data = await apiFetch<{ ok: boolean; manifest: PublishManifestSummary }>('/api/publisher/manifest');
      if (data.manifest) {
        setManifest(data.manifest);
      }
    } catch {
      // Keep quiet if manifest endpoint temporarily unavailable
    } finally {
      setLoadingManifest(false);
    }
  }, []);

  useEffect(() => {
    void loadManifest();
  }, [loadManifest]);

  const handlePublish = async () => {
    if (!connected || !selectedRepo) return;
    setErrorMsg(null);
    setPublishing(true);
    try {
      const res = await apiFetch<PublishResult>(
        `/api/github/repos/${encodeURIComponent(selectedRepo.owner)}/${encodeURIComponent(selectedRepo.name)}/publish-web-app`,
        {
          method: 'POST',
          body: {
            branch: selectedRepo.defaultBranch || 'main',
          },
        },
      );
      setResult(res);
      onNotify?.({ type: 'success', message: res.message });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to publish complete web app to GitHub.';
      setErrorMsg(msg);
      onNotify?.({ type: 'error', message: msg });
    } finally {
      setPublishing(false);
    }
  };

  return (
    <section
      aria-label="Publish complete web application to GitHub"
      className="bg-[#111622] border border-slate-800/90 rounded-xl p-6 space-y-5"
    >
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <FolderCode className="w-5 h-5 text-blue-400 shrink-0" />
            <h2 className="text-base font-semibold text-white">
              Publish Complete Web App to GitHub
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-slate-400 max-w-2xl leading-relaxed">
            Uploads the entire MineHost React + TypeScript + Express source code, PWA icons, and production deployment configs (
            <code className="font-mono text-slate-300">Dockerfile</code>,{' '}
            <code className="font-mono text-slate-300">render.yaml</code>,{' '}
            <code className="font-mono text-slate-300">DEPLOYMENT.md</code>, CI build check) in one atomic commit — preserving your existing Minecraft server files.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {!connected ? (
            <button
              type="button"
              onClick={onConnectGitHub}
              className="min-h-[42px] px-4 rounded-lg bg-slate-100 hover:bg-white text-slate-950 text-xs sm:text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors"
            >
              <Github className="w-4 h-4" />
              <span>Connect GitHub to Publish</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handlePublish()}
              disabled={!selectedRepo || publishing}
              className="min-h-[42px] px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors"
            >
              {publishing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Uploading Complete App...</span>
                </>
              ) : (
                <>
                  <UploadCloud className="w-4 h-4" />
                  <span>
                    {selectedRepo
                      ? `Publish Full App to ${selectedRepo.name}`
                      : 'Select a Repository Above'}
                  </span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Live Manifest Breakdown */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="p-3 rounded-lg bg-[#0B0F17] border border-slate-800">
          <p className="text-[11px] text-slate-400">Total Files</p>
          <p className="text-sm font-semibold text-white font-mono tabular-nums mt-0.5">
            {loadingManifest && !manifest ? '...' : manifest ? manifest.totalFiles : '—'}
          </p>
        </div>
        <div className="p-3 rounded-lg bg-[#0B0F17] border border-slate-800">
          <p className="text-[11px] text-slate-400">Frontend (src)</p>
          <p className="text-sm font-semibold text-slate-100 font-mono tabular-nums mt-0.5">
            {manifest ? manifest.categories.frontend : '—'}
          </p>
        </div>
        <div className="p-3 rounded-lg bg-[#0B0F17] border border-slate-800">
          <p className="text-[11px] text-slate-400">Express Backend</p>
          <p className="text-sm font-semibold text-slate-100 font-mono tabular-nums mt-0.5">
            {manifest ? manifest.categories.backend : '—'}
          </p>
        </div>
        <div className="p-3 rounded-lg bg-[#0B0F17] border border-slate-800">
          <p className="text-[11px] text-slate-400">PWA &amp; Icons</p>
          <p className="text-sm font-semibold text-slate-100 font-mono tabular-nums mt-0.5">
            {manifest ? manifest.categories.assets : '—'}
          </p>
        </div>
        <div className="p-3 rounded-lg bg-[#0B0F17] border border-slate-800">
          <p className="text-[11px] text-slate-400">Config &amp; Deploy</p>
          <p className="text-sm font-semibold text-slate-100 font-mono tabular-nums mt-0.5">
            {manifest ? manifest.categories.config + manifest.categories.deployment : '—'}
          </p>
        </div>
        <div className="p-3 rounded-lg bg-[#0B0F17] border border-slate-800">
          <p className="text-[11px] text-slate-400">Source Size</p>
          <p className="text-sm font-semibold text-emerald-300 font-mono tabular-nums mt-0.5">
            {manifest ? formatKb(manifest.totalBytes) : '—'}
          </p>
        </div>
      </div>

      {/* Security Exclusion Note & File List Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2 text-slate-400">
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>
            Secrets (<code className="font-mono text-slate-300">.env</code>),{' '}
            <code className="font-mono text-slate-300">node_modules</code>, local databases, and keystores are excluded automatically.
          </span>
        </div>

        {manifest && manifest.files.length > 0 && (
          <button
            type="button"
            onClick={() => setShowFiles((v) => !v)}
            className="text-xs font-medium text-blue-400 hover:text-blue-300 inline-flex items-center gap-1 cursor-pointer"
          >
            <span>{showFiles ? 'Hide File Manifest' : `Inspect ${manifest.totalFiles} Files`}</span>
            {showFiles ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        )}
      </div>

      {showFiles && manifest && (
        <div className="p-3.5 rounded-lg bg-[#080B12] border border-slate-800 max-h-56 overflow-y-auto">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-1.5 font-mono text-[11px] text-slate-300">
            {manifest.files.map((file) => (
              <div key={file.path} className="flex items-center justify-between gap-2 truncate">
                <span className="truncate" title={file.path}>
                  {file.path}
                </span>
                <span className="text-slate-500 shrink-0">{formatKb(file.sizeBytes)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {errorMsg && (
        <p role="alert" className="text-xs text-red-300 bg-red-500/10 border border-red-500/30 rounded-lg px-3.5 py-2.5">
          {errorMsg}
        </p>
      )}

      {/* Confirmed Upload Result */}
      {result && (
        <div className="p-4 rounded-lg bg-emerald-500/10 border border-emerald-500/30 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-emerald-200 text-sm font-semibold">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>
                Uploaded {result.uploadedCount} files ({formatKb(result.totalBytes)}) to {result.branch}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={result.repoUrl}
                target="_blank"
                rel="noreferrer"
                className="min-h-[32px] px-3 rounded-md bg-slate-900/80 border border-emerald-500/40 hover:bg-slate-800 text-xs font-medium text-emerald-200 inline-flex items-center gap-1.5"
              >
                <span>Open Repository</span>
                <ExternalLink className="w-3 h-3" />
              </a>
              <a
                href={result.commitUrl}
                target="_blank"
                rel="noreferrer"
                className="min-h-[32px] px-3 rounded-md bg-slate-900/80 border border-slate-700 hover:bg-slate-800 text-xs font-mono text-slate-200 inline-flex items-center gap-1.5"
              >
                <span>Commit {result.commitSha.slice(0, 7)}</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>
          <p className="text-xs text-emerald-100/85 leading-relaxed">
            GitHub Actions workflow <code className="font-mono text-emerald-200">Verify MineHost Web App Build</code> will automatically run typecheck, unit tests, and <code className="font-mono text-emerald-200">npm run build</code> on your commit.
          </p>
        </div>
      )}

      {/* Honest Full-Stack Hosting Guidance */}
      <div className="p-3.5 rounded-lg bg-blue-500/8 border border-blue-500/20 text-xs text-slate-300 leading-relaxed flex items-start gap-2.5">
        <Info className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
        <div>
          <strong className="text-white">Full-Stack Deployment Note:</strong> Because this app runs an Express backend (
          <code className="font-mono text-blue-200">server.ts</code>) for server-side GitHub OAuth, authenticated GitHub API calls, and live TCP/DNS probes, static-only GitHub Pages cannot host the backend. Deploy the pushed repo directly on{' '}
          <strong className="text-white">Render</strong> (auto-configured via{' '}
          <code className="font-mono text-blue-200">render.yaml</code>),{' '}
          <strong className="text-white">Railway</strong>, or{' '}
          <strong className="text-white">Google Cloud Run</strong> (via{' '}
          <code className="font-mono text-blue-200">Dockerfile</code>) — see{' '}
          <code className="font-mono text-blue-200">DEPLOYMENT.md</code> inside your repo.
        </div>
      </div>
    </section>
  );
}
