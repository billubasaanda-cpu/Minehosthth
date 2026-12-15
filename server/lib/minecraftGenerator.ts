import {
  createDefaultOptimizationSettings,
  validateOptimizationSettings,
  type PaperOptimizationSettings,
} from './performanceOptimizer';

export type DifficultyMode = 'peaceful' | 'easy' | 'normal' | 'hard';
export type GameModeType = 'survival' | 'creative' | 'adventure' | 'spectator';
export type NetworkingMode = 'none' | 'pinggy' | 'playit' | 'tailscale' | 'custom_tunnel';

export interface CuratedPluginDefinition {
  id: string;
  name: string;
  category: 'Crossplay' | 'Protocol' | 'Cracked' | 'Essentials' | 'Performance' | 'Permissions';
  description: string;
  requiredForCrossplay?: boolean;
  sourceLabel: string;
  /** Official download strategy used inside the GitHub Actions workflow */
  downloadStrategy: 'geyser_api' | 'floodgate_api' | 'modrinth_slug';
  projectSlug: string;
  fileName: string;
  defaultEnabled: boolean;
}

export interface MineHostServerConfig {
  serverName: string;
  mcVersion: string;
  ramMb: number;
  maxPlayers: number;
  onlineMode: boolean; // false = Cracked Java support
  difficulty: DifficultyMode;
  gamemode: GameModeType;
  pvp: boolean;
  allowNether: boolean;
  allowFlight: boolean;
  enableCommandBlock: boolean;
  hardcore: boolean;
  whiteList: boolean;
  spawnMonsters: boolean;
  spawnAnimals: boolean;
  spawnNpcs: boolean;
  levelSeed: string;
  spawnProtection: number;
  viewDistance: number;
  simulationDistance: number;
  motd: string;
  javaPort: number;
  bedrockPort: number;
  geyserEnabled: boolean;
  floodgateEnabled: boolean;
  networkingMode: NetworkingMode;
  verifiedJavaAddress: string;
  verifiedBedrockAddress: string;
  maxSessionMinutes: number; // Strictly <= 345 to stay under GitHub Actions 360-minute (6h) hard limit
  autoSaveWorldBackup: boolean;
  enabledPlugins: string[];
  customPluginUrls: string[];
  optimization?: PaperOptimizationSettings;
}

export interface GeneratedRepoFile {
  path: string;
  content: string;
  description: string;
}

export const SUPPORTED_MC_VERSIONS = [
  '1.21.11',
  '1.21.4',
  '1.21.3',
  '1.21.1',
  '1.20.6',
  '1.20.4',
  '1.20.1',
  '1.19.4',
] as const;

export const GITHUB_ACTIONS_HARD_LIMIT_MINUTES = 360; // 6 hours
export const SAFE_MAX_SESSION_MINUTES = 345; // 5h 45m — leaves 15m for PaperMC stop & world backup

export const CURATED_PLUGINS: CuratedPluginDefinition[] = [
  {
    id: 'geyser',
    name: 'GeyserMC (Spigot)',
    category: 'Crossplay',
    description: 'Allows Minecraft Bedrock players (Android, iOS, Windows, Consoles) to join your PaperMC Java server over UDP 19132.',
    requiredForCrossplay: true,
    sourceLabel: 'download.geysermc.org',
    downloadStrategy: 'geyser_api',
    projectSlug: 'geyser',
    fileName: 'Geyser-Spigot.jar',
    defaultEnabled: true,
  },
  {
    id: 'floodgate',
    name: 'Floodgate',
    category: 'Crossplay',
    description: 'Lets Bedrock Edition players connect to GeyserMC without owning a paid Minecraft Java account.',
    requiredForCrossplay: true,
    sourceLabel: 'download.geysermc.org',
    downloadStrategy: 'floodgate_api',
    projectSlug: 'floodgate',
    fileName: 'floodgate-spigot.jar',
    defaultEnabled: true,
  },
  {
    id: 'viaversion',
    name: 'ViaVersion',
    category: 'Protocol',
    description: 'Allows players running newer Minecraft Java clients (including TLauncher, Pojav, SKLauncher) to join.',
    sourceLabel: 'Modrinth (Paper)',
    downloadStrategy: 'modrinth_slug',
    projectSlug: 'viaversion',
    fileName: 'ViaVersion.jar',
    defaultEnabled: true,
  },
  {
    id: 'viabackwards',
    name: 'ViaBackwards',
    category: 'Protocol',
    description: 'Allows players on older Minecraft client versions to connect seamlessly alongside ViaVersion.',
    sourceLabel: 'Modrinth (Paper)',
    downloadStrategy: 'modrinth_slug',
    projectSlug: 'viabackwards',
    fileName: 'ViaBackwards.jar',
    defaultEnabled: true,
  },
  {
    id: 'viarewind',
    name: 'ViaRewind',
    category: 'Protocol',
    description: 'Adds legacy Minecraft 1.8 / 1.7 PvP client support alongside ViaVersion and ViaBackwards.',
    sourceLabel: 'Modrinth (Paper)',
    downloadStrategy: 'modrinth_slug',
    projectSlug: 'viarewind',
    fileName: 'ViaRewind.jar',
    defaultEnabled: true,
  },
  {
    id: 'skinsrestorer',
    name: 'SkinsRestorer',
    category: 'Cracked',
    description: 'Restores custom & Mojang player skins on cracked (online-mode=false) Java servers with /skin.',
    sourceLabel: 'Modrinth (Paper)',
    downloadStrategy: 'modrinth_slug',
    projectSlug: 'skinsrestorer',
    fileName: 'SkinsRestorer.jar',
    defaultEnabled: true,
  },
  {
    id: 'libre-login',
    name: 'LibreLogin',
    category: 'Cracked',
    description: 'Optional password auth (/register, /login). Requires ProtocolLib on standalone Paper — keep OFF for Bedrock/Tailscale servers to avoid "An error has occurred" kicks.',
    sourceLabel: 'Modrinth (Paper)',
    downloadStrategy: 'modrinth_slug',
    projectSlug: 'libre-login',
    fileName: 'LibreLogin.jar',
    defaultEnabled: false,
  },
  {
    id: 'essentialsx',
    name: 'EssentialsX',
    category: 'Essentials',
    description: 'Core survival commands (/home, /tpa, /spawn, /warp, /back, /kit) for SMP servers.',
    sourceLabel: 'Modrinth (Paper)',
    downloadStrategy: 'modrinth_slug',
    projectSlug: 'essentialsx',
    fileName: 'EssentialsX.jar',
    defaultEnabled: true,
  },
  {
    id: 'luckperms',
    name: 'LuckPerms',
    category: 'Permissions',
    description: 'Full-featured group, rank, and player permission manager for PaperMC servers.',
    sourceLabel: 'Modrinth (Paper)',
    downloadStrategy: 'modrinth_slug',
    projectSlug: 'luckperms',
    fileName: 'LuckPerms.jar',
    defaultEnabled: true,
  },
  {
    id: 'griefprevention',
    name: 'GriefPrevention',
    category: 'Essentials',
    description: 'Golden shovel land-claiming system to protect player bases, chests, and builds from griefing.',
    sourceLabel: 'Modrinth (Paper)',
    downloadStrategy: 'modrinth_slug',
    projectSlug: 'griefprevention',
    fileName: 'GriefPrevention.jar',
    defaultEnabled: true,
  },
  {
    id: 'gsit',
    name: 'GSit',
    category: 'Essentials',
    description: 'Lets players sit on stairs/slabs, lay down, crawl, and spin with simple commands.',
    sourceLabel: 'Modrinth (Paper)',
    downloadStrategy: 'modrinth_slug',
    projectSlug: 'gsit',
    fileName: 'GSit.jar',
    defaultEnabled: true,
  },
  {
    id: 'chunky',
    name: 'Chunky',
    category: 'Performance',
    description: 'Pre-generates world chunks smoothly to eliminate exploration lag on multi-player SMP worlds.',
    sourceLabel: 'Modrinth (Paper)',
    downloadStrategy: 'modrinth_slug',
    projectSlug: 'chunky',
    fileName: 'Chunky.jar',
    defaultEnabled: true,
  },
  {
    id: 'spark',
    name: 'Spark Profiler',
    category: 'Performance',
    description: 'Lightweight TPS, MSPT, GC, CPU, and plugin lag profiler (/spark tps, /spark health, /spark profiler) with zero gameplay impact.',
    sourceLabel: 'Modrinth (Paper)',
    downloadStrategy: 'modrinth_slug',
    projectSlug: 'spark',
    fileName: 'spark.jar',
    defaultEnabled: true,
  },
  {
    id: 'worldedit',
    name: 'WorldEdit',
    category: 'Essentials',
    description: 'In-game world editor (//wand, //set, //copy, //paste) for fast admin and creative building.',
    sourceLabel: 'Modrinth (Paper)',
    downloadStrategy: 'modrinth_slug',
    projectSlug: 'worldedit',
    fileName: 'WorldEdit.jar',
    defaultEnabled: true,
  },
];

const TRUSTED_PLUGIN_HOSTS = new Set([
  'download.geysermc.org',
  'cdn.modrinth.com',
  'hangarcdn.papermc.io',
  'github.com',
  'objects.githubusercontent.com',
  'ci.lucko.me',
]);

export function createDefaultServerConfig(): MineHostServerConfig {
  return {
    serverName: 'MineHost Survival SMP',
    mcVersion: '1.21.4',
    ramMb: 6144, // 6 GB RAM default (auto-capped safely to actual runner free memory)
    maxPlayers: 10,
    onlineMode: false, // Cracked Java support enabled by default
    difficulty: 'normal',
    gamemode: 'survival',
    pvp: true,
    allowNether: true,
    allowFlight: true,
    enableCommandBlock: true,
    hardcore: false,
    whiteList: false,
    spawnMonsters: true,
    spawnAnimals: true,
    spawnNpcs: true,
    levelSeed: '',
    spawnProtection: 0,
    viewDistance: 6,
    simulationDistance: 5,
    motd: 'MineHost GitHub — Smooth 6GB Java + Bedrock SMP',
    javaPort: 25565,
    bedrockPort: 19132,
    geyserEnabled: true,
    floodgateEnabled: true,
    networkingMode: 'pinggy',
    verifiedJavaAddress: '',
    verifiedBedrockAddress: '',
    maxSessionMinutes: 330, // 5h 30m default — comfortably under 6h GitHub Actions hard limit
    autoSaveWorldBackup: true,
    enabledPlugins: CURATED_PLUGINS.filter((p) => p.defaultEnabled).map((p) => p.id),
    customPluginUrls: [],
    optimization: createDefaultOptimizationSettings(),
  };
}

function sanitizeSingleLine(value: unknown, fallback: string, maxLen: number): string {
  const cleaned = String(value ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[^\x20-\x7E]/g, '')
    .trim()
    .slice(0, maxLen);
  return cleaned || fallback;
}

function sanitizeHostOrAddress(value: unknown): string {
  const raw = String(value ?? '').trim().slice(0, 128);
  if (!raw) return '';
  if (!/^[a-zA-Z0-9.\-:]+$/.test(raw)) {
    throw new Error('Address may only contain letters, numbers, dots, hyphens, and an optional :port.');
  }
  return raw;
}

export function validateCustomPluginUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`Invalid plugin URL: "${trimmed}"`);
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('Custom plugin URLs must use HTTPS.');
  }
  if (!TRUSTED_PLUGIN_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw new Error(
      `Host "${parsed.hostname}" is not in the trusted Minecraft plugin host allowlist (${Array.from(TRUSTED_PLUGIN_HOSTS).join(', ')}).`,
    );
  }
  if (!parsed.pathname.toLowerCase().endsWith('.jar')) {
    throw new Error('Custom plugin URL must point directly to a .jar file.');
  }
  return parsed.toString();
}

export type MineHostServerConfigInput = Omit<Partial<MineHostServerConfig>, 'optimization'> & {
  optimization?: Partial<PaperOptimizationSettings>;
};

export function validateServerConfig(input: MineHostServerConfigInput): MineHostServerConfig {
  const base = createDefaultServerConfig();

  const mcVersion = SUPPORTED_MC_VERSIONS.includes(input.mcVersion as (typeof SUPPORTED_MC_VERSIONS)[number])
    ? (input.mcVersion as string)
    : base.mcVersion;

  const ramNum = Number(input.ramMb ?? base.ramMb);
  const ramMb = Number.isFinite(ramNum) ? Math.min(12288, Math.max(2048, Math.round(ramNum / 512) * 512)) : base.ramMb;

  const playersNum = Number(input.maxPlayers ?? base.maxPlayers);
  const maxPlayers = Number.isFinite(playersNum) ? Math.min(50, Math.max(1, Math.round(playersNum))) : base.maxPlayers;

  const viewNum = Number(input.viewDistance ?? base.viewDistance);
  const viewDistance = Number.isFinite(viewNum) ? Math.min(12, Math.max(4, Math.round(viewNum))) : base.viewDistance;

  const simNum = Number(input.simulationDistance ?? base.simulationDistance);
  const simulationDistance = Number.isFinite(simNum)
    ? Math.min(10, Math.max(4, Math.round(simNum)))
    : base.simulationDistance;

  const spawnNum = Number(input.spawnProtection ?? base.spawnProtection);
  const spawnProtection = Number.isFinite(spawnNum) ? Math.min(32, Math.max(0, Math.round(spawnNum))) : 0;

  const javaPortNum = Number(input.javaPort ?? base.javaPort);
  const javaPort = Number.isFinite(javaPortNum) ? Math.min(65535, Math.max(1024, Math.round(javaPortNum))) : 25565;

  const bedrockPortNum = Number(input.bedrockPort ?? base.bedrockPort);
  const bedrockPort = Number.isFinite(bedrockPortNum)
    ? Math.min(65535, Math.max(1024, Math.round(bedrockPortNum)))
    : 19132;

  const sessionNum = Number(input.maxSessionMinutes ?? base.maxSessionMinutes);
  const maxSessionMinutes = Number.isFinite(sessionNum)
    ? Math.min(SAFE_MAX_SESSION_MINUTES, Math.max(30, Math.round(sessionNum)))
    : base.maxSessionMinutes;

  const difficulty: DifficultyMode = ['peaceful', 'easy', 'normal', 'hard'].includes(String(input.difficulty))
    ? (input.difficulty as DifficultyMode)
    : base.difficulty;

  const gamemode: GameModeType = ['survival', 'creative', 'adventure', 'spectator'].includes(String(input.gamemode))
    ? (input.gamemode as GameModeType)
    : base.gamemode;

  const networkingMode: NetworkingMode = ['none', 'pinggy', 'playit', 'tailscale', 'custom_tunnel'].includes(
    String(input.networkingMode),
  )
    ? (input.networkingMode as NetworkingMode)
    : base.networkingMode;

  const geyserEnabled = typeof input.geyserEnabled === 'boolean' ? input.geyserEnabled : base.geyserEnabled;
  const floodgateEnabled = geyserEnabled
    ? typeof input.floodgateEnabled === 'boolean'
      ? input.floodgateEnabled
      : base.floodgateEnabled
    : false;

  const knownPluginIds = new Set(CURATED_PLUGINS.map((p) => p.id));
  const rawPlugins = Array.isArray(input.enabledPlugins) ? input.enabledPlugins : base.enabledPlugins;
  const pluginSet = new Set(rawPlugins.filter((id) => typeof id === 'string' && knownPluginIds.has(id)));
  if (geyserEnabled) pluginSet.add('geyser');
  else pluginSet.delete('geyser');
  if (floodgateEnabled) pluginSet.add('floodgate');
  else pluginSet.delete('floodgate');

  const rawCustomUrls = Array.isArray(input.customPluginUrls) ? input.customPluginUrls : [];
  const customPluginUrls = rawCustomUrls
    .slice(0, 10)
    .map((u) => validateCustomPluginUrl(String(u)));

  return {
    serverName: sanitizeSingleLine(input.serverName, base.serverName, 48),
    mcVersion,
    ramMb,
    maxPlayers,
    onlineMode: typeof input.onlineMode === 'boolean' ? input.onlineMode : base.onlineMode,
    difficulty,
    gamemode,
    pvp: typeof input.pvp === 'boolean' ? input.pvp : base.pvp,
    allowNether: typeof input.allowNether === 'boolean' ? input.allowNether : base.allowNether,
    allowFlight: typeof input.allowFlight === 'boolean' ? input.allowFlight : base.allowFlight,
    enableCommandBlock:
      typeof input.enableCommandBlock === 'boolean' ? input.enableCommandBlock : base.enableCommandBlock,
    hardcore: typeof input.hardcore === 'boolean' ? input.hardcore : base.hardcore,
    whiteList: typeof input.whiteList === 'boolean' ? input.whiteList : base.whiteList,
    spawnMonsters: typeof input.spawnMonsters === 'boolean' ? input.spawnMonsters : base.spawnMonsters,
    spawnAnimals: typeof input.spawnAnimals === 'boolean' ? input.spawnAnimals : base.spawnAnimals,
    spawnNpcs: typeof input.spawnNpcs === 'boolean' ? input.spawnNpcs : base.spawnNpcs,
    levelSeed: String(input.levelSeed ?? '').replace(/[\r\n\t]+/g, '').trim().slice(0, 64),
    spawnProtection,
    viewDistance,
    simulationDistance,
    motd: sanitizeSingleLine(input.motd, base.motd, 100),
    javaPort,
    bedrockPort,
    geyserEnabled,
    floodgateEnabled,
    networkingMode,
    verifiedJavaAddress: sanitizeHostOrAddress(input.verifiedJavaAddress),
    verifiedBedrockAddress: sanitizeHostOrAddress(input.verifiedBedrockAddress),
    maxSessionMinutes,
    autoSaveWorldBackup:
      typeof input.autoSaveWorldBackup === 'boolean' ? input.autoSaveWorldBackup : base.autoSaveWorldBackup,
    enabledPlugins: Array.from(pluginSet),
    customPluginUrls,
    optimization: validateOptimizationSettings(input.optimization),
  };
}

function escapePropertiesValue(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/\r|\n/g, ' ');
}

function yamlQuoted(value: string): string {
  return JSON.stringify(value.replace(/[\r\n]+/g, ' '));
}

export function generateServerProperties(config: MineHostServerConfig): string {
  const opt = validateOptimizationSettings(config.optimization);
  return [
    '# Generated by MineHost GitHub — Optimized PaperMC server.properties',
    `# Server: ${config.serverName}`,
    'accepts-transfers=false',
    `allow-flight=${config.allowFlight}`,
    `allow-nether=${config.allowNether}`,
    'broadcast-console-to-ops=true',
    'broadcast-rcon-to-ops=true',
    `difficulty=${config.difficulty}`,
    `enable-command-block=${config.enableCommandBlock}`,
    'enable-jmx-monitoring=false',
    'enable-query=false',
    'enable-rcon=false',
    'enable-status=true',
    'enforce-secure-profile=false',
    `enforce-whitelist=${config.whiteList}`,
    `entity-broadcast-range-percentage=${opt.entityBroadcastRangePercentage}`,
    'force-gamemode=false',
    `gamemode=${config.gamemode}`,
    'generate-structures=true',
    `hardcore=${config.hardcore}`,
    'level-name=world',
    `level-seed=${escapePropertiesValue(config.levelSeed)}`,
    'level-type=minecraft\\:normal',
    `max-players=${config.maxPlayers}`,
    'max-tick-time=60000',
    `motd=${escapePropertiesValue(config.motd)}`,
    `network-compression-threshold=${opt.networkCompressionThreshold}`,
    `online-mode=${config.onlineMode}`,
    'pause-when-empty-seconds=0',
    `pvp=${config.pvp}`,
    'rate-limit=0',
    'server-ip=',
    `server-port=${config.javaPort}`,
    `simulation-distance=${config.simulationDistance}`,
    `spawn-animals=${config.spawnAnimals}`,
    `spawn-monsters=${config.spawnMonsters}`,
    `spawn-npcs=${config.spawnNpcs}`,
    `spawn-protection=${config.spawnProtection}`,
    `sync-chunk-writes=${opt.syncChunkWrites}`,
    'use-native-transport=true',
    `view-distance=${config.viewDistance}`,
    `white-list=${config.whiteList}`,
    '',
  ].join('\n');
}

export function generateSpigotYml(config?: MineHostServerConfig): string {
  const opt = validateOptimizationSettings(config?.optimization);
  return [
    '# Generated by MineHost GitHub — Low-Latency 20-TPS Entity & Hopper Optimization',
    'config-version: 12',
    'world-settings:',
    '  default:',
    `    mob-spawn-range: ${opt.mobSpawnRange}`,
    '    entity-activation-range:',
    `      animals: ${opt.entityActivationAnimals}`,
    `      monsters: ${opt.entityActivationMonsters}`,
    `      raiders: ${opt.entityActivationRaiders}`,
    `      misc: ${opt.entityActivationMisc}`,
    '      water: 12',
    `      villagers: ${opt.entityActivationVillagers}`,
    '      flying-monsters: 32',
    '      wake-up-inactive:',
    '        animals-max-per-tick: 4',
    '        animals-every: 1200',
    '        animals-for: 100',
    '        monsters-max-per-tick: 8',
    '        monsters-every: 400',
    '        monsters-for: 100',
    '        villagers-max-per-tick: 4',
    '        villagers-every: 600',
    '        villagers-for: 100',
    '        flying-monsters-max-per-tick: 8',
    '        flying-monsters-every: 200',
    '        flying-monsters-for: 100',
    '    entity-tracking-range:',
    `      players: ${opt.entityTrackingPlayers}`,
    `      animals: ${opt.entityTrackingAnimals}`,
    `      monsters: ${opt.entityTrackingMonsters}`,
    `      misc: ${opt.entityTrackingMisc}`,
    '      display: 64',
    '      other: 48',
    '    view-distance: default',
    '    simulation-distance: default',
    '    arrow-despawn-rate: 300',
    '    item-despawn-rate: 6000',
    '    merge-radius:',
    '      item: 3.5',
    '      exp: 4.0',
    '    hopper-amount: 1',
    '    ticks-per:',
    `      hopper-transfer: ${opt.hopperTransferTicks}`,
    `      hopper-check: ${opt.hopperCheckTicks}`,
    '',
  ].join('\n');
}

export function generateBukkitYml(config: MineHostServerConfig): string {
  const opt = validateOptimizationSettings(config.optimization);
  return [
    '# Generated by MineHost GitHub — Balanced 4-Player Mob Spawning & Autosave Tuning',
    'settings:',
    '  allow-end: true',
    '  warn-on-overload: true',
    '  permissions-file: permissions.yml',
    '  update-folder: update',
    '  plugin-profiling: false',
    '  connection-throttle: 4000',
    '  query-plugins: false',
    '  deprecated-verbose: default',
    '  shutdown-message: Server restarting cleanly to apply optimizations',
    '  minimum-api: none',
    '  use-map-color-cache: true',
    'spawn-limits:',
    `  monsters: ${opt.mobLimitMonsters}`,
    `  animals: ${opt.mobLimitAnimals}`,
    `  water-animals: ${opt.mobLimitWaterAnimals}`,
    `  water-ambient: ${opt.mobLimitWaterAmbient}`,
    '  water-underground-creature: 5',
    '  axolotls: 5',
    `  ambient: ${opt.mobLimitAmbient}`,
    'chunk-gc:',
    '  period-in-ticks: 400',
    'ticks-per:',
    '  animal-spawns: 400',
    '  monster-spawns: 2',
    '  water-spawns: 400',
    '  water-ambient-spawns: 400',
    '  water-underground-creature-spawns: 400',
    '  axolotl-spawns: 400',
    '  ambient-spawns: 400',
    '  autosave: 6000',
    '',
  ].join('\n');
}

export function generatePaperWorldDefaultsYml(config: MineHostServerConfig): string {
  const opt = validateOptimizationSettings(config.optimization);
  return [
    '# Generated by MineHost GitHub — Paper World Performance Optimization',
    '# Preserves normal Minecraft survival mechanics while cutting MSPT & block/chunk lag.',
    '_version: 31',
    'chunks:',
    '  auto-save-interval: default',
    '  delay-chunk-unloads-by: 10s',
    '  entity-per-chunk-save-limit:',
    '    arrow: 16',
    '    ender_pearl: 16',
    '    experience_orb: 16',
    '    fireball: 8',
    '    small_fireball: 8',
    '    snowball: 16',
    `  max-auto-save-chunks-per-tick: ${opt.maxAutoSaveChunksPerTick}`,
    `  prevent-moving-into-unloaded-chunks: ${opt.preventMovingIntoUnloadedChunks}`,
    'collisions:',
    '  max-entity-collisions: 4',
    'entities:',
    '  armor-stands:',
    '    do-collision-entity-lookups: false',
    '    tick: false',
    '  spawning:',
    '    alt-item-despawn-rate:',
    '      enabled: true',
    '      items:',
    '        cobblestone: 300',
    '        netherrack: 300',
    '        sand: 300',
    '        dirt: 300',
    '        gravel: 300',
    '    despawn-ranges:',
    '      monster:',
    '        soft: 28',
    '        hard: 96',
    `    per-player-mob-spawns: ${opt.perPlayerMobSpawns}`,
    'environment:',
    `  optimize-explosions: ${opt.optimizeExplosions}`,
    'hopper:',
    '  cooldown-when-full: true',
    `  disable-move-event: ${opt.hopperDisableMoveEvent}`,
    `  ignore-occluding-blocks: ${opt.hopperIgnoreOccludingBlocks}`,
    'misc:',
    `  redstone-implementation: ${opt.redstoneImpl}`,
    '  update-pathfinding-on-block-update: false',
    '',
  ].join('\n');
}

export function generatePaperGlobalYml(config: MineHostServerConfig): string {
  const opt = validateOptimizationSettings(config.optimization);
  const workerThreads = opt.chunkWorkerThreads > 0 ? opt.chunkWorkerThreads : -1;
  return [
    '# Generated by MineHost GitHub — Paper Global Chunk & Packet Tuning',
    '_version: 29',
    'chunk-system:',
    '  io-threads: -1',
    `  worker-threads: ${workerThreads}`,
    'misc:',
    '  max-joins-per-tick: 3',
    '  region-file-cache-size: 256',
    'packet-limiter:',
    '  all-packets:',
    '    action: KICK',
    '    interval: 7.0',
    '    max-packet-rate: 500.0',
    'player-auto-save:',
    '  max-per-tick: 10',
    '  rate: -1',
    'timings:',
    '  enabled: false',
    '',
  ].join('\n');
}

export function generateEulaTxt(): string {
  return [
    '# By changing the setting below to TRUE you are indicating your agreement to the Minecraft EULA',
    '# (https://aka.ms/MinecraftEULA).',
    'eula=true',
    '',
  ].join('\n');
}

export function generateGeyserConfigYml(config: MineHostServerConfig): string {
  const opt = validateOptimizationSettings(config.optimization);
  const authType = config.floodgateEnabled ? 'floodgate' : config.onlineMode ? 'online' : 'offline';
  return [
    '# Generated by MineHost GitHub for GeyserMC + Floodgate Crossplay',
    '# NOTE: GitHub Actions runners do not expose public inbound UDP 19132 directly.',
    '# Configure a UDP-capable tunnel (such as playit.gg) for Bedrock clients to connect.',
    'bedrock:',
    '  address: 0.0.0.0',
    `  port: ${config.bedrockPort}`,
    '  clone-remote-port: false',
    `  motd1: ${yamlQuoted(config.serverName)}`,
    `  motd2: ${yamlQuoted('Bedrock Crossplay via GeyserMC + Floodgate')}`,
    `  server-name: ${yamlQuoted(config.serverName)}`,
    `  compression-level: ${opt.geyserCompressionLevel}`,
    '  enable-proxy-protocol: false',
    'remote:',
    '  address: auto',
    `  port: ${config.javaPort}`,
    `  auth-type: ${authType}`,
    '  allow-password-authentication: false',
    '  use-proxy-protocol: false',
    '  forward-hostname: false',
    'floodgate-key-file: key.pem',
    'show-cooldown: title',
    'show-coordinates: true',
    ...(config.networkingMode === 'tailscale' ? ['mtu: 1200'] : []),
    'config-version: 4',
    '',
  ].join('\n');
}

export function generateWorkflowYaml(config: MineHostServerConfig): string {
  const opt = validateOptimizationSettings(config.optimization);
  const enabledCurated = CURATED_PLUGINS.filter((p) => config.enabledPlugins.includes(p.id));
  const pluginDownloadSteps: string[] = [];

  for (const plugin of enabledCurated) {
    if (plugin.downloadStrategy === 'geyser_api') {
      pluginDownloadSteps.push(
        `          echo "Downloading ${plugin.name}..."`,
        `          curl -fsSL "https://download.geysermc.org/v2/projects/geyser/versions/latest/builds/latest/downloads/spigot" -o "server/plugins/${plugin.fileName}"`,
      );
    } else if (plugin.downloadStrategy === 'floodgate_api') {
      pluginDownloadSteps.push(
        `          echo "Downloading ${plugin.name}..."`,
        `          curl -fsSL "https://download.geysermc.org/v2/projects/floodgate/versions/latest/builds/latest/downloads/spigot" -o "server/plugins/${plugin.fileName}"`,
      );
    } else if (plugin.category === 'Protocol') {
      pluginDownloadSteps.push(
        `          echo "Downloading ${plugin.name} (latest protocol build) from Modrinth..."`,
        `          PLUGIN_URL=$(curl -fsSL -H "User-Agent: MineHost-GitHub/1.0" "https://api.modrinth.com/v2/project/${plugin.projectSlug}/version?loaders=%5B%22paper%22,%22spigot%22,%22bukkit%22%5D" | jq -r '.[0].files[] | select(.primary == true or (.filename | endswith(".jar"))) | .url' | head -n 1)`,
        `          if [ -n "$PLUGIN_URL" ] && [ "$PLUGIN_URL" != "null" ]; then curl -fsSL -H "User-Agent: MineHost-GitHub/1.0" "$PLUGIN_URL" -o "server/plugins/${plugin.fileName}"; else echo "Warning: Could not resolve Modrinth JAR for ${plugin.name}"; fi`,
      );
    } else {
      pluginDownloadSteps.push(
        `          echo "Downloading ${plugin.name} from Modrinth..."`,
        `          PLUGIN_URL=$(curl -fsSL -H "User-Agent: MineHost-GitHub/1.0" "https://api.modrinth.com/v2/project/${plugin.projectSlug}/version?loaders=%5B%22paper%22,%22spigot%22,%22bukkit%22%5D&game_versions=%5B%22${config.mcVersion}%22%5D" | jq -r '.[0].files[] | select(.primary == true or (.filename | endswith(".jar"))) | .url' | head -n 1)`,
        `          if [ -z "$PLUGIN_URL" ] || [ "$PLUGIN_URL" = "null" ]; then PLUGIN_URL=$(curl -fsSL -H "User-Agent: MineHost-GitHub/1.0" "https://api.modrinth.com/v2/project/${plugin.projectSlug}/version?loaders=%5B%22paper%22,%22spigot%22,%22bukkit%22%5D" | jq -r '.[0].files[] | select(.primary == true or (.filename | endswith(".jar"))) | .url' | head -n 1); fi`,
        `          if [ -n "$PLUGIN_URL" ] && [ "$PLUGIN_URL" != "null" ]; then curl -fsSL -H "User-Agent: MineHost-GitHub/1.0" "$PLUGIN_URL" -o "server/plugins/${plugin.fileName}"; else echo "Warning: Could not resolve Modrinth JAR for ${plugin.name}"; fi`,
      );
    }
  }

  config.customPluginUrls.forEach((url, idx) => {
    pluginDownloadSteps.push(
      `          echo "Downloading custom plugin #${idx + 1}..."`,
      `          curl -fsSL ${yamlQuoted(url)} -o "server/plugins/custom-plugin-${idx + 1}.jar"`,
    );
  });

  const networkingStep =
    config.networkingMode === 'pinggy'
      ? `      - name: Install Pinggy CLI (Zero-VPN, Zero-Card TCP ${config.javaPort}${config.geyserEnabled ? ` + UDP ${config.bedrockPort}` : ''})
        run: |
          PINGGY_INSTALL_ONLY=1 sh -c "$(curl -fsSL https://pinggy.io/install.sh)"
          echo "$HOME/.pinggy/bin" >> "$GITHUB_PATH"
          "$HOME/.pinggy/bin/pinggy" --version
          echo "Pinggy CLI installed (no account, no credit card, no VPN app needed)."
`
      : config.networkingMode === 'tailscale'
      ? `      - name: Connect Tailscale Mesh (Direct Java TCP ${config.javaPort}${config.geyserEnabled ? ` + Bedrock UDP ${config.bedrockPort}` : ''})
        env:
          TAILSCALE_AUTHKEY: \${{ secrets.TAILSCALE_AUTHKEY }}
        run: |
          if [ -z "$TAILSCALE_AUTHKEY" ]; then
            echo "::warning::TAILSCALE_AUTHKEY repository secret is not set."
            echo "Create a free reusable Auth Key at https://login.tailscale.com/admin/settings/keys and add it as TAILSCALE_AUTHKEY in GitHub Repo -> Settings -> Secrets -> Actions."
          else
            CLEAN_TS_KEY=$(printf "%s" "$TAILSCALE_AUTHKEY" | tr -d "[:space:]")
            curl -fsSL https://tailscale.com/install.sh | sh
            sudo systemctl enable --now tailscaled >/dev/null 2>&1 || true
            sleep 2
            sudo tailscale up --authkey="$CLEAN_TS_KEY" --hostname="minehost-mc" --accept-routes=false
            sudo ufw allow in on tailscale0 >/dev/null 2>&1 || true
            TS_IP=$(tailscale ip -4 | head -n 1)
            echo "TS_IP=\${TS_IP}" >> "$GITHUB_ENV"
            echo "===================================================="
            echo "TAILSCALE CONNECTED! Join directly with Tailscale app:"
            echo "  Java Address:    \${TS_IP}:${config.javaPort}"
            echo "  Bedrock Address: \${TS_IP}"
            echo "  Bedrock Port:    ${config.bedrockPort} (NetherNet WebRTC UDP $(( ${config.bedrockPort} + 1 )))"
            echo "===================================================="
            jq -n --argjson runId "\${{ github.run_id }}" --arg provider "tailscale" --arg javaAddress "\${TS_IP}:${config.javaPort}" --arg bedrockHost "\${TS_IP}" --argjson bedrockPort ${config.bedrockPort} --arg bedrockAddress "\${TS_IP}:${config.bedrockPort}" --arg updatedAt "$(date -u +"%Y-%m-%dT%H:%M:%SZ")" '{runId:$runId,provider:$provider,javaAddress:$javaAddress,bedrockHost:$bedrockHost,bedrockPort:$bedrockPort,bedrockAddress:$bedrockAddress,updatedAt:$updatedAt}' > minehost-live.json
            git config user.name "minehost-bot"
            git config user.email "minehost-bot@users.noreply.github.com"
            git add minehost-live.json
            git commit -m "chore(minehost): publish live Tailscale endpoint [skip ci]" || true
            git pull --rebase --autostash origin "\${GITHUB_REF_NAME}" || true
            git push origin HEAD:"\${GITHUB_REF_NAME}" || true
          fi`
      : config.networkingMode === 'playit'
      ? `      - name: Pull playit.gg Tunnel Agent (TCP ${config.javaPort}${config.geyserEnabled ? ` + UDP ${config.bedrockPort}` : ''})
        env:
          PLAYIT_SECRET_KEY: \${{ secrets.PLAYIT_SECRET_KEY }}
        run: |
          if [ -z "$PLAYIT_SECRET_KEY" ]; then
            echo "::warning::PLAYIT_SECRET_KEY repository secret is not set."
            echo "GitHub Actions runners do NOT expose public inbound TCP/UDP ports."
            echo "Add PLAYIT_SECRET_KEY in GitHub Repo -> Settings -> Secrets and variables -> Actions to enable public playit.gg access."
          else
            docker pull ghcr.io/playit-cloud/playit-agent:2.1
            echo "playit.gg agent 2.1 image ready (will run alongside PaperMC in the session step)."
          fi`
      : `      - name: Networking Notice
        run: |
          echo "Networking mode: ${config.networkingMode}"
          echo "Note: Standard GitHub-hosted Ubuntu runners do not expose public inbound TCP ${config.javaPort} or UDP ${config.bedrockPort} ports."
          echo "Use Pinggy (Zero-Setup, Zero-VPN), Tailscale, or playit.gg if external players need to connect."`;

  const worldRestoreStep = config.autoSaveWorldBackup
    ? `      - name: Restore Latest World Backup Artifact (if present)
        uses: actions/download-artifact@v4
        continue-on-error: true
        with:
          name: minehost-world-backup
          path: server/world-restore

      - name: Unpack World Backup
        run: |
          if [ -f "server/world-restore/world-backup.tar.gz" ]; then
            echo "Restoring previous world archive..."
            tar -xzf server/world-restore/world-backup.tar.gz -C server/
            rm -rf server/world-restore
          fi`
    : '';

  const worldBackupStep = config.autoSaveWorldBackup
    ? `      - name: Archive World Backup
        if: always()
        run: |
          cd server
          TARGETS=""
          for dir in world world_nether world_the_end; do
            if [ -d "$dir" ]; then TARGETS="$TARGETS $dir"; fi
          done
          if [ -n "$TARGETS" ]; then
            tar -czf ../world-backup.tar.gz $TARGETS
            echo "Created world-backup.tar.gz ($(du -h ../world-backup.tar.gz | cut -f1))"
          else
            echo "No world directory generated in this run."
          fi

      - name: Upload World Backup Artifact
        if: always() && hashFiles('world-backup.tar.gz') != ''
        uses: actions/upload-artifact@v4
        with:
          name: minehost-world-backup
          path: world-backup.tar.gz
          retention-days: 30`
    : '';

  return [
    `name: MineHost GitHub — ${config.serverName}`,
    '',
    '# Generated by MineHost GitHub',
    '# IMPORTANT: GitHub Actions jobs have a hard 6-hour (360 min) limit and are NOT permanent hosting.',
    '# This workflow enforces a graceful shutdown before the 6-hour limit and saves world backups as artifacts.',
    '',
    'on:',
    '  workflow_dispatch:',
    '    inputs:',
    '      mc_version:',
    '        description: "PaperMC Minecraft version"',
    '        required: false',
    `        default: ${yamlQuoted(config.mcVersion)}`,
    '      ram_mb:',
    '        description: "JVM heap size in MB (2048-12288, auto-capped to runner RAM)"',
    '        required: false',
    `        default: ${yamlQuoted(String(config.ramMb))}`,
    '      max_minutes:',
    '        description: "Session runtime in minutes (max 345 to shut down safely before 6h limit)"',
    '        required: false',
    `        default: ${yamlQuoted(String(config.maxSessionMinutes))}`,
    '',
    'concurrency:',
    '  group: minehost-minecraft-server',
    '  cancel-in-progress: false',
    '',
    'permissions:',
    '  contents: write',
    '  actions: read',
    '',
    'jobs:',
    '  run-minecraft-server:',
    '    name: Run PaperMC Server (Max 6h Session)',
    '    runs-on: ubuntu-latest',
    '    timeout-minutes: 355',
    '    steps:',
    '      - name: Checkout Server Repository',
    '        uses: actions/checkout@v4',
    '',
    '      - name: Set up Java 21 (Eclipse Temurin)',
    '        uses: actions/setup-java@v4',
    '        with:',
    '          distribution: temurin',
    '          java-version: "21"',
    '',
    worldRestoreStep,
    '      - name: Download PaperMC Server JAR',
    '        env:',
    `          MC_VERSION: \${{ inputs.mc_version || '${config.mcVersion}' }}`,
    '        run: |',
    '          mkdir -p server/plugins',
    '          BUILDS_JSON=$(curl -fsSL -H "User-Agent: MineHost-GitHub/1.0" "https://fill.papermc.io/v3/projects/paper/versions/${MC_VERSION}/builds")',
    '          PAPER_URL=$(printf "%s" "$BUILDS_JSON" | jq -r \'([.[] | select(.channel == "STABLE")][0] // .[0]).downloads["server:default"].url\')',
    '          PAPER_JAR=$(printf "%s" "$BUILDS_JSON" | jq -r \'([.[] | select(.channel == "STABLE")][0] // .[0]).downloads["server:default"].name\')',
    '          if [ -z "$PAPER_URL" ] || [ "$PAPER_URL" = "null" ]; then',
    '            echo "Failed to resolve latest PaperMC build for ${MC_VERSION} from Fill v3 API"',
    '            exit 1',
    '          fi',
    '          echo "Downloading ${PAPER_JAR} from ${PAPER_URL}..."',
    '          curl -fsSL -H "User-Agent: MineHost-GitHub/1.0" "$PAPER_URL" -o server/paper.jar',
    '',
    '      - name: Install Configured Plugins (GeyserMC / Floodgate / Paper)',
    '        run: |',
    '          mkdir -p server/plugins',
    ...(pluginDownloadSteps.length > 0
      ? pluginDownloadSteps
      : ['          echo "No external plugins configured for this session."']),
    '',
    networkingStep,
    '',
    '      - name: Run PaperMC Server Session',
    '        env:',
    `          RAM_MB: \${{ inputs.ram_mb || '${config.ramMb}' }}`,
    `          MAX_MINUTES: \${{ inputs.max_minutes || '${config.maxSessionMinutes}' }}`,
    ...(config.networkingMode === 'playit'
      ? ['          PLAYIT_SECRET_KEY: ${{ secrets.PLAYIT_SECRET_KEY }}']
      : config.networkingMode === 'pinggy'
      ? ['          PINGGY_TOKEN: ${{ secrets.PINGGY_TOKEN }}']
      : []),
    '        run: |',
    '          cd server',
    '          PLAYIT_STARTED="false"',
    '          PINGGY_STARTED="false"',
    ...(config.networkingMode === 'pinggy'
      ? [
          '          PINGGY_BIN="$HOME/.pinggy/bin/pinggy"',
          '          rm -f /tmp/minehost_stop /tmp/pinggy_udp.log /tmp/pinggy_tcp.log',
          '          CLEAN_PINGGY_TOKEN=$(printf "%s" "${PINGGY_TOKEN:-}" | tr -d "[:space:]")',
          '          if [ -n "$CLEAN_PINGGY_TOKEN" ]; then',
          '            PINGGY_UDP_TARGET="${CLEAN_PINGGY_TOKEN}+udp@a.pinggy.io"',
          '            PINGGY_TCP_TARGET="${CLEAN_PINGGY_TOKEN}+tcp@a.pinggy.io"',
          '          else',
          '            PINGGY_UDP_TARGET="udp@free.pinggy.io"',
          '            PINGGY_TCP_TARGET="tcp@free.pinggy.io"',
          '          fi',
          '          PINGGY_STARTED="true"',
          ...(config.geyserEnabled
            ? [
                '          # Start Pinggy UDP tunnel FIRST (forwards public WebRTC UDP -> local Geyser webrtc-port)',
                '          (',
                '            while [ ! -f /tmp/minehost_stop ]; do',
                '              rm -f /tmp/pinggy_udp.log',
                `              "$PINGGY_BIN" -p 443 -R0:localhost:${config.bedrockPort + 1} "$PINGGY_UDP_TARGET" --noTui --no-autoreconnect > /tmp/pinggy_udp.log 2>&1 || true`,
                '              if [ -f /tmp/minehost_stop ]; then break; fi',
                '              sleep 3',
                '            done',
                '          ) &',
                '          PINGGY_UDP_PID=$!',
                '          for i in 1 2 3 4 5 6 7 8 9 10; do',
                '            U_CHECK=$(grep -oE "udp://[a-zA-Z0-9.-]+:[0-9]{2,5}" /tmp/pinggy_udp.log 2>/dev/null | tail -n 1 || true)',
                '            if [ -n "$U_CHECK" ]; then break; fi',
                '            sleep 2',
                '          done',
                '          sleep 2',
              ]
            : ['          PINGGY_UDP_PID=""']),
          '          # Start Pinggy TCP tunnel SECOND (forwards Java Edition TCP port)',
          '          (',
          '            while [ ! -f /tmp/minehost_stop ]; do',
          '              rm -f /tmp/pinggy_tcp.log',
          `              "$PINGGY_BIN" -p 443 -R0:localhost:${config.javaPort} "$PINGGY_TCP_TARGET" --noTui --no-autoreconnect > /tmp/pinggy_tcp.log 2>&1 || true`,
          '              if [ -f /tmp/minehost_stop ]; then break; fi',
          '              sleep 3',
          '            done',
          '          ) &',
          '          PINGGY_TCP_PID=$!',
          '          for i in 1 2 3 4 5 6 7 8; do',
          '            T_CHECK=$(grep -oE "tcp://[a-zA-Z0-9.-]+:[0-9]{2,5}" /tmp/pinggy_tcp.log 2>/dev/null | tail -n 1 || true)',
          '            if [ -n "$T_CHECK" ]; then break; fi',
          '            sleep 2',
          '          done',
          '          PINGGY_WEBRTC_ADVERTISE=""',
          '          resolve_pinggy_webrtc() {',
          '            local U_RAW U_NO_PROTO U_HOST U_PORT U_IP',
          '            U_RAW=$(grep -oE "udp://[a-zA-Z0-9.-]+:[0-9]{2,5}" /tmp/pinggy_udp.log 2>/dev/null | tail -n 1 || true)',
          '            if [ -z "$U_RAW" ]; then return 1; fi',
          '            U_NO_PROTO="${U_RAW#udp://}"',
          '            U_HOST="${U_NO_PROTO%:*}"',
          '            U_PORT="${U_NO_PROTO##*:}"',
          '            U_IP=$(getent ahostsv4 "$U_HOST" 2>/dev/null | awk \'NR==1{print $1}\' || true)',
          '            if [ -z "$U_IP" ]; then U_IP="$U_HOST"; fi',
          '            PINGGY_WEBRTC_ADVERTISE="${U_IP}:${U_PORT}"',
          '            return 0',
          '          }',
          '          resolve_pinggy_webrtc || true',
          '          echo "Pinggy WebRTC UDP endpoint resolved: ${PINGGY_WEBRTC_ADVERTISE:-pending}"',
          '          publish_pinggy_live() {',
          '            local T_RAW JAVA_ADDR WARDEN_LINE WARDEN_RAW WARDEN_CLEAN BEDROCK_HOST BEDROCK_PORT BEDROCK_ADDR',
          '            T_RAW=$(grep -oE "tcp://[a-zA-Z0-9.-]+:[0-9]{2,5}" /tmp/pinggy_tcp.log 2>/dev/null | tail -n 1 || true)',
          '            JAVA_ADDR="${T_RAW#tcp://}"',
          '            WARDEN_LINE=$(grep -i "Players can join at " logs/latest.log 2>/dev/null | tail -n 1 || true)',
          '            WARDEN_AFTER="${WARDEN_LINE#*Players can join at }"',
          '            WARDEN_RAW=$(printf "%s" "$WARDEN_AFTER" | grep -oE "(https?://)?[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}(:[0-9]{2,5})?" | head -n 1 || true)',
          '            WARDEN_CLEAN="${WARDEN_RAW#https://}"',
          '            WARDEN_CLEAN="${WARDEN_CLEAN#http://}"',
          '            WARDEN_CLEAN="${WARDEN_CLEAN%.}"',
          '            BEDROCK_HOST=""',
          '            BEDROCK_PORT="443"',
          '            BEDROCK_ADDR=""',
          '            if [ -n "$WARDEN_CLEAN" ]; then',
          '              if printf "%s" "$WARDEN_CLEAN" | grep -q ":"; then',
          '                BEDROCK_HOST="${WARDEN_CLEAN%:*}"',
          '                BEDROCK_PORT="${WARDEN_CLEAN##*:}"',
          '              else',
          '                BEDROCK_HOST="$WARDEN_CLEAN"',
          '                BEDROCK_PORT="443"',
          '              fi',
          '              if ! printf "%s" "$BEDROCK_PORT" | grep -qE "^[0-9]+$"; then BEDROCK_PORT="443"; fi',
          '              BEDROCK_ADDR="${BEDROCK_HOST}:${BEDROCK_PORT}"',
          '            fi',
          '            if [ -z "$BEDROCK_ADDR" ] && [ -z "$JAVA_ADDR" ]; then return 1; fi',
          '            local SIG="${BEDROCK_ADDR}|${JAVA_ADDR}"',
          '            if [ "$SIG" = "${LAST_PINGGY_SIG:-}" ]; then return 0; fi',
          '            LAST_PINGGY_SIG="$SIG"',
          '            echo "===================================================="',
          '            echo "WARDEN + PINGGY ZERO-VPN LIVE! (NO VPN / NO CARD):"',
          '            echo "  Java Address:    ${JAVA_ADDR}"',
          '            echo "  Bedrock Address: ${BEDROCK_HOST:-waiting for Warden NXS...}"',
          '            echo "  Bedrock Port:    ${BEDROCK_PORT}"',
          '            echo "  WebRTC UDP:      ${PINGGY_WEBRTC_ADVERTISE:-auto}"',
          '            echo "===================================================="',
          '            jq -n --argjson runId "${{ github.run_id }}" --arg provider "pinggy" --arg javaAddress "$JAVA_ADDR" --arg bedrockHost "$BEDROCK_HOST" --argjson bedrockPort "$BEDROCK_PORT" --arg bedrockAddress "$BEDROCK_ADDR" --arg updatedAt "$(date -u +"%Y-%m-%dT%H:%M:%SZ")" \'{runId:$runId,provider:$provider,javaAddress:$javaAddress,bedrockHost:$bedrockHost,bedrockPort:$bedrockPort,bedrockAddress:$bedrockAddress,updatedAt:$updatedAt}\' > ../minehost-live.json',
          '            (cd .. && git config user.name "minehost-bot" && git config user.email "minehost-bot@users.noreply.github.com" && git add minehost-live.json && git commit -m "chore(minehost): publish live Warden + Pinggy endpoint [skip ci]" && git pull --rebase --autostash origin "${GITHUB_REF_NAME}" && git push origin HEAD:"${GITHUB_REF_NAME}") >/dev/null 2>&1 || true',
          '            return 0',
          '          }',
          '          publish_pinggy_live || true',
          '          LAST_WEBRTC_ADV="${PINGGY_WEBRTC_ADVERTISE:-}"',
          '          (',
          '            while [ ! -f /tmp/minehost_stop ]; do',
          '              sleep 10',
          '              if [ -f /tmp/minehost_stop ]; then break; fi',
          '              publish_pinggy_live || true',
          '              if resolve_pinggy_webrtc && [ -n "$PINGGY_WEBRTC_ADVERTISE" ] && [ "$PINGGY_WEBRTC_ADVERTISE" != "$LAST_WEBRTC_ADV" ]; then',
          '                if [ -n "$LAST_WEBRTC_ADV" ] && [ -f "plugins/Geyser-Spigot/config.yml" ]; then',
          '                  sed -i "s|${LAST_WEBRTC_ADV}|${PINGGY_WEBRTC_ADVERTISE}|g" plugins/Geyser-Spigot/config.yml 2>/dev/null || true',
          '                  echo "geyser reload" >&3 2>/dev/null || true',
          '                fi',
          '                LAST_WEBRTC_ADV="$PINGGY_WEBRTC_ADVERTISE"',
          '              fi',
          '            done',
          '          ) &',
          '          PINGGY_PUB_PID=$!',
        ]
      : config.networkingMode === 'playit'
      ? [
          '          if [ -n "${PLAYIT_SECRET_KEY:-}" ]; then',
          '            CLEAN_PLAYIT_KEY=$(printf "%s" "$PLAYIT_SECRET_KEY" | grep -oE "[0-9a-fA-F]{64}" | head -n 1)',
          '            if [ -z "$CLEAN_PLAYIT_KEY" ]; then',
          '              CLEAN_PLAYIT_KEY=$(printf "%s" "$PLAYIT_SECRET_KEY" | tr -d "[:space:]" | sed "s/^SECRET_KEY=//")',
          '            fi',
          '            docker rm -f minehost-playit >/dev/null 2>&1 || true',
          '            docker run -d --name minehost-playit --net=host -e SECRET_KEY="$CLEAN_PLAYIT_KEY" ghcr.io/playit-cloud/playit-agent:2.1 >/dev/null',
          '            PLAYIT_STARTED="true"',
          '            sleep 6',
          '            if docker ps --filter "name=minehost-playit" --format "{{.Status}}" | grep -qi "Up"; then',
          '              echo "playit.gg tunnel agent (v2.1) is running alongside PaperMC."',
          '            else',
          '              echo "::warning::playit.gg container exited early. Check PLAYIT_SECRET_KEY in repo secrets."',
          '            fi',
          '            echo "--- playit.gg agent status logs ---"',
          '            PLAYIT_LOGS=$(docker logs minehost-playit 2>&1 | sed -E "s/[0-9a-fA-F]{64}/[REDACTED_KEY]/g")',
          '            printf "%s\\n" "$PLAYIT_LOGS" | tail -n 30 || true',
          '            echo "-----------------------------------"',
          `            for i in 1 2 3 4 5 6 7 8; do
              PLAYIT_LOGS=$(docker logs minehost-playit 2>&1 | sed -E "s/[0-9a-fA-F]{64}/[REDACTED_KEY]/g")
              if printf "%s" "$PLAYIT_LOGS" | grep -qE "[a-zA-Z0-9.-]+\\.(ply\\.gg|joinmc\\.link|playit\\.gg):[0-9]{2,5}"; then break; fi
              sleep 3
            done
            DETECTED_BEDROCK=$(printf "%s" "$PLAYIT_LOGS" | grep -iE "19132|bedrock|udp" | grep -oE "[a-zA-Z0-9.-]+\\.(ply\\.gg|joinmc\\.link|playit\\.gg):[0-9]{2,5}" | head -n 1 || true)
            DETECTED_JAVA=$(printf "%s" "$PLAYIT_LOGS" | grep -iE "25565|java|tcp" | grep -oE "[a-zA-Z0-9.-]+\\.(ply\\.gg|joinmc\\.link|playit\\.gg):[0-9]{2,5}" | head -n 1 || true)
            if [ -z "$DETECTED_BEDROCK" ]; then
              DETECTED_BEDROCK=$(printf "%s" "$PLAYIT_LOGS" | grep -oE "[a-zA-Z0-9.-]+\\.(ply\\.gg|playit\\.gg):[0-9]{2,5}" | head -n 1 || true)
            fi
            if [ -z "$DETECTED_BEDROCK" ]; then DETECTED_BEDROCK=${yamlQuoted(config.verifiedBedrockAddress)}; fi
            if [ -z "$DETECTED_JAVA" ]; then DETECTED_JAVA=${yamlQuoted(config.verifiedJavaAddress)}; fi
            if [ -n "$DETECTED_BEDROCK" ] || [ -n "$DETECTED_JAVA" ]; then
              BEDROCK_HOST="\${DETECTED_BEDROCK%:*}"
              BEDROCK_PORT="\${DETECTED_BEDROCK##*:}"
              if ! printf "%s" "$BEDROCK_PORT" | grep -qE "^[0-9]+$"; then BEDROCK_PORT="${config.bedrockPort}"; fi
              jq -n --argjson runId "\${{ github.run_id }}" --arg provider "playit" --arg javaAddress "$DETECTED_JAVA" --arg bedrockHost "$BEDROCK_HOST" --argjson bedrockPort "$BEDROCK_PORT" --arg bedrockAddress "$DETECTED_BEDROCK" --arg updatedAt "$(date -u +"%Y-%m-%dT%H:%M:%SZ")" '{runId:$runId,provider:$provider,javaAddress:$javaAddress,bedrockHost:$bedrockHost,bedrockPort:$bedrockPort,bedrockAddress:$bedrockAddress,updatedAt:$updatedAt}' > ../minehost-live.json
              (cd .. && git config user.name "minehost-bot" && git config user.email "minehost-bot@users.noreply.github.com" && git add minehost-live.json && git commit -m "chore(minehost): publish live playit endpoint [skip ci]" && git pull --rebase --autostash origin "\${GITHUB_REF_NAME}" && git push origin HEAD:"\${GITHUB_REF_NAME}") || true
            fi
          else
            echo "::warning::PLAYIT_SECRET_KEY is empty — players will not be able to connect via playit.gg."
          fi`,
        ]
      : []),
    '          SAFE_MIN="$MAX_MINUTES"',
    '          if [ "$SAFE_MIN" -gt 345 ]; then SAFE_MIN=345; fi',
    '          if [ "$SAFE_MIN" -lt 10 ]; then SAFE_MIN=10; fi',
    '          TOTAL_MEM_MB=$(free -m | awk \'/^Mem:/{print $2}\')',
    '          MAX_RUNNER_HEAP=$((TOTAL_MEM_MB - 2048))',
    '          if [ "$MAX_RUNNER_HEAP" -lt 2048 ]; then MAX_RUNNER_HEAP=2048; fi',
    '          SAFE_RAM="$RAM_MB"',
    '          if [ "$SAFE_RAM" -gt 12288 ]; then SAFE_RAM=12288; fi',
    '          if [ "$SAFE_RAM" -gt "$MAX_RUNNER_HEAP" ]; then SAFE_RAM="$MAX_RUNNER_HEAP"; fi',
    '          if [ "$SAFE_RAM" -lt 2048 ]; then SAFE_RAM=2048; fi',
    `          GC_PROFILE_PREF="${opt.gcProfile}"`,
    '          if [ "$GC_PROFILE_PREF" = "aikar_12gb" ] || { [ "$GC_PROFILE_PREF" = "auto" ] && [ "$SAFE_RAM" -ge 10240 ]; }; then',
    '            GC_LABEL="Aikar-12GB"',
    '            AIKAR_TUNING_FLAGS="-XX:G1NewSizePercent=40 -XX:G1MaxNewSizePercent=50 -XX:G1HeapRegionSize=16M -XX:G1ReservePercent=15 -XX:InitiatingHeapOccupancyPercent=20"',
    '          else',
    '            GC_LABEL="Aikar-Standard"',
    '            AIKAR_TUNING_FLAGS="-XX:G1NewSizePercent=30 -XX:G1MaxNewSizePercent=40 -XX:G1HeapRegionSize=8M -XX:G1ReservePercent=20 -XX:InitiatingHeapOccupancyPercent=15"',
    '          fi',
          '          echo "Detected runner RAM: ${TOTAL_MEM_MB}M -> Allocating ${SAFE_RAM}M JVM heap (${GC_LABEL}, max ${SAFE_MIN} minutes, Java TCP ' +
            `${config.javaPort}${config.geyserEnabled ? `, Bedrock UDP/TCP ${config.bedrockPort}` : ''})..."`,
          '          EXTRA_JVM_OPTS=""',
          ...(config.geyserEnabled
            ? [
                '          # Let GeyserMC 2.12+ generate its native latest schema config.yml cleanly, then apply low-latency EnvironmentOverrides',
                '          rm -f plugins/Geyser-Spigot/config.yml',
                `          export GEYSER_BEDROCK_ADDRESS="0.0.0.0"`,
                `          export GEYSER_BEDROCK_PORT="${config.bedrockPort}"`,
                `          export GEYSER_BEDROCK_CLONE_REMOTE_PORT="false"`,
                `          export GEYSER_ADVANCED_BEDROCK_COMPRESSION_LEVEL="${opt.geyserCompressionLevel}"`,
                `          export GEYSER_GAMEPLAY_FORWARD_PLAYER_PING="true"`,
                `          export GEYSER_JAVA_AUTH_TYPE="${config.floodgateEnabled ? 'floodgate' : config.onlineMode ? 'online' : 'offline'}"`,
                `          export GEYSER_MOTD_PRIMARY_MOTD=${yamlQuoted(config.serverName)}`,
                `          export GEYSER_MOTD_SECONDARY_MOTD=${yamlQuoted('Bedrock Crossplay via MineHost')}`,
                ...(config.networkingMode === 'pinggy'
                  ? [
                      `          export GEYSER_BEDROCK_TRANSPORT="nethernet"`,
                      `          export GEYSER_BEDROCK_WEBRTC_PORT="${config.bedrockPort + 1}"`,
                      `          export GEYSER_BEDROCK_SIGNALING_MODE="nxs"`,
                      `          export GEYSER_ADVANCED_NXS_ASSISTED_JOINS="true"`,
                      `          export GEYSER_ADVANCED_NXS_DEREGISTER_ON_SHUTDOWN="true"`,
                      '          if [ -n "${PINGGY_WEBRTC_ADVERTISE:-}" ]; then',
                      '            export GEYSER_BEDROCK_SIGNALING_STUN_DISCOVERY="false"',
                      '            export GEYSER_BEDROCK_SIGNALING_ADVERTISE_ADDRESSES="${PINGGY_WEBRTC_ADVERTISE}"',
                      '            EXTRA_JVM_OPTS="-DgeyserAdvertiseAddresses=${PINGGY_WEBRTC_ADVERTISE}"',
                      `            echo "Configured Geyser 2.12+ Warden NXS (port 443) + Pinggy WebRTC UDP (\${PINGGY_WEBRTC_ADVERTISE} -> local ${config.bedrockPort + 1})"` ,
                      '          else',
                      '            export GEYSER_BEDROCK_SIGNALING_STUN_DISCOVERY="true"',
                      '            echo "Configured Geyser 2.12+ Warden NXS with assisted-joins NAT traversal"',
                      '          fi',
                    ]
                  : config.networkingMode === 'tailscale'
                  ? [
                      `          export GEYSER_BEDROCK_TRANSPORT="both"`,
                      `          export GEYSER_BEDROCK_WEBRTC_PORT="${config.bedrockPort + 1}"`,
                      `          export GEYSER_BEDROCK_SIGNALING_MODE="builtin"`,
                      '          if [ -n "${TS_IP:-}" ]; then',
                      '            export GEYSER_BEDROCK_SIGNALING_STUN_DISCOVERY="false"',
                      `            export GEYSER_BEDROCK_SIGNALING_ADVERTISE_ADDRESSES="\${TS_IP}:${config.bedrockPort + 1}"`,
                      `            EXTRA_JVM_OPTS="-DgeyserAdvertiseAddresses=\${TS_IP}:${config.bedrockPort + 1}"`,
                      `            echo "Configured Geyser 2.12+ NetherNet+RakNet for Tailscale: \${TS_IP}:${config.bedrockPort} (WebRTC UDP ${config.bedrockPort + 1}, compression=${opt.geyserCompressionLevel}, STUN off)"`,
                      '          fi',
                    ]
                  : [
                      // playit.gg / custom public tunnels: use valid Geyser 2.12+ "both" transport with STUN off
                      `          export GEYSER_BEDROCK_TRANSPORT="both"`,
                      `          export GEYSER_BEDROCK_WEBRTC_PORT="${config.bedrockPort + 1}"`,
                      `          export GEYSER_BEDROCK_SIGNALING_MODE="nxs"`,
                      `          export GEYSER_ADVANCED_NXS_ASSISTED_JOINS="true"`,
                      `          export GEYSER_BEDROCK_SIGNALING_STUN_DISCOVERY="false"`,
                      `          echo "Configured Geyser 2.12+ NetherNet+RakNet (${config.bedrockPort}/${config.bedrockPort + 1}) for external tunnel play"`,
                    ]),
              ]
            : []),
          '          mkfifo /tmp/mc_in || true',
          '          exec 3<>/tmp/mc_in',
          '          SERVER_START_TS=$(date +%s)',
          '          java -Xms"${SAFE_RAM}M" -Xmx"${SAFE_RAM}M" \\',
          '            -XX:+UseG1GC -XX:+ParallelRefProcEnabled -XX:MaxGCPauseMillis=200 \\',
          '            -XX:+UnlockExperimentalVMOptions -XX:+DisableExplicitGC -XX:+AlwaysPreTouch \\',
          '            $AIKAR_TUNING_FLAGS \\',
          '            -XX:G1HeapWastePercent=5 -XX:G1MixedGCCountTarget=4 \\',
          '            -XX:G1MixedGCLiveThresholdPercent=90 \\',
          '            -XX:G1RSetUpdatingPauseTimePercent=5 -XX:SurvivorRatio=32 \\',
          '            -XX:+PerfDisableSharedMem -XX:MaxTenuringThreshold=1 \\',
          '            -Dusing.aikars.flags=https://mcflags.emc.gs -Daikars.new.flags=true \\',
          '            $EXTRA_JVM_OPTS \\',
          '            -jar paper.jar --nogui <&3 &',
          '          MC_PID=$!',
          '          (',
          '            num_or_null() { if printf "%s" "$1" | grep -qE "^[0-9]+(\\.[0-9]+)?$"; then printf "%s" "$1"; else printf "null"; fi; }',
          '            PREV_IO_R=0; PREV_IO_W=0; PREV_TS="$SERVER_START_TS"; SAMPLE_IDX=0',
          '            while kill -0 "$MC_PID" 2>/dev/null; do',
          '              if [ "$SAMPLE_IDX" -eq 0 ]; then sleep 40; elif [ "$SAMPLE_IDX" -eq 1 ]; then sleep 45; else sleep 90; fi',
          '              SAMPLE_IDX=$((SAMPLE_IDX + 1))',
          '              if ! kill -0 "$MC_PID" 2>/dev/null; then break; fi',
          '              if [ -f "logs/latest.log" ]; then',
          '                # Request real PaperMC TPS, MSPT, and online player counts on stdin',
          '                echo "tps" >&3 2>/dev/null || true',
          '                echo "mspt" >&3 2>/dev/null || true',
          '                echo "list" >&3 2>/dev/null || true',
          '                sleep 2',
          '                NOW_TS=$(date +%s)',
          '                UPTIME_SEC=$((NOW_TS - SERVER_START_TS))',
          '                CPU_CORES=$(nproc 2>/dev/null || echo 2)',
          '                # 1-second real CPU utilization sample from /proc/stat',
          '                read -r _ u1 n1 s1 i1 w1 q1 sq1 st1 _ < /proc/stat',
          '                sleep 1',
          '                read -r _ u2 n2 s2 i2 w2 q2 sq2 st2 _ < /proc/stat',
          '                TOT_D=$(( (u2+n2+s2+i2+w2+q2+sq2+st2) - (u1+n1+s1+i1+w1+q1+sq1+st1) ))',
          '                IDLE_D=$(( (i2+w2) - (i1+w1) ))',
          '                if [ "$TOT_D" -gt 0 ]; then CPU_PCT=$(awk -v t="$TOT_D" -v id="$IDLE_D" \'BEGIN{printf "%.1f", (t-id)*100/t}\'); else CPU_PCT="null"; fi',
          '                LOAD_1M=$(awk \'{print $1}\' /proc/loadavg 2>/dev/null || echo "null")',
          '                JVM_RSS_KB=$(ps -o rss= -p "$MC_PID" 2>/dev/null | tr -d "[:space:]" || true)',
          '                if printf "%s" "$JVM_RSS_KB" | grep -qE "^[0-9]+$"; then RAM_USED_MB=$((JVM_RSS_KB / 1024)); else RAM_USED_MB="null"; fi',
          '                GC_YGC="null"; GC_FGC="null"; GC_GCT="null"',
          '                if command -v jstat >/dev/null 2>&1; then',
          '                  GC_LINE=$(jstat -gcutil "$MC_PID" 2>/dev/null | awk \'NR==2{print $7, $9, $11}\' || true)',
          '                  if [ -n "$GC_LINE" ]; then',
          '                    GC_YGC=$(num_or_null "$(printf "%s" "$GC_LINE" | awk \'{print $1}\')")',
          '                    GC_FGC=$(num_or_null "$(printf "%s" "$GC_LINE" | awk \'{print $2}\')")',
          '                    GC_GCT=$(num_or_null "$(printf "%s" "$GC_LINE" | awk \'{print $3}\')")',
          '                  fi',
          '                fi',
          '                DISK_R_KBS="null"; DISK_W_KBS="null"',
          '                if [ -r "/proc/${MC_PID}/io" ]; then',
          '                  CUR_IO_R=$(awk \'/^read_bytes:/{print $2}\' "/proc/${MC_PID}/io" 2>/dev/null || echo 0)',
          '                  CUR_IO_W=$(awk \'/^write_bytes:/{print $2}\' "/proc/${MC_PID}/io" 2>/dev/null || echo 0)',
          '                  DT_IO=$((NOW_TS - PREV_TS))',
          '                  if [ "$DT_IO" -gt 0 ] && [ "$PREV_IO_R" -gt 0 ]; then',
          '                    DISK_R_KBS=$(num_or_null "$(awk -v a="$CUR_IO_R" -v b="$PREV_IO_R" -v d="$DT_IO" \'BEGIN{printf "%.1f", (a-b)/1024/d}\')")',
          '                    DISK_W_KBS=$(num_or_null "$(awk -v a="$CUR_IO_W" -v b="$PREV_IO_W" -v d="$DT_IO" \'BEGIN{printf "%.1f", (a-b)/1024/d}\')")',
          '                  fi',
          '                  PREV_IO_R="$CUR_IO_R"; PREV_IO_W="$CUR_IO_W"; PREV_TS="$NOW_TS"',
          '                fi',
          '                # Parse real PaperMC TPS, MSPT, players, and lag spikes from logs/latest.log (strip ANSI codes first)',
          '                CLEAN_LOG_TAIL=$(tail -n 120 logs/latest.log 2>/dev/null | sed -E "s/\\x1b\\[[0-9;]*m//g" || true)',
          '                TPS_LINE=$(printf "%s\\n" "$CLEAN_LOG_TAIL" | grep -i "TPS from last" | tail -n 1 || true)',
          '                TPS_1M=$(num_or_null "$(printf "%s" "$TPS_LINE" | sed -nE "s/.*15m:[[:space:]]*\\*?([0-9]+\\.?[0-9]*),.*/\\1/p")")',
          '                TPS_5M=$(num_or_null "$(printf "%s" "$TPS_LINE" | sed -nE "s/.*15m:[[:space:]]*\\*?[0-9]+\\.?[0-9]*,[[:space:]]*\\*?([0-9]+\\.?[0-9]*),.*/\\1/p")")',
          '                TPS_15M=$(num_or_null "$(printf "%s" "$TPS_LINE" | sed -nE "s/.*15m:[[:space:]]*\\*?[0-9]+\\.?[0-9]*,[[:space:]]*\\*?[0-9]+\\.?[0-9]*,[[:space:]]*\\*?([0-9]+\\.?[0-9]*).*/\\1/p")")',
          '                MSPT_LINE=$(printf "%s\\n" "$CLEAN_LOG_TAIL" | grep -iE "(5s|10s|1m):[[:space:]]*[0-9]+\\.[0-9]+/[0-9]+\\.[0-9]+/[0-9]+\\.[0-9]+" | tail -n 1 || true)',
          '                MSPT_AVG=$(num_or_null "$(printf "%s" "$MSPT_LINE" | sed -nE "s/.*(5s|10s|1m):[[:space:]]*[0-9]+\\.[0-9]+\\/([0-9]+\\.[0-9]+)\\/[0-9]+\\.[0-9]+.*/\\2/p")")',
          '                MSPT_MAX=$(num_or_null "$(printf "%s" "$MSPT_LINE" | sed -nE "s/.*(5s|10s|1m):[[:space:]]*[0-9]+\\.[0-9]+\\/[0-9]+\\.[0-9]+\\/([0-9]+\\.[0-9]+).*/\\2/p")")',
          '                LIST_LINE=$(printf "%s\\n" "$CLEAN_LOG_TAIL" | grep -i "players online" | tail -n 1 || true)',
          '                P_ONLINE=$(num_or_null "$(printf "%s" "$LIST_LINE" | sed -nE "s/.*There are ([0-9]+) of a max of ([0-9]+) players online.*/\\1/p")")',
          '                P_MAX=$(num_or_null "$(printf "%s" "$LIST_LINE" | sed -nE "s/.*There are ([0-9]+) of a max of ([0-9]+) players online.*/\\2/p")")',
          '                LAG_SPIKES=$(num_or_null "$(grep -ci "Can\'t keep up!" logs/latest.log 2>/dev/null || echo 0)")',
          '                if [ "$LAG_SPIKES" = "null" ]; then LAG_SPIKES=0; fi',
          '                # Quick runner network latency probe (DNS + TCP connect ms)',
          '                NET_TIMES=$(curl -s -o /dev/null --max-time 3 -w "%{time_namelookup} %{time_connect}" https://agent.warden.cloud 2>/dev/null || echo "")',
          '                NET_DNS_MS=$(num_or_null "$(printf "%s" "$NET_TIMES" | awk \'{if($1+0>0) printf "%.1f", $1*1000}\')")',
          '                NET_TCP_MS=$(num_or_null "$(printf "%s" "$NET_TIMES" | awk \'{if($2+0>0) printf "%.1f", $2*1000}\')")',
          '                TAIL_JSON=$(tail -n 45 logs/latest.log | sed -E "s/[0-9a-fA-F]{64}/[REDACTED]/g" | jq -R . | jq -s .)',
          '                PORTS_LINE=$(ss -tuln 2>/dev/null | grep -E ":(25565|19132|19133) " | awk \'{print $1" "$5}\' | tr "\\n" " " || true)',
          '                if [ ! -f "../minehost-live.json" ]; then',
          '                  jq -n --argjson runId "${{ github.run_id }}" --arg provider "' + config.networkingMode + '" --arg updatedAt "$(date -u +"%Y-%m-%dT%H:%M:%SZ")" \'{runId:$runId,provider:$provider,javaAddress:"",bedrockHost:"",bedrockPort:' + String(config.bedrockPort) + ',bedrockAddress:"",updatedAt:$updatedAt}\' > ../minehost-live.json',
          '                fi',
          '                TELEM_JSON=$(jq -n \\',
          '                  --arg collectedAt "$(date -u +"%Y-%m-%dT%H:%M:%SZ")" \\',
          '                  --argjson tps1m "$TPS_1M" \\',
          '                  --argjson tps5m "$TPS_5M" \\',
          '                  --argjson tps15m "$TPS_15M" \\',
          '                  --argjson msptAvg "$MSPT_AVG" \\',
          '                  --argjson msptMax "$MSPT_MAX" \\',
          '                  --argjson cpuUsagePct "$(num_or_null "$CPU_PCT")" \\',
          '                  --argjson cpuCores "$(num_or_null "$CPU_CORES")" \\',
          '                  --argjson loadAvg1m "$(num_or_null "$LOAD_1M")" \\',
          '                  --argjson ramUsedMb "$(num_or_null "$RAM_USED_MB")" \\',
          '                  --argjson ramAllocatedMb "$(num_or_null "$SAFE_RAM")" \\',
          '                  --argjson runnerTotalRamMb "$(num_or_null "$TOTAL_MEM_MB")" \\',
          '                  --argjson gcYoungCount "$GC_YGC" \\',
          '                  --argjson gcFullCount "$GC_FGC" \\',
          '                  --argjson gcTotalPauseSec "$GC_GCT" \\',
          '                  --argjson playerCount "$P_ONLINE" \\',
          '                  --argjson maxPlayers "$P_MAX" \\',
          '                  --argjson diskReadKbPerSec "$DISK_R_KBS" \\',
          '                  --argjson diskWriteKbPerSec "$DISK_W_KBS" \\',
          '                  --argjson uptimeSeconds "$UPTIME_SEC" \\',
          '                  --argjson lagSpikeCount "$LAG_SPIKES" \\',
          '                  --argjson dnsMs "$NET_DNS_MS" \\',
          '                  --argjson tcpRttMs "$NET_TCP_MS" \\',
          '                  \'{collectedAt:$collectedAt,tps1m:$tps1m,tps5m:$tps5m,tps15m:$tps15m,msptAvg:$msptAvg,msptMax:$msptMax,cpuUsagePct:$cpuUsagePct,cpuCores:$cpuCores,loadAvg1m:$loadAvg1m,ramUsedMb:$ramUsedMb,ramAllocatedMb:$ramAllocatedMb,runnerTotalRamMb:$runnerTotalRamMb,gcYoungCount:$gcYoungCount,gcFullCount:$gcFullCount,gcTotalPauseSec:$gcTotalPauseSec,playerCount:$playerCount,maxPlayers:$maxPlayers,entityCount:null,loadedChunks:null,diskReadKbPerSec:$diskReadKbPerSec,diskWriteKbPerSec:$diskWriteKbPerSec,uptimeSeconds:$uptimeSeconds,lagSpikeCount:$lagSpikeCount,pluginWarnings:[],networkProbe:{target:"agent.warden.cloud:443",dnsMs:$dnsMs,tcpRttMs:$tcpRttMs,jitterMs:null,packetLossPct:0}}\')',
          '                jq --argjson tail "$TAIL_JSON" --arg ports "$PORTS_LINE" --argjson telem "$TELEM_JSON" --arg ts "$(date -u +"%Y-%m-%dT%H:%M:%SZ")" \'. + {consoleTail: $tail, listeningPorts: $ports, telemetry: $telem, updatedAt: $ts}\' ../minehost-live.json > ../minehost-live.tmp && mv ../minehost-live.tmp ../minehost-live.json',
          '                (cd .. && git config user.name "minehost-bot" && git config user.email "minehost-bot@users.noreply.github.com" && git add minehost-live.json && git commit -m "chore(minehost): update live telemetry snapshot [skip ci]" && git pull --rebase --autostash origin "${GITHUB_REF_NAME}" && git push origin HEAD:"${GITHUB_REF_NAME}") >/dev/null 2>&1 || true',
          '              fi',
          '            done',
          '          ) &',
          '          LOG_PID=$!',
          '          (',
          '            sleep "$((SAFE_MIN * 60))"',
          '            echo "say [MineHost] Session limit reached. Saving world and shutting down..." >&3',
          '            sleep 5',
          '            echo "save-all" >&3',
          '            sleep 5',
          '            echo "stop" >&3',
          '          ) &',
          '          TIMER_PID=$!',
          '          wait "$MC_PID" || true',
          '          kill "$TIMER_PID" "$LOG_PID" 2>/dev/null || true',
          '          if [ "$PINGGY_STARTED" = "true" ]; then',
          '            touch /tmp/minehost_stop',
          '            kill "${PINGGY_PUB_PID:-}" "${PINGGY_TCP_PID:-}" "${PINGGY_UDP_PID:-}" 2>/dev/null || true',
          '            "$HOME/.pinggy/bin/pinggy" daemon stop >/dev/null 2>&1 || true',
          '          fi',
          '          if [ "$PLAYIT_STARTED" = "true" ]; then docker rm -f minehost-playit >/dev/null 2>&1 || true; fi',
          ...(config.networkingMode === 'tailscale'
            ? ['          sudo tailscale logout >/dev/null 2>&1 || true']
            : []),
          '          rm -f /tmp/mc_in /tmp/minehost_stop',
    '',
    worldBackupStep,
    '',
  ]
    .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
    .join('\n');
}

export function generateRepoReadme(config: MineHostServerConfig): string {
  return [
    `# ${config.serverName}`,
    '',
    'Automated Minecraft Java (PaperMC) server repository generated and managed by **MineHost GitHub**.',
    '',
    '## Server Specifications',
    `- **Software**: PaperMC ${config.mcVersion}`,
    `- **Memory Target**: ${config.ramMb} MB (within Ubuntu GitHub-hosted runner limits)`,
    `- **Max Players**: ${config.maxPlayers}`,
    `- **Authentication Mode**: ${config.onlineMode ? 'Online Mode (Mojang/Microsoft accounts)' : 'Cracked Java Enabled (`online-mode=false`)'}`,
    `- **Bedrock Crossplay**: ${config.geyserEnabled ? `GeyserMC (UDP ${config.bedrockPort})${config.floodgateEnabled ? ' + Floodgate' : ''}` : 'Disabled'}`,
    `- **Max Session Runtime**: ${config.maxSessionMinutes} minutes (strictly under GitHub Actions' 6-hour hard job cap)`,
    '',
    '## Important Limits & Networking',
    '- **Not Permanent Hosting**: GitHub Actions runners terminate after a maximum of 6 hours per job. Restart a new session from MineHost GitHub when needed.',
    `- **Public Networking**: GitHub Actions runners do **not** expose public inbound TCP ${config.javaPort} or UDP ${config.bedrockPort} ports directly. MineHost defaults to **Pinggy (Zero-Setup, Zero-VPN, Zero-Card)** which auto-opens public UDP + TCP tunnels with no account or secrets needed (optional alternatives: Tailscale or playit.gg).`,
    '',
  ].join('\n');
}

export function generateAllServerFiles(configInput: MineHostServerConfigInput): GeneratedRepoFile[] {
  const config = validateServerConfig(configInput);
  const files: GeneratedRepoFile[] = [
    {
      path: '.github/workflows/minehost-server.yml',
      content: generateWorkflowYaml(config),
      description: 'GitHub Actions Ubuntu workflow (workflow_dispatch, <6h timeout, PaperMC + plugins + world backup)',
    },
    {
      path: 'server/server.properties',
      content: generateServerProperties(config),
      description: 'Minecraft PaperMC low-latency server.properties configuration',
    },
    {
      path: 'server/spigot.yml',
      content: generateSpigotYml(config),
      description: 'PaperMC/Spigot entity activation, tracking, item-merge, and hopper anti-lag tuning (20 TPS)',
    },
    {
      path: 'server/bukkit.yml',
      content: generateBukkitYml(config),
      description: 'Bukkit mob spawn limits and spawn-tick cadence tuned for smooth 4-player SMP gameplay',
    },
    {
      path: 'server/config/paper-world-defaults.yml',
      content: generatePaperWorldDefaultsYml(config),
      description: 'Paper world performance config (ALTERNATE_CURRENT redstone, hopper skip, unloaded-chunk guard, per-player spawns)',
    },
    {
      path: 'server/config/paper-global.yml',
      content: generatePaperGlobalYml(config),
      description: 'Paper global chunk-system worker threads, region cache, and packet limiter configuration',
    },
    {
      path: 'server/eula.txt',
      content: generateEulaTxt(),
      description: 'Minecraft Server EULA agreement',
    },
    {
      path: 'minehost.config.json',
      content: JSON.stringify(config, null, 2) + '\n',
      description: 'Persisted MineHost GitHub dashboard configuration',
    },
    {
      path: 'README.md',
      content: generateRepoReadme(config),
      description: 'Repository overview, networking requirements, and 6-hour session guide',
    },
  ];

  if (config.geyserEnabled) {
    files.push({
      path: 'server/plugins/Geyser-Spigot/config.yml',
      content: generateGeyserConfigYml(config),
      description: 'GeyserMC Bedrock crossplay configuration (UDP 19132 + Floodgate)',
    });
  }

  return files;
}

export interface SessionTiming {
  elapsedSeconds: number;
  remainingSeconds: number;
  hardLimitRemainingSeconds: number;
  percentUsed: number;
  isNearLimit: boolean;
}

export function computeSessionTiming(
  startedAtIso: string | null | undefined,
  maxSessionMinutes: number,
  nowMs = Date.now(),
): SessionTiming | null {
  if (!startedAtIso) return null;
  const startedMs = Date.parse(startedAtIso);
  if (Number.isNaN(startedMs)) return null;

  const safeTargetSeconds = Math.min(SAFE_MAX_SESSION_MINUTES, Math.max(30, maxSessionMinutes)) * 60;
  const hardLimitSeconds = GITHUB_ACTIONS_HARD_LIMIT_MINUTES * 60;
  const elapsedSeconds = Math.max(0, Math.floor((nowMs - startedMs) / 1000));
  const remainingSeconds = Math.max(0, safeTargetSeconds - elapsedSeconds);
  const hardLimitRemainingSeconds = Math.max(0, hardLimitSeconds - elapsedSeconds);
  const percentUsed = Math.min(100, Math.round((elapsedSeconds / safeTargetSeconds) * 100));

  return {
    elapsedSeconds,
    remainingSeconds,
    hardLimitRemainingSeconds,
    percentUsed,
    isNearLimit: remainingSeconds <= 15 * 60,
  };
}
