import React, { useState, useMemo } from 'react';
import { Search, GraduationCap, Layers, CheckCircle2, Calendar, Clock, FileSpreadsheet, RotateCw, AlertCircle } from 'lucide-react';
import { CourseInfo, Student, StudentTranscriptProfile, SheetMapping, TranscriptEntry, ExemptionEntry, CurrentTermInfo } from '../types';
import { RECOGNIZED_MINORS_CATALOG } from '../utils/minorRules';
import { deriveEffectiveTerms } from './PathwayMatrix';
import { normalizeTermToIntakeCode, resolveDefaultIntakeCode } from '../utils/mappingRules';
import { formatSemester } from '../utils/formatSemester';
import { MinorProgressReportModal } from './MinorProgressReportModal';
import { CoursePlanningMatrixSection } from './CoursePlanningMatrixSection';
import { Button, StatusBadge } from './ui';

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
  // 1. Pass / Transfer / Passed
  if (profile.completedUnits.has(cleanCode)) {
    return 'Pass';
  }

  // 2. Currently Studying / Enrolled
  if (profile.studyingUnits.has(cleanCode)) {
    return 'Đang học';
  }

  // 3. Previously Failed and not yet passed/re-enrolled
  if (profile.failedUnits.has(cleanCode)) {
    return 'Fail';
  }

  // 4. Double check transcripts array in case of status naming nuances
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
}) => {
  const [facultyFilter, setFacultyFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedReportMinorCode, setSelectedReportMinorCode] = useState<string | null>(null);

  const courses = useMemo(() => Array.from(courseCatalog.values()), [courseCatalog]);

  const addedCount = useMemo(() => {
    return courses.filter((c) => c.isAdded || c.sourceType === 'off_sequence' || c.faculty === 'Added').length;
  }, [courses]);

  const faculties = useMemo(() => {
    const set = new Set<string>();
    courses.forEach((c) => {
      if (c.faculty && c.faculty !== 'Added' && c.faculty !== 'MN-MMDESV') {
        set.add(c.faculty);
      }
    });
    const standard = ['CS', 'BUS', 'MCMN', 'MN-MMDESV'];
    const other = Array.from(set).filter((f) => !standard.includes(f)).sort();
    return [...standard, ...other, 'Added'];
  }, [courses]);

  const filteredCourses = useMemo(() => {
    return courses.filter((c) => {
      if (facultyFilter !== 'ALL') {
        if (facultyFilter === 'Added') {
          if (!c.isAdded && c.sourceType !== 'off_sequence' && c.faculty !== 'Added') {
            return false;
          }
        } else if (facultyFilter === 'MN-MMDESV') {
          if (c.faculty !== 'MN-MMDESV' && !c.code.startsWith('DCO')) {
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
  }, [courses, facultyFilter, searchQuery]);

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

  /**
   * Evaluates if a course belongs to student's core/major/elective pathway
   * and returns its placement and transcript status
   */
  const getCoursePathwayStatus = (courseCode: string): CoursePathwayInfo | null => {
    if (!selectedStudent || !studentProfile) {
      return null;
    }

    const clean = courseCode.trim().toUpperCase();
    const transcriptStatus = computeTranscriptStatus(clean, studentProfile);

    // 1. Check if course is explicitly in effectiveTerms on the 9-term matrix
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

    // 2. Check student transcripts (Pass, Transfer, Studying)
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

    // 3. Check student elective units taken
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
    <div className="space-y-8">
      {/* 1. Main Course Catalog Table */}
      <div className="bg-surface rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card) overflow-hidden">
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-border-hairline bg-surface-subtle/60 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-ink-primary tracking-tight flex items-center gap-2">
              <GraduationCap className="w-5 h-5 text-ink-secondary" />
              <span>Danh mục môn học &amp; Điều kiện tiên quyết (Subj. List)</span>
            </h2>
            <p className="text-xs text-ink-muted mt-0.5">
              Tổng cộng <strong className="text-ink-primary font-mono tabular-nums">{courses.length} môn học</strong> trong hệ thống đào tạo
            </p>
          </div>

          {/* Search */}
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm theo mã môn, tên, tiên quyết..."
              aria-label="Tìm kiếm môn học theo mã, tên hoặc điều kiện tiên quyết"
              className="w-full pl-9 pr-3 py-1.5 text-xs bg-surface text-ink-primary border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-brand-red/25 focus:border-brand-red"
            />
          </div>
        </div>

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
                  : fac === 'MN-MMDESV'
                  ? courses.filter((c) => c.faculty === 'MN-MMDESV' || c.code.startsWith('DCO')).length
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
                <th className="py-2.5 px-3">Phân loại</th>
                <th className="py-2.5 px-4">Tên môn học</th>
                <th className="py-2.5 px-3 text-right">Tín chỉ</th>
                <th className="py-2.5 px-4">Điều kiện tiên quyết (Requisites)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-hairline/70">
              {filteredCourses.map((c, i) => (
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
                      {(c.isAdded || c.sourceType === 'off_sequence') && (
                        <StatusBadge variant="warning" className="font-sans">
                          Added
                        </StatusBadge>
                      )}
                      {(c.faculty === 'MN-MMDESV' || c.code.startsWith('DCO')) && (
                        <StatusBadge variant="ne" className="font-sans">
                          Minor
                        </StatusBadge>
                      )}
                    </div>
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
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 2. Recognized Minors Section (Swinburne Vietnam) */}
      <section className="space-y-6 pt-2">
        <div className="bg-surface rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card) p-5 sm:p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border-hairline">
            <div>
              <div className="flex items-center gap-2">
                <span className="p-1.5 rounded-[var(--radius-md)] bg-status-ne-bg text-status-ne border border-status-ne-border">
                  <Layers className="w-5 h-5" />
                </span>
                <h2 className="text-base font-bold text-ink-primary tracking-tight">
                  Minor được công nhận (Swinburne Vietnam)
                </h2>
              </div>
              <p className="text-xs text-ink-muted mt-1 italic">
                Sinh viên mọi ngành có thể đăng ký minor qua slot Elective (và Overload nếu được duyệt).
              </p>
            </div>

            {selectedStudent ? (
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline text-xs">
                <span className="text-ink-muted font-medium">Đối chiếu SV:</span>
                <span className="font-mono font-bold text-ink-primary">{selectedStudent.student_code}</span>
                <span className="text-ink-secondary">· {selectedStudent.full_name}</span>
              </div>
            ) : (
              <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline text-xs text-ink-muted">
                <span>Chưa chọn sinh viên để đối chiếu lộ trình</span>
              </div>
            )}
          </div>

          <div className="mt-6 space-y-6">
            {RECOGNIZED_MINORS_CATALOG.map((minor) => {
              const totalCPS = minor.courses.reduce((sum, c) => sum + c.cps, 0);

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
                        {minor.courses.length} môn · {totalCPS} CPS
                      </StatusBadge>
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
                          <th className="py-2.5 px-3 text-center w-28 whitespace-nowrap">
                            STT (gợi ý)
                          </th>
                          <th className="py-2.5 px-3 w-28 whitespace-nowrap">Mã</th>
                          <th className="py-2.5 px-4 min-w-[220px]">Tên</th>
                          <th className="py-2.5 px-3 text-right w-20 whitespace-nowrap">CPS</th>
                          <th className="py-2.5 px-4 min-w-[200px]">Tiên quyết</th>
                          <th className="py-2.5 px-4 min-w-[200px] whitespace-nowrap">Trên lộ trình SV</th>
                          <th className="py-2.5 px-4 min-w-[240px]">Gợi ý sắp xếp</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-hairline/70">
                        {minor.courses.map((c) => {
                          const pathwayStatus = getCoursePathwayStatus(c.code);

                          return (
                            <tr
                              key={c.code}
                              onClick={() => onSelectCourse(c.code)}
                              className="hover:bg-surface-subtle/60 cursor-pointer transition-colors"
                            >
                              {/* STT (theo thứ tự học gợi ý) */}
                              <td className="py-3 px-3 text-center font-mono tabular-nums font-bold text-ink-secondary">
                                <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-surface-subtle border border-border-hairline text-ink-primary text-xs">
                                  {c.stt}
                                </span>
                              </td>

                              {/* Mã môn */}
                              <td className="py-3 px-3 font-mono font-bold text-ink-primary">
                                <span className="text-brand-red hover:underline">
                                  {c.code}
                                </span>
                              </td>

                              {/* Tên môn */}
                              <td className="py-3 px-4 font-semibold text-ink-primary">
                                {c.name}
                              </td>

                              {/* CPS */}
                              <td className="py-3 px-3 text-right font-mono text-ink-secondary tabular-nums font-medium">
                                {c.cps} CPS
                              </td>

                              {/* Tiên quyết */}
                              <td className="py-3 px-4">
                                <code className="font-mono text-ink-secondary bg-surface-subtle border border-border-hairline px-2 py-0.5 rounded-[var(--radius-sm)] text-[11px] inline-block">
                                  {c.requisites}
                                </code>
                              </td>

                              {/* Trên lộ trình SV & Trạng thái học tập */}
                              <td className="py-3 px-4">
                                {pathwayStatus === null ? (
                                  <span className="text-ink-muted font-mono text-base font-bold pl-3">—</span>
                                ) : (
                                  <div className="flex flex-col items-start gap-1">
                                    {/* Dòng 1: Vị trí trên path */}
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

                                    {/* Dòng 2: Trạng thái transcript */}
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

                              {/* Gợi ý sắp xếp */}
                              <td className="py-3 px-4">
                                {pathwayStatus?.isOnPathway ? (
                                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[var(--radius-sm)] text-xs font-semibold bg-status-completed-bg text-status-completed border border-status-completed-border font-mono tabular-nums">
                                    <Calendar className="w-3.5 h-3.5 shrink-0" />
                                    <span>{pathwayStatus.termDisplay}</span>
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[var(--radius-sm)] text-xs font-medium bg-surface-subtle text-ink-primary border border-border-hairline">
                                    <Clock className="w-3.5 h-3.5 text-ink-muted shrink-0" />
                                    <span>{c.outsideArrangement}</span>
                                  </span>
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
        </div>
      </section>

      {/* 3. Course Planning Section (Ma trận môn × kỳ) */}
      <CoursePlanningMatrixSection
        sequenceSheets={sequenceSheets}
        courseCatalog={courseCatalog}
        onSelectCourse={onSelectCourse}
        currentTermOverride={currentTermInfo?.termCode}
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
          onSelectStudent={onSelectStudent}
        />
      )}
    </div>
  );
};
