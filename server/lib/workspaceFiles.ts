import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {
  generateOpaqueToken,
  safeResolvePath,
  serializeGeyserConfig,
  serializeServerProperties,
  sha256Hex,
  validateUploadFileName,
} from './security';
import type { PlayerPermissionRecord, ServerRecord } from './types';

export interface WorkspaceFileEntry {
  name: string;
  relativePath: string;
  isDirectory: boolean;
  sizeBytes: number;
  modifiedAt: string;
}

interface BackupArchiveEntry {
  relativePath: string;
  contentBase64: string;
}

interface BackupArchiveBundle {
  format: 'minecloud-backup-v1';
  serverId: string;
  createdAt: string;
  entries: BackupArchiveEntry[];
}

export class WorkspaceFileManager {
  private readonly serversRoot: string;
  private readonly backupsRoot: string;

  constructor(dataDir: string) {
    this.serversRoot = path.resolve(dataDir, 'servers');
    this.backupsRoot = path.resolve(dataDir, 'backups');
    fs.mkdirSync(this.serversRoot, { recursive: true });
    fs.mkdirSync(this.backupsRoot, { recursive: true });
  }

  getServerDir(serverId: string): string {
    if (!/^srv_[a-f0-9]+$/i.test(serverId)) {
      throw new Error('Invalid server ID format.');
    }
    return safeResolvePath(this.serversRoot, serverId);
  }

  getServerBackupDir(serverId: string): string {
    if (!/^srv_[a-f0-9]+$/i.test(serverId)) {
      throw new Error('Invalid server ID format.');
    }
    return safeResolvePath(this.backupsRoot, serverId);
  }

  initializeServerWorkspace(server: ServerRecord, players: PlayerPermissionRecord[] = []): void {
    const dir = this.getServerDir(server.id);
    fs.mkdirSync(path.join(dir, 'plugins'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'config'), { recursive: true });

    fs.writeFileSync(
      path.join(dir, 'eula.txt'),
      '# By changing the setting below to TRUE you indicate your agreement to the Minecraft EULA (https://aka.ms/MinecraftEULA).\neula=true\n',
      'utf8'
    );
    fs.writeFileSync(path.join(dir, 'server.properties'), serializeServerProperties(server.settings, server.name), 'utf8');

    if (server.software === 'paper' || server.software === 'purpur') {
      fs.writeFileSync(
        path.join(dir, 'bukkit.yml'),
        [
          'settings:',
          '  allow-end: true',
          '  warn-on-overload: true',
          '  query-plugins: true',
          'spawn-limits:',
          '  monsters: 70',
          '  animals: 10',
          '  water-animals: 5',
          '  ambient: 15',
          '',
        ].join('\n'),
        'utf8'
      );
      fs.writeFileSync(
        path.join(dir, 'spigot.yml'),
        [
          'settings:',
          '  save-user-cache-on-stop-only: false',
          '  bungeecord: false',
          '  timeout-time: 60',
          '  restart-on-crash: true',
          'world-settings:',
          '  default:',
          '    merge-radius:',
          '      item: 2.5',
          '      exp: 3.0',
          '',
        ].join('\n'),
        'utf8'
      );
    }

    if (server.settings.geyserEnabled || server.edition === 'crossplay') {
      const geyserDir = path.join(dir, 'plugins', 'Geyser-Spigot');
      fs.mkdirSync(geyserDir, { recursive: true });
      fs.writeFileSync(path.join(geyserDir, 'config.yml'), serializeGeyserConfig(server.settings, server.name), 'utf8');
    }

    this.syncPlayerLists(server.id, players);
  }

  syncServerConfigFiles(server: ServerRecord): void {
    const dir = this.getServerDir(server.id);
    if (!fs.existsSync(dir)) {
      this.initializeServerWorkspace(server);
      return;
    }
    fs.writeFileSync(path.join(dir, 'server.properties'), serializeServerProperties(server.settings, server.name), 'utf8');
    if (server.settings.geyserEnabled || server.edition === 'crossplay') {
      const geyserDir = path.join(dir, 'plugins', 'Geyser-Spigot');
      fs.mkdirSync(geyserDir, { recursive: true });
      fs.writeFileSync(path.join(geyserDir, 'config.yml'), serializeGeyserConfig(server.settings, server.name), 'utf8');
    }
  }

  syncPlayerLists(serverId: string, players: PlayerPermissionRecord[]): void {
    const dir = this.getServerDir(serverId);
    fs.mkdirSync(dir, { recursive: true });

    const ops = players
      .filter((p) => p.listType === 'operator')
      .map((p) => ({
        uuid: p.uuidOrXuid,
        name: p.playerName,
        level: p.opLevel,
        bypassesPlayerLimit: p.opLevel >= 4,
      }));
    const whitelist = players
      .filter((p) => p.listType === 'whitelist')
      .map((p) => ({
        uuid: p.uuidOrXuid,
        name: p.playerName,
      }));
    const banned = players
      .filter((p) => p.listType === 'banned')
      .map((p) => ({
        uuid: p.uuidOrXuid,
        name: p.playerName,
        created: p.createdAt,
        source: 'MineCloud',
        expires: 'forever',
        reason: p.reason || 'Banned by server administrator',
      }));

    fs.writeFileSync(path.join(dir, 'ops.json'), JSON.stringify(ops, null, 2) + '\n', 'utf8');
    fs.writeFileSync(path.join(dir, 'whitelist.json'), JSON.stringify(whitelist, null, 2) + '\n', 'utf8');
    fs.writeFileSync(path.join(dir, 'banned-players.json'), JSON.stringify(banned, null, 2) + '\n', 'utf8');
  }

  listFiles(serverId: string, subPath = ''): WorkspaceFileEntry[] {
    const baseDir = this.getServerDir(serverId);
    fs.mkdirSync(baseDir, { recursive: true });
    const targetDir = subPath ? safeResolvePath(baseDir, subPath) : baseDir;
    if (!fs.existsSync(targetDir) || !fs.statSync(targetDir).isDirectory()) {
      throw new Error('Directory not found.');
    }
    const items = fs.readdirSync(targetDir, { withFileTypes: true });
    const entries: WorkspaceFileEntry[] = items.map((entry) => {
      const fullPath = path.join(targetDir, entry.name);
      const stat = fs.statSync(fullPath);
      const rel = path.relative(baseDir, fullPath).split(path.sep).join('/');
      return {
        name: entry.name,
        relativePath: rel,
        isDirectory: entry.isDirectory(),
        sizeBytes: entry.isDirectory() ? 0 : stat.size,
        modifiedAt: stat.mtime.toISOString(),
      };
    });
    return entries.sort((a, b) => {
      if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
  }

  readTextFile(serverId: string, relativePath: string): { content: string; sizeBytes: number } {
    const baseDir = this.getServerDir(serverId);
    const fullPath = safeResolvePath(baseDir, relativePath);
    if (!fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
      throw new Error('File not found.');
    }
    const stat = fs.statSync(fullPath);
    if (stat.size > 1024 * 1024) {
      throw new Error('File exceeds 1 MB inline editor limit. Download the file instead.');
    }
    return {
      content: fs.readFileSync(fullPath, 'utf8'),
      sizeBytes: stat.size,
    };
  }

  writeTextFile(serverId: string, relativePath: string, content: string): { sizeBytes: number } {
    const baseDir = this.getServerDir(serverId);
    const fullPath = safeResolvePath(baseDir, relativePath);
    const validation = validateUploadFileName(path.basename(fullPath));
    if (!validation.valid) {
      throw new Error(validation.reason || 'Invalid file name.');
    }
    const buf = Buffer.from(content, 'utf8');
    if (buf.length > 2 * 1024 * 1024) {
      throw new Error('File content exceeds 2 MB limit.');
    }
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, buf);
    return { sizeBytes: buf.length };
  }

  uploadFile(serverId: string, directory: string, fileName: string, contentBase64: string): { relativePath: string; sizeBytes: number } {
    const validation = validateUploadFileName(fileName);
    if (!validation.valid || !validation.sanitized) {
      throw new Error(validation.reason || 'Invalid file name.');
    }
    const buf = Buffer.from(contentBase64, 'base64');
    if (buf.length > 10 * 1024 * 1024) {
      throw new Error('Uploaded file exceeds 10 MB limit.');
    }
    const baseDir = this.getServerDir(serverId);
    const targetDir = directory ? safeResolvePath(baseDir, directory) : baseDir;
    const targetFile = safeResolvePath(targetDir, validation.sanitized);
    fs.mkdirSync(path.dirname(targetFile), { recursive: true });
    fs.writeFileSync(targetFile, buf);
    return {
      relativePath: path.relative(baseDir, targetFile).split(path.sep).join('/'),
      sizeBytes: buf.length,
    };
  }

  createDirectory(serverId: string, relativePath: string): void {
    const baseDir = this.getServerDir(serverId);
    const fullPath = safeResolvePath(baseDir, relativePath);
    if (fullPath === baseDir) {
      throw new Error('Cannot recreate root directory.');
    }
    fs.mkdirSync(fullPath, { recursive: true });
  }

  deletePath(serverId: string, relativePath: string): void {
    const baseDir = this.getServerDir(serverId);
    const fullPath = safeResolvePath(baseDir, relativePath);
    if (fullPath === baseDir) {
      throw new Error('Cannot delete root server directory.');
    }
    if (!fs.existsSync(fullPath)) {
      throw new Error('Path does not exist.');
    }
    fs.rmSync(fullPath, { recursive: true, force: true });
  }

  deleteServerWorkspace(serverId: string): void {
    const dir = this.getServerDir(serverId);
    const bkpDir = this.getServerBackupDir(serverId);
    if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
    if (fs.existsSync(bkpDir)) fs.rmSync(bkpDir, { recursive: true, force: true });
  }

  getWorkspaceDiskUsageBytes(serverId: string): number {
    const dir = this.getServerDir(serverId);
    if (!fs.existsSync(dir)) return 0;
    let total = 0;
    const walk = (current: string) => {
      for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
        const full = path.join(current, entry.name);
        if (entry.isDirectory()) walk(full);
        else total += fs.statSync(full).size;
      }
    };
    walk(dir);
    return total;
  }

  // Real gzipped workspace backup archive
  createBackupArchive(serverId: string): {
    id: string;
    fileName: string;
    fullPath: string;
    sizeBytes: number;
    sha256: string;
    fileCount: number;
  } {
    const serverDir = this.getServerDir(serverId);
    fs.mkdirSync(serverDir, { recursive: true });
    const backupDir = this.getServerBackupDir(serverId);
    fs.mkdirSync(backupDir, { recursive: true });

    const entries: BackupArchiveEntry[] = [];
    const walk = (current: string) => {
      for (const item of fs.readdirSync(current, { withFileTypes: true })) {
        const full = path.join(current, item.name);
        if (item.isDirectory()) {
          walk(full);
        } else {
          const rel = path.relative(serverDir, full).split(path.sep).join('/');
          entries.push({
            relativePath: rel,
            contentBase64: fs.readFileSync(full).toString('base64'),
          });
        }
      }
    };
    walk(serverDir);

    const id = `bkp_${generateOpaqueToken(6)}`;
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const fileName = `${serverId}-${stamp}-${id}.mcbackup.gz`;
    const fullPath = safeResolvePath(backupDir, fileName);

    const bundle: BackupArchiveBundle = {
      format: 'minecloud-backup-v1',
      serverId,
      createdAt: new Date().toISOString(),
      entries,
    };

    const compressed = zlib.gzipSync(Buffer.from(JSON.stringify(bundle), 'utf8'), { level: 6 });
    fs.writeFileSync(fullPath, compressed);
    const sha256 = sha256Hex(compressed);

    return {
      id,
      fileName,
      fullPath,
      sizeBytes: compressed.length,
      sha256,
      fileCount: entries.length,
    };
  }

  getBackupArchivePath(serverId: string, fileName: string): string {
    const backupDir = this.getServerBackupDir(serverId);
    const fullPath = safeResolvePath(backupDir, fileName);
    if (!fs.existsSync(fullPath)) {
      throw new Error('Backup archive file not found on disk.');
    }
    return fullPath;
  }

  restoreBackupArchive(serverId: string, fileName: string, expectedSha256: string): { restoredFileCount: number } {
    const archivePath = this.getBackupArchivePath(serverId, fileName);
    const compressed = fs.readFileSync(archivePath);
    const actualSha256 = sha256Hex(compressed);
    if (actualSha256 !== expectedSha256) {
      throw new Error('Backup integrity check failed (SHA-256 mismatch). Restore aborted.');
    }
    const bundle = JSON.parse(zlib.gunzipSync(compressed).toString('utf8')) as BackupArchiveBundle;
    if (bundle.format !== 'minecloud-backup-v1' || !Array.isArray(bundle.entries)) {
      throw new Error('Invalid backup archive format.');
    }

    const serverDir = this.getServerDir(serverId);
    if (fs.existsSync(serverDir)) {
      fs.rmSync(serverDir, { recursive: true, force: true });
    }
    fs.mkdirSync(serverDir, { recursive: true });

    for (const entry of bundle.entries) {
      const target = safeResolvePath(serverDir, entry.relativePath);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, Buffer.from(entry.contentBase64, 'base64'));
    }

    return { restoredFileCount: bundle.entries.length };
  }

  deleteBackupArchive(serverId: string, fileName: string): void {
    const backupDir = this.getServerBackupDir(serverId);
    const fullPath = safeResolvePath(backupDir, fileName);
    if (fs.existsSync(fullPath)) {
      fs.unlinkSync(fullPath);
    }
  }
}
