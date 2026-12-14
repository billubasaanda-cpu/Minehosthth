import React, { useCallback, useEffect, useState } from 'react';
import { Server, Copy, Check, Shield, RefreshCw, Smartphone, Monitor, ChevronDown, ChevronUp, FlaskConical } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { PublicServerInfo } from '../types';

interface PublicPortalViewProps {
  isSignedIn: boolean;
  onOpenAdmin: () => void;
  onOpenDemoMode?: () => void;
}

export function PublicPortalView({ isSignedIn, onOpenAdmin, onOpenDemoMode }: PublicPortalViewProps) {
  const [servers, setServers] = useState<PublicServerInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showJoinGuide, setShowJoinGuide] = useState(true);

  const loadServers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ servers: PublicServerInfo[] }>('/public/servers');
      setServers(res.servers);
    } catch {
      setServers([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadServers();
  }, [loadServers]);

  const handleCopy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(key);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // clipboard unavailable
    }
  };

  return (
    <div className="min-h-screen bg-[#090D16] text-slate-100 flex flex-col">
      {/* Clean 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 h-14 sm:h-16 bg-[#090D16]/90 backdrop-blur-md border-b border-slate-800/80 px-4 sm:px-6 lg:px-8">
        <div className="max-w-5xl mx-auto h-full flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-600 to-violet-600 flex items-center justify-center shrink-0">
              <svg viewBox="0 0 24 24" className="w-5 h-5 text-white" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M12 2L3 7v10l9 5 9-5V7l-9-5z" />
                <path d="M12 22V12" />
                <path d="M12 12L3 7" />
                <path d="M12 12l9-5" />
              </svg>
            </div>
            <span className="text-lg font-bold tracking-tight text-white whitespace-nowrap">MineCloud</span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={loadServers}
              aria-label="Refresh server status"
              className="min-h-[44px] min-w-[44px] rounded-xl border border-slate-800 hover:bg-slate-800/70 text-slate-300 flex items-center justify-center cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            {onOpenDemoMode && (
              <button
                type="button"
                onClick={onOpenDemoMode}
                className="min-h-[44px] px-3 sm:px-3.5 rounded-xl border border-violet-500/40 bg-violet-600/15 hover:bg-violet-600/25 text-violet-200 text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <FlaskConical className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline">Demo Mode</span>
                <span className="sm:hidden">Demo</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenAdmin}
              className="min-h-[44px] px-3.5 sm:px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Shield className="w-4 h-4 shrink-0" />
              <span>{isSignedIn ? 'Back to Admin' : 'Admin Login'}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8 max-w-5xl w-full mx-auto space-y-6">
        {/* Hero Title */}
        <section className="space-y-2">
          <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-white">
            Public Minecraft Server Portal
          </h1>
          <p className="text-sm sm:text-base text-slate-400 max-w-2xl leading-relaxed">
            No login required for players. Copy the Java or Bedrock (Android) server address below and join directly from
            Minecraft.
          </p>
        </section>

        {/* Server Directory */}
        <section aria-label="Public Minecraft servers" className="space-y-4">
          {loading && servers.length === 0 ? (
            <div className="h-44 rounded-2xl bg-[#111827] border border-slate-800 animate-pulse" />
          ) : servers.length === 0 ? (
            <div className="bg-[#111827] border border-slate-800 rounded-2xl p-8 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-slate-800/80 mx-auto flex items-center justify-center">
                <Server className="w-6 h-6 text-slate-400" />
              </div>
              <h2 className="text-base font-semibold text-white">No public servers created yet</h2>
              <p className="text-sm text-slate-400 max-w-md mx-auto">
                The server owner has not created a Minecraft server yet. Sign in to Admin Login to create and pair your
                first server.
              </p>
            </div>
          ) : (
            servers.map((srv, idx) => {
              const isOnline = srv.status === 'online';
              const javaAddress = srv.publicHost ? `${srv.publicHost}:${srv.javaPort}` : null;
              return (
                <article
                  key={`${srv.name}-${idx}`}
                  className="bg-[#111827] border border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-3 flex-wrap">
                        <h2 className="text-lg sm:text-xl font-bold text-white">{srv.name}</h2>
                        <span
                          className={`text-xs font-semibold ${
                            isOnline ? 'text-emerald-400' : 'text-slate-400'
                          }`}
                        >
                          {isOnline
                            ? 'Online'
                            : srv.status === 'node_disconnected'
                            ? 'Offline (Node Not Connected)'
                            : srv.status.charAt(0).toUpperCase() + srv.status.slice(1)}
                        </span>
                      </div>
                      <p className="text-sm text-slate-300">{srv.motd}</p>
                      <p className="text-xs text-slate-400">
                        {srv.software === 'bedrock_dedicated' ? 'Bedrock Dedicated' : `Paper ${srv.mcVersion}`}
                        {' · '}
                        {srv.edition === 'crossplay'
                          ? 'Java + Bedrock Crossplay'
                          : srv.edition === 'java'
                          ? 'Java Edition'
                          : 'Bedrock Edition'}
                        {srv.region ? ` · ${srv.region}` : ''}
                      </p>
                    </div>

                    <div className="text-left sm:text-right font-mono tabular-nums shrink-0">
                      <p className="text-xs text-slate-400 font-sans">Players Online</p>
                      <p className="text-base font-semibold text-white mt-0.5">
                        {srv.onlinePlayers !== null ? `${srv.onlinePlayers} / ${srv.maxPlayers}` : 'Not connected'}
                      </p>
                    </div>
                  </div>

                  {/* Connection Info */}
                  {srv.publicHost ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-800/80">
                      {srv.edition !== 'bedrock' && javaAddress && (
                        <div className="p-3.5 rounded-xl bg-[#090D16] border border-slate-800 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-xs text-slate-400 flex items-center gap-1.5">
                              <Monitor className="w-3.5 h-3.5 text-blue-400" />
                              <span>Java Edition (PC)</span>
                            </p>
                            <p className="text-sm font-mono text-blue-300 truncate mt-1">{javaAddress}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleCopy(`java-${idx}`, javaAddress)}
                            className="min-h-[44px] px-3.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                          >
                            {copiedId === `java-${idx}` ? (
                              <Check className="w-3.5 h-3.5 text-emerald-400" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                            <span>{copiedId === `java-${idx}` ? 'Copied' : 'Copy'}</span>
                          </button>
                        </div>
                      )}

                      {(srv.edition === 'crossplay' || srv.edition === 'bedrock') && (
                        <div className="p-3.5 rounded-xl bg-[#090D16] border border-slate-800 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-xs text-slate-400 flex items-center gap-1.5">
                              <Smartphone className="w-3.5 h-3.5 text-violet-400" />
                              <span>Bedrock / Android (Geyser UDP)</span>
                            </p>
                            <p className="text-sm font-mono text-violet-300 truncate mt-1">
                              {srv.publicHost} · Port {srv.bedrockPort}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleCopy(`br-${idx}`, srv.publicHost!)}
                            className="min-h-[44px] px-3.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                          >
                            {copiedId === `br-${idx}` ? (
                              <Check className="w-3.5 h-3.5 text-emerald-400" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                            <span>{copiedId === `br-${idx}` ? 'Copied' : 'Copy IP'}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="pt-3 border-t border-slate-800/80 text-xs text-slate-400 leading-relaxed">
                      Server IP is not active yet because no live hosting provider or Linux node is connected. Once
                      configured in <span className="text-slate-200 font-medium">Admin → Super Admin → Providers</span>,
                      the real Java (Port <span className="font-mono">{srv.javaPort}</span>) and Bedrock (UDP Port{' '}
                      <span className="font-mono">{srv.bedrockPort}</span>) join addresses will appear here automatically.
                    </div>
                  )}
                </article>
              );
            })
          )}
        </section>

        {/* Expandable How To Join Guide for Android Bedrock & PC Java */}
        <section className="bg-[#111827] border border-slate-800 rounded-2xl overflow-hidden">
          <button
            type="button"
            aria-expanded={showJoinGuide}
            onClick={() => setShowJoinGuide((v) => !v)}
            className="w-full min-h-[52px] px-5 py-3.5 flex items-center justify-between text-left cursor-pointer hover:bg-slate-800/30"
          >
            <span className="text-sm sm:text-base font-semibold text-white">
              How to Join from Android (Bedrock) &amp; PC (Java)
            </span>
            {showJoinGuide ? (
              <ChevronUp className="w-4 h-4 text-slate-400" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-400" />
            )}
          </button>

          {showJoinGuide && (
            <div className="px-5 pb-5 pt-1 border-t border-slate-800/80 grid grid-cols-1 md:grid-cols-2 gap-5 text-sm text-slate-300">
              <div className="space-y-2 pt-3">
                <h3 className="font-semibold text-violet-300 flex items-center gap-2">
                  <Smartphone className="w-4 h-4" />
                  <span>Android / iOS / Bedrock Edition</span>
                </h3>
                <ol className="list-decimal list-inside space-y-1.5 text-xs sm:text-sm text-slate-400 leading-relaxed">
                  <li>Open Minecraft and tap <strong className="text-slate-200">Play → Servers → Add Server</strong>.</li>
                  <li>Paste the <strong className="text-slate-200">Server Address (IP)</strong> from above.</li>
                  <li>Set Port to <strong className="font-mono text-slate-200">19132</strong> (or the server's UDP port).</li>
                  <li>Tap <strong className="text-slate-200">Save</strong> and join — Floodgate lets Bedrock players join without a Java account.</li>
                </ol>
              </div>

              <div className="space-y-2 pt-3">
                <h3 className="font-semibold text-blue-300 flex items-center gap-2">
                  <Monitor className="w-4 h-4" />
                  <span>PC / Java Edition</span>
                </h3>
                <ol className="list-decimal list-inside space-y-1.5 text-xs sm:text-sm text-slate-400 leading-relaxed">
                  <li>Open Minecraft Java Edition matching the server version above.</li>
                  <li>Click <strong className="text-slate-200">Multiplayer → Add Server</strong>.</li>
                  <li>Paste the full <strong className="text-slate-200">Java Address (IP:Port)</strong>.</li>
                  <li>Click <strong className="text-slate-200">Done</strong> and join the world.</li>
                </ol>
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
