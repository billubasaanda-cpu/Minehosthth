import React from 'react';
import { LayoutGrid, Server, Puzzle, Shield, LogOut, Plus, FlaskConical, Radio } from 'lucide-react';
import type { AppSection, OperatingMode, User } from '../types';

interface AppShellProps {
  user: User;
  activeSection: AppSection;
  selectedServerName: string | null;
  operatingMode: OperatingMode;
  onChangeOperatingMode: (mode: OperatingMode) => void;
  onNavigate: (section: AppSection) => void;
  onOpenCreateServer: () => void;
  onOpenPublicPortal: () => void;
  onLogout: () => void;
  children: React.ReactNode;
}

const NAV_ITEMS: Array<{ id: AppSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'Overview', icon: LayoutGrid },
  { id: 'servers', label: 'Servers', icon: Server },
  { id: 'plugins', label: 'Plugins', icon: Puzzle },
  { id: 'admin', label: 'Super Admin', icon: Shield },
];

export function AppShell({
  user,
  activeSection,
  selectedServerName,
  operatingMode,
  onChangeOperatingMode,
  onNavigate,
  onOpenCreateServer,
  onOpenPublicPortal,
  onLogout,
  children,
}: AppShellProps) {
  const canCreateServer = user.role === 'SUPER_ADMIN' || user.role === 'ADMIN';

  return (
    <div className="min-h-screen bg-[#090D16] text-slate-100 flex flex-col lg:flex-row">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-[#0D1320] border-r border-slate-800/90 z-30">
        <div className="h-16 px-6 flex items-center gap-3 border-b border-slate-800/80">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-600 to-violet-600 flex items-center justify-center shrink-0">
            <svg viewBox="0 0 24 24" className="w-5 h-5 text-white" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M12 2L3 7v10l9 5 9-5V7l-9-5z" />
              <path d="M12 22V12" />
              <path d="M12 12L3 7" />
              <path d="M12 12l9-5" />
            </svg>
          </div>
          <span className="text-lg font-bold tracking-tight text-white whitespace-nowrap">MineCloud</span>
        </div>

        <nav aria-label="Main navigation" className="flex-1 px-3 py-5 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`w-full min-h-[44px] px-3.5 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-blue-600/15 text-blue-300 border border-blue-500/25'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50 border border-transparent'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800/80 space-y-2.5">
          {/* Mode A vs Mode B Switcher */}
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#090D16] border border-slate-800">
            <button
              type="button"
              onClick={() => onChangeOperatingMode('connected')}
              className={`min-h-[36px] px-2 rounded-lg text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                operatingMode === 'connected'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Radio className="w-3 h-3 shrink-0" />
              <span>Connected</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeOperatingMode('demo')}
              className={`min-h-[36px] px-2 rounded-lg text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                operatingMode === 'demo'
                  ? 'bg-violet-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <FlaskConical className="w-3 h-3 shrink-0" />
              <span>Demo</span>
            </button>
          </div>
          <div className="px-2">
            <p className="text-sm font-semibold text-slate-100 truncate">{user.username}</p>
            <p className="text-xs text-slate-400 truncate mt-0.5">
              {user.role.replace('_', ' ')} · {user.email}
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenPublicPortal}
            className="w-full min-h-[40px] px-3 rounded-lg border border-slate-800 hover:bg-slate-800/70 text-blue-300 text-xs font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <span>Open Public Player View</span>
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="w-full min-h-[40px] px-3 rounded-lg border border-slate-800 hover:bg-slate-800/70 text-slate-300 text-xs font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Bar (Compact 52px on mobile to honor <= 15% sticky cap with bottom nav) */}
        <header className="sticky top-0 z-30 h-13 lg:h-16 bg-[#090D16]/90 backdrop-blur-md border-b border-slate-800/80 px-4 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="lg:hidden w-7 h-7 rounded-lg bg-gradient-to-br from-blue-600 to-violet-600 flex items-center justify-center shrink-0">
              <svg viewBox="0 0 24 24" className="w-4 h-4 text-white" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M12 2L3 7v10l9 5 9-5V7l-9-5z" />
              </svg>
            </div>
            <div className="min-w-0 flex items-center gap-2 text-sm">
              <span className="font-bold text-white lg:hidden truncate">
                {selectedServerName || 'MineCloud'}
              </span>
              <span className="hidden lg:inline font-semibold text-slate-200 truncate">
                {selectedServerName
                  ? selectedServerName
                  : NAV_ITEMS.find((n) => n.id === activeSection)?.label || 'Overview'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onChangeOperatingMode(operatingMode === 'demo' ? 'connected' : 'demo')}
              className={`lg:hidden min-h-[40px] px-2.5 rounded-xl border text-xs font-semibold whitespace-nowrap cursor-pointer ${
                operatingMode === 'demo'
                  ? 'border-violet-500/60 bg-violet-600/20 text-violet-200'
                  : 'border-slate-800 bg-[#111827] text-slate-300'
              }`}
            >
              {operatingMode === 'demo' ? 'Demo' : 'Live'}
            </button>
            <button
              type="button"
              onClick={onOpenPublicPortal}
              className="lg:hidden min-h-[40px] px-2.5 rounded-xl border border-slate-800 hover:bg-slate-800/70 text-blue-300 text-xs font-medium whitespace-nowrap cursor-pointer"
            >
              Public
            </button>
            {canCreateServer && (
              <button
                type="button"
                onClick={onOpenCreateServer}
                className="min-h-[40px] px-3 sm:px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline">Create Server</span>
                <span className="sm:hidden">New</span>
              </button>
            )}
            <button
              type="button"
              onClick={onLogout}
              aria-label="Sign Out"
              className="lg:hidden min-h-[40px] min-w-[40px] rounded-xl border border-slate-800 hover:bg-slate-800/70 text-slate-300 flex items-center justify-center cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Scrollable Workspace Content */}
        <main className="flex-1 px-4 py-5 sm:px-6 lg:px-8 lg:py-7 pb-24 lg:pb-10 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Mobile Fixed Bottom Thumb-Zone Navigation (56px height) */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-[#0D1320]/95 backdrop-blur-md border-t border-slate-800 grid grid-cols-4"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] transition-colors cursor-pointer ${
                active ? 'text-blue-400' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[11px] font-medium whitespace-nowrap">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
