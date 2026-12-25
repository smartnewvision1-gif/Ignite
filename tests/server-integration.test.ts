import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { generateTotpCode } from '../server/totp';

let server: http.Server;
let baseUrl = '';
let tmpDir = '';

describe('Express central backend enterprise integration suite', () => {
  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ignite-ent-test-'));
    process.env.DATABASE_PATH = path.join(tmpDir, 'ignite-test.db');
    process.env.STAFF_UNLOCK_PIN = '2468';

    const mod = await import('../server.ts');
    const app = await mod.createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    if (tmpDir && fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('serves health endpoint cleanly', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { status: string; database: string };
    expect(body.status).toBe('ok');
    expect(body.database).toBe('sqlite');
  });

  it('rejects client-tampered pricing & Warwick CV34 pickup while calculating authoritative CV1 checkout', async () => {
    // Reject extra spoofed amount field (.strict schema)
    const tampered = await fetch(`${baseUrl}/api/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        packageId: 'block10',
        transmission: 'Manual',
        name: 'Tamper Tester',
        email: 'tamper@example.com',
        postcode: 'CV1 2GT',
        amount: 1,
      }),
    });
    expect(tampered.status).toBe(400);

    // Reject Warwick pickup CV34
    const outsidePickup = await fetch(`${baseUrl}/api/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        packageId: 'block10',
        transmission: 'Manual',
        name: 'Warwick Caller',
        email: 'warwick@example.com',
        postcode: 'CV34 4AN',
      }),
    });
    expect(outsidePickup.status).toBe(400);

    // Valid Coventry CV1 booking
    const valid = await fetch(`${baseUrl}/api/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        packageId: 'block10',
        transmission: 'Manual',
        name: 'Coventry Learner',
        phone: '07700900123',
        email: 'learner.one@example.com',
        postcode: 'CV1 2GT',
      }),
    });
    expect(valid.status).toBe(200);
    const data = (await valid.json()) as { bookingId: string; totalAmount: number };
    expect(data.totalAmount).toBe(330);
    expect(data.bookingId).toMatch(/^BK-/);

    // Customer portal isolation test
    const regOne = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'learner.one@example.com',
        password: 'StrongPassword123',
        fullName: 'Coventry Learner',
        postcode: 'CV1 2GT',
      }),
    });
    expect(regOne.status).toBe(201);
    const oneBody = (await regOne.json()) as { token: string; user: { role: string } };
    expect(oneBody.user.role).toBe('customer');

    const regTwo = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'learner.two@example.com',
        password: 'StrongPassword123',
        fullName: 'Other Learner',
        postcode: 'CV2 3AB',
      }),
    });
    expect(regTwo.status).toBe(201);
    const twoBody = (await regTwo.json()) as { token: string };

    // Learner One sees their CV1 booking, portal summary, and can request/download an email receipt
    const portalOne = await fetch(`${baseUrl}/api/customer/portal`, {
      headers: { Authorization: `Bearer ${oneBody.token}` },
    });
    const portalOneData = (await portalOne.json()) as {
      bookings: Array<{ id: string }>;
      summary: { hoursBooked: number; hoursRemaining: number; totalPaidGbp: number };
    };
    expect(portalOneData.bookings.some((b) => b.id === data.bookingId)).toBe(true);
    expect(portalOneData.summary.hoursBooked).toBe(10);
    expect(portalOneData.summary.hoursRemaining).toBe(10);

    const crossReceipt = await fetch(`${baseUrl}/api/customer/receipts/${data.bookingId}/email`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${twoBody.token}` },
    });
    expect(crossReceipt.status).toBe(403);

    const ownReceipt = await fetch(`${baseUrl}/api/customer/receipts/${data.bookingId}/email`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${oneBody.token}` },
    });
    expect(ownReceipt.status).toBe(200);
    const receiptBody = (await ownReceipt.json()) as {
      dispatched: boolean;
      dispatch: { bookingId: string; recipientEmail: string };
      receiptHtml: string;
    };
    expect(receiptBody.dispatched).toBe(true);
    expect(receiptBody.dispatch.bookingId).toBe(data.bookingId);
    expect(receiptBody.receiptHtml).toContain('Ignite Driving Academy');

    // Cross-customer refund attempt by Learner Two is rejected with 403 Forbidden
    const crossRefund = await fetch(`${baseUrl}/api/customer/refund-requests`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${twoBody.token}`,
      },
      body: JSON.stringify({
        bookingId: data.bookingId,
        requestType: '14_day_unused_refund',
        reason: 'Trying someone else booking id',
      }),
    });
    expect(crossRefund.status).toBe(403);

    // Own refund request succeeds
    const ownRefund = await fetch(`${baseUrl}/api/customer/refund-requests`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${oneBody.token}`,
      },
      body: JSON.stringify({
        bookingId: data.bookingId,
        requestType: '14_day_unused_refund',
        reason: 'Changed study schedule within 14 days',
      }),
    });
    expect(ownRefund.status).toBe(201);

    // Customer cannot access staff/admin resources
    const staffDenied = await fetch(`${baseUrl}/api/staff/workspace`, {
      headers: { Authorization: `Bearer ${oneBody.token}` },
    });
    expect(staffDenied.status).toBe(403);
  });

  it('supports Owner PIN unlock -> Owner TOTP 2FA -> Instructor scoping -> Anti-double-booking -> CMS draft/publish/rollback -> Verified SQLite backup', async () => {
    // Owner unlocks with PIN
    const pinRes = await fetch(`${baseUrl}/api/staff/unlock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '2468' }),
    });
    expect(pinRes.status).toBe(200);
    const { token: staffToken } = (await pinRes.json()) as { token: string };

    // Bootstrap individual Owner account + enroll/verify TOTP 2FA
    const ownerRes = await fetch(`${baseUrl}/api/auth/bootstrap-owner`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${staffToken}`,
      },
      body: JSON.stringify({
        email: 'mfkhan2019@gmail.com',
        fullName: 'Mohammed Farukh Khan',
        password: 'OwnerEnterprisePass99!',
      }),
    });
    expect(ownerRes.status).toBe(201);
    const { token: ownerToken } = (await ownerRes.json()) as { token: string };

    const mfaStart = await fetch(`${baseUrl}/api/auth/mfa/enroll`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    expect(mfaStart.status).toBe(200);
    const { secret } = (await mfaStart.json()) as { secret: string };

    const code = generateTotpCode(secret);
    const mfaVerify = await fetch(`${baseUrl}/api/auth/mfa/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({ code }),
    });
    expect(mfaVerify.status).toBe(200);

    // Provision instructor account scoped to inst-2
    const createInst = await fetch(`${baseUrl}/api/admin/users`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({
        email: 'hannah.patel@ignitedrivingacademy.com',
        fullName: 'Hannah Patel',
        password: 'InstructorPass99!',
        role: 'instructor',
        instructorId: 'inst-2',
      }),
    });
    expect(createInst.status).toBe(201);

    const instLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'hannah.patel@ignitedrivingacademy.com',
        password: 'InstructorPass99!',
      }),
    });
    expect(instLogin.status).toBe(200);
    const { token: instToken } = (await instLogin.json()) as { token: string };

    // Instructor sees strictly inst-2 data, empty bookings/checklist
    const scopedRes = await fetch(`${baseUrl}/api/staff/workspace`, {
      headers: { Authorization: `Bearer ${instToken}` },
    });
    expect(scopedRes.status).toBe(200);
    const scoped = (await scopedRes.json()) as {
      roleScope: string;
      instructors: Array<{ id: string }>;
      students: Array<{ instructorId: string }>;
      bookings: unknown[];
    };
    expect(scoped.roleScope).toBe('instructor');
    expect(scoped.instructors.every((i) => i.id === 'inst-2')).toBe(true);
    expect(scoped.students.every((s) => s.instructorId === 'inst-2')).toBe(true);
    expect(scoped.bookings.length).toBe(0);

    // Diary anti-double-booking overlap detection (dynamic date safely beyond rolling 7-day window)
    const futureDateObj = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
    const futureDate = futureDateObj.toISOString().slice(0, 10);
    const firstSlot = await fetch(`${baseUrl}/api/diary/lessons`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${instToken}`,
      },
      body: JSON.stringify({
        date: futureDate,
        time: '10:00',
        durationHours: 2,
        studentId: 'stu-2',
        instructorId: 'inst-2',
        pickupAddress: '20 Warwick Road, Coventry',
        postcode: 'CV1 2ES',
        transmission: 'Automatic',
        focusTopic: 'Bay parking & roundabouts',
      }),
    });
    expect(firstSlot.status).toBe(201);

    const overlapSlot = await fetch(`${baseUrl}/api/diary/lessons`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${instToken}`,
      },
      body: JSON.stringify({
        date: futureDate,
        time: '11:00',
        durationHours: 1,
        studentId: 'stu-2',
        instructorId: 'inst-2',
        pickupAddress: '10 Station Square, Coventry',
        postcode: 'CV1 2GT',
        transmission: 'Automatic',
      }),
    });
    expect(overlapSlot.status).toBe(409);

    // CMS Draft isolation -> Publish -> Rollback
    const pubBefore = (await (await fetch(`${baseUrl}/api/cms/published`)).json()) as {
      published: { heroHeadline: string };
      version: number;
    };
    const originalHeadline = pubBefore.published.heroHeadline;

    const draftSave = await fetch(`${baseUrl}/api/cms/draft`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({
        draft: { ...pubBefore.published, heroHeadline: 'Draft Only Headline' },
      }),
    });
    expect(draftSave.status).toBe(200);

    // Public bootstrap remains untouched while in Draft
    const pubWhileDraft = (await (await fetch(`${baseUrl}/api/cms/published`)).json()) as {
      published: { heroHeadline: string };
    };
    expect(pubWhileDraft.published.heroHeadline).toBe(originalHeadline);

    // Publish draft live
    const publishRes = await fetch(`${baseUrl}/api/cms/publish`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({ note: 'Test live headline update' }),
    });
    expect(publishRes.status).toBe(200);

    const pubAfter = (await (await fetch(`${baseUrl}/api/cms/published`)).json()) as {
      published: { heroHeadline: string };
    };
    expect(pubAfter.published.heroHeadline).toBe('Draft Only Headline');

    // Rollback to v1
    const rollbackRes = await fetch(`${baseUrl}/api/cms/rollback`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({ version: 1 }),
    });
    expect(rollbackRes.status).toBe(200);

    const pubRolledBack = (await (await fetch(`${baseUrl}/api/cms/published`)).json()) as {
      published: { heroHeadline: string };
    };
    expect(pubRolledBack.published.heroHeadline).toBe(originalHeadline);

    // Trigger & verify real SQLite online snapshot + SHA-256 + PRAGMA integrity_check
    const backupRes = await fetch(`${baseUrl}/api/admin/backups`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    expect(backupRes.status).toBe(201);
    const backupBody = (await backupRes.json()) as {
      snapshot: { integrityStatus: string; sha256: string; bytes: number };
    };
    expect(backupBody.snapshot.integrityStatus).toBe('verified');
    expect(backupBody.snapshot.sha256).toHaveLength(64);
    expect(backupBody.snapshot.bytes).toBeGreaterThan(0);
  });

  it('serves all 6 built staging portals cleanly with noindex protection via /api/staging/manifest and /staging/:portal/', async () => {
    const manifestRes = await fetch(`${baseUrl}/api/staging/manifest`);
    expect(manifestRes.status).toBe(200);
    const manifest = (await manifestRes.json()) as {
      stage: string;
      allBuilt: boolean;
      portals: Array<{ target: string; built: boolean; noindexVerified: boolean; reviewPath: string }>;
    };
    expect(manifest.stage).toBe('staging');
    expect(manifest.allBuilt).toBe(true);
    expect(manifest.portals).toHaveLength(6);
    expect(manifest.portals.every((p) => p.built && p.noindexVerified)).toBe(true);

    for (const portal of manifest.portals) {
      const pageRes = await fetch(`${baseUrl}${portal.reviewPath}`);
      expect(pageRes.status).toBe(200);
      expect(pageRes.headers.get('x-robots-tag')).toBe('noindex, nofollow');
      const html = await pageRes.text();
      expect(html).toContain('[STAGING]');
    }
  });

  it('enforces 3-day payment policy reminders (5d / 3d deadline / 48h prior) and enterprise multi-instructor franchise accounting', async () => {
    const pinRes = await fetch(`${baseUrl}/api/staff/unlock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '2468' }),
    });
    expect(pinRes.status).toBe(200);
    const { token: staffToken } = (await pinRes.json()) as { token: string };

    // Public booking inside 7 days (e.g., ~36 hours ahead) MUST be rejected by default
    const upcomingDate = new Date(Date.now() + 36 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const blockedShortNoticeRes = await fetch(`${baseUrl}/api/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        packageId: 'block5',
        transmission: 'Manual',
        name: 'Provisional Learner',
        email: 'provisional@example.com',
        postcode: 'CV3 5RF',
        lessonDate: upcomingDate,
      }),
    });
    expect(blockedShortNoticeRes.status).toBe(409);

    // Instructor explicitly releases that short-notice slot so the 3-day payment reminder flow can be verified
    const releaseRes = await fetch(`${baseUrl}/api/diary/slot-overrides`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${staffToken}`,
      },
      body: JSON.stringify({
        instructorId: 'inst-1',
        date: upcomingDate,
        time: '10:00',
        durationHours: 2,
        mode: 'open',
        note: 'Test release for reminder cadence check',
      }),
    });
    expect(releaseRes.status).toBe(201);

    const provisionalRes = await fetch(`${baseUrl}/api/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        packageId: 'block5',
        transmission: 'Manual',
        name: 'Provisional Learner',
        email: 'provisional@example.com',
        postcode: 'CV3 5RF',
        lessonDate: upcomingDate,
      }),
    });
    expect(provisionalRes.status).toBe(200);
    const provisionalBody = (await provisionalRes.json()) as {
      bookingId: string;
      paymentPolicy: { slotStatus: string; reminderScheduleHoursPrior: number[] };
    };
    expect(provisionalBody.paymentPolicy.slotStatus).toBe('provisional');
    expect(provisionalBody.paymentPolicy.reminderScheduleHoursPrior).toEqual([120, 72, 48]);

    // First reminder check dispatches 5_days, 3_days_deadline, and 48_hours cleanly
    const runOne = await fetch(`${baseUrl}/api/admin/payment-reminders/run`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${staffToken}`,
      },
      body: JSON.stringify({ bookingId: provisionalBody.bookingId }),
    });
    expect(runOne.status).toBe(200);
    const runOneBody = (await runOne.json()) as {
      sentCount: number;
      dispatches: Array<{ stage: string }>;
    };
    expect(runOneBody.sentCount).toBe(3);
    expect(runOneBody.dispatches.map((d) => d.stage).sort()).toEqual([
      '3_days_deadline',
      '48_hours',
      '5_days',
    ]);

    // Re-running must deduplicate (0 duplicate sends)
    const runTwo = await fetch(`${baseUrl}/api/admin/payment-reminders/run`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${staffToken}`,
      },
      body: JSON.stringify({ bookingId: provisionalBody.bookingId }),
    });
    expect(runTwo.status).toBe(200);
    const runTwoBody = (await runTwo.json()) as { sentCount: number };
    expect(runTwoBody.sentCount).toBe(0);

    // Enterprise Multi-Instructor onboarding + franchise fee settlement into financial ledger
    const createAdiRes = await fetch(`${baseUrl}/api/admin/instructors`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${staffToken}`,
      },
      body: JSON.stringify({
        name: 'Tariq Mahmood',
        adiBadge: 'ADI-994120',
        grade: 'DVSA Approved ADI (Grade A)',
        zones: 'CV1, CV2, CV6',
        transmission: 'Manual',
        vehicle: 'Volkswagen Golf 1.5 TSI (Dual-Control)',
        vehicleReg: 'BV74 IGN',
        hourlyRate: 34,
        franchiseModel: 'Weekly Flat',
        franchiseFeeWeekly: 135,
        weeksBilled: 4,
      }),
    });
    expect(createAdiRes.status).toBe(201);
    const createAdiBody = (await createAdiRes.json()) as { instructor: { id: string; franchiseStatus: string } };
    expect(createAdiBody.instructor.franchiseStatus).toBe('Due');

    const payRes = await fetch(
      `${baseUrl}/api/admin/instructors/${createAdiBody.instructor.id}/franchise-payment`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${staffToken}`,
        },
        body: JSON.stringify({ amountGbp: 540, note: '4-week franchise fee settlement' }),
      }
    );
    expect(payRes.status).toBe(201);
    const payBody = (await payRes.json()) as {
      instructor: { franchisePaidGbp: number; franchiseStatus: string };
      financeEntry: { amount: number; reference: string };
    };
    expect(payBody.instructor.franchisePaidGbp).toBe(540);
    expect(payBody.instructor.franchiseStatus).toBe('Paid');
    expect(payBody.financeEntry.amount).toBe(540);
    expect(payBody.financeEntry.reference).toMatch(/^FRN-/);
  });

  it('enforces exact single/block/intensive pricing (£36/£54/£68, £170/£330/£640, £500/£900/£1300/£1700) and restricts 10% block discount strictly to verified students only', async () => {
    const exactSingles: Array<[string, number]> = [
      ['single1', 36],
      ['single1_5', 54],
      ['single2', 68],
      ['block5', 170],
      ['block10', 330],
      ['block20', 640],
      ['intensive10', 500],
      ['intensive20', 900],
      ['intensive30', 1300],
      ['intensive40', 1700],
    ];

    for (const [packageId, expectedTotal] of exactSingles) {
      const res = await fetch(`${baseUrl}/api/checkout`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Forwarded-For': packageId.startsWith('intensive') ? '198.51.100.11' : '198.51.100.10',
        },
        body: JSON.stringify({
          packageId,
          transmission: 'Manual',
          name: 'Standard Pricing Learner',
          email: 'standard.learner@example.com',
          postcode: 'CV1 2GT',
        }),
      });
      expect(res.status).toBe(200);
      const body = (await res.json()) as { totalAmount: number; discountAmount: number };
      expect(body.totalAmount).toBe(expectedTotal);
      expect(body.discountAmount).toBe(0);
    }

    // By default, 10% offer is removed from standard Lesson Prices unless switched ON as a promotional offer
    const inactivePromoAttempt = await fetch(`${baseUrl}/api/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        packageId: 'block10',
        transmission: 'Manual',
        name: 'Verified Coventry Student',
        email: 'verified.learner@warwick.ac.uk',
        postcode: 'CV4 7AL',
        isStudent: true,
        studentVerificationRef: 'University of Warwick ID 2248910',
        promoCode: 'STUDENT10',
      }),
    });
    expect(inactivePromoAttempt.status).toBe(400);

    // Owner unlocks staff session & toggles Promotional Offer ON from Website Editor
    const pinRes = await fetch(`${baseUrl}/api/staff/unlock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '2468' }),
    });
    expect(pinRes.status).toBe(200);
    const { token: staffToken } = (await pinRes.json()) as { token: string };

    const enablePromo = await fetch(`${baseUrl}/api/admin/promo`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${staffToken}`,
      },
      body: JSON.stringify({ promoLive: true }),
    });
    expect(enablePromo.status).toBe(200);

    // Reject unverified public learner attempting to claim 10% block code while promotional offer is ON
    const unverifiedBlockPromo = await fetch(`${baseUrl}/api/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        packageId: 'block10',
        transmission: 'Manual',
        name: 'General Public',
        email: 'public.buyer@gmail.com',
        postcode: 'CV2 4AB',
        isStudent: false,
        promoCode: 'STUDENT10',
      }),
    });
    expect(unverifiedBlockPromo.status).toBe(400);

    // Reject student toggle without Student ID ref or .ac.uk email
    const missingStudentId = await fetch(`${baseUrl}/api/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        packageId: 'block10',
        transmission: 'Manual',
        name: 'Unverified Student',
        email: 'someone@gmail.com',
        postcode: 'CV2 4AB',
        isStudent: true,
        promoCode: 'STUDENT10',
      }),
    });
    expect(missingStudentId.status).toBe(400);

    // Allow verified student (with Student ID ref + confirmation) 10% off block10 (£330 -> £297) when Promotional Offer is ON
    const verifiedStudentBlock = await fetch(`${baseUrl}/api/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        packageId: 'block10',
        transmission: 'Manual',
        name: 'Verified Coventry Student',
        email: 'verified.learner@warwick.ac.uk',
        postcode: 'CV4 7AL',
        isStudent: true,
        studentVerificationRef: 'University of Warwick ID 2248910',
        promoCode: 'STUDENT10',
      }),
    });
    expect(verifiedStudentBlock.status).toBe(200);
    const verifiedBody = (await verifiedStudentBlock.json()) as {
      totalAmount: number;
      discountAmount: number;
    };
    expect(verifiedBody.totalAmount).toBe(297);
    expect(verifiedBody.discountAmount).toBe(33);

    // Owner toggles Promotional Offer back OFF from Website Editor
    const disablePromo = await fetch(`${baseUrl}/api/admin/promo`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${staffToken}`,
      },
      body: JSON.stringify({ promoLive: false }),
    });
    expect(disablePromo.status).toBe(200);
  });

  it('sets hardened security headers, rejects bot honeypot checkouts, guards rapid duplicate submissions, and includes expanded SEO sitemap routes', async () => {
    const healthRes = await fetch(`${baseUrl}/api/health`);
    expect(healthRes.status).toBe(200);
    expect(healthRes.headers.get('x-permitted-cross-domain-policies')).toBe('none');
    expect(healthRes.headers.get('content-security-policy')).toContain("object-src 'none'");

    // Honeypot bot check on /api/checkout must be rejected with 400
    const botRes = await fetch(`${baseUrl}/api/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        packageId: 'single2',
        transmission: 'Manual',
        name: 'Bot Account',
        phone: '07700900999',
        email: 'bot.spammer@example.com',
        postcode: 'CV1 2GT',
        website: 'https://spam-links.example',
      }),
    });
    expect(botRes.status).toBe(400);

    // Rapid duplicate checkout cooldown guard (8s window per email+package+transmission)
    const firstValid = await fetch(`${baseUrl}/api/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        packageId: 'single2',
        transmission: 'Manual',
        name: 'Double Tap Learner',
        phone: '07700900444',
        email: 'double.tap@example.com',
        postcode: 'CV3 2AB',
      }),
    });
    expect(firstValid.status).toBe(200);

    const duplicateTap = await fetch(`${baseUrl}/api/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        packageId: 'single2',
        transmission: 'Manual',
        name: 'Double Tap Learner',
        phone: '07700900444',
        email: 'double.tap@example.com',
        postcode: 'CV3 2AB',
      }),
    });
    expect(duplicateTap.status).toBe(429);

    // Clean-URL sitemap contains zero query-string duplicates and valid lastmod tags
    const sitemapXml = fs.readFileSync(path.resolve(process.cwd(), 'public', 'sitemap.xml'), 'utf8');
    expect(sitemapXml).not.toContain('?section=');
    expect(sitemapXml).not.toContain('?guide=');
    expect(sitemapXml).not.toContain('?policy=');
    expect(sitemapXml).toContain('/driving-lessons-coventry');
    expect(sitemapXml).toContain('/driving-instructor-coventry');
    expect(sitemapXml).toContain('/intensive-driving-courses-coventry');
    expect(sitemapXml).toContain('/driving-lesson-prices-coventry');
    expect(sitemapXml).toContain('/driving-test-preparation-coventry');
    expect(sitemapXml).toContain('/coventry-areas-covered');
    expect(sitemapXml).toContain('/coventry-driving-guides');
    expect(sitemapXml).toContain('<lastmod>2026-12-20</lastmod>');
  });

  it('seeds all 91 deduplicated Google reviews in /api/public/bootstrap, sets frame-src CSP for maps, and serves POST /api/admin/google-reviews/sync', async () => {
    const pubRes = await fetch(`${baseUrl}/api/public/bootstrap`);
    expect(pubRes.status).toBe(200);
    const cspHeader = pubRes.headers.get('content-security-policy') || '';
    expect(cspHeader).toContain('frame-src');
    expect(cspHeader).toContain('https://www.google.com');
    expect(cspHeader).toContain('https://www.openstreetmap.org');

    const pubData = (await pubRes.json()) as {
      reviews: Array<{ reviewerName: string; comment: string; sourceLabel: string; instructorReply?: string }>;
      settings: { googleReviewsUrl: string };
    };
    expect(pubData.reviews.length).toBe(91);
    expect(pubData.reviews.some((r) => r.reviewerName === 'Kasjan Balunda')).toBe(true);
    expect(pubData.reviews.some((r) => r.reviewerName === 'Vishwak Senan Ganesan')).toBe(true);
    expect(pubData.reviews.some((r) => Boolean(r.instructorReply))).toBe(true);
    expect(
      pubData.reviews.some((r) => /lucky\s*driving\s*school/i.test(`${r.comment} ${r.sourceLabel}`))
    ).toBe(false);

    // Unauthenticated sync request rejected
    const denied = await fetch(`${baseUrl}/api/admin/google-reviews/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(denied.status).toBe(401);

    // Unlock staff session
    const pinRes = await fetch(`${baseUrl}/api/staff/unlock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: '2468' }),
    });
    const { token: staffToken } = (await pinRes.json()) as { token: string };

    // SSRF / non-Google host rejected
    const badHost = await fetch(`${baseUrl}/api/admin/google-reviews/sync`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${staffToken}`,
      },
      body: JSON.stringify({ profileUrlOrPlaceId: 'https://169.254.169.254/latest/meta-data' }),
    });
    expect(badHost.status).toBe(400);

    // Valid Ignite Driving Academy Coventry Google Business Profile sync
    const syncRes = await fetch(`${baseUrl}/api/admin/google-reviews/sync`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${staffToken}`,
      },
      body: JSON.stringify({ profileUrlOrPlaceId: 'https://share.google/tyJpkHLOGfBT5P8X0' }),
    });
    expect(syncRes.status).toBe(200);
    const syncData = (await syncRes.json()) as {
      rating: number;
      reviewCount: number;
      addedCount: number;
      reviews: Array<{ reviewerName: string }>;
    };
    expect(syncData.rating).toBe(5);
    expect(syncData.reviewCount).toBeGreaterThanOrEqual(91);
    expect(syncData.reviews.length).toBe(91);
    expect(syncData.addedCount).toBe(0);
  });

  it('serves SEO-safe HTTP 503 Coming Soon page on public routes when MAINTENANCE_MODE=true while keeping /api/health open', async () => {
    const prev = process.env.MAINTENANCE_MODE;
    process.env.MAINTENANCE_MODE = 'true';
    try {
      const publicRes = await fetch(`${baseUrl}/`);
      expect(publicRes.status).toBe(503);
      expect(publicRes.headers.get('retry-after')).toBe('86400');
      expect(publicRes.headers.get('x-robots-tag')).toBe('noindex, nofollow');
      const html = await publicRes.text();
      expect(html).toContain('Coming Soon');
      expect(html).toContain('Ignite Driving Academy');

      const healthRes = await fetch(`${baseUrl}/api/health`);
      expect(healthRes.status).toBe(200);
    } finally {
      if (prev === undefined) delete process.env.MAINTENANCE_MODE;
      else process.env.MAINTENANCE_MODE = prev;
    }
  });

  it('serves every clean-URL sitemap page with unique SEO metadata, valid JSON-LD, 301 trailing-slash redirect, consistent AI files, and auth/MFA lockout', async () => {
    const sitemapXml = fs.readFileSync(path.resolve(process.cwd(), 'public', 'sitemap.xml'), 'utf8');
    const locs = [...sitemapXml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    expect(locs.length).toBeGreaterThanOrEqual(11);
    for (const loc of locs) {
      expect(loc).not.toContain('?');
    }

    const titles = new Set<string>();
    const descriptions = new Set<string>();
    const canonicals = new Set<string>();

    for (const loc of locs) {
      const urlPath = new URL(loc).pathname;
      if (urlPath === '/') continue;
      const res = await fetch(`${baseUrl}${urlPath}`);
      expect(res.status, `Expected HTTP 200 for ${urlPath}`).toBe(200);
      expect(res.headers.get('content-type') || '').toContain('text/html');
      expect(res.headers.get('x-robots-tag') || '').toContain('index, follow');

      const html = await res.text();
      const titleMatch = html.match(/<title>([^<]+)<\/title>/);
      const descMatch = html.match(/<meta name="description" content="([^"]+)"/);
      const canonMatch = html.match(/<link rel="canonical" href="([^"]+)"/);
      const h1Matches = html.match(/<h1[^>]*>/g) || [];
      const ldMatch = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);

      expect(titleMatch?.[1], `Missing <title> on ${urlPath}`).toBeTruthy();
      expect(descMatch?.[1], `Missing meta description on ${urlPath}`).toBeTruthy();
      expect(canonMatch?.[1], `Canonical mismatch on ${urlPath}`).toBe(loc);
      expect(h1Matches.length, `Expected single <h1> on ${urlPath}`).toBe(1);
      expect(titles.has(titleMatch![1]), `Duplicate title on ${urlPath}`).toBe(false);
      expect(descriptions.has(descMatch![1]), `Duplicate description on ${urlPath}`).toBe(false);
      expect(canonicals.has(canonMatch![1]), `Duplicate canonical on ${urlPath}`).toBe(false);
      titles.add(titleMatch![1]);
      descriptions.add(descMatch![1]);
      canonicals.add(canonMatch![1]);

      expect(html).not.toMatch(/Ignite.{0,20}London|East Sussex/i);
      expect(ldMatch?.[1], `Missing JSON-LD on ${urlPath}`).toBeTruthy();
      const parsedLd = JSON.parse(ldMatch![1]) as { '@graph': Array<Record<string, unknown>> };
      expect(Array.isArray(parsedLd['@graph'])).toBe(true);
      const rawLd = JSON.stringify(parsedLd);
      expect(rawLd).not.toContain('aggregateRating');
      expect(rawLd).not.toContain('openingHoursSpecification');
      if (urlPath === '/driving-lesson-prices-coventry') {
        expect(html).toContain('£90.00');
        expect(html).toContain('was £120.00');
        expect(html).not.toContain('was £180');
      }
    }

    // Trailing slash 301 redirect
    const slashRes = await fetch(`${baseUrl}/driving-lessons-coventry/`, { redirect: 'manual' });
    expect(slashRes.status).toBe(301);
    expect(slashRes.headers.get('location')).toBe('/driving-lessons-coventry');

    // AI visibility files & robots consistency
    const llms = fs.readFileSync(path.resolve(process.cwd(), 'public', 'llms.txt'), 'utf8');
    const llmsFull = fs.readFileSync(path.resolve(process.cwd(), 'public', 'llms-full.txt'), 'utf8');
    const aiInfoRaw = fs.readFileSync(path.resolve(process.cwd(), 'public', 'ai-info.json'), 'utf8');
    const robotsTxt = fs.readFileSync(path.resolve(process.cwd(), 'public', 'robots.txt'), 'utf8');
    const aiInfo = JSON.parse(aiInfoRaw) as {
      lastUpdated: string;
      teachingMethod: { automaticOnlineBookingEnabled: boolean };
      pricingGBP: { hotOffers: Array<{ name: string; price: number; was?: number }> };
      landingPages: string[];
    };

    expect(llms).toContain('0786 66 77 66 7');
    expect(llms).toContain('was £120.00');
    expect(llmsFull).toContain('2026-12-20');
    expect(llmsFull).not.toContain('was £180');
    expect(llmsFull).not.toContain('both modern dual-control Manual and Automatic cars are available');
    expect(aiInfo.lastUpdated).toBe('2026-12-20');
    expect(aiInfo.teachingMethod.automaticOnlineBookingEnabled).toBe(false);
    const beginnerOffer = aiInfo.pricingGBP.hotOffers.find((o) => o.name.includes('Beginner'));
    expect(beginnerOffer?.price).toBe(90);
    expect(beginnerOffer?.was).toBe(120);
    expect(aiInfo.landingPages.length).toBe(locs.length);

    const userAgentBlocks = robotsTxt.split(/User-agent:/).slice(1);
    expect(userAgentBlocks.length).toBeGreaterThanOrEqual(10);
    for (const block of userAgentBlocks) {
      expect(block).toContain('Disallow: /api/');
      expect(block).toContain('Disallow: /access/');
      expect(block).toContain('Disallow: /staging/');
    }

    // Security check: MFA 5-attempt lockout returns HTTP 429 on 6th attempt
    const secReg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': '203.0.113.77',
      },
      body: JSON.stringify({
        email: 'mfa.lockout@example.com',
        password: 'StrongPassword99!',
        fullName: 'MFA Test Learner',
      }),
    });
    expect(secReg.status).toBe(201);
    const { token: secToken } = (await secReg.json()) as { token: string };

    const enrollRes = await fetch(`${baseUrl}/api/auth/mfa/enroll`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${secToken}` },
    });
    expect(enrollRes.status).toBe(200);

    for (let i = 0; i < 5; i++) {
      const badMfa = await fetch(`${baseUrl}/api/auth/mfa/verify`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Forwarded-For': '203.0.113.77',
          Authorization: `Bearer ${secToken}`,
        },
        body: JSON.stringify({ code: '000000' }),
      });
      expect(badMfa.status).toBe(401);
    }

    const lockedMfa = await fetch(`${baseUrl}/api/auth/mfa/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': '203.0.113.77',
        Authorization: `Bearer ${secToken}`,
      },
      body: JSON.stringify({ code: '000000' }),
    });
    expect(lockedMfa.status).toBe(429);
  });
});

