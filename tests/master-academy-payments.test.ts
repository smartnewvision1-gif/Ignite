import { describe, expect, it } from 'vitest';
import {
  ALL_PAYMENT_STATUSES,
  calculateItemisedRefund,
  calculateRequiredLessonGap,
  checkCancellationNotice,
  computeHoldExpiryIso,
  DEFAULT_ACADEMY_SETTINGS,
  DEFAULT_BANK_ACCOUNT_CONFIG,
  describeOperationalMode,
  formatUkSortCode,
  generateUniquePaymentReference,
  isLearnerEligibleForAutoBooking,
  maskBankConfig,
  matchBankTransactionToPaymentReference,
} from '../server/academyEngine';

describe('Master Academy Engine & Multi-Method Payments', () => {
  it('defaults to Phase 1 Option A, BACS ON, Cash ON, Stripe OFF, and bank details hidden until approval', () => {
    expect(DEFAULT_ACADEMY_SETTINGS.operationalPhase).toBe('phase_1');
    expect(DEFAULT_ACADEMY_SETTINGS.phase1BookingMode).toBe('option_a_request');
    expect(DEFAULT_ACADEMY_SETTINGS.bacsEnabledSingle).toBe(true);
    expect(DEFAULT_ACADEMY_SETTINGS.bacsEnabledPackage).toBe(true);
    expect(DEFAULT_ACADEMY_SETTINGS.cashEnabledSingle).toBe(true);
    expect(DEFAULT_ACADEMY_SETTINGS.stripeEnabledSingle).toBe(false);
    expect(DEFAULT_ACADEMY_SETTINGS.stripeEnabledPackage).toBe(false);
    expect(DEFAULT_ACADEMY_SETTINGS.bankDetailsVisibility).toBe('after_approval');
    expect(DEFAULT_BANK_ACCOUNT_CONFIG.sortCode).toBe('');
    expect(DEFAULT_BANK_ACCOUNT_CONFIG.accountNumber).toBe('');
  });

  it('supports all 8 required bank transfer / payment statuses', () => {
    expect(ALL_PAYMENT_STATUSES).toEqual([
      'awaiting_payment',
      'payment_notification_received',
      'awaiting_verification',
      'partially_paid',
      'verified_paid',
      'payment_failed',
      'refunded',
      'cancelled',
    ]);
  });

  it('generates collision-resistant unique IDA-DDMM-XXXX payment references', () => {
    const refs = new Set<string>();
    const fixedDate = new Date('2026-12-28T10:00:00Z');
    for (let i = 0; i < 100; i += 1) {
      const ref = generateUniquePaymentReference(fixedDate);
      expect(ref).toMatch(/^IDA-2812-[A-HJ-NP-Z2-9]{4}$/);
      refs.add(ref);
    }
    expect(refs.size).toBe(100);
  });

  it('enforces exact travel buffer formula max(25, journey + 10)', () => {
    expect(calculateRequiredLessonGap(5)).toBe(25);
    expect(calculateRequiredLessonGap(10)).toBe(25);
    expect(calculateRequiredLessonGap(15)).toBe(25);
    expect(calculateRequiredLessonGap(20)).toBe(30);
    expect(calculateRequiredLessonGap(30)).toBe(40);
    expect(calculateRequiredLessonGap(45)).toBe(55);
  });

  it('computes single 24h manual approval holds and 30m auto-checkout holds', () => {
    const base = new Date('2026-12-28T12:00:00.000Z');
    const manual = computeHoldExpiryIso({
      mode: 'manual_approval',
      settings: { manualHoldHours: 24, autoHoldMinutes: 30 },
      now: base,
    });
    const auto = computeHoldExpiryIso({
      mode: 'auto_checkout',
      settings: { manualHoldHours: 24, autoHoldMinutes: 30 },
      now: base,
    });
    expect(manual).toBe('2026-12-29T12:00:00.000Z');
    expect(auto).toBe('2026-12-28T12:30:00.000Z');
  });

  it('restricts auto-booking strictly to owner-approved / established learners when enabled', () => {
    const autoSettings = {
      operationalPhase: 'phase_1' as const,
      phase1BookingMode: 'option_c_auto_live' as const,
      newLearnerApprovalRequired: true,
    };
    expect(
      isLearnerEligibleForAutoBooking({
        settings: autoSettings,
        approvalStatus: 'awaiting_approval',
        autoBookingApproved: false,
      }).allowed
    ).toBe(false);
    expect(
      isLearnerEligibleForAutoBooking({
        settings: autoSettings,
        approvalStatus: 'approved',
        autoBookingApproved: true,
      }).allowed
    ).toBe(true);
    expect(
      isLearnerEligibleForAutoBooking({
        settings: autoSettings,
        approvalStatus: 'established',
        autoBookingApproved: true,
      }).allowed
    ).toBe(true);
    expect(
      isLearnerEligibleForAutoBooking({
        settings: autoSettings,
        approvalStatus: 'suspended',
        autoBookingApproved: true,
      }).allowed
    ).toBe(false);
    expect(
      isLearnerEligibleForAutoBooking({
        settings: { ...autoSettings, phase1BookingMode: 'option_a_request' },
        approvalStatus: 'approved',
        autoBookingApproved: true,
      }).allowed
    ).toBe(false);
  });

  it('calculates exact itemised unused prepaid credit refunds in integer pence/minutes', () => {
    const calc = calculateItemisedRefund({
      totalPaidPence: 33000, // 10h @ £330
      purchasedMinutes: 600,
      usedMinutes: 120, // 2h used -> £66 pro-rata
    });
    expect(calc.unusedMinutes).toBe(480);
    expect(calc.usedValuePence).toBe(6600);
    expect(calc.refundablePence).toBe(26400);
    expect(calc.summary).toContain('£264.00');
    expect(calc.summary).toContain('no arbitrary admin fee');
  });

  it('checks the 24-hour operational cancellation notice rule accurately', () => {
    const now = new Date('2026-12-28T10:00:00Z');
    const early = checkCancellationNotice({
      lessonDate: '2026-12-30',
      lessonTime: '12:00',
      now,
    });
    const late = checkCancellationNotice({
      lessonDate: '2026-12-29',
      lessonTime: '06:00',
      now,
    });
    expect(early.isLateCancellation).toBe(false);
    expect(early.withinNoticeWindow).toBe(true);
    expect(late.isLateCancellation).toBe(true);
    expect(late.withinNoticeWindow).toBe(false);
  });

  it('masks raw bank sort code and account number unless explicitly revealed', () => {
    const full = {
      ...DEFAULT_BANK_ACCOUNT_CONFIG,
      sortCode: '12-34-56',
      accountNumber: '12345678',
    };
    const masked = maskBankConfig(full, false);
    expect(masked.sortCode).toBe('**-**-56');
    expect(masked.accountNumber).toBe('****5678');
    expect(maskBankConfig(full, true).sortCode).toBe('12-34-56');
    expect(formatUkSortCode('123456')).toBe('12-34-56');
  });

  it('matches future-ready open banking references ignoring punctuation/case', () => {
    expect(matchBankTransactionToPaymentReference('FPI payment ida 2812 ab7k lessons', 'IDA-2812-AB7K')).toBe(true);
    expect(matchBankTransactionToPaymentReference('Random transfer', 'IDA-2812-AB7K')).toBe(false);
  });

  it('describes all operational phases and sub-modes cleanly', () => {
    expect(describeOperationalMode('phase_1', 'option_a_request')).toContain('Option A');
    expect(describeOperationalMode('phase_1', 'option_b_manual_live')).toContain('Option B');
    expect(describeOperationalMode('phase_1', 'option_c_auto_live')).toContain('Option C');
    expect(describeOperationalMode('phase_2', 'option_b_manual_live')).toContain('Phase 2');
    expect(describeOperationalMode('phase_3', 'option_c_auto_live')).toContain('Phase 3');
  });

  it('persists immutable legal consent entries and exposes 5 editable notification templates', async () => {
    const { DEFAULT_NOTIFICATION_TEMPLATES, recordLegalConsentEntry } = await import(
      '../server/academyRoutes'
    );
    expect(DEFAULT_NOTIFICATION_TEMPLATES).toHaveLength(5);
    expect(DEFAULT_NOTIFICATION_TEMPLATES.map((t) => t.key)).toContain('request_approved_payment');
    expect(DEFAULT_NOTIFICATION_TEMPLATES.map((t) => t.key)).toContain('statutory_14_day_ack');

    const consent = recordLegalConsentEntry({
      learnerEmail: 'consent-test@example.co.uk',
      bookingId: 'BK-TESTCONSENT',
      policyVersionId: 'pol-v1-0',
      consentType: 'early_start_14day_request',
      granted: true,
      statementText: 'Explicit request to start inside the 14-day cooling-off period.',
    });
    expect(consent.id).toMatch(/^LC-/);
    expect(consent.granted).toBe(true);
    expect(consent.consentType).toBe('early_start_14day_request');
    expect(consent.policyVersionId).toBe('pol-v1-0');
    expect(consent.createdAt).toBeTruthy();
  });

  it('expires overdue approved holds while keeping active future holds untouched', async () => {
    const { db } = await import('../server/db');
    const { expireStaleAcademyHolds } = await import('../server/academyRoutes');
    // Seed via KV table directly for deterministic hold expiry check
    expireStaleAcademyHolds();
    const row = db
      .prepare('SELECT json_value FROM academy_settings_kv WHERE key = ?')
      .get('booking_requests') as { json_value?: string } | undefined;
    const prev = row?.json_value ? JSON.parse(row.json_value) : [];
    const now = new Date('2026-12-28T12:00:00.000Z');
    const seeded = [
      {
        id: 'REQ-EXPIRED-TEST',
        requestStatus: 'approved_awaiting_payment',
        holdExpiresAt: '2026-12-27T12:00:00.000Z',
        updatedAt: '2026-12-26T12:00:00.000Z',
      },
      {
        id: 'REQ-ACTIVE-TEST',
        requestStatus: 'approved_awaiting_payment',
        holdExpiresAt: '2026-12-29T12:00:00.000Z',
        updatedAt: '2026-12-28T11:00:00.000Z',
      },
    ];
    db.prepare(
      `INSERT INTO academy_settings_kv (key, json_value, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET json_value = excluded.json_value, updated_at = excluded.updated_at`
    ).run('booking_requests', JSON.stringify(seeded), now.toISOString());

    try {
      const result = expireStaleAcademyHolds(now);
      expect(result.expiredRequests).toBe(1);
      const afterRow = db
        .prepare('SELECT json_value FROM academy_settings_kv WHERE key = ?')
        .get('booking_requests') as { json_value: string };
      const after = JSON.parse(afterRow.json_value) as Array<{ id: string; requestStatus: string }>;
      expect(after.find((r) => r.id === 'REQ-EXPIRED-TEST')?.requestStatus).toBe('expired');
      expect(after.find((r) => r.id === 'REQ-ACTIVE-TEST')?.requestStatus).toBe('approved_awaiting_payment');
    } finally {
      db.prepare(
        `INSERT INTO academy_settings_kv (key, json_value, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET json_value = excluded.json_value, updated_at = excluded.updated_at`
      ).run('booking_requests', JSON.stringify(prev), new Date().toISOString());
    }
  });

  it('guards /api/webhooks/stripe with 503 when unconfigured, HMAC-SHA256 verification, and replay idempotency', async () => {
    const crypto = await import('node:crypto');
    const { createApp } = await import('../server');
    const app = await createApp();
    const server = await new Promise<import('node:http').Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    const baseUrl = `http://127.0.0.1:${port}`;
    const prevSecret = process.env.STRIPE_WEBHOOK_SECRET;

    try {
      // 1. Returns 503 while STRIPE_WEBHOOK_SECRET is not set
      delete process.env.STRIPE_WEBHOOK_SECRET;
      const unconf = await fetch(`${baseUrl}/api/webhooks/stripe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: 'evt_unconf', type: 'payment_intent.succeeded' }),
      });
      expect(unconf.status).toBe(503);

      // 2. Rejects tampered/missing signature with 400
      process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test_secret_123';
      const payload = JSON.stringify({
        id: `evt_test_${Date.now()}`,
        type: 'payment_intent.succeeded',
        data: { object: { id: 'pi_test_123', amount_total: 6800 } },
      });
      const bad = await fetch(`${baseUrl}/api/webhooks/stripe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'stripe-signature': 't=123,v1=bad' },
        body: payload,
      });
      expect(bad.status).toBe(400);

      // 3. Accepts valid HMAC-SHA256 signature and deduplicates replays
      const ts = Math.floor(Date.now() / 1000);
      const sig = crypto
        .createHmac('sha256', 'whsec_test_secret_123')
        .update(`${ts}.${payload}`, 'utf8')
        .digest('hex');
      const okRes = await fetch(`${baseUrl}/api/webhooks/stripe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'stripe-signature': `t=${ts},v1=${sig}` },
        body: payload,
      });
      expect(okRes.status).toBe(200);
      const okBody = (await okRes.json()) as { received?: boolean; duplicate?: boolean };
      expect(okBody.received).toBe(true);
      expect(okBody.duplicate).toBeUndefined();

      const replayRes = await fetch(`${baseUrl}/api/webhooks/stripe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'stripe-signature': `t=${ts},v1=${sig}` },
        body: payload,
      });
      expect(replayRes.status).toBe(200);
      const replayBody = (await replayRes.json()) as { received?: boolean; duplicate?: boolean };
      expect(replayBody.received).toBe(true);
      expect(replayBody.duplicate).toBe(true);
    } finally {
      if (prevSecret === undefined) delete process.env.STRIPE_WEBHOOK_SECRET;
      else process.env.STRIPE_WEBHOOK_SECRET = prevSecret;
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
