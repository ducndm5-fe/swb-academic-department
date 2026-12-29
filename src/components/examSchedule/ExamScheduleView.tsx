import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CalendarRange,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Database,
  Download,
  FileCheck2,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Search,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../AuthGate';
import {
  ExamCourseRow,
  ExamDocumentsHandoff,
  ExamOfficerRole,
  ExamSchedSession,
  ExamScheduleRecord,
  ExamScheduleTermOption,
  ExamStudentRosterItem,
} from '../../types/examSchedule';
import {
  deleteExamScheduleRecord,
  EXAM_OFFICER_OPTIONS,
  exportExamSchedulesToCsv,
  fetchExamScheduleTermBundle,
  fetchExamScheduleTerms,
  getOfficerNameByRole,
  matchSchedSessionForExamDate,
  PROCTOR_2_OPTIONS,
  saveExamScheduleRecord,
} from '../../services/examScheduleService';
import { ALL_EXAM_ROOMS } from '../../utils/examDocuments/constants';
import {
  extractTimeRangeFromSlot,
  formatDateVN,
  formatExamStudentList,
  formatTimeRangeToExamSlot,
} from '../../utils/examDocuments/helpers';
import { normalizeIdentifier } from '../../utils/reschedule/dateUtils';
import { Button, EmptyState, ErrorCard, ModalShell, SectionCard } from '../ui';

const EXAM_TITLE_PRESETS = [
  'PROGRESS TEST 1',
  'PROGRESS TEST 2',
  'MIDTERM EXAM',
  'FINAL EXAM',
  'LAB TEST 1',
  'LAB TEST 2',
  'PRACTICAL TEST',
  'ORAL PRESENTATION',
];

const TIME_RANGE_PRESETS = [
  '08:00 - 10:00',
  '10:00 - 12:00',
  '13:00 - 15:00',
  '15:00 - 17:00',
  '08:00 - 09:00',
  '09:00 - 10:00',
  '10:00 - 11:00',
  '13:00 - 14:00',
  '14:00 - 15:00',
  '15:00 - 16:00',
];

function splitTimeRange(raw?: string): { start: string; end: string } {
  const clean = extractTimeRangeFromSlot(raw);
  const m = clean.match(/^(\d{2}:\d{2})\s*-\s*(\d{2}:\d{2})$/);
  if (m) return { start: m[1], end: m[2] };
  return { start: '08:00', end: '10:00' };
}

const EXAM_SCHEDULES_SQL = `CREATE TABLE IF NOT EXISTS public.exam_schedules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    semester TEXT NOT NULL,
    year INTEGER NOT NULL,
    term_code TEXT NOT NULL,
    subject_code TEXT NOT NULL,
    subject_name TEXT NOT NULL,
    class_name TEXT NOT NULL,
    exam_title TEXT NOT NULL,
    exam_date DATE,
    exam_slot TEXT NOT NULL DEFAULT '08:00 - 10:00',
    exam_room TEXT NOT NULL DEFAULT '',
    proctor_1 TEXT NOT NULL DEFAULT '',
    proctor_2 TEXT NOT NULL DEFAULT '',
    academic_officer_role TEXT NOT NULL DEFAULT 'rep_duc' CHECK (academic_officer_role IN ('academic_head', 'rep_duc', 'rep_ha')),
    academic_officer_name TEXT NOT NULL DEFAULT 'Nguyễn Đăng Minh Đức',
    notes TEXT DEFAULT '',
    created_by TEXT,
    created_by_email TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- Nếu bạn đã tạo bảng trước đó, chạy thêm 2 dòng dưới để mở rộng thêm Academic Head:
ALTER TABLE public.exam_schedules DROP CONSTRAINT IF EXISTS exam_schedules_academic_officer_role_check;
ALTER TABLE public.exam_schedules ADD CONSTRAINT exam_schedules_academic_officer_role_check CHECK (academic_officer_role IN ('academic_head', 'rep_duc', 'rep_ha'));

CREATE INDEX IF NOT EXISTS idx_exam_schedules_term ON public.exam_schedules (semester, year);
CREATE INDEX IF NOT EXISTS idx_exam_schedules_class ON public.exam_schedules (class_name);

ALTER TABLE public.exam_schedules ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow read exam_schedules" ON public.exam_schedules;
CREATE POLICY "Allow read exam_schedules" ON public.exam_schedules FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "Allow insert exam_schedules" ON public.exam_schedules;
CREATE POLICY "Allow insert exam_schedules" ON public.exam_schedules FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "Allow update exam_schedules" ON public.exam_schedules;
CREATE POLICY "Allow update exam_schedules" ON public.exam_schedules FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "Allow delete exam_schedules" ON public.exam_schedules;
CREATE POLICY "Allow delete exam_schedules" ON public.exam_schedules FOR DELETE TO anon, authenticated USING (true);`;

interface ExamScheduleViewProps {
  onCreateExamDocuments: (handoff: ExamDocumentsHandoff) => void;
}

export const ExamScheduleView: React.FC<ExamScheduleViewProps> = ({ onCreateExamDocuments }) => {
  const auth = useAuth();

  const [terms, setTerms] = useState<ExamScheduleTermOption[]>([]);
  const [selectedTermKey, setSelectedTermKey] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tableMissing, setTableMissing] = useState<boolean>(false);
  const [isSqlModalOpen, setIsSqlModalOpen] = useState<boolean>(false);
  const [sqlCopied, setSqlCopied] = useState<boolean>(false);

  const [courses, setCourses] = useState<ExamCourseRow[]>([]);
  const [sessions, setSessions] = useState<ExamSchedSession[]>([]);
  const [studentsByClass, setStudentsByClass] = useState<Map<string, ExamStudentRosterItem[]>>(
    new Map()
  );
  const [lecturerNames, setLecturerNames] = useState<string[]>([]);
  const [classMainLecturerMap, setClassMainLecturerMap] = useState<Map<string, string>>(new Map());
  const [exams, setExams] = useState<ExamScheduleRecord[]>([]);

  const [expandedClassKeys, setExpandedClassKeys] = useState<Set<string>>(new Set());
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [examFilterMode, setExamFilterMode] = useState<'all' | 'with_exams' | 'no_exams'>('all');

  const [savingIds, setSavingIds] = useState<Set<string>>(new Set());
  const [isSavingAll, setIsSavingAll] = useState<boolean>(false);
  const [savedToast, setSavedToast] = useState<string | null>(null);
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [pendingDeleteExam, setPendingDeleteExam] = useState<ExamScheduleRecord | null>(null);

  const selectedTerm = useMemo(
    () => terms.find((t) => t.key === selectedTermKey) ?? terms[0] ?? null,
    [terms, selectedTermKey]
  );

  const loadTermBundle = useCallback(async (term: ExamScheduleTermOption) => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const bundle = await fetchExamScheduleTermBundle(term);
      setCourses(bundle.courses);
      setSessions(bundle.sessions);
      setStudentsByClass(bundle.studentsByClass);
      setLecturerNames(bundle.lecturerNames);
      setClassMainLecturerMap(bundle.classMainLecturerMap);
      setExams(bundle.schedules);
      setTableMissing(bundle.examSchedulesTableMissing);

      // Auto-expand classes that already have exams configured
      const initialExpanded = new Set<string>();
      for (const ex of bundle.schedules) {
        initialExpanded.add(normalizeIdentifier(ex.className));
      }
      setExpandedClassKeys(initialExpanded);
      setRowErrors({});
    } catch (err: any) {
      setLoadError(err?.message || 'Không thể tải dữ liệu Course list & Exam schedule.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const init = async () => {
      setIsLoading(true);
      const available = await fetchExamScheduleTerms();
      if (!active) return;
      setTerms(available);
      const first = available[0];
      if (first) {
        setSelectedTermKey(first.key);
        await loadTermBundle(first);
      } else {
        setIsLoading(false);
      }
    };
    init();
    return () => {
      active = false;
    };
  }, [loadTermBundle]);

  const handleSelectTerm = (nextKey: string) => {
    setSelectedTermKey(nextKey);
    const term = terms.find((t) => t.key === nextKey);
    if (term) {
      loadTermBundle(term);
    }
  };

  const handleRefresh = () => {
    if (selectedTerm) {
      loadTermBundle(selectedTerm);
    }
  };

  // Group exams & sessions by normalized class key
  const examsByClass = useMemo(() => {
    const map = new Map<string, ExamScheduleRecord[]>();
    for (const ex of exams) {
      const k = normalizeIdentifier(ex.className);
      const arr = map.get(k) || [];
      arr.push(ex);
      map.set(k, arr);
    }
    return map;
  }, [exams]);

  const sessionsByClass = useMemo(() => {
    const map = new Map<string, ExamSchedSession[]>();
    for (const s of sessions) {
      const k = normalizeIdentifier(s.className);
      const arr = map.get(k) || [];
      arr.push(s);
      map.set(k, arr);
    }
    for (const arr of map.values()) {
      arr.sort((a, b) => a.date.localeCompare(b.date));
    }
    return map;
  }, [sessions]);

  const filteredCourses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return courses.filter((c) => {
      const classExams = examsByClass.get(c.key) || [];
      if (examFilterMode === 'with_exams' && classExams.length === 0) return false;
      if (examFilterMode === 'no_exams' && classExams.length > 0) return false;

      if (!q) return true;
      if (
        c.subjectCode.toLowerCase().includes(q) ||
        c.subjectName.toLowerCase().includes(q) ||
        c.className.toLowerCase().includes(q) ||
        c.courseLecturers.some((l) => l.toLowerCase().includes(q))
      ) {
        return true;
      }
      return classExams.some(
        (ex) =>
          ex.examTitle.toLowerCase().includes(q) ||
          ex.proctor1.toLowerCase().includes(q) ||
          ex.proctor2.toLowerCase().includes(q) ||
          ex.examRoom.toLowerCase().includes(q)
      );
    });
  }, [courses, examsByClass, searchQuery, examFilterMode]);

  const dirtyCount = useMemo(
    () => exams.filter((e) => e.isDirty || e.isNew).length,
    [exams]
  );

  const toggleClassExpand = (classKey: string) => {
    setExpandedClassKeys((prev) => {
      const next = new Set(prev);
      if (next.has(classKey)) {
        next.delete(classKey);
      } else {
        next.add(classKey);
      }
      return next;
    });
  };

  const showToast = (msg: string) => {
    setSavedToast(msg);
    setTimeout(() => {
      setSavedToast((cur) => (cur === msg ? null : cur));
    }, 3200);
  };

  // Create a new child exam row inside a class
  const handleCreateChildExam = (course: ExamCourseRow) => {
    if (!selectedTerm) return;
    const defaultProctor1 = classMainLecturerMap.get(course.key) || course.courseLecturers[0] || '';
    const newId = `draft_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    const draft: ExamScheduleRecord = {
      id: newId,
      isNew: true,
      isDirty: true,
      semester: selectedTerm.semester,
      year: selectedTerm.year,
      termCode: selectedTerm.termCode,
      subjectCode: course.subjectCode,
      subjectName: course.subjectName,
      className: course.className,
      examTitle: '',
      examDate: '',
      examSlot: '08:00 - 10:00',
      examRoom: '',
      proctor1: defaultProctor1,
      proctor2: '',
      academicOfficerRole: 'rep_duc',
      academicOfficerName: getOfficerNameByRole('rep_duc'),
      notes: '',
      isMatchedSchedDate: false,
    };

    setExams((prev) => [...prev, draft]);
    setExpandedClassKeys((prev) => new Set(prev).add(course.key));
  };

  // Handle exam field updates with automatic sched_list matching when examDate changes
  const handleUpdateExamField = (
    examId: string,
    patch: Partial<ExamScheduleRecord>,
    course?: ExamCourseRow
  ) => {
    setRowErrors((prev) => {
      if (!prev[examId]) return prev;
      const next = { ...prev };
      delete next[examId];
      return next;
    });

    setExams((prev) =>
      prev.map((item) => {
        if (item.id !== examId) return item;
        const updated: ExamScheduleRecord = {
          ...item,
          ...patch,
          isDirty: true,
        };

        if (patch.examTitle !== undefined) {
          updated.examTitle = patch.examTitle.toUpperCase();
        }

        if (patch.proctor2 !== undefined) {
          if (patch.proctor2 === 'Nguyễn Đăng Minh Đức') {
            updated.academicOfficerRole = 'rep_ha';
            updated.academicOfficerName = getOfficerNameByRole('rep_ha');
          } else if (patch.proctor2 === 'Đỗ Thanh Thu Hạ') {
            updated.academicOfficerRole = 'rep_duc';
            updated.academicOfficerName = getOfficerNameByRole('rep_duc');
          }
        }

        if (patch.academicOfficerRole !== undefined) {
          updated.academicOfficerName = getOfficerNameByRole(patch.academicOfficerRole);
          // Avoid selecting the same officer in both Proctor 2 and Academic Officer
          if (
            patch.academicOfficerRole === 'rep_duc' &&
            updated.proctor2 === 'Nguyễn Đăng Minh Đức'
          ) {
            updated.proctor2 = 'Đỗ Thanh Thu Hạ';
          } else if (
            patch.academicOfficerRole === 'rep_ha' &&
            updated.proctor2 === 'Đỗ Thanh Thu Hạ'
          ) {
            updated.proctor2 = 'Nguyễn Đăng Minh Đức';
          }
        }

        if (patch.examDate !== undefined) {
          const nextDate = patch.examDate;
          const matchedSession = nextDate
            ? matchSchedSessionForExamDate(item.className, nextDate, sessions)
            : null;
          const classKey = normalizeIdentifier(item.className);
          const fallbackMainLecturer =
            classMainLecturerMap.get(classKey) || course?.courseLecturers[0] || '';

          if (matchedSession) {
            updated.matchedSchedSessionId = matchedSession.id;
            updated.isMatchedSchedDate = true;
            updated.proctor1 = matchedSession.lecturer1FullName || fallbackMainLecturer;
            updated.examRoom = matchedSession.room;
            updated.examSlot = matchedSession.formattedSlot;
          } else {
            updated.matchedSchedSessionId = null;
            updated.isMatchedSchedDate = false;
            // Clear room so user can type it when date does not match sched_list
            updated.examRoom = '';
            // Ensure Proctor 1 defaults back to main lecturer if previously auto-set or empty
            if (!updated.proctor1 || item.isMatchedSchedDate) {
              updated.proctor1 = fallbackMainLecturer;
            }
          }
        }

        return updated;
      })
    );
  };

  // Apply explicit session from sched_list picker for a child exam
  const handlePickSchedSession = (examId: string, sessionId: string) => {
    const targetSession = sessions.find((s) => s.id === sessionId);
    if (!targetSession) return;

    setRowErrors((prev) => {
      if (!prev[examId]) return prev;
      const next = { ...prev };
      delete next[examId];
      return next;
    });

    setExams((prev) =>
      prev.map((item) => {
        if (item.id !== examId) return item;
        const classKey = normalizeIdentifier(item.className);
        const fallbackMain = classMainLecturerMap.get(classKey) || '';
        return {
          ...item,
          examDate: targetSession.date,
          examSlot: targetSession.formattedSlot,
          examRoom: targetSession.room,
          proctor1: targetSession.lecturer1FullName || fallbackMain,
          matchedSchedSessionId: targetSession.id,
          isMatchedSchedDate: true,
          isDirty: true,
        };
      })
    );
  };

  // Save a single child exam
  const handleSaveSingleExam = async (exam: ExamScheduleRecord) => {
    const cleanTitle = (exam.examTitle || '').trim().toUpperCase();
    if (!cleanTitle) {
      setRowErrors((prev) => ({
        ...prev,
        [exam.id]: 'Vui lòng nhập Exam Title (*) trước khi lưu.',
      }));
      return;
    }

    setSavingIds((prev) => new Set(prev).add(exam.id));
    const res = await saveExamScheduleRecord(
      { ...exam, examTitle: cleanTitle },
      auth.user?.email
    );
    setSavingIds((prev) => {
      const next = new Set(prev);
      next.delete(exam.id);
      return next;
    });

    if (res.tableMissing) {
      setTableMissing(true);
      setIsSqlModalOpen(true);
    }

    if (!res.success || !res.savedRecord) {
      setRowErrors((prev) => ({
        ...prev,
        [exam.id]: res.error || 'Không thể lưu kỳ thi.',
      }));
      return;
    }

    setExams((prev) =>
      prev.map((item) =>
        item.id === exam.id
          ? {
              ...res.savedRecord!,
              matchedSchedSessionId: item.matchedSchedSessionId,
              isMatchedSchedDate: item.isMatchedSchedDate,
            }
          : item
      )
    );
    showToast(`Đã lưu ${res.savedRecord.examTitle} (${res.savedRecord.className})`);
  };

  // Save all dirty/new exams in a class or across the entire term
  const handleSaveBatch = async (targetRecords: ExamScheduleRecord[]) => {
    if (targetRecords.length === 0) return;

    const missingTitleItems = targetRecords.filter((r) => !(r.examTitle || '').trim());
    if (missingTitleItems.length > 0) {
      const errPatch: Record<string, string> = {};
      for (const item of missingTitleItems) {
        errPatch[item.id] = 'Exam Title (*) là bắt buộc.';
      }
      setRowErrors((prev) => ({ ...prev, ...errPatch }));
      return;
    }

    setIsSavingAll(true);
    let savedCount = 0;
    const savedMap = new Map<string, ExamScheduleRecord>();

    for (const rec of targetRecords) {
      const res = await saveExamScheduleRecord(
        { ...rec, examTitle: rec.examTitle.trim().toUpperCase() },
        auth.user?.email
      );
      if (res.tableMissing) {
        setTableMissing(true);
        setIsSqlModalOpen(true);
        break;
      }
      if (res.success && res.savedRecord) {
        savedCount++;
        savedMap.set(rec.id, {
          ...res.savedRecord,
          matchedSchedSessionId: rec.matchedSchedSessionId,
          isMatchedSchedDate: rec.isMatchedSchedDate,
        });
      } else {
        setRowErrors((prev) => ({
          ...prev,
          [rec.id]: res.error || 'Lỗi lưu dữ liệu.',
        }));
      }
    }

    if (savedMap.size > 0) {
      setExams((prev) => prev.map((item) => savedMap.get(item.id) || item));
      showToast(`Đã lưu ${savedCount} kỳ thi vào database`);
    }

    setIsSavingAll(false);
  };

  const confirmDeleteExam = async () => {
    if (!pendingDeleteExam) return;
    const target = pendingDeleteExam;
    setPendingDeleteExam(null);

    const res = await deleteExamScheduleRecord(target);
    if (!res.success) {
      setRowErrors((prev) => ({
        ...prev,
        [target.id]: res.error || 'Không thể xóa kỳ thi.',
      }));
      return;
    }

    setExams((prev) => prev.filter((item) => item.id !== target.id));
    showToast(`Đã xóa ${target.examTitle || 'kỳ thi draft'} (${target.className})`);
  };

  const handleTriggerExamDocuments = (course: ExamCourseRow, exam: ExamScheduleRecord) => {
    const cleanTitle = (exam.examTitle || '').trim().toUpperCase();
    if (!cleanTitle) {
      setRowErrors((prev) => ({
        ...prev,
        [exam.id]: 'Vui lòng nhập Exam Title (*) trước khi tạo Exam Documents.',
      }));
      return;
    }

    const classStudents = studentsByClass.get(course.key) || [];
    const activeStudents = classStudents.filter((s) => s.isActive);
    const chosenStudents = (activeStudents.length > 0 ? activeStudents : classStudents)
      .slice()
      .sort((a, b) => a.studentId.localeCompare(b.studentId));
    const studentListRaw = formatExamStudentList(chosenStudents);

    const handoff: ExamDocumentsHandoff = {
      handoffId: Date.now(),
      semester: exam.semester,
      year: exam.year,
      termCode: exam.termCode,
      className: course.className,
      courseName: `${course.subjectCode} - ${course.subjectName}`,
      examName: cleanTitle,
      examDate: exam.examDate,
      examSlot: formatTimeRangeToExamSlot(exam.examSlot),
      examRoom: (exam.examRoom || '').trim() || 'CANBERRA',
      proctor1Name: exam.proctor1.trim(),
      proctor2Name: exam.proctor2.trim(),
      academicRepRole: exam.academicOfficerRole,
      academicRepName:
        exam.academicOfficerName || getOfficerNameByRole(exam.academicOfficerRole),
      studentListRaw,
    };

    onCreateExamDocuments(handoff);
  };

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(EXAM_SCHEDULES_SQL);
      setSqlCopied(true);
      setTimeout(() => setSqlCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="space-y-5">
      {/* Shared Datalists for Autocomplete */}
      <datalist id="exam-schedule-title-presets">
        {EXAM_TITLE_PRESETS.map((t) => (
          <option key={t} value={t} />
        ))}
      </datalist>

      <datalist id="exam-schedule-lecturers">
        {lecturerNames.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>

      <datalist id="exam-schedule-rooms">
        {ALL_EXAM_ROOMS.map((r) => (
          <option key={r} value={r} />
        ))}
      </datalist>

      {/* Top Toolbar */}
      <SectionCard padding="sm">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-[var(--radius-md)] bg-brand-red-light text-brand-red flex items-center justify-center shrink-0">
              <CalendarRange className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="text-[15px] font-bold text-ink-primary tracking-tight">
                  Exam Schedule
                </h1>
                {savedToast && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-status-completed font-semibold">
                    <Check className="w-3 h-3" />
                    <span>{savedToast}</span>
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5 text-xs text-ink-secondary truncate tabular-nums">
                <span>{selectedTerm?.termCode || '—'}</span>
                <span aria-hidden="true">·</span>
                <span>{courses.length} classes</span>
                <span aria-hidden="true">·</span>
                <span>{exams.length} exams</span>
                {dirtyCount > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-status-warning font-semibold">
                      {dirtyCount} unsaved
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <select
              aria-label="Filter Term (Mmm-YY)"
              value={selectedTermKey}
              onChange={(e) => handleSelectTerm(e.target.value)}
              disabled={isLoading || terms.length === 0}
              className="h-8 px-2.5 text-xs font-semibold border border-border-hairline rounded-[var(--radius-sm)] bg-surface text-ink-primary outline-none focus:border-brand-navy"
            >
              {terms.map((t) => (
                <option key={t.key} value={t.key}>
                  {t.termCode}
                </option>
              ))}
            </select>

            <Button
              variant="outline"
              size="sm"
              onClick={handleRefresh}
              disabled={isLoading}
              className="whitespace-nowrap shrink-0 h-8"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Sync</span>
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                exportExamSchedulesToCsv(exams, courses, selectedTerm?.termCode || 'Term')
              }
              disabled={courses.length === 0}
              className="whitespace-nowrap shrink-0 h-8"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsSqlModalOpen(true)}
              className="whitespace-nowrap shrink-0 h-8"
              title="View Supabase SQL schema for exam_schedules"
            >
              <Database className="w-3.5 h-3.5" />
              <span>SQL Schema</span>
            </Button>

            {dirtyCount > 0 && (
              <Button
                variant="primary"
                size="sm"
                onClick={() =>
                  handleSaveBatch(exams.filter((e) => e.isDirty || e.isNew))
                }
                disabled={isSavingAll}
                className="whitespace-nowrap shrink-0 h-8"
              >
                {isSavingAll ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                <span>Save All ({dirtyCount})</span>
              </Button>
            )}
          </div>
        </div>
      </SectionCard>

      {tableMissing && (
        <div className="p-3.5 rounded-[var(--radius-md)] bg-status-warning-bg border border-status-warning-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-ink-primary">
            <AlertTriangle className="w-4 h-4 text-status-warning shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">
                Bảng <code className="font-mono">public.exam_schedules</code> chưa được tạo trên Supabase.
              </p>
              <p className="text-ink-secondary mt-0.5">
                Hãy chạy SQL tạo bảng để lưu và đồng bộ lịch thi trực tiếp trên database.
              </p>
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setIsSqlModalOpen(true)}
            className="whitespace-nowrap shrink-0"
          >
            <Database className="w-3.5 h-3.5" />
            <span>Mở SQL Query</span>
          </Button>
        </div>
      )}

      {loadError && <ErrorCard message={loadError} />}

      {/* Search & Quick Filter Bar */}
      <SectionCard padding="sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-ink-muted absolute left-3 top-2.5 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search subject code, subject name, class, exam title, proctor…"
              className="w-full h-9 pl-9 pr-8 text-xs border border-border-hairline rounded-[var(--radius-md)] bg-surface text-ink-primary placeholder:text-ink-muted focus:border-brand-navy focus:ring-2 focus:ring-brand-navy/15 outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-2 text-xs font-bold text-ink-muted hover:text-ink-primary"
                aria-label="Clear search"
              >
                ✕
              </button>
            )}
          </div>

          <div className="flex items-center gap-1 p-1 bg-surface-subtle rounded-[var(--radius-md)] border border-border-hairline shrink-0">
            {(
              [
                { id: 'all', label: `All (${courses.length})` },
                {
                  id: 'with_exams',
                  label: `Scheduled (${courses.filter((c) => (examsByClass.get(c.key) || []).length > 0).length})`,
                },
                {
                  id: 'no_exams',
                  label: `Pending (${courses.filter((c) => (examsByClass.get(c.key) || []).length === 0).length})`,
                },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setExamFilterMode(opt.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-[var(--radius-sm)] transition-colors whitespace-nowrap tabular-nums ${
                  examFilterMode === opt.id
                    ? 'bg-surface text-ink-primary shadow-2xs font-semibold'
                    : 'text-ink-secondary hover:text-ink-primary'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </SectionCard>

      {/* Main Course & Child Exams Table */}
      <SectionCard padding="none">
        {isLoading ? (
          <div className="p-6 space-y-3" aria-busy="true">
            {[0, 1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="h-11 bg-surface-subtle rounded-[var(--radius-md)] animate-pulse"
              />
            ))}
          </div>
        ) : filteredCourses.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<CalendarRange className="w-6 h-6 text-ink-muted" />}
              title="No classes found"
              description={
                courses.length === 0
                  ? `No courses found in core_class_offerings for ${selectedTerm?.termCode || 'this term'}.`
                  : 'No classes match your current search or filter.'
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-border-hairline bg-surface-subtle/70 text-[11px] font-bold uppercase tracking-wider text-ink-secondary">
                  <th className="py-2.5 px-3 w-14 text-center">No.</th>
                  <th className="py-2.5 px-3 w-32">Subject code</th>
                  <th className="py-2.5 px-3 min-w-[220px]">Subject name</th>
                  <th className="py-2.5 px-3 w-44">Class name</th>
                  <th className="py-2.5 px-3 min-w-[180px]">Exams</th>
                  <th className="py-2.5 px-3 w-56 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-hairline text-xs">
                {filteredCourses.map((course, idx) => {
                  const classExams = examsByClass.get(course.key) || [];
                  const classSessions = sessionsByClass.get(course.key) || [];
                  const isExpanded = expandedClassKeys.has(course.key);
                  const rowDirtyExams = classExams.filter((e) => e.isDirty || e.isNew);
                  const mainLec =
                    classMainLecturerMap.get(course.key) || course.courseLecturers[0] || '';
                  const studentCount = (studentsByClass.get(course.key) || []).filter(
                    (s) => s.isActive
                  ).length;

                  return (
                    <React.Fragment key={course.key}>
                      <tr
                        className={`transition-colors ${
                          isExpanded
                            ? 'bg-surface-subtle/50'
                            : 'hover:bg-surface-subtle/40'
                        }`}
                      >
                        <td className="py-3 px-3 text-center font-mono tabular-nums text-ink-muted font-medium">
                          {idx + 1}
                        </td>
                        <td className="py-3 px-3 font-mono font-bold text-brand-navy whitespace-nowrap">
                          {course.subjectCode || '—'}
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-semibold text-ink-primary">
                            {course.subjectName || '—'}
                          </div>
                          {(mainLec || studentCount > 0) && (
                            <div className="text-[11px] text-ink-muted mt-0.5 flex items-center gap-1.5 flex-wrap tabular-nums">
                              {mainLec && <span>{mainLec}</span>}
                              {mainLec && studentCount > 0 && <span aria-hidden="true">·</span>}
                              {studentCount > 0 && <span>{studentCount} students</span>}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 font-mono font-semibold text-ink-primary whitespace-nowrap">
                          {course.className}
                        </td>
                        <td className="py-3 px-3">
                          {classExams.length > 0 ? (
                            <button
                              type="button"
                              onClick={() => toggleClassExpand(course.key)}
                              className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-navy hover:underline"
                            >
                              {isExpanded ? (
                                <ChevronDown className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronRight className="w-3.5 h-3.5" />
                              )}
                              <span className="tabular-nums">
                                {classExams.length} {classExams.length === 1 ? 'exam' : 'exams'}
                              </span>
                              {rowDirtyExams.length > 0 && (
                                <span className="text-[11px] text-status-warning font-semibold">
                                  ({rowDirtyExams.length} unsaved)
                                </span>
                              )}
                            </button>
                          ) : (
                            <span className="text-ink-muted text-[11px]">No exams yet</span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {rowDirtyExams.length > 0 && (
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => handleSaveBatch(rowDirtyExams)}
                                disabled={isSavingAll}
                                className="h-7 px-2.5 text-[11px] whitespace-nowrap"
                              >
                                <Save className="w-3 h-3" />
                                <span>Save ({rowDirtyExams.length})</span>
                              </Button>
                            )}
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleCreateChildExam(course)}
                              className="h-7 px-2.5 text-[11px] whitespace-nowrap border-brand-navy/30 text-brand-navy hover:bg-brand-navy hover:text-white"
                            >
                              <Plus className="w-3 h-3" />
                              <span>Tạo kì thi</span>
                            </Button>
                          </div>
                        </td>
                      </tr>

                      {/* Expanded Child Exams Panel */}
                      {isExpanded && classExams.length > 0 && (
                        <tr className="bg-app-bg/70">
                          <td colSpan={6} className="px-4 py-3.5 border-t border-border-hairline">
                            <div className="space-y-3">
                              {classExams.map((exam, examIdx) => {
                                const isSaving = savingIds.has(exam.id);
                                const rowErr = rowErrors[exam.id];

                                return (
                                  <div
                                    key={exam.id}
                                    className={`bg-surface rounded-[var(--radius-md)] border p-3.5 space-y-3 ${
                                      rowErr
                                        ? 'border-status-failed-border'
                                        : exam.isDirty || exam.isNew
                                        ? 'border-status-warning-border'
                                        : 'border-border-hairline'
                                    }`}
                                  >
                                    {/* Sub-row header */}
                                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-border-hairline/70">
                                      <div className="flex items-center gap-2 min-w-0 flex-wrap text-xs">
                                        <span className="font-mono font-bold text-ink-muted tabular-nums">
                                          #{examIdx + 1}
                                        </span>
                                        <span className="font-mono font-bold text-brand-navy">
                                          {course.className}
                                        </span>
                                        <span aria-hidden="true" className="text-ink-muted">·</span>
                                        <span className="font-semibold text-ink-primary truncate">
                                          {exam.examTitle || 'NEW EXAM (UNSAVED)'}
                                        </span>
                                        {exam.examDate && (
                                          <>
                                            <span aria-hidden="true" className="text-ink-muted">·</span>
                                            <span
                                              className={`text-[11px] font-medium ${
                                                exam.isMatchedSchedDate
                                                  ? 'text-status-completed'
                                                  : 'text-ink-secondary'
                                              }`}
                                            >
                                              {exam.isMatchedSchedDate
                                                ? `Trùng lịch Sched. list (${exam.examRoom || '—'})`
                                                : 'Ngoài lịch Sched. list — tự nhập phòng'}
                                            </span>
                                          </>
                                        )}
                                      </div>

                                      <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                                        <Button
                                          variant={exam.isDirty || exam.isNew ? 'primary' : 'outline'}
                                          size="sm"
                                          onClick={() => handleSaveSingleExam(exam)}
                                          disabled={isSaving}
                                          className="h-7 px-2.5 text-[11px] whitespace-nowrap"
                                        >
                                          {isSaving ? (
                                            <Loader2 className="w-3 h-3 animate-spin" />
                                          ) : exam.isDirty || exam.isNew ? (
                                            <Save className="w-3 h-3" />
                                          ) : (
                                            <CheckCircle2 className="w-3 h-3 text-status-completed" />
                                          )}
                                          <span>
                                            {isSaving
                                              ? 'Saving…'
                                              : exam.isDirty || exam.isNew
                                              ? 'Save'
                                              : 'Saved'}
                                          </span>
                                        </Button>

                                        <Button
                                          variant="secondary"
                                          size="sm"
                                          onClick={() => handleTriggerExamDocuments(course, exam)}
                                          className="h-7 px-2.5 text-[11px] whitespace-nowrap"
                                        >
                                          <FileCheck2 className="w-3 h-3" />
                                          <span>Tạo Exam Documents</span>
                                        </Button>

                                        <button
                                          type="button"
                                          onClick={() => setPendingDeleteExam(exam)}
                                          title="Xóa kỳ thi này"
                                          aria-label="Xóa kỳ thi"
                                          className="h-7 w-7 inline-flex items-center justify-center rounded-[var(--radius-sm)] text-ink-muted hover:text-status-failed hover:bg-status-failed-bg transition-colors"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                    </div>

                                    {rowErr && (
                                      <div className="px-2.5 py-1.5 rounded-[var(--radius-sm)] bg-status-failed-bg border border-status-failed-border text-[11px] text-status-failed font-medium">
                                        {rowErr}
                                      </div>
                                    )}

                                    {/* Editable Fields Grid — Row 1: Title, Date, Time, Room */}
                                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
                                      {/* 1. Exam Title (required, uppercase) */}
                                      <div className="sm:col-span-2 lg:col-span-4">
                                        <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
                                          Exam Title <span className="text-brand-red">*</span>{' '}
                                          <span className="font-normal text-ink-muted">(IN HOA)</span>
                                        </label>
                                        <input
                                          type="text"
                                          required
                                          list="exam-schedule-title-presets"
                                          value={exam.examTitle}
                                          onChange={(e) =>
                                            handleUpdateExamField(
                                              exam.id,
                                              { examTitle: e.target.value.toUpperCase() },
                                              course
                                            )
                                          }
                                          placeholder="VD: PROGRESS TEST 1, FINAL EXAM"
                                          className="w-full h-8.5 px-2.5 text-xs font-bold uppercase tracking-wide border border-border-hairline rounded-[var(--radius-sm)] bg-surface text-ink-primary placeholder:font-normal placeholder:normal-case focus:border-brand-navy focus:ring-2 focus:ring-brand-navy/15 outline-none"
                                        />
                                      </div>

                                      {/* 2. Exam Date + Optional Sched. list Quick Pick */}
                                      <div className="lg:col-span-2">
                                        <div className="flex items-center justify-between gap-1 mb-1">
                                          <label className="block text-[11px] font-semibold text-ink-secondary">
                                            Ngày thi
                                          </label>
                                          {classSessions.length > 0 && (
                                            <select
                                              aria-label={`Chọn buổi học của ${course.className}`}
                                              value=""
                                              onChange={(e) => {
                                                if (e.target.value) {
                                                  handlePickSchedSession(exam.id, e.target.value);
                                                }
                                              }}
                                              className="max-w-[105px] text-[10px] font-medium text-brand-navy bg-transparent outline-none cursor-pointer truncate"
                                              title="Chọn nhanh ngày từ Sched. list"
                                            >
                                              <option value="">+ Sched. list</option>
                                              {classSessions.map((s) => (
                                                <option key={s.id} value={s.id}>
                                                  {formatDateVN(s.date)} · {s.room || 'TBA'}
                                                </option>
                                              ))}
                                            </select>
                                          )}
                                        </div>
                                        <div className="relative">
                                          <input
                                            type="date"
                                            value={exam.examDate}
                                            onChange={(e) =>
                                              handleUpdateExamField(
                                                exam.id,
                                                { examDate: e.target.value },
                                                course
                                              )
                                            }
                                            className="w-full h-8.5 pl-7 pr-2 text-xs font-mono tabular-nums border border-border-hairline rounded-[var(--radius-sm)] bg-surface text-ink-primary focus:border-brand-navy focus:ring-2 focus:ring-brand-navy/15 outline-none"
                                          />
                                          <Calendar className="w-3.5 h-3.5 text-ink-muted absolute left-2 top-2.5 pointer-events-none" />
                                        </div>
                                      </div>

                                      {/* 3. Thời gian thi (Từ HH:MM đến HH:MM -> auto maps to Exam Documents Slot) */}
                                      <div className="sm:col-span-2 lg:col-span-4">
                                        {(() => {
                                          const { start, end } = splitTimeRange(exam.examSlot);
                                          const mappedSlotLabel = formatTimeRangeToExamSlot(
                                            `${start} - ${end}`
                                          );
                                          return (
                                            <>
                                              <div className="flex items-center justify-between gap-1 mb-1">
                                                <label className="block text-[11px] font-semibold text-ink-secondary">
                                                  Thời gian thi
                                                </label>
                                                <select
                                                  aria-label="Chọn nhanh khung giờ thi"
                                                  value=""
                                                  onChange={(e) => {
                                                    if (e.target.value) {
                                                      handleUpdateExamField(
                                                        exam.id,
                                                        { examSlot: e.target.value },
                                                        course
                                                      );
                                                    }
                                                  }}
                                                  className="text-[10px] font-medium text-brand-navy bg-transparent outline-none cursor-pointer"
                                                >
                                                  <option value="">Chọn nhanh</option>
                                                  {TIME_RANGE_PRESETS.map((preset) => (
                                                    <option key={preset} value={preset}>
                                                      {preset}
                                                    </option>
                                                  ))}
                                                </select>
                                              </div>
                                              <div className="flex items-center gap-1.5">
                                                <input
                                                  type="time"
                                                  aria-label="Giờ bắt đầu thi"
                                                  value={start}
                                                  onChange={(e) =>
                                                    handleUpdateExamField(
                                                      exam.id,
                                                      { examSlot: `${e.target.value || '08:00'} - ${end}` },
                                                      course
                                                    )
                                                  }
                                                  className="flex-1 min-w-0 h-8.5 px-2 text-xs font-mono tabular-nums border border-border-hairline rounded-[var(--radius-sm)] bg-surface text-ink-primary focus:border-brand-navy focus:ring-2 focus:ring-brand-navy/15 outline-none"
                                                />
                                                <span className="text-[11px] text-ink-muted font-medium shrink-0">
                                                  đến
                                                </span>
                                                <input
                                                  type="time"
                                                  aria-label="Giờ kết thúc thi"
                                                  value={end}
                                                  onChange={(e) =>
                                                    handleUpdateExamField(
                                                      exam.id,
                                                      { examSlot: `${start} - ${e.target.value || '10:00'}` },
                                                      course
                                                    )
                                                  }
                                                  className="flex-1 min-w-0 h-8.5 px-2 text-xs font-mono tabular-nums border border-border-hairline rounded-[var(--radius-sm)] bg-surface text-ink-primary focus:border-brand-navy focus:ring-2 focus:ring-brand-navy/15 outline-none"
                                                />
                                              </div>
                                              <p className="mt-0.5 text-[10px] text-ink-muted truncate font-mono">
                                                Exam Docs: {mappedSlotLabel}
                                              </p>
                                            </>
                                          );
                                        })()}
                                      </div>

                                      {/* 4. Exam Room */}
                                      <div className="lg:col-span-2">
                                        <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
                                          Phòng thi
                                        </label>
                                        <input
                                          type="text"
                                          list="exam-schedule-rooms"
                                          value={exam.examRoom}
                                          onChange={(e) =>
                                            handleUpdateExamField(
                                              exam.id,
                                              { examRoom: e.target.value.toUpperCase() },
                                              course
                                            )
                                          }
                                          placeholder={
                                            exam.isMatchedSchedDate
                                              ? 'Auto từ Sched. list'
                                              : 'Nhập phòng thi…'
                                          }
                                          className={`w-full h-8.5 px-2.5 text-xs font-bold uppercase border rounded-[var(--radius-sm)] bg-surface text-brand-navy focus:border-brand-navy focus:ring-2 focus:ring-brand-navy/15 outline-none ${
                                            exam.isMatchedSchedDate && exam.examRoom
                                              ? 'border-status-completed-border bg-status-completed-bg/25'
                                              : 'border-border-hairline'
                                          }`}
                                        />
                                      </div>
                                    </div>

                                    {/* Row 2: Proctor 1, Proctor 2, Academic Officer + Academic Head */}
                                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end pt-1">
                                      {/* Proctor 1 */}
                                      <div className="lg:col-span-3">
                                        <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
                                          Proctor 1
                                        </label>
                                        <input
                                          type="text"
                                          list="exam-schedule-lecturers"
                                          value={exam.proctor1}
                                          onChange={(e) =>
                                            handleUpdateExamField(
                                              exam.id,
                                              { proctor1: e.target.value },
                                              course
                                            )
                                          }
                                          placeholder="Giảng viên / Giám thị 1"
                                          className="w-full h-8.5 px-2.5 text-xs border border-border-hairline rounded-[var(--radius-sm)] bg-surface text-ink-primary focus:border-brand-navy focus:ring-2 focus:ring-brand-navy/15 outline-none"
                                        />
                                      </div>

                                      {/* Proctor 2 (Dropdown: Nguyễn Đăng Minh Đức / Đỗ Thanh Thu Hạ) */}
                                      <div className="lg:col-span-3">
                                        <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
                                          Proctor 2
                                        </label>
                                        <select
                                          aria-label="Proctor 2"
                                          value={
                                            PROCTOR_2_OPTIONS.some((o) => o.name === exam.proctor2)
                                              ? exam.proctor2
                                              : ''
                                          }
                                          onChange={(e) =>
                                            handleUpdateExamField(
                                              exam.id,
                                              { proctor2: e.target.value },
                                              course
                                            )
                                          }
                                          className="w-full h-8.5 px-2.5 text-xs border border-border-hairline rounded-[var(--radius-sm)] bg-surface text-ink-primary focus:border-brand-navy focus:ring-2 focus:ring-brand-navy/15 outline-none"
                                        >
                                          <option value="">— Chọn Proctor 2 —</option>
                                          {PROCTOR_2_OPTIONS.map((opt) => (
                                            <option key={opt.role} value={opt.name}>
                                              {opt.name}
                                            </option>
                                          ))}
                                        </select>
                                      </div>

                                      {/* Academic Officer (Đức / Hạ) + Academic Head (Dr. Dương Hoài Lan) */}
                                      <div className="sm:col-span-2 lg:col-span-6 flex flex-col sm:flex-row sm:items-end justify-between gap-2">
                                        <div className="min-w-0">
                                          <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
                                            Cán bộ phòng đào tạo
                                          </label>
                                          <div className="inline-flex flex-wrap items-center gap-1 p-0.5 bg-surface-subtle rounded-[var(--radius-sm)] border border-border-hairline">
                                            {EXAM_OFFICER_OPTIONS.map((opt) => {
                                              const active = exam.academicOfficerRole === opt.id;
                                              const labelText =
                                                opt.id === 'academic_head'
                                                  ? `Academic Head · ${opt.name}`
                                                  : `${opt.id === 'rep_duc' ? 'Đức' : 'Hạ'} · ${opt.name}`;
                                              return (
                                                <button
                                                  key={opt.id}
                                                  type="button"
                                                  onClick={() =>
                                                    handleUpdateExamField(
                                                      exam.id,
                                                      {
                                                        academicOfficerRole: opt.id as ExamOfficerRole,
                                                        academicOfficerName: opt.name,
                                                      },
                                                      course
                                                    )
                                                  }
                                                  title={opt.name}
                                                  className={`px-2.5 py-1 text-[11px] rounded-[var(--radius-sm)] transition-colors whitespace-nowrap ${
                                                    active
                                                      ? 'bg-brand-navy text-white font-semibold'
                                                      : 'text-ink-secondary hover:text-ink-primary font-medium'
                                                  }`}
                                                >
                                                  {labelText}
                                                </button>
                                              );
                                            })}
                                          </div>
                                        </div>

                                        <div className="text-[11px] text-ink-muted tabular-nums pb-1.5 shrink-0">
                                          Roster:{' '}
                                          <span className="font-semibold text-ink-primary">
                                            {studentCount} SV
                                          </span>
                                        </div>
                                      </div>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      {/* Delete Confirmation Modal */}
      <ModalShell
        isOpen={Boolean(pendingDeleteExam)}
        onClose={() => setPendingDeleteExam(null)}
        title="Xóa kỳ thi?"
        subtitle={
          pendingDeleteExam
            ? `${pendingDeleteExam.className} · ${pendingDeleteExam.examTitle || 'Kỳ thi chưa đặt tên'}`
            : undefined
        }
        icon={<Trash2 className="w-4 h-4 text-status-failed" />}
        maxWidthClass="max-w-md"
        footer={
          <>
            <Button variant="outline" size="md" onClick={() => setPendingDeleteExam(null)}>
              Hủy
            </Button>
            <Button variant="danger" size="md" onClick={confirmDeleteExam}>
              Xóa kỳ thi
            </Button>
          </>
        }
      >
        <p className="text-xs text-ink-secondary leading-relaxed">
          Thao tác này sẽ xóa bản ghi kỳ thi khỏi danh sách và database Supabase (nếu đã lưu).
        </p>
      </ModalShell>

      {/* SQL Schema Modal */}
      <ModalShell
        isOpen={isSqlModalOpen}
        onClose={() => setIsSqlModalOpen(false)}
        title="Supabase SQL — Bảng exam_schedules"
        subtitle="Chạy đoạn SQL này trong Supabase SQL Editor để tạo bảng lưu trữ Exam Schedule"
        icon={<Database className="w-4 h-4 text-brand-navy" />}
        maxWidthClass="max-w-3xl"
        footer={
          <>
            <Button variant="outline" size="md" onClick={() => setIsSqlModalOpen(false)}>
              Đóng
            </Button>
            <Button variant="primary" size="md" onClick={handleCopySql}>
              {sqlCopied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              <span>{sqlCopied ? 'Đã copy SQL' : 'Copy SQL'}</span>
            </Button>
          </>
        }
      >
        <pre className="p-3.5 rounded-[var(--radius-md)] bg-slate-900 text-slate-100 text-[11px] font-mono overflow-x-auto leading-relaxed max-h-96">
          {EXAM_SCHEDULES_SQL}
        </pre>
      </ModalShell>
    </div>
  );
};
