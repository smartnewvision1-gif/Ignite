-- Ignite Driving Academy — Email & Password Accounts for staff. & book. Portals
-- Safe to run once in Supabase SQL Editor (idempotent, RLS locked to service_role Edge Function only).

CREATE TABLE IF NOT EXISTS public.portal_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  postcode TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'instructor', 'customer')),
  instructor_id TEXT,
  password_salt TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  password_iterations INTEGER NOT NULL DEFAULT 150000,
  gdpr_marketing BOOLEAN NOT NULL DEFAULT FALSE,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_portal_users_email ON public.portal_users (LOWER(email));
CREATE INDEX IF NOT EXISTS idx_portal_users_role ON public.portal_users (role);

CREATE TABLE IF NOT EXISTS public.portal_user_sessions (
  token_hash TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES public.portal_users(id) ON DELETE CASCADE,
  expires_at BIGINT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_portal_user_sessions_expires ON public.portal_user_sessions (expires_at);

-- Lock both tables down with RLS enabled and NO public anon policies.
-- Only the server-side `ignite-api` Edge Function (service_role) can read/write these tables.
ALTER TABLE public.portal_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.portal_user_sessions ENABLE ROW LEVEL SECURITY;

-- Store itemized subtotal and Stripe card processing fee (1.5% + 20p) on bookings
ALTER TABLE public.portal_bookings ADD COLUMN IF NOT EXISTS subtotal_pence INTEGER;
ALTER TABLE public.portal_bookings ADD COLUMN IF NOT EXISTS card_fee_pence INTEGER;
