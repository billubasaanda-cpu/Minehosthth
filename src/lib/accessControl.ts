import type { MineHostServerConfig, ServerStatusResponse } from '../types/minehost';

export const MAIN_ADMIN_EMAILS = [
  'gargrinki2185@gmail.com',
  'rohangarggg@gmail.com',
] as const;

export type FriendRole = 'ADMIN' | 'OPERATOR' | 'PLAYER';
export type FriendStatus = 'active' | 'revoked';
export type ServerRequestAction = 'start' | 'restart';
export type ServerRequestStatus = 'pending' | 'completed' | 'dismissed';

export interface FriendMemberRecord {
  id: string;
  email: string;
  displayName: string;
  role: FriendRole;
  status: FriendStatus;
  note: string;
  addedByUid: string;
  addedByEmail: string;
  createdAtMs: number | null;
  updatedAtMs: number | null;
}

export interface SharedServerSnapshot {
  id: string;
  ownerUid: string;
  serverName: string;
  mcVersion: string;
  status: 'offline' | 'starting' | 'online';
  provider: string;
  javaAddress: string;
  bedrockHost: string;
  bedrockPort: number;
  bedrockAddress: string;
  maxPlayers: number;
  ramMb: number;
  onlineMode: boolean;
  geyserEnabled: boolean;
  tailscaleNote: string;
  updatedAtMs?: number | null;
}

export interface ServerActionRequestRecord {
  id: string;
  requesterUid: string;
  requesterName: string;
  action: ServerRequestAction;
  status: ServerRequestStatus;
  message: string;
  createdAtMs: number | null;
  updatedAtMs: number | null;
}

const VALID_ID_REGEX = /^[a-zA-Z0-9_\-]+$/;
const BASIC_EMAIL_REGEX = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;

export function isMainAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return (MAIN_ADMIN_EMAILS as readonly string[]).includes(normalized);
}

/**
 * Deterministic email -> Firestore document ID transformation.
 * Must stay 100% identical to emailToMemberKey() in firestore.rules.
 */
export function emailToMemberKey(email: string): string {
  return email
    .trim()
    .toLowerCase()
    .replace(/@/g, '__at__')
    .replace(/\./g, '__dot__')
    .replace(/\+/g, '__plus__')
    .replace(/-/g, '__dash__');
}

export interface FriendInviteValidationResult {
  valid: boolean;
  error?: string;
  normalized?: {
    id: string;
    email: string;
    displayName: string;
    role: FriendRole;
    note: string;
  };
}

export function validateFriendInviteInput(input: {
  email: string;
  displayName: string;
  role: FriendRole;
  note?: string;
  currentAdminEmail?: string | null;
}): FriendInviteValidationResult {
  const email = input.email.trim().toLowerCase();
  const displayName = input.displayName.trim();
  const note = (input.note ?? '').trim().slice(0, 160);
  const role = input.role;

  if (!email || !BASIC_EMAIL_REGEX.test(email) || email.length > 160) {
    return { valid: false, error: 'Please enter a valid Gmail or email address for your friend.' };
  }

  if (
    isMainAdminEmail(email) ||
    (input.currentAdminEmail && email === input.currentAdminEmail.trim().toLowerCase())
  ) {
    return { valid: false, error: 'You are already the Main Admin — enter a friend’s email instead.' };
  }

  const id = emailToMemberKey(email);
  if (id.length < 3 || id.length > 128 || !VALID_ID_REGEX.test(id)) {
    return { valid: false, error: 'Email contains unsupported characters for access rules.' };
  }

  if (displayName.length < 1 || displayName.length > 64) {
    return { valid: false, error: 'Friend name must be between 1 and 64 characters.' };
  }

  if (!(['ADMIN', 'OPERATOR', 'PLAYER'] as readonly string[]).includes(role)) {
    return { valid: false, error: 'Invalid friend role selected.' };
  }

  return {
    valid: true,
    normalized: {
      id,
      email,
      displayName,
      role,
      note,
    },
  };
}

function clampInt(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.round(value)));
}

export function buildSharedServerSnapshot(params: {
  ownerUid: string;
  config: MineHostServerConfig;
  statusData: ServerStatusResponse | null;
  serverId?: string;
}): SharedServerSnapshot {
  const { ownerUid, config, statusData, serverId = 'primary' } = params;
  const live = statusData?.liveConnection ?? null;

  const provider = (live?.provider || config.networkingMode || 'none').slice(0, 40);
  const javaAddress = (live?.javaAddress || config.verifiedJavaAddress || '').slice(0, 160);
  const bedrockHost = (live?.bedrockHost || '').slice(0, 160);
  const bedrockPort = clampInt(
    live?.bedrockPort ?? config.bedrockPort,
    1,
    65535,
    19132,
  );
  const bedrockAddress = (
    live?.bedrockAddress ||
    (bedrockHost ? `${bedrockHost}:${bedrockPort}` : config.verifiedBedrockAddress || '')
  ).slice(0, 180);

  const tailscaleNote =
    provider === 'tailscale'
      ? 'Tailscale mode: Keep Tailscale ON (with Use Tailscale DNS OFF in Tailscale settings) and join the Bedrock IP & Port below.'
      : provider === 'pinggy'
      ? 'No VPN & No extra app needed! Open Minecraft Bedrock -> Play -> Servers -> Add Server -> paste the live Address and Port below and join directly.'
      : 'No VPN needed! Open Minecraft Bedrock -> Play -> Servers -> Add Server -> paste the live Address and Port below and join directly.';

  return {
    id: serverId,
    ownerUid,
    serverName: (config.serverName || 'MineHost Survival SMP').trim().slice(0, 80) || 'MineHost SMP',
    mcVersion: (config.mcVersion || '1.21.4').trim().slice(0, 32) || '1.21.4',
    status: statusData?.serverStatus ?? 'offline',
    provider,
    javaAddress,
    bedrockHost,
    bedrockPort,
    bedrockAddress,
    maxPlayers: clampInt(config.maxPlayers, 1, 100, 10),
    ramMb: clampInt(config.ramMb, 1024, 16384, 6144),
    onlineMode: Boolean(config.onlineMode),
    geyserEnabled: Boolean(config.geyserEnabled),
    tailscaleNote: tailscaleNote.slice(0, 300),
  };
}

export function hasSharedServerChanged(
  prev: SharedServerSnapshot | null,
  next: SharedServerSnapshot,
): boolean {
  if (!prev) return true;
  return (
    prev.serverName !== next.serverName ||
    prev.mcVersion !== next.mcVersion ||
    prev.status !== next.status ||
    prev.provider !== next.provider ||
    prev.javaAddress !== next.javaAddress ||
    prev.bedrockHost !== next.bedrockHost ||
    prev.bedrockPort !== next.bedrockPort ||
    prev.bedrockAddress !== next.bedrockAddress ||
    prev.maxPlayers !== next.maxPlayers ||
    prev.ramMb !== next.ramMb ||
    prev.onlineMode !== next.onlineMode ||
    prev.geyserEnabled !== next.geyserEnabled ||
    prev.tailscaleNote !== next.tailscaleNote
  );
}
