import { describe, expect, it } from 'vitest';
import { escapeCsvCell, isCoventryPostcode, sanitizeInput } from '../src/lib/sanitize';
import { createSeedSkills, calculateDvsaProgress, getStudentBilling } from '../src/data/dvsaSkillsData';
import {
  PORTAL_DOMAINS,
  PORTAL_METADATA,
  PRIVATE_INSTRUCTOR_ACCESS_PATH,
  PRIVATE_OWNER_ACCESS_PATH,
} from '../src/lib/portalConfig';
import {
  buildOtpAuthUri,
  generateBase32Secret,
  generateTotpCode,
  verifyTotpCode,
} from '../server/totp';
import { mergeDeduplicatedReviews, parseGoogleReviewsImport } from '../src/lib/reviewsParser';
import {
  extractPassNumber,
  getNextPassSequenceNumber,
  mergeSeededPassPosts,
  sortPassPostsInSequence,
} from '../src/lib/passGalleryOrder';
import { INITIAL_PASS_POSTS } from '../src/data/seedData';
import {
  calculatePaymentBreakdown,
  calculateStripeCardFeePence,
  formatAdminCopyText,
} from '../src/lib/stripeFees';

describe('Coventry CV1-CV6 validation & input sanitization', () => {
  it('accepts Coventry postcodes CV1 through CV6 only', () => {
    expect(isCoventryPostcode('CV1 2GT')).toBe(true);
    expect(isCoventryPostcode('cv6 5bx')).toBe(true);
    expect(isCoventryPostcode('CV4 7AL')).toBe(true);
    expect(isCoventryPostcode('CV34 4AN')).toBe(false); // Warwick rejected
    expect(isCoventryPostcode('CV11 5TU')).toBe(false); // Nuneaton rejected
    expect(isCoventryPostcode('B1 1AA')).toBe(false);
  });

  it('strips dangerous HTML/script payloads and prefixes spreadsheet formula cells', () => {
    expect(sanitizeInput('<script>alert(1)</script>Hello <b>Coventry</b>')).toBe('Hello Coventry');
    expect(escapeCsvCell('=CMD|calc')).toBe('"\'=CMD|calc"');
    expect(escapeCsvCell('Safe text')).toBe('"Safe text"');
  });
});

describe('DVSA 27 skills & learner billing calculations', () => {
  it('calculates billing balance mismatches accurately', () => {
    const billing = getStudentBilling({
      id: 'stu-test',
      name: 'Test Learner',
      email: 'test@example.com',
      phone: '07700900001',
      postcode: 'CV1 2GT',
      transmission: 'Manual',
      instructorId: 'inst-1',
      nextSlot: '10:00',
      hoursCompleted: 6,
      hoursBooked: 10,
      hourlyRate: 35,
      amountPaid: 140,
      attendanceRate: 100,
      syllabusProgress: 45,
      readinessScore: 55,
      status: 'Active',
    });
    expect(billing.expectedTotal).toBe(350);
    expect(billing.paidHours).toBe(4);
    expect(billing.unpaidCompletedHours).toBe(2);
    expect(billing.outstandingBalance).toBe(210);
    expect(billing.hasMismatch).toBe(true);
  });

  it('computes 27-skill DVSA progress percentage across skill presets', () => {
    const nearTestReady = createSeedSkills('almost_ready');
    const summary = calculateDvsaProgress(nearTestReady);
    expect(summary.maxPoints).toBe(135);
    expect(summary.percent).toBeGreaterThan(80);
  });
});

describe('RFC 6238 TOTP authenticator & multi-portal domain config', () => {
  it('generates valid Base32 secret, otpauth URI, and verifies 6-digit TOTP codes', () => {
    const secret = generateBase32Secret();
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    const code = generateTotpCode(secret);
    expect(code).toMatch(/^\d{6}$/);
    expect(verifyTotpCode(secret, code)).toBe(true);
    expect(verifyTotpCode(secret, '000000')).toBe(false);
    const uri = buildOtpAuthUri('mfkhan2019@gmail.com', secret);
    expect(uri).toContain('otpauth://totp/');
    expect(uri).toContain(secret);
  });

  it('marks staff, diary, operations, and admin subdomains as noindex and uses unlisted private access URLs', () => {
    expect(PORTAL_DOMAINS.www).toBe('https://www.ignitedrivingacademy.com');
    expect(PORTAL_METADATA.www.noindex).toBe(false);
    expect(PORTAL_METADATA.book.noindex).toBe(false);
    expect(PORTAL_METADATA.staff.noindex).toBe(true);
    expect(PORTAL_METADATA.diary.noindex).toBe(true);
    expect(PORTAL_METADATA.operations.noindex).toBe(true);
    expect(PORTAL_METADATA.admin.noindex).toBe(true);
    expect(PRIVATE_OWNER_ACCESS_PATH).not.toBe('/admin');
    expect(PRIVATE_INSTRUCTOR_ACCESS_PATH).not.toBe('/staff');
  });
});

describe('Google Business Profile multi-format reviews parser & deduplication', () => {
  it('parses Markdown export blocks with instructor replies, pipe lines, and JSON arrays without duplicates', () => {
    const mdSample = `
## 1. Vishwak Senan Ganesan — ★★★★★ (2025-08-08)

Passed at Warwick test centre. Clear instructions throughout.

**Instructor reply:** Congratulations once again. Drive safe and keep well
---
## 2. Maria — ★★★★★ (2025-07-02)

Passed first time in Coventry with Farukh!
`;
    const fromMd = parseGoogleReviewsImport(mdSample);
    expect(fromMd).toHaveLength(2);
    expect(fromMd[0].reviewerName).toBe('Vishwak Senan Ganesan');
    expect(fromMd[0].dateLabel).toBe('8 Aug 2025');
    expect(fromMd[0].testCentre).toBe('Warwick (Wedgnock House) DTC');
    expect(fromMd[0].instructorReply).toContain('Congratulations once again');
    expect(fromMd[1].testCentre).toBe('Coventry DTC (Bayton Road)');

    const fromPipe = parseGoogleReviewsImport(
      'Daniel M | 2026-05-10 | Brilliant instructor in Coventry! | Thank you Daniel!\nMaria | 2025-07-02 | Passed first time in Coventry with Farukh!'
    );
    expect(fromPipe).toHaveLength(2);
    expect(fromPipe[0].instructorReply).toBe('Thank you Daniel!');

    const { merged, addedCount } = mergeDeduplicatedReviews(fromMd, fromPipe);
    expect(addedCount).toBe(1);
    expect(merged).toHaveLength(3);

    const takeoutSample = JSON.stringify({
      reviews: [
        {
          reviewer: { displayName: 'Kasjan Balunda' },
          starRating: 'FIVE',
          comment: 'Thank you Lucky Driving School for helping me pass first time!',
          createTime: '2026-11-26T15:21:15.146360Z',
          reviewReply: { comment: 'Thank you for the Great Review' },
          name: 'accounts/101/locations/202/reviews/abc1',
        },
        {
          reviewer: { displayName: 'Jagjot Bhogal' },
          starRating: 'FIVE',
          createTime: '2026-07-15T18:47:02.090730Z',
          reviewReply: { comment: 'Thanks for the Review. Drive Safe' },
          name: 'accounts/101/locations/202/reviews/abc2',
        },
        {
          reviewer: { displayName: 'Maria' },
          starRating: 'FIVE',
          comment: 'Passed first time in Coventry with Farukh!',
          createTime: '2025-07-02T10:00:00Z',
          name: 'accounts/101/locations/202/reviews/dup1',
        },
      ],
    });
    const fromTakeout = parseGoogleReviewsImport(takeoutSample);
    expect(fromTakeout).toHaveLength(3);
    expect(fromTakeout[0].reviewerName).toBe('Kasjan Balunda');
    expect(fromTakeout[0].dateLabel).toBe('26 Nov 2026');
    expect(fromTakeout[0].comment).toContain('Ignite Driving Academy');
    expect(fromTakeout[0].comment).not.toMatch(/Lucky Driving School/i);
    expect(fromTakeout[0].instructorReply).toBe('Thank you for the Great Review');
    expect(fromTakeout[1].comment).toBe('Verified 5-star Google Business Profile rating.');

    const mergedAll = mergeDeduplicatedReviews(merged, fromTakeout);
    expect(mergedAll.addedCount).toBe(2); // Maria duplicate skipped
    expect(mergedAll.merged).toHaveLength(5);
  });

  it('always arranges all 49 Passed with Ignite gallery images (#1-#45) in strict ascending Pass # sequence', () => {
    const expectedSequence = [
      1, 2, 3, 3, 4, 4, 5, 6, 7, 8, 9, 10, 11, 11, 12, 13, 13, 14, 15, 16, 17, 18, 19, 20, 21,
      22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45,
    ];
    expect(INITIAL_PASS_POSTS).toHaveLength(49);
    expect(INITIAL_PASS_POSTS.map((p) => extractPassNumber(p))).toEqual(expectedSequence);

    const reversedAndMixed = [
      ...[...INITIAL_PASS_POSTS].reverse(),
      {
        ...INITIAL_PASS_POSTS[0],
        id: 'pass-46',
        mediaKey: 'pass-46',
        imageUrl: '/assets/aistudio/custom-pass-46.png',
        passNumber: undefined,
        resultBadge: 'PASS #46 · 0 minors',
        learnerName: 'Future Pass #46',
      },
    ];

    const sorted = sortPassPostsInSequence(reversedAndMixed);
    expect(sorted.map((p) => extractPassNumber(p))).toEqual([
      ...expectedSequence,
      46,
    ]);
    expect(getNextPassSequenceNumber(sorted)).toBe(47);

    const existingSubset = [sorted[49], sorted[43]]; // #46 and #40 already saved
    const merged = mergeSeededPassPosts(existingSubset, INITIAL_PASS_POSTS);
    expect(merged.map((p) => extractPassNumber(p))).toEqual([
      ...expectedSequence,
      46,
    ]);
  });
});

describe('Stripe Standard UK Cards / Payment Links fee calculator (1.5% + 20p)', () => {
  it('calculates exact fees in integer pence for standard UK lessons and blocks', () => {
    expect(calculateStripeCardFeePence(3400)).toBe(71); // £34 -> £0.71 (£34.71)
    expect(calculateStripeCardFeePence(4000)).toBe(80); // £40 -> £0.80 (£40.80)
    expect(calculateStripeCardFeePence(5200)).toBe(98); // £52 -> £0.98 (£52.98)
    expect(calculateStripeCardFeePence(6500)).toBe(118); // £65 -> £1.18 (£66.18)
    expect(calculateStripeCardFeePence(16000)).toBe(260); // £160 -> £2.60 (£162.60)
    expect(calculateStripeCardFeePence(31000)).toBe(485); // £310 -> £4.85 (£314.85)
    expect(calculateStripeCardFeePence(40000)).toBe(620); // £400 -> £6.20 (£406.20)
    expect(calculateStripeCardFeePence(60000)).toBe(920); // £600 -> £9.20 (£609.20)
    expect(calculateStripeCardFeePence(0)).toBe(0);
  });

  it('charges £0.00 surcharge to learners (UK-compliant) and tracks internal Stripe fee & net payout', () => {
    const bank = calculatePaymentBreakdown(31000, 'bank_or_direct');
    expect(bank.cardFeePence).toBe(0);
    expect(bank.totalGbp).toBe(310);
    expect(bank.estimatedStripeFeePence).toBe(0);
    expect(bank.estimatedNetGbp).toBe(310);

    const card = calculatePaymentBreakdown(31000, 'stripe_checkout');
    expect(card.cardFeePence).toBe(0);
    expect(card.totalGbp).toBe(310);
    expect(card.estimatedStripeFeePence).toBe(485);
    expect(card.estimatedStripeFeeGbp).toBe(4.85);
    expect(card.estimatedNetGbp).toBe(305.15);

    const internalSummary = formatAdminCopyText(
      {
        id: 'BK-TEST1234',
        studentName: 'Test Learner',
        email: 'learner@example.com',
        phone: '07700900001',
        postcode: 'CV1 2GT',
        transmission: 'Manual',
        packageLabel: '10-Hour Block Booking',
        hours: 10,
        lessonDate: '2027-01-10',
        basePrice: 310,
        discountAmount: 0,
        subtotalAmount: 310,
        cardFeeAmount: 0,
        totalAmount: 310,
        paymentMethod: 'stripe_checkout',
        status: 'pending',
      },
      '07716 420810',
      true
    );
    expect(internalSummary).toContain('£310.00');
    expect(internalSummary).toContain('£0.00');
    expect(internalSummary).toContain('-£4.85');
    expect(internalSummary).toContain('£305.15');

    const learnerSummary = formatAdminCopyText(
      {
        id: 'BK-TEST1234',
        studentName: 'Test Learner',
        email: 'learner@example.com',
        phone: '07700900001',
        postcode: 'CV1 2GT',
        transmission: 'Manual',
        packageLabel: '10-Hour Block Booking',
        hours: 10,
        lessonDate: '2027-01-10',
        basePrice: 310,
        discountAmount: 0,
        subtotalAmount: 310,
        cardFeeAmount: 0,
        totalAmount: 310,
        paymentMethod: 'stripe_checkout',
        status: 'pending',
      },
      '07716 420810',
      false
    );
    expect(learnerSummary).toContain('£310.00');
    expect(learnerSummary).not.toContain('-£4.85');
    expect(learnerSummary).not.toContain('INTERNAL PAYOUT SUMMARY');
  });
});

