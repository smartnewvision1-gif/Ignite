import crypto from 'node:crypto';
import type express from 'express';
import { z } from 'zod';
import { db } from './db.ts';
import * as dbRepo from './db.ts';
import { sendBankDetailsEmail, type BankDetailsEmailResult } from './bankDetailsMailer.ts';
import {
  DEFAULT_SCHEDULING_CONFIG,
  evaluateBookingWindow,
  normalizeSchedulingConfig,
} from './availabilityRules.ts';
import { INITIAL_SITE_SETTINGS } from '../src/data/seedData.ts';
import type {
  AcademyBookingRequest,
  AcademyRefundRecord,
  AcademySettings,
  BankAccountConfig,
  BookingModeHistoryEntry,
  ComplaintRecord,
  CreditLedgerEntry,
  LearnerApprovalProfile,
  LegalConsentRecord,
  NotificationItem,
  OwnerOverrideRecord,
  PackagePurchaseRecord,
  PaymentNotificationRecord,
  PaymentRecord,
  PolicyVersionRecord,
  SchedulingConfig,
  SiteSettings,
  WaitingListRecord,
} from '../src/types';
import {
  calculateItemisedRefund,
  checkCancellationNotice,
  computeHoldExpiryIso,
  DEFAULT_ACADEMY_SETTINGS,
  DEFAULT_BANK_ACCOUNT_CONFIG,
  describeOperationalMode,
  formatUkSortCode,
  generateUniquePaymentReference,
  isLearnerEligibleForAutoBooking,
  maskBankConfig,
} from './academyEngine.ts';

interface AcademyRouteHelpers {
  isValidStaffSession: (req: express.Request) => boolean;
  extractBearerToken: (req: express.Request) => string | null;
  appendAudit: (action: string, actor: string, ref: string) => void;
  cleanText: (raw: unknown, maxLen?: number) => string;
}

// --- SQLite KV Table (mirrors Supabase normalized tables for local Express + vitest) ---
function ensureAcademyTables() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS academy_settings_kv (
      key TEXT PRIMARY KEY,
      json_value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS academy_payments (
      id TEXT PRIMARY KEY,
      payment_reference TEXT NOT NULL UNIQUE,
      booking_id TEXT,
      booking_request_id TEXT,
      package_purchase_id TEXT,
      learner_email TEXT NOT NULL,
      learner_name TEXT NOT NULL,
      instructor_id TEXT NOT NULL DEFAULT 'inst-1',
      method TEXT NOT NULL,
      amount_due_pence INTEGER NOT NULL DEFAULT 0,
      amount_received_pence INTEGER NOT NULL DEFAULT 0,
      refunded_pence INTEGER NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'GBP',
      payment_status TEXT NOT NULL DEFAULT 'awaiting_payment',
      verification_status TEXT NOT NULL DEFAULT 'unverified',
      received_date TEXT,
      reservation_deadline TEXT,
      late_payment_flag INTEGER NOT NULL DEFAULT 0,
      stripe_session_id TEXT,
      stripe_event_id TEXT UNIQUE,
      private_note TEXT NOT NULL DEFAULT '',
      verified_by TEXT,
      verified_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS academy_payment_notifications (
      id TEXT PRIMARY KEY,
      payment_id TEXT NOT NULL,
      payment_reference TEXT NOT NULL,
      learner_email TEXT NOT NULL,
      claimed_amount_pence INTEGER NOT NULL DEFAULT 0,
      transfer_date TEXT,
      sender_reference_used TEXT NOT NULL DEFAULT '',
      learner_note TEXT NOT NULL DEFAULT '',
      receipt_filename TEXT NOT NULL DEFAULT '',
      review_status TEXT NOT NULL DEFAULT 'pending',
      reviewed_by TEXT,
      reviewed_at TEXT,
      review_note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS academy_credit_ledger (
      id TEXT PRIMARY KEY,
      idempotency_key TEXT NOT NULL UNIQUE,
      package_purchase_id TEXT,
      learner_email TEXT NOT NULL,
      booking_id TEXT,
      entry_type TEXT NOT NULL,
      delta_minutes INTEGER NOT NULL,
      balance_after_minutes INTEGER NOT NULL,
      reason TEXT NOT NULL DEFAULT '',
      actor TEXT NOT NULL DEFAULT 'system',
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS academy_slot_reservations (
      id TEXT PRIMARY KEY,
      instructor_id TEXT NOT NULL,
      lesson_date TEXT NOT NULL,
      start_time TEXT NOT NULL,
      duration_minutes INTEGER NOT NULL,
      booking_ref TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'held',
      expires_at TEXT,
      created_at TEXT NOT NULL,
      UNIQUE(instructor_id, lesson_date, start_time, status)
    );
    CREATE TABLE IF NOT EXISTS academy_webhook_events (
      event_id TEXT PRIMARY KEY,
      provider TEXT NOT NULL DEFAULT 'stripe',
      event_type TEXT NOT NULL,
      processed_at TEXT NOT NULL
    );
  `);
}

export interface NotificationTemplateEntry {
  id: string;
  key: string;
  title: string;
  subject: string;
  body: string;
  enabled: boolean;
  updatedAt: string;
}

export const DEFAULT_NOTIFICATION_TEMPLATES: NotificationTemplateEntry[] = [
  {
    id: 'tpl-reg',
    key: 'registration_welcome',
    title: 'Registration Welcome',
    subject: 'Welcome to Ignite Driving Academy',
    body: 'Hi {{learnerName}}, thank you for registering. New accounts are reviewed manually before instant booking access is enabled.',
    enabled: true,
    updatedAt: '2026-12-28T00:00:00.000Z',
  },
  {
    id: 'tpl-req-approved',
    key: 'request_approved_payment',
    title: 'Booking Request Approved (24h Hold)',
    subject: 'Slot held for 24 hours — {{bookingRef}}',
    body: 'Hi {{learnerName}}, your slot on {{date}} at {{time}} is held for 24 hours. Please transfer {{amount}} using reference {{paymentRef}} so we can verify receipt.',
    enabled: true,
    updatedAt: '2026-12-28T00:00:00.000Z',
  },
  {
    id: 'tpl-pay-verified',
    key: 'payment_verified',
    title: 'Payment Verified & Booking Confirmed',
    subject: 'Payment verified — {{paymentRef}}',
    body: 'Hi {{learnerName}}, we have verified {{amount}} in our business bank account. Your booking {{bookingRef}} is now confirmed.',
    enabled: true,
    updatedAt: '2026-12-28T00:00:00.000Z',
  },
  {
    id: 'tpl-cancel-14d',
    key: 'statutory_14_day_ack',
    title: '14-Day Statutory Cancellation Acknowledgement',
    subject: 'Cancellation notice received — {{refundRef}}',
    body: 'Hi {{learnerName}}, we have received and logged your statutory 14-day cancellation notice ({{refundRef}}). Any refund due will be calculated cleanly and returned via the original payment method.',
    enabled: true,
    updatedAt: '2026-12-28T00:00:00.000Z',
  },
  {
    id: 'tpl-complaint-ack',
    key: 'complaint_acknowledged',
    title: 'Complaint Acknowledgement',
    subject: 'We have logged your message — {{complaintRef}}',
    body: 'Hi {{learnerName}}, thank you for contacting Ignite Driving Academy. Your message has been logged under reference {{complaintRef}} and will be reviewed promptly.',
    enabled: true,
    updatedAt: '2026-12-28T00:00:00.000Z',
  },
];

export function recordLegalConsentEntry(params: {
  learnerEmail: string;
  bookingId?: string | null;
  packagePurchaseId?: string | null;
  policyVersionId: string;
  consentType: LegalConsentRecord['consentType'];
  granted: boolean;
  statementText?: string;
}): LegalConsentRecord {
  ensureAcademyTables();
  const list = getKv<LegalConsentRecord[]>('legal_consents', []);
  const entry: LegalConsentRecord = {
    id: `LC-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
    learnerEmail: String(params.learnerEmail || '').trim().toLowerCase(),
    bookingId: params.bookingId || null,
    packagePurchaseId: params.packagePurchaseId || null,
    policyVersionId: params.policyVersionId || 'pol-v1-0',
    consentType: params.consentType,
    granted: Boolean(params.granted),
    statementText: params.statementText || '',
    createdAt: new Date().toISOString(),
  };
  setKv('legal_consents', [entry, ...list].slice(0, 1000));
  return entry;
}

function pushDashboardAlert(payload: {
  category: NotificationItem['category'];
  title: string;
  body: string;
  recipient: string;
}): void {
  try {
    const current = dbRepo.getCollection<NotificationItem[]>('notifications', []);
    const list = Array.isArray(current) ? current : [];
    const alert: NotificationItem = {
      id: `notif-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      category: payload.category,
      title: payload.title,
      body: payload.body,
      recipient: payload.recipient,
      channels: ['web'],
      createdAt: new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
      read: false,
    };
    dbRepo.saveCollection('notifications', [alert, ...list].slice(0, 50));
  } catch {
    // Non-fatal if notification store unavailable
  }
}

export function expireStaleAcademyHolds(now = new Date()): {
  expiredRequests: number;
  releasedReservations: number;
} {
  ensureAcademyTables();
  const nowMs = now.getTime();
  const nowIso = now.toISOString();

  // 1. Expire approved_awaiting_payment requests whose single 24h hold window elapsed
  const requests = getKv<AcademyBookingRequest[]>('booking_requests', []);
  let expiredRequests = 0;
  const updatedRequests = requests.map((r) => {
    if (
      r.requestStatus === 'approved_awaiting_payment' &&
      r.holdExpiresAt &&
      Date.parse(r.holdExpiresAt) < nowMs
    ) {
      expiredRequests += 1;
      return {
        ...r,
        requestStatus: 'expired' as const,
        updatedAt: nowIso,
      };
    }
    return r;
  });
  if (expiredRequests > 0) {
    setKv('booking_requests', updatedRequests);
  }

  // 2. Release expired temporary slot reservations (24h manual / 30m auto)
  const rel = db
    .prepare(
      `UPDATE academy_slot_reservations
       SET status = 'released'
       WHERE status = 'held' AND expires_at IS NOT NULL AND expires_at < ?`
    )
    .run(nowIso);

  return {
    expiredRequests,
    releasedReservations: Number(rel.changes || 0),
  };
}

export function markAcademyPaymentPaidFromStripe(params: {
  eventId: string;
  sessionId?: string;
  paymentReference?: string;
  bookingId?: string;
  amountTotalPence?: number;
}): { matched: boolean; paymentReference?: string; latePaymentFlag?: boolean } {
  ensureAcademyTables();
  const row = db
    .prepare(
      `SELECT * FROM academy_payments
       WHERE (stripe_session_id IS NOT NULL AND stripe_session_id != '' AND stripe_session_id = ?)
          OR (payment_reference != '' AND payment_reference = ?)
          OR (booking_id IS NOT NULL AND booking_id != '' AND booking_id = ?)`
    )
    .get(
      params.sessionId || '__none__',
      params.paymentReference || '__none__',
      params.bookingId || '__none__'
    ) as Record<string, unknown> | undefined;
  if (!row) return { matched: false };
  const nowIso = new Date().toISOString();
  const received =
    params.amountTotalPence && params.amountTotalPence > 0
      ? params.amountTotalPence
      : Number(row.amount_due_pence || 0);
  const deadlineMs = row.reservation_deadline ? Date.parse(String(row.reservation_deadline)) : NaN;
  const lateFlag = !Number.isNaN(deadlineMs) && Date.now() > deadlineMs;
  db.prepare(
    `UPDATE academy_payments
     SET amount_received_pence = ?, payment_status = 'verified_paid',
         verification_status = 'verified', received_date = ?,
         late_payment_flag = ?, stripe_event_id = ?, verified_by = 'stripe_webhook',
         verified_at = ?, updated_at = ?
     WHERE id = ?`
  ).run(received, nowIso.slice(0, 10), lateFlag ? 1 : 0, params.eventId, nowIso, nowIso, String(row.id));
  return {
    matched: true,
    paymentReference: String(row.payment_reference),
    latePaymentFlag: lateFlag,
  };
}

function getKv<T>(key: string, fallback: T): T {
  const row = db
    .prepare('SELECT json_value FROM academy_settings_kv WHERE key = ?')
    .get(key) as { json_value?: string } | undefined;
  if (!row?.json_value) return fallback;
  try {
    return JSON.parse(row.json_value) as T;
  } catch {
    return fallback;
  }
}

function setKv<T>(key: string, value: T): void {
  db.prepare(
    `INSERT INTO academy_settings_kv (key, json_value, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET json_value = excluded.json_value, updated_at = excluded.updated_at`
  ).run(key, JSON.stringify(value), new Date().toISOString());
}

function loadSettings(): AcademySettings {
  return {
    ...DEFAULT_ACADEMY_SETTINGS,
    ...getKv<Partial<AcademySettings>>('settings', {}),
  };
}

function loadBankConfig(): BankAccountConfig {
  return {
    ...DEFAULT_BANK_ACCOUNT_CONFIG,
    ...getKv<Partial<BankAccountConfig>>('bank_config', {}),
  };
}

function loadActivePolicy(): PolicyVersionRecord {
  const policies = getKv<PolicyVersionRecord[]>('policy_versions', []);
  const active = policies.find((p) => p.active);
  if (active) return active;
  return {
    id: 'pol-v1-0',
    versionCode: 'v1.0',
    title: 'Ignite Driving Academy Standard Booking, Package & Cancellation Terms',
    cancellationNoticeHours: 24,
    statutoryCoolingOffDays: 14,
    summaryText:
      '24-hour notice for lesson cancellations/changes. Separate 14-day statutory cooling-off cancellation right for distance contracts under the UK Consumer Contracts Regulations 2013.',
    fullTermsText:
      'Coventry CV1–CV6 pick-up only · All-inclusive pricing (£0 card surcharge) · 24-hour lesson cancellation/rescheduling notice · Separate statutory 14-day distance-contract cancellation rights · Fair unused prepaid package refund calculation · UK GDPR privacy rights.',
    active: true,
    createdBy: 'system',
    createdAt: '2026-12-28T00:00:00.000Z',
  };
}

function mapPaymentRow(r: Record<string, unknown>): PaymentRecord {
  return {
    id: String(r.id),
    paymentReference: String(r.payment_reference),
    bookingId: r.booking_id ? String(r.booking_id) : null,
    bookingRequestId: r.booking_request_id ? String(r.booking_request_id) : null,
    packagePurchaseId: r.package_purchase_id ? String(r.package_purchase_id) : null,
    learnerEmail: String(r.learner_email),
    learnerName: String(r.learner_name),
    instructorId: String(r.instructor_id || 'inst-1'),
    method: r.method as PaymentRecord['method'],
    amountDuePence: Number(r.amount_due_pence) || 0,
    amountReceivedPence: Number(r.amount_received_pence) || 0,
    refundedPence: Number(r.refunded_pence) || 0,
    currency: 'GBP',
    paymentStatus: r.payment_status as PaymentRecord['paymentStatus'],
    verificationStatus: r.verification_status as PaymentRecord['verificationStatus'],
    receivedDate: r.received_date ? String(r.received_date) : null,
    reservationDeadline: r.reservation_deadline ? String(r.reservation_deadline) : null,
    latePaymentFlag: Boolean(r.late_payment_flag),
    stripeSessionId: r.stripe_session_id ? String(r.stripe_session_id) : null,
    privateNote: String(r.private_note || ''),
    verifiedBy: r.verified_by ? String(r.verified_by) : null,
    verifiedAt: r.verified_at ? String(r.verified_at) : null,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

function allocateUniqueReference(): string {
  for (let i = 0; i < 10; i += 1) {
    const candidate = generateUniquePaymentReference();
    const exists = db
      .prepare('SELECT 1 FROM academy_payments WHERE payment_reference = ?')
      .get(candidate);
    if (!exists) return candidate;
  }
  return `IDA-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

function getLearnerWalletBalanceMinutes(email: string): number {
  const row = db
    .prepare(
      'SELECT COALESCE(SUM(delta_minutes), 0) AS total FROM academy_credit_ledger WHERE learner_email = ?'
    )
    .get(email.toLowerCase()) as { total?: number } | undefined;
  return Math.max(0, Number(row?.total || 0));
}

function appendCreditLedger(params: {
  idempotencyKey: string;
  packagePurchaseId?: string | null;
  learnerEmail: string;
  bookingId?: string | null;
  entryType: CreditLedgerEntry['entryType'];
  deltaMinutes: number;
  reason: string;
  actor: string;
}): { inserted: boolean; balanceAfterMinutes: number } {
  const email = params.learnerEmail.toLowerCase();
  const existing = db
    .prepare('SELECT balance_after_minutes FROM academy_credit_ledger WHERE idempotency_key = ?')
    .get(params.idempotencyKey) as { balance_after_minutes?: number } | undefined;
  if (existing) {
    return { inserted: false, balanceAfterMinutes: Number(existing.balance_after_minutes || 0) };
  }
  const current = getLearnerWalletBalanceMinutes(email);
  const next = Math.max(0, current + Math.round(params.deltaMinutes));
  const id = `crd-${crypto.randomUUID().slice(0, 12)}`;
  db.prepare(
    `INSERT INTO academy_credit_ledger (
       id, idempotency_key, package_purchase_id, learner_email, booking_id,
       entry_type, delta_minutes, balance_after_minutes, reason, actor, created_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    params.idempotencyKey,
    params.packagePurchaseId ?? null,
    email,
    params.bookingId ?? null,
    params.entryType,
    Math.round(params.deltaMinutes),
    next,
    params.reason,
    params.actor,
    new Date().toISOString()
  );
  return { inserted: true, balanceAfterMinutes: next };
}

function recordOverride(entry: Omit<OwnerOverrideRecord, 'id' | 'createdAt'>): OwnerOverrideRecord {
  const list = getKv<OwnerOverrideRecord[]>('owner_overrides', []);
  const record: OwnerOverrideRecord = {
    ...entry,
    id: `ovr-${crypto.randomUUID().slice(0, 12)}`,
    createdAt: new Date().toISOString(),
  };
  setKv('owner_overrides', [record, ...list].slice(0, 500));
  return record;
}

const settingsPatchSchema = z.object({
  operationalPhase: z.enum(['phase_1', 'phase_2', 'phase_3']).optional(),
  phase1BookingMode: z
    .enum(['option_a_request', 'option_b_manual_live', 'option_c_auto_live'])
    .optional(),
  pauseNewBookings: z.boolean().optional(),
  pauseReason: z.string().max(160).optional(),
  pauseMessage: z.string().max(400).optional(),
  advanceNoticeDays: z.number().int().min(0).max(60).optional(),
  minGapMinutes: z.number().int().min(0).max(120).optional(),
  travelBufferMinutes: z.number().int().min(0).max(60).optional(),
  manualHoldHours: z.number().int().min(1).max(168).optional(),
  autoHoldMinutes: z.number().int().min(5).max(180).optional(),
  cancelNoticeHours: z.number().int().min(0).max(168).optional(),
  newLearnerApprovalRequired: z.boolean().optional(),
  bacsEnabledSingle: z.boolean().optional(),
  bacsEnabledPackage: z.boolean().optional(),
  cashEnabledSingle: z.boolean().optional(),
  cashEnabledPackage: z.boolean().optional(),
  stripeEnabledSingle: z.boolean().optional(),
  stripeEnabledPackage: z.boolean().optional(),
  stripeMode: z.enum(['test', 'live']).optional(),
  bankDetailsVisibility: z.enum(['after_approval', 'authenticated_checkout']).optional(),
  reason: z.string().max(240).optional(),
});

const bankConfigSchema = z.object({
  businessAccountName: z.string().trim().min(2).max(120),
  bankName: z.string().trim().min(2).max(120),
  accountHolderName: z.string().trim().min(2).max(120),
  sortCode: z.string().trim().regex(/^\d{2}-?\d{2}-?\d{2}$/, 'Enter a valid 6-digit UK sort code.'),
  accountNumber: z.string().trim().regex(/^\d{8}$/, 'Enter a valid 8-digit UK account number.'),
  paymentInstructions: z.string().trim().max(600),
  referenceInstructions: z.string().trim().max(400),
});

export function mountAcademyRoutes(app: express.Express, helpers: AcademyRouteHelpers) {
  ensureAcademyTables();

  const requireAdmin = (req: express.Request, res: express.Response): boolean => {
    if (!helpers.isValidStaffSession(req)) {
      res.status(401).json({ error: 'Authorised owner/admin session required.' });
      return false;
    }
    return true;
  };

  // --- Public-safe Academy Mode & Enabled Payment Methods (NO bank numbers, NO Stripe secrets) ---
  app.get('/api/academy/settings', (_req, res) => {
    const s = loadSettings();
    const policy = loadActivePolicy();
    const stripeEnvReady = Boolean(
      process.env.STRIPE_SECRET_KEY?.trim() && process.env.STRIPE_WEBHOOK_SECRET?.trim()
    );
    res.json({
      operationalPhase: s.operationalPhase,
      phase1BookingMode: s.phase1BookingMode,
      modeLabel: describeOperationalMode(s.operationalPhase, s.phase1BookingMode),
      pauseNewBookings: s.pauseNewBookings,
      pauseMessage: s.pauseMessage,
      advanceNoticeDays: s.advanceNoticeDays,
      minGapMinutes: s.minGapMinutes,
      travelBufferMinutes: s.travelBufferMinutes,
      manualHoldHours: s.manualHoldHours,
      autoHoldMinutes: s.autoHoldMinutes,
      cancelNoticeHours: s.cancelNoticeHours,
      newLearnerApprovalRequired: s.newLearnerApprovalRequired,
      timezone: s.timezone,
      diaryPrivateByDefault: s.diaryPrivateByDefault,
      paymentMethods: {
        single: {
          bacs: s.bacsEnabledSingle,
          cash: s.cashEnabledSingle,
          stripe: s.stripeEnabledSingle && s.stripeConnected && stripeEnvReady,
        },
        package: {
          bacs: s.bacsEnabledPackage,
          cash: s.cashEnabledPackage,
          stripe: s.stripeEnabledPackage && s.stripeConnected && stripeEnvReady,
        },
      },
      stripeReady: stripeEnvReady && s.stripeConnected,
      bankDetailsVisibility: s.bankDetailsVisibility,
      activePolicy: {
        id: policy.id,
        versionCode: policy.versionCode,
        title: policy.title,
        cancellationNoticeHours: policy.cancellationNoticeHours,
        statutoryCoolingOffDays: policy.statutoryCoolingOffDays,
        summaryText: policy.summaryText,
      },
    });
  });

  // --- Admin Academy Settings, Three-Phase Switching & Mode History ---
  app.get('/api/admin/academy/settings', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const s = loadSettings();
    const history = getKv<BookingModeHistoryEntry[]>('booking_mode_history', []);
    const stripeKeyConfigured = Boolean(process.env.STRIPE_SECRET_KEY?.trim());
    const webhookConfigured = Boolean(process.env.STRIPE_WEBHOOK_SECRET?.trim());
    res.json({
      settings: s,
      modeLabel: describeOperationalMode(s.operationalPhase, s.phase1BookingMode),
      history,
      stripeEnv: {
        secretKeyConfigured: stripeKeyConfigured,
        webhookSecretConfigured: webhookConfigured,
      },
    });
  });

  app.put('/api/admin/academy/settings', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const parsed = settingsPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid academy settings.' });
      return;
    }
    const current = loadSettings();
    const d = parsed.data;
    const stripeEnvReady = Boolean(
      process.env.STRIPE_SECRET_KEY?.trim() && process.env.STRIPE_WEBHOOK_SECRET?.trim()
    );
    // Block enabling live Stripe unless credentials are actually connected & verified
    if (
      (d.stripeEnabledSingle || d.stripeEnabledPackage) &&
      d.stripeMode === 'live' &&
      (!stripeEnvReady || !current.stripeConnected)
    ) {
      res.status(400).json({
        error:
          'Cannot activate live Stripe card payments until STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET are connected and verified on the server.',
      });
      return;
    }

    const next: AcademySettings = {
      ...current,
      operationalPhase: d.operationalPhase ?? current.operationalPhase,
      phase1BookingMode: d.phase1BookingMode ?? current.phase1BookingMode,
      pauseNewBookings: d.pauseNewBookings ?? current.pauseNewBookings,
      pauseReason: d.pauseReason !== undefined ? helpers.cleanText(d.pauseReason, 160) : current.pauseReason,
      pauseMessage: d.pauseMessage !== undefined ? helpers.cleanText(d.pauseMessage, 400) : current.pauseMessage,
      advanceNoticeDays: d.advanceNoticeDays ?? current.advanceNoticeDays,
      minGapMinutes: d.minGapMinutes ?? current.minGapMinutes,
      travelBufferMinutes: d.travelBufferMinutes ?? current.travelBufferMinutes,
      manualHoldHours: d.manualHoldHours ?? current.manualHoldHours,
      autoHoldMinutes: d.autoHoldMinutes ?? current.autoHoldMinutes,
      cancelNoticeHours: d.cancelNoticeHours ?? current.cancelNoticeHours,
      newLearnerApprovalRequired: d.newLearnerApprovalRequired ?? current.newLearnerApprovalRequired,
      bacsEnabledSingle: d.bacsEnabledSingle ?? current.bacsEnabledSingle,
      bacsEnabledPackage: d.bacsEnabledPackage ?? current.bacsEnabledPackage,
      cashEnabledSingle: d.cashEnabledSingle ?? current.cashEnabledSingle,
      cashEnabledPackage: d.cashEnabledPackage ?? current.cashEnabledPackage,
      stripeEnabledSingle: stripeEnvReady
        ? (d.stripeEnabledSingle ?? current.stripeEnabledSingle)
        : false,
      stripeEnabledPackage: stripeEnvReady
        ? (d.stripeEnabledPackage ?? current.stripeEnabledPackage)
        : false,
      stripeMode: d.stripeMode ?? current.stripeMode,
      bankDetailsVisibility: d.bankDetailsVisibility ?? current.bankDetailsVisibility,
      updatedAt: new Date().toISOString(),
      updatedBy: 'owner',
    };
    setKv('settings', next);

    const modeChanged =
      next.operationalPhase !== current.operationalPhase ||
      next.phase1BookingMode !== current.phase1BookingMode ||
      next.pauseNewBookings !== current.pauseNewBookings;
    if (modeChanged) {
      const history = getKv<BookingModeHistoryEntry[]>('booking_mode_history', []);
      const entry: BookingModeHistoryEntry = {
        id: `mh-${crypto.randomUUID().slice(0, 10)}`,
        previousPhase: current.operationalPhase,
        newPhase: next.operationalPhase,
        previousSubmode: current.phase1BookingMode,
        newSubmode: next.phase1BookingMode,
        pauseChangedTo:
          next.pauseNewBookings !== current.pauseNewBookings ? next.pauseNewBookings : null,
        reason: helpers.cleanText(d.reason || 'Owner dashboard update', 240),
        changedBy: 'owner',
        changedAt: next.updatedAt,
      };
      setKv('booking_mode_history', [entry, ...history].slice(0, 200));
      helpers.appendAudit(
        'academy.mode_changed',
        'owner',
        `${describeOperationalMode(next.operationalPhase, next.phase1BookingMode)} · pause=${next.pauseNewBookings}`
      );
    }

    res.json({
      settings: next,
      modeLabel: describeOperationalMode(next.operationalPhase, next.phase1BookingMode),
      preservedPendingRequests: true,
    });
  });

  // --- Dedicated Emergency Pause New Bookings Switch ---
  app.post('/api/admin/academy/pause', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const paused = Boolean(req.body?.paused);
    const reason = helpers.cleanText(req.body?.reason || (paused ? 'Temporary pause' : 'Resumed bookings'), 160);
    const message = helpers.cleanText(
      req.body?.message ||
        (paused
          ? 'New bookings are temporarily paused. Existing confirmed lessons and pending requests are unaffected.'
          : ''),
      400
    );
    const current = loadSettings();
    const next: AcademySettings = {
      ...current,
      pauseNewBookings: paused,
      pauseReason: paused ? reason : '',
      pauseMessage: paused ? message : '',
      updatedAt: new Date().toISOString(),
      updatedBy: 'owner',
    };
    setKv('settings', next);
    const history = getKv<BookingModeHistoryEntry[]>('booking_mode_history', []);
    setKv('booking_mode_history', [
      {
        id: `mh-${crypto.randomUUID().slice(0, 10)}`,
        previousPhase: current.operationalPhase,
        newPhase: next.operationalPhase,
        previousSubmode: current.phase1BookingMode,
        newSubmode: next.phase1BookingMode,
        pauseChangedTo: paused,
        reason,
        changedBy: 'owner',
        changedAt: next.updatedAt,
      },
      ...history,
    ].slice(0, 200));
    helpers.appendAudit(paused ? 'academy.bookings_paused' : 'academy.bookings_resumed', 'owner', reason);
    res.json({ ok: true, settings: next });
  });

  // --- Private Business Bank Account Config (Owner/Admin Only) ---
  app.get('/api/admin/bank-config', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const cfg = loadBankConfig();
    res.json({
      config: {
        ...cfg,
        sortCode: formatUkSortCode(cfg.sortCode),
      },
      configured: Boolean(cfg.sortCode && cfg.accountNumber),
    });
  });

  app.put('/api/admin/bank-config', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const parsed = bankConfigSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid bank account details.' });
      return;
    }
    const prev = loadBankConfig();
    const next: BankAccountConfig = {
      businessAccountName: helpers.cleanText(parsed.data.businessAccountName, 120),
      bankName: helpers.cleanText(parsed.data.bankName, 120),
      accountHolderName: helpers.cleanText(parsed.data.accountHolderName, 120),
      sortCode: parsed.data.sortCode.replace(/\D/g, '').slice(0, 6),
      accountNumber: parsed.data.accountNumber.replace(/\D/g, '').slice(0, 8),
      paymentInstructions: helpers.cleanText(parsed.data.paymentInstructions, 600),
      referenceInstructions: helpers.cleanText(parsed.data.referenceInstructions, 400),
      updatedAt: new Date().toISOString(),
      updatedBy: 'owner',
    };
    setKv('bank_config', next);
    helpers.appendAudit(
      'bank.config_updated',
      'owner',
      `${next.bankName} · ****${next.accountNumber.slice(-4)} (prev ****${prev.accountNumber.slice(-4)})`
    );
    res.json({
      ok: true,
      config: { ...next, sortCode: formatUkSortCode(next.sortCode) },
    });
  });

  // --- Booking Requests (Option A Private / Option B Live Manual / Option C Auto) ---
  app.post('/api/academy/requests', async (req, res) => {
    const settings = loadSettings();
    if (settings.pauseNewBookings) {
      res.status(423).json({
        error:
          settings.pauseMessage ||
          'New bookings are temporarily paused. Please check back soon or message us on WhatsApp.',
        paused: true,
      });
      return;
    }

    const email = helpers.cleanText(req.body?.learnerEmail, 120).toLowerCase();
    const learnerName = helpers.cleanText(req.body?.learnerName, 80);
    const postcode = helpers.cleanText(req.body?.postcode, 12).toUpperCase();
    const preferredDate = helpers.cleanText(req.body?.preferredDate, 16);
    const preferredTimeRange = helpers.cleanText(req.body?.preferredTimeRange, 40);
    const selectedStartTime = helpers.cleanText(req.body?.selectedStartTime, 8);
    const durationMinutes = Math.max(30, Math.min(2400, Number(req.body?.durationMinutes) || 120));
    const amountDuePence = Math.max(0, Math.round(Number(req.body?.amountDuePence) || 0));
    const isPackage = Boolean(req.body?.isPackage);
    const packageId = helpers.cleanText(req.body?.packageId || 'single2', 40);
    const packageLabel = helpers.cleanText(req.body?.packageLabel || 'Driving Lesson', 120);
    const transmission = helpers.cleanText(req.body?.transmission || 'Manual', 24);
    const instructorId = helpers.cleanText(req.body?.instructorId || settings.defaultInstructorId, 60);

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Enter a valid email address.' });
      return;
    }
    if (learnerName.length < 2) {
      res.status(400).json({ error: 'Enter your full name.' });
      return;
    }
    if (!/^CV[1-6](?:\s?\d[A-Z]{2})?$/i.test(postcode)) {
      res.status(400).json({ error: 'Pick-up covers Coventry postcodes only (CV1–CV6).' });
      return;
    }
    if (!req.body?.acceptedTerms) {
      res.status(400).json({ error: 'Please accept the Terms & Conditions and Privacy Policy first.' });
      return;
    }

    // Enforce rolling 7-day advance booking rule & blocked dates on booking requests
    if (preferredDate && /^\d{4}-\d{2}-\d{2}$/.test(preferredDate)) {
      const schedConfig = normalizeSchedulingConfig(
        dbRepo.getCollection<Partial<SchedulingConfig>>('scheduling_config', DEFAULT_SCHEDULING_CONFIG)
      );
      const firstSessionHours = durationMinutes / 60 <= 2.5 ? durationMinutes / 60 : 2;
      const hasTime = /^\d{2}:\d{2}$/.test(selectedStartTime);
      const windowCheck = evaluateBookingWindow({
        config: schedConfig,
        instructorId,
        date: preferredDate,
        time: hasTime ? selectedStartTime : schedConfig.earliestStartTime,
        durationHours: firstSessionHours,
      });
      const hasInstructorReleaseOnDate = schedConfig.slotOverrides.some(
        (o) => (!o.instructorId || o.instructorId === instructorId) && o.date === preferredDate && o.mode === 'open'
      );
      if (
        !windowCheck.allowed &&
        !(windowCheck.blockCode === 'within_7_day_window' && (hasTime ? false : hasInstructorReleaseOnDate))
      ) {
        helpers.appendAudit(
          'booking_request.availability_rule_blocked',
          'public',
          `${preferredDate}${hasTime ? ` ${selectedStartTime}` : ''} · ${windowCheck.blockCode || 'blocked'}`
        );
        const statusCode =
          windowCheck.blockCode === 'past_date' || windowCheck.blockCode === 'outside_working_hours' ? 400 : 409;
        res.status(statusCode).json({
          error:
            windowCheck.reason ||
            `Online bookings start from ${windowCheck.standardBookingStartsDate} (${schedConfig.advanceNoticeDays} full days ahead).`,
          windowCheck,
        });
        return;
      }
    }

    // Check learner approval status
    const learners = getKv<LearnerApprovalProfile[]>('learner_profiles', []);
    let profile = learners.find((l) => l.email === email);
    if (!profile) {
      profile = {
        id: `lrn-${crypto.randomUUID().slice(0, 10)}`,
        email,
        fullName: learnerName,
        phone: helpers.cleanText(req.body?.phone, 24),
        postcode,
        approvalStatus: 'awaiting_approval',
        autoBookingApproved: false,
        assignedInstructorId: instructorId,
        privateNotes: '',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      setKv('learner_profiles', [profile, ...learners]);
    }
    if (profile.approvalStatus === 'suspended') {
      res.status(403).json({
        error: 'This learner account is currently suspended. Please contact Ignite Driving Academy.',
      });
      return;
    }

    const autoCheck = isLearnerEligibleForAutoBooking({
      settings,
      approvalStatus: profile.approvalStatus,
      autoBookingApproved: profile.autoBookingApproved,
    });
    const policy = loadActivePolicy();
    const nowIso = new Date().toISOString();
    const requestId = `REQ-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const paymentReference = allocateUniqueReference();
    const paymentId = `pay-${crypto.randomUUID().slice(0, 10)}`;

    const effectiveSubmode = autoCheck.allowed ? settings.phase1BookingMode : 'option_a_request';
    const holdExpiresAt = autoCheck.allowed
      ? computeHoldExpiryIso({ mode: 'auto_checkout', settings })
      : null;

    // Record legal consent snapshot
    const consents = getKv<LegalConsentRecord[]>('legal_consents', []);
    consents.unshift({
      id: `con-${crypto.randomUUID().slice(0, 10)}`,
      learnerEmail: email,
      bookingId: requestId,
      policyVersionId: policy.id,
      consentType: 'terms_acceptance',
      granted: true,
      statementText: `Accepted ${policy.versionCode}: ${policy.summaryText}`,
      createdAt: nowIso,
    });
    if (req.body?.earlyStart14DayConsent || req.body?.earlyStartConsent) {
      consents.unshift({
        id: `con-${crypto.randomUUID().slice(0, 10)}`,
        learnerEmail: email,
        bookingId: requestId,
        policyVersionId: policy.id,
        consentType: 'early_start_14day_request',
        granted: true,
        statementText:
          'Learner expressly requested driving lessons to begin inside the statutory 14-day cancellation period and acknowledged proportional charges for services already delivered.',
        createdAt: nowIso,
      });
      consents.unshift({
        id: `con-${crypto.randomUUID().slice(0, 10)}`,
        learnerEmail: email,
        bookingId: requestId,
        policyVersionId: policy.id,
        consentType: 'early_start_acknowledgement',
        granted: true,
        statementText:
          'Learner acknowledged proportional payment for lessons delivered before any statutory cancellation.',
        createdAt: nowIso,
      });
    }
    setKv('legal_consents', consents.slice(0, 1000));

    const reqRecord: AcademyBookingRequest = {
      id: requestId,
      learnerEmail: email,
      learnerName,
      phone: helpers.cleanText(req.body?.phone, 24),
      postcode,
      pickupAddress: helpers.cleanText(req.body?.pickupAddress, 160),
      dropoffLocation: helpers.cleanText(req.body?.dropoffLocation, 160),
      instructorId,
      packageId,
      packageLabel,
      durationMinutes,
      preferredDate,
      preferredTimeRange,
      selectedStartTime,
      transmission,
      amountDuePence,
      submittedPhase: settings.operationalPhase,
      submittedSubmode: effectiveSubmode,
      policyVersionId: policy.id,
      requestStatus: 'pending',
      ownerNote: '',
      holdExpiresAt,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    const requests = getKv<AcademyBookingRequest[]>('booking_requests', []);
    setKv('booking_requests', [reqRecord, ...requests].slice(0, 500));

    // Create linked awaiting_payment record with unique reference (NEVER auto-paid)
    db.prepare(
      `INSERT INTO academy_payments (
         id, payment_reference, booking_request_id, learner_email, learner_name, instructor_id,
         method, amount_due_pence, amount_received_pence, refunded_pence, currency,
         payment_status, verification_status, reservation_deadline, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 'GBP', 'awaiting_payment', 'unverified', ?, ?, ?)`
    ).run(
      paymentId,
      paymentReference,
      requestId,
      email,
      learnerName,
      instructorId,
      isPackage ? 'bank_transfer_bacs' : helpers.cleanText(req.body?.paymentMethod || 'bank_transfer_bacs', 30),
      amountDuePence,
      holdExpiresAt,
      nowIso,
      nowIso
    );

    const bankCfg = loadBankConfig();
    const revealBank =
      settings.bankDetailsVisibility === 'authenticated_checkout' && Boolean(req.body?.authenticated);
    const siteSettings = dbRepo.getCollection<SiteSettings>('settings', INITIAL_SITE_SETTINGS);

    // Push immediate alert into the owner/staff dashboard notifications inbox
    pushDashboardAlert({
      category: 'booking',
      title: `New Booking Request — ${learnerName} (${requestId})`,
      body: `${packageLabel} (${transmission}, ${(durationMinutes / 60).toFixed(1).replace(/\.0$/, '')}h) · £${(amountDuePence / 100).toFixed(2)} · ${postcode}${preferredDate ? ` · ${preferredDate}` : ''}${selectedStartTime ? ` at ${selectedStartTime}` : ''}. Ref: ${paymentReference}.`,
      recipient: `${learnerName} (${postcode})`,
    });

    // Automatically email Faster Payments / Bank Transfer details when visibility allows
    let bankDetailsEmail: BankDetailsEmailResult | null = null;
    if (siteSettings.bankTransferEnabled !== false && siteSettings.autoSendBankDetailsOnConfirm !== false) {
      bankDetailsEmail = await sendBankDetailsEmail({
        booking: {
          id: requestId,
          paymentReference,
          name: learnerName,
          email,
          packageLabel,
          transmission,
          hours: Number((durationMinutes / 60).toFixed(1)),
          postcode,
          lessonDate: preferredDate || 'TBC',
          lessonTime: selectedStartTime || undefined,
          amountPence: amountDuePence,
          isProvisional: true,
        },
        settings: siteSettings,
        bankConfig: bankCfg,
      });
      helpers.appendAudit(
        bankDetailsEmail.sent ? 'booking_request.bank_email_sent' : 'booking_request.bank_email_skipped',
        'system',
        `${requestId} (${bankDetailsEmail.mode})`
      );
    }

    helpers.appendAudit(
      'booking_request.created',
      'public',
      `${requestId} · ${paymentReference} · ${settings.operationalPhase}/${effectiveSubmode}`
    );

    res.status(201).json({
      request: reqRecord,
      paymentReference,
      paymentId,
      policyVersion: policy.versionCode,
      requiresManualApproval: !autoCheck.allowed,
      approvalMessage: autoCheck.allowed ? undefined : autoCheck.reason,
      bankInstructions: maskBankConfig(bankCfg, revealBank),
      bankDetailsReleasedAfterApproval: settings.bankDetailsVisibility === 'after_approval',
      bankDetailsEmail,
    });
  });

  app.get('/api/admin/requests', (req, res) => {
    if (!requireAdmin(req, res)) return;
    expireStaleAcademyHolds();
    res.json({ requests: getKv<AcademyBookingRequest[]>('booking_requests', []) });
  });

  app.post('/api/admin/requests/:id/action', async (req, res) => {
    if (!requireAdmin(req, res)) return;
    const reqId = req.params.id;
    const action = helpers.cleanText(req.body?.action, 32);
    const note = helpers.cleanText(req.body?.note, 400);
    const requests = getKv<AcademyBookingRequest[]>('booking_requests', []);
    const idx = requests.findIndex((r) => r.id === reqId);
    if (idx === -1) {
      res.status(404).json({ error: 'Booking request not found.' });
      return;
    }
    const target = requests[idx];
    const settings = loadSettings();
    const nowIso = new Date().toISOString();
    let bankDetailsEmail: BankDetailsEmailResult | null = null;

    if (action === 'approve') {
      // Single clearly defined 24-hour reservation & payment deadline
      target.requestStatus = 'approved_awaiting_payment';
      target.holdExpiresAt = computeHoldExpiryIso({ mode: 'manual_approval', settings });
      target.ownerNote = note;
      target.updatedAt = nowIso;
      db.prepare(
        `UPDATE academy_payments SET reservation_deadline = ?, updated_at = ?
         WHERE booking_request_id = ?`
      ).run(target.holdExpiresAt, nowIso, reqId);
      const payRow = db
        .prepare('SELECT payment_reference FROM academy_payments WHERE booking_request_id = ? LIMIT 1')
        .get(reqId) as { payment_reference?: string } | undefined;
      const siteSettings = dbRepo.getCollection<SiteSettings>('settings', INITIAL_SITE_SETTINGS);
      bankDetailsEmail = await sendBankDetailsEmail({
        booking: {
          id: target.id,
          paymentReference: payRow?.payment_reference || target.id,
          name: target.learnerName,
          email: target.learnerEmail,
          packageLabel: target.packageLabel,
          transmission: target.transmission,
          hours: Number((target.durationMinutes / 60).toFixed(1)),
          postcode: target.postcode,
          lessonDate: target.preferredDate || 'TBC',
          lessonTime: target.selectedStartTime || undefined,
          amountPence: target.amountDuePence,
          isProvisional: false,
        },
        settings: siteSettings,
        bankConfig: loadBankConfig(),
      });
    } else if (action === 'decline') {
      target.requestStatus = 'declined';
      target.holdExpiresAt = null;
      target.ownerNote = note;
      target.updatedAt = nowIso;
      db.prepare(
        `UPDATE academy_payments SET payment_status = 'cancelled', updated_at = ?
         WHERE booking_request_id = ? AND payment_status = 'awaiting_payment'`
      ).run(nowIso, reqId);
    } else if (action === 'offer_alternative') {
      target.requestStatus = 'alternative_offered';
      target.alternativeDate = helpers.cleanText(req.body?.alternativeDate, 16);
      target.alternativeTime = helpers.cleanText(req.body?.alternativeTime, 8);
      target.ownerNote = note;
      target.updatedAt = nowIso;
    } else {
      res.status(400).json({ error: 'Invalid request action.' });
      return;
    }

    requests[idx] = target;
    setKv('booking_requests', requests);
    helpers.appendAudit(`booking_request.${action}`, 'owner', reqId);
    res.json({ ok: true, request: target, bankDetailsEmail });
  });

  // --- Multi-Method Payments & Bank Transfer (BACS) Verification Queue ---
  app.get('/api/admin/payments', (req, res) => {
    if (!requireAdmin(req, res)) return;
    expireStaleAcademyHolds();
    const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const rows = statusFilter
      ? (db
          .prepare('SELECT * FROM academy_payments WHERE payment_status = ? ORDER BY created_at DESC LIMIT 300')
          .all(statusFilter) as Array<Record<string, unknown>>)
      : (db
          .prepare('SELECT * FROM academy_payments ORDER BY created_at DESC LIMIT 300')
          .all() as Array<Record<string, unknown>>);
    const notifRows = db
      .prepare('SELECT * FROM academy_payment_notifications ORDER BY created_at DESC LIMIT 300')
      .all() as Array<Record<string, unknown>>;

    res.json({
      payments: rows.map(mapPaymentRow),
      notifications: notifRows.map((n) => ({
        id: String(n.id),
        paymentId: String(n.payment_id),
        paymentReference: String(n.payment_reference),
        learnerEmail: String(n.learner_email),
        claimedAmountPence: Number(n.claimed_amount_pence) || 0,
        transferDate: n.transfer_date ? String(n.transfer_date) : null,
        senderReferenceUsed: String(n.sender_reference_used || ''),
        learnerNote: String(n.learner_note || ''),
        receiptFilename: String(n.receipt_filename || ''),
        reviewStatus: String(n.review_status),
        reviewedBy: n.reviewed_by ? String(n.reviewed_by) : null,
        reviewedAt: n.reviewed_at ? String(n.reviewed_at) : null,
        reviewNote: String(n.review_note || ''),
        createdAt: String(n.created_at),
      })) as PaymentNotificationRecord[],
    });
  });

  // Create standalone Bank Transfer (BACS) payment record (single lesson or prepaid package)
  app.post('/api/payments/bank-transfer', (req, res) => {
    const settings = loadSettings();
    const isPackage = Boolean(req.body?.isPackage);
    if (isPackage ? !settings.bacsEnabledPackage : !settings.bacsEnabledSingle) {
      res.status(400).json({ error: 'Faster Payments / Bank Transfer is currently disabled for this item.' });
      return;
    }
    const email = helpers.cleanText(req.body?.learnerEmail, 120).toLowerCase();
    const learnerName = helpers.cleanText(req.body?.learnerName, 80);
    const amountDuePence = Math.max(100, Math.round(Number(req.body?.amountDuePence) || 0));
    const bookingId = req.body?.bookingId ? helpers.cleanText(req.body.bookingId, 40) : null;
    const packageMinutes = isPackage ? Math.max(60, Math.round(Number(req.body?.packageMinutes) || 0)) : 0;
    const packageLabel = helpers.cleanText(req.body?.packageLabel || 'Driving Lesson Package', 120);
    const instructorId = helpers.cleanText(req.body?.instructorId || settings.defaultInstructorId, 60);

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Enter a valid learner email address.' });
      return;
    }

    // Duplicate payment guard for the same booking ID
    if (bookingId) {
      const existing = db
        .prepare(
          `SELECT * FROM academy_payments WHERE booking_id = ? AND method = 'bank_transfer_bacs' AND payment_status != 'cancelled'`
        )
        .get(bookingId) as Record<string, unknown> | undefined;
      if (existing) {
        res.status(200).json({ payment: mapPaymentRow(existing), duplicatePrevented: true });
        return;
      }
    }

    const nowIso = new Date().toISOString();
    const paymentId = `pay-${crypto.randomUUID().slice(0, 10)}`;
    const paymentReference = allocateUniqueReference();
    let packagePurchaseId: string | null = null;

    if (isPackage && packageMinutes > 0) {
      packagePurchaseId = `pkg-${crypto.randomUUID().slice(0, 10)}`;
      const purchases = getKv<PackagePurchaseRecord[]>('package_purchases', []);
      const policy = loadActivePolicy();
      purchases.unshift({
        id: packagePurchaseId,
        learnerEmail: email,
        learnerName,
        instructorId,
        packageId: helpers.cleanText(req.body?.packageId || 'block10', 40),
        packageLabel,
        purchasedMinutes: packageMinutes,
        usedMinutes: 0,
        refundedMinutes: 0,
        pricePence: amountDuePence,
        paymentReference,
        status: 'awaiting_payment', // NEVER active until bank funds verified!
        policyVersionId: policy.id,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
      setKv('package_purchases', purchases);
    }

    db.prepare(
      `INSERT INTO academy_payments (
         id, payment_reference, booking_id, package_purchase_id, learner_email, learner_name, instructor_id,
         method, amount_due_pence, amount_received_pence, refunded_pence, currency,
         payment_status, verification_status, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, 'bank_transfer_bacs', ?, 0, 0, 'GBP', 'awaiting_payment', 'unverified', ?, ?)`
    ).run(
      paymentId,
      paymentReference,
      bookingId,
      packagePurchaseId,
      email,
      learnerName,
      instructorId,
      amountDuePence,
      nowIso,
      nowIso
    );

    const row = db.prepare('SELECT * FROM academy_payments WHERE id = ?').get(paymentId) as Record<
      string,
      unknown
    >;
    helpers.appendAudit('payment.bacs_created', 'public', `${paymentReference} · £${(amountDuePence / 100).toFixed(2)}`);
    res.status(201).json({ payment: mapPaymentRow(row), packagePurchaseId });
  });

  // Learner submits "I have sent my transfer" notification — NEVER auto-marks payment as paid!
  app.post('/api/payments/:paymentId/notify', (req, res) => {
    const paymentId = req.params.paymentId;
    const row = db.prepare('SELECT * FROM academy_payments WHERE id = ?').get(paymentId) as
      | Record<string, unknown>
      | undefined;
    if (!row) {
      res.status(404).json({ error: 'Payment record not found.' });
      return;
    }
    const payment = mapPaymentRow(row);
    if (payment.paymentStatus === 'verified_paid' || payment.paymentStatus === 'refunded') {
      res.status(409).json({ error: 'This payment has already been finalised.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const notifId = `ntf-${crypto.randomUUID().slice(0, 10)}`;
    const claimedAmountPence = Math.max(
      0,
      Math.round(Number(req.body?.claimedAmountPence) || payment.amountDuePence)
    );
    const transferDate = helpers.cleanText(req.body?.transferDate || nowIso.slice(0, 10), 16);
    const senderRef = helpers.cleanText(req.body?.senderReferenceUsed || payment.paymentReference, 64);
    const learnerNote = helpers.cleanText(req.body?.learnerNote, 400);
    const receiptFilename = helpers.cleanText(req.body?.receiptFilename, 120);

    db.prepare(
      `INSERT INTO academy_payment_notifications (
         id, payment_id, payment_reference, learner_email, claimed_amount_pence,
         transfer_date, sender_reference_used, learner_note, receipt_filename,
         review_status, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`
    ).run(
      notifId,
      payment.id,
      payment.paymentReference,
      payment.learnerEmail,
      claimedAmountPence,
      transferDate,
      senderRef,
      learnerNote,
      receiptFilename,
      nowIso
    );

    // Explicitly move to awaiting_verification (NEVER verified_paid!)
    db.prepare(
      `UPDATE academy_payments
       SET payment_status = 'payment_notification_received',
           verification_status = 'pending_review',
           updated_at = ?
       WHERE id = ?`
    ).run(nowIso, payment.id);

    const updated = db.prepare('SELECT * FROM academy_payments WHERE id = ?').get(payment.id) as Record<
      string,
      unknown
    >;
    pushDashboardAlert({
      category: 'booking',
      title: `Transfer Notification — ${payment.paymentReference}`,
      body: `${payment.learnerName || payment.learnerEmail} notified a transfer of £${(claimedAmountPence / 100).toFixed(2)}. Status remains Awaiting Verification until confirmed in your business bank account.`,
      recipient: payment.learnerEmail,
    });
    helpers.appendAudit('payment.notification_received', 'learner', `${payment.paymentReference} · awaiting owner verification`);
    res.status(201).json({
      ok: true,
      payment: mapPaymentRow(updated),
      message:
        'Thank you — your transfer notification has been received. Your payment remains Awaiting Verification until funds arrive and are confirmed in our business bank account.',
    });
  });

  // Owner verifies received funds against actual business bank account (full OR partial payment)
  app.post('/api/admin/payments/:paymentId/verify', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const paymentId = req.params.paymentId;
    const row = db.prepare('SELECT * FROM academy_payments WHERE id = ?').get(paymentId) as
      | Record<string, unknown>
      | undefined;
    if (!row) {
      res.status(404).json({ error: 'Payment record not found.' });
      return;
    }
    const payment = mapPaymentRow(row);
    const receivedNowPence = Math.max(0, Math.round(Number(req.body?.amountReceivedPence) || 0));
    if (receivedNowPence <= 0) {
      res.status(400).json({ error: 'Enter the actual amount received in pence (must be greater than £0).' });
      return;
    }
    const nowIso = new Date().toISOString();
    const receivedDate = helpers.cleanText(req.body?.receivedDate || nowIso.slice(0, 10), 16);
    const privateNote = helpers.cleanText(req.body?.privateNote || payment.privateNote, 500);
    const totalReceived = payment.amountReceivedPence + receivedNowPence;
    const isFullyPaid = totalReceived >= payment.amountDuePence;
    const nextStatus = isFullyPaid ? 'verified_paid' : 'partially_paid';

    // Check if reservation deadline already expired (late payment review flag!)
    const lateFlag =
      Boolean(payment.reservationDeadline) &&
      Date.parse(receivedDate + 'T23:59:59Z') > Date.parse(payment.reservationDeadline!);

    db.prepare(
      `UPDATE academy_payments
       SET amount_received_pence = ?,
           payment_status = ?,
           verification_status = 'verified',
           received_date = ?,
           late_payment_flag = ?,
           private_note = ?,
           verified_by = 'owner',
           verified_at = ?,
           updated_at = ?
       WHERE id = ?`
    ).run(totalReceived, nextStatus, receivedDate, lateFlag ? 1 : 0, privateNote, nowIso, nowIso, payment.id);

    db.prepare(
      `UPDATE academy_payment_notifications
       SET review_status = 'verified', reviewed_by = 'owner', reviewed_at = ?, review_note = ?
       WHERE payment_id = ? AND review_status = 'pending'`
    ).run(nowIso, privateNote, payment.id);

    // If fully paid AND NOT late -> confirm booking request & credit prepaid wallet (idempotent!)
    if (isFullyPaid && !lateFlag && payment.bookingRequestId) {
      const requests = getKv<AcademyBookingRequest[]>('booking_requests', []);
      const idx = requests.findIndex((r) => r.id === payment.bookingRequestId);
      if (idx !== -1 && requests[idx].requestStatus !== 'confirmed') {
        requests[idx].requestStatus = 'confirmed';
        requests[idx].updatedAt = nowIso;
        setKv('booking_requests', requests);
      }
    }

    let walletCredited = false;
    if (isFullyPaid && payment.packagePurchaseId) {
      const purchases = getKv<PackagePurchaseRecord[]>('package_purchases', []);
      const pIdx = purchases.findIndex((p) => p.id === payment.packagePurchaseId);
      if (pIdx !== -1 && purchases[pIdx].status === 'awaiting_payment') {
        const exp = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();
        purchases[pIdx].status = 'active';
        purchases[pIdx].purchasedAt = nowIso;
        purchases[pIdx].expiresAt = exp;
        purchases[pIdx].updatedAt = nowIso;
        setKv('package_purchases', purchases);
        const creditRes = appendCreditLedger({
          idempotencyKey: `pkg_credit:${payment.packagePurchaseId}`,
          packagePurchaseId: payment.packagePurchaseId,
          learnerEmail: payment.learnerEmail,
          entryType: 'purchase_credit',
          deltaMinutes: purchases[pIdx].purchasedMinutes,
          reason: `Verified ${payment.method} payment (${payment.paymentReference}) for ${purchases[pIdx].packageLabel}`,
          actor: 'owner',
        });
        walletCredited = creditRes.inserted;
      }
    }

    const updated = db.prepare('SELECT * FROM academy_payments WHERE id = ?').get(payment.id) as Record<
      string,
      unknown
    >;
    helpers.appendAudit(
      `payment.${nextStatus}`,
      'owner',
      `${payment.paymentReference} · received £${(totalReceived / 100).toFixed(2)} / £${(payment.amountDuePence / 100).toFixed(2)}${lateFlag ? ' · LATE_FLAG' : ''}`
    );
    res.json({
      ok: true,
      payment: mapPaymentRow(updated),
      latePaymentFlagged: lateFlag,
      walletCredited,
    });
  });

  app.post('/api/admin/payments/:paymentId/reject', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const paymentId = req.params.paymentId;
    const note = helpers.cleanText(req.body?.note || 'No matching funds found in business bank account.', 400);
    const nowIso = new Date().toISOString();
    const row = db.prepare('SELECT * FROM academy_payments WHERE id = ?').get(paymentId) as
      | Record<string, unknown>
      | undefined;
    if (!row) {
      res.status(404).json({ error: 'Payment record not found.' });
      return;
    }
    db.prepare(
      `UPDATE academy_payments
       SET payment_status = 'awaiting_payment', verification_status = 'rejected',
           private_note = ?, updated_at = ?
       WHERE id = ?`
    ).run(note, nowIso, paymentId);
    db.prepare(
      `UPDATE academy_payment_notifications
       SET review_status = 'rejected', reviewed_by = 'owner', reviewed_at = ?, review_note = ?
       WHERE payment_id = ? AND review_status = 'pending'`
    ).run(nowIso, note, paymentId);
    helpers.appendAudit('payment.notification_rejected', 'owner', `${String(row.payment_reference)} · ${note}`);
    const updated = db.prepare('SELECT * FROM academy_payments WHERE id = ?').get(paymentId) as Record<
      string,
      unknown
    >;
    res.json({ ok: true, payment: mapPaymentRow(updated) });
  });

  // Record Manual Cash Payment (Owner/Admin Only)
  app.post('/api/admin/payments/cash', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const email = helpers.cleanText(req.body?.learnerEmail, 120).toLowerCase();
    const learnerName = helpers.cleanText(req.body?.learnerName, 80);
    const amountPence = Math.max(100, Math.round(Number(req.body?.amountPence) || 0));
    const receivedDate = helpers.cleanText(
      req.body?.receivedDate || new Date().toISOString().slice(0, 10),
      16
    );
    const bookingId = req.body?.bookingId ? helpers.cleanText(req.body.bookingId, 40) : null;
    const note = helpers.cleanText(req.body?.privateNote || 'Cash received in person', 400);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || learnerName.length < 2) {
      res.status(400).json({ error: 'Enter a valid learner name and email.' });
      return;
    }
    const nowIso = new Date().toISOString();
    const id = `pay-${crypto.randomUUID().slice(0, 10)}`;
    const ref = allocateUniqueReference();
    db.prepare(
      `INSERT INTO academy_payments (
         id, payment_reference, booking_id, learner_email, learner_name, instructor_id,
         method, amount_due_pence, amount_received_pence, refunded_pence, currency,
         payment_status, verification_status, received_date, private_note, verified_by, verified_at, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, 'inst-1', 'cash', ?, ?, 0, 'GBP', 'verified_paid', 'verified', ?, ?, 'owner', ?, ?, ?)`
    ).run(id, ref, bookingId, email, learnerName, amountPence, amountPence, receivedDate, note, nowIso, nowIso, nowIso);
    helpers.appendAudit('payment.cash_recorded', 'owner', `${ref} · £${(amountPence / 100).toFixed(2)} · ${email}`);
    const row = db.prepare('SELECT * FROM academy_payments WHERE id = ?').get(id) as Record<string, unknown>;
    res.status(201).json({ ok: true, payment: mapPaymentRow(row) });
  });

  // --- Stripe-Ready Settings & Connection Test (Disabled by default until user registers) ---
  app.post('/api/admin/stripe/test-connection', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const hasSecret = Boolean(process.env.STRIPE_SECRET_KEY?.trim());
    const hasWebhook = Boolean(process.env.STRIPE_WEBHOOK_SECRET?.trim());
    if (!hasSecret || !hasWebhook) {
      res.json({
        connected: false,
        secretKeyConfigured: hasSecret,
        webhookSecretConfigured: hasWebhook,
        message:
          'Stripe is ready and safely disabled. Once you register for Stripe, add STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET on the server to activate online card checkout.',
      });
      return;
    }
    res.json({
      connected: true,
      secretKeyConfigured: true,
      webhookSecretConfigured: true,
      message: 'Stripe environment keys detected. Ready for test/live Checkout verification.',
    });
  });

  // --- Learner Approval Management ---
  app.get('/api/admin/learners', (req, res) => {
    if (!requireAdmin(req, res)) return;
    res.json({ learners: getKv<LearnerApprovalProfile[]>('learner_profiles', []) });
  });

  app.patch('/api/admin/learners/:id/approval', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const learners = getKv<LearnerApprovalProfile[]>('learner_profiles', []);
    const idx = learners.findIndex((l) => l.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Learner profile not found.' });
      return;
    }
    const status = helpers.cleanText(req.body?.approvalStatus, 32) as LearnerApprovalProfile['approvalStatus'];
    const valid = [
      'new_registration',
      'awaiting_approval',
      'approved',
      'established',
      'restricted',
      'suspended',
    ];
    if (!valid.includes(status)) {
      res.status(400).json({ error: 'Invalid approval status.' });
      return;
    }
    const nowIso = new Date().toISOString();
    const autoApproved =
      Boolean(req.body?.autoBookingApproved) && (status === 'approved' || status === 'established');
    learners[idx] = {
      ...learners[idx],
      approvalStatus: status,
      autoBookingApproved: autoApproved,
      approvedBy: status === 'approved' || status === 'established' ? 'owner' : learners[idx].approvedBy,
      approvedAt: status === 'approved' || status === 'established' ? nowIso : learners[idx].approvedAt,
      privateNotes:
        req.body?.privateNotes !== undefined
          ? helpers.cleanText(req.body.privateNotes, 400)
          : learners[idx].privateNotes,
      updatedAt: nowIso,
    };
    setKv('learner_profiles', learners);
    helpers.appendAudit(
      'learner.approval_updated',
      'owner',
      `${learners[idx].email} -> ${status} (auto=${autoApproved})`
    );
    res.json({ ok: true, learner: learners[idx] });
  });

  // --- Prepaid Lesson Wallet & Idempotent Credit Ledger ---
  app.get('/api/academy/wallet', (req, res) => {
    const email = helpers.cleanText(req.query.email, 120).toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Valid learner email required.' });
      return;
    }
    const purchases = getKv<PackagePurchaseRecord[]>('package_purchases', []).filter(
      (p) => p.learnerEmail === email
    );
    const ledger = db
      .prepare('SELECT * FROM academy_credit_ledger WHERE learner_email = ? ORDER BY created_at DESC LIMIT 100')
      .all(email) as Array<Record<string, unknown>>;
    res.json({
      balanceMinutes: getLearnerWalletBalanceMinutes(email),
      purchases,
      ledger: ledger.map((l) => ({
        id: String(l.id),
        idempotencyKey: String(l.idempotency_key),
        packagePurchaseId: l.package_purchase_id ? String(l.package_purchase_id) : null,
        learnerEmail: String(l.learner_email),
        bookingId: l.booking_id ? String(l.booking_id) : null,
        entryType: String(l.entry_type),
        deltaMinutes: Number(l.delta_minutes),
        balanceAfterMinutes: Number(l.balance_after_minutes),
        reason: String(l.reason || ''),
        actor: String(l.actor || 'system'),
        createdAt: String(l.created_at),
      })),
    });
  });

  app.post('/api/admin/wallet/adjust', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const email = helpers.cleanText(req.body?.learnerEmail, 120).toLowerCase();
    const deltaMinutes = Math.round(Number(req.body?.deltaMinutes) || 0);
    const reason = helpers.cleanText(req.body?.reason, 300);
    const entryType = (
      helpers.cleanText(req.body?.entryType || 'owner_adjustment', 40)
    ) as CreditLedgerEntry['entryType'];
    if (!email || deltaMinutes === 0 || reason.length < 3) {
      res.status(400).json({ error: 'Provide learner email, non-zero minutes adjustment, and reason.' });
      return;
    }
    const key = req.body?.idempotencyKey
      ? helpers.cleanText(req.body.idempotencyKey, 120)
      : `adj:${email}:${crypto.randomUUID()}`;
    const result = appendCreditLedger({
      idempotencyKey: key,
      learnerEmail: email,
      bookingId: req.body?.bookingId ? helpers.cleanText(req.body.bookingId, 40) : null,
      entryType,
      deltaMinutes,
      reason,
      actor: 'owner',
    });
    recordOverride({
      category: 'payment',
      action: 'wallet_credit_adjustment',
      targetRef: email,
      previousValue: { balanceMinutes: result.balanceAfterMinutes - deltaMinutes },
      newValue: { balanceMinutes: result.balanceAfterMinutes, deltaMinutes },
      reason,
      adminActor: 'owner',
    });
    helpers.appendAudit('wallet.adjusted', 'owner', `${email} · ${deltaMinutes > 0 ? '+' : ''}${deltaMinutes}m`);
    res.json({ ok: true, ...result });
  });

  // --- Owner Override Center (Mandatory Reason + Permanent Before/After Audit Trail) ---
  app.get('/api/admin/overrides', (req, res) => {
    if (!requireAdmin(req, res)) return;
    res.json({ overrides: getKv<OwnerOverrideRecord[]>('owner_overrides', []) });
  });

  app.post('/api/admin/overrides', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const category = helpers.cleanText(req.body?.category, 24) as OwnerOverrideRecord['category'];
    const action = helpers.cleanText(req.body?.action, 80);
    const targetRef = helpers.cleanText(req.body?.targetRef, 80);
    const reason = helpers.cleanText(req.body?.reason, 400);
    if (!['booking', 'diary', 'payment', 'cancellation'].includes(category)) {
      res.status(400).json({ error: 'Invalid override category.' });
      return;
    }
    if (!action || !targetRef || reason.length < 5) {
      res.status(400).json({
        error: 'Action, target reference, and a clear written reason (min 5 characters) are required for owner overrides.',
      });
      return;
    }
    const executeAction = helpers.cleanText(req.body?.executeAction || '', 40);
    let previousValue: Record<string, unknown> | null =
      req.body?.previousValue && typeof req.body.previousValue === 'object'
        ? (req.body.previousValue as Record<string, unknown>)
        : null;
    let newValue: Record<string, unknown> | null =
      req.body?.newValue && typeof req.body.newValue === 'object'
        ? (req.body.newValue as Record<string, unknown>)
        : null;
    const nowIso = new Date().toISOString();
    let executed = false;

    if (executeAction === 'waive_payment') {
      const payRow = db
        .prepare('SELECT * FROM academy_payments WHERE id = ? OR payment_reference = ?')
        .get(targetRef, targetRef) as Record<string, unknown> | undefined;
      if (payRow) {
        previousValue = {
          paymentStatus: payRow.payment_status,
          amountReceivedPence: payRow.amount_received_pence,
        };
        db.prepare(
          `UPDATE academy_payments
           SET payment_status = 'verified_paid', verification_status = 'verified',
               amount_received_pence = amount_due_pence, received_date = ?, private_note = ?,
               verified_by = 'owner_override', verified_at = ?, updated_at = ?
           WHERE id = ?`
        ).run(nowIso.slice(0, 10), `OVERRIDE: ${reason}`, nowIso, nowIso, String(payRow.id));
        newValue = {
          paymentStatus: 'verified_paid',
          amountReceivedPence: payRow.amount_due_pence,
          waived: true,
        };
        executed = true;
      }
    } else if (
      executeAction === 'extend_hold_24h' ||
      executeAction === 'force_confirm_request' ||
      executeAction === 'force_cancel_request'
    ) {
      const requests = getKv<AcademyBookingRequest[]>('booking_requests', []);
      const idx = requests.findIndex((r) => r.id === targetRef);
      if (idx !== -1) {
        previousValue = {
          requestStatus: requests[idx].requestStatus,
          holdExpiresAt: requests[idx].holdExpiresAt || null,
        };
        if (executeAction === 'extend_hold_24h') {
          requests[idx] = {
            ...requests[idx],
            requestStatus: 'approved_awaiting_payment',
            holdExpiresAt: new Date(Date.now() + 24 * 3600_000).toISOString(),
            updatedAt: nowIso,
          };
        } else if (executeAction === 'force_confirm_request') {
          requests[idx] = {
            ...requests[idx],
            requestStatus: 'confirmed',
            updatedAt: nowIso,
          };
        } else {
          requests[idx] = {
            ...requests[idx],
            requestStatus: 'cancelled',
            updatedAt: nowIso,
          };
        }
        setKv('booking_requests', requests);
        newValue = {
          requestStatus: requests[idx].requestStatus,
          holdExpiresAt: requests[idx].holdExpiresAt || null,
        };
        executed = true;
      }
    }

    const entry = recordOverride({
      category,
      action,
      targetRef,
      previousValue,
      newValue,
      reason,
      adminActor: 'owner',
    });
    helpers.appendAudit(`override.${category}.${action}`, 'owner', `${targetRef} · ${reason}`);
    res.status(201).json({ ok: true, override: entry, executed });
  });

  // --- UK Consumer Law: Statutory 14-Day Cancellation, Itemised Refunds & Policy Versions ---
  app.post('/api/academy/statutory-cancel', (req, res) => {
    const email = helpers.cleanText(req.body?.learnerEmail, 120).toLowerCase();
    const bookingId = req.body?.bookingId ? helpers.cleanText(req.body.bookingId, 40) : null;
    const packagePurchaseId = req.body?.packagePurchaseId
      ? helpers.cleanText(req.body.packagePurchaseId, 40)
      : null;
    const statement = helpers.cleanText(req.body?.statement, 600);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || statement.length < 5) {
      res.status(400).json({ error: 'Provide your email and a clear cancellation statement.' });
      return;
    }
    const policy = loadActivePolicy();
    const nowIso = new Date().toISOString();
    const consents = getKv<LegalConsentRecord[]>('legal_consents', []);
    consents.unshift({
      id: `con-${crypto.randomUUID().slice(0, 10)}`,
      learnerEmail: email,
      bookingId,
      packagePurchaseId,
      policyVersionId: policy.id,
      consentType: 'statutory_14day_cancellation',
      granted: true,
      statementText: statement,
      createdAt: nowIso,
    });
    setKv('legal_consents', consents.slice(0, 1000));

    const calc = calculateItemisedRefund({
      totalPaidPence: Math.max(0, Math.round(Number(req.body?.totalPaidPence) || 0)),
      purchasedMinutes: Math.max(0, Math.round(Number(req.body?.purchasedMinutes) || 0)),
      usedMinutes: Math.max(0, Math.round(Number(req.body?.usedMinutes) || 0)),
    });
    const refunds = getKv<AcademyRefundRecord[]>('academy_refunds', []);
    const refund: AcademyRefundRecord = {
      id: `REF-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      bookingId,
      packagePurchaseId,
      learnerEmail: email,
      refundType: 'statutory_14_day',
      amountPence: calc.refundablePence,
      calculationSummary: calc.summary,
      originalMethod: 'bank_transfer_bacs',
      status: 'pending',
      reason: `Statutory 14-day cancellation request: ${statement}`,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    setKv('academy_refunds', [refund, ...refunds]);
    helpers.appendAudit('legal.statutory_14day_cancel', 'learner', `${refund.id} · ${email}`);
    res.status(201).json({
      ok: true,
      refund,
      noticeCheck:
        req.body?.lessonDate && req.body?.lessonTime
          ? checkCancellationNotice({
              lessonDate: String(req.body.lessonDate),
              lessonTime: String(req.body.lessonTime),
            })
          : null,
      acknowledgement:
        'Your statutory 14-day cancellation notice has been recorded with timestamp and reference ' +
        refund.id +
        '. Please note settlement times depend on the original payment provider.',
    });
  });

  app.get('/api/admin/refunds', (req, res) => {
    if (!requireAdmin(req, res)) return;
    res.json({
      refunds: getKv<AcademyRefundRecord[]>('academy_refunds', []),
      policies: getKv<PolicyVersionRecord[]>('policy_versions', [loadActivePolicy()]),
    });
  });

  app.post('/api/admin/refunds', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const calc = calculateItemisedRefund({
      totalPaidPence: Math.max(0, Math.round(Number(req.body?.totalPaidPence) || 0)),
      purchasedMinutes: Math.max(0, Math.round(Number(req.body?.purchasedMinutes) || 0)),
      usedMinutes: Math.max(0, Math.round(Number(req.body?.usedMinutes) || 0)),
      alreadyRefundedPence: Math.max(0, Math.round(Number(req.body?.alreadyRefundedPence) || 0)),
    });
    const customAmount =
      typeof req.body?.amountPence === 'number' && req.body.amountPence >= 0
        ? Math.round(req.body.amountPence)
        : calc.refundablePence;
    const nowIso = new Date().toISOString();
    const record: AcademyRefundRecord = {
      id: `REF-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      paymentId: req.body?.paymentId ? helpers.cleanText(req.body.paymentId, 40) : null,
      bookingId: req.body?.bookingId ? helpers.cleanText(req.body.bookingId, 40) : null,
      packagePurchaseId: req.body?.packagePurchaseId
        ? helpers.cleanText(req.body.packagePurchaseId, 40)
        : null,
      learnerEmail: helpers.cleanText(req.body?.learnerEmail, 120).toLowerCase(),
      refundType: (helpers.cleanText(req.body?.refundType || 'partial', 32)) as AcademyRefundRecord['refundType'],
      amountPence: customAmount,
      calculationSummary: calc.summary,
      originalMethod: (helpers.cleanText(
        req.body?.originalMethod || 'bank_transfer_bacs',
        32
      )) as AcademyRefundRecord['originalMethod'],
      status: 'processing',
      reason: helpers.cleanText(req.body?.reason || 'Owner-authorised refund', 400),
      processedBy: 'owner',
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    const list = getKv<AcademyRefundRecord[]>('academy_refunds', []);
    setKv('academy_refunds', [record, ...list]);
    if (record.paymentId) {
      db.prepare(
        `UPDATE academy_payments
         SET refunded_pence = refunded_pence + ?,
             payment_status = CASE WHEN (refunded_pence + ?) >= amount_received_pence AND amount_received_pence > 0 THEN 'refunded' ELSE payment_status END,
             updated_at = ?
         WHERE id = ?`
      ).run(customAmount, customAmount, nowIso, record.paymentId);
    }
    helpers.appendAudit('refund.created', 'owner', `${record.id} · £${(customAmount / 100).toFixed(2)}`);
    res.status(201).json({ ok: true, refund: record });
  });

  // --- Complaints & Customer Support ---
  app.post('/api/academy/complaints', (req, res) => {
    const email = helpers.cleanText(req.body?.learnerEmail, 120).toLowerCase();
    const learnerName = helpers.cleanText(req.body?.learnerName, 80);
    const subject = helpers.cleanText(req.body?.subject, 120);
    const details = helpers.cleanText(req.body?.details, 1500);
    if (!email || subject.length < 3 || details.length < 10) {
      res.status(400).json({ error: 'Enter your email, subject, and complaint details.' });
      return;
    }
    const nowIso = new Date().toISOString();
    const record: ComplaintRecord = {
      id: `CMP-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      learnerEmail: email,
      learnerName,
      bookingId: req.body?.bookingId ? helpers.cleanText(req.body.bookingId, 40) : null,
      subject,
      details,
      status: 'acknowledged',
      responseText: '',
      acknowledgedAt: nowIso,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    const list = getKv<ComplaintRecord[]>('complaints', []);
    setKv('complaints', [record, ...list]);
    helpers.appendAudit('complaint.submitted', 'learner', `${record.id} · ${subject}`);
    res.status(201).json({
      ok: true,
      complaint: record,
      message: `Thank you — your complaint has been logged and acknowledged (reference ${record.id}).`,
    });
  });

  app.get('/api/admin/complaints', (req, res) => {
    if (!requireAdmin(req, res)) return;
    res.json({ complaints: getKv<ComplaintRecord[]>('complaints', []) });
  });

  app.patch('/api/admin/complaints/:id', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const list = getKv<ComplaintRecord[]>('complaints', []);
    const idx = list.findIndex((c) => c.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Complaint not found.' });
      return;
    }
    const status = helpers.cleanText(req.body?.status || list[idx].status, 24) as ComplaintRecord['status'];
    const nowIso = new Date().toISOString();
    list[idx] = {
      ...list[idx],
      status,
      responseText:
        req.body?.responseText !== undefined
          ? helpers.cleanText(req.body.responseText, 1500)
          : list[idx].responseText,
      handledBy: 'owner',
      resolvedAt: status === 'resolved' || status === 'closed' ? nowIso : list[idx].resolvedAt,
      updatedAt: nowIso,
    };
    setKv('complaints', list);
    res.json({ ok: true, complaint: list[idx] });
  });

  // --- Phase 3 Waiting List ---
  app.get('/api/academy/waiting-list', (req, res) => {
    if (!requireAdmin(req, res)) return;
    res.json({ waitingList: getKv<WaitingListRecord[]>('waiting_list', []) });
  });

  app.post('/api/academy/waiting-list', (req, res) => {
    const email = helpers.cleanText(req.body?.learnerEmail, 120).toLowerCase();
    const learnerName = helpers.cleanText(req.body?.learnerName, 80);
    const postcode = helpers.cleanText(req.body?.postcode, 12).toUpperCase();
    if (!email || !learnerName || !/^CV[1-6]/i.test(postcode)) {
      res.status(400).json({ error: 'Enter your name, email, and a Coventry postcode (CV1–CV6).' });
      return;
    }
    const list = getKv<WaitingListRecord[]>('waiting_list', []);
    const record: WaitingListRecord = {
      id: `WL-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      learnerEmail: email,
      learnerName,
      postcode,
      preferredInstructorId: req.body?.preferredInstructorId
        ? helpers.cleanText(req.body.preferredInstructorId, 60)
        : null,
      transmission: helpers.cleanText(req.body?.transmission || 'Manual', 24),
      preferredDays: helpers.cleanText(req.body?.preferredDays || 'Any', 60),
      preferredTimeRange: helpers.cleanText(req.body?.preferredTimeRange || 'Any', 60),
      status: 'waiting',
      createdAt: new Date().toISOString(),
    };
    setKv('waiting_list', [record, ...list]);
    res.status(201).json({ ok: true, entry: record });
  });

  app.patch('/api/admin/waiting-list/:id', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const list = getKv<WaitingListRecord[]>('waiting_list', []);
    const idx = list.findIndex((w) => w.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Waiting list entry not found.' });
      return;
    }
    const status = helpers.cleanText(req.body?.status, 24) as WaitingListRecord['status'];
    if (!['waiting', 'notified', 'booked', 'removed'].includes(status)) {
      res.status(400).json({ error: 'Invalid waiting list status.' });
      return;
    }
    list[idx] = { ...list[idx], status };
    setKv('waiting_list', list);
    helpers.appendAudit('waiting_list.updated', 'owner', `${req.params.id} -> ${status}`);
    res.json({ ok: true, entry: list[idx] });
  });

  // --- Manual & Automated Hold Expiry Sweep ---
  app.post('/api/admin/academy/expire-holds', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const result = expireStaleAcademyHolds();
    helpers.appendAudit(
      'academy.holds_expired',
      'owner',
      `requests=${result.expiredRequests} reservations=${result.releasedReservations}`
    );
    res.json({ ok: true, ...result });
  });

  // --- Editable Notification Templates ---
  app.get('/api/admin/notification-templates', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const stored = getKv<NotificationTemplateEntry[]>('notification_templates', []);
    res.json({ templates: stored.length > 0 ? stored : DEFAULT_NOTIFICATION_TEMPLATES });
  });

  app.put('/api/admin/notification-templates/:id', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const stored = getKv<NotificationTemplateEntry[]>('notification_templates', []);
    const list = stored.length > 0 ? [...stored] : [...DEFAULT_NOTIFICATION_TEMPLATES];
    const idx = list.findIndex((t) => t.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Notification template not found.' });
      return;
    }
    list[idx] = {
      ...list[idx],
      subject: helpers.cleanText(req.body?.subject ?? list[idx].subject, 160),
      body: helpers.cleanText(req.body?.body ?? list[idx].body, 2000),
      enabled: req.body?.enabled !== undefined ? Boolean(req.body.enabled) : list[idx].enabled,
      updatedAt: new Date().toISOString(),
    };
    setKv('notification_templates', list);
    helpers.appendAudit('notification_template.updated', 'owner', list[idx].key);
    res.json({ ok: true, template: list[idx] });
  });

  // --- Immutable Policy Version Manager ---
  app.get('/api/admin/policies', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const list = getKv<PolicyVersionRecord[]>('policy_versions', []);
    res.json({ policies: list.length > 0 ? list : [loadActivePolicy()] });
  });

  app.post('/api/admin/policies', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const versionCode = helpers.cleanText(req.body?.versionCode, 20);
    const title = helpers.cleanText(req.body?.title, 160);
    const summaryText = helpers.cleanText(req.body?.summaryText, 800);
    const fullTermsText = helpers.cleanText(req.body?.fullTermsText || summaryText, 4000);
    if (!versionCode || !title || !summaryText) {
      res.status(400).json({ error: 'Version code, title, and summary are required.' });
      return;
    }
    const existing = getKv<PolicyVersionRecord[]>('policy_versions', []);
    const base = existing.length > 0 ? existing : [loadActivePolicy()];
    const deactivated = base.map((p) => ({ ...p, active: false }));
    const next: PolicyVersionRecord = {
      id: `pol-${versionCode.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString(36)}`,
      versionCode,
      title,
      cancellationNoticeHours: Math.max(0, Math.min(168, Number(req.body?.cancellationNoticeHours) || 24)),
      statutoryCoolingOffDays: 14,
      summaryText,
      fullTermsText,
      active: true,
      createdBy: 'owner',
      createdAt: new Date().toISOString(),
    };
    setKv('policy_versions', [next, ...deactivated]);
    helpers.appendAudit('policy.version_published', 'owner', `${versionCode} · ${title}`);
    res.status(201).json({ ok: true, policy: next, policies: [next, ...deactivated] });
  });
}
