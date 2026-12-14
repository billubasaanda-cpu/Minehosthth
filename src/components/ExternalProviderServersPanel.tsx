import React, { useCallback, useEffect, useState } from 'react';
import {
  Play,
  Square,
  RotateCw,
  Copy,
  Check,
  RefreshCw,
  Terminal,
  Users,
  FolderOpen,
  Archive,
  Send,
  AlertTriangle,
  AlertCircle,
  ExternalLink,
  Cloud,
} from 'lucide-react';
import { apiRequest, ApiError } from '../lib/api';
import type { ProviderHealthReport, ProviderHealthResponse, ProviderId } from '../types';

interface ExternalServerSummary {
  id: string;
  providerId: ProviderId;
  name: string;
  address: string | null;
  javaPort: number | null;
  bedrockPort: number | null;
  software: string | null;
  mcVersion: string | null;
  status: 'online' | 'offline' | 'starting' | 'stopping' | 'restarting' | 'error' | 'unknown';
  playersOnline: number | null;
  playersMax: number | null;
  memoryLimitMb: number | null;
  region: string | null;
}

interface ExternalProviderBundle {
  provider: ProviderHealthReport;
  servers: ExternalServerSummary[];
  loadError?: string;
}

interface ExternalProviderServersPanelProps {
  canOperate: boolean;
}

type DetailTab = 'console' | 'players' | 'files' | 'backups';

export function ExternalProviderServersPanel({ canOperate }: ExternalProviderServersPanelProps) {
  const [bundles, setBundles] = useState<ExternalProviderBundle[]>([]);
  const [loading, setLoading] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<DetailTab>('console');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [pendingPaidConfirm, setPendingPaidConfirm] = useState<{
    providerId: ProviderId;
    serverId: string;
    serverName: string;
    action: 'start' | 'restart';
    warning: string;
  } | null>(null);
  const [banner, setBanner] = useState<{ type: 'info' | 'error'; message: string } | null>(null);

  // Per-expanded-server live details
  const [consoleLines, setConsoleLines] = useState<string[]>([]);
  const [consoleUnsupported, setConsoleUnsupported] = useState<string | null>(null);
  const [commandInput, setCommandInput] = useState('');
  const [playersInfo, setPlayersInfo] = useState<{ online: number; max: number; players: string[] } | null>(null);
  const [playersUnsupported, setPlayersUnsupported] = useState<string | null>(null);
  const [filesInfo, setFilesInfo] = useState<{ name: string; path: string; type: 'file' | 'directory'; sizeBytes: number }[]>([]);
  const [filesUnsupported, setFilesUnsupported] = useState<string | null>(null);
  const [backupsInfo, setBackupsInfo] = useState<{ id: string; name: string; sizeBytes: number; createdAt: string }[]>([]);
  const [backupsUnsupported, setBackupsUnsupported] = useState<string | null>(null);
  const [loadingDetails, setLoadingDetails] = useState(false);

  const loadConnectedProviders = useCallback(async () => {
    setLoading(true);
    try {
      const health = await apiRequest<ProviderHealthResponse>('/providers/health');
      const external = health.providers.filter(
        (p) => p.providerId !== 'minecloud_agent' && (p.status === 'connected' || p.status === 'error')
      );

      const results = await Promise.all(
        external.map(async (provider): Promise<ExternalProviderBundle> => {
          if (provider.status !== 'connected') {
            return { provider, servers: [], loadError: provider.message };
          }
          try {
            const res = await apiRequest<{ servers: ExternalServerSummary[] }>(
              `/providers/${provider.providerId}/servers`
            );
            return { provider, servers: res.servers || [] };
          } catch (err) {
            return {
              provider,
              servers: [],
              loadError: err instanceof ApiError ? err.message : 'Unable to fetch servers from provider.',
            };
          }
        })
      );

      setBundles(results);
    } catch {
      // Keep quiet if health endpoint is unavailable
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadConnectedProviders();
  }, [loadConnectedProviders]);

  const loadServerDetailTab = useCallback(
    async (providerId: ProviderId, serverId: string, tab: DetailTab) => {
      setLoadingDetails(true);
      try {
        if (tab === 'console') {
          setConsoleUnsupported(null);
          try {
            const res = await apiRequest<{ lines: string[] }>(
              `/providers/${providerId}/servers/${serverId}/console`
            );
            setConsoleLines(res.lines || []);
          } catch (err) {
            setConsoleLines([]);
            setConsoleUnsupported(
              err instanceof ApiError ? err.message : 'Not supported by this provider'
            );
          }
        } else if (tab === 'players') {
          setPlayersUnsupported(null);
          try {
            const res = await apiRequest<{ players: { online: number; max: number; players: string[] } }>(
              `/providers/${providerId}/servers/${serverId}/players`
            );
            setPlayersInfo(res.players);
          } catch (err) {
            setPlayersInfo(null);
            setPlayersUnsupported(
              err instanceof ApiError ? err.message : 'Not supported by this provider'
            );
          }
        } else if (tab === 'files') {
          setFilesUnsupported(null);
          try {
            const res = await apiRequest<{
              files: { name: string; path: string; type: 'file' | 'directory'; sizeBytes: number }[];
            }>(`/providers/${providerId}/servers/${serverId}/files`);
            setFilesInfo(res.files || []);
          } catch (err) {
            setFilesInfo([]);
            setFilesUnsupported(
              err instanceof ApiError ? err.message : 'Not supported by this provider'
            );
          }
        } else if (tab === 'backups') {
          setBackupsUnsupported(null);
          try {
            const res = await apiRequest<{
              backups: { id: string; name: string; sizeBytes: number; createdAt: string }[];
            }>(`/providers/${providerId}/servers/${serverId}/backups`);
            setBackupsInfo(res.backups || []);
          } catch (err) {
            setBackupsInfo([]);
            setBackupsUnsupported(
              err instanceof ApiError ? err.message : 'Not supported by this provider'
            );
          }
        }
      } finally {
        setLoadingDetails(false);
      }
    },
    []
  );

  const executePower = async (
    providerId: ProviderId,
    serverId: string,
    action: 'start' | 'stop' | 'restart'
  ) => {
    const key = `${providerId}:${serverId}`;
    setBusyKey(key);
    setBanner(null);
    setPendingPaidConfirm(null);
    try {
      const res = await apiRequest<{ message: string }>(
        `/providers/${providerId}/servers/${serverId}/power`,
        {
          method: 'POST',
          body: { action },
        }
      );
      setBanner({ type: 'info', message: res.message || `Sent ${action} signal.` });
      await loadConnectedProviders();
    } catch (err) {
      setBanner({
        type: 'error',
        message: err instanceof ApiError ? err.message : `Failed to ${action} server.`,
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handlePowerClick = (
    provider: ProviderHealthReport,
    srv: ExternalServerSummary,
    action: 'start' | 'stop' | 'restart'
  ) => {
    if ((action === 'start' || action === 'restart') && provider.billingWarning) {
      setPendingPaidConfirm({
        providerId: provider.providerId,
        serverId: srv.id,
        serverName: srv.name,
        action,
        warning: provider.billingWarning,
      });
      return;
    }
    executePower(provider.providerId, srv.id, action);
  };

  const handleSendCommand = async (e: React.FormEvent, providerId: ProviderId, serverId: string) => {
    e.preventDefault();
    const cmd = commandInput.trim();
    if (!cmd) return;
    setBanner(null);
    try {
      const res = await apiRequest<{ message: string }>(
        `/providers/${providerId}/servers/${serverId}/command`,
        {
          method: 'POST',
          body: { command: cmd },
        }
      );
      setCommandInput('');
      setBanner({ type: 'info', message: res.message });
      loadServerDetailTab(providerId, serverId, 'console');
    } catch (err) {
      setBanner({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Unable to send console command.',
      });
    }
  };

  const copyAddress = async (key: string, address: string) => {
    try {
      await navigator.clipboard.writeText(address);
      setCopiedId(key);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // clipboard unavailable
    }
  };

  if (loading && bundles.length === 0) return null;
  if (bundles.length === 0) return null;

  return (
    <section aria-label="Connected external hosting providers" className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
            <Cloud className="w-4 h-4 text-emerald-400" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-semibold text-white">Connected Cloud Hosting Servers</h2>
            <p className="text-xs text-slate-400">Live Mode A servers synced directly from your configured provider API.</p>
          </div>
        </div>
        <button
          type="button"
          onClick={loadConnectedProviders}
          className="min-h-[40px] px-3 rounded-xl border border-slate-800 bg-[#111827] hover:bg-slate-800/70 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Sync Live</span>
        </button>
      </div>

      {banner && (
        <div
          role="status"
          className={`p-3.5 rounded-xl border text-xs sm:text-sm flex items-start gap-2.5 ${
            banner.type === 'error'
              ? 'bg-red-500/10 border-red-500/30 text-red-200'
              : 'bg-blue-500/10 border-blue-500/30 text-blue-100'
          }`}
        >
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{banner.message}</span>
        </div>
      )}

      {pendingPaidConfirm && (
        <div
          role="alertdialog"
          aria-label="Confirm credit usage"
          className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/40 space-y-3"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-amber-100">
                Confirm {pendingPaidConfirm.action === 'start' ? 'Start' : 'Restart'} for {pendingPaidConfirm.serverName}
              </h3>
              <p className="text-xs text-amber-200/90 leading-relaxed">{pendingPaidConfirm.warning}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                executePower(
                  pendingPaidConfirm.providerId,
                  pendingPaidConfirm.serverId,
                  pendingPaidConfirm.action
                )
              }
              className="min-h-[40px] px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold cursor-pointer"
            >
              Confirm {pendingPaidConfirm.action === 'start' ? 'Start Server' : 'Restart Server'}
            </button>
            <button
              type="button"
              onClick={() => setPendingPaidConfirm(null)}
              className="min-h-[40px] px-3.5 rounded-xl border border-amber-500/30 text-amber-100 hover:bg-amber-500/15 text-xs font-medium cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {bundles.map(({ provider, servers, loadError }) => (
        <div key={provider.providerId} className="space-y-3">
          {loadError && (
            <div className="p-4 rounded-2xl bg-red-500/10 border border-red-500/30 text-xs sm:text-sm text-red-200 space-y-1">
              <p className="font-semibold">{provider.displayName} — Connection Error</p>
              <p>{loadError}</p>
            </div>
          )}

          {!loadError && servers.length === 0 && (
            <div className="bg-[#111827] border border-slate-800 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <p className="text-sm font-semibold text-white">
                  {provider.displayName} is connected — no servers found yet
                </p>
                <p className="text-xs text-slate-400">
                  {provider.message}. Create a PaperMC server in your provider dashboard, then click Sync Live.
                </p>
              </div>
              {provider.providerId === 'exaroton' && (
                <a
                  href="https://exaroton.com/servers/"
                  target="_blank"
                  rel="noreferrer"
                  className="min-h-[40px] px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
                >
                  <span>Open exaroton Servers</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          )}

          {servers.map((srv) => {
            const key = `${provider.providerId}:${srv.id}`;
            const isExpanded = expandedKey === key;
            const isBusy = busyKey === key;
            const fullAddress =
              srv.address && srv.javaPort && !srv.address.includes(':') && srv.javaPort !== 25565
                ? `${srv.address}:${srv.javaPort}`
                : srv.address;

            return (
              <div
                key={key}
                className="bg-[#111827] border border-slate-800 rounded-2xl p-5 space-y-4"
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <h3 className="text-base font-bold text-white truncate">{srv.name}</h3>
                      <span className="text-xs text-blue-300 font-medium">{provider.displayName}</span>
                      <span
                        className={`text-xs font-semibold ${
                          srv.status === 'online'
                            ? 'text-emerald-400'
                            : srv.status === 'starting' || srv.status === 'stopping' || srv.status === 'restarting'
                            ? 'text-amber-400'
                            : srv.status === 'error'
                            ? 'text-red-400'
                            : 'text-slate-400'
                        }`}
                      >
                        {srv.status.toUpperCase()}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
                      <span>
                        {srv.software || 'Minecraft'} {srv.mcVersion || ''}
                      </span>
                      <span>
                        Players:{' '}
                        <strong className="text-slate-200 font-mono">
                          {srv.playersOnline ?? 0}/{srv.playersMax ?? 20}
                        </strong>
                      </span>
                      {srv.memoryLimitMb ? (
                        <span>
                          RAM: <strong className="text-slate-200 font-mono">{srv.memoryLimitMb} MB</strong>
                        </span>
                      ) : null}
                    </div>

                    {fullAddress && (
                      <div className="flex items-center gap-2 pt-1">
                        <code className="px-2.5 py-1 rounded-lg bg-[#090D16] border border-slate-800 text-xs font-mono text-emerald-300 break-all">
                          {fullAddress}
                        </code>
                        <button
                          type="button"
                          onClick={() => copyAddress(key, fullAddress)}
                          className="min-h-[34px] px-2.5 rounded-lg border border-slate-800 hover:bg-slate-800 text-xs text-slate-200 inline-flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          {copiedId === key ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-400" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>Copy IP</span>
                            </>
                          )}
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Power Controls */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {canOperate && (
                      <>
                        <button
                          type="button"
                          disabled={isBusy || srv.status === 'online' || srv.status === 'starting'}
                          onClick={() => handlePowerClick(provider, srv, 'start')}
                          className="min-h-[40px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Play className="w-3.5 h-3.5" />
                          <span>Start</span>
                        </button>
                        <button
                          type="button"
                          disabled={isBusy || srv.status === 'offline'}
                          onClick={() => handlePowerClick(provider, srv, 'restart')}
                          className="min-h-[40px] px-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <RotateCw className="w-3.5 h-3.5" />
                          <span>Restart</span>
                        </button>
                        <button
                          type="button"
                          disabled={isBusy || srv.status === 'offline' || srv.status === 'stopping'}
                          onClick={() => handlePowerClick(provider, srv, 'stop')}
                          className="min-h-[40px] px-3.5 rounded-xl bg-slate-800 hover:bg-red-600/80 disabled:opacity-50 text-slate-100 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Square className="w-3.5 h-3.5" />
                          <span>Stop</span>
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        if (isExpanded) {
                          setExpandedKey(null);
                        } else {
                          setExpandedKey(key);
                          setDetailTab('console');
                          loadServerDetailTab(provider.providerId, srv.id, 'console');
                        }
                      }}
                      className="min-h-[40px] px-3.5 rounded-xl border border-slate-700 hover:bg-slate-800 text-slate-200 text-xs font-semibold cursor-pointer"
                    >
                      {isExpanded ? 'Hide Console & Tools' : 'Open Console & Tools'}
                    </button>
                  </div>
                </div>

                {/* Expandable Live Tools */}
                {isExpanded && (
                  <div className="pt-4 border-t border-slate-800 space-y-4">
                    <div className="flex flex-wrap items-center gap-2">
                      {(
                        [
                          { id: 'console' as const, label: 'Console', icon: Terminal },
                          { id: 'players' as const, label: 'Players', icon: Users },
                          { id: 'files' as const, label: 'Files', icon: FolderOpen },
                          { id: 'backups' as const, label: 'Backups', icon: Archive },
                        ]
                      ).map((t) => {
                        const Icon = t.icon;
                        const active = detailTab === t.id;
                        return (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => {
                              setDetailTab(t.id);
                              loadServerDetailTab(provider.providerId, srv.id, t.id);
                            }}
                            className={`min-h-[38px] px-3 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 border cursor-pointer ${
                              active
                                ? 'bg-blue-600/20 border-blue-500/60 text-blue-200'
                                : 'bg-[#090D16] border-slate-800 text-slate-400 hover:text-white'
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5" />
                            <span>{t.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    {loadingDetails ? (
                      <div className="p-4 rounded-xl bg-[#090D16] border border-slate-800 text-xs text-slate-400">
                        Loading live data from {provider.displayName}...
                      </div>
                    ) : detailTab === 'console' ? (
                      <div className="space-y-3">
                        {consoleUnsupported ? (
                          <div className="p-3.5 rounded-xl bg-[#090D16] border border-slate-800 text-xs text-slate-300">
                            {consoleUnsupported}
                          </div>
                        ) : (
                          <div className="bg-[#090D16] border border-slate-800 rounded-xl p-3.5 font-mono text-xs text-slate-300 max-h-64 overflow-y-auto space-y-1">
                            {consoleLines.length === 0 ? (
                              <p className="text-slate-500">No log output yet (start the server to view logs).</p>
                            ) : (
                              consoleLines.map((line, i) => (
                                <div key={i} className="whitespace-pre-wrap break-all">
                                  {line}
                                </div>
                              ))
                            )}
                          </div>
                        )}
                        {canOperate && (
                          <form
                            onSubmit={(e) => handleSendCommand(e, provider.providerId, srv.id)}
                            className="flex gap-2"
                          >
                            <input
                              type="text"
                              value={commandInput}
                              onChange={(e) => setCommandInput(e.target.value)}
                              placeholder="Send Minecraft command (e.g. say Hello or op PlayerName)"
                              className="flex-1 min-h-[42px] px-3.5 rounded-xl bg-[#090D16] border border-slate-700 text-xs sm:text-sm font-mono text-slate-100 focus:outline-none focus:border-blue-500"
                            />
                            <button
                              type="submit"
                              className="min-h-[42px] px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <Send className="w-3.5 h-3.5" />
                              <span>Send</span>
                            </button>
                          </form>
                        )}
                      </div>
                    ) : detailTab === 'players' ? (
                      playersUnsupported ? (
                        <div className="p-3.5 rounded-xl bg-[#090D16] border border-slate-800 text-xs text-slate-300">
                          {playersUnsupported}
                        </div>
                      ) : (
                        <div className="p-4 rounded-xl bg-[#090D16] border border-slate-800 space-y-2 text-xs">
                          <p className="text-slate-300 font-semibold">
                            Online Players: {playersInfo?.online ?? 0} / {playersInfo?.max ?? srv.playersMax ?? 20}
                          </p>
                          {playersInfo && playersInfo.players.length > 0 ? (
                            <div className="flex flex-wrap gap-2">
                              {playersInfo.players.map((name) => (
                                <span
                                  key={name}
                                  className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 font-mono text-slate-200"
                                >
                                  {name}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <p className="text-slate-500">No players currently online.</p>
                          )}
                        </div>
                      )
                    ) : detailTab === 'files' ? (
                      filesUnsupported ? (
                        <div className="p-3.5 rounded-xl bg-[#090D16] border border-slate-800 text-xs text-slate-300">
                          {filesUnsupported}
                        </div>
                      ) : (
                        <div className="p-3.5 rounded-xl bg-[#090D16] border border-slate-800 space-y-1.5 text-xs font-mono text-slate-300 max-h-56 overflow-y-auto">
                          {filesInfo.length === 0 ? (
                            <p className="text-slate-500 font-sans">Directory is empty.</p>
                          ) : (
                            filesInfo.map((f) => (
                              <div key={f.path} className="flex items-center justify-between gap-2">
                                <span className="truncate">{f.type === 'file' ? f.name : `${f.name}/`}</span>
                                <span className="text-slate-500 shrink-0">{f.sizeBytes} B</span>
                              </div>
                            ))
                          )}
                        </div>
                      )
                    ) : backupsUnsupported ? (
                      <div className="p-3.5 rounded-xl bg-[#090D16] border border-slate-800 text-xs text-slate-300">
                        {backupsUnsupported}
                      </div>
                    ) : (
                      <div className="p-3.5 rounded-xl bg-[#090D16] border border-slate-800 space-y-1.5 text-xs text-slate-300">
                        {backupsInfo.length === 0 ? (
                          <p className="text-slate-500">No backups recorded on this provider.</p>
                        ) : (
                          backupsInfo.map((b) => (
                            <div key={b.id} className="flex items-center justify-between gap-2">
                              <span className="truncate font-medium">{b.name}</span>
                              <span className="text-slate-500 font-mono shrink-0">{b.createdAt}</span>
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ))}
    </section>
  );
}
