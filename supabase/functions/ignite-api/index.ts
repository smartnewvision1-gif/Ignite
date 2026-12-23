// Ignite Driving Academy — Self-Contained Supabase Edge Function (`ignite-api`)
// Runs free on Supabase Edge Functions (London eu-west-2).
// Deploy via Supabase Dashboard -> Edge Functions -> ignite-api -> Code -> Deploy updates
// Keep "Verify JWT with legacy secret" = OFF (auth is enforced inside this function).

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const ENV_STAFF_PIN = (Deno.env.get('STAFF_UNLOCK_PIN') ?? '').trim();
const GEMINI_API_KEY = (Deno.env.get('GEMINI_API_KEY') ?? '').trim();

const adminDb = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const LOCKOUT_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const PBKDF2_ITERATIONS = 150_000;
const SAFETY_ALLOWANCE_MINUTES = 5;
const PIN_REGEX = /^\d{4,8}$/;
const CV_POSTCODE_REGEX = /^CV[1-6]\s*\d[A-Z]{2}$/i;
const SUGGESTED_TRAFFIC_MSG =
  'Hi, your instructor is running slightly behind due to Coventry traffic. Thank you for your patience — we will update you as soon as they are nearby.';

const ALLOWED_COLLECTIONS = new Set([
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
  'scheduling_config',
]);

const PACKAGE_PRICES: Record<string, { label: string; hours: number; basePricePence: number; promoEligible: boolean }> = {
  single1: { label: '1-Hour Single Lesson', hours: 1, basePricePence: 3400, promoEligible: false },
  single1_5: { label: '1.5-Hour Single Lesson', hours: 1.5, basePricePence: 5100, promoEligible: false },
  single2: { label: '2-Hour Single Lesson', hours: 2, basePricePence: 6500, promoEligible: false },
  block5: { label: '5-Hour Lesson Block', hours: 5, basePricePence: 16000, promoEligible: true },
  block10: { label: '10-Hour Lesson Block', hours: 10, basePricePence: 31000, promoEligible: true },
  block20: { label: '20-Hour Lesson Block', hours: 20, basePricePence: 60000, promoEligible: true },
  intensive10: { label: '10-Hour Intensive Course', hours: 10, basePricePence: 44000, promoEligible: false },
  intensive20: { label: '20-Hour Intensive Course', hours: 20, basePricePence: 84000, promoEligible: false },
  intensive30: { label: '30-Hour Intensive Course', hours: 30, basePricePence: 126000, promoEligible: false },
  intensive40: { label: '40-Hour Intensive Course', hours: 40, basePricePence: 160000, promoEligible: false },
  offer_taster: { label: 'Taster Session (1.5 Hours)', hours: 1.5, basePricePence: 4500, promoEligible: false },
  offer_beginner: { label: 'Beginner Package (3.5 Hours)', hours: 3.5, basePricePence: 9000, promoEligible: false },
  offer_bank_holiday: { label: 'Bank Holiday Deal (10 Hours)', hours: 10, basePricePence: 30000, promoEligible: false },
  test_hire_2: { label: 'Test Day Car Hire (2 Hours)', hours: 2, basePricePence: 6500, promoEligible: false },
  test_hire_2_5: { label: 'Test Day Car Hire (2.5 Hours)', hours: 2.5, basePricePence: 8200, promoEligible: false },
};

const DEFAULT_SCHEDULING = {
  earliestStartTime: '09:00',
  latestFinishTime: '19:00',
  advanceNoticeDays: 7,
  autoReleaseShortNoticeEmptySlots: false,
  blockedDates: [] as string[],
  slotOverrides: [] as Array<{
    id: string;
    instructorId: string;
    date: string;
    time: string;
    durationHours: number;
    mode: 'open' | 'blocked';
    note?: string;
  }>,
  updatedAt: new Date().toISOString(),
};

// Approximate Coventry sector-to-sector driving minutes (CV1–CV6)
const CV_TRAVEL_MATRIX: Record<string, Record<string, number>> = {
  CV1: { CV1: 6, CV2: 10, CV3: 11, CV4: 12, CV5: 10, CV6: 11 },
  CV2: { CV1: 10, CV2: 7, CV3: 12, CV4: 17, CV5: 14, CV6: 11 },
  CV3: { CV1: 11, CV2: 12, CV3: 8, CV4: 14, CV5: 15, CV6: 16 },
  CV4: { CV1: 12, CV2: 17, CV3: 14, CV4: 8, CV5: 12, CV6: 16 },
  CV5: { CV1: 10, CV2: 14, CV3: 15, CV4: 12, CV5: 7, CV6: 11 },
  CV6: { CV1: 11, CV2: 11, CV3: 16, CV4: 16, CV5: 11, CV6: 8 },
};

function cvDistrict(postcode: string): string {
  const m = String(postcode || '').toUpperCase().match(/\b(CV[1-6])\b/);
  return m ? m[1] : 'CV1';
}

function estimateTravelMinutes(fromPc: string, toPc: string): number {
  const a = cvDistrict(fromPc);
  const b = cvDistrict(toPc);
  return CV_TRAVEL_MATRIX[a]?.[b] ?? 12;
}

function parseMinutes(hhmm: string): number {
  const [h, m] = String(hhmm || '09:00').split(':').map(Number);
  return (Number.isFinite(h) ? h : 9) * 60 + (Number.isFinite(m) ? m : 0);
}

function formatMinutes(total: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(total)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function ceilTo5Minutes(mins: number): number {
  return Math.ceil(mins / 5) * 5;
}

function mapsDirUrl(from: string, to: string): string {
  return `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(from + ', Coventry UK')}&destination=${encodeURIComponent(to + ', Coventry UK')}&travelmode=driving`;
}

function isAllowedOrigin(origin: string | null): boolean {
  if (!origin) return false;
  try {
    const u = new URL(origin);
    if (u.protocol === 'https:' && /^([a-z0-9-]+\.)?ignitedrivingacademy\.com$/i.test(u.hostname)) return true;
    if (u.protocol === 'https:' && u.hostname.endsWith('.run.app')) return true;
    if ((u.hostname === 'localhost' || u.hostname === '127.0.0.1') && (u.protocol === 'http:' || u.protocol === 'https:')) return true;
  } catch {
    return false;
  }
  return false;
}

function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('origin');
  const allow = isAllowedOrigin(origin) ? origin! : 'https://admin.ignitedrivingacademy.com';
  return {
    'Access-Control-Allow-Origin': allow,
    'Vary': 'Origin',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, apikey, x-client-info',
    'X-Content-Type-Options': 'nosniff',
  };
}

function json(req: Request, body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(req), 'Content-Type': 'application/json; charset=utf-8' },
  });
}

function getClientIp(req: Request): string {
  const fwd = req.headers.get('x-forwarded-for');
  if (fwd) return fwd.split(',')[0].trim().slice(0, 64);
  return (req.headers.get('cf-connecting-ip') || 'unknown').slice(0, 64);
}

function extractBearer(req: Request): string | null {
  const auth = req.headers.get('authorization') || '';
  const match = auth.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

function toHex(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function fromHex(hex: string): Uint8Array {
  const out = new Uint8Array(Math.floor(hex.length / 2));
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function timingSafeEqualStr(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function sha256Hex(value: string): Promise<string> {
  return toHex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
}

async function pbkdf2Hex(pin: string, saltHex: string, iterations = PBKDF2_ITERATIONS): Promise<string> {
  const keyMat = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: fromHex(saltHex), iterations, hash: 'SHA-256' },
    keyMat,
    256
  );
  return toHex(bits);
}

async function hashPin(pin: string): Promise<{ salt: string; hashHex: string; iterations: number }> {
  const saltBytes = new Uint8Array(16);
  crypto.getRandomValues(saltBytes);
  const salt = toHex(saltBytes);
  return { salt, hashHex: await pbkdf2Hex(pin, salt, PBKDF2_ITERATIONS), iterations: PBKDF2_ITERATIONS };
}

function getTodayUkDate(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/London',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function addCalendarDays(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

function normalizePath(url: URL): string {
  let p = url.pathname.replace(/^\/functions\/v1/, '').replace(/^\/ignite-api(?=\/|$)/, '');
  if (!p.startsWith('/')) p = '/' + p;
  if (p.length > 1) p = p.replace(/\/+$/, '');
  return p;
}

async function appendAudit(action: string, actor: string, ref: string): Promise<void> {
  await adminDb.from('portal_audit_log').insert({ action, actor, ref: ref.slice(0, 200) });
}

async function getClaimedPin(): Promise<{ salt: string; hash_hex: string; iterations: number } | null> {
  const { data } = await adminDb.from('staff_auth').select('salt, hash_hex, iterations').eq('id', 1).maybeSingle();
  return data ?? null;
}

async function verifyActivePin(pin: string): Promise<boolean> {
  if (ENV_STAFF_PIN) return timingSafeEqualStr(pin, ENV_STAFF_PIN);
  const stored = await getClaimedPin();
  if (!stored) return false;
  return timingSafeEqualStr(await pbkdf2Hex(pin, stored.salt, stored.iterations || PBKDF2_ITERATIONS), stored.hash_hex);
}

async function getLockoutSeconds(ip: string): Promise<number> {
  const { data } = await adminDb.from('login_failures').select('locked_until').eq('ip', ip).maybeSingle();
  if (!data) return 0;
  const rem = Number(data.locked_until) - Date.now();
  return rem > 0 ? Math.ceil(rem / 1000) : 0;
}

async function recordFailure(ip: string): Promise<{ attemptsLeft: number; lockedSeconds: number }> {
  const { data } = await adminDb.from('login_failures').select('count').eq('ip', ip).maybeSingle();
  const nextCount = (Number(data?.count) || 0) + 1;
  if (nextCount >= MAX_ATTEMPTS) {
    await adminDb.from('login_failures').upsert({ ip, count: 0, locked_until: Date.now() + LOCKOUT_MS, updated_at: new Date().toISOString() });
    return { attemptsLeft: 0, lockedSeconds: Math.ceil(LOCKOUT_MS / 1000) };
  }
  await adminDb.from('login_failures').upsert({ ip, count: nextCount, locked_until: 0, updated_at: new Date().toISOString() });
  return { attemptsLeft: MAX_ATTEMPTS - nextCount, lockedSeconds: 0 };
}

async function issueSession(): Promise<{ token: string; expiresAt: number }> {
  const rawBytes = new Uint8Array(32);
  crypto.getRandomValues(rawBytes);
  const token = toHex(rawBytes);
  const expiresAt = Date.now() + SESSION_TTL_MS;
  await adminDb.from('staff_sessions').delete().lt('expires_at', Date.now());
  await adminDb.from('staff_sessions').insert({ token_hash: await sha256Hex(token), expires_at: expiresAt });
  return { token, expiresAt };
}

async function isValidSession(req: Request): Promise<boolean> {
  const token = extractBearer(req);
  if (!token) return false;
  const tokenHash = await sha256Hex(token);
  const { data } = await adminDb.from('staff_sessions').select('expires_at').eq('token_hash', tokenHash).maybeSingle();
  if (!data) return false;
  if (Number(data.expires_at) <= Date.now()) {
    await adminDb.from('staff_sessions').delete().eq('token_hash', tokenHash);
    return false;
  }
  return true;
}

async function getFlagBool(key: string, fallback = false): Promise<boolean> {
  const { data } = await adminDb.from('app_flags').select('value').eq('key', key).maybeSingle();
  return data ? data.value === 'true' : fallback;
}

async function getCollection(name: string): Promise<unknown> {
  const { data } = await adminDb.from('workspace_collections').select('json_value').eq('collection', name).maybeSingle();
  return data?.json_value ?? null;
}

async function setCollection(name: string, value: unknown): Promise<void> {
  await adminDb.from('workspace_collections').upsert({
    collection: name,
    json_value: value,
    updated_at: new Date().toISOString(),
  });
}

function mapBookingRow(row: Record<string, unknown>) {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    email: row.email,
    postcode: row.postcode,
    pickupAddress: row.pickup_address || '',
    transmission: row.transmission,
    packageId: row.package_id,
    packageLabel: row.package_label,
    hours: Number(row.hours) || 0,
    lessonDate: row.lesson_date || '',
    lessonTime: row.lesson_time || '',
    instructorId: row.instructor_id || '',
    travelEstimatedMinutes: row.travel_estimated_minutes ?? undefined,
    travelBufferMinutes: row.travel_buffer_minutes ?? undefined,
    travelSource: row.travel_source ?? undefined,
    student: Boolean(row.student),
    studentVerified: Boolean(row.student_verified),
    amountPence: Number(row.amount_pence) || 0,
    discountPence: Number(row.discount_pence) || 0,
    status: row.status,
    paymentMethod: row.payment_method,
    stripeSession: row.stripe_session || '',
    createdAt: row.created_at,
  };
}

function buildSchedulingResponse(raw: unknown) {
  const cfg = { ...DEFAULT_SCHEDULING, ...(typeof raw === 'object' && raw ? raw : {}) } as typeof DEFAULT_SCHEDULING;
  const todayUk = getTodayUkDate();
  const standardBookingStartsDate = addCalendarDays(todayUk, Number(cfg.advanceNoticeDays) || 7);
  const overrides = Array.isArray(cfg.slotOverrides) ? cfg.slotOverrides : [];
  const hasShortNoticeRelease = overrides.some((o) => o.mode === 'open' && o.date >= todayUk && o.date < standardBookingStartsDate);
  return {
    todayUk,
    standardBookingStartsDate,
    earliestStartTime: cfg.earliestStartTime || '09:00',
    latestFinishTime: cfg.latestFinishTime || '19:00',
    advanceNoticeDays: Number(cfg.advanceNoticeDays) || 7,
    autoReleaseShortNoticeEmptySlots: Boolean(cfg.autoReleaseShortNoticeEmptySlots),
    hasShortNoticeRelease,
    blockedDates: Array.isArray(cfg.blockedDates) ? cfg.blockedDates : [],
    slotOverrides: overrides,
    updatedAt: cfg.updatedAt || new Date().toISOString(),
  };
}

function instantConciergeReply(message: string): string {
  const q = message.toLowerCase();
  if (/price|cost|how much|rate|block|hour|single/.test(q)) {
    return 'Our Coventry lesson prices are:\n• 1-Hour Lesson: £34\n• 1.5-Hour Lesson: £52\n• 2-Hour Lesson: £65\n• 5-Hour Block: £160.00\n• 10-Hour Block: £310.00\n• 20-Hour Block: £600.00\n\nPick-up covers Coventry CV1–CV6 only.';
  }
  if (/cancel|refund|14.?day|deposit|split|intensive/.test(q)) {
    return 'Intensive courses split 50/50 (50% deposit to book, 50% balance before starting). You have a 14-day cancellation right, with any used lessons charged proportionately.';
  }
  if (/area|postcode|cover|cv|pickup|pick-up/.test(q)) {
    return 'We provide door-to-door pick-up across Coventry CV1–CV6 only. Standard bookings run 09:00–19:00 with a rolling 7-day advance booking window.';
  }
  return 'Hi! I’m Alisha at Ignite Driving Academy Coventry. We teach CV1–CV6 (£34/1h, £52/1.5h, £65/2h; blocks £160/£310/£600). Call or WhatsApp 0786 66 77 66 7 for instant help or ask about prices, postcodes, or booking!';
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(req) });

  const url = new URL(req.url);
  const path = normalizePath(url);
  const method = req.method.toUpperCase();

  try {
    // Health
    if (method === 'GET' && (path === '/' || path === '/api/health')) {
      return json(req, { status: 'ok', service: 'ignite-driving-academy', database: 'supabase-postgres' });
    }

    // Public bootstrap
    if (method === 'GET' && path === '/api/public/bootstrap') {
      const [settings, reviews, instructorsRaw, promoLive] = await Promise.all([
        getCollection('settings'),
        getCollection('reviews'),
        getCollection('instructors'),
        getFlagBool('promo_live', false),
      ]);
      const publicInstructors = Array.isArray(instructorsRaw)
        ? instructorsRaw.map((inst: Record<string, unknown>) => ({
            id: inst.id, name: inst.name, grade: inst.grade, zones: inst.zones,
            transmission: inst.transmission, vehicle: inst.vehicle, passRate: inst.passRate, rating: inst.rating,
          }))
        : [];
      return json(req, {
        settings: settings ?? null,
        cmsVersion: 1,
        promoLive,
        reviews: Array.isArray(reviews) ? reviews : [],
        instructors: publicInstructors,
      });
    }

    // Public promo
    if (method === 'GET' && path === '/api/promo') {
      const [settings, promoLive] = await Promise.all([getCollection('settings'), getFlagBool('promo_live', false)]);
      const s = (settings && typeof settings === 'object' ? settings : {}) as Record<string, unknown>;
      return json(req, {
        promoLive: promoLive && Boolean(s.studentDiscountEnabled),
        discountPct: typeof s.discountPct === 'number' ? Math.max(0, Math.min(40, s.discountPct)) : 10,
        promoCode: typeof s.promoCode === 'string' && s.promoCode ? s.promoCode : 'IGNITE10',
        scope: 'block_bookings_only',
      });
    }

    // Staff PIN auth
    if (method === 'GET' && path === '/api/staff/status') {
      const ip = getClientIp(req);
      const [claimed, lockedSeconds, authenticated] = await Promise.all([
        getClaimedPin(), getLockoutSeconds(ip), isValidSession(req),
      ]);
      const mode = ENV_STAFF_PIN ? 'env' : claimed ? 'claimed' : 'setup';
      return json(req, { configured: mode !== 'setup', mode, authenticated, lockedSeconds });
    }

    if (method === 'POST' && path === '/api/staff/setup') {
      if (ENV_STAFF_PIN || (await getClaimedPin())) {
        return json(req, { error: 'A staff unlock PIN is already configured. Please enter it to unlock.' }, 409);
      }
      const body = await req.json().catch(() => ({}));
      const pin = typeof body?.pin === 'string' ? body.pin.trim() : '';
      const confirmPin = typeof body?.confirmPin === 'string' ? body.confirmPin.trim() : '';
      if (!PIN_REGEX.test(pin)) return json(req, { error: 'Choose a numeric PIN between 4 and 8 digits.' }, 400);
      if (pin !== confirmPin) return json(req, { error: 'The two PIN entries do not match.' }, 400);
      const hashed = await hashPin(pin);
      await adminDb.from('staff_auth').upsert({
        id: 1, salt: hashed.salt, hash_hex: hashed.hashHex, iterations: hashed.iterations, updated_at: new Date().toISOString(),
      });
      await adminDb.from('login_failures').delete().eq('ip', getClientIp(req));
      await appendAudit('staff.pin.claimed', 'owner', 'first_time_setup');
      return json(req, { ...(await issueSession()), mode: 'claimed' });
    }

    if (method === 'POST' && path === '/api/staff/unlock') {
      const ip = getClientIp(req);
      const lockedSeconds = await getLockoutSeconds(ip);
      if (lockedSeconds > 0) {
        return json(req, { error: `Too many incorrect PIN attempts. Try again in ${Math.ceil(lockedSeconds / 60)} minute(s).`, lockedSeconds }, 429);
      }
      if (!ENV_STAFF_PIN && !(await getClaimedPin())) {
        return json(req, { error: 'No staff PIN has been created yet. Complete first-time PIN setup first.' }, 400);
      }
      const body = await req.json().catch(() => ({}));
      const pin = typeof body?.pin === 'string' ? body.pin.trim() : '';
      if (!pin || pin.length > 32) return json(req, { error: 'Enter your staff unlock PIN.' }, 400);
      if (!(await verifyActivePin(pin))) {
        const failure = await recordFailure(ip);
        if (failure.lockedSeconds > 0) {
          await appendAudit('staff.unlock.locked', 'owner', ip);
          return json(req, { error: 'Staff unlock locked for 15 minutes after 5 incorrect attempts.', lockedSeconds: failure.lockedSeconds }, 429);
        }
        return json(req, { error: `Incorrect PIN. ${failure.attemptsLeft} attempt${failure.attemptsLeft === 1 ? '' : 's'} remaining.`, attemptsLeft: failure.attemptsLeft }, 401);
      }
      await adminDb.from('login_failures').delete().eq('ip', ip);
      return json(req, { ...(await issueSession()), mode: ENV_STAFF_PIN ? 'env' : 'claimed' });
    }

    if (method === 'POST' && path === '/api/staff/change-pin') {
      if (!(await isValidSession(req))) return json(req, { error: 'Unlock the staff portal first.' }, 401);
      if (ENV_STAFF_PIN) return json(req, { error: 'PIN is managed by STAFF_UNLOCK_PIN in Supabase Secrets.' }, 400);
      const body = await req.json().catch(() => ({}));
      const currentPin = typeof body?.currentPin === 'string' ? body.currentPin.trim() : '';
      const newPin = typeof body?.newPin === 'string' ? body.newPin.trim() : '';
      if (!(await verifyActivePin(currentPin))) return json(req, { error: 'Current PIN is incorrect.' }, 401);
      if (!PIN_REGEX.test(newPin)) return json(req, { error: 'New PIN must be 4 to 8 digits.' }, 400);
      const hashed = await hashPin(newPin);
      await adminDb.from('staff_auth').upsert({
        id: 1, salt: hashed.salt, hash_hex: hashed.hashHex, iterations: hashed.iterations, updated_at: new Date().toISOString(),
      });
      await appendAudit('staff.pin.changed', 'owner', 'supabase_auth');
      return json(req, { updated: true });
    }

    if (method === 'POST' && path === '/api/staff/lock') {
      const token = extractBearer(req);
      if (token) {
        await adminDb.from('staff_sessions').delete().eq('token_hash', await sha256Hex(token));
        await appendAudit('staff.session.locked', 'owner', 'manual_lock');
      }
      return json(req, { locked: true });
    }

    // Scheduling config
    if (method === 'GET' && path === '/api/scheduling/config') {
      return json(req, buildSchedulingResponse(await getCollection('scheduling_config')));
    }

    if (method === 'PUT' && path === '/api/scheduling/config') {
      if (!(await isValidSession(req))) return json(req, { error: 'Unlock the staff portal first.' }, 401);
      const body = await req.json().catch(() => ({}));
      const current = { ...DEFAULT_SCHEDULING, ...((await getCollection('scheduling_config')) as Record<string, unknown> || {}) };
      const next = {
        ...current,
        earliestStartTime: typeof body?.earliestStartTime === 'string' ? body.earliestStartTime : current.earliestStartTime,
        latestFinishTime: typeof body?.latestFinishTime === 'string' ? body.latestFinishTime : current.latestFinishTime,
        advanceNoticeDays: typeof body?.advanceNoticeDays === 'number' ? Math.max(0, Math.min(60, body.advanceNoticeDays)) : current.advanceNoticeDays,
        autoReleaseShortNoticeEmptySlots:
          typeof body?.autoReleaseShortNoticeEmptySlots === 'boolean'
            ? body.autoReleaseShortNoticeEmptySlots
            : current.autoReleaseShortNoticeEmptySlots,
        updatedAt: new Date().toISOString(),
      };
      await setCollection('scheduling_config', next);
      await appendAudit('scheduling.config_updated', 'owner', `${next.earliestStartTime}-${next.latestFinishTime}`);
      return json(req, {
        todayUk: getTodayUkDate(),
        standardBookingStartsDate: addCalendarDays(getTodayUkDate(), Number(next.advanceNoticeDays) || 7),
        config: next,
      });
    }

    // Smart travel-time schedule analysis
    if (method === 'GET' && path === '/api/diary/smart-schedule') {
      if (!(await isValidSession(req))) return json(req, { error: 'Unlock the staff portal first.' }, 401);
      const date = url.searchParams.get('date') || getTodayUkDate();
      const instructorFilter = url.searchParams.get('instructorId') || '';
      const [lessonsRaw, instructorsRaw] = await Promise.all([getCollection('lessons'), getCollection('instructors')]);
      const allLessons = Array.isArray(lessonsRaw) ? (lessonsRaw as Array<Record<string, unknown>>) : [];
      const allInstructors = Array.isArray(instructorsRaw) ? (instructorsRaw as Array<Record<string, unknown>>) : [];

      const activeIds = instructorFilter && instructorFilter !== 'all'
        ? [instructorFilter]
        : Array.from(new Set(allInstructors.map((i) => String(i.id || 'inst-1'))));
      if (activeIds.length === 0) activeIds.push('inst-1');

      const reports = activeIds.map((instId) => {
        const instName = String(allInstructors.find((i) => i.id === instId)?.name || 'Instructor');
        const dayLessons = allLessons
          .filter((l) => l.date === date && String(l.instructorId || 'inst-1') === instId && l.status !== 'Cancelled')
          .sort((a, b) => parseMinutes(String(a.time)) - parseMinutes(String(b.time)));

        const legs = [];
        let conflictCount = 0;
        let trafficAlertCount = 0;
        for (let i = 0; i < dayLessons.length - 1; i++) {
          const prev = dayLessons[i];
          const next = dayLessons[i + 1];
          const prevEndMin = parseMinutes(String(prev.time)) + Math.round((Number(prev.durationHours) || 1) * 60);
          const nextStartMin = parseMinutes(String(next.time));
          const actualGap = nextStartMin - prevEndMin;
          const prevPc = String(prev.dropoffPostcode || prev.postcode || 'CV1 2GT');
          const nextPc = String(next.postcode || 'CV1 2GT');
          const staticMinutes = estimateTravelMinutes(prevPc, nextPc);
          const requiredBuffer = staticMinutes + SAFETY_ALLOWANCE_MINUTES;
          const hasConflict = actualGap < requiredBuffer;
          const trafficWarning = !hasConflict && actualGap < requiredBuffer + 5;
          if (hasConflict) conflictCount++;
          if (trafficWarning) trafficAlertCount++;
          const availTime = formatMinutes(ceilTo5Minutes(prevEndMin + requiredBuffer));
          legs.push({
            previousLessonId: String(prev.id),
            previousLessonTime: String(prev.time),
            previousLessonEndTime: formatMinutes(prevEndMin),
            previousLabel: String(prev.studentName || prev.entryType || 'Lesson'),
            previousLocation: String(prev.dropoffAddress || prev.pickupAddress || prevPc),
            previousPostcode: prevPc,
            nextLessonId: String(next.id),
            nextLessonTime: String(next.time),
            nextLessonEndTime: formatMinutes(nextStartMin + Math.round((Number(next.durationHours) || 1) * 60)),
            nextLabel: String(next.studentName || next.entryType || 'Lesson'),
            nextLocation: String(next.pickupAddress || nextPc),
            nextPostcode: nextPc,
            googleEstimatedMinutes: staticMinutes,
            staticMinutes,
            trafficDelayMinutes: 0,
            safetyAllowanceMinutes: SAFETY_ALLOWANCE_MINUTES,
            requiredBufferMinutes: requiredBuffer,
            actualGapMinutes: actualGap,
            availableNextBookingTime: availTime,
            hasConflict,
            trafficWarning,
            conflictReason: hasConflict ? `Gap of ${actualGap} min is shorter than required ${requiredBuffer} min (${staticMinutes}m drive + 5m safety).` : null,
            navigationUrl: mapsDirUrl(prevPc, nextPc),
            source: 'coventry_matrix',
            verified: true,
            trafficAware: false,
          });
        }

        const lastLesson = dayLessons[dayLessons.length - 1];
        const nextAvail = lastLesson
          ? formatMinutes(ceilTo5Minutes(parseMinutes(String(lastLesson.time)) + Math.round((Number(lastLesson.durationHours) || 1) * 60) + SAFETY_ALLOWANCE_MINUTES + 10))
          : '09:00';

        return {
          date,
          instructorId: instId,
          instructorName: instName,
          legs,
          availableNextBookingTime: nextAvail,
          conflictCount,
          trafficAlertCount,
        };
      });

      return json(req, {
        safetyAllowanceMinutes: SAFETY_ALLOWANCE_MINUTES,
        suggestedTrafficMessage: SUGGESTED_TRAFFIC_MSG,
        liveMapsConfigured: false,
        reports,
      });
    }

    // Public availability slots (respects 7-day rolling rule, 09:00–19:00, blocked dates & overrides)
    if (method === 'GET' && path === '/api/diary/availability') {
      const cfgResp = buildSchedulingResponse(await getCollection('scheduling_config'));
      const date = url.searchParams.get('date') || cfgResp.standardBookingStartsDate;
      const hours = Math.max(1, Math.min(4, Number(url.searchParams.get('hours')) || 1));
      const postcode = (url.searchParams.get('postcode') || 'CV1 2GT').toUpperCase();
      const transmission = url.searchParams.get('transmission') || 'Manual';
      const [lessonsRaw, instructorsRaw] = await Promise.all([getCollection('lessons'), getCollection('instructors')]);
      const allLessons = Array.isArray(lessonsRaw) ? (lessonsRaw as Array<Record<string, unknown>>) : [];
      const instructors = Array.isArray(instructorsRaw) && instructorsRaw.length > 0
        ? (instructorsRaw as Array<Record<string, unknown>>)
        : [{ id: 'inst-1', name: 'Mohammed Farukh Khan', transmission: 'Manual' }];

      const isBlocked = cfgResp.blockedDates.includes(date);
      const isTooSoon = date < cfgResp.standardBookingStartsDate;
      const openOverrideTimes = new Set(
        cfgResp.slotOverrides.filter((o) => o.date === date && o.mode === 'open').map((o) => o.time)
      );

      const startMin = parseMinutes(cfgResp.earliestStartTime);
      const endMin = parseMinutes(cfgResp.latestFinishTime);
      const durMin = Math.round(hours * 60);
      const latestStart = endMin - durMin;
      const slots: Array<Record<string, unknown>> = [];

      if (!isBlocked) {
        for (let t = startMin; t <= latestStart; t += 30) {
          const hhmm = formatMinutes(t);
          if (isTooSoon && !openOverrideTimes.has(hhmm)) continue;
          const matchingInst = instructors.find((inst) => {
            const txOk = !transmission || transmission === 'All' || String(inst.transmission || 'Manual').toLowerCase().includes(transmission.toLowerCase()) || String(inst.transmission || '').toLowerCase() === 'both';
            if (!txOk) return false;
            const instLessons = allLessons.filter(
              (l) => l.date === date && String(l.instructorId || 'inst-1') === String(inst.id || 'inst-1') && l.status !== 'Cancelled'
            );
            return !instLessons.some((l) => {
              const ls = parseMinutes(String(l.time));
              const le = ls + Math.round((Number(l.durationHours) || 1) * 60);
              return t < le + 10 && t + durMin > ls - 10;
            });
          });
          if (matchingInst) {
            slots.push({
              date,
              time: hhmm,
              endTime: formatMinutes(t + durMin),
              durationHours: hours,
              instructorId: matchingInst.id,
              instructorName: matchingInst.name,
              transmission: matchingInst.transmission || transmission,
              postcode,
              available: true,
              travelBufferMinutes: 15,
            });
          }
        }
      }

      return json(req, {
        date,
        slots,
        todayUk: cfgResp.todayUk,
        standardBookingStartsDate: cfgResp.standardBookingStartsDate,
        advanceNoticeDays: cfgResp.advanceNoticeDays,
        autoReleaseShortNoticeEmptySlots: cfgResp.autoReleaseShortNoticeEmptySlots,
        hasShortNoticeRelease: openOverrideTimes.size > 0,
        workingHours: {
          earliestStartTime: cfgResp.earliestStartTime,
          latestFinishTime: cfgResp.latestFinishTime,
          latestStartTime: formatMinutes(latestStart),
        },
        dateBlocked: isBlocked,
        dateBlockedReason: isBlocked ? 'This date is blocked for online bookings.' : null,
      });
    }

    // Public travel estimate check
    if (method === 'POST' && path === '/api/scheduling/estimate') {
      const body = await req.json().catch(() => ({}));
      const postcode = String(body?.postcode || '').trim().toUpperCase();
      if (!CV_POSTCODE_REGEX.test(postcode)) {
        return json(req, { error: 'We cover Coventry CV1–CV6 pick-up postcodes only.' }, 400);
      }
      const cfgResp = buildSchedulingResponse(await getCollection('scheduling_config'));
      const date = String(body?.date || cfgResp.standardBookingStartsDate);
      const time = String(body?.time || '10:00');
      const durationHours = Number(body?.durationHours) || 1;
      const startMin = parseMinutes(time);
      const endMin = startMin + Math.round(durationHours * 60);
      const inWindow = startMin >= parseMinutes(cfgResp.earliestStartTime) && endMin <= parseMinutes(cfgResp.latestFinishTime);
      const est = estimateTravelMinutes('CV1 2GT', postcode);
      const buf = est + SAFETY_ALLOWANCE_MINUTES;
      return json(req, {
        available: inWindow && !cfgResp.blockedDates.includes(date),
        requiredBufferBeforeMinutes: buf,
        requiredBufferAfterMinutes: buf,
        beforeJourney: { estimatedMinutes: est, requiredBufferMinutes: buf, source: 'coventry_matrix', trafficAware: false },
        message: inWindow ? `Estimated Coventry travel buffer: ${buf} min (${est}m drive + 5m safety).` : `Lessons run ${cfgResp.earliestStartTime}–${cfgResp.latestFinishTime}.`,
      });
    }

    // Diary lessons CRUD
    if (method === 'POST' && path === '/api/diary/lessons') {
      if (!(await isValidSession(req))) return json(req, { error: 'Unlock the staff portal first.' }, 401);
      const body = await req.json().catch(() => ({}));
      const existing = (await getCollection('lessons')) as Array<Record<string, unknown>> | null;
      const list = Array.isArray(existing) ? existing : [];
      const newLesson = {
        ...body,
        id: typeof body?.id === 'string' && body.id ? body.id : `les-${Date.now()}`,
        status: typeof body?.status === 'string' ? body.status : 'Scheduled',
        mockTestDaysAway: body?.mockTestDaysAway ?? null,
        dispatchSent: Boolean(body?.dispatchSent),
      };
      await setCollection('lessons', [newLesson, ...list]);
      return json(req, { lesson: newLesson }, 201);
    }

    const lessonMatch = path.match(/^\/api\/diary\/lessons\/([^/]+)$/);
    if (lessonMatch && method === 'PATCH') {
      if (!(await isValidSession(req))) return json(req, { error: 'Unlock the staff portal first.' }, 401);
      const id = decodeURIComponent(lessonMatch[1]);
      const body = await req.json().catch(() => ({}));
      const existing = (await getCollection('lessons')) as Array<Record<string, unknown>> | null;
      const list = Array.isArray(existing) ? existing : [];
      let updated: Record<string, unknown> | null = null;
      const nextList = list.map((l) => {
        if (String(l.id) === id) {
          updated = { ...l, ...body, id: l.id };
          return updated;
        }
        return l;
      });
      if (!updated) return json(req, { error: 'Lesson not found.' }, 404);
      await setCollection('lessons', nextList);
      return json(req, { lesson: updated });
    }

    if (lessonMatch && method === 'DELETE') {
      if (!(await isValidSession(req))) return json(req, { error: 'Unlock the staff portal first.' }, 401);
      const id = decodeURIComponent(lessonMatch[1]);
      const existing = (await getCollection('lessons')) as Array<Record<string, unknown>> | null;
      const list = Array.isArray(existing) ? existing : [];
      await setCollection('lessons', list.filter((l) => String(l.id) !== id));
      return json(req, { deleted: true, id });
    }

    const trafficMatch = path.match(/^\/api\/diary\/lessons\/([^/]+)\/traffic-delay-alert$/);
    if (trafficMatch && method === 'POST') {
      if (!(await isValidSession(req))) return json(req, { error: 'Unlock the staff portal first.' }, 401);
      const id = decodeURIComponent(trafficMatch[1]);
      const body = await req.json().catch(() => ({}));
      await appendAudit('diary.traffic_delay_alert', 'instructor', `${id} (+${Number(body?.estimatedDelayMinutes) || 10}m)`);
      return json(req, { sent: true, lessonId: id });
    }

    // Diary blocked dates & slot overrides
    if (method === 'POST' && path === '/api/diary/blocked-dates') {
      if (!(await isValidSession(req))) return json(req, { error: 'Unlock the staff portal first.' }, 401);
      const body = await req.json().catch(() => ({}));
      const date = typeof body?.date === 'string' ? body.date.trim() : '';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return json(req, { error: 'Use YYYY-MM-DD date format.' }, 400);
      const current = { ...DEFAULT_SCHEDULING, ...((await getCollection('scheduling_config')) as Record<string, unknown> || {}) };
      const set = new Set([...(Array.isArray(current.blockedDates) ? current.blockedDates : []), date]);
      const next = { ...current, blockedDates: Array.from(set).sort(), updatedAt: new Date().toISOString() };
      await setCollection('scheduling_config', next);
      return json(req, { blockedDates: next.blockedDates });
    }

    const blockedMatch = path.match(/^\/api\/diary\/blocked-dates\/(\d{4}-\d{2}-\d{2})$/);
    if (method === 'DELETE' && blockedMatch) {
      if (!(await isValidSession(req))) return json(req, { error: 'Unlock the staff portal first.' }, 401);
      const current = { ...DEFAULT_SCHEDULING, ...((await getCollection('scheduling_config')) as Record<string, unknown> || {}) };
      const next = {
        ...current,
        blockedDates: (Array.isArray(current.blockedDates) ? current.blockedDates : []).filter((d) => d !== blockedMatch[1]),
        updatedAt: new Date().toISOString(),
      };
      await setCollection('scheduling_config', next);
      return json(req, { blockedDates: next.blockedDates });
    }

    if (method === 'POST' && path === '/api/diary/slot-overrides') {
      if (!(await isValidSession(req))) return json(req, { error: 'Unlock the staff portal first.' }, 401);
      const body = await req.json().catch(() => ({}));
      const current = { ...DEFAULT_SCHEDULING, ...((await getCollection('scheduling_config')) as Record<string, unknown> || {}) };
      const override = {
        id: `ovr-${Date.now()}`,
        instructorId: String(body?.instructorId || 'inst-1'),
        date: String(body?.date || getTodayUkDate()),
        time: String(body?.time || '10:00'),
        durationHours: Number(body?.durationHours) || 1,
        mode: body?.mode === 'blocked' ? 'blocked' : 'open',
        note: typeof body?.note === 'string' ? body.note.slice(0, 140) : undefined,
      };
      const existing = Array.isArray(current.slotOverrides) ? current.slotOverrides : [];
      const next = { ...current, slotOverrides: [override, ...existing], updatedAt: new Date().toISOString() };
      await setCollection('scheduling_config', next);
      return json(req, { override, slotOverrides: next.slotOverrides }, 201);
    }

    const overrideDel = path.match(/^\/api\/diary\/slot-overrides\/([^/]+)$/);
    if (method === 'DELETE' && overrideDel) {
      if (!(await isValidSession(req))) return json(req, { error: 'Unlock the staff portal first.' }, 401);
      const id = decodeURIComponent(overrideDel[1]);
      const current = { ...DEFAULT_SCHEDULING, ...((await getCollection('scheduling_config')) as Record<string, unknown> || {}) };
      const next = {
        ...current,
        slotOverrides: (Array.isArray(current.slotOverrides) ? current.slotOverrides : []).filter((o) => String(o.id) !== id),
        updatedAt: new Date().toISOString(),
      };
      await setCollection('scheduling_config', next);
      return json(req, { deleted: true, slotOverrides: next.slotOverrides });
    }

    // Admin workspace CRUD
    if (method === 'GET' && path === '/api/admin/workspace') {
      if (!(await isValidSession(req))) return json(req, { error: 'Unlock the staff portal first.' }, 401);
      const [{ data: rows }, { data: bookings }, promoLive] = await Promise.all([
        adminDb.from('workspace_collections').select('collection, json_value'),
        adminDb.from('portal_bookings').select('*').order('created_at', { ascending: false }).limit(500),
        getFlagBool('promo_live', false),
      ]);
      const map: Record<string, unknown> = {};
      for (const r of rows ?? []) map[r.collection as string] = r.json_value;
      return json(req, {
        ...map,
        bookings: (bookings ?? []).map((b) => mapBookingRow(b as Record<string, unknown>)),
        promoLive,
      });
    }

    const colMatch = path.match(/^\/api\/admin\/workspace\/([a-zA-Z_]+)$/);
    if (method === 'PUT' && colMatch) {
      if (!(await isValidSession(req))) return json(req, { error: 'Unlock the staff portal first.' }, 401);
      const collection = colMatch[1];
      if (!ALLOWED_COLLECTIONS.has(collection)) return json(req, { error: 'Unknown workspace collection.' }, 400);
      const body = await req.json().catch(() => ({}));
      if (!('data' in (body || {}))) return json(req, { error: 'Missing data payload.' }, 400);
      await setCollection(collection, body.data);
      return json(req, { saved: true, collection });
    }

    if (method === 'PATCH' && path === '/api/admin/promo') {
      if (!(await isValidSession(req))) return json(req, { error: 'Unlock the staff portal first.' }, 401);
      const body = await req.json().catch(() => ({}));
      if (typeof body?.promoLive !== 'boolean') return json(req, { error: 'Provide { promoLive: boolean }.' }, 400);
      await adminDb.from('app_flags').upsert({ key: 'promo_live', value: String(body.promoLive), updated_at: new Date().toISOString() });
      const existing = await getCollection('settings');
      if (existing && typeof existing === 'object') {
        await setCollection('settings', { ...(existing as Record<string, unknown>), studentDiscountEnabled: body.promoLive });
      }
      await appendAudit('promo.toggled', 'owner', body.promoLive ? 'enabled' : 'disabled');
      return json(req, { promoLive: body.promoLive });
    }

    if (method === 'GET' && path === '/api/admin/bookings') {
      if (!(await isValidSession(req))) return json(req, { error: 'Unlock the staff portal first.' }, 401);
      const { data } = await adminDb.from('portal_bookings').select('*').order('created_at', { ascending: false }).limit(500);
      return json(req, { bookings: (data ?? []).map((b) => mapBookingRow(b as Record<string, unknown>)) });
    }

    const bookingPatch = path.match(/^\/api\/admin\/bookings\/([^/]+)$/);
    if (method === 'PATCH' && bookingPatch) {
      if (!(await isValidSession(req))) return json(req, { error: 'Unlock the staff portal first.' }, 401);
      const id = decodeURIComponent(bookingPatch[1]).slice(0, 40);
      const body = await req.json().catch(() => ({}));
      const status = typeof body?.status === 'string' ? body.status : '';
      if (status === 'paid') return json(req, { error: 'Status "paid" is webhook-only and cannot be set manually.' }, 403);
      if (!['pending', 'confirmed', 'cancelled', 'completed'].includes(status)) return json(req, { error: 'Status not in allow-list.' }, 400);
      const { data } = await adminDb.from('portal_bookings').update({ status }).eq('id', id).select('*').maybeSingle();
      if (!data) return json(req, { error: 'Booking not found.' }, 404);
      await appendAudit('booking.status_updated', 'owner', `${id} -> ${status}`);
      return json(req, { booking: mapBookingRow(data as Record<string, unknown>) });
    }

    const verifyMatch = path.match(/^\/api\/admin\/bookings\/([^/]+)\/verify-student$/);
    if (method === 'POST' && verifyMatch) {
      if (!(await isValidSession(req))) return json(req, { error: 'Unlock the staff portal first.' }, 401);
      const id = decodeURIComponent(verifyMatch[1]).slice(0, 40);
      const { data: existing } = await adminDb.from('portal_bookings').select('*').eq('id', id).maybeSingle();
      if (!existing) return json(req, { error: 'Booking not found.' }, 404);
      const pkg = PACKAGE_PRICES[String(existing.package_id)];
      if (!pkg || !pkg.promoEligible || !(await getFlagBool('promo_live', false))) {
        return json(req, { error: '10% student discount applies to active block bookings only.' }, 400);
      }
      const nextAmountPence = Math.round(pkg.basePricePence * 0.9);
      const { data } = await adminDb
        .from('portal_bookings')
        .update({ student_verified: true, amount_pence: nextAmountPence, discount_pence: pkg.basePricePence - nextAmountPence })
        .eq('id', id).select('*').single();
      await appendAudit('booking.student_verified', 'owner', `${id} · -10% block discount`);
      return json(req, { booking: mapBookingRow(data as Record<string, unknown>) });
    }

    if (method === 'GET' && path === '/api/admin/payment-reminders') {
      if (!(await isValidSession(req))) return json(req, { error: 'Unlock the staff portal first.' }, 401);
      const { data } = await adminDb.from('portal_bookings').select('*').eq('status', 'pending').order('created_at', { ascending: false }).limit(100);
      return json(req, { dispatches: [], provisionalBookings: (data ?? []).map((b) => mapBookingRow(b as Record<string, unknown>)) });
    }

    if (method === 'POST' && path === '/api/admin/payment-reminders/run') {
      if (!(await isValidSession(req))) return json(req, { error: 'Unlock the staff portal first.' }, 401);
      return json(req, { sentCount: 0, allDispatches: [] });
    }

    if (method === 'GET' && path === '/api/admin/audit-log') {
      if (!(await isValidSession(req))) return json(req, { error: 'Unlock the staff portal first.' }, 401);
      const [{ count: bookingsCount }, { count: activeSessionsCount }, { count: auditLogCount }, { data: recentAudit }, promoLive] =
        await Promise.all([
          adminDb.from('portal_bookings').select('id', { count: 'exact', head: true }),
          adminDb.from('staff_sessions').select('token_hash', { count: 'exact', head: true }).gt('expires_at', Date.now()),
          adminDb.from('portal_audit_log').select('id', { count: 'exact', head: true }),
          adminDb.from('portal_audit_log').select('*').order('at', { ascending: false }).limit(25),
          getFlagBool('promo_live', false),
        ]);
      return json(req, {
        bookingsCount: bookingsCount ?? 0,
        activeSessionsCount: activeSessionsCount ?? 0,
        processedEventsCount: 0,
        auditLogCount: auditLogCount ?? 0,
        sessionTtlMinutes: Math.floor(SESSION_TTL_MS / 60_000),
        stripeConfigured: Boolean(Deno.env.get('STRIPE_SECRET_KEY')),
        webhookSecretConfigured: Boolean(Deno.env.get('STRIPE_WEBHOOK_SECRET')),
        promoLive,
        databasePath: 'supabase-postgres (eu-west-2)',
        recentAudit: recentAudit ?? [],
      });
    }

    // Public enquiry form
    if (method === 'POST' && path === '/api/enquiry') {
      const body = await req.json().catch(() => ({}));
      const name = typeof body?.name === 'string' ? body.name.trim().slice(0, 120) : '';
      const email = typeof body?.email === 'string' ? body.email.trim().slice(0, 180) : '';
      const phone = typeof body?.phone === 'string' ? body.phone.trim().slice(0, 40) : '';
      const postcode = typeof body?.postcode === 'string' ? body.postcode.trim().toUpperCase().slice(0, 12) : '';
      const message = typeof body?.message === 'string' ? body.message.trim().slice(0, 2000) : '';
      if (!name || !message) return json(req, { error: 'Please include your name and message.' }, 400);
      if (postcode && !CV_POSTCODE_REGEX.test(postcode)) {
        return json(req, { error: 'We currently cover Coventry CV1–CV6 pick-up postcodes only.' }, 400);
      }
      await adminDb.from('portal_enquiries').insert({ name, email, phone, postcode, message });
      return json(req, { ok: true, message: 'Enquiry received. We will reply shortly.' });
    }

    // Ask Alisha AI concierge (uses Gemini when GEMINI_API_KEY secret is set, otherwise instant Ignite FAQ)
    if (method === 'POST' && path === '/api/ai/concierge') {
      const body = await req.json().catch(() => ({}));
      const message = typeof body?.message === 'string' ? body.message.trim().slice(0, 800) : '';
      if (!message) return json(req, { error: 'Please enter a question.' }, 400);

      let replyText = instantConciergeReply(message);
      if (GEMINI_API_KEY) {
        try {
          const gRes = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                systemInstruction: {
                  parts: [{
                    text: 'You are Alisha, the friendly assistant for Ignite Driving Academy in Coventry (CV1–CV6 pick-up only). Prices: 1h £34, 1.5h £52, 2h £65, 5h block £160.00, 10h block £310.00, 20h block £600.00. Standard bookings 09:00–19:00, rolling 7-day advance booking rule. Intensive courses split 50/50 deposit/balance. 14-day proportionate cancellation right. Phone/WhatsApp: 0786 66 77 66 7. Keep replies concise and warm.',
                  }],
                },
                contents: [{ role: 'user', parts: [{ text: message }] }],
              }),
            }
          );
          if (gRes.ok) {
            const gData = await gRes.json();
            const candidate = gData?.candidates?.[0]?.content?.parts?.[0]?.text;
            if (typeof candidate === 'string' && candidate.trim()) replyText = candidate.trim();
          }
        } catch {
          // Graceful instant fallback above
        }
      }

      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify({ delta: replyText })}\n\n`));
          controller.enqueue(encoder.encode(`data: ${JSON.stringify({ done: true })}\n\n`));
          controller.close();
        },
      });
      return new Response(stream, {
        status: 200,
        headers: { ...corsHeaders(req), 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache' },
      });
    }

    return json(req, { error: `Route not implemented on ignite-api: ${method} ${path}` }, 404);
  } catch (err) {
    console.error('[ignite-api] Error:', err);
    return json(req, { error: 'Server error while processing request.' }, 500);
  }
});
