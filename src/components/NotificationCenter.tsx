import { Bell, CheckCheck, Smartphone, X } from 'lucide-react';
import type { NotificationItem } from '../types';

interface NotificationCenterProps {
  drawerOpen: boolean;
  onCloseDrawer: () => void;
  notifications: NotificationItem[];
  toasts: NotificationItem[];
  onDismissToast: (id: string) => void;
  onMarkAllRead: () => void;
  onMarkRead: (id: string) => void;
  onOpenSettings: () => void;
}

const CATEGORY_LABELS: Record<NotificationItem['category'], string> = {
  lesson: 'Lesson Reminder',
  dispatch: 'Instructor Dispatch',
  dvla: 'DVLA Test Reminder',
  booking: 'Booking Update',
};

export function NotificationCenter({
  drawerOpen,
  onCloseDrawer,
  notifications,
  toasts,
  onDismissToast,
  onMarkAllRead,
  onMarkRead,
  onOpenSettings,
}: NotificationCenterProps) {
  return (
    <>
      {/* Live in-app push toast stack */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed top-20 right-4 z-50 w-[calc(100vw-2rem)] max-w-sm space-y-2.5 pointer-events-none"
        >
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className="pointer-events-auto bg-slate-900 text-white rounded-xl p-4 shadow-xl border border-slate-700/80"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs text-[#F59E0B] font-medium">
                    {CATEGORY_LABELS[toast.category]} · {toast.channels.join(' / ').toUpperCase()}
                  </p>
                  <p className="text-sm font-semibold mt-0.5 leading-snug">{toast.title}</p>
                  <p className="text-xs text-slate-300 mt-1 leading-relaxed">{toast.body}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onDismissToast(toast.id)}
                  aria-label="Dismiss notification"
                  className="p-1 text-slate-400 hover:text-white shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Slide-over inbox drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-900/30"
          role="dialog"
          aria-modal="true"
          aria-label="Push Notifications Inbox"
        >
          <div className="flex-1" onClick={onCloseDrawer} />
          <div className="w-full max-w-md bg-white h-full flex flex-col border-l border-slate-200 shadow-2xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Push Alerts</h2>
                <p className="text-xs text-slate-500">Web Push · iOS APNs · Android FCM</p>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={onMarkAllRead}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-md"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  Mark read
                </button>
                <button
                  type="button"
                  onClick={onCloseDrawer}
                  aria-label="Close notifications"
                  className="p-2 text-slate-500 hover:text-slate-900 rounded-md"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-200">
              {notifications.length === 0 ? (
                <div className="p-10 text-center text-sm text-slate-500">
                  <Bell className="w-6 h-6 mx-auto mb-2 text-slate-400" />
                  No push alerts dispatched yet.
                </div>
              ) : (
                notifications.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onMarkRead(item.id)}
                    className={`w-full text-left px-5 py-4 transition-colors hover:bg-slate-50 ${
                      item.read ? 'bg-white' : 'bg-[#EEF2FC]/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                      <span className="font-medium text-[#1B43B8]">
                        {CATEGORY_LABELS[item.category]}
                      </span>
                      <span className="font-mono tabular-nums">{item.createdAt}</span>
                    </div>
                    <p className="text-sm font-semibold text-slate-900 mt-1">{item.title}</p>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">{item.body}</p>
                    <p className="text-xs text-slate-400 mt-2">
                      {item.recipient} · {item.channels.map((c) => c.toUpperCase()).join(' / ')}
                    </p>
                  </button>
                ))
              )}
            </div>

            <div className="p-4 border-t border-slate-200">
              <button
                type="button"
                onClick={() => {
                  onCloseDrawer();
                  onOpenSettings();
                }}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 text-sm font-medium text-[#1B43B8] border border-[#1B43B8]/30 rounded-lg hover:bg-[#EEF2FC] transition-colors"
              >
                <Smartphone className="w-4 h-4" aria-hidden="true" />
                Manage Automated Push Triggers
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
