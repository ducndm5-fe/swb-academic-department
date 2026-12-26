import { supabase, isSupabaseConfigured } from '../lib/supabase';

export interface StudentHighSchoolRow {
  student_code: string;
  school_name: string;
  province: string;
  is_specialized: boolean;
  is_international: boolean;
  is_private_vn: boolean;
  is_public_vn: boolean;
  notes?: string;
  updated_by_email?: string;
  updated_at?: string;
}

export const HIGH_SCHOOL_SQL_MIGRATION = `-- Migration: public.student_high_schools (Thống kê trường THPT đầu vào)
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

NOTIFY pgrst, 'reload schema';`;

function isMissingTableError(err: any): boolean {
  const code = String(err?.code || '');
  const msg = String(err?.message || err?.details || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    (msg.includes('student_high_schools') &&
      (msg.includes('does not exist') || msg.includes('could not find')))
  );
}

/**
 * Loads all high school records from Supabase `student_high_schools`.
 * Gracefully reports `hasTable: false` if the SQL migration has not been run yet.
 */
export async function loadStudentHighSchools(): Promise<{
  rows: StudentHighSchoolRow[];
  hasTable: boolean;
}> {
  if (!isSupabaseConfigured()) {
    return { rows: [], hasTable: false };
  }

  const PAGE = 1000;
  const collected: StudentHighSchoolRow[] = [];

  for (let from = 0; from < 50000; from += PAGE) {
    const { data, error } = await supabase
      .from('student_high_schools')
      .select(
        'student_code, school_name, province, is_specialized, is_international, is_private_vn, is_public_vn, notes, updated_by_email, updated_at'
      )
      .order('student_code', { ascending: true })
      .range(from, from + PAGE - 1);

    if (error) {
      if (isMissingTableError(error)) {
        return { rows: [], hasTable: false };
      }
      throw new Error(`Không thể tải dữ liệu High school: ${error.message}`);
    }

    const batch = data || [];
    for (const r of batch) {
      const code = String(r.student_code || '').trim().toUpperCase();
      if (!code) continue;
      collected.push({
        student_code: code,
        school_name: String(r.school_name || '').trim(),
        province: String(r.province || '').trim(),
        is_specialized: Boolean(r.is_specialized),
        is_international: Boolean(r.is_international),
        is_private_vn: Boolean(r.is_private_vn),
        is_public_vn: Boolean(r.is_public_vn),
        notes: r.notes ? String(r.notes) : undefined,
        updated_by_email: r.updated_by_email ? String(r.updated_by_email) : undefined,
        updated_at: r.updated_at ? String(r.updated_at) : undefined,
      });
    }

    if (batch.length < PAGE) break;
  }

  return { rows: collected, hasTable: true };
}

/**
 * Bulk upsert high school records keyed by student_code.
 */
export async function upsertStudentHighSchools(
  rows: StudentHighSchoolRow[],
  updatedByEmail?: string
): Promise<{ saved: number; failed: Array<{ chunkStart: number; error: string }> }> {
  if (!isSupabaseConfigured()) {
    throw new Error('Supabase chưa được cấu hình. Vui lòng kiểm tra kết nối.');
  }

  const dedupedMap = new Map<string, StudentHighSchoolRow>();
  for (const r of rows) {
    const code = r.student_code.trim().toUpperCase();
    if (!code) continue;
    dedupedMap.set(code, {
      student_code: code,
      school_name: r.school_name.trim().replace(/\s+/g, ' '),
      province: r.province.trim().replace(/\s+/g, ' '),
      is_specialized: Boolean(r.is_specialized),
      is_international: Boolean(r.is_international),
      is_private_vn: Boolean(r.is_private_vn),
      is_public_vn: Boolean(r.is_public_vn),
      notes: r.notes?.trim() || undefined,
      updated_by_email: updatedByEmail?.trim() || r.updated_by_email || undefined,
    });
  }

  const payload = Array.from(dedupedMap.values()).map((r) => ({
    student_code: r.student_code,
    school_name: r.school_name,
    province: r.province,
    is_specialized: r.is_specialized,
    is_international: r.is_international,
    is_private_vn: r.is_private_vn,
    is_public_vn: r.is_public_vn,
    notes: r.notes || null,
    updated_by_email: r.updated_by_email || null,
  }));

  let saved = 0;
  const failed: Array<{ chunkStart: number; error: string }> = [];
  const CHUNK = 200;

  for (let i = 0; i < payload.length; i += CHUNK) {
    const slice = payload.slice(i, i + CHUNK);
    const { error } = await supabase
      .from('student_high_schools')
      .upsert(slice, { onConflict: 'student_code' });

    if (error) {
      if (isMissingTableError(error)) {
        throw new Error(
          'Bảng student_high_schools chưa được tạo trên Supabase. Hãy bấm "SQL migration" để copy và chạy 1 lần trong SQL Editor.'
        );
      }
      failed.push({ chunkStart: i + 1, error: error.message });
    } else {
      saved += slice.length;
    }
  }

  return { saved, failed };
}

/**
 * Deletes a single student's high school mapping.
 */
export async function deleteStudentHighSchool(studentCode: string): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const clean = studentCode.trim().toUpperCase();
  if (!clean) return;
  const { error } = await supabase
    .from('student_high_schools')
    .delete()
    .eq('student_code', clean);
  if (error) {
    throw new Error(`Không thể xóa thông tin trường của ${clean}: ${error.message}`);
  }
}
