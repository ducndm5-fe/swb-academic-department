-- Schema & RLS for public.exam_schedules
-- Allows reading/saving exam schedules per term (Mmm-YY) and class without modifying read-only tables (course_list, sched_list, std_list, lecturer).

CREATE TABLE IF NOT EXISTS public.exam_schedules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    semester TEXT NOT NULL,
    year INTEGER NOT NULL,
    term_code TEXT NOT NULL,
    subject_code TEXT NOT NULL,
    subject_name TEXT NOT NULL,
    class_name TEXT NOT NULL,
    exam_title TEXT NOT NULL,
    exam_date DATE,
    exam_slot TEXT NOT NULL DEFAULT '08:00 - 10:00',
    exam_room TEXT NOT NULL DEFAULT '',
    proctor_1 TEXT NOT NULL DEFAULT '',
    proctor_2 TEXT NOT NULL DEFAULT '',
    academic_officer_role TEXT NOT NULL DEFAULT 'rep_duc' CHECK (academic_officer_role IN ('academic_head', 'rep_duc', 'rep_ha')),
    academic_officer_name TEXT NOT NULL DEFAULT 'Nguyễn Đăng Minh Đức',
    notes TEXT DEFAULT '',
    created_by TEXT,
    created_by_email TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_exam_schedules_term
    ON public.exam_schedules (semester, year);

CREATE INDEX IF NOT EXISTS idx_exam_schedules_term_code
    ON public.exam_schedules (term_code);

CREATE INDEX IF NOT EXISTS idx_exam_schedules_class
    ON public.exam_schedules (class_name);

CREATE INDEX IF NOT EXISTS idx_exam_schedules_date
    ON public.exam_schedules (exam_date);

CREATE OR REPLACE FUNCTION public.update_exam_schedules_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = timezone('utc'::text, now());
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_exam_schedules_updated_at ON public.exam_schedules;
CREATE TRIGGER trg_exam_schedules_updated_at
    BEFORE UPDATE ON public.exam_schedules
    FOR EACH ROW
    EXECUTE FUNCTION public.update_exam_schedules_updated_at();

ALTER TABLE public.exam_schedules ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow read exam_schedules" ON public.exam_schedules;
CREATE POLICY "Allow read exam_schedules"
    ON public.exam_schedules
    FOR SELECT
    TO anon, authenticated
    USING (true);

DROP POLICY IF EXISTS "Allow insert exam_schedules" ON public.exam_schedules;
CREATE POLICY "Allow insert exam_schedules"
    ON public.exam_schedules
    FOR INSERT
    TO anon, authenticated
    WITH CHECK (true);

DROP POLICY IF EXISTS "Allow update exam_schedules" ON public.exam_schedules;
CREATE POLICY "Allow update exam_schedules"
    ON public.exam_schedules
    FOR UPDATE
    TO anon, authenticated
    USING (true)
    WITH CHECK (true);

DROP POLICY IF EXISTS "Allow delete exam_schedules" ON public.exam_schedules;
CREATE POLICY "Allow delete exam_schedules"
    ON public.exam_schedules
    FOR DELETE
    TO anon, authenticated
    USING (true);
