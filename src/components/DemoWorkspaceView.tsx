import React, { useState } from 'react';
import {
  Play,
  Square,
  RotateCw,
  Terminal,
  FolderOpen,
  HardDrive,
  Users,
  Puzzle,
  FlaskConical,
  Send,
  ShieldAlert,
  ArrowRight,
  Plus,
} from 'lucide-react';
import { INITIAL_DEMO_SERVERS, type DemoServer } from '../lib/demoData';

interface DemoWorkspaceViewProps {
  onSwitchToConnected: () => void;
  onOpenAdminLogin?: () => void;
  isSignedIn: boolean;
}

type DemoSubTab = 'console' | 'players' | 'plugins' | 'files' | 'backups';

export function DemoWorkspaceView({ onSwitchToConnected, onOpenAdminLogin, isSignedIn }: DemoWorkspaceViewProps) {
  const [servers, setServers] = useState<DemoServer[]>(INITIAL_DEMO_SERVERS);
  const [selectedId, setSelectedId] = useState<string>(INITIAL_DEMO_SERVERS[0].id);
  const [subTab, setSubTab] = useState<DemoSubTab>('console');
  const [cmdInput, setCmdInput] = useState('');
  const [selectedFilePath, setSelectedFilePath] = useState<string | null>('/server.properties');

  const activeServer = servers.find((s) => s.id === selectedId) ?? servers[0];

  const updateActive = (updater: (srv: DemoServer) => DemoServer) => {
    setServers((prev) => prev.map((s) => (s.id === activeServer.id ? updater(s) : s)));
  };

  const handlePower = (action: 'start' | 'stop' | 'restart') => {
    const stamp = new Date().toTimeString().slice(0, 8);
    if (action === 'start') {
      updateActive((s) => ({
        ...s,
        status: 'online',
        cpuPercent: 19.6,
        memoryUsedMb: Math.min(s.memoryLimitMb, 1620),
        tps: 20.0,
        consoleLines: [...s.consoleLines, `[DEMO ${stamp} INFO]: Simulated boot completed (Demo Mode only — no live JVM).`],
      }));
    } else if (action === 'stop') {
      updateActive((s) => ({
        ...s,
        status: 'offline',
        cpuPercent: 0,
        memoryUsedMb: 0,
        tps: 0,
        playersOnline: [],
        consoleLines: [...s.consoleLines, `[DEMO ${stamp} INFO]: Simulated graceful shutdown complete.`],
      }));
    } else {
      updateActive((s) => ({
        ...s,
        status: 'online',
        cpuPercent: 21.2,
        memoryUsedMb: Math.min(s.memoryLimitMb, 1710),
        tps: 20.0,
        consoleLines: [...s.consoleLines, `[DEMO ${stamp} INFO]: Simulated server restart complete.`],
      }));
    }
  };

  const handleSendCommand = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = cmdInput.trim();
    if (!trimmed) return;
    const stamp = new Date().toTimeString().slice(0, 8);
    updateActive((s) => ({
      ...s,
      consoleLines: [
        ...s.consoleLines,
        `> ${trimmed}`,
        `[DEMO ${stamp} INFO]: Executed simulated command "${trimmed}" (no real Minecraft server connected).`,
      ],
    }));
    setCmdInput('');
  };

  const handleCreateDemoBackup = () => {
    const nextNum = activeServer.backups.length + 1;
    updateActive((s) => ({
      ...s,
      backups: [
        {
          id: `demo_bk_${Date.now()}`,
          name: `[DEMO] Manual Snapshot #${nextNum}`,
          sizeMb: 155,
          createdAt: 'Just now (Demo)',
        },
        ...s.backups,
      ],
    }));
  };

  const selectedFile = activeServer.files.find((f) => f.path === selectedFilePath && f.type === 'file') ?? null;

  return (
    <div className="space-y-6">
      {/* Persistent Unmistakable Mode B Banner */}
      <div
        role="status"
        className="bg-violet-950/50 border border-violet-500/40 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
      >
        <div className="flex items-start gap-3">
          <FlaskConical className="w-5 h-5 text-violet-300 mt-0.5 shrink-0" />
          <div className="space-y-1">
            <h2 className="text-sm sm:text-base font-semibold text-white">
              MODE B — Demo / Development Mode (Simulated Data Only)
            </h2>
            <p className="text-xs sm:text-sm text-violet-200/80 leading-relaxed">
              No real Minecraft hosting provider is connected in this view. Every server, metric, player, file, and
              console log below is clearly labelled <strong className="text-white">[DEMO]</strong> and strictly isolated
              from live hosting data.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isSignedIn ? (
            <button
              type="button"
              onClick={onSwitchToConnected}
              className="min-h-[44px] px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span>Switch to Mode A (Connected)</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            onOpenAdminLogin && (
              <button
                type="button"
                onClick={onOpenAdminLogin}
                className="min-h-[44px] px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span>Owner Sign In (Connect Provider)</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )
          )}
        </div>
      </div>

      {/* Demo Server Selector */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {servers.map((srv) => {
          const active = srv.id === activeServer.id;
          return (
            <button
              key={srv.id}
              type="button"
              onClick={() => {
                setSelectedId(srv.id);
                setSelectedFilePath(srv.files.find((f) => f.type === 'file')?.path ?? null);
              }}
              className={`text-left p-5 rounded-2xl border transition-colors cursor-pointer ${
                active
                  ? 'bg-[#111827] border-violet-500/60'
                  : 'bg-[#111827]/70 border-slate-800 hover:border-slate-700'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm sm:text-base font-bold text-white">{srv.name}</p>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {srv.software} {srv.mcVersion} · {srv.edition === 'crossplay' ? 'Java + Bedrock Crossplay' : 'Java Only'}
                  </p>
                </div>
                <span
                  className={`text-xs font-semibold ${
                    srv.status === 'online' ? 'text-emerald-400' : 'text-slate-400'
                  }`}
                >
                  {srv.status === 'online' ? 'Demo Running' : 'Demo Stopped'}
                </span>
              </div>
              <p className="text-xs text-violet-300/90 mt-3 font-mono">{srv.demoAddressLabel}</p>
            </button>
          );
        })}
      </div>

      {/* Active Demo Server Control Panel */}
      <div className="bg-[#111827] border border-slate-800 rounded-2xl p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <h3 className="text-lg font-bold text-white">{activeServer.name}</h3>
            <p className="text-xs text-slate-400 mt-0.5">
              {activeServer.regionLabel} · Java Port {activeServer.javaPort}
              {activeServer.bedrockPort ? ` · Bedrock UDP ${activeServer.bedrockPort}` : ''}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handlePower('start')}
              className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Play className="w-4 h-4" />
              <span>Start</span>
            </button>
            <button
              type="button"
              onClick={() => handlePower('restart')}
              className="min-h-[44px] px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCw className="w-4 h-4" />
              <span>Restart</span>
            </button>
            <button
              type="button"
              onClick={() => handlePower('stop')}
              className="min-h-[44px] px-4 rounded-xl bg-slate-800 hover:bg-red-600/80 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Square className="w-4 h-4" />
              <span>Stop</span>
            </button>
          </div>
        </div>

        {/* Demo KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-xl bg-[#090D16] border border-slate-800">
            <p className="text-xs text-slate-400">Simulated CPU</p>
            <p className="text-lg font-mono tabular-nums font-bold text-white mt-1">{activeServer.cpuPercent}%</p>
          </div>
          <div className="p-3.5 rounded-xl bg-[#090D16] border border-slate-800">
            <p className="text-xs text-slate-400">Simulated RAM</p>
            <p className="text-lg font-mono tabular-nums font-bold text-white mt-1">
              {activeServer.memoryUsedMb} / {activeServer.memoryLimitMb} MB
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-[#090D16] border border-slate-800">
            <p className="text-xs text-slate-400">Simulated Players</p>
            <p className="text-lg font-mono tabular-nums font-bold text-white mt-1">
              {activeServer.playersOnline.length} / {activeServer.playersMax}
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-[#090D16] border border-slate-800">
            <p className="text-xs text-slate-400">Simulated TPS</p>
            <p className="text-lg font-mono tabular-nums font-bold text-white mt-1">
              {activeServer.status === 'online' ? activeServer.tps.toFixed(1) : 'Stopped'}
            </p>
          </div>
        </div>

        {/* Sub-tabs */}
        <div role="tablist" aria-label="Demo server sections" className="flex flex-wrap gap-2 border-b border-slate-800 pb-3">
          {[
            { id: 'console' as const, label: 'Console', icon: Terminal },
            { id: 'players' as const, label: 'Players', icon: Users },
            { id: 'plugins' as const, label: 'Plugins', icon: Puzzle },
            { id: 'files' as const, label: 'Files', icon: FolderOpen },
            { id: 'backups' as const, label: 'Backups', icon: HardDrive },
          ].map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSubTab(t.id)}
                className={`min-h-[44px] px-3.5 rounded-xl text-xs sm:text-sm font-medium inline-flex items-center gap-2 border cursor-pointer ${
                  active
                    ? 'border-violet-500/60 bg-violet-600/20 text-violet-100'
                    : 'border-slate-800 bg-[#090D16] text-slate-300 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {subTab === 'console' && (
          <div className="space-y-3">
            <div className="bg-[#060911] border border-slate-800 rounded-xl p-4 h-56 overflow-y-auto font-mono text-xs space-y-1.5 text-slate-300">
              {activeServer.consoleLines.map((line, i) => (
                <div key={i} className={line.startsWith('>') ? 'text-blue-300' : 'text-slate-300'}>
                  {line}
                </div>
              ))}
            </div>
            <form onSubmit={handleSendCommand} className="flex gap-2">
              <input
                type="text"
                aria-label="Demo console command"
                placeholder="Try a demo command (e.g. say Hello or list)"
                value={cmdInput}
                onChange={(e) => setCmdInput(e.target.value)}
                className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-[#090D16] border border-slate-700 text-sm text-slate-100 font-mono"
              />
              <button
                type="submit"
                className="min-h-[44px] px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Send className="w-4 h-4" />
                <span>Run</span>
              </button>
            </form>
          </div>
        )}

        {subTab === 'players' && (
          <div className="space-y-3">
            <p className="text-xs text-slate-400">
              Demo player roster illustrating Java players and Floodgate Bedrock players (dot prefix).
            </p>
            {activeServer.playersOnline.length === 0 ? (
              <p className="text-sm text-slate-400 p-4 rounded-xl bg-[#090D16] border border-slate-800">
                No simulated players online while server is stopped.
              </p>
            ) : (
              <div className="divide-y divide-slate-800 rounded-xl border border-slate-800 bg-[#090D16]">
                {activeServer.playersOnline.map((p) => (
                  <div key={p} className="p-3.5 flex items-center justify-between text-sm">
                    <span className="font-mono text-slate-200">{p}</span>
                    <span className="text-xs text-slate-400">
                      {p.includes('.') ? 'Bedrock (Floodgate)' : 'Java Edition'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {subTab === 'plugins' && (
          <div className="space-y-3">
            <p className="text-xs text-slate-400">
              Crossplay &amp; Paper plugin stack preview (enabled on live hosts only when supported by the connected provider).
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {activeServer.plugins.map((pl) => (
                <div key={pl} className="p-3.5 rounded-xl bg-[#090D16] border border-slate-800 flex items-center justify-between">
                  <span className="text-sm font-semibold text-white">{pl}</span>
                  <span className="text-xs text-violet-300">Demo Active</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {subTab === 'files' && (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            <div className="md:col-span-5 space-y-2">
              {activeServer.files.map((f) => (
                <button
                  key={f.path}
                  type="button"
                  onClick={() => f.type === 'file' && setSelectedFilePath(f.path)}
                  className={`w-full min-h-[44px] px-3.5 rounded-xl border text-left text-xs font-mono flex items-center justify-between cursor-pointer ${
                    selectedFilePath === f.path
                      ? 'bg-blue-600/20 border-blue-500/50 text-blue-200'
                      : 'bg-[#090D16] border-slate-800 text-slate-300'
                  }`}
                >
                  <span className="truncate">{f.path}</span>
                  <span className="text-slate-500 shrink-0 ml-2">{f.type === 'directory' ? 'DIR' : `${f.sizeBytes} B`}</span>
                </button>
              ))}
            </div>
            <div className="md:col-span-7">
              <pre className="p-4 rounded-xl bg-[#060911] border border-slate-800 text-xs font-mono text-slate-300 overflow-x-auto min-h-[160px]">
                {selectedFile?.content ?? 'Select a demo file to preview.'}
              </pre>
            </div>
          </div>
        )}

        {subTab === 'backups' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-slate-400">Simulated backup snapshots (real backups execute only via supported Mode A providers).</p>
              <button
                type="button"
                onClick={handleCreateDemoBackup}
                className="min-h-[44px] px-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Create Demo Backup</span>
              </button>
            </div>
            <div className="divide-y divide-slate-800 rounded-xl border border-slate-800 bg-[#090D16]">
              {activeServer.backups.map((b) => (
                <div key={b.id} className="p-3.5 flex items-center justify-between gap-2 text-xs sm:text-sm">
                  <div>
                    <p className="font-semibold text-white">{b.name}</p>
                    <p className="text-xs text-slate-400">{b.createdAt}</p>
                  </div>
                  <span className="font-mono text-slate-300">{b.sizeMb} MB</span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="pt-3 border-t border-slate-800 flex items-start gap-2 text-xs text-slate-400">
          <ShieldAlert className="w-4 h-4 text-violet-400 shrink-0 mt-0.5" />
          <span>
            MineCloud enforces strict isolation: Mode B demo data is never saved to your real server database or
            published to the Public Player Portal.
          </span>
        </div>
      </div>
    </div>
  );
}
