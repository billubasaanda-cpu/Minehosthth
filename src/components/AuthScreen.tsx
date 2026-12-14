import React, { useState } from 'react';
import { Lock, ShieldCheck, AlertCircle, ArrowRight, Eye, EyeOff, Globe, FlaskConical } from 'lucide-react';
import { apiRequest, ApiError } from '../lib/api';
import { signInWithFirebaseGoogle, syncOwnerProfileToFirestore } from '../lib/firebase';
import type { User } from '../types';

interface AuthScreenProps {
  initialized: boolean;
  envManaged: boolean;
  onAuthenticated: (user: User, token: string, firebaseUid?: string) => void;
  onOpenPublicPortal?: () => void;
  onOpenDemoMode?: () => void;
}

export function AuthScreen({
  initialized,
  envManaged,
  onAuthenticated,
  onOpenPublicPortal,
  onOpenDemoMode,
}: AuthScreenProps) {
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      const data = await apiRequest<{ user: User; token: string }>('/auth/setup', {
        method: 'POST',
        body: { username, email, password },
      });
      onAuthenticated(data.user, data.token);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to complete owner setup.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const data = await apiRequest<{ user: User; token: string }>('/auth/login', {
        method: 'POST',
        body: { identifier, password },
      });
      onAuthenticated(data.user, data.token);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Sign-in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleFirebaseGoogleLogin = async () => {
    setError(null);
    setSubmitting(true);
    try {
      const { fbUser, idToken } = await signInWithFirebaseGoogle();
      const data = await apiRequest<{ user: User; token: string }>('/auth/firebase', {
        method: 'POST',
        body: { idToken },
      });
      await syncOwnerProfileToFirestore({
        uid: fbUser.uid,
        displayName: fbUser.displayName || data.user.username,
        email: fbUser.email || data.user.email,
        role: data.user.role,
        preferredMode: 'connected',
      }).catch(() => {
        // Non-fatal if Firestore rules reject secondary sync
      });
      onAuthenticated(data.user, data.token, fbUser.uid);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else if (err instanceof Error && err.message.includes('popup-closed-by-user')) {
        setError('Google sign-in popup was closed before completing.');
      } else {
        setError(err instanceof Error ? err.message : 'Firebase Google sign-in failed.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#090D16] text-slate-100 flex flex-col justify-center px-4 py-8 sm:px-6">
      <div className="w-full max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
        {/* Left Editorial Context */}
        <div className="lg:col-span-6 space-y-6">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-600 to-violet-600 flex items-center justify-center shrink-0">
              <svg viewBox="0 0 24 24" className="w-6 h-6 text-white" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M12 2L3 7v10l9 5 9-5V7l-9-5z" />
                <path d="M12 22V12" />
                <path d="M12 12L3 7" />
                <path d="M12 12l9-5" />
              </svg>
            </div>
            <span className="text-xl font-bold tracking-tight text-white">MineCloud</span>
          </div>

          <div className="space-y-3">
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-white leading-tight">
              {initialized
                ? 'Sign in to your Minecraft hosting control plane.'
                : 'Claim single-owner Super Admin access.'}
            </h1>
            <p className="text-sm sm:text-base text-slate-400 leading-relaxed max-w-lg">
              Manage PaperMC, Java &amp; Bedrock crossplay via GeyserMC and Floodgate, verified plugin installations,
              isolated workspace files, compressed backups, and dedicated server nodes from mobile or desktop.
            </p>
          </div>

          <div className="border-t border-slate-800/90 pt-5 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs text-slate-400">
            <div>
              <p className="font-semibold text-slate-200">Firebase Auth &amp; Server Security</p>
              <p className="mt-1 leading-relaxed">
                Verified Firebase Google Sign-In, Firestore rules, scrypt credentials, server-side provider secrets, and audit logs.
              </p>
            </div>
            <div>
              <p className="font-semibold text-slate-200">Provider-Independent Modes</p>
              <p className="mt-1 leading-relaxed">
                Connect Pterodactyl, exaroton, or any Linux node in Mode A, or test safely in isolated Mode B Demo Mode.
              </p>
            </div>
          </div>
        </div>

        {/* Right Form Card */}
        <div className="lg:col-span-6">
          <div className="bg-[#111827] border border-slate-800 rounded-2xl p-6 sm:p-8">
            <div className="flex items-center gap-2.5 text-sm font-medium text-blue-400 mb-2">
              {initialized ? <Lock className="w-4 h-4" /> : <ShieldCheck className="w-4 h-4" />}
              <span>{initialized ? 'Protected Owner & Operator Access' : 'First-Time Super Admin Setup'}</span>
            </div>

            <h2 className="text-xl font-semibold text-white">
              {initialized ? 'Sign in to MineCloud' : 'Create Super Admin Account'}
            </h2>
            <p className="text-xs text-slate-400 mt-1 mb-6">
              {initialized
                ? envManaged
                  ? 'Owner credentials are managed by server environment configuration.'
                  : 'Public owner registration is permanently disabled.'
                : 'This one-time setup creates the single Super Admin owner and immediately locks registration.'}
            </p>

            {error && (
              <div
                role="alert"
                className="mb-5 p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-200 text-sm flex items-start gap-2.5"
              >
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-red-400" />
                <span>{error}</span>
              </div>
            )}

            {/* Primary Firebase Google Authentication */}
            <div className="mb-5 space-y-3">
              <button
                type="button"
                disabled={submitting}
                onClick={handleFirebaseGoogleLogin}
                className="w-full min-h-[48px] px-4 rounded-xl bg-white hover:bg-slate-100 disabled:opacity-60 text-slate-900 font-semibold text-sm flex items-center justify-center gap-2.5 transition-colors cursor-pointer"
              >
                <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45c-.28 1.48-1.12 2.74-2.38 3.58v2.98h3.85c2.25-2.07 3.57-5.12 3.57-8.59z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.96-1.07 7.95-2.91l-3.85-2.98c-1.07.72-2.44 1.15-4.1 1.15-3.15 0-5.82-2.13-6.77-5H1.25v3.08C3.23 21.28 7.31 24 12 24z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.23 14.26A7.22 7.22 0 0 1 4.85 12c0-.78.14-1.54.38-2.26V6.66H1.25A11.98 11.98 0 0 0 0 12c0 1.94.46 3.77 1.25 5.34l3.98-3.08z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.74c1.76 0 3.35.61 4.59 1.8l3.44-3.44C17.95 1.19 15.23 0 12 0 7.31 0 3.23 2.72 1.25 6.66l3.98 3.08c.95-2.87 3.62-5 6.77-5z"
                  />
                </svg>
                <span>Continue with Google (Firebase Auth)</span>
              </button>
              <div className="flex items-center gap-3 text-[11px] text-slate-500 uppercase tracking-wider">
                <div className="h-px flex-1 bg-slate-800" />
                <span>or local owner credentials</span>
                <div className="h-px flex-1 bg-slate-800" />
              </div>
            </div>

            {!initialized ? (
              <form onSubmit={handleSetup} className="space-y-4">
                <div>
                  <label htmlFor="setup-username" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Owner Username
                  </label>
                  <input
                    id="setup-username"
                    type="text"
                    required
                    minLength={3}
                    maxLength={32}
                    autoComplete="username"
                    placeholder="e.g. minecloud_owner"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#090D16] border border-slate-700/80 text-slate-100 placeholder-slate-500 text-sm focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                  />
                </div>

                <div>
                  <label htmlFor="setup-email" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Owner Email
                  </label>
                  <input
                    id="setup-email"
                    type="email"
                    required
                    autoComplete="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#090D16] border border-slate-700/80 text-slate-100 placeholder-slate-500 text-sm focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                  />
                </div>

                <div>
                  <label htmlFor="setup-password" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Master Password (min 10 chars, letters + numbers)
                  </label>
                  <div className="relative">
                    <input
                      id="setup-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={10}
                      autoComplete="new-password"
                      placeholder="Create a strong password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full min-h-[44px] pl-3.5 pr-11 rounded-xl bg-[#090D16] border border-slate-700/80 text-slate-100 placeholder-slate-500 text-sm focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                    />
                    <button
                      type="button"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-1 top-1/2 -translate-y-1/2 w-10 h-10 flex items-center justify-center text-slate-400 hover:text-slate-200"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label htmlFor="setup-confirm" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Confirm Master Password
                  </label>
                  <input
                    id="setup-confirm"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={10}
                    autoComplete="new-password"
                    placeholder="Repeat password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#090D16] border border-slate-700/80 text-slate-100 placeholder-slate-500 text-sm focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[48px] mt-2 px-5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <span>{submitting ? 'Initializing Super Admin...' : 'Initialize Owner & Lock Setup'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            ) : (
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label htmlFor="login-identifier" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Username or Email
                  </label>
                  <input
                    id="login-identifier"
                    type="text"
                    required
                    autoComplete="username"
                    placeholder="owner@example.com"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#090D16] border border-slate-700/80 text-slate-100 placeholder-slate-500 text-sm focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                  />
                </div>

                <div>
                  <label htmlFor="login-password" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      placeholder="Enter your password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full min-h-[44px] pl-3.5 pr-11 rounded-xl bg-[#090D16] border border-slate-700/80 text-slate-100 placeholder-slate-500 text-sm focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                    />
                    <button
                      type="button"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-1 top-1/2 -translate-y-1/2 w-10 h-10 flex items-center justify-center text-slate-400 hover:text-slate-200"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[48px] mt-2 px-5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <span>{submitting ? 'Verifying Credentials...' : 'Sign In'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            )}

            {(onOpenPublicPortal || onOpenDemoMode) && (
              <div className="mt-5 pt-4 border-t border-slate-800/80 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {onOpenDemoMode && (
                  <button
                    type="button"
                    onClick={onOpenDemoMode}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-violet-500/40 bg-violet-600/10 hover:bg-violet-600/20 text-violet-200 font-medium text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <FlaskConical className="w-4 h-4 shrink-0" />
                    <span>Explore Demo Mode</span>
                  </button>
                )}
                {initialized && onOpenPublicPortal && (
                  <button
                    type="button"
                    onClick={onOpenPublicPortal}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-700/80 hover:bg-slate-800/70 text-slate-200 font-medium text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <Globe className="w-4 h-4 text-blue-400 shrink-0" />
                    <span>Public Player Portal</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
