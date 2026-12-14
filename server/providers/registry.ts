import type { MineCloudDatabase } from '../lib/database';
import type { MineCloudNodeHub } from '../lib/nodeHub';
import type { WorkspaceFileManager } from '../lib/workspaceFiles';
import { ExarotonProvider } from './exarotonProvider';
import { MineCloudAgentProvider } from './minecloudAgentProvider';
import { PterodactylProvider } from './pterodactylProvider';
import type { MinecraftHostProvider, ProviderHealthReport, ProviderId } from './types';

/**
 * Pluggable hosting-provider registry.
 * Add or swap any MinecraftHostProvider implementation here without changing frontend code.
 */
export class ProviderRegistry {
  private readonly providers = new Map<ProviderId, MinecraftHostProvider>();

  public register(provider: MinecraftHostProvider): void {
    this.providers.set(provider.id, provider);
  }

  public get(id: ProviderId): MinecraftHostProvider | null {
    return this.providers.get(id) ?? null;
  }

  public list(): MinecraftHostProvider[] {
    return Array.from(this.providers.values());
  }

  public getConfiguredProviders(): MinecraftHostProvider[] {
    return this.list().filter((p) => p.isConfigured());
  }

  public async checkAllHealth(): Promise<{
    hasConnectedProvider: boolean;
    activeProviderId: ProviderId | null;
    providers: ProviderHealthReport[];
  }> {
    const reports = await Promise.all(this.list().map((p) => p.checkHealth()));
    const connected = reports.find((r) => r.status === 'connected');
    return {
      hasConnectedProvider: Boolean(connected),
      activeProviderId: connected ? connected.providerId : null,
      providers: reports,
    };
  }
}

export function createDefaultProviderRegistry(params: {
  db: MineCloudDatabase;
  hub: MineCloudNodeHub;
  files: WorkspaceFileManager;
}): ProviderRegistry {
  const registry = new ProviderRegistry();
  registry.register(new PterodactylProvider());
  registry.register(new ExarotonProvider());
  registry.register(new MineCloudAgentProvider(params.db, params.hub, params.files));
  return registry;
}
