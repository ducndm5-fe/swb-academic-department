import { supabase, isSupabaseConfigured } from '../lib/supabase';

export type FeProgramGroup = 'GC' | 'BUS' | 'MCMN' | 'CS';

export interface FeReportPeriod {
  id: string;
  year: number;
  month: number;
  label: string;
  notes?: string;
  created_by_email?: string;
  created_at?: string;
  updated_at?: string;
}

export interface FeReportEntry {
  id?: string;
  period_id: string;
  category_key: string;
  program_group: FeProgramGroup;
  student_code: string;
  full_name: string;
  student_code_au: string;
  intake_course: string;
  status: string;
  major: string;
  notes?: string;
  updated_by_email?: string;
  created_at?: string;
  updated_at?: string;
}

export const FE_REPORT_SQL_MIGRATION = `-- Migration: FE Monthly Report (All of overall -> FE report)
CREATE TABLE IF NOT EXISTS public.fe_report_periods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  year integer NOT NULL CHECK (year >= 2000 AND year <= 2100),
  month integer NOT NULL CHECK (month >= 1 AND month <= 12),
  label text NOT NULL DEFAULT '',
  notes text,
  created_by_email text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT fe_report_periods_year_month_unique UNIQUE (year, month)
);

CREATE TABLE IF NOT EXISTS public.fe_report_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  period_id uuid NOT NULL REFERENCES public.fe_report_periods(id) ON DELETE CASCADE,
  category_key text NOT NULL,
  program_group text NOT NULL CHECK (program_group IN ('GC', 'BUS', 'MCMN', 'CS')),
  student_code text NOT NULL,
  full_name text NOT NULL DEFAULT '',
  student_code_au text NOT NULL DEFAULT '',
  intake_course text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT '',
  major text NOT NULL DEFAULT '',
  notes text,
  updated_by_email text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT fe_report_entries_unique UNIQUE (period_id, category_key, program_group, student_code)
);

CREATE INDEX IF NOT EXISTS idx_fe_report_entries_period
  ON public.fe_report_entries (period_id);

CREATE INDEX IF NOT EXISTS idx_fe_report_entries_period_cat
  ON public.fe_report_entries (period_id, category_key, program_group);

CREATE INDEX IF NOT EXISTS idx_fe_report_entries_student
  ON public.fe_report_entries (student_code);

CREATE OR REPLACE FUNCTION public.update_fe_report_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = timezone('utc'::text, now());
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_fe_report_periods_updated_at ON public.fe_report_periods;
CREATE TRIGGER trg_fe_report_periods_updated_at
  BEFORE UPDATE ON public.fe_report_periods
  FOR EACH ROW
  EXECUTE FUNCTION public.update_fe_report_updated_at();

DROP TRIGGER IF EXISTS trg_fe_report_entries_updated_at ON public.fe_report_entries;
CREATE TRIGGER trg_fe_report_entries_updated_at
  BEFORE UPDATE ON public.fe_report_entries
  FOR EACH ROW
  EXECUTE FUNCTION public.update_fe_report_updated_at();

ALTER TABLE public.fe_report_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fe_report_entries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow read fe_report_periods" ON public.fe_report_periods;
CREATE POLICY "Allow read fe_report_periods"
  ON public.fe_report_periods FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Allow insert fe_report_periods" ON public.fe_report_periods;
CREATE POLICY "Allow insert fe_report_periods"
  ON public.fe_report_periods FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "Allow update fe_report_periods" ON public.fe_report_periods;
CREATE POLICY "Allow update fe_report_periods"
  ON public.fe_report_periods FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow delete fe_report_periods" ON public.fe_report_periods;
CREATE POLICY "Allow delete fe_report_periods"
  ON public.fe_report_periods FOR DELETE TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Allow read fe_report_entries" ON public.fe_report_entries;
CREATE POLICY "Allow read fe_report_entries"
  ON public.fe_report_entries FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Allow insert fe_report_entries" ON public.fe_report_entries;
CREATE POLICY "Allow insert fe_report_entries"
  ON public.fe_report_entries FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "Allow update fe_report_entries" ON public.fe_report_entries;
CREATE POLICY "Allow update fe_report_entries"
  ON public.fe_report_entries FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow delete fe_report_entries" ON public.fe_report_entries;
CREATE POLICY "Allow delete fe_report_entries"
  ON public.fe_report_entries FOR DELETE TO anon, authenticated USING (true);

NOTIFY pgrst, 'reload schema';`;

function isMissingFeTableError(err: any): boolean {
  const code = String(err?.code || '');
  const msg = String(err?.message || err?.details || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    ((msg.includes('fe_report_periods') || msg.includes('fe_report_entries')) &&
      (msg.includes('does not exist') || msg.includes('could not find')))
  );
}

export async function loadFeReportPeriods(): Promise<{
  periods: FeReportPeriod[];
  hasTable: boolean;
}> {
  if (!isSupabaseConfigured()) {
    return { periods: [], hasTable: false };
  }

  const { data, error } = await supabase
    .from('fe_report_periods')
    .select('id, year, month, label, notes, created_by_email, created_at, updated_at')
    .order('year', { ascending: false })
    .order('month', { ascending: false });

  if (error) {
    if (isMissingFeTableError(error)) {
      return { periods: [], hasTable: false };
    }
    throw new Error(`Không thể tải danh sách đợt báo cáo FE: ${error.message}`);
  }

  return {
    periods: (data || []).map((r) => ({
      id: String(r.id),
      year: Number(r.year),
      month: Number(r.month),
      label: String(r.label || `Tháng ${String(r.month).padStart(2, '0')}/${r.year}`),
      notes: r.notes ? String(r.notes) : undefined,
      created_by_email: r.created_by_email ? String(r.created_by_email) : undefined,
      created_at: r.created_at ? String(r.created_at) : undefined,
      updated_at: r.updated_at ? String(r.updated_at) : undefined,
    })),
    hasTable: true,
  };
}

export async function createFeReportPeriod(input: {
  year: number;
  month: number;
  label?: string;
  notes?: string;
  createdByEmail?: string;
}): Promise<FeReportPeriod> {
  if (!isSupabaseConfigured()) {
    throw new Error('Supabase chưa được cấu hình.');
  }
  const cleanLabel =
    input.label?.trim() || `Tháng ${String(input.month).padStart(2, '0')}/${input.year}`;

  const { data, error } = await supabase
    .from('fe_report_periods')
    .insert({
      year: input.year,
      month: input.month,
      label: cleanLabel,
      notes: input.notes?.trim() || null,
      created_by_email: input.createdByEmail?.trim() || null,
    })
    .select('id, year, month, label, notes, created_by_email, created_at, updated_at')
    .single();

  if (error) {
    if (isMissingFeTableError(error)) {
      throw new Error(
        'Bảng fe_report_periods chưa được tạo trên Supabase. Hãy bấm "SQL migration" để copy và chạy 1 lần.'
      );
    }
    if (String(error.code) === '23505') {
      throw new Error(`Đợt báo cáo Tháng ${String(input.month).padStart(2, '0')}/${input.year} đã tồn tại.`);
    }
    throw new Error(`Không thể tạo đợt báo cáo: ${error.message}`);
  }

  return {
    id: String(data.id),
    year: Number(data.year),
    month: Number(data.month),
    label: String(data.label || cleanLabel),
    notes: data.notes ? String(data.notes) : undefined,
    created_by_email: data.created_by_email ? String(data.created_by_email) : undefined,
    created_at: data.created_at ? String(data.created_at) : undefined,
    updated_at: data.updated_at ? String(data.updated_at) : undefined,
  };
}

export async function updateFeReportPeriodNotes(
  periodId: string,
  notes: string
): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const { error } = await supabase
    .from('fe_report_periods')
    .update({ notes: notes.trim() || null })
    .eq('id', periodId);
  if (error) throw new Error(`Không thể cập nhật ghi chú đợt báo cáo: ${error.message}`);
}

export async function deleteFeReportPeriod(periodId: string): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const { error } = await supabase
    .from('fe_report_periods')
    .delete()
    .eq('id', periodId);
  if (error) throw new Error(`Không thể xóa đợt báo cáo: ${error.message}`);
}

export async function loadFeReportEntriesByPeriods(
  periodIds: string[]
): Promise<FeReportEntry[]> {
  if (!isSupabaseConfigured() || periodIds.length === 0) return [];

  const PAGE = 1000;
  const collected: FeReportEntry[] = [];

  for (let from = 0; from < 50000; from += PAGE) {
    const { data, error } = await supabase
      .from('fe_report_entries')
      .select(
        'id, period_id, category_key, program_group, student_code, full_name, student_code_au, intake_course, status, major, notes, updated_by_email, created_at, updated_at'
      )
      .in('period_id', periodIds)
      .order('created_at', { ascending: true })
      .range(from, from + PAGE - 1);

    if (error) {
      if (isMissingFeTableError(error)) return [];
      throw new Error(`Không thể tải chi tiết báo cáo FE: ${error.message}`);
    }

    const batch = data || [];
    for (const r of batch) {
      collected.push({
        id: String(r.id),
        period_id: String(r.period_id),
        category_key: String(r.category_key),
        program_group: r.program_group as FeProgramGroup,
        student_code: String(r.student_code || '').trim().toUpperCase(),
        full_name: String(r.full_name || '').trim(),
        student_code_au: String(r.student_code_au || '').trim(),
        intake_course: String(r.intake_course || '').trim(),
        status: String(r.status || '').trim(),
        major: String(r.major || '').trim(),
        notes: r.notes ? String(r.notes) : undefined,
        updated_by_email: r.updated_by_email ? String(r.updated_by_email) : undefined,
        created_at: r.created_at ? String(r.created_at) : undefined,
        updated_at: r.updated_at ? String(r.updated_at) : undefined,
      });
    }

    if (batch.length < PAGE) break;
  }

  return collected;
}

export async function upsertFeReportEntries(
  entries: FeReportEntry[],
  updatedByEmail?: string
): Promise<{ saved: number; failed: Array<{ chunkStart: number; error: string }> }> {
  if (!isSupabaseConfigured()) {
    throw new Error('Supabase chưa được cấu hình.');
  }

  const dedup = new Map<string, FeReportEntry>();
  for (const e of entries) {
    const code = e.student_code.trim().toUpperCase();
    if (!code || !e.period_id || !e.category_key || !e.program_group) continue;
    const key = `${e.period_id}::${e.category_key}::${e.program_group}::${code}`;
    dedup.set(key, {
      ...e,
      student_code: code,
      updated_by_email: updatedByEmail?.trim() || e.updated_by_email || undefined,
    });
  }

  const payload = Array.from(dedup.values()).map((e) => ({
    period_id: e.period_id,
    category_key: e.category_key,
    program_group: e.program_group,
    student_code: e.student_code,
    full_name: e.full_name.trim(),
    student_code_au: e.student_code_au.trim(),
    intake_course: e.intake_course.trim(),
    status: e.status.trim(),
    major: e.major.trim(),
    notes: e.notes?.trim() || null,
    updated_by_email: e.updated_by_email || null,
  }));

  let saved = 0;
  const failed: Array<{ chunkStart: number; error: string }> = [];
  const CHUNK = 200;

  for (let i = 0; i < payload.length; i += CHUNK) {
    const slice = payload.slice(i, i + CHUNK);
    const { error } = await supabase
      .from('fe_report_entries')
      .upsert(slice, {
        onConflict: 'period_id,category_key,program_group,student_code',
      });

    if (error) {
      if (isMissingFeTableError(error)) {
        throw new Error(
          'Bảng fe_report_entries chưa được tạo trên Supabase. Hãy bấm "SQL migration" để copy và chạy 1 lần.'
        );
      }
      failed.push({ chunkStart: i + 1, error: error.message });
    } else {
      saved += slice.length;
    }
  }

  return { saved, failed };
}

export async function updateFeReportEntry(
  id: string,
  patch: {
    category_key?: string;
    program_group?: FeProgramGroup;
    notes?: string;
    full_name?: string;
    student_code_au?: string;
    intake_course?: string;
    status?: string;
    major?: string;
  }
): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const { error } = await supabase
    .from('fe_report_entries')
    .update({
      ...patch,
      notes: patch.notes !== undefined ? patch.notes.trim() || null : undefined,
    })
    .eq('id', id);

  if (error) {
    if (String(error.code) === '23505') {
      throw new Error('Sinh viên này đã có trong hạng mục & nhóm đích rồi.');
    }
    throw new Error(`Không thể cập nhật dòng sinh viên: ${error.message}`);
  }
}

export async function deleteFeReportEntry(id: string): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const { error } = await supabase
    .from('fe_report_entries')
    .delete()
    .eq('id', id);
  if (error) throw new Error(`Không thể xóa dòng sinh viên: ${error.message}`);
}
