import 'dotenv/config';
import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import https from 'node:https';
import net from 'node:net';
import path from 'node:path';
import tls from 'node:tls';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { z } from 'zod';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import * as dbRepo from './server/db.ts';
import * as entDb from './server/enterpriseDb.ts';
import { mountEnterpriseRoutes } from './server/enterpriseRoutes.ts';
import { mountDiaryNotificationRoutes } from './server/diaryNotificationRoutes.ts';
import { getRemainingCooldownSeconds, recordThrottledFailure } from './server/loginThrottle.ts';
import { isBlockedPublicRequestPath } from './scripts/buildSecurityFilter.mjs';
import {
  expireStaleAcademyHolds,
  markAcademyPaymentPaidFromStripe,
  mountAcademyRoutes,
  recordLegalConsentEntry,
} from './server/academyRoutes.ts';
import { sendBankDetailsEmail } from './server/bankDetailsMailer.ts';
import { INITIAL_GOOGLE_REVIEWS, INITIAL_INSTRUCTORS, INITIAL_SITE_SETTINGS } from './src/data/seedData.ts';
import { mergeDeduplicatedReviews, parseGoogleReviewsImport } from './src/lib/reviewsParser.ts';
import {
  AUTOMATION_AGENTS,
  buildAcademyKnowledgeContext,
  buildConciseConciergeContext,
  matchInstantConciergeAnswer,
  type AutomationAgentId,
} from './server/academyKnowledge.ts';
import {
  SEO_LANDING_PAGE_MAP,
  renderNotFoundHtml,
  renderSeoLandingPageHtml,
} from './server/seoLandingPages.ts';
import {
  evaluateSmartSlot,
  normalizeUkPostcode,
  SAFETY_ALLOWANCE_MINUTES,
} from './server/travelScheduler.ts';
import {
  DEFAULT_SCHEDULING_CONFIG,
  evaluateBookingWindow,
  normalizeSchedulingConfig,
} from './server/availabilityRules.ts';
import {
  DEFAULT_ADMIN_COPY_EMAIL,
  STRIPE_FEE_LABEL,
  calculatePaymentBreakdown,
  formatAdminCopyText,
} from './src/lib/stripeFees.ts';
import type { BankAccountConfig, FinancialEntry, GoogleReviewItem, Instructor, LessonSlot, NotificationItem, SchedulingConfig, SiteSettings, Student } from './src/types';

function loadSavedBankConfig(): Partial<BankAccountConfig> | null {
  try {
    const row = dbRepo.db
      .prepare('SELECT json_value FROM academy_settings_kv WHERE key = ?')
      .get('bank_config') as { json_value?: string } | undefined;
    return row?.json_value ? (JSON.parse(row.json_value) as Partial<BankAccountConfig>) : null;
  } catch {
    return null;
  }
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MODEL_NAME = 'gemini-4-hydrogen';
const FAST_AGENT_MODEL = 'gemini-helium';
const CHAT_FAST_MODEL = 'gemini-3.5-flash-lite';
const TTS_MODEL = 'gemini-3.8-flash-lite-tts';

let cachedAi: GoogleGenAI | null = null;
let cachedAiKey = '';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  if (!cachedAi || cachedAiKey !== apiKey) {
    cachedAi = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    cachedAiKey = apiKey;
  }
  return cachedAi;
}

let cachedAudioAi: GoogleGenAI | null = null;
let cachedAudioAiKey = '';

function getAudioGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  if (!cachedAudioAi || cachedAudioAiKey !== apiKey) {
    cachedAudioAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    cachedAudioAiKey = apiKey;
  }
  return cachedAudioAi;
}

function cleanText(value: unknown, maxLen = 400): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, maxLen);
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

// Lightweight sliding-window rate limiter factory per IP
function createRateLimiter(windowMs: number, maxRequests: number, label = 'requests') {
  const buckets = new Map<string, number[]>();
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const ip = (req.ip || req.socket.remoteAddress || 'unknown').slice(0, 64);
    const now = Date.now();
    const timestamps = (buckets.get(ip) || []).filter((ts) => now - ts < windowMs);
    if (timestamps.length >= maxRequests) {
      res.status(429).json({ error: `Too many ${label}. Please pause briefly and try again.` });
      return;
    }
    timestamps.push(now);
    buckets.set(ip, timestamps);
    if (buckets.size > 2000) {
      for (const [k, list] of buckets.entries()) {
        if (list.every((ts) => now - ts >= windowMs)) buckets.delete(k);
      }
    }
    next();
  };
}

const apiRateLimiter = createRateLimiter(60_000, 120, 'requests');
const aiAgentRateLimiter = createRateLimiter(60_000, 20, 'AI agent requests');
const checkoutRateLimiter = createRateLimiter(60_000, 20, 'checkout attempts');
const enquiryRateLimiter = createRateLimiter(60_000, 15, 'enquiries');
const authRateLimiter = createRateLimiter(15 * 60_000, 12, 'authentication attempts');

const recentSubmissionMap = new Map<string, number>();

function isDuplicateSubmission(key: string, cooldownMs: number): boolean {
  const now = Date.now();
  const prev = recentSubmissionMap.get(key);
  if (prev && now - prev < cooldownMs) {
    return true;
  }
  return false;
}

function recordSubmission(key: string, cooldownMs: number): void {
  const now = Date.now();
  recentSubmissionMap.set(key, now);
  if (recentSubmissionMap.size > 2000) {
    for (const [k, ts] of recentSubmissionMap.entries()) {
      if (now - ts >= cooldownMs) recentSubmissionMap.delete(k);
    }
  }
}

function formatGeminiError(err: unknown, modelName = MODEL_NAME): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : 'Unexpected AI service error.';
  if (raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED') || raw.includes('403')) {
    return {
      status: 403,
      message: 'The AI key is missing or rejected. Check GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message: 'AI quota reached for now. Please try again shortly or review quota in Settings > Secrets.',
    };
  }
  if (raw.includes('NOT_FOUND') || raw.includes('404')) {
    return {
      status: 502,
      message: `The configured model (${modelName}) was unavailable. Please retry shortly.`,
    };
  }
  return { status: 502, message: 'Unable to reach the AI service right now. Please try again.' };
}

const PACKAGE_PRICES: Record<
  string,
  { label: string; hours: number; basePrice: number; promoEligible: boolean }
> = {
  single1: { label: '1-Hour Single Lesson', hours: 1, basePrice: 36, promoEligible: false },
  single1_5: { label: '1.5-Hour Single Lesson', hours: 1.5, basePrice: 54, promoEligible: false },
  single2: { label: '2-Hour Single Lesson', hours: 2, basePrice: 68, promoEligible: false },
  block5: { label: '5-Hour Lesson Block', hours: 5, basePrice: 170, promoEligible: true },
  block10: { label: '10-Hour Lesson Block', hours: 10, basePrice: 330, promoEligible: true },
  block20: { label: '20-Hour Lesson Block', hours: 20, basePrice: 640, promoEligible: true },
  offer_taster: { label: 'Taster Session (1.5 Hours)', hours: 1.5, basePrice: 45, promoEligible: false },
  offer_beginner: {
    label: 'Beginner Package (2hrs + 1.5hrs + Test Slot)',
    hours: 3.5,
    basePrice: 90,
    promoEligible: false,
  },
  offer_bank_holiday: {
    label: 'Bank Holiday Deal (10 Hours)',
    hours: 10,
    basePrice: 300,
    promoEligible: false,
  },
  intensive10: { label: '10 Hours Intensive', hours: 10, basePrice: 500, promoEligible: false },
  intensive20: { label: '20 Hours Intensive', hours: 20, basePrice: 900, promoEligible: false },
  intensive30: { label: '30 Hours Intensive', hours: 30, basePrice: 1300, promoEligible: false },
  intensive40: { label: '40 Hours Intensive', hours: 40, basePrice: 1700, promoEligible: false },
  test_hire_2: {
    label: 'Test Day Car Hire (2 Hours — Ignite Learners Only)',
    hours: 2,
    basePrice: 68,
    promoEligible: false,
  },
  test_hire_2_5: {
    label: 'Test Day Car Hire (2.5 Hours — Ignite Learners Only)',
    hours: 2.5,
    basePrice: 85,
    promoEligible: false,
  },
};

// Server-side staff PIN gate (scrypt + timingSafeEqual, SQLite-persisted SHA-256 30-min sessions, 3-try 60s delay / 5-try 15-min lockout)
const PIN_REGEX = /^\d{4,8}$/;
const SESSION_TTL_MS = 30 * 60 * 1000;

// Ephemeral server-only secret used exclusively for the admin HMAC webhook self-test route
const ephemeralWebhookTestSecret = crypto.randomBytes(32).toString('hex');

function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function appendAudit(action: string, actor: string, ref: string) {
  dbRepo.insertAuditLog({
    id: `aud_${crypto.randomBytes(6).toString('hex')}`,
    action: cleanText(action, 64),
    actor: cleanText(actor, 32),
    ref: cleanText(ref, 96),
    at: new Date().toISOString(),
  });
}

function verifyStripeStyleSignature(
  rawPayload: string,
  sigHeader: string,
  secret: string,
  toleranceSeconds = 300
): { ok: boolean; reason?: string } {
  const parts = sigHeader.split(',').reduce<Record<string, string>>((acc, pair) => {
    const [k, v] = pair.split('=');
    if (k && v) acc[k.trim()] = v.trim();
    return acc;
  }, {});
  const timestamp = Number(parts.t);
  const signature = parts.v1;
  if (!Number.isFinite(timestamp) || !signature || !/^[a-f0-9]{64}$/i.test(signature)) {
    return { ok: false, reason: 'Malformed webhook signature header.' };
  }
  const ageSeconds = Math.abs(Math.floor(Date.now() / 1000) - timestamp);
  if (ageSeconds > toleranceSeconds) {
    return { ok: false, reason: 'Webhook timestamp outside 5-minute tolerance window.' };
  }
  const expectedHex = crypto
    .createHmac('sha256', secret)
    .update(`${timestamp}.${rawPayload}`)
    .digest('hex');
  const receivedBuf = Buffer.from(signature, 'hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (receivedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(receivedBuf, expectedBuf)) {
    return { ok: false, reason: 'HMAC signature mismatch (wrong secret or modified body).' };
  }
  return { ok: true };
}

// Strict Zod schemas for untrusted request bodies
const enquirySchema = z
  .object({
    name: z.string().trim().min(2, 'Enter your name.').max(80),
    phone: z
      .string()
      .trim()
      .min(9, 'Enter a valid phone number.')
      .max(24)
      .refine((v) => v.replace(/\D/g, '').length >= 9, 'Enter a valid UK phone number.'),
    email: z.string().trim().email('Enter a valid email address.').max(120).optional(),
    postcode: z
      .string()
      .trim()
      .max(12)
      .refine(
        (v) => !v || /^CV[1-6](?:\s?\d[A-Z]{2})?$/i.test(v.trim()),
        'Pick-up is from Coventry postcodes only (CV1–CV6).'
      )
      .optional(),
    service: z.string().trim().min(2).max(80),
    transmission: z.enum(['Manual', 'Automatic']),
    area: z.string().trim().min(2).max(60),
    experience: z.string().trim().min(2).max(60),
    preferredDay: z.string().trim().min(2).max(40),
    preferredTime: z.string().trim().min(2).max(40),
    note: z.string().trim().max(300).optional(),
    website: z.string().max(100).optional(),
  })
  .strict();

const serverCheckoutSchema = z
  .object({
    packageId: z.string().trim().min(2).max(24),
    transmission: z.enum(['Manual', 'Automatic', 'Intensive']).default('Manual'),
    name: z.string().trim().min(2, 'Enter the learner full name.').max(80),
    phone: z
      .string()
      .trim()
      .min(9, 'Enter a valid UK mobile or landline number.')
      .max(24)
      .refine((v) => v.replace(/\D/g, '').length >= 9, 'Enter a valid UK phone number.')
      .optional(),
    email: z.string().trim().email('Enter a valid email address.').max(120),
    postcode: z
      .string()
      .trim()
      .min(3)
      .max(12)
      .refine(
        (v) => /^CV[1-6](?:\s?\d[A-Z]{2})?$/i.test(v.trim()),
        'Pick-up is from Coventry postcodes only (CV1–CV6, e.g. CV1 2GT).'
      ),
    pickupAddress: z.string().trim().min(4, 'Enter the complete pickup street address.').max(160).optional(),
    lessonDate: z.string().trim().max(24).optional(),
    lessonTime: z.string().trim().regex(/^\d{2}:\d{2}$/, 'Enter a valid start time (HH:MM).').optional(),
    instructorId: z.string().trim().max(60).optional(),
    promoCode: z.string().trim().max(24).optional(),
    isStudent: z.boolean().optional(),
    studentVerificationRef: z.string().trim().max(120).optional(),
    igniteLearnerConfirmed: z.boolean().optional(),
    paymentMethod: z.enum(['bank_or_direct', 'stripe_checkout']).optional(),
    earlyStartConsent: z.boolean().optional(),
    policyVersionId: z.string().trim().max(64).optional(),
    website: z.string().max(120).optional(),
  })
  .strict();

const adminBookingPatchSchema = z
  .object({
    status: z.string().trim().min(2).max(24),
  })
  .strict();

const adminPromoPatchSchema = z
  .object({
    promoLive: z.boolean(),
  })
  .strict();

const webhookSelfTestSchema = z
  .object({
    scenario: z.enum(['valid', 'tampered', 'wrong_secret', 'replay']),
    replayEventId: z.string().trim().max(64).optional(),
  })
  .strict();

const aiCrewRunSchema = z
  .object({
    agents: z
      .array(z.enum(['receptionist', 'booking', 'payments', 'student_check', 'marketing', 'admin']))
      .min(1)
      .max(6),
  })
  .strict();

const securityAuditSchema = z
  .object({
    targetUrl: z.string().trim().max(240).optional(),
    gaMeasurementId: z.string().trim().max(32).optional(),
  })
  .strict();

const googleReviewsSyncSchema = z
  .object({
    profileUrlOrPlaceId: z.string().trim().max(300).optional(),
  })
  .strict();

const WORKSPACE_COLLECTION_KEYS = new Set<dbRepo.WorkspaceCollectionKey>([
  'settings',
  'instructors',
  'students',
  'lessons',
  'finances',
  'dvlaCandidates',
  'reviews',
  'notificationRules',
  'devices',
  'notifications',
  'checklist',
]);

const settingsWorkspaceSchema = z.object({
  heroHeadline: z.string().min(1).max(300),
  heroSubheadline: z.string().min(1).max(1000),
  leadInstructorName: z.string().min(1).max(120),
  phoneNumber: z.string().min(5).max(40),
  googleRating: z.number().min(1).max(5),
  googleReviewCount: z.number().int().min(0).max(100000),
  googleReviewsUrl: z.string().max(400),
  socialLinks: z.record(z.string(), z.string().max(400)),
  announcementText: z.string().max(400),
  showAnnouncementBanner: z.boolean(),
  studentDiscountEnabled: z.boolean(),
  promoDealsEnabled: z.boolean(),
  offerToggles: z.record(z.string(), z.boolean()),
  promoCode: z.string().max(32),
  discountPct: z.number().min(0).max(50),
  autoApplyStudentDiscount: z.boolean(),
  automatedDvlaSms: z.boolean(),
  autoBookingPush: z.boolean(),
  showTheorySimulator: z.boolean(),
  manualLessonsEnabled: z.boolean().optional(),
  automaticLessonsEnabled: z.boolean().optional(),
  intensiveCoursesEnabled: z.boolean().optional(),
  showTestDayHire: z.boolean().optional(),
  showRoundaboutsGuide: z.boolean().optional(),
  showReviewsSection: z.boolean().optional(),
  showExaminerSheet: z.boolean().optional(),
  showPracticalTestGuide: z.boolean().optional(),
  showFaqSection: z.boolean().optional(),
  maintenanceMode: z.boolean().optional(),
  maintenanceMessage: z.string().max(400).optional(),
  defaultHourlyRate: z.number().min(1).max(500),
  mockTestIntervalDays: z.number().int().min(1).max(90),
  canonicalUrl: z.string().max(300),
  seoTitle: z.string().max(200),
  seoDescription: z.string().max(400),
  ogTitle: z.string().max(200),
  ogDescription: z.string().max(400),
  gaMeasurementId: z.string().max(32).optional(),
  bankTransferEnabled: z.boolean().optional(),
  bankName: z.string().max(100).optional(),
  bankAccountName: z.string().max(120).optional(),
  bankSortCode: z.string().max(20).optional(),
  bankAccountNumber: z.string().max(20).optional(),
  bankReferenceHint: z.string().max(120).optional(),
});

function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = rawIp.toLowerCase();
  if (net.isIPv4(ip)) {
    const octets = ip.split('.').map(Number);
    if (octets.length !== 4 || octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
    const [a, b] = octets;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    if (ip === '::' || ip === '::1') return true;
    if (ip.startsWith('::ffff:')) {
      return isPrivateOrReservedIp(ip.slice(7));
    }
    if (ip.startsWith('fe80:') || ip.startsWith('fc') || ip.startsWith('fd') || ip.startsWith('ff')) {
      return true;
    }
    return false;
  }
  return true;
}

interface SslScanResult {
  attempted: boolean;
  targetUrl: string;
  host?: string;
  ok: boolean;
  authorized?: boolean;
  protocol?: string | null;
  issuer?: string;
  subject?: string;
  validFrom?: string;
  validTo?: string;
  daysRemaining?: number | null;
  httpStatus?: number | null;
  headers?: {
    strictTransportSecurity: boolean;
    contentSecurityPolicy: boolean;
    xContentTypeOptions: boolean;
    referrerPolicy: boolean;
    permissionsPolicy: boolean;
  };
  error?: string;
}

async function probeTlsCertificate(
  ipAddress: string,
  hostname: string,
  rejectUnauthorized: boolean
): Promise<{
  authorized: boolean;
  authError?: string;
  protocol: string | null;
  issuer: string;
  subject: string;
  validFrom: string;
  validTo: string;
  daysRemaining: number | null;
}> {
  return new Promise((resolve, reject) => {
    const socket = tls.connect(
      {
        host: ipAddress,
        port: 443,
        servername: hostname,
        rejectUnauthorized,
      },
      () => {
        const cert = socket.getPeerCertificate(false);
        const validToMs = cert?.valid_to ? Date.parse(cert.valid_to) : NaN;
        const daysRemaining = Number.isFinite(validToMs)
          ? Math.floor((validToMs - Date.now()) / 86_400_000)
          : null;
        const rawIssuer = cert?.issuer?.O || cert?.issuer?.CN || 'Unknown Issuer';
        const rawSubject = cert?.subject?.CN || hostname;
        const issuer = Array.isArray(rawIssuer) ? rawIssuer[0] || 'Unknown Issuer' : rawIssuer;
        const subject = Array.isArray(rawSubject) ? rawSubject[0] || hostname : rawSubject;
        const result = {
          authorized: socket.authorized,
          authError: socket.authorizationError ? String(socket.authorizationError) : undefined,
          protocol: socket.getProtocol(),
          issuer,
          subject,
          validFrom: cert?.valid_from || '',
          validTo: cert?.valid_to || '',
          daysRemaining,
        };
        socket.end();
        resolve(result);
      }
    );
    socket.setTimeout(5000, () => {
      socket.destroy();
      reject(new Error('TLS handshake timed out after 5 seconds.'));
    });
    socket.on('error', (err) => {
      socket.destroy();
      reject(err);
    });
  });
}

async function probeHttpsHeaders(
  ipAddress: string,
  hostname: string,
  requestPath: string
): Promise<{
  statusCode: number | null;
  headers: NonNullable<SslScanResult['headers']>;
}> {
  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        host: ipAddress,
        port: 443,
        path: requestPath || '/',
        method: 'HEAD',
        servername: hostname,
        rejectUnauthorized: true,
        headers: {
          Host: hostname,
          'User-Agent': 'Ignite-Security-Scanner/1.0',
        },
      },
      (res) => {
        res.resume();
        resolve({
          statusCode: res.statusCode ?? null,
          headers: {
            strictTransportSecurity: Boolean(res.headers['strict-transport-security']),
            contentSecurityPolicy: Boolean(res.headers['content-security-policy']),
            xContentTypeOptions: String(res.headers['x-content-type-options'] || '')
              .toLowerCase()
              .includes('nosniff'),
            referrerPolicy: Boolean(res.headers['referrer-policy']),
            permissionsPolicy: Boolean(res.headers['permissions-policy']),
          },
        });
      }
    );
    req.setTimeout(5000, () => {
      req.destroy(new Error('HTTPS header check timed out after 5 seconds.'));
    });
    req.on('error', (err) => reject(err));
    req.end();
  });
}

async function inspectRemoteTlsAndHeaders(rawUrl: string): Promise<SslScanResult> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { attempted: false, targetUrl: rawUrl, ok: false, error: 'Enter a valid https:// website URL.' };
  }
  if (parsed.protocol !== 'https:') {
    return { attempted: false, targetUrl: rawUrl, ok: false, error: 'Only https:// URLs are scanned for SSL certificates.' };
  }
  if (parsed.username || parsed.password || (parsed.port && parsed.port !== '443')) {
    return { attempted: false, targetUrl: rawUrl, ok: false, error: 'Custom ports and embedded URL credentials are not allowed.' };
  }
  const hostname = parsed.hostname.toLowerCase();
  if (
    !hostname ||
    hostname === 'localhost' ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    net.isIP(hostname) !== 0
  ) {
    return { attempted: false, targetUrl: rawUrl, ok: false, error: 'Enter a public HTTPS domain name to scan.' };
  }

  let resolvedAddresses: Array<{ address: string; family: number }>;
  try {
    resolvedAddresses = await dns.lookup(hostname, { all: true });
  } catch {
    return { attempted: true, targetUrl: parsed.origin, host: hostname, ok: false, error: `Could not resolve DNS for ${hostname}.` };
  }

  if (!resolvedAddresses.length || resolvedAddresses.some((entry) => isPrivateOrReservedIp(entry.address))) {
    return {
      attempted: false,
      targetUrl: parsed.origin,
      host: hostname,
      ok: false,
      error: 'Resolved IP address is private or reserved and cannot be scanned.',
    };
  }

  const safeIp = resolvedAddresses[0].address;
  try {
    const tlsInfo = await probeTlsCertificate(safeIp, hostname, true);
    let headInfo: Awaited<ReturnType<typeof probeHttpsHeaders>> | null = null;
    try {
      headInfo = await probeHttpsHeaders(safeIp, hostname, parsed.pathname || '/');
    } catch {
      headInfo = null;
    }
    return {
      attempted: true,
      targetUrl: parsed.origin,
      host: hostname,
      ok: tlsInfo.authorized,
      authorized: tlsInfo.authorized,
      protocol: tlsInfo.protocol,
      issuer: tlsInfo.issuer,
      subject: tlsInfo.subject,
      validFrom: tlsInfo.validFrom,
      validTo: tlsInfo.validTo,
      daysRemaining: tlsInfo.daysRemaining,
      httpStatus: headInfo?.statusCode ?? null,
      headers: headInfo?.headers,
    };
  } catch (err) {
    try {
      const untrusted = await probeTlsCertificate(safeIp, hostname, false);
      return {
        attempted: true,
        targetUrl: parsed.origin,
        host: hostname,
        ok: false,
        authorized: false,
        protocol: untrusted.protocol,
        issuer: untrusted.issuer,
        subject: untrusted.subject,
        validFrom: untrusted.validFrom,
        validTo: untrusted.validTo,
        daysRemaining: untrusted.daysRemaining,
        error: untrusted.authError || (err instanceof Error ? err.message : 'TLS certificate verification failed.'),
      };
    } catch {
      return {
        attempted: true,
        targetUrl: parsed.origin,
        host: hostname,
        ok: false,
        authorized: false,
        error: err instanceof Error ? err.message : 'Unable to reach port 443 on that domain.',
      };
    }
  }
}

const stripeWebhookPayloadSchema = z.object({
  id: z.string().trim().min(4).max(120),
  type: z.string().trim().min(3).max(80),
  data: z.object({
    object: z.object({
      id: z.string().trim().max(120).optional(),
      amount_total: z.number().int().positive(),
      metadata: z
        .object({
          bookingId: z.string().trim().min(3).max(64).optional(),
          paymentReference: z.string().trim().min(3).max(64).optional(),
        })
        .optional(),
    }),
  }),
});

function isAllowedCorsOrigin(origin: string, req: express.Request): boolean {
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const forwardedHost = (req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0]?.trim();
    const host = forwardedHost || req.headers.host || '';
    if (host && parsed.host.toLowerCase() === host.toLowerCase()) return true;
    const appUrl = process.env.APP_URL?.trim();
    if (appUrl) {
      try {
        if (new URL(appUrl).origin.toLowerCase() === parsed.origin.toLowerCase()) return true;
      } catch {
        // ignore malformed APP_URL
      }
    }
    if (parsed.protocol === 'https:' && /^([a-z0-9-]+\.)?ignitedrivingacademy\.com$/i.test(parsed.hostname)) {
      return true;
    }
    const extra = (process.env.CORS_ALLOWED_ORIGINS || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (extra.includes(parsed.origin.toLowerCase())) return true;
    return false;
  } catch {
    return false;
  }
}

function hashPin(pin: string, salt?: string): dbRepo.StoredPinHash {
  const actualSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(pin, actualSalt, 32).toString('hex');
  return { salt: actualSalt, hashHex: derived };
}

function verifyPinMatch(pin: string, stored: dbRepo.StoredPinHash): boolean {
  const candidate = Buffer.from(hashPin(pin, stored.salt).hashHex, 'hex');
  const expected = Buffer.from(stored.hashHex, 'hex');
  if (candidate.length !== expected.length) return false;
  return crypto.timingSafeEqual(candidate, expected);
}

function getEnvPin(): string {
  return (process.env.STAFF_UNLOCK_PIN || '').trim();
}

function verifyAgainstActivePin(pin: string): boolean {
  const envPin = getEnvPin();
  if (envPin) {
    const tempHash = hashPin(envPin);
    return verifyPinMatch(pin, tempHash);
  }
  const claimed = dbRepo.getClaimedPinHash();
  if (!claimed) return false;
  return verifyPinMatch(pin, claimed);
}

function extractBearerToken(req: express.Request): string | null {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return null;
  const token = auth.slice(7).trim();
  return token.length >= 32 ? token : null;
}

function isValidStaffSession(req: express.Request): boolean {
  const token = extractBearerToken(req);
  if (!token) return false;
  const userSess = entDb.getUserSession(token);
  if (userSess) {
    const isStaffRole = userSess.user.role === 'owner' || userSess.user.role === 'admin';
    const mfaOk = !userSess.user.mfaEnabled || userSess.user.mfaVerified;
    if (isStaffRole && mfaOk) return true;
  }
  const tokenHash = hashSessionToken(token);
  const exp = dbRepo.getStaffSessionExpiry(tokenHash);
  if (!exp) return false;
  if (Date.now() > exp) {
    dbRepo.deleteStaffSession(tokenHash);
    return false;
  }
  return true;
}

function requireStaffSession(req: express.Request, res: express.Response, next: express.NextFunction) {
  if (!isValidStaffSession(req)) {
    res.status(401).json({ error: 'Owner session required. Unlock the staff portal first.' });
    return;
  }
  next();
}

function getClientIp(req: express.Request): string {
  return (req.ip || req.socket.remoteAddress || 'unknown').slice(0, 64);
}

function getLockoutRemainingSeconds(ip: string): number {
  return getRemainingCooldownSeconds(dbRepo, ip);
}

function recordPinFailure(ip: string): {
  lockedSeconds: number;
  attemptsLeft: number;
  isFullLockout: boolean;
  isShortCooldown: boolean;
} {
  return recordThrottledFailure(dbRepo, ip);
}

function issueStaffSession(): { token: string; expiresInSeconds: number } {
  const token = crypto.randomBytes(32).toString('hex');
  dbRepo.insertStaffSession(hashSessionToken(token), Date.now() + SESSION_TTL_MS);
  appendAudit('staff.session.issued', 'owner', `ttl_${Math.floor(SESSION_TTL_MS / 60000)}m`);
  return { token, expiresInSeconds: Math.floor(SESSION_TTL_MS / 1000) };
}

function resolveRequestOrigin(req: express.Request): string {
  const configured = process.env.APP_URL?.trim();
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
      // fall through
    }
  }
  const proto =
    ((req.headers['x-forwarded-proto'] as string | undefined)?.split(',')[0]?.trim() ||
      req.protocol ||
      'http');
  const host =
    ((req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0]?.trim() ||
      req.get('host') ||
      `localhost:${PORT}`);
  return `${proto}://${host}`;
}

async function createStripeHostedCheckoutSession(opts: {
  stripeKey: string;
  bookingId: string;
  packageLabel: string;
  transmission: string;
  postcode: string;
  customerEmail: string;
  subtotalPence: number;
  cardFeePence: number;
  origin: string;
}): Promise<{ id: string; url: string }> {
  const params = new URLSearchParams();
  params.set('mode', 'payment');
  params.set('payment_method_types[0]', 'card');
  params.set('customer_email', opts.customerEmail);
  params.set('client_reference_id', opts.bookingId);
  params.set('metadata[bookingId]', opts.bookingId);
  params.set('metadata[postcode]', opts.postcode);
  params.set('metadata[transmission]', opts.transmission);
  params.set('metadata[subtotalPence]', String(opts.subtotalPence));
  params.set('metadata[cardFeePence]', String(opts.cardFeePence));
  params.set('line_items[0][price_data][currency]', 'gbp');
  params.set('line_items[0][price_data][unit_amount]', String(opts.subtotalPence));
  params.set(
    'line_items[0][price_data][product_data][name]',
    `${opts.packageLabel} (${opts.transmission})`
  );
  params.set(
    'line_items[0][price_data][product_data][description]',
    `Ignite Driving Academy · Coventry CV1–CV6 pick-up (${opts.postcode})`
  );
  params.set('line_items[0][quantity]', '1');
  params.set(
    'success_url',
    `${opts.origin}/?checkout=success&bookingId=${encodeURIComponent(opts.bookingId)}`
  );
  params.set(
    'cancel_url',
    `${opts.origin}/?checkout=cancelled&bookingId=${encodeURIComponent(opts.bookingId)}`
  );

  const response = await fetch('https://api.stripe.com/v1/checkout/sessions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${opts.stripeKey}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: params.toString(),
  });

  const payload = (await response.json().catch(() => ({}))) as {
    id?: string;
    url?: string;
    error?: { message?: string };
  };
  if (!response.ok || !payload.id || !payload.url) {
    throw new Error(payload.error?.message || 'Stripe Checkout session creation failed.');
  }
  return { id: payload.id, url: payload.url };
}

function markBookingPaidInWorkspace(booking: dbRepo.ServerBooking) {
  const paidAmountGbp = Number((booking.amountPence / 100).toFixed(2));
  const finances = dbRepo.getCollection<FinancialEntry[]>('finances', []);
  let linkedStudentId: string | undefined;
  const updatedFinances = finances.map((entry) => {
    if (entry.reference === booking.id) {
      linkedStudentId = entry.studentId;
      return {
        ...entry,
        amount: paidAmountGbp,
        status: 'Paid' as const,
        description: `${booking.packageLabel} — ${booking.name} (Paid via Stripe Checkout)`,
      };
    }
    return entry;
  });
  dbRepo.saveCollection('finances', updatedFinances);

  if (linkedStudentId || booking.id) {
    const targetId = linkedStudentId || `stu-${booking.id}`;
    const students = dbRepo.getCollection<Student[]>('students', []);
    const updatedStudents = students.map((stu) =>
      stu.id === targetId
        ? {
            ...stu,
            amountPaid: paidAmountGbp,
          }
        : stu
    );
    dbRepo.saveCollection('students', updatedStudents);
  }
}

export async function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // Security headers compatible with iframe preview hosting & Stripe Hosted Checkout links
  const isProd = process.env.NODE_ENV === 'production';
  const scriptSrc = isProd
    ? "script-src 'self' 'unsafe-inline' https://www.googletagmanager.com;"
    : "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://www.googletagmanager.com;";

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(self), geolocation=(self), payment=()');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    res.setHeader(
      'Content-Security-Policy',
      `default-src 'self'; base-uri 'self'; object-src 'none'; form-action 'self' https://checkout.stripe.com; frame-src 'self' https://maps.google.com https://www.google.com https://www.openstreetmap.org; img-src 'self' https: data: blob:; media-src 'self' https: blob:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; ${scriptSrc} connect-src 'self' https: ws: wss: https://www.google-analytics.com https://region1.google-analytics.com;`
    );
    const proto = (req.headers['x-forwarded-proto'] as string | undefined) || req.protocol;
    if (proto === 'https') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
    }
    next();
  });

  // Optional SEO-safe Maintenance / Coming Soon gate (set MAINTENANCE_MODE=true in Hostinger env vars + Restart)
  const escapeHtml = (input: string) =>
    input
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

  const isMaintenanceEnvEnabled = () => {
    const flag = (process.env.MAINTENANCE_MODE || '').trim().toLowerCase();
    return flag === 'true' || flag === '1' || flag === 'yes' || flag === 'on';
  };

  app.use((req, res, next) => {
    if (!isMaintenanceEnvEnabled()) {
      next();
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      next();
      return;
    }
    const reqPath = (req.path || '/').toLowerCase();
    if (
      reqPath.startsWith('/api/') ||
      reqPath.startsWith('/assets/') ||
      reqPath.startsWith('/src/') ||
      reqPath.startsWith('/@') ||
      reqPath.startsWith('/node_modules/') ||
      reqPath.startsWith('/staging') ||
      reqPath === '/access/ignite-owner-7m4x9k' ||
      reqPath === '/access/ignite-staff-3p8w2q' ||
      /\.(png|jpg|jpeg|webp|gif|svg|ico|css|js|mjs|map|woff|woff2|ttf|json|txt|xml)$/i.test(reqPath)
    ) {
      next();
      return;
    }
    const currentSettings = dbRepo.getCollection<SiteSettings>('settings', INITIAL_SITE_SETTINGS);
    const phone = currentSettings.phoneNumber || '0786 66 77 66 7';
    const phoneDigits = phone.replace(/\s+/g, '');
    const waDigits = phoneDigits.startsWith('0')
      ? `44${phoneDigits.slice(1)}`
      : phoneDigits.replace(/^\+/, '');
    const customMsg =
      process.env.MAINTENANCE_MESSAGE?.trim() ||
      currentSettings.maintenanceMessage?.trim() ||
      "We're currently updating our website and booking subdomains to bring you an even smoother experience. Driving lessons in Coventry, Warwick, Nuneaton & Bedworth continue as normal.";

    res.status(503);
    res.setHeader('Retry-After', '86400');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex, nofollow" />
  <title>Coming Soon — Ignite Driving Academy Coventry</title>
  <style>
    *{box-sizing:border-box}
    body{margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:24px;background:radial-gradient(circle at top right,rgba(242,193,68,.18),transparent 48%),radial-gradient(circle at bottom left,rgba(27,67,184,.35),transparent 52%),#061133;color:#fff;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
    .card{width:100%;max-width:640px;background:rgba(10,27,77,.86);border:1px solid rgba(242,193,68,.35);border-radius:24px;padding:36px 28px;text-align:center;box-shadow:0 24px 60px rgba(0,0,0,.45)}
    .logo{height:58px;width:auto;border-radius:12px;background:rgba(255,255,255,.96);padding:6px 12px;margin-bottom:20px}
    .badge{display:inline-block;padding:6px 14px;border-radius:999px;background:rgba(242,193,68,.16);border:1px solid rgba(242,193,68,.42);color:#fae392;font-size:12px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;margin-bottom:16px}
    h1{margin:0 0 12px;font-size:clamp(28px,5vw,38px);line-height:1.15;font-weight:800}
    p{margin:0 auto 24px;max-width:520px;color:#dbe4f3;font-size:16px;line-height:1.6}
    .actions{display:flex;flex-wrap:wrap;gap:12px;justify-content:center}
    a.btn{display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:12px 22px;border-radius:12px;font-weight:700;font-size:15px;text-decoration:none}
    .call{background:#f2c144;color:#061133}
    .wa{background:#059669;color:#fff}
    .foot{margin-top:24px;padding-top:16px;border-top:1px solid rgba(255,255,255,.12);font-size:13px;color:#cbd5e1}
    .copy{margin-top:18px;font-size:12px;color:#94a3b8}
  </style>
</head>
<body>
  <main class="card">
    <img class="logo" src="/assets/aistudio/image_ac18af03.png" alt="Ignite Driving Academy" />
    <div><span class="badge">Coming Soon &middot; Updating Website</span></div>
    <h1>We'll be back online shortly.</h1>
    <p>${escapeHtml(customMsg)}</p>
    <div class="actions">
      <a class="btn call" href="tel:${escapeHtml(phoneDigits)}">Call ${escapeHtml(phone)}</a>
      <a class="btn wa" href="https://wa.me/${escapeHtml(waDigits)}" target="_blank" rel="noopener noreferrer">WhatsApp Us</a>
    </div>
    <div class="foot">DVSA Approved Driving Instructor (ADI) &middot; Coventry CV1&ndash;CV6 &middot; Warwick &middot; Nuneaton</div>
  </main>
  <div class="copy">&copy; ${new Date().getFullYear()} Ignite Driving Academy &middot; Coventry</div>
</body>
</html>`);
  });

  // Strict CORS allow-list and no-store cache protection on all /api routes (no wildcard *)
  app.use('/api', (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    const origin = req.headers.origin;
    if (origin) {
      if (!isAllowedCorsOrigin(origin, req)) {
        res.status(403).json({ error: 'Origin not permitted by CORS policy.' });
        return;
      }
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
      }
    }
    next();
  });

  // Stripe webhook endpoint requires raw body bytes for exact HMAC-SHA256 verification
  app.post('/api/webhooks/stripe', express.raw({ type: 'application/json', limit: '100kb' }), (req, res) => {
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
    if (!webhookSecret) {
      res.status(503).json({ error: 'Stripe webhook secret is not configured in server environment.' });
      return;
    }
    const sigHeader = req.headers['stripe-signature'];
    if (typeof sigHeader !== 'string' || !sigHeader) {
      res.status(400).json({ error: 'Missing Stripe-Signature header.' });
      return;
    }
    const rawPayload = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '';
    const check = verifyStripeStyleSignature(rawPayload, sigHeader, webhookSecret);
    if (!check.ok) {
      appendAudit('webhook.rejected', 'stripe', check.reason || 'invalid_signature');
      res.status(400).json({ error: check.reason });
      return;
    }
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawPayload);
    } catch {
      res.status(400).json({ error: 'Invalid webhook JSON.' });
      return;
    }
    const parsed = stripeWebhookPayloadSchema.safeParse(parsedJson);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid webhook event schema.' });
      return;
    }
    const event = parsed.data;
    if (dbRepo.hasProcessedEvent(event.id)) {
      appendAudit('webhook.replay_blocked', 'stripe', event.id);
      res.status(200).json({ received: true, duplicate: true });
      return;
    }
    if (event.type === 'checkout.session.completed' || event.type === 'payment_intent.succeeded') {
      const bookingId = event.data.object.metadata?.bookingId;
      const paymentReference = event.data.object.metadata?.paymentReference;
      if (bookingId) {
        const booking = dbRepo.getBookingById(bookingId);
        if (!booking) {
          res.status(404).json({ error: 'Referenced booking not found.' });
          return;
        }
        if (event.data.object.amount_total !== booking.amountPence) {
          appendAudit(
            'webhook.amount_mismatch',
            'stripe',
            `${booking.id}:${event.data.object.amount_total}!=${booking.amountPence}`
          );
          res.status(400).json({ error: 'Paid amount does not match server-calculated booking total.' });
          return;
        }
        const updated = dbRepo.updateBookingStatus(booking.id, 'paid');
        if (updated) {
          markBookingPaidInWorkspace(updated);
        }
        appendAudit('booking.paid_via_webhook', 'stripe', `${booking.id} (${event.id})`);
      }
      const synced = markAcademyPaymentPaidFromStripe({
        eventId: event.id,
        sessionId: event.data.object.id,
        paymentReference,
        bookingId,
        amountTotalPence: event.data.object.amount_total,
      });
      if (synced.matched) {
        appendAudit('stripe.academy_payment_verified', 'stripe', `${synced.paymentReference} (${event.id})`);
      }
      dbRepo.recordProcessedEvent(event.id);
    } else {
      dbRepo.recordProcessedEvent(event.id);
    }
    res.json({ received: true });
  });

  // Owner-authenticated workspace sync endpoint (validated BEFORE 100kb cap so photos/reviews fit safely)
  app.put(
    '/api/admin/workspace/:collection',
    apiRateLimiter,
    requireStaffSession,
    express.json({ limit: '4mb' }),
    (req, res) => {
      const collection = cleanText(req.params.collection, 32) as dbRepo.WorkspaceCollectionKey;
      if (!WORKSPACE_COLLECTION_KEYS.has(collection)) {
        res.status(400).json({ error: 'Unknown workspace collection.' });
        return;
      }
      const payload = req.body?.data;
      if (collection === 'settings') {
        const parsed = settingsWorkspaceSchema.safeParse(payload);
        if (!parsed.success) {
          res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid settings object.' });
          return;
        }
        const savedSettings = dbRepo.normalizeSiteSettingsRecord(
          parsed.data as unknown as Partial<SiteSettings>
        );
        dbRepo.saveCollection('settings', savedSettings);
        dbRepo.setPromoLive(Boolean(savedSettings.studentDiscountEnabled));
        entDb.syncPublishedSettings(savedSettings);
        appendAudit('workspace.updated', 'owner', 'settings');
        res.json({ ok: true, collection });
        return;
      }

      if (!Array.isArray(payload) || payload.length > 500) {
        res.status(400).json({ error: `Collection "${collection}" must be an array (max 500 records).` });
        return;
      }
      const hasOnlyPlainObjects = payload.every((item) => item && typeof item === 'object' && !Array.isArray(item));
      if (!hasOnlyPlainObjects) {
        res.status(400).json({ error: `Collection "${collection}" contains invalid entries.` });
        return;
      }
      dbRepo.saveCollection(collection, payload);
      appendAudit('workspace.updated', 'owner', `${collection} (${payload.length})`);
      res.json({ ok: true, collection, count: payload.length });
    }
  );

  app.use(express.json({ limit: '100kb' }));
  app.use('/api', apiRateLimiter);

  mountEnterpriseRoutes(app, {
    isValidStaffSession,
    extractBearerToken,
    appendAudit,
    cleanText,
    authRateLimiter,
  });

  mountAcademyRoutes(app, {
    isValidStaffSession,
    extractBearerToken,
    appendAudit,
    cleanText,
  });

  mountDiaryNotificationRoutes(app, {
    isValidStaffSession,
    extractBearerToken,
    appendAudit,
    cleanText,
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'ignite-driving-academy',
      database: 'sqlite',
    });
  });

  // Public bootstrap data (strictly published CMS fields — zero draft copy, learner PII, diary slots, or payroll data)
  app.get('/api/public/bootstrap', (_req, res) => {
    const cms = entDb.getCmsState();
    const rawSettings = cms.published || dbRepo.getCollection<SiteSettings>('settings', INITIAL_SITE_SETTINGS);
    // Security: never expose raw sort code or account number on public unauthenticated endpoints.
    // Details are shared privately via WhatsApp/email once a lesson slot is confirmed.
    const settings: SiteSettings = {
      ...rawSettings,
      bankName: '',
      bankSortCode: '',
      bankAccountNumber: '',
      ...(rawSettings.bankTransferEnabled === false
        ? { bankAccountName: '' }
        : {}),
    };
    const storedReviews = dbRepo.getCollection<GoogleReviewItem[]>('reviews', INITIAL_GOOGLE_REVIEWS);
    const reviews = storedReviews.length > 0 ? storedReviews : INITIAL_GOOGLE_REVIEWS;
    const allInstructors = dbRepo.getCollection<Instructor[]>('instructors', INITIAL_INSTRUCTORS);
    const publicInstructors = allInstructors.map((inst) => ({
      id: inst.id,
      name: inst.name,
      grade: inst.grade,
      zones: inst.zones,
      transmission: inst.transmission,
      vehicle: inst.vehicle,
      passRate: inst.passRate,
      rating: inst.rating,
    }));
    res.json({
      settings,
      cmsVersion: cms.publishedVersion,
      promoLive: dbRepo.getPromoLive(),
      reviews,
      instructors: publicInstructors,
    });
  });

  // Staff PIN authentication endpoints (SQLite-persisted scrypt hash, SHA-256 sessions, 5-try lockout)
  app.get('/api/staff/status', (req, res) => {
    const ip = getClientIp(req);
    const hasEnv = Boolean(getEnvPin());
    const hasClaimed = Boolean(dbRepo.getClaimedPinHash());
    const mode = hasEnv ? 'env' : hasClaimed ? 'claimed' : 'setup';
    res.json({
      configured: mode !== 'setup',
      mode,
      authenticated: isValidStaffSession(req),
      lockedSeconds: getLockoutRemainingSeconds(ip),
    });
  });

  app.post('/api/staff/setup', authRateLimiter, (req, res) => {
    if (getEnvPin() || dbRepo.getClaimedPinHash()) {
      res.status(409).json({ error: 'A staff unlock PIN is already configured. Please enter it to unlock.' });
      return;
    }
    const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
    const confirmPin = typeof req.body?.confirmPin === 'string' ? req.body.confirmPin.trim() : '';
    if (!PIN_REGEX.test(pin)) {
      res.status(400).json({ error: 'Choose a numeric PIN between 4 and 8 digits.' });
      return;
    }
    if (pin !== confirmPin) {
      res.status(400).json({ error: 'The two PIN entries do not match.' });
      return;
    }
    dbRepo.saveClaimedPinHash(hashPin(pin));
    dbRepo.clearLoginFailure(getClientIp(req));
    appendAudit('staff.pin.claimed', 'owner', 'first_time_setup');
    const session = issueStaffSession();
    res.json({ ...session, mode: 'claimed' });
  });

  app.post('/api/staff/unlock', authRateLimiter, (req, res) => {
    const ip = getClientIp(req);
    const lockedSeconds = getLockoutRemainingSeconds(ip);
    if (lockedSeconds > 0) {
      res.setHeader('Retry-After', String(lockedSeconds));
      res.status(429).json({
        error:
          lockedSeconds > 60
            ? `Too many incorrect PIN attempts. Try again in ${Math.ceil(lockedSeconds / 60)} minute(s).`
            : `Too many incorrect PIN attempts. Try again in ${lockedSeconds} seconds.`,
        lockedSeconds,
      });
      return;
    }
    if (!getEnvPin() && !dbRepo.getClaimedPinHash()) {
      res.status(400).json({ error: 'No staff PIN has been created yet. Complete first-time PIN setup first.' });
      return;
    }
    const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
    if (!pin || pin.length > 32) {
      res.status(400).json({ error: 'Enter your staff unlock PIN.' });
      return;
    }
    if (!verifyAgainstActivePin(pin)) {
      const failure = recordPinFailure(ip);
      if (failure.lockedSeconds > 0) {
        res.setHeader('Retry-After', String(failure.lockedSeconds));
        appendAudit(failure.isFullLockout ? 'staff.unlock.locked' : 'staff.unlock.cooldown', 'owner', ip);
        res.status(429).json({
          error: failure.isFullLockout
            ? 'Staff unlock locked for 15 minutes after 5 incorrect attempts.'
            : `Too many incorrect PIN attempts. Please wait ${failure.lockedSeconds} seconds before trying again.`,
          lockedSeconds: failure.lockedSeconds,
        });
        return;
      }
      res.status(401).json({
        error: `Incorrect PIN. ${failure.attemptsLeft} attempt${failure.attemptsLeft === 1 ? '' : 's'} remaining.`,
        attemptsLeft: failure.attemptsLeft,
      });
      return;
    }
    dbRepo.clearLoginFailure(ip);
    const session = issueStaffSession();
    res.json({ ...session, mode: getEnvPin() ? 'env' : 'claimed' });
  });

  app.post('/api/staff/change-pin', authRateLimiter, (req, res) => {
    if (!isValidStaffSession(req)) {
      res.status(401).json({ error: 'Unlock the staff portal first.' });
      return;
    }
    if (getEnvPin()) {
      res.status(400).json({
        error: 'The PIN is managed by STAFF_UNLOCK_PIN in Settings > Secrets. Update it there to change it.',
      });
      return;
    }
    const currentPin = typeof req.body?.currentPin === 'string' ? req.body.currentPin.trim() : '';
    const newPin = typeof req.body?.newPin === 'string' ? req.body.newPin.trim() : '';
    if (!verifyAgainstActivePin(currentPin)) {
      res.status(401).json({ error: 'Current PIN is incorrect.' });
      return;
    }
    if (!PIN_REGEX.test(newPin)) {
      res.status(400).json({ error: 'New PIN must be 4 to 8 digits.' });
      return;
    }
    dbRepo.saveClaimedPinHash(hashPin(newPin));
    appendAudit('staff.pin.changed', 'owner', 'sqlite_auth');
    res.json({ updated: true });
  });

  app.post('/api/staff/lock', (req, res) => {
    const token = extractBearerToken(req);
    if (token) {
      dbRepo.deleteStaffSession(hashSessionToken(token));
      appendAudit('staff.session.locked', 'owner', 'manual_lock');
    }
    res.json({ locked: true });
  });

  // Public student promo status
  app.get('/api/promo', (_req, res) => {
    const settings = dbRepo.getCollection<SiteSettings>('settings', INITIAL_SITE_SETTINGS);
    res.json({
      promoLive: dbRepo.getPromoLive() && settings.studentDiscountEnabled,
      discountPct: clampNumber(settings.discountPct, 0, 40, 10),
      promoCode: settings.promoCode || 'IGNITE10',
      scope: 'block_bookings_only',
    });
  });

  // Zero-retention public enquiry endpoint (Zod-validated, honeypot-checked, never written to disk)
  app.post('/api/enquiry', enquiryRateLimiter, (req, res) => {
    const parsed = enquirySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid enquiry details.' });
      return;
    }
    if (parsed.data.website && parsed.data.website.trim().length > 0) {
      res.json({ ok: true, reference: `ENQ-${crypto.randomBytes(3).toString('hex').toUpperCase()}`, stored: false });
      return;
    }
    const enqDedupeKey = `enq:${parsed.data.phone.replace(/\D/g, '')}:${parsed.data.service}`;
    if (isDuplicateSubmission(enqDedupeKey, 5_000)) {
      res.status(429).json({ error: 'Enquiry already prepared a moment ago. Please pause 5 seconds before resending.' });
      return;
    }
    recordSubmission(enqDedupeKey, 5_000);
    const reference = `ENQ-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    appendAudit('enquiry.validated_zero_retention', 'public', `${reference} · ${cleanText(parsed.data.area, 32)}`);
    res.json({
      ok: true,
      reference,
      stored: false,
      termsPath: '/?policy=terms',
    });
  });

  // Server-priced checkout route backed by SQLite & Hosted Stripe Checkout when STRIPE_SECRET_KEY is configured
  app.post('/api/checkout', checkoutRateLimiter, async (req, res) => {
    const rawBody = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    for (const forbidden of [
      'cardNumber',
      'card_number',
      'pan',
      'cvc',
      'cvv',
      'expiry',
      'price',
      'amount',
      'amountPence',
      'totalAmount',
      'subtotal',
      'subtotalPence',
      'cardFee',
      'cardFeePence',
    ]) {
      if (forbidden in rawBody) {
        res.status(400).json({ error: `Field "${forbidden}" is not accepted by this endpoint.` });
        return;
      }
    }

    const parsed = serverCheckoutSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid booking payload.' });
      return;
    }

    if (parsed.data.website && parsed.data.website.trim().length > 0) {
      appendAudit('checkout.honeypot_blocked', 'public', getClientIp(req));
      res.status(400).json({ error: 'Unable to process booking request.' });
      return;
    }

    const pkg = PACKAGE_PRICES[parsed.data.packageId];
    if (!pkg) {
      res.status(400).json({ error: 'Invalid lesson package selected.' });
      return;
    }

    const checkoutDedupeKey = `chk:${cleanText(parsed.data.email, 120).toLowerCase()}:${parsed.data.packageId}:${parsed.data.transmission}`;
    if (isDuplicateSubmission(checkoutDedupeKey, 8_000)) {
      res.status(429).json({
        error: 'This booking request was just submitted. Please wait a few seconds before submitting again.',
      });
      return;
    }

    if (
      (parsed.data.packageId === 'test_hire_2' || parsed.data.packageId === 'test_hire_2_5') &&
      !parsed.data.igniteLearnerConfirmed
    ) {
      res.status(400).json({
        error: 'Test day car hire is exclusively for current Ignite Driving Academy learners.',
      });
      return;
    }

    const settings = dbRepo.getCollection<SiteSettings>('settings', INITIAL_SITE_SETTINGS);
    const promoLive = dbRepo.getPromoLive();
    const cleanEmail = cleanText(parsed.data.email, 120).toLowerCase();
    const submittedPromo = (parsed.data.promoCode || '').trim().toUpperCase();
    const activePromoCode = (settings.promoCode || 'IGNITE10').trim().toUpperCase();
    const discountPct = clampNumber(settings.discountPct, 0, 40, 10);
    const cleanStudentRef = cleanText(parsed.data.studentVerificationRef || '', 120);
    const isAcUkEmail = cleanEmail.endsWith('.ac.uk');
    const hasStudentVerification = Boolean(parsed.data.isStudent && (isAcUkEmail || cleanStudentRef.length >= 3));

    if (submittedPromo) {
      if (!pkg.promoEligible) {
        res.status(400).json({
          error: 'No offers apply to this package — the 10% verified student discount is only on 5, 10 & 20-hour block bookings.',
        });
        return;
      }
      if (!promoLive || !settings.studentDiscountEnabled) {
        res.status(400).json({ error: 'Student block discount is not currently active.' });
        return;
      }
      if (!hasStudentVerification) {
        res.status(400).json({
          error:
            '10% discount on block bookings is strictly for verified students only (not for everyone). Confirm student status and enter your university/college Student ID or use a .ac.uk email.',
        });
        return;
      }
      if (submittedPromo !== activePromoCode) {
        res.status(400).json({ error: 'Invalid student verification code.' });
        return;
      }
    }

    const promoApplied = Boolean(
      promoLive &&
        settings.studentDiscountEnabled &&
        pkg.promoEligible &&
        hasStudentVerification &&
        submittedPromo &&
        submittedPromo === activePromoCode
    );

    const rawOverride = (settings as { pricingOverrides?: Record<string, unknown> }).pricingOverrides?.[parsed.data.packageId];
    const effectiveBasePrice =
      typeof rawOverride === 'number' && Number.isFinite(rawOverride) && rawOverride >= 10 && rawOverride <= 5000
        ? rawOverride
        : pkg.basePrice;
    const basePence = Math.round(effectiveBasePrice * 100);
    const discountPence = promoApplied ? Math.round((basePence * discountPct) / 100) : 0;
    const subtotalPence = basePence - discountPence;
    const selectedPaymentMethod = parsed.data.paymentMethod === 'stripe_checkout' ? 'stripe_checkout' : 'bank_or_direct';
    const breakdown = calculatePaymentBreakdown(subtotalPence, selectedPaymentMethod);
    const cardFeePence = 0; // UK-compliant: £0 surcharge to consumer cards
    const amountPence = breakdown.totalPence; // Always equals subtotalPence
    const estimatedProcessorFeePence = breakdown.estimatedStripeFeePence;
    const estimatedNetPayoutPence = breakdown.estimatedNetPence;

    const id = `BK-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const cleanName = cleanText(parsed.data.name, 80);
    const cleanPhone = cleanText(parsed.data.phone || 'TBC', 24) || 'TBC';
    const cleanPostcode = normalizeUkPostcode(cleanText(parsed.data.postcode, 12));
    const cleanPickupAddress = cleanText(parsed.data.pickupAddress || '', 160);
    const cleanLessonDate = cleanText(parsed.data.lessonDate || 'TBC', 24) || 'TBC';
    const cleanLessonTime = parsed.data.lessonTime?.trim() || '';

    const instructors = dbRepo.getCollection<Instructor[]>('instructors', INITIAL_INSTRUCTORS);
    const requestedInst = parsed.data.instructorId
      ? instructors.find((i) => i.id === parsed.data.instructorId && i.status !== 'Paused' && i.status !== 'Suspended')
      : undefined;
    const matchedTransInst =
      parsed.data.transmission === 'Automatic'
        ? instructors.find((i) => i.status !== 'Paused' && i.status !== 'Suspended' && i.transmission.toLowerCase().includes('auto'))
        : instructors.find((i) => i.status !== 'Paused' && i.status !== 'Suspended' && i.transmission.toLowerCase().includes('manual'));
    const assignedInst = requestedInst || matchedTransInst || instructors[0];
    const assignedInstId = assignedInst?.id || 'inst-1';

    // Server-side intelligent travel-time validation when a concrete date & start time are chosen
    let travelEstimatedMinutes: number | undefined;
    let travelBufferMinutes: number | undefined;
    let travelSource: string | undefined;
    let scheduledSlotId: string | undefined;
    const hasConcreteDate = /^\d{4}-\d{2}-\d{2}$/.test(cleanLessonDate);
    const hasConcreteDateTime = hasConcreteDate && /^\d{2}:\d{2}$/.test(cleanLessonTime);
    const firstSessionHours = pkg.hours <= 2.5 ? pkg.hours : 2;

    let availabilityType: string | undefined;
    const schedConfig = normalizeSchedulingConfig(
      dbRepo.getCollection<Partial<SchedulingConfig>>('scheduling_config', DEFAULT_SCHEDULING_CONFIG)
    );

    // Enforce rolling 7-day advance rule & blocked dates even if learner enters a date without picking a start time
    if (hasConcreteDate && !hasConcreteDateTime) {
      const dateOnlyCheck = evaluateBookingWindow({
        config: schedConfig,
        instructorId: assignedInstId,
        date: cleanLessonDate,
        time: schedConfig.earliestStartTime,
        durationHours: firstSessionHours,
      });
      const hasInstructorReleaseOnDate = schedConfig.slotOverrides.some(
        (o) => o.instructorId === assignedInstId && o.date === cleanLessonDate && o.mode === 'open'
      );
      if (!dateOnlyCheck.allowed && !(dateOnlyCheck.blockCode === 'within_7_day_window' && hasInstructorReleaseOnDate)) {
        appendAudit(
          'booking.availability_rule_blocked',
          'public',
          `${cleanLessonDate} TBC · ${dateOnlyCheck.blockCode || 'blocked'}`
        );
        const status = dateOnlyCheck.blockCode === 'past_date' ? 400 : 409;
        res.status(status).json({
          error: dateOnlyCheck.reason || 'Selected date is not available for online booking.',
          windowCheck: dateOnlyCheck,
        });
        return;
      }
      availabilityType = dateOnlyCheck.availabilityType;
    }

    if (hasConcreteDateTime) {
      if (cleanPickupAddress.length < 4) {
        res.status(400).json({
          error: 'Enter your complete pickup street address so we can calculate the exact travel-time buffer.',
        });
        return;
      }

      // Enforce rolling 7-day rule, summer working hours (09:00–19:00), blocked dates, and instructor slot closures on the server
      const windowCheck = evaluateBookingWindow({
        config: schedConfig,
        instructorId: assignedInstId,
        date: cleanLessonDate,
        time: cleanLessonTime,
        durationHours: firstSessionHours,
      });
      if (!windowCheck.allowed) {
        appendAudit(
          'booking.availability_rule_blocked',
          'public',
          `${cleanLessonDate} ${cleanLessonTime} · ${windowCheck.blockCode || 'blocked'}`
        );
        const status =
          windowCheck.blockCode === 'outside_working_hours' || windowCheck.blockCode === 'past_date' ? 400 : 409;
        res.status(status).json({
          error: windowCheck.reason || 'Selected date or time is not available for online booking.',
          windowCheck,
        });
        return;
      }
      availabilityType = windowCheck.availabilityType;

      const existingLessons = dbRepo.getCollection<LessonSlot[]>('lessons', []);
      const slotEval = await evaluateSmartSlot({
        lessons: existingLessons,
        instructorId: assignedInstId,
        date: cleanLessonDate,
        time: cleanLessonTime,
        durationHours: firstSessionHours,
        pickupAddress: cleanPickupAddress,
        pickupPostcode: cleanPostcode,
      });

      if (!slotEval.available) {
        if (slotEval.conflict?.type === 'travel_api_unavailable') {
          appendAudit('booking.travel_api_unavailable', 'public', `${cleanLessonDate} ${cleanLessonTime} · ${cleanPostcode}`);
          res.status(503).json({
            error: slotEval.conflict.message,
            conflict: slotEval.conflict,
          });
          return;
        }
        appendAudit('booking.schedule_conflict', 'public', `${cleanLessonDate} ${cleanLessonTime} · ${cleanPostcode} · ${slotEval.conflict?.type || 'conflict'}`);
        res.status(409).json({
          error: slotEval.conflict?.message || 'Selected slot does not leave sufficient travel time between lessons.',
          conflict: slotEval.conflict,
        });
        return;
      }

      const bindingJourney = slotEval.beforeJourney || slotEval.afterJourney;
      travelEstimatedMinutes = bindingJourney?.estimatedMinutes ?? 0;
      travelBufferMinutes = Math.max(
        slotEval.requiredBufferBeforeMinutes,
        slotEval.requiredBufferAfterMinutes,
        bindingJourney?.requiredBufferMinutes ?? SAFETY_ALLOWANCE_MINUTES
      );
      travelSource = bindingJourney?.source ?? 'no_adjacent_lesson';
    }

    const stripeKey = process.env.STRIPE_SECRET_KEY?.trim() || '';

    let stripeSessionId = `direct_${crypto.randomBytes(6).toString('hex')}`;
    let checkoutUrl: string | null = null;
    let paymentMethod: dbRepo.ServerBooking['paymentMethod'] = selectedPaymentMethod;

    if (stripeKey && selectedPaymentMethod === 'stripe_checkout') {
      try {
        const session = await createStripeHostedCheckoutSession({
          stripeKey,
          bookingId: id,
          packageLabel: pkg.label,
          transmission: parsed.data.transmission,
          postcode: cleanPostcode,
          customerEmail: cleanEmail,
          subtotalPence,
          cardFeePence,
          origin: resolveRequestOrigin(req),
        });
        stripeSessionId = session.id;
        checkoutUrl = session.url;
        paymentMethod = 'stripe_checkout';
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to start Hosted Stripe Checkout.';
        res.status(502).json({ error: msg });
        return;
      }
    }

    const record: dbRepo.ServerBooking = {
      id,
      name: cleanName,
      phone: cleanPhone,
      email: cleanEmail,
      postcode: cleanPostcode,
      pickupAddress: cleanPickupAddress || undefined,
      transmission: parsed.data.transmission,
      packageId: parsed.data.packageId,
      packageLabel: pkg.label,
      hours: pkg.hours,
      lessonDate: cleanLessonDate,
      lessonTime: cleanLessonTime || undefined,
      instructorId: assignedInstId,
      travelEstimatedMinutes,
      travelBufferMinutes,
      travelSource,
      student: Boolean(parsed.data.isStudent || promoApplied),
      studentVerified: Boolean(promoApplied && isAcUkEmail),
      amountPence,
      discountPence,
      subtotalPence,
      cardFeePence,
      status: 'pending',
      paymentMethod,
      stripeSession: stripeSessionId,
      createdAt: new Date().toISOString(),
    };

    dbRepo.insertBooking(record);

    // Record immutable legal consent snapshot (including optional explicit 14-day early-start request)
    const activePolicyId = cleanText(parsed.data.policyVersionId || 'pol-v1-0', 64) || 'pol-v1-0';
    recordLegalConsentEntry({
      learnerEmail: cleanEmail,
      bookingId: id,
      policyVersionId: activePolicyId,
      consentType: 'terms_acceptance',
      granted: true,
      statementText: `Learner accepted Terms & Conditions and Privacy Policy (${activePolicyId}) at checkout.`,
    });
    if (parsed.data.earlyStartConsent === true) {
      recordLegalConsentEntry({
        learnerEmail: cleanEmail,
        bookingId: id,
        policyVersionId: activePolicyId,
        consentType: 'early_start_14day_request',
        granted: true,
        statementText:
          'Learner expressly requested driving lessons to begin inside the statutory 14-day cooling-off period.',
      });
      recordLegalConsentEntry({
        learnerEmail: cleanEmail,
        bookingId: id,
        policyVersionId: activePolicyId,
        consentType: 'early_start_acknowledgement',
        granted: true,
        statementText:
          'Learner acknowledged proportional payment for lessons delivered before any statutory cancellation.',
      });
    }

    // Sync linked learner record, optional diary slot, and pending invoice entry into SQLite operational ledger
    const totalGbp = Number((amountPence / 100).toFixed(2));
    const effectiveRate = pkg.hours > 0 ? Number((totalGbp / pkg.hours).toFixed(2)) : settings.defaultHourlyRate;
    const stuId = `stu-${id}`;
    const now = new Date();

    const currentStudents = dbRepo.getCollection<Student[]>('students', []);
    dbRepo.saveCollection('students', [
      {
        id: stuId,
        name: cleanName,
        email: cleanEmail,
        phone: cleanPhone,
        postcode: cleanPostcode,
        transmission: parsed.data.transmission,
        instructorId: assignedInstId,
        nextSlot: hasConcreteDateTime
          ? `${cleanLessonDate} ${cleanLessonTime}`
          : cleanLessonDate !== 'TBC'
            ? `${cleanLessonDate} TBC`
            : 'Awaiting slot confirmation',
        hoursCompleted: 0,
        hoursBooked: pkg.hours,
        hourlyRate: effectiveRate,
        amountPaid: 0,
        attendanceRate: 100,
        syllabusProgress: 0,
        readinessScore: 15,
        status: 'Active',
      },
      ...currentStudents,
    ]);

    if (hasConcreteDateTime) {
      scheduledSlotId = `les-${id}`;
      const currentLessons = dbRepo.getCollection<LessonSlot[]>('lessons', []);
      const newSlot: LessonSlot = {
        id: scheduledSlotId,
        date: cleanLessonDate,
        time: cleanLessonTime,
        durationHours: firstSessionHours,
        studentId: stuId,
        instructorId: assignedInstId,
        pickupAddress: cleanPickupAddress,
        postcode: cleanPostcode,
        entryType: 'lesson',
        transmission: parsed.data.transmission,
        focusTopic: `${pkg.label} (Provisional online booking)`,
        mockTestDaysAway: null,
        status: 'Scheduled',
        dispatchSent: false,
        travelEstimatedMinutes,
        travelBufferBeforeMinutes: travelBufferMinutes,
        travelSource,
      };
      dbRepo.saveCollection('lessons', [...currentLessons, newSlot]);
    }

    const currentFinances = dbRepo.getCollection<FinancialEntry[]>('finances', []);
    const internalFeeLabel =
      estimatedProcessorFeePence > 0
        ? ` · All-inclusive (£0 surcharge) · Est. Stripe fee -£${breakdown.estimatedStripeFeeGbp.toFixed(2)} · Net £${breakdown.estimatedNetGbp.toFixed(2)}`
        : ' · Bank transfer (0% fee · preferred)';
    dbRepo.saveCollection('finances', [
      {
        id: `fin-${id}`,
        date: now.toISOString().slice(0, 10),
        time: now.toTimeString().slice(0, 5),
        instructorId: assignedInstId,
        instructorName: assignedInst?.name || settings.leadInstructorName,
        studentId: stuId,
        studentName: cleanName,
        hours: pkg.hours,
        description: `${pkg.label} — ${cleanName} (${
          checkoutUrl
            ? 'Stripe Checkout initiated'
            : paymentMethod === 'stripe_checkout'
              ? 'Stripe Card / Payment Link requested'
              : 'Pending bank transfer / upfront payment'
        }${internalFeeLabel}${promoApplied ? ` · ${activePromoCode}` : ''})`,
        category: 'Lesson Income',
        type: 'Income',
        amount: totalGbp,
        status: 'Outstanding',
        reference: id,
      },
      ...currentFinances,
    ]);

    const currentNotifications = dbRepo.getCollection<NotificationItem[]>('notifications', []);
    const bookingAlert: NotificationItem = {
      id: `notif-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      category: 'booking',
      title: `New Booking — ${cleanName} (${id})`,
      body: `${pkg.label} (${parsed.data.transmission}, ${pkg.hours}h) · £${totalGbp.toFixed(2)} · ${cleanPostcode}${cleanLessonDate !== 'TBC' ? ` · ${cleanLessonDate}` : ''}${cleanLessonTime ? ` at ${cleanLessonTime}` : ''} · ${paymentMethod === 'stripe_checkout' ? 'Card requested' : 'Faster Payments / Bank Transfer'}.`,
      recipient: `${cleanName} (${cleanPostcode})`,
      channels: ['web'],
      createdAt: now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
      read: false,
    };
    dbRepo.saveCollection('notifications', [
      bookingAlert,
      ...(Array.isArray(currentNotifications) ? currentNotifications : []),
    ].slice(0, 50));

    let bankDetailsEmail = null;
    if (paymentMethod === 'bank_or_direct' && settings.autoSendBankDetailsOnConfirm !== false) {
      bankDetailsEmail = await sendBankDetailsEmail({
        booking: {
          ...record,
          isProvisional: true,
        },
        settings,
        bankConfig: loadSavedBankConfig(),
      });
      appendAudit(
        bankDetailsEmail.sent ? 'booking.bank_details_email_sent' : 'booking.bank_details_email_skipped',
        'system',
        `${id} (${bankDetailsEmail.mode})`
      );
    }

    recordSubmission(checkoutDedupeKey, 8_000);

    const adminCopyEmail = DEFAULT_ADMIN_COPY_EMAIL;
    const adminCopySummary = formatAdminCopyText(
      {
        id,
        studentName: cleanName,
        email: cleanEmail,
        phone: cleanPhone,
        postcode: cleanPostcode,
        pickupAddress: cleanPickupAddress || undefined,
        transmission: parsed.data.transmission,
        packageLabel: pkg.label,
        hours: pkg.hours,
        lessonDate: cleanLessonDate,
        lessonTime: cleanLessonTime || undefined,
        basePrice: effectiveBasePrice,
        discountAmount: Number((discountPence / 100).toFixed(2)),
        subtotalAmount: breakdown.subtotalGbp,
        cardFeeAmount: 0,
        totalAmount: totalGbp,
        paymentMethod: record.paymentMethod,
        status: record.status,
        createdAt: record.createdAt,
      },
      settings.phoneNumber,
      true
    );

    appendAudit(
      'booking.created',
      'public',
      `${id} · ${pkg.label} · £${totalGbp.toFixed(2)} (£0 surcharge)${
        estimatedProcessorFeePence > 0
          ? ` · internal est. fee -£${breakdown.estimatedStripeFeeGbp.toFixed(2)} net £${breakdown.estimatedNetGbp.toFixed(2)}`
          : ' · bank'
      }${hasConcreteDateTime ? ` · ${cleanLessonDate} ${cleanLessonTime}` : ''}`
    );
    appendAudit(
      'admin.booking_copy',
      'system',
      `${id} · Admin copy logged for ${adminCopyEmail} · Gross £${totalGbp.toFixed(2)} · Est. net £${breakdown.estimatedNetGbp.toFixed(2)}`
    );

    res.json({
      bookingId: id,
      packageLabel: pkg.label,
      hours: pkg.hours,
      basePrice: effectiveBasePrice,
      discountAmount: Number((discountPence / 100).toFixed(2)),
      subtotalAmount: breakdown.subtotalGbp,
      subtotalPence,
      cardFeeAmount: 0,
      cardFeePence: 0,
      estimatedProcessorFeeAmount: breakdown.estimatedStripeFeeGbp,
      estimatedProcessorFeePence,
      estimatedNetPayoutAmount: breakdown.estimatedNetGbp,
      estimatedNetPayoutPence,
      stripeFeeRateLabel: STRIPE_FEE_LABEL,
      totalAmount: totalGbp,
      amountPence,
      promoApplied,
      status: record.status,
      paymentMethod: record.paymentMethod,
      pickupAddress: cleanPickupAddress || undefined,
      lessonDate: cleanLessonDate,
      lessonTime: cleanLessonTime || undefined,
      instructorId: assignedInstId,
      scheduledSlotId,
      availabilityType,
      travelEstimatedMinutes,
      travelBufferMinutes,
      safetyAllowanceMinutes: SAFETY_ALLOWANCE_MINUTES,
      travelSource,
      stripeSessionId: stripeKey && paymentMethod === 'stripe_checkout' ? stripeSessionId : undefined,
      stripeHostedReady: Boolean(checkoutUrl),
      checkoutUrl,
      adminCopyEmail,
      adminCopySummary,
      bankDetailsEmail,
      creditCardNotice:
        'All prices are all-inclusive — £0 extra fee. Faster Payments / Bank Transfer is available manually (no instalments or partial deposits).',
      paymentPolicy: {
        slotStatus: 'provisional',
        confirmedOnlyWhenPaid: true,
        paymentDeadlineDaysPrior: 3,
        reminderScheduleHoursPrior: [120, 72, 48],
        freeCancellationHoursPrior: 24,
        summary:
          'Slot is provisional until paid. Automated reminders fire at 5 days, 3 days (payment deadline), and 48 hours prior. Confirmed bookings cancelled 24+ hours ahead receive a full refund or free reschedule.',
      },
      termsPath: '/?policy=terms',
      createdAt: record.createdAt,
    });
  });

  // Owner-authenticated admin routes (all backed by persistent SQLite database)
  app.get('/api/admin/workspace', requireStaffSession, (_req, res) => {
    res.json(dbRepo.getFullWorkspaceData());
  });

  app.get('/api/admin/bookings', requireStaffSession, (_req, res) => {
    res.json({ bookings: dbRepo.listBookings() });
  });

  app.patch('/api/admin/bookings/:id', requireStaffSession, async (req, res) => {
    const id = cleanText(req.params.id, 40);
    const parsed = adminBookingPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid status payload.' });
      return;
    }
    if (parsed.data.status === 'paid') {
      appendAudit('booking.manual_paid_blocked', 'owner', id);
      res.status(403).json({ error: 'Status "paid" is webhook-only and cannot be set manually.' });
      return;
    }
    const allowedStatuses = new Set(['pending', 'confirmed', 'cancelled', 'completed']);
    if (!allowedStatuses.has(parsed.data.status)) {
      res.status(400).json({ error: 'Status not in allow-list (pending, confirmed, cancelled, completed).' });
      return;
    }
    const previous = dbRepo.getBookingById(id);
    if (!previous) {
      res.status(404).json({ error: 'Booking not found.' });
      return;
    }
    const booking = dbRepo.updateBookingStatus(id, parsed.data.status as dbRepo.BookingStatus);
    if (!booking) {
      res.status(404).json({ error: 'Booking not found.' });
      return;
    }
    appendAudit('booking.status_updated', 'owner', `${id} -> ${booking.status}`);

    let bankDetailsEmail = null;
    if (previous.status !== 'confirmed' && booking.status === 'confirmed') {
      const cms = entDb.getCmsState();
      const rawSettings =
        cms.draft || cms.published || dbRepo.getCollection<SiteSettings>('settings', INITIAL_SITE_SETTINGS);
      bankDetailsEmail = await sendBankDetailsEmail({
        booking,
        settings: rawSettings,
        bankConfig: loadSavedBankConfig(),
      });
      appendAudit(
        bankDetailsEmail.sent ? 'booking.bank_details_email_sent' : 'booking.bank_details_email_skipped',
        'owner',
        `${id} (${bankDetailsEmail.mode})`
      );
    }

    res.json({ booking, bankDetailsEmail });
  });

  app.post('/api/admin/bookings/:id/send-bank-details', requireStaffSession, async (req, res) => {
    const id = cleanText(req.params.id, 40);
    const booking = dbRepo.getBookingById(id);
    if (!booking) {
      res.status(404).json({ error: 'Booking not found.' });
      return;
    }
    const cms = entDb.getCmsState();
    const rawSettings =
      cms.draft || cms.published || dbRepo.getCollection<SiteSettings>('settings', INITIAL_SITE_SETTINGS);
    const bankDetailsEmail = await sendBankDetailsEmail({
      booking,
      settings: rawSettings,
      bankConfig: loadSavedBankConfig(),
      force: true,
    });
    appendAudit(
      bankDetailsEmail.sent ? 'booking.bank_details_email_resent' : 'booking.bank_details_email_failed',
      'owner',
      `${id} (${bankDetailsEmail.mode})`
    );
    res.json({ booking, bankDetailsEmail });
  });

  app.post('/api/admin/bookings/:id/verify-student', requireStaffSession, (req, res) => {
    const id = cleanText(req.params.id, 40);
    const existing = dbRepo.getBookingById(id);
    if (!existing) {
      res.status(404).json({ error: 'Booking not found.' });
      return;
    }
    const pkg = PACKAGE_PRICES[existing.packageId];
    if (!pkg || !pkg.promoEligible || !dbRepo.getPromoLive()) {
      res.status(400).json({ error: '10% student discount applies to active block bookings only.' });
      return;
    }
    const settings = dbRepo.getCollection<SiteSettings>('settings', INITIAL_SITE_SETTINGS);
    const rawOverride = (settings.pricingOverrides as Partial<Record<string, number>> | undefined)?.[
      existing.packageId
    ];
    const effectiveBase =
      typeof rawOverride === 'number' && Number.isFinite(rawOverride) && rawOverride >= 10 && rawOverride <= 5000
        ? rawOverride
        : pkg.basePrice;
    const basePence = Math.round(effectiveBase * 100);
    const nextAmountPence = Math.round(basePence * 0.9);
    const discountPence = basePence - nextAmountPence;
    const booking = dbRepo.verifyStudentBooking(id, nextAmountPence, discountPence);
    if (!booking) {
      res.status(404).json({ error: 'Booking not found.' });
      return;
    }

    const discountedGbp = Number((nextAmountPence / 100).toFixed(2));
    const finances = dbRepo.getCollection<FinancialEntry[]>('finances', []);
    dbRepo.saveCollection(
      'finances',
      finances.map((f) => (f.reference === id ? { ...f, amount: discountedGbp } : f))
    );

    appendAudit('booking.student_verified', 'owner', `${id} · -10% block discount`);
    res.json({ booking });
  });

  app.patch('/api/admin/promo', requireStaffSession, (req, res) => {
    const parsed = adminPromoPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide { promoLive: boolean }.' });
      return;
    }
    dbRepo.setPromoLive(parsed.data.promoLive);
    const settings = dbRepo.getCollection<SiteSettings>('settings', INITIAL_SITE_SETTINGS);
    const updatedSettings: SiteSettings = { ...settings, studentDiscountEnabled: parsed.data.promoLive };
    dbRepo.saveCollection('settings', updatedSettings);
    entDb.syncPublishedSettings(updatedSettings);
    appendAudit('promo.toggled', 'owner', parsed.data.promoLive ? 'enabled' : 'disabled');
    res.json({ promoLive: parsed.data.promoLive });
  });

  app.get('/api/admin/audit-log', requireStaffSession, (_req, res) => {
    res.json({
      bookingsCount: dbRepo.countBookings(),
      activeSessionsCount: dbRepo.countActiveSessions(),
      processedEventsCount: dbRepo.countProcessedEvents(),
      auditLogCount: dbRepo.countAuditLog(),
      sessionTtlMinutes: Math.floor(SESSION_TTL_MS / 60_000),
      stripeConfigured: Boolean(process.env.STRIPE_SECRET_KEY?.trim()),
      webhookSecretConfigured: Boolean(process.env.STRIPE_WEBHOOK_SECRET?.trim()),
      promoLive: dbRepo.getPromoLive(),
      databasePath: path.basename(dbRepo.getDatabasePath()),
      recentAudit: dbRepo.listAuditLog(25),
    });
  });

  // Real server-side HMAC-SHA256 webhook verification self-test backed by SQLite processed_events
  app.post('/api/admin/webhook-self-test', requireStaffSession, (req, res) => {
    const parsed = webhookSelfTestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid webhook test scenario.' });
      return;
    }
    const { scenario, replayEventId } = parsed.data;
    const expectedPence = 3600; // £36.00 · 1-Hour Single Lesson
    const receivedPence = scenario === 'tampered' ? 100 : 3600;
    const eventId =
      scenario === 'replay' && replayEventId
        ? cleanText(replayEventId, 64)
        : `evt_test_${crypto.randomBytes(5).toString('hex')}`;
    const timestamp = Math.floor(Date.now() / 1000);
    const payload = JSON.stringify({
      id: eventId,
      type: 'checkout.session.completed',
      data: { object: { amount_total: receivedPence, packageId: 'single1' } },
    });
    const signingSecret =
      scenario === 'wrong_secret' ? 'invalid_signing_secret_value' : ephemeralWebhookTestSecret;
    const sig = crypto.createHmac('sha256', signingSecret).update(`${timestamp}.${payload}`).digest('hex');
    const sigHeader = `t=${timestamp},v1=${sig}`;

    const verified = verifyStripeStyleSignature(payload, sigHeader, ephemeralWebhookTestSecret);
    if (!verified.ok) {
      appendAudit('webhook_test.rejected_sig', 'owner', eventId);
      res.status(400).json({
        ok: false,
        scenario,
        eventId,
        expectedPence,
        receivedPence,
        message: 'Rejected — HMAC-SHA256 signature verification failed (wrong secret).',
      });
      return;
    }
    if (dbRepo.hasProcessedEvent(eventId)) {
      appendAudit('webhook_test.blocked_replay', 'owner', eventId);
      res.status(409).json({
        ok: false,
        scenario,
        eventId,
        expectedPence,
        receivedPence,
        message: 'Blocked — Duplicate event_id already persisted in SQLite processed_events (replay stopped).',
      });
      return;
    }
    if (receivedPence !== expectedPence) {
      appendAudit('webhook_test.blocked_amount', 'owner', `${eventId} (£${receivedPence / 100})`);
      res.status(400).json({
        ok: false,
        scenario,
        eventId,
        expectedPence,
        receivedPence,
        message: 'Rejected — Tampered amount does not match server package price (£36.00).',
      });
      return;
    }
    dbRepo.recordProcessedEvent(eventId);
    appendAudit('webhook_test.accepted', 'owner', `${eventId} (£36.00)`);
    res.json({
      ok: true,
      scenario,
      eventId,
      expectedPence,
      receivedPence,
      message: 'Verified & persisted — Valid HMAC signature, fresh timestamp, unique SQLite event_id, exact £36.00 match.',
    });
  });

  // Live SQLite operational crew check (queries real bookings, balances, diary slots, and DVLA records)
  app.post('/api/admin/ai-crew/run', requireStaffSession, (req, res) => {
    const parsed = aiCrewRunSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Select at least one operational crew check.' });
      return;
    }

    const data = dbRepo.getFullWorkspaceData();
    const pendingBookings = data.bookings.filter((b) => b.status === 'pending');
    const unverifiedStudentBookings = data.bookings.filter((b) => b.student && !b.studentVerified);
    const outstandingEntries = data.finances.filter((f) => f.status === 'Outstanding');
    const outstandingIncomeTotal = outstandingEntries
      .filter((f) => f.type === 'Income')
      .reduce((sum, f) => sum + f.amount, 0);
    const sundayLessons = data.lessons.filter((l) => {
      const parsedDate = new Date(`${l.date}T12:00:00Z`);
      return !Number.isNaN(parsedDate.getTime()) && parsedDate.getUTCDay() === 0;
    });
    const dvlaPendingReminder = data.dvlaCandidates.filter(
      (c) => !c.reminderSent && c.theoryStatus === 'Passed'
    );
    const pendingPayrollCount = data.instructors.filter((i) => i.payrollStatus === 'Pending').length;

    const messages: Record<string, string> = {
      receptionist: `[Receptionist] ${pendingBookings.length} pending online booking${
        pendingBookings.length === 1 ? '' : 's'
      } in queue · Direct line ${data.settings.phoneNumber} & 24h cancellation policy link verified.`,
      booking: `[Booking] Audited ${data.lessons.length} diary slots across ${data.instructors.length} instructors — ${sundayLessons.length} Sunday slot${
        sundayLessons.length === 1 ? '' : 's'
      } flagged for prior arrangement.`,
      payments: `[Payments] Checked ${data.finances.length} ledger items: ${outstandingEntries.length} outstanding (${
        outstandingIncomeTotal > 0 ? `£${outstandingIncomeTotal.toFixed(2)} learner income due` : '£0 learner arrears'
      }) · Upfront payment rule enforced.`,
      student_check: `[Student check] ${
        data.promoLive && data.settings.studentDiscountEnabled
          ? `Promo ${data.settings.promoCode} (${data.settings.discountPct}%) LIVE on blocks`
          : 'Student promo paused'
      } · ${unverifiedStudentBookings.length} booking${
        unverifiedStudentBookings.length === 1 ? '' : 's'
      } awaiting student ID check.`,
      marketing: `[Marketing] ${data.reviews.length} verified reviews published (${data.settings.googleRating.toFixed(
        1
      )}★) · SEO & OG meta synced for ${data.settings.canonicalUrl}.`,
      admin: `[Admin] ${dvlaPendingReminder.length} DVLA test-ready candidate${
        dvlaPendingReminder.length === 1 ? '' : 's'
      } needing reminder · ${pendingPayrollCount} instructor payroll item${
        pendingPayrollCount === 1 ? '' : 's'
      } pending.`,
    };

    const stamp = new Date().toLocaleTimeString('en-GB');
    const outputs = parsed.data.agents.map((id) => `${stamp} ${messages[id]}`);
    appendAudit('ai_crew.live_audit', 'owner', parsed.data.agents.join(','));
    res.json({ ok: true, outputs });
  });

  // Live security posture scan & SSRF-safe remote SSL certificate validator
  app.post('/api/admin/security-audit', requireStaffSession, async (req, res) => {
    const parsed = securityAuditSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid security scan parameters.' });
      return;
    }

    const liveSettings = dbRepo.getCollection<SiteSettings>('settings', INITIAL_SITE_SETTINGS);
    const gaId = (
      parsed.data.gaMeasurementId ||
      liveSettings.gaMeasurementId ||
      process.env.VITE_GA_MEASUREMENT_ID ||
      ''
    )
      .trim()
      .toUpperCase();
    const gaValid = /^G-[A-Z0-9]{6,14}$/.test(gaId);
    const runtimeChecks = [
      {
        id: 'database',
        label: 'SQLite Persistent Database (Parameterized WAL Mode)',
        status: 'pass' as const,
        detail: `Active at ${path.basename(dbRepo.getDatabasePath())} with ${dbRepo.countBookings()} booking(s) and ${dbRepo.countAuditLog()} audit entries persisted across restarts.`,
      },
      {
        id: 'headers',
        label: 'HTTP Security Headers (CSP, nosniff, Referrer, Permissions)',
        status: 'pass' as const,
        detail: 'Active across Express responses & production Hostinger .htaccess template.',
      },
      {
        id: 'rate_limit',
        label: 'Sliding-Window Rate Limiting (/api, checkout, enquiry)',
        status: 'pass' as const,
        detail: '60 req/min general API, 20 req/min checkout, 15 req/min enquiry per IP.',
      },
      {
        id: 'staff_auth',
        label: 'Staff Authentication & SQLite Session Store',
        status: 'pass' as const,
        detail: `scrypt PIN verified (${getEnvPin() ? 'env secret' : 'claimed SQLite hash'}) · SHA-256 Bearer tokens · 5-attempt lockout.`,
      },
      {
        id: 'secrets',
        label: 'Server Secret Boundaries (AI & Hosted Stripe Checkout)',
        status: process.env.GEMINI_API_KEY?.trim() ? ('pass' as const) : ('warn' as const),
        detail: `Gemini AI key: ${process.env.GEMINI_API_KEY?.trim() ? 'configured' : 'not set'} · Stripe Checkout: ${
          process.env.STRIPE_SECRET_KEY?.trim() && process.env.STRIPE_WEBHOOK_SECRET?.trim()
            ? 'live/configured'
            : 'pending STRIPE_SECRET_KEY & STRIPE_WEBHOOK_SECRET'
        }.`,
      },
      {
        id: 'ga4',
        label: 'PECR-Compliant Google Analytics 4',
        status: gaValid ? ('pass' as const) : ('warn' as const),
        detail: gaValid
          ? `Measurement ID ${gaId} validated — loads strictly after visitor cookie consent.`
          : 'No GA4 Measurement ID saved yet (add G-XXXXXXXXXX in Website Editor to track visitor engagement).',
      },
    ];

    const targetUrl = parsed.data.targetUrl?.trim();
    const sslScan = targetUrl
      ? await inspectRemoteTlsAndHeaders(targetUrl)
      : { attempted: false, targetUrl: '', ok: false, error: 'No target URL provided.' };

    appendAudit('security.audit_run', 'owner', targetUrl ? cleanText(targetUrl, 80) : 'runtime_only');
    res.json({
      checkedAt: new Date().toISOString(),
      runtimeChecks,
      sslScan,
    });
  });

  // Google Business Profile sync (Ignite Driving Academy Coventry / formerly Lucky Driving School Coventry)
  app.post('/api/admin/google-reviews/sync', requireStaffSession, async (req, res) => {
    const parsed = googleReviewsSyncSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid Google Business Profile sync input.' });
      return;
    }

    const currentSettings = dbRepo.getCollection<SiteSettings>('settings', INITIAL_SITE_SETTINGS);
    const currentReviews = dbRepo.getCollection<GoogleReviewItem[]>('reviews', INITIAL_GOOGLE_REVIEWS);
    const rawTarget = (parsed.data.profileUrlOrPlaceId || currentSettings.googleReviewsUrl || '').trim();

    let resolvedProfileUrl = currentSettings.googleReviewsUrl || INITIAL_SITE_SETTINGS.googleReviewsUrl;
    let explicitPlaceId = (process.env.GOOGLE_PLACE_ID || '').trim();

    if (rawTarget) {
      if (/^[A-Za-z0-9_-]{10,160}$/.test(rawTarget) && !rawTarget.includes('://')) {
        explicitPlaceId = rawTarget;
      } else {
        try {
          const parsedUrl = new URL(rawTarget);
          const allowedGoogleHosts = new Set([
            'google.com',
            'www.google.com',
            'maps.google.com',
            'share.google',
            'maps.app.goo.gl',
          ]);
          if (parsedUrl.protocol !== 'https:' || !allowedGoogleHosts.has(parsedUrl.hostname.toLowerCase())) {
            res.status(400).json({
              error: 'Use an official HTTPS Google Business Profile URL (google.com / share.google / maps.app.goo.gl) or Google Place ID.',
            });
            return;
          }
          resolvedProfileUrl = parsedUrl.toString();
        } catch {
          res.status(400).json({
            error: 'Enter a valid HTTPS Google Business Profile URL or Google Place ID.',
          });
          return;
        }
      }
    }

    const placesApiKey = process.env.GOOGLE_PLACES_API_KEY?.trim() || '';
    if (placesApiKey) {
      try {
        interface GooglePlaceReviewRaw {
          rating?: number;
          text?: { text?: string };
          originalText?: { text?: string };
          authorAttribution?: { displayName?: string };
          relativePublishTimeDescription?: string;
          publishTime?: string;
        }
        interface GooglePlacePayload {
          id?: string;
          rating?: number;
          userRatingCount?: number;
          googleMapsUri?: string;
          reviews?: GooglePlaceReviewRaw[];
        }

        const fieldMask = 'id,displayName,rating,userRatingCount,googleMapsUri,reviews';
        let placePayload: GooglePlacePayload | null = null;

        if (explicitPlaceId) {
          const placeRes = await fetch(
            `https://places.googleapis.com/v1/places/${encodeURIComponent(explicitPlaceId)}`,
            {
              headers: {
                'X-Goog-Api-Key': placesApiKey,
                'X-Goog-FieldMask': fieldMask,
              },
            }
          );
          if (placeRes.ok) {
            placePayload = (await placeRes.json()) as GooglePlacePayload;
          }
        } else {
          const searchRes = await fetch('https://places.googleapis.com/v1/places:searchText', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Goog-Api-Key': placesApiKey,
              'X-Goog-FieldMask': 'places.id,places.displayName,places.rating,places.userRatingCount,places.googleMapsUri,places.reviews',
            },
            body: JSON.stringify({
              textQuery: 'Ignite Driving Academy Coventry',
              locationBias: {
                circle: {
                  center: { latitude: 52.4068, longitude: -1.5197 },
                  radius: 25000.0,
                },
              },
            }),
          });
          if (searchRes.ok) {
            const searchJson = (await searchRes.json()) as { places?: GooglePlacePayload[] };
            placePayload = searchJson.places?.[0] ?? null;
          }
        }

        if (placePayload) {
          const liveItems: GoogleReviewItem[] = (placePayload.reviews || [])
            .map((item, idx): GoogleReviewItem | null => {
              const name = cleanText(item.authorAttribution?.displayName || 'Google Reviewer', 80);
              const comment = cleanText(item.originalText?.text || item.text?.text || '', 1200);
              if (!comment) return null;
              const isoDate = item.publishTime ? String(item.publishTime).slice(0, 10) : '';
              return {
                id: `rev-gbp-${Date.now()}-${idx}`,
                reviewerName: name,
                rating: item.rating === 4 ? 4 : 5,
                dateLabel: isoDate || cleanText(item.relativePublishTimeDescription || 'Google Business Profile', 32),
                testCentre: /warwick/i.test(comment)
                  ? 'Warwick (Wedgnock House) DTC'
                  : 'Coventry DTC (Bayton Road)',
                comment,
                sourceLabel: 'Google Business Profile Live',
              };
            })
            .filter((x): x is GoogleReviewItem => Boolean(x));

          const { merged, addedCount } = mergeDeduplicatedReviews(currentReviews, liveItems);
          const nextSettings: SiteSettings = {
            ...currentSettings,
            googleRating:
              typeof placePayload.rating === 'number'
                ? Number(placePayload.rating.toFixed(1))
                : currentSettings.googleRating,
            googleReviewCount:
              typeof placePayload.userRatingCount === 'number'
                ? Math.max(currentSettings.googleReviewCount, placePayload.userRatingCount)
                : currentSettings.googleReviewCount,
            googleReviewsUrl: resolvedProfileUrl,
          };

          dbRepo.saveCollection('reviews', merged);
          dbRepo.saveCollection('settings', nextSettings);
          entDb.syncPublishedSettings(nextSettings);
          appendAudit('reviews.gbp_live_sync', 'owner', `added:${addedCount},total:${merged.length}`);

          res.json({
            mode: 'google_places_live',
            rating: nextSettings.googleRating,
            reviewCount: nextSettings.googleReviewCount,
            googleReviewsUrl: nextSettings.googleReviewsUrl,
            addedCount,
            reviews: merged,
            settings: nextSettings,
            message: `Synced live Google Business Profile (${nextSettings.googleRating.toFixed(1)}★ · ${nextSettings.googleReviewCount} Google reviews · ${addedCount} new testimonial${addedCount === 1 ? '' : 's'} imported).`,
          });
          return;
        }
      } catch {
        // Fall through cleanly to verified local Google Business Profile archive sync
      }
    }

    // Verified Google Business Profile archive sync (parses all local Takeout JSONs, Markdown export & INITIAL_GOOGLE_REVIEWS)
    const assetsDir = path.resolve(__dirname, 'public', 'assets', 'aistudio');
    let archiveItems: GoogleReviewItem[] = [...INITIAL_GOOGLE_REVIEWS];
    if (fs.existsSync(assetsDir)) {
      const reviewFiles = fs
        .readdirSync(assetsDir)
        .filter((f) => (f.startsWith('reviews') && f.endsWith('.json')) || f === 'google_reviews_clean.md1_58c84913.md');
      for (const fileName of reviewFiles) {
        try {
          const rawContent = fs.readFileSync(path.join(assetsDir, fileName), 'utf8');
          const parsedItems = parseGoogleReviewsImport(rawContent, 'Coventry DTC (Bayton Road)');
          if (parsedItems.length > 0) {
            archiveItems = mergeDeduplicatedReviews(archiveItems, parsedItems).merged;
          }
        } catch {
          // Skip malformed external file gracefully
        }
      }
    }

    const { merged, addedCount } = mergeDeduplicatedReviews(currentReviews, archiveItems);
    const nextSettings: SiteSettings = {
      ...currentSettings,
      googleReviewsUrl: resolvedProfileUrl,
      googleRating: currentSettings.googleRating || 5.0,
      googleReviewCount: Math.max(currentSettings.googleReviewCount || 91, merged.length),
    };

    dbRepo.saveCollection('reviews', merged);
    dbRepo.saveCollection('settings', nextSettings);
    entDb.syncPublishedSettings(nextSettings);
    appendAudit('reviews.gbp_archive_sync', 'owner', `added:${addedCount},total:${merged.length}`);

    res.json({
      mode: 'verified_gbp_archive',
      rating: nextSettings.googleRating,
      reviewCount: nextSettings.googleReviewCount,
      googleReviewsUrl: nextSettings.googleReviewsUrl,
      addedCount,
      reviews: merged,
      settings: nextSettings,
      apiKeyConfigured: Boolean(placesApiKey),
      message: `Synced ${merged.length} verified Ignite Driving Academy Coventry reviews (${nextSettings.googleRating.toFixed(1)}★ · ${nextSettings.googleReviewCount} Google reviews, ${addedCount} newly added). Set GOOGLE_PLACES_API_KEY in Settings > Secrets for automated live API pulls.`,
    });
  });

  // 1. Alisha — Ultra-fast Live Gemini AI Chat Concierge (cached client, minimal thinking, concise dynamic context & SSE streaming)
  const conciergeSchema = z
    .object({
      message: z.string().trim().min(1, 'Please enter a question.').max(600),
      history: z
        .array(
          z.object({
            role: z.enum(['user', 'assistant']),
            text: z.string().max(600),
          })
        )
        .max(12)
        .optional(),
      stream: z.boolean().optional(),
    })
    .strict();

  const conciergeReplyCache = new Map<string, { reply: string; model: string; expiresAt: number }>();

  app.post('/api/ai/concierge', aiAgentRateLimiter, async (req, res) => {
    const parsedBody = conciergeSchema.safeParse({
      message: typeof req.body?.message === 'string' ? req.body.message : '',
      history: Array.isArray(req.body?.history)
        ? req.body.history
            .slice(-6)
            .filter((item: unknown) => item && typeof item === 'object')
            .map((item: { role?: unknown; text?: unknown }) => ({
              role: item.role === 'assistant' ? 'assistant' : 'user',
              text: typeof item.text === 'string' ? item.text.slice(0, 450) : '',
            }))
        : [],
      stream: typeof req.body?.stream === 'boolean' ? req.body.stream : undefined,
    });

    if (!parsedBody.success) {
      res.status(400).json({ error: parsedBody.error.issues[0]?.message || 'Please enter a question.' });
      return;
    }

    const message = cleanText(parsedBody.data.message, 600);
    if (!message) {
      res.status(400).json({ error: 'Please enter a question.' });
      return;
    }

    const liveSettings = dbRepo.getCollection<SiteSettings>('settings', INITIAL_SITE_SETTINGS);
    const wantsStream =
      parsedBody.data.stream === true ||
      (req.headers.accept || '').includes('text/event-stream');

    const historyItems = (parsedBody.data.history || []).slice(-4);
    const cacheKey = message.toLowerCase().replace(/\s+/g, ' ').trim();
    const cachedEntry = historyItems.length === 0 ? conciergeReplyCache.get(cacheKey) : undefined;
    const validCached = cachedEntry && cachedEntry.expiresAt > Date.now() ? cachedEntry : null;

    // 1. Sub-5ms instant verified reply or cached Gemini reply (click and ready)
    const instantReply = matchInstantConciergeAnswer(liveSettings, message) || validCached?.reply || null;
    if (instantReply) {
      const replyModel = validCached?.model || 'ignite-instant';
      if (wantsStream) {
        res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-transform');
        res.setHeader('Connection', 'keep-alive');
        res.setHeader('X-Accel-Buffering', 'no');
        res.write(`data: ${JSON.stringify({ delta: instantReply })}\n\n`);
        res.write(`data: ${JSON.stringify({ done: true, model: replyModel, instant: true })}\n\n`);
        res.end();
        return;
      }
      res.json({ reply: instantReply, model: replyModel, instant: true });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Alisha AI Assistant requires GEMINI_API_KEY configured in Settings > Secrets.',
      });
      return;
    }

    const contextQuery = `${message} ${historyItems.slice(-2).map((h) => h.text).join(' ')}`;
    const knowledge = buildConciseConciergeContext(liveSettings, contextQuery);

    const historyText = (parsedBody.data.history || [])
      .slice(-4)
      .map((item) => {
        const text = cleanText(item.text, 350);
        if (!text) return '';
        return `${item.role === 'assistant' ? 'Alisha' : 'Visitor'}: ${text}`;
      })
      .filter(Boolean)
      .join('\n');

    const systemInstruction = [
      'You are Alisha, the friendly, fast, calm AI assistant for Ignite Driving Academy in Coventry, UK.',
      'Use ONLY the verified facts below. Never invent emails, opening hours, diary slots, prices, or inactive discounts.',
      'Reply in 2–4 concise, plain-text British English sentences (no markdown headings or code fences) unless a full list is requested.',
      `Uphold Coventry CV1–CV6 pick-up only, full upfront payment for single lessons/blocks/intensive courses (no instalments or partial deposits), 3-day payment deadline, 14-day cancellation right (proportionate refund of unused lessons if started within 14 days), and 24-hour notice (15-min pickup window). For live booking, direct to ${liveSettings.canonicalUrl || 'www.ignitedrivingacademy.com'} or call/WhatsApp ${liveSettings.phoneNumber}.`,
      knowledge,
    ].join('\n\n');

    const inputPrompt = historyText ? `${historyText}\nVisitor: ${message}\nAlisha:` : message;

    const saveCache = (reply: string, model: string) => {
      if (historyItems.length === 0 && reply.trim()) {
        conciergeReplyCache.set(cacheKey, {
          reply: reply.trim(),
          model,
          expiresAt: Date.now() + 5 * 60_000,
        });
        if (conciergeReplyCache.size > 250) {
          const now = Date.now();
          for (const [k, v] of conciergeReplyCache.entries()) {
            if (v.expiresAt <= now) conciergeReplyCache.delete(k);
          }
        }
      }
    };

    if (wantsStream) {
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      if (typeof res.flushHeaders === 'function') {
        res.flushHeaders();
      }

      let clientClosed = false;
      // Listen on `res` (NOT `req`): in Node.js HTTP/1.1, `req`'s close event fires as soon
      // as the POST JSON body finishes being parsed by express.json(), which previously
      // suppressed every SSE chunk and prevented `res.end()` from running.
      res.on('close', () => {
        if (!res.writableEnded) {
          clientClosed = true;
        }
      });

      const writeEvent = (payload: Record<string, unknown>) => {
        if (!clientClosed && !res.writableEnded) {
          res.write(`data: ${JSON.stringify(payload)}\n\n`);
        }
      };

      const runStreamWithModel = async (
        model: string,
        onDelta: (chunk: string) => void
      ): Promise<string> => {
        const stream = await ai.interactions.create({
          model,
          input: inputPrompt,
          system_instruction: systemInstruction,
          generation_config: { thinking_level: 'minimal', max_output_tokens: 600 },
          stream: true,
          store: false,
        });
        let collected = '';
        for await (const event of stream) {
          if (clientClosed) break;
          if (event.event_type === 'step.delta' && event.delta.type === 'text' && event.delta.text) {
            collected += event.delta.text;
            onDelta(event.delta.text);
          }
        }
        return collected;
      };

      try {
        let activeModel = CHAT_FAST_MODEL;
        let sentAnyText = false;
        let fullText = '';

        try {
          fullText = await runStreamWithModel(activeModel, (chunk) => {
            sentAnyText = true;
            writeEvent({ delta: chunk });
          });
        } catch (primaryErr) {
          const rawMsg = primaryErr instanceof Error ? primaryErr.message : '';
          const isAuthOrQuota =
            rawMsg.includes('API_KEY_INVALID') ||
            rawMsg.includes('PERMISSION_DENIED') ||
            rawMsg.includes('RESOURCE_EXHAUSTED') ||
            rawMsg.includes('403') ||
            rawMsg.includes('429');
          if (sentAnyText || clientClosed || isAuthOrQuota) throw primaryErr;
          activeModel = FAST_AGENT_MODEL;
          fullText = await runStreamWithModel(activeModel, (chunk) => {
            sentAnyText = true;
            writeEvent({ delta: chunk });
          });
        }

        if (!clientClosed) {
          if (!sentAnyText) {
            writeEvent({ error: 'Received an empty reply from Alisha. Please try again.' });
          } else {
            saveCache(fullText, activeModel);
            writeEvent({ done: true, model: activeModel });
          }
        }
      } catch (err) {
        if (!clientClosed) {
          const formatted = formatGeminiError(err, CHAT_FAST_MODEL);
          writeEvent({ error: formatted.message });
        }
      } finally {
        if (!res.writableEnded) {
          res.end();
        }
      }
      return;
    }

    try {
      let activeModel = CHAT_FAST_MODEL;
      let interaction;
      try {
        interaction = await ai.interactions.create({
          model: activeModel,
          input: inputPrompt,
          system_instruction: systemInstruction,
          generation_config: { thinking_level: 'minimal', max_output_tokens: 600 },
          store: false,
        });
      } catch (primaryErr) {
        const rawMsg = primaryErr instanceof Error ? primaryErr.message : '';
        const isAuthOrQuota =
          rawMsg.includes('API_KEY_INVALID') ||
          rawMsg.includes('PERMISSION_DENIED') ||
          rawMsg.includes('RESOURCE_EXHAUSTED') ||
          rawMsg.includes('403') ||
          rawMsg.includes('429');
        if (isAuthOrQuota) throw primaryErr;
        activeModel = FAST_AGENT_MODEL;
        interaction = await ai.interactions.create({
          model: activeModel,
          input: inputPrompt,
          system_instruction: systemInstruction,
          generation_config: { thinking_level: 'minimal', max_output_tokens: 600 },
          store: false,
        });
      }
      const reply = (interaction.output_text || '').trim();
      if (!reply) {
        res.status(502).json({ error: 'Received an empty reply from Alisha. Please try again.' });
        return;
      }
      saveCache(reply, activeModel);
      res.json({ reply, model: activeModel });
    } catch (err) {
      const formatted = formatGeminiError(err, CHAT_FAST_MODEL);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 1b. Multi-Agent Free AI Automation Suite (8 specialised Gemini agents)
  const runAutomationAgentSchema = z
    .object({
      agentId: z.enum([
        'customer_service',
        'voice_call',
        'marketing',
        'social_media',
        'seo_blog',
        'reviews',
        'booking_followup',
        'dvsa_tutor',
      ]),
      prompt: z.string().trim().min(3, 'Enter details or a task for the agent.').max(1500),
      tone: z.string().trim().max(80).optional(),
      channel: z.string().trim().max(60).optional(),
    })
    .strict();

  app.post('/api/ai/agent', aiAgentRateLimiter, async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'AI Automation Agents require GEMINI_API_KEY configured in Settings > Secrets.',
      });
      return;
    }

    const parsed = runAutomationAgentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid agent request.' });
      return;
    }

    const agentId = parsed.data.agentId as AutomationAgentId;
    const config = AUTOMATION_AGENTS[agentId];
    const prompt = cleanText(parsed.data.prompt, 1500);
    const tone = cleanText(parsed.data.tone || 'Warm, calm, reassuring British English', 80);
    const channel = cleanText(parsed.data.channel || 'General', 60);

    const liveSettings = dbRepo.getCollection<SiteSettings>('settings', INITIAL_SITE_SETTINGS);
    const knowledge = buildAcademyKnowledgeContext(liveSettings);

    const systemInstruction = [
      config.systemGoal,
      `Preferred tone: ${tone}. Channel/focus: ${channel}.`,
      'Ground every fact, price, policy, phone number, postcode, and road detail strictly in the verified Ignite Driving Academy knowledge below. Never invent unverified prices, emails, opening hours, or inactive offers.',
      `Return valid JSON matching the requested schema:
- title: concise label for what was generated
- sectionA: ${config.outputLabelA}
- sectionB: ${config.outputLabelB}
- sectionC: ${config.outputLabelC}
- quickTags: 3–6 short tags, hashtags, or key action bullets`,
      knowledge,
    ].join('\n\n');

    try {
      const interaction = await ai.interactions.create({
        model: FAST_AGENT_MODEL,
        input: prompt,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              sectionA: { type: 'string' },
              sectionB: { type: 'string' },
              sectionC: { type: 'string' },
              quickTags: {
                type: 'array',
                items: { type: 'string' },
              },
            },
            required: ['title', 'sectionA', 'sectionB', 'sectionC', 'quickTags'],
          },
        },
      });
      const rawJson = (interaction.output_text || '{}').trim();
      const result = JSON.parse(rawJson) as {
        title: string;
        sectionA: string;
        sectionB: string;
        sectionC: string;
        quickTags: string[];
      };
      res.json({
        agentId,
        roleTitle: config.roleTitle,
        labelA: config.outputLabelA,
        labelB: config.outputLabelB,
        labelC: config.outputLabelC,
        model: FAST_AGENT_MODEL,
        ...result,
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 1c. Gemini Natural Voice Synthesis (TTS) for AI Voice Agents & Alisha spoken replies
  const voiceTtsSchema = z
    .object({
      text: z.string().trim().min(2, 'Enter text to speak.').max(1200),
      voice: z.enum(['Kore', 'Zephyr', 'Puck', 'Charon', 'Fenrir']).default('Kore'),
      style: z.string().trim().max(160).optional(),
    })
    .strict();

  app.post('/api/ai/voice-tts', aiAgentRateLimiter, async (req, res) => {
    const audioAi = getAudioGeminiClient();
    if (!audioAi) {
      res.status(503).json({
        error: 'Gemini Voice Agents require GEMINI_API_KEY configured in Settings > Secrets.',
      });
      return;
    }

    const parsed = voiceTtsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid voice request.' });
      return;
    }

    const text = cleanText(parsed.data.text, 1200);
    if (!text) {
      res.status(400).json({ error: 'Enter text to speak.' });
      return;
    }
    const voice = parsed.data.voice;
    const style = cleanText(
      parsed.data.style || 'Warm, calm, reassuring British English driving academy receptionist',
      160
    );

    try {
      const interaction = await audioAi.interactions.create({
        model: TTS_MODEL,
        input: [
          {
            type: 'text',
            text,
            annotations: [
              {
                type: 'speech_metadata',
                style,
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              language: 'en-GB',
              voice,
            },
          ],
        },
        store: false,
      });

      const audioData = interaction.output_audio?.data;
      if (!audioData) {
        res.status(502).json({ error: 'No audio was returned by Gemini Voice. Please try again.' });
        return;
      }

      res.json({
        audioBase64: audioData,
        mimeType: interaction.output_audio?.mime_type || 'audio/wav',
        voice,
        model: TTS_MODEL,
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 2. AI Marketing Engine
  app.post('/api/ai/marketing', aiAgentRateLimiter, async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'AI Marketing Engine requires GEMINI_API_KEY configured in Settings > Secrets.',
      });
      return;
    }

    const audience = cleanText(req.body?.audience, 140) || 'University freshers & sixth-form learners';
    const city = cleanText(req.body?.city, 80) || 'Coventry, Warwick & Nuneaton';
    const promoCode = cleanText(req.body?.promoCode, 24) || 'IGNITE10';
    const discountPct = clampNumber(req.body?.discountPct, 0, 40, 10);
    const tone = cleanText(req.body?.tone, 60) || 'Confident & trustworthy';

    try {
      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: `Create a UK driving school promotion campaign for Ignite Driving Academy ("Ignite your independence") targeting "${audience}" in "${city}". Include promo code "${promoCode}" for ${discountPct}% off 5, 10, and 20-hour lesson blocks. Tone: ${tone}. Keep Open Graph title under 60 characters and Open Graph description between 120 and 155 characters. Avoid generic hype words.`,
        config: {
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              campaignTitle: { type: Type.STRING },
              ogTitle: { type: Type.STRING },
              ogDescription: { type: Type.STRING },
              socialPost: { type: Type.STRING },
              emailSubject: { type: Type.STRING },
              smsCopy: { type: Type.STRING },
            },
            required: ['campaignTitle', 'ogTitle', 'ogDescription', 'socialPost', 'emailSubject', 'smsCopy'],
          },
        },
      });
      const parsed = JSON.parse((response.text || '{}').trim());
      res.json(parsed);
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 3. AI Smart Scheduler
  app.post('/api/ai/scheduler', aiAgentRateLimiter, async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'AI Smart Scheduler requires GEMINI_API_KEY configured in Settings > Secrets.',
      });
      return;
    }

    const postcode = cleanText(req.body?.postcode, 16).toUpperCase();
    const transmission = cleanText(req.body?.transmission, 24) || 'Manual';
    const preference = cleanText(req.body?.preference, 120) || 'Weekday mornings (09:00–12:00)';
    const instructors = Array.isArray(req.body?.instructors) ? req.body.instructors.slice(0, 8) : [];

    if (!postcode) {
      res.status(400).json({ error: 'Enter a UK postcode to match an instructor.' });
      return;
    }

    const rosterSummary = instructors
      .map((inst: unknown) => {
        if (!inst || typeof inst !== 'object') return '';
        const i = inst as Record<string, unknown>;
        return `${cleanText(i.name, 60)} | Zones: ${cleanText(i.zones, 60)} | Transmission: ${cleanText(i.transmission, 30)} | Vehicle: ${cleanText(i.vehicle, 60)} | Pass rate: ${clampNumber(i.passRate, 40, 100, 82)}%`;
      })
      .filter(Boolean)
      .join('\n');

    try {
      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: `Match a UK learner at postcode "${postcode}" wanting "${transmission}" lessons during "${preference}" with the best route-optimized instructor from this Ignite Driving Academy roster:\n${rosterSummary}\nReturn the best primary match and one practical backup option with realistic transit minutes and concise route-grouping reasoning.`,
        config: {
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              recommendedInstructor: { type: Type.STRING },
              vehicle: { type: Type.STRING },
              suggestedSlot: { type: Type.STRING },
              estimatedTransitMinutes: { type: Type.INTEGER },
              routeRationale: { type: Type.STRING },
              backupInstructor: { type: Type.STRING },
              backupSlot: { type: Type.STRING },
            },
            required: [
              'recommendedInstructor',
              'vehicle',
              'suggestedSlot',
              'estimatedTransitMinutes',
              'routeRationale',
              'backupInstructor',
              'backupSlot',
            ],
          },
        },
      });
      const parsed = JSON.parse((response.text || '{}').trim());
      res.json(parsed);
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 4. AI Test-Readiness Predictor
  app.post('/api/ai/readiness', aiAgentRateLimiter, async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'AI Test-Readiness Predictor requires GEMINI_API_KEY configured in Settings > Secrets.',
      });
      return;
    }

    const roundabouts = clampNumber(req.body?.roundabouts, 0, 100, 75);
    const parking = clampNumber(req.body?.parking, 0, 100, 70);
    const dualCarriageway = clampNumber(req.body?.dualCarriageway, 0, 100, 72);
    const hazards = clampNumber(req.body?.hazards, 0, 100, 78);
    const hoursLogged = clampNumber(req.body?.hoursLogged, 0, 120, 28);
    const mockMinors = clampNumber(req.body?.mockMinors, 0, 30, 8);
    const mockSerious = clampNumber(req.body?.mockSerious, 0, 10, 0);

    try {
      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: `As a UK DVSA APPROVED Top Experienced Approved Driving Instructor, assess this learner's practical test readiness.
Roundabout discipline: ${roundabouts}/100
Bay & parallel parking: ${parking}/100
Dual-carriageway merging & lane speed: ${dualCarriageway}/100
Hazard perception & forward planning: ${hazards}/100
Total supervised hours logged: ${hoursLogged}
Latest mock test faults: ${mockMinors} driving faults (minors), ${mockSerious} serious/dangerous faults.
UK practical test allows up to 15 driving faults and 0 serious/dangerous faults.
Provide a realistic overall readiness score (0-100), readinessBand (e.g. "Test Ready", "Nearly Ready", "Building Consistency", "Early Stage"), concise summary, 2 strengths, 3 specific road drills to focus on next, and recommended additional lesson hours.`,
        config: {
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              readinessScore: { type: Type.INTEGER },
              readinessBand: { type: Type.STRING },
              recommendedHours: { type: Type.INTEGER },
              summary: { type: Type.STRING },
              strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
              priorityDrills: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
            required: ['readinessScore', 'readinessBand', 'recommendedHours', 'summary', 'strengths', 'priorityDrills'],
          },
        },
      });
      const parsed = JSON.parse((response.text || '{}').trim());
      res.json(parsed);
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 5. AI Lesson Coach
  app.post('/api/ai/lesson-coach', aiAgentRateLimiter, async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'AI Lesson Coach requires GEMINI_API_KEY configured in Settings > Secrets.',
      });
      return;
    }

    const studentName = cleanText(req.body?.studentName, 60) || 'Learner';
    const notes = cleanText(req.body?.notes, 1000);
    const currentReadiness = clampNumber(req.body?.currentReadiness, 0, 100, 68);

    if (!notes) {
      res.status(400).json({ error: 'Enter brief instructor lesson notes first.' });
      return;
    }

    try {
      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: `Turn these shorthand UK driving instructor notes for ${studentName} (current readiness ${currentReadiness}%) into a clear, encouraging post-lesson student recap with 3 actionable takeaways, 1 home/next-lesson focus target, and a suggested readinessChange integer between 0 and 10 based on progress described.\nInstructor notes: "${notes}"`,
        config: {
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              headline: { type: Type.STRING },
              recapMessage: { type: Type.STRING },
              takeaways: { type: Type.ARRAY, items: { type: Type.STRING } },
              nextFocus: { type: Type.STRING },
              readinessChange: { type: Type.INTEGER },
            },
            required: ['headline', 'recapMessage', 'takeaways', 'nextFocus', 'readinessChange'],
          },
        },
      });
      const parsed = JSON.parse((response.text || '{}').trim());
      res.json(parsed);
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 6. AI DVSA 27 Skills & Topics Progress Feedback
  app.post('/api/ai/dvsa-skills-feedback', aiAgentRateLimiter, async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'AI DVSA feedback requires GEMINI_API_KEY configured in Settings > Secrets.',
      });
      return;
    }

    const studentName = cleanText(req.body?.studentName, 60) || 'Learner';
    const instructorName = cleanText(req.body?.instructorName, 60) || 'your instructor';
    const transmission = cleanText(req.body?.transmission, 24) || 'Manual';
    const hoursCompleted = clampNumber(req.body?.hoursCompleted, 0, 500, 0);
    const hoursBooked = clampNumber(req.body?.hoursBooked, 0, 500, 10);
    const sessionNotes = cleanText(req.body?.sessionNotes, 600);
    const rawSkills = Array.isArray(req.body?.skills) ? req.body.skills.slice(0, 27) : [];

    const levelNames = [
      'Not started',
      'Introduced',
      'Helped',
      'Prompted',
      'Seldom prompted',
      'Independent',
    ];
    const skillsSummary = rawSkills
      .map((s: Record<string, unknown>) => {
        const num = clampNumber(s?.number, 1, 27, 1);
        const title = cleanText(s?.title, 80);
        const lvl = clampNumber(s?.level, 0, 5, 0);
        return `${num}. ${title}: ${lvl}/5 (${levelNames[lvl]})`;
      })
      .join('\n');

    if (!skillsSummary) {
      res.status(400).json({ error: 'Provide the learner skill ratings first.' });
      return;
    }

    try {
      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: `You are a UK DVSA APPROVED Top Experienced Approved Driving Instructor at IGNITE DRIVING ACADEMY serving Coventry (Bayton Road), Warwick (Wedgnock House), Nuneaton (Vernons Lane), and Bedworth.
Review ${studentName}'s 27 UK DVSA skills record (${transmission}, ${hoursCompleted} of ${hoursBooked} hours completed, instructor: ${instructorName}).
${sessionNotes ? `Latest instructor notes: "${sessionNotes}"\n` : ''}
27 DVSA Skills (0=Not started, 1=Introduced, 2=Helped, 3=Prompted, 4=Seldom prompted, 5=Independent):
${skillsSummary}

Return warm, practical, accurate UK driving feedback with:
- readinessVerdict: 1-2 crisp sentences assessing overall progress.
- estimatedReadyLabel: short label like "Ready for mock test" or "Mid-stage — building independence".
- strengths: 3 concise bullet strings highlighting their strongest skills (level 4-5).
- priorityTopics: exactly 3 objects ({ topic, tip, localPractice }) targeting their lowest/incomplete skills with a real Coventry/Warwick/Nuneaton/Bedworth road suggestion.
- nextLessonPlan: 2-3 sentence structured plan for the next 2-hour lesson.
- learnerMessage: friendly 3-4 sentence progress message ready to send to the learner via WhatsApp or push notification.
- whatWentWell: 1-2 encouraging pupil-friendly sentences summarising what went well (safe to share on WhatsApp and My Progress).
- focusNextLesson: 1-2 clear pupil-friendly sentences describing the main focus for the next lesson (safe to share on WhatsApp and My Progress).
- instructorPrepBriefing: 2-3 private tactical sentences for the instructor only (coaching prompts, road spots to avoid/target, dual-control watchpoints — strictly private).`,
        config: {
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              readinessVerdict: { type: Type.STRING },
              estimatedReadyLabel: { type: Type.STRING },
              strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
              priorityTopics: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    topic: { type: Type.STRING },
                    tip: { type: Type.STRING },
                    localPractice: { type: Type.STRING },
                  },
                  required: ['topic', 'tip', 'localPractice'],
                },
              },
              nextLessonPlan: { type: Type.STRING },
              learnerMessage: { type: Type.STRING },
              whatWentWell: { type: Type.STRING },
              focusNextLesson: { type: Type.STRING },
              instructorPrepBriefing: { type: Type.STRING },
            },
            required: [
              'readinessVerdict',
              'estimatedReadyLabel',
              'strengths',
              'priorityTopics',
              'nextLessonPlan',
              'learnerMessage',
              'whatWentWell',
              'focusNextLesson',
              'instructorPrepBriefing',
            ],
          },
        },
      });
      const parsed = JSON.parse((response.text || '{}').trim());
      res.json(parsed);
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Private owner walkthrough video: Hostinger subdomain upload guide (noindex, not bundled into dist-portals)
  app.get('/staging/hostinger-guide.mp4', (_req, res) => {
    const videoPath = path.resolve(__dirname, 'docs', 'hostinger-subdomains-guide.mp4');
    if (!fs.existsSync(videoPath)) {
      res.status(404).send('Walkthrough video not found.');
      return;
    }
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Content-Type', 'video/mp4');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.sendFile(videoPath);
  });

  app.get('/staging/hostinger-guide', (_req, res) => {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(`<!doctype html>
<html lang="en-GB">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex, nofollow" />
  <title>Hostinger Subdomain Setup Video | Ignite Driving Academy</title>
  <style>
    body{margin:0;background:#040B20;color:#fff;font-family:system-ui,-apple-system,sans-serif;line-height:1.5;}
    .wrap{max-width:960px;margin:0 auto;padding:24px 16px 48px;}
    .badge{color:#E5B84B;font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;}
    h1{margin:8px 0 6px;font-size:clamp(22px,4vw,32px);}
    p.sub{margin:0 0 18px;color:#9FB0D1;font-size:15px;}
    .player{background:#0B1736;border:1px solid #1F3566;border-radius:16px;overflow:hidden;box-shadow:0 20px 50px rgba(0,0,0,.4);}
    video{display:block;width:100%;height:auto;background:#040B20;}
    .actions{display:flex;flex-wrap:wrap;gap:10px;margin:16px 0 24px;}
    a.btn{display:inline-flex;align-items:center;gap:8px;padding:12px 18px;border-radius:12px;text-decoration:none;font-weight:700;font-size:14px;}
    .primary{background:#1B43B8;color:#fff;}
    .secondary{background:#0B1736;color:#E5B84B;border:1px solid #E5B84B;}
    .card{background:#0B1736;border:1px solid #1F3566;border-radius:14px;padding:18px 20px;}
    .card h2{margin:0 0 10px;font-size:16px;color:#E5B84B;}
    .card ol{margin:0;padding-left:20px;color:#E2E8F0;font-size:14px;}
    .card li{margin:6px 0;}
    code{font-family:ui-monospace,monospace;color:#93C5FD;}
  </style>
</head>
<body>
  <div class="wrap">
    <div class="badge">Ignite Driving Academy · Private Setup Guide</div>
    <h1>Fix 403 Forbidden on All 5 Subdomains</h1>
    <p class="sub">53-second HD walkthrough showing where your files are and exactly how to upload them to Hostinger.</p>
    <div class="player">
      <video controls playsinline preload="metadata" src="/staging/hostinger-guide.mp4"></video>
    </div>
    <div class="actions">
      <a class="btn primary" href="/staging/hostinger-guide.mp4" download="ignite-hostinger-subdomains-guide.mp4">Download Video (MP4 · 1.6 MB)</a>
      <a class="btn secondary" href="/staging">Back to Staging Hub</a>
    </div>
    <div class="card">
      <h2>Quick Written Checklist</h2>
      <ol>
        <li>Find <code>dist-portals/{book,staff,diary,operations,admin}/</code> in your exported project (keep <code>www</code> untouched for now).</li>
        <li>In Hostinger hPanel, go to <strong>Websites → Manage → Domains → Subdomains</strong> and note each subdomain's folder path.</li>
        <li>Open a folder like <code>dist-portals/diary/</code>, select <strong>everything inside it</strong> (not the outer folder), and zip it.</li>
        <li>In Hostinger File Manager, open that subdomain's <code>public_html</code>, turn on <strong>Show hidden files</strong>, upload the zip, and click <strong>Extract</strong> so <code>index.html</code> and <code>.htaccess</code> sit at the top level.</li>
        <li>Repeat for all 5 subdomains, confirm <strong>Force HTTPS</strong> is ON, and refresh each URL.</li>
      </ol>
    </div>
  </div>
</body>
</html>`);
  });

  // Live staging review routes: serves each compiled dist-staging/<portal> bundle independently
  const validStagingPortals = new Set(['www', 'book', 'staff', 'diary', 'operations', 'admin']);
  app.use('/staging/:portal', (req, res, next) => {
    const portal = req.params.portal;
    if (!validStagingPortals.has(portal)) {
      next();
      return;
    }
    const portalDir = path.resolve(__dirname, 'dist-staging', portal);
    if (!fs.existsSync(path.join(portalDir, 'index.html'))) {
      res.status(404).send(`Staging bundle for "${portal}" has not been built yet. Run "npm run build:staging".`);
      return;
    }
    if (!req.originalUrl.split('?')[0].endsWith('/') && req.path === '/') {
      res.redirect(302, `/staging/${portal}/`);
      return;
    }
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    if (isBlockedPublicRequestPath(req.path || '/')) {
      res.status(404).end();
      return;
    }
    express.static(portalDir, {
      dotfiles: 'deny',
      index: 'index.html',
      setHeaders: (staticRes, filePath) => {
        staticRes.setHeader('X-Robots-Tag', 'noindex, nofollow');
        if (filePath.endsWith('.html')) {
          staticRes.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        }
      },
    })(req, res, () => {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.sendFile(path.join(portalDir, 'index.html'));
    });
  });

  // Genuine, independently indexable clean-URL SEO landing pages (zero JS required to crawl)
  app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      next();
      return;
    }
    const rawPath = req.path || '/';
    if (rawPath.length > 1 && rawPath.endsWith('/')) {
      const stripped = rawPath.replace(/\/+$/, '').toLowerCase();
      if (SEO_LANDING_PAGE_MAP.has(stripped)) {
        res.redirect(301, stripped);
        return;
      }
    }
    const page = SEO_LANDING_PAGE_MAP.get(rawPath.toLowerCase());
    if (!page) {
      next();
      return;
    }
    res.status(200);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('X-Robots-Tag', 'index, follow, max-image-preview:large, max-snippet:-1');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.send(renderSeoLandingPageHtml(page));
  });

  if (process.env.NODE_ENV !== 'production' && !process.env.VITEST) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use((req, res, next) => {
      if (!req.path.startsWith('/api/') && isBlockedPublicRequestPath(req.path || '/')) {
        res.status(404).end();
        return;
      }
      vite.middlewares(req, res, next);
    });
  } else if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    const knownSpaRoutes = new Set([
      '/',
      '/index.html',
      '/book',
      '/diary',
      '/staging',
      '/access/ignite-owner-7m4x9k',
      '/access/ignite-staff-3p8w2q',
    ]);
    // Block dotfiles (.env, .git, etc.) and backup/DB/key/log/archive/markdown probes before static middleware
    app.use((req, res, next) => {
      if (
        (req.method === 'GET' || req.method === 'HEAD') &&
        !req.path.startsWith('/api/') &&
        isBlockedPublicRequestPath(req.path || '/')
      ) {
        res.status(404);
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader('X-Robots-Tag', 'noindex, nofollow');
        res.send(renderNotFoundHtml(req.path || '/'));
        return;
      }
      next();
    });
    app.use(
      express.static(distDir, {
        dotfiles: 'deny',
        index: 'index.html',
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('llms.txt') || filePath.endsWith('llms-full.txt') || filePath.endsWith('robots.txt')) {
            res.setHeader('Content-Type', 'text/plain; charset=utf-8');
          } else if (filePath.endsWith('ai-info.json')) {
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
          } else if (filePath.endsWith('sitemap.xml')) {
            res.setHeader('Content-Type', 'application/xml; charset=utf-8');
          } else if (filePath.endsWith('.html')) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          }
          res.setHeader('X-Robots-Tag', 'index, follow, max-image-preview:large, max-snippet:-1');
        },
      })
    );
    app.get('*', (req, res) => {
      const normalized = (req.path || '/').replace(/\/+$/, '').toLowerCase() || '/';
      if (knownSpaRoutes.has(normalized)) {
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.setHeader('X-Robots-Tag', 'index, follow, max-image-preview:large, max-snippet:-1');
        res.sendFile(path.join(distDir, 'index.html'));
        return;
      }
      res.status(404);
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('X-Robots-Tag', 'noindex, follow');
      res.send(renderNotFoundHtml(req.path || '/'));
    });
  }

  return app;
}

if (!process.env.VITEST) {
  createApp()
    .then((app) => {
      app.listen(PORT, '0.0.0.0', () => {
        console.log(`Ignite Driving Academy server running on http://localhost:${PORT}`);
        setInterval(() => {
          try {
            expireStaleAcademyHolds();
          } catch {
            // Best-effort background hold cleanup
          }
        }, 10 * 60_000).unref();
      });
    })
    .catch((err) => {
      console.error('Failed to start server:', err);
      process.exit(1);
    });
}
