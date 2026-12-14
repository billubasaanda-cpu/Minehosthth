import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, Download, Share2, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'full';
}

export function PWAInstallButton({ variant = 'header' }: PWAInstallButtonProps) {
  const { canNativeInstall, isInstalled, isIOS, promptInstall } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  useEffect(() => {
    if (!showGuide) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setShowGuide(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showGuide]);

  if (isInstalled && variant === 'header') {
    return null;
  }

  const handleInstallClick = async () => {
    if (canNativeInstall) {
      const outcome = await promptInstall();
      if (outcome === 'accepted') return;
    }
    setShowGuide(true);
  };

  const handleCopyAppUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // Clipboard blocked in restricted contexts
    }
  };

  const modalContent =
    showGuide && typeof document !== 'undefined'
      ? createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="pwa-install-guide-title"
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowGuide(false);
            }}
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <div className="w-full max-w-md rounded-2xl bg-[#111827] border border-slate-700 shadow-2xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
                    <Smartphone className="w-5 h-5 text-emerald-400" />
                  </div>
                  <div>
                    <h2 id="pwa-install-guide-title" className="text-base font-bold text-white">
                      Install MineHost App
                    </h2>
                    <p className="text-xs text-slate-400">Home screen app for you &amp; your friends</p>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Close install guide"
                  onClick={() => setShowGuide(false)}
                  className="min-h-[36px] min-w-[36px] rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-4 text-sm text-slate-300">
                {isIOS ? (
                  <ol className="space-y-2.5 list-decimal list-inside text-xs sm:text-sm leading-relaxed">
                    <li>
                      Open this app link in <strong>Safari</strong> on iPhone/iPad.
                    </li>
                    <li>
                      Tap the{' '}
                      <strong className="inline-flex items-center gap-1">
                        <Share2 className="w-3.5 h-3.5 inline" /> Share
                      </strong>{' '}
                      button at the bottom bar.
                    </li>
                    <li>
                      Scroll down and tap <strong>Add to Home Screen</strong>, then tap <strong>Add</strong>.
                    </li>
                  </ol>
                ) : (
                  <ol className="space-y-2.5 list-decimal list-inside text-xs sm:text-sm leading-relaxed">
                    <li>
                      Open this link directly in <strong>Google Chrome</strong> (not inside an in-app browser).
                    </li>
                    <li>
                      Tap the <strong>⋮ (3 dots)</strong> menu at the top right of Chrome.
                    </li>
                    <li>
                      Tap <strong>Install app</strong> or <strong>Add to Home screen</strong> — MineHost will appear as a native phone app icon.
                    </li>
                  </ol>
                )}

                <div className="p-3 rounded-xl bg-[#0B0F17] border border-slate-800 flex items-center justify-between gap-2">
                  <span className="font-mono text-xs text-slate-300 truncate">{window.location.origin}</span>
                  <button
                    type="button"
                    onClick={() => void handleCopyAppUrl()}
                    className="min-h-[34px] px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    {copiedUrl ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedUrl ? 'Copied' : 'Copy Link'}</span>
                  </button>
                </div>
              </div>

              <div className="px-5 py-3.5 bg-[#0B0F17] border-t border-slate-800 flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  className="min-h-[40px] px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-semibold cursor-pointer"
                >
                  Got it
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      {isInstalled ? (
        <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-medium">
          <Check className="w-4 h-4 shrink-0" />
          <span>Installed as Mobile App</span>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => void handleInstallClick()}
          className={
            variant === 'full'
              ? 'w-full min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer'
              : 'min-h-[40px] px-3 sm:px-3.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs sm:text-sm font-medium inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer'
          }
        >
          <Download className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{variant === 'full' ? 'Install MineHost App on Phone' : 'Install App'}</span>
        </button>
      )}
      {modalContent}
    </>
  );
}
