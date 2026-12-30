import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type express from 'express';
import { z } from 'zod';
import * as dbRepo from './db.ts';
import * as entDb from './enterpriseDb.ts';
import { buildOtpAuthUri, generateBase32Secret, verifyTotpCode } from './totp.ts';
import {
  getRemainingCooldownSeconds,
  LOCKOUT_DURATION_MS,
  LOCKOUT_MAX_ATTEMPTS,
  recordThrottledFailure,
} from './loginThrottle.ts';
import { INITIAL_INSTRUCTORS, INITIAL_SITE_SETTINGS } from '../src/data/seedData.ts';
import { calculateDvsaProgress, DVSA_27_SKILLS } from '../src/data/dvsaSkillsData.ts';
import { mapSkillsToSixCompetencies } from '../src/lib/whatsappDebrief.ts';
import {
  analyzeInstructorDaySchedule,
  evaluateSmartSlot,
  formatMinutesToTime,
  normalizeUkPostcode,
  parseTimeMinutes,
  SAFETY_ALLOWANCE_MINUTES,
  SUGGESTED_TRAFFIC_DELAY_MESSAGE,
} from './travelScheduler.ts';
import {
  addCalendarDays,
  buildCandidateStartTimes,
  DEFAULT_SCHEDULING_CONFIG,
  evaluateBookingWindow,
  getTodayUkDate,
  normalizeSchedulingConfig,
} from './availabilityRules.ts';
import type {
  DvsaSkillLevel,
  FinancialEntry,
  Instructor,
  LessonDebriefRecord,
  LessonSlot,
  NotificationItem,
  PaymentReminderRecord,
  PaymentReminderStage,
  SchedulingConfig,
  SiteSettings,
  SlotOverrideRecord,
  Student,
  UserRole,
} from '../src/types';

export interface RouteHelpers {
  isValidStaffSession: (req: express.Request) => boolean;
  extractBearerToken: (req: express.Request) => string | null;
  appendAudit: (action: string, actor: string, ref: string) => void;
  cleanText: (value: unknown, maxLen?: number) => string;
  authRateLimiter?: express.RequestHandler;
}

const registerSchema = z.object({
  email: z.string().trim().email().max(120),
  password: z.string().min(8).max(128),
  fullName: z.string().trim().min(2).max(80),
  phone: z.string().trim().min(7).max(24).optional(),
  postcode: z.string().trim().max(12).optional(),
  gdprMarketing: z.boolean().optional(),
});

const loginSchema = z.object({
  email: z.string().trim().email().max(120),
  password: z.string().min(1).max(128),
});

const createUserSchema = z.object({
  email: z.string().trim().email().max(120),
  password: z.string().min(8).max(128),
  fullName: z.string().trim().min(2).max(80),
  role: z.enum(['owner', 'admin', 'instructor', 'customer']),
  instructorId: z.string().trim().max(40).nullable().optional(),
});

const diarySlotSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string().regex(/^\d{2}:\d{2}$/),
  durationHours: z.number().min(0.5).max(8),
  studentId: z.string().trim().min(1).max(60),
  instructorId: z.string().trim().min(1).max(60),
  pickupAddress: z.string().trim().min(4).max(160),
  postcode: z.string().trim().regex(/^CV[1-6]\s*\d[A-Z]{2}$/i, 'Pick-up postcode must be Coventry CV1–CV6'),
  dropoffAddress: z.string().trim().max(160).optional(),
  dropoffPostcode: z
    .string()
    .trim()
    .refine(
      (v) => !v || /^CV[1-7]\s*\d[A-Z]{2}$/i.test(v) || /^CV[1-7]$/i.test(v),
      'Drop-off postcode must be a valid Coventry postcode (CV1–CV7).'
    )
    .optional(),
  entryType: z.enum(['lesson', 'block', 'break']).optional(),
  transmission: z.enum(['Manual', 'Automatic', 'Intensive']),
  focusTopic: z.string().trim().max(160).optional(),
  overrideUnverified: z.boolean().optional(),
  overrideAvailability: z.boolean().optional(),
});

const diarySlotPatchSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  time: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  durationHours: z.number().min(0.5).max(8).optional(),
  pickupAddress: z.string().trim().min(4).max(160).optional(),
  postcode: z.string().trim().regex(/^CV[1-6]\s*\d[A-Z]{2}$/i, 'Pick-up postcode must be Coventry CV1–CV6').optional(),
  dropoffAddress: z.string().trim().max(160).optional(),
  dropoffPostcode: z.string().trim().max(12).optional(),
  focusTopic: z.string().trim().max(160).optional(),
  status: z.enum(['Scheduled', 'En Route', 'Completed', 'Cancelled']).optional(),
  entryType: z.enum(['lesson', 'block', 'break']).optional(),
  overrideUnverified: z.boolean().optional(),
  overrideAvailability: z.boolean().optional(),
});

const schedulingConfigPatchSchema = z.object({
  earliestStartTime: z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:MM format for earliest start time.').optional(),
  latestFinishTime: z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:MM format for latest finish time.').optional(),
  advanceNoticeDays: z.number().int().min(0).max(30).optional(),
  autoReleaseShortNoticeEmptySlots: z.boolean().optional(),
  showPreferredTimeSlot: z.boolean().optional(),
});

const blockedDateSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format.'),
});

const slotOverrideSchema = z.object({
  instructorId: z.string().trim().min(1).max(60),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format.'),
  time: z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:MM format.'),
  durationHours: z.number().min(0.5).max(4).default(2),
  mode: z.enum(['open', 'closed']),
  note: z.string().trim().max(160).optional(),
});

const schedulingEstimateSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string().regex(/^\d{2}:\d{2}$/),
  durationHours: z.number().min(1).max(6).default(2),
  pickupAddress: z.string().trim().min(4, 'Enter the full pickup street address.').max(160),
  postcode: z.string().trim().regex(/^CV[1-6]\s?\d[A-Z]{2}$/i, 'Enter a full Coventry pickup postcode (CV1–CV6, e.g. CV1 2GT).'),
  transmission: z.enum(['Manual', 'Automatic', 'Intensive']).optional(),
  instructorId: z.string().trim().max(60).optional(),
});

const trafficDelaySchema = z.object({
  message: z.string().trim().min(10).max(500).optional(),
  estimatedDelayMinutes: z.number().int().min(1).max(120).optional(),
});

const refundRequestSchema = z.object({
  bookingId: z.string().trim().min(3).max(60),
  requestType: z.enum(['14_day_unused_refund', '24h_notice_cancellation', 'emergency_waiver']),
  reason: z.string().trim().min(5).max(500),
});

const instructorCreateSchema = z.object({
  name: z.string().trim().min(2).max(80),
  adiBadge: z.string().trim().min(3).max(32),
  grade: z.string().trim().min(2).max(60).default('DVSA Approved ADI (Grade A)'),
  zones: z.string().trim().min(2).max(120),
  transmission: z.string().trim().min(2).max(60).default('Manual'),
  vehicle: z.string().trim().min(2).max(100),
  vehicleReg: z.string().trim().min(2).max(16),
  hourlyRate: z.number().min(20).max(120).default(34),
  passRate: z.number().min(0).max(100).default(88),
  email: z.string().trim().email().max(120).optional(),
  phone: z.string().trim().max(24).optional(),
  franchiseModel: z.enum(['Weekly Flat', 'Percentage Split', 'Independent']).default('Weekly Flat'),
  franchiseFeeWeekly: z.number().min(0).max(1000).default(125),
  commissionPct: z.number().min(0).max(100).default(0),
  weeksBilled: z.number().int().min(0).max(52).default(4),
  carOwnership: z.enum(['Academy Dual-Control', 'Instructor Owned']).default('Academy Dual-Control'),
  adiExpiryDate: z.string().trim().max(24).optional(),
  dbsChecked: z.boolean().default(true),
});

const instructorPatchSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  adiBadge: z.string().trim().min(3).max(32).optional(),
  grade: z.string().trim().min(2).max(60).optional(),
  zones: z.string().trim().min(2).max(120).optional(),
  transmission: z.string().trim().min(2).max(60).optional(),
  vehicle: z.string().trim().min(2).max(100).optional(),
  vehicleReg: z.string().trim().min(2).max(16).optional(),
  hourlyRate: z.number().min(20).max(120).optional(),
  hoursThisMonth: z.number().min(0).max(400).optional(),
  passRate: z.number().min(0).max(100).optional(),
  rating: z.number().min(1).max(5).optional(),
  payrollStatus: z.enum(['Pending', 'Approved', 'Paid']).optional(),
  status: z.enum(['Active', 'Paused', 'Onboarding', 'Suspended']).optional(),
  email: z.string().trim().email().max(120).optional(),
  phone: z.string().trim().max(24).optional(),
  franchiseModel: z.enum(['Weekly Flat', 'Percentage Split', 'Independent']).optional(),
  franchiseFeeWeekly: z.number().min(0).max(1000).optional(),
  commissionPct: z.number().min(0).max(100).optional(),
  weeksBilled: z.number().int().min(0).max(52).optional(),
  franchisePaidGbp: z.number().min(0).max(20000).optional(),
  franchiseStatus: z.enum(['Paid', 'Due', 'Exempt (Owner)']).optional(),
  carOwnership: z.enum(['Academy Dual-Control', 'Instructor Owned']).optional(),
  adiExpiryDate: z.string().trim().max(24).optional(),
  dbsChecked: z.boolean().optional(),
});

const franchisePaymentSchema = z.object({
  amountGbp: z.number().positive().max(10000),
  reference: z.string().trim().max(48).optional(),
  note: z.string().trim().max(200).optional(),
});

function computeHoursUntilLesson(lessonDate: string, nowMs = Date.now()): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(lessonDate.trim())) return null;
  // Assume 09:00 local lesson start for calendar-date provisional bookings
  const lessonMs = Date.parse(`${lessonDate.trim()}T09:00:00Z`);
  if (!Number.isFinite(lessonMs)) return null;
  return (lessonMs - nowMs) / 3_600_000;
}

function getDueReminderStages(hoursUntil: number): PaymentReminderStage[] {
  const stages: PaymentReminderStage[] = [];
  if (hoursUntil <= 120) stages.push('5_days');
  if (hoursUntil <= 72) stages.push('3_days_deadline');
  if (hoursUntil <= 48) stages.push('48_hours');
  return stages;
}

function computeInstructorFinancialSummary(
  instructors: Instructor[],
  students: Student[],
  lessons: LessonSlot[],
  finances: FinancialEntry[]
) {
  return instructors.map((inst) => {
    const assignedLearners = students.filter((s) => s.instructorId === inst.id);
    const instructorLessons = lessons.filter((l) => l.instructorId === inst.id);
    const instructorFinances = finances.filter((f) => f.instructorId === inst.id);

    const tuitionIncomeRows = instructorFinances.filter(
      (f) => f.type === 'Income' && !f.reference.startsWith('FRN-')
    );
    const paidTuitionGbp = tuitionIncomeRows
      .filter((f) => f.status === 'Paid')
      .reduce((sum, f) => sum + Number(f.amount || 0), 0);
    const outstandingTuitionGbp = tuitionIncomeRows
      .filter((f) => f.status === 'Outstanding')
      .reduce((sum, f) => sum + Number(f.amount || 0), 0);
    const estimatedTuitionGbp =
      paidTuitionGbp + outstandingTuitionGbp > 0
        ? paidTuitionGbp + outstandingTuitionGbp
        : inst.hoursThisMonth * inst.hourlyRate;

    const weeksBilled = inst.weeksBilled ?? 4;
    const weeklyFee = inst.franchiseFeeWeekly ?? 0;
    const commissionPct = inst.commissionPct ?? 0;
    const franchiseModel = inst.franchiseModel ?? (inst.id === 'inst-1' ? 'Independent' : 'Weekly Flat');

    const franchiseDueTotal =
      franchiseModel === 'Independent'
        ? 0
        : franchiseModel === 'Percentage Split'
          ? Number(((estimatedTuitionGbp * commissionPct) / 100).toFixed(2))
          : Number((weeksBilled * weeklyFee).toFixed(2));

    const franchisePaid = Number((inst.franchisePaidGbp ?? 0).toFixed(2));
    const franchiseOutstanding = Number(Math.max(0, franchiseDueTotal - franchisePaid).toFixed(2));
    const netInstructorEarnings = Number(Math.max(0, estimatedTuitionGbp - franchiseDueTotal).toFixed(2));

    return {
      instructorId: inst.id,
      name: inst.name,
      status: inst.status || 'Active',
      franchiseModel,
      franchiseStatus:
        franchiseModel === 'Independent'
          ? ('Exempt (Owner)' as const)
          : franchiseOutstanding === 0
            ? ('Paid' as const)
            : ('Due' as const),
      learnersCount: assignedLearners.length,
      upcomingLessonsCount: instructorLessons.length,
      hoursThisMonth: inst.hoursThisMonth,
      hourlyRate: inst.hourlyRate,
      paidTuitionGbp: Number(paidTuitionGbp.toFixed(2)),
      outstandingTuitionGbp: Number(outstandingTuitionGbp.toFixed(2)),
      grossRevenueGbp: Number(estimatedTuitionGbp.toFixed(2)),
      franchiseDueTotalGbp: franchiseDueTotal,
      franchisePaidGbp: franchisePaid,
      franchiseOutstandingGbp: franchiseOutstanding,
      netInstructorEarningsGbp: netInstructorEarnings,
    };
  });
}

export function mountEnterpriseRoutes(app: express.Express, helpers: RouteHelpers) {
  const authLimiter: express.RequestHandler = helpers.authRateLimiter || ((_req, _res, next) => next());

  function resolveSession(req: express.Request) {
    const token = helpers.extractBearerToken(req);
    if (!token) return null;
    const userSess = entDb.getUserSession(token);
    if (userSess) return { kind: 'user' as const, token, ...userSess };
    if (helpers.isValidStaffSession(req)) {
      return {
        kind: 'pin' as const,
        token,
        user: {
          id: 'owner-pin-session',
          email: 'mfkhan2019@gmail.com',
          fullName: 'Mohammed Farukh Khan',
          role: 'owner' as UserRole,
          instructorId: null,
          mfaEnabled: false,
          mfaVerified: true,
        },
        expiresAt: Date.now() + 1800_000,
      };
    }
    return null;
  }

  function requireAuthenticatedUser(req: express.Request, res: express.Response) {
    const sess = resolveSession(req);
    if (!sess) {
      res.status(401).json({ error: 'Authentication required.' });
      return null;
    }
    if (sess.user.mfaEnabled && !sess.user.mfaVerified) {
      res.status(403).json({ error: 'MFA verification code required to access this workspace.' });
      return null;
    }
    return sess;
  }

  function requireRoles(req: express.Request, res: express.Response, allowed: UserRole[]) {
    const sess = requireAuthenticatedUser(req, res);
    if (!sess) return null;
    if (!allowed.includes(sess.user.role)) {
      res.status(403).json({ error: 'Insufficient role permissions for this resource.' });
      return null;
    }
    return sess;
  }

  // --- 1. Authentication, Registration, Bootstrap Owner & TOTP MFA ---
  app.get('/api/auth/me', (req, res) => {
    const sess = resolveSession(req);
    res.json({
      authenticated: Boolean(sess),
      user: sess?.user || null,
      ownerBootstrapRequired: entDb.countOwnerUsers() === 0,
    });
  });

  app.post('/api/auth/register', authLimiter, (req, res) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration details.' });
      return;
    }
    if (entDb.getUserByEmail(parsed.data.email)) {
      res.status(409).json({ error: 'An account with this email address already exists.' });
      return;
    }
    if (parsed.data.postcode && !/^CV[1-6]\s*\d[A-Z]{2}$/i.test(parsed.data.postcode)) {
      res.status(400).json({ error: 'Pickup postcode must be in Coventry (CV1–CV6).' });
      return;
    }

    // Public self-registration strictly grants customer role only (prevents privilege escalation)
    const user = entDb.createUser({
      email: parsed.data.email,
      fullName: helpers.cleanText(parsed.data.fullName, 80),
      phone: helpers.cleanText(parsed.data.phone || '', 24),
      postcode: helpers.cleanText(parsed.data.postcode || '', 12).toUpperCase(),
      password: parsed.data.password,
      role: 'customer',
      gdprMarketing: Boolean(parsed.data.gdprMarketing),
    });

    const session = entDb.createUserSession(user.id, true);
    helpers.appendAudit('auth.register', 'customer', user.email);
    res.status(201).json({ token: session.token, user, mfaChallengeRequired: false });
  });

  // Links an individual email/password + optional MFA Owner account after verifying existing Staff PIN
  app.post('/api/auth/bootstrap-owner', (req, res) => {
    if (!helpers.isValidStaffSession(req)) {
      res.status(401).json({ error: 'Unlock with your Staff PIN first to create your Owner login.' });
      return;
    }
    if (entDb.countOwnerUsers() > 0) {
      res.status(409).json({ error: 'Owner account already configured.' });
      return;
    }
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid owner details.' });
      return;
    }
    if (entDb.getUserByEmail(parsed.data.email)) {
      res.status(409).json({ error: 'That email is already registered.' });
      return;
    }
    const user = entDb.createUser({
      email: parsed.data.email,
      fullName: helpers.cleanText(parsed.data.fullName, 80),
      phone: helpers.cleanText(parsed.data.phone || '', 24),
      password: parsed.data.password,
      role: 'owner',
    });
    const session = entDb.createUserSession(user.id, true);
    helpers.appendAudit('auth.owner_bootstrapped', 'owner', user.email);
    res.status(201).json({ token: session.token, user });
  });

  app.post('/api/auth/login', authLimiter, (req, res) => {
    const ip = (req.ip || req.socket.remoteAddress || 'unknown').slice(0, 64);
    const ipCooldown = getRemainingCooldownSeconds(dbRepo, ip);
    if (ipCooldown > 0) {
      res.setHeader('Retry-After', String(ipCooldown));
      res.status(429).json({
        error:
          ipCooldown > 60
            ? `Too many failed sign-in attempts. Please wait ${Math.ceil(ipCooldown / 60)} minute(s) and try again.`
            : `Too many failed sign-in attempts. Please wait ${ipCooldown} seconds and try again.`,
        retryAfterSeconds: ipCooldown,
      });
      return;
    }

    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a valid email address and password.' });
      return;
    }

    const emailKey = `email:${parsed.data.email.trim().toLowerCase().slice(0, 96)}`;
    const emailCooldown = getRemainingCooldownSeconds(dbRepo, emailKey);
    if (emailCooldown > 0) {
      res.setHeader('Retry-After', String(emailCooldown));
      res.status(429).json({
        error:
          emailCooldown > 60
            ? `Too many failed sign-in attempts for this account. Please wait ${Math.ceil(emailCooldown / 60)} minute(s) and try again.`
            : `Too many failed sign-in attempts for this account. Please wait ${emailCooldown} seconds and try again.`,
        retryAfterSeconds: emailCooldown,
      });
      return;
    }

    const stored = entDb.getUserByEmail(parsed.data.email);
    if (!stored || !entDb.verifyPassword(parsed.data.password, stored.passwordSalt, stored.passwordHash)) {
      const ipRes = recordThrottledFailure(dbRepo, ip);
      const emailRes = recordThrottledFailure(dbRepo, emailKey);
      const waitSeconds = Math.max(ipRes.lockedSeconds, emailRes.lockedSeconds);
      if (waitSeconds > 0) {
        const isFull = ipRes.isFullLockout || emailRes.isFullLockout;
        res.setHeader('Retry-After', String(waitSeconds));
        helpers.appendAudit(isFull ? 'auth.login.locked' : 'auth.login.cooldown', 'public', emailKey);
        res.status(429).json({
          error: isFull
            ? 'Too many failed sign-in attempts. Please wait 15 minutes and try again.'
            : `Too many failed sign-in attempts. Please wait ${waitSeconds} seconds and try again.`,
          retryAfterSeconds: waitSeconds,
        });
        return;
      }
      res.status(401).json({ error: 'Invalid email address or password.' });
      return;
    }

    dbRepo.clearLoginFailure(ip);
    dbRepo.clearLoginFailure(emailKey);
    const mfaVerified = !stored.mfaEnabled;
    const session = entDb.createUserSession(stored.id, mfaVerified);
    helpers.appendAudit('auth.login', stored.role, stored.email);

    res.json({
      token: session.token,
      mfaChallengeRequired: !mfaVerified,
      user: {
        id: stored.id,
        email: stored.email,
        fullName: stored.fullName,
        phone: stored.phone,
        postcode: stored.postcode,
        role: stored.role,
        instructorId: stored.instructorId,
        mfaEnabled: stored.mfaEnabled,
        mfaVerified,
      },
    });
  });

  app.post('/api/auth/logout', (req, res) => {
    const token = helpers.extractBearerToken(req);
    if (token) entDb.deleteUserSession(token);
    res.json({ loggedOut: true });
  });

  app.post('/api/auth/mfa/enroll', (req, res) => {
    const sess = requireAuthenticatedUser(req, res);
    if (!sess) return;
    if (sess.kind !== 'user') {
      res.status(400).json({ error: 'Create or sign in with an individual user account before enrolling TOTP MFA.' });
      return;
    }
    const secret = generateBase32Secret();
    entDb.saveUserTotpSecret(sess.user.id, secret, false);
    const otpauthUri = buildOtpAuthUri(sess.user.email, secret);
    helpers.appendAudit('auth.mfa_enroll_started', sess.user.role, sess.user.email);
    res.json({ secret, otpauthUri });
  });

  app.post('/api/auth/mfa/verify', authLimiter, (req, res) => {
    const sess = resolveSession(req);
    if (!sess || sess.kind !== 'user') {
      res.status(401).json({ error: 'Sign in with an individual user account first.' });
      return;
    }
    const mfaKey = `mfa:${sess.user.id}`;
    const mfaCooldown = getRemainingCooldownSeconds(dbRepo, mfaKey);
    if (mfaCooldown > 0) {
      res.setHeader('Retry-After', String(mfaCooldown));
      res.status(429).json({
        error: 'Too many invalid authenticator attempts. Please wait 15 minutes and try again.',
        retryAfterSeconds: mfaCooldown,
      });
      return;
    }
    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    const stored = entDb.getUserById(sess.user.id);
    if (!stored || !stored.totpSecret) {
      res.status(400).json({ error: 'Start MFA enrollment before verifying a code.' });
      return;
    }
    if (!verifyTotpCode(stored.totpSecret, code)) {
      const failResult = recordThrottledFailure(dbRepo, mfaKey, {
        shortCooldownAttempts: 0,
        maxAttempts: LOCKOUT_MAX_ATTEMPTS,
        lockoutMs: LOCKOUT_DURATION_MS,
      });
      if (failResult.isFullLockout) {
        helpers.appendAudit('auth.mfa_locked', stored.role, stored.email);
      }
      res.status(401).json({ error: 'Invalid 6-digit authenticator code.' });
      return;
    }
    dbRepo.clearLoginFailure(mfaKey);
    entDb.saveUserTotpSecret(stored.id, stored.totpSecret, true);
    entDb.markSessionMfaVerified(sess.token);
    helpers.appendAudit('auth.mfa_verified', stored.role, stored.email);
    res.json({
      verified: true,
      user: {
        ...sess.user,
        mfaEnabled: true,
        mfaVerified: true,
      },
    });
  });

  // --- 2. Customer / Learners Portal (Scoped Strictly to Own Email) ---
  app.get('/api/customer/portal', (req, res) => {
    const sess = requireAuthenticatedUser(req, res);
    if (!sess) return;
    const email = sess.user.email.toLowerCase();
    const bookings = dbRepo.listBookings(200).filter((b) => b.email.toLowerCase() === email);
    const students = dbRepo.getCollection<Student[]>('students', []);
    const myStudents = students.filter((s) => s.email.toLowerCase() === email);
    const myStudentIds = new Set(myStudents.map((s) => s.id));
    const bookingIds = new Set(bookings.map((b) => b.id));
    const lessons = dbRepo
      .getCollection<LessonSlot[]>('lessons', [])
      .filter((l) => myStudentIds.has(l.studentId));
    const financialReceipts = dbRepo
      .getCollection<FinancialEntry[]>('finances', [])
      .filter(
        (f) =>
          f.type === 'Income' &&
          ((f.studentId && myStudentIds.has(f.studentId)) || bookingIds.has(f.reference))
      );
    const instructors = dbRepo.getCollection<Instructor[]>('instructors', INITIAL_INSTRUCTORS).map((i) => ({
      id: i.id,
      name: i.name,
      vehicle: i.vehicle,
      transmission: i.transmission,
      grade: i.grade,
    }));
    const refundRequests = entDb.listRefundRequests(email);
    const receiptDispatches = entDb.listReceiptDispatches(email);

    const hoursBookedFromProfiles = myStudents.reduce((sum, s) => sum + (s.hoursBooked || 0), 0);
    const hoursBookedFromBookings = bookings
      .filter((b) => b.status !== 'cancelled')
      .reduce((sum, b) => sum + (b.hours || 0), 0);
    const hoursBooked =
      hoursBookedFromProfiles > 0
        ? Math.max(hoursBookedFromProfiles, hoursBookedFromBookings)
        : hoursBookedFromBookings;
    const hoursCompleted = myStudents.reduce((sum, s) => sum + (s.hoursCompleted || 0), 0);
    const hoursRemaining = Number(Math.max(0, hoursBooked - hoursCompleted).toFixed(1));
    const completedLessons = lessons.filter((l) => l.status === 'Completed');
    const lessonsTakenCount =
      completedLessons.length > 0
        ? completedLessons.length
        : hoursCompleted > 0
          ? Math.max(1, Math.round(hoursCompleted / 2))
          : 0;
    const paidBookingsTotal = bookings
      .filter((b) => b.status === 'paid' || b.status === 'confirmed' || b.status === 'completed')
      .reduce((sum, b) => sum + b.amountPence / 100, 0);
    const paidProfilesTotal = myStudents.reduce((sum, s) => sum + (s.amountPaid || 0), 0);
    const totalPaidGbp = Number(Math.max(paidBookingsTotal, paidProfilesTotal).toFixed(2));
    const cancelledCount = bookings.filter((b) => b.status === 'cancelled').length;
    const refundedCount = refundRequests.filter((r) => r.status === 'approved_refund').length;
    const creditApprovedCount = refundRequests.filter((r) => r.status === 'approved_credit').length;
    const pendingRefundCount = refundRequests.filter((r) => r.status === 'pending_review').length;

    res.json({
      user: sess.user,
      bookings,
      learnerProfiles: myStudents,
      lessons,
      financialReceipts,
      instructors,
      refundRequests,
      receiptDispatches,
      summary: {
        hoursBooked,
        hoursCompleted,
        hoursRemaining,
        lessonsTakenCount,
        totalPaidGbp,
        cancelledCount,
        refundedCount,
        creditApprovedCount,
        pendingRefundCount,
      },
    });
  });

  app.post('/api/customer/receipts/:bookingId/email', async (req, res) => {
    const sess = requireAuthenticatedUser(req, res);
    if (!sess) return;
    const booking = dbRepo.getBookingById(req.params.bookingId);
    if (!booking) {
      res.status(404).json({ error: 'Booking receipt reference not found.' });
      return;
    }
    const isAdmin = sess.user.role === 'owner' || sess.user.role === 'admin';
    if (!isAdmin && booking.email.toLowerCase() !== sess.user.email.toLowerCase()) {
      res.status(403).json({ error: 'You may only request receipts for your own bookings.' });
      return;
    }

    const esc = (s: string) =>
      s
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    const netGbp = (booking.amountPence / 100).toFixed(2);
    const discountGbp = (booking.discountPence / 100).toFixed(2);
    const cmsSettings = entDb.getCmsState().published || dbRepo.getCollection<SiteSettings>('settings', INITIAL_SITE_SETTINGS);
    const businessEmail = (cmsSettings?.businessEmail || 'ignitedrivingacademyy@gmail.com').trim();
    const subject = `Ignite Driving Academy Receipt — ${booking.id} (£${netGbp})`;
    const receiptHtml = `<!doctype html><html lang="en-GB"><body style="font-family:system-ui,sans-serif;background:#f6f7fb;padding:24px;color:#0f172a;"><div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #cbd5e1;border-radius:12px;overflow:hidden;"><div style="background:#040c2b;color:#ffffff;padding:20px 24px;"><p style="margin:0;font-size:11px;letter-spacing:1.5px;text-transform:uppercase;color:#f2c144;">Official Payment &amp; Booking Receipt</p><h1 style="margin:6px 0 0;font-size:20px;">Mohammed Farukh Khan trading as Ignite Driving Academy</h1><p style="margin:4px 0 0;font-size:12px;color:#cbd5e1;">Coventry (CV1–CV6) · 0786 66 77 66 7 · ${esc(businessEmail)}</p></div><div style="padding:24px;font-size:14px;line-height:1.6;"><p>Hi <strong>${esc(booking.name)}</strong>,</p><p>Thank you for booking with <strong>Mohammed Farukh Khan trading as Ignite Driving Academy</strong> (DVSA-approved tuition starting in Coventry CV1–CV6).</p><table style="width:100%;border-collapse:collapse;margin:16px 0;font-size:13px;"><tr><td style="padding:8px 0;border-bottom:1px solid #e2e8f0;color:#64748b;">Receipt / Booking ID</td><td style="padding:8px 0;border-bottom:1px solid #e2e8f0;font-weight:700;text-align:right;">${esc(booking.id)}</td></tr><tr><td style="padding:8px 0;border-bottom:1px solid #e2e8f0;color:#64748b;">Package</td><td style="padding:8px 0;border-bottom:1px solid #e2e8f0;font-weight:600;text-align:right;">${esc(booking.packageLabel)} (${esc(booking.transmission)})</td></tr><tr><td style="padding:8px 0;border-bottom:1px solid #e2e8f0;color:#64748b;">Total Hours</td><td style="padding:8px 0;border-bottom:1px solid #e2e8f0;text-align:right;">${booking.hours} hours</td></tr><tr><td style="padding:8px 0;border-bottom:1px solid #e2e8f0;color:#64748b;">Pick-Up Postcode</td><td style="padding:8px 0;border-bottom:1px solid #e2e8f0;text-align:right;">${esc(booking.postcode)} (Coventry CV1–CV6)</td></tr><tr><td style="padding:8px 0;border-bottom:1px solid #e2e8f0;color:#64748b;">Student Discount</td><td style="padding:8px 0;border-bottom:1px solid #e2e8f0;text-align:right;">-£${discountGbp}</td></tr><tr><td style="padding:8px 0;border-bottom:1px solid #e2e8f0;color:#64748b;">Status</td><td style="padding:8px 0;border-bottom:1px solid #e2e8f0;font-weight:700;text-align:right;text-transform:uppercase;">${esc(booking.status)}</td></tr><tr><td style="padding:10px 0;font-weight:700;">Total Amount</td><td style="padding:10px 0;font-weight:800;font-size:16px;text-align:right;">£${netGbp}</td></tr></table><p style="font-size:12px;color:#475569;margin-bottom:8px;"><strong>Bank Transfer Security:</strong> Bank transfer details are sent securely on WhatsApp or email once your lesson slot is confirmed (never published publicly).</p><p style="font-size:12px;color:#475569;"><strong>14-Day Refund Guarantee:</strong> Full refund within 14 days of purchase on unused lessons. <strong>24h Cancellation Notice:</strong> Call or WhatsApp 0786 66 77 66 7 at least 24 hours before your lesson start time.</p></div></div></body></html>`;

    let deliveryMode: 'resend' | 'stored_receipt_copy' = 'stored_receipt_copy';
    const resendKey = process.env.RESEND_API_KEY?.trim();
    if (resendKey) {
      try {
        const mailRes = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${resendKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: process.env.RECEIPT_FROM_EMAIL?.trim() || 'receipts@ignitedrivingacademy.com',
            to: [booking.email],
            subject,
            html: receiptHtml,
          }),
        });
        if (mailRes.ok) {
          deliveryMode = 'resend';
        }
      } catch {
        // Fallback to stored official digital receipt copy when outbound mail relay is offline
      }
    }

    const dispatch = entDb.insertReceiptDispatch({
      bookingId: booking.id,
      recipientEmail: booking.email,
      deliveryMode,
      subject,
    });
    helpers.appendAudit('receipt.email_dispatched', sess.user.role, `${booking.id} (${deliveryMode})`);
    res.json({
      dispatched: true,
      dispatch,
      receiptHtml,
    });
  });

  app.post('/api/customer/refund-requests', (req, res) => {
    const sess = requireAuthenticatedUser(req, res);
    if (!sess) return;
    const parsed = refundRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid request payload.' });
      return;
    }
    const booking = dbRepo.getBookingById(parsed.data.bookingId);
    if (!booking) {
      res.status(404).json({ error: 'Booking reference not found.' });
      return;
    }
    const isAdmin = sess.user.role === 'owner' || sess.user.role === 'admin';
    if (!isAdmin && booking.email.toLowerCase() !== sess.user.email.toLowerCase()) {
      res.status(403).json({ error: 'You may only submit requests for your own bookings.' });
      return;
    }
    if (parsed.data.requestType === '14_day_unused_refund') {
      const daysSince = (Date.now() - new Date(booking.createdAt).getTime()) / 86_400_000;
      if (daysSince > 14) {
        res.status(400).json({
          error: '14-day full refund window applies within 14 days of purchase for unused lessons.',
        });
        return;
      }
    }
    const record = entDb.insertRefundRequest({
      bookingId: booking.id,
      userEmail: booking.email,
      requestType: parsed.data.requestType,
      reason: helpers.cleanText(parsed.data.reason, 480),
    });
    helpers.appendAudit('refund_request.created', sess.user.role, `${record.id} (${booking.id})`);
    res.status(201).json({ request: record });
  });

  app.get('/api/customer/gdpr-export', (req, res) => {
    const sess = requireAuthenticatedUser(req, res);
    if (!sess) return;
    const email = sess.user.email.toLowerCase();
    const payload = {
      exportedAt: new Date().toISOString(),
      controller: 'Ignite Driving Academy (Coventry, UK)',
      profile: sess.user,
      bookings: dbRepo.listBookings(200).filter((b) => b.email.toLowerCase() === email),
      learnerRecords: dbRepo
        .getCollection<Student[]>('students', [])
        .filter((s) => s.email.toLowerCase() === email),
      refundRequests: entDb.listRefundRequests(email),
    };
    res.setHeader('Content-Disposition', 'attachment; filename="ignite-gdpr-data-export.json"');
    res.json(payload);
  });

  // --- 3. Role-Scoped Staff Workspace & Anti-Double-Booking Diary ---
  app.get('/api/staff/workspace', (req, res) => {
    const sess = requireRoles(req, res, ['owner', 'admin', 'instructor']);
    if (!sess) return;

    const full = dbRepo.getFullWorkspaceData();
    if (sess.user.role === 'instructor' && sess.user.instructorId) {
      const instId = sess.user.instructorId;
      const scopedStudents = full.students.filter((s) => s.instructorId === instId);
      const scopedLessons = full.lessons.filter((l) => l.instructorId === instId);
      const scopedFinances = full.finances.filter((f) => f.instructorId === instId);
      const scopedInstructors = full.instructors.filter((i) => i.id === instId);
      res.json({
        ...full,
        roleScope: 'instructor',
        instructors: scopedInstructors,
        students: scopedStudents,
        lessons: scopedLessons,
        finances: scopedFinances,
        bookings: [],
        checklist: [],
      });
      return;
    }

    res.json({ ...full, roleScope: sess.user.role });
  });

  function loadSchedulingConfig(): SchedulingConfig {
    const raw = dbRepo.getCollection<Partial<SchedulingConfig>>('scheduling_config', DEFAULT_SCHEDULING_CONFIG);
    return normalizeSchedulingConfig(raw);
  }

  function saveSchedulingConfig(next: SchedulingConfig): SchedulingConfig {
    const normalized = normalizeSchedulingConfig(next);
    dbRepo.saveCollection('scheduling_config', normalized);
    return normalized;
  }

  // Public read of scheduling policy (working hours, rolling 7-day start date, blocked dates)
  app.get('/api/scheduling/config', (_req, res) => {
    const config = loadSchedulingConfig();
    const todayUk = getTodayUkDate();
    const standardBookingStartsDate = addCalendarDays(todayUk, config.advanceNoticeDays);
    const openShortNoticeDates = Array.from(
      new Set(
        config.slotOverrides
          .filter((o) => o.mode === 'open' && o.date >= todayUk && o.date < standardBookingStartsDate)
          .map((o) => o.date)
      )
    ).sort();
    const hasShortNoticeRelease = openShortNoticeDates.length > 0;
    res.json({
      todayUk,
      standardBookingStartsDate,
      earliestStartTime: config.earliestStartTime,
      latestFinishTime: config.latestFinishTime,
      advanceNoticeDays: config.advanceNoticeDays,
      autoReleaseShortNoticeEmptySlots: config.autoReleaseShortNoticeEmptySlots,
      showPreferredTimeSlot: config.showPreferredTimeSlot,
      hasShortNoticeRelease,
      openShortNoticeDates,
      blockedDates: config.blockedDates,
      slotOverrides: config.slotOverrides.map((o) => ({
        id: o.id,
        instructorId: o.instructorId,
        date: o.date,
        time: o.time,
        durationHours: o.durationHours,
        mode: o.mode,
      })),
      updatedAt: config.updatedAt,
    });
  });

  // Admin/Owner update for working hours & 7-day rolling advance rule
  app.put('/api/scheduling/config', (req, res) => {
    const sess = requireRoles(req, res, ['owner', 'admin']);
    if (!sess) return;
    const parsed = schedulingConfigPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid scheduling rules.' });
      return;
    }

    const current = loadSchedulingConfig();
    const nextEarliest = parsed.data.earliestStartTime ?? current.earliestStartTime;
    const nextLatest = parsed.data.latestFinishTime ?? current.latestFinishTime;
    if (parseTimeMinutes(nextEarliest) >= parseTimeMinutes(nextLatest) - 60) {
      res.status(400).json({ error: 'Latest finish time must be at least 1 hour after earliest start time.' });
      return;
    }

    const updated = saveSchedulingConfig({
      ...current,
      earliestStartTime: nextEarliest,
      latestFinishTime: nextLatest,
      advanceNoticeDays: parsed.data.advanceNoticeDays ?? current.advanceNoticeDays,
      autoReleaseShortNoticeEmptySlots:
        parsed.data.autoReleaseShortNoticeEmptySlots ?? current.autoReleaseShortNoticeEmptySlots,
      showPreferredTimeSlot:
        parsed.data.showPreferredTimeSlot ?? current.showPreferredTimeSlot,
      updatedAt: new Date().toISOString(),
      updatedBy: sess.user.email,
    });
    helpers.appendAudit(
      'scheduling.config_updated',
      sess.user.role,
      `hours ${updated.earliestStartTime}-${updated.latestFinishTime} · notice ${updated.advanceNoticeDays}d · autoShort=${updated.autoReleaseShortNoticeEmptySlots} · showTimeSlot=${updated.showPreferredTimeSlot}`
    );
    const todayUk = getTodayUkDate();
    res.json({
      todayUk,
      standardBookingStartsDate: addCalendarDays(todayUk, updated.advanceNoticeDays),
      config: updated,
    });
  });

  app.post('/api/diary/blocked-dates', (req, res) => {
    const sess = requireRoles(req, res, ['owner', 'admin', 'instructor']);
    if (!sess) return;
    const parsed = blockedDateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid date.' });
      return;
    }
    const current = loadSchedulingConfig();
    if (!current.blockedDates.includes(parsed.data.date)) {
      const updated = saveSchedulingConfig({
        ...current,
        blockedDates: [...current.blockedDates, parsed.data.date].sort(),
        updatedAt: new Date().toISOString(),
        updatedBy: sess.user.email,
      });
      helpers.appendAudit('diary.date_blocked', sess.user.role, parsed.data.date);
      res.status(201).json({ blockedDates: updated.blockedDates });
      return;
    }
    res.json({ blockedDates: current.blockedDates });
  });

  app.delete('/api/diary/blocked-dates/:date', (req, res) => {
    const sess = requireRoles(req, res, ['owner', 'admin', 'instructor']);
    if (!sess) return;
    const date = req.params.date;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      res.status(400).json({ error: 'Use YYYY-MM-DD format.' });
      return;
    }
    const current = loadSchedulingConfig();
    const updated = saveSchedulingConfig({
      ...current,
      blockedDates: current.blockedDates.filter((d) => d !== date),
      updatedAt: new Date().toISOString(),
      updatedBy: sess.user.email,
    });
    helpers.appendAudit('diary.date_unblocked', sess.user.role, date);
    res.json({ blockedDates: updated.blockedDates });
  });

  app.post('/api/diary/slot-overrides', async (req, res) => {
    const sess = requireRoles(req, res, ['owner', 'admin', 'instructor']);
    if (!sess) return;
    const parsed = slotOverrideSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid slot override.' });
      return;
    }

    const { instructorId, date, time, durationHours, mode, note } = parsed.data;
    if (sess.user.role === 'instructor' && sess.user.instructorId && instructorId !== sess.user.instructorId) {
      res.status(403).json({ error: 'Instructors may only manage overrides in their own diary.' });
      return;
    }

    const current = loadSchedulingConfig();
    // If releasing an empty slot within 7 days, ensure it does not overlap an existing lesson
    if (mode === 'open') {
      const lessons = dbRepo.getCollection<LessonSlot[]>('lessons', []);
      const startMins = parseTimeMinutes(time);
      const endMins = startMins + Math.round(durationHours * 60);
      const overlaps = lessons.find((l) => {
        if (l.instructorId !== instructorId || l.date !== date || l.status === 'Cancelled') return false;
        const lStart = parseTimeMinutes(l.time);
        const lEnd = lStart + Math.round(l.durationHours * 60);
        return startMins < lEnd && lStart < endMins;
      });
      if (overlaps) {
        res.status(409).json({
          error: `Cannot release ${time} on ${date}: overlaps an existing ${overlaps.time} entry (${overlaps.durationHours}h).`,
        });
        return;
      }
    }

    const cleanOverride: SlotOverrideRecord = {
      id: `ovr-${crypto.randomBytes(4).toString('hex')}`,
      instructorId,
      date,
      time,
      durationHours,
      mode,
      ...(note ? { note: helpers.cleanText(note, 150) } : {}),
      createdBy: sess.user.email,
      createdAt: new Date().toISOString(),
    };
    const deduped = current.slotOverrides.filter(
      (o) => !(o.instructorId === instructorId && o.date === date && o.time === time)
    );
    const updated = saveSchedulingConfig({
      ...current,
      slotOverrides: [...deduped, cleanOverride].sort((a, b) =>
        a.date === b.date ? a.time.localeCompare(b.time) : a.date.localeCompare(b.date)
      ),
      updatedAt: new Date().toISOString(),
      updatedBy: sess.user.email,
    });
    helpers.appendAudit(
      mode === 'open' ? 'diary.slot_released' : 'diary.slot_closed',
      sess.user.role,
      `${instructorId} ${date} ${time} (${durationHours}h)`
    );
    res.status(201).json({ override: cleanOverride, slotOverrides: updated.slotOverrides });
  });

  app.delete('/api/diary/slot-overrides/:id', (req, res) => {
    const sess = requireRoles(req, res, ['owner', 'admin', 'instructor']);
    if (!sess) return;
    const current = loadSchedulingConfig();
    const existing = current.slotOverrides.find((o) => o.id === req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Slot override not found.' });
      return;
    }
    if (sess.user.role === 'instructor' && sess.user.instructorId && existing.instructorId !== sess.user.instructorId) {
      res.status(403).json({ error: 'Instructors may only remove overrides in their own diary.' });
      return;
    }
    const updated = saveSchedulingConfig({
      ...current,
      slotOverrides: current.slotOverrides.filter((o) => o.id !== req.params.id),
      updatedAt: new Date().toISOString(),
      updatedBy: sess.user.email,
    });
    helpers.appendAudit('diary.slot_override_removed', sess.user.role, `${existing.date} ${existing.time}`);
    res.json({ ok: true, slotOverrides: updated.slotOverrides });
  });

  // Public travel-time estimate preview for checkout & booking portal (no secrets exposed)
  app.post('/api/scheduling/estimate', async (req, res) => {
    const parsed = schedulingEstimateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Enter a valid date, time, address, and CV1–CV6 postcode.' });
      return;
    }

    const { date, time, durationHours, pickupAddress, transmission, instructorId } = parsed.data;
    const postcode = normalizeUkPostcode(parsed.data.postcode);
    const config = loadSchedulingConfig();
    const instructors = dbRepo.getCollection<Instructor[]>('instructors', INITIAL_INSTRUCTORS);
    const lessons = dbRepo.getCollection<LessonSlot[]>('lessons', []);

    const eligibleInstructors = instructors.filter((inst) => {
      if (instructorId && inst.id !== instructorId) return false;
      if (
        transmission &&
        transmission !== 'Intensive' &&
        !inst.transmission.toLowerCase().includes(transmission.toLowerCase())
      ) {
        return false;
      }
      return inst.status !== 'Suspended' && inst.status !== 'Paused';
    });

    if (eligibleInstructors.length === 0) {
      res.status(404).json({ error: 'No matching instructor available for that transmission.' });
      return;
    }

    let firstWindowRejection = null;
    let firstConflictEvaluation = null;
    for (const inst of eligibleInstructors) {
      const windowCheck = evaluateBookingWindow({
        config,
        instructorId: inst.id,
        date,
        time,
        durationHours,
      });
      if (!windowCheck.allowed) {
        if (!firstWindowRejection) {
          firstWindowRejection = { instructorId: inst.id, instructorName: inst.name, windowCheck };
        }
        continue;
      }

      const evaluation = await evaluateSmartSlot({
        lessons,
        instructorId: inst.id,
        date,
        time,
        durationHours,
        pickupAddress: helpers.cleanText(pickupAddress, 150),
        pickupPostcode: postcode,
      });
      if (evaluation.available) {
        res.json({
          available: true,
          instructorId: inst.id,
          instructorName: inst.name,
          safetyAllowanceMinutes: SAFETY_ALLOWANCE_MINUTES,
          availabilityType: windowCheck.availabilityType,
          withinSevenDayWindow: windowCheck.withinAdvanceWindow,
          standardBookingStartsDate: windowCheck.standardBookingStartsDate,
          workingHours: {
            earliestStartTime: config.earliestStartTime,
            latestFinishTime: config.latestFinishTime,
            latestStartTime: windowCheck.latestStartTime,
          },
          windowCheck,
          evaluation,
        });
        return;
      }
      if (!firstConflictEvaluation) {
        firstConflictEvaluation = { instructorId: inst.id, instructorName: inst.name, windowCheck, evaluation };
      }
    }

    if (!firstConflictEvaluation && firstWindowRejection) {
      res.status(200).json({
        available: false,
        instructorId: firstWindowRejection.instructorId,
        instructorName: firstWindowRejection.instructorName,
        safetyAllowanceMinutes: SAFETY_ALLOWANCE_MINUTES,
        availabilityType: 'blocked',
        withinSevenDayWindow: firstWindowRejection.windowCheck.withinAdvanceWindow,
        standardBookingStartsDate: firstWindowRejection.windowCheck.standardBookingStartsDate,
        workingHours: {
          earliestStartTime: config.earliestStartTime,
          latestFinishTime: config.latestFinishTime,
          latestStartTime: firstWindowRejection.windowCheck.latestStartTime,
        },
        windowCheck: firstWindowRejection.windowCheck,
        evaluation: {
          available: false,
          conflict: {
            type: firstWindowRejection.windowCheck.blockCode || 'booking_window_blocked',
            message: firstWindowRejection.windowCheck.reason || 'This date/time is not open for online booking.',
          },
        },
      });
      return;
    }

    const status = firstConflictEvaluation?.evaluation.conflict?.type === 'travel_api_unavailable' ? 503 : 200;
    res.status(status).json({
      available: false,
      instructorId: firstConflictEvaluation?.instructorId,
      instructorName: firstConflictEvaluation?.instructorName,
      safetyAllowanceMinutes: SAFETY_ALLOWANCE_MINUTES,
      withinSevenDayWindow: firstConflictEvaluation?.windowCheck.withinAdvanceWindow ?? false,
      standardBookingStartsDate: firstConflictEvaluation?.windowCheck.standardBookingStartsDate,
      workingHours: {
        earliestStartTime: config.earliestStartTime,
        latestFinishTime: config.latestFinishTime,
      },
      windowCheck: firstConflictEvaluation?.windowCheck,
      evaluation: firstConflictEvaluation?.evaluation,
    });
  });

  app.get('/api/diary/availability', async (req, res) => {
    const config = loadSchedulingConfig();
    const todayUk = getTodayUkDate();
    const standardBookingStartsDate = addCalendarDays(todayUk, config.advanceNoticeDays);
    const date = typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
      ? req.query.date
      : standardBookingStartsDate;
    const durationHours = Math.min(4, Math.max(1, Number(req.query.hours || 2)));
    const transmissionFilter = typeof req.query.transmission === 'string' ? req.query.transmission : '';
    const requestedPostcodeRaw = typeof req.query.postcode === 'string' ? req.query.postcode.trim() : '';
    const requestedAddressRaw = typeof req.query.address === 'string' ? helpers.cleanText(req.query.address, 140) : '';
    const filterInstructorId = typeof req.query.instructorId === 'string' ? req.query.instructorId.trim() : '';

    const normalizedPostcode =
      requestedPostcodeRaw && /^CV[1-6](?:\s?\d[A-Z]{2})?$/i.test(requestedPostcodeRaw)
        ? normalizeUkPostcode(requestedPostcodeRaw)
        : 'CV1 2GT';

    const instructors = dbRepo.getCollection<Instructor[]>('instructors', INITIAL_INSTRUCTORS);
    const lessons = dbRepo.getCollection<LessonSlot[]>('lessons', []);

    // Dynamic 30-minute candidate grid strictly inside working hours (09:00–19:00 default)
    // and tailored to lesson duration so lessons never finish after closing time!
    const candidateTimes = buildCandidateStartTimes(config, durationHours, 30);

    const slots: Array<{
      instructorId: string;
      instructorName: string;
      vehicle: string;
      date: string;
      time: string;
      endTime: string;
      durationHours: number;
      timezone: 'Europe/London';
      availabilityType: 'standard' | 'short_notice_gap' | 'instructor_released';
      withinSevenDayWindow: boolean;
      daysAhead: number;
      travelEstimatedMinutes: number | null;
      safetyAllowanceMinutes: number;
      requiredBufferMinutes: number | null;
      travelSource: string | null;
      trafficAware: boolean;
    }> = [];

    const blockedSlots: Array<{
      instructorId: string;
      instructorName: string;
      time: string;
      reason: string;
      conflictType: string;
      earliestAvailableTime?: string;
      requiredBufferMinutes: number;
    }> = [];

    let dateBlockedReason: string | null = null;
    let withinWindowReason: string | null = null;
    for (const inst of instructors) {
      if (filterInstructorId && inst.id !== filterInstructorId) continue;
      if (inst.status === 'Suspended' || inst.status === 'Paused') continue;
      if (
        transmissionFilter &&
        transmissionFilter !== 'Intensive' &&
        !inst.transmission.toLowerCase().includes(transmissionFilter.toLowerCase())
      ) {
        continue;
      }
      for (const time of candidateTimes) {
        const windowCheck = evaluateBookingWindow({
          config,
          instructorId: inst.id,
          date,
          time,
          durationHours,
          todayUk,
        });
        if (!windowCheck.allowed) {
          if (windowCheck.blockCode === 'blocked_date' || windowCheck.blockCode === 'past_date') {
            dateBlockedReason = windowCheck.reason || 'This date is unavailable for booking.';
          } else if (windowCheck.blockCode === 'within_7_day_window') {
            withinWindowReason = windowCheck.reason || null;
          }
          blockedSlots.push({
            instructorId: inst.id,
            instructorName: inst.name,
            time,
            reason: windowCheck.reason || 'Slot unavailable.',
            conflictType: windowCheck.blockCode || 'booking_window_blocked',
            requiredBufferMinutes: 0,
          });
          continue;
        }

        const evalResult = await evaluateSmartSlot({
          lessons,
          instructorId: inst.id,
          date,
          time,
          durationHours,
          pickupAddress: requestedAddressRaw,
          pickupPostcode: normalizedPostcode,
        });
        if (evalResult.available) {
          const relevantJourney = evalResult.beforeJourney || evalResult.afterJourney;
          slots.push({
            instructorId: inst.id,
            instructorName: inst.name,
            vehicle: inst.vehicle,
            date,
            time,
            endTime: evalResult.endTime,
            durationHours,
            timezone: 'Europe/London',
            availabilityType: windowCheck.availabilityType as 'standard' | 'short_notice_gap' | 'instructor_released',
            withinSevenDayWindow: windowCheck.withinAdvanceWindow,
            daysAhead: windowCheck.daysAhead,
            travelEstimatedMinutes: relevantJourney ? relevantJourney.estimatedMinutes : null,
            safetyAllowanceMinutes: SAFETY_ALLOWANCE_MINUTES,
            requiredBufferMinutes: relevantJourney ? relevantJourney.requiredBufferMinutes : null,
            travelSource: relevantJourney ? relevantJourney.source : null,
            trafficAware: Boolean(relevantJourney?.trafficAware),
          });
        } else if (evalResult.conflict) {
          blockedSlots.push({
            instructorId: inst.id,
            instructorName: inst.name,
            time,
            reason: evalResult.conflict.message,
            conflictType: evalResult.conflict.type,
            earliestAvailableTime: evalResult.conflict.earliestAvailableTime,
            requiredBufferMinutes:
              evalResult.requiredBufferBeforeMinutes || evalResult.requiredBufferAfterMinutes || 0,
          });
        }
      }
    }

    const openShortNoticeDates = Array.from(
      new Set(
        config.slotOverrides
          .filter((o) => o.mode === 'open' && o.date >= todayUk && o.date < standardBookingStartsDate)
          .map((o) => o.date)
      )
    ).sort();
    const hasShortNoticeRelease = openShortNoticeDates.length > 0;
    const effectiveBlockedReason =
      dateBlockedReason || (slots.length === 0 ? withinWindowReason : null);

    res.json({
      date,
      todayUk,
      standardBookingStartsDate,
      advanceNoticeDays: config.advanceNoticeDays,
      autoReleaseShortNoticeEmptySlots: config.autoReleaseShortNoticeEmptySlots,
      showPreferredTimeSlot: config.showPreferredTimeSlot,
      hasShortNoticeRelease,
      openShortNoticeDates,
      workingHours: {
        earliestStartTime: config.earliestStartTime,
        latestFinishTime: config.latestFinishTime,
      },
      dateBlocked: Boolean(effectiveBlockedReason),
      dateBlockedReason: effectiveBlockedReason,
      postcode: normalizedPostcode,
      timezone: 'Europe/London',
      safetyAllowanceMinutes: SAFETY_ALLOWANCE_MINUTES,
      liveMapsConfigured: Boolean((process.env.GOOGLE_MAPS_API_KEY || '').trim()),
      slots,
      blockedSlots,
    });
  });

  app.get('/api/diary/smart-schedule', async (req, res) => {
    const sess = requireRoles(req, res, ['owner', 'admin', 'instructor']);
    if (!sess) return;

    const date = typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
      ? req.query.date
      : new Date().toISOString().slice(0, 10);
    const requestedInstructorId = typeof req.query.instructorId === 'string' ? req.query.instructorId.trim() : '';

    const instructors = dbRepo.getCollection<Instructor[]>('instructors', INITIAL_INSTRUCTORS);
    const students = dbRepo.getCollection<Student[]>('students', []);
    const lessons = dbRepo.getCollection<LessonSlot[]>('lessons', []);
    const studentNames = new Map(students.map((s) => [s.id, s.name]));

    const targetInstructors = instructors.filter((inst) => {
      if (sess.user.role === 'instructor' && sess.user.instructorId) {
        return inst.id === sess.user.instructorId;
      }
      if (requestedInstructorId && requestedInstructorId !== 'all') {
        return inst.id === requestedInstructorId;
      }
      return true;
    });

    const reports = [];
    for (const inst of targetInstructors) {
      const report = await analyzeInstructorDaySchedule({
        lessons,
        instructorId: inst.id,
        date,
        studentNames,
      });
      const dayEntries = lessons
        .filter((l) => l.instructorId === inst.id && l.date === date)
        .sort((a, b) => parseTimeMinutes(a.time) - parseTimeMinutes(b.time));
      reports.push({
        instructorId: inst.id,
        instructorName: inst.name,
        vehicle: inst.vehicle,
        date,
        lessonCount: dayEntries.filter((l) => l.status !== 'Cancelled' && l.entryType !== 'block' && l.entryType !== 'break').length,
        blockCount: dayEntries.filter((l) => l.status !== 'Cancelled' && (l.entryType === 'block' || l.entryType === 'break')).length,
        ...report,
      });
    }

    res.json({
      date,
      safetyAllowanceMinutes: SAFETY_ALLOWANCE_MINUTES,
      liveMapsConfigured: Boolean((process.env.GOOGLE_MAPS_API_KEY || '').trim()),
      suggestedTrafficMessage: SUGGESTED_TRAFFIC_DELAY_MESSAGE,
      reports,
    });
  });

  app.post('/api/diary/lessons', async (req, res) => {
    const sess = requireRoles(req, res, ['owner', 'admin', 'instructor']);
    if (!sess) return;
    const parsed = diarySlotSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid diary lesson details.' });
      return;
    }

    const {
      instructorId,
      date,
      time,
      durationHours,
      studentId,
      pickupAddress,
      dropoffAddress,
      dropoffPostcode,
      entryType,
      transmission,
      focusTopic,
      overrideUnverified,
      overrideAvailability,
    } = parsed.data;
    const postcode = normalizeUkPostcode(parsed.data.postcode);
    const cleanDropoffPc = dropoffPostcode ? normalizeUkPostcode(dropoffPostcode) : undefined;
    const isBlockOrBreak = entryType === 'block' || entryType === 'break';

    if (sess.user.role === 'instructor' && sess.user.instructorId && instructorId !== sess.user.instructorId) {
      res.status(403).json({ error: 'Instructors may only create lessons in their own diary.' });
      return;
    }

    if (!isBlockOrBreak) {
      const config = loadSchedulingConfig();
      const windowCheck = evaluateBookingWindow({
        config,
        instructorId,
        date,
        time,
        durationHours,
        allowInstructorOverride: Boolean(overrideAvailability),
      });
      if (!windowCheck.allowed) {
        helpers.appendAudit(
          'diary.availability_rule_blocked',
          sess.user.role,
          `${instructorId} ${date} ${time} (${windowCheck.blockCode})`
        );
        res.status(windowCheck.blockCode === 'outside_working_hours' || windowCheck.blockCode === 'past_date' ? 400 : 409).json({
          error: windowCheck.reason || 'Slot violates working hours or availability rules.',
          windowCheck,
        });
        return;
      }
    }

    const lessons = dbRepo.getCollection<LessonSlot[]>('lessons', []);
    const evaluation = await evaluateSmartSlot({
      lessons,
      instructorId,
      date,
      time,
      durationHours,
      pickupAddress: helpers.cleanText(pickupAddress, 150),
      pickupPostcode: postcode,
      dropoffAddress: dropoffAddress ? helpers.cleanText(dropoffAddress, 150) : undefined,
      dropoffPostcode: cleanDropoffPc,
      allowUnverifiedApiFailure: Boolean(overrideUnverified && (sess.user.role === 'owner' || sess.user.role === 'admin')),
    });

    if (!evaluation.available && evaluation.conflict) {
      const httpStatus = evaluation.conflict.type === 'travel_api_unavailable' ? 503 : 409;
      helpers.appendAudit(
        httpStatus === 503 ? 'diary.travel_api_blocked' : 'diary.conflict_blocked',
        sess.user.role,
        `${instructorId} ${date} ${time} (${evaluation.conflict.type})`
      );
      res.status(httpStatus).json({
        error: evaluation.conflict.message,
        conflictId: evaluation.conflict.relatedLessonId,
        conflict: evaluation.conflict,
        evaluation,
      });
      return;
    }

    const newLesson: LessonSlot = {
      id: `les-${crypto.randomBytes(4).toString('hex')}`,
      date,
      time,
      durationHours,
      studentId,
      instructorId,
      pickupAddress: helpers.cleanText(pickupAddress, 150),
      postcode,
      ...(dropoffAddress ? { dropoffAddress: helpers.cleanText(dropoffAddress, 150) } : {}),
      ...(cleanDropoffPc ? { dropoffPostcode: cleanDropoffPc } : {}),
      entryType: entryType || 'lesson',
      transmission,
      focusTopic: helpers.cleanText(
        focusTopic || (isBlockOrBreak ? (entryType === 'break' ? 'Instructor break' : 'Unavailable / blocked') : 'Structured DVSA coaching'),
        150
      ),
      mockTestDaysAway: null,
      status: 'Scheduled',
      dispatchSent: false,
      ...(evaluation.beforeJourney
        ? {
            travelEstimatedMinutes: evaluation.beforeJourney.estimatedMinutes,
            travelBufferBeforeMinutes: evaluation.beforeJourney.requiredBufferMinutes,
            travelSource: evaluation.beforeJourney.source,
          }
        : {}),
    };
    dbRepo.saveCollection('lessons', [...lessons, newLesson]);
    helpers.appendAudit(
      isBlockOrBreak ? 'diary.block_created' : 'diary.slot_created',
      sess.user.role,
      `${newLesson.id} (${date} ${time}${newLesson.travelBufferBeforeMinutes ? ` · buffer ${newLesson.travelBufferBeforeMinutes}m` : ''})`
    );
    res.status(201).json({ lesson: newLesson, evaluation });
  });

  app.patch('/api/diary/lessons/:id', async (req, res) => {
    const sess = requireRoles(req, res, ['owner', 'admin', 'instructor']);
    if (!sess) return;
    const parsed = diarySlotPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid lesson update.' });
      return;
    }

    const lessons = dbRepo.getCollection<LessonSlot[]>('lessons', []);
    const idx = lessons.findIndex((l) => l.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Lesson slot not found.' });
      return;
    }
    const existing = lessons[idx];
    if (sess.user.role === 'instructor' && sess.user.instructorId && existing.instructorId !== sess.user.instructorId) {
      res.status(403).json({ error: 'Instructors may only edit their own lessons.' });
      return;
    }

    const nextLesson: LessonSlot = {
      ...existing,
      ...(parsed.data.date ? { date: parsed.data.date } : {}),
      ...(parsed.data.time ? { time: parsed.data.time } : {}),
      ...(parsed.data.durationHours !== undefined ? { durationHours: parsed.data.durationHours } : {}),
      ...(parsed.data.pickupAddress ? { pickupAddress: helpers.cleanText(parsed.data.pickupAddress, 150) } : {}),
      ...(parsed.data.postcode ? { postcode: normalizeUkPostcode(parsed.data.postcode) } : {}),
      ...(parsed.data.dropoffAddress !== undefined
        ? { dropoffAddress: helpers.cleanText(parsed.data.dropoffAddress, 150) }
        : {}),
      ...(parsed.data.dropoffPostcode !== undefined
        ? { dropoffPostcode: parsed.data.dropoffPostcode ? normalizeUkPostcode(parsed.data.dropoffPostcode) : undefined }
        : {}),
      ...(parsed.data.focusTopic !== undefined ? { focusTopic: helpers.cleanText(parsed.data.focusTopic, 150) } : {}),
      ...(parsed.data.status ? { status: parsed.data.status } : {}),
      ...(parsed.data.entryType ? { entryType: parsed.data.entryType } : {}),
    };

    const scheduleChanged =
      nextLesson.status !== 'Cancelled' &&
      (nextLesson.date !== existing.date ||
        nextLesson.time !== existing.time ||
        nextLesson.durationHours !== existing.durationHours ||
        nextLesson.pickupAddress !== existing.pickupAddress ||
        nextLesson.postcode !== existing.postcode ||
        nextLesson.dropoffAddress !== existing.dropoffAddress ||
        nextLesson.dropoffPostcode !== existing.dropoffPostcode);

    let evaluation = null;
    if (scheduleChanged) {
      const isBlockOrBreak = nextLesson.entryType === 'block' || nextLesson.entryType === 'break';
      if (!isBlockOrBreak) {
        const config = loadSchedulingConfig();
        const windowCheck = evaluateBookingWindow({
          config,
          instructorId: nextLesson.instructorId,
          date: nextLesson.date,
          time: nextLesson.time,
          durationHours: nextLesson.durationHours,
          allowInstructorOverride: Boolean(parsed.data.overrideAvailability),
        });
        if (!windowCheck.allowed) {
          res.status(windowCheck.blockCode === 'outside_working_hours' || windowCheck.blockCode === 'past_date' ? 400 : 409).json({
            error: windowCheck.reason || 'Updated slot violates working hours or availability rules.',
            windowCheck,
          });
          return;
        }
      }
      evaluation = await evaluateSmartSlot({
        lessons,
        instructorId: nextLesson.instructorId,
        date: nextLesson.date,
        time: nextLesson.time,
        durationHours: nextLesson.durationHours,
        pickupAddress: nextLesson.pickupAddress,
        pickupPostcode: nextLesson.postcode,
        dropoffAddress: nextLesson.dropoffAddress,
        dropoffPostcode: nextLesson.dropoffPostcode,
        excludeLessonId: existing.id,
        allowUnverifiedApiFailure: Boolean(
          parsed.data.overrideUnverified && (sess.user.role === 'owner' || sess.user.role === 'admin')
        ),
      });
      if (!evaluation.available && evaluation.conflict) {
        const httpStatus = evaluation.conflict.type === 'travel_api_unavailable' ? 503 : 409;
        res.status(httpStatus).json({
          error: evaluation.conflict.message,
          conflict: evaluation.conflict,
          evaluation,
        });
        return;
      }
      if (evaluation.beforeJourney) {
        nextLesson.travelEstimatedMinutes = evaluation.beforeJourney.estimatedMinutes;
        nextLesson.travelBufferBeforeMinutes = evaluation.beforeJourney.requiredBufferMinutes;
        nextLesson.travelSource = evaluation.beforeJourney.source;
      }
    }

    const updatedLessons = [...lessons];
    updatedLessons[idx] = nextLesson;
    dbRepo.saveCollection('lessons', updatedLessons);
    helpers.appendAudit(
      nextLesson.status === 'Cancelled' ? 'diary.lesson_cancelled' : 'diary.lesson_updated',
      sess.user.role,
      `${nextLesson.id} (${nextLesson.date} ${nextLesson.time} · ${nextLesson.status})`
    );
    res.json({ lesson: nextLesson, evaluation });
  });

  app.delete('/api/diary/lessons/:id', (req, res) => {
    const sess = requireRoles(req, res, ['owner', 'admin', 'instructor']);
    if (!sess) return;
    const lessons = dbRepo.getCollection<LessonSlot[]>('lessons', []);
    const existing = lessons.find((l) => l.id === req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Lesson slot not found.' });
      return;
    }
    if (sess.user.role === 'instructor' && sess.user.instructorId && existing.instructorId !== sess.user.instructorId) {
      res.status(403).json({ error: 'Instructors may only remove their own slots.' });
      return;
    }
    dbRepo.saveCollection(
      'lessons',
      lessons.filter((l) => l.id !== req.params.id)
    );
    helpers.appendAudit('diary.slot_deleted', sess.user.role, `${existing.id} (${existing.date} ${existing.time})`);
    res.json({ ok: true, deletedId: existing.id });
  });

  app.post('/api/diary/lessons/:id/traffic-delay-alert', (req, res) => {
    const sess = requireRoles(req, res, ['owner', 'admin', 'instructor']);
    if (!sess) return;
    const parsed = trafficDelaySchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid traffic delay alert message.' });
      return;
    }

    const lessons = dbRepo.getCollection<LessonSlot[]>('lessons', []);
    const idx = lessons.findIndex((l) => l.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Lesson slot not found.' });
      return;
    }
    const lesson = lessons[idx];
    if (sess.user.role === 'instructor' && sess.user.instructorId && lesson.instructorId !== sess.user.instructorId) {
      res.status(403).json({ error: 'Instructors may only notify learners for their own lessons.' });
      return;
    }

    const students = dbRepo.getCollection<Student[]>('students', []);
    const student = students.find((s) => s.id === lesson.studentId);
    const messageText = helpers.cleanText(
      parsed.data.message || SUGGESTED_TRAFFIC_DELAY_MESSAGE,
      480
    );
    const sentAt = new Date().toISOString();

    // IMPORTANT: Never auto-cancel or alter the learner's confirmed appointment time!
    const updatedLesson: LessonSlot = {
      ...lesson,
      trafficNoticeSentAt: sentAt,
      trafficNoticeMessage: messageText,
    };
    const nextLessons = [...lessons];
    nextLessons[idx] = updatedLesson;
    dbRepo.saveCollection('lessons', nextLessons);

    const notifications = dbRepo.getCollection<NotificationItem[]>('notifications', []);
    const notif: NotificationItem = {
      id: `notif-${crypto.randomBytes(4).toString('hex')}`,
      category: 'dispatch',
      title: `Traffic Delay Update — ${student?.name || 'Learner'} (${lesson.time})`,
      body: `${messageText}${parsed.data.estimatedDelayMinutes ? ` (Est. delay: ~${parsed.data.estimatedDelayMinutes} min)` : ''}`,
      recipient: `${student?.name || 'Learner'} (${lesson.postcode})`,
      channels: ['web', 'android', 'ios'],
      createdAt: formatMinutesToTime(new Date().getHours() * 60 + new Date().getMinutes()),
      read: false,
    };
    dbRepo.saveCollection('notifications', [notif, ...notifications].slice(0, 60));

    helpers.appendAudit(
      'diary.traffic_delay_notified',
      sess.user.role,
      `${lesson.id} (${lesson.date} ${lesson.time})`
    );

    const rawPhone = (student?.phone || '').replace(/\D/g, '');
    const waDigits = rawPhone.startsWith('0') ? `44${rawPhone.slice(1)}` : rawPhone;
    const whatsappUrl = waDigits
      ? `https://wa.me/${waDigits}?text=${encodeURIComponent(messageText)}`
      : `https://wa.me/?text=${encodeURIComponent(messageText)}`;

    res.json({
      ok: true,
      lesson: updatedLesson,
      message: messageText,
      sentAt,
      whatsappUrl,
      smsUrl: student?.phone ? `sms:${student.phone.replace(/\s+/g, '')}?body=${encodeURIComponent(messageText)}` : null,
    });
  });

  // --- 4. CMS Draft / Publish / Revision History ---
  app.get('/api/cms/published', (_req, res) => {
    const cms = entDb.getCmsState();
    const safePublished = cms.published
      ? {
          ...cms.published,
          bankName: '',
          bankSortCode: '',
          bankAccountNumber: '',
          ...(cms.published.bankTransferEnabled === false ? { bankAccountName: '' } : {}),
        }
      : cms.published;
    res.json({
      published: safePublished,
      version: cms.publishedVersion,
      publishedAt: cms.publishedAt,
    });
  });

  app.get('/api/cms/draft', (req, res) => {
    const sess = requireRoles(req, res, ['owner', 'admin']);
    if (!sess) return;
    const cms = entDb.getCmsState();
    const revisions = entDb.listCmsRevisions(20);
    res.json({ ...cms, revisions });
  });

  app.put('/api/cms/draft', (req, res) => {
    const sess = requireRoles(req, res, ['owner', 'admin']);
    if (!sess) return;
    const nextDraft = req.body?.draft as SiteSettings | undefined;
    if (!nextDraft || typeof nextDraft !== 'object') {
      res.status(400).json({ error: 'Provide a valid CMS settings draft payload.' });
      return;
    }
    entDb.saveCmsDraft(nextDraft);
    helpers.appendAudit('cms.draft_saved', sess.user.role, 'site_settings');
    res.json({ ok: true, hasUnpublishedChanges: entDb.getCmsState().hasUnpublishedChanges });
  });

  app.post('/api/cms/publish', (req, res) => {
    const sess = requireRoles(req, res, ['owner', 'admin']);
    if (!sess) return;
    const note = helpers.cleanText(req.body?.note || 'Published CMS update', 120);
    const draftOverride = req.body?.draft as SiteSettings | undefined;
    const result = entDb.publishCmsDraft(sess.user.fullName || sess.user.email, note, draftOverride);
    helpers.appendAudit('cms.published', sess.user.role, `v${result.version}: ${note}`);
    res.json({ ok: true, ...result, revisions: entDb.listCmsRevisions(20) });
  });

  app.post('/api/cms/rollback', (req, res) => {
    const sess = requireRoles(req, res, ['owner', 'admin']);
    if (!sess) return;
    const version = Number(req.body?.version);
    if (!Number.isInteger(version) || version < 1) {
      res.status(400).json({ error: 'Specify a valid revision version number.' });
      return;
    }
    const result = entDb.rollbackCmsToVersion(version, sess.user.fullName || sess.user.email);
    if (!result) {
      res.status(404).json({ error: `Revision v${version} not found.` });
      return;
    }
    helpers.appendAudit('cms.rollback', sess.user.role, `restored_v${version}_as_v${result.version}`);
    res.json({ ok: true, ...result, revisions: entDb.listCmsRevisions(20) });
  });

  // --- 5. Admin RBAC Provisioning, Refund Approvals & Verified Backups ---
  app.get('/api/admin/users', (req, res) => {
    const sess = requireRoles(req, res, ['owner', 'admin']);
    if (!sess) return;
    res.json({ users: entDb.listUsers() });
  });

  app.post('/api/admin/users', (req, res) => {
    const sess = requireRoles(req, res, ['owner', 'admin']);
    if (!sess) return;
    const parsed = createUserSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid account payload.' });
      return;
    }
    if (entDb.getUserByEmail(parsed.data.email)) {
      res.status(409).json({ error: 'A user with this email already exists.' });
      return;
    }
    const user = entDb.createUser({
      email: parsed.data.email,
      fullName: helpers.cleanText(parsed.data.fullName, 80),
      password: parsed.data.password,
      role: parsed.data.role,
      instructorId: parsed.data.instructorId || null,
    });
    helpers.appendAudit('admin.user_created', sess.user.role, `${user.email} (${user.role})`);
    res.status(201).json({ user });
  });

  app.patch('/api/admin/users/:id/role', (req, res) => {
    const sess = requireRoles(req, res, ['owner']);
    if (!sess) return;
    const role = req.body?.role as UserRole;
    if (!['owner', 'admin', 'instructor', 'customer'].includes(role)) {
      res.status(400).json({ error: 'Invalid role.' });
      return;
    }
    const instructorId = typeof req.body?.instructorId === 'string' ? req.body.instructorId : null;
    entDb.updateUserRole(req.params.id, role, instructorId);
    helpers.appendAudit('admin.role_updated', sess.user.role, `${req.params.id} -> ${role}`);
    res.json({ ok: true });
  });

  app.get('/api/admin/refunds', (req, res) => {
    const sess = requireRoles(req, res, ['owner', 'admin']);
    if (!sess) return;
    res.json({ requests: entDb.listRefundRequests() });
  });

  app.patch('/api/admin/refunds/:id', (req, res) => {
    const sess = requireRoles(req, res, ['owner', 'admin']);
    if (!sess) return;
    const status = req.body?.status;
    if (!['approved_refund', 'approved_credit', 'declined'].includes(status)) {
      res.status(400).json({ error: 'Invalid refund decision.' });
      return;
    }
    entDb.updateRefundRequestStatus(req.params.id, status);
    helpers.appendAudit('refund_request.reviewed', sess.user.role, `${req.params.id} -> ${status}`);
    res.json({ ok: true });
  });

  app.get('/api/admin/backups', (req, res) => {
    const sess = requireRoles(req, res, ['owner', 'admin']);
    if (!sess) return;
    res.json({ backups: entDb.listBackupSnapshots() });
  });

  app.post('/api/admin/backups', (req, res) => {
    const sess = requireRoles(req, res, ['owner', 'admin']);
    if (!sess) return;
    const snapshot = entDb.createVerifiedBackupSnapshot();
    helpers.appendAudit(
      'backup.verified_snapshot',
      sess.user.role,
      `${snapshot.fileName} (${snapshot.integrityStatus})`
    );
    res.status(201).json({ snapshot, backups: entDb.listBackupSnapshots() });
  });

  // --- 5b. Automated 3-Day Payment Policy Reminders (5d / 3d deadline / 48h prior) ---
  app.get('/api/admin/payment-reminders', (req, res) => {
    const sess = requireRoles(req, res, ['owner', 'admin']);
    if (!sess) return;
    const bookings = dbRepo.listBookings(200);
    const provisional = bookings
      .filter((b) => b.status === 'pending')
      .map((b) => {
        const hoursUntil = computeHoursUntilLesson(b.lessonDate);
        const dueStages = hoursUntil !== null ? getDueReminderStages(hoursUntil) : [];
        return {
          bookingId: b.id,
          name: b.name,
          email: b.email,
          lessonDate: b.lessonDate,
          amountGbp: Number((b.amountPence / 100).toFixed(2)),
          hoursUntil: hoursUntil !== null ? Math.round(hoursUntil) : null,
          dueStages,
          sentStages: (['5_days', '3_days_deadline', '48_hours'] as PaymentReminderStage[]).filter((s) =>
            entDb.hasPaymentReminderSent(b.id, s)
          ),
        };
      });
    res.json({
      policy: {
        provisionalUntilPaid: true,
        reminderScheduleHours: [120, 72, 48],
        paymentDeadlineDaysPrior: 3,
        freeCancellationHoursPrior: 24,
      },
      provisionalBookings: provisional,
      dispatches: entDb.listPaymentReminders(100),
    });
  });

  app.post('/api/admin/payment-reminders/run', async (req, res) => {
    const sess = requireRoles(req, res, ['owner', 'admin']);
    if (!sess) return;

    const targetBookingId =
      typeof req.body?.bookingId === 'string' ? helpers.cleanText(req.body.bookingId, 60) : '';
    const forceStage =
      req.body?.forceStage &&
      ['5_days', '3_days_deadline', '48_hours'].includes(String(req.body.forceStage))
        ? (String(req.body.forceStage) as PaymentReminderStage)
        : null;

    const bookings = dbRepo.listBookings(200).filter((b) => b.status === 'pending');
    const filtered = targetBookingId ? bookings.filter((b) => b.id === targetBookingId) : bookings;
    const dispatches: PaymentReminderRecord[] = [];
    const resendKey = process.env.RESEND_API_KEY?.trim();

    const stageLabels: Record<PaymentReminderStage, { title: string; urgency: string }> = {
      '5_days': {
        title: '5-Day Provisional Slot Reminder',
        urgency: 'Your slot is currently provisional and not guaranteed until paid.',
      },
      '3_days_deadline': {
        title: '3-Day Payment Deadline Notice',
        urgency: 'Today is your 3-day payment deadline to confirm and lock your slot.',
      },
      '48_hours': {
        title: '48-Hour Final Payment Reminder',
        urgency:
          'Less than 48 hours remain. Pay now to confirm your lesson (confirmed bookings cancelled 24+ hrs ahead qualify for a full refund or free reschedule).',
      },
    };

    for (const booking of filtered) {
      const hoursUntil = computeHoursUntilLesson(booking.lessonDate);
      let stagesToSend: PaymentReminderStage[] =
        hoursUntil !== null ? getDueReminderStages(hoursUntil) : [];
      if (forceStage && !stagesToSend.includes(forceStage)) {
        stagesToSend = [forceStage];
      }

      for (const stage of stagesToSend) {
        if (entDb.hasPaymentReminderSent(booking.id, stage)) continue;
        const meta = stageLabels[stage];
        const totalGbp = (booking.amountPence / 100).toFixed(2);
        const subject = `${meta.title} — ${booking.id} (£${totalGbp})`;
        const esc = (s: string) =>
          s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        const html = `<!doctype html><html lang="en-GB"><body style="font-family:system-ui,sans-serif;padding:24px;background:#f8fafc;color:#0f172a;"><div style="max-width:580px;margin:0 auto;background:#fff;border:1px solid #cbd5e1;border-radius:12px;overflow:hidden;"><div style="background:#040c2b;color:#fff;padding:18px 22px;"><p style="margin:0;font-size:11px;text-transform:uppercase;color:#f2c144;">Ignite Driving Academy · 3-Day Payment Policy</p><h2 style="margin:6px 0 0;font-size:18px;">${esc(meta.title)}</h2></div><div style="padding:22px;font-size:14px;line-height:1.6;"><p>Hi <strong>${esc(booking.name)}</strong>,</p><p>${esc(meta.urgency)}</p><p><strong>Booking Ref:</strong> ${esc(booking.id)} · <strong>Lesson Date:</strong> ${esc(booking.lessonDate)} · <strong>Amount:</strong> £${totalGbp}</p><p style="font-size:12px;color:#475569;">Reminder cadence: 5 days, 3 days (payment deadline), and 48 hours prior. Confirmed bookings cancelled 24+ hours ahead receive a full refund or free reschedule.</p></div></div></body></html>`;

        let deliveryMode: 'resend' | 'stored_reminder_copy' = 'stored_reminder_copy';
        if (resendKey) {
          try {
            const mailRes = await fetch('https://api.resend.com/emails', {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${resendKey}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                from: process.env.RECEIPT_FROM_EMAIL?.trim() || 'bookings@ignitedrivingacademy.com',
                to: [booking.email],
                subject,
                html,
              }),
            });
            if (mailRes.ok) deliveryMode = 'resend';
          } catch {
            // Retain verified stored reminder copy when mail relay unavailable
          }
        }

        const record = entDb.insertPaymentReminder({
          bookingId: booking.id,
          recipientEmail: booking.email,
          stage,
          deliveryMode,
          subject,
        });
        dispatches.push(record);
      }
    }

    helpers.appendAudit(
      'payment_reminders.run',
      sess.user.role,
      `evaluated_${filtered.length}_sent_${dispatches.length}`
    );

    res.json({
      evaluatedCount: filtered.length,
      sentCount: dispatches.length,
      dispatches,
      allDispatches: entDb.listPaymentReminders(100),
    });
  });

  // --- 5c. Enterprise Multi-Instructor Fleet, Franchise Fees & Revenue Summary ---
  app.get('/api/admin/instructors/summary', (req, res) => {
    const sess = requireRoles(req, res, ['owner', 'admin']);
    if (!sess) return;
    const instructors = dbRepo.getCollection<Instructor[]>('instructors', INITIAL_INSTRUCTORS);
    const students = dbRepo.getCollection<Student[]>('students', []);
    const lessons = dbRepo.getCollection<LessonSlot[]>('lessons', []);
    const finances = dbRepo.getCollection<FinancialEntry[]>('finances', []);
    const summaries = computeInstructorFinancialSummary(instructors, students, lessons, finances);
    const totals = summaries.reduce(
      (acc, s) => ({
        totalInstructors: acc.totalInstructors + 1,
        activeInstructors: acc.activeInstructors + (s.status === 'Active' ? 1 : 0),
        grossRevenueGbp: Number((acc.grossRevenueGbp + s.grossRevenueGbp).toFixed(2)),
        franchiseDueGbp: Number((acc.franchiseDueGbp + s.franchiseDueTotalGbp).toFixed(2)),
        franchisePaidGbp: Number((acc.franchisePaidGbp + s.franchisePaidGbp).toFixed(2)),
        franchiseOutstandingGbp: Number(
          (acc.franchiseOutstandingGbp + s.franchiseOutstandingGbp).toFixed(2)
        ),
        monthlyHours: acc.monthlyHours + s.hoursThisMonth,
      }),
      {
        totalInstructors: 0,
        activeInstructors: 0,
        grossRevenueGbp: 0,
        franchiseDueGbp: 0,
        franchisePaidGbp: 0,
        franchiseOutstandingGbp: 0,
        monthlyHours: 0,
      }
    );
    res.json({ instructors, summaries, totals });
  });

  app.post('/api/admin/instructors', (req, res) => {
    const sess = requireRoles(req, res, ['owner', 'admin']);
    if (!sess) return;
    const parsed = instructorCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid instructor details.' });
      return;
    }
    const instructors = dbRepo.getCollection<Instructor[]>('instructors', INITIAL_INSTRUCTORS);
    const nextInst: Instructor = {
      id: `inst-${crypto.randomBytes(3).toString('hex')}`,
      name: helpers.cleanText(parsed.data.name, 80),
      adiBadge: helpers.cleanText(parsed.data.adiBadge, 32),
      grade: helpers.cleanText(parsed.data.grade, 60),
      zones: helpers.cleanText(parsed.data.zones, 120),
      transmission: helpers.cleanText(parsed.data.transmission, 60),
      vehicle: helpers.cleanText(parsed.data.vehicle, 100),
      vehicleReg: helpers.cleanText(parsed.data.vehicleReg.toUpperCase(), 16),
      hourlyRate: parsed.data.hourlyRate,
      hoursThisMonth: 0,
      passRate: parsed.data.passRate,
      rating: 5.0,
      payrollStatus: 'Pending',
      email: parsed.data.email ? helpers.cleanText(parsed.data.email, 120).toLowerCase() : undefined,
      phone: parsed.data.phone ? helpers.cleanText(parsed.data.phone, 24) : undefined,
      status: 'Active',
      franchiseModel: parsed.data.franchiseModel,
      franchiseFeeWeekly: parsed.data.franchiseFeeWeekly,
      commissionPct: parsed.data.commissionPct,
      weeksBilled: parsed.data.weeksBilled,
      franchisePaidGbp: 0,
      franchiseStatus: parsed.data.franchiseModel === 'Independent' ? 'Exempt (Owner)' : 'Due',
      carOwnership: parsed.data.carOwnership,
      adiExpiryDate: parsed.data.adiExpiryDate || '2028-12-31',
      dbsChecked: parsed.data.dbsChecked,
    };
    const updated = [...instructors, nextInst];
    dbRepo.saveCollection('instructors', updated);
    helpers.appendAudit('instructor.created', sess.user.role, `${nextInst.id} · ${nextInst.name}`);
    res.status(201).json({ instructor: nextInst, instructors: updated });
  });

  app.patch('/api/admin/instructors/:id', (req, res) => {
    const sess = requireRoles(req, res, ['owner', 'admin']);
    if (!sess) return;
    const parsed = instructorPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid instructor update payload.' });
      return;
    }
    const instructors = dbRepo.getCollection<Instructor[]>('instructors', INITIAL_INSTRUCTORS);
    const existing = instructors.find((i) => i.id === req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Instructor profile not found.' });
      return;
    }
    const merged: Instructor = { ...existing, ...parsed.data };
    const updated = instructors.map((i) => (i.id === req.params.id ? merged : i));
    dbRepo.saveCollection('instructors', updated);
    helpers.appendAudit('instructor.updated', sess.user.role, `${merged.id} · ${merged.name}`);
    res.json({ instructor: merged, instructors: updated });
  });

  app.post('/api/admin/instructors/:id/franchise-payment', (req, res) => {
    const sess = requireRoles(req, res, ['owner', 'admin']);
    if (!sess) return;
    const parsed = franchisePaymentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Enter a valid GBP payment amount.' });
      return;
    }
    const instructors = dbRepo.getCollection<Instructor[]>('instructors', INITIAL_INSTRUCTORS);
    const existing = instructors.find((i) => i.id === req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Instructor profile not found.' });
      return;
    }
    const nextPaid = Number(((existing.franchisePaidGbp || 0) + parsed.data.amountGbp).toFixed(2));
    const expectedDue = Number(
      ((existing.weeksBilled ?? 4) * (existing.franchiseFeeWeekly ?? 0)).toFixed(2)
    );
    const nextStatus: Instructor['franchiseStatus'] =
      existing.franchiseModel === 'Independent'
        ? 'Exempt (Owner)'
        : nextPaid >= expectedDue
          ? 'Paid'
          : 'Due';

    const updatedInst: Instructor = {
      ...existing,
      franchisePaidGbp: nextPaid,
      franchiseStatus: nextStatus,
    };
    const updatedInstructors = instructors.map((i) => (i.id === existing.id ? updatedInst : i));
    dbRepo.saveCollection('instructors', updatedInstructors);

    const now = new Date();
    const ref =
      parsed.data.reference || `FRN-${existing.id.toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const financeEntry: FinancialEntry = {
      id: `fin-frn-${crypto.randomBytes(4).toString('hex')}`,
      date: now.toISOString().slice(0, 10),
      time: now.toTimeString().slice(0, 5),
      instructorId: existing.id,
      instructorName: existing.name,
      hours: 0,
      description:
        helpers.cleanText(
          parsed.data.note || `ADI Franchise Fee Received — ${existing.name}`,
          160
        ),
      category: 'Lesson Income',
      type: 'Income',
      amount: parsed.data.amountGbp,
      status: 'Paid',
      reference: ref,
    };
    const currentFinances = dbRepo.getCollection<FinancialEntry[]>('finances', []);
    const updatedFinances = [financeEntry, ...currentFinances];
    dbRepo.saveCollection('finances', updatedFinances);
    helpers.appendAudit(
      'instructor.franchise_paid',
      sess.user.role,
      `${existing.name} · £${parsed.data.amountGbp.toFixed(2)} (${ref})`
    );
    res.status(201).json({
      instructor: updatedInst,
      instructors: updatedInstructors,
      financeEntry,
      finances: updatedFinances,
    });
  });

  // --- 6. Staging Build Artifact Manifest (read-only metadata inspection) ---
  app.get('/api/staging/manifest', (_req, res) => {
    const stagingRoot = path.resolve(process.cwd(), 'dist-staging');
    const portalIds = ['www', 'book', 'staff', 'diary', 'operations', 'admin'] as const;
    const manifestPath = path.join(stagingRoot, 'manifest.json');
    let savedManifest: {
      generatedAt?: string;
      portals?: Array<Record<string, unknown>>;
    } | null = null;

    if (fs.existsSync(manifestPath)) {
      try {
        savedManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      } catch {
        savedManifest = null;
      }
    }

    const portals = portalIds.map((target) => {
      const portalDir = path.join(stagingRoot, target);
      const htmlPath = path.join(portalDir, 'index.html');
      const htaccessPath = path.join(portalDir, '.htaccess');
      const robotsPath = path.join(portalDir, 'robots.txt');
      const fromSaved = savedManifest?.portals?.find((p) => p.target === target);

      const built = fs.existsSync(htmlPath) && fs.existsSync(htaccessPath);
      const htmlSnippet = fs.existsSync(htmlPath) ? fs.readFileSync(htmlPath, 'utf8') : '';
      const hasNoindexMeta = /<meta[^>]+name="robots"[^>]+noindex/i.test(htmlSnippet);
      const htaccessText = fs.existsSync(htaccessPath) ? fs.readFileSync(htaccessPath, 'utf8') : '';
      const hasXRobotsTag = /X-Robots-Tag\s+"noindex,\s*nofollow"/i.test(htaccessText);

      return {
        target,
        built,
        reviewPath: `/staging/${target}/`,
        stagingOrigin:
          (fromSaved?.origin as string | undefined) ||
          (target === 'www'
            ? 'https://staging.ignitedrivingacademy.com'
            : `https://staging-${target}.ignitedrivingacademy.com`),
        prodOrigin:
          (fromSaved?.prodOrigin as string | undefined) || `https://${target}.ignitedrivingacademy.com`,
        hasIndexHtml: fs.existsSync(htmlPath),
        hasHtaccess: fs.existsSync(htaccessPath),
        hasRobotsDisallow: fs.existsSync(robotsPath),
        noindexVerified: built && hasNoindexMeta && hasXRobotsTag,
        assetBundles: Number(fromSaved?.assetBundles ?? 0),
        totalBytes: Number(fromSaved?.totalBytes ?? 0),
        builtAt: (fromSaved?.builtAt as string | undefined) || null,
      };
    });

    res.json({
      stage: 'staging',
      allBuilt: portals.every((p) => p.built),
      generatedAt: savedManifest?.generatedAt || null,
      portals,
    });
  });

  // --- 9. Pupil WhatsApp Profile, AI Lesson Debriefs & Read-Only "My Progress" Share Link ---
  const PROGRESS_PIN_REGEX = /^\d{4,6}$/;
  const PROGRESS_TOKEN_REGEX = /^[A-Za-z0-9_-]{16,64}$/;

  function hashProgressPin(pin: string): string {
    const salt = crypto.randomBytes(16).toString('hex');
    const derived = crypto.scryptSync(pin, salt, 32).toString('hex');
    return `${salt}:${derived}`;
  }

  function verifyProgressPin(pin: string, storedHash: string): boolean {
    const parts = storedHash.split(':');
    if (parts.length !== 2) return false;
    const [salt, hexHash] = parts;
    try {
      const derived = crypto.scryptSync(pin, salt, 32);
      const expected = Buffer.from(hexHash, 'hex');
      return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
    } catch {
      return false;
    }
  }

  function generateProgressToken(): string {
    return crypto.randomBytes(16).toString('base64url');
  }

  function findStudentByShareToken(token: string): Student | null {
    if (!PROGRESS_TOKEN_REGEX.test(token)) return null;
    const students = dbRepo.getFullWorkspaceData().students;
    const tokenBuf = Buffer.from(token);
    for (const s of students) {
      if (!s.progressShareToken) continue;
      const storedBuf = Buffer.from(s.progressShareToken);
      if (storedBuf.length === tokenBuf.length && crypto.timingSafeEqual(storedBuf, tokenBuf)) {
        return s;
      }
    }
    return null;
  }

  function sanitizeStudentForStaff(s: Student): Student {
    // Strip raw scrypt hash while exposing boolean progressPinEnabled
    const { progressPinHash, ...rest } = s;
    return {
      ...rest,
      progressPinEnabled: Boolean(progressPinHash || s.progressPinEnabled),
    };
  }

  function buildPublicPupilProgressPayload(student: Student) {
    const stats = calculateDvsaProgress(student.dvsaSkills);
    const firstName = (student.name || 'Learner').trim().split(/\s+/)[0] || 'Learner';
    const competencies = mapSkillsToSixCompetencies(student.dvsaSkills);
    const testReadyScore =
      typeof student.readinessScore === 'number' && student.readinessScore > 0
        ? Math.min(100, Math.max(0, Math.round(student.readinessScore)))
        : stats.percent;

    // Strictly project pupil-friendly debrief fields only — NEVER include instructorPrepBriefing
    const recentDebriefs = (Array.isArray(student.lessonDebriefs) ? student.lessonDebriefs : [])
      .slice(0, 12)
      .map((d) => ({
        id: d.id,
        date: d.date,
        whatWentWell: d.whatWentWell,
        focusNextLesson: d.focusNextLesson,
        testReadyScore: d.testReadyScore,
      }));

    return {
      requiresPin: false,
      firstName,
      displayName: firstName,
      transmission: student.transmission,
      hoursCompleted: student.hoursCompleted,
      hoursBooked: student.hoursBooked,
      testReadyScore,
      syllabusProgress: stats.percent,
      independentCount: stats.independentCount,
      totalSkills: DVSA_27_SKILLS.length,
      competencies,
      recentDebriefs,
    };
  }

  // Update pupil WhatsApp phone, generate/rotate share link token, or set/clear read-only PIN
  app.patch('/api/staff/students/:id/progress-profile', (req, res) => {
    const sess = requireRoles(req, res, ['owner', 'admin', 'instructor']);
    if (!sess) return;

    const studentId = helpers.cleanText(req.params.id, 80);
    const full = dbRepo.getFullWorkspaceData();
    const idx = full.students.findIndex((s) => s.id === studentId);
    if (idx === -1) {
      res.status(404).json({ error: 'Pupil record not found.' });
      return;
    }
    const existing = full.students[idx];
    if (sess.user.role === 'instructor' && sess.user.instructorId && existing.instructorId !== sess.user.instructorId) {
      res.status(403).json({ error: 'You can only update your own assigned pupils.' });
      return;
    }

    let nextPinHash = existing.progressPinHash;
    if (req.body?.clearPin === true) {
      nextPinHash = undefined;
    } else if (typeof req.body?.progressPin === 'string' && req.body.progressPin.trim() !== '') {
      const pin = req.body.progressPin.trim();
      if (!PROGRESS_PIN_REGEX.test(pin)) {
        res.status(400).json({ error: 'Progress PIN must be 4 to 6 digits.' });
        return;
      }
      nextPinHash = hashProgressPin(pin);
    }

    const nextWhatsappPhone =
      typeof req.body?.whatsappPhone === 'string'
        ? helpers.cleanText(req.body.whatsappPhone, 32)
        : existing.whatsappPhone;

    const shouldRotate = req.body?.rotateToken === true;
    const ensureToken = req.body?.ensureToken !== false;
    const nextToken = shouldRotate
      ? generateProgressToken()
      : existing.progressShareToken || (ensureToken ? generateProgressToken() : undefined);

    const updated: Student = {
      ...existing,
      whatsappPhone: nextWhatsappPhone,
      progressShareToken: nextToken,
      progressPinHash: nextPinHash,
      progressPinEnabled: Boolean(nextPinHash),
    };

    const nextStudents = [...full.students];
    nextStudents[idx] = updated;
    dbRepo.saveCollection('students', nextStudents);
    helpers.appendAudit('student.progress_profile_updated', sess.user.email, updated.id);

    res.json({
      ok: true,
      student: sanitizeStudentForStaff(updated),
    });
  });

  // Save lesson debrief (pupil-friendly What Went Well + Focus + private Instructor Prep Briefing) & DVSA skills
  app.post('/api/staff/students/:id/debrief', (req, res) => {
    const sess = requireRoles(req, res, ['owner', 'admin', 'instructor']);
    if (!sess) return;

    const studentId = helpers.cleanText(req.params.id, 80);
    const full = dbRepo.getFullWorkspaceData();
    const idx = full.students.findIndex((s) => s.id === studentId);
    if (idx === -1) {
      res.status(404).json({ error: 'Pupil record not found.' });
      return;
    }
    const existing = full.students[idx];
    if (sess.user.role === 'instructor' && sess.user.instructorId && existing.instructorId !== sess.user.instructorId) {
      res.status(403).json({ error: 'You can only update your own assigned pupils.' });
      return;
    }

    const whatWentWell = helpers.cleanText(req.body?.whatWentWell, 800);
    const focusNextLesson = helpers.cleanText(req.body?.focusNextLesson, 800);
    const instructorPrepBriefing = helpers.cleanText(req.body?.instructorPrepBriefing, 1200);
    const learnerMessage = helpers.cleanText(req.body?.learnerMessage, 1200);
    const whatsappPhone =
      typeof req.body?.whatsappPhone === 'string'
        ? helpers.cleanText(req.body.whatsappPhone, 32)
        : existing.whatsappPhone;

    const incomingSkills =
      req.body?.dvsaSkills && typeof req.body.dvsaSkills === 'object'
        ? (req.body.dvsaSkills as Record<string, unknown>)
        : null;
    const nextSkills: Record<string, DvsaSkillLevel> = { ...(existing.dvsaSkills ?? {}) };
    if (incomingSkills) {
      for (const skill of DVSA_27_SKILLS) {
        const rawVal = incomingSkills[skill.id];
        if (typeof rawVal === 'number' && Number.isFinite(rawVal)) {
          nextSkills[skill.id] = Math.max(0, Math.min(5, Math.round(rawVal))) as DvsaSkillLevel;
        }
      }
    }

    const stats = calculateDvsaProgress(nextSkills);
    const computedReady = Math.min(
      100,
      Math.max(0, Math.round(stats.percent * 0.85 + (existing.attendanceRate || 95) * 0.15))
    );
    const testReadyScore =
      typeof req.body?.testReadyScore === 'number' && Number.isFinite(req.body.testReadyScore)
        ? Math.min(100, Math.max(0, Math.round(req.body.testReadyScore)))
        : computedReady;

    const existingDebriefs = Array.isArray(existing.lessonDebriefs) ? existing.lessonDebriefs : [];
    const shouldAppendDebrief = Boolean(whatWentWell || focusNextLesson || instructorPrepBriefing);
    const newDebrief: LessonDebriefRecord | null = shouldAppendDebrief
      ? {
          id: `deb-${crypto.randomBytes(6).toString('hex')}`,
          date: helpers.cleanText(req.body?.date, 20) || getTodayUkDate(),
          whatWentWell: whatWentWell || 'Steady progress and calm vehicle control throughout the lesson.',
          focusNextLesson:
            focusNextLesson || 'Continue building independent routines across Coventry junctions and roundabouts.',
          testReadyScore,
          instructorPrepBriefing: instructorPrepBriefing || undefined,
          createdBy: sess.user.fullName,
          createdAt: new Date().toISOString(),
        }
      : null;

    const updated: Student = {
      ...existing,
      whatsappPhone,
      dvsaSkills: nextSkills,
      syllabusProgress: stats.percent,
      readinessScore: testReadyScore,
      status: stats.percent >= 85 ? 'Test Ready' : existing.status === 'Paused' ? 'Paused' : 'Active',
      lastAiSkillsSummary: learnerMessage || existing.lastAiSkillsSummary,
      lastInstructorPrepBriefing: instructorPrepBriefing || existing.lastInstructorPrepBriefing,
      progressShareToken: existing.progressShareToken || generateProgressToken(),
      lessonDebriefs: newDebrief ? [newDebrief, ...existingDebriefs].slice(0, 30) : existingDebriefs,
    };

    const nextStudents = [...full.students];
    nextStudents[idx] = updated;
    dbRepo.saveCollection('students', nextStudents);
    helpers.appendAudit('student.debrief_saved', sess.user.email, updated.id);

    res.json({
      ok: true,
      student: sanitizeStudentForStaff(updated),
      debrief: newDebrief,
    });
  });

  // Public Read-Only "My Progress" endpoint (never exposes private instructor notes or other pupils)
  const progressAuthMiddleware = helpers.authRateLimiter ? [helpers.authRateLimiter] : [];

  app.get('/api/progress/:token', (req, res) => {
    const token = helpers.cleanText(req.params.token, 80);
    const student = findStudentByShareToken(token);
    if (!student) {
      res.status(404).json({ error: 'This progress link is invalid or has been refreshed by your instructor.' });
      return;
    }
    if (student.progressPinHash) {
      const firstName = (student.name || 'Learner').trim().split(/\s+/)[0] || 'Learner';
      res.json({
        requiresPin: true,
        firstName,
      });
      return;
    }
    res.json(buildPublicPupilProgressPayload(student));
  });

  app.post('/api/progress/:token', ...progressAuthMiddleware, (req, res) => {
    const token = helpers.cleanText(req.params.token, 80);
    const student = findStudentByShareToken(token);
    if (!student) {
      res.status(404).json({ error: 'This progress link is invalid or has been refreshed by your instructor.' });
      return;
    }
    if (student.progressPinHash) {
      const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
      if (!PROGRESS_PIN_REGEX.test(pin) || !verifyProgressPin(pin, student.progressPinHash)) {
        res.status(401).json({ error: 'Incorrect PIN. Please check with your instructor and try again.' });
        return;
      }
    }
    res.json(buildPublicPupilProgressPayload(student));
  });
}
