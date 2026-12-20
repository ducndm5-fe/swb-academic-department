/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { supabase } from '../lib/supabase';
import {
  AttendanceAbsentRow,
  ClassWeeklyReportRow,
  CodBookingRecord,
  GcedClassInfo,
  GcedLecturerProfile,
  GcedScheduleItem,
  GcedStudentInClass,
  GcedTermOption,
  LecturerAttendanceStudent,
  LogisticsRequestRecord,
  PersonalTeachingReportSummary,
  PersonalTeachingSession,
  StudentWeeklyReportRow,
  TableSyncState,
  TutoringBookingRecord,
} from '../types/gcedPortal';
import { fetchAll } from '../utils/supabaseLoader';
import {
  KNOWN_LECTURER_FALLBACKS,
  SPECIAL_LECTURER_MAPPING,
} from '../utils/lecturerReport/constants';
import { parseSlotText } from '../utils/reschedule/scheduleLoader';
import {
  buildWeeksForClass,
  cleanLecturerHandleToken,
  formatDayOfWeekEn,
  formatDisplayDate,
  formatTermMmmYy,
  getDateRangeForTerm,
  getTermOrder,
  isEgcOrGcsClass,
  isInactiveStudentStatus,
  isMissingTableError,
  isNumericStaffId,
  normalizeHandle,
  toIsoDate,
} from '../utils/gcedPortalHelpers';

const LOCAL_PREFIX = 'gced_lecturers_cache_v1_';

function readLocalCache<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(LOCAL_PREFIX + key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeLocalCache<T>(key: string, value: T): void {
  try {
    localStorage.setItem(LOCAL_PREFIX + key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

function normalizeId(val?: string | null): string {
  return String(val || '').trim().toUpperCase().replace(/\s+/g, '');
}

/**
 * Fetches all lecturers from Supabase `lecturer` table and enriches with
 * all distinct EGC/GCS lecturer handles found in `sched_list`.
 */
export async function loadGcedLecturers(): Promise<GcedLecturerProfile[]> {
  const byHandle = new Map<string, GcedLecturerProfile>();

  // 1. Load from existing `lecturer` table
  try {
    const rows = await fetchAll<any>((from, to) =>
      supabase
        .from('lecturer')
        .select('id, full_name, local_user, email, email_au, email_fpt, major, phone, title, academic_rank, fulltime_parttime')
        .order('id', { ascending: true })
        .range(from, to)
    );

    for (const row of rows) {
      const fptHandle = normalizeHandle(row.email_fpt);
      const emailHandle = normalizeHandle(row.email);
      const auHandle = normalizeHandle(row.email_au);
      const rawLocal = normalizeHandle(row.local_user);

      // Prefer non-numeric email prefix (e.g. 'hantp9' from 'hantp9@fpt.edu.vn') over numeric staff IDs (e.g. '00263182')
      const preferredDisplay =
        (fptHandle && !isNumericStaffId(fptHandle) ? fptHandle : '') ||
        (rawLocal && !isNumericStaffId(rawLocal) ? rawLocal : '') ||
        (emailHandle && !isNumericStaffId(emailHandle) ? emailHandle : '') ||
        (auHandle && !isNumericStaffId(auHandle) ? auHandle : '') ||
        fptHandle ||
        rawLocal ||
        emailHandle ||
        auHandle;

      const aliases = Array.from(
        new Set([preferredDisplay, fptHandle, rawLocal, emailHandle, auHandle].filter(Boolean))
      );
      if (!preferredDisplay) continue;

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
        academicRank: row.academic_rank || undefined,
        phone: row.phone || undefined,
        fulltimeParttime: row.fulltime_parttime || undefined,
        aliases,
        isMatchedInDb: true,
      };

      byHandle.set(preferredDisplay, profile);
    }
  } catch (err) {
    console.warn('Could not load lecturer table:', err);
  }

  // 2. Merge special & fallback mappings
  for (const [handle, spec] of Object.entries(SPECIAL_LECTURER_MAPPING)) {
    const key = normalizeHandle(handle);
    const existing = byHandle.get(key);
    const specFpt = normalizeHandle(spec.emailFpt);
    const displayHandle =
      (specFpt && !isNumericStaffId(specFpt) ? specFpt : '') ||
      (existing?.displayHandle && !isNumericStaffId(existing.displayHandle) ? existing.displayHandle : '') ||
      key;

    byHandle.set(key, {
      ...(existing || { localUser: displayHandle, aliases: [key], isMatchedInDb: true }),
      displayHandle,
      fullName: spec.fullName || existing?.fullName || displayHandle,
      emailFpt: spec.emailFpt || existing?.emailFpt,
      title: spec.title || existing?.title,
      aliases: Array.from(new Set([displayHandle, key, ...(existing?.aliases || [])])),
      isMatchedInDb: true,
    });
  }

  for (const [handle, name] of Object.entries(KNOWN_LECTURER_FALLBACKS)) {
    const key = normalizeHandle(handle);
    if (!byHandle.has(key)) {
      byHandle.set(key, {
        localUser: key,
        displayHandle: key,
        fullName: name,
        aliases: [key],
        isMatchedInDb: false,
      });
    }
  }

  return Array.from(byHandle.values()).sort((a, b) => a.fullName.localeCompare(b.fullName));
}

/**
 * Resolves any stored lecturer handle (including numeric staff IDs like '00263182')
 * to the friendly prefix before '@' of their email_fpt / login email (e.g. 'hantp9').
 */
export function resolveDisplayHandle(
  rawHandle: string | null | undefined,
  lecturers: GcedLecturerProfile[]
): string {
  const norm = normalizeHandle(rawHandle);
  if (!norm) return '';
  const matched = lecturers.find(
    (l) => l.localUser === norm || l.displayHandle === norm || l.aliases.includes(norm)
  );
  if (matched) {
    const fptPrefix = normalizeHandle(matched.emailFpt);
    if (fptPrefix && !isNumericStaffId(fptPrefix)) return fptPrefix;
    if (matched.displayHandle && !isNumericStaffId(matched.displayHandle)) return matched.displayHandle;
    const emailPrefix = normalizeHandle(matched.email);
    if (emailPrefix && !isNumericStaffId(emailPrefix)) return emailPrefix;
    return matched.displayHandle || matched.localUser;
  }
  return cleanLecturerHandleToken(norm) || norm;
}

export function resolveLecturerByEmail(
  lecturers: GcedLecturerProfile[],
  email: string
): GcedLecturerProfile {
  const cleanEmail = (email || '').trim().toLowerCase();
  const handle = normalizeHandle(cleanEmail);

  const matched = lecturers.find(
    (l) =>
      l.localUser === handle ||
      l.displayHandle === handle ||
      l.aliases.includes(handle) ||
      (l.emailFpt && l.emailFpt.toLowerCase() === cleanEmail) ||
      (l.email && l.email.toLowerCase() === cleanEmail) ||
      (l.emailAu && l.emailAu.toLowerCase() === cleanEmail)
  );

  if (matched) {
    const preferredFromLogin = handle && !isNumericStaffId(handle) ? handle : undefined;
    const fptPrefix = normalizeHandle(matched.emailFpt);
    const displayHandle =
      (fptPrefix && !isNumericStaffId(fptPrefix) ? fptPrefix : undefined) ||
      preferredFromLogin ||
      matched.displayHandle ||
      matched.localUser;

    return {
      ...matched,
      displayHandle,
      aliases: Array.from(new Set([displayHandle, matched.localUser, handle, ...(matched.aliases || [])].filter(Boolean))),
    };
  }

  return {
    localUser: handle || 'lecturer',
    displayHandle: handle || 'lecturer',
    fullName:
      SPECIAL_LECTURER_MAPPING[handle]?.fullName ||
      KNOWN_LECTURER_FALLBACKS[handle] ||
      handle ||
      'Lecturer',
    emailFpt: cleanEmail || undefined,
    aliases: handle ? [handle] : [],
    isMatchedInDb: false,
  };
}

/**
 * Discovers all (semester, year) terms formatted as Mmm-YY from `course_list` & `sched_list`,
 * prioritizing terms with EGC/GCS classes, newest first.
 */
export async function loadGcedTerms(): Promise<GcedTermOption[]> {
  const termMap = new Map<string, GcedTermOption>();

  const register = (semester: string, year: number, classCount?: number) => {
    const cleanSem = String(semester || '').trim();
    const yr = Number(year);
    if (!cleanSem || !yr) return;
    const termCode = formatTermMmmYy(cleanSem, yr);
    const existing = termMap.get(termCode);
    if (existing) {
      if (typeof classCount === 'number') {
        existing.classCount = (existing.classCount || 0) + classCount;
      }
      return;
    }
    termMap.set(termCode, {
      termCode,
      semester: cleanSem,
      year: yr,
      termOrder: getTermOrder(cleanSem, yr),
      classCount: classCount ?? 0,
    });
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
      const termCode = formatTermMmmYy(r.semester, Number(r.year));
      if (!termMap.has(termCode)) {
        register(r.semester, Number(r.year), 0);
      }
      if (isEgcOrGcsClass(r.class_name)) {
        if (!seenPerTerm.has(termCode)) seenPerTerm.set(termCode, new Set());
        seenPerTerm.get(termCode)!.add(normalizeId(r.class_name));
      }
    }
    for (const [tc, clsSet] of seenPerTerm.entries()) {
      const opt = termMap.get(tc);
      if (opt) opt.classCount = clsSet.size;
    }
  } catch (err) {
    console.warn('Could not load terms from course_list:', err);
  }

  // Fallback probe on sched_list if course_list was empty
  if (termMap.size === 0) {
    try {
      const { data } = await supabase
        .from('sched_list')
        .select('semester, year, class')
        .limit(1000);
      for (const r of data || []) {
        register(r.semester, Number(r.year), isEgcOrGcsClass(r.class) ? 1 : 0);
      }
    } catch {
      // ignore
    }
  }

  // Ensure current academic fallback exists if DB has no terms
  if (termMap.size === 0) {
    register('Fall', 2026, 0);
  }

  return Array.from(termMap.values()).sort((a, b) => b.termOrder - a.termOrder);
}

/**
 * Returns distinct EGC/GCS lecturer handles found in `sched_list` for a term
 * (used for admin/unmatched account preview switcher).
 */
export async function loadActiveEgcLecturerHandles(
  term: GcedTermOption,
  allLecturers: GcedLecturerProfile[]
): Promise<GcedLecturerProfile[]> {
  try {
    const rows = await fetchAll<any>((from, to) =>
      supabase
        .from('sched_list')
        .select('class, lecturer1, lecturer2')
        .eq('semester', term.semester)
        .eq('year', term.year)
        .order('id', { ascending: true })
        .range(from, to)
    );

    const handleSet = new Set<string>();
    for (const r of rows) {
      if (!isEgcOrGcsClass(r.class)) continue;
      const h1 = normalizeHandle(r.lecturer1);
      const h2 = normalizeHandle(r.lecturer2);
      if (h1) handleSet.add(h1);
      if (h2) handleSet.add(h2);
    }

    const result: GcedLecturerProfile[] = [];
    for (const h of Array.from(handleSet).sort()) {
      const found = allLecturers.find(
        (l) => l.localUser === h || l.aliases.includes(h)
      );
      if (found) {
        result.push(found);
      } else {
        result.push({
          localUser: h,
          fullName: SPECIAL_LECTURER_MAPPING[h]?.fullName || KNOWN_LECTURER_FALLBACKS[h] || h,
          emailFpt: `${h}@fpt.edu.vn`,
          aliases: [h],
          isMatchedInDb: false,
        });
      }
    }
    return result.sort((a, b) => a.fullName.localeCompare(b.fullName));
  } catch (err) {
    console.warn('Could not load active EGC/GCS handles:', err);
    return [];
  }
}

/**
 * Loads all EGC/GCS classes taught by the active lecturer in the selected term,
 * auto-mapped from `sched_list`, `course_list`, and `std_list`.
 */
export async function loadLecturerClassesData(
  term: GcedTermOption,
  lecturer: GcedLecturerProfile,
  allLecturers: GcedLecturerProfile[] = []
): Promise<{ classes: GcedClassInfo[]; allTermSessions: GcedScheduleItem[] }> {
  const aliasSet = new Set(
    [lecturer.localUser, lecturer.displayHandle, ...(lecturer.aliases || [])]
      .map(normalizeHandle)
      .filter(Boolean)
  );

  const [rawScheds, rawCourses, rawStudents] = await Promise.all([
    fetchAll<any>((from, to) =>
      supabase
        .from('sched_list')
        .select('id, semester, year, half, class, lec_sequence, desc, date, slot, lecturer1, lecturer2, room')
        .eq('semester', term.semester)
        .eq('year', term.year)
        .order('date', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to)
    ),
    fetchAll<any>((from, to) =>
      supabase
        .from('course_list')
        .select('id, half, class_name, subject_code, subject_name, block, slot, lecturers, start_day, end_day')
        .eq('semester', term.semester)
        .eq('year', term.year)
        .order('id', { ascending: true })
        .range(from, to)
    ),
    fetchAll<any>((from, to) =>
      supabase
        .from('std_list')
        .select('id, half, class, user, std_id_vn, name, status, joint_date')
        .eq('semester', term.semester)
        .eq('year', term.year)
        .order('id', { ascending: true })
        .range(from, to)
    ),
  ]);

  const allTermSessions: GcedScheduleItem[] = rawScheds.map((row) => ({
    id: String(row.id),
    className: String(row.class || '').trim(),
    date: toIsoDate(row.date),
    slot: String(row.slot || '').trim(),
    room: String(row.room || '').trim(),
    lecturer1: normalizeHandle(row.lecturer1),
    lecturer2: normalizeHandle(row.lecturer2) || undefined,
    lecSequence: row.lec_sequence != null ? String(row.lec_sequence).trim() : undefined,
    desc: row.desc ? String(row.desc).trim() : undefined,
    half: String(row.half || '').trim(),
  }));

  // Index courses by normalized class name
  const courseByClass = new Map<string, any>();
  for (const c of rawCourses) {
    const norm = normalizeId(c.class_name);
    if (norm && !courseByClass.has(norm)) {
      courseByClass.set(norm, c);
    }
  }

  // Filter EGC/GCS classes where this lecturer appears in sched_list OR course_list.lecturers
  const matchedNormClasses = new Set<string>();
  const rawClassNameByNorm = new Map<string, string>();
  const sessionsByClass = new Map<string, GcedScheduleItem[]>();
  const coLecturersByClass = new Map<string, Set<string>>();

  for (const s of allTermSessions) {
    if (!isEgcOrGcsClass(s.className)) continue;
    const norm = normalizeId(s.className);
    if (!norm) continue;

    if (!sessionsByClass.has(norm)) sessionsByClass.set(norm, []);
    sessionsByClass.get(norm)!.push(s);

    if (!rawClassNameByNorm.has(norm)) rawClassNameByNorm.set(norm, s.className);

    if (!coLecturersByClass.has(norm)) coLecturersByClass.set(norm, new Set());
    const clean1 = cleanLecturerHandleToken(s.lecturer1);
    const clean2 = cleanLecturerHandleToken(s.lecturer2);
    if (clean1) coLecturersByClass.get(norm)!.add(resolveDisplayHandle(clean1, allLecturers));
    if (clean2) coLecturersByClass.get(norm)!.add(resolveDisplayHandle(clean2, allLecturers));

    if (
      aliasSet.has(s.lecturer1) ||
      (clean1 && aliasSet.has(clean1)) ||
      (s.lecturer2 && aliasSet.has(s.lecturer2)) ||
      (clean2 && aliasSet.has(clean2))
    ) {
      matchedNormClasses.add(norm);
    }
  }

  // Also check course_list.lecturers fallback
  for (const c of rawCourses) {
    const cls = String(c.class_name || '').trim();
    if (!isEgcOrGcsClass(cls)) continue;
    const norm = normalizeId(cls);
    const tokens = String(c.lecturers || '')
      .split(/[,;/\s]+/)
      .map(cleanLecturerHandleToken)
      .filter(Boolean);
    if (tokens.some((t) => aliasSet.has(t))) {
      matchedNormClasses.add(norm);
      if (!rawClassNameByNorm.has(norm)) rawClassNameByNorm.set(norm, cls);
      if (!coLecturersByClass.has(norm)) coLecturersByClass.set(norm, new Set());
      tokens.forEach((t) => coLecturersByClass.get(norm)!.add(resolveDisplayHandle(t, allLecturers)));
    }
  }

  // Group enrolled active students by class
  const studentsByClass = new Map<string, Map<string, GcedStudentInClass>>();
  for (const st of rawStudents) {
    const norm = normalizeId(st.class);
    if (!matchedNormClasses.has(norm)) continue;
    if (isInactiveStudentStatus(st.status)) continue;

    const code = String(st.std_id_vn || '').trim().toUpperCase();
    const login = String(st.user || '').trim().toLowerCase();
    const key = code || login.toUpperCase();
    if (!key) continue;

    if (!studentsByClass.has(norm)) studentsByClass.set(norm, new Map());
    const map = studentsByClass.get(norm)!;
    if (!map.has(key)) {
      map.set(key, {
        studentKey: key,
        studentCode: code || '—',
        studentLogin: login,
        fullName: String(st.name || '').trim() || code || login,
        status: String(st.status || 'Active').trim(),
        jointDate: toIsoDate(st.joint_date) || undefined,
      });
    }
  }

  const classes: GcedClassInfo[] = Array.from(matchedNormClasses)
    .map((norm) => {
      const course = courseByClass.get(norm);
      const className = course?.class_name || rawClassNameByNorm.get(norm) || norm;
      const sessions = (sessionsByClass.get(norm) || []).sort((a, b) =>
        a.date.localeCompare(b.date)
      );
      const students = Array.from(studentsByClass.get(norm)?.values() || []).sort((a, b) =>
        a.fullName.localeCompare(b.fullName)
      );
      const startDay = course?.start_day ? toIsoDate(course.start_day) : sessions[0]?.date;
      const endDay = course?.end_day
        ? toIsoDate(course.end_day)
        : sessions[sessions.length - 1]?.date;

      const subjectCode =
        String(course?.subject_code || '').trim().toUpperCase() ||
        (className.match(/^([A-Za-z]{3}\d{3,5})/)?.[1]?.toUpperCase() ?? className);

      return {
        className,
        subjectCode,
        subjectName: String(course?.subject_name || '').trim() || subjectCode,
        half: String(course?.half || sessions[0]?.half || 'Full Term').trim(),
        block: course?.block ? String(course.block).trim() : undefined,
        slot: course?.slot ? String(course.slot).trim() : undefined,
        lecturersRaw: course?.lecturers ? String(course.lecturers).trim() : undefined,
        coLecturerHandles: Array.from(coLecturersByClass.get(norm) || []).sort(),
        startDay: startDay || undefined,
        endDay: endDay || undefined,
        students,
        sessions,
        weeks: buildWeeksForClass(sessions, startDay || undefined, endDay || undefined),
      };
    })
    .sort((a, b) => a.className.localeCompare(b.className));

  return { classes, allTermSessions };
}

/**
 * Loads attendance review strictly scoped to the lecturer's EGC/GCS classes in the selected term.
 */
export async function loadLecturerAttendance(
  term: GcedTermOption,
  classes: GcedClassInfo[]
): Promise<LecturerAttendanceStudent[]> {
  if (classes.length === 0) return [];

  const classMap = new Map<string, GcedClassInfo>();
  const rawNames = classes.map((c) => c.className);
  for (const c of classes) {
    classMap.set(normalizeId(c.className), c);
  }

  // Index sessions per class|date
  const schedByClassDate = new Map<string, GcedScheduleItem[]>();
  for (const c of classes) {
    const norm = normalizeId(c.className);
    for (const s of c.sessions) {
      if (!s.date) continue;
      const key = `${norm}|${s.date}`;
      if (!schedByClassDate.has(key)) schedByClassDate.set(key, []);
      schedByClassDate.get(key)!.push(s);
    }
  }

  const rawRows = await fetchAll<any>((from, to) =>
    supabase
      .from('attendance')
      .select('id, class, user, std_id_vn, name, attendance_date, status, note, half')
      .eq('semester', term.semester)
      .eq('year', term.year)
      .in('class', rawNames)
      .order('id', { ascending: true })
      .range(from, to)
  );

  const classify = (raw: any): 'absent' | 'present' | 'future' => {
    const s = String(raw ?? '').trim().toLowerCase();
    if (!s || s === '--' || s === '-' || s === 'null' || s.includes('future') || s.includes('not yet') || s.includes('pending')) {
      return 'future';
    }
    if (s === 'a' || s === 'absent' || s === '0' || s.startsWith('absent') || s.includes('vắng') || s.includes('vang')) {
      return 'absent';
    }
    if (s === 'p' || s === 'present' || s === '1' || s.startsWith('present') || s.includes('attended') || s.includes('late') || s.includes('có mặt')) {
      return 'present';
    }
    return 'future';
  };

  interface Bucket {
    studentCode: string;
    studentLogin: string;
    fullName: string;
    classInfo: GcedClassInfo;
    absentCount: number;
    presentCount: number;
    futureCount: number;
    absentRows: { id: string; isoDate: string; status: string; note?: string }[];
  }

  const buckets = new Map<string, Bucket>();

  for (const row of rawRows) {
    const normClass = normalizeId(row.class);
    const cls = classMap.get(normClass);
    if (!cls) continue;

    const code = String(row.std_id_vn || '').trim().toUpperCase();
    const login = String(row.user || '').trim().toLowerCase();
    const key = `${code || login}|${normClass}`;
    if (!code && !login) continue;

    let b = buckets.get(key);
    if (!b) {
      b = {
        studentCode: code || '—',
        studentLogin: login,
        fullName:
          row.name && String(row.name).trim().toLowerCase() !== 'null'
            ? String(row.name).trim()
            : code || login,
        classInfo: cls,
        absentCount: 0,
        presentCount: 0,
        futureCount: 0,
        absentRows: [],
      };
      buckets.set(key, b);
    }

    const kind = classify(row.status);
    if (kind === 'absent') {
      b.absentCount++;
      b.absentRows.push({
        id: String(row.id),
        isoDate: toIsoDate(row.attendance_date),
        status: String(row.status || 'Absent').trim(),
        note:
          row.note && String(row.note).trim().toLowerCase() !== 'null'
            ? String(row.note).trim()
            : undefined,
      });
    } else if (kind === 'present') {
      b.presentCount++;
    } else {
      b.futureCount++;
    }
  }

  const results: LecturerAttendanceStudent[] = [];

  for (const [key, b] of buckets.entries()) {
    const normClass = normalizeId(b.classInfo.className);
    const takenCount = b.absentCount + b.presentCount;
    const totalSessions = Math.max(takenCount + b.futureCount, b.classInfo.sessions.length, takenCount);
    const pctTotal = totalSessions > 0 ? (b.absentCount / totalSessions) * 100 : 0;
    const pctTaken = takenCount > 0 ? (b.absentCount / takenCount) * 100 : 0;

    const dateCounter = new Map<string, number>();
    const absentSessions: AttendanceAbsentRow[] = b.absentRows
      .sort((x, y) => x.isoDate.localeCompare(y.isoDate))
      .map((ar) => {
        const idx = dateCounter.get(ar.isoDate) || 0;
        dateCounter.set(ar.isoDate, idx + 1);
        const matches = schedByClassDate.get(`${normClass}|${ar.isoDate}`) || [];
        const matched = matches[idx % Math.max(matches.length, 1)];
        const parsed = matched ? parseSlotText(matched.slot) : null;
        const slotLabel =
          parsed && parsed.slotIds.length > 0
            ? parsed.slotIds.length === 1
              ? `Slot ${parsed.slotIds[0]}`
              : `Slot ${parsed.slotIds[0]}–${parsed.slotIds[parsed.slotIds.length - 1]}`
            : matched?.slot || '—';

        return {
          id: ar.id,
          date: ar.isoDate,
          dateDisplay: formatDisplayDate(ar.isoDate),
          dayOfWeek: formatDayOfWeekEn(ar.isoDate),
          slotLabel,
          room: matched?.room || undefined,
          sessionTitle:
            matched?.lecSequence && matched?.desc
              ? `Session ${matched.lecSequence} · ${matched.desc}`
              : matched?.desc || undefined,
          status: ar.status,
          note: ar.note,
        };
      });

    results.push({
      id: key,
      studentCode: b.studentCode,
      studentLogin: b.studentLogin,
      fullName: b.fullName,
      className: b.classInfo.className,
      subjectCode: b.classInfo.subjectCode,
      subjectName: b.classInfo.subjectName,
      half: b.classInfo.half,
      absentCount: b.absentCount,
      presentCount: b.presentCount,
      futureCount: b.futureCount,
      takenCount,
      totalSessions,
      pctTotal,
      pctTaken,
      absentSessions,
    });
  }

  return results.sort((a, b) => {
    if (b.pctTotal !== a.pctTotal) return b.pctTotal - a.pctTotal;
    return a.fullName.localeCompare(b.fullName);
  });
}

/**
 * Loads READ-ONLY personal teaching hours confirmation strictly for the active lecturer.
 * Reads saved `teaching_reports` + `teaching_report_sessions` first, or falls back to
 * live database calculation from `sched_list` + `teaching_adjustments` + `teaching_deductions` + `teaching_manual_sessions`.
 */
export async function loadPersonalTeachingReports(
  term: GcedTermOption,
  lecturer: GcedLecturerProfile
): Promise<PersonalTeachingReportSummary[]> {
  const aliases = Array.from(
    new Set([lecturer.localUser, ...(lecturer.aliases || [])].map(normalizeHandle).filter(Boolean))
  );
  if (aliases.length === 0) return [];

  const summaries: PersonalTeachingReportSummary[] = [];

  // 1. Check saved official teaching reports for this lecturer
  try {
    const { data: reports } = await supabase
      .from('teaching_reports')
      .select('id, name, semester, year, from_date, to_date, status, created_at')
      .eq('semester', term.semester)
      .eq('year', term.year)
      .order('from_date', { ascending: false });

    if (reports && reports.length > 0) {
      const reportIds = reports.map((r) => r.id);
      const { data: sessions } = await supabase
        .from('teaching_report_sessions')
        .select('*')
        .in('report_id', reportIds)
        .in('lecturer_local_user', aliases)
        .order('session_date', { ascending: true });

      const byReport = new Map<string, any[]>();
      for (const s of sessions || []) {
        if (!byReport.has(s.report_id)) byReport.set(s.report_id, []);
        byReport.get(s.report_id)!.push(s);
      }

      for (const r of reports) {
        const myRows = byReport.get(r.id);
        if (!myRows || myRows.length === 0) continue;

        const mapped: PersonalTeachingSession[] = myRows
          .filter((s) => !s.is_excluded)
          .map((s) => ({
            id: String(s.id),
            date: toIsoDate(s.session_date),
            dateDisplay: formatDisplayDate(toIsoDate(s.session_date)),
            className: String(s.class_name || ''),
            slots: Array.isArray(s.slots) ? s.slots : [],
            officialHours: Number(s.official_hours) || 0,
            overtimeHours: Number(s.overtime_hours) || 0,
            note: String(s.note || ''),
            isManual: Boolean(s.is_manual),
            isExcluded: Boolean(s.is_excluded),
          }));

        const officialHours = mapped.reduce((sum, s) => sum + s.officialHours, 0);
        const overtimeHours = mapped.reduce((sum, s) => sum + s.overtimeHours, 0);

        summaries.push({
          sourceType: 'official_report',
          reportId: String(r.id),
          reportName: String(r.name || `Teaching Hours Statement ${term.termCode}`),
          reportStatus: String(r.status || 'draft'),
          fromDate: toIsoDate(r.from_date),
          toDate: toIsoDate(r.to_date),
          semester: r.semester,
          year: r.year,
          officialHours,
          overtimeHours,
          totalHours: officialHours + overtimeHours,
          sessions: mapped,
        });
      }
    }
  } catch (err) {
    console.warn('Could not load saved teaching_reports:', err);
  }

  // 2. If no official saved report exists for this lecturer in this term, build live read-only view from database
  if (summaries.length === 0) {
    try {
      const { fromDate, toDate } = getDateRangeForTerm(term.semester, term.year);
      const [scheds, adjustmentsRes, deductionsRes, manualRes] = await Promise.all([
        fetchAll<any>((from, to) =>
          supabase
            .from('sched_list')
            .select('id, class, date, slot, lecturer1, lecturer2')
            .eq('semester', term.semester)
            .eq('year', term.year)
            .order('date', { ascending: true })
            .range(from, to)
        ),
        supabase.from('teaching_adjustments').select('*').in('lecturer_local_user', aliases),
        supabase.from('teaching_deductions').select('*').in('lecturer_local_user', aliases),
        supabase
          .from('teaching_manual_sessions')
          .select('*')
          .in('lecturer_local_user', aliases)
          .eq('is_deleted', false)
          .gte('session_date', fromDate)
          .lte('session_date', toDate),
      ]);

      const aliasSet = new Set(aliases);
      const adjMap = new Map<string, any>();
      for (const a of adjustmentsRes.data || []) {
        adjMap.set(`${toIsoDate(a.session_date)}::${String(a.class_name).trim()}`, a);
      }
      const dedSet = new Set<string>();
      for (const d of deductionsRes.data || []) {
        dedSet.add(`${toIsoDate(d.session_date)}::${String(d.class_name).trim()}`);
      }

      const grouped = new Map<string, { date: string; className: string; slots: string[] }>();
      for (const row of scheds) {
        const l1 = normalizeHandle(row.lecturer1);
        const l2 = normalizeHandle(row.lecturer2);
        if (!aliasSet.has(l1) && !aliasSet.has(l2)) continue;
        const dIso = toIsoDate(row.date);
        const cls = String(row.class || '').trim();
        const k = `${dIso}::${cls}`;
        if (!grouped.has(k)) {
          grouped.set(k, { date: dIso, className: cls, slots: [] });
        }
        const slotStr = String(row.slot || '').trim();
        if (slotStr && !grouped.get(k)!.slots.includes(slotStr)) {
          grouped.get(k)!.slots.push(slotStr);
        }
      }

      const sessions: PersonalTeachingSession[] = [];
      for (const [k, g] of grouped.entries()) {
        if (dedSet.has(k)) continue;
        const adj = adjMap.get(k);
        sessions.push({
          id: `live_${k}`,
          date: g.date,
          dateDisplay: formatDisplayDate(g.date),
          className: g.className,
          slots: g.slots,
          officialHours: g.slots.length,
          overtimeHours: adj ? Number(adj.overtime_hours) || 0 : 0,
          note: adj?.note ? String(adj.note) : '',
          isManual: false,
          isExcluded: false,
        });
      }

      for (const m of manualRes.data || []) {
        const dIso = toIsoDate(m.session_date);
        sessions.push({
          id: `manual_${m.id}`,
          date: dIso,
          dateDisplay: formatDisplayDate(dIso),
          className: String(m.class_name || 'GENERAL'),
          slots: Array.isArray(m.slots) ? m.slots : ['COD'],
          officialHours: 0,
          overtimeHours: Number(m.overtime_hours) || 0,
          note: String(m.note || ''),
          isManual: true,
          isExcluded: false,
        });
      }

      sessions.sort((a, b) => a.date.localeCompare(b.date));

      if (sessions.length > 0) {
        const officialHours = sessions.reduce((s, r) => s + r.officialHours, 0);
        const overtimeHours = sessions.reduce((s, r) => s + r.overtimeHours, 0);
        summaries.push({
          sourceType: 'live_database',
          reportName: `Live Timetable & COD Summary (${term.termCode})`,
          reportStatus: 'live',
          fromDate: sessions[0].date || fromDate,
          toDate: sessions[sessions.length - 1].date || toDate,
          semester: term.semester,
          year: term.year,
          officialHours,
          overtimeHours,
          totalHours: officialHours + overtimeHours,
          sessions,
        });
      }
    } catch (err) {
      console.warn('Could not build live teaching hours view:', err);
    }
  }

  return summaries;
}

/**
 * Checks whether the 5 new GCED tables exist in Supabase.
 */
export async function probeGcedTables(): Promise<TableSyncState> {
  const probe = async (table: string): Promise<boolean> => {
    try {
      const { error } = await supabase.from(table).select('id').limit(1);
      if (error && isMissingTableError(error)) return false;
      return !error || !isMissingTableError(error);
    } catch {
      return false;
    }
  };

  const [
    studentWeeklyReports,
    classWeeklyReports,
    tutoringBookings,
    codBookings,
    logisticsRequests,
  ] = await Promise.all([
    probe('gced_student_weekly_reports'),
    probe('gced_class_weekly_reports'),
    probe('gced_tutoring_bookings'),
    probe('gced_cod_bookings'),
    probe('gced_logistics_requests'),
  ]);

  return {
    studentWeeklyReports,
    classWeeklyReports,
    tutoringBookings,
    codBookings,
    logisticsRequests,
  };
}

// ============================================================================
// 1. Student Performance Weekly Reports
// ============================================================================
export async function fetchStudentWeeklyReports(
  termCode: string,
  className: string
): Promise<{ rows: StudentWeeklyReportRow[]; tableMissing: boolean }> {
  const cacheKey = `swr_${termCode}_${normalizeId(className)}`;
  try {
    const { data, error } = await supabase
      .from('gced_student_weekly_reports')
      .select('*')
      .eq('term_code', termCode)
      .eq('class_name', className);

    if (error) {
      if (isMissingTableError(error)) {
        return { rows: readLocalCache(cacheKey, []), tableMissing: true };
      }
      throw error;
    }

    const rows = (data || []) as StudentWeeklyReportRow[];
    writeLocalCache(cacheKey, rows);
    return { rows, tableMissing: false };
  } catch {
    return { rows: readLocalCache(cacheKey, []), tableMissing: true };
  }
}

export async function upsertStudentWeeklyReports(
  termCode: string,
  className: string,
  payload: StudentWeeklyReportRow[]
): Promise<{ success: boolean; savedLocally: boolean; tableMissing: boolean; error?: string }> {
  const cacheKey = `swr_${termCode}_${normalizeId(className)}`;
  if (payload.length === 0) return { success: true, savedLocally: false, tableMissing: false };

  // Merge into local cache immediately so no work is lost
  const existing = readLocalCache<StudentWeeklyReportRow[]>(cacheKey, []);
  const map = new Map<string, StudentWeeklyReportRow>();
  for (const r of existing) {
    map.set(`${r.week_number}::${r.student_key}::${r.lecturer_user}`, r);
  }
  for (const r of payload) {
    map.set(`${r.week_number}::${r.student_key}::${r.lecturer_user}`, {
      ...r,
      updated_at: new Date().toISOString(),
    });
  }
  writeLocalCache(cacheKey, Array.from(map.values()));

  try {
    const cleanRows = payload.map((r) => ({
      term_code: r.term_code,
      semester: r.semester,
      year: r.year,
      half: r.half || '',
      class_name: r.class_name,
      week_number: r.week_number,
      week_start: r.week_start || null,
      week_end: r.week_end || null,
      student_key: r.student_key,
      student_code: r.student_code || null,
      student_name: r.student_name || null,
      lecturer_user: r.lecturer_user,
      lecturer_name: r.lecturer_name || null,
      rating: r.rating || '',
      comment: r.comment || '',
    }));

    const { error } = await supabase
      .from('gced_student_weekly_reports')
      .upsert(cleanRows, {
        onConflict: 'term_code,class_name,week_number,student_key,lecturer_user',
      });

    if (error) {
      if (isMissingTableError(error)) {
        return { success: true, savedLocally: true, tableMissing: true };
      }
      return { success: false, savedLocally: true, tableMissing: false, error: error.message };
    }
    return { success: true, savedLocally: false, tableMissing: false };
  } catch (err: any) {
    return { success: false, savedLocally: true, tableMissing: false, error: err?.message };
  }
}

// ============================================================================
// 2. Class Performance Weekly Reports
// ============================================================================
export async function fetchClassWeeklyReports(
  termCode: string,
  className: string
): Promise<{ rows: ClassWeeklyReportRow[]; tableMissing: boolean }> {
  const cacheKey = `cwr_${termCode}_${normalizeId(className)}`;
  try {
    const { data, error } = await supabase
      .from('gced_class_weekly_reports')
      .select('*')
      .eq('term_code', termCode)
      .eq('class_name', className);

    if (error) {
      if (isMissingTableError(error)) {
        return { rows: readLocalCache(cacheKey, []), tableMissing: true };
      }
      throw error;
    }

    const rows = (data || []) as ClassWeeklyReportRow[];
    writeLocalCache(cacheKey, rows);
    return { rows, tableMissing: false };
  } catch {
    return { rows: readLocalCache(cacheKey, []), tableMissing: true };
  }
}

export async function upsertClassWeeklyReports(
  termCode: string,
  className: string,
  payload: ClassWeeklyReportRow[]
): Promise<{ success: boolean; savedLocally: boolean; tableMissing: boolean; error?: string }> {
  const cacheKey = `cwr_${termCode}_${normalizeId(className)}`;
  if (payload.length === 0) return { success: true, savedLocally: false, tableMissing: false };

  const existing = readLocalCache<ClassWeeklyReportRow[]>(cacheKey, []);
  const map = new Map<string, ClassWeeklyReportRow>();
  for (const r of existing) {
    map.set(`${r.week_number}::${r.lecturer_user}`, r);
  }
  for (const r of payload) {
    map.set(`${r.week_number}::${r.lecturer_user}`, {
      ...r,
      updated_at: new Date().toISOString(),
    });
  }
  writeLocalCache(cacheKey, Array.from(map.values()));

  try {
    const cleanRows = payload.map((r) => ({
      term_code: r.term_code,
      semester: r.semester,
      year: r.year,
      half: r.half || '',
      class_name: r.class_name,
      week_number: r.week_number,
      week_start: r.week_start || null,
      week_end: r.week_end || null,
      lecturer_user: r.lecturer_user,
      lecturer_name: r.lecturer_name || null,
      overall_status: r.overall_status || '',
      comment: r.comment || '',
    }));

    const { error } = await supabase
      .from('gced_class_weekly_reports')
      .upsert(cleanRows, {
        onConflict: 'term_code,class_name,week_number,lecturer_user',
      });

    if (error) {
      if (isMissingTableError(error)) {
        return { success: true, savedLocally: true, tableMissing: true };
      }
      return { success: false, savedLocally: true, tableMissing: false, error: error.message };
    }
    return { success: true, savedLocally: false, tableMissing: false };
  } catch (err: any) {
    return { success: false, savedLocally: true, tableMissing: false, error: err?.message };
  }
}

// ============================================================================
// 3. Tutoring Bookings
// ============================================================================
export async function fetchTutoringBookings(
  lecturerUser: string | string[],
  termCode?: string
): Promise<{ rows: TutoringBookingRecord[]; tableMissing: boolean }> {
  const handles = Array.from(
    new Set(
      (Array.isArray(lecturerUser) ? lecturerUser : [lecturerUser])
        .map(normalizeHandle)
        .filter(Boolean)
    )
  );
  const cacheKey = `tutoring_${handles[0] || 'lecturer'}`;
  try {
    let query = supabase
      .from('gced_tutoring_bookings')
      .select('*')
      .in('lecturer_user', handles)
      .order('booking_date', { ascending: false })
      .order('created_at', { ascending: false });

    if (termCode) query = query.eq('term_code', termCode);

    const { data, error } = await query;
    if (error) {
      if (isMissingTableError(error)) {
        const all = readLocalCache<TutoringBookingRecord[]>(cacheKey, []);
        return {
          rows: termCode ? all.filter((r) => r.term_code === termCode) : all,
          tableMissing: true,
        };
      }
      throw error;
    }

    const rows = (data || []) as TutoringBookingRecord[];
    if (!termCode) writeLocalCache(cacheKey, rows);
    return { rows, tableMissing: false };
  } catch {
    const all = readLocalCache<TutoringBookingRecord[]>(cacheKey, []);
    return {
      rows: termCode ? all.filter((r) => r.term_code === termCode) : all,
      tableMissing: true,
    };
  }
}

export async function saveTutoringBooking(
  record: TutoringBookingRecord
): Promise<{ success: boolean; row?: TutoringBookingRecord; tableMissing: boolean; error?: string }> {
  const cacheKey = `tutoring_${normalizeHandle(record.lecturer_user)}`;
  const now = new Date().toISOString();
  const payload = {
    ...record,
    lecturer_user: normalizeHandle(record.lecturer_user),
    submitted_at: record.status === 'pending_approval' ? now : record.submitted_at || null,
    updated_at: now,
  };

  try {
    const dbPayload = {
      term_code: payload.term_code,
      semester: payload.semester,
      year: payload.year,
      lecturer_user: payload.lecturer_user,
      lecturer_name: payload.lecturer_name || null,
      lecturer_email: payload.lecturer_email || null,
      booking_date: payload.booking_date,
      time_from: payload.time_from,
      time_to: payload.time_to,
      total_hours: payload.total_hours,
      room_location: payload.room_location,
      scope_type: payload.scope_type,
      class_name: payload.class_name,
      selected_students: payload.selected_students || [],
      topic: payload.topic,
      notes: payload.notes || '',
      status: payload.status,
      submitted_at: payload.submitted_at,
    };

    const res = record.id && !record.id.startsWith('local_')
      ? await supabase
          .from('gced_tutoring_bookings')
          .update(dbPayload)
          .eq('id', record.id)
          .eq('status', 'draft')
          .select('*')
          .single()
      : await supabase.from('gced_tutoring_bookings').insert([dbPayload]).select('*').single();

    if (res.error) {
      if (isMissingTableError(res.error)) {
        const localRow: TutoringBookingRecord = {
          ...payload,
          id: record.id || `local_${Date.now()}`,
          created_at: record.created_at || now,
        };
        const existing = readLocalCache<TutoringBookingRecord[]>(cacheKey, []);
        const next = [localRow, ...existing.filter((x) => x.id !== localRow.id)];
        writeLocalCache(cacheKey, next);
        return { success: true, row: localRow, tableMissing: true };
      }
      return { success: false, tableMissing: false, error: res.error.message };
    }

    return { success: true, row: res.data as TutoringBookingRecord, tableMissing: false };
  } catch (err: any) {
    return { success: false, tableMissing: false, error: err?.message };
  }
}

export async function deleteTutoringDraft(
  lecturerUser: string,
  id: string
): Promise<{ success: boolean; error?: string }> {
  const cacheKey = `tutoring_${normalizeHandle(lecturerUser)}`;
  if (id.startsWith('local_')) {
    const existing = readLocalCache<TutoringBookingRecord[]>(cacheKey, []);
    writeLocalCache(
      cacheKey,
      existing.filter((x) => !(x.id === id && x.status === 'draft'))
    );
    return { success: true };
  }
  const { error } = await supabase
    .from('gced_tutoring_bookings')
    .delete()
    .eq('id', id)
    .eq('status', 'draft');
  if (error) return { success: false, error: error.message };
  return { success: true };
}

// ============================================================================
// 4. COD Bookings
// ============================================================================
export async function fetchCodBookings(
  lecturerUser: string | string[],
  termCode?: string
): Promise<{ rows: CodBookingRecord[]; tableMissing: boolean }> {
  const handles = Array.from(
    new Set(
      (Array.isArray(lecturerUser) ? lecturerUser : [lecturerUser])
        .map(normalizeHandle)
        .filter(Boolean)
    )
  );
  const cacheKey = `cod_${handles[0] || 'lecturer'}`;
  try {
    let query = supabase
      .from('gced_cod_bookings')
      .select('*')
      .in('lecturer_user', handles)
      .order('booking_date', { ascending: false })
      .order('created_at', { ascending: false });

    if (termCode) query = query.eq('term_code', termCode);

    const { data, error } = await query;
    if (error) {
      if (isMissingTableError(error)) {
        const all = readLocalCache<CodBookingRecord[]>(cacheKey, []);
        return {
          rows: termCode ? all.filter((r) => r.term_code === termCode) : all,
          tableMissing: true,
        };
      }
      throw error;
    }

    const rows = (data || []) as CodBookingRecord[];
    if (!termCode) writeLocalCache(cacheKey, rows);
    return { rows, tableMissing: false };
  } catch {
    const all = readLocalCache<CodBookingRecord[]>(cacheKey, []);
    return {
      rows: termCode ? all.filter((r) => r.term_code === termCode) : all,
      tableMissing: true,
    };
  }
}

export async function saveCodBooking(
  record: CodBookingRecord
): Promise<{ success: boolean; row?: CodBookingRecord; tableMissing: boolean; error?: string }> {
  const cacheKey = `cod_${normalizeHandle(record.lecturer_user)}`;
  const now = new Date().toISOString();
  const payload = {
    ...record,
    lecturer_user: normalizeHandle(record.lecturer_user),
    submitted_at: record.status === 'pending_approval' ? now : record.submitted_at || null,
    updated_at: now,
  };

  try {
    const dbPayload = {
      term_code: payload.term_code,
      semester: payload.semester,
      year: payload.year,
      lecturer_user: payload.lecturer_user,
      lecturer_name: payload.lecturer_name || null,
      lecturer_email: payload.lecturer_email || null,
      booking_date: payload.booking_date,
      time_from: payload.time_from,
      time_to: payload.time_to,
      total_hours: payload.total_hours,
      room_location: payload.room_location,
      details: payload.details,
      status: payload.status,
      submitted_at: payload.submitted_at,
    };

    const res = record.id && !record.id.startsWith('local_')
      ? await supabase
          .from('gced_cod_bookings')
          .update(dbPayload)
          .eq('id', record.id)
          .eq('status', 'draft')
          .select('*')
          .single()
      : await supabase.from('gced_cod_bookings').insert([dbPayload]).select('*').single();

    if (res.error) {
      if (isMissingTableError(res.error)) {
        const localRow: CodBookingRecord = {
          ...payload,
          id: record.id || `local_${Date.now()}`,
          created_at: record.created_at || now,
        };
        const existing = readLocalCache<CodBookingRecord[]>(cacheKey, []);
        const next = [localRow, ...existing.filter((x) => x.id !== localRow.id)];
        writeLocalCache(cacheKey, next);
        return { success: true, row: localRow, tableMissing: true };
      }
      return { success: false, tableMissing: false, error: res.error.message };
    }

    return { success: true, row: res.data as CodBookingRecord, tableMissing: false };
  } catch (err: any) {
    return { success: false, tableMissing: false, error: err?.message };
  }
}

export async function deleteCodDraft(
  lecturerUser: string,
  id: string
): Promise<{ success: boolean; error?: string }> {
  const cacheKey = `cod_${normalizeHandle(lecturerUser)}`;
  if (id.startsWith('local_')) {
    const existing = readLocalCache<CodBookingRecord[]>(cacheKey, []);
    writeLocalCache(
      cacheKey,
      existing.filter((x) => !(x.id === id && x.status === 'draft'))
    );
    return { success: true };
  }
  const { error } = await supabase
    .from('gced_cod_bookings')
    .delete()
    .eq('id', id)
    .eq('status', 'draft');
  if (error) return { success: false, error: error.message };
  return { success: true };
}

// ============================================================================
// 5. Project Logistics Requests
// ============================================================================
export async function fetchLogisticsRequests(
  lecturerUser: string | string[],
  termCode?: string
): Promise<{ rows: LogisticsRequestRecord[]; tableMissing: boolean }> {
  const handles = Array.from(
    new Set(
      (Array.isArray(lecturerUser) ? lecturerUser : [lecturerUser])
        .map(normalizeHandle)
        .filter(Boolean)
    )
  );
  const cacheKey = `logistics_${handles[0] || 'lecturer'}`;
  try {
    let query = supabase
      .from('gced_logistics_requests')
      .select('*')
      .in('lecturer_user', handles)
      .order('use_date', { ascending: false })
      .order('created_at', { ascending: false });

    if (termCode) query = query.eq('term_code', termCode);

    const { data, error } = await query;
    if (error) {
      if (isMissingTableError(error)) {
        const all = readLocalCache<LogisticsRequestRecord[]>(cacheKey, []);
        return {
          rows: termCode ? all.filter((r) => r.term_code === termCode) : all,
          tableMissing: true,
        };
      }
      throw error;
    }

    const rows = (data || []) as LogisticsRequestRecord[];
    if (!termCode) writeLocalCache(cacheKey, rows);
    return { rows, tableMissing: false };
  } catch {
    const all = readLocalCache<LogisticsRequestRecord[]>(cacheKey, []);
    return {
      rows: termCode ? all.filter((r) => r.term_code === termCode) : all,
      tableMissing: true,
    };
  }
}

export async function saveLogisticsRequest(
  record: LogisticsRequestRecord
): Promise<{ success: boolean; row?: LogisticsRequestRecord; tableMissing: boolean; error?: string }> {
  const cacheKey = `logistics_${normalizeHandle(record.lecturer_user)}`;
  const now = new Date().toISOString();
  const payload = {
    ...record,
    lecturer_user: normalizeHandle(record.lecturer_user),
    submitted_at: record.status === 'pending_approval' ? now : record.submitted_at || null,
    updated_at: now,
  };

  try {
    const dbPayload = {
      term_code: payload.term_code,
      semester: payload.semester,
      year: payload.year,
      lecturer_user: payload.lecturer_user,
      lecturer_name: payload.lecturer_name || null,
      lecturer_email: payload.lecturer_email || null,
      event_title: payload.event_title,
      class_name: payload.class_name || '',
      use_date: payload.use_date,
      time_window: payload.time_window || '',
      location: payload.location || '',
      items: payload.items || [],
      additional_notes: payload.additional_notes || '',
      policy_acknowledged: payload.policy_acknowledged,
      status: payload.status,
      submitted_at: payload.submitted_at,
    };

    const res = record.id && !record.id.startsWith('local_')
      ? await supabase
          .from('gced_logistics_requests')
          .update(dbPayload)
          .eq('id', record.id)
          .eq('status', 'draft')
          .select('*')
          .single()
      : await supabase.from('gced_logistics_requests').insert([dbPayload]).select('*').single();

    if (res.error) {
      if (isMissingTableError(res.error)) {
        const localRow: LogisticsRequestRecord = {
          ...payload,
          id: record.id || `local_${Date.now()}`,
          created_at: record.created_at || now,
        };
        const existing = readLocalCache<LogisticsRequestRecord[]>(cacheKey, []);
        const next = [localRow, ...existing.filter((x) => x.id !== localRow.id)];
        writeLocalCache(cacheKey, next);
        return { success: true, row: localRow, tableMissing: true };
      }
      return { success: false, tableMissing: false, error: res.error.message };
    }

    return { success: true, row: res.data as LogisticsRequestRecord, tableMissing: false };
  } catch (err: any) {
    return { success: false, tableMissing: false, error: err?.message };
  }
}

export async function deleteLogisticsDraft(
  lecturerUser: string,
  id: string
): Promise<{ success: boolean; error?: string }> {
  const cacheKey = `logistics_${normalizeHandle(lecturerUser)}`;
  if (id.startsWith('local_')) {
    const existing = readLocalCache<LogisticsRequestRecord[]>(cacheKey, []);
    writeLocalCache(
      cacheKey,
      existing.filter((x) => !(x.id === id && x.status === 'draft'))
    );
    return { success: true };
  }
  const { error } = await supabase
    .from('gced_logistics_requests')
    .delete()
    .eq('id', id)
    .eq('status', 'draft');
  if (error) return { success: false, error: error.message };
  return { success: true };
}
