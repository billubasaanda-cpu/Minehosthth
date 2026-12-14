import type { MineHostServerConfig } from './minecraftGenerator';

export type PaperRedstoneImpl = 'ALTERNATE_CURRENT' | 'EIGENCRAFT' | 'VANILLA';
export type GcFlagProfile = 'auto' | 'aikar_standard' | 'aikar_12gb';

export interface PaperOptimizationSettings {
  redstoneImpl: PaperRedstoneImpl;
  syncChunkWrites: boolean;
  networkCompressionThreshold: number;
  entityBroadcastRangePercentage: number;
  maxAutoSaveChunksPerTick: number;
  preventMovingIntoUnloadedChunks: boolean;
  optimizeExplosions: boolean;
  perPlayerMobSpawns: boolean;
  hopperDisableMoveEvent: boolean;
  hopperIgnoreOccludingBlocks: boolean;
  hopperTransferTicks: number;
  hopperCheckTicks: number;
  mobSpawnRange: number;
  entityActivationAnimals: number;
  entityActivationMonsters: number;
  entityActivationRaiders: number;
  entityActivationVillagers: number;
  entityActivationMisc: number;
  entityTrackingPlayers: number;
  entityTrackingAnimals: number;
  entityTrackingMonsters: number;
  entityTrackingMisc: number;
  mobLimitMonsters: number;
  mobLimitAnimals: number;
  mobLimitWaterAnimals: number;
  mobLimitWaterAmbient: number;
  mobLimitAmbient: number;
  gcProfile: GcFlagProfile;
  chunkWorkerThreads: number;
  geyserCompressionLevel: number;
}

export interface LiveNetworkProbeTelemetry {
  target: string;
  dnsMs: number | null;
  tcpRttMs: number | null;
  jitterMs: number | null;
  packetLossPct: number | null;
}

export interface LiveServerTelemetry {
  collectedAt: string;
  tps1m: number | null;
  tps5m: number | null;
  tps15m: number | null;
  msptAvg: number | null;
  msptMax: number | null;
  cpuUsagePct: number | null;
  cpuCores: number | null;
  loadAvg1m: number | null;
  ramUsedMb: number | null;
  ramAllocatedMb: number | null;
  runnerTotalRamMb: number | null;
  gcYoungCount: number | null;
  gcFullCount: number | null;
  gcTotalPauseSec: number | null;
  playerCount: number | null;
  maxPlayers: number | null;
  entityCount: number | null;
  loadedChunks: number | null;
  diskReadKbPerSec: number | null;
  diskWriteKbPerSec: number | null;
  uptimeSeconds: number | null;
  lagSpikeCount: number;
  pluginWarnings: string[];
  networkProbe?: LiveNetworkProbeTelemetry | null;
}

export interface NetworkDiagnosticsResult {
  checkedAt: string;
  targetHost: string;
  targetPort: number;
  targetSource: 'live_java' | 'live_bedrock' | 'configured' | 'warden_signaling';
  dnsMs: number | null;
  resolvedIp: string | null;
  probesSent: number;
  probesSucceeded: number;
  packetLossPct: number;
  avgRttMs: number | null;
  minRttMs: number | null;
  maxRttMs: number | null;
  jitterMs: number | null;
  tcpStable: boolean;
  compressionAudit: {
    paperThreshold: number;
    geyserCompression: number;
    networkingMode: string;
    recommendation: string;
  };
  clientSideDisclaimer: string;
  error?: string;
}

export interface OptimizationConfigPatch {
  viewDistance?: number;
  simulationDistance?: number;
  ramMb?: number;
  enabledPlugins?: string[];
  optimization?: Partial<PaperOptimizationSettings>;
}

export type LagCategory =
  | 'tps'
  | 'mspt'
  | 'cpu'
  | 'memory_gc'
  | 'entities'
  | 'chunks'
  | 'plugins'
  | 'disk'
  | 'network';

export interface LagDiagnosticIssue {
  id: string;
  severity: 'critical' | 'warning' | 'info';
  category: LagCategory;
  detectedProblem: string;
  rootCause: string;
  recommendedFix: string;
  source: 'live_telemetry' | 'config_audit' | 'network_probe';
  canAutoFix: boolean;
  requiresRestart: boolean;
  configPatch?: OptimizationConfigPatch;
}

export interface ConfigDiffEntry {
  field: string;
  label: string;
  before: string;
  after: string;
  requiresRestart: boolean;
}

export interface OptimizationBackupSnapshot {
  id: string;
  createdAt: string;
  reason: string;
  config: MineHostServerConfig;
}

export interface PerformanceAnalysisResult {
  mode: 'live' | 'offline_audit';
  performanceScore: number | null;
  configHealthScore: number;
  summary: string;
  issues: LagDiagnosticIssue[];
  fourPlayerDiff: ConfigDiffEntry[];
  fourPlayerRequiresRestart: boolean;
}

export const CLIENT_NETWORK_DISCLAIMER =
  'Server-side optimization can reduce packet processing overhead, compression CPU cost, and tick delays, but it cannot fix client-side internet issues such as local Wi-Fi interference, mobile data packet loss, high ISP routing latency, or distance to the GitHub Actions runner region.';

export function createDefaultOptimizationSettings(): PaperOptimizationSettings {
  return {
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
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

export function validateOptimizationSettings(
  input?: Partial<PaperOptimizationSettings> | null,
): PaperOptimizationSettings {
  const base = createDefaultOptimizationSettings();
  if (!input || typeof input !== 'object') return base;

  const redstoneImpl: PaperRedstoneImpl =
    input.redstoneImpl === 'ALTERNATE_CURRENT' ||
    input.redstoneImpl === 'EIGENCRAFT' ||
    input.redstoneImpl === 'VANILLA'
      ? input.redstoneImpl
      : base.redstoneImpl;

  const gcProfile: GcFlagProfile =
    input.gcProfile === 'auto' || input.gcProfile === 'aikar_standard' || input.gcProfile === 'aikar_12gb'
      ? input.gcProfile
      : base.gcProfile;

  const rawComp = Number(input.networkCompressionThreshold);
  const networkCompressionThreshold =
    rawComp === -1
      ? -1
      : clampInt(input.networkCompressionThreshold, 64, 1024, base.networkCompressionThreshold);

  return {
    redstoneImpl,
    syncChunkWrites: typeof input.syncChunkWrites === 'boolean' ? input.syncChunkWrites : base.syncChunkWrites,
    networkCompressionThreshold,
    entityBroadcastRangePercentage: clampInt(
      input.entityBroadcastRangePercentage,
      40,
      100,
      base.entityBroadcastRangePercentage,
    ),
    maxAutoSaveChunksPerTick: clampInt(input.maxAutoSaveChunksPerTick, 4, 24, base.maxAutoSaveChunksPerTick),
    preventMovingIntoUnloadedChunks:
      typeof input.preventMovingIntoUnloadedChunks === 'boolean'
        ? input.preventMovingIntoUnloadedChunks
        : base.preventMovingIntoUnloadedChunks,
    optimizeExplosions:
      typeof input.optimizeExplosions === 'boolean' ? input.optimizeExplosions : base.optimizeExplosions,
    perPlayerMobSpawns:
      typeof input.perPlayerMobSpawns === 'boolean' ? input.perPlayerMobSpawns : base.perPlayerMobSpawns,
    hopperDisableMoveEvent:
      typeof input.hopperDisableMoveEvent === 'boolean' ? input.hopperDisableMoveEvent : base.hopperDisableMoveEvent,
    hopperIgnoreOccludingBlocks:
      typeof input.hopperIgnoreOccludingBlocks === 'boolean'
        ? input.hopperIgnoreOccludingBlocks
        : base.hopperIgnoreOccludingBlocks,
    hopperTransferTicks: clampInt(input.hopperTransferTicks, 8, 24, base.hopperTransferTicks),
    hopperCheckTicks: clampInt(input.hopperCheckTicks, 1, 8, base.hopperCheckTicks),
    mobSpawnRange: clampInt(input.mobSpawnRange, 3, 8, base.mobSpawnRange),
    entityActivationAnimals: clampInt(input.entityActivationAnimals, 12, 32, base.entityActivationAnimals),
    entityActivationMonsters: clampInt(input.entityActivationMonsters, 16, 32, base.entityActivationMonsters),
    entityActivationRaiders: clampInt(input.entityActivationRaiders, 24, 48, base.entityActivationRaiders),
    entityActivationVillagers: clampInt(input.entityActivationVillagers, 16, 32, base.entityActivationVillagers),
    entityActivationMisc: clampInt(input.entityActivationMisc, 8, 24, base.entityActivationMisc),
    entityTrackingPlayers: clampInt(input.entityTrackingPlayers, 32, 64, base.entityTrackingPlayers),
    entityTrackingAnimals: clampInt(input.entityTrackingAnimals, 32, 64, base.entityTrackingAnimals),
    entityTrackingMonsters: clampInt(input.entityTrackingMonsters, 32, 64, base.entityTrackingMonsters),
    entityTrackingMisc: clampInt(input.entityTrackingMisc, 16, 48, base.entityTrackingMisc),
    mobLimitMonsters: clampInt(input.mobLimitMonsters, 20, 70, base.mobLimitMonsters),
    mobLimitAnimals: clampInt(input.mobLimitAnimals, 5, 20, base.mobLimitAnimals),
    mobLimitWaterAnimals: clampInt(input.mobLimitWaterAnimals, 2, 10, base.mobLimitWaterAnimals),
    mobLimitWaterAmbient: clampInt(input.mobLimitWaterAmbient, 5, 25, base.mobLimitWaterAmbient),
    mobLimitAmbient: clampInt(input.mobLimitAmbient, 1, 15, base.mobLimitAmbient),
    gcProfile,
    chunkWorkerThreads: clampInt(input.chunkWorkerThreads, 0, 8, base.chunkWorkerThreads),
    geyserCompressionLevel: clampInt(input.geyserCompressionLevel, 1, 9, base.geyserCompressionLevel),
  };
}

export interface JvmGcFlagSelection {
  profileApplied: 'aikar_standard' | 'aikar_12gb';
  g1NewSizePercent: number;
  g1MaxNewSizePercent: number;
  g1HeapRegionSize: '8M' | '16M';
  g1ReservePercent: number;
  initiatingHeapOccupancyPercent: number;
  flags: string[];
}

/**
 * Selects official Aikar G1GC flags tailored to heap size.
 * >= 10240 MB (including 12GB / 12288 MB) uses 16M heap regions and 40%/50% young gen
 * to prevent long Stop-The-World GC pauses that cause block-break and movement delays.
 */
export function selectJvmGcFlags(ramMb: number, gcProfile: GcFlagProfile = 'auto'): JvmGcFlagSelection {
  const useLargeHeap = gcProfile === 'aikar_12gb' || (gcProfile === 'auto' && ramMb >= 10240);

  const g1NewSizePercent = useLargeHeap ? 40 : 30;
  const g1MaxNewSizePercent = useLargeHeap ? 50 : 40;
  const g1HeapRegionSize: '8M' | '16M' = useLargeHeap ? '16M' : '8M';
  const g1ReservePercent = useLargeHeap ? 15 : 20;
  const initiatingHeapOccupancyPercent = useLargeHeap ? 20 : 15;

  const flags = [
    '-XX:+UseG1GC',
    '-XX:+ParallelRefProcEnabled',
    '-XX:MaxGCPauseMillis=200',
    '-XX:+UnlockExperimentalVMOptions',
    '-XX:+DisableExplicitGC',
    '-XX:+AlwaysPreTouch',
    `-XX:G1NewSizePercent=${g1NewSizePercent}`,
    `-XX:G1MaxNewSizePercent=${g1MaxNewSizePercent}`,
    `-XX:G1HeapRegionSize=${g1HeapRegionSize}`,
    `-XX:G1ReservePercent=${g1ReservePercent}`,
    '-XX:G1HeapWastePercent=5',
    '-XX:G1MixedGCCountTarget=4',
    `-XX:InitiatingHeapOccupancyPercent=${initiatingHeapOccupancyPercent}`,
    '-XX:G1MixedGCLiveThresholdPercent=90',
    '-XX:G1RSetUpdatingPauseTimePercent=5',
    '-XX:SurvivorRatio=32',
    '-XX:+PerfDisableSharedMem',
    '-XX:MaxTenuringThreshold=1',
    '-Dusing.aikars.flags=https://mcflags.emc.gs',
    '-Daikars.new.flags=true',
  ];

  return {
    profileApplied: useLargeHeap ? 'aikar_12gb' : 'aikar_standard',
    g1NewSizePercent,
    g1MaxNewSizePercent,
    g1HeapRegionSize,
    g1ReservePercent,
    initiatingHeapOccupancyPercent,
    flags,
  };
}

/**
 * Parses PaperMC console output (logs/latest.log lines) for real TPS, MSPT,
 * player count, "Can't keep up!" tick overload warnings, and plugin warnings.
 */
export function parseConsoleMetrics(lines: string[]): {
  tps1m: number | null;
  tps5m: number | null;
  tps15m: number | null;
  msptAvg: number | null;
  msptMax: number | null;
  playerCount: number | null;
  maxPlayers: number | null;
  lagSpikeCount: number;
  pluginWarnings: string[];
} {
  let tps1m: number | null = null;
  let tps5m: number | null = null;
  let tps15m: number | null = null;
  let msptAvg: number | null = null;
  let msptMax: number | null = null;
  let playerCount: number | null = null;
  let maxPlayers: number | null = null;
  let lagSpikeCount = 0;
  const pluginWarningSet = new Set<string>();

  for (const rawLine of lines) {
    // Strip ANSI color escape codes if present
    const line = rawLine.replace(/\x1b\[[0-9;]*m/g, '');

    // Paper /tps output: "TPS from last 1m, 5m, 15m: 20.0, 19.95, 19.8" (may have * prefix like *20.0)
    const tpsMatch = line.match(
      /TPS from last\s+(?:5s,\s*)?1m,\s*5m,\s*15m:\s*\*?([0-9]+(?:\.[0-9]+)?),\s*\*?([0-9]+(?:\.[0-9]+)?),\s*\*?([0-9]+(?:\.[0-9]+)?)/i,
    );
    if (tpsMatch) {
      tps1m = Math.min(20, Number(tpsMatch[1]));
      tps5m = Math.min(20, Number(tpsMatch[2]));
      tps15m = Math.min(20, Number(tpsMatch[3]));
    }

    // Paper /mspt output: "5s: 12.3/14.5/28.1" or "10s: 11.2/13.4/24.0" (avg/median/max or min/median/max)
    const msptMatch = line.match(
      /(?:5s|10s|1m)\s*:\s*([0-9]+(?:\.[0-9]+)?)\s*\/\s*([0-9]+(?:\.[0-9]+)?)\s*\/\s*([0-9]+(?:\.[0-9]+)?)/i,
    );
    if (msptMatch) {
      msptAvg = Number(msptMatch[2]);
      msptMax = Number(msptMatch[3]);
    }

    // Paper /list output: "There are 3 of a max of 10 players online"
    const listMatch = line.match(/There are\s+(\d+)\s+of a max of\s+(\d+)\s+players online/i);
    if (listMatch) {
      playerCount = Number(listMatch[1]);
      maxPlayers = Number(listMatch[2]);
    }

    if (/Can't keep up!/i.test(line)) {
      lagSpikeCount += 1;
    }

    // Detect plugin errors/watchdog warnings in Paper logs
    const pluginErr = line.match(/\[([A-Za-z0-9_-]{2,32})\]\s*(?:Task #|Could not pass event|Error|Exception|Nag author|took \d+ms)/i);
    if (pluginErr && pluginErr[1]) {
      const name = pluginErr[1];
      if (!['Server', 'WARN', 'ERROR', 'INFO', 'Paper'].includes(name)) {
        pluginWarningSet.add(`${name}: ${line.trim().slice(0, 140)}`);
      }
    }
  }

  return {
    tps1m,
    tps5m,
    tps15m,
    msptAvg,
    msptMax,
    playerCount,
    maxPlayers,
    lagSpikeCount,
    pluginWarnings: Array.from(pluginWarningSet).slice(0, 8),
  };
}

function toFiniteNumberOrNull(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function sanitizeLiveTelemetry(
  raw: unknown,
  consoleTail?: string[],
): LiveServerTelemetry | null {
  const parsedConsole = Array.isArray(consoleTail) && consoleTail.length > 0 ? parseConsoleMetrics(consoleTail) : null;
  if (!raw || typeof raw !== 'object') {
    if (!parsedConsole) return null;
    const hasAnyParsed =
      parsedConsole.tps1m !== null ||
      parsedConsole.msptAvg !== null ||
      parsedConsole.playerCount !== null ||
      parsedConsole.lagSpikeCount > 0;
    if (!hasAnyParsed) return null;
    return {
      collectedAt: new Date().toISOString(),
      tps1m: parsedConsole.tps1m,
      tps5m: parsedConsole.tps5m,
      tps15m: parsedConsole.tps15m,
      msptAvg: parsedConsole.msptAvg,
      msptMax: parsedConsole.msptMax,
      cpuUsagePct: null,
      cpuCores: null,
      loadAvg1m: null,
      ramUsedMb: null,
      ramAllocatedMb: null,
      runnerTotalRamMb: null,
      gcYoungCount: null,
      gcFullCount: null,
      gcTotalPauseSec: null,
      playerCount: parsedConsole.playerCount,
      maxPlayers: parsedConsole.maxPlayers,
      entityCount: null,
      loadedChunks: null,
      diskReadKbPerSec: null,
      diskWriteKbPerSec: null,
      uptimeSeconds: null,
      lagSpikeCount: parsedConsole.lagSpikeCount,
      pluginWarnings: parsedConsole.pluginWarnings,
      networkProbe: null,
    };
  }

  const obj = raw as Record<string, unknown>;
  const rawNet = obj['networkProbe'] && typeof obj['networkProbe'] === 'object'
    ? (obj['networkProbe'] as Record<string, unknown>)
    : null;

  return {
    collectedAt: typeof obj['collectedAt'] === 'string' && obj['collectedAt'] ? obj['collectedAt'] : new Date().toISOString(),
    tps1m: toFiniteNumberOrNull(obj['tps1m']) ?? parsedConsole?.tps1m ?? null,
    tps5m: toFiniteNumberOrNull(obj['tps5m']) ?? parsedConsole?.tps5m ?? null,
    tps15m: toFiniteNumberOrNull(obj['tps15m']) ?? parsedConsole?.tps15m ?? null,
    msptAvg: toFiniteNumberOrNull(obj['msptAvg']) ?? parsedConsole?.msptAvg ?? null,
    msptMax: toFiniteNumberOrNull(obj['msptMax']) ?? parsedConsole?.msptMax ?? null,
    cpuUsagePct: toFiniteNumberOrNull(obj['cpuUsagePct']),
    cpuCores: toFiniteNumberOrNull(obj['cpuCores']),
    loadAvg1m: toFiniteNumberOrNull(obj['loadAvg1m']),
    ramUsedMb: toFiniteNumberOrNull(obj['ramUsedMb']),
    ramAllocatedMb: toFiniteNumberOrNull(obj['ramAllocatedMb']),
    runnerTotalRamMb: toFiniteNumberOrNull(obj['runnerTotalRamMb']),
    gcYoungCount: toFiniteNumberOrNull(obj['gcYoungCount']),
    gcFullCount: toFiniteNumberOrNull(obj['gcFullCount']),
    gcTotalPauseSec: toFiniteNumberOrNull(obj['gcTotalPauseSec']),
    playerCount: toFiniteNumberOrNull(obj['playerCount']) ?? parsedConsole?.playerCount ?? null,
    maxPlayers: toFiniteNumberOrNull(obj['maxPlayers']) ?? parsedConsole?.maxPlayers ?? null,
    entityCount: toFiniteNumberOrNull(obj['entityCount']),
    loadedChunks: toFiniteNumberOrNull(obj['loadedChunks']),
    diskReadKbPerSec: toFiniteNumberOrNull(obj['diskReadKbPerSec']),
    diskWriteKbPerSec: toFiniteNumberOrNull(obj['diskWriteKbPerSec']),
    uptimeSeconds: toFiniteNumberOrNull(obj['uptimeSeconds']),
    lagSpikeCount: Math.max(
      toFiniteNumberOrNull(obj['lagSpikeCount']) ?? 0,
      parsedConsole?.lagSpikeCount ?? 0,
    ),
    pluginWarnings: Array.isArray(obj['pluginWarnings'])
      ? obj['pluginWarnings'].map((s) => String(s)).slice(0, 8)
      : parsedConsole?.pluginWarnings ?? [],
    networkProbe: rawNet
      ? {
          target: String(rawNet['target'] || ''),
          dnsMs: toFiniteNumberOrNull(rawNet['dnsMs']),
          tcpRttMs: toFiniteNumberOrNull(rawNet['tcpRttMs']),
          jitterMs: toFiniteNumberOrNull(rawNet['jitterMs']),
          packetLossPct: toFiniteNumberOrNull(rawNet['packetLossPct']),
        }
      : null,
  };
}

/**
 * Computes a deterministic 0–100 Config Health score from Paper/Spigot/Bukkit/JVM/network settings.
 */
export function computeConfigHealthScore(config: MineHostServerConfig): number {
  const opt = validateOptimizationSettings(config.optimization);
  let score = 100;

  if (config.viewDistance > 8) score -= 14;
  else if (config.viewDistance > 7) score -= 6;

  if (config.simulationDistance > 6) score -= 14;
  else if (config.simulationDistance > 5) score -= 5;

  if (opt.syncChunkWrites) score -= 16;
  if (opt.redstoneImpl === 'VANILLA') score -= 10;
  if (!opt.hopperDisableMoveEvent) score -= 8;
  if (!opt.preventMovingIntoUnloadedChunks) score -= 10;
  if (!opt.perPlayerMobSpawns) score -= 8;
  if (!opt.optimizeExplosions) score -= 5;
  if (opt.networkCompressionThreshold < 128 || opt.networkCompressionThreshold > 512) score -= 6;
  if (config.ramMb >= 10240 && opt.gcProfile === 'aikar_standard') score -= 12;
  if (!config.enabledPlugins.includes('spark')) score -= 6;
  if (config.enabledPlugins.includes('libre-login')) score -= 10;
  if (config.geyserEnabled && opt.geyserCompressionLevel > 2) score -= 6;

  return Math.max(0, Math.min(100, Math.round(score)));
}

/**
 * Computes a real 0–100 Live Performance Score ONLY when live telemetry is present.
 * Returns null when the server is offline so the UI never displays fabricated metrics.
 */
export function computeLivePerformanceScore(
  telemetry: LiveServerTelemetry | null,
  networkDiag?: NetworkDiagnosticsResult | null,
): number | null {
  if (!telemetry) return null;

  const hasSignal =
    telemetry.tps1m !== null ||
    telemetry.msptAvg !== null ||
    telemetry.cpuUsagePct !== null ||
    telemetry.ramUsedMb !== null;

  if (!hasSignal) return null;

  let score = 100;

  if (telemetry.tps1m !== null) {
    if (telemetry.tps1m < 15) score -= 40;
    else if (telemetry.tps1m < 17.5) score -= 25;
    else if (telemetry.tps1m < 19.0) score -= 12;
    else if (telemetry.tps1m < 19.6) score -= 4;
  }

  if (telemetry.msptAvg !== null) {
    if (telemetry.msptAvg > 50) score -= 35;
    else if (telemetry.msptAvg > 40) score -= 20;
    else if (telemetry.msptAvg > 30) score -= 10;
    else if (telemetry.msptAvg > 22) score -= 4;
  }

  if (telemetry.cpuUsagePct !== null) {
    if (telemetry.cpuUsagePct > 92) score -= 20;
    else if (telemetry.cpuUsagePct > 80) score -= 10;
  }

  if (telemetry.ramUsedMb !== null && telemetry.ramAllocatedMb !== null && telemetry.ramAllocatedMb > 0) {
    const ramPct = (telemetry.ramUsedMb / telemetry.ramAllocatedMb) * 100;
    if (ramPct > 92) score -= 18;
    else if (ramPct > 85) score -= 10;
  }

  if (telemetry.gcFullCount !== null && telemetry.gcFullCount >= 3) {
    score -= Math.min(15, telemetry.gcFullCount * 3);
  }

  if (telemetry.lagSpikeCount > 0) {
    score -= Math.min(15, telemetry.lagSpikeCount * 4);
  }

  const rtt = networkDiag?.avgRttMs ?? telemetry.networkProbe?.tcpRttMs ?? null;
  if (rtt !== null) {
    if (rtt > 250) score -= 12;
    else if (rtt > 150) score -= 6;
  }

  return Math.max(0, Math.min(100, Math.round(score)));
}

/**
 * Builds the targeted low-lag 4-player optimization patch while preserving the user's
 * 12GB RAM configuration (and all unrelated server/plugin/networking settings).
 */
export function buildFourPlayerOptimalPatch(config: MineHostServerConfig): OptimizationConfigPatch {
  const opt = validateOptimizationSettings(config.optimization);
  const patchOpt: Partial<PaperOptimizationSettings> = {};
  const patch: OptimizationConfigPatch = {};

  if (config.viewDistance > 6) patch.viewDistance = 6;
  if (config.simulationDistance > 5) patch.simulationDistance = 5;

  if (opt.syncChunkWrites !== false) patchOpt.syncChunkWrites = false;
  if (opt.redstoneImpl !== 'ALTERNATE_CURRENT') patchOpt.redstoneImpl = 'ALTERNATE_CURRENT';
  if (opt.networkCompressionThreshold !== 256) patchOpt.networkCompressionThreshold = 256;
  if (opt.entityBroadcastRangePercentage > 70) patchOpt.entityBroadcastRangePercentage = 70;
  if (opt.maxAutoSaveChunksPerTick > 8) patchOpt.maxAutoSaveChunksPerTick = 8;
  if (!opt.preventMovingIntoUnloadedChunks) patchOpt.preventMovingIntoUnloadedChunks = true;
  if (!opt.optimizeExplosions) patchOpt.optimizeExplosions = true;
  if (!opt.perPlayerMobSpawns) patchOpt.perPlayerMobSpawns = true;
  if (!opt.hopperDisableMoveEvent) patchOpt.hopperDisableMoveEvent = true;
  if (!opt.hopperIgnoreOccludingBlocks) patchOpt.hopperIgnoreOccludingBlocks = true;
  if (opt.hopperCheckTicks < 3) patchOpt.hopperCheckTicks = 3;
  if (opt.mobSpawnRange > 5) patchOpt.mobSpawnRange = 5;
  if (opt.entityActivationAnimals > 20) patchOpt.entityActivationAnimals = 20;
  if (opt.entityActivationMonsters > 24) patchOpt.entityActivationMonsters = 24;
  if (opt.entityActivationMisc > 12) patchOpt.entityActivationMisc = 12;
  if (opt.mobLimitMonsters > 50) patchOpt.mobLimitMonsters = 50;
  if (opt.mobLimitAnimals > 10) patchOpt.mobLimitAnimals = 10;
  if (config.geyserEnabled && opt.geyserCompressionLevel !== 1) patchOpt.geyserCompressionLevel = 1;

  // Preserve 12GB RAM if configured and ensure Aikar 12GB GC profile is used
  if (config.ramMb >= 10240 && opt.gcProfile === 'aikar_standard') {
    patchOpt.gcProfile = 'auto';
  }

  // Ensure Spark profiler is enabled for live MSPT/GC/plugin diagnostics
  const nextPlugins = new Set(config.enabledPlugins);
  let pluginsChanged = false;
  if (!nextPlugins.has('spark')) {
    nextPlugins.add('spark');
    pluginsChanged = true;
  }
  if (pluginsChanged) {
    patch.enabledPlugins = Array.from(nextPlugins);
  }

  if (Object.keys(patchOpt).length > 0) {
    patch.optimization = patchOpt;
  }

  return patch;
}

export function applyOptimizationPatch(
  config: MineHostServerConfig,
  patch: OptimizationConfigPatch,
): MineHostServerConfig {
  const currentOpt = validateOptimizationSettings(config.optimization);
  const nextOpt = patch.optimization
    ? validateOptimizationSettings({ ...currentOpt, ...patch.optimization })
    : currentOpt;

  return {
    ...config,
    ...(typeof patch.viewDistance === 'number' ? { viewDistance: patch.viewDistance } : {}),
    ...(typeof patch.simulationDistance === 'number' ? { simulationDistance: patch.simulationDistance } : {}),
    ...(typeof patch.ramMb === 'number' ? { ramMb: patch.ramMb } : {}),
    ...(Array.isArray(patch.enabledPlugins) ? { enabledPlugins: patch.enabledPlugins } : {}),
    optimization: nextOpt,
  };
}

const OPTIMIZATION_FIELD_META: Record<
  keyof PaperOptimizationSettings,
  { label: string; requiresRestart: boolean }
> = {
  redstoneImpl: { label: 'Paper Redstone Engine', requiresRestart: true },
  syncChunkWrites: { label: 'Sync Chunk Writes (server.properties)', requiresRestart: true },
  networkCompressionThreshold: { label: 'Network Compression Threshold', requiresRestart: true },
  entityBroadcastRangePercentage: { label: 'Entity Broadcast Range %', requiresRestart: true },
  maxAutoSaveChunksPerTick: { label: 'Max Auto-Save Chunks/Tick', requiresRestart: true },
  preventMovingIntoUnloadedChunks: { label: 'Prevent Moving Into Unloaded Chunks', requiresRestart: true },
  optimizeExplosions: { label: 'Paper Optimize Explosions', requiresRestart: true },
  perPlayerMobSpawns: { label: 'Per-Player Mob Spawns', requiresRestart: true },
  hopperDisableMoveEvent: { label: 'Hopper Disable Move Event', requiresRestart: true },
  hopperIgnoreOccludingBlocks: { label: 'Hopper Ignore Occluding Blocks', requiresRestart: true },
  hopperTransferTicks: { label: 'Hopper Transfer Ticks', requiresRestart: true },
  hopperCheckTicks: { label: 'Hopper Check Ticks', requiresRestart: true },
  mobSpawnRange: { label: 'Spigot Mob Spawn Range', requiresRestart: true },
  entityActivationAnimals: { label: 'Entity Activation (Animals)', requiresRestart: true },
  entityActivationMonsters: { label: 'Entity Activation (Monsters)', requiresRestart: true },
  entityActivationRaiders: { label: 'Entity Activation (Raiders)', requiresRestart: true },
  entityActivationVillagers: { label: 'Entity Activation (Villagers)', requiresRestart: true },
  entityActivationMisc: { label: 'Entity Activation (Misc)', requiresRestart: true },
  entityTrackingPlayers: { label: 'Entity Tracking (Players)', requiresRestart: true },
  entityTrackingAnimals: { label: 'Entity Tracking (Animals)', requiresRestart: true },
  entityTrackingMonsters: { label: 'Entity Tracking (Monsters)', requiresRestart: true },
  entityTrackingMisc: { label: 'Entity Tracking (Misc)', requiresRestart: true },
  mobLimitMonsters: { label: 'Bukkit Monster Spawn Limit', requiresRestart: true },
  mobLimitAnimals: { label: 'Bukkit Animal Spawn Limit', requiresRestart: true },
  mobLimitWaterAnimals: { label: 'Bukkit Water Animal Limit', requiresRestart: true },
  mobLimitWaterAmbient: { label: 'Bukkit Water Ambient Limit', requiresRestart: true },
  mobLimitAmbient: { label: 'Bukkit Ambient Mob Limit', requiresRestart: true },
  gcProfile: { label: 'JVM G1GC Flag Profile', requiresRestart: true },
  chunkWorkerThreads: { label: 'Paper Chunk Worker Threads', requiresRestart: true },
  geyserCompressionLevel: { label: 'Geyser Bedrock Compression Level', requiresRestart: true },
};

export function computeConfigDiff(
  before: MineHostServerConfig,
  after: MineHostServerConfig,
): { entries: ConfigDiffEntry[]; requiresRestart: boolean } {
  const entries: ConfigDiffEntry[] = [];

  if (before.viewDistance !== after.viewDistance) {
    entries.push({
      field: 'viewDistance',
      label: 'View Distance (chunks)',
      before: String(before.viewDistance),
      after: String(after.viewDistance),
      requiresRestart: true,
    });
  }
  if (before.simulationDistance !== after.simulationDistance) {
    entries.push({
      field: 'simulationDistance',
      label: 'Simulation Distance (chunks)',
      before: String(before.simulationDistance),
      after: String(after.simulationDistance),
      requiresRestart: true,
    });
  }
  if (before.ramMb !== after.ramMb) {
    entries.push({
      field: 'ramMb',
      label: 'JVM Heap Allocation (MB)',
      before: `${before.ramMb} MB`,
      after: `${after.ramMb} MB`,
      requiresRestart: true,
    });
  }

  const beforePlugins = [...before.enabledPlugins].sort().join(', ');
  const afterPlugins = [...after.enabledPlugins].sort().join(', ');
  if (beforePlugins !== afterPlugins) {
    const added = after.enabledPlugins.filter((p) => !before.enabledPlugins.includes(p));
    const removed = before.enabledPlugins.filter((p) => !after.enabledPlugins.includes(p));
    entries.push({
      field: 'enabledPlugins',
      label: 'Enabled Plugins',
      before: removed.length ? `Removed: ${removed.join(', ')}` : `${before.enabledPlugins.length} plugins`,
      after: added.length ? `Added: ${added.join(', ')}` : `${after.enabledPlugins.length} plugins`,
      requiresRestart: true,
    });
  }

  const beforeOpt = validateOptimizationSettings(before.optimization);
  const afterOpt = validateOptimizationSettings(after.optimization);
  for (const key of Object.keys(OPTIMIZATION_FIELD_META) as Array<keyof PaperOptimizationSettings>) {
    if (beforeOpt[key] !== afterOpt[key]) {
      const meta = OPTIMIZATION_FIELD_META[key];
      entries.push({
        field: `optimization.${key}`,
        label: meta.label,
        before: String(beforeOpt[key]),
        after: String(afterOpt[key]),
        requiresRestart: meta.requiresRestart,
      });
    }
  }

  return {
    entries,
    requiresRestart: entries.some((e) => e.requiresRestart),
  };
}

/**
 * Smart Lag Detection Engine: analyzes real server telemetry, current Paper/Spigot/JVM
 * configuration, and optional live network diagnostics to pinpoint actual lag causes
 * instead of randomly toggling settings.
 */
export function detectLagIssues(
  config: MineHostServerConfig,
  telemetry: LiveServerTelemetry | null,
  networkDiag?: NetworkDiagnosticsResult | null,
): LagDiagnosticIssue[] {
  const issues: LagDiagnosticIssue[] = [];
  const opt = validateOptimizationSettings(config.optimization);

  // 1. Live MSPT spike / overload (direct cause of block breaking & placement delay)
  if (telemetry && telemetry.msptAvg !== null && telemetry.msptAvg > 35) {
    const severe = telemetry.msptAvg > 50;
    const patch = buildFourPlayerOptimalPatch(config);
    const hasPatch = Object.keys(patch).length > 0;
    issues.push({
      id: 'live-high-mspt',
      severity: severe ? 'critical' : 'warning',
      category: 'mspt',
      detectedProblem: `High MSPT detected (${telemetry.msptAvg.toFixed(1)} ms/tick${telemetry.msptMax !== null ? `, peak ${telemetry.msptMax.toFixed(1)} ms` : ''})`,
      rootCause:
        'Each Minecraft tick has a strict 50ms budget (20 TPS). When MSPT exceeds 35–50ms, block break/place confirmations, mob hits, and movement packets queue behind slow server ticks.',
      recommendedFix: hasPatch
        ? 'Apply Paper tick-budget optimizations (simulation-distance 5, ALTERNATE_CURRENT redstone, hopper move-event skip, and entity activation limits) to bring MSPT under 25ms.'
        : 'Server configs are already tuned — inspect `/spark profiler` in-game to identify a specific farm, redstone clock, or plugin causing tick spikes.',
      source: 'live_telemetry',
      canAutoFix: hasPatch,
      requiresRestart: true,
      configPatch: hasPatch ? patch : undefined,
    });
  }

  // 2. Live Low TPS
  if (telemetry && telemetry.tps1m !== null && telemetry.tps1m < 19.0) {
    const severe = telemetry.tps1m < 17.5;
    const patch: OptimizationConfigPatch = {
      simulationDistance: Math.min(config.simulationDistance, 5),
      optimization: {
        perPlayerMobSpawns: true,
        hopperDisableMoveEvent: true,
        redstoneImpl: 'ALTERNATE_CURRENT',
        entityActivationMonsters: Math.min(opt.entityActivationMonsters, 24),
        entityActivationAnimals: Math.min(opt.entityActivationAnimals, 20),
      },
    };
    issues.push({
      id: 'live-low-tps',
      severity: severe ? 'critical' : 'warning',
      category: 'tps',
      detectedProblem: `Low Server TPS (${telemetry.tps1m.toFixed(2)} 1m${telemetry.tps5m !== null ? ` / ${telemetry.tps5m.toFixed(2)} 5m` : ''})`,
      rootCause:
        'The main server thread cannot complete 20 game ticks per second, causing rubberbanding, delayed block drops, and sluggish mob AI.',
      recommendedFix:
        'Tighten simulation-distance to 5, enable per-player mob spawns, disable redundant hopper move events, and switch Paper redstone to ALTERNATE_CURRENT.',
      source: 'live_telemetry',
      canAutoFix: true,
      requiresRestart: true,
      configPatch: patch,
    });
  }

  // 3. Live CPU bottleneck
  if (telemetry && telemetry.cpuUsagePct !== null && telemetry.cpuUsagePct >= 82) {
    const patch: OptimizationConfigPatch = {
      viewDistance: Math.min(config.viewDistance, 6),
      simulationDistance: Math.min(config.simulationDistance, 5),
      optimization: {
        optimizeExplosions: true,
        redstoneImpl: 'ALTERNATE_CURRENT',
        geyserCompressionLevel: 1,
        networkCompressionThreshold: 256,
      },
    };
    issues.push({
      id: 'live-cpu-bottleneck',
      severity: telemetry.cpuUsagePct >= 92 ? 'critical' : 'warning',
      category: 'cpu',
      detectedProblem: `CPU Bottleneck (${telemetry.cpuUsagePct.toFixed(0)}% utilization${telemetry.cpuCores ? ` on ${telemetry.cpuCores} vCPU` : ''})`,
      rootCause:
        'GitHub Actions standard runners provide 4 vCPUs; heavy chunk generation, high compression levels, or large simulation distances saturate CPU cores and stall tick processing.',
      recommendedFix:
        'Cap view/simulation distance (6/5), set Geyser compression level to 1, set Paper network compression threshold to 256, and pre-generate chunks with Chunky when players are offline.',
      source: 'live_telemetry',
      canAutoFix: true,
      requiresRestart: true,
      configPatch: patch,
    });
  }

  // 4. Memory / GC Pressure (Live OR 12GB GC flag mismatch)
  if (
    telemetry &&
    telemetry.ramUsedMb !== null &&
    telemetry.ramAllocatedMb !== null &&
    telemetry.ramAllocatedMb > 0 &&
    (telemetry.ramUsedMb / telemetry.ramAllocatedMb >= 0.85 || (telemetry.gcFullCount ?? 0) >= 3)
  ) {
    const pct = Math.round((telemetry.ramUsedMb / telemetry.ramAllocatedMb) * 100);
    const desiredGc: GcFlagProfile = telemetry.ramAllocatedMb >= 10240 ? 'aikar_12gb' : 'auto';
    issues.push({
      id: 'live-memory-gc-pressure',
      severity: pct >= 92 || (telemetry.gcFullCount ?? 0) >= 5 ? 'critical' : 'warning',
      category: 'memory_gc',
      detectedProblem: `Memory / GC Pressure (${telemetry.ramUsedMb} MB / ${telemetry.ramAllocatedMb} MB — ${pct}%${telemetry.gcFullCount ? `, ${telemetry.gcFullCount} Full GCs` : ''})`,
      rootCause:
        'High heap occupancy or frequent Full GC collections freeze the entire JVM thread (Stop-The-World pauses), causing sudden 1–3 second freezes during block breaking and combat.',
      recommendedFix:
        'Use Aikar G1GC flags tuned for your heap size (16M regions for 10–12GB heaps) and reduce view-distance to release loaded chunk memory.',
      source: 'live_telemetry',
      canAutoFix: true,
      requiresRestart: true,
      configPatch: {
        viewDistance: Math.min(config.viewDistance, 6),
        optimization: {
          gcProfile: desiredGc,
          maxAutoSaveChunksPerTick: 8,
        },
      },
    });
  } else if (config.ramMb >= 10240 && opt.gcProfile === 'aikar_standard') {
    issues.push({
      id: 'config-12gb-gc-mismatch',
      severity: 'warning',
      category: 'memory_gc',
      detectedProblem: `12GB Heap (${config.ramMb} MB) is using standard 8M-region G1GC flags`,
      rootCause:
        'Heaps >= 10GB running 8M G1 regions and 30% young gen experience excessive humongous allocations and longer Stop-The-World GC pauses that feel like block-break lag.',
      recommendedFix:
        'Switch JVM GC Profile to Auto (or Aikar 12GB) so Paper launches with -XX:G1HeapRegionSize=16M, G1NewSizePercent=40, G1MaxNewSizePercent=50, and IHOP=20 while preserving your 12GB RAM setting.',
      source: 'config_audit',
      canAutoFix: true,
      requiresRestart: true,
      configPatch: {
        optimization: { gcProfile: 'auto' },
      },
    });
  }

  // 5. Runner RAM headroom check when 12GB is requested on a smaller runner
  if (
    telemetry &&
    telemetry.runnerTotalRamMb !== null &&
    config.ramMb > telemetry.runnerTotalRamMb - 2048
  ) {
    const safeMb = Math.max(2048, Math.floor((telemetry.runnerTotalRamMb - 2048) / 512) * 512);
    issues.push({
      id: 'runner-ram-cap-notice',
      severity: 'info',
      category: 'memory_gc',
      detectedProblem: `Configured ${config.ramMb} MB exceeds safe runner headroom (${telemetry.runnerTotalRamMb} MB total RAM)`,
      rootCause:
        'GitHub Actions Ubuntu runners reserve ~2GB for Linux OS, Docker/tunnel agents, and JVM off-heap buffers. Allocating more triggers Linux OOM killer.',
      recommendedFix: `The workflow automatically caps heap to ${safeMb} MB on this runner so it stays stable. Keep ${config.ramMb} MB if you use 16GB+ runners, or set ${safeMb} MB explicitly.`,
      source: 'live_telemetry',
      canAutoFix: true,
      requiresRestart: true,
      configPatch: { ramMb: safeMb },
    });
  }

  // 6. Excessive entity count (live) OR unoptimized mob/entity config
  if (telemetry && telemetry.entityCount !== null && telemetry.entityCount > 450) {
    issues.push({
      id: 'live-excessive-entities',
      severity: telemetry.entityCount > 800 ? 'critical' : 'warning',
      category: 'entities',
      detectedProblem: `Excessive Loaded Entities (${telemetry.entityCount} entities active)`,
      rootCause:
        'Large numbers of mobs, item drops, and villagers consume main-thread AI pathfinding and collision ticks every 50ms, causing delayed mob hits and block lag.',
      recommendedFix:
        'Lower Bukkit monster/animal spawn limits (50/10), tighten Spigot entity activation ranges, and enable per-player mob spawns.',
      source: 'live_telemetry',
      canAutoFix: true,
      requiresRestart: true,
      configPatch: {
        optimization: {
          perPlayerMobSpawns: true,
          mobLimitMonsters: 45,
          mobLimitAnimals: 10,
          entityActivationAnimals: 18,
          entityActivationMonsters: 22,
          entityActivationMisc: 10,
        },
      },
    });
  } else if (
    !opt.perPlayerMobSpawns ||
    opt.mobLimitMonsters > 55 ||
    opt.entityActivationMonsters > 28
  ) {
    issues.push({
      id: 'config-entity-spawning',
      severity: 'warning',
      category: 'entities',
      detectedProblem: 'Mob spawning and entity activation ranges are higher than optimal for 4 players',
      rootCause:
        'Without per-player mob spawns and balanced activation ranges, mobs pile up around one player and burn tick time ticking distant AI that nobody can see.',
      recommendedFix:
        'Enable per-player-mob-spawns, set monster spawn limit to 50, and set activation ranges to 20 (animals) / 24 (monsters) / 12 (misc) — preserves normal farm and combat mechanics.',
      source: 'config_audit',
      canAutoFix: true,
      requiresRestart: true,
      configPatch: {
        optimization: {
          perPlayerMobSpawns: true,
          mobLimitMonsters: 50,
          mobLimitAnimals: 10,
          entityActivationAnimals: 20,
          entityActivationMonsters: 24,
          entityActivationMisc: 12,
        },
      },
    });
  }

  // 7. Chunk Loading & Generation Spikes
  if (
    config.viewDistance > 7 ||
    config.simulationDistance > 5 ||
    !opt.preventMovingIntoUnloadedChunks ||
    opt.maxAutoSaveChunksPerTick > 10 ||
    (telemetry && telemetry.loadedChunks !== null && telemetry.loadedChunks > 1800)
  ) {
    issues.push({
      id: 'chunk-loading-pressure',
      severity: config.viewDistance >= 10 || config.simulationDistance >= 8 ? 'critical' : 'warning',
      category: 'chunks',
      detectedProblem: `Chunk loading / tick radius is heavy (view: ${config.viewDistance}, sim: ${config.simulationDistance}${telemetry?.loadedChunks ? `, ${telemetry.loadedChunks} loaded chunks` : ''})`,
      rootCause:
        'Chunk count scales quadratically ((2r+1)²). High view/simulation distances or allowing movement into unloaded chunks cause sync chunk loads, movement rubberbanding, and slow terrain rendering when 4 players explore separately.',
      recommendedFix:
        'Set view-distance=6, simulation-distance=5, enable prevent-moving-into-unloaded-chunks, and cap max-auto-save-chunks-per-tick=8.',
      source: telemetry?.loadedChunks && telemetry.loadedChunks > 1800 ? 'live_telemetry' : 'config_audit',
      canAutoFix: true,
      requiresRestart: true,
      configPatch: {
        viewDistance: Math.min(config.viewDistance, 6),
        simulationDistance: Math.min(config.simulationDistance, 5),
        optimization: {
          preventMovingIntoUnloadedChunks: true,
          maxAutoSaveChunksPerTick: 8,
          mobSpawnRange: 5,
        },
      },
    });
  }

  // 8. Disk I/O synchronous chunk writes
  if (opt.syncChunkWrites || (telemetry && telemetry.diskWriteKbPerSec !== null && telemetry.diskWriteKbPerSec > 25000)) {
    issues.push({
      id: 'disk-io-sync-writes',
      severity: 'critical',
      category: 'disk',
      detectedProblem: opt.syncChunkWrites
        ? 'Synchronous chunk writes are enabled (sync-chunk-writes=true)'
        : `High Disk Write I/O (${Math.round(telemetry?.diskWriteKbPerSec ?? 0)} KB/s)`,
      rootCause:
        'Synchronous chunk disk writes block the main Minecraft tick thread waiting on virtual disk flushes, causing severe periodic TPS drops and delayed block placement.',
      recommendedFix:
        'Set sync-chunk-writes=false in server.properties and cap max-auto-save-chunks-per-tick=8 in paper-world-defaults.yml so chunk saving stays asynchronous and smooth.',
      source: opt.syncChunkWrites ? 'config_audit' : 'live_telemetry',
      canAutoFix: true,
      requiresRestart: true,
      configPatch: {
        optimization: {
          syncChunkWrites: false,
          maxAutoSaveChunksPerTick: 8,
        },
      },
    });
  }

  // 9. Redstone & Hopper performance
  if (opt.redstoneImpl === 'VANILLA' || !opt.hopperDisableMoveEvent || !opt.hopperIgnoreOccludingBlocks) {
    issues.push({
      id: 'config-redstone-hoppers',
      severity: 'warning',
      category: 'mspt',
      detectedProblem: 'Vanilla redstone / unoptimized hopper checks enabled',
      rootCause:
        'Vanilla redstone generates thousands of redundant block updates per pulse, and default hoppers fire InventoryMoveItemEvent + check full solid blocks every tick.',
      recommendedFix:
        'Enable Paper ALTERNATE_CURRENT redstone, hopper.disable-move-event=true, and hopper.ignore-occluding-blocks=true while keeping hopper-transfer=8 (normal vanilla speed).',
      source: 'config_audit',
      canAutoFix: true,
      requiresRestart: true,
      configPatch: {
        optimization: {
          redstoneImpl: 'ALTERNATE_CURRENT',
          hopperDisableMoveEvent: true,
          hopperIgnoreOccludingBlocks: true,
          hopperTransferTicks: 8,
          hopperCheckTicks: 3,
        },
      },
    });
  }

  // 10. Plugin-related lag & profiling audit
  if (telemetry && telemetry.pluginWarnings.length > 0) {
    issues.push({
      id: 'live-plugin-warnings',
      severity: 'warning',
      category: 'plugins',
      detectedProblem: `Plugin console warnings/errors detected (${telemetry.pluginWarnings.length})`,
      rootCause: `Paper logs reported plugin task/event issues: ${telemetry.pluginWarnings[0]}`,
      recommendedFix:
        'Run `/spark profiler --timeout 60` in-game to measure exact millisecond cost per plugin, and update or disable the offending plugin.',
      source: 'live_telemetry',
      canAutoFix: !config.enabledPlugins.includes('spark'),
      requiresRestart: true,
      configPatch: !config.enabledPlugins.includes('spark')
        ? { enabledPlugins: [...config.enabledPlugins, 'spark'] }
        : undefined,
    });
  }

  if (config.enabledPlugins.includes('libre-login')) {
    issues.push({
      id: 'config-libre-login-risk',
      severity: 'warning',
      category: 'plugins',
      detectedProblem: 'LibreLogin is enabled on standalone Paper + Geyser',
      rootCause:
        'LibreLogin requires ProtocolLib and frequently causes handshake delays or "An error has occurred" kicks for Bedrock/Floodgate players.',
      recommendedFix:
        'Disable LibreLogin for smoother Bedrock + Java login handshakes (use whitelist or SkinsRestorer instead).',
      source: 'config_audit',
      canAutoFix: true,
      requiresRestart: true,
      configPatch: {
        enabledPlugins: config.enabledPlugins.filter((id) => id !== 'libre-login'),
      },
    });
  }

  if (!config.enabledPlugins.includes('spark')) {
    issues.push({
      id: 'config-missing-spark',
      severity: 'info',
      category: 'plugins',
      detectedProblem: 'Spark performance profiler plugin is not enabled',
      rootCause:
        'Without Spark, deep per-plugin CPU flamegraphs, GC pause breakdowns, and tick-spike monitoring are limited to basic Paper console commands.',
      recommendedFix:
        'Enable the official Spark plugin (lightweight, zero gameplay impact) so you can run `/spark tps`, `/spark health`, and `/spark profiler` anytime.',
      source: 'config_audit',
      canAutoFix: true,
      requiresRestart: true,
      configPatch: {
        enabledPlugins: [...config.enabledPlugins, 'spark'],
      },
    });
  }

  // 11. Network latency, jitter, packet loss, and compression tuning
  if (networkDiag && (!networkDiag.tcpStable || networkDiag.packetLossPct > 0 || (networkDiag.avgRttMs ?? 0) > 160 || (networkDiag.jitterMs ?? 0) > 35)) {
    const netNeedsTuning =
      opt.networkCompressionThreshold !== 256 || (config.geyserEnabled && opt.geyserCompressionLevel !== 1);
    issues.push({
      id: 'network-latency-jitter',
      severity: networkDiag.packetLossPct >= 25 || (networkDiag.avgRttMs ?? 0) > 250 ? 'critical' : 'warning',
      category: 'network',
      detectedProblem: `Network instability detected (${networkDiag.avgRttMs !== null ? `${networkDiag.avgRttMs}ms RTT` : 'unreachable'}, ${networkDiag.jitterMs !== null ? `${networkDiag.jitterMs}ms jitter` : 'n/a'}, ${networkDiag.packetLossPct}% probe loss)`,
      rootCause:
        'High RTT, jitter, or TCP connect drops delay block-break confirmations and movement updates. On GitHub Actions, tunnel routing (Pinggy/playit) and runner geography add latency that server config cannot eliminate if the player ISP/Wi-Fi is unstable.',
      recommendedFix: netNeedsTuning
        ? 'Optimize Paper network-compression-threshold=256 and Geyser compression-level=1 to cut server-side packet encoding delay. Note: client Wi-Fi/ISP latency must be resolved on the player network.'
        : 'Server packet compression is already optimized. If lag persists, check player Wi-Fi/mobile signal or switch tunnel provider (e.g., Pinggy/Warden NXS vs Tailscale) closer to players.',
      source: 'network_probe',
      canAutoFix: netNeedsTuning,
      requiresRestart: netNeedsTuning,
      configPatch: netNeedsTuning
        ? {
            optimization: {
              networkCompressionThreshold: 256,
              ...(config.geyserEnabled ? { geyserCompressionLevel: 1 } : {}),
            },
          }
        : undefined,
    });
  } else if (opt.networkCompressionThreshold !== 256 || (config.geyserEnabled && opt.geyserCompressionLevel > 2)) {
    issues.push({
      id: 'config-network-compression',
      severity: 'info',
      category: 'network',
      detectedProblem: `Packet compression not tuned for low block latency (Paper: ${opt.networkCompressionThreshold}B${config.geyserEnabled ? `, Geyser level: ${opt.geyserCompressionLevel}` : ''})`,
      rootCause:
        'Compressing tiny block-break/movement packets wastes CPU, while leaving compression too high inflates chunk packets over tunnels.',
      recommendedFix:
        'Set Paper network-compression-threshold=256 and Geyser compression-level=1 for faster block interaction response.',
      source: 'config_audit',
      canAutoFix: true,
      requiresRestart: true,
      configPatch: {
        optimization: {
          networkCompressionThreshold: 256,
          ...(config.geyserEnabled ? { geyserCompressionLevel: 1 } : {}),
        },
      },
    });
  }

  // Sort by severity: critical -> warning -> info
  const rank: Record<LagDiagnosticIssue['severity'], number> = { critical: 0, warning: 1, info: 2 };
  return issues.sort((a, b) => rank[a.severity] - rank[b.severity]);
}

export function analyzeServerPerformance(
  config: MineHostServerConfig,
  telemetry: LiveServerTelemetry | null,
  networkDiag?: NetworkDiagnosticsResult | null,
): PerformanceAnalysisResult {
  const performanceScore = computeLivePerformanceScore(telemetry, networkDiag);
  const configHealthScore = computeConfigHealthScore(config);
  const issues = detectLagIssues(config, telemetry, networkDiag);

  const optimalPatch = buildFourPlayerOptimalPatch(config);
  const simulatedOptimal = applyOptimizationPatch(config, optimalPatch);
  const optimalDiff = computeConfigDiff(config, simulatedOptimal);

  const mode: 'live' | 'offline_audit' = performanceScore !== null ? 'live' : 'offline_audit';

  const criticalCount = issues.filter((i) => i.severity === 'critical').length;
  const warningCount = issues.filter((i) => i.severity === 'warning').length;

  let summary: string;
  if (mode === 'live') {
    if (criticalCount > 0) {
      summary = `${criticalCount} critical lag bottleneck(s) detected in live telemetry. Apply targeted fixes below to restore smooth 20 TPS gameplay.`;
    } else if (warningCount > 0) {
      summary = `Live server is running with ${warningCount} optimization opportunity(ies) to reduce block delay and tick variance.`;
    } else {
      summary = 'Live telemetry and PaperMC configuration look healthy for smooth 4-player gameplay.';
    }
  } else {
    if (issues.length > 0) {
      summary = `Server is currently offline (no live telemetry). Static configuration audit found ${issues.length} optimization item(s) ready to apply before your next session.`;
    } else {
      summary = 'Server is offline. Static PaperMC, Spigot, Bukkit, and JVM configuration is fully optimized for 4 players.';
    }
  }

  return {
    mode,
    performanceScore,
    configHealthScore,
    summary,
    issues,
    fourPlayerDiff: optimalDiff.entries,
    fourPlayerRequiresRestart: optimalDiff.requiresRestart,
  };
}
