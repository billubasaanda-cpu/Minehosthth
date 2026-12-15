import test from 'node:test';
import assert from 'node:assert/strict';
import { zipSync, strToU8 } from 'fflate';
import {
  computeSessionTiming,
  createDefaultServerConfig,
  generateAllServerFiles,
  generateGeyserConfigYml,
  generateServerProperties,
  generateWorkflowYaml,
  validateCustomPluginUrl,
  validateServerConfig,
} from './minecraftGenerator';
import {
  APK_ARTIFACT_NAME,
  APK_WORKFLOW_FILENAME,
  generateAndroidApkFiles,
  validateApkAppUrl,
} from './apkBuilderGenerator';
import {
  consumeOAuthState,
  createOAuthState,
  deleteSession,
  getRedirectUri,
  getSession,
  isAllowedRequestOrigin,
  renderOAuthCallbackHtml,
  saveSession,
} from './oauthHelpers';
import { GitHubClient, validateRepoSegment } from './githubClient';
import { deriveServerRuntimeStatus } from '../routes/minehostApi';

test('validateServerConfig enforces PaperMC defaults, cracked Java, >4GB RAM (6GB default, 12GB cap), all plugins, and <6h session cap', () => {
  const def = createDefaultServerConfig();
  assert.equal(def.maxPlayers, 10);
  assert.equal(def.onlineMode, false);
  assert.equal(def.geyserEnabled, true);
  assert.equal(def.floodgateEnabled, true);
  assert.equal(def.javaPort, 25565);
  assert.equal(def.bedrockPort, 19132);
  assert.equal(def.ramMb, 6144);
  assert.equal(def.networkingMode, 'pinggy');
  assert.ok(def.enabledPlugins.includes('skinsrestorer'));
  assert.equal(def.enabledPlugins.includes('libre-login'), false);
  assert.ok(def.enabledPlugins.includes('viabackwards'));
  assert.ok(def.enabledPlugins.includes('essentialsx'));
  assert.ok(def.maxSessionMinutes <= 345);

  // Attempting to exceed 6h or 12GB RAM is clamped safely
  const clamped = validateServerConfig({
    ramMb: 32768,
    maxSessionMinutes: 999,
    maxPlayers: 10,
    serverName: 'Test\nInjected:\tServer',
  });
  assert.equal(clamped.ramMb, 12288);
  assert.equal(clamped.maxSessionMinutes, 345);
  assert.equal(clamped.serverName.includes('\n'), false);
});

test('validateCustomPluginUrl only allows trusted HTTPS .jar hosts', () => {
  const valid = validateCustomPluginUrl('https://cdn.modrinth.com/data/abc/versions/1/plugin.jar');
  assert.match(valid, /^https:\/\/cdn\.modrinth\.com/);
  assert.throws(() => validateCustomPluginUrl('http://cdn.modrinth.com/a.jar'), /HTTPS/i);
  assert.throws(() => validateCustomPluginUrl('https://evil.example.com/a.jar'), /allowlist/i);
  assert.throws(() => validateCustomPluginUrl('https://github.com/user/repo/archive.zip'), /\.jar/i);
});

test('generated server.properties, Geyser config.yml, and GitHub Actions YAML are valid and honest', () => {
  const cfg = validateServerConfig({
    serverName: 'Friends 4P SMP',
    mcVersion: '1.21.4',
    ramMb: 3072,
    maxPlayers: 4,
    onlineMode: false,
    geyserEnabled: true,
    floodgateEnabled: true,
    networkingMode: 'playit',
    maxSessionMinutes: 330,
  });

  const props = generateServerProperties(cfg);
  assert.match(props, /online-mode=false/);
  assert.match(props, /max-players=4/);
  assert.match(props, /server-port=25565/);
  assert.match(props, /sync-chunk-writes=false/);

  const geyser = generateGeyserConfigYml(cfg);
  assert.match(geyser, /port: 19132/);
  assert.match(geyser, /address: auto/);
  assert.match(geyser, /auth-type: floodgate/);

  const yaml = generateWorkflowYaml(cfg);
  assert.match(yaml, /runs-on: ubuntu-latest/);
  assert.match(yaml, /timeout-minutes: 355/);
  assert.match(yaml, /workflow_dispatch:/);
  assert.match(yaml, /fill\.papermc\.io\/v3\/projects\/paper/);
  assert.match(yaml, /download\.geysermc\.org\/v2\/projects\/geyser/);
  assert.match(yaml, /download\.geysermc\.org\/v2\/projects\/floodgate/);
  assert.match(yaml, /docker logs minehost-playit/);
  assert.match(yaml, /GEYSER_BEDROCK_TRANSPORT="both"/);
  assert.match(yaml, /GEYSER_BEDROCK_SIGNALING_STUN_DISCOVERY="false"/);
  assert.match(yaml, /GEYSER_ADVANCED_BEDROCK_COMPRESSION_LEVEL="1"/);
  assert.match(yaml, /G1NewSizePercent=30/);
  assert.match(yaml, /do NOT expose public inbound TCP\/UDP ports/i);

  const allFiles = generateAllServerFiles(cfg);
  const paths = allFiles.map((f) => f.path);
  assert.ok(paths.includes('.github/workflows/minehost-server.yml'));
  assert.ok(paths.includes('server/server.properties'));
  assert.ok(paths.includes('server/spigot.yml'));
  assert.ok(paths.includes('server/eula.txt'));
  assert.ok(paths.includes('server/plugins/Geyser-Spigot/config.yml'));
  assert.ok(paths.includes('minehost.config.json'));

  const tsCfg = validateServerConfig({ ...cfg, networkingMode: 'tailscale' });
  const tsGeyser = generateGeyserConfigYml(tsCfg);
  assert.match(tsGeyser, /mtu: 1200/);
  const tsYaml = generateWorkflowYaml(tsCfg);
  assert.match(tsYaml, /TAILSCALE_AUTHKEY/);
  assert.match(tsYaml, /tailscale up/);
  assert.match(tsYaml, /tailscale logout/);
  assert.match(tsYaml, /GEYSER_BEDROCK_SIGNALING_STUN_DISCOVERY="false"/);
  assert.match(tsYaml, /GEYSER_BEDROCK_SIGNALING_ADVERTISE_ADDRESSES=/);
  assert.match(tsYaml, /GEYSER_BEDROCK_TRANSPORT="both"/);
  assert.match(tsYaml, /rm -f plugins\/Geyser-Spigot\/config\.yml/);
  assert.match(tsYaml, /-DgeyserAdvertiseAddresses=/);
  assert.match(tsYaml, /consoleTail/);
  assert.match(tsYaml, /minehost-live\.json/);
  assert.match(tsYaml, /contents: write/);

  const pinggyCfg = validateServerConfig({ ...cfg, networkingMode: 'pinggy' });
  const pinggyYaml = generateWorkflowYaml(pinggyCfg);
  assert.match(pinggyYaml, /PINGGY_INSTALL_ONLY=1/);
  assert.match(pinggyYaml, /udp@free\.pinggy\.io/);
  assert.match(pinggyYaml, /tcp@free\.pinggy\.io/);
  assert.match(pinggyYaml, /publish_pinggy_live/);
  assert.match(pinggyYaml, /GEYSER_BEDROCK_TRANSPORT="nethernet"/);
  assert.match(pinggyYaml, /GEYSER_BEDROCK_SIGNALING_MODE="nxs"/);
  assert.match(pinggyYaml, /GEYSER_ADVANCED_NXS_ASSISTED_JOINS="true"/);
  assert.match(pinggyYaml, /-DgeyserAdvertiseAddresses=/);
  assert.match(pinggyYaml, /Players can join at /);
  assert.match(pinggyYaml, /pinggy" daemon stop/);
  assert.match(pinggyYaml, /minehost-live\.json/);
  assert.doesNotMatch(pinggyYaml, /GEYSER_BEDROCK_TRANSPORT="raknet"/);
});

test('computeSessionTiming accurately calculates remaining runtime against session and 6h limits', () => {
  const startedAt = new Date('2026-06-01T10:00:00Z').toISOString();
  const oneHourLater = Date.parse('2026-06-01T11:00:00Z');
  const timing = computeSessionTiming(startedAt, 330, oneHourLater);
  assert.ok(timing);
  assert.equal(timing.elapsedSeconds, 3600);
  assert.equal(timing.remainingSeconds, (330 - 60) * 60);
  assert.equal(timing.hardLimitRemainingSeconds, (360 - 60) * 60);
  assert.equal(timing.isNearLimit, false);
});

test('OAuth helpers enforce browser-bound single-use CSRF state, Origin checks, and server-side sessions', () => {
  const prevAppUrl = process.env['APP_URL'];
  process.env['APP_URL'] = 'https://minehost.run.app/';

  assert.equal(getRedirectUri('/auth/callback'), 'https://minehost.run.app/auth/callback');
  assert.equal(isAllowedRequestOrigin('https://minehost.run.app'), true);
  assert.equal(isAllowedRequestOrigin('https://evil.run.app'), false);
  assert.equal(isAllowedRequestOrigin(undefined), false);

  const { state, nonce } = createOAuthState();
  // Wrong nonce fails
  assert.equal(consumeOAuthState(state, 'wrong-nonce'), false);
  // State was consumed (single-use)
  assert.equal(consumeOAuthState(state, nonce), false);

  const pair2 = createOAuthState();
  assert.equal(consumeOAuthState(pair2.state, pair2.nonce), true);
  assert.equal(consumeOAuthState(pair2.state, pair2.nonce), false);

  saveSession('sid-1', 'gho_secret_token', {
    id: 42,
    login: 'octocat',
    name: 'Octo Cat',
    avatarUrl: 'https://avatars.githubusercontent.com/u/42',
    htmlUrl: 'https://github.com/octocat',
  });
  assert.equal(getSession('sid-1')?.accessToken, 'gho_secret_token');
  deleteSession('sid-1');
  assert.equal(getSession('sid-1'), null);

  const html = renderOAuthCallbackHtml(true);
  assert.match(html, /OAUTH_AUTH_SUCCESS/);
  assert.match(html, /window\.location\.origin/);

  if (prevAppUrl === undefined) delete process.env['APP_URL'];
  else process.env['APP_URL'] = prevAppUrl;
});

test('GitHubClient validates repo names, commits files, dispatches workflows, and extracts ZIP logs safely', async () => {
  assert.equal(validateRepoSegment('my-mc-server_1', 'repository'), 'my-mc-server_1');
  assert.throws(() => validateRepoSegment('../escape', 'repository'));

  const zipBytes = zipSync({
    '1_Run PaperMC Server Session.txt': strToU8('[12:00:01 INFO]: Done (4.2s)! For help, type "help"\n'),
  });

  const fakeFetch: typeof fetch = async (input, init) => {
    const url = String(input);
    const method = init?.method || 'GET';

    if (url.endsWith('/user')) {
      return new Response(
        JSON.stringify({ id: 7, login: 'builder', name: 'Builder', avatar_url: 'https://a', html_url: 'https://github.com/builder' }),
        { status: 200 },
      );
    }
    if (url.includes('/contents/') && method === 'GET') {
      return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
    }
    if (url.includes('/contents/') && method === 'PUT') {
      return new Response(JSON.stringify({ content: { sha: 'abc' } }), { status: 201 });
    }
    if (url.endsWith('/dispatches') && method === 'POST') {
      return new Response(null, { status: 204 });
    }
    if (url.endsWith('/logs')) {
      return new Response(Buffer.from(zipBytes), { status: 200 });
    }
    return new Response(JSON.stringify({}), { status: 200 });
  };

  const gh = new GitHubClient(fakeFetch);
  const user = await gh.getAuthenticatedUser('token');
  assert.equal(user.login, 'builder');

  const files = generateAllServerFiles(createDefaultServerConfig());
  const committed = await gh.commitGeneratedFiles('token', 'builder', 'mc-repo', 'main', files, 'init');
  assert.equal(committed.commitCount, files.length);

  await gh.dispatchServerWorkflow('token', 'builder', 'mc-repo', 'main', {
    mc_version: '1.21.4',
    ram_mb: '3072',
    max_minutes: '330',
  });

  const logs = await gh.getWorkflowRunLogs('token', 'builder', 'mc-repo', 99);
  assert.equal(logs.available, true);
  assert.ok(logs.lines.some((l) => l.includes('Done (4.2s)!')));
});

test('deriveServerRuntimeStatus maps real GitHub Actions run and step states accurately', () => {
  assert.equal(deriveServerRuntimeStatus(null, []), 'offline');
  assert.equal(
    deriveServerRuntimeStatus(
      {
        id: 1,
        runNumber: 1,
        name: 'MineHost',
        status: 'queued',
        conclusion: null,
        htmlUrl: 'https://github.com',
        createdAt: '2026-06-01T10:00:00Z',
        runStartedAt: null,
        updatedAt: '2026-06-01T10:00:00Z',
        event: 'workflow_dispatch',
      },
      [],
    ),
    'starting',
  );
  assert.equal(
    deriveServerRuntimeStatus(
      {
        id: 1,
        runNumber: 1,
        name: 'MineHost',
        status: 'in_progress',
        conclusion: null,
        htmlUrl: 'https://github.com',
        createdAt: '2026-06-01T10:00:00Z',
        runStartedAt: '2026-06-01T10:00:10Z',
        updatedAt: '2026-06-01T10:01:00Z',
        event: 'workflow_dispatch',
      },
      [
        {
          id: 10,
          name: 'Run PaperMC Server',
          status: 'in_progress',
          conclusion: null,
          startedAt: '2026-06-01T10:00:10Z',
          completedAt: null,
          htmlUrl: 'https://github.com',
          steps: [{ name: 'Run PaperMC Server Session', status: 'in_progress', conclusion: null, number: 6 }],
        },
      ],
    ),
    'online',
  );
});

test('generateAndroidApkFiles produces valid Gradle project and GitHub Actions APK workflow', () => {
  assert.equal(
    validateApkAppUrl('https://ais-pre-example.run.app/'),
    'https://ais-pre-example.run.app',
  );
  assert.throws(() => validateApkAppUrl('ftp://bad.example.com'));

  const files = generateAndroidApkFiles({
    appUrl: 'https://ais-pre-example.run.app',
    appName: 'MineHost SMP',
  });
  const paths = files.map((f) => f.path);
  assert.ok(paths.includes(`.github/workflows/${APK_WORKFLOW_FILENAME}`));
  assert.ok(paths.includes('android-app/app/build.gradle'));
  assert.ok(paths.includes('android-app/app/src/main/java/com/minehost/app/MainActivity.java'));
  assert.ok(paths.includes('android-app/app/src/main/AndroidManifest.xml'));

  const workflow = files.find((f) => f.path.endsWith(APK_WORKFLOW_FILENAME))?.content ?? '';
  assert.match(workflow, /gradle :app:assembleDebug/);
  assert.match(workflow, new RegExp(APK_ARTIFACT_NAME));
  assert.match(workflow, /VITE_STANDALONE_APK: "true"/);
  assert.match(workflow, /cp -r dist\/\. android-app\/app\/src\/main\/assets\//);
  assert.match(workflow, /gh release upload "minehost-apk-latest"/);
  assert.match(workflow, /contents: write/);

  const mainJava = files.find((f) => f.path.endsWith('MainActivity.java'))?.content ?? '';
  assert.match(mainJava, /new WebView\(this\)/);
  assert.match(mainJava, /WebViewAssetLoader/);
  assert.match(mainJava, /appassets\.androidplatform\.net/);
  assert.match(mainJava, /setDomStorageEnabled\(true\)/);
  assert.match(mainJava, /setAcceptThirdPartyCookies/);
  assert.match(mainJava, /shouldInterceptRequest/);
  assert.match(mainJava, /CustomTabsIntent/);

  const appGradle = files.find((f) => f.path === 'android-app/app/build.gradle')?.content ?? '';
  assert.match(appGradle, /versionCode 3/);
  assert.match(appGradle, /versionName "3\.0\.0"/);
  assert.match(appGradle, /androidx\.webkit:webkit:1\.11\.0/);
});
