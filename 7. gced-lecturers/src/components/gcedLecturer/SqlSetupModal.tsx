/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { Copy, Check, Database, CheckCircle2, AlertCircle } from 'lucide-react';
import { TableSyncState } from '../../types/gcedPortal';
import { Button, ModalShell } from '../ui';

const MIGRATION_SQL = `-- GCED Lecturers Portal — Supabase Migration (Idempotent)
-- Paste and run once in Supabase SQL Editor.

CREATE OR REPLACE FUNCTION public.gced_set_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = timezone('utc'::text, now());
  RETURN NEW;
END;
$$;

-- 1. Student Performance Weekly Report (multi-lecturer)
CREATE TABLE IF NOT EXISTS public.gced_student_weekly_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  term_code text NOT NULL,
  semester text NOT NULL,
  year integer NOT NULL,
  half text NOT NULL DEFAULT '',
  class_name text NOT NULL,
  week_number integer NOT NULL CHECK (week_number >= 1 AND week_number <= 30),
  week_start date,
  week_end date,
  student_key text NOT NULL,
  student_code text,
  student_name text,
  lecturer_user text NOT NULL,
  lecturer_name text,
  rating text DEFAULT '',
  comment text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT gced_student_weekly_unique
    UNIQUE (term_code, class_name, week_number, student_key, lecturer_user)
);

-- 2. Class Performance Weekly Report (multi-lecturer)
CREATE TABLE IF NOT EXISTS public.gced_class_weekly_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  term_code text NOT NULL,
  semester text NOT NULL,
  year integer NOT NULL,
  half text NOT NULL DEFAULT '',
  class_name text NOT NULL,
  week_number integer NOT NULL CHECK (week_number >= 1 AND week_number <= 30),
  week_start date,
  week_end date,
  lecturer_user text NOT NULL,
  lecturer_name text,
  overall_status text DEFAULT '',
  comment text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT gced_class_weekly_unique
    UNIQUE (term_code, class_name, week_number, lecturer_user)
);

-- 3. Tutoring Bookings (locked after Send for Approval)
CREATE TABLE IF NOT EXISTS public.gced_tutoring_bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  term_code text NOT NULL,
  semester text NOT NULL,
  year integer NOT NULL,
  lecturer_user text NOT NULL,
  lecturer_name text,
  lecturer_email text,
  booking_date date NOT NULL,
  time_from text NOT NULL,
  time_to text NOT NULL,
  total_hours numeric(6,2) NOT NULL CHECK (total_hours > 0),
  room_location text NOT NULL,
  scope_type text NOT NULL CHECK (scope_type IN ('full_class', 'by_students')),
  class_name text NOT NULL,
  selected_students jsonb NOT NULL DEFAULT '[]'::jsonb,
  topic text NOT NULL,
  notes text DEFAULT '',
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'pending_approval', 'approved', 'rejected')),
  submitted_at timestamptz,
  reviewed_by text,
  reviewed_at timestamptz,
  review_note text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now())
);

-- 4. COD Bookings (locked after Send for Approval)
CREATE TABLE IF NOT EXISTS public.gced_cod_bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  term_code text NOT NULL,
  semester text NOT NULL,
  year integer NOT NULL,
  lecturer_user text NOT NULL,
  lecturer_name text,
  lecturer_email text,
  booking_date date NOT NULL,
  time_from text NOT NULL,
  time_to text NOT NULL,
  total_hours numeric(6,2) NOT NULL CHECK (total_hours > 0),
  room_location text NOT NULL,
  details text NOT NULL,
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'pending_approval', 'approved', 'rejected')),
  submitted_at timestamptz,
  reviewed_by text,
  reviewed_at timestamptz,
  review_note text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now())
);

-- 5. Project Logistics Requests (>= 4 days advance notice)
CREATE TABLE IF NOT EXISTS public.gced_logistics_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  term_code text NOT NULL,
  semester text NOT NULL,
  year integer NOT NULL,
  lecturer_user text NOT NULL,
  lecturer_name text,
  lecturer_email text,
  event_title text NOT NULL,
  class_name text DEFAULT '',
  use_date date NOT NULL,
  time_window text DEFAULT '',
  location text DEFAULT '',
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  additional_notes text DEFAULT '',
  policy_acknowledged boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'pending_approval', 'approved', 'rejected')),
  submitted_at timestamptz,
  reviewed_by text,
  reviewed_at timestamptz,
  review_note text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now())
);

-- Triggers
DROP TRIGGER IF EXISTS trg_gced_swr_updated_at ON public.gced_student_weekly_reports;
CREATE TRIGGER trg_gced_swr_updated_at BEFORE UPDATE ON public.gced_student_weekly_reports
  FOR EACH ROW EXECUTE FUNCTION public.gced_set_updated_at();

DROP TRIGGER IF EXISTS trg_gced_cwr_updated_at ON public.gced_class_weekly_reports;
CREATE TRIGGER trg_gced_cwr_updated_at BEFORE UPDATE ON public.gced_class_weekly_reports
  FOR EACH ROW EXECUTE FUNCTION public.gced_set_updated_at();

DROP TRIGGER IF EXISTS trg_gced_tutoring_updated_at ON public.gced_tutoring_bookings;
CREATE TRIGGER trg_gced_tutoring_updated_at BEFORE UPDATE ON public.gced_tutoring_bookings
  FOR EACH ROW EXECUTE FUNCTION public.gced_set_updated_at();

DROP TRIGGER IF EXISTS trg_gced_cod_updated_at ON public.gced_cod_bookings;
CREATE TRIGGER trg_gced_cod_updated_at BEFORE UPDATE ON public.gced_cod_bookings
  FOR EACH ROW EXECUTE FUNCTION public.gced_set_updated_at();

DROP TRIGGER IF EXISTS trg_gced_logistics_updated_at ON public.gced_logistics_requests;
CREATE TRIGGER trg_gced_logistics_updated_at BEFORE UPDATE ON public.gced_logistics_requests
  FOR EACH ROW EXECUTE FUNCTION public.gced_set_updated_at();

-- Row Level Security (RLS)
ALTER TABLE public.gced_student_weekly_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gced_class_weekly_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gced_tutoring_bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gced_cod_bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gced_logistics_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS gced_swr_auth_all ON public.gced_student_weekly_reports;
CREATE POLICY gced_swr_auth_all ON public.gced_student_weekly_reports
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS gced_cwr_auth_all ON public.gced_class_weekly_reports;
CREATE POLICY gced_cwr_auth_all ON public.gced_class_weekly_reports
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS gced_tutoring_select ON public.gced_tutoring_bookings;
CREATE POLICY gced_tutoring_select ON public.gced_tutoring_bookings FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS gced_tutoring_insert ON public.gced_tutoring_bookings;
CREATE POLICY gced_tutoring_insert ON public.gced_tutoring_bookings FOR INSERT TO authenticated WITH CHECK (status IN ('draft', 'pending_approval'));
DROP POLICY IF EXISTS gced_tutoring_update_draft ON public.gced_tutoring_bookings;
CREATE POLICY gced_tutoring_update_draft ON public.gced_tutoring_bookings FOR UPDATE TO authenticated USING (status = 'draft') WITH CHECK (status IN ('draft', 'pending_approval'));
DROP POLICY IF EXISTS gced_tutoring_delete_draft ON public.gced_tutoring_bookings;
CREATE POLICY gced_tutoring_delete_draft ON public.gced_tutoring_bookings FOR DELETE TO authenticated USING (status = 'draft');

DROP POLICY IF EXISTS gced_cod_select ON public.gced_cod_bookings;
CREATE POLICY gced_cod_select ON public.gced_cod_bookings FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS gced_cod_insert ON public.gced_cod_bookings;
CREATE POLICY gced_cod_insert ON public.gced_cod_bookings FOR INSERT TO authenticated WITH CHECK (status IN ('draft', 'pending_approval'));
DROP POLICY IF EXISTS gced_cod_update_draft ON public.gced_cod_bookings;
CREATE POLICY gced_cod_update_draft ON public.gced_cod_bookings FOR UPDATE TO authenticated USING (status = 'draft') WITH CHECK (status IN ('draft', 'pending_approval'));
DROP POLICY IF EXISTS gced_cod_delete_draft ON public.gced_cod_bookings;
CREATE POLICY gced_cod_delete_draft ON public.gced_cod_bookings FOR DELETE TO authenticated USING (status = 'draft');

DROP POLICY IF EXISTS gced_logistics_select ON public.gced_logistics_requests;
CREATE POLICY gced_logistics_select ON public.gced_logistics_requests FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS gced_logistics_insert ON public.gced_logistics_requests;
CREATE POLICY gced_logistics_insert ON public.gced_logistics_requests FOR INSERT TO authenticated
  WITH CHECK (status = 'draft' OR (status = 'pending_approval' AND use_date >= (CURRENT_DATE + INTERVAL '4 days')::date));
DROP POLICY IF EXISTS gced_logistics_update_draft ON public.gced_logistics_requests;
CREATE POLICY gced_logistics_update_draft ON public.gced_logistics_requests FOR UPDATE TO authenticated
  USING (status = 'draft')
  WITH CHECK (status = 'draft' OR (status = 'pending_approval' AND use_date >= (CURRENT_DATE + INTERVAL '4 days')::date));
DROP POLICY IF EXISTS gced_logistics_delete_draft ON public.gced_logistics_requests;
CREATE POLICY gced_logistics_delete_draft ON public.gced_logistics_requests FOR DELETE TO authenticated USING (status = 'draft');`;

const LECTURER_DISCOVERY_SQL = `-- List all EGC / GCS lecturers from sched_list to create @fpt.edu.vn auth accounts
SELECT DISTINCT
  lower(split_part(trim(u), '@', 1)) AS local_user,
  lower(split_part(trim(u), '@', 1)) || '@fpt.edu.vn' AS suggested_email
FROM (
  SELECT lecturer1 AS u FROM public.sched_list WHERE class ~* '^(EGC|GCS)' AND lecturer1 IS NOT NULL AND trim(lecturer1) <> ''
  UNION
  SELECT lecturer2 AS u FROM public.sched_list WHERE class ~* '^(EGC|GCS)' AND lecturer2 IS NOT NULL AND trim(lecturer2) <> ''
) t
ORDER BY local_user;`;

interface SqlSetupModalProps {
  isOpen: boolean;
  onClose: () => void;
  tableState: TableSyncState;
  onRecheck: () => Promise<void>;
}

export const SqlSetupModal: React.FC<SqlSetupModalProps> = ({
  isOpen,
  onClose,
  tableState,
  onRecheck,
}) => {
  const [copied, setCopied] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  const items = [
    { key: 'studentWeeklyReports', name: 'gced_student_weekly_reports', ok: tableState.studentWeeklyReports },
    { key: 'classWeeklyReports', name: 'gced_class_weekly_reports', ok: tableState.classWeeklyReports },
    { key: 'tutoringBookings', name: 'gced_tutoring_bookings', ok: tableState.tutoringBookings },
    { key: 'codBookings', name: 'gced_cod_bookings', ok: tableState.codBookings },
    { key: 'logisticsRequests', name: 'gced_logistics_requests', ok: tableState.logisticsRequests },
  ];

  const handleCopy = async (id: string, sql: string) => {
    try {
      await navigator.clipboard.writeText(sql);
      setCopied(id);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      // ignore
    }
  };

  const handleRecheck = async () => {
    setChecking(true);
    try {
      await onRecheck();
    } finally {
      setChecking(false);
    }
  };

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      title="Supabase Database Setup (SQL)"
      subtitle="Run once in your existing Supabase SQL Editor to enable full cloud sync"
      icon={<Database className="w-4 h-4" />}
      maxWidthClass="max-w-3xl"
      footer={
        <>
          <Button variant="outline" onClick={handleRecheck} loading={checking}>
            {checking ? 'Checking…' : 'Recheck Tables'}
          </Button>
          <Button variant="primary" onClick={onClose}>
            Done
          </Button>
        </>
      }
    >
      <div className="space-y-5 text-xs">
        {/* Table Status List */}
        <div>
          <h3 className="font-bold text-ink-primary mb-2">New Table Status</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {items.map((it) => (
              <div
                key={it.key}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-[var(--radius-md)] border border-border-hairline bg-surface-subtle/50"
              >
                <span className="font-mono text-[11px] text-ink-primary truncate">{it.name}</span>
                {it.ok ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-status-completed shrink-0">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Ready</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-status-warning shrink-0">
                    <AlertCircle className="w-3.5 h-3.5" />
                    <span>Not created</span>
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Main Migration SQL */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <h3 className="font-bold text-ink-primary">1. Create Tables &amp; RLS Policies</h3>
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleCopy('migration', MIGRATION_SQL)}
            >
              {copied === 'migration' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied === 'migration' ? 'Copied SQL' : 'Copy SQL'}</span>
            </Button>
          </div>
          <pre className="max-h-64 overflow-auto p-3 rounded-[var(--radius-md)] bg-slate-950 text-slate-100 text-[11px] font-mono leading-relaxed">
            {MIGRATION_SQL}
          </pre>
        </div>

        {/* Helper Lecturer Discovery SQL */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <h3 className="font-bold text-ink-primary">
              2. List EGC / GCS Lecturer Accounts to Create
            </h3>
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleCopy('discovery', LECTURER_DISCOVERY_SQL)}
            >
              {copied === 'discovery' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied === 'discovery' ? 'Copied' : 'Copy Query'}</span>
            </Button>
          </div>
          <pre className="overflow-auto p-3 rounded-[var(--radius-md)] bg-slate-950 text-slate-100 text-[11px] font-mono leading-relaxed">
            {LECTURER_DISCOVERY_SQL}
          </pre>
        </div>
      </div>
    </ModalShell>
  );
};
