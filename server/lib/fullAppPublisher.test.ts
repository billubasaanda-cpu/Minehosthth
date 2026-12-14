import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  collectWorkspaceAppFiles,
  isSafePublishPath,
  summarizePublishManifest,
  validateGitBranchName,
  validatePublishTargetDir,
} from './fullAppPublisher';
import { GitHubClient } from './githubClient';

test('isSafePublishPath allows legitimate source/config files and blocks secrets, databases, and keystores', () => {
  assert.equal(isSafePublishPath('package.json'), true);
  assert.equal(isSafePublishPath('.env.example'), true);
  assert.equal(isSafePublishPath('src/App.tsx'), true);
  assert.equal(isSafePublishPath('public/pwa-512x512.png'), true);
  assert.equal(isSafePublishPath('.github/workflows/verify-web-app-build.yml'), true);

  assert.equal(isSafePublishPath('.env'), false);
  assert.equal(isSafePublishPath('.env.local'), false);
  assert.equal(isSafePublishPath('.env.production'), false);
  assert.equal(isSafePublishPath('data/minecloud.db'), false);
  assert.equal(isSafePublishPath('debug.keystore'), false);
  assert.equal(isSafePublishPath('node_modules/react/index.js'), false);
  assert.equal(isSafePublishPath('../etc/passwd'), false);
  assert.equal(isSafePublishPath('server/secrets.pem'), false);
  assert.equal(isSafePublishPath('.playwright-cli/shot.png'), false);
});

test('validateGitBranchName and validatePublishTargetDir reject traversal and invalid characters', () => {
  assert.equal(validateGitBranchName('main'), 'main');
  assert.equal(validateGitBranchName('release/v1.0'), 'release/v1.0');
  assert.throws(() => validateGitBranchName('../main'));
  assert.throws(() => validateGitBranchName('bad branch name'));

  assert.equal(validatePublishTargetDir(''), '');
  assert.equal(validatePublishTargetDir('web-app/'), 'web-app');
  assert.throws(() => validatePublishTargetDir('../escape'));
  assert.throws(() => validatePublishTargetDir('a/../b'));
});

test('collectWorkspaceAppFiles collects real project files and excludes secrets, db, and keystores', () => {
  const files = collectWorkspaceAppFiles(process.cwd());
  const paths = new Set(files.map((f) => f.path));

  // Essential frontend, backend, asset, and deployment files present
  assert.ok(paths.has('package.json'));
  assert.ok(paths.has('server.ts'));
  assert.ok(paths.has('vite.config.ts'));
  assert.ok(paths.has('index.html'));
  assert.ok(paths.has('.env.example'));
  assert.ok(paths.has('Dockerfile'));
  assert.ok(paths.has('render.yaml'));
  assert.ok(paths.has('DEPLOYMENT.md'));
  assert.ok(paths.has('src/App.tsx'));
  assert.ok(paths.has('src/components/minehost/PerformanceOptimizerPage.tsx'));
  assert.ok(paths.has('server/routes/minehostApi.ts'));
  assert.ok(paths.has('public/pwa-512x512.png'));
  assert.ok(paths.has('.github/workflows/verify-web-app-build.yml'));

  // Secrets, local DB, and keystores strictly excluded
  assert.ok(!paths.has('.env'));
  assert.ok(!paths.has('debug.keystore'));
  assert.ok(!Array.from(paths).some((p) => p.startsWith('data/') || p.endsWith('.db') || p.startsWith('node_modules/')));

  // Verify binary PNG header preserved in base64
  const pngFile = files.find((f) => f.path === 'public/pwa-512x512.png');
  assert.ok(pngFile);
  const decodedPng = Buffer.from(pngFile.base64Content, 'base64');
  assert.equal(decodedPng[0], 0x89);
  assert.equal(decodedPng[1], 0x50); // 'P'
  assert.equal(decodedPng[2], 0x4e); // 'N'
  assert.equal(decodedPng[3], 0x47); // 'G'

  const summary = summarizePublishManifest(files);
  assert.equal(summary.totalFiles, files.length);
  assert.ok(summary.categories.frontend > 5);
  assert.ok(summary.categories.backend > 5);
  assert.ok(summary.categories.assets >= 4);
  assert.ok(summary.categories.deployment >= 4);
});

test('collectWorkspaceAppFiles skips symlinks pointing outside workspace', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'minehost-pub-'));
  try {
    fs.mkdirSync(path.join(tmpDir, 'src'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'package.json'), '{"name":"test"}');
    fs.writeFileSync(path.join(tmpDir, '.env'), 'SECRET=should_never_publish');
    fs.writeFileSync(path.join(tmpDir, 'src', 'index.ts'), 'export const ok = true;\n');
    try {
      fs.symlinkSync('/etc/hosts', path.join(tmpDir, 'src', 'escape.txt'));
    } catch {
      // ignore if symlinks unavailable
    }

    const files = collectWorkspaceAppFiles(tmpDir);
    const paths = files.map((f) => f.path);
    assert.ok(paths.includes('package.json'));
    assert.ok(paths.includes('src/index.ts'));
    assert.ok(!paths.includes('.env'));
    assert.ok(!paths.includes('src/escape.txt'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('GitHubClient.commitWorkspaceFilesAtomic performs atomic Git Data API commit preserving base_tree', async () => {
  const calls: Array<{ method: string; url: string; body?: Record<string, unknown> }> = [];
  let blobCounter = 0;

  const mockFetch = (async (input: string | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method || 'GET';
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : undefined;
    calls.push({ method, url, body });

    if (method === 'GET' && url.endsWith('/git/ref/heads/main')) {
      return new Response(JSON.stringify({ object: { sha: 'head-sha-1' } }), { status: 200 });
    }
    if (method === 'GET' && url.endsWith('/git/commits/head-sha-1')) {
      return new Response(JSON.stringify({ tree: { sha: 'base-tree-sha-1' } }), { status: 200 });
    }
    if (method === 'POST' && url.endsWith('/git/blobs')) {
      blobCounter += 1;
      return new Response(JSON.stringify({ sha: `blob-sha-${blobCounter}` }), { status: 201 });
    }
    if (method === 'POST' && url.endsWith('/git/trees')) {
      return new Response(JSON.stringify({ sha: 'new-tree-sha-1' }), { status: 201 });
    }
    if (method === 'POST' && url.endsWith('/git/commits')) {
      return new Response(
        JSON.stringify({ sha: 'new-commit-sha-1', html_url: 'https://github.com/octo/app/commit/new-commit-sha-1' }),
        { status: 201 },
      );
    }
    if (method === 'PATCH' && url.endsWith('/git/refs/heads/main')) {
      return new Response(JSON.stringify({ object: { sha: 'new-commit-sha-1' } }), { status: 200 });
    }
    return new Response(JSON.stringify({ message: 'Unexpected call' }), { status: 500 });
  }) as typeof fetch;

  const client = new GitHubClient(mockFetch);
  const result = await client.commitWorkspaceFilesAtomic(
    'gh-token-test',
    'octo',
    'app',
    'main',
    [
      { path: 'package.json', base64Content: Buffer.from('{}').toString('base64') },
      { path: 'src/App.tsx', base64Content: Buffer.from('export default function App() {}').toString('base64') },
    ],
    'feat: publish full app',
  );

  assert.equal(result.commitSha, 'new-commit-sha-1');
  assert.equal(result.repoUrl, 'https://github.com/octo/app');
  assert.equal(result.uploadedCount, 2);

  const treeCall = calls.find((c) => c.method === 'POST' && c.url.endsWith('/git/trees'));
  assert.ok(treeCall?.body);
  assert.equal(treeCall.body['base_tree'], 'base-tree-sha-1');

  const patchCall = calls.find((c) => c.method === 'PATCH' && c.url.endsWith('/git/refs/heads/main'));
  assert.ok(patchCall?.body);
  assert.equal(patchCall.body['sha'], 'new-commit-sha-1');
  assert.equal(patchCall.body['force'], false);
});
