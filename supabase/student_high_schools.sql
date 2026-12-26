-- =============================================================================
-- Migration: Thống kê trường THPT đầu vào của sinh viên (High school)
-- An toàn khi chạy lại nhiều lần (idempotent).
--
-- Chạy 1 lần trong Supabase Dashboard -> SQL Editor:
--   1. Tạo bảng public.student_high_schools (lưu mapping MSSV -> Trường THPT)
--   2. Tạo index hỗ trợ lọc nhanh theo trường & tỉnh/thành
--   3. Bật RLS policies phù hợp với ứng dụng
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.student_high_schools (
  student_code text PRIMARY KEY,
  school_name text NOT NULL DEFAULT '',
  province text NOT NULL DEFAULT '',
  is_specialized boolean NOT NULL DEFAULT false,
  is_international boolean NOT NULL DEFAULT false,
  is_private_vn boolean NOT NULL DEFAULT false,
  is_public_vn boolean NOT NULL DEFAULT false,
  notes text,
  updated_by_email text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now())
);

COMMENT ON TABLE public.student_high_schools IS 'Thông tin trường THPT đầu vào của sinh viên (phục vụ thống kê High school)';
COMMENT ON COLUMN public.student_high_schools.student_code IS 'MSSV chuẩn hóa chữ hoa (VD: SWD00003)';
COMMENT ON COLUMN public.student_high_schools.school_name IS 'Tên trường THPT';
COMMENT ON COLUMN public.student_high_schools.province IS 'Tỉnh / thành phố / nước ngoài';
COMMENT ON COLUMN public.student_high_schools.is_specialized IS 'Trường chuyên (x)';
COMMENT ON COLUMN public.student_high_schools.is_international IS 'Trường nước ngoài (x)';
COMMENT ON COLUMN public.student_high_schools.is_private_vn IS 'Trường tư thục trong nước (x)';
COMMENT ON COLUMN public.student_high_schools.is_public_vn IS 'Trường công lập trong nước (x)';

CREATE INDEX IF NOT EXISTS idx_student_high_schools_school_name
  ON public.student_high_schools (school_name);

CREATE INDEX IF NOT EXISTS idx_student_high_schools_province
  ON public.student_high_schools (province);

CREATE OR REPLACE FUNCTION public.update_student_high_schools_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = timezone('utc'::text, now());
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_student_high_schools_updated_at ON public.student_high_schools;
CREATE TRIGGER trg_student_high_schools_updated_at
  BEFORE UPDATE ON public.student_high_schools
  FOR EACH ROW
  EXECUTE FUNCTION public.update_student_high_schools_updated_at();

ALTER TABLE public.student_high_schools ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow read student_high_schools" ON public.student_high_schools;
CREATE POLICY "Allow read student_high_schools"
  ON public.student_high_schools FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Allow insert student_high_schools" ON public.student_high_schools;
CREATE POLICY "Allow insert student_high_schools"
  ON public.student_high_schools FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "Allow update student_high_schools" ON public.student_high_schools;
CREATE POLICY "Allow update student_high_schools"
  ON public.student_high_schools FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow delete student_high_schools" ON public.student_high_schools;
CREATE POLICY "Allow delete student_high_schools"
  ON public.student_high_schools FOR DELETE TO anon, authenticated USING (true);

NOTIFY pgrst, 'reload schema';
