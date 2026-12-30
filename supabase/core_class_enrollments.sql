-- Migration: Create normalized public.core_class_enrollments table to replace public.std_list
-- Safe, idempotent: backfills from public.std_list ONLY if core_class_enrollments is empty
-- and public.std_list still exists.

CREATE TABLE IF NOT EXISTS public.core_class_enrollments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  offering_id uuid REFERENCES public.core_class_offerings(id) ON DELETE SET NULL,
  term_code text NOT NULL,
  semester text,
  year integer,
  half text DEFAULT 'H1',
  class_name text NOT NULL DEFAULT '',
  student_code text,
  student_login text,
  student_code_au text,
  full_name text,
  joint_date date,
  status text,
  fee text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_core_class_enrollments_term_class
  ON public.core_class_enrollments (term_code, class_name);

CREATE INDEX IF NOT EXISTS idx_core_class_enrollments_student_term
  ON public.core_class_enrollments (student_code, term_code);

CREATE INDEX IF NOT EXISTS idx_core_class_enrollments_offering
  ON public.core_class_enrollments (offering_id);

CREATE INDEX IF NOT EXISTS idx_core_class_enrollments_sem_year
  ON public.core_class_enrollments (semester, year);

CREATE OR REPLACE FUNCTION public.update_core_class_enrollments_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = timezone('utc'::text, now());
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_core_class_enrollments_updated_at ON public.core_class_enrollments;
CREATE TRIGGER trg_core_class_enrollments_updated_at
  BEFORE UPDATE ON public.core_class_enrollments
  FOR EACH ROW
  EXECUTE FUNCTION public.update_core_class_enrollments_updated_at();

ALTER TABLE public.core_class_enrollments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow read core_class_enrollments" ON public.core_class_enrollments;
CREATE POLICY "Allow read core_class_enrollments"
  ON public.core_class_enrollments FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Allow insert core_class_enrollments" ON public.core_class_enrollments;
CREATE POLICY "Allow insert core_class_enrollments"
  ON public.core_class_enrollments FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "Allow update core_class_enrollments" ON public.core_class_enrollments;
CREATE POLICY "Allow update core_class_enrollments"
  ON public.core_class_enrollments FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow delete core_class_enrollments" ON public.core_class_enrollments;
CREATE POLICY "Allow delete core_class_enrollments"
  ON public.core_class_enrollments FOR DELETE TO anon, authenticated USING (true);

-- One-time idempotent backfill from legacy public.std_list
DO $$
BEGIN
  IF to_regclass('public.std_list') IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.core_class_enrollments LIMIT 1) THEN
    INSERT INTO public.core_class_enrollments (
      offering_id,
      term_code,
      semester,
      year,
      half,
      class_name,
      student_code,
      student_login,
      student_code_au,
      full_name,
      joint_date,
      status,
      fee,
      created_at,
      updated_at
    )
    SELECT
      o.id AS offering_id,
      mapped.term_code,
      NULLIF(trim(sl.semester), '') AS semester,
      sl.year,
      COALESCE(NULLIF(trim(sl.half), ''), 'H1') AS half,
      COALESCE(NULLIF(trim(sl.class), ''), '') AS class_name,
      NULLIF(upper(trim(sl.std_id_vn)), '') AS student_code,
      NULLIF(lower(trim(sl."user")), '') AS student_login,
      NULLIF(trim(sl.std_id_aus), '') AS student_code_au,
      NULLIF(trim(sl.name), '') AS full_name,
      sl.joint_date,
      NULLIF(trim(sl.status), '') AS status,
      NULLIF(trim(sl.fee), '') AS fee,
      COALESCE(sl.created_at, timezone('utc'::text, now())),
      COALESCE(sl.updated_at, timezone('utc'::text, now()))
    FROM public.std_list sl
    LEFT JOIN public.terms t
      ON lower(trim(t.semester)) = lower(trim(coalesce(sl.semester, '')))
     AND t.year = sl.year
    CROSS JOIN LATERAL (
      SELECT COALESCE(
        t.term_code,
        CASE
          WHEN sl.year IS NOT NULL AND lower(trim(coalesce(sl.semester, ''))) = 'spring' THEN 'Jan-' || right(sl.year::text, 2)
          WHEN sl.year IS NOT NULL AND lower(trim(coalesce(sl.semester, ''))) = 'summer' THEN 'May-' || right(sl.year::text, 2)
          WHEN sl.year IS NOT NULL AND lower(trim(coalesce(sl.semester, ''))) = 'fall'   THEN 'Sep-' || right(sl.year::text, 2)
          ELSE COALESCE(NULLIF(trim(sl.semester), ''), 'UNK') || '-' || COALESCE(right(sl.year::text, 2), '00')
        END
      ) AS term_code
    ) mapped
    LEFT JOIN LATERAL (
      SELECT o_inner.id
      FROM public.core_class_offerings o_inner
      WHERE o_inner.term_code = mapped.term_code
        AND upper(trim(o_inner.class_name)) = upper(trim(coalesce(sl.class, '')))
      ORDER BY o_inner.updated_at DESC NULLS LAST
      LIMIT 1
    ) o ON true;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';

-- Optional verification query after running migration:
-- SELECT
--   (SELECT count(*) FROM public.std_list) AS old_std_list_rows,
--   (SELECT count(*) FROM public.core_class_enrollments) AS new_enrollments_rows,
--   (SELECT count(*) FROM public.core_class_enrollments WHERE offering_id IS NOT NULL) AS linked_to_offering,
--   (SELECT count(*) FROM public.core_class_enrollments WHERE offering_id IS NULL) AS unlinked_offering;
