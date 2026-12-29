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
const MIN_APPOINTMENT_GAP_MINUTES = 25;
const SAFETY_ALLOWANCE_MINUTES = 10;
const PIN_REGEX = /^\d{4,8}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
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
  single1: { label: '1-Hour Single Lesson', hours: 1, basePricePence: 3600, promoEligible: false },
  single1_5: { label: '1.5-Hour Single Lesson', hours: 1.5, basePricePence: 5400, promoEligible: false },
  single2: { label: '2-Hour Single Lesson', hours: 2, basePricePence: 6800, promoEligible: false },
  block5: { label: '5-Hour Lesson Block', hours: 5, basePricePence: 17000, promoEligible: true },
  block10: { label: '10-Hour Lesson Block', hours: 10, basePricePence: 33000, promoEligible: true },
  block20: { label: '20-Hour Lesson Block', hours: 20, basePricePence: 64000, promoEligible: true },
  intensive10: { label: '10 Hours Intensive', hours: 10, basePricePence: 50000, promoEligible: false },
  intensive20: { label: '20 Hours Intensive', hours: 20, basePricePence: 90000, promoEligible: false },
  intensive30: { label: '30 Hours Intensive', hours: 30, basePricePence: 130000, promoEligible: false },
  intensive40: { label: '40 Hours Intensive', hours: 40, basePricePence: 170000, promoEligible: false },
  offer_taster: { label: 'Taster Session (1.5 Hours)', hours: 1.5, basePricePence: 4500, promoEligible: false },
  offer_beginner: { label: 'Beginner Package (3.5 Hours)', hours: 3.5, basePricePence: 9000, promoEligible: false },
  offer_bank_holiday: { label: 'Bank Holiday Deal (10 Hours)', hours: 10, basePricePence: 30000, promoEligible: false },
  test_hire_2: { label: 'Test Day Car Hire (2 Hours)', hours: 2, basePricePence: 6800, promoEligible: false },
  test_hire_2_5: { label: 'Test Day Car Hire (2.5 Hours)', hours: 2.5, basePricePence: 8500, promoEligible: false },
};

const DEFAULT_SCHEDULING = {
  earliestStartTime: '09:00',
  latestFinishTime: '19:00',
  advanceNoticeDays: 7,
  autoReleaseShortNoticeEmptySlots: false,
  showPreferredTimeSlot: false,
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

const CV_TRAVEL_MATRIX: Record<string, Record<string, number>> = {
  CV1: { CV1: 6, CV2: 10, CV3: 11, CV4: 12, CV5: 10, CV6: 11 },
  CV2: { CV1: 10, CV2: 7, CV3: 12, CV4: 17, CV5: 14, CV6: 11 },
  CV3: { CV1: 11, CV2: 12, CV3: 8, CV4: 14, CV5: 15, CV6: 16 },
  CV4: { CV1: 12, CV2: 17, CV3: 14, CV4: 8, CV5: 12, CV6: 16 },
  CV5: { CV1: 10, CV2: 14, CV3: 15, CV4: 12, CV5: 7, CV6: 11 },
  CV6: { CV1: 11, CV2: 11, CV3: 16, CV4: 16, CV5: 11, CV6: 8 },
};

type UserRole = 'owner' | 'admin' | 'instructor' | 'customer';

interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  phone?: string;
  postcode?: string;
  role: UserRole;
  instructorId?: string | null;
  mfaEnabled: boolean;
  mfaVerified: boolean;
}

interface ResolvedAuth {
  kind: 'staff_pin' | 'user';
  user: AuthUser;
}

function cleanStr(val: unknown, maxLen: number): string {
  return typeof val === 'string' ? val.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen) : '';
}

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

async function pbkdf2Hex(secret: string, saltHex: string, iterations = PBKDF2_ITERATIONS): Promise<string> {
  const keyMat = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: fromHex(saltHex), iterations, hash: 'SHA-256' },
    keyMat,
    256
  );
  return toHex(bits);
}

async function hashSecret(secret: string): Promise<{ salt: string; hashHex: string; iterations: number }> {
  const saltBytes = new Uint8Array(16);
  crypto.getRandomValues(saltBytes);
  const salt = toHex(saltBytes);
  return { salt, hashHex: await pbkdf2Hex(secret, salt, PBKDF2_ITERATIONS), iterations: PBKDF2_ITERATIONS };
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

function mapUserRow(row: Record<string, unknown>): AuthUser {
  return {
    id: String(row.id),
    email: String(row.email),
    fullName: String(row.full_name || ''),
    phone: row.phone ? String(row.phone) : undefined,
    postcode: row.postcode ? String(row.postcode) : undefined,
    role: String(row.role) as UserRole,
    instructorId: row.instructor_id ? String(row.instructor_id) : null,
    mfaEnabled: false,
    mfaVerified: true,
  };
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

async function getLockoutSeconds(key: string): Promise<number> {
  const { data } = await adminDb.from('login_failures').select('locked_until').eq('ip', key).maybeSingle();
  if (!data) return 0;
  const rem = Number(data.locked_until) - Date.now();
  return rem > 0 ? Math.ceil(rem / 1000) : 0;
}

async function recordFailure(key: string): Promise<{ attemptsLeft: number; lockedSeconds: number }> {
  const { data } = await adminDb.from('login_failures').select('count').eq('ip', key).maybeSingle();
  const nextCount = (Number(data?.count) || 0) + 1;
  if (nextCount >= MAX_ATTEMPTS) {
    await adminDb.from('login_failures').upsert({ ip: key, count: 0, locked_until: Date.now() + LOCKOUT_MS, updated_at: new Date().toISOString() });
    return { attemptsLeft: 0, lockedSeconds: Math.ceil(LOCKOUT_MS / 1000) };
  }
  await adminDb.from('login_failures').upsert({ ip: key, count: nextCount, locked_until: 0, updated_at: new Date().toISOString() });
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

async function issueUserSession(userId: string): Promise<{ token: string; expiresAt: number }> {
  const rawBytes = new Uint8Array(32);
  crypto.getRandomValues(rawBytes);
  const token = toHex(rawBytes);
  const expiresAt = Date.now() + SESSION_TTL_MS;
  await adminDb.from('portal_user_sessions').delete().lt('expires_at', Date.now());
  await adminDb.from('portal_user_sessions').insert({ token_hash: await sha256Hex(token), user_id: userId, expires_at: expiresAt });
  return { token, expiresAt };
}

async function isValidStaffPinSession(req: Request): Promise<boolean> {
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

async function resolveAuth(req: Request): Promise<ResolvedAuth | null> {
  const token = extractBearer(req);
  if (!token) return null;
  const tokenHash = await sha256Hex(token);

  const { data: staffRow } = await adminDb.from('staff_sessions').select('expires_at').eq('token_hash', tokenHash).maybeSingle();
  if (staffRow) {
    if (Number(staffRow.expires_at) <= Date.now()) {
      await adminDb.from('staff_sessions').delete().eq('token_hash', tokenHash);
      return null;
    }
    return {
      kind: 'staff_pin',
      user: {
        id: 'owner-pin',
        email: 'owner@ignitedrivingacademy.com',
        fullName: 'Owner (Staff PIN)',
        role: 'owner',
        instructorId: null,
        mfaEnabled: false,
        mfaVerified: true,
      },
    };
  }

  const { data: userSess } = await adminDb.from('portal_user_sessions').select('user_id, expires_at').eq('token_hash', tokenHash).maybeSingle();
  if (!userSess) return null;
  if (Number(userSess.expires_at) <= Date.now()) {
    await adminDb.from('portal_user_sessions').delete().eq('token_hash', tokenHash);
    return null;
  }
  const { data: userRow } = await adminDb
    .from('portal_users')
    .select('id, email, full_name, phone, postcode, role, instructor_id, active')
    .eq('id', userSess.user_id)
    .maybeSingle();
  if (!userRow || userRow.active === false) return null;
  return { kind: 'user', user: mapUserRow(userRow as Record<string, unknown>) };
}

async function requireRoles(req: Request, allowed: UserRole[]): Promise<ResolvedAuth | null> {
  const auth = await resolveAuth(req);
  if (!auth) return null;
  if (!allowed.includes(auth.user.role)) return null;
  return auth;
}

async function countOwnerUsers(): Promise<number> {
  const { count } = await adminDb.from('portal_users').select('id', { count: 'exact', head: true }).eq('role', 'owner');
  return count ?? 0;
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
    ...(row.subtotal_pence != null ? { subtotalPence: Number(row.subtotal_pence) } : {}),
    ...(row.card_fee_pence != null ? { cardFeePence: Number(row.card_fee_pence) } : {}),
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
  const openShortNoticeDates = Array.from(
    new Set(
      overrides
        .filter((o) => o && o.mode === 'open' && o.date >= todayUk && o.date < standardBookingStartsDate)
        .map((o) => o.date)
    )
  ).sort();
  const hasShortNoticeRelease = openShortNoticeDates.length > 0;
  return {
    todayUk,
    standardBookingStartsDate,
    earliestStartTime: cfg.earliestStartTime || '09:00',
    latestFinishTime: cfg.latestFinishTime || '19:00',
    advanceNoticeDays: Number(cfg.advanceNoticeDays) || 7,
    autoReleaseShortNoticeEmptySlots: Boolean(cfg.autoReleaseShortNoticeEmptySlots),
    showPreferredTimeSlot: cfg.showPreferredTimeSlot === true,
    hasShortNoticeRelease,
    openShortNoticeDates,
    blockedDates: Array.isArray(cfg.blockedDates) ? cfg.blockedDates : [],
    slotOverrides: overrides,
    updatedAt: cfg.updatedAt || new Date().toISOString(),
  };
}

function sanitizePublicSettings(raw: unknown) {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Record<string, unknown>;
  // Never expose raw sort code or account number on public unauthenticated endpoints.
  return {
    ...s,
    bankName: '',
    bankSortCode: '',
    bankAccountNumber: '',
    ...(s.bankTransferEnabled === false ? { bankAccountName: '' } : {}),
  };
}

function instantConciergeReply(message: string): string {
  const q = message.toLowerCase();
  if (/price|cost|how much|rate|block|hour|single/.test(q)) {
    return 'Our Coventry Manual Driving Lesson prices are:\n• 1 Hour: £36 (£36/hr)\n• 2 Hours: £68 (£34/hr)\n• 5 Hours: £170 (£34/hr)\n• 10 Hours: £330 (£33/hr)\n• 20 Hours: £640 (£32/hr)\n\nIntensive Courses (Manual 1-to-1):\n• 10 Hours: £500\n• 20 Hours: £900\n• 30 Hours: £1,300\n• 40 Hours: £1,700\nPractical test fee is not included. Pick-up covers Coventry CV1–CV6 only.';
  }
  if (/cancel|refund|14.?day|deposit|split|intensive/.test(q)) {
    return 'All lessons, blocks, and intensive courses are paid in full upfront (no instalments or partial deposits). Practical test fee is not included for intensive courses. You have a 14-day cancellation right on unused hours, with any used lessons charged proportionately.';
  }
  if (/area|postcode|cover|cv|pickup|pick-up/.test(q)) {
    return 'We provide door-to-door pick-up across Coventry CV1–CV6 only. Standard bookings run 09:00–19:00 with a rolling 7-day advance booking window.';
  }
  return 'Hi! I’m Alisha at Ignite Driving Academy Coventry. Manual lessons start at £36 (1h), £68 (2h), £170 (5h), £330 (10h), £640 (20h); 1-to-1 intensive courses £500–£1,700 (test fee not included). Call or WhatsApp 0786 66 77 66 7!';
}

function escHtmlEmail(v: unknown): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatUkSortCodeEdge(raw: unknown): string {
  const d = String(raw ?? '').replace(/\D/g, '').slice(0, 6);
  if (d.length <= 2) return d;
  if (d.length <= 4) return `${d.slice(0, 2)}-${d.slice(2)}`;
  return `${d.slice(0, 2)}-${d.slice(2, 4)}-${d.slice(4, 6)}`;
}

async function pushDashboardNotification(payload: {
  category: 'lesson' | 'dispatch' | 'dvla' | 'booking';
  title: string;
  body: string;
  recipient: string;
}) {
  try {
    const raw = await getCollection('notifications');
    const list = Array.isArray(raw) ? (raw as Record<string, unknown>[]) : [];
    const rand = new Uint8Array(2);
    crypto.getRandomValues(rand);
    const alert = {
      id: `notif-${Date.now()}-${toHex(rand)}`,
      category: payload.category,
      title: payload.title,
      body: payload.body,
      recipient: payload.recipient,
      channels: ['web'],
      createdAt: new Date().toLocaleTimeString('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit' }),
      read: false,
    };
    await setCollection('notifications', [alert, ...list].slice(0, 50));
  } catch {
    // Non-fatal alert logging failure
  }
}

async function sendSupabaseBankDetailsEmail(
  bookingRow: Record<string, unknown>,
  force = false,
  opts?: { isProvisional?: boolean; paymentReference?: string }
) {
  const [sRaw, bankRaw] = await Promise.all([
    getCollection('settings'),
    getCollection('academy_bank_config'),
  ]);
  const s = (sRaw && typeof sRaw === 'object' ? sRaw : {}) as Record<string, unknown>;
  const bank = (bankRaw && typeof bankRaw === 'object' ? bankRaw : {}) as Record<string, unknown>;
  const toEmail = String(bookingRow.email ?? '').trim();
  const refId = String(bookingRow.id ?? '');
  const paymentRef = opts?.paymentReference?.trim() || refId;
  const amountGbp = (Math.max(0, Number(bookingRow.amount_pence ?? 0)) / 100).toFixed(2);
  const isProvisional = Boolean(opts?.isProvisional);
  const statusTag = isProvisional ? 'Booking Request Received' : 'Slot Approved';
  const subject = `Ignite Driving Academy — ${statusTag} & Bank Transfer Details (${refId} · £${amountGbp})`;
  if (!force && s.bankTransferEnabled === false) {
    return { sent: false, mode: 'disabled', subject, recipientEmail: toEmail, message: 'Bank transfer option is turned off in Admin.' };
  }
  if (!force && s.autoSendBankDetailsOnConfirm === false) {
    return { sent: false, mode: 'disabled', subject, recipientEmail: toEmail, message: 'Auto-email is turned off in Admin.' };
  }
  const sortCode = formatUkSortCodeEdge(bank.sortCode || s.bankSortCode);
  const acctNo = String(bank.accountNumber ?? s.bankAccountNumber ?? '').replace(/\D/g, '').slice(0, 8);
  if (sortCode.length < 8 || acctNo.length < 8) {
    return { sent: false, mode: 'missing_bank_details', subject, recipientEmail: toEmail, message: 'Save Sort Code and 8-digit Account Number in Finance → Bank Transfers first.' };
  }
  const resendKey = Deno.env.get('RESEND_API_KEY')?.trim();
  if (!resendKey) {
    return { sent: false, mode: 'missing_api_key', subject, recipientEmail: toEmail, message: 'Booking saved. Add RESEND_API_KEY secret in Supabase to enable automatic emailing, or send via WhatsApp.' };
  }
  const acctName = String(bank.accountHolderName || bank.businessAccountName || s.bankAccountName || '').trim() || 'Mohammed Farukh Khan trading as Ignite Driving Academy';
  const bankName = String(bank.bankName ?? s.bankName ?? '').trim();
  const refHint = String(bank.referenceInstructions || s.bankReferenceHint || '').trim() || 'Please use your unique payment reference (and full name if space permits) so we can match your transfer to your booking.';
  const bizEmail = String(s.businessEmail ?? '').trim() || 'ignitedrivingacademyy@gmail.com';
  const phone = String(s.phoneNumber ?? '').trim() || '0786 66 77 66 7';
  const fromAddr = Deno.env.get('RECEIPT_FROM_EMAIL')?.trim() || 'bookings@ignitedrivingacademy.com';
  const intro = isProvisional
    ? 'Thank you for your booking request. Your slot is currently <strong>provisional</strong> and is <strong>not confirmed or guaranteed</strong> until full upfront payment arrives and is verified in our business bank account (<strong>£0 transfer fee</strong>):'
    : 'Your lesson slot has been approved. Please transfer full payment upfront via <strong>Faster Payments / Bank Transfer</strong> using the private details below (<strong>£0 fee</strong>). Payment is verified manually before your booking is marked paid:';
  const html = `<!doctype html><html lang="en-GB"><body style="font-family:system-ui,sans-serif;background:#f0f9ff;padding:24px;color:#0f172a;"><div style="max-width:600px;margin:0 auto;background:#fff;border:1px solid #bae6fd;border-radius:14px;overflow:hidden;"><div style="background:#0a1b4d;color:#fff;padding:22px 24px;"><p style="margin:0;font-size:11px;letter-spacing:1.5px;text-transform:uppercase;color:#fde68a;">${escHtmlEmail(statusTag)} · Faster Payments / Bank Transfer</p><h1 style="margin:6px 0 0;font-size:20px;">Mohammed Farukh Khan trading as Ignite Driving Academy</h1><p style="margin:4px 0 0;font-size:12px;color:#cbd5e1;">Coventry (CV1–CV6) · ${escHtmlEmail(phone)} · ${escHtmlEmail(bizEmail)}</p></div><div style="padding:24px;font-size:14px;line-height:1.6;"><p>Hi <strong>${escHtmlEmail(bookingRow.name)}</strong>,</p><p>${intro}</p><div style="background:#f0f9ff;border:1px solid #bae6fd;border-radius:10px;padding:16px;margin:16px 0;">${bankName ? `<p style="margin:4px 0;"><strong>Bank:</strong> ${escHtmlEmail(bankName)}</p>` : ''}<p style="margin:4px 0;"><strong>Account Name:</strong> ${escHtmlEmail(acctName)}</p><p style="margin:4px 0;"><strong>Sort Code:</strong> <span style="font-family:monospace;">${escHtmlEmail(sortCode)}</span></p><p style="margin:4px 0;"><strong>Account Number:</strong> <span style="font-family:monospace;">${escHtmlEmail(acctNo)}</span></p><p style="margin:4px 0;"><strong>Amount:</strong> <span style="font-family:monospace;font-weight:700;">£${escHtmlEmail(amountGbp)}</span></p><p style="margin:4px 0;"><strong>Payment Reference:</strong> <span style="font-family:monospace;">${escHtmlEmail(paymentRef)}</span></p><p style="margin:4px 0;"><strong>Booking Reference:</strong> <span style="font-family:monospace;">${escHtmlEmail(refId)}</span></p><p style="margin:10px 0 0;font-size:12px;">${escHtmlEmail(refHint)}</p></div><p style="font-size:12px;color:#475569;">Please keep these details private. Uploading a receipt alone does not confirm payment — we verify funds in our business bank account. 24h cancellation notice: ${escHtmlEmail(phone)} · Questions: ${escHtmlEmail(bizEmail)}.</p></div></div></body></html>`;
  try {
    const mailRes = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: fromAddr, reply_to: bizEmail, to: [toEmail], subject, html }),
    });
    if (!mailRes.ok) {
      return { sent: false, mode: 'failed', subject, recipientEmail: toEmail, message: `Email service returned ${mailRes.status}. Send via WhatsApp as backup.` };
    }
    return { sent: true, mode: 'resend', subject, recipientEmail: toEmail, message: `Faster Payments / Bank Transfer details emailed to ${toEmail}.` };
  } catch {
    return { sent: false, mode: 'failed', subject, recipientEmail: toEmail, message: 'Could not reach email service. Send via WhatsApp as backup.' };
  }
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

    // Public bootstrap (hides bank details when bankTransferEnabled is off)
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
        settings: sanitizePublicSettings(settings),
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
        promoCode: typeof s.promoCode === 'string' && s.promoCode ? s.promoCode : 'STUDENT10',
        scope: 'block_bookings_only',
      });
    }

    // --- Email & Password Auth (for staff. & book. portals) ---
    if (method === 'GET' && path === '/api/auth/me') {
      const [auth, ownerCount] = await Promise.all([resolveAuth(req), countOwnerUsers()]);
      return json(req, {
        authenticated: Boolean(auth),
        user: auth?.user || null,
        ownerBootstrapRequired: ownerCount === 0,
      });
    }

    if (method === 'POST' && path === '/api/auth/register') {
      const body = await req.json().catch(() => ({}));
      const email = cleanStr(body?.email, 180).toLowerCase();
      const password = typeof body?.password === 'string' ? body.password : '';
      const fullName = cleanStr(body?.fullName, 80);
      const phone = cleanStr(body?.phone, 24);
      const postcode = cleanStr(body?.postcode, 12).toUpperCase();
      const gdprMarketing = Boolean(body?.gdprMarketing);

      if (!EMAIL_REGEX.test(email)) return json(req, { error: 'Enter a valid email address.' }, 400);
      if (password.length < 8 || password.length > 128) {
        return json(req, { error: 'Password must be at least 8 characters.' }, 400);
      }
      if (fullName.length < 2) return json(req, { error: 'Enter your full name.' }, 400);
      if (postcode && !CV_POSTCODE_REGEX.test(postcode)) {
        return json(req, { error: 'Pick-up postcode must be in Coventry (CV1–CV6).' }, 400);
      }

      const { data: existing } = await adminDb.from('portal_users').select('id').eq('email', email).maybeSingle();
      if (existing) return json(req, { error: 'An account with this email address already exists.' }, 409);

      const hashed = await hashSecret(password);
      // Public self-registration strictly creates customer accounts only
      const { data: created, error } = await adminDb
        .from('portal_users')
        .insert({
          email,
          full_name: fullName,
          phone,
          postcode,
          role: 'customer',
          instructor_id: null,
          password_salt: hashed.salt,
          password_hash: hashed.hashHex,
          password_iterations: hashed.iterations,
          gdpr_marketing: gdprMarketing,
          active: true,
        })
        .select('id, email, full_name, phone, postcode, role, instructor_id')
        .single();

      if (error || !created) return json(req, { error: 'Could not create learner account. Ensure portal_users SQL migration has been run.' }, 500);

      const session = await issueUserSession(String(created.id));
      await appendAudit('auth.register', 'customer', email);
      return json(req, { token: session.token, user: mapUserRow(created as Record<string, unknown>), mfaChallengeRequired: false }, 201);
    }

    if (method === 'POST' && path === '/api/auth/bootstrap-owner') {
      if (!(await isValidStaffPinSession(req))) {
        return json(req, { error: 'Unlock with your Staff PIN first to create your Owner login.' }, 401);
      }
      if ((await countOwnerUsers()) > 0) {
        return json(req, { error: 'Owner account already configured.' }, 409);
      }
      const body = await req.json().catch(() => ({}));
      const email = cleanStr(body?.email, 180).toLowerCase();
      const fullName = cleanStr(body?.fullName, 80);
      const password = typeof body?.password === 'string' ? body.password : '';
      if (!EMAIL_REGEX.test(email)) return json(req, { error: 'Enter a valid email address.' }, 400);
      if (fullName.length < 2) return json(req, { error: 'Enter your full name.' }, 400);
      if (password.length < 8 || password.length > 128) return json(req, { error: 'Password must be at least 8 characters.' }, 400);

      const { data: existing } = await adminDb.from('portal_users').select('id').eq('email', email).maybeSingle();
      if (existing) return json(req, { error: 'That email is already registered.' }, 409);

      const hashed = await hashSecret(password);
      const { data: created, error } = await adminDb
        .from('portal_users')
        .insert({
          email,
          full_name: fullName,
          role: 'owner',
          password_salt: hashed.salt,
          password_hash: hashed.hashHex,
          password_iterations: hashed.iterations,
          active: true,
        })
        .select('id, email, full_name, phone, postcode, role, instructor_id')
        .single();

      if (error || !created) return json(req, { error: 'Could not create owner account.' }, 500);
      const session = await issueUserSession(String(created.id));
      await appendAudit('auth.owner_bootstrapped', 'owner', email);
      return json(req, { token: session.token, user: mapUserRow(created as Record<string, unknown>) }, 201);
    }

    if (method === 'POST' && path === '/api/auth/login') {
      const ip = getClientIp(req);
      const ipLock = await getLockoutSeconds(ip);
      if (ipLock > 0) {
        return json(req, { error: 'Too many failed sign-in attempts. Please wait 15 minutes and try again.' }, 429);
      }
      const body = await req.json().catch(() => ({}));
      const email = cleanStr(body?.email, 180).toLowerCase();
      const password = typeof body?.password === 'string' ? body.password : '';
      if (!EMAIL_REGEX.test(email) || !password) {
        return json(req, { error: 'Enter a valid email address and password.' }, 400);
      }

      const emailKey = `email:${email.slice(0, 96)}`;
      const emailLock = await getLockoutSeconds(emailKey);
      if (emailLock > 0) {
        return json(req, { error: 'Too many failed sign-in attempts for this account. Please wait 15 minutes and try again.' }, 429);
      }

      const { data: stored } = await adminDb
        .from('portal_users')
        .select('id, email, full_name, phone, postcode, role, instructor_id, password_salt, password_hash, password_iterations, active')
        .eq('email', email)
        .maybeSingle();

      const validPassword =
        stored && stored.active !== false
          ? timingSafeEqualStr(
              await pbkdf2Hex(password, String(stored.password_salt), Number(stored.password_iterations) || PBKDF2_ITERATIONS),
              String(stored.password_hash)
            )
          : false;

      if (!stored || !validPassword) {
        await Promise.all([recordFailure(ip), recordFailure(emailKey)]);
        return json(req, { error: 'Invalid email address or password.' }, 401);
      }

      await Promise.all([
        adminDb.from('login_failures').delete().eq('ip', ip),
        adminDb.from('login_failures').delete().eq('ip', emailKey),
      ]);
      const session = await issueUserSession(String(stored.id));
      await appendAudit('auth.login', String(stored.role), email);
      return json(req, {
        token: session.token,
        mfaChallengeRequired: false,
        user: mapUserRow(stored as Record<string, unknown>),
      });
    }

    if (method === 'POST' && path === '/api/auth/logout') {
      const token = extractBearer(req);
      if (token) {
        await adminDb.from('portal_user_sessions').delete().eq('token_hash', await sha256Hex(token));
      }
      return json(req, { loggedOut: true });
    }

    // --- Admin RBAC Users ---
    if (method === 'GET' && path === '/api/admin/users') {
      const auth = await requireRoles(req, ['owner', 'admin']);
      if (!auth) return json(req, { error: 'Owner or admin access required.' }, 403);
      const { data } = await adminDb
        .from('portal_users')
        .select('id, email, full_name, phone, postcode, role, instructor_id, created_at')
        .order('created_at', { ascending: false })
        .limit(300);
      return json(req, { users: (data ?? []).map((r) => mapUserRow(r as Record<string, unknown>)) });
    }

    if (method === 'POST' && path === '/api/admin/users') {
      const auth = await requireRoles(req, ['owner', 'admin']);
      if (!auth) return json(req, { error: 'Owner or admin access required.' }, 403);
      const body = await req.json().catch(() => ({}));
      const email = cleanStr(body?.email, 180).toLowerCase();
      const fullName = cleanStr(body?.fullName, 80);
      const password = typeof body?.password === 'string' ? body.password : '';
      const role = String(body?.role || 'instructor') as UserRole;
      const instructorId = role === 'instructor' && typeof body?.instructorId === 'string' ? cleanStr(body.instructorId, 64) : null;

      if (!EMAIL_REGEX.test(email)) return json(req, { error: 'Enter a valid email address.' }, 400);
      if (fullName.length < 2) return json(req, { error: 'Enter the user full name.' }, 400);
      if (password.length < 8 || password.length > 128) return json(req, { error: 'Password must be at least 8 characters.' }, 400);
      if (!['owner', 'admin', 'instructor', 'customer'].includes(role)) return json(req, { error: 'Invalid role.' }, 400);
      if (role === 'owner' && auth.user.role !== 'owner') return json(req, { error: 'Only an Owner can create another Owner account.' }, 403);

      const { data: existing } = await adminDb.from('portal_users').select('id').eq('email', email).maybeSingle();
      if (existing) return json(req, { error: 'A user with this email already exists.' }, 409);

      const hashed = await hashSecret(password);
      const { data: created, error } = await adminDb
        .from('portal_users')
        .insert({
          email,
          full_name: fullName,
          role,
          instructor_id: instructorId,
          password_salt: hashed.salt,
          password_hash: hashed.hashHex,
          password_iterations: hashed.iterations,
          active: true,
        })
        .select('id, email, full_name, phone, postcode, role, instructor_id')
        .single();

      if (error || !created) return json(req, { error: 'Could not create user account.' }, 500);
      await appendAudit('admin.user_created', auth.user.role, `${email} (${role})`);
      return json(req, { user: mapUserRow(created as Record<string, unknown>) }, 201);
    }

    const userRoleMatch = path.match(/^\/api\/admin\/users\/([^/]+)\/role$/);
    if (method === 'PATCH' && userRoleMatch) {
      const auth = await requireRoles(req, ['owner']);
      if (!auth) return json(req, { error: 'Owner access required.' }, 403);
      const userId = decodeURIComponent(userRoleMatch[1]);
      const body = await req.json().catch(() => ({}));
      const role = String(body?.role || '') as UserRole;
      if (!['owner', 'admin', 'instructor', 'customer'].includes(role)) return json(req, { error: 'Invalid role.' }, 400);
      const instructorId = typeof body?.instructorId === 'string' ? cleanStr(body.instructorId, 64) : null;
      await adminDb.from('portal_users').update({ role, instructor_id: instructorId, updated_at: new Date().toISOString() }).eq('id', userId);
      await appendAudit('admin.role_updated', auth.user.role, `${userId} -> ${role}`);
      return json(req, { ok: true });
    }

    // --- Role-Scoped Staff Workspace (for staff.ignitedrivingacademy.com) ---
    if (method === 'GET' && path === '/api/staff/workspace') {
      const auth = await requireRoles(req, ['owner', 'admin', 'instructor']);
      if (!auth) return json(req, { error: 'Staff sign-in required.' }, 401);
      const [{ data: rows }, { data: bookings }, promoLive] = await Promise.all([
        adminDb.from('workspace_collections').select('collection, json_value'),
        adminDb.from('portal_bookings').select('*').order('created_at', { ascending: false }).limit(500),
        getFlagBool('promo_live', false),
      ]);
      const map: Record<string, unknown> = {};
      for (const r of rows ?? []) map[r.collection as string] = r.json_value;
      const instructors = Array.isArray(map.instructors) ? (map.instructors as Array<Record<string, unknown>>) : [];
      const students = Array.isArray(map.students) ? (map.students as Array<Record<string, unknown>>) : [];
      const lessons = Array.isArray(map.lessons) ? (map.lessons as Array<Record<string, unknown>>) : [];
      const finances = Array.isArray(map.finances) ? (map.finances as Array<Record<string, unknown>>) : [];

      if (auth.user.role === 'instructor' && auth.user.instructorId) {
        const instId = auth.user.instructorId;
        return json(req, {
          roleScope: 'instructor',
          instructors: instructors.filter((i) => String(i.id) === instId),
          students: students.filter((s) => String(s.instructorId) === instId),
          lessons: lessons.filter((l) => String(l.instructorId) === instId),
          finances: finances.filter((f) => String(f.instructorId) === instId),
          bookings: [],
          checklist: [],
        });
      }

      return json(req, {
        ...map,
        roleScope: auth.user.role,
        instructors,
        students,
        lessons,
        finances,
        bookings: (bookings ?? []).map((b) => mapBookingRow(b as Record<string, unknown>)),
        promoLive,
      });
    }

    // --- Scoped Customer Portal (for book.ignitedrivingacademy.com) ---
    if (method === 'GET' && path === '/api/customer/portal') {
      const auth = await resolveAuth(req);
      if (!auth) return json(req, { error: 'Please sign in to view your learner account.' }, 401);
      const email = auth.user.email.toLowerCase();
      const [{ data: bookingRows }, studentsRaw, lessonsRaw, financesRaw, instructorsRaw] = await Promise.all([
        adminDb.from('portal_bookings').select('*').eq('email', email).order('created_at', { ascending: false }).limit(200),
        getCollection('students'),
        getCollection('lessons'),
        getCollection('finances'),
        getCollection('instructors'),
      ]);
      const bookings = (bookingRows ?? []).map((b) => mapBookingRow(b as Record<string, unknown>));
      const allStudents = Array.isArray(studentsRaw) ? (studentsRaw as Array<Record<string, unknown>>) : [];
      const myStudents = allStudents.filter((s) => String(s.email || '').toLowerCase() === email);
      const myStudentIds = new Set(myStudents.map((s) => String(s.id)));
      const bookingIds = new Set(bookings.map((b) => String(b.id)));
      const lessons = (Array.isArray(lessonsRaw) ? (lessonsRaw as Array<Record<string, unknown>>) : []).filter((l) =>
        myStudentIds.has(String(l.studentId))
      );
      const financialReceipts = (Array.isArray(financesRaw) ? (financesRaw as Array<Record<string, unknown>>) : []).filter(
        (f) => f.type === 'Income' && ((f.studentId && myStudentIds.has(String(f.studentId))) || bookingIds.has(String(f.reference)))
      );
      const instructors = (Array.isArray(instructorsRaw) ? (instructorsRaw as Array<Record<string, unknown>>) : []).map((i) => ({
        id: i.id, name: i.name, vehicle: i.vehicle, transmission: i.transmission, grade: i.grade,
      }));
      const hoursBookedFromProfiles = myStudents.reduce((sum, s) => sum + (Number(s.hoursBooked) || 0), 0);
      const hoursBookedFromBookings = bookings.filter((b) => b.status !== 'cancelled').reduce((sum, b) => sum + (Number(b.hours) || 0), 0);
      const hoursBooked = hoursBookedFromProfiles > 0 ? Math.max(hoursBookedFromProfiles, hoursBookedFromBookings) : hoursBookedFromBookings;
      const hoursCompleted = myStudents.reduce((sum, s) => sum + (Number(s.hoursCompleted) || 0), 0);
      const hoursRemaining = Number(Math.max(0, hoursBooked - hoursCompleted).toFixed(1));
      const completedLessons = lessons.filter((l) => l.status === 'Completed');
      const lessonsTakenCount = completedLessons.length > 0 ? completedLessons.length : hoursCompleted > 0 ? Math.max(1, Math.round(hoursCompleted / 2)) : 0;
      const paidBookingsTotal = bookings.filter((b) => ['paid', 'confirmed', 'completed'].includes(String(b.status))).reduce((s, b) => s + b.amountPence / 100, 0);
      const paidProfilesTotal = myStudents.reduce((sum, s) => sum + (Number(s.amountPaid) || 0), 0);

      return json(req, {
        user: auth.user,
        bookings,
        learnerProfiles: myStudents,
        lessons,
        financialReceipts,
        instructors,
        refundRequests: [],
        receiptDispatches: [],
        summary: {
          hoursBooked,
          hoursCompleted,
          hoursRemaining,
          lessonsTakenCount,
          totalPaidGbp: Number(Math.max(paidBookingsTotal, paidProfilesTotal).toFixed(2)),
          cancelledCount: bookings.filter((b) => b.status === 'cancelled').length,
          refundedCount: 0,
          creditApprovedCount: 0,
          pendingRefundCount: 0,
        },
      });
    }

    // --- Public Server-Priced Checkout (saves provisional booking into Supabase) ---
    if (method === 'POST' && path === '/api/checkout') {
      const body = await req.json().catch(() => ({}));
      if (!body || typeof body !== 'object') return json(req, { error: 'Invalid booking request.' }, 400);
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
        if (forbidden in body) return json(req, { error: `Field "${forbidden}" is not accepted by this endpoint.` }, 400);
      }
      if (typeof body.website === 'string' && body.website.trim().length > 0) {
        return json(req, { error: 'Unable to process booking request.' }, 400);
      }

      const packageId = cleanStr(body.packageId, 40);
      const pkg = PACKAGE_PRICES[packageId];
      if (!pkg) return json(req, { error: 'Invalid lesson package selected.' }, 400);

      const name = cleanStr(body.name, 80);
      const email = cleanStr(body.email, 180).toLowerCase();
      const phone = cleanStr(body.phone, 24) || 'TBC';
      const postcode = cleanStr(body.postcode, 12).toUpperCase();
      const pickupAddress = cleanStr(body.pickupAddress, 160);
      const transmission = cleanStr(body.transmission, 24) || 'Manual';
      const lessonDate = cleanStr(body.lessonDate, 24) || 'TBC';
      const lessonTime = cleanStr(body.lessonTime, 8);
      const instructorId = cleanStr(body.instructorId, 64) || 'inst-1';

      if (name.length < 2) return json(req, { error: 'Enter the learner full name.' }, 400);
      if (!EMAIL_REGEX.test(email)) return json(req, { error: 'Enter a valid email address.' }, 400);
      if (!CV_POSTCODE_REGEX.test(postcode)) return json(req, { error: 'Pick-up is available in Coventry postcodes only (CV1–CV6).' }, 400);
      if ((packageId === 'test_hire_2' || packageId === 'test_hire_2_5') && !body.igniteLearnerConfirmed) {
        return json(req, { error: 'Test day car hire is exclusively for current Ignite Driving Academy learners.' }, 400);
      }

      const cfgResp = buildSchedulingResponse(await getCollection('scheduling_config'));
      const hasConcreteDate = /^\d{4}-\d{2}-\d{2}$/.test(lessonDate);
      const hasConcreteDateTime = hasConcreteDate && /^\d{2}:\d{2}$/.test(lessonTime);
      const firstSessionHours = pkg.hours <= 2.5 ? pkg.hours : 2;
      if (hasConcreteDate) {
        if (lessonDate < cfgResp.todayUk) {
          return json(req, { error: 'That date is in the past. Please choose a future date.' }, 400);
        }
        if (cfgResp.blockedDates.includes(lessonDate)) {
          return json(req, { error: 'This date is blocked for online bookings. Please choose another date.' }, 409);
        }
        const openRelease = cfgResp.slotOverrides.some((o) => {
          if (o.mode !== 'open' || o.date !== lessonDate) return false;
          if (o.instructorId && o.instructorId !== instructorId) return false;
          if (hasConcreteDateTime && o.time && o.time !== lessonTime) return false;
          return true;
        });
        if (lessonDate < cfgResp.standardBookingStartsDate && !cfgResp.autoReleaseShortNoticeEmptySlots && !openRelease) {
          return json(
            req,
            {
              error: `Online bookings start from ${cfgResp.standardBookingStartsDate} (${cfgResp.advanceNoticeDays} full days ahead), unless the instructor has opened a slot on ${lessonDate}.`,
              standardBookingStartsDate: cfgResp.standardBookingStartsDate,
            },
            409
          );
        }
      }
      if (hasConcreteDateTime) {
        const sMin = parseMinutes(lessonTime);
        const eMin = sMin + Math.round(firstSessionHours * 60);
        if (sMin < parseMinutes(cfgResp.earliestStartTime) || eMin > parseMinutes(cfgResp.latestFinishTime)) {
          return json(req, { error: `Lessons run strictly ${cfgResp.earliestStartTime}–${cfgResp.latestFinishTime}.` }, 400);
        }
      }

      const [settingsRaw, promoLive] = await Promise.all([getCollection('settings'), getFlagBool('promo_live', false)]);
      const settings = (settingsRaw && typeof settingsRaw === 'object' ? settingsRaw : {}) as Record<string, unknown>;
      const submittedPromo = cleanStr(body.promoCode, 32).toUpperCase();
      const activePromoCode = (typeof settings.promoCode === 'string' && settings.promoCode ? settings.promoCode : 'STUDENT10').toUpperCase();
      const discountPct = typeof settings.discountPct === 'number' ? Math.max(0, Math.min(40, settings.discountPct)) : 10;
      const isAcUk = email.endsWith('.ac.uk');
      const studentRef = cleanStr(body.studentVerificationRef, 120);
      const studentVerified = Boolean(body.isStudent && (isAcUk || studentRef.length >= 3));
      const promoApplied = Boolean(promoLive && settings.studentDiscountEnabled && pkg.promoEligible && studentVerified && submittedPromo === activePromoCode);

      const pricingOverrides =
        settings.pricingOverrides && typeof settings.pricingOverrides === 'object'
          ? (settings.pricingOverrides as Record<string, unknown>)
          : undefined;
      const rawOverride = pricingOverrides?.[packageId];
      const basePricePence =
        typeof rawOverride === 'number' && Number.isFinite(rawOverride) && rawOverride >= 10 && rawOverride <= 5000
          ? Math.round(rawOverride * 100)
          : pkg.basePricePence;
      const discountPence = promoApplied ? Math.round((basePricePence * discountPct) / 100) : 0;
      const subtotalPence = basePricePence - discountPence;
      const paymentMethod = body.paymentMethod === 'stripe_checkout' ? 'stripe_checkout' : 'bank_or_direct';
      // UK-compliant all-inclusive pricing: £0 extra surcharge on personal consumer cards
      const cardFeePence = 0;
      const amountPence = subtotalPence;
      const estimatedStripeFeePence =
        paymentMethod === 'stripe_checkout' && subtotalPence > 0
          ? Math.round(subtotalPence * 0.015) + 20
          : 0;
      const estimatedNetPayoutPence = Math.max(0, subtotalPence - estimatedStripeFeePence);
      const subtotalGbp = Number((subtotalPence / 100).toFixed(2));
      const estimatedStripeFeeGbp = Number((estimatedStripeFeePence / 100).toFixed(2));
      const estimatedNetPayoutGbp = Number((estimatedNetPayoutPence / 100).toFixed(2));
      const totalGbp = subtotalGbp;
      const idBytes = new Uint8Array(4);
      crypto.getRandomValues(idBytes);
      const bookingId = `BK-${toHex(idBytes).toUpperCase()}`;
      const travelEst = estimateTravelMinutes('CV1 2GT', postcode);
      const travelBuf = Math.max(MIN_APPOINTMENT_GAP_MINUTES, travelEst + SAFETY_ALLOWANCE_MINUTES);
      const createdAt = new Date().toISOString();
      const adminCopyEmail =
        typeof settings.businessEmail === 'string' && settings.businessEmail.trim()
          ? settings.businessEmail.trim()
          : 'ignitedrivingacademyy@gmail.com';
      const academyPhone =
        typeof settings.phoneNumber === 'string' && settings.phoneNumber
          ? settings.phoneNumber
          : '0786 66 77 66 7';
      const methodLabel =
        paymentMethod === 'stripe_checkout'
          ? 'Stripe (Standard UK Cards / Payment Links — £0 surcharge to learner)'
          : 'Faster Payments / Bank Transfer — £0 fee';
      const adminCopySummary = [
        'MOHAMMED FARUKH KHAN TRADING AS IGNITE DRIVING ACADEMY — ADMIN BOOKING & PAYOUT COPY',
        `Reference: ${bookingId}`,
        'Status: PENDING',
        `Created: ${createdAt}`,
        '',
        'LEARNER DETAILS',
        `Name: ${name}`,
        `Email: ${email}`,
        `Phone: ${phone}`,
        `Pick-up: ${pickupAddress ? `${pickupAddress}, ` : ''}${postcode}`,
        `Course: ${pkg.label} (${pkg.hours}h · ${transmission})`,
        `Requested slot: ${lessonDate}${lessonTime ? ` at ${lessonTime}` : ''}`,
        '',
        'PAYMENT DETAILS (ALL-INCLUSIVE · £0 CARD SURCHARGE)',
        `Payment method: ${methodLabel}`,
        `Lesson / course fee: £${(basePricePence / 100).toFixed(2)}`,
        ...(discountPence > 0 ? [`Student discount: -£${(discountPence / 100).toFixed(2)}`] : []),
        'Card surcharge charged to learner: £0.00',
        `TOTAL TO BE PAID: £${totalGbp.toFixed(2)}`,
        '',
        'INTERNAL PAYOUT SUMMARY (ADMIN ONLY)',
        paymentMethod === 'stripe_checkout'
          ? `Estimated Stripe fee absorbed (1.5% + 20p): -£${estimatedStripeFeeGbp.toFixed(2)}`
          : 'Bank transfer processing fee: £0.00',
        `ESTIMATED NET PAYOUT TO IGNITE: £${estimatedNetPayoutGbp.toFixed(2)}`,
        '',
        `Academy phone: ${academyPhone}`,
      ].join('\n');

      const { error: insertBookingErr } = await adminDb.from('portal_bookings').insert({
        id: bookingId,
        name,
        phone,
        email,
        postcode,
        pickup_address: pickupAddress,
        transmission,
        package_id: packageId,
        package_label: pkg.label,
        hours: pkg.hours,
        lesson_date: lessonDate,
        lesson_time: lessonTime,
        instructor_id: instructorId,
        travel_estimated_minutes: hasConcreteDateTime ? travelEst : null,
        travel_buffer_minutes: hasConcreteDateTime ? travelBuf : null,
        travel_source: hasConcreteDateTime ? 'coventry_matrix' : null,
        student: Boolean(body.isStudent || promoApplied),
        student_verified: Boolean(promoApplied && isAcUk),
        amount_pence: amountPence,
        discount_pence: discountPence,
        subtotal_pence: subtotalPence,
        card_fee_pence: cardFeePence,
        status: 'pending',
        payment_method: paymentMethod,
        stripe_session: `direct_${toHex(crypto.getRandomValues(new Uint8Array(6)))}`,
        created_at: createdAt,
      });
      if (insertBookingErr) {
        console.error('[ignite-api] portal_bookings insert failed:', insertBookingErr.message);
        return json(req, { error: 'Could not save booking. Please try again.' }, 500);
      }

      // Mirror provisional booking into workspace students/lessons/finances
      const [studentsRaw, lessonsRaw, financesRaw] = await Promise.all([
        getCollection('students'),
        getCollection('lessons'),
        getCollection('finances'),
      ]);
      const stuId = `stu-${bookingId}`;
      const students = Array.isArray(studentsRaw) ? studentsRaw : [];
      const finances = Array.isArray(financesRaw) ? financesRaw : [];
      const tasks: Promise<unknown>[] = [
        setCollection('students', [
          {
            id: stuId,
            name,
            email,
            phone,
            postcode,
            transmission,
            instructorId,
            nextSlot: hasConcreteDateTime ? `${lessonDate} ${lessonTime}` : lessonDate !== 'TBC' ? `${lessonDate} TBC` : 'Awaiting slot confirmation',
            hoursCompleted: 0,
            hoursBooked: pkg.hours,
            hourlyRate: pkg.hours > 0 ? Number((totalGbp / pkg.hours).toFixed(2)) : 34,
            amountPaid: 0,
            attendanceRate: 100,
            syllabusProgress: 0,
            readinessScore: 15,
            status: 'Active',
          },
          ...students,
        ]),
        setCollection('finances', [
          {
            id: `fin-${bookingId}`,
            date: createdAt.slice(0, 10),
            time: createdAt.slice(11, 16),
            instructorId,
            studentId: stuId,
            studentName: name,
            hours: pkg.hours,
            description: `${pkg.label} — ${name} (${
              paymentMethod === 'stripe_checkout'
                ? `Stripe Card / Payment Link · £0 surcharge · Est. fee -£${estimatedStripeFeeGbp.toFixed(2)} · Net £${estimatedNetPayoutGbp.toFixed(2)}`
                : 'Provisional online booking · Bank transfer (0% fee · preferred)'
            })`,
            category: 'Lesson Income',
            type: 'Income',
            amount: totalGbp,
            status: 'Outstanding',
            reference: bookingId,
          },
          ...finances,
        ]),
        appendAudit(
          'booking.created',
          'public',
          `${bookingId} · ${pkg.label} · £${totalGbp.toFixed(2)} (£0 surcharge)${
            estimatedStripeFeePence > 0
              ? ` · internal est. fee -£${estimatedStripeFeeGbp.toFixed(2)} net £${estimatedNetPayoutGbp.toFixed(2)}`
              : ' · bank'
          }`
        ),
        appendAudit(
          'admin.booking_copy',
          'system',
          `${bookingId} · Admin copy logged for ${adminCopyEmail} · Gross £${totalGbp.toFixed(2)} · Est. net £${estimatedNetPayoutGbp.toFixed(2)}`
        ),
      ];
      // Record immutable legal consent snapshot (including optional explicit 14-day early-start request)
      const activePolicyId = cleanStr(body.policyVersionId || 'pol-v1-0', 64) || 'pol-v1-0';
      const existingConsents = ((await getCollection('academy_legal_consents')) as Record<string, unknown>[]) || [];
      const newConsents: Record<string, unknown>[] = [
        {
          id: `LC-${bookingId}-TERMS`,
          learnerEmail: email,
          bookingId,
          policyVersionId: activePolicyId,
          consentType: 'terms_acceptance',
          granted: true,
          statementText: `Learner accepted Terms & Conditions and Privacy Policy (${activePolicyId}) at checkout.`,
          createdAt,
        },
      ];
      if (body.earlyStartConsent === true) {
        newConsents.push(
          {
            id: `LC-${bookingId}-EARLY`,
            learnerEmail: email,
            bookingId,
            policyVersionId: activePolicyId,
            consentType: 'early_start_14day_request',
            granted: true,
            statementText:
              'Learner expressly requested driving lessons to begin inside the statutory 14-day cooling-off period.',
            createdAt,
          },
          {
            id: `LC-${bookingId}-ACK`,
            learnerEmail: email,
            bookingId,
            policyVersionId: activePolicyId,
            consentType: 'early_start_acknowledgement',
            granted: true,
            statementText:
              'Learner acknowledged proportional payment for lessons delivered before any statutory cancellation.',
            createdAt,
          }
        );
      }
      tasks.push(setCollection('academy_legal_consents', [...newConsents, ...existingConsents].slice(0, 1000)));
      if (hasConcreteDateTime) {
        const lessons = Array.isArray(lessonsRaw) ? lessonsRaw : [];
        tasks.push(
          setCollection('lessons', [
            {
              id: `les-${bookingId}`,
              date: lessonDate,
              time: lessonTime,
              durationHours: firstSessionHours,
              studentId: stuId,
              instructorId,
              pickupAddress,
              postcode,
              entryType: 'lesson',
              transmission,
              focusTopic: `${pkg.label} (Provisional online booking)`,
              mockTestDaysAway: null,
              status: 'Scheduled',
              dispatchSent: false,
              travelEstimatedMinutes: travelEst,
              travelBufferBeforeMinutes: travelBuf,
              travelSource: 'coventry_matrix',
            },
            ...lessons,
          ])
        );
      }
      await Promise.all(tasks);
      await pushDashboardNotification({
        category: 'booking',
        title: `New Booking — ${name} (${bookingId})`,
        body: `${pkg.label} (${transmission}, ${pkg.hours}h) · £${totalGbp.toFixed(2)} · ${postcode}${lessonDate !== 'TBC' ? ` · ${lessonDate}` : ''}${lessonTime ? ` at ${lessonTime}` : ''} · ${paymentMethod === 'stripe_checkout' ? 'Card requested' : 'Faster Payments / Bank Transfer'}.`,
        recipient: `${name} (${postcode})`,
      });
      let bankDetailsEmail = null;
      if (paymentMethod === 'bank_or_direct' && settings.autoSendBankDetailsOnConfirm !== false) {
        bankDetailsEmail = await sendSupabaseBankDetailsEmail(
          {
            id: bookingId,
            name,
            email,
            amount_pence: amountPence,
          },
          false,
          { isProvisional: true }
        );
        await appendAudit(
          bankDetailsEmail.sent ? 'booking.bank_details_email_sent' : 'booking.bank_details_email_skipped',
          'system',
          `${bookingId} (${bankDetailsEmail.mode})`
        );
      }

      return json(req, {
        bookingId,
        packageLabel: pkg.label,
        hours: pkg.hours,
        basePrice: basePricePence / 100,
        discountAmount: Number((discountPence / 100).toFixed(2)),
        subtotalAmount: subtotalGbp,
        subtotalPence,
        cardFeeAmount: 0,
        cardFeePence: 0,
        estimatedProcessorFeeAmount: estimatedStripeFeeGbp,
        estimatedProcessorFeePence: estimatedStripeFeePence,
        estimatedNetPayoutAmount: estimatedNetPayoutGbp,
        estimatedNetPayoutPence: estimatedNetPayoutPence,
        stripeFeeRateLabel: '1.5% + 20p',
        totalAmount: totalGbp,
        amountPence,
        promoApplied,
        status: 'pending',
        paymentMethod,
        pickupAddress: pickupAddress || undefined,
        lessonDate,
        lessonTime: lessonTime || undefined,
        instructorId,
        travelEstimatedMinutes: hasConcreteDateTime ? travelEst : undefined,
        travelBufferMinutes: hasConcreteDateTime ? travelBuf : undefined,
        safetyAllowanceMinutes: SAFETY_ALLOWANCE_MINUTES,
        travelSource: hasConcreteDateTime ? 'coventry_matrix' : undefined,
        stripeHostedReady: false,
        checkoutUrl: null,
        adminCopyEmail,
        adminCopySummary,
        bankDetailsEmail,
        creditCardNotice:
          'All prices are all-inclusive — £0 extra fee. Faster Payments / Bank Transfer is available manually (no instalments or partial deposits).',
        createdAt,
      });
    }

    // --- Staff PIN Auth ---
    if (method === 'GET' && path === '/api/staff/status') {
      const ip = getClientIp(req);
      const [claimed, lockedSeconds, authenticated] = await Promise.all([
        getClaimedPin(), getLockoutSeconds(ip), isValidStaffPinSession(req),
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
      const hashed = await hashSecret(pin);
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
      const authCtx = await requireRoles(req, ['owner', 'admin']);
      if (!authCtx) return json(req, { error: 'Unlock the staff portal first.' }, 401);
      if (ENV_STAFF_PIN) return json(req, { error: 'PIN is managed by STAFF_UNLOCK_PIN in Supabase Secrets.' }, 400);
      const body = await req.json().catch(() => ({}));
      const currentPin = typeof body?.currentPin === 'string' ? body.currentPin.trim() : '';
      const newPin = typeof body?.newPin === 'string' ? body.newPin.trim() : '';
      if (!(await verifyActivePin(currentPin))) return json(req, { error: 'Current PIN is incorrect.' }, 401);
      if (!PIN_REGEX.test(newPin)) return json(req, { error: 'New PIN must be 4 to 8 digits.' }, 400);
      const hashed = await hashSecret(newPin);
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

    // --- Scheduling Config ---
    if (method === 'GET' && path === '/api/scheduling/config') {
      return json(req, buildSchedulingResponse(await getCollection('scheduling_config')));
    }

    if (method === 'PUT' && path === '/api/scheduling/config') {
      if (!(await requireRoles(req, ['owner', 'admin']))) return json(req, { error: 'Unlock the staff portal first.' }, 401);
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
        showPreferredTimeSlot:
          typeof body?.showPreferredTimeSlot === 'boolean'
            ? body.showPreferredTimeSlot
            : current.showPreferredTimeSlot,
        updatedAt: new Date().toISOString(),
      };
      await setCollection('scheduling_config', next);
      await appendAudit('scheduling.config_updated', 'owner', `${next.earliestStartTime}-${next.latestFinishTime} · showTimeSlot=${next.showPreferredTimeSlot}`);
      return json(req, {
        todayUk: getTodayUkDate(),
        standardBookingStartsDate: addCalendarDays(getTodayUkDate(), Number(next.advanceNoticeDays) || 7),
        config: next,
      });
    }

    // --- Smart Travel-Time Schedule ---
    if (method === 'GET' && path === '/api/diary/smart-schedule') {
      const auth = await requireRoles(req, ['owner', 'admin', 'instructor']);
      if (!auth) return json(req, { error: 'Unlock the staff portal first.' }, 401);
      const date = url.searchParams.get('date') || getTodayUkDate();
      const instructorFilter = auth.user.role === 'instructor' && auth.user.instructorId
        ? auth.user.instructorId
        : (url.searchParams.get('instructorId') || '');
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
          const requiredBuffer = Math.max(MIN_APPOINTMENT_GAP_MINUTES, staticMinutes + SAFETY_ALLOWANCE_MINUTES);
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
            conflictReason: hasConflict ? `Gap of ${actualGap} min is shorter than required ${requiredBuffer} min (min ${MIN_APPOINTMENT_GAP_MINUTES}m or ${staticMinutes}m drive + ${SAFETY_ALLOWANCE_MINUTES}m safety).` : null,
            navigationUrl: mapsDirUrl(prevPc, nextPc),
            source: 'coventry_matrix',
            verified: true,
            trafficAware: false,
          });
        }

        const lastLesson = dayLessons[dayLessons.length - 1];
        const nextAvail = lastLesson
          ? formatMinutes(ceilTo5Minutes(parseMinutes(String(lastLesson.time)) + Math.round((Number(lastLesson.durationHours) || 1) * 60) + Math.max(MIN_APPOINTMENT_GAP_MINUTES, SAFETY_ALLOWANCE_MINUTES + 10)))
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

    // --- Public Availability ---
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

      const isPast = date < cfgResp.todayUk;
      const isBlocked = cfgResp.blockedDates.includes(date);
      const isTooSoon = date < cfgResp.standardBookingStartsDate;
      const dateOpenOverrides = cfgResp.slotOverrides.filter((o) => o.date === date && o.mode === 'open');
      const dateClosedOverrides = cfgResp.slotOverrides.filter((o) => o.date === date && (o.mode === 'blocked' || o.mode === 'closed'));
      const hasDateWideOpen = dateOpenOverrides.some((o) => !o.time);
      const openOverrideTimes = new Set(
        dateOpenOverrides.map((o) => o.time).filter((t): t is string => Boolean(t))
      );

      const startMin = parseMinutes(cfgResp.earliestStartTime);
      const endMin = parseMinutes(cfgResp.latestFinishTime);
      const durMin = Math.round(hours * 60);
      const latestStart = endMin - durMin;
      const slots: Array<Record<string, unknown>> = [];

      if (!isPast && !isBlocked) {
        for (let t = startMin; t <= latestStart; t += 30) {
          const hhmm = formatMinutes(t);
          if (isTooSoon && !cfgResp.autoReleaseShortNoticeEmptySlots && !hasDateWideOpen && !openOverrideTimes.has(hhmm)) continue;
          const matchingInst = instructors.find((inst) => {
            const instId = String(inst.id || 'inst-1');
            if (dateClosedOverrides.some((o) => (!o.instructorId || o.instructorId === instId) && (!o.time || o.time === hhmm))) {
              return false;
            }
            if (isTooSoon && !cfgResp.autoReleaseShortNoticeEmptySlots) {
              const allowedForInst = dateOpenOverrides.some(
                (o) => (!o.instructorId || o.instructorId === instId) && (!o.time || o.time === hhmm)
              );
              if (!allowedForInst) return false;
            }
            const txOk = !transmission || transmission === 'All' || String(inst.transmission || 'Manual').toLowerCase().includes(transmission.toLowerCase()) || String(inst.transmission || '').toLowerCase() === 'both';
            if (!txOk) return false;
            const instLessons = allLessons.filter(
              (l) => l.date === date && String(l.instructorId || 'inst-1') === instId && l.status !== 'Cancelled'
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
              vehicle: matchingInst.vehicle || 'Dual-control tuition car',
              transmission: matchingInst.transmission || transmission,
              postcode,
              available: true,
              travelBufferMinutes: 15,
            });
          }
        }
      }

      const dateBlockedReason = isPast
        ? 'That date is in the past. Please choose a future date.'
        : isBlocked
          ? 'This date is blocked for online bookings.'
          : isTooSoon && !cfgResp.autoReleaseShortNoticeEmptySlots && !hasDateWideOpen && openOverrideTimes.size === 0
            ? `No open slots on ${date}. Online bookings start from ${cfgResp.standardBookingStartsDate} (${cfgResp.advanceNoticeDays} full days ahead), unless released by the instructor.`
            : null;

      return json(req, {
        date,
        slots,
        todayUk: cfgResp.todayUk,
        standardBookingStartsDate: cfgResp.standardBookingStartsDate,
        advanceNoticeDays: cfgResp.advanceNoticeDays,
        autoReleaseShortNoticeEmptySlots: cfgResp.autoReleaseShortNoticeEmptySlots,
        showPreferredTimeSlot: cfgResp.showPreferredTimeSlot,
        hasShortNoticeRelease: cfgResp.hasShortNoticeRelease,
        openShortNoticeDates: cfgResp.openShortNoticeDates,
        workingHours: {
          earliestStartTime: cfgResp.earliestStartTime,
          latestFinishTime: cfgResp.latestFinishTime,
          latestStartTime: formatMinutes(latestStart),
        },
        dateBlocked: isPast || isBlocked || Boolean(dateBlockedReason && slots.length === 0),
        dateBlockedReason,
      });
    }

    // --- Public Travel Estimate ---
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
      const buf = Math.max(MIN_APPOINTMENT_GAP_MINUTES, est + SAFETY_ALLOWANCE_MINUTES);
      return json(req, {
        available: inWindow && !cfgResp.blockedDates.includes(date),
        requiredBufferBeforeMinutes: buf,
        requiredBufferAfterMinutes: buf,
        beforeJourney: { estimatedMinutes: est, requiredBufferMinutes: buf, source: 'coventry_matrix', trafficAware: false },
        message: inWindow ? `Estimated Coventry travel buffer: ${buf} min (min ${MIN_APPOINTMENT_GAP_MINUTES}m or ${est}m drive + ${SAFETY_ALLOWANCE_MINUTES}m safety).` : `Lessons run ${cfgResp.earliestStartTime}–${cfgResp.latestFinishTime}.`,
      });
    }

    // --- Diary Lessons CRUD ---
    if (method === 'POST' && path === '/api/diary/lessons') {
      const auth = await requireRoles(req, ['owner', 'admin', 'instructor']);
      if (!auth) return json(req, { error: 'Unlock the staff portal first.' }, 401);
      const body = await req.json().catch(() => ({}));
      const existing = (await getCollection('lessons')) as Array<Record<string, unknown>> | null;
      const list = Array.isArray(existing) ? existing : [];
      const scopedInstId = auth.user.role === 'instructor' && auth.user.instructorId
        ? auth.user.instructorId
        : (typeof body?.instructorId === 'string' && body.instructorId ? body.instructorId : 'inst-1');
      const newLesson = {
        ...body,
        instructorId: scopedInstId,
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
      const auth = await requireRoles(req, ['owner', 'admin', 'instructor']);
      if (!auth) return json(req, { error: 'Unlock the staff portal first.' }, 401);
      const id = decodeURIComponent(lessonMatch[1]);
      const body = await req.json().catch(() => ({}));
      const existing = (await getCollection('lessons')) as Array<Record<string, unknown>> | null;
      const list = Array.isArray(existing) ? existing : [];
      let updated: Record<string, unknown> | null = null;
      const nextList = list.map((l) => {
        if (String(l.id) === id) {
          if (auth.user.role === 'instructor' && auth.user.instructorId && String(l.instructorId) !== auth.user.instructorId) {
            return l;
          }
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
      const auth = await requireRoles(req, ['owner', 'admin', 'instructor']);
      if (!auth) return json(req, { error: 'Unlock the staff portal first.' }, 401);
      const id = decodeURIComponent(lessonMatch[1]);
      const existing = (await getCollection('lessons')) as Array<Record<string, unknown>> | null;
      const list = Array.isArray(existing) ? existing : [];
      await setCollection('lessons', list.filter((l) => {
        if (String(l.id) !== id) return true;
        if (auth.user.role === 'instructor' && auth.user.instructorId && String(l.instructorId) !== auth.user.instructorId) return true;
        return false;
      }));
      return json(req, { deleted: true, id });
    }

    const trafficMatch = path.match(/^\/api\/diary\/lessons\/([^/]+)\/traffic-delay-alert$/);
    if (trafficMatch && method === 'POST') {
      const auth = await requireRoles(req, ['owner', 'admin', 'instructor']);
      if (!auth) return json(req, { error: 'Unlock the staff portal first.' }, 401);
      const id = decodeURIComponent(trafficMatch[1]);
      const body = await req.json().catch(() => ({}));
      await appendAudit('diary.traffic_delay_alert', auth.user.role, `${id} (+${Number(body?.estimatedDelayMinutes) || 10}m)`);
      return json(req, { sent: true, lessonId: id });
    }

    // --- Diary Blocked Dates & Overrides ---
    if (method === 'POST' && path === '/api/diary/blocked-dates') {
      if (!(await requireRoles(req, ['owner', 'admin', 'instructor']))) return json(req, { error: 'Unlock the staff portal first.' }, 401);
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
      if (!(await requireRoles(req, ['owner', 'admin', 'instructor']))) return json(req, { error: 'Unlock the staff portal first.' }, 401);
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
      if (!(await requireRoles(req, ['owner', 'admin', 'instructor']))) return json(req, { error: 'Unlock the staff portal first.' }, 401);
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
      if (!(await requireRoles(req, ['owner', 'admin', 'instructor']))) return json(req, { error: 'Unlock the staff portal first.' }, 401);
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

    // --- Admin Workspace CRUD ---
    if (method === 'GET' && path === '/api/admin/workspace') {
      if (!(await requireRoles(req, ['owner', 'admin']))) return json(req, { error: 'Unlock the staff portal first.' }, 401);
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
      if (!(await requireRoles(req, ['owner', 'admin']))) return json(req, { error: 'Unlock the staff portal first.' }, 401);
      const collection = colMatch[1];
      if (!ALLOWED_COLLECTIONS.has(collection)) return json(req, { error: 'Unknown workspace collection.' }, 400);
      const body = await req.json().catch(() => ({}));
      if (!('data' in (body || {}))) return json(req, { error: 'Missing data payload.' }, 400);
      await setCollection(collection, body.data);
      return json(req, { saved: true, collection });
    }

    if (method === 'PATCH' && path === '/api/admin/promo') {
      if (!(await requireRoles(req, ['owner', 'admin']))) return json(req, { error: 'Unlock the staff portal first.' }, 401);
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
      if (!(await requireRoles(req, ['owner', 'admin']))) return json(req, { error: 'Unlock the staff portal first.' }, 401);
      const { data } = await adminDb.from('portal_bookings').select('*').order('created_at', { ascending: false }).limit(500);
      return json(req, { bookings: (data ?? []).map((b) => mapBookingRow(b as Record<string, unknown>)) });
    }

    const bookingPatch = path.match(/^\/api\/admin\/bookings\/([^/]+)$/);
    if (method === 'PATCH' && bookingPatch) {
      if (!(await requireRoles(req, ['owner', 'admin']))) return json(req, { error: 'Unlock the staff portal first.' }, 401);
      const id = decodeURIComponent(bookingPatch[1]).slice(0, 40);
      const body = await req.json().catch(() => ({}));
      const status = typeof body?.status === 'string' ? body.status : '';
      if (status === 'paid') return json(req, { error: 'Status "paid" is webhook-only and cannot be set manually.' }, 403);
      if (!['pending', 'confirmed', 'cancelled', 'completed'].includes(status)) return json(req, { error: 'Status not in allow-list.' }, 400);
      const { data: prev } = await adminDb.from('portal_bookings').select('status').eq('id', id).maybeSingle();
      const { data } = await adminDb.from('portal_bookings').update({ status }).eq('id', id).select('*').maybeSingle();
      if (!data) return json(req, { error: 'Booking not found.' }, 404);
      await appendAudit('booking.status_updated', 'owner', `${id} -> ${status}`);
      let bankDetailsEmail = null;
      if (prev && String(prev.status) !== 'confirmed' && status === 'confirmed') {
        bankDetailsEmail = await sendSupabaseBankDetailsEmail(data as Record<string, unknown>, false);
        await appendAudit(bankDetailsEmail.sent ? 'booking.bank_details_email_sent' : 'booking.bank_details_email_skipped', 'owner', `${id} (${bankDetailsEmail.mode})`);
      }
      return json(req, { booking: mapBookingRow(data as Record<string, unknown>), bankDetailsEmail });
    }

    const sendBankMatch = path.match(/^\/api\/admin\/bookings\/([^/]+)\/send-bank-details$/);
    if (method === 'POST' && sendBankMatch) {
      if (!(await requireRoles(req, ['owner', 'admin']))) return json(req, { error: 'Unlock the staff portal first.' }, 401);
      const id = decodeURIComponent(sendBankMatch[1]).slice(0, 40);
      const { data } = await adminDb.from('portal_bookings').select('*').eq('id', id).maybeSingle();
      if (!data) return json(req, { error: 'Booking not found.' }, 404);
      const bankDetailsEmail = await sendSupabaseBankDetailsEmail(data as Record<string, unknown>, true);
      await appendAudit(bankDetailsEmail.sent ? 'booking.bank_details_email_resent' : 'booking.bank_details_email_failed', 'owner', `${id} (${bankDetailsEmail.mode})`);
      return json(req, { booking: mapBookingRow(data as Record<string, unknown>), bankDetailsEmail });
    }

    const verifyMatch = path.match(/^\/api\/admin\/bookings\/([^/]+)\/verify-student$/);
    if (method === 'POST' && verifyMatch) {
      if (!(await requireRoles(req, ['owner', 'admin']))) return json(req, { error: 'Unlock the staff portal first.' }, 401);
      const id = decodeURIComponent(verifyMatch[1]).slice(0, 40);
      const { data: existing } = await adminDb.from('portal_bookings').select('*').eq('id', id).maybeSingle();
      if (!existing) return json(req, { error: 'Booking not found.' }, 404);
      const pkg = PACKAGE_PRICES[String(existing.package_id)];
      if (!pkg || !pkg.promoEligible || !(await getFlagBool('promo_live', false))) {
        return json(req, { error: '10% student discount applies to active block bookings only.' }, 400);
      }
      const settingsRaw = await getCollection('settings');
      const settingsObj = (settingsRaw && typeof settingsRaw === 'object' ? settingsRaw : {}) as Record<string, unknown>;
      const overrides = (settingsObj.pricingOverrides && typeof settingsObj.pricingOverrides === 'object'
        ? settingsObj.pricingOverrides
        : {}) as Record<string, unknown>;
      const ovPrice = overrides[String(existing.package_id)];
      const basePence =
        typeof ovPrice === 'number' && Number.isFinite(ovPrice) && ovPrice >= 10 && ovPrice <= 5000
          ? Math.round(ovPrice * 100)
          : pkg.basePricePence;
      const nextAmountPence = Math.round(basePence * 0.9);
      const { data } = await adminDb
        .from('portal_bookings')
        .update({ student_verified: true, amount_pence: nextAmountPence, discount_pence: basePence - nextAmountPence })
        .eq('id', id).select('*').single();
      await appendAudit('booking.student_verified', 'owner', `${id} · -10% block discount`);
      return json(req, { booking: mapBookingRow(data as Record<string, unknown>) });
    }

    if (method === 'GET' && path === '/api/admin/payment-reminders') {
      if (!(await requireRoles(req, ['owner', 'admin']))) return json(req, { error: 'Unlock the staff portal first.' }, 401);
      const { data } = await adminDb.from('portal_bookings').select('*').eq('status', 'pending').order('created_at', { ascending: false }).limit(100);
      return json(req, { dispatches: [], provisionalBookings: (data ?? []).map((b) => mapBookingRow(b as Record<string, unknown>)) });
    }

    if (method === 'POST' && path === '/api/admin/payment-reminders/run') {
      if (!(await requireRoles(req, ['owner', 'admin']))) return json(req, { error: 'Unlock the staff portal first.' }, 401);
      return json(req, { sentCount: 0, allDispatches: [] });
    }

    // Safe governance panel endpoints so Enterprise, CMS & Backups tab loads cleanly on Supabase
    if (method === 'GET' && path === '/api/cms/draft') {
      if (!(await requireRoles(req, ['owner', 'admin']))) return json(req, { error: 'Unlock the staff portal first.' }, 401);
      return json(req, { publishedVersion: 1, publishedAt: null, hasUnpublishedChanges: false, revisions: [] });
    }
    if (method === 'GET' && path === '/api/admin/refunds') {
      if (!(await requireRoles(req, ['owner', 'admin']))) return json(req, { error: 'Unlock the staff portal first.' }, 401);
      return json(req, { requests: [] });
    }
    if (method === 'GET' && path === '/api/admin/backups') {
      if (!(await requireRoles(req, ['owner', 'admin']))) return json(req, { error: 'Unlock the staff portal first.' }, 401);
      return json(req, { backups: [] });
    }

    if (method === 'GET' && path === '/api/admin/audit-log') {
      if (!(await requireRoles(req, ['owner', 'admin']))) return json(req, { error: 'Unlock the staff portal first.' }, 401);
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

    // --- Public Enquiry ---
    if (method === 'POST' && path === '/api/enquiry') {
      const body = await req.json().catch(() => ({}));
      const name = cleanStr(body?.name, 120);
      const email = cleanStr(body?.email, 180);
      const phone = cleanStr(body?.phone, 40);
      const postcode = cleanStr(body?.postcode, 12).toUpperCase();
      const message = cleanStr(body?.message, 2000);
      if (!name || !message) return json(req, { error: 'Please include your name and message.' }, 400);
      if (postcode && !CV_POSTCODE_REGEX.test(postcode)) {
        return json(req, { error: 'We currently cover Coventry CV1–CV6 pick-up postcodes only.' }, 400);
      }
      await adminDb.from('portal_enquiries').insert({ name, email, phone, postcode, message });
      return json(req, { ok: true, message: 'Enquiry received. We will reply shortly.' });
    }

    // --- Pupil WhatsApp Profile, Debrief & Read-Only "My Progress" View ---
    const progressProfileMatch = path.match(/^\/api\/staff\/students\/([^/]+)\/progress-profile$/);
    if (method === 'PATCH' && progressProfileMatch) {
      const auth = await requireRoles(req, ['owner', 'admin', 'instructor']);
      if (!auth) return json(req, { error: 'Staff sign-in required.' }, 401);
      const studentId = decodeURIComponent(progressProfileMatch[1]);
      const body = await req.json().catch(() => ({}));
      const rawStudents = await getCollection('students');
      const students = Array.isArray(rawStudents) ? (rawStudents as Array<Record<string, unknown>>) : [];
      const idx = students.findIndex((s) => String(s.id) === studentId);
      if (idx === -1) return json(req, { error: 'Pupil record not found.' }, 404);
      const existing = students[idx];
      if (auth.user.role === 'instructor' && auth.user.instructorId && String(existing.instructorId) !== auth.user.instructorId) {
        return json(req, { error: 'You can only update your own assigned pupils.' }, 403);
      }

      const makeShareToken = () => {
        const bytes = new Uint8Array(16);
        crypto.getRandomValues(bytes);
        return toHex(bytes);
      };

      let nextPinHash = typeof existing.progressPinHash === 'string' ? existing.progressPinHash : undefined;
      if (body?.clearPin === true) {
        nextPinHash = undefined;
      } else if (typeof body?.progressPin === 'string' && body.progressPin.trim() !== '') {
        const pin = body.progressPin.trim();
        if (!/^\d{4,6}$/.test(pin)) return json(req, { error: 'Progress PIN must be 4 to 6 digits.' }, 400);
        const h = await hashSecret(pin);
        nextPinHash = `pbkdf2:${h.iterations}:${h.salt}:${h.hashHex}`;
      }

      const nextToken =
        body?.rotateToken === true
          ? makeShareToken()
          : (typeof existing.progressShareToken === 'string' && existing.progressShareToken) ||
            (body?.ensureToken !== false ? makeShareToken() : undefined);

      const updated: Record<string, unknown> = {
        ...existing,
        whatsappPhone: typeof body?.whatsappPhone === 'string' ? cleanStr(body.whatsappPhone, 32) : existing.whatsappPhone,
        progressShareToken: nextToken,
        progressPinHash: nextPinHash,
        progressPinEnabled: Boolean(nextPinHash),
      };
      const nextStudents = [...students];
      nextStudents[idx] = updated;
      await setCollection('students', nextStudents);
      const { progressPinHash: _omit, ...safeStudent } = updated;
      return json(req, { ok: true, student: safeStudent });
    }

    const debriefMatch = path.match(/^\/api\/staff\/students\/([^/]+)\/debrief$/);
    if (method === 'POST' && debriefMatch) {
      const auth = await requireRoles(req, ['owner', 'admin', 'instructor']);
      if (!auth) return json(req, { error: 'Staff sign-in required.' }, 401);
      const studentId = decodeURIComponent(debriefMatch[1]);
      const body = await req.json().catch(() => ({}));
      const rawStudents = await getCollection('students');
      const students = Array.isArray(rawStudents) ? (rawStudents as Array<Record<string, unknown>>) : [];
      const idx = students.findIndex((s) => String(s.id) === studentId);
      if (idx === -1) return json(req, { error: 'Pupil record not found.' }, 404);
      const existing = students[idx];
      if (auth.user.role === 'instructor' && auth.user.instructorId && String(existing.instructorId) !== auth.user.instructorId) {
        return json(req, { error: 'You can only update your own assigned pupils.' }, 403);
      }

      const whatWentWell = cleanStr(body?.whatWentWell, 800);
      const focusNextLesson = cleanStr(body?.focusNextLesson, 800);
      const instructorPrepBriefing = cleanStr(body?.instructorPrepBriefing, 1200);
      const learnerMessage = cleanStr(body?.learnerMessage, 1200);
      const incomingSkills = body?.dvsaSkills && typeof body.dvsaSkills === 'object' ? (body.dvsaSkills as Record<string, unknown>) : null;
      const nextSkills: Record<string, number> = {
        ...((existing.dvsaSkills && typeof existing.dvsaSkills === 'object' ? existing.dvsaSkills : {}) as Record<string, number>),
      };
      if (incomingSkills) {
        for (let n = 1; n <= 27; n++) {
          const key = `sk-${n}`;
          const v = incomingSkills[key];
          if (typeof v === 'number' && Number.isFinite(v)) {
            nextSkills[key] = Math.max(0, Math.min(5, Math.round(v)));
          }
        }
      }
      let pts = 0;
      for (let n = 1; n <= 27; n++) pts += nextSkills[`sk-${n}`] ?? 0;
      const pct = Math.round((pts / (27 * 5)) * 100);
      const att = typeof existing.attendanceRate === 'number' ? existing.attendanceRate : 95;
      const ready =
        typeof body?.testReadyScore === 'number' && Number.isFinite(body.testReadyScore)
          ? Math.max(0, Math.min(100, Math.round(body.testReadyScore)))
          : Math.max(0, Math.min(100, Math.round(pct * 0.85 + att * 0.15)));

      const existingDebriefs = Array.isArray(existing.lessonDebriefs) ? (existing.lessonDebriefs as Array<Record<string, unknown>>) : [];
      const newDebrief =
        whatWentWell || focusNextLesson || instructorPrepBriefing
          ? {
              id: `deb-${crypto.randomUUID().slice(0, 12)}`,
              date: cleanStr(body?.date, 20) || new Date().toISOString().slice(0, 10),
              whatWentWell: whatWentWell || 'Steady progress and calm vehicle control throughout the lesson.',
              focusNextLesson: focusNextLesson || 'Continue building independent routines across Coventry routes.',
              testReadyScore: ready,
              instructorPrepBriefing: instructorPrepBriefing || undefined,
              createdBy: auth.user.fullName,
              createdAt: new Date().toISOString(),
            }
          : null;

      const updated: Record<string, unknown> = {
        ...existing,
        whatsappPhone: typeof body?.whatsappPhone === 'string' ? cleanStr(body.whatsappPhone, 32) : existing.whatsappPhone,
        dvsaSkills: nextSkills,
        syllabusProgress: pct,
        readinessScore: ready,
        status: pct >= 85 ? 'Test Ready' : existing.status === 'Paused' ? 'Paused' : 'Active',
        lastAiSkillsSummary: learnerMessage || existing.lastAiSkillsSummary,
        lastInstructorPrepBriefing: instructorPrepBriefing || existing.lastInstructorPrepBriefing,
        progressShareToken:
          (typeof existing.progressShareToken === 'string' && existing.progressShareToken) ||
          (() => {
            const bytes = new Uint8Array(16);
            crypto.getRandomValues(bytes);
            return toHex(bytes);
          })(),
        lessonDebriefs: newDebrief ? [newDebrief, ...existingDebriefs].slice(0, 30) : existingDebriefs,
      };

      const nextStudents = [...students];
      nextStudents[idx] = updated;
      await setCollection('students', nextStudents);
      const { progressPinHash: _omit, ...safeStudent } = updated;
      return json(req, { ok: true, student: safeStudent, debrief: newDebrief });
    }

    const publicProgressMatch = path.match(/^\/api\/progress\/([^/]+)$/);
    if ((method === 'GET' || method === 'POST') && publicProgressMatch) {
      const token = decodeURIComponent(publicProgressMatch[1]);
      if (!/^[A-Za-z0-9_-]{16,80}$/.test(token)) {
        return json(req, { error: 'This progress link is invalid or has been refreshed by your instructor.' }, 404);
      }
      const rawStudents = await getCollection('students');
      const students = Array.isArray(rawStudents) ? (rawStudents as Array<Record<string, unknown>>) : [];
      const student = students.find((s) => typeof s.progressShareToken === 'string' && timingSafeEqualStr(s.progressShareToken, token));
      if (!student) {
        return json(req, { error: 'This progress link is invalid or has been refreshed by your instructor.' }, 404);
      }
      const firstName = String(student.name || 'Learner').trim().split(/\s+/)[0] || 'Learner';
      const pinHash = typeof student.progressPinHash === 'string' ? student.progressPinHash : '';
      if (pinHash) {
        if (method === 'GET') {
          return json(req, { requiresPin: true, firstName });
        }
        const body = await req.json().catch(() => ({}));
        const pin = typeof body?.pin === 'string' ? body.pin.trim() : '';
        let okPin = false;
        if (/^\d{4,6}$/.test(pin) && pinHash.startsWith('pbkdf2:')) {
          const [, iterStr, salt, expectedHex] = pinHash.split(':');
          const derivedHex = await pbkdf2Hex(pin, salt, Number(iterStr) || PBKDF2_ITERATIONS);
          okPin = timingSafeEqualStr(derivedHex, expectedHex);
        }
        if (!okPin) {
          return json(req, { error: 'Incorrect PIN. Please check with your instructor and try again.' }, 401);
        }
      }

      const skills = (student.dvsaSkills && typeof student.dvsaSkills === 'object' ? student.dvsaSkills : {}) as Record<string, number>;
      let pts = 0;
      let ind = 0;
      for (let n = 1; n <= 27; n++) {
        const lvl = Number(skills[`sk-${n}`] ?? 0);
        pts += lvl;
        if (lvl === 5) ind += 1;
      }
      const pct = Math.round((pts / (27 * 5)) * 100);
      const groups = [
        { id: 'control', label: 'Control', nums: [1, 2, 3] },
        { id: 'junctions_roundabouts', label: 'Junctions & Roundabouts', nums: [10, 11, 12, 13] },
        { id: 'positioning_mirrors', label: 'Positioning & Mirrors', nums: [4, 5, 6, 7, 8, 9, 15, 18, 19] },
        { id: 'manoeuvres', label: 'Manoeuvres', nums: [20, 21, 22, 23, 24] },
        { id: 'independent_driving', label: 'Independent Driving', nums: [14, 16, 17, 25, 26] },
        { id: 'show_me_tell_me', label: 'Show Me/Tell Me', nums: [27] },
      ];
      const competencies = groups.map((g) => {
        const vals = g.nums.map((n) => Number(skills[`sk-${n}`] ?? 0));
        const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
        return {
          id: g.id,
          label: g.label,
          level: avg > 0 ? Math.max(1, Math.min(5, Math.round(avg))) : 0,
          rawAverage: Number(avg.toFixed(1)),
          skillCount: g.nums.length,
          skills: g.nums.map((n) => ({ id: `sk-${n}`, number: n, title: `Skill #${n}`, level: Number(skills[`sk-${n}`] ?? 0) })),
        };
      });
      const recentDebriefs = (Array.isArray(student.lessonDebriefs) ? (student.lessonDebriefs as Array<Record<string, unknown>>) : [])
        .slice(0, 12)
        .map((d) => ({
          id: String(d.id || ''),
          date: String(d.date || ''),
          whatWentWell: String(d.whatWentWell || ''),
          focusNextLesson: String(d.focusNextLesson || ''),
          testReadyScore: Number(d.testReadyScore || 0),
        }));

      return json(req, {
        requiresPin: false,
        firstName,
        displayName: firstName,
        transmission: String(student.transmission || 'Manual'),
        hoursCompleted: Number(student.hoursCompleted || 0),
        hoursBooked: Number(student.hoursBooked || 0),
        testReadyScore: Number(student.readinessScore || pct),
        syllabusProgress: pct,
        independentCount: ind,
        totalSkills: 27,
        competencies,
        recentDebriefs,
      });
    }

    // --- Ask Alisha Concierge (Always returns non-empty JSON or SSE) ---
    if (method === 'POST' && path === '/api/ai/concierge') {
      const body = await req.json().catch(() => ({}));
      const message = cleanStr(body?.message, 800);
      if (!message) return json(req, { error: 'Please enter a question.' }, 400);

      const wantsStream =
        body?.stream === true || (req.headers.get('accept') || '').includes('text/event-stream');

      let replyText = instantConciergeReply(message);
      let usedModel = 'ignite-instant';
      if (GEMINI_API_KEY) {
        try {
          const gRes = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/interactions`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'x-goog-api-key': GEMINI_API_KEY,
                'User-Agent': 'aistudio-build',
              },
              body: JSON.stringify({
                model: 'gemini-helium',
                store: false,
                system_instruction:
                  'You are Alisha, the friendly assistant for Ignite Driving Academy in Coventry (CV1–CV6 pick-up only). Manual lessons: 1h £36 (£36/hr), 2h £68 (£34/hr), 5h £170 (£34/hr), 10h £330 (£33/hr), 20h £640 (£32/hr). Manual 1-to-1 Intensive Courses: 10h £500, 20h £900, 30h £1,300, 40h £1,700 (practical test fee is not included). Standard bookings 09:00–19:00, rolling 7-day advance booking rule. Full upfront payment (no instalments or partial deposits, no extra booking fees). 14-day proportionate cancellation right. Phone/WhatsApp: 0786 66 77 66 7. Keep replies concise and warm.',
                input: message,
              }),
            }
          );
          if (gRes.ok) {
            const gData = await gRes.json().catch(() => null);
            const candidate = gData?.output_text;
            if (typeof candidate === 'string' && candidate.trim()) {
              replyText = candidate.trim();
              usedModel = 'gemini-helium';
            }
          }
        } catch {
          // Graceful verified instant reply fallback above
        }
      }

      if (!wantsStream) {
        return json(req, { reply: replyText, model: usedModel });
      }

      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify({ delta: replyText })}\n\n`));
          controller.enqueue(encoder.encode(`data: ${JSON.stringify({ done: true, model: usedModel })}\n\n`));
          controller.close();
        },
      });
      return new Response(stream, {
        status: 200,
        headers: { ...corsHeaders(req), 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache' },
      });
    }

    // --- Master Academy Three-Phase Modes & Multi-Method Payments (safe fallback defaults) ---
    const DEFAULT_ACADEMY = {
      id: 'default',
      operationalPhase: 'phase_1',
      phase1BookingMode: 'option_a_request',
      pauseNewBookings: false,
      pauseReason: '',
      pauseMessage: 'New bookings are temporarily paused while we update our schedule. Existing confirmed bookings remain unaffected.',
      advanceNoticeDays: 7,
      minGapMinutes: MIN_APPOINTMENT_GAP_MINUTES,
      travelBufferMinutes: SAFETY_ALLOWANCE_MINUTES,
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
      stripeWebhookVerifiedAt: null as string | null,
      bankDetailsVisibility: 'after_approval',
      defaultInstructorId: 'inst-1',
      updatedAt: new Date().toISOString(),
      updatedBy: 'system',
    };
    const DEFAULT_BANK = {
      businessAccountName: '',
      bankName: '',
      accountHolderName: '',
      sortCode: '',
      accountNumber: '',
      paymentInstructions:
        'Send the exact amount due via Faster Payments / Bank Transfer using your unique payment reference.',
      referenceInstructions:
        'Enter your unique IDA reference exactly as shown in the bank reference field so we can match your payment swiftly.',
      configured: false,
      updatedAt: new Date().toISOString(),
    };
    const modeLabelOf = (phase: string, submode: string) => {
      if (phase === 'phase_2') return 'Phase 2 — Multi-Instructor Driving School';
      if (phase === 'phase_3') return 'Phase 3 — Fully Automated Driving Academy';
      if (submode === 'option_b_manual_live') return 'Phase 1 · Option B — Live Availability with Manual Approval';
      if (submode === 'option_c_auto_live') return 'Phase 1 · Option C — Live Automatic Booking';
      return 'Phase 1 · Option A — Private Booking Requests';
    };

    const loadAcademySettings = async () => {
      const stored = (await getCollection('academy_settings')) as Record<string, unknown> | null;
      return stored ? { ...DEFAULT_ACADEMY, ...stored } : { ...DEFAULT_ACADEMY };
    };
    const loadBankCfg = async () => {
      const stored = (await getCollection('academy_bank_config')) as Record<string, unknown> | null;
      const merged = stored ? { ...DEFAULT_BANK, ...stored } : { ...DEFAULT_BANK };
      return {
        ...merged,
        configured: Boolean(merged.sortCode && merged.accountNumber && merged.accountHolderName),
      };
    };
    const maskBank = (b: typeof DEFAULT_BANK) => ({
      configured: Boolean(b.sortCode && b.accountNumber && b.accountHolderName),
      businessAccountName: b.businessAccountName || '',
      bankName: b.bankName || '',
      accountHolderName: b.accountHolderName || '',
      sortCodeMasked: b.sortCode ? `**-**-${String(b.sortCode).replace(/\D/g, '').slice(-2)}` : '',
      accountNumberMasked: b.accountNumber ? `****${String(b.accountNumber).replace(/\D/g, '').slice(-4)}` : '',
      paymentInstructions: b.paymentInstructions || '',
      referenceInstructions: b.referenceInstructions || '',
      updatedAt: b.updatedAt || null,
    });
    const genPayRef = (existing: Set<string>) => {
      const d = new Date();
      const dd = String(d.getUTCDate()).padStart(2, '0');
      const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
      for (let i = 0; i < 20; i++) {
        const b = new Uint8Array(2);
        crypto.getRandomValues(b);
        const ref = `IDA-${dd}${mm}-${toHex(b).toUpperCase()}`;
        if (!existing.has(ref)) return ref;
      }
      return `IDA-${dd}${mm}-${Date.now().toString(36).toUpperCase().slice(-4)}`;
    };
    const activePolicy = () => ({
      id: 'pol-v1-0',
      versionCode: 'v1.0',
      title: 'Ignite Driving Academy Standard Booking, Package & Cancellation Terms',
      cancellationNoticeHours: 24,
      statutoryCoolingOffDays: 14,
      summaryText:
        '24-hour notice for lesson cancellations/changes. Separate 14-day statutory cooling-off cancellation right for distance contracts under the UK Consumer Contracts Regulations 2013.',
      active: true,
    });
    const stripeKeyConfigured = Boolean((Deno.env.get('STRIPE_SECRET_KEY') ?? '').trim());
    const stripeWebhookConfigured = Boolean((Deno.env.get('STRIPE_WEBHOOK_SECRET') ?? '').trim());
    const stripeEnvReady = stripeKeyConfigured && stripeWebhookConfigured;

    if (method === 'GET' && path === '/api/academy/settings') {
      const s = await loadAcademySettings();
      return json(req, {
        operationalPhase: s.operationalPhase,
        phase1BookingMode: s.phase1BookingMode,
        modeLabel: modeLabelOf(String(s.operationalPhase), String(s.phase1BookingMode)),
        pauseNewBookings: Boolean(s.pauseNewBookings),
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
            bacs: Boolean(s.bacsEnabledSingle),
            cash: Boolean(s.cashEnabledSingle),
            stripe: Boolean(s.stripeEnabledSingle && s.stripeConnected && stripeEnvReady),
          },
          package: {
            bacs: Boolean(s.bacsEnabledPackage),
            cash: Boolean(s.cashEnabledPackage),
            stripe: Boolean(s.stripeEnabledPackage && s.stripeConnected && stripeEnvReady),
          },
        },
        stripeReady: Boolean(stripeEnvReady && s.stripeConnected),
        bankDetailsVisibility: s.bankDetailsVisibility,
        activePolicy: activePolicy(),
      });
    }

    if (method === 'GET' && path === '/api/admin/academy/settings') {
      const auth = await requireRoles(req, ['owner', 'admin']);
      if (!auth) return json(req, { error: 'Unlock the owner portal first.' }, 401);
      const s = await loadAcademySettings();
      const history = ((await getCollection('academy_mode_history')) as unknown[]) || [];
      return json(req, {
        settings: s,
        modeLabel: modeLabelOf(String(s.operationalPhase), String(s.phase1BookingMode)),
        history,
        stripeEnv: {
          secretKeyConfigured: stripeKeyConfigured,
          webhookSecretConfigured: stripeWebhookConfigured,
        },
      });
    }

    if (method === 'PUT' && path === '/api/admin/academy/settings') {
      const auth = await requireRoles(req, ['owner', 'admin']);
      if (!auth) return json(req, { error: 'Unlock the owner portal first.' }, 401);
      const body = await req.json().catch(() => ({}));
      const current = await loadAcademySettings();
      if (
        (body?.stripeEnabledSingle || body?.stripeEnabledPackage) &&
        body?.stripeMode === 'live' &&
        (!stripeEnvReady || !current.stripeConnected)
      ) {
        return json(req, {
          error: 'Cannot activate live Stripe card payments until STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET are connected and verified on the server.',
        }, 400);
      }
      const next = {
        ...current,
        operationalPhase: body?.operationalPhase ?? current.operationalPhase,
        phase1BookingMode: body?.phase1BookingMode ?? current.phase1BookingMode,
        pauseNewBookings: body?.pauseNewBookings ?? current.pauseNewBookings,
        pauseReason: body?.pauseReason !== undefined ? cleanStr(body.pauseReason, 160) : current.pauseReason,
        pauseMessage: body?.pauseMessage !== undefined ? cleanStr(body.pauseMessage, 400) : current.pauseMessage,
        manualHoldHours: body?.manualHoldHours !== undefined ? Math.max(1, Math.min(168, Number(body.manualHoldHours) || 24)) : current.manualHoldHours,
        autoHoldMinutes: body?.autoHoldMinutes !== undefined ? Math.max(10, Math.min(120, Number(body.autoHoldMinutes) || 30)) : current.autoHoldMinutes,
        newLearnerApprovalRequired: body?.newLearnerApprovalRequired ?? current.newLearnerApprovalRequired,
        bacsEnabledSingle: body?.bacsEnabledSingle ?? current.bacsEnabledSingle,
        bacsEnabledPackage: body?.bacsEnabledPackage ?? current.bacsEnabledPackage,
        cashEnabledSingle: body?.cashEnabledSingle ?? current.cashEnabledSingle,
        cashEnabledPackage: body?.cashEnabledPackage ?? current.cashEnabledPackage,
        stripeEnabledSingle: stripeEnvReady ? (body?.stripeEnabledSingle ?? current.stripeEnabledSingle) : false,
        stripeEnabledPackage: stripeEnvReady ? (body?.stripeEnabledPackage ?? current.stripeEnabledPackage) : false,
        stripeMode: body?.stripeMode ?? current.stripeMode,
        bankDetailsVisibility: body?.bankDetailsVisibility ?? current.bankDetailsVisibility,
        updatedAt: new Date().toISOString(),
        updatedBy: auth.user.role,
      };
      await setCollection('academy_settings', next);
      const modeChanged =
        next.operationalPhase !== current.operationalPhase ||
        next.phase1BookingMode !== current.phase1BookingMode ||
        next.pauseNewBookings !== current.pauseNewBookings;
      if (modeChanged) {
        const hist = ((await getCollection('academy_mode_history')) as unknown[]) || [];
        await setCollection('academy_mode_history', [
          {
            id: `mh-${Date.now().toString(36)}`,
            previousPhase: current.operationalPhase,
            newPhase: next.operationalPhase,
            previousSubmode: current.phase1BookingMode,
            newSubmode: next.phase1BookingMode,
            pauseChangedTo: next.pauseNewBookings !== current.pauseNewBookings ? next.pauseNewBookings : null,
            reason: cleanStr(body?.reason || 'Owner dashboard update', 240),
            changedBy: auth.user.role,
            changedAt: next.updatedAt,
          },
          ...hist,
        ].slice(0, 200));
        await appendAudit('academy.mode_changed', auth.user.role, modeLabelOf(String(next.operationalPhase), String(next.phase1BookingMode)));
      }
      return json(req, {
        settings: next,
        modeLabel: modeLabelOf(String(next.operationalPhase), String(next.phase1BookingMode)),
        preservedPendingRequests: true,
      });
    }

    if (method === 'POST' && path === '/api/admin/academy/pause') {
      const auth = await requireRoles(req, ['owner', 'admin']);
      if (!auth) return json(req, { error: 'Unlock the owner portal first.' }, 401);
      const body = await req.json().catch(() => ({}));
      const prev = await loadAcademySettings();
      const paused = Boolean(body?.paused);
      const nowIso = new Date().toISOString();
      const next = {
        ...prev,
        pauseNewBookings: paused,
        pauseReason: cleanStr(body?.reason, 160),
        pauseMessage: cleanStr(body?.message || body?.publicMessage, 400) || prev.pauseMessage || DEFAULT_ACADEMY.pauseMessage,
        updatedAt: nowIso,
        updatedBy: auth.user.role,
      };
      await setCollection('academy_settings', next);
      const hist = ((await getCollection('academy_mode_history')) as unknown[]) || [];
      await setCollection('academy_mode_history', [
        {
          id: `mh-${Date.now().toString(36)}`,
          previousPhase: prev.operationalPhase,
          newPhase: next.operationalPhase,
          previousSubmode: prev.phase1BookingMode,
          newSubmode: next.phase1BookingMode,
          pauseChangedTo: paused,
          reason: next.pauseReason || (paused ? 'Emergency pause enabled' : 'Bookings resumed'),
          changedBy: auth.user.role,
          changedAt: nowIso,
        },
        ...hist,
      ].slice(0, 200));
      await appendAudit(paused ? 'academy.bookings.paused' : 'academy.bookings.resumed', auth.user.role, next.pauseReason || 'Owner toggle');
      return json(req, { ok: true, settings: next });
    }

    if (method === 'GET' && path === '/api/admin/bank-config') {
      const auth = await requireRoles(req, ['owner', 'admin']);
      if (!auth) return json(req, { error: 'Unlock the owner portal first.' }, 401);
      const cfg = await loadBankCfg();
      return json(req, { config: cfg, masked: maskBank(cfg) });
    }

    if (method === 'PUT' && path === '/api/admin/bank-config') {
      const auth = await requireRoles(req, ['owner', 'admin']);
      if (!auth) return json(req, { error: 'Unlock the owner portal first.' }, 401);
      const body = await req.json().catch(() => ({}));
      const next = {
        businessAccountName: cleanStr(body?.businessAccountName, 120),
        bankName: cleanStr(body?.bankName, 120),
        accountHolderName: cleanStr(body?.accountHolderName, 120),
        sortCode: cleanStr(body?.sortCode, 20),
        accountNumber: cleanStr(body?.accountNumber, 20).replace(/\D/g, ''),
        paymentInstructions: cleanStr(body?.paymentInstructions, 600) || DEFAULT_BANK.paymentInstructions,
        referenceInstructions: cleanStr(body?.referenceInstructions, 400) || DEFAULT_BANK.referenceInstructions,
        configured: false,
        updatedAt: new Date().toISOString(),
      };
      next.configured = Boolean(next.sortCode && next.accountNumber && next.accountHolderName);
      await setCollection('academy_bank_config', next);
      await appendAudit('bank.config.updated', auth.user.role, next.bankName || 'Private bank config');
      return json(req, { ok: true, config: next, masked: maskBank(next) });
    }

    if (method === 'POST' && path === '/api/academy/requests') {
      const settings = await loadAcademySettings();
      if (settings.pauseNewBookings) {
        return json(req, { error: String(settings.pauseMessage || 'New bookings are temporarily paused.') }, 409);
      }
      const body = await req.json().catch(() => ({}));
      const learnerName = cleanStr(body?.learnerName, 100);
      const learnerEmail = cleanStr(body?.learnerEmail, 140).toLowerCase();
      const phone = cleanStr(body?.phone || body?.learnerPhone, 40);
      const postcode = cleanStr(body?.postcode, 12).toUpperCase();
      if (!learnerName || !EMAIL_REGEX.test(learnerEmail) || !CV_POSTCODE_REGEX.test(postcode)) {
        return json(req, { error: 'Enter your name, a valid email, and a Coventry CV1–CV6 postcode.' }, 400);
      }
      const preferredDate = cleanStr(body?.preferredDate || body?.requestedDate, 12);
      const selectedStartTime = cleanStr(body?.selectedStartTime || body?.requestedTime, 12);
      const instructorId = cleanStr(body?.instructorId || 'inst-1', 60);
      if (preferredDate && /^\d{4}-\d{2}-\d{2}$/.test(preferredDate)) {
        const cfgResp = buildSchedulingResponse(await getCollection('scheduling_config'));
        if (preferredDate < cfgResp.todayUk) {
          return json(req, { error: 'That date is in the past. Please choose a future date.' }, 400);
        }
        if (cfgResp.blockedDates.includes(preferredDate)) {
          return json(req, { error: 'This date is blocked for online bookings.' }, 409);
        }
        const openRelease = cfgResp.slotOverrides.some(
          (o) =>
            o &&
            o.mode === 'open' &&
            o.date === preferredDate &&
            (!o.instructorId || o.instructorId === instructorId) &&
            (!selectedStartTime || !o.time || o.time === selectedStartTime)
        );
        if (preferredDate < cfgResp.standardBookingStartsDate && !cfgResp.autoReleaseShortNoticeEmptySlots && !openRelease) {
          return json(
            req,
            {
              error: `Online bookings start from ${cfgResp.standardBookingStartsDate} (${cfgResp.advanceNoticeDays} full days ahead), unless the instructor has opened a slot on ${preferredDate}.`,
              standardBookingStartsDate: cfgResp.standardBookingStartsDate,
            },
            409
          );
        }
      }
      const list = ((await getCollection('academy_requests')) as Record<string, unknown>[]) || [];
      const reqId = `REQ-${Date.now().toString(36).toUpperCase()}`;
      const amountDuePence = Math.max(0, Math.round(Number(body?.amountDuePence ?? body?.amountPence) || 0));
      const packageLabel = cleanStr(body?.packageLabel || 'Driving Lesson', 120);
      const transmission = cleanStr(body?.transmission || 'Manual', 24);
      const durationMinutes = Math.max(30, Math.round(Number(body?.durationMinutes) || (Number(body?.hours) || 2) * 60));
      const record = {
        id: reqId,
        learnerEmail,
        learnerName,
        phone,
        postcode,
        pickupAddress: cleanStr(body?.pickupAddress, 200),
        dropoffLocation: cleanStr(body?.dropoffLocation, 200),
        instructorId,
        packageId: cleanStr(body?.packageId || 'single2', 40),
        packageLabel,
        durationMinutes,
        preferredDate,
        preferredTimeRange: cleanStr(body?.preferredTimeRange, 40),
        selectedStartTime,
        transmission,
        amountDuePence,
        submittedPhase: settings.operationalPhase,
        submittedSubmode: settings.phase1BookingMode,
        policyVersionId: 'pol-v1-0',
        requestStatus: 'pending',
        alternativeDate: null as string | null,
        alternativeTime: null as string | null,
        ownerNote: '',
        holdExpiresAt: null as string | null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      await setCollection('academy_requests', [record, ...list]);
      await pushDashboardNotification({
        category: 'booking',
        title: `New Booking Request — ${learnerName} (${reqId})`,
        body: `${packageLabel} (${transmission}, ${(durationMinutes / 60).toFixed(1).replace(/\.0$/, '')}h) · £${(amountDuePence / 100).toFixed(2)} · ${postcode}${preferredDate ? ` · ${preferredDate}` : ''}${selectedStartTime ? ` at ${selectedStartTime}` : ''}.`,
        recipient: `${learnerName} (${postcode})`,
      });
      const bankDetailsEmail = await sendSupabaseBankDetailsEmail(
        {
          id: reqId,
          name: learnerName,
          email: learnerEmail,
          amount_pence: amountDuePence,
        },
        false,
        { isProvisional: true }
      );
      await appendAudit('booking.request.created', 'learner', `${reqId} · ${learnerName} · bankEmail=${bankDetailsEmail.mode}`);
      return json(req, { ok: true, request: record, bankDetailsEmail }, 201);
    }

    if (method === 'GET' && path === '/api/admin/requests') {
      const auth = await requireRoles(req, ['owner', 'admin']);
      if (!auth) return json(req, { error: 'Unlock the owner portal first.' }, 401);
      const list = ((await getCollection('academy_requests')) as Record<string, unknown>[]) || [];
      const nowMs = Date.now();
      const nowIso = new Date().toISOString();
      let changed = 0;
      const updated = list.map((r) => {
        if (
          r.requestStatus === 'approved_awaiting_payment' &&
          typeof r.holdExpiresAt === 'string' &&
          Date.parse(r.holdExpiresAt) < nowMs
        ) {
          changed += 1;
          return { ...r, requestStatus: 'expired', updatedAt: nowIso };
        }
        return r;
      });
      if (changed > 0) await setCollection('academy_requests', updated);
      return json(req, { requests: updated });
    }

    const reqActionMatch = path.match(/^\/api\/admin\/requests\/([^/]+)\/action$/);
    if (method === 'POST' && reqActionMatch) {
      const auth = await requireRoles(req, ['owner', 'admin']);
      if (!auth) return json(req, { error: 'Unlock the owner portal first.' }, 401);
      const reqId = decodeURIComponent(reqActionMatch[1]);
      const body = await req.json().catch(() => ({}));
      const list = ((await getCollection('academy_requests')) as Record<string, unknown>[]) || [];
      const idx = list.findIndex((r) => String(r.id) === reqId);
      if (idx === -1) return json(req, { error: 'Request not found.' }, 404);
      const action = cleanStr(body?.action, 24);
      const settings = await loadAcademySettings();
      const nowIso = new Date().toISOString();
      const holdHours = Number(settings.manualHoldHours) || 24;
      const deadline = new Date(Date.now() + holdHours * 3600_000).toISOString();
      const current = list[idx];
      let bankDetailsEmail = null;
      if (action === 'approve') {
        list[idx] = {
          ...current,
          requestStatus: 'approved_awaiting_payment',
          holdExpiresAt: deadline,
          ownerNote: cleanStr(body?.ownerNote || body?.ownerMessage, 500),
          updatedAt: nowIso,
        };
        bankDetailsEmail = await sendSupabaseBankDetailsEmail(
          {
            id: reqId,
            name: current.learnerName,
            email: current.learnerEmail,
            amount_pence: Number(current.amountDuePence) || 0,
          },
          false,
          { isProvisional: false }
        );
      } else if (action === 'decline') {
        list[idx] = {
          ...current,
          requestStatus: 'declined',
          ownerNote: cleanStr(body?.ownerNote || body?.ownerMessage, 500),
          updatedAt: nowIso,
        };
      } else if (action === 'offer_alternative') {
        list[idx] = {
          ...current,
          requestStatus: 'alternative_offered',
          alternativeDate: cleanStr(body?.alternativeDate, 12) || null,
          alternativeTime: cleanStr(body?.alternativeTime, 12) || null,
          ownerNote: cleanStr(body?.ownerNote || body?.ownerMessage, 500),
          updatedAt: nowIso,
        };
      } else {
        return json(req, { error: 'Invalid request action.' }, 400);
      }
      await setCollection('academy_requests', list);
      await appendAudit(`booking.request.${action}`, auth.user.role, reqId);
      return json(req, { ok: true, request: list[idx], bankDetailsEmail });
    }

    if (method === 'GET' && path === '/api/admin/payments') {
      const auth = await requireRoles(req, ['owner', 'admin']);
      if (!auth) return json(req, { error: 'Unlock the owner portal first.' }, 401);
      const payments = ((await getCollection('academy_payments')) as unknown[]) || [];
      const notifications = ((await getCollection('academy_payment_notifications')) as unknown[]) || [];
      return json(req, { payments, notifications });
    }

    if (method === 'POST' && path === '/api/payments/bank-transfer') {
      const body = await req.json().catch(() => ({}));
      const learnerName = cleanStr(body?.learnerName, 100);
      const learnerEmail = cleanStr(body?.learnerEmail, 140).toLowerCase();
      const amountDuePence = Math.max(100, Math.round(Number(body?.amountDuePence) || 0));
      if (!learnerName || !EMAIL_REGEX.test(learnerEmail)) {
        return json(req, { error: 'Valid learner name and email are required.' }, 400);
      }
      const payments = ((await getCollection('academy_payments')) as Record<string, unknown>[]) || [];
      const existingRefs = new Set(payments.map((p) => String(p.paymentReference || '')));
      const paymentRef = genPayRef(existingRefs);
      const idBytes = new Uint8Array(4);
      crypto.getRandomValues(idBytes);
      const paymentId = `PAY-${toHex(idBytes).toUpperCase()}`;
      const settings = await loadAcademySettings();
      const bank = await loadBankCfg();
      const nowIso = new Date().toISOString();
      const record = {
        id: paymentId,
        paymentReference: paymentRef,
        bookingId: cleanStr(body?.bookingId, 60) || null,
        bookingRequestId: cleanStr(body?.bookingRequestId, 60) || null,
        packagePurchaseId: cleanStr(body?.packagePurchaseId, 60) || null,
        learnerEmail,
        learnerName,
        instructorId: cleanStr(body?.instructorId || 'inst-1', 60),
        method: 'bank_transfer_bacs',
        amountDuePence,
        amountReceivedPence: 0,
        refundedPence: 0,
        currency: 'GBP',
        paymentStatus: 'awaiting_payment',
        verificationStatus: 'unverified',
        receivedDate: null,
        reservationDeadline: cleanStr(body?.reservationDeadline, 40) || new Date(Date.now() + 24 * 3600_000).toISOString(),
        latePaymentFlag: false,
        privateNote: '',
        verifiedBy: null,
        verifiedAt: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await setCollection('academy_payments', [record, ...payments]);
      await appendAudit('payment.bacs.created', 'learner', `${paymentRef} · £${(amountDuePence / 100).toFixed(2)}`);
      const showRaw = settings.bankDetailsVisibility === 'always_checkout' || Boolean(body?.bookingApproved);
      return json(req, {
        ok: true,
        payment: record,
        bankDetails: showRaw ? bank : maskBank(bank),
        bankDetailsReleased: showRaw,
      }, 201);
    }

    const payNotifyMatch = path.match(/^\/api\/payments\/([^/]+)\/notify$/);
    if (method === 'POST' && payNotifyMatch) {
      const paymentId = decodeURIComponent(payNotifyMatch[1]);
      const body = await req.json().catch(() => ({}));
      const payments = ((await getCollection('academy_payments')) as Record<string, unknown>[]) || [];
      const idx = payments.findIndex((p) => String(p.id) === paymentId || String(p.paymentReference) === paymentId);
      if (idx === -1) return json(req, { error: 'Payment record not found.' }, 404);
      const current = payments[idx];
      // Critical rule: a learner notification NEVER marks a bank transfer as verified/paid!
      const nowIso = new Date().toISOString();
      const note = {
        id: `PN-${Date.now().toString(36).toUpperCase()}`,
        paymentId: String(current.id),
        paymentReference: String(current.paymentReference),
        learnerEmail: cleanStr(body?.learnerEmail || current.learnerEmail, 140).toLowerCase(),
        claimedAmountPence: Math.max(0, Math.round(Number(body?.claimedAmountPence) || Number(current.amountDuePence) || 0)),
        transferDate: cleanStr(body?.transferDate, 12) || nowIso.slice(0, 10),
        senderReferenceUsed: cleanStr(body?.senderReferenceUsed || current.paymentReference, 80),
        learnerNote: cleanStr(body?.learnerNote, 400),
        receiptFilename: cleanStr(body?.receiptFilename, 140),
        reviewStatus: 'pending',
        createdAt: nowIso,
      };
      payments[idx] = {
        ...current,
        paymentStatus:
          current.paymentStatus === 'verified_paid'
            ? 'verified_paid'
            : 'payment_notification_received',
        verificationStatus:
          current.verificationStatus === 'verified' ? 'verified' : 'pending_review',
        updatedAt: nowIso,
      };
      const notifications = ((await getCollection('academy_payment_notifications')) as unknown[]) || [];
      await setCollection('academy_payments', payments);
      await setCollection('academy_payment_notifications', [note, ...notifications]);
      await pushDashboardNotification({
        category: 'booking',
        title: `Transfer Notification — ${String(current.paymentReference)}`,
        body: `${String(current.learnerName || current.learnerEmail)} notified a transfer of £${(Number(note.claimedAmountPence) / 100).toFixed(2)}. Status remains Awaiting Verification until confirmed in your business bank account.`,
        recipient: String(current.learnerEmail),
      });
      await appendAudit('payment.notification.received', 'learner', `${current.paymentReference} (awaiting bank verification)`);
      return json(req, {
        ok: true,
        payment: payments[idx],
        notification: note,
        message: 'Thank you — your transfer notification has been received and marked as Awaiting Verification. We will confirm your booking once funds arrive in our bank account.',
      });
    }

    const payVerifyMatch = path.match(/^\/api\/admin\/payments\/([^/]+)\/verify$/);
    if (method === 'POST' && payVerifyMatch) {
      const auth = await requireRoles(req, ['owner', 'admin']);
      if (!auth) return json(req, { error: 'Unlock the owner portal first.' }, 401);
      const paymentId = decodeURIComponent(payVerifyMatch[1]);
      const body = await req.json().catch(() => ({}));
      const payments = ((await getCollection('academy_payments')) as Record<string, unknown>[]) || [];
      const idx = payments.findIndex((p) => String(p.id) === paymentId || String(p.paymentReference) === paymentId);
      if (idx === -1) return json(req, { error: 'Payment not found.' }, 404);
      const current = payments[idx];
      const receivedPence = Math.max(0, Math.round(Number(body?.amountReceivedPence) || Number(current.amountDuePence) || 0));
      const newTotal = (Number(current.amountReceivedPence) || 0) + (body?.replaceAmount ? 0 : receivedPence);
      const effectiveTotal = body?.replaceAmount ? receivedPence : newTotal;
      const due = Number(current.amountDuePence) || 0;
      const isFull = effectiveTotal >= due && due > 0;
      const deadlineMs = current.reservationDeadline ? Date.parse(String(current.reservationDeadline)) : NaN;
      const lateFlag = Boolean(!Number.isNaN(deadlineMs) && Date.now() > deadlineMs);
      const nowIso = new Date().toISOString();
      payments[idx] = {
        ...current,
        amountReceivedPence: effectiveTotal,
        receivedDate: cleanStr(body?.receivedDate, 12) || nowIso.slice(0, 10),
        paymentStatus: isFull ? 'verified_paid' : effectiveTotal > 0 ? 'partially_paid' : 'awaiting_verification',
        verificationStatus: isFull ? 'verified' : 'partial',
        latePaymentFlag: lateFlag,
        privateNote: body?.privateNote !== undefined ? cleanStr(body.privateNote, 500) : current.privateNote,
        verifiedBy: auth.user.role,
        verifiedAt: nowIso,
        updatedAt: nowIso,
      };
      await setCollection('academy_payments', payments);
      await appendAudit('payment.verified', auth.user.role, `${current.paymentReference} · £${(effectiveTotal / 100).toFixed(2)}${lateFlag ? ' [LATE]' : ''}`);
      return json(req, { ok: true, payment: payments[idx], latePaymentFlag: lateFlag });
    }

    const payRejectMatch = path.match(/^\/api\/admin\/payments\/([^/]+)\/reject$/);
    if (method === 'POST' && payRejectMatch) {
      const auth = await requireRoles(req, ['owner', 'admin']);
      if (!auth) return json(req, { error: 'Unlock the owner portal first.' }, 401);
      const paymentId = decodeURIComponent(payRejectMatch[1]);
      const body = await req.json().catch(() => ({}));
      const payments = ((await getCollection('academy_payments')) as Record<string, unknown>[]) || [];
      const idx = payments.findIndex((p) => String(p.id) === paymentId || String(p.paymentReference) === paymentId);
      if (idx === -1) return json(req, { error: 'Payment not found.' }, 404);
      payments[idx] = {
        ...payments[idx],
        paymentStatus: 'payment_failed',
        verificationStatus: 'rejected',
        privateNote: cleanStr(body?.reason || body?.privateNote, 500),
        updatedAt: new Date().toISOString(),
      };
      await setCollection('academy_payments', payments);
      await appendAudit('payment.rejected', auth.user.role, `${payments[idx].paymentReference}`);
      return json(req, { ok: true, payment: payments[idx] });
    }

    if (method === 'POST' && path === '/api/admin/payments/cash') {
      const auth = await requireRoles(req, ['owner', 'admin']);
      if (!auth) return json(req, { error: 'Unlock the owner portal first.' }, 401);
      const body = await req.json().catch(() => ({}));
      const amountPence = Math.max(100, Math.round(Number(body?.amountPence) || 0));
      const learnerName = cleanStr(body?.learnerName, 100);
      const learnerEmail = cleanStr(body?.learnerEmail, 140).toLowerCase();
      if (!learnerName) return json(req, { error: 'Learner name is required.' }, 400);
      const payments = ((await getCollection('academy_payments')) as Record<string, unknown>[]) || [];
      const ref = genPayRef(new Set(payments.map((p) => String(p.paymentReference || ''))));
      const nowIso = new Date().toISOString();
      const record = {
        id: `CASH-${Date.now().toString(36).toUpperCase()}`,
        paymentReference: ref,
        bookingId: cleanStr(body?.bookingId, 60) || null,
        learnerName,
        learnerEmail: learnerEmail || 'cash@local',
        instructorId: cleanStr(body?.instructorId || 'inst-1', 60),
        method: 'cash',
        amountDuePence: amountPence,
        amountReceivedPence: amountPence,
        refundedPence: 0,
        currency: 'GBP',
        paymentStatus: 'verified_paid',
        verificationStatus: 'verified',
        receivedDate: cleanStr(body?.receivedDate, 12) || nowIso.slice(0, 10),
        latePaymentFlag: false,
        privateNote: cleanStr(body?.privateNote, 500),
        verifiedBy: auth.user.role,
        verifiedAt: nowIso,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await setCollection('academy_payments', [record, ...payments]);
      await appendAudit('payment.cash.recorded', auth.user.role, `${ref} · £${(amountPence / 100).toFixed(2)}`);
      return json(req, { ok: true, payment: record }, 201);
    }

    if (method === 'POST' && path === '/api/admin/stripe/test-connection') {
      const auth = await requireRoles(req, ['owner', 'admin']);
      if (!auth) return json(req, { error: 'Unlock the owner portal first.' }, 401);
      if (!stripeKeyConfigured) {
        return json(req, {
          ok: false,
          connected: false,
          message: 'Stripe is disabled and ready for future activation. Add STRIPE_SECRET_KEY in Supabase Secrets when you register your Stripe account.',
        });
      }
      return json(req, {
        ok: true,
        connected: true,
        message: 'STRIPE_SECRET_KEY is detected on the server.',
      });
    }

    if (method === 'GET' && path === '/api/admin/learners') {
      const auth = await requireRoles(req, ['owner', 'admin']);
      if (!auth) return json(req, { error: 'Unlock the owner portal first.' }, 401);
      return json(req, { learners: ((await getCollection('academy_learners')) as unknown[]) || [] });
    }

    const learnerPatchMatch = path.match(/^\/api\/admin\/learners\/([^/]+)\/approval$/);
    if (method === 'PATCH' && learnerPatchMatch) {
      const auth = await requireRoles(req, ['owner', 'admin']);
      if (!auth) return json(req, { error: 'Unlock the owner portal first.' }, 401);
      const id = decodeURIComponent(learnerPatchMatch[1]);
      const body = await req.json().catch(() => ({}));
      const list = ((await getCollection('academy_learners')) as Record<string, unknown>[]) || [];
      const idx = list.findIndex((l) => String(l.id) === id || String(l.email) === id.toLowerCase());
      const nowIso = new Date().toISOString();
      if (idx === -1) {
        const entry = {
          id,
          email: cleanStr(body?.email || id, 140).toLowerCase(),
          fullName: cleanStr(body?.fullName || id, 100),
          approvalStatus: cleanStr(body?.approvalStatus || 'awaiting_approval', 32),
          autoBookingApproved: Boolean(body?.autoBookingApproved),
          notes: cleanStr(body?.notes, 400),
          updatedAt: nowIso,
        };
        await setCollection('academy_learners', [entry, ...list]);
        return json(req, { ok: true, learner: entry });
      }
      list[idx] = {
        ...list[idx],
        ...(body?.approvalStatus ? { approvalStatus: body.approvalStatus } : {}),
        ...(body?.autoBookingApproved !== undefined ? { autoBookingApproved: Boolean(body.autoBookingApproved) } : {}),
        ...(body?.notes !== undefined ? { notes: cleanStr(body.notes, 400) } : {}),
        updatedAt: nowIso,
      };
      await setCollection('academy_learners', list);
      return json(req, { ok: true, learner: list[idx] });
    }

    if (method === 'GET' && path === '/api/academy/wallet') {
      const email = cleanStr(url.searchParams.get('email'), 140).toLowerCase();
      const ledger = ((await getCollection('academy_credit_ledger')) as Record<string, unknown>[]) || [];
      const entries = email ? ledger.filter((e) => String(e.learnerEmail).toLowerCase() === email) : [];
      const balanceMinutes = entries.reduce((sum, e) => sum + (Number(e.deltaMinutes) || 0), 0);
      return json(req, { balanceMinutes, balanceHours: Number((balanceMinutes / 60).toFixed(2)), entries });
    }

    if (method === 'GET' && path === '/api/admin/overrides') {
      const auth = await requireRoles(req, ['owner', 'admin']);
      if (!auth) return json(req, { error: 'Unlock the owner portal first.' }, 401);
      return json(req, { overrides: ((await getCollection('academy_overrides')) as unknown[]) || [] });
    }

    if (method === 'POST' && path === '/api/admin/overrides') {
      const auth = await requireRoles(req, ['owner', 'admin']);
      if (!auth) return json(req, { error: 'Unlock the owner portal first.' }, 401);
      const body = await req.json().catch(() => ({}));
      const reason = cleanStr(body?.reason, 500);
      if (!reason || reason.length < 5) {
        return json(req, { error: 'A clear written reason (at least 5 characters) is mandatory for every owner override.' }, 400);
      }
      const targetRef = cleanStr(body?.targetRef || body?.targetId, 80);
      const executeAction = cleanStr(body?.executeAction, 40);
      const nowIso = new Date().toISOString();
      let previousValue: unknown = body?.previousValue ?? body?.beforeState ?? null;
      let newValue: unknown = body?.newValue ?? body?.afterState ?? null;
      let executed = false;

      if (executeAction === 'waive_payment' && targetRef) {
        const payments = ((await getCollection('academy_payments')) as Record<string, unknown>[]) || [];
        const pIdx = payments.findIndex(
          (p) => String(p.id) === targetRef || String(p.paymentReference) === targetRef
        );
        if (pIdx !== -1) {
          previousValue = {
            paymentStatus: payments[pIdx].paymentStatus,
            amountReceivedPence: payments[pIdx].amountReceivedPence,
          };
          payments[pIdx] = {
            ...payments[pIdx],
            paymentStatus: 'verified_paid',
            verificationStatus: 'verified',
            amountReceivedPence: payments[pIdx].amountDuePence,
            receivedDate: nowIso.slice(0, 10),
            privateNote: `OVERRIDE: ${reason}`,
            verifiedBy: 'owner_override',
            verifiedAt: nowIso,
            updatedAt: nowIso,
          };
          await setCollection('academy_payments', payments);
          newValue = {
            paymentStatus: 'verified_paid',
            amountReceivedPence: payments[pIdx].amountDuePence,
            waived: true,
          };
          executed = true;
        }
      } else if (
        (executeAction === 'extend_hold_24h' ||
          executeAction === 'force_confirm_request' ||
          executeAction === 'force_cancel_request') &&
        targetRef
      ) {
        const requests = ((await getCollection('academy_requests')) as Record<string, unknown>[]) || [];
        const rIdx = requests.findIndex((r) => String(r.id) === targetRef);
        if (rIdx !== -1) {
          previousValue = {
            requestStatus: requests[rIdx].requestStatus,
            holdExpiresAt: requests[rIdx].holdExpiresAt ?? null,
          };
          if (executeAction === 'extend_hold_24h') {
            requests[rIdx] = {
              ...requests[rIdx],
              requestStatus: 'approved_awaiting_payment',
              holdExpiresAt: new Date(Date.now() + 24 * 3600_000).toISOString(),
              updatedAt: nowIso,
            };
          } else if (executeAction === 'force_confirm_request') {
            requests[rIdx] = { ...requests[rIdx], requestStatus: 'confirmed', updatedAt: nowIso };
          } else {
            requests[rIdx] = { ...requests[rIdx], requestStatus: 'cancelled', updatedAt: nowIso };
          }
          await setCollection('academy_requests', requests);
          newValue = {
            requestStatus: requests[rIdx].requestStatus,
            holdExpiresAt: requests[rIdx].holdExpiresAt ?? null,
          };
          executed = true;
        }
      }

      const list = ((await getCollection('academy_overrides')) as unknown[]) || [];
      const entry = {
        id: `OVR-${Date.now().toString(36).toUpperCase()}`,
        category: cleanStr(body?.category || 'booking', 32),
        action: cleanStr(body?.action || body?.actionSummary || 'manual_override', 80),
        targetRef,
        reason,
        previousValue,
        newValue,
        adminActor: auth.user.role,
        createdAt: nowIso,
      };
      await setCollection('academy_overrides', [entry, ...list].slice(0, 300));
      await appendAudit('owner.override', auth.user.role, `${entry.category} · ${entry.targetRef} · ${reason}`);
      return json(req, { ok: true, override: entry, executed }, 201);
    }

    if (method === 'POST' && path === '/api/academy/statutory-cancel') {
      const body = await req.json().catch(() => ({}));
      const learnerName = cleanStr(body?.learnerName, 100);
      const learnerEmail = cleanStr(body?.learnerEmail, 140).toLowerCase();
      const bookingRef = cleanStr(body?.bookingRef, 60);
      if (!learnerName || !EMAIL_REGEX.test(learnerEmail)) {
        return json(req, { error: 'Please provide your full name and email address.' }, 400);
      }
      const list = ((await getCollection('academy_refunds')) as unknown[]) || [];
      const record = {
        id: `REF-${Date.now().toString(36).toUpperCase()}`,
        bookingRef,
        learnerName,
        learnerEmail,
        reasonType: 'statutory_14_day',
        status: 'pending_review',
        reason: cleanStr(body?.reason || 'Statutory 14-day distance-contract cancellation request', 600),
        grossPaidPence: Math.max(0, Math.round(Number(body?.grossPaidPence) || 0)),
        usedLessonValuePence: Math.max(0, Math.round(Number(body?.usedLessonValuePence) || 0)),
        refundAmountPence: Math.max(0, Math.round(Number(body?.refundAmountPence) || 0)),
        createdAt: new Date().toISOString(),
      };
      await setCollection('academy_refunds', [record, ...list]);
      await appendAudit('statutory.cancel.requested', 'learner', `${record.id} · ${bookingRef}`);
      return json(req, { ok: true, refund: record }, 201);
    }

    if (method === 'GET' && path === '/api/admin/refunds') {
      const auth = await requireRoles(req, ['owner', 'admin']);
      if (!auth) return json(req, { error: 'Unlock the owner portal first.' }, 401);
      return json(req, { refunds: ((await getCollection('academy_refunds')) as unknown[]) || [] });
    }

    if (method === 'POST' && path === '/api/academy/complaints') {
      const body = await req.json().catch(() => ({}));
      const learnerName = cleanStr(body?.learnerName, 100);
      const learnerEmail = cleanStr(body?.learnerEmail, 140).toLowerCase();
      const subject = cleanStr(body?.subject, 160);
      const details = cleanStr(body?.details, 1500);
      if (!learnerName || !EMAIL_REGEX.test(learnerEmail) || !subject || !details) {
        return json(req, { error: 'Please complete your name, email, subject, and details.' }, 400);
      }
      const list = ((await getCollection('academy_complaints')) as unknown[]) || [];
      const nowIso = new Date().toISOString();
      const entry = {
        id: `CMP-${Date.now().toString(36).toUpperCase()}`,
        learnerName,
        learnerEmail,
        subject,
        details,
        status: 'open',
        responseText: '',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await setCollection('academy_complaints', [entry, ...list]);
      await appendAudit('complaint.submitted', 'learner', `${entry.id} · ${subject}`);
      return json(req, { ok: true, complaint: entry }, 201);
    }

    if (method === 'GET' && path === '/api/admin/complaints') {
      const auth = await requireRoles(req, ['owner', 'admin']);
      if (!auth) return json(req, { error: 'Unlock the owner portal first.' }, 401);
      return json(req, { complaints: ((await getCollection('academy_complaints')) as unknown[]) || [] });
    }

    const complaintPatchMatch = path.match(/^\/api\/admin\/complaints\/([^/]+)$/);
    if (method === 'PATCH' && complaintPatchMatch) {
      const auth = await requireRoles(req, ['owner', 'admin']);
      if (!auth) return json(req, { error: 'Unlock the owner portal first.' }, 401);
      const id = decodeURIComponent(complaintPatchMatch[1]);
      const body = await req.json().catch(() => ({}));
      const list = ((await getCollection('academy_complaints')) as Record<string, unknown>[]) || [];
      const idx = list.findIndex((c) => String(c.id) === id);
      if (idx === -1) return json(req, { error: 'Complaint not found.' }, 404);
      list[idx] = {
        ...list[idx],
        status: cleanStr(body?.status || list[idx].status, 24),
        responseText: body?.responseText !== undefined ? cleanStr(body.responseText, 1500) : list[idx].responseText,
        updatedAt: new Date().toISOString(),
      };
      await setCollection('academy_complaints', list);
      return json(req, { ok: true, complaint: list[idx] });
    }

    if (method === 'GET' && path === '/api/academy/waiting-list') {
      const auth = await requireRoles(req, ['owner', 'admin']);
      if (!auth) return json(req, { error: 'Unlock the owner portal first.' }, 401);
      return json(req, { waitingList: ((await getCollection('academy_waiting_list')) as unknown[]) || [] });
    }

    if (method === 'POST' && path === '/api/academy/waiting-list') {
      const body = await req.json().catch(() => ({}));
      const learnerName = cleanStr(body?.learnerName, 80);
      const learnerEmail = cleanStr(body?.learnerEmail, 120).toLowerCase();
      const postcode = cleanStr(body?.postcode, 12).toUpperCase();
      if (!learnerName || !EMAIL_REGEX.test(learnerEmail) || !CV_POSTCODE_REGEX.test(postcode)) {
        return json(req, { error: 'Enter your name, valid email, and a Coventry CV1–CV6 postcode.' }, 400);
      }
      const list = ((await getCollection('academy_waiting_list')) as unknown[]) || [];
      const entry = {
        id: `WL-${Date.now().toString(36).toUpperCase()}`,
        learnerName,
        learnerEmail,
        postcode,
        transmission: cleanStr(body?.transmission || 'Manual', 24),
        preferredDays: cleanStr(body?.preferredDays || 'Any', 60),
        preferredTimeRange: cleanStr(body?.preferredTimeRange || 'Any', 60),
        status: 'waiting',
        createdAt: new Date().toISOString(),
      };
      await setCollection('academy_waiting_list', [entry, ...list]);
      return json(req, { ok: true, entry }, 201);
    }

    const wlPatchMatch = path.match(/^\/api\/admin\/waiting-list\/([^/]+)$/);
    if (method === 'PATCH' && wlPatchMatch) {
      const auth = await requireRoles(req, ['owner', 'admin']);
      if (!auth) return json(req, { error: 'Unlock the owner portal first.' }, 401);
      const wlId = decodeURIComponent(wlPatchMatch[1]);
      const body = await req.json().catch(() => ({}));
      const status = cleanStr(body?.status, 24);
      if (!['waiting', 'notified', 'booked', 'removed'].includes(status)) {
        return json(req, { error: 'Invalid waiting list status.' }, 400);
      }
      const list = ((await getCollection('academy_waiting_list')) as Record<string, unknown>[]) || [];
      const idx = list.findIndex((w) => String(w.id) === wlId);
      if (idx === -1) return json(req, { error: 'Waiting list entry not found.' }, 404);
      list[idx] = { ...list[idx], status };
      await setCollection('academy_waiting_list', list);
      await appendAudit('waiting_list.updated', auth.user.role, `${wlId} -> ${status}`);
      return json(req, { ok: true, entry: list[idx] });
    }

    if (method === 'POST' && path === '/api/admin/academy/expire-holds') {
      const auth = await requireRoles(req, ['owner', 'admin']);
      if (!auth) return json(req, { error: 'Unlock the owner portal first.' }, 401);
      const requests = ((await getCollection('academy_requests')) as Record<string, unknown>[]) || [];
      const nowMs = Date.now();
      const nowIso = new Date().toISOString();
      let expiredRequests = 0;
      const updated = requests.map((r) => {
        if (
          r.requestStatus === 'approved_awaiting_payment' &&
          typeof r.holdExpiresAt === 'string' &&
          Date.parse(r.holdExpiresAt) < nowMs
        ) {
          expiredRequests += 1;
          return { ...r, requestStatus: 'expired', updatedAt: nowIso };
        }
        return r;
      });
      if (expiredRequests > 0) await setCollection('academy_requests', updated);
      await appendAudit('academy.holds_expired', auth.user.role, `requests=${expiredRequests}`);
      return json(req, { ok: true, expiredRequests, releasedReservations: 0 });
    }

    const defaultTemplates = [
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

    if (method === 'GET' && path === '/api/admin/notification-templates') {
      const auth = await requireRoles(req, ['owner', 'admin']);
      if (!auth) return json(req, { error: 'Unlock the owner portal first.' }, 401);
      const stored = ((await getCollection('academy_notification_templates')) as Record<string, unknown>[]) || [];
      return json(req, { templates: stored.length > 0 ? stored : defaultTemplates });
    }

    const tplPutMatch = path.match(/^\/api\/admin\/notification-templates\/([^/]+)$/);
    if (method === 'PUT' && tplPutMatch) {
      const auth = await requireRoles(req, ['owner', 'admin']);
      if (!auth) return json(req, { error: 'Unlock the owner portal first.' }, 401);
      const tplId = decodeURIComponent(tplPutMatch[1]);
      const body = await req.json().catch(() => ({}));
      const stored = ((await getCollection('academy_notification_templates')) as Record<string, unknown>[]) || [];
      const list = stored.length > 0 ? [...stored] : defaultTemplates.map((t) => ({ ...t }));
      const idx = list.findIndex((t) => String(t.id) === tplId);
      if (idx === -1) return json(req, { error: 'Notification template not found.' }, 404);
      list[idx] = {
        ...list[idx],
        subject: cleanStr(body?.subject ?? list[idx].subject, 160),
        body: cleanStr(body?.body ?? list[idx].body, 2000),
        enabled: body?.enabled !== undefined ? Boolean(body.enabled) : Boolean(list[idx].enabled),
        updatedAt: new Date().toISOString(),
      };
      await setCollection('academy_notification_templates', list);
      await appendAudit('notification_template.updated', auth.user.role, String(list[idx].key || tplId));
      return json(req, { ok: true, template: list[idx] });
    }

    const defaultPolicy = {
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

    if (method === 'GET' && path === '/api/admin/policies') {
      const auth = await requireRoles(req, ['owner', 'admin']);
      if (!auth) return json(req, { error: 'Unlock the owner portal first.' }, 401);
      const stored = ((await getCollection('academy_policy_versions')) as Record<string, unknown>[]) || [];
      return json(req, { policies: stored.length > 0 ? stored : [defaultPolicy] });
    }

    if (method === 'POST' && path === '/api/admin/policies') {
      const auth = await requireRoles(req, ['owner', 'admin']);
      if (!auth) return json(req, { error: 'Unlock the owner portal first.' }, 401);
      const body = await req.json().catch(() => ({}));
      const versionCode = cleanStr(body?.versionCode, 20);
      const title = cleanStr(body?.title, 160);
      const summaryText = cleanStr(body?.summaryText, 800);
      const fullTermsText = cleanStr(body?.fullTermsText || summaryText, 4000);
      if (!versionCode || !title || !summaryText) {
        return json(req, { error: 'Version code, title, and summary are required.' }, 400);
      }
      const existing = ((await getCollection('academy_policy_versions')) as Record<string, unknown>[]) || [];
      const base = existing.length > 0 ? existing : [defaultPolicy];
      const deactivated = base.map((p) => ({ ...p, active: false }));
      const next = {
        id: `pol-${versionCode.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString(36)}`,
        versionCode,
        title,
        cancellationNoticeHours: Math.max(0, Math.min(168, Number(body?.cancellationNoticeHours) || 24)),
        statutoryCoolingOffDays: 14,
        summaryText,
        fullTermsText,
        active: true,
        createdBy: auth.user.role,
        createdAt: new Date().toISOString(),
      };
      await setCollection('academy_policy_versions', [next, ...deactivated]);
      await appendAudit('policy.version_published', auth.user.role, `${versionCode} · ${title}`);
      return json(req, { ok: true, policy: next, policies: [next, ...deactivated] }, 201);
    }

    if (method === 'POST' && path === '/api/webhooks/stripe') {
      const webhookSecret = Deno.env.get('STRIPE_WEBHOOK_SECRET')?.trim() || '';
      if (!webhookSecret) {
        return json(
          req,
          { error: 'Stripe webhook is ready but disabled until STRIPE_WEBHOOK_SECRET is configured on Supabase.' },
          503
        );
      }
      const rawBody = await req.text();
      const sigHeader = req.headers.get('stripe-signature') || '';
      const parts = sigHeader.split(',').reduce<Record<string, string[]>>((acc, pair) => {
        const [k, v] = pair.split('=');
        if (k && v) {
          acc[k.trim()] = acc[k.trim()] || [];
          acc[k.trim()].push(v.trim());
        }
        return acc;
      }, {});
      const ts = parts.t?.[0];
      const v1List = parts.v1 || [];
      const tsNum = Number(ts);
      if (!ts || v1List.length === 0 || !Number.isFinite(tsNum) || Math.abs(Math.floor(Date.now() / 1000) - tsNum) > 300) {
        return json(req, { error: 'Invalid Stripe webhook signature.' }, 400);
      }
      const key = await crypto.subtle.importKey(
        'raw',
        new TextEncoder().encode(webhookSecret),
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign']
      );
      const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${ts}.${rawBody}`));
      const expectedHex = toHex(new Uint8Array(mac));
      const matched = v1List.some((sig) => {
        if (sig.length !== expectedHex.length) return false;
        let diff = 0;
        for (let i = 0; i < sig.length; i += 1) diff |= sig.charCodeAt(i) ^ expectedHex.charCodeAt(i);
        return diff === 0;
      });
      if (!matched) {
        await appendAudit('stripe.webhook_invalid_sig', 'webhook', 'signature mismatch');
        return json(req, { error: 'Invalid Stripe webhook signature.' }, 400);
      }
      const event = JSON.parse(rawBody) as {
        id?: string;
        type?: string;
        data?: { object?: { id?: string; metadata?: Record<string, string>; amount_total?: number } };
      };
      const eventId = cleanStr(event?.id, 120);
      const eventType = cleanStr(event?.type, 80);
      if (!eventId || !eventType) return json(req, { error: 'Malformed Stripe event payload.' }, 400);
      const seen = ((await getCollection('academy_webhook_events')) as Record<string, unknown>[]) || [];
      if (seen.some((e) => String(e.eventId) === eventId)) {
        return json(req, { ok: true, duplicate: true });
      }
      const nowIso = new Date().toISOString();
      await setCollection(
        'academy_webhook_events',
        [{ eventId, provider: 'stripe', eventType, processedAt: nowIso }, ...seen].slice(0, 500)
      );
      if (eventType === 'checkout.session.completed' || eventType === 'payment_intent.succeeded') {
        const obj = event.data?.object || {};
        const sessionId = cleanStr(obj.id, 120);
        const paymentRef = cleanStr(obj.metadata?.paymentReference || '', 40);
        const amountTotal = Math.max(0, Math.round(Number(obj.amount_total) || 0));
        const payments = ((await getCollection('academy_payments')) as Record<string, unknown>[]) || [];
        const pIdx = payments.findIndex(
          (p) =>
            (sessionId && String(p.stripeSessionId) === sessionId) ||
            (paymentRef && String(p.paymentReference) === paymentRef)
        );
        if (pIdx !== -1) {
          const p = payments[pIdx];
          const received = amountTotal > 0 ? amountTotal : Number(p.amountDuePence || 0);
          const deadlineMs = p.reservationDeadline ? Date.parse(String(p.reservationDeadline)) : NaN;
          const lateFlag = !Number.isNaN(deadlineMs) && Date.now() > deadlineMs;
          payments[pIdx] = {
            ...p,
            amountReceivedPence: received,
            paymentStatus: 'verified_paid',
            verificationStatus: 'verified',
            receivedDate: nowIso.slice(0, 10),
            latePaymentFlag: lateFlag,
            verifiedBy: 'stripe_webhook',
            verifiedAt: nowIso,
            updatedAt: nowIso,
          };
          await setCollection('academy_payments', payments);
          await appendAudit('stripe.webhook_paid', 'stripe', `${String(p.paymentReference)} · ${eventId}`);
        }
      }
      return json(req, { ok: true, eventId, eventType });
    }

    return json(req, { error: `Route not implemented on ignite-api: ${method} ${path}` }, 404);
  } catch (err) {
    console.error('[ignite-api] Error:', err);
    return json(req, { error: 'Server error while processing request.' }, 500);
  }
});
