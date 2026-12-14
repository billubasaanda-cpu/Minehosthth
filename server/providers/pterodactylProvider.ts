import {
  ProviderNotConfiguredError,
  ProviderUnsupportedError,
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
import { assertSafeExternalUrl } from './urlGuard';

interface PterodactylConfig {
  panelUrl?: string;
  apiKey?: string;
  fetchImpl?: typeof fetch;
}

function mapPterodactylState(state: unknown): ProviderServerSummary['status'] {
  switch (String(state || '').toLowerCase()) {
    case 'running':
      return 'online';
    case 'starting':
      return 'starting';
    case 'stopping':
      return 'stopping';
    case 'offline':
      return 'offline';
    default:
      return 'unknown';
  }
}

function sanitizeServerId(serverId: string): string {
  const clean = serverId.trim();
  if (!/^[a-zA-Z0-9_-]{4,64}$/.test(clean)) {
    throw new Error('Invalid Pterodactyl server identifier.');
  }
  return clean;
}

/**
 * Official Pterodactyl Panel Client API adapter (`/api/client`).
 * Works with any Pterodactyl-powered Minecraft hosting provider (free or paid, including India hosts).
 * Credentials live strictly in server-side env vars: PTERODACTYL_PANEL_URL + PTERODACTYL_CLIENT_API_KEY.
 */
export class PterodactylProvider implements MinecraftHostProvider {
  public readonly id = 'pterodactyl' as const;
  public readonly displayName = 'Pterodactyl Client API (Any Compatible Host)';
  public readonly requiredEnvVars = ['PTERODACTYL_PANEL_URL', 'PTERODACTYL_CLIENT_API_KEY'];
  public readonly billingWarning =
    'Billing and free-tier renewal limits depend on the specific Pterodactyl host you connect. MineCloud never enables paid plans automatically.';

  public readonly capabilities: ProviderCapabilities = {
    createServer: false,
    startServer: true,
    stopServer: true,
    restartServer: true,
    getServerStatus: true,
    getPlayerCount: false,
    getConsoleOutput: false,
    sendConsoleCommand: true,
    manageFiles: true,
    manageBackups: true,
    paperSupport: true,
    pluginsSupport: true,
    geyserBedrockSupport: true,
    viaVersionSupport: true,
  };

  private readonly overrideConfig?: PterodactylConfig;

  constructor(config?: PterodactylConfig) {
    this.overrideConfig = config;
  }

  private getCredentials(): { baseUrl: string; apiKey: string; hostLabel: string } {
    const rawUrl = (this.overrideConfig?.panelUrl ?? process.env.PTERODACTYL_PANEL_URL ?? '').trim();
    const apiKey = (this.overrideConfig?.apiKey ?? process.env.PTERODACTYL_CLIENT_API_KEY ?? '').trim();
    const missing: string[] = [];
    if (!rawUrl) missing.push('PTERODACTYL_PANEL_URL');
    if (!apiKey) missing.push('PTERODACTYL_CLIENT_API_KEY');
    if (missing.length > 0) {
      throw new ProviderNotConfiguredError(this.displayName, missing);
    }
    const parsed = assertSafeExternalUrl(rawUrl);
    return {
      baseUrl: parsed.toString().replace(/\/+$/, ''),
      apiKey,
      hostLabel: parsed.hostname,
    };
  }

  public isConfigured(): boolean {
    try {
      this.getCredentials();
      return true;
    } catch {
      return false;
    }
  }

  private async request<T>(endpoint: string, init?: RequestInit & { rawText?: boolean }): Promise<T> {
    const { baseUrl, apiKey } = this.getCredentials();
    const fetchFn = this.overrideConfig?.fetchImpl ?? fetch;
    const url = `${baseUrl}${endpoint}`;

    const headers: Record<string, string> = {
      Authorization: `Bearer ${apiKey}`,
      Accept: 'application/json',
      ...(init?.headers as Record<string, string> | undefined),
    };
    if (init?.body && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }

    const res = await fetchFn(url, {
      ...init,
      headers,
      signal: AbortSignal.timeout(12_000),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Pterodactyl API error (${res.status}): ${errText.slice(0, 180) || res.statusText}`);
    }

    if (res.status === 204) {
      return {} as T;
    }
    if (init?.rawText) {
      return (await res.text()) as unknown as T;
    }
    return (await res.json()) as T;
  }

  public async checkHealth(): Promise<ProviderHealthReport> {
    const checkedAt = new Date().toISOString();
    if (!this.isConfigured()) {
      return {
        providerId: this.id,
        displayName: this.displayName,
        configured: false,
        reachable: false,
        status: 'not_configured',
        message: 'Set PTERODACTYL_PANEL_URL and PTERODACTYL_CLIENT_API_KEY in backend environment secrets.',
        requiredEnvVars: this.requiredEnvVars,
        billingWarning: this.billingWarning,
        capabilities: this.capabilities,
        checkedAt,
      };
    }

    try {
      const { hostLabel } = this.getCredentials();
      const servers = await this.listServers();
      return {
        providerId: this.id,
        displayName: this.displayName,
        configured: true,
        reachable: true,
        status: 'connected',
        message: `Connected to Pterodactyl panel (${hostLabel}). Found ${servers.length} server(s).`,
        requiredEnvVars: this.requiredEnvVars,
        billingWarning: this.billingWarning,
        capabilities: this.capabilities,
        accountInfo: {
          serverCount: servers.length,
          panelHost: hostLabel,
        },
        checkedAt,
      };
    } catch (err) {
      return {
        providerId: this.id,
        displayName: this.displayName,
        configured: true,
        reachable: false,
        status: 'error',
        message: err instanceof Error ? err.message : 'Unable to reach Pterodactyl panel API.',
        requiredEnvVars: this.requiredEnvVars,
        billingWarning: this.billingWarning,
        capabilities: this.capabilities,
        checkedAt,
      };
    }
  }

  public async listServers(): Promise<ProviderServerSummary[]> {
    const payload = await this.request<{
      data?: Array<{
        attributes?: {
          identifier?: string;
          name?: string;
          node?: string;
          limits?: { memory?: number };
          relationships?: {
            allocations?: {
              data?: Array<{
                attributes?: { ip?: string; ip_alias?: string | null; port?: number; is_default?: boolean };
              }>;
            };
          };
        };
      }>;
    }>('/api/client');

    const rows = payload.data ?? [];
    return rows.map((entry) => {
      const attr = entry.attributes ?? {};
      const allocations = attr.relationships?.allocations?.data ?? [];
      const primary = allocations.find((a) => a.attributes?.is_default)?.attributes ?? allocations[0]?.attributes;
      const host = primary?.ip_alias || primary?.ip || null;
      const port = typeof primary?.port === 'number' ? primary.port : null;

      return {
        id: String(attr.identifier || ''),
        providerId: this.id,
        name: String(attr.name || 'Unnamed Server'),
        status: 'unknown',
        address: host && port ? `${host}:${port}` : host,
        javaPort: port,
        bedrockPort: null,
        software: 'Paper / Custom Container',
        mcVersion: null,
        region: attr.node ? String(attr.node) : null,
        playersOnline: null,
        playersMax: null,
        memoryLimitMb: typeof attr.limits?.memory === 'number' ? attr.limits.memory : null,
        isDemo: false,
      };
    });
  }

  public async createServer(_input: CreateProviderServerInput): Promise<ProviderServerSummary> {
    throw new ProviderUnsupportedError('createServer — Pterodactyl Client API manages existing servers; create servers inside your host panel');
  }

  public async startServer(serverId: string): Promise<{ message: string }> {
    const id = sanitizeServerId(serverId);
    await this.request(`/api/client/servers/${encodeURIComponent(id)}/power`, {
      method: 'POST',
      body: JSON.stringify({ signal: 'start' }),
    });
    return { message: `Start signal sent to Pterodactyl server ${id}.` };
  }

  public async stopServer(serverId: string): Promise<{ message: string }> {
    const id = sanitizeServerId(serverId);
    await this.request(`/api/client/servers/${encodeURIComponent(id)}/power`, {
      method: 'POST',
      body: JSON.stringify({ signal: 'stop' }),
    });
    return { message: `Graceful stop signal sent to Pterodactyl server ${id}.` };
  }

  public async restartServer(serverId: string): Promise<{ message: string }> {
    const id = sanitizeServerId(serverId);
    await this.request(`/api/client/servers/${encodeURIComponent(id)}/power`, {
      method: 'POST',
      body: JSON.stringify({ signal: 'restart' }),
    });
    return { message: `Restart signal sent to Pterodactyl server ${id}.` };
  }

  public async getServerStatus(serverId: string): Promise<ProviderServerStatus> {
    const id = sanitizeServerId(serverId);
    const data = await this.request<{
      attributes?: {
        current_state?: string;
        resources?: {
          memory_bytes?: number;
          cpu_absolute?: number;
          disk_bytes?: number;
          uptime?: number;
        };
      };
    }>(`/api/client/servers/${encodeURIComponent(id)}/resources`);

    const attr = data.attributes ?? {};
    const r = attr.resources ?? {};
    return {
      serverId: id,
      providerId: this.id,
      status: mapPterodactylState(attr.current_state),
      cpuPercent: typeof r.cpu_absolute === 'number' ? Math.round(r.cpu_absolute * 10) / 10 : null,
      memoryUsedMb: typeof r.memory_bytes === 'number' ? Math.round(r.memory_bytes / (1024 * 1024)) : null,
      memoryLimitMb: null,
      diskUsedMb: typeof r.disk_bytes === 'number' ? Math.round(r.disk_bytes / (1024 * 1024)) : null,
      uptimeSeconds: typeof r.uptime === 'number' ? Math.floor(r.uptime / 1000) : null,
      updatedAt: new Date().toISOString(),
    };
  }

  public async getPlayerCount(_serverId: string): Promise<ProviderPlayerCount> {
    throw new ProviderUnsupportedError('getPlayerCount — Pterodactyl Client API does not expose live Minecraft player lists over REST');
  }

  public async getConsoleOutput(_serverId: string): Promise<{ lines: string[] }> {
    throw new ProviderUnsupportedError('getConsoleOutput — Pterodactyl streams console via Wings WebSockets rather than REST log polling');
  }

  public async sendConsoleCommand(serverId: string, command: string): Promise<{ message: string }> {
    const id = sanitizeServerId(serverId);
    const trimmed = command.trim();
    if (!trimmed || trimmed.length > 500) {
      throw new Error('Command must be between 1 and 500 characters.');
    }
    await this.request(`/api/client/servers/${encodeURIComponent(id)}/command`, {
      method: 'POST',
      body: JSON.stringify({ command: trimmed }),
    });
    return { message: `Dispatched command to Pterodactyl server ${id}.` };
  }

  public async listFiles(serverId: string, directory = '/'): Promise<ProviderFileItem[]> {
    const id = sanitizeServerId(serverId);
    const cleanDir = directory.startsWith('/') ? directory : `/${directory}`;
    const res = await this.request<{
      data?: Array<{
        attributes?: {
          name?: string;
          is_file?: boolean;
          size?: number;
          modified_at?: string;
        };
      }>;
    }>(`/api/client/servers/${encodeURIComponent(id)}/files/list?directory=${encodeURIComponent(cleanDir)}`);

    return (res.data ?? []).map((item) => {
      const attr = item.attributes ?? {};
      const name = String(attr.name || '');
      const fullPath = cleanDir === '/' ? `/${name}` : `${cleanDir.replace(/\/+$/, '')}/${name}`;
      return {
        name,
        path: fullPath,
        type: attr.is_file ? 'file' : 'directory',
        sizeBytes: typeof attr.size === 'number' ? attr.size : 0,
        updatedAt: String(attr.modified_at || new Date().toISOString()),
      };
    });
  }

  public async readFile(serverId: string, filePath: string): Promise<{ content: string }> {
    const id = sanitizeServerId(serverId);
    const cleanPath = filePath.startsWith('/') ? filePath : `/${filePath}`;
    const content = await this.request<string>(
      `/api/client/servers/${encodeURIComponent(id)}/files/contents?file=${encodeURIComponent(cleanPath)}`,
      { rawText: true },
    );
    return { content };
  }

  public async writeFile(serverId: string, filePath: string, content: string): Promise<{ message: string }> {
    const id = sanitizeServerId(serverId);
    const cleanPath = filePath.startsWith('/') ? filePath : `/${filePath}`;
    await this.request(
      `/api/client/servers/${encodeURIComponent(id)}/files/write?file=${encodeURIComponent(cleanPath)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: content,
      },
    );
    return { message: `Saved ${cleanPath} on Pterodactyl server ${id}.` };
  }

  public async deleteFile(serverId: string, filePath: string): Promise<{ message: string }> {
    const id = sanitizeServerId(serverId);
    const cleanPath = filePath.startsWith('/') ? filePath : `/${filePath}`;
    const idx = cleanPath.lastIndexOf('/');
    const root = idx <= 0 ? '/' : cleanPath.slice(0, idx);
    const name = cleanPath.slice(idx + 1);
    await this.request(`/api/client/servers/${encodeURIComponent(id)}/files/delete`, {
      method: 'POST',
      body: JSON.stringify({ root, files: [name] }),
    });
    return { message: `Deleted ${cleanPath} on Pterodactyl server ${id}.` };
  }

  public async listBackups(serverId: string): Promise<ProviderBackupItem[]> {
    const id = sanitizeServerId(serverId);
    const res = await this.request<{
      data?: Array<{
        attributes?: {
          uuid?: string;
          name?: string;
          bytes?: number;
          created_at?: string;
          is_successful?: boolean;
        };
      }>;
    }>(`/api/client/servers/${encodeURIComponent(id)}/backups`);

    return (res.data ?? []).map((item) => {
      const attr = item.attributes ?? {};
      return {
        id: String(attr.uuid || ''),
        name: String(attr.name || 'Backup'),
        sizeBytes: typeof attr.bytes === 'number' ? attr.bytes : 0,
        createdAt: String(attr.created_at || new Date().toISOString()),
        successful: Boolean(attr.is_successful ?? true),
      };
    });
  }

  public async createBackup(serverId: string, name?: string): Promise<ProviderBackupItem> {
    const id = sanitizeServerId(serverId);
    const res = await this.request<{
      attributes?: {
        uuid?: string;
        name?: string;
        bytes?: number;
        created_at?: string;
        is_successful?: boolean;
      };
    }>(`/api/client/servers/${encodeURIComponent(id)}/backups`, {
      method: 'POST',
      body: JSON.stringify(name ? { name } : {}),
    });
    const attr = res.attributes ?? {};
    return {
      id: String(attr.uuid || ''),
      name: String(attr.name || name || 'Backup'),
      sizeBytes: typeof attr.bytes === 'number' ? attr.bytes : 0,
      createdAt: String(attr.created_at || new Date().toISOString()),
      successful: Boolean(attr.is_successful ?? true),
    };
  }

  public async restoreBackup(serverId: string, backupId: string): Promise<{ message: string }> {
    const id = sanitizeServerId(serverId);
    const bId = sanitizeServerId(backupId);
    await this.request(`/api/client/servers/${encodeURIComponent(id)}/backups/${encodeURIComponent(bId)}/restore`, {
      method: 'POST',
      body: JSON.stringify({ truncate: false }),
    });
    return { message: `Restore initiated for backup ${bId}.` };
  }

  public async deleteBackup(serverId: string, backupId: string): Promise<{ message: string }> {
    const id = sanitizeServerId(serverId);
    const bId = sanitizeServerId(backupId);
    await this.request(`/api/client/servers/${encodeURIComponent(id)}/backups/${encodeURIComponent(bId)}`, {
      method: 'DELETE',
    });
    return { message: `Deleted backup ${bId}.` };
  }
}
