-- Schema & RLS for public.class_arrangement
-- READ-ONLY sources remain untouched: lecturer, closed_courses, std_list, course_list, sched_list, sequence_mapping
-- App writes ONLY to public.class_arrangement

CREATE TABLE IF NOT EXISTS public.class_arrangement (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    term_code TEXT NOT NULL,
    term_label TEXT,
    arrangement_name TEXT NOT NULL DEFAULT 'Phương án chính',
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'confirmed')),
    open_courses JSONB NOT NULL DEFAULT '[]'::jsonb,
    classes JSONB NOT NULL DEFAULT '[]'::jsonb,
    placements JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_by TEXT,
    created_by_email TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_class_arrangement_term_code
    ON public.class_arrangement (term_code);

CREATE INDEX IF NOT EXISTS idx_class_arrangement_status
    ON public.class_arrangement (status);

CREATE INDEX IF NOT EXISTS idx_class_arrangement_updated_at
    ON public.class_arrangement (updated_at DESC);

CREATE OR REPLACE FUNCTION public.update_class_arrangement_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = timezone('utc'::text, now());
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_class_arrangement_updated_at ON public.class_arrangement;
CREATE TRIGGER trg_class_arrangement_updated_at
    BEFORE UPDATE ON public.class_arrangement
    FOR EACH ROW
    EXECUTE FUNCTION public.update_class_arrangement_updated_at();

ALTER TABLE public.class_arrangement ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow read class_arrangement" ON public.class_arrangement;
CREATE POLICY "Allow read class_arrangement"
    ON public.class_arrangement
    FOR SELECT
    TO anon, authenticated
    USING (true);

DROP POLICY IF EXISTS "Allow insert class_arrangement" ON public.class_arrangement;
CREATE POLICY "Allow insert class_arrangement"
    ON public.class_arrangement
    FOR INSERT
    TO anon, authenticated
    WITH CHECK (true);

DROP POLICY IF EXISTS "Allow update class_arrangement" ON public.class_arrangement;
CREATE POLICY "Allow update class_arrangement"
    ON public.class_arrangement
    FOR UPDATE
    TO anon, authenticated
    USING (true)
    WITH CHECK (true);

DROP POLICY IF EXISTS "Allow delete class_arrangement" ON public.class_arrangement;
CREATE POLICY "Allow delete class_arrangement"
    ON public.class_arrangement
    FOR DELETE
    TO anon, authenticated
    USING (true);
