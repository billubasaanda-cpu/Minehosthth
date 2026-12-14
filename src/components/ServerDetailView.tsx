import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Play,
  Square,
  RotateCw,
  Terminal,
  FolderOpen,
  FileText,
  Upload,
  FolderPlus,
  Trash2,
  Save,
  Users,
  Settings,
  Archive,
  Download,
  RotateCcw,
  Puzzle,
  Activity,
  AlertCircle,
  CheckCircle2,
  Clock,
  Send,
} from 'lucide-react';
import { apiRequest, ApiError, downloadAuthenticatedFile, formatBytes, formatUptime, getAuthToken } from '../lib/api';
import type {
  ConsoleLine,
  MinecraftServer,
  NodeInfo,
  PlayerPermission,
  ServerBackup,
  ServerPlugin,
  ServerSettings,
  WorkspaceFile,
} from '../types';

type DetailTab = 'monitoring' | 'console' | 'plugins' | 'files' | 'players' | 'settings' | 'backups';

interface ServerDetailViewProps {
  serverId: string;
  nodes: NodeInfo[];
  canAdmin: boolean;
  canOperate: boolean;
  onBack: () => void;
  onOpenMarketplace: (serverId: string) => void;
  onServerDeleted: () => void;
  onServerUpdated: () => void;
}

interface ServerDetailPayload {
  server: MinecraftServer;
  plugins: ServerPlugin[];
  players: PlayerPermission[];
  backups: ServerBackup[];
  consoleHistory: ConsoleLine[];
  supportedVersions: string[];
}

export function ServerDetailView({
  serverId,
  nodes,
  canAdmin,
  canOperate,
  onBack,
  onOpenMarketplace,
  onServerDeleted,
  onServerUpdated,
}: ServerDetailViewProps) {
  const [tab, setTab] = useState<DetailTab>('monitoring');
  const [data, setData] = useState<ServerDetailPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: 'info' | 'error'; message: string } | null>(null);
  const [powerBusy, setPowerBusy] = useState(false);

  // Console state
  const [consoleLines, setConsoleLines] = useState<ConsoleLine[]>([]);
  const [commandInput, setCommandInput] = useState('');
  const consoleEndRef = useRef<HTMLDivElement | null>(null);

  // Files state
  const [currentDir, setCurrentDir] = useState('');
  const [fileEntries, setFileEntries] = useState<WorkspaceFile[]>([]);
  const [editingPath, setEditingPath] = useState<string | null>(null);
  const [editingContent, setEditingContent] = useState('');
  const [fileSaving, setFileSaving] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Players form state
  const [playerName, setPlayerName] = useState('');
  const [playerPlatform, setPlayerPlatform] = useState<'java' | 'bedrock'>('java');
  const [playerListType, setPlayerListType] = useState<'operator' | 'whitelist' | 'banned'>('operator');
  const [playerOpLevel, setPlayerOpLevel] = useState(4);
  const [playerGroup, setPlayerGroup] = useState('admin');
  const [playerReason, setPlayerReason] = useState('');

  // Settings form state
  const [settingsDraft, setSettingsDraft] = useState<ServerSettings | null>(null);
  const [versionDraft, setVersionDraft] = useState('');
  const [nodeIdDraft, setNodeIdDraft] = useState('');
  const [nameDraft, setNameDraft] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);

  // Backups state
  const [backupLabel, setBackupLabel] = useState('');
  const [backupBusy, setBackupBusy] = useState(false);

  // Delete confirmation state
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);

  const loadDetail = useCallback(async () => {
    try {
      const res = await apiRequest<ServerDetailPayload>(`/servers/${serverId}`);
      setData(res);
      setConsoleLines(res.consoleHistory);
      setSettingsDraft(res.server.settings);
      setVersionDraft(res.server.mcVersion);
      setNodeIdDraft(res.server.nodeId || '');
      setNameDraft(res.server.name);
    } catch (err) {
      setBanner({ type: 'error', message: err instanceof ApiError ? err.message : 'Failed to load server details.' });
    } finally {
      setLoading(false);
    }
  }, [serverId]);

  const loadFiles = useCallback(
    async (subPath: string) => {
      try {
        const res = await apiRequest<{ path: string; entries: WorkspaceFile[] }>(
          `/servers/${serverId}/files?path=${encodeURIComponent(subPath)}`
        );
        setCurrentDir(res.path);
        setFileEntries(res.entries);
      } catch (err) {
        setBanner({ type: 'error', message: err instanceof ApiError ? err.message : 'Unable to browse files.' });
      }
    },
    [serverId]
  );

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  useEffect(() => {
    if (tab === 'files') {
      loadFiles(currentDir);
    }
  }, [tab, currentDir, loadFiles]);

  // Real WebSocket subscription for live console and node telemetry
  useEffect(() => {
    const token = getAuthToken();
    if (!token) return;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws/client?token=${encodeURIComponent(token)}&serverId=${encodeURIComponent(serverId)}`);

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
        if (msg.type === 'console:history' && Array.isArray(msg.lines)) {
          setConsoleLines(msg.lines as ConsoleLine[]);
        } else if (msg.type === 'console:line' && msg.serverId === serverId && msg.line) {
          const line = msg.line as ConsoleLine;
          setConsoleLines((prev) => [...prev.slice(-399), line]);
        } else if (msg.type === 'server:telemetry' && msg.serverId === serverId && msg.telemetry) {
          setData((prev) =>
            prev
              ? {
                  ...prev,
                  server: {
                    ...prev.server,
                    status: (msg.status as MinecraftServer['status']) || prev.server.status,
                    telemetry: msg.telemetry as MinecraftServer['telemetry'],
                  },
                }
              : prev
          );
        }
      } catch {
        // ignore malformed frames
      }
    };

    return () => {
      ws.close();
    };
  }, [serverId]);

  useEffect(() => {
    if (tab === 'console') {
      consoleEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [consoleLines.length, tab]);

  const handlePower = async (action: 'start' | 'stop' | 'restart') => {
    setBanner(null);
    setPowerBusy(true);
    try {
      await apiRequest(`/servers/${serverId}/power`, { method: 'POST', body: { action } });
      setBanner({ type: 'info', message: `Sent "${action}" command to dedicated Minecraft node.` });
      await loadDetail();
      onServerUpdated();
    } catch (err) {
      setBanner({ type: 'error', message: err instanceof ApiError ? err.message : `Failed to ${action} server.` });
    } finally {
      setPowerBusy(false);
    }
  };

  const handleSendCommand = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commandInput.trim()) return;
    setBanner(null);
    try {
      await apiRequest(`/servers/${serverId}/console`, { method: 'POST', body: { command: commandInput.trim() } });
      setCommandInput('');
    } catch (err) {
      setBanner({ type: 'error', message: err instanceof ApiError ? err.message : 'Unable to send console command.' });
    }
  };

  const handleOpenFile = async (entry: WorkspaceFile) => {
    if (entry.isDirectory) {
      setEditingPath(null);
      setCurrentDir(entry.relativePath);
      return;
    }
    setBanner(null);
    try {
      const res = await apiRequest<{ path: string; content: string }>(
        `/servers/${serverId}/files/content?path=${encodeURIComponent(entry.relativePath)}`
      );
      setEditingPath(res.path);
      setEditingContent(res.content);
    } catch (err) {
      setBanner({ type: 'error', message: err instanceof ApiError ? err.message : 'Unable to open file.' });
    }
  };

  const handleSaveFile = async () => {
    if (!editingPath) return;
    setFileSaving(true);
    setBanner(null);
    try {
      await apiRequest(`/servers/${serverId}/files/content`, {
        method: 'PUT',
        body: { path: editingPath, content: editingContent },
      });
      setBanner({ type: 'info', message: `Saved ${editingPath} to isolated server workspace.` });
      await loadFiles(currentDir);
    } catch (err) {
      setBanner({ type: 'error', message: err instanceof ApiError ? err.message : 'Failed to save file.' });
    } finally {
      setFileSaving(false);
    }
  };

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    const rel = currentDir ? `${currentDir}/${newFolderName.trim()}` : newFolderName.trim();
    try {
      await apiRequest(`/servers/${serverId}/files/mkdir`, { method: 'POST', body: { path: rel } });
      setNewFolderName('');
      await loadFiles(currentDir);
    } catch (err) {
      setBanner({ type: 'error', message: err instanceof ApiError ? err.message : 'Unable to create folder.' });
    }
  };

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBanner(null);
    const reader = new FileReader();
    reader.onload = async () => {
      const result = String(reader.result || '');
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      try {
        await apiRequest(`/servers/${serverId}/files/upload`, {
          method: 'POST',
          body: { directory: currentDir, fileName: file.name, contentBase64: base64 },
        });
        setBanner({ type: 'info', message: `Uploaded "${file.name}" safely into workspace.` });
        await loadFiles(currentDir);
      } catch (err) {
        setBanner({ type: 'error', message: err instanceof ApiError ? err.message : 'File upload rejected.' });
      } finally {
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    };
    reader.readAsDataURL(file);
  };

  const handleDeleteFile = async (relPath: string) => {
    try {
      await apiRequest(`/servers/${serverId}/files?path=${encodeURIComponent(relPath)}`, { method: 'DELETE' });
      if (editingPath === relPath) setEditingPath(null);
      await loadFiles(currentDir);
    } catch (err) {
      setBanner({ type: 'error', message: err instanceof ApiError ? err.message : 'Delete failed.' });
    }
  };

  const handleAddPlayer = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    try {
      const res = await apiRequest<{ players: PlayerPermission[] }>(`/servers/${serverId}/players`, {
        method: 'POST',
        body: {
          playerName,
          platform: playerPlatform,
          listType: playerListType,
          opLevel: playerOpLevel,
          permissionGroup: playerGroup,
          reason: playerReason || null,
        },
      });
      setData((prev) => (prev ? { ...prev, players: res.players } : prev));
      setPlayerName('');
      setPlayerReason('');
      setBanner({ type: 'info', message: 'Updated player permissions and synced JSON files (ops.json / whitelist.json / banned-players.json).' });
    } catch (err) {
      setBanner({ type: 'error', message: err instanceof ApiError ? err.message : 'Failed to update player list.' });
    }
  };

  const handleRemovePlayer = async (permissionId: string) => {
    try {
      const res = await apiRequest<{ players: PlayerPermission[] }>(`/servers/${serverId}/players/${permissionId}`, {
        method: 'DELETE',
      });
      setData((prev) => (prev ? { ...prev, players: res.players } : prev));
    } catch (err) {
      setBanner({ type: 'error', message: err instanceof ApiError ? err.message : 'Failed to remove player entry.' });
    }
  };

  const handleRemovePlugin = async (slug: string) => {
    try {
      await apiRequest(`/servers/${serverId}/plugins/${slug}`, { method: 'DELETE' });
      setData((prev) => (prev ? { ...prev, plugins: prev.plugins.filter((p) => p.pluginSlug !== slug) } : prev));
    } catch (err) {
      setBanner({ type: 'error', message: err instanceof ApiError ? err.message : 'Failed to remove plugin.' });
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settingsDraft) return;
    setSavingSettings(true);
    setBanner(null);
    try {
      const res = await apiRequest<{ server: MinecraftServer; plugins: ServerPlugin[] }>(`/servers/${serverId}/settings`, {
        method: 'PATCH',
        body: {
          name: nameDraft,
          mcVersion: versionDraft,
          nodeId: nodeIdDraft || null,
          settings: settingsDraft,
        },
      });
      setData((prev) => (prev ? { ...prev, server: { ...prev.server, ...res.server }, plugins: res.plugins } : prev));
      setBanner({ type: 'info', message: 'Server settings, server.properties, and Geyser config updated.' });
      onServerUpdated();
    } catch (err) {
      setBanner({ type: 'error', message: err instanceof ApiError ? err.message : 'Unable to save settings.' });
    } finally {
      setSavingSettings(false);
    }
  };

  const handleCreateBackup = async (e: React.FormEvent) => {
    e.preventDefault();
    setBackupBusy(true);
    setBanner(null);
    try {
      const res = await apiRequest<{ backup: ServerBackup }>(`/servers/${serverId}/backups`, {
        method: 'POST',
        body: { label: backupLabel.trim() || 'Manual Snapshot' },
      });
      setData((prev) => (prev ? { ...prev, backups: [res.backup, ...prev.backups] } : prev));
      setBackupLabel('');
      setBanner({
        type: 'info',
        message: `Created compressed backup (${res.backup.fileCount} files, ${formatBytes(res.backup.sizeBytes)}, SHA-256 verified).`,
      });
    } catch (err) {
      setBanner({ type: 'error', message: err instanceof ApiError ? err.message : 'Failed to create backup.' });
    } finally {
      setBackupBusy(false);
    }
  };

  const handleRestoreBackup = async (backup: ServerBackup) => {
    setBackupBusy(true);
    setBanner(null);
    try {
      const res = await apiRequest<{ restoredFileCount: number; backups: ServerBackup[] }>(
        `/servers/${serverId}/backups/${backup.id}/restore`,
        { method: 'POST' }
      );
      setData((prev) => (prev ? { ...prev, backups: res.backups } : prev));
      setBanner({
        type: 'info',
        message: `SHA-256 verified! Restored ${res.restoredFileCount} files from "${backup.label}" (pre-restore safety snapshot saved).`,
      });
    } catch (err) {
      setBanner({ type: 'error', message: err instanceof ApiError ? err.message : 'Restore failed.' });
    } finally {
      setBackupBusy(false);
    }
  };

  const handleDeleteBackup = async (backupId: string) => {
    try {
      await apiRequest(`/servers/${serverId}/backups/${backupId}`, { method: 'DELETE' });
      setData((prev) => (prev ? { ...prev, backups: prev.backups.filter((b) => b.id !== backupId) } : prev));
    } catch (err) {
      setBanner({ type: 'error', message: err instanceof ApiError ? err.message : 'Failed to delete backup.' });
    }
  };

  const handleDeleteServer = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeleting(true);
    setBanner(null);
    try {
      await apiRequest(`/servers/${serverId}`, {
        method: 'DELETE',
        body: { confirmName: deleteConfirmText },
      });
      onServerDeleted();
    } catch (err) {
      setBanner({ type: 'error', message: err instanceof ApiError ? err.message : 'Failed to delete server.' });
      setDeleting(false);
    }
  };

  if (loading || !data) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-12 w-48 rounded-xl bg-[#111827]" />
        <div className="h-64 rounded-2xl bg-[#111827] border border-slate-800" />
      </div>
    );
  }

  const { server, plugins, players, backups, supportedVersions } = data;
  const t = server.telemetry;

  const tabs: Array<{ id: DetailTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'monitoring', label: 'Monitoring', icon: Activity },
    { id: 'console', label: 'Console', icon: Terminal },
    { id: 'plugins', label: 'Plugins', icon: Puzzle },
    { id: 'files', label: 'Files', icon: FolderOpen },
    { id: 'players', label: 'Players', icon: Users },
    { id: 'settings', label: 'Settings', icon: Settings },
    { id: 'backups', label: 'Backups', icon: Archive },
  ];

  return (
    <div className="space-y-5">
      {/* Back + Server Header + Power Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <button
            type="button"
            onClick={onBack}
            className="text-xs font-medium text-slate-400 hover:text-slate-100 inline-flex items-center gap-1.5 min-h-[36px] cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>All Servers</span>
          </button>
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">{server.name}</h1>
            <span
              className={`text-xs font-semibold ${
                server.status === 'online'
                  ? 'text-emerald-400'
                  : server.status === 'crashed'
                  ? 'text-red-400'
                  : 'text-slate-400'
              }`}
            >
              {server.status === 'online'
                ? 'Online'
                : server.status === 'node_disconnected'
                ? 'Node Not Connected'
                : server.status.charAt(0).toUpperCase() + server.status.slice(1)}
            </span>
          </div>
          <p className="text-xs text-slate-400">
            {server.software === 'bedrock_dedicated' ? 'Bedrock Dedicated' : `${server.software.toUpperCase()} ${server.mcVersion}`}
            {' · '}
            {server.edition === 'crossplay' ? 'Java + Bedrock Crossplay' : server.edition === 'java' ? 'Java Edition' : 'Bedrock Edition'}
            {' · '}
            <span className="font-mono">{server.id}</span>
          </p>
        </div>

        {canOperate && (
          <div className="grid grid-cols-3 sm:flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={powerBusy}
              onClick={() => handlePower('start')}
              className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Play className="w-4 h-4" />
              <span>Start</span>
            </button>
            <button
              type="button"
              disabled={powerBusy}
              onClick={() => handlePower('restart')}
              className="min-h-[44px] px-4 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <RotateCw className="w-4 h-4" />
              <span>Restart</span>
            </button>
            <button
              type="button"
              disabled={powerBusy}
              onClick={() => handlePower('stop')}
              className="min-h-[44px] px-4 rounded-xl bg-slate-800 hover:bg-red-600/80 disabled:opacity-60 text-slate-100 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Square className="w-4 h-4" />
              <span>Stop</span>
            </button>
          </div>
        )}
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

      {/* Responsive Wrapped Tab Bar (All tabs visible on mobile without hidden horizontal scroll) */}
      <div
        role="tablist"
        aria-label="Server management sections"
        className="flex flex-wrap items-center gap-1.5 pb-2 border-b border-slate-800"
      >
        {tabs.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(item.id)}
              className={`min-h-[42px] px-3 sm:px-3.5 rounded-xl text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer border ${
                active
                  ? 'border-blue-500/60 text-blue-200 bg-blue-600/20'
                  : 'border-slate-800 bg-[#111827] text-slate-300 hover:text-white hover:border-slate-700'
              }`}
            >
              <Icon className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: MONITORING & CONNECTION INFO */}
      {tab === 'monitoring' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {[
              { label: 'CPU Usage', value: t.cpuPercent !== null ? `${t.cpuPercent.toFixed(1)}%` : 'Not connected' },
              {
                label: 'RAM Usage',
                value: t.ramUsedMb !== null ? `${t.ramUsedMb} / ${server.settings.memoryMb} MB` : 'Not connected',
              },
              {
                label: 'Disk Usage',
                value: t.diskUsedMb !== null ? `${t.diskUsedMb} MB` : `${formatBytes(server.workspaceDiskBytes)} (cfg)`,
              },
              { label: 'Server Uptime', value: formatUptime(t.uptimeSeconds) },
              { label: 'TPS', value: t.tps !== null ? t.tps.toFixed(2) : 'Unavailable' },
              { label: 'MSPT', value: t.mspt !== null ? `${t.mspt.toFixed(1)} ms` : 'Unavailable' },
              {
                label: 'Players Online',
                value: t.onlinePlayers !== null ? `${t.onlinePlayers} / ${server.settings.maxPlayers}` : 'Not connected',
              },
              {
                label: 'Network Status',
                value: t.networkStatus === 'connected' ? 'Connected' : 'Not connected',
              },
              { label: 'Server Ping', value: t.pingMs !== null ? `${t.pingMs} ms` : 'Unavailable' },
              {
                label: 'Telemetry Source',
                value: t.source === 'node_agent' ? 'Live Agent' : 'Node offline',
              },
            ].map((metric) => (
              <div key={metric.label} className="bg-[#111827] border border-slate-800 rounded-2xl p-4">
                <p className="text-xs text-slate-400">{metric.label}</p>
                <p className="text-base sm:text-lg font-semibold text-white font-mono tabular-nums mt-1.5 truncate">
                  {metric.value}
                </p>
              </div>
            ))}
          </div>

          {/* Connection Addresses (Honest — never invents fake IP!) */}
          <div className="bg-[#111827] border border-slate-800 rounded-2xl p-5 space-y-4">
            <h2 className="text-base font-semibold text-white">Player Connection Details</h2>
            {server.node?.publicHost ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 font-mono text-sm">
                <div className="p-4 rounded-xl bg-[#090D16] border border-slate-800">
                  <p className="text-xs font-sans text-slate-400 mb-1">Minecraft Java Edition (TCP)</p>
                  <p className="text-blue-300">
                    {server.node.publicHost}:{server.settings.javaPort}
                  </p>
                </div>
                {(server.edition === 'crossplay' || server.edition === 'bedrock') && (
                  <div className="p-4 rounded-xl bg-[#090D16] border border-slate-800">
                    <p className="text-xs font-sans text-slate-400 mb-1">Minecraft Bedrock Edition (Geyser UDP)</p>
                    <p className="text-violet-300">
                      {server.node.publicHost} · Port {server.settings.bedrockPort}
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-sm text-slate-400 leading-relaxed">
                No public server IP is shown because no dedicated Minecraft node with a verified host address is currently
                assigned to this server. Pair a Linux/India VPS node in <span className="text-slate-200 font-medium">Super Admin → Nodes</span>{' '}
                and assign it in <span className="text-slate-200 font-medium">Settings</span> to receive real Java (TCP{' '}
                <span className="font-mono">{server.settings.javaPort}</span>) and Bedrock (UDP{' '}
                <span className="font-mono">{server.settings.bedrockPort}</span>) connection endpoints.
              </p>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: LIVE CONSOLE */}
      {tab === 'console' && (
        <div className="bg-[#0B101B] border border-slate-800 rounded-2xl overflow-hidden flex flex-col">
          <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-3 text-xs">
            <span className="font-mono text-slate-300">
              Stream: {server.nodeOnline ? `Connected to ${server.nodeId}` : 'Node Not Connected (Waiting for Agent)'}
            </span>
            <span className="text-slate-500 font-mono tabular-nums">{consoleLines.length} lines</span>
          </div>

          <div className="p-4 h-80 sm:h-96 overflow-y-auto font-mono text-xs space-y-1.5 bg-[#060911]">
            {consoleLines.length === 0 ? (
              <p className="text-slate-500">
                No live console output yet. Pair and start the MineCloud Node Agent on your VPS, then click Start to stream
                real PaperMC stdout/stderr here.
              </p>
            ) : (
              consoleLines.map((line) => (
                <div key={line.id} className="leading-relaxed break-all">
                  <span className="text-slate-600 mr-2 tabular-nums">
                    [{new Date(line.timestamp).toLocaleTimeString([], { hour12: false })}]
                  </span>
                  <span
                    className={
                      line.level === 'ERROR'
                        ? 'text-red-400'
                        : line.level === 'WARN'
                        ? 'text-amber-400'
                        : line.level === 'SYSTEM'
                        ? 'text-blue-400'
                        : 'text-slate-200'
                    }
                  >
                    [{line.level}] {line.message}
                  </span>
                </div>
              ))
            )}
            <div ref={consoleEndRef} />
          </div>

          <form onSubmit={handleSendCommand} className="p-3 border-t border-slate-800 flex items-center gap-2 bg-[#111827]">
            <input
              type="text"
              aria-label="Minecraft console command"
              placeholder={server.nodeOnline ? 'Type console command (e.g. list, tps, say Hello)...' : 'Node offline — connect a node to send commands'}
              value={commandInput}
              onChange={(e) => setCommandInput(e.target.value)}
              disabled={!canOperate}
              className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-[#090D16] border border-slate-700 text-slate-100 font-mono text-xs sm:text-sm focus:outline-none focus:border-blue-500"
            />
            <button
              type="submit"
              disabled={!canOperate || !commandInput.trim()}
              className="min-h-[44px] px-4 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:bg-slate-800 disabled:text-slate-500 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Send className="w-4 h-4" />
              <span>Send</span>
            </button>
          </form>
        </div>
      )}

      {/* TAB 3: PLUGINS */}
      {tab === 'plugins' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-white">Server Plugin Manifest</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Plugins only show "Installed (Verified)" after a real Node Agent downloads and verifies the JAR file.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenMarketplace(server.id)}
              className="min-h-[44px] px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <Puzzle className="w-4 h-4" />
              <span>Browse Plugin Marketplace</span>
            </button>
          </div>

          {plugins.length === 0 ? (
            <div className="bg-[#111827] border border-slate-800 rounded-2xl p-8 text-center text-sm text-slate-400">
              No plugins queued or installed on this server yet.
            </div>
          ) : (
            <div className="bg-[#111827] border border-slate-800 rounded-2xl divide-y divide-slate-800">
              {plugins.map((plg) => (
                <div key={plg.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="text-sm font-semibold text-white">{plg.pluginName}</span>
                      <span className="text-xs font-mono text-slate-400">v{plg.version}</span>
                      {plg.status === 'installed_verified' ? (
                        <span className="text-xs text-emerald-400 inline-flex items-center gap-1 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Installed (Verified)
                        </span>
                      ) : plg.status === 'incompatible' || plg.status === 'failed' ? (
                        <span className="text-xs text-red-400 inline-flex items-center gap-1 font-medium">
                          <AlertCircle className="w-3.5 h-3.5" /> {plg.status === 'incompatible' ? 'Incompatible' : 'Failed'}
                        </span>
                      ) : (
                        <span className="text-xs text-amber-400 inline-flex items-center gap-1 font-medium">
                          <Clock className="w-3.5 h-3.5" /> Queued (Awaiting Node)
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-400">{plg.statusMessage}</p>
                    <p className="text-xs text-slate-500">Trusted Source: {plg.sourceName}</p>
                  </div>

                  {canOperate && (
                    <button
                      type="button"
                      onClick={() => handleRemovePlugin(plg.pluginSlug)}
                      className="min-h-[40px] px-3 rounded-xl border border-slate-800 hover:border-red-500/40 hover:text-red-300 text-slate-400 text-xs font-medium inline-flex items-center justify-center gap-1.5 self-start sm:self-center cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Remove</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: FILE MANAGER */}
      {tab === 'files' && (
        <div className="space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-mono text-slate-300 overflow-x-auto">
              <button
                type="button"
                onClick={() => {
                  setEditingPath(null);
                  setCurrentDir('');
                }}
                className="text-blue-400 hover:underline cursor-pointer"
              >
                /root
              </button>
              {currentDir &&
                currentDir.split('/').map((part, idx, arr) => {
                  const target = arr.slice(0, idx + 1).join('/');
                  return (
                    <React.Fragment key={target}>
                      <span className="text-slate-600">/</span>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingPath(null);
                          setCurrentDir(target);
                        }}
                        className="text-blue-400 hover:underline cursor-pointer"
                      >
                        {part}
                      </button>
                    </React.Fragment>
                  );
                })}
            </div>

            {canOperate && (
              <div className="flex flex-wrap items-center gap-2">
                <form onSubmit={handleCreateFolder} className="flex items-center gap-1.5">
                  <input
                    type="text"
                    aria-label="New folder name"
                    placeholder="New folder"
                    value={newFolderName}
                    onChange={(e) => setNewFolderName(e.target.value)}
                    className="min-h-[40px] w-32 px-2.5 rounded-xl bg-[#111827] border border-slate-800 text-xs text-slate-100"
                  />
                  <button
                    type="submit"
                    aria-label="Create folder"
                    className="min-h-[40px] px-3 rounded-xl border border-slate-800 hover:bg-slate-800 text-slate-200 text-xs inline-flex items-center gap-1 cursor-pointer"
                  >
                    <FolderPlus className="w-3.5 h-3.5" />
                    <span>Folder</span>
                  </button>
                </form>

                <input ref={fileInputRef} type="file" onChange={handleUploadFile} className="hidden" />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[40px] px-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload File</span>
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-5 bg-[#111827] border border-slate-800 rounded-2xl divide-y divide-slate-800 overflow-hidden">
              {currentDir && (
                <button
                  type="button"
                  onClick={() => {
                    const parts = currentDir.split('/');
                    parts.pop();
                    setCurrentDir(parts.join('/'));
                  }}
                  className="w-full px-4 py-3 text-left text-xs font-mono text-blue-400 hover:bg-slate-800/50 cursor-pointer"
                >
                  .. (Parent Directory)
                </button>
              )}
              {fileEntries.length === 0 ? (
                <p className="p-6 text-xs text-slate-500 text-center">Directory is empty.</p>
              ) : (
                fileEntries.map((entry) => (
                  <div key={entry.relativePath} className="px-4 py-2.5 flex items-center justify-between gap-2 hover:bg-slate-800/40">
                    <button
                      type="button"
                      onClick={() => handleOpenFile(entry)}
                      className="flex-1 min-w-0 min-h-[40px] flex items-center gap-2.5 text-left cursor-pointer"
                    >
                      {entry.isDirectory ? (
                        <FolderOpen className="w-4 h-4 text-blue-400 shrink-0" />
                      ) : (
                        <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <p className="text-sm text-slate-100 truncate font-mono">{entry.name}</p>
                        <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                          {entry.isDirectory ? 'Folder' : formatBytes(entry.sizeBytes)}
                        </p>
                      </div>
                    </button>
                    {canOperate && (
                      <button
                        type="button"
                        aria-label={`Delete ${entry.name}`}
                        onClick={() => handleDeleteFile(entry.relativePath)}
                        className="min-h-[36px] min-w-[36px] rounded-lg hover:bg-red-500/15 text-slate-500 hover:text-red-400 flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>

            <div className="lg:col-span-7 bg-[#111827] border border-slate-800 rounded-2xl p-4 flex flex-col gap-3">
              {editingPath ? (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-mono text-blue-300 truncate">{editingPath}</span>
                    {canOperate && (
                      <button
                        type="button"
                        disabled={fileSaving}
                        onClick={handleSaveFile}
                        className="min-h-[40px] px-4 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>{fileSaving ? 'Saving...' : 'Save File'}</span>
                      </button>
                    )}
                  </div>
                  <textarea
                    aria-label={`Edit ${editingPath}`}
                    value={editingContent}
                    onChange={(e) => setEditingContent(e.target.value)}
                    rows={16}
                    spellCheck={false}
                    className="w-full p-3.5 rounded-xl bg-[#060911] border border-slate-800 text-slate-100 font-mono text-xs leading-relaxed focus:outline-none focus:border-blue-500"
                  />
                </>
              ) : (
                <div className="flex-1 min-h-[260px] flex flex-col items-center justify-center text-center p-6 text-slate-400 space-y-2">
                  <FileText className="w-7 h-7 text-slate-600" />
                  <p className="text-sm font-medium text-slate-300">Select a configuration file to inspect or edit</p>
                  <p className="text-xs text-slate-500 max-w-sm">
                    Try opening <code className="font-mono text-slate-300">server.properties</code> or{' '}
                    <code className="font-mono text-slate-300">plugins/Geyser-Spigot/config.yml</code>. Uploads validate
                    extensions and block executable scripts.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: PLAYERS & PERMISSIONS */}
      {tab === 'players' && (
        <div className="space-y-5">
          <div className="bg-[#111827] border border-slate-800 rounded-2xl p-5">
            <h2 className="text-base font-semibold text-white">Live Online Players</h2>
            {t.source === 'node_agent' && t.playerNames.length > 0 ? (
              <div className="mt-3 flex flex-wrap gap-2">
                {t.playerNames.map((p) => (
                  <span key={p} className="text-sm font-mono text-emerald-300">
                    {p}
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-sm text-slate-400 mt-1">
                {t.source === 'node_agent' ? '0 players currently online.' : 'Not connected — no live Minecraft node attached.'}
              </p>
            )}
          </div>

          {canOperate && (
            <form onSubmit={handleAddPlayer} className="bg-[#111827] border border-slate-800 rounded-2xl p-5 space-y-4">
              <h2 className="text-base font-semibold text-white">Add Operator, Whitelist, or Ban Entry</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label htmlFor="ply-name" className="block text-xs text-slate-400 mb-1">
                    Player Name (prefix . for Bedrock)
                  </label>
                  <input
                    id="ply-name"
                    type="text"
                    required
                    placeholder="Steve or .BedrockUser"
                    value={playerName}
                    onChange={(e) => setPlayerName(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[#090D16] border border-slate-700 text-sm text-slate-100"
                  />
                </div>
                <div>
                  <label htmlFor="ply-platform" className="block text-xs text-slate-400 mb-1">
                    Edition
                  </label>
                  <select
                    id="ply-platform"
                    value={playerPlatform}
                    onChange={(e) => setPlayerPlatform(e.target.value as 'java' | 'bedrock')}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[#090D16] border border-slate-700 text-sm text-slate-100"
                  >
                    <option value="java">Java Edition</option>
                    <option value="bedrock">Bedrock (Floodgate)</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="ply-list" className="block text-xs text-slate-400 mb-1">
                    List Type
                  </label>
                  <select
                    id="ply-list"
                    value={playerListType}
                    onChange={(e) => setPlayerListType(e.target.value as 'operator' | 'whitelist' | 'banned')}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[#090D16] border border-slate-700 text-sm text-slate-100"
                  >
                    <option value="operator">Operator (ops.json)</option>
                    <option value="whitelist">Whitelist (whitelist.json)</option>
                    <option value="banned">Banned (banned-players.json)</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="ply-group" className="block text-xs text-slate-400 mb-1">
                    LuckPerms Group / OP Level
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="ply-group"
                      type="text"
                      value={playerGroup}
                      onChange={(e) => setPlayerGroup(e.target.value)}
                      placeholder="admin"
                      className="flex-1 min-h-[44px] px-3 rounded-xl bg-[#090D16] border border-slate-700 text-sm text-slate-100"
                    />
                    {playerListType === 'operator' && (
                      <input
                        type="number"
                        aria-label="Operator level"
                        min={1}
                        max={4}
                        value={playerOpLevel}
                        onChange={(e) => setPlayerOpLevel(Number(e.target.value))}
                        className="w-16 min-h-[44px] px-2 rounded-xl bg-[#090D16] border border-slate-700 text-sm font-mono text-slate-100"
                      />
                    )}
                  </div>
                </div>
              </div>

              {playerListType === 'banned' && (
                <div>
                  <label htmlFor="ply-reason" className="block text-xs text-slate-400 mb-1">
                    Ban Reason
                  </label>
                  <input
                    id="ply-reason"
                    type="text"
                    placeholder="Griefing / rule violation"
                    value={playerReason}
                    onChange={(e) => setPlayerReason(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[#090D16] border border-slate-700 text-sm text-slate-100"
                  />
                </div>
              )}

              <button
                type="submit"
                className="min-h-[44px] px-5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold cursor-pointer"
              >
                Save Player Permission
              </button>
            </form>
          )}

          <div className="bg-[#111827] border border-slate-800 rounded-2xl divide-y divide-slate-800">
            {players.length === 0 ? (
              <p className="p-6 text-sm text-slate-400 text-center">No operators, whitelisted, or banned players configured yet.</p>
            ) : (
              players.map((p) => (
                <div key={p.id} className="p-4 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-white font-mono">{p.playerName}</p>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {p.listType.toUpperCase()} · {p.platform === 'bedrock' ? 'Bedrock (Floodgate)' : 'Java'} · Group:{' '}
                      {p.permissionGroup}
                      {p.listType === 'operator' ? ` · OP Level ${p.opLevel}` : ''}
                    </p>
                  </div>
                  {canOperate && (
                    <button
                      type="button"
                      onClick={() => handleRemovePlayer(p.id)}
                      className="min-h-[40px] px-3 rounded-xl border border-slate-800 hover:text-red-300 text-xs text-slate-400 cursor-pointer"
                    >
                      Remove
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 6: SERVER SETTINGS & DANGER ZONE */}
      {tab === 'settings' && settingsDraft && (
        <div className="space-y-6">
          <form onSubmit={handleSaveSettings} className="bg-[#111827] border border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5">
            <h2 className="text-base font-semibold text-white">Server Version, Node &amp; Properties</h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label htmlFor="set-name" className="block text-xs text-slate-400 mb-1">
                  Server Display Name
                </label>
                <input
                  id="set-name"
                  type="text"
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#090D16] border border-slate-700 text-sm text-slate-100"
                />
              </div>

              <div>
                <label htmlFor="set-ver" className="block text-xs text-slate-400 mb-1">
                  Minecraft Version
                </label>
                <select
                  id="set-ver"
                  value={versionDraft}
                  onChange={(e) => setVersionDraft(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#090D16] border border-slate-700 text-sm text-slate-100"
                >
                  {supportedVersions.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="set-node" className="block text-xs text-slate-400 mb-1">
                  Assigned Dedicated Node
                </label>
                <select
                  id="set-node"
                  value={nodeIdDraft}
                  onChange={(e) => setNodeIdDraft(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#090D16] border border-slate-700 text-sm text-slate-100"
                >
                  <option value="">Unassigned</option>
                  {nodes.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.name} ({n.region})
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2 lg:col-span-3">
                <label htmlFor="set-motd" className="block text-xs text-slate-400 mb-1">
                  MOTD (server.properties &amp; GeyserMC)
                </label>
                <input
                  id="set-motd"
                  type="text"
                  value={settingsDraft.motd}
                  onChange={(e) => setSettingsDraft({ ...settingsDraft, motd: e.target.value })}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#090D16] border border-slate-700 text-sm text-slate-100"
                />
              </div>

              <div>
                <label htmlFor="set-maxp" className="block text-xs text-slate-400 mb-1">
                  Max Players
                </label>
                <input
                  id="set-maxp"
                  type="number"
                  min={1}
                  max={500}
                  value={settingsDraft.maxPlayers}
                  onChange={(e) => setSettingsDraft({ ...settingsDraft, maxPlayers: Number(e.target.value) })}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#090D16] border border-slate-700 text-sm font-mono tabular-nums text-slate-100"
                />
              </div>

              <div>
                <label htmlFor="set-ram" className="block text-xs text-slate-400 mb-1">
                  JVM Memory Limit (MB)
                </label>
                <input
                  id="set-ram"
                  type="number"
                  min={1024}
                  max={32768}
                  step={512}
                  value={settingsDraft.memoryMb}
                  onChange={(e) => setSettingsDraft({ ...settingsDraft, memoryMb: Number(e.target.value) })}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#090D16] border border-slate-700 text-sm font-mono tabular-nums text-slate-100"
                />
              </div>

              <div>
                <label htmlFor="set-diff" className="block text-xs text-slate-400 mb-1">
                  Difficulty
                </label>
                <select
                  id="set-diff"
                  value={settingsDraft.difficulty}
                  onChange={(e) =>
                    setSettingsDraft({ ...settingsDraft, difficulty: e.target.value as ServerSettings['difficulty'] })
                  }
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#090D16] border border-slate-700 text-sm text-slate-100"
                >
                  <option value="peaceful">Peaceful</option>
                  <option value="easy">Easy</option>
                  <option value="normal">Normal</option>
                  <option value="hard">Hard</option>
                </select>
              </div>

              <div>
                <label htmlFor="set-gm" className="block text-xs text-slate-400 mb-1">
                  Default Gamemode
                </label>
                <select
                  id="set-gm"
                  value={settingsDraft.gamemode}
                  onChange={(e) =>
                    setSettingsDraft({ ...settingsDraft, gamemode: e.target.value as ServerSettings['gamemode'] })
                  }
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#090D16] border border-slate-700 text-sm text-slate-100"
                >
                  <option value="survival">Survival</option>
                  <option value="creative">Creative</option>
                  <option value="adventure">Adventure</option>
                  <option value="spectator">Spectator</option>
                </select>
              </div>

              <div>
                <label htmlFor="set-view" className="block text-xs text-slate-400 mb-1">
                  View Distance (Chunks)
                </label>
                <input
                  id="set-view"
                  type="number"
                  min={3}
                  max={24}
                  value={settingsDraft.viewDistance}
                  onChange={(e) => setSettingsDraft({ ...settingsDraft, viewDistance: Number(e.target.value) })}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#090D16] border border-slate-700 text-sm font-mono tabular-nums text-slate-100"
                />
              </div>

              <div>
                <label htmlFor="set-bkp" className="block text-xs text-slate-400 mb-1">
                  Auto Backup Every (Hours, 0 = Off)
                </label>
                <input
                  id="set-bkp"
                  type="number"
                  min={0}
                  max={168}
                  value={settingsDraft.autoBackupIntervalHours}
                  onChange={(e) =>
                    setSettingsDraft({ ...settingsDraft, autoBackupIntervalHours: Number(e.target.value) })
                  }
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#090D16] border border-slate-700 text-sm font-mono tabular-nums text-slate-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2 text-sm text-slate-300">
              {(
                [
                  ['pvp', 'Enable PvP'],
                  ['onlineMode', 'Online Mode (Mojang Auth)'],
                  ['whitelist', 'Enforce Whitelist'],
                  ['geyserEnabled', 'GeyserMC Crossplay'],
                  ['floodgateEnabled', 'Floodgate Bedrock Auth'],
                  ['autoRestartOnCrash', 'Auto-Restart on Crash'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="flex items-center gap-2.5 min-h-[40px] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(settingsDraft[key])}
                    onChange={(e) => setSettingsDraft({ ...settingsDraft, [key]: e.target.checked })}
                    className="w-4 h-4 rounded accent-blue-600"
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>

            {canAdmin && (
              <div className="pt-2">
                <button
                  type="submit"
                  disabled={savingSettings}
                  className="min-h-[44px] px-5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
                >
                  {savingSettings ? 'Saving Settings...' : 'Save Server Settings'}
                </button>
              </div>
            )}
          </form>

          {/* Danger Zone: Delete Server with Exact Confirmation */}
          {canAdmin && (
            <form onSubmit={handleDeleteServer} className="bg-[#111827] border border-red-500/30 rounded-2xl p-5 sm:p-6 space-y-4">
              <div>
                <h2 className="text-base font-semibold text-red-300">Delete Server Permanently</h2>
                <p className="text-xs text-slate-400 mt-1">
                  Removes this server configuration, isolated workspace files, and local backup archives. Type{' '}
                  <strong className="text-slate-200 font-mono">{server.name}</strong> below to confirm.
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  type="text"
                  aria-label="Confirm server name for deletion"
                  placeholder={`Type "${server.name}"`}
                  value={deleteConfirmText}
                  onChange={(e) => setDeleteConfirmText(e.target.value)}
                  className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-[#090D16] border border-slate-700 text-sm text-slate-100"
                />
                <button
                  type="submit"
                  disabled={deleting || deleteConfirmText.trim() !== server.name}
                  className="min-h-[44px] px-5 rounded-xl bg-red-600 hover:bg-red-500 disabled:bg-slate-800 disabled:text-slate-500 text-white text-sm font-semibold cursor-pointer whitespace-nowrap"
                >
                  {deleting ? 'Deleting...' : 'Delete Server'}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* TAB 7: BACKUPS */}
      {tab === 'backups' && (
        <div className="space-y-5">
          {canOperate && (
            <form onSubmit={handleCreateBackup} className="bg-[#111827] border border-slate-800 rounded-2xl p-5 flex flex-col sm:flex-row gap-3">
              <input
                type="text"
                aria-label="Backup label"
                placeholder="Backup label (e.g. Before 1.21.4 Upgrade)"
                value={backupLabel}
                onChange={(e) => setBackupLabel(e.target.value)}
                className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-[#090D16] border border-slate-700 text-sm text-slate-100"
              />
              <button
                type="submit"
                disabled={backupBusy}
                className="min-h-[44px] px-5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
              >
                <Archive className="w-4 h-4" />
                <span>{backupBusy ? 'Archiving...' : 'Create Backup'}</span>
              </button>
            </form>
          )}

          <div className="bg-[#111827] border border-slate-800 rounded-2xl divide-y divide-slate-800">
            {backups.length === 0 ? (
              <p className="p-8 text-sm text-slate-400 text-center">
                No backups created yet. Create a compressed snapshot with SHA-256 verification above.
              </p>
            ) : (
              backups.map((b) => (
                <div key={b.id} className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <p className="text-sm font-semibold text-white">{b.label}</p>
                    <p className="text-xs text-slate-400 font-mono tabular-nums">
                      {formatBytes(b.sizeBytes)} · {b.fileCount} files · {b.triggerType} ·{' '}
                      {new Date(b.createdAt).toLocaleString()}
                    </p>
                    <p className="text-[11px] text-slate-500 font-mono truncate">SHA-256: {b.sha256}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        downloadAuthenticatedFile(`/servers/${server.id}/backups/${b.id}/download`, b.fileName).catch(
                          (err) => setBanner({ type: 'error', message: err instanceof Error ? err.message : 'Download failed.' })
                        )
                      }
                      className="min-h-[40px] px-3 rounded-xl border border-slate-700 hover:bg-slate-800 text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download</span>
                    </button>

                    {canAdmin && (
                      <>
                        <button
                          type="button"
                          disabled={backupBusy}
                          onClick={() => handleRestoreBackup(b)}
                          className="min-h-[40px] px-3 rounded-xl bg-violet-600/20 border border-violet-500/40 hover:bg-violet-600/30 text-violet-200 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Restore</span>
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete backup ${b.label}`}
                          onClick={() => handleDeleteBackup(b.id)}
                          className="min-h-[40px] px-3 rounded-xl border border-slate-800 hover:text-red-300 text-slate-400 text-xs inline-flex items-center cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
