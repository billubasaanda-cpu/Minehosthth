import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Gauge,
  HardDrive,
  History,
  Info,
  MemoryStick,
  Network,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Timer,
  Users,
  Wrench,
} from 'lucide-react';
import { apiFetch, formatDuration } from '../../lib/minehostApi';
import type {
  ConfigDiffEntry,
  GcFlagProfile,
  GeneratedRepoFile,
  GitHubRepoSummary,
  LagDiagnosticIssue,
  MineHostServerConfig,
  NetworkDiagnosticsResult,
  OptimizationBackupSnapshot,
  OptimizationConfigPatch,
  PaperOptimizationSettings,
  PaperRedstoneImpl,
  PerformanceAnalysisResult,
  ServerStatusResponse,
} from '../../types/minehost';

interface PerformanceOptimizerPageProps {
  config: MineHostServerConfig;
  statusData: ServerStatusResponse | null;
  generatedFiles: GeneratedRepoFile[];
  connected: boolean;
  selectedRepo: GitHubRepoSummary | null;
  actionBusy: 'start' | 'stop' | 'restart' | 'deploy' | null;
  backupSnapshot: OptimizationBackupSnapshot | null;
  onChangeConfig: (patch: Partial<MineHostServerConfig>) => void;
  onApplyOptimization: (params: {
    patch: OptimizationConfigPatch;
    reason: string;
  }) => Promise<{
    changedCount: number;
    diff: ConfigDiffEntry[];
    requiresRestart: boolean;
    committedToGitHub: boolean;
  } | null>;
  onRestoreBackup: () => Promise<{
    diff: ConfigDiffEntry[];
    requiresRestart: boolean;
    committedToGitHub: boolean;
  } | null>;
  onRefreshStatus: () => void;
  onRestartServer: () => void;
}

const DEFAULT_OPT: PaperOptimizationSettings = {
  redstoneImpl: 'ALTERNATE_CURRENT',
  syncChunkWrites: false,
  networkCompressionThreshold: 256,
  entityBroadcastRangePercentage: 70,
  maxAutoSaveChunksPerTick: 8,
  preventMovingIntoUnloadedChunks: true,
  optimizeExplosions: true,
  perPlayerMobSpawns: true,
  hopperDisableMoveEvent: true,
  hopperIgnoreOccludingBlocks: true,
  hopperTransferTicks: 8,
  hopperCheckTicks: 3,
  mobSpawnRange: 5,
  entityActivationAnimals: 20,
  entityActivationMonsters: 24,
  entityActivationRaiders: 36,
  entityActivationVillagers: 24,
  entityActivationMisc: 12,
  entityTrackingPlayers: 48,
  entityTrackingAnimals: 40,
  entityTrackingMonsters: 40,
  entityTrackingMisc: 24,
  mobLimitMonsters: 50,
  mobLimitAnimals: 10,
  mobLimitWaterAnimals: 5,
  mobLimitWaterAmbient: 10,
  mobLimitAmbient: 5,
  gcProfile: 'auto',
  chunkWorkerThreads: 0,
  geyserCompressionLevel: 1,
};

function scoreColorClass(score: number | null): string {
  if (score === null) return 'text-slate-400';
  if (score >= 85) return 'text-emerald-400';
  if (score >= 65) return 'text-amber-400';
  return 'text-red-400';
}

function severityStyles(severity: LagDiagnosticIssue['severity']): {
  badge: string;
  border: string;
  label: string;
} {
  if (severity === 'critical') {
    return {
      badge: 'bg-red-500/15 text-red-300 border-red-500/30',
      border: 'border-red-500/30',
      label: 'Critical',
    };
  }
  if (severity === 'warning') {
    return {
      badge: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
      border: 'border-amber-500/30',
      label: 'Warning',
    };
  }
  return {
    badge: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
    border: 'border-slate-800',
    label: 'Recommended',
  };
}

const PREVIEW_FILE_PATHS = [
  'server/config/paper-world-defaults.yml',
  'server/config/paper-global.yml',
  'server/bukkit.yml',
  'server/spigot.yml',
  'server/server.properties',
];

export function PerformanceOptimizerPage({
  config,
  statusData,
  generatedFiles,
  connected,
  selectedRepo,
  actionBusy,
  backupSnapshot,
  onChangeConfig,
  onApplyOptimization,
  onRestoreBackup,
  onRefreshStatus,
  onRestartServer,
}: PerformanceOptimizerPageProps) {
  const opt = useMemo(
    () => ({ ...DEFAULT_OPT, ...(config.optimization ?? {}) }),
    [config.optimization],
  );

  const serverStatus = statusData?.serverStatus ?? 'offline';
  const liveConn = statusData?.liveConnection ?? null;
  const telemetry = liveConn?.telemetry ?? null;

  const [analysis, setAnalysis] = useState<PerformanceAnalysisResult | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [networkDiag, setNetworkDiag] = useState<NetworkDiagnosticsResult | null>(null);
  const [checkingNetwork, setCheckingNetwork] = useState(false);
  const [customProbeTarget, setCustomProbeTarget] = useState('');
  const [networkError, setNetworkError] = useState<string | null>(null);

  const [applyingId, setApplyingId] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [lastAppliedSummary, setLastAppliedSummary] = useState<{
    action: string;
    diff: ConfigDiffEntry[];
    requiresRestart: boolean;
    committedToGitHub: boolean;
  } | null>(null);
  const [selectedPreviewPath, setSelectedPreviewPath] = useState<string>(PREVIEW_FILE_PATHS[0]);

  const runAnalysis = useCallback(async () => {
    setAnalyzing(true);
    try {
      const res = await apiFetch<{ analysis: PerformanceAnalysisResult }>('/api/optimizer/analyze', {
        method: 'POST',
        body: {
          config,
          telemetry,
          consoleTail: liveConn?.consoleTail,
          networkDiag,
        },
      });
      setAnalysis(res.analysis);
    } catch {
      // keep previous valid analysis if transient error
    } finally {
      setAnalyzing(false);
    }
  }, [config, telemetry, liveConn?.consoleTail, networkDiag]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void runAnalysis();
    }, 150);
    return () => window.clearTimeout(timer);
  }, [runAnalysis]);

  const handleRunNetworkCheck = async () => {
    setCheckingNetwork(true);
    setNetworkError(null);
    try {
      let targetAddress = customProbeTarget.trim();
      let targetSource: NetworkDiagnosticsResult['targetSource'] = 'warden_signaling';
      if (targetAddress) {
        targetSource = 'configured';
      } else if (liveConn?.javaAddress) {
        targetAddress = liveConn.javaAddress;
        targetSource = 'live_java';
      } else if (liveConn?.bedrockAddress) {
        targetAddress = liveConn.bedrockAddress;
        targetSource = 'live_bedrock';
      } else if (config.verifiedJavaAddress) {
        targetAddress = config.verifiedJavaAddress;
        targetSource = 'configured';
      }

      const res = await apiFetch<{ networkDiag: NetworkDiagnosticsResult }>(
        '/api/optimizer/network-check',
        {
          method: 'POST',
          body: {
            config,
            targetAddress: targetAddress || undefined,
            targetSource,
          },
        },
      );
      setNetworkDiag(res.networkDiag);
    } catch (err) {
      setNetworkError(err instanceof Error ? err.message : 'Network diagnostics failed.');
    } finally {
      setCheckingNetwork(false);
    }
  };

  const handleApplyIssueFix = async (issue: LagDiagnosticIssue) => {
    if (!issue.configPatch) return;
    setApplyingId(issue.id);
    try {
      const result = await onApplyOptimization({
        patch: issue.configPatch,
        reason: `Fix: ${issue.detectedProblem.slice(0, 72)}`,
      });
      if (result) {
        setLastAppliedSummary({
          action: issue.detectedProblem,
          diff: result.diff,
          requiresRestart: result.requiresRestart,
          committedToGitHub: result.committedToGitHub,
        });
      }
    } finally {
      setApplyingId(null);
    }
  };

  const handleApplyFourPlayerPreset = async () => {
    if (!analysis || analysis.fourPlayerDiff.length === 0) return;
    setApplyingId('four-player-preset');
    try {
      const patch: OptimizationConfigPatch = {
        viewDistance: Math.min(config.viewDistance, 6),
        simulationDistance: Math.min(config.simulationDistance, 5),
        enabledPlugins: config.enabledPlugins.includes('spark')
          ? config.enabledPlugins
          : [...config.enabledPlugins, 'spark'],
        optimization: {
          syncChunkWrites: false,
          redstoneImpl: 'ALTERNATE_CURRENT',
          networkCompressionThreshold: 256,
          entityBroadcastRangePercentage: Math.min(opt.entityBroadcastRangePercentage, 70),
          maxAutoSaveChunksPerTick: Math.min(opt.maxAutoSaveChunksPerTick, 8),
          preventMovingIntoUnloadedChunks: true,
          optimizeExplosions: true,
          perPlayerMobSpawns: true,
          hopperDisableMoveEvent: true,
          hopperIgnoreOccludingBlocks: true,
          hopperCheckTicks: Math.max(opt.hopperCheckTicks, 3),
          mobSpawnRange: Math.min(opt.mobSpawnRange, 5),
          entityActivationAnimals: Math.min(opt.entityActivationAnimals, 20),
          entityActivationMonsters: Math.min(opt.entityActivationMonsters, 24),
          entityActivationMisc: Math.min(opt.entityActivationMisc, 12),
          mobLimitMonsters: Math.min(opt.mobLimitMonsters, 50),
          mobLimitAnimals: Math.min(opt.mobLimitAnimals, 10),
          geyserCompressionLevel: config.geyserEnabled ? 1 : opt.geyserCompressionLevel,
          ...(config.ramMb >= 10240 && opt.gcProfile === 'aikar_standard' ? { gcProfile: 'auto' } : {}),
        },
      };

      const result = await onApplyOptimization({
        patch,
        reason: '4-player low-lag PaperMC + JVM optimization',
      });
      if (result) {
        setLastAppliedSummary({
          action: '4-Player Low-Lag PaperMC + JVM Optimization',
          diff: result.diff,
          requiresRestart: result.requiresRestart,
          committedToGitHub: result.committedToGitHub,
        });
      }
    } finally {
      setApplyingId(null);
    }
  };

  const handleRestoreClick = async () => {
    setRestoring(true);
    try {
      const result = await onRestoreBackup();
      if (result) {
        setLastAppliedSummary({
          action: 'Restored previous configuration backup',
          diff: result.diff,
          requiresRestart: result.requiresRestart,
          committedToGitHub: result.committedToGitHub,
        });
      }
    } finally {
      setRestoring(false);
    }
  };

  const updateOpt = (patch: Partial<PaperOptimizationSettings>) => {
    onChangeConfig({
      optimization: { ...opt, ...patch },
    });
  };

  const effectiveUptimeSec = telemetry?.uptimeSeconds ?? statusData?.timing?.elapsedSeconds ?? null;
  const effectiveLatencyMs = networkDiag?.avgRttMs ?? telemetry?.networkProbe?.tcpRttMs ?? null;
  const effectiveJitterMs = networkDiag?.jitterMs ?? telemetry?.networkProbe?.jitterMs ?? null;
  const effectiveGcLabel =
    opt.gcProfile === 'aikar_12gb' || (opt.gcProfile === 'auto' && config.ramMb >= 10240)
      ? 'Aikar 12GB (16M regions)'
      : 'Aikar Standard (8M regions)';

  const previewFiles = useMemo(
    () => generatedFiles.filter((f) => PREVIEW_FILE_PATHS.includes(f.path)),
    [generatedFiles],
  );
  const activePreviewFile =
    previewFiles.find((f) => f.path === selectedPreviewPath) ?? previewFiles[0] ?? null;

  const diffCount = analysis?.fourPlayerDiff.length ?? 0;

  return (
    <div className="space-y-6">
      {/* Header & Safe Optimization Engine Controls */}
      <section className="rounded-2xl border border-slate-800 bg-[#111622] p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
                Performance Optimizer
              </h1>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-medium border ${
                  serverStatus === 'online'
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                    : serverStatus === 'starting'
                    ? 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                    : 'bg-slate-800/80 border-slate-700 text-slate-300'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    serverStatus === 'online'
                      ? 'bg-emerald-400'
                      : serverStatus === 'starting'
                      ? 'bg-amber-400'
                      : 'bg-slate-400'
                  }`}
                />
                {serverStatus === 'online'
                  ? 'Live Telemetry Active'
                  : serverStatus === 'starting'
                  ? 'Server Starting — Waiting for Telemetry'
                  : 'Server Offline — Config Audit Mode'}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-400 max-w-2xl">
              {analysis?.summary ??
                'Diagnoses real TPS, MSPT, GC, CPU, chunk, entity, plugin, disk, and network bottlenecks for smooth 4-player gameplay while preserving your RAM allocation.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                onRefreshStatus();
                void runAnalysis();
              }}
              disabled={analyzing}
              className="min-h-[40px] px-3.5 rounded-lg border border-slate-700 bg-slate-800/70 hover:bg-slate-800 text-slate-200 text-xs sm:text-sm font-medium inline-flex items-center gap-2 cursor-pointer transition-colors disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 ${analyzing ? 'animate-spin' : ''}`} />
              Refresh
            </button>

            {backupSnapshot && (
              <button
                type="button"
                onClick={() => void handleRestoreClick()}
                disabled={restoring || applyingId !== null}
                className="min-h-[40px] px-3.5 rounded-lg border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-200 text-xs sm:text-sm font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors disabled:opacity-60"
              >
                <RotateCcw className="w-4 h-4" />
                {restoring ? 'Restoring...' : 'Restore Backup'}
              </button>
            )}

            <button
              type="button"
              onClick={() => void handleApplyFourPlayerPreset()}
              disabled={diffCount === 0 || applyingId !== null}
              className="min-h-[40px] px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 disabled:text-slate-400 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
            >
              <Sparkles className="w-4 h-4" />
              {applyingId === 'four-player-preset'
                ? 'Backing Up & Applying...'
                : diffCount > 0
                ? `Apply 4-Player Optimization (${diffCount})`
                : 'PaperMC Config Optimized'}
            </button>
          </div>
        </div>

        {/* Backup Status Strip */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-3 border-t border-slate-800/80 text-xs text-slate-400">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="inline-flex items-center gap-1.5 text-slate-300">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              Automatic backup saved before every change
            </span>
            <span>
              RAM Target:{' '}
              <strong className="text-slate-200 tabular-nums">
                {(config.ramMb / 1024).toFixed(config.ramMb % 1024 === 0 ? 0 : 1)} GB ({config.ramMb} MB)
              </strong>
            </span>
            <span>
              JVM Flags: <strong className="text-slate-200">{effectiveGcLabel}</strong>
            </span>
          </div>

          {backupSnapshot && (
            <span className="inline-flex items-center gap-1.5 text-amber-300/90 tabular-nums">
              <History className="w-3.5 h-3.5 shrink-0" />
              Last backup: {new Date(backupSnapshot.createdAt).toLocaleString()}
            </span>
          )}
        </div>

        {/* Last Applied Diff & Restart-Only-When-Required Notice */}
        {lastAppliedSummary && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <p className="text-sm font-semibold text-emerald-200 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  {lastAppliedSummary.action}
                </p>
                <p className="text-xs text-slate-300">
                  {lastAppliedSummary.diff.length} setting(s) updated.{' '}
                  {lastAppliedSummary.committedToGitHub
                    ? 'Backup (minehost-config-backup.json) and optimized files committed to GitHub.'
                    : 'Saved locally with backup. Connect GitHub and click "Commit Server Files" to push to your repository.'}
                </p>
              </div>

              {lastAppliedSummary.requiresRestart && serverStatus !== 'offline' && connected && selectedRepo && (
                <button
                  type="button"
                  onClick={onRestartServer}
                  disabled={actionBusy !== null}
                  className="min-h-[38px] px-3.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors disabled:opacity-60"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  {actionBusy === 'restart' ? 'Restarting...' : 'Restart Server (Required)'}
                </button>
              )}
            </div>

            {lastAppliedSummary.diff.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {lastAppliedSummary.diff.map((entry) => (
                  <div
                    key={entry.field}
                    className="rounded-lg bg-[#0B0F17]/80 border border-slate-800 px-3 py-2 text-xs"
                  >
                    <p className="text-slate-400 truncate">{entry.label}</p>
                    <p className="font-mono text-slate-200 mt-0.5">
                      <span className="text-slate-500 line-through mr-1.5">{entry.before}</span>
                      <span className="text-emerald-300">{entry.after}</span>
                    </p>
                  </div>
                ))}
              </div>
            )}

            {lastAppliedSummary.requiresRestart && serverStatus === 'offline' && (
              <p className="text-xs text-slate-400">
                Server is currently offline — no restart needed right now. Changes will load automatically on your next session start.
              </p>
            )}
          </div>
        )}
      </section>

      {/* 8-Metric Real Performance Dashboard Grid */}
      <section aria-label="Server performance metrics" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">
            Real Server Metrics
          </h2>
          <span className="text-xs text-slate-500">
            {telemetry?.collectedAt
              ? `Updated ${new Date(telemetry.collectedAt).toLocaleTimeString()} (real runner telemetry)`
              : 'No simulated values — live metrics stream automatically while PaperMC is running'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {/* 1. Current TPS */}
          <div className="rounded-xl border border-slate-800 bg-[#111622] p-4 space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Current TPS</span>
              <Activity className="w-4 h-4 text-emerald-400" />
            </div>
            <p className="text-2xl font-bold text-white tabular-nums">
              {telemetry?.tps1m !== null && telemetry?.tps1m !== undefined
                ? telemetry.tps1m.toFixed(2)
                : '—'}
              <span className="text-xs font-normal text-slate-500 ml-1">/ 20.0</span>
            </p>
            <p className="text-[11px] text-slate-400 tabular-nums">
              {telemetry?.tps5m !== null && telemetry?.tps5m !== undefined
                ? `5m: ${telemetry.tps5m.toFixed(2)} · 15m: ${telemetry.tps15m?.toFixed(2) ?? '—'}`
                : serverStatus === 'online'
                ? 'Awaiting next /tps sample'
                : 'Server offline'}
            </p>
          </div>

          {/* 2. MSPT */}
          <div className="rounded-xl border border-slate-800 bg-[#111622] p-4 space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>MSPT (Tick Time)</span>
              <Gauge className="w-4 h-4 text-sky-400" />
            </div>
            <p className="text-2xl font-bold text-white tabular-nums">
              {telemetry?.msptAvg !== null && telemetry?.msptAvg !== undefined
                ? `${telemetry.msptAvg.toFixed(1)} ms`
                : '—'}
            </p>
            <p className="text-[11px] text-slate-400 tabular-nums">
              {telemetry?.msptMax !== null && telemetry?.msptMax !== undefined
                ? `Peak: ${telemetry.msptMax.toFixed(1)} ms · Budget: 50 ms`
                : 'Target < 25 ms for instant blocks'}
            </p>
          </div>

          {/* 3. RAM Usage & GC */}
          <div className="rounded-xl border border-slate-800 bg-[#111622] p-4 space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>RAM & Garbage Collection</span>
              <MemoryStick className="w-4 h-4 text-violet-400" />
            </div>
            <p className="text-2xl font-bold text-white tabular-nums">
              {telemetry?.ramUsedMb !== null && telemetry?.ramUsedMb !== undefined
                ? `${telemetry.ramUsedMb} MB`
                : `${config.ramMb} MB`}
              <span className="text-xs font-normal text-slate-500 ml-1">
                {telemetry?.ramAllocatedMb ? `/ ${telemetry.ramAllocatedMb} MB` : 'target'}
              </span>
            </p>
            <p className="text-[11px] text-slate-400 tabular-nums">
              {telemetry?.gcYoungCount !== null && telemetry?.gcYoungCount !== undefined
                ? `Young GC: ${telemetry.gcYoungCount} · Full: ${telemetry.gcFullCount ?? 0} (${telemetry.gcTotalPauseSec ?? 0}s)`
                : telemetry?.runnerTotalRamMb
                ? `Runner RAM: ${telemetry.runnerTotalRamMb} MB`
                : `${effectiveGcLabel}`}
            </p>
          </div>

          {/* 4. CPU Usage */}
          <div className="rounded-xl border border-slate-800 bg-[#111622] p-4 space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>CPU Usage</span>
              <Cpu className="w-4 h-4 text-amber-400" />
            </div>
            <p className="text-2xl font-bold text-white tabular-nums">
              {telemetry?.cpuUsagePct !== null && telemetry?.cpuUsagePct !== undefined
                ? `${telemetry.cpuUsagePct.toFixed(1)}%`
                : '—'}
            </p>
            <p className="text-[11px] text-slate-400 tabular-nums">
              {telemetry?.cpuCores
                ? `${telemetry.cpuCores} vCPU · Load 1m: ${telemetry.loadAvg1m ?? '—'}`
                : 'Measured from runner /proc/stat'}
            </p>
          </div>

          {/* 5. Player Count */}
          <div className="rounded-xl border border-slate-800 bg-[#111622] p-4 space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Players Online</span>
              <Users className="w-4 h-4 text-emerald-400" />
            </div>
            <p className="text-2xl font-bold text-white tabular-nums">
              {telemetry?.playerCount !== null && telemetry?.playerCount !== undefined
                ? telemetry.playerCount
                : '—'}
              <span className="text-xs font-normal text-slate-500 ml-1">
                / {telemetry?.maxPlayers ?? config.maxPlayers}
              </span>
            </p>
            <p className="text-[11px] text-slate-400">
              {telemetry?.entityCount !== null && telemetry?.entityCount !== undefined
                ? `${telemetry.entityCount} entities · ${telemetry.loadedChunks ?? '—'} chunks`
                : `Tuned for 4 active players`}
            </p>
          </div>

          {/* 6. Network Latency */}
          <div className="rounded-xl border border-slate-800 bg-[#111622] p-4 space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Network Latency</span>
              <Network className="w-4 h-4 text-sky-400" />
            </div>
            <p className="text-2xl font-bold text-white tabular-nums">
              {effectiveLatencyMs !== null ? `${effectiveLatencyMs} ms` : '—'}
            </p>
            <p className="text-[11px] text-slate-400 tabular-nums">
              {effectiveJitterMs !== null
                ? `Jitter: ${effectiveJitterMs} ms · Loss: ${networkDiag?.packetLossPct ?? 0}%`
                : 'Run Network Diagnostics below'}
            </p>
          </div>

          {/* 7. Server Uptime */}
          <div className="rounded-xl border border-slate-800 bg-[#111622] p-4 space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Server Uptime</span>
              <Timer className="w-4 h-4 text-slate-400" />
            </div>
            <p className="text-2xl font-bold text-white tabular-nums">
              {effectiveUptimeSec !== null ? formatDuration(effectiveUptimeSec) : '00:00:00'}
            </p>
            <p className="text-[11px] text-slate-400 tabular-nums">
              Session cap: {config.maxSessionMinutes}m (GitHub 6h safe)
            </p>
          </div>

          {/* 8. Performance Score */}
          <div className="rounded-xl border border-slate-800 bg-[#111622] p-4 space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Performance Score</span>
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
            </div>
            <p className={`text-2xl font-bold tabular-nums ${scoreColorClass(analysis?.performanceScore ?? null)}`}>
              {analysis?.performanceScore !== null && analysis?.performanceScore !== undefined
                ? `${analysis.performanceScore}`
                : '—'}
              <span className="text-xs font-normal text-slate-500 ml-1">/ 100</span>
            </p>
            <p className="text-[11px] text-slate-400 tabular-nums">
              Config Health:{' '}
              <strong className={scoreColorClass(analysis?.configHealthScore ?? 0)}>
                {analysis?.configHealthScore ?? 0}/100
              </strong>
            </p>
          </div>
        </div>

        {/* Optional Live Disk I/O & Lag Spikes Bar */}
        {telemetry && (
          <div className="rounded-xl border border-slate-800 bg-[#0E131D] px-4 py-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-400 tabular-nums">
            <span className="inline-flex items-center gap-1.5">
              <HardDrive className="w-3.5 h-3.5 text-slate-400" />
              Disk I/O:{' '}
              <strong className="text-slate-200">
                R {telemetry.diskReadKbPerSec ?? 0} KB/s · W {telemetry.diskWriteKbPerSec ?? 0} KB/s
              </strong>
            </span>
            <span>
              Tick Overload Warnings:{' '}
              <strong className={telemetry.lagSpikeCount > 0 ? 'text-amber-300' : 'text-emerald-300'}>
                {telemetry.lagSpikeCount}
              </strong>
            </span>
            <span>
              Plugin Warnings:{' '}
              <strong className={telemetry.pluginWarnings.length > 0 ? 'text-amber-300' : 'text-emerald-300'}>
                {telemetry.pluginWarnings.length}
              </strong>
            </span>
          </div>
        )}
      </section>

      {/* Smart Lag Detection Panel */}
      <section className="rounded-2xl border border-slate-800 bg-[#111622] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400" />
              Smart Lag Detection
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Identifies the root cause of block delay, movement stutter, chunk spikes, GC pauses, and plugin lag — each with a targeted backup-first fix.
            </p>
          </div>
          <span className="text-xs font-medium text-slate-400 tabular-nums">
            {analysis?.issues.length ?? 0} issue(s) detected
          </span>
        </div>

        {!analysis || analysis.issues.length === 0 ? (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-4 flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            <div className="text-xs sm:text-sm">
              <p className="font-semibold text-emerald-200">No lag bottlenecks detected</p>
              <p className="text-slate-300 mt-0.5">
                PaperMC, Spigot, Bukkit, Spark, and Aikar G1GC settings are tuned for low block-breaking delay and stable 20 TPS across 4 players.
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {analysis.issues.map((issue) => {
              const style = severityStyles(issue.severity);
              const isBusy = applyingId === issue.id;
              return (
                <article
                  key={issue.id}
                  className={`rounded-xl border ${style.border} bg-[#0B0F17]/70 p-4 space-y-3`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${style.badge}`}
                        >
                          {style.label}
                        </span>
                        <span className="text-[11px] uppercase tracking-wider text-slate-500 font-medium">
                          {issue.category.replace('_', ' / ')}
                        </span>
                        <span className="text-[11px] text-slate-500">
                          ·{' '}
                          {issue.source === 'live_telemetry'
                            ? 'Live Telemetry'
                            : issue.source === 'network_probe'
                            ? 'Network Probe'
                            : 'Config Audit'}
                        </span>
                      </div>
                      <h3 className="text-sm font-semibold text-white">
                        1. Detected Problem: {issue.detectedProblem}
                      </h3>
                    </div>

                    {issue.canAutoFix && issue.configPatch ? (
                      <button
                        type="button"
                        onClick={() => void handleApplyIssueFix(issue)}
                        disabled={applyingId !== null || restoring}
                        className="min-h-[38px] px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
                      >
                        <Wrench className="w-3.5 h-3.5" />
                        {isBusy ? 'Applying Fix...' : 'Apply Fix'}
                      </button>
                    ) : (
                      <span className="text-[11px] text-slate-400 px-2.5 py-1.5 rounded-lg border border-slate-800 bg-slate-900/60 shrink-0">
                        Manual / Network Action
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    <div className="rounded-lg bg-[#111622] border border-slate-800/80 p-3">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                        2. Root Cause
                      </p>
                      <p className="text-slate-300 leading-relaxed">{issue.rootCause}</p>
                    </div>
                    <div className="rounded-lg bg-[#111622] border border-slate-800/80 p-3">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400/90 mb-1">
                        3. Recommended Fix
                      </p>
                      <p className="text-slate-300 leading-relaxed">{issue.recommendedFix}</p>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Network Diagnostics Panel */}
      <section className="rounded-2xl border border-slate-800 bg-[#111622] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
              <Network className="w-4 h-4 text-sky-400" />
              Network Stability & Latency Diagnostics
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Measures real DNS resolution time, 4-sample TCP connect RTT, jitter, packet/connect loss, and server packet compression settings.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2 shrink-0">
            <label htmlFor="net-probe-target" className="sr-only">
              Optional public host:port to probe
            </label>
            <input
              id="net-probe-target"
              type="text"
              value={customProbeTarget}
              onChange={(e) => setCustomProbeTarget(e.target.value)}
              placeholder={liveConn?.javaAddress || 'Auto (live endpoint / Warden NXS)'}
              className="min-h-[40px] w-full sm:w-56 px-3 rounded-lg bg-[#0B0F17] border border-slate-700 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
            />
            <button
              type="button"
              onClick={() => void handleRunNetworkCheck()}
              disabled={checkingNetwork}
              className="min-h-[40px] px-4 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <RefreshCw className={`w-4 h-4 ${checkingNetwork ? 'animate-spin' : ''}`} />
              {checkingNetwork ? 'Probing...' : 'Run Network Diagnostics'}
            </button>
          </div>
        </div>

        {networkError && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200">
            {networkError}
          </div>
        )}

        {networkDiag && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
              <div className="rounded-lg bg-[#0B0F17] border border-slate-800 p-3">
                <p className="text-slate-500">Target</p>
                <p className="font-mono text-slate-200 mt-1 truncate" title={`${networkDiag.targetHost}:${networkDiag.targetPort}`}>
                  {networkDiag.targetHost}:{networkDiag.targetPort}
                </p>
              </div>
              <div className="rounded-lg bg-[#0B0F17] border border-slate-800 p-3">
                <p className="text-slate-500">DNS Lookup</p>
                <p className="text-base font-bold text-white tabular-nums mt-0.5">
                  {networkDiag.dnsMs !== null ? `${networkDiag.dnsMs} ms` : 'Fail'}
                </p>
              </div>
              <div className="rounded-lg bg-[#0B0F17] border border-slate-800 p-3">
                <p className="text-slate-500">Avg TCP RTT</p>
                <p className="text-base font-bold text-white tabular-nums mt-0.5">
                  {networkDiag.avgRttMs !== null ? `${networkDiag.avgRttMs} ms` : 'Timeout'}
                </p>
              </div>
              <div className="rounded-lg bg-[#0B0F17] border border-slate-800 p-3">
                <p className="text-slate-500">Jitter</p>
                <p className="text-base font-bold text-white tabular-nums mt-0.5">
                  {networkDiag.jitterMs !== null ? `${networkDiag.jitterMs} ms` : '—'}
                </p>
              </div>
              <div className="rounded-lg bg-[#0B0F17] border border-slate-800 p-3">
                <p className="text-slate-500">Probe Loss</p>
                <p
                  className={`text-base font-bold tabular-nums mt-0.5 ${
                    networkDiag.packetLossPct === 0 ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {networkDiag.packetLossPct}%
                </p>
              </div>
              <div className="rounded-lg bg-[#0B0F17] border border-slate-800 p-3">
                <p className="text-slate-500">TCP Stability</p>
                <p
                  className={`text-base font-bold mt-0.5 ${
                    networkDiag.tcpStable ? 'text-emerald-400' : 'text-amber-400'
                  }`}
                >
                  {networkDiag.tcpStable ? 'Stable' : 'Unstable'}
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#0B0F17]/70 p-3 text-xs text-slate-300 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span>
                <strong className="text-slate-100">Compression Audit:</strong>{' '}
                {networkDiag.compressionAudit.recommendation}
              </span>
              <span className="font-mono text-[11px] text-slate-400 shrink-0">
                Paper: {networkDiag.compressionAudit.paperThreshold}B · Geyser: L{networkDiag.compressionAudit.geyserCompression}
              </span>
            </div>
          </div>
        )}

        <div className="rounded-xl border border-slate-800 bg-[#0E131D] p-3.5 flex items-start gap-2.5 text-xs text-slate-400">
          <Info className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
          <p>
            <strong className="text-slate-200">Honest Network Scope:</strong> Server-side settings optimize packet processing, compression overhead, and tick timing, but cannot fix client-side internet problems such as weak Wi-Fi, mobile data packet loss, or ISP routing distance to GitHub Actions runners.
          </p>
        </div>
      </section>

      {/* PaperMC, Spigot, Bukkit & JVM Configuration Controls */}
      <section className="rounded-2xl border border-slate-800 bg-[#111622] p-5 sm:p-6 space-y-5">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-white">
            PaperMC, Spigot, Bukkit & JVM Runtime Tuning
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Fine-tune real generated server files while preserving normal Minecraft gameplay mechanics and your 12GB RAM allocation.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {/* RAM & GC Profile */}
          <div className="rounded-xl border border-slate-800 bg-[#0B0F17]/70 p-4 space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              JVM Memory & G1GC Flags
            </h3>
            <div className="space-y-1.5">
              <label htmlFor="opt-ram-mb" className="block text-xs text-slate-300">
                Heap Target (auto-capped safely to runner RAM)
              </label>
              <select
                id="opt-ram-mb"
                value={config.ramMb}
                onChange={(e) => onChangeConfig({ ramMb: Number(e.target.value) })}
                className="w-full min-h-[38px] px-3 rounded-lg bg-[#111622] border border-slate-700 text-xs text-slate-100"
              >
                <option value={4096}>4 GB (4096 MB)</option>
                <option value={6144}>6 GB (6144 MB)</option>
                <option value={8192}>8 GB (8192 MB)</option>
                <option value={10240}>10 GB (10240 MB)</option>
                <option value={12288}>12 GB (12288 MB — Preserved on 16GB Runners)</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="opt-gc-profile" className="block text-xs text-slate-300">
                Aikar G1GC Profile
              </label>
              <select
                id="opt-gc-profile"
                value={opt.gcProfile}
                onChange={(e) => updateOpt({ gcProfile: e.target.value as GcFlagProfile })}
                className="w-full min-h-[38px] px-3 rounded-lg bg-[#111622] border border-slate-700 text-xs text-slate-100"
              >
                <option value="auto">Auto (Aikar 12GB flags when &gt;= 10GB)</option>
                <option value="aikar_12gb">Aikar 12GB (16M Regions, 40/50% Young Gen)</option>
                <option value="aikar_standard">Aikar Standard (8M Regions, 30/40% Young Gen)</option>
              </select>
            </div>
          </div>

          {/* Chunks & View Distance */}
          <div className="rounded-xl border border-slate-800 bg-[#0B0F17]/70 p-4 space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Chunk Loading & Tick Radius
            </h3>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="opt-view-dist" className="block text-xs text-slate-300 mb-1">
                  View Distance ({config.viewDistance})
                </label>
                <input
                  id="opt-view-dist"
                  type="range"
                  min={4}
                  max={12}
                  value={config.viewDistance}
                  onChange={(e) => onChangeConfig({ viewDistance: Number(e.target.value) })}
                  className="w-full accent-emerald-500"
                />
              </div>
              <div>
                <label htmlFor="opt-sim-dist" className="block text-xs text-slate-300 mb-1">
                  Sim Distance ({config.simulationDistance})
                </label>
                <input
                  id="opt-sim-dist"
                  type="range"
                  min={4}
                  max={10}
                  value={config.simulationDistance}
                  onChange={(e) => onChangeConfig({ simulationDistance: Number(e.target.value) })}
                  className="w-full accent-emerald-500"
                />
              </div>
            </div>

            <label className="flex items-center justify-between gap-2 text-xs text-slate-300 cursor-pointer">
              <span>Prevent moving into unloaded chunks</span>
              <input
                type="checkbox"
                checked={opt.preventMovingIntoUnloadedChunks}
                onChange={(e) => updateOpt({ preventMovingIntoUnloadedChunks: e.target.checked })}
                className="w-4 h-4 accent-emerald-500"
              />
            </label>
            <label className="flex items-center justify-between gap-2 text-xs text-slate-300 cursor-pointer">
              <span>Async chunk writes (sync-chunk-writes=false)</span>
              <input
                type="checkbox"
                checked={!opt.syncChunkWrites}
                onChange={(e) => updateOpt({ syncChunkWrites: !e.target.checked })}
                className="w-4 h-4 accent-emerald-500"
              />
            </label>
          </div>

          {/* Redstone, Hoppers & Packet Compression */}
          <div className="rounded-xl border border-slate-800 bg-[#0B0F17]/70 p-4 space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Redstone, Hoppers & Packets
            </h3>
            <div className="space-y-1.5">
              <label htmlFor="opt-redstone" className="block text-xs text-slate-300">
                Paper Redstone Engine
              </label>
              <select
                id="opt-redstone"
                value={opt.redstoneImpl}
                onChange={(e) => updateOpt({ redstoneImpl: e.target.value as PaperRedstoneImpl })}
                className="w-full min-h-[38px] px-3 rounded-lg bg-[#111622] border border-slate-700 text-xs text-slate-100"
              >
                <option value="ALTERNATE_CURRENT">ALTERNATE_CURRENT (Fastest, Low MSPT)</option>
                <option value="EIGENCRAFT">EIGENCRAFT (Fast, Classic Paper)</option>
                <option value="VANILLA">VANILLA (Unoptimized)</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="opt-compression" className="block text-xs text-slate-300">
                Network Compression Threshold
              </label>
              <select
                id="opt-compression"
                value={opt.networkCompressionThreshold}
                onChange={(e) => updateOpt({ networkCompressionThreshold: Number(e.target.value) })}
                className="w-full min-h-[38px] px-3 rounded-lg bg-[#111622] border border-slate-700 text-xs text-slate-100"
              >
                <option value={256}>256 bytes (Recommended — Best Block Latency)</option>
                <option value={512}>512 bytes (Lower CPU, Slightly Larger Packets)</option>
                <option value={128}>128 bytes (Lower Bandwidth, Higher CPU)</option>
              </select>
            </div>
            <label className="flex items-center justify-between gap-2 text-xs text-slate-300 cursor-pointer">
              <span>Skip redundant hopper move events</span>
              <input
                type="checkbox"
                checked={opt.hopperDisableMoveEvent}
                onChange={(e) => updateOpt({ hopperDisableMoveEvent: e.target.checked })}
                className="w-4 h-4 accent-emerald-500"
              />
            </label>
          </div>
        </div>

        {/* Entity & Mob Spawn Limits Summary Row */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-xl border border-slate-800 bg-[#0B0F17]/70 p-4 space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Mob Spawning & Entity Activation (Preserves Farms)
            </h3>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label htmlFor="opt-mob-monsters" className="block text-slate-300 mb-1">
                  Monster Cap ({opt.mobLimitMonsters})
                </label>
                <input
                  id="opt-mob-monsters"
                  type="range"
                  min={25}
                  max={70}
                  value={opt.mobLimitMonsters}
                  onChange={(e) => updateOpt({ mobLimitMonsters: Number(e.target.value) })}
                  className="w-full accent-emerald-500"
                />
              </div>
              <div>
                <label htmlFor="opt-mob-animals" className="block text-slate-300 mb-1">
                  Animal Cap ({opt.mobLimitAnimals})
                </label>
                <input
                  id="opt-mob-animals"
                  type="range"
                  min={5}
                  max={20}
                  value={opt.mobLimitAnimals}
                  onChange={(e) => updateOpt({ mobLimitAnimals: Number(e.target.value) })}
                  className="w-full accent-emerald-500"
                />
              </div>
              <div>
                <label htmlFor="opt-act-monsters" className="block text-slate-300 mb-1">
                  Monster Activation ({opt.entityActivationMonsters} blocks)
                </label>
                <input
                  id="opt-act-monsters"
                  type="range"
                  min={16}
                  max={32}
                  value={opt.entityActivationMonsters}
                  onChange={(e) => updateOpt({ entityActivationMonsters: Number(e.target.value) })}
                  className="w-full accent-emerald-500"
                />
              </div>
              <div>
                <label htmlFor="opt-act-animals" className="block text-slate-300 mb-1">
                  Animal Activation ({opt.entityActivationAnimals} blocks)
                </label>
                <input
                  id="opt-act-animals"
                  type="range"
                  min={12}
                  max={32}
                  value={opt.entityActivationAnimals}
                  onChange={(e) => updateOpt({ entityActivationAnimals: Number(e.target.value) })}
                  className="w-full accent-emerald-500"
                />
              </div>
            </div>
            <label className="flex items-center justify-between gap-2 text-xs text-slate-300 cursor-pointer pt-1">
              <span>Per-player mob spawns (fair spawns for all 4 players)</span>
              <input
                type="checkbox"
                checked={opt.perPlayerMobSpawns}
                onChange={(e) => updateOpt({ perPlayerMobSpawns: e.target.checked })}
                className="w-4 h-4 accent-emerald-500"
              />
            </label>
          </div>

          {/* Generated Config Inspector */}
          <div className="rounded-xl border border-slate-800 bg-[#0B0F17]/70 p-4 space-y-2.5 flex flex-col">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Generated Paper/Spigot/Bukkit Config Preview
              </h3>
              <div className="flex flex-wrap gap-1">
                {previewFiles.map((file) => {
                  const shortName = file.path.split('/').pop() || file.path;
                  const active = activePreviewFile?.path === file.path;
                  return (
                    <button
                      key={file.path}
                      type="button"
                      onClick={() => setSelectedPreviewPath(file.path)}
                      className={`px-2 py-1 rounded text-[11px] font-mono cursor-pointer transition-colors ${
                        active
                          ? 'bg-emerald-600/20 text-emerald-300 border border-emerald-500/40'
                          : 'bg-slate-800/70 text-slate-400 hover:text-slate-200 border border-transparent'
                      }`}
                    >
                      {shortName}
                    </button>
                  );
                })}
              </div>
            </div>
            <pre className="flex-1 max-h-48 overflow-auto rounded-lg bg-[#070A10] border border-slate-800/90 p-3 text-[11px] font-mono text-slate-300 leading-relaxed">
              {activePreviewFile?.content ?? 'Generating PaperMC optimization files...'}
            </pre>
          </div>
        </div>
      </section>
    </div>
  );
}
