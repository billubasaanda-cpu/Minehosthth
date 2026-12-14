import crypto from 'node:crypto';
import path from 'node:path';
import type { ServerSettings } from './types';

// Password hashing using Node.js native scrypt + random 16-byte salt
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }
  const [, salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function validatePasswordStrength(password: string): { valid: boolean; reason?: string } {
  if (typeof password !== 'string' || password.length < 10) {
    return { valid: false, reason: 'Password must be at least 10 characters long.' };
  }
  if (password.length > 128) {
    return { valid: false, reason: 'Password must not exceed 128 characters.' };
  }
  const hasLetter = /[A-Za-z]/.test(password);
  const hasNumber = /\d/.test(password);
  if (!hasLetter || !hasNumber) {
    return { valid: false, reason: 'Password must include both letters and numbers.' };
  }
  return { valid: true };
}

export function generateOpaqueToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('hex');
}

export function sha256Hex(value: string | Buffer): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

// HMAC-SHA256 Node Agent authentication with replay protection (60s window)
export function signNodePayload(nodeId: string, timestamp: string, payload: string, secret: string): string {
  const message = `${nodeId}:${timestamp}:${payload}`;
  return crypto.createHmac('sha256', secret).update(message).digest('hex');
}

export function verifyNodeSignature(params: {
  nodeId: string;
  timestamp: string;
  payload: string;
  signature: string;
  secret: string;
  nowMs?: number;
  maxSkewMs?: number;
}): boolean {
  const { nodeId, timestamp, payload, signature, secret, nowMs = Date.now(), maxSkewMs = 60_000 } = params;
  const tsNum = Number(timestamp);
  if (!Number.isFinite(tsNum) || Math.abs(nowMs - tsNum) > maxSkewMs) {
    return false;
  }
  if (!/^[a-f0-9]{64}$/i.test(signature)) {
    return false;
  }
  const expected = signNodePayload(nodeId, timestamp, payload, secret);
  const a = Buffer.from(expected, 'hex');
  const b = Buffer.from(signature, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

// Strict path confinement against traversal & null-byte injection
export function safeResolvePath(baseDir: string, relativePath: string): string {
  if (typeof relativePath !== 'string' || relativePath.includes('\0')) {
    throw new Error('Invalid file path.');
  }
  const normalizedBase = path.resolve(baseDir);
  const cleanRel = relativePath.replace(/^\/+/, '');
  const resolved = path.resolve(normalizedBase, cleanRel);
  if (resolved !== normalizedBase && !resolved.startsWith(normalizedBase + path.sep)) {
    throw new Error('Path traversal attempt blocked.');
  }
  return resolved;
}

const ALLOWED_UPLOAD_EXTENSIONS = new Set([
  '.properties',
  '.yml',
  '.yaml',
  '.json',
  '.txt',
  '.toml',
  '.cfg',
  '.conf',
  '.ini',
  '.log',
  '.mcmeta',
  '.mcfunction',
  '.schem',
  '.schematic',
  '.nbt',
  '.dat',
  '.png',
  '.zip',
  '.jar',
]);

const BLOCKED_UPLOAD_EXTENSIONS = new Set([
  '.sh',
  '.bash',
  '.zsh',
  '.exe',
  '.bat',
  '.cmd',
  '.ps1',
  '.php',
  '.py',
  '.rb',
  '.pl',
  '.so',
  '.dll',
  '.msi',
  '.vbs',
]);

export function validateUploadFileName(fileName: string): { valid: boolean; sanitized?: string; reason?: string } {
  const trimmed = path.basename(fileName.trim());
  if (!trimmed || trimmed === '.' || trimmed === '..') {
    return { valid: false, reason: 'Invalid file name.' };
  }
  if (/[\0<>:"|?*]/.test(trimmed) || trimmed.includes('/') || trimmed.includes('\\')) {
    return { valid: false, reason: 'File name contains illegal characters.' };
  }
  const ext = path.extname(trimmed).toLowerCase();
  if (BLOCKED_UPLOAD_EXTENSIONS.has(ext)) {
    return { valid: false, reason: `Executable file type (${ext}) is blocked for security.` };
  }
  if (!ext || !ALLOWED_UPLOAD_EXTENSIONS.has(ext)) {
    return {
      valid: false,
      reason: `Unsupported file extension (${ext || 'none'}). Allowed: configs, JSON/YAML, datapacks, schematics, images, ZIP, JAR.`,
    };
  }
  return { valid: true, sanitized: trimmed };
}

// Semantic Minecraft version comparator (e.g., 1.20.4 vs 1.21.4)
export function compareMcVersions(a: string, b: string): number {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va < vb) return -1;
    if (va > vb) return 1;
  }
  return 0;
}

export function isVersionCompatible(mcVersion: string, minVersion: string, maxVersion: string): boolean {
  return compareMcVersions(mcVersion, minVersion) >= 0 && compareMcVersions(mcVersion, maxVersion) <= 0;
}

// Sliding window in-memory rate limiter
export class SlidingWindowRateLimiter {
  private hits = new Map<string, number[]>();
  private readonly maxHits: number;
  private readonly windowMs: number;

  constructor(maxHits: number, windowMs: number) {
    this.maxHits = maxHits;
    this.windowMs = windowMs;
  }

  check(key: string, nowMs = Date.now()): { allowed: boolean; remaining: number; retryAfterSeconds: number } {
    const cutoff = nowMs - this.windowMs;
    const existing = (this.hits.get(key) ?? []).filter((ts) => ts > cutoff);
    if (existing.length >= this.maxHits) {
      const oldest = existing[0] ?? nowMs;
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + this.windowMs - nowMs) / 1000));
      this.hits.set(key, existing);
      return { allowed: false, remaining: 0, retryAfterSeconds };
    }
    existing.push(nowMs);
    this.hits.set(key, existing);
    return { allowed: true, remaining: this.maxHits - existing.length, retryAfterSeconds: 0 };
  }

  reset(key: string): void {
    this.hits.delete(key);
  }
}

// Serialize MineCloud settings into authentic Minecraft server.properties
export function serializeServerProperties(settings: ServerSettings, serverName: string): string {
  const safeMotd = settings.motd.replace(/[\r\n]/g, ' ').trim() || `MineCloud — ${serverName}`;
  const lines = [
    '# Minecraft server properties',
    '# Managed by MineCloud Control Plane',
    `motd=${safeMotd}`,
    `server-port=${settings.javaPort}`,
    `max-players=${settings.maxPlayers}`,
    `gamemode=${settings.gamemode}`,
    `difficulty=${settings.difficulty}`,
    `pvp=${settings.pvp}`,
    `online-mode=${settings.onlineMode}`,
    `white-list=${settings.whitelist}`,
    `enforce-whitelist=${settings.whitelist}`,
    `allow-flight=${settings.allowFlight}`,
    `view-distance=${settings.viewDistance}`,
    `simulation-distance=${settings.simulationDistance}`,
    `spawn-protection=${settings.spawnProtection}`,
    'enable-command-block=false',
    'enable-query=true',
    `query.port=${settings.javaPort}`,
    'sync-chunk-writes=true',
    'max-tick-time=60000',
    'level-name=world',
  ];
  return lines.join('\n') + '\n';
}

export function serializeGeyserConfig(settings: ServerSettings, serverName: string): string {
  const safeMotd = settings.motd.replace(/["\r\n]/g, ' ').trim() || `MineCloud ${serverName}`;
  return [
    '# GeyserMC Configuration (Managed by MineCloud)',
    'bedrock:',
    '  address: 0.0.0.0',
    `  port: ${settings.bedrockPort}`,
    '  clone-remote-port: false',
    `  motd1: "${safeMotd}"`,
    '  motd2: "Java + Bedrock Crossplay via MineCloud"',
    `  server-name: "${serverName.replace(/"/g, '')}"`,
    '  compression-level: 6',
    'remote:',
    '  address: 127.0.0.1',
    `  port: ${settings.javaPort}`,
    `  auth-type: ${settings.floodgateEnabled ? 'floodgate' : 'online'}`,
    'floodgate-key-file: key.pem',
    'command-suggestions: true',
    'passthrough-motd: true',
    'passthrough-player-counts: true',
    'max-players: ' + settings.maxPlayers,
    'debug-mode: false',
    '',
  ].join('\n');
}

export function parseServerProperties(content: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    const val = line.slice(eqIndex + 1).trim();
    result[key] = val;
  }
  return result;
}
