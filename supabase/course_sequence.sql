-- ============================================================================
-- Course Sequence Management Schema & Safe RLS Standardization
-- Tables:
--   1. public.subject_list     (Subj. List: unit catalog, CPS, level, requisites)
--   2. public.sequence_mapping (Major/Specialization intake × term matrices)
--   3. public.minor_units      (Minor sheet: minor programs, roles, BUS/Non-BUS paths)
--
-- Safe & Idempotent: uses IF NOT EXISTS / ADD COLUMN IF NOT EXISTS.
-- Preserves all existing data in subject_list and sequence_mapping.
-- ============================================================================

-- 1. Upgrade public.subject_list
CREATE TABLE IF NOT EXISTS public.subject_list (
  id SERIAL PRIMARY KEY,
  faculty TEXT,
  code TEXT UNIQUE NOT NULL,
  type TEXT,
  name TEXT NOT NULL,
  cps NUMERIC DEFAULT 12.5,
  requisites TEXT DEFAULT 'None',
  level SMALLINT,
  source_type TEXT DEFAULT 'sequence',
  note TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.subject_list
  ADD COLUMN IF NOT EXISTS level SMALLINT,
  ADD COLUMN IF NOT EXISTS source_type TEXT DEFAULT 'sequence',
  ADD COLUMN IF NOT EXISTS note TEXT,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now());

-- Ensure UNIQUE constraint/index on code for safe upsert(onConflict: 'code')
CREATE UNIQUE INDEX IF NOT EXISTS uq_subject_list_code
  ON public.subject_list (code);

CREATE INDEX IF NOT EXISTS idx_subject_list_faculty
  ON public.subject_list (faculty);

CREATE INDEX IF NOT EXISTS idx_subject_list_level
  ON public.subject_list (level);

CREATE OR REPLACE FUNCTION public.update_subject_list_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = timezone('utc'::text, now());
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_subject_list_updated_at ON public.subject_list;
CREATE TRIGGER trg_subject_list_updated_at
  BEFORE UPDATE ON public.subject_list
  FOR EACH ROW
  EXECUTE FUNCTION public.update_subject_list_updated_at();

ALTER TABLE public.subject_list ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public read subject_list" ON public.subject_list;
DROP POLICY IF EXISTS "subject_list_select_auth" ON public.subject_list;
DROP POLICY IF EXISTS "subject_list_write_auth" ON public.subject_list;

CREATE POLICY "subject_list_select_auth"
  ON public.subject_list FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "subject_list_write_auth"
  ON public.subject_list FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- 2. Upgrade public.sequence_mapping
CREATE TABLE IF NOT EXISTS public.sequence_mapping (
  id SERIAL PRIMARY KEY,
  sheet_code TEXT NOT NULL,
  intake_raw TEXT,
  intake_code TEXT NOT NULL,
  term_index INTEGER NOT NULL,
  term_name TEXT,
  courses JSONB NOT NULL DEFAULT '[]'::jsonb,
  total_courses INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  UNIQUE (sheet_code, intake_code, term_index)
);

ALTER TABLE public.sequence_mapping
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now());

-- Ensure UNIQUE index matches upsert(onConflict: 'sheet_code,intake_code,term_index')
CREATE UNIQUE INDEX IF NOT EXISTS uq_sequence_mapping_sheet_intake_term
  ON public.sequence_mapping (sheet_code, intake_code, term_index);

CREATE INDEX IF NOT EXISTS idx_sequence_mapping_sheet_intake
  ON public.sequence_mapping (sheet_code, intake_code);

CREATE OR REPLACE FUNCTION public.update_sequence_mapping_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = timezone('utc'::text, now());
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_sequence_mapping_updated_at ON public.sequence_mapping;
CREATE TRIGGER trg_sequence_mapping_updated_at
  BEFORE UPDATE ON public.sequence_mapping
  FOR EACH ROW
  EXECUTE FUNCTION public.update_sequence_mapping_updated_at();

ALTER TABLE public.sequence_mapping ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public read sequence_mapping" ON public.sequence_mapping;
DROP POLICY IF EXISTS "sequence_mapping_select_auth" ON public.sequence_mapping;
DROP POLICY IF EXISTS "sequence_mapping_write_auth" ON public.sequence_mapping;

CREATE POLICY "sequence_mapping_select_auth"
  ON public.sequence_mapping FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "sequence_mapping_write_auth"
  ON public.sequence_mapping FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- 3. Create public.minor_units (replaces Excel-only Minor sheet)
CREATE TABLE IF NOT EXISTS public.minor_units (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  minor_code TEXT NOT NULL,
  minor_name TEXT NOT NULL,
  unit_code TEXT NOT NULL,
  unit_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'Required',
  cps NUMERIC NOT NULL DEFAULT 12.5,
  requisites TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Active',
  path_bus BOOLEAN NOT NULL DEFAULT true,
  path_non_bus BOOLEAN NOT NULL DEFAULT true,
  note TEXT DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  UNIQUE (minor_code, unit_code)
);

CREATE INDEX IF NOT EXISTS idx_minor_units_minor_code
  ON public.minor_units (minor_code, sort_order);

CREATE INDEX IF NOT EXISTS idx_minor_units_unit_code
  ON public.minor_units (unit_code);

CREATE OR REPLACE FUNCTION public.update_minor_units_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = timezone('utc'::text, now());
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_minor_units_updated_at ON public.minor_units;
CREATE TRIGGER trg_minor_units_updated_at
  BEFORE UPDATE ON public.minor_units
  FOR EACH ROW
  EXECUTE FUNCTION public.update_minor_units_updated_at();

ALTER TABLE public.minor_units ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "minor_units_select_auth" ON public.minor_units;
DROP POLICY IF EXISTS "minor_units_write_auth" ON public.minor_units;

CREATE POLICY "minor_units_select_auth"
  ON public.minor_units FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "minor_units_write_auth"
  ON public.minor_units FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- Refresh PostgREST schema cache immediately
NOTIFY pgrst, 'reload schema';

-- Optional quick verification query after running:
-- SELECT 'subject_list' AS tbl, count(*) AS rows FROM public.subject_list
-- UNION ALL SELECT 'sequence_mapping', count(*) FROM public.sequence_mapping
-- UNION ALL SELECT 'minor_units', count(*) FROM public.minor_units;
