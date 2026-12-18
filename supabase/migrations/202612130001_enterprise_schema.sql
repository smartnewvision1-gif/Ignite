-- Ignite Driving Academy — Enterprise PostgreSQL & RLS Schema
-- Target: Supabase PostgreSQL 15+ (Europe/London operations)

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- 1. Roles Enum & Profiles
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ignite_role') THEN
    CREATE TYPE public.ignite_role AS ENUM ('owner', 'admin', 'instructor', 'customer');
  END IF;
END$$;

CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  phone TEXT,
  postcode TEXT,
  mfa_enforced BOOLEAN NOT NULL DEFAULT FALSE,
  gdpr_marketing_opt_in BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.user_roles (
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role public.ignite_role NOT NULL,
  assigned_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, role)
);

-- 2. Instructors & Learners
CREATE TABLE IF NOT EXISTS public.instructors (
  id TEXT PRIMARY KEY,
  user_id UUID UNIQUE REFERENCES public.profiles(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  adi_badge TEXT NOT NULL,
  grade TEXT NOT NULL,
  zones TEXT NOT NULL,
  transmission TEXT NOT NULL,
  vehicle TEXT NOT NULL,
  vehicle_reg TEXT NOT NULL,
  hourly_rate_pence INTEGER NOT NULL DEFAULT 3400,
  pass_rate NUMERIC(5,2) NOT NULL DEFAULT 90.0,
  rating NUMERIC(3,2) NOT NULL DEFAULT 5.0,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.learners (
  id TEXT PRIMARY KEY,
  user_id UUID UNIQUE REFERENCES public.profiles(id) ON DELETE SET NULL,
  instructor_id TEXT NOT NULL REFERENCES public.instructors(id) ON DELETE RESTRICT,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL,
  postcode TEXT NOT NULL CHECK (postcode ~* '^CV[1-6]\s*\d[A-Z]{2}$'),
  transmission TEXT NOT NULL CHECK (transmission IN ('Manual', 'Automatic', 'Intensive')),
  hours_completed NUMERIC(6,2) NOT NULL DEFAULT 0,
  hours_booked NUMERIC(6,2) NOT NULL DEFAULT 0,
  hourly_rate_pence INTEGER NOT NULL DEFAULT 3400,
  amount_paid_pence INTEGER NOT NULL DEFAULT 0,
  dvsa_skills JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Test Ready', 'Paused')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_learners_instructor ON public.learners(instructor_id);
CREATE INDEX IF NOT EXISTS idx_learners_user ON public.learners(user_id);

-- 3. Authoritative Packages Catalog (Server-Priced)
CREATE TABLE IF NOT EXISTS public.lesson_packages (
  id TEXT PRIMARY KEY,
  group_name TEXT NOT NULL,
  name TEXT NOT NULL,
  hours NUMERIC(5,2) NOT NULL,
  base_price_pence INTEGER NOT NULL CHECK (base_price_pence > 0),
  promo_eligible BOOLEAN NOT NULL DEFAULT FALSE,
  active BOOLEAN NOT NULL DEFAULT TRUE
);

INSERT INTO public.lesson_packages (id, group_name, name, hours, base_price_pence, promo_eligible)
VALUES
  ('single1', 'single', '1-Hour Single Lesson', 1, 3400, false),
  ('single1_5', 'single', '1.5-Hour Single Lesson', 1.5, 5100, false),
  ('single2', 'single', '2-Hour Single Lesson', 2, 6500, false),
  ('block5', 'block', '5-Hour Lesson Block', 5, 16000, true),
  ('block10', 'block', '10-Hour Lesson Block', 10, 31000, true),
  ('block20', 'block', '20-Hour Lesson Block', 20, 60000, true),
  ('offer_taster', 'offer', 'Taster Session (1.5 Hours)', 1.5, 4500, false),
  ('offer_beginner', 'offer', 'Beginner Package (2hrs + 1.5hrs + Test Slot)', 3.5, 9000, false),
  ('offer_bank_holiday', 'offer', 'Bank Holiday Deal (10 Hours)', 10, 30000, false),
  ('intensive10', 'intensive', '10-Hour Intensive Course', 10, 44000, false),
  ('intensive20', 'intensive', '20-Hour Intensive Course', 20, 84000, false),
  ('intensive30', 'intensive', '30-Hour Intensive Course', 30, 126000, false),
  ('intensive40', 'intensive', '40-Hour Intensive Course', 40, 160000, false),
  ('test_hire_2', 'test_hire', 'Test Day Car Hire (2 Hours)', 2, 6500, false),
  ('test_hire_2_5', 'test_hire', 'Test Day Car Hire (2.5 Hours)', 2.5, 8200, false)
ON CONFLICT (id) DO NOTHING;

-- 4. Instructor Availability Rules & Conflict-Locked Appointments (Europe/London)
CREATE TABLE IF NOT EXISTS public.availability_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  instructor_id TEXT NOT NULL REFERENCES public.instructors(id) ON DELETE CASCADE,
  weekday SMALLINT NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  start_local TIME NOT NULL,
  end_local TIME NOT NULL CHECK (end_local > start_local),
  timezone TEXT NOT NULL DEFAULT 'Europe/London',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (instructor_id, weekday, start_local, end_local)
);

CREATE TABLE IF NOT EXISTS public.appointments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  instructor_id TEXT NOT NULL REFERENCES public.instructors(id) ON DELETE RESTRICT,
  learner_id TEXT NOT NULL REFERENCES public.learners(id) ON DELETE RESTRICT,
  start_at TIMESTAMPTZ NOT NULL,
  end_at TIMESTAMPTZ NOT NULL CHECK (end_at > start_at),
  slot_range TSTZRANGE GENERATED ALWAYS AS (tstzrange(start_at, end_at, '[)')) STORED,
  pickup_address TEXT NOT NULL,
  pickup_postcode TEXT NOT NULL CHECK (pickup_postcode ~* '^CV[1-6]\s*\d[A-Z]{2}$'),
  transmission TEXT NOT NULL,
  focus_topic TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'en_route', 'completed', 'cancelled')),
  cancelled_at TIMESTAMPTZ,
  cancellation_notice_hours NUMERIC(6,2),
  cancellation_outcome TEXT CHECK (cancellation_outcome IN ('refund_or_credit', 'charge_justified_loss', 'emergency_waived')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  EXCLUDE USING gist (instructor_id WITH =, slot_range WITH &&) WHERE (status <> 'cancelled')
);

CREATE INDEX IF NOT EXISTS idx_appointments_start ON public.appointments(instructor_id, start_at);

-- 5. Bookings, Payments & Webhook Idempotency
CREATE TABLE IF NOT EXISTS public.bookings (
  id TEXT PRIMARY KEY,
  customer_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  learner_id TEXT REFERENCES public.learners(id) ON DELETE SET NULL,
  appointment_id UUID REFERENCES public.appointments(id) ON DELETE SET NULL,
  package_id TEXT NOT NULL REFERENCES public.lesson_packages(id),
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL,
  postcode TEXT NOT NULL CHECK (postcode ~* '^CV[1-6]\s*\d[A-Z]{2}$'),
  transmission TEXT NOT NULL,
  hours NUMERIC(5,2) NOT NULL,
  amount_pence INTEGER NOT NULL CHECK (amount_pence >= 0),
  discount_pence INTEGER NOT NULL DEFAULT 0,
  promo_code TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'confirmed', 'cancelled', 'refunded', 'completed')),
  payment_method TEXT NOT NULL DEFAULT 'stripe_checkout',
  stripe_session_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.webhook_events (
  event_id TEXT PRIMARY KEY,
  provider TEXT NOT NULL DEFAULT 'stripe',
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. CMS Pages (Draft & Published) + Immutable Revision History
CREATE TABLE IF NOT EXISTS public.cms_pages (
  slug TEXT PRIMARY KEY,
  draft_content JSONB NOT NULL,
  published_content JSONB NOT NULL,
  published_version INTEGER NOT NULL DEFAULT 1,
  updated_by UUID REFERENCES public.profiles(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  published_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.cms_revisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL REFERENCES public.cms_pages(slug) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  snapshot JSONB NOT NULL,
  published_by UUID REFERENCES public.profiles(id),
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (slug, version)
);

-- 7. Media Assets, Audit Logs & UK GDPR Consent Records
CREATE TABLE IF NOT EXISTS public.media_assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bucket TEXT NOT NULL CHECK (bucket IN ('ignite-public-media', 'ignite-private-docs')),
  object_path TEXT NOT NULL UNIQUE,
  owner_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  mime_type TEXT NOT NULL,
  visibility TEXT NOT NULL CHECK (visibility IN ('public', 'private')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  target_ref TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON public.audit_logs(created_at DESC);

CREATE TABLE IF NOT EXISTS public.consent_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  consent_type TEXT NOT NULL CHECK (consent_type IN ('terms', 'privacy', 'cookies_analytics', 'marketing')),
  granted BOOLEAN NOT NULL,
  policy_version TEXT NOT NULL DEFAULT '2026-12',
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Helper Functions for RLS
CREATE OR REPLACE FUNCTION public.has_role(target_role public.ignite_role)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid() AND role = target_role
  );
$$;

CREATE OR REPLACE FUNCTION public.is_owner_or_admin()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.has_role('owner') OR public.has_role('admin');
$$;

CREATE OR REPLACE FUNCTION public.current_instructor_id()
RETURNS TEXT
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT id FROM public.instructors WHERE user_id = auth.uid() LIMIT 1;
$$;

-- 9. Strict Row-Level Security (RLS)
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.instructors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.learners ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lesson_packages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.availability_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cms_pages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cms_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.media_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consent_records ENABLE ROW LEVEL SECURITY;

-- Profiles: own profile or owner/admin
CREATE POLICY "profiles_self_or_admin_select" ON public.profiles
  FOR SELECT USING (id = auth.uid() OR public.is_owner_or_admin());
CREATE POLICY "profiles_self_update" ON public.profiles
  FOR UPDATE USING (id = auth.uid()) WITH CHECK (id = auth.uid());

-- Roles: own role read or owner manage
CREATE POLICY "roles_self_or_owner_select" ON public.user_roles
  FOR SELECT USING (user_id = auth.uid() OR public.is_owner_or_admin());
CREATE POLICY "roles_owner_manage" ON public.user_roles
  FOR ALL USING (public.has_role('owner')) WITH CHECK (public.has_role('owner'));

-- Public catalog & active instructors
CREATE POLICY "packages_public_read" ON public.lesson_packages
  FOR SELECT USING (active = TRUE OR public.is_owner_or_admin());
CREATE POLICY "instructors_public_read" ON public.instructors
  FOR SELECT USING (active = TRUE OR public.is_owner_or_admin());
CREATE POLICY "instructors_admin_write" ON public.instructors
  FOR ALL USING (public.is_owner_or_admin()) WITH CHECK (public.is_owner_or_admin());

-- Learners: strict isolation (owner/admin OR assigned instructor OR learner themselves)
CREATE POLICY "learners_scoped_select" ON public.learners
  FOR SELECT USING (
    public.is_owner_or_admin()
    OR instructor_id = public.current_instructor_id()
    OR user_id = auth.uid()
  );
CREATE POLICY "learners_scoped_update" ON public.learners
  FOR UPDATE USING (
    public.is_owner_or_admin()
    OR instructor_id = public.current_instructor_id()
  );

-- Appointments: strict isolation
CREATE POLICY "appointments_scoped_select" ON public.appointments
  FOR SELECT USING (
    public.is_owner_or_admin()
    OR instructor_id = public.current_instructor_id()
    OR EXISTS (SELECT 1 FROM public.learners l WHERE l.id = learner_id AND l.user_id = auth.uid())
  );

-- Bookings: owner/admin OR owning customer
CREATE POLICY "bookings_scoped_select" ON public.bookings
  FOR SELECT USING (public.is_owner_or_admin() OR customer_user_id = auth.uid());

-- CMS Pages: owner/admin reads drafts; public reads via Edge Function published projection
CREATE POLICY "cms_admin_all" ON public.cms_pages
  FOR ALL USING (public.is_owner_or_admin()) WITH CHECK (public.is_owner_or_admin());
CREATE POLICY "cms_revisions_admin_read" ON public.cms_revisions
  FOR SELECT USING (public.is_owner_or_admin());

-- Audit logs: owner/admin read-only (inserts via service_role Edge Functions)
CREATE POLICY "audit_admin_select" ON public.audit_logs
  FOR SELECT USING (public.is_owner_or_admin());

-- Consents: own records
CREATE POLICY "consents_self_manage" ON public.consent_records
  FOR ALL USING (user_id = auth.uid() OR public.is_owner_or_admin())
  WITH CHECK (user_id = auth.uid() OR public.is_owner_or_admin());

-- Storage Buckets (Private learner/licence docs + Public pass media)
INSERT INTO storage.buckets (id, name, public)
VALUES
  ('ignite-public-media', 'ignite-public-media', true),
  ('ignite-private-docs', 'ignite-private-docs', false)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "private_docs_owner_or_self" ON storage.objects
  FOR SELECT USING (
    bucket_id = 'ignite-private-docs'
    AND (public.is_owner_or_admin() OR owner = auth.uid())
  );
