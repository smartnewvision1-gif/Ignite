import { useState, type ReactNode } from 'react';
import {
  ArrowLeft,
  Bell,
  CalendarDays,
  LayoutDashboard,
  Lock,
  Menu,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { WorkspaceView } from '../types';

interface WorkspaceShellProps {
  activeView: WorkspaceView;
  breadcrumb: string;
  unreadCount: number;
  onNavigate: (view: WorkspaceView) => void;
  onLockStaff: () => void;
  onOpenNotifications: () => void;
  subNav?: ReactNode;
  headerAction?: ReactNode;
  children: ReactNode;
}

const WORKSPACE_LINKS: Array<{ id: WorkspaceView; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'operations', label: 'Operations', icon: LayoutDashboard },
  { id: 'diary', label: 'Instructor Diary', icon: CalendarDays },
  { id: 'admin', label: 'Admin & Security', icon: ShieldCheck },
];

export function WorkspaceShell({
  activeView,
  breadcrumb,
  unreadCount,
  onNavigate,
  onLockStaff,
  onOpenNotifications,
  subNav,
  headerAction,
  children,
}: WorkspaceShellProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200 w-64">
      <div className="h-14 md:h-16 px-5 border-b border-slate-200 flex items-center justify-between">
        <button
          type="button"
          onClick={() => onNavigate('public')}
          className="font-display text-base font-bold tracking-tight text-[#0A1B4D] whitespace-nowrap text-left"
        >
          Ignite Academy
        </button>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          aria-label="Close sidebar"
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-6">
        <div className="space-y-0.5">
          {WORKSPACE_LINKS.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onNavigate(item.id);
                  setSidebarOpen(false);
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#EEF2FC] text-[#1B43B8]'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                {item.label}
              </button>
            );
          })}
        </div>

        {subNav && (
          <div className="pt-4 border-t border-slate-200" onClick={() => setSidebarOpen(false)}>
            {subNav}
          </div>
        )}
      </div>

      <div className="p-3 border-t border-slate-200 space-y-1">
        <button
          type="button"
          onClick={() => onNavigate('public')}
          className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          View Public Website
        </button>
        <button
          type="button"
          onClick={onLockStaff}
          className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 rounded-lg transition-colors whitespace-nowrap"
        >
          <Lock className="w-3.5 h-3.5" aria-hidden="true" />
          Lock Staff Portal
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F7F8FB] text-slate-900">
      <aside className="hidden lg:block sticky top-0 h-screen shrink-0">{sidebarContent}</aside>

      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex bg-slate-900/40">
          {sidebarContent}
          <div className="flex-1" onClick={() => setSidebarOpen(false)} />
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-14 md:h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open workspace menu"
              className="lg:hidden p-2 -ml-2 text-slate-700 hover:text-slate-900 rounded-md"
            >
              <Menu className="w-5 h-5" />
            </button>
            <p className="text-sm font-medium text-slate-700 truncate">{breadcrumb}</p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onOpenNotifications}
              aria-label="Open push alerts inbox"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <Bell className="w-4 h-4 text-[#1B43B8]" aria-hidden="true" />
              <span className="hidden sm:inline">Alerts</span>
              {unreadCount > 0 && (
                <span className="font-mono font-semibold text-[#1B43B8] tabular-nums">
                  {unreadCount}
                </span>
              )}
            </button>
            {headerAction}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
