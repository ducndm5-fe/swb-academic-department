/**
 * Shared read layer preferring the normalized core schema (terms, core_students,
 * core_people, core_courses, core_class_offerings, core_class_lecturers),
 * with transparent fallback to legacy tables if a core table is empty or missing.
 */
import { Student } from '../types';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import {
  formatSemesterYearToMmmYy,
  getTermSortOrder,
  normalizeSeasonName,
} from '../utils/gcedSurvey/termFormat';
import { isLegacyTablesHidden, recordBlockedLegacyRead } from './legacyHideConfig';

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

export type CoreDataSource = 'core' | 'legacy';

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

function parseLegacyLecturerTokens(raw?: string | null): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const part of String(raw || '').split(/[,;/|\n]+/)) {
    const handle = normalizeHandleSimple(part);
    if (handle && !seen.has(handle)) {
      seen.add(handle);
      out.push(handle);
    }
  }
  return out;
}

export interface LoadCoreTermsOptions {
  onlyWithOfferings?: boolean;
}

/**
 * Loads academic terms from `public.terms`, falling back to `course_list` if empty/unavailable.
 * When `onlyWithOfferings` is true, filters `public.terms` down to terms that actually have
 * rows in `core_class_offerings` so empty/future seeded terms do not appear in class dropdowns.
 */
export async function loadCoreTerms(options?: LoadCoreTermsOptions): Promise<{
  terms: CoreTermOption[];
  source: CoreDataSource;
}> {
  if (!isSupabaseConfigured()) {
    throw new Error('Chưa cấu hình kết nối Supabase.');
  }

  const onlyWithOfferings = Boolean(options?.onlyWithOfferings);

  // 1. Prefer normalized `public.terms`
  try {
    const termsQuery = supabase
      .from('terms')
      .select('term_code, semester, year, term_label, sort_order')
      .order('sort_order', { ascending: false });

    const [termsRes, offeringTermCodes] = await Promise.all([
      termsQuery,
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
    // Fall back transparently to legacy `course_list`
  }

  // 2. Fallback: distinct (semester, year) from legacy `course_list`
  if (isLegacyTablesHidden()) {
    recordBlockedLegacyRead('course_list', 'coreAcademicService.loadCoreTerms');
    return { terms: [], source: 'core' };
  }
  const rows = await fetchAllRows<{ semester: string | null; year: number | null }>((from, to) =>
    supabase
      .from('course_list')
      .select('semester, year')
      .order('year', { ascending: false })
      .range(from, to)
  );

  const map = new Map<string, CoreTermOption>();
  for (const row of rows) {
    const sem = normalizeSeasonName(row.semester);
    const yr = Number(row.year);
    if (!sem || !Number.isFinite(yr) || yr <= 0) continue;
    const termCode = formatSemesterYearToMmmYy(sem, yr);
    if (!termCode) continue;
    if (!map.has(termCode)) {
      map.set(termCode, {
        key: termCode,
        termCode,
        semester: sem,
        year: yr,
        label: termCode,
        sortOrder: getTermSortOrder(sem, yr, ''),
      });
    }
  }

  return {
    terms: Array.from(map.values()).sort((a, b) => b.sortOrder - a.sortOrder),
    source: 'legacy',
  };
}

/**
 * Loads classes for a term from `core_class_offerings` joined with `core_courses`,
 * falling back to `course_list` if empty/unavailable.
 */
export async function loadCoreClassesByTerm(term: CoreTermOption): Promise<{
  classes: CoreClassOption[];
  source: CoreDataSource;
}> {
  if (!isSupabaseConfigured()) {
    throw new Error('Chưa cấu hình kết nối Supabase.');
  }

  // 1. Prefer normalized `core_class_offerings` + `core_courses`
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

    if (rows.length > 0) {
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
      if (map.size > 0) {
        return {
          classes: Array.from(map.values()).sort((a, b) =>
            a.className.localeCompare(b.className)
          ),
          source: 'core',
        };
      }
    }
  } catch {
    // Fall back transparently to legacy `course_list`
  }

  // 2. Fallback: legacy `course_list`
  if (isLegacyTablesHidden()) {
    recordBlockedLegacyRead('course_list', 'coreAcademicService.loadCoreClassesByTerm');
    return { classes: [], source: 'core' };
  }
  const rows = await fetchAllRows<{
    class_name: string | null;
    subject_code: string | null;
    subject_name: string | null;
    number_of_student: number | string | null;
  }>((from, to) =>
    supabase
      .from('course_list')
      .select('class_name, subject_code, subject_name, number_of_student')
      .ilike('semester', term.semester)
      .eq('year', term.year)
      .order('class_name', { ascending: true })
      .range(from, to)
  );

  const map = new Map<string, CoreClassOption>();
  for (const row of rows) {
    const className = String(row.class_name || '').trim();
    if (!className) continue;
    const key = className.toUpperCase();
    if (map.has(key)) continue;
    const countNum = Number.parseInt(String(row.number_of_student ?? ''), 10);
    map.set(key, {
      className,
      subjectCode: String(row.subject_code || '').trim(),
      subjectName: String(row.subject_name || '').trim(),
      major: '',
      expectedCount: Number.isFinite(countNum) && countNum > 0 ? countNum : 0,
    });
  }

  return {
    classes: Array.from(map.values()).sort((a, b) => a.className.localeCompare(b.className)),
    source: 'legacy',
  };
}

/**
 * Loads enrolled students for a class from `std_list` and enriches names from `core_students`
 * (falling back to the already-loaded `studentLookup` map).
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

  const rows = await fetchAllRows<{
    id: number | string;
    class: string | null;
    std_id_vn: string | null;
    name: string | null;
    status: string | null;
  }>((from, to) =>
    supabase
      .from('std_list')
      .select('id, class, std_id_vn, name, status')
      .ilike('semester', term.semester)
      .eq('year', term.year)
      .ilike('class', className)
      .order('std_id_vn', { ascending: true })
      .range(from, to)
  );

  const missingNameCodes = Array.from(
    new Set(
      rows
        .filter((r) => !String(r.name || '').trim())
        .map((r) => String(r.std_id_vn || '').trim().toUpperCase())
        .filter(Boolean)
    )
  );

  const coreNameMap = new Map<string, string>();
  if (missingNameCodes.length > 0) {
    try {
      const { data } = await supabase
        .from('core_students')
        .select('student_code, full_name')
        .in('student_code', missingNameCodes);
      for (const s of data || []) {
        const code = String(s.student_code || '').trim().toUpperCase();
        const name = String(s.full_name || '').trim();
        if (code && name) coreNameMap.set(code, name);
      }
    } catch {
      // Ignore if core_students not available yet
    }
  }

  const seen = new Set<string>();
  const result: CoreClassStudent[] = [];
  for (const row of rows) {
    const studentId = String(row.std_id_vn || '').trim().toUpperCase();
    if (!studentId) continue;
    if (deduplicate && seen.has(studentId)) continue;
    seen.add(studentId);
    const fullName =
      String(row.name || '').trim() ||
      coreNameMap.get(studentId) ||
      studentLookup?.get(studentId)?.full_name ||
      undefined;
    result.push({
      id: `${studentId}-${row.id}`,
      studentId,
      fullName,
      className: String(row.class || className).trim(),
      status: String(row.status || '').trim() || undefined,
    });
  }

  return result;
}

/**
 * Summarizes offerings by (term_code, subject_code) for Canvas access reconciliation.
 * Prefers `core_class_offerings` + `core_courses` + `core_class_lecturers` (clean relational joins,
 * no string-parsing `: 36` needed), falling back cleanly to `course_list`.
 */
export async function loadCoreOfferingSummaries(): Promise<{
  items: CoreOfferingSummaryItem[];
  source: CoreDataSource;
}> {
  if (!isSupabaseConfigured()) {
    return { items: [], source: 'legacy' };
  }

  // 1. Prefer normalized core tables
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

    if (offerings.length > 0) {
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

      if (summaryMap.size > 0) {
        return { items: Array.from(summaryMap.values()), source: 'core' };
      }
    }
  } catch {
    // Fall back transparently to legacy `course_list`
  }

  // 2. Fallback: legacy `course_list`
  if (isLegacyTablesHidden()) {
    recordBlockedLegacyRead('course_list', 'coreAcademicService.loadCoreOfferingSummaries');
    return { items: [], source: 'core' };
  }
  const rawCourseList = await fetchAllRows<any>((from, to) =>
    supabase
      .from('course_list')
      .select('id, semester, year, class_name, subject_code, subject_name, lecturers, number_of_student')
      .order('id', { ascending: true })
      .range(from, to)
  ).catch(() => []);

  const summaryMap = new Map<string, CoreOfferingSummaryItem>();
  for (const row of rawCourseList) {
    const semRaw = normalizeSeasonName(row.semester);
    const yr = Number(row.year);
    const subjCode = String(row.subject_code || '').trim().toUpperCase();
    if (!semRaw || !Number.isFinite(yr) || !subjCode) continue;
    const semester = formatSemesterYearToMmmYy(semRaw, yr);
    const key = `${semester}::${subjCode}`;
    let existing = summaryMap.get(key);
    if (!existing) {
      existing = {
        semester,
        subj_code: subjCode,
        subj_name: String(row.subject_name || '').trim(),
        class_names: [],
        lecturer_handles: [],
        total_students: 0,
      };
      summaryMap.set(key, existing);
    }
    const cls = String(row.class_name || '').trim();
    if (cls && !existing.class_names.includes(cls)) existing.class_names.push(cls);
    if (!existing.subj_name && row.subject_name) {
      existing.subj_name = String(row.subject_name).trim();
    }
    for (const h of parseLegacyLecturerTokens(row.lecturers)) {
      if (!existing.lecturer_handles.includes(h)) existing.lecturer_handles.push(h);
    }
    const nStu = Number(row.number_of_student);
    if (Number.isFinite(nStu) && nStu > 0) existing.total_students += nStu;
  }

  return { items: Array.from(summaryMap.values()), source: 'legacy' };
}

/**
 * Loads lecturer/staff suggestions from `core_people`, falling back to `lecturer`.
 */
export async function loadCoreLecturerSuggestions(): Promise<{
  lecturers: CoreLecturerSuggestion[];
  source: CoreDataSource;
}> {
  if (!isSupabaseConfigured()) {
    return { lecturers: [], source: 'legacy' };
  }

  // 1. Prefer normalized `core_people`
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

    if (rows.length > 0) {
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
      if (list.length > 0) {
        return {
          lecturers: list.sort((a, b) => a.handle.localeCompare(b.handle)),
          source: 'core',
        };
      }
    }
  } catch {
    // Fall back transparently to legacy `lecturer`
  }

  // 2. Fallback: legacy `lecturer`
  if (isLegacyTablesHidden()) {
    recordBlockedLegacyRead('lecturer', 'coreAcademicService.loadCoreLecturerSuggestions');
    return { lecturers: [], source: 'core' };
  }
  const rawLecturers = await fetchAllRows<any>((from, to) =>
    supabase
      .from('lecturer')
      .select('id, full_name, local_user, email, email_au, email_fpt')
      .order('id', { ascending: true })
      .range(from, to)
  ).catch(() => []);

  const seenLec = new Set<string>();
  const lecturers: CoreLecturerSuggestion[] = [];
  for (const l of rawLecturers) {
    const handle = normalizeHandleSimple(l.local_user || l.email_fpt || l.email);
    if (!handle || seenLec.has(handle)) continue;
    seenLec.add(handle);
    lecturers.push({
      handle,
      fullName: String(l.full_name || handle).trim(),
      emailFe: String(l.email_fpt || l.email || `${handle}@fe.edu.vn`).trim(),
      emailSwin: String(l.email_au || '').trim(),
    });
  }

  return {
    lecturers: lecturers.sort((a, b) => a.handle.localeCompare(b.handle)),
    source: 'legacy',
  };
}

/**
 * Loads normalized student profiles from `core_students` (merges legacy `std_stt` + `std_inf`).
 * SECURITY: Never selects `cccd`, `phone_parent`, or `parent_email`.
 * Returns `{ students: [], source: 'legacy' }` if empty or unavailable so callers fall back cleanly.
 */
export async function loadCoreStudents(): Promise<{
  students: Student[];
  source: CoreDataSource;
}> {
  if (!isSupabaseConfigured()) {
    return { students: [], source: 'legacy' };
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

    if (students.length > 0) {
      return { students, source: 'core' };
    }
  } catch {
    // Fall back transparently to legacy `std_stt` + `std_inf`
  }

  return { students: [], source: 'legacy' };
}

/**
 * Loads distinct uppercase subject codes currently present in `core_class_offerings`.
 * Returns `{ codes: [], source: 'legacy' }` if empty or unavailable.
 */
export async function loadCoreOpenCourseCodes(): Promise<{
  codes: string[];
  source: CoreDataSource;
}> {
  if (!isSupabaseConfigured()) {
    return { codes: [], source: 'legacy' };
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

    if (set.size > 0) {
      return { codes: Array.from(set), source: 'core' };
    }
  } catch {
    // Fall back transparently to legacy `course_list`
  }

  return { codes: [], source: 'legacy' };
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
 * Loads `core_people` mapped to the legacy `DbLecturerRow` shape for lookup compatibility
 * (used by Exam Schedule and similar modules without creating circular imports).
 */
export async function loadCorePeopleAsLecturerRows(): Promise<{
  rows: CoreLecturerLookupRow[];
  source: CoreDataSource;
}> {
  if (!isSupabaseConfigured()) {
    return { rows: [], source: 'legacy' };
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

    if (rows.length > 0) {
      return { rows, source: 'core' };
    }
  } catch {
    // Fall back transparently to legacy `lecturer`
  }

  return { rows: [], source: 'legacy' };
}

export interface CoreTermOfferingItem {
  id: string;
  termCode: string;
  className: string;
  subjectCode: string;
  subjectName: string;
  half: string;
  lecturerHandles: string[];
  numberOfStudent?: number;
  startDay?: string;
  endDay?: string;
}

/**
 * Loads normalized class offerings for a term from `core_class_offerings` joined with
 * `core_courses` and `core_class_lecturers` (eliminating raw string splitting of `lecturers`).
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
    return { offerings: [], source: 'legacy' };
  }

  const normSem = normalizeSeasonName(term.semester);
  const termCode = term.termCode?.trim() || formatSemesterYearToMmmYy(normSem, term.year);
  if (!termCode) {
    return { offerings: [], source: 'legacy' };
  }

  try {
    const rawOfferings = await fetchAllRows<{
      id: string;
      term_code: string | null;
      class_name: string | null;
      subject_code: string | null;
      block: string | null;
      number_of_student: number | null;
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
          'id, term_code, class_name, subject_code, block, number_of_student, start_day, end_day, core_courses(subject_name, major)'
        )
        .eq('term_code', termCode)
        .order('class_name', { ascending: true })
        .range(from, to)
    );

    if (rawOfferings.length === 0) {
      return { offerings: [], source: 'legacy' };
    }

    const offeringIds = rawOfferings.map((o) => o.id).filter(Boolean);
    const lecByOffering = new Map<string, string[]>();

    // Fetch joined lecturers in safe chunks so PostgREST URL length never overflows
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
        return {
          id: String(r.id),
          termCode: String(r.term_code || termCode),
          className: String(r.class_name || '').trim(),
          subjectCode: String(r.subject_code || '').trim().toUpperCase(),
          subjectName: String(courseRel?.subject_name || '').trim(),
          half: String(r.block || '').trim(),
          lecturerHandles: lecByOffering.get(r.id) || [],
          numberOfStudent: Number.isFinite(countNum) && countNum > 0 ? countNum : undefined,
          startDay: r.start_day ? String(r.start_day).trim() : undefined,
          endDay: r.end_day ? String(r.end_day).trim() : undefined,
        };
      });

    if (offerings.length > 0) {
      return { offerings, source: 'core' };
    }
  } catch {
    // Fall back transparently to legacy `course_list`
  }

  return { offerings: [], source: 'legacy' };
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
  subject_semester: string;
  enrollment_attempt: number | null;
}

/**
 * Loads normalized academic transcripts from `public.v_transcripts`.
 * Returns `{ rows: [], source: 'legacy' }` if the view is missing/empty/errors
 * so callers transparently fall back to legacy `aca_trans`.
 */
export async function loadCoreTranscripts(): Promise<{
  rows: CoreTranscriptRow[];
  source: CoreDataSource;
}> {
  if (!isSupabaseConfigured()) {
    return { rows: [], source: 'legacy' };
  }

  try {
    const raw = await fetchAllRows<any>((from, to) =>
      supabase
        .from('v_transcripts')
        .select(
          'id, student_login, student_code, full_name, category, subject_code, subject_name, credit_points, mark_numeric, mark_raw, status, subject_semester, enrollment_attempt'
        )
        .order('id', { ascending: true })
        .range(from, to)
    );

    if (raw.length > 0) {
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
        subject_semester: String(r.subject_semester || '').trim(),
        enrollment_attempt:
          typeof r.enrollment_attempt === 'number'
            ? r.enrollment_attempt
            : r.enrollment_attempt !== null && r.enrollment_attempt !== undefined
            ? Number(r.enrollment_attempt)
            : null,
      }));
      return { rows, source: 'core' };
    }
  } catch {
    // Fall back transparently to legacy `aca_trans`
  }

  return { rows: [], source: 'legacy' };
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
 * Loads full normalized people/lecturer records from `core_people` mapped cleanly
 * to the field shape expected by Lecturer Report, Class Arrangement, and GCED Admin.
 */
export async function loadCorePeopleFull(): Promise<{
  rows: CorePersonFullRow[];
  source: CoreDataSource;
}> {
  if (!isSupabaseConfigured()) {
    return { rows: [], source: 'legacy' };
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
        email: p.email_primary || p.email_fpt || null,
        email_fpt: p.email_fpt || p.email_primary || null,
        email_au: p.email_swin || null,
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

    if (rows.length > 0) {
      return { rows, source: 'core' };
    }
  } catch {
    // Fall back transparently to legacy `lecturer`
  }

  return { rows: [], source: 'legacy' };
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
 * Used by Class Arrangement mismatch checks and GCED Admin term counts.
 */
export async function loadCoreAllOfferings(): Promise<{
  rows: CoreSimpleOfferingRow[];
  source: CoreDataSource;
}> {
  if (!isSupabaseConfigured()) {
    return { rows: [], source: 'legacy' };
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

    if (offerings.length === 0) {
      return { rows: [], source: 'legacy' };
    }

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

    if (rows.length > 0) {
      return { rows, source: 'core' };
    }
  } catch {
    // Fall back transparently to legacy `course_list`
  }

  return { rows: [], source: 'legacy' };
}
