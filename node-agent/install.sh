#!/usr/bin/env bash
set -euo pipefail

echo "=== MineCloud Dedicated Minecraft Node Installer (Ubuntu/Debian) ==="

if [[ $EUID -ne 0 ]]; then
  echo "Please run as root (sudo bash install.sh)"
  exit 1
fi

apt-get update -y
apt-get install -y curl gnupg ca-certificates ufw

# Install Eclipse Temurin Java 21 (required for Paper 1.20.6 - 1.21.4+)
if ! command -v java >/dev/null 2>&1; then
  mkdir -p /etc/apt/keyrings
  curl -fsSL https://packages.adoptium.net/artifactory/api/gpg/key/public | gpg --dearmor -o /etc/apt/keyrings/adoptium.gpg
  echo "deb [signed-by=/etc/apt/keyrings/adoptium.gpg] https://packages.adoptium.net/artifactory/deb $(awk -F= '/^VERSION_CODENAME/{print$2}' /etc/os-release) main" > /etc/apt/sources.list.d/adoptium.list
  apt-get update -y
  apt-get install -y temurin-21-jdk
fi

# Install Node.js 22 LTS
if ! command -v node >/dev/null 2>&1; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi

# Open Minecraft Java (TCP 25565) and Bedrock GeyserMC (UDP 19132) firewall ports
ufw allow 25565/tcp comment 'Minecraft Java Edition' || true
ufw allow 19132/udp comment 'Minecraft Bedrock GeyserMC' || true

mkdir -p /opt/minecloud-agent
cp -f "$(dirname "$0")/package.json" /opt/minecloud-agent/package.json
cp -f "$(dirname "$0")/agent.mjs" /opt/minecloud-agent/agent.mjs
cd /opt/minecloud-agent
npm install --omit=dev

cat <<'EOF' > /etc/systemd/system/minecloud-agent.service
[Unit]
Description=MineCloud Dedicated Minecraft Node Agent
After=network.target

[Service]
Type=simple
WorkingDirectory=/opt/minecloud-agent
EnvironmentFile=/opt/minecloud-agent/.env
ExecStart=/usr/bin/node /opt/minecloud-agent/agent.mjs
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF

echo ""
echo "Installation complete! Next steps:"
echo "1. Register this node in the MineCloud Super Admin panel to get your one-time pairing secret."
echo "2. Create /opt/minecloud-agent/.env with:"
echo "   MINECLOUD_URL=wss://YOUR-MINECLOUD-URL/ws/node"
echo "   MINECLOUD_NODE_ID=node_xxxxxx"
echo "   MINECLOUD_NODE_SECRET=your_one_time_secret"
echo "   MINECLOUD_PUBLIC_HOST=your.vps.ip.address"
echo "3. Start the service:"
echo "   systemctl daemon-reload && systemctl enable --now minecloud-agent"
echo "   journalctl -u minecloud-agent -f"
