import React, { useState } from 'react';
import {
  Copy,
  Check,
  ExternalLink,
  AlertTriangle,
  KeyRound,
  Network,
  Clock,
} from 'lucide-react';

interface SetupGuidePageProps {
  oauthConfigured: boolean;
  serverCallbackUrl: string;
}

const DEV_CALLBACK_URL =
  'https://ais-dev-bpdtvaqy2tki3gfki44urz-240188305560.asia-east1.run.app/auth/callback';
const SHARED_CALLBACK_URL =
  'https://ais-pre-bpdtvaqy2tki3gfki44urz-240188305560.asia-east1.run.app/auth/callback';

export function SetupGuidePage({
  oauthConfigured,
  serverCallbackUrl,
}: SetupGuidePageProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopy = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // clipboard unavailable
    }
  };

  const callbackList = Array.from(
    new Set([DEV_CALLBACK_URL, SHARED_CALLBACK_URL, serverCallbackUrl].filter(Boolean)),
  );

  return (
    <div className="space-y-8 max-w-4xl">
      <div className="space-y-1">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
          OAuth &amp; Networking Setup Guide
        </h1>
        <p className="text-sm text-slate-400">
          Everything needed to authorize GitHub OAuth securely and expose Java TCP 25565 / Bedrock UDP 19132 via a tunnel.
        </p>
      </div>

      {/* Step 1: GitHub OAuth App Setup */}
      <section className="bg-[#111622] border border-slate-800/90 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <KeyRound className="w-5 h-5 text-emerald-400 shrink-0" />
            <div>
              <h2 className="text-base font-semibold text-white">1. Connect GitHub OAuth (Free)</h2>
              <p className="text-xs text-slate-400">
                Status:{' '}
                <strong className={oauthConfigured ? 'text-emerald-400' : 'text-amber-400'}>
                  {oauthConfigured
                    ? 'GITHUB_CLIENT_ID & GITHUB_CLIENT_SECRET detected on backend'
                    : 'Waiting for GITHUB_CLIENT_ID & GITHUB_CLIENT_SECRET in Settings > Secrets'}
                </strong>
              </p>
            </div>
          </div>
          <a
            href="https://github.com/settings/developers"
            target="_blank"
            rel="noreferrer"
            className="min-h-[36px] px-3 rounded-lg border border-slate-700 hover:bg-slate-800 text-xs text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <span>GitHub Developer Settings</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>

        <ol className="space-y-3 text-sm text-slate-300 list-decimal list-inside leading-relaxed">
          <li>
            Open <strong className="text-white">GitHub Developer Settings &rarr; OAuth Apps &rarr; New OAuth App</strong>.
          </li>
          <li>
            Set the <strong className="text-white">Authorization callback URL</strong> to your app&apos;s exact callback URL below:
          </li>
        </ol>

        <div className="space-y-2">
          {callbackList.map((url, idx) => (
            <div
              key={url}
              className="p-3 rounded-lg bg-[#0B0F17] border border-slate-800 flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <p className="text-[11px] text-slate-500">
                  {url === DEV_CALLBACK_URL
                    ? 'Development App Callback URL'
                    : url === SHARED_CALLBACK_URL
                    ? 'Shared App Callback URL'
                    : 'Active Runtime Callback URL'}
                </p>
                <p className="font-mono text-xs text-emerald-300 break-all">{url}</p>
              </div>
              <button
                type="button"
                onClick={() => handleCopy(`cb-${idx}`, url)}
                className="min-h-[36px] px-3 rounded-lg border border-slate-800 hover:bg-slate-800 text-xs text-slate-200 inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                {copiedId === `cb-${idx}` ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedId === `cb-${idx}` ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          ))}
        </div>

        <div className="space-y-2 text-sm text-slate-300 leading-relaxed">
          <p>
            3. Copy the generated <strong className="text-white">Client ID</strong> and generate a{' '}
            <strong className="text-white">Client Secret</strong>, then add both secrets in AI Studio{' '}
            <strong className="text-white">Settings &rarr; Secrets</strong>:
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            {['GITHUB_CLIENT_ID', 'GITHUB_CLIENT_SECRET'].map((secretName) => (
              <div
                key={secretName}
                className="p-3 rounded-lg bg-[#0B0F17] border border-slate-800 flex items-center justify-between gap-2"
              >
                <code className="font-mono text-xs text-slate-100">{secretName}</code>
                <button
                  type="button"
                  onClick={() => handleCopy(secretName, secretName)}
                  className="min-h-[32px] px-2.5 rounded-md border border-slate-800 hover:bg-slate-800 text-xs text-slate-300 inline-flex items-center gap-1 cursor-pointer"
                >
                  {copiedId === secretName ? (
                    <Check className="w-3 h-3 text-emerald-400" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                  <span>{copiedId === secretName ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            ))}
          </div>
          <p className="text-xs text-slate-400 pt-1">
            Access tokens and client secrets stay strictly on the server inside HTTP-only session cookies and are never sent to browser JavaScript.
          </p>
        </div>
      </section>

      {/* Step 2: Public Networking via Pinggy Zero-Setup Tunnel */}
      <section className="bg-[#111622] border border-slate-800/90 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <Network className="w-5 h-5 text-blue-400 shrink-0" />
          <h2 className="text-base font-semibold text-white">
            2. Making Java (TCP 25565) &amp; Bedrock (UDP 19132) Joinable — Zero VPN &amp; Zero Card
          </h2>
        </div>

        <p className="text-sm text-slate-300 leading-relaxed">
          GitHub-hosted Ubuntu runners sit behind GitHub&apos;s firewall and do <strong className="text-white">not</strong>{' '}
          expose inbound public ports. MineHost defaults to <strong className="text-emerald-300">Pinggy Zero-Setup Tunnel</strong> so neither you nor your friends need Tailscale, playit.gg, a credit card, or any VPN app.
        </p>

        <ol className="space-y-2.5 text-sm text-slate-300 list-decimal list-inside leading-relaxed">
          <li>
            In <strong className="text-white">Server Config</strong>, keep Workflow Tunnel Mode set to{' '}
            <strong className="text-emerald-300">Pinggy — NO VPN, NO Card, NO Account, NO playit.gg</strong> and click{' '}
            <strong className="text-white">Commit Config to GitHub</strong>.
          </li>
          <li>
            Click <strong className="text-white">Start Server</strong> on the Dashboard — no GitHub Secrets or external accounts are required.
          </li>
          <li>
            Within ~30 seconds, Pinggy automatically opens public <strong className="text-white">Bedrock UDP 19132</strong>{' '}
            and <strong className="text-white">Java TCP 25565</strong> tunnels and displays the live{' '}
            <code className="font-mono text-emerald-300">*.pinggy-free.link</code> Address &amp; Port on the Dashboard and in your Friends APK.
          </li>
          <li>
            Free Pinggy tunnels automatically renew every 60 minutes without stopping PaperMC — MineHost auto-updates the new live Address &amp; Port in the app automatically.
          </li>
        </ol>
      </section>

      {/* Step 3: GitHub Actions 6-Hour Limit Notice */}
      <section className="bg-[#111622] border border-amber-500/30 rounded-xl p-6 space-y-3">
        <div className="flex items-center gap-2.5">
          <Clock className="w-5 h-5 text-amber-400 shrink-0" />
          <h2 className="text-base font-semibold text-amber-100">
            3. GitHub Actions Session Limits (Not Permanent 24/7 Hosting)
          </h2>
        </div>
        <div className="text-sm text-slate-300 space-y-2 leading-relaxed">
          <p>
            GitHub Actions enforces a strict <strong className="text-white">6-hour (360-minute)</strong> maximum execution time
            per job on <code className="font-mono text-slate-200">ubuntu-latest</code> runners. MineHost GitHub respects this limit
            by setting <code className="font-mono text-slate-200">timeout-minutes: 355</code> and gracefully issuing{' '}
            <code className="font-mono text-slate-200">save-all</code> + <code className="font-mono text-slate-200">stop</code>{' '}
            at your configured session duration (default 330m, max 345m) before uploading a world backup artifact.
          </p>
          <p className="text-xs text-amber-200/90 flex items-start gap-2 pt-1">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>
              Do not treat GitHub Actions as always-on 24/7 hosting, and review GitHub&apos;s Actions Terms of Service and monthly free runner minutes for your account (2,000 free minutes/month on private repos).
            </span>
          </p>
        </div>
      </section>
    </div>
  );
}
