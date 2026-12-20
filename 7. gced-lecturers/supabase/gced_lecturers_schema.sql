-- ============================================================================
-- GCED Lecturers Portal — Supabase PostgreSQL Migration
-- Swinburne Vietnam (Danang) · Global Citizenship Education Department
--
-- Run this script once in the Supabase SQL Editor for your existing project.
-- All statements are idempotent (safe to re-run).
-- ============================================================================

-- Helper trigger function for updated_at timestamps
CREATE OR REPLACE FUNCTION public.gced_set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = timezone('utc'::text, now());
  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 1. Student Performance Weekly Report (multi-lecturer opinions preserved)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.gced_student_weekly_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  term_code text NOT NULL,                  -- e.g. 'Sep-26', 'May-26', 'Jan-26'
  semester text NOT NULL,                   -- e.g. 'Fall'
  year integer NOT NULL,                    -- e.g. 2026
  half text NOT NULL DEFAULT '',            -- e.g. 'Half 1' / 'Half 2' / ''
  class_name text NOT NULL,                 -- e.g. 'EGC101.01'
  week_number integer NOT NULL CHECK (week_number >= 1 AND week_number <= 30),
  week_start date,
  week_end date,
  student_key text NOT NULL,                -- std_id_vn or student login (normalized uppercase)
  student_code text,
  student_name text,
  lecturer_user text NOT NULL,              -- normalized handle, e.g. 'locnth'
  lecturer_name text,
  rating text DEFAULT '',                   -- '', 'excelling', 'on_track', 'needs_support', 'at_risk'
  comment text NOT NULL DEFAULT '',
  created_at timestamp with time zone NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at timestamp with time zone NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT gced_student_weekly_unique
    UNIQUE (term_code, class_name, week_number, student_key, lecturer_user)
);

CREATE INDEX IF NOT EXISTS idx_gced_swr_lookup
  ON public.gced_student_weekly_reports (term_code, class_name, lecturer_user);
CREATE INDEX IF NOT EXISTS idx_gced_swr_student
  ON public.gced_student_weekly_reports (term_code, class_name, student_key);

DROP TRIGGER IF EXISTS trg_gced_swr_updated_at ON public.gced_student_weekly_reports;
CREATE TRIGGER trg_gced_swr_updated_at
  BEFORE UPDATE ON public.gced_student_weekly_reports
  FOR EACH ROW EXECUTE FUNCTION public.gced_set_updated_at();

-- ----------------------------------------------------------------------------
-- 2. Class Performance Weekly Report (multi-lecturer opinions preserved)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.gced_class_weekly_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  term_code text NOT NULL,
  semester text NOT NULL,
  year integer NOT NULL,
  half text NOT NULL DEFAULT '',
  class_name text NOT NULL,
  week_number integer NOT NULL CHECK (week_number >= 1 AND week_number <= 30),
  week_start date,
  week_end date,
  lecturer_user text NOT NULL,
  lecturer_name text,
  overall_status text DEFAULT '',           -- '', 'great', 'good', 'needs_attention', 'critical'
  comment text NOT NULL DEFAULT '',
  created_at timestamp with time zone NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at timestamp with time zone NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT gced_class_weekly_unique
    UNIQUE (term_code, class_name, week_number, lecturer_user)
);

CREATE INDEX IF NOT EXISTS idx_gced_cwr_lookup
  ON public.gced_class_weekly_reports (term_code, class_name);

DROP TRIGGER IF EXISTS trg_gced_cwr_updated_at ON public.gced_class_weekly_reports;
CREATE TRIGGER trg_gced_cwr_updated_at
  BEFORE UPDATE ON public.gced_class_weekly_reports
  FOR EACH ROW EXECUTE FUNCTION public.gced_set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. Tutoring Bookings (locked after Send for Approval)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.gced_tutoring_bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  term_code text NOT NULL,
  semester text NOT NULL,
  year integer NOT NULL,
  lecturer_user text NOT NULL,
  lecturer_name text,
  lecturer_email text,
  booking_date date NOT NULL,
  time_from text NOT NULL,                  -- 'HH:MM'
  time_to text NOT NULL,                    -- 'HH:MM'
  total_hours numeric(6,2) NOT NULL CHECK (total_hours > 0),
  room_location text NOT NULL,
  scope_type text NOT NULL CHECK (scope_type IN ('full_class', 'by_students')),
  class_name text NOT NULL,
  selected_students jsonb NOT NULL DEFAULT '[]'::jsonb, -- [{student_code, student_login, name}]
  topic text NOT NULL,
  notes text DEFAULT '',
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'pending_approval', 'approved', 'rejected')),
  submitted_at timestamp with time zone,
  reviewed_by text,
  reviewed_at timestamp with time zone,
  review_note text,
  created_at timestamp with time zone NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at timestamp with time zone NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_gced_tutoring_lecturer
  ON public.gced_tutoring_bookings (lecturer_user, term_code, booking_date DESC);

DROP TRIGGER IF EXISTS trg_gced_tutoring_updated_at ON public.gced_tutoring_bookings;
CREATE TRIGGER trg_gced_tutoring_updated_at
  BEFORE UPDATE ON public.gced_tutoring_bookings
  FOR EACH ROW EXECUTE FUNCTION public.gced_set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. COD Bookings ("At Home" prioritized first, locked after Send for Approval)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.gced_cod_bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  term_code text NOT NULL,
  semester text NOT NULL,
  year integer NOT NULL,
  lecturer_user text NOT NULL,
  lecturer_name text,
  lecturer_email text,
  booking_date date NOT NULL,
  time_from text NOT NULL,
  time_to text NOT NULL,
  total_hours numeric(6,2) NOT NULL CHECK (total_hours > 0),
  room_location text NOT NULL,              -- defaults to 'At Home'
  details text NOT NULL,
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'pending_approval', 'approved', 'rejected')),
  submitted_at timestamp with time zone,
  reviewed_by text,
  reviewed_at timestamp with time zone,
  review_note text,
  created_at timestamp with time zone NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at timestamp with time zone NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_gced_cod_lecturer
  ON public.gced_cod_bookings (lecturer_user, term_code, booking_date DESC);

DROP TRIGGER IF EXISTS trg_gced_cod_updated_at ON public.gced_cod_bookings;
CREATE TRIGGER trg_gced_cod_updated_at
  BEFORE UPDATE ON public.gced_cod_bookings
  FOR EACH ROW EXECUTE FUNCTION public.gced_set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. Project Logistics Requests (>= 4 days lead time before Send for Approval)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.gced_logistics_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  term_code text NOT NULL,
  semester text NOT NULL,
  year integer NOT NULL,
  lecturer_user text NOT NULL,
  lecturer_name text,
  lecturer_email text,
  event_title text NOT NULL,
  class_name text DEFAULT '',
  use_date date NOT NULL,
  time_window text DEFAULT '',
  location text DEFAULT '',
  items jsonb NOT NULL DEFAULT '[]'::jsonb, -- [{category, item_name, quantity, unit, note}]
  additional_notes text DEFAULT '',
  policy_acknowledged boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'pending_approval', 'approved', 'rejected')),
  submitted_at timestamp with time zone,
  reviewed_by text,
  reviewed_at timestamp with time zone,
  review_note text,
  created_at timestamp with time zone NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at timestamp with time zone NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_gced_logistics_lecturer
  ON public.gced_logistics_requests (lecturer_user, term_code, use_date DESC);

DROP TRIGGER IF EXISTS trg_gced_logistics_updated_at ON public.gced_logistics_requests;
CREATE TRIGGER trg_gced_logistics_updated_at
  BEFORE UPDATE ON public.gced_logistics_requests
  FOR EACH ROW EXECUTE FUNCTION public.gced_set_updated_at();

-- ----------------------------------------------------------------------------
-- Row Level Security (RLS)
-- Simple authenticated policy matching the existing portal pattern.
-- Also enforce server-side immutability once a booking/request leaves 'draft'.
-- ----------------------------------------------------------------------------
ALTER TABLE public.gced_student_weekly_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gced_class_weekly_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gced_tutoring_bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gced_cod_bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gced_logistics_requests ENABLE ROW LEVEL SECURITY;

-- Policies for gced_student_weekly_reports
DROP POLICY IF EXISTS gced_swr_auth_all ON public.gced_student_weekly_reports;
CREATE POLICY gced_swr_auth_all ON public.gced_student_weekly_reports
  FOR ALL TO authenticated
  USING (true)
  WITH CHECK (true);

-- Policies for gced_class_weekly_reports
DROP POLICY IF EXISTS gced_cwr_auth_all ON public.gced_class_weekly_reports;
CREATE POLICY gced_cwr_auth_all ON public.gced_class_weekly_reports
  FOR ALL TO authenticated
  USING (true)
  WITH CHECK (true);

-- Policies for gced_tutoring_bookings
DROP POLICY IF EXISTS gced_tutoring_select ON public.gced_tutoring_bookings;
CREATE POLICY gced_tutoring_select ON public.gced_tutoring_bookings
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS gced_tutoring_insert ON public.gced_tutoring_bookings;
CREATE POLICY gced_tutoring_insert ON public.gced_tutoring_bookings
  FOR INSERT TO authenticated WITH CHECK (status IN ('draft', 'pending_approval'));

DROP POLICY IF EXISTS gced_tutoring_update_draft ON public.gced_tutoring_bookings;
CREATE POLICY gced_tutoring_update_draft ON public.gced_tutoring_bookings
  FOR UPDATE TO authenticated
  USING (status = 'draft')
  WITH CHECK (status IN ('draft', 'pending_approval'));

DROP POLICY IF EXISTS gced_tutoring_delete_draft ON public.gced_tutoring_bookings;
CREATE POLICY gced_tutoring_delete_draft ON public.gced_tutoring_bookings
  FOR DELETE TO authenticated USING (status = 'draft');

-- Policies for gced_cod_bookings
DROP POLICY IF EXISTS gced_cod_select ON public.gced_cod_bookings;
CREATE POLICY gced_cod_select ON public.gced_cod_bookings
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS gced_cod_insert ON public.gced_cod_bookings;
CREATE POLICY gced_cod_insert ON public.gced_cod_bookings
  FOR INSERT TO authenticated WITH CHECK (status IN ('draft', 'pending_approval'));

DROP POLICY IF EXISTS gced_cod_update_draft ON public.gced_cod_bookings;
CREATE POLICY gced_cod_update_draft ON public.gced_cod_bookings
  FOR UPDATE TO authenticated
  USING (status = 'draft')
  WITH CHECK (status IN ('draft', 'pending_approval'));

DROP POLICY IF EXISTS gced_cod_delete_draft ON public.gced_cod_bookings;
CREATE POLICY gced_cod_delete_draft ON public.gced_cod_bookings
  FOR DELETE TO authenticated USING (status = 'draft');

-- Policies for gced_logistics_requests
DROP POLICY IF EXISTS gced_logistics_select ON public.gced_logistics_requests;
CREATE POLICY gced_logistics_select ON public.gced_logistics_requests
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS gced_logistics_insert ON public.gced_logistics_requests;
CREATE POLICY gced_logistics_insert ON public.gced_logistics_requests
  FOR INSERT TO authenticated
  WITH CHECK (
    status = 'draft'
    OR (
      status = 'pending_approval'
      AND use_date >= (CURRENT_DATE + INTERVAL '4 days')::date
    )
  );

DROP POLICY IF EXISTS gced_logistics_update_draft ON public.gced_logistics_requests;
CREATE POLICY gced_logistics_update_draft ON public.gced_logistics_requests
  FOR UPDATE TO authenticated
  USING (status = 'draft')
  WITH CHECK (
    status = 'draft'
    OR (
      status = 'pending_approval'
      AND use_date >= (CURRENT_DATE + INTERVAL '4 days')::date
    )
  );

DROP POLICY IF EXISTS gced_logistics_delete_draft ON public.gced_logistics_requests;
CREATE POLICY gced_logistics_delete_draft ON public.gced_logistics_requests
  FOR DELETE TO authenticated USING (status = 'draft');

-- Ensure authenticated users can read core lecturer/timetable/student tables
-- (Only run these if your existing tables don't already have SELECT policies)
-- CREATE POLICY IF NOT EXISTS ...

-- ============================================================================
-- Helper query: List all distinct EGC / GCS lecturers from sched_list
-- so you can create their @fpt.edu.vn accounts in Supabase Authentication.
-- ============================================================================
-- SELECT DISTINCT
--   lower(split_part(trim(u), '@', 1)) AS local_user,
--   lower(split_part(trim(u), '@', 1)) || '@fpt.edu.vn' AS suggested_email
-- FROM (
--   SELECT lecturer1 AS u FROM public.sched_list WHERE class ~* '^(EGC|GCS)' AND lecturer1 IS NOT NULL AND trim(lecturer1) <> ''
--   UNION
--   SELECT lecturer2 AS u FROM public.sched_list WHERE class ~* '^(EGC|GCS)' AND lecturer2 IS NOT NULL AND trim(lecturer2) <> ''
-- ) t
-- ORDER BY local_user;
