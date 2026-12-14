#!/usr/bin/env bash
set -euo pipefail

echo "============================================================"
echo "  MineCloud 24/7 Dedicated Minecraft Node — 1-Line Installer"
echo "============================================================"

if [[ $EUID -ne 0 ]]; then
  echo "ERROR: Please run this installer with sudo."
  exit 1
fi

: "${MINECLOUD_APP_URL:?Missing MINECLOUD_APP_URL}"
: "${MINECLOUD_URL:?Missing MINECLOUD_URL}"
: "${MINECLOUD_NODE_ID:?Missing MINECLOUD_NODE_ID}"
: "${MINECLOUD_NODE_SECRET:?Missing MINECLOUD_NODE_SECRET}"

if [[ ! "$MINECLOUD_APP_URL" =~ ^https?://[^[:space:]]+$ ]]; then
  echo "ERROR: Invalid MINECLOUD_APP_URL format."
  exit 1
fi
if [[ ! "$MINECLOUD_URL" =~ ^wss?://[^[:space:]]+$ ]]; then
  echo "ERROR: Invalid MINECLOUD_URL format."
  exit 1
fi
if [[ ! "$MINECLOUD_NODE_ID" =~ ^[a-zA-Z0-9_-]{3,64}$ ]]; then
  echo "ERROR: Invalid MINECLOUD_NODE_ID format."
  exit 1
fi

BASE_URL="${MINECLOUD_APP_URL%/}"
export DEBIAN_FRONTEND=noninteractive

echo "[1/5] Installing base tools, Java 21, and Node.js 22..."
apt-get update -y
apt-get install -y curl gnupg ca-certificates ufw

# Install Java 21 (native openjdk-21 works on both ARM64 and x86_64 Linux hosts)
if ! command -v java >/dev/null 2>&1; then
  if apt-cache show openjdk-21-jre-headless >/dev/null 2>&1; then
    apt-get install -y openjdk-21-jre-headless
  else
    mkdir -p /etc/apt/keyrings
    curl -fsSL https://packages.adoptium.net/artifactory/api/gpg/key/public | gpg --dearmor -o /etc/apt/keyrings/adoptium.gpg
    echo "deb [signed-by=/etc/apt/keyrings/adoptium.gpg] https://packages.adoptium.net/artifactory/deb $(awk -F= '/^VERSION_CODENAME/{print$2}' /etc/os-release) main" > /etc/apt/sources.list.d/adoptium.list
    apt-get update -y
    apt-get install -y temurin-21-jre
  fi
fi

# Install Node.js 22 LTS
if ! command -v node >/dev/null 2>&1; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi

echo "[2/5] Opening Minecraft Java (TCP 25565) & Bedrock Geyser (UDP 19132) ports..."
ufw allow 25565/tcp comment 'Minecraft Java Edition' >/dev/null 2>&1 || true
ufw allow 19132/udp comment 'Minecraft Bedrock GeyserMC' >/dev/null 2>&1 || true

# Some Linux cloud images restrict non-SSH ports in iptables by default; insert ACCEPT rules cleanly
if command -v iptables >/dev/null 2>&1; then
  iptables -C INPUT -p tcp --dport 25565 -j ACCEPT 2>/dev/null || iptables -I INPUT 6 -p tcp --dport 25565 -j ACCEPT 2>/dev/null || iptables -I INPUT 1 -p tcp --dport 25565 -j ACCEPT
  iptables -C INPUT -p udp --dport 19132 -j ACCEPT 2>/dev/null || iptables -I INPUT 6 -p udp --dport 19132 -j ACCEPT 2>/dev/null || iptables -I INPUT 1 -p udp --dport 19132 -j ACCEPT
  if command -v netfilter-persistent >/dev/null 2>&1; then
    netfilter-persistent save >/dev/null 2>&1 || true
  fi
fi

echo "[3/5] Downloading MineCloud Node Agent..."
mkdir -p /opt/minecloud-agent
curl -fsSL "${BASE_URL}/api/node-agent/package.json" -o /opt/minecloud-agent/package.json
curl -fsSL "${BASE_URL}/api/node-agent/agent.mjs" -o /opt/minecloud-agent/agent.mjs
cd /opt/minecloud-agent
npm install --omit=dev

echo "[4/5] Saving secure credentials..."
DETECTED_HOST="${MINECLOUD_PUBLIC_HOST:-}"
if [[ -z "$DETECTED_HOST" ]]; then
  DETECTED_HOST="$(curl -fsS --max-time 5 https://api.ipify.org 2>/dev/null || true)"
fi

umask 077
{
  printf 'MINECLOUD_URL=%s\n' "$MINECLOUD_URL"
  printf 'MINECLOUD_NODE_ID=%s\n' "$MINECLOUD_NODE_ID"
  printf 'MINECLOUD_NODE_SECRET=%s\n' "$MINECLOUD_NODE_SECRET"
  if [[ -n "$DETECTED_HOST" ]]; then
    printf 'MINECLOUD_PUBLIC_HOST=%s\n' "$DETECTED_HOST"
  fi
} > /opt/minecloud-agent/.env
chmod 600 /opt/minecloud-agent/.env

echo "[5/5] Starting 24/7 systemd background service..."
cat <<'EOF' > /etc/systemd/system/minecloud-agent.service
[Unit]
Description=MineCloud 24/7 Dedicated Minecraft Node Agent
After=network-online.target
Wants=network-online.target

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

systemctl daemon-reload
systemctl enable --now minecloud-agent
systemctl restart minecloud-agent

echo ""
echo "============================================================"
echo "  SUCCESS! MineCloud 24/7 Node Agent is running!"
if [[ -n "$DETECTED_HOST" ]]; then
  echo "  Detected Public IP: ${DETECTED_HOST}"
fi
echo "  Open MineCloud -> Super Admin -> Nodes to confirm it is Connected."
echo "  Check live logs anytime: sudo journalctl -u minecloud-agent -f"
echo "============================================================"
