export type UserRole = 'SUPER_ADMIN' | 'ADMIN' | 'OPERATOR' | 'VIEWER';
export type ServerEdition = 'crossplay' | 'java' | 'bedrock';
export type ServerSoftware = 'paper' | 'purpur' | 'bedrock_dedicated';
export type ServerStatus = 'offline' | 'starting' | 'online' | 'stopping' | 'crashed' | 'node_disconnected';

export interface User {
  id: string;
  username: string;
  email: string;
  role: UserRole;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface NodeInfo {
  id: string;
  name: string;
  region: string;
  provider: string;
  publicHost: string | null;
  status: 'online' | 'offline';
  lastHeartbeatAt: string | null;
  agentVersion: string | null;
  javaVersion: string | null;
  osInfo: string | null;
  cpuCores: number | null;
  totalRamMb: number | null;
  totalDiskGb: number | null;
  usedCpuPercent: number | null;
  usedRamMb: number | null;
  usedDiskGb: number | null;
  createdAt: string;
}

export interface ServerSettings {
  motd: string;
  maxPlayers: number;
  gamemode: 'survival' | 'creative' | 'adventure' | 'spectator';
  difficulty: 'peaceful' | 'easy' | 'normal' | 'hard';
  pvp: boolean;
  onlineMode: boolean;
  whitelist: boolean;
  allowFlight: boolean;
  viewDistance: number;
  simulationDistance: number;
  spawnProtection: number;
  javaPort: number;
  bedrockPort: number;
  memoryMb: number;
  geyserEnabled: boolean;
  floodgateEnabled: boolean;
  viaVersionEnabled: boolean;
  viaBackwardsEnabled: boolean;
  autoRestartOnCrash: boolean;
  autoBackupIntervalHours: number;
}

export interface ServerTelemetry {
  source: 'node_agent' | 'unavailable';
  cpuPercent: number | null;
  ramUsedMb: number | null;
  ramAllocatedMb: number | null;
  diskUsedMb: number | null;
  uptimeSeconds: number | null;
  tps: number | null;
  mspt: number | null;
  onlinePlayers: number | null;
  maxPlayers: number | null;
  playerNames: string[];
  networkStatus: 'connected' | 'not_connected';
  pingMs: number | null;
  updatedAt: string | null;
}

export interface MinecraftServer {
  id: string;
  name: string;
  edition: ServerEdition;
  software: ServerSoftware;
  mcVersion: string;
  nodeId: string | null;
  node?: NodeInfo | null;
  nodeOnline: boolean;
  status: ServerStatus;
  settings: ServerSettings;
  workspaceDiskBytes: number;
  telemetry: ServerTelemetry;
  createdAt: string;
  updatedAt: string;
}

export interface ServerPlugin {
  id: string;
  serverId: string;
  pluginSlug: string;
  pluginName: string;
  version: string;
  sourceName: string;
  downloadUrl: string;
  status: 'installed_verified' | 'queued_awaiting_node' | 'installing' | 'failed' | 'incompatible';
  statusMessage: string;
  installedAt: string | null;
  updatedAt: string;
}

export interface PluginCatalogItem {
  slug: string;
  name: string;
  category: string;
  summary: string;
  description: string;
  author: string;
  latestVersion: string;
  minMcVersion: string;
  maxMcVersion: string;
  supportedSoftware: ServerSoftware[];
  trustedSource: string;
  projectUrl: string;
  downloadUrl: string;
  dependencies: string[];
  essentialForCrossplay?: boolean;
  compatible: boolean;
}

export interface PlayerPermission {
  id: string;
  serverId: string;
  playerName: string;
  platform: 'java' | 'bedrock';
  uuidOrXuid: string;
  listType: 'operator' | 'whitelist' | 'banned';
  opLevel: number;
  permissionGroup: string;
  reason: string | null;
  createdAt: string;
}

export interface ServerBackup {
  id: string;
  serverId: string;
  label: string;
  triggerType: 'manual' | 'automatic' | 'pre_restore';
  fileName: string;
  sizeBytes: number;
  sha256: string;
  fileCount: number;
  createdBy: string;
  createdAt: string;
}

export interface WorkspaceFile {
  name: string;
  relativePath: string;
  isDirectory: boolean;
  sizeBytes: number;
  modifiedAt: string;
}

export interface ConsoleLine {
  id: string;
  timestamp: string;
  level: 'INFO' | 'WARN' | 'ERROR' | 'SYSTEM';
  message: string;
}

export interface AuditLog {
  id: string;
  actorId: string | null;
  actorName: string;
  actorRole: string;
  ipAddress: string;
  action: string;
  target: string;
  status: 'success' | 'denied' | 'error';
  details: string;
  createdAt: string;
}

export interface OverviewResponse {
  controlPlane: {
    hostname: string;
    platform: string;
    nodeVersion: string;
    uptimeSeconds: number;
    cpuCores: number;
    loadAvg1m: number;
    totalRamMb: number;
    usedRamMb: number;
    processRssMb: number;
  };
  nodesCount: number;
  onlineNodesCount: number;
  serversCount: number;
  onlineServersCount: number;
  totalOnlinePlayers: number | null;
  servers: MinecraftServer[];
  nodes: NodeInfo[];
  environmentCapabilities: {
    javaRuntimeInWebContainer: boolean;
    githubCliConnected: boolean;
    freeIndiaComputeProvisioned: boolean;
  };
}

export interface PublicServerInfo {
  name: string;
  edition: ServerEdition;
  software: ServerSoftware;
  mcVersion: string;
  motd: string;
  status: ServerStatus;
  publicHost: string | null;
  region: string | null;
  javaPort: number;
  bedrockPort: number;
  onlinePlayers: number | null;
  maxPlayers: number;
  geyserEnabled: boolean;
  floodgateEnabled: boolean;
}

export type AppSection = 'overview' | 'servers' | 'plugins' | 'admin';

export type OperatingMode = 'connected' | 'demo';

export type ProviderId = 'pterodactyl' | 'exaroton' | 'minecloud_agent';

export interface ProviderCapabilities {
  createServer: boolean;
  startServer: boolean;
  stopServer: boolean;
  restartServer: boolean;
  getServerStatus: boolean;
  getPlayerCount: boolean;
  getConsoleOutput: boolean;
  sendConsoleCommand: boolean;
  manageFiles: boolean;
  manageBackups: boolean;
  paperSupport: boolean;
  pluginsSupport: boolean;
  geyserBedrockSupport: boolean;
  viaVersionSupport: boolean;
}

export interface ProviderHealthReport {
  providerId: ProviderId;
  displayName: string;
  configured: boolean;
  reachable: boolean;
  status: 'connected' | 'not_configured' | 'error';
  message: string;
  requiredEnvVars: string[];
  billingWarning: string | null;
  capabilities: ProviderCapabilities;
  accountInfo?: {
    credits?: number;
    serverCount?: number;
    panelHost?: string;
  };
  checkedAt: string;
}

export interface ProviderDiscoveryEntry {
  id: string;
  name: string;
  adapterId: ProviderId | null;
  apiAvailable: 'documented_rest' | 'agent_websocket' | 'no_public_api';
  apiDocsUrl: string | null;
  freeTierSummary: string;
  freeTierLimits: string;
  indiaRegion: string;
  paperAndPlugins: boolean;
  javaBedrockCrossplay: boolean;
  persistence: string;
  billingRisk: 'free_only' | 'free_credits_then_paid' | 'host_dependent';
  trustNotes: string;
}

export interface ProviderHealthResponse {
  hasConnectedProvider: boolean;
  activeProviderId: ProviderId | null;
  providers: ProviderHealthReport[];
  discoveryCatalog: ProviderDiscoveryEntry[];
}

