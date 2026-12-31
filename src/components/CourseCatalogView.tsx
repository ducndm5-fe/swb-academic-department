import React, { useState, useMemo } from 'react';
import {
  Search,
  GraduationCap,
  Layers,
  CheckCircle2,
  Calendar,
  Clock,
  FileSpreadsheet,
  RotateCw,
  AlertCircle,
  ArrowRightLeft,
} from 'lucide-react';
import {
  CourseInfo,
  Student,
  StudentTranscriptProfile,
  SheetMapping,
  TranscriptEntry,
  ExemptionEntry,
  CurrentTermInfo,
  RecognizedMinorDefinition,
  MinorUnitRow,
} from '../types';
import {
  getRuntimeMinorsCatalog,
  isBusStudent,
  getMinorSlotsForStudent,
  buildSequenceScheduleIndex,
  resolveMinorPhasingLifecycle,
} from '../utils/minorRules';
import { deriveEffectiveTerms } from './PathwayMatrix';
import { normalizeTermToIntakeCode, resolveDefaultIntakeCode } from '../utils/mappingRules';
import { formatSemester } from '../utils/formatSemester';
import { MinorProgressReportModal } from './MinorProgressReportModal';
import { CoursePlanningMatrixSection } from './CoursePlanningMatrixSection';
import { Button, StatusBadge } from './ui';
import { PageHeaderBanner } from './PageHeaderBanner';
import { inferCourseLevel } from '../utils/courseLevel';

interface CourseCatalogViewProps {
  courseCatalog: Map<string, CourseInfo>;
  onSelectCourse: (courseCode: string) => void;
  selectedStudent?: Student | null;
  studentProfile?: StudentTranscriptProfile | null;
  currentSheetMapping?: SheetMapping | null;
  currentIntakeCode?: string | null;
  isOjtEnabled?: boolean;
  students?: Student[];
  transcriptsByStudent?: Map<string, TranscriptEntry[]>;
  exemptionsByStudent?: Map<string, ExemptionEntry[]>;
  onSelectStudent?: (student: Student) => void;
  sequenceSheets?: Map<string, SheetMapping>;
  currentTermInfo?: CurrentTermInfo;
  minorsCatalog?: RecognizedMinorDefinition[];
  minorRows?: MinorUnitRow[];
}

export type TranscriptStatusType = 'Pass' | 'Đang học' | 'Fail' | 'Chưa học';

interface CoursePathwayInfo {
  isOnPathway: boolean;
  termDisplay?: string;
  transcriptStatus: TranscriptStatusType;
}

/**
 * Computes single primary transcript status for a course code for the selected student
 */
function computeTranscriptStatus(
  cleanCode: string,
  profile: StudentTranscriptProfile
): TranscriptStatusType {
  if (profile.completedUnits.has(cleanCode)) {
    return 'Pass';
  }
  if (profile.studyingUnits.has(cleanCode)) {
    return 'Đang học';
  }
  if (profile.failedUnits.has(cleanCode)) {
    return 'Fail';
  }

  const records = profile.transcripts.filter(
    (t) => t.unit_code.trim().toUpperCase() === cleanCode
  );

  if (records.length > 0) {
    const hasPass = records.some((t) => {
      const s = (t.status || '').trim().toLowerCase();
      return (
        s === 'pass' ||
        s === 'transfer' ||
        s === 'passed' ||
        s === 'exemption' ||
        s === 'exempt'
      );
    });
    if (hasPass) return 'Pass';

    const hasStudying = records.some((t) => {
      const s = (t.status || '').trim().toLowerCase();
      return s === 'studying' || s === 'enrolled' || s === 'in progress';
    });
    if (hasStudying) return 'Đang học';

    const hasFail = records.some((t) => {
      const s = (t.status || '').trim().toLowerCase();
      return s === 'fail' || s === 'failed';
    });
    if (hasFail) return 'Fail';
  }

  return 'Chưa học';
}

export const CourseCatalogView: React.FC<CourseCatalogViewProps> = ({
  courseCatalog,
  onSelectCourse,
  selectedStudent,
  studentProfile,
  currentSheetMapping,
  currentIntakeCode,
  isOjtEnabled = false,
  students = [],
  transcriptsByStudent = new Map(),
  exemptionsByStudent = new Map(),
  onSelectStudent,
  sequenceSheets = new Map(),
  currentTermInfo,
  minorsCatalog,
}) => {
  const [facultyFilter, setFacultyFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedReportMinorCode, setSelectedReportMinorCode] = useState<string | null>(null);
  const [minorPathFilter, setMinorPathFilter] = useState<'AUTO' | 'ALL' | 'BUS' | 'NON_BUS'>('AUTO');

  const effectiveMinorsCatalog = useMemo(() => {
    return minorsCatalog && minorsCatalog.length > 0 ? minorsCatalog : getRuntimeMinorsCatalog();
  }, [minorsCatalog]);

  const minorScheduleIndex = useMemo(() => {
    return buildSequenceScheduleIndex(sequenceSheets, currentTermInfo);
  }, [sequenceSheets, currentTermInfo]);

  const minorCodeSet = useMemo(() => {
    return new Set(effectiveMinorsCatalog.map((m) => m.code.toUpperCase()));
  }, [effectiveMinorsCatalog]);

  const minorUnitCodeSet = useMemo(() => {
    const set = new Set<string>();
    for (const m of effectiveMinorsCatalog) {
      for (const c of m.courses) {
        set.add(c.code.toUpperCase());
      }
    }
    return set;
  }, [effectiveMinorsCatalog]);

  const studentIsBus = useMemo(() => {
    if (!selectedStudent) return null;
    return isBusStudent(selectedStudent, currentSheetMapping?.sheetCode || null);
  }, [selectedStudent, currentSheetMapping]);

  const activeMinorFilterMode: 'ALL' | 'BUS' | 'NON_BUS' = useMemo(() => {
    if (minorPathFilter === 'AUTO') {
      if (studentIsBus === true) return 'BUS';
      if (studentIsBus === false) return 'NON_BUS';
      return 'ALL';
    }
    return minorPathFilter;
  }, [minorPathFilter, studentIsBus]);

  const courses = useMemo(() => Array.from(courseCatalog.values()), [courseCatalog]);

  const addedCount = useMemo(() => {
    return courses.filter(
      (c) =>
        (c.isAdded || c.faculty === 'Added') &&
        !minorCodeSet.has((c.faculty || '').toUpperCase())
    ).length;
  }, [courses, minorCodeSet]);

  const faculties = useMemo(() => {
    const set = new Set<string>();
    courses.forEach((c) => {
      if (c.faculty && c.faculty !== 'Added') {
        set.add(c.faculty);
      }
    });
    const standard = ['CS', 'BUS', 'MCMN'];
    const minorFaculties = Array.from(set)
      .filter((f) => minorCodeSet.has(f.toUpperCase()))
      .sort();
    const other = Array.from(set)
      .filter((f) => !standard.includes(f) && !minorCodeSet.has(f.toUpperCase()))
      .sort();
    return [...standard, ...minorFaculties, ...other, 'Added'];
  }, [courses, minorCodeSet]);

  const filteredCourses = useMemo(() => {
    return courses.filter((c) => {
      if (facultyFilter !== 'ALL') {
        if (facultyFilter === 'Added') {
          if (
            (!c.isAdded && c.sourceType !== 'off_sequence' && c.faculty !== 'Added') ||
            minorCodeSet.has((c.faculty || '').toUpperCase())
          ) {
            return false;
          }
        } else if (c.faculty !== facultyFilter) {
          return false;
        }
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          c.code.toLowerCase().includes(q) ||
          c.name.toLowerCase().includes(q) ||
          (c.requisites || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [courses, facultyFilter, searchQuery, minorCodeSet]);

  // Compute 9-term sequence for the student if available
  const effectiveTerms = useMemo(() => {
    if (!currentSheetMapping) return [];
    const availableIntakes = Object.keys(currentSheetMapping.intakes);
    const defaultIntake = resolveDefaultIntakeCode(selectedStudent, currentSheetMapping);
    const block =
      currentIntakeCode && currentSheetMapping.intakes[currentIntakeCode]
        ? currentSheetMapping.intakes[currentIntakeCode]
        : defaultIntake && currentSheetMapping.intakes[defaultIntake]
        ? currentSheetMapping.intakes[defaultIntake]
        : availableIntakes.length > 0
        ? currentSheetMapping.intakes[availableIntakes[0]]
        : null;
    return deriveEffectiveTerms(block, isOjtEnabled !== false);
  }, [currentSheetMapping, currentIntakeCode, isOjtEnabled, selectedStudent]);

  const studentMandatorySet = useMemo(() => {
    const set = new Set<string>();
    for (const term of effectiveTerms) {
      for (const c of term.courses) {
        const clean = (c || '').trim().toUpperCase();
        if (clean && clean !== 'ELECTIVE') {
          set.add(clean);
        }
      }
    }
    return set;
  }, [effectiveTerms]);

  const getCoursePathwayStatus = (courseCode: string): CoursePathwayInfo | null => {
    if (!selectedStudent || !studentProfile) {
      return null;
    }

    const clean = courseCode.trim().toUpperCase();
    const transcriptStatus = computeTranscriptStatus(clean, studentProfile);

    for (let tIdx = 0; tIdx < effectiveTerms.length; tIdx++) {
      const term = effectiveTerms[tIdx];
      const match = term.courses.some((c) => c.trim().toUpperCase() === clean);
      if (match) {
        return {
          isOnPathway: true,
          termDisplay: `Kỳ ${tIdx + 1} (${formatSemester(term.termName)})`,
          transcriptStatus,
        };
      }
    }

    const trans = studentProfile.transcripts.find(
      (t) => t.unit_code.trim().toUpperCase() === clean
    );
    if (trans) {
      const status = (trans.status || '').toLowerCase();
      if (
        status === 'pass' ||
        status === 'transfer' ||
        status === 'passed' ||
        status === 'studying' ||
        status === 'enrolled'
      ) {
        const termIdx = effectiveTerms.findIndex(
          (t) =>
            normalizeTermToIntakeCode(t.termName)?.toLowerCase() ===
            normalizeTermToIntakeCode(trans.subject_semester)?.toLowerCase()
        );
        if (termIdx !== -1) {
          return {
            isOnPathway: true,
            termDisplay: `Kỳ ${termIdx + 1} (${formatSemester(effectiveTerms[termIdx].termName)})`,
            transcriptStatus,
          };
        }
        return {
          isOnPathway: true,
          termDisplay: trans.subject_semester ? `Kỳ (${formatSemester(trans.subject_semester)})` : 'Đã học',
          transcriptStatus,
        };
      }
    }

    const elective = studentProfile.electiveUnitsTaken.find(
      (e) => e.unit_code.trim().toUpperCase() === clean
    );
    if (elective) {
      const termIdx = effectiveTerms.findIndex(
        (t) =>
          normalizeTermToIntakeCode(t.termName)?.toLowerCase() ===
          normalizeTermToIntakeCode(elective.subject_semester)?.toLowerCase()
      );
      if (termIdx !== -1) {
        return {
          isOnPathway: true,
          termDisplay: `Kỳ ${termIdx + 1} (${formatSemester(effectiveTerms[termIdx].termName)})`,
          transcriptStatus,
        };
      }
      return {
        isOnPathway: true,
        termDisplay: elective.subject_semester ? `Kỳ (${formatSemester(elective.subject_semester)})` : 'Đã học (Elective)',
        transcriptStatus,
      };
    }

    return {
      isOnPathway: false,
      transcriptStatus,
    };
  };

  return (
    <div className="space-y-5">
      <PageHeaderBanner
        section="Curriculum & Planning"
        tab="Course catalog"
        tone="emerald"
        title="Danh mục môn học & Điều kiện tiên quyết"
        meta={`${courses.length} môn học`}
        description="Tra cứu toàn bộ học phần (Subj. List), khoa phụ trách, điều kiện tiên quyết và ma trận mở môn theo lộ trình."
        actions={
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm theo mã môn, tên, tiên quyết..."
              aria-label="Tìm kiếm môn học theo mã, tên hoặc điều kiện tiên quyết"
              className="w-full h-9 pl-9 pr-3 text-xs bg-white text-ink-primary border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-500"
            />
          </div>
        }
      />

      {/* 1. Main Course Catalog Table */}
      <div className="bg-surface rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card) overflow-hidden">

        {/* Faculty filter tabs */}
        <div className="p-4 border-b border-border-hairline flex items-center gap-2 text-xs overflow-x-auto">
          <span className="text-ink-muted font-medium whitespace-nowrap">Khoa:</span>
          <div className="flex items-center gap-1 p-1 bg-surface-subtle rounded-[var(--radius-md)] font-medium">
            <button
              type="button"
              onClick={() => setFacultyFilter('ALL')}
              className={`px-3 py-1 rounded-[var(--radius-sm)] transition-colors whitespace-nowrap ${
                facultyFilter === 'ALL'
                  ? 'bg-surface text-ink-primary font-semibold shadow-(--shadow-card)'
                  : 'text-ink-secondary hover:text-ink-primary'
              }`}
            >
              Tất cả ({courses.length})
            </button>
            {faculties.map((fac) => {
              const count =
                fac === 'Added'
                  ? addedCount
                  : courses.filter((c) => c.faculty === fac).length;

              return (
                <button
                  key={fac}
                  type="button"
                  onClick={() => setFacultyFilter(fac)}
                  className={`px-3 py-1 rounded-[var(--radius-sm)] transition-colors whitespace-nowrap ${
                    facultyFilter === fac
                      ? 'bg-surface text-ink-primary font-semibold shadow-(--shadow-card)'
                      : 'text-ink-secondary hover:text-ink-primary'
                  }`}
                >
                  {fac} {count > 0 ? `(${count})` : ''}
                </button>
              );
            })}
          </div>
        </div>

        {/* Catalog Table */}
        <div className="overflow-x-auto max-h-[600px]">
          <table className="w-full text-xs text-left border-collapse">
            <thead className="bg-surface-subtle border-b border-border-hairline text-ink-secondary font-semibold sticky top-0 z-10">
              <tr>
                <th className="py-2.5 px-4 w-16 text-center">Khoa</th>
                <th className="py-2.5 px-3">Mã môn</th>
                <th className="py-2.5 px-2 text-center w-16">Level</th>
                <th className="py-2.5 px-3">Phân loại</th>
                <th className="py-2.5 px-4">Tên môn học</th>
                <th className="py-2.5 px-3 text-right">Tín chỉ</th>
                <th className="py-2.5 px-4">Điều kiện tiên quyết (Requisites)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-hairline/70">
              {filteredCourses.map((c, i) => {
                const isMinorCourse =
                  minorUnitCodeSet.has(c.code.toUpperCase()) ||
                  minorCodeSet.has((c.faculty || '').toUpperCase());
                const courseLevel = c.level ?? inferCourseLevel(c.code);

                return (
                  <tr
                    key={i}
                    onClick={() => onSelectCourse(c.code)}
                    className="hover:bg-surface-subtle/60 cursor-pointer transition-colors"
                  >
                    <td className="py-2.5 px-4 text-center font-semibold text-ink-secondary">
                      {c.faculty}
                    </td>
                    <td className="py-2.5 px-3 font-mono font-bold text-ink-primary">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span>{c.code}</span>
                        {(c.isAdded || (c.sourceType === 'off_sequence' && !minorCodeSet.has((c.faculty || '').toUpperCase()))) && (
                          <StatusBadge variant="warning" className="font-sans">
                            Added
                          </StatusBadge>
                        )}
                        {isMinorCourse && (
                          <StatusBadge variant="ne" className="font-sans">
                            Minor
                          </StatusBadge>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 px-2 text-center font-mono">
                      {courseLevel ? (
                        <span className="inline-flex items-center justify-center px-1.5 py-0.5 rounded-[var(--radius-sm)] bg-surface-subtle border border-border-hairline text-[11px] font-bold text-ink-secondary">
                          Lv.{courseLevel}
                        </span>
                      ) : (
                        <span className="text-ink-muted">—</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3">
                      <span className="bg-surface-subtle text-ink-secondary border border-border-hairline px-2 py-0.5 rounded-[var(--radius-sm)] font-medium">
                        {c.type}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 font-semibold text-ink-primary">
                      {c.name}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-ink-secondary tabular-nums">
                      {c.cps} CPS
                    </td>
                    <td className="py-2.5 px-4">
                      <code className="font-mono text-ink-secondary bg-surface-subtle border border-border-hairline px-2 py-0.5 rounded-[var(--radius-sm)] text-[11px]">
                        {c.requisites && c.requisites.trim() && c.requisites.trim().toUpperCase() !== '#N/A'
                          ? c.requisites
                          : 'None'}
                      </code>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* 2. Recognized Minors Section (Driven dynamically by sheet Minor) */}
      <section className="space-y-6 pt-2">
        <div className="bg-surface rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card) p-5 sm:p-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-border-hairline">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="p-1.5 rounded-[var(--radius-md)] bg-status-ne-bg text-status-ne border border-status-ne-border">
                  <Layers className="w-5 h-5" />
                </span>
                <h2 className="text-base font-bold text-ink-primary tracking-tight">
                  Minor được công nhận (Swinburne Vietnam)
                </h2>
                <StatusBadge variant="ne" mono>
                  {effectiveMinorsCatalog.length} minors (sheet Minor)
                </StatusBadge>
              </div>
              <p className="text-xs text-ink-muted mt-1 italic">
                From Minor sheet · BUS / Non-BUS paths
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {/* Path filter: Theo SV / Tất cả / BUS / Non-BUS */}
              <div className="inline-flex items-center gap-1 p-1 bg-surface-subtle border border-border-hairline rounded-[var(--radius-md)] text-xs">
                {[
                  {
                    id: 'AUTO' as const,
                    label: selectedStudent
                      ? `Theo SV (${studentIsBus ? 'BUS' : 'Non-BUS'})`
                      : 'Tất cả dòng',
                  },
                  ...(selectedStudent ? [{ id: 'ALL' as const, label: 'Tất cả dòng' }] : []),
                  { id: 'BUS' as const, label: 'Lộ trình BUS' },
                  { id: 'NON_BUS' as const, label: 'Lộ trình Non-BUS' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setMinorPathFilter(opt.id)}
                    className={`px-2.5 py-1 rounded-[var(--radius-sm)] transition-colors cursor-pointer whitespace-nowrap ${
                      minorPathFilter === opt.id
                        ? 'bg-surface text-ink-primary font-semibold shadow-(--shadow-card)'
                        : 'text-ink-secondary hover:text-ink-primary'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {selectedStudent ? (
                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline text-xs">
                  <span className="text-ink-muted font-medium">Đối chiếu SV:</span>
                  <span className="font-mono font-bold text-ink-primary">{selectedStudent.student_code}</span>
                  <span className="text-ink-secondary">· {selectedStudent.full_name}</span>
                </div>
              ) : (
                <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline text-xs text-ink-muted">
                  <span>No student selected</span>
                </div>
              )}
              {currentTermInfo?.termCode && (
                <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline text-xs text-ink-secondary">
                  <Calendar className="w-3.5 h-3.5 text-ink-muted shrink-0" />
                  <span>
                    Xét lịch mở từ <strong className="font-mono text-ink-primary">{currentTermInfo.termCode}</strong>
                  </span>
                </div>
              )}
            </div>
          </div>

          {effectiveMinorsCatalog.length === 0 ? (
            <div className="mt-6 p-8 text-center text-xs text-ink-muted bg-surface-subtle rounded-[var(--radius-lg)] border border-border-hairline">
              Chưa có dữ liệu Minor. Vui lòng thiết lập hoặc import sheet <code className="font-mono font-bold">Minor</code> tại tab <strong>Curriculum &amp; Planning → Course sequence</strong>.
            </div>
          ) : (
            <div className="mt-6 space-y-6">
              {effectiveMinorsCatalog.map((minor) => {
                // Determine applicable active/replacement slots for current filter
                const busSheetStudent: Student | null =
                  activeMinorFilterMode === 'BUS'
                    ? ({ course_intake: 'BUS', major_intake: 'BUS', status: 'INTAKE COURSE', student_login: '', full_name: '', student_code: '', intake_course: '' } as Student)
                    : activeMinorFilterMode === 'NON_BUS'
                    ? ({ course_intake: 'CS', major_intake: 'CS', status: 'INTAKE COURSE', student_login: '', full_name: '', student_code: '', intake_course: '' } as Student)
                    : selectedStudent || null;

                const effectiveFilterSheet =
                  activeMinorFilterMode === 'BUS'
                    ? 'BUS-BA'
                    : activeMinorFilterMode === 'NON_BUS'
                    ? 'CS-AI'
                    : currentSheetMapping?.sheetCode || null;

                const activeSlotsForView =
                  activeMinorFilterMode === 'ALL'
                    ? minor.slots
                    : getMinorSlotsForStudent(
                        minor,
                        busSheetStudent,
                        effectiveFilterSheet,
                        activeMinorFilterMode === 'BUS' || activeMinorFilterMode === 'NON_BUS'
                          ? minorPathFilter === 'AUTO'
                            ? studentMandatorySet
                            : undefined
                          : undefined
                      );

                const activePrimarySet = new Set(activeSlotsForView.map((s) => s.primaryCode));
                const activeLegacySet = new Set(
                  activeSlotsForView.flatMap((s) => s.legacyCodes)
                );

                // Rows to display in table
                const displayedCourses = minor.courses.filter((c) => {
                  if (activeMinorFilterMode === 'ALL') return true;
                  return (
                    activePrimarySet.has(c.code.toUpperCase()) ||
                    activeLegacySet.has(c.code.toUpperCase())
                  );
                });

                const slotCount = activeSlotsForView.length;
                const totalCPS = activeSlotsForView.reduce(
                  (sum, s) => sum + (s.primaryRow.cps || 12.5),
                  0
                );

                return (
                  <div
                    key={minor.code}
                    className="rounded-[var(--radius-lg)] border border-border-hairline overflow-hidden shadow-(--shadow-card) bg-surface"
                  >
                    {/* Table Header / Title */}
                    <div className="px-4 py-3 bg-surface-subtle/70 border-b border-border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <span className="w-2 h-2 rounded-full bg-status-ne" />
                        <h3 className="text-sm font-bold text-ink-primary">
                          {minor.title}
                        </h3>
                        <StatusBadge variant="ne" mono>
                          {slotCount} slot · {totalCPS} CPS
                        </StatusBadge>
                        {activeMinorFilterMode !== 'ALL' && (
                          <StatusBadge
                            variant={activeMinorFilterMode === 'BUS' ? 'warning' : 'studying'}
                          >
                            {activeMinorFilterMode === 'BUS' ? 'Path: BUS' : 'Path: Non-BUS'}
                          </StatusBadge>
                        )}
                      </div>

                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setSelectedReportMinorCode(minor.code)}
                        className="text-status-ne border-status-ne-border hover:bg-status-ne-bg self-start sm:self-auto"
                        title={`Xem danh sách sinh viên đã hoàn thành hoặc đang học ít nhất 1 môn của ${minor.code}`}
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5" />
                        <span>Báo cáo tiến độ</span>
                      </Button>
                    </div>

                    {/* Table */}
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left border-collapse">
                        <thead className="bg-surface-subtle/80 border-b border-border-hairline text-ink-secondary font-semibold">
                          <tr>
                            <th className="py-2.5 px-3 text-center w-16 whitespace-nowrap">STT</th>
                            <th className="py-2.5 px-3 w-32 whitespace-nowrap">Mã môn</th>
                            <th className="py-2.5 px-4 min-w-[200px]">Tên môn</th>
                            <th className="py-2.5 px-3 min-w-[140px]">Vai trò / Trạng thái</th>
                            <th className="py-2.5 px-3 text-center w-24 whitespace-nowrap">Path</th>
                            <th className="py-2.5 px-3 text-right w-20 whitespace-nowrap">CPS</th>
                            <th className="py-2.5 px-4 min-w-[180px]">Tiên quyết</th>
                            <th className="py-2.5 px-4 min-w-[160px] whitespace-nowrap">Trên lộ trình SV</th>
                            <th className="py-2.5 px-4 min-w-[220px]">Ghi chú nghiệp vụ</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border-hairline/70">
                          {displayedCourses.map((c, idx) => {
                            const pathwayStatus = getCoursePathwayStatus(c.code);
                            const isPhasingOut = c.status.toLowerCase() === 'phasing out';
                            const isReplacement = c.status.toLowerCase() === 'replacement';
                            const lifecycle = resolveMinorPhasingLifecycle(
                              c.code,
                              c.status,
                              minorScheduleIndex
                            );
                            const isPhasedOutClosed = isPhasingOut && lifecycle.state === 'phased_out';
                            const isPhasingTransition =
                              isPhasingOut && lifecycle.state === 'active_transition';
                            const isPhasingUnmapped = isPhasingOut && lifecycle.state === 'unmapped';

                            const replacedLegacyLifecycle =
                              isReplacement && c.replacesCode
                                ? resolveMinorPhasingLifecycle(
                                    c.replacesCode,
                                    'Phasing out',
                                    minorScheduleIndex
                                  )
                                : null;
                            const isReplacementDeferred =
                              isReplacement &&
                              replacedLegacyLifecycle?.state === 'active_transition' &&
                              pathwayStatus?.transcriptStatus !== 'Pass' &&
                              pathwayStatus?.transcriptStatus !== 'Đang học';

                            return (
                              <tr
                                key={`${minor.code}-${c.code}-${idx}`}
                                onClick={() => onSelectCourse(c.code)}
                                className={`cursor-pointer transition-colors ${
                                  isPhasedOutClosed
                                    ? 'bg-slate-300/80 hover:bg-slate-300 text-slate-700'
                                    : isReplacementDeferred
                                    ? 'bg-slate-100/85 hover:bg-slate-100 text-slate-500'
                                    : isPhasingTransition
                                    ? 'bg-amber-50/45 hover:bg-amber-50/75'
                                    : 'hover:bg-surface-subtle/60'
                                }`}
                              >
                                <td className="py-3 px-3 text-center font-mono tabular-nums font-bold text-ink-secondary">
                                  <span
                                    className={`inline-flex items-center justify-center w-6 h-6 rounded-full border text-xs ${
                                      isPhasedOutClosed
                                        ? 'bg-slate-400/50 border-slate-500/50 text-slate-800'
                                        : isReplacementDeferred
                                        ? 'bg-slate-200/70 border-slate-300 text-slate-500'
                                        : isPhasingTransition
                                        ? 'bg-amber-100 border-amber-300 text-amber-900'
                                        : 'bg-surface-subtle border-border-hairline text-ink-primary'
                                    }`}
                                  >
                                    {idx + 1}
                                  </span>
                                </td>

                                <td className="py-3 px-3 font-mono font-bold text-ink-primary">
                                  <div className="flex flex-col gap-1">
                                    <span
                                      className={
                                        isPhasedOutClosed
                                          ? 'text-slate-700 line-through decoration-slate-600 decoration-[1.5px]'
                                          : isReplacementDeferred
                                          ? 'text-slate-500 hover:underline'
                                          : 'text-brand-red hover:underline'
                                      }
                                    >
                                      {c.code}
                                    </span>
                                    {c.replacesCode && (
                                      <span
                                        className={`inline-flex items-center gap-1 text-[10px] font-normal ${
                                          isReplacementDeferred
                                            ? 'text-slate-400'
                                            : 'text-status-completed'
                                        }`}
                                      >
                                        <ArrowRightLeft className="w-2.5 h-2.5" />
                                        thay {c.replacesCode}
                                      </span>
                                    )}
                                    {c.replacedByCode && (
                                      <span
                                        className={`inline-flex items-center gap-1 text-[10px] font-medium ${
                                          isPhasedOutClosed ? 'text-slate-700' : 'text-status-warning'
                                        }`}
                                      >
                                        → {c.replacedByCode}
                                      </span>
                                    )}
                                  </div>
                                </td>

                                <td
                                  className={`py-3 px-4 font-semibold ${
                                    isPhasedOutClosed
                                      ? 'text-slate-700'
                                      : isReplacementDeferred
                                      ? 'text-slate-500 font-medium'
                                      : 'text-ink-primary'
                                  }`}
                                >
                                  {c.name}
                                </td>

                                <td className="py-3 px-3">
                                  <div className="flex flex-col items-start gap-1">
                                    <StatusBadge
                                      variant={
                                        isReplacementDeferred
                                          ? 'neutral'
                                          : c.role.toLowerCase().includes('bus-required')
                                          ? 'warning'
                                          : c.role.toLowerCase().includes('alternative')
                                          ? 'elective'
                                          : 'neutral'
                                      }
                                    >
                                      {c.role}
                                    </StatusBadge>
                                    <StatusBadge
                                      variant={
                                        isReplacementDeferred
                                          ? 'neutral'
                                          : isReplacement
                                          ? 'completed'
                                          : isPhasingTransition
                                          ? 'warning'
                                          : isPhasedOutClosed
                                          ? 'neutral'
                                          : isPhasingUnmapped
                                          ? 'warning'
                                          : 'studying'
                                      }
                                      className={
                                        isPhasedOutClosed
                                          ? 'bg-slate-700! text-slate-100! border-slate-700!'
                                          : isReplacementDeferred
                                          ? 'bg-slate-200/80! text-slate-600! border-slate-300!'
                                          : ''
                                      }
                                    >
                                      {isPhasedOutClosed
                                        ? 'Đã ngừng mở'
                                        : isReplacementDeferred
                                        ? 'Chờ thay thế'
                                        : isPhasingTransition
                                        ? 'Phasing out · còn mở'
                                        : c.status}
                                    </StatusBadge>
                                    {isPhasingTransition && lifecycle.lastScheduledTerm && (
                                      <span className="text-[10px] font-mono text-amber-800 leading-tight">
                                        Đến {lifecycle.lastScheduledTerm}
                                      </span>
                                    )}
                                    {isReplacementDeferred &&
                                      replacedLegacyLifecycle?.lastScheduledTerm && (
                                        <span className="text-[10px] font-mono text-slate-500 leading-tight">
                                          Sau {replacedLegacyLifecycle.lastScheduledTerm}
                                        </span>
                                      )}
                                    {isPhasedOutClosed && lifecycle.lastScheduledTerm && (
                                      <span className="text-[10px] font-mono text-slate-600 leading-tight">
                                        Kỳ cuối: {lifecycle.lastScheduledTerm}
                                      </span>
                                    )}
                                    {isPhasingUnmapped && (
                                      <span className="text-[10px] text-ink-muted leading-tight">
                                        Theo lịch mở thực tế
                                      </span>
                                    )}
                                  </div>
                                </td>

                                <td className={`py-3 px-3 text-center ${isReplacementDeferred ? 'opacity-65' : ''}`}>
                                  <div className="flex items-center justify-center gap-1 flex-wrap">
                                    {c.pathBus && (
                                      <StatusBadge variant="warning" mono>
                                        BUS
                                      </StatusBadge>
                                    )}
                                    {c.pathNonBus && (
                                      <StatusBadge variant="studying" mono>
                                        Non-BUS
                                      </StatusBadge>
                                    )}
                                  </div>
                                </td>

                                <td
                                  className={`py-3 px-3 text-right font-mono tabular-nums font-medium ${
                                    isPhasedOutClosed
                                      ? 'text-slate-700'
                                      : isReplacementDeferred
                                      ? 'text-slate-400'
                                      : 'text-ink-secondary'
                                  }`}
                                >
                                  {c.cps} CPS
                                </td>

                                <td className="py-3 px-4">
                                  <code
                                    className={`font-mono border px-2 py-0.5 rounded-[var(--radius-sm)] text-[11px] inline-block ${
                                      isPhasedOutClosed
                                        ? 'bg-slate-200/85 border-slate-400/70 text-slate-700'
                                        : isReplacementDeferred
                                        ? 'bg-slate-100 border-slate-200 text-slate-500'
                                        : 'bg-surface-subtle border-border-hairline text-ink-secondary'
                                    }`}
                                  >
                                    {c.requisites}
                                  </code>
                                </td>

                                <td className={`py-3 px-4 ${isReplacementDeferred ? 'opacity-70' : ''}`}>
                                  {pathwayStatus === null ? (
                                    <span
                                      className={`font-mono text-base font-bold pl-3 ${
                                        isPhasedOutClosed
                                          ? 'text-slate-600'
                                          : isReplacementDeferred
                                          ? 'text-slate-400'
                                          : 'text-ink-muted'
                                      }`}
                                    >
                                      —
                                    </span>
                                  ) : (
                                    <div className="flex flex-col items-start gap-1">
                                      {pathwayStatus.isOnPathway ? (
                                        <StatusBadge
                                          variant="completed"
                                          icon={<CheckCircle2 className="w-3 h-3" />}
                                        >
                                          Thuộc lộ trình
                                        </StatusBadge>
                                      ) : (
                                        <StatusBadge variant="ne">
                                          Ngoài lộ trình (Minor)
                                        </StatusBadge>
                                      )}

                                      {pathwayStatus.transcriptStatus === 'Pass' && (
                                        <StatusBadge
                                          variant="completed"
                                          icon={<CheckCircle2 className="w-3 h-3" />}
                                        >
                                          Pass
                                        </StatusBadge>
                                      )}
                                      {pathwayStatus.transcriptStatus === 'Đang học' && (
                                        <StatusBadge
                                          variant="studying"
                                          icon={<RotateCw className="w-3 h-3" />}
                                        >
                                          Đang học
                                        </StatusBadge>
                                      )}
                                      {pathwayStatus.transcriptStatus === 'Fail' && (
                                        <StatusBadge
                                          variant="failed"
                                          icon={<AlertCircle className="w-3 h-3" />}
                                        >
                                          Fail
                                        </StatusBadge>
                                      )}
                                      {pathwayStatus.transcriptStatus === 'Chưa học' && (
                                        <StatusBadge
                                          variant="neutral"
                                          icon={<Clock className="w-3 h-3" />}
                                        >
                                          Chưa học
                                        </StatusBadge>
                                      )}
                                    </div>
                                  )}
                                </td>

                                <td className="py-3 px-4">
                                  {pathwayStatus?.isOnPathway ? (
                                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[var(--radius-sm)] text-xs font-semibold bg-status-completed-bg text-status-completed border border-status-completed-border font-mono tabular-nums">
                                      <Calendar className="w-3.5 h-3.5 shrink-0" />
                                      <span>{pathwayStatus.termDisplay}</span>
                                    </span>
                                  ) : (
                                    <div className="flex flex-col items-start gap-1">
                                      <span
                                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[var(--radius-sm)] text-xs font-medium border ${
                                          isPhasedOutClosed
                                            ? 'bg-slate-200/85 text-slate-700 border-slate-400/70'
                                            : isReplacementDeferred
                                            ? 'bg-slate-100 text-slate-500 border-slate-200'
                                            : isPhasingTransition
                                            ? 'bg-amber-50 text-amber-900 border-amber-200'
                                            : 'bg-surface-subtle text-ink-primary border-border-hairline'
                                        }`}
                                      >
                                        <Clock
                                          className={`w-3.5 h-3.5 shrink-0 ${
                                            isPhasedOutClosed
                                              ? 'text-slate-600'
                                              : isReplacementDeferred
                                              ? 'text-slate-400'
                                              : isPhasingTransition
                                              ? 'text-amber-700'
                                              : 'text-ink-muted'
                                          }`}
                                        />
                                        <span>{c.outsideArrangement}</span>
                                      </span>
                                      {isPhasingTransition && lifecycle.upcomingSheetCodes.length > 0 && (
                                        <span className="text-[10px] text-amber-800 px-1">
                                          Còn trên mapping: {lifecycle.upcomingSheetCodes.join(', ')} (đến {lifecycle.lastScheduledTerm})
                                        </span>
                                      )}
                                      {isReplacementDeferred && c.replacesCode && (
                                        <span className="text-[10px] text-slate-500 px-1">
                                          Chưa cần học — {c.replacesCode} vẫn mở đến {replacedLegacyLifecycle?.lastScheduledTerm}
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* 3. Course Planning Section (Ma trận môn × kỳ) */}
      <CoursePlanningMatrixSection
        sequenceSheets={sequenceSheets}
        courseCatalog={courseCatalog}
        onSelectCourse={onSelectCourse}
        currentTermOverride={currentTermInfo?.termCode}
        minorsCatalog={effectiveMinorsCatalog}
      />

      {/* Modal Báo cáo tiến độ Minor */}
      {selectedReportMinorCode && (
        <MinorProgressReportModal
          isOpen={Boolean(selectedReportMinorCode)}
          onClose={() => setSelectedReportMinorCode(null)}
          minorCode={selectedReportMinorCode}
          students={students}
          transcriptsByStudent={transcriptsByStudent}
          exemptionsByStudent={exemptionsByStudent}
          courseCatalog={courseCatalog}
          minorsCatalog={effectiveMinorsCatalog}
          onSelectStudent={onSelectStudent}
        />
      )}
    </div>
  );
};
