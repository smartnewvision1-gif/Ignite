-- Ignite Driving Academy — Free Supabase Backend Tables for Multi-Portal API
-- Safe to run once in Supabase SQL Editor (idempotent, RLS locked to service_role Edge Function only).

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Staff PIN authentication (salted PBKDF2-SHA256 hash stored server-side only)
CREATE TABLE IF NOT EXISTS public.staff_auth (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  salt TEXT NOT NULL,
  hash_hex TEXT NOT NULL,
  iterations INTEGER NOT NULL DEFAULT 150000,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Active staff sessions (SHA-256 token hash only — raw bearer tokens are never stored)
CREATE TABLE IF NOT EXISTS public.staff_sessions (
  token_hash TEXT PRIMARY KEY,
  expires_at BIGINT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_staff_sessions_expires ON public.staff_sessions (expires_at);

-- 3. Brute-force PIN lockout tracking (5 failed attempts => 15-minute lockout)
CREATE TABLE IF NOT EXISTS public.login_failures (
  ip TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 0,
  locked_until BIGINT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Persistent portal workspace collections (settings, instructors, students, lessons, finances, etc.)
CREATE TABLE IF NOT EXISTS public.workspace_collections (
  collection TEXT PRIMARY KEY,
  json_value JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Key/value app flags (e.g. promo_live)
CREATE TABLE IF NOT EXISTS public.app_flags (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Portal booking records (mirrors Express ServerBooking shape)
CREATE TABLE IF NOT EXISTS public.portal_bookings (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT NOT NULL,
  postcode TEXT NOT NULL,
  pickup_address TEXT NOT NULL DEFAULT '',
  transmission TEXT NOT NULL DEFAULT 'Manual',
  package_id TEXT NOT NULL,
  package_label TEXT NOT NULL,
  hours NUMERIC(6,2) NOT NULL DEFAULT 0,
  lesson_date TEXT NOT NULL DEFAULT '',
  lesson_time TEXT NOT NULL DEFAULT '',
  instructor_id TEXT NOT NULL DEFAULT '',
  travel_estimated_minutes INTEGER,
  travel_buffer_minutes INTEGER,
  travel_source TEXT,
  student BOOLEAN NOT NULL DEFAULT FALSE,
  student_verified BOOLEAN NOT NULL DEFAULT FALSE,
  amount_pence INTEGER NOT NULL DEFAULT 0,
  discount_pence INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending',
  payment_method TEXT NOT NULL DEFAULT 'bank_or_direct',
  stripe_session TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_portal_bookings_created ON public.portal_bookings (created_at DESC);

-- 7. Enquiries submitted via Contact form
CREATE TABLE IF NOT EXISTS public.portal_enquiries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  postcode TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Security & admin audit log
CREATE TABLE IF NOT EXISTS public.portal_audit_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  action TEXT NOT NULL,
  actor TEXT NOT NULL,
  ref TEXT NOT NULL,
  at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_portal_audit_log_at ON public.portal_audit_log (at DESC);

-- 9. Lock ALL tables down with RLS enabled and NO public anon policies.
-- Only the server-side `ignite-api` Edge Function (service_role) can read/write these tables.
ALTER TABLE public.staff_auth ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.login_failures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_collections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_flags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.portal_bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.portal_enquiries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.portal_audit_log ENABLE ROW LEVEL SECURITY;

-- Default promo flag (student discount OFF until explicitly enabled by owner)
INSERT INTO public.app_flags (key, value)
VALUES ('promo_live', 'false')
ON CONFLICT (key) DO NOTHING;

-- Default scheduling policy (strict rolling 7-day booking rule, 09:00-19:00 Europe/London)
INSERT INTO public.workspace_collections (collection, json_value)
VALUES (
  'scheduling_config',
  '{
    "earliestStartTime": "09:00",
    "latestFinishTime": "19:00",
    "advanceNoticeDays": 7,
    "autoReleaseShortNoticeEmptySlots": false,
    "blockedDates": [],
    "slotOverrides": []
  }'::jsonb
)
ON CONFLICT (collection) DO NOTHING;
