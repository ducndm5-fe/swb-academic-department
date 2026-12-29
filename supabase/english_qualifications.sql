-- Migration: English Qualifications (All of overall -> English qualification)
-- Stores student English certificate scores (no file upload required)

CREATE TABLE IF NOT EXISTS public.english_qualifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_code text NOT NULL UNIQUE,
  certificate_type text NOT NULL CHECK (
    certificate_type IN ('IELTS', 'TOEFL_IBT', 'TOEFL', 'APTIS', 'PEIC', 'PTE', 'VSTEP', 'OTHER')
  ),
  listening text,
  reading text,
  writing text,
  speaking text,
  overall text,
  test_date date,
  expiry_date date,
  major_commencement_date date,
  certificate_no text,
  notes text,
  updated_by_email text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_english_qual_type
  ON public.english_qualifications (certificate_type);

CREATE INDEX IF NOT EXISTS idx_english_qual_test_date
  ON public.english_qualifications (test_date);

CREATE INDEX IF NOT EXISTS idx_english_qual_expiry_date
  ON public.english_qualifications (expiry_date);

CREATE OR REPLACE FUNCTION public.update_english_qualifications_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = timezone('utc'::text, now());
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_english_qualifications_updated_at ON public.english_qualifications;
CREATE TRIGGER trg_english_qualifications_updated_at
  BEFORE UPDATE ON public.english_qualifications
  FOR EACH ROW
  EXECUTE FUNCTION public.update_english_qualifications_updated_at();

ALTER TABLE public.english_qualifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow read english_qualifications" ON public.english_qualifications;
CREATE POLICY "Allow read english_qualifications"
  ON public.english_qualifications FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Allow insert english_qualifications" ON public.english_qualifications;
CREATE POLICY "Allow insert english_qualifications"
  ON public.english_qualifications FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "Allow update english_qualifications" ON public.english_qualifications;
CREATE POLICY "Allow update english_qualifications"
  ON public.english_qualifications FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow delete english_qualifications" ON public.english_qualifications;
CREATE POLICY "Allow delete english_qualifications"
  ON public.english_qualifications FOR DELETE TO anon, authenticated USING (true);

NOTIFY pgrst, 'reload schema';
