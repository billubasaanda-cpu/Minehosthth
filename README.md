# MineHost GitHub

Full-stack Minecraft Java (PaperMC) + Bedrock (GeyserMC & Floodgate) server control panel, Performance Optimizer, Friends RBAC, and Android APK Builder powered by GitHub Actions, React 19, TypeScript, Express, and Firebase.

## Included Features

- **Server Control Dashboard**: Start, stop, and restart PaperMC GitHub Actions sessions (respecting GitHub's 6-hour limit) with live Warden NXS + Pinggy WebRTC Zero-VPN endpoints and real-time countdown timers.
- **Advanced Performance Optimizer**: Real live telemetry (TPS, MSPT, CPU, RAM/GC, Disk I/O, Network latency/jitter/loss), Smart Lag Detection with backup-first 1-click fixes, Paper/Spigot/Bukkit YAML generators, Spark profiler support, and automatic 12GB Aikar G1GC flags.
- **Friends & Access (Firebase RBAC)**: Main Admin role + friend invitations, live shared server IP sync, and permission-based Start/Restart request workflow.
- **Installable PWA & Android APK Builder**: Installable Progressive Web App plus automated GitHub Actions `.apk` compiler (`MineHost-App.apk`).
- **Complete Web App GitHub Publisher**: Atomic 1-click upload of the entire web application source code and deployment configs (`Dockerfile`, `render.yaml`, CI workflow) to your connected GitHub repository.

## Quick Start (Local)

```bash
cp .env.example .env
# Fill in GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET, and APP_URL=http://localhost:3000
npm install
npm run dev
```

## Production Build & Tests

```bash
npm run lint
npm test
npm run build
NODE_ENV=production npm start
```

## Production Hosting

Because MineHost GitHub includes an Express backend (`server.ts`) for server-side GitHub OAuth, authenticated GitHub API requests, and live TCP/DNS network probes, deploy it to a Node.js/Docker host (**Render**, **Railway**, or **Google Cloud Run**). See [`DEPLOYMENT.md`](./DEPLOYMENT.md) for step-by-step instructions.
