import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  History,
  Layers,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  ShieldAlert,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { getApiUrl } from '../lib/portalConfig';
import { extractResponseError, readJsonSafe } from '../lib/safeJson';
import type {
  AcademyBookingRequest,
  AcademySettings,
  BookingModeHistoryEntry,
  LearnerApprovalProfile,
  LearnerApprovalStatus,
  OperationalPhase,
  OwnerOverrideRecord,
  Phase1BookingMode,
  WaitingListRecord,
} from '../types';

interface AcademyModeControlsPanelProps {
  staffToken: string | null;
  onAuthExpired?: () => void;
}

type ModeOption = {
  phase: OperationalPhase;
  submode: Phase1BookingMode;
  badge: string;
  title: string;
  summary: string;
  detail: string;
};

const OPERATIONAL_MODES: ModeOption[] = [
  {
    phase: 'phase_1',
    submode: 'option_a_request',
    badge: 'Phase 1 · Option A (Default)',
    title: 'Private Booking Requests',
    summary: 'Your live diary stays completely private. Learners submit requests for owner review.',
    detail: 'Approve, decline, or offer an alternative slot. Bank details stay hidden until approval.',
  },
  {
    phase: 'phase_1',
    submode: 'option_b_manual_live',
    badge: 'Phase 1 · Option B',
    title: 'Live Availability (Manual Approval)',
    summary: 'Eligible slots show live with a single 24-hour reservation & payment hold after approval.',
    detail: 'Prevents double booking with the max(25, journey + 10 min) buffer between lessons.',
  },
  {
    phase: 'phase_1',
    submode: 'option_c_auto_live',
    badge: 'Phase 1 · Option C',
    title: 'Automatic Booking (Approved Learners)',
    summary: 'Only owner-approved / established learners get 30-minute checkout holds.',
    detail: 'New or unapproved learners still route through manual owner review.',
  },
  {
    phase: 'phase_2',
    submode: 'option_b_manual_live',
    badge: 'Phase 2 · Expansion',
    title: 'Multi-Instructor Driving School',
    summary: 'Separates instructor diaries, service areas, hours, breaks, holidays & earnings.',
    detail: 'Each booking keeps a permanent instructor_id with strict privacy isolation.',
  },
  {
    phase: 'phase_3',
    submode: 'option_c_auto_live',
    badge: 'Phase 3 · Full Automation',
    title: 'Fully Automated Driving Academy',
    summary: 'Live availability, smart instructor allocation, waiting list & automated reminders.',
    detail: 'Requires verified payment before confirmed slots or prepaid credits are issued.',
  },
];

const APPROVAL_LABELS: Record<LearnerApprovalStatus, string> = {
  new_registration: 'New Registration',
  awaiting_approval: 'Awaiting Approval',
  approved: 'Approved',
  established: 'Established',
  restricted: 'Restricted',
  suspended: 'Suspended',
};

const REQUEST_STATUS_STYLES: Record<string, string> = {
  pending: 'bg-amber-50 text-amber-800 border-amber-200',
  approved_awaiting_payment: 'bg-blue-50 text-blue-800 border-blue-200',
  confirmed: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  alternative_offered: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  declined: 'bg-rose-50 text-rose-800 border-rose-200',
  expired: 'bg-slate-100 text-slate-600 border-slate-200',
  cancelled: 'bg-slate-100 text-slate-600 border-slate-200',
};

export const AcademyModeControlsPanel: React.FC<AcademyModeControlsPanelProps> = ({
  staffToken,
  onAuthExpired,
}) => {
  const [settings, setSettings] = useState<AcademySettings | null>(null);
  const [modeLabel, setModeLabel] = useState<string>('Loading mode…');
  const [history, setHistory] = useState<BookingModeHistoryEntry[]>([]);
  const [requests, setRequests] = useState<AcademyBookingRequest[]>([]);
  const [learners, setLearners] = useState<LearnerApprovalProfile[]>([]);
  const [overrides, setOverrides] = useState<OwnerOverrideRecord[]>([]);
  const [waitingList, setWaitingList] = useState<WaitingListRecord[]>([]);

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  // Mode switcher confirmation modal state
  const [pendingMode, setPendingMode] = useState<ModeOption | null>(null);
  const [modeReason, setModeReason] = useState('');

  // Emergency pause modal/fields
  const [pauseReason, setPauseReason] = useState('');
  const [pauseMessage, setPauseMessage] = useState(
    'New bookings are temporarily paused while we update our schedule. Existing confirmed bookings remain unaffected.'
  );

  // Request action alternative time inputs
  const [altTargetId, setAltTargetId] = useState<string | null>(null);
  const [altDate, setAltDate] = useState('');
  const [altTime, setAltTime] = useState('');
  const [actionNote, setActionNote] = useState('');

  // Owner Override Center
  const [overrideCategory, setOverrideCategory] = useState<'booking' | 'diary' | 'payment' | 'cancellation'>('booking');
  const [overrideTargetId, setOverrideTargetId] = useState('');
  const [overrideSummary, setOverrideSummary] = useState('');
  const [overrideReason, setOverrideReason] = useState('');
  const [overrideExecuteAction, setOverrideExecuteAction] = useState<
    '' | 'waive_payment' | 'extend_hold_24h' | 'force_confirm_request' | 'force_cancel_request'
  >('');

  const authHeaders = useCallback((): Record<string, string> => {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (staffToken) h.Authorization = `Bearer ${staffToken}`;
    return h;
  }, [staffToken]);

  const loadAll = useCallback(async () => {
    if (!staffToken) return;
    setLoading(true);
    try {
      const [settingsRes, reqRes, learnerRes, ovrRes, wlRes] = await Promise.all([
        fetch(getApiUrl('/api/admin/academy/settings'), { headers: authHeaders() }),
        fetch(getApiUrl('/api/admin/requests'), { headers: authHeaders() }),
        fetch(getApiUrl('/api/admin/learners'), { headers: authHeaders() }),
        fetch(getApiUrl('/api/admin/overrides'), { headers: authHeaders() }),
        fetch(getApiUrl('/api/academy/waiting-list'), { headers: authHeaders() }),
      ]);
      if (settingsRes.status === 401 || reqRes.status === 401) {
        onAuthExpired?.();
        return;
      }
      const { data: settingsData } = await readJsonSafe<{
        settings?: AcademySettings;
        modeLabel?: string;
        history?: BookingModeHistoryEntry[];
      }>(settingsRes);
      if (settingsData?.settings) {
        setSettings(settingsData.settings);
        setPauseMessage(settingsData.settings.pauseMessage || '');
        setPauseReason(settingsData.settings.pauseReason || '');
      }
      if (settingsData?.modeLabel) setModeLabel(settingsData.modeLabel);
      setHistory(Array.isArray(settingsData?.history) ? settingsData.history : []);

      const { data: reqData } = await readJsonSafe<{ requests?: AcademyBookingRequest[] }>(reqRes);
      setRequests(Array.isArray(reqData?.requests) ? reqData.requests : []);

      const { data: learnerData } = await readJsonSafe<{ learners?: LearnerApprovalProfile[] }>(learnerRes);
      setLearners(Array.isArray(learnerData?.learners) ? learnerData.learners : []);

      const { data: ovrData } = await readJsonSafe<{ overrides?: OwnerOverrideRecord[] }>(ovrRes);
      setOverrides(Array.isArray(ovrData?.overrides) ? ovrData.overrides : []);

      const { data: wlData } = await readJsonSafe<{ waitingList?: WaitingListRecord[] }>(wlRes);
      setWaitingList(Array.isArray(wlData?.waitingList) ? wlData.waitingList : []);
    } catch {
      setNotice({ kind: 'error', text: 'Could not load academy controls. Please try refreshing.' });
    } finally {
      setLoading(false);
    }
  }, [authHeaders, onAuthExpired, staffToken]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const confirmModeSwitch = async () => {
    if (!pendingMode) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(getApiUrl('/api/admin/academy/settings'), {
        method: 'PUT',
        headers: authHeaders(),
        body: JSON.stringify({
          operationalPhase: pendingMode.phase,
          phase1BookingMode: pendingMode.submode,
          reason: modeReason.trim() || `Switched to ${pendingMode.title}`,
        }),
      });
      if (!res.ok) {
        const parsed = await readJsonSafe(res);
        setNotice({ kind: 'error', text: extractResponseError(res, parsed.data, parsed.text, 'Could not change mode.') });
        return;
      }
      setNotice({
        kind: 'ok',
        text: `Mode updated to ${pendingMode.title}. All existing pending requests keep their submitted rules.`,
      });
      setPendingMode(null);
      setModeReason('');
      await loadAll();
    } finally {
      setBusy(false);
    }
  };

  const togglePause = async (paused: boolean) => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(getApiUrl('/api/admin/academy/pause'), {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          paused,
          reason: pauseReason.trim() || (paused ? 'Temporary owner pause' : 'Bookings resumed'),
          message: pauseMessage.trim(),
        }),
      });
      if (!res.ok) {
        const parsed = await readJsonSafe(res);
        setNotice({ kind: 'error', text: extractResponseError(res, parsed.data, parsed.text, 'Could not update pause switch.') });
        return;
      }
      setNotice({
        kind: 'ok',
        text: paused
          ? 'New bookings are now PAUSED. Existing confirmed lessons and pending deadlines remain intact.'
          : 'New bookings are LIVE again.',
      });
      await loadAll();
    } finally {
      setBusy(false);
    }
  };

  const handleRequestAction = async (
    reqId: string,
    action: 'approve' | 'decline' | 'offer_alternative'
  ) => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(getApiUrl(`/api/admin/requests/${encodeURIComponent(reqId)}/action`), {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          action,
          ownerNote: actionNote.trim(),
          alternativeDate: action === 'offer_alternative' ? altDate : undefined,
          alternativeTime: action === 'offer_alternative' ? altTime : undefined,
        }),
      });
      if (!res.ok) {
        const parsed = await readJsonSafe(res);
        setNotice({ kind: 'error', text: extractResponseError(res, parsed.data, parsed.text, 'Request action failed.') });
        return;
      }
      setNotice({ kind: 'ok', text: `Request ${reqId} updated (${action.replace('_', ' ')}).` });
      setAltTargetId(null);
      setAltDate('');
      setAltTime('');
      setActionNote('');
      await loadAll();
    } finally {
      setBusy(false);
    }
  };

  const updateLearnerApproval = async (
    learner: LearnerApprovalProfile,
    approvalStatus: LearnerApprovalStatus,
    autoBookingApproved: boolean
  ) => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(
        getApiUrl(`/api/admin/learners/${encodeURIComponent(learner.id)}/approval`),
        {
          method: 'PATCH',
          headers: authHeaders(),
          body: JSON.stringify({
            email: learner.email,
            fullName: learner.fullName,
            approvalStatus,
            autoBookingApproved,
          }),
        }
      );
      if (!res.ok) {
        const parsed = await readJsonSafe(res);
        setNotice({ kind: 'error', text: extractResponseError(res, parsed.data, parsed.text, 'Could not update learner status.') });
        return;
      }
      setNotice({ kind: 'ok', text: `${learner.fullName} set to ${APPROVAL_LABELS[approvalStatus]}.` });
      await loadAll();
    } finally {
      setBusy(false);
    }
  };

  const submitOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (overrideReason.trim().length < 5) {
      setNotice({ kind: 'error', text: 'Enter a written reason (at least 5 characters) for the override audit log.' });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(getApiUrl('/api/admin/overrides'), {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          category: overrideCategory,
          action: overrideSummary.trim() || overrideExecuteAction || `Manual ${overrideCategory} override`,
          targetRef: overrideTargetId.trim() || 'manual-entry',
          reason: overrideReason.trim(),
          executeAction: overrideExecuteAction || undefined,
        }),
      });
      const parsed = await readJsonSafe<{ executed?: boolean; error?: string }>(res);
      if (!res.ok) {
        setNotice({ kind: 'error', text: extractResponseError(res, parsed.data, parsed.text, 'Could not record override.') });
        return;
      }
      setNotice({
        kind: 'ok',
        text: parsed.data?.executed
          ? 'Owner override executed directly and permanently logged in the audit trail.'
          : 'Owner override recorded permanently in the audit trail.',
      });
      setOverrideTargetId('');
      setOverrideSummary('');
      setOverrideReason('');
      setOverrideExecuteAction('');
      await loadAll();
    } finally {
      setBusy(false);
    }
  };

  const expireStaleHolds = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(getApiUrl('/api/admin/academy/expire-holds'), {
        method: 'POST',
        headers: authHeaders(),
      });
      const parsed = await readJsonSafe<{ expiredRequests?: number; releasedReservations?: number }>(res);
      if (!res.ok) {
        setNotice({ kind: 'error', text: extractResponseError(res, parsed.data, parsed.text, 'Could not run hold expiry sweep.') });
        return;
      }
      setNotice({
        kind: 'ok',
        text: `Hold sweep complete: ${parsed.data?.expiredRequests ?? 0} request(s) expired, ${parsed.data?.releasedReservations ?? 0} slot hold(s) released.`,
      });
      await loadAll();
    } finally {
      setBusy(false);
    }
  };

  const updateWaitingListStatus = async (id: string, status: WaitingListRecord['status']) => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(getApiUrl(`/api/admin/waiting-list/${encodeURIComponent(id)}`), {
        method: 'PATCH',
        headers: authHeaders(),
        body: JSON.stringify({ status }),
      });
      if (!res.ok) {
        const parsed = await readJsonSafe(res);
        setNotice({ kind: 'error', text: extractResponseError(res, parsed.data, parsed.text, 'Could not update waiting list entry.') });
        return;
      }
      setNotice({ kind: 'ok', text: `Waiting list entry ${id} updated to ${status}.` });
      await loadAll();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header banner */}
      <div className="bg-[#040C2B] text-white rounded-2xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 border border-white/10">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-[#F2C144]">
            Ignite Driving Academy · Operating Engine
          </p>
          <h2 className="text-xl font-bold mt-1">{modeLabel}</h2>
          <p className="text-xs text-slate-300 mt-1">
            Rolling 7 UK calendar days · Minimum buffer: <strong className="text-white">max(25 min, journey + 10 min)</strong> · Bank details hidden until approval.
          </p>
        </div>
        <div className="flex items-center gap-2.5 self-start md:self-auto">
          {settings?.pauseNewBookings ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-rose-500/20 text-rose-200 border border-rose-400/40">
              <PauseCircle className="w-3.5 h-3.5" aria-hidden="true" />
              New Bookings Paused
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-emerald-500/20 text-emerald-200 border border-emerald-400/40">
              <PlayCircle className="w-3.5 h-3.5" aria-hidden="true" />
              Accepting Bookings
            </span>
          )}
          <button
            type="button"
            onClick={() => void loadAll()}
            disabled={loading || busy}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-medium"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={`rounded-xl px-4 py-3 text-sm border flex items-center justify-between gap-3 ${
            notice.kind === 'ok'
              ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
              : 'bg-rose-50 text-rose-900 border-rose-200'
          }`}
        >
          <span>{notice.text}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-xs font-semibold underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Emergency Pause New Bookings Switch */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className={`p-2 rounded-lg ${settings?.pauseNewBookings ? 'bg-rose-100 text-rose-700' : 'bg-slate-100 text-slate-700'}`}>
              <AlertTriangle className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-slate-900">Emergency Pause New Bookings</h3>
              <p className="text-xs text-slate-600">
                Works independently of your active phase. Existing confirmed lessons and pending payment deadlines stay protected.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy || loading}
            onClick={() => void togglePause(!settings?.pauseNewBookings)}
            className={`px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap ${
              settings?.pauseNewBookings
                ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                : 'bg-rose-600 hover:bg-rose-700 text-white'
            }`}
          >
            {settings?.pauseNewBookings ? 'Resume New Bookings' : 'Pause New Bookings Now'}
          </button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <label className="block text-xs font-medium text-slate-700">
            Internal reason (audit log)
            <input
              type="text"
              value={pauseReason}
              onChange={(e) => setPauseReason(e.target.value)}
              placeholder="e.g. Annual leave / car servicing"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </label>
          <label className="block text-xs font-medium text-slate-700">
            Message shown to learners while paused
            <input
              type="text"
              value={pauseMessage}
              onChange={(e) => setPauseMessage(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </label>
        </div>
      </div>

      {/* Three-Phase Mode Selector */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Layers className="w-5 h-5 text-[#1B43B8]" aria-hidden="true" />
          <div>
            <h3 className="text-base font-semibold text-slate-900">Three-Phase Operational Mode Switcher</h3>
            <p className="text-xs text-slate-600">
              Switch modes anytime without rebuilding or migrating data. Pending requests stay locked to the mode &amp; policy under which they were submitted.
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {OPERATIONAL_MODES.map((m) => {
            const isActive =
              settings?.operationalPhase === m.phase &&
              (m.phase !== 'phase_1' || settings?.phase1BookingMode === m.submode);
            return (
              <div
                key={`${m.phase}-${m.submode}`}
                className={`rounded-xl border p-4 flex flex-col justify-between gap-3 ${
                  isActive
                    ? 'border-[#1B43B8] bg-blue-50/50 ring-1 ring-[#1B43B8]/30'
                    : 'border-slate-200 bg-white'
                }`}
              >
                <div>
                  <span
                    className={`inline-block text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                      isActive ? 'bg-[#1B43B8] text-white' : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {m.badge}
                  </span>
                  <h4 className="text-sm font-bold text-slate-900 mt-2">{m.title}</h4>
                  <p className="text-xs text-slate-600 mt-1">{m.summary}</p>
                  <p className="text-[11px] text-slate-500 mt-1.5">{m.detail}</p>
                </div>
                <button
                  type="button"
                  disabled={isActive || busy}
                  onClick={() => setPendingMode(m)}
                  className={`w-full py-2 rounded-lg text-xs font-semibold ${
                    isActive
                      ? 'bg-emerald-100 text-emerald-800 cursor-default'
                      : 'bg-[#040C2B] hover:bg-[#1B43B8] text-white'
                  }`}
                >
                  {isActive ? 'Active Mode' : 'Switch to This Mode'}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Confirmation modal for mode switch */}
      {pendingMode && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl border border-slate-200">
            <h4 className="text-lg font-bold text-slate-900">Confirm Operational Mode Change</h4>
            <p className="text-sm text-slate-600">
              Switch Ignite Driving Academy to <strong>{pendingMode.badge}: {pendingMode.title}</strong>?
              Existing pending requests keep their submitted rules and policy version.
            </p>
            <label className="block text-xs font-medium text-slate-700">
              Reason for mode change (saved in permanent history)
              <input
                type="text"
                value={modeReason}
                onChange={(e) => setModeReason(e.target.value)}
                placeholder="e.g. Opening live slots after summer expansion"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setPendingMode(null);
                  setModeReason('');
                }}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void confirmModeSwitch()}
                className="px-4 py-2 rounded-lg bg-[#1B43B8] hover:bg-[#153594] text-white text-xs font-semibold"
              >
                Confirm Switch
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Booking Requests Queue */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Clock className="w-5 h-5 text-[#1B43B8]" aria-hidden="true" />
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Private Booking Requests ({requests.length})
              </h3>
              <p className="text-xs text-slate-600">
                Approving starts a single 24-hour reservation hold and releases private payment instructions.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy || loading}
            onClick={() => void expireStaleHolds()}
            className="px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700"
          >
            Expire Stale Holds
          </button>
        </div>
        {requests.length === 0 ? (
          <p className="text-sm text-slate-500 py-4 text-center bg-slate-50 rounded-lg border border-dashed border-slate-200">
            No booking requests awaiting action yet.
          </p>
        ) : (
          <div className="space-y-3">
            {requests.map((r) => (
              <div key={r.id} className="border border-slate-200 rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-slate-900">{r.learnerName}</span>
                      <span className="text-xs font-mono text-slate-500">{r.id}</span>
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
                          REQUEST_STATUS_STYLES[r.requestStatus] || 'bg-slate-100 text-slate-700 border-slate-200'
                        }`}
                      >
                        {r.requestStatus.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-1">
                      {r.learnerEmail} · {r.phone || 'No phone'} · Postcode: <strong>{r.postcode}</strong>
                    </p>
                    <p className="text-xs text-slate-700 mt-0.5">
                      {r.packageLabel} ({r.transmission}) · Requested <strong>{r.preferredDate}</strong>{' '}
                      {r.selectedStartTime || r.preferredTimeRange} · Due{' '}
                      <strong>£{((r.amountDuePence || 0) / 100).toFixed(2)}</strong>
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Submitted under {r.submittedPhase} / {r.submittedSubmode} · Policy {r.policyVersionId}
                      {r.holdExpiresAt ? ` · Hold until ${new Date(r.holdExpiresAt).toLocaleString('en-GB')}` : ''}
                    </p>
                  </div>
                  {r.requestStatus === 'pending' && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleRequestAction(r.id, 'approve')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        Approve (24h Hold)
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setAltTargetId(altTargetId === r.id ? null : r.id)}
                        className="px-3 py-1.5 rounded-lg bg-[#1B43B8] hover:bg-[#153594] text-white text-xs font-semibold"
                      >
                        Offer Alternative
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleRequestAction(r.id, 'decline')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
                      >
                        <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                        Decline
                      </button>
                    </div>
                  )}
                </div>

                {altTargetId === r.id && (
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 grid grid-cols-1 sm:grid-cols-4 gap-2 items-end">
                    <label className="text-xs text-slate-700">
                      Alternative date
                      <input
                        type="date"
                        value={altDate}
                        onChange={(e) => setAltDate(e.target.value)}
                        className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-xs"
                      />
                    </label>
                    <label className="text-xs text-slate-700">
                      Alternative time
                      <input
                        type="time"
                        value={altTime}
                        onChange={(e) => setAltTime(e.target.value)}
                        className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-xs"
                      />
                    </label>
                    <label className="text-xs text-slate-700">
                      Note to learner
                      <input
                        type="text"
                        value={actionNote}
                        onChange={(e) => setActionNote(e.target.value)}
                        placeholder="Optional message"
                        className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-xs"
                      />
                    </label>
                    <button
                      type="button"
                      disabled={busy || !altDate || !altTime}
                      onClick={() => void handleRequestAction(r.id, 'offer_alternative')}
                      className="px-3 py-1.5 rounded-md bg-[#040C2B] text-white text-xs font-semibold"
                    >
                      Send Alternative
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* New Learner Approval Queue */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <UserCheck className="w-5 h-5 text-[#1B43B8]" aria-hidden="true" />
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Learner Approval &amp; Auto-Booking Access ({learners.length})
            </h3>
            <p className="text-xs text-slate-600">
              Only learners marked Approved or Established with auto-booking enabled can use Phase 1 Option C or instant Phase 3 slots.
            </p>
          </div>
        </div>
        {learners.length === 0 ? (
          <p className="text-sm text-slate-500 py-4 text-center bg-slate-50 rounded-lg border border-dashed border-slate-200">
            Learner approval profiles appear automatically once learners submit booking requests or register.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-left text-slate-500">
                  <th className="py-2 pr-3 font-semibold">Learner</th>
                  <th className="py-2 pr-3 font-semibold">Email</th>
                  <th className="py-2 pr-3 font-semibold">Approval Status</th>
                  <th className="py-2 pr-3 font-semibold">Auto-Booking</th>
                  <th className="py-2 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {learners.map((l) => (
                  <tr key={l.id} className="border-b border-slate-100">
                    <td className="py-2.5 pr-3 font-medium text-slate-900">{l.fullName}</td>
                    <td className="py-2.5 pr-3 text-slate-600">{l.email}</td>
                    <td className="py-2.5 pr-3">
                      <select
                        value={l.approvalStatus}
                        disabled={busy}
                        onChange={(e) =>
                          void updateLearnerApproval(
                            l,
                            e.target.value as LearnerApprovalStatus,
                            l.autoBookingApproved
                          )
                        }
                        className="rounded-md border border-slate-300 px-2 py-1 text-xs"
                      >
                        {(Object.keys(APPROVAL_LABELS) as LearnerApprovalStatus[]).map((st) => (
                          <option key={st} value={st}>
                            {APPROVAL_LABELS[st]}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2.5 pr-3">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(l.autoBookingApproved)}
                          disabled={busy}
                          onChange={(e) =>
                            void updateLearnerApproval(l, l.approvalStatus, e.target.checked)
                          }
                        />
                        <span>{l.autoBookingApproved ? 'Allowed' : 'Manual only'}</span>
                      </label>
                    </td>
                    <td className="py-2.5">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void updateLearnerApproval(l, 'approved', true)}
                        className="text-[#1B43B8] hover:underline font-semibold"
                      >
                        Approve &amp; Allow Auto
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Owner Override Center */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <ShieldAlert className="w-5 h-5 text-[#1B43B8]" aria-hidden="true" />
          <div>
            <h3 className="text-base font-semibold text-slate-900">Owner Override Center (Audit-Logged)</h3>
            <p className="text-xs text-slate-600">
              Record manual booking, diary, payment, or cancellation exceptions. A written reason is mandatory and permanently logged.
            </p>
          </div>
        </div>
        <form onSubmit={submitOverride} className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end bg-slate-50 p-4 rounded-xl border border-slate-200">
          <label className="text-xs font-medium text-slate-700">
            Category
            <select
              value={overrideCategory}
              onChange={(e) => setOverrideCategory(e.target.value as typeof overrideCategory)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
            >
              <option value="booking">Booking Override</option>
              <option value="diary">Diary Override</option>
              <option value="payment">Payment Override</option>
              <option value="cancellation">Cancellation Override</option>
            </select>
          </label>
          <label className="text-xs font-medium text-slate-700">
            Booking / Ref ID
            <input
              type="text"
              value={overrideTargetId}
              onChange={(e) => setOverrideTargetId(e.target.value)}
              placeholder="e.g. IDA-2812-AB12"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
            />
          </label>
          <label className="text-xs font-medium text-slate-700">
            Action summary
            <input
              type="text"
              value={overrideSummary}
              onChange={(e) => setOverrideSummary(e.target.value)}
              placeholder="e.g. Waived 24h fee (illness)"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
            />
          </label>
          <label className="text-xs font-medium text-slate-700">
            Direct action
            <select
              value={overrideExecuteAction}
              onChange={(e) => setOverrideExecuteAction(e.target.value as typeof overrideExecuteAction)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
            >
              <option value="">Audit Log Only</option>
              <option value="waive_payment">Mark Payment Waived / Paid</option>
              <option value="extend_hold_24h">Extend Request Hold (+24h)</option>
              <option value="force_confirm_request">Force Confirm Request</option>
              <option value="force_cancel_request">Force Cancel Request</option>
            </select>
          </label>
          <label className="text-xs font-medium text-slate-700 md:col-span-3">
            Mandatory written reason
            <input
              type="text"
              required
              minLength={5}
              value={overrideReason}
              onChange={(e) => setOverrideReason(e.target.value)}
              placeholder="Explain why this manual override was authorised…"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
            />
          </label>
          <button
            type="submit"
            disabled={busy}
            className="w-full py-2 rounded-lg bg-[#040C2B] hover:bg-[#1B43B8] text-white text-xs font-semibold"
          >
            Log Override
          </button>
        </form>

        {overrides.length > 0 && (
          <div className="space-y-2 max-h-56 overflow-y-auto">
            {overrides.slice(0, 15).map((o) => (
              <div key={o.id} className="text-xs border border-slate-200 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-semibold uppercase text-[#1B43B8]">{o.category}</span> ·{' '}
                  <span className="font-mono text-slate-600">{o.targetRef}</span> — {o.action}
                  <p className="text-slate-600 mt-0.5">Reason: {o.reason}</p>
                </div>
                <span className="text-[11px] text-slate-500">
                  {new Date(o.createdAt).toLocaleString('en-GB')}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Phase 3 Waiting List Management */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Waiting List ({waitingList.length})
            </h3>
            <p className="text-xs text-slate-600">
              Track learners waiting for Coventry CV1–CV6 slots and mark them notified, booked, or removed.
            </p>
          </div>
        </div>
        {waitingList.length === 0 ? (
          <p className="text-xs text-slate-500">No learners on the waiting list yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-left text-slate-500">
                  <th className="py-2 pr-3 font-semibold">Learner</th>
                  <th className="py-2 pr-3 font-semibold">Postcode</th>
                  <th className="py-2 pr-3 font-semibold">Preference</th>
                  <th className="py-2 pr-3 font-semibold">Status</th>
                  <th className="py-2 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {waitingList.map((w) => (
                  <tr key={w.id} className="border-b border-slate-100">
                    <td className="py-2 pr-3">
                      <div className="font-medium text-slate-900">{w.learnerName}</div>
                      <div className="text-slate-500">{w.learnerEmail}</div>
                    </td>
                    <td className="py-2 pr-3 font-mono">{w.postcode}</td>
                    <td className="py-2 pr-3 text-slate-600">
                      {w.transmission} · {w.preferredDays} ({w.preferredTimeRange})
                    </td>
                    <td className="py-2 pr-3">
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-semibold uppercase text-[10px]">
                        {w.status}
                      </span>
                    </td>
                    <td className="py-2 space-x-2 whitespace-nowrap">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void updateWaitingListStatus(w.id, 'notified')}
                        className="text-[#1B43B8] hover:underline font-semibold"
                      >
                        Notify
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void updateWaitingListStatus(w.id, 'booked')}
                        className="text-emerald-700 hover:underline font-semibold"
                      >
                        Booked
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void updateWaitingListStatus(w.id, 'removed')}
                        className="text-rose-700 hover:underline font-semibold"
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Mode Change History */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
        <div className="flex items-center gap-2">
          <History className="w-5 h-5 text-[#1B43B8]" aria-hidden="true" />
          <h3 className="text-base font-semibold text-slate-900">Mode &amp; Pause Change History</h3>
        </div>
        {history.length === 0 ? (
          <p className="text-xs text-slate-500">No mode changes recorded yet.</p>
        ) : (
          <div className="space-y-2 max-h-60 overflow-y-auto">
            {history.map((h) => (
              <div key={h.id} className="text-xs border border-slate-100 bg-slate-50 rounded-lg px-3 py-2 flex flex-wrap justify-between gap-2">
                <div>
                  <span className="font-semibold text-slate-900">
                    {h.newPhase} / {h.newSubmode}
                  </span>
                  {h.pauseChangedTo !== null && h.pauseChangedTo !== undefined && (
                    <span className="ml-2 text-rose-700 font-semibold">
                      (pause → {h.pauseChangedTo ? 'ON' : 'OFF'})
                    </span>
                  )}
                  <p className="text-slate-600">{h.reason}</p>
                </div>
                <span className="text-[11px] text-slate-500">
                  {new Date(h.changedAt).toLocaleString('en-GB')}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
