import { useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  Loader2,
  MessageCircle,
  Repeat,
  Sparkles,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { getApiUrl } from '../../lib/portalConfig';
import { sanitizeInput } from '../../lib/sanitize';
import {
  LESSON_DURATION_OPTIONS,
  LESSON_GRADING_OPTIONS,
  LESSON_STATUS_DROPDOWN,
  LESSON_TYPE_OPTIONS,
  type DiaryLearner,
  type DiaryLesson,
  type DiaryLessonGrading,
  type DiaryLessonStatus,
} from '../../types/diarySystem';

interface LessonCompleteModalProps {
  lesson: DiaryLesson;
  learner?: DiaryLearner;
  instructorName: string;
  isAdmin: boolean;
  onClose: () => void;
  onSaveLesson: (params: {
    lessonId: string;
    patch: Partial<DiaryLesson>;
    eventType: 'completed' | 'amended' | 'cancelled' | 'no_show' | 'booked';
    rebookAfter?: boolean;
  }) => Promise<{ whatsappUrl?: string; emailMessage?: string } | void>;
  onDeleteLesson?: (lessonId: string) => Promise<void>;
}

export function LessonCompleteModal({
  lesson,
  learner,
  instructorName,
  isAdmin,
  onClose,
  onSaveLesson,
  onDeleteLesson,
}: LessonCompleteModalProps) {
  const [status, setStatus] = useState<DiaryLessonStatus>(lesson.status);
  const [lessonType, setLessonType] = useState<string>(lesson.lessonType || LESSON_TYPE_OPTIONS[0]);
  const [grading, setGrading] = useState<DiaryLessonGrading>(lesson.grading || 'Guided');
  const [comment, setComment] = useState<string>(lesson.aiRecap || lesson.notes || '');

  // Amend Date/Time inline section
  const [showAmend, setShowAmend] = useState(false);
  const [amendDate, setAmendDate] = useState(lesson.date);
  const [amendTime, setAmendTime] = useState(lesson.time);
  const [amendDuration, setAmendDuration] = useState<number>(lesson.durationHours);

  // AI Lesson Recap state
  const [generatingAi, setGeneratingAi] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  // Save & confirmation state
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [postResult, setPostResult] = useState<{
    message: string;
    whatsappUrl?: string;
  } | null>(null);

  async function handleGenerateAiRecap() {
    setAiError(null);
    setGeneratingAi(true);
    try {
      const roughNotes =
        sanitizeInput(comment, 1200).trim() ||
        `Worked on ${lessonType}. Progress grading: ${grading}. Steady improvement during the lesson.`;
      const res = await fetch(getApiUrl('/api/ai/lesson-coach'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studentName: learner?.fullName || lesson.learnerName || 'Learner',
          notes: `${roughNotes}\nLesson Type: ${lessonType}\nDVSA Progress Grading: ${grading}`,
          currentReadiness:
            grading === 'Independent' ? 85 : grading === 'Prompted' ? 65 : grading === 'Guided' ? 45 : 25,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error((data as { error?: string }).error || 'Could not generate AI lesson recap.');
      }
      const typed = data as {
        headline?: string;
        recapMessage?: string;
        takeaways?: string[];
        nextFocus?: string;
      };
      const parts = [
        typed.headline ? `${typed.headline}` : '',
        typed.recapMessage || '',
        typed.takeaways?.length ? `Key wins:\n• ${typed.takeaways.join('\n• ')}` : '',
        typed.nextFocus ? `Next lesson focus: ${typed.nextFocus}` : '',
      ].filter(Boolean);
      setComment(parts.join('\n\n'));
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to reach AI Lesson Recap service.');
    } finally {
      setGeneratingAi(false);
    }
  }

  async function handleMarkCompleted(rebookAfter = false) {
    setBusyAction(rebookAfter ? 'rebook' : 'complete');
    try {
      const nextStatus: DiaryLessonStatus = rebookAfter
        ? status === 'booked'
          ? 'completed'
          : status
        : 'completed';
      const eventMap: Record<DiaryLessonStatus, 'completed' | 'cancelled' | 'no_show' | 'booked'> = {
        completed: 'completed',
        cancelled: 'cancelled',
        no_show: 'no_show',
        booked: 'booked',
      };
      const eventType = eventMap[nextStatus];
      const result = await onSaveLesson({
        lessonId: lesson.id,
        patch: {
          status: nextStatus,
          lessonType,
          grading,
          notes: comment.trim(),
          aiRecap: comment.trim() || null,
        },
        eventType,
        rebookAfter,
      });
      if (!rebookAfter) {
        setStatus(nextStatus);
        setPostResult({
          message:
            result?.emailMessage ||
            'Lesson saved as completed! Send the recap directly to the learner via WhatsApp below.',
          whatsappUrl: result?.whatsappUrl,
        });
      }
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSaveAmend() {
    setBusyAction('amend');
    try {
      const result = await onSaveLesson({
        lessonId: lesson.id,
        patch: {
          date: amendDate,
          time: amendTime,
          durationHours: amendDuration,
          lessonType,
          grading,
          notes: comment.trim(),
        },
        eventType: 'amended',
      });
      setShowAmend(false);
      setPostResult({
        message: result?.emailMessage || 'Lesson date/time updated and learner notification prepared.',
        whatsappUrl: result?.whatsappUrl,
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleConfirmCancel() {
    setBusyAction('cancel');
    try {
      const result = await onSaveLesson({
        lessonId: lesson.id,
        patch: {
          status: 'cancelled',
          notes: comment.trim(),
        },
        eventType: 'cancelled',
      });
      setStatus('cancelled');
      setConfirmCancel(false);
      setPostResult({
        message: result?.emailMessage || 'Lesson cancelled. Notify the learner on WhatsApp below.',
        whatsappUrl: result?.whatsappUrl,
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleConfirmDelete() {
    if (!onDeleteLesson) return;
    setBusyAction('delete');
    try {
      await onDeleteLesson(lesson.id);
      onClose();
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Lesson Complete and Details"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="bg-white w-full sm:max-w-xl sm:rounded-2xl rounded-t-2xl border border-sky-200 shadow-2xl max-h-[94vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-gradient-to-r from-sky-600 to-sky-700 text-white px-5 py-4 flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-sky-100">
              Lesson Record {isAdmin ? `· ${instructorName}` : ''}
            </p>
            <h2 className="text-lg sm:text-xl font-bold truncate mt-0.5">
              {learner?.fullName || lesson.learnerName || 'Learner Lesson'}
            </h2>
            <p className="text-xs text-sky-100 font-mono tabular-nums mt-0.5">
              {lesson.date} · {lesson.time} ({lesson.durationHours}h)
              {lesson.postcode ? ` · ${lesson.postcode}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close lesson modal"
            className="p-1.5 rounded-lg text-sky-100 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          {postResult && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5 space-y-2.5">
              <p className="text-xs sm:text-sm font-medium text-emerald-950">{postResult.message}</p>
              {postResult.whatsappUrl && (
                <a
                  href={postResult.whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-[#1FAF38] hover:bg-[#18912C] rounded-lg transition-colors"
                >
                  <MessageCircle className="w-4 h-4" aria-hidden="true" />
                  Send WhatsApp to Learner
                </a>
              )}
            </div>
          )}

          {/* Status / Type / Grading */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="lc-status" className="block text-xs font-semibold text-slate-700 mb-1">
                Lesson Status
              </label>
              <select
                id="lc-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as DiaryLessonStatus)}
                className="w-full px-3 py-2 text-sm font-semibold bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
              >
                {LESSON_STATUS_DROPDOWN.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="lc-grading" className="block text-xs font-semibold text-slate-700 mb-1">
                Lesson Grading (DVSA Progress)
              </label>
              <select
                id="lc-grading"
                value={grading}
                onChange={(e) => setGrading(e.target.value as DiaryLessonGrading)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
              >
                {LESSON_GRADING_OPTIONS.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="lc-type" className="block text-xs font-semibold text-slate-700 mb-1">
              Lesson Type
            </label>
            <select
              id="lc-type"
              value={lessonType}
              onChange={(e) => setLessonType(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
            >
              {LESSON_TYPE_OPTIONS.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          {/* Comment / Instructor Notes + AI Recap */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
              <label htmlFor="lc-comment" className="text-xs font-semibold text-slate-700">
                Comment / Instructor Notes
              </label>
              <button
                type="button"
                disabled={generatingAi}
                onClick={() => void handleGenerateAiRecap()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-sky-800 bg-sky-50 border border-sky-200 hover:bg-sky-100 disabled:opacity-60 rounded-lg transition-colors"
              >
                {generatingAi ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5 text-sky-600" aria-hidden="true" />
                )}
                {generatingAi ? 'Generating recap…' : 'Generate AI Lesson Recap'}
              </button>
            </div>
            <textarea
              id="lc-comment"
              rows={5}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Write brief rough notes (e.g. good clutch control on hills, needs earlier mirror checks at roundabouts) then click Generate AI Lesson Recap…"
              className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl leading-relaxed focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
            />
            {aiError && <p className="text-xs text-rose-700 mt-1">{aiError}</p>}
          </div>

          {/* Amend Time / Date collapsible editor */}
          {showAmend && (
            <div className="rounded-xl bg-sky-50/80 border border-sky-200 p-4 space-y-3">
              <p className="text-xs font-bold text-sky-900 flex items-center gap-1.5">
                <CalendarClock className="w-4 h-4 text-sky-600" aria-hidden="true" />
                Amend Date, Time or Duration
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="date"
                  aria-label="New lesson date"
                  value={amendDate}
                  onChange={(e) => setAmendDate(e.target.value)}
                  className="px-2.5 py-2 text-xs font-mono bg-white border border-sky-300 rounded-lg"
                />
                <input
                  type="time"
                  aria-label="New lesson start time"
                  value={amendTime}
                  onChange={(e) => setAmendTime(e.target.value)}
                  className="px-2.5 py-2 text-xs font-mono bg-white border border-sky-300 rounded-lg"
                />
                <select
                  aria-label="New lesson duration"
                  value={amendDuration}
                  onChange={(e) => setAmendDuration(Number(e.target.value))}
                  className="px-2.5 py-2 text-xs font-mono bg-white border border-sky-300 rounded-lg"
                >
                  {LESSON_DURATION_OPTIONS.map((d) => (
                    <option key={d} value={d}>
                      {d}h
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAmend(false)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => void handleSaveAmend()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-60 rounded-lg"
                >
                  {busyAction === 'amend' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Save New Time &amp; Notify Learner
                </button>
              </div>
            </div>
          )}

          {/* Confirmation prompt before cancelling */}
          {confirmCancel && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 p-3.5 space-y-2.5">
              <p className="text-xs font-semibold text-rose-900">
                Cancel this lesson for {learner?.fullName || lesson.learnerName}? The learner will receive a cancellation email (if Resend is active) and WhatsApp link.
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmCancel(false)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700"
                >
                  Keep Lesson
                </button>
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => void handleConfirmCancel()}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg"
                >
                  {busyAction === 'cancel' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Confirm Cancel
                </button>
              </div>
            </div>
          )}

          {confirmDelete && onDeleteLesson && (
            <div className="rounded-xl bg-rose-50 border border-rose-300 p-3.5 space-y-2.5">
              <p className="text-xs font-semibold text-rose-900">
                Permanently delete this lesson slot from the diary? This cannot be undone.
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700"
                >
                  Keep
                </button>
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => void handleConfirmDelete()}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-lg"
                >
                  Yes, Delete Slot
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer Action Buttons */}
        <div className="px-5 py-4 border-t border-slate-200 bg-slate-50 space-y-2 shrink-0">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleMarkCompleted(false)}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 rounded-xl transition-colors"
            >
              {busyAction === 'complete' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <CheckCircle2 className="w-4 h-4" />
              )}
              Mark completed
            </button>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleMarkCompleted(true)}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-60 rounded-xl transition-colors"
            >
              {busyAction === 'rebook' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Repeat className="w-4 h-4" />
              )}
              Save and Rebook
            </button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowAmend((v) => !v);
                  setConfirmCancel(false);
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-sky-900 bg-white border border-sky-300 hover:bg-sky-50 rounded-lg"
              >
                <CalendarClock className="w-3.5 h-3.5 text-sky-600" />
                Amend Time/Date
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmCancel(true);
                  setShowAmend(false);
                  setConfirmDelete(false);
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-rose-700 bg-white border border-rose-200 hover:bg-rose-50 rounded-lg"
              >
                <XCircle className="w-3.5 h-3.5" />
                Cancel Lesson
              </button>
              {onDeleteLesson && (
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDelete(true);
                    setConfirmCancel(false);
                  }}
                  aria-label="Delete lesson slot"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:text-rose-700 rounded-lg"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 text-xs font-semibold text-slate-700 bg-slate-200/80 hover:bg-slate-200 rounded-lg"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
