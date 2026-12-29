import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell,
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
  Home,
  Loader2,
  LogOut,
  Menu,
  MessageCircle,
  MessageSquare,
  MessageSquarePlus,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { INITIAL_INSTRUCTORS, INITIAL_LESSONS, INITIAL_STUDENTS } from '../../data/seedData';
import type { LessonSlot, Student } from '../../types';
import { DiaryCalendarGrid, getTodayLondonIso } from '../DiaryCalendarGrid';
import {
  addDiaryBlockedDate,
  addDiarySlotOverride,
  createAdminMessage,
  createDiaryLearner,
  createDiaryLesson,
  deleteDiaryLesson,
  fetchDiaryBundle,
  isDiarySupabaseLive,
  removeDiaryBlockedDate,
  removeDiarySlotOverride,
  restoreDiarySession,
  signOutDiary,
  updateAdminMessage,
  updateDiaryLearner,
  updateDiaryLesson,
} from '../../lib/diaryDataService';
import {
  buildLessonWhatsAppUrl,
  sendDirectLearnerEmail,
  sendLessonNotificationEmail,
} from '../../lib/diaryNotifications';
import {
  formatDiaryStatusLabel,
  getDiaryStatusBadgeClasses,
  type AdminMessageRecord,
  type DiaryBlockedDate,
  type DiaryInstructor,
  type DiaryLearner,
  type DiaryLesson,
  type DiaryNavTab,
  type DiaryNotificationEvent,
  type DiaryProfile,
  type DiarySlotOverride,
  type DiaryToast,
  type DiaryUserRole,
} from '../../types/diarySystem';
import { DiaryAuthScreen } from './DiaryAuthScreen';
import { BookLessonModal } from './BookLessonModal';
import { DiaryAvailabilityPanel } from './DiaryAvailabilityPanel';
import { LearnersDirectoryView } from './LearnersDirectoryView';
import { LessonCompleteModal } from './LessonCompleteModal';
import { MessageAdminModal, MessagesInboxView } from './MessagesInboxView';

interface DiarySystemAppProps {
  onOpenAdminSecurity?: () => void;
  onBackPublic?: () => void;
}

function buildSeedPreviewData(): {
  instructors: DiaryInstructor[];
  learners: DiaryLearner[];
  lessons: DiaryLesson[];
  blockedDates: DiaryBlockedDate[];
  slotOverrides: DiarySlotOverride[];
  messages: AdminMessageRecord[];
} {
  const today = getTodayLondonIso();
  const instructors: DiaryInstructor[] = INITIAL_INSTRUCTORS.map((i) => ({
    id: i.id,
    name: i.name,
    vehicleReg: i.vehicleReg,
    transmission: i.transmission,
    active: true,
  }));
  const learners: DiaryLearner[] = INITIAL_STUDENTS.map((s) => ({
    id: s.id,
    instructorId: s.instructorId,
    fullName: s.name,
    address: `${s.postcode} Pickup Area`,
    postcode: s.postcode,
    phone: s.phone,
    email: s.email,
    transmission: s.transmission,
    notes: '',
    dateAdded: today,
  }));
  const learnerNameMap = new Map(learners.map((l) => [l.id, l.fullName]));
  const lessons: DiaryLesson[] = INITIAL_LESSONS.map((l) => ({
    id: l.id,
    instructorId: l.instructorId,
    learnerId: l.studentId,
    learnerName: learnerNameMap.get(l.studentId) || 'Learner',
    date: l.date,
    time: l.time,
    durationHours: l.durationHours,
    status: l.status === 'Completed' ? 'completed' : l.status === 'Cancelled' ? 'cancelled' : 'booked',
    lessonType: l.focusTopic || null,
    grading: l.status === 'Completed' ? 'Guided' : null,
    notes: l.lastRecap || l.focusTopic || '',
    aiRecap: l.lastRecap || null,
    pickupAddress: l.pickupAddress,
    postcode: l.postcode,
  }));
  const messages: AdminMessageRecord[] = [
    {
      id: 'msg-demo-1',
      instructorId: instructors[0]?.id || 'inst-1',
      instructorName: instructors[0]?.name || 'Instructor',
      senderUserId: 'demo-inst',
      lessonId: lessons[0]?.id || null,
      learnerId: learners[0]?.id || null,
      subject: 'Need to swap my 2pm slot Friday',
      body: 'Could Admin double-check if Friday afternoon can move 30 minutes later due to traffic near Coventry Ring Road?',
      status: 'unread',
      adminReply: null,
      repliedAt: null,
      createdAt: new Date().toISOString(),
    },
  ];
  return { instructors, learners, lessons, blockedDates: [], slotOverrides: [], messages };
}

export function DiarySystemApp({ onOpenAdminSecurity, onBackPublic }: DiarySystemAppProps) {
  const [initializing, setInitializing] = useState(true);
  const [profile, setProfile] = useState<DiaryProfile | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [demoMode, setDemoMode] = useState(false);

  const [activeTab, setActiveTab] = useState<DiaryNavTab>('diary');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  const [instructors, setInstructors] = useState<DiaryInstructor[]>([]);
  const [learners, setLearners] = useState<DiaryLearner[]>([]);
  const [lessons, setLessons] = useState<DiaryLesson[]>([]);
  const [blockedDates, setBlockedDates] = useState<DiaryBlockedDate[]>([]);
  const [slotOverrides, setSlotOverrides] = useState<DiarySlotOverride[]>([]);
  const [messages, setMessages] = useState<AdminMessageRecord[]>([]);

  const todayIso = useMemo(() => getTodayLondonIso(), []);
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);
  const [selectedInstructorId, setSelectedInstructorId] = useState<string>('all');

  // Modals
  const [activeLessonModal, setActiveLessonModal] = useState<DiaryLesson | null>(null);
  const [bookModal, setBookModal] = useState<{
    open: boolean;
    date: string;
    time?: string;
    learnerId?: string;
  }>({ open: false, date: todayIso });
  const [msgAdminOpen, setMsgAdminOpen] = useState(false);

  // Toasts
  const [toasts, setToasts] = useState<DiaryToast[]>([]);

  const pushToast = useCallback((toast: Omit<DiaryToast, 'id'>) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [{ id, ...toast }, ...prev].slice(0, 4));
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 9000);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const isAdmin = profile?.role === 'admin';

  // Restore existing Supabase Auth session on mount
  useEffect(() => {
    let active = true;
    async function boot() {
      if (!isDiarySupabaseLive()) {
        if (active) setInitializing(false);
        return;
      }
      const restored = await restoreDiarySession();
      if (active && restored) {
        setProfile(restored.profile);
        setAccessToken(restored.accessToken);
        setDemoMode(false);
        setSelectedInstructorId(
          restored.profile.role === 'admin' ? 'all' : restored.profile.instructorId
        );
      }
      if (active) setInitializing(false);
    }
    void boot();
    return () => {
      active = false;
    };
  }, []);

  const loadSupabaseData = useCallback(async (userProfile: DiaryProfile) => {
    setLoadingData(true);
    setDataError(null);
    try {
      const bundle = await fetchDiaryBundle(userProfile);
      setInstructors(bundle.instructors);
      setLearners(bundle.learners);
      setLessons(bundle.lessons);
      setBlockedDates(bundle.blockedDates);
      setSlotOverrides(bundle.slotOverrides);
      setMessages(bundle.messages);
      if (bundle.lessons.length > 0) {
        const firstUpcoming = bundle.lessons.find((l) => l.date >= getTodayLondonIso());
        if (firstUpcoming) setSelectedDate(firstUpcoming.date);
      }
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Unable to load diary data from Supabase.');
    } finally {
      setLoadingData(false);
    }
  }, []);

  function handleAuthenticated(nextProfile: DiaryProfile, token: string | null, isDemo: boolean) {
    setProfile(nextProfile);
    setAccessToken(token);
    setDemoMode(isDemo);
    setSelectedInstructorId(nextProfile.role === 'admin' ? 'all' : nextProfile.instructorId);
    setActiveTab('diary');
    if (isDemo) {
      const seeded = buildSeedPreviewData();
      setInstructors(seeded.instructors);
      setLearners(seeded.learners);
      setLessons(seeded.lessons);
      setBlockedDates(seeded.blockedDates);
      setSlotOverrides(seeded.slotOverrides);
      setMessages(seeded.messages);
      if (seeded.lessons[0]?.date) setSelectedDate(seeded.lessons[0].date);
    } else {
      void loadSupabaseData(nextProfile);
    }
  }

  function handleEnterPreviewRole(role: DiaryUserRole) {
    const seedInst = INITIAL_INSTRUCTORS[0];
    handleAuthenticated(
      {
        id: role === 'admin' ? 'preview-admin' : 'preview-inst',
        email: role === 'admin' ? 'admin@ignitedrivingacademy.com' : 'instructor@ignitedrivingacademy.com',
        fullName: role === 'admin' ? 'Mohammed Khan (Admin)' : seedInst?.name || 'Instructor',
        role,
        instructorId: seedInst?.id || 'inst-1',
      },
      null,
      true
    );
  }

  useEffect(() => {
    if (profile && !demoMode) {
      void loadSupabaseData(profile);
    }
  }, [profile, demoMode, loadSupabaseData]);

  async function handleSignOut() {
    if (!demoMode) await signOutDiary();
    setProfile(null);
    setAccessToken(null);
    setDemoMode(false);
    setActiveLessonModal(null);
    setBookModal({ open: false, date: todayIso });
    setMsgAdminOpen(false);
  }

  // Scope enforcement in UI (backed by Supabase RLS in production)
  const effectiveInstructorFilter = isAdmin ? selectedInstructorId : profile?.instructorId || '';
  const availabilityInstructorId =
    effectiveInstructorFilter === 'all'
      ? instructors[0]?.id || profile?.instructorId || ''
      : effectiveInstructorFilter;

  const instructorMap = useMemo(
    () => new Map(instructors.map((i) => [i.id, i])),
    [instructors]
  );

  const learnerMap = useMemo(() => new Map(learners.map((l) => [l.id, l])), [learners]);

  const scopedLessons = useMemo(
    () =>
      lessons.filter((l) =>
        isAdmin ? true : l.instructorId === profile?.instructorId
      ),
    [lessons, isAdmin, profile]
  );

  const unreadMessagesCount = useMemo(() => {
    if (isAdmin) return messages.filter((m) => m.status === 'unread').length;
    return messages.filter((m) => m.status === 'unread').length;
  }, [messages, isAdmin]);

  // Convert DiaryLesson -> LessonSlot for DiaryCalendarGrid reuse
  const calendarLessons: LessonSlot[] = useMemo(
    () =>
      scopedLessons.map((l) => ({
        id: l.id,
        date: l.date,
        time: l.time,
        durationHours: l.durationHours,
        studentId: l.learnerId || l.id,
        instructorId: l.instructorId,
        pickupAddress: l.pickupAddress,
        postcode: l.postcode,
        transmission: learnerMap.get(l.learnerId || '')?.transmission || 'Manual',
        focusTopic: l.status === 'no_show' ? '__NO_SHOW__' : l.lessonType || l.notes || '',
        mockTestDaysAway: null,
        status:
          l.status === 'completed'
            ? 'Completed'
            : l.status === 'cancelled'
              ? 'Cancelled'
              : 'Scheduled',
        dispatchSent: false,
        lastRecap: l.aiRecap || undefined,
      })),
    [scopedLessons, learnerMap]
  );

  // Convert DiaryLearner -> Student shape strictly for calendar display labels
  const calendarStudents: Student[] = useMemo(
    () =>
      [
        ...learners.map((l) => ({
          id: l.id,
          name: l.fullName,
          email: l.email,
          phone: l.phone,
          postcode: l.postcode,
          transmission: l.transmission,
          instructorId: l.instructorId,
          nextSlot: '',
          hoursCompleted: 0,
          hoursBooked: 0,
          attendanceRate: 100,
          syllabusProgress: 0,
          readinessScore: 0,
          status: 'Active' as const,
        })),
        ...scopedLessons
          .filter((les) => !les.learnerId || !learnerMap.has(les.learnerId))
          .map((les) => ({
            id: les.learnerId || les.id,
            name: les.learnerName || 'Learner',
            email: '',
            phone: '',
            postcode: les.postcode,
            transmission: 'Manual' as const,
            instructorId: les.instructorId,
            nextSlot: '',
            hoursCompleted: 0,
            hoursBooked: 0,
            attendanceRate: 100,
            syllabusProgress: 0,
            readinessScore: 0,
            status: 'Active' as const,
          })),
      ],
    [learners, scopedLessons, learnerMap]
  );

  const calendarInstructors = useMemo(
    () =>
      instructors.map((i) => ({
        id: i.id,
        name: i.name,
        adiBadge: '',
        grade: '',
        zones: '',
        transmission: i.transmission || 'Manual',
        vehicle: '',
        vehicleReg: i.vehicleReg || '',
        hourlyRate: 36,
        hoursThisMonth: 0,
        passRate: 90,
        rating: 5,
        payrollStatus: 'Pending' as const,
      })),
    [instructors]
  );

  async function notifyLearnerForEvent(params: {
    eventType: DiaryNotificationEvent;
    lesson: DiaryLesson;
    learner?: DiaryLearner;
    previousDate?: string;
    previousTime?: string;
  }): Promise<{ whatsappUrl: string; emailMessage: string }> {
    const instName = instructorMap.get(params.lesson.instructorId)?.name || profile?.fullName || 'Ignite Instructor';
    const payload = {
      eventType: params.eventType,
      learnerName: params.learner?.fullName || params.lesson.learnerName || 'Learner',
      learnerEmail: params.learner?.email || '',
      learnerPhone: params.learner?.phone || '',
      instructorName: instName,
      date: params.lesson.date,
      time: params.lesson.time,
      durationHours: params.lesson.durationHours,
      pickupAddress: params.lesson.pickupAddress,
      postcode: params.lesson.postcode,
      lessonType: params.lesson.lessonType,
      grading: params.lesson.grading,
      comment: params.lesson.aiRecap || params.lesson.notes,
      previousDate: params.previousDate,
      previousTime: params.previousTime,
    };
    const whatsappUrl = buildLessonWhatsAppUrl(payload);
    const emailRes = await sendLessonNotificationEmail(payload, accessToken);
    return { whatsappUrl, emailMessage: emailRes.message };
  }

  async function handleBookLesson(input: {
    instructorId: string;
    learnerId: string;
    learnerName: string;
    date: string;
    time: string;
    durationHours: number;
    pickupAddress: string;
    postcode: string;
    notes: string;
  }) {
    if (!profile) return;
    const safeInstId = isAdmin ? input.instructorId : profile.instructorId;
    let savedLesson: DiaryLesson;
    if (demoMode) {
      savedLesson = {
        id: `les-demo-${Date.now()}`,
        instructorId: safeInstId,
        learnerId: input.learnerId,
        learnerName: input.learnerName,
        date: input.date,
        time: input.time,
        durationHours: input.durationHours,
        status: 'booked',
        lessonType: null,
        grading: null,
        notes: input.notes,
        aiRecap: null,
        pickupAddress: input.pickupAddress,
        postcode: input.postcode,
      };
    } else {
      savedLesson = await createDiaryLesson(
        {
          instructorId: safeInstId,
          learnerId: input.learnerId,
          learnerName: input.learnerName,
          date: input.date,
          time: input.time,
          durationHours: input.durationHours,
          status: 'booked',
          lessonType: null,
          grading: null,
          notes: input.notes,
          aiRecap: null,
          pickupAddress: input.pickupAddress,
          postcode: input.postcode,
        },
        profile.id
      );
    }
    setLessons((prev) => [...prev, savedLesson]);
    setSelectedDate(savedLesson.date);
    const learner = learnerMap.get(input.learnerId);
    const notif = await notifyLearnerForEvent({
      eventType: 'booked',
      lesson: savedLesson,
      learner,
    });
    pushToast({
      type: 'success',
      title: `Lesson booked for ${savedLesson.learnerName}`,
      message: `${savedLesson.date} at ${savedLesson.time} · ${notif.emailMessage}`,
      whatsappUrl: notif.whatsappUrl,
      whatsappLabel: 'Send WhatsApp to Learner',
    });
    return notif;
  }

  async function handleSaveLessonModal(params: {
    lessonId: string;
    patch: Partial<DiaryLesson>;
    eventType: DiaryNotificationEvent;
    rebookAfter?: boolean;
  }) {
    const existing = lessons.find((l) => l.id === params.lessonId);
    if (!existing) return;
    let updated: DiaryLesson;
    if (demoMode) {
      updated = { ...existing, ...params.patch };
    } else {
      updated = await updateDiaryLesson(params.lessonId, params.patch);
    }
    setLessons((prev) => prev.map((l) => (l.id === params.lessonId ? updated : l)));
    setActiveLessonModal(params.rebookAfter ? null : updated);

    const learner = updated.learnerId ? learnerMap.get(updated.learnerId) : undefined;
    const notif = await notifyLearnerForEvent({
      eventType: params.eventType,
      lesson: updated,
      learner,
      previousDate: params.eventType === 'amended' ? existing.date : undefined,
      previousTime: params.eventType === 'amended' ? existing.time : undefined,
    });

    pushToast({
      type: params.eventType === 'cancelled' ? 'info' : 'success',
      title: `Lesson ${formatDiaryStatusLabel(updated.status).toLowerCase()}`,
      message: notif.emailMessage,
      whatsappUrl: notif.whatsappUrl,
      whatsappLabel: 'Send WhatsApp to Learner',
    });

    if (params.rebookAfter) {
      setBookModal({
        open: true,
        date: updated.date,
        time: updated.time,
        learnerId: updated.learnerId || undefined,
      });
    }
    return notif;
  }

  async function handleDeleteLesson(lessonId: string) {
    if (!demoMode) await deleteDiaryLesson(lessonId);
    setLessons((prev) => prev.filter((l) => l.id !== lessonId));
    pushToast({ type: 'info', title: 'Lesson slot deleted' });
  }

  async function handleAddLearner(input: Omit<DiaryLearner, 'id' | 'createdAt'>) {
    if (!profile) return;
    const safeInstId = isAdmin ? input.instructorId : profile.instructorId;
    let created: DiaryLearner;
    if (demoMode) {
      created = { id: `lrn-demo-${Date.now()}`, ...input, instructorId: safeInstId };
    } else {
      created = await createDiaryLearner({ ...input, instructorId: safeInstId });
    }
    setLearners((prev) => [created, ...prev]);
    pushToast({ type: 'success', title: `Added learner ${created.fullName}` });
  }

  async function handleUpdateLearner(
    id: string,
    patch: Partial<Omit<DiaryLearner, 'id' | 'createdAt'>>
  ) {
    let updated: DiaryLearner;
    if (demoMode) {
      const existing = learners.find((l) => l.id === id);
      if (!existing) return;
      updated = { ...existing, ...patch };
    } else {
      updated = await updateDiaryLearner(id, patch);
    }
    setLearners((prev) => prev.map((l) => (l.id === id ? updated : l)));
    pushToast({ type: 'success', title: `Updated ${updated.fullName}` });
  }

  async function handleSendDirectEmail(params: {
    learner: DiaryLearner;
    subject: string;
    message: string;
  }) {
    const instName = instructorMap.get(params.learner.instructorId)?.name || profile?.fullName || 'Ignite Instructor';
    const res = await sendDirectLearnerEmail(
      {
        learnerName: params.learner.fullName,
        learnerEmail: params.learner.email,
        instructorName: instName,
        subject: params.subject,
        message: params.message,
      },
      accessToken
    );
    pushToast({
      type: res.sent ? 'success' : 'info',
      title: res.sent ? `Email sent to ${params.learner.fullName}` : 'Email status',
      message: res.message,
    });
  }

  async function handleBlockDate(date: string, reason: string) {
    if (!profile) return;
    const instId = availabilityInstructorId;
    let created: DiaryBlockedDate;
    if (demoMode) {
      created = { id: `blk-demo-${Date.now()}`, instructorId: instId, date, reason };
    } else {
      created = await addDiaryBlockedDate(instId, date, reason, profile.id);
    }
    setBlockedDates((prev) => [
      ...prev.filter((b) => !(b.instructorId === instId && b.date === date)),
      created,
    ]);
    pushToast({ type: 'success', title: `Blocked ${date}` });
  }

  async function handleUnblockDate(id: string) {
    if (!demoMode) await removeDiaryBlockedDate(id);
    setBlockedDates((prev) => prev.filter((b) => b.id !== id));
    pushToast({ type: 'info', title: 'Blocked date removed' });
  }

  async function handleCreateOverride(input: Omit<DiarySlotOverride, 'id'>) {
    if (!profile) return;
    let created: DiarySlotOverride;
    if (demoMode) {
      created = { id: `ovr-demo-${Date.now()}`, ...input };
    } else {
      created = await addDiarySlotOverride(input, profile.id);
    }
    setSlotOverrides((prev) => [...prev, created]);
    pushToast({
      type: 'success',
      title: input.mode === 'open' ? 'Short-notice slot released' : 'Individual slot closed',
      message: `${input.date} at ${input.time} (${input.durationHours}h)`,
    });
  }

  async function handleDeleteOverride(id: string) {
    if (!demoMode) await removeDiarySlotOverride(id);
    setSlotOverrides((prev) => prev.filter((o) => o.id !== id));
    pushToast({ type: 'info', title: 'Slot override removed' });
  }

  async function handleSendAdminMessage(input: {
    subject: string;
    body: string;
    lessonId?: string | null;
    learnerId?: string | null;
  }) {
    if (!profile) return;
    const instName = instructorMap.get(profile.instructorId)?.name || profile.fullName;
    let created: AdminMessageRecord;
    if (demoMode) {
      created = {
        id: `msg-demo-${Date.now()}`,
        instructorId: profile.instructorId,
        instructorName: instName,
        senderUserId: profile.id,
        lessonId: input.lessonId || null,
        learnerId: input.learnerId || null,
        subject: input.subject,
        body: input.body,
        status: 'unread',
        adminReply: null,
        repliedAt: null,
        createdAt: new Date().toISOString(),
      };
    } else {
      created = await createAdminMessage({
        instructorId: profile.instructorId,
        instructorName: instName,
        senderUserId: profile.id,
        subject: input.subject,
        body: input.body,
        lessonId: input.lessonId,
        learnerId: input.learnerId,
      });
    }
    setMessages((prev) => [created, ...prev]);
    pushToast({ type: 'success', title: 'Message sent to Admin' });
  }

  async function handleReplyAdminMessage(id: string, reply: string, resolve: boolean) {
    if (!profile) return;
    let updated: AdminMessageRecord;
    if (demoMode) {
      const existing = messages.find((m) => m.id === id);
      if (!existing) return;
      updated = {
        ...existing,
        adminReply: reply,
        status: resolve ? 'resolved' : existing.status,
        repliedAt: new Date().toISOString(),
      };
    } else {
      updated = await updateAdminMessage(id, {
        adminReply: reply,
        status: resolve ? 'resolved' : undefined,
        repliedBy: profile.id,
      });
    }
    setMessages((prev) => prev.map((m) => (m.id === id ? updated : m)));
    pushToast({ type: 'success', title: 'Reply saved & marked resolved' });
  }

  async function handleToggleMessageStatus(id: string, nextStatus: 'unread' | 'resolved') {
    let updated: AdminMessageRecord;
    if (demoMode) {
      const existing = messages.find((m) => m.id === id);
      if (!existing) return;
      updated = { ...existing, status: nextStatus };
    } else {
      updated = await updateAdminMessage(id, { status: nextStatus });
    }
    setMessages((prev) => prev.map((m) => (m.id === id ? updated : m)));
    pushToast({
      type: 'info',
      title: nextStatus === 'resolved' ? 'Message marked as Resolved' : 'Message reopened',
    });
  }

  if (initializing) {
    return (
      <div className="min-h-screen bg-sky-50 flex items-center justify-center">
        <div className="flex items-center gap-2 text-sky-900 font-semibold text-sm">
          <Loader2 className="w-5 h-5 animate-spin text-sky-600" />
          Loading Ignite Diary…
        </div>
      </div>
    );
  }

  if (!profile) {
    return (
      <DiaryAuthScreen
        onAuthenticated={handleAuthenticated}
        onEnterPreviewRole={handleEnterPreviewRole}
        onBackPublic={onBackPublic}
      />
    );
  }

  const navItems: Array<{ id: DiaryNavTab; label: string; icon: typeof Home; badge?: number }> = [
    { id: 'overview', label: 'Home / Overview', icon: Home },
    { id: 'diary', label: 'Diary', icon: CalendarDays },
    { id: 'learners', label: 'Learners', icon: Users },
    {
      id: 'messages',
      label: isAdmin ? 'Messages (Admin Inbox)' : 'Messages',
      icon: MessageSquare,
      badge: unreadMessagesCount > 0 ? unreadMessagesCount : undefined,
    },
    ...(isAdmin
      ? [{ id: 'admin' as const, label: 'Admin & Security', icon: ShieldCheck }]
      : []),
  ];

  // Overview Stats
  const todaysLessons = scopedLessons
    .filter((l) => l.date === todayIso)
    .sort((a, b) => a.time.localeCompare(b.time));
  const upcomingBooked = scopedLessons
    .filter((l) => l.date >= todayIso && l.status === 'booked')
    .sort((a, b) => (a.date === b.date ? a.time.localeCompare(b.time) : a.date.localeCompare(b.date)));
  const completedCount = scopedLessons.filter((l) => l.status === 'completed').length;

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-sky-200 w-64">
      <div className="h-16 px-5 border-b border-sky-100 flex items-center justify-between bg-gradient-to-r from-sky-600 to-sky-700 text-white">
        <div className="flex items-center gap-2 min-w-0">
          <CalendarDays className="w-5 h-5 shrink-0" />
          <span className="font-bold text-sm truncate">Ignite Diary</span>
        </div>
        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          aria-label="Close navigation"
          className="lg:hidden p-1 text-sky-100 hover:text-white"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav aria-label="Diary navigation" className="flex-1 p-3 space-y-1 overflow-y-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setMobileNavOpen(false);
                if (item.id === 'admin' && onOpenAdminSecurity) {
                  onOpenAdminSecurity();
                  return;
                }
                setActiveTab(item.id);
              }}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 text-sm font-semibold rounded-xl transition-colors ${
                active
                  ? 'bg-sky-100 text-sky-900'
                  : 'text-slate-600 hover:bg-sky-50 hover:text-sky-900'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0 truncate">
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-sky-600' : 'text-slate-400'}`} />
                <span className="truncate">{item.label}</span>
              </span>
              {item.badge !== undefined && (
                <span className="px-1.5 py-0.5 text-[11px] font-bold rounded-full bg-rose-600 text-white tabular-nums">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-slate-200 space-y-2">
        {demoMode && (
          <div className="rounded-xl bg-sky-50 border border-sky-200 px-3 py-2 text-[11px] text-sky-900">
            <strong>Preview Mode:</strong> Connect Supabase keys to sync live records.
          </div>
        )}
        <div className="px-3 py-1.5">
          <p className="text-xs font-bold text-slate-900 truncate">{profile.fullName}</p>
          <p className="text-[11px] font-medium text-sky-700 capitalize">{profile.role}</p>
        </div>
        <button
          type="button"
          onClick={() => void handleSignOut()}
          className="w-full flex items-center gap-2 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 rounded-xl"
        >
          <LogOut className="w-4 h-4" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-sky-50/55 text-slate-900">
      <aside className="hidden lg:block sticky top-0 h-screen shrink-0">{sidebarContent}</aside>

      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex bg-slate-900/40">
          {sidebarContent}
          <div className="flex-1" onClick={() => setMobileNavOpen(false)} />
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Navigation Bar */}
        <header className="sticky top-0 z-30 h-16 bg-white border-b border-sky-200 px-3 sm:px-6 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-2 -ml-1 text-slate-700 hover:bg-sky-50 rounded-lg"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 truncate">{profile.fullName}</p>
              <span className="inline-flex items-center px-1.5 py-0.2 rounded-full text-[10px] font-bold uppercase tracking-wider bg-sky-100 text-sky-800">
                {profile.role}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('messages')}
              aria-label="Alerts and messages"
              className="relative inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-sky-50 rounded-xl whitespace-nowrap"
            >
              <Bell className="w-4 h-4 text-sky-600" />
              <span className="hidden sm:inline">Alerts</span>
              {unreadMessagesCount > 0 && (
                <span className="px-1.5 py-0.2 text-[10px] font-bold rounded-full bg-rose-600 text-white tabular-nums">
                  {unreadMessagesCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setMsgAdminOpen(true)}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 text-xs font-semibold text-sky-800 bg-sky-50 border border-sky-200 hover:bg-sky-100 rounded-xl whitespace-nowrap"
            >
              <MessageSquarePlus className="w-4 h-4 text-sky-600" />
              <span className="hidden md:inline">Message Admin</span>
            </button>

            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-600 hover:text-rose-700 hover:bg-rose-50 border border-slate-200 rounded-xl whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </header>

        {/* Main Content */}
        <main className="flex-1 p-4 sm:p-6 max-w-6xl w-full mx-auto space-y-5">
          {dataError && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-900">
              {dataError}
            </div>
          )}

          {loadingData ? (
            <div className="bg-white border border-sky-200 rounded-2xl p-10 text-center text-sm text-sky-900 flex items-center justify-center gap-2">
              <Loader2 className="w-5 h-5 animate-spin text-sky-600" />
              Syncing diary from Supabase…
            </div>
          ) : activeTab === 'overview' ? (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div>
                  <h1 className="text-2xl font-bold text-slate-900">
                    Welcome back, {profile.fullName.split(' ')[0]}
                  </h1>
                  <p className="text-sm text-slate-600 mt-0.5">
                    Today is <span className="font-mono font-semibold text-sky-800">{todayIso}</span>. Here is your live overview.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setBookModal({ open: true, date: selectedDate, time: '10:00' })}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-xl self-start sm:self-auto"
                >
                  <CalendarPlus className="w-4 h-4" />
                  + Add Slot / Book Lesson
                </button>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                {[
                  { label: "Today's Lessons", value: todaysLessons.length, tone: 'text-sky-700' },
                  { label: 'Upcoming Booked', value: upcomingBooked.length, tone: 'text-sky-800' },
                  { label: 'Completed Total', value: completedCount, tone: 'text-emerald-700' },
                  {
                    label: isAdmin ? 'Unread Admin Inbox' : 'Unread Messages',
                    value: unreadMessagesCount,
                    tone: unreadMessagesCount > 0 ? 'text-rose-700' : 'text-slate-700',
                  },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="bg-white border border-sky-200 rounded-2xl p-4 shadow-xs"
                  >
                    <p className="text-xs font-semibold text-slate-500">{stat.label}</p>
                    <p className={`text-2xl sm:text-3xl font-bold mt-1 tabular-nums ${stat.tone}`}>
                      {stat.value}
                    </p>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="bg-white border border-sky-200 rounded-2xl p-4 sm:p-5 space-y-3 shadow-xs">
                  <h2 className="text-base font-bold text-slate-900">Today&apos;s Lessons</h2>
                  {todaysLessons.length === 0 ? (
                    <p className="text-sm text-slate-500 py-4">No lessons scheduled for today.</p>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {todaysLessons.map((les) => (
                        <button
                          key={les.id}
                          type="button"
                          onClick={() => setActiveLessonModal(les)}
                          className="w-full py-3 flex items-center justify-between gap-2 text-left hover:bg-sky-50/50 rounded-lg px-2 transition-colors"
                        >
                          <div>
                            <p className="text-sm font-bold text-slate-900">{les.learnerName}</p>
                            <p className="text-xs text-slate-600 font-mono">
                              {les.time} ({les.durationHours}h) · {les.postcode}
                            </p>
                          </div>
                          <span
                            className={`px-2 py-0.5 text-[11px] font-bold rounded-full border ${getDiaryStatusBadgeClasses(
                              les.status
                            )}`}
                          >
                            {formatDiaryStatusLabel(les.status)}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="bg-white border border-sky-200 rounded-2xl p-4 sm:p-5 space-y-3 shadow-xs">
                  <h2 className="text-base font-bold text-slate-900">Next Upcoming Booked Slots</h2>
                  {upcomingBooked.length === 0 ? (
                    <p className="text-sm text-slate-500 py-4">No upcoming booked lessons yet.</p>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {upcomingBooked.slice(0, 6).map((les) => (
                        <button
                          key={les.id}
                          type="button"
                          onClick={() => setActiveLessonModal(les)}
                          className="w-full py-3 flex items-center justify-between gap-2 text-left hover:bg-sky-50/50 rounded-lg px-2 transition-colors"
                        >
                          <div>
                            <p className="text-sm font-bold text-slate-900">{les.learnerName}</p>
                            <p className="text-xs text-slate-600 font-mono">
                              {les.date} · {les.time} ({les.durationHours}h)
                            </p>
                          </div>
                          {isAdmin && (
                            <span className="text-[11px] font-semibold text-sky-800">
                              {instructorMap.get(les.instructorId)?.name || ''}
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : activeTab === 'diary' ? (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div>
                  <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                    {isAdmin ? 'School Driving Diary' : 'My Driving Diary'}
                  </h1>
                  <p className="text-sm text-slate-600 mt-0.5">
                    Tap any lesson slot to mark completed, grade DVSA progress, generate an AI recap, amend, or cancel.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setBookModal({ open: true, date: selectedDate, time: '10:00' })}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-xl shadow-xs whitespace-nowrap self-start sm:self-auto"
                >
                  <CalendarPlus className="w-4 h-4" />
                  + Add Slot / Book Lesson
                </button>
              </div>

              <DiaryCalendarGrid
                instructors={calendarInstructors}
                students={calendarStudents}
                lessons={calendarLessons}
                selectedDate={selectedDate}
                selectedInstructorId={effectiveInstructorFilter}
                activeLessonId={activeLessonModal?.id || ''}
                hideInstructorSwitcher={!isAdmin}
                useDiaryStatusColors
                onSelectDate={(d) => setSelectedDate(d)}
                onSelectInstructor={(id) => {
                  if (isAdmin) setSelectedInstructorId(id);
                }}
                onSelectLesson={(slot) => {
                  const matched = scopedLessons.find((l) => l.id === slot.id);
                  if (matched) setActiveLessonModal(matched);
                }}
                onBlockCalendar={(d) => {
                  void handleBlockDate(d, 'Blocked from calendar');
                }}
                onCreateAtSlot={(d, t) => {
                  setBookModal({ open: true, date: d, time: t });
                }}
              />

              <DiaryAvailabilityPanel
                instructorId={availabilityInstructorId}
                instructorName={
                  instructorMap.get(availabilityInstructorId)?.name || profile.fullName
                }
                defaultDate={selectedDate}
                blockedDates={blockedDates}
                slotOverrides={slotOverrides}
                onBlockDate={handleBlockDate}
                onUnblockDate={handleUnblockDate}
                onCreateOverride={handleCreateOverride}
                onDeleteOverride={handleDeleteOverride}
              />
            </div>
          ) : activeTab === 'learners' ? (
            <LearnersDirectoryView
              learners={learners}
              lessons={scopedLessons}
              instructors={instructors}
              isAdmin={isAdmin}
              currentInstructorId={profile.instructorId}
              onAddLearner={handleAddLearner}
              onUpdateLearner={handleUpdateLearner}
              onBookForLearner={(learner) =>
                setBookModal({
                  open: true,
                  date: selectedDate,
                  time: '10:00',
                  learnerId: learner.id,
                })
              }
              onSendEmailToLearner={handleSendDirectEmail}
            />
          ) : (
            <MessagesInboxView
              messages={messages}
              instructors={instructors}
              learners={learners}
              lessons={scopedLessons}
              isAdmin={isAdmin}
              onSendMessage={handleSendAdminMessage}
              onReplyMessage={handleReplyAdminMessage}
              onToggleStatus={handleToggleMessageStatus}
            />
          )}
        </main>
      </div>

      {/* Lesson Complete Modal */}
      {activeLessonModal && (
        <LessonCompleteModal
          lesson={activeLessonModal}
          learner={
            activeLessonModal.learnerId
              ? learnerMap.get(activeLessonModal.learnerId)
              : undefined
          }
          instructorName={
            instructorMap.get(activeLessonModal.instructorId)?.name || profile.fullName
          }
          isAdmin={isAdmin}
          onClose={() => setActiveLessonModal(null)}
          onSaveLesson={handleSaveLessonModal}
          onDeleteLesson={handleDeleteLesson}
        />
      )}

      {/* Book Lesson Modal */}
      {bookModal.open && (
        <BookLessonModal
          learners={learners}
          instructors={instructors}
          existingLessons={scopedLessons}
          isAdmin={isAdmin}
          defaultInstructorId={availabilityInstructorId}
          initialLearnerId={bookModal.learnerId}
          initialDate={bookModal.date}
          initialTime={bookModal.time}
          onClose={() => setBookModal({ open: false, date: selectedDate })}
          onBookLesson={handleBookLesson}
        />
      )}

      {/* Message Admin Modal */}
      {msgAdminOpen && (
        <MessageAdminModal
          learners={learners}
          lessons={scopedLessons}
          onClose={() => setMsgAdminOpen(false)}
          onSend={handleSendAdminMessage}
        />
      )}

      {/* Toast Notifications */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)]"
        >
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`rounded-2xl border shadow-lg p-3.5 bg-white space-y-2 ${
                t.type === 'error'
                  ? 'border-rose-300'
                  : t.type === 'info'
                    ? 'border-sky-300'
                    : 'border-emerald-300'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2 min-w-0">
                  <CheckCircle2
                    className={`w-4 h-4 mt-0.5 shrink-0 ${
                      t.type === 'error'
                        ? 'text-rose-600'
                        : t.type === 'info'
                          ? 'text-sky-600'
                          : 'text-emerald-600'
                    }`}
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900">{t.title}</p>
                    {t.message && <p className="text-[11px] text-slate-600 mt-0.5">{t.message}</p>}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => dismissToast(t.id)}
                  aria-label="Dismiss notification"
                  className="text-slate-400 hover:text-slate-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {t.whatsappUrl && (
                <a
                  href={t.whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-bold text-white bg-[#1FAF38] hover:bg-[#18912C] rounded-lg"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  {t.whatsappLabel || 'Send WhatsApp to Learner'}
                </a>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
