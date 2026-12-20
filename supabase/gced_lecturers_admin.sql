-- ============================================================================
-- GCED Lecturers Admin Console — Supabase SQL Migration
-- Swinburne Vietnam (Danang) · Global Citizenship Education Department
--
-- Chạy script này trong Supabase SQL Editor.
-- Tất cả lệnh đều idempotent (an toàn khi chạy lại, KHÔNG làm mất dữ liệu cũ).
-- ============================================================================

-- Helper trigger function
CREATE OR REPLACE FUNCTION public.gced_set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = timezone('utc'::text, now());
  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 1. Lecturer Positions / Roles theo TỪNG HỌC KỲ & Teaching Hours Report Quota
--    - 'unit_chair'     => mặc định ràng 8h (COD + Tutoring)
--    - 'programme_head' => chức vụ hiển thị (không ràng 8h)
--    - Các chức vụ khác => mặc định miễn ràng 8h (có thể bật thủ công nếu cần)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.gced_lecturer_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  term_code text NOT NULL DEFAULT 'Sep-26',       -- e.g. 'Sep-26', 'May-26', 'Jan-27'
  lecturer_user text NOT NULL,                    -- normalized handle (e.g. 'locnth')
  lecturer_name text,
  lecturer_email text,
  position text NOT NULL DEFAULT 'lecturer'
    CHECK (position IN ('programme_head', 'unit_chair', 'lecturer', 'coordinator', 'tutor')),
  require_cod_tutor_hours boolean NOT NULL DEFAULT false,
  min_required_hours numeric(5,2) NOT NULL DEFAULT 8 CHECK (min_required_hours >= 0),
  notes text NOT NULL DEFAULT '',
  updated_by_email text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT gced_lecturer_roles_term_user_key UNIQUE (term_code, lecturer_user)
);

-- Nâng cấp an toàn nếu bảng đã tồn tại từ bản trước (không mất dữ liệu cũ)
ALTER TABLE public.gced_lecturer_roles
  ADD COLUMN IF NOT EXISTS term_code text NOT NULL DEFAULT 'Sep-26';

ALTER TABLE public.gced_lecturer_roles
  DROP CONSTRAINT IF EXISTS gced_lecturer_roles_lecturer_user_key;

ALTER TABLE public.gced_lecturer_roles
  DROP CONSTRAINT IF EXISTS gced_lecturer_roles_position_check;

ALTER TABLE public.gced_lecturer_roles
  ADD CONSTRAINT gced_lecturer_roles_position_check
  CHECK (position IN ('programme_head', 'unit_chair', 'lecturer', 'coordinator', 'tutor'));

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'gced_lecturer_roles_term_user_key'
      AND conrelid = 'public.gced_lecturer_roles'::regclass
  ) THEN
    ALTER TABLE public.gced_lecturer_roles
      ADD CONSTRAINT gced_lecturer_roles_term_user_key UNIQUE (term_code, lecturer_user);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_gced_lecturer_roles_term
  ON public.gced_lecturer_roles (term_code);

CREATE INDEX IF NOT EXISTS idx_gced_lecturer_roles_position
  ON public.gced_lecturer_roles (position);

DROP TRIGGER IF EXISTS trg_gced_lecturer_roles_updated_at ON public.gced_lecturer_roles;
CREATE TRIGGER trg_gced_lecturer_roles_updated_at
  BEFORE UPDATE ON public.gced_lecturer_roles
  FOR EACH ROW EXECUTE FUNCTION public.gced_set_updated_at();

ALTER TABLE public.gced_lecturer_roles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS gced_roles_select_all ON public.gced_lecturer_roles;
CREATE POLICY gced_roles_select_all ON public.gced_lecturer_roles
  FOR SELECT TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS gced_roles_admin_write ON public.gced_lecturer_roles;
CREATE POLICY gced_roles_admin_write ON public.gced_lecturer_roles
  FOR ALL TO authenticated
  USING (true)
  WITH CHECK (true);

-- ----------------------------------------------------------------------------
-- 2. Ensure review audit columns exist on booking / logistics tables
-- ----------------------------------------------------------------------------
ALTER TABLE IF EXISTS public.gced_tutoring_bookings
  ADD COLUMN IF NOT EXISTS reviewed_by text,
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS review_note text;

ALTER TABLE IF EXISTS public.gced_cod_bookings
  ADD COLUMN IF NOT EXISTS reviewed_by text,
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS review_note text;

ALTER TABLE IF EXISTS public.gced_logistics_requests
  ADD COLUMN IF NOT EXISTS reviewed_by text,
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS review_note text;

-- ----------------------------------------------------------------------------
-- 3. Admin Review RLS Policies (cho phép Admin Approve / Reject / Revert Draft)
--    Lưu ý: Nếu muốn giới hạn chặt theo danh sách email Admin, thay `USING (true)`
--    bằng `USING ((auth.jwt() ->> 'email') IN ('ducndm5@fpt.edu.vn', ...))`.
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS gced_tutoring_admin_review ON public.gced_tutoring_bookings;
CREATE POLICY gced_tutoring_admin_review ON public.gced_tutoring_bookings
  FOR UPDATE TO authenticated
  USING (true)
  WITH CHECK (status IN ('draft', 'pending_approval', 'approved', 'rejected'));

DROP POLICY IF EXISTS gced_cod_admin_review ON public.gced_cod_bookings;
CREATE POLICY gced_cod_admin_review ON public.gced_cod_bookings
  FOR UPDATE TO authenticated
  USING (true)
  WITH CHECK (status IN ('draft', 'pending_approval', 'approved', 'rejected'));

DROP POLICY IF EXISTS gced_logistics_admin_review ON public.gced_logistics_requests;
CREATE POLICY gced_logistics_admin_review ON public.gced_logistics_requests
  FOR UPDATE TO authenticated
  USING (true)
  WITH CHECK (status IN ('draft', 'pending_approval', 'approved', 'rejected'));
