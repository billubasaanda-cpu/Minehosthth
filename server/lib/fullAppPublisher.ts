import fs from 'node:fs';
import path from 'node:path';

export type PublishFileCategory = 'frontend' | 'backend' | 'assets' | 'config' | 'deployment';

export interface WorkspacePublishFile {
  path: string;
  base64Content: string;
  sizeBytes: number;
  category: PublishFileCategory;
}

export interface PublishManifestSummary {
  totalFiles: number;
  totalBytes: number;
  categories: Record<PublishFileCategory, number>;
  files: Array<{
    path: string;
    sizeBytes: number;
    category: PublishFileCategory;
  }>;
  excludedProtections: string[];
}

const MAX_SINGLE_FILE_BYTES = 2 * 1024 * 1024; // 2 MB
const MAX_TOTAL_FILES = 250;

const ALLOWED_ROOT_FILES: ReadonlyArray<{ name: string; category: PublishFileCategory }> = [
  { name: 'package.json', category: 'config' },
  { name: 'tsconfig.json', category: 'config' },
  { name: 'vite.config.ts', category: 'config' },
  { name: 'eslint.config.mjs', category: 'config' },
  { name: 'index.html', category: 'frontend' },
  { name: 'server.ts', category: 'backend' },
  { name: 'metadata.json', category: 'config' },
  { name: '.env.example', category: 'config' },
  { name: '.gitignore', category: 'config' },
  { name: 'README.md', category: 'deployment' },
  { name: 'DEPLOYMENT.md', category: 'deployment' },
  { name: 'Dockerfile', category: 'deployment' },
  { name: '.dockerignore', category: 'deployment' },
  { name: 'render.yaml', category: 'deployment' },
  { name: 'firebase-applet-config.json', category: 'config' },
  { name: 'firebase-blueprint.json', category: 'config' },
  { name: 'firestore.rules', category: 'config' },
  { name: 'firestore.rules.test.ts', category: 'config' },
];

const ALLOWED_DIRECTORIES: ReadonlyArray<{ dir: string; category: PublishFileCategory }> = [
  { dir: 'src', category: 'frontend' },
  { dir: 'public', category: 'assets' },
  { dir: 'server', category: 'backend' },
];

const ALLOWED_EXTRA_FILES: ReadonlyArray<{ relPath: string; category: PublishFileCategory }> = [
  { relPath: '.github/workflows/verify-web-app-build.yml', category: 'deployment' },
];

const BLOCKED_PATH_SEGMENTS = new Set([
  'node_modules',
  'dist',
  'dev-dist',
  'data',
  '.git',
  '.aistudio',
  '.playwright-cli',
]);

const BLOCKED_EXTENSIONS = new Set([
  '.db',
  '.db-shm',
  '.db-wal',
  '.sqlite',
  '.sqlite3',
  '.keystore',
  '.jks',
  '.pem',
  '.key',
  '.p12',
  '.pfx',
  '.log',
  '.tar',
  '.gz',
  '.zip',
  '.apk',
]);

export function validateGitBranchName(branch: string | undefined): string {
  const clean = (branch || 'main').trim();
  if (
    !clean ||
    clean.length > 100 ||
    clean.startsWith('/') ||
    clean.endsWith('/') ||
    clean.endsWith('.lock') ||
    clean.includes('..') ||
    clean.includes('//') ||
    !/^[a-zA-Z0-9._/-]+$/.test(clean)
  ) {
    throw new Error('Invalid Git branch name.');
  }
  return clean;
}

export function validatePublishTargetDir(targetDir: string | undefined): string {
  if (!targetDir || !targetDir.trim()) return '';
  const cleaned = targetDir.trim().replace(/^\/+|\/+$/g, '');
  if (!cleaned) return '';
  const segments = cleaned.split('/');
  for (const seg of segments) {
    if (!seg || seg === '.' || seg === '..' || !/^[a-zA-Z0-9._-]+$/.test(seg)) {
      throw new Error('Invalid target directory path. Use alphanumeric folder names separated by "/".');
    }
  }
  return segments.join('/');
}

export function isSafePublishPath(relPath: string): boolean {
  if (!relPath || relPath.includes('\0') || relPath.includes('\\') || relPath.startsWith('/')) {
    return false;
  }
  const segments = relPath.split('/');
  if (segments.some((s) => !s || s === '.' || s === '..')) {
    return false;
  }
  for (const seg of segments) {
    if (BLOCKED_PATH_SEGMENTS.has(seg)) return false;
  }
  const baseName = segments[segments.length - 1] ?? '';
  // Block any .env* file except .env.example
  if ((baseName === '.env' || baseName.startsWith('.env.')) && baseName !== '.env.example') {
    return false;
  }
  if (baseName === '.DS_Store' || baseName === 'bun.lock' || baseName === 'debug.keystore') {
    return false;
  }
  const lower = baseName.toLowerCase();
  for (const ext of BLOCKED_EXTENSIONS) {
    if (lower.endsWith(ext)) return false;
  }
  return true;
}

function assertInsideRoot(rootDir: string, candidatePath: string): string {
  const normalizedRoot = path.resolve(rootDir);
  const resolved = path.resolve(candidatePath);
  if (!resolved.startsWith(normalizedRoot + path.sep)) {
    throw new Error('Refused to read file outside project workspace.');
  }
  return resolved;
}

function readSafeFile(
  rootDir: string,
  relPath: string,
  category: PublishFileCategory,
  targetPrefix: string,
): WorkspacePublishFile | null {
  const posixRel = relPath.split(path.sep).join('/');
  if (!isSafePublishPath(posixRel)) return null;

  const fullPath = assertInsideRoot(rootDir, path.join(rootDir, posixRel));
  if (!fs.existsSync(fullPath)) return null;

  const stat = fs.lstatSync(fullPath);
  if (stat.isSymbolicLink() || !stat.isFile()) return null;
  if (stat.size > MAX_SINGLE_FILE_BYTES) return null;

  const bytes = fs.readFileSync(fullPath);
  const outPath = targetPrefix ? `${targetPrefix}/${posixRel}` : posixRel;

  return {
    path: outPath,
    base64Content: bytes.toString('base64'),
    sizeBytes: bytes.byteLength,
    category,
  };
}

function walkAllowedDirectory(
  rootDir: string,
  dirRel: string,
  category: PublishFileCategory,
  targetPrefix: string,
  collected: WorkspacePublishFile[],
): void {
  const fullDir = assertInsideRoot(rootDir, path.join(rootDir, dirRel));
  if (!fs.existsSync(fullDir)) return;
  const dirStat = fs.lstatSync(fullDir);
  if (dirStat.isSymbolicLink() || !dirStat.isDirectory()) return;

  const entries = fs.readdirSync(fullDir).sort((a, b) => a.localeCompare(b));
  for (const entry of entries) {
    if (collected.length >= MAX_TOTAL_FILES) break;
    if (BLOCKED_PATH_SEGMENTS.has(entry)) continue;

    const childRel = `${dirRel}/${entry}`;
    const childFull = assertInsideRoot(rootDir, path.join(rootDir, childRel));
    const stat = fs.lstatSync(childFull);
    if (stat.isSymbolicLink()) continue;

    if (stat.isDirectory()) {
      walkAllowedDirectory(rootDir, childRel, category, targetPrefix, collected);
    } else if (stat.isFile()) {
      const file = readSafeFile(rootDir, childRel, category, targetPrefix);
      if (file) collected.push(file);
    }
  }
}

export function collectWorkspaceAppFiles(
  rootDir = process.cwd(),
  targetDir?: string,
): WorkspacePublishFile[] {
  const normalizedRoot = path.resolve(rootDir);
  const prefix = validatePublishTargetDir(targetDir);
  const collected: WorkspacePublishFile[] = [];
  const seen = new Set<string>();

  const pushUnique = (file: WorkspacePublishFile | null) => {
    if (!file || seen.has(file.path) || collected.length >= MAX_TOTAL_FILES) return;
    seen.add(file.path);
    collected.push(file);
  };

  for (const item of ALLOWED_ROOT_FILES) {
    pushUnique(readSafeFile(normalizedRoot, item.name, item.category, prefix));
  }

  for (const extra of ALLOWED_EXTRA_FILES) {
    pushUnique(readSafeFile(normalizedRoot, extra.relPath, extra.category, prefix));
  }

  for (const dirSpec of ALLOWED_DIRECTORIES) {
    const dirFiles: WorkspacePublishFile[] = [];
    walkAllowedDirectory(normalizedRoot, dirSpec.dir, dirSpec.category, prefix, dirFiles);
    for (const file of dirFiles) {
      pushUnique(file);
    }
  }

  return collected.sort((a, b) => a.path.localeCompare(b.path));
}

export function summarizePublishManifest(files: WorkspacePublishFile[]): PublishManifestSummary {
  const categories: Record<PublishFileCategory, number> = {
    frontend: 0,
    backend: 0,
    assets: 0,
    config: 0,
    deployment: 0,
  };

  let totalBytes = 0;
  for (const file of files) {
    categories[file.category] += 1;
    totalBytes += file.sizeBytes;
  }

  return {
    totalFiles: files.length,
    totalBytes,
    categories,
    files: files.map((f) => ({
      path: f.path,
      sizeBytes: f.sizeBytes,
      category: f.category,
    })),
    excludedProtections: [
      '.env & local secret files',
      'node_modules/ & dist/ build outputs',
      'local SQLite databases (data/*.db)',
      'signing keystores (*.keystore, *.pem, *.key)',
      'browser verification artifacts (.playwright-cli/)',
    ],
  };
}
