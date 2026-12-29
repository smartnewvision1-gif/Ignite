import { useRef, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  CalendarClock,
  Check,
  Edit3,
  Loader2,
  MapPin,
  MessageCircle,
  Phone,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type { Instructor, LessonSlot, Student, TransmissionType, WorkspaceView } from '../types';
import { sanitizeInput } from '../lib/sanitize';
import { SmartSchedulingPanel } from './SmartSchedulingPanel';
import { AvailabilityRulesPanel } from './AvailabilityRulesPanel';
import { DiaryCalendarGrid, getTodayLondonIso } from './DiaryCalendarGrid';
import { WorkspaceShell } from './WorkspaceShell';
import { getApiUrl } from '../lib/portalConfig';

const SUGGESTED_TRAFFIC_DELAY_MESSAGE =
  "Hi, I'm currently experiencing some unexpected traffic and may be slightly delayed for your lesson. I'll keep you updated. Thank you for your understanding.";

interface InstructorDiaryProps {
  onNavigate: (view: WorkspaceView) => void;
  onLockStaff: () => void;
  unreadCount: number;
  onOpenNotifications: () => void;
  instructors: Instructor[];
  students: Student[];
  lessons: LessonSlot[];
  onAddLesson: (lesson: Omit<LessonSlot, 'id'> | LessonSlot) => void;
  onUpdateLesson: (id: string, patch: Partial<LessonSlot>) => void;
  onDeleteLesson?: (id: string) => void;
  onDispatchAlert: (lesson: LessonSlot, student: Student, instructor: Instructor) => void;
  onApplyLessonRecap: (lessonId: string, studentId: string, recapText: string, readinessDelta: number) => void;
  staffToken?: string | null;
  onAuthExpired?: () => void;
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
  onDeleteLesson,
  onDispatchAlert,
  onApplyLessonRecap,
  staffToken,
  onAuthExpired,
}: InstructorDiaryProps) {
  const defaultDate = lessons[0]?.date || getTodayLondonIso();
  const [selectedDate, setSelectedDate] = useState<string>(defaultDate);
  const [showAllDates, setShowAllDates] = useState<boolean>(false);
  const [selectedInstructorId, setSelectedInstructorId] = useState<string>('all');
  const [activeLessonId, setActiveLessonId] = useState<string>(lessons[0]?.id || '');
  const [refreshKey, setRefreshKey] = useState<number>(0);
  const addSlotFormRef = useRef<HTMLFormElement | null>(null);
  const detailSectionRef = useRef<HTMLDivElement | null>(null);

  const [notes, setNotes] = useState(
    'Confident pull-away and mirror checks along Earlsdon Street. Managed Coventry Ring Road exits smoothly; needs slightly earlier speed reduction entering tight residential bends.'
  );
  const [loadingRecap, setLoadingRecap] = useState(false);
  const [recapError, setRecapError] = useState<string | null>(null);
  const [generatedRecap, setGeneratedRecap] = useState<GeneratedRecap | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  // Add slot / break / block state
  const [showAddSlot, setShowAddSlot] = useState(false);
  const [newEntryType, setNewEntryType] = useState<'lesson' | 'block' | 'break'>('lesson');
  const [newDate, setNewDate] = useState(defaultDate);
  const [newTime, setNewTime] = useState('17:30');
  const [newDuration, setNewDuration] = useState(2);
  const [newStudentId, setNewStudentId] = useState(students[0]?.id || 'stu-1');
  const [newInstructorId, setNewInstructorId] = useState(instructors[0]?.id || 'inst-1');
  const [newAddress, setNewAddress] = useState('');
  const [newPostcode, setNewPostcode] = useState(students[0]?.postcode || 'CV1 2GT');
  const [newDropoffAddress, setNewDropoffAddress] = useState('');
  const [newDropoffPostcode, setNewDropoffPostcode] = useState('');
  const [newTopic, setNewTopic] = useState('');
  const [overrideAvailability, setOverrideAvailability] = useState(false);
  const [slotConflictError, setSlotConflictError] = useState<string | null>(null);
  const [submittingSlot, setSubmittingSlot] = useState(false);

  // Edit lesson state
  const [editingLessonId, setEditingLessonId] = useState<string | null>(null);
  const [editDate, setEditDate] = useState('');
  const [editTime, setEditTime] = useState('');
  const [editDuration, setEditDuration] = useState(2);
  const [editPickupAddress, setEditPickupAddress] = useState('');
  const [editPostcode, setEditPostcode] = useState('');
  const [editDropoffAddress, setEditDropoffAddress] = useState('');
  const [editDropoffPostcode, setEditDropoffPostcode] = useState('');
  const [editTopic, setEditTopic] = useState('');
  const [editStatus, setEditStatus] = useState<LessonSlot['status']>('Scheduled');
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  // Traffic delay alert state
  const [trafficLessonId, setTrafficLessonId] = useState<string | null>(null);
  const [trafficMessage, setTrafficMessage] = useState(SUGGESTED_TRAFFIC_DELAY_MESSAGE);
  const [trafficDelayMinutes, setTrafficDelayMinutes] = useState('10');
  const [sendingTrafficAlert, setSendingTrafficAlert] = useState(false);
  const [trafficFeedback, setTrafficFeedback] = useState<{
    message: string;
    whatsappUrl?: string;
    smsUrl?: string;
  } | null>(null);

  const studentMap = new Map(students.map((s) => [s.id, s]));
  const instructorMap = new Map(instructors.map((i) => [i.id, i]));

  const visibleLessons = lessons
    .filter((l) => (selectedInstructorId === 'all' ? true : l.instructorId === selectedInstructorId))
    .filter((l) => (showAllDates ? true : l.date === selectedDate))
    .sort((a, b) => (a.date === b.date ? a.time.localeCompare(b.time) : a.date.localeCompare(b.date)));

  const activeLesson =
    lessons.find((l) => l.id === activeLessonId) || visibleLessons[0] || lessons[0];
  const activeStudent = activeLesson ? studentMap.get(activeLesson.studentId) : undefined;
  const trafficLesson = trafficLessonId ? lessons.find((l) => l.id === trafficLessonId) : undefined;
  const trafficStudent = trafficLesson ? studentMap.get(trafficLesson.studentId) : undefined;

  function openEditForm(lesson: LessonSlot) {
    setEditingLessonId(lesson.id);
    setEditDate(lesson.date);
    setEditTime(lesson.time);
    setEditDuration(lesson.durationHours);
    setEditPickupAddress(lesson.pickupAddress);
    setEditPostcode(lesson.postcode);
    setEditDropoffAddress(lesson.dropoffAddress || '');
    setEditDropoffPostcode(lesson.dropoffPostcode || '');
    setEditTopic(lesson.focusTopic);
    setEditStatus(lesson.status);
    setEditError(null);
  }

  function openTrafficModal(lessonId: string) {
    setTrafficLessonId(lessonId);
    setTrafficMessage(SUGGESTED_TRAFFIC_DELAY_MESSAGE);
    setTrafficDelayMinutes('10');
    setTrafficFeedback(null);
  }

  function handleSelectCalendarLesson(lesson: LessonSlot) {
    setSelectedDate(lesson.date);
    setShowAllDates(false);
    setActiveLessonId(lesson.id);
    setGeneratedRecap(null);
    setSavedNotice(false);
  }

  function scrollToAddSlotForm() {
    window.requestAnimationFrame(() => {
      addSlotFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }

  function handleBlockCalendar(date: string, instructorId: string) {
    setNewEntryType('block');
    setNewDate(date);
    setNewTime('09:00');
    setNewDuration(4);
    setNewInstructorId(instructorId);
    setSlotConflictError(null);
    setShowAddSlot(true);
    scrollToAddSlotForm();
  }

  function handleCreateAtSlot(date: string, time: string, instructorId: string) {
    setNewEntryType('lesson');
    setNewDate(date);
    setNewTime(time);
    setNewInstructorId(instructorId);
    setSlotConflictError(null);
    setShowAddSlot(true);
    scrollToAddSlotForm();
  }

  async function handleComposeRecap(e: React.FormEvent) {
    e.preventDefault();
    if (!activeLesson || !activeStudent) return;
    setRecapError(null);
    setSavedNotice(false);
    setLoadingRecap(true);
    try {
      const res = await fetch(getApiUrl('/api/ai/lesson-coach'), {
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
    setSlotConflictError(null);
    const isBreakOrBlock = newEntryType === 'block' || newEntryType === 'break';
    const stu = studentMap.get(newStudentId);
    const addr =
      sanitizeInput(newAddress, 160).trim() ||
      (isBreakOrBlock ? (newEntryType === 'break' ? 'Instructor Break' : 'Unavailable Block') : '');
    const pc = sanitizeInput(newPostcode || stu?.postcode || 'CV1 2GT', 12).trim().toUpperCase();
    if (!addr || (!isBreakOrBlock && !stu)) {
      setSlotConflictError('Enter a valid pickup address and learner.');
      return;
    }

    const focusTopic =
      sanitizeInput(newTopic, 160).trim() ||
      (newEntryType === 'break'
        ? 'Lunch / rest break'
        : newEntryType === 'block'
          ? 'Manually blocked availability'
          : 'Core syllabus manoeuvres');

    const payload = {
      date: newDate,
      time: newTime,
      durationHours: newDuration,
      studentId: isBreakOrBlock ? 'inst-block' : stu!.id,
      instructorId: newInstructorId,
      pickupAddress: addr,
      postcode: pc,
      dropoffAddress: sanitizeInput(newDropoffAddress, 160).trim() || undefined,
      dropoffPostcode: sanitizeInput(newDropoffPostcode, 12).trim().toUpperCase() || undefined,
      entryType: newEntryType,
      transmission: (isBreakOrBlock ? 'Manual' : stu!.transmission) as TransmissionType,
      focusTopic,
      ...(overrideAvailability ? { overrideAvailability: true } : {}),
    };

    setSubmittingSlot(true);
    try {
      let createdSlot: LessonSlot | null = null;
      if (staffToken) {
        const res = await fetch(getApiUrl('/api/diary/lessons'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${staffToken}`,
          },
          body: JSON.stringify(payload),
        });
        const data = await res.json().catch(() => ({}));
        if (res.status === 401) {
          onAuthExpired?.();
          setSlotConflictError('Your staff session expired. Please unlock the portal again.');
          return;
        }
        if (!res.ok) {
          setSlotConflictError(data.error || 'Schedule conflict detected for that instructor.');
          return;
        }
        createdSlot = data.lesson || null;
      }

      if (createdSlot) {
        onAddLesson(createdSlot);
      } else {
        onAddLesson({
          ...payload,
          mockTestDaysAway: null,
          status: 'Scheduled',
          dispatchSent: false,
        });
      }
      setSelectedDate(newDate);
      setNewAddress('');
      setNewDropoffAddress('');
      setNewDropoffPostcode('');
      setNewTopic('');
      setOverrideAvailability(false);
      setShowAddSlot(false);
      setRefreshKey((k) => k + 1);
    } catch {
      setSlotConflictError('Unable to verify slot availability with backend diary.');
    } finally {
      setSubmittingSlot(false);
    }
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingLessonId) return;
    setEditError(null);
    setSavingEdit(true);
    const patchPayload = {
      date: editDate,
      time: editTime,
      durationHours: editDuration,
      pickupAddress: sanitizeInput(editPickupAddress, 160).trim(),
      postcode: sanitizeInput(editPostcode, 12).trim().toUpperCase(),
      dropoffAddress: sanitizeInput(editDropoffAddress, 160).trim() || undefined,
      dropoffPostcode: sanitizeInput(editDropoffPostcode, 12).trim().toUpperCase() || undefined,
      focusTopic: sanitizeInput(editTopic, 160).trim(),
      status: editStatus,
    };

    try {
      if (staffToken) {
        const res = await fetch(getApiUrl(`/api/diary/lessons/${encodeURIComponent(editingLessonId)}`), {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${staffToken}`,
          },
          body: JSON.stringify(patchPayload),
        });
        const data = await res.json().catch(() => ({}));
        if (res.status === 401) {
          onAuthExpired?.();
          setEditError('Your staff session expired. Please unlock the portal again.');
          return;
        }
        if (!res.ok) {
          setEditError(data.error || 'Could not update lesson due to a scheduling conflict.');
          return;
        }
        onUpdateLesson(editingLessonId, data.lesson || patchPayload);
      } else {
        onUpdateLesson(editingLessonId, patchPayload);
      }
      setEditingLessonId(null);
      setRefreshKey((k) => k + 1);
    } catch {
      setEditError('Unable to reach diary server right now.');
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleQuickStatusChange(lesson: LessonSlot, nextStatus: LessonSlot['status']) {
    if (staffToken) {
      try {
        const res = await fetch(getApiUrl(`/api/diary/lessons/${encodeURIComponent(lesson.id)}`), {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${staffToken}`,
          },
          body: JSON.stringify({ status: nextStatus }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.status === 401) {
          onAuthExpired?.();
          setSlotConflictError('Your staff session expired. Please unlock the portal again.');
          return;
        }
        if (!res.ok) {
          setSlotConflictError(data.error || 'Could not update lesson status.');
          return;
        }
        onUpdateLesson(lesson.id, data.lesson || { status: nextStatus });
        setRefreshKey((k) => k + 1);
        return;
      } catch {
        // Fallback to local update if offline
      }
    }
    onUpdateLesson(lesson.id, { status: nextStatus });
    setRefreshKey((k) => k + 1);
  }

  async function handleDeleteLesson(lesson: LessonSlot) {
    if (staffToken) {
      try {
        const res = await fetch(getApiUrl(`/api/diary/lessons/${encodeURIComponent(lesson.id)}`), {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${staffToken}` },
        });
        if (res.status === 401) {
          onAuthExpired?.();
          setSlotConflictError('Your staff session expired. Please unlock the portal again.');
          return;
        }
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          setSlotConflictError(data.error || 'Could not remove diary entry.');
          return;
        }
      } catch {
        setSlotConflictError('Unable to reach diary server to remove entry.');
        return;
      }
    }
    if (onDeleteLesson) {
      onDeleteLesson(lesson.id);
    } else {
      onUpdateLesson(lesson.id, { status: 'Cancelled' });
    }
    setRefreshKey((k) => k + 1);
  }

  async function handleSendTrafficAlert(e: React.FormEvent) {
    e.preventDefault();
    if (!trafficLesson) return;
    setSendingTrafficAlert(true);
    setTrafficFeedback(null);
    const delayMins = Math.max(1, Math.min(120, Number(trafficDelayMinutes) || 10));
    try {
      if (staffToken) {
        const res = await fetch(getApiUrl(`/api/diary/lessons/${encodeURIComponent(trafficLesson.id)}/traffic-delay-alert`),
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${staffToken}`,
            },
            body: JSON.stringify({
              message: trafficMessage.trim() || SUGGESTED_TRAFFIC_DELAY_MESSAGE,
              estimatedDelayMinutes: delayMins,
            }),
          }
        );
        const data = await res.json().catch(() => ({}));
        if (res.status === 401) {
          onAuthExpired?.();
          setTrafficFeedback({ message: 'Your staff session expired. Please unlock the portal again.' });
          return;
        }
        if (!res.ok) {
          setTrafficFeedback({ message: data.error || 'Could not log traffic delay alert.' });
          return;
        }
        if (data.lesson) {
          onUpdateLesson(trafficLesson.id, data.lesson);
        }
        setTrafficFeedback({
          message:
            'Traffic delay alert logged. The confirmed lesson time was NOT altered or cancelled. Send to the learner via WhatsApp or SMS:',
          whatsappUrl: data.whatsappUrl,
          smsUrl: data.smsUrl,
        });
      } else {
        setTrafficFeedback({
          message: 'Alert prepared locally (unlock staff portal to log server-side audit).',
        });
      }
    } catch {
      setTrafficFeedback({ message: 'Unable to reach server to record traffic alert.' });
    } finally {
      setSendingTrafficAlert(false);
    }
  }

  return (
    <WorkspaceShell
      activeView="diary"
      breadcrumb={`Instructor Diary / ${showAllDates ? 'All Dates' : selectedDate}`}
      unreadCount={unreadCount}
      onNavigate={onNavigate}
      onLockStaff={onLockStaff}
      onOpenNotifications={onOpenNotifications}
      headerAction={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setNewEntryType('block');
              setNewDate(selectedDate);
              setShowAddSlot(true);
            }}
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
          >
            <CalendarClock className="w-4 h-4" aria-hidden="true" />
            Block / Break
          </button>
          <button
            type="button"
            onClick={() => {
              setNewEntryType('lesson');
              setNewDate(selectedDate);
              setShowAddSlot((v) => !v);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium text-white bg-[#1B43B8] hover:bg-[#153594] rounded-lg whitespace-nowrap"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Add Slot
          </button>
        </div>
      }
    >
      <div className="space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Instructor Diary &amp; Smart Travel Schedule
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Manage daily pickups, location-based travel buffers (min 25 min gap or journey + 10 min safety allowance), blocks/breaks, lesson edits, and traffic delay alerts.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              aria-label="Filter diary by date"
              value={selectedDate}
              onChange={(e) => {
                setSelectedDate(e.target.value);
                setShowAllDates(false);
              }}
              className="px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg"
            />
            <button
              type="button"
              onClick={() => setShowAllDates((v) => !v)}
              className={`px-3 py-2 text-xs sm:text-sm font-medium rounded-lg border whitespace-nowrap ${
                showAllDates
                  ? 'bg-[#0A1B4D] text-white border-[#0A1B4D]'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              {showAllDates ? 'Showing All Dates' : 'All Dates'}
            </button>
            <select
              aria-label="Filter diary by instructor"
              value={selectedInstructorId}
              onChange={(e) => setSelectedInstructorId(e.target.value)}
              className="px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg"
            >
              <option value="all">All instructors ({lessons.length} slots)</option>
              {instructors.map((inst) => (
                <option key={inst.id} value={inst.id}>
                  {inst.name} ({inst.vehicleReg})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Calendar Diary Grid (Day / Week / Month + Instructor Switcher) */}
        <DiaryCalendarGrid
          instructors={instructors}
          students={students}
          lessons={lessons}
          selectedDate={selectedDate}
          selectedInstructorId={selectedInstructorId}
          activeLessonId={activeLesson?.id || ''}
          onSelectDate={(d) => {
            setSelectedDate(d);
            setShowAllDates(false);
          }}
          onSelectInstructor={(id) => setSelectedInstructorId(id)}
          onSelectLesson={handleSelectCalendarLesson}
          onBlockCalendar={handleBlockCalendar}
          onCreateAtSlot={handleCreateAtSlot}
        />

        {/* Selected Lesson Quick Action Bar */}
        {activeLesson && (() => {
          const selStudent = studentMap.get(activeLesson.studentId);
          const selInstructor = instructorMap.get(activeLesson.instructorId);
          const isBreakOrBlock = activeLesson.entryType === 'block' || activeLesson.entryType === 'break';
          return (
            <div className="bg-[#EEF2FC]/70 border border-[#C7D5F7] rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wide text-[#1B43B8]">
                  Selected Diary Entry
                </p>
                <p className="text-sm font-bold text-[#0A1B4D] truncate mt-0.5">
                  {activeLesson.date} · {activeLesson.time} ({activeLesson.durationHours}h) —{' '}
                  {isBreakOrBlock
                    ? activeLesson.entryType === 'break'
                      ? 'Instructor Break'
                      : 'Blocked Availability'
                    : selStudent?.name || 'Learner'}
                </p>
                <p className="text-xs text-slate-600 truncate">
                  {selInstructor?.name || 'Instructor'} · {activeLesson.postcode} · {activeLesson.focusTopic} · {activeLesson.status}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    openEditForm(activeLesson);
                    window.requestAnimationFrame(() => {
                      detailSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    });
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                >
                  <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                  Edit
                </button>
                {!isBreakOrBlock && activeLesson.status !== 'Cancelled' && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        if (selStudent && selInstructor) {
                          onDispatchAlert(activeLesson, selStudent, selInstructor);
                        }
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#1B43B8] bg-white border border-[#C7D5F7] hover:bg-white/90 rounded-lg"
                    >
                      <BellRing className="w-3.5 h-3.5" aria-hidden="true" />
                      En-route
                    </button>
                    <button
                      type="button"
                      onClick={() => openTrafficModal(activeLesson.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#9A6304] bg-amber-50 border border-amber-300 hover:bg-amber-100 rounded-lg"
                    >
                      <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                      Running Late
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() =>
                    detailSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-[#0A1B4D] hover:bg-[#1B43B8] rounded-lg"
                >
                  Open Details &amp; Recap
                </button>
              </div>
            </div>
          );
        })()}

        {/* Intelligent Travel-Time Scheduling Panel */}
        <SmartSchedulingPanel
          staffToken={staffToken}
          instructors={instructors}
          date={selectedDate}
          onChangeDate={(d) => {
            setSelectedDate(d);
            setShowAllDates(false);
          }}
          selectedInstructorId={selectedInstructorId}
          onSelectInstructor={(id) => setSelectedInstructorId(id)}
          refreshKey={refreshKey}
          onOpenTrafficAlert={openTrafficModal}
          onOpenAddBlock={() => {
            setNewEntryType('break');
            setNewDate(selectedDate);
            setShowAddSlot(true);
          }}
        />

        {/* Rolling 7-Day Rule, Working Hours (09:00–19:00), Blocked Dates & Slot Releases */}
        <AvailabilityRulesPanel
          staffToken={staffToken}
          onAuthExpired={onAuthExpired}
          instructors={instructors}
          defaultDate={selectedDate}
          onConfigChanged={() => setRefreshKey((k) => k + 1)}
        />

        {slotConflictError && !showAddSlot && (
          <div className="text-sm text-rose-900 bg-rose-50 border border-rose-200 rounded-xl px-4 py-3 flex items-center justify-between gap-2">
            <span>{slotConflictError}</span>
            <button
              type="button"
              onClick={() => setSlotConflictError(null)}
              aria-label="Dismiss error"
              className="text-rose-700 hover:text-rose-950"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Add Lesson / Break / Block Form */}
        {showAddSlot && (
          <form
            ref={addSlotFormRef}
            onSubmit={handleCreateSlot}
            className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 shadow-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-900">
                Add Diary Entry (Validated With Travel-Time Buffer)
              </h2>
              <div className="inline-flex p-0.5 bg-slate-100 rounded-lg">
                {(
                  [
                    { id: 'lesson', label: 'Lesson' },
                    { id: 'break', label: 'Break' },
                    { id: 'block', label: 'Block Availability' },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => {
                      setNewEntryType(mode.id);
                      setSlotConflictError(null);
                    }}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md ${
                      newEntryType === mode.id
                        ? 'bg-[#0A1B4D] text-white'
                        : 'text-slate-700 hover:text-slate-900'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {newEntryType === 'lesson' && (
                <select
                  aria-label="Select learner"
                  value={newStudentId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setNewStudentId(id);
                    const s = studentMap.get(id);
                    if (s?.postcode) setNewPostcode(s.postcode);
                  }}
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.postcode})
                    </option>
                  ))}
                </select>
              )}
              <select
                aria-label="Select instructor"
                value={newInstructorId}
                onChange={(e) => setNewInstructorId(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {instructors.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name}
                  </option>
                ))}
              </select>
              <input
                type="date"
                aria-label="Entry date"
                value={newDate}
                onChange={(e) => setNewDate(e.target.value)}
                className="px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="time"
                  aria-label="Start time"
                  value={newTime}
                  onChange={(e) => setNewTime(e.target.value)}
                  className="px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
                <select
                  aria-label="Duration hours"
                  value={newDuration}
                  onChange={(e) => setNewDuration(Number(e.target.value))}
                  className="px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white"
                >
                  <option value={0.5}>0.5h</option>
                  <option value={1}>1h</option>
                  <option value={1.5}>1.5h</option>
                  <option value={2}>2h</option>
                  <option value={3}>3h</option>
                  <option value={4}>4h</option>
                </select>
              </div>
              <input
                type="text"
                required={newEntryType === 'lesson'}
                placeholder={newEntryType === 'lesson' ? 'Pickup street address' : 'Location / reason (optional)'}
                value={newAddress}
                onChange={(e) => setNewAddress(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <input
                type="text"
                required
                placeholder="CV1 2GT"
                value={newPostcode}
                onChange={(e) => setNewPostcode(e.target.value.toUpperCase())}
                className="px-3 py-2 text-sm font-mono uppercase border border-slate-300 rounded-lg"
              />
              {newEntryType === 'lesson' && (
                <>
                  <input
                    type="text"
                    placeholder="Drop-off address (optional, if different)"
                    value={newDropoffAddress}
                    onChange={(e) => setNewDropoffAddress(e.target.value)}
                    className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                  <input
                    type="text"
                    placeholder="Drop-off postcode (optional)"
                    value={newDropoffPostcode}
                    onChange={(e) => setNewDropoffPostcode(e.target.value.toUpperCase())}
                    className="px-3 py-2 text-sm font-mono uppercase border border-slate-300 rounded-lg"
                  />
                </>
              )}
              <input
                type="text"
                placeholder={
                  newEntryType === 'break'
                    ? 'Break note (e.g. Lunch break)'
                    : newEntryType === 'block'
                      ? 'Block reason (e.g. Personal appointment)'
                      : 'Lesson focus topic'
                }
                value={newTopic}
                onChange={(e) => setNewTopic(e.target.value)}
                className="sm:col-span-2 lg:col-span-3 px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              {newEntryType === 'lesson' && (
                <label className="sm:col-span-2 lg:col-span-3 flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={overrideAvailability}
                    onChange={(e) => setOverrideAvailability(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300"
                  />
                  <span>
                    Authorise exception override (allow outside working hours or blocked date — overlap &amp; travel checks still apply)
                  </span>
                </label>
              )}
            </div>

            {slotConflictError && (
              <p className="text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                {slotConflictError}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowAddSlot(false);
                  setSlotConflictError(null);
                }}
                className="px-4 py-2 text-sm text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingSlot}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#1B43B8] hover:bg-[#153594] disabled:opacity-60 rounded-lg"
              >
                {submittingSlot && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                {newEntryType === 'lesson'
                  ? 'Save Lesson Slot'
                  : newEntryType === 'break'
                    ? 'Save Break'
                    : 'Block Availability'}
              </button>
            </div>
          </form>
        )}

        {/* Running Late (Traffic) Alert Composer */}
        {trafficLesson && (
          <div className="rounded-xl border border-[#F2C144] bg-[#FEF8E8] p-5 space-y-3 shadow-xs">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-[#9A6304] flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4" aria-hidden="true" />
                  Notify Running Late (Traffic)
                </p>
                <h3 className="text-base font-bold text-[#040B20] mt-0.5">
                  {trafficStudent?.name || 'Learner'} · {trafficLesson.date} at {trafficLesson.time} ({trafficLesson.postcode})
                </h3>
                <p className="text-xs text-slate-700 mt-0.5">
                  Confirmed lesson times are <strong>never</strong> automatically cancelled or altered when traffic changes.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTrafficLessonId(null)}
                aria-label="Close traffic delay composer"
                className="text-slate-600 hover:text-slate-900"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSendTrafficAlert} className="space-y-3">
              <textarea
                rows={3}
                value={trafficMessage}
                onChange={(e) => setTrafficMessage(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-amber-300 rounded-lg"
              />
              <div className="flex flex-wrap items-center gap-3">
                <label className="text-xs font-medium text-slate-800 flex items-center gap-2">
                  Estimated delay (mins):
                  <input
                    type="number"
                    min={1}
                    max={120}
                    value={trafficDelayMinutes}
                    onChange={(e) => setTrafficDelayMinutes(e.target.value)}
                    className="w-20 px-2.5 py-1.5 text-sm font-mono bg-white border border-amber-300 rounded-lg"
                  />
                </label>
                <button
                  type="submit"
                  disabled={sendingTrafficAlert}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-[#0A1B4D] hover:bg-[#1B43B8] disabled:opacity-60 rounded-lg"
                >
                  {sendingTrafficAlert && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                  Log &amp; Prepare Learner Alert
                </button>
              </div>
            </form>

            {trafficFeedback && (
              <div className="rounded-lg bg-white border border-amber-300 p-3 space-y-2 text-xs text-slate-800">
                <p>{trafficFeedback.message}</p>
                <div className="flex flex-wrap gap-2">
                  {trafficFeedback.whatsappUrl && (
                    <a
                      href={trafficFeedback.whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#1FAF38] hover:bg-[#18912C] rounded-lg"
                    >
                      <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                      Send on WhatsApp
                    </a>
                  )}
                  {trafficFeedback.smsUrl && (
                    <a
                      href={trafficFeedback.smsUrl}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#1B43B8] hover:bg-[#153594] rounded-lg"
                    >
                      <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                      Send SMS
                    </a>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        <div ref={detailSectionRef} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Daily Timeline */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
            {visibleLessons.length === 0 ? (
              <div className="p-6 text-sm text-slate-600">
                No lessons or blocks scheduled for {showAllDates ? 'this filter' : selectedDate}. Switch to{' '}
                <button
                  type="button"
                  onClick={() => setShowAllDates(true)}
                  className="text-[#1B43B8] font-semibold hover:underline"
                >
                  All Dates
                </button>{' '}
                or add a new slot above.
              </div>
            ) : (
              visibleLessons.map((lesson) => {
                const student = studentMap.get(lesson.studentId);
                const instructor = instructorMap.get(lesson.instructorId);
                const isSelected = activeLesson?.id === lesson.id;
                const isBreakOrBlock = lesson.entryType === 'break' || lesson.entryType === 'block';
                const isCancelled = lesson.status === 'Cancelled';
                const isEditing = editingLessonId === lesson.id;

                return (
                  <div
                    key={lesson.id}
                    onClick={() => {
                      if (!isEditing) {
                        setActiveLessonId(lesson.id);
                        setGeneratedRecap(null);
                        setSavedNotice(false);
                      }
                    }}
                    className={`p-5 cursor-pointer transition-colors ${
                      isCancelled
                        ? 'bg-slate-50/80 opacity-75'
                        : isBreakOrBlock
                          ? 'bg-amber-50/60'
                          : isSelected
                            ? 'bg-[#EEF2FC]/60'
                            : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <div className="flex flex-wrap items-baseline gap-2.5">
                        <span className="font-mono text-base font-semibold tabular-nums text-[#0F276F]">
                          {lesson.time}
                        </span>
                        <span className="text-xs font-mono text-slate-500 tabular-nums">
                          {lesson.date} · {lesson.durationHours}h ·{' '}
                          {isBreakOrBlock ? (lesson.entryType === 'break' ? 'BREAK' : 'BLOCKED') : lesson.transmission}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-xs">
                        {lesson.mockTestDaysAway !== null && !isBreakOrBlock && (
                          <span className="font-mono font-medium text-[#B47100] tabular-nums">
                            DVLA mock in {lesson.mockTestDaysAway}d
                          </span>
                        )}
                        <select
                          aria-label={`Lesson status for ${student?.name || 'entry'}`}
                          value={lesson.status}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) =>
                            void handleQuickStatusChange(lesson, e.target.value as LessonSlot['status'])
                          }
                          className="text-xs bg-white border border-slate-200 rounded-md px-2 py-1 font-medium text-slate-800"
                        >
                          <option value="Scheduled">Scheduled</option>
                          <option value="En Route">En Route</option>
                          <option value="Completed">Completed</option>
                          <option value="Cancelled">Cancelled</option>
                        </select>
                      </div>
                    </div>

                    <p className="text-base font-semibold text-slate-900 mt-2">
                      {isBreakOrBlock
                        ? lesson.entryType === 'break'
                          ? 'Instructor Break'
                          : 'Blocked Availability'
                        : student?.name || 'Learner'}{' '}
                      {!isBreakOrBlock && (
                        <span className="text-xs font-mono font-normal text-slate-500 tabular-nums">
                          (Readiness {student?.readinessScore ?? 0}%)
                        </span>
                      )}
                    </p>
                    <p className="text-sm text-slate-600 mt-0.5 flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                      <span>
                        Pickup: {lesson.pickupAddress}, <span className="font-mono text-xs">{lesson.postcode}</span>
                        {lesson.dropoffAddress || lesson.dropoffPostcode ? (
                          <span className="text-slate-500">
                            {' '}
                            → Drop-off: {lesson.dropoffAddress || lesson.pickupAddress},{' '}
                            <span className="font-mono text-xs">{lesson.dropoffPostcode || lesson.postcode}</span>
                          </span>
                        ) : null}
                      </span>
                    </p>
                    <p className="text-xs text-slate-500 mt-1.5">
                      Instructor: <span className="text-slate-800 font-medium">{instructor?.name}</span> ·{' '}
                      {lesson.focusTopic}
                    </p>
                    {lesson.trafficNoticeSentAt && (
                      <p className="text-xs text-amber-800 font-medium mt-1.5">
                        Running-late traffic update sent ({new Date(lesson.trafficNoticeSentAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })})
                      </p>
                    )}

                    {/* Inline Edit Panel */}
                    {isEditing && (
                      <form
                        onClick={(e) => e.stopPropagation()}
                        onSubmit={handleSaveEdit}
                        className="mt-4 pt-4 border-t border-slate-300 space-y-3 bg-white rounded-lg p-3"
                      >
                        <p className="text-xs font-bold text-[#0A1B4D]">
                          Edit Appointment (Re-validates Travel-Time Buffer)
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <input
                            type="date"
                            value={editDate}
                            onChange={(e) => setEditDate(e.target.value)}
                            className="px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-md"
                          />
                          <input
                            type="time"
                            value={editTime}
                            onChange={(e) => setEditTime(e.target.value)}
                            className="px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-md"
                          />
                          <select
                            value={editDuration}
                            onChange={(e) => setEditDuration(Number(e.target.value))}
                            className="px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-md bg-white"
                          >
                            <option value={0.5}>0.5h</option>
                            <option value={1}>1h</option>
                            <option value={1.5}>1.5h</option>
                            <option value={2}>2h</option>
                            <option value={3}>3h</option>
                          </select>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <input
                            type="text"
                            required
                            placeholder="Pickup address"
                            value={editPickupAddress}
                            onChange={(e) => setEditPickupAddress(e.target.value)}
                            className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
                          />
                          <input
                            type="text"
                            required
                            placeholder="Pickup postcode"
                            value={editPostcode}
                            onChange={(e) => setEditPostcode(e.target.value.toUpperCase())}
                            className="px-2.5 py-1.5 text-xs font-mono uppercase border border-slate-300 rounded-md"
                          />
                          <input
                            type="text"
                            placeholder="Drop-off address (optional)"
                            value={editDropoffAddress}
                            onChange={(e) => setEditDropoffAddress(e.target.value)}
                            className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
                          />
                          <input
                            type="text"
                            placeholder="Drop-off postcode (optional)"
                            value={editDropoffPostcode}
                            onChange={(e) => setEditDropoffPostcode(e.target.value.toUpperCase())}
                            className="px-2.5 py-1.5 text-xs font-mono uppercase border border-slate-300 rounded-md"
                          />
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <input
                            type="text"
                            placeholder="Focus topic"
                            value={editTopic}
                            onChange={(e) => setEditTopic(e.target.value)}
                            className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
                          />
                          <select
                            value={editStatus}
                            onChange={(e) => setEditStatus(e.target.value as LessonSlot['status'])}
                            className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                          >
                            <option value="Scheduled">Scheduled</option>
                            <option value="En Route">En Route</option>
                            <option value="Completed">Completed</option>
                            <option value="Cancelled">Cancelled</option>
                          </select>
                        </div>
                        {editError && (
                          <p className="text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded px-2.5 py-1.5">
                            {editError}
                          </p>
                        )}
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingLessonId(null)}
                            className="px-3 py-1.5 text-xs text-slate-600"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            disabled={savingEdit}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#1B43B8] hover:bg-[#153594] disabled:opacity-60 rounded-md"
                          >
                            {savingEdit && <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />}
                            Save Changes
                          </button>
                        </div>
                      </form>
                    )}

                    <div className="mt-3 pt-3 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-3">
                        {!isBreakOrBlock && !isCancelled && (
                          <>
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
                              {lesson.dispatchSent ? 'Resend en-route alert' : 'En-route alert'}
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openTrafficModal(lesson.id);
                              }}
                              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#9A6304] hover:underline whitespace-nowrap"
                            >
                              <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                              Running Late (Traffic)
                            </button>
                          </>
                        )}
                      </div>
                      <div className="flex items-center gap-3">
                        {lesson.lastRecap && (
                          <span className="text-xs text-emerald-700 font-medium">Recap attached</span>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openEditForm(lesson);
                          }}
                          className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-[#1B43B8]"
                        >
                          <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleDeleteLesson(lesson);
                          }}
                          className="inline-flex items-center gap-1 text-xs font-medium text-rose-700 hover:text-rose-900"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          Remove
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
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
