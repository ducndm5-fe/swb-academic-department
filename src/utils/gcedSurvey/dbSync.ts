import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import {
  DetectedTermClass,
  ResolvedDbLecturer,
  StudentFeedbackTemplate,
  Survey,
  SurveyLecturer,
  TermDetectionReport,
} from '../../types/gcedSurvey';
import {
  KNOWN_LECTURER_FALLBACKS,
  SPECIAL_LECTURER_MAPPING,
} from '../lecturerReport/constants';
import { fetchAll } from '../supabaseLoader';
import {
  loadCoreOfferingsForTerm,
  loadCorePeopleAsLecturerRows,
  loadCoreTerms,
} from '../../services/coreAcademicService';
import { isLegacyTablesHidden, recordBlockedLegacyRead } from '../../services/legacyHideConfig';
import { AVATAR_COLORS, slugifyId } from './questionTemplates';
import {
  buildTermKey,
  formatSemesterYearToMmmYy,
  getTermSortOrder,
  normalizeSeasonName,
} from './termFormat';

export interface DbLecturerRow {
  id?: string | number;
  full_name?: string | null;
  local_user?: string | null;
  email?: string | null;
  email_fpt?: string | null;
  email_au?: string | null;
  major?: string | null;
  title?: string | null;
}

export interface DbSchedRow {
  id?: string | number;
  semester?: string | null;
  year?: number | null;
  half?: string | null;
  class?: string | null;
  lecturer1?: string | null;
  lecturer2?: string | null;
}

export interface DbCourseListRow {
  id?: string | number;
  semester?: string | null;
  year?: number | null;
  half?: string | null;
  class_name?: string | null;
  subject_code?: string | null;
  subject_name?: string | null;
  lecturers?: string | null;
}

export interface DbTermOption {
  key: string;
  semester: string;
  year: number;
  half: string;
  label: string;
  sortOrder: number;
  source: 'db' | 'survey';
}

export function normalizeLocalUser(raw?: string | null): string {
  if (!raw) return '';
  return raw.toLowerCase().trim().split('@')[0].trim();
}

export function normalizeNameKey(name?: string | null): string {
  if (!name) return '';
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/\b(mr|ms|mrs|dr|prof)\.?\s*/gi, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function isGcMajor(major?: string | null, department?: string | null): boolean {
  const m = (major || '').trim().toUpperCase();
  if (m === 'GC') return true;
  const d = (department || '').trim().toUpperCase();
  return d === 'GC';
}

export function compareSurveyLecturers(a: SurveyLecturer, b: SurveyLecturer): number {
  const aGc = isGcMajor(a.major, a.department) ? 0 : 1;
  const bGc = isGcMajor(b.major, b.department) ? 0 : 1;
  if (aGc !== bGc) return aGc - bGc;
  return a.name.localeCompare(b.name, 'vi');
}

/**
 * Builds a unified lookup map keyed by lowercase local_user (matching Lecturer Report's exact resolution logic).
 */
export function buildDbLecturerLookup(rows: DbLecturerRow[]): Map<
  string,
  {
    localUser: string;
    fullName: string;
    email?: string;
    department: string;
    major?: string;
    matchSource: ResolvedDbLecturer['matchSource'];
  }
> {
  const map = new Map<
    string,
    {
      localUser: string;
      fullName: string;
      email?: string;
      department: string;
      major?: string;
      matchSource: ResolvedDbLecturer['matchSource'];
    }
  >();

  // 1. Special mapping overrides (highest priority, identical to calculator.ts)
  for (const [key, val] of Object.entries(SPECIAL_LECTURER_MAPPING)) {
    const u = normalizeLocalUser(key);
    if (!u) continue;
    map.set(u, {
      localUser: u,
      fullName: val.fullName,
      email: val.emailFpt,
      department: val.title || 'Global Citizenship Education',
      matchSource: 'special_mapping',
    });
  }

  // 2. Database `lecturer` table
  for (const row of rows) {
    const candidates = [
      normalizeLocalUser(row.local_user),
      normalizeLocalUser(row.email_fpt),
      normalizeLocalUser(row.email),
      normalizeLocalUser(row.email_au),
    ].filter(Boolean);

    const primaryUser = candidates[0];
    if (!primaryUser) continue;

    const existingSpecial = map.get(primaryUser);
    const major = (row.major || '').trim() || undefined;
    const email =
      (row.email_fpt || '').trim() ||
      (row.email_au || '').trim() ||
      (row.email || '').trim() ||
      existingSpecial?.email ||
      undefined;
    const department =
      major ||
      (row.title || '').trim() ||
      existingSpecial?.department ||
      'Global Citizenship Education';
    const rawFullName = (row.full_name || '').trim();

    for (const alias of candidates) {
      const special = map.get(alias);
      if (special && special.matchSource === 'special_mapping') {
        map.set(alias, {
          ...special,
          email: special.email || email,
          department: department || special.department,
          major: major || special.major,
        });
        continue;
      }
      const fallbackName = KNOWN_LECTURER_FALLBACKS[alias];
      const fullName =
        rawFullName && rawFullName.toLowerCase() !== alias
          ? rawFullName
          : fallbackName || rawFullName || alias;

      if (!map.has(alias)) {
        map.set(alias, {
          localUser: primaryUser,
          fullName,
          email,
          department,
          major,
          matchSource: rawFullName ? 'lecturer_table' : fallbackName ? 'known_fallback' : 'username_only',
        });
      }
    }
  }

  // 3. Known fallbacks for any handle missing in `lecturer` table
  for (const [key, fullName] of Object.entries(KNOWN_LECTURER_FALLBACKS)) {
    const u = normalizeLocalUser(key);
    if (!u || map.has(u)) continue;
    map.set(u, {
      localUser: u,
      fullName,
      department: 'Global Citizenship Education',
      matchSource: 'known_fallback',
    });
  }

  return map;
}

/**
 * Resolves a raw `sched_list` lecturer handle into a full lecturer record + stable `gced_survey_lecturers` ID.
 */
export function resolveLecturerHandle(
  rawHandle: string,
  lookup: ReturnType<typeof buildDbLecturerLookup>,
  existingSurveyLecturers: SurveyLecturer[] = []
): Omit<ResolvedDbLecturer, 'sessionCount'> {
  const cleanUser = normalizeLocalUser(rawHandle);
  const found = lookup.get(cleanUser);

  const fullName = found?.fullName || cleanUser;
  const email = found?.email;
  const department = found?.department || 'Global Citizenship Education';
  const matchSource: ResolvedDbLecturer['matchSource'] = found
    ? found.matchSource
    : 'username_only';

  // Reuse an existing gced_survey_lecturers ID if email, deterministic ID, or normalized name matches
  const deterministicId = `lec-${slugifyId(cleanUser || fullName)}`;
  const normTargetName = normalizeNameKey(fullName);
  const normEmail = email?.toLowerCase().trim();

  const existingMatch = existingSurveyLecturers.find((lec) => {
    if (lec.id === deterministicId) return true;
    if (normEmail && lec.email && lec.email.toLowerCase().trim() === normEmail) return true;
    if (lec.localUser && normalizeLocalUser(lec.localUser) === cleanUser) return true;
    if (normTargetName && normalizeNameKey(lec.name) === normTargetName) return true;
    return false;
  });

  return {
    localUser: found?.localUser || cleanUser,
    fullName,
    email,
    department,
    major: found?.major,
    matchSource,
    suggestedSurveyLecturerId: existingMatch?.id || deterministicId,
  };
}

export function isSurveyTargetClass(
  className: string,
  includeVov = true
): { matches: boolean; template: StudentFeedbackTemplate } {
  const upper = className.trim().toUpperCase();
  if (/^(EGC|GCS)/.test(upper)) {
    return { matches: true, template: 'gced_standard' };
  }
  if (includeVov && /^VOV/.test(upper)) {
    return { matches: true, template: 'vovinam' };
  }
  return { matches: false, template: 'gced_standard' };
}

function inferDefaultCourseTitle(classId: string, subjectName?: string): string {
  const cleanName = (subjectName || '').trim();
  if (cleanName) return cleanName;
  const upper = classId.trim().toUpperCase();
  if (upper.startsWith('VOV')) return `Vovinam Program (${classId})`;
  if (upper.startsWith('GCS')) return `Global Citizen Success (${classId})`;
  if (upper.startsWith('EGC')) return `Global Citizenship Education (${classId})`;
  return classId;
}

/**
 * Fetches distinct terms present in Supabase (`course_list` and `sched_list`) + existing surveys,
 * grouped strictly by (semester, year) and formatted as `Mmm-YY` (e.g. `Sep-26`).
 * Note: `half` is strictly a display label for student view and never splits DB data.
 */
export async function fetchAvailableSurveyTerms(
  surveys: Survey[] = []
): Promise<DbTermOption[]> {
  const termMap = new Map<string, DbTermOption>();

  const register = (
    semester: string | null | undefined,
    year: number | null | undefined,
    source: 'db' | 'survey'
  ) => {
    const sem = normalizeSeasonName(semester);
    const yr = typeof year === 'number' && !Number.isNaN(year) ? year : NaN;
    if (!sem || Number.isNaN(yr)) return;
    const key = buildTermKey(sem, yr, '');
    if (!termMap.has(key)) {
      termMap.set(key, {
        key,
        semester: sem,
        year: yr,
        half: '',
        label: formatSemesterYearToMmmYy(sem, yr),
        sortOrder: getTermSortOrder(sem, yr, ''),
        source,
      });
    }
  };

  for (const s of surveys) {
    register(s.semester, s.year, 'survey');
  }

  if (isSupabaseConfigured()) {
    try {
      const [coreTermsRes, schedTermsRes] = await Promise.all([
        loadCoreTerms({ onlyWithOfferings: true }).catch(() => ({ terms: [], source: 'legacy' as const })),
        supabase.from('sched_list').select('semester, year').limit(1500),
      ]);

      for (const t of coreTermsRes.terms) {
        register(t.semester, t.year, 'db');
      }
      for (const row of schedTermsRes.data || []) {
        register(row.semester, Number(row.year), 'db');
      }
    } catch (err) {
      console.warn('Could not fetch distinct terms from Supabase:', err);
    }
  }

  return Array.from(termMap.values()).sort((a, b) => b.sortOrder - a.sortOrder);
}

/**
 * Pure detection builder (unit-testable without live Supabase calls).
 * Data selection depends strictly on (semester, year); `half` is never used to filter DB data.
 */
export function buildTermDetectionReport(params: {
  semester: string;
  year: number;
  half?: string;
  schedRows: DbSchedRow[];
  courseRows: DbCourseListRow[];
  lecturerRows: DbLecturerRow[];
  existingSurveyLecturers: SurveyLecturer[];
  existingSurveys: Survey[];
  includeVov?: boolean;
}): TermDetectionReport {
  const {
    semester,
    year,
    schedRows,
    courseRows,
    lecturerRows,
    existingSurveyLecturers,
    existingSurveys,
    includeVov = true,
  } = params;

  const normSemester = normalizeSeasonName(semester);
  const lecturerLookup = buildDbLecturerLookup(lecturerRows);

  // Index course_list by upper-cased class_name (strictly by semester + year, ignoring half)
  const courseByClass = new Map<
    string,
    { className: string; subjectCode: string; subjectName: string; lecturersRaw: string }
  >();
  for (const row of courseRows) {
    const className = String(row.class_name || '').trim();
    if (!className) continue;
    const rowSem = normalizeSeasonName(row.semester);
    if (rowSem && normSemester && rowSem.toLowerCase() !== normSemester.toLowerCase()) continue;
    if (typeof row.year === 'number' && row.year !== year) continue;

    const check = isSurveyTargetClass(className, includeVov);
    if (!check.matches) continue;

    const key = className.toUpperCase();
    if (!courseByClass.has(key)) {
      courseByClass.set(key, {
        className,
        subjectCode: String(row.subject_code || '').trim().toUpperCase(),
        subjectName: String(row.subject_name || '').trim(),
        lecturersRaw: String(row.lecturers || '').trim(),
      });
    }
  }

  // Group sched_list rows by class (strictly by semester + year, ignoring half)
  interface ClassBucket {
    classId: string;
    template: StudentFeedbackTemplate;
    sessionCount: number;
    lecturerCounts: Map<string, number>; // localUser -> sessionCount
  }
  const classBuckets = new Map<string, ClassBucket>();

  for (const row of schedRows) {
    const rawClass = String(row.class || '').trim();
    if (!rawClass) continue;

    const rowSem = normalizeSeasonName(row.semester);
    if (rowSem && normSemester && rowSem.toLowerCase() !== normSemester.toLowerCase()) continue;
    if (typeof row.year === 'number' && row.year !== year) continue;

    const check = isSurveyTargetClass(rawClass, includeVov);
    if (!check.matches) continue;

    const key = rawClass.toUpperCase();
    let bucket = classBuckets.get(key);
    if (!bucket) {
      bucket = {
        classId: rawClass,
        template: check.template,
        sessionCount: 0,
        lecturerCounts: new Map<string, number>(),
      };
      classBuckets.set(key, bucket);
    }

    bucket.sessionCount += 1;

    const handles = new Set<string>();
    const u1 = normalizeLocalUser(row.lecturer1);
    const u2 = normalizeLocalUser(row.lecturer2);
    if (u1) handles.add(u1);
    if (u2) handles.add(u2);

    for (const h of handles) {
      bucket.lecturerCounts.set(h, (bucket.lecturerCounts.get(h) || 0) + 1);
    }
  }

  // Include classes from course_list even if sched_list doesn't have sessions yet
  for (const [key, courseMeta] of courseByClass.entries()) {
    if (!classBuckets.has(key)) {
      const check = isSurveyTargetClass(courseMeta.className, includeVov);
      const bucket: ClassBucket = {
        classId: courseMeta.className,
        template: check.template,
        sessionCount: 0,
        lecturerCounts: new Map<string, number>(),
      };
      if (courseMeta.lecturersRaw) {
        const splitHandles = courseMeta.lecturersRaw
          .split(/[,;/|]+/)
          .map((x) => normalizeLocalUser(x))
          .filter(Boolean);
        for (const h of splitHandles) {
          bucket.lecturerCounts.set(h, 0);
        }
      }
      classBuckets.set(key, bucket);
    }
  }

  const unmatchedSet = new Set<string>();
  const detectedClasses: DetectedTermClass[] = [];

  for (const [key, bucket] of classBuckets.entries()) {
    const courseMeta = courseByClass.get(key);
    const resolvedLecturers: ResolvedDbLecturer[] = [];

    const sortedHandles = Array.from(bucket.lecturerCounts.entries()).sort((a, b) => {
      if (b[1] !== a[1]) return b[1] - a[1];
      return a[0].localeCompare(b[0]);
    });

    for (const [handle, count] of sortedHandles) {
      const resolved = resolveLecturerHandle(handle, lecturerLookup, existingSurveyLecturers);
      if (resolved.matchSource === 'username_only') {
        unmatchedSet.add(handle);
      }
      resolvedLecturers.push({
        ...resolved,
        sessionCount: count,
      });
    }

    // Match existing student_feedback survey strictly by (classId, semester, year), ignoring display half
    const existingSurvey = existingSurveys.find((s) => {
      if ((s.type || 'student_feedback') !== 'student_feedback') return false;
      if (s.classId.trim().toUpperCase() !== key) return false;
      const sSem = normalizeSeasonName(s.semester).toLowerCase();
      const sYr = typeof s.year === 'number' ? s.year : year;
      return sSem === normSemester.toLowerCase() && sYr === year;
    });

    const resolvedIds = resolvedLecturers.map((l) => l.suggestedSurveyLecturerId);
    let syncStatus: DetectedTermClass['syncStatus'] = 'new';
    if (existingSurvey) {
      const currentIds = existingSurvey.lecturers || [];
      const sameSet =
        resolvedIds.length === currentIds.length &&
        resolvedIds.every((id) => currentIds.includes(id));
      syncStatus = sameSet ? 'synced' : 'update';
    }

    detectedClasses.push({
      classId: bucket.classId,
      subjectCode: courseMeta?.subjectCode || bucket.classId,
      subjectName: inferDefaultCourseTitle(bucket.classId, courseMeta?.subjectName),
      template: bucket.template,
      semester: normSemester,
      year,
      half: existingSurvey?.half ?? '',
      sessionCount: bucket.sessionCount,
      lecturers: resolvedLecturers,
      existingSurveyId: existingSurvey?.id,
      existingAssignedCount: existingSurvey?.lecturers.length || 0,
      syncStatus,
      selected: syncStatus !== 'synced' || !existingSurvey,
    });
  }

  detectedClasses.sort((a, b) => a.classId.localeCompare(b.classId));

  return {
    semester: normSemester,
    year,
    half: '',
    formattedTerm: formatSemesterYearToMmmYy(normSemester, year),
    classes: detectedClasses,
    totalSchedRowsScanned: schedRows.length,
    totalCourseRowsScanned: courseRows.length,
    unmatchedUsers: Array.from(unmatchedSet).sort(),
  };
}

/**
 * Queries Supabase (`sched_list`, `course_list`, `lecturer`) for the chosen term (`semester`, `year`)
 * and returns detected `EGC*` / `GCS*` (/ `VOV*`) classes with matched full-name lecturers.
 */
export async function detectTermClassesFromDatabase(params: {
  semester: string;
  year: number;
  half?: string;
  existingSurveyLecturers: SurveyLecturer[];
  existingSurveys: Survey[];
  includeVov?: boolean;
}): Promise<TermDetectionReport> {
  if (!isSupabaseConfigured()) {
    throw new Error('Supabase chưa được cấu hình trong hệ thống.');
  }

  const normSemester = normalizeSeasonName(params.semester);
  const { year } = params;

  const [schedRows, coreOfferingsRes, coreLecturersRes] = await Promise.all([
    fetchAll<DbSchedRow>((from, to) =>
      supabase
        .from('sched_list')
        .select('id, semester, year, class, lecturer1, lecturer2')
        .ilike('semester', normSemester)
        .eq('year', year)
        .order('id', { ascending: true })
        .range(from, to)
    ),
    loadCoreOfferingsForTerm({ semester: normSemester, year }),
    loadCorePeopleAsLecturerRows(),
  ]);

  const legacyHidden = isLegacyTablesHidden();
  if (legacyHidden && coreOfferingsRes.offerings.length === 0) {
    recordBlockedLegacyRead('course_list', 'gcedSurvey/dbSync.detectTermClassesAndLecturers');
  }
  if (legacyHidden && coreLecturersRes.rows.length === 0) {
    recordBlockedLegacyRead('lecturer', 'gcedSurvey/dbSync.detectTermClassesAndLecturers');
  }
  const [legacyCourseRows, legacyLecturerRes] = await Promise.all([
    !legacyHidden && coreOfferingsRes.offerings.length === 0
      ? fetchAll<DbCourseListRow>((from, to) =>
          supabase
            .from('course_list')
            .select('id, semester, year, class_name, subject_code, subject_name, lecturers')
            .ilike('semester', normSemester)
            .eq('year', year)
            .order('id', { ascending: true })
            .range(from, to)
        )
      : Promise.resolve([] as DbCourseListRow[]),
    !legacyHidden && coreLecturersRes.rows.length === 0
      ? supabase.from('lecturer').select('*')
      : Promise.resolve({ data: null as DbLecturerRow[] | null, error: null }),
  ]);

  if (legacyLecturerRes.error) {
    console.warn('Could not read lecturer table:', legacyLecturerRes.error);
  }

  const courseRows: DbCourseListRow[] =
    coreOfferingsRes.offerings.length > 0
      ? coreOfferingsRes.offerings.map((off) => ({
          id: off.id,
          semester: normSemester,
          year,
          class_name: off.className,
          subject_code: off.subjectCode,
          subject_name: off.subjectName,
          lecturers: off.lecturerHandles.join(', '),
        }))
      : legacyCourseRows;

  const lecturerRows = (
    coreLecturersRes.rows.length > 0 ? coreLecturersRes.rows : legacyLecturerRes.data || []
  ) as DbLecturerRow[];

  return buildTermDetectionReport({
    semester: normSemester,
    year,
    schedRows,
    courseRows,
    lecturerRows,
    existingSurveyLecturers: params.existingSurveyLecturers,
    existingSurveys: params.existingSurveys,
    includeVov: params.includeVov ?? true,
  });
}

/**
 * Pure helper: extracts unique lecturers teaching in `sched_list` rows,
 * maps each handle to Full Name / Email / Department (matching Lecturer Report's logic),
 * and returns them sorted alphabetically by full name.
 */
export function extractUniqueSchedLecturers(params: {
  schedRows: DbSchedRow[];
  lecturerRows: DbLecturerRow[];
  existingSurveyLecturers?: SurveyLecturer[];
}): {
  lecturers: SurveyLecturer[];
  sessionCountsById: Record<string, number>;
  classesById: Record<string, string[]>;
} {
  const { schedRows, lecturerRows, existingSurveyLecturers = [] } = params;
  const lookup = buildDbLecturerLookup(lecturerRows);

  const statsByHandle = new Map<
    string,
    { sessionCount: number; classes: Set<string> }
  >();

  const ignoreHandles = new Set(['', '-', 'na', 'n/a', 'tba', 'none', 'null']);

  for (const row of schedRows) {
    const clsName = String(row.class || '').trim();
    const rowHandles = new Set<string>();
    const u1 = normalizeLocalUser(row.lecturer1);
    const u2 = normalizeLocalUser(row.lecturer2);
    if (u1 && !ignoreHandles.has(u1)) rowHandles.add(u1);
    if (u2 && !ignoreHandles.has(u2)) rowHandles.add(u2);

    for (const handle of rowHandles) {
      let entry = statsByHandle.get(handle);
      if (!entry) {
        entry = { sessionCount: 0, classes: new Set<string>() };
        statsByHandle.set(handle, entry);
      }
      entry.sessionCount += 1;
      if (clsName) entry.classes.add(clsName);
    }
  }

  const byId = new Map<string, SurveyLecturer>();
  const sessionCountsById: Record<string, number> = {};
  const classesSetById = new Map<string, Set<string>>();
  let colorIdx = 0;

  for (const [handle, stats] of statsByHandle.entries()) {
    const resolved = resolveLecturerHandle(handle, lookup, existingSurveyLecturers);
    const id = resolved.suggestedSurveyLecturerId;

    if (!byId.has(id)) {
      const existing = existingSurveyLecturers.find((l) => l.id === id);
      byId.set(id, {
        id,
        name: resolved.fullName,
        email: resolved.email || existing?.email,
        department:
          resolved.department || existing?.department || 'Global Citizenship Education',
        major: resolved.major || existing?.major,
        avatarColor: existing?.avatarColor || AVATAR_COLORS[colorIdx % AVATAR_COLORS.length],
        localUser: resolved.localUser,
        source: 'database',
      });
      colorIdx++;
    }

    sessionCountsById[id] = (sessionCountsById[id] || 0) + stats.sessionCount;
    let clsSet = classesSetById.get(id);
    if (!clsSet) {
      clsSet = new Set<string>();
      classesSetById.set(id, clsSet);
    }
    stats.classes.forEach((c) => clsSet!.add(c));
  }

  const classesById: Record<string, string[]> = {};
  for (const [id, set] of classesSetById.entries()) {
    classesById[id] = Array.from(set).sort();
  }

  const lecturers = Array.from(byId.values()).sort(compareSurveyLecturers);

  return { lecturers, sessionCountsById, classesById };
}

/**
 * Queries `sched_list` for the selected term (`semester`, `year`, or `'all'`) and `lecturer`,
 * returning unique lecturers teaching in that term with mapped full names, sorted A→Z.
 */
export async function fetchTermSchedLecturers(params: {
  semester?: string;
  year?: number | string;
  existingSurveyLecturers?: SurveyLecturer[];
}): Promise<{
  lecturers: SurveyLecturer[];
  sessionCountsById: Record<string, number>;
  classesById: Record<string, string[]>;
}> {
  if (!isSupabaseConfigured()) {
    return { lecturers: [], sessionCountsById: {}, classesById: {} };
  }

  const semFilter =
    params.semester && params.semester !== 'all'
      ? normalizeSeasonName(params.semester)
      : '';
  const yrNum =
    params.year !== undefined && params.year !== 'all'
      ? Number(params.year)
      : NaN;

  const [schedRows, coreLecturersRes] = await Promise.all([
    fetchAll<DbSchedRow>((from, to) => {
      let query = supabase
        .from('sched_list')
        .select('id, semester, year, class, lecturer1, lecturer2')
        .order('id', { ascending: true })
        .range(from, to);

      if (semFilter) {
        query = query.ilike('semester', semFilter);
      }
      if (!Number.isNaN(yrNum)) {
        query = query.eq('year', yrNum);
      }
      return query;
    }),
    loadCorePeopleAsLecturerRows(),
  ]);

  const lecturerRows =
    coreLecturersRes.rows.length > 0
      ? (coreLecturersRes.rows as DbLecturerRow[])
      : isLegacyTablesHidden()
      ? (recordBlockedLegacyRead('lecturer', 'gcedSurvey/dbSync.detectSchedLecturersForTerm'), [] as DbLecturerRow[])
      : await supabase
          .from('lecturer')
          .select('*')
          .then(({ data, error }) => {
            if (error) console.warn('Could not read lecturer table:', error);
            return (data || []) as DbLecturerRow[];
          });

  return extractUniqueSchedLecturers({
    schedRows,
    lecturerRows,
    existingSurveyLecturers: params.existingSurveyLecturers,
  });
}

/**
 * Converts `core_people` (falling back to legacy `lecturer`) rows into `SurveyLecturer[]` for ID resolution / fallback lookup.
 */
export async function fetchAllDbLecturersForPool(): Promise<SurveyLecturer[]> {
  if (!isSupabaseConfigured()) return [];

  const coreLecturersRes = await loadCorePeopleAsLecturerRows();
  let rows: DbLecturerRow[] = [];
  if (coreLecturersRes.rows.length > 0) {
    rows = coreLecturersRes.rows as DbLecturerRow[];
  } else if (isLegacyTablesHidden()) {
    recordBlockedLegacyRead('lecturer', 'gcedSurvey/dbSync.fetchAllDbLecturersForPool');
    return [];
  } else {
    const { data, error } = await supabase.from('lecturer').select('*');
    if (error || !data) return [];
    rows = data as DbLecturerRow[];
  }

  const lookup = buildDbLecturerLookup(rows);
  const seenIds = new Set<string>();
  const result: SurveyLecturer[] = [];
  let idx = 0;

  for (const row of rows) {
    const cleanUser =
      normalizeLocalUser(row.local_user) ||
      normalizeLocalUser(row.email_fpt) ||
      normalizeLocalUser(row.email);
    if (!cleanUser) continue;
    const found = lookup.get(cleanUser);
    const fullName = found?.fullName || row.full_name || cleanUser;
    const id = `lec-${slugifyId(cleanUser || fullName)}`;
    if (seenIds.has(id)) continue;
    seenIds.add(id);
    result.push({
      id,
      name: fullName,
      email: found?.email || row.email_fpt || row.email_au || row.email || undefined,
      department: found?.department || row.major || row.title || 'Global Citizenship Education',
      major: found?.major || (row.major || '').trim() || undefined,
      avatarColor: AVATAR_COLORS[idx % AVATAR_COLORS.length],
      localUser: cleanUser,
      source: 'database',
    });
    idx++;
  }

  return result.sort(compareSurveyLecturers);
}
