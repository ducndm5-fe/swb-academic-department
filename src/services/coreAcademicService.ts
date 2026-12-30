/**
 * Shared read layer for the normalized academic schema:
 * terms, core_students, core_people, core_courses, core_class_offerings,
 * core_class_lecturers, core_class_enrollments, and core_transcripts.
 */
import { Student } from '../types';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import {
  formatSemesterYearToMmmYy,
  getTermSortOrder,
  normalizeSeasonName,
} from '../utils/gcedSurvey/termFormat';

const PAGE_SIZE = 1000;

export interface CoreTermOption {
  key: string; // e.g. 'Sep-26'
  termCode: string; // canonical Mmm-YY
  semester: string; // 'Spring' | 'Summer' | 'Fall'
  year: number;
  label: string; // e.g. 'Sep-26'
  sortOrder: number;
}

export interface CoreClassOption {
  className: string;
  subjectCode: string;
  subjectName: string;
  major: string;
  expectedCount: number;
}

export interface CoreClassStudent {
  id: string;
  studentId: string;
  fullName?: string;
  className: string;
  status?: string;
  studentStatus?: string;
  classStatus?: string;
}

export interface CoreOfferingSummaryItem {
  semester: string; // Mmm-YY
  subj_code: string;
  subj_name: string;
  major?: string;
  class_names: string[];
  lecturer_handles: string[];
  total_students: number;
}

export interface CoreLecturerSuggestion {
  handle: string;
  fullName: string;
  emailFe: string;
  emailSwin: string;
}

export type CoreDataSource = 'core';

async function fetchAllRows<T>(
  buildQuery: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: any }>
): Promise<T[]> {
  const all: T[] = [];
  let from = 0;
  while (true) {
    const to = from + PAGE_SIZE - 1;
    const { data, error } = await buildQuery(from, to);
    if (error) throw error;
    const batch = data || [];
    all.push(...batch);
    if (batch.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
    if (from > 30000) break;
  }
  return all;
}

function normalizeHandleSimple(raw?: string | null): string {
  let clean = String(raw || '').trim().toLowerCase();
  if (!clean) return '';
  if (clean.includes('@')) clean = clean.split('@')[0].trim();
  clean = clean.replace(/\s*[:=(]\s*\d+.*$/g, '');
  clean = clean.replace(/\s+-\s+\d+\s*$/g, '');
  clean = clean.replace(/[^a-z0-9._-]/g, '');
  if (!clean || ['-', 'na', 'n/a', 'tba', 'tbd', 'none', 'null'].includes(clean)) return '';
  return clean;
}

export interface LoadCoreTermsOptions {
  onlyWithOfferings?: boolean;
}

/**
 * Loads academic terms from `public.terms`.
 * When `onlyWithOfferings` is true, filters to terms that actually have rows in `core_class_offerings`.
 */
export async function loadCoreTerms(options?: LoadCoreTermsOptions): Promise<{
  terms: CoreTermOption[];
  source: CoreDataSource;
}> {
  if (!isSupabaseConfigured()) {
    throw new Error('Chưa cấu hình kết nối Supabase.');
  }

  const onlyWithOfferings = Boolean(options?.onlyWithOfferings);

  try {
    const [termsRes, offeringTermCodes] = await Promise.all([
      supabase
        .from('terms')
        .select('term_code, semester, year, term_label, sort_order')
        .order('sort_order', { ascending: false }),
      onlyWithOfferings
        ? fetchAllRows<{ term_code: string | null }>((from, to) =>
            supabase
              .from('core_class_offerings')
              .select('term_code')
              .range(from, to)
          )
            .then((rows) => {
              const set = new Set<string>();
              for (const r of rows) {
                const code = String(r.term_code || '').trim();
                if (code) set.add(code);
              }
              return set;
            })
            .catch(() => null)
        : Promise.resolve(null),
    ]);

    const { data, error } = termsRes;
    if (!error && Array.isArray(data) && data.length > 0) {
      const terms: CoreTermOption[] = [];
      for (const row of data) {
        const termCode = String(row.term_code || '').trim();
        const semester = normalizeSeasonName(row.semester);
        const year = Number(row.year);
        if (!termCode || !semester || !Number.isFinite(year) || year <= 0) continue;
        if (onlyWithOfferings && offeringTermCodes && offeringTermCodes.size > 0 && !offeringTermCodes.has(termCode)) {
          continue;
        }
        terms.push({
          key: termCode,
          termCode,
          semester,
          year,
          label: termCode,
          sortOrder: Number(row.sort_order) || getTermSortOrder(semester, year, ''),
        });
      }
      if (terms.length > 0) {
        return {
          terms: terms.sort((a, b) => b.sortOrder - a.sortOrder),
          source: 'core',
        };
      }
    }
  } catch {
    // Return empty when unavailable
  }

  return { terms: [], source: 'core' };
}

/**
 * Loads classes for a term from `core_class_offerings` joined with `core_courses`.
 */
export async function loadCoreClassesByTerm(term: CoreTermOption): Promise<{
  classes: CoreClassOption[];
  source: CoreDataSource;
}> {
  if (!isSupabaseConfigured()) {
    throw new Error('Chưa cấu hình kết nối Supabase.');
  }

  try {
    const rows = await fetchAllRows<{
      class_name: string | null;
      subject_code: string | null;
      number_of_student: number | null;
      core_courses:
        | { subject_name?: string | null; major?: string | null }
        | Array<{ subject_name?: string | null; major?: string | null }>
        | null;
    }>((from, to) =>
      supabase
        .from('core_class_offerings')
        .select('class_name, subject_code, number_of_student, core_courses(subject_name, major)')
        .eq('term_code', term.termCode)
        .order('class_name', { ascending: true })
        .range(from, to)
    );

    const map = new Map<string, CoreClassOption>();
    for (const row of rows) {
      const className = String(row.class_name || '').trim();
      if (!className) continue;
      const key = className.toUpperCase();
      if (map.has(key)) continue;
      const courseRel = Array.isArray(row.core_courses)
        ? row.core_courses[0]
        : row.core_courses;
      const countNum = Number(row.number_of_student ?? 0);
      map.set(key, {
        className,
        subjectCode: String(row.subject_code || '').trim(),
        subjectName: String(courseRel?.subject_name || '').trim(),
        major: String(courseRel?.major || '').trim(),
        expectedCount: Number.isFinite(countNum) && countNum > 0 ? countNum : 0,
      });
    }

    return {
      classes: Array.from(map.values()).sort((a, b) =>
        a.className.localeCompare(b.className)
      ),
      source: 'core',
    };
  } catch {
    return { classes: [], source: 'core' };
  }
}

export interface CoreClassEnrollmentRow {
  id: string;
  offering_id: string | null;
  term_code: string;
  semester: string;
  year: number | null;
  half: string;
  class_name: string;
  student_code: string;
  student_login: string;
  student_code_au: string;
  full_name: string;
  joint_date: string;
  status: string;
  fee: string;
}

export interface LoadCoreEnrollmentsOptions {
  termCode?: string;
  semester?: string;
  year?: number;
  half?: string;
  className?: string;
  signal?: AbortSignal;
}

/**
 * Loads normalized class enrollment rows from `public.core_class_enrollments`.
 */
export async function loadCoreClassEnrollments(
  options?: LoadCoreEnrollmentsOptions
): Promise<CoreClassEnrollmentRow[]> {
  if (!isSupabaseConfigured()) {
    throw new Error('Chưa cấu hình kết nối Supabase.');
  }

  const termCode =
    options?.termCode?.trim() ||
    (options?.semester && options?.year
      ? formatSemesterYearToMmmYy(normalizeSeasonName(options.semester), options.year)
      : '');
  const half = options?.half?.trim() || '';
  const className = options?.className?.trim() || '';

  const rows = await fetchAllRows<any>((from, to) => {
    let q = supabase
      .from('core_class_enrollments')
      .select(
        'id, offering_id, term_code, semester, year, half, class_name, student_code, student_login, student_code_au, full_name, joint_date, status, fee'
      )
      .order('id', { ascending: true })
      .range(from, to);

    if (termCode) {
      q = q.eq('term_code', termCode);
    } else if (options?.semester && options?.year) {
      q = q.ilike('semester', normalizeSeasonName(options.semester)).eq('year', options.year);
    }
    if (half) {
      q = q.ilike('half', half);
    }
    if (className) {
      q = q.ilike('class_name', className);
    }
    if (options?.signal) {
      q = q.abortSignal(options.signal);
    }
    return q;
  });

  return rows.map((r) => ({
    id: String(r.id),
    offering_id: r.offering_id ? String(r.offering_id) : null,
    term_code: String(r.term_code || termCode || '').trim(),
    semester: String(r.semester || '').trim(),
    year: r.year != null ? Number(r.year) : null,
    half: String(r.half || '').trim(),
    class_name: String(r.class_name || '').trim(),
    student_code: String(r.student_code || '').trim().toUpperCase(),
    student_login: String(r.student_login || '').trim().toLowerCase(),
    student_code_au: String(r.student_code_au || '').trim(),
    full_name: String(r.full_name || '').trim(),
    joint_date: r.joint_date ? String(r.joint_date).trim() : '',
    status: String(r.status || '').trim(),
    fee: String(r.fee || '').trim(),
  }));
}

/**
 * Loads enrolled students for a class from `core_class_enrollments` and enriches names from `core_students`.
 */
export async function loadCoreClassStudents(
  term: CoreTermOption,
  className: string,
  deduplicate: boolean,
  studentLookup?: Map<string, Student>
): Promise<CoreClassStudent[]> {
  if (!isSupabaseConfigured()) {
    throw new Error('Chưa cấu hình kết nối Supabase.');
  }

  const rows = await loadCoreClassEnrollments({
    termCode: term.termCode,
    semester: term.semester,
    year: term.year,
    className,
  });

  rows.sort((a, b) => a.student_code.localeCompare(b.student_code));

  const codesNeedingLookup = Array.from(
    new Set(
      rows
        .map((r) => r.student_code)
        .filter((code) => {
          if (!code) return false;
          const local = studentLookup?.get(code);
          const hasName = Boolean(local?.full_name?.trim());
          const hasStatus = Boolean(local?.status?.trim());
          return !hasName || !hasStatus;
        })
    )
  );

  const coreStudentMeta = new Map<string, { fullName?: string; status?: string }>();
  if (codesNeedingLookup.length > 0) {
    try {
      for (let i = 0; i < codesNeedingLookup.length; i += 200) {
        const chunk = codesNeedingLookup.slice(i, i + 200);
        const { data } = await supabase
          .from('core_students')
          .select('student_code, full_name, status')
          .in('student_code', chunk);
        for (const s of data || []) {
          const code = String(s.student_code || '').trim().toUpperCase();
          if (!code) continue;
          const name = String(s.full_name || '').trim() || undefined;
          const status = String(s.status || '').trim() || undefined;
          coreStudentMeta.set(code, { fullName: name, status });
        }
      }
    } catch {
      // Ignore if lookup unavailable
    }
  }

  const seen = new Set<string>();
  const result: CoreClassStudent[] = [];
  for (const row of rows) {
    const studentId = row.student_code;
    if (!studentId) continue;
    if (deduplicate && seen.has(studentId)) continue;
    seen.add(studentId);
    const localMeta = studentLookup?.get(studentId);
    const remoteMeta = coreStudentMeta.get(studentId);
    const fullName =
      row.full_name ||
      localMeta?.full_name?.trim() ||
      remoteMeta?.fullName ||
      undefined;
    const classStatus = row.status || undefined;
    const studentStatus = localMeta?.status?.trim() || remoteMeta?.status || undefined;
    result.push({
      id: `${studentId}-${row.id}`,
      studentId,
      fullName,
      className: row.class_name || className.trim(),
      status: studentStatus || classStatus,
      studentStatus,
      classStatus,
    });
  }

  return result;
}

/**
 * Loads enrolled class names grouped by uppercase `student_code` for a given term from `core_class_enrollments`.
 */
export async function loadCoreTermEnrollmentsByStudent(
  term: CoreTermOption
): Promise<Map<string, string[]>> {
  if (!isSupabaseConfigured()) {
    throw new Error('Chưa cấu hình kết nối Supabase.');
  }

  const rows = await loadCoreClassEnrollments({
    termCode: term.termCode,
    semester: term.semester,
    year: term.year,
  });

  const map = new Map<string, string[]>();
  const seenPerStudent = new Map<string, Set<string>>();

  for (const row of rows) {
    const studentId = row.student_code;
    const className = row.class_name;
    if (!studentId || !className) continue;
    const classKey = className.toUpperCase();

    let seen = seenPerStudent.get(studentId);
    if (!seen) {
      seen = new Set<string>();
      seenPerStudent.set(studentId, seen);
    }
    if (seen.has(classKey)) continue;
    seen.add(classKey);

    let list = map.get(studentId);
    if (!list) {
      list = [];
      map.set(studentId, list);
    }
    list.push(className);
  }

  for (const list of map.values()) {
    list.sort((a, b) => a.localeCompare(b, 'en'));
  }

  return map;
}

/**
 * Summarizes offerings by (term_code, subject_code) from `core_class_offerings` + `core_courses` + `core_class_lecturers`.
 */
export async function loadCoreOfferingSummaries(): Promise<{
  items: CoreOfferingSummaryItem[];
  source: CoreDataSource;
}> {
  if (!isSupabaseConfigured()) {
    return { items: [], source: 'core' };
  }

  try {
    const [offerings, classLecturers] = await Promise.all([
      fetchAllRows<{
        id: string;
        term_code: string | null;
        class_name: string | null;
        subject_code: string | null;
        number_of_student: number | null;
        core_courses:
          | { subject_name?: string | null; major?: string | null }
          | Array<{ subject_name?: string | null; major?: string | null }>
          | null;
      }>((from, to) =>
        supabase
          .from('core_class_offerings')
          .select('id, term_code, class_name, subject_code, number_of_student, core_courses(subject_name, major)')
          .order('term_code', { ascending: false })
          .range(from, to)
      ),
      fetchAllRows<{
        offering_id: string;
        lecturer_handle: string | null;
      }>((from, to) =>
        supabase
          .from('core_class_lecturers')
          .select('offering_id, lecturer_handle')
          .range(from, to)
      ),
    ]);

    const lecByOffering = new Map<string, string[]>();
    for (const cl of classLecturers) {
      const handle = normalizeHandleSimple(cl.lecturer_handle);
      if (!handle || !cl.offering_id) continue;
      let list = lecByOffering.get(cl.offering_id);
      if (!list) {
        list = [];
        lecByOffering.set(cl.offering_id, list);
      }
      if (!list.includes(handle)) list.push(handle);
    }

    const summaryMap = new Map<string, CoreOfferingSummaryItem>();
    for (const row of offerings) {
      const semester = String(row.term_code || '').trim();
      const subjCode = String(row.subject_code || '').trim().toUpperCase();
      if (!semester || !subjCode) continue;
      const key = `${semester}::${subjCode}`;
      const courseRel = Array.isArray(row.core_courses)
        ? row.core_courses[0]
        : row.core_courses;

      let existing = summaryMap.get(key);
      if (!existing) {
        existing = {
          semester,
          subj_code: subjCode,
          subj_name: String(courseRel?.subject_name || '').trim(),
          major: String(courseRel?.major || '').trim() || undefined,
          class_names: [],
          lecturer_handles: [],
          total_students: 0,
        };
        summaryMap.set(key, existing);
      }

      const cls = String(row.class_name || '').trim();
      if (cls && !existing.class_names.includes(cls)) existing.class_names.push(cls);
      if (!existing.subj_name && courseRel?.subject_name) {
        existing.subj_name = String(courseRel.subject_name).trim();
      }
      if (!existing.major && courseRel?.major) {
        existing.major = String(courseRel.major).trim();
      }
      for (const h of lecByOffering.get(row.id) || []) {
        if (!existing.lecturer_handles.includes(h)) existing.lecturer_handles.push(h);
      }
      const nStu = Number(row.number_of_student ?? 0);
      if (Number.isFinite(nStu) && nStu > 0) existing.total_students += nStu;
    }

    return { items: Array.from(summaryMap.values()), source: 'core' };
  } catch {
    return { items: [], source: 'core' };
  }
}

/**
 * Loads lecturer/staff suggestions from `core_people`.
 */
export async function loadCoreLecturerSuggestions(): Promise<{
  lecturers: CoreLecturerSuggestion[];
  source: CoreDataSource;
}> {
  if (!isSupabaseConfigured()) {
    return { lecturers: [], source: 'core' };
  }

  try {
    const rows = await fetchAllRows<{
      handle: string | null;
      full_name: string | null;
      email_primary: string | null;
      email_fpt: string | null;
      email_swin: string | null;
      is_active: boolean | null;
    }>((from, to) =>
      supabase
        .from('core_people')
        .select('handle, full_name, email_primary, email_fpt, email_swin, is_active')
        .order('handle', { ascending: true })
        .range(from, to)
    );

    const seen = new Set<string>();
    const list: CoreLecturerSuggestion[] = [];
    for (const p of rows) {
      if (p.is_active === false) continue;
      const handle = normalizeHandleSimple(p.handle);
      if (!handle || seen.has(handle)) continue;
      seen.add(handle);
      list.push({
        handle,
        fullName: String(p.full_name || handle).trim(),
        emailFe: String(p.email_fpt || p.email_primary || `${handle}@fe.edu.vn`).trim(),
        emailSwin: String(p.email_swin || '').trim(),
      });
    }

    return {
      lecturers: list.sort((a, b) => a.handle.localeCompare(b.handle)),
      source: 'core',
    };
  } catch {
    return { lecturers: [], source: 'core' };
  }
}

/**
 * Loads normalized student profiles from `core_students`.
 * SECURITY: Never selects `cccd`, `phone_parent`, or `parent_email`.
 */
export async function loadCoreStudents(): Promise<{
  students: Student[];
  source: CoreDataSource;
}> {
  if (!isSupabaseConfigured()) {
    return { students: [], source: 'core' };
  }

  try {
    const rows = await fetchAllRows<any>((from, to) =>
      supabase
        .from('core_students')
        .select(
          'student_code, student_login, student_code_au, full_name, dob, gender, email_fpt, personal_email, phone_student, address, curriculum, course_intake, major_intake, intake, intake_course, intake_gc, scholarship, status, total_credit, total_credit_complete, description'
        )
        .order('student_code', { ascending: true })
        .range(from, to)
    );

    const students: Student[] = rows
      .filter((r) => r.student_code && String(r.student_code).trim() !== '')
      .map((r, idx) => ({
        stt: String(idx + 1),
        student_login: String(r.student_login || '').trim(),
        full_name: String(r.full_name || '').trim(),
        student_code: String(r.student_code || '').trim().toUpperCase(),
        student_code_au: r.student_code_au ? String(r.student_code_au).trim() : '',
        gender: r.gender ? String(r.gender).trim() : '',
        dob: r.dob ? String(r.dob).trim() : '',
        personal_email: r.personal_email ? String(r.personal_email).trim() : '',
        email: r.email_fpt ? String(r.email_fpt).trim() : '',
        course_intake: String(r.course_intake || '').trim(),
        major_intake: String(r.major_intake || '').trim(),
        intake_gc: r.intake_gc ? String(r.intake_gc).trim() : '',
        intake: r.intake ? String(r.intake).trim() : '',
        intake_course: String(r.intake_course || '').trim(),
        status: String(r.status || 'Unknown').trim(),
        total_credit:
          r.total_credit !== null && r.total_credit !== undefined ? String(r.total_credit) : '',
        total_credit_complete:
          r.total_credit_complete !== null && r.total_credit_complete !== undefined
            ? String(r.total_credit_complete)
            : '',
        scholarship: r.scholarship ? String(r.scholarship) : '',
        description: r.description ? String(r.description) : '',
        curriculum: r.curriculum ? String(r.curriculum).trim() : undefined,
        address: r.address ? String(r.address).trim() : undefined,
        phone_student: r.phone_student ? String(r.phone_student).trim() : undefined,
      }));

    return { students, source: 'core' };
  } catch {
    return { students: [], source: 'core' };
  }
}

export interface CoreStudentDecisionRow {
  student_code: string;
  student_login: string;
  student_code_au: string;
  full_name: string;
  major_intake: string;
  intake: string;
  intake_course: string;
  status: string;
  decision_ne: string;
  decision_major: string;
  decision_do: string;
  decision_reback: string;
  decision_graduated: string;
  decisions_updated_at: string;
}

/**
 * Loads students along with decision numbers (NE / MAJOR / DO / REBACK / GRAD) from `core_students`.
 * Gracefully detects whether decision columns (including MAJOR / REBACK) have been migrated yet.
 */
export async function loadCoreStudentDecisions(): Promise<{
  rows: CoreStudentDecisionRow[];
  hasDecisionColumns: boolean;
  hasRebackColumn: boolean;
  hasMajorColumn: boolean;
}> {
  if (!isSupabaseConfigured()) {
    return { rows: [], hasDecisionColumns: true, hasRebackColumn: true, hasMajorColumn: true };
  }

  const baseCols =
    'student_code, student_login, student_code_au, full_name, major_intake, intake, intake_course, status';
  const full5DecisionCols =
    'decision_ne, decision_major, decision_do, decision_reback, decision_graduated, decisions_updated_at';
  const noMajor4DecisionCols =
    'decision_ne, decision_do, decision_reback, decision_graduated, decisions_updated_at';
  const legacy3DecisionCols =
    'decision_ne, decision_do, decision_graduated, decisions_synced_at';

  const mapRow = (
    r: any,
    includeDecisions: boolean,
    includeReback: boolean,
    includeMajor: boolean
  ): CoreStudentDecisionRow => ({
    student_code: String(r.student_code || '').trim().toUpperCase(),
    student_login: String(r.student_login || '').trim().toLowerCase(),
    student_code_au: r.student_code_au ? String(r.student_code_au).trim() : '',
    full_name: String(r.full_name || '').trim(),
    major_intake: String(r.major_intake || '').trim(),
    intake: String(r.intake || '').trim(),
    intake_course: String(r.intake_course || '').trim(),
    status: String(r.status || '').trim(),
    decision_ne: includeDecisions && r.decision_ne ? String(r.decision_ne).trim() : '',
    decision_major:
      includeDecisions && includeMajor && r.decision_major
        ? String(r.decision_major).trim()
        : '',
    decision_do: includeDecisions && r.decision_do ? String(r.decision_do).trim() : '',
    decision_reback:
      includeDecisions && includeReback && r.decision_reback
        ? String(r.decision_reback).trim()
        : '',
    decision_graduated:
      includeDecisions && r.decision_graduated ? String(r.decision_graduated).trim() : '',
    decisions_updated_at: includeDecisions
      ? String(r.decisions_updated_at || r.decisions_synced_at || '').trim()
      : '',
  });

  const isMissingColError = (err: any) => {
    const msg = String(err?.message || err?.details || '').toLowerCase();
    return (
      err?.code === '42703' ||
      msg.includes('decision_ne') ||
      msg.includes('decision_major') ||
      msg.includes('decision_do') ||
      msg.includes('decision_reback') ||
      msg.includes('decision_graduated') ||
      msg.includes('decisions_updated_at') ||
      msg.includes('decisions_synced_at') ||
      msg.includes('does not exist')
    );
  };

  // Tier 1: All 5 decision columns (NE, MAJOR, DO, REBACK, GRAD)
  try {
    const data = await fetchAllRows<any>((from, to) =>
      supabase
        .from('core_students')
        .select(`${baseCols}, ${full5DecisionCols}`)
        .order('student_code', { ascending: true })
        .range(from, to)
    );
    return {
      rows: data
        .filter((r) => r.student_code && String(r.student_code).trim() !== '')
        .map((r) => mapRow(r, true, true, true)),
      hasDecisionColumns: true,
      hasRebackColumn: true,
      hasMajorColumn: true,
    };
  } catch (err: any) {
    if (!isMissingColError(err)) throw err;

    // Tier 2: 4 decision columns (without decision_major)
    try {
      const data4 = await fetchAllRows<any>((from, to) =>
        supabase
          .from('core_students')
          .select(`${baseCols}, ${noMajor4DecisionCols}`)
          .order('student_code', { ascending: true })
          .range(from, to)
      );
      return {
        rows: data4
          .filter((r) => r.student_code && String(r.student_code).trim() !== '')
          .map((r) => mapRow(r, true, true, false)),
        hasDecisionColumns: true,
        hasRebackColumn: true,
        hasMajorColumn: false,
      };
    } catch (err4: any) {
      if (!isMissingColError(err4)) throw err4;

      // Tier 3: Legacy 3-column migration (without decision_major / decision_reback / decisions_updated_at)
      try {
        const legacyData = await fetchAllRows<any>((from, to) =>
          supabase
            .from('core_students')
            .select(`${baseCols}, ${legacy3DecisionCols}`)
            .order('student_code', { ascending: true })
            .range(from, to)
        );
        return {
          rows: legacyData
            .filter((r) => r.student_code && String(r.student_code).trim() !== '')
            .map((r) => mapRow(r, true, false, false)),
          hasDecisionColumns: true,
          hasRebackColumn: false,
          hasMajorColumn: false,
        };
      } catch (legacyErr: any) {
        if (!isMissingColError(legacyErr)) throw legacyErr;

        // Tier 4: Base columns only
        const fallbackData = await fetchAllRows<any>((from, to) =>
          supabase
            .from('core_students')
            .select(baseCols)
            .order('student_code', { ascending: true })
            .range(from, to)
        );
        return {
          rows: fallbackData
            .filter((r) => r.student_code && String(r.student_code).trim() !== '')
            .map((r) => mapRow(r, false, false, false)),
          hasDecisionColumns: false,
          hasRebackColumn: false,
          hasMajorColumn: false,
        };
      }
    }
  }
}

/**
 * Loads distinct uppercase subject codes currently present in `core_class_offerings`.
 */
export async function loadCoreOpenCourseCodes(): Promise<{
  codes: string[];
  source: CoreDataSource;
}> {
  if (!isSupabaseConfigured()) {
    return { codes: [], source: 'core' };
  }

  try {
    const rows = await fetchAllRows<{ subject_code: string | null }>((from, to) =>
      supabase
        .from('core_class_offerings')
        .select('subject_code')
        .range(from, to)
    );

    const set = new Set<string>();
    for (const r of rows) {
      const code = String(r.subject_code || '').trim().toUpperCase();
      if (code && code !== 'SUBJECT_CODE') set.add(code);
    }

    return { codes: Array.from(set), source: 'core' };
  } catch {
    return { codes: [], source: 'core' };
  }
}

export interface CoreLecturerLookupRow {
  id?: string | number;
  full_name?: string | null;
  local_user?: string | null;
  email?: string | null;
  email_fpt?: string | null;
  email_au?: string | null;
  major?: string | null;
  title?: string | null;
}

/**
 * Loads `core_people` mapped for lecturer lookup helpers across modules.
 */
export async function loadCorePeopleAsLecturerRows(): Promise<{
  rows: CoreLecturerLookupRow[];
  source: CoreDataSource;
}> {
  if (!isSupabaseConfigured()) {
    return { rows: [], source: 'core' };
  }

  try {
    const data = await fetchAllRows<{
      handle: string | null;
      full_name: string | null;
      email_primary: string | null;
      email_fpt: string | null;
      email_swin: string | null;
      major: string | null;
      title: string | null;
      is_active: boolean | null;
    }>((from, to) =>
      supabase
        .from('core_people')
        .select('handle, full_name, email_primary, email_fpt, email_swin, major, title, is_active')
        .order('handle', { ascending: true })
        .range(from, to)
    );

    const rows: CoreLecturerLookupRow[] = data
      .filter((p) => p.is_active !== false && Boolean(normalizeHandleSimple(p.handle)))
      .map((p) => ({
        id: String(p.handle || '').trim(),
        local_user: normalizeHandleSimple(p.handle),
        full_name: String(p.full_name || p.handle || '').trim(),
        email: p.email_primary || p.email_fpt || null,
        email_fpt: p.email_fpt || p.email_primary || null,
        email_au: p.email_swin || null,
        major: p.major || null,
        title: p.title || null,
      }));

    return { rows, source: 'core' };
  } catch {
    return { rows: [], source: 'core' };
  }
}

export interface CoreTermOfferingItem {
  id: string;
  termCode: string;
  className: string;
  subjectCode: string;
  subjectName: string;
  half: string;
  blended?: string;
  slot?: string;
  lecturerHandles: string[];
  numberOfStudent?: number;
  failCount?: number;
  startDay?: string;
  endDay?: string;
}

/**
 * Loads normalized class offerings for a term from `core_class_offerings` joined with
 * `core_courses` and `core_class_lecturers`.
 */
export async function loadCoreOfferingsForTerm(term: {
  semester: string;
  year: number;
  termCode?: string;
}): Promise<{
  offerings: CoreTermOfferingItem[];
  source: CoreDataSource;
}> {
  if (!isSupabaseConfigured()) {
    return { offerings: [], source: 'core' };
  }

  const normSem = normalizeSeasonName(term.semester);
  const termCode = term.termCode?.trim() || formatSemesterYearToMmmYy(normSem, term.year);
  if (!termCode) {
    return { offerings: [], source: 'core' };
  }

  try {
    const rawOfferings = await fetchAllRows<{
      id: string;
      term_code: string | null;
      class_name: string | null;
      subject_code: string | null;
      block: string | null;
      blended: string | null;
      slot: string | null;
      number_of_student: number | null;
      fail_count: number | null;
      start_day: string | null;
      end_day: string | null;
      core_courses:
        | { subject_name?: string | null; major?: string | null }
        | Array<{ subject_name?: string | null; major?: string | null }>
        | null;
    }>((from, to) =>
      supabase
        .from('core_class_offerings')
        .select(
          'id, term_code, class_name, subject_code, block, blended, slot, number_of_student, fail_count, start_day, end_day, core_courses(subject_name, major)'
        )
        .eq('term_code', termCode)
        .order('class_name', { ascending: true })
        .range(from, to)
    );

    if (rawOfferings.length === 0) {
      return { offerings: [], source: 'core' };
    }

    const offeringIds = rawOfferings.map((o) => o.id).filter(Boolean);
    const lecByOffering = new Map<string, string[]>();

    const CHUNK = 150;
    for (let i = 0; i < offeringIds.length; i += CHUNK) {
      const slice = offeringIds.slice(i, i + CHUNK);
      const { data: lecRows, error: lecErr } = await supabase
        .from('core_class_lecturers')
        .select('offering_id, lecturer_handle')
        .in('offering_id', slice);

      if (lecErr) continue;
      for (const cl of lecRows || []) {
        const handle = normalizeHandleSimple(cl.lecturer_handle);
        if (!handle || !cl.offering_id) continue;
        let list = lecByOffering.get(cl.offering_id);
        if (!list) {
          list = [];
          lecByOffering.set(cl.offering_id, list);
        }
        if (!list.includes(handle)) list.push(handle);
      }
    }

    const offerings: CoreTermOfferingItem[] = rawOfferings
      .filter((r) => Boolean(String(r.class_name || '').trim()))
      .map((r) => {
        const courseRel = Array.isArray(r.core_courses) ? r.core_courses[0] : r.core_courses;
        const countNum = Number(r.number_of_student ?? 0);
        const failNum = Number(r.fail_count ?? 0);
        return {
          id: String(r.id),
          termCode: String(r.term_code || termCode),
          className: String(r.class_name || '').trim(),
          subjectCode: String(r.subject_code || '').trim().toUpperCase(),
          subjectName: String(courseRel?.subject_name || '').trim(),
          half: String(r.block || '').trim(),
          blended: r.blended ? String(r.blended).trim() : undefined,
          slot: r.slot ? String(r.slot).trim() : undefined,
          lecturerHandles: lecByOffering.get(r.id) || [],
          numberOfStudent: Number.isFinite(countNum) && countNum > 0 ? countNum : undefined,
          failCount: Number.isFinite(failNum) ? failNum : undefined,
          startDay: r.start_day ? String(r.start_day).trim() : undefined,
          endDay: r.end_day ? String(r.end_day).trim() : undefined,
        };
      });

    return { offerings, source: 'core' };
  } catch {
    return { offerings: [], source: 'core' };
  }
}

export interface CoreTranscriptRow {
  id?: string | number;
  student_login: string;
  student_code: string;
  full_name: string;
  category: string;
  subject_code: string;
  subject_name: string;
  credit_points: number | null;
  mark_numeric: number | null;
  mark_raw: string;
  status: string;
  term_code?: string;
  subject_semester: string;
  enrollment_attempt: number | null;
}

/**
 * Loads normalized academic transcripts from `public.core_transcripts`.
 */
export async function loadCoreTranscripts(): Promise<{
  rows: CoreTranscriptRow[];
  source: CoreDataSource;
}> {
  if (!isSupabaseConfigured()) {
    return { rows: [], source: 'core' };
  }

  try {
    const raw = await fetchAllRows<any>((from, to) =>
      supabase
        .from('core_transcripts')
        .select(
          'id, student_login, student_code, full_name, term_code, category, subject_code, subject_name, credit_points, mark_numeric, mark_raw, status, subject_semester, enrollment_attempt'
        )
        .order('id', { ascending: true })
        .range(from, to)
    );

    const rows: CoreTranscriptRow[] = raw.map((r) => ({
      id: r.id,
      student_login: String(r.student_login || '').trim().toLowerCase(),
      student_code: String(r.student_code || '').trim().toUpperCase(),
      full_name: String(r.full_name || '').trim(),
      category: String(r.category || 'CORE').trim().toUpperCase(),
      subject_code: String(r.subject_code || '').trim().toUpperCase(),
      subject_name: String(r.subject_name || '').trim(),
      credit_points:
        typeof r.credit_points === 'number'
          ? r.credit_points
          : r.credit_points !== null && r.credit_points !== undefined && String(r.credit_points).trim() !== ''
          ? Number(r.credit_points)
          : null,
      mark_numeric:
        typeof r.mark_numeric === 'number'
          ? r.mark_numeric
          : r.mark_numeric !== null && r.mark_numeric !== undefined && String(r.mark_numeric).trim() !== ''
          ? Number(r.mark_numeric)
          : null,
      mark_raw: r.mark_raw !== null && r.mark_raw !== undefined ? String(r.mark_raw).trim() : '',
      status: String(r.status || '--').trim(),
      term_code: String(r.term_code || '').trim(),
      subject_semester: String(r.subject_semester || r.term_code || '').trim(),
      enrollment_attempt:
        typeof r.enrollment_attempt === 'number'
          ? r.enrollment_attempt
          : r.enrollment_attempt !== null && r.enrollment_attempt !== undefined
          ? Number(r.enrollment_attempt)
          : null,
    }));

    return { rows, source: 'core' };
  } catch {
    return { rows: [], source: 'core' };
  }
}

export interface CorePersonFullRow {
  id: string;
  stt?: number;
  local_user: string;
  full_name: string;
  email: string | null;
  email_fpt: string | null;
  email_au: string | null;
  major: string | null;
  phone: string | null;
  title: string | null;
  academic_rank: string | null;
  rate: string | null;
  fulltime_parttime: string | null;
  is_lecturer: boolean;
  is_staff: boolean;
}

/**
 * Loads full normalized people/lecturer records from `core_people`.
 */
export async function loadCorePeopleFull(): Promise<{
  rows: CorePersonFullRow[];
  source: CoreDataSource;
}> {
  if (!isSupabaseConfigured()) {
    return { rows: [], source: 'core' };
  }

  try {
    const data = await fetchAllRows<{
      handle: string | null;
      full_name: string | null;
      email_primary: string | null;
      email_fpt: string | null;
      email_swin: string | null;
      major: string | null;
      phone: string | null;
      title: string | null;
      academic_rank: string | null;
      rate: string | null;
      employment_type: string | null;
      is_lecturer: boolean | null;
      is_staff: boolean | null;
      is_active: boolean | null;
    }>((from, to) =>
      supabase
        .from('core_people')
        .select(
          'handle, full_name, email_primary, email_fpt, email_swin, major, phone, title, academic_rank, rate, employment_type, is_lecturer, is_staff, is_active'
        )
        .order('handle', { ascending: true })
        .range(from, to)
    );

    const rows: CorePersonFullRow[] = [];
    let idx = 1;
    for (const p of data) {
      if (p.is_active === false) continue;
      const handle = normalizeHandleSimple(p.handle);
      if (!handle) continue;
      rows.push({
        id: handle,
        stt: idx++,
        local_user: handle,
        full_name: String(p.full_name || handle).trim(),
        email: p.email_primary ? String(p.email_primary).trim() : null,
        email_fpt: p.email_fpt ? String(p.email_fpt).trim() : null,
        email_au: p.email_swin ? String(p.email_swin).trim() : null,
        major: p.major || null,
        phone: p.phone || null,
        title: p.title || null,
        academic_rank: p.academic_rank || null,
        rate: p.rate || null,
        fulltime_parttime: p.employment_type || null,
        is_lecturer: Boolean(p.is_lecturer),
        is_staff: Boolean(p.is_staff),
      });
    }

    return { rows, source: 'core' };
  } catch {
    return { rows: [], source: 'core' };
  }
}

export interface CoreSimpleOfferingRow {
  id: string;
  term_code: string;
  semester: string;
  year: number;
  half: string;
  class_name: string;
  subject_code: string;
  subject_name: string;
}

/**
 * Loads all offerings across terms from `core_class_offerings` joined with `terms` and `core_courses`.
 */
export async function loadCoreAllOfferings(): Promise<{
  rows: CoreSimpleOfferingRow[];
  source: CoreDataSource;
}> {
  if (!isSupabaseConfigured()) {
    return { rows: [], source: 'core' };
  }

  try {
    const [termRows, offerings] = await Promise.all([
      fetchAllRows<{ term_code: string | null; semester: string | null; year: number | null }>(
        (from, to) =>
          supabase.from('terms').select('term_code, semester, year').range(from, to)
      ),
      fetchAllRows<{
        id: string;
        term_code: string | null;
        class_name: string | null;
        subject_code: string | null;
        block: string | null;
        core_courses:
          | { subject_name?: string | null }
          | Array<{ subject_name?: string | null }>
          | null;
      }>((from, to) =>
        supabase
          .from('core_class_offerings')
          .select('id, term_code, class_name, subject_code, block, core_courses(subject_name)')
          .order('term_code', { ascending: false })
          .range(from, to)
      ),
    ]);

    const termLookup = new Map<string, { semester: string; year: number }>();
    for (const t of termRows) {
      const code = String(t.term_code || '').trim();
      const sem = normalizeSeasonName(t.semester);
      const yr = Number(t.year);
      if (code && sem && Number.isFinite(yr) && yr > 0) {
        termLookup.set(code, { semester: sem, year: yr });
      }
    }

    const rows: CoreSimpleOfferingRow[] = [];
    for (const o of offerings) {
      const termCode = String(o.term_code || '').trim();
      const meta = termLookup.get(termCode);
      if (!termCode || !meta) continue;
      const courseRel = Array.isArray(o.core_courses) ? o.core_courses[0] : o.core_courses;
      rows.push({
        id: String(o.id),
        term_code: termCode,
        semester: meta.semester,
        year: meta.year,
        half: String(o.block || '').trim(),
        class_name: String(o.class_name || '').trim(),
        subject_code: String(o.subject_code || '').trim().toUpperCase(),
        subject_name: String(courseRel?.subject_name || '').trim(),
      });
    }

    return { rows, source: 'core' };
  } catch {
    return { rows: [], source: 'core' };
  }
}
