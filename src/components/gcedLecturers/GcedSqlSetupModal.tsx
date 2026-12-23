import React, { useState } from 'react';
import { Check, CheckCircle2, Copy, Database, AlertTriangle, RefreshCw } from 'lucide-react';
import { GcedAdminTableState } from '../../types/gcedAdmin';
import { Button, ModalShell } from '../ui';

const ADMIN_MIGRATION_SQL = `-- ============================================================================
-- Migration nhanh cho Admin Console & Chức vụ giảng viên (KHÔNG mất dữ liệu cũ)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.gced_set_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = timezone('utc'::text, now());
  RETURN NEW;
END;
$$;

CREATE TABLE IF NOT EXISTS public.gced_lecturer_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  term_code text NOT NULL DEFAULT 'Sep-26',
  lecturer_user text NOT NULL,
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

-- Nâng cấp an toàn nếu bảng đã tạo từ bản trước (KHÔNG mất dữ liệu cũ)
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

DROP TRIGGER IF EXISTS trg_gced_lecturer_roles_updated_at ON public.gced_lecturer_roles;
CREATE TRIGGER trg_gced_lecturer_roles_updated_at
  BEFORE UPDATE ON public.gced_lecturer_roles
  FOR EACH ROW EXECUTE FUNCTION public.gced_set_updated_at();

ALTER TABLE public.gced_lecturer_roles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS gced_roles_select_all ON public.gced_lecturer_roles;
CREATE POLICY gced_roles_select_all ON public.gced_lecturer_roles
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS gced_roles_admin_write ON public.gced_lecturer_roles;
CREATE POLICY gced_roles_admin_write ON public.gced_lecturer_roles
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- Cho phép Admin phê duyệt / từ chối / trả về nháp / chỉnh sửa các booking đã gửi duyệt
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

DROP POLICY IF EXISTS gced_tutoring_admin_review ON public.gced_tutoring_bookings;
CREATE POLICY gced_tutoring_admin_review ON public.gced_tutoring_bookings
  FOR UPDATE TO authenticated USING (true)
  WITH CHECK (status IN ('draft', 'pending_approval', 'approved', 'rejected'));

DROP POLICY IF EXISTS gced_cod_admin_review ON public.gced_cod_bookings;
CREATE POLICY gced_cod_admin_review ON public.gced_cod_bookings
  FOR UPDATE TO authenticated USING (true)
  WITH CHECK (status IN ('draft', 'pending_approval', 'approved', 'rejected'));

DROP POLICY IF EXISTS gced_logistics_admin_review ON public.gced_logistics_requests;
CREATE POLICY gced_logistics_admin_review ON public.gced_logistics_requests
  FOR UPDATE TO authenticated USING (true)
  WITH CHECK (status IN ('draft', 'pending_approval', 'partially_approved', 'approved', 'rejected'));

-- Mở rộng status CHECK & backfill item-level approval cho gced_logistics_requests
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
  AND jsonb_array_length(items) > 0;`;

const TABLE_LABELS: Array<{ key: keyof GcedAdminTableState; name: string; purpose: string }> = [
  { key: 'lecturerRoles', name: 'gced_lecturer_roles', purpose: 'Bảng chức vụ GV (Programme Head / Unit Chair)' },
  { key: 'rolesTermScoped', name: 'roles.term_code', purpose: 'Phân quyền chức vụ theo từng học kỳ' },
  { key: 'tutoringBookings', name: 'gced_tutoring_bookings', purpose: 'Đăng ký Tutoring & duyệt' },
  { key: 'codBookings', name: 'gced_cod_bookings', purpose: 'Đăng ký COD & duyệt' },
  { key: 'logisticsRequests', name: 'gced_logistics_requests', purpose: 'Đề xuất vật tư sự kiện' },
  { key: 'studentWeeklyReports', name: 'gced_student_weekly_reports', purpose: 'Nhận xét SV hàng tuần' },
  { key: 'classWeeklyReports', name: 'gced_class_weekly_reports', purpose: 'Nhận xét lớp hàng tuần' },
  { key: 'reviewAuditColumns', name: 'review_action / admin_edited_*', purpose: 'Lưu loại thao tác duyệt & lịch sử Admin sửa phiếu' },
];

interface GcedSqlSetupModalProps {
  isOpen: boolean;
  onClose: () => void;
  tableState: GcedAdminTableState;
  onRecheck: () => void;
  isLoading?: boolean;
}

export const GcedSqlSetupModal: React.FC<GcedSqlSetupModalProps> = ({
  isOpen,
  onClose,
  tableState,
  onRecheck,
  isLoading,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(ADMIN_MIGRATION_SQL);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      title="Supabase SQL Schema — GCED Lecturers Admin"
      subtitle="Quản lý bảng chức vụ giảng viên (gced_lecturer_roles) và quyền phê duyệt Admin"
      icon={<Database className="w-4 h-4" />}
      maxWidthClass="max-w-3xl"
      headerActions={
        <div className="flex items-center gap-1.5">
          <Button variant="outline" size="sm" onClick={onRecheck} disabled={isLoading}>
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Kiểm tra lại</span>
          </Button>
          <Button variant="primary" size="sm" onClick={handleCopy}>
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5" />
                <span>Đã copy SQL</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Copy Migration</span>
              </>
            )}
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Table status grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {TABLE_LABELS.map((tbl) => {
            const ok = tableState[tbl.key];
            return (
              <div
                key={tbl.key}
                className={`rounded-[var(--radius-md)] border px-3 py-2 text-[11px] flex items-start gap-2 ${
                  ok
                    ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                    : 'bg-amber-50/80 border-amber-300 text-amber-900'
                }`}
              >
                {ok ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <div className="font-mono font-bold truncate">{tbl.name}</div>
                  <div className="text-[10.5px] opacity-85">{tbl.purpose}</div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="text-xs text-ink-secondary leading-relaxed">
          Chạy đoạn SQL dưới đây trong <strong>Supabase SQL Editor</strong> để thêm/nâng cấp bảng{' '}
          <code className="font-mono text-ink-primary">gced_lecturer_roles</code> theo{' '}
          <strong>từng học kỳ (term_code)</strong>, bổ sung chức vụ{' '}
          <strong>Programme Head</strong> (không ràng 8h) và <strong>Unit Chair</strong> (ràng
          8h), cùng quyền Admin <strong>Approve / Reject / Revert Draft</strong>. Script an toàn
          khi chạy lại và <strong>không xóa dữ liệu cũ</strong>.
        </div>

        <pre className="text-[11px] leading-relaxed font-mono bg-slate-900 text-slate-100 p-4 rounded-[var(--radius-md)] overflow-x-auto max-h-[380px]">
          {ADMIN_MIGRATION_SQL}
        </pre>
      </div>
    </ModalShell>
  );
};
