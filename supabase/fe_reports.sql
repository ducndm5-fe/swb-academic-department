-- Migration: FE Monthly Report (All of overall -> FE report)
-- Creates period table and student movement entries table

CREATE TABLE IF NOT EXISTS public.fe_report_periods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  year integer NOT NULL CHECK (year >= 2000 AND year <= 2100),
  month integer NOT NULL CHECK (month >= 1 AND month <= 12),
  label text NOT NULL DEFAULT '',
  notes text,
  created_by_email text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT fe_report_periods_year_month_unique UNIQUE (year, month)
);

CREATE TABLE IF NOT EXISTS public.fe_report_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  period_id uuid NOT NULL REFERENCES public.fe_report_periods(id) ON DELETE CASCADE,
  category_key text NOT NULL,
  program_group text NOT NULL CHECK (program_group IN ('GC', 'BUS', 'MCMN', 'CS')),
  student_code text NOT NULL,
  full_name text NOT NULL DEFAULT '',
  student_code_au text NOT NULL DEFAULT '',
  intake_course text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT '',
  major text NOT NULL DEFAULT '',
  notes text,
  updated_by_email text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT fe_report_entries_unique UNIQUE (period_id, category_key, program_group, student_code)
);

CREATE INDEX IF NOT EXISTS idx_fe_report_entries_period
  ON public.fe_report_entries (period_id);

CREATE INDEX IF NOT EXISTS idx_fe_report_entries_period_cat
  ON public.fe_report_entries (period_id, category_key, program_group);

CREATE INDEX IF NOT EXISTS idx_fe_report_entries_student
  ON public.fe_report_entries (student_code);

CREATE OR REPLACE FUNCTION public.update_fe_report_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = timezone('utc'::text, now());
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_fe_report_periods_updated_at ON public.fe_report_periods;
CREATE TRIGGER trg_fe_report_periods_updated_at
  BEFORE UPDATE ON public.fe_report_periods
  FOR EACH ROW
  EXECUTE FUNCTION public.update_fe_report_updated_at();

DROP TRIGGER IF EXISTS trg_fe_report_entries_updated_at ON public.fe_report_entries;
CREATE TRIGGER trg_fe_report_entries_updated_at
  BEFORE UPDATE ON public.fe_report_entries
  FOR EACH ROW
  EXECUTE FUNCTION public.update_fe_report_updated_at();

ALTER TABLE public.fe_report_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fe_report_entries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow read fe_report_periods" ON public.fe_report_periods;
CREATE POLICY "Allow read fe_report_periods"
  ON public.fe_report_periods FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Allow insert fe_report_periods" ON public.fe_report_periods;
CREATE POLICY "Allow insert fe_report_periods"
  ON public.fe_report_periods FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "Allow update fe_report_periods" ON public.fe_report_periods;
CREATE POLICY "Allow update fe_report_periods"
  ON public.fe_report_periods FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow delete fe_report_periods" ON public.fe_report_periods;
CREATE POLICY "Allow delete fe_report_periods"
  ON public.fe_report_periods FOR DELETE TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Allow read fe_report_entries" ON public.fe_report_entries;
CREATE POLICY "Allow read fe_report_entries"
  ON public.fe_report_entries FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Allow insert fe_report_entries" ON public.fe_report_entries;
CREATE POLICY "Allow insert fe_report_entries"
  ON public.fe_report_entries FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "Allow update fe_report_entries" ON public.fe_report_entries;
CREATE POLICY "Allow update fe_report_entries"
  ON public.fe_report_entries FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow delete fe_report_entries" ON public.fe_report_entries;
CREATE POLICY "Allow delete fe_report_entries"
  ON public.fe_report_entries FOR DELETE TO anon, authenticated USING (true);

NOTIFY pgrst, 'reload schema';
