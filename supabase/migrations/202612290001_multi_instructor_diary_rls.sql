-- Ignite Driving Academy — Multi-Instructor Diary, Learners, Availability & Admin Messages
-- Non-destructive migration adding role-based access, strict RLS, and diary tables.
-- Target: Supabase PostgreSQL 15+ (Europe/London)

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Extend profiles table with role & instructor_id for diary.ignitedrivingacademy.com
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'instructor',
  ADD COLUMN IF NOT EXISTS instructor_id TEXT,
  ADD COLUMN IF NOT EXISTS display_name TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'profiles_role_check'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_role_check
      CHECK (role IN ('admin', 'owner', 'instructor', 'customer'));
  END IF;
END$$;

CREATE INDEX IF NOT EXISTS idx_profiles_instructor_id ON public.profiles(instructor_id);
CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles(role);

-- Helper: returns TRUE if authenticated user is admin or owner
CREATE OR REPLACE FUNCTION public.diary_is_admin()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (
      SELECT p.role IN ('admin', 'owner')
      FROM public.profiles p
      WHERE p.id = auth.uid()
      LIMIT 1
    ),
    FALSE
  )
  OR COALESCE(
    (
      SELECT EXISTS (
        SELECT 1 FROM public.user_roles ur
        WHERE ur.user_id = auth.uid() AND ur.role IN ('admin', 'owner')
      )
    ),
    FALSE
  );
$$;

-- Prevent non-admin users from escalating their own role or reassigning instructor_id
CREATE OR REPLACE FUNCTION public.prevent_profile_privilege_escalation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.diary_is_admin() THEN
    IF NEW.role IS DISTINCT FROM OLD.role THEN
      RAISE EXCEPTION 'Only an admin can change a user role';
    END IF;
    IF NEW.instructor_id IS DISTINCT FROM OLD.instructor_id THEN
      RAISE EXCEPTION 'Only an admin can change instructor assignment';
    END IF;
  END IF;
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

-- Helper: returns the locked instructor_id for the logged-in user (falls back to auth.uid()::text)
CREATE OR REPLACE FUNCTION public.diary_current_instructor_id()
RETURNS TEXT
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    NULLIF((SELECT p.instructor_id FROM public.profiles p WHERE p.id = auth.uid() LIMIT 1), ''),
    (SELECT i.id FROM public.instructors i WHERE i.user_id = auth.uid() LIMIT 1),
    auth.uid()::text
  );
$$;

DROP TRIGGER IF EXISTS trg_profiles_no_escalation ON public.profiles;
CREATE TRIGGER trg_profiles_no_escalation
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_profile_privilege_escalation();

-- 2. Extend learners table with address, date_added & notes
ALTER TABLE public.learners
  ADD COLUMN IF NOT EXISTS address TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS notes TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS date_added DATE NOT NULL DEFAULT CURRENT_DATE;

-- 3. Multi-instructor lessons table (drives diary.ignitedrivingacademy.com)
CREATE TABLE IF NOT EXISTS public.lessons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  instructor_id TEXT NOT NULL,
  learner_id TEXT REFERENCES public.learners(id) ON DELETE SET NULL,
  learner_name TEXT NOT NULL DEFAULT '',
  lesson_date DATE NOT NULL,
  start_time TIME NOT NULL,
  duration_hours NUMERIC(4,2) NOT NULL DEFAULT 1.0 CHECK (duration_hours > 0 AND duration_hours <= 12),
  status TEXT NOT NULL DEFAULT 'booked' CHECK (status IN ('booked', 'completed', 'cancelled', 'no_show')),
  lesson_type TEXT,
  grading TEXT CHECK (grading IS NULL OR grading IN ('Introduced', 'Guided', 'Prompted', 'Independent')),
  notes TEXT NOT NULL DEFAULT '',
  ai_recap TEXT,
  pickup_address TEXT NOT NULL DEFAULT '',
  postcode TEXT NOT NULL DEFAULT '',
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_lessons_instructor_date ON public.lessons(instructor_id, lesson_date);
CREATE INDEX IF NOT EXISTS idx_lessons_learner ON public.lessons(learner_id);
CREATE INDEX IF NOT EXISTS idx_lessons_status ON public.lessons(status);

-- 4. Scoped Blocked Dates (per instructor)
CREATE TABLE IF NOT EXISTS public.diary_blocked_dates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  instructor_id TEXT NOT NULL,
  blocked_date DATE NOT NULL,
  reason TEXT NOT NULL DEFAULT 'Unavailable',
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (instructor_id, blocked_date)
);

CREATE INDEX IF NOT EXISTS idx_diary_blocked_dates_inst ON public.diary_blocked_dates(instructor_id, blocked_date);

-- 5. Scoped Individual Slot Overrides (release short-notice slot / close individual slot)
CREATE TABLE IF NOT EXISTS public.diary_slot_overrides (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  instructor_id TEXT NOT NULL,
  slot_date DATE NOT NULL,
  start_time TIME NOT NULL,
  duration_hours NUMERIC(4,2) NOT NULL DEFAULT 2.0 CHECK (duration_hours > 0 AND duration_hours <= 8),
  mode TEXT NOT NULL CHECK (mode IN ('open', 'closed')),
  note TEXT NOT NULL DEFAULT '',
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_diary_slot_overrides_inst ON public.diary_slot_overrides(instructor_id, slot_date);

-- 6. Shared Admin Messages / Admin Inbox
CREATE TABLE IF NOT EXISTS public.admin_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  instructor_id TEXT NOT NULL,
  instructor_name TEXT NOT NULL DEFAULT '',
  sender_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  lesson_id UUID REFERENCES public.lessons(id) ON DELETE SET NULL,
  learner_id TEXT REFERENCES public.learners(id) ON DELETE SET NULL,
  subject TEXT NOT NULL DEFAULT 'Diary note',
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'unread' CHECK (status IN ('unread', 'resolved')),
  admin_reply TEXT,
  replied_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  replied_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_admin_messages_status_created ON public.admin_messages(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_messages_instructor ON public.admin_messages(instructor_id, created_at DESC);

-- Auto-update updated_at timestamps
CREATE OR REPLACE FUNCTION public.diary_touch_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_lessons_updated_at ON public.lessons;
CREATE TRIGGER trg_lessons_updated_at
  BEFORE UPDATE ON public.lessons
  FOR EACH ROW EXECUTE FUNCTION public.diary_touch_updated_at();

DROP TRIGGER IF EXISTS trg_admin_messages_updated_at ON public.admin_messages;
CREATE TRIGGER trg_admin_messages_updated_at
  BEFORE UPDATE ON public.admin_messages
  FOR EACH ROW EXECUTE FUNCTION public.diary_touch_updated_at();

-- 7. Strict Row-Level Security (RLS)
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.learners ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lessons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.diary_blocked_dates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.diary_slot_overrides ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_messages ENABLE ROW LEVEL SECURITY;

-- Profiles: own row OR admin reads all
DROP POLICY IF EXISTS "diary_profiles_select" ON public.profiles;
CREATE POLICY "diary_profiles_select" ON public.profiles
  FOR SELECT USING (id = auth.uid() OR public.diary_is_admin());

DROP POLICY IF EXISTS "diary_profiles_admin_update" ON public.profiles;
CREATE POLICY "diary_profiles_admin_update" ON public.profiles
  FOR UPDATE USING (public.diary_is_admin())
  WITH CHECK (public.diary_is_admin());

-- Learners: admin full CRUD; instructor locked strictly to own instructor_id
DROP POLICY IF EXISTS "diary_learners_select" ON public.learners;
CREATE POLICY "diary_learners_select" ON public.learners
  FOR SELECT USING (
    public.diary_is_admin()
    OR instructor_id = public.diary_current_instructor_id()
    OR user_id = auth.uid()
  );

DROP POLICY IF EXISTS "diary_learners_insert" ON public.learners;
CREATE POLICY "diary_learners_insert" ON public.learners
  FOR INSERT WITH CHECK (
    public.diary_is_admin()
    OR instructor_id = public.diary_current_instructor_id()
  );

DROP POLICY IF EXISTS "diary_learners_update" ON public.learners;
CREATE POLICY "diary_learners_update" ON public.learners
  FOR UPDATE USING (
    public.diary_is_admin()
    OR instructor_id = public.diary_current_instructor_id()
  )
  WITH CHECK (
    public.diary_is_admin()
    OR instructor_id = public.diary_current_instructor_id()
  );

DROP POLICY IF EXISTS "diary_learners_delete" ON public.learners;
CREATE POLICY "diary_learners_delete" ON public.learners
  FOR DELETE USING (
    public.diary_is_admin()
    OR instructor_id = public.diary_current_instructor_id()
  );

-- Lessons: admin full CRUD; instructor locked strictly to own instructor_id
DROP POLICY IF EXISTS "diary_lessons_select" ON public.lessons;
CREATE POLICY "diary_lessons_select" ON public.lessons
  FOR SELECT USING (
    public.diary_is_admin()
    OR instructor_id = public.diary_current_instructor_id()
  );

DROP POLICY IF EXISTS "diary_lessons_insert" ON public.lessons;
CREATE POLICY "diary_lessons_insert" ON public.lessons
  FOR INSERT WITH CHECK (
    public.diary_is_admin()
    OR instructor_id = public.diary_current_instructor_id()
  );

DROP POLICY IF EXISTS "diary_lessons_update" ON public.lessons;
CREATE POLICY "diary_lessons_update" ON public.lessons
  FOR UPDATE USING (
    public.diary_is_admin()
    OR instructor_id = public.diary_current_instructor_id()
  )
  WITH CHECK (
    public.diary_is_admin()
    OR instructor_id = public.diary_current_instructor_id()
  );

DROP POLICY IF EXISTS "diary_lessons_delete" ON public.lessons;
CREATE POLICY "diary_lessons_delete" ON public.lessons
  FOR DELETE USING (
    public.diary_is_admin()
    OR instructor_id = public.diary_current_instructor_id()
  );

-- Blocked dates: scoped per instructor (or admin)
DROP POLICY IF EXISTS "diary_blocked_dates_all" ON public.diary_blocked_dates;
CREATE POLICY "diary_blocked_dates_all" ON public.diary_blocked_dates
  FOR ALL USING (
    public.diary_is_admin()
    OR instructor_id = public.diary_current_instructor_id()
  )
  WITH CHECK (
    public.diary_is_admin()
    OR instructor_id = public.diary_current_instructor_id()
  );

-- Slot overrides: scoped per instructor (or admin)
DROP POLICY IF EXISTS "diary_slot_overrides_all" ON public.diary_slot_overrides;
CREATE POLICY "diary_slot_overrides_all" ON public.diary_slot_overrides
  FOR ALL USING (
    public.diary_is_admin()
    OR instructor_id = public.diary_current_instructor_id()
  )
  WITH CHECK (
    public.diary_is_admin()
    OR instructor_id = public.diary_current_instructor_id()
  );

-- Admin Messages: instructors read/insert own; admin reads & replies/resolves all
DROP POLICY IF EXISTS "diary_messages_select" ON public.admin_messages;
CREATE POLICY "diary_messages_select" ON public.admin_messages
  FOR SELECT USING (
    public.diary_is_admin()
    OR (
      instructor_id = public.diary_current_instructor_id()
      AND sender_user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "diary_messages_insert" ON public.admin_messages;
CREATE POLICY "diary_messages_insert" ON public.admin_messages
  FOR INSERT WITH CHECK (
    sender_user_id = auth.uid()
    AND (
      public.diary_is_admin()
      OR instructor_id = public.diary_current_instructor_id()
    )
  );

DROP POLICY IF EXISTS "diary_messages_admin_update" ON public.admin_messages;
CREATE POLICY "diary_messages_admin_update" ON public.admin_messages
  FOR UPDATE USING (public.diary_is_admin())
  WITH CHECK (public.diary_is_admin());

-- Auto-create profile row on new Supabase Auth user signup (defaults strictly to 'instructor')
CREATE OR REPLACE FUNCTION public.handle_new_auth_user_profile()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, display_name, role, instructor_id)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(COALESCE(NEW.email, 'Instructor'), '@', 1)),
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(COALESCE(NEW.email, 'Instructor'), '@', 1)),
    'instructor',
    NEW.id::text
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created_profile ON auth.users;
CREATE TRIGGER on_auth_user_created_profile
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_auth_user_profile();
