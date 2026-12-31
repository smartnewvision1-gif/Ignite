import { useState, useEffect } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  Lock,
  Mail,
  MessageCircle,
  PhoneCall,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { BookingRecord, LegalDocId, LessonPackage, SiteSettings, TransmissionType } from '../types';
import {
  ALL_LESSON_PACKAGES,
  HOT_OFFER_PACKAGES,
  INTENSIVE_PACKAGES,
  LESSON_PACKAGES,
  SINGLE_LESSON_PACKAGES,
  TEST_DAY_HIRE_PACKAGES,
  getPackagePrice,
} from '../data/seedData';
import {
  isCoventryPostcode,
  isValidEmail,
  sanitizeEmail,
  sanitizeInput,
} from '../lib/sanitize';
import { getApiUrl } from '../lib/portalConfig';
import {
  addUkCalendarDays,
  extractResponseError,
  getUkTodayDate,
  readJsonSafe,
} from '../lib/safeJson';
import {
  DEFAULT_ADMIN_COPY_EMAIL,
  calculatePaymentBreakdown,
  formatAdminCopyText,
  formatMoneyGbp,
  type CheckoutPaymentMethod,
} from '../lib/stripeFees';
import { BankTransferDetailsBox } from './BankTransferDetailsBox';

interface CheckoutModalProps {
  open: boolean;
  onClose: () => void;
  initialPackageId: LessonPackage['id'];
  initialPostcode: string;
  initialTransmission: TransmissionType;
  initialPromoApplied: boolean;
  initialLessonDate?: string;
  initialLessonTime?: string;
  initialPickupAddress?: string;
  initialInstructorId?: string;
  settings: SiteSettings;
  onCompleteBooking: (booking: BookingRecord) => void;
  onOpenLegalDoc: (doc: LegalDocId) => void;
}

interface TravelPreviewState {
  loading: boolean;
  available?: boolean;
  message?: string;
  estimatedMinutes?: number;
  safetyAllowanceMinutes?: number;
  requiredBufferMinutes?: number;
  source?: string;
  trafficAware?: boolean;
  conflictType?: string;
}

interface TravelJourneyInfo {
  estimatedMinutes?: number;
  requiredBufferMinutes?: number;
  source?: string;
  trafficAware?: boolean;
}

interface TravelEvaluationInfo {
  available?: boolean;
  beforeJourney?: TravelJourneyInfo;
  afterJourney?: TravelJourneyInfo;
  requiredBufferBeforeMinutes?: number;
  requiredBufferAfterMinutes?: number;
  conflict?: { type?: string; message?: string };
}

interface TravelEstimateApiResponse {
  available?: boolean;
  safetyAllowanceMinutes?: number;
  evaluation?: TravelEvaluationInfo;
  beforeJourney?: TravelJourneyInfo;
  afterJourney?: TravelJourneyInfo;
  requiredBufferBeforeMinutes?: number;
  requiredBufferAfterMinutes?: number;
  conflict?: { type?: string; message?: string };
  error?: string;
}

interface CheckoutApiResponse {
  bookingId?: string;
  packageLabel?: string;
  hours?: number;
  lessonTime?: string;
  instructorId?: string;
  travelEstimatedMinutes?: number;
  travelBufferMinutes?: number;
  travelSource?: string;
  basePrice?: number;
  discountAmount?: number;
  subtotalAmount?: number;
  cardFeeAmount?: number;
  totalAmount?: number;
  promoApplied?: boolean;
  status?: BookingRecord['status'];
  paymentMethod?: CheckoutPaymentMethod;
  stripeSessionId?: string;
  checkoutUrl?: string | null;
  stripeHostedReady?: boolean;
  adminCopyEmail?: string;
  adminCopySummary?: string;
  bankDetailsEmail?: { sent?: boolean; mode?: string; message?: string } | null;
  createdAt?: string | number;
  error?: string;
}

interface SlotOverrideEntry {
  id?: string;
  instructorId?: string;
  date: string;
  time?: string;
  durationHours?: number;
  mode: 'open' | 'blocked' | 'closed';
  reason?: string;
}

function buildDefaultSchedPolicy() {
  const todayUk = getUkTodayDate();
  return {
    todayUk,
    earliestStartTime: '09:00',
    latestFinishTime: '19:00',
    advanceNoticeDays: 7,
    standardBookingStartsDate: addUkCalendarDays(todayUk, 7),
    autoReleaseShortNoticeEmptySlots: false,
    showPreferredTimeSlot: false,
    hasShortNoticeRelease: false,
    blockedDates: [] as string[],
    slotOverrides: [] as SlotOverrideEntry[],
  };
}

function buildStartOptions(earliest: string, latestFinish: string, durationHours: number): string[] {
  const toMin = (t: string) => {
    const [h, m] = t.split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
  };
  const fromMin = (mins: number) =>
    `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
  const startMin = toMin(earliest);
  const maxStart = toMin(latestFinish) - Math.round(durationHours * 60);
  const list: string[] = [];
  for (let m = startMin; m <= maxStart; m += 30) {
    list.push(fromMin(m));
  }
  return list;
}

type CheckoutStep = 'details' | 'receipt';

export function CheckoutModal({
  open,
  onClose,
  initialPackageId,
  initialPostcode,
  initialTransmission,
  initialPromoApplied,
  initialLessonDate,
  initialLessonTime,
  initialPickupAddress,
  initialInstructorId,
  settings,
  onCompleteBooking,
  onOpenLegalDoc,
}: CheckoutModalProps) {
  const [step, setStep] = useState<CheckoutStep>('details');
  const [packageId, setPackageId] = useState<LessonPackage['id']>(initialPackageId);
  const [transmission, setTransmission] = useState<TransmissionType>(initialTransmission);
  const [postcode, setPostcode] = useState(initialPostcode || 'CV1 2GT');
  const [pickupAddress, setPickupAddress] = useState(initialPickupAddress || '');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [lessonDate, setLessonDate] = useState(initialLessonDate || '');
  const [lessonTime, setLessonTime] = useState(initialLessonTime || '');
  const [instructorId, setInstructorId] = useState(initialInstructorId || '');
  const [travelPreview, setTravelPreview] = useState<TravelPreviewState>({ loading: false });
  const [schedPolicy, setSchedPolicy] = useState<{
    todayUk: string;
    earliestStartTime: string;
    latestFinishTime: string;
    advanceNoticeDays: number;
    standardBookingStartsDate: string;
    autoReleaseShortNoticeEmptySlots: boolean;
    showPreferredTimeSlot: boolean;
    hasShortNoticeRelease: boolean;
    blockedDates: string[];
    slotOverrides: SlotOverrideEntry[];
  }>(() => buildDefaultSchedPolicy());
  const [claimStudentDiscount, setClaimStudentDiscount] = useState(false);
  const [studentVerificationRef, setStudentVerificationRef] = useState('');
  const [promoInput, setPromoInput] = useState('');
  const [confirmIgniteLearner, setConfirmIgniteLearner] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [earlyStartConsent, setEarlyStartConsent] = useState(false);
  const [academyPolicy, setAcademyPolicy] = useState<{
    operationalPhase?: string;
    phase1BookingMode?: string;
    modeLabel?: string;
    pauseNewBookings?: boolean;
    pauseMessage?: string;
    stripeReady?: boolean;
    activePolicy?: { id?: string; versionCode?: string; summaryText?: string };
  } | null>(null);
  const [copiedTerms, setCopiedTerms] = useState(false);
  const [copiedAdminSummary, setCopiedAdminSummary] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<CheckoutPaymentMethod>('bank_or_direct');
  const [error, setError] = useState<string | null>(null);
  const [honeypot, setHoneypot] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState<BookingRecord | null>(null);

  const availableTransmissions: TransmissionType[] = [
    ...(settings.manualLessonsEnabled !== false ? (['Manual'] as const) : []),
    ...(settings.automaticLessonsEnabled ? (['Automatic'] as const) : []),
    ...(settings.intensiveCoursesEnabled !== false ? (['Intensive'] as const) : []),
  ];
  const fallbackTransmission: TransmissionType = availableTransmissions[0] || 'Manual';

  useEffect(() => {
    if (open) {
      setStep('details');
      setPackageId(initialPackageId);
      setTransmission(
        availableTransmissions.includes(initialTransmission) ? initialTransmission : fallbackTransmission
      );
      setPostcode(initialPostcode || 'CV1 2GT');
      setPickupAddress(initialPickupAddress || '');
      setLessonDate(initialLessonDate || '');
      setLessonTime(initialLessonTime || '');
      setInstructorId(initialInstructorId || '');
      setTravelPreview({ loading: false });
      setClaimStudentDiscount(false);
      setStudentVerificationRef('');
      setPromoInput('');
      setConfirmIgniteLearner(false);
      setAcceptedTerms(false);
      setEarlyStartConsent(false);
      setHoneypot('');
      setPaymentMethod('bank_or_direct');
      setCopiedAdminSummary(false);
      setError(null);
      setReceipt(null);
      setSchedPolicy(buildDefaultSchedPolicy());
      fetch(getApiUrl('/api/academy/settings'))
        .then(async (r) => {
          const { data } = await readJsonSafe<Record<string, unknown>>(r);
          return r.ok ? data : null;
        })
        .then((ac) => {
          if (ac) setAcademyPolicy(ac as typeof academyPolicy);
        })
        .catch(() => {
          // Graceful fallback to existing settings
        });
      fetch(getApiUrl('/api/scheduling/config'))
        .then(async (r) => {
          const { data } = await readJsonSafe<Record<string, unknown>>(r);
          return r.ok ? data : null;
        })
        .then((cfg) => {
          if (cfg && typeof cfg.earliestStartTime === 'string') {
            const todayUk =
              typeof cfg.todayUk === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(cfg.todayUk)
                ? cfg.todayUk
                : getUkTodayDate();
            const advanceNoticeDays =
              typeof cfg.advanceNoticeDays === 'number' && Number.isFinite(cfg.advanceNoticeDays)
                ? cfg.advanceNoticeDays
                : 7;
            const standardBookingStartsDate =
              typeof cfg.standardBookingStartsDate === 'string' &&
              /^\d{4}-\d{2}-\d{2}$/.test(cfg.standardBookingStartsDate)
                ? cfg.standardBookingStartsDate
                : addUkCalendarDays(todayUk, advanceNoticeDays);
            setSchedPolicy({
              todayUk,
              earliestStartTime: cfg.earliestStartTime,
              latestFinishTime:
                typeof cfg.latestFinishTime === 'string' ? cfg.latestFinishTime : '19:00',
              advanceNoticeDays,
              standardBookingStartsDate,
              autoReleaseShortNoticeEmptySlots: cfg.autoReleaseShortNoticeEmptySlots === true,
              showPreferredTimeSlot: cfg.showPreferredTimeSlot === true,
              hasShortNoticeRelease: Boolean(cfg.hasShortNoticeRelease),
              blockedDates: Array.isArray(cfg.blockedDates)
                ? cfg.blockedDates.filter((d): d is string => typeof d === 'string')
                : [],
              slotOverrides: Array.isArray(cfg.slotOverrides)
                ? (cfg.slotOverrides as SlotOverrideEntry[]).filter(
                    (o) =>
                      o &&
                      typeof o.date === 'string' &&
                      (o.mode === 'open' || o.mode === 'blocked' || o.mode === 'closed')
                  )
                : [],
            });
          }
        })
        .catch(() => {});
    }
  }, [
    open,
    initialPackageId,
    initialPostcode,
    initialTransmission,
    initialPromoApplied,
    initialLessonDate,
    initialLessonTime,
    initialPickupAddress,
    initialInstructorId,
    settings.promoCode,
    settings.manualLessonsEnabled,
    settings.automaticLessonsEnabled,
    settings.intensiveCoursesEnabled,
  ]);

  if (!open) return null;

  const selectedPkg = ALL_LESSON_PACKAGES.find((p) => p.id === packageId) || LESSON_PACKAGES[1];
  const effectiveBasePrice = getPackagePrice(selectedPkg, settings);
  const single1Price = getPackagePrice({ id: 'single1', basePrice: 36 }, settings);
  const single2Price = getPackagePrice({ id: 'single2', basePrice: 68 }, settings);
  const isTestHire = selectedPkg.group === 'test_hire';
  const isIntensivePkg = selectedPkg.group === 'intensive';
  const promoEligible = Boolean(settings.studentDiscountEnabled && selectedPkg.promoEligible);
  const cleanEmailTrim = sanitizeEmail(email);
  const hasStudentVerification =
    cleanEmailTrim.endsWith('.ac.uk') || studentVerificationRef.trim().length >= 3;
  const promoApplied =
    promoEligible &&
    claimStudentDiscount &&
    hasStudentVerification &&
    promoInput.trim().toUpperCase() === settings.promoCode.toUpperCase();
  const discountAmount = promoApplied
    ? Number(((effectiveBasePrice * settings.discountPct) / 100).toFixed(2))
    : 0;
  const lessonSubtotalPence = Math.max(0, Math.round((effectiveBasePrice - discountAmount) * 100));
  const fullPaymentBreakdown = calculatePaymentBreakdown(lessonSubtotalPence, paymentMethod);
  const activeBreakdown = fullPaymentBreakdown;
  const telHref = `tel:${settings.phoneNumber.replace(/\s+/g, '')}`;
  const cleanWaDigits = settings.phoneNumber.replace(/\D/g, '');
  const waTarget = cleanWaDigits.startsWith('0') ? `44${cleanWaDigits.slice(1)}` : cleanWaDigits;

  const effectiveTodayUk = schedPolicy.todayUk || getUkTodayDate();
  const effectiveMinStandardDate =
    schedPolicy.standardBookingStartsDate ||
    addUkCalendarDays(effectiveTodayUk, schedPolicy.advanceNoticeDays || 7);

  const openShortNoticeOverrides = schedPolicy.slotOverrides.filter(
    (o) =>
      o.mode === 'open' &&
      o.date >= effectiveTodayUk &&
      o.date < effectiveMinStandardDate &&
      (!instructorId || !o.instructorId || o.instructorId === instructorId)
  );
  const openShortNoticeDates = Array.from(new Set(openShortNoticeOverrides.map((o) => o.date))).sort();
  const datePickerMin = schedPolicy.autoReleaseShortNoticeEmptySlots
    ? effectiveTodayUk
    : openShortNoticeDates.length > 0
      ? openShortNoticeDates[0]
      : effectiveMinStandardDate;

  function validateSelectedDate(dateValue: string, timeValue?: string): string | null {
    const d = dateValue.trim();
    if (!d) return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) {
      return 'Enter a valid booking date.';
    }
    if (d < effectiveTodayUk) {
      return 'That date is in the past. Please choose a future date.';
    }
    if (schedPolicy.blockedDates.includes(d)) {
      return 'That date is blocked for online bookings. Please choose another date.';
    }
    if (d < effectiveMinStandardDate && !schedPolicy.autoReleaseShortNoticeEmptySlots) {
      const matchingDateOverrides = openShortNoticeOverrides.filter((o) => o.date === d);
      if (matchingDateOverrides.length === 0) {
        return `No open slot is available on ${d}. Online bookings start from ${effectiveMinStandardDate} (${schedPolicy.advanceNoticeDays} full days from today), unless the instructor has opened a slot on that date.`;
      }
      const t = (timeValue || '').trim();
      if (t) {
        const matchesTime = matchingDateOverrides.some((o) => !o.time || o.time === t);
        if (!matchesTime) {
          const allowedTimes = Array.from(
            new Set(matchingDateOverrides.map((o) => o.time).filter(Boolean))
          ).join(', ');
          return allowedTimes
            ? `Only manually opened slot time(s) on ${d} can be booked (${allowedTimes}). Please pick one of those times or a date from ${effectiveMinStandardDate}.`
            : `No open slot is available on ${d} at ${t}.`;
        }
      }
    }
    return null;
  }

  async function handleCheckTravelBuffer() {
    const cleanAddr = sanitizeInput(pickupAddress, 160).trim();
    const cleanPc = sanitizeInput(postcode, 12).trim().toUpperCase();
    if (!lessonDate || !lessonTime) {
      setTravelPreview({
        loading: false,
        available: undefined,
        message: 'Select a preferred start date and start time to check travel buffer against the diary.',
      });
      return;
    }
    if (!isCoventryPostcode(cleanPc)) {
      setTravelPreview({
        loading: false,
        available: false,
        message: 'Enter a valid Coventry postcode (CV1–CV6) to calculate travel time.',
      });
      return;
    }
    if (cleanAddr.length < 4) {
      setTravelPreview({
        loading: false,
        available: false,
        message: 'Enter the full pickup street address (house number & road name).',
      });
      return;
    }
    setTravelPreview({ loading: true });
    try {
      const durationHours = selectedPkg.hours <= 2.5 ? selectedPkg.hours : 2;
      const res = await fetch(getApiUrl('/api/scheduling/estimate'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date: lessonDate,
          time: lessonTime,
          durationHours,
          pickupAddress: cleanAddr,
          postcode: cleanPc,
          instructorId: instructorId || undefined,
          transmission,
        }),
      });
      const { data, text } = await readJsonSafe<TravelEstimateApiResponse>(res);
      if (!res.ok || !data) {
        setTravelPreview({
          loading: false,
          available: false,
          message: extractResponseError(res, data, text, 'Could not calculate travel buffer.'),
        });
        return;
      }
      const evalData: TravelEvaluationInfo = data.evaluation || data;
      const journey = evalData.beforeJourney || evalData.afterJourney;
      const est = journey?.estimatedMinutes ?? 0;
      const reqBuf = Math.max(
        evalData.requiredBufferBeforeMinutes || 0,
        evalData.requiredBufferAfterMinutes || 0,
        journey?.requiredBufferMinutes || 0
      );
      const isAvail = Boolean(data.available ?? evalData.available);
      setTravelPreview({
        loading: false,
        available: isAvail,
        estimatedMinutes: est,
        safetyAllowanceMinutes: data.safetyAllowanceMinutes ?? 10,
        requiredBufferMinutes: reqBuf,
        source: journey?.source,
        trafficAware: Boolean(journey?.trafficAware),
        conflictType: evalData.conflict?.type,
        message: isAvail
          ? journey
            ? `Slot available: min 25 min gap or ${est} min drive + 10 min safety = ${reqBuf} min travel buffer verified.`
            : 'Slot available — no adjacent conflicting lesson on this day.'
          : evalData.conflict?.message || 'Insufficient travel time for this slot.',
      });
    } catch {
      setTravelPreview({
        loading: false,
        available: false,
        message: 'Unable to reach travel-time service right now.',
      });
    }
  }

  async function handleSubmitCheckout(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const cleanName = sanitizeInput(fullName, 80).trim();
    const cleanEmail = sanitizeEmail(email);
    const cleanPhone = sanitizeInput(phone, 24).trim();
    const cleanPostcode = sanitizeInput(postcode, 12).trim().toUpperCase();
    const cleanPickupAddress = sanitizeInput(pickupAddress, 160).trim();

    if (cleanName.length < 2) {
      setError('Enter the learner full name.');
      return;
    }
    if (!isValidEmail(cleanEmail)) {
      setError('Enter a valid email address for the booking confirmation.');
      return;
    }
    if (cleanPhone.replace(/\D/g, '').length < 9) {
      setError('Enter a valid UK mobile or landline phone number.');
      return;
    }
    if (!isCoventryPostcode(cleanPostcode)) {
      setError(
        'Pick-up is from Coventry postcodes only (CV1–CV6, e.g. CV1 2GT). We can take you to Warwick or Nuneaton for practice and tests, but there is no pick-up from Warwick or Nuneaton.'
      );
      return;
    }
    if (cleanPickupAddress.length < 4) {
      setError('Enter the complete pickup street address (house number & road) for accurate travel-time scheduling.');
      return;
    }
    const activeLessonTime = schedPolicy.showPreferredTimeSlot ? lessonTime.trim() : '';
    const dateValidationError = validateSelectedDate(lessonDate, activeLessonTime);
    if (dateValidationError) {
      setError(dateValidationError);
      return;
    }
    if (isTestHire && !confirmIgniteLearner) {
      setError(
        'Test day car hire is exclusively for current Ignite Driving Academy learners. Please tick the confirmation box.'
      );
      return;
    }
    if (!acceptedTerms) {
      setError('Please accept the Terms & Conditions and Privacy Policy before continuing.');
      return;
    }

    if (promoEligible && claimStudentDiscount) {
      if (!hasStudentVerification) {
        setError(
          'Student verification required: enter your UK University/College name and Student ID (or use a .ac.uk email) to claim the 10% student block discount.'
        );
        return;
      }
      if (promoInput.trim().toUpperCase() !== settings.promoCode.toUpperCase()) {
        setError(`Enter your verified student code (${settings.promoCode}) or uncheck the student discount option.`);
        return;
      }
    }

    setSubmitting(true);
    try {
      const policyVersionId = academyPolicy?.activePolicy?.id || 'pol-v1-0';
      const isPhase1OptionA =
        academyPolicy?.operationalPhase === 'phase_1' &&
        academyPolicy?.phase1BookingMode === 'option_a_request';

      if (isPhase1OptionA) {
        const reqRes = await fetch(getApiUrl('/api/academy/requests'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            learnerName: cleanName,
            learnerEmail: cleanEmail,
            phone: cleanPhone,
            postcode: cleanPostcode,
            pickupAddress: cleanPickupAddress,
            instructorId: instructorId || undefined,
            packageId: selectedPkg.id,
            packageLabel: selectedPkg.name,
            durationMinutes: Math.max(30, Math.round(selectedPkg.hours * 60)),
            preferredDate: lessonDate.trim() || 'TBC',
            selectedStartTime: activeLessonTime || '',
            transmission,
            amountDuePence: lessonSubtotalPence,
            isPackage: selectedPkg.group === 'block' || selectedPkg.group === 'intensive',
            acceptedTerms: true,
            earlyStartConsent,
            policyVersionId,
            paymentMethod: 'bank_transfer_bacs',
          }),
        });
        const { data: reqData, text: reqText } = await readJsonSafe<{
          request?: { id?: string; createdAt?: string };
          paymentReference?: string;
          bankDetailsEmail?: { sent?: boolean; mode?: string; message?: string } | null;
          error?: string;
        }>(reqRes);
        if (!reqRes.ok || !reqData?.request?.id) {
          throw new Error(
            extractResponseError(reqRes, reqData, reqText, 'Could not submit your booking request. Please try again.')
          );
        }
        const reqRecord: BookingRecord = {
          id: reqData.request.id,
          studentName: cleanName,
          email: cleanEmail,
          phone: cleanPhone,
          postcode: cleanPostcode,
          pickupAddress: cleanPickupAddress,
          transmission,
          packageLabel: selectedPkg.name,
          hours: selectedPkg.hours,
          lessonDate: lessonDate.trim() || 'TBC',
          lessonTime: activeLessonTime || undefined,
          instructorId: instructorId || undefined,
          basePrice: effectiveBasePrice,
          discountAmount,
          subtotalAmount: Number((lessonSubtotalPence / 100).toFixed(2)),
          cardFeeAmount: 0,
          totalAmount: Number((lessonSubtotalPence / 100).toFixed(2)),
          promoApplied,
          status: 'pending',
          paymentMethod: 'bank_or_direct',
          stripeSessionId: reqData.paymentReference || '',
          checkoutUrl: null,
          stripeHostedReady: false,
          adminCopyEmail: DEFAULT_ADMIN_COPY_EMAIL,
          bankDetailsEmailSent: reqData.bankDetailsEmail?.sent,
          bankDetailsEmailMessage: reqData.bankDetailsEmail?.message,
          createdAt: new Date(reqData.request.createdAt || Date.now()).toLocaleDateString('en-GB'),
        };
        setReceipt(reqRecord);
        onCompleteBooking(reqRecord);
        setStep('receipt');
        return;
      }

      const res = await fetch(getApiUrl('/api/checkout'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          packageId: selectedPkg.id,
          transmission,
          name: cleanName,
          email: cleanEmail,
          phone: cleanPhone,
          postcode: cleanPostcode,
          pickupAddress: cleanPickupAddress,
          lessonDate: lessonDate.trim() || undefined,
          lessonTime: activeLessonTime || undefined,
          instructorId: instructorId || undefined,
          promoCode: promoEligible && claimStudentDiscount ? promoInput.trim().toUpperCase() || undefined : undefined,
          isStudent: Boolean(promoEligible && claimStudentDiscount),
          studentVerificationRef:
            promoEligible && claimStudentDiscount ? sanitizeInput(studentVerificationRef, 120).trim() || undefined : undefined,
          igniteLearnerConfirmed: isTestHire ? confirmIgniteLearner : undefined,
          paymentMethod,
          earlyStartConsent,
          policyVersionId,
          website: honeypot || undefined,
        }),
      });
      const { data, text } = await readJsonSafe<CheckoutApiResponse>(res);
      if (!res.ok || !data || typeof data.bookingId !== 'string') {
        throw new Error(
          extractResponseError(res, data, text, 'Could not create your booking. Please try again.')
        );
      }

      const basePriceNum = typeof data.basePrice === 'number' ? data.basePrice : effectiveBasePrice;
      const discountNum = typeof data.discountAmount === 'number' ? data.discountAmount : discountAmount;
      const totalNum =
        typeof data.totalAmount === 'number'
          ? data.totalAmount
          : Number((basePriceNum - discountNum).toFixed(2));
      const record: BookingRecord = {
        id: data.bookingId,
        studentName: cleanName,
        email: cleanEmail,
        phone: cleanPhone,
        postcode: cleanPostcode,
        pickupAddress: cleanPickupAddress,
        transmission,
        packageLabel: typeof data.packageLabel === 'string' ? data.packageLabel : selectedPkg.name,
        hours: typeof data.hours === 'number' ? data.hours : selectedPkg.hours,
        lessonDate: lessonDate.trim() || 'TBC',
        lessonTime:
          typeof data.lessonTime === 'string' && data.lessonTime
            ? data.lessonTime
            : activeLessonTime || undefined,
        instructorId: typeof data.instructorId === 'string' ? data.instructorId : undefined,
        travelEstimatedMinutes: data.travelEstimatedMinutes,
        travelBufferMinutes: data.travelBufferMinutes,
        travelSource: data.travelSource,
        basePrice: basePriceNum,
        discountAmount: discountNum,
        subtotalAmount:
          typeof data.subtotalAmount === 'number'
            ? data.subtotalAmount
            : Number((basePriceNum - discountNum).toFixed(2)),
        cardFeeAmount: typeof data.cardFeeAmount === 'number' ? data.cardFeeAmount : 0,
        totalAmount: totalNum,
        promoApplied: Boolean(data.promoApplied),
        status: data.status || 'pending',
        paymentMethod: data.paymentMethod || paymentMethod,
        stripeSessionId: data.stripeSessionId || '',
        checkoutUrl: data.checkoutUrl || null,
        stripeHostedReady: Boolean(data.stripeHostedReady),
        adminCopyEmail: data.adminCopyEmail || DEFAULT_ADMIN_COPY_EMAIL,
        adminCopySummary: typeof data.adminCopySummary === 'string' ? data.adminCopySummary : undefined,
        bankDetailsEmailSent: data.bankDetailsEmail?.sent,
        bankDetailsEmailMessage: data.bankDetailsEmail?.message,
        createdAt: new Date(data.createdAt || Date.now()).toLocaleDateString('en-GB'),
      };

      setReceipt(record);
      onCompleteBooking(record);
      setStep('receipt');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit booking right now.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 pb-20 bg-slate-900/50 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Secure Lesson Checkout"
    >
      <div className="w-full max-w-xl bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden my-auto leading-[1.5]">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Lesson &amp; Course Checkout.</h2>
            <p className="text-[13px] text-slate-600">
              CV1–CV6 pick-up only · Server-priced · All-inclusive (£0 card fee) · Bank transfer preferred
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close checkout"
            className="w-11 h-11 min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-slate-600 hover:text-slate-900 rounded-md"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="p-6">
          {step === 'details' && (
            <form onSubmit={handleSubmitCheckout} className="space-y-4">
              <div className="sr-only" aria-hidden="true">
                <label htmlFor="checkout-website">Leave empty</label>
                <input
                  id="checkout-website"
                  name="website"
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={honeypot}
                  onChange={(e) => setHoneypot(e.target.value)}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[13px] font-medium text-slate-700 mb-1">Lesson / course</label>
                  <select
                    value={packageId}
                    onChange={(e) => setPackageId(e.target.value as LessonPackage['id'])}
                    className="w-full min-h-[44px] px-3 py-2 text-base bg-white border border-slate-300 rounded-lg"
                  >
                    <optgroup label="Manual Lessons">
                      {SINGLE_LESSON_PACKAGES.map((pkg) => (
                        <option key={pkg.id} value={pkg.id}>
                          {pkg.name} — £{getPackagePrice(pkg, settings).toLocaleString('en-GB')}
                          {pkg.id === 'single2' ? ' (Recommended)' : ''}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Manual Lesson Blocks">
                      {LESSON_PACKAGES.map((pkg) => (
                        <option key={pkg.id} value={pkg.id}>
                          {pkg.name} — £{getPackagePrice(pkg, settings).toLocaleString('en-GB')}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Hot Offers">
                      {HOT_OFFER_PACKAGES.map((pkg) => (
                        <option key={pkg.id} value={pkg.id}>
                          {pkg.name} ({pkg.subtitle}) — £{getPackagePrice(pkg, settings).toLocaleString('en-GB')}
                        </option>
                      ))}
                    </optgroup>
                    {settings.intensiveCoursesEnabled !== false && (
                      <optgroup label="Intensive Courses (Manual · 1-to-1)">
                        {INTENSIVE_PACKAGES.map((pkg) => (
                          <option key={pkg.id} value={pkg.id}>
                            {pkg.name} — £{getPackagePrice(pkg, settings).toLocaleString('en-GB')}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    {settings.showTestDayHire !== false && (
                      <optgroup label="Test Day Car Hire (Ignite Learners Only)">
                        {TEST_DAY_HIRE_PACKAGES.map((pkg) => (
                          <option key={pkg.id} value={pkg.id}>
                            {pkg.name} — £{getPackagePrice(pkg, settings).toLocaleString('en-GB')}
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                  <p className="text-[13px] font-medium text-[#9A6304] mt-1">
                    2hrs booking recommended for faster progress.
                  </p>
                </div>
                <div>
                  <label className="block text-[13px] font-medium text-slate-700 mb-1">Transmission</label>
                  <select
                    value={transmission}
                    onChange={(e) => setTransmission(e.target.value as TransmissionType)}
                    className="w-full min-h-[44px] px-3 py-2 text-base bg-white border border-slate-300 rounded-lg"
                  >
                    {settings.manualLessonsEnabled !== false && <option value="Manual">Manual</option>}
                    {settings.automaticLessonsEnabled && (
                      <option value="Automatic">Automatic (EV / Hybrid)</option>
                    )}
                    {settings.intensiveCoursesEnabled !== false && (
                      <option value="Intensive">Intensive Course</option>
                    )}
                  </select>
                </div>
              </div>

              {selectedPkg.group === 'single' && selectedPkg.hours < 2 && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-[#FEF8E8] border border-[#F2C144]/55 text-[13px] text-[#061133]">
                  <span>
                    <strong>2hrs booking recommended</strong> — double lessons give you more test-route time and save £{Math.max(0, single1Price * 2 - single2Price)} (£{single2Price} vs £{single1Price * 2}).
                  </span>
                  <button
                    type="button"
                    onClick={() => setPackageId('single2')}
                    className="min-h-[44px] px-2 text-base font-bold text-[#1B43B8] hover:text-[#0A1B4D] underline underline-offset-2 whitespace-nowrap"
                  >
                    Switch to 2 Hours (£{single2Price})
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[13px] font-medium text-slate-700 mb-1">Learner full name</label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Jordan Ellis"
                    className="w-full min-h-[44px] px-3 py-2 text-base border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[13px] font-medium text-slate-700 mb-1">Email address</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="jordan@example.co.uk"
                    className="w-full min-h-[44px] px-3 py-2 text-base border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[13px] font-medium text-slate-700 mb-1">UK mobile / phone</label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="07700 900123"
                    className="w-full min-h-[44px] px-3 py-2 text-base border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[13px] font-medium text-slate-700 mb-1">
                    Preferred start date (optional)
                  </label>
                  <input
                    type="date"
                    min={datePickerMin}
                    value={lessonDate}
                    onChange={(e) => {
                      const nextDate = e.target.value;
                      setLessonDate(nextDate);
                      setTravelPreview({ loading: false });
                      const dateErr = validateSelectedDate(nextDate, lessonTime);
                      setError(dateErr);
                    }}
                    className="w-full min-h-[44px] px-3 py-2 text-base border border-slate-300 rounded-lg"
                  />
                  {openShortNoticeDates.length > 0 && !schedPolicy.autoReleaseShortNoticeEmptySlots && (
                    <p className="text-[12px] text-[#1B43B8] mt-1">
                      Manually opened short-notice date(s): {openShortNoticeDates.join(', ')}.
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {schedPolicy.showPreferredTimeSlot ? (
                  <div>
                    <label className="block text-[13px] font-medium text-slate-700 mb-1">
                      Preferred start time (optional · {schedPolicy.earliestStartTime}–{schedPolicy.latestFinishTime})
                    </label>
                    <select
                      value={lessonTime}
                      onChange={(e) => {
                        const nextTime = e.target.value;
                        setLessonTime(nextTime);
                        setTravelPreview({ loading: false });
                        const dateErr = validateSelectedDate(lessonDate, nextTime);
                        setError(dateErr);
                      }}
                      className="w-full min-h-[44px] px-3 py-2 text-base bg-white border border-slate-300 rounded-lg"
                    >
                      <option value="">Arrange later (TBC)</option>
                      {buildStartOptions(
                        schedPolicy.earliestStartTime,
                        schedPolicy.latestFinishTime,
                        selectedPkg.hours <= 2.5 ? selectedPkg.hours : 2
                      ).map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                    {schedPolicy.standardBookingStartsDate && (
                      <p className="text-[12px] text-slate-600 mt-1">
                        {schedPolicy.autoReleaseShortNoticeEmptySlots ? (
                          <>
                            Standard booking starts <strong>{schedPolicy.standardBookingStartsDate}</strong> ({schedPolicy.advanceNoticeDays}-day rolling rule). Within {schedPolicy.advanceNoticeDays} days, empty travel-safe gaps only.
                          </>
                        ) : (
                          <>
                            No immediate availability — online bookings start <strong>{schedPolicy.standardBookingStartsDate}</strong> ({schedPolicy.advanceNoticeDays} full days from today).
                          </>
                        )}
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="rounded-lg bg-[#F7F8FB] border border-slate-200 px-3 py-2.5 text-[12px] text-slate-600 leading-[1.45]">
                    <strong className="text-slate-800 block mb-0.5">Time confirmed after booking</strong>
                    We&apos;ll check our diary and confirm the best available start time with you on WhatsApp or email.
                    {schedPolicy.standardBookingStartsDate && (
                      <span className="block mt-1">
                        Online bookings start <strong>{schedPolicy.standardBookingStartsDate}</strong> ({schedPolicy.advanceNoticeDays} full days from today).
                      </span>
                    )}
                  </div>
                )}
                <div>
                  <label className="block text-[13px] font-medium text-slate-700 mb-1">
                    Pick-up postcode (Coventry only · CV1–CV6)
                  </label>
                  <input
                    type="text"
                    required
                    value={postcode}
                    onChange={(e) => {
                      setPostcode(e.target.value);
                      setTravelPreview({ loading: false });
                    }}
                    placeholder="e.g. CV1 2GT"
                    className="w-full min-h-[44px] px-3 py-2 text-base font-mono uppercase border border-slate-300 rounded-lg"
                  />
                  <p className="text-[13px] text-slate-600 mt-1">
                    No pick-up from Warwick or Nuneaton (practice &amp; test from Coventry only).
                  </p>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[13px] font-medium text-slate-700 mb-1">
                    Complete pick-up street address (house no. &amp; road)
                  </label>
                  <input
                    type="text"
                    required
                    value={pickupAddress}
                    onChange={(e) => {
                      setPickupAddress(e.target.value);
                      setTravelPreview({ loading: false });
                    }}
                    placeholder="e.g. 42 Earlsdon Street, Coventry"
                    className="w-full min-h-[44px] px-3 py-2 text-base border border-slate-300 rounded-lg"
                  />
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[13px] text-slate-600">
                      Used to calculate minimum 25-min gap or live travel time + 10 min safety allowance between lessons.
                    </p>
                    {schedPolicy.showPreferredTimeSlot && (
                      <button
                        type="button"
                        onClick={() => void handleCheckTravelBuffer()}
                        disabled={travelPreview.loading}
                        className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#1B43B8] bg-[#EEF2FC] hover:bg-[#dfe7fa] border border-[#1B43B8]/25 rounded-lg whitespace-nowrap"
                      >
                        {travelPreview.loading && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
                        Check Travel Buffer
                      </button>
                    )}
                  </div>
                  {travelPreview.message && (
                    <p
                      className={`mt-2 px-3 py-2 rounded-lg text-[13px] border ${
                        travelPreview.available === true
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                          : travelPreview.available === false
                            ? 'bg-rose-50 border-rose-200 text-rose-900'
                            : 'bg-slate-50 border-slate-200 text-slate-700'
                      }`}
                    >
                      {travelPreview.message}
                    </p>
                  )}
                </div>
                <div className="sm:col-span-2">
                  <div className="px-3 py-2.5 text-[13px] bg-[#F7F8FB] border border-slate-200 rounded-lg text-slate-600 leading-[1.5]">
                    {isIntensivePkg
                      ? 'Manual 1-to-1 intensive course. Practical test fee is not included. Paid in full upfront with a 14-day unused refund guarantee.'
                      : promoEligible
                        ? `Best value per hour. Promotional ${settings.discountPct}% verified student offer is enabled below.`
                        : 'Full payment upfront via Bank Transfer or card · 14-day cancellation right on unused hours.'}
                  </div>
                </div>
              </div>

              {promoEligible && (
                <div className="rounded-xl border border-[#1B43B8]/25 bg-[#F6F8FD] p-3.5 space-y-2.5">
                  <label className="flex items-start gap-2.5 text-[13px] text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={claimStudentDiscount}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setClaimStudentDiscount(checked);
                        if (!checked) setPromoInput('');
                      }}
                      className="mt-1 h-4 w-4 rounded border-slate-300"
                    />
                    <span>
                      <strong className="text-[#061133]">
                        {settings.discountPct}% off block bookings for verified students, paid in full (ID required):
                      </strong>{' '}
                      I confirm I hold a valid UK Student ID card / NUS card /{' '}
                      <span className="font-mono">.ac.uk</span> email for verification.
                    </span>
                  </label>

                  {claimStudentDiscount && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                      <div>
                        <label className="block text-[13px] font-semibold text-slate-700 mb-1">
                          University / College &amp; Student ID No.
                        </label>
                        <input
                          type="text"
                          value={studentVerificationRef}
                          onChange={(e) => setStudentVerificationRef(e.target.value)}
                          placeholder="e.g. Coventry Uni · ID 123456"
                          className="w-full min-h-[44px] px-3 py-2 text-base bg-white border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[13px] font-semibold text-slate-700 mb-1">
                          Verified Student Code
                        </label>
                        <input
                          type="text"
                          value={promoInput}
                          onChange={(e) => setPromoInput(e.target.value)}
                          placeholder="Enter verified student code"
                          className="w-full min-h-[44px] px-3 py-2 text-base font-mono uppercase bg-white border border-slate-300 rounded-lg"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="rounded-lg border border-slate-200 bg-slate-50/80 px-4 py-3 flex items-start gap-2.5 text-[13px] text-slate-600 leading-[1.5]">
                <Lock className="w-4 h-4 text-[#1B43B8] shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  <strong className="text-slate-900">No card details collected here.</strong> Your exact price is
                  calculated by the server and saved in our booking database. If online Stripe Checkout is enabled,
                  you will continue directly on Stripe&apos;s hosted payment page.
                </span>
              </div>

              <div className="bg-[#F7F8FB] border border-slate-200 rounded-lg p-4 space-y-2 text-base">
                <div className="space-y-1.5 pb-2 border-b border-slate-200">
                  <p className="text-[13px] font-bold text-[#061133]">Choose payment method</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setPaymentMethod('bank_or_direct')}
                      className={`min-h-[44px] px-3 py-2 rounded-lg border text-left transition-colors ${
                        paymentMethod === 'bank_or_direct'
                          ? 'border-sky-400 bg-sky-50 text-[#061133]'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span className="block text-[13px] font-bold">Faster Payments / Bank Transfer</span>
                      <span className="block text-[12px] font-mono text-[#1B43B8]">
                        Manual transfer · £0 extra
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaymentMethod('stripe_checkout')}
                      disabled={academyPolicy?.stripeReady !== true}
                      className={`min-h-[44px] px-3 py-2 rounded-lg border text-left transition-colors ${
                        academyPolicy?.stripeReady !== true
                          ? 'border-slate-200 bg-slate-50 text-slate-400 cursor-not-allowed'
                          : paymentMethod === 'stripe_checkout'
                            ? 'border-[#1B43B8] bg-[#EEF2FC] text-[#0A1B4D]'
                            : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span className="block text-[13px] font-bold">
                        Debit / Credit Card (Stripe)
                      </span>
                      <span className="block text-[12px] font-mono text-[#1B43B8]">
                        {academyPolicy?.stripeReady !== true
                          ? 'Coming soon · Use Bank Transfer'
                          : 'Same price · £0 extra'}
                      </span>
                    </button>
                  </div>
                </div>

                <div className="flex justify-between text-slate-700">
                  <span>
                    {selectedPkg.name} ({selectedPkg.hours}h · {transmission})
                  </span>
                  <span className="font-mono tabular-nums">£{effectiveBasePrice.toFixed(2)}</span>
                </div>
                {promoApplied && (
                  <div className="flex justify-between text-emerald-700">
                    <span>
                      Student discount ({settings.promoCode} · {settings.discountPct}%)
                    </span>
                    <span className="font-mono tabular-nums">−£{discountAmount.toFixed(2)}</span>
                  </div>
                )}
                <div className="flex justify-between text-sm text-emerald-800">
                  <span>Card surcharge / booking fee</span>
                  <span className="font-mono tabular-nums font-semibold">£0.00</span>
                </div>
                <div className="flex justify-between font-bold text-slate-900 pt-2 border-t border-slate-200">
                  <span>Total amount to be paid</span>
                  <span className="font-mono tabular-nums text-lg text-[#061133]">
                    {formatMoneyGbp(activeBreakdown.totalGbp)}
                  </span>
                </div>
                {paymentMethod === 'bank_or_direct' && settings.bankTransferEnabled !== false && (
                  <div className="pt-2">
                    <BankTransferDetailsBox
                      settings={settings}
                      amountGbp={activeBreakdown.totalGbp}
                      compact
                    />
                  </div>
                )}
                <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-3 text-[13px] text-slate-700 leading-[1.5] space-y-1 mt-2">
                  <p className="font-bold text-[#040C2B]">Booking, 14-day refund &amp; 24-hour notice rules:</p>
                  <p>
                    • Submit anytime without immediate payment — your slot stays <strong>provisional</strong> until confirmed by payment (reminders at <strong>5 days</strong>, <strong>3 days deadline</strong>, and <strong>48 hours prior</strong>).
                  </p>
                  <p>
                    • <strong>14-day cancellation right:</strong> Cancel within 14 days for a refund of unused lessons (if lessons start within 14 days, we deduct only the proportionate cost of lessons taken). Refunds return within 14 days.
                  </p>
                  <p>
                    • <strong>Changing or cancelling:</strong> Give at least <strong>24 hours&apos; notice</strong> to change, refund or credit a lesson. Under 24 hours&apos; notice or not at pick-up within 15 minutes = full lesson fee (genuine emergencies may be waived). To cancel, message or call {settings.phoneNumber}.
                  </p>
                </div>
                <p className="text-[13px] font-medium text-emerald-900 pt-1 leading-[1.5]">
                  Pick-up strictly in Coventry (CV1–CV6 only). All-inclusive pricing — £0 extra card fee for personal UK cards. Bank transfer is preferred.
                </p>
              </div>

              {isTestHire && (
                <label className="flex items-start gap-2.5 p-3 bg-amber-50 border border-amber-300 rounded-lg text-[13px] text-amber-950 cursor-pointer leading-[1.5]">
                  <input
                    type="checkbox"
                    checked={confirmIgniteLearner}
                    onChange={(e) => setConfirmIgniteLearner(e.target.checked)}
                    className="mt-1 h-4 w-4 rounded border-amber-400 text-[#1B43B8] shrink-0"
                  />
                  <span>
                    <span className="inline-flex items-center gap-1 font-bold text-amber-900">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      Ignite Driving Academy learners only:
                    </span>{' '}
                    I confirm I am a current active Ignite Driving Academy learner, leaving close to the test
                    centre (2hrs min), and my instructor has approved my test date, time, and test readiness (see{' '}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        onOpenLegalDoc('terms');
                      }}
                      className="font-semibold text-[#1B43B8] hover:underline"
                    >
                      Section 8 of our Terms &amp; Conditions
                    </button>
                    ).
                  </span>
                </label>
              )}

              <label className="flex items-start gap-2.5 text-[13px] text-slate-600 cursor-pointer leading-[1.5]">
                <input
                  type="checkbox"
                  required
                  checked={acceptedTerms}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setAcceptedTerms(checked);
                    if (checked && error && error.toLowerCase().includes('terms')) {
                      setError(null);
                    }
                  }}
                  className="mt-1 h-4 w-4 rounded border-slate-300 text-[#1B43B8] shrink-0"
                />
                <span>
                  I agree to the{' '}
                  <button
                    type="button"
                    onClick={() => onOpenLegalDoc('terms')}
                    className="text-base text-[#1B43B8] font-medium underline hover:text-[#0F276F] inline-flex items-center min-h-[44px]"
                  >
                    Terms &amp; Conditions
                  </button>{' '}
                  (including Coventry-only pick-up, 14-day unused refund policy, 24hr cancellation / late cancellation inside 24 hours = full charge &amp; No Refund, 15-min no-show
                  terms, and driving entitlement/eyesight/footwear rules) and{' '}
                  <button
                    type="button"
                    onClick={() => onOpenLegalDoc('privacy')}
                    className="text-base text-[#1B43B8] font-medium underline hover:text-[#0F276F] inline-flex items-center min-h-[44px]"
                  >
                    Privacy Policy
                  </button>
                  .
                </span>
              </label>

              {academyPolicy?.pauseNewBookings && (
                <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-[13px] text-rose-900 font-medium">
                  {academyPolicy.pauseMessage ||
                    'New bookings are temporarily paused while we update our schedule. Existing confirmed bookings remain unaffected.'}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-slate-500">
                <span>
                  Mode:{' '}
                  <strong className="text-slate-700">
                    {academyPolicy?.modeLabel || 'Phase 1 · Private Booking Requests'}
                  </strong>
                </span>
                <span>
                  Policy version:{' '}
                  <strong className="text-slate-700">
                    {academyPolicy?.activePolicy?.versionCode || 'v1.0'}
                  </strong>
                </span>
              </div>

              <label className="flex items-start gap-2.5 text-[12px] text-slate-600 cursor-pointer leading-[1.5] bg-slate-50 border border-slate-200 rounded-lg p-3">
                <input
                  type="checkbox"
                  checked={earlyStartConsent}
                  onChange={(e) => setEarlyStartConsent(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#1B43B8] shrink-0"
                />
                <span>
                  <strong className="text-slate-800">Optional — Early Start Request (14-day period):</strong>{' '}
                  If my lesson begins within 14 days of booking, I expressly request delivery to start during the statutory cooling-off period and understand I would pay only proportionately for lessons already delivered if I later cancel.
                </span>
              </label>

              {error && <p className="text-base text-red-700">{error}</p>}

              <button
                type="submit"
                disabled={submitting || !acceptedTerms || Boolean(academyPolicy?.pauseNewBookings)}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 py-3 px-4 text-base font-medium text-white bg-[#1B43B8] hover:bg-[#153594] disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    Securing booking on server…
                  </>
                ) : academyPolicy?.pauseNewBookings ? (
                  'New Bookings Temporarily Paused'
                ) : academyPolicy?.phase1BookingMode === 'option_a_request' &&
                  academyPolicy?.operationalPhase === 'phase_1' ? (
                  'Submit Booking Request'
                ) : (
                  'Pay Now – Confirm Booking'
                )}
              </button>
              {!acceptedTerms && (
                <p className="text-[12px] text-amber-800 text-center font-medium">
                  Tick the Terms &amp; Conditions box above to enable booking.
                </p>
              )}
              <p className="text-[13px] text-slate-600 text-center">
                24+ hrs free lesson reschedule/cancellation · Separate 14-day statutory cancellation right applies.
              </p>
            </form>
          )}

          {step === 'receipt' && receipt && (
            <div className="space-y-5 py-2 leading-[1.5]">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="w-6 h-6 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <h3 className="text-lg font-semibold text-slate-900">
                    {receipt.id.startsWith('REQ-')
                      ? 'Booking request submitted — awaiting owner review'
                      : receipt.stripeHostedReady
                        ? 'Provisional booking saved — complete payment on Stripe'
                        : 'Provisional booking reservation saved'}
                  </h3>
                  <p className="text-base text-slate-600 mt-0.5 leading-[1.5]">
                    {receipt.id.startsWith('REQ-')
                      ? 'Your private booking request has been logged safely. Once approved, we will send private bank transfer details and a 24-hour reservation hold.'
                      : receipt.stripeHostedReady
                        ? 'Your provisional slot is saved. Pay now on Stripe or complete payment by your 3-day payment deadline to confirm it.'
                        : 'Your booking slot is currently provisional (not confirmed or guaranteed until paid). Automated reminders fire at 5 days, 3 days (payment deadline), and 48 hours prior.'}
                  </p>
                </div>
              </div>

              {receipt.stripeHostedReady && receipt.checkoutUrl ? (
                <div className="space-y-1.5">
                  <a
                    href={receipt.checkoutUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 py-3 px-4 text-base font-semibold text-white bg-[#1B43B8] hover:bg-[#153594] rounded-lg shadow-xs transition-colors"
                  >
                    <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                    Pay £{receipt.totalAmount.toFixed(2)} on Hosted Stripe Checkout
                    <ExternalLink className="w-4 h-4" aria-hidden="true" />
                  </a>
                  <p className="text-[13px] text-slate-600 text-center">Free cancellation 24+ hrs before.</p>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <a
                      href={`https://wa.me/${waTarget}?text=${encodeURIComponent(
                        `Hi Ignite Driving Academy, I have booked ${receipt.packageLabel} (${receipt.transmission}) from ${receipt.postcode}. Ref: ${receipt.id}, Total: £${receipt.totalAmount.toFixed(2)}.`
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[44px] inline-flex items-center justify-center gap-2 py-2.5 px-4 text-base font-semibold text-white bg-[#1FAF38] hover:bg-[#18912C] rounded-lg"
                    >
                      <MessageCircle className="w-4 h-4" aria-hidden="true" />
                      Confirm on WhatsApp
                    </a>
                    <a
                      href={telHref}
                      className="min-h-[44px] inline-flex items-center justify-center gap-2 py-2.5 px-4 text-base font-semibold text-[#0F276F] bg-[#EEF2FC] hover:bg-[#E1E8FA] border border-[#1B43B8]/25 rounded-lg"
                    >
                      <PhoneCall className="w-4 h-4" aria-hidden="true" />
                      Call {settings.phoneNumber}
                    </a>
                  </div>
                  <p className="text-[13px] text-slate-600 text-center">Free cancellation 24+ hrs before.</p>
                </div>
              )}

              {receipt.bankDetailsEmailMessage && (
                <div
                  className={`rounded-lg border px-3.5 py-2.5 text-[13px] leading-[1.5] ${
                    receipt.bankDetailsEmailSent
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                      : 'border-amber-200 bg-amber-50 text-amber-950'
                  }`}
                >
                  <p className="font-semibold">
                    {receipt.bankDetailsEmailSent
                      ? 'Bank details email sent automatically'
                      : 'Bank details email pending manual confirmation'}
                  </p>
                  <p className="mt-0.5">{receipt.bankDetailsEmailMessage}</p>
                </div>
              )}

              {settings.bankTransferEnabled !== false && (
                <BankTransferDetailsBox
                  settings={settings}
                  amountGbp={receipt.totalAmount}
                  referenceId={receipt.id}
                  compact
                />
              )}

              <dl className="divide-y divide-slate-200 border-y border-slate-200 text-base">
                <div className="py-2.5 flex justify-between">
                  <dt className="text-slate-600">Reference</dt>
                  <dd className="font-mono font-medium text-slate-900">{receipt.id}</dd>
                </div>
                <div className="py-2.5 flex justify-between">
                  <dt className="text-slate-600">Learner</dt>
                  <dd className="text-slate-900 font-medium">{receipt.studentName}</dd>
                </div>
                <div className="py-2.5 flex justify-between">
                  <dt className="text-slate-600">Course</dt>
                  <dd className="text-slate-900">
                    {receipt.packageLabel} · {receipt.transmission}
                  </dd>
                </div>
                <div className="py-2.5 flex justify-between gap-4">
                  <dt className="text-slate-600">Pickup location</dt>
                  <dd className="text-right text-slate-900">
                    {receipt.pickupAddress ? `${receipt.pickupAddress}, ` : ''}
                    <span className="font-mono">{receipt.postcode}</span>
                  </dd>
                </div>
                {(receipt.lessonDate !== 'TBC' || receipt.lessonTime) && (
                  <div className="py-2.5 flex justify-between gap-4">
                    <dt className="text-slate-600">Requested slot</dt>
                    <dd className="font-mono text-slate-900">
                      {receipt.lessonDate}
                      {receipt.lessonTime ? ` · ${receipt.lessonTime}` : ''}
                    </dd>
                  </div>
                )}
                {typeof receipt.travelBufferMinutes === 'number' && receipt.travelBufferMinutes > 0 && (
                  <div className="py-2.5 flex justify-between gap-4">
                    <dt className="text-slate-600">Travel-time buffer</dt>
                    <dd className="font-mono text-emerald-700 text-right">
                      min 25m gap or {receipt.travelEstimatedMinutes ?? 0}m drive + 10m safety = {receipt.travelBufferMinutes}m
                    </dd>
                  </div>
                )}
                <div className="py-2.5 flex justify-between">
                  <dt className="text-slate-600">Payment method</dt>
                  <dd className="text-right font-medium text-slate-900">
                    {receipt.paymentMethod === 'stripe_checkout'
                      ? 'Stripe Card / Payment Link'
                      : 'Bank Transfer (Preferred)'}
                  </dd>
                </div>
                <div className="py-2.5 flex justify-between">
                  <dt className="text-slate-600">Lesson / course fee</dt>
                  <dd className="font-mono tabular-nums text-slate-900">{formatMoneyGbp(receipt.basePrice)}</dd>
                </div>
                {receipt.discountAmount > 0 && (
                  <div className="py-2.5 flex justify-between text-emerald-700">
                    <dt>Student discount</dt>
                    <dd className="font-mono tabular-nums">−{formatMoneyGbp(receipt.discountAmount)}</dd>
                  </div>
                )}
                <div className="py-2.5 flex justify-between">
                  <dt className="text-slate-600">Card surcharge / booking fee</dt>
                  <dd className="font-mono tabular-nums font-medium text-emerald-700">£0.00</dd>
                </div>
                <div className="py-2.5 flex justify-between">
                  <dt className="text-slate-600">Status</dt>
                  <dd className="font-mono text-[13px] uppercase px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                    {receipt.status}
                  </dd>
                </div>
                <div className="py-2.5 flex justify-between font-bold">
                  <dt className="text-slate-900">Total amount to be paid</dt>
                  <dd className="font-mono tabular-nums text-lg text-[#061133]">
                    {formatMoneyGbp(receipt.totalAmount)}
                  </dd>
                </div>
              </dl>

              {(() => {
                const termsUrl = `${window.location.origin}/?policy=terms`;
                const adminEmail = receipt.adminCopyEmail || DEFAULT_ADMIN_COPY_EMAIL;
                const publicCopyText = formatAdminCopyText(receipt, settings.phoneNumber, false);
                const adminCopyText =
                  receipt.adminCopySummary || formatAdminCopyText(receipt, settings.phoneNumber, true);
                const feeLine =
                  receipt.paymentMethod === 'stripe_checkout'
                    ? `All-inclusive total: ${formatMoneyGbp(receipt.totalAmount)} (£0 extra card surcharge)`
                    : `Bank transfer (preferred · £0 fee): ${formatMoneyGbp(receipt.totalAmount)} total`;
                const emailSubject = `Ignite Driving Academy — Booking ${receipt.id} & Payment Receipt`;
                const bizEmail = settings.businessEmail || 'ignitedrivingacademyy@gmail.com';
                const messageBody = `Hi ${receipt.studentName},\n\nThank you for booking ${receipt.packageLabel} (${receipt.transmission}) with ${settings.leadInstructorName} trading as IGNITE DRIVING ACADEMY (Ref: ${receipt.id}).\n\nPayment details:\n${feeLine}\nBank transfer details are sent securely on WhatsApp or email once your lesson slot is confirmed.\n\nPlease note: All lessons start in Coventry (CV1–CV6 pick-up only, including Gallagher/Ricoh/Arena & Exhall area). We can take you to Warwick or Nuneaton for practice and practical tests only — no pick-up from Warwick or Nuneaton.\n\nPlease review our Terms & Conditions (including our 24-hour cancellation policy — late cancellation inside 24 hours: full charge for the entire duration of the lesson, No Refund):\n${termsUrl}\n\nNeed to rearrange or have a complaint? Contact ${settings.leadInstructorName} at ${bizEmail} or call/WhatsApp ${settings.phoneNumber}.`;
                return (
                  <div className="space-y-3">
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2.5 text-[13px]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-bold text-[#061133]">
                          Booking summary &amp; admin copy
                        </p>
                        <span className="font-mono text-[12px] text-slate-600">
                          {receipt.id} · {formatMoneyGbp(receipt.totalAmount)}
                        </span>
                      </div>
                      <pre className="whitespace-pre-wrap font-mono text-[12px] leading-[1.45] bg-white border border-slate-200 rounded-lg p-3 text-slate-700 max-h-40 overflow-y-auto">
                        {publicCopyText}
                      </pre>
                      <div className="flex flex-wrap gap-2">
                        <a
                          href={`mailto:${encodeURIComponent(adminEmail)}?subject=${encodeURIComponent(`Admin Copy — Booking ${receipt.id} (${formatMoneyGbp(receipt.totalAmount)})`)}&body=${encodeURIComponent(adminCopyText)}`}
                          className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0A1B4D] hover:bg-[#1B43B8] rounded-lg"
                        >
                          <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                          Send Copy to Admin
                        </a>
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard?.writeText(publicCopyText);
                            setCopiedAdminSummary(true);
                            window.setTimeout(() => setCopiedAdminSummary(false), 2000);
                          }}
                          className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
                        >
                          <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                          {copiedAdminSummary ? 'Summary Copied' : 'Copy Summary'}
                        </button>
                      </div>
                    </div>

                    <div className="bg-[#EEF2FC]/80 border border-[#1B43B8]/25 rounded-xl p-4 space-y-2.5 text-[13px]">
                      <p className="font-semibold text-[#0F276F]">
                        Learner receipt &amp; Terms link prepared for {receipt.email}
                      </p>
                      <p className="text-slate-600 leading-[1.5]">
                        Includes your payment summary ({feeLine}), 24-hour cancellation policy &amp; 14-day unused refund details:
                      </p>
                      <div className="flex flex-wrap gap-2 pt-0.5">
                        <a
                          href={`mailto:${encodeURIComponent(receipt.email)}?subject=${encodeURIComponent(emailSubject)}&body=${encodeURIComponent(messageBody)}`}
                          className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 text-base font-semibold text-white bg-[#1B43B8] hover:bg-[#153594] rounded-lg"
                        >
                          <Mail className="w-4 h-4" aria-hidden="true" />
                          Email Receipt &amp; Terms
                        </a>
                        <a
                          href={`https://wa.me/?text=${encodeURIComponent(messageBody)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 text-base font-semibold text-white bg-[#1FAF38] hover:bg-[#18912C] rounded-lg"
                        >
                          <MessageCircle className="w-4 h-4" aria-hidden="true" />
                          WhatsApp Copy
                        </a>
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard?.writeText(termsUrl);
                            setCopiedTerms(true);
                            window.setTimeout(() => setCopiedTerms(false), 2000);
                          }}
                          className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 text-base font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                        >
                          <Copy className="w-4 h-4" aria-hidden="true" />
                          {copiedTerms ? 'Link Copied' : 'Copy Link'}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })()}
              <button
                type="button"
                onClick={onClose}
                className="w-full min-h-[44px] py-2.5 text-base font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors"
              >
                Done
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
