import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Award,
  CalendarDays,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Lock,
  LogOut,
  Mail,
  Printer,
  Receipt,
  RotateCcw,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import type {
  AuthUser,
  FinancialEntry,
  LegalDocId,
  LessonPackage,
  LessonSlot,
  ReceiptDispatchRecord,
  RefundRequestRecord,
  ServerBooking,
  SiteSettings,
  Student,
  TransmissionType,
} from '../types';
import { getApiUrl, PORTAL_DOMAINS } from '../lib/portalConfig';
import { ALL_LESSON_PACKAGES, getPackagePrice } from '../data/seedData';
import {
  calculateDvsaProgress,
  DVSA_27_SKILLS,
  DVSA_SKILL_CATEGORIES,
  DVSA_SKILL_LEVELS,
} from '../data/dvsaSkillsData';
import { isCoventryPostcode, isValidEmail, sanitizeEmail, sanitizeInput } from '../lib/sanitize';
import { addUkCalendarDays, extractResponseError, getUkTodayDate, readJsonSafe } from '../lib/safeJson';
import { BankTransferDetailsBox } from './BankTransferDetailsBox';
import { PricingTabsSection } from './PricingTabsSection';
import { LearnerPaymentsAndRightsPanel } from './LearnerPaymentsAndRightsPanel';

interface AvailabilitySlot {
  instructorId: string;
  instructorName: string;
  vehicle: string;
  date: string;
  time: string;
  durationHours: number;
  timezone: 'Europe/London';
  requiredBufferMinutes?: number | null;
  requiredBufferBeforeMinutes?: number;
  requiredBufferAfterMinutes?: number;
  travelEstimatedMinutes?: number | null;
  safetyAllowanceMinutes?: number;
  travelSource?: string | null;
  availabilityType?: 'standard' | 'short_notice_gap' | 'instructor_released';
  withinSevenDayWindow?: boolean;
  daysAhead?: number;
}

interface AvailabilityMeta {
  todayUk?: string;
  standardBookingStartsDate?: string;
  advanceNoticeDays?: number;
  autoReleaseShortNoticeEmptySlots?: boolean;
  hasShortNoticeRelease?: boolean;
  openShortNoticeDates?: string[];
  workingHours?: {
    earliestStartTime: string;
    latestFinishTime: string;
    latestStartTime?: string;
  };
  dateBlocked?: boolean;
  dateBlockedReason?: string | null;
}

function getDefaultUkDatePlusDays(days: number): string {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts = formatter.formatToParts(new Date());
  const y = Number(parts.find((p) => p.type === 'year')?.value || '2026');
  const m = Number(parts.find((p) => p.type === 'month')?.value || '1');
  const d = Number(parts.find((p) => p.type === 'day')?.value || '1');
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function getSlotPackageInfo(
  durationHours: number,
  settings?: Pick<SiteSettings, 'pricingOverrides'>
): {
  packageId: LessonPackage['id'];
  label: string;
  priceGbp: number;
} {
  if (durationHours === 1) {
    return {
      packageId: 'single1',
      label: '1-Hour Lesson',
      priceGbp: getPackagePrice({ id: 'single1', basePrice: 36 }, settings),
    };
  }
  if (durationHours === 1.5) {
    return {
      packageId: 'single1_5',
      label: '1.5-Hour Lesson',
      priceGbp: getPackagePrice({ id: 'single1_5', basePrice: 54 }, settings),
    };
  }
  return {
    packageId: 'single2',
    label: '2-Hour Lesson',
    priceGbp: getPackagePrice({ id: 'single2', basePrice: 68 }, settings),
  };
}

interface PortalInstructorSummary {
  id: string;
  name: string;
  vehicle: string;
  transmission: string;
  grade: string;
}

interface PortalSummary {
  hoursBooked: number;
  hoursCompleted: number;
  hoursRemaining: number;
  lessonsTakenCount: number;
  totalPaidGbp: number;
  cancelledCount: number;
  refundedCount: number;
  creditApprovedCount: number;
  pendingRefundCount: number;
}

type LearnerPortalTab = 'overview' | 'lessons' | 'receipts' | 'skills' | 'refunds';

interface CustomerPortalProps {
  settings: SiteSettings;
  onNavigatePublic: () => void;
  onOpenCheckout: (opts: {
    packageId: LessonPackage['id'];
    postcode: string;
    transmission: TransmissionType;
    promoApplied: boolean;
    lessonDate?: string;
    lessonTime?: string;
    pickupAddress?: string;
    instructorId?: string;
  }) => void;
  onOpenLegalDoc: (doc: LegalDocId) => void;
}

export function CustomerBookingPortal({
  settings,
  onNavigatePublic,
  onOpenCheckout,
  onOpenLegalDoc,
}: CustomerPortalProps) {
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [postcode, setPostcode] = useState('CV1 2GT');
  const [gdprMarketing, setGdprMarketing] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  // MFA challenge & enrollment state
  const [mfaChallengeToken, setMfaChallengeToken] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [mfaSetupSecret, setMfaSetupSecret] = useState<string | null>(null);
  const [mfaSetupUri, setMfaSetupUri] = useState<string | null>(null);
  const [mfaNotice, setMfaNotice] = useState<string | null>(null);

  // Portal tabs & filters
  const [activeTab, setActiveTab] = useState<LearnerPortalTab>('overview');
  const [lessonFilter, setLessonFilter] = useState<'all' | 'completed' | 'upcoming'>('all');

  const manualOn = settings.manualLessonsEnabled !== false;
  const autoOn = settings.automaticLessonsEnabled === true;
  const enabledSlotTransmissions: TransmissionType[] = [
    ...(manualOn ? (['Manual'] as const) : []),
    ...(autoOn ? (['Automatic'] as const) : []),
  ];
  const slotTransOptions: TransmissionType[] =
    enabledSlotTransmissions.length > 0 ? enabledSlotTransmissions : ['Manual'];

  // Live availability finder (defaults to rolling 7 full days from UK today)
  const [slotDate, setSlotDate] = useState(() => getDefaultUkDatePlusDays(7));
  const [slotTransmission, setSlotTransmission] = useState<TransmissionType>(() => slotTransOptions[0]);
  const [slotHours, setSlotHours] = useState<number>(2);
  const [slotPostcode, setSlotPostcode] = useState('CV1 2GT');
  const [slotAddress, setSlotAddress] = useState('');
  const [availableSlots, setAvailableSlots] = useState<AvailabilitySlot[]>([]);
  const [availMeta, setAvailMeta] = useState<AvailabilityMeta | null>(null);
  const [loadingSlots, setLoadingSlots] = useState(false);

  // Booking & Bank Transfer Confirmation Modal state (for "Book Slot")
  const [pendingSlot, setPendingSlot] = useState<AvailabilitySlot | null>(null);
  const [slotFullName, setSlotFullName] = useState('');
  const [slotEmail, setSlotEmail] = useState('');
  const [slotPhone, setSlotPhone] = useState('');
  const [slotPostcodeModal, setSlotPostcodeModal] = useState('CV1 2GT');
  const [slotAddressModal, setSlotAddressModal] = useState('');
  const [slotAcceptedTerms, setSlotAcceptedTerms] = useState(false);
  const [slotSubmitting, setSlotSubmitting] = useState(false);
  const [slotError, setSlotError] = useState<string | null>(null);
  const [slotReceipt, setSlotReceipt] = useState<{
    bookingId: string;
    totalAmount: number;
    date: string;
    time: string;
    durationHours: number;
    postcode: string;
    status: string;
  } | null>(null);

  const openSlotPaymentModal = (slot: AvailabilitySlot) => {
    setPendingSlot(slot);
    setSlotFullName(authUser?.fullName || fullName || '');
    setSlotEmail(authUser?.email || email || '');
    setSlotPhone(authUser?.phone || phone || '');
    setSlotPostcodeModal((slotPostcode.trim() || authUser?.postcode || postcode || 'CV1 2GT').toUpperCase());
    setSlotAddressModal(slotAddress.trim() || '');
    setSlotAcceptedTerms(false);
    setSlotSubmitting(false);
    setSlotError(null);
    setSlotReceipt(null);
  };

  const closeSlotPaymentModal = () => {
    setPendingSlot(null);
    setSlotError(null);
    setSlotSubmitting(false);
    setSlotReceipt(null);
  };

  useEffect(() => {
    if (!pendingSlot) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeSlotPaymentModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pendingSlot]);

  useEffect(() => {
    if (!slotTransOptions.includes(slotTransmission)) {
      setSlotTransmission(slotTransOptions[0]);
    }
  }, [manualOn, autoOn, slotTransmission]);

  // Scoped learner data
  const [bookings, setBookings] = useState<ServerBooking[]>([]);
  const [learnerProfiles, setLearnerProfiles] = useState<Student[]>([]);
  const [lessons, setLessons] = useState<LessonSlot[]>([]);
  const [financialReceipts, setFinancialReceipts] = useState<FinancialEntry[]>([]);
  const [portalInstructors, setPortalInstructors] = useState<PortalInstructorSummary[]>([]);
  const [refundRequests, setRefundRequests] = useState<RefundRequestRecord[]>([]);
  const [receiptDispatches, setReceiptDispatches] = useState<ReceiptDispatchRecord[]>([]);
  const [summary, setSummary] = useState<PortalSummary | null>(null);

  // Email receipt viewer & dispatch state
  const [receiptBusyId, setReceiptBusyId] = useState<string | null>(null);
  const [receiptFeedback, setReceiptFeedback] = useState<string | null>(null);
  const [activeReceiptPreview, setActiveReceiptPreview] = useState<{
    booking: ServerBooking;
    deliveryMode: 'resend' | 'stored_receipt_copy';
    sentAt: string;
    html: string;
  } | null>(null);

  // Refund / 24h cancellation form
  const [refundBookingId, setRefundBookingId] = useState('');
  const [refundType, setRefundType] = useState<RefundRequestRecord['requestType']>('14_day_unused_refund');
  const [refundReason, setRefundReason] = useState('');
  const [refundFeedback, setRefundFeedback] = useState<string | null>(null);

  const loadAvailability = useCallback(async () => {
    setLoadingSlots(true);
    try {
      const qs = new URLSearchParams({
        date: slotDate,
        transmission: slotTransmission,
        hours: String(slotHours),
      });
      if (slotPostcode.trim()) qs.set('postcode', slotPostcode.trim().toUpperCase());
      if (slotAddress.trim()) qs.set('address', slotAddress.trim());
      const res = await fetch(getApiUrl(`/api/diary/availability?${qs.toString()}`));
      if (!res.ok) return;
      const { data } = await readJsonSafe<{
        slots: AvailabilitySlot[];
        todayUk?: string;
        standardBookingStartsDate?: string;
        advanceNoticeDays?: number;
        autoReleaseShortNoticeEmptySlots?: boolean;
        hasShortNoticeRelease?: boolean;
        openShortNoticeDates?: string[];
        workingHours?: {
          earliestStartTime: string;
          latestFinishTime: string;
          latestStartTime?: string;
        };
        dateBlocked?: boolean;
        dateBlockedReason?: string | null;
      }>(res);
      if (!data) return;
      setAvailableSlots(data.slots || []);
      setAvailMeta({
        todayUk: data.todayUk,
        standardBookingStartsDate: data.standardBookingStartsDate,
        advanceNoticeDays: data.advanceNoticeDays,
        autoReleaseShortNoticeEmptySlots: data.autoReleaseShortNoticeEmptySlots,
        hasShortNoticeRelease: data.hasShortNoticeRelease,
        openShortNoticeDates: Array.isArray(data.openShortNoticeDates)
          ? data.openShortNoticeDates.filter((d): d is string => typeof d === 'string').sort()
          : [],
        workingHours: data.workingHours,
        dateBlocked: data.dateBlocked,
        dateBlockedReason: data.dateBlockedReason,
      });
    } finally {
      setLoadingSlots(false);
    }
  }, [slotDate, slotTransmission, slotHours, slotPostcode, slotAddress]);

  const loadCustomerWorkspace = useCallback(async (token: string) => {
    const res = await fetch(getApiUrl('/api/customer/portal'), {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return;
    const { data } = await readJsonSafe<{
      user: AuthUser;
      bookings: ServerBooking[];
      learnerProfiles: Student[];
      lessons: LessonSlot[];
      financialReceipts?: FinancialEntry[];
      instructors?: PortalInstructorSummary[];
      refundRequests: RefundRequestRecord[];
      receiptDispatches?: ReceiptDispatchRecord[];
      summary?: PortalSummary;
    }>(res);
    if (!data) return;
    setAuthUser(data.user);
    setBookings(data.bookings || []);
    setLearnerProfiles(data.learnerProfiles || []);
    setLessons(data.lessons || []);
    setFinancialReceipts(data.financialReceipts || []);
    setPortalInstructors(data.instructors || []);
    setRefundRequests(data.refundRequests || []);
    setReceiptDispatches(data.receiptDispatches || []);
    setSummary(data.summary || null);
    if (data.bookings?.[0]?.id) {
      setRefundBookingId((prev) => prev || data.bookings[0].id);
    }
  }, []);

  useEffect(() => {
    void loadAvailability();
  }, [loadAvailability]);

  async function handleAuthSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      if (authMode === 'register' && postcode && !isCoventryPostcode(postcode)) {
        throw new Error('Pick-up is available in Coventry postcodes only (CV1–CV6).');
      }
      const endpoint = authMode === 'register' ? '/api/auth/register' : '/api/auth/login';
      const payload =
        authMode === 'register'
          ? { email, password, fullName, phone, postcode, gdprMarketing }
          : { email, password };
      const res = await fetch(getApiUrl(endpoint), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const { data, text } = await readJsonSafe<{
        error?: string;
        mfaChallengeRequired?: boolean;
        token?: string;
        user?: AuthUser;
      }>(res);
      if (!res.ok || !data) {
        throw new Error(extractResponseError(res, data, text, 'Authentication failed.'));
      }

      if (data.mfaChallengeRequired && data.token) {
        setMfaChallengeToken(data.token);
        return;
      }
      if (!data.token || !data.user) {
        throw new Error('Authentication response was incomplete. Please try again.');
      }
      setAuthToken(data.token);
      setAuthUser(data.user);
      await loadCustomerWorkspace(data.token);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleVerifyMfaChallenge(e: React.FormEvent) {
    e.preventDefault();
    const token = mfaChallengeToken || authToken;
    if (!token) return;
    setAuthError(null);
    const res = await fetch(getApiUrl('/api/auth/mfa/verify'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ code: mfaCode }),
    });
    const { data, text } = await readJsonSafe<{ error?: string; user?: AuthUser }>(res);
    if (!res.ok || !data?.user) {
      setAuthError(extractResponseError(res, data, text, 'Invalid authenticator code.'));
      return;
    }
    setMfaChallengeToken(null);
    setMfaSetupSecret(null);
    setMfaSetupUri(null);
    setMfaCode('');
    setMfaNotice('Two-factor authentication verified and active.');
    setAuthToken(token);
    setAuthUser(data.user);
    await loadCustomerWorkspace(token);
  }

  async function handleStartMfaEnroll() {
    if (!authToken) return;
    setMfaNotice(null);
    const res = await fetch(getApiUrl('/api/auth/mfa/enroll'), {
      method: 'POST',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    const { data } = await readJsonSafe<{ secret?: string; otpauthUri?: string }>(res);
    if (res.ok && data?.secret && data.otpauthUri) {
      setMfaSetupSecret(data.secret);
      setMfaSetupUri(data.otpauthUri);
    }
  }

  async function handleRequestEmailReceipt(booking: ServerBooking) {
    if (!authToken) return;
    setReceiptBusyId(booking.id);
    setReceiptFeedback(null);
    try {
      const res = await fetch(getApiUrl(`/api/customer/receipts/${encodeURIComponent(booking.id)}/email`), {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const { data, text } = await readJsonSafe<{
        dispatched?: boolean;
        dispatch?: ReceiptDispatchRecord;
        receiptHtml?: string;
        error?: string;
      }>(res);
      if (!res.ok || !data) {
        setReceiptFeedback(extractResponseError(res, data, text, 'Could not generate email receipt.'));
        return;
      }
      if (data.dispatch && data.receiptHtml) {
        setActiveReceiptPreview({
          booking,
          deliveryMode: data.dispatch.deliveryMode,
          sentAt: data.dispatch.sentAt,
          html: data.receiptHtml,
        });
        setReceiptFeedback(
          data.dispatch.deliveryMode === 'resend'
            ? `Email receipt sent to ${data.dispatch.recipientEmail}.`
            : `Official receipt ready for ${data.dispatch.recipientEmail} (logged in your receipt archive; preview and download below).`
        );
        await loadCustomerWorkspace(authToken);
      }
    } finally {
      setReceiptBusyId(null);
    }
  }

  function handleDownloadReceiptFile(booking: ServerBooking, html: string) {
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ignite-receipt-${booking.id}.html`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleSubmitRefundRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!authToken || !refundBookingId) return;
    setRefundFeedback(null);
    const res = await fetch(getApiUrl('/api/customer/refund-requests'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        bookingId: refundBookingId,
        requestType: refundType,
        reason: refundReason,
      }),
    });
    const { data, text } = await readJsonSafe<{ error?: string }>(res);
    if (!res.ok) {
      setRefundFeedback(extractResponseError(res, data, text, 'Could not submit request.'));
      return;
    }
    setRefundReason('');
    setRefundFeedback('Request logged cleanly with Ignite Driving Academy for review.');
    await loadCustomerWorkspace(authToken);
  }

  async function handleGdprExport() {
    if (!authToken) return;
    const res = await fetch(getApiUrl('/api/customer/gdpr-export'), {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ignite-gdpr-data-export.json';
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleLogout() {
    if (authToken) {
      await fetch(getApiUrl('/api/auth/logout'), {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      }).catch(() => {});
    }
    setAuthToken(null);
    setAuthUser(null);
    setBookings([]);
    setLearnerProfiles([]);
    setLessons([]);
    setFinancialReceipts([]);
    setReceiptDispatches([]);
    setSummary(null);
    setActiveReceiptPreview(null);
  }

  const primaryStudent = learnerProfiles[0] || null;
  const dvsaSummary = calculateDvsaProgress(primaryStudent?.dvsaSkills);
  const instructorMap = new Map(portalInstructors.map((i) => [i.id, i]));

  const derivedHoursBooked =
    summary?.hoursBooked ??
    (primaryStudent?.hoursBooked ?? bookings.filter((b) => b.status !== 'cancelled').reduce((s, b) => s + b.hours, 0));
  const derivedHoursCompleted = summary?.hoursCompleted ?? (primaryStudent?.hoursCompleted ?? 0);
  const derivedHoursRemaining =
    summary?.hoursRemaining ?? Number(Math.max(0, derivedHoursBooked - derivedHoursCompleted).toFixed(1));
  const completedLessons = lessons.filter((l) => l.status === 'Completed');
  const upcomingLessons = lessons.filter((l) => l.status !== 'Completed');
  const derivedLessonsTaken =
    summary?.lessonsTakenCount ??
    (completedLessons.length > 0
      ? completedLessons.length
      : derivedHoursCompleted > 0
        ? Math.max(1, Math.round(derivedHoursCompleted / 2))
        : 0);
  const derivedTotalPaid =
    summary?.totalPaidGbp ??
    Math.max(
      bookings
        .filter((b) => b.status === 'paid' || b.status === 'confirmed' || b.status === 'completed')
        .reduce((s, b) => s + b.amountPence / 100, 0),
      primaryStudent?.amountPaid ?? 0
    );
  const cancelledBookings = bookings.filter((b) => b.status === 'cancelled');
  const cancelledOrRefundedTotal =
    (summary?.cancelledCount ?? cancelledBookings.length) +
    (summary?.refundedCount ?? refundRequests.filter((r) => r.status === 'approved_refund').length) +
    (summary?.creditApprovedCount ?? refundRequests.filter((r) => r.status === 'approved_credit').length);

  const filteredLessons =
    lessonFilter === 'completed'
      ? completedLessons
      : lessonFilter === 'upcoming'
        ? upcomingLessons
        : lessons;

  return (
    <div className="min-h-screen bg-[#F7F8FB] text-slate-900 pb-24 sm:pb-12">
      <header className="sticky top-0 z-30 h-14 max-h-[56px] bg-white border-b border-slate-200 px-3 sm:px-8 flex items-center justify-between gap-2 sm:gap-4">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
          <button
            type="button"
            onClick={onNavigatePublic}
            className="min-h-[44px] font-display text-sm sm:text-base font-bold tracking-tight text-[#0A1B4D] truncate text-left"
          >
            Ignite Learners Portal
          </button>
          <span className="hidden sm:inline text-[13px] text-slate-600 shrink-0">·</span>
          <span className="hidden sm:inline text-[13px] text-slate-600 truncate">
            book.ignitedrivingacademy.com · Coventry CV1–CV6
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <a
            href={PORTAL_DOMAINS.www}
            onClick={(e) => {
              e.preventDefault();
              onNavigatePublic();
            }}
            className="min-h-[40px] sm:min-h-[44px] inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 sm:py-2 text-sm sm:text-base font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="sm:hidden">Home</span>
            <span className="hidden sm:inline">Main Website</span>
          </a>
          {authUser && (
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 text-base font-semibold text-rose-700 border border-rose-200 rounded-lg hover:bg-rose-50 whitespace-nowrap"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
              Sign Out
            </button>
          )}
        </div>
      </header>

      <main className="max-w-7xl mx-auto p-4 sm:p-8 pb-20 space-y-8">
        {/* Guest Auth Card + Quick Intro when not signed in */}
        {!authUser ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <section className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 space-y-5 shadow-xs leading-[1.5]">
              {mfaChallengeToken ? (
                <form onSubmit={handleVerifyMfaChallenge} className="space-y-4">
                  <div className="flex items-center gap-2 text-[#0A1B4D]">
                    <ShieldCheck className="w-5 h-5 text-[#1B43B8]" aria-hidden="true" />
                    <h2 className="text-lg font-bold">Two-Factor Authentication Required.</h2>
                  </div>
                  <p className="text-[13px] text-slate-600">
                    Enter the 6-digit code from your authenticator app to unlock your learner account.
                  </p>
                  {authError && (
                    <p className="text-[13px] text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                      {authError}
                    </p>
                  )}
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value)}
                    placeholder="6-digit authenticator code"
                    className="w-full min-h-[44px] px-3 py-2.5 text-base font-mono border border-slate-300 rounded-lg"
                  />
                  <button
                    type="submit"
                    className="w-full min-h-[44px] py-2.5 text-base font-semibold text-white bg-[#1B43B8] hover:bg-[#153594] rounded-lg"
                  >
                    Verify &amp; Continue
                  </button>
                </form>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
                    <div>
                      <h2 className="text-lg font-bold text-slate-900">
                        {authMode === 'login' ? 'Learner Account Sign In.' : 'Create Learner Account.'}
                      </h2>
                      <p className="text-[13px] text-slate-600 mt-0.5">
                        View lessons taken, hours remaining, paid email receipts, 27 DVSA skills &amp; refunds.
                      </p>
                    </div>
                    <div className="inline-flex p-0.5 bg-slate-100 rounded-lg shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setAuthMode('login');
                          setAuthError(null);
                        }}
                        className={`min-h-[44px] px-3.5 py-2 rounded-md text-base font-medium ${
                          authMode === 'login' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-700'
                        }`}
                      >
                        Sign In
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAuthMode('register');
                          setAuthError(null);
                        }}
                        className={`min-h-[44px] px-3.5 py-2 rounded-md text-base font-medium ${
                          authMode === 'register' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-700'
                        }`}
                      >
                        Register
                      </button>
                    </div>
                  </div>

                  {authError && (
                    <p className="text-[13px] text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                      {authError}
                    </p>
                  )}

                  <form onSubmit={handleAuthSubmit} className="space-y-3.5">
                    {authMode === 'register' && (
                      <>
                        <div>
                          <label className="block text-[13px] font-medium text-slate-700 mb-1">Full name</label>
                          <input
                            type="text"
                            required
                            value={fullName}
                            onChange={(e) => setFullName(e.target.value)}
                            className="w-full min-h-[44px] px-3 py-2 text-base border border-slate-300 rounded-lg"
                          />
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[13px] font-medium text-slate-700 mb-1">Phone</label>
                            <input
                              type="tel"
                              value={phone}
                              onChange={(e) => setPhone(e.target.value)}
                              placeholder="07..."
                              className="w-full min-h-[44px] px-3 py-2 text-base border border-slate-300 rounded-lg"
                            />
                          </div>
                          <div>
                            <label className="block text-[13px] font-medium text-slate-700 mb-1">
                              Coventry Postcode
                            </label>
                            <input
                              type="text"
                              value={postcode}
                              onChange={(e) => setPostcode(e.target.value.toUpperCase())}
                              placeholder="CV1 2GT"
                              className="w-full min-h-[44px] px-3 py-2 text-base font-mono uppercase border border-slate-300 rounded-lg"
                            />
                          </div>
                        </div>
                      </>
                    )}
                    <div>
                      <label className="block text-[13px] font-medium text-slate-700 mb-1">Email address</label>
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="w-full min-h-[44px] px-3 py-2 text-base border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-[13px] font-medium text-slate-700 mb-1">Password</label>
                      <input
                        type="password"
                        required
                        minLength={8}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="w-full min-h-[44px] px-3 py-2 text-base border border-slate-300 rounded-lg"
                      />
                    </div>
                    {authMode === 'register' && (
                      <label className="flex items-start gap-2.5 text-[13px] text-slate-600 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={gdprMarketing}
                          onChange={(e) => setGdprMarketing(e.target.checked)}
                          className="mt-1 h-4 w-4"
                        />
                        <span>Optional: Receive special offer alerts (you can withdraw consent anytime).</span>
                      </label>
                    )}
                    <button
                      type="submit"
                      disabled={authBusy}
                      className="w-full min-h-[44px] py-2.5 text-base font-semibold text-white bg-[#1B43B8] hover:bg-[#153594] disabled:opacity-60 rounded-lg"
                    >
                      {authBusy
                        ? 'Submitting…'
                        : authMode === 'login'
                          ? 'Sign In to Learner Portal'
                          : 'Create Learner Account'}
                    </button>
                  </form>

                  <div className="pt-3 border-t border-slate-200 text-[13px] text-slate-600 space-y-1">
                    <p className="font-semibold text-slate-700">Included inside your Learners Portal:</p>
                    <p>Hours booked &amp; remaining · Completed lessons &amp; instructor recaps · Paid email receipts · 27 DVSA Ready to Pass? skills · Cancelled/refunded status &amp; UK GDPR export.</p>
                  </div>
                </>
              )}
            </section>

            {/* Live Availability Finder next to Guest Auth Card */}
            <section className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 space-y-5 leading-[1.5]">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-4">
                <div>
                  <p className="text-[13px] font-semibold uppercase tracking-[0.05em] text-[#1B43B8]">
                    Live Coventry Schedule (Europe/London)
                  </p>
                  <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 mt-0.5">
                    Check Open Slots &amp; Book Your Lesson
                  </h1>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 w-full sm:w-auto">
                  <input
                    type="date"
                    aria-label="Lesson date"
                    min={
                      availMeta?.autoReleaseShortNoticeEmptySlots
                        ? availMeta.todayUk || getUkTodayDate()
                        : availMeta?.openShortNoticeDates?.length
                          ? availMeta.openShortNoticeDates[0]
                          : availMeta?.standardBookingStartsDate ||
                            addUkCalendarDays(availMeta?.todayUk || getUkTodayDate(), availMeta?.advanceNoticeDays ?? 7)
                    }
                    value={slotDate}
                    onChange={(e) => setSlotDate(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 text-[13px] font-mono border border-slate-300 rounded-lg bg-white"
                  />
                  <select
                    aria-label="Transmission"
                    value={slotTransmission}
                    onChange={(e) => setSlotTransmission(e.target.value as TransmissionType)}
                    className="w-full min-h-[44px] px-3 py-2 text-[13px] border border-slate-300 rounded-lg bg-white"
                  >
                    {slotTransOptions.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt === 'Automatic' ? 'Automatic (EV/Hybrid)' : 'Manual'}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Duration hours"
                    value={slotHours}
                    onChange={(e) => setSlotHours(Number(e.target.value))}
                    className="w-full min-h-[44px] px-3 py-2 text-[13px] border border-slate-300 rounded-lg bg-white"
                  >
                    <option value={2}>2 hrs (Recommended)</option>
                    <option value={1.5}>1.5 hrs</option>
                    <option value={1}>1 hr</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  aria-label="Pickup postcode for slot search"
                  value={slotPostcode}
                  onChange={(e) => setSlotPostcode(e.target.value.toUpperCase())}
                  placeholder="e.g. CV1 2GT"
                  className="min-h-[44px] px-3 py-2 text-[13px] font-mono uppercase border border-slate-300 rounded-lg bg-white"
                />
                <input
                  type="text"
                  aria-label="Pickup street address for slot search"
                  value={slotAddress}
                  onChange={(e) => setSlotAddress(e.target.value)}
                  placeholder="Street address (e.g. 42 Earlsdon St)"
                  className="sm:col-span-2 min-h-[44px] px-3 py-2 text-[13px] border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <p className="text-[12px] text-slate-600">
                Working hours{' '}
                <strong className="font-mono text-slate-800">
                  {availMeta?.workingHours?.earliestStartTime || '09:00'}–{availMeta?.workingHours?.latestFinishTime || '19:00'}
                </strong>{' '}
                · Online bookings start{' '}
                <strong className="font-mono text-slate-800">
                  {availMeta?.standardBookingStartsDate || getDefaultUkDatePlusDays(availMeta?.advanceNoticeDays ?? 7)}
                </strong>{' '}
                ({availMeta?.advanceNoticeDays ?? 7} full days from today){' '}
                {availMeta?.autoReleaseShortNoticeEmptySlots
                  ? '· Empty travel-safe gaps within 7 days enabled'
                  : '· No immediate availability unless released by the instructor'}{' '}
                · Travel time (min 25 min gap or journey + 10 min safety) calculated automatically.
              </p>

              {availMeta?.dateBlocked && (
                <div className="rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-[13px] text-amber-900">
                  {availMeta.dateBlockedReason || 'This date is currently blocked by the instructor.'}
                </div>
              )}

              {loadingSlots ? (
                <p className="text-base text-slate-600 py-4">Checking instructor diary availability…</p>
              ) : availableSlots.length === 0 ? (
                <p className="text-base text-slate-600 py-4">
                  {availMeta?.dateBlocked
                    ? 'No online slots are available on this blocked date. Please choose another date.'
                    : `No open slots left for that date/transmission/location filter. Try another date or call ${settings.phoneNumber}.`}
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {availableSlots.slice(0, 6).map((slot) => {
                    const pkgInfo = getSlotPackageInfo(slot.durationHours, settings);
                    return (
                      <div
                        key={`${slot.instructorId}-${slot.date}-${slot.time}`}
                        className="p-3.5 sm:p-4 rounded-xl border border-slate-200 bg-[#F7F8FB] flex flex-col gap-3 min-w-0"
                      >
                        <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200/80 min-w-0">
                          <p className="text-[13px] sm:text-base font-bold text-slate-900 font-mono tabular-nums whitespace-nowrap min-w-0 truncate">
                            {slot.date} · {slot.time} ({slot.durationHours}h)
                          </p>
                          <span className="text-[13px] sm:text-sm font-mono font-bold text-[#1B43B8] tabular-nums shrink-0 whitespace-nowrap">
                            £{pkgInfo.priceGbp.toFixed(2)}
                          </span>
                        </div>
                        <div className="space-y-0.5 min-w-0">
                          {slot.withinSevenDayWindow && (
                            <p className="text-[12px] font-semibold text-amber-800">
                              {slot.availabilityType === 'instructor_released'
                                ? 'Instructor released'
                                : 'Short-notice empty slot'}
                            </p>
                          )}
                          <p className="text-[13px] font-semibold text-[#1B43B8] truncate">
                            {slot.instructorName}
                          </p>
                          <p className="text-[13px] text-slate-600 truncate">{slot.vehicle}</p>
                          {typeof slot.travelEstimatedMinutes === 'number' &&
                            (slot.requiredBufferMinutes ||
                              slot.requiredBufferBeforeMinutes ||
                              slot.requiredBufferAfterMinutes) ? (
                            <p className="text-[12px] font-mono text-emerald-700 pt-0.5">
                              {slot.travelEstimatedMinutes}m drive + {slot.safetyAllowanceMinutes ?? 5}m safety ={' '}
                              {slot.requiredBufferMinutes ||
                                Math.max(
                                  slot.requiredBufferBeforeMinutes || 0,
                                  slot.requiredBufferAfterMinutes || 0
                                )}
                              m buffer
                            </p>
                          ) : null}
                        </div>
                        <div className="flex flex-col gap-1.5 pt-1 mt-auto">
                          <button
                            type="button"
                            onClick={() => openSlotPaymentModal(slot)}
                            className="w-full min-h-[44px] px-4 py-2.5 text-base font-semibold text-white bg-[#1B43B8] hover:bg-[#153594] rounded-lg whitespace-nowrap transition-colors"
                          >
                            Book Slot
                          </button>
                          <span className="text-[12px] text-slate-600 text-center">
                            Free cancellation 24+ hrs before.
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {settings.bankTransferEnabled !== false && (
                <div className="pt-2">
                  <BankTransferDetailsBox settings={settings} compact />
                </div>
              )}

              <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-[13px] text-slate-600">
                <span>
                  Pick-up strictly Coventry CV1–CV6 · Booking requests stay provisional &amp; unguaranteed until paid · Automated reminders at 5d, 3d deadline &amp; 48h prior · Confirmed slots cancelled 24+ hrs ahead = full refund or free reschedule. Late cancellation inside 24 hours: full charge for the entire duration of the lesson, No Refund.
                </span>
                <button
                  type="button"
                  onClick={() => onOpenLegalDoc('terms')}
                  className="min-h-[44px] inline-flex items-center text-base font-semibold text-[#1B43B8] hover:underline"
                >
                  Read Terms &amp; 3-Day Payment Policy
                </button>
              </div>
            </section>

            <section className="lg:col-span-12 bg-white border border-sky-200 rounded-2xl p-4 sm:p-6 space-y-4 leading-[1.5]">
              <div className="border-b border-sky-100 pb-3">
                <p className="text-[12px] font-mono font-semibold uppercase tracking-[0.05em] text-[#1B43B8]">
                  Manual Lessons &amp; Intensive Courses
                </p>
                <h2 className="text-xl sm:text-2xl font-bold text-[#061133] mt-0.5">
                  Transparent Coventry Prices
                </h2>
              </div>
              <PricingTabsSection
                settings={settings}
                compact
                onSelectPackage={(pkg, targetTransmission) =>
                  onOpenCheckout({
                    packageId: pkg.id,
                    postcode: isCoventryPostcode(slotPostcode) ? slotPostcode : 'CV1 2GT',
                    transmission: targetTransmission,
                    promoApplied: false,
                  })
                }
              />
            </section>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Signed-in Learner Summary & MFA + UK GDPR Header */}
            <section className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 leading-[1.5]">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-[13px] font-medium text-[#1B43B8]">
                  <UserCheck className="w-4 h-4" aria-hidden="true" />
                  <span>{authUser.email}</span>
                  <span aria-hidden="true">·</span>
                  <span>{authUser.postcode || 'Coventry CV1–CV6'}</span>
                  <span aria-hidden="true">·</span>
                  <span>{authUser.mfaEnabled ? '2FA Active' : '2FA Optional'}</span>
                </div>
                <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
                  Welcome back, {authUser.fullName}
                </h1>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onOpenCheckout({
                      packageId: ALL_LESSON_PACKAGES[2]?.id || 'single2',
                      postcode: authUser.postcode || 'CV1 2GT',
                      transmission: slotTransOptions.includes(primaryStudent?.transmission || 'Manual')
                        ? primaryStudent?.transmission || slotTransOptions[0]
                        : slotTransOptions[0],
                      promoApplied: false,
                    })
                  }
                  className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 text-base font-bold text-white bg-[#1B43B8] hover:bg-[#153594] rounded-lg"
                >
                  + Book Lesson / Block
                </button>
                <button
                  type="button"
                  onClick={() => void handleGdprExport()}
                  className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 text-base font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                  UK GDPR Data Export
                </button>
                {!authUser.mfaEnabled && !mfaSetupSecret && (
                  <button
                    type="button"
                    onClick={() => void handleStartMfaEnroll()}
                    className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 text-base font-semibold text-[#0A1B4D] bg-[#EEF2FC] border border-[#1B43B8]/30 rounded-lg hover:bg-[#E0E7FA]"
                  >
                    <Lock className="w-4 h-4" aria-hidden="true" />
                    Enable Authenticator 2FA
                  </button>
                )}
              </div>
            </section>

            {/* 4-Column Learner KPI Strip */}
            <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 leading-[1.5]">
              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <p className="text-[13px] font-medium text-slate-600">Hours Remaining</p>
                <p className="text-2xl font-extrabold font-mono tabular-nums text-[#0A1B4D] mt-1">
                  {derivedHoursRemaining} hrs
                </p>
                <p className="text-[13px] text-slate-600 font-mono tabular-nums mt-1">
                  {derivedHoursBooked}h booked · {derivedHoursCompleted}h driven
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <p className="text-[13px] font-medium text-slate-600">Lessons Taken</p>
                <p className="text-2xl font-extrabold font-mono tabular-nums text-[#0A1B4D] mt-1">
                  {derivedLessonsTaken}
                </p>
                <p className="text-[13px] text-slate-600 font-mono tabular-nums mt-1">
                  {upcomingLessons.length} upcoming scheduled
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <p className="text-[13px] font-medium text-slate-600">Total Paid &amp; Receipts</p>
                <p className="text-2xl font-extrabold font-mono tabular-nums text-emerald-700 mt-1">
                  £{derivedTotalPaid.toFixed(2)}
                </p>
                <p className="text-[13px] text-slate-600 font-mono tabular-nums mt-1">
                  {bookings.length} booking(s) · {financialReceipts.length} invoice(s)
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <p className="text-[13px] font-medium text-slate-600">DVSA Readiness · Refunds</p>
                <p className="text-2xl font-extrabold font-mono tabular-nums text-[#1B43B8] mt-1">
                  {dvsaSummary.percent}%
                </p>
                <p className="text-[13px] text-slate-600 font-mono tabular-nums mt-1">
                  {cancelledOrRefundedTotal} cancelled/refunded
                </p>
              </div>
            </section>

            {/* MFA Enrollment Card & Feedback */}
            {mfaSetupSecret && (
              <section className="bg-white border border-[#1B43B8]/40 rounded-xl p-5 space-y-3 leading-[1.5]">
                <h3 className="text-base font-bold text-slate-900">Complete TOTP Authenticator 2FA Setup</h3>
                <p className="text-[13px] text-slate-600">
                  Add this secret key in Google Authenticator / 1Password / Apple Passwords, then verify a 6-digit code:
                </p>
                <p className="font-mono text-[13px] bg-slate-100 px-3 py-2 rounded border border-slate-200 select-all">
                  {mfaSetupSecret}
                </p>
                {mfaSetupUri && (
                  <p className="text-[13px] font-mono text-slate-600 break-all">{mfaSetupUri}</p>
                )}
                <form onSubmit={handleVerifyMfaChallenge} className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value)}
                    placeholder="6-digit code"
                    className="min-h-[44px] px-3 py-2 text-base font-mono border border-slate-300 rounded-lg"
                  />
                  <button
                    type="submit"
                    className="min-h-[44px] px-4 py-2 text-base font-semibold text-white bg-[#1B43B8] rounded-lg"
                  >
                    Activate 2FA
                  </button>
                </form>
              </section>
            )}

            {mfaNotice && (
              <p className="text-[13px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-2.5 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                {mfaNotice}
              </p>
            )}

            {/* Learner Portal Sub-Navigation Tabs */}
            <nav
              aria-label="Learner dashboard sections"
              className="flex flex-wrap items-center gap-1.5 p-1.5 bg-white border border-slate-200 rounded-xl"
            >
              {(
                [
                  { id: 'overview', label: 'Overview & Book' },
                  { id: 'lessons', label: `Lessons Taken (${lessons.length})` },
                  { id: 'receipts', label: `Paid Email Receipts (${bookings.length + financialReceipts.length})` },
                  { id: 'skills', label: `DVSA 27 Skills (${dvsaSummary.percent}%)` },
                  { id: 'refunds', label: `Cancelled & Refunds (${cancelledOrRefundedTotal + refundRequests.length})` },
                ] as Array<{ id: LearnerPortalTab; label: string }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`min-h-[44px] px-3 sm:px-4 py-2 text-sm sm:text-base font-semibold rounded-lg transition-colors whitespace-nowrap ${
                    activeTab === tab.id
                      ? 'bg-[#0A1B4D] text-white shadow-xs'
                      : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </nav>

            {/* TAB 1: Overview & Book Open Slots */}
            {activeTab === 'overview' && (
              <div className="space-y-6">
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 leading-[1.5]">
                    <div className="border-b border-slate-200 pb-3 flex items-center justify-between gap-2">
                      <h2 className="text-base font-bold text-slate-900 inline-flex items-center gap-2">
                        <Clock className="w-4 h-4 text-[#1B43B8]" aria-hidden="true" />
                        Upcoming &amp; Recent Lessons.
                      </h2>
                      <button
                        type="button"
                        onClick={() => setActiveTab('lessons')}
                        className="min-h-[44px] px-2 text-base font-semibold text-[#1B43B8] hover:underline whitespace-nowrap"
                      >
                        Full lesson history
                      </button>
                    </div>
                    {lessons.length === 0 ? (
                      <p className="text-[13px] text-slate-600 py-3">
                        Once your Coventry instructor schedules your lessons, pickup times, addresses, and lesson recaps appear here.
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-200 text-[13px]">
                        {lessons.slice(0, 4).map((l) => {
                          const inst = instructorMap.get(l.instructorId);
                          return (
                            <div key={l.id} className="py-3 space-y-1">
                              <div className="flex items-center justify-between gap-2">
                                <p className="font-semibold text-slate-900">{l.focusTopic}</p>
                                <span
                                  className={`font-semibold ${
                                    l.status === 'Completed' ? 'text-emerald-700' : 'text-[#1B43B8]'
                                  }`}
                                >
                                  {l.status}
                                </span>
                              </div>
                              <p className="text-slate-600 font-mono tabular-nums">
                                {l.date} · {l.time} ({l.durationHours}h) · {l.pickupAddress} ({l.postcode})
                              </p>
                              {inst && (
                                <p className="text-slate-600">
                                  Instructor: {inst.name} · {inst.vehicle}
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </section>

                  <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 leading-[1.5]">
                    <div className="border-b border-slate-200 pb-3 flex items-center justify-between gap-2">
                      <h2 className="text-base font-bold text-slate-900 inline-flex items-center gap-2">
                        <Award className="w-4 h-4 text-[#AD7508]" aria-hidden="true" />
                        DVSA 27-Skill Readiness &amp; Instructor Notes.
                      </h2>
                      <button
                        type="button"
                        onClick={() => setActiveTab('skills')}
                        className="min-h-[44px] px-2 text-base font-semibold text-[#1B43B8] hover:underline whitespace-nowrap"
                      >
                        View all 27 skills
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[13px]">
                      <div className="p-3 rounded-lg bg-[#F7F8FB] border border-slate-200">
                        <p className="text-slate-600">Overall Mastery</p>
                        <p className="text-lg font-bold font-mono tabular-nums text-[#0A1B4D] mt-0.5">
                          {dvsaSummary.percent}% ({dvsaSummary.totalPoints}/{dvsaSummary.maxPoints})
                        </p>
                      </div>
                      <div className="p-3 rounded-lg bg-[#F7F8FB] border border-slate-200">
                        <p className="text-slate-600">Independent (5/5)</p>
                        <p className="text-lg font-bold font-mono tabular-nums text-emerald-700 mt-0.5">
                          {dvsaSummary.independentCount} / 27 skills
                        </p>
                      </div>
                    </div>
                    {primaryStudent?.lastAiSkillsSummary ? (
                      <p className="text-[13px] text-slate-700 bg-[#F7F8FB] border border-slate-200 rounded-lg p-3 leading-[1.5]">
                        <strong className="text-slate-900">Instructor coaching feedback:</strong>{' '}
                        {primaryStudent.lastAiSkillsSummary}
                      </p>
                    ) : (
                      <p className="text-[13px] text-slate-600">
                        {primaryStudent
                          ? `Assigned instructor: ${instructorMap.get(primaryStudent.instructorId)?.name || settings.leadInstructorName} · Next slot: ${primaryStudent.nextSlot}.`
                          : 'Your DVSA 27-skill scorecard updates after each completed lesson with your instructor.'}
                      </p>
                    )}
                  </section>
                </div>

                {/* Live Availability Schedule */}
                <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-5 leading-[1.5]">
                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-4">
                    <div>
                      <p className="text-[13px] font-semibold uppercase tracking-[0.05em] text-[#1B43B8]">
                        Live Coventry Schedule (Europe/London)
                      </p>
                      <h2 className="text-lg font-bold tracking-tight text-slate-900 mt-0.5">
                        Book Additional Lessons.
                      </h2>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 w-full sm:w-auto">
                      <input
                        type="date"
                        aria-label="Lesson date"
                        min={
                          availMeta?.autoReleaseShortNoticeEmptySlots
                            ? availMeta.todayUk || getUkTodayDate()
                            : availMeta?.openShortNoticeDates?.length
                              ? availMeta.openShortNoticeDates[0]
                              : availMeta?.standardBookingStartsDate ||
                                addUkCalendarDays(availMeta?.todayUk || getUkTodayDate(), availMeta?.advanceNoticeDays ?? 7)
                        }
                        value={slotDate}
                        onChange={(e) => setSlotDate(e.target.value)}
                        className="w-full min-h-[44px] px-3 py-2 text-[13px] font-mono border border-slate-300 rounded-lg bg-white"
                      />
                      <select
                        aria-label="Transmission"
                        value={slotTransmission}
                        onChange={(e) => setSlotTransmission(e.target.value as TransmissionType)}
                        className="w-full min-h-[44px] px-3 py-2 text-[13px] border border-slate-300 rounded-lg bg-white"
                      >
                        {slotTransOptions.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt === 'Automatic' ? 'Automatic (EV/Hybrid)' : 'Manual'}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label="Duration hours"
                        value={slotHours}
                        onChange={(e) => setSlotHours(Number(e.target.value))}
                        className="w-full min-h-[44px] px-3 py-2 text-[13px] border border-slate-300 rounded-lg bg-white"
                      >
                        <option value={2}>2 hrs (Recommended)</option>
                        <option value={1.5}>1.5 hrs</option>
                        <option value={1}>1 hr</option>
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <input
                      type="text"
                      aria-label="Pickup postcode"
                      value={slotPostcode}
                      onChange={(e) => setSlotPostcode(e.target.value.toUpperCase())}
                      placeholder="e.g. CV1 2GT"
                      className="min-h-[44px] px-3 py-2 text-[13px] font-mono uppercase border border-slate-300 rounded-lg bg-white"
                    />
                    <input
                      type="text"
                      aria-label="Pickup street address"
                      value={slotAddress}
                      onChange={(e) => setSlotAddress(e.target.value)}
                      placeholder="Street address (e.g. 42 Earlsdon St)"
                      className="sm:col-span-2 min-h-[44px] px-3 py-2 text-[13px] border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <p className="text-[12px] text-slate-600">
                    Working hours{' '}
                    <strong className="font-mono text-slate-800">
                      {availMeta?.workingHours?.earliestStartTime || '09:00'}–{availMeta?.workingHours?.latestFinishTime || '19:00'}
                    </strong>{' '}
                    · Online bookings start{' '}
                    <strong className="font-mono text-slate-800">
                      {availMeta?.standardBookingStartsDate || getDefaultUkDatePlusDays(availMeta?.advanceNoticeDays ?? 7)}
                    </strong>{' '}
                    ({availMeta?.advanceNoticeDays ?? 7} full days from today){' '}
                    {availMeta?.autoReleaseShortNoticeEmptySlots
                      ? '· Empty travel-safe gaps within 7 days enabled'
                      : '· No immediate availability unless released by the instructor'}{' '}
                    · Travel time (min 25 min gap or journey + 10 min safety) calculated automatically.
                  </p>
                  {availMeta?.dateBlocked && (
                    <div className="rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-[13px] text-amber-900">
                      {availMeta.dateBlockedReason || 'This date is currently blocked by the instructor.'}
                    </div>
                  )}
                  {loadingSlots ? (
                    <p className="text-base text-slate-600 py-4">Checking instructor diary availability…</p>
                  ) : availableSlots.length === 0 ? (
                    <p className="text-base text-slate-600 py-4">
                      {availMeta?.dateBlocked
                        ? 'No online slots are available on this blocked date. Please choose another date.'
                        : `No open slots left for that date/transmission/location filter. Try another date or call ${settings.phoneNumber}.`}
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                      {availableSlots.slice(0, 6).map((slot) => {
                        const pkgInfo = getSlotPackageInfo(slot.durationHours, settings);
                        return (
                          <div
                            key={`${slot.instructorId}-${slot.date}-${slot.time}`}
                            className="p-3.5 sm:p-4 rounded-xl border border-slate-200 bg-[#F7F8FB] flex flex-col gap-3 min-w-0"
                          >
                            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200/80 min-w-0">
                              <p className="text-[13px] sm:text-base font-bold text-slate-900 font-mono tabular-nums whitespace-nowrap min-w-0 truncate">
                                {slot.date} · {slot.time} ({slot.durationHours}h)
                              </p>
                              <span className="text-[13px] sm:text-sm font-mono font-bold text-[#1B43B8] tabular-nums shrink-0 whitespace-nowrap">
                                £{pkgInfo.priceGbp.toFixed(2)}
                              </span>
                            </div>
                            <div className="space-y-0.5 min-w-0">
                              {slot.withinSevenDayWindow && (
                                <p className="text-[12px] font-semibold text-amber-800">
                                  {slot.availabilityType === 'instructor_released'
                                    ? 'Instructor released'
                                    : 'Short-notice empty slot'}
                                </p>
                              )}
                              <p className="text-[13px] font-semibold text-[#1B43B8] truncate">
                                {slot.instructorName}
                              </p>
                              <p className="text-[13px] text-slate-600 truncate">{slot.vehicle}</p>
                              {typeof slot.travelEstimatedMinutes === 'number' &&
                                (slot.requiredBufferMinutes ||
                                  slot.requiredBufferBeforeMinutes ||
                                  slot.requiredBufferAfterMinutes) ? (
                                <p className="text-[12px] font-mono text-emerald-700 pt-0.5">
                                  {slot.travelEstimatedMinutes}m drive + {slot.safetyAllowanceMinutes ?? 5}m safety ={' '}
                                  {slot.requiredBufferMinutes ||
                                    Math.max(
                                      slot.requiredBufferBeforeMinutes || 0,
                                      slot.requiredBufferAfterMinutes || 0
                                    )}
                                  m buffer
                                </p>
                              ) : null}
                            </div>
                            <div className="flex flex-col gap-1.5 pt-1 mt-auto">
                              <button
                                type="button"
                                onClick={() => openSlotPaymentModal(slot)}
                                className="w-full min-h-[44px] px-4 py-2.5 text-base font-semibold text-white bg-[#1B43B8] hover:bg-[#153594] rounded-lg whitespace-nowrap transition-colors"
                              >
                                Book Slot
                              </button>
                              <span className="text-[12px] text-slate-600 text-center">
                                Free cancellation 24+ hrs before.
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                  {settings.bankTransferEnabled !== false && (
                    <div className="pt-2">
                      <BankTransferDetailsBox settings={settings} compact />
                    </div>
                  )}
                </section>

                <section className="bg-white border border-sky-200 rounded-xl p-4 sm:p-6 space-y-4 leading-[1.5]">
                  <div className="border-b border-sky-100 pb-3">
                    <p className="text-[12px] font-mono font-semibold uppercase tracking-[0.05em] text-[#1B43B8]">
                      Manual Lessons &amp; Intensive Courses
                    </p>
                    <h2 className="text-lg font-bold text-[#061133] mt-0.5">
                      Lesson &amp; Course Prices
                    </h2>
                  </div>
                  <PricingTabsSection
                    settings={settings}
                    compact
                    onSelectPackage={(pkg, targetTransmission) =>
                      onOpenCheckout({
                        packageId: pkg.id,
                        postcode: authUser.postcode || 'CV1 2GT',
                        transmission: targetTransmission,
                        promoApplied: false,
                      })
                    }
                  />
                </section>
              </div>
            )}

            {/* TAB 2: Lessons Taken & Logbook */}
            {activeTab === 'lessons' && (
              <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5 leading-[1.5]">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
                  <div>
                    <h2 className="text-base font-bold text-slate-900 inline-flex items-center gap-2">
                      <CalendarDays className="w-4 h-4 text-[#1B43B8]" aria-hidden="true" />
                      Lessons Taken &amp; Training Logbook.
                    </h2>
                    <p className="text-[13px] text-slate-600 mt-0.5 font-mono tabular-nums">
                      {derivedHoursCompleted}h driven · {derivedHoursRemaining}h remaining out of {derivedHoursBooked}h booked
                    </p>
                  </div>
                  <div className="inline-flex flex-wrap p-0.5 bg-slate-100 rounded-lg">
                    {(
                      [
                        { id: 'all', label: `All (${lessons.length})` },
                        { id: 'completed', label: `Lessons Taken (${completedLessons.length})` },
                        { id: 'upcoming', label: `Upcoming (${upcomingLessons.length})` },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setLessonFilter(f.id)}
                        className={`min-h-[44px] px-3.5 py-2 rounded-md text-base font-medium ${
                          lessonFilter === f.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-700'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredLessons.length === 0 ? (
                  <p className="text-base text-slate-600 py-6 text-center">
                    No lesson entries match this filter yet.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-200">
                    {filteredLessons.map((lesson) => {
                      const inst = instructorMap.get(lesson.instructorId);
                      return (
                        <div key={lesson.id} className="py-4 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <p className="text-base font-bold text-slate-900">{lesson.focusTopic}</p>
                              <p className="text-[13px] text-slate-600 font-mono tabular-nums mt-0.5">
                                {lesson.date} · {lesson.time} · {lesson.durationHours}h ({lesson.transmission}) ·{' '}
                                {lesson.pickupAddress} ({lesson.postcode})
                              </p>
                            </div>
                            <span
                              className={`text-[13px] font-semibold px-2.5 py-1 rounded ${
                                lesson.status === 'Completed'
                                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                  : lesson.status === 'En Route'
                                    ? 'bg-amber-50 text-amber-900 border border-amber-200'
                                    : 'bg-[#EEF2FC] text-[#1B43B8] border border-[#1B43B8]/25'
                              }`}
                            >
                              {lesson.status === 'Completed' ? 'Lesson Taken (Completed)' : lesson.status}
                            </span>
                          </div>
                          {inst && (
                            <p className="text-[13px] text-slate-600">
                              Instructor: <strong>{inst.name}</strong> ({inst.vehicle})
                            </p>
                          )}
                          {lesson.lastRecap && (
                            <p className="text-[13px] text-slate-700 bg-[#F7F8FB] border border-slate-200 rounded-lg px-3 py-2 leading-[1.5]">
                              <strong>Lesson Recap:</strong> {lesson.lastRecap}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {/* TAB 3: Paid Email Receipts */}
            {activeTab === 'receipts' && (
              <div className="space-y-6">
                <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 leading-[1.5]">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
                    <div>
                      <h2 className="text-base font-bold text-slate-900 inline-flex items-center gap-2">
                        <Receipt className="w-4 h-4 text-[#1B43B8]" aria-hidden="true" />
                        Booking &amp; Paid Email Receipts ({bookings.length}).
                      </h2>
                      <p className="text-[13px] text-slate-600 mt-0.5">
                        Issued to <strong>{authUser.email}</strong>. Booking requests remain provisional until paid (automated reminders at 5 days, 3-day payment deadline &amp; 48h prior; confirmed slots cancelled 24+ hrs ahead receive a full refund or free reschedule).
                      </p>
                    </div>
                  </div>

                  {receiptFeedback && (
                    <p className="text-[13px] font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3.5 py-2.5">
                      {receiptFeedback}
                    </p>
                  )}

                  {bookings.length === 0 ? (
                    <p className="text-base text-slate-600 py-4">
                      No booking receipts linked to {authUser.email} yet.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-200">
                      {bookings.map((b) => (
                        <div
                          key={b.id}
                          className="py-4 flex flex-col md:flex-row md:items-center justify-between gap-4 text-[13px]"
                        >
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono font-bold text-slate-900">{b.id}</span>
                              <span className="text-slate-600">·</span>
                              <span className="font-semibold text-slate-900">
                                {b.packageLabel} ({b.transmission})
                              </span>
                              <span className="text-slate-600">·</span>
                              <span
                                className={`font-semibold uppercase ${
                                  b.status === 'paid' || b.status === 'confirmed' || b.status === 'completed'
                                    ? 'text-emerald-700'
                                    : b.status === 'cancelled'
                                      ? 'text-rose-700'
                                      : 'text-amber-800'
                                }`}
                              >
                                {b.status}
                              </span>
                            </div>
                            <p className="text-slate-600 font-mono tabular-nums">
                              {new Date(b.createdAt).toLocaleDateString('en-GB')} · {b.hours}h · {b.postcode} ·{' '}
                              {b.paymentMethod === 'stripe_checkout' ? 'Stripe Card Checkout' : 'Direct / Bank'}
                              {b.discountPence > 0 ? ` · Discount -£${(b.discountPence / 100).toFixed(2)}` : ''}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-3 shrink-0">
                            <span className="text-base font-extrabold font-mono tabular-nums text-slate-900">
                              £{(b.amountPence / 100).toFixed(2)}
                            </span>
                            <button
                              type="button"
                              disabled={receiptBusyId === b.id}
                              onClick={() => void handleRequestEmailReceipt(b)}
                              className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 text-base font-semibold text-white bg-[#0A1B4D] hover:bg-[#1B43B8] disabled:opacity-60 rounded-lg"
                            >
                              <Mail className="w-4 h-4" aria-hidden="true" />
                              {receiptBusyId === b.id ? 'Generating…' : 'Email / View Receipt'}
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* Ledger Payment Receipts recorded directly by Instructor / Admin */}
                {financialReceipts.length > 0 && (
                  <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 leading-[1.5]">
                    <h3 className="text-base font-bold text-slate-900 inline-flex items-center gap-2 border-b border-slate-200 pb-3 w-full">
                      <FileText className="w-4 h-4 text-[#1B43B8]" aria-hidden="true" />
                      Instructor &amp; Office Payment Receipts ({financialReceipts.length})
                    </h3>
                    <div className="divide-y divide-slate-200 text-[13px]">
                      {financialReceipts.map((fin) => (
                        <div key={fin.id} className="py-3 flex items-center justify-between gap-3">
                          <div>
                            <p className="font-semibold text-slate-900">{fin.description}</p>
                            <p className="text-slate-600 font-mono tabular-nums mt-0.5">
                              {fin.reference} · {fin.date} {fin.time || ''} · {fin.instructorName || 'Academy'} ·{' '}
                              {fin.status}
                            </p>
                          </div>
                          <span className="font-mono font-bold text-slate-900 tabular-nums text-base">
                            £{fin.amount.toFixed(2)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {/* Official Formatted Email Receipt Preview & Print/Download */}
                {activeReceiptPreview && (
                  <section className="bg-white border-2 border-[#1B43B8]/35 rounded-xl p-6 space-y-4 leading-[1.5]">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
                      <div>
                        <p className="text-[13px] font-mono uppercase tracking-[0.05em] text-[#1B43B8] font-bold">
                          Official Receipt Copy · {activeReceiptPreview.booking.id}
                        </p>
                        <p className="text-[13px] text-slate-600">
                          Recipient: {activeReceiptPreview.booking.email} · Issued{' '}
                          {new Date(activeReceiptPreview.sentAt).toLocaleString('en-GB')}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => window.print()}
                          className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 text-base font-semibold text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
                        >
                          <Printer className="w-4 h-4" aria-hidden="true" />
                          Print / PDF
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleDownloadReceiptFile(activeReceiptPreview.booking, activeReceiptPreview.html)
                          }
                          className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 text-base font-semibold text-white bg-[#1B43B8] hover:bg-[#153594] rounded-lg"
                        >
                          <Download className="w-4 h-4" aria-hidden="true" />
                          Download Receipt
                        </button>
                        <button
                          type="button"
                          aria-label="Close receipt preview"
                          onClick={() => setActiveReceiptPreview(null)}
                          className="w-11 h-11 min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-slate-600 hover:text-slate-900 rounded-lg"
                        >
                          <X className="w-5 h-5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[13px] bg-[#F7F8FB] border border-slate-200 rounded-xl p-4">
                      <div>
                        <p className="text-slate-600">Learner &amp; Email</p>
                        <p className="font-semibold text-slate-900">
                          {activeReceiptPreview.booking.name} ({activeReceiptPreview.booking.email})
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-600">Package &amp; Hours</p>
                        <p className="font-semibold text-slate-900">
                          {activeReceiptPreview.booking.packageLabel} ({activeReceiptPreview.booking.hours}h ·{' '}
                          {activeReceiptPreview.booking.transmission})
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-600">Coventry Pick-Up Postcode</p>
                        <p className="font-mono font-semibold text-slate-900">
                          {activeReceiptPreview.booking.postcode}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-600">Total Amount · Status</p>
                        <p className="font-mono font-bold text-emerald-700">
                          £{(activeReceiptPreview.booking.amountPence / 100).toFixed(2)} ·{' '}
                          {activeReceiptPreview.booking.status.toUpperCase()}
                        </p>
                      </div>
                    </div>
                  </section>
                )}

                {receiptDispatches.length > 0 && (
                  <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-2 leading-[1.5]">
                    <h3 className="text-[13px] font-mono font-bold uppercase tracking-[0.05em] text-slate-600">
                      Recent Email Receipt Dispatches
                    </h3>
                    <div className="divide-y divide-slate-100 text-[13px]">
                      {receiptDispatches.slice(0, 6).map((d) => (
                        <div key={d.id} className="py-2 flex items-center justify-between gap-2">
                          <span>
                            <strong>{d.bookingId}</strong> · {d.subject}
                          </span>
                          <span className="font-mono text-slate-600 tabular-nums">
                            {new Date(d.sentAt).toLocaleString('en-GB')}
                          </span>
                        </div>
                      ))}
                    </div>
                  </section>
                )}
              </div>
            )}

            {/* TAB 4: Full 27 DVSA Ready to Pass? Skills Scorecard */}
            {activeTab === 'skills' && (
              <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-6 leading-[1.5]">
                <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 pb-4">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      Official DVSA 27-Skill “Ready to Pass?” Tracker.
                    </h2>
                    <p className="text-[13px] text-slate-600 mt-0.5">
                      Each skill is scored 0 (Not started) to 5 (Independent) by your Ignite Driving Academy instructor.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-4 text-[13px] font-mono tabular-nums">
                    <span className="font-bold text-[#0A1B4D]">
                      {dvsaSummary.percent}% overall ({dvsaSummary.totalPoints}/{dvsaSummary.maxPoints})
                    </span>
                    <span className="text-emerald-700 font-semibold">
                      {dvsaSummary.independentCount}/27 Independent
                    </span>
                    <span className="text-[#1B43B8] font-semibold">
                      {dvsaSummary.practisingCount} Practising
                    </span>
                  </div>
                </div>

                <div className="space-y-6">
                  {DVSA_SKILL_CATEGORIES.map((category) => {
                    const catSkills = DVSA_27_SKILLS.filter((s) => s.category === category);
                    return (
                      <div key={category} className="space-y-2.5">
                        <h3 className="text-[13px] font-mono font-bold uppercase tracking-[0.05em] text-[#1B43B8] border-b border-slate-100 pb-1.5">
                          {category}
                        </h3>
                        <div className="divide-y divide-slate-100">
                          {catSkills.map((skill) => {
                            const lvl = primaryStudent?.dvsaSkills?.[skill.id] ?? 0;
                            const meta = DVSA_SKILL_LEVELS[lvl] || DVSA_SKILL_LEVELS[0];
                            return (
                              <div
                                key={skill.id}
                                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                              >
                                <div className="min-w-0 max-w-2xl">
                                  <p className="text-base font-bold text-slate-900">
                                    <span className="font-mono text-slate-600 mr-1.5">
                                      {String(skill.number).padStart(2, '0')}.
                                    </span>
                                    {skill.title}
                                  </p>
                                  <p className="text-[13px] text-slate-600 mt-0.5">{skill.summary}</p>
                                </div>
                                <div className="flex items-center gap-3 shrink-0">
                                  <div className="w-24 h-2 bg-slate-100 rounded-full overflow-hidden">
                                    <div
                                      className={`h-full rounded-full ${
                                        lvl === 5
                                          ? 'bg-emerald-600'
                                          : lvl >= 3
                                            ? 'bg-[#1B43B8]'
                                            : lvl >= 1
                                              ? 'bg-amber-500'
                                              : 'bg-slate-300'
                                      }`}
                                      style={{ width: `${(lvl / 5) * 100}%` }}
                                    />
                                  </div>
                                  <span
                                    className={`text-[13px] font-semibold px-2 py-0.5 rounded font-mono tabular-nums whitespace-nowrap ${meta.badgeClass}`}
                                  >
                                    {lvl}/5 · {meta.label}
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* TAB 5: Cancelled Lessons, Refunded History & 14-Day Refund / 24h Cancellation Requests */}
            {activeTab === 'refunds' && (
              <>
              <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5 leading-[1.5]">
                <div className="border-b border-slate-200 pb-3">
                  <h2 className="text-base font-bold text-slate-900 inline-flex items-center gap-2">
                    <RotateCcw className="w-4 h-4 text-[#AD7508]" aria-hidden="true" />
                    Cancelled Bookings, Refunds &amp; 24-Hour Notice Requests.
                  </h2>
                  <p className="text-[13px] text-slate-600 mt-0.5">
                    Free cancellation 24+ hrs before (full refund or free reschedule). Late cancellation inside 24 hours: full charge for the entire duration of the lesson, No Refund.
                  </p>
                </div>

                {cancelledBookings.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-[13px] font-mono font-bold uppercase tracking-[0.05em] text-rose-700">
                      Cancelled Bookings ({cancelledBookings.length})
                    </h3>
                    <div className="divide-y divide-slate-200 border border-rose-200 bg-rose-50/40 rounded-xl px-4 text-[13px]">
                      {cancelledBookings.map((cb) => (
                        <div key={cb.id} className="py-3 flex items-center justify-between gap-2">
                          <span>
                            <strong className="font-mono">{cb.id}</strong> · {cb.packageLabel} ({cb.hours}h) ·{' '}
                            {new Date(cb.createdAt).toLocaleDateString('en-GB')}
                          </span>
                          <span className="font-mono font-bold text-rose-700">
                            CANCELLED · £{(cb.amountPence / 100).toFixed(2)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {bookings.length > 0 ? (
                  <form onSubmit={handleSubmitRefundRequest} className="grid grid-cols-1 md:grid-cols-12 gap-3">
                    <select
                      value={refundBookingId}
                      onChange={(e) => setRefundBookingId(e.target.value)}
                      className="md:col-span-3 min-h-[44px] px-3 py-2 text-base border border-slate-300 rounded-lg bg-white"
                    >
                      {bookings.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.id} — £{(b.amountPence / 100).toFixed(2)} ({b.status})
                        </option>
                      ))}
                    </select>
                    <select
                      value={refundType}
                      onChange={(e) => setRefundType(e.target.value as RefundRequestRecord['requestType'])}
                      className="md:col-span-3 min-h-[44px] px-3 py-2 text-base border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="14_day_unused_refund">14-Day Unused Refund</option>
                      <option value="24h_notice_cancellation">24h+ Notice Cancellation</option>
                      <option value="emergency_waiver">Genuine Emergency Waiver</option>
                    </select>
                    <input
                      type="text"
                      required
                      minLength={5}
                      value={refundReason}
                      onChange={(e) => setRefundReason(e.target.value)}
                      placeholder="Reason / preferred refund or credit option"
                      className="md:col-span-4 min-h-[44px] px-3 py-2 text-base border border-slate-300 rounded-lg"
                    />
                    <button
                      type="submit"
                      className="md:col-span-2 min-h-[44px] px-4 py-2 text-base font-semibold text-white bg-[#0A1B4D] hover:bg-[#1B43B8] rounded-lg"
                    >
                      Submit Request
                    </button>
                  </form>
                ) : (
                  <p className="text-base text-slate-600">
                    Create a booking first to request a cancellation, credit, or 14-day unused refund.
                  </p>
                )}

                {refundFeedback && <p className="text-[13px] font-medium text-[#1B43B8]">{refundFeedback}</p>}

                {refundRequests.length > 0 && (
                  <div className="divide-y divide-slate-200 pt-2 text-[13px]">
                    {refundRequests.map((r) => (
                      <div key={r.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                        <span>
                          <strong className="font-mono">{r.bookingId}</strong> · {r.requestType.replace(/_/g, ' ')} ·{' '}
                          {r.reason}
                        </span>
                        <span
                          className={`font-mono font-semibold px-2 py-0.5 rounded ${
                            r.status === 'approved_refund' || r.status === 'approved_credit'
                              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                              : r.status === 'declined'
                                ? 'bg-rose-50 text-rose-800 border border-rose-200'
                                : 'bg-amber-50 text-amber-900 border border-amber-200'
                          }`}
                        >
                          {r.status.replace(/_/g, ' ').toUpperCase()}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
              <LearnerPaymentsAndRightsPanel
                learnerEmail={authUser.email}
                learnerName={authUser.fullName || authUser.email}
              />
              </>
            )}
          </div>
        )}
      </main>

      {/* Booking & Bank Transfer Payment Confirmation Modal */}
      {pendingSlot && (() => {
        const pkgInfo = getSlotPackageInfo(pendingSlot.durationHours, settings);
        const handleConfirmBankBooking = async (e: React.FormEvent) => {
          e.preventDefault();
          setSlotError(null);
          const cleanName = sanitizeInput(slotFullName, 80).trim();
          const cleanEmail = sanitizeEmail(slotEmail);
          const cleanPhone = sanitizeInput(slotPhone, 24).trim();
          const cleanPostcode = sanitizeInput(slotPostcodeModal, 12).trim().toUpperCase();
          const cleanAddress = sanitizeInput(slotAddressModal, 160).trim();

          if (cleanName.length < 2) {
            setSlotError('Please enter your full name.');
            return;
          }
          if (!isValidEmail(cleanEmail)) {
            setSlotError('Please enter a valid email address.');
            return;
          }
          if (cleanPhone && cleanPhone.replace(/\D/g, '').length < 9) {
            setSlotError('Please enter a valid UK mobile or landline number.');
            return;
          }
          if (!isCoventryPostcode(cleanPostcode)) {
            setSlotError('Pick-up covers Coventry postcodes only (CV1–CV6, e.g. CV1 2GT).');
            return;
          }
          const todayUk = availMeta?.todayUk || getUkTodayDate();
          const standardStart =
            availMeta?.standardBookingStartsDate ||
            addUkCalendarDays(todayUk, availMeta?.advanceNoticeDays ?? 7);
          if (pendingSlot.date < todayUk) {
            setSlotError('That date is in the past. Please choose a future date.');
            return;
          }
          if (
            pendingSlot.date < standardStart &&
            !availMeta?.autoReleaseShortNoticeEmptySlots &&
            !(availMeta?.openShortNoticeDates || []).includes(pendingSlot.date)
          ) {
            setSlotError(
              `Online bookings start from ${standardStart} (${availMeta?.advanceNoticeDays ?? 7} full days from today), unless the instructor has opened a slot on ${pendingSlot.date}.`
            );
            return;
          }
          if (!slotAcceptedTerms) {
            setSlotError('Please accept the Terms & Conditions and Privacy Policy to confirm.');
            return;
          }

          setSlotSubmitting(true);
          try {
            const res = await fetch(getApiUrl('/api/checkout'), {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                packageId: pkgInfo.packageId,
                transmission: slotTransmission,
                name: cleanName,
                email: cleanEmail,
                phone: cleanPhone || undefined,
                postcode: cleanPostcode,
                pickupAddress: cleanAddress || undefined,
                lessonDate: pendingSlot.date,
                lessonTime: pendingSlot.time,
                instructorId: pendingSlot.instructorId,
                paymentMethod: 'bank_or_direct',
              }),
            });
            const { data, text } = await readJsonSafe<{
              error?: string;
              bookingId?: string;
              totalAmount?: number;
              status?: string;
            }>(res);
            if (!res.ok || !data?.bookingId) {
              throw new Error(
                extractResponseError(res, data, text, 'Could not confirm your booking. Please try again.')
              );
            }
            setSlotReceipt({
              bookingId: data.bookingId,
              totalAmount: typeof data.totalAmount === 'number' ? data.totalAmount : pkgInfo.priceGbp,
              date: pendingSlot.date,
              time: pendingSlot.time,
              durationHours: pendingSlot.durationHours,
              postcode: cleanPostcode,
              status: data.status || 'pending',
            });
            if (authToken) {
              void loadCustomerWorkspace(authToken);
            }
            void loadAvailability();
          } catch (err) {
            setSlotError(
              err instanceof Error ? err.message : 'Unable to save booking right now. Please try again.'
            );
          } finally {
            setSlotSubmitting(false);
          }
        };

        return (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#040B20]/70 backdrop-blur-[2px] p-0 sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="slot-payment-modal-title"
          >
            <div className="w-full max-w-xl max-h-[92vh] overflow-y-auto bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl border border-slate-200">
              <div className="sticky top-0 z-10 bg-white border-b border-slate-200 px-5 py-4 flex items-center justify-between gap-3">
                <div>
                  <h2 id="slot-payment-modal-title" className="text-lg font-bold text-[#061133]">
                    {slotReceipt ? 'Booking Request Received' : 'Confirm Slot & Payment Details'}
                  </h2>
                  <p className="text-xs text-slate-600 mt-0.5">
                    {slotReceipt
                      ? `Reference ${slotReceipt.bookingId}`
                      : `${pendingSlot.date} · ${pendingSlot.time} (${pendingSlot.durationHours}h)`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={closeSlotPaymentModal}
                  aria-label="Close booking confirmation modal"
                  className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>

              <div className="p-5 space-y-4">
                {slotReceipt ? (
                  <div className="space-y-4">
                    <div className="rounded-xl border border-sky-200 bg-sky-50 p-4 flex items-start gap-3">
                      <CheckCircle2 className="w-5 h-5 text-[#1B43B8] shrink-0 mt-0.5" aria-hidden="true" />
                      <div className="space-y-1 text-sm text-slate-800">
                        <p className="font-bold text-[#061133]">
                          Booking submitted — pending payment verification
                        </p>
                        <p className="text-xs sm:text-[13px] text-slate-700 leading-relaxed">
                          Bank transfer details are sent securely on WhatsApp or email once your lesson slot is confirmed. Keep reference{' '}
                          <strong className="font-mono text-[#061133]">{slotReceipt.bookingId}</strong> handy.
                        </p>
                      </div>
                    </div>

                    <dl className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-[#F7F8FB] p-4 text-xs sm:text-sm">
                      <div>
                        <dt className="text-slate-500">Date &amp; Time</dt>
                        <dd className="font-mono font-semibold text-slate-900 mt-0.5">
                          {slotReceipt.date} · {slotReceipt.time}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-slate-500">Duration</dt>
                        <dd className="font-semibold text-slate-900 mt-0.5">
                          {slotReceipt.durationHours} hour{slotReceipt.durationHours === 1 ? '' : 's'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-slate-500">Pickup Postcode</dt>
                        <dd className="font-mono font-semibold text-slate-900 mt-0.5">
                          {slotReceipt.postcode}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-slate-500">Total Price</dt>
                        <dd className="font-mono font-bold text-[#1B43B8] mt-0.5">
                          £{slotReceipt.totalAmount.toFixed(2)}
                        </dd>
                      </div>
                    </dl>

                    <BankTransferDetailsBox
                      settings={settings}
                      amountGbp={slotReceipt.totalAmount}
                      referenceId={slotReceipt.bookingId}
                      compact
                    />

                    <button
                      type="button"
                      onClick={closeSlotPaymentModal}
                      className="w-full min-h-[44px] px-4 py-2.5 text-base font-semibold text-white bg-[#1B43B8] hover:bg-[#153594] rounded-lg transition-colors"
                    >
                      Done
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleConfirmBankBooking} className="space-y-4">
                    {/* Selected Slot Summary */}
                    <div className="rounded-xl border border-slate-200 bg-[#F7F8FB] p-4">
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs sm:text-sm">
                        <div>
                          <span className="block text-[12px] text-slate-500">Date</span>
                          <span className="font-mono font-bold text-slate-900">{pendingSlot.date}</span>
                        </div>
                        <div>
                          <span className="block text-[12px] text-slate-500">Time</span>
                          <span className="font-mono font-bold text-slate-900">{pendingSlot.time}</span>
                        </div>
                        <div>
                          <span className="block text-[12px] text-slate-500">Duration</span>
                          <span className="font-bold text-slate-900">{pendingSlot.durationHours}h ({slotTransmission})</span>
                        </div>
                        <div>
                          <span className="block text-[12px] text-slate-500">Total Price</span>
                          <span className="font-mono font-bold text-[#1B43B8] text-base">
                            £{pkgInfo.priceGbp.toFixed(2)}
                          </span>
                        </div>
                      </div>
                      <div className="mt-2.5 pt-2.5 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                        <span>
                          Pickup postcode:{' '}
                          <strong className="font-mono text-slate-900">
                            {slotPostcodeModal || 'CV1 2GT'}
                          </strong>
                        </span>
                        <span className="text-[#1B43B8] font-medium">{pendingSlot.instructorName}</span>
                      </div>
                    </div>

                    {/* Bank Transfer Details Box (no installment / deposit options) */}
                    <BankTransferDetailsBox
                      settings={settings}
                      amountGbp={pkgInfo.priceGbp}
                      compact
                    />

                    {/* Pupil Details */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label
                          htmlFor="slot-modal-name"
                          className="block text-xs font-medium text-slate-700 mb-1"
                        >
                          Full name
                        </label>
                        <input
                          id="slot-modal-name"
                          type="text"
                          required
                          value={slotFullName}
                          onChange={(e) => setSlotFullName(e.target.value)}
                          placeholder="Your full name"
                          className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="slot-modal-email"
                          className="block text-xs font-medium text-slate-700 mb-1"
                        >
                          Email address
                        </label>
                        <input
                          id="slot-modal-email"
                          type="email"
                          required
                          value={slotEmail}
                          onChange={(e) => setSlotEmail(e.target.value)}
                          placeholder="you@example.com"
                          className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="slot-modal-phone"
                          className="block text-xs font-medium text-slate-700 mb-1"
                        >
                          UK mobile number
                        </label>
                        <input
                          id="slot-modal-phone"
                          type="tel"
                          value={slotPhone}
                          onChange={(e) => setSlotPhone(e.target.value)}
                          placeholder="07XXX XXXXXX"
                          className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="slot-modal-postcode"
                          className="block text-xs font-medium text-slate-700 mb-1"
                        >
                          Pickup postcode (CV1–CV6)
                        </label>
                        <input
                          id="slot-modal-postcode"
                          type="text"
                          required
                          value={slotPostcodeModal}
                          onChange={(e) => setSlotPostcodeModal(e.target.value.toUpperCase())}
                          placeholder="CV1 2GT"
                          className="w-full min-h-[42px] px-3 py-2 text-sm font-mono uppercase border border-slate-300 rounded-lg bg-white"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label
                          htmlFor="slot-modal-address"
                          className="block text-xs font-medium text-slate-700 mb-1"
                        >
                          Pickup street address (optional)
                        </label>
                        <input
                          id="slot-modal-address"
                          type="text"
                          value={slotAddressModal}
                          onChange={(e) => setSlotAddressModal(e.target.value)}
                          placeholder="Street address (e.g. 42 Earlsdon St)"
                          className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                        />
                      </div>
                    </div>

                    <label className="flex items-start gap-2.5 text-xs text-slate-600 cursor-pointer leading-relaxed">
                      <input
                        type="checkbox"
                        required
                        checked={slotAcceptedTerms}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setSlotAcceptedTerms(checked);
                          if (checked && slotError && slotError.toLowerCase().includes('terms')) {
                            setSlotError(null);
                          }
                        }}
                        className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#1B43B8] shrink-0"
                      />
                      <span>
                        I agree to the{' '}
                        <button
                          type="button"
                          onClick={() => onOpenLegalDoc('terms')}
                          className="text-[#1B43B8] font-semibold underline"
                        >
                          Terms &amp; Conditions
                        </button>{' '}
                        (free cancellation 24+ hrs before, CV1–CV6 pick-up only) and{' '}
                        <button
                          type="button"
                          onClick={() => onOpenLegalDoc('privacy')}
                          className="text-[#1B43B8] font-semibold underline"
                        >
                          Privacy Policy
                        </button>
                        .
                      </span>
                    </label>

                    {slotError && (
                      <p className="text-sm font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                        {slotError}
                      </p>
                    )}

                    <div className="flex flex-col gap-2 pt-1">
                      <button
                        type="submit"
                        disabled={slotSubmitting || !slotAcceptedTerms}
                        className="w-full min-h-[46px] px-4 py-3 text-sm sm:text-base font-semibold text-white bg-[#1B43B8] hover:bg-[#153594] disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors"
                      >
                        {slotSubmitting
                          ? 'Saving booking…'
                          : 'Confirm Booking Request'}
                      </button>
                      {!slotAcceptedTerms && (
                        <p className="text-[12px] text-amber-800 text-center font-medium">
                          Tick the Terms &amp; Conditions box above to enable booking.
                        </p>
                      )}
                      <p className="text-[12px] text-slate-600 text-center">
                        Free cancellation 24+ hrs before. We&apos;ll send bank transfer details securely on WhatsApp or email once your slot is confirmed.
                      </p>
                    </div>
                  </form>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
