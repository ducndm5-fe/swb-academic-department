import { supabase, isSupabaseConfigured } from '../lib/supabase';
import {
  ExamCourseRow,
  ExamOfficerRole,
  ExamSchedSession,
  ExamScheduleRecord,
  ExamScheduleTermOption,
  ExamStudentRosterItem,
} from '../types/examSchedule';
import { ACADEMIC_SIGNER_OPTIONS } from '../utils/examDocuments/constants';
import {
  extractTimeRangeFromSlot,
  formatSlotIdsToTimeRange,
  normalizeDateToISO,
  normalizeRoomName,
} from '../utils/examDocuments/helpers';
import { buildDbLecturerLookup, DbLecturerRow, normalizeLocalUser } from '../utils/gcedSurvey/dbSync';
import {
  buildTermKey,
  formatSemesterYearToMmmYy,
  getTermSortOrder,
  normalizeSeasonName,
} from '../utils/gcedSurvey/termFormat';
import { isStudentActiveStatus } from '../utils/reschedule/conflictChecker';
import { normalizeIdentifier } from '../utils/reschedule/dateUtils';
import { parseSlotText } from '../utils/reschedule/scheduleLoader';
import { fetchAll } from '../utils/supabaseLoader';
import {
  loadCoreOfferingsForTerm,
  loadCorePeopleAsLecturerRows,
  loadCoreTerms,
} from './coreAcademicService';
import { isLegacyTablesHidden, recordBlockedLegacyRead } from './legacyHideConfig';

const LOCAL_STORAGE_KEY_PREFIX = 'swb_exam_schedules_v1_';

export const PROCTOR_2_OPTIONS = [
  { role: 'rep_duc' as const, shortLabel: 'Đức', name: 'Nguyễn Đăng Minh Đức' },
  { role: 'rep_ha' as const, shortLabel: 'Hạ', name: 'Đỗ Thanh Thu Hạ' },
] as const;

export const EXAM_OFFICER_OPTIONS = [
  ACADEMIC_SIGNER_OPTIONS.find((o) => o.id === 'rep_duc')!,
  ACADEMIC_SIGNER_OPTIONS.find((o) => o.id === 'rep_ha')!,
  ACADEMIC_SIGNER_OPTIONS.find((o) => o.id === 'academic_head')!,
];

export function getOfficerNameByRole(role: ExamOfficerRole): string {
  const found = EXAM_OFFICER_OPTIONS.find((o) => o.id === role);
  return found ? found.name : 'Nguyễn Đăng Minh Đức';
}

export function normalizeOfficerRole(raw?: string | null): ExamOfficerRole {
  const s = (raw || '').toLowerCase();
  if (s === 'academic_head' || s.includes('dương hoài lan') || s.includes('academic head')) {
    return 'academic_head';
  }
  if (s === 'rep_ha' || s.includes('thu hạ') || s === 'ha') return 'rep_ha';
  return 'rep_duc';
}

function isMissingTableError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const msg = (error.message || '').toLowerCase();
  return (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    msg.includes('could not find the table') ||
    msg.includes('does not exist')
  );
}

function readLocalSchedules(semester: string, year: number): ExamScheduleRecord[] {
  try {
    const key = `${LOCAL_STORAGE_KEY_PREFIX}${semester.toLowerCase()}_${year}`;
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalSchedules(semester: string, year: number, records: ExamScheduleRecord[]): void {
  try {
    const key = `${LOCAL_STORAGE_KEY_PREFIX}${semester.toLowerCase()}_${year}`;
    localStorage.setItem(key, JSON.stringify(records));
  } catch {
    // ignore storage errors
  }
}

/**
 * Queries distinct (semester, year) terms from normalized `terms` (with offerings),
 * falling back transparently to `course_list`, formatted strictly as `Mmm-YY`.
 */
export async function fetchExamScheduleTerms(): Promise<ExamScheduleTermOption[]> {
  const fallback: ExamScheduleTermOption[] = [
    {
      key: 'Fall|2026',
      semester: 'Fall',
      year: 2026,
      termCode: 'Sep-26',
      sortOrder: getTermSortOrder('Fall', 2026, ''),
    },
  ];

  if (!isSupabaseConfigured()) {
    return fallback;
  }

  try {
    const { terms } = await loadCoreTerms({ onlyWithOfferings: true });
    if (terms.length > 0) {
      return terms
        .map((t) => ({
          key: buildTermKey(t.semester, t.year, ''),
          semester: t.semester,
          year: t.year,
          termCode: t.termCode || formatSemesterYearToMmmYy(t.semester, t.year),
          sortOrder: getTermSortOrder(t.semester, t.year, ''),
        }))
        .sort((a, b) => b.sortOrder - a.sortOrder);
    }
    return fallback;
  } catch {
    return fallback;
  }
}

export interface ExamScheduleTermBundle {
  term: ExamScheduleTermOption;
  courses: ExamCourseRow[];
  sessions: ExamSchedSession[];
  studentsByClass: Map<string, ExamStudentRosterItem[]>;
  lecturerNames: string[];
  classMainLecturerMap: Map<string, string>;
  schedules: ExamScheduleRecord[];
  examSchedulesTableMissing: boolean;
}

export async function fetchExamScheduleTermBundle(
  term: ExamScheduleTermOption
): Promise<ExamScheduleTermBundle> {
  if (!isSupabaseConfigured()) {
    return {
      term,
      courses: [],
      sessions: [],
      studentsByClass: new Map(),
      lecturerNames: [],
      classMainLecturerMap: new Map(),
      schedules: readLocalSchedules(term.semester, term.year),
      examSchedulesTableMissing: false,
    };
  }

  const normSem = normalizeSeasonName(term.semester);

  const [coreOfferingsRes, coreLecturersRes, rawScheds, rawStudents, examSchedRes] =
    await Promise.all([
      loadCoreOfferingsForTerm({
        semester: normSem,
        year: term.year,
        termCode: term.termCode,
      }),
      loadCorePeopleAsLecturerRows(),
      fetchAll<any>((from, to) =>
        supabase
          .from('sched_list')
          .select('id, semester, year, class, desc, date, slot, lecturer1, lecturer2, room')
          .ilike('semester', normSem)
          .eq('year', term.year)
          .order('id', { ascending: true })
          .range(from, to)
      ),
      fetchAll<any>((from, to) =>
        supabase
          .from('std_list')
          .select('id, class, std_id_vn, name, status')
          .ilike('semester', normSem)
          .eq('year', term.year)
          .order('id', { ascending: true })
          .range(from, to)
      ),
      supabase
        .from('exam_schedules')
        .select('*')
        .ilike('semester', normSem)
        .eq('year', term.year)
        .order('exam_date', { ascending: true, nullsFirst: false })
        .order('created_at', { ascending: true }),
    ]);

  // Transparent fallback to legacy `course_list` / `lecturer` ONLY if core tables are empty/missing
  const legacyHidden = isLegacyTablesHidden();
  if (legacyHidden && coreOfferingsRes.offerings.length === 0) {
    recordBlockedLegacyRead('course_list', 'examScheduleService.loadExamTermBundle');
  }
  if (legacyHidden && coreLecturersRes.rows.length === 0) {
    recordBlockedLegacyRead('lecturer', 'examScheduleService.loadExamTermBundle');
  }
  const [legacyCourses, legacyLecturerRes] = await Promise.all([
    !legacyHidden && coreOfferingsRes.offerings.length === 0
      ? fetchAll<any>((from, to) =>
          supabase
            .from('course_list')
            .select(
              'id, semester, year, half, stt, class_name, subject_code, subject_name, lecturers, number_of_student, start_day, end_day'
            )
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

  const resolveName = (rawHandle?: string | null): string => {
    const clean = normalizeLocalUser(rawHandle);
    if (!clean || ['-', 'na', 'n/a', 'tba', 'none', 'null'].includes(clean)) return '';
    return lecturerLookup.get(clean)?.fullName || (rawHandle || '').trim();
  };

  // Deduplicate courses by className while preserving informative metadata
  const courseMap = new Map<string, ExamCourseRow>();
  if (coreOfferingsRes.offerings.length > 0) {
    for (const off of coreOfferingsRes.offerings) {
      const className = off.className;
      if (!className) continue;
      const key = normalizeIdentifier(className);
      if (courseMap.has(key)) continue;

      const resolvedLecturers = off.lecturerHandles
        .map((h) => resolveName(h))
        .filter(Boolean);

      courseMap.set(key, {
        key,
        stt: 0,
        subjectCode: off.subjectCode,
        subjectName: off.subjectName,
        className,
        semester: normSem,
        year: term.year,
        half: off.half,
        courseLecturers: Array.from(new Set(resolvedLecturers)),
        numberOfStudent: off.numberOfStudent,
        startDay: off.startDay,
        endDay: off.endDay,
      });
    }
  } else {
    for (const row of legacyCourses) {
      const className = String(row.class_name || '').trim();
      if (!className) continue;
      const key = normalizeIdentifier(className);
      if (courseMap.has(key)) continue;

      const rawLecHandles = String(row.lecturers || '')
        .split(/[,;/|]+/)
        .map((s) => resolveName(s))
        .filter(Boolean);

      const numStd = Number.parseInt(String(row.number_of_student ?? ''), 10);

      courseMap.set(key, {
        key,
        stt: 0,
        subjectCode: String(row.subject_code || '').trim().toUpperCase(),
        subjectName: String(row.subject_name || '').trim(),
        className,
        semester: normSem,
        year: term.year,
        half: String(row.half || '').trim(),
        courseLecturers: Array.from(new Set(rawLecHandles)),
        numberOfStudent: Number.isFinite(numStd) ? numStd : undefined,
        startDay: row.start_day ? String(row.start_day).trim() : undefined,
        endDay: row.end_day ? String(row.end_day).trim() : undefined,
      });
    }
  }

  const courses = Array.from(courseMap.values())
    .sort((a, b) => {
      const codeCmp = a.subjectCode.localeCompare(b.subjectCode);
      if (codeCmp !== 0) return codeCmp;
      return a.className.localeCompare(b.className);
    })
    .map((c, idx) => ({ ...c, stt: idx + 1 }));

  // Build schedule sessions with mapped full names & frequency for main class lecturer fallback
  const lecturerFreqByClass = new Map<string, Map<string, number>>();
  const sessions: ExamSchedSession[] = rawScheds.map((row) => {
    const className = String(row.class || '').trim();
    const normClass = normalizeIdentifier(className);
    const isoDate = normalizeDateToISO(String(row.date || ''), String(term.year));
    const slotParsed = parseSlotText(row.slot);
    const formattedSlot =
      slotParsed.slotIds.length > 0
        ? formatSlotIdsToTimeRange(slotParsed.slotIds)
        : row.slot
        ? extractTimeRangeFromSlot(String(row.slot))
        : '08:00 - 10:00';

    const lecturer1Raw = String(row.lecturer1 || '').trim();
    const lecturer2Raw = String(row.lecturer2 || '').trim();
    const lecturer1FullName = resolveName(lecturer1Raw);
    const lecturer2FullName = resolveName(lecturer2Raw);

    if (normClass && lecturer1FullName) {
      let freqMap = lecturerFreqByClass.get(normClass);
      if (!freqMap) {
        freqMap = new Map<string, number>();
        lecturerFreqByClass.set(normClass, freqMap);
      }
      freqMap.set(lecturer1FullName, (freqMap.get(lecturer1FullName) || 0) + 1);
    }

    const rawRoom = String(row.room || '').trim();
    const room = rawRoom ? normalizeRoomName(rawRoom) : '';

    return {
      id: String(row.id),
      className,
      date: isoDate,
      slotIds: slotParsed.slotIds,
      rawSlot: String(row.slot || '').trim(),
      formattedSlot,
      room,
      lecturer1Raw,
      lecturer1FullName,
      lecturer2Raw,
      lecturer2FullName,
      desc: String(row.desc || '').trim(),
    };
  });

  // Main lecturer per class (highest session count in sched_list -> fallback course_list.lecturers)
  const classMainLecturerMap = new Map<string, string>();
  for (const c of courses) {
    const freqMap = lecturerFreqByClass.get(c.key);
    if (freqMap && freqMap.size > 0) {
      const top = Array.from(freqMap.entries()).sort((a, b) => b[1] - a[1])[0][0];
      classMainLecturerMap.set(c.key, top);
    } else if (c.courseLecturers.length > 0) {
      classMainLecturerMap.set(c.key, c.courseLecturers[0]);
    }
  }

  // Build students grouped by normalized className
  const studentsByClass = new Map<string, ExamStudentRosterItem[]>();
  for (const row of rawStudents) {
    const className = String(row.class || '').trim();
    const normClass = normalizeIdentifier(className);
    if (!normClass) continue;
    const item: ExamStudentRosterItem = {
      studentId: String(row.std_id_vn || '').trim().toUpperCase(),
      fullName: String(row.name || '').trim(),
      className,
      isActive: isStudentActiveStatus(String(row.status || '')),
    };
    if (!item.studentId && !item.fullName) continue;
    const list = studentsByClass.get(normClass) || [];
    list.push(item);
    studentsByClass.set(normClass, list);
  }

  // Unique lecturer names for datalist autocomplete
  const lecturerNamesSet = new Set<string>();
  for (const entry of lecturerLookup.values()) {
    if (entry.fullName) lecturerNamesSet.add(entry.fullName);
  }
  for (const s of sessions) {
    if (s.lecturer1FullName) lecturerNamesSet.add(s.lecturer1FullName);
    if (s.lecturer2FullName) lecturerNamesSet.add(s.lecturer2FullName);
  }
  const lecturerNames = Array.from(lecturerNamesSet).sort((a, b) => a.localeCompare(b, 'vi'));

  // Map existing exam_schedules
  let schedules: ExamScheduleRecord[] = [];
  let examSchedulesTableMissing = false;

  if (examSchedRes.error) {
    if (isMissingTableError(examSchedRes.error)) {
      examSchedulesTableMissing = true;
      schedules = readLocalSchedules(term.semester, term.year);
    } else {
      console.warn('Error fetching exam_schedules:', examSchedRes.error);
      schedules = readLocalSchedules(term.semester, term.year);
    }
  } else {
    schedules = (examSchedRes.data || []).map((row: any) => {
      const role = normalizeOfficerRole(row.academic_officer_role);
      const examDate = row.exam_date ? normalizeDateToISO(String(row.exam_date), String(term.year)) : '';
      const matched = examDate
        ? matchSchedSessionForExamDate(String(row.class_name || ''), examDate, sessions)
        : null;

      return {
        id: String(row.id),
        isNew: false,
        isDirty: false,
        semester: normSem,
        year: Number(row.year) || term.year,
        termCode: String(row.term_code || term.termCode),
        subjectCode: String(row.subject_code || '').trim().toUpperCase(),
        subjectName: String(row.subject_name || '').trim(),
        className: String(row.class_name || '').trim(),
        examTitle: String(row.exam_title || '').trim().toUpperCase(),
        examDate,
        examSlot: extractTimeRangeFromSlot(String(row.exam_slot || '08:00 - 10:00')),
        examRoom: String(row.exam_room || ''),
        proctor1: String(row.proctor_1 || ''),
        proctor2: String(row.proctor_2 || ''),
        academicOfficerRole: role,
        academicOfficerName: String(row.academic_officer_name || getOfficerNameByRole(role)),
        notes: row.notes ? String(row.notes) : '',
        matchedSchedSessionId: matched?.id || null,
        isMatchedSchedDate: Boolean(matched),
        updatedAt: row.updated_at || undefined,
      };
    });
    writeLocalSchedules(term.semester, term.year, schedules);
  }

  return {
    term,
    courses,
    sessions,
    studentsByClass,
    lecturerNames,
    classMainLecturerMap,
    schedules,
    examSchedulesTableMissing,
  };
}

/**
 * Matches a class & examDate against sched_list sessions for that term.
 */
export function matchSchedSessionForExamDate(
  className: string,
  examDateISO: string,
  sessions: ExamSchedSession[]
): ExamSchedSession | null {
  if (!className || !examDateISO) return null;
  const targetNorm = normalizeIdentifier(className);
  const exact = sessions.find(
    (s) => normalizeIdentifier(s.className) === targetNorm && s.date === examDateISO
  );
  return exact || null;
}

export async function saveExamScheduleRecord(
  record: ExamScheduleRecord,
  userEmail?: string
): Promise<{
  success: boolean;
  savedRecord?: ExamScheduleRecord;
  tableMissing?: boolean;
  error?: string;
}> {
  const cleanTitle = (record.examTitle || '').trim().toUpperCase();
  if (!cleanTitle) {
    return { success: false, error: 'Exam Title (*) is required.' };
  }

  const officerRole = normalizeOfficerRole(record.academicOfficerRole);
  const officerName = record.academicOfficerName || getOfficerNameByRole(officerRole);
  const nowIso = new Date().toISOString();

  const payload = {
    semester: normalizeSeasonName(record.semester),
    year: record.year,
    term_code: record.termCode || formatSemesterYearToMmmYy(record.semester, record.year),
    subject_code: record.subjectCode.trim().toUpperCase(),
    subject_name: record.subjectName.trim(),
    class_name: record.className.trim(),
    exam_title: cleanTitle,
    exam_date: record.examDate ? record.examDate : null,
    exam_slot: extractTimeRangeFromSlot(record.examSlot) || '08:00 - 10:00',
    exam_room: record.examRoom.trim(),
    proctor_1: record.proctor1.trim(),
    proctor_2: record.proctor2.trim(),
    academic_officer_role: officerRole,
    academic_officer_name: officerName,
    notes: (record.notes || '').trim(),
    created_by_email: userEmail || null,
    updated_at: nowIso,
  };

  if (!isSupabaseConfigured()) {
    const localSaved: ExamScheduleRecord = {
      ...record,
      examTitle: cleanTitle,
      academicOfficerRole: officerRole,
      academicOfficerName: officerName,
      isNew: false,
      isDirty: false,
      updatedAt: nowIso,
    };
    return { success: true, savedRecord: localSaved };
  }

  try {
    const isLocalDraft = record.isNew || record.id.startsWith('draft_');
    const query = isLocalDraft
      ? supabase.from('exam_schedules').insert([payload]).select('*').single()
      : supabase.from('exam_schedules').update(payload).eq('id', record.id).select('*').single();

    const { data, error } = await query;

    if (error) {
      if (isMissingTableError(error)) {
        return {
          success: false,
          tableMissing: true,
          error: 'Bảng "exam_schedules" chưa tồn tại trên Supabase. Vui lòng chạy SQL tạo bảng.',
        };
      }
      return { success: false, error: error.message };
    }

    const saved: ExamScheduleRecord = {
      ...record,
      id: String(data.id),
      examTitle: String(data.exam_title || cleanTitle).toUpperCase(),
      examDate: data.exam_date ? normalizeDateToISO(String(data.exam_date), String(record.year)) : '',
      examSlot: extractTimeRangeFromSlot(String(data.exam_slot || payload.exam_slot)),
      examRoom: String(data.exam_room || ''),
      proctor1: String(data.proctor_1 || ''),
      proctor2: String(data.proctor_2 || ''),
      academicOfficerRole: normalizeOfficerRole(data.academic_officer_role),
      academicOfficerName: String(data.academic_officer_name || officerName),
      notes: data.notes ? String(data.notes) : '',
      isNew: false,
      isDirty: false,
      updatedAt: data.updated_at || nowIso,
    };

    return { success: true, savedRecord: saved };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Network error while saving exam schedule.' };
  }
}

export async function deleteExamScheduleRecord(
  record: ExamScheduleRecord
): Promise<{ success: boolean; error?: string }> {
  if (record.isNew || record.id.startsWith('draft_') || !isSupabaseConfigured()) {
    return { success: true };
  }

  try {
    const { error } = await supabase.from('exam_schedules').delete().eq('id', record.id);
    if (error && !isMissingTableError(error)) {
      return { success: false, error: error.message };
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error deleting exam schedule.' };
  }
}

export function exportExamSchedulesToCsv(
  records: ExamScheduleRecord[],
  courses: ExamCourseRow[],
  termCode: string
): void {
  const esc = (v: unknown) => {
    const s = String(v ?? '');
    if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };

  const courseOrder = new Map<string, ExamCourseRow>();
  courses.forEach((c) => courseOrder.set(normalizeIdentifier(c.className), c));

  const headers = [
    'No.',
    'Term',
    'Subject Code',
    'Subject Name',
    'Class Name',
    'Exam Title',
    'Exam Date',
    'Exam Slot',
    'Exam Room',
    'Proctor 1',
    'Proctor 2',
    'Academic Officer',
  ];

  const rows: string[][] = [];
  let rowNo = 1;

  for (const c of courses) {
    const classExams = records.filter(
      (r) => normalizeIdentifier(r.className) === normalizeIdentifier(c.className)
    );
    if (classExams.length === 0) {
      rows.push([
        String(rowNo++),
        termCode,
        c.subjectCode,
        c.subjectName,
        c.className,
        '',
        '',
        '',
        '',
        '',
        '',
        '',
      ]);
    } else {
      for (const ex of classExams) {
        rows.push([
          String(rowNo++),
          termCode,
          ex.subjectCode,
          ex.subjectName,
          ex.className,
          ex.examTitle,
          ex.examDate,
          ex.examSlot,
          ex.examRoom,
          ex.proctor1,
          ex.proctor2,
          ex.academicOfficerName,
        ]);
      }
    }
  }

  const csvContent =
    '\uFEFF' + [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Exam_Schedule_${termCode || 'All'}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
