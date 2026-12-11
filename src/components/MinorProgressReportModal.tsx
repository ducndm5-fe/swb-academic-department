import React, { useState, useMemo } from 'react';
import {
  Download,
  Search,
  CheckCircle2,
  Layers,
  ChevronDown,
  ChevronRight,
  AlertCircle,
  ExternalLink,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import {
  Student,
  TranscriptEntry,
  ExemptionEntry,
  CourseInfo,
  RecognizedMinorDefinition,
} from '../types';
import {
  getMinorDefinition,
  getRuntimeMinorsCatalog,
  getMinorSlotsForStudent,
  isBusStudent,
} from '../utils/minorRules';
import { mapMajorToSheet } from '../utils/mappingRules';
import { formatSemester } from '../utils/formatSemester';
import { Button, StatusBadge, ModalShell } from './ui';

export interface MinorProgressReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  minorCode: string;
  students: Student[];
  transcriptsByStudent: Map<string, TranscriptEntry[]>;
  exemptionsByStudent?: Map<string, ExemptionEntry[]>;
  courseCatalog: Map<string, CourseInfo>;
  minorsCatalog?: RecognizedMinorDefinition[];
  onSelectStudent?: (student: Student) => void;
}

export type CourseStudentStatus = 'Pass' | 'Studying' | 'None' | 'NA';

export interface StudentMinorCourseStatus {
  code: string;
  status: CourseStudentStatus;
  label: string; // e.g. "Pass (7.5)", "Studying", "Exempt", "N/A"
  isPass: boolean;
  isStudying: boolean;
  note?: string;
}

export interface StudentMinorProgressRow {
  student: Student;
  studentCode: string;
  fullName: string;
  sheetCode: string | null;
  majorDisplay: string;
  intakeDisplay: string;
  courseStatuses: Record<string, StudentMinorCourseStatus>;
  passedCount: number;
  studyingCount: number;
  remainingCount: number;
  totalMinorCourses: number;
  isCompleted: boolean;
  groupCategory: 'MCMN-SM' | 'MCMN-PR' | 'OTHER';
}

export const MinorProgressReportModal: React.FC<MinorProgressReportModalProps> = ({
  isOpen,
  onClose,
  minorCode,
  students,
  transcriptsByStudent,
  exemptionsByStudent,
  courseCatalog,
  minorsCatalog,
  onSelectStudent,
}) => {
  const isMmdesv = minorCode === 'MN-MMDESV';

  // Minor metadata resolved dynamically from parsed Minor sheet
  const recognizedMinor = useMemo(() => {
    const list = minorsCatalog && minorsCatalog.length > 0 ? minorsCatalog : getRuntimeMinorsCatalog();
    return getMinorDefinition(minorCode, list);
  }, [minorCode, minorsCatalog]);

  const minorDef = useMemo(() => {
    if (recognizedMinor) {
      return {
        code: recognizedMinor.code,
        name: recognizedMinor.name,
        label: recognizedMinor.label,
      };
    }
    return {
      code: minorCode,
      name: minorCode,
      label: minorCode,
    };
  }, [recognizedMinor, minorCode]);

  // Display primary (Active/Replacement) slot columns in matrix
  const minorSlots = useMemo(() => {
    if (!recognizedMinor) return [];
    return recognizedMinor.slots;
  }, [recognizedMinor]);

  const minorCourses = useMemo(() => {
    return minorSlots.map((s) => s.primaryCode);
  }, [minorSlots]);

  // UI state
  const [searchQuery, setSearchQuery] = useState('');
  const [groupFilter, setGroupFilter] = useState<'ALL' | 'MCMN-SM' | 'MCMN-PR' | 'OTHER'>('ALL');
  const [facultyFilter, setFacultyFilter] = useState<'ALL' | 'CS' | 'BUS' | 'MCMN'>('ALL');
  const [sortBy, setSortBy] = useState<'passed_desc' | 'major_name' | 'code_asc'>('passed_desc');
  const [isOtherSectionOpen, setIsOtherSectionOpen] = useState(false); // Collapsed by default for MN-MMDESV
  const [isSmSectionOpen, setIsSmSectionOpen] = useState(true);
  const [isPrSectionOpen, setIsPrSectionOpen] = useState(true);

  // Compute student minor progress list
  const allEligibleStudents = useMemo(() => {
    const list: StudentMinorProgressRow[] = [];
    const allMinorAcceptedCodes = new Set<string>();
    for (const s of minorSlots) {
      for (const code of s.acceptedCodes) {
        allMinorAcceptedCodes.add(code.toUpperCase());
      }
    }

    for (const student of students) {
      const sCode = (student.student_code || '').trim().toUpperCase();
      const sLogin = (student.student_login || '').trim().toLowerCase();
      if (!sCode) continue;

      const records = transcriptsByStudent.get(sCode) ||
        (sLogin ? transcriptsByStudent.get(sLogin) : undefined) ||
        [];
      const exemptions = exemptionsByStudent?.get(sCode) ||
        (sLogin ? exemptionsByStudent?.get(sLogin) : undefined) ||
        [];

      const completedUnits = new Map<string, string>(); // code -> label
      const studyingUnits = new Set<string>();

      for (const ex of exemptions) {
        const uCode = (ex.subject_code || '').trim().toUpperCase();
        if (allMinorAcceptedCodes.has(uCode)) {
          completedUnits.set(uCode, ex.note ? `Miễn (${ex.note})` : 'Miễn môn');
        }
      }

      for (const r of records) {
        const uCode = (r.unit_code || '').trim().toUpperCase();
        if (!allMinorAcceptedCodes.has(uCode)) continue;

        const sClean = (r.status || '').trim().toLowerCase().replace(/[-_]/g, ' ').replace(/\s+/g, ' ');
        const isPass =
          sClean === 'pass' ||
          sClean === 'transfer' ||
          sClean === 'passed' ||
          sClean === 'exemption' ||
          sClean === 'exempt';
        const isStudying =
          sClean === 'studying' ||
          sClean === 'enrolled' ||
          sClean === 'in progress';

        if (isPass) {
          const markStr = r.mark && r.mark !== '--' ? ` (${r.mark})` : '';
          completedUnits.set(uCode, `Pass${markStr}`);
          studyingUnits.delete(uCode);
        } else if (isStudying && !completedUnits.has(uCode)) {
          studyingUnits.add(uCode);
        }
      }

      const hasTouched = Array.from(allMinorAcceptedCodes).some(
        (cCode) => completedUnits.has(cCode) || studyingUnits.has(cCode)
      );
      if (!hasTouched) continue;

      const mapped = mapMajorToSheet(
        student.course_intake,
        student.major_intake,
        student.curriculum
      );
      const sheetCode = mapped.sheetCode;
      const isSm = sheetCode === 'MCMN-SM';
      const isPr = sheetCode === 'MCMN-PR';
      const groupCategory: 'MCMN-SM' | 'MCMN-PR' | 'OTHER' = isSm
        ? 'MCMN-SM'
        : isPr
        ? 'MCMN-PR'
        : 'OTHER';

      const applicableSlots = recognizedMinor
        ? getMinorSlotsForStudent(recognizedMinor, student, sheetCode)
        : minorSlots;
      const applicableCodeSet = new Set(applicableSlots.map((s) => s.primaryCode));
      const studentBus = isBusStudent(student, sheetCode);

      const courseStatuses: Record<string, StudentMinorCourseStatus> = {};
      let passedCount = 0;
      let studyingCount = 0;

      for (const slot of minorSlots) {
        const primaryCode = slot.primaryCode.toUpperCase();
        const isApplicable = applicableCodeSet.has(slot.primaryCode);

        const matchedPassCode = slot.acceptedCodes.find((c) => completedUnits.has(c));
        const matchedStudyingCode = slot.acceptedCodes.find((c) => studyingUnits.has(c));

        if (!isApplicable && !matchedPassCode && !matchedStudyingCode) {
          courseStatuses[primaryCode] = {
            code: primaryCode,
            status: 'NA',
            label: 'N/A',
            isPass: false,
            isStudying: false,
            note: `Không thuộc lộ trình ${studentBus ? 'BUS' : 'Non-BUS'}`,
          };
          continue;
        }

        if (matchedPassCode) {
          if (isApplicable) passedCount++;
          const legacyNote = matchedPassCode !== primaryCode ? `Học mã cũ ${matchedPassCode}` : undefined;
          courseStatuses[primaryCode] = {
            code: primaryCode,
            status: 'Pass',
            label: completedUnits.get(matchedPassCode) || 'Pass',
            isPass: true,
            isStudying: false,
            note: legacyNote,
          };
        } else if (matchedStudyingCode) {
          if (isApplicable) studyingCount++;
          const legacyNote = matchedStudyingCode !== primaryCode ? `Đang học mã cũ ${matchedStudyingCode}` : undefined;
          courseStatuses[primaryCode] = {
            code: primaryCode,
            status: 'Studying',
            label: 'Đang học',
            isPass: false,
            isStudying: true,
            note: legacyNote,
          };
        } else {
          courseStatuses[primaryCode] = {
            code: primaryCode,
            status: 'None',
            label: '—',
            isPass: false,
            isStudying: false,
          };
        }
      }

      const totalForStudent = applicableSlots.length || minorSlots.length;
      const remainingCount = Math.max(0, totalForStudent - passedCount);
      const isCompleted = totalForStudent > 0 && passedCount >= totalForStudent;

      list.push({
        student,
        studentCode: sCode,
        fullName: student.full_name || sCode,
        sheetCode,
        majorDisplay: sheetCode || student.major_intake || student.course_intake || 'Chưa phân ngành',
        intakeDisplay: formatSemester(student.intake_course || student.intake) || '—',
        courseStatuses,
        passedCount,
        studyingCount,
        remainingCount,
        totalMinorCourses: totalForStudent,
        isCompleted,
        groupCategory,
      });
    }

    return list;
  }, [students, transcriptsByStudent, exemptionsByStudent, recognizedMinor, minorSlots]);

  // Group counters
  const groupCounts = useMemo(() => {
    let sm = 0;
    let pr = 0;
    let other = 0;
    allEligibleStudents.forEach((s) => {
      if (s.groupCategory === 'MCMN-SM') sm++;
      else if (s.groupCategory === 'MCMN-PR') pr++;
      else other++;
    });
    return { sm, pr, other, total: allEligibleStudents.length };
  }, [allEligibleStudents]);

  // Filtered & Sorted Students
  const filteredStudents = useMemo(() => {
    let result = [...allEligibleStudents];

    // Filter by search query
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      result = result.filter(
        (s) =>
          s.studentCode.toLowerCase().includes(q) ||
          s.fullName.toLowerCase().includes(q) ||
          s.majorDisplay.toLowerCase().includes(q) ||
          s.intakeDisplay.toLowerCase().includes(q)
      );
    }

    // Filter by group (for MN-MMDESV)
    if (isMmdesv && groupFilter !== 'ALL') {
      result = result.filter((s) => s.groupCategory === groupFilter);
    }

    // Filter by faculty (for generic minors)
    if (!isMmdesv && facultyFilter !== 'ALL') {
      result = result.filter((s) => {
        const sc = s.sheetCode || '';
        if (facultyFilter === 'CS') return sc.startsWith('CS');
        if (facultyFilter === 'BUS') return sc.startsWith('BUS');
        if (facultyFilter === 'MCMN') return sc.startsWith('MCMN');
        return true;
      });
    }

    // Sort
    result.sort((a, b) => {
      if (sortBy === 'passed_desc') {
        if (b.passedCount !== a.passedCount) return b.passedCount - a.passedCount;
        if (b.studyingCount !== a.studyingCount) return b.studyingCount - a.studyingCount;
        return a.studentCode.localeCompare(b.studentCode);
      }
      if (sortBy === 'major_name') {
        const majCmp = a.majorDisplay.localeCompare(b.majorDisplay);
        if (majCmp !== 0) return majCmp;
        return a.fullName.localeCompare(b.fullName);
      }
      return a.studentCode.localeCompare(b.studentCode);
    });

    return result;
  }, [allEligibleStudents, searchQuery, groupFilter, facultyFilter, sortBy, isMmdesv]);

  // Grouped datasets for MN-MMDESV layout
  const smStudents = useMemo(
    () => filteredStudents.filter((s) => s.groupCategory === 'MCMN-SM'),
    [filteredStudents]
  );
  const prStudents = useMemo(
    () => filteredStudents.filter((s) => s.groupCategory === 'MCMN-PR'),
    [filteredStudents]
  );
  const otherStudents = useMemo(
    () => filteredStudents.filter((s) => s.groupCategory === 'OTHER'),
    [filteredStudents]
  );

  // Overall statistics
  const completedMinorCount = useMemo(() => {
    return allEligibleStudents.filter((s) => s.isCompleted).length;
  }, [allEligibleStudents]);

  // Export to Excel function
  const handleExportExcel = () => {
    const wb = XLSX.utils.book_new();

    const headers = [
      'STT',
      'Mã SV',
      'Họ và tên',
      'Ngành / Lộ trình',
      'Intake',
      ...minorCourses,
      'Đã hoàn thành (Pass)',
      'Đang học (Studying)',
      'Còn lại (chưa Pass)',
      'Tỷ lệ hoàn thành (%)',
      'Trạng thái Minor',
    ];

    const rowsData = filteredStudents.map((s, idx) => {
      const courseCells = minorCourses.map((cCode) => {
        const st = s.courseStatuses[cCode.toUpperCase()];
        if (!st) return '—';
        if (st.status === 'Pass') return `✓ Pass (${st.label})`;
        if (st.status === 'Studying') return 'Đang học';
        if (st.status === 'NA') return 'N/A';
        return '—';
      });

      const pct = Math.round((s.passedCount / s.totalMinorCourses) * 100);
      const minorStatus = s.isCompleted ? 'Đã hoàn thành minor' : `Đang học (${s.passedCount}/${s.totalMinorCourses})`;

      return [
        idx + 1,
        s.studentCode,
        s.fullName,
        s.majorDisplay,
        s.intakeDisplay,
        ...courseCells,
        `${s.passedCount} / ${s.totalMinorCourses}`,
        s.studyingCount,
        s.remainingCount,
        `${pct}%`,
        minorStatus,
      ];
    });

    const ws = XLSX.utils.aoa_to_sheet([
      [`BÁO CÁO TIẾN ĐỘ SINH VIÊN THEO MINOR: ${minorDef.label}`],
      [`Thời gian xuất: ${new Date().toLocaleString('vi-VN')} · Tổng số SV theo minor: ${filteredStudents.length}`],
      [],
      headers,
      ...rowsData,
    ]);

    // Set column widths
    ws['!cols'] = [
      { wch: 6 },
      { wch: 14 },
      { wch: 26 },
      { wch: 18 },
      { wch: 12 },
      ...minorCourses.map(() => ({ wch: 16 })),
      { wch: 22 },
      { wch: 20 },
      { wch: 20 },
      { wch: 20 },
      { wch: 22 },
    ];

    XLSX.utils.book_append_sheet(wb, ws, `Tien_Do_${minorCode.replace(/[^a-zA-Z0-9]/g, '')}`);
    const fileName = `Bao_Cao_Tien_Do_${minorCode}_${new Date().toISOString().slice(0, 10)}.xlsx`;
    XLSX.writeFile(wb, fileName);
  };

  // Render Table Rows Helper
  const renderStudentRow = (s: StudentMinorProgressRow, index: number) => {
    return (
      <tr
        key={s.studentCode}
        onClick={() => onSelectStudent && onSelectStudent(s.student)}
        className="hover:bg-surface-subtle/80 transition-colors cursor-pointer group"
        title="Nhấp để xem hồ sơ và lộ trình 9 kỳ của sinh viên này"
      >
        <td className="py-2.5 px-3 text-center text-ink-muted font-mono text-[11px]">
          {index + 1}
        </td>
        <td className="py-2.5 px-3 font-mono font-bold text-ink-primary group-hover:text-brand-red transition-colors">
          <div className="flex items-center gap-1.5">
            <span>{s.studentCode}</span>
            {onSelectStudent && (
              <ExternalLink className="w-3 h-3 text-ink-muted opacity-0 group-hover:opacity-100 transition-opacity" />
            )}
          </div>
        </td>
        <td className="py-2.5 px-3 font-semibold text-ink-primary whitespace-nowrap">
          {s.fullName}
        </td>
        <td className="py-2.5 px-3 whitespace-nowrap">
          <StatusBadge
            variant={
              s.groupCategory === 'MCMN-SM'
                ? 'studying'
                : s.groupCategory === 'MCMN-PR'
                ? 'elective'
                : 'neutral'
            }
          >
            {s.majorDisplay}
          </StatusBadge>
        </td>
        <td className="py-2.5 px-3 font-mono text-ink-muted text-[11px] whitespace-nowrap">
          {s.intakeDisplay}
        </td>

        {/* Intersection cells for each minor course */}
        {minorCourses.map((cCode) => {
          const st = s.courseStatuses[cCode.toUpperCase()];
          if (!st) {
            return (
              <td key={cCode} className="py-2.5 px-3 text-center text-slate-300 font-mono">
                —
              </td>
            );
          }

          if (st.status === 'Pass') {
            return (
              <td key={cCode} className="py-2.5 px-3 text-center">
                <StatusBadge
                  variant="completed"
                  icon={<CheckCircle2 className="w-3.5 h-3.5" />}
                  title={`${cCode}: ${st.label}${st.note ? ` (${st.note})` : ''}`}
                >
                  Pass
                </StatusBadge>
              </td>
            );
          }

          if (st.status === 'Studying') {
            return (
              <td key={cCode} className="py-2.5 px-3 text-center">
                <StatusBadge
                  variant="studying"
                  icon={<span className="w-2 h-2 rounded-full bg-status-studying" />}
                  title={`${cCode}: Đang học kỳ này`}
                >
                  Studying
                </StatusBadge>
              </td>
            );
          }

          if (st.status === 'NA') {
            return (
              <td key={cCode} className="py-2.5 px-3 text-center">
                <StatusBadge
                  variant="neutral"
                  mono
                  title={st.note || 'N/A (Chỉ SV MCMN-SM / MCMN-PR)'}
                >
                  N/A
                </StatusBadge>
              </td>
            );
          }

          return (
            <td key={cCode} className="py-2.5 px-3 text-center text-slate-300 font-mono text-xs">
              —
            </td>
          );
        })}

        {/* Summary columns */}
        <td className="py-2.5 px-3 text-center whitespace-nowrap">
          <div className="inline-flex items-center gap-1.5">
            <StatusBadge
              variant={s.isCompleted ? 'completed' : s.passedCount > 0 ? 'ne' : 'neutral'}
              mono
            >
              {s.passedCount} / {s.totalMinorCourses}
            </StatusBadge>
            {s.studyingCount > 0 && (
              <StatusBadge variant="studying" mono>
                +{s.studyingCount} đang học
              </StatusBadge>
            )}
          </div>
        </td>

        <td className="py-2.5 px-3 text-center whitespace-nowrap">
          <span
            className={`font-mono text-xs font-semibold ${
              s.remainingCount === 0 ? 'text-status-completed font-bold' : 'text-ink-secondary'
            }`}
          >
            {s.remainingCount === 0 ? 'Hoàn thành' : `${s.remainingCount} môn`}
          </span>
        </td>
      </tr>
    );
  };

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      maxWidthClass="max-w-6xl"
      icon={<Layers className="w-5 h-5 text-status-ne" />}
      title={
        <div className="flex items-center gap-2 flex-wrap">
          <span>{minorDef.code} – {minorDef.name}</span>
          <StatusBadge variant="ne">Báo cáo tiến độ theo sinh viên</StatusBadge>
        </div>
      }
      subtitle={
        <>
          Chỉ liệt kê các sinh viên <strong>đã học ít nhất 1 môn</strong> thuộc minor này (Pass / Transfer / Exempt hoặc Studying)
        </>
      }
      headerActions={
        <Button
          variant="outline"
          size="sm"
          onClick={handleExportExcel}
          className="bg-status-completed-bg! text-status-completed! border-status-completed-border! hover:bg-emerald-100!"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Xuất Excel (.xlsx)</span>
        </Button>
      }
      bodyClassName="p-0 flex-1 overflow-hidden flex flex-col"
      footer={
        <div className="w-full flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-ink-muted">
          <div className="flex items-center gap-4 flex-wrap">
            <div className="flex items-center gap-1.5">
              <StatusBadge variant="completed" icon={<CheckCircle2 className="w-3 h-3" />}>
                Pass
              </StatusBadge>
              <span>: Đã hoàn thành (Pass / Transfer / Exempt)</span>
            </div>
            <div className="flex items-center gap-1.5">
              <StatusBadge
                variant="studying"
                icon={<span className="w-1.5 h-1.5 rounded-full bg-status-studying" />}
              >
                Studying
              </StatusBadge>
              <span>: Đang theo học kỳ này</span>
            </div>
          </div>

          <div className="flex items-center gap-2 self-end sm:self-auto">
            <span className="text-ink-muted font-mono">
              Hiển thị {filteredStudents.length} / {allEligibleStudents.length} SV
            </span>
            <Button variant="secondary" size="sm" onClick={onClose}>
              Đóng
            </Button>
          </div>
        </div>
      }
    >
      {/* 2. Overview Stats Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-3 sm:px-5 sm:py-3 bg-surface border-b border-border-hairline text-xs shrink-0">
        <div className="p-2.5 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline">
          <span className="text-ink-muted font-medium block text-[11px]">Tổng SV theo Minor</span>
          <span className="text-base font-bold text-ink-primary font-mono mt-0.5 block">
            {allEligibleStudents.length} sinh viên
          </span>
        </div>

        <div className="p-2.5 rounded-[var(--radius-md)] bg-status-completed-bg/70 border border-status-completed-border">
          <span className="text-status-completed font-medium block text-[11px]">Đã hoàn thành trọn bộ</span>
          <span className="text-base font-bold text-status-completed font-mono mt-0.5 block">
            {completedMinorCount} SV ({allEligibleStudents.length > 0 ? Math.round((completedMinorCount / allEligibleStudents.length) * 100) : 0}%)
          </span>
        </div>

        <div className="p-2.5 rounded-[var(--radius-md)] bg-status-ne-bg/70 border border-status-ne-border">
          <span className="text-status-ne font-medium block text-[11px]">Quy mô môn học</span>
          <span className="text-base font-bold text-status-ne font-mono mt-0.5 block">
            {minorCourses.length} môn ({minorCourses.length * 12.5} CPS)
          </span>
        </div>

        <div className="p-2.5 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline">
          <span className="text-ink-muted font-medium block text-[11px]">Đang theo học dở dang</span>
          <span className="text-base font-bold text-ink-primary font-mono mt-0.5 block">
            {allEligibleStudents.length - completedMinorCount} sinh viên
          </span>
        </div>
      </div>

      {/* 3. Filter Controls & Search */}
      <div className="p-3 sm:px-5 bg-surface-subtle/60 border-b border-border-hairline flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs shrink-0">
        {/* Left: Section / Category filters */}
        <div className="flex flex-wrap items-center gap-2">
          {isMmdesv ? (
            <>
              <span className="text-ink-muted font-bold">Nhóm sinh viên:</span>
              <div className="inline-flex p-1 bg-surface-subtle border border-border-hairline rounded-[var(--radius-md)] font-medium">
                <button
                  type="button"
                  onClick={() => setGroupFilter('ALL')}
                  className={`px-3 py-1 rounded-[var(--radius-sm)] transition-colors cursor-pointer ${
                    groupFilter === 'ALL'
                      ? 'bg-surface text-ink-primary font-bold shadow-(--shadow-card)'
                      : 'text-ink-secondary hover:text-ink-primary'
                  }`}
                >
                  Tất cả ({groupCounts.total})
                </button>
                <button
                  type="button"
                  onClick={() => setGroupFilter('MCMN-SM')}
                  className={`px-3 py-1 rounded-[var(--radius-sm)] transition-colors cursor-pointer flex items-center gap-1 ${
                    groupFilter === 'MCMN-SM'
                      ? 'bg-status-studying text-white font-bold shadow-(--shadow-card)'
                      : 'text-status-studying hover:bg-status-studying-bg'
                  }`}
                >
                  <span>MCMN-SM</span>
                  <span className="font-mono text-[11px] px-1.5 py-0.5 rounded-full bg-white/20">
                    {groupCounts.sm}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setGroupFilter('MCMN-PR')}
                  className={`px-3 py-1 rounded-[var(--radius-sm)] transition-colors cursor-pointer flex items-center gap-1 ${
                    groupFilter === 'MCMN-PR'
                      ? 'bg-status-elective text-white font-bold shadow-(--shadow-card)'
                      : 'text-status-elective hover:bg-status-elective-bg'
                  }`}
                >
                  <span>MCMN-PR</span>
                  <span className="font-mono text-[11px] px-1.5 py-0.5 rounded-full bg-white/20">
                    {groupCounts.pr}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setGroupFilter('OTHER')}
                  className={`px-3 py-1 rounded-[var(--radius-sm)] transition-colors cursor-pointer flex items-center gap-1 ${
                    groupFilter === 'OTHER'
                      ? 'bg-ink-primary text-white font-bold shadow-(--shadow-card)'
                      : 'text-ink-secondary hover:text-ink-primary'
                  }`}
                >
                  <span>Ngành khác</span>
                  <span className="font-mono text-[11px] px-1.5 py-0.5 rounded-full bg-black/10">
                    {groupCounts.other}
                  </span>
                </button>
              </div>
            </>
          ) : (
            <>
              <span className="text-ink-muted font-bold">Khối ngành:</span>
              <div className="inline-flex p-1 bg-surface-subtle border border-border-hairline rounded-[var(--radius-md)] font-medium">
                {(['ALL', 'BUS', 'CS', 'MCMN'] as const).map((fac) => (
                  <button
                    key={fac}
                    type="button"
                    onClick={() => setFacultyFilter(fac)}
                    className={`px-3 py-1 rounded-[var(--radius-sm)] transition-colors cursor-pointer ${
                      facultyFilter === fac
                        ? 'bg-surface text-ink-primary font-bold shadow-(--shadow-card)'
                        : 'text-ink-secondary hover:text-ink-primary'
                    }`}
                  >
                    {fac === 'ALL' ? 'Tất cả' : fac}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>

        {/* Right: Search & Sort */}
        <div className="flex items-center gap-2">
          <div className="relative w-full sm:w-60">
            <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm mã SV, tên sinh viên..."
              aria-label="Tìm mã SV, tên sinh viên"
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-surface text-ink-primary border border-border-hairline rounded-[var(--radius-sm)] focus:outline-none focus:ring-2 focus:ring-brand-red/30"
            />
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            aria-label="Sắp xếp danh sách sinh viên"
            className="px-2.5 py-1.5 text-xs font-medium bg-surface text-ink-primary border border-border-hairline rounded-[var(--radius-sm)] focus:outline-none focus:ring-2 focus:ring-brand-red/30 cursor-pointer"
          >
            <option value="passed_desc">Số môn Pass giảm dần</option>
            <option value="major_name">Theo ngành &gt; Tên SV</option>
            <option value="code_asc">Theo Mã sinh viên</option>
          </select>
        </div>
      </div>

      {/* 4. Table Body / Scroll Container */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-6">
        {filteredStudents.length === 0 ? (
          <div className="p-12 text-center bg-surface-subtle rounded-[var(--radius-xl)] border border-border-hairline">
            <AlertCircle className="w-10 h-10 text-ink-muted mx-auto mb-2" />
            <h3 className="text-sm font-bold text-ink-primary">Không tìm thấy sinh viên nào</h3>
            <p className="text-xs text-ink-muted mt-1 max-w-md mx-auto">
              Chưa có sinh viên nào thỏa mãn tiêu chí lọc hoặc đã học / đang học các môn thuộc minor {minorDef.code}.
            </p>
          </div>
        ) : isMmdesv && groupFilter === 'ALL' ? (
          /* Special Sectioned View for MN-MMDESV: MCMN-SM, MCMN-PR, and Ngành khác */
          <div className="space-y-6">
            {/* SECTION 1: MCMN-SM */}
            <div className="rounded-[var(--radius-lg)] border border-status-studying-border overflow-hidden shadow-(--shadow-card) bg-surface">
              <div
                onClick={() => setIsSmSectionOpen(!isSmSectionOpen)}
                className="px-4 py-3 bg-status-studying-bg border-b border-status-studying-border flex items-center justify-between cursor-pointer hover:bg-sky-100/70 transition-colors"
              >
                <div className="flex items-center gap-2.5">
                  {isSmSectionOpen ? (
                    <ChevronDown className="w-4 h-4 text-status-studying" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-status-studying" />
                  )}
                  <span className="w-2.5 h-2.5 rounded-full bg-status-studying" />
                  <h3 className="text-sm font-bold text-ink-primary">
                    MCMN-SM — Media &amp; Communication (Social Media)
                  </h3>
                  <StatusBadge variant="studying" mono>
                    {smStudents.length} sinh viên
                  </StatusBadge>
                </div>
                <span className="text-[11px] text-status-studying font-medium">
                  {isSmSectionOpen ? 'Thu gọn' : 'Mở rộng'}
                </span>
              </div>

              {isSmSectionOpen && (
                <div className="overflow-x-auto">
                  {smStudents.length === 0 ? (
                    <div className="p-6 text-center text-xs text-ink-muted">
                      Chưa có sinh viên MCMN-SM nào đã học hoặc đang học môn DCO.
                    </div>
                  ) : (
                    <table className="w-full text-xs text-left">
                      <thead className="bg-status-studying-bg/60 border-b border-status-studying-border text-ink-secondary font-semibold">
                        <tr>
                          <th className="py-2.5 px-3 w-10 text-center">STT</th>
                          <th className="py-2.5 px-3 w-28">Mã SV</th>
                          <th className="py-2.5 px-3">Họ và tên</th>
                          <th className="py-2.5 px-3">Ngành</th>
                          <th className="py-2.5 px-3">Intake</th>
                          {minorCourses.map((c) => (
                            <th key={c} className="py-2.5 px-3 text-center min-w-[100px] font-mono">
                              <div>{c}</div>
                              <div className="text-[11px] font-normal font-sans text-ink-muted truncate max-w-[120px]">
                                {courseCatalog.get(c)?.name || '12.5 CPS'}
                              </div>
                            </th>
                          ))}
                          <th className="py-2.5 px-3 text-center w-28">Đã xong</th>
                          <th className="py-2.5 px-3 text-center w-28">Còn lại</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-hairline">
                        {smStudents.map((s, idx) => renderStudentRow(s, idx))}
                      </tbody>
                    </table>
                  )}
                </div>
              )}
            </div>

            {/* SECTION 2: MCMN-PR */}
            <div className="rounded-[var(--radius-lg)] border border-status-elective-border overflow-hidden shadow-(--shadow-card) bg-surface">
              <div
                onClick={() => setIsPrSectionOpen(!isPrSectionOpen)}
                className="px-4 py-3 bg-status-elective-bg border-b border-status-elective-border flex items-center justify-between cursor-pointer hover:bg-purple-100/60 transition-colors"
              >
                <div className="flex items-center gap-2.5">
                  {isPrSectionOpen ? (
                    <ChevronDown className="w-4 h-4 text-status-elective" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-status-elective" />
                  )}
                  <span className="w-2.5 h-2.5 rounded-full bg-status-elective" />
                  <h3 className="text-sm font-bold text-ink-primary">
                    MCMN-PR — Media &amp; Communication (Public Relations)
                  </h3>
                  <StatusBadge variant="elective" mono>
                    {prStudents.length} sinh viên
                  </StatusBadge>
                </div>
                <span className="text-[11px] text-status-elective font-medium">
                  {isPrSectionOpen ? 'Thu gọn' : 'Mở rộng'}
                </span>
              </div>

              {isPrSectionOpen && (
                <div className="overflow-x-auto">
                  {prStudents.length === 0 ? (
                    <div className="p-6 text-center text-xs text-ink-muted">
                      Chưa có sinh viên MCMN-PR nào đã học hoặc đang học môn DCO.
                    </div>
                  ) : (
                    <table className="w-full text-xs text-left">
                      <thead className="bg-status-elective-bg/60 border-b border-status-elective-border text-ink-secondary font-semibold">
                        <tr>
                          <th className="py-2.5 px-3 w-10 text-center">STT</th>
                          <th className="py-2.5 px-3 w-28">Mã SV</th>
                          <th className="py-2.5 px-3">Họ và tên</th>
                          <th className="py-2.5 px-3">Ngành</th>
                          <th className="py-2.5 px-3">Intake</th>
                          {minorCourses.map((c) => (
                            <th key={c} className="py-2.5 px-3 text-center min-w-[100px] font-mono">
                              <div>{c}</div>
                              <div className="text-[11px] font-normal font-sans text-ink-muted truncate max-w-[120px]">
                                {courseCatalog.get(c)?.name || '12.5 CPS'}
                              </div>
                            </th>
                          ))}
                          <th className="py-2.5 px-3 text-center w-28">Đã xong</th>
                          <th className="py-2.5 px-3 text-center w-28">Còn lại</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-hairline">
                        {prStudents.map((s, idx) => renderStudentRow(s, idx))}
                      </tbody>
                    </table>
                  )}
                </div>
              )}
            </div>

            {/* SECTION 3: NGÀNH KHÁC (CS, BUS...) */}
            <div className="rounded-[var(--radius-lg)] border border-border-hairline overflow-hidden shadow-(--shadow-card) bg-surface">
              <div
                onClick={() => setIsOtherSectionOpen(!isOtherSectionOpen)}
                className="px-4 py-3 bg-surface-subtle border-b border-border-hairline flex items-center justify-between cursor-pointer hover:bg-slate-200/60 transition-colors"
              >
                <div className="flex items-center gap-2.5">
                  {isOtherSectionOpen ? (
                    <ChevronDown className="w-4 h-4 text-ink-secondary" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-ink-secondary" />
                  )}
                  <span className="w-2.5 h-2.5 rounded-full bg-ink-muted" />
                  <h3 className="text-sm font-bold text-ink-primary">
                    Sinh viên ngành khác (CS, BUS...) học môn DCO
                  </h3>
                  <StatusBadge variant="neutral" mono>
                    {otherStudents.length} sinh viên
                  </StatusBadge>
                  <span className="text-[11px] text-ink-muted italic hidden sm:inline">
                    (Đăng ký môn DCO100xx theo diện Elective toàn trường)
                  </span>
                </div>
                <span className="text-[11px] text-ink-secondary font-medium">
                  {isOtherSectionOpen ? 'Thu gọn' : 'Mở rộng'}
                </span>
              </div>

              {isOtherSectionOpen && (
                <div className="overflow-x-auto">
                  {otherStudents.length === 0 ? (
                    <div className="p-6 text-center text-xs text-ink-muted">
                      Chưa có sinh viên ngành khác nào học môn DCO.
                    </div>
                  ) : (
                    <table className="w-full text-xs text-left">
                      <thead className="bg-surface-subtle border-b border-border-hairline text-ink-secondary font-semibold">
                        <tr>
                          <th className="py-2.5 px-3 w-10 text-center">STT</th>
                          <th className="py-2.5 px-3 w-28">Mã SV</th>
                          <th className="py-2.5 px-3">Họ và tên</th>
                          <th className="py-2.5 px-3">Ngành</th>
                          <th className="py-2.5 px-3">Intake</th>
                          {minorCourses.map((c) => (
                            <th key={c} className="py-2.5 px-3 text-center min-w-[100px] font-mono">
                              <div>{c}</div>
                              <div className="text-[11px] font-normal font-sans text-ink-muted truncate max-w-[120px]">
                                {courseCatalog.get(c)?.name || '12.5 CPS'}
                              </div>
                            </th>
                          ))}
                          <th className="py-2.5 px-3 text-center w-28">Đã xong</th>
                          <th className="py-2.5 px-3 text-center w-28">Còn lại</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-hairline">
                        {otherStudents.map((s, idx) => renderStudentRow(s, idx))}
                      </tbody>
                    </table>
                  )}
                </div>
              )}
            </div>
          </div>
        ) : (
          /* Single Consolidated Matrix Table (When filtered or for other minors) */
          <div className="rounded-[var(--radius-lg)] border border-border-hairline overflow-hidden shadow-(--shadow-card) bg-surface">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-surface-subtle border-b border-border-hairline text-ink-secondary font-semibold">
                  <tr>
                    <th className="py-2.5 px-3 w-10 text-center">STT</th>
                    <th className="py-2.5 px-3 w-28">Mã SV</th>
                    <th className="py-2.5 px-3">Họ và tên</th>
                    <th className="py-2.5 px-3">Ngành</th>
                    <th className="py-2.5 px-3">Intake</th>
                    {minorCourses.map((c) => (
                      <th key={c} className="py-2.5 px-3 text-center min-w-[100px] font-mono">
                        <div>{c}</div>
                        <div className="text-[11px] font-normal font-sans text-ink-muted truncate max-w-[120px]">
                          {courseCatalog.get(c)?.name || '12.5 CPS'}
                        </div>
                      </th>
                    ))}
                    <th className="py-2.5 px-3 text-center w-28">Đã xong</th>
                    <th className="py-2.5 px-3 text-center w-28">Còn lại</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-hairline">
                  {filteredStudents.map((s, idx) => renderStudentRow(s, idx))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </ModalShell>
  );
};
