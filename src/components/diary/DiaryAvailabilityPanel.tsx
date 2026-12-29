import { useState } from 'react';
import { CalendarOff, Loader2, Lock, Plus, Trash2, Unlock } from 'lucide-react';
import type { DiaryBlockedDate, DiarySlotOverride } from '../../types/diarySystem';
import { LESSON_DURATION_OPTIONS } from '../../types/diarySystem';

interface DiaryAvailabilityPanelProps {
  instructorId: string;
  instructorName: string;
  defaultDate: string;
  blockedDates: DiaryBlockedDate[];
  slotOverrides: DiarySlotOverride[];
  onBlockDate: (date: string, reason: string) => Promise<void>;
  onUnblockDate: (id: string) => Promise<void>;
  onCreateOverride: (input: Omit<DiarySlotOverride, 'id'>) => Promise<void>;
  onDeleteOverride: (id: string) => Promise<void>;
}

export function DiaryAvailabilityPanel({
  instructorId,
  instructorName,
  defaultDate,
  blockedDates,
  slotOverrides,
  onBlockDate,
  onUnblockDate,
  onCreateOverride,
  onDeleteOverride,
}: DiaryAvailabilityPanelProps) {
  const [blockDate, setBlockDate] = useState(defaultDate);
  const [blockReason, setBlockReason] = useState('');
  const [busyBlock, setBusyBlock] = useState(false);

  const [overrideDate, setOverrideDate] = useState(defaultDate);
  const [overrideTime, setOverrideTime] = useState('10:00');
  const [overrideDuration, setOverrideDuration] = useState<number>(2);
  const [overrideMode, setOverrideMode] = useState<'open' | 'closed'>('open');
  const [overrideNote, setOverrideNote] = useState('');
  const [busyOverride, setBusyOverride] = useState(false);

  const scopedBlocks = blockedDates.filter((b) => b.instructorId === instructorId);
  const scopedOverrides = slotOverrides.filter((o) => o.instructorId === instructorId);

  async function handleAddBlock(e: React.FormEvent) {
    e.preventDefault();
    if (!blockDate) return;
    setBusyBlock(true);
    try {
      await onBlockDate(blockDate, blockReason.trim() || 'Unavailable');
      setBlockReason('');
    } finally {
      setBusyBlock(false);
    }
  }

  async function handleAddOverride(e: React.FormEvent) {
    e.preventDefault();
    if (!overrideDate || !overrideTime) return;
    setBusyOverride(true);
    try {
      await onCreateOverride({
        instructorId,
        date: overrideDate,
        time: overrideTime,
        durationHours: overrideDuration,
        mode: overrideMode,
        note: overrideNote.trim(),
      });
      setOverrideNote('');
    } finally {
      setBusyOverride(false);
    }
  }

  return (
    <section className="bg-white border border-sky-200 rounded-2xl p-4 sm:p-5 shadow-xs space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
        <div>
          <h2 className="text-sm sm:text-base font-bold text-slate-900">
            Availability Controls
          </h2>
          <p className="text-xs text-slate-600">
            Scoped to <span className="font-semibold text-sky-800">{instructorName}</span>
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Manually Blocked Dates */}
        <div className="space-y-3">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
            <CalendarOff className="w-4 h-4 text-rose-600" aria-hidden="true" />
            Manually Blocked Dates
          </h3>
          <form onSubmit={handleAddBlock} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <input
              type="date"
              aria-label="Date to block"
              value={blockDate}
              onChange={(e) => setBlockDate(e.target.value)}
              className="sm:col-span-5 px-3 py-2 text-xs font-mono border border-slate-300 rounded-xl"
            />
            <input
              type="text"
              placeholder="Reason (optional)"
              value={blockReason}
              onChange={(e) => setBlockReason(e.target.value)}
              className="sm:col-span-4 px-3 py-2 text-xs border border-slate-300 rounded-xl"
            />
            <button
              type="submit"
              disabled={busyBlock}
              className="sm:col-span-3 inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-xl whitespace-nowrap"
            >
              {busyBlock ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
              Block Date
            </button>
          </form>

          {scopedBlocks.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {scopedBlocks.map((b) => (
                <span
                  key={b.id}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-900"
                >
                  <span className="font-mono font-semibold">{b.date}</span>
                  {b.reason && <span className="text-rose-700/80">· {b.reason}</span>}
                  <button
                    type="button"
                    onClick={() => void onUnblockDate(b.id)}
                    aria-label={`Remove blocked date ${b.date}`}
                    className="text-rose-600 hover:text-rose-900 ml-0.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </span>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-500">No full dates currently blocked.</p>
          )}
        </div>

        {/* Release Short-Notice Slot / Close Individual Slot */}
        <div className="space-y-3">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
            <Unlock className="w-4 h-4 text-sky-600" aria-hidden="true" />
            Release Short-Notice Slot / Close Individual Slot
          </h3>
          <form onSubmit={handleAddOverride} className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <input
              type="date"
              aria-label="Override date"
              value={overrideDate}
              onChange={(e) => setOverrideDate(e.target.value)}
              className="px-2.5 py-2 text-xs font-mono border border-slate-300 rounded-xl"
            />
            <input
              type="time"
              aria-label="Override start time"
              value={overrideTime}
              onChange={(e) => setOverrideTime(e.target.value)}
              className="px-2.5 py-2 text-xs font-mono border border-slate-300 rounded-xl"
            />
            <select
              aria-label="Override duration"
              value={overrideDuration}
              onChange={(e) => setOverrideDuration(Number(e.target.value))}
              className="px-2.5 py-2 text-xs font-mono bg-white border border-slate-300 rounded-xl"
            >
              {LESSON_DURATION_OPTIONS.map((d) => (
                <option key={d} value={d}>
                  {d}h
                </option>
              ))}
            </select>
            <select
              aria-label="Override mode"
              value={overrideMode}
              onChange={(e) => setOverrideMode(e.target.value as 'open' | 'closed')}
              className="px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-xl"
            >
              <option value="open">Release / Open</option>
              <option value="closed">Close / Block</option>
            </select>
            <input
              type="text"
              placeholder="Optional note (e.g. Cancelled gap released)"
              value={overrideNote}
              onChange={(e) => setOverrideNote(e.target.value)}
              className="col-span-2 sm:col-span-3 px-3 py-2 text-xs border border-slate-300 rounded-xl"
            />
            <button
              type="submit"
              disabled={busyOverride}
              className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-60 rounded-xl"
            >
              {busyOverride && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Apply
            </button>
          </form>

          {scopedOverrides.length > 0 ? (
            <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
              {scopedOverrides.map((ovr) => (
                <div
                  key={ovr.id}
                  className="px-3 py-2 flex items-center justify-between gap-2 text-xs bg-sky-50/40"
                >
                  <div className="min-w-0 truncate">
                    <span
                      className={`inline-flex items-center gap-1 font-bold mr-2 ${
                        ovr.mode === 'open' ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {ovr.mode === 'open' ? (
                        <Unlock className="w-3 h-3" />
                      ) : (
                        <Lock className="w-3 h-3" />
                      )}
                      {ovr.mode === 'open' ? 'OPEN' : 'CLOSED'}
                    </span>
                    <span className="font-mono text-slate-900">
                      {ovr.date} {ovr.time} ({ovr.durationHours}h)
                    </span>
                    {ovr.note && <span className="text-slate-600"> · {ovr.note}</span>}
                  </div>
                  <button
                    type="button"
                    onClick={() => void onDeleteOverride(ovr.id)}
                    aria-label={`Remove slot override ${ovr.date} ${ovr.time}`}
                    className="text-slate-400 hover:text-rose-700 shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-500">No individual slot overrides active.</p>
          )}
        </div>
      </div>
    </section>
  );
}
