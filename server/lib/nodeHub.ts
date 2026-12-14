import type { IncomingMessage, Server as HttpServer } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import { verifyNodeSignature } from './security';
import type { MineCloudDatabase } from './database';
import type { ServerStatus, ServerTelemetry } from './types';

export interface ConsoleLine {
  id: string;
  timestamp: string;
  level: 'INFO' | 'WARN' | 'ERROR' | 'SYSTEM';
  message: string;
}

interface ConnectedNode {
  nodeId: string;
  socket: WebSocket;
  connectedAt: string;
}

interface ConnectedClient {
  socket: WebSocket;
  userId: string;
  subscribedServerId: string | null;
}

export class MineCloudNodeHub {
  private readonly db: MineCloudDatabase;
  private readonly nodeWss: WebSocketServer;
  private readonly clientWss: WebSocketServer;
  private readonly connectedNodes = new Map<string, ConnectedNode>();
  private readonly clients = new Set<ConnectedClient>();
  private readonly serverTelemetry = new Map<string, ServerTelemetry>();
  private readonly consoleBuffers = new Map<string, ConsoleLine[]>();

  constructor(httpServer: HttpServer, db: MineCloudDatabase) {
    this.db = db;
    this.nodeWss = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 });
    this.clientWss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });

    httpServer.on('upgrade', (req, socket, head) => {
      const url = new URL(req.url || '/', 'http://localhost');
      if (url.pathname === '/ws/node') {
        this.handleNodeUpgrade(req, socket, head);
      } else if (url.pathname === '/ws/client') {
        this.handleClientUpgrade(req, socket, head, url);
      } else {
        socket.destroy();
      }
    });
  }

  private handleNodeUpgrade(req: IncomingMessage, socket: import('node:stream').Duplex, head: Buffer): void {
    const nodeId = String(req.headers['x-minecloud-node-id'] || '');
    const timestamp = String(req.headers['x-minecloud-timestamp'] || '');
    const signature = String(req.headers['x-minecloud-signature'] || '');

    if (!nodeId || !timestamp || !signature) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }

    const nodeRecord = this.db.getNodeWithSecret(nodeId);
    if (!nodeRecord) {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
      socket.destroy();
      return;
    }

    const ok = verifyNodeSignature({
      nodeId,
      timestamp,
      payload: 'ws-connect',
      signature,
      secret: nodeRecord.secretEncrypted,
    });

    if (!ok) {
      this.db.recordAudit({
        actorId: null,
        actorName: `node:${nodeId}`,
        actorRole: 'NODE_AGENT',
        ipAddress: req.socket.remoteAddress || 'unknown',
        action: 'node.ws_auth',
        target: nodeId,
        status: 'denied',
        details: 'Rejected node connection due to invalid HMAC signature or expired timestamp.',
      });
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
      socket.destroy();
      return;
    }

    this.nodeWss.handleUpgrade(req, socket, head, (ws) => {
      this.registerNodeSocket(nodeId, ws, req.socket.remoteAddress || 'unknown');
    });
  }

  private handleClientUpgrade(
    req: IncomingMessage,
    socket: import('node:stream').Duplex,
    head: Buffer,
    url: URL
  ): void {
    const token = url.searchParams.get('token') || '';
    const user = this.db.getSessionUser(token);
    if (!user) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }

    const serverId = url.searchParams.get('serverId');
    this.clientWss.handleUpgrade(req, socket, head, (ws) => {
      const client: ConnectedClient = {
        socket: ws,
        userId: user.id,
        subscribedServerId: serverId,
      };
      this.clients.add(client);

      if (serverId) {
        ws.send(
          JSON.stringify({
            type: 'console:history',
            serverId,
            lines: this.getConsoleHistory(serverId),
            telemetry: this.getServerTelemetry(serverId),
          })
        );
      }

      ws.on('message', (raw) => {
        try {
          const msg = JSON.parse(raw.toString('utf8')) as { type?: string; serverId?: string };
          if (msg.type === 'subscribe' && typeof msg.serverId === 'string') {
            client.subscribedServerId = msg.serverId;
            ws.send(
              JSON.stringify({
                type: 'console:history',
                serverId: msg.serverId,
                lines: this.getConsoleHistory(msg.serverId),
                telemetry: this.getServerTelemetry(msg.serverId),
              })
            );
          }
        } catch {
          // ignore malformed messages
        }
      });

      ws.on('close', () => {
        this.clients.delete(client);
      });
    });
  }

  private registerNodeSocket(nodeId: string, ws: WebSocket, ipAddress: string): void {
    const previous = this.connectedNodes.get(nodeId);
    if (previous) {
      previous.socket.close(1000, 'Replaced by new node connection');
    }

    this.connectedNodes.set(nodeId, {
      nodeId,
      socket: ws,
      connectedAt: new Date().toISOString(),
    });

    this.db.updateNodeTelemetry(nodeId, { status: 'online' });
    this.db.recordAudit({
      actorId: null,
      actorName: `node:${nodeId}`,
      actorRole: 'NODE_AGENT',
      ipAddress,
      action: 'node.connected',
      target: nodeId,
      status: 'success',
      details: 'Dedicated MineCloud Node Agent authenticated and connected.',
    });

    // Update servers bound to this node from node_disconnected -> offline until agent reports state
    for (const srv of this.db.listServers()) {
      if (srv.nodeId === nodeId && srv.status === 'node_disconnected') {
        this.db.updateServer(srv.id, { status: 'offline' });
        this.appendConsoleLine(srv.id, 'SYSTEM', `Node ${nodeId} connected to MineCloud control plane.`);
      }
    }

    this.broadcastToClients({ type: 'node:status', nodeId, status: 'online' });

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString('utf8')) as Record<string, unknown>;
        this.handleNodeMessage(nodeId, msg);
      } catch {
        // ignore invalid json
      }
    });

    ws.on('close', () => {
      const current = this.connectedNodes.get(nodeId);
      if (current && current.socket === ws) {
        this.connectedNodes.delete(nodeId);
      }
      this.db.updateNodeTelemetry(nodeId, { status: 'offline' });
      for (const srv of this.db.listServers()) {
        if (srv.nodeId === nodeId) {
          this.db.updateServer(srv.id, { status: 'node_disconnected' });
          this.serverTelemetry.delete(srv.id);
          this.appendConsoleLine(srv.id, 'WARN', `Node ${nodeId} disconnected. Telemetry unavailable.`);
        }
      }
      this.broadcastToClients({ type: 'node:status', nodeId, status: 'offline' });
    });
  }

  private handleNodeMessage(nodeId: string, msg: Record<string, unknown>): void {
    const type = String(msg.type || '');
    if (type === 'node:heartbeat') {
      this.db.updateNodeTelemetry(nodeId, {
        status: 'online',
        publicHost: typeof msg.publicHost === 'string' ? msg.publicHost : undefined,
        agentVersion: typeof msg.agentVersion === 'string' ? msg.agentVersion : undefined,
        javaVersion: typeof msg.javaVersion === 'string' ? msg.javaVersion : undefined,
        osInfo: typeof msg.osInfo === 'string' ? msg.osInfo : undefined,
        cpuCores: typeof msg.cpuCores === 'number' ? msg.cpuCores : undefined,
        totalRamMb: typeof msg.totalRamMb === 'number' ? msg.totalRamMb : undefined,
        totalDiskGb: typeof msg.totalDiskGb === 'number' ? msg.totalDiskGb : undefined,
        usedCpuPercent: typeof msg.usedCpuPercent === 'number' ? msg.usedCpuPercent : null,
        usedRamMb: typeof msg.usedRamMb === 'number' ? msg.usedRamMb : null,
        usedDiskGb: typeof msg.usedDiskGb === 'number' ? msg.usedDiskGb : null,
      });
      this.broadcastToClients({ type: 'node:heartbeat', nodeId });
      return;
    }

    if (type === 'server:telemetry' && typeof msg.serverId === 'string') {
      const srv = this.db.getServer(msg.serverId);
      if (!srv || srv.nodeId !== nodeId) return;
      const status = msg.status as ServerStatus | undefined;
      if (status && ['offline', 'starting', 'online', 'stopping', 'crashed'].includes(status)) {
        this.db.updateServer(srv.id, { status });
      }
      const telemetry: ServerTelemetry = {
        source: 'node_agent',
        cpuPercent: typeof msg.cpuPercent === 'number' ? msg.cpuPercent : null,
        ramUsedMb: typeof msg.ramUsedMb === 'number' ? msg.ramUsedMb : null,
        ramAllocatedMb: srv.settings.memoryMb,
        diskUsedMb: typeof msg.diskUsedMb === 'number' ? msg.diskUsedMb : null,
        uptimeSeconds: typeof msg.uptimeSeconds === 'number' ? msg.uptimeSeconds : null,
        tps: typeof msg.tps === 'number' ? msg.tps : null,
        mspt: typeof msg.mspt === 'number' ? msg.mspt : null,
        onlinePlayers: typeof msg.onlinePlayers === 'number' ? msg.onlinePlayers : null,
        maxPlayers: srv.settings.maxPlayers,
        playerNames: Array.isArray(msg.playerNames) ? msg.playerNames.map(String) : [],
        networkStatus: status === 'online' ? 'connected' : 'not_connected',
        pingMs: typeof msg.pingMs === 'number' ? msg.pingMs : null,
        updatedAt: new Date().toISOString(),
      };
      this.serverTelemetry.set(srv.id, telemetry);
      this.broadcastToClients({ type: 'server:telemetry', serverId: srv.id, status: status || srv.status, telemetry }, srv.id);
      return;
    }

    if (type === 'server:console' && typeof msg.serverId === 'string' && typeof msg.message === 'string') {
      const level = (['INFO', 'WARN', 'ERROR', 'SYSTEM'].includes(String(msg.level)) ? msg.level : 'INFO') as ConsoleLine['level'];
      this.appendConsoleLine(msg.serverId, level, msg.message);
      return;
    }

    if (type === 'server:crashed' && typeof msg.serverId === 'string') {
      const srv = this.db.getServer(msg.serverId);
      if (!srv || srv.nodeId !== nodeId) return;
      this.db.updateServer(srv.id, { status: 'crashed' });
      const reason = typeof msg.reason === 'string' ? msg.reason : 'Unexpected JVM exit code.';
      this.appendConsoleLine(srv.id, 'ERROR', `Crash detected on node ${nodeId}: ${reason}`);
      this.db.recordAudit({
        actorId: null,
        actorName: `node:${nodeId}`,
        actorRole: 'NODE_AGENT',
        ipAddress: 'node-ws',
        action: 'server.crash_detected',
        target: srv.id,
        status: 'error',
        details: reason,
      });
      return;
    }

    if (type === 'plugin:install_result' && typeof msg.serverId === 'string' && typeof msg.pluginSlug === 'string') {
      const srv = this.db.getServer(msg.serverId);
      if (!srv || srv.nodeId !== nodeId) return;
      const existing = this.db.listServerPlugins(srv.id).find((p) => p.pluginSlug === msg.pluginSlug);
      if (!existing) return;
      const ok = Boolean(msg.ok);
      this.db.upsertServerPlugin({
        serverId: srv.id,
        pluginSlug: existing.pluginSlug,
        pluginName: existing.pluginName,
        version: existing.version,
        sourceName: existing.sourceName,
        downloadUrl: existing.downloadUrl,
        status: ok ? 'installed_verified' : 'failed',
        statusMessage:
          typeof msg.message === 'string'
            ? msg.message
            : ok
            ? 'Installed and verified on connected Minecraft node.'
            : 'Node failed to install plugin.',
        installedAt: ok ? new Date().toISOString() : null,
      });
      this.appendConsoleLine(
        srv.id,
        ok ? 'INFO' : 'ERROR',
        `Plugin ${existing.pluginName}: ${ok ? 'installed and verified by node' : String(msg.message || 'install failed')}`
      );
    }
  }

  isNodeOnline(nodeId: string | null): boolean {
    if (!nodeId) return false;
    const conn = this.connectedNodes.get(nodeId);
    return Boolean(conn && conn.socket.readyState === WebSocket.OPEN);
  }

  dispatchToNode(nodeId: string | null, payload: Record<string, unknown>): { sent: boolean; reason?: string } {
    if (!nodeId) {
      return { sent: false, reason: 'No dedicated hosting node is assigned to this server.' };
    }
    const conn = this.connectedNodes.get(nodeId);
    if (!conn || conn.socket.readyState !== WebSocket.OPEN) {
      return {
        sent: false,
        reason: `Assigned node (${nodeId}) is currently offline. Start the MineCloud Node Agent on your VPS to execute live operations.`,
      };
    }
    conn.socket.send(JSON.stringify(payload));
    return { sent: true };
  }

  disconnectNode(nodeId: string): void {
    const conn = this.connectedNodes.get(nodeId);
    if (conn) {
      conn.socket.close(1000, 'Revoked by Super Admin');
      this.connectedNodes.delete(nodeId);
    }
  }

  appendConsoleLine(serverId: string, level: ConsoleLine['level'], message: string): ConsoleLine {
    const line: ConsoleLine = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      level,
      message,
    };
    const existing = this.consoleBuffers.get(serverId) ?? [];
    existing.push(line);
    if (existing.length > 400) {
      existing.splice(0, existing.length - 400);
    }
    this.consoleBuffers.set(serverId, existing);
    this.broadcastToClients({ type: 'console:line', serverId, line }, serverId);
    return line;
  }

  getConsoleHistory(serverId: string): ConsoleLine[] {
    return this.consoleBuffers.get(serverId) ?? [];
  }

  getServerTelemetry(serverId: string): ServerTelemetry {
    const srv = this.db.getServer(serverId);
    if (!srv || !this.isNodeOnline(srv.nodeId)) {
      return {
        source: 'unavailable',
        cpuPercent: null,
        ramUsedMb: null,
        ramAllocatedMb: srv?.settings.memoryMb ?? null,
        diskUsedMb: null,
        uptimeSeconds: null,
        tps: null,
        mspt: null,
        onlinePlayers: null,
        maxPlayers: srv?.settings.maxPlayers ?? null,
        playerNames: [],
        networkStatus: 'not_connected',
        pingMs: null,
        updatedAt: null,
      };
    }
    return (
      this.serverTelemetry.get(serverId) ?? {
        source: 'unavailable',
        cpuPercent: null,
        ramUsedMb: null,
        ramAllocatedMb: srv.settings.memoryMb,
        diskUsedMb: null,
        uptimeSeconds: null,
        tps: null,
        mspt: null,
        onlinePlayers: null,
        maxPlayers: srv.settings.maxPlayers,
        playerNames: [],
        networkStatus: 'not_connected',
        pingMs: null,
        updatedAt: null,
      }
    );
  }

  private broadcastToClients(payload: Record<string, unknown>, filterServerId?: string): void {
    const text = JSON.stringify(payload);
    for (const client of this.clients) {
      if (client.socket.readyState !== WebSocket.OPEN) continue;
      if (filterServerId && client.subscribedServerId && client.subscribedServerId !== filterServerId) continue;
      client.socket.send(text);
    }
  }
}
