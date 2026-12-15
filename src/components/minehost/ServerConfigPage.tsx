import React, { useEffect, useState } from 'react';
import {
  UploadCloud,
  Copy,
  Check,
  Download,
  RotateCcw,
  AlertTriangle,
  FileCode2,
} from 'lucide-react';
import { downloadTextFile } from '../../lib/minehostApi';
import type {
  DifficultyMode,
  GameModeType,
  GeneratedRepoFile,
  GitHubRepoSummary,
  MineHostServerConfig,
  NetworkingMode,
} from '../../types/minehost';

interface ServerConfigPageProps {
  config: MineHostServerConfig;
  supportedVersions: string[];
  generatedFiles: GeneratedRepoFile[];
  previewLoading: boolean;
  connected: boolean;
  selectedRepo: GitHubRepoSummary | null;
  deploying: boolean;
  onChangeConfig: (patch: Partial<MineHostServerConfig>) => void;
  onResetDefaults: () => void;
  onDeployFiles: () => void;
}

const DIFFICULTIES: DifficultyMode[] = ['peaceful', 'easy', 'normal', 'hard'];
const GAMEMODES: GameModeType[] = ['survival', 'creative', 'adventure', 'spectator'];

export function ServerConfigPage({
  config,
  supportedVersions,
  generatedFiles,
  previewLoading,
  connected,
  selectedRepo,
  deploying,
  onChangeConfig,
  onResetDefaults,
  onDeployFiles,
}: ServerConfigPageProps) {
  const [selectedFilePath, setSelectedFilePath] = useState<string>(
    '.github/workflows/minehost-server.yml',
  );
  const [copiedFile, setCopiedFile] = useState(false);

  useEffect(() => {
    if (
      generatedFiles.length > 0 &&
      !generatedFiles.some((f) => f.path === selectedFilePath)
    ) {
      setSelectedFilePath(generatedFiles[0].path);
    }
  }, [generatedFiles, selectedFilePath]);

  const activeFile =
    generatedFiles.find((f) => f.path === selectedFilePath) ?? generatedFiles[0] ?? null;

  const handleCopyFile = async () => {
    if (!activeFile) return;
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopiedFile(true);
      setTimeout(() => setCopiedFile(false), 1800);
    } catch {
      // clipboard unavailable
    }
  };

  const handleToggleGeyser = (enabled: boolean) => {
    const nextPlugins = new Set(config.enabledPlugins);
    if (enabled) {
      nextPlugins.add('geyser');
    } else {
      nextPlugins.delete('geyser');
      nextPlugins.delete('floodgate');
    }
    onChangeConfig({
      geyserEnabled: enabled,
      floodgateEnabled: enabled ? config.floodgateEnabled : false,
      enabledPlugins: Array.from(nextPlugins),
    });
  };

  const handleToggleFloodgate = (enabled: boolean) => {
    const nextPlugins = new Set(config.enabledPlugins);
    if (enabled) {
      nextPlugins.add('geyser');
      nextPlugins.add('floodgate');
    } else {
      nextPlugins.delete('floodgate');
    }
    onChangeConfig({
      geyserEnabled: enabled ? true : config.geyserEnabled,
      floodgateEnabled: enabled,
      enabledPlugins: Array.from(nextPlugins),
    });
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            Server Configuration
          </h1>
          <p className="text-sm text-slate-400">
            Configure PaperMC, memory limits, cracked Java support, GeyserMC/Floodgate crossplay, and networking.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onResetDefaults}
            className="min-h-[40px] px-3.5 rounded-lg border border-slate-800 hover:bg-slate-800/60 text-slate-300 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>6GB Runner Preset</span>
          </button>
          <button
            type="button"
            onClick={() =>
              onChangeConfig({
                ramMb: 12288,
                viewDistance: 6,
                simulationDistance: 5,
                optimization: {
                  ...(config.optimization ?? {}),
                  gcProfile: 'auto',
                  redstoneImpl: 'ALTERNATE_CURRENT',
                  syncChunkWrites: false,
                  hopperDisableMoveEvent: true,
                  hopperIgnoreOccludingBlocks: true,
                  preventMovingIntoUnloadedChunks: true,
                  perPlayerMobSpawns: true,
                  optimizeExplosions: true,
                } as MineHostServerConfig['optimization'],
              })
            }
            className="min-h-[40px] px-3.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-200 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <span>12GB Low-Lag Preset</span>
          </button>
          <button
            type="button"
            onClick={onDeployFiles}
            disabled={!connected || !selectedRepo || deploying}
            className="min-h-[40px] px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <UploadCloud className="w-4 h-4" />
            <span>{deploying ? 'Committing...' : 'Commit Config to GitHub'}</span>
          </button>
        </div>
      </div>

      {/* Main Split: Form Controls + Live Generated File Preview */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-7 space-y-6">
          {/* Core PaperMC & Runner Settings */}
          <section className="bg-[#111622] border border-slate-800/90 rounded-xl p-6 space-y-5">
            <div>
              <h2 className="text-base font-semibold text-white">Core PaperMC &amp; Runner Resources</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Configure 2–12 GB JVM heap (workflow auto-caps to runner memory minus 2 GB OS headroom and selects Aikar 12GB 16M-region G1GC flags at 10–12 GB) and up to 345m session duration.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5 sm:col-span-2">
                <label htmlFor="cfg-server-name" className="block text-xs font-medium text-slate-300">
                  Server Name
                </label>
                <input
                  id="cfg-server-name"
                  type="text"
                  maxLength={48}
                  value={config.serverName}
                  onChange={(e) => onChangeConfig({ serverName: e.target.value })}
                  className="w-full min-h-[42px] px-3 rounded-lg bg-[#0B0F17] border border-slate-700 text-sm text-slate-100 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="cfg-mc-version" className="block text-xs font-medium text-slate-300">
                  Minecraft PaperMC Version
                </label>
                <select
                  id="cfg-mc-version"
                  value={config.mcVersion}
                  onChange={(e) => onChangeConfig({ mcVersion: e.target.value })}
                  className="w-full min-h-[42px] px-3 rounded-lg bg-[#0B0F17] border border-slate-700 text-sm text-slate-100 font-mono focus:outline-none focus:border-emerald-500"
                >
                  {supportedVersions.map((ver) => (
                    <option key={ver} value={ver}>
                      PaperMC {ver}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="cfg-max-players" className="block text-xs font-medium text-slate-300">
                  Max Players (1–50)
                </label>
                <input
                  id="cfg-max-players"
                  type="number"
                  min={1}
                  max={50}
                  value={config.maxPlayers}
                  onChange={(e) =>
                    onChangeConfig({ maxPlayers: Math.max(1, Math.min(50, Number(e.target.value) || 10)) })
                  }
                  className="w-full min-h-[42px] px-3 rounded-lg bg-[#0B0F17] border border-slate-700 text-sm text-slate-100 font-mono tabular-nums focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="cfg-ram-mb" className="font-medium text-slate-300">
                    RAM Target (2–12 GB)
                  </label>
                  <span className="font-mono tabular-nums text-emerald-400">
                    {config.ramMb} MB ({(config.ramMb / 1024).toFixed(1)} GB)
                  </span>
                </div>
                <input
                  id="cfg-ram-mb"
                  type="range"
                  min={2048}
                  max={12288}
                  step={512}
                  value={config.ramMb}
                  onChange={(e) => onChangeConfig({ ramMb: Number(e.target.value) })}
                  className="w-full accent-emerald-500 cursor-pointer"
                />
                <div className="flex justify-between text-[11px] font-mono text-slate-500">
                  <span>2 GB</span>
                  <span>6 GB</span>
                  <span>8 GB</span>
                  <span>12 GB</span>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="cfg-max-session" className="font-medium text-slate-300">
                    Max Session Runtime
                  </label>
                  <span className="font-mono tabular-nums text-slate-200">
                    {config.maxSessionMinutes} min (cap 345m)
                  </span>
                </div>
                <input
                  id="cfg-max-session"
                  type="range"
                  min={30}
                  max={345}
                  step={15}
                  value={config.maxSessionMinutes}
                  onChange={(e) => onChangeConfig({ maxSessionMinutes: Number(e.target.value) })}
                  className="w-full accent-emerald-500 cursor-pointer"
                />
                <div className="flex justify-between text-[11px] font-mono text-slate-500">
                  <span>30m</span>
                  <span>180m (3h)</span>
                  <span>345m (&lt;6h)</span>
                </div>
              </div>
            </div>
          </section>

          {/* Server Properties & Gameplay */}
          <section className="bg-[#111622] border border-slate-800/90 rounded-xl p-6 space-y-5">
            <div>
              <h2 className="text-base font-semibold text-white">server.properties &amp; Authentication</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Written directly into <code className="font-mono text-slate-300">server/server.properties</code> on commit.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5 sm:col-span-2">
                <label htmlFor="cfg-motd" className="block text-xs font-medium text-slate-300">
                  Server MOTD
                </label>
                <input
                  id="cfg-motd"
                  type="text"
                  maxLength={80}
                  value={config.motd}
                  onChange={(e) => onChangeConfig({ motd: e.target.value })}
                  className="w-full min-h-[42px] px-3 rounded-lg bg-[#0B0F17] border border-slate-700 text-sm text-slate-100 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="cfg-difficulty" className="block text-xs font-medium text-slate-300">
                  Difficulty
                </label>
                <select
                  id="cfg-difficulty"
                  value={config.difficulty}
                  onChange={(e) => onChangeConfig({ difficulty: e.target.value as DifficultyMode })}
                  className="w-full min-h-[42px] px-3 rounded-lg bg-[#0B0F17] border border-slate-700 text-sm text-slate-100 capitalize focus:outline-none focus:border-emerald-500"
                >
                  {DIFFICULTIES.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="cfg-gamemode" className="block text-xs font-medium text-slate-300">
                  Default Gamemode
                </label>
                <select
                  id="cfg-gamemode"
                  value={config.gamemode}
                  onChange={(e) => onChangeConfig({ gamemode: e.target.value as GameModeType })}
                  className="w-full min-h-[42px] px-3 rounded-lg bg-[#0B0F17] border border-slate-700 text-sm text-slate-100 capitalize focus:outline-none focus:border-emerald-500"
                >
                  {GAMEMODES.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="cfg-view-distance" className="block text-xs font-medium text-slate-300">
                  View Distance (4–12 chunks)
                </label>
                <input
                  id="cfg-view-distance"
                  type="number"
                  min={4}
                  max={12}
                  value={config.viewDistance}
                  onChange={(e) =>
                    onChangeConfig({ viewDistance: Math.max(4, Math.min(12, Number(e.target.value) || 8)) })
                  }
                  className="w-full min-h-[42px] px-3 rounded-lg bg-[#0B0F17] border border-slate-700 text-sm text-slate-100 font-mono tabular-nums focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="cfg-sim-distance" className="block text-xs font-medium text-slate-300">
                  Simulation Distance (4–10 chunks)
                </label>
                <input
                  id="cfg-sim-distance"
                  type="number"
                  min={4}
                  max={10}
                  value={config.simulationDistance}
                  onChange={(e) =>
                    onChangeConfig({ simulationDistance: Math.max(4, Math.min(10, Number(e.target.value) || 6)) })
                  }
                  className="w-full min-h-[42px] px-3 rounded-lg bg-[#0B0F17] border border-slate-700 text-sm text-slate-100 font-mono tabular-nums focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="cfg-level-seed" className="block text-xs font-medium text-slate-300">
                  World Seed (Optional)
                </label>
                <input
                  id="cfg-level-seed"
                  type="text"
                  maxLength={64}
                  placeholder="Leave blank for random world"
                  value={config.levelSeed}
                  onChange={(e) => onChangeConfig({ levelSeed: e.target.value })}
                  className="w-full min-h-[42px] px-3 rounded-lg bg-[#0B0F17] border border-slate-700 text-sm text-slate-100 font-mono placeholder:text-slate-600 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="cfg-spawn-protection" className="block text-xs font-medium text-slate-300">
                  Spawn Protection Radius (0–32 blocks)
                </label>
                <input
                  id="cfg-spawn-protection"
                  type="number"
                  min={0}
                  max={32}
                  value={config.spawnProtection}
                  onChange={(e) =>
                    onChangeConfig({ spawnProtection: Math.max(0, Math.min(32, Number(e.target.value) || 0)) })
                  }
                  className="w-full min-h-[42px] px-3 rounded-lg bg-[#0B0F17] border border-slate-700 text-sm text-slate-100 font-mono tabular-nums focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <div className="divide-y divide-slate-800/80 pt-2">
              <label className="py-3 flex items-start justify-between gap-4 cursor-pointer">
                <div>
                  <p className="text-sm font-medium text-slate-100">Cracked Java Support (online-mode=false)</p>
                  <p className="text-xs text-slate-400">
                    Allows cracked/offline launchers (TLauncher, SKLauncher, PojavLauncher) to join alongside SkinsRestorer &amp; LibreLogin.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={!config.onlineMode}
                  onChange={(e) => onChangeConfig({ onlineMode: !e.target.checked })}
                  className="w-5 h-5 mt-0.5 accent-emerald-500 shrink-0"
                />
              </label>

              <label className="py-3 flex items-start justify-between gap-4 cursor-pointer">
                <div>
                  <p className="text-sm font-medium text-slate-100">GeyserMC Bedrock Crossplay (UDP {config.bedrockPort})</p>
                  <p className="text-xs text-slate-400">
                    Installs Geyser-Spigot and generates <code className="font-mono text-slate-300">Geyser-Spigot/config.yml</code>. Requires a UDP-capable tunnel.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={config.geyserEnabled}
                  onChange={(e) => handleToggleGeyser(e.target.checked)}
                  className="w-5 h-5 mt-0.5 accent-emerald-500 shrink-0"
                />
              </label>

              <label className="py-3 flex items-start justify-between gap-4 cursor-pointer">
                <div>
                  <p className="text-sm font-medium text-slate-100">Floodgate (Bedrock Without Java Account)</p>
                  <p className="text-xs text-slate-400">
                    Lets Bedrock players join directly without needing a paid Java Edition account (<code className="font-mono text-slate-300">auth-type: floodgate</code>).
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={config.floodgateEnabled}
                  onChange={(e) => handleToggleFloodgate(e.target.checked)}
                  className="w-5 h-5 mt-0.5 accent-emerald-500 shrink-0"
                />
              </label>

              <div className="py-3 grid grid-cols-2 sm:grid-cols-3 gap-3">
                <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.pvp}
                    onChange={(e) => onChangeConfig({ pvp: e.target.checked })}
                    className="w-4 h-4 accent-emerald-500"
                  />
                  <span>Enable PvP</span>
                </label>
                <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.allowNether}
                    onChange={(e) => onChangeConfig({ allowNether: e.target.checked })}
                    className="w-4 h-4 accent-emerald-500"
                  />
                  <span>Allow Nether</span>
                </label>
                <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.allowFlight}
                    onChange={(e) => onChangeConfig({ allowFlight: e.target.checked })}
                    className="w-4 h-4 accent-emerald-500"
                  />
                  <span>Allow Flight</span>
                </label>
                <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.enableCommandBlock}
                    onChange={(e) => onChangeConfig({ enableCommandBlock: e.target.checked })}
                    className="w-4 h-4 accent-emerald-500"
                  />
                  <span>Command Blocks</span>
                </label>
                <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.hardcore}
                    onChange={(e) => onChangeConfig({ hardcore: e.target.checked })}
                    className="w-4 h-4 accent-emerald-500"
                  />
                  <span>Hardcore Mode</span>
                </label>
                <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.whiteList}
                    onChange={(e) => onChangeConfig({ whiteList: e.target.checked })}
                    className="w-4 h-4 accent-emerald-500"
                  />
                  <span>Enable Whitelist</span>
                </label>
                <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.spawnMonsters}
                    onChange={(e) => onChangeConfig({ spawnMonsters: e.target.checked })}
                    className="w-4 h-4 accent-emerald-500"
                  />
                  <span>Spawn Monsters</span>
                </label>
                <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.spawnAnimals}
                    onChange={(e) => onChangeConfig({ spawnAnimals: e.target.checked })}
                    className="w-4 h-4 accent-emerald-500"
                  />
                  <span>Spawn Animals</span>
                </label>
                <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.spawnNpcs}
                    onChange={(e) => onChangeConfig({ spawnNpcs: e.target.checked })}
                    className="w-4 h-4 accent-emerald-500"
                  />
                  <span>Spawn Villagers</span>
                </label>
                <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer col-span-2 sm:col-span-3 pt-1">
                  <input
                    type="checkbox"
                    checked={config.autoSaveWorldBackup}
                    onChange={(e) => onChangeConfig({ autoSaveWorldBackup: e.target.checked })}
                    className="w-4 h-4 accent-emerald-500"
                  />
                  <span>Auto World Artifact Backup (restores world on next session)</span>
                </label>
              </div>
            </div>
          </section>

          {/* Networking & Tunnel Configuration */}
          <section className="bg-[#111622] border border-slate-800/90 rounded-xl p-6 space-y-5">
            <div>
              <h2 className="text-base font-semibold text-white">Ports &amp; External Tunnel Networking</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                GitHub Actions runners do not accept public inbound traffic. Configure an external tunnel (like playit.gg) to make the server joinable.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="cfg-java-port" className="block text-xs font-medium text-slate-300">
                  Java Local TCP Port
                </label>
                <input
                  id="cfg-java-port"
                  type="number"
                  min={1024}
                  max={65535}
                  value={config.javaPort}
                  onChange={(e) => onChangeConfig({ javaPort: Number(e.target.value) || 25565 })}
                  className="w-full min-h-[42px] px-3 rounded-lg bg-[#0B0F17] border border-slate-700 text-sm text-slate-100 font-mono tabular-nums focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="cfg-bedrock-port" className="block text-xs font-medium text-slate-300">
                  Geyser Local UDP Port
                </label>
                <input
                  id="cfg-bedrock-port"
                  type="number"
                  min={1024}
                  max={65535}
                  value={config.bedrockPort}
                  onChange={(e) => onChangeConfig({ bedrockPort: Number(e.target.value) || 19132 })}
                  className="w-full min-h-[42px] px-3 rounded-lg bg-[#0B0F17] border border-slate-700 text-sm text-slate-100 font-mono tabular-nums focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <label htmlFor="cfg-networking-mode" className="block text-xs font-medium text-slate-300">
                  Workflow Tunnel Mode
                </label>
                <select
                  id="cfg-networking-mode"
                  value={config.networkingMode}
                  onChange={(e) => onChangeConfig({ networkingMode: e.target.value as NetworkingMode })}
                  className="w-full min-h-[42px] px-3 rounded-lg bg-[#0B0F17] border border-slate-700 text-sm text-slate-100 focus:outline-none focus:border-emerald-500"
                >
                  <option value="pinggy">Warden NXS + Pinggy WebRTC — NO VPN, NO Card, NO Account, NO playit.gg (Recommended · Bedrock 26.x NetherNet)</option>
                  <option value="tailscale">Tailscale Mesh — Uses Tailscale VPN App (TAILSCALE_AUTHKEY)</option>
                  <option value="playit">playit.gg — Requires playit.gg Account &amp; PLAYIT_SECRET_KEY</option>
                  <option value="custom_tunnel">Manual / Custom Tunnel (configure in workflow)</option>
                  <option value="none">No Tunnel (runner-local only — not publicly joinable)</option>
                </select>
                {config.networkingMode === 'pinggy' && (
                  <p className="text-xs text-emerald-300/90 bg-emerald-500/10 border border-emerald-500/25 rounded-lg p-3 leading-relaxed">
                    <strong>Zero-VPN · Zero-Card · Modern Bedrock NetherNet Ready:</strong> Uses official GeyserMC <strong>Warden NXS</strong> HTTPS signaling (<code className="font-mono text-emerald-200">*.wdn.gg</code> port <code className="font-mono text-emerald-200">443</code>) paired with automatic <strong>Pinggy WebRTC UDP</strong> (port 19133) — fixing Bedrock 26.x &ldquo;An error has occurred&rdquo; errors with no VPN, no credit card, no playit.gg, and no GitHub Secrets! Just click <strong>Commit Config to GitHub</strong> and <strong>Start Server</strong>.
                  </p>
                )}
                {config.networkingMode === 'playit' && (
                  <p className="text-xs text-slate-300 bg-slate-800/50 border border-slate-700 rounded-lg p-3 leading-relaxed">
                    <strong>playit.gg Mode:</strong> Requires a playit.gg account, a Minecraft Bedrock (UDP 19132) tunnel, and <code className="font-mono text-slate-200">PLAYIT_SECRET_KEY</code> in GitHub Repo Secrets. Prefer <strong>Pinggy</strong> above for zero-setup joining.
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="cfg-java-addr" className="block text-xs font-medium text-slate-300">
                  Verified Java Tunnel Address (Optional)
                </label>
                <input
                  id="cfg-java-addr"
                  type="text"
                  placeholder="e.g. your-tunnel.gl.joinmc.link:25565"
                  value={config.verifiedJavaAddress}
                  onChange={(e) => onChangeConfig({ verifiedJavaAddress: e.target.value })}
                  className="w-full min-h-[42px] px-3 rounded-lg bg-[#0B0F17] border border-slate-700 text-sm text-slate-100 font-mono placeholder:text-slate-600 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="cfg-bedrock-addr" className="block text-xs font-medium text-slate-300">
                  Verified Bedrock UDP Address (Optional)
                </label>
                <input
                  id="cfg-bedrock-addr"
                  type="text"
                  placeholder="e.g. your-tunnel.gl.at.ply.gg:19132"
                  value={config.verifiedBedrockAddress}
                  onChange={(e) => onChangeConfig({ verifiedBedrockAddress: e.target.value })}
                  className="w-full min-h-[42px] px-3 rounded-lg bg-[#0B0F17] border border-slate-700 text-sm text-slate-100 font-mono placeholder:text-slate-600 focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <div className="p-3 rounded-lg bg-amber-500/8 border border-amber-500/25 text-xs text-amber-200/90 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>
                Only enter tunnel addresses you have actually created and verified. Leave blank if you have not set up a tunnel yet.
              </span>
            </div>
          </section>
        </div>

        {/* Right Sticky Panel: Live Generated Files Preview */}
        <section className="xl:col-span-5 bg-[#111622] border border-slate-800/90 rounded-xl overflow-hidden xl:sticky xl:top-20">
          <div className="p-4 border-b border-slate-800/90 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <FileCode2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-white">Generated Repository Files</h2>
                <p className="text-[11px] text-slate-400">
                  {previewLoading ? 'Regenerating files...' : `${generatedFiles.length} files ready to commit`}
                </p>
              </div>
            </div>

            {activeFile && (
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handleCopyFile}
                  className="min-h-[34px] px-2.5 rounded-lg border border-slate-800 hover:bg-slate-800 text-xs text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                >
                  {copiedFile ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedFile ? 'Copied' : 'Copy'}</span>
                </button>
                <button
                  type="button"
                  aria-label="Download active file"
                  onClick={() =>
                    downloadTextFile(activeFile.path.split('/').pop() || 'file.txt', activeFile.content)
                  }
                  className="min-h-[34px] min-w-[34px] rounded-lg border border-slate-800 hover:bg-slate-800 text-slate-300 flex items-center justify-center cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          <div className="px-3 py-2.5 border-b border-slate-800/90 bg-[#0E131D] flex flex-wrap gap-1.5">
            {generatedFiles.map((file) => {
              const selected = activeFile?.path === file.path;
              return (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => setSelectedFilePath(file.path)}
                  className={`px-2.5 py-1.5 rounded-md font-mono text-[11px] transition-colors cursor-pointer ${
                    selected
                      ? 'bg-slate-800 text-emerald-300 border border-slate-700'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/40 border border-transparent'
                  }`}
                >
                  {file.path.split('/').pop()}
                </button>
              );
            })}
          </div>

          {activeFile && (
            <div className="p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                <span className="font-mono text-slate-300 truncate">{activeFile.path}</span>
                <span className="shrink-0">{activeFile.content.split('\n').length} lines</span>
              </div>
              <p className="text-xs text-slate-400">{activeFile.description}</p>
              <pre className="p-3.5 rounded-lg bg-[#080B12] border border-slate-800/90 text-[11px] leading-relaxed font-mono text-slate-200 overflow-x-auto max-h-[520px] overflow-y-auto whitespace-pre">
                {activeFile.content}
              </pre>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
