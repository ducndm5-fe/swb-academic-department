-- =============================================================================
-- Migration: Quản lý Quyết định sinh viên (NE, MAJOR, DO, REBACK, GRAD) + Lưu file
-- An toàn khi chạy lại nhiều lần (idempotent).
--
-- Chạy 1 lần trong Supabase Dashboard -> SQL Editor:
--   1. Thêm/đảm bảo 5 cột quyết định + timestamp cập nhật trên public.core_students
--   2. Tạo bảng public.student_decisions (lưu metadata & file quyết định đã upload)
--   3. Nâng cấp CHECK constraint cho decision_type (thêm MAJOR) nếu bảng đã tồn tại
--   4. Tạo bảng public.student_decision_students (lưu danh sách SV gắn với từng QĐ)
--   5. Bật RLS policies phù hợp với ứng dụng
--   6. Tạo Storage bucket 'student-decisions' để lưu file PDF/DOC/DOCX/ảnh quyết định
-- =============================================================================

-- 1. Cột số quyết định trên bảng public.core_students
ALTER TABLE public.core_students
  ADD COLUMN IF NOT EXISTS decision_ne text,
  ADD COLUMN IF NOT EXISTS decision_major text,
  ADD COLUMN IF NOT EXISTS decision_do text,
  ADD COLUMN IF NOT EXISTS decision_reback text,
  ADD COLUMN IF NOT EXISTS decision_graduated text,
  ADD COLUMN IF NOT EXISTS decisions_updated_at timestamptz;

COMMENT ON COLUMN public.core_students.decision_ne IS 'Số quyết định nhập học / chuyển vào (NE)';
COMMENT ON COLUMN public.core_students.decision_major IS 'Số quyết định chuyển lên chuyên ngành / từ NE lên MAJOR (MAJOR)';
COMMENT ON COLUMN public.core_students.decision_do IS 'Số quyết định thôi học / chuyển cơ sở (DO)';
COMMENT ON COLUMN public.core_students.decision_reback IS 'Số quyết định nhập học trở lại đối với SV đã DO (REBACK)';
COMMENT ON COLUMN public.core_students.decision_graduated IS 'Số quyết định tốt nghiệp (GRAD)';
COMMENT ON COLUMN public.core_students.decisions_updated_at IS 'Thời điểm gần nhất cập nhật số quyết định trong hệ thống';

-- 2. Bảng lưu danh sách văn bản Quyết định & file đính kèm
CREATE TABLE IF NOT EXISTS public.student_decisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  decision_number text NOT NULL,
  decision_type text NOT NULL CHECK (decision_type IN ('NE', 'MAJOR', 'DO', 'REBACK', 'GRAD')),
  title text,
  issued_date date,
  notes text,
  file_name text,
  file_path text,
  file_size bigint,
  mime_type text,
  created_by_email text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now())
);

-- Đảm bảo CHECK constraint chấp nhận MAJOR ngay cả khi bảng đã được tạo từ bản cũ
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.student_decisions'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%decision_type%'
  LOOP
    EXECUTE format('ALTER TABLE public.student_decisions DROP CONSTRAINT %I', r.conname);
  END LOOP;

  ALTER TABLE public.student_decisions
    ADD CONSTRAINT student_decisions_decision_type_check
    CHECK (decision_type IN ('NE', 'MAJOR', 'DO', 'REBACK', 'GRAD'));
END $$;

CREATE INDEX IF NOT EXISTS idx_student_decisions_type
  ON public.student_decisions (decision_type);

CREATE INDEX IF NOT EXISTS idx_student_decisions_number
  ON public.student_decisions (decision_number);

CREATE INDEX IF NOT EXISTS idx_student_decisions_created_at
  ON public.student_decisions (created_at DESC);

CREATE OR REPLACE FUNCTION public.update_student_decisions_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = timezone('utc'::text, now());
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_student_decisions_updated_at ON public.student_decisions;
CREATE TRIGGER trg_student_decisions_updated_at
  BEFORE UPDATE ON public.student_decisions
  FOR EACH ROW
  EXECUTE FUNCTION public.update_student_decisions_updated_at();

-- 3. Bảng nối Quyết định <-> Sinh viên (giữ lịch sử nhiều quyết định / file đính kèm)
CREATE TABLE IF NOT EXISTS public.student_decision_students (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  decision_id uuid NOT NULL REFERENCES public.student_decisions(id) ON DELETE CASCADE,
  student_code text NOT NULL REFERENCES public.core_students(student_code) ON DELETE CASCADE,
  assigned_by_email text,
  assigned_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  UNIQUE (decision_id, student_code)
);

CREATE INDEX IF NOT EXISTS idx_student_decision_students_decision
  ON public.student_decision_students (decision_id);

CREATE INDEX IF NOT EXISTS idx_student_decision_students_code
  ON public.student_decision_students (student_code);

-- 4. RLS Policies cho 2 bảng mới
ALTER TABLE public.student_decisions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow read student_decisions" ON public.student_decisions;
CREATE POLICY "Allow read student_decisions"
  ON public.student_decisions FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Allow insert student_decisions" ON public.student_decisions;
CREATE POLICY "Allow insert student_decisions"
  ON public.student_decisions FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "Allow update student_decisions" ON public.student_decisions;
CREATE POLICY "Allow update student_decisions"
  ON public.student_decisions FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow delete student_decisions" ON public.student_decisions;
CREATE POLICY "Allow delete student_decisions"
  ON public.student_decisions FOR DELETE TO anon, authenticated USING (true);

ALTER TABLE public.student_decision_students ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow read student_decision_students" ON public.student_decision_students;
CREATE POLICY "Allow read student_decision_students"
  ON public.student_decision_students FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Allow insert student_decision_students" ON public.student_decision_students;
CREATE POLICY "Allow insert student_decision_students"
  ON public.student_decision_students FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "Allow update student_decision_students" ON public.student_decision_students;
CREATE POLICY "Allow update student_decision_students"
  ON public.student_decision_students FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow delete student_decision_students" ON public.student_decision_students;
CREATE POLICY "Allow delete student_decision_students"
  ON public.student_decision_students FOR DELETE TO anon, authenticated USING (true);

-- 5. Storage Bucket 'student-decisions' lưu file quyết định (tối đa 20MB)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'student-decisions',
  'student-decisions',
  true,
  20971520,
  ARRAY[
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'image/jpeg',
    'image/png',
    'image/webp'
  ]
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Public read student-decisions" ON storage.objects;
CREATE POLICY "Public read student-decisions"
  ON storage.objects FOR SELECT TO anon, authenticated
  USING (bucket_id = 'student-decisions');

DROP POLICY IF EXISTS "Allow upload student-decisions" ON storage.objects;
CREATE POLICY "Allow upload student-decisions"
  ON storage.objects FOR INSERT TO anon, authenticated
  WITH CHECK (bucket_id = 'student-decisions');

DROP POLICY IF EXISTS "Allow update student-decisions" ON storage.objects;
CREATE POLICY "Allow update student-decisions"
  ON storage.objects FOR UPDATE TO anon, authenticated
  USING (bucket_id = 'student-decisions')
  WITH CHECK (bucket_id = 'student-decisions');

DROP POLICY IF EXISTS "Allow delete student-decisions" ON storage.objects;
CREATE POLICY "Allow delete student-decisions"
  ON storage.objects FOR DELETE TO anon, authenticated
  USING (bucket_id = 'student-decisions');

-- Làm mới schema cache cho PostgREST
NOTIFY pgrst, 'reload schema';
