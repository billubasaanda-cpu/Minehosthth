import React, { useEffect, useState } from 'react';
import {
  Play,
  Square,
  RotateCw,
  Github,
  FolderGit2,
  Plus,
  RefreshCw,
  Copy,
  Check,
  AlertTriangle,
  ExternalLink,
  UploadCloud,
  ArrowRight,
  Clock,
} from 'lucide-react';
import { formatDuration } from '../../lib/minehostApi';
import { AndroidApkBuilderCard } from './AndroidApkBuilderCard';
import { PublishWebAppCard } from './PublishWebAppCard';
import type {
  GitHubRepoSummary,
  GitHubUserProfile,
  MineHostServerConfig,
  NavSection,
  ServerStatusResponse,
} from '../../types/minehost';

interface DashboardPageProps {
  connected: boolean;
  oauthConfigured: boolean;
  connectingOAuth: boolean;
  user: GitHubUserProfile | null;
  repos: GitHubRepoSummary[];
  loadingRepos: boolean;
  selectedRepo: GitHubRepoSummary | null;
  workflowDeployed: boolean;
  config: MineHostServerConfig;
  statusData: ServerStatusResponse | null;
  loadingStatus: boolean;
  actionBusy: 'start' | 'stop' | 'restart' | 'deploy' | null;
  onConnectGitHub: () => void;
  onSelectRepo: (repo: GitHubRepoSummary) => void;
  onCreateRepo: (params: { name: string; description: string; isPrivate: boolean }) => Promise<void>;
  onRefreshRepos: () => void;
  onRefreshStatus: () => void;
  onDeployFiles: () => void;
  onStartServer: () => void;
  onStopServer: () => void;
  onRestartServer: () => void;
  onNavigate: (section: NavSection) => void;
  onNotify?: (notice: { type: 'success' | 'error' | 'info'; message: string }) => void;
}

export function DashboardPage({
  connected,
  oauthConfigured,
  connectingOAuth,
  user,
  repos,
  loadingRepos,
  selectedRepo,
  workflowDeployed,
  config,
  statusData,
  loadingStatus,
  actionBusy,
  onConnectGitHub,
  onSelectRepo,
  onCreateRepo,
  onRefreshRepos,
  onRefreshStatus,
  onDeployFiles,
  onStartServer,
  onStopServer,
  onRestartServer,
  onNavigate,
  onNotify,
}: DashboardPageProps) {
  const [showCreateRepo, setShowCreateRepo] = useState(false);
  const [newRepoName, setNewRepoName] = useState('minehost-papermc-server');
  const [newRepoDesc, setNewRepoDesc] = useState('Minecraft PaperMC 4-player Java + Bedrock server via MineHost GitHub');
  const [newRepoPrivate, setNewRepoPrivate] = useState(true);
  const [creatingRepo, setCreatingRepo] = useState(false);
  const [createRepoError, setCreateRepoError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [tickNow, setTickNow] = useState(() => Date.now());

  const safeRepos = Array.isArray(repos) ? repos : [];
  const enabledPluginCount =
    (Array.isArray(config.enabledPlugins) ? config.enabledPlugins.length : 0) +
    (Array.isArray(config.customPluginUrls) ? config.customPluginUrls.length : 0);
  const serverStatus = statusData?.serverStatus ?? 'offline';
  const latestRun = statusData?.latestRun ?? null;

  // Tick 1s live countdown strictly when a real workflow run is active
  useEffect(() => {
    if (serverStatus === 'offline' || !latestRun?.runStartedAt) return;
    const id = window.setInterval(() => setTickNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [serverStatus, latestRun?.runStartedAt]);

  const liveTiming = (() => {
    if (serverStatus === 'offline' || !latestRun) return null;
    const startIso = latestRun.runStartedAt || latestRun.createdAt;
    const startMs = Date.parse(startIso);
    if (Number.isNaN(startMs)) return statusData?.timing ?? null;
    const targetSecs = config.maxSessionMinutes * 60;
    const hardSecs = 360 * 60;
    const elapsed = Math.max(0, Math.floor((tickNow - startMs) / 1000));
    const remaining = Math.max(0, targetSecs - elapsed);
    const hardRemaining = Math.max(0, hardSecs - elapsed);
    return {
      elapsedSeconds: elapsed,
      remainingSeconds: remaining,
      hardLimitRemainingSeconds: hardRemaining,
      percentUsed: Math.min(100, Math.round((elapsed / targetSecs) * 100)),
      isNearLimit: remaining <= 15 * 60,
    };
  })();

  const handleCreateRepoSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateRepoError(null);
    setCreatingRepo(true);
    try {
      await onCreateRepo({
        name: newRepoName.trim(),
        description: newRepoDesc.trim(),
        isPrivate: newRepoPrivate,
      });
      setShowCreateRepo(false);
    } catch (err) {
      setCreateRepoError(err instanceof Error ? err.message : 'Unable to create repository.');
    } finally {
      setCreatingRepo(false);
    }
  };

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // clipboard unavailable
    }
  };

  const statusColor =
    serverStatus === 'online'
      ? 'text-emerald-400'
      : serverStatus === 'starting'
      ? 'text-amber-400'
      : 'text-slate-400';

  const statusLabel =
    serverStatus === 'online' ? 'Online' : serverStatus === 'starting' ? 'Starting' : 'Offline';

  const liveConn = statusData?.liveConnection ?? null;
  const resolvedJavaAddress = liveConn?.javaAddress?.trim() || config.verifiedJavaAddress.trim();
  const resolvedBedrockHost =
    liveConn?.bedrockHost?.trim() ||
    (config.verifiedBedrockAddress.includes(':')
      ? config.verifiedBedrockAddress.trim().split(':')[0]
      : config.verifiedBedrockAddress.trim());
  const resolvedBedrockPort =
    liveConn?.bedrockHost?.trim()
      ? String(liveConn.bedrockPort || config.bedrockPort)
      : config.verifiedBedrockAddress.includes(':')
      ? config.verifiedBedrockAddress.trim().split(':').pop() || String(config.bedrockPort)
      : String(config.bedrockPort);
  const resolvedBedrockAddress = liveConn?.bedrockAddress?.trim() || config.verifiedBedrockAddress.trim();
  const hasVerifiedJava = Boolean(resolvedJavaAddress);
  const hasVerifiedBedrock = Boolean(resolvedBedrockAddress);

  return (
    <div className="space-y-8">
      {/* Top Heading + Primary Action Context */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            {config.serverName}
          </h1>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs sm:text-sm text-slate-400">
            <span>PaperMC {config.mcVersion}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{config.ramMb} MB RAM</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{config.maxPlayers} Players Max</span>
            <span aria-hidden="true">·</span>
            <span>{config.onlineMode ? 'Online Mode' : 'Cracked Java (online-mode=false)'}</span>
            {config.geyserEnabled && (
              <>
                <span aria-hidden="true">·</span>
                <span>GeyserMC{config.floodgateEnabled ? ' + Floodgate' : ''}</span>
              </>
            )}
          </div>
        </div>

        {connected && selectedRepo && (
          <button
            type="button"
            onClick={onRefreshStatus}
            disabled={loadingStatus}
            className="min-h-[40px] px-3.5 rounded-lg border border-slate-800 hover:bg-slate-800/60 text-slate-300 text-xs font-medium inline-flex items-center gap-2 self-start sm:self-auto whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingStatus ? 'animate-spin' : ''}`} />
            <span>Refresh Status</span>
          </button>
        )}
      </div>

      {/* Primary Focal Anchor: Server Session Control Panel */}
      <section
        aria-label="Server control panel"
        className="bg-[#111622] border border-slate-800/90 rounded-xl p-6 space-y-6"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="space-y-1.5">
            <div className="flex items-center gap-3">
              <span className="text-xs font-medium text-slate-400">Workflow Runtime Status</span>
              <span className={`text-sm font-semibold ${statusColor}`}>{statusLabel}</span>
              {latestRun && (
                <a
                  href={latestRun.htmlUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs font-mono text-slate-400 hover:text-slate-200 inline-flex items-center gap-1"
                >
                  <span>Run #{latestRun.runNumber}</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
            <p className="text-sm text-slate-300 max-w-2xl leading-relaxed">
              {!connected
                ? 'Connect your GitHub account via OAuth to select or create a repository, commit generated PaperMC server files, and start or stop sessions via GitHub Actions.'
                : !selectedRepo
                ? 'Select an existing repository or create a new one below to deploy your PaperMC server files and workflow.'
                : !workflowDeployed
                ? `Repository ${selectedRepo.fullName} does not contain .github/workflows/minehost-server.yml yet. Commit your server files first, then start a session.`
                : serverStatus === 'online'
                ? 'PaperMC is actively executing on an Ubuntu GitHub-hosted runner. The workflow will save and stop gracefully before the 6-hour limit.'
                : serverStatus === 'starting'
                ? 'GitHub Actions is provisioning the Ubuntu runner, downloading PaperMC and plugins, and starting the server.'
                : 'Ready to launch a fresh PaperMC session (up to 6 hours per GitHub Actions job).'}
            </p>
          </div>

          {/* Real Power Action Buttons */}
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {!connected ? (
              <button
                type="button"
                onClick={onConnectGitHub}
                disabled={connectingOAuth}
                className="min-h-[44px] px-5 rounded-lg bg-slate-100 hover:bg-white disabled:opacity-60 text-slate-950 text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors"
              >
                <Github className="w-4 h-4" />
                <span>{connectingOAuth ? 'Connecting GitHub...' : 'Connect GitHub'}</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onStartServer}
                  disabled={!selectedRepo || !workflowDeployed || serverStatus !== 'offline' || actionBusy !== null}
                  className="min-h-[44px] px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors"
                >
                  <Play className="w-4 h-4" />
                  <span>{actionBusy === 'start' ? 'Starting...' : 'Start Server'}</span>
                </button>
                <button
                  type="button"
                  onClick={onRestartServer}
                  disabled={!selectedRepo || !workflowDeployed || actionBusy !== null}
                  className="min-h-[44px] px-4 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed text-slate-100 text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors"
                >
                  <RotateCw className={`w-4 h-4 ${actionBusy === 'restart' ? 'animate-spin' : ''}`} />
                  <span>{actionBusy === 'restart' ? 'Restarting...' : 'Restart'}</span>
                </button>
                <button
                  type="button"
                  onClick={onStopServer}
                  disabled={!selectedRepo || serverStatus === 'offline' || actionBusy !== null}
                  className="min-h-[44px] px-4 rounded-lg border border-red-500/40 bg-red-500/10 hover:bg-red-500/20 disabled:opacity-40 disabled:cursor-not-allowed text-red-200 text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors"
                >
                  <Square className="w-4 h-4" />
                  <span>{actionBusy === 'stop' ? 'Stopping...' : 'Stop Server'}</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Live Remaining Runtime Bar (Strictly Real Data When Active) */}
        <div className="pt-5 border-t border-slate-800/80 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-slate-400 inline-flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-slate-500" />
              <span>Session Runtime Budget (Max {config.maxSessionMinutes}m · GitHub Hard Cap 360m / 6h)</span>
            </span>
            <span className="font-mono tabular-nums text-slate-200">
              {liveTiming
                ? `${formatDuration(liveTiming.remainingSeconds)} remaining (${formatDuration(liveTiming.elapsedSeconds)} elapsed)`
                : `Idle · Up to ${formatDuration(config.maxSessionMinutes * 60)} per session`}
            </span>
          </div>
          <div className="h-2 rounded-full bg-slate-800/90 overflow-hidden">
            <div
              className={`h-full transition-all duration-300 ${
                liveTiming?.isNearLimit ? 'bg-amber-500' : 'bg-emerald-500'
              }`}
              style={{ width: `${liveTiming ? liveTiming.percentUsed : 0}%` }}
            />
          </div>
        </div>
      </section>

      {/* 4-Column Metric Row (Real Data Only, Zero Pill Enclosures) */}
      <section aria-label="Key metrics" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#111622] border border-slate-800/90 rounded-xl p-4 space-y-1">
          <p className="text-xs text-slate-400">GitHub Connection</p>
          <p className="text-lg font-semibold text-white truncate">
            {connected && user ? `@${user.login}` : 'Not Connected'}
          </p>
          <p className="text-xs text-slate-500">
            {connected
              ? 'OAuth token stored server-side'
              : oauthConfigured
              ? 'Ready to authorize via OAuth'
              : 'Add GitHub OAuth Secrets first'}
          </p>
        </div>

        <div className="bg-[#111622] border border-slate-800/90 rounded-xl p-4 space-y-1">
          <p className="text-xs text-slate-400">Target Runner Allocation</p>
          <p className="text-lg font-semibold text-white font-mono tabular-nums">
            {(config.ramMb / 1024).toFixed(1)} GB · {config.maxPlayers}P
          </p>
          <p className="text-xs text-slate-500">ubuntu-latest · Java 21 · PaperMC</p>
        </div>

        <div className="bg-[#111622] border border-slate-800/90 rounded-xl p-4 space-y-1">
          <p className="text-xs text-slate-400">Remaining Session Time</p>
          <p className="text-lg font-semibold text-white font-mono tabular-nums">
            {liveTiming ? formatDuration(liveTiming.remainingSeconds) : '00:00:00'}
          </p>
          <p className="text-xs text-slate-500">
            {liveTiming ? `Hard 6h cap: ${formatDuration(liveTiming.hardLimitRemainingSeconds)}` : 'No workflow running'}
          </p>
        </div>

        <div className="bg-[#111622] border border-slate-800/90 rounded-xl p-4 space-y-1">
          <p className="text-xs text-slate-400">Enabled Plugins</p>
          <p className="text-lg font-semibold text-white font-mono tabular-nums">
            {enabledPluginCount}
          </p>
          <p className="text-xs text-slate-500">
            {config.geyserEnabled ? 'GeyserMC + Floodgate included' : 'Java-only plugin stack'}
          </p>
        </div>
      </section>

      {/* Two-Column Split: Repository Selector + Networking & Connection Details */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Repository Selection & File Deployment */}
        <section className="lg:col-span-6 bg-[#111622] border border-slate-800/90 rounded-xl p-6 space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-white">GitHub Repository</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Select an existing repo or create a private repo for your server files and workflow.
              </p>
            </div>
            {connected && (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onRefreshRepos}
                  disabled={loadingRepos}
                  aria-label="Refresh repository list"
                  className="min-h-[36px] min-w-[36px] rounded-lg border border-slate-800 hover:bg-slate-800 text-slate-300 flex items-center justify-center cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingRepos ? 'animate-spin' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={() => setShowCreateRepo((v) => !v)}
                  className="min-h-[36px] px-3 rounded-lg border border-slate-700 hover:bg-slate-800 text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>New Repo</span>
                </button>
              </div>
            )}
          </div>

          {!connected ? (
            <div className="py-4 space-y-3">
              <p className="text-sm text-slate-400 leading-relaxed">
                You can configure PaperMC settings, toggle GeyserMC/Floodgate plugins, and inspect all generated server
                files right now. Connect GitHub OAuth when ready to commit directly to a repository and run workflows.
              </p>
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => onNavigate('config')}
                  className="min-h-[40px] px-3.5 rounded-lg border border-slate-700 hover:bg-slate-800 text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <span>Configure Server &amp; Preview YAML</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('setup')}
                  className="min-h-[40px] px-3.5 rounded-lg border border-slate-800 hover:bg-slate-800/60 text-slate-300 text-xs font-medium cursor-pointer"
                >
                  OAuth Setup Instructions
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {showCreateRepo && (
                <form
                  onSubmit={handleCreateRepoSubmit}
                  className="p-4 rounded-lg bg-[#0B0F17] border border-slate-800 space-y-3"
                >
                  <div className="space-y-1">
                    <label htmlFor="new-repo-name" className="block text-xs font-medium text-slate-300">
                      Repository Name
                    </label>
                    <input
                      id="new-repo-name"
                      type="text"
                      required
                      value={newRepoName}
                      onChange={(e) => setNewRepoName(e.target.value)}
                      className="w-full min-h-[40px] px-3 rounded-lg bg-[#111622] border border-slate-700 text-sm text-slate-100 font-mono focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="new-repo-desc" className="block text-xs font-medium text-slate-300">
                      Description
                    </label>
                    <input
                      id="new-repo-desc"
                      type="text"
                      value={newRepoDesc}
                      onChange={(e) => setNewRepoDesc(e.target.value)}
                      className="w-full min-h-[40px] px-3 rounded-lg bg-[#111622] border border-slate-700 text-sm text-slate-100 focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newRepoPrivate}
                      onChange={(e) => setNewRepoPrivate(e.target.checked)}
                      className="w-4 h-4 accent-emerald-600"
                    />
                    <span>Create as private repository (recommended)</span>
                  </label>
                  {createRepoError && <p role="alert" className="text-xs text-red-400">{createRepoError}</p>}
                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      disabled={creatingRepo}
                      className="min-h-[38px] px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                    >
                      {creatingRepo ? 'Creating...' : 'Create Repository'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowCreateRepo(false)}
                      className="min-h-[38px] px-3 rounded-lg text-xs text-slate-400 hover:text-white cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}

              <div className="space-y-1.5">
                <label htmlFor="repo-select" className="block text-xs font-medium text-slate-300">
                  Target Server Repository
                </label>
                <select
                  id="repo-select"
                  value={selectedRepo?.fullName ?? ''}
                  onChange={(e) => {
                    const found = safeRepos.find((r) => r.fullName === e.target.value);
                    if (found) onSelectRepo(found);
                  }}
                  className="w-full min-h-[42px] px-3 rounded-lg bg-[#0B0F17] border border-slate-700 text-sm text-slate-100 font-mono focus:outline-none focus:border-emerald-500"
                >
                  <option value="">-- Choose a GitHub repository --</option>
                  {safeRepos.map((r) => (
                    <option key={r.id} value={r.fullName}>
                      {r.fullName} ({r.private ? 'private' : 'public'} · {r.defaultBranch})
                    </option>
                  ))}
                </select>
              </div>

              {selectedRepo && (
                <div className="pt-3 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs text-slate-400 flex items-center gap-2">
                    <FolderGit2 className="w-4 h-4 text-slate-500 shrink-0" />
                    <span>
                      Workflow:{' '}
                      <strong className={workflowDeployed ? 'text-emerald-400' : 'text-amber-400'}>
                        {workflowDeployed ? 'Deployed' : 'Not committed yet'}
                      </strong>
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={onDeployFiles}
                    disabled={actionBusy !== null}
                    className="min-h-[38px] px-3.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <UploadCloud className="w-3.5 h-3.5" />
                    <span>{actionBusy === 'deploy' ? 'Committing...' : 'Generate & Commit All Files'}</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Server Networking & Java / Bedrock Connection Details */}
        <section className="lg:col-span-6 bg-[#111622] border border-slate-800/90 rounded-xl p-6 space-y-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-white">Java &amp; Bedrock Connection Details</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Verified endpoints only — MineHost GitHub never fabricates a public IP.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('config')}
              className="text-xs font-medium text-blue-400 hover:text-blue-300 whitespace-nowrap cursor-pointer"
            >
              Edit Ports
            </button>
          </div>

          <div className="divide-y divide-slate-800/80 text-sm">
            {/* Java Edition */}
            <div className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="space-y-0.5">
                <p className="text-xs text-slate-400">
                  Minecraft Java Edition (TCP {config.javaPort}
                  {liveConn?.javaAddress ? ` · Auto-detected via ${liveConn.provider}` : ''})
                </p>
                <p className="font-mono text-sm text-slate-100 break-all">
                  {hasVerifiedJava
                    ? resolvedJavaAddress
                    : config.networkingMode === 'pinggy'
                    ? 'Start server — Pinggy auto-generates live Java IP & Port here (no secrets or VPN needed)'
                    : config.networkingMode === 'tailscale'
                    ? 'Start server with TAILSCALE_AUTHKEY secret — IP auto-appears here'
                    : `Start server with tunnel secret — auto-detects live IP (port ${config.javaPort})`}
                </p>
              </div>
              {hasVerifiedJava && (
                <button
                  type="button"
                  onClick={() => handleCopy('java', resolvedJavaAddress)}
                  className="min-h-[36px] px-3 rounded-lg border border-slate-800 hover:bg-slate-800 text-xs text-slate-200 inline-flex items-center gap-1.5 self-start sm:self-auto shrink-0 cursor-pointer"
                >
                  {copiedKey === 'java' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedKey === 'java' ? 'Copied' : 'Copy IP'}</span>
                </button>
              )}
            </div>

            {/* Bedrock Edition (Geyser + Floodgate) */}
            <div className="py-3 flex flex-col gap-2.5">
              <div className="space-y-0.5">
                <p className="text-xs text-slate-400">
                  Minecraft Bedrock / Mobile (UDP {config.bedrockPort}
                  {config.floodgateEnabled ? ' · Floodgate enabled' : ''}
                  {liveConn?.bedrockHost ? ` · Auto-detected via ${liveConn.provider}` : ''})
                </p>
                {!config.geyserEnabled ? (
                  <p className="font-mono text-sm text-slate-100">
                    GeyserMC Bedrock crossplay is disabled in Server Config
                  </p>
                ) : hasVerifiedBedrock ? (
                  <div className="pt-1 grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div className="p-2.5 rounded-lg bg-[#0B0F17] border border-slate-800 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[11px] text-slate-400">Server Address</p>
                        <p className="font-mono text-xs text-emerald-300 truncate">{resolvedBedrockHost}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopy('bedrock-host', resolvedBedrockHost)}
                        className="min-h-[32px] px-2.5 rounded-md border border-slate-700 hover:bg-slate-800 text-xs text-slate-200 inline-flex items-center gap-1 shrink-0 cursor-pointer"
                      >
                        {copiedKey === 'bedrock-host' ? (
                          <Check className="w-3 h-3 text-emerald-400" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>{copiedKey === 'bedrock-host' ? 'Copied' : 'Copy IP'}</span>
                      </button>
                    </div>
                    <div className="p-2.5 rounded-lg bg-[#0B0F17] border border-slate-800 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[11px] text-slate-400">Bedrock Port</p>
                        <p className="font-mono text-xs text-emerald-300">{resolvedBedrockPort}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopy('bedrock-port', resolvedBedrockPort)}
                        className="min-h-[32px] px-2.5 rounded-md border border-slate-700 hover:bg-slate-800 text-xs text-slate-200 inline-flex items-center gap-1 shrink-0 cursor-pointer"
                      >
                        {copiedKey === 'bedrock-port' ? (
                          <Check className="w-3 h-3 text-emerald-400" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>{copiedKey === 'bedrock-port' ? 'Copied' : 'Copy Port'}</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="font-mono text-sm text-slate-100 break-all">
                    {config.networkingMode === 'pinggy'
                      ? 'Start server — Warden (*.wdn.gg : 443) + Pinggy WebRTC UDP auto-appear here (No VPN, No Card, No Secrets)'
                      : config.networkingMode === 'tailscale'
                      ? `Start server with TAILSCALE_AUTHKEY secret — direct IP & port ${config.bedrockPort} auto-appear here`
                      : `UDP ${config.bedrockPort} requires Warden + Pinggy (Zero-Setup), Tailscale (TAILSCALE_AUTHKEY), or playit.gg (PLAYIT_SECRET_KEY)`}
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="p-3.5 rounded-lg bg-amber-500/8 border border-amber-500/25 text-xs text-amber-200/90 leading-relaxed flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <strong className="text-amber-100">Networking &amp; 6-Hour Limit Disclosure:</strong> GitHub-hosted Ubuntu
              runners do not expose public inbound TCP 25565 or UDP 19132 ports, and terminate jobs at a hard 6-hour
              ceiling. Default <strong className="text-amber-100">Warden NXS + Pinggy WebRTC</strong> mode works automatically with{' '}
              <strong className="text-amber-100">no VPN, no credit card, and no secrets</strong> — Bedrock joins on{' '}
              <code className="font-mono text-amber-100">*.wdn.gg</code> port <code className="font-mono text-amber-100">443</code> once PaperMC boots (~60s).
            </div>
          </div>

          {liveConn?.consoleTail && liveConn.consoleTail.length > 0 && (
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-slate-300">
                  Live Server Console Snapshot
                  {liveConn.listeningPorts ? (
                    <span className="ml-2 font-mono text-[11px] text-emerald-400">
                      ({liveConn.listeningPorts.trim()})
                    </span>
                  ) : null}
                </p>
                <button
                  type="button"
                  onClick={() => handleCopy('live-logs', liveConn.consoleTail!.join('\n'))}
                  className="min-h-[30px] px-2.5 rounded-md border border-slate-700 hover:bg-slate-800 text-[11px] text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                >
                  {copiedKey === 'live-logs' ? (
                    <Check className="w-3 h-3 text-emerald-400" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                  <span>{copiedKey === 'live-logs' ? 'Copied' : 'Copy Logs'}</span>
                </button>
              </div>
              <pre className="p-3 rounded-lg bg-[#080B12] border border-slate-800 text-[11px] leading-relaxed font-mono text-slate-300 overflow-x-auto max-h-52 overflow-y-auto whitespace-pre-wrap break-all">
                {liveConn.consoleTail.join('\n')}
              </pre>
            </div>
          )}
        </section>
      </div>

      {/* Direct Android APK Builder on Dashboard */}
      <AndroidApkBuilderCard
        githubConnected={connected}
        selectedRepo={selectedRepo}
        defaultAppName={config.serverName}
        onConnectGitHub={onConnectGitHub}
        onNotify={onNotify}
      />

      {/* Complete Web Application GitHub Publisher */}
      <PublishWebAppCard
        connected={connected}
        selectedRepo={selectedRepo}
        onConnectGitHub={onConnectGitHub}
        onNotify={onNotify}
      />
    </div>
  );
}
