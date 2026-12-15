import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  Github,
  Loader2,
  Package,
  RefreshCw,
  Smartphone,
} from 'lucide-react';
import { apiFetch } from '../../lib/minehostApi';
import { isStandaloneApkMode } from '../../lib/directGitHubClient';
import type { GitHubRepoSummary, GitHubWorkflowRunSummary } from '../../types/minehost';

interface ApkStatusResponse {
  latestRun: GitHubWorkflowRunSummary | null;
  artifact: {
    id: number;
    name: string;
    sizeInBytes: number;
    createdAt: string;
  } | null;
  releaseUrl?: string | null;
  releaseDownloadUrl?: string | null;
  releaseSizeBytes?: number | null;
}

interface AndroidApkBuilderCardProps {
  githubConnected: boolean;
  selectedRepo: GitHubRepoSummary | null;
  defaultAppName: string;
  onConnectGitHub: () => void;
  onNotify?: (notice: { type: 'success' | 'error' | 'info'; message: string }) => void;
}

export function AndroidApkBuilderCard({
  githubConnected,
  selectedRepo,
  defaultAppName,
  onConnectGitHub,
  onNotify,
}: AndroidApkBuilderCardProps) {
  const [appName, setAppName] = useState<string>(() => defaultAppName || 'MineHost');
  const [building, setBuilding] = useState(false);
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [apkStatus, setApkStatus] = useState<ApkStatusResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const inStandaloneApk = isStandaloneApkMode();

  const fetchApkStatus = useCallback(async () => {
    if (!githubConnected || !selectedRepo) return;
    setLoadingStatus(true);
    try {
      const data = await apiFetch<ApkStatusResponse>(
        `/api/github/repos/${encodeURIComponent(selectedRepo.owner)}/${encodeURIComponent(selectedRepo.name)}/apk/status`,
      );
      setApkStatus(data);
    } catch {
      // ignore transient status errors
    } finally {
      setLoadingStatus(false);
    }
  }, [githubConnected, selectedRepo]);

  useEffect(() => {
    void fetchApkStatus();
  }, [fetchApkStatus]);

  const isRunActive = Boolean(
    apkStatus?.latestRun && apkStatus.latestRun.status !== 'completed',
  );

  useEffect(() => {
    if (!isRunActive) return;
    const id = window.setInterval(() => {
      void fetchApkStatus();
    }, 10_000);
    return () => window.clearInterval(id);
  }, [isRunActive, fetchApkStatus]);

  const handleBuildApk = async () => {
    if (!githubConnected || !selectedRepo) return;
    setErrorMsg(null);
    setBuilding(true);
    try {
      const res = await apiFetch<{ ok: boolean; message: string }>(
        `/api/github/repos/${encodeURIComponent(selectedRepo.owner)}/${encodeURIComponent(selectedRepo.name)}/apk/build`,
        {
          method: 'POST',
          body: {
            branch: selectedRepo.defaultBranch || 'main',
            appName: appName.trim() || 'MineHost',
          },
        },
      );
      onNotify?.({ type: 'success', message: res.message });
      window.setTimeout(() => void fetchApkStatus(), 3000);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to start Android APK build.';
      setErrorMsg(msg);
      onNotify?.({ type: 'error', message: msg });
    } finally {
      setBuilding(false);
    }
  };

  const directArtifactHref =
    !inStandaloneApk && selectedRepo && apkStatus?.artifact
      ? `/api/github/repos/${encodeURIComponent(selectedRepo.owner)}/${encodeURIComponent(selectedRepo.name)}/apk/download/${apkStatus.artifact.id}`
      : null;

  const downloadHref = directArtifactHref || apkStatus?.releaseDownloadUrl || null;

  const sizeBytes = apkStatus?.artifact?.sizeInBytes || apkStatus?.releaseSizeBytes || null;
  const sizeMb = sizeBytes ? (sizeBytes / (1024 * 1024)).toFixed(1) : null;

  return (
    <section className="rounded-2xl bg-[#111827] border border-emerald-500/25 p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0">
            <Smartphone className="w-5 h-5 text-emerald-400" />
          </div>
          <div>
            <h2 className="text-base font-bold text-white">
              Standalone Android APK v3.0 — Exact App Bundled + GitHub Upload
            </h2>
            <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
              Bundles this exact MineHost dashboard directly inside{' '}
              <code className="font-mono text-emerald-300">MineHost-App.apk</code> (zero web redirect, zero AI Studio URL error), connects directly to GitHub Actions so Start/Stop syncs live everywhere, and uploads the APK to your GitHub Releases.
            </p>
          </div>
        </div>

        {githubConnected && selectedRepo && (
          <button
            type="button"
            onClick={() => void fetchApkStatus()}
            disabled={loadingStatus}
            className="min-h-[36px] px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 self-start sm:self-center shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingStatus ? 'animate-spin' : ''}`} />
            <span>Check Status</span>
          </button>
        )}
      </div>

      {!githubConnected || !selectedRepo ? (
        <div className="p-4 rounded-xl bg-[#0B0F17] border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs text-slate-300 leading-relaxed">
            {githubConnected
              ? 'Select a GitHub repository on Dashboard first to build & upload your standalone Android APK.'
              : 'Connect your GitHub account so GitHub Actions compiles this exact app into MineHost-App.apk and uploads it to GitHub Releases.'}
          </p>
          {!githubConnected && (
            <button
              type="button"
              onClick={onConnectGitHub}
              className="min-h-[40px] px-4 rounded-lg bg-white hover:bg-slate-100 text-slate-950 text-xs font-semibold inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer"
            >
              <Github className="w-4 h-4" />
              <span>Connect GitHub</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div>
              <label htmlFor="apk-app-name" className="block text-xs font-medium text-slate-300 mb-1">
                Android App Name
              </label>
              <input
                id="apk-app-name"
                type="text"
                maxLength={28}
                value={appName}
                onChange={(e) => setAppName(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-xl bg-[#0B0F17] border border-slate-700 focus:border-emerald-500 focus:outline-none text-xs sm:text-sm text-white"
              />
            </div>

            <div className="sm:col-span-2 p-3 rounded-xl bg-[#0B0F17] border border-slate-800 text-xs text-slate-300 leading-relaxed">
              <span className="font-semibold text-emerald-300">100% Standalone Mode:</span> UI is packaged inside the APK via Android <code className="font-mono text-slate-200">WebViewAssetLoader</code> and talks directly to <code className="font-mono text-slate-200">api.github.com</code> on repo <span className="font-mono text-white">{selectedRepo.fullName}</span>.
            </div>
          </div>

          {errorMsg && (
            <p role="alert" className="text-xs text-red-300 bg-red-500/10 border border-red-500/30 rounded-xl px-3 py-2">
              {errorMsg}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => void handleBuildApk()}
              disabled={building || isRunActive}
              className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
            >
              {building || isRunActive ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{building ? 'Uploading & Starting Build...' : 'Building & Uploading APK (~90–120s)...'}</span>
                </>
              ) : (
                <>
                  <Package className="w-4 h-4" />
                  <span>Build &amp; Upload MineHost-App.apk</span>
                </>
              )}
            </button>

            {downloadHref && (
              <a
                href={downloadHref}
                download="MineHost-App.apk"
                target={directArtifactHref ? undefined : '_blank'}
                rel={directArtifactHref ? undefined : 'noopener noreferrer'}
                className="min-h-[42px] px-4 rounded-xl bg-white hover:bg-slate-100 text-slate-950 text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors"
              >
                <Download className="w-4 h-4 text-emerald-700" />
                <span>Download MineHost-App.apk {sizeMb ? `(${sizeMb} MB)` : ''}</span>
              </a>
            )}

            {apkStatus?.releaseUrl && (
              <a
                href={apkStatus.releaseUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[40px] px-3 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-200 text-xs font-medium inline-flex items-center gap-1.5"
              >
                <Github className="w-3.5 h-3.5" />
                <span>GitHub Release APK</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}

            {apkStatus?.latestRun?.htmlUrl && (
              <a
                href={apkStatus.latestRun.htmlUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[40px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium inline-flex items-center gap-1.5"
              >
                <span>Build #{apkStatus.latestRun.runNumber}</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>

          {apkStatus?.latestRun && (
            <div className="p-3 rounded-xl bg-[#0B0F17] border border-slate-800 flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                {downloadHref ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                ) : isRunActive ? (
                  <Loader2 className="w-4 h-4 text-amber-400 animate-spin shrink-0" />
                ) : (
                  <Package className="w-4 h-4 text-slate-400 shrink-0" />
                )}
                <span className="text-slate-300">
                  {downloadHref
                    ? 'Standalone APK v3.0 is ready & uploaded to GitHub! Download MineHost-App.apk, install on Android, tap Connect GitHub once, and control your Minecraft server live.'
                    : isRunActive
                    ? `GitHub Actions is bundling the React UI & compiling MineHost-App.apk (${apkStatus.latestRun.status})...`
                    : `Last build status: ${apkStatus.latestRun.conclusion || apkStatus.latestRun.status}`}
                </span>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
