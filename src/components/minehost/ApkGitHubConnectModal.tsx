import React, { useState } from 'react';
import { ExternalLink, Github, KeyRound, Loader2, ShieldCheck, X } from 'lucide-react';
import {
  GITHUB_TOKEN_CREATE_URL,
  connectDirectGitHubToken,
} from '../../lib/directGitHubClient';
import type { GitHubUserProfile } from '../../types/minehost';

interface ApkGitHubConnectModalProps {
  open: boolean;
  onClose: () => void;
  onConnected: (user: GitHubUserProfile) => void;
}

export function ApkGitHubConnectModal({ open, onClose, onConnected }: ApkGitHubConnectModalProps) {
  const [token, setToken] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const profile = await connectDirectGitHubToken(token);
      setToken('');
      onConnected(profile);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to verify GitHub token.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Connect GitHub Account"
    >
      <div className="w-full max-w-md rounded-2xl bg-[#111827] border border-slate-700/80 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
              <Github className="w-5 h-5 text-emerald-400" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">Connect GitHub in App</h2>
              <p className="text-xs text-slate-400">Direct GitHub Actions sync — works offline &amp; standalone</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-5 space-y-4">
          <div className="p-3.5 rounded-xl bg-[#0B0F17] border border-slate-800 space-y-2.5">
            <p className="text-xs text-slate-300 leading-relaxed">
              <span className="font-semibold text-white">Step 1:</span> Tap below to create a GitHub token with{' '}
              <code className="font-mono text-emerald-300">repo</code> and{' '}
              <code className="font-mono text-emerald-300">workflow</code> access already checked, then copy it.
            </p>
            <a
              href={GITHUB_TOKEN_CREATE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full min-h-[42px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <ExternalLink className="w-4 h-4 text-emerald-400" />
              <span>1-Tap Create GitHub Token</span>
            </a>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="apk-gh-token" className="block text-xs font-medium text-slate-300">
              Step 2: Paste your GitHub Token
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="apk-gh-token"
                type="password"
                autoComplete="off"
                spellCheck={false}
                placeholder="ghp_xxxxxxxxxxxxxxxxxxxx"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                required
                className="w-full min-h-[44px] pl-10 pr-3.5 rounded-xl bg-[#0B0F17] border border-slate-700 focus:border-emerald-500 focus:outline-none font-mono text-xs sm:text-sm text-white"
              />
            </div>
          </div>

          {error && (
            <p role="alert" className="text-xs text-red-300 bg-red-500/10 border border-red-500/30 rounded-xl px-3 py-2">
              {error}
            </p>
          )}

          <div className="flex items-start gap-2 text-[11px] text-slate-400 leading-relaxed">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <span>
              Stored only inside this Android app on your phone and sent directly to <code className="font-mono text-slate-300">api.github.com</code>. Starting or stopping your server here syncs live with GitHub Actions &amp; the web dashboard.
            </span>
          </div>

          <button
            type="submit"
            disabled={submitting || !token.trim()}
            className="w-full min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Connecting to GitHub...</span>
              </>
            ) : (
              <>
                <Github className="w-4 h-4" />
                <span>Connect GitHub Account</span>
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
