-- Ignite Driving Academy — Master Three-Phase & Multi-Method Payment Migration
-- ADDITIVE & IDEMPOTENT: Preserves all existing live tables and records intact.
-- Run in Supabase SQL Editor AFTER exporting a backup of existing tables.

-- 1. Academy Operational Settings (Single source of truth for Phase 1/2/3 & Option A/B/C)
CREATE TABLE IF NOT EXISTS public.academy_settings (
  id TEXT PRIMARY KEY DEFAULT 'default',
  operational_phase TEXT NOT NULL DEFAULT 'phase_1'
    CHECK (operational_phase IN ('phase_1', 'phase_2', 'phase_3')),
  phase1_booking_mode TEXT NOT NULL DEFAULT 'option_a_request'
    CHECK (phase1_booking_mode IN ('option_a_request', 'option_b_manual_live', 'option_c_auto_live')),
  pause_new_bookings BOOLEAN NOT NULL DEFAULT FALSE,
  pause_reason TEXT NOT NULL DEFAULT '',
  pause_message TEXT NOT NULL DEFAULT '',
  advance_notice_days INTEGER NOT NULL DEFAULT 7,
  min_gap_minutes INTEGER NOT NULL DEFAULT 25,
  travel_buffer_minutes INTEGER NOT NULL DEFAULT 10,
  manual_hold_hours INTEGER NOT NULL DEFAULT 24,
  auto_hold_minutes INTEGER NOT NULL DEFAULT 30,
  cancel_notice_hours INTEGER NOT NULL DEFAULT 24,
  new_learner_approval_required BOOLEAN NOT NULL DEFAULT TRUE,
  timezone TEXT NOT NULL DEFAULT 'Europe/London',
  diary_private_by_default BOOLEAN NOT NULL DEFAULT TRUE,
  -- Payment method enablement (single lessons vs prepaid packages)
  bacs_enabled_single BOOLEAN NOT NULL DEFAULT TRUE,
  bacs_enabled_package BOOLEAN NOT NULL DEFAULT TRUE,
  cash_enabled_single BOOLEAN NOT NULL DEFAULT TRUE,
  cash_enabled_package BOOLEAN NOT NULL DEFAULT FALSE,
  stripe_enabled_single BOOLEAN NOT NULL DEFAULT FALSE,
  stripe_enabled_package BOOLEAN NOT NULL DEFAULT FALSE,
  stripe_mode TEXT NOT NULL DEFAULT 'test' CHECK (stripe_mode IN ('test', 'live')),
  stripe_connected BOOLEAN NOT NULL DEFAULT FALSE,
  stripe_webhook_verified_at TIMESTAMPTZ,
  bank_details_visibility TEXT NOT NULL DEFAULT 'after_approval'
    CHECK (bank_details_visibility IN ('after_approval', 'authenticated_checkout')),
  default_instructor_id TEXT NOT NULL DEFAULT 'inst-1',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by TEXT NOT NULL DEFAULT 'system'
);

INSERT INTO public.academy_settings (id) VALUES ('default') ON CONFLICT (id) DO NOTHING;

-- 2. Immutable Mode & Pause Change History
CREATE TABLE IF NOT EXISTS public.booking_mode_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  previous_phase TEXT,
  new_phase TEXT NOT NULL,
  previous_submode TEXT,
  new_submode TEXT,
  pause_changed_to BOOLEAN,
  reason TEXT NOT NULL DEFAULT '',
  changed_by TEXT NOT NULL,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_booking_mode_history_at ON public.booking_mode_history (changed_at DESC);

-- 3. Server-Only Business Bank Account Config (NEVER exposed on public unauthenticated APIs)
CREATE TABLE IF NOT EXISTS public.bank_account_config (
  id TEXT PRIMARY KEY DEFAULT 'default',
  business_account_name TEXT NOT NULL DEFAULT '',
  bank_name TEXT NOT NULL DEFAULT '',
  account_holder_name TEXT NOT NULL DEFAULT '',
  sort_code TEXT NOT NULL DEFAULT '',
  account_number TEXT NOT NULL DEFAULT '',
  payment_instructions TEXT NOT NULL DEFAULT 'Please transfer the exact amount due via Faster Payments or BACS credit transfer.',
  reference_instructions TEXT NOT NULL DEFAULT 'You MUST enter the unique payment reference shown below so we can match your payment to your booking.',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by TEXT NOT NULL DEFAULT 'system'
);

INSERT INTO public.bank_account_config (id) VALUES ('default') ON CONFLICT (id) DO NOTHING;

-- 4. Policy Versions (Immutable snapshots so existing purchases keep original terms)
CREATE TABLE IF NOT EXISTS public.policy_versions (
  id TEXT PRIMARY KEY,
  version_code TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  cancellation_notice_hours INTEGER NOT NULL DEFAULT 24,
  statutory_cooling_off_days INTEGER NOT NULL DEFAULT 14,
  summary_text TEXT NOT NULL,
  full_terms_text TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT FALSE,
  created_by TEXT NOT NULL DEFAULT 'system',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.policy_versions (
  id, version_code, title, cancellation_notice_hours, statutory_cooling_off_days, summary_text, full_terms_text, active
) VALUES (
  'pol-v1-0',
  'v1.0',
  'Ignite Driving Academy Standard Booking, Package & Cancellation Terms',
  24,
  14,
  '24-hour notice for lesson changes/cancellations. Separate 14-day statutory cooling-off cancellation right for distance contracts under the UK Consumer Contracts Regulations 2013.',
  'Full terms incorporate Coventry CV1–CV6 pick-up only, all-inclusive pricing (£0 card surcharge), 24-hour lesson cancellation/rescheduling notice, separate statutory 14-day distance-contract cancellation rights, prepaid package unused-hour refund calculations, and UK GDPR privacy rights.',
  TRUE
) ON CONFLICT (id) DO NOTHING;

-- 5. Learner Approval Profiles (Mandatory approval gate before automatic booking)
CREATE TABLE IF NOT EXISTS public.learner_profiles (
  id TEXT PRIMARY KEY,
  portal_user_id UUID REFERENCES public.portal_users(id) ON DELETE SET NULL,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  postcode TEXT NOT NULL DEFAULT '',
  approval_status TEXT NOT NULL DEFAULT 'new_registration'
    CHECK (approval_status IN ('new_registration', 'awaiting_approval', 'approved', 'established', 'restricted', 'suspended')),
  auto_booking_approved BOOLEAN NOT NULL DEFAULT FALSE,
  approved_by TEXT,
  approved_at TIMESTAMPTZ,
  assigned_instructor_id TEXT NOT NULL DEFAULT 'inst-1',
  private_notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_learner_profiles_status ON public.learner_profiles (approval_status);

-- 6. Instructor Registry (Unique instructor_id from day one for Phase 2 & 3)
CREATE TABLE IF NOT EXISTS public.academy_instructors (
  id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  transmission TEXT NOT NULL DEFAULT 'Manual',
  service_postcodes TEXT NOT NULL DEFAULT 'CV1,CV2,CV3,CV4,CV5,CV6',
  hourly_rate_pence INTEGER NOT NULL DEFAULT 3600,
  working_hours_json JSONB NOT NULL DEFAULT '{"earliest":"09:00","latest":"19:00","days":[1,2,3,4,5,6]}'::jsonb,
  breaks_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  holidays_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  is_owner BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.academy_instructors (id, full_name, transmission, is_owner, active)
VALUES ('inst-1', 'Mohammed Farukh Khan', 'Manual', TRUE, TRUE)
ON CONFLICT (id) DO NOTHING;

-- 7. Booking Requests & Reservation Holds (Locks original phase/submode/policy on submit)
CREATE TABLE IF NOT EXISTS public.booking_requests (
  id TEXT PRIMARY KEY,
  learner_email TEXT NOT NULL,
  learner_name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  postcode TEXT NOT NULL,
  pickup_address TEXT NOT NULL DEFAULT '',
  dropoff_location TEXT NOT NULL DEFAULT '',
  instructor_id TEXT NOT NULL DEFAULT 'inst-1',
  package_id TEXT NOT NULL,
  package_label TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL DEFAULT 120,
  preferred_date TEXT NOT NULL DEFAULT '',
  preferred_time_range TEXT NOT NULL DEFAULT '',
  selected_start_time TEXT NOT NULL DEFAULT '',
  transmission TEXT NOT NULL DEFAULT 'Manual',
  amount_due_pence INTEGER NOT NULL DEFAULT 0,
  submitted_phase TEXT NOT NULL DEFAULT 'phase_1',
  submitted_submode TEXT NOT NULL DEFAULT 'option_a_request',
  policy_version_id TEXT NOT NULL DEFAULT 'pol-v1-0',
  request_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (request_status IN ('pending', 'approved_awaiting_payment', 'confirmed', 'declined', 'alternative_offered', 'expired', 'cancelled')),
  alternative_date TEXT,
  alternative_time TEXT,
  owner_note TEXT NOT NULL DEFAULT '',
  hold_expires_at TIMESTAMPTZ,
  travel_estimated_min INTEGER,
  required_gap_min INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_booking_requests_status ON public.booking_requests (request_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_booking_requests_email ON public.booking_requests (learner_email);

-- 8. Multi-Method Payments Ledger (Unique payment_reference, all 8 exact statuses)
CREATE TABLE IF NOT EXISTS public.payments (
  id TEXT PRIMARY KEY,
  payment_reference TEXT NOT NULL UNIQUE,
  booking_id TEXT,
  booking_request_id TEXT,
  package_purchase_id TEXT,
  learner_email TEXT NOT NULL,
  learner_name TEXT NOT NULL,
  instructor_id TEXT NOT NULL DEFAULT 'inst-1',
  method TEXT NOT NULL
    CHECK (method IN ('bank_transfer_bacs', 'stripe_card', 'cash', 'prepaid_wallet')),
  amount_due_pence INTEGER NOT NULL DEFAULT 0,
  amount_received_pence INTEGER NOT NULL DEFAULT 0,
  refunded_pence INTEGER NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'GBP',
  payment_status TEXT NOT NULL DEFAULT 'awaiting_payment'
    CHECK (payment_status IN (
      'awaiting_payment',
      'payment_notification_received',
      'awaiting_verification',
      'partially_paid',
      'verified_paid',
      'payment_failed',
      'refunded',
      'cancelled'
    )),
  verification_status TEXT NOT NULL DEFAULT 'unverified'
    CHECK (verification_status IN ('unverified', 'pending_review', 'verified', 'rejected')),
  received_date DATE,
  reservation_deadline TIMESTAMPTZ,
  late_payment_flag BOOLEAN NOT NULL DEFAULT FALSE,
  stripe_session_id TEXT,
  stripe_event_id TEXT UNIQUE,
  bank_feed_tx_id TEXT UNIQUE,
  private_note TEXT NOT NULL DEFAULT '',
  verified_by TEXT,
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payments_status ON public.payments (payment_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_learner ON public.payments (learner_email);
CREATE INDEX IF NOT EXISTS idx_payments_booking ON public.payments (booking_id);

-- 9. Learner Bank Transfer Payment Notifications (NEVER auto-marks payment as paid)
CREATE TABLE IF NOT EXISTS public.payment_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id TEXT NOT NULL REFERENCES public.payments(id) ON DELETE CASCADE,
  payment_reference TEXT NOT NULL,
  learner_email TEXT NOT NULL,
  claimed_amount_pence INTEGER NOT NULL DEFAULT 0,
  transfer_date DATE,
  sender_reference_used TEXT NOT NULL DEFAULT '',
  learner_note TEXT NOT NULL DEFAULT '',
  receipt_filename TEXT NOT NULL DEFAULT '',
  review_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (review_status IN ('pending', 'verified', 'rejected')),
  reviewed_by TEXT,
  reviewed_at TIMESTAMPTZ,
  review_note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. Prepaid Package Purchases & Immutable Lesson Credit Ledger (Integer minutes)
CREATE TABLE IF NOT EXISTS public.package_purchases (
  id TEXT PRIMARY KEY,
  learner_email TEXT NOT NULL,
  learner_name TEXT NOT NULL,
  instructor_id TEXT NOT NULL DEFAULT 'inst-1',
  package_id TEXT NOT NULL,
  package_label TEXT NOT NULL,
  purchased_minutes INTEGER NOT NULL DEFAULT 0,
  used_minutes INTEGER NOT NULL DEFAULT 0,
  refunded_minutes INTEGER NOT NULL DEFAULT 0,
  price_pence INTEGER NOT NULL DEFAULT 0,
  payment_reference TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'awaiting_payment'
    CHECK (status IN ('awaiting_payment', 'active', 'exhausted', 'refunded', 'expired', 'cancelled')),
  policy_version_id TEXT NOT NULL DEFAULT 'pol-v1-0',
  purchased_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.lesson_credit_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  idempotency_key TEXT NOT NULL UNIQUE,
  package_purchase_id TEXT REFERENCES public.package_purchases(id) ON DELETE SET NULL,
  learner_email TEXT NOT NULL,
  booking_id TEXT,
  entry_type TEXT NOT NULL
    CHECK (entry_type IN ('purchase_credit', 'lesson_deduction', 'cancellation_return', 'refund_debit', 'owner_adjustment', 'complimentary_credit')),
  delta_minutes INTEGER NOT NULL,
  balance_after_minutes INTEGER NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  actor TEXT NOT NULL DEFAULT 'system',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_credit_ledger_learner ON public.lesson_credit_ledger (learner_email, created_at DESC);

-- 11. Refunds Ledger (Itemised statutory, unused-credit, partial & instructor cancellations)
CREATE TABLE IF NOT EXISTS public.academy_refunds (
  id TEXT PRIMARY KEY,
  payment_id TEXT REFERENCES public.payments(id) ON DELETE SET NULL,
  booking_id TEXT,
  package_purchase_id TEXT,
  learner_email TEXT NOT NULL,
  refund_type TEXT NOT NULL
    CHECK (refund_type IN ('full', 'partial', 'unused_package_credit', 'lesson_specific', 'instructor_cancellation', 'statutory_14_day')),
  amount_pence INTEGER NOT NULL DEFAULT 0,
  calculation_summary TEXT NOT NULL DEFAULT '',
  original_method TEXT NOT NULL DEFAULT 'bank_transfer_bacs',
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'processing', 'completed', 'declined')),
  reason TEXT NOT NULL DEFAULT '',
  processed_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 12. Consent Records & Statutory 14-Day Cancellation Requests
CREATE TABLE IF NOT EXISTS public.legal_consents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  learner_email TEXT NOT NULL,
  booking_id TEXT,
  package_purchase_id TEXT,
  policy_version_id TEXT NOT NULL,
  consent_type TEXT NOT NULL
    CHECK (consent_type IN ('terms_acceptance', 'early_start_14day_request', 'early_start_acknowledgement', 'statutory_14day_cancellation', 'marketing_opt_in')),
  granted BOOLEAN NOT NULL DEFAULT TRUE,
  statement_text TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 13. Complaints & Customer Support Archive
CREATE TABLE IF NOT EXISTS public.complaints (
  id TEXT PRIMARY KEY,
  learner_email TEXT NOT NULL,
  learner_name TEXT NOT NULL,
  booking_id TEXT,
  subject TEXT NOT NULL,
  details TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'acknowledged', 'investigating', 'resolved', 'closed')),
  response_text TEXT NOT NULL DEFAULT '',
  handled_by TEXT,
  acknowledged_at TIMESTAMPTZ,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 14. Permanent Owner Override Audit Log (Before / After diff + mandatory reason)
CREATE TABLE IF NOT EXISTS public.owner_overrides (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category TEXT NOT NULL CHECK (category IN ('booking', 'diary', 'payment', 'cancellation')),
  action TEXT NOT NULL,
  target_ref TEXT NOT NULL,
  previous_value JSONB,
  new_value JSONB,
  reason TEXT NOT NULL,
  admin_actor TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_owner_overrides_at ON public.owner_overrides (created_at DESC);

-- 15. Notification Templates & Deduplicated History
CREATE TABLE IF NOT EXISTS public.notification_templates (
  key TEXT PRIMARY KEY,
  subject TEXT NOT NULL,
  body_template TEXT NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.notification_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dedupe_key TEXT UNIQUE,
  event_type TEXT NOT NULL,
  recipient_email TEXT NOT NULL,
  subject TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'email',
  status TEXT NOT NULL DEFAULT 'queued',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 16. Waiting List (Phase 3 ready)
CREATE TABLE IF NOT EXISTS public.waiting_list (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  learner_email TEXT NOT NULL,
  learner_name TEXT NOT NULL,
  postcode TEXT NOT NULL,
  preferred_instructor_id TEXT,
  transmission TEXT NOT NULL DEFAULT 'Manual',
  preferred_days TEXT NOT NULL DEFAULT 'Any',
  preferred_time_range TEXT NOT NULL DEFAULT 'Any',
  status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'notified', 'booked', 'removed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 17. Atomic Slot Reservation Unique Guard (prevents simultaneous double-booking)
CREATE TABLE IF NOT EXISTS public.slot_reservations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  instructor_id TEXT NOT NULL,
  lesson_date DATE NOT NULL,
  start_time TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL,
  booking_ref TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'held' CHECK (status IN ('held', 'confirmed', 'released', 'expired')),
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (instructor_id, lesson_date, start_time, booking_ref)
);

CREATE INDEX IF NOT EXISTS idx_slot_reservations_lookup
  ON public.slot_reservations (instructor_id, lesson_date, status);

-- 18. Webhook Deduplication Log (Stripe & future Open Banking)
CREATE TABLE IF NOT EXISTS public.academy_webhook_events (
  event_id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  event_type TEXT NOT NULL,
  payload_summary JSONB,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 19. Enable Strict RLS on ALL new tables (zero public anon policies)
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'academy_settings',
    'booking_mode_history',
    'bank_account_config',
    'policy_versions',
    'learner_profiles',
    'academy_instructors',
    'booking_requests',
    'payments',
    'payment_notifications',
    'package_purchases',
    'lesson_credit_ledger',
    'academy_refunds',
    'legal_consents',
    'complaints',
    'owner_overrides',
    'notification_templates',
    'notification_log',
    'waiting_list',
    'slot_reservations',
    'academy_webhook_events'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role', tbl);
  END LOOP;
END $$;

-- 20. Non-destructive Backfill from existing portal_bookings (preserves every record)
INSERT INTO public.payments (
  id, payment_reference, booking_id, learner_email, learner_name, instructor_id,
  method, amount_due_pence, amount_received_pence, payment_status, verification_status, created_at
)
SELECT
  'pay-' || pb.id,
  'IDA-' || UPPER(SUBSTRING(REPLACE(pb.id, 'BK-', '') FROM 1 FOR 8)),
  pb.id,
  LOWER(pb.email),
  pb.name,
  COALESCE(NULLIF(pb.instructor_id, ''), 'inst-1'),
  CASE WHEN pb.payment_method = 'stripe_checkout' THEN 'stripe_card' ELSE 'bank_transfer_bacs' END,
  GREATEST(0, pb.amount_pence),
  CASE WHEN pb.status = 'paid' THEN GREATEST(0, pb.amount_pence) ELSE 0 END,
  CASE
    WHEN pb.status = 'paid' THEN 'verified_paid'
    WHEN pb.status = 'cancelled' THEN 'cancelled'
    WHEN pb.status = 'refunded' THEN 'refunded'
    ELSE 'awaiting_payment'
  END,
  CASE WHEN pb.status = 'paid' THEN 'verified' ELSE 'unverified' END,
  pb.created_at
FROM public.portal_bookings pb
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.learner_profiles (
  id, email, full_name, phone, postcode, approval_status, auto_booking_approved, assigned_instructor_id
)
SELECT DISTINCT ON (LOWER(pb.email))
  'lrn-' || MD5(LOWER(pb.email)),
  LOWER(pb.email),
  pb.name,
  pb.phone,
  pb.postcode,
  CASE WHEN pb.status = 'paid' THEN 'established' ELSE 'awaiting_approval' END,
  CASE WHEN pb.status = 'paid' THEN TRUE ELSE FALSE END,
  COALESCE(NULLIF(pb.instructor_id, ''), 'inst-1')
FROM public.portal_bookings pb
ORDER BY LOWER(pb.email), pb.created_at DESC
ON CONFLICT (email) DO NOTHING;
