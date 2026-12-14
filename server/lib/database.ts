import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { generateOpaqueToken, hashPassword, sha256Hex, verifyPassword } from './security';
import type {
  AuditLogRecord,
  BackupRecord,
  NodeRecord,
  PlayerPermissionRecord,
  ServerEdition,
  ServerPluginRecord,
  ServerRecord,
  ServerSettings,
  ServerSoftware,
  ServerStatus,
  UserRecord,
  UserRole,
} from './types';

export interface NodeAuthRecord extends NodeRecord {
  secretEncrypted: string;
}

export class MineCloudDatabase {
  private readonly db: DatabaseSync;
  public readonly dbPath: string;

  constructor(dbPath: string) {
    this.dbPath = dbPath;
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.initSchema();
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        username TEXT NOT NULL UNIQUE,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL,
        created_at TEXT NOT NULL,
        last_login_at TEXT
      );

      CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        ip_address TEXT NOT NULL,
        user_agent TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS nodes (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        region TEXT NOT NULL,
        provider TEXT NOT NULL,
        public_host TEXT,
        secret_key TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'offline',
        last_heartbeat_at TEXT,
        agent_version TEXT,
        java_version TEXT,
        os_info TEXT,
        cpu_cores INTEGER,
        total_ram_mb INTEGER,
        total_disk_gb INTEGER,
        used_cpu_percent REAL,
        used_ram_mb INTEGER,
        used_disk_gb REAL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS servers (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        edition TEXT NOT NULL,
        software TEXT NOT NULL,
        mc_version TEXT NOT NULL,
        node_id TEXT,
        status TEXT NOT NULL DEFAULT 'node_disconnected',
        settings_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (node_id) REFERENCES nodes(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS server_plugins (
        id TEXT PRIMARY KEY,
        server_id TEXT NOT NULL,
        plugin_slug TEXT NOT NULL,
        plugin_name TEXT NOT NULL,
        version TEXT NOT NULL,
        source_name TEXT NOT NULL,
        download_url TEXT NOT NULL,
        status TEXT NOT NULL,
        status_message TEXT NOT NULL,
        installed_at TEXT,
        updated_at TEXT NOT NULL,
        UNIQUE(server_id, plugin_slug),
        FOREIGN KEY (server_id) REFERENCES servers(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS player_permissions (
        id TEXT PRIMARY KEY,
        server_id TEXT NOT NULL,
        player_name TEXT NOT NULL,
        platform TEXT NOT NULL,
        uuid_or_xuid TEXT NOT NULL,
        list_type TEXT NOT NULL,
        op_level INTEGER NOT NULL DEFAULT 4,
        permission_group TEXT NOT NULL DEFAULT 'default',
        reason TEXT,
        created_at TEXT NOT NULL,
        UNIQUE(server_id, player_name, list_type),
        FOREIGN KEY (server_id) REFERENCES servers(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS backups (
        id TEXT PRIMARY KEY,
        server_id TEXT NOT NULL,
        label TEXT NOT NULL,
        trigger_type TEXT NOT NULL,
        file_name TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        sha256 TEXT NOT NULL,
        file_count INTEGER NOT NULL,
        created_by TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (server_id) REFERENCES servers(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS audit_logs (
        id TEXT PRIMARY KEY,
        actor_id TEXT,
        actor_name TEXT NOT NULL,
        actor_role TEXT NOT NULL,
        ip_address TEXT NOT NULL,
        action TEXT NOT NULL,
        target TEXT NOT NULL,
        status TEXT NOT NULL,
        details TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);
      CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_backups_server ON backups(server_id, created_at DESC);
    `);
  }

  close(): void {
    this.db.close();
  }

  // --- Super Admin & Users ---
  hasSuperAdmin(): boolean {
    const row = this.db.prepare(`SELECT COUNT(*) AS count FROM users WHERE role = 'SUPER_ADMIN'`).get() as {
      count: number;
    };
    return Number(row.count) > 0;
  }

  createInitialSuperAdmin(params: { username: string; email: string; password: string }): UserRecord {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      if (this.hasSuperAdmin()) {
        throw new Error('OWNER_ALREADY_INITIALIZED');
      }
      const id = `usr_${generateOpaqueToken(8)}`;
      const now = new Date().toISOString();
      const passwordHash = hashPassword(params.password);
      this.db
        .prepare(
          `INSERT INTO users (id, username, email, password_hash, role, created_at, last_login_at)
           VALUES (?, ?, ?, ?, 'SUPER_ADMIN', ?, NULL)`
        )
        .run(id, params.username.trim(), params.email.trim().toLowerCase(), passwordHash, now);
      this.db.exec('COMMIT');
      return {
        id,
        username: params.username.trim(),
        email: params.email.trim().toLowerCase(),
        role: 'SUPER_ADMIN',
        createdAt: now,
        lastLoginAt: null,
      };
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  ensureEnvSuperAdmin(email: string, password: string): void {
    if (!password) return;
    const normalizedEmail = (email || 'owner@minecloud.local').trim().toLowerCase();
    const existing = this.db
      .prepare(`SELECT id FROM users WHERE role = 'SUPER_ADMIN' LIMIT 1`)
      .get() as { id: string } | undefined;
    const passwordHash = hashPassword(password);
    if (existing) {
      this.db
        .prepare(`UPDATE users SET email = ?, password_hash = ? WHERE id = ?`)
        .run(normalizedEmail, passwordHash, existing.id);
    } else {
      const id = `usr_${generateOpaqueToken(8)}`;
      this.db
        .prepare(
          `INSERT INTO users (id, username, email, password_hash, role, created_at, last_login_at)
           VALUES (?, ?, ?, ?, 'SUPER_ADMIN', ?, NULL)`
        )
        .run(id, 'owner', normalizedEmail, passwordHash, new Date().toISOString());
    }
  }

  createUser(params: { username: string; email: string; password: string; role: Exclude<UserRole, 'SUPER_ADMIN'> }): UserRecord {
    const id = `usr_${generateOpaqueToken(8)}`;
    const now = new Date().toISOString();
    const passwordHash = hashPassword(params.password);
    this.db
      .prepare(
        `INSERT INTO users (id, username, email, password_hash, role, created_at, last_login_at)
         VALUES (?, ?, ?, ?, ?, ?, NULL)`
      )
      .run(id, params.username.trim(), params.email.trim().toLowerCase(), passwordHash, params.role, now);
    return {
      id,
      username: params.username.trim(),
      email: params.email.trim().toLowerCase(),
      role: params.role,
      createdAt: now,
      lastLoginAt: null,
    };
  }

  authenticateUser(identifier: string, password: string): UserRecord | null {
    const normalized = identifier.trim().toLowerCase();
    const row = this.db
      .prepare(
        `SELECT id, username, email, password_hash, role, created_at, last_login_at
         FROM users WHERE LOWER(email) = ? OR LOWER(username) = ? LIMIT 1`
      )
      .get(normalized, normalized) as
      | {
          id: string;
          username: string;
          email: string;
          password_hash: string;
          role: UserRole;
          created_at: string;
          last_login_at: string | null;
        }
      | undefined;
    if (!row) return null;
    if (!verifyPassword(password, row.password_hash)) return null;

    const now = new Date().toISOString();
    this.db.prepare(`UPDATE users SET last_login_at = ? WHERE id = ?`).run(now, row.id);
    return {
      id: row.id,
      username: row.username,
      email: row.email,
      role: row.role,
      createdAt: row.created_at,
      lastLoginAt: now,
    };
  }

  listUsers(): UserRecord[] {
    const rows = this.db
      .prepare(`SELECT id, username, email, role, created_at, last_login_at FROM users ORDER BY created_at ASC`)
      .all() as Array<{
      id: string;
      username: string;
      email: string;
      role: UserRole;
      created_at: string;
      last_login_at: string | null;
    }>;
    return rows.map((r) => ({
      id: r.id,
      username: r.username,
      email: r.email,
      role: r.role,
      createdAt: r.created_at,
      lastLoginAt: r.last_login_at,
    }));
  }

  deleteUser(userId: string): boolean {
    const target = this.db.prepare(`SELECT role FROM users WHERE id = ?`).get(userId) as { role: UserRole } | undefined;
    if (!target || target.role === 'SUPER_ADMIN') return false;
    const res = this.db.prepare(`DELETE FROM users WHERE id = ?`).run(userId);
    return Number(res.changes) > 0;
  }

  // --- Sessions ---
  createSession(userId: string, ipAddress: string, userAgent: string, ttlHours = 24): { token: string; expiresAt: string } {
    const token = generateOpaqueToken(32);
    const tokenHash = sha256Hex(token);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + ttlHours * 3600 * 1000).toISOString();
    this.db
      .prepare(
        `INSERT INTO sessions (token_hash, user_id, ip_address, user_agent, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(tokenHash, userId, ipAddress, userAgent.slice(0, 200), expiresAt, now.toISOString());
    return { token, expiresAt };
  }

  getSessionUser(token: string): UserRecord | null {
    if (!token) return null;
    const tokenHash = sha256Hex(token);
    const now = new Date().toISOString();
    const row = this.db
      .prepare(
        `SELECT u.id, u.username, u.email, u.role, u.created_at, u.last_login_at, s.expires_at
         FROM sessions s
         INNER JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ? LIMIT 1`
      )
      .get(tokenHash) as
      | {
          id: string;
          username: string;
          email: string;
          role: UserRole;
          created_at: string;
          last_login_at: string | null;
          expires_at: string;
        }
      | undefined;

    if (!row) return null;
    if (row.expires_at <= now) {
      this.db.prepare(`DELETE FROM sessions WHERE token_hash = ?`).run(tokenHash);
      return null;
    }
    return {
      id: row.id,
      username: row.username,
      email: row.email,
      role: row.role,
      createdAt: row.created_at,
      lastLoginAt: row.last_login_at,
    };
  }

  revokeSession(token: string): void {
    const tokenHash = sha256Hex(token);
    this.db.prepare(`DELETE FROM sessions WHERE token_hash = ?`).run(tokenHash);
  }

  purgeExpiredSessions(): void {
    this.db.prepare(`DELETE FROM sessions WHERE expires_at <= ?`).run(new Date().toISOString());
  }

  // --- Nodes ---
  createNode(params: { name: string; region: string; provider: string; publicHost?: string | null }): {
    node: NodeRecord;
    pairingSecret: string;
  } {
    const id = `node_${generateOpaqueToken(6)}`;
    const pairingSecret = generateOpaqueToken(32);
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO nodes (id, name, region, provider, public_host, secret_key, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'offline', ?)`
      )
      .run(
        id,
        params.name.trim(),
        params.region.trim(),
        params.provider.trim(),
        params.publicHost?.trim() || null,
        pairingSecret,
        now
      );
    const node = this.getNode(id)!;
    return { node, pairingSecret };
  }

  getNode(nodeId: string): NodeRecord | null {
    const row = this.db.prepare(`SELECT * FROM nodes WHERE id = ?`).get(nodeId) as Record<string, unknown> | undefined;
    return row ? this.mapNodeRow(row) : null;
  }

  getNodeWithSecret(nodeId: string): NodeAuthRecord | null {
    const row = this.db.prepare(`SELECT * FROM nodes WHERE id = ?`).get(nodeId) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      ...this.mapNodeRow(row),
      secretEncrypted: String(row.secret_key),
    };
  }

  listNodes(): NodeRecord[] {
    const rows = this.db.prepare(`SELECT * FROM nodes ORDER BY created_at DESC`).all() as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapNodeRow(r));
  }

  updateNodeTelemetry(
    nodeId: string,
    patch: {
      status: 'online' | 'offline';
      publicHost?: string | null;
      agentVersion?: string | null;
      javaVersion?: string | null;
      osInfo?: string | null;
      cpuCores?: number | null;
      totalRamMb?: number | null;
      totalDiskGb?: number | null;
      usedCpuPercent?: number | null;
      usedRamMb?: number | null;
      usedDiskGb?: number | null;
    }
  ): void {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE nodes SET
          status = ?,
          last_heartbeat_at = CASE WHEN ? = 'online' THEN ? ELSE last_heartbeat_at END,
          public_host = COALESCE(?, public_host),
          agent_version = COALESCE(?, agent_version),
          java_version = COALESCE(?, java_version),
          os_info = COALESCE(?, os_info),
          cpu_cores = COALESCE(?, cpu_cores),
          total_ram_mb = COALESCE(?, total_ram_mb),
          total_disk_gb = COALESCE(?, total_disk_gb),
          used_cpu_percent = ?,
          used_ram_mb = ?,
          used_disk_gb = ?
         WHERE id = ?`
      )
      .run(
        patch.status,
        patch.status,
        now,
        patch.publicHost ?? null,
        patch.agentVersion ?? null,
        patch.javaVersion ?? null,
        patch.osInfo ?? null,
        patch.cpuCores ?? null,
        patch.totalRamMb ?? null,
        patch.totalDiskGb ?? null,
        patch.status === 'online' ? (patch.usedCpuPercent ?? null) : null,
        patch.status === 'online' ? (patch.usedRamMb ?? null) : null,
        patch.status === 'online' ? (patch.usedDiskGb ?? null) : null,
        nodeId
      );
  }

  markAllNodesOffline(): void {
    this.db
      .prepare(`UPDATE nodes SET status = 'offline', used_cpu_percent = NULL, used_ram_mb = NULL, used_disk_gb = NULL`)
      .run();
    this.db.prepare(`UPDATE servers SET status = 'node_disconnected' WHERE status IN ('online', 'starting', 'stopping')`).run();
  }

  rotateNodeSecret(nodeId: string): string | null {
    const existing = this.getNode(nodeId);
    if (!existing) return null;
    const nextSecret = generateOpaqueToken(32);
    this.db.prepare(`UPDATE nodes SET secret_key = ?, status = 'offline' WHERE id = ?`).run(nextSecret, nodeId);
    return nextSecret;
  }

  deleteNode(nodeId: string): boolean {
    this.db.prepare(`UPDATE servers SET node_id = NULL, status = 'node_disconnected' WHERE node_id = ?`).run(nodeId);
    const res = this.db.prepare(`DELETE FROM nodes WHERE id = ?`).run(nodeId);
    return Number(res.changes) > 0;
  }

  private mapNodeRow(r: Record<string, unknown>): NodeRecord {
    return {
      id: String(r.id),
      name: String(r.name),
      region: String(r.region),
      provider: String(r.provider),
      publicHost: r.public_host ? String(r.public_host) : null,
      status: r.status === 'online' ? 'online' : 'offline',
      lastHeartbeatAt: r.last_heartbeat_at ? String(r.last_heartbeat_at) : null,
      agentVersion: r.agent_version ? String(r.agent_version) : null,
      javaVersion: r.java_version ? String(r.java_version) : null,
      osInfo: r.os_info ? String(r.os_info) : null,
      cpuCores: r.cpu_cores != null ? Number(r.cpu_cores) : null,
      totalRamMb: r.total_ram_mb != null ? Number(r.total_ram_mb) : null,
      totalDiskGb: r.total_disk_gb != null ? Number(r.total_disk_gb) : null,
      usedCpuPercent: r.used_cpu_percent != null ? Number(r.used_cpu_percent) : null,
      usedRamMb: r.used_ram_mb != null ? Number(r.used_ram_mb) : null,
      usedDiskGb: r.used_disk_gb != null ? Number(r.used_disk_gb) : null,
      createdAt: String(r.created_at),
    };
  }

  // --- Servers ---
  createServer(params: {
    name: string;
    edition: ServerEdition;
    software: ServerSoftware;
    mcVersion: string;
    nodeId: string | null;
    settings: ServerSettings;
  }): ServerRecord {
    const id = `srv_${generateOpaqueToken(6)}`;
    const now = new Date().toISOString();
    const initialStatus: ServerStatus = params.nodeId ? 'offline' : 'node_disconnected';
    this.db
      .prepare(
        `INSERT INTO servers (id, name, edition, software, mc_version, node_id, status, settings_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        params.name.trim(),
        params.edition,
        params.software,
        params.mcVersion,
        params.nodeId,
        initialStatus,
        JSON.stringify(params.settings),
        now,
        now
      );
    return this.getServer(id)!;
  }

  getServer(serverId: string): ServerRecord | null {
    const row = this.db.prepare(`SELECT * FROM servers WHERE id = ?`).get(serverId) as Record<string, unknown> | undefined;
    return row ? this.mapServerRow(row) : null;
  }

  listServers(): ServerRecord[] {
    const rows = this.db.prepare(`SELECT * FROM servers ORDER BY created_at DESC`).all() as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapServerRow(r));
  }

  updateServer(
    serverId: string,
    patch: Partial<{
      name: string;
      edition: ServerEdition;
      software: ServerSoftware;
      mcVersion: string;
      nodeId: string | null;
      status: ServerStatus;
      settings: ServerSettings;
    }>
  ): ServerRecord | null {
    const current = this.getServer(serverId);
    if (!current) return null;
    const now = new Date().toISOString();
    const nextName = patch.name !== undefined ? patch.name.trim() : current.name;
    const nextEdition = patch.edition ?? current.edition;
    const nextSoftware = patch.software ?? current.software;
    const nextVersion = patch.mcVersion ?? current.mcVersion;
    const nextNodeId = patch.nodeId !== undefined ? patch.nodeId : current.nodeId;
    const nextStatus = patch.status ?? current.status;
    const nextSettings = patch.settings ?? current.settings;

    this.db
      .prepare(
        `UPDATE servers
         SET name = ?, edition = ?, software = ?, mc_version = ?, node_id = ?, status = ?, settings_json = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(
        nextName,
        nextEdition,
        nextSoftware,
        nextVersion,
        nextNodeId,
        nextStatus,
        JSON.stringify(nextSettings),
        now,
        serverId
      );
    return this.getServer(serverId);
  }

  deleteServer(serverId: string): boolean {
    const res = this.db.prepare(`DELETE FROM servers WHERE id = ?`).run(serverId);
    return Number(res.changes) > 0;
  }

  private mapServerRow(r: Record<string, unknown>): ServerRecord {
    return {
      id: String(r.id),
      name: String(r.name),
      edition: String(r.edition) as ServerEdition,
      software: String(r.software) as ServerSoftware,
      mcVersion: String(r.mc_version),
      nodeId: r.node_id ? String(r.node_id) : null,
      status: String(r.status) as ServerStatus,
      settings: JSON.parse(String(r.settings_json)) as ServerSettings,
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    };
  }

  // --- Server Plugins ---
  upsertServerPlugin(params: {
    serverId: string;
    pluginSlug: string;
    pluginName: string;
    version: string;
    sourceName: string;
    downloadUrl: string;
    status: ServerPluginRecord['status'];
    statusMessage: string;
    installedAt?: string | null;
  }): ServerPluginRecord {
    const now = new Date().toISOString();
    const existing = this.db
      .prepare(`SELECT id, installed_at FROM server_plugins WHERE server_id = ? AND plugin_slug = ?`)
      .get(params.serverId, params.pluginSlug) as { id: string; installed_at: string | null } | undefined;

    if (existing) {
      this.db
        .prepare(
          `UPDATE server_plugins
           SET version = ?, source_name = ?, download_url = ?, status = ?, status_message = ?, installed_at = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(
          params.version,
          params.sourceName,
          params.downloadUrl,
          params.status,
          params.statusMessage,
          params.installedAt !== undefined ? params.installedAt : existing.installed_at,
          now,
          existing.id
        );
      return this.listServerPlugins(params.serverId).find((p) => p.id === existing.id)!;
    }

    const id = `plg_${generateOpaqueToken(6)}`;
    this.db
      .prepare(
        `INSERT INTO server_plugins (id, server_id, plugin_slug, plugin_name, version, source_name, download_url, status, status_message, installed_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        params.serverId,
        params.pluginSlug,
        params.pluginName,
        params.version,
        params.sourceName,
        params.downloadUrl,
        params.status,
        params.statusMessage,
        params.installedAt ?? null,
        now
      );
    return this.listServerPlugins(params.serverId).find((p) => p.id === id)!;
  }

  listServerPlugins(serverId: string): ServerPluginRecord[] {
    const rows = this.db
      .prepare(`SELECT * FROM server_plugins WHERE server_id = ? ORDER BY updated_at DESC`)
      .all(serverId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      serverId: String(r.server_id),
      pluginSlug: String(r.plugin_slug),
      pluginName: String(r.plugin_name),
      version: String(r.version),
      sourceName: String(r.source_name),
      downloadUrl: String(r.download_url),
      status: String(r.status) as ServerPluginRecord['status'],
      statusMessage: String(r.status_message),
      installedAt: r.installed_at ? String(r.installed_at) : null,
      updatedAt: String(r.updated_at),
    }));
  }

  removeServerPlugin(serverId: string, pluginSlug: string): boolean {
    const res = this.db
      .prepare(`DELETE FROM server_plugins WHERE server_id = ? AND plugin_slug = ?`)
      .run(serverId, pluginSlug);
    return Number(res.changes) > 0;
  }

  // --- Player Permissions ---
  upsertPlayerPermission(params: {
    serverId: string;
    playerName: string;
    platform: 'java' | 'bedrock';
    uuidOrXuid: string;
    listType: 'operator' | 'whitelist' | 'banned';
    opLevel: number;
    permissionGroup: string;
    reason?: string | null;
  }): PlayerPermissionRecord {
    const now = new Date().toISOString();
    const existing = this.db
      .prepare(`SELECT id FROM player_permissions WHERE server_id = ? AND LOWER(player_name) = LOWER(?) AND list_type = ?`)
      .get(params.serverId, params.playerName.trim(), params.listType) as { id: string } | undefined;

    if (existing) {
      this.db
        .prepare(
          `UPDATE player_permissions
           SET platform = ?, uuid_or_xuid = ?, op_level = ?, permission_group = ?, reason = ?
           WHERE id = ?`
        )
        .run(
          params.platform,
          params.uuidOrXuid.trim(),
          params.opLevel,
          params.permissionGroup.trim(),
          params.reason ?? null,
          existing.id
        );
      return this.listPlayerPermissions(params.serverId).find((p) => p.id === existing.id)!;
    }

    const id = `ply_${generateOpaqueToken(6)}`;
    this.db
      .prepare(
        `INSERT INTO player_permissions (id, server_id, player_name, platform, uuid_or_xuid, list_type, op_level, permission_group, reason, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        params.serverId,
        params.playerName.trim(),
        params.platform,
        params.uuidOrXuid.trim(),
        params.listType,
        params.opLevel,
        params.permissionGroup.trim(),
        params.reason ?? null,
        now
      );
    return this.listPlayerPermissions(params.serverId).find((p) => p.id === id)!;
  }

  listPlayerPermissions(serverId: string): PlayerPermissionRecord[] {
    const rows = this.db
      .prepare(`SELECT * FROM player_permissions WHERE server_id = ? ORDER BY created_at DESC`)
      .all(serverId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      serverId: String(r.server_id),
      playerName: String(r.player_name),
      platform: String(r.platform) as 'java' | 'bedrock',
      uuidOrXuid: String(r.uuid_or_xuid),
      listType: String(r.list_type) as 'operator' | 'whitelist' | 'banned',
      opLevel: Number(r.op_level),
      permissionGroup: String(r.permission_group),
      reason: r.reason ? String(r.reason) : null,
      createdAt: String(r.created_at),
    }));
  }

  deletePlayerPermission(serverId: string, permissionId: string): boolean {
    const res = this.db
      .prepare(`DELETE FROM player_permissions WHERE id = ? AND server_id = ?`)
      .run(permissionId, serverId);
    return Number(res.changes) > 0;
  }

  // --- Backups ---
  createBackupRecord(params: Omit<BackupRecord, 'createdAt'>): BackupRecord {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO backups (id, server_id, label, trigger_type, file_name, size_bytes, sha256, file_count, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        params.id,
        params.serverId,
        params.label,
        params.triggerType,
        params.fileName,
        params.sizeBytes,
        params.sha256,
        params.fileCount,
        params.createdBy,
        now
      );
    return { ...params, createdAt: now };
  }

  listBackups(serverId: string): BackupRecord[] {
    const rows = this.db
      .prepare(`SELECT * FROM backups WHERE server_id = ? ORDER BY created_at DESC`)
      .all(serverId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      serverId: String(r.server_id),
      label: String(r.label),
      triggerType: String(r.trigger_type) as BackupRecord['triggerType'],
      fileName: String(r.file_name),
      sizeBytes: Number(r.size_bytes),
      sha256: String(r.sha256),
      fileCount: Number(r.file_count),
      createdBy: String(r.created_by),
      createdAt: String(r.created_at),
    }));
  }

  getBackup(serverId: string, backupId: string): BackupRecord | null {
    const r = this.db
      .prepare(`SELECT * FROM backups WHERE id = ? AND server_id = ?`)
      .get(backupId, serverId) as Record<string, unknown> | undefined;
    if (!r) return null;
    return {
      id: String(r.id),
      serverId: String(r.server_id),
      label: String(r.label),
      triggerType: String(r.trigger_type) as BackupRecord['triggerType'],
      fileName: String(r.file_name),
      sizeBytes: Number(r.size_bytes),
      sha256: String(r.sha256),
      fileCount: Number(r.file_count),
      createdBy: String(r.created_by),
      createdAt: String(r.created_at),
    };
  }

  deleteBackupRecord(serverId: string, backupId: string): boolean {
    const res = this.db.prepare(`DELETE FROM backups WHERE id = ? AND server_id = ?`).run(backupId, serverId);
    return Number(res.changes) > 0;
  }

  // --- Audit Logs ---
  recordAudit(entry: Omit<AuditLogRecord, 'id' | 'createdAt'>): AuditLogRecord {
    const id = `aud_${generateOpaqueToken(6)}`;
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO audit_logs (id, actor_id, actor_name, actor_role, ip_address, action, target, status, details, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        entry.actorId,
        entry.actorName,
        entry.actorRole,
        entry.ipAddress,
        entry.action,
        entry.target,
        entry.status,
        entry.details,
        now
      );
    return { id, ...entry, createdAt: now };
  }

  listAuditLogs(limit = 100): AuditLogRecord[] {
    const safeLimit = Math.min(Math.max(1, limit), 500);
    const rows = this.db
      .prepare(`SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT ?`)
      .all(safeLimit) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      actorId: r.actor_id ? String(r.actor_id) : null,
      actorName: String(r.actor_name),
      actorRole: String(r.actor_role),
      ipAddress: String(r.ip_address),
      action: String(r.action),
      target: String(r.target),
      status: String(r.status) as AuditLogRecord['status'],
      details: String(r.details),
      createdAt: String(r.created_at),
    }));
  }
}
