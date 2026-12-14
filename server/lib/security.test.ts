import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {
  compareMcVersions,
  hashPassword,
  isVersionCompatible,
  parseServerProperties,
  safeResolvePath,
  serializeGeyserConfig,
  serializeServerProperties,
  signNodePayload,
  SlidingWindowRateLimiter,
  validatePasswordStrength,
  validateUploadFileName,
  verifyNodeSignature,
  verifyPassword,
} from './security';

test('scrypt password hashing verifies correct password and rejects wrong passwords', () => {
  const hash = hashPassword('MineCloud2026!');
  assert.ok(hash.startsWith('scrypt$'));
  assert.equal(verifyPassword('MineCloud2026!', hash), true);
  assert.equal(verifyPassword('WrongPass2026!', hash), false);
  assert.equal(verifyPassword('MineCloud2026!', 'invalid-hash'), false);
});

test('password strength enforces >= 10 chars with letters and numbers', () => {
  assert.equal(validatePasswordStrength('short1').valid, false);
  assert.equal(validatePasswordStrength('allletterspassword').valid, false);
  assert.equal(validatePasswordStrength('123456789012').valid, false);
  assert.equal(validatePasswordStrength('MineCloud2026').valid, true);
});

test('HMAC node authentication accepts valid fresh signatures and blocks tampering or replay', () => {
  const secret = 'a'.repeat(64);
  const now = 1_700_000_000_000;
  const ts = String(now);
  const sig = signNodePayload('node_india1', ts, 'ws-connect', secret);

  assert.equal(
    verifyNodeSignature({
      nodeId: 'node_india1',
      timestamp: ts,
      payload: 'ws-connect',
      signature: sig,
      secret,
      nowMs: now + 5000,
    }),
    true
  );

  // Tampered node ID
  assert.equal(
    verifyNodeSignature({
      nodeId: 'node_other',
      timestamp: ts,
      payload: 'ws-connect',
      signature: sig,
      secret,
      nowMs: now + 5000,
    }),
    false
  );

  // Expired timestamp (> 60s skew)
  assert.equal(
    verifyNodeSignature({
      nodeId: 'node_india1',
      timestamp: ts,
      payload: 'ws-connect',
      signature: sig,
      secret,
      nowMs: now + 120_000,
    }),
    false
  );
});

test('safeResolvePath confines relative paths and blocks traversal or null bytes', () => {
  const base = '/tmp/minecloud-test/srv_abc123';
  const ok = safeResolvePath(base, 'plugins/Geyser-Spigot/config.yml');
  assert.equal(ok, path.resolve(base, 'plugins/Geyser-Spigot/config.yml'));

  assert.throws(() => safeResolvePath(base, '../../etc/passwd'), /Path traversal/);
  assert.throws(() => safeResolvePath(base, '../srv_other/server.properties'), /Path traversal/);
  assert.throws(() => safeResolvePath(base, 'plugins/\0evil.jar'), /Invalid file path/);
});

test('validateUploadFileName blocks executable scripts and allows Minecraft files', () => {
  assert.equal(validateUploadFileName('server.properties').valid, true);
  assert.equal(validateUploadFileName('LuckPerms.jar').valid, true);
  assert.equal(validateUploadFileName('spawn.schem').valid, true);
  assert.equal(validateUploadFileName('exploit.sh').valid, false);
  assert.equal(validateUploadFileName('malware.exe').valid, false);
  assert.equal(validateUploadFileName('shell.php').valid, false);
});

test('Minecraft version comparator and plugin compatibility range work accurately', () => {
  assert.equal(compareMcVersions('1.21.4', '1.20.4'), 1);
  assert.equal(compareMcVersions('1.19.4', '1.20.4'), -1);
  assert.equal(compareMcVersions('1.21.1', '1.21.1'), 0);
  assert.equal(isVersionCompatible('1.21.4', '1.20.4', '1.21.4'), true);
  assert.equal(isVersionCompatible('1.19.4', '1.20.4', '1.21.4'), false);
});

test('sliding window rate limiter blocks after max hits and recovers after window', () => {
  const limiter = new SlidingWindowRateLimiter(2, 10_000);
  assert.equal(limiter.check('ip1', 1000).allowed, true);
  assert.equal(limiter.check('ip1', 2000).allowed, true);
  const blocked = limiter.check('ip1', 3000);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSeconds >= 1);
  assert.equal(limiter.check('ip1', 12_000).allowed, true);
});

test('server.properties and Geyser config serializers round-trip accurately', () => {
  const props = serializeServerProperties(
    {
      motd: 'India Crossplay SMP',
      maxPlayers: 40,
      gamemode: 'survival',
      difficulty: 'hard',
      pvp: true,
      onlineMode: true,
      whitelist: true,
      allowFlight: false,
      viewDistance: 10,
      simulationDistance: 6,
      spawnProtection: 16,
      javaPort: 25565,
      bedrockPort: 19132,
      memoryMb: 6144,
      geyserEnabled: true,
      floodgateEnabled: true,
      viaVersionEnabled: true,
      viaBackwardsEnabled: false,
      autoRestartOnCrash: true,
      autoBackupIntervalHours: 12,
    },
    'Bharat SMP'
  );
  const parsed = parseServerProperties(props);
  assert.equal(parsed['motd'], 'India Crossplay SMP');
  assert.equal(parsed['max-players'], '40');
  assert.equal(parsed['white-list'], 'true');
  assert.equal(parsed['server-port'], '25565');

  const geyser = serializeGeyserConfig(
    {
      motd: 'India Crossplay SMP',
      maxPlayers: 40,
      gamemode: 'survival',
      difficulty: 'hard',
      pvp: true,
      onlineMode: true,
      whitelist: true,
      allowFlight: false,
      viewDistance: 10,
      simulationDistance: 6,
      spawnProtection: 16,
      javaPort: 25565,
      bedrockPort: 19132,
      memoryMb: 6144,
      geyserEnabled: true,
      floodgateEnabled: true,
      viaVersionEnabled: true,
      viaBackwardsEnabled: false,
      autoRestartOnCrash: true,
      autoBackupIntervalHours: 12,
    },
    'Bharat SMP'
  );
  assert.match(geyser, /port: 19132/);
  assert.match(geyser, /auth-type: floodgate/);
});
