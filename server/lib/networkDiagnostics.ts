import dns from 'node:dns/promises';
import net from 'node:net';
import { performance } from 'node:perf_hooks';
import type { MineHostServerConfig } from './minecraftGenerator';
import {
  CLIENT_NETWORK_DISCLAIMER,
  validateOptimizationSettings,
  type NetworkDiagnosticsResult,
} from './performanceOptimizer';

const DEFAULT_SIGNALING_HOST = 'agent.warden.cloud';
const DEFAULT_SIGNALING_PORT = 443;

export function isPrivateOrReservedIp(ip: string): boolean {
  const normalized = ip.trim().toLowerCase();
  if (!normalized) return true;

  // IPv6 checks
  if (normalized.includes(':')) {
    if (
      normalized === '::1' ||
      normalized === '::' ||
      normalized.startsWith('fc') ||
      normalized.startsWith('fd') ||
      normalized.startsWith('fe8') ||
      normalized.startsWith('fe9') ||
      normalized.startsWith('fea') ||
      normalized.startsWith('feb') ||
      normalized.startsWith('ff')
    ) {
      return true;
    }
    const mappedMatch = normalized.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mappedMatch && mappedMatch[1]) {
      return isPrivateOrReservedIp(mappedMatch[1]);
    }
    return false;
  }

  // IPv4 checks
  const parts = normalized.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true; // link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT / Tailscale private range
  if (a >= 224) return true; // multicast / reserved
  return false;
}

export function parsePublicTarget(
  rawAddress: string,
  defaultPort: number,
): { host: string; port: number } {
  const cleaned = rawAddress
    .trim()
    .replace(/^(https?|tcp|udp):\/\//i, '')
    .split('/')[0]
    .trim();

  if (!cleaned || cleaned.length > 140) {
    throw new Error('Target host is empty or too long.');
  }

  let host = cleaned;
  let port = defaultPort;

  const lastColon = cleaned.lastIndexOf(':');
  if (lastColon > 0 && cleaned.indexOf(':') === lastColon) {
    host = cleaned.slice(0, lastColon);
    const parsedPort = Number(cleaned.slice(lastColon + 1));
    if (!Number.isInteger(parsedPort) || parsedPort < 1 || parsedPort > 65535) {
      throw new Error('Target port must be between 1 and 65535.');
    }
    port = parsedPort;
  }

  const lowerHost = host.toLowerCase();
  if (
    !/^[a-z0-9.-]+$/.test(lowerHost) ||
    lowerHost === 'localhost' ||
    lowerHost.endsWith('.local') ||
    lowerHost.endsWith('.internal') ||
    lowerHost.endsWith('.localhost')
  ) {
    throw new Error('Only public hostnames or public IPv4 addresses are allowed for network diagnostics.');
  }

  if (net.isIP(lowerHost) && isPrivateOrReservedIp(lowerHost)) {
    throw new Error('Private, loopback, and metadata IP addresses cannot be probed.');
  }

  return { host: lowerHost, port };
}

function tcpConnectOnce(ip: string, port: number, timeoutMs = 2500): Promise<number | null> {
  return new Promise((resolve) => {
    const start = performance.now();
    const socket = new net.Socket();
    let settled = false;

    const finish = (rtt: number | null) => {
      if (settled) return;
      settled = true;
      socket.removeAllListeners();
      socket.destroy();
      resolve(rtt);
    };

    socket.setTimeout(timeoutMs);
    socket.once('connect', () => {
      finish(Math.round((performance.now() - start) * 10) / 10);
    });
    socket.once('timeout', () => finish(null));
    socket.once('error', () => finish(null));

    socket.connect(port, ip);
  });
}

export async function runNetworkDiagnostics(params: {
  config: MineHostServerConfig;
  targetAddress?: string;
  targetSource?: NetworkDiagnosticsResult['targetSource'];
}): Promise<NetworkDiagnosticsResult> {
  const opt = validateOptimizationSettings(params.config.optimization);
  const checkedAt = new Date().toISOString();

  let targetHost = DEFAULT_SIGNALING_HOST;
  let targetPort = DEFAULT_SIGNALING_PORT;
  let targetSource: NetworkDiagnosticsResult['targetSource'] = params.targetSource ?? 'warden_signaling';

  if (params.targetAddress && params.targetAddress.trim()) {
    const parsed = parsePublicTarget(params.targetAddress, params.config.javaPort || 25565);
    targetHost = parsed.host;
    targetPort = parsed.port;
    targetSource = params.targetSource ?? 'configured';
  }

  const compressionRecommendation =
    opt.networkCompressionThreshold === 256 && (!params.config.geyserEnabled || opt.geyserCompressionLevel <= 1)
      ? 'Paper (256B) and Geyser (level 1) packet compression are tuned for low block-break latency.'
      : 'Set Paper network-compression-threshold=256 and Geyser compression-level=1 to reduce server-side packet encoding delay.';

  const compressionAudit = {
    paperThreshold: opt.networkCompressionThreshold,
    geyserCompression: opt.geyserCompressionLevel,
    networkingMode: params.config.networkingMode,
    recommendation: compressionRecommendation,
  };

  let dnsMs: number | null = null;
  let resolvedIp: string | null = null;

  try {
    if (net.isIPv4(targetHost)) {
      resolvedIp = targetHost;
      dnsMs = 0;
    } else {
      const dnsStart = performance.now();
      const lookedUp = await dns.lookup(targetHost, { family: 4 });
      dnsMs = Math.round((performance.now() - dnsStart) * 10) / 10;
      resolvedIp = lookedUp.address;
    }
  } catch (err) {
    return {
      checkedAt,
      targetHost,
      targetPort,
      targetSource,
      dnsMs: null,
      resolvedIp: null,
      probesSent: 4,
      probesSucceeded: 0,
      packetLossPct: 100,
      avgRttMs: null,
      minRttMs: null,
      maxRttMs: null,
      jitterMs: null,
      tcpStable: false,
      compressionAudit,
      clientSideDisclaimer: CLIENT_NETWORK_DISCLAIMER,
      error: `DNS lookup failed for ${targetHost}: ${err instanceof Error ? err.message : 'unknown error'}`,
    };
  }

  if (!resolvedIp || isPrivateOrReservedIp(resolvedIp)) {
    throw new Error(`Resolved address for ${targetHost} is private or reserved and cannot be probed.`);
  }

  const probesSent = 4;
  const rtts: number[] = [];
  for (let i = 0; i < probesSent; i += 1) {
    const rtt = await tcpConnectOnce(resolvedIp, targetPort, 2500);
    if (rtt !== null) rtts.push(rtt);
  }

  const probesSucceeded = rtts.length;
  const packetLossPct = Math.round(((probesSent - probesSucceeded) / probesSent) * 100);

  let avgRttMs: number | null = null;
  let minRttMs: number | null = null;
  let maxRttMs: number | null = null;
  let jitterMs: number | null = null;

  if (rtts.length > 0) {
    avgRttMs = Math.round((rtts.reduce((sum, v) => sum + v, 0) / rtts.length) * 10) / 10;
    minRttMs = Math.min(...rtts);
    maxRttMs = Math.max(...rtts);
    if (rtts.length >= 2) {
      let deltaSum = 0;
      for (let i = 1; i < rtts.length; i += 1) {
        deltaSum += Math.abs(rtts[i] - rtts[i - 1]);
      }
      jitterMs = Math.round((deltaSum / (rtts.length - 1)) * 10) / 10;
    } else {
      jitterMs = 0;
    }
  }

  const tcpStable = probesSucceeded === probesSent && (jitterMs === null || jitterMs <= 35);

  return {
    checkedAt,
    targetHost,
    targetPort,
    targetSource,
    dnsMs,
    resolvedIp,
    probesSent,
    probesSucceeded,
    packetLossPct,
    avgRttMs,
    minRttMs,
    maxRttMs,
    jitterMs,
    tcpStable,
    compressionAudit,
    clientSideDisclaimer: CLIENT_NETWORK_DISCLAIMER,
    ...(probesSucceeded === 0
      ? { error: `TCP port ${targetPort} on ${targetHost} did not respond within 2.5s.` }
      : {}),
  };
}
