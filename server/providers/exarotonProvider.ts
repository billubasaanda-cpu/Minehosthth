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

interface ExarotonConfig {
  apiToken?: string;
  fetchImpl?: typeof fetch;
}

const EXAROTON_API_BASE = 'https://api.exaroton.com/v1';

// Official exaroton status codes: 0=OFFLINE, 1=ONLINE, 2=STARTING, 3=STOPPING, 4=RESTARTING, 5=SAVING, 6=LOADING, 7=CRASHED
function mapExarotonStatus(code: unknown): ProviderServerSummary['status'] {
  switch (Number(code)) {
    case 1:
      return 'online';
    case 2:
    case 6:
      return 'starting';
    case 3:
    case 5:
      return 'stopping';
    case 4:
      return 'restarting';
    case 7:
      return 'error';
    case 0:
      return 'offline';
    default:
      return 'unknown';
  }
}

function sanitizeServerId(serverId: string): string {
  const clean = serverId.trim();
  if (!/^[a-zA-Z0-9_-]{4,64}$/.test(clean)) {
    throw new Error('Invalid exaroton server ID.');
  }
  return clean;
}

/**
 * Official exaroton REST API v1 adapter (`https://api.exaroton.com/v1`).
 * Created by the Aternos team. New accounts include 5 free trial credits; additional usage is prepaid per RAM-hour.
 * Credentials live strictly in server-side env var: EXAROTON_API_TOKEN.
 */
export class ExarotonProvider implements MinecraftHostProvider {
  public readonly id = 'exaroton' as const;
  public readonly displayName = 'exaroton Official API (Aternos Team)';
  public readonly requiredEnvVars = ['EXAROTON_API_TOKEN'];
  public readonly billingWarning =
    'exaroton includes 5 free trial credits, then consumes 1 credit per GB-RAM per running hour. Confirm before starting a server so you never incur unwanted charges.';

  public readonly capabilities: ProviderCapabilities = {
    createServer: false,
    startServer: true,
    stopServer: true,
    restartServer: true,
    getServerStatus: true,
    getPlayerCount: true,
    getConsoleOutput: true,
    sendConsoleCommand: true,
    manageFiles: false,
    manageBackups: false,
    paperSupport: true,
    pluginsSupport: true,
    geyserBedrockSupport: true,
    viaVersionSupport: true,
  };

  private readonly overrideConfig?: ExarotonConfig;

  constructor(config?: ExarotonConfig) {
    this.overrideConfig = config;
  }

  private readRawToken(): string {
    const raw = (
      this.overrideConfig?.apiToken ??
      process.env.EXAROTON_API_TOKEN ??
      process.env.EXAROTON_API_KEY ??
      ''
    ).trim();
    return raw.replace(/^Bearer\s+/i, '').trim();
  }

  private getToken(): string {
    const token = this.readRawToken();
    if (!token) {
      throw new ProviderNotConfiguredError(this.displayName, this.requiredEnvVars);
    }
    return token;
  }

  public isConfigured(): boolean {
    return Boolean(this.readRawToken());
  }

  private async request<T>(endpoint: string, init?: RequestInit): Promise<T> {
    const token = this.getToken();
    const fetchFn = this.overrideConfig?.fetchImpl ?? fetch;
    const res = await fetchFn(`${EXAROTON_API_BASE}${endpoint}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
        ...(init?.headers as Record<string, string> | undefined),
      },
      signal: AbortSignal.timeout(12_000),
    });

    const json = (await res.json().catch(() => ({}))) as { success?: boolean; error?: string; data?: T };
    if (!res.ok || json.success === false) {
      throw new Error(`exaroton API error (${res.status}): ${json.error || res.statusText}`);
    }
    return (json.data ?? {}) as T;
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
        message: 'Set EXAROTON_API_TOKEN in backend environment secrets to connect your exaroton account.',
        requiredEnvVars: this.requiredEnvVars,
        billingWarning: this.billingWarning,
        capabilities: this.capabilities,
        checkedAt,
      };
    }

    try {
      const [account, servers] = await Promise.all([
        this.request<{ name?: string; credits?: number }>('/account'),
        this.listServers(),
      ]);
      return {
        providerId: this.id,
        displayName: this.displayName,
        configured: true,
        reachable: true,
        status: 'connected',
        message: `Connected as ${account.name || 'exaroton user'} · ${account.credits ?? 0} credits remaining.`,
        requiredEnvVars: this.requiredEnvVars,
        billingWarning: this.billingWarning,
        capabilities: this.capabilities,
        accountInfo: {
          credits: typeof account.credits === 'number' ? account.credits : 0,
          serverCount: servers.length,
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
        message: err instanceof Error ? err.message : 'Unable to reach exaroton API.',
        requiredEnvVars: this.requiredEnvVars,
        billingWarning: this.billingWarning,
        capabilities: this.capabilities,
        checkedAt,
      };
    }
  }

  public async listServers(): Promise<ProviderServerSummary[]> {
    const rows = await this.request<
      Array<{
        id: string;
        name: string;
        address?: string;
        port?: number;
        status?: number;
        software?: { name?: string; version?: string };
        players?: { max?: number; count?: number };
      }>
    >('/servers');

    return (Array.isArray(rows) ? rows : []).map((s) => ({
      id: String(s.id),
      providerId: this.id,
      name: String(s.name || 'exaroton Server'),
      status: mapExarotonStatus(s.status),
      address: s.address ? String(s.address) : null,
      javaPort: typeof s.port === 'number' ? s.port : 25565,
      bedrockPort: null,
      software: s.software?.name ? String(s.software.name) : null,
      mcVersion: s.software?.version ? String(s.software.version) : null,
      region: 'Europe / US (exaroton)',
      playersOnline: typeof s.players?.count === 'number' ? s.players.count : null,
      playersMax: typeof s.players?.max === 'number' ? s.players.max : null,
      memoryLimitMb: null,
      isDemo: false,
    }));
  }

  public async createServer(_input: CreateProviderServerInput): Promise<ProviderServerSummary> {
    throw new ProviderUnsupportedError('createServer — create servers in the exaroton dashboard first, then manage them via API');
  }

  public async startServer(serverId: string): Promise<{ message: string }> {
    const id = sanitizeServerId(serverId);
    await this.request(`/servers/${encodeURIComponent(id)}/start`, {
      method: 'POST',
      body: JSON.stringify({ useOwnCredits: false }),
    });
    return { message: `Start requested for exaroton server ${id}.` };
  }

  public async stopServer(serverId: string): Promise<{ message: string }> {
    const id = sanitizeServerId(serverId);
    await this.request(`/servers/${encodeURIComponent(id)}/stop`, { method: 'GET' });
    return { message: `Stop requested for exaroton server ${id}.` };
  }

  public async restartServer(serverId: string): Promise<{ message: string }> {
    const id = sanitizeServerId(serverId);
    await this.request(`/servers/${encodeURIComponent(id)}/restart`, { method: 'GET' });
    return { message: `Restart requested for exaroton server ${id}.` };
  }

  public async getServerStatus(serverId: string): Promise<ProviderServerStatus> {
    const id = sanitizeServerId(serverId);
    const data = await this.request<{ status?: number }>(`/servers/${encodeURIComponent(id)}`);
    return {
      serverId: id,
      providerId: this.id,
      status: mapExarotonStatus(data.status),
      cpuPercent: null,
      memoryUsedMb: null,
      memoryLimitMb: null,
      diskUsedMb: null,
      uptimeSeconds: null,
      updatedAt: new Date().toISOString(),
    };
  }

  public async getPlayerCount(serverId: string): Promise<ProviderPlayerCount> {
    const id = sanitizeServerId(serverId);
    const data = await this.request<{ players?: { count?: number; max?: number; list?: string[] } }>(
      `/servers/${encodeURIComponent(id)}`,
    );
    return {
      serverId: id,
      providerId: this.id,
      online: typeof data.players?.count === 'number' ? data.players.count : 0,
      max: typeof data.players?.max === 'number' ? data.players.max : 0,
      players: Array.isArray(data.players?.list) ? data.players.list.map(String) : [],
    };
  }

  public async getConsoleOutput(serverId: string): Promise<{ lines: string[] }> {
    const id = sanitizeServerId(serverId);
    const data = await this.request<{ content?: string }>(`/servers/${encodeURIComponent(id)}/logs`);
    const content = typeof data.content === 'string' ? data.content : '';
    return {
      lines: content ? content.split(/\r?\n/).slice(-120) : [],
    };
  }

  public async sendConsoleCommand(serverId: string, command: string): Promise<{ message: string }> {
    const id = sanitizeServerId(serverId);
    const trimmed = command.trim();
    if (!trimmed || trimmed.length > 500) {
      throw new Error('Command must be between 1 and 500 characters.');
    }
    await this.request(`/servers/${encodeURIComponent(id)}/command`, {
      method: 'POST',
      body: JSON.stringify({ command: trimmed }),
    });
    return { message: `Sent command to exaroton server ${id}.` };
  }

  public async listFiles(_serverId: string, _directory?: string): Promise<ProviderFileItem[]> {
    throw new ProviderUnsupportedError('manageFiles — use exaroton web panel for file management');
  }

  public async readFile(_serverId: string, _filePath: string): Promise<{ content: string }> {
    throw new ProviderUnsupportedError('manageFiles — use exaroton web panel for file reading');
  }

  public async writeFile(_serverId: string, _filePath: string, _content: string): Promise<{ message: string }> {
    throw new ProviderUnsupportedError('manageFiles — use exaroton web panel for file editing');
  }

  public async deleteFile(_serverId: string, _filePath: string): Promise<{ message: string }> {
    throw new ProviderUnsupportedError('manageFiles — use exaroton web panel for file deletion');
  }

  public async listBackups(_serverId: string): Promise<ProviderBackupItem[]> {
    throw new ProviderUnsupportedError('manageBackups — exaroton manages Google Drive backups via its web panel');
  }

  public async createBackup(_serverId: string, _name?: string): Promise<ProviderBackupItem> {
    throw new ProviderUnsupportedError('manageBackups — exaroton manages Google Drive backups via its web panel');
  }

  public async restoreBackup(_serverId: string, _backupId: string): Promise<{ message: string }> {
    throw new ProviderUnsupportedError('manageBackups — exaroton manages Google Drive backups via its web panel');
  }

  public async deleteBackup(_serverId: string, _backupId: string): Promise<{ message: string }> {
    throw new ProviderUnsupportedError('manageBackups — exaroton manages Google Drive backups via its web panel');
  }
}
