import { useState } from 'react';
import { BellRing, Check, Loader2, MapPin, Plus } from 'lucide-react';
import type { Instructor, LessonSlot, Student, TransmissionType, WorkspaceView } from '../types';
import { sanitizeInput } from '../lib/sanitize';
import { WorkspaceShell } from './WorkspaceShell';

interface InstructorDiaryProps {
  onNavigate: (view: WorkspaceView) => void;
  onLockStaff: () => void;
  unreadCount: number;
  onOpenNotifications: () => void;
  instructors: Instructor[];
  students: Student[];
  lessons: LessonSlot[];
  onAddLesson: (lesson: Omit<LessonSlot, 'id'>) => void;
  onUpdateLesson: (id: string, patch: Partial<LessonSlot>) => void;
  onDispatchAlert: (lesson: LessonSlot, student: Student, instructor: Instructor) => void;
  onApplyLessonRecap: (lessonId: string, studentId: string, recapText: string, readinessDelta: number) => void;
  staffToken?: string | null;
}

interface GeneratedRecap {
  headline: string;
  recapMessage: string;
  takeaways: string[];
  nextFocus: string;
  readinessChange: number;
}

export function InstructorDiary({
  onNavigate,
  onLockStaff,
  unreadCount,
  onOpenNotifications,
  instructors,
  students,
  lessons,
  onAddLesson,
  onUpdateLesson,
  onDispatchAlert,
  onApplyLessonRecap,
  staffToken,
}: InstructorDiaryProps) {
  const [selectedInstructorId, setSelectedInstructorId] = useState<string>('all');
  const [activeLessonId, setActiveLessonId] = useState<string>(lessons[0]?.id || '');
  const [notes, setNotes] = useState(
    'Confident pull-away and mirror checks along Earlsdon Street. Managed Coventry Ring Road exits smoothly; needs slightly earlier speed reduction entering tight residential bends.'
  );
  const [loadingRecap, setLoadingRecap] = useState(false);
  const [recapError, setRecapError] = useState<string | null>(null);
  const [generatedRecap, setGeneratedRecap] = useState<GeneratedRecap | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  // Add slot state
  const [showAddSlot, setShowAddSlot] = useState(false);
  const [newTime, setNewTime] = useState('17:30');
  const [newDuration, setNewDuration] = useState(2);
  const [newStudentId, setNewStudentId] = useState(students[0]?.id || 'stu-1');
  const [newInstructorId, setNewInstructorId] = useState(instructors[0]?.id || 'inst-1');
  const [newAddress, setNewAddress] = useState('');
  const [newTopic, setNewTopic] = useState('');
  const [slotConflictError, setSlotConflictError] = useState<string | null>(null);

  const studentMap = new Map(students.map((s) => [s.id, s]));
  const instructorMap = new Map(instructors.map((i) => [i.id, i]));

  const visibleLessons = lessons
    .filter((l) => selectedInstructorId === 'all' || l.instructorId === selectedInstructorId)
    .sort((a, b) => a.time.localeCompare(b.time));

  const activeLesson =
    lessons.find((l) => l.id === activeLessonId) || visibleLessons[0] || lessons[0];
  const activeStudent = activeLesson ? studentMap.get(activeLesson.studentId) : undefined;

  async function handleComposeRecap(e: React.FormEvent) {
    e.preventDefault();
    if (!activeLesson || !activeStudent) return;
    setRecapError(null);
    setSavedNotice(false);
    setLoadingRecap(true);
    try {
      const res = await fetch('/api/ai/lesson-coach', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studentName: activeStudent.name,
          notes: sanitizeInput(notes, 1000),
          currentReadiness: activeStudent.readinessScore,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not generate lesson recap.');
      setGeneratedRecap(data);
    } catch (err) {
      setRecapError(err instanceof Error ? err.message : 'Unable to reach AI Lesson Coach.');
    } finally {
      setLoadingRecap(false);
    }
  }

  function handleSaveRecap() {
    if (!activeLesson || !activeStudent || !generatedRecap) return;
    const summary = `${generatedRecap.headline}: ${generatedRecap.recapMessage} Next focus: ${generatedRecap.nextFocus}`;
    onApplyLessonRecap(
      activeLesson.id,
      activeStudent.id,
      summary,
      Math.max(0, Math.min(10, Number(generatedRecap.readinessChange) || 0))
    );
    setSavedNotice(true);
  }

  async function handleCreateSlot(e: React.FormEvent) {
    e.preventDefault();
    const stu = studentMap.get(newStudentId);
    const addr = sanitizeInput(newAddress, 120).trim();
    if (!stu || !addr) return;
    setSlotConflictError(null);
    const focusTopic = sanitizeInput(newTopic, 140).trim() || 'Core syllabus manoeuvres';

    if (staffToken) {
      try {
        const res = await fetch('/api/diary/lessons', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${staffToken}`,
          },
          body: JSON.stringify({
            date: '2026-12-12',
            time: newTime,
            durationHours: newDuration,
            studentId: stu.id,
            instructorId: newInstructorId,
            pickupAddress: addr,
            postcode: stu.postcode,
            transmission: stu.transmission as TransmissionType,
            focusTopic,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setSlotConflictError(data.error || 'Schedule conflict detected for that instructor.');
          return;
        }
      } catch {
        setSlotConflictError('Unable to verify slot availability with backend diary.');
        return;
      }
    }

    onAddLesson({
      date: '2026-12-12',
      time: newTime,
      durationHours: newDuration,
      studentId: stu.id,
      instructorId: newInstructorId,
      pickupAddress: addr,
      postcode: stu.postcode,
      transmission: stu.transmission as TransmissionType,
      focusTopic,
      mockTestDaysAway: null,
      status: 'Scheduled',
      dispatchSent: false,
    });
    setNewAddress('');
    setNewTopic('');
    setShowAddSlot(false);
  }

  return (
    <WorkspaceShell
      activeView="diary"
      breadcrumb="Instructor Diary / Saturday 12 Dec 2026"
      unreadCount={unreadCount}
      onNavigate={onNavigate}
      onLockStaff={onLockStaff}
      onOpenNotifications={onOpenNotifications}
      headerAction={
        <button
          type="button"
          onClick={() => setShowAddSlot((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium text-white bg-[#1B43B8] hover:bg-[#153594] rounded-lg whitespace-nowrap"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          Add Slot
        </button>
      }
    >
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Instructor Diary &amp; Schedule
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Manage daily pickups, trigger en-route push dispatch alerts, monitor mock test countdowns, and send AI lesson recaps.
            </p>
          </div>
          <select
            aria-label="Filter diary by instructor"
            value={selectedInstructorId}
            onChange={(e) => setSelectedInstructorId(e.target.value)}
            className="px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg self-start sm:self-auto"
          >
            <option value="all">All instructors ({lessons.length} slots)</option>
            {instructors.map((inst) => (
              <option key={inst.id} value={inst.id}>
                {inst.name} ({inst.vehicleReg})
              </option>
            ))}
          </select>
        </div>

        {showAddSlot && (
          <form
            onSubmit={handleCreateSlot}
            className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
          >
            <select
              value={newStudentId}
              onChange={(e) => setNewStudentId(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
            >
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.postcode})
                </option>
              ))}
            </select>
            <select
              value={newInstructorId}
              onChange={(e) => setNewInstructorId(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
            >
              {instructors.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="time"
                value={newTime}
                onChange={(e) => setNewTime(e.target.value)}
                className="px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
              <select
                value={newDuration}
                onChange={(e) => setNewDuration(Number(e.target.value))}
                className="px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              >
                <option value={1}>1h</option>
                <option value={1.5}>1.5h</option>
                <option value={2}>2h</option>
                <option value={3}>3h</option>
              </select>
            </div>
            <input
              type="text"
              required
              placeholder="Pickup street address"
              value={newAddress}
              onChange={(e) => setNewAddress(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
            <input
              type="text"
              placeholder="Lesson focus topic"
              value={newTopic}
              onChange={(e) => setNewTopic(e.target.value)}
              className="sm:col-span-2 px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
            {slotConflictError && (
              <p className="sm:col-span-2 lg:col-span-3 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                {slotConflictError}
              </p>
            )}
            <div className="sm:col-span-2 lg:col-span-3 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddSlot(false)}
                className="px-4 py-2 text-sm text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-sm font-medium text-white bg-[#1B43B8] hover:bg-[#153594] rounded-lg"
              >
                Add to Timeline
              </button>
            </div>
          </form>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Daily Timeline */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
            {visibleLessons.map((lesson) => {
              const student = studentMap.get(lesson.studentId);
              const instructor = instructorMap.get(lesson.instructorId);
              const isSelected = activeLesson?.id === lesson.id;
              return (
                <div
                  key={lesson.id}
                  onClick={() => {
                    setActiveLessonId(lesson.id);
                    setGeneratedRecap(null);
                    setSavedNotice(false);
                  }}
                  className={`p-5 cursor-pointer transition-colors ${
                    isSelected ? 'bg-[#EEF2FC]/60' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div className="flex items-baseline gap-3">
                      <span className="font-mono text-base font-semibold tabular-nums text-[#0F276F]">
                        {lesson.time}
                      </span>
                      <span className="text-xs font-mono text-slate-500 tabular-nums">
                        {lesson.durationHours}h · {lesson.transmission}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 text-xs">
                      {lesson.mockTestDaysAway !== null && (
                        <span className="font-mono font-medium text-[#B47100] tabular-nums">
                          DVLA mock in {lesson.mockTestDaysAway}d
                        </span>
                      )}
                      <select
                        aria-label={`Lesson status for ${student?.name || 'learner'}`}
                        value={lesson.status}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) =>
                          onUpdateLesson(lesson.id, {
                            status: e.target.value as LessonSlot['status'],
                          })
                        }
                        className="text-xs bg-white border border-slate-200 rounded-md px-2 py-1 font-medium text-slate-800"
                      >
                        <option value="Scheduled">Scheduled</option>
                        <option value="En Route">En Route</option>
                        <option value="Completed">Completed</option>
                      </select>
                    </div>
                  </div>

                  <p className="text-base font-semibold text-slate-900 mt-2">
                    {student?.name || 'Learner'}{' '}
                    <span className="text-xs font-mono font-normal text-slate-500 tabular-nums">
                      (Readiness {student?.readinessScore ?? 0}%)
                    </span>
                  </p>
                  <p className="text-sm text-slate-600 mt-0.5 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                    <span>
                      {lesson.pickupAddress}, <span className="font-mono text-xs">{lesson.postcode}</span>
                    </span>
                  </p>
                  <p className="text-xs text-slate-500 mt-1.5">
                    Instructor: <span className="text-slate-800 font-medium">{instructor?.name}</span> ·{' '}
                    {lesson.focusTopic}
                  </p>

                  <div className="mt-3 pt-3 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (student && instructor) {
                          onDispatchAlert(lesson, student, instructor);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1B43B8] hover:underline whitespace-nowrap"
                    >
                      <BellRing className="w-3.5 h-3.5" aria-hidden="true" />
                      {lesson.dispatchSent ? 'Resend en-route dispatch push' : 'Send en-route dispatch push'}
                    </button>
                    {lesson.lastRecap && (
                      <span className="text-xs text-emerald-700 font-medium">Recap attached</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* AI Lesson Recap Composer */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4 lg:sticky lg:top-24">
            <div>
              <p className="text-xs font-medium text-[#1B43B8]">AI Lesson Recap Composer</p>
              <h2 className="text-lg font-semibold text-slate-900 mt-0.5">
                {activeStudent ? activeStudent.name : 'Select a lesson'}
              </h2>
              {activeLesson && activeStudent && (
                <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                  {activeLesson.time} · {activeLesson.durationHours}h · Current readiness{' '}
                  {activeStudent.readinessScore}%
                </p>
              )}
            </div>

            <form onSubmit={handleComposeRecap} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Quick instructor notes
                </label>
                <textarea
                  rows={4}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg leading-relaxed"
                />
              </div>
              <button
                type="submit"
                disabled={loadingRecap || !activeStudent}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-medium text-white bg-[#1B43B8] hover:bg-[#153594] disabled:opacity-60 rounded-lg transition-colors"
              >
                {loadingRecap && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                {loadingRecap ? 'Composing learner recap…' : 'Generate AI Lesson Recap'}
              </button>
              {recapError && <p className="text-xs text-red-700">{recapError}</p>}
            </form>

            {generatedRecap && (
              <div className="pt-4 border-t border-slate-200 space-y-3 text-sm">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="font-semibold text-slate-900">{generatedRecap.headline}</p>
                  <span className="text-xs font-mono font-semibold text-emerald-700 tabular-nums shrink-0">
                    +{generatedRecap.readinessChange}% readiness
                  </span>
                </div>
                <p className="text-slate-700 leading-relaxed">{generatedRecap.recapMessage}</p>
                <ul className="list-disc pl-4 space-y-1 text-xs text-slate-700">
                  {generatedRecap.takeaways.map((t, idx) => (
                    <li key={idx}>{t}</li>
                  ))}
                </ul>
                <p className="text-xs text-slate-600">
                  Next lesson focus: <span className="font-medium text-slate-900">{generatedRecap.nextFocus}</span>
                </p>
                <button
                  type="button"
                  onClick={handleSaveRecap}
                  disabled={savedNotice}
                  className="w-full inline-flex items-center justify-center gap-2 py-2 px-4 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-75 rounded-lg transition-colors"
                >
                  {savedNotice && <Check className="w-4 h-4" aria-hidden="true" />}
                  {savedNotice ? 'Saved & Readiness Updated' : 'Save Recap & Update Readiness'}
                </button>
              </div>
            )}

            {activeLesson?.lastRecap && !generatedRecap && (
              <div className="pt-4 border-t border-slate-200 text-xs text-slate-600 space-y-1">
                <p className="font-medium text-slate-900">Most recent saved recap</p>
                <p className="leading-relaxed">{activeLesson.lastRecap}</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </WorkspaceShell>
  );
}
