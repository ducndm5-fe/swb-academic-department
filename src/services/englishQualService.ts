import { supabase, isSupabaseConfigured } from '../lib/supabase';

export type EnglishCertType =
  | 'IELTS'
  | 'TOEFL_IBT'
  | 'TOEFL'
  | 'APTIS'
  | 'PEIC'
  | 'PTE'
  | 'VSTEP'
  | 'OTHER';

export interface EnglishQualificationRecord {
  id?: string;
  student_code: string;
  certificate_type: EnglishCertType;
  listening?: string | null;
  reading?: string | null;
  writing?: string | null;
  speaking?: string | null;
  overall?: string | null;
  test_date?: string | null; // YYYY-MM-DD
  expiry_date?: string | null; // YYYY-MM-DD
  major_commencement_date?: string | null; // YYYY-MM-DD
  certificate_no?: string | null;
  notes?: string | null;
  updated_by_email?: string | null;
  created_at?: string;
  updated_at?: string;
}

export const ENGLISH_QUAL_SQL_MIGRATION = `-- Migration: English Qualifications (All of overall -> English qualification)
-- Stores student English certificate scores (no file upload required)

CREATE TABLE IF NOT EXISTS public.english_qualifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_code text NOT NULL UNIQUE,
  certificate_type text NOT NULL CHECK (
    certificate_type IN ('IELTS', 'TOEFL_IBT', 'TOEFL', 'APTIS', 'PEIC', 'PTE', 'VSTEP', 'OTHER')
  ),
  listening text,
  reading text,
  writing text,
  speaking text,
  overall text,
  test_date date,
  expiry_date date,
  major_commencement_date date,
  certificate_no text,
  notes text,
  updated_by_email text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_english_qual_type
  ON public.english_qualifications (certificate_type);

CREATE INDEX IF NOT EXISTS idx_english_qual_test_date
  ON public.english_qualifications (test_date);

CREATE INDEX IF NOT EXISTS idx_english_qual_expiry_date
  ON public.english_qualifications (expiry_date);

CREATE OR REPLACE FUNCTION public.update_english_qualifications_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = timezone('utc'::text, now());
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_english_qualifications_updated_at ON public.english_qualifications;
CREATE TRIGGER trg_english_qualifications_updated_at
  BEFORE UPDATE ON public.english_qualifications
  FOR EACH ROW
  EXECUTE FUNCTION public.update_english_qualifications_updated_at();

ALTER TABLE public.english_qualifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow read english_qualifications" ON public.english_qualifications;
CREATE POLICY "Allow read english_qualifications"
  ON public.english_qualifications FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Allow insert english_qualifications" ON public.english_qualifications;
CREATE POLICY "Allow insert english_qualifications"
  ON public.english_qualifications FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "Allow update english_qualifications" ON public.english_qualifications;
CREATE POLICY "Allow update english_qualifications"
  ON public.english_qualifications FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow delete english_qualifications" ON public.english_qualifications;
CREATE POLICY "Allow delete english_qualifications"
  ON public.english_qualifications FOR DELETE TO anon, authenticated USING (true);

NOTIFY pgrst, 'reload schema';`;

function isMissingEqTableError(err: any): boolean {
  const code = String(err?.code || '');
  const msg = String(err?.message || err?.details || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    (msg.includes('english_qualifications') &&
      (msg.includes('does not exist') || msg.includes('could not find')))
  );
}

function cleanStr(v: unknown): string | null {
  if (v === undefined || v === null) return null;
  const s = String(v).trim();
  return s.length > 0 ? s : null;
}

function normalizeDate(v: unknown): string | null {
  const s = cleanStr(v);
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const mIso = s.match(/^(\d{4}-\d{2}-\d{2})/);
  if (mIso) return mIso[1];
  return null;
}

function mapRow(r: any): EnglishQualificationRecord {
  return {
    id: r.id ? String(r.id) : undefined,
    student_code: String(r.student_code || '').trim().toUpperCase(),
    certificate_type: (String(r.certificate_type || 'OTHER').toUpperCase() as EnglishCertType),
    listening: cleanStr(r.listening),
    reading: cleanStr(r.reading),
    writing: cleanStr(r.writing),
    speaking: cleanStr(r.speaking),
    overall: cleanStr(r.overall),
    test_date: normalizeDate(r.test_date),
    expiry_date: normalizeDate(r.expiry_date),
    major_commencement_date: normalizeDate(r.major_commencement_date),
    certificate_no: cleanStr(r.certificate_no),
    notes: cleanStr(r.notes),
    updated_by_email: cleanStr(r.updated_by_email),
    created_at: r.created_at ? String(r.created_at) : undefined,
    updated_at: r.updated_at ? String(r.updated_at) : undefined,
  };
}

export async function loadEnglishQualifications(): Promise<{
  records: EnglishQualificationRecord[];
  hasTable: boolean;
}> {
  if (!isSupabaseConfigured()) {
    return { records: [], hasTable: false };
  }

  const PAGE = 1000;
  const collected: EnglishQualificationRecord[] = [];

  for (let from = 0; from < 50000; from += PAGE) {
    const { data, error } = await supabase
      .from('english_qualifications')
      .select(
        'id, student_code, certificate_type, listening, reading, writing, speaking, overall, test_date, expiry_date, major_commencement_date, certificate_no, notes, updated_by_email, created_at, updated_at'
      )
      .order('student_code', { ascending: true })
      .range(from, from + PAGE - 1);

    if (error) {
      if (isMissingEqTableError(error)) {
        return { records: [], hasTable: false };
      }
      throw new Error(`Không thể tải dữ liệu English qualification: ${error.message}`);
    }

    const batch = data || [];
    for (const r of batch) {
      collected.push(mapRow(r));
    }

    if (batch.length < PAGE) break;
  }

  return { records: collected, hasTable: true };
}

export async function upsertEnglishQualification(
  record: EnglishQualificationRecord,
  updatedByEmail?: string
): Promise<EnglishQualificationRecord> {
  if (!isSupabaseConfigured()) {
    throw new Error('Supabase chưa được cấu hình.');
  }

  const code = record.student_code.trim().toUpperCase();
  if (!code) throw new Error('Thiếu mã sinh viên (Std.id vn).');

  const payload = {
    student_code: code,
    certificate_type: record.certificate_type,
    listening: cleanStr(record.listening),
    reading: cleanStr(record.reading),
    writing: cleanStr(record.writing),
    speaking: cleanStr(record.speaking),
    overall: cleanStr(record.overall),
    test_date: normalizeDate(record.test_date),
    expiry_date: normalizeDate(record.expiry_date),
    major_commencement_date: normalizeDate(record.major_commencement_date),
    certificate_no: cleanStr(record.certificate_no),
    notes: cleanStr(record.notes),
    updated_by_email: cleanStr(updatedByEmail) || cleanStr(record.updated_by_email),
  };

  const { data, error } = await supabase
    .from('english_qualifications')
    .upsert(payload, { onConflict: 'student_code' })
    .select(
      'id, student_code, certificate_type, listening, reading, writing, speaking, overall, test_date, expiry_date, major_commencement_date, certificate_no, notes, updated_by_email, created_at, updated_at'
    )
    .single();

  if (error) {
    if (isMissingEqTableError(error)) {
      throw new Error(
        'Bảng english_qualifications chưa được tạo trên Supabase. Hãy mở nút "SQL migration" để copy và chạy 1 lần.'
      );
    }
    throw new Error(`Không thể lưu chứng chỉ: ${error.message}`);
  }

  return mapRow(data);
}

export async function upsertEnglishQualificationsBatch(
  records: EnglishQualificationRecord[],
  updatedByEmail?: string
): Promise<{ saved: number; failed: Array<{ chunkStart: number; error: string }> }> {
  if (!isSupabaseConfigured()) {
    throw new Error('Supabase chưa được cấu hình.');
  }

  const dedup = new Map<string, EnglishQualificationRecord>();
  for (const r of records) {
    const code = r.student_code.trim().toUpperCase();
    if (!code) continue;
    dedup.set(code, { ...r, student_code: code });
  }

  const payload = Array.from(dedup.values()).map((r) => ({
    student_code: r.student_code,
    certificate_type: r.certificate_type,
    listening: cleanStr(r.listening),
    reading: cleanStr(r.reading),
    writing: cleanStr(r.writing),
    speaking: cleanStr(r.speaking),
    overall: cleanStr(r.overall),
    test_date: normalizeDate(r.test_date),
    expiry_date: normalizeDate(r.expiry_date),
    major_commencement_date: normalizeDate(r.major_commencement_date),
    certificate_no: cleanStr(r.certificate_no),
    notes: cleanStr(r.notes),
    updated_by_email: cleanStr(updatedByEmail) || cleanStr(r.updated_by_email),
  }));

  let saved = 0;
  const failed: Array<{ chunkStart: number; error: string }> = [];
  const CHUNK = 200;

  for (let i = 0; i < payload.length; i += CHUNK) {
    const slice = payload.slice(i, i + CHUNK);
    const { error } = await supabase
      .from('english_qualifications')
      .upsert(slice, { onConflict: 'student_code' });

    if (error) {
      if (isMissingEqTableError(error)) {
        throw new Error(
          'Bảng english_qualifications chưa được tạo trên Supabase. Hãy mở nút "SQL migration" để copy và chạy 1 lần.'
        );
      }
      failed.push({ chunkStart: i + 1, error: error.message });
    } else {
      saved += slice.length;
    }
  }

  return { saved, failed };
}

export async function deleteEnglishQualification(studentCode: string): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const code = studentCode.trim().toUpperCase();
  const { error } = await supabase
    .from('english_qualifications')
    .delete()
    .eq('student_code', code);

  if (error) {
    throw new Error(`Không thể xóa chứng chỉ: ${error.message}`);
  }
}
