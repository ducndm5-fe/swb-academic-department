-- Schema & RLS for public.exam_evidences
-- Stores Outlook .eml/.msg email proofs and pasted/uploaded screenshots per scheduled exam.

CREATE TABLE IF NOT EXISTS public.exam_evidences (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    exam_schedule_id TEXT NOT NULL UNIQUE,
    semester TEXT NOT NULL,
    year INTEGER NOT NULL,
    term_code TEXT NOT NULL,
    subject_code TEXT NOT NULL,
    subject_name TEXT NOT NULL,
    class_name TEXT NOT NULL,
    exam_title TEXT NOT NULL,
    eml_items JSONB NOT NULL DEFAULT '[]'::jsonb,
    screenshots JSONB NOT NULL DEFAULT '[]'::jsonb,
    notes TEXT NOT NULL DEFAULT '',
    updated_by_email TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_exam_evidences_term
    ON public.exam_evidences (semester, year);

CREATE INDEX IF NOT EXISTS idx_exam_evidences_term_code
    ON public.exam_evidences (term_code);

CREATE INDEX IF NOT EXISTS idx_exam_evidences_class
    ON public.exam_evidences (class_name);

CREATE OR REPLACE FUNCTION public.update_exam_evidences_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = timezone('utc'::text, now());
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_exam_evidences_updated_at ON public.exam_evidences;
CREATE TRIGGER trg_exam_evidences_updated_at
    BEFORE UPDATE ON public.exam_evidences
    FOR EACH ROW
    EXECUTE FUNCTION public.update_exam_evidences_updated_at();

ALTER TABLE public.exam_evidences ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow read exam_evidences" ON public.exam_evidences;
CREATE POLICY "Allow read exam_evidences"
    ON public.exam_evidences
    FOR SELECT
    TO anon, authenticated
    USING (true);

DROP POLICY IF EXISTS "Allow insert exam_evidences" ON public.exam_evidences;
CREATE POLICY "Allow insert exam_evidences"
    ON public.exam_evidences
    FOR INSERT
    TO anon, authenticated
    WITH CHECK (true);

DROP POLICY IF EXISTS "Allow update exam_evidences" ON public.exam_evidences;
CREATE POLICY "Allow update exam_evidences"
    ON public.exam_evidences
    FOR UPDATE
    TO anon, authenticated
    USING (true)
    WITH CHECK (true);

DROP POLICY IF EXISTS "Allow delete exam_evidences" ON public.exam_evidences;
CREATE POLICY "Allow delete exam_evidences"
    ON public.exam_evidences
    FOR DELETE
    TO anon, authenticated
    USING (true);
