/**
 * MODE B — STRICTLY ISOLATED DEMO / DEVELOPMENT DATA
 * Never mixed with Mode A (Connected Hosting) real provider data or the Public Player Portal.
 */

export interface DemoServer {
  id: string;
  isDemo: true;
  name: string;
  software: string;
  edition: 'crossplay' | 'java';
  mcVersion: string;
  regionLabel: string;
  status: 'online' | 'offline' | 'starting' | 'stopping';
  demoAddressLabel: string;
  javaPort: number;
  bedrockPort: number | null;
  memoryLimitMb: number;
  memoryUsedMb: number;
  cpuPercent: number;
  tps: number;
  playersOnline: string[];
  playersMax: number;
  plugins: string[];
  consoleLines: string[];
  files: Array<{ name: string; path: string; type: 'file' | 'directory'; sizeBytes: number; content?: string }>;
  backups: Array<{ id: string; name: string; sizeMb: number; createdAt: string }>;
}

export const INITIAL_DEMO_SERVERS: DemoServer[] = [
  {
    id: 'demo_paper_crossplay_01',
    isDemo: true,
    name: '[DEMO] Bharat Crossplay SMP',
    software: 'PaperMC',
    edition: 'crossplay',
    mcVersion: '1.21.4',
    regionLabel: 'Demo Simulation (No Live Node)',
    status: 'online',
    demoAddressLabel: 'DEMO-ONLY · Connect a real provider in Mode A for a live IP',
    javaPort: 25565,
    bedrockPort: 19132,
    memoryLimitMb: 4096,
    memoryUsedMb: 1840,
    cpuPercent: 22.4,
    tps: 20.0,
    playersOnline: ['[DEMO] Aarav_Java', '[DEMO] .Riya_Bedrock', '[DEMO] Kabir_MC'],
    playersMax: 20,
    plugins: ['GeyserMC', 'Floodgate', 'ViaVersion', 'LuckPerms', 'EssentialsX', 'spark'],
    consoleLines: [
      '[DEMO 10:00:01 INFO]: Starting Demo Paper 1.21.4 simulation (no live JVM running)...',
      '[DEMO 10:00:03 INFO]: [Geyser-Spigot] Loaded Bedrock crossplay listener on simulated UDP 19132.',
      '[DEMO 10:00:04 INFO]: [Floodgate] Bedrock prefix "." active for crossplay players.',
      '[DEMO 10:00:05 INFO]: [ViaVersion] Multi-version protocol translation active.',
      '[DEMO 10:00:06 INFO]: Done (4.2s)! Demo workspace ready for UI testing.',
    ],
    files: [
      {
        name: 'server.properties',
        path: '/server.properties',
        type: 'file',
        sizeBytes: 642,
        content: '# [DEMO FILE - NOT CONNECTED TO A LIVE HOST]\nmotd=Demo Crossplay SMP\nmax-players=20\nserver-port=25565\ngamemode=survival\ndifficulty=normal\n',
      },
      {
        name: 'plugins',
        path: '/plugins',
        type: 'directory',
        sizeBytes: 0,
      },
      {
        name: 'plugins/Geyser-Spigot/config.yml',
        path: '/plugins/Geyser-Spigot/config.yml',
        type: 'file',
        sizeBytes: 318,
        content: '# [DEMO FILE]\nbedrock:\n  port: 19132\nremote:\n  auth-type: floodgate\n',
      },
    ],
    backups: [
      { id: 'demo_bk_1', name: '[DEMO] Pre-Update World Snapshot', sizeMb: 148, createdAt: 'Demo Snapshot #1' },
      { id: 'demo_bk_2', name: '[DEMO] Daily Auto-Backup', sizeMb: 152, createdAt: 'Demo Snapshot #2' },
    ],
  },
  {
    id: 'demo_java_lobby_02',
    isDemo: true,
    name: '[DEMO] Paper Minigames Test',
    software: 'PaperMC',
    edition: 'java',
    mcVersion: '1.21.1',
    regionLabel: 'Demo Simulation (No Live Node)',
    status: 'offline',
    demoAddressLabel: 'DEMO-ONLY · Connect a real provider in Mode A for a live IP',
    javaPort: 25566,
    bedrockPort: null,
    memoryLimitMb: 2048,
    memoryUsedMb: 0,
    cpuPercent: 0,
    tps: 0,
    playersOnline: [],
    playersMax: 30,
    plugins: ['ViaVersion', 'Vault', 'WorldEdit', 'WorldGuard'],
    consoleLines: ['[DEMO INFO]: Server is currently stopped in Demo Mode. Tap Start to simulate booting.'],
    files: [
      {
        name: 'server.properties',
        path: '/server.properties',
        type: 'file',
        sizeBytes: 420,
        content: '# [DEMO FILE]\nmotd=Demo Minigames Server\nmax-players=30\nserver-port=25566\n',
      },
    ],
    backups: [{ id: 'demo_bk_3', name: '[DEMO] Clean Lobby Backup', sizeMb: 64, createdAt: 'Demo Snapshot #1' }],
  },
];
