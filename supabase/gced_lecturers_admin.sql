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
-- 2. Ensure review & edit audit columns exist on booking / logistics tables
--    - review_note: ý kiến / đề nghị của Admin (khi duyệt, từ chối, trả về nháp)
--    - review_action: 'approved' | 'partially_approved' | 'rejected' | 'returned_to_draft' | 'edited'
--    - admin_edited_by / admin_edited_at: theo dõi khi Admin chỉnh sửa nội dung phiếu
-- ----------------------------------------------------------------------------
ALTER TABLE IF EXISTS public.gced_tutoring_bookings
  ADD COLUMN IF NOT EXISTS reviewed_by text,
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS review_note text,
  ADD COLUMN IF NOT EXISTS review_action text,
  ADD COLUMN IF NOT EXISTS admin_edited_by text,
  ADD COLUMN IF NOT EXISTS admin_edited_at timestamptz;

ALTER TABLE IF EXISTS public.gced_cod_bookings
  ADD COLUMN IF NOT EXISTS reviewed_by text,
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS review_note text,
  ADD COLUMN IF NOT EXISTS review_action text,
  ADD COLUMN IF NOT EXISTS admin_edited_by text,
  ADD COLUMN IF NOT EXISTS admin_edited_at timestamptz;

ALTER TABLE IF EXISTS public.gced_logistics_requests
  ADD COLUMN IF NOT EXISTS reviewed_by text,
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS review_note text,
  ADD COLUMN IF NOT EXISTS review_action text,
  ADD COLUMN IF NOT EXISTS admin_edited_by text,
  ADD COLUMN IF NOT EXISTS admin_edited_at timestamptz;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_class WHERE oid = to_regclass('public.gced_tutoring_bookings')) THEN
    ALTER TABLE public.gced_tutoring_bookings DROP CONSTRAINT IF EXISTS gced_tutoring_review_action_check;
    ALTER TABLE public.gced_tutoring_bookings ADD CONSTRAINT gced_tutoring_review_action_check
      CHECK (review_action IS NULL OR review_action IN ('approved', 'partially_approved', 'rejected', 'returned_to_draft', 'edited'));
  END IF;

  IF EXISTS (SELECT 1 FROM pg_class WHERE oid = to_regclass('public.gced_cod_bookings')) THEN
    ALTER TABLE public.gced_cod_bookings DROP CONSTRAINT IF EXISTS gced_cod_review_action_check;
    ALTER TABLE public.gced_cod_bookings ADD CONSTRAINT gced_cod_review_action_check
      CHECK (review_action IS NULL OR review_action IN ('approved', 'partially_approved', 'rejected', 'returned_to_draft', 'edited'));
  END IF;

  IF EXISTS (SELECT 1 FROM pg_class WHERE oid = to_regclass('public.gced_logistics_requests')) THEN
    ALTER TABLE public.gced_logistics_requests DROP CONSTRAINT IF EXISTS gced_logistics_review_action_check;
    ALTER TABLE public.gced_logistics_requests ADD CONSTRAINT gced_logistics_review_action_check
      CHECK (review_action IS NULL OR review_action IN ('approved', 'partially_approved', 'rejected', 'returned_to_draft', 'edited'));
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 3. Admin Review & Edit RLS Policies (Approve / Reject / Revert Draft / Edit)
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
  WITH CHECK (status IN ('draft', 'pending_approval', 'partially_approved', 'approved', 'rejected'));

-- ----------------------------------------------------------------------------
-- 4. Logistics Item-Level Approval Migration (mở rộng status + backfill items)
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  v_constraint text;
BEGIN
  FOR v_constraint IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    WHERE nsp.nspname = 'public'
      AND rel.relname = 'gced_logistics_requests'
      AND con.contype = 'c'
      AND pg_get_constraintdef(con.oid) ILIKE '%status%'
  LOOP
    EXECUTE format('ALTER TABLE public.gced_logistics_requests DROP CONSTRAINT IF EXISTS %I', v_constraint);
  END LOOP;
END $$;

ALTER TABLE public.gced_logistics_requests
  ADD CONSTRAINT gced_logistics_status_check
  CHECK (status IN ('draft', 'pending_approval', 'partially_approved', 'approved', 'rejected'));

UPDATE public.gced_logistics_requests
SET items = (
  SELECT jsonb_agg(
    elem || jsonb_build_object(
      'item_id', COALESCE(NULLIF(elem->>'item_id', ''), gen_random_uuid()::text),
      'item_status', COALESCE(
        NULLIF(elem->>'item_status', ''),
        CASE
          WHEN status = 'approved' THEN 'approved'
          WHEN status = 'rejected' THEN 'rejected'
          ELSE 'pending'
        END
      ),
      'approved_quantity', CASE
        WHEN elem ? 'approved_quantity' THEN elem->'approved_quantity'
        WHEN status = 'approved' THEN elem->'quantity'
        WHEN status = 'rejected' THEN '0'::jsonb
        ELSE 'null'::jsonb
      END,
      'admin_note', COALESCE(elem->'admin_note', 'null'::jsonb),
      'reviewed_by', COALESCE(elem->'reviewed_by', 'null'::jsonb),
      'reviewed_at', COALESCE(elem->'reviewed_at', 'null'::jsonb)
    )
    ORDER BY ord
  )
  FROM jsonb_array_elements(items) WITH ORDINALITY AS t(elem, ord)
)
WHERE jsonb_typeof(items) = 'array'
  AND jsonb_array_length(items) > 0;
