import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { INITIAL_SITE_SETTINGS } from '../src/data/seedData';
import { sendBankDetailsEmail } from '../server/bankDetailsMailer';
import {
  DEFAULT_SCHEDULING_CONFIG,
  addCalendarDays,
  evaluateBookingWindow,
  getTodayUkDate,
  normalizeSchedulingConfig,
} from '../server/availabilityRules';

describe('Consistency audit: pricing, payment terms, SEO feeds & review claims', () => {
  const root = process.cwd();

  it('has synchronized approved pricing across index.html, ai-info.json, llms.txt, llms-full.txt & sitemap.xml', () => {
    const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    const aiInfoRaw = fs.readFileSync(path.join(root, 'public', 'ai-info.json'), 'utf8');
    const aiInfo = JSON.parse(aiInfoRaw) as {
      lastUpdated: string;
      pricingGBP: {
        paymentPolicy: string;
        singleLessons: Array<{ hours: number; price: number }>;
        blockBookings: Array<{ hours: number; price: number }>;
        intensiveCourses: Array<{ hours: number; price: number }>;
        testDayCarHireExistingIgniteLearnersOnly: Array<{ hours: number; price: number }>;
      };
    };
    const llms = fs.readFileSync(path.join(root, 'public', 'llms.txt'), 'utf8');
    const llmsFull = fs.readFileSync(path.join(root, 'public', 'llms-full.txt'), 'utf8');
    const sitemap = fs.readFileSync(path.join(root, 'public', 'sitemap.xml'), 'utf8');

    // Single source of truth dates
    expect(aiInfo.lastUpdated).toBe('2026-12-28');
    expect(llms).toContain('Last Updated: 2026-12-28');
    expect(llmsFull).toContain('Last Updated: 2026-12-28');
    expect(sitemap).toContain('<lastmod>2026-12-28</lastmod>');
    expect(sitemap).not.toContain('<lastmod>2026-12-20</lastmod>');

    // Approved prices in ai-info.json
    expect(aiInfo.pricingGBP.singleLessons.map((p) => p.price)).toEqual([36, 54, 68]);
    expect(aiInfo.pricingGBP.blockBookings.map((p) => p.price)).toEqual([170, 330, 640]);
    expect(aiInfo.pricingGBP.intensiveCourses.map((p) => p.price)).toEqual([500, 900, 1300, 1700]);
    expect(aiInfo.pricingGBP.testDayCarHireExistingIgniteLearnersOnly.map((p) => p.price)).toEqual([68, 85]);

    // No stale prices or contradictory payment/card-fee/instalment claims across public feeds
    for (const [label, content] of [
      ['index.html', indexHtml],
      ['ai-info.json', aiInfoRaw],
      ['llms.txt', llms],
      ['llms-full.txt', llmsFull],
    ] as const) {
      expect(content, `${label} stale £34.00 single price`).not.toMatch(/£34\.00(?!\/hr)/);
      expect(content, `${label} stale £52`).not.toMatch(/£52\b/);
      expect(content, `${label} stale £65`).not.toMatch(/£65\b/);
      expect(content, `${label} stale £160`).not.toMatch(/£160\b/);
      expect(content, `${label} stale £310`).not.toMatch(/£310\b/);
      expect(content, `${label} stale £600`).not.toMatch(/£600\b/);
      expect(content, `${label} stale £440`).not.toMatch(/£440\b/);
      expect(content, `${label} stale £840`).not.toMatch(/£840\b/);
      expect(content, `${label} stale £1,260`).not.toMatch(/£1,260\b/);
      expect(content, `${label} stale £1,600`).not.toMatch(/£1,600\b/);
      expect(content, `${label} stale card charge claim`).not.toMatch(/Credit card charges may apply/i);
      expect(content, `${label} stale 50/50 instalment claim`).not.toMatch(/50% deposit|50\/50/i);
      expect(content, `${label} should use Faster Payments / Bank Transfer`).toContain('Faster Payments / Bank Transfer');
    }

    // Check Stripe is not falsely advertised as live in public feeds
    expect(aiInfo.pricingGBP.paymentPolicy).toMatch(/disabled until connected/i);
    expect(llms).toMatch(/disabled until connected/i);
    expect(llmsFull).toMatch(/disabled until connected/i);
  });

  it('clearly distinguishes Google reviews from driving-test passes in UI components', () => {
    const reviewsSrc = fs.readFileSync(path.join(root, 'src', 'components', 'ReviewsSection.tsx'), 'utf8');
    const gallerySrc = fs.readFileSync(path.join(root, 'src', 'components', 'PassGallerySection.tsx'), 'utf8');
    expect(reviewsSrc).not.toContain('Five-Star Passes');
    expect(gallerySrc).not.toContain('Five-Star Passes');
    expect(reviewsSrc).toContain('Five-Star Google Reviews');
    expect(gallerySrc).toContain('Five-Star Google Reviews');
  });

  it('enforces Stripe disabled guard & removes contradictory card-fee copy in checkout/enquiry UI', () => {
    const checkoutSrc = fs.readFileSync(path.join(root, 'src', 'components', 'CheckoutModal.tsx'), 'utf8');
    const enquirySrc = fs.readFileSync(path.join(root, 'src', 'components', 'EnquiryContactSection.tsx'), 'utf8');
    const opsSrc = fs.readFileSync(path.join(root, 'src', 'components', 'OperationsDashboard.tsx'), 'utf8');
    expect(checkoutSrc).toContain('academyPolicy?.stripeReady !== true');
    expect(checkoutSrc).not.toContain('& card fees)');
    expect(enquirySrc).not.toMatch(/Credit card charges may apply/i);
    expect(opsSrc).not.toMatch(/Credit card charges may apply/i);
  });
});

describe('Booking rules: rolling 7-day advance window', () => {
  it('blocks booking from today and days 1–6 ahead, and allows day 7+', () => {
    const today = getTodayUkDate();
    const cfg = normalizeSchedulingConfig({
      ...DEFAULT_SCHEDULING_CONFIG,
      advanceNoticeDays: 7,
      autoReleaseShortNoticeEmptySlots: false,
      blockedDates: [],
      slotOverrides: [],
    });
    const todayResult = evaluateBookingWindow({
      instructorId: 'inst_primary',
      date: today,
      time: '10:00',
      durationHours: 2,
      config: cfg,
      todayUk: today,
    });
    expect(todayResult.allowed).toBe(false);

    const day6 = addCalendarDays(today, 6);
    const day6Result = evaluateBookingWindow({
      instructorId: 'inst_primary',
      date: day6,
      time: '10:00',
      durationHours: 2,
      config: cfg,
      todayUk: today,
    });
    expect(day6Result.allowed).toBe(false);

    const day7 = addCalendarDays(today, 7);
    const day7Result = evaluateBookingWindow({
      instructorId: 'inst_primary',
      date: day7,
      time: '10:00',
      durationHours: 2,
      config: cfg,
      todayUk: today,
    });
    expect(day7Result.allowed).toBe(true);
  });
});

describe('Bank details mailer: bankConfig preference & Faster Payments wording', () => {
  const originalKey = process.env.RESEND_API_KEY;
  const originalFrom = process.env.RECEIPT_FROM_EMAIL;

  afterEach(() => {
    if (originalKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = originalKey;
    if (originalFrom === undefined) delete process.env.RECEIPT_FROM_EMAIL;
    else process.env.RECEIPT_FROM_EMAIL = originalFrom;
    vi.restoreAllMocks();
  });

  const baseBooking = {
    id: 'REQ-1001',
    paymentReference: 'IGN-REF-1001',
    name: 'Test Learner',
    email: 'learner@example.com',
    packageLabel: '2-Hour Single Manual Lesson',
    transmission: 'Manual',
    hours: 2,
    postcode: 'CV1 2AA',
    amountPence: 6800,
    isProvisional: true,
  };

  it('returns missing_api_key when RESEND_API_KEY is unset and bankConfig is supplied', async () => {
    delete process.env.RESEND_API_KEY;
    const result = await sendBankDetailsEmail({
      booking: baseBooking,
      settings: { ...INITIAL_SITE_SETTINGS, bankAccountName: '', bankSortCode: '', bankAccountNumber: '' },
      bankConfig: {
        businessAccountName: 'Ignite Test Account',
        bankName: 'Test Bank',
        sortCode: '123456',
        accountNumber: '12345678',
      },
    });
    expect(result.sent).toBe(false);
    expect(result.mode).toBe('missing_api_key');
  });

  it('returns missing_bank_details when neither bankConfig nor settings contain bank account fields', async () => {
    process.env.RESEND_API_KEY = 're_test_key';
    const result = await sendBankDetailsEmail({
      booking: baseBooking,
      settings: { ...INITIAL_SITE_SETTINGS, bankAccountName: '', bankSortCode: '', bankAccountNumber: '' },
      bankConfig: null,
    });
    expect(result.sent).toBe(false);
    expect(result.mode).toBe('missing_bank_details');
  });

  it('sends Faster Payments / Bank Transfer email using saved bankConfig details', async () => {
    process.env.RESEND_API_KEY = 're_test_key';
    process.env.RECEIPT_FROM_EMAIL = 'bookings@ignitedrivingacademy.com';
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ id: 'email_123' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    const result = await sendBankDetailsEmail({
      booking: {
        ...baseBooking,
        id: 'REQ-1003',
        paymentReference: 'IGN-REF-1003',
        packageLabel: '10-Hour Lesson Block',
        hours: 10,
        amountPence: 33000,
      },
      settings: { ...INITIAL_SITE_SETTINGS, bankAccountName: '', bankSortCode: '', bankAccountNumber: '' },
      bankConfig: {
        businessAccountName: 'Ignite Driving Academy Ltd',
        bankName: 'Monzo Business',
        sortCode: '040004',
        accountNumber: '87654321',
      },
    });

    expect(result.sent).toBe(true);
    expect(result.mode).toBe('resend');
    expect(result.message).toContain('Faster Payments / Bank Transfer');
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const body = JSON.parse(String(fetchSpy.mock.calls[0][1]?.body)) as { html: string; subject: string };
    expect(body.subject).toContain('Booking Request Received');
    expect(body.html).toContain('Faster Payments / Bank Transfer');
    expect(body.html).toContain('Ignite Driving Academy Ltd');
    expect(body.html).toContain('Monzo Business');
    expect(body.html).toContain('04-00-04');
    expect(body.html).toContain('87654321');
    expect(body.html).toContain('IGN-REF-1003');
  });
});
