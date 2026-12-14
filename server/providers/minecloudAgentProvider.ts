import crypto from 'node:crypto';
import type { MineCloudDatabase } from '../lib/database';
import type { MineCloudNodeHub } from '../lib/nodeHub';
import type { WorkspaceFileManager } from '../lib/workspaceFiles';
import {
  ProviderNotConfiguredError,
  type CreateProviderServerInput,
  type MinecraftHostProvider,
  type ProviderBackupItem,
  type ProviderCapabilities,
  type ProviderFileItem,
  type ProviderHealthReport,
  type ProviderPlayerCount,
  type ProviderServerStatus,
  type ProviderServerSummary,
} from './types';

function mapServerStatus(status: string, nodeOnline: boolean): ProviderServerSummary['status'] {
  if (!nodeOnline) return 'offline';
  switch (status) {
    case 'online':
      return 'online';
    case 'starting':
      return 'starting';
    case 'stopping':
      return 'stopping';
    case 'crashed':
      return 'error';
    default:
      return 'offline';
  }
}

/**
 * Provider-independent MineCloud Generic Node Agent adapter.
 * Connects over HMAC-SHA256 authenticated WebSockets to any Ubuntu/Debian Linux host or home server.
 */
export class MineCloudAgentProvider implements MinecraftHostProvider {
  public readonly id = 'minecloud_agent' as const;
  public readonly displayName = 'MineCloud Generic Node Agent (BYO Linux Host)';
  public readonly requiredEnvVars: string[] = [];
  public readonly billingWarning = null;

  public readonly capabilities: ProviderCapabilities = {
    createServer: true,
    startServer: true,
    stopServer: true,
    restartServer: true,
    getServerStatus: true,
    getPlayerCount: true,
    getConsoleOutput: true,
    sendConsoleCommand: true,
    manageFiles: true,
    manageBackups: true,
    paperSupport: true,
    pluginsSupport: true,
    geyserBedrockSupport: true,
    viaVersionSupport: true,
  };

  constructor(
    private readonly db: MineCloudDatabase,
    private readonly hub: MineCloudNodeHub,
    private readonly files: WorkspaceFileManager,
  ) {}

  public isConfigured(): boolean {
    return this.db.listNodes().some((n) => this.hub.isNodeOnline(n.id));
  }

  public async checkHealth(): Promise<ProviderHealthReport> {
    const nodes = this.db.listNodes();
    const onlineNodes = nodes.filter((n) => this.hub.isNodeOnline(n.id));
    const servers = this.db.listServers();
    const checkedAt = new Date().toISOString();

    if (onlineNodes.length > 0) {
      return {
        providerId: this.id,
        displayName: this.displayName,
        configured: true,
        reachable: true,
        status: 'connected',
        message: `${onlineNodes.length} of ${nodes.length} paired Linux node(s) online.`,
        requiredEnvVars: this.requiredEnvVars,
        billingWarning: null,
        capabilities: this.capabilities,
        accountInfo: {
          serverCount: servers.length,
          panelHost: onlineNodes[0]?.publicHost || onlineNodes[0]?.name,
        },
        checkedAt,
      };
    }

    return {
      providerId: this.id,
      displayName: this.displayName,
      configured: nodes.length > 0,
      reachable: false,
      status: 'not_configured',
      message:
        nodes.length > 0
          ? `${nodes.length} node(s) registered, waiting for Node Agent WebSocket connection.`
          : 'No generic Linux node paired yet. Pair any Linux PC or VPS in Super Admin → Nodes.',
      requiredEnvVars: this.requiredEnvVars,
      billingWarning: null,
      capabilities: this.capabilities,
      accountInfo: { serverCount: servers.length },
      checkedAt,
    };
  }

  public async listServers(): Promise<ProviderServerSummary[]> {
    return this.db.listServers().map((srv) => {
      const node = srv.nodeId ? this.db.getNode(srv.nodeId) : null;
      const nodeOnline = this.hub.isNodeOnline(srv.nodeId);
      const telemetry = this.hub.getServerTelemetry(srv.id);

      return {
        id: srv.id,
        providerId: this.id,
        name: srv.name,
        status: mapServerStatus(srv.status, nodeOnline),
        address: node?.publicHost ? `${node.publicHost}:${srv.settings.javaPort}` : null,
        javaPort: srv.settings.javaPort,
        bedrockPort: srv.edition === 'java' ? null : srv.settings.bedrockPort,
        software: srv.software === 'paper' ? 'Paper' : 'Bedrock Dedicated',
        mcVersion: srv.mcVersion,
        region: node?.region ?? null,
        playersOnline: nodeOnline ? telemetry.onlinePlayers : null,
        playersMax: srv.settings.maxPlayers,
        memoryLimitMb: srv.settings.memoryMb,
        isDemo: false,
      };
    });
  }

  public async createServer(input: CreateProviderServerInput): Promise<ProviderServerSummary> {
    const created = this.db.createServer({
      name: input.name,
      software: input.software,
      edition: input.edition,
      mcVersion: input.mcVersion,
      nodeId: input.nodeId ?? null,
      settings: {
        motd: input.motd || 'MineCloud — Java & Bedrock Crossplay',
        maxPlayers: input.maxPlayers,
        gamemode: 'survival',
        difficulty: 'normal',
        pvp: true,
        onlineMode: true,
        whitelist: false,
        allowFlight: false,
        viewDistance: 8,
        simulationDistance: 6,
        spawnProtection: 16,
        javaPort: 25565,
        bedrockPort: 19132,
        memoryMb: input.memoryMb,
        geyserEnabled: input.edition !== 'java',
        floodgateEnabled: input.edition === 'crossplay',
        viaVersionEnabled: true,
        viaBackwardsEnabled: false,
        autoRestartOnCrash: true,
        autoBackupIntervalHours: 12,
      },
    });
    this.files.initializeServerWorkspace(created);
    const node = created.nodeId ? this.db.getNode(created.nodeId) : null;
    return {
      id: created.id,
      providerId: this.id,
      name: created.name,
      status: 'offline',
      address: node?.publicHost ? `${node.publicHost}:${created.settings.javaPort}` : null,
      javaPort: created.settings.javaPort,
      bedrockPort: created.edition === 'java' ? null : created.settings.bedrockPort,
      software: created.software === 'paper' ? 'Paper' : 'Bedrock Dedicated',
      mcVersion: created.mcVersion,
      region: node?.region ?? null,
      playersOnline: null,
      playersMax: created.settings.maxPlayers,
      memoryLimitMb: created.settings.memoryMb,
      isDemo: false,
    };
  }

  private getOnlineServerNode(serverId: string) {
    const srv = this.db.getServer(serverId);
    if (!srv) throw new Error('Server not found.');
    if (!srv.nodeId || !this.hub.isNodeOnline(srv.nodeId)) {
      throw new ProviderNotConfiguredError(this.displayName, ['Connected MineCloud Node Agent']);
    }
    return { srv, nodeId: srv.nodeId };
  }

  public async startServer(serverId: string): Promise<{ message: string }> {
    const { srv, nodeId } = this.getOnlineServerNode(serverId);
    const dispatch = this.hub.dispatchToNode(nodeId, {
      type: 'server.start',
      serverId: srv.id,
      software: srv.software,
      edition: srv.edition,
      mcVersion: srv.mcVersion,
      settings: srv.settings,
    });
    if (!dispatch.sent) {
      throw new Error(dispatch.reason || 'Node offline.');
    }
    return { message: `Start command dispatched to node ${nodeId}.` };
  }

  public async stopServer(serverId: string): Promise<{ message: string }> {
    const { srv, nodeId } = this.getOnlineServerNode(serverId);
    const dispatch = this.hub.dispatchToNode(nodeId, { type: 'server.stop', serverId: srv.id });
    if (!dispatch.sent) throw new Error(dispatch.reason || 'Node offline.');
    return { message: `Stop command dispatched to node ${nodeId}.` };
  }

  public async restartServer(serverId: string): Promise<{ message: string }> {
    const { srv, nodeId } = this.getOnlineServerNode(serverId);
    const dispatch = this.hub.dispatchToNode(nodeId, { type: 'server.restart', serverId: srv.id });
    if (!dispatch.sent) throw new Error(dispatch.reason || 'Node offline.');
    return { message: `Restart command dispatched to node ${nodeId}.` };
  }

  public async getServerStatus(serverId: string): Promise<ProviderServerStatus> {
    const srv = this.db.getServer(serverId);
    if (!srv) throw new Error('Server not found.');
    const nodeOnline = this.hub.isNodeOnline(srv.nodeId);
    const telemetry = this.hub.getServerTelemetry(srv.id);
    return {
      serverId: srv.id,
      providerId: this.id,
      status: mapServerStatus(srv.status, nodeOnline),
      cpuPercent: nodeOnline ? telemetry.cpuPercent : null,
      memoryUsedMb: nodeOnline ? telemetry.ramUsedMb : null,
      memoryLimitMb: srv.settings.memoryMb,
      diskUsedMb: nodeOnline ? telemetry.diskUsedMb : null,
      uptimeSeconds: nodeOnline ? telemetry.uptimeSeconds : null,
      updatedAt: new Date().toISOString(),
    };
  }

  public async getPlayerCount(serverId: string): Promise<ProviderPlayerCount> {
    const srv = this.db.getServer(serverId);
    if (!srv) throw new Error('Server not found.');
    const telemetry = this.hub.getServerTelemetry(srv.id);
    return {
      serverId: srv.id,
      providerId: this.id,
      online: telemetry.onlinePlayers ?? 0,
      max: srv.settings.maxPlayers,
      players: telemetry.playerNames ?? [],
    };
  }

  public async getConsoleOutput(serverId: string): Promise<{ lines: string[] }> {
    const entries = this.hub.getConsoleHistory(serverId);
    return { lines: entries.map((e) => `[${e.timestamp}] ${e.message}`) };
  }

  public async sendConsoleCommand(serverId: string, command: string): Promise<{ message: string }> {
    const { srv, nodeId } = this.getOnlineServerNode(serverId);
    const dispatch = this.hub.dispatchToNode(nodeId, { type: 'server.command', serverId: srv.id, command });
    if (!dispatch.sent) throw new Error(dispatch.reason || 'Node offline.');
    return { message: `Command sent to ${srv.name}.` };
  }

  public async listFiles(serverId: string, directory = ''): Promise<ProviderFileItem[]> {
    const cleanDir = directory.replace(/^\/+/, '');
    const entries = this.files.listFiles(serverId, cleanDir);
    return entries.map((e) => ({
      name: e.name,
      path: e.relativePath,
      type: e.isDirectory ? 'directory' : 'file',
      sizeBytes: e.sizeBytes,
      updatedAt: e.modifiedAt,
    }));
  }

  public async readFile(serverId: string, filePath: string): Promise<{ content: string }> {
    const res = this.files.readTextFile(serverId, filePath.replace(/^\/+/, ''));
    return { content: res.content };
  }

  public async writeFile(serverId: string, filePath: string, content: string): Promise<{ message: string }> {
    this.files.writeTextFile(serverId, filePath.replace(/^\/+/, ''), content);
    return { message: `Saved ${filePath}.` };
  }

  public async deleteFile(serverId: string, filePath: string): Promise<{ message: string }> {
    this.files.deletePath(serverId, filePath.replace(/^\/+/, ''));
    return { message: `Deleted ${filePath}.` };
  }

  public async listBackups(serverId: string): Promise<ProviderBackupItem[]> {
    return this.db.listBackups(serverId).map((b) => ({
      id: b.id,
      name: b.label,
      sizeBytes: b.sizeBytes,
      createdAt: b.createdAt,
      successful: true,
    }));
  }

  public async createBackup(serverId: string, name?: string): Promise<ProviderBackupItem> {
    const created = this.files.createBackupArchive(serverId);
    const record = this.db.createBackupRecord({
      id: `bk_${crypto.randomBytes(6).toString('hex')}`,
      serverId,
      label: name || `Backup ${new Date().toISOString().slice(0, 16)}`,
      triggerType: 'manual',
      fileName: created.fileName,
      sizeBytes: created.sizeBytes,
      sha256: created.sha256,
      fileCount: created.fileCount,
      createdBy: 'provider-api',
    });
    return {
      id: record.id,
      name: record.label,
      sizeBytes: record.sizeBytes,
      createdAt: record.createdAt,
      successful: true,
    };
  }

  public async restoreBackup(serverId: string, backupId: string): Promise<{ message: string }> {
    const backup = this.db.getBackup(serverId, backupId);
    if (!backup) throw new Error('Backup not found.');
    this.files.restoreBackupArchive(serverId, backup.fileName, backup.sha256);
    return { message: `Restored backup ${backup.label}.` };
  }

  public async deleteBackup(serverId: string, backupId: string): Promise<{ message: string }> {
    const backup = this.db.getBackup(serverId, backupId);
    if (!backup) throw new Error('Backup not found.');
    this.files.deleteBackupArchive(serverId, backup.fileName);
    this.db.deleteBackupRecord(serverId, backupId);
    return { message: `Deleted backup ${backup.label}.` };
  }
}
