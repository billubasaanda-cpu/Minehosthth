import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  Github,
  Loader2,
  Package,
  RefreshCw,
} from 'lucide-react';
import { apiFetch } from '../../lib/minehostApi';
import type { GitHubRepoSummary, GitHubWorkflowRunSummary } from '../../types/minehost';

interface ApkStatusResponse {
  latestRun: GitHubWorkflowRunSummary | null;
  artifact: {
    id: number;
    name: string;
    sizeInBytes: number;
    createdAt: string;
  } | null;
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
  const [appUrl, setAppUrl] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    return window.location.origin.replace('://ais-dev-', '://ais-pre-');
  });
  const [appName, setAppName] = useState<string>(() => defaultAppName || 'MineHost');
  const [building, setBuilding] = useState(false);
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [apkStatus, setApkStatus] = useState<ApkStatusResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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
            appUrl: appUrl.trim() || window.location.origin,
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

  const downloadHref =
    selectedRepo && apkStatus?.artifact
      ? `/api/github/repos/${encodeURIComponent(selectedRepo.owner)}/${encodeURIComponent(selectedRepo.name)}/apk/download/${apkStatus.artifact.id}`
      : null;

  const sizeMb = apkStatus?.artifact
    ? (apkStatus.artifact.sizeInBytes / (1024 * 1024)).toFixed(1)
    : null;

  return (
    <section className="rounded-2xl bg-[#111827] border border-emerald-500/25 p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0">
            <Package className="w-5 h-5 text-emerald-400" />
          </div>
          <div>
            <h2 className="text-base font-bold text-white">Real Android APK Builder (.apk)</h2>
            <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
              Compiles a real installable <code className="font-mono text-emerald-300">MineHost-App.apk</code> on your GitHub Actions runner (~60–90s) so you can install it &amp; share the APK file on WhatsApp with friends.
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
              ? 'Select a GitHub repository on Dashboard first to compile your Android APK.'
              : 'Connect your GitHub account so GitHub Actions can compile and package your real MineHost-App.apk for free.'}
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
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="apk-app-name" className="block text-xs font-medium text-slate-300 mb-1">
                APK App Name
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

            <div className="sm:col-span-2">
              <label htmlFor="apk-app-url" className="block text-xs font-medium text-slate-300 mb-1">
                App Live URL (use your Shared App URL so friends can open it)
              </label>
              <input
                id="apk-app-url"
                type="url"
                value={appUrl}
                onChange={(e) => setAppUrl(e.target.value)}
                placeholder="https://ais-pre-..."
                className="w-full min-h-[40px] px-3 rounded-xl bg-[#0B0F17] border border-slate-700 focus:border-emerald-500 focus:outline-none font-mono text-xs text-white"
              />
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
                  <span>{building ? 'Starting Build...' : 'Building APK (~60–90s)...'}</span>
                </>
              ) : (
                <>
                  <Package className="w-4 h-4" />
                  <span>Build MineHost-App.apk</span>
                </>
              )}
            </button>

            {downloadHref && (
              <a
                href={downloadHref}
                download="MineHost-App.apk"
                className="min-h-[42px] px-4 rounded-xl bg-white hover:bg-slate-100 text-slate-950 text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors"
              >
                <Download className="w-4 h-4 text-emerald-700" />
                <span>Download MineHost-App.apk {sizeMb ? `(${sizeMb} MB)` : ''}</span>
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
                {apkStatus.artifact ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                ) : isRunActive ? (
                  <Loader2 className="w-4 h-4 text-amber-400 animate-spin shrink-0" />
                ) : (
                  <Package className="w-4 h-4 text-slate-400 shrink-0" />
                )}
                <span className="text-slate-300">
                  {apkStatus.artifact
                    ? 'APK is ready! Download MineHost-App.apk, install on Android, and send the file to friends.'
                    : isRunActive
                    ? `GitHub Actions is compiling Android APK (${apkStatus.latestRun.status})...`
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
