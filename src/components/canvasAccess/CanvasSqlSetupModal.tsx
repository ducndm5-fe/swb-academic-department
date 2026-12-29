import React, { useState } from 'react';
import { Check, CheckCircle2, Copy, Database, RefreshCw, XCircle } from 'lucide-react';
import { CanvasTableState } from '../../types/canvasAccess';
import { Button, ModalShell } from '../ui';

const CANVAS_SQL_MIGRATION = `-- ============================================================================
-- Canvas Access Tracker — Supabase SQL Migration
-- Swinburne Vietnam (Danang) · All of Overall / Canvas Access
-- ============================================================================

CREATE OR REPLACE FUNCTION public.canvas_set_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = timezone('utc'::text, now());
  RETURN NEW;
END;
$$;

CREATE TABLE IF NOT EXISTS public.canvas_access_staff (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  handle text NOT NULL UNIQUE,
  full_name text,
  email_fe text,
  email_swin text,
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

CREATE TABLE IF NOT EXISTS public.canvas_access_courses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  semester text NOT NULL,
  major text NOT NULL DEFAULT '',
  subj_code text NOT NULL,
  subj_name text NOT NULL DEFAULT '',
  link_canvas text NOT NULL DEFAULT '',
  canvas_course_id text,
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
  FOR ALL TO authenticated USING (true) WITH CHECK (true);`;

interface CanvasSqlSetupModalProps {
  isOpen: boolean;
  onClose: () => void;
  tableState: CanvasTableState;
  onRecheck: () => Promise<void>;
  isLoading: boolean;
}

export const CanvasSqlSetupModal: React.FC<CanvasSqlSetupModalProps> = ({
  isOpen,
  onClose,
  tableState,
  onRecheck,
  isLoading,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(CANVAS_SQL_MIGRATION);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  const rows: Array<{ key: keyof CanvasTableState; label: string; desc: string }> = [
    { key: 'staffTable', label: 'canvas_access_staff', desc: 'Danh sách cột nhân sự & email FE/Swin' },
    { key: 'coursesTable', label: 'canvas_access_courses', desc: 'Danh sách môn & link Canvas theo kỳ' },
    { key: 'entriesTable', label: 'canvas_access_entries', desc: 'Quyền Convenor / TA / No access từng ô' },
  ];

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      title="Supabase SQL Setup · Canvas Access"
      subtitle="Chạy 1 lần trong Supabase SQL Editor để lưu đồng bộ online"
      icon={<Database className="w-4 h-4" />}
      maxWidthClass="max-w-3xl"
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {rows.map((r) => {
            const ok = tableState[r.key];
            return (
              <div
                key={r.key}
                className={`rounded-[var(--radius-md)] border px-3 py-2.5 text-xs ${
                  ok
                    ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                    : 'bg-amber-50/80 border-amber-200 text-amber-950'
                }`}
              >
                <div className="flex items-center gap-1.5 font-mono font-semibold">
                  {ok ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  ) : (
                    <XCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  )}
                  <span className="truncate">{r.label}</span>
                </div>
                <p className="text-[11px] opacity-80 mt-0.5">{r.desc}</p>
              </div>
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-2">
          <p className="text-xs text-ink-secondary">
            Script idempotent — an toàn khi chạy lại, không làm mất dữ liệu hiện có.
          </p>
          <div className="flex items-center gap-2 shrink-0">
            <Button variant="outline" size="sm" onClick={onRecheck} disabled={isLoading}>
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Kiểm tra lại</span>
            </Button>
            <Button variant="navy" size="sm" onClick={handleCopy}>
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Đã copy SQL' : 'Copy SQL'}</span>
            </Button>
          </div>
        </div>

        <pre className="max-h-[360px] overflow-auto rounded-[var(--radius-md)] border border-border-hairline bg-slate-950 text-slate-100 p-4 text-[11px] leading-relaxed font-mono select-all">
          {CANVAS_SQL_MIGRATION}
        </pre>
      </div>
    </ModalShell>
  );
};
