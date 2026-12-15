import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import { SidebarLayout } from './components/minehost/SidebarLayout';
import { DashboardPage } from './components/minehost/DashboardPage';
import { PerformanceOptimizerPage } from './components/minehost/PerformanceOptimizerPage';
import { FriendsAccessPage } from './components/minehost/FriendsAccessPage';
import { ServerConfigPage } from './components/minehost/ServerConfigPage';
import { PluginsPage } from './components/minehost/PluginsPage';
import { WorkflowLogsPage } from './components/minehost/WorkflowLogsPage';
import { SetupGuidePage } from './components/minehost/SetupGuidePage';
import { OfflineIndicator } from './components/minehost/OfflineIndicator';
import { ErrorBoundary } from './components/minehost/ErrorBoundary';
import { ApkGitHubConnectModal } from './components/minehost/ApkGitHubConnectModal';
import { apiFetch, isTrustedOAuthOrigin } from './lib/minehostApi';
import { isStandaloneApkMode } from './lib/directGitHubClient';
import {
  buildSharedServerSnapshot,
  hasSharedServerChanged,
  isMainAdminEmail,
  type FriendMemberRecord,
  type FriendRole,
  type ServerActionRequestRecord,
  type ServerRequestAction,
  type SharedServerSnapshot,
} from './lib/accessControl';
import {
  addOrUpdateFriendAccess,
  deleteFriendAccess,
  publishSharedServerState,
  resolveServerActionRequest,
  signInWithGoogle,
  signOutFirebase,
  submitServerActionRequest,
  subscribeAllFriends,
  subscribeMyMembership,
  subscribeServerRequests,
  subscribeSharedServer,
  subscribeToAuthState,
  updateFriendMemberFields,
} from './lib/firebaseClient';
import type {
  AuthStatusResponse,
  ConfigDiffEntry,
  CuratedPlugin,
  GeneratedRepoFile,
  GitHubRepoSummary,
  GitHubUserProfile,
  MineHostServerConfig,
  NavSection,
  OptimizationBackupSnapshot,
  OptimizationConfigPatch,
  ServerStatusResponse,
} from './types/minehost';

const CONFIG_STORAGE_KEY = 'minehost_github_config_v2';
const LEGACY_CONFIG_STORAGE_KEY = 'minehost_github_config_v1';
const REPO_STORAGE_KEY = 'minehost_github_selected_repo_v1';
const BACKUP_STORAGE_KEY = 'minehost_optimizer_backup_v1';

const FALLBACK_CONFIG: MineHostServerConfig = {
  serverName: 'MineHost Survival SMP',
  mcVersion: '1.21.4',
  ramMb: 6144,
  maxPlayers: 10,
  onlineMode: false,
  difficulty: 'normal',
  gamemode: 'survival',
  pvp: true,
  allowNether: true,
  allowFlight: true,
  enableCommandBlock: true,
  hardcore: false,
  whiteList: false,
  spawnMonsters: true,
  spawnAnimals: true,
  spawnNpcs: true,
  levelSeed: '',
  spawnProtection: 0,
  viewDistance: 6,
  simulationDistance: 5,
  motd: 'MineHost GitHub — Smooth Java + Bedrock SMP',
  javaPort: 25565,
  bedrockPort: 19132,
  geyserEnabled: true,
  floodgateEnabled: true,
  networkingMode: 'pinggy',
  verifiedJavaAddress: '',
  verifiedBedrockAddress: '',
  maxSessionMinutes: 330,
  autoSaveWorldBackup: true,
  enabledPlugins: [
    'geyser',
    'floodgate',
    'viaversion',
    'viabackwards',
    'viarewind',
    'skinsrestorer',
    'essentialsx',
    'luckperms',
    'griefprevention',
    'gsit',
    'chunky',
    'spark',
    'worldedit',
  ],
  customPluginUrls: [],
};

interface MetaResponse {
  supportedVersions: string[];
  curatedPlugins: CuratedPlugin[];
  defaultConfig: MineHostServerConfig;
  hardLimitMinutes: number;
  safeMaxMinutes: number;
  oauthConfigured: boolean;
  callbackUrl: string;
}

interface NoticeBanner {
  type: 'success' | 'error' | 'info';
  message: string;
}

const DEFAULT_OPTIMIZATION = {
  redstoneImpl: 'ALTERNATE_CURRENT' as const,
  syncChunkWrites: false,
  networkCompressionThreshold: 256,
  entityBroadcastRangePercentage: 70,
  maxAutoSaveChunksPerTick: 8,
  preventMovingIntoUnloadedChunks: true,
  optimizeExplosions: true,
  perPlayerMobSpawns: true,
  hopperDisableMoveEvent: true,
  hopperIgnoreOccludingBlocks: true,
  hopperTransferTicks: 8,
  hopperCheckTicks: 3,
  mobSpawnRange: 5,
  entityActivationAnimals: 20,
  entityActivationMonsters: 24,
  entityActivationRaiders: 36,
  entityActivationVillagers: 24,
  entityActivationMisc: 12,
  entityTrackingPlayers: 48,
  entityTrackingAnimals: 40,
  entityTrackingMonsters: 40,
  entityTrackingMisc: 24,
  mobLimitMonsters: 50,
  mobLimitAnimals: 10,
  mobLimitWaterAnimals: 5,
  mobLimitWaterAmbient: 10,
  mobLimitAmbient: 5,
  gcProfile: 'auto' as const,
  chunkWorkerThreads: 0,
  geyserCompressionLevel: 1,
};

function normalizeConfig(raw: Partial<MineHostServerConfig> | null | undefined): MineHostServerConfig {
  const merged = { ...FALLBACK_CONFIG, ...(raw ?? {}) };
  return {
    ...merged,
    enabledPlugins: Array.isArray(merged.enabledPlugins) ? merged.enabledPlugins : FALLBACK_CONFIG.enabledPlugins,
    customPluginUrls: Array.isArray(merged.customPluginUrls) ? merged.customPluginUrls : [],
    optimization: { ...DEFAULT_OPTIMIZATION, ...(merged.optimization ?? {}) },
  };
}

const CONFIG_MIGRATION_V2_KEY = 'minehost_config_migrated_v2_warden_pinggy';

function loadStoredConfig(): MineHostServerConfig | null {
  try {
    const raw = window.localStorage.getItem(CONFIG_STORAGE_KEY);
    if (raw) {
      const normalized = normalizeConfig(JSON.parse(raw) as Partial<MineHostServerConfig>);
      if (!window.localStorage.getItem(CONFIG_MIGRATION_V2_KEY)) {
        const cleanedPlugins = normalized.enabledPlugins.filter((id) => id !== 'libre-login');
        const migratedMode: MineHostServerConfig['networkingMode'] =
          normalized.networkingMode === 'playit' || normalized.networkingMode === 'tailscale'
            ? 'pinggy'
            : normalized.networkingMode;
        const migrated: MineHostServerConfig = {
          ...normalized,
          networkingMode: migratedMode,
          enabledPlugins: cleanedPlugins,
        };
        window.localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(migrated));
        window.localStorage.setItem(CONFIG_MIGRATION_V2_KEY, '1');
        return migrated;
      }
      return normalized;
    }
    const legacy = window.localStorage.getItem(LEGACY_CONFIG_STORAGE_KEY);
    if (legacy) {
      const parsed = JSON.parse(legacy) as Partial<MineHostServerConfig>;
      return normalizeConfig({
        serverName: parsed.serverName || FALLBACK_CONFIG.serverName,
        verifiedJavaAddress: parsed.verifiedJavaAddress || '',
        verifiedBedrockAddress: parsed.verifiedBedrockAddress || '',
      });
    }
    return null;
  } catch {
    return null;
  }
}

export default function App() {
  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [notice, setNotice] = useState<NoticeBanner | null>(null);

  // Meta & Config State
  const [supportedVersions, setSupportedVersions] = useState<string[]>(['1.21.4', '1.21.3', '1.21.1', '1.20.6', '1.20.4']);
  const [curatedPlugins, setCuratedPlugins] = useState<CuratedPlugin[]>([]);
  const [defaultConfig, setDefaultConfig] = useState<MineHostServerConfig>(() => normalizeConfig(FALLBACK_CONFIG));
  const [config, setConfig] = useState<MineHostServerConfig>(() => loadStoredConfig() ?? normalizeConfig(FALLBACK_CONFIG));
  const [generatedFiles, setGeneratedFiles] = useState<GeneratedRepoFile[]>([]);
  const [previewLoading, setPreviewLoading] = useState(false);

  // GitHub OAuth & Repository State
  const [connected, setConnected] = useState(false);
  const [oauthConfigured, setOauthConfigured] = useState(false);
  const [callbackUrl, setCallbackUrl] = useState('');
  const [connectingOAuth, setConnectingOAuth] = useState(false);
  const [apkConnectModalOpen, setApkConnectModalOpen] = useState(false);
  const [user, setUser] = useState<GitHubUserProfile | null>(null);
  const [repos, setRepos] = useState<GitHubRepoSummary[]>([]);
  const [loadingRepos, setLoadingRepos] = useState(false);
  const [selectedRepo, setSelectedRepo] = useState<GitHubRepoSummary | null>(null);
  const [workflowDeployed, setWorkflowDeployed] = useState(false);

  // Workflow Runtime Status State
  const [statusData, setStatusData] = useState<ServerStatusResponse | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [actionBusy, setActionBusy] = useState<'start' | 'stop' | 'restart' | 'deploy' | null>(null);
  const [backupSnapshot, setBackupSnapshot] = useState<OptimizationBackupSnapshot | null>(() => {
    try {
      const raw = window.localStorage.getItem(BACKUP_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as OptimizationBackupSnapshot;
      return parsed && parsed.config ? parsed : null;
    } catch {
      return null;
    }
  });

  // Firebase Auth & Friends Access State
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [signingInGoogle, setSigningInGoogle] = useState(false);
  const [myMembership, setMyMembership] = useState<FriendMemberRecord | null>(null);
  const [friends, setFriends] = useState<FriendMemberRecord[]>([]);
  const [sharedServer, setSharedServer] = useState<SharedServerSnapshot | null>(null);
  const [serverRequests, setServerRequests] = useState<ServerActionRequestRecord[]>([]);
  const [syncingShared, setSyncingShared] = useState(false);

  const lastPublishedSharedRef = useRef<SharedServerSnapshot | null>(null);
  const popupRef = useRef<Window | null>(null);
  const popupPollRef = useRef<number | null>(null);

  const isMainAdmin = Boolean(
    firebaseUser && firebaseUser.emailVerified && isMainAdminEmail(firebaseUser.email),
  );
  const isApprovedFriend = Boolean(!isMainAdmin && myMembership?.status === 'active');

  const clearPopupPolling = useCallback(() => {
    if (popupPollRef.current !== null) {
      window.clearInterval(popupPollRef.current);
      popupPollRef.current = null;
    }
  }, []);

  const loadRepos = useCallback(async () => {
    setLoadingRepos(true);
    try {
      const data = await apiFetch<{ repos?: GitHubRepoSummary[] }>('/api/github/repos');
      const repoList = Array.isArray(data.repos) ? data.repos : [];
      setRepos(repoList);
      const savedFullName = window.localStorage.getItem(REPO_STORAGE_KEY);
      if (savedFullName) {
        const match = repoList.find((r) => r.fullName === savedFullName);
        if (match) {
          setSelectedRepo((prev) => prev ?? match);
        }
      }
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to load GitHub repositories.',
      });
    } finally {
      setLoadingRepos(false);
    }
  }, []);

  const refreshAuthStatus = useCallback(async () => {
    try {
      const status = await apiFetch<AuthStatusResponse>('/api/auth/status');
      setConnected(Boolean(status.connected));
      setOauthConfigured(Boolean(status.oauthConfigured));
      setCallbackUrl(typeof status.callbackUrl === 'string' ? status.callbackUrl : '');
      setUser(status.user ?? null);
      if (status.connected) {
        void loadRepos();
      } else {
        setRepos([]);
        setSelectedRepo(null);
        setWorkflowDeployed(false);
        setStatusData(null);
      }
      return status;
    } catch {
      return null;
    }
  }, [loadRepos]);

  // Initial metadata + auth hydration
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const meta = await apiFetch<MetaResponse>('/api/meta');
        if (!active) return;
        if (Array.isArray(meta.supportedVersions) && meta.supportedVersions.length > 0) {
          setSupportedVersions(meta.supportedVersions);
        }
        if (Array.isArray(meta.curatedPlugins)) {
          setCuratedPlugins(meta.curatedPlugins);
        }
        if (meta.defaultConfig) {
          const normalizedDefault = normalizeConfig(meta.defaultConfig);
          setDefaultConfig(normalizedDefault);
          if (!loadStoredConfig()) {
            setConfig(normalizedDefault);
          }
        }
        setOauthConfigured(Boolean(meta.oauthConfigured));
        setCallbackUrl(typeof meta.callbackUrl === 'string' ? meta.callbackUrl : '');
      } catch {
        // fallback defaults remain active
      }
      if (active) {
        await refreshAuthStatus();
      }
    })();
    return () => {
      active = false;
      clearPopupPolling();
    };
  }, [refreshAuthStatus, clearPopupPolling]);

  // Persist local draft config & live-regenerate server files via backend
  useEffect(() => {
    try {
      window.localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(config));
    } catch {
      // storage quota ignored
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setPreviewLoading(true);
      try {
        const result = await apiFetch<{ config: MineHostServerConfig; files?: GeneratedRepoFile[] }>(
          '/api/preview-files',
          { method: 'POST', body: { config } },
        );
        if (!cancelled && Array.isArray(result.files)) {
          setGeneratedFiles(result.files);
        }
      } catch {
        // keep last valid preview
      } finally {
        if (!cancelled) setPreviewLoading(false);
      }
    }, 200);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [config]);

  // Listen for OAuth popup postMessage completion
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!isTrustedOAuthOrigin(event.origin)) return;
      if (popupRef.current && event.source !== popupRef.current) return;
      const data = event.data as { type?: string; error?: string } | null;
      if (!data || typeof data.type !== 'string') return;

      if (data.type === 'OAUTH_AUTH_SUCCESS') {
        clearPopupPolling();
        popupRef.current = null;
        setConnectingOAuth(false);
        setNotice({ type: 'success', message: 'GitHub connected securely via OAuth.' });
        void refreshAuthStatus();
      } else if (data.type === 'OAUTH_AUTH_ERROR') {
        clearPopupPolling();
        popupRef.current = null;
        setConnectingOAuth(false);
        setNotice({
          type: 'error',
          message: data.error || 'GitHub OAuth authorization was not completed.',
        });
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [clearPopupPolling, refreshAuthStatus]);

  const refreshServerStatus = useCallback(
    async (repoOverride?: GitHubRepoSummary) => {
      const target = repoOverride ?? selectedRepo;
      if (!connected || !target) return;
      setLoadingStatus(true);
      try {
        const data = await apiFetch<ServerStatusResponse>(
          `/api/github/repos/${encodeURIComponent(target.owner)}/${encodeURIComponent(target.name)}/server/status?maxMinutes=${config.maxSessionMinutes}`,
        );
        setStatusData(data);
      } catch (err) {
        setNotice({
          type: 'error',
          message: err instanceof Error ? err.message : 'Unable to fetch GitHub Actions workflow status.',
        });
      } finally {
        setLoadingStatus(false);
      }
    },
    [connected, selectedRepo, config.maxSessionMinutes],
  );

  // Load repository config & status whenever selectedRepo changes
  useEffect(() => {
    if (!connected || !selectedRepo) {
      setWorkflowDeployed(false);
      setStatusData(null);
      return;
    }

    try {
      window.localStorage.setItem(REPO_STORAGE_KEY, selectedRepo.fullName);
    } catch {
      // ignore
    }

    let cancelled = false;
    void (async () => {
      try {
        const repoState = await apiFetch<{
          configExists: boolean;
          workflowDeployed: boolean;
          config: MineHostServerConfig | null;
        }>(
          `/api/github/repos/${encodeURIComponent(selectedRepo.owner)}/${encodeURIComponent(selectedRepo.name)}/config`,
        );
        if (cancelled) return;
        setWorkflowDeployed(repoState.workflowDeployed);
        if (repoState.configExists && repoState.config) {
          setConfig(normalizeConfig(repoState.config));
        }
        const repoBackup = await apiFetch<{ backup: OptimizationBackupSnapshot | null }>(
          `/api/github/repos/${encodeURIComponent(selectedRepo.owner)}/${encodeURIComponent(selectedRepo.name)}/optimizer/backup`,
        ).catch(() => ({ backup: null }));
        if (!cancelled && repoBackup.backup) {
          setBackupSnapshot(repoBackup.backup);
          try {
            window.localStorage.setItem(BACKUP_STORAGE_KEY, JSON.stringify(repoBackup.backup));
          } catch {
            // ignore storage errors
          }
        }
      } catch {
        if (!cancelled) setWorkflowDeployed(false);
      }
      if (!cancelled) {
        await refreshServerStatus(selectedRepo);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [connected, selectedRepo?.fullName]);

  // Auto-poll GitHub Actions status every 15s while a run is queued or running
  useEffect(() => {
    if (!connected || !selectedRepo) return;
    if (!statusData || statusData.serverStatus === 'offline') return;
    const id = window.setInterval(() => {
      void refreshServerStatus();
    }, 15_000);
    return () => window.clearInterval(id);
  }, [connected, selectedRepo?.fullName, statusData?.serverStatus, refreshServerStatus]);

  // Subscribe to Firebase Auth state
  useEffect(() => {
    const unsub = subscribeToAuthState((nextUser) => {
      setFirebaseUser(nextUser);
      setAuthLoading(false);
      if (!nextUser) {
        setMyMembership(null);
        setFriends([]);
        setSharedServer(null);
        setServerRequests([]);
        lastPublishedSharedRef.current = null;
      }
    });
    return unsub;
  }, []);

  // Subscribe to membership & friends list (gated strictly on authReady + firebaseUser)
  useEffect(() => {
    if (authLoading || !firebaseUser || !firebaseUser.emailVerified) return;

    if (isMainAdmin) {
      setMyMembership(null);
      const unsubFriends = subscribeAllFriends(setFriends, (err) => {
        setNotice({ type: 'error', message: `Unable to load friends list: ${err.message}` });
      });
      const unsubShared = subscribeSharedServer((snap) => {
        setSharedServer(snap);
        if (snap) lastPublishedSharedRef.current = snap;
      });
      const unsubReqs = subscribeServerRequests(firebaseUser.uid, true, setServerRequests);
      return () => {
        unsubFriends();
        unsubShared();
        unsubReqs();
      };
    }

    if (!firebaseUser.email) return;
    const unsubMember = subscribeMyMembership(firebaseUser.email, setMyMembership);
    return () => {
      unsubMember();
    };
  }, [authLoading, firebaseUser, isMainAdmin]);

  // Subscribe to live shared server & own pings for approved friends
  useEffect(() => {
    if (authLoading || !firebaseUser || !firebaseUser.emailVerified || !isApprovedFriend) {
      if (!isMainAdmin) {
        setSharedServer(null);
        setServerRequests([]);
      }
      return;
    }

    const unsubShared = subscribeSharedServer(setSharedServer);
    const unsubReqs = subscribeServerRequests(firebaseUser.uid, false, setServerRequests);
    return () => {
      unsubShared();
      unsubReqs();
    };
  }, [authLoading, firebaseUser, isApprovedFriend, isMainAdmin]);

  // Auto-sync live server status & Bedrock IP to Firestore for friends when Main Admin updates status
  useEffect(() => {
    if (!isMainAdmin || !firebaseUser || !connected || !selectedRepo || !statusData) return;

    const nextSnapshot = buildSharedServerSnapshot({
      ownerUid: firebaseUser.uid,
      config,
      statusData,
    });

    if (!hasSharedServerChanged(lastPublishedSharedRef.current, nextSnapshot)) {
      return;
    }

    lastPublishedSharedRef.current = nextSnapshot;
    void publishSharedServerState(nextSnapshot).catch(() => {
      lastPublishedSharedRef.current = null;
    });
  }, [isMainAdmin, firebaseUser, connected, selectedRepo?.fullName, config, statusData]);

  const handleConnectGitHub = async () => {
    setNotice(null);
    if (isStandaloneApkMode()) {
      setApkConnectModalOpen(true);
      return;
    }
    setConnectingOAuth(true);
    try {
      const { url } = await apiFetch<{ url: string }>('/api/auth/url');
      const popup = window.open(url, 'minehost_github_oauth', 'width=600,height=700');
      if (!popup) {
        setConnectingOAuth(false);
        setNotice({
          type: 'error',
          message: 'Popup was blocked by your browser. Please allow popups for this site and click Connect GitHub again.',
        });
        return;
      }

      popupRef.current = popup;
      clearPopupPolling();
      popupPollRef.current = window.setInterval(() => {
        if (!popupRef.current || popupRef.current.closed) {
          clearPopupPolling();
          popupRef.current = null;
          setConnectingOAuth(false);
          void refreshAuthStatus();
        }
      }, 500);
    } catch (err) {
      setConnectingOAuth(false);
      setNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to start GitHub OAuth flow.',
      });
      if (!oauthConfigured) {
        setActiveSection('setup');
      }
    }
  };

  const handleDisconnectGitHub = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
      window.localStorage.removeItem(REPO_STORAGE_KEY);
      setConnected(false);
      setUser(null);
      setRepos([]);
      setSelectedRepo(null);
      setWorkflowDeployed(false);
      setStatusData(null);
      setNotice({ type: 'info', message: 'Disconnected GitHub account.' });
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to disconnect GitHub.',
      });
    }
  };

  const handleCreateRepo = async (params: { name: string; description: string; isPrivate: boolean }) => {
    const data = await apiFetch<{ repo: GitHubRepoSummary }>('/api/github/repos', {
      method: 'POST',
      body: params,
    });
    setRepos((prev) => [data.repo, ...prev]);
    setSelectedRepo(data.repo);
    setWorkflowDeployed(false);
    setNotice({
      type: 'success',
      message: `Created repository ${data.repo.fullName}. Click "Generate & Commit All Files" next.`,
    });
  };

  const handleDeployFiles = async () => {
    if (!connected || !selectedRepo) {
      setNotice({ type: 'error', message: 'Connect GitHub and choose a repository first.' });
      return;
    }
    setActionBusy('deploy');
    setNotice(null);
    try {
      const res = await apiFetch<{
        ok: boolean;
        config: MineHostServerConfig;
        committedPaths: string[];
        commitCount: number;
      }>(
        `/api/github/repos/${encodeURIComponent(selectedRepo.owner)}/${encodeURIComponent(selectedRepo.name)}/deploy-files`,
        {
          method: 'POST',
          body: {
            branch: selectedRepo.defaultBranch || 'main',
            config,
          },
        },
      );
      setConfig(res.config);
      setWorkflowDeployed(true);
      setNotice({
        type: 'success',
        message: `Committed ${res.commitCount} server and workflow files to ${selectedRepo.fullName}.`,
      });
      await refreshServerStatus();
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to commit server files to GitHub.',
      });
    } finally {
      setActionBusy(null);
    }
  };

  const handleStartServer = async () => {
    if (!connected || !selectedRepo) return;
    setActionBusy('start');
    setNotice(null);
    try {
      const res = await apiFetch<{ ok: boolean; message: string }>(
        `/api/github/repos/${encodeURIComponent(selectedRepo.owner)}/${encodeURIComponent(selectedRepo.name)}/server/start`,
        {
          method: 'POST',
          body: {
            branch: selectedRepo.defaultBranch || 'main',
            config,
          },
        },
      );
      setNotice({ type: 'success', message: res.message });
      window.setTimeout(() => void refreshServerStatus(), 2500);
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to start server workflow.',
      });
    } finally {
      setActionBusy(null);
    }
  };

  const handleStopServer = async () => {
    if (!connected || !selectedRepo) return;
    setActionBusy('stop');
    setNotice(null);
    try {
      const res = await apiFetch<{ ok: boolean; message: string }>(
        `/api/github/repos/${encodeURIComponent(selectedRepo.owner)}/${encodeURIComponent(selectedRepo.name)}/server/stop`,
        { method: 'POST' },
      );
      setNotice({ type: 'info', message: res.message });
      window.setTimeout(() => void refreshServerStatus(), 2500);
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to stop server workflow.',
      });
    } finally {
      setActionBusy(null);
    }
  };

  const handleRestartServer = async () => {
    if (!connected || !selectedRepo) return;
    setActionBusy('restart');
    setNotice(null);
    try {
      const res = await apiFetch<{ ok: boolean; message: string }>(
        `/api/github/repos/${encodeURIComponent(selectedRepo.owner)}/${encodeURIComponent(selectedRepo.name)}/server/restart`,
        {
          method: 'POST',
          body: {
            branch: selectedRepo.defaultBranch || 'main',
            config,
          },
        },
      );
      setNotice({ type: 'success', message: res.message });
      window.setTimeout(() => void refreshServerStatus(), 3000);
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to restart server workflow.',
      });
    } finally {
      setActionBusy(null);
    }
  };

  const handleChangeConfig = (patch: Partial<MineHostServerConfig>) => {
    setConfig((prev) => ({ ...prev, ...patch }));
  };

  const handleApplyOptimization = async (params: {
    patch: OptimizationConfigPatch;
    reason: string;
  }): Promise<{
    changedCount: number;
    diff: ConfigDiffEntry[];
    requiresRestart: boolean;
    committedToGitHub: boolean;
  } | null> => {
    setNotice(null);

    if (connected && selectedRepo) {
      try {
        const res = await apiFetch<{
          ok: boolean;
          changedCount: number;
          config: MineHostServerConfig;
          backup: OptimizationBackupSnapshot | null;
          diff: ConfigDiffEntry[];
          requiresRestart: boolean;
          message: string;
        }>(
          `/api/github/repos/${encodeURIComponent(selectedRepo.owner)}/${encodeURIComponent(selectedRepo.name)}/optimizer/apply`,
          {
            method: 'POST',
            body: {
              branch: selectedRepo.defaultBranch || 'main',
              previousConfig: config,
              patch: params.patch,
              reason: params.reason,
            },
          },
        );
        setConfig(normalizeConfig(res.config));
        if (res.backup) {
          setBackupSnapshot(res.backup);
          try {
            window.localStorage.setItem(BACKUP_STORAGE_KEY, JSON.stringify(res.backup));
          } catch {
            // ignore
          }
        }
        setNotice({ type: 'success', message: res.message });
        return {
          changedCount: res.changedCount,
          diff: res.diff,
          requiresRestart: res.requiresRestart,
          committedToGitHub: true,
        };
      } catch (err) {
        setNotice({
          type: 'error',
          message: err instanceof Error ? err.message : 'Failed to apply optimization to GitHub.',
        });
        return null;
      }
    }

    // Local draft mode (before GitHub OAuth connection): take real local backup and apply patch cleanly
    const nextConfig: MineHostServerConfig = normalizeConfig({
      ...config,
      ...(typeof params.patch.viewDistance === 'number' ? { viewDistance: params.patch.viewDistance } : {}),
      ...(typeof params.patch.simulationDistance === 'number'
        ? { simulationDistance: params.patch.simulationDistance }
        : {}),
      ...(typeof params.patch.ramMb === 'number' ? { ramMb: params.patch.ramMb } : {}),
      ...(Array.isArray(params.patch.enabledPlugins) ? { enabledPlugins: params.patch.enabledPlugins } : {}),
      optimization: params.patch.optimization
        ? { ...(config.optimization ?? {}), ...params.patch.optimization } as MineHostServerConfig['optimization']
        : config.optimization,
    });

    const localDiff: ConfigDiffEntry[] = [];
    if (config.viewDistance !== nextConfig.viewDistance) {
      localDiff.push({
        field: 'viewDistance',
        label: 'View Distance (chunks)',
        before: String(config.viewDistance),
        after: String(nextConfig.viewDistance),
        requiresRestart: true,
      });
    }
    if (config.simulationDistance !== nextConfig.simulationDistance) {
      localDiff.push({
        field: 'simulationDistance',
        label: 'Simulation Distance (chunks)',
        before: String(config.simulationDistance),
        after: String(nextConfig.simulationDistance),
        requiresRestart: true,
      });
    }
    if (config.ramMb !== nextConfig.ramMb) {
      localDiff.push({
        field: 'ramMb',
        label: 'JVM Heap Allocation (MB)',
        before: `${config.ramMb} MB`,
        after: `${nextConfig.ramMb} MB`,
        requiresRestart: true,
      });
    }
    const prevPlug = [...config.enabledPlugins].sort().join(',');
    const nextPlug = [...nextConfig.enabledPlugins].sort().join(',');
    if (prevPlug !== nextPlug) {
      localDiff.push({
        field: 'enabledPlugins',
        label: 'Enabled Plugins',
        before: `${config.enabledPlugins.length} plugins`,
        after: `${nextConfig.enabledPlugins.length} plugins`,
        requiresRestart: true,
      });
    }
    const prevOpt = { ...DEFAULT_OPTIMIZATION, ...(config.optimization ?? {}) } as Record<string, unknown>;
    const nextOpt = { ...DEFAULT_OPTIMIZATION, ...(nextConfig.optimization ?? {}) } as Record<string, unknown>;
    for (const key of Object.keys(nextOpt)) {
      if (prevOpt[key] !== nextOpt[key]) {
        localDiff.push({
          field: `optimization.${key}`,
          label: key,
          before: String(prevOpt[key]),
          after: String(nextOpt[key]),
          requiresRestart: true,
        });
      }
    }

    if (localDiff.length === 0) {
      setNotice({ type: 'info', message: 'Targeted settings are already optimized — no changes needed.' });
      return { changedCount: 0, diff: [], requiresRestart: false, committedToGitHub: false };
    }

    const localBackup: OptimizationBackupSnapshot = {
      id: `local-bkp-${Date.now()}`,
      createdAt: new Date().toISOString(),
      reason: params.reason,
      config,
    };
    setBackupSnapshot(localBackup);
    try {
      window.localStorage.setItem(BACKUP_STORAGE_KEY, JSON.stringify(localBackup));
    } catch {
      // ignore
    }
    setConfig(nextConfig);
    setNotice({
      type: 'success',
      message: `Saved backup and applied ${localDiff.length} optimization change(s) to your server configuration.`,
    });
    return {
      changedCount: localDiff.length,
      diff: localDiff,
      requiresRestart: true,
      committedToGitHub: false,
    };
  };

  const handleRestoreBackup = async (): Promise<{
    diff: ConfigDiffEntry[];
    requiresRestart: boolean;
    committedToGitHub: boolean;
  } | null> => {
    if (!backupSnapshot) return null;
    setNotice(null);

    if (connected && selectedRepo) {
      try {
        const res = await apiFetch<{
          ok: boolean;
          config: MineHostServerConfig;
          diff: ConfigDiffEntry[];
          requiresRestart: boolean;
          message: string;
        }>(
          `/api/github/repos/${encodeURIComponent(selectedRepo.owner)}/${encodeURIComponent(selectedRepo.name)}/optimizer/restore`,
          {
            method: 'POST',
            body: {
              branch: selectedRepo.defaultBranch || 'main',
              currentConfig: config,
              backupConfig: backupSnapshot.config,
            },
          },
        );
        setConfig(normalizeConfig(res.config));
        setNotice({ type: 'success', message: res.message });
        return {
          diff: res.diff,
          requiresRestart: res.requiresRestart,
          committedToGitHub: true,
        };
      } catch (err) {
        setNotice({
          type: 'error',
          message: err instanceof Error ? err.message : 'Failed to restore previous configuration backup.',
        });
        return null;
      }
    }

    const restored = normalizeConfig(backupSnapshot.config);
    setConfig(restored);
    setNotice({ type: 'success', message: 'Restored previous configuration backup.' });
    return {
      diff: [
        {
          field: 'restore',
          label: 'Configuration Backup',
          before: 'Optimized settings',
          after: `Restored (${new Date(backupSnapshot.createdAt).toLocaleTimeString()})`,
          requiresRestart: true,
        },
      ],
      requiresRestart: true,
      committedToGitHub: false,
    };
  };

  const handleSignInGoogle = async () => {
    setSigningInGoogle(true);
    setNotice(null);
    try {
      const signedIn = await signInWithGoogle();
      setNotice({
        type: 'success',
        message: `Signed in as ${signedIn.email || signedIn.displayName || 'Google user'}.`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'Google sign-in was cancelled or blocked.',
      });
    } finally {
      setSigningInGoogle(false);
    }
  };

  const handleSignOutGoogle = async () => {
    await signOutFirebase();
    setNotice({ type: 'info', message: 'Signed out of Google account.' });
  };

  const handleAddFriend = async (params: {
    id: string;
    email: string;
    displayName: string;
    role: FriendRole;
    note: string;
  }) => {
    if (!firebaseUser || !isMainAdmin) return;
    await addOrUpdateFriendAccess({
      ...params,
      adminUser: firebaseUser,
    });
    setNotice({
      type: 'success',
      message: `Access granted to ${params.displayName} (${params.email}).`,
    });
  };

  const handleChangeFriendRole = async (memberId: string, role: FriendRole) => {
    await updateFriendMemberFields(memberId, { role });
  };

  const handleToggleFriendStatus = async (memberId: string, nextStatus: 'active' | 'revoked') => {
    await updateFriendMemberFields(memberId, { status: nextStatus });
    setNotice({
      type: 'info',
      message: nextStatus === 'active' ? 'Friend access restored.' : 'Friend access paused immediately.',
    });
  };

  const handleRemoveFriend = async (memberId: string) => {
    await deleteFriendAccess(memberId);
    setNotice({ type: 'info', message: 'Removed friend access.' });
  };

  const handleSyncSharedNow = async () => {
    if (!firebaseUser || !isMainAdmin) return;
    setSyncingShared(true);
    try {
      const snap = buildSharedServerSnapshot({
        ownerUid: firebaseUser.uid,
        config,
        statusData,
      });
      await publishSharedServerState(snap);
      lastPublishedSharedRef.current = snap;
      setNotice({ type: 'success', message: 'Live server status & IP synced to approved friends.' });
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to sync server status.',
      });
    } finally {
      setSyncingShared(false);
    }
  };

  const handleSendServerRequest = async (action: ServerRequestAction, message: string) => {
    if (!firebaseUser) return;
    await submitServerActionRequest({
      requesterUid: firebaseUser.uid,
      requesterName: myMembership?.displayName || firebaseUser.displayName || 'Friend',
      action,
      message,
    });
    setNotice({
      type: 'success',
      message: `Sent ${action} ping to the Main Admin.`,
    });
  };

  const handleResolveServerRequest = async (requestId: string, status: 'completed' | 'dismissed') => {
    await resolveServerActionRequest(requestId, status);
  };

  const pendingFriendPings = isMainAdmin
    ? serverRequests.filter((r) => r.status === 'pending').length
    : 0;

  return (
    <ErrorBoundary>
      <SidebarLayout
        activeSection={activeSection}
        onNavigate={setActiveSection}
        connected={connected}
        connectingOAuth={connectingOAuth}
        user={user}
        selectedRepo={selectedRepo}
        serverStatus={statusData?.serverStatus ?? sharedServer?.status ?? 'offline'}
        deploying={actionBusy === 'deploy'}
        pendingFriendPings={pendingFriendPings}
        onConnectGitHub={() => void handleConnectGitHub()}
        onDisconnectGitHub={() => void handleDisconnectGitHub()}
        onQuickDeploy={() => void handleDeployFiles()}
      >
      {notice && (
        <div
          role={notice.type === 'error' ? 'alert' : 'status'}
          className={`mb-6 p-3.5 rounded-xl border text-xs sm:text-sm flex items-start justify-between gap-3 ${
            notice.type === 'error'
              ? 'bg-red-500/10 border-red-500/30 text-red-200'
              : notice.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
              : 'bg-blue-500/10 border-blue-500/30 text-blue-200'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {notice.type === 'error' ? (
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            )}
            <span>{notice.message}</span>
          </div>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => setNotice(null)}
            className="text-slate-400 hover:text-white shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {activeSection === 'dashboard' && (
        <DashboardPage
          connected={connected}
          oauthConfigured={oauthConfigured}
          connectingOAuth={connectingOAuth}
          user={user}
          repos={repos}
          loadingRepos={loadingRepos}
          selectedRepo={selectedRepo}
          workflowDeployed={workflowDeployed}
          config={config}
          statusData={statusData}
          loadingStatus={loadingStatus}
          actionBusy={actionBusy}
          onConnectGitHub={() => void handleConnectGitHub()}
          onSelectRepo={setSelectedRepo}
          onCreateRepo={handleCreateRepo}
          onRefreshRepos={() => void loadRepos()}
          onRefreshStatus={() => void refreshServerStatus()}
          onDeployFiles={() => void handleDeployFiles()}
          onStartServer={() => void handleStartServer()}
          onStopServer={() => void handleStopServer()}
          onRestartServer={() => void handleRestartServer()}
          onNavigate={setActiveSection}
          onNotify={setNotice}
        />
      )}

      {activeSection === 'performance' && (
        <PerformanceOptimizerPage
          config={config}
          statusData={statusData}
          generatedFiles={generatedFiles}
          connected={connected}
          selectedRepo={selectedRepo}
          actionBusy={actionBusy}
          backupSnapshot={backupSnapshot}
          onChangeConfig={handleChangeConfig}
          onApplyOptimization={handleApplyOptimization}
          onRestoreBackup={handleRestoreBackup}
          onRefreshStatus={() => void refreshServerStatus()}
          onRestartServer={() => void handleRestartServer()}
        />
      )}

      {activeSection === 'config' && (
        <ServerConfigPage
          config={config}
          supportedVersions={supportedVersions}
          generatedFiles={generatedFiles}
          previewLoading={previewLoading}
          connected={connected}
          selectedRepo={selectedRepo}
          deploying={actionBusy === 'deploy'}
          onChangeConfig={handleChangeConfig}
          onResetDefaults={() => setConfig(defaultConfig)}
          onDeployFiles={() => void handleDeployFiles()}
        />
      )}

      {activeSection === 'plugins' && (
        <PluginsPage
          config={config}
          curatedPlugins={curatedPlugins}
          connected={connected}
          selectedRepo={selectedRepo}
          deploying={actionBusy === 'deploy'}
          onChangeConfig={handleChangeConfig}
          onDeployFiles={() => void handleDeployFiles()}
        />
      )}

      {activeSection === 'logs' && (
        <WorkflowLogsPage
          connected={connected}
          selectedRepo={selectedRepo}
          statusData={statusData}
          loadingStatus={loadingStatus}
          generatedFiles={generatedFiles}
          onRefreshStatus={() => void refreshServerStatus()}
        />
      )}

      {activeSection === 'friends' && (
        <FriendsAccessPage
          firebaseUser={firebaseUser}
          authLoading={authLoading}
          signingIn={signingInGoogle}
          isMainAdmin={isMainAdmin}
          myMembership={myMembership}
          friends={friends}
          sharedServer={sharedServer}
          serverRequests={serverRequests}
          syncingShared={syncingShared}
          githubConnected={connected}
          selectedRepo={selectedRepo}
          serverName={config.serverName}
          canQuickStartServer={Boolean(connected && selectedRepo && workflowDeployed)}
          onConnectGitHub={() => void handleConnectGitHub()}
          onNotify={setNotice}
          onSignInGoogle={handleSignInGoogle}
          onSignOutGoogle={handleSignOutGoogle}
          onAddFriend={handleAddFriend}
          onChangeFriendRole={handleChangeFriendRole}
          onToggleFriendStatus={handleToggleFriendStatus}
          onRemoveFriend={handleRemoveFriend}
          onSyncSharedNow={handleSyncSharedNow}
          onSendServerRequest={handleSendServerRequest}
          onResolveServerRequest={handleResolveServerRequest}
          onQuickStartServer={() => void handleStartServer()}
        />
      )}

      {activeSection === 'setup' && (
        <SetupGuidePage
          oauthConfigured={oauthConfigured}
          serverCallbackUrl={callbackUrl}
        />
      )}
      <OfflineIndicator />
      <ApkGitHubConnectModal
        open={apkConnectModalOpen}
        onClose={() => setApkConnectModalOpen(false)}
        onConnected={(profile) => {
          setConnected(true);
          setUser(profile);
          setNotice({
            type: 'success',
            message: `Connected to GitHub as @${profile.login}. Loading your repositories & Minecraft server status...`,
          });
          void refreshAuthStatus();
        }}
      />
    </SidebarLayout>
    </ErrorBoundary>
  );
}
