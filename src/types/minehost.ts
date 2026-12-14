export type DifficultyMode = 'peaceful' | 'easy' | 'normal' | 'hard';
export type GameModeType = 'survival' | 'creative' | 'adventure' | 'spectator';
export type NetworkingMode = 'none' | 'pinggy' | 'playit' | 'tailscale' | 'custom_tunnel';
export type NavSection = 'dashboard' | 'performance' | 'friends' | 'config' | 'plugins' | 'logs' | 'setup';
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

export interface CuratedPlugin {
  id: string;
  name: string;
  category: 'Crossplay' | 'Protocol' | 'Cracked' | 'Essentials' | 'Performance' | 'Permissions';
  description: string;
  requiredForCrossplay?: boolean;
  sourceLabel: string;
  fileName: string;
  defaultEnabled: boolean;
}

export interface MineHostServerConfig {
  serverName: string;
  mcVersion: string;
  ramMb: number;
  maxPlayers: number;
  onlineMode: boolean;
  difficulty: DifficultyMode;
  gamemode: GameModeType;
  pvp: boolean;
  allowNether: boolean;
  allowFlight: boolean;
  enableCommandBlock: boolean;
  hardcore: boolean;
  whiteList: boolean;
  spawnMonsters: boolean;
  spawnAnimals: boolean;
  spawnNpcs: boolean;
  levelSeed: string;
  spawnProtection: number;
  viewDistance: number;
  simulationDistance: number;
  motd: string;
  javaPort: number;
  bedrockPort: number;
  geyserEnabled: boolean;
  floodgateEnabled: boolean;
  networkingMode: NetworkingMode;
  verifiedJavaAddress: string;
  verifiedBedrockAddress: string;
  maxSessionMinutes: number;
  autoSaveWorldBackup: boolean;
  enabledPlugins: string[];
  customPluginUrls: string[];
  optimization?: PaperOptimizationSettings;
}

export interface GeneratedRepoFile {
  path: string;
  content: string;
  description: string;
}

export interface GitHubUserProfile {
  id: number;
  login: string;
  name: string | null;
  avatarUrl: string;
  htmlUrl: string;
}

export interface AuthStatusResponse {
  connected: boolean;
  oauthConfigured: boolean;
  callbackUrl: string;
  user: GitHubUserProfile | null;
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
  status: string;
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

export interface SessionTiming {
  elapsedSeconds: number;
  remainingSeconds: number;
  hardLimitRemainingSeconds: number;
  percentUsed: number;
  isNearLimit: boolean;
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

export interface LiveConnectionInfo {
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
}

export interface ServerStatusResponse {
  serverStatus: 'offline' | 'starting' | 'online';
  latestRun: GitHubWorkflowRunSummary | null;
  jobs: GitHubJobSummary[];
  runs: GitHubWorkflowRunSummary[];
  timing: SessionTiming | null;
  liveConnection?: LiveConnectionInfo | null;
}
