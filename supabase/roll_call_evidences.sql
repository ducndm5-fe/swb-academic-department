-- Clean schema & RLS for public.roll_call_evidences
-- Lưu bằng chứng email (.eml/.msg) và screenshot xin điểm danh hộ theo từng ngày học của mỗi lớp & kỳ.

DROP TABLE IF EXISTS public.roll_call_evidences CASCADE;

CREATE TABLE public.roll_call_evidences (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    evidence_key TEXT NOT NULL UNIQUE,
    class_term_key TEXT NOT NULL,
    semester TEXT NOT NULL,
    year INTEGER NOT NULL,
    term_code TEXT NOT NULL,
    subject_code TEXT NOT NULL,
    subject_name TEXT NOT NULL,
    class_name TEXT NOT NULL,
    session_date TEXT NOT NULL,
    slot_label TEXT NOT NULL DEFAULT '',
    slot_count INTEGER NOT NULL DEFAULT 1,
    room TEXT NOT NULL DEFAULT '',
    lecturers TEXT NOT NULL DEFAULT '',
    attendance_status_at_save TEXT NOT NULL DEFAULT '',
    eml_items JSONB NOT NULL DEFAULT '[]'::jsonb,
    screenshots JSONB NOT NULL DEFAULT '[]'::jsonb,
    notes TEXT NOT NULL DEFAULT '',
    updated_by_email TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX idx_roll_call_evidences_term
    ON public.roll_call_evidences (semester, year);

CREATE INDEX idx_roll_call_evidences_term_code
    ON public.roll_call_evidences (term_code);

CREATE INDEX idx_roll_call_evidences_class_term_key
    ON public.roll_call_evidences (class_term_key);

CREATE INDEX idx_roll_call_evidences_class_date
    ON public.roll_call_evidences (class_name, session_date);

CREATE OR REPLACE FUNCTION public.update_roll_call_evidences_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = timezone('utc'::text, now());
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_roll_call_evidences_updated_at ON public.roll_call_evidences;
CREATE TRIGGER trg_roll_call_evidences_updated_at
    BEFORE UPDATE ON public.roll_call_evidences
    FOR EACH ROW
    EXECUTE FUNCTION public.update_roll_call_evidences_updated_at();

ALTER TABLE public.roll_call_evidences ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow read roll_call_evidences"
    ON public.roll_call_evidences
    FOR SELECT
    TO anon, authenticated
    USING (true);

CREATE POLICY "Allow insert roll_call_evidences"
    ON public.roll_call_evidences
    FOR INSERT
    TO anon, authenticated
    WITH CHECK (true);

CREATE POLICY "Allow update roll_call_evidences"
    ON public.roll_call_evidences
    FOR UPDATE
    TO anon, authenticated
    USING (true)
    WITH CHECK (true);

CREATE POLICY "Allow delete roll_call_evidences"
    ON public.roll_call_evidences
    FOR DELETE
    TO anon, authenticated
    USING (true);
