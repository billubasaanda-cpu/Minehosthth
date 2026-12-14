import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Bell,
  Check,
  CheckCircle2,
  Copy,
  LogIn,
  LogOut,
  Play,
  RefreshCw,
  Send,
  Shield,
  ShieldAlert,
  Smartphone,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  UserX,
} from 'lucide-react';
import {
  validateFriendInviteInput,
  type FriendMemberRecord,
  type FriendRole,
  type ServerActionRequestRecord,
  type ServerRequestAction,
  type SharedServerSnapshot,
} from '../../lib/accessControl';
import { PWAInstallButton } from './PWAInstallButton';
import { AndroidApkBuilderCard } from './AndroidApkBuilderCard';
import type { GitHubRepoSummary } from '../../types/minehost';

interface FriendsAccessPageProps {
  firebaseUser: User | null;
  authLoading: boolean;
  signingIn: boolean;
  isMainAdmin: boolean;
  myMembership: FriendMemberRecord | null;
  friends: FriendMemberRecord[];
  sharedServer: SharedServerSnapshot | null;
  serverRequests: ServerActionRequestRecord[];
  syncingShared: boolean;
  githubConnected: boolean;
  selectedRepo: GitHubRepoSummary | null;
  serverName: string;
  canQuickStartServer: boolean;
  onConnectGitHub: () => void;
  onNotify?: (notice: { type: 'success' | 'error' | 'info'; message: string }) => void;
  onSignInGoogle: () => Promise<void>;
  onSignOutGoogle: () => Promise<void>;
  onAddFriend: (params: {
    id: string;
    email: string;
    displayName: string;
    role: FriendRole;
    note: string;
  }) => Promise<void>;
  onChangeFriendRole: (memberId: string, role: FriendRole) => Promise<void>;
  onToggleFriendStatus: (memberId: string, nextStatus: 'active' | 'revoked') => Promise<void>;
  onRemoveFriend: (memberId: string) => Promise<void>;
  onSyncSharedNow: () => Promise<void>;
  onSendServerRequest: (action: ServerRequestAction, message: string) => Promise<void>;
  onResolveServerRequest: (requestId: string, status: 'completed' | 'dismissed') => Promise<void>;
  onQuickStartServer: () => void;
}

const ROLE_LABELS: Record<FriendRole, string> = {
  PLAYER: 'Player (View & Copy IP)',
  OPERATOR: 'Operator (Co-Manager)',
  ADMIN: 'Co-Admin (Trusted)',
};

export function FriendsAccessPage({
  firebaseUser,
  authLoading,
  signingIn,
  isMainAdmin,
  myMembership,
  friends,
  sharedServer,
  serverRequests,
  syncingShared,
  githubConnected,
  selectedRepo,
  serverName,
  canQuickStartServer,
  onConnectGitHub,
  onNotify,
  onSignInGoogle,
  onSignOutGoogle,
  onAddFriend,
  onChangeFriendRole,
  onToggleFriendStatus,
  onRemoveFriend,
  onSyncSharedNow,
  onSendServerRequest,
  onResolveServerRequest,
  onQuickStartServer,
}: FriendsAccessPageProps) {
  const [friendName, setFriendName] = useState('');
  const [friendEmail, setFriendEmail] = useState('');
  const [friendRole, setFriendRole] = useState<FriendRole>('PLAYER');
  const [friendNote, setFriendNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submittingFriend, setSubmittingFriend] = useState(false);
  const [busyMemberId, setBusyMemberId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [pingNote, setPingNote] = useState('');
  const [sendingPing, setSendingPing] = useState(false);

  const isApprovedFriend = !isMainAdmin && myMembership?.status === 'active';
  const isRevokedFriend = !isMainAdmin && myMembership?.status === 'revoked';

  const copyText = async (key: string, value: string) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      // Clipboard restricted
    }
  };

  const handleInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const check = validateFriendInviteInput({
      email: friendEmail,
      displayName: friendName,
      role: friendRole,
      note: friendNote,
      currentAdminEmail: firebaseUser?.email,
    });

    if (!check.valid || !check.normalized) {
      setFormError(check.error || 'Please check friend details.');
      return;
    }

    setSubmittingFriend(true);
    try {
      await onAddFriend(check.normalized);
      setFriendName('');
      setFriendEmail('');
      setFriendNote('');
      setFriendRole('PLAYER');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to add friend access.');
    } finally {
      setSubmittingFriend(false);
    }
  };

  const handleRoleUpdate = async (memberId: string, role: FriendRole) => {
    setBusyMemberId(memberId);
    try {
      await onChangeFriendRole(memberId, role);
    } finally {
      setBusyMemberId(null);
    }
  };

  const handleStatusToggle = async (member: FriendMemberRecord) => {
    setBusyMemberId(member.id);
    try {
      await onToggleFriendStatus(member.id, member.status === 'active' ? 'revoked' : 'active');
    } finally {
      setBusyMemberId(null);
    }
  };

  const handleDelete = async (memberId: string) => {
    setBusyMemberId(memberId);
    try {
      await onRemoveFriend(memberId);
    } finally {
      setBusyMemberId(null);
    }
  };

  const handlePingAdmin = async (action: ServerRequestAction) => {
    setSendingPing(true);
    try {
      await onSendServerRequest(
        action,
        pingNote.trim() || (action === 'start' ? 'Please start the Minecraft server!' : 'Please restart the server!'),
      );
      setPingNote('');
    } finally {
      setSendingPing(false);
    }
  };

  const pendingRequests = serverRequests.filter((r) => r.status === 'pending');

  return (
    <div className="space-y-6">
      {/* Page Intro + Installable App Banner */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Account & Role Card */}
        <div className="lg:col-span-7 rounded-2xl bg-[#111827] border border-slate-800 p-5 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-400">
                <Users className="w-4 h-4" />
                <span>App Access &amp; Friends Control</span>
              </div>
              <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                {isMainAdmin
                  ? 'Main Admin Access Center'
                  : isApprovedFriend
                  ? 'Friend Server Portal'
                  : 'Sign In for Server Access'}
              </h1>
              <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                {isMainAdmin
                  ? 'You are the Main Admin. Add friends by Gmail, control who sees live Bedrock/Java IP, and revoke access anytime.'
                  : 'Sign in with Google. Only accounts approved by the Main Admin can view the live Minecraft IP and request server start.'}
              </p>
            </div>
          </div>

          {authLoading ? (
            <div className="p-3.5 rounded-xl bg-[#0B0F17] border border-slate-800 text-xs text-slate-400">
              Checking account session...
            </div>
          ) : !firebaseUser ? (
            <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => void onSignInGoogle()}
                disabled={signingIn}
                className="min-h-[44px] px-5 rounded-xl bg-white hover:bg-slate-100 disabled:opacity-60 text-slate-950 text-sm font-semibold inline-flex items-center justify-center gap-2.5 cursor-pointer transition-colors"
              >
                <LogIn className="w-4 h-4" />
                <span>{signingIn ? 'Signing in...' : 'Sign in with Google'}</span>
              </button>
              <span className="text-xs text-slate-400">
                Main Admin &amp; friends both sign in with their Gmail here.
              </span>
            </div>
          ) : (
            <div className="p-3.5 rounded-xl bg-[#0B0F17] border border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                {firebaseUser.photoURL ? (
                  <img
                    src={firebaseUser.photoURL}
                    alt={`${firebaseUser.displayName || 'User'} avatar`}
                    referrerPolicy="no-referrer"
                    className="w-10 h-10 rounded-full border border-slate-700 object-cover shrink-0"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-full bg-emerald-500/20 border border-emerald-500/30 text-emerald-300 font-bold flex items-center justify-center shrink-0">
                    {(firebaseUser.displayName || firebaseUser.email || 'U').slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-sm font-semibold text-white truncate">
                      {firebaseUser.displayName || 'Google User'}
                    </p>
                    {isMainAdmin ? (
                      <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[11px] font-semibold">
                        Main Admin
                      </span>
                    ) : isApprovedFriend ? (
                      <span className="px-2 py-0.5 rounded-md bg-blue-500/15 border border-blue-500/30 text-blue-300 text-[11px] font-semibold">
                        {myMembership.role}
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[11px] font-semibold">
                        {isRevokedFriend ? 'Access Paused' : 'Pending Approval'}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-400 truncate font-mono">{firebaseUser.email}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void onSignOutGoogle()}
                className="min-h-[38px] px-3.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          )}
        </div>

        {/* Mobile App Download & Share Card */}
        <div className="lg:col-span-5 rounded-2xl bg-[#111827] border border-slate-800 p-5 flex flex-col justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-blue-400">
              <Smartphone className="w-4 h-4" />
              <span>Mobile App (Android &amp; iOS)</span>
            </div>
            <h2 className="text-base font-bold text-white">Install &amp; Share with Friends</h2>
            <p className="text-xs text-slate-400 leading-relaxed">
              Install MineHost on your phone home screen like a native app, then share this link on WhatsApp so friends can install it too.
            </p>
          </div>

          <div className="space-y-2.5">
            <PWAInstallButton variant="full" />
            <button
              type="button"
              onClick={() => void copyText('app-link', window.location.origin)}
              className="w-full min-h-[42px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              {copiedKey === 'app-link' ? (
                <>
                  <Check className="w-4 h-4 text-emerald-400" />
                  <span>App Link Copied — Share on WhatsApp!</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4 text-slate-400" />
                  <span>Copy App Invite Link</span>
                </>
              )}
            </button>
          </div>
        </div>
      </section>

      {/* REAL ANDROID APK BUILDER CARD */}
      <AndroidApkBuilderCard
        githubConnected={githubConnected}
        selectedRepo={selectedRepo}
        defaultAppName={serverName}
        onConnectGitHub={onConnectGitHub}
        onNotify={onNotify}
      />

      {/* MAIN ADMIN SECTION */}
      {firebaseUser && isMainAdmin && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Add Friend Form */}
            <section className="lg:col-span-5 rounded-2xl bg-[#111827] border border-slate-800 p-5 space-y-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
                  <UserPlus className="w-4 h-4 text-emerald-400" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-white">Add Friend Access</h2>
                  <p className="text-xs text-slate-400">Friend logs in with this Gmail in the app</p>
                </div>
              </div>

              <form onSubmit={(e) => void handleInviteSubmit(e)} className="space-y-3.5" noValidate>
                <div>
                  <label htmlFor="friend-name-input" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Friend Name
                  </label>
                  <input
                    id="friend-name-input"
                    type="text"
                    value={friendName}
                    onChange={(e) => setFriendName(e.target.value)}
                    placeholder="e.g. Rahul"
                    maxLength={64}
                    className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#0B0F17] border border-slate-700 focus:border-emerald-500 focus:outline-none text-sm text-white placeholder:text-slate-500"
                  />
                </div>

                <div>
                  <label htmlFor="friend-email-input" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Friend Gmail / Email
                  </label>
                  <input
                    id="friend-email-input"
                    type="email"
                    value={friendEmail}
                    onChange={(e) => setFriendEmail(e.target.value)}
                    placeholder="friend@gmail.com"
                    maxLength={160}
                    className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#0B0F17] border border-slate-700 focus:border-emerald-500 focus:outline-none text-sm text-white placeholder:text-slate-500"
                  />
                </div>

                <div>
                  <label htmlFor="friend-role-select" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Access Role
                  </label>
                  <select
                    id="friend-role-select"
                    value={friendRole}
                    onChange={(e) => setFriendRole(e.target.value as FriendRole)}
                    className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#0B0F17] border border-slate-700 focus:border-emerald-500 focus:outline-none text-sm text-white"
                  >
                    <option value="PLAYER">{ROLE_LABELS.PLAYER}</option>
                    <option value="OPERATOR">{ROLE_LABELS.OPERATOR}</option>
                    <option value="ADMIN">{ROLE_LABELS.ADMIN}</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="friend-note-input" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Optional Note (Gamertag / Tailscale)
                  </label>
                  <input
                    id="friend-note-input"
                    type="text"
                    value={friendNote}
                    onChange={(e) => setFriendNote(e.target.value)}
                    placeholder="e.g. Android Bedrock · Tailscale added"
                    maxLength={160}
                    className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#0B0F17] border border-slate-700 focus:border-emerald-500 focus:outline-none text-sm text-white placeholder:text-slate-500"
                  />
                </div>

                {formError && (
                  <p role="alert" className="text-xs text-red-300 bg-red-500/10 border border-red-500/30 rounded-xl px-3 py-2">
                    {formError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submittingFriend}
                  className="w-full min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>{submittingFriend ? 'Saving...' : 'Grant Friend Access'}</span>
                </button>
              </form>
            </section>

            {/* Friends List */}
            <section className="lg:col-span-7 rounded-2xl bg-[#111827] border border-slate-800 p-5 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-white">Approved Friends ({friends.length})</h2>
                  <p className="text-xs text-slate-400">
                    Revoking or removing a friend immediately blocks them from seeing your live IP.
                  </p>
                </div>
              </div>

              {friends.length === 0 ? (
                <div className="rounded-xl bg-[#0B0F17] border border-dashed border-slate-800 p-8 text-center space-y-2">
                  <Users className="w-8 h-8 text-slate-600 mx-auto" />
                  <p className="text-sm font-medium text-slate-300">No friends added yet</p>
                  <p className="text-xs text-slate-500 max-w-sm mx-auto">
                    Add your friend’s Gmail on the left, then share the app link so they can install MineHost and see your live Bedrock IP &amp; Port.
                  </p>
                </div>
              ) : (
                <ul className="space-y-3">
                  {friends.map((member) => {
                    const busy = busyMemberId === member.id;
                    return (
                      <li
                        key={member.id}
                        className="rounded-xl bg-[#0B0F17] border border-slate-800 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-semibold text-white">{member.displayName}</span>
                            <span
                              className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border ${
                                member.status === 'active'
                                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                                  : 'bg-red-500/10 border-red-500/30 text-red-300'
                              }`}
                            >
                              {member.status === 'active' ? 'Active' : 'Revoked'}
                            </span>
                          </div>
                          <p className="text-xs font-mono text-slate-400 truncate">{member.email}</p>
                          {member.note && <p className="text-xs text-slate-500">{member.note}</p>}
                        </div>

                        <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap shrink-0">
                          <select
                            aria-label={`Change role for ${member.displayName}`}
                            value={member.role}
                            disabled={busy}
                            onChange={(e) => void handleRoleUpdate(member.id, e.target.value as FriendRole)}
                            className="min-h-[38px] px-2.5 rounded-lg bg-[#111827] border border-slate-700 text-xs text-slate-200"
                          >
                            <option value="PLAYER">Player</option>
                            <option value="OPERATOR">Operator</option>
                            <option value="ADMIN">Co-Admin</option>
                          </select>

                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleStatusToggle(member)}
                            aria-label={
                              member.status === 'active'
                                ? `Pause access for ${member.displayName}`
                                : `Restore access for ${member.displayName}`
                            }
                            className="min-h-[38px] px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            {member.status === 'active' ? (
                              <>
                                <UserX className="w-3.5 h-3.5 text-amber-400" />
                                <span>Pause</span>
                              </>
                            ) : (
                              <>
                                <UserCheck className="w-3.5 h-3.5 text-emerald-400" />
                                <span>Allow</span>
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleDelete(member.id)}
                            aria-label={`Remove ${member.displayName}`}
                            className="min-h-[38px] min-w-[38px] rounded-lg bg-red-500/10 hover:bg-red-500/20 border border-red-500/20 text-red-300 flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>

          {/* Live Sync Preview + Friend Pings */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-6 rounded-2xl bg-[#111827] border border-slate-800 p-5 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-white">What Friends See Live</h2>
                  <p className="text-xs text-slate-400">
                    Auto-synced from your Dashboard — zero GitHub tokens or secrets are ever shared.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void onSyncSharedNow()}
                  disabled={syncingShared}
                  className="min-h-[38px] px-3.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncingShared ? 'animate-spin' : ''}`} />
                  <span>{syncingShared ? 'Syncing...' : 'Sync Now'}</span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-[#0B0F17] border border-slate-800">
                  <p className="text-slate-500 mb-1">Live Status</p>
                  <p
                    className={`font-bold uppercase ${
                      sharedServer?.status === 'online'
                        ? 'text-emerald-400'
                        : sharedServer?.status === 'starting'
                        ? 'text-amber-400'
                        : 'text-slate-400'
                    }`}
                  >
                    {sharedServer?.status ?? 'Not synced yet'}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-[#0B0F17] border border-slate-800">
                  <p className="text-slate-500 mb-1">Bedrock IP &amp; Port</p>
                  <p className="font-mono font-semibold text-slate-200 truncate">
                    {sharedServer?.bedrockHost
                      ? `${sharedServer.bedrockHost}:${sharedServer.bedrockPort}`
                      : 'Starts when server is online'}
                  </p>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-blue-500/10 border border-blue-500/20 text-xs text-blue-200 leading-relaxed">
                <strong>Tailscale Note for Friends:</strong> When using Tailscale networking, invite your friends into your Tailscale network (or click <strong>Share</strong> on the <code className="font-mono text-blue-100">minehost-mc</code> machine in Tailscale Admin Console) so their mobile Minecraft can reach the <code className="font-mono text-blue-100">100.x.y.z</code> IP.
              </div>
            </section>

            <section className="lg:col-span-6 rounded-2xl bg-[#111827] border border-slate-800 p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Bell className="w-4 h-4 text-amber-400" />
                  <h2 className="text-base font-bold text-white">
                    Friend Start Pings ({pendingRequests.length})
                  </h2>
                </div>
              </div>

              {serverRequests.length === 0 ? (
                <div className="p-6 rounded-xl bg-[#0B0F17] border border-slate-800 text-center text-xs text-slate-500">
                  When a friend taps “Ask Main Admin to Start Server” in their app, it appears here live.
                </div>
              ) : (
                <ul className="space-y-2.5 max-h-[260px] overflow-y-auto pr-1">
                  {serverRequests.slice(0, 8).map((req) => (
                    <li
                      key={req.id}
                      className="p-3 rounded-xl bg-[#0B0F17] border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-semibold text-white">{req.requesterName}</span>
                          <span className="text-[11px] uppercase font-mono text-emerald-400">
                            {req.action}
                          </span>
                          <span
                            className={`text-[11px] px-1.5 py-0.5 rounded ${
                              req.status === 'pending'
                                ? 'bg-amber-500/15 text-amber-300'
                                : req.status === 'completed'
                                ? 'bg-emerald-500/15 text-emerald-300'
                                : 'bg-slate-800 text-slate-400'
                            }`}
                          >
                            {req.status}
                          </span>
                        </div>
                        {req.message && <p className="text-xs text-slate-400 mt-0.5">{req.message}</p>}
                      </div>

                      {req.status === 'pending' && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          {githubConnected && canQuickStartServer && req.action === 'start' && (
                            <button
                              type="button"
                              onClick={() => {
                                onQuickStartServer();
                                void onResolveServerRequest(req.id, 'completed');
                              }}
                              className="min-h-[34px] px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Play className="w-3 h-3" />
                              <span>Start</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void onResolveServerRequest(req.id, 'completed')}
                            className="min-h-[34px] px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium cursor-pointer"
                          >
                            Done
                          </button>
                          <button
                            type="button"
                            onClick={() => void onResolveServerRequest(req.id, 'dismissed')}
                            className="min-h-[34px] px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-400 text-xs cursor-pointer"
                          >
                            Dismiss
                          </button>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      )}

      {/* APPROVED INVITED FRIEND VIEW */}
      {firebaseUser && isApprovedFriend && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-7 rounded-2xl bg-[#111827] border border-slate-800 p-5 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs text-slate-400">Live Minecraft Server</p>
                <h2 className="text-xl font-bold text-white mt-0.5">
                  {sharedServer?.serverName || 'MineHost Survival SMP'}
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  MC {sharedServer?.mcVersion || '1.21.4'} ·{' '}
                  {sharedServer?.geyserEnabled !== false ? 'Java + Bedrock Crossplay' : 'Java Edition'}
                </p>
              </div>
              <span
                className={`px-3 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wide border ${
                  sharedServer?.status === 'online'
                    ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                    : sharedServer?.status === 'starting'
                    ? 'bg-amber-500/15 border-amber-500/30 text-amber-300'
                    : 'bg-slate-800 border-slate-700 text-slate-400'
                }`}
              >
                {sharedServer?.status === 'online'
                  ? 'Online'
                  : sharedServer?.status === 'starting'
                  ? 'Starting...'
                  : 'Offline'}
              </span>
            </div>

            {sharedServer?.bedrockHost ? (
              <div className="space-y-3">
                <div className="p-4 rounded-xl bg-[#0B0F17] border border-emerald-500/30 space-y-3">
                  <p className="text-xs font-semibold text-emerald-400 uppercase tracking-wider">
                    Minecraft Bedrock (Mobile)
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div className="sm:col-span-2 p-3 rounded-lg bg-[#111827] border border-slate-800 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[11px] text-slate-500">Server Address (IP)</p>
                        <p className="font-mono text-sm font-bold text-white truncate">
                          {sharedServer.bedrockHost}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void copyText('bedrock-ip', sharedServer.bedrockHost)}
                        className="min-h-[38px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                      >
                        {copiedKey === 'bedrock-ip' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedKey === 'bedrock-ip' ? 'Copied' : 'Copy IP'}</span>
                      </button>
                    </div>

                    <div className="p-3 rounded-lg bg-[#111827] border border-slate-800 flex items-center justify-between gap-2">
                      <div>
                        <p className="text-[11px] text-slate-500">Port</p>
                        <p className="font-mono text-sm font-bold text-white">
                          {sharedServer.bedrockPort}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void copyText('bedrock-port', String(sharedServer.bedrockPort))}
                        className="min-h-[38px] px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                      >
                        {copiedKey === 'bedrock-port' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedKey === 'bedrock-port' ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                  </div>
                </div>

                {sharedServer.javaAddress && (
                  <div className="p-3.5 rounded-xl bg-[#0B0F17] border border-slate-800 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] text-slate-500">Minecraft Java Address</p>
                      <p className="font-mono text-xs sm:text-sm text-slate-200 truncate">
                        {sharedServer.javaAddress}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void copyText('java-ip', sharedServer.javaAddress)}
                      className="min-h-[36px] px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-white inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                    >
                      {copiedKey === 'java-ip' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedKey === 'java-ip' ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="p-5 rounded-xl bg-[#0B0F17] border border-slate-800 text-xs sm:text-sm text-slate-400">
                Server is currently offline or starting. As soon as the Main Admin starts it, the live IP and Port will appear here automatically.
              </div>
            )}

            {sharedServer?.tailscaleNote && (
              <div className="p-3.5 rounded-xl bg-blue-500/10 border border-blue-500/20 text-xs text-blue-200 leading-relaxed">
                <strong>How to join:</strong> {sharedServer.tailscaleNote}
              </div>
            )}
          </section>

          <section className="lg:col-span-5 rounded-2xl bg-[#111827] border border-slate-800 p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Send className="w-4 h-4 text-emerald-400" />
              <h2 className="text-base font-bold text-white">Ping Main Admin</h2>
            </div>
            <p className="text-xs text-slate-400">
              Server offline? Send a live request to the Main Admin to start or restart the server.
            </p>

            <div>
              <label htmlFor="friend-ping-message" className="block text-xs font-medium text-slate-300 mb-1.5">
                Short Message (optional)
              </label>
              <input
                id="friend-ping-message"
                type="text"
                value={pingNote}
                onChange={(e) => setPingNote(e.target.value)}
                placeholder="e.g. Bhai server on kar de, sab ready hain"
                maxLength={160}
                className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#0B0F17] border border-slate-700 focus:border-emerald-500 focus:outline-none text-sm text-white placeholder:text-slate-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={sendingPing}
                onClick={() => void handlePingAdmin('start')}
                className="min-h-[42px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Play className="w-4 h-4" />
                <span>Request Start</span>
              </button>
              <button
                type="button"
                disabled={sendingPing}
                onClick={() => void handlePingAdmin('restart')}
                className="min-h-[42px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Request Restart</span>
              </button>
            </div>

            {serverRequests.length > 0 && (
              <div className="pt-2 border-t border-slate-800 space-y-2">
                <p className="text-xs font-medium text-slate-400">Your Recent Requests</p>
                <ul className="space-y-2">
                  {serverRequests.slice(0, 4).map((req) => (
                    <li
                      key={req.id}
                      className="p-2.5 rounded-lg bg-[#0B0F17] border border-slate-800 flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="text-slate-300 truncate">{req.message || req.action}</span>
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-semibold shrink-0 ${
                          req.status === 'completed'
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : req.status === 'pending'
                            ? 'bg-amber-500/15 text-amber-300'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {req.status}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        </div>
      )}

      {/* SIGNED-IN BUT NOT YET APPROVED / REVOKED VIEW */}
      {firebaseUser && !isMainAdmin && !isApprovedFriend && (
        <section className="rounded-2xl bg-[#111827] border border-amber-500/30 p-6 max-w-xl space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0">
              <ShieldAlert className="w-5 h-5 text-amber-400" />
            </div>
            <div className="space-y-1">
              <h2 className="text-base font-bold text-white">
                {isRevokedFriend ? 'Access Temporarily Paused' : 'Waiting for Main Admin Approval'}
              </h2>
              <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                {isRevokedFriend
                  ? 'The Main Admin has paused your access to this Minecraft server.'
                  : 'Send your Gmail below to the Main Admin so they can add you under Friends & Access. Once added, your live IP & Port unlock immediately.'}
              </p>
            </div>
          </div>

          {firebaseUser.email && (
            <div className="p-3 rounded-xl bg-[#0B0F17] border border-slate-800 flex items-center justify-between gap-2">
              <span className="font-mono text-xs sm:text-sm text-slate-200 truncate">{firebaseUser.email}</span>
              <button
                type="button"
                onClick={() => void copyText('my-email', firebaseUser.email || '')}
                className="min-h-[36px] px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                {copiedKey === 'my-email' ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy My Email</span>
                  </>
                )}
              </button>
            </div>
          )}
        </section>
      )}

      {/* SIGNED-OUT OVERVIEW */}
      {!firebaseUser && !authLoading && (
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="rounded-2xl bg-[#111827] border border-slate-800 p-4 space-y-2">
            <Shield className="w-5 h-5 text-emerald-400" />
            <h3 className="text-sm font-bold text-white">Main Admin Control</h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              Only the Main Admin manages GitHub server hosting, adds friends by Gmail, and pauses or removes access anytime.
            </p>
          </div>
          <div className="rounded-2xl bg-[#111827] border border-slate-800 p-4 space-y-2">
            <Smartphone className="w-5 h-5 text-blue-400" />
            <h3 className="text-sm font-bold text-white">Phone App Experience</h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              Install MineHost on Android or iPhone home screen so friends open it in one tap without hunting for links.
            </p>
          </div>
          <div className="rounded-2xl bg-[#111827] border border-slate-800 p-4 space-y-2">
            <Users className="w-5 h-5 text-amber-400" />
            <h3 className="text-sm font-bold text-white">Live IP Sync, Zero Leaks</h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              Approved friends automatically see live Bedrock IP &amp; Port when online — your GitHub tokens and keys stay private.
            </p>
          </div>
        </section>
      )}
    </div>
  );
}
