import React, { useMemo, useState } from 'react';
import {
  Search,
  UploadCloud,
  Plus,
  Trash2,
  Check,
  ShieldCheck,
} from 'lucide-react';
import type {
  CuratedPlugin,
  GitHubRepoSummary,
  MineHostServerConfig,
} from '../../types/minehost';

interface PluginsPageProps {
  config: MineHostServerConfig;
  curatedPlugins: CuratedPlugin[];
  connected: boolean;
  selectedRepo: GitHubRepoSummary | null;
  deploying: boolean;
  onChangeConfig: (patch: Partial<MineHostServerConfig>) => void;
  onDeployFiles: () => void;
}

const CATEGORIES = ['All', 'Crossplay', 'Protocol', 'Cracked', 'Essentials', 'Performance', 'Permissions'] as const;

const ALLOWED_PLUGIN_HOSTS = [
  'download.geysermc.org',
  'api.modrinth.com',
  'cdn.modrinth.com',
  'hangarcdn.papermc.io',
  'github.com',
  'objects.githubusercontent.com',
  'ci.lucko.me',
  'ci.ender.zone',
];

export function PluginsPage({
  config,
  curatedPlugins,
  connected,
  selectedRepo,
  deploying,
  onChangeConfig,
  onDeployFiles,
}: PluginsPageProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<(typeof CATEGORIES)[number]>('All');
  const [customUrl, setCustomUrl] = useState('');
  const [urlError, setUrlError] = useState<string | null>(null);

  const filteredPlugins = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return curatedPlugins.filter((plugin) => {
      const catMatch = activeCategory === 'All' || plugin.category === activeCategory;
      const textMatch =
        !q ||
        plugin.name.toLowerCase().includes(q) ||
        plugin.description.toLowerCase().includes(q) ||
        plugin.category.toLowerCase().includes(q);
      return catMatch && textMatch;
    });
  }, [curatedPlugins, searchQuery, activeCategory]);

  const handleTogglePlugin = (pluginId: string) => {
    const next = new Set(config.enabledPlugins);
    let geyserEnabled = config.geyserEnabled;
    let floodgateEnabled = config.floodgateEnabled;

    if (next.has(pluginId)) {
      next.delete(pluginId);
      if (pluginId === 'geyser') {
        geyserEnabled = false;
        floodgateEnabled = false;
        next.delete('floodgate');
      } else if (pluginId === 'floodgate') {
        floodgateEnabled = false;
      }
    } else {
      next.add(pluginId);
      if (pluginId === 'geyser') {
        geyserEnabled = true;
      } else if (pluginId === 'floodgate') {
        geyserEnabled = true;
        floodgateEnabled = true;
        next.add('geyser');
      }
    }

    onChangeConfig({
      enabledPlugins: Array.from(next),
      geyserEnabled,
      floodgateEnabled,
    });
  };

  const handleAddCustomUrl = (e: React.FormEvent) => {
    e.preventDefault();
    setUrlError(null);
    const trimmed = customUrl.trim();
    if (!trimmed) return;

    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      setUrlError('Enter a valid HTTPS URL ending in .jar.');
      return;
    }

    if (parsed.protocol !== 'https:') {
      setUrlError('Only HTTPS download URLs are permitted.');
      return;
    }
    if (!ALLOWED_PLUGIN_HOSTS.includes(parsed.hostname.toLowerCase())) {
      setUrlError(`Host "${parsed.hostname}" is not in the trusted plugin host allowlist.`);
      return;
    }
    if (!parsed.pathname.toLowerCase().endsWith('.jar')) {
      setUrlError('Custom plugin URLs must point directly to a .jar file.');
      return;
    }
    if (config.customPluginUrls.includes(trimmed)) {
      setUrlError('This custom plugin URL is already added.');
      return;
    }
    if (config.customPluginUrls.length >= 10) {
      setUrlError('Maximum of 10 custom plugin URLs reached.');
      return;
    }

    onChangeConfig({
      customPluginUrls: [...config.customPluginUrls, trimmed],
    });
    setCustomUrl('');
  };

  const handleRemoveCustomUrl = (urlToRemove: string) => {
    onChangeConfig({
      customPluginUrls: config.customPluginUrls.filter((u) => u !== urlToRemove),
    });
  };

  const enabledCount = config.enabledPlugins.length + config.customPluginUrls.length;

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            Plugin Management
          </h1>
          <p className="text-sm text-slate-400">
            Selected plugins are downloaded automatically into <code className="font-mono text-slate-300">server/plugins/</code> each time your GitHub Actions workflow boots PaperMC.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
          <button
            type="button"
            onClick={() =>
              onChangeConfig({
                enabledPlugins: curatedPlugins.map((p) => p.id),
                geyserEnabled: true,
                floodgateEnabled: true,
              })
            }
            className="min-h-[40px] px-3.5 rounded-lg border border-slate-700 hover:bg-slate-800 text-slate-200 text-xs font-medium whitespace-nowrap cursor-pointer"
          >
            Enable All ({curatedPlugins.length})
          </button>
          <button
            type="button"
            onClick={onDeployFiles}
            disabled={!connected || !selectedRepo || deploying}
            className="min-h-[40px] px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <UploadCloud className="w-4 h-4" />
            <span>{deploying ? 'Committing...' : `Commit ${enabledCount} Active Plugins`}</span>
          </button>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {CATEGORIES.map((cat) => {
            const active = activeCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategory(cat)}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-slate-800 text-white border border-slate-700'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent hover:bg-slate-800/40'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            aria-label="Search curated plugins"
            placeholder="Search plugins..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full min-h-[40px] pl-9 pr-3 rounded-lg bg-[#111622] border border-slate-800 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
          />
        </div>
      </div>

      {/* Curated Plugin List */}
      <section className="bg-[#111622] border border-slate-800/90 rounded-xl divide-y divide-slate-800/80">
        {filteredPlugins.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">
            No curated plugins match your current search filter.
          </div>
        ) : (
          filteredPlugins.map((plugin) => {
            const enabled = config.enabledPlugins.includes(plugin.id);
            return (
              <div
                key={plugin.id}
                className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                    <h2 className="text-sm font-semibold text-white">{plugin.name}</h2>
                    <span className="text-xs text-slate-500">·</span>
                    <span className="text-xs text-slate-400">{plugin.category}</span>
                    <span className="text-xs text-slate-500">·</span>
                    <span className="text-xs font-mono text-slate-500">{plugin.fileName}</span>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-400 leading-relaxed max-w-2xl">
                    {plugin.description}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Source: {plugin.sourceLabel}
                    {plugin.requiredForCrossplay ? ' · Recommended for Java + Bedrock crossplay' : ''}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => handleTogglePlugin(plugin.id)}
                  aria-pressed={enabled}
                  className={`min-h-[40px] px-4 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer transition-colors ${
                    enabled
                      ? 'bg-emerald-600/15 border border-emerald-500/40 text-emerald-300 hover:bg-emerald-600/25'
                      : 'bg-slate-800/80 border border-slate-700 text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  {enabled && <Check className="w-3.5 h-3.5" />}
                  <span>{enabled ? 'Enabled' : 'Enable Plugin'}</span>
                </button>
              </div>
            );
          })
        )}
      </section>

      {/* Custom HTTPS Plugin JAR URLs */}
      <section className="bg-[#111622] border border-slate-800/90 rounded-xl p-6 space-y-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <h2 className="text-base font-semibold text-white">Custom Plugin JAR URLs</h2>
          </div>
          <p className="text-xs text-slate-400">
            Add direct HTTPS <code className="font-mono text-slate-300">.jar</code> links from trusted Minecraft hosts (Modrinth, Hangar, GitHub Releases, GeyserMC, Lucko).
          </p>
        </div>

        <form onSubmit={handleAddCustomUrl} className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="url"
            aria-label="Custom plugin HTTPS JAR URL"
            placeholder="https://cdn.modrinth.com/data/.../plugin.jar"
            value={customUrl}
            onChange={(e) => setCustomUrl(e.target.value)}
            className="flex-1 min-h-[42px] px-3 rounded-lg bg-[#0B0F17] border border-slate-700 text-sm text-slate-100 font-mono placeholder:text-slate-600 focus:outline-none focus:border-emerald-500"
          />
          <button
            type="submit"
            className="min-h-[42px] px-4 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add JAR URL</span>
          </button>
        </form>

        {urlError && (
          <p role="alert" className="text-xs text-red-400">
            {urlError}
          </p>
        )}

        {config.customPluginUrls.length > 0 && (
          <ul className="divide-y divide-slate-800/80 border-t border-slate-800/80 pt-2">
            {config.customPluginUrls.map((url) => (
              <li key={url} className="py-2.5 flex items-center justify-between gap-3">
                <span className="font-mono text-xs text-slate-300 break-all">{url}</span>
                <button
                  type="button"
                  aria-label={`Remove ${url}`}
                  onClick={() => handleRemoveCustomUrl(url)}
                  className="min-h-[36px] min-w-[36px] rounded-lg hover:bg-red-500/15 text-slate-400 hover:text-red-300 flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
