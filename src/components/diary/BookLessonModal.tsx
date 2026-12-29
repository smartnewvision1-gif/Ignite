import { useState } from 'react';
import { CalendarPlus, Loader2, MessageCircle, X } from 'lucide-react';
import {
  LESSON_DURATION_OPTIONS,
  type DiaryInstructor,
  type DiaryLearner,
  type DiaryLesson,
} from '../../types/diarySystem';

interface BookLessonModalProps {
  learners: DiaryLearner[];
  instructors: DiaryInstructor[];
  existingLessons: DiaryLesson[];
  isAdmin: boolean;
  defaultInstructorId: string;
  initialLearnerId?: string;
  initialDate: string;
  initialTime?: string;
  onClose: () => void;
  onBookLesson: (input: {
    instructorId: string;
    learnerId: string;
    learnerName: string;
    date: string;
    time: string;
    durationHours: number;
    pickupAddress: string;
    postcode: string;
    notes: string;
  }) => Promise<{ whatsappUrl?: string; emailMessage?: string } | void>;
}

function toMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function BookLessonModal({
  learners,
  instructors,
  existingLessons,
  isAdmin,
  defaultInstructorId,
  initialLearnerId,
  initialDate,
  initialTime = '10:00',
  onClose,
  onBookLesson,
}: BookLessonModalProps) {
  const [instructorId, setInstructorId] = useState(defaultInstructorId);
  const availableLearners = isAdmin
    ? learners
    : learners.filter((l) => l.instructorId === defaultInstructorId);

  const [learnerId, setLearnerId] = useState(
    initialLearnerId || availableLearners[0]?.id || ''
  );
  const [date, setDate] = useState(initialDate);
  const [time, setTime] = useState(initialTime);
  const [durationHours, setDurationHours] = useState<number>(2);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bookedResult, setBookedResult] = useState<{
    message: string;
    whatsappUrl?: string;
  } | null>(null);

  const selectedLearner = learners.find((l) => l.id === learnerId);

  // Warn about overlapping booked lessons for the same instructor
  const startM = toMinutes(time);
  const endM = startM + Math.round(durationHours * 60);
  const conflict = existingLessons.find((l) => {
    if (l.instructorId !== instructorId || l.date !== date || l.status === 'cancelled') return false;
    const ls = toMinutes(l.time);
    const le = ls + Math.round(l.durationHours * 60);
    return startM < le && endM > ls;
  });

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!selectedLearner) {
      setError('Please select a learner (or add one in the Learners tab first).');
      return;
    }
    setSaving(true);
    try {
      const targetInstId = isAdmin ? instructorId : defaultInstructorId;
      const result = await onBookLesson({
        instructorId: targetInstId,
        learnerId: selectedLearner.id,
        learnerName: selectedLearner.fullName,
        date,
        time,
        durationHours,
        pickupAddress: selectedLearner.address,
        postcode: selectedLearner.postcode,
        notes: notes.trim(),
      });
      setBookedResult({
        message:
          result?.emailMessage ||
          `Lesson booked for ${selectedLearner.fullName} on ${date} at ${time}.`,
        whatsappUrl: result?.whatsappUrl,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to book lesson right now.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Add Slot or Book Lesson"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="bg-white w-full sm:max-w-lg sm:rounded-2xl rounded-t-2xl border border-sky-200 shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-gradient-to-r from-sky-600 to-sky-700 text-white px-5 py-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CalendarPlus className="w-5 h-5" aria-hidden="true" />
            <h2 className="text-base sm:text-lg font-bold">Add Slot / Book Lesson</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close booking modal"
            className="p-1.5 rounded-lg text-sky-100 hover:text-white hover:bg-white/10"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-4">
          {bookedResult ? (
            <div className="space-y-4">
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 space-y-3">
                <p className="text-sm font-semibold text-emerald-950">{bookedResult.message}</p>
                {bookedResult.whatsappUrl && (
                  <a
                    href={bookedResult.whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-bold text-white bg-[#1FAF38] hover:bg-[#18912C] rounded-xl"
                  >
                    <MessageCircle className="w-4 h-4" />
                    Send WhatsApp to Learner
                  </a>
                )}
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setBookedResult(null)}
                  className="px-4 py-2 text-xs sm:text-sm font-semibold text-sky-800 bg-sky-50 border border-sky-200 hover:bg-sky-100 rounded-xl"
                >
                  Book Another
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-xl"
                >
                  Done
                </button>
              </div>
            </div>
          ) : (
            <>
              {isAdmin && (
                <div>
                  <label htmlFor="bk-inst" className="block text-xs font-semibold text-slate-700 mb-1">
                    Instructor
                  </label>
                  <select
                    id="bk-inst"
                    value={instructorId}
                    onChange={(e) => setInstructorId(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl"
                  >
                    {instructors.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label htmlFor="bk-learner" className="block text-xs font-semibold text-slate-700 mb-1">
                  Learner
                </label>
                <select
                  id="bk-learner"
                  required
                  value={learnerId}
                  onChange={(e) => setLearnerId(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl"
                >
                  {availableLearners.length === 0 ? (
                    <option value="">No learners found — add a learner first</option>
                  ) : (
                    availableLearners.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.fullName} ({l.postcode || 'No postcode'})
                      </option>
                    ))
                  )}
                </select>
                {selectedLearner && (
                  <p className="text-[11px] text-slate-500 mt-1">
                    Pickup: {selectedLearner.address || 'Address TBC'}, {selectedLearner.postcode} · {selectedLearner.phone}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="bk-date" className="block text-xs font-semibold text-slate-700 mb-1">
                    Date
                  </label>
                  <input
                    id="bk-date"
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label htmlFor="bk-time" className="block text-xs font-semibold text-slate-700 mb-1">
                    Start Time
                  </label>
                  <input
                    id="bk-time"
                    type="time"
                    required
                    value={time}
                    onChange={(e) => setTime(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label htmlFor="bk-duration" className="block text-xs font-semibold text-slate-700 mb-1">
                    Duration
                  </label>
                  <select
                    id="bk-duration"
                    value={durationHours}
                    onChange={(e) => setDurationHours(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-xl"
                  >
                    {LESSON_DURATION_OPTIONS.map((d) => (
                      <option key={d} value={d}>
                        {d}h
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {conflict && (
                <div className="rounded-xl bg-amber-50 border border-amber-300 px-3 py-2 text-xs text-amber-900">
                  <strong>Heads up:</strong> Overlaps with {conflict.learnerName} ({conflict.time}, {conflict.durationHours}h). You can still adjust the time or continue if intentional.
                </div>
              )}

              <div>
                <label htmlFor="bk-notes" className="block text-xs font-semibold text-slate-700 mb-1">
                  Optional Notes
                </label>
                <textarea
                  id="bk-notes"
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Meeting point, lesson focus, or reminder…"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                />
              </div>

              {error && (
                <p className="text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
                  {error}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs sm:text-sm font-medium text-slate-600 hover:text-slate-900"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || availableLearners.length === 0}
                  className="inline-flex items-center gap-1.5 px-5 py-2 text-xs sm:text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-60 rounded-xl transition-colors"
                >
                  {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                  Confirm Booking
                </button>
              </div>
            </>
          )}
        </form>
      </div>
    </div>
  );
}
