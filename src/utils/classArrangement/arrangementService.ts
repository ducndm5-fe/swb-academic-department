import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import {
  ArrangementClassItem,
  ArrangementLecturer,
  ArrangementPlacement,
  ArrangementSourceBundle,
  ArrangementStatus,
  ClassArrangementRecord,
  OpenCourseItem,
  StdListMismatchWarning,
} from '../../types/classArrangement';
import { fetchAll } from '../supabaseLoader';
import { normalizeTermCode } from '../closedCoursesService';
import { isStudentActiveStatus } from '../reschedule/conflictChecker';
import { formatTermMmmYy } from './slotRules';
import {
  loadCoreAllOfferings,
  loadCorePeopleFull,
} from '../../services/coreAcademicService';
import { isLegacyTablesHidden, recordBlockedLegacyRead } from '../../services/legacyHideConfig';

function normalizeArrangementDisplayName(rawName: string | null | undefined, fallbackTermCode: string): string {
  const cleanName = (rawName || '').trim();
  if (!cleanName) return `Phương án ${formatTermMmmYy(fallbackTermCode)}`;
  const match = cleanName.match(/^Phương án\s+((?:Spring|Summer|Fall|Jan|May|Sep)\s*-?\s*\d{2,4})$/i);
  if (match) {
    return `Phương án ${formatTermMmmYy(match[1])}`;
  }
  return cleanName;
}

const LOCAL_ARRANGEMENTS_STORAGE_KEY = 'swn_class_arrangements_v1';

interface ClassArrangementDbRow {
  id: string;
  term_code: string;
  term_label: string | null;
  arrangement_name: string | null;
  status: ArrangementStatus;
  open_courses: OpenCourseItem[] | null;
  classes: ArrangementClassItem[] | null;
  placements: ArrangementPlacement[] | null;
  created_by?: string | null;
  created_by_email?: string | null;
  created_at: string;
  updated_at: string;
}

export const CLASS_ARRANGEMENT_SQL = `-- Tạo bảng lưu phương án xếp lớp cho học kỳ mới
-- Lưu ý: Chỉ ghi dữ liệu vào bảng này; giữ nguyên chỉ đọc các bảng khác.

CREATE TABLE IF NOT EXISTS public.class_arrangement (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    term_code TEXT NOT NULL,
    term_label TEXT,
    arrangement_name TEXT NOT NULL DEFAULT 'Phương án chính',
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'confirmed')),
    open_courses JSONB NOT NULL DEFAULT '[]'::jsonb,
    classes JSONB NOT NULL DEFAULT '[]'::jsonb,
    placements JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_by TEXT,
    created_by_email TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_class_arrangement_term_code ON public.class_arrangement (term_code);
CREATE INDEX IF NOT EXISTS idx_class_arrangement_status ON public.class_arrangement (status);
CREATE INDEX IF NOT EXISTS idx_class_arrangement_updated_at ON public.class_arrangement (updated_at DESC);

CREATE OR REPLACE FUNCTION public.update_class_arrangement_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = timezone('utc'::text, now());
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_class_arrangement_updated_at ON public.class_arrangement;
CREATE TRIGGER trg_class_arrangement_updated_at
    BEFORE UPDATE ON public.class_arrangement
    FOR EACH ROW
    EXECUTE FUNCTION public.update_class_arrangement_updated_at();

ALTER TABLE public.class_arrangement ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow read class_arrangement" ON public.class_arrangement;
CREATE POLICY "Allow read class_arrangement" ON public.class_arrangement FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Allow insert class_arrangement" ON public.class_arrangement;
CREATE POLICY "Allow insert class_arrangement" ON public.class_arrangement FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "Allow update class_arrangement" ON public.class_arrangement;
CREATE POLICY "Allow update class_arrangement" ON public.class_arrangement FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow delete class_arrangement" ON public.class_arrangement;
CREATE POLICY "Allow delete class_arrangement" ON public.class_arrangement FOR DELETE TO anon, authenticated USING (true);`;

function isMissingTableError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const msg = (error.message || '').toLowerCase();
  return (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    msg.includes('schema cache') ||
    msg.includes('does not exist')
  );
}

function normalizeClassKey(raw: unknown): string {
  return String(raw || '').trim().toUpperCase().replace(/\s+/g, ' ');
}

function deriveLecturerKeyFromEmailFpt(emailFpt: unknown): string {
  const raw = String(emailFpt || '').trim();
  if (!raw) return '';
  const atIndex = raw.indexOf('@');
  if (atIndex === -1) return raw.toLowerCase();
  return raw.slice(0, atIndex).trim().toLowerCase();
}

/**
 * READ-ONLY source loader for Class Arrangement.
 * Reads ONLY from: `lecturer`, `course_list`, `std_list`.
 * Never mutates any of these tables.
 * Detects and reports every `std_list.class` that does not match `course_list.class_name`.
 */
export async function fetchArrangementSources(): Promise<ArrangementSourceBundle> {
  if (!isSupabaseConfigured()) {
    return {
      lecturers: [],
      lecturersSkippedNoEmail: 0,
      lecturerRlsWarning: 'Chưa cấu hình Supabase — không thể tải danh sách giảng viên và danh sách lớp thực tế.',
      stdListCount: 0,
      courseListCount: 0,
      stdListBySubject: new Map(),
      stdListMismatches: [],
      stdListWarning: null,
    };
  }

  let rawLecturers: any[] = [];
  let rawCourses: any[] = [];
  let rawStdList: any[] = [];
  let lecturerError: string | null = null;
  let stdListError: string | null = null;

  const [coreLecRes, coreCourseRes, stdRes] = await Promise.all([
    loadCorePeopleFull().catch(() => ({ rows: [], source: 'legacy' as const })),
    loadCoreAllOfferings().catch(() => ({ rows: [], source: 'legacy' as const })),
    fetchAll<any>(async (from, to) => {
      const res = await (supabase as any)
        .from('std_list')
        .select('id, semester, year, half, class, std_id_vn, name, status')
        .order('id', { ascending: true })
        .range(from, to);
      return { data: res.data ?? null, error: res.error };
    }).catch((err) => {
      stdListError = err?.message || 'Lỗi tải bảng std_list';
      return [] as any[];
    }),
  ]);

  const legacyHidden = isLegacyTablesHidden();
  if (legacyHidden && coreLecRes.rows.length === 0) {
    recordBlockedLegacyRead('lecturer', 'arrangementService');
  }
  if (legacyHidden && coreCourseRes.rows.length === 0) {
    recordBlockedLegacyRead('course_list', 'arrangementService');
  }
  const [fallbackLec, fallbackCourses] = await Promise.all([
    !legacyHidden && coreLecRes.rows.length === 0
      ? fetchAll<any>(async (from, to) => {
          const res = await (supabase as any)
            .from('lecturer')
            .select('id, full_name, email_fpt, email, major, title, fulltime_parttime')
            .order('id', { ascending: true })
            .range(from, to);
          return { data: res.data ?? null, error: res.error };
        }).catch((err) => {
          lecturerError = err?.message || 'Lỗi tải bảng lecturer';
          return [] as any[];
        })
      : Promise.resolve([] as any[]),
    !legacyHidden && coreCourseRes.rows.length === 0
      ? fetchAll<any>(async (from, to) => {
          const res = await (supabase as any)
            .from('course_list')
            .select('id, semester, year, half, class_name, subject_code, subject_name')
            .order('id', { ascending: true })
            .range(from, to);
          return { data: res.data ?? null, error: res.error };
        }).catch(() => [] as any[])
      : Promise.resolve([] as any[]),
  ]);

  rawLecturers = coreLecRes.rows.length > 0 ? coreLecRes.rows : fallbackLec;
  rawCourses = coreCourseRes.rows.length > 0 ? coreCourseRes.rows : fallbackCourses;
  rawStdList = stdRes;

  // 1. Parse lecturers: key is prefix before '@' of email_fpt
  let lecturersSkippedNoEmail = 0;
  const lecturersByKey = new Map<string, ArrangementLecturer>();
  for (const row of rawLecturers) {
    const emailFpt = String(row.email_fpt || '').trim();
    const key = deriveLecturerKeyFromEmailFpt(emailFpt);
    if (!key) {
      lecturersSkippedNoEmail++;
      continue;
    }
    if (!lecturersByKey.has(key)) {
      lecturersByKey.set(key, {
        id: String(row.id ?? key),
        lecturer_key: key,
        full_name: String(row.full_name || key).trim(),
        email_fpt: emailFpt,
        email: row.email ? String(row.email).trim() : undefined,
        major: row.major ? String(row.major).trim() : undefined,
        title: row.title ? String(row.title).trim() : undefined,
        fulltime_parttime: row.fulltime_parttime ? String(row.fulltime_parttime).trim() : undefined,
      });
    }
  }
  const lecturers = Array.from(lecturersByKey.values()).sort((a, b) =>
    a.full_name.localeCompare(b.full_name, 'vi')
  );

  // 2. Match std_list.class against course_list.class_name (and report every mismatch)
  const courseByClassKey = new Map<string, { subjectCode: string; className: string }>();
  for (const c of rawCourses) {
    const className = String(c.class_name || '').trim();
    const classKey = normalizeClassKey(className);
    const subjectCode = String(c.subject_code || '').trim().toUpperCase();
    if (classKey && subjectCode) {
      courseByClassKey.set(classKey, { subjectCode, className });
    }
  }

  const stdListBySubjectSet = new Map<string, Set<string>>();
  const mismatchCollector = new Map<
    string,
    { rawName: string; students: Set<string>; semester?: string; year?: number; half?: string }
  >();

  for (const row of rawStdList) {
    const rawClass = String(row.class || '').trim();
    const studentId = String(row.std_id_vn || '').trim().toUpperCase();
    const status = String(row.status || '').trim();
    const classKey = normalizeClassKey(rawClass);

    if (!classKey) {
      const emptyKey = '__EMPTY_CLASS__';
      if (!mismatchCollector.has(emptyKey)) {
        mismatchCollector.set(emptyKey, {
          rawName: '(Trống tên lớp)',
          students: new Set(),
          semester: row.semester ? String(row.semester) : undefined,
          year: row.year != null ? Number(row.year) : undefined,
          half: row.half ? String(row.half) : undefined,
        });
      }
      if (studentId) mismatchCollector.get(emptyKey)!.students.add(studentId);
      continue;
    }

    const matchedCourse = courseByClassKey.get(classKey);
    if (!matchedCourse) {
      if (!mismatchCollector.has(classKey)) {
        mismatchCollector.set(classKey, {
          rawName: rawClass,
          students: new Set(),
          semester: row.semester ? String(row.semester) : undefined,
          year: row.year != null ? Number(row.year) : undefined,
          half: row.half ? String(row.half) : undefined,
        });
      }
      if (studentId) mismatchCollector.get(classKey)!.students.add(studentId);
      continue;
    }

    if (studentId && isStudentActiveStatus(status)) {
      if (!stdListBySubjectSet.has(matchedCourse.subjectCode)) {
        stdListBySubjectSet.set(matchedCourse.subjectCode, new Set());
      }
      stdListBySubjectSet.get(matchedCourse.subjectCode)!.add(studentId);
    }
  }

  const stdListBySubject = new Map<string, string[]>();
  for (const [subj, set] of stdListBySubjectSet.entries()) {
    stdListBySubject.set(subj, Array.from(set).sort());
  }

  const stdListMismatches: StdListMismatchWarning[] = Array.from(mismatchCollector.values())
    .map((m) => ({
      stdListClassName: m.rawName,
      studentCount: m.students.size,
      sampleStudents: Array.from(m.students).slice(0, 6),
      semester: m.semester,
      year: m.year,
      half: m.half,
    }))
    .sort((a, b) => b.studentCount - a.studentCount);

  const lecturerRlsWarning =
    lecturerError ||
    (lecturers.length === 0
      ? 'Bảng lecturer đang rỗng hoặc chưa bật quyền đọc (SELECT).'
      : lecturersSkippedNoEmail > 0
      ? `Có ${lecturersSkippedNoEmail} giảng viên thiếu email_fpt nên không lấy được mã giảng viên.`
      : null);

  const stdListWarning =
    stdListError ||
    (rawCourses.length > 0 && rawStdList.length === 0
      ? 'Bảng std_list trả về 0 dòng — kiểm tra RLS policy SELECT trên std_list.'
      : null);

  return {
    lecturers,
    lecturersSkippedNoEmail,
    lecturerRlsWarning,
    stdListCount: rawStdList.length,
    courseListCount: rawCourses.length,
    stdListBySubject,
    stdListMismatches,
    stdListWarning,
  };
}

// ==================== LOCAL FALLBACK & PERSISTENCE (class_arrangement ONLY) ====================

function readLocalArrangements(): ClassArrangementRecord[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(LOCAL_ARRANGEMENTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((r: ClassArrangementRecord) => {
      const cleanCode = formatTermMmmYy(r.term_code);
      return {
        ...r,
        term_code: cleanCode,
        term_label: formatTermMmmYy(r.term_label || cleanCode),
        arrangement_name: normalizeArrangementDisplayName(r.arrangement_name, cleanCode),
      };
    });
  } catch {
    return [];
  }
}

function writeLocalArrangements(records: ClassArrangementRecord[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(LOCAL_ARRANGEMENTS_STORAGE_KEY, JSON.stringify(records));
  } catch (err) {
    console.warn('Cannot write class_arrangement localStorage cache:', err);
  }
}

function dbRowToRecord(row: ClassArrangementDbRow): ClassArrangementRecord {
  const cleanCode = formatTermMmmYy(row.term_code);
  return {
    id: row.id,
    term_code: cleanCode,
    term_label: formatTermMmmYy(row.term_label || cleanCode),
    arrangement_name: normalizeArrangementDisplayName(row.arrangement_name, cleanCode),
    status: row.status === 'confirmed' ? 'confirmed' : 'draft',
    open_courses: Array.isArray(row.open_courses) ? row.open_courses : [],
    classes: Array.isArray(row.classes) ? row.classes : [],
    placements: Array.isArray(row.placements) ? row.placements : [],
    created_by: row.created_by || null,
    created_by_email: row.created_by_email || null,
    source: 'supabase',
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export interface FetchArrangementsResult {
  records: ClassArrangementRecord[];
  source: 'supabase' | 'local';
  tableMissing?: boolean;
  error?: string;
}

export async function fetchArrangementsByTerm(
  termCode?: string
): Promise<FetchArrangementsResult> {
  const cleanTerm = termCode ? normalizeTermCode(termCode) : '';
  const localAll = readLocalArrangements();
  const localFiltered = cleanTerm
    ? localAll.filter((r) => normalizeTermCode(r.term_code) === cleanTerm)
    : localAll;

  if (!isSupabaseConfigured()) {
    return { records: localFiltered, source: 'local' };
  }

  try {
    let query = (supabase as any)
      .from('class_arrangement')
      .select('*')
      .order('updated_at', { ascending: false });

    if (cleanTerm) {
      query = query.eq('term_code', cleanTerm);
    }

    const { data, error } = await query;

    if (error) {
      const missing = isMissingTableError(error);
      return {
        records: localFiltered,
        source: 'local',
        tableMissing: missing,
        error: error.message,
      };
    }

    const records = ((data as ClassArrangementDbRow[]) || []).map(dbRowToRecord);

    // Sync fetched records into localStorage cache for this term
    const others = cleanTerm
      ? localAll.filter((r) => normalizeTermCode(r.term_code) !== cleanTerm)
      : [];
    writeLocalArrangements([...records, ...others]);

    return { records, source: 'supabase', tableMissing: false };
  } catch (err) {
    return {
      records: localFiltered,
      source: 'local',
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export interface SaveArrangementResult {
  success: boolean;
  record: ClassArrangementRecord;
  syncedToSupabase: boolean;
  tableMissing?: boolean;
  error?: string;
}

function isValidUuid(id: string | undefined): boolean {
  if (!id) return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
}

/**
 * Saves (INSERT or UPDATE) ONLY to `public.class_arrangement` + updates local cache.
 */
export async function saveClassArrangement(
  record: ClassArrangementRecord
): Promise<SaveArrangementResult> {
  const cleanTerm = formatTermMmmYy(normalizeTermCode(record.term_code));
  const cleanTermLabel = formatTermMmmYy(record.term_label || cleanTerm);
  const nowIso = new Date().toISOString();

  const localNormalized: ClassArrangementRecord = {
    ...record,
    term_code: cleanTerm,
    term_label: cleanTermLabel,
    arrangement_name: normalizeArrangementDisplayName(record.arrangement_name, cleanTerm),
    source: 'local',
    updated_at: nowIso,
  };

  const upsertLocal = (item: ClassArrangementRecord, replaceId?: string) => {
    const existing = readLocalArrangements().filter(
      (r) => r.id !== item.id && (!replaceId || r.id !== replaceId)
    );
    writeLocalArrangements([item, ...existing]);
  };

  if (!isSupabaseConfigured()) {
    upsertLocal(localNormalized);
    return {
      success: true,
      record: localNormalized,
      syncedToSupabase: false,
    };
  }

  const payload = {
    term_code: cleanTerm,
    term_label: cleanTermLabel,
    arrangement_name: localNormalized.arrangement_name,
    status: record.status,
    open_courses: record.open_courses,
    classes: record.classes,
    placements: record.placements,
    created_by: record.created_by || null,
    created_by_email: record.created_by_email || null,
    updated_at: nowIso,
  };

  try {
    let query;
    if (isValidUuid(record.id)) {
      query = (supabase as any)
        .from('class_arrangement')
        .upsert({ id: record.id, ...payload }, { onConflict: 'id' })
        .select('*')
        .single();
    } else {
      query = (supabase as any)
        .from('class_arrangement')
        .insert(payload)
        .select('*')
        .single();
    }

    const { data, error } = await query;

    if (error) {
      upsertLocal(localNormalized);
      return {
        success: false,
        record: localNormalized,
        syncedToSupabase: false,
        tableMissing: isMissingTableError(error),
        error: error.message,
      };
    }

    const saved = dbRowToRecord(data as ClassArrangementDbRow);
    upsertLocal(saved, record.id);
    return {
      success: true,
      record: saved,
      syncedToSupabase: true,
    };
  } catch (err) {
    upsertLocal(localNormalized);
    return {
      success: false,
      record: localNormalized,
      syncedToSupabase: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function deleteClassArrangement(id: string): Promise<{
  success: boolean;
  error?: string;
}> {
  const remaining = readLocalArrangements().filter((r) => r.id !== id);
  writeLocalArrangements(remaining);

  if (!isSupabaseConfigured() || !isValidUuid(id)) {
    return { success: true };
  }

  try {
    const { error } = await (supabase as any)
      .from('class_arrangement')
      .delete()
      .eq('id', id);

    if (error) {
      return { success: false, error: error.message };
    }
    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
