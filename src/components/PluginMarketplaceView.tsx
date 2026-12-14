import React, { useEffect, useState } from 'react';
import { Search, ExternalLink, Download, CheckCircle2, Clock, AlertTriangle } from 'lucide-react';
import { apiRequest, ApiError } from '../lib/api';
import type { MinecraftServer, PluginCatalogItem, ServerPlugin } from '../types';

interface PluginMarketplaceViewProps {
  servers: MinecraftServer[];
  initialServerId?: string | null;
  onPluginChanged?: () => void;
}

export function PluginMarketplaceView({ servers, initialServerId, onPluginChanged }: PluginMarketplaceViewProps) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All');
  const [categories, setCategories] = useState<string[]>(['All']);
  const [plugins, setPlugins] = useState<PluginCatalogItem[]>([]);
  const [targetServerId, setTargetServerId] = useState<string>(initialServerId || servers[0]?.id || '');
  const [serverPlugins, setServerPlugins] = useState<ServerPlugin[]>([]);
  const [busySlug, setBusySlug] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'info' | 'error'; message: string } | null>(null);

  const selectedServer = servers.find((s) => s.id === targetServerId) || null;

  useEffect(() => {
    if (!targetServerId && servers.length > 0) {
      setTargetServerId(servers[0].id);
    }
  }, [servers, targetServerId]);

  useEffect(() => {
    const params = new URLSearchParams();
    if (query.trim()) params.set('q', query.trim());
    if (category && category !== 'All') params.set('category', category);
    if (selectedServer?.mcVersion) params.set('mcVersion', selectedServer.mcVersion);

    apiRequest<{ plugins: PluginCatalogItem[]; categories: string[] }>(`/plugins/catalog?${params.toString()}`)
      .then((data) => {
        setPlugins(data.plugins);
        setCategories(data.categories);
      })
      .catch(() => {
        // ignore transient errors
      });
  }, [query, category, selectedServer?.mcVersion]);

  useEffect(() => {
    if (!targetServerId) {
      setServerPlugins([]);
      return;
    }
    apiRequest<{ plugins: ServerPlugin[] }>(`/servers/${targetServerId}`)
      .then((d) => setServerPlugins(d.plugins))
      .catch(() => setServerPlugins([]));
  }, [targetServerId]);

  const handleInstall = async (plugin: PluginCatalogItem) => {
    if (!targetServerId) {
      setFeedback({ type: 'error', message: 'Create or select a Paper server first before installing plugins.' });
      return;
    }
    setFeedback(null);
    setBusySlug(plugin.slug);
    try {
      const res = await apiRequest<{ plugin: ServerPlugin; nodeOnline: boolean }>(`/servers/${targetServerId}/plugins`, {
        method: 'POST',
        body: { pluginSlug: plugin.slug },
      });
      setServerPlugins((prev) => [res.plugin, ...prev.filter((p) => p.pluginSlug !== plugin.slug)]);
      setFeedback({
        type: 'info',
        message: res.nodeOnline
          ? `Dispatched ${plugin.name} to connected node for download & JAR verification.`
          : `${plugin.name} added to server manifest as "Queued (Awaiting Node)". It will not show as installed until your real Minecraft node downloads and confirms the JAR.`,
      });
      onPluginChanged?.();
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof ApiError ? err.message : 'Unable to install plugin.' });
    } finally {
      setBusySlug(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">Plugin Marketplace</h1>
          <p className="text-sm text-slate-400 mt-1">
            Trusted Paper, Spigot, and Crossplay plugins with Minecraft version compatibility checks.
          </p>
        </div>

        <div className="w-full md:w-72">
          <label htmlFor="marketplace-target" className="block text-xs font-medium text-slate-400 mb-1">
            Target Server
          </label>
          <select
            id="marketplace-target"
            value={targetServerId}
            onChange={(e) => setTargetServerId(e.target.value)}
            className="w-full min-h-[44px] px-3 rounded-xl bg-[#111827] border border-slate-800 text-slate-100 text-sm"
          >
            {servers.length === 0 ? (
              <option value="">No servers created yet</option>
            ) : (
              servers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.software} {s.mcVersion})
                </option>
              ))
            )}
          </select>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className={`p-4 rounded-2xl border text-sm ${
            feedback.type === 'error'
              ? 'bg-red-500/10 border-red-500/30 text-red-200'
              : 'bg-blue-500/10 border-blue-500/30 text-blue-100'
          }`}
        >
          {feedback.message}
        </div>
      )}

      {/* Search & Category Filter Controls */}
      <div className="space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            aria-label="Search plugins"
            placeholder="Search EssentialsX, LuckPerms, WorldEdit, GeyserMC, spark..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-[#111827] border border-slate-800 text-slate-100 placeholder-slate-500 text-sm focus:outline-none focus:border-blue-500"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`min-h-[38px] px-3.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                category === cat
                  ? 'bg-blue-600 text-white'
                  : 'bg-[#111827] border border-slate-800 text-slate-400 hover:text-slate-100'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Catalog Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {plugins.map((plugin) => {
          const existing = serverPlugins.find((sp) => sp.pluginSlug === plugin.slug);
          const softwareCompatible = !selectedServer || plugin.supportedSoftware.includes(selectedServer.software);
          const isCompatible = plugin.compatible && softwareCompatible;

          return (
            <article
              key={plugin.slug}
              className="bg-[#111827] border border-slate-800 rounded-2xl p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold text-white">{plugin.name}</h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {plugin.category} · v{plugin.latestVersion} · by {plugin.author}
                    </p>
                  </div>
                  <a
                    href={plugin.projectUrl}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={`Open official ${plugin.name} source`}
                    className="min-h-[36px] min-w-[36px] rounded-lg hover:bg-slate-800 text-slate-400 hover:text-slate-200 flex items-center justify-center shrink-0"
                  >
                    <ExternalLink className="w-4 h-4" />
                  </a>
                </div>

                <p className="text-sm text-slate-300 leading-relaxed">{plugin.summary}</p>

                <div className="text-xs text-slate-400 space-y-1 pt-1">
                  <p>
                    Source: <span className="text-slate-300">{plugin.trustedSource}</span>
                  </p>
                  <p className="font-mono tabular-nums">
                    MC {plugin.minMcVersion}–{plugin.maxMcVersion}
                    {selectedServer && (
                      <>
                        <span className="text-slate-600 mx-1.5" aria-hidden="true">·</span>
                        <span className={isCompatible ? 'text-emerald-400' : 'text-red-400'}>
                          {isCompatible ? 'Compatible' : 'Incompatible'}
                        </span>
                      </>
                    )}
                  </p>
                  {plugin.dependencies.length > 0 && (
                    <p>Requires: {plugin.dependencies.join(', ')}</p>
                  )}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-800/80 flex items-center justify-between gap-3">
                {existing ? (
                  <div className="flex items-center gap-2 text-xs font-medium">
                    {existing.status === 'installed_verified' ? (
                      <>
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span className="text-emerald-300">Installed (Node Verified)</span>
                      </>
                    ) : existing.status === 'incompatible' || existing.status === 'failed' ? (
                      <>
                        <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
                        <span className="text-red-300">{existing.status === 'incompatible' ? 'Incompatible' : 'Install Failed'}</span>
                      </>
                    ) : (
                      <>
                        <Clock className="w-4 h-4 text-amber-400 shrink-0" />
                        <span className="text-amber-300">Queued (Awaiting Node)</span>
                      </>
                    )}
                  </div>
                ) : (
                  <span className="text-xs text-slate-500">Not installed</span>
                )}

                <button
                  type="button"
                  disabled={!selectedServer || !isCompatible || busySlug === plugin.slug}
                  onClick={() => handleInstall(plugin)}
                  className="min-h-[40px] px-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:bg-slate-800 disabled:text-slate-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>
                    {busySlug === plugin.slug
                      ? 'Sending...'
                      : existing
                      ? 'Re-Sync'
                      : selectedServer?.nodeOnline
                      ? 'Install'
                      : 'Queue Install'}
                  </span>
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
