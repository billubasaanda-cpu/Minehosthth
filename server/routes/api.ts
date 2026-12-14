import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import type { MineCloudDatabase } from '../lib/database';
import { verifyFirebaseIdToken } from '../lib/firebaseAuth';
import type { MineCloudNodeHub } from '../lib/nodeHub';
import { findCatalogPlugin, PLUGIN_CATALOG, SUPPORTED_MC_VERSIONS } from '../lib/pluginsCatalog';
import {
  isVersionCompatible,
  SlidingWindowRateLimiter,
  validatePasswordStrength,
} from '../lib/security';
import type { ServerEdition, ServerSettings, ServerSoftware, UserRecord, UserRole } from '../lib/types';
import type { WorkspaceFileManager } from '../lib/workspaceFiles';
import { PROVIDER_DISCOVERY_CATALOG } from '../providers/discoveryCatalog';
import { createDefaultProviderRegistry } from '../providers/registry';
import {
  ProviderNotConfiguredError,
  ProviderUnsupportedError,
  type ProviderId,
} from '../providers/types';

interface AuthenticatedRequest extends Request {
  user?: UserRecord;
  sessionToken?: string;
}

const DEFAULT_SETTINGS: ServerSettings = {
  motd: 'MineCloud — Java & Bedrock Crossplay',
  maxPlayers: 20,
  gamemode: 'survival',
  difficulty: 'normal',
  pvp: true,
  onlineMode: true,
  whitelist: false,
  allowFlight: false,
  viewDistance: 8,
  simulationDistance: 6,
  spawnProtection: 16,
  javaPort: 25565,
  bedrockPort: 19132,
  memoryMb: 4096,
  geyserEnabled: true,
  floodgateEnabled: true,
  viaVersionEnabled: true,
  viaBackwardsEnabled: false,
  autoRestartOnCrash: true,
  autoBackupIntervalHours: 12,
};

function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

function getControlPlaneMetrics() {
  const totalRamMb = Math.round(os.totalmem() / (1024 * 1024));
  const freeRamMb = Math.round(os.freemem() / (1024 * 1024));
  const usedRamMb = Math.max(0, totalRamMb - freeRamMb);
  const load = os.loadavg();
  const cpus = os.cpus();
  return {
    hostname: os.hostname(),
    platform: `${os.platform()} ${os.arch()}`,
    nodeVersion: process.version,
    uptimeSeconds: Math.floor(process.uptime()),
    cpuCores: cpus.length,
    loadAvg1m: Number(load[0]?.toFixed(2) ?? 0),
    totalRamMb,
    usedRamMb,
    processRssMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
  };
}

export function createApiRouter(params: {
  db: MineCloudDatabase;
  files: WorkspaceFileManager;
  hub: MineCloudNodeHub;
  appUrl: string;
}): express.Router {
  const { db, files, hub, appUrl } = params;
  const router = express.Router();
  const providerRegistry = createDefaultProviderRegistry({ db, hub, files });

  const authRateLimiter = new SlidingWindowRateLimiter(12, 15 * 60 * 1000);
  const apiRateLimiter = new SlidingWindowRateLimiter(240, 60 * 1000);

  const handleProviderError = (res: Response, err: unknown) => {
    if (err instanceof ProviderUnsupportedError) {
      res.status(501).json({ error: err.message, unsupported: true });
      return;
    }
    if (err instanceof ProviderNotConfiguredError) {
      res.status(503).json({ error: err.message, notConfigured: true });
      return;
    }
    res.status(400).json({ error: err instanceof Error ? err.message : 'Provider request failed.' });
  };

  // General API rate limiting
  router.use((req: Request, res: Response, next: NextFunction) => {
    const ip = getClientIp(req);
    const check = apiRateLimiter.check(ip);
    if (!check.allowed) {
      res.setHeader('Retry-After', String(check.retryAfterSeconds));
      res.status(429).json({ error: 'Too many requests. Please slow down.' });
      return;
    }
    next();
  });

  // --- Health ---
  router.get('/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'minecloud-control-plane',
      timestamp: new Date().toISOString(),
    });
  });

  // --- Auth Status (safe public metadata only) ---
  router.get('/auth/status', (_req, res) => {
    const initialized = db.hasSuperAdmin();
    const envManaged = Boolean(process.env.MINECLOUD_OWNER_PASSWORD && process.env.MINECLOUD_OWNER_PASSWORD.trim().length > 0);
    res.json({
      initialized,
      envManaged,
      publicRegistrationEnabled: false,
    });
  });

  // --- Static Node Agent Auto-Installer Files (strictly allowlisted, non-secret files only) ---
  const ALLOWED_AGENT_FILES: Record<string, string> = {
    'setup.sh': 'setup.sh',
    'agent.mjs': 'agent.mjs',
    'package.json': 'package.json',
  };

  router.get('/node-agent/:filename', (req: Request, res: Response) => {
    const filename = ALLOWED_AGENT_FILES[String(req.params.filename || '')];
    if (!filename) {
      res.status(404).json({ error: 'Not found.' });
      return;
    }
    const filePath = path.resolve(process.cwd(), 'node-agent', filename);
    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Node agent file unavailable.' });
      return;
    }
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.send(fs.readFileSync(filePath, 'utf8'));
  });

  const buildOneLineInstallCommand = (req: Request, nodeId: string, pairingSecret: string, publicHost?: string | null) => {
    const protoHeader = req.headers['x-forwarded-proto'];
    const proto = typeof protoHeader === 'string' && protoHeader.trim() ? protoHeader.split(',')[0].trim() : req.protocol || 'https';
    const host = req.get('host');
    const resolvedBase = host ? `${proto}://${host}` : appUrl;
    const baseUrl = resolvedBase.replace(/\/+$/, '');
    const wsUrl = baseUrl.replace(/^http:/i, 'ws:').replace(/^https:/i, 'wss:') + '/ws/node';
    const hostEnv = publicHost ? ` MINECLOUD_PUBLIC_HOST="${publicHost.replace(/["$`\\]/g, '')}"` : '';
    const installCommand = `curl -fsSL "${baseUrl}/api/node-agent/setup.sh" | sudo MINECLOUD_APP_URL="${baseUrl}" MINECLOUD_URL="${wsUrl}" MINECLOUD_NODE_ID="${nodeId}" MINECLOUD_NODE_SECRET="${pairingSecret}"${hostEnv} bash`;
    return { wsUrl, installCommand };
  };

  // --- Public Player Portal (strictly read-only, zero private metadata or fake IPs) ---
  let publicExternalCache: { fetchedAt: number; servers: Record<string, unknown>[] } = { fetchedAt: 0, servers: [] };

  router.get('/public/servers', async (_req, res) => {
    const localServers = db.listServers().map((srv) => {
      const node = srv.nodeId ? db.getNode(srv.nodeId) : null;
      const nodeOnline = hub.isNodeOnline(srv.nodeId);
      const telemetry = hub.getServerTelemetry(srv.id);
      return {
        name: srv.name,
        edition: srv.edition,
        software: srv.software,
        mcVersion: srv.mcVersion,
        motd: srv.settings.motd,
        status: nodeOnline ? srv.status : 'node_disconnected',
        publicHost: node?.publicHost ?? null,
        region: node?.region ?? null,
        javaPort: srv.settings.javaPort,
        bedrockPort: srv.settings.bedrockPort,
        onlinePlayers: telemetry.onlinePlayers,
        maxPlayers: srv.settings.maxPlayers,
        geyserEnabled: srv.settings.geyserEnabled,
        floodgateEnabled: srv.settings.floodgateEnabled,
      };
    });

    // Append real servers from any connected external provider (cached 15s to protect rate limits)
    let externalServers = publicExternalCache.servers;
    if (Date.now() - publicExternalCache.fetchedAt > 15_000) {
      const collected: Record<string, unknown>[] = [];
      for (const provider of providerRegistry.list()) {
        if (provider.id === 'minecloud_agent' || !provider.isConfigured()) continue;
        try {
          const list = await provider.listServers();
          for (const srv of list) {
            collected.push({
              name: srv.name,
              edition: srv.bedrockPort ? 'crossplay' : 'java',
              software: srv.software || 'paper',
              mcVersion: srv.mcVersion || 'latest',
              motd: `${srv.name} — Hosted via ${provider.displayName}`,
              status: srv.status === 'online' ? 'online' : srv.status === 'starting' ? 'starting' : 'offline',
              publicHost: srv.address || null,
              region: srv.region || provider.displayName,
              javaPort: srv.javaPort || 25565,
              bedrockPort: srv.bedrockPort || 19132,
              onlinePlayers: srv.playersOnline ?? 0,
              maxPlayers: srv.playersMax ?? 20,
              geyserEnabled: Boolean(srv.bedrockPort),
              floodgateEnabled: Boolean(srv.bedrockPort),
            });
          }
        } catch {
          // Non-fatal: omit failing external provider from public listing
        }
      }
      publicExternalCache = { fetchedAt: Date.now(), servers: collected };
      externalServers = collected;
    }

    const visibleLocalServers =
      externalServers.length > 0
        ? localServers.filter((srv) => srv.status !== 'node_disconnected')
        : localServers;

    res.json({ servers: [...externalServers, ...visibleLocalServers] });
  });

  // --- Firebase Google Sign-In Session Exchange (Cryptographically verified RS256 ID token) ---
  router.post('/auth/firebase', async (req: Request, res: Response) => {
    const ip = getClientIp(req);
    const rate = authRateLimiter.check(`fb:${ip}`);
    if (!rate.allowed) {
      res.status(429).json({ error: `Too many sign-in attempts. Retry in ${rate.retryAfterSeconds}s.` });
      return;
    }

    const idToken = typeof req.body?.idToken === 'string' ? req.body.idToken.trim() : '';
    if (!idToken || idToken.length > 8192) {
      res.status(400).json({ error: 'Firebase ID token is required.' });
      return;
    }

    try {
      const claims = await verifyFirebaseIdToken(idToken);
      const bootstrappedOwnerEmail = (process.env.MINECLOUD_OWNER_EMAIL || 'gargrinki2185@gmail.com')
        .trim()
        .toLowerCase();

      const allUsers = db.listUsers();
      let matchedUser = allUsers.find((u) => u.email.toLowerCase() === claims.email) || null;

      if (!matchedUser && claims.email === bootstrappedOwnerEmail) {
        const existingOwner = allUsers.find((u) => u.role === 'SUPER_ADMIN');
        if (existingOwner) {
          matchedUser = existingOwner;
        } else {
          const safeUsername = claims.name.replace(/[^a-zA-Z0-9_.-]/g, '').slice(0, 24) || 'minecloud_owner';
          const randomSecret = `Fb!${crypto.randomBytes(24).toString('hex')}9`;
          matchedUser = db.createInitialSuperAdmin({
            username: safeUsername.length >= 3 ? safeUsername : 'minecloud_owner',
            email: claims.email,
            password: randomSecret,
          });
        }
      }

      if (!matchedUser) {
        db.recordAudit({
          actorId: null,
          actorName: claims.email,
          actorRole: 'NONE',
          ipAddress: ip,
          action: 'auth.firebase_denied',
          target: claims.email,
          status: 'denied',
          details: 'Unauthorized Firebase user attempted to access owner/operator control plane.',
        });
        res.status(403).json({
          error: 'This Google account is not authorized as the MineCloud owner or an invited operator.',
        });
        return;
      }

      const session = db.createSession(matchedUser.id, ip, String(req.headers['user-agent'] || 'firebase-web'));
      db.recordAudit({
        actorId: matchedUser.id,
        actorName: matchedUser.username,
        actorRole: matchedUser.role,
        ipAddress: ip,
        action: 'auth.firebase_login',
        target: claims.email,
        status: 'success',
        details: 'Verified Firebase Auth ID token and issued control-plane session.',
      });

      res.json({
        user: matchedUser,
        token: session.token,
        expiresAt: session.expiresAt,
      });
    } catch (err) {
      res.status(401).json({
        error: err instanceof Error ? err.message : 'Firebase authentication verification failed.',
      });
    }
  });

  // --- One-Time First-Run Super Admin Setup (permanently locked after first owner) ---
  router.post('/auth/setup', (req: Request, res: Response) => {
    const ip = getClientIp(req);
    const rate = authRateLimiter.check(`setup:${ip}`);
    if (!rate.allowed) {
      res.status(429).json({ error: `Too many setup attempts. Retry in ${rate.retryAfterSeconds}s.` });
      return;
    }

    if (db.hasSuperAdmin()) {
      db.recordAudit({
        actorId: null,
        actorName: 'anonymous',
        actorRole: 'NONE',
        ipAddress: ip,
        action: 'auth.setup_blocked',
        target: 'super_admin',
        status: 'denied',
        details: 'Blocked attempt to call initial owner setup after owner was already initialized.',
      });
      res.status(403).json({ error: 'Super Admin owner account is already initialized. Public owner registration is disabled.' });
      return;
    }

    const { username, email, password } = req.body ?? {};
    if (typeof username !== 'string' || username.trim().length < 3 || username.trim().length > 32 || !/^[a-zA-Z0-9_.-]+$/.test(username.trim())) {
      res.status(400).json({ error: 'Username must be 3-32 characters using letters, numbers, dots, underscores, or hyphens.' });
      return;
    }
    if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      res.status(400).json({ error: 'Please enter a valid owner email address.' });
      return;
    }
    const pwCheck = validatePasswordStrength(String(password ?? ''));
    if (!pwCheck.valid) {
      res.status(400).json({ error: pwCheck.reason });
      return;
    }

    try {
      const user = db.createInitialSuperAdmin({ username, email, password });
      const session = db.createSession(user.id, ip, String(req.headers['user-agent'] || 'unknown'));
      db.recordAudit({
        actorId: user.id,
        actorName: user.username,
        actorRole: user.role,
        ipAddress: ip,
        action: 'auth.owner_initialized',
        target: user.email,
        status: 'success',
        details: 'First-time Super Admin owner account created and setup endpoint permanently locked.',
      });
      res.status(201).json({
        user,
        token: session.token,
        expiresAt: session.expiresAt,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Setup failed.';
      if (msg === 'OWNER_ALREADY_INITIALIZED') {
        res.status(403).json({ error: 'Super Admin owner account is already initialized.' });
        return;
      }
      res.status(400).json({ error: 'Could not initialize owner account.' });
    }
  });

  // --- Sign In ---
  router.post('/auth/login', (req: Request, res: Response) => {
    const ip = getClientIp(req);
    const { identifier, password } = req.body ?? {};
    const idStr = typeof identifier === 'string' ? identifier.trim() : '';
    const pwStr = typeof password === 'string' ? password : '';

    const rate = authRateLimiter.check(`login:${ip}:${idStr.toLowerCase()}`);
    if (!rate.allowed) {
      db.recordAudit({
        actorId: null,
        actorName: idStr || 'unknown',
        actorRole: 'NONE',
        ipAddress: ip,
        action: 'auth.login_rate_limited',
        target: idStr || 'unknown',
        status: 'denied',
        details: 'Too many failed sign-in attempts.',
      });
      res.status(429).json({ error: `Too many login attempts. Retry in ${rate.retryAfterSeconds}s.` });
      return;
    }

    if (!idStr || !pwStr) {
      res.status(400).json({ error: 'Email or username and password are required.' });
      return;
    }

    const user = db.authenticateUser(idStr, pwStr);
    if (!user) {
      db.recordAudit({
        actorId: null,
        actorName: idStr,
        actorRole: 'NONE',
        ipAddress: ip,
        action: 'auth.login_failed',
        target: idStr,
        status: 'denied',
        details: 'Invalid username/email or password.',
      });
      res.status(401).json({ error: 'Invalid credentials.' });
      return;
    }

    authRateLimiter.reset(`login:${ip}:${idStr.toLowerCase()}`);
    const session = db.createSession(user.id, ip, String(req.headers['user-agent'] || 'unknown'));
    db.recordAudit({
      actorId: user.id,
      actorName: user.username,
      actorRole: user.role,
      ipAddress: ip,
      action: 'auth.login',
      target: user.email,
      status: 'success',
      details: 'Authenticated session started.',
    });

    res.json({
      user,
      token: session.token,
      expiresAt: session.expiresAt,
    });
  });

  // --- Auth Middleware for all subsequent endpoints ---
  const requireAuth = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const authHeader = String(req.headers.authorization || '');
    const match = /^Bearer\s+([a-f0-9]{64})$/i.exec(authHeader.trim());
    if (!match) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const token = match[1];
    const user = db.getSessionUser(token);
    if (!user) {
      res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
      return;
    }
    req.user = user;
    req.sessionToken = token;
    next();
  };

  const requireRole = (roles: UserRole[]) => (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user || !roles.includes(req.user.role)) {
      db.recordAudit({
        actorId: req.user?.id ?? null,
        actorName: req.user?.username ?? 'unknown',
        actorRole: req.user?.role ?? 'NONE',
        ipAddress: getClientIp(req),
        action: 'rbac.denied',
        target: `${req.method} ${req.path}`,
        status: 'denied',
        details: `Requires one of: ${roles.join(', ')}.`,
      });
      res.status(403).json({ error: 'Insufficient permissions for this action.' });
      return;
    }
    next();
  };

  router.use(requireAuth);

  router.get('/auth/me', (req: AuthenticatedRequest, res: Response) => {
    res.json({ user: req.user });
  });

  router.post('/auth/logout', (req: AuthenticatedRequest, res: Response) => {
    if (req.sessionToken) {
      db.revokeSession(req.sessionToken);
    }
    db.recordAudit({
      actorId: req.user!.id,
      actorName: req.user!.username,
      actorRole: req.user!.role,
      ipAddress: getClientIp(req),
      action: 'auth.logout',
      target: req.user!.email,
      status: 'success',
      details: 'Session revoked.',
    });
    res.json({ ok: true });
  });

  // --- Overview & Real Monitoring ---
  router.get('/monitoring/overview', (_req: AuthenticatedRequest, res: Response) => {
    const servers = db.listServers();
    const nodes = db.listNodes();
    const onlineNodes = nodes.filter((n) => hub.isNodeOnline(n.id));

    let totalOnlinePlayers: number | null = onlineNodes.length > 0 ? 0 : null;
    const serverSummaries = servers.map((srv) => {
      const telemetry = hub.getServerTelemetry(srv.id);
      if (telemetry.onlinePlayers !== null && totalOnlinePlayers !== null) {
        totalOnlinePlayers += telemetry.onlinePlayers;
      }
      return {
        ...srv,
        nodeOnline: hub.isNodeOnline(srv.nodeId),
        workspaceDiskBytes: files.getWorkspaceDiskUsageBytes(srv.id),
        telemetry,
      };
    });

    res.json({
      controlPlane: getControlPlaneMetrics(),
      nodesCount: nodes.length,
      onlineNodesCount: onlineNodes.length,
      serversCount: servers.length,
      onlineServersCount: serverSummaries.filter((s) => s.status === 'online').length,
      totalOnlinePlayers,
      servers: serverSummaries,
      nodes,
      environmentCapabilities: {
        javaRuntimeInWebContainer: false,
        githubCliConnected: false,
        freeIndiaComputeProvisioned: onlineNodes.some((n) => /india|mumbai|hyderabad/i.test(n.region)),
      },
    });
  });

  // --- Servers CRUD & Power Controls ---
  router.get('/servers', (_req: AuthenticatedRequest, res: Response) => {
    const servers = db.listServers().map((srv) => ({
      ...srv,
      nodeOnline: hub.isNodeOnline(srv.nodeId),
      workspaceDiskBytes: files.getWorkspaceDiskUsageBytes(srv.id),
      telemetry: hub.getServerTelemetry(srv.id),
    }));
    res.json({ servers, supportedVersions: SUPPORTED_MC_VERSIONS });
  });

  router.post('/servers', requireRole(['SUPER_ADMIN', 'ADMIN']), (req: AuthenticatedRequest, res: Response) => {
    const body = req.body ?? {};
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (name.length < 2 || name.length > 48) {
      res.status(400).json({ error: 'Server name must be between 2 and 48 characters.' });
      return;
    }

    const edition: ServerEdition = ['crossplay', 'java', 'bedrock'].includes(body.edition)
      ? body.edition
      : 'crossplay';
    const software: ServerSoftware =
      edition === 'bedrock'
        ? 'bedrock_dedicated'
        : ['paper', 'purpur'].includes(body.software)
        ? body.software
        : 'paper';
    const mcVersion = SUPPORTED_MC_VERSIONS.includes(body.mcVersion) ? body.mcVersion : SUPPORTED_MC_VERSIONS[0];

    let nodeId: string | null = null;
    if (typeof body.nodeId === 'string' && body.nodeId.trim()) {
      const node = db.getNode(body.nodeId.trim());
      if (!node) {
        res.status(400).json({ error: 'Selected hosting node does not exist.' });
        return;
      }
      nodeId = node.id;
    }

    const memoryMb = Math.min(Math.max(Number(body.memoryMb) || 4096, 1024), 32768);
    const maxPlayers = Math.min(Math.max(Number(body.maxPlayers) || 20, 1), 500);
    const javaPort = Math.min(Math.max(Number(body.javaPort) || 25565, 1024), 65535);
    const bedrockPort = Math.min(Math.max(Number(body.bedrockPort) || 19132, 1024), 65535);

    const settings: ServerSettings = {
      ...DEFAULT_SETTINGS,
      motd: typeof body.motd === 'string' && body.motd.trim() ? body.motd.trim().slice(0, 120) : `MineCloud — ${name}`,
      maxPlayers,
      memoryMb,
      javaPort,
      bedrockPort,
      gamemode: ['survival', 'creative', 'adventure', 'spectator'].includes(body.gamemode) ? body.gamemode : 'survival',
      difficulty: ['peaceful', 'easy', 'normal', 'hard'].includes(body.difficulty) ? body.difficulty : 'normal',
      geyserEnabled: edition === 'crossplay' ? true : Boolean(body.geyserEnabled),
      floodgateEnabled: edition === 'crossplay' ? true : Boolean(body.floodgateEnabled),
      viaVersionEnabled: edition !== 'bedrock' && body.viaVersionEnabled !== false,
      viaBackwardsEnabled: edition !== 'bedrock' && Boolean(body.viaBackwardsEnabled),
    };

    const server = db.createServer({ name, edition, software, mcVersion, nodeId, settings });
    files.initializeServerWorkspace(server, []);

    // Queue core crossplay plugins honestly (never mark installed until node verifies JAR)
    const autoQueueSlugs: string[] = [];
    if (server.software !== 'bedrock_dedicated') {
      if (settings.geyserEnabled) autoQueueSlugs.push('geyser-spigot');
      if (settings.floodgateEnabled) autoQueueSlugs.push('floodgate');
      if (settings.viaVersionEnabled) autoQueueSlugs.push('viaversion');
      if (settings.viaBackwardsEnabled) autoQueueSlugs.push('viabackwards');
    }

    const nodeOnline = hub.isNodeOnline(nodeId);
    for (const slug of autoQueueSlugs) {
      const cat = findCatalogPlugin(slug);
      if (!cat) continue;
      const compatible = isVersionCompatible(mcVersion, cat.minMcVersion, cat.maxMcVersion);
      db.upsertServerPlugin({
        serverId: server.id,
        pluginSlug: cat.slug,
        pluginName: cat.name,
        version: cat.latestVersion,
        sourceName: cat.trustedSource,
        downloadUrl: cat.downloadUrl,
        status: !compatible ? 'incompatible' : nodeOnline ? 'installing' : 'queued_awaiting_node',
        statusMessage: !compatible
          ? `Requires Minecraft ${cat.minMcVersion}–${cat.maxMcVersion}.`
          : nodeOnline
          ? 'Dispatched to connected node for download & verification.'
          : 'Queued in server manifest. Will download & verify when a dedicated Node Agent connects.',
      });
      if (compatible && nodeOnline) {
        hub.dispatchToNode(nodeId, {
          type: 'plugin:install',
          serverId: server.id,
          pluginSlug: cat.slug,
          downloadUrl: cat.downloadUrl,
          version: cat.latestVersion,
        });
      }
    }

    hub.appendConsoleLine(
      server.id,
      'SYSTEM',
      nodeOnline
        ? `Server "${server.name}" created (${server.software} ${server.mcVersion}) on node ${nodeId}.`
        : `Server "${server.name}" workspace initialized (${server.software} ${server.mcVersion}). Waiting for dedicated MineCloud Node Agent.`
    );

    db.recordAudit({
      actorId: req.user!.id,
      actorName: req.user!.username,
      actorRole: req.user!.role,
      ipAddress: getClientIp(req),
      action: 'server.create',
      target: server.id,
      status: 'success',
      details: `Created ${edition} server "${server.name}" (${software} ${mcVersion}).`,
    });

    res.status(201).json({
      server: {
        ...server,
        nodeOnline,
        workspaceDiskBytes: files.getWorkspaceDiskUsageBytes(server.id),
        telemetry: hub.getServerTelemetry(server.id),
      },
    });
  });

  router.get('/servers/:serverId', (req: AuthenticatedRequest, res: Response) => {
    const server = db.getServer(String(req.params.serverId));
    if (!server) {
      res.status(404).json({ error: 'Server not found.' });
      return;
    }
    const node = server.nodeId ? db.getNode(server.nodeId) : null;
    res.json({
      server: {
        ...server,
        node,
        nodeOnline: hub.isNodeOnline(server.nodeId),
        workspaceDiskBytes: files.getWorkspaceDiskUsageBytes(server.id),
        telemetry: hub.getServerTelemetry(server.id),
      },
      plugins: db.listServerPlugins(server.id),
      players: db.listPlayerPermissions(server.id),
      backups: db.listBackups(server.id),
      consoleHistory: hub.getConsoleHistory(server.id),
      supportedVersions: SUPPORTED_MC_VERSIONS,
    });
  });

  // --- Power actions (Start, Stop, Restart) ---
  router.post(
    '/servers/:serverId/power',
    requireRole(['SUPER_ADMIN', 'ADMIN', 'OPERATOR']),
    (req: AuthenticatedRequest, res: Response) => {
      const server = db.getServer(String(req.params.serverId));
      if (!server) {
        res.status(404).json({ error: 'Server not found.' });
        return;
      }
      const action = String(req.body?.action || '');
      if (!['start', 'stop', 'restart'].includes(action)) {
        res.status(400).json({ error: 'Action must be start, stop, or restart.' });
        return;
      }

      const dispatch = hub.dispatchToNode(server.nodeId, {
        type: `server:${action}`,
        serverId: server.id,
        serverConfig: {
          name: server.name,
          software: server.software,
          mcVersion: server.mcVersion,
          settings: server.settings,
          plugins: db.listServerPlugins(server.id),
        },
      });

      if (!dispatch.sent) {
        hub.appendConsoleLine(server.id, 'WARN', `Power "${action}" skipped: ${dispatch.reason}`);
        db.recordAudit({
          actorId: req.user!.id,
          actorName: req.user!.username,
          actorRole: req.user!.role,
          ipAddress: getClientIp(req),
          action: `server.${action}`,
          target: server.id,
          status: 'error',
          details: dispatch.reason || 'Node offline.',
        });
        res.status(503).json({
          error: dispatch.reason,
          nodeOnline: false,
        });
        return;
      }

      const nextStatus = action === 'stop' ? 'stopping' : 'starting';
      db.updateServer(server.id, { status: nextStatus });
      hub.appendConsoleLine(server.id, 'SYSTEM', `Dispatched "${action}" command to node ${server.nodeId}.`);
      db.recordAudit({
        actorId: req.user!.id,
        actorName: req.user!.username,
        actorRole: req.user!.role,
        ipAddress: getClientIp(req),
        action: `server.${action}`,
        target: server.id,
        status: 'success',
        details: `Sent ${action} command to node ${server.nodeId}.`,
      });
      res.json({ ok: true, status: nextStatus });
    }
  );

  // --- Send Console Command ---
  router.post(
    '/servers/:serverId/console',
    requireRole(['SUPER_ADMIN', 'ADMIN', 'OPERATOR']),
    (req: AuthenticatedRequest, res: Response) => {
      const server = db.getServer(String(req.params.serverId));
      if (!server) {
        res.status(404).json({ error: 'Server not found.' });
        return;
      }
      const command = typeof req.body?.command === 'string' ? req.body.command.trim() : '';
      if (!command || command.length > 500) {
        res.status(400).json({ error: 'Command must be 1–500 characters.' });
        return;
      }
      const dispatch = hub.dispatchToNode(server.nodeId, {
        type: 'server:command',
        serverId: server.id,
        command,
      });
      if (!dispatch.sent) {
        hub.appendConsoleLine(server.id, 'WARN', `Cannot send command "/${command}": ${dispatch.reason}`);
        res.status(503).json({ error: dispatch.reason });
        return;
      }
      hub.appendConsoleLine(server.id, 'INFO', `> ${command}`);
      db.recordAudit({
        actorId: req.user!.id,
        actorName: req.user!.username,
        actorRole: req.user!.role,
        ipAddress: getClientIp(req),
        action: 'server.console_command',
        target: server.id,
        status: 'success',
        details: `Executed console command: ${command.slice(0, 120)}`,
      });
      res.json({ ok: true });
    }
  );

  // --- Update Server Version, Node Assignment & Settings ---
  router.patch(
    '/servers/:serverId/settings',
    requireRole(['SUPER_ADMIN', 'ADMIN']),
    (req: AuthenticatedRequest, res: Response) => {
      const server = db.getServer(String(req.params.serverId));
      if (!server) {
        res.status(404).json({ error: 'Server not found.' });
        return;
      }
      const body = req.body ?? {};
      const nextMcVersion =
        typeof body.mcVersion === 'string' && SUPPORTED_MC_VERSIONS.includes(body.mcVersion as (typeof SUPPORTED_MC_VERSIONS)[number])
          ? body.mcVersion
          : server.mcVersion;

      let nextNodeId = server.nodeId;
      if (body.nodeId !== undefined) {
        if (body.nodeId === null || body.nodeId === '') {
          nextNodeId = null;
        } else {
          const foundNode = db.getNode(String(body.nodeId));
          if (!foundNode) {
            res.status(400).json({ error: 'Selected hosting node not found.' });
            return;
          }
          nextNodeId = foundNode.id;
        }
      }

      const incoming = body.settings ?? {};
      const mergedSettings: ServerSettings = {
        ...server.settings,
        motd: typeof incoming.motd === 'string' ? incoming.motd.slice(0, 120) : server.settings.motd,
        maxPlayers:
          incoming.maxPlayers != null ? Math.min(Math.max(Number(incoming.maxPlayers), 1), 500) : server.settings.maxPlayers,
        gamemode: ['survival', 'creative', 'adventure', 'spectator'].includes(incoming.gamemode)
          ? incoming.gamemode
          : server.settings.gamemode,
        difficulty: ['peaceful', 'easy', 'normal', 'hard'].includes(incoming.difficulty)
          ? incoming.difficulty
          : server.settings.difficulty,
        pvp: typeof incoming.pvp === 'boolean' ? incoming.pvp : server.settings.pvp,
        onlineMode: typeof incoming.onlineMode === 'boolean' ? incoming.onlineMode : server.settings.onlineMode,
        whitelist: typeof incoming.whitelist === 'boolean' ? incoming.whitelist : server.settings.whitelist,
        allowFlight: typeof incoming.allowFlight === 'boolean' ? incoming.allowFlight : server.settings.allowFlight,
        viewDistance:
          incoming.viewDistance != null
            ? Math.min(Math.max(Number(incoming.viewDistance), 3), 24)
            : server.settings.viewDistance,
        simulationDistance:
          incoming.simulationDistance != null
            ? Math.min(Math.max(Number(incoming.simulationDistance), 3), 16)
            : server.settings.simulationDistance,
        spawnProtection:
          incoming.spawnProtection != null
            ? Math.min(Math.max(Number(incoming.spawnProtection), 0), 128)
            : server.settings.spawnProtection,
        javaPort:
          incoming.javaPort != null ? Math.min(Math.max(Number(incoming.javaPort), 1024), 65535) : server.settings.javaPort,
        bedrockPort:
          incoming.bedrockPort != null
            ? Math.min(Math.max(Number(incoming.bedrockPort), 1024), 65535)
            : server.settings.bedrockPort,
        memoryMb:
          incoming.memoryMb != null ? Math.min(Math.max(Number(incoming.memoryMb), 1024), 32768) : server.settings.memoryMb,
        geyserEnabled:
          typeof incoming.geyserEnabled === 'boolean' ? incoming.geyserEnabled : server.settings.geyserEnabled,
        floodgateEnabled:
          typeof incoming.floodgateEnabled === 'boolean' ? incoming.floodgateEnabled : server.settings.floodgateEnabled,
        viaVersionEnabled:
          typeof incoming.viaVersionEnabled === 'boolean' ? incoming.viaVersionEnabled : server.settings.viaVersionEnabled,
        viaBackwardsEnabled:
          typeof incoming.viaBackwardsEnabled === 'boolean'
            ? incoming.viaBackwardsEnabled
            : server.settings.viaBackwardsEnabled,
        autoRestartOnCrash:
          typeof incoming.autoRestartOnCrash === 'boolean'
            ? incoming.autoRestartOnCrash
            : server.settings.autoRestartOnCrash,
        autoBackupIntervalHours:
          incoming.autoBackupIntervalHours != null
            ? Math.min(Math.max(Number(incoming.autoBackupIntervalHours), 0), 168)
            : server.settings.autoBackupIntervalHours,
      };

      const updated = db.updateServer(server.id, {
        name: typeof body.name === 'string' && body.name.trim().length >= 2 ? body.name.trim().slice(0, 48) : server.name,
        mcVersion: nextMcVersion,
        nodeId: nextNodeId,
        status: nextNodeId && hub.isNodeOnline(nextNodeId) ? (server.status === 'node_disconnected' ? 'offline' : server.status) : 'node_disconnected',
        settings: mergedSettings,
      })!;

      files.syncServerConfigFiles(updated);

      // Re-evaluate plugin version compatibility if Minecraft version changed
      if (nextMcVersion !== server.mcVersion) {
        for (const p of db.listServerPlugins(server.id)) {
          const cat = findCatalogPlugin(p.pluginSlug);
          if (!cat) continue;
          const compatible = isVersionCompatible(nextMcVersion, cat.minMcVersion, cat.maxMcVersion);
          if (!compatible) {
            db.upsertServerPlugin({
              ...p,
              status: 'incompatible',
              statusMessage: `Incompatible with Minecraft ${nextMcVersion} (supports ${cat.minMcVersion}–${cat.maxMcVersion}).`,
            });
          }
        }
      }

      hub.dispatchToNode(updated.nodeId, {
        type: 'server:sync_settings',
        serverId: updated.id,
        mcVersion: updated.mcVersion,
        settings: updated.settings,
      });

      db.recordAudit({
        actorId: req.user!.id,
        actorName: req.user!.username,
        actorRole: req.user!.role,
        ipAddress: getClientIp(req),
        action: 'server.settings_update',
        target: updated.id,
        status: 'success',
        details: `Updated settings (MC ${updated.mcVersion}, RAM ${updated.settings.memoryMb}MB, maxPlayers ${updated.settings.maxPlayers}).`,
      });

      res.json({ server: updated, plugins: db.listServerPlugins(updated.id) });
    }
  );

  // --- Delete Server (requires explicit confirmation string matching server name) ---
  router.delete(
    '/servers/:serverId',
    requireRole(['SUPER_ADMIN', 'ADMIN']),
    (req: AuthenticatedRequest, res: Response) => {
      const server = db.getServer(String(req.params.serverId));
      if (!server) {
        res.status(404).json({ error: 'Server not found.' });
        return;
      }
      const confirmName = typeof req.body?.confirmName === 'string' ? req.body.confirmName.trim() : '';
      if (confirmName !== server.name) {
        res.status(400).json({ error: `Type exact server name "${server.name}" to confirm permanent deletion.` });
        return;
      }

      hub.dispatchToNode(server.nodeId, { type: 'server:delete', serverId: server.id });
      files.deleteServerWorkspace(server.id);
      db.deleteServer(server.id);

      db.recordAudit({
        actorId: req.user!.id,
        actorName: req.user!.username,
        actorRole: req.user!.role,
        ipAddress: getClientIp(req),
        action: 'server.delete',
        target: server.id,
        status: 'success',
        details: `Permanently deleted server "${server.name}" and its workspace/backups.`,
      });
      res.json({ ok: true });
    }
  );

  // --- Plugin Marketplace & Server Plugin Actions ---
  router.get('/plugins/catalog', (req: AuthenticatedRequest, res: Response) => {
    const q = String(req.query.q || '').trim().toLowerCase();
    const category = String(req.query.category || '').trim();
    const mcVersion = String(req.query.mcVersion || '').trim();

    let items = PLUGIN_CATALOG.map((plugin) => ({
      ...plugin,
      compatible: mcVersion ? isVersionCompatible(mcVersion, plugin.minMcVersion, plugin.maxMcVersion) : true,
    }));

    if (q) {
      items = items.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.summary.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          p.slug.toLowerCase().includes(q)
      );
    }
    if (category && category !== 'All') {
      items = items.filter((p) => p.category === category);
    }

    const categories = ['All', ...Array.from(new Set(PLUGIN_CATALOG.map((p) => p.category)))];
    res.json({ plugins: items, categories });
  });

  router.post(
    '/servers/:serverId/plugins',
    requireRole(['SUPER_ADMIN', 'ADMIN', 'OPERATOR']),
    (req: AuthenticatedRequest, res: Response) => {
      const server = db.getServer(String(req.params.serverId));
      if (!server) {
        res.status(404).json({ error: 'Server not found.' });
        return;
      }
      if (server.software === 'bedrock_dedicated') {
        res.status(400).json({ error: 'Bukkit/Spigot/Paper plugins require Paper or Purpur software (use Crossplay mode for Bedrock players).' });
        return;
      }

      const slug = String(req.body?.pluginSlug || '').trim();
      const catalogPlugin = findCatalogPlugin(slug);
      if (!catalogPlugin) {
        res.status(404).json({ error: 'Plugin not found in trusted catalog.' });
        return;
      }
      if (!catalogPlugin.supportedSoftware.includes(server.software)) {
        res.status(400).json({ error: `${catalogPlugin.name} does not support ${server.software}.` });
        return;
      }
      if (!isVersionCompatible(server.mcVersion, catalogPlugin.minMcVersion, catalogPlugin.maxMcVersion)) {
        res.status(400).json({
          error: `${catalogPlugin.name} supports Minecraft ${catalogPlugin.minMcVersion}–${catalogPlugin.maxMcVersion}, which is incompatible with this server (${server.mcVersion}).`,
        });
        return;
      }

      const nodeOnline = hub.isNodeOnline(server.nodeId);
      const record = db.upsertServerPlugin({
        serverId: server.id,
        pluginSlug: catalogPlugin.slug,
        pluginName: catalogPlugin.name,
        version: catalogPlugin.latestVersion,
        sourceName: catalogPlugin.trustedSource,
        downloadUrl: catalogPlugin.downloadUrl,
        status: nodeOnline ? 'installing' : 'queued_awaiting_node',
        statusMessage: nodeOnline
          ? `Dispatched download from ${catalogPlugin.trustedSource} to node ${server.nodeId}. Awaiting JAR confirmation.`
          : 'Not yet installed: Node is offline. Saved to server plugin manifest and queued until a real Minecraft node connects and confirms installation.',
        installedAt: null,
      });

      if (nodeOnline) {
        hub.dispatchToNode(server.nodeId, {
          type: 'plugin:install',
          serverId: server.id,
          pluginSlug: catalogPlugin.slug,
          downloadUrl: catalogPlugin.downloadUrl,
          version: catalogPlugin.latestVersion,
        });
      }

      db.recordAudit({
        actorId: req.user!.id,
        actorName: req.user!.username,
        actorRole: req.user!.role,
        ipAddress: getClientIp(req),
        action: 'plugin.install_request',
        target: `${server.id}:${catalogPlugin.slug}`,
        status: 'success',
        details: nodeOnline
          ? `Dispatched ${catalogPlugin.name} ${catalogPlugin.latestVersion} install to node ${server.nodeId}.`
          : `Queued ${catalogPlugin.name} ${catalogPlugin.latestVersion} (node offline — not marked installed).`,
      });

      res.status(202).json({ plugin: record, nodeOnline });
    }
  );

  router.delete(
    '/servers/:serverId/plugins/:slug',
    requireRole(['SUPER_ADMIN', 'ADMIN', 'OPERATOR']),
    (req: AuthenticatedRequest, res: Response) => {
      const server = db.getServer(String(req.params.serverId));
      if (!server) {
        res.status(404).json({ error: 'Server not found.' });
        return;
      }
      const slug = String(req.params.slug);
      db.removeServerPlugin(server.id, slug);
      hub.dispatchToNode(server.nodeId, {
        type: 'plugin:remove',
        serverId: server.id,
        pluginSlug: slug,
      });
      db.recordAudit({
        actorId: req.user!.id,
        actorName: req.user!.username,
        actorRole: req.user!.role,
        ipAddress: getClientIp(req),
        action: 'plugin.remove',
        target: `${server.id}:${slug}`,
        status: 'success',
        details: `Removed plugin ${slug} from server manifest.`,
      });
      res.json({ ok: true });
    }
  );

  // --- File Manager (Isolated per-server workspace with path confinement) ---
  router.get('/servers/:serverId/files', (req: AuthenticatedRequest, res: Response) => {
    const server = db.getServer(String(req.params.serverId));
    if (!server) {
      res.status(404).json({ error: 'Server not found.' });
      return;
    }
    try {
      const subPath = String(req.query.path || '');
      const entries = files.listFiles(server.id, subPath);
      res.json({ path: subPath, entries });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to list files.' });
    }
  });

  router.get('/servers/:serverId/files/content', (req: AuthenticatedRequest, res: Response) => {
    const server = db.getServer(String(req.params.serverId));
    if (!server) {
      res.status(404).json({ error: 'Server not found.' });
      return;
    }
    try {
      const relPath = String(req.query.path || '');
      const data = files.readTextFile(server.id, relPath);
      res.json({ path: relPath, ...data });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to read file.' });
    }
  });

  router.put(
    '/servers/:serverId/files/content',
    requireRole(['SUPER_ADMIN', 'ADMIN', 'OPERATOR']),
    (req: AuthenticatedRequest, res: Response) => {
      const server = db.getServer(String(req.params.serverId));
      if (!server) {
        res.status(404).json({ error: 'Server not found.' });
        return;
      }
      const relPath = String(req.body?.path || '');
      const content = typeof req.body?.content === 'string' ? req.body.content : '';
      try {
        const result = files.writeTextFile(server.id, relPath, content);
        hub.dispatchToNode(server.nodeId, {
          type: 'file:write',
          serverId: server.id,
          relativePath: relPath,
          contentBase64: Buffer.from(content, 'utf8').toString('base64'),
        });
        db.recordAudit({
          actorId: req.user!.id,
          actorName: req.user!.username,
          actorRole: req.user!.role,
          ipAddress: getClientIp(req),
          action: 'file.save',
          target: `${server.id}/${relPath}`,
          status: 'success',
          details: `Saved file (${result.sizeBytes} bytes).`,
        });
        res.json({ ok: true, ...result });
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to save file.' });
      }
    }
  );

  router.post(
    '/servers/:serverId/files/upload',
    requireRole(['SUPER_ADMIN', 'ADMIN', 'OPERATOR']),
    (req: AuthenticatedRequest, res: Response) => {
      const server = db.getServer(String(req.params.serverId));
      if (!server) {
        res.status(404).json({ error: 'Server not found.' });
        return;
      }
      const directory = String(req.body?.directory || '');
      const fileName = String(req.body?.fileName || '');
      const contentBase64 = String(req.body?.contentBase64 || '');
      try {
        const uploaded = files.uploadFile(server.id, directory, fileName, contentBase64);
        hub.dispatchToNode(server.nodeId, {
          type: 'file:write',
          serverId: server.id,
          relativePath: uploaded.relativePath,
          contentBase64,
        });
        db.recordAudit({
          actorId: req.user!.id,
          actorName: req.user!.username,
          actorRole: req.user!.role,
          ipAddress: getClientIp(req),
          action: 'file.upload',
          target: `${server.id}/${uploaded.relativePath}`,
          status: 'success',
          details: `Uploaded file (${uploaded.sizeBytes} bytes).`,
        });
        res.status(201).json({ ok: true, ...uploaded });
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Upload rejected.' });
      }
    }
  );

  router.post(
    '/servers/:serverId/files/mkdir',
    requireRole(['SUPER_ADMIN', 'ADMIN', 'OPERATOR']),
    (req: AuthenticatedRequest, res: Response) => {
      const server = db.getServer(String(req.params.serverId));
      if (!server) {
        res.status(404).json({ error: 'Server not found.' });
        return;
      }
      try {
        const relPath = String(req.body?.path || '');
        files.createDirectory(server.id, relPath);
        res.status(201).json({ ok: true });
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to create folder.' });
      }
    }
  );

  router.delete(
    '/servers/:serverId/files',
    requireRole(['SUPER_ADMIN', 'ADMIN', 'OPERATOR']),
    (req: AuthenticatedRequest, res: Response) => {
      const server = db.getServer(String(req.params.serverId));
      if (!server) {
        res.status(404).json({ error: 'Server not found.' });
        return;
      }
      const relPath = String(req.query.path || '');
      try {
        files.deletePath(server.id, relPath);
        db.recordAudit({
          actorId: req.user!.id,
          actorName: req.user!.username,
          actorRole: req.user!.role,
          ipAddress: getClientIp(req),
          action: 'file.delete',
          target: `${server.id}/${relPath}`,
          status: 'success',
          details: 'Deleted workspace path.',
        });
        res.json({ ok: true });
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to delete path.' });
      }
    }
  );

  // --- Player Management & Permissions ---
  router.post(
    '/servers/:serverId/players',
    requireRole(['SUPER_ADMIN', 'ADMIN', 'OPERATOR']),
    (req: AuthenticatedRequest, res: Response) => {
      const server = db.getServer(String(req.params.serverId));
      if (!server) {
        res.status(404).json({ error: 'Server not found.' });
        return;
      }
      const playerName = String(req.body?.playerName || '').trim();
      if (!/^[a-zA-Z0-9_.*-]{2,32}$/.test(playerName)) {
        res.status(400).json({ error: 'Player name must be 2–32 valid Minecraft username characters (Bedrock Floodgate prefix "." supported).' });
        return;
      }
      const platform = req.body?.platform === 'bedrock' ? 'bedrock' : 'java';
      const listType = ['operator', 'whitelist', 'banned'].includes(req.body?.listType)
        ? (req.body.listType as 'operator' | 'whitelist' | 'banned')
        : 'operator';
      const opLevel = Math.min(Math.max(Number(req.body?.opLevel) || 4, 1), 4);
      const permissionGroup = String(req.body?.permissionGroup || (listType === 'operator' ? 'admin' : 'member')).slice(0, 32);
      const uuidOrXuid =
        typeof req.body?.uuidOrXuid === 'string' && req.body.uuidOrXuid.trim()
          ? req.body.uuidOrXuid.trim().slice(0, 64)
          : platform === 'bedrock'
          ? `xuid-pending-${playerName.replace(/^\./, '')}`
          : `uuid-pending-${playerName}`;
      const reason = typeof req.body?.reason === 'string' ? req.body.reason.slice(0, 160) : null;

      const record = db.upsertPlayerPermission({
        serverId: server.id,
        playerName,
        platform,
        uuidOrXuid,
        listType,
        opLevel,
        permissionGroup,
        reason,
      });

      const allPlayers = db.listPlayerPermissions(server.id);
      files.syncPlayerLists(server.id, allPlayers);
      hub.dispatchToNode(server.nodeId, {
        type: 'players:sync',
        serverId: server.id,
        players: allPlayers,
      });

      db.recordAudit({
        actorId: req.user!.id,
        actorName: req.user!.username,
        actorRole: req.user!.role,
        ipAddress: getClientIp(req),
        action: `player.${listType}_add`,
        target: `${server.id}:${playerName}`,
        status: 'success',
        details: `Added ${platform} player "${playerName}" to ${listType} (group: ${permissionGroup}).`,
      });

      res.status(201).json({ player: record, players: allPlayers });
    }
  );

  router.delete(
    '/servers/:serverId/players/:permissionId',
    requireRole(['SUPER_ADMIN', 'ADMIN', 'OPERATOR']),
    (req: AuthenticatedRequest, res: Response) => {
      const server = db.getServer(String(req.params.serverId));
      if (!server) {
        res.status(404).json({ error: 'Server not found.' });
        return;
      }
      const deleted = db.deletePlayerPermission(server.id, String(req.params.permissionId));
      if (!deleted) {
        res.status(404).json({ error: 'Player entry not found.' });
        return;
      }
      const allPlayers = db.listPlayerPermissions(server.id);
      files.syncPlayerLists(server.id, allPlayers);
      hub.dispatchToNode(server.nodeId, {
        type: 'players:sync',
        serverId: server.id,
        players: allPlayers,
      });
      res.json({ ok: true, players: allPlayers });
    }
  );

  // --- Backups (Real gzipped archives, SHA-256 checksums, download, restore) ---
  router.post(
    '/servers/:serverId/backups',
    requireRole(['SUPER_ADMIN', 'ADMIN', 'OPERATOR']),
    (req: AuthenticatedRequest, res: Response) => {
      const server = db.getServer(String(req.params.serverId));
      if (!server) {
        res.status(404).json({ error: 'Server not found.' });
        return;
      }
      const label =
        typeof req.body?.label === 'string' && req.body.label.trim()
          ? req.body.label.trim().slice(0, 80)
          : `Manual Snapshot`;
      const archive = files.createBackupArchive(server.id);
      const record = db.createBackupRecord({
        id: archive.id,
        serverId: server.id,
        label,
        triggerType: 'manual',
        fileName: archive.fileName,
        sizeBytes: archive.sizeBytes,
        sha256: archive.sha256,
        fileCount: archive.fileCount,
        createdBy: req.user!.username,
      });
      db.recordAudit({
        actorId: req.user!.id,
        actorName: req.user!.username,
        actorRole: req.user!.role,
        ipAddress: getClientIp(req),
        action: 'backup.create',
        target: `${server.id}:${record.id}`,
        status: 'success',
        details: `Created backup "${label}" (${archive.fileCount} files, ${archive.sizeBytes} bytes).`,
      });
      res.status(201).json({ backup: record });
    }
  );

  router.get('/servers/:serverId/backups/:backupId/download', (req: AuthenticatedRequest, res: Response) => {
    const server = db.getServer(String(req.params.serverId));
    if (!server) {
      res.status(404).json({ error: 'Server not found.' });
      return;
    }
    const backup = db.getBackup(server.id, String(req.params.backupId));
    if (!backup) {
      res.status(404).json({ error: 'Backup not found.' });
      return;
    }
    try {
      const archivePath = files.getBackupArchivePath(server.id, backup.fileName);
      res.setHeader('Content-Type', 'application/gzip');
      res.setHeader('Content-Disposition', `attachment; filename="${path.basename(backup.fileName)}"`);
      fs.createReadStream(archivePath).pipe(res);
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Backup archive missing.' });
    }
  });

  router.post(
    '/servers/:serverId/backups/:backupId/restore',
    requireRole(['SUPER_ADMIN', 'ADMIN']),
    (req: AuthenticatedRequest, res: Response) => {
      const server = db.getServer(String(req.params.serverId));
      if (!server) {
        res.status(404).json({ error: 'Server not found.' });
        return;
      }
      const backup = db.getBackup(server.id, String(req.params.backupId));
      if (!backup) {
        res.status(404).json({ error: 'Backup not found.' });
        return;
      }

      try {
        // Automatic pre-restore safety snapshot
        const preArchive = files.createBackupArchive(server.id);
        db.createBackupRecord({
          id: preArchive.id,
          serverId: server.id,
          label: `Pre-Restore Safety Snapshot`,
          triggerType: 'pre_restore',
          fileName: preArchive.fileName,
          sizeBytes: preArchive.sizeBytes,
          sha256: preArchive.sha256,
          fileCount: preArchive.fileCount,
          createdBy: req.user!.username,
        });

        const result = files.restoreBackupArchive(server.id, backup.fileName, backup.sha256);
        db.recordAudit({
          actorId: req.user!.id,
          actorName: req.user!.username,
          actorRole: req.user!.role,
          ipAddress: getClientIp(req),
          action: 'backup.restore',
          target: `${server.id}:${backup.id}`,
          status: 'success',
          details: `Verified SHA-256 and restored ${result.restoredFileCount} files from "${backup.label}".`,
        });
        res.json({ ok: true, restoredFileCount: result.restoredFileCount, backups: db.listBackups(server.id) });
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Restore failed.' });
      }
    }
  );

  router.delete(
    '/servers/:serverId/backups/:backupId',
    requireRole(['SUPER_ADMIN', 'ADMIN']),
    (req: AuthenticatedRequest, res: Response) => {
      const server = db.getServer(String(req.params.serverId));
      if (!server) {
        res.status(404).json({ error: 'Server not found.' });
        return;
      }
      const backup = db.getBackup(server.id, String(req.params.backupId));
      if (!backup) {
        res.status(404).json({ error: 'Backup not found.' });
        return;
      }
      files.deleteBackupArchive(server.id, backup.fileName);
      db.deleteBackupRecord(server.id, backup.id);
      db.recordAudit({
        actorId: req.user!.id,
        actorName: req.user!.username,
        actorRole: req.user!.role,
        ipAddress: getClientIp(req),
        action: 'backup.delete',
        target: `${server.id}:${backup.id}`,
        status: 'success',
        details: `Deleted backup "${backup.label}".`,
      });
      res.json({ ok: true });
    }
  );

  // --- Super Admin Only: Infrastructure Nodes, Users & Audit Logs ---
  router.get('/admin/nodes', requireRole(['SUPER_ADMIN', 'ADMIN']), (_req: AuthenticatedRequest, res: Response) => {
    const nodes = db.listNodes().map((n) => ({
      ...n,
      status: hub.isNodeOnline(n.id) ? 'online' : 'offline',
    }));
    res.json({ nodes, controlPlaneUrl: appUrl });
  });

  router.post('/admin/nodes', requireRole(['SUPER_ADMIN']), (req: AuthenticatedRequest, res: Response) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const region = typeof req.body?.region === 'string' ? req.body.region.trim() : '';
    const provider = typeof req.body?.provider === 'string' ? req.body.provider.trim() : '';
    const publicHost = typeof req.body?.publicHost === 'string' ? req.body.publicHost.trim() : null;

    if (name.length < 2 || name.length > 48) {
      res.status(400).json({ error: 'Node name must be 2–48 characters.' });
      return;
    }
    if (!region || !provider) {
      res.status(400).json({ error: 'Region and provider are required.' });
      return;
    }

    const { node, pairingSecret } = db.createNode({ name, region, provider, publicHost });
    const { wsUrl, installCommand } = buildOneLineInstallCommand(req, node.id, pairingSecret, publicHost);

    db.recordAudit({
      actorId: req.user!.id,
      actorName: req.user!.username,
      actorRole: req.user!.role,
      ipAddress: getClientIp(req),
      action: 'node.register',
      target: node.id,
      status: 'success',
      details: `Registered node "${node.name}" (${provider} · ${region}). Pairing secret issued once.`,
    });

    res.status(201).json({
      node,
      pairingSecret,
      wsUrl,
      installCommand,
    });
  });

  router.post('/admin/nodes/:nodeId/rotate-secret', requireRole(['SUPER_ADMIN']), (req: AuthenticatedRequest, res: Response) => {
    const nodeId = String(req.params.nodeId);
    const existing = db.getNode(nodeId);
    const nextSecret = db.rotateNodeSecret(nodeId);
    if (!nextSecret || !existing) {
      res.status(404).json({ error: 'Node not found.' });
      return;
    }
    hub.disconnectNode(nodeId);
    const { wsUrl, installCommand } = buildOneLineInstallCommand(req, nodeId, nextSecret, existing.publicHost);
    db.recordAudit({
      actorId: req.user!.id,
      actorName: req.user!.username,
      actorRole: req.user!.role,
      ipAddress: getClientIp(req),
      action: 'node.rotate_secret',
      target: nodeId,
      status: 'success',
      details: 'Rotated HMAC node pairing secret and disconnected active socket.',
    });
    res.json({ pairingSecret: nextSecret, wsUrl, installCommand });
  });

  router.delete('/admin/nodes/:nodeId', requireRole(['SUPER_ADMIN']), (req: AuthenticatedRequest, res: Response) => {
    const nodeId = String(req.params.nodeId);
    hub.disconnectNode(nodeId);
    const ok = db.deleteNode(nodeId);
    if (!ok) {
      res.status(404).json({ error: 'Node not found.' });
      return;
    }
    db.recordAudit({
      actorId: req.user!.id,
      actorName: req.user!.username,
      actorRole: req.user!.role,
      ipAddress: getClientIp(req),
      action: 'node.delete',
      target: nodeId,
      status: 'success',
      details: 'Removed hosting node and unbound associated servers.',
    });
    res.json({ ok: true });
  });

  router.get('/admin/users', requireRole(['SUPER_ADMIN']), (_req: AuthenticatedRequest, res: Response) => {
    res.json({ users: db.listUsers() });
  });

  router.post('/admin/users', requireRole(['SUPER_ADMIN']), (req: AuthenticatedRequest, res: Response) => {
    const { username, email, password, role } = req.body ?? {};
    if (typeof username !== 'string' || !/^[a-zA-Z0-9_.-]{3,32}$/.test(username.trim())) {
      res.status(400).json({ error: 'Username must be 3–32 alphanumeric/dot/underscore/hyphen characters.' });
      return;
    }
    if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      res.status(400).json({ error: 'Valid email is required.' });
      return;
    }
    const pwCheck = validatePasswordStrength(String(password ?? ''));
    if (!pwCheck.valid) {
      res.status(400).json({ error: pwCheck.reason });
      return;
    }
    if (!['ADMIN', 'OPERATOR', 'VIEWER'].includes(role)) {
      res.status(400).json({ error: 'Role must be ADMIN, OPERATOR, or VIEWER. Only one SUPER_ADMIN owner can exist.' });
      return;
    }

    try {
      const user = db.createUser({ username, email, password, role });
      db.recordAudit({
        actorId: req.user!.id,
        actorName: req.user!.username,
        actorRole: req.user!.role,
        ipAddress: getClientIp(req),
        action: 'admin.user_create',
        target: user.email,
        status: 'success',
        details: `Created ${role} user "${user.username}".`,
      });
      res.status(201).json({ user });
    } catch {
      res.status(409).json({ error: 'Username or email already exists.' });
    }
  });

  router.delete('/admin/users/:userId', requireRole(['SUPER_ADMIN']), (req: AuthenticatedRequest, res: Response) => {
    const userId = String(req.params.userId);
    const deleted = db.deleteUser(userId);
    if (!deleted) {
      res.status(400).json({ error: 'User not found or cannot delete Super Admin owner account.' });
      return;
    }
    db.recordAudit({
      actorId: req.user!.id,
      actorName: req.user!.username,
      actorRole: req.user!.role,
      ipAddress: getClientIp(req),
      action: 'admin.user_delete',
      target: userId,
      status: 'success',
      details: 'Deleted non-owner user account.',
    });
    res.json({ ok: true });
  });

  router.get('/admin/audit-logs', requireRole(['SUPER_ADMIN', 'ADMIN']), (req: AuthenticatedRequest, res: Response) => {
    const limit = Number(req.query.limit) || 100;
    res.json({ logs: db.listAuditLogs(limit) });
  });

  // =========================================================================
  // PROVIDER-INDEPENDENT HOSTING ADAPTER ROUTES (MODE A — CONNECTED HOSTING)
  // =========================================================================

  router.get('/providers/health', requireAuth, async (_req: AuthenticatedRequest, res: Response) => {
    try {
      const health = await providerRegistry.checkAllHealth();
      res.json({
        ...health,
        discoveryCatalog: PROVIDER_DISCOVERY_CATALOG,
      });
    } catch (err) {
      handleProviderError(res, err);
    }
  });

  router.get('/providers/:providerId/servers', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const provider = providerRegistry.get(String(req.params.providerId) as ProviderId);
    if (!provider) {
      res.status(404).json({ error: 'Unknown hosting provider.' });
      return;
    }
    try {
      const servers = await provider.listServers();
      res.json({ providerId: provider.id, capabilities: provider.capabilities, billingWarning: provider.billingWarning, servers });
    } catch (err) {
      handleProviderError(res, err);
    }
  });

  router.post('/providers/:providerId/servers', requireRole(['SUPER_ADMIN', 'ADMIN']), async (req: AuthenticatedRequest, res: Response) => {
    const provider = providerRegistry.get(String(req.params.providerId) as ProviderId);
    if (!provider) {
      res.status(404).json({ error: 'Unknown hosting provider.' });
      return;
    }
    try {
      const created = await provider.createServer(req.body ?? {});
      db.recordAudit({
        actorId: req.user!.id,
        actorName: req.user!.username,
        actorRole: req.user!.role,
        ipAddress: getClientIp(req),
        action: 'provider.server_create',
        target: `${provider.id}:${created.id}`,
        status: 'success',
        details: `Created server "${created.name}" via ${provider.displayName}.`,
      });
      res.status(201).json({ server: created });
    } catch (err) {
      handleProviderError(res, err);
    }
  });

  router.get('/providers/:providerId/servers/:serverId/status', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const provider = providerRegistry.get(String(req.params.providerId) as ProviderId);
    if (!provider) {
      res.status(404).json({ error: 'Unknown hosting provider.' });
      return;
    }
    try {
      const status = await provider.getServerStatus(String(req.params.serverId));
      res.json({ status });
    } catch (err) {
      handleProviderError(res, err);
    }
  });

  router.get('/providers/:providerId/servers/:serverId/players', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const provider = providerRegistry.get(String(req.params.providerId) as ProviderId);
    if (!provider) {
      res.status(404).json({ error: 'Unknown hosting provider.' });
      return;
    }
    try {
      const players = await provider.getPlayerCount(String(req.params.serverId));
      res.json({ players });
    } catch (err) {
      handleProviderError(res, err);
    }
  });

  router.get('/providers/:providerId/servers/:serverId/console', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const provider = providerRegistry.get(String(req.params.providerId) as ProviderId);
    if (!provider) {
      res.status(404).json({ error: 'Unknown hosting provider.' });
      return;
    }
    try {
      const output = await provider.getConsoleOutput(String(req.params.serverId));
      res.json(output);
    } catch (err) {
      handleProviderError(res, err);
    }
  });

  router.post('/providers/:providerId/servers/:serverId/power', requireRole(['SUPER_ADMIN', 'ADMIN', 'OPERATOR']), async (req: AuthenticatedRequest, res: Response) => {
    const provider = providerRegistry.get(String(req.params.providerId) as ProviderId);
    if (!provider) {
      res.status(404).json({ error: 'Unknown hosting provider.' });
      return;
    }
    const action = String(req.body?.action || '').toLowerCase();
    const serverId = String(req.params.serverId);
    try {
      let result: { message: string };
      if (action === 'start') result = await provider.startServer(serverId);
      else if (action === 'stop') result = await provider.stopServer(serverId);
      else if (action === 'restart') result = await provider.restartServer(serverId);
      else {
        res.status(400).json({ error: 'Action must be start, stop, or restart.' });
        return;
      }
      db.recordAudit({
        actorId: req.user!.id,
        actorName: req.user!.username,
        actorRole: req.user!.role,
        ipAddress: getClientIp(req),
        action: `provider.power_${action}`,
        target: `${provider.id}:${serverId}`,
        status: 'success',
        details: result.message,
      });
      res.json(result);
    } catch (err) {
      handleProviderError(res, err);
    }
  });

  router.post('/providers/:providerId/servers/:serverId/command', requireRole(['SUPER_ADMIN', 'ADMIN', 'OPERATOR']), async (req: AuthenticatedRequest, res: Response) => {
    const provider = providerRegistry.get(String(req.params.providerId) as ProviderId);
    if (!provider) {
      res.status(404).json({ error: 'Unknown hosting provider.' });
      return;
    }
    const command = typeof req.body?.command === 'string' ? req.body.command : '';
    try {
      const result = await provider.sendConsoleCommand(String(req.params.serverId), command);
      db.recordAudit({
        actorId: req.user!.id,
        actorName: req.user!.username,
        actorRole: req.user!.role,
        ipAddress: getClientIp(req),
        action: 'provider.console_command',
        target: `${provider.id}:${String(req.params.serverId)}`,
        status: 'success',
        details: `Command sent: ${command.slice(0, 80)}`,
      });
      res.json(result);
    } catch (err) {
      handleProviderError(res, err);
    }
  });

  router.get('/providers/:providerId/servers/:serverId/files', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const provider = providerRegistry.get(String(req.params.providerId) as ProviderId);
    if (!provider) {
      res.status(404).json({ error: 'Unknown hosting provider.' });
      return;
    }
    try {
      const directory = typeof req.query.directory === 'string' ? req.query.directory : '/';
      const items = await provider.listFiles(String(req.params.serverId), directory);
      res.json({ directory, files: items });
    } catch (err) {
      handleProviderError(res, err);
    }
  });

  router.get('/providers/:providerId/servers/:serverId/files/content', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const provider = providerRegistry.get(String(req.params.providerId) as ProviderId);
    if (!provider) {
      res.status(404).json({ error: 'Unknown hosting provider.' });
      return;
    }
    try {
      const filePath = typeof req.query.path === 'string' ? req.query.path : '';
      const result = await provider.readFile(String(req.params.serverId), filePath);
      res.json(result);
    } catch (err) {
      handleProviderError(res, err);
    }
  });

  router.put('/providers/:providerId/servers/:serverId/files/content', requireRole(['SUPER_ADMIN', 'ADMIN']), async (req: AuthenticatedRequest, res: Response) => {
    const provider = providerRegistry.get(String(req.params.providerId) as ProviderId);
    if (!provider) {
      res.status(404).json({ error: 'Unknown hosting provider.' });
      return;
    }
    try {
      const filePath = typeof req.body?.path === 'string' ? req.body.path : '';
      const content = typeof req.body?.content === 'string' ? req.body.content : '';
      const result = await provider.writeFile(String(req.params.serverId), filePath, content);
      res.json(result);
    } catch (err) {
      handleProviderError(res, err);
    }
  });

  router.get('/providers/:providerId/servers/:serverId/backups', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const provider = providerRegistry.get(String(req.params.providerId) as ProviderId);
    if (!provider) {
      res.status(404).json({ error: 'Unknown hosting provider.' });
      return;
    }
    try {
      const backups = await provider.listBackups(String(req.params.serverId));
      res.json({ backups });
    } catch (err) {
      handleProviderError(res, err);
    }
  });

  router.post('/providers/:providerId/servers/:serverId/backups', requireRole(['SUPER_ADMIN', 'ADMIN', 'OPERATOR']), async (req: AuthenticatedRequest, res: Response) => {
    const provider = providerRegistry.get(String(req.params.providerId) as ProviderId);
    if (!provider) {
      res.status(404).json({ error: 'Unknown hosting provider.' });
      return;
    }
    try {
      const name = typeof req.body?.name === 'string' ? req.body.name : undefined;
      const backup = await provider.createBackup(String(req.params.serverId), name);
      res.status(201).json({ backup });
    } catch (err) {
      handleProviderError(res, err);
    }
  });

  router.post('/providers/:providerId/servers/:serverId/backups/:backupId/restore', requireRole(['SUPER_ADMIN', 'ADMIN']), async (req: AuthenticatedRequest, res: Response) => {
    const provider = providerRegistry.get(String(req.params.providerId) as ProviderId);
    if (!provider) {
      res.status(404).json({ error: 'Unknown hosting provider.' });
      return;
    }
    try {
      const result = await provider.restoreBackup(String(req.params.serverId), String(req.params.backupId));
      res.json(result);
    } catch (err) {
      handleProviderError(res, err);
    }
  });

  return router;
}
