-- ============================================================================
-- Canvas Access Tracker — Supabase SQL Migration
-- Swinburne Vietnam (Danang) · All of Overall / Canvas Access
--
-- Chạy script này trong Supabase SQL Editor.
-- Tất cả lệnh đều idempotent (an toàn khi chạy lại, KHÔNG làm mất dữ liệu cũ).
-- ============================================================================

-- Helper trigger function (tạo mới nếu chưa có)
CREATE OR REPLACE FUNCTION public.canvas_set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = timezone('utc'::text, now());
  RETURN NEW;
END;
$$;

-- 1. Danh sách nhân sự / giảng viên (cột của bảng Matrix)
CREATE TABLE IF NOT EXISTS public.canvas_access_staff (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  handle text NOT NULL UNIQUE,               -- ví dụ: 'ducndm5', 'hadtt61'
  full_name text,
  email_fe text,                             -- ví dụ: 'ducndm5@fe.edu.vn'
  email_swin text,                           -- ví dụ: 'dangminhducnguyen@swin.edu.au'
  display_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_canvas_staff_order
  ON public.canvas_access_staff (display_order, handle);

DROP TRIGGER IF EXISTS trg_canvas_staff_updated_at ON public.canvas_access_staff;
CREATE TRIGGER trg_canvas_staff_updated_at
  BEFORE UPDATE ON public.canvas_access_staff
  FOR EACH ROW EXECUTE FUNCTION public.canvas_set_updated_at();

-- 2. Danh sách môn & link Canvas theo từng học kỳ (hàng của bảng Matrix)
CREATE TABLE IF NOT EXISTS public.canvas_access_courses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  semester text NOT NULL,                    -- định dạng 'Mmm-YY', ví dụ: 'Sep-26', 'Jan-27'
  major text NOT NULL DEFAULT '',            -- ví dụ: 'BUS', 'CS', 'MCMN', 'DES', 'GCED'
  subj_code text NOT NULL,                   -- mã môn viết hoa, ví dụ: 'MDA10008'
  subj_name text NOT NULL DEFAULT '',
  link_canvas text NOT NULL DEFAULT '',
  canvas_course_id text,                     -- tự tách ID số từ URL (ví dụ '77917')
  note text NOT NULL DEFAULT '',
  updated_by_email text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT canvas_access_courses_sem_subj_key UNIQUE (semester, subj_code)
);

CREATE INDEX IF NOT EXISTS idx_canvas_courses_semester
  ON public.canvas_access_courses (semester);

CREATE INDEX IF NOT EXISTS idx_canvas_courses_canvas_id
  ON public.canvas_access_courses (canvas_course_id);

DROP TRIGGER IF EXISTS trg_canvas_courses_updated_at ON public.canvas_access_courses;
CREATE TRIGGER trg_canvas_courses_updated_at
  BEFORE UPDATE ON public.canvas_access_courses
  FOR EACH ROW EXECUTE FUNCTION public.canvas_set_updated_at();

-- 3. Quyền truy cập Canvas theo từng ô (môn × nhân sự)
--    Giá trị hợp lệ: 'convenor' | 'ta' | 'no_access'
CREATE TABLE IF NOT EXISTS public.canvas_access_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id uuid NOT NULL REFERENCES public.canvas_access_courses(id) ON DELETE CASCADE,
  staff_handle text NOT NULL REFERENCES public.canvas_access_staff(handle) ON UPDATE CASCADE ON DELETE CASCADE,
  access_status text NOT NULL DEFAULT 'no_access'
    CHECK (access_status IN ('convenor', 'ta', 'no_access')),
  updated_by_email text,
  updated_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT canvas_access_entries_course_staff_key UNIQUE (course_id, staff_handle)
);

CREATE INDEX IF NOT EXISTS idx_canvas_entries_course
  ON public.canvas_access_entries (course_id);

CREATE INDEX IF NOT EXISTS idx_canvas_entries_staff
  ON public.canvas_access_entries (staff_handle);

DROP TRIGGER IF EXISTS trg_canvas_entries_updated_at ON public.canvas_access_entries;
CREATE TRIGGER trg_canvas_entries_updated_at
  BEFORE UPDATE ON public.canvas_access_entries
  FOR EACH ROW EXECUTE FUNCTION public.canvas_set_updated_at();

-- 4. Row Level Security (RLS)
ALTER TABLE public.canvas_access_staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.canvas_access_courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.canvas_access_entries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS canvas_staff_select_auth ON public.canvas_access_staff;
CREATE POLICY canvas_staff_select_auth ON public.canvas_access_staff
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS canvas_staff_write_auth ON public.canvas_access_staff;
CREATE POLICY canvas_staff_write_auth ON public.canvas_access_staff
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS canvas_courses_select_auth ON public.canvas_access_courses;
CREATE POLICY canvas_courses_select_auth ON public.canvas_access_courses
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS canvas_courses_write_auth ON public.canvas_access_courses;
CREATE POLICY canvas_courses_write_auth ON public.canvas_access_courses
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS canvas_entries_select_auth ON public.canvas_access_entries;
CREATE POLICY canvas_entries_select_auth ON public.canvas_access_entries
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS canvas_entries_write_auth ON public.canvas_access_entries;
CREATE POLICY canvas_entries_write_auth ON public.canvas_access_entries
  FOR ALL TO authenticated USING (true) WITH CHECK (true);
