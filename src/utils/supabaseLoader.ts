/**
 * Supabase Data Loader for Swinburne Vietnam (Da Nang)
 * Fetches academic data directly from Supabase tables & views:
 * - core_students: Student profiles & statuses
 * - core_transcripts: Academic transcripts table
 * - exemption: Course exemptions
 * - preterm_fail: PreTerm failure records
 * - core_class_offerings / core_courses / terms: Open courses & terms
 * - subject_list: Course catalog & requisites
 * - sequence_mapping: Degree pathway sequence sheets
 * 
 * SECURITY: Never selects or exposes personal ID (cccd).
 */

import { supabase, isSupabaseConfigured } from '../lib/supabase';
import {
  Student,
  TranscriptEntry,
  ExemptionEntry,
  PreTermFailEntry,
  CourseInfo,
  SheetMapping,
  IntakeBlock,
  TermSequence,
  CurrentTermInfo,
  DatasetState,
  MinorUnitRow,
  RecognizedMinorDefinition,
} from '../types';
import { normalizeTermToIntakeCode } from './mappingRules';
import { parseExcelSubjectList, parseExcelSequenceSheet, parseExcelMinorSheet } from './excelParsers';
import { parseCourseLevel } from './courseLevel';
import { isGCOrVOVCourse } from './studentProfile';
import { setRuntimeMinorsCatalog, syncMinorCoursesIntoCatalog } from './minorRules';
import { populateCatalogWithAddedCourses } from './addedCoursesService';
import {
  loadCoreOpenCourseCodes,
  loadCoreStudents,
  loadCoreTerms,
  loadCoreTranscripts,
} from '../services/coreAcademicService';
import * as XLSX from 'xlsx';

export interface TermKey {
  semester: string;
  year: number;
  half?: string;
}

export interface AvailableTermOption {
  semester: string;
  year: number;
  half?: string;
  label: string;
  seasonYear: string;
  termCode: string;
  termOrder: number;
}

/**
 * Universal pagination helper for Supabase PostgREST (1,000 records limit per query).
 */
export async function fetchAll<T>(
  fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: any }>
): Promise<T[]> {
  const PAGE_SIZE = 1000;
  let from = 0;
  const allData: T[] = [];

  while (true) {
    const { data, error } = await fetchPage(from, from + PAGE_SIZE - 1);
    if (error) {
      throw error;
    }
    if (!data || data.length === 0) {
      break;
    }
    allData.push(...data);
    if (data.length < PAGE_SIZE) {
      break;
    }
    from += PAGE_SIZE;
  }

  return allData;
}

/**
 * Computes canonical term code and ordering from season and year.
 * Spring -> Jan-YY
 * Summer -> May-YY
 * Fall   -> Sep-YY
 */
export function computeTermInfo(semester: string, year: number, half?: string): CurrentTermInfo {
  const sLower = semester.trim().toLowerCase();
  let season = 'Fall';
  let termPrefix = 'Sep';
  let month = 9;

  if (sLower.includes('spring')) {
    season = 'Spring';
    termPrefix = 'Jan';
    month = 1;
  } else if (sLower.includes('summer')) {
    season = 'Summer';
    termPrefix = 'May';
    month = 5;
  } else {
    season = 'Fall';
    termPrefix = 'Sep';
    month = 9;
  }

  const yy = String(year).slice(-2);
  const termCode = `${termPrefix}-${yy}`;
  const termOrder = year * 12 + month;
  const halfLabel = half && half.trim() && !half.toLowerCase().includes('không') ? ` ${half}` : '';

  return {
    seasonYear: `${season}${year}`,
    termCode,
    termOrder,
    fileName: `Supabase: ${season} ${year}${halfLabel}`,
  };
}

let cachedAvailableTerms: AvailableTermOption[] | null = null;
let inFlightTermsPromise: Promise<AvailableTermOption[]> | null = null;

export function invalidateAvailableTermsCache(): void {
  cachedAvailableTerms = null;
  inFlightTermsPromise = null;
}

/**
 * Queries distinct semesters and years available in Supabase to let users switch terms.
 * Uses in-memory cache + in-flight deduplication so repeated callers (Pathway & Reschedule) share one query.
 */
export async function getAvailableTermsFromSupabase(forceRefresh = false): Promise<AvailableTermOption[]> {
  if (!forceRefresh && cachedAvailableTerms) {
    return cachedAvailableTerms;
  }
  if (!forceRefresh && inFlightTermsPromise) {
    return inFlightTermsPromise;
  }

  const fallbackTerms: AvailableTermOption[] = [
    {
      semester: 'Fall',
      year: 2026,
      half: 'Half 1',
      label: 'Fall 2026 (Half 1)',
      seasonYear: 'Fall2026',
      termCode: 'Sep-26',
      termOrder: 2026 * 12 + 9,
    },
  ];

  if (!isSupabaseConfigured()) {
    cachedAvailableTerms = fallbackTerms;
    return fallbackTerms;
  }

  inFlightTermsPromise = (async () => {
    try {
      const { terms: coreTerms } = await loadCoreTerms({ onlyWithOfferings: true });
      if (coreTerms.length > 0) {
        const mapped: AvailableTermOption[] = coreTerms.map((t) => {
          const info = computeTermInfo(t.semester, t.year);
          return {
            semester: t.semester,
            year: t.year,
            label: `${t.semester} ${t.year}`,
            seasonYear: info.seasonYear,
            termCode: t.termCode || info.termCode,
            termOrder: info.termOrder,
          };
        });
        mapped.sort((a, b) => b.termOrder - a.termOrder);
        cachedAvailableTerms = mapped;
        return mapped;
      }

      cachedAvailableTerms = fallbackTerms;
      return fallbackTerms;
    } catch {
      return fallbackTerms;
    } finally {
      inFlightTermsPromise = null;
    }
  })();

  return inFlightTermsPromise;
}

/**
 * Loads the complete academic dataset from Supabase for a specified term.
 * If term is omitted, automatically resolves the latest available term.
 */

export interface SupabaseTableHealth {
  tableName: string;
  label: string;
  status: 'ok' | 'empty' | 'missing' | 'error';
  rowCount: number;
  message: string;
}

export interface SupabaseHealthReport {
  isConfigured: boolean;
  supabaseUrl: string;
  isAuthenticated: boolean;
  userEmail: string | null;
  overallStatus: 'connected_has_data' | 'connected_empty_academic' | 'error';
  tables: SupabaseTableHealth[];
  samplePost?: any;
}

/**
 * Runs a comprehensive health check on the Supabase database.
 */
export async function checkSupabaseHealth(): Promise<SupabaseHealthReport> {
  const url = (import.meta.env.VITE_SUPABASE_URL as string) || '';
  if (!isSupabaseConfigured()) {
    return {
      isConfigured: false,
      supabaseUrl: url,
      isAuthenticated: false,
      userEmail: null,
      overallStatus: 'error',
      tables: [],
    };
  }

  const { data: { session } } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }));
  const isAuthenticated = Boolean(session?.user);
  const userEmail = session?.user?.email || null;

  const targetTables = [
    { name: 'terms', label: 'Kỳ học chuẩn' },
    { name: 'core_students', label: 'Hồ sơ & trạng thái SV' },
    { name: 'core_people', label: 'Giảng viên & nhân sự' },
    { name: 'core_courses', label: 'Danh mục môn học' },
    { name: 'core_class_offerings', label: 'Lớp mở theo kỳ' },
    { name: 'core_class_lecturers', label: 'Phân công giảng viên theo lớp' },
    { name: 'core_transcripts', label: 'Bảng điểm sinh viên' },
    { name: 'exemption', label: 'Danh sách miễn môn' },
    { name: 'preterm_fail', label: 'Sinh viên fail PreTerm' },
    { name: 'subject_list', label: 'Danh mục môn học & Requisite' },
    { name: 'sequence_mapping', label: 'Ma trận lộ trình 9 kỳ' },
    { name: 'minor_units', label: 'Danh mục & lộ trình Minor' },
    { name: 'ne_plans', label: 'Kế hoạch lộ trình NE Plan' },
    { name: 'sched_list', label: 'Lịch học chi tiết từng buổi' },
    { name: 'core_class_enrollments', label: 'Danh sách sinh viên theo lớp' },
    { name: 'attendance', label: 'Điểm danh theo ngày' },
    { name: 'class_arrangement', label: 'Phương án xếp lớp học kỳ mới' },
    { name: 'vov_exemptions', label: 'Quản lý miễn giảm & bằng chứng VOV' },
  ];

  const tableResults: SupabaseTableHealth[] = [];
  let samplePost: any = null;

  for (const t of targetTables) {
    try {
      const { data, error, count } = await supabase
        .from(t.name)
        .select('*', { count: 'exact' })
        .limit(2);

      if (error) {
        const isMissing = error.code === '42P01' || error.message.toLowerCase().includes('schema cache');
        tableResults.push({
          tableName: t.name,
          label: t.label,
          status: isMissing ? 'missing' : 'error',
          rowCount: 0,
          message: isMissing ? 'Bảng chưa được tạo trong Supabase' : error.message,
        });
      } else {
        const rows = count !== null && count !== undefined ? count : (data?.length || 0);
        tableResults.push({
          tableName: t.name,
          label: t.label,
          status: rows > 0 ? 'ok' : 'empty',
          rowCount: rows,
          message: rows > 0 ? `Đang có ${rows} bản ghi` : 'Bảng rỗng (0 dòng)',
        });
      }
    } catch (err: any) {
      tableResults.push({
        tableName: t.name,
        label: t.label,
        status: 'error',
        rowCount: 0,
        message: err.message || 'Lỗi kiểm tra bảng',
      });
    }
  }

  const hasAcademicData = tableResults.some(t => t.rowCount > 0);

  return {
    isConfigured: true,
    supabaseUrl: url,
    isAuthenticated,
    userEmail,
    overallStatus: hasAcademicData ? 'connected_has_data' : 'connected_empty_academic',
    tables: tableResults,
    samplePost,
  };
}

/**
 * Loads the complete academic dataset from Supabase for a specified term.
 * If term is omitted, automatically resolves the latest available term.
 * Falls back to sample Excel/mock cohort if Supabase tables are empty.
 */
export async function loadDatasetFromSupabase(targetTerm?: TermKey): Promise<DatasetState> {
  const isConfig = isSupabaseConfigured();

  // Try to use active session if available, but do not block unauthenticated users
  if (isConfig) {
    try {
      const { data: { session: activeSession } } = await supabase.auth.getSession();
      if (activeSession) {
        await supabase.auth.setSession({
          access_token: activeSession.access_token,
          refresh_token: activeSession.refresh_token,
        });
      }
    } catch {
      // Ignore auth error and continue in anonymous / public mode
    }
  }

  // 1. Resolve term to load
  let activeTerm = targetTerm;
  if (!activeTerm) {
    const availableTerms = await getAvailableTermsFromSupabase();
    activeTerm = availableTerms[0] || { semester: 'Fall', year: 2026, half: 'Half 1' };
  }

  const currentTermInfo = computeTermInfo(activeTerm.semester, activeTerm.year, activeTerm.half);
  const loadedSheets: string[] = [];
  const errorMessages: string[] = [];

  // Universal safe fetcher for entire tables using PostgREST pagination
  const fetchTableAll = async <T>(tableName: string, selectCols = '*'): Promise<T[]> => {
    if (!isConfig) return [];
    try {
      return await fetchAll<T>(async (from, to) => {
        const res = await (supabase as any).from(tableName).select(selectCols).range(from, to);
        return { data: (res.data as unknown as T[]) ?? null, error: res.error };
      });
    } catch (err: any) {
      if (!err.message?.includes('schema cache')) {
        errorMessages.push(`Lỗi tải bảng ${tableName}: ${err.message || String(err)}`);
      }
      return [];
    }
  };

  // 2. Fetch all required tables in parallel
  const [
    coreStudentsRes,
    coreOpenCodesRes,
    coreTranscriptsRes,
    rawExemptions,
    rawPretermFail,
    rawSubjectList,
    rawSequenceMapping,
    rawMinorUnits,
  ] = await Promise.all([
    isConfig ? loadCoreStudents() : Promise.resolve({ students: [] as Student[], source: 'core' as const }),
    isConfig ? loadCoreOpenCourseCodes() : Promise.resolve({ codes: [] as string[], source: 'core' as const }),
    isConfig ? loadCoreTranscripts() : Promise.resolve({ rows: [] as any[], source: 'core' as const }),

    // D. exemption - Exemptions
    fetchTableAll<any>(
      'exemption',
      'semester, year, half, no, user, user_code, subject_code, subject_name, number_credit, note'
    ),

    // E. preterm_fail - PreTerm fail records
    fetchTableAll<any>(
      'preterm_fail',
      'semester, year, preterm, student_name, student_code, subject_code, group_name, subject_name, grade, status, percent_of_absences'
    ),

    // G. subject_list (from course catalog; fallback gracefully if extended columns not migrated yet)
    (async () => {
      if (!isConfig) return [];
      try {
        return await fetchAll<any>(async (from, to) => {
          const res = await (supabase as any)
            .from('subject_list')
            .select('faculty, code, type, name, cps, requisites, level, source_type, note')
            .range(from, to);
          return { data: (res.data as unknown as any[]) ?? null, error: res.error };
        });
      } catch {
        return await fetchTableAll<any>(
          'subject_list',
          'faculty, code, type, name, cps, requisites'
        );
      }
    })(),

    // H. sequence_mapping (degree pathway sequences)
    fetchTableAll<any>(
      'sequence_mapping',
      'sheet_code, intake_raw, intake_code, term_index, term_name, courses, total_courses'
    ),

    // I. minor_units (Academic Minor catalog & BUS/Non-BUS paths)
    (async () => {
      if (!isConfig) return [];
      try {
        return await fetchAll<any>(async (from, to) => {
          const res = await (supabase as any)
            .from('minor_units')
            .select('minor_code, minor_name, unit_code, unit_name, role, cps, requisites, status, path_bus, path_non_bus, note, sort_order')
            .order('sort_order', { ascending: true })
            .range(from, to);
          return { data: (res.data as unknown as any[]) ?? null, error: res.error };
        });
      } catch {
        return [];
      }
    })(),
  ]);

  // 3. Process Students (core_students)
  const students: Student[] = coreStudentsRes.students;
  if (students.length > 0) {
    loadedSheets.push(`Supabase: core_students (${students.length} sinh viên)`);
  } else {
    loadedSheets.push('Supabase: core_students (0 sinh viên)');
  }

  // 4. Index Students
  const studentMap = new Map<string, Student>();
  const studentLoginMap = new Map<string, Student>();
  for (const s of students) {
    if (s.student_code) studentMap.set(s.student_code.toUpperCase(), s);
    if (s.student_login) studentLoginMap.set(s.student_login.toLowerCase(), s);
  }

  // 5. Process Transcripts (core_transcripts)
  let transcripts: TranscriptEntry[] = [];
  const transcriptsByStudent = new Map<string, TranscriptEntry[]>();

  for (const r of coreTranscriptsRes.rows) {
    const rawUser = String(r.student_login || '').trim().toLowerCase();
    let stdId = String(r.student_code || '').trim().toUpperCase();

    if (!stdId && rawUser) {
      const matched = studentLoginMap.get(rawUser);
      if (matched?.student_code) {
        stdId = matched.student_code.toUpperCase();
      }
    }

    if (!stdId && !rawUser) continue;

    const rawCode = String(r.subject_code || '').trim().toUpperCase();
    const rawName = String(r.subject_name || '').trim();
    const rawCps = r.credit_points;
    const rawMark = r.mark_raw;
    const rawStatus = r.status;
    const rawSubjSem = r.subject_semester;
    const rawTermCode = r.term_code;
    const rawEnroll = r.enrollment_attempt;

    let unitCode = rawCode;
    let unitName = rawName;
    let creditPoints = typeof rawCps === 'number' ? rawCps : parseFloat(String(rawCps)) || 0;
    let mark = rawMark !== null && rawMark !== undefined ? String(rawMark).trim() : '';
    let status = String(rawStatus || '--').trim();
    const cleanedSubjSem = String(rawSubjSem || '').trim();
    const cleanedTermCode = String(rawTermCode || '').trim();
    let subjectSemester =
      cleanedSubjSem && cleanedSubjSem !== '--' && cleanedSubjSem !== '—'
        ? cleanedSubjSem
        : cleanedTermCode;
    let noOfEnrollment =
      rawEnroll !== null && rawEnroll !== undefined && String(rawEnroll).trim() !== ''
        ? String(rawEnroll)
        : '';

    // Auto-detect shifted column alignment from Excel import:
    if (/^\d+$/.test(rawCode) && /^[A-Z]{2,6}[-_]?\w+/i.test(rawName)) {
      unitCode = rawName.toUpperCase();
      unitName = String(rawCps || '').trim();
      creditPoints = typeof rawMark === 'number' ? rawMark : parseFloat(String(rawMark)) || 12.5;
      mark = rawStatus !== null && rawStatus !== undefined ? String(rawStatus).trim() : '';
      status = String(rawSubjSem || '--').trim();
      subjectSemester = String(rawEnroll || '').trim();
      noOfEnrollment = '';
    }

    // Skip non-real rows
    if (!unitCode || unitCode === 'NO.' || unitCode === 'UNIT CODE' || unitCode === '--') {
      continue;
    }

    const sLower = status.toLowerCase();
    if (sLower === 'pass' || sLower.includes('pass')) status = 'Pass';
    else if (sLower === 'studying' || sLower.includes('study')) status = 'Studying';
    else if (sLower === 'fail' || sLower.includes('fail')) status = 'Fail';
    else if (sLower === 'transfer' || sLower.includes('transfer')) status = 'Transfer';
    else if (sLower === '--') status = '--';

    let category = String(r.category || 'CORE').trim().toUpperCase();
    if (isGCOrVOVCourse(unitCode, category, unitName)) {
      creditPoints = 0;
    }

    const entry: TranscriptEntry = {
      user: rawUser,
      std_id_vn: stdId,
      name: String(r.full_name || '').trim(),
      category,
      unit_code: unitCode,
      unit_name: unitName,
      credit_points: creditPoints,
      mark,
      status,
      subject_semester: subjectSemester,
      no_of_enrollment: noOfEnrollment,
    };

    transcripts.push(entry);
  }

  loadedSheets.push(`Supabase: core_transcripts (${transcripts.length} bản ghi điểm)`);

  for (const entry of transcripts) {
    const matchedStudent =
      (entry.std_id_vn ? studentMap.get(entry.std_id_vn) : undefined) ||
      (entry.user ? studentLoginMap.get(entry.user) : undefined);

    const keysToIndex = new Set<string>();
    if (entry.std_id_vn) keysToIndex.add(entry.std_id_vn.toUpperCase());
    if (entry.user) keysToIndex.add(entry.user.toLowerCase());
    if (matchedStudent?.student_code) keysToIndex.add(matchedStudent.student_code.toUpperCase());
    if (matchedStudent?.student_login) keysToIndex.add(matchedStudent.student_login.toLowerCase());

    for (const key of keysToIndex) {
      if (!transcriptsByStudent.has(key)) {
        transcriptsByStudent.set(key, []);
      }
      transcriptsByStudent.get(key)!.push(entry);
    }
  }

  // 6. Process Open Courses (core_class_offerings)
  const openCourses = new Set<string>();
  for (const code of coreOpenCodesRes.codes) {
    openCourses.add(code);
  }
  loadedSheets.push(`Supabase: core_class_offerings (${openCourses.size} môn mở)`);

  // 8. Process Exemptions (exemption)
  let exemptions: ExemptionEntry[] = [];
  const exemptionsByStudent = new Map<string, ExemptionEntry[]>();

  for (const r of rawExemptions) {
    const subjectCode = String(r.subject_code || '').trim().toUpperCase();
    if (!subjectCode || subjectCode === 'SUBJECT_CODE' || subjectCode === 'MÃ MÔN') continue;

    let studentCode = String(r.student_code || r.user_code || '').trim().toUpperCase();
    const user = String(r.user || '').trim().toLowerCase();

    // Resolve studentCode from login if missing
    if (!studentCode && user) {
      const matched = studentLoginMap.get(user);
      if (matched) {
        studentCode = matched.student_code.toUpperCase();
      }
    }

    if (!studentCode && !user) continue;

    const creditRaw = r.number_credit;
    let numberCredit = typeof creditRaw === 'number' ? creditRaw : parseFloat(String(creditRaw)) || 0;
    if (isGCOrVOVCourse(subjectCode, undefined, r.subject_name)) {
      numberCredit = 0;
    }
    const isXM = subjectCode.startsWith('XM');

    const entry: ExemptionEntry = {
      semester: String(r.semester || ''),
      year: r.year ? String(r.year) : '',
      half: r.half ? String(r.half) : '',
      no: r.no ? String(r.no) : '',
      user,
      student_code: studentCode,
      subject_code: subjectCode,
      subject_name: String(r.subject_name || ''),
      number_credit: numberCredit,
      note: String(r.note || ''),
      isXM,
    };

    exemptions.push(entry);
  }

  for (const entry of exemptions) {
    const matchedStudent =
      (entry.student_code ? studentMap.get(entry.student_code.toUpperCase()) : undefined) ||
      (entry.user ? studentLoginMap.get(entry.user.toLowerCase()) : undefined);

    const keysToIndex = new Set<string>();
    if (entry.student_code) keysToIndex.add(entry.student_code.toUpperCase());
    if (entry.user) keysToIndex.add(entry.user.toLowerCase());
    if (matchedStudent?.student_code) keysToIndex.add(matchedStudent.student_code.toUpperCase());
    if (matchedStudent?.student_login) keysToIndex.add(matchedStudent.student_login.toLowerCase());

    for (const key of keysToIndex) {
      if (!exemptionsByStudent.has(key)) {
        exemptionsByStudent.set(key, []);
      }
      exemptionsByStudent.get(key)!.push(entry);
    }
  }

  if (exemptions.length > 0) {
    loadedSheets.push(`Miễn môn: ${exemptions.length} bản ghi`);
  }

  // 9. Process PreTerm Fails (preterm_fail)
  let preTermFails: PreTermFailEntry[] = rawPretermFail
    .filter((r) => r.student_code && (r.subject_code || r.group_name))
    .map((r) => ({
      semester: String(r.semester || ''),
      year: r.year ? String(r.year) : '',
      preterm: r.preterm ? String(r.preterm) : '',
      student_name: String(r.student_name || ''),
      student_code: String(r.student_code || '').trim().toUpperCase(),
      subject_code: String(r.subject_code || r.group_name || '').trim().toUpperCase(),
      subject_name: String(r.subject_name || ''),
      grade: r.grade !== null && r.grade !== undefined ? String(r.grade) : '',
      status: String(r.status || 'Failed'),
      percent_of_absences: r.percent_of_absences !== null && r.percent_of_absences !== undefined ? String(r.percent_of_absences) : '',
    }));

  if (preTermFails.length > 0) {
    loadedSheets.push(`PreTerm Fail: ${preTermFails.length} bản ghi`);
  }

  // 10. Process Course Catalog (subject_list) & Fallback to sample xlsx if empty
  let courseCatalog = new Map<string, CourseInfo>();
  if (rawSubjectList.length > 0) {
    for (const r of rawSubjectList) {
      const code = String(r.code || '').trim().toUpperCase();
      if (!code) continue;
      const isGcOrVov = isGCOrVOVCourse(code, r.type, r.name);
      const rawCpsVal = typeof r.cps === 'number' ? r.cps : parseFloat(String(r.cps)) || 12.5;
      const cpsVal = isGcOrVov ? 0 : rawCpsVal;
      courseCatalog.set(code, {
        faculty: String(r.faculty || '').trim(),
        code,
        type: String(r.type || '').trim(),
        name: String(r.name || '').trim(),
        cps: cpsVal,
        requisites: String(r.requisites || 'None').trim(),
        level: parseCourseLevel(r.level, code),
        sourceType: r.source_type || undefined,
        note: r.note ? String(r.note) : undefined,
      });
    }
    loadedSheets.push(`Supabase: subject_list (${courseCatalog.size} môn)`);
  }

  // 11. Process Sequence Sheets (sequence_mapping) & Fallback to sample xlsx if empty
  const sequenceSheets = new Map<string, SheetMapping>();
  if (rawSequenceMapping.length > 0) {
    // Group rows by sheet_code
    const sheetRowsMap = new Map<string, any[]>();
    for (const r of rawSequenceMapping) {
      const sheet = String(r.sheet_code || '').trim().toUpperCase();
      if (!sheet) continue;
      if (!sheetRowsMap.has(sheet)) {
        sheetRowsMap.set(sheet, []);
      }
      sheetRowsMap.get(sheet)!.push(r);
    }

    for (const [sheetCode, rows] of sheetRowsMap.entries()) {
      const termHeadersSet = new Set<string>();
      const intakes: Record<string, IntakeBlock> = {};

      for (const row of rows) {
        const intakeCode = String(row.intake_code || '').trim();
        const intakeRaw = String(row.intake_raw || `Intake ${intakeCode}`).trim();
        const termName = String(row.term_name || '').trim();
        const termIndex = parseInt(String(row.term_index), 10) || 1;
        const totalCourses = parseInt(String(row.total_courses), 10) || 0;

        let courses: string[] = [];
        if (Array.isArray(row.courses)) {
          courses = row.courses.map((c: any) => String(c).trim());
        } else if (typeof row.courses === 'string') {
          try {
            const parsed = JSON.parse(row.courses);
            if (Array.isArray(parsed)) {
              courses = parsed.map((c: any) => String(c).trim());
            }
          } catch {
            courses = [row.courses];
          }
        }

        if (termName) {
          termHeadersSet.add(termName);
        }

        if (!intakes[intakeCode]) {
          intakes[intakeCode] = {
            intakeRaw,
            intakeCode,
            terms: [],
            totalCoursesCount: totalCourses,
          };
        }

        intakes[intakeCode].terms.push({
          termIndex,
          termName,
          courses,
        });
      }

      // Sort terms inside each intake by termIndex
      for (const intake of Object.values(intakes)) {
        intake.terms.sort((a, b) => a.termIndex - b.termIndex);
        if (intake.totalCoursesCount === 0) {
          intake.totalCoursesCount = intake.terms.reduce((acc, t) => acc + t.courses.length, 0);
        }
      }

      sequenceSheets.set(sheetCode, {
        sheetCode,
        termHeaders: Array.from(termHeadersSet),
        intakes,
      });

      loadedSheets.push(`Supabase: sequence_mapping ${sheetCode} (${Object.keys(intakes).length} intakes)`);
    }
  }

  // 12. Process Minor Units from Supabase (minor_units)
  let minorRows: MinorUnitRow[] = rawMinorUnits
    .map((r: any) => ({
      minor_code: String(r.minor_code || '').trim().toUpperCase(),
      minor_name: String(r.minor_name || '').trim(),
      unit_code: String(r.unit_code || '').trim().toUpperCase(),
      unit_name: String(r.unit_name || '').trim(),
      role: String(r.role || 'Required').trim(),
      cps: typeof r.cps === 'number' ? r.cps : parseFloat(String(r.cps)) || 12.5,
      requisites: String(r.requisites || '').trim(),
      status: String(r.status || 'Active').trim(),
      path_bus: Boolean(r.path_bus),
      path_non_bus: Boolean(r.path_non_bus),
      note: String(r.note || '').trim(),
    }))
    .filter((r: MinorUnitRow) => r.minor_code && r.unit_code);

  let minorsCatalog: RecognizedMinorDefinition[] = [];
  if (minorRows.length > 0) {
    minorsCatalog = setRuntimeMinorsCatalog(minorRows);
    loadedSheets.push(`Supabase: minor_units (${minorsCatalog.length} minors, ${minorRows.length} dòng)`);
  }

  // Fallback to bundled Excel ONLY for whichever table is completely empty in Supabase
  if (courseCatalog.size === 0 || sequenceSheets.size === 0 || minorRows.length === 0) {
    try {
      const res = await fetch('/assets/sample/course_sequence_mapping.xlsx');
      if (res.ok) {
        const buf = await res.arrayBuffer();
        const wb = XLSX.read(buf, { type: 'array' });

        if (courseCatalog.size === 0) {
          const subjSheet = wb.SheetNames.find((n) => n.toLowerCase().includes('subj'));
          if (subjSheet) {
            const rows = XLSX.utils.sheet_to_json(wb.Sheets[subjSheet], { header: 1, defval: '' }) as any[][];
            courseCatalog = parseExcelSubjectList(rows);
            loadedSheets.push(`Fallback: Subj. List (${courseCatalog.size} môn từ Excel mẫu)`);
          }
        }

        if (sequenceSheets.size === 0) {
          const targetSheets = ['CS-AI', 'CS-SD', 'MCMN-SM', 'MCMN-PR', 'BUS-BA', 'BUS-MKT', 'BUS-IB'];
          for (const sheetName of wb.SheetNames) {
            const matched = targetSheets.find((ts) => ts.toLowerCase() === sheetName.toLowerCase());
            if (matched) {
              const rows = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { header: 1, defval: '' }) as any[][];
              const parsed = parseExcelSequenceSheet(matched, rows);
              if (parsed) {
                sequenceSheets.set(parsed.sheetCode, parsed);
                loadedSheets.push(`Fallback: Lộ trình ${parsed.sheetCode} (từ Excel mẫu)`);
              }
            }
          }
        }

        if (minorRows.length === 0) {
          const minorSheetName = wb.SheetNames.find(
            (n) => n.trim().toLowerCase() === 'minor' || n.toLowerCase().includes('minor')
          );
          if (minorSheetName) {
            const rows = XLSX.utils.sheet_to_json(wb.Sheets[minorSheetName], { header: 1, defval: '' }) as any[][];
            minorRows = parseExcelMinorSheet(rows);
            minorsCatalog = setRuntimeMinorsCatalog(minorRows);
            loadedSheets.push(`Fallback: Minor (${minorsCatalog.length} minors từ Excel mẫu)`);
          } else {
            setRuntimeMinorsCatalog([]);
          }
        }
      } else if (minorRows.length === 0) {
        setRuntimeMinorsCatalog([]);
      }
    } catch {
      if (minorRows.length === 0) {
        setRuntimeMinorsCatalog([]);
      }
    }
  }

  // Register off-sequence Minor courses from parsed Minor sheet into runtime catalog
  syncMinorCoursesIntoCatalog(courseCatalog, minorRows);

  // Ensure user Added off-sequence courses are registered in runtime catalog
  await populateCatalogWithAddedCourses(courseCatalog);

  return {
    isLoaded: students.length > 0,
    isLoading: false,
    isDefaultLoaded: false,
    errorMessages,
    loadedSheets,
    studentCount: students.length,
    transcriptCount: transcripts.length,
    courseCount: courseCatalog.size,
    students,
    studentMap,
    studentLoginMap,
    transcriptsByStudent,
    courseCatalog,
    sequenceSheets,
    allTranscripts: transcripts,
    openCourses,
    preTermFails,
    exemptions,
    exemptionsByStudent,
    currentTermInfo,
    minorRows,
    minorsCatalog,
  };
}
