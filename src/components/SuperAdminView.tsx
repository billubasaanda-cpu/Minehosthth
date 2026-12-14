import React, { useCallback, useEffect, useState } from 'react';
import {
  Server,
  Shield,
  Users,
  FileClock,
  Copy,
  Check,
  KeyRound,
  Trash2,
  AlertCircle,
  Globe,
  RefreshCw,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  ExternalLink,
} from 'lucide-react';
import { apiRequest, ApiError } from '../lib/api';
import type {
  AuditLog,
  NodeInfo,
  ProviderHealthResponse,
  User,
  UserRole,
} from '../types';

type AdminTab = 'providers' | 'nodes' | 'users' | 'audit';

interface SuperAdminViewProps {
  currentUser: User;
  onNodesChanged: () => void;
}

export function SuperAdminView({ currentUser, onNodesChanged }: SuperAdminViewProps) {
  const isOwner = currentUser.role === 'SUPER_ADMIN';
  const [tab, setTab] = useState<AdminTab>('providers');
  const [nodes, setNodes] = useState<NodeInfo[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [providerHealth, setProviderHealth] = useState<ProviderHealthResponse | null>(null);
  const [loadingProviders, setLoadingProviders] = useState(false);
  const [banner, setBanner] = useState<{ type: 'info' | 'error'; message: string } | null>(null);

  // Register Generic Linux Node form (100% hosting-provider-independent)
  const [nodeName, setNodeName] = useState('');
  const [nodeRegion, setNodeRegion] = useState('India (Mumbai / Delhi NCR)');
  const [nodeProvider, setNodeProvider] = useState('Self-Hosted / Generic Linux Host');
  const [nodeHost, setNodeHost] = useState('');
  const [pairingOutput, setPairingOutput] = useState<{ nodeId: string; secret: string; command: string } | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);

  // Create User form
  const [newUsername, setNewUsername] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<Exclude<UserRole, 'SUPER_ADMIN'>>('OPERATOR');

  const loadData = useCallback(async () => {
    setLoadingProviders(true);
    try {
      const [nodesRes, logsRes, healthRes] = await Promise.all([
        apiRequest<{ nodes: NodeInfo[] }>('/admin/nodes'),
        apiRequest<{ logs: AuditLog[] }>('/admin/audit-logs?limit=120'),
        apiRequest<ProviderHealthResponse>('/providers/health'),
      ]);
      setNodes(nodesRes.nodes);
      setLogs(logsRes.logs);
      setProviderHealth(healthRes);
      if (isOwner) {
        const usersRes = await apiRequest<{ users: User[] }>('/admin/users');
        setUsers(usersRes.users);
      }
    } catch (err) {
      setBanner({ type: 'error', message: err instanceof ApiError ? err.message : 'Unable to load admin data.' });
    } finally {
      setLoadingProviders(false);
    }
  }, [isOwner]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleRegisterNode = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    try {
      const res = await apiRequest<{ node: NodeInfo; pairingSecret: string; installCommand: string }>('/admin/nodes', {
        method: 'POST',
        body: {
          name: nodeName,
          region: nodeRegion,
          provider: nodeProvider,
          publicHost: nodeHost.trim() || null,
        },
      });
      setNodes((prev) => [res.node, ...prev]);
      setPairingOutput({ nodeId: res.node.id, secret: res.pairingSecret, command: res.installCommand });
      setNodeName('');
      setNodeHost('');
      onNodesChanged();
      loadData();
    } catch (err) {
      setBanner({ type: 'error', message: err instanceof ApiError ? err.message : 'Failed to register node.' });
    }
  };

  const handleRotateSecret = async (nodeId: string) => {
    setBanner(null);
    try {
      const res = await apiRequest<{ pairingSecret: string; installCommand: string }>(`/admin/nodes/${nodeId}/rotate-secret`, {
        method: 'POST',
      });
      setPairingOutput({ nodeId, secret: res.pairingSecret, command: res.installCommand });
      setBanner({ type: 'info', message: `Rotated HMAC secret for ${nodeId}. Copy the updated 1-line command below.` });
      loadData();
    } catch (err) {
      setBanner({ type: 'error', message: err instanceof ApiError ? err.message : 'Unable to rotate secret.' });
    }
  };

  const handleDeleteNode = async (nodeId: string) => {
    try {
      await apiRequest(`/admin/nodes/${nodeId}`, { method: 'DELETE' });
      setNodes((prev) => prev.filter((n) => n.id !== nodeId));
      onNodesChanged();
      loadData();
    } catch (err) {
      setBanner({ type: 'error', message: err instanceof ApiError ? err.message : 'Unable to remove node.' });
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    try {
      const res = await apiRequest<{ user: User }>('/admin/users', {
        method: 'POST',
        body: { username: newUsername, email: newEmail, password: newPassword, role: newRole },
      });
      setUsers((prev) => [...prev, res.user]);
      setNewUsername('');
      setNewEmail('');
      setNewPassword('');
      setBanner({ type: 'info', message: `Created ${res.user.role} account for ${res.user.username}.` });
      loadData();
    } catch (err) {
      setBanner({ type: 'error', message: err instanceof ApiError ? err.message : 'Failed to create user.' });
    }
  };

  const handleDeleteUser = async (userId: string) => {
    try {
      await apiRequest(`/admin/users/${userId}`, { method: 'DELETE' });
      setUsers((prev) => prev.filter((u) => u.id !== userId));
      loadData();
    } catch (err) {
      setBanner({ type: 'error', message: err instanceof ApiError ? err.message : 'Failed to delete user.' });
    }
  };

  const copyCommand = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(true);
      setTimeout(() => setCopiedKey(false), 2000);
    } catch {
      // clipboard blocked
    }
  };

  if (currentUser.role !== 'SUPER_ADMIN' && currentUser.role !== 'ADMIN') {
    return (
      <div className="bg-[#111827] border border-slate-800 rounded-2xl p-8 text-center space-y-2">
        <Shield className="w-8 h-8 text-slate-500 mx-auto" />
        <h1 className="text-lg font-semibold text-white">Super Admin Access Required</h1>
        <p className="text-sm text-slate-400">Only the verified owner or delegated admins can manage hosting infrastructure.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">Super Admin &amp; Providers</h1>
          <p className="text-sm text-slate-400 mt-1">
            Provider-independent hosting integrations, integration health, generic Linux node pairing, RBAC, and audit logs.
          </p>
        </div>
        <button
          type="button"
          onClick={loadData}
          className="min-h-[44px] px-4 rounded-xl border border-slate-800 bg-[#111827] hover:bg-slate-800/70 text-xs sm:text-sm font-medium text-slate-200 inline-flex items-center gap-2 self-start sm:self-auto cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${loadingProviders ? 'animate-spin' : ''}`} />
          <span>Refresh Health</span>
        </button>
      </div>

      {banner && (
        <div
          role="status"
          className={`p-3.5 rounded-xl border text-sm flex items-start gap-2.5 ${
            banner.type === 'error'
              ? 'bg-red-500/10 border-red-500/30 text-red-200'
              : 'bg-blue-500/10 border-blue-500/30 text-blue-100'
          }`}
        >
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{banner.message}</span>
        </div>
      )}

      {/* Tabs — 2x2 grid on mobile so nothing is hidden off-screen */}
      <div
        role="tablist"
        aria-label="Super Admin sections"
        className="grid grid-cols-2 sm:flex sm:items-center gap-2 pb-2 border-b border-slate-800"
      >
        {[
          { id: 'providers' as const, label: 'Providers & Health', icon: Globe },
          { id: 'nodes' as const, label: 'Nodes', icon: Server },
          ...(isOwner ? [{ id: 'users' as const, label: 'Users & Admins', icon: Users }] : []),
          { id: 'audit' as const, label: 'Audit Logs', icon: FileClock },
        ].map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(t.id)}
              className={`min-h-[44px] px-3 sm:px-4 rounded-xl text-xs sm:text-sm font-medium inline-flex items-center justify-center sm:justify-start gap-2 whitespace-nowrap cursor-pointer border transition-colors ${
                active
                  ? 'border-blue-500/60 text-blue-200 bg-blue-600/20'
                  : 'border-slate-800 bg-[#111827] text-slate-300 hover:text-white hover:border-slate-700'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB: PROVIDERS & INTEGRATION HEALTH */}
      {tab === 'providers' && (
        <div className="space-y-6">
          {providerHealth?.hasConnectedProvider && (
            <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-sm text-emerald-100 flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="font-semibold">
                  Hosting Provider Connected ({providerHealth.providers.filter((p) => p.status === 'connected').map((p) => p.displayName).join(', ')})
                </p>
                <p className="text-xs text-emerald-200/85">
                  Everything is healthy — you only need 1 connected provider. Other adapters below are optional and do
                  not need to be configured. Go to <strong>Overview</strong> or <strong>Servers</strong> to start and
                  control your server.
                </p>
              </div>
            </div>
          )}

          {/* Live Adapter Health Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {(providerHealth?.providers ?? []).map((p) => {
              const isConnected = p.status === 'connected';
              const isError = p.status === 'error';
              const isOptionalUnused = !isConnected && !isError && Boolean(providerHealth?.hasConnectedProvider);
              return (
                <div
                  key={p.providerId}
                  className={`bg-[#111827] border rounded-2xl p-5 flex flex-col justify-between space-y-4 ${
                    isConnected ? 'border-emerald-500/40' : 'border-slate-800'
                  }`}
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="text-sm sm:text-base font-semibold text-white">{p.displayName}</h2>
                      <span
                        className={`text-xs font-semibold shrink-0 inline-flex items-center gap-1 ${
                          isConnected ? 'text-emerald-400' : isError ? 'text-red-400' : 'text-slate-400'
                        }`}
                      >
                        {isConnected ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : isError ? (
                          <XCircle className="w-3.5 h-3.5" />
                        ) : null}
                        {isConnected
                          ? 'Connected'
                          : isError
                          ? 'Error'
                          : isOptionalUnused
                          ? 'Optional (Not Needed)'
                          : 'Not Connected'}
                      </span>
                    </div>

                    <p className="text-xs text-slate-300 leading-relaxed">{p.message}</p>

                    {p.requiredEnvVars.length > 0 && (
                      <div className="p-3 rounded-xl bg-[#090D16] border border-slate-800 space-y-1">
                        <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wide">
                          Backend Environment Secrets (Server-Side Only)
                        </p>
                        <p className="text-xs font-mono text-blue-300 break-all">{p.requiredEnvVars.join(' · ')}</p>
                      </div>
                    )}

                    {p.billingWarning && (
                      <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                        <span>
                          <strong>Credit Note (Not an Error):</strong> {p.billingWarning}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Supported vs Not Supported Capability Matrix */}
                  <div className="pt-3 border-t border-slate-800/80 space-y-1.5 text-xs">
                    <p className="font-semibold text-slate-300">Adapter Capabilities</p>
                    <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-slate-400">
                      <span>Power (Start/Stop): {p.capabilities.startServer ? 'Yes' : 'Not supported'}</span>
                      <span>Create Server: {p.capabilities.createServer ? 'Yes' : 'Not supported'}</span>
                      <span>Player Count: {p.capabilities.getPlayerCount ? 'Yes' : 'Not supported'}</span>
                      <span>Console Logs: {p.capabilities.getConsoleOutput ? 'Yes' : 'Not supported'}</span>
                      <span>Files API: {p.capabilities.manageFiles ? 'Yes' : 'Not supported'}</span>
                      <span>Backups API: {p.capabilities.manageBackups ? 'Yes' : 'Not supported'}</span>
                      <span>Paper + Plugins: {p.capabilities.pluginsSupport ? 'Yes' : 'No'}</span>
                      <span>Geyser + Floodgate: {p.capabilities.geyserBedrockSupport ? 'Yes' : 'No'}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Verified Provider Discovery Table */}
          <div className="bg-[#111827] border border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-white">
                Verified Provider Discovery (Hosting-Provider-Independent)
              </h2>
              <p className="text-xs sm:text-sm text-slate-400 mt-1 leading-relaxed">
                Evaluated from official documentation for Paper + plugins, Java/Bedrock crossplay (GeyserMC, Floodgate,
                ViaVersion), India region availability, free-tier limits, and real API access. MineCloud never enables
                paid subscriptions automatically and never uses undocumented scraping.
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="py-2.5 pr-4 font-medium">Provider</th>
                    <th className="py-2.5 pr-4 font-medium">API Support</th>
                    <th className="py-2.5 pr-4 font-medium">India Region</th>
                    <th className="py-2.5 pr-4 font-medium">Free Tier &amp; Limits</th>
                    <th className="py-2.5 font-medium">Evaluation &amp; Persistence</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 text-slate-300">
                  {(providerHealth?.discoveryCatalog ?? []).map((item) => (
                    <tr key={item.id} className="align-top">
                      <td className="py-3.5 pr-4 font-semibold text-white min-w-[180px]">
                        <div>{item.name}</div>
                        {item.apiDocsUrl && (
                          <a
                            href={item.apiDocsUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-normal text-blue-400 hover:underline mt-1"
                          >
                            <span>Official API Docs</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </td>
                      <td className="py-3.5 pr-4 whitespace-nowrap">
                        {item.apiAvailable === 'documented_rest' ? (
                          <span className="text-emerald-400 font-medium">Documented REST API</span>
                        ) : item.apiAvailable === 'agent_websocket' ? (
                          <span className="text-blue-400 font-medium">Generic Node Agent</span>
                        ) : (
                          <span className="text-amber-300 font-medium">No Public API</span>
                        )}
                      </td>
                      <td className="py-3.5 pr-4 min-w-[140px]">{item.indiaRegion}</td>
                      <td className="py-3.5 pr-4 min-w-[220px] text-xs leading-relaxed">
                        <p className="text-slate-200">{item.freeTierSummary}</p>
                        <p className="text-slate-400 mt-1">{item.freeTierLimits}</p>
                      </td>
                      <td className="py-3.5 min-w-[220px] text-xs leading-relaxed">
                        <p className="text-slate-300">{item.persistence}</p>
                        <p className="text-slate-400 mt-1">{item.trustNotes}</p>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="pt-4 border-t border-slate-800 text-xs text-slate-300 space-y-1.5 leading-relaxed">
              <p className="font-semibold text-white">How to Connect a Real Provider Securely (Zero Secrets in Frontend):</p>
              <p>
                1. Add your chosen provider's API key in your backend environment secrets (AI Studio Secrets panel or
                your backend server <code className="font-mono text-blue-300">.env</code>): e.g.{' '}
                <code className="font-mono text-blue-300">PTERODACTYL_PANEL_URL</code> +{' '}
                <code className="font-mono text-blue-300">PTERODACTYL_CLIENT_API_KEY</code>, or{' '}
                <code className="font-mono text-blue-300">EXAROTON_API_TOKEN</code>.
              </p>
              <p>
                2. Restart the backend and click <strong className="text-white">Refresh Health</strong> above. MineCloud
                switches automatically to <strong className="text-emerald-300">Mode A — Connected Hosting</strong> and
                explicitly labels any missing provider endpoint as{' '}
                <code className="font-mono text-amber-300">Not supported by this provider</code>.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* TAB: GENERIC NODES */}
      {tab === 'nodes' && (
        <div className="space-y-5">
          {isOwner && (
            <form onSubmit={handleRegisterNode} className="bg-[#111827] border border-slate-800 rounded-2xl p-5 space-y-4">
              <div>
                <h2 className="text-base font-semibold text-white">Register Provider-Independent Linux Node</h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Generates a one-time HMAC-SHA256 secret to pair any Ubuntu/Debian machine or Linux host running{' '}
                  <code className="font-mono text-blue-300">node-agent/agent.mjs</code>.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label htmlFor="node-name" className="block text-xs text-slate-400 mb-1">
                    Node Name
                  </label>
                  <input
                    id="node-name"
                    type="text"
                    required
                    placeholder="India Linux Node 01"
                    value={nodeName}
                    onChange={(e) => setNodeName(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[#090D16] border border-slate-700 text-sm text-slate-100"
                  />
                </div>
                <div>
                  <label htmlFor="node-region" className="block text-xs text-slate-400 mb-1">
                    Region
                  </label>
                  <input
                    id="node-region"
                    type="text"
                    required
                    value={nodeRegion}
                    onChange={(e) => setNodeRegion(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[#090D16] border border-slate-700 text-sm text-slate-100"
                  />
                </div>
                <div>
                  <label htmlFor="node-provider" className="block text-xs text-slate-400 mb-1">
                    Host Environment
                  </label>
                  <input
                    id="node-provider"
                    type="text"
                    required
                    value={nodeProvider}
                    onChange={(e) => setNodeProvider(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[#090D16] border border-slate-700 text-sm text-slate-100"
                  />
                </div>
                <div>
                  <label htmlFor="node-host" className="block text-xs text-slate-400 mb-1">
                    Public IP / Hostname (Optional)
                  </label>
                  <input
                    id="node-host"
                    type="text"
                    placeholder="Real host IP or tunnel domain"
                    value={nodeHost}
                    onChange={(e) => setNodeHost(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[#090D16] border border-slate-700 text-sm text-slate-100 font-mono"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="min-h-[44px] px-5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold cursor-pointer"
              >
                Generate Node Pairing Secret
              </button>
            </form>
          )}

          {pairingOutput && (
            <div className="bg-[#0D1628] border border-blue-500/40 rounded-2xl p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-blue-200">
                  1-Line Linux Node Auto-Setup for <span className="font-mono">{pairingOutput.nodeId}</span>
                </h3>
                <button
                  type="button"
                  onClick={() => copyCommand(pairingOutput.command)}
                  className="min-h-[44px] px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedKey ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedKey ? 'Copied!' : 'Copy 1-Line Command'}</span>
                </button>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                Save this command now — the secret is shown only once. Run on any Ubuntu/Debian host to install Java 21,
                Node.js, open ports 25565 (Java) &amp; 19132 (Bedrock), and start the background node service.
              </p>
              <pre className="p-3.5 rounded-xl bg-[#060911] border border-slate-800 text-xs font-mono text-emerald-300 overflow-x-auto whitespace-pre-wrap break-all">
                {pairingOutput.command}
              </pre>
            </div>
          )}

          <div className="bg-[#111827] border border-slate-800 rounded-2xl divide-y divide-slate-800">
            {nodes.length === 0 ? (
              <p className="p-8 text-sm text-slate-400 text-center">
                No generic Linux nodes registered yet. You can connect a Pterodactyl/exaroton provider in the Providers
                tab or register a self-hosted Linux node above.
              </p>
            ) : (
              nodes.map((n) => (
                <div key={n.id} className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="text-sm font-semibold text-white">{n.name}</span>
                      <span className={`text-xs font-semibold ${n.status === 'online' ? 'text-emerald-400' : 'text-slate-400'}`}>
                        {n.status === 'online' ? 'Connected' : 'Offline'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400">
                      {n.provider} · {n.region} · <span className="font-mono">{n.id}</span>
                      {n.publicHost ? ` · Host: ${n.publicHost}` : ''}
                    </p>
                    <p className="text-xs text-slate-500 font-mono tabular-nums">
                      {n.status === 'online'
                        ? `CPU ${n.usedCpuPercent ?? 'N/A'}% · RAM ${n.usedRamMb ?? 'N/A'}/${n.totalRamMb ?? 'N/A'} MB · ${n.javaVersion || 'Java N/A'}`
                        : 'Telemetry unavailable until Node Agent connects'}
                    </p>
                  </div>

                  {isOwner && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleRotateSecret(n.id)}
                        className="min-h-[44px] px-3 rounded-xl border border-slate-700 hover:bg-slate-800 text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        <span>Rotate Secret</span>
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete node ${n.name}`}
                        onClick={() => handleDeleteNode(n.id)}
                        className="min-h-[44px] px-3 rounded-xl border border-slate-800 hover:text-red-300 text-slate-400 text-xs inline-flex items-center cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB: USERS & RBAC */}
      {tab === 'users' && isOwner && (
        <div className="space-y-5">
          <form onSubmit={handleCreateUser} className="bg-[#111827] border border-slate-800 rounded-2xl p-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-white">Add Team Operator or Admin</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Only the verified Super Admin owner can manage team access. Delegated accounts cannot delete the owner.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <input
                type="text"
                required
                aria-label="New user username"
                placeholder="Username"
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value)}
                className="min-h-[44px] px-3 rounded-xl bg-[#090D16] border border-slate-700 text-sm text-slate-100"
              />
              <input
                type="email"
                required
                aria-label="New user email"
                placeholder="Email address"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                className="min-h-[44px] px-3 rounded-xl bg-[#090D16] border border-slate-700 text-sm text-slate-100"
              />
              <input
                type="password"
                required
                minLength={10}
                aria-label="New user password"
                placeholder="Password (10+ chars)"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="min-h-[44px] px-3 rounded-xl bg-[#090D16] border border-slate-700 text-sm text-slate-100"
              />
              <select
                aria-label="New user role"
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as Exclude<UserRole, 'SUPER_ADMIN'>)}
                className="min-h-[44px] px-3 rounded-xl bg-[#090D16] border border-slate-700 text-sm text-slate-100"
              >
                <option value="ADMIN">Admin (Servers &amp; Settings)</option>
                <option value="OPERATOR">Operator (Console, Files, Plugins)</option>
                <option value="VIEWER">Viewer (Read-Only)</option>
              </select>
            </div>
            <button
              type="submit"
              className="min-h-[44px] px-5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold cursor-pointer"
            >
              Create Team Account
            </button>
          </form>

          <div className="bg-[#111827] border border-slate-800 rounded-2xl divide-y divide-slate-800">
            {users.map((u) => (
              <div key={u.id} className="p-4 flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-white">{u.username}</p>
                  <p className="text-xs text-slate-400">
                    {u.role.replace('_', ' ')} · {u.email}
                  </p>
                </div>
                {u.role !== 'SUPER_ADMIN' && (
                  <button
                    type="button"
                    onClick={() => handleDeleteUser(u.id)}
                    className="min-h-[44px] px-3 rounded-xl border border-slate-800 hover:text-red-300 text-xs text-slate-400 cursor-pointer"
                  >
                    Revoke
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB: AUDIT LOGS */}
      {tab === 'audit' && (
        <div className="bg-[#111827] border border-slate-800 rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-3 px-4 font-medium">Time</th>
                  <th className="py-3 px-4 font-medium">Actor</th>
                  <th className="py-3 px-4 font-medium">Action</th>
                  <th className="py-3 px-4 font-medium">Target</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 text-slate-300">
                {logs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-800/30">
                    <td className="py-2.5 px-4 font-mono tabular-nums whitespace-nowrap text-slate-400">
                      {new Date(log.createdAt).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <span className="text-white font-medium">{log.actorName}</span>{' '}
                      <span className="text-slate-500">({log.actorRole})</span>
                    </td>
                    <td className="py-2.5 px-4 font-mono text-blue-300 whitespace-nowrap">{log.action}</td>
                    <td className="py-2.5 px-4 font-mono text-slate-400 whitespace-nowrap">{log.target}</td>
                    <td
                      className={`py-2.5 px-4 font-semibold whitespace-nowrap ${
                        log.status === 'success'
                          ? 'text-emerald-400'
                          : log.status === 'denied'
                          ? 'text-amber-400'
                          : 'text-red-400'
                      }`}
                    >
                      {log.status}
                    </td>
                    <td className="py-2.5 px-4 text-slate-400 max-w-md">{log.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
