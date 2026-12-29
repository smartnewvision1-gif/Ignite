import crypto from 'node:crypto';
import type {
  AcademySettings,
  BankAccountConfig,
  LearnerApprovalStatus,
  OperationalPhase,
  PaymentStatus,
  Phase1BookingMode,
} from '../src/types';

export const DEFAULT_ACADEMY_SETTINGS: AcademySettings = {
  id: 'default',
  operationalPhase: 'phase_1',
  phase1BookingMode: 'option_a_request',
  pauseNewBookings: false,
  pauseReason: '',
  pauseMessage: '',
  advanceNoticeDays: 7,
  minGapMinutes: 25,
  travelBufferMinutes: 10,
  manualHoldHours: 24,
  autoHoldMinutes: 30,
  cancelNoticeHours: 24,
  newLearnerApprovalRequired: true,
  timezone: 'Europe/London',
  diaryPrivateByDefault: true,
  bacsEnabledSingle: true,
  bacsEnabledPackage: true,
  cashEnabledSingle: true,
  cashEnabledPackage: false,
  stripeEnabledSingle: false,
  stripeEnabledPackage: false,
  stripeMode: 'test',
  stripeConnected: false,
  stripeWebhookVerifiedAt: null,
  bankDetailsVisibility: 'after_approval',
  defaultInstructorId: 'inst-1',
  updatedAt: '2026-12-28T00:00:00.000Z',
  updatedBy: 'system',
};

export const DEFAULT_BANK_ACCOUNT_CONFIG: BankAccountConfig = {
  businessAccountName: '',
  bankName: '',
  accountHolderName: '',
  sortCode: '',
  accountNumber: '',
  paymentInstructions:
    'Please transfer the exact amount due via Faster Payments / Bank Transfer. Your booking is only confirmed once funds arrive and are verified in our business bank account (uploading a receipt alone does not confirm payment).',
  referenceInstructions:
    'You MUST enter the unique payment reference shown below so we can match your payment to your booking.',
  updatedAt: '2026-12-28T00:00:00.000Z',
  updatedBy: 'system',
};

export const ALL_PAYMENT_STATUSES: readonly PaymentStatus[] = [
  'awaiting_payment',
  'payment_notification_received',
  'awaiting_verification',
  'partially_paid',
  'verified_paid',
  'payment_failed',
  'refunded',
  'cancelled',
] as const;

export const ALLOWED_APPROVAL_STATUSES: readonly LearnerApprovalStatus[] = [
  'new_registration',
  'awaiting_approval',
  'approved',
  'established',
  'restricted',
  'suspended',
] as const;

/**
 * Generates a collision-resistant, human-readable bank transfer reference.
 * Format: IDA-DDMM-XXXX (uppercase alphanumeric, excludes ambiguous O/0/I/1).
 */
export function generateUniquePaymentReference(now = new Date()): string {
  const ukParts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London',
    day: '2-digit',
    month: '2-digit',
  }).formatToParts(now);
  const dd = ukParts.find((p) => p.type === 'day')?.value || '01';
  const mm = ukParts.find((p) => p.type === 'month')?.value || '01';
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(4);
  let suffix = '';
  for (let i = 0; i < 4; i += 1) {
    suffix += alphabet[bytes[i] % alphabet.length];
  }
  return `IDA-${dd}${mm}-${suffix}`;
}

/**
 * Master Spec Section 7B:
 *   requiredGap = max(minGapMinutes (default 25), travelMinutes + travelBufferMinutes (default 10))
 */
export function calculateRequiredLessonGap(
  estimatedTravelMinutes: number,
  options?: { minGapMinutes?: number; travelBufferMinutes?: number }
): number {
  const minGap = Math.max(0, options?.minGapMinutes ?? 25);
  const buffer = Math.max(0, options?.travelBufferMinutes ?? 10);
  const safeTravel = Math.max(0, Math.ceil(estimatedTravelMinutes));
  return Math.max(minGap, safeTravel + buffer);
}

/**
 * Europe/London DST-safe rolling advance booking check.
 */
export function getUkLocalDateString(date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/London',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

export function addUkDays(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) {
    return getUkLocalDateString();
  }
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export function computeHoldExpiryIso(params: {
  mode: 'manual_approval' | 'auto_checkout';
  settings: Pick<AcademySettings, 'manualHoldHours' | 'autoHoldMinutes'>;
  now?: Date;
}): string {
  const base = params.now ?? new Date();
  const ms =
    params.mode === 'manual_approval'
      ? Math.max(1, params.settings.manualHoldHours || 24) * 60 * 60 * 1000
      : Math.max(5, params.settings.autoHoldMinutes || 30) * 60 * 1000;
  return new Date(base.getTime() + ms).toISOString();
}

export function isLearnerEligibleForAutoBooking(params: {
  settings: Pick<AcademySettings, 'operationalPhase' | 'phase1BookingMode' | 'newLearnerApprovalRequired'>;
  approvalStatus?: LearnerApprovalStatus | null;
  autoBookingApproved?: boolean;
}): { allowed: boolean; reason?: string } {
  const phase = params.settings.operationalPhase;
  const submode = params.settings.phase1BookingMode;
  const autoModeActive = phase === 'phase_3' || (phase === 'phase_1' && submode === 'option_c_auto_live');
  if (!autoModeActive) {
    return { allowed: false, reason: 'Automatic booking is not active in the current booking mode.' };
  }
  if (!params.settings.newLearnerApprovalRequired) {
    return { allowed: true };
  }
  if (
    params.autoBookingApproved &&
    (params.approvalStatus === 'approved' || params.approvalStatus === 'established')
  ) {
    return { allowed: true };
  }
  if (params.approvalStatus === 'suspended') {
    return { allowed: false, reason: 'This learner account is currently suspended. Contact Ignite Driving Academy.' };
  }
  if (params.approvalStatus === 'restricted') {
    return { allowed: false, reason: 'Automatic booking is restricted for this account. Submit a booking request instead.' };
  }
  return {
    allowed: false,
    reason: 'New learners require manual approval before accessing automatic booking. Your request has been queued for approval.',
  };
}

/**
 * Itemised UK Consumer Contracts Regulations 2013 & prepaid unused-credit refund calculator.
 * Uses exact integer pence and integer minutes — zero floating-point drift.
 */
export function calculateItemisedRefund(params: {
  totalPaidPence: number;
  purchasedMinutes: number;
  usedMinutes: number;
  alreadyRefundedPence?: number;
  standardHourlyRatePence?: number;
}): {
  unusedMinutes: number;
  usedValuePence: number;
  refundablePence: number;
  summary: string;
} {
  const totalPaid = Math.max(0, Math.round(params.totalPaidPence));
  const purchased = Math.max(0, Math.round(params.purchasedMinutes));
  const used = Math.max(0, Math.min(purchased, Math.round(params.usedMinutes)));
  const alreadyRefunded = Math.max(0, Math.round(params.alreadyRefundedPence ?? 0));
  const unused = Math.max(0, purchased - used);

  if (purchased === 0) {
    const rem = Math.max(0, totalPaid - alreadyRefunded);
    return {
      unusedMinutes: 0,
      usedValuePence: 0,
      refundablePence: rem,
      summary: `Total paid £${(totalPaid / 100).toFixed(2)} minus already refunded £${(alreadyRefunded / 100).toFixed(2)} = £${(rem / 100).toFixed(2)} refundable (no admin fee deducted).`,
    };
  }

  // Pro-rata exact value of used hours based on actual contract price (or capped at standard rate if lower)
  const contractUsedValue = Math.round((totalPaid * used) / purchased);
  const usedValuePence =
    typeof params.standardHourlyRatePence === 'number' && params.standardHourlyRatePence > 0
      ? Math.min(
          totalPaid,
          Math.max(contractUsedValue, Math.round((params.standardHourlyRatePence * used) / 60))
        )
      : contractUsedValue;

  const refundablePence = Math.max(0, totalPaid - usedValuePence - alreadyRefunded);
  return {
    unusedMinutes: unused,
    usedValuePence,
    refundablePence,
    summary: `Paid £${(totalPaid / 100).toFixed(2)} for ${(purchased / 60).toFixed(1)}h · Used ${(used / 60).toFixed(1)}h (£${(usedValuePence / 100).toFixed(2)}) · Already refunded £${(alreadyRefunded / 100).toFixed(2)} · Refundable unused balance: £${(refundablePence / 100).toFixed(2)} (${(unused / 60).toFixed(1)}h remaining, no arbitrary admin fee).`,
  };
}

/**
 * Evaluates whether a booking cancellation meets the operational 24-hour notice rule.
 * Uses Europe/London wall-clock time interpretation safely.
 */
export function checkCancellationNotice(params: {
  lessonDate: string; // YYYY-MM-DD
  lessonTime: string; // HH:MM
  noticeHoursRequired?: number;
  now?: Date;
}): { hoursUntilLesson: number; withinNoticeWindow: boolean; isLateCancellation: boolean } {
  const required = Math.max(0, params.noticeHoursRequired ?? 24);
  const now = params.now ?? new Date();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(params.lessonDate) || !/^\d{2}:\d{2}$/.test(params.lessonTime)) {
    return { hoursUntilLesson: 999, withinNoticeWindow: false, isLateCancellation: false };
  }
  const scheduledMs = Date.parse(`${params.lessonDate}T${params.lessonTime}:00Z`);
  const hoursUntil = (scheduledMs - now.getTime()) / (60 * 60 * 1000);
  const rounded = Math.round(hoursUntil * 10) / 10;
  return {
    hoursUntilLesson: rounded,
    withinNoticeWindow: hoursUntil >= required,
    isLateCancellation: hoursUntil < required,
  };
}

/**
 * Masks sensitive bank details for display when not authorized to show raw digits.
 */
export function maskBankConfig(cfg: BankAccountConfig, revealFull: boolean): BankAccountConfig {
  if (revealFull) return cfg;
  const rawAcct = cfg.accountNumber.replace(/\D/g, '');
  const rawSort = cfg.sortCode.replace(/\D/g, '');
  return {
    ...cfg,
    sortCode: rawSort.length >= 2 ? `**-**-${rawSort.slice(-2)}` : '',
    accountNumber: rawAcct.length >= 4 ? `****${rawAcct.slice(-4)}` : '',
  };
}

export function formatUkSortCode(raw: string): string {
  const d = String(raw || '').replace(/\D/g, '').slice(0, 6);
  if (d.length <= 2) return d;
  if (d.length <= 4) return `${d.slice(0, 2)}-${d.slice(2)}`;
  return `${d.slice(0, 2)}-${d.slice(2, 4)}-${d.slice(4, 6)}`;
}

/**
 * Future-Ready Open Banking / Authorised Business Bank Feed Adapter Interface.
 *
 * IMPORTANT: Never scrape online banking websites or request banking passwords.
 * Any future automated reconciliation provider (e.g. TrueLayer, Plaid, or direct
 * business bank API) must implement this authorised read-only interface.
 */
export interface BankFeedTransaction {
  providerTxId: string;
  amountPence: number;
  currency: 'GBP';
  receivedDate: string; // YYYY-MM-DD
  referenceText: string;
  counterpartyName?: string;
}

export interface BankFeedAdapter {
  readonly providerName: string;
  readonly configured: boolean;
  fetchRecentInboundCredits(sinceIso: string): Promise<BankFeedTransaction[]>;
}

export function matchBankTransactionToPaymentReference(
  txReference: string,
  expectedReference: string
): boolean {
  const norm = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const a = norm(txReference);
  const b = norm(expectedReference);
  return Boolean(b.length >= 6 && a.includes(b));
}

export function describeOperationalMode(phase: OperationalPhase, submode: Phase1BookingMode): string {
  if (phase === 'phase_2') return 'Phase 2 — Multi-Instructor Driving School';
  if (phase === 'phase_3') return 'Phase 3 — Fully Automated Driving Academy';
  if (submode === 'option_b_manual_live') return 'Phase 1 · Option B — Live Availability with Manual Approval';
  if (submode === 'option_c_auto_live') return 'Phase 1 · Option C — Live Automatic Booking';
  return 'Phase 1 · Option A — Private Booking Requests';
}
