#!/usr/bin/env node
/**
 * MineCloud Dedicated Minecraft Node Agent
 * Runs on any provider-independent Ubuntu/Debian Linux host or home server.
 * Manages real PaperMC + GeyserMC + Floodgate + ViaVersion processes and reports real OS/server telemetry.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import WebSocket from 'ws';

const MINECLOUD_URL = process.env.MINECLOUD_URL || '';
const NODE_ID = process.env.MINECLOUD_NODE_ID || '';
const NODE_SECRET = process.env.MINECLOUD_NODE_SECRET || '';
const SERVERS_ROOT = path.resolve(process.env.MINECLOUD_SERVERS_DIR || './minecloud-servers');
const PUBLIC_HOST = process.env.MINECLOUD_PUBLIC_HOST || null;
const AGENT_VERSION = '1.0.0';

if (!MINECLOUD_URL || !NODE_ID || !NODE_SECRET) {
  console.error('Missing required environment variables: MINECLOUD_URL, MINECLOUD_NODE_ID, MINECLOUD_NODE_SECRET');
  process.exit(1);
}

fs.mkdirSync(SERVERS_ROOT, { recursive: true });

const TRUSTED_PLUGIN_HOSTS = new Set([
  'api.papermc.io',
  'download.geysermc.org',
  'cdn.modrinth.com',
  'hangarcdn.papermc.io',
  'download.luckperms.net',
  'github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'ci.ender.zone',
  'ci.lucko.me',
  'api.extendedclip.com',
]);

function detectJavaVersion() {
  try {
    const out = execFileSync('java', ['-version'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    const first = (out || '').split('\n')[0]?.trim();
    return first || 'Java detected';
  } catch (err) {
    if (err && typeof err.stderr === 'string' && err.stderr.includes('version')) {
      return err.stderr.split('\n')[0].trim();
    }
    return null;
  }
}

function safeServerPath(serverId, relativePath = '') {
  if (!/^srv_[a-f0-9]+$/i.test(serverId)) {
    throw new Error('Invalid server ID');
  }
  const base = path.resolve(SERVERS_ROOT, serverId);
  const resolved = relativePath ? path.resolve(base, relativePath.replace(/^\/+/, '')) : base;
  if (resolved !== base && !resolved.startsWith(base + path.sep)) {
    throw new Error('Blocked path traversal');
  }
  return resolved;
}

function signConnect(nodeId, timestamp, secret) {
  return crypto.createHmac('sha256', secret).update(`${nodeId}:${timestamp}:ws-connect`).digest('hex');
}

function getHostMetrics() {
  const totalRamMb = Math.round(os.totalmem() / (1024 * 1024));
  const freeRamMb = Math.round(os.freemem() / (1024 * 1024));
  const usedRamMb = Math.max(0, totalRamMb - freeRamMb);
  const cpus = os.cpus();
  const load1 = os.loadavg()[0] || 0;
  const usedCpuPercent = Math.min(100, Number(((load1 / Math.max(1, cpus.length)) * 100).toFixed(1)));
  let totalDiskGb = null;
  let usedDiskGb = null;
  try {
    const st = fs.statfsSync(SERVERS_ROOT);
    totalDiskGb = Number(((st.blocks * st.bsize) / 1024 ** 3).toFixed(1));
    const freeGb = (st.bfree * st.bsize) / 1024 ** 3;
    usedDiskGb = Number(Math.max(0, totalDiskGb - freeGb).toFixed(1));
  } catch {
    // statfs unavailable
  }
  return {
    publicHost: PUBLIC_HOST,
    agentVersion: AGENT_VERSION,
    javaVersion: detectJavaVersion(),
    osInfo: `${os.type()} ${os.release()} (${os.arch()})`,
    cpuCores: cpus.length,
    totalRamMb,
    usedRamMb,
    usedCpuPercent,
    totalDiskGb,
    usedDiskGb,
  };
}

/** @type {Map<string, { proc: import('node:child_process').ChildProcess, startedAt: number, players: Set<string>, config: any, crashCount: number, stopping: boolean }>} */
const runningServers = new Map();
/** @type {WebSocket | null} */
let activeSocket = null;

function sendMsg(payload) {
  if (activeSocket && activeSocket.readyState === WebSocket.OPEN) {
    activeSocket.send(JSON.stringify(payload));
  }
}

function logConsole(serverId, level, message) {
  sendMsg({ type: 'server:console', serverId, level, message });
}

async function downloadVerifiedJar(urlString, destPath) {
  const parsed = new URL(urlString);
  if (parsed.protocol !== 'https:' || !TRUSTED_PLUGIN_HOSTS.has(parsed.hostname)) {
    throw new Error(`Untrusted download host blocked: ${parsed.hostname}`);
  }
  const resp = await fetch(urlString, { redirect: 'follow' });
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status} while downloading from ${parsed.hostname}`);
  }
  const finalHost = new URL(resp.url).hostname;
  if (!TRUSTED_PLUGIN_HOSTS.has(finalHost)) {
    throw new Error(`Redirected to untrusted host: ${finalHost}`);
  }
  const arrayBuf = await resp.arrayBuffer();
  const buf = Buffer.from(arrayBuf);
  if (buf.length < 4 || buf[0] !== 0x50 || buf[1] !== 0x4b) {
    throw new Error('Downloaded artifact failed JAR/ZIP magic-byte verification.');
  }
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  fs.writeFileSync(destPath, buf);
  return buf.length;
}

async function ensurePaperJar(serverDir, mcVersion, serverId) {
  const jarPath = path.join(serverDir, `paper-${mcVersion}.jar`);
  if (fs.existsSync(jarPath)) return jarPath;

  logConsole(serverId, 'SYSTEM', `Fetching latest official Paper ${mcVersion} build from api.papermc.io...`);
  const buildsResp = await fetch(`https://api.papermc.io/v2/projects/paper/versions/${encodeURIComponent(mcVersion)}/builds`);
  if (!buildsResp.ok) {
    throw new Error(`PaperMC API returned HTTP ${buildsResp.status} for version ${mcVersion}`);
  }
  const data = await buildsResp.json();
  const latestBuild = data.builds?.[data.builds.length - 1];
  const fileName = latestBuild?.downloads?.application?.name;
  if (!latestBuild || !fileName) {
    throw new Error(`No PaperMC build found for Minecraft ${mcVersion}`);
  }
  const dlUrl = `https://api.papermc.io/v2/projects/paper/versions/${encodeURIComponent(mcVersion)}/builds/${latestBuild.build}/downloads/${fileName}`;
  const bytes = await downloadVerifiedJar(dlUrl, jarPath);
  logConsole(serverId, 'SYSTEM', `Downloaded verified Paper build #${latestBuild.build} (${(bytes / 1048576).toFixed(1)} MB).`);
  return jarPath;
}

function writeServerConfigs(serverDir, serverConfig) {
  fs.mkdirSync(path.join(serverDir, 'plugins'), { recursive: true });
  fs.writeFileSync(path.join(serverDir, 'eula.txt'), 'eula=true\n', 'utf8');
  const s = serverConfig.settings;
  const props = [
    `motd=${s.motd}`,
    `server-port=${s.javaPort}`,
    `max-players=${s.maxPlayers}`,
    `gamemode=${s.gamemode}`,
    `difficulty=${s.difficulty}`,
    `pvp=${s.pvp}`,
    `online-mode=${s.onlineMode}`,
    `white-list=${s.whitelist}`,
    `allow-flight=${s.allowFlight}`,
    `view-distance=${s.viewDistance}`,
    `simulation-distance=${s.simulationDistance}`,
    `spawn-protection=${s.spawnProtection}`,
    '',
  ].join('\n');
  fs.writeFileSync(path.join(serverDir, 'server.properties'), props, 'utf8');
}

async function startMinecraftServer(serverId, serverConfig) {
  if (runningServers.has(serverId)) {
    logConsole(serverId, 'WARN', 'Server process is already running on this node.');
    return;
  }
  const javaVer = detectJavaVersion();
  if (!javaVer) {
    logConsole(serverId, 'ERROR', 'Java runtime not found on node. Install Temurin Java 21 via install.sh.');
    sendMsg({ type: 'server:telemetry', serverId, status: 'offline' });
    return;
  }

  const serverDir = safeServerPath(serverId);
  fs.mkdirSync(serverDir, { recursive: true });
  writeServerConfigs(serverDir, serverConfig);

  try {
    const jarPath = await ensurePaperJar(serverDir, serverConfig.mcVersion, serverId);

    // Install any queued plugins before launch
    for (const plg of serverConfig.plugins || []) {
      const dest = path.join(serverDir, 'plugins', `${plg.pluginSlug}.jar`);
      if (!fs.existsSync(dest) && plg.downloadUrl) {
        try {
          const bytes = await downloadVerifiedJar(plg.downloadUrl, dest);
          sendMsg({
            type: 'plugin:install_result',
            serverId,
            pluginSlug: plg.pluginSlug,
            ok: true,
            message: `Verified JAR downloaded (${(bytes / 1024).toFixed(0)} KB).`,
          });
        } catch (err) {
          sendMsg({
            type: 'plugin:install_result',
            serverId,
            pluginSlug: plg.pluginSlug,
            ok: false,
            message: err instanceof Error ? err.message : 'Download failed',
          });
        }
      }
    }

    const memMb = Math.max(1024, Number(serverConfig.settings?.memoryMb) || 2048);
    const args = [
      `-Xms${Math.min(memMb, 1024)}M`,
      `-Xmx${memMb}M`,
      '-XX:+UseG1GC',
      '-XX:+ParallelRefProcEnabled',
      '-XX:MaxGCPauseMillis=200',
      '-jar',
      path.basename(jarPath),
      '--nogui',
    ];

    logConsole(serverId, 'SYSTEM', `Launching JVM (${javaVer}) with -Xmx${memMb}M...`);
    const proc = spawn('java', args, { cwd: serverDir, stdio: ['pipe', 'pipe', 'pipe'] });
    const entry = {
      proc,
      startedAt: Date.now(),
      players: new Set(),
      config: serverConfig,
      crashCount: 0,
      stopping: false,
    };
    runningServers.set(serverId, entry);

    const handleLine = (rawLine, defaultLevel = 'INFO') => {
      const line = rawLine.trim();
      if (!line) return;
      logConsole(serverId, defaultLevel, line);

      if (/Done \([0-9.]+s\)! For help, type "help"/i.test(line)) {
        sendMsg({
          type: 'server:telemetry',
          serverId,
          status: 'online',
          uptimeSeconds: Math.floor((Date.now() - entry.startedAt) / 1000),
          onlinePlayers: entry.players.size,
          playerNames: Array.from(entry.players),
        });
      }
      const joinMatch = /]: ([A-Za-z0-9_.*-]+) joined the game/.exec(line);
      if (joinMatch) entry.players.add(joinMatch[1]);
      const leftMatch = /]: ([A-Za-z0-9_.*-]+) left the game/.exec(line);
      if (leftMatch) entry.players.delete(leftMatch[1]);
    };

    proc.stdout.on('data', (chunk) => {
      for (const line of chunk.toString('utf8').split(/\r?\n/)) handleLine(line, 'INFO');
    });
    proc.stderr.on('data', (chunk) => {
      for (const line of chunk.toString('utf8').split(/\r?\n/)) handleLine(line, 'ERROR');
    });

    proc.on('exit', (code) => {
      runningServers.delete(serverId);
      if (!entry.stopping && code !== 0) {
        sendMsg({ type: 'server:crashed', serverId, reason: `Paper JVM exited unexpectedly with code ${code}.` });
        if (serverConfig.settings?.autoRestartOnCrash && entry.crashCount < 3) {
          logConsole(serverId, 'WARN', 'Auto-restart enabled: restarting server in 10 seconds...');
          setTimeout(() => startMinecraftServer(serverId, serverConfig), 10_000);
        }
      } else {
        logConsole(serverId, 'SYSTEM', `Server stopped cleanly (exit code ${code}).`);
        sendMsg({ type: 'server:telemetry', serverId, status: 'offline', onlinePlayers: 0, playerNames: [] });
      }
    });
  } catch (err) {
    logConsole(serverId, 'ERROR', `Failed to start server: ${err instanceof Error ? err.message : String(err)}`);
    sendMsg({ type: 'server:telemetry', serverId, status: 'offline' });
  }
}

function stopMinecraftServer(serverId) {
  const entry = runningServers.get(serverId);
  if (!entry) {
    sendMsg({ type: 'server:telemetry', serverId, status: 'offline' });
    return;
  }
  entry.stopping = true;
  entry.proc.stdin?.write('stop\n');
  setTimeout(() => {
    if (runningServers.has(serverId)) {
      entry.proc.kill('SIGTERM');
    }
  }, 20_000);
}

async function handleControlMessage(msg) {
  const type = String(msg.type || '');
  const serverId = typeof msg.serverId === 'string' ? msg.serverId : '';

  if (type === 'server:start' && serverId) {
    await startMinecraftServer(serverId, msg.serverConfig);
  } else if (type === 'server:stop' && serverId) {
    stopMinecraftServer(serverId);
  } else if (type === 'server:restart' && serverId) {
    stopMinecraftServer(serverId);
    setTimeout(() => startMinecraftServer(serverId, msg.serverConfig), 5000);
  } else if (type === 'server:command' && serverId && typeof msg.command === 'string') {
    const entry = runningServers.get(serverId);
    if (entry?.proc.stdin) {
      entry.proc.stdin.write(`${msg.command}\n`);
    } else {
      logConsole(serverId, 'WARN', 'Cannot execute command: server process is not running.');
    }
  } else if (type === 'plugin:install' && serverId && typeof msg.pluginSlug === 'string' && typeof msg.downloadUrl === 'string') {
    try {
      const dest = safeServerPath(serverId, `plugins/${msg.pluginSlug}.jar`);
      const bytes = await downloadVerifiedJar(msg.downloadUrl, dest);
      sendMsg({
        type: 'plugin:install_result',
        serverId,
        pluginSlug: msg.pluginSlug,
        ok: true,
        message: `Installed and verified JAR on node (${(bytes / 1024).toFixed(0)} KB). Restart server to load.`,
      });
    } catch (err) {
      sendMsg({
        type: 'plugin:install_result',
        serverId,
        pluginSlug: msg.pluginSlug,
        ok: false,
        message: err instanceof Error ? err.message : 'Download failed',
      });
    }
  } else if (type === 'plugin:remove' && serverId && typeof msg.pluginSlug === 'string') {
    try {
      const dest = safeServerPath(serverId, `plugins/${msg.pluginSlug}.jar`);
      if (fs.existsSync(dest)) fs.unlinkSync(dest);
    } catch {
      // ignore
    }
  } else if (type === 'file:write' && serverId && typeof msg.relativePath === 'string' && typeof msg.contentBase64 === 'string') {
    try {
      const dest = safeServerPath(serverId, msg.relativePath);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, Buffer.from(msg.contentBase64, 'base64'));
    } catch {
      // ignore invalid path
    }
  }
}

function connect() {
  const timestamp = String(Date.now());
  const signature = signConnect(NODE_ID, timestamp, NODE_SECRET);
  console.log(`[MineCloud Agent] Connecting node ${NODE_ID} to ${MINECLOUD_URL}...`);

  const ws = new WebSocket(MINECLOUD_URL, {
    headers: {
      'x-minecloud-node-id': NODE_ID,
      'x-minecloud-timestamp': timestamp,
      'x-minecloud-signature': signature,
    },
  });

  ws.on('open', () => {
    activeSocket = ws;
    console.log(`[MineCloud Agent] Authenticated and connected as ${NODE_ID}.`);
    sendMsg({ type: 'node:heartbeat', ...getHostMetrics() });
  });

  ws.on('message', (raw) => {
    try {
      const parsed = JSON.parse(raw.toString('utf8'));
      handleControlMessage(parsed);
    } catch (err) {
      console.error('[MineCloud Agent] Invalid control message:', err);
    }
  });

  ws.on('close', (code, reason) => {
    activeSocket = null;
    console.warn(`[MineCloud Agent] Disconnected (${code} ${reason.toString()}). Reconnecting in 5s...`);
    setTimeout(connect, 5000);
  });

  ws.on('error', (err) => {
    console.error('[MineCloud Agent] WebSocket error:', err.message);
  });
}

// Real heartbeat & telemetry push every 10s
setInterval(() => {
  if (!activeSocket || activeSocket.readyState !== WebSocket.OPEN) return;
  const host = getHostMetrics();
  sendMsg({ type: 'node:heartbeat', ...host });

  for (const [serverId, entry] of runningServers.entries()) {
    sendMsg({
      type: 'server:telemetry',
      serverId,
      status: 'online',
      cpuPercent: host.usedCpuPercent,
      ramUsedMb: host.usedRamMb,
      uptimeSeconds: Math.floor((Date.now() - entry.startedAt) / 1000),
      onlinePlayers: entry.players.size,
      playerNames: Array.from(entry.players),
    });
  }
}, 10_000);

connect();
