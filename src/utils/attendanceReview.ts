import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { DatasetState, Student } from '../types';
import { loadCoreOfferingsForTerm } from '../services/coreAcademicService';
import { getAvailableTermsFromSupabase } from './supabaseLoader';
import { mapMajorToSheet } from './mappingRules';
import { normalizeIdentifier, parseLocalDate } from './reschedule/dateUtils';
import { parseSlotText } from './reschedule/scheduleLoader';
import { formatSemester } from './formatSemester';

const PAGE_SIZE = 1000;
const CONCURRENT_PAGES = 6;

export type AttendanceCalcMode = 'total_sessions' | 'taken_sessions';
export type AttendanceAlertLevel = 'red' | 'yellow' | 'normal';
export type MajorGroup = 'CS' | 'BUS' | 'MCMN' | 'OTHER';

export interface AttendanceTermOption {
  key: string; // `${semester}|${year}`
  semester: string;
  year: number;
  label: string;
  termOrder: number;
  attendanceRowCount?: number;
}

export interface AbsentSessionDetail {
  id: string;
  date: string;       // YYYY-MM-DD (or raw string if unparsed)
  dateDisplay: string; // DD/MM/YYYY
  shortDate: string;  // DD/MM
  dayOfWeek: string;  // T2..CN
  slotLabel: string;  // e.g. "Slot 2", "Slot 1–2", or "—"
  slotIds: number[];
  room?: string;
  lecturer?: string;
  sessionTitle?: string;
  rawStatus: string;
  note?: string;
}

export interface StudentAttendanceSummary {
  id: string; // `${studentKey}|${classKey}`
  studentCode: string;
  studentLogin: string;
  fullName: string;
  student?: Student;
  inMasterList: boolean;
  phone?: string;
  email?: string;
  majorSheetCode: string | null;
  majorGroup: MajorGroup;
  majorDisplay: string;
  className: string;
  classHalf: string;
  subjectCode: string;
  subjectName: string;
  courseLecturers?: string;
  absentCount: number;
  presentCount: number;
  futureCount: number;
  takenCount: number; // absentCount + presentCount
  totalClassSessions: number; // max(taken + future, sched_list count for class)
  pctTotal: number;
  pctTaken: number;
  absentSessions: AbsentSessionDetail[];
}

export interface AttendanceLoadResult {
  term: AttendanceTermOption;
  records: StudentAttendanceSummary[];
  rawAttendanceCount: number;
  schedListCount: number;
  courseListCount: number;
  classesList: string[];
  availableMajors: string[];
  availableHalves: string[];
  rlsWarning?: string | null;
  syncedAt: string;
}

function normalizeDate(raw?: unknown): string {
  if (raw === null || raw === undefined) return '';
  const str = String(raw).trim();
  if (!str) return '';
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

function formatDateParts(isoDate: string, rawFallback: string): {
  dateDisplay: string;
  shortDate: string;
  dayOfWeek: string;
} {
  if (!isoDate) {
    return {
      dateDisplay: rawFallback || '—',
      shortDate: rawFallback || '—',
      dayOfWeek: '',
    };
  }
  const [y, m, d] = isoDate.split('-');
  const parsed = parseLocalDate(isoDate);
  const dowLabels = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
  const dayOfWeek = parsed ? dowLabels[parsed.getDay()] : '';
  return {
    dateDisplay: `${d}/${m}/${y}`,
    shortDate: `${d}/${m}`,
    dayOfWeek,
  };
}

function formatSlotLabel(rawSlot?: unknown, slotIds?: number[]): string {
  if (slotIds && slotIds.length > 0) {
    if (slotIds.length === 1) return `Slot ${slotIds[0]}`;
    const min = slotIds[0];
    const max = slotIds[slotIds.length - 1];
    const contiguous = max - min + 1 === slotIds.length;
    return contiguous ? `Slot ${min}–${max}` : `Slot ${slotIds.join(', ')}`;
  }
  const raw = rawSlot === null || rawSlot === undefined ? '' : String(rawSlot).trim();
  if (!raw) return '—';
  return /^slot/i.test(raw) ? raw : `Slot ${raw}`;
}

function classifyAttendanceStatus(rawStatus: unknown): 'absent' | 'present' | 'future' {
  const s = String(rawStatus ?? '')
    .trim()
    .toLowerCase();
  if (
    !s ||
    s === '--' ||
    s === '-' ||
    s === 'null' ||
    s.includes('future') ||
    s.includes('not yet') ||
    s.includes('pending')
  ) {
    return 'future';
  }
  if (
    s === 'a' ||
    s === 'absent' ||
    s === '0' ||
    s.startsWith('absent') ||
    s.includes('vắng') ||
    s.includes('vang')
  ) {
    return 'absent';
  }
  if (
    s === 'p' ||
    s === 'present' ||
    s === '1' ||
    s.startsWith('present') ||
    s.includes('attended') ||
    s.includes('late') ||
    s.includes('có mặt')
  ) {
    return 'present';
  }
  return 'future';
}

export function getAlertLevel(percent: number): AttendanceAlertLevel {
  if (percent >= 25) return 'red';
  if (percent >= 20) return 'yellow';
  return 'normal';
}

export function getMajorGroupFromSheet(sheetCode: string | null, student?: Student): MajorGroup {
  if (sheetCode) {
    const upper = sheetCode.toUpperCase();
    if (upper.startsWith('CS')) return 'CS';
    if (upper.startsWith('BUS')) return 'BUS';
    if (upper.startsWith('MCMN')) return 'MCMN';
  }
  if (student) {
    const combined = `${student.course_intake || ''} ${student.major_intake || ''} ${student.curriculum || ''}`.toUpperCase();
    if (/CS-|COMPUTER\s+SCIENCE|SOFTWARE|ARTIFICIAL\s+INTELLIGENCE|DATA\s+SCIENCE/.test(combined)) return 'CS';
    if (/BUS-|BUSINESS/.test(combined)) return 'BUS';
    if (/MCMN-|MEDIA|COMMUNICATION|PUBLIC\s+RELATION|SOCIAL\s+MEDIA/.test(combined)) return 'MCMN';
  }
  return 'OTHER';
}

function getTermOrder(semester: string, year: number): number {
  const s = semester.trim().toLowerCase();
  const month = s.includes('spring') ? 1 : s.includes('summer') ? 5 : 9;
  return year * 12 + month;
}

/**
 * Fetches all rows for a given (semester, year) across ALL halves (since `attendance` stores `Không chia Half`
 * while `core_class_offerings` / `sched_list` may store `Half 1`, `Half 2`, or `Không chia Half`).
 * Uses exact count on page 0 + parallel batch pagination for fast loading of 25k+ rows.
 */
async function fetchPaginatedBySemesterYear<T>(
  table: string,
  selectColumns: string,
  semester: string,
  year: number,
  signal?: AbortSignal
): Promise<T[]> {
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  const runPage = async (from: number, to: number, withCount: boolean) => {
    let query = (supabase as any)
      .from(table)
      .select(selectColumns, withCount ? { count: 'exact' } : undefined)
      .order('id', { ascending: true })
      .range(from, to)
      .eq('semester', semester)
      .eq('year', year);

    if (signal) {
      query = query.abortSignal(signal);
    }

    const { data, error, count } = await query;
    if (error) {
      const msg = error?.message || 'Lỗi truy vấn Supabase';
      const code = error?.code || '';
      if (code === '42501' || msg.toLowerCase().includes('permission denied')) {
        throw new Error(`Thiếu quyền đọc (RLS policy) đối với bảng "${table}".`);
      }
      throw new Error(`Lỗi truy vấn bảng "${table}": ${msg}`);
    }

    return {
      rows: (data ?? []) as unknown as T[],
      count: typeof count === 'number' ? count : null,
    };
  };

  const first = await runPage(0, PAGE_SIZE - 1, true);
  const allRows: T[] = [...first.rows];

  if (first.rows.length < PAGE_SIZE) {
    return allRows;
  }

  const totalCount = first.count;
  if (totalCount !== null && totalCount > PAGE_SIZE) {
    const pageOffsets: number[] = [];
    for (let offset = PAGE_SIZE; offset < totalCount; offset += PAGE_SIZE) {
      pageOffsets.push(offset);
    }

    for (let i = 0; i < pageOffsets.length; i += CONCURRENT_PAGES) {
      const chunk = pageOffsets.slice(i, i + CONCURRENT_PAGES);
      const results = await Promise.all(
        chunk.map((offset) => runPage(offset, offset + PAGE_SIZE - 1, false))
      );
      for (const r of results) {
        allRows.push(...r.rows);
      }
    }
    return allRows;
  }

  // Sequential fallback if count wasn't returned
  let from = PAGE_SIZE;
  while (true) {
    const next = await runPage(from, from + PAGE_SIZE - 1, false);
    allRows.push(...next.rows);
    if (next.rows.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }

  return allRows;
}

/**
 * Discovers all available (semester, year) terms directly from `attendance` (via lightweight parallel HEAD counts)
 * merged with `terms` / `core_class_offerings` from the main app.
 */
export async function getAttendanceTerms(forceRefresh = false): Promise<AttendanceTermOption[]> {
  const termMap = new Map<string, AttendanceTermOption>();

  const addTerm = (semester: string, year: number, count?: number) => {
    const cleanSem = semester.trim();
    const key = `${cleanSem}|${year}`;
    const existing = termMap.get(key);
    if (existing) {
      if (typeof count === 'number') {
        existing.attendanceRowCount = count;
      }
      return;
    }
    termMap.set(key, {
      key,
      semester: cleanSem,
      year,
      label: formatSemester(`${cleanSem} ${year}`) || `${cleanSem} ${year}`,
      termOrder: getTermOrder(cleanSem, year),
      attendanceRowCount: count,
    });
  };

  // 1. Seed from terms / core_class_offerings (fast cached)
  const mainTerms = await getAvailableTermsFromSupabase(forceRefresh);
  for (const t of mainTerms) {
    addTerm(t.semester, t.year);
  }

  // 2. Probe attendance table across realistic years/seasons with lightweight HEAD requests
  if (isSupabaseConfigured()) {
    const currentYear = new Date().getFullYear();
    const probeYears = Array.from(
      new Set([currentYear + 1, currentYear, currentYear - 1, currentYear - 2, currentYear - 3])
    );
    const probeSeasons = ['Fall', 'Summer', 'Spring'];
    const probes: { semester: string; year: number }[] = [];

    for (const y of probeYears) {
      for (const s of probeSeasons) {
        probes.push({ semester: s, year: y });
      }
    }

    await Promise.all(
      probes.map(async (p) => {
        try {
          const { count, error } = await (supabase as any)
            .from('attendance')
            .select('id', { count: 'exact', head: true })
            .eq('semester', p.semester)
            .eq('year', p.year);

          if (!error && typeof count === 'number' && count > 0) {
            addTerm(p.semester, p.year, count);
          }
        } catch {
          // Ignore individual probe errors
        }
      })
    );
  }

  const list = Array.from(termMap.values());
  // Prefer terms that actually have attendance rows when sorting ties, otherwise newest termOrder first
  list.sort((a, b) => {
    const aHas = (a.attendanceRowCount ?? 0) > 0 ? 1 : 0;
    const bHas = (b.attendanceRowCount ?? 0) > 0 ? 1 : 0;
    if (b.termOrder !== a.termOrder) return b.termOrder - a.termOrder;
    return bHas - aHas;
  });

  // If the latest term has 0 attendance rows while an older term has >0 rows, still keep newest order
  // but place the first term with data at top if the very first term has 0? No, keep chronological order,
  // and AttendanceReviewView can auto-pick the newest term that actually has attendance data!
  return list;
}

const attendanceCache = new Map<string, AttendanceLoadResult>();

export function invalidateAttendanceReviewCache(): void {
  attendanceCache.clear();
}

export async function fetchAttendanceReviewData(
  term: AttendanceTermOption,
  dataset: DatasetState,
  options: { signal?: AbortSignal; forceRefresh?: boolean } = {}
): Promise<AttendanceLoadResult> {
  if (!isSupabaseConfigured()) {
    throw new Error('Chưa cấu hình kết nối Supabase dùng chung của hệ thống.');
  }

  if (!options.forceRefresh) {
    const cached = attendanceCache.get(term.key);
    if (cached) return cached;
  }

  const [rawAttendance, rawScheds, coreOfferingsRes] = await Promise.all([
    fetchPaginatedBySemesterYear<any>(
      'attendance',
      'id, semester, year, half, class, user, std_id_vn, name, attendance_date, status, note',
      term.semester,
      term.year,
      options.signal
    ),
    fetchPaginatedBySemesterYear<any>(
      'sched_list',
      'id, class, lec_sequence, desc, date, slot, lecturer1, lecturer2, room',
      term.semester,
      term.year,
      options.signal
    ),
    loadCoreOfferingsForTerm({
      semester: term.semester,
      year: term.year,
    }),
  ]);
  const rawCourses = coreOfferingsRes.offerings;

  // 1. Index core_class_offerings by normalized class name
  const courseByClass = new Map<
    string,
    {
      subjectCode: string;
      subjectName: string;
      half: string;
      slot?: string;
      lecturers?: string;
      rawClassName: string;
    }
  >();
  for (const c of rawCourses) {
    const rawClass = String(c.className ?? '').trim();
    const key = normalizeIdentifier(rawClass);
    if (!key || courseByClass.has(key)) continue;
    const subjCode = String(c.subjectCode ?? '').trim().toUpperCase();
    const catalogHit = subjCode ? dataset.courseCatalog.get(subjCode) : undefined;
    courseByClass.set(key, {
      rawClassName: rawClass,
      subjectCode: subjCode,
      subjectName: String(c.subjectName ?? '').trim() || catalogHit?.name || subjCode,
      half: String(c.half ?? '').trim() || 'Không chia Half',
      slot: c.slot ? String(c.slot).trim() : undefined,
      lecturers: c.lecturerHandles.length > 0 ? c.lecturerHandles.join(', ') : undefined,
    });
  }

  // 2. Index sched_list by `${normClass}|${isoDate}` and count scheduled sessions per class
  interface IndexedSched {
    slotLabel: string;
    slotIds: number[];
    room?: string;
    lecturer?: string;
    sessionTitle?: string;
    sortKey: number;
  }
  const schedByClassDate = new Map<string, IndexedSched[]>();
  const schedCountByClass = new Map<string, number>();

  for (const s of rawScheds) {
    const rawClass = String(s.class ?? '').trim();
    const normClass = normalizeIdentifier(rawClass);
    if (!normClass) continue;

    schedCountByClass.set(normClass, (schedCountByClass.get(normClass) || 0) + 1);

    const isoDate = normalizeDate(s.date);
    if (!isoDate) continue;

    const slotParsed = parseSlotText(s.slot);
    const slotLabel = formatSlotLabel(s.slot, slotParsed.slotIds);
    const lecSeq = s.lec_sequence != null ? String(s.lec_sequence).trim() : '';
    const desc = String(s.desc ?? '').trim();
    const sessionTitle =
      lecSeq && desc
        ? `Buổi ${lecSeq} · ${desc}`
        : desc || (lecSeq ? `Buổi ${lecSeq}` : undefined);

    const lec1 = String(s.lecturer1 ?? '').trim();
    const lec2 = String(s.lecturer2 ?? '').trim();
    const lecturer = [lec1, lec2].filter(Boolean).join(', ') || undefined;

    const entry: IndexedSched = {
      slotLabel,
      slotIds: slotParsed.slotIds,
      room: s.room ? String(s.room).trim() : undefined,
      lecturer,
      sessionTitle,
      sortKey: slotParsed.slotIds[0] ?? 99,
    };

    const cdKey = `${normClass}|${isoDate}`;
    if (!schedByClassDate.has(cdKey)) schedByClassDate.set(cdKey, []);
    schedByClassDate.get(cdKey)!.push(entry);
  }

  for (const list of schedByClassDate.values()) {
    list.sort((a, b) => a.sortKey - b.sortKey);
  }

  // 3. Build student lookup helpers from dataset
  const emailLocalMap = new Map<string, Student>();
  for (const st of dataset.students) {
    const mail = (st.email || st.personal_email || '').trim().toLowerCase();
    const local = mail.split('@')[0]?.trim();
    if (local && !emailLocalMap.has(local)) {
      emailLocalMap.set(local, st);
    }
  }

  // 4. Aggregate attendance rows by (studentKey, normClass)
  interface Bucket {
    studentCode: string;
    studentLogin: string;
    rawName: string;
    rawHalf: string;
    student?: Student;
    className: string;
    normClass: string;
    absentCount: number;
    presentCount: number;
    futureCount: number;
    absentRows: {
      id: string;
      isoDate: string;
      rawDate: string;
      rawStatus: string;
      note?: string;
    }[];
  }

  const buckets = new Map<string, Bucket>();

  for (const row of rawAttendance) {
    const rawCode = String(row.std_id_vn ?? '').trim().toUpperCase();
    const rawUser = String(row.user ?? '').trim().toLowerCase();
    const rawName = row.name && String(row.name).trim().toLowerCase() !== 'null'
      ? String(row.name).trim()
      : '';
    const rawClass = String(row.class ?? '').trim();
    const normClass = normalizeIdentifier(rawClass);

    if (!normClass || (!rawCode && !rawUser)) continue;

    const matchedStudent =
      (rawCode ? dataset.studentMap.get(rawCode) : undefined) ||
      (rawUser ? dataset.studentLoginMap.get(rawUser) : undefined) ||
      (rawUser ? emailLocalMap.get(rawUser) : undefined);

    const resolvedCode = rawCode || matchedStudent?.student_code?.toUpperCase() || '';
    const resolvedLogin = rawUser || matchedStudent?.student_login?.toLowerCase() || '';
    const studentKey = resolvedCode || resolvedLogin;
    const bucketKey = `${studentKey}|${normClass}`;

    let bucket = buckets.get(bucketKey);
    if (!bucket) {
      bucket = {
        studentCode: resolvedCode,
        studentLogin: resolvedLogin,
        rawName: matchedStudent?.full_name || rawName || resolvedCode || resolvedLogin,
        rawHalf: String(row.half ?? '').trim() || 'Không chia Half',
        student: matchedStudent,
        className: rawClass,
        normClass,
        absentCount: 0,
        presentCount: 0,
        futureCount: 0,
        absentRows: [],
      };
      buckets.set(bucketKey, bucket);
    } else {
      if (!bucket.student && matchedStudent) {
        bucket.student = matchedStudent;
        if (matchedStudent.full_name) {
          bucket.rawName = matchedStudent.full_name;
        }
      }
    }

    const kind = classifyAttendanceStatus(row.status);
    if (kind === 'absent') {
      bucket.absentCount++;
      const rawDateStr = row.attendance_date != null ? String(row.attendance_date).trim() : '';
      const rawNote = row.note && String(row.note).trim().toLowerCase() !== 'null'
        ? String(row.note).trim()
        : undefined;
      bucket.absentRows.push({
        id: String(row.id ?? `${bucketKey}-${bucket.absentRows.length}`),
        isoDate: normalizeDate(row.attendance_date),
        rawDate: rawDateStr,
        rawStatus: String(row.status ?? 'A').trim(),
        note: rawNote,
      });
    } else if (kind === 'present') {
      bucket.presentCount++;
    } else {
      bucket.futureCount++;
    }
  }

  // 5. Finalize summaries with matched slot details & percentages
  const records: StudentAttendanceSummary[] = [];
  const classesSet = new Set<string>();
  const majorsSet = new Set<string>();
  const halvesSet = new Set<string>();

  for (const b of buckets.values()) {
    const courseMeta = courseByClass.get(b.normClass);
    const fallbackMatch = b.className.match(/^([A-Za-z]{2,6}\d{3,6}[A-Za-z0-9]*)/);
    const subjectCode =
      courseMeta?.subjectCode ||
      (fallbackMatch ? fallbackMatch[1].toUpperCase() : '');
    const subjectName =
      courseMeta?.subjectName ||
      (subjectCode ? dataset.courseCatalog.get(subjectCode)?.name : undefined) ||
      subjectCode ||
      b.className;

    const classHalf = courseMeta?.half || b.rawHalf || 'Không chia Half';
    halvesSet.add(classHalf);

    const student = b.student;
    let majorSheetCode: string | null = null;
    if (student) {
      majorSheetCode = mapMajorToSheet(
        student.course_intake,
        student.major_intake,
        student.curriculum
      ).sheetCode;
    }
    const majorGroup = getMajorGroupFromSheet(majorSheetCode, student);
    const majorDisplay =
      majorSheetCode ||
      student?.major_intake?.trim() ||
      student?.course_intake?.trim() ||
      'Chưa phân ngành';

    classesSet.add(b.className);
    if (majorSheetCode) majorsSet.add(majorSheetCode);

    const takenCount = b.absentCount + b.presentCount;
    const rawAttendanceRowsForStudent = takenCount + b.futureCount;
    const schedClassTotal = schedCountByClass.get(b.normClass) || 0;
    const totalClassSessions = Math.max(rawAttendanceRowsForStudent, schedClassTotal, takenCount);

    const pctTotal = totalClassSessions > 0 ? (b.absentCount / totalClassSessions) * 100 : 0;
    const pctTaken = takenCount > 0 ? (b.absentCount / takenCount) * 100 : 0;

    // Pair absent rows with sched_list slots (counting per-date occurrence so multi-slot days match cleanly)
    const perDateCounter = new Map<string, number>();
    const absentSessions: AbsentSessionDetail[] = b.absentRows.map((ar) => {
      const dateKey = ar.isoDate || ar.rawDate;
      const occIdx = perDateCounter.get(dateKey) || 0;
      perDateCounter.set(dateKey, occIdx + 1);

      const schedListForDate = ar.isoDate
        ? schedByClassDate.get(`${b.normClass}|${ar.isoDate}`)
        : undefined;
      const matchedSched =
        schedListForDate && schedListForDate.length > 0
          ? schedListForDate[occIdx % schedListForDate.length]
          : undefined;

      const { dateDisplay, shortDate, dayOfWeek } = formatDateParts(ar.isoDate, ar.rawDate);
      const slotLabel = matchedSched
        ? matchedSched.slotLabel
        : courseMeta?.slot
        ? formatSlotLabel(courseMeta.slot)
        : '—';

      return {
        id: ar.id,
        date: ar.isoDate || ar.rawDate,
        dateDisplay,
        shortDate,
        dayOfWeek,
        slotLabel,
        slotIds: matchedSched?.slotIds || [],
        room: matchedSched?.room,
        lecturer: matchedSched?.lecturer || courseMeta?.lecturers,
        sessionTitle: matchedSched?.sessionTitle,
        rawStatus: ar.rawStatus,
        note: ar.note,
      };
    });

    // Sort chronologically ascending
    absentSessions.sort((a, bSess) => {
      const dateCmp = a.date.localeCompare(bSess.date);
      if (dateCmp !== 0) return dateCmp;
      return (a.slotIds[0] ?? 99) - (bSess.slotIds[0] ?? 99);
    });

    const email = (student?.email || student?.personal_email || '').trim() || undefined;
    const phone = student?.phone_student?.trim() || undefined;

    records.push({
      id: `${b.studentCode || b.studentLogin}|${b.normClass}`,
      studentCode: b.studentCode || '—',
      studentLogin: b.studentLogin,
      fullName: student?.full_name || b.rawName,
      student,
      inMasterList: Boolean(student),
      phone,
      email,
      majorSheetCode,
      majorGroup,
      majorDisplay,
      className: b.className,
      classHalf,
      subjectCode,
      subjectName,
      courseLecturers: courseMeta?.lecturers,
      absentCount: b.absentCount,
      presentCount: b.presentCount,
      futureCount: b.futureCount,
      takenCount,
      totalClassSessions,
      pctTotal,
      pctTaken,
      absentSessions,
    });
  }

  let rlsWarning: string | null = null;
  if (rawAttendance.length === 0 && rawCourses.length > 0) {
    rlsWarning =
      'Bảng attendance trả về 0 dòng cho kỳ này (hoặc RLS SELECT cho bảng attendance chưa được bật / chưa import dữ liệu điểm danh kỳ này).';
  }

  const result: AttendanceLoadResult = {
    term,
    records,
    rawAttendanceCount: rawAttendance.length,
    schedListCount: rawScheds.length,
    courseListCount: rawCourses.length,
    classesList: Array.from(classesSet).sort((a, b) => a.localeCompare(b)),
    availableMajors: Array.from(majorsSet).sort(),
    availableHalves: Array.from(halvesSet).sort(),
    rlsWarning,
    syncedAt: new Date().toISOString(),
  };

  attendanceCache.set(term.key, result);
  return result;
}
