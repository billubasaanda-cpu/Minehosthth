import React from 'react';
import { Server, Cpu, HardDrive, Activity, ArrowRight, ShieldAlert, CheckCircle2, Plus, RefreshCw } from 'lucide-react';
import { formatBytes, formatUptime } from '../lib/api';
import type { AppSection, MinecraftServer, OverviewResponse, ProviderHealthResponse } from '../types';
import { ExternalProviderServersPanel } from './ExternalProviderServersPanel';

interface OverviewDashboardProps {
  overview: OverviewResponse | null;
  providerHealth: ProviderHealthResponse | null;
  canOperate: boolean;
  loading: boolean;
  onRefresh: () => void;
  onSelectServer: (serverId: string) => void;
  onOpenCreateServer: () => void;
  onNavigate: (section: AppSection) => void;
}

function statusMeta(status: MinecraftServer['status']): { label: string; colorClass: string } {
  switch (status) {
    case 'online':
      return { label: 'Online', colorClass: 'text-emerald-400' };
    case 'starting':
      return { label: 'Starting', colorClass: 'text-amber-400' };
    case 'stopping':
      return { label: 'Stopping', colorClass: 'text-amber-400' };
    case 'crashed':
      return { label: 'Crashed', colorClass: 'text-red-400' };
    case 'offline':
      return { label: 'Stopped (Node Ready)', colorClass: 'text-slate-300' };
    default:
      return { label: 'Node Not Connected', colorClass: 'text-slate-400' };
  }
}

export function OverviewDashboard({
  overview,
  providerHealth,
  canOperate,
  loading,
  onRefresh,
  onSelectServer,
  onOpenCreateServer,
  onNavigate,
}: OverviewDashboardProps) {
  if (loading && !overview) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-24 rounded-2xl bg-[#111827] border border-slate-800" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-28 rounded-2xl bg-[#111827] border border-slate-800" />
          ))}
        </div>
      </div>
    );
  }

  if (!overview) {
    return (
      <div className="bg-[#111827] border border-slate-800 rounded-2xl p-6 text-center space-y-3">
        <p className="text-sm text-slate-300">Unable to load monitoring overview.</p>
        <button
          type="button"
          onClick={onRefresh}
          className="min-h-[44px] px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  const cp = overview.controlPlane;
  const connectedProviders = (providerHealth?.providers ?? []).filter((p) => p.status === 'connected');
  const externalConnected = connectedProviders.filter((p) => p.providerId !== 'minecloud_agent');
  const hasAnyConnectedHosting = connectedProviders.length > 0 || overview.onlineNodesCount > 0;
  const totalExternalServers = externalConnected.reduce((acc, p) => acc + (p.accountInfo?.serverCount ?? 0), 0);
  const exarotonCredits = externalConnected.find((p) => p.providerId === 'exaroton')?.accountInfo?.credits;

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">Control Plane Overview</h1>
          <p className="text-sm text-slate-400 mt-1">
            Real infrastructure status across your connected Minecraft hosting providers and control plane.
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className="min-h-[44px] px-4 rounded-xl border border-slate-800 hover:bg-slate-800/70 text-slate-200 text-sm font-medium inline-flex items-center justify-center gap-2 self-start sm:self-auto cursor-pointer whitespace-nowrap"
        >
          <RefreshCw className="w-4 h-4" />
          <span>Refresh Telemetry</span>
        </button>
      </div>

      {/* Mode A Hosting Provider Connection Banner */}
      {hasAnyConnectedHosting ? (
        <section className="bg-emerald-500/10 border border-emerald-500/30 rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center shrink-0 mt-0.5">
              <CheckCircle2 className="w-5 h-5 text-emerald-400" />
            </div>
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-emerald-100">
                Mode A — Connected Hosting Active ({connectedProviders.map((p) => p.displayName).join(', ')})
              </h2>
              <p className="text-sm text-emerald-200/85 leading-relaxed max-w-2xl">
                {connectedProviders.map((p) => p.message).join(' · ')} — Start, stop, copy your live IP, or open the
                console directly below. You do not need to set up any Linux node agent.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('admin')}
            className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer whitespace-nowrap"
          >
            <span>Provider Health</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </section>
      ) : (
        <section className="bg-[#111827] border border-slate-800 rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-violet-500/15 border border-violet-500/25 flex items-center justify-center shrink-0 mt-0.5">
              <ShieldAlert className="w-5 h-5 text-violet-400" />
            </div>
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-white">Mode A — No Hosting Provider Connected Yet</h2>
              <p className="text-sm text-slate-400 leading-relaxed max-w-2xl">
                Connect any compatible hosting provider (<strong className="text-slate-200">Pterodactyl Client API</strong>,{' '}
                <strong className="text-slate-200">exaroton API</strong>, or a generic Linux host running{' '}
                <code className="font-mono text-xs text-blue-300">node-agent/</code>) via backend secrets. Or switch to{' '}
                <strong className="text-violet-300">Mode B — Demo</strong> in the sidebar to explore simulated data without
                mixing it with live hosting.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('admin')}
            className="min-h-[44px] px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer whitespace-nowrap"
          >
            <span>Configure Providers</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </section>
      )}

      {/* Live Connected Cloud Hosting Servers directly on Overview */}
      <ExternalProviderServersPanel canOperate={canOperate} />

      {/* Primary KPI Grid (Real Data Only) */}
      <section aria-label="Fleet telemetry" className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
        <div className="bg-[#111827] border border-slate-800 rounded-2xl p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-400">Connected Providers</p>
          <p className="text-2xl sm:text-3xl font-bold text-white font-mono tabular-nums mt-2">
            {connectedProviders.length}
          </p>
          <p className="text-xs text-slate-400 mt-1.5">
            {connectedProviders.length > 0 ? connectedProviders[0].displayName : 'No provider connected yet'}
          </p>
        </div>

        <div className="bg-[#111827] border border-slate-800 rounded-2xl p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-400">Live Cloud Servers</p>
          <p className="text-2xl sm:text-3xl font-bold text-white font-mono tabular-nums mt-2">
            {totalExternalServers + overview.onlineServersCount}
          </p>
          <p className="text-xs text-slate-400 mt-1.5">
            {totalExternalServers > 0
              ? `${totalExternalServers} synced via provider API`
              : `${overview.onlineServersCount} / ${overview.serversCount} local workspaces`}
          </p>
        </div>

        <div className="bg-[#111827] border border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col justify-between">
          <p className="text-xs font-medium text-slate-400">
            {typeof exarotonCredits === 'number' ? 'exaroton Credits' : 'Live Online Players'}
          </p>
          <p
            className={`font-bold font-mono tabular-nums mt-2 whitespace-nowrap ${
              typeof exarotonCredits === 'number' || overview.totalOnlinePlayers !== null
                ? 'text-2xl sm:text-3xl text-white'
                : 'text-base sm:text-xl text-slate-300 leading-8 sm:leading-9'
            }`}
          >
            {typeof exarotonCredits === 'number'
              ? exarotonCredits.toFixed(2)
              : overview.totalOnlinePlayers !== null
              ? overview.totalOnlinePlayers
              : 'Not connected'}
          </p>
          <p className="text-xs text-slate-400 mt-1.5">
            {typeof exarotonCredits === 'number'
              ? 'Available on linked account'
              : overview.totalOnlinePlayers !== null
              ? 'Verified by active nodes'
              : 'Connect a provider to view'}
          </p>
        </div>

        <div className="bg-[#111827] border border-slate-800 rounded-2xl p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-400">Control Plane Host</p>
          <p className="text-2xl sm:text-3xl font-bold text-white font-mono tabular-nums mt-2">
            {cp.usedRamMb} MB
          </p>
          <p className="text-xs text-slate-400 mt-1.5 font-mono tabular-nums">
            of {cp.totalRamMb} MB · Up {formatUptime(cp.uptimeSeconds)}
          </p>
        </div>
      </section>

      {/* Two-Column Split: Self-Hosted Node Workspaces + Control Plane Real Host Metrics */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Local Self-Hosted Workspaces List */}
        <section className="lg:col-span-8 bg-[#111827] border border-slate-800 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-white">Self-Hosted Linux Node Workspaces (Optional)</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                {externalConnected.length > 0
                  ? 'Optional local workspaces for self-hosted Linux nodes — your live exaroton server is managed above.'
                  : 'Tap any server to open console, plugins, files, and backups.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('servers')}
              className="text-xs font-medium text-blue-400 hover:text-blue-300 whitespace-nowrap cursor-pointer"
            >
              View all
            </button>
          </div>

          {overview.servers.length === 0 ? (
            <div className="p-8 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-slate-800/80 mx-auto flex items-center justify-center">
                <Server className="w-6 h-6 text-slate-400" />
              </div>
              <div className="space-y-1">
                <p className="text-base font-semibold text-white">No Minecraft servers configured yet</p>
                <p className="text-sm text-slate-400 max-w-md mx-auto">
                  Create your first Paper Java + Bedrock Crossplay server with GeyserMC, Floodgate, and ViaVersion
                  pre-configured.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenCreateServer}
                className="min-h-[44px] px-5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Create First Server</span>
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-800/80">
              {overview.servers.map((srv) => {
                const st = statusMeta(srv.status);
                return (
                  <button
                    key={srv.id}
                    type="button"
                    onClick={() => onSelectServer(srv.id)}
                    className="w-full text-left px-5 py-4 hover:bg-slate-800/40 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <span className="text-sm sm:text-base font-semibold text-white truncate">{srv.name}</span>
                        <span className={`text-xs font-medium ${st.colorClass}`}>{st.label}</span>
                      </div>
                      <p className="text-xs text-slate-400">
                        {srv.software === 'bedrock_dedicated' ? 'Bedrock Dedicated' : `${srv.software.toUpperCase()} ${srv.mcVersion}`}
                        {' · '}
                        {srv.edition === 'crossplay'
                          ? 'Java + Bedrock Crossplay'
                          : srv.edition === 'java'
                          ? 'Java Edition'
                          : 'Bedrock Edition'}
                        {' · '}
                        <span className="font-mono tabular-nums">{srv.settings.memoryMb} MB RAM</span>
                        {' · '}
                        <span className="font-mono tabular-nums">{formatBytes(srv.workspaceDiskBytes)} config</span>
                      </p>
                    </div>
                    <div className="flex items-center gap-4 text-xs text-slate-400 shrink-0 font-mono tabular-nums">
                      <span>TPS: {srv.telemetry.tps !== null ? srv.telemetry.tps.toFixed(1) : 'N/A'}</span>
                      <span>
                        Players:{' '}
                        {srv.telemetry.onlinePlayers !== null
                          ? `${srv.telemetry.onlinePlayers}/${srv.settings.maxPlayers}`
                          : 'N/A'}
                      </span>
                      <ArrowRight className="w-4 h-4 text-slate-500" />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Control Plane Real OS Specs */}
        <section className="lg:col-span-4 bg-[#111827] border border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-white">Control Plane Runtime</h2>
            <Activity className="w-4 h-4 text-blue-400" />
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            Live OS readings from the web API container (not a Minecraft game node).
          </p>

          <dl className="divide-y divide-slate-800/80 text-sm">
            <div className="py-2.5 flex items-center justify-between gap-2">
              <dt className="text-slate-400 flex items-center gap-2">
                <Cpu className="w-4 h-4 text-slate-500" />
                <span>CPU Cores / Load</span>
              </dt>
              <dd className="font-mono tabular-nums text-slate-200">
                {cp.cpuCores} cores · {cp.loadAvg1m}
              </dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-2">
              <dt className="text-slate-400 flex items-center gap-2">
                <HardDrive className="w-4 h-4 text-slate-500" />
                <span>Process RSS</span>
              </dt>
              <dd className="font-mono tabular-nums text-slate-200">{cp.processRssMb} MB</dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-2">
              <dt className="text-slate-400">Node.js Runtime</dt>
              <dd className="font-mono tabular-nums text-slate-200">{cp.nodeVersion}</dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-2">
              <dt className="text-slate-400">Java Runtime (Web Host)</dt>
              <dd className="font-mono text-amber-400">Not Installed</dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-2">
              <dt className="text-slate-400">India Game Node</dt>
              <dd className={`font-mono ${overview.environmentCapabilities.freeIndiaComputeProvisioned ? 'text-emerald-400' : 'text-slate-400'}`}>
                {overview.environmentCapabilities.freeIndiaComputeProvisioned ? 'Connected' : 'Not Connected'}
              </dd>
            </div>
          </dl>
        </section>
      </div>
    </div>
  );
}
