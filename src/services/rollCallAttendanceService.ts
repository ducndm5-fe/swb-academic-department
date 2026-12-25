import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { ExamEvidenceEmailItem, ExamEvidenceScreenshot } from '../types/examEvidence';
import { ExamScheduleTermOption } from '../types/examSchedule';
import {
  RollCallClassRow,
  RollCallDayAttendanceState,
  RollCallEvidenceRecord,
  RollCallSessionDay,
} from '../types/rollCallAttendance';
import { normalizeDateToISO, normalizeRoomName } from '../utils/examDocuments/helpers';
import { buildDbLecturerLookup, DbLecturerRow, normalizeLocalUser } from '../utils/gcedSurvey/dbSync';
import {
  buildTermKey,
  formatSemesterYearToMmmYy,
  getTermSortOrder,
  normalizeSeasonName,
} from '../utils/gcedSurvey/termFormat';
import { normalizeIdentifier, parseLocalDate } from '../utils/reschedule/dateUtils';
import { parseSlotText } from '../utils/reschedule/scheduleLoader';
import { fetchAll } from '../utils/supabaseLoader';
import { fetchExamScheduleTerms } from './examScheduleService';
import {
  loadCoreOfferingsForTerm,
  loadCorePeopleAsLecturerRows,
} from './coreAcademicService';
import { isLegacyTablesHidden, recordBlockedLegacyRead } from './legacyHideConfig';

const LOCAL_ROLL_CALL_PREFIX = 'swb_roll_call_evidences_v3_';

function isMissingTableOrColumnError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const msg = (error.message || '').toLowerCase();
  return (
    error.code === '42P01' ||
    error.code === '42703' ||
    error.code === 'PGRST204' ||
    error.code === 'PGRST205' ||
    msg.includes('could not find the table') ||
    msg.includes('could not find the') ||
    msg.includes('does not exist') ||
    msg.includes('column')
  );
}

function readLocalEvidences(semester: string, year: number): RollCallEvidenceRecord[] {
  try {
    const key = `${LOCAL_ROLL_CALL_PREFIX}${semester.toLowerCase()}_${year}`;
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalEvidences(
  semester: string,
  year: number,
  records: RollCallEvidenceRecord[]
): void {
  try {
    const key = `${LOCAL_ROLL_CALL_PREFIX}${semester.toLowerCase()}_${year}`;
    localStorage.setItem(key, JSON.stringify(records));
  } catch {
    // ignore quota errors
  }
}

export function buildClassTermKey(semester: string, year: number, className: string): string {
  const normSem = normalizeSeasonName(semester).toLowerCase();
  const normClass = normalizeIdentifier(className) || className.trim().toLowerCase();
  return `${normSem}_${year}_${normClass}`;
}

export function buildEvidenceKey(classTermKey: string, sessionDate: string): string {
  return `${classTermKey}::${sessionDate || 'general'}`;
}

function getTodayIsoLocal(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatDateParts(isoDate: string, rawFallback: string): {
  dateDisplay: string;
  dayOfWeek: string;
} {
  if (!isoDate) {
    return {
      dateDisplay: rawFallback || '—',
      dayOfWeek: '',
    };
  }
  const [y, m, d] = isoDate.split('-');
  const parsed = parseLocalDate(isoDate);
  const dowLabels = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
  const dayOfWeek = parsed ? dowLabels[parsed.getDay()] : '';
  return {
    dateDisplay: `${d}/${m}/${y}`,
    dayOfWeek,
  };
}

function formatDaySlotList(slotIds: number[], fallbackLabels: string[]): string {
  if (slotIds.length > 0) {
    return `Slot ${slotIds.join(', ')}`;
  }
  const clean = Array.from(new Set(fallbackLabels.filter((x) => x && x !== '—')));
  if (clean.length === 0) return '—';
  return clean.join(', ');
}

function classifyAttendanceStatus(rawStatus: unknown): 'absent' | 'present' | 'uncounted' {
  const s = String(rawStatus ?? '')
    .trim()
    .toLowerCase();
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
  return 'uncounted';
}

function parseCourseLecturersRaw(
  raw: unknown,
  resolveName: (handle?: string | null) => string
): string[] {
  const str = String(raw ?? '').trim();
  if (!str) return [];
  const cleaned = str.replace(/\s*:\s*\d+\s*/g, ',');
  return Array.from(
    new Set(
      cleaned
        .split(/[,;\n/|]+/)
        .map((token) => resolveName(token))
        .filter(Boolean)
    )
  );
}

export async function fetchRollCallTerms(): Promise<ExamScheduleTermOption[]> {
  const baseTerms = await fetchExamScheduleTerms();
  if (!isSupabaseConfigured()) return baseTerms;

  try {
    const map = new Map<string, ExamScheduleTermOption>();
    for (const t of baseTerms) {
      map.set(t.key, t);
    }

    const currentYear = new Date().getFullYear();
    const probeYears = Array.from(
      new Set([currentYear + 1, currentYear, currentYear - 1, currentYear - 2])
    );
    const probeSeasons = ['Fall', 'Summer', 'Spring'];

    await Promise.all(
      probeYears.flatMap((yr) =>
        probeSeasons.map(async (sem) => {
          try {
            const { count, error } = await supabase
              .from('attendance')
              .select('id', { count: 'exact', head: true })
              .ilike('semester', sem)
              .eq('year', yr);
            if (!error && typeof count === 'number' && count > 0) {
              const normSem = normalizeSeasonName(sem);
              const key = buildTermKey(normSem, yr, '');
              if (!map.has(key)) {
                map.set(key, {
                  key,
                  semester: normSem,
                  year: yr,
                  termCode: formatSemesterYearToMmmYy(normSem, yr),
                  sortOrder: getTermSortOrder(normSem, yr, ''),
                });
              }
            }
          } catch {
            // ignore probe errors
          }
        })
      )
    );

    return Array.from(map.values()).sort((a, b) => b.sortOrder - a.sortOrder);
  } catch {
    return baseTerms;
  }
}

export interface RollCallTermBundle {
  term: ExamScheduleTermOption;
  rows: RollCallClassRow[];
  evidencesByKey: Record<string, RollCallEvidenceRecord>;
  rollCallTableMissing: boolean;
  rawAttendanceCount: number;
  rawSchedCount: number;
}

export async function fetchRollCallTermBundle(
  term: ExamScheduleTermOption
): Promise<RollCallTermBundle> {
  const normSem = normalizeSeasonName(term.semester);
  const termCode = term.termCode || formatSemesterYearToMmmYy(normSem, term.year);

  if (!isSupabaseConfigured()) {
    const localEvidences = readLocalEvidences(normSem, term.year);
    const evidencesByKey: Record<string, RollCallEvidenceRecord> = {};
    for (const ev of localEvidences) {
      evidencesByKey[ev.evidenceKey] = ev;
    }
    return {
      term,
      rows: [],
      evidencesByKey,
      rollCallTableMissing: false,
      rawAttendanceCount: 0,
      rawSchedCount: 0,
    };
  }

  const [coreOfferingsRes, coreLecturersRes, rawScheds, rawAttendance, evRes] = await Promise.all([
    loadCoreOfferingsForTerm({
      semester: normSem,
      year: term.year,
      termCode,
    }),
    loadCorePeopleAsLecturerRows(),
    fetchAll<any>((from, to) =>
      supabase
        .from('sched_list')
        .select('id, semester, year, class, lec_sequence, desc, date, slot, lecturer1, lecturer2, room')
        .ilike('semester', normSem)
        .eq('year', term.year)
        .order('id', { ascending: true })
        .range(from, to)
    ),
    fetchAll<any>((from, to) =>
      supabase
        .from('attendance')
        .select('id, semester, year, half, class, attendance_date, status, note')
        .ilike('semester', normSem)
        .eq('year', term.year)
        .order('id', { ascending: true })
        .range(from, to)
    ),
    supabase
      .from('roll_call_evidences')
      .select('*')
      .ilike('semester', normSem)
      .eq('year', term.year)
      .order('updated_at', { ascending: false }),
  ]);

  const legacyHidden = isLegacyTablesHidden();
  if (legacyHidden && coreOfferingsRes.offerings.length === 0) {
    recordBlockedLegacyRead('course_list', 'rollCallAttendanceService.loadRollCallBundle');
  }
  if (legacyHidden && coreLecturersRes.rows.length === 0) {
    recordBlockedLegacyRead('lecturer', 'rollCallAttendanceService.loadRollCallBundle');
  }
  const [legacyCourses, legacyLecturerRes] = await Promise.all([
    !legacyHidden && coreOfferingsRes.offerings.length === 0
      ? fetchAll<any>((from, to) =>
          supabase
            .from('course_list')
            .select('id, semester, year, half, class_name, subject_code, subject_name, lecturers')
            .ilike('semester', normSem)
            .eq('year', term.year)
            .order('id', { ascending: true })
            .range(from, to)
        )
      : Promise.resolve([] as any[]),
    !legacyHidden && coreLecturersRes.rows.length === 0
      ? supabase.from('lecturer').select('*')
      : Promise.resolve({ data: null as DbLecturerRow[] | null }),
  ]);

  const lecturerRows = (
    coreLecturersRes.rows.length > 0 ? coreLecturersRes.rows : legacyLecturerRes.data || []
  ) as DbLecturerRow[];
  const lecturerLookup = buildDbLecturerLookup(lecturerRows);

  const resolveLecturerName = (rawHandle?: string | null): string => {
    const clean = normalizeLocalUser(rawHandle);
    if (!clean || ['-', 'na', 'n/a', 'tba', 'none', 'null'].includes(clean)) return '';
    return lecturerLookup.get(clean)?.fullName || (rawHandle || '').trim();
  };

  // 1. Index normalized offerings (fallback to legacy course_list) by normalized class_name
  interface CourseMeta {
    className: string;
    normClass: string;
    subjectCode: string;
    subjectName: string;
    half: string;
    courseLecturers: string[];
  }
  const courseMap = new Map<string, CourseMeta>();
  if (coreOfferingsRes.offerings.length > 0) {
    for (const off of coreOfferingsRes.offerings) {
      const className = off.className;
      const normClass = normalizeIdentifier(className);
      if (!normClass || courseMap.has(normClass)) continue;

      courseMap.set(normClass, {
        className,
        normClass,
        subjectCode: off.subjectCode,
        subjectName: off.subjectName,
        half: off.half || 'Không chia Half',
        courseLecturers: Array.from(
          new Set(off.lecturerHandles.map((h) => resolveLecturerName(h)).filter(Boolean))
        ),
      });
    }
  } else {
    for (const row of legacyCourses) {
      const className = String(row.class_name || '').trim();
      const normClass = normalizeIdentifier(className);
      if (!normClass || courseMap.has(normClass)) continue;

      courseMap.set(normClass, {
        className,
        normClass,
        subjectCode: String(row.subject_code || '').trim().toUpperCase(),
        subjectName: String(row.subject_name || '').trim(),
        half: String(row.half || '').trim() || 'Không chia Half',
        courseLecturers: parseCourseLecturersRaw(row.lecturers, resolveLecturerName),
      });
    }
  }

  // 2. Index attendance by normClass -> isoDate
  interface AttendanceDateBucket {
    isoDate: string;
    rawDate: string;
    takenCount: number;
    uncountedCount: number;
    totalRows: number;
    rawStatuses: Set<string>;
    notes: Set<string>;
  }
  const attendanceByClass = new Map<string, Map<string, AttendanceDateBucket>>();

  for (const row of rawAttendance) {
    const rawClass = String(row.class || '').trim();
    const normClass = normalizeIdentifier(rawClass);
    if (!normClass) continue;

    if (!courseMap.has(normClass)) {
      const codeMatch = rawClass.match(/^([A-Za-z]{2,6}\d{3,6}[A-Za-z0-9]*)/);
      const code = codeMatch ? codeMatch[1].toUpperCase() : rawClass;
      courseMap.set(normClass, {
        className: rawClass,
        normClass,
        subjectCode: code,
        subjectName: code,
        half: String(row.half || '').trim() || 'Không chia Half',
        courseLecturers: [],
      });
    }

    const rawDate = row.attendance_date != null ? String(row.attendance_date).trim() : '';
    const isoDate = normalizeDateToISO(rawDate, String(term.year)) || rawDate;
    if (!isoDate) continue;

    let dateMap = attendanceByClass.get(normClass);
    if (!dateMap) {
      dateMap = new Map<string, AttendanceDateBucket>();
      attendanceByClass.set(normClass, dateMap);
    }

    let bucket = dateMap.get(isoDate);
    if (!bucket) {
      bucket = {
        isoDate,
        rawDate,
        takenCount: 0,
        uncountedCount: 0,
        totalRows: 0,
        rawStatuses: new Set<string>(),
        notes: new Set<string>(),
      };
      dateMap.set(isoDate, bucket);
    }

    bucket.totalRows++;
    const kind = classifyAttendanceStatus(row.status);
    if (kind === 'present' || kind === 'absent') {
      bucket.takenCount++;
    } else {
      bucket.uncountedCount++;
      const statusText = String(row.status ?? '').trim();
      bucket.rawStatuses.add(statusText && statusText.toLowerCase() !== 'null' ? statusText : '--');
    }

    const noteStr = row.note != null ? String(row.note).trim() : '';
    if (noteStr && noteStr.toLowerCase() !== 'null') {
      bucket.notes.add(noteStr);
    }
  }

  // 3. Group sched_list sessions by normClass
  interface SchedSessionItem {
    id: string;
    isoDate: string;
    rawDate: string;
    slotIds: number[];
    rawSlot: string;
    room?: string;
    lecturerFullNames: string[];
    sessionTitle?: string;
  }
  const schedsByClass = new Map<string, SchedSessionItem[]>();

  for (const s of rawScheds) {
    const rawClass = String(s.class || '').trim();
    const normClass = normalizeIdentifier(rawClass);
    if (!normClass) continue;

    if (!courseMap.has(normClass)) {
      const codeMatch = rawClass.match(/^([A-Za-z]{2,6}\d{3,6}[A-Za-z0-9]*)/);
      const code = codeMatch ? codeMatch[1].toUpperCase() : rawClass;
      courseMap.set(normClass, {
        className: rawClass,
        normClass,
        subjectCode: code,
        subjectName: code,
        half: 'Không chia Half',
        courseLecturers: [],
      });
    }

    const rawDate = s.date != null ? String(s.date).trim() : '';
    const isoDate = normalizeDateToISO(rawDate, String(term.year));
    const slotParsed = parseSlotText(s.slot);
    const lecSeq = s.lec_sequence != null ? String(s.lec_sequence).trim() : '';
    const desc = String(s.desc ?? '').trim();
    const sessionTitle =
      lecSeq && desc
        ? `Buổi ${lecSeq} · ${desc}`
        : desc || (lecSeq ? `Buổi ${lecSeq}` : undefined);

    const lecNames = Array.from(
      new Set(
        [resolveLecturerName(s.lecturer1), resolveLecturerName(s.lecturer2)].filter(Boolean)
      )
    );
    const rawRoom = String(s.room || '').trim();

    const list = schedsByClass.get(normClass) || [];
    list.push({
      id: String(s.id),
      isoDate: isoDate || rawDate,
      rawDate,
      slotIds: slotParsed.slotIds,
      rawSlot: String(s.slot || '').trim(),
      room: rawRoom ? normalizeRoomName(rawRoom) : undefined,
      lecturerFullNames: lecNames,
      sessionTitle,
    });
    schedsByClass.set(normClass, list);
  }

  // 4. Build RollCallClassRow list containing ALL session days (taken + uncounted + future)
  const todayIso = getTodayIsoLocal();
  const rows: RollCallClassRow[] = [];

  for (const course of courseMap.values()) {
    const classScheds = schedsByClass.get(course.normClass) || [];
    const classAttMap = attendanceByClass.get(course.normClass);
    const hasAttendanceDataForClass = Boolean(classAttMap && classAttMap.size > 0);
    const classTermKey = buildClassTermKey(normSem, term.year, course.className);
    const matchedAttDates = new Set<string>();

    const schedLecturersSet = new Set<string>();
    for (const s of classScheds) {
      for (const ln of s.lecturerFullNames) {
        schedLecturersSet.add(ln);
      }
    }
    const mergedClassLecturers = Array.from(
      new Set([...course.courseLecturers, ...schedLecturersSet])
    );

    let countedSessions = 0;

    interface DayAccumulator {
      date: string;
      rawDate: string;
      slotIds: Set<number>;
      fallbackSlotLabels: string[];
      sessionCount: number;
      rooms: Set<string>;
      lecturers: Set<string>;
      titles: string[];
      attBucket?: AttendanceDateBucket;
    }

    const daysByDate = new Map<string, DayAccumulator>();

    for (const sess of classScheds) {
      const attBucket = sess.isoDate ? classAttMap?.get(sess.isoDate) : undefined;
      if (attBucket && sess.isoDate) {
        matchedAttDates.add(sess.isoDate);
      }
      if (attBucket && attBucket.takenCount > 0) {
        countedSessions++;
      }

      const dateKey = sess.isoDate || sess.rawDate || `unknown_${sess.id}`;
      let acc = daysByDate.get(dateKey);
      if (!acc) {
        acc = {
          date: dateKey,
          rawDate: sess.rawDate,
          slotIds: new Set<number>(),
          fallbackSlotLabels: [],
          sessionCount: 0,
          rooms: new Set<string>(),
          lecturers: new Set<string>(),
          titles: [],
          attBucket,
        };
        daysByDate.set(dateKey, acc);
      }

      acc.sessionCount++;
      for (const id of sess.slotIds) acc.slotIds.add(id);
      if (sess.slotIds.length === 0 && sess.rawSlot) {
        acc.fallbackSlotLabels.push(sess.rawSlot);
      }
      if (sess.room) acc.rooms.add(sess.room);
      const lecs =
        sess.lecturerFullNames.length > 0 ? sess.lecturerFullNames : mergedClassLecturers;
      for (const l of lecs) acc.lecturers.add(l);
      if (sess.sessionTitle && !acc.titles.includes(sess.sessionTitle)) {
        acc.titles.push(sess.sessionTitle);
      }
    }

    // Also include attendance dates absent from sched_list
    if (classAttMap) {
      for (const [isoDate, attBucket] of classAttMap.entries()) {
        if (matchedAttDates.has(isoDate)) continue;
        if (attBucket.takenCount > 0) {
          countedSessions++;
        }

        let acc = daysByDate.get(isoDate);
        if (!acc) {
          acc = {
            date: isoDate,
            rawDate: attBucket.rawDate,
            slotIds: new Set<number>(),
            fallbackSlotLabels: [],
            sessionCount: 1,
            rooms: new Set<string>(),
            lecturers: new Set<string>(mergedClassLecturers),
            titles: [],
            attBucket,
          };
          daysByDate.set(isoDate, acc);
        }
      }
    }

    let uncountedPastDaysCount = 0;
    let uncountedPastSlotsCount = 0;

    const sessionDays: RollCallSessionDay[] = Array.from(daysByDate.values()).map((acc) => {
      const isIso = /^\d{4}-\d{2}-\d{2}$/.test(acc.date);
      const { dateDisplay, dayOfWeek } = formatDateParts(isIso ? acc.date : '', acc.rawDate);
      const isFutureDate = Boolean(isIso && acc.date > todayIso);

      const sortedSlotIds = Array.from(acc.slotIds).sort((a, b) => a - b);
      const slotLabel = formatDaySlotList(sortedSlotIds, acc.fallbackSlotLabels);
      const slotCount = Math.max(sortedSlotIds.length, acc.sessionCount, 1);

      const lecturerFullNames = Array.from(acc.lecturers);
      const lecturerDisplay = lecturerFullNames.join(', ') || 'Chưa phân công GV';
      const roomDisplay = Array.from(acc.rooms).join(', ');
      const sessionTitleDisplay = acc.titles[0] || '—';

      const attBucket = acc.attBucket;
      let attendanceState: RollCallDayAttendanceState = 'uncounted';
      let attendanceStatusLabel = 'Chưa điểm danh';
      let attendanceDetailHint: string | undefined;

      if (attBucket && attBucket.takenCount > 0) {
        attendanceState = 'taken';
        attendanceStatusLabel = 'Đã điểm danh';
      } else if (!hasAttendanceDataForClass) {
        attendanceState = isFutureDate ? 'future' : 'no_data';
        attendanceStatusLabel = isFutureDate ? 'Lịch tương lai' : 'Chưa có dữ liệu điểm danh';
      } else if (isFutureDate) {
        attendanceState = 'future';
        attendanceStatusLabel = 'Lịch tương lai';
      } else {
        attendanceState = 'uncounted';
        attendanceStatusLabel = 'Chưa điểm danh';
        uncountedPastDaysCount++;
        uncountedPastSlotsCount += slotCount;
        if (attBucket && attBucket.uncountedCount > 0) {
          const statusJoined = Array.from(attBucket.rawStatuses).join(', ') || '--';
          attendanceDetailHint = `${statusJoined} · ${attBucket.uncountedCount} SV`;
        }
      }

      const evidenceKey = buildEvidenceKey(classTermKey, acc.date);

      return {
        id: evidenceKey,
        evidenceKey,
        date: acc.date,
        dateDisplay,
        dayOfWeek,
        slotLabel,
        slotIds: sortedSlotIds,
        slotCount,
        roomDisplay,
        lecturerFullNames,
        lecturerDisplay,
        sessionTitles: acc.titles,
        sessionTitleDisplay,
        attendanceState,
        attendanceStatusLabel,
        attendanceDetailHint,
        attendanceNote: attBucket
          ? Array.from(attBucket.notes).join(' · ') || undefined
          : undefined,
        studentRowCount: attBucket?.totalRows || 0,
        isFutureDate,
      };
    });

    sessionDays.sort((a, b) => a.date.localeCompare(b.date));

    rows.push({
      classTermKey,
      stt: 0,
      semester: normSem,
      year: term.year,
      termCode,
      half: course.half,
      subjectCode: course.subjectCode,
      subjectName: course.subjectName,
      className: course.className,
      courseLecturers: mergedClassLecturers,
      totalSchedSessions: Math.max(classScheds.length, countedSessions),
      countedSessions,
      uncountedPastDaysCount,
      uncountedPastSlotsCount,
      hasAttendanceDataForClass,
      sessionDays,
    });
  }

  rows.sort((a, b) => {
    const codeCmp = a.subjectCode.localeCompare(b.subjectCode);
    if (codeCmp !== 0) return codeCmp;
    return a.className.localeCompare(b.className);
  });
  rows.forEach((r, idx) => {
    r.stt = idx + 1;
  });

  // 5. Load roll_call_evidences keyed by evidenceKey
  let rollCallTableMissing = false;
  const evidencesByKey: Record<string, RollCallEvidenceRecord> = {};

  if (evRes.error) {
    if (isMissingTableOrColumnError(evRes.error)) {
      rollCallTableMissing = true;
    } else {
      console.warn('Error fetching roll_call_evidences:', evRes.error);
    }
    for (const ev of readLocalEvidences(normSem, term.year)) {
      evidencesByKey[ev.evidenceKey] = ev;
    }
  } else {
    const dbList: RollCallEvidenceRecord[] = (evRes.data || []).map((row: any) => {
      const ctk = String(row.class_term_key || '');
      const sDate = String(row.session_date || '');
      const evKey = String(row.evidence_key || buildEvidenceKey(ctk, sDate));
      return {
        id: String(row.id),
        evidenceKey: evKey,
        classTermKey: ctk,
        semester: normSem,
        year: Number(row.year) || term.year,
        termCode: String(row.term_code || termCode),
        subjectCode: String(row.subject_code || '').trim().toUpperCase(),
        subjectName: String(row.subject_name || '').trim(),
        className: String(row.class_name || '').trim(),
        sessionDate: sDate,
        slotLabel: String(row.slot_label || ''),
        slotCount: Number(row.slot_count) || 1,
        room: String(row.room || ''),
        lecturers: String(row.lecturers || ''),
        attendanceStatusAtSave: String(row.attendance_status_at_save || ''),
        emlItems: Array.isArray(row.eml_items) ? (row.eml_items as ExamEvidenceEmailItem[]) : [],
        screenshots: Array.isArray(row.screenshots)
          ? (row.screenshots as ExamEvidenceScreenshot[])
          : [],
        notes: row.notes ? String(row.notes) : '',
        isStudentMarkup: Boolean(row.is_student_markup),
        updatedByEmail: row.updated_by_email || null,
        updatedAt: row.updated_at || undefined,
        isDirty: false,
      };
    });

    for (const ev of dbList) {
      evidencesByKey[ev.evidenceKey] = ev;
    }
    writeLocalEvidences(normSem, term.year, dbList);
  }

  return {
    term,
    rows,
    evidencesByKey,
    rollCallTableMissing,
    rawAttendanceCount: rawAttendance.length,
    rawSchedCount: rawScheds.length,
  };
}

export async function saveRollCallEvidenceRecord(
  record: RollCallEvidenceRecord,
  day: RollCallSessionDay,
  userEmail?: string
): Promise<{
  success: boolean;
  savedRecord?: RollCallEvidenceRecord;
  tableMissing?: boolean;
  error?: string;
}> {
  const nowIso = new Date().toISOString();
  const normSem = normalizeSeasonName(record.semester);
  const evKey = record.evidenceKey || buildEvidenceKey(record.classTermKey, day.date);

  const payload = {
    evidence_key: evKey,
    class_term_key: record.classTermKey,
    semester: normSem,
    year: record.year,
    term_code: record.termCode || formatSemesterYearToMmmYy(normSem, record.year),
    subject_code: record.subjectCode.trim().toUpperCase(),
    subject_name: record.subjectName.trim(),
    class_name: record.className.trim(),
    session_date: day.date,
    slot_label: day.slotLabel,
    slot_count: day.slotCount,
    room: day.roomDisplay || '',
    lecturers: day.lecturerDisplay,
    attendance_status_at_save: day.attendanceStatusLabel,
    eml_items: record.emlItems,
    screenshots: record.screenshots,
    notes: (record.notes || '').trim(),
    is_student_markup: Boolean(record.isStudentMarkup),
    updated_by_email: userEmail || null,
    updated_at: nowIso,
  };

  if (!isSupabaseConfigured()) {
    const localSaved: RollCallEvidenceRecord = {
      ...record,
      evidenceKey: evKey,
      sessionDate: day.date,
      slotLabel: day.slotLabel,
      slotCount: day.slotCount,
      room: day.roomDisplay || '',
      lecturers: day.lecturerDisplay,
      attendanceStatusAtSave: day.attendanceStatusLabel,
      isStudentMarkup: Boolean(record.isStudentMarkup),
      updatedByEmail: userEmail || null,
      updatedAt: nowIso,
      isDirty: false,
    };
    const existing = readLocalEvidences(normSem, record.year).filter(
      (e) => e.evidenceKey !== evKey
    );
    writeLocalEvidences(normSem, record.year, [localSaved, ...existing]);
    return { success: true, savedRecord: localSaved };
  }

  try {
    const { data, error } = await supabase
      .from('roll_call_evidences')
      .upsert([payload], { onConflict: 'evidence_key' })
      .select('*')
      .single();

    if (error) {
      if (isMissingTableOrColumnError(error)) {
        return {
          success: false,
          tableMissing: true,
          error:
            'Bảng "roll_call_evidences" chưa khớp schema mới trên Supabase. Vui lòng chạy lại SQL trong nút SQL Schema.',
        };
      }
      return { success: false, error: error.message };
    }

    const saved: RollCallEvidenceRecord = {
      id: String(data.id),
      evidenceKey: String(data.evidence_key || evKey),
      classTermKey: String(data.class_term_key),
      semester: normSem,
      year: Number(data.year) || record.year,
      termCode: String(data.term_code || payload.term_code),
      subjectCode: String(data.subject_code || payload.subject_code),
      subjectName: String(data.subject_name || payload.subject_name),
      className: String(data.class_name || payload.class_name),
      sessionDate: String(data.session_date || day.date),
      slotLabel: String(data.slot_label || day.slotLabel),
      slotCount: Number(data.slot_count) || day.slotCount,
      room: String(data.room || day.roomDisplay || ''),
      lecturers: String(data.lecturers || day.lecturerDisplay),
      attendanceStatusAtSave: String(data.attendance_status_at_save || day.attendanceStatusLabel),
      emlItems: Array.isArray(data.eml_items) ? data.eml_items : [],
      screenshots: Array.isArray(data.screenshots) ? data.screenshots : [],
      notes: data.notes ? String(data.notes) : '',
      isStudentMarkup: Boolean(data.is_student_markup),
      updatedByEmail: data.updated_by_email || null,
      updatedAt: data.updated_at || nowIso,
      isDirty: false,
    };

    const existing = readLocalEvidences(normSem, record.year).filter(
      (e) => e.evidenceKey !== saved.evidenceKey
    );
    writeLocalEvidences(normSem, record.year, [saved, ...existing]);

    return { success: true, savedRecord: saved };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Lỗi kết nối khi lưu Roll Call Evidence.' };
  }
}

export async function deleteRollCallEvidenceRecord(
  evidenceKey: string,
  semester: string,
  year: number
): Promise<{ success: boolean; error?: string }> {
  const normSem = normalizeSeasonName(semester);
  const existing = readLocalEvidences(normSem, year).filter(
    (e) => e.evidenceKey !== evidenceKey
  );
  writeLocalEvidences(normSem, year, existing);

  if (!isSupabaseConfigured()) {
    return { success: true };
  }

  try {
    const { error } = await supabase
      .from('roll_call_evidences')
      .delete()
      .eq('evidence_key', evidenceKey);
    if (error && !isMissingTableOrColumnError(error)) {
      return { success: false, error: error.message };
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Không thể xóa evidence.' };
  }
}

export function exportRollCallEvidenceSummaryCsv(
  rows: RollCallClassRow[],
  evidencesByKey: Record<string, RollCallEvidenceRecord>,
  termCode: string,
  onlyProxyRows: boolean
): void {
  const esc = (v: unknown) => {
    const s = String(v ?? '');
    if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };

  const headers = [
    'No.',
    'Term',
    'Subject Code',
    'Subject Name',
    'Class Name',
    'Session Date',
    'Slots',
    'Room',
    'Lecturers',
    'Session Content',
    'Attendance Status',
    'EML Count',
    'EML Subjects',
    'Screenshot Count',
    'Evidence Type',
    'Notes',
    'Last Updated',
  ];

  const csvRows: string[][] = [];
  let rowIndex = 1;

  for (const row of rows) {
    for (const day of row.sessionDays) {
      const ev = evidencesByKey[day.evidenceKey];
      const hasEv = Boolean(
        ev && (ev.emlItems.length > 0 || ev.screenshots.length > 0 || ev.notes.trim())
      );
      if (onlyProxyRows && !hasEv) continue;

      const evidenceType = !hasEv
        ? ''
        : ev?.isStudentMarkup
        ? 'Student mark-up'
        : 'Điểm danh hộ cả lớp';
      const emlSubjects = (ev?.emlItems || []).map((e) => e.subject || e.fileName).join(' | ');
      csvRows.push([
        String(rowIndex++),
        termCode,
        row.subjectCode,
        row.subjectName,
        row.className,
        `${day.dayOfWeek ? `${day.dayOfWeek}, ` : ''}${day.dateDisplay}`,
        day.slotLabel,
        day.roomDisplay,
        day.lecturerDisplay,
        day.sessionTitles.join(' | '),
        day.attendanceStatusLabel,
        String(ev?.emlItems.length || 0),
        emlSubjects,
        String(ev?.screenshots.length || 0),
        evidenceType,
        ev?.notes || '',
        ev?.updatedAt || '',
      ]);
    }
  }

  const csvContent =
    '\uFEFF' + [headers.map(esc).join(','), ...csvRows.map((r) => r.map(esc).join(','))].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Roll_Call_Attendance_Evidence_${termCode || 'Term'}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
