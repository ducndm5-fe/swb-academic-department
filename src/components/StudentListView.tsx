import React, { useState, useMemo } from 'react';
import {
  Student,
  DatasetState,
  SheetMapping,
  StudentTranscriptProfile,
} from '../types';
import { buildStudentTranscriptProfile } from '../utils/studentProfile';
import {
  mapMajorToSheet,
  resolveDefaultIntakeCode,
  normalizeTermToIntakeCode,
  getIntakeChronologicalOrder,
  isTargetStatus,
  isWaitingForConditions,
  getMajorDisplayName,
  getStatusLabel,
} from '../utils/mappingRules';
import { isOjtCourse } from '../utils/ojtRules';
import { formatSemester } from '../utils/formatSemester';
import {
  Search,
  Download,
  GraduationCap,
  Calendar,
  Layers,
  BookOpen,
  Briefcase,
  Filter,
  FileSpreadsheet,
  Table2,
  LayoutGrid,
  Eye,
  X,
} from 'lucide-react';
import { deriveEffectiveTerms } from './PathwayMatrix';
import * as XLSX from 'xlsx';
import {
  generatePathwayReport,
  exportPathwayReportToExcel,
  termToOrder,
  PathwayReportResult,
  PathwaySummaryItem,
  PathwayGridStudentRow,
  PathwayGraduationStatus,
} from '../utils/pathwayReport';
import { Button, StatusBadge } from './ui';

interface StudentListViewProps {
  dataset: DatasetState;
  onSelectCourse: (courseCode: string, slotSemester?: string, isElective?: boolean) => void;
  onSelectStudent?: (student: Student) => void;
  initialSelectedStudent?: Student | null;
}

interface StudentRowData {
  student: Student;
  profile: StudentTranscriptProfile;
  sheetCode: string | null;
  sheetMapping: SheetMapping | null;
  intakeCode: string | null;
  cpsDisplay: string;
  studiedList: string[];
  remainingList: string[];
  studiedStr: string;
  remainingStr: string;
  remWithoutOjt: number;
  remWithOjt: number;
  electiveLeftStr: string;
}

function formatCPS(n: number): string {
  const rounded = Math.round(n * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

function getProgressBadgeStyle(status: PathwayGraduationStatus) {
  switch (status) {
    case 'Hoàn thành':
      return {
        badge: 'bg-status-completed-bg text-status-completed border-status-completed-border',
        dot: 'bg-status-completed',
      };
    case 'Đúng tiến độ':
      return {
        badge: 'bg-surface-subtle text-ink-secondary border-border-hairline',
        dot: 'bg-ink-muted',
      };
    case 'Có nguy cơ':
      return {
        badge: 'bg-status-warning-bg text-status-warning border-status-warning-border',
        dot: 'bg-status-warning',
      };
    case 'Trễ hạn':
      return {
        badge: 'bg-status-failed-bg text-status-failed border-status-failed-border',
        dot: 'bg-status-failed',
      };
    default:
      return {
        badge: 'bg-surface-subtle text-ink-secondary border-border-hairline',
        dot: 'bg-ink-muted',
      };
  }
}

export const StudentListView: React.FC<StudentListViewProps> = ({
  dataset,
  onSelectCourse,
  onSelectStudent,
  initialSelectedStudent,
}) => {
  // 1. Filter States
  const [selectedIntake, setSelectedIntake] = useState<string>('ALL');
  const [selectedCourse, setSelectedCourse] = useState<string>('ALL');
  const [selectedMajor, setSelectedMajor] = useState<string>('ALL');
  const [selectedStatus, setSelectedStatus] = useState<string>('ALL');
  const [selectedProgressStatus, setSelectedProgressStatus] = useState<string>('ALL');
  const [viewMode, setViewMode] = useState<'summary' | 'grid' | 'classic'>('summary');
  const [includeWaitingConditions, setIncludeWaitingConditions] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Selected student row for highlight & syncing representative pathway
  const [selectedStudentCode, setSelectedStudentCode] = useState<string | null>(
    initialSelectedStudent?.student_code || null
  );
  
  // Per-student OJT overrides
  const [ojtOverrides, setOjtOverrides] = useState<Record<string, boolean>>({});

  // Count how many students in total dataset target group are waiting for conditions
  const waitingConditionsCount = useMemo(() => {
    return dataset.students.filter(
      (s) => isTargetStatus(s.status) && isWaitingForConditions(s.status)
    ).length;
  }, [dataset.students]);

  // 2. Base Target Students
  // Yêu cầu: Loại filter đi những sinh viên "Waiting for conditions" (hoặc "SUT Completed and Waiting for graduation")
  const targetStudents = useMemo(() => {
    return dataset.students.filter((s) => {
      if (!isTargetStatus(s.status)) return false;
      if (!includeWaitingConditions && isWaitingForConditions(s.status)) {
        return false;
      }
      return true;
    });
  }, [dataset.students, includeWaitingConditions]);

  // Pathway & Graduation Report data computed for target students
  const pathwayReport: PathwayReportResult = useMemo(() => {
    return generatePathwayReport(targetStudents, dataset, undefined, ojtOverrides);
  }, [targetStudents, dataset, ojtOverrides]);

  const summaryByStudentMap = useMemo(() => {
    const map = new Map<string, PathwaySummaryItem>();
    for (const s of pathwayReport.summaries) {
      map.set(s.stdId.toUpperCase(), s);
    }
    return map;
  }, [pathwayReport.summaries]);

  const gridRowByStudentMap = useMemo(() => {
    const map = new Map<string, PathwayGridStudentRow>();
    for (const r of pathwayReport.gridRows) {
      map.set(r.student.student_code.toUpperCase(), r);
    }
    return map;
  }, [pathwayReport.gridRows]);

  const progressStats = useMemo(() => {
    let completed = 0;
    let onTrack = 0;
    let atRisk = 0;
    let delayed = 0;
    for (const s of pathwayReport.summaries) {
      if (s.status === 'Hoàn thành') completed++;
      else if (s.status === 'Đúng tiến độ') onTrack++;
      else if (s.status === 'Có nguy cơ') atRisk++;
      else if (s.status === 'Trễ hạn') delayed++;
    }
    return { total: pathwayReport.summaries.length, completed, onTrack, atRisk, delayed };
  }, [pathwayReport.summaries]);

  // 3. Extract Distinct Filter Options
  const intakeOptions = useMemo(() => {
    const intakeSet = new Set<string>();
    for (const s of targetStudents) {
      const norm = normalizeTermToIntakeCode(s.intake_course) || normalizeTermToIntakeCode(s.intake);
      if (norm) {
        intakeSet.add(norm);
      } else if (s.intake_course) {
        const formatted = formatSemester(s.intake_course.trim());
        if (formatted) intakeSet.add(formatted);
      }
    }
    // Also include intakes from sequence sheets if available
    for (const sheet of dataset.sequenceSheets.values()) {
      for (const intake of Object.keys(sheet.intakes)) {
        intakeSet.add(formatSemester(intake) || intake);
      }
    }
    return Array.from(intakeSet).sort((a, b) => {
      return getIntakeChronologicalOrder(a) - getIntakeChronologicalOrder(b);
    });
  }, [targetStudents, dataset.sequenceSheets]);

  const courseOptions = useMemo(() => {
    const courseSet = new Set<string>();
    for (const s of targetStudents) {
      if (s.course_intake && s.course_intake.trim()) {
        courseSet.add(s.course_intake.trim());
      }
    }
    return Array.from(courseSet).sort();
  }, [targetStudents]);

  const majorOptions = useMemo(() => {
    const majorSet = new Set<string>();
    for (const s of targetStudents) {
      if (s.major_intake && s.major_intake.trim()) {
        majorSet.add(s.major_intake.trim());
      }
    }
    return Array.from(majorSet).sort();
  }, [targetStudents]);

  const statusOptions = useMemo(() => {
    const statusSet = new Set<string>();
    for (const s of targetStudents) {
      if (s.status && s.status.trim()) {
        statusSet.add(s.status.trim());
      }
    }
    return Array.from(statusSet).sort();
  }, [targetStudents]);

  // 4. Precompute Student Row Calculations
  const allRowDataMap = useMemo(() => {
    const map = new Map<string, StudentRowData>();

    for (const student of targetStudents) {
      const codeKey = student.student_code.toUpperCase();
      const loginKey = (student.student_login || '').toLowerCase();

      const transcripts =
        dataset.transcriptsByStudent.get(codeKey) ||
        (loginKey ? dataset.transcriptsByStudent.get(loginKey) : []) ||
        [];
      const exemptions =
        dataset.exemptionsByStudent.get(codeKey) ||
        (loginKey ? dataset.exemptionsByStudent.get(loginKey) : []) ||
        [];

      const profile = buildStudentTranscriptProfile(
        student,
        transcripts,
        exemptions,
        dataset.courseCatalog
      );

      // CPS done + studying: {cps_completed} + {cps_studying} = {total}
      const doneCPS = profile.totalEarnedCPS;
      const studyingCPS = profile.totalStudyingCPS;
      const cpsDisplay = `${formatCPS(doneCPS)} / 300 chuẩn + ${formatCPS(studyingCPS)} studying`;

      // Resolve sheet mapping & intake sequence block
      const sheetResult = mapMajorToSheet(
        student.course_intake,
        student.major_intake,
        student.curriculum
      );
      const sheetCode = sheetResult.sheetCode;
      const sheetMapping = sheetCode ? dataset.sequenceSheets.get(sheetCode) || null : null;
      const intakeCode = resolveDefaultIntakeCode(student, sheetMapping);

      let block = null;
      if (sheetMapping) {
        if (intakeCode && sheetMapping.intakes[intakeCode]) {
          block = sheetMapping.intakes[intakeCode];
        } else {
          const keys = Object.keys(sheetMapping.intakes);
          if (keys.length > 0) {
            block = sheetMapping.intakes[keys[0]];
          }
        }
      }

      // Extract Core & Major subjects on the roadmap
      const coreAndMajorCodes: string[] = [];
      const seenCoreAndMajor = new Set<string>();
      let electiveSlotsCount = 0;

      if (block) {
        for (const term of block.terms) {
          for (const c of term.courses) {
            const clean = c.trim().toUpperCase();
            if (!clean) continue;
            if (clean === 'ELECTIVE' || clean.includes('ELECTIVE') || clean.includes('SUBJECT')) {
              electiveSlotsCount++;
              continue;
            }
            if (isOjtCourse(clean) || clean === 'ICT20016' || clean === 'MDA20021' || clean === 'BUS20015') {
              continue; // OJT unit
            }
            if (!seenCoreAndMajor.has(clean)) {
              seenCoreAndMajor.add(clean);
              coreAndMajorCodes.push(clean);
            }
          }
        }
      }

      // Studied vs Remaining Core & Major subjects
      const studiedList: string[] = [];
      const remainingList: string[] = [];

      for (const code of coreAndMajorCodes) {
        if (profile.completedUnits.has(code)) {
          studiedList.push(code);
        } else {
          remainingList.push(code);
        }
      }

      // Elective calculations with corrected OJT rule:
      // OJT counts as 1 elective course (1 slot) and replaces 2 elective slots of 12.5.
      // Total non-OJT elective slots: 8 for CS/BUS, 12 for MCMN.
      const isMcmn = sheetCode?.startsWith('MCMN') || false;
      const totalElectivesWithoutOjt = isMcmn ? 12 : 8;

      // Count completed electives:
      // 1. XM exemptions (credit elective)
      const xmUnits = profile.xmExemptions.reduce(
        (sum, xm) => sum + Math.round((xm.number_credit || 12.5) / 12.5),
        0
      );

      // 2. Completed courses not in Core/Major, not OJT, and not GC/VOV
      const electiveCompletedCodes = new Set<string>();
      for (const code of profile.completedUnits) {
        if (
          !seenCoreAndMajor.has(code) &&
          !isOjtCourse(code) &&
          !code.startsWith('GC') &&
          !code.startsWith('VOV')
        ) {
          electiveCompletedCodes.add(code);
        }
      }
      const electivesCompletedCount = electiveCompletedCodes.size + xmUnits;

      // remWithoutOjt = non-OJT remaining slots (e.g. 12 if none taken)
      const remWithoutOjt = Math.max(0, totalElectivesWithoutOjt - electivesCompletedCount);
      // remWithOjt = (số không OJT) - 2 + 1 = remWithoutOjt - 1 (e.g. 12 -> 11, 8 -> 7, 3 -> 2)
      const remWithOjt = remWithoutOjt > 0 ? remWithoutOjt - 1 : 0;
      const electiveLeftStr = `${remWithoutOjt} | (OJT) ${remWithOjt}`;

      map.set(student.student_code, {
        student,
        profile,
        sheetCode,
        sheetMapping,
        intakeCode,
        cpsDisplay,
        studiedList,
        remainingList,
        studiedStr: studiedList.length > 0 ? studiedList.join(', ') : '—',
        remainingStr: remainingList.length > 0 ? remainingList.join(', ') : '—',
        remWithoutOjt,
        remWithOjt,
        electiveLeftStr,
      });
    }

    return map;
  }, [targetStudents, dataset.transcriptsByStudent, dataset.exemptionsByStudent, dataset.courseCatalog, dataset.sequenceSheets]);

  // 5. Apply Active Filters
  const filteredStudents = useMemo(() => {
    return targetStudents.filter((student) => {
      // Intake filter
      if (selectedIntake !== 'ALL') {
        const norm = normalizeTermToIntakeCode(student.intake_course) || normalizeTermToIntakeCode(student.intake);
        const formattedRaw = formatSemester(student.intake_course?.trim() || student.intake?.trim() || '');
        if (norm !== selectedIntake && formattedRaw !== selectedIntake && student.intake_course?.trim() !== selectedIntake) {
          return false;
        }
      }

      // Course filter
      if (selectedCourse !== 'ALL') {
        if (student.course_intake?.trim() !== selectedCourse) {
          return false;
        }
      }

      // Major filter
      if (selectedMajor !== 'ALL') {
        if (student.major_intake?.trim() !== selectedMajor) {
          return false;
        }
      }

      // Status filter
      if (selectedStatus !== 'ALL') {
        const rawStatus = student.status?.trim() || '';
        const labelStatus = getStatusLabel(rawStatus);
        if (rawStatus !== selectedStatus && labelStatus !== selectedStatus) {
          return false;
        }
      }

      // Progress status filter (Hoàn thành, Đúng tiến độ, Có nguy cơ, Trễ hạn)
      if (selectedProgressStatus !== 'ALL') {
        const sumItem = summaryByStudentMap.get(student.student_code.toUpperCase());
        if (!sumItem || sumItem.status !== selectedProgressStatus) {
          return false;
        }
      }

      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const code = (student.student_code || '').toLowerCase();
        const au = (student.student_code_au || '').toLowerCase();
        const name = (student.full_name || '').toLowerCase();
        const login = (student.student_login || '').toLowerCase();
        if (!code.includes(q) && !au.includes(q) && !name.includes(q) && !login.includes(q)) {
          return false;
        }
      }

      return true;
    });
  }, [
    targetStudents,
    selectedIntake,
    selectedCourse,
    selectedMajor,
    selectedStatus,
    selectedProgressStatus,
    summaryByStudentMap,
    searchQuery,
  ]);

  const filteredSummaries = useMemo(() => {
    const codes = new Set(filteredStudents.map((s) => s.student_code.toUpperCase()));
    return pathwayReport.summaries.filter((s) => codes.has(s.stdId.toUpperCase()));
  }, [filteredStudents, pathwayReport.summaries]);

  const filteredGridRows = useMemo(() => {
    const codes = new Set(filteredStudents.map((s) => s.student_code.toUpperCase()));
    return pathwayReport.gridRows.filter((r) => codes.has(r.student.student_code.toUpperCase()));
  }, [filteredStudents, pathwayReport.gridRows]);

  // Selected student row data (if highlighted)
  const selectedStudentRow = useMemo(() => {
    if (!selectedStudentCode) return filteredStudents[0] || null;
    return targetStudents.find((s) => s.student_code === selectedStudentCode) || filteredStudents[0] || null;
  }, [selectedStudentCode, targetStudents, filteredStudents]);

  // 6. Representative Pathway Mapping for (Intake × Major)
  // Determine effective sheet code based on selectedMajor filter or active student
  const effectiveSheetCode = useMemo(() => {
    if (selectedMajor !== 'ALL') {
      const match = mapMajorToSheet('', selectedMajor, '');
      if (match.sheetCode) return match.sheetCode;
    }
    if (selectedStudentRow) {
      const match = mapMajorToSheet(
        selectedStudentRow.course_intake,
        selectedStudentRow.major_intake,
        selectedStudentRow.curriculum
      );
      if (match.sheetCode) return match.sheetCode;
    }
    return 'CS-SD'; // Standard fallback sheet
  }, [selectedMajor, selectedStudentRow]);

  const representativeSheetMapping = useMemo(() => {
    return dataset.sequenceSheets.get(effectiveSheetCode) || null;
  }, [dataset.sequenceSheets, effectiveSheetCode]);

  // Determine effective intake code based on selectedIntake filter or active student or default
  const effectiveIntakeCode = useMemo(() => {
    if (!representativeSheetMapping || !representativeSheetMapping.intakes) return 'Sep-24';
    const availableIntakes = Object.keys(representativeSheetMapping.intakes);
    if (availableIntakes.length === 0) return 'Sep-24';

    if (selectedIntake !== 'ALL' && representativeSheetMapping.intakes[selectedIntake]) {
      return selectedIntake;
    }
    if (selectedStudentRow) {
      const resolved = resolveDefaultIntakeCode(selectedStudentRow, representativeSheetMapping);
      if (resolved && representativeSheetMapping.intakes[resolved]) {
        return resolved;
      }
    }
    // Fallback to earliest available intake in the sheet
    const sorted = [...availableIntakes].sort(
      (a, b) => getIntakeChronologicalOrder(a) - getIntakeChronologicalOrder(b)
    );
    return sorted[0] || availableIntakes[0];
  }, [selectedIntake, selectedStudentRow, representativeSheetMapping]);

  const representativeIntakeBlock = useMemo(() => {
    if (!representativeSheetMapping || !representativeSheetMapping.intakes) return null;
    return representativeSheetMapping.intakes[effectiveIntakeCode] || null;
  }, [representativeSheetMapping, effectiveIntakeCode]);

  // 6b. OJT toggle state for representative pathway
  const [isOjtActive, setIsOjtActive] = useState<boolean>(true);

  const representativeTerms = useMemo(() => {
    if (!representativeIntakeBlock) return [];
    return deriveEffectiveTerms(representativeIntakeBlock, isOjtActive);
  }, [representativeIntakeBlock, isOjtActive]);

  const totalRepresentativeCourses = useMemo(() => {
    return representativeTerms.reduce((sum, t) => sum + t.courses.length, 0);
  }, [representativeTerms]);

  // 7. Export Table to Excel
  const handleExportExcel = () => {
    if (filteredStudents.length === 0) return;

    const exportRows = filteredStudents.map((s, idx) => {
      const row = allRowDataMap.get(s.student_code);
      return {
        'No.': idx + 1,
        'Std. ID': s.student_code,
        'Full name': s.full_name,
        'Status': getStatusLabel(s.status) || '—',
        'Major': s.major_intake || s.course_intake || '—',
        'CPS (done+studying)': row ? row.cpsDisplay : '0 + 0 = 0',
        'Studied': row ? row.studiedStr : '—',
        'Remaining': row ? row.remainingStr : '—',
        'Elective left': row ? row.electiveLeftStr : '—',
      };
    });

    const worksheet = XLSX.utils.json_to_sheet(exportRows);
    worksheet['!cols'] = [
      { wch: 6 },  // No.
      { wch: 14 }, // Std. ID
      { wch: 26 }, // Full name
      { wch: 22 }, // Status
      { wch: 28 }, // Major
      { wch: 24 }, // CPS (done+studying)
      { wch: 45 }, // Studied
      { wch: 45 }, // Remaining
      { wch: 22 }, // Elective left
    ];

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Student List');

    const safeIntake = selectedIntake !== 'ALL' ? (formatSemester(selectedIntake) || selectedIntake) : 'All';
    const fileName = `Student_List_${safeIntake}_${Date.now()}.xlsx`;
    XLSX.writeFile(workbook, fileName);
  };

  const handleRowClick = (student: Student) => {
    setSelectedStudentCode(student.student_code);
    onSelectStudent?.(student);
  };

  return (
    <div className="space-y-6">
      {/* Top Filter Card (No personal profile card above table) */}
      <div className="bg-surface rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card) p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-[var(--radius-md)] bg-brand-red-light text-brand-red flex items-center justify-center border border-brand-red/20 shrink-0">
              <GraduationCap className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base font-bold text-ink-primary tracking-tight">
                Student list (Target group)
              </h1>
              <p className="text-xs text-ink-muted">
                Danh sách sinh viên nhóm target · Bộ lọc Intake, Course, Major và lộ trình khung chuẩn
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Original Excel Export Button */}
            <Button
              variant="outline"
              size="md"
              onClick={handleExportExcel}
              disabled={filteredStudents.length === 0}
              className="text-status-completed bg-status-completed-bg border-status-completed-border hover:bg-emerald-100/70"
              title="Xuất file Excel danh sách sinh viên (dạng bảng cơ bản)"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Xuất Excel ({filteredStudents.length})</span>
            </Button>

            {/* New Pathway & Graduation Report Export Button */}
            <Button
              variant="secondary"
              size="md"
              onClick={() => {
                const filteredReport: PathwayReportResult = {
                  ...pathwayReport,
                  summaries: filteredSummaries,
                  details: pathwayReport.details.filter((d) =>
                    new Set(filteredStudents.map((s) => s.student_code.toUpperCase())).has(d.stdId.toUpperCase())
                  ),
                  gridRows: filteredGridRows,
                };
                exportPathwayReportToExcel(filteredReport);
              }}
              disabled={filteredStudents.length === 0}
              title={`Xuất báo cáo Pathway & Graduation Report đầy đủ 3 sheets (Summary, Detail, Definitions) kỳ ${pathwayReport.currentTerm}`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Pathway &amp; Graduation Report ({pathwayReport.currentTerm})</span>
            </Button>
          </div>
        </div>

        {/* Filters Toolbar */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-3 border-t border-border-hairline">
          {/* Intake Filter */}
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-ink-secondary flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5 text-ink-muted" />
              <span>Intake</span>
            </label>
            <select
              value={selectedIntake}
              onChange={(e) => setSelectedIntake(e.target.value)}
              aria-label="Lọc theo Intake"
              className="w-full text-xs font-medium text-ink-primary bg-surface-subtle border border-border-hairline rounded-[var(--radius-md)] px-2.5 py-2 focus:bg-surface focus:outline-none focus:ring-2 focus:ring-brand-red/25 focus:border-brand-red cursor-pointer"
            >
              <option value="ALL">Tất cả Intakes ({intakeOptions.length})</option>
              {intakeOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

          {/* Course Filter */}
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-ink-secondary flex items-center gap-1">
              <BookOpen className="w-3.5 h-3.5 text-ink-muted" />
              <span>Course</span>
            </label>
            <select
              value={selectedCourse}
              onChange={(e) => setSelectedCourse(e.target.value)}
              aria-label="Lọc theo Course"
              className="w-full text-xs font-medium text-ink-primary bg-surface-subtle border border-border-hairline rounded-[var(--radius-md)] px-2.5 py-2 focus:bg-surface focus:outline-none focus:ring-2 focus:ring-brand-red/25 focus:border-brand-red cursor-pointer"
            >
              <option value="ALL">Tất cả Courses ({courseOptions.length})</option>
              {courseOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

          {/* Major Filter */}
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-ink-secondary flex items-center gap-1">
              <Layers className="w-3.5 h-3.5 text-ink-muted" />
              <span>Major (Ngành)</span>
            </label>
            <select
              value={selectedMajor}
              onChange={(e) => setSelectedMajor(e.target.value)}
              aria-label="Lọc theo Major"
              className="w-full text-xs font-medium text-ink-primary bg-surface-subtle border border-border-hairline rounded-[var(--radius-md)] px-2.5 py-2 focus:bg-surface focus:outline-none focus:ring-2 focus:ring-brand-red/25 focus:border-brand-red cursor-pointer"
            >
              <option value="ALL">Tất cả Majors ({majorOptions.length})</option>
              {majorOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

          {/* Status Filter */}
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-ink-secondary flex items-center gap-1">
              <Filter className="w-3.5 h-3.5 text-ink-muted" />
              <span>Trạng thái (Status)</span>
            </label>
            <select
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              aria-label="Lọc theo trạng thái sinh viên"
              className="w-full text-xs font-medium text-ink-primary bg-surface-subtle border border-border-hairline rounded-[var(--radius-md)] px-2.5 py-2 focus:bg-surface focus:outline-none focus:ring-2 focus:ring-brand-red/25 focus:border-brand-red cursor-pointer"
            >
              <option value="ALL">
                {includeWaitingConditions ? 'Tất cả trạng thái' : 'Tất cả (Đã loại Waiting for cond.)'}
              </option>
              {statusOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {getStatusLabel(opt)}
                </option>
              ))}
            </select>
          </div>

          {/* Search Box */}
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-ink-secondary flex items-center gap-1">
              <Search className="w-3.5 h-3.5 text-ink-muted" />
              <span>Tìm kiếm SV</span>
            </label>
            <div className="relative">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Mã SV, họ tên..."
                aria-label="Tìm kiếm sinh viên theo mã hoặc họ tên"
                className="w-full text-xs text-ink-primary bg-surface-subtle border border-border-hairline rounded-[var(--radius-md)] pl-8 pr-7 py-2 focus:bg-surface focus:outline-none focus:ring-2 focus:ring-brand-red/25 focus:border-brand-red"
              />
              <Search className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-2.5 pointer-events-none" />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Xóa từ khóa tìm kiếm"
                  title="Xóa tìm kiếm"
                  className="absolute right-1.5 top-1.5 p-1 text-ink-muted hover:text-ink-primary rounded-[var(--radius-sm)] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Results Counter & Chips */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 text-xs text-ink-muted">
          <div className="flex flex-wrap items-center gap-2">
            <span>Đang hiển thị:</span>
            <span className="font-semibold text-ink-primary font-mono tabular-nums">
              {filteredStudents.length} / {targetStudents.length} sinh viên target
            </span>
            {!includeWaitingConditions ? (
              <StatusBadge variant="neutral">
                Đã loại trừ: Waiting for conditions{waitingConditionsCount > 0 ? ` (${waitingConditionsCount} SV)` : ''}
              </StatusBadge>
            ) : (
              <StatusBadge variant="elective">
                Bao gồm cả Waiting for conditions
              </StatusBadge>
            )}
            {selectedIntake !== 'ALL' && (
              <span className="px-2 py-0.5 rounded-[var(--radius-sm)] bg-brand-red-light text-brand-red border border-brand-red/25 text-[11px] font-medium">
                Intake: {selectedIntake}
              </span>
            )}
            {selectedCourse !== 'ALL' && (
              <StatusBadge variant="studying">
                Course: {selectedCourse}
              </StatusBadge>
            )}
            {selectedMajor !== 'ALL' && (
              <StatusBadge variant="completed">
                Major: {selectedMajor}
              </StatusBadge>
            )}
            {selectedStatus !== 'ALL' && (
              <StatusBadge variant="neutral">
                Status: {getStatusLabel(selectedStatus)}
              </StatusBadge>
            )}
          </div>

          {/* Toggle for Waiting for conditions */}
          {waitingConditionsCount > 0 && (
            <label className="inline-flex items-center gap-1.5 text-xs text-ink-secondary hover:text-ink-primary cursor-pointer select-none bg-surface-subtle hover:bg-slate-200/70 px-2.5 py-1 rounded-[var(--radius-sm)] border border-border-hairline transition-colors">
              <input
                type="checkbox"
                checked={includeWaitingConditions}
                onChange={(e) => setIncludeWaitingConditions(e.target.checked)}
                className="rounded-[var(--radius-sm)] accent-brand-red w-3.5 h-3.5 cursor-pointer"
              />
              <span>Hiện cả Waiting for conditions ({waitingConditionsCount})</span>
            </label>
          )}

          <div className="text-[11px] text-ink-muted">
            Khung pathway bên dưới đại diện theo Intake × Major đang chọn
          </div>
        </div>
      </div>

      {/* Student List View Mode & Table Container */}
      <div className="bg-surface rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card) overflow-hidden">
        {/* Table View Toolbar */}
        <div className="p-3.5 sm:p-4 bg-surface-subtle/60 border-b border-border-hairline flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* View Switcher Tabs */}
          <div className="inline-flex items-center p-1 bg-surface-subtle border border-border-hairline rounded-[var(--radius-md)] self-start">
            <button
              type="button"
              onClick={() => setViewMode('summary')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-bold transition-colors cursor-pointer ${
                viewMode === 'summary'
                  ? 'bg-surface text-ink-primary shadow-(--shadow-card)'
                  : 'text-ink-secondary hover:text-ink-primary'
              }`}
              title="Bảng tổng quan tiến độ tốt nghiệp và các chỉ số CPS, môn thiếu"
            >
              <Table2 className="w-3.5 h-3.5 text-status-studying" />
              <span>Bảng tổng quan</span>
              <span className="text-[11px] px-1.5 py-0.5 rounded-[var(--radius-sm)] bg-status-studying-bg text-status-studying font-mono tabular-nums">
                {filteredSummaries.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-bold transition-colors cursor-pointer ${
                viewMode === 'grid'
                  ? 'bg-surface text-ink-primary shadow-(--shadow-card)'
                  : 'text-ink-secondary hover:text-ink-primary'
              }`}
              title="Xem ma trận học phần theo các kỳ lịch thực tế"
            >
              <LayoutGrid className="w-3.5 h-3.5 text-status-elective" />
              <span>Pathway grid</span>
              <span className="text-[11px] px-1.5 py-0.5 rounded-[var(--radius-sm)] bg-status-elective-bg text-status-elective font-mono tabular-nums">
                {pathwayReport.gridTerms.length} kỳ
              </span>
            </button>

            <button
              type="button"
              onClick={() => setViewMode('classic')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-bold transition-colors cursor-pointer ${
                viewMode === 'classic'
                  ? 'bg-surface text-ink-primary shadow-(--shadow-card)'
                  : 'text-ink-secondary hover:text-ink-primary'
              }`}
              title="Xem bảng chi tiết học phần đã học và môn còn thiếu dạng text"
            >
              <Layers className="w-3.5 h-3.5 text-ink-secondary" />
              <span>Chi tiết học phần</span>
            </button>
          </div>

          {/* Quick Progress Status Filter Pills */}
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-ink-muted font-medium text-[11px] mr-0.5">Tiến độ:</span>
            <button
              type="button"
              onClick={() => setSelectedProgressStatus('ALL')}
              className={`px-2.5 py-1 rounded-[var(--radius-md)] text-xs font-semibold border transition-colors cursor-pointer ${
                selectedProgressStatus === 'ALL'
                  ? 'bg-ink-primary text-white border-ink-primary shadow-(--shadow-card)'
                  : 'bg-surface text-ink-secondary border-border-hairline hover:bg-surface-subtle'
              }`}
            >
              Tất cả ({progressStats.total})
            </button>

            <button
              type="button"
              onClick={() => setSelectedProgressStatus(selectedProgressStatus === 'Hoàn thành' ? 'ALL' : 'Hoàn thành')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[var(--radius-md)] text-xs font-semibold border transition-colors cursor-pointer ${
                selectedProgressStatus === 'Hoàn thành'
                  ? 'bg-status-completed text-white border-status-completed shadow-(--shadow-card)'
                  : 'bg-status-completed-bg text-status-completed border-status-completed-border hover:bg-emerald-100/70'
              }`}
              title="Đã xong tất cả các môn Core, Major và Elective"
            >
              <span className={`w-1.5 h-1.5 rounded-full ${selectedProgressStatus === 'Hoàn thành' ? 'bg-white' : 'bg-status-completed'}`} />
              <span>Hoàn thành ({progressStats.completed})</span>
            </button>

            <button
              type="button"
              onClick={() => setSelectedProgressStatus(selectedProgressStatus === 'Đúng tiến độ' ? 'ALL' : 'Đúng tiến độ')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[var(--radius-md)] text-xs font-semibold border transition-colors cursor-pointer ${
                selectedProgressStatus === 'Đúng tiến độ'
                  ? 'bg-slate-700 text-white border-slate-700 shadow-(--shadow-card)'
                  : 'bg-surface-subtle text-ink-secondary border-border-hairline hover:bg-slate-200/70'
              }`}
              title="Đang theo sát lộ trình 9 kỳ chuẩn"
            >
              <span className={`w-1.5 h-1.5 rounded-full ${selectedProgressStatus === 'Đúng tiến độ' ? 'bg-white' : 'bg-ink-muted'}`} />
              <span>Đúng tiến độ ({progressStats.onTrack})</span>
            </button>

            <button
              type="button"
              onClick={() => setSelectedProgressStatus(selectedProgressStatus === 'Có nguy cơ' ? 'ALL' : 'Có nguy cơ')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[var(--radius-md)] text-xs font-semibold border transition-colors cursor-pointer ${
                selectedProgressStatus === 'Có nguy cơ'
                  ? 'bg-status-warning text-white border-status-warning shadow-(--shadow-card)'
                  : 'bg-status-warning-bg text-status-warning border-status-warning-border hover:bg-amber-100/70'
              }`}
              title="Ở kỳ 9 còn môn nợ/studying hoặc môn thiếu có lịch sau Plan done"
            >
              <span className={`w-1.5 h-1.5 rounded-full ${selectedProgressStatus === 'Có nguy cơ' ? 'bg-white' : 'bg-status-warning'}`} />
              <span>Có nguy cơ ({progressStats.atRisk})</span>
            </button>

            <button
              type="button"
              onClick={() => setSelectedProgressStatus(selectedProgressStatus === 'Trễ hạn' ? 'ALL' : 'Trễ hạn')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[var(--radius-md)] text-xs font-semibold border transition-colors cursor-pointer ${
                selectedProgressStatus === 'Trễ hạn'
                  ? 'bg-status-failed text-white border-status-failed shadow-(--shadow-card)'
                  : 'bg-status-failed-bg text-status-failed border-status-failed-border hover:bg-rose-100/70'
              }`}
              title="Đã quá 9 kỳ và vẫn còn môn thiếu"
            >
              <span className={`w-1.5 h-1.5 rounded-full ${selectedProgressStatus === 'Trễ hạn' ? 'bg-white' : 'bg-status-failed'}`} />
              <span>Trễ hạn ({progressStats.delayed})</span>
            </button>
          </div>
        </div>

        {/* VIEW 1: Bảng tổng quan (Default) */}
        {viewMode === 'summary' && (
          <div className="overflow-x-auto max-h-[520px]">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-surface-subtle sticky top-0 z-20 border-b border-border-hairline text-ink-secondary font-semibold uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="py-3 px-3 w-12 text-center whitespace-nowrap">No.</th>
                  <th className="py-3 px-3 w-28 whitespace-nowrap">Std. ID</th>
                  <th className="py-3 px-3 min-w-[170px] whitespace-nowrap sticky left-0 z-30 bg-surface-subtle border-r border-border-hairline">
                    Full name
                  </th>
                  <th className="py-3 px-3 min-w-[140px] whitespace-nowrap">Major</th>
                  <th className="py-3 px-3 min-w-[90px] whitespace-nowrap">Intake course</th>
                  <th className="py-3 px-3 min-w-[100px] whitespace-nowrap text-center">Kỳ hiện tại</th>
                  <th
                    className="py-3 px-3 w-20 whitespace-nowrap text-center cursor-help"
                    title="Số kỳ từ kỳ Intake course đến Kỳ hiện tại. Đỏ: > 9 kỳ; Vàng: kỳ 9 còn môn ở kỳ sau; Xanh: kỳ 9 hoàn thành trong kỳ"
                  >
                    Kỳ thứ
                  </th>
                  <th className="py-3 px-3 min-w-[100px] whitespace-nowrap text-center">Plan done</th>
                  <th className="py-3 px-3 min-w-[100px] whitespace-nowrap text-right">Cumm CPS</th>
                  <th className="py-3 px-3 min-w-[90px] whitespace-nowrap text-right">Core CPS</th>
                  <th className="py-3 px-3 min-w-[90px] whitespace-nowrap text-right">Major CPS</th>
                  <th className="py-3 px-3 min-w-[100px] whitespace-nowrap text-right">Elective CPS</th>
                  <th className="py-3 px-3 min-w-[160px] whitespace-nowrap">Core còn thiếu</th>
                  <th className="py-3 px-3 min-w-[160px] whitespace-nowrap">Major còn thiếu</th>
                  <th className="py-3 px-3 min-w-[140px] whitespace-nowrap text-center">ELECTIVE còn thiếu</th>
                  <th className="py-3 px-3 min-w-[110px] whitespace-nowrap text-center">Dự kiến TN</th>
                  <th className="py-3 px-3 w-24 whitespace-nowrap text-center">Trễ (kỳ)</th>
                  <th className="py-3 px-3 min-w-[130px] whitespace-nowrap text-center">Trạng thái</th>
                  <th className="py-3 px-4 min-w-[220px]">Ghi chú</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-hairline/70">
                {filteredSummaries.length === 0 ? (
                  <tr>
                    <td colSpan={19} className="py-12 text-center text-ink-muted">
                      <GraduationCap className="w-10 h-10 mx-auto text-slate-300 mb-2" />
                      <p className="font-medium text-ink-secondary text-sm">Không tìm thấy sinh viên phù hợp</p>
                      <p className="text-xs text-ink-muted mt-0.5">Vui lòng điều chỉnh lại bộ lọc hoặc từ khóa tìm kiếm.</p>
                    </td>
                  </tr>
                ) : (
                  filteredSummaries.map((sumItem, index) => {
                    const student = sumItem.student;
                    const isSelected = student.student_code === selectedStudentCode;
                    const badgeStyle = getProgressBadgeStyle(sumItem.status);

                    return (
                      <tr
                        key={student.student_code}
                        onClick={() => handleRowClick(student)}
                        className={`transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-brand-red-light/70 hover:bg-brand-red-light font-medium ring-1 ring-inset ring-brand-red/30'
                            : index % 2 === 0
                            ? 'bg-surface hover:bg-surface-subtle/60'
                            : 'bg-surface-subtle/35 hover:bg-surface-subtle/70'
                        }`}
                      >
                        {/* 1. No. */}
                        <td className="py-2.5 px-3 text-center text-ink-muted font-mono tabular-nums text-[11px]">
                          {index + 1}
                        </td>

                        {/* 2. Std. ID */}
                        <td className="py-2.5 px-3 font-mono font-bold text-ink-primary whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            {isSelected && (
                              <span className="w-1.5 h-1.5 rounded-full bg-brand-red shrink-0" />
                            )}
                            <span>{sumItem.stdId}</span>
                          </div>
                        </td>

                        {/* 3. Full name (Sticky Left) */}
                        <td
                          className={`py-2.5 px-3 font-semibold whitespace-nowrap sticky left-0 z-10 border-r ${
                            isSelected
                              ? 'bg-brand-red-light text-ink-primary border-brand-red/25'
                              : index % 2 === 0
                              ? 'bg-surface text-ink-primary border-border-hairline'
                              : 'bg-surface-subtle text-ink-primary border-border-hairline'
                          }`}
                        >
                          {sumItem.fullName}
                        </td>

                        {/* 4. Major */}
                        <td className="py-2.5 px-3 text-ink-secondary whitespace-nowrap">
                          <span className="truncate block max-w-[200px]" title={sumItem.major}>
                            {sumItem.major}
                          </span>
                        </td>

                        {/* 5. Intake course */}
                        <td className="py-2.5 px-3 font-mono text-ink-primary whitespace-nowrap">
                          {normalizeTermToIntakeCode(student.intake_course) || formatSemester(student.intake_course || student.intake)}
                        </td>

                        {/* 6. Current Term */}
                        <td className="py-2.5 px-3 font-mono text-center text-ink-secondary whitespace-nowrap">
                          {sumItem.currentTerm}
                        </td>

                        {/* 7. Current Slot */}
                        <td className="py-2.5 px-3 font-mono tabular-nums text-center whitespace-nowrap">
                          {(() => {
                            if (sumItem.currentSlot <= 0) {
                              return <span className="text-ink-muted font-normal">—</span>;
                            }
                            if (sumItem.currentSlot > 9) {
                              return (
                                <span
                                  className="text-status-failed font-bold"
                                  title={`Kỳ thứ ${sumItem.currentSlot} (Đã vượt quá hạn 9 kỳ chuẩn)`}
                                >
                                  {sumItem.currentSlot}
                                </span>
                              );
                            }
                            if (sumItem.currentSlot === 9) {
                              if (sumItem.hasCoursesAfterCurrentTerm) {
                                return (
                                  <span
                                    className="text-status-warning font-bold"
                                    title="Kỳ thứ 9 (Kỳ sau vẫn còn môn chưa học xong)"
                                  >
                                    {sumItem.currentSlot}
                                  </span>
                                );
                              }
                              return (
                                <span
                                  className="text-status-completed font-bold"
                                  title="Kỳ thứ 9 (Hoàn thành toàn bộ môn ngay trong kỳ hiện tại)"
                                >
                                  {sumItem.currentSlot}
                                </span>
                              );
                            }
                            return (
                              <span
                                className="text-ink-primary font-bold"
                                title={`Kỳ thứ ${sumItem.currentSlot}`}
                              >
                                {sumItem.currentSlot}
                              </span>
                            );
                          })()}
                        </td>

                        {/* 8. Plan Done */}
                        <td className="py-2.5 px-3 font-mono text-center text-ink-secondary whitespace-nowrap">
                          {sumItem.planDone}
                        </td>

                        {/* 9. Cumm CPS */}
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-ink-primary whitespace-nowrap">
                          {formatCPS(sumItem.cummCPS)}
                        </td>

                        {/* 10. Core CPS */}
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-ink-secondary whitespace-nowrap">
                          {formatCPS(sumItem.coreCPS)}
                        </td>

                        {/* 11. Major CPS */}
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-ink-secondary whitespace-nowrap">
                          {formatCPS(sumItem.majorCPS)}
                        </td>

                        {/* 12. Elective CPS */}
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-ink-secondary whitespace-nowrap">
                          {formatCPS(sumItem.electiveCPS)}
                        </td>

                        {/* 13. Missing Core */}
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {sumItem.missingCore.length > 0 ? (
                            <span className="font-mono text-ink-primary text-[11px]" title={sumItem.missingCoreStr}>
                              {sumItem.missingCoreStr}
                            </span>
                          ) : (
                            <span className="text-status-completed font-medium text-[11px]">Đủ Core ✓</span>
                          )}
                        </td>

                        {/* 14. Missing Major */}
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {sumItem.missingMajor.length > 0 ? (
                            <span className="font-mono text-ink-primary text-[11px]" title={sumItem.missingMajorStr}>
                              {sumItem.missingMajorStr}
                            </span>
                          ) : (
                            <span className="text-status-completed font-medium text-[11px]">Đủ Major ✓</span>
                          )}
                        </td>

                        {/* 15. Missing Elective (Highlight RED if > 0) */}
                        <td className="py-2.5 px-3 text-center whitespace-nowrap font-mono">
                          {sumItem.missingElectiveCount > 0 ? (
                            <span className="inline-block px-2 py-0.5 rounded-[var(--radius-sm)] font-bold text-status-failed bg-status-failed-bg border border-status-failed-border text-xs tabular-nums">
                              {sumItem.missingElectiveStr}
                            </span>
                          ) : (
                            <span className="text-status-completed font-sans font-medium text-[11px]">Đủ Elective ✓</span>
                          )}
                        </td>

                        {/* 16. Projected Graduation */}
                        <td className="py-2.5 px-3 text-center font-mono font-bold whitespace-nowrap">
                          <span className={sumItem.projectedGrad === 'Không có lịch' ? 'text-status-failed text-[11px]' : 'text-ink-primary'}>
                            {sumItem.projectedGrad}
                          </span>
                        </td>

                        {/* 17. Delay Terms (Highlight RED if > 0) */}
                        <td className="py-2.5 px-3 text-center whitespace-nowrap font-mono tabular-nums">
                          {sumItem.delayTerms > 0 ? (
                            <span className="inline-block px-2.5 py-0.5 rounded-full font-bold text-status-failed bg-status-failed-bg border border-status-failed-border text-xs">
                              +{sumItem.delayTerms} kỳ
                            </span>
                          ) : (
                            <span className="text-ink-muted text-xs">0</span>
                          )}
                        </td>

                        {/* 18. Status Badge */}
                        <td className="py-2.5 px-3 text-center whitespace-nowrap">
                          <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-[var(--radius-sm)] text-[11px] font-semibold border ${badgeStyle.badge}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${badgeStyle.dot}`} />
                            <span>{sumItem.status}</span>
                          </span>
                        </td>

                        {/* 19. Notes */}
                        <td className="py-2.5 px-4 text-ink-secondary text-[11px]">
                          <span className="line-clamp-2" title={sumItem.notes}>
                            {sumItem.notes}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* VIEW 2: Pathway Grid */}
        {viewMode === 'grid' && (
          <div>
            {/* Visual Legend Bar */}
            <div className="bg-surface-subtle/60 border-b border-border-hairline px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-ink-primary mr-1">Nhóm môn:</span>
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[var(--radius-sm)] text-[11px] font-bold bg-status-elective-bg text-status-elective border border-status-elective-border">
                  <span>C</span>
                  <span className="font-medium text-ink-secondary">Core (Bắt buộc)</span>
                </span>
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[var(--radius-sm)] text-[11px] font-bold bg-status-ne-bg text-status-ne border border-status-ne-border">
                  <span>M</span>
                  <span className="font-medium text-ink-secondary">Major (Chuyên ngành)</span>
                </span>
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[var(--radius-sm)] text-[11px] font-bold bg-status-warning-bg text-status-warning border border-status-warning-border">
                  <span>E</span>
                  <span className="font-medium text-ink-secondary">Elective (Tự chọn)</span>
                </span>
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[var(--radius-sm)] text-[11px] font-bold bg-status-exempt-bg text-status-exempt border border-status-exempt-border">
                  <span>OJT</span>
                  <span className="font-medium text-ink-secondary">Thực tập</span>
                </span>
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[var(--radius-sm)] text-[11px] font-bold bg-surface-subtle text-ink-primary border border-slate-300">
                  <span>VOV</span>
                  <span className="font-medium text-ink-secondary">Vovinam (0 CPS)</span>
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-ink-primary mr-1">Trạng thái:</span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[var(--radius-sm)] text-[11px] font-medium bg-status-completed-bg text-status-completed border border-status-completed-border">
                  <span className="w-1.5 h-1.5 rounded-full bg-status-completed" />
                  <span>Pass</span>
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[var(--radius-sm)] text-[11px] font-bold bg-status-exempt-bg text-status-exempt border border-status-exempt-border">
                  <span className="w-1.5 h-1.5 rounded-full bg-status-exempt" />
                  <span>Pass lại (Học lại đạt)</span>
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[var(--radius-sm)] text-[11px] font-bold bg-status-failed-bg text-status-failed border border-status-failed-border">
                  <span className="w-1.5 h-1.5 rounded-full bg-status-failed" />
                  <span>Fail (Rớt môn)</span>
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[var(--radius-sm)] text-[11px] font-medium bg-status-studying-bg text-status-studying border border-status-studying-border">
                  <span className="w-1.5 h-1.5 rounded-full bg-status-studying" />
                  <span>Đang học</span>
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[var(--radius-sm)] text-[11px] font-medium bg-surface-subtle text-ink-secondary border border-border-hairline border-dashed">
                  <span>Chưa học / Chưa ĐK</span>
                </span>
              </div>
            </div>

            <div className="overflow-x-auto max-h-[520px]">
              <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-surface-subtle sticky top-0 z-20 border-b border-border-hairline text-ink-secondary font-semibold uppercase tracking-wider text-[11px]">
                <tr>
                  {/* 1. No. (Frozen 1/7) */}
                  <th className="py-3 px-2 w-[48px] min-w-[48px] max-w-[48px] text-center whitespace-nowrap sticky left-0 top-0 z-30 bg-surface-subtle">
                    No.
                  </th>
                  {/* 2. Std. ID (Frozen 2/7) */}
                  <th className="py-3 px-3 w-[110px] min-w-[110px] max-w-[110px] whitespace-nowrap sticky left-[48px] top-0 z-30 bg-surface-subtle">
                    Std. ID
                  </th>
                  {/* 3. OJT (Frozen 3/7) */}
                  <th className="py-3 px-2 w-[56px] min-w-[56px] max-w-[56px] text-center whitespace-nowrap sticky left-[158px] top-0 z-30 bg-surface-subtle">
                    OJT
                  </th>
                  {/* 4. Full name (Frozen 4/7) */}
                  <th className="py-3 px-3 w-[180px] min-w-[180px] max-w-[180px] whitespace-nowrap sticky left-[214px] top-0 z-30 bg-surface-subtle">
                    Full name
                  </th>
                  {/* 5. Major (Frozen 5/7) */}
                  <th className="py-3 px-3 w-[170px] min-w-[170px] max-w-[170px] whitespace-nowrap sticky left-[394px] top-0 z-30 bg-surface-subtle">
                    Major
                  </th>
                  {/* 6. Intake course (Frozen 6/7) */}
                  <th className="py-3 px-3 w-[100px] min-w-[100px] max-w-[100px] whitespace-nowrap sticky left-[564px] top-0 z-30 bg-surface-subtle">
                    Intake course
                  </th>
                  {/* 7. Trạng thái (Frozen 7/7 - Border Divider) */}
                  <th className="py-3 px-3 w-[120px] min-w-[120px] max-w-[120px] whitespace-nowrap text-center sticky left-[664px] top-0 z-30 bg-surface-subtle border-r border-border-hairline">
                    Trạng thái
                  </th>
                  {pathwayReport.gridTerms.map((term) => (
                    <th
                      key={term}
                      className={`py-3 px-3 min-w-[140px] whitespace-nowrap text-center font-mono sticky top-0 z-20 ${
                        term === pathwayReport.currentTerm
                          ? 'bg-status-studying-bg text-status-studying border-x border-status-studying-border'
                          : 'bg-surface-subtle'
                      }`}
                    >
                      <div className="flex flex-col items-center">
                        <span>{term}</span>
                        {term === pathwayReport.currentTerm && (
                          <span className="text-[11px] font-sans font-semibold text-status-studying lowercase tracking-normal">
                            (hiện tại)
                          </span>
                        )}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border-hairline/70">
                {filteredGridRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7 + pathwayReport.gridTerms.length}
                      className="py-12 text-center text-ink-muted"
                    >
                      <GraduationCap className="w-10 h-10 mx-auto text-slate-300 mb-2" />
                      <p className="font-medium text-ink-secondary text-sm">Không tìm thấy sinh viên phù hợp</p>
                    </td>
                  </tr>
                ) : (
                  filteredGridRows.map((gridRow, index) => {
                    const student = gridRow.student;
                    const isSelected = student.student_code === selectedStudentCode;
                    const badgeStyle = getProgressBadgeStyle(gridRow.summary.status);
                    const stickyBg = isSelected
                      ? 'bg-brand-red-light text-ink-primary'
                      : index % 2 === 0
                      ? 'bg-surface group-hover:bg-surface-subtle'
                      : 'bg-surface-subtle group-hover:bg-slate-100';

                    return (
                      <tr
                        key={student.student_code}
                        onClick={() => handleRowClick(student)}
                        className={`group transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-brand-red-light/70 hover:bg-brand-red-light font-medium ring-1 ring-inset ring-brand-red/30'
                            : index % 2 === 0
                            ? 'bg-surface hover:bg-surface-subtle/60'
                            : 'bg-surface-subtle/35 hover:bg-surface-subtle/70'
                        }`}
                      >
                        {/* 1. No. (Frozen 1/7) */}
                        <td className={`py-2.5 px-2 text-center text-ink-muted font-mono tabular-nums text-[11px] whitespace-nowrap sticky left-0 z-10 w-[48px] min-w-[48px] max-w-[48px] ${stickyBg}`}>
                          {index + 1}
                        </td>

                        {/* 2. Std. ID (Frozen 2/7) */}
                        <td className={`py-2.5 px-3 font-mono font-bold text-ink-primary whitespace-nowrap sticky left-[48px] z-10 w-[110px] min-w-[110px] max-w-[110px] ${stickyBg}`}>
                          <div className="flex items-center gap-1.5">
                            {isSelected && (
                              <span className="w-1.5 h-1.5 rounded-full bg-brand-red shrink-0" />
                            )}
                            <span>{gridRow.summary.stdId}</span>
                          </div>
                        </td>

                        {/* 3. OJT Toggle (Frozen 3/7) */}
                        <td className={`py-2.5 px-2 text-center whitespace-nowrap sticky left-[158px] z-10 w-[56px] min-w-[56px] max-w-[56px] ${stickyBg}`}>
                          {(() => {
                            const stdKey = (student.student_code || '').trim().toUpperCase();
                            const isOjtEnabled = ojtOverrides[stdKey] ?? (gridRow.summary.ojtCategory !== 'B');
                            if (!gridRow.summary.ojtCategory || gridRow.summary.ojtCategory === 'A') {
                              return (
                                <div className="w-6 h-6 mx-auto flex items-center justify-center text-ink-muted">
                                  <span title="OJT đã hoàn thành hoặc đang học - Không thể thay đổi">
                                    <Eye className="w-4 h-4 opacity-50" />
                                  </span>
                                </div>
                              );
                            }
                            return (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setOjtOverrides((prev) => ({
                                    ...prev,
                                    [stdKey]: !isOjtEnabled,
                                  }));
                                }}
                                aria-label={isOjtEnabled ? 'Tắt OJT' : 'Bật OJT'}
                                className={`w-6 h-6 mx-auto rounded-[var(--radius-sm)] flex items-center justify-center transition-colors ${
                                  isOjtEnabled
                                    ? 'bg-status-warning-bg text-status-warning hover:bg-amber-100'
                                    : 'bg-status-elective-bg text-status-elective hover:bg-purple-100'
                                }`}
                                title={
                                  isOjtEnabled
                                    ? 'Đang bật OJT (23 môn). Bấm để tắt và chuyển sang 2 Elective (24 môn)'
                                    : 'Đang tắt OJT (24 môn). Bấm để bật OJT (23 môn)'
                                }
                              >
                                <Eye className="w-4 h-4" />
                              </button>
                            );
                          })()}
                        </td>

                        {/* 4. Full name (Frozen 4/7) */}
                        <td
                          className={`py-2.5 px-3 font-semibold whitespace-nowrap sticky left-[214px] z-10 w-[180px] min-w-[180px] max-w-[180px] ${stickyBg}`}
                        >
                          <span className="truncate block max-w-[160px]" title={gridRow.summary.fullName}>
                            {gridRow.summary.fullName}
                          </span>
                        </td>

                        {/* 5. Major (Frozen 5/7) */}
                        <td className={`py-2.5 px-3 text-ink-secondary whitespace-nowrap sticky left-[394px] z-10 w-[170px] min-w-[170px] max-w-[170px] ${stickyBg}`}>
                          <span className="truncate block max-w-[150px]" title={gridRow.summary.major}>
                            {gridRow.summary.major}
                          </span>
                        </td>

                        {/* 6. Intake course (Frozen 6/7) */}
                        <td className={`py-2.5 px-3 font-mono text-ink-primary whitespace-nowrap sticky left-[564px] z-10 w-[100px] min-w-[100px] max-w-[100px] ${stickyBg}`}>
                          {normalizeTermToIntakeCode(student.intake_course) || formatSemester(student.intake_course || student.intake)}
                        </td>

                        {/* 7. Status Badge (Frozen 7/7 - Border Divider) */}
                        <td className={`py-2.5 px-3 text-center whitespace-nowrap sticky left-[664px] z-10 w-[120px] min-w-[120px] max-w-[120px] border-r border-border-hairline ${stickyBg}`}>
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-[var(--radius-sm)] text-[11px] font-semibold border ${badgeStyle.badge}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${badgeStyle.dot}`} />
                            <span>{gridRow.summary.status}</span>
                          </span>
                        </td>

                        {/* Calendar Term Columns */}
                        {pathwayReport.gridTerms.map((term) => {
                          const cells = gridRow.termsMap.get(term) || [];
                          const isCurrent = term === pathwayReport.currentTerm;

                          return (
                            <td
                              key={term}
                              className={`py-2 px-2.5 align-top ${
                                isCurrent ? 'bg-status-studying-bg/35 border-x border-status-studying-border/50' : ''
                              }`}
                            >
                              {cells.length === 0 ? (
                                <span className="text-ink-muted font-mono text-[11px] block text-center">—</span>
                              ) : (
                                <div className="flex flex-col gap-1.5 min-w-[140px]">
                                  {cells.map((cell, cIdx) => {
                                    // 1. Group Badge (Core, Major, Elective, OJT)
                                    let groupBadge = '';
                                    let groupBadgeStyle = '';
                                    if (cell.group === 'Core') {
                                      groupBadge = 'C';
                                      groupBadgeStyle = 'bg-status-elective-bg text-status-elective border-status-elective-border';
                                    } else if (cell.group === 'Major') {
                                      groupBadge = 'M';
                                      groupBadgeStyle = 'bg-status-ne-bg text-status-ne border-status-ne-border';
                                    } else if (cell.group === 'Elective') {
                                      groupBadge = 'E';
                                      groupBadgeStyle = 'bg-status-warning-bg text-status-warning border-status-warning-border';
                                    } else if (cell.group === 'OJT') {
                                      groupBadge = 'OJT';
                                      groupBadgeStyle = 'bg-status-exempt-bg text-status-exempt border-status-exempt-border';
                                    } else if (cell.group === 'VOV') {
                                      groupBadge = 'VOV';
                                      groupBadgeStyle = 'bg-surface-subtle text-ink-primary border-slate-300';
                                    }

                                    // 2. Academic Status styling & Tag
                                    let chipStyle = '';
                                    let statusTag: React.ReactNode = null;
                                    let label = cell.courseCode;

                                    const isFuture = termToOrder(term) > termToOrder(pathwayReport.currentTerm);
                                    const showMark = !isFuture && !!cell.mark && cell.mark !== '—' && cell.status !== 'Chưa học' && cell.status !== 'Chưa ĐK' && cell.status !== 'Không có lịch';

                                    if (cell.status === 'Fail') {
                                      chipStyle = 'bg-status-failed-bg text-status-failed border-status-failed-border font-bold';
                                      statusTag = <span className="text-[11px] font-sans bg-rose-200/80 text-status-failed px-1 rounded-[var(--radius-sm)] font-bold uppercase">Fail</span>;
                                    } else if (cell.status === 'Pass lại') {
                                      chipStyle = 'bg-status-exempt-bg text-status-exempt border-status-exempt-border font-semibold';
                                      statusTag = <span className="text-[11px] font-sans bg-teal-200/70 text-status-exempt px-1 rounded-[var(--radius-sm)] font-semibold">Pass lại</span>;
                                    } else if (cell.status === 'Pass') {
                                      chipStyle = 'bg-status-completed-bg text-status-completed border-status-completed-border font-medium';
                                    } else if (cell.status === 'Studying') {
                                      chipStyle = 'bg-status-studying-bg text-status-studying border-status-studying-border font-medium';
                                      statusTag = <span className="text-[11px] font-sans bg-sky-100 text-status-studying px-1 rounded-[var(--radius-sm)] font-semibold">Đang học</span>;
                                    } else if (cell.status === 'Không có lịch') {
                                      chipStyle = 'bg-status-failed-bg text-status-failed border-status-failed-border border-dashed font-semibold';
                                      statusTag = <span className="text-[11px] font-sans bg-rose-100 text-status-failed px-1 rounded-[var(--radius-sm)]">Không có lịch</span>;
                                    } else if (cell.courseCode === 'ELECTIVE' || cell.group === 'Elective') {
                                      chipStyle = 'bg-status-warning-bg/50 text-status-warning border-status-warning-border border-dashed font-medium';
                                      label = 'ELECTIVE';
                                      statusTag = <span className="text-[11px] font-sans text-status-warning italic">Chưa học</span>;
                                    } else if (cell.isRetake) {
                                      // Future scheduled retake (e.g. failed VOV scheduled at currentTerm + 1)
                                      chipStyle = 'border-dashed border-status-failed-border bg-status-failed-bg/40 text-status-failed font-medium';
                                      statusTag = <span className="text-[11px] font-sans text-status-failed font-semibold">Học lại</span>;
                                    } else {
                                      // Chưa học / Chưa ĐK
                                      chipStyle = 'border-dashed border-border-hairline bg-surface-subtle text-ink-secondary font-medium';
                                      statusTag = <span className="text-[11px] font-sans text-ink-muted italic">Chưa học</span>;
                                    }

                                    const tooltip = `${cell.courseCode} - ${cell.courseName}\nNhóm môn: ${cell.group}\nTrạng thái: ${cell.status}${cell.customTag ? `\nLưu ý: ${cell.customTag}` : ''}${showMark ? `\nĐiểm: ${cell.mark}` : ''}\nKỳ thực tế: ${cell.actualTerm || (cell.status.includes('Chưa') ? 'Chưa đăng ký' : '—')}\nKỳ mapping: ${cell.mappingTerm || '—'}${cell.isOutOfSequence ? '\n(Học lệch kỳ so với mapping)' : ''}`;

                                    return (
                                      <div
                                        key={cIdx}
                                        title={tooltip}
                                        className={`px-2 py-1 rounded-[var(--radius-sm)] text-[11px] font-mono border flex items-center justify-between gap-1.5 shadow-(--shadow-card) ${chipStyle}`}
                                      >
                                        <div className="flex items-center gap-1 min-w-0 truncate">
                                          {groupBadge && (
                                            <span
                                              className={`shrink-0 text-[11px] font-sans font-bold px-1 rounded-[var(--radius-sm)] border uppercase tracking-wider ${groupBadgeStyle}`}
                                              title={`Nhóm môn: ${cell.group}`}
                                            >
                                              {groupBadge}
                                            </span>
                                          )}
                                          <span className="truncate">{label}</span>
                                          {cell.isOutOfSequence && (
                                            <span className="text-[11px] text-status-warning font-bold shrink-0" title="Học lệch kỳ so với mapping">*</span>
                                          )}
                                        </div>
                                        <div className="flex items-center gap-1 shrink-0">
                                          {statusTag}
                                          {showMark && (
                                            <span className={`text-[11px] shrink-0 font-bold tabular-nums ${cell.status === 'Fail' ? 'text-status-failed' : 'text-ink-primary'}`}>
                                              {cell.mark}
                                            </span>
                                          )}
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

        {/* VIEW 3: Classic Chi tiết học phần View */}
        {viewMode === 'classic' && (
          <div className="overflow-x-auto max-h-[520px]">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-surface-subtle sticky top-0 z-20 border-b border-border-hairline text-ink-secondary font-semibold uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="py-3 px-3 w-12 text-center whitespace-nowrap">No.</th>
                  <th className="py-3 px-3 w-28 whitespace-nowrap">Std. ID</th>
                  <th className="py-3 px-3 min-w-[170px] whitespace-nowrap sticky left-0 z-30 bg-surface-subtle border-r border-border-hairline">
                    Full name
                  </th>
                  <th className="py-3 px-3 min-w-[130px] whitespace-nowrap">Status</th>
                  <th className="py-3 px-3 min-w-[140px] whitespace-nowrap">Major</th>
                  <th className="py-3 px-3 min-w-[200px] whitespace-nowrap text-right">
                    CPS (Đã đạt / 300 + Đang học)
                  </th>
                  <th className="py-3 px-4 min-w-[200px]">Studied+Studying (Core &amp; Major)</th>
                  <th className="py-3 px-4 min-w-[200px]">Remaining (core &amp; Major)</th>
                  <th className="py-3 px-3 min-w-[160px] whitespace-nowrap text-center">
                    Elective left
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-hairline/70">
                {filteredStudents.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-12 text-center text-ink-muted">
                      <GraduationCap className="w-10 h-10 mx-auto text-slate-300 mb-2" />
                      <p className="font-medium text-ink-secondary text-sm">Không tìm thấy sinh viên phù hợp</p>
                      <p className="text-xs text-ink-muted mt-0.5">Vui lòng điều chỉnh lại bộ lọc hoặc từ khóa tìm kiếm.</p>
                    </td>
                  </tr>
                ) : (
                  filteredStudents.map((student, index) => {
                    const isSelected = student.student_code === selectedStudentCode;
                    const row = allRowDataMap.get(student.student_code);

                    return (
                      <tr
                        key={student.student_code}
                        onClick={() => handleRowClick(student)}
                        className={`transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-brand-red-light/70 hover:bg-brand-red-light ring-1 ring-inset ring-brand-red/30 font-medium'
                            : index % 2 === 0
                            ? 'bg-surface hover:bg-surface-subtle/60'
                            : 'bg-surface-subtle/35 hover:bg-surface-subtle/70'
                        }`}
                      >
                        {/* 1. No. */}
                        <td className="py-2.5 px-3 text-center text-ink-muted font-mono tabular-nums text-[11px]">
                          {index + 1}
                        </td>

                        {/* 2. Std. ID */}
                        <td className="py-2.5 px-3 font-mono font-bold text-ink-primary whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            {isSelected && (
                              <span className="w-1.5 h-1.5 rounded-full bg-brand-red shrink-0" />
                            )}
                            <span>{student.student_code}</span>
                          </div>
                        </td>

                        {/* 3. Full name (Sticky Left) */}
                        <td
                          className={`py-2.5 px-3 font-semibold whitespace-nowrap sticky left-0 z-10 border-r ${
                            isSelected
                              ? 'bg-brand-red-light text-ink-primary border-brand-red/25'
                              : index % 2 === 0
                              ? 'bg-surface text-ink-primary border-border-hairline'
                              : 'bg-surface-subtle text-ink-primary border-border-hairline'
                          }`}
                        >
                          {student.full_name}
                        </td>

                        {/* 4. Status */}
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <StatusBadge variant="neutral">
                            {getStatusLabel(student.status)}
                          </StatusBadge>
                        </td>

                        {/* 5. Major */}
                        <td className="py-2.5 px-3 text-ink-secondary whitespace-nowrap">
                          <span className="truncate block max-w-[200px]" title={student.major_intake || student.course_intake}>
                            {student.major_intake || student.course_intake}
                          </span>
                        </td>

                        {/* 6. CPS (done+studying): {cps_completed} + {cps_studying} = {total} */}
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold whitespace-nowrap">
                          <span className="inline-block px-2 py-0.5 rounded-[var(--radius-sm)] bg-surface-subtle text-ink-primary border border-border-hairline text-[11px]">
                            {row ? row.cpsDisplay : '0 + 0 = 0'}
                          </span>
                        </td>

                        {/* 7. Studied */}
                        <td className="py-2.5 px-4 text-ink-secondary">
                          {row && row.studiedList.length > 0 ? (
                            <div className="text-[11px] font-mono text-status-completed leading-relaxed max-w-[280px]">
                              {row.studiedStr}
                            </div>
                          ) : (
                            <span className="text-ink-muted italic">—</span>
                          )}
                        </td>

                        {/* 8. Remaining */}
                        <td className="py-2.5 px-4 text-ink-secondary">
                          {row && row.remainingList.length > 0 ? (
                            <div className="text-[11px] font-mono text-ink-primary leading-relaxed max-w-[280px]">
                              {row.remainingStr}
                            </div>
                          ) : (
                            <span className="text-status-completed font-semibold">Đã xong Core &amp; Major ✓</span>
                          )}
                        </td>

                        {/* 9. Elective left: N | (OJT) N-1 */}
                        <td className="py-2.5 px-3 text-center whitespace-nowrap font-mono tabular-nums font-bold">
                          <StatusBadge variant="elective" mono>
                            {row ? row.electiveLeftStr : '—'}
                          </StatusBadge>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Representative 9-Semester Pathway Matrix (Khung chung Intake × Major) */}
      <div className="bg-surface rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card) overflow-hidden">
        {/* Pathway Header Bar: Khung chung Intake x Major with OJT toggle button */}
        <div className="p-4 sm:p-5 border-b border-border-hairline bg-surface-subtle/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm sm:text-base font-bold text-ink-primary tracking-tight">
                9 semesters pathway matrix
              </h2>
              <span className="font-mono text-xs font-semibold px-2 py-0.5 bg-brand-red-light text-brand-red rounded-[var(--radius-sm)] border border-brand-red/25">
                {effectiveSheetCode}
              </span>
              <span className="font-mono text-xs font-semibold px-2 py-0.5 bg-surface-subtle text-ink-primary rounded-[var(--radius-sm)] border border-border-hairline">
                Intake {effectiveIntakeCode}
              </span>
            </div>
            <p className="text-xs text-ink-muted mt-0.5">
              Khung lộ trình chuẩn: <strong className="text-ink-primary">{getMajorDisplayName(effectiveSheetCode)}</strong> · Khung Intake: <strong className="font-mono text-ink-primary">{effectiveIntakeCode}</strong>
              {representativeTerms.length > 0 ? ` (${totalRepresentativeCourses} môn)` : ''}
            </p>
          </div>

          {/* OJT Toggle Button */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsOjtActive(!isOjtActive)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-md)] text-xs font-semibold transition-colors border cursor-pointer shadow-(--shadow-card) ${
                isOjtActive
                  ? 'bg-status-warning-bg text-status-warning border-status-warning-border hover:bg-amber-100/70'
                  : 'bg-status-elective-bg text-status-elective border-status-elective-border hover:bg-purple-100/70'
              }`}
              title={
                isOjtActive
                  ? 'OJT đang BẬT: Giữ ô OJT (25 cps) trên ma trận. Bấm để chuyển sang lộ trình 2 môn Elective (2 × 12.5 cps) thay thế'
                  : 'OJT đang TẮT: Đã thay OJT bằng 2 môn Elective (12.5 cps) trên ma trận. Bấm để bật lại OJT'
              }
            >
              <Briefcase className="w-3.5 h-3.5 shrink-0" />
              <span>
                OJT: <strong className="font-bold">{isOjtActive ? 'Bật' : 'Tắt'}</strong>
              </span>
              <span
                className={`text-[11px] px-1.5 py-0.5 rounded-[var(--radius-sm)] font-mono font-bold ${
                  isOjtActive
                    ? 'bg-amber-200/70 text-status-warning'
                    : 'bg-purple-200/70 text-status-elective'
                }`}
              >
                {isOjtActive ? '25 cps' : '2 Elective'}
              </span>
            </button>
          </div>
        </div>

        {/* 9-Term Sequence Grid */}
        {representativeTerms.length > 0 ? (
          <div className="overflow-x-auto p-4 sm:p-5">
            <div className="min-w-[1240px] 2xl:min-w-0 grid grid-cols-9 gap-3">
              {representativeTerms.map((term, tIdx) => (
                <div
                  key={tIdx}
                  className="bg-surface-subtle/60 rounded-[var(--radius-md)] p-3 border border-border-hairline flex flex-col"
                >
                  {/* Term Header */}
                  <div className="pb-2 mb-2.5 border-b border-border-hairline text-center">
                    <span className="text-xs font-bold text-ink-primary block">
                      Kỳ {term.termIndex}
                    </span>
                    <span className="font-mono text-[11px] text-ink-muted font-medium block">
                      {formatSemester(term.termName)}
                    </span>
                    <span className="text-[11px] text-ink-muted mt-0.5 block">
                      ({term.courses.length} môn)
                    </span>
                  </div>

                  {/* Course Cards */}
                  <div className="space-y-2 flex-1">
                    {term.courses.map((courseCode, cIdx) => {
                      const cleanCode = courseCode.trim().toUpperCase();
                      const isElective =
                        cleanCode === 'ELECTIVE' ||
                        cleanCode.includes('ELECTIVE') ||
                        cleanCode.includes('SUBJECT');

                      // 1. Elective Cell
                      if (isElective) {
                        return (
                          <div
                            key={cIdx}
                            className="w-full text-left p-2.5 rounded-[var(--radius-md)] border border-border-hairline bg-surface shadow-(--shadow-card) space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-1 mb-1">
                              <span className="font-mono text-xs font-bold tracking-tight text-ink-primary">
                                Elective
                              </span>
                              <span className="text-[11px] font-bold text-status-elective bg-status-elective-bg px-1.5 py-0.5 rounded-[var(--radius-sm)] border border-status-elective-border">
                                Elect
                              </span>
                            </div>
                            {/* Empty space without "Gợi ý môn" or "Môn tự chọn (Elective)" */}
                            <div className="h-5" />
                            <div className="mt-2 pt-1.5 border-t border-border-hairline flex items-center justify-between text-[11px] text-ink-muted">
                              <span>Chưa học</span>
                              <span className="font-mono tabular-nums font-medium">12.5 cps</span>
                            </div>
                          </div>
                        );
                      }

                      // 2. Core / Major / OJT Course Cell
                      const isOjt =
                        isOjtCourse(cleanCode) ||
                        cleanCode === 'ICT20016' ||
                        cleanCode === 'MDA20021' ||
                        cleanCode === 'BUS20015';
                      const catalogCourse = dataset.courseCatalog.get(cleanCode);
                      const courseName =
                        catalogCourse?.name ||
                        (isOjt ? 'Thực tập doanh nghiệp (OJT)' : cleanCode);
                      const requisites = catalogCourse?.requisites?.trim() || '';
                      const cps = isOjt ? 25 : (catalogCourse?.cps || 12.5);
                      const typeLower = (catalogCourse?.type || '').toLowerCase();
                      const isCore = !isOjt && typeLower.includes('core');

                      return (
                        <button
                          key={cIdx}
                          type="button"
                          onClick={() => onSelectCourse(cleanCode, term.termName, false)}
                          className="w-full text-left p-2.5 rounded-[var(--radius-md)] border border-border-hairline bg-surface shadow-(--shadow-card) hover:border-slate-300 hover:shadow-(--shadow-elevated) transition-all cursor-pointer space-y-1"
                          title={`Click để xem chi tiết & tiên quyết môn ${cleanCode}`}
                        >
                          {/* Course Code & Type Mark */}
                          <div className="flex items-center justify-between gap-1 mb-1">
                            <span className="font-mono text-xs font-bold tracking-tight text-ink-primary">
                              {cleanCode}
                            </span>
                            {isOjt ? (
                              <span className="text-[11px] font-bold text-status-warning bg-status-warning-bg px-1.5 py-0.5 rounded-[var(--radius-sm)] border border-status-warning-border">
                                OJT
                              </span>
                            ) : isCore ? (
                              <span className="text-[11px] font-bold text-status-studying bg-status-studying-bg px-1.5 py-0.5 rounded-[var(--radius-sm)] border border-status-studying-border">
                                Core
                              </span>
                            ) : (
                              <span className="text-[11px] font-bold text-status-completed bg-status-completed-bg px-1.5 py-0.5 rounded-[var(--radius-sm)] border border-status-completed-border">
                                Major
                              </span>
                            )}
                          </div>

                          {/* Course Name */}
                          <p
                            className="text-[11px] text-ink-primary font-medium line-clamp-2 leading-tight"
                            title={courseName}
                          >
                            {courseName}
                          </p>

                          {/* Short Requisite (P) from Course List */}
                          {requisites ? (
                            <p
                              className="text-[11px] font-mono text-status-warning truncate leading-tight"
                              title={requisites}
                            >
                              {requisites}
                            </p>
                          ) : (
                            <div className="h-3.5" />
                          )}

                          {/* Bottom Row */}
                          <div className="mt-2 pt-1.5 border-t border-border-hairline flex items-center justify-between text-[11px] text-ink-muted">
                            <span>Chưa học</span>
                            <span className="font-mono tabular-nums font-medium">{cps} cps</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="p-8 text-center text-ink-muted">
            <p className="text-sm font-medium">Không tìm thấy khung lộ trình tương ứng với Intake và Major này.</p>
          </div>
        )}
      </div>
    </div>
  );
};
