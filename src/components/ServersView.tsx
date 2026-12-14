import React, { useState } from 'react';
import { Server, Plus, ArrowRight, X, AlertCircle } from 'lucide-react';
import { apiRequest, ApiError, formatBytes } from '../lib/api';
import type { MinecraftServer, NodeInfo, ServerEdition, ServerSoftware } from '../types';
import { ExternalProviderServersPanel } from './ExternalProviderServersPanel';

interface ServersViewProps {
  servers: MinecraftServer[];
  nodes: NodeInfo[];
  supportedVersions: string[];
  canCreate: boolean;
  canOperate: boolean;
  showCreateModal: boolean;
  onCloseCreateModal: () => void;
  onOpenCreateModal: () => void;
  onSelectServer: (serverId: string) => void;
  onServerCreated: (server: MinecraftServer) => void;
}

export function ServersView({
  servers,
  nodes,
  supportedVersions,
  canCreate,
  canOperate,
  showCreateModal,
  onCloseCreateModal,
  onOpenCreateModal,
  onSelectServer,
  onServerCreated,
}: ServersViewProps) {
  const [name, setName] = useState('');
  const [edition, setEdition] = useState<ServerEdition>('crossplay');
  const [software, setSoftware] = useState<ServerSoftware>('paper');
  const [mcVersion, setMcVersion] = useState(supportedVersions[0] || '1.21.4');
  const [nodeId, setNodeId] = useState<string>('');
  const [memoryMb, setMemoryMb] = useState(4096);
  const [maxPlayers, setMaxPlayers] = useState(20);
  const [javaPort, setJavaPort] = useState(25565);
  const [bedrockPort, setBedrockPort] = useState(19132);
  const [motd, setMotd] = useState('');
  const [viaVersionEnabled, setViaVersionEnabled] = useState(true);
  const [viaBackwardsEnabled, setViaBackwardsEnabled] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const data = await apiRequest<{ server: MinecraftServer }>('/servers', {
        method: 'POST',
        body: {
          name,
          edition,
          software: edition === 'bedrock' ? 'bedrock_dedicated' : software,
          mcVersion,
          nodeId: nodeId || null,
          memoryMb,
          maxPlayers,
          javaPort,
          bedrockPort,
          motd: motd.trim() || `MineCloud — ${name}`,
          geyserEnabled: edition === 'crossplay',
          floodgateEnabled: edition === 'crossplay',
          viaVersionEnabled: edition !== 'bedrock' && viaVersionEnabled,
          viaBackwardsEnabled: edition !== 'bedrock' && viaBackwardsEnabled,
        },
      });
      setName('');
      setMotd('');
      onCloseCreateModal();
      onServerCreated(data.server);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create server.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">Minecraft Servers</h1>
          <p className="text-sm text-slate-400 mt-1">
            Java Edition, Bedrock Edition, and Paper + GeyserMC + Floodgate crossplay instances.
          </p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={onOpenCreateModal}
            className="min-h-[44px] px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 self-start sm:self-auto cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>New Server</span>
          </button>
        )}
      </div>

      {/* Connected External Cloud Hosting Providers (exaroton / Pterodactyl) */}
      <ExternalProviderServersPanel canOperate={canOperate} />

      <div className="pt-2 space-y-3">
        <div>
          <h2 className="text-base font-semibold text-slate-200">Self-Hosted Linux Node Workspaces (Optional)</h2>
          <p className="text-xs text-slate-400">
            Only needed if you run your own Linux machine with node-agent. If you use exaroton or Pterodactyl, manage
            your server in the Connected Cloud Hosting section above.
          </p>
        </div>

      {servers.length === 0 ? (
        <div className="bg-[#111827] border border-slate-800 rounded-2xl p-10 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-slate-800/80 mx-auto flex items-center justify-center">
            <Server className="w-6 h-6 text-slate-400" />
          </div>
          <div className="space-y-1">
            <h2 className="text-lg font-semibold text-white">No servers yet</h2>
            <p className="text-sm text-slate-400 max-w-md mx-auto">
              Configure a Minecraft server workspace now. You can edit server.properties, queue plugins, and create
              backups even before your dedicated node comes online.
            </p>
          </div>
          {canCreate && (
            <button
              type="button"
              onClick={onOpenCreateModal}
              className="min-h-[44px] px-5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Create Server</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {servers.map((srv) => (
            <button
              key={srv.id}
              type="button"
              onClick={() => onSelectServer(srv.id)}
              className="text-left bg-[#111827] border border-slate-800 hover:border-blue-500/40 rounded-2xl p-5 transition-colors flex flex-col justify-between gap-4 cursor-pointer"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="text-base font-semibold text-white truncate">{srv.name}</h2>
                  <span
                    className={`text-xs font-medium whitespace-nowrap ${
                      srv.status === 'online'
                        ? 'text-emerald-400'
                        : srv.status === 'crashed'
                        ? 'text-red-400'
                        : 'text-slate-400'
                    }`}
                  >
                    {srv.status === 'online'
                      ? 'Online'
                      : srv.status === 'node_disconnected'
                      ? 'Node Offline'
                      : srv.status.charAt(0).toUpperCase() + srv.status.slice(1)}
                  </span>
                </div>
                <p className="text-xs text-slate-400">
                  {srv.software === 'bedrock_dedicated' ? 'Bedrock Dedicated' : `Paper ${srv.mcVersion}`}
                  {' · '}
                  {srv.edition === 'crossplay'
                    ? 'Java + Bedrock (Geyser + Floodgate)'
                    : srv.edition === 'java'
                    ? 'Java Edition'
                    : 'Bedrock Edition'}
                </p>
              </div>

              <div className="border-t border-slate-800/80 pt-3 grid grid-cols-3 gap-2 text-xs font-mono tabular-nums">
                <div>
                  <span className="text-slate-500 block font-sans">RAM Target</span>
                  <span className="text-slate-200">{srv.settings.memoryMb} MB</span>
                </div>
                <div>
                  <span className="text-slate-500 block font-sans">Ports</span>
                  <span className="text-slate-200">
                    {srv.settings.javaPort}
                    {srv.edition === 'crossplay' ? ` / ${srv.settings.bedrockPort}` : ''}
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-slate-500 block font-sans">Workspace</span>
                  <span className="text-slate-200 inline-flex items-center gap-1">
                    {formatBytes(srv.workspaceDiskBytes)}
                    <ArrowRight className="w-3.5 h-3.5 text-blue-400" />
                  </span>
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
      </div>

      {/* Create Server Modal / Mobile Bottom Sheet */}
      {showCreateModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-server-title"
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-xl max-h-[92vh] overflow-y-auto bg-[#111827] border border-slate-800 rounded-t-3xl sm:rounded-2xl p-6 space-y-5">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 id="create-server-title" className="text-lg font-bold text-white">
                  Create Minecraft Server
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Initializes real workspace configs, EULA, and crossplay plugin manifest.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close create server dialog"
                onClick={onCloseCreateModal}
                className="min-h-[44px] min-w-[44px] rounded-xl hover:bg-slate-800 text-slate-400 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {error && (
              <div role="alert" className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-200 text-sm flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label htmlFor="srv-name" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Server Name
                </label>
                <input
                  id="srv-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={48}
                  placeholder="e.g. India Survival SMP"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#090D16] border border-slate-700 text-slate-100 text-sm focus:outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <span className="block text-xs font-medium text-slate-300 mb-1.5">Edition &amp; Crossplay Mode</span>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'crossplay', label: 'Java + Bedrock' },
                      { id: 'java', label: 'Java Only' },
                      { id: 'bedrock', label: 'Bedrock Only' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setEdition(opt.id)}
                      className={`min-h-[44px] px-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                        edition === opt.id
                          ? 'bg-blue-600/20 border-blue-500 text-blue-200'
                          : 'bg-[#090D16] border-slate-800 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label htmlFor="srv-version" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Minecraft Version
                  </label>
                  <select
                    id="srv-version"
                    value={mcVersion}
                    onChange={(e) => setMcVersion(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[#090D16] border border-slate-700 text-slate-100 text-sm focus:outline-none focus:border-blue-500"
                  >
                    {(supportedVersions.length ? supportedVersions : ['1.21.4', '1.21.1', '1.20.6', '1.20.4']).map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="srv-software" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Server Software
                  </label>
                  <select
                    id="srv-software"
                    disabled={edition === 'bedrock'}
                    value={edition === 'bedrock' ? 'bedrock_dedicated' : software}
                    onChange={(e) => setSoftware(e.target.value as ServerSoftware)}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[#090D16] border border-slate-700 text-slate-100 text-sm disabled:opacity-60 focus:outline-none focus:border-blue-500"
                  >
                    {edition === 'bedrock' ? (
                      <option value="bedrock_dedicated">Bedrock Dedicated Server</option>
                    ) : (
                      <>
                        <option value="paper">PaperMC (Recommended)</option>
                        <option value="purpur">Purpur (Paper Fork)</option>
                      </>
                    )}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label htmlFor="srv-ram" className="block text-xs font-medium text-slate-300 mb-1.5">
                    RAM (MB)
                  </label>
                  <input
                    id="srv-ram"
                    type="number"
                    min={1024}
                    max={32768}
                    step={512}
                    value={memoryMb}
                    onChange={(e) => setMemoryMb(Number(e.target.value))}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[#090D16] border border-slate-700 text-slate-100 text-sm font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="srv-players" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Max Players
                  </label>
                  <input
                    id="srv-players"
                    type="number"
                    min={1}
                    max={500}
                    value={maxPlayers}
                    onChange={(e) => setMaxPlayers(Number(e.target.value))}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[#090D16] border border-slate-700 text-slate-100 text-sm font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="srv-jport" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Java TCP Port
                  </label>
                  <input
                    id="srv-jport"
                    type="number"
                    min={1024}
                    max={65535}
                    value={javaPort}
                    onChange={(e) => setJavaPort(Number(e.target.value))}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[#090D16] border border-slate-700 text-slate-100 text-sm font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="srv-bport" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Bedrock UDP
                  </label>
                  <input
                    id="srv-bport"
                    type="number"
                    min={1024}
                    max={65535}
                    value={bedrockPort}
                    onChange={(e) => setBedrockPort(Number(e.target.value))}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[#090D16] border border-slate-700 text-slate-100 text-sm font-mono tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="srv-node" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Dedicated Hosting Node (Optional)
                </label>
                <select
                  id="srv-node"
                  value={nodeId}
                  onChange={(e) => setNodeId(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#090D16] border border-slate-700 text-slate-100 text-sm"
                >
                  <option value="">Unassigned (Attach node later)</option>
                  {nodes.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.name} — {n.region} ({n.status})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="srv-motd" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Server MOTD
                </label>
                <input
                  id="srv-motd"
                  type="text"
                  maxLength={120}
                  placeholder="Welcome to our Java + Bedrock SMP"
                  value={motd}
                  onChange={(e) => setMotd(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#090D16] border border-slate-700 text-slate-100 text-sm"
                />
              </div>

              {edition !== 'bedrock' && (
                <div className="p-3.5 rounded-xl bg-[#090D16] border border-slate-800 space-y-2.5 text-xs text-slate-300">
                  <p className="font-semibold text-slate-200">Protocol &amp; Crossplay Stack</p>
                  {edition === 'crossplay' && (
                    <p className="text-slate-400">
                      GeyserMC + Floodgate will be queued automatically and configured for UDP port {bedrockPort}.
                    </p>
                  )}
                  <label className="flex items-center gap-2.5 min-h-[32px] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={viaVersionEnabled}
                      onChange={(e) => setViaVersionEnabled(e.target.checked)}
                      className="w-4 h-4 rounded accent-blue-600"
                    />
                    <span>Queue ViaVersion (allow newer clients)</span>
                  </label>
                  <label className="flex items-center gap-2.5 min-h-[32px] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={viaBackwardsEnabled}
                      onChange={(e) => setViaBackwardsEnabled(e.target.checked)}
                      className="w-4 h-4 rounded accent-blue-600"
                    />
                    <span>Queue ViaBackwards (allow older clients)</span>
                  </label>
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={onCloseCreateModal}
                  className="min-h-[44px] px-4 rounded-xl border border-slate-700 hover:bg-slate-800 text-slate-300 text-sm font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[44px] px-5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
                >
                  {submitting ? 'Creating Workspace...' : 'Create Server'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
