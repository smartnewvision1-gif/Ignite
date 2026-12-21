import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { db, getCollection, getDatabasePath, saveCollection } from './db.ts';
import { INITIAL_SITE_SETTINGS } from '../src/data/seedData.ts';
import type {
  AuthUser,
  BackupSnapshotRecord,
  CmsRevisionRecord,
  LessonSlot,
  PaymentReminderRecord,
  PaymentReminderStage,
  ReceiptDispatchRecord,
  RefundRequestRecord,
  SiteSettings,
  UserRole,
} from '../src/types';

db.exec(`
  CREATE TABLE IF NOT EXISTS app_users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL,
    phone TEXT NOT NULL DEFAULT '',
    postcode TEXT NOT NULL DEFAULT '',
    password_salt TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'instructor', 'customer')),
    instructor_id TEXT,
    totp_secret TEXT,
    totp_enabled INTEGER NOT NULL DEFAULT 0,
    gdpr_marketing INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS user_sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
    mfa_verified INTEGER NOT NULL DEFAULT 0,
    expires_at INTEGER NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS cms_state (
    slug TEXT PRIMARY KEY,
    draft_json TEXT NOT NULL,
    published_json TEXT NOT NULL,
    published_version INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL,
    published_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS cms_revisions (
    id TEXT PRIMARY KEY,
    slug TEXT NOT NULL,
    version INTEGER NOT NULL,
    snapshot_json TEXT NOT NULL,
    note TEXT NOT NULL,
    published_by TEXT NOT NULL,
    published_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS refund_requests (
    id TEXT PRIMARY KEY,
    booking_id TEXT NOT NULL,
    user_email TEXT NOT NULL,
    request_type TEXT NOT NULL,
    reason TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending_review',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS backup_snapshots (
    id TEXT PRIMARY KEY,
    file_name TEXT NOT NULL,
    sha256 TEXT NOT NULL,
    bytes INTEGER NOT NULL,
    integrity_status TEXT NOT NULL,
    created_at TEXT NOT NULL,
    verified_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS receipt_dispatches (
    id TEXT PRIMARY KEY,
    booking_id TEXT NOT NULL,
    recipient_email TEXT NOT NULL,
    delivery_mode TEXT NOT NULL,
    subject TEXT NOT NULL,
    sent_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS payment_reminder_dispatches (
    id TEXT PRIMARY KEY,
    booking_id TEXT NOT NULL,
    recipient_email TEXT NOT NULL,
    stage TEXT NOT NULL,
    delivery_mode TEXT NOT NULL,
    subject TEXT NOT NULL,
    sent_at TEXT NOT NULL,
    UNIQUE(booking_id, stage)
  );
`);

function ensureSeedCms() {
  const existing = db.prepare("SELECT slug FROM cms_state WHERE slug = 'site_settings'").get();
  if (!existing) {
    const liveSettings = getCollection<SiteSettings>('settings', INITIAL_SITE_SETTINGS);
    const json = JSON.stringify(liveSettings);
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO cms_state (slug, draft_json, published_json, published_version, updated_at, published_at)
       VALUES ('site_settings', ?, ?, 1, ?, ?)`
    ).run(json, json, now, now);
    db.prepare(
      `INSERT INTO cms_revisions (id, slug, version, snapshot_json, note, published_by, published_at)
       VALUES (?, 'site_settings', 1, ?, 'Initial baseline published snapshot', 'System', ?)`
    ).run(`rev_${crypto.randomBytes(4).toString('hex')}`, json, now);
  }
}
ensureSeedCms();

export function hashPassword(password: string): { salt: string; hashHex: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const hashHex = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hashHex };
}

export function verifyPassword(password: string, salt: string, hashHex: string): boolean {
  const expected = Buffer.from(hashHex, 'hex');
  const derived = crypto.scryptSync(password, salt, 64);
  if (expected.length !== derived.length) return false;
  return crypto.timingSafeEqual(expected, derived);
}

export interface StoredAppUser extends AuthUser {
  passwordSalt: string;
  passwordHash: string;
  totpSecret: string | null;
  gdprMarketing: boolean;
  createdAt: string;
}

function mapUserRow(row: Record<string, unknown>, mfaVerified = false): StoredAppUser {
  return {
    id: String(row.id),
    email: String(row.email),
    fullName: String(row.full_name),
    phone: String(row.phone || ''),
    postcode: String(row.postcode || ''),
    role: String(row.role) as UserRole,
    instructorId: row.instructor_id ? String(row.instructor_id) : null,
    mfaEnabled: Boolean(Number(row.totp_enabled)),
    mfaVerified,
    passwordSalt: String(row.password_salt),
    passwordHash: String(row.password_hash),
    totpSecret: row.totp_secret ? String(row.totp_secret) : null,
    gdprMarketing: Boolean(Number(row.gdpr_marketing)),
    createdAt: String(row.created_at),
  };
}

export function countUsers(): number {
  const row = db.prepare('SELECT COUNT(*) AS cnt FROM app_users').get() as { cnt: number };
  return Number(row?.cnt || 0);
}

export function countOwnerUsers(): number {
  const row = db.prepare("SELECT COUNT(*) AS cnt FROM app_users WHERE role = 'owner'").get() as { cnt: number };
  return Number(row?.cnt || 0);
}

export function getUserByEmail(email: string): StoredAppUser | null {
  const row = db
    .prepare('SELECT * FROM app_users WHERE LOWER(email) = LOWER(?)')
    .get(email.trim()) as Record<string, unknown> | undefined;
  return row ? mapUserRow(row) : null;
}

export function getUserById(id: string): StoredAppUser | null {
  const row = db.prepare('SELECT * FROM app_users WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;
  return row ? mapUserRow(row) : null;
}

export function listUsers(): AuthUser[] {
  const rows = db.prepare('SELECT * FROM app_users ORDER BY created_at DESC').all() as Array<
    Record<string, unknown>
  >;
  return rows.map((r) => {
    const u = mapUserRow(r);
    return {
      id: u.id,
      email: u.email,
      fullName: u.fullName,
      phone: u.phone,
      postcode: u.postcode,
      role: u.role,
      instructorId: u.instructorId,
      mfaEnabled: u.mfaEnabled,
      mfaVerified: false,
    };
  });
}

export function createUser(opts: {
  email: string;
  fullName: string;
  phone?: string;
  postcode?: string;
  password: string;
  role: UserRole;
  instructorId?: string | null;
  gdprMarketing?: boolean;
}): AuthUser {
  const id = `usr_${crypto.randomBytes(6).toString('hex')}`;
  const { salt, hashHex } = hashPassword(opts.password);
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO app_users (
      id, email, full_name, phone, postcode, password_salt, password_hash,
      role, instructor_id, gdpr_marketing, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    opts.email.trim().toLowerCase(),
    opts.fullName.trim(),
    opts.phone?.trim() || '',
    opts.postcode?.trim().toUpperCase() || '',
    salt,
    hashHex,
    opts.role,
    opts.instructorId || null,
    opts.gdprMarketing ? 1 : 0,
    now
  );
  return {
    id,
    email: opts.email.trim().toLowerCase(),
    fullName: opts.fullName.trim(),
    phone: opts.phone?.trim() || '',
    postcode: opts.postcode?.trim().toUpperCase() || '',
    role: opts.role,
    instructorId: opts.instructorId || null,
    mfaEnabled: false,
    mfaVerified: true,
  };
}

export function updateUserRole(id: string, role: UserRole, instructorId: string | null): void {
  db.prepare('UPDATE app_users SET role = ?, instructor_id = ? WHERE id = ?').run(role, instructorId, id);
}

export function saveUserTotpSecret(userId: string, secret: string, enabled: boolean): void {
  db.prepare('UPDATE app_users SET totp_secret = ?, totp_enabled = ? WHERE id = ?').run(
    secret,
    enabled ? 1 : 0,
    userId
  );
}

export function createUserSession(
  userId: string,
  mfaVerified: boolean,
  ttlMs = 30 * 60 * 1000
): { token: string; expiresAt: number } {
  db.prepare('DELETE FROM user_sessions WHERE expires_at <= ?').run(Date.now());
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const expiresAt = Date.now() + ttlMs;
  db.prepare(
    'INSERT INTO user_sessions (token_hash, user_id, mfa_verified, expires_at, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(tokenHash, userId, mfaVerified ? 1 : 0, expiresAt, new Date().toISOString());
  return { token, expiresAt };
}

export function getUserSession(rawToken: string): { user: AuthUser; expiresAt: number } | null {
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  const row = db
    .prepare(
      `SELECT u.*, s.mfa_verified, s.expires_at
       FROM user_sessions s
       JOIN app_users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as Record<string, unknown> | undefined;
  if (!row) return null;
  const expiresAt = Number(row.expires_at);
  if (!Number.isFinite(expiresAt) || Date.now() > expiresAt) {
    db.prepare('DELETE FROM user_sessions WHERE token_hash = ?').run(tokenHash);
    return null;
  }
  const u = mapUserRow(row, Boolean(Number(row.mfa_verified)));
  return {
    expiresAt,
    user: {
      id: u.id,
      email: u.email,
      fullName: u.fullName,
      phone: u.phone,
      postcode: u.postcode,
      role: u.role,
      instructorId: u.instructorId,
      mfaEnabled: u.mfaEnabled,
      mfaVerified: u.mfaVerified,
    },
  };
}

export function markSessionMfaVerified(rawToken: string): void {
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  db.prepare('UPDATE user_sessions SET mfa_verified = 1 WHERE token_hash = ?').run(tokenHash);
}

export function deleteUserSession(rawToken: string): void {
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  db.prepare('DELETE FROM user_sessions WHERE token_hash = ?').run(tokenHash);
}

function mergeCmsSettings(raw: Partial<SiteSettings>): SiteSettings {
  const merged: SiteSettings = {
    ...INITIAL_SITE_SETTINGS,
    ...raw,
    socialLinks: {
      ...INITIAL_SITE_SETTINGS.socialLinks,
      ...(raw.socialLinks || {}),
    },
    offerToggles: {
      ...INITIAL_SITE_SETTINGS.offerToggles,
      ...(raw.offerToggles || {}),
    },
  };
  if (merged.googleReviewCount === 312) {
    merged.googleReviewCount = 91;
  }
  if (/10%|IGNITE10|STUDENT10|student block/i.test(merged.announcementText)) {
    merged.announcementText = INITIAL_SITE_SETTINGS.announcementText;
  }
  return merged;
}

// --- CMS Draft / Publish / Revision History ---
export function getCmsState(): {
  draft: SiteSettings;
  published: SiteSettings;
  publishedVersion: number;
  updatedAt: string;
  publishedAt: string;
  hasUnpublishedChanges: boolean;
} {
  ensureSeedCms();
  const row = db.prepare("SELECT * FROM cms_state WHERE slug = 'site_settings'").get() as Record<
    string,
    unknown
  >;
  const draft = mergeCmsSettings(JSON.parse(String(row.draft_json)) as Partial<SiteSettings>);
  const published = mergeCmsSettings(JSON.parse(String(row.published_json)) as Partial<SiteSettings>);
  return {
    draft,
    published,
    publishedVersion: Number(row.published_version),
    updatedAt: String(row.updated_at),
    publishedAt: String(row.published_at),
    hasUnpublishedChanges: JSON.stringify(draft) !== JSON.stringify(published),
  };
}

export function saveCmsDraft(draft: SiteSettings): void {
  ensureSeedCms();
  db.prepare("UPDATE cms_state SET draft_json = ?, updated_at = ? WHERE slug = 'site_settings'").run(
    JSON.stringify(draft),
    new Date().toISOString()
  );
}

export function syncPublishedSettings(next: SiteSettings): void {
  ensureSeedCms();
  const now = new Date().toISOString();
  const json = JSON.stringify(mergeCmsSettings(next));
  db.prepare(
    "UPDATE cms_state SET draft_json = ?, published_json = ?, updated_at = ?, published_at = ? WHERE slug = 'site_settings'"
  ).run(json, json, now, now);
}

export function publishCmsDraft(
  publishedBy: string,
  note: string,
  draftOverride?: SiteSettings
): { version: number; published: SiteSettings } {
  ensureSeedCms();
  const current = getCmsState();
  const nextSettings = draftOverride ?? current.draft;
  const nextVersion = current.publishedVersion + 1;
  const json = JSON.stringify(nextSettings);
  const now = new Date().toISOString();

  db.prepare(
    `UPDATE cms_state
     SET draft_json = ?, published_json = ?, published_version = ?, updated_at = ?, published_at = ?
     WHERE slug = 'site_settings'`
  ).run(json, json, nextVersion, now, now);

  db.prepare(
    `INSERT INTO cms_revisions (id, slug, version, snapshot_json, note, published_by, published_at)
     VALUES (?, 'site_settings', ?, ?, ?, ?, ?)`
  ).run(`rev_${crypto.randomBytes(4).toString('hex')}`, nextVersion, json, note, publishedBy, now);

  saveCollection('settings', nextSettings);
  return { version: nextVersion, published: nextSettings };
}

export function listCmsRevisions(limit = 20): CmsRevisionRecord[] {
  const rows = db
    .prepare("SELECT * FROM cms_revisions WHERE slug = 'site_settings' ORDER BY version DESC LIMIT ?")
    .all(limit) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    version: Number(r.version),
    note: String(r.note),
    publishedBy: String(r.published_by),
    publishedAt: String(r.published_at),
    snapshot: JSON.parse(String(r.snapshot_json)) as SiteSettings,
  }));
}

export function rollbackCmsToVersion(version: number, actor: string): { version: number; published: SiteSettings } | null {
  const row = db
    .prepare("SELECT * FROM cms_revisions WHERE slug = 'site_settings' AND version = ?")
    .get(version) as Record<string, unknown> | undefined;
  if (!row) return null;
  const snap = JSON.parse(String(row.snapshot_json)) as SiteSettings;
  return publishCmsDraft(actor, `Rolled back to v${version}`, snap);
}

// --- Europe/London Slot Overlap Validation ---
function parseTimeMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (Number.isFinite(h) ? h : 9) * 60 + (Number.isFinite(m) ? m : 0);
}

export function findDiaryConflict(
  instructorId: string,
  date: string,
  time: string,
  durationHours: number,
  excludeLessonId?: string
): LessonSlot | null {
  const lessons = getCollection<LessonSlot[]>('lessons', []);
  const reqStart = parseTimeMinutes(time);
  const reqEnd = reqStart + Math.round(durationHours * 60);

  for (const lesson of lessons) {
    if (excludeLessonId && lesson.id === excludeLessonId) continue;
    if (lesson.status === 'Cancelled') continue;
    if (lesson.instructorId !== instructorId || lesson.date !== date) continue;
    const start = parseTimeMinutes(lesson.time);
    const end = start + Math.round(lesson.durationHours * 60);
    if (reqStart < end && start < reqEnd) {
      return lesson;
    }
  }
  return null;
}

// --- Refund Requests & GDPR Export ---
export function insertRefundRequest(req: Omit<RefundRequestRecord, 'id' | 'status' | 'createdAt'>): RefundRequestRecord {
  const rec: RefundRequestRecord = {
    id: `ref_${crypto.randomBytes(5).toString('hex')}`,
    ...req,
    status: 'pending_review',
    createdAt: new Date().toISOString(),
  };
  db.prepare(
    `INSERT INTO refund_requests (id, booking_id, user_email, request_type, reason, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(rec.id, rec.bookingId, rec.userEmail, rec.requestType, rec.reason, rec.status, rec.createdAt);
  return rec;
}

export function listRefundRequests(email?: string): RefundRequestRecord[] {
  const rows = email
    ? (db
        .prepare('SELECT * FROM refund_requests WHERE LOWER(user_email) = LOWER(?) ORDER BY created_at DESC')
        .all(email) as Array<Record<string, unknown>>)
    : (db.prepare('SELECT * FROM refund_requests ORDER BY created_at DESC LIMIT 100').all() as Array<
        Record<string, unknown>
      >);

  return rows.map((r) => ({
    id: String(r.id),
    bookingId: String(r.booking_id),
    userEmail: String(r.user_email),
    requestType: String(r.request_type) as RefundRequestRecord['requestType'],
    reason: String(r.reason),
    status: String(r.status) as RefundRequestRecord['status'],
    createdAt: String(r.created_at),
  }));
}

export function updateRefundRequestStatus(id: string, status: RefundRequestRecord['status']): void {
  db.prepare('UPDATE refund_requests SET status = ? WHERE id = ?').run(status, id);
}

export function insertReceiptDispatch(
  rec: Omit<ReceiptDispatchRecord, 'id' | 'sentAt'>
): ReceiptDispatchRecord {
  const entry: ReceiptDispatchRecord = {
    id: `rcpt_${crypto.randomBytes(5).toString('hex')}`,
    ...rec,
    sentAt: new Date().toISOString(),
  };
  db.prepare(
    `INSERT INTO receipt_dispatches (id, booking_id, recipient_email, delivery_mode, subject, sent_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(entry.id, entry.bookingId, entry.recipientEmail, entry.deliveryMode, entry.subject, entry.sentAt);
  return entry;
}

export function listReceiptDispatches(email: string): ReceiptDispatchRecord[] {
  const rows = db
    .prepare('SELECT * FROM receipt_dispatches WHERE LOWER(recipient_email) = LOWER(?) ORDER BY sent_at DESC LIMIT 100')
    .all(email) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    bookingId: String(r.booking_id),
    recipientEmail: String(r.recipient_email),
    deliveryMode: String(r.delivery_mode) as ReceiptDispatchRecord['deliveryMode'],
    subject: String(r.subject),
    sentAt: String(r.sent_at),
  }));
}

export function hasPaymentReminderSent(bookingId: string, stage: PaymentReminderStage): boolean {
  const row = db
    .prepare('SELECT id FROM payment_reminder_dispatches WHERE booking_id = ? AND stage = ?')
    .get(bookingId, stage) as { id: string } | undefined;
  return Boolean(row);
}

export function insertPaymentReminder(
  rec: Omit<PaymentReminderRecord, 'id' | 'sentAt'>
): PaymentReminderRecord {
  const entry: PaymentReminderRecord = {
    id: `rem_${crypto.randomBytes(5).toString('hex')}`,
    ...rec,
    sentAt: new Date().toISOString(),
  };
  db.prepare(
    `INSERT OR IGNORE INTO payment_reminder_dispatches
     (id, booking_id, recipient_email, stage, delivery_mode, subject, sent_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    entry.id,
    entry.bookingId,
    entry.recipientEmail,
    entry.stage,
    entry.deliveryMode,
    entry.subject,
    entry.sentAt
  );
  return entry;
}

export function listPaymentReminders(limit = 100): PaymentReminderRecord[] {
  const rows = db
    .prepare('SELECT * FROM payment_reminder_dispatches ORDER BY sent_at DESC LIMIT ?')
    .all(limit) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    bookingId: String(r.booking_id),
    recipientEmail: String(r.recipient_email),
    stage: String(r.stage) as PaymentReminderStage,
    deliveryMode: String(r.delivery_mode) as PaymentReminderRecord['deliveryMode'],
    subject: String(r.subject),
    sentAt: String(r.sent_at),
  }));
}

// --- Verified SQLite Backup Snapshot & Integrity Drill ---
export function createVerifiedBackupSnapshot(): BackupSnapshotRecord {
  const dbPath = getDatabasePath();
  const backupDir = path.join(path.dirname(dbPath), 'backups');
  fs.mkdirSync(backupDir, { recursive: true });

  const id = `bkp_${Date.now()}`;
  const fileName = `ignite-backup-${new Date().toISOString().replace(/[:.]/g, '-')}.db`;
  const targetPath = path.join(backupDir, fileName);

  // SQLite consistent online backup via VACUUM INTO
  const escaped = targetPath.replace(/'/g, "''");
  db.exec(`VACUUM INTO '${escaped}'`);

  // Verify restore integrity by opening snapshot in read-only mode & running PRAGMA integrity_check
  let integrityStatus: 'verified' | 'failed' = 'failed';
  const verifyConn = new DatabaseSync(targetPath, { readOnly: true });
  try {
    const res = verifyConn.prepare('PRAGMA integrity_check').get() as { integrity_check?: string };
    if (res?.integrity_check === 'ok') integrityStatus = 'verified';
  } finally {
    verifyConn.close();
  }

  const fileBuf = fs.readFileSync(targetPath);
  const sha256 = crypto.createHash('sha256').update(fileBuf).digest('hex');
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO backup_snapshots (id, file_name, sha256, bytes, integrity_status, created_at, verified_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(id, fileName, sha256, fileBuf.byteLength, integrityStatus, now, now);

  return {
    id,
    fileName,
    sha256,
    bytes: fileBuf.byteLength,
    integrityStatus,
    createdAt: now,
    verifiedAt: now,
  };
}

export function listBackupSnapshots(limit = 15): BackupSnapshotRecord[] {
  const rows = db
    .prepare('SELECT * FROM backup_snapshots ORDER BY created_at DESC LIMIT ?')
    .all(limit) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    fileName: String(r.file_name),
    sha256: String(r.sha256),
    bytes: Number(r.bytes),
    integrityStatus: String(r.integrity_status) as 'verified' | 'failed',
    createdAt: String(r.created_at),
    verifiedAt: String(r.verified_at),
  }));
}
