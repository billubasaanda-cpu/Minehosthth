export type UserRole = 'SUPER_ADMIN' | 'ADMIN' | 'OPERATOR' | 'VIEWER';

export type ServerEdition = 'crossplay' | 'java' | 'bedrock';
export type ServerSoftware = 'paper' | 'purpur' | 'bedrock_dedicated';
export type ServerStatus = 'offline' | 'starting' | 'online' | 'stopping' | 'crashed' | 'node_disconnected';

export interface UserRecord {
  id: string;
  username: string;
  email: string;
  role: UserRole;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface NodeRecord {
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

export interface ServerRecord {
  id: string;
  name: string;
  edition: ServerEdition;
  software: ServerSoftware;
  mcVersion: string;
  nodeId: string | null;
  status: ServerStatus;
  settings: ServerSettings;
  createdAt: string;
  updatedAt: string;
}

export interface ServerPluginRecord {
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

export interface PlayerPermissionRecord {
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

export interface BackupRecord {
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

export interface AuditLogRecord {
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

export interface PluginCatalogEntry {
  slug: string;
  name: string;
  category: 'Core & Admin' | 'Permissions' | 'World Management' | 'Protection & Logging' | 'Crossplay & Protocol' | 'Performance & Chat';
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
}
