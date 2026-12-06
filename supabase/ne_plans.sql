-- ============================================================================
-- Swinburne Vietnam (Da Nang) - NE Plan (Personalized Degree Pathway Planner)
-- Supabase Schema, RLS Policies, Save/Upsert, Export, and Bulk Import SQL
-- ============================================================================

-- 1. CREATE TABLE & RLS POLICIES (Run once in Supabase Dashboard -> SQL Editor)
CREATE TABLE IF NOT EXISTS public.ne_plans (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_code TEXT UNIQUE NOT NULL,
    student_name TEXT NOT NULL,
    sheet_code TEXT NOT NULL,
    intake_code TEXT NOT NULL,
    exempted_courses JSONB NOT NULL DEFAULT '[]'::jsonb,
    exempted_electives_count INTEGER NOT NULL DEFAULT 0,
    exemption_reason TEXT DEFAULT '',
    custom_plan_terms JSONB DEFAULT NULL,
    is_ojt_enabled BOOLEAN NOT NULL DEFAULT true,
    hide_exemptions BOOLEAN NOT NULL DEFAULT false,
    updated_by_email TEXT,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_ne_plans_updated_at ON public.ne_plans (updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_ne_plans_sheet_intake ON public.ne_plans (sheet_code, intake_code);

CREATE OR REPLACE FUNCTION public.set_ne_plans_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = timezone('utc'::text, now());
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_ne_plans_updated_at ON public.ne_plans;
CREATE TRIGGER trg_ne_plans_updated_at
    BEFORE UPDATE ON public.ne_plans
    FOR EACH ROW
    EXECUTE FUNCTION public.set_ne_plans_updated_at();

ALTER TABLE public.ne_plans ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow read ne_plans" ON public.ne_plans;
CREATE POLICY "Allow read ne_plans"
    ON public.ne_plans FOR SELECT
    TO anon, authenticated
    USING (true);

DROP POLICY IF EXISTS "Allow insert ne_plans" ON public.ne_plans;
CREATE POLICY "Allow insert ne_plans"
    ON public.ne_plans FOR INSERT
    TO anon, authenticated
    WITH CHECK (true);

DROP POLICY IF EXISTS "Allow update ne_plans" ON public.ne_plans;
CREATE POLICY "Allow update ne_plans"
    ON public.ne_plans FOR UPDATE
    TO anon, authenticated
    USING (true)
    WITH CHECK (true);

DROP POLICY IF EXISTS "Allow delete ne_plans" ON public.ne_plans;
CREATE POLICY "Allow delete ne_plans"
    ON public.ne_plans FOR DELETE
    TO anon, authenticated
    USING (true);


-- 2. SAVE / UPDATE (UPSERT) A SINGLE NE PLAN (including drag-and-drop matrix)
INSERT INTO public.ne_plans (
    student_code,
    student_name,
    sheet_code,
    intake_code,
    exempted_courses,
    exempted_electives_count,
    exemption_reason,
    custom_plan_terms,
    is_ojt_enabled,
    hide_exemptions,
    updated_by_email,
    is_active
) VALUES (
    'NE-2025-01',
    'Alex Johnson',
    'CS-AI',
    'Jan-25',
    '["COS10009", "INF10003"]'::jsonb,
    1,
    'Credit transfer from prior degree',
    '[{"termIndex":1,"termName":"Jan-25","courses":["COS10026","TNE10006"]}]'::jsonb,
    true,
    false,
    'staff@swinburne.edu.vn',
    true
)
ON CONFLICT (student_code) DO UPDATE SET
    student_name = EXCLUDED.student_name,
    sheet_code = EXCLUDED.sheet_code,
    intake_code = EXCLUDED.intake_code,
    exempted_courses = EXCLUDED.exempted_courses,
    exempted_electives_count = EXCLUDED.exempted_electives_count,
    exemption_reason = EXCLUDED.exemption_reason,
    custom_plan_terms = EXCLUDED.custom_plan_terms,
    is_ojt_enabled = EXCLUDED.is_ojt_enabled,
    hide_exemptions = EXCLUDED.hide_exemptions,
    updated_by_email = EXCLUDED.updated_by_email,
    is_active = true,
    updated_at = timezone('utc'::text, now())
RETURNING *;


-- 3. EXPORT ALL ACTIVE NE PLANS (Run in SQL Editor -> Download CSV / JSON)
SELECT
    student_code,
    student_name,
    sheet_code,
    intake_code,
    exempted_courses,
    exempted_electives_count,
    exemption_reason,
    custom_plan_terms,
    is_ojt_enabled,
    hide_exemptions,
    updated_by_email,
    created_at,
    updated_at
FROM public.ne_plans
WHERE is_active = true
ORDER BY updated_at DESC;


-- 4. IMPORT / BULK UPSERT FROM JSON ARRAY
WITH incoming AS (
    SELECT *
    FROM jsonb_to_recordset(
        '[
          {
            "student_code": "NE-2025-01",
            "student_name": "Alex Johnson",
            "sheet_code": "CS-AI",
            "intake_code": "Jan-25",
            "exempted_courses": ["COS10009", "INF10003"],
            "exempted_electives_count": 1,
            "exemption_reason": "Credit transfer from prior degree",
            "custom_plan_terms": null,
            "is_ojt_enabled": true,
            "hide_exemptions": false
          }
        ]'::jsonb
    ) AS x(
        student_code text,
        student_name text,
        sheet_code text,
        intake_code text,
        exempted_courses jsonb,
        exempted_electives_count integer,
        exemption_reason text,
        custom_plan_terms jsonb,
        is_ojt_enabled boolean,
        hide_exemptions boolean
    )
)
INSERT INTO public.ne_plans (
    student_code,
    student_name,
    sheet_code,
    intake_code,
    exempted_courses,
    exempted_electives_count,
    exemption_reason,
    custom_plan_terms,
    is_ojt_enabled,
    hide_exemptions,
    is_active
)
SELECT
    UPPER(TRIM(student_code)),
    TRIM(student_name),
    sheet_code,
    intake_code,
    COALESCE(exempted_courses, '[]'::jsonb),
    COALESCE(exempted_electives_count, 0),
    COALESCE(exemption_reason, ''),
    custom_plan_terms,
    COALESCE(is_ojt_enabled, true),
    COALESCE(hide_exemptions, false),
    true
FROM incoming
WHERE student_code IS NOT NULL AND TRIM(student_code) <> ''
ON CONFLICT (student_code) DO UPDATE SET
    student_name = EXCLUDED.student_name,
    sheet_code = EXCLUDED.sheet_code,
    intake_code = EXCLUDED.intake_code,
    exempted_courses = EXCLUDED.exempted_courses,
    exempted_electives_count = EXCLUDED.exempted_electives_count,
    exemption_reason = EXCLUDED.exemption_reason,
    custom_plan_terms = EXCLUDED.custom_plan_terms,
    is_ojt_enabled = EXCLUDED.is_ojt_enabled,
    hide_exemptions = EXCLUDED.hide_exemptions,
    is_active = true,
    updated_at = timezone('utc'::text, now())
RETURNING student_code, student_name, updated_at;
