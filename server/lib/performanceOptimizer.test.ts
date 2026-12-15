import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  createDefaultServerConfig,
  generateAllServerFiles,
  generateBukkitYml,
  generatePaperGlobalYml,
  generatePaperWorldDefaultsYml,
  generateSpigotYml,
  generateWorkflowYaml,
  validateServerConfig,
} from './minecraftGenerator';
import {
  analyzeServerPerformance,
  applyOptimizationPatch,
  buildFourPlayerOptimalPatch,
  computeConfigDiff,
  computeConfigHealthScore,
  computeLivePerformanceScore,
  detectLagIssues,
  parseConsoleMetrics,
  selectJvmGcFlags,
  validateOptimizationSettings,
  type LiveServerTelemetry,
} from './performanceOptimizer';
import { isPrivateOrReservedIp, parsePublicTarget } from './networkDiagnostics';

test('selectJvmGcFlags tunes Aikar G1GC specifically for 12GB RAM vs <=8GB RAM', () => {
  const std = selectJvmGcFlags(6144, 'auto');
  assert.equal(std.profileApplied, 'aikar_standard');
  assert.equal(std.g1HeapRegionSize, '8M');
  assert.equal(std.g1NewSizePercent, 30);

  const large12gb = selectJvmGcFlags(12288, 'auto');
  assert.equal(large12gb.profileApplied, 'aikar_12gb');
  assert.equal(large12gb.g1HeapRegionSize, '16M');
  assert.equal(large12gb.g1NewSizePercent, 40);
  assert.equal(large12gb.g1MaxNewSizePercent, 50);
  assert.equal(large12gb.initiatingHeapOccupancyPercent, 20);
  assert.ok(large12gb.flags.includes('-XX:G1HeapRegionSize=16M'));
});

test('PaperMC, Bukkit, Spigot configs and 12GB workflow YAML generate cleanly and pass bash -n syntax validation', () => {
  const cfg = validateServerConfig({
    ramMb: 12288,
    maxPlayers: 4,
    viewDistance: 6,
    simulationDistance: 5,
    networkingMode: 'pinggy',
    optimization: {
      redstoneImpl: 'ALTERNATE_CURRENT',
      syncChunkWrites: false,
      hopperDisableMoveEvent: true,
      preventMovingIntoUnloadedChunks: true,
      gcProfile: 'auto',
    },
  });

  assert.equal(cfg.ramMb, 12288);

  const paperWorld = generatePaperWorldDefaultsYml(cfg);
  assert.match(paperWorld, /redstone-implementation: ALTERNATE_CURRENT/);
  assert.match(paperWorld, /disable-move-event: true/);
  assert.match(paperWorld, /prevent-moving-into-unloaded-chunks: true/);
  assert.match(paperWorld, /per-player-mob-spawns: true/);
  assert.match(paperWorld, /max-auto-save-chunks-per-tick: 8/);

  const paperGlobal = generatePaperGlobalYml(cfg);
  assert.match(paperGlobal, /chunk-system:/);
  assert.match(paperGlobal, /worker-threads: -1/);
  assert.match(paperGlobal, /timings:\n  enabled: false/);

  const bukkit = generateBukkitYml(cfg);
  assert.match(bukkit, /monsters: 50/);
  assert.match(bukkit, /animals: 10/);

  const spigot = generateSpigotYml(cfg);
  assert.match(spigot, /entity-activation-range:/);
  assert.match(spigot, /entity-tracking-range:/);
  assert.match(spigot, /arrow-despawn-rate: 300/);
  assert.match(spigot, /item-despawn-rate: 6000/);
  assert.match(spigot, /hopper-transfer: 8/);

  const allFiles = generateAllServerFiles(cfg);
  const paths = allFiles.map((f) => f.path);
  assert.ok(paths.includes('server/bukkit.yml'));
  assert.ok(paths.includes('server/config/paper-world-defaults.yml'));
  assert.ok(paths.includes('server/config/paper-global.yml'));
  const serverProps = allFiles.find((f) => f.path === 'server/server.properties')?.content ?? '';
  assert.match(serverProps, /use-native-transport=true/);
  assert.match(serverProps, /rate-limit=0/);

  // Verify the workflow preserves 12GB RAM, contains both Aikar 12GB & Standard flags, and collects real telemetry
  const yaml = generateWorkflowYaml(cfg);
  assert.match(yaml, /G1HeapRegionSize=16M/);
  assert.match(yaml, /G1NewSizePercent=40/);
  assert.match(yaml, /G1NewSizePercent=30/);
  assert.match(yaml, /MAX_RUNNER_HEAP=\$\(\(TOTAL_MEM_MB - 2048\)\)/);
  assert.match(yaml, /CLEAN_LOG_TAIL=/);
  assert.match(yaml, /echo "tps" >&3/);
  assert.match(yaml, /echo "mspt" >&3/);
  assert.match(yaml, /telemetry: \$telem/);

  // Extract the main Run PaperMC Server Session bash script and validate with bash -n
  const marker = '      - name: Run PaperMC Server Session';
  const startIdx = yaml.indexOf(marker);
  assert.ok(startIdx > 0, 'Run PaperMC Server Session step must exist');
  const runIdx = yaml.indexOf('        run: |\n', startIdx);
  assert.ok(runIdx > 0, 'run: | block must exist');
  const afterRun = yaml.slice(runIdx + '        run: |\n'.length);
  const endMatch = afterRun.match(/\n      - name: /);
  const scriptBlock = (endMatch ? afterRun.slice(0, endMatch.index) : afterRun)
    .split('\n')
    .map((line) => (line.startsWith('          ') ? line.slice(10) : line))
    .join('\n')
    .replace(/\$\{\{[^}]+\}\}/g, '12345');

  execFileSync('bash', ['-n'], { input: scriptBlock, stdio: ['pipe', 'pipe', 'pipe'] });
});

test('parseConsoleMetrics extracts real PaperMC TPS, MSPT, player count, lag spikes, and plugin warnings', () => {
  const sampleLog = [
    '[12:00:01 INFO]: TPS from last 1m, 5m, 15m: *20.0, 19.45, 18.92',
    '[12:00:01 INFO]: Tick times (min/med/max):',
    '[12:00:01 INFO]: 5s: 14.2/28.6/47.9',
    '[12:00:02 INFO]: There are 4 of a max of 10 players online: Alex, Steve, Sam, Priya',
    "[12:00:10 WARN]: Can't keep up! Is the server overloaded? Running 2150ms or 43 ticks behind",
    '[12:00:12 WARN]: [HeavyPlugin] Task #42 for HeavyPlugin v1.0 generated an exception',
  ];

  const parsed = parseConsoleMetrics(sampleLog);
  assert.equal(parsed.tps1m, 20);
  assert.equal(parsed.tps5m, 19.45);
  assert.equal(parsed.tps15m, 18.92);
  assert.equal(parsed.msptAvg, 28.6);
  assert.equal(parsed.msptMax, 47.9);
  assert.equal(parsed.playerCount, 4);
  assert.equal(parsed.maxPlayers, 10);
  assert.equal(parsed.lagSpikeCount, 1);
  assert.equal(parsed.pluginWarnings.length, 1);
  assert.match(parsed.pluginWarnings[0], /HeavyPlugin/);
});

test('Performance scoring never fabricates live score when offline and accurately scores live lag telemetry', () => {
  const cfg = createDefaultServerConfig();
  assert.equal(computeLivePerformanceScore(null), null);
  assert.equal(computeConfigHealthScore(cfg), 100);

  const healthyTelemetry: LiveServerTelemetry = {
    collectedAt: '2026-12-14T00:00:00Z',
    tps1m: 20.0,
    tps5m: 20.0,
    tps15m: 19.95,
    msptAvg: 16.5,
    msptMax: 24.0,
    cpuUsagePct: 42.0,
    cpuCores: 4,
    loadAvg1m: 1.4,
    ramUsedMb: 5200,
    ramAllocatedMb: 12288,
    runnerTotalRamMb: 16000,
    gcYoungCount: 18,
    gcFullCount: 0,
    gcTotalPauseSec: 0.42,
    playerCount: 4,
    maxPlayers: 10,
    entityCount: 180,
    loadedChunks: 620,
    diskReadKbPerSec: 120,
    diskWriteKbPerSec: 340,
    uptimeSeconds: 1800,
    lagSpikeCount: 0,
    pluginWarnings: [],
    networkProbe: { target: 'agent.warden.cloud:443', dnsMs: 12, tcpRttMs: 28, jitterMs: 4, packetLossPct: 0 },
  };
  assert.equal(computeLivePerformanceScore(healthyTelemetry), 100);

  const laggingTelemetry: LiveServerTelemetry = {
    ...healthyTelemetry,
    tps1m: 16.2,
    msptAvg: 58.4,
    msptMax: 112.0,
    cpuUsagePct: 95.0,
    ramUsedMb: 11500,
    gcFullCount: 4,
    entityCount: 920,
    lagSpikeCount: 3,
  };
  const lagScore = computeLivePerformanceScore(laggingTelemetry);
  assert.ok(lagScore !== null && lagScore < 35, `Expected low live score under heavy lag, got ${lagScore}`);

  const issues = detectLagIssues(cfg, laggingTelemetry);
  const categories = new Set(issues.map((i) => i.category));
  assert.ok(categories.has('mspt'));
  assert.ok(categories.has('tps'));
  assert.ok(categories.has('cpu'));
  assert.ok(categories.has('memory_gc'));
  assert.ok(categories.has('entities'));
  for (const issue of issues) {
    assert.ok(issue.detectedProblem.length > 5);
    assert.ok(issue.rootCause.length > 10);
    assert.ok(issue.recommendedFix.length > 10);
  }
});

test('Safe optimization patch preserves 12GB RAM, avoids unnecessary edits, and computes exact diffs', () => {
  const unoptimized = validateServerConfig({
    ramMb: 12288,
    viewDistance: 10,
    simulationDistance: 8,
    enabledPlugins: ['geyser', 'floodgate'],
    optimization: {
      redstoneImpl: 'VANILLA',
      syncChunkWrites: true,
      hopperDisableMoveEvent: false,
      preventMovingIntoUnloadedChunks: false,
      gcProfile: 'aikar_standard',
    },
  });

  const beforeAnalysis = analyzeServerPerformance(unoptimized, null);
  assert.equal(beforeAnalysis.mode, 'offline_audit');
  assert.equal(beforeAnalysis.performanceScore, null);
  assert.ok(beforeAnalysis.configHealthScore < 50);
  assert.ok(beforeAnalysis.fourPlayerDiff.length >= 6);

  const patch = buildFourPlayerOptimalPatch(unoptimized);
  const optimized = applyOptimizationPatch(unoptimized, patch);

  // Must preserve 12GB RAM!
  assert.equal(optimized.ramMb, 12288);
  assert.equal(optimized.viewDistance, 6);
  assert.equal(optimized.simulationDistance, 5);
  assert.equal(validateOptimizationSettings(optimized.optimization).redstoneImpl, 'ALTERNATE_CURRENT');
  assert.equal(validateOptimizationSettings(optimized.optimization).syncChunkWrites, false);
  assert.equal(validateOptimizationSettings(optimized.optimization).gcProfile, 'auto');
  assert.ok(optimized.enabledPlugins.includes('spark'));

  // Applying a second time produces zero diff (avoids unnecessary changes)
  const secondPatch = buildFourPlayerOptimalPatch(optimized);
  const secondDiff = computeConfigDiff(optimized, applyOptimizationPatch(optimized, secondPatch));
  assert.equal(secondDiff.entries.length, 0);
  assert.equal(secondDiff.requiresRestart, false);
});

test('Network diagnostics target parser blocks loopback, private, and cloud metadata SSRF targets', () => {
  assert.equal(isPrivateOrReservedIp('127.0.0.1'), true);
  assert.equal(isPrivateOrReservedIp('169.254.169.254'), true);
  assert.equal(isPrivateOrReservedIp('10.0.0.5'), true);
  assert.equal(isPrivateOrReservedIp('192.168.1.10'), true);
  assert.equal(isPrivateOrReservedIp('::1'), true);
  assert.equal(isPrivateOrReservedIp('1.1.1.1'), false);

  assert.throws(() => parsePublicTarget('localhost:25565', 25565));
  assert.throws(() => parsePublicTarget('127.0.0.1:8080', 25565));
  assert.throws(() => parsePublicTarget('169.254.169.254:80', 80));

  const valid = parsePublicTarget('agent.warden.cloud:443', 25565);
  assert.deepEqual(valid, { host: 'agent.warden.cloud', port: 443 });
});
