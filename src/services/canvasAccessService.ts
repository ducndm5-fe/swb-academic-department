import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { formatSemesterYearToMmmYy, normalizeSeasonName } from '../utils/gcedSurvey/termFormat';
import {
  CanvasAccessBundle,
  CanvasAccessEntry,
  CanvasAccessStatus,
  CanvasCourseRow,
  CanvasReconciledRow,
  CanvasStaffMember,
  CanvasTableState,
  CourseListSummaryItem,
  ParsedExcelPasteResult,
  ParsedPasteCourseRow,
  ParsedPasteStaffColumn,
} from '../types/canvasAccess';

const LS_KEY_STAFF = 'swb_canvas_access_staff_v1';
const LS_KEY_COURSES = 'swb_canvas_access_courses_v1';
const LS_KEY_ENTRIES = 'swb_canvas_access_entries_v1';

export const STANDARD_CANVAS_MAJORS = ['BUS', 'CS', 'MCMN', 'DES', 'GCED', 'VOV'] as const;

const MONTH_MAP: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

function genLocalId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function isMissingRelationError(err: any): boolean {
  if (!err) return false;
  const code = String(err.code || '').toUpperCase();
  const msg = String(err.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the table') ||
    msg.includes('schema cache')
  );
}

export function normalizeHandle(raw?: string | null): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/@.*$/, '')
    .replace(/[^a-z0-9._-]/g, '');
}

export function extractCanvasCourseId(url?: string | null): string | null {
  const s = String(url || '').trim();
  if (!s) return null;
  const match = s.match(/\/courses\/(\d+)/i);
  return match ? match[1] : null;
}

export function isValidCanvasUrl(url?: string | null): boolean {
  const s = String(url || '').trim();
  if (!s) return true; // Empty handled separately as missing link
  try {
    const parsed = new URL(s);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function normalizeTermCode(raw?: string | null): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  // Already Mmm-YY
  const mmmYy = s.match(/^([A-Za-z]{3})[-/\s]?(\d{2})$/);
  if (mmmYy) {
    const m = mmmYy[1].charAt(0).toUpperCase() + mmmYy[1].slice(1).toLowerCase();
    return `${m}-${mmmYy[2]}`;
  }
  // Mmm-YYYY
  const mmmYyyy = s.match(/^([A-Za-z]{3})[-/\s]?(\d{4})$/);
  if (mmmYyyy) {
    const m = mmmYyyy[1].charAt(0).toUpperCase() + mmmYyyy[1].slice(1).toLowerCase();
    return `${m}-${mmmYyyy[2].slice(-2)}`;
  }
  // Season YYYY (e.g. Fall 2026 / Spring 2027)
  const seasonMatch = s.match(/^(spring|summer|fall|autumn|jan|may|sep)\s*(\d{2,4})$/i);
  if (seasonMatch) {
    const norm = normalizeSeasonName(seasonMatch[1]);
    const yrRaw = seasonMatch[2];
    const yr = yrRaw.length === 2 ? 2000 + Number(yrRaw) : Number(yrRaw);
    if (norm && Number.isFinite(yr)) {
      return formatSemesterYearToMmmYy(norm, yr);
    }
  }
  return s;
}

export function getTermSortValue(termCode: string): number {
  const match = String(termCode || '').trim().match(/^([A-Za-z]{3})-(\d{2})$/);
  if (!match) return 0;
  const mon = MONTH_MAP[match[1].toLowerCase()] || 0;
  const yr = 2000 + Number(match[2]);
  return yr * 100 + mon;
}

export function inferMajorFromSubjectCode(subjCode: string): string {
  const code = String(subjCode || '').trim().toUpperCase();
  if (/^(COS|SWE|TNE|ICT|MTH|STA|PHY)/.test(code)) return 'CS';
  if (/^(MDA|PUB|ADV|COM|JOU|MCM|FMP)/.test(code)) return 'MCMN';
  if (/^(DCO|DDD|DES|DIA|CDE)/.test(code)) return 'DES';
  if (/^(EGC|GCS|GCED|GEN)/.test(code)) return 'GCED';
  if (/^(VOV|PHE)/.test(code)) return 'VOV';
  if (/^(BUS|MKT|MGT|INB|HRM|INF|ACC|ECO|FIN|LAW|PRM|SCM|ENT)/.test(code)) return 'BUS';
  return '';
}

function readLocalCanvasData(): {
  staff: CanvasStaffMember[];
  courses: CanvasCourseRow[];
  entries: CanvasAccessEntry[];
} {
  try {
    const sRaw = localStorage.getItem(LS_KEY_STAFF);
    const cRaw = localStorage.getItem(LS_KEY_COURSES);
    const eRaw = localStorage.getItem(LS_KEY_ENTRIES);
    return {
      staff: sRaw ? (JSON.parse(sRaw) as CanvasStaffMember[]) : [],
      courses: cRaw ? (JSON.parse(cRaw) as CanvasCourseRow[]) : [],
      entries: eRaw ? (JSON.parse(eRaw) as CanvasAccessEntry[]) : [],
    };
  } catch {
    return { staff: [], courses: [], entries: [] };
  }
}

function writeLocalCanvasData(
  staff: CanvasStaffMember[],
  courses: CanvasCourseRow[],
  entries: CanvasAccessEntry[]
): void {
  try {
    localStorage.setItem(LS_KEY_STAFF, JSON.stringify(staff));
    localStorage.setItem(LS_KEY_COURSES, JSON.stringify(courses));
    localStorage.setItem(LS_KEY_ENTRIES, JSON.stringify(entries));
  } catch {
    // ignore storage errors
  }
}

async function fetchAll<T>(
  queryFactory: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: any }>
): Promise<T[]> {
  const PAGE = 1000;
  const results: T[] = [];
  let from = 0;
  while (true) {
    const { data, error } = await queryFactory(from, from + PAGE - 1);
    if (error) throw error;
    if (!data || data.length === 0) break;
    results.push(...data);
    if (data.length < PAGE) break;
    from += PAGE;
  }
  return results;
}

function parseLecturerTokens(raw?: string | null): string[] {
  const s = String(raw || '').trim();
  if (!s) return [];
  // course_list.lecturers often encodes session/hour counts like "landh4: 36" or "cucttk2:18, landh4:18"
  const cleaned = s
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\s*[:=]\s*\d+(?:\.\d+)?\s*(?:h|hr|hrs|buoi|buổi|sessions?)?/gi, ',');
  const parts = cleaned
    .split(/[,;/|&\n]+/)
    .map((p) => {
      const stripped = p.trim().replace(/\s+\d+(?:\.\d+)?\s*$/, '');
      return normalizeHandle(stripped);
    })
    .filter(
      (p) =>
        p &&
        p.length >= 2 &&
        !/^\d+$/.test(p) &&
        p !== 'tba' &&
        p !== 'tbd' &&
        p !== 'na' &&
        p !== 'none'
    );
  return Array.from(new Set(parts));
}

export async function probeCanvasTables(): Promise<CanvasTableState> {
  if (!isSupabaseConfigured()) {
    return { staffTable: false, coursesTable: false, entriesTable: false };
  }
  const [sRes, cRes, eRes] = await Promise.all([
    supabase.from('canvas_access_staff').select('id').limit(1),
    supabase.from('canvas_access_courses').select('id').limit(1),
    supabase.from('canvas_access_entries').select('course_id').limit(1),
  ]);
  return {
    staffTable: !isMissingRelationError(sRes.error),
    coursesTable: !isMissingRelationError(cRes.error),
    entriesTable: !isMissingRelationError(eRes.error),
  };
}

export async function loadCanvasAccessBundle(): Promise<CanvasAccessBundle> {
  const fallbackLecturers: CanvasAccessBundle['availableLecturers'] = [];

  if (!isSupabaseConfigured()) {
    const local = readLocalCanvasData();
    const terms = Array.from(
      new Set(local.courses.map((c) => c.semester).filter(Boolean))
    ).sort((a, b) => getTermSortValue(b) - getTermSortValue(a));
    return {
      ...local,
      courseListItems: [],
      availableLecturers: fallbackLecturers,
      availableTerms: terms.length > 0 ? terms : ['Jan-27', 'Sep-26'],
      tableState: { staffTable: false, coursesTable: false, entriesTable: false },
      isLocalFallback: true,
    };
  }

  const tableState = await probeCanvasTables();
  const hasAllTables = tableState.staffTable && tableState.coursesTable && tableState.entriesTable;

  // Always load course_list and lecturer from Supabase for live reconciliation
  const [rawCourseList, rawLecturers, staffRes, coursesRes, entriesRes] = await Promise.all([
    fetchAll<any>((from, to) =>
      supabase
        .from('course_list')
        .select('id, semester, year, class_name, subject_code, subject_name, lecturers, number_of_student')
        .order('id', { ascending: true })
        .range(from, to)
    ).catch(() => []),
    fetchAll<any>((from, to) =>
      supabase
        .from('lecturer')
        .select('id, full_name, local_user, email, email_au, email_fpt')
        .order('id', { ascending: true })
        .range(from, to)
    ).catch(() => []),
    hasAllTables
      ? supabase
          .from('canvas_access_staff')
          .select('*')
          .order('display_order', { ascending: true })
          .order('handle', { ascending: true })
      : Promise.resolve({ data: null, error: { code: '42P01' } }),
    hasAllTables
      ? fetchAll<CanvasCourseRow>((from, to) =>
          supabase
            .from('canvas_access_courses')
            .select('*')
            .order('semester', { ascending: false })
            .order('major', { ascending: true })
            .order('subj_code', { ascending: true })
            .range(from, to)
        )
          .then((data) => ({ data, error: null }))
          .catch((error) => ({ data: null, error }))
      : Promise.resolve({ data: null, error: { code: '42P01' } }),
    hasAllTables
      ? fetchAll<CanvasAccessEntry>((from, to) =>
          supabase
            .from('canvas_access_entries')
            .select('course_id, staff_handle, access_status, updated_by_email, updated_at')
            .range(from, to)
        )
          .then((data) => ({ data, error: null }))
          .catch((error) => ({ data: null, error }))
      : Promise.resolve({ data: null, error: { code: '42P01' } }),
  ]);

  // Summarize course_list by (semester Mmm-YY, subj_code)
  const summaryMap = new Map<string, CourseListSummaryItem>();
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
    for (const h of parseLecturerTokens(row.lecturers)) {
      if (!existing.lecturer_handles.includes(h)) existing.lecturer_handles.push(h);
    }
    const nStu = Number(row.number_of_student);
    if (Number.isFinite(nStu) && nStu > 0) existing.total_students += nStu;
  }
  const courseListItems = Array.from(summaryMap.values());

  // Normalize lecturer suggestions
  const seenLec = new Set<string>();
  const availableLecturers: CanvasAccessBundle['availableLecturers'] = [];
  for (const l of rawLecturers) {
    const handle = normalizeHandle(l.local_user || l.email_fpt || l.email);
    if (!handle || seenLec.has(handle)) continue;
    seenLec.add(handle);
    availableLecturers.push({
      handle,
      fullName: String(l.full_name || handle).trim(),
      emailFe: String(l.email_fpt || l.email || `${handle}@fe.edu.vn`).trim(),
      emailSwin: String(l.email_au || '').trim(),
    });
  }
  availableLecturers.sort((a, b) => a.handle.localeCompare(b.handle));

  let staff: CanvasStaffMember[];
  let courses: CanvasCourseRow[];
  let entries: CanvasAccessEntry[];
  let isLocalFallback = false;

  if (hasAllTables && !staffRes.error && !coursesRes.error && !entriesRes.error) {
    staff = ((staffRes.data || []) as CanvasStaffMember[]).sort(
      (a, b) => (a.display_order || 0) - (b.display_order || 0) || a.handle.localeCompare(b.handle)
    );
    courses = (coursesRes.data || []) as CanvasCourseRow[];
    entries = (entriesRes.data || []) as CanvasAccessEntry[];
  } else {
    isLocalFallback = true;
    const local = readLocalCanvasData();
    staff = local.staff;
    courses = local.courses;
    entries = local.entries;
  }

  const termSet = new Set<string>();
  for (const c of courses) {
    if (c.semester) termSet.add(normalizeTermCode(c.semester));
  }
  for (const cl of courseListItems) {
    if (cl.semester) termSet.add(cl.semester);
  }
  const availableTerms = Array.from(termSet).sort(
    (a, b) => getTermSortValue(b) - getTermSortValue(a)
  );

  return {
    staff,
    courses,
    entries,
    courseListItems,
    availableLecturers,
    availableTerms,
    tableState,
    isLocalFallback,
  };
}

export function reconcileCanvasAccessRows(bundle: CanvasAccessBundle): CanvasReconciledRow[] {
  const courseListMap = new Map<string, CourseListSummaryItem>();
  for (const item of bundle.courseListItems) {
    courseListMap.set(`${item.semester}::${item.subj_code.toUpperCase()}`, item);
  }

  const accessByCourseId = new Map<string, Record<string, CanvasAccessStatus>>();
  for (const entry of bundle.entries) {
    let map = accessByCourseId.get(entry.course_id);
    if (!map) {
      map = {};
      accessByCourseId.set(entry.course_id, map);
    }
    map[normalizeHandle(entry.staff_handle)] = entry.access_status;
  }

  // Count Canvas link occurrences per semester to detect duplicate URLs / Canvas IDs
  const linkCountBySem = new Map<string, number>();
  for (const c of bundle.courses) {
    const sem = normalizeTermCode(c.semester);
    const cid = c.canvas_course_id || extractCanvasCourseId(c.link_canvas);
    const normLink = cid ? `id:${cid}` : String(c.link_canvas || '').trim().toLowerCase();
    if (!normLink) continue;
    const dupKey = `${sem}::${normLink}`;
    linkCountBySem.set(dupKey, (linkCountBySem.get(dupKey) || 0) + 1);
  }

  const matchedKeys = new Set<string>();
  const rows: CanvasReconciledRow[] = [];

  // 1. All courses in canvas_access_courses
  for (const course of bundle.courses) {
    const sem = normalizeTermCode(course.semester);
    const code = course.subj_code.trim().toUpperCase();
    const key = `${sem}::${code}`;
    matchedKeys.add(key);

    const cl = courseListMap.get(key) || null;
    const link = String(course.link_canvas || '').trim();
    const cid = course.canvas_course_id || extractCanvasCourseId(link);
    const hasLink = link.length > 0;
    const isInvalidUrl = hasLink && !isValidCanvasUrl(link);
    const dupKey = `${sem}::${cid ? `id:${cid}` : link.toLowerCase()}`;
    const isDuplicateLink = hasLink && (linkCountBySem.get(dupKey) || 0) > 1;

    let reconcileStatus: CanvasReconciledRow['reconcileStatus'];
    if (cl && hasLink) reconcileStatus = 'matched';
    else if (cl && !hasLink) reconcileStatus = 'missing_link';
    else reconcileStatus = 'orphan_link';

    const rawAccess = accessByCourseId.get(course.id) || {};
    const accessByHandle: Record<string, CanvasAccessStatus> = {};
    let convenorCount = 0;
    let taCount = 0;

    for (const st of bundle.staff) {
      const h = normalizeHandle(st.handle);
      const status = rawAccess[h] || 'no_access';
      accessByHandle[h] = status;
      if (status === 'convenor') convenorCount++;
      else if (status === 'ta') taCount++;
    }

    const missingAssignedLecturers: string[] = [];
    if (cl && cl.lecturer_handles.length > 0) {
      for (const lh of cl.lecturer_handles) {
        const st = rawAccess[lh];
        if (st !== 'convenor' && st !== 'ta') {
          missingAssignedLecturers.push(lh);
        }
      }
    }

    rows.push({
      key,
      course,
      courseListItem: cl,
      semester: sem,
      major: course.major || inferMajorFromSubjectCode(code),
      subj_code: code,
      subj_name: course.subj_name || cl?.subj_name || '',
      link_canvas: link,
      canvas_course_id: cid,
      reconcileStatus,
      accessByHandle,
      convenorCount,
      taCount,
      hasNoConvenor: hasLink && convenorCount === 0,
      hasNoAccessAtAll: hasLink && convenorCount === 0 && taCount === 0,
      isDuplicateLink,
      isInvalidUrl,
      missingAssignedLecturers,
    });
  }

  // 2. Units organized in course_list that are NOT yet in canvas_access_courses
  for (const cl of bundle.courseListItems) {
    const key = `${cl.semester}::${cl.subj_code.toUpperCase()}`;
    if (matchedKeys.has(key)) continue;

    const accessByHandle: Record<string, CanvasAccessStatus> = {};
    for (const st of bundle.staff) {
      accessByHandle[normalizeHandle(st.handle)] = 'no_access';
    }

    rows.push({
      key,
      course: null,
      courseListItem: cl,
      semester: cl.semester,
      major: inferMajorFromSubjectCode(cl.subj_code),
      subj_code: cl.subj_code.toUpperCase(),
      subj_name: cl.subj_name,
      link_canvas: '',
      canvas_course_id: null,
      reconcileStatus: 'missing_link',
      accessByHandle,
      convenorCount: 0,
      taCount: 0,
      hasNoConvenor: false,
      hasNoAccessAtAll: false,
      isDuplicateLink: false,
      isInvalidUrl: false,
      missingAssignedLecturers: cl.lecturer_handles.slice(),
    });
  }

  rows.sort((a, b) => {
    const tv = getTermSortValue(b.semester) - getTermSortValue(a.semester);
    if (tv !== 0) return tv;
    const mv = (a.major || 'ZZZ').localeCompare(b.major || 'ZZZ');
    if (mv !== 0) return mv;
    return a.subj_code.localeCompare(b.subj_code);
  });

  return rows;
}

// ----------------------------------------------------------------------------
// Mutations (Supabase + LocalStorage Fallback)
// ----------------------------------------------------------------------------

export async function upsertCanvasStaff(
  input: Omit<CanvasStaffMember, 'id'> & { id?: string },
  isLocalFallback: boolean
): Promise<{ success: boolean; saved?: CanvasStaffMember; error?: string }> {
  const handle = normalizeHandle(input.handle);
  if (!handle) return { success: false, error: 'Handle không hợp lệ.' };

  const record: CanvasStaffMember = {
    id: input.id || genLocalId('staff'),
    handle,
    full_name: (input.full_name || '').trim() || null,
    email_fe: (input.email_fe || '').trim() || `${handle}@fe.edu.vn`,
    email_swin: (input.email_swin || '').trim() || null,
    display_order: Number.isFinite(input.display_order) ? input.display_order : 10,
    is_active: true,
  };

  if (isLocalFallback || !isSupabaseConfigured()) {
    const local = readLocalCanvasData();
    const idx = local.staff.findIndex((s) => s.handle === handle);
    if (idx >= 0) local.staff[idx] = { ...local.staff[idx], ...record, id: local.staff[idx].id };
    else local.staff.push(record);
    local.staff.sort((a, b) => a.display_order - b.display_order || a.handle.localeCompare(b.handle));
    writeLocalCanvasData(local.staff, local.courses, local.entries);
    return { success: true, saved: idx >= 0 ? local.staff[idx] : record };
  }

  const { data, error } = await supabase
    .from('canvas_access_staff')
    .upsert(
      {
        handle: record.handle,
        full_name: record.full_name,
        email_fe: record.email_fe,
        email_swin: record.email_swin,
        display_order: record.display_order,
        is_active: true,
      },
      { onConflict: 'handle' }
    )
    .select('*')
    .single();

  if (error) return { success: false, error: error.message };
  return { success: true, saved: data as CanvasStaffMember };
}

export async function deleteCanvasStaff(
  handle: string,
  isLocalFallback: boolean
): Promise<{ success: boolean; error?: string }> {
  const clean = normalizeHandle(handle);
  if (isLocalFallback || !isSupabaseConfigured()) {
    const local = readLocalCanvasData();
    local.staff = local.staff.filter((s) => s.handle !== clean);
    local.entries = local.entries.filter((e) => e.staff_handle !== clean);
    writeLocalCanvasData(local.staff, local.courses, local.entries);
    return { success: true };
  }
  const { error } = await supabase.from('canvas_access_staff').delete().eq('handle', clean);
  if (error) return { success: false, error: error.message };
  return { success: true };
}

export async function upsertCanvasCourse(
  input: {
    id?: string;
    semester: string;
    major: string;
    subj_code: string;
    subj_name: string;
    link_canvas: string;
    note?: string;
  },
  isLocalFallback: boolean,
  editorEmail?: string
): Promise<{ success: boolean; saved?: CanvasCourseRow; error?: string }> {
  const semester = normalizeTermCode(input.semester);
  const subj_code = input.subj_code.trim().toUpperCase();
  if (!semester || !subj_code) {
    return { success: false, error: 'Vui lòng nhập đầy đủ Học kỳ và Mã môn.' };
  }
  const link_canvas = (input.link_canvas || '').trim();
  const canvas_course_id = extractCanvasCourseId(link_canvas);
  const major = (input.major || '').trim().toUpperCase() || inferMajorFromSubjectCode(subj_code);
  const nowIso = new Date().toISOString();

  if (isLocalFallback || !isSupabaseConfigured()) {
    const local = readLocalCanvasData();
    const existingIdx = input.id
      ? local.courses.findIndex((c) => c.id === input.id)
      : local.courses.findIndex(
          (c) => normalizeTermCode(c.semester) === semester && c.subj_code.toUpperCase() === subj_code
        );
    const saved: CanvasCourseRow = {
      id: existingIdx >= 0 ? local.courses[existingIdx].id : genLocalId('crs'),
      semester,
      major,
      subj_code,
      subj_name: (input.subj_name || '').trim(),
      link_canvas,
      canvas_course_id,
      note: (input.note || '').trim(),
      updated_by_email: editorEmail || null,
      updated_at: nowIso,
    };
    if (existingIdx >= 0) local.courses[existingIdx] = saved;
    else local.courses.push(saved);
    writeLocalCanvasData(local.staff, local.courses, local.entries);
    return { success: true, saved };
  }

  const payload = {
    semester,
    major,
    subj_code,
    subj_name: (input.subj_name || '').trim(),
    link_canvas,
    canvas_course_id,
    note: (input.note || '').trim(),
    updated_by_email: editorEmail || null,
    updated_at: nowIso,
  };

  if (input.id && !input.id.startsWith('seed-') && !input.id.startsWith('crs-')) {
    const { data, error } = await supabase
      .from('canvas_access_courses')
      .update(payload)
      .eq('id', input.id)
      .select('*')
      .single();
    if (error) return { success: false, error: error.message };
    return { success: true, saved: data as CanvasCourseRow };
  }

  const { data, error } = await supabase
    .from('canvas_access_courses')
    .upsert(payload, { onConflict: 'semester,subj_code' })
    .select('*')
    .single();
  if (error) return { success: false, error: error.message };
  return { success: true, saved: data as CanvasCourseRow };
}

export async function deleteCanvasCourse(
  id: string,
  isLocalFallback: boolean
): Promise<{ success: boolean; error?: string }> {
  if (isLocalFallback || !isSupabaseConfigured()) {
    const local = readLocalCanvasData();
    local.courses = local.courses.filter((c) => c.id !== id);
    local.entries = local.entries.filter((e) => e.course_id !== id);
    writeLocalCanvasData(local.staff, local.courses, local.entries);
    return { success: true };
  }
  const { error } = await supabase.from('canvas_access_courses').delete().eq('id', id);
  if (error) return { success: false, error: error.message };
  return { success: true };
}

export async function setCanvasAccessCell(
  courseId: string,
  staffHandle: string,
  status: CanvasAccessStatus,
  isLocalFallback: boolean,
  editorEmail?: string
): Promise<{ success: boolean; error?: string }> {
  const handle = normalizeHandle(staffHandle);
  const nowIso = new Date().toISOString();

  if (isLocalFallback || !isSupabaseConfigured()) {
    const local = readLocalCanvasData();
    const idx = local.entries.findIndex(
      (e) => e.course_id === courseId && normalizeHandle(e.staff_handle) === handle
    );
    if (idx >= 0) {
      local.entries[idx] = {
        ...local.entries[idx],
        access_status: status,
        updated_by_email: editorEmail || null,
        updated_at: nowIso,
      };
    } else {
      local.entries.push({
        course_id: courseId,
        staff_handle: handle,
        access_status: status,
        updated_by_email: editorEmail || null,
        updated_at: nowIso,
      });
    }
    writeLocalCanvasData(local.staff, local.courses, local.entries);
    return { success: true };
  }

  const { error } = await supabase.from('canvas_access_entries').upsert(
    {
      course_id: courseId,
      staff_handle: handle,
      access_status: status,
      updated_by_email: editorEmail || null,
      updated_at: nowIso,
    },
    { onConflict: 'course_id,staff_handle' }
  );
  if (error) return { success: false, error: error.message };
  return { success: true };
}

// ----------------------------------------------------------------------------
// Smart Excel / Google Sheets TSV Paste Parser
// ----------------------------------------------------------------------------

function parseAccessCellToken(
  raw: string,
  defaultTickStatus: CanvasAccessStatus
): CanvasAccessStatus | null {
  const v = String(raw || '').trim().toLowerCase();
  if (!v || v === '-' || v === '—' || v === 'no' || v === 'none' || v === 'no access' || v === '0') {
    return 'no_access';
  }
  if (v === 'convenor' || v === 'conv' || v === 'c' || v === 'coordinator') return 'convenor';
  if (v === 'ta' || v === 't' || v === 'tutor' || v === 'assistant' || v === 'teacher') return 'ta';
  if (['tick', 'x', '✓', '✔', 'v', '1', 'yes', 'y', 'ok', 'done', 'true'].includes(v)) {
    return defaultTickStatus;
  }
  return defaultTickStatus;
}

export function parseExcelPasteText(
  rawText: string,
  defaultTickStatus: CanvasAccessStatus = 'convenor',
  fallbackSemester?: string
): ParsedExcelPasteResult {
  const warnings: string[] = [];
  const rawLines = rawText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n');

  const grid = rawLines.map((line) => line.split('\t').map((cell) => cell.trim()));

  // Find header row (contains subj_code / semester / link_canvas)
  let headerIdx = -1;
  for (let i = 0; i < Math.min(grid.length, 6); i++) {
    const joined = grid[i].join(' ').toLowerCase();
    if (
      joined.includes('subj') ||
      joined.includes('subject') ||
      joined.includes('semester') ||
      joined.includes('link_canvas') ||
      joined.includes('canvas')
    ) {
      headerIdx = i;
      break;
    }
  }

  let semCol = 0;
  let majorCol = 1;
  let codeCol = 2;
  let nameCol = 3;
  let linkCol = 4;
  let staffColumns: ParsedPasteStaffColumn[] = [];
  let dataStartIdx = 0;

  if (headerIdx >= 0) {
    const hdr = grid[headerIdx];
    const findCol = (preds: string[], fallback: number): number => {
      const idx = hdr.findIndex((h) => preds.some((p) => h.toLowerCase().includes(p)));
      return idx >= 0 ? idx : fallback;
    };
    semCol = findCol(['semester', 'term', 'kỳ'], 0);
    majorCol = findCol(['major', 'ngành', 'faculty'], 1);
    codeCol = findCol(['subj_code', 'subject_code', 'unit_code', 'code', 'mã môn'], 2);
    nameCol = findCol(['subj_name', 'subject_name', 'unit_name', 'name', 'tên môn'], 3);
    linkCol = findCol(['link_canvas', 'canvas', 'link', 'url'], 4);

    const reserved = new Set([semCol, majorCol, codeCol, nameCol, linkCol]);
    const feRow = grid[headerIdx + 1] || [];
    const swinRow = grid[headerIdx + 2] || [];

    const feRowLooksLikeEmail = feRow.some((c) => c.includes('@'));
    const swinRowLooksLikeEmail = swinRow.some((c) => c.includes('@'));

    for (let c = 0; c < hdr.length; c++) {
      if (reserved.has(c)) continue;
      const rawHandle = hdr[c];
      if (!rawHandle) continue;
      const handle = normalizeHandle(rawHandle);
      if (!handle) continue;
      const email_fe = feRowLooksLikeEmail ? String(feRow[c] || '').trim() : '';
      const email_swin = swinRowLooksLikeEmail ? String(swinRow[c] || '').trim() : '';
      // Check if an extra header row holds swin email while feRow is row+1
      let finalFe = email_fe;
      let finalSwin = email_swin;
      if (finalFe.toLowerCase().includes('swin.edu.au') && !finalSwin) {
        finalSwin = finalFe;
        finalFe = '';
      }
      staffColumns.push({ handle, email_fe: finalFe, email_swin: finalSwin, colIndex: c });
    }

    dataStartIdx = headerIdx + 1;
    if (feRowLooksLikeEmail) dataStartIdx = headerIdx + 2;
    if (swinRowLooksLikeEmail) dataStartIdx = headerIdx + 3;
  } else {
    warnings.push(
      'Không phát hiện dòng tiêu đề (Semester / Subj_code / Link_canvas). Hệ thống đọc theo thứ tự cột mặc định: Semester, Major, Subj_code, Subj_name, Link_canvas.'
    );
  }

  const rows: ParsedPasteCourseRow[] = [];
  const semSet = new Set<string>();

  for (let i = dataStartIdx; i < grid.length; i++) {
    const cells = grid[i];
    if (!cells || cells.every((c) => !c)) continue;
    // Skip accidental extra email rows
    if (cells.filter((c) => c.includes('@')).length >= 2 && !cells[codeCol]) continue;

    const rawSem = cells[semCol] || fallbackSemester || '';
    const semester = normalizeTermCode(rawSem);
    const subj_code = String(cells[codeCol] || '').trim().toUpperCase();
    if (!subj_code) continue;
    if (!semester) {
      warnings.push(`Bỏ qua dòng ${i + 1} (${subj_code}): thiếu Semester.`);
      continue;
    }

    const major = String(cells[majorCol] || '').trim().toUpperCase() || inferMajorFromSubjectCode(subj_code);
    const subj_name = String(cells[nameCol] || '').trim();
    const link_canvas = String(cells[linkCol] || '').trim();

    const accessByHandle: Record<string, CanvasAccessStatus> = {};
    for (const sc of staffColumns) {
      const cellVal = cells[sc.colIndex] || '';
      const parsed = parseAccessCellToken(cellVal, defaultTickStatus);
      if (parsed && parsed !== 'no_access') {
        accessByHandle[sc.handle] = parsed;
      }
    }

    semSet.add(semester);
    rows.push({ semester, major, subj_code, subj_name, link_canvas, accessByHandle });
  }

  return {
    staffColumns,
    rows,
    warnings,
    detectedSemesters: Array.from(semSet).sort((a, b) => getTermSortValue(b) - getTermSortValue(a)),
  };
}

export async function importParsedExcelPaste(
  parsed: ParsedExcelPasteResult,
  options: {
    isLocalFallback: boolean;
    skipEmptyPlaceholderStaff?: boolean;
    editorEmail?: string;
    existingStaffCount: number;
  }
): Promise<{ success: boolean; importedCourses: number; importedStaff: number; error?: string }> {
  const staffToImport = parsed.staffColumns.filter((sc) => {
    if (!options.skipEmptyPlaceholderStaff) return true;
    const hasEmail = Boolean(sc.email_fe || sc.email_swin);
    const hasAnyAccess = parsed.rows.some((r) => Boolean(r.accessByHandle[sc.handle]));
    // Keep if it has @swin email OR any access tick; drop obvious placeholders like gv_a/gvb
    if (sc.email_swin || hasAnyAccess) return true;
    if (/^gv[_\-\s]?[a-z0-9]$/i.test(sc.handle) && !hasEmail) return false;
    if (/^gv[_\-\s]?[a-z0-9]$/i.test(sc.handle) && !sc.email_swin && !hasAnyAccess) return false;
    return true;
  });

  if (options.isLocalFallback || !isSupabaseConfigured()) {
    const local = readLocalCanvasData();
    let order = local.staff.reduce((m, s) => Math.max(m, s.display_order || 0), 0);
    for (const sc of staffToImport) {
      const idx = local.staff.findIndex((s) => normalizeHandle(s.handle) === sc.handle);
      if (idx >= 0) {
        local.staff[idx] = {
          ...local.staff[idx],
          email_fe: sc.email_fe || local.staff[idx].email_fe,
          email_swin: sc.email_swin || local.staff[idx].email_swin,
        };
      } else {
        order += 1;
        local.staff.push({
          id: genLocalId('staff'),
          handle: sc.handle,
          full_name: sc.handle,
          email_fe: sc.email_fe || `${sc.handle}@fe.edu.vn`,
          email_swin: sc.email_swin || null,
          display_order: order,
          is_active: true,
        });
      }
    }

    for (const r of parsed.rows) {
      const existingIdx = local.courses.findIndex(
        (c) => normalizeTermCode(c.semester) === r.semester && c.subj_code.toUpperCase() === r.subj_code
      );
      let courseId: string;
      if (existingIdx >= 0) {
        courseId = local.courses[existingIdx].id;
        local.courses[existingIdx] = {
          ...local.courses[existingIdx],
          major: r.major || local.courses[existingIdx].major,
          subj_name: r.subj_name || local.courses[existingIdx].subj_name,
          link_canvas: r.link_canvas || local.courses[existingIdx].link_canvas,
          canvas_course_id: extractCanvasCourseId(r.link_canvas || local.courses[existingIdx].link_canvas),
          updated_by_email: options.editorEmail || null,
          updated_at: new Date().toISOString(),
        };
      } else {
        courseId = genLocalId('crs');
        local.courses.push({
          id: courseId,
          semester: r.semester,
          major: r.major,
          subj_code: r.subj_code,
          subj_name: r.subj_name,
          link_canvas: r.link_canvas,
          canvas_course_id: extractCanvasCourseId(r.link_canvas),
          note: '',
          updated_by_email: options.editorEmail || null,
          updated_at: new Date().toISOString(),
        });
      }

      for (const sc of staffToImport) {
        const nextStatus = r.accessByHandle[sc.handle];
        if (!nextStatus) continue;
        const eIdx = local.entries.findIndex(
          (e) => e.course_id === courseId && normalizeHandle(e.staff_handle) === sc.handle
        );
        if (eIdx >= 0) local.entries[eIdx].access_status = nextStatus;
        else {
          local.entries.push({
            course_id: courseId,
            staff_handle: sc.handle,
            access_status: nextStatus,
            updated_by_email: options.editorEmail || null,
          });
        }
      }
    }

    writeLocalCanvasData(local.staff, local.courses, local.entries);
    return {
      success: true,
      importedCourses: parsed.rows.length,
      importedStaff: staffToImport.length,
    };
  }

  try {
    if (staffToImport.length > 0) {
      let order = options.existingStaffCount;
      const staffPayload = staffToImport.map((sc) => {
        order += 1;
        return {
          handle: sc.handle,
          email_fe: sc.email_fe || `${sc.handle}@fe.edu.vn`,
          email_swin: sc.email_swin || null,
          display_order: order,
          is_active: true,
        };
      });
      const { error: sErr } = await supabase
        .from('canvas_access_staff')
        .upsert(staffPayload, { onConflict: 'handle' });
      if (sErr) return { success: false, importedCourses: 0, importedStaff: 0, error: sErr.message };
    }

    const coursesPayload = parsed.rows.map((r) => ({
      semester: r.semester,
      major: r.major,
      subj_code: r.subj_code,
      subj_name: r.subj_name,
      link_canvas: r.link_canvas,
      canvas_course_id: extractCanvasCourseId(r.link_canvas),
      updated_by_email: options.editorEmail || null,
      updated_at: new Date().toISOString(),
    }));

    const { data: upserted, error: cErr } = await supabase
      .from('canvas_access_courses')
      .upsert(coursesPayload, { onConflict: 'semester,subj_code' })
      .select('id, semester, subj_code');
    if (cErr) return { success: false, importedCourses: 0, importedStaff: 0, error: cErr.message };

    const idMap = new Map<string, string>();
    for (const r of upserted || []) {
      idMap.set(`${normalizeTermCode(r.semester)}::${r.subj_code.toUpperCase()}`, r.id);
    }

    const allowedHandles = new Set(staffToImport.map((s) => s.handle));
    const entryRows: Array<{
      course_id: string;
      staff_handle: string;
      access_status: CanvasAccessStatus;
      updated_by_email: string | null;
    }> = [];
    for (const r of parsed.rows) {
      const courseId = idMap.get(`${r.semester}::${r.subj_code}`);
      if (!courseId) continue;
      for (const [handle, status] of Object.entries(r.accessByHandle)) {
        if (!allowedHandles.has(handle)) continue;
        entryRows.push({
          course_id: courseId,
          staff_handle: handle,
          access_status: status,
          updated_by_email: options.editorEmail || null,
        });
      }
    }

    if (entryRows.length > 0) {
      const { error: eErr } = await supabase
        .from('canvas_access_entries')
        .upsert(entryRows, { onConflict: 'course_id,staff_handle' });
      if (eErr) return { success: false, importedCourses: 0, importedStaff: 0, error: eErr.message };
    }

    return {
      success: true,
      importedCourses: parsed.rows.length,
      importedStaff: staffToImport.length,
    };
  } catch (err: any) {
    return {
      success: false,
      importedCourses: 0,
      importedStaff: 0,
      error: err?.message || 'Lỗi import dữ liệu Excel.',
    };
  }
}

export async function copyAccessFromPreviousTerm(
  bundle: CanvasAccessBundle,
  sourceTerm: string,
  targetTerm: string,
  editorEmail?: string
): Promise<{ success: boolean; copiedCells: number; matchedCourses: number; error?: string }> {
  const srcNorm = normalizeTermCode(sourceTerm);
  const tgtNorm = normalizeTermCode(targetTerm);
  if (!srcNorm || !tgtNorm || srcNorm === tgtNorm) {
    return { success: false, copiedCells: 0, matchedCourses: 0, error: 'Chọn 2 học kỳ khác nhau.' };
  }

  const entryMap = new Map<string, CanvasAccessStatus>();
  for (const e of bundle.entries) {
    entryMap.set(`${e.course_id}::${normalizeHandle(e.staff_handle)}`, e.access_status);
  }

  const srcBySubj = new Map<string, CanvasCourseRow>();
  for (const c of bundle.courses) {
    if (normalizeTermCode(c.semester) === srcNorm) {
      srcBySubj.set(c.subj_code.toUpperCase(), c);
    }
  }

  const targetCourses = bundle.courses.filter((c) => normalizeTermCode(c.semester) === tgtNorm);
  const updates: Array<{ course_id: string; staff_handle: string; access_status: CanvasAccessStatus }> = [];
  const matchedSet = new Set<string>();

  for (const tc of targetCourses) {
    const sc = srcBySubj.get(tc.subj_code.toUpperCase());
    if (!sc) continue;
    for (const st of bundle.staff) {
      const h = normalizeHandle(st.handle);
      const srcStatus = entryMap.get(`${sc.id}::${h}`) || 'no_access';
      const tgtStatus = entryMap.get(`${tc.id}::${h}`) || 'no_access';
      if (srcStatus !== 'no_access' && tgtStatus === 'no_access') {
        updates.push({ course_id: tc.id, staff_handle: h, access_status: srcStatus });
        matchedSet.add(tc.subj_code.toUpperCase());
      }
    }
  }

  if (updates.length === 0) {
    return { success: true, copiedCells: 0, matchedCourses: 0 };
  }

  if (bundle.isLocalFallback || !isSupabaseConfigured()) {
    const local = readLocalCanvasData();
    for (const u of updates) {
      const idx = local.entries.findIndex(
        (e) => e.course_id === u.course_id && normalizeHandle(e.staff_handle) === u.staff_handle
      );
      if (idx >= 0) local.entries[idx].access_status = u.access_status;
      else local.entries.push({ ...u, updated_by_email: editorEmail || null });
    }
    writeLocalCanvasData(local.staff, local.courses, local.entries);
    return { success: true, copiedCells: updates.length, matchedCourses: matchedSet.size };
  }

  const { error } = await supabase.from('canvas_access_entries').upsert(
    updates.map((u) => ({
      ...u,
      updated_by_email: editorEmail || null,
      updated_at: new Date().toISOString(),
    })),
    { onConflict: 'course_id,staff_handle' }
  );
  if (error) return { success: false, copiedCells: 0, matchedCourses: 0, error: error.message };
  return { success: true, copiedCells: updates.length, matchedCourses: matchedSet.size };
}

// ----------------------------------------------------------------------------
// Export CSV (matches 3-row Excel header format) & Request Email Generator
// ----------------------------------------------------------------------------

function csvCell(val: string | number | null | undefined): string {
  const s = String(val ?? '');
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function exportCanvasAccessCsv(
  rows: CanvasReconciledRow[],
  staff: CanvasStaffMember[],
  termLabel: string
): void {
  const header1 = ['Semester', 'Major', 'Subj_code', 'Subj_name', 'Link_canvas', 'Reconcile_Status', ...staff.map((s) => s.handle)];
  const header2 = ['', '', '', '', '', 'FE Email', ...staff.map((s) => s.email_fe || '')];
  const header3 = ['', '', '', '', '', 'Swin Email', ...staff.map((s) => s.email_swin || '')];

  const dataLines = rows.map((r) => [
    r.semester,
    r.major,
    r.subj_code,
    r.subj_name,
    r.link_canvas,
    r.reconcileStatus === 'matched'
      ? 'Matched'
      : r.reconcileStatus === 'missing_link'
      ? 'Missing link'
      : 'Orphan link',
    ...staff.map((s) => {
      const st = r.accessByHandle[normalizeHandle(s.handle)] || 'no_access';
      if (st === 'convenor') return 'Convenor';
      if (st === 'ta') return 'TA';
      return '';
    }),
  ]);

  const csv = [header1, header2, header3, ...dataLines]
    .map((line) => line.map(csvCell).join(','))
    .join('\r\n');

  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `canvas_access_${(termLabel || 'all').replace(/\s+/g, '_')}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function generateAccessRequestText(
  rows: CanvasReconciledRow[],
  staff: CanvasStaffMember[],
  mode: 'missing_link' | 'no_convenor' | 'lecturer_missing' | 'staff_missing',
  targetStaffHandle?: string
): string {
  const staffMap = new Map(staff.map((s) => [normalizeHandle(s.handle), s]));

  if (mode === 'missing_link') {
    const filtered = rows.filter((r) => r.reconcileStatus === 'missing_link');
    if (filtered.length === 0) return 'Không có môn nào bị thiếu link Canvas trong bộ lọc hiện tại.';
    const lines = [
      `Subject: [SVAP Danang] Request Canvas course links for upcoming term (${filtered[0].semester})`,
      '',
      'Dear Canvas Support Team,',
      '',
      `Could you please help provide the Canvas LMS course links for the following ${filtered.length} unit(s) scheduled in our campus:`,
      '',
      ...filtered.map(
        (r, i) =>
          `${i + 1}. [${r.semester}] ${r.subj_code} - ${r.subj_name}${
            r.courseListItem ? ` (${r.courseListItem.class_names.join(', ')})` : ''
          }`
      ),
      '',
      'Thank you for your support!',
    ];
    return lines.join('\n');
  }

  if (mode === 'lecturer_missing') {
    const filtered = rows.filter((r) => r.missingAssignedLecturers.length > 0 && r.link_canvas);
    if (filtered.length === 0) return 'Tất cả giảng viên phụ trách đã có quyền Canvas (hoặc chưa khớp tên handle).';
    const lines = [
      `Subject: [SVAP Danang] Canvas access request for assigned lecturers`,
      '',
      'Dear Canvas Support Team,',
      '',
      'Could you please grant Canvas access to the assigned lecturers below:',
      '',
      ...filtered.map((r, i) => {
        const lecList = r.missingAssignedLecturers
          .map((h) => {
            const s = staffMap.get(h);
            return s?.email_swin ? `${h} (${s.email_swin})` : h;
          })
          .join(', ');
        return `${i + 1}. ${r.subj_code} (${r.semester}) - ${r.link_canvas}\n   -> Add: ${lecList}`;
      }),
      '',
      'Thank you for your support!',
    ];
    return lines.join('\n');
  }

  if (mode === 'staff_missing' && targetStaffHandle) {
    const h = normalizeHandle(targetStaffHandle);
    const st = staffMap.get(h);
    const filtered = rows.filter(
      (r) => r.link_canvas && (r.accessByHandle[h] || 'no_access') === 'no_access'
    );
    if (filtered.length === 0) return `${h} đã có quyền truy cập toàn bộ các môn có link trong bộ lọc.`;
    const lines = [
      `Subject: [SVAP Danang] Canvas access request for ${h}`,
      '',
      'Dear Canvas Support Team,',
      '',
      `Could you please grant Convenor access for ${st?.full_name || h}${
        st?.email_swin ? ` (${st.email_swin})` : ''
      }${st?.email_fe ? ` / ${st.email_fe}` : ''} to the following ${filtered.length} Canvas course(s):`,
      '',
      ...filtered.map((r, i) => `${i + 1}. [${r.semester}] ${r.subj_code} - ${r.subj_name}\n   ${r.link_canvas}`),
      '',
      'Thank you for your support!',
    ];
    return lines.join('\n');
  }

  const filtered = rows.filter((r) => r.hasNoConvenor);
  if (filtered.length === 0) return 'Tất cả môn có link đều đã có Convenor.';
  return [
    `Subject: [SVAP Danang] Canvas Convenor assignment needed (${filtered.length} units)`,
    '',
    'Dear Canvas Support Team,',
    '',
    'The following Canvas courses currently have no Convenor assigned:',
    '',
    ...filtered.map((r, i) => `${i + 1}. [${r.semester}] ${r.subj_code} - ${r.subj_name}\n   ${r.link_canvas}`),
    '',
    'Thank you for your support!',
  ].join('\n');
}
