import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import { DatasetState } from '../../types';
import {
  DataQualityWarning,
  HalfTerm,
  LecturerInfo,
  RescheduleCourseInfo,
  RescheduleStudent,
  RescheduleSyncResult,
  ScheduleSession,
  Season,
  StudentDirectoryEntry,
  TermOption,
} from '../../types/reschedule';
import {
  loadCoreAllOfferings,
  loadCoreClassEnrollments,
  loadCoreOfferingsForTerm,
  loadCorePeopleFull,
} from '../../services/coreAcademicService';
import { getAvailableTermsFromSupabase } from '../supabaseLoader';
import { isStudentActiveStatus } from './conflictChecker';
import { normalizeIdentifier, parseLocalDate } from './dateUtils';

const DEFAULT_PAGE_SIZE = 1000;

export interface SlotParseResult {
  slotIds: number[];
  valid: boolean;
  raw: string;
  warning?: string;
}

export function parseSlotText(rawInput: unknown): SlotParseResult {
  const raw = rawInput === null || rawInput === undefined ? '' : String(rawInput).trim();
  if (!raw) {
    return {
      slotIds: [],
      valid: false,
      raw: '',
      warning: 'Giá trị cột slot trống.',
    };
  }

  const normalized = raw
    .replace(/[–—]/g, '-')
    .replace(/\bSLOTS?\b/gi, '')
    .replace(/\bCA\b/gi, '')
    .trim();

  const singleMatch = normalized.match(/^S?\s*(\d+)$/i);
  if (singleMatch) {
    const n = Number.parseInt(singleMatch[1], 10);
    if (n >= 1 && n <= 10) {
      return { slotIds: [n], valid: true, raw };
    }
    return {
      slotIds: [],
      valid: false,
      raw,
      warning: `Slot "${raw}" nằm ngoài phạm vi 1–10.`,
    };
  }

  const rangeMatch = normalized.match(/^S?\s*(\d+)\s*(?:-|to)\s*S?\s*(\d+)$/i);
  if (rangeMatch) {
    const start = Number.parseInt(rangeMatch[1], 10);
    const end = Number.parseInt(rangeMatch[2], 10);
    if (start < 1 || start > 10 || end < 1 || end > 10 || start > end) {
      return {
        slotIds: [],
        valid: false,
        raw,
        warning: `Khoảng slot "${raw}" không hợp lệ (chỉ hỗ trợ 1–10 tăng dần).`,
      };
    }
    const ids: number[] = [];
    for (let i = start; i <= end; i++) {
      ids.push(i);
    }
    return { slotIds: ids, valid: true, raw };
  }

  const listTokenMatches = normalized.match(/^S?\s*\d+(?:\s*[,&+\-/]\s*S?\s*\d+)+$/i);
  if (listTokenMatches) {
    const parts = normalized.split(/\s*[,&+\-/]\s*/).map((p) => p.replace(/^S\s*/i, '').trim());
    const parsedNums = parts.map((p) => Number.parseInt(p, 10));
    if (parsedNums.some((n) => Number.isNaN(n) || n < 1 || n > 10)) {
      return {
        slotIds: [],
        valid: false,
        raw,
        warning: `Danh sách slot "${raw}" chứa giá trị ngoài phạm vi 1–10.`,
      };
    }
    const uniqueSorted = Array.from(new Set(parsedNums)).sort((a, b) => a - b);
    return { slotIds: uniqueSorted, valid: true, raw };
  }

  return {
    slotIds: [],
    valid: false,
    raw,
    warning: `Không thể phân tích định dạng slot "${raw}".`,
  };
}

function normalizeSeason(raw?: string | null): Season {
  const lower = (raw ?? '').trim().toLowerCase();
  if (lower.includes('spring')) return 'Spring';
  if (lower.includes('summer')) return 'Summer';
  if (lower.includes('fall') || lower.includes('autumn')) return 'Fall';
  return 'Spring';
}

function normalizeHalf(raw?: string | null): HalfTerm {
  const lower = (raw ?? '').trim().toLowerCase();
  if (lower.includes('1')) return 'Half 1';
  if (lower.includes('2')) return 'Half 2';
  return 'None';
}

function normalizeSupabaseDate(raw?: string | null): string {
  if (!raw) return '';
  const str = String(raw).trim();
  const isoMatch = str.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoMatch && parseLocalDate(isoMatch[1])) {
    return isoMatch[1];
  }
  const dmyMatch = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmyMatch) {
    const candidate = `${dmyMatch[3]}-${dmyMatch[2].padStart(2, '0')}-${dmyMatch[1].padStart(2, '0')}`;
    if (parseLocalDate(candidate)) return candidate;
  }
  return '';
}

function normalizeSupabaseError(
  table: string,
  error: { code?: string; message?: string; details?: string }
): Error {
  const msg = error?.message || 'Lỗi không xác định từ Supabase';
  const code = error?.code || '';

  if (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.toLowerCase().includes('could not find the table') ||
    msg.toLowerCase().includes('does not exist')
  ) {
    return new Error(`Bảng "${table}" không tồn tại trong Supabase schema (${code || 'missing_table'}).`);
  }

  if (code === '42501' || msg.toLowerCase().includes('permission denied')) {
    return new Error(`Thiếu quyền đọc (RLS policy) đối với bảng "${table}".`);
  }

  return new Error(`Lỗi truy vấn bảng "${table}": ${msg}`);
}

async function fetchTablePaginated<T>(
  table: string,
  selectColumns: string,
  options: {
    signal?: AbortSignal;
    termFilter?: { semester: string; year: number; half?: string };
  } = {}
): Promise<T[]> {
  const allRows: T[] = [];
  let from = 0;

  while (true) {
    if (options.signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    let query = (supabase as any)
      .from(table)
      .select(selectColumns)
      .order('id', { ascending: true })
      .range(from, from + DEFAULT_PAGE_SIZE - 1);

    if (options.termFilter) {
      query = query
        .eq('semester', options.termFilter.semester)
        .eq('year', options.termFilter.year);
      if (options.termFilter.half && options.termFilter.half !== 'ALL' && options.termFilter.half !== 'None') {
        query = query.eq('half', options.termFilter.half);
      }
    }

    if (options.signal) {
      query = query.abortSignal(options.signal);
    }

    const { data, error } = await query;
    if (error) {
      throw normalizeSupabaseError(table, error);
    }

    const batch = (data ?? []) as unknown as T[];
    allRows.push(...batch);

    if (batch.length < DEFAULT_PAGE_SIZE) {
      break;
    }

    from += DEFAULT_PAGE_SIZE;
  }

  return allRows;
}

/**
 * Reuse main app's getAvailableTermsFromSupabase so terms come from one shared source (`terms` / `core_class_offerings`).
 */
export async function getRescheduleTermsFromMain(forceRefresh = false): Promise<TermOption[]> {
  const mainTerms = await getAvailableTermsFromSupabase(forceRefresh);
  return mainTerms.map((t) => {
    const half = t.half && t.half.trim() ? t.half.trim() : 'None';
    return {
      semester: t.semester,
      year: t.year,
      half,
      key: `${t.semester}|${t.year}|${half}`,
      label: t.label,
    };
  });
}

const termSyncCache = new Map<string, RescheduleSyncResult>();
let cachedLecturers: LecturerInfo[] | null = null;

export function invalidateRescheduleCache(): void {
  termSyncCache.clear();
  cachedLecturers = null;
}

/**
 * Builds the student directory directly from the main app's already-loaded `dataset.students`
 * (single source of truth from `core_students` — zero duplicate student queries).
 */
export function buildStudentDirectoryFromDataset(dataset: DatasetState): {
  directory: StudentDirectoryEntry[];
  byVnCode: Map<string, StudentDirectoryEntry>;
  byAuCode: Map<string, StudentDirectoryEntry>;
  byLogin: Map<string, StudentDirectoryEntry>;
} {
  const directory: StudentDirectoryEntry[] = [];
  const byVnCode = new Map<string, StudentDirectoryEntry>();
  const byAuCode = new Map<string, StudentDirectoryEntry>();
  const byLogin = new Map<string, StudentDirectoryEntry>();

  for (const s of dataset.students) {
    const email = (s.email || s.personal_email || '').trim();
    const entry: StudentDirectoryEntry = {
      id: s.student_code || s.student_login || s.full_name,
      studentId: (s.student_code || '').trim(),
      studentIdAU: s.student_code_au?.trim() || undefined,
      fullName: (s.full_name || '').trim(),
      email,
      personalEmail: s.personal_email?.trim() || undefined,
      status: s.status?.trim() || undefined,
      isActive: isStudentActiveStatus(s.status),
    };
    directory.push(entry);

    const vnKey = normalizeIdentifier(entry.studentId);
    if (vnKey && !byVnCode.has(vnKey)) byVnCode.set(vnKey, entry);

    const auKey = normalizeIdentifier(entry.studentIdAU);
    if (auKey && !byAuCode.has(auKey)) byAuCode.set(auKey, entry);

    const loginKey = normalizeIdentifier(s.student_login);
    if (loginKey && !byLogin.has(loginKey)) byLogin.set(loginKey, entry);

    const emailLocal = email.split('@')[0]?.trim().toUpperCase();
    if (emailLocal && !byLogin.has(emailLocal)) byLogin.set(emailLocal, entry);
  }

  return { directory, byVnCode, byAuCode, byLogin };
}

/**
 * Loads term timetable (`sched_list`), class enrollments (`core_class_enrollments`), class metadata (`core_class_offerings` + `core_courses`),
 * and people (`core_people`) using the main app's shared Supabase client, while enriching student records
 * directly from the main app's `dataset`. Results and lecturers are cached per term in memory.
 */
export async function syncRescheduleTermData(
  term: TermOption | null,
  dataset: DatasetState,
  options: { signal?: AbortSignal; forceRefresh?: boolean } = {}
): Promise<RescheduleSyncResult> {
  if (!isSupabaseConfigured()) {
    throw new Error('Chưa cấu hình kết nối Supabase dùng chung của hệ thống.');
  }

  const cacheKey = term ? term.key : 'ALL';
  if (!options.forceRefresh) {
    const cached = termSyncCache.get(cacheKey);
    if (cached) {
      return cached;
    }
  }

  const termFilter = term
    ? { semester: term.semester, year: term.year, half: term.half }
    : undefined;

  const needLecturers = options.forceRefresh || cachedLecturers === null;

  const [coreCoursesRes, rawScheds, rawStudents, corePeopleRes] = await Promise.all([
    term
      ? loadCoreOfferingsForTerm({ semester: term.semester, year: term.year }).then((r) => ({
          kind: 'term' as const,
          rows: r.offerings,
        }))
      : loadCoreAllOfferings().then((r) => ({
          kind: 'all' as const,
          rows: r.rows,
        })),
    fetchTablePaginated<any>(
      'sched_list',
      'id, semester, year, half, class, lec_sequence, desc, date, slot, lecturer1, lecturer2, room, created_at, updated_at',
      { signal: options.signal, termFilter }
    ),
    loadCoreClassEnrollments(
      term
        ? {
            semester: term.semester,
            year: term.year,
            half: term.half,
            signal: options.signal,
          }
        : { signal: options.signal }
    ),
    needLecturers ? loadCorePeopleFull() : Promise.resolve(null),
  ]);

  const warnings: DataQualityWarning[] = [];

  const courses: RescheduleCourseInfo[] =
    coreCoursesRes.kind === 'term'
      ? coreCoursesRes.rows.map((row) => ({
          id: row.id,
          semester: term?.semester || '',
          year: term?.year || 0,
          half: row.half || '',
          className: row.className,
          subjectCode: row.subjectCode,
          subjectName: row.subjectName,
          block: row.half || undefined,
          blended: row.blended,
          slot: row.slot,
          lecturers: row.lecturerHandles.length > 0 ? row.lecturerHandles.join(', ') : undefined,
          numberOfStudent: row.numberOfStudent,
          fail: row.failCount != null ? String(row.failCount) : undefined,
          startDay: row.startDay,
          endDay: row.endDay,
        }))
      : coreCoursesRes.rows.map((row) => ({
          id: row.id,
          semester: row.semester,
          year: row.year,
          half: row.half,
          className: row.class_name,
          subjectCode: row.subject_code,
          subjectName: row.subject_name,
          block: row.half || undefined,
        }));

  const courseByClassMap = new Map<string, RescheduleCourseInfo>();
  for (const c of courses) {
    const key = normalizeIdentifier(c.className);
    if (key && !courseByClassMap.has(key)) {
      courseByClassMap.set(key, c);
    }
  }

  // Shared student directory derived from main app's dataset (core_students)
  const {
    directory: studentDirectory,
    byVnCode,
    byAuCode,
    byLogin,
  } = buildStudentDirectoryFromDataset(dataset);

  const sessions: ScheduleSession[] = rawScheds.map((row) => {
    const rawClassName = (row.class ?? '').trim();
    const normClass = normalizeIdentifier(rawClassName);
    const matchedCourse = courseByClassMap.get(normClass);

    const fallbackCourseMatch = rawClassName.match(/^([A-Za-z]{3}\d{5})/);
    const courseCode =
      matchedCourse?.subjectCode ||
      (fallbackCourseMatch ? fallbackCourseMatch[1].toUpperCase() : rawClassName);
    const courseName =
      matchedCourse?.subjectName ||
      dataset.courseCatalog.get(courseCode.toUpperCase())?.name ||
      courseCode;

    if (!matchedCourse && rawClassName) {
      warnings.push({
        table: 'sched_list',
        rowId: String(row.id),
        field: 'class',
        rawValue: rawClassName,
        message: `Lớp "${rawClassName}" chưa khớp với core_class_offerings.class_name.`,
      });
    }

    const slotParsed = parseSlotText(row.slot);
    if (!slotParsed.valid) {
      warnings.push({
        table: 'sched_list',
        rowId: String(row.id),
        field: 'slot',
        rawValue: slotParsed.raw,
        message: `Buổi ID ${row.id} (${rawClassName}): ${slotParsed.warning}`,
      });
    }

    const dateNorm = normalizeSupabaseDate(row.date);
    if (!dateNorm) {
      warnings.push({
        table: 'sched_list',
        rowId: String(row.id),
        field: 'date',
        rawValue: String(row.date ?? ''),
        message: `Buổi ID ${row.id} (${rawClassName}): Ngày "${row.date ?? ''}" không hợp lệ.`,
      });
    }

    const roomNorm = normalizeIdentifier(row.room);
    const lecSeq = row.lec_sequence != null ? String(row.lec_sequence).trim() : '';
    const desc = (row.desc ?? '').trim();
    const sessionTitle =
      lecSeq && desc
        ? `Buổi ${lecSeq} - ${desc}`
        : desc || (lecSeq ? `Buổi ${lecSeq}` : `Buổi #${row.id}`);

    const isExam =
      /thi|test|exam|final|lab\s*test|progress/i.test(desc) ||
      /thi|test|exam/i.test(sessionTitle);

    return {
      id: String(row.id),
      season: normalizeSeason(row.semester),
      year: Number(row.year) || 0,
      half: normalizeHalf(row.half),
      className: rawClassName,
      courseCode,
      courseName,
      sessionTitle,
      date: dateNorm,
      slotIds: slotParsed.slotIds,
      rawSlot: slotParsed.raw,
      slotParseError: slotParsed.valid ? undefined : slotParsed.warning,
      room: roomNorm,
      lecturer: (row.lecturer1 ?? '').trim(),
      lecturer2: (row.lecturer2 ?? '').trim() || undefined,
      isExam,
      createdAt: row.created_at ?? undefined,
      updatedAt: row.updated_at ?? undefined,
    };
  });

  const students: RescheduleStudent[] = rawStudents.map((row) => {
    const studentId = (row.student_code ?? '').trim();
    const fullName = (row.full_name ?? '').trim();
    const className = (row.class_name ?? '').trim();
    const status = (row.status ?? '').trim();
    const username = (row.student_login ?? '').trim() || undefined;
    const studentIdAU = (row.student_code_au ?? '').trim() || undefined;

    if (!className) {
      warnings.push({
        table: 'core_class_enrollments',
        rowId: String(row.id),
        field: 'class_name',
        rawValue: '',
        message: `Sinh viên ${studentId || row.id} (${fullName || 'Chưa rõ tên'}) thiếu tên lớp (class_name).`,
      });
    }

    const match =
      byVnCode.get(normalizeIdentifier(studentId)) ||
      byAuCode.get(normalizeIdentifier(studentIdAU)) ||
      byLogin.get(normalizeIdentifier(username));

    return {
      id: String(row.id),
      studentId,
      fullName: fullName || match?.fullName || '',
      username,
      studentIdAU,
      email: match?.email || undefined,
      personalEmail: match?.personalEmail,
      className,
      jointDate: (row.joint_date ?? '').trim() || undefined,
      status,
      fee: (row.fee ?? '').trim() || undefined,
      semester: (row.semester ?? '').trim() || undefined,
      year: row.year != null ? Number(row.year) : undefined,
      half: (row.half ?? '').trim() || undefined,
      isActive: isStudentActiveStatus(status),
    };
  });

  if (corePeopleRes) {
    cachedLecturers = corePeopleRes.rows.map((row) => ({
      id: String(row.id),
      stt: row.stt != null ? String(row.stt).trim() : undefined,
      fullName: (row.full_name ?? '').trim(),
      localUser: (row.local_user ?? '').trim() || undefined,
      email: (row.email ?? '').trim() || undefined,
      emailAu: (row.email_au ?? '').trim() || undefined,
      emailFpt: (row.email_fpt ?? '').trim() || undefined,
      major: (row.major ?? '').trim() || undefined,
      title: (row.title ?? '').trim() || undefined,
      academicRank: (row.academic_rank ?? '').trim() || undefined,
      fulltimeParttime: (row.fulltime_parttime ?? '').trim() || undefined,
    }));
  }

  const lecturers = cachedLecturers ?? [];

  const excludedInactiveCount = students.filter((s) => s.isActive === false).length;
  const missingClassCount = students.filter(
    (s) => s.isActive !== false && !normalizeIdentifier(s.className)
  ).length;

  const lecturerRlsWarning =
    lecturers.length === 0
      ? 'Thiếu quyền đọc bảng core_people (RLS SELECT chưa được bật hoặc bảng đang rỗng).'
      : null;

  const stdListRlsWarning =
    courses.length > 0 && students.length === 0
      ? 'Bảng core_class_enrollments trả về 0 dòng dù đã có lớp trong core_class_offerings — kiểm tra policy SELECT hoặc migration trên core_class_enrollments.'
      : null;

  const result: RescheduleSyncResult = {
    term,
    sessions,
    courses,
    students,
    studentDirectory,
    allStudentsRawCount: rawStudents.length,
    excludedInactiveCount,
    missingClassCount,
    lecturers,
    lecturerRlsWarning,
    stdListRlsWarning,
    warnings,
    counts: {
      sched_list: rawScheds.length,
      course_list: courses.length,
      std_list: rawStudents.length,
      lecturer: lecturers.length,
      dataset_students: dataset.students.length,
    },
    syncedAt: new Date().toISOString(),
  };

  termSyncCache.set(cacheKey, result);
  return result;
}
