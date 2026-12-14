import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ExarotonProvider } from './exarotonProvider';
import { PterodactylProvider } from './pterodactylProvider';
import { PROVIDER_DISCOVERY_CATALOG } from './discoveryCatalog';
import { ProviderRegistry } from './registry';
import { ProviderNotConfiguredError, ProviderUnsupportedError } from './types';
import { assertSafeExternalUrl } from './urlGuard';

test('assertSafeExternalUrl allows public HTTPS endpoints and blocks loopback, metadata, and private IPs', () => {
  assert.equal(assertSafeExternalUrl('https://panel.example.com').hostname, 'panel.example.com');
  assert.throws(() => assertSafeExternalUrl('http://127.0.0.1:8080'), /loopback|private/i);
  assert.throws(() => assertSafeExternalUrl('http://localhost:3000'), /loopback|private/i);
  assert.throws(() => assertSafeExternalUrl('http://169.254.169.254/latest/meta-data'), /loopback|private/i);
  assert.throws(() => assertSafeExternalUrl('http://10.0.0.5'), /loopback|private/i);
  assert.throws(() => assertSafeExternalUrl('http://192.168.1.10'), /loopback|private/i);
  assert.throws(() => assertSafeExternalUrl('ftp://panel.example.com'), /https/i);
});

test('PterodactylProvider handles documented REST endpoints and returns explicit Not supported errors', async () => {
  const calls: Array<{ url: string; method: string }> = [];
  const fakeFetch: typeof fetch = async (input, init) => {
    const url = String(input);
    const method = init?.method || 'GET';
    calls.push({ url, method });

    if (url.endsWith('/api/client')) {
      return new Response(
        JSON.stringify({
          data: [
            {
              attributes: {
                identifier: 'srv12345',
                name: 'India Paper SMP',
                node: 'mumbai-01',
                limits: { memory: 3072 },
                relationships: {
                  allocations: {
                    data: [{ attributes: { ip: '203.0.113.10', port: 25565, is_default: true } }],
                  },
                },
              },
            },
          ],
        }),
        { status: 200 },
      );
    }

    if (url.endsWith('/resources')) {
      return new Response(
        JSON.stringify({
          attributes: {
            current_state: 'running',
            resources: { cpu_absolute: 24.5, memory_bytes: 1073741824, disk_bytes: 536870912, uptime: 120000 },
          },
        }),
        { status: 200 },
      );
    }

    if (url.endsWith('/power')) {
      return new Response(null, { status: 204 });
    }

    return new Response(JSON.stringify({ data: [] }), { status: 200 });
  };

  const provider = new PterodactylProvider({
    panelUrl: 'https://panel.example.com',
    apiKey: 'ptlc_test_token',
    fetchImpl: fakeFetch,
  });

  assert.equal(provider.isConfigured(), true);
  const servers = await provider.listServers();
  assert.equal(servers.length, 1);
  assert.equal(servers[0].address, '203.0.113.10:25565');
  assert.equal(servers[0].isDemo, false);

  const status = await provider.getServerStatus('srv12345');
  assert.equal(status.status, 'online');
  assert.equal(status.memoryUsedMb, 1024);

  const started = await provider.startServer('srv12345');
  assert.match(started.message, /Start signal sent/);

  await assert.rejects(() => provider.createServer({
    name: 'Test',
    software: 'paper',
    edition: 'crossplay',
    mcVersion: '1.21.4',
    memoryMb: 2048,
    maxPlayers: 20,
  }), ProviderUnsupportedError);

  await assert.rejects(() => provider.getPlayerCount('srv12345'), ProviderUnsupportedError);
  await assert.rejects(() => provider.getConsoleOutput('srv12345'), ProviderUnsupportedError);
});

test('ExarotonProvider handles documented REST v1 endpoints, exposes billing warning, and rejects unsupported ops', async () => {
  const fakeFetch: typeof fetch = async (input) => {
    const url = String(input);
    if (url.endsWith('/v1/account')) {
      return new Response(JSON.stringify({ success: true, data: { name: 'Owner', credits: 5 } }), { status: 200 });
    }
    if (url.endsWith('/v1/servers')) {
      return new Response(
        JSON.stringify({
          success: true,
          data: [
            {
              id: 'exa_1234',
              name: 'Crossplay SMP',
              address: 'crossplay.exaroton.me',
              port: 25565,
              status: 1,
              software: { name: 'PaperMC', version: '1.21.4' },
              players: { count: 3, max: 20 },
            },
          ],
        }),
        { status: 200 },
      );
    }
    if (url.endsWith('/v1/servers/exa_1234')) {
      return new Response(
        JSON.stringify({
          success: true,
          data: { status: 1, players: { count: 3, max: 20, list: ['Alex', 'Steve', 'Sam'] } },
        }),
        { status: 200 },
      );
    }
    return new Response(JSON.stringify({ success: true, data: { content: 'Done (2.1s)!' } }), { status: 200 });
  };

  const provider = new ExarotonProvider({ apiToken: 'test_exa_token', fetchImpl: fakeFetch });
  assert.ok(provider.billingWarning && provider.billingWarning.includes('5 free trial credits'));

  const health = await provider.checkHealth();
  assert.equal(health.status, 'connected');
  assert.equal(health.accountInfo?.credits, 5);

  const players = await provider.getPlayerCount('exa_1234');
  assert.equal(players.online, 3);
  assert.deepEqual(players.players, ['Alex', 'Steve', 'Sam']);

  const logs = await provider.getConsoleOutput('exa_1234');
  assert.equal(logs.lines[0], 'Done (2.1s)!');

  const started = await provider.startServer('exa_1234');
  assert.match(started.message, /Start requested/);

  await assert.rejects(() => provider.listFiles('exa_1234'), ProviderUnsupportedError);
  await assert.rejects(() => provider.listBackups('exa_1234'), ProviderUnsupportedError);
});

test('Unconfigured providers report not_configured cleanly without throwing on health check', async () => {
  const registry = new ProviderRegistry();
  registry.register(new PterodactylProvider({ panelUrl: '', apiKey: '' }));
  registry.register(new ExarotonProvider({ apiToken: '' }));

  const health = await registry.checkAllHealth();
  assert.equal(health.hasConnectedProvider, false);
  assert.equal(health.activeProviderId, null);
  assert.equal(health.providers.every((p) => p.status === 'not_configured'), true);

  const ptero = registry.get('pterodactyl')!;
  await assert.rejects(() => ptero.listServers(), ProviderNotConfiguredError);
});

test('Provider discovery catalog and codebase contain zero Oracle Cloud references', () => {
  const catalogJson = JSON.stringify(PROVIDER_DISCOVERY_CATALOG).toLowerCase();
  assert.equal(catalogJson.includes('oracle'), false);
  assert.equal(catalogJson.includes('oci'), false);

  const readme = fs.readFileSync(path.resolve(process.cwd(), 'README.md'), 'utf8').toLowerCase();
  assert.equal(readme.includes('oracle'), false);
});
