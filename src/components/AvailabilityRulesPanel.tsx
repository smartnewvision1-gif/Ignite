import { useCallback, useEffect, useState } from 'react';
import {
  CalendarOff,
  CheckCircle2,
  Clock,
  Loader2,
  Lock,
  Plus,
  Trash2,
  Unlock,
} from 'lucide-react';
import type { Instructor, SlotOverrideRecord } from '../types';
import { getApiUrl } from '../lib/portalConfig';
import { extractResponseError, readJsonSafe } from '../lib/safeJson';

interface SchedulingConfigResponse {
  todayUk: string;
  standardBookingStartsDate: string;
  earliestStartTime: string;
  latestFinishTime: string;
  advanceNoticeDays: number;
  autoReleaseShortNoticeEmptySlots: boolean;
  showPreferredTimeSlot?: boolean;
  blockedDates: string[];
  slotOverrides: SlotOverrideRecord[];
}

interface AvailabilityRulesPanelProps {
  staffToken?: string | null;
  onAuthExpired?: () => void;
  instructors: Instructor[];
  defaultDate?: string;
  onConfigChanged?: () => void;
}

function calcLatestStart(latestFinish: string, hours: number): string {
  const m = /^(\d{2}):(\d{2})$/.exec(latestFinish);
  if (!m) return '17:00';
  const total = Math.max(0, Number(m[1]) * 60 + Number(m[2]) - Math.round(hours * 60));
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

export function AvailabilityRulesPanel({
  staffToken,
  onAuthExpired,
  instructors,
  defaultDate,
  onConfigChanged,
}: AvailabilityRulesPanelProps) {
  const [config, setConfig] = useState<SchedulingConfigResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [savingRules, setSavingRules] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [earliestStartTime, setEarliestStartTime] = useState('09:00');
  const [latestFinishTime, setLatestFinishTime] = useState('19:00');
  const [advanceNoticeDays, setAdvanceNoticeDays] = useState(7);
  const [autoReleaseShortNotice, setAutoReleaseShortNotice] = useState(false);
  const [showPreferredTimeSlot, setShowPreferredTimeSlot] = useState(false);

  const [newBlockedDate, setNewBlockedDate] = useState('');
  const [overrideInstructorId, setOverrideInstructorId] = useState(instructors[0]?.id || 'inst-1');
  const [overrideDate, setOverrideDate] = useState(defaultDate || new Date().toISOString().slice(0, 10));
  const [overrideTime, setOverrideTime] = useState('10:00');
  const [overrideDuration, setOverrideDuration] = useState(2);
  const [overrideMode, setOverrideMode] = useState<'open' | 'closed'>('open');
  const [overrideNote, setOverrideNote] = useState('');
  const [busyOverride, setBusyOverride] = useState(false);

  const loadConfig = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(getApiUrl('/api/scheduling/config'));
      if (!res.ok) return;
      const { data } = await readJsonSafe<SchedulingConfigResponse>(res);
      if (!data) return;
      setConfig(data);
      setEarliestStartTime(data.earliestStartTime);
      setLatestFinishTime(data.latestFinishTime);
      setAdvanceNoticeDays(data.advanceNoticeDays);
      setAutoReleaseShortNotice(data.autoReleaseShortNoticeEmptySlots);
      setShowPreferredTimeSlot(data.showPreferredTimeSlot === true);
      if (!newBlockedDate && data.todayUk) {
        setNewBlockedDate(data.todayUk);
      }
      if (!defaultDate && data.todayUk) {
        setOverrideDate(data.todayUk);
      }
    } finally {
      setLoading(false);
    }
  }, [defaultDate, newBlockedDate]);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  async function handleSaveRules(e: React.FormEvent) {
    e.preventDefault();
    if (!staffToken) return;
    setSavingRules(true);
    setFeedback(null);
    try {
      const res = await fetch(getApiUrl('/api/scheduling/config'), {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${staffToken}`,
        },
        body: JSON.stringify({
          earliestStartTime,
          latestFinishTime,
          advanceNoticeDays,
          autoReleaseShortNoticeEmptySlots: autoReleaseShortNotice,
          showPreferredTimeSlot,
        }),
      });
      if (res.status === 401) {
        onAuthExpired?.();
        setFeedback({ type: 'err', text: 'Your staff session expired. Please unlock the portal again.' });
        return;
      }
      const { data, text } = await readJsonSafe<{ standardBookingStartsDate?: string; error?: string }>(res);
      if (!res.ok) {
        setFeedback({
          type: 'err',
          text: extractResponseError(res, data, text, 'Could not update working hours and rules.'),
        });
        return;
      }
      setFeedback({
        type: 'ok',
        text: `Saved! Hours ${earliestStartTime}–${latestFinishTime}, rolling ${advanceNoticeDays}-day notice (standard bookings from ${data?.standardBookingStartsDate || ''}). Preferred time slot in checkout: ${showPreferredTimeSlot ? 'ON' : 'OFF'}.`,
      });
      await loadConfig();
      onConfigChanged?.();
    } catch {
      setFeedback({ type: 'err', text: 'Unable to reach server.' });
    } finally {
      setSavingRules(false);
    }
  }

  async function handleBlockDate(e: React.FormEvent) {
    e.preventDefault();
    if (!staffToken || !newBlockedDate) return;
    setFeedback(null);
    try {
      const res = await fetch(getApiUrl('/api/diary/blocked-dates'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${staffToken}`,
        },
        body: JSON.stringify({ date: newBlockedDate }),
      });
      if (res.status === 401) {
        onAuthExpired?.();
        setFeedback({ type: 'err', text: 'Your staff session expired. Please unlock the portal again.' });
        return;
      }
      const { data, text } = await readJsonSafe<{ error?: string }>(res);
      if (!res.ok) {
        setFeedback({
          type: 'err',
          text: extractResponseError(res, data, text, 'Could not block date.'),
        });
        return;
      }
      setFeedback({ type: 'ok', text: `Blocked ${newBlockedDate} for all online bookings.` });
      await loadConfig();
      onConfigChanged?.();
    } catch {
      setFeedback({ type: 'err', text: 'Unable to reach server.' });
    }
  }

  async function handleUnblockDate(date: string) {
    if (!staffToken) return;
    setFeedback(null);
    const res = await fetch(getApiUrl(`/api/diary/blocked-dates/${encodeURIComponent(date)}`), {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${staffToken}` },
    });
    if (res.status === 401) {
      onAuthExpired?.();
      setFeedback({ type: 'err', text: 'Your staff session expired. Please unlock the portal again.' });
      return;
    }
    if (res.ok) {
      setFeedback({ type: 'ok', text: `Unblocked ${date}.` });
      await loadConfig();
      onConfigChanged?.();
    }
  }

  async function handleCreateOverride(e: React.FormEvent) {
    e.preventDefault();
    if (!staffToken) return;
    setBusyOverride(true);
    setFeedback(null);
    try {
      const res = await fetch(getApiUrl('/api/diary/slot-overrides'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${staffToken}`,
        },
        body: JSON.stringify({
          instructorId: overrideInstructorId,
          date: overrideDate,
          time: overrideTime,
          durationHours: overrideDuration,
          mode: overrideMode,
          note: overrideNote.trim() || undefined,
        }),
      });
      if (res.status === 401) {
        onAuthExpired?.();
        setFeedback({ type: 'err', text: 'Your staff session expired. Please unlock the portal again.' });
        return;
      }
      const { data, text } = await readJsonSafe<{ error?: string }>(res);
      if (!res.ok) {
        setFeedback({
          type: 'err',
          text: extractResponseError(res, data, text, 'Could not save slot override.'),
        });
        return;
      }
      setOverrideNote('');
      setFeedback({
        type: 'ok',
        text:
          overrideMode === 'open'
            ? `Released ${overrideDate} ${overrideTime} (${overrideDuration}h) for short-notice booking.`
            : `Closed ${overrideDate} ${overrideTime} (${overrideDuration}h).`,
      });
      await loadConfig();
      onConfigChanged?.();
    } catch {
      setFeedback({ type: 'err', text: 'Unable to reach server.' });
    } finally {
      setBusyOverride(false);
    }
  }

  async function handleDeleteOverride(id: string) {
    if (!staffToken) return;
    const res = await fetch(getApiUrl(`/api/diary/slot-overrides/${encodeURIComponent(id)}`), {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${staffToken}` },
    });
    if (res.ok) {
      setFeedback({ type: 'ok', text: 'Slot override removed.' });
      await loadConfig();
      onConfigChanged?.();
    }
  }

  const instructorMap = new Map(instructors.map((i) => [i.id, i.name]));

  return (
    <section
      aria-label="Booking availability rules and working hours"
      className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs"
    >
      <div className="px-5 py-4 bg-[#0A1B4D] text-white flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#F2C144] flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5" aria-hidden="true" />
            Availability Rules &amp; Summer Working Hours
          </p>
          <h2 className="text-base font-bold mt-0.5">
            Rolling {advanceNoticeDays}-Day Window · {earliestStartTime}–{latestFinishTime} (Europe/London)
          </h2>
        </div>
        {config && (
          <div className="text-xs font-mono bg-white/10 border border-white/20 rounded-lg px-3 py-1.5">
            Today (UK): <span className="text-[#F2C144]">{config.todayUk}</span> · Standard starts:{' '}
            <span className="text-emerald-300">{config.standardBookingStartsDate}</span>
          </div>
        )}
      </div>

      <div className="p-5 space-y-6">
        {feedback && (
          <div
            className={`px-3.5 py-2.5 rounded-lg text-xs font-medium border flex items-center gap-2 ${
              feedback.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-rose-50 border-rose-200 text-rose-900'
            }`}
          >
            {feedback.type === 'ok' && <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />}
            <span>{feedback.text}</span>
          </div>
        )}

        {/* Working Hours & Rolling 7-Day Rule */}
        <form onSubmit={handleSaveRules} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Earliest lesson start
              </label>
              <input
                type="time"
                value={earliestStartTime}
                onChange={(e) => setEarliestStartTime(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Latest lesson finish
              </label>
              <input
                type="time"
                value={latestFinishTime}
                onChange={(e) => setLatestFinishTime(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Advance notice (rolling days)
              </label>
              <input
                type="number"
                min={0}
                max={30}
                value={advanceNoticeDays}
                onChange={(e) => setAdvanceNoticeDays(Math.max(0, Math.min(30, Number(e.target.value) || 0)))}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="flex flex-col gap-3 rounded-lg bg-[#F7F8FB] border border-slate-200 px-3.5 py-3 text-xs text-slate-700">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={showPreferredTimeSlot}
                onChange={(e) => setShowPreferredTimeSlot(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300"
              />
              <span>
                <strong className="text-slate-900">
                  Show &ldquo;Preferred start time&rdquo; dropdown in checkout ({showPreferredTimeSlot ? 'ON' : 'OFF'}):
                </strong>{' '}
                Keep OFF so learners cannot pick times when your diary is already booked — they submit their preferred date and you confirm the exact time after checking your diary (or they use the live booking portal).
              </span>
            </label>
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200/80">
              <label className="flex items-start gap-2.5 cursor-pointer flex-1 min-w-[240px]">
                <input
                  type="checkbox"
                  checked={autoReleaseShortNotice}
                  onChange={(e) => setAutoReleaseShortNotice(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300"
                />
                <span>
                  <strong className="text-slate-900">Allow genuinely empty slots within {advanceNoticeDays} days:</strong>{' '}
                  When ON, unused travel-safe gaps inside the {advanceNoticeDays}-day window appear automatically as short-notice slots. When OFF, only manually released slots below can be booked within {advanceNoticeDays} days.
                </span>
              </label>
              <button
                type="submit"
                disabled={savingRules || !staffToken || loading}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1B43B8] hover:bg-[#153594] disabled:opacity-60 rounded-lg whitespace-nowrap"
              >
                {savingRules && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
                Save Working Hours &amp; Rules
              </button>
            </div>
          </div>

          <p className="text-xs text-slate-600 font-mono">
            Latest start times based on {latestFinishTime} finish: 1h → {calcLatestStart(latestFinishTime, 1)} · 1.5h →{' '}
            {calcLatestStart(latestFinishTime, 1.5)} · 2h → {calcLatestStart(latestFinishTime, 2)} · 2.5h →{' '}
            {calcLatestStart(latestFinishTime, 2.5)} · 3h → {calcLatestStart(latestFinishTime, 3)}
          </p>
        </form>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-4 border-t border-slate-200">
          {/* Blocked Full Dates */}
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <CalendarOff className="w-4 h-4 text-rose-700" aria-hidden="true" />
              Manually Blocked Dates
            </h3>
            <form onSubmit={handleBlockDate} className="flex gap-2">
              <input
                type="date"
                aria-label="Date to block"
                value={newBlockedDate}
                onChange={(e) => setNewBlockedDate(e.target.value)}
                className="flex-1 px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
              />
              <button
                type="submit"
                disabled={!staffToken}
                className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                Block Date
              </button>
            </form>
            {config?.blockedDates.length ? (
              <div className="flex flex-wrap gap-2">
                {config.blockedDates.map((d) => (
                  <span
                    key={d}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-rose-50 border border-rose-200 text-xs font-mono text-rose-900"
                  >
                    {d}
                    <button
                      type="button"
                      onClick={() => void handleUnblockDate(d)}
                      aria-label={`Unblock ${d}`}
                      className="text-rose-700 hover:text-rose-950"
                    >
                      <Trash2 className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500">No full dates currently blocked.</p>
            )}
          </div>

          {/* Individual Slot Open/Close Overrides */}
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <Unlock className="w-4 h-4 text-[#1B43B8]" aria-hidden="true" />
              Release Short-Notice Slot or Close Individual Slot
            </h3>
            <form onSubmit={handleCreateOverride} className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              <select
                aria-label="Override instructor"
                value={overrideInstructorId}
                onChange={(e) => setOverrideInstructorId(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {instructors.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name}
                  </option>
                ))}
              </select>
              <input
                type="date"
                aria-label="Override date"
                value={overrideDate}
                onChange={(e) => setOverrideDate(e.target.value)}
                className="px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
              />
              <input
                type="time"
                aria-label="Override start time"
                value={overrideTime}
                onChange={(e) => setOverrideTime(e.target.value)}
                className="px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
              />
              <select
                aria-label="Override duration"
                value={overrideDuration}
                onChange={(e) => setOverrideDuration(Number(e.target.value))}
                className="px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white"
              >
                <option value={1}>1h</option>
                <option value={1.5}>1.5h</option>
                <option value={2}>2h</option>
                <option value={2.5}>2.5h</option>
                <option value={3}>3h</option>
              </select>
              <select
                aria-label="Override mode"
                value={overrideMode}
                onChange={(e) => setOverrideMode(e.target.value as 'open' | 'closed')}
                className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="open">Release / Open slot</option>
                <option value="closed">Close / Block slot</option>
              </select>
              <button
                type="submit"
                disabled={busyOverride || !staffToken}
                className="inline-flex items-center justify-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#1B43B8] hover:bg-[#153594] disabled:opacity-60 rounded-lg"
              >
                {busyOverride && <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />}
                Apply
              </button>
              <input
                type="text"
                placeholder="Optional note (e.g. Cancelled gap released)"
                value={overrideNote}
                onChange={(e) => setOverrideNote(e.target.value)}
                className="col-span-2 sm:col-span-3 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
              />
            </form>

            {config?.slotOverrides.length ? (
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden">
                {config.slotOverrides.map((ovr) => (
                  <div key={ovr.id} className="px-3 py-2 flex items-center justify-between gap-2 text-xs bg-[#F7F8FB]">
                    <div className="min-w-0">
                      <span
                        className={`inline-flex items-center gap-1 font-semibold mr-2 ${
                          ovr.mode === 'open' ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {ovr.mode === 'open' ? (
                          <Unlock className="w-3 h-3" aria-hidden="true" />
                        ) : (
                          <Lock className="w-3 h-3" aria-hidden="true" />
                        )}
                        {ovr.mode === 'open' ? 'OPEN' : 'CLOSED'}
                      </span>
                      <span className="font-mono text-slate-900">
                        {ovr.date} {ovr.time} ({ovr.durationHours}h)
                      </span>{' '}
                      <span className="text-slate-600">· {instructorMap.get(ovr.instructorId) || ovr.instructorId}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDeleteOverride(ovr.id)}
                      aria-label={`Remove override ${ovr.date} ${ovr.time}`}
                      className="text-slate-500 hover:text-rose-700 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500">No individual slot overrides active.</p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
