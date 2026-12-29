import { supabase, isSupabaseConfigured } from '../lib/supabase';
import {
  ExamEvidenceEmailItem,
  ExamEvidenceRecord,
  ExamEvidenceScreenshot,
} from '../types/examEvidence';
import { ExamScheduleRecord, ExamScheduleTermOption } from '../types/examSchedule';
import { extractTimeRangeFromSlot, normalizeDateToISO } from '../utils/examDocuments/helpers';
import {
  buildTermKey,
  formatSemesterYearToMmmYy,
  getTermSortOrder,
  normalizeSeasonName,
} from '../utils/gcedSurvey/termFormat';
import { fetchExamScheduleTerms, getOfficerNameByRole, normalizeOfficerRole } from './examScheduleService';

const LOCAL_EVIDENCE_PREFIX = 'swb_exam_evidences_v1_';
const LOCAL_SCHED_PREFIX = 'swb_exam_schedules_v1_';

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

function readLocalEvidences(semester: string, year: number): ExamEvidenceRecord[] {
  try {
    const key = `${LOCAL_EVIDENCE_PREFIX}${semester.toLowerCase()}_${year}`;
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalEvidences(semester: string, year: number, records: ExamEvidenceRecord[]): void {
  try {
    const key = `${LOCAL_EVIDENCE_PREFIX}${semester.toLowerCase()}_${year}`;
    localStorage.setItem(key, JSON.stringify(records));
  } catch {
    // ignore quota errors
  }
}

function readLocalSchedules(semester: string, year: number): ExamScheduleRecord[] {
  try {
    const key = `${LOCAL_SCHED_PREFIX}${semester.toLowerCase()}_${year}`;
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function fetchExamEvidenceTerms(): Promise<ExamScheduleTermOption[]> {
  const baseTerms = await fetchExamScheduleTerms();
  if (!isSupabaseConfigured()) return baseTerms;

  try {
    const { data, error } = await supabase
      .from('exam_schedules')
      .select('semester, year')
      .limit(1000);

    if (error || !data) return baseTerms;

    const map = new Map<string, ExamScheduleTermOption>();
    for (const t of baseTerms) {
      map.set(t.key, t);
    }

    for (const row of data) {
      const sem = normalizeSeasonName(row.semester);
      const yr = Number(row.year);
      if (!sem || Number.isNaN(yr)) continue;
      const key = buildTermKey(sem, yr, '');
      if (!map.has(key)) {
        map.set(key, {
          key,
          semester: sem,
          year: yr,
          termCode: formatSemesterYearToMmmYy(sem, yr),
          sortOrder: getTermSortOrder(sem, yr, ''),
        });
      }
    }

    return Array.from(map.values()).sort((a, b) => b.sortOrder - a.sortOrder);
  } catch {
    return baseTerms;
  }
}

export interface ExamEvidenceBundle {
  term: ExamScheduleTermOption;
  schedules: ExamScheduleRecord[];
  evidencesByScheduleId: Record<string, ExamEvidenceRecord>;
  examSchedulesTableMissing: boolean;
  examEvidencesTableMissing: boolean;
}

export async function fetchExamEvidenceBundle(
  term: ExamScheduleTermOption
): Promise<ExamEvidenceBundle> {
  const normSem = normalizeSeasonName(term.semester);

  if (!isSupabaseConfigured()) {
    const localScheds = readLocalSchedules(normSem, term.year);
    const localEvidences = readLocalEvidences(normSem, term.year);
    const map: Record<string, ExamEvidenceRecord> = {};
    for (const ev of localEvidences) {
      map[ev.examScheduleId] = ev;
    }
    return {
      term,
      schedules: localScheds,
      evidencesByScheduleId: map,
      examSchedulesTableMissing: false,
      examEvidencesTableMissing: false,
    };
  }

  const [schedRes, evRes] = await Promise.all([
    supabase
      .from('exam_schedules')
      .select('*')
      .ilike('semester', normSem)
      .eq('year', term.year)
      .order('exam_date', { ascending: true, nullsFirst: false })
      .order('subject_code', { ascending: true })
      .order('class_name', { ascending: true }),
    supabase
      .from('exam_evidences')
      .select('*')
      .ilike('semester', normSem)
      .eq('year', term.year)
      .order('updated_at', { ascending: false }),
  ]);

  let examSchedulesTableMissing = false;
  let schedules: ExamScheduleRecord[] = [];

  if (schedRes.error) {
    if (isMissingTableError(schedRes.error)) {
      examSchedulesTableMissing = true;
    } else {
      console.warn('Error fetching exam_schedules for evidence:', schedRes.error);
    }
    schedules = readLocalSchedules(normSem, term.year);
  } else {
    schedules = (schedRes.data || []).map((row: any) => {
      const role = normalizeOfficerRole(row.academic_officer_role);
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
        examDate: row.exam_date ? normalizeDateToISO(String(row.exam_date), String(term.year)) : '',
        examSlot: extractTimeRangeFromSlot(String(row.exam_slot || '08:00 - 10:00')),
        examRoom: String(row.exam_room || ''),
        proctor1: String(row.proctor_1 || ''),
        proctor2: String(row.proctor_2 || ''),
        academicOfficerRole: role,
        academicOfficerName: String(row.academic_officer_name || getOfficerNameByRole(role)),
        notes: row.notes ? String(row.notes) : '',
        updatedAt: row.updated_at || undefined,
      };
    });
  }

  let examEvidencesTableMissing = false;
  const evidencesByScheduleId: Record<string, ExamEvidenceRecord> = {};

  if (evRes.error) {
    if (isMissingTableError(evRes.error)) {
      examEvidencesTableMissing = true;
    } else {
      console.warn('Error fetching exam_evidences:', evRes.error);
    }
    for (const ev of readLocalEvidences(normSem, term.year)) {
      evidencesByScheduleId[ev.examScheduleId] = ev;
    }
  } else {
    const dbList: ExamEvidenceRecord[] = (evRes.data || []).map((row: any) => ({
      id: String(row.id),
      examScheduleId: String(row.exam_schedule_id),
      semester: normSem,
      year: Number(row.year) || term.year,
      termCode: String(row.term_code || term.termCode),
      subjectCode: String(row.subject_code || '').trim().toUpperCase(),
      subjectName: String(row.subject_name || '').trim(),
      className: String(row.class_name || '').trim(),
      examTitle: String(row.exam_title || '').trim().toUpperCase(),
      emlItems: Array.isArray(row.eml_items) ? (row.eml_items as ExamEvidenceEmailItem[]) : [],
      screenshots: Array.isArray(row.screenshots)
        ? (row.screenshots as ExamEvidenceScreenshot[])
        : [],
      notes: row.notes ? String(row.notes) : '',
      updatedByEmail: row.updated_by_email || null,
      updatedAt: row.updated_at || undefined,
      isDirty: false,
    }));

    for (const ev of dbList) {
      evidencesByScheduleId[ev.examScheduleId] = ev;
    }
    writeLocalEvidences(normSem, term.year, dbList);
  }

  return {
    term,
    schedules,
    evidencesByScheduleId,
    examSchedulesTableMissing,
    examEvidencesTableMissing,
  };
}

export async function saveExamEvidenceRecord(
  record: ExamEvidenceRecord,
  userEmail?: string
): Promise<{
  success: boolean;
  savedRecord?: ExamEvidenceRecord;
  tableMissing?: boolean;
  error?: string;
}> {
  const nowIso = new Date().toISOString();
  const normSem = normalizeSeasonName(record.semester);
  const payload = {
    exam_schedule_id: record.examScheduleId,
    semester: normSem,
    year: record.year,
    term_code: record.termCode || formatSemesterYearToMmmYy(normSem, record.year),
    subject_code: record.subjectCode.trim().toUpperCase(),
    subject_name: record.subjectName.trim(),
    class_name: record.className.trim(),
    exam_title: record.examTitle.trim().toUpperCase(),
    eml_items: record.emlItems,
    screenshots: record.screenshots,
    notes: (record.notes || '').trim(),
    updated_by_email: userEmail || null,
    updated_at: nowIso,
  };

  if (!isSupabaseConfigured()) {
    const localSaved: ExamEvidenceRecord = {
      ...record,
      updatedByEmail: userEmail || null,
      updatedAt: nowIso,
      isDirty: false,
    };
    const existing = readLocalEvidences(normSem, record.year).filter(
      (e) => e.examScheduleId !== record.examScheduleId
    );
    writeLocalEvidences(normSem, record.year, [localSaved, ...existing]);
    return { success: true, savedRecord: localSaved };
  }

  try {
    const { data, error } = await supabase
      .from('exam_evidences')
      .upsert([payload], { onConflict: 'exam_schedule_id' })
      .select('*')
      .single();

    if (error) {
      if (isMissingTableError(error)) {
        return {
          success: false,
          tableMissing: true,
          error: 'Bảng "exam_evidences" chưa tồn tại trên Supabase. Vui lòng chạy SQL tạo bảng.',
        };
      }
      return { success: false, error: error.message };
    }

    const saved: ExamEvidenceRecord = {
      id: String(data.id),
      examScheduleId: String(data.exam_schedule_id),
      semester: normSem,
      year: Number(data.year) || record.year,
      termCode: String(data.term_code || payload.term_code),
      subjectCode: String(data.subject_code || payload.subject_code),
      subjectName: String(data.subject_name || payload.subject_name),
      className: String(data.class_name || payload.class_name),
      examTitle: String(data.exam_title || payload.exam_title),
      emlItems: Array.isArray(data.eml_items) ? data.eml_items : [],
      screenshots: Array.isArray(data.screenshots) ? data.screenshots : [],
      notes: data.notes ? String(data.notes) : '',
      updatedByEmail: data.updated_by_email || null,
      updatedAt: data.updated_at || nowIso,
      isDirty: false,
    };

    const existing = readLocalEvidences(normSem, record.year).filter(
      (e) => e.examScheduleId !== saved.examScheduleId
    );
    writeLocalEvidences(normSem, record.year, [saved, ...existing]);

    return { success: true, savedRecord: saved };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Lỗi kết nối khi lưu Exam Evidence.' };
  }
}

export async function deleteExamEvidenceRecord(
  examScheduleId: string,
  semester: string,
  year: number
): Promise<{ success: boolean; error?: string }> {
  const normSem = normalizeSeasonName(semester);
  const existing = readLocalEvidences(normSem, year).filter(
    (e) => e.examScheduleId !== examScheduleId
  );
  writeLocalEvidences(normSem, year, existing);

  if (!isSupabaseConfigured()) {
    return { success: true };
  }

  try {
    const { error } = await supabase
      .from('exam_evidences')
      .delete()
      .eq('exam_schedule_id', examScheduleId);
    if (error && !isMissingTableError(error)) {
      return { success: false, error: error.message };
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Không thể xóa evidence.' };
  }
}

export function downloadEmailEvidenceItem(item: ExamEvidenceEmailItem): void {
  if (item.fileType === 'msg' && item.rawContent.startsWith('data:')) {
    const a = document.createElement('a');
    a.href = item.rawContent;
    a.download = item.fileName.endsWith('.msg') ? item.fileName : `${item.fileName}.msg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return;
  }

  const blob = new Blob([item.rawContent], { type: 'message/rfc822;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = item.fileName.endsWith('.eml') ? item.fileName : `${item.fileName}.eml`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportExamEvidenceSummaryCsv(
  schedules: ExamScheduleRecord[],
  evidencesByScheduleId: Record<string, ExamEvidenceRecord>,
  termCode: string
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
    'Exam Title',
    'Exam Date',
    'Exam Time',
    'Room',
    'Proctor 1',
    'Proctor 2',
    'Academic Officer',
    'EML Count',
    'EML Subjects',
    'Screenshot Count',
    'Notes',
    'Last Updated',
  ];

  const rows = schedules.map((s, idx) => {
    const ev = evidencesByScheduleId[s.id];
    const emlSubjects = (ev?.emlItems || []).map((e) => e.subject || e.fileName).join(' | ');
    return [
      String(idx + 1),
      termCode,
      s.subjectCode,
      s.subjectName,
      s.className,
      s.examTitle,
      s.examDate,
      s.examSlot,
      s.examRoom,
      s.proctor1,
      s.proctor2,
      s.academicOfficerName,
      String(ev?.emlItems.length || 0),
      emlSubjects,
      String(ev?.screenshots.length || 0),
      ev?.notes || '',
      ev?.updatedAt || '',
    ];
  });

  const csvContent =
    '\uFEFF' + [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Exam_Evidence_${termCode || 'Term'}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
