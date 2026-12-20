import { supabase, isSupabaseConfigured } from '../lib/supabase';
import {
  GcedAdminBundle,
  GcedAdminTableState,
  GcedClassSummary,
  GcedClassWeeklyReport,
  GcedCodBooking,
  GcedLecturerOverviewRow,
  GcedLecturerProfile,
  GcedLecturerRoleRecord,
  GcedLogisticsRequest,
  GcedPayrollCycle,
  GcedPositionType,
  GcedRequestKind,
  GcedRequestStatus,
  GcedStudentWeeklyReport,
  GcedStudentRosterItem,
  GcedTermOption,
  GcedTutoringBooking,
  GcedUnifiedApprovalItem,
  GCED_POSITION_MAP,
} from '../types/gcedAdmin';
import {
  KNOWN_LECTURER_FALLBACKS,
  SPECIAL_LECTURER_MAPPING,
} from '../utils/lecturerReport/constants';
import { formatSemesterYearToMmmYy, normalizeSeasonName } from '../utils/gcedSurvey/termFormat';
import { fetchAll } from '../utils/supabaseLoader';

const LOCAL_ROLES_KEY = 'swb_gced_lecturer_roles_v2';
const VALID_POSITIONS: GcedPositionType[] = [
  'programme_head',
  'unit_chair',
  'lecturer',
  'coordinator',
  'tutor',
];
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function normalizeGcedHandle(raw?: string | null): string {
  if (!raw) return '';
  return String(raw).toLowerCase().trim().split('@')[0].trim();
}

export function cleanGcedHandleToken(raw?: string | null): string {
  if (!raw) return '';
  let s = String(raw).toLowerCase().trim().split('@')[0].trim();
  s = s.replace(/^\d+(?=[a-z])/, '');
  s = s.replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '');
  if (!s || /^\d+$/.test(s) || !/[a-z]/.test(s) || s.length < 2) return '';
  return s;
}

export function isNumericStaffId(handle?: string | null): boolean {
  if (!handle) return true;
  return /^\d+$/.test(String(handle).trim());
}

export function isEgcOrGcsClass(className?: string | null): boolean {
  if (!className) return false;
  const upper = String(className).trim().toUpperCase();
  return upper.startsWith('EGC') || upper.startsWith('GCS');
}

function normalizeId(val?: string | null): string {
  return String(val || '').trim().toUpperCase().replace(/\s+/g, '');
}

function isInactiveStudentStatus(status?: string | null): boolean {
  const s = String(status || '').trim().toLowerCase();
  if (!s) return false;
  return (
    s.includes('withdrawn') ||
    s.includes('withdraw') ||
    s.includes('dropped') ||
    s.includes('drop') ||
    s.includes('defer') ||
    s.includes('cancel') ||
    s.includes('inactive') ||
    s.includes('bảo lưu') ||
    s.includes('rút môn')
  );
}

function toIsoDate(raw?: string | Date | null): string {
  if (!raw) return '';
  if (raw instanceof Date && !isNaN(raw.getTime())) {
    const y = raw.getFullYear();
    const m = String(raw.getMonth() + 1).padStart(2, '0');
    const d = String(raw.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const s = String(raw).trim();
  const isoMatch = s.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoMatch) return isoMatch[1];
  const dmyMatch = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmyMatch) {
    return `${dmyMatch[3]}-${dmyMatch[2].padStart(2, '0')}-${dmyMatch[1].padStart(2, '0')}`;
  }
  return '';
}

export function formatDisplayDate(iso?: string | null): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return iso || '—';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

export function formatHours(value: number): string {
  const n = Number(value) || 0;
  return Number.isInteger(n) ? `${n}` : n.toFixed(1);
}

export function isDateInRange(isoDate: string | null | undefined, start: string, end: string): boolean {
  const normalized = toIsoDate(isoDate);
  if (!normalized) return false;
  return normalized >= start && normalized <= end;
}

export function getPayrollCycleRange(referenceDate: Date = new Date()): GcedPayrollCycle {
  const day = referenceDate.getDate();
  const year = referenceDate.getFullYear();
  const monthIdx = referenceDate.getMonth();

  const startDateObj = day >= 16 ? new Date(year, monthIdx, 16) : new Date(year, monthIdx - 1, 16);
  const endDateObj = day >= 16 ? new Date(year, monthIdx + 1, 15) : new Date(year, monthIdx, 15);

  const start = toIsoDate(startDateObj);
  const end = toIsoDate(endDateObj);
  const startMonth = MONTH_SHORT[startDateObj.getMonth()];
  const endMonth = MONTH_SHORT[endDateObj.getMonth()];
  const startYr = startDateObj.getFullYear();
  const endYr = endDateObj.getFullYear();

  const label =
    startYr === endYr
      ? `16 ${startMonth} – 15 ${endMonth} ${endYr}`
      : `16 ${startMonth} ${startYr} – 15 ${endMonth} ${endYr}`;

  const shortLabel = `${String(startDateObj.getDate()).padStart(2, '0')}/${String(
    startDateObj.getMonth() + 1
  ).padStart(2, '0')} – ${formatDisplayDate(end)}`;

  return { start, end, label, shortLabel };
}

export function getRecentPayrollCycles(count = 6): GcedPayrollCycle[] {
  const current = getPayrollCycleRange();
  const [y, m] = current.start.split('-').map(Number);
  const cycles: GcedPayrollCycle[] = [];
  for (let i = 0; i < count; i++) {
    cycles.push(getPayrollCycleRange(new Date(y, m - 1 - i, 16)));
  }
  return cycles;
}

function getTermOrder(semester: string, year: number): number {
  const s = (semester || '').trim().toLowerCase();
  const month = s.includes('spring') ? 1 : s.includes('summer') ? 5 : 9;
  return year * 12 + month;
}

function isMissingTableOrColumnError(error: any): boolean {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === '42703' ||
    code === 'PGRST204' ||
    code === 'PGRST205' ||
    msg.includes('could not find the table') ||
    msg.includes('does not exist')
  );
}

function readAllLocalRoles(): Record<string, Record<string, GcedLecturerRoleRecord>> {
  try {
    const raw = localStorage.getItem(LOCAL_ROLES_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, Record<string, GcedLecturerRoleRecord>>;
  } catch {
    return {};
  }
}

function readLocalRoles(termCode: string): Record<string, GcedLecturerRoleRecord> {
  const all = readAllLocalRoles();
  return all[termCode] || {};
}

function writeLocalRoles(
  termCode: string,
  roles: Record<string, GcedLecturerRoleRecord>
): void {
  try {
    const all = readAllLocalRoles();
    all[termCode] = roles;
    localStorage.setItem(LOCAL_ROLES_KEY, JSON.stringify(all));
  } catch {
    // ignore storage errors
  }
}

export function getDefaultRoleForLecturer(
  profile: GcedLecturerProfile,
  termCode: string
): GcedLecturerRoleRecord {
  return {
    term_code: termCode,
    lecturer_user: profile.localUser,
    lecturer_name: profile.fullName,
    lecturer_email: profile.emailFpt || profile.email || null,
    position: 'lecturer',
    require_cod_tutor_hours: false,
    min_required_hours: 8,
    notes: '',
  };
}

export async function probeGcedAdminTables(): Promise<GcedAdminTableState> {
  if (!isSupabaseConfigured()) {
    return {
      lecturerRoles: false,
      rolesTermScoped: false,
      studentWeeklyReports: false,
      classWeeklyReports: false,
      tutoringBookings: false,
      codBookings: false,
      logisticsRequests: false,
    };
  }

  const probe = async (table: string, col = 'id'): Promise<boolean> => {
    try {
      const { error } = await supabase.from(table).select(col).limit(1);
      if (error && isMissingTableOrColumnError(error)) return false;
      return true;
    } catch {
      return false;
    }
  };

  const [
    lecturerRoles,
    rolesTermScoped,
    studentWeeklyReports,
    classWeeklyReports,
    tutoringBookings,
    codBookings,
    logisticsRequests,
  ] = await Promise.all([
    probe('gced_lecturer_roles', 'id'),
    probe('gced_lecturer_roles', 'term_code'),
    probe('gced_student_weekly_reports'),
    probe('gced_class_weekly_reports'),
    probe('gced_tutoring_bookings'),
    probe('gced_cod_bookings'),
    probe('gced_logistics_requests'),
  ]);

  return {
    lecturerRoles,
    rolesTermScoped,
    studentWeeklyReports,
    classWeeklyReports,
    tutoringBookings,
    codBookings,
    logisticsRequests,
  };
}

export async function loadGcedAdminTerms(): Promise<GcedTermOption[]> {
  if (!isSupabaseConfigured()) {
    return [{ termCode: 'Sep-26', semester: 'Fall', year: 2026, termOrder: 2026 * 12 + 9, classCount: 0 }];
  }

  const termMap = new Map<string, GcedTermOption>();
  const register = (semester: string, year: number) => {
    const cleanSem = normalizeSeasonName(semester);
    const yr = Number(year);
    if (!cleanSem || !yr) return;
    const termCode = formatSemesterYearToMmmYy(cleanSem, yr);
    if (!termMap.has(termCode)) {
      termMap.set(termCode, {
        termCode,
        semester: cleanSem,
        year: yr,
        termOrder: getTermOrder(cleanSem, yr),
        classCount: 0,
      });
    }
  };

  try {
    const rows = await fetchAll<any>((from, to) =>
      supabase
        .from('course_list')
        .select('semester, year, class_name')
        .order('id', { ascending: true })
        .range(from, to)
    );

    const seenPerTerm = new Map<string, Set<string>>();
    for (const r of rows) {
      if (!r.semester || !r.year) continue;
      register(r.semester, Number(r.year));
      if (isEgcOrGcsClass(r.class_name)) {
        const tc = formatSemesterYearToMmmYy(normalizeSeasonName(r.semester), Number(r.year));
        if (!seenPerTerm.has(tc)) seenPerTerm.set(tc, new Set());
        seenPerTerm.get(tc)!.add(normalizeId(r.class_name));
      }
    }
    for (const [tc, set] of seenPerTerm.entries()) {
      const opt = termMap.get(tc);
      if (opt) opt.classCount = set.size;
    }
  } catch (err) {
    console.warn('Error loading GCED terms:', err);
  }

  if (termMap.size === 0) {
    register('Fall', 2026);
  }

  return Array.from(termMap.values()).sort((a, b) => b.termOrder - a.termOrder);
}

export async function loadGcedAdminBundle(term: GcedTermOption): Promise<GcedAdminBundle> {
  const normSem = normalizeSeasonName(term.semester);

  if (!isSupabaseConfigured()) {
    return {
      term,
      lecturers: [],
      rolesByUser: readLocalRoles(term.termCode),
      classesByNorm: {},
      studentRoster: [],
      lecturerClassesMap: {},
      tutoringBookings: [],
      codBookings: [],
      logisticsRequests: [],
      studentReports: [],
      classReports: [],
      officialReportHoursByHandle: {},
      tableState: await probeGcedAdminTables(),
    };
  }

  const [
    lecturerRes,
    rawCourses,
    rawScheds,
    rawStudents,
    rolesRes,
    tutRes,
    codRes,
    logRes,
    swrRes,
    cwrRes,
    teachingRepRes,
  ] = await Promise.all([
    fetchAll<any>((from, to) =>
      supabase
        .from('lecturer')
        .select('id, full_name, local_user, email, email_au, email_fpt, major, title, fulltime_parttime')
        .order('id', { ascending: true })
        .range(from, to)
    ),
    fetchAll<any>((from, to) =>
      supabase
        .from('course_list')
        .select('id, class_name, subject_code, subject_name, lecturers')
        .ilike('semester', normSem)
        .eq('year', term.year)
        .order('id', { ascending: true })
        .range(from, to)
    ),
    fetchAll<any>((from, to) =>
      supabase
        .from('sched_list')
        .select('id, class, date, slot, lecturer1, lecturer2')
        .ilike('semester', normSem)
        .eq('year', term.year)
        .order('id', { ascending: true })
        .range(from, to)
    ),
    fetchAll<any>((from, to) =>
      supabase
        .from('std_list')
        .select('id, class, user, std_id_vn, name, status')
        .ilike('semester', normSem)
        .eq('year', term.year)
        .order('id', { ascending: true })
        .range(from, to)
    ),
    supabase.from('gced_lecturer_roles').select('*').eq('term_code', term.termCode),
    supabase
      .from('gced_tutoring_bookings')
      .select('*')
      .order('booking_date', { ascending: false })
      .order('created_at', { ascending: false }),
    supabase
      .from('gced_cod_bookings')
      .select('*')
      .order('booking_date', { ascending: false })
      .order('created_at', { ascending: false }),
    supabase
      .from('gced_logistics_requests')
      .select('*')
      .order('use_date', { ascending: false })
      .order('created_at', { ascending: false }),
    supabase.from('gced_student_weekly_reports').select('*').eq('term_code', term.termCode),
    supabase.from('gced_class_weekly_reports').select('*').eq('term_code', term.termCode),
    supabase
      .from('teaching_reports')
      .select('id, semester, year, from_date, to_date, status')
      .ilike('semester', normSem)
      .eq('year', term.year)
      .order('from_date', { ascending: false }),
  ]);

  const rolesErrorMsg = String(rolesRes.error?.message || '').toLowerCase();
  const rolesErrorCode = String(rolesRes.error?.code || '');
  const rolesTableMissing =
    Boolean(rolesRes.error) &&
    (rolesErrorCode === '42P01' ||
      rolesErrorCode === 'PGRST205' ||
      rolesErrorMsg.includes('could not find the table') ||
      (rolesErrorMsg.includes('relation') && rolesErrorMsg.includes('does not exist')));
  const rolesTermColMissing =
    Boolean(rolesRes.error) &&
    !rolesTableMissing &&
    (rolesErrorCode === '42703' ||
      rolesErrorCode === 'PGRST204' ||
      rolesErrorMsg.includes('term_code'));

  const tableState: GcedAdminTableState = {
    lecturerRoles: !rolesTableMissing,
    rolesTermScoped: !rolesTableMissing && !rolesTermColMissing,
    tutoringBookings: !(tutRes.error && isMissingTableOrColumnError(tutRes.error)),
    codBookings: !(codRes.error && isMissingTableOrColumnError(codRes.error)),
    logisticsRequests: !(logRes.error && isMissingTableOrColumnError(logRes.error)),
    studentWeeklyReports: !(swrRes.error && isMissingTableOrColumnError(swrRes.error)),
    classWeeklyReports: !(cwrRes.error && isMissingTableOrColumnError(cwrRes.error)),
  };

  // 1. Build lecturer master directory
  const byHandle = new Map<string, GcedLecturerProfile>();
  const aliasToKey = new Map<string, string>();

  const registerAlias = (alias: string, key: string) => {
    const clean = normalizeGcedHandle(alias);
    if (clean) aliasToKey.set(clean, key);
  };

  for (const row of lecturerRes || []) {
    const fptHandle = normalizeGcedHandle(row.email_fpt);
    const emailHandle = normalizeGcedHandle(row.email);
    const auHandle = normalizeGcedHandle(row.email_au);
    const rawLocal = normalizeGcedHandle(row.local_user);

    const preferredDisplay =
      (fptHandle && !isNumericStaffId(fptHandle) ? fptHandle : '') ||
      (rawLocal && !isNumericStaffId(rawLocal) ? rawLocal : '') ||
      (emailHandle && !isNumericStaffId(emailHandle) ? emailHandle : '') ||
      (auHandle && !isNumericStaffId(auHandle) ? auHandle : '') ||
      fptHandle ||
      rawLocal ||
      emailHandle ||
      auHandle;

    if (!preferredDisplay) continue;
    const aliases = Array.from(
      new Set([preferredDisplay, fptHandle, rawLocal, emailHandle, auHandle].filter(Boolean))
    );

    const fullName =
      String(row.full_name || '').trim() ||
      SPECIAL_LECTURER_MAPPING[preferredDisplay]?.fullName ||
      SPECIAL_LECTURER_MAPPING[rawLocal]?.fullName ||
      KNOWN_LECTURER_FALLBACKS[preferredDisplay] ||
      KNOWN_LECTURER_FALLBACKS[rawLocal] ||
      preferredDisplay;

    const profile: GcedLecturerProfile = {
      localUser: preferredDisplay,
      displayHandle: preferredDisplay,
      fullName,
      emailFpt: row.email_fpt || undefined,
      email: row.email || undefined,
      emailAu: row.email_au || undefined,
      major: row.major || undefined,
      title: row.title || undefined,
      fulltimeParttime: row.fulltime_parttime || undefined,
      aliases,
      isActiveInTerm: false,
    };

    byHandle.set(preferredDisplay, profile);
    aliases.forEach((a) => registerAlias(a, preferredDisplay));
  }

  for (const [h, spec] of Object.entries(SPECIAL_LECTURER_MAPPING)) {
    const clean = normalizeGcedHandle(h);
    const mappedKey = aliasToKey.get(clean);
    if (mappedKey && byHandle.has(mappedKey)) {
      const existing = byHandle.get(mappedKey)!;
      if (!existing.fullName) existing.fullName = spec.fullName;
      if (!existing.emailFpt && spec.emailFpt) existing.emailFpt = spec.emailFpt;
    } else if (!byHandle.has(clean)) {
      const specFpt = normalizeGcedHandle(spec.emailFpt);
      const disp = specFpt && !isNumericStaffId(specFpt) ? specFpt : clean;
      const aliases = Array.from(new Set([disp, clean]));
      byHandle.set(disp, {
        localUser: disp,
        displayHandle: disp,
        fullName: spec.fullName,
        emailFpt: spec.emailFpt,
        title: spec.title,
        aliases,
        isActiveInTerm: false,
      });
      aliases.forEach((a) => registerAlias(a, disp));
    }
  }

  const resolveKey = (rawHandle?: string | null): string => {
    const cleaned = cleanGcedHandleToken(rawHandle) || normalizeGcedHandle(rawHandle);
    if (!cleaned) return '';
    const existing = aliasToKey.get(cleaned) || aliasToKey.get(normalizeGcedHandle(rawHandle));
    if (existing) return existing;
    // Create profile stub if active in EGC/GCS schedule
    return cleaned;
  };

  // 2. Map EGC/GCS classes, active students, and active lecturers
  const classesByNorm: Record<string, GcedClassSummary> = {};
  const classStudents = new Map<string, Set<string>>();
  const classLecturers = new Map<string, Set<string>>();

  for (const c of rawCourses || []) {
    const cls = String(c.class_name || '').trim();
    if (!isEgcOrGcsClass(cls)) continue;
    const norm = normalizeId(cls);
    if (!classesByNorm[norm]) {
      classesByNorm[norm] = {
        className: cls,
        subjectCode: String(c.subject_code || '').trim().toUpperCase() || cls,
        subjectName: String(c.subject_name || '').trim() || cls,
        studentCount: 0,
        sessionCount: 0,
        lecturerHandles: [],
      };
    }
    const tokens = String(c.lecturers || '')
      .split(/[,;/\s]+/)
      .map(cleanGcedHandleToken)
      .filter(Boolean);
    if (tokens.length > 0) {
      if (!classLecturers.has(norm)) classLecturers.set(norm, new Set());
      for (const t of tokens) {
        const key = resolveKey(t);
        if (!key) continue;
        classLecturers.get(norm)!.add(key);
        if (!byHandle.has(key)) {
          byHandle.set(key, {
            localUser: key,
            displayHandle: key,
            fullName: KNOWN_LECTURER_FALLBACKS[key] || key,
            emailFpt: `${key}@fpt.edu.vn`,
            aliases: [key],
            isActiveInTerm: true,
          });
          registerAlias(key, key);
        }
        byHandle.get(key)!.isActiveInTerm = true;
      }
    }
  }

  for (const s of rawScheds || []) {
    const cls = String(s.class || '').trim();
    if (!isEgcOrGcsClass(cls)) continue;
    const norm = normalizeId(cls);
    if (!classesByNorm[norm]) {
      const code = cls.match(/^([A-Za-z]{3}\d{3,5})/)?.[1]?.toUpperCase() || cls;
      classesByNorm[norm] = {
        className: cls,
        subjectCode: code,
        subjectName: code,
        studentCount: 0,
        sessionCount: 0,
        lecturerHandles: [],
      };
    }
    classesByNorm[norm].sessionCount++;
    if (!classLecturers.has(norm)) classLecturers.set(norm, new Set());

    for (const rawL of [s.lecturer1, s.lecturer2]) {
      const token = cleanGcedHandleToken(rawL);
      if (!token) continue;
      const key = resolveKey(token);
      if (!key) continue;
      classLecturers.get(norm)!.add(key);
      if (!byHandle.has(key)) {
        byHandle.set(key, {
          localUser: key,
          displayHandle: key,
          fullName: KNOWN_LECTURER_FALLBACKS[key] || key,
          emailFpt: `${key}@fpt.edu.vn`,
          aliases: [key],
          isActiveInTerm: true,
        });
        registerAlias(key, key);
      }
      byHandle.get(key)!.isActiveInTerm = true;
    }
  }

  const studentRosterMap = new Map<string, GcedStudentRosterItem>();
  for (const st of rawStudents || []) {
    const norm = normalizeId(st.class);
    if (!classesByNorm[norm]) continue;
    if (isInactiveStudentStatus(st.status)) continue;
    const stCode = String(st.std_id_vn || '').trim();
    const stLogin = String(st.user || '').trim();
    const stKey = normalizeId(stCode) || normalizeId(stLogin);
    if (!stKey) continue;
    if (!classStudents.has(norm)) classStudents.set(norm, new Set());
    classStudents.get(norm)!.add(stKey);

    const rosterKey = `${norm}::${stKey}`;
    if (!studentRosterMap.has(rosterKey)) {
      studentRosterMap.set(rosterKey, {
        studentKey: stKey,
        studentCode: stCode || stKey,
        studentLogin: stLogin,
        studentName: String(st.name || '').trim() || stLogin || stCode || stKey,
        className: classesByNorm[norm].className,
        lecturerHandles: [],
      });
    }
  }

  const lecturerClassesMap: Record<string, GcedClassSummary[]> = {};
  for (const [norm, clsSummary] of Object.entries(classesByNorm)) {
    clsSummary.studentCount = classStudents.get(norm)?.size || 0;
    const lecKeys = Array.from(classLecturers.get(norm) || []);
    clsSummary.lecturerHandles = lecKeys;
    for (const lk of lecKeys) {
      if (!lecturerClassesMap[lk]) lecturerClassesMap[lk] = [];
      lecturerClassesMap[lk].push(clsSummary);
    }
  }

  const studentRoster: GcedStudentRosterItem[] = Array.from(studentRosterMap.values())
    .map((item) => ({
      ...item,
      lecturerHandles: classesByNorm[normalizeId(item.className)]?.lecturerHandles || [],
    }))
    .sort((a, b) => {
      const c = a.className.localeCompare(b.className);
      if (c !== 0) return c;
      return a.studentName.localeCompare(b.studentName);
    });

  // 3. Load role configurations scoped by term_code (DB + localStorage fallback)
  const rolesByUser: Record<string, GcedLecturerRoleRecord> = {};
  if (tableState.lecturerRoles && tableState.rolesTermScoped && Array.isArray(rolesRes.data)) {
    for (const row of rolesRes.data) {
      const key = resolveKey(row.lecturer_user);
      const pos: GcedPositionType = VALID_POSITIONS.includes(row.position as GcedPositionType)
        ? (row.position as GcedPositionType)
        : 'lecturer';
      rolesByUser[key] = {
        id: String(row.id),
        term_code: String(row.term_code || term.termCode),
        lecturer_user: key,
        lecturer_name: row.lecturer_name || null,
        lecturer_email: row.lecturer_email || null,
        position: pos,
        require_cod_tutor_hours: Boolean(row.require_cod_tutor_hours),
        min_required_hours:
          typeof row.min_required_hours === 'number'
            ? row.min_required_hours
            : Number(row.min_required_hours) || (pos === 'unit_chair' ? 8 : 0),
        notes: row.notes || '',
        updated_by_email: row.updated_by_email || null,
        updated_at: row.updated_at || undefined,
      };
    }
    writeLocalRoles(term.termCode, rolesByUser);
  } else {
    Object.assign(rolesByUser, readLocalRoles(term.termCode));
  }

  // 4. Normalize bookings/requests & ensure any submitting lecturer appears in directory
  const tutoringBookings: GcedTutoringBooking[] = ((tutRes.data || []) as any[]).map((r) => {
    const key = resolveKey(r.lecturer_user);
    if (key && !byHandle.has(key)) {
      byHandle.set(key, {
        localUser: key,
        displayHandle: key,
        fullName: r.lecturer_name || KNOWN_LECTURER_FALLBACKS[key] || key,
        emailFpt: r.lecturer_email || `${key}@fpt.edu.vn`,
        aliases: [key],
        isActiveInTerm: r.term_code === term.termCode,
      });
      registerAlias(key, key);
    }
    return {
      ...r,
      id: String(r.id),
      lecturer_user: key || normalizeGcedHandle(r.lecturer_user),
      total_hours: Number(r.total_hours) || 0,
      selected_students: Array.isArray(r.selected_students) ? r.selected_students : [],
    } as GcedTutoringBooking;
  });

  const codBookings: GcedCodBooking[] = ((codRes.data || []) as any[]).map((r) => {
    const key = resolveKey(r.lecturer_user);
    if (key && !byHandle.has(key)) {
      byHandle.set(key, {
        localUser: key,
        displayHandle: key,
        fullName: r.lecturer_name || KNOWN_LECTURER_FALLBACKS[key] || key,
        emailFpt: r.lecturer_email || `${key}@fpt.edu.vn`,
        aliases: [key],
        isActiveInTerm: r.term_code === term.termCode,
      });
      registerAlias(key, key);
    }
    return {
      ...r,
      id: String(r.id),
      lecturer_user: key || normalizeGcedHandle(r.lecturer_user),
      total_hours: Number(r.total_hours) || 0,
    } as GcedCodBooking;
  });

  const logisticsRequests: GcedLogisticsRequest[] = ((logRes.data || []) as any[]).map((r) => {
    const key = resolveKey(r.lecturer_user);
    if (key && !byHandle.has(key)) {
      byHandle.set(key, {
        localUser: key,
        displayHandle: key,
        fullName: r.lecturer_name || KNOWN_LECTURER_FALLBACKS[key] || key,
        emailFpt: r.lecturer_email || `${key}@fpt.edu.vn`,
        aliases: [key],
        isActiveInTerm: r.term_code === term.termCode,
      });
      registerAlias(key, key);
    }
    return {
      ...r,
      id: String(r.id),
      lecturer_user: key || normalizeGcedHandle(r.lecturer_user),
      items: Array.isArray(r.items) ? r.items : [],
    } as GcedLogisticsRequest;
  });

  const studentReports: GcedStudentWeeklyReport[] = ((swrRes.data || []) as any[]).map((r) => ({
    ...r,
    id: String(r.id),
    lecturer_user: resolveKey(r.lecturer_user) || normalizeGcedHandle(r.lecturer_user),
  }));

  const classReports: GcedClassWeeklyReport[] = ((cwrRes.data || []) as any[]).map((r) => ({
    ...r,
    id: String(r.id),
    lecturer_user: resolveKey(r.lecturer_user) || normalizeGcedHandle(r.lecturer_user),
  }));

  // 5. Optional official teaching_reports hours snapshot for the selected term
  const officialReportHoursByHandle: Record<string, number> = {};
  try {
    const latestReportIds = (teachingRepRes.data || []).slice(0, 3).map((r: any) => r.id);
    if (latestReportIds.length > 0) {
      const { data: sessRows } = await supabase
        .from('teaching_report_sessions')
        .select('lecturer_local_user, official_hours, overtime_hours, is_excluded')
        .in('report_id', latestReportIds)
        .eq('is_excluded', false);
      for (const sr of sessRows || []) {
        const key = resolveKey(sr.lecturer_local_user);
        if (!key) continue;
        officialReportHoursByHandle[key] =
          (officialReportHoursByHandle[key] || 0) +
          (Number(sr.official_hours) || 0) +
          (Number(sr.overtime_hours) || 0);
      }
    }
  } catch {
    // non-fatal
  }

  const lecturers = Array.from(byHandle.values()).sort((a, b) => {
    if (a.isActiveInTerm !== b.isActiveInTerm) return a.isActiveInTerm ? -1 : 1;
    const aGc = (a.major || '').trim().toUpperCase() === 'GC';
    const bGc = (b.major || '').trim().toUpperCase() === 'GC';
    if (aGc !== bGc) return aGc ? -1 : 1;
    return a.fullName.localeCompare(b.fullName);
  });

  return {
    term,
    lecturers,
    rolesByUser,
    classesByNorm,
    studentRoster,
    lecturerClassesMap,
    tutoringBookings,
    codBookings,
    logisticsRequests,
    studentReports,
    classReports,
    officialReportHoursByHandle,
    tableState,
  };
}

export function buildUnifiedApprovalItems(
  bundle: GcedAdminBundle
): GcedUnifiedApprovalItem[] {
  const nameMap = new Map<string, GcedLecturerProfile>();
  for (const l of bundle.lecturers) nameMap.set(l.localUser, l);

  const items: GcedUnifiedApprovalItem[] = [];

  for (const t of bundle.tutoringBookings) {
    const prof = nameMap.get(t.lecturer_user);
    const role = bundle.rolesByUser[t.lecturer_user];
    const studentInfo =
      t.scope_type === 'by_students' && t.selected_students.length > 0
        ? `${t.selected_students.length} SV: ${t.selected_students
            .slice(0, 3)
            .map((s) => s.name || s.student_code)
            .join(', ')}${t.selected_students.length > 3 ? '…' : ''}`
        : 'Cả lớp';
    items.push({
      key: `tutoring:${t.id}`,
      id: t.id,
      kind: 'tutoring',
      term_code: t.term_code,
      lecturer_user: t.lecturer_user,
      lecturer_name: prof?.fullName || t.lecturer_name || t.lecturer_user,
      lecturer_email: prof?.emailFpt || t.lecturer_email || undefined,
      position: role?.position || 'lecturer',
      target_date: toIsoDate(t.booking_date),
      time_label: `${t.time_from}–${t.time_to}`,
      hours: Number(t.total_hours) || 0,
      class_name: t.class_name,
      room_location: t.room_location,
      summary_title: `${t.class_name} · ${t.topic}`,
      details: `${studentInfo}${t.notes ? ` · ${t.notes}` : ''}`,
      status: t.status,
      submitted_at: t.submitted_at,
      reviewed_by: t.reviewed_by,
      reviewed_at: t.reviewed_at,
      review_note: t.review_note,
      created_at: t.created_at,
      rawTutoring: t,
    });
  }

  for (const c of bundle.codBookings) {
    const prof = nameMap.get(c.lecturer_user);
    const role = bundle.rolesByUser[c.lecturer_user];
    items.push({
      key: `cod:${c.id}`,
      id: c.id,
      kind: 'cod',
      term_code: c.term_code,
      lecturer_user: c.lecturer_user,
      lecturer_name: prof?.fullName || c.lecturer_name || c.lecturer_user,
      lecturer_email: prof?.emailFpt || c.lecturer_email || undefined,
      position: role?.position || 'lecturer',
      target_date: toIsoDate(c.booking_date),
      time_label: `${c.time_from}–${c.time_to}`,
      hours: Number(c.total_hours) || 0,
      room_location: c.room_location,
      summary_title: c.room_location || 'COD Session',
      details: c.details || '',
      status: c.status,
      submitted_at: c.submitted_at,
      reviewed_by: c.reviewed_by,
      reviewed_at: c.reviewed_at,
      review_note: c.review_note,
      created_at: c.created_at,
      rawCod: c,
    });
  }

  for (const l of bundle.logisticsRequests) {
    const prof = nameMap.get(l.lecturer_user);
    const role = bundle.rolesByUser[l.lecturer_user];
    const itemsPreview =
      l.items.length > 0
        ? l.items
            .slice(0, 3)
            .map((it) => `${it.quantity} ${it.unit} ${it.item_name}`)
            .join(', ') + (l.items.length > 3 ? ` (+${l.items.length - 3})` : '')
        : 'Chưa liệt kê vật tư';
    items.push({
      key: `logistics:${l.id}`,
      id: l.id,
      kind: 'logistics',
      term_code: l.term_code,
      lecturer_user: l.lecturer_user,
      lecturer_name: prof?.fullName || l.lecturer_name || l.lecturer_user,
      lecturer_email: prof?.emailFpt || l.lecturer_email || undefined,
      position: role?.position || 'lecturer',
      target_date: toIsoDate(l.use_date),
      time_label: l.time_window || '—',
      hours: 0,
      class_name: l.class_name || undefined,
      room_location: l.location || undefined,
      summary_title: l.event_title,
      details: `${itemsPreview}${l.additional_notes ? ` · ${l.additional_notes}` : ''}`,
      status: l.status,
      submitted_at: l.submitted_at,
      reviewed_by: l.reviewed_by,
      reviewed_at: l.reviewed_at,
      review_note: l.review_note,
      created_at: l.created_at,
      rawLogistics: l,
    });
  }

  return items.sort((a, b) => {
    const aPend = a.status === 'pending_approval' ? 0 : 1;
    const bPend = b.status === 'pending_approval' ? 0 : 1;
    if (aPend !== bPend) return aPend - bPend;
    return (b.target_date || '').localeCompare(a.target_date || '');
  });
}

export function buildLecturerOverviewRows(
  bundle: GcedAdminBundle,
  cycle: GcedPayrollCycle
): GcedLecturerOverviewRow[] {
  const rows: GcedLecturerOverviewRow[] = [];

  for (const profile of bundle.lecturers) {
    const role =
      bundle.rolesByUser[profile.localUser] || getDefaultRoleForLecturer(profile, bundle.term.termCode);
    const classes = bundle.lecturerClassesMap[profile.localUser] || [];
    const totalStudents = classes.reduce((s, c) => s + c.studentCount, 0);
    const totalSessions = classes.reduce((s, c) => s + c.sessionCount, 0);

    const myTut = bundle.tutoringBookings.filter((b) => b.lecturer_user === profile.localUser);
    const myCod = bundle.codBookings.filter((b) => b.lecturer_user === profile.localUser);
    const myLog = bundle.logisticsRequests.filter((r) => r.lecturer_user === profile.localUser);

    // Payroll cycle hours (16th -> 15th)
    const cycleTutApproved = myTut
      .filter((b) => b.status === 'approved' && isDateInRange(b.booking_date, cycle.start, cycle.end))
      .reduce((s, b) => s + (Number(b.total_hours) || 0), 0);
    const cycleTutPending = myTut
      .filter(
        (b) => b.status === 'pending_approval' && isDateInRange(b.booking_date, cycle.start, cycle.end)
      )
      .reduce((s, b) => s + (Number(b.total_hours) || 0), 0);

    const cycleCodApproved = myCod
      .filter((b) => b.status === 'approved' && isDateInRange(b.booking_date, cycle.start, cycle.end))
      .reduce((s, b) => s + (Number(b.total_hours) || 0), 0);
    const cycleCodPending = myCod
      .filter(
        (b) => b.status === 'pending_approval' && isDateInRange(b.booking_date, cycle.start, cycle.end)
      )
      .reduce((s, b) => s + (Number(b.total_hours) || 0), 0);

    const cycleApprovedOnlyHours = cycleTutApproved + cycleCodApproved;
    const cycleCombinedHours = cycleApprovedOnlyHours + cycleTutPending + cycleCodPending;

    const minRequired = role.require_cod_tutor_hours
      ? Math.max(0, Number(role.min_required_hours) || GCED_POSITION_MAP[role.position].defaultMinHours || 8)
      : 0;
    const isTeachingReportUnlocked = !role.require_cod_tutor_hours || cycleCombinedHours >= minRequired;
    const missingHoursForReport = role.require_cod_tutor_hours
      ? Math.max(0, minRequired - cycleCombinedHours)
      : 0;

    const pendingTutoring = myTut.filter((b) => b.status === 'pending_approval').length;
    const pendingCod = myCod.filter((b) => b.status === 'pending_approval').length;
    const pendingLogistics = myLog.filter((r) => r.status === 'pending_approval').length;

    const mySwr = bundle.studentReports.filter((r) => r.lecturer_user === profile.localUser);
    const myCwr = bundle.classReports.filter((r) => r.lecturer_user === profile.localUser);
    const atRiskStudentsCount = new Set(
      mySwr
        .filter((r) => r.rating === 'at_risk' || r.rating === 'needs_support')
        .map((r) => `${r.class_name}::${r.student_key}`)
    ).size;

    const officialHours = bundle.officialReportHoursByHandle[profile.localUser] || 0;

    // Show lecturers who teach EGC/GCS this term, OR are assigned a role (e.g. Unit Chair), OR submitted requests/reports
    const hasActivity =
      profile.isActiveInTerm ||
      Boolean(bundle.rolesByUser[profile.localUser]) ||
      myTut.length > 0 ||
      myCod.length > 0 ||
      myLog.length > 0 ||
      mySwr.length > 0 ||
      myCwr.length > 0;

    if (!hasActivity) continue;

    rows.push({
      profile,
      role,
      classes,
      totalStudents,
      totalSessions,
      cycleCodApprovedHours: cycleCodApproved,
      cycleCodPendingHours: cycleCodPending,
      cycleTutoringApprovedHours: cycleTutApproved,
      cycleTutoringPendingHours: cycleTutPending,
      cycleCombinedHours,
      cycleApprovedOnlyHours,
      isTeachingReportUnlocked,
      missingHoursForReport,
      pendingTutoring,
      pendingCod,
      pendingLogistics,
      totalPending: pendingTutoring + pendingCod + pendingLogistics,
      studentReportsCount: mySwr.length,
      classReportsCount: myCwr.length,
      atRiskStudentsCount,
      officialReportHours: officialHours,
      hasOfficialReport: officialHours > 0,
    });
  }

  const rankPosition = (p: GcedPositionType) => {
    if (p === 'programme_head') return 0;
    if (p === 'unit_chair') return 1;
    if (p === 'coordinator') return 2;
    if (p === 'lecturer') return 3;
    return 4;
  };

  return rows.sort((a, b) => {
    if (a.totalPending !== b.totalPending) return b.totalPending - a.totalPending;
    const ra = rankPosition(a.role.position);
    const rb = rankPosition(b.role.position);
    if (ra !== rb) return ra - rb;
    if (a.profile.isActiveInTerm !== b.profile.isActiveInTerm)
      return a.profile.isActiveInTerm ? -1 : 1;
    return a.profile.fullName.localeCompare(b.profile.fullName);
  });
}

function getTableNameForKind(kind: GcedRequestKind): string {
  if (kind === 'tutoring') return 'gced_tutoring_bookings';
  if (kind === 'cod') return 'gced_cod_bookings';
  return 'gced_logistics_requests';
}

export async function reviewGcedRequest(params: {
  kind: GcedRequestKind;
  id: string;
  decision: GcedRequestStatus;
  reviewerEmail?: string;
  reviewNote?: string;
}): Promise<{ success: boolean; error?: string; tableMissing?: boolean }> {
  if (!isSupabaseConfigured()) {
    return { success: false, error: 'Chưa kết nối Supabase.' };
  }
  const table = getTableNameForKind(params.kind);
  const nowIso = new Date().toISOString();

  const { error } = await supabase
    .from(table)
    .update({
      status: params.decision,
      reviewed_by: params.reviewerEmail || 'admin',
      reviewed_at: nowIso,
      review_note: (params.reviewNote || '').trim() || null,
      updated_at: nowIso,
    })
    .eq('id', params.id);

  if (error) {
    return {
      success: false,
      tableMissing: isMissingTableOrColumnError(error),
      error: isMissingTableOrColumnError(error)
        ? 'Thiếu cột/policy phê duyệt Admin trên Supabase. Vui lòng mở nút SQL Schema và chạy đoạn Migration.'
        : error.message,
    };
  }
  return { success: true };
}

export async function batchApproveGcedRequests(
  items: GcedUnifiedApprovalItem[],
  reviewerEmail?: string
): Promise<{ approved: number; failed: number; lastError?: string }> {
  let approved = 0;
  let failed = 0;
  let lastError: string | undefined;

  for (const item of items) {
    const res = await reviewGcedRequest({
      kind: item.kind,
      id: item.id,
      decision: 'approved',
      reviewerEmail,
      reviewNote: 'Approved in batch by Academic Admin',
    });
    if (res.success) approved++;
    else {
      failed++;
      lastError = res.error;
    }
  }
  return { approved, failed, lastError };
}

export async function upsertGcedLecturerRole(
  record: GcedLecturerRoleRecord,
  updatedByEmail?: string
): Promise<{ success: boolean; saved?: GcedLecturerRoleRecord; tableMissing?: boolean; error?: string }> {
  const key = normalizeGcedHandle(record.lecturer_user);
  const termCode = (record.term_code || '').trim() || 'Sep-26';
  const nowIso = new Date().toISOString();
  const normalized: GcedLecturerRoleRecord = {
    ...record,
    term_code: termCode,
    lecturer_user: key,
    require_cod_tutor_hours: Boolean(record.require_cod_tutor_hours),
    min_required_hours: Math.max(0, Number(record.min_required_hours) || 0),
    notes: (record.notes || '').trim(),
    updated_by_email: updatedByEmail || null,
    updated_at: nowIso,
  };

  // Always cache locally scoped by term_code
  const local = readLocalRoles(termCode);
  local[key] = normalized;
  writeLocalRoles(termCode, local);

  if (!isSupabaseConfigured()) {
    return { success: true, saved: normalized, tableMissing: true };
  }

  const { data, error } = await supabase
    .from('gced_lecturer_roles')
    .upsert(
      [
        {
          term_code: normalized.term_code,
          lecturer_user: normalized.lecturer_user,
          lecturer_name: normalized.lecturer_name || null,
          lecturer_email: normalized.lecturer_email || null,
          position: normalized.position,
          require_cod_tutor_hours: normalized.require_cod_tutor_hours,
          min_required_hours: normalized.min_required_hours,
          notes: normalized.notes,
          updated_by_email: normalized.updated_by_email,
          updated_at: nowIso,
        },
      ],
      { onConflict: 'term_code,lecturer_user' }
    )
    .select('*')
    .single();

  if (error) {
    const errMsg = String(error.message || '').toLowerCase();
    const schemaNeedsUpgrade =
      isMissingTableOrColumnError(error) ||
      errMsg.includes('no unique or exclusion constraint') ||
      errMsg.includes('position_check');
    return {
      success: false,
      saved: normalized,
      tableMissing: schemaNeedsUpgrade,
      error: schemaNeedsUpgrade
        ? 'Bảng gced_lecturer_roles cần chạy SQL nâng cấp (thêm cột term_code và chức vụ Programme Head). Đã lưu tạm local — bấm SQL Schema để copy migration.'
        : error.message,
    };
  }

  return {
    success: true,
    saved: {
      ...normalized,
      id: String(data.id),
      updated_at: data.updated_at || nowIso,
    },
  };
}

export async function copyRolesFromTerm(
  sourceTermCode: string,
  targetTermCode: string,
  updatedByEmail?: string
): Promise<{
  copied: number;
  failed: number;
  tableMissing?: boolean;
  savedMap: Record<string, GcedLecturerRoleRecord>;
  error?: string;
}> {
  let sourceRoles: GcedLecturerRoleRecord[] = [];
  if (isSupabaseConfigured()) {
    const { data, error } = await supabase
      .from('gced_lecturer_roles')
      .select('*')
      .eq('term_code', sourceTermCode);
    if (!error && Array.isArray(data) && data.length > 0) {
      sourceRoles = data.map((row: any) => ({
        term_code: targetTermCode,
        lecturer_user: normalizeGcedHandle(row.lecturer_user),
        lecturer_name: row.lecturer_name || null,
        lecturer_email: row.lecturer_email || null,
        position: VALID_POSITIONS.includes(row.position as GcedPositionType)
          ? (row.position as GcedPositionType)
          : 'lecturer',
        require_cod_tutor_hours: Boolean(row.require_cod_tutor_hours),
        min_required_hours: Number(row.min_required_hours) || 0,
        notes: row.notes || '',
      }));
    } else if (error && isMissingTableOrColumnError(error)) {
      return {
        copied: 0,
        failed: 0,
        tableMissing: true,
        savedMap: {},
        error: 'Bảng gced_lecturer_roles chưa có cột term_code. Hãy chạy migration trong SQL Schema.',
      };
    }
  }

  if (sourceRoles.length === 0) {
    const localSrc = Object.values(readLocalRoles(sourceTermCode));
    sourceRoles = localSrc.map((r) => ({ ...r, id: undefined, term_code: targetTermCode }));
  }

  if (sourceRoles.length === 0) {
    return {
      copied: 0,
      failed: 0,
      savedMap: {},
      error: `Kỳ ${sourceTermCode} chưa có chức vụ nào được gán để sao chép.`,
    };
  }

  let copied = 0;
  let failed = 0;
  let tableMissing = false;
  let lastError: string | undefined;
  const savedMap: Record<string, GcedLecturerRoleRecord> = {};

  for (const r of sourceRoles) {
    const res = await upsertGcedLecturerRole(r, updatedByEmail);
    if (res.saved) savedMap[res.saved.lecturer_user] = res.saved;
    if (res.success) copied++;
    else {
      failed++;
      if (res.tableMissing) tableMissing = true;
      lastError = res.error;
    }
  }

  return { copied, failed, tableMissing, savedMap, error: lastError };
}

function downloadCsv(fileName: string, headers: string[], rows: (string | number)[][]): void {
  const esc = (v: unknown) => {
    const s = String(v ?? '');
    if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };
  const csv =
    '\uFEFF' + [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportGcedOverviewCsv(
  rows: GcedLecturerOverviewRow[],
  termCode: string,
  cycle: GcedPayrollCycle
): void {
  downloadCsv(
    `GCED_Lecturers_Admin_Overview_${termCode}_${cycle.start}.csv`,
    [
      'Lecturer Name',
      'Account Handle',
      'Email',
      'Position',
      'Require 8h Quota',
      'Min Required Hours',
      'Classes',
      'Students',
      'COD Approved (h)',
      'COD Pending (h)',
      'Tutoring Approved (h)',
      'Tutoring Pending (h)',
      'Combined Cycle (h)',
      'Teaching Hours Report Gate',
      'Pending Approvals',
      'Student Reports',
      'Class Reports',
      'At-Risk / Support SV',
    ],
    rows.map((r) => [
      r.profile.fullName,
      r.profile.displayHandle,
      r.profile.emailFpt || r.profile.email || '',
      GCED_POSITION_MAP[r.role.position].label,
      r.role.require_cod_tutor_hours ? 'Yes' : 'No',
      r.role.require_cod_tutor_hours ? r.role.min_required_hours : 0,
      r.classes.map((c) => c.className).join(' | '),
      r.totalStudents,
      r.cycleCodApprovedHours,
      r.cycleCodPendingHours,
      r.cycleTutoringApprovedHours,
      r.cycleTutoringPendingHours,
      r.cycleCombinedHours,
      r.role.require_cod_tutor_hours
        ? r.isTeachingReportUnlocked
          ? 'Unlocked'
          : `Locked (missing ${formatHours(r.missingHoursForReport)}h)`
        : 'Open (Exempt)',
      r.totalPending,
      r.studentReportsCount,
      r.classReportsCount,
      r.atRiskStudentsCount,
    ])
  );
}

export function exportGcedApprovalsCsv(
  items: GcedUnifiedApprovalItem[],
  termCode: string
): void {
  downloadCsv(
    `GCED_Approvals_${termCode}.csv`,
    [
      'Type',
      'Status',
      'Term',
      'Lecturer Name',
      'Account',
      'Position',
      'Date',
      'Time',
      'Hours',
      'Class / Room',
      'Summary',
      'Details',
      'Reviewed By',
      'Review Note',
    ],
    items.map((it) => [
      it.kind.toUpperCase(),
      it.status,
      it.term_code,
      it.lecturer_name,
      it.lecturer_user,
      GCED_POSITION_MAP[it.position].label,
      formatDisplayDate(it.target_date),
      it.time_label,
      it.hours || '',
      [it.class_name, it.room_location].filter(Boolean).join(' · '),
      it.summary_title,
      it.details,
      it.reviewed_by || '',
      it.review_note || '',
    ])
  );
}
