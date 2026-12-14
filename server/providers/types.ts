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

export class ProviderUnsupportedError extends Error {
  public readonly statusCode = 501;
  constructor(operation?: string) {
    super(operation ? `Not supported by this provider (${operation}).` : 'Not supported by this provider.');
    this.name = 'ProviderUnsupportedError';
  }
}

export class ProviderNotConfiguredError extends Error {
  public readonly statusCode = 503;
  constructor(providerName: string, missingEnvVars: string[]) {
    super(
      `${providerName} is not configured. Set backend environment secret(s): ${missingEnvVars.join(', ')}.`,
    );
    this.name = 'ProviderNotConfiguredError';
  }
}

export interface CreateProviderServerInput {
  name: string;
  software: 'paper' | 'bedrock_dedicated';
  edition: 'java' | 'bedrock' | 'crossplay';
  mcVersion: string;
  memoryMb: number;
  maxPlayers: number;
  motd?: string;
  nodeId?: string | null;
}

export interface ProviderServerSummary {
  id: string;
  providerId: ProviderId;
  name: string;
  status: 'online' | 'offline' | 'starting' | 'stopping' | 'restarting' | 'error' | 'unknown';
  address: string | null;
  javaPort: number | null;
  bedrockPort: number | null;
  software: string | null;
  mcVersion: string | null;
  region: string | null;
  playersOnline: number | null;
  playersMax: number | null;
  memoryLimitMb: number | null;
  isDemo: false;
}

export interface ProviderServerStatus {
  serverId: string;
  providerId: ProviderId;
  status: ProviderServerSummary['status'];
  cpuPercent: number | null;
  memoryUsedMb: number | null;
  memoryLimitMb: number | null;
  diskUsedMb: number | null;
  uptimeSeconds: number | null;
  updatedAt: string;
}

export interface ProviderPlayerCount {
  serverId: string;
  providerId: ProviderId;
  online: number;
  max: number;
  players: string[];
}

export interface ProviderFileItem {
  name: string;
  path: string;
  type: 'file' | 'directory';
  sizeBytes: number;
  updatedAt: string;
}

export interface ProviderBackupItem {
  id: string;
  name: string;
  sizeBytes: number;
  createdAt: string;
  successful: boolean;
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

export interface MinecraftHostProvider {
  readonly id: ProviderId;
  readonly displayName: string;
  readonly capabilities: ProviderCapabilities;
  readonly requiredEnvVars: string[];
  readonly billingWarning: string | null;

  isConfigured(): boolean;
  checkHealth(): Promise<ProviderHealthReport>;
  listServers(): Promise<ProviderServerSummary[]>;
  createServer(input: CreateProviderServerInput): Promise<ProviderServerSummary>;
  startServer(serverId: string): Promise<{ message: string }>;
  stopServer(serverId: string): Promise<{ message: string }>;
  restartServer(serverId: string): Promise<{ message: string }>;
  getServerStatus(serverId: string): Promise<ProviderServerStatus>;
  getPlayerCount(serverId: string): Promise<ProviderPlayerCount>;
  getConsoleOutput(serverId: string): Promise<{ lines: string[] }>;
  sendConsoleCommand(serverId: string, command: string): Promise<{ message: string }>;
  listFiles(serverId: string, directory?: string): Promise<ProviderFileItem[]>;
  readFile(serverId: string, filePath: string): Promise<{ content: string }>;
  writeFile(serverId: string, filePath: string, content: string): Promise<{ message: string }>;
  deleteFile(serverId: string, filePath: string): Promise<{ message: string }>;
  listBackups(serverId: string): Promise<ProviderBackupItem[]>;
  createBackup(serverId: string, name?: string): Promise<ProviderBackupItem>;
  restoreBackup(serverId: string, backupId: string): Promise<{ message: string }>;
  deleteBackup(serverId: string, backupId: string): Promise<{ message: string }>;
}
