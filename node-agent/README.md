# MineCloud Provider-Independent Node Agent

The MineCloud Control Plane (website/API) and the Minecraft Game Server Node are strictly separated services. You can use MineCloud with **any** compatible hosting provider (via Pterodactyl Client API, exaroton REST API) OR attach your own self-hosted Linux node using this generic agent.

## Provider-Independent Node Options

1. **Any Pterodactyl-Based Minecraft Host (No Node Agent Required)**
   - Configure `PTERODACTYL_PANEL_URL` and `PTERODACTYL_CLIENT_API_KEY` in backend environment secrets to manage servers directly via the official Pterodactyl Client API (`/api/client`).

2. **exaroton (Official REST API — No Node Agent Required)**
   - Configure `EXAROTON_API_TOKEN` in backend environment secrets to control servers via `https://api.exaroton.com/v1`.

3. **Self-Hosted Linux PC / Laptop / Raspberry Pi / Generic VPS (Uses This Node Agent)**
   - Install Ubuntu/Debian + run the 1-line setup command from **MineCloud → Super Admin → Nodes**.
   - If behind home ISP CGNAT, run a `playit.gg` tunnel alongside the node agent to expose TCP 25565 (Java) and UDP 19132 (Bedrock/GeyserMC) without router port forwarding.

## Manual Install on Ubuntu / Debian

```bash
sudo bash install.sh
```
