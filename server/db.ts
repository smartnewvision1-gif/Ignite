import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  INITIAL_DEVICES,
  INITIAL_DVLA_CANDIDATES,
  INITIAL_FINANCES,
  INITIAL_GOOGLE_REVIEWS,
  INITIAL_INSTRUCTORS,
  INITIAL_LESSONS,
  INITIAL_NOTIFICATION_RULES,
  INITIAL_NOTIFICATIONS,
  INITIAL_SECURITY_CHECKLIST,
  INITIAL_SITE_SETTINGS,
  INITIAL_STUDENTS,
} from '../src/data/seedData.ts';
import { mergeDeduplicatedReviews } from '../src/lib/reviewsParser.ts';
import type {
  DeviceSubscription,
  DvlaCandidate,
  FinancialEntry,
  GoogleReviewItem,
  Instructor,
  LessonSlot,
  NotificationItem,
  NotificationRule,
  SecurityChecklistItem,
  SiteSettings,
  Student,
} from '../src/types';

export interface StoredPinHash {
  salt: string;
  hashHex: string;
}

export type BookingStatus = 'pending' | 'paid' | 'confirmed' | 'cancelled' | 'completed';

export interface ServerBooking {
  id: string;
  name: string;
  phone: string;
  email: string;
  postcode: string;
  pickupAddress?: string;
  transmission: string;
  packageId: string;
  packageLabel: string;
  hours: number;
  lessonDate: string;
  lessonTime?: string;
  instructorId?: string;
  travelEstimatedMinutes?: number;
  travelBufferMinutes?: number;
  travelSource?: string;
  student: boolean;
  studentVerified: boolean;
  amountPence: number;
  discountPence: number;
  subtotalPence?: number;
  cardFeePence?: number;
  status: BookingStatus;
  paymentMethod: 'stripe_checkout' | 'bank_or_direct';
  stripeSession: string;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  action: string;
  actor: string;
  ref: string;
  at: string;
}

export type WorkspaceCollectionKey =
  | 'settings'
  | 'instructors'
  | 'students'
  | 'lessons'
  | 'finances'
  | 'dvlaCandidates'
  | 'reviews'
  | 'notificationRules'
  | 'devices'
  | 'notifications'
  | 'checklist'
  | 'scheduling_config';

const configuredDbPath = process.env.DATABASE_PATH?.trim() || path.join('data', 'ignite.db');
const resolvedDbPath = path.isAbsolute(configuredDbPath)
  ? configuredDbPath
  : path.resolve(process.cwd(), configuredDbPath);

fs.mkdirSync(path.dirname(resolvedDbPath), { recursive: true });

export const db = new DatabaseSync(resolvedDbPath);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = NORMAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS staff_auth (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    salt TEXT NOT NULL,
    hash_hex TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS staff_sessions (
    token_hash TEXT PRIMARY KEY,
    expires_at INTEGER NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS login_failures (
    ip TEXT PRIMARY KEY,
    count INTEGER NOT NULL,
    locked_until INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS bookings (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    email TEXT NOT NULL,
    postcode TEXT NOT NULL,
    transmission TEXT NOT NULL,
    package_id TEXT NOT NULL,
    package_label TEXT NOT NULL,
    hours REAL NOT NULL,
    lesson_date TEXT NOT NULL,
    student INTEGER NOT NULL DEFAULT 0,
    student_verified INTEGER NOT NULL DEFAULT 0,
    amount_pence INTEGER NOT NULL,
    discount_pence INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL,
    payment_method TEXT NOT NULL,
    stripe_session TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_bookings_created_at ON bookings (created_at DESC);

  CREATE TABLE IF NOT EXISTS processed_events (
    event_id TEXT PRIMARY KEY,
    processed_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS audit_log (
    id TEXT PRIMARY KEY,
    action TEXT NOT NULL,
    actor TEXT NOT NULL,
    ref TEXT NOT NULL,
    at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_audit_log_at ON audit_log (at DESC);

  CREATE TABLE IF NOT EXISTS app_flags (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS workspace_collections (
    collection TEXT PRIMARY KEY,
    json_value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
`);

function ensureBookingSchedulingColumns(): void {
  const existingCols = new Set(
    (db.prepare('PRAGMA table_info(bookings)').all() as Array<{ name: string }>).map((c) => c.name)
  );
  const additions: Array<[string, string]> = [
    ['pickup_address', "TEXT NOT NULL DEFAULT ''"],
    ['lesson_time', "TEXT NOT NULL DEFAULT ''"],
    ['instructor_id', "TEXT NOT NULL DEFAULT ''"],
    ['travel_estimated_minutes', 'INTEGER'],
    ['travel_buffer_minutes', 'INTEGER'],
    ['travel_source', 'TEXT'],
    ['subtotal_pence', 'INTEGER'],
    ['card_fee_pence', 'INTEGER'],
  ];
  for (const [col, def] of additions) {
    if (!existingCols.has(col)) {
      db.exec(`ALTER TABLE bookings ADD COLUMN ${col} ${def}`);
    }
  }
}

ensureBookingSchedulingColumns();

function seedDefaults() {
  const now = new Date().toISOString();
  const insertCollection = db.prepare(
    'INSERT OR IGNORE INTO workspace_collections (collection, json_value, updated_at) VALUES (?, ?, ?)'
  );
  const initialEntries: Array<[WorkspaceCollectionKey, unknown]> = [
    ['settings', INITIAL_SITE_SETTINGS],
    ['instructors', INITIAL_INSTRUCTORS],
    ['students', INITIAL_STUDENTS],
    ['lessons', INITIAL_LESSONS],
    ['finances', INITIAL_FINANCES],
    ['dvlaCandidates', INITIAL_DVLA_CANDIDATES],
    ['reviews', INITIAL_GOOGLE_REVIEWS],
    ['notificationRules', INITIAL_NOTIFICATION_RULES],
    ['devices', INITIAL_DEVICES],
    ['notifications', INITIAL_NOTIFICATIONS],
    ['checklist', INITIAL_SECURITY_CHECKLIST],
  ];
  for (const [key, val] of initialEntries) {
    insertCollection.run(key, JSON.stringify(val), now);
  }
  const existingReviewsRow = db
    .prepare("SELECT json_value FROM workspace_collections WHERE collection = 'reviews'")
    .get() as { json_value: string } | undefined;
  if (existingReviewsRow) {
    try {
      const parsedExisting = JSON.parse(existingReviewsRow.json_value);
      if (Array.isArray(parsedExisting)) {
        let rebrandedExisting = false;
        const normalizedExisting = (parsedExisting as GoogleReviewItem[]).map((rev) => {
          const nextComment = (rev.comment || '').replace(/Lucky\s*Driving\s*School(?:\s+Coventry)?/gi, 'Ignite Driving Academy');
          const nextReply = rev.instructorReply
            ? rev.instructorReply.replace(/Lucky\s*Driving\s*School(?:\s+Coventry)?/gi, 'Ignite Driving Academy')
            : undefined;
          const nextSource = (rev.sourceLabel || '').includes('Lucky Driving School')
            ? 'Google Business Profile · Ignite Driving Academy'
            : rev.sourceLabel;
          if (
            nextComment !== rev.comment ||
            nextReply !== rev.instructorReply ||
            nextSource !== rev.sourceLabel
          ) {
            rebrandedExisting = true;
          }
          return {
            ...rev,
            comment: nextComment,
            ...(nextReply ? { instructorReply: nextReply } : {}),
            sourceLabel: nextSource,
          };
        });
        const { merged, addedCount } = mergeDeduplicatedReviews(
          normalizedExisting,
          INITIAL_GOOGLE_REVIEWS
        );
        if (rebrandedExisting || parsedExisting.length === 0 || addedCount > 0 || merged.length !== parsedExisting.length) {
          db.prepare(
            "UPDATE workspace_collections SET json_value = ?, updated_at = ? WHERE collection = 'reviews'"
          ).run(JSON.stringify(merged), now);
        }
      }
    } catch {
      db.prepare(
        "UPDATE workspace_collections SET json_value = ?, updated_at = ? WHERE collection = 'reviews'"
      ).run(JSON.stringify(INITIAL_GOOGLE_REVIEWS), now);
    }
  }
  db.prepare('INSERT OR IGNORE INTO app_flags (key, value, updated_at) VALUES (?, ?, ?)').run(
    'promo_live',
    '1',
    now
  );
}

seedDefaults();

export function getDatabasePath(): string {
  return resolvedDbPath;
}

// --- Auth & Sessions ---
export function getClaimedPinHash(): StoredPinHash | null {
  const row = db.prepare('SELECT salt, hash_hex FROM staff_auth WHERE id = 1').get() as
    | { salt: string; hash_hex: string }
    | undefined;
  if (!row) return null;
  return { salt: row.salt, hashHex: row.hash_hex };
}

export function saveClaimedPinHash(pinHash: StoredPinHash): void {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO staff_auth (id, salt, hash_hex, updated_at)
     VALUES (1, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET salt = excluded.salt, hash_hex = excluded.hash_hex, updated_at = excluded.updated_at`
  ).run(pinHash.salt, pinHash.hashHex, now);
}

export function purgeExpiredSessions(now = Date.now()): void {
  db.prepare('DELETE FROM staff_sessions WHERE expires_at <= ?').run(now);
}

export function insertStaffSession(tokenHash: string, expiresAt: number): void {
  purgeExpiredSessions();
  db.prepare('INSERT INTO staff_sessions (token_hash, expires_at, created_at) VALUES (?, ?, ?)').run(
    tokenHash,
    expiresAt,
    new Date().toISOString()
  );
}

export function getStaffSessionExpiry(tokenHash: string): number | null {
  const row = db
    .prepare('SELECT expires_at FROM staff_sessions WHERE token_hash = ?')
    .get(tokenHash) as { expires_at: number } | undefined;
  return row ? Number(row.expires_at) : null;
}

export function deleteStaffSession(tokenHash: string): void {
  db.prepare('DELETE FROM staff_sessions WHERE token_hash = ?').run(tokenHash);
}

export function countActiveSessions(): number {
  purgeExpiredSessions();
  const row = db.prepare('SELECT COUNT(*) AS cnt FROM staff_sessions').get() as { cnt: number };
  return Number(row?.cnt || 0);
}

export function getLoginFailure(ip: string): { count: number; lockedUntil: number } | null {
  const row = db
    .prepare('SELECT count, locked_until FROM login_failures WHERE ip = ?')
    .get(ip) as { count: number; locked_until: number } | undefined;
  if (!row) return null;
  return { count: Number(row.count), lockedUntil: Number(row.locked_until) };
}

export function upsertLoginFailure(ip: string, count: number, lockedUntil: number): void {
  db.prepare(
    `INSERT INTO login_failures (ip, count, locked_until)
     VALUES (?, ?, ?)
     ON CONFLICT(ip) DO UPDATE SET count = excluded.count, locked_until = excluded.locked_until`
  ).run(ip, count, lockedUntil);
}

export function clearLoginFailure(ip: string): void {
  db.prepare('DELETE FROM login_failures WHERE ip = ?').run(ip);
}

// --- Bookings ---
function mapBookingRow(row: Record<string, unknown>): ServerBooking {
  return {
    id: String(row.id),
    name: String(row.name),
    phone: String(row.phone),
    email: String(row.email),
    postcode: String(row.postcode),
    ...(row.pickup_address ? { pickupAddress: String(row.pickup_address) } : {}),
    transmission: String(row.transmission),
    packageId: String(row.package_id),
    packageLabel: String(row.package_label),
    hours: Number(row.hours),
    lessonDate: String(row.lesson_date),
    ...(row.lesson_time ? { lessonTime: String(row.lesson_time) } : {}),
    ...(row.instructor_id ? { instructorId: String(row.instructor_id) } : {}),
    ...(row.travel_estimated_minutes != null ? { travelEstimatedMinutes: Number(row.travel_estimated_minutes) } : {}),
    ...(row.travel_buffer_minutes != null ? { travelBufferMinutes: Number(row.travel_buffer_minutes) } : {}),
    ...(row.travel_source ? { travelSource: String(row.travel_source) } : {}),
    student: Boolean(Number(row.student)),
    studentVerified: Boolean(Number(row.student_verified)),
    amountPence: Number(row.amount_pence),
    discountPence: Number(row.discount_pence),
    ...(row.subtotal_pence != null ? { subtotalPence: Number(row.subtotal_pence) } : {}),
    ...(row.card_fee_pence != null ? { cardFeePence: Number(row.card_fee_pence) } : {}),
    status: String(row.status) as BookingStatus,
    paymentMethod: String(row.payment_method) as ServerBooking['paymentMethod'],
    stripeSession: String(row.stripe_session),
    createdAt: String(row.created_at),
  };
}

export function insertBooking(b: ServerBooking): void {
  db.prepare(
    `INSERT INTO bookings (
      id, name, phone, email, postcode, pickup_address, transmission, package_id, package_label,
      hours, lesson_date, lesson_time, instructor_id, travel_estimated_minutes, travel_buffer_minutes, travel_source,
      student, student_verified, amount_pence, discount_pence, subtotal_pence, card_fee_pence, status, payment_method, stripe_session, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    b.id,
    b.name,
    b.phone,
    b.email,
    b.postcode,
    b.pickupAddress || '',
    b.transmission,
    b.packageId,
    b.packageLabel,
    b.hours,
    b.lessonDate,
    b.lessonTime || '',
    b.instructorId || '',
    b.travelEstimatedMinutes ?? null,
    b.travelBufferMinutes ?? null,
    b.travelSource || null,
    b.student ? 1 : 0,
    b.studentVerified ? 1 : 0,
    b.amountPence,
    b.discountPence,
    b.subtotalPence ?? null,
    b.cardFeePence ?? null,
    b.status,
    b.paymentMethod,
    b.stripeSession,
    b.createdAt
  );
}

export function getBookingById(id: string): ServerBooking | null {
  const row = db.prepare('SELECT * FROM bookings WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;
  return row ? mapBookingRow(row) : null;
}

export function listBookings(limit = 200): ServerBooking[] {
  const rows = db
    .prepare('SELECT * FROM bookings ORDER BY created_at DESC LIMIT ?')
    .all(limit) as Array<Record<string, unknown>>;
  return rows.map(mapBookingRow);
}

export function updateBookingStatus(id: string, status: BookingStatus): ServerBooking | null {
  const res = db.prepare('UPDATE bookings SET status = ? WHERE id = ?').run(status, id);
  if (Number(res.changes) === 0) return null;
  return getBookingById(id);
}

export function updateBookingStripeSession(id: string, stripeSession: string): void {
  db.prepare('UPDATE bookings SET stripe_session = ?, payment_method = ? WHERE id = ?').run(
    stripeSession,
    'stripe_checkout',
    id
  );
}

export function verifyStudentBooking(id: string, nextAmountPence: number, discountPence: number): ServerBooking | null {
  const res = db
    .prepare(
      'UPDATE bookings SET student = 1, student_verified = 1, amount_pence = ?, discount_pence = ? WHERE id = ?'
    )
    .run(nextAmountPence, discountPence, id);
  if (Number(res.changes) === 0) return null;
  return getBookingById(id);
}

export function countBookings(): number {
  const row = db.prepare('SELECT COUNT(*) AS cnt FROM bookings').get() as { cnt: number };
  return Number(row?.cnt || 0);
}

// --- Processed Webhook Events & Audit ---
export function hasProcessedEvent(eventId: string): boolean {
  const row = db
    .prepare('SELECT event_id FROM processed_events WHERE event_id = ?')
    .get(eventId) as { event_id: string } | undefined;
  return Boolean(row);
}

export function recordProcessedEvent(eventId: string): void {
  db.prepare('INSERT OR IGNORE INTO processed_events (event_id, processed_at) VALUES (?, ?)').run(
    eventId,
    new Date().toISOString()
  );
}

export function deleteProcessedEvent(eventId: string): void {
  db.prepare('DELETE FROM processed_events WHERE event_id = ?').run(eventId);
}

export function countProcessedEvents(): number {
  const row = db.prepare('SELECT COUNT(*) AS cnt FROM processed_events').get() as { cnt: number };
  return Number(row?.cnt || 0);
}

export function insertAuditLog(entry: AuditLogEntry): void {
  db.prepare('INSERT INTO audit_log (id, action, actor, ref, at) VALUES (?, ?, ?, ?, ?)').run(
    entry.id,
    entry.action,
    entry.actor,
    entry.ref,
    entry.at
  );
}

export function listAuditLog(limit = 30): AuditLogEntry[] {
  const rows = db
    .prepare('SELECT id, action, actor, ref, at FROM audit_log ORDER BY at DESC LIMIT ?')
    .all(limit) as Array<{ id: string; action: string; actor: string; ref: string; at: string }>;
  return rows;
}

export function countAuditLog(): number {
  const row = db.prepare('SELECT COUNT(*) AS cnt FROM audit_log').get() as { cnt: number };
  return Number(row?.cnt || 0);
}

// --- App Flags & Workspace Collections ---
export function getPromoLive(): boolean {
  const row = db.prepare("SELECT value FROM app_flags WHERE key = 'promo_live'").get() as
    | { value: string }
    | undefined;
  return row ? row.value === '1' : true;
}

export function setPromoLive(live: boolean): void {
  db.prepare(
    `INSERT INTO app_flags (key, value, updated_at)
     VALUES ('promo_live', ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  ).run(live ? '1' : '0', new Date().toISOString());
}

export function normalizeSiteSettingsRecord(raw: Partial<SiteSettings> | null | undefined): SiteSettings {
  const merged: SiteSettings = {
    ...INITIAL_SITE_SETTINGS,
    ...(raw || {}),
    socialLinks: {
      ...INITIAL_SITE_SETTINGS.socialLinks,
      ...(raw?.socialLinks || {}),
    },
    offerToggles: {
      ...INITIAL_SITE_SETTINGS.offerToggles,
      ...(raw?.offerToggles || {}),
    },
  };
  if (merged.googleReviewCount === 312) {
    merged.googleReviewCount = 91;
  }
  if (/10%|IGNITE10|STUDENT10|student block/i.test(merged.announcementText)) {
    merged.announcementText = INITIAL_SITE_SETTINGS.announcementText;
  }
  merged.businessEmail =
    (raw?.businessEmail ?? INITIAL_SITE_SETTINGS.businessEmail ?? 'ignitedrivingacademyy@gmail.com')
      .trim()
      .slice(0, 160) || 'ignitedrivingacademyy@gmail.com';
  merged.bankTransferEnabled = Boolean(raw?.bankTransferEnabled);
  merged.autoSendBankDetailsOnConfirm = raw?.autoSendBankDetailsOnConfirm !== false;
  merged.bankName = (raw?.bankName ?? '').trim().slice(0, 100);
  merged.bankAccountName = (raw?.bankAccountName ?? '').trim().slice(0, 120);
  merged.bankSortCode = (raw?.bankSortCode ?? '').trim().slice(0, 20);
  merged.bankAccountNumber = (raw?.bankAccountNumber ?? '').trim().slice(0, 20);
  merged.bankReferenceHint =
    (raw?.bankReferenceHint ?? INITIAL_SITE_SETTINGS.bankReferenceHint ?? 'Your Booking ID + Surname')
      .trim()
      .slice(0, 120) || 'Your Booking ID + Surname';
  return merged;
}

export function normalizeInstructorList(list: Instructor[]): Instructor[] {
  return list.map((inst) => {
    const seed = INITIAL_INSTRUCTORS.find((s) => s.id === inst.id);
    return {
      ...seed,
      ...inst,
      status: inst.status ?? seed?.status ?? 'Active',
      franchiseModel:
        inst.franchiseModel ?? seed?.franchiseModel ?? (inst.id === 'inst-1' ? 'Independent' : 'Weekly Flat'),
      franchiseFeeWeekly:
        inst.franchiseFeeWeekly ?? seed?.franchiseFeeWeekly ?? (inst.id === 'inst-1' ? 0 : 125),
      commissionPct: inst.commissionPct ?? seed?.commissionPct ?? 0,
      weeksBilled: inst.weeksBilled ?? seed?.weeksBilled ?? 4,
      franchisePaidGbp: inst.franchisePaidGbp ?? seed?.franchisePaidGbp ?? 0,
      franchiseStatus:
        inst.franchiseStatus ?? seed?.franchiseStatus ?? (inst.id === 'inst-1' ? 'Exempt (Owner)' : 'Due'),
      carOwnership: inst.carOwnership ?? seed?.carOwnership ?? 'Academy Dual-Control',
      adiExpiryDate: inst.adiExpiryDate ?? seed?.adiExpiryDate ?? '2028-06-30',
      dbsChecked: inst.dbsChecked ?? seed?.dbsChecked ?? true,
    };
  });
}

export function getCollection<T>(key: WorkspaceCollectionKey, fallback: T): T {
  const row = db
    .prepare('SELECT json_value FROM workspace_collections WHERE collection = ?')
    .get(key) as { json_value: string } | undefined;
  if (!row) return fallback;
  try {
    const parsed = JSON.parse(row.json_value) as T;
    if (key === 'settings') {
      return normalizeSiteSettingsRecord(parsed as unknown as Partial<SiteSettings>) as unknown as T;
    }
    if (key === 'instructors' && Array.isArray(parsed)) {
      return normalizeInstructorList(parsed as unknown as Instructor[]) as unknown as T;
    }
    return parsed;
  } catch {
    return fallback;
  }
}

export function saveCollection<T>(key: WorkspaceCollectionKey, value: T): void {
  db.prepare(
    `INSERT INTO workspace_collections (collection, json_value, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(collection) DO UPDATE SET json_value = excluded.json_value, updated_at = excluded.updated_at`
  ).run(key, JSON.stringify(value), new Date().toISOString());
}

export interface FullWorkspacePayload {
  settings: SiteSettings;
  instructors: Instructor[];
  students: Student[];
  lessons: LessonSlot[];
  finances: FinancialEntry[];
  dvlaCandidates: DvlaCandidate[];
  reviews: GoogleReviewItem[];
  notificationRules: NotificationRule[];
  devices: DeviceSubscription[];
  notifications: NotificationItem[];
  checklist: SecurityChecklistItem[];
  bookings: ServerBooking[];
  promoLive: boolean;
}

export function getFullWorkspaceData(): FullWorkspacePayload {
  return {
    settings: getCollection<SiteSettings>('settings', INITIAL_SITE_SETTINGS),
    instructors: getCollection<Instructor[]>('instructors', INITIAL_INSTRUCTORS),
    students: getCollection<Student[]>('students', INITIAL_STUDENTS),
    lessons: getCollection<LessonSlot[]>('lessons', INITIAL_LESSONS),
    finances: getCollection<FinancialEntry[]>('finances', INITIAL_FINANCES),
    dvlaCandidates: getCollection<DvlaCandidate[]>('dvlaCandidates', INITIAL_DVLA_CANDIDATES),
    reviews: getCollection<GoogleReviewItem[]>('reviews', INITIAL_GOOGLE_REVIEWS),
    notificationRules: getCollection<NotificationRule[]>(
      'notificationRules',
      INITIAL_NOTIFICATION_RULES
    ),
    devices: getCollection<DeviceSubscription[]>('devices', INITIAL_DEVICES),
    notifications: getCollection<NotificationItem[]>('notifications', INITIAL_NOTIFICATIONS),
    checklist: getCollection<SecurityChecklistItem[]>('checklist', INITIAL_SECURITY_CHECKLIST),
    bookings: listBookings(),
    promoLive: getPromoLive(),
  };
}
