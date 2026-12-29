-- ============================================================================
-- Swinburne Vietnam (Da Nang) - HQ Duty Roster
-- Lưu lịch trực HQ của Academic Officers theo từng ngày
-- ============================================================================

-- 1. CREATE TABLE & RLS
CREATE TABLE IF NOT EXISTS public.hq_duty_roster (
    duty_date DATE PRIMARY KEY,                    -- 1 dòng cho 1 ngày
    officer TEXT
        CHECK (officer IN ('Duc', 'Ha', 'Holiday')), -- NULL = chưa phân công
    updated_by_email TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- Migration cho bảng đã tạo trước đó (thêm 'Holiday'):
ALTER TABLE public.hq_duty_roster
    DROP CONSTRAINT IF EXISTS hq_duty_roster_officer_check;
ALTER TABLE public.hq_duty_roster
    ADD CONSTRAINT hq_duty_roster_officer_check
    CHECK (officer IN ('Duc', 'Ha', 'Holiday'));

CREATE INDEX IF NOT EXISTS idx_hq_duty_roster_updated_at
    ON public.hq_duty_roster (updated_at DESC);

CREATE OR REPLACE FUNCTION public.set_hq_duty_roster_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = timezone('utc'::text, now());
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_hq_duty_roster_updated_at ON public.hq_duty_roster;
CREATE TRIGGER trg_hq_duty_roster_updated_at
    BEFORE UPDATE ON public.hq_duty_roster
    FOR EACH ROW
    EXECUTE FUNCTION public.set_hq_duty_roster_updated_at();

ALTER TABLE public.hq_duty_roster ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow read hq_duty_roster" ON public.hq_duty_roster;
CREATE POLICY "Allow read hq_duty_roster"
    ON public.hq_duty_roster FOR SELECT
    TO anon, authenticated
    USING (true);

DROP POLICY IF EXISTS "Allow insert hq_duty_roster" ON public.hq_duty_roster;
CREATE POLICY "Allow insert hq_duty_roster"
    ON public.hq_duty_roster FOR INSERT
    TO anon, authenticated
    WITH CHECK (true);

DROP POLICY IF EXISTS "Allow update hq_duty_roster" ON public.hq_duty_roster;
CREATE POLICY "Allow update hq_duty_roster"
    ON public.hq_duty_roster FOR UPDATE
    TO anon, authenticated
    USING (true)
    WITH CHECK (true);

DROP POLICY IF EXISTS "Allow delete hq_duty_roster" ON public.hq_duty_roster;
CREATE POLICY "Allow delete hq_duty_roster"
    ON public.hq_duty_roster FOR DELETE
    TO anon, authenticated
    USING (true);


-- 2. SEED LỊCH THÁNG 12/2026 (lấy từ HQ_DUTY_WEEKS hiện tại)
INSERT INTO public.hq_duty_roster (duty_date, officer) VALUES
    ('2026-12-02', 'Duc'),
    ('2026-12-04', 'Duc'),
    ('2026-12-08', 'Duc'),
    ('2026-12-10', 'Duc'),
    ('2026-12-14', 'Duc'),
    ('2026-12-16', 'Duc'),
    ('2026-12-17', 'Ha'),
    ('2026-12-18', 'Duc'),
    ('2026-12-19', 'Ha'),
    ('2026-12-21', 'Ha'),
    ('2026-12-22', 'Duc'),
    ('2026-12-23', 'Ha'),
    ('2026-12-24', 'Duc'),
    ('2026-12-25', 'Ha'),
    ('2026-12-26', 'Duc'),
    ('2026-12-28', 'Duc'),
    ('2026-12-29', 'Ha'),
    ('2026-12-30', 'Duc'),
    ('2026-12-31', 'Ha')
ON CONFLICT (duty_date) DO NOTHING;


-- 3. ĐỌC LỊCH THEO THÁNG (app đổi tháng thì đổi khoảng ngày)
SELECT duty_date, officer
FROM public.hq_duty_roster
WHERE duty_date >= '2026-12-01' AND duty_date < '2027-01-01'
ORDER BY duty_date;


-- 4. LƯU / CẬP NHẬT PHÂN CÔNG MỘT NGÀY (officer = NULL khi bỏ trống)
INSERT INTO public.hq_duty_roster (duty_date, officer, updated_by_email)
VALUES ('2026-12-17', 'Duc', 'admin@fpt.edu.vn')
ON CONFLICT (duty_date)
DO UPDATE SET
    officer = EXCLUDED.officer,
    updated_by_email = EXCLUDED.updated_by_email;


-- 5. LƯU NHIỀU NGÀY CÙNG LÚC (app gửi cả batch khi bấm Save)
INSERT INTO public.hq_duty_roster (duty_date, officer, updated_by_email)
VALUES
    ('2026-12-03', 'Duc', 'admin@fpt.edu.vn'),
    ('2026-12-05', NULL,  'admin@fpt.edu.vn')
ON CONFLICT (duty_date)
DO UPDATE SET
    officer = EXCLUDED.officer,
    updated_by_email = EXCLUDED.updated_by_email;


-- 6. KIỂM TRA: không có phân công vào Chủ nhật (kết quả phải rỗng)
SELECT duty_date, officer
FROM public.hq_duty_roster
WHERE EXTRACT(ISODOW FROM duty_date) = 7
  AND officer IS NOT NULL;
