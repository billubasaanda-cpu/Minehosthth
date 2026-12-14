import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MineCloudDatabase } from './database';
import { WorkspaceFileManager } from './workspaceFiles';

test('one-time Super Admin setup creates owner and locks against second owner registration', () => {
  const db = new MineCloudDatabase(':memory:');
  assert.equal(db.hasSuperAdmin(), false);

  const owner = db.createInitialSuperAdmin({
    username: 'rinki_owner',
    email: 'owner@minecloud.example',
    password: 'StrongPassword2026!',
  });
  assert.equal(owner.role, 'SUPER_ADMIN');
  assert.equal(db.hasSuperAdmin(), true);

  assert.throws(
    () =>
      db.createInitialSuperAdmin({
        username: 'attacker',
        email: 'evil@example.com',
        password: 'StrongPassword2026!',
      }),
    /OWNER_ALREADY_INITIALIZED/
  );

  // Verify authentication & session lifecycle
  const authed = db.authenticateUser('owner@minecloud.example', 'StrongPassword2026!');
  assert.ok(authed);
  assert.equal(authed.id, owner.id);
  assert.equal(db.authenticateUser('owner@minecloud.example', 'WrongPassword99'), null);

  const sess = db.createSession(owner.id, '127.0.0.1', 'test-agent');
  assert.equal(db.getSessionUser(sess.token)?.id, owner.id);
  db.revokeSession(sess.token);
  assert.equal(db.getSessionUser(sess.token), null);
  db.close();
});

test('server CRUD, workspace file isolation, and gzipped backup/restore integrity', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'minecloud-test-'));
  try {
    const db = new MineCloudDatabase(path.join(tmpRoot, 'minecloud.db'));
    const files = new WorkspaceFileManager(tmpRoot);

    const server = db.createServer({
      name: 'Mumbai Crossplay',
      edition: 'crossplay',
      software: 'paper',
      mcVersion: '1.21.4',
      nodeId: null,
      settings: {
        motd: 'Welcome to Mumbai Crossplay',
        maxPlayers: 30,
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
      },
    });

    files.initializeServerWorkspace(server, []);
    const propsBefore = files.readTextFile(server.id, 'server.properties');
    assert.match(propsBefore.content, /Welcome to Mumbai Crossplay/);

    // Create real compressed backup
    const archive = files.createBackupArchive(server.id);
    assert.ok(archive.sizeBytes > 0);
    assert.ok(archive.fileCount >= 5);
    db.createBackupRecord({
      id: archive.id,
      serverId: server.id,
      label: 'Initial Snapshot',
      triggerType: 'manual',
      fileName: archive.fileName,
      sizeBytes: archive.sizeBytes,
      sha256: archive.sha256,
      fileCount: archive.fileCount,
      createdBy: 'owner',
    });

    // Mutate file, then restore from backup
    files.writeTextFile(server.id, 'server.properties', 'motd=Modified MOTD\n');
    assert.match(files.readTextFile(server.id, 'server.properties').content, /Modified MOTD/);

    const restored = files.restoreBackupArchive(server.id, archive.fileName, archive.sha256);
    assert.equal(restored.restoredFileCount, archive.fileCount);
    assert.match(files.readTextFile(server.id, 'server.properties').content, /Welcome to Mumbai Crossplay/);

    // Tampered SHA-256 fails safely
    assert.throws(() => files.restoreBackupArchive(server.id, archive.fileName, '0'.repeat(64)), /SHA-256 mismatch/);

    db.close();
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});
