import React, { useState, useMemo, useEffect } from 'react';
import {
  X,
  CheckCircle2,
  AlertCircle,
  RotateCw,
  Clock,
  Sparkles,
  ShieldCheck,
  ShieldAlert,
  Copy,
  Check,
  Download,
  Search,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import {
  Student,
  StudentTranscriptProfile,
  CourseInfo,
  SheetMapping,
  RecognizedMinorDefinition,
} from '../types';
import { formatSemester } from '../utils/formatSemester';
import {
  isOjtCourse,
  getExpectedOjtConfig,
} from '../utils/ojtRules';
import {
  getEligibleElectivesForStudentAndTerm,
  exportElectivesToCsv,
} from '../utils/electiveRecommendations';
import { Button, StatusBadge, DrawerShell } from './ui';
import { Info } from 'lucide-react';

// NOTE: evaluatePrerequisites import kept below for prerequisite checks
import { evaluatePrerequisites } from '../utils/prerequisiteEngine';
import { inferCourseLevel } from '../utils/courseLevel';

interface CourseDetailDrawerProps {
  courseCode: string | null;
  slotSemester?: string;
  isElectiveSlot?: boolean;
  profile: StudentTranscriptProfile;
  courseCatalog: Map<string, CourseInfo>;
  sequenceSheets?: Map<string, SheetMapping>;
  students?: Student[];
  sheetCode?: string | null;
  minorsCatalog?: RecognizedMinorDefinition[];
  isOjtEnabled?: boolean;
  onToggleOjt?: (enabled?: boolean) => void;
  onClose: () => void;
  onNavigateToCourse?: (newCourseCode: string) => void;
}

export const CourseDetailDrawer: React.FC<CourseDetailDrawerProps> = ({
  courseCode,
  slotSemester,
  isElectiveSlot,
  profile,
  courseCatalog,
  sequenceSheets,
  students = [],
  sheetCode,
  minorsCatalog,
  isOjtEnabled,
  onToggleOjt,
  onClose,
  onNavigateToCourse,
}) => {
  // ESC key listener to close drawer/modal
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  if (!courseCode) return null;

  const cleanCode = courseCode.toUpperCase();
  const isPureElective = cleanCode === 'ELECTIVE';
  const isOjt = isOjtCourse(cleanCode);
  const ojtConfig = isOjt ? getExpectedOjtConfig(sheetCode) : null;

  // Check if this course is an exemption (real course exemption or XM elective exemption)
  const realExemption = profile.realExemptions?.get(cleanCode);
  const xmExemption = profile.xmExemptions?.find(
    (x) => x.subject_code.toUpperCase() === cleanCode
  );
  const exemption = realExemption || xmExemption;
  const isExempted = Boolean(exemption);

  const catalogCourse = courseCatalog.get(cleanCode);
  const attempts = profile.unitHistoryMap.get(cleanCode) || [];

  const isCompleted = profile.completedUnits.has(cleanCode) || (isExempted && !exemption?.isXM);
  const isStudying = profile.studyingUnits.has(cleanCode);
  const hasFailed = profile.failedUnits.has(cleanCode) && !isCompleted && !isExempted;

  // Filter state for elective recommendations
  const [allowCrossMajor, setAllowCrossMajor] = useState<boolean>(true);
  const [electiveSearch, setElectiveSearch] = useState<string>('');
  const [copiedSuccess, setCopiedSuccess] = useState<boolean>(false);
  const [isHistoryCollapsed, setIsHistoryCollapsed] = useState<boolean>(true);

  // Whether elective recommendation table should be shown (ONLY for pure Elective slot)
  const shouldShowElectiveRecommendations = isPureElective;

  // Determine requisite string for prerequisite evaluation
  const rawRequisites =
    catalogCourse?.requisites &&
    catalogCourse.requisites.trim() !== '' &&
    catalogCourse.requisites.toLowerCase() !== 'none' &&
    catalogCourse.requisites.toLowerCase() !== 'no'
      ? catalogCourse.requisites
      : isOjt
      ? '(P) 150 cps'
      : catalogCourse?.requisites || 'None';

  const courseLevel = catalogCourse?.level ?? inferCourseLevel(cleanCode);

  // Evaluate prerequisites for standard courses
  const evaluation = useMemo(() => {
    if (isPureElective) {
      return {
        rawRequisites: 'None',
        isEligible: true,
        alreadyPassed: false,
        isStudying: false,
        hasFailedBefore: false,
        criteria: [],
        summaryMessage: 'Môn tự chọn (Elective)',
      };
    }
    return evaluatePrerequisites(
      cleanCode,
      rawRequisites,
      profile.completedUnits,
      profile.studyingUnits,
      profile.failedUnits,
      profile.totalEarnedCPS,
      courseCatalog,
      profile.totalStudyingCPS,
      { student: profile.student, sheetCode }
    );
  }, [
    cleanCode,
    rawRequisites,
    profile.student,
    profile.completedUnits,
    profile.studyingUnits,
    profile.failedUnits,
    profile.totalEarnedCPS,
    profile.totalStudyingCPS,
    courseCatalog,
    sheetCode,
    isPureElective,
  ]);

  // Elective recommendations result for this term
  const electiveResult = useMemo(() => {
    if (!shouldShowElectiveRecommendations || !sequenceSheets) {
      return null;
    }
    return getEligibleElectivesForStudentAndTerm(
      profile.student,
      profile,
      slotSemester,
      sequenceSheets,
      courseCatalog,
      students,
      sheetCode,
      {
        allowCrossMajor,
        searchQuery: electiveSearch,
        minorsCatalog,
      }
    );
  }, [
    shouldShowElectiveRecommendations,
    profile,
    slotSemester,
    sequenceSheets,
    courseCatalog,
    students,
    sheetCode,
    minorsCatalog,
    allowCrossMajor,
    electiveSearch,
  ]);

  // Handler to copy course codes to clipboard
  const handleCopyCodes = () => {
    if (!electiveResult || electiveResult.items.length === 0) return;
    const codes = electiveResult.items.map((i) => i.code).join(', ');
    navigator.clipboard.writeText(codes).then(() => {
      setCopiedSuccess(true);
      setTimeout(() => setCopiedSuccess(false), 2500);
    });
  };

  // Handler to export CSV
  const handleExportCsv = () => {
    if (!electiveResult || electiveResult.items.length === 0) return;
    exportElectivesToCsv(
      electiveResult.items,
      electiveResult.termLabel,
      profile.student.student_code
    );
  };

  // Determine current student status title for non-elective courses
  let statusBadge = (
    <StatusBadge
      variant="neutral"
      icon={<Clock className="w-3.5 h-3.5" />}
      className="px-3 py-1 text-xs"
    >
      Chưa bắt đầu (Not started)
    </StatusBadge>
  );

  if (isExempted) {
    statusBadge = (
      <StatusBadge
        variant="exempt"
        icon={<CheckCircle2 className="w-3.5 h-3.5" />}
        className="px-3 py-1 text-xs"
      >
        {exemption?.isXM ? 'Miễn tín chỉ Elective (XM)' : 'Đã miễn môn (Exemption)'}
      </StatusBadge>
    );
  } else if (isCompleted) {
    statusBadge = (
      <StatusBadge
        variant="completed"
        icon={<CheckCircle2 className="w-3.5 h-3.5" />}
        className="px-3 py-1 text-xs"
      >
        Đã hoàn thành (Completed)
      </StatusBadge>
    );
  } else if (isStudying) {
    statusBadge = (
      <StatusBadge
        variant="studying"
        icon={<RotateCw className="w-3.5 h-3.5" />}
        className="px-3 py-1 text-xs"
      >
        Đang học (In progress)
      </StatusBadge>
    );
  } else if (hasFailed) {
    statusBadge = (
      <StatusBadge
        variant="failed"
        icon={<AlertCircle className="w-3.5 h-3.5" />}
        className="px-3 py-1 text-xs"
      >
        Từng không đạt (Failed before)
      </StatusBadge>
    );
  }

  // =========================================================================
  // VIEW 1: ELECTIVE SLOT PANEL (OCCUPIES ~2/3 DESKTOP SCREEN, FULL CONTENT)
  // =========================================================================
  if (isPureElective) {
    return (
      <div
        className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-2 sm:p-4 md:p-5 lg:p-6 animate-fadeIn"
        role="dialog"
        aria-modal="true"
        aria-label="Gợi ý môn Elective đủ điều kiện"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="w-[96vw] sm:w-[94vw] md:w-[90vw] lg:w-[88vw] xl:w-[88vw] 2xl:w-[88vw] max-w-[1700px] max-h-[92vh] sm:max-h-[90vh] bg-surface rounded-[var(--radius-xl)] shadow-(--shadow-overlay) flex flex-col overflow-hidden border border-status-elective-border animate-scaleUp">
          {/* 1. Header Ô Elective */}
          <div className="p-5 border-b border-status-elective-border bg-status-elective-bg/50 flex items-start justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge variant="elective" mono>
                  ELECTIVE
                </StatusBadge>
                <span className="text-xs font-bold text-status-elective bg-surface px-2.5 py-0.5 rounded-[var(--radius-sm)] border border-status-elective-border">
                  Elective / Tự chọn
                </span>
                <span className="text-xs font-medium text-ink-secondary bg-surface-subtle px-2.5 py-0.5 rounded-[var(--radius-sm)] border border-border-hairline">
                  Kỳ slot: <strong className="text-ink-primary font-mono">{formatSemester(slotSemester || 'Fall2026')}</strong>
                </span>
                <span className="text-xs font-medium text-ink-secondary bg-surface-subtle px-2.5 py-0.5 rounded-[var(--radius-sm)] border border-border-hairline">
                  CPS slot: <strong className="text-ink-primary font-mono">12.5 CPS</strong>
                </span>
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary bg-surface-subtle px-2.5 py-0.5 rounded-[var(--radius-sm)] border border-border-hairline">
                  <span className="w-2 h-2 rounded-full bg-ink-muted" />
                  <span>Trạng thái slot: <strong>Chưa học</strong></span>
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted pt-0.5">
                <span>
                  Sinh viên:{' '}
                  <strong className="text-ink-primary font-mono">{profile.student.student_code}</strong>{' '}
                  — {profile.student.full_name}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Ngành:{' '}
                  <strong className="text-ink-primary">{profile.student.major_intake || profile.student.course_intake}</strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Lộ trình chuẩn:{' '}
                  <strong className="text-status-elective font-mono">{sheetCode || 'CS-AI'}</strong>
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng panel"
              title="Đóng panel (hoặc bấm ra ngoài)"
              className="p-1.5 text-ink-muted hover:text-ink-primary bg-surface hover:bg-surface-subtle rounded-[var(--radius-sm)] border border-border-hairline transition-colors cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-5 space-y-5">
            {/* 2. Lịch sử ghi danh (ngắn gọn, có thể collapse) */}
            <div className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50/40">
              <button
                type="button"
                onClick={() => setIsHistoryCollapsed(!isHistoryCollapsed)}
                className="w-full px-4 py-2.5 flex items-center justify-between text-left hover:bg-slate-100/70 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2">
                  <Clock className="w-3.5 h-3.5 text-slate-500" />
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Lịch sử ghi danh ({attempts.length} lần)
                  </span>
                </div>
                <div className="flex items-center gap-1.5 text-xs text-slate-500">
                  <span>{isHistoryCollapsed ? 'Xem chi tiết' : 'Thu gọn'}</span>
                  {isHistoryCollapsed ? (
                    <ChevronDown className="w-4 h-4 text-slate-400" />
                  ) : (
                    <ChevronUp className="w-4 h-4 text-slate-400" />
                  )}
                </div>
              </button>

              {!isHistoryCollapsed && (
                <div className="p-3.5 border-t border-slate-200 bg-white text-xs">
                  {attempts.length === 0 ? (
                    <p className="text-xs text-slate-500 italic py-1">
                      Chưa từng ghi danh
                    </p>
                  ) : (
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-medium">
                        <tr>
                          <th className="py-1.5 px-3">Học kỳ</th>
                          <th className="py-1.5 px-3">Mã môn</th>
                          <th className="py-1.5 px-3">Tên môn học</th>
                          <th className="py-1.5 px-3">Phân loại</th>
                          <th className="py-1.5 px-3 text-right">Điểm</th>
                          <th className="py-1.5 px-3 text-right">Kết quả</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {attempts.map((att, i) => (
                          <tr key={i} className="hover:bg-slate-50/50">
                            <td className="py-1.5 px-3 font-mono">{formatSemester(att.subject_semester) || '--'}</td>
                            <td className="py-1.5 px-3 font-mono font-bold text-slate-900">{att.unit_code}</td>
                            <td className="py-1.5 px-3 font-medium text-slate-700">{att.unit_name}</td>
                            <td className="py-1.5 px-3 text-slate-600">{att.category}</td>
                            <td className="py-1.5 px-3 text-right font-mono font-bold text-slate-900">{att.mark || '--'}</td>
                            <td className="py-1.5 px-3 text-right font-semibold">
                              <span
                                className={
                                  att.status === 'Pass' || att.status === 'Transfer'
                                    ? 'text-emerald-700'
                                    : att.status === 'Studying'
                                    ? 'text-sky-700'
                                    : att.status === 'Fail'
                                    ? 'text-rose-700'
                                    : 'text-slate-500'
                                }
                              >
                                {att.status}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              )}
            </div>

            {/* 3. Gợi ý môn Elective đủ điều kiện (phần chính – chiếm phần lớn panel) */}
            <div className="bg-surface rounded-[var(--radius-xl)] border border-status-elective-border shadow-(--shadow-card) p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border-hairline pb-3">
                <div className="space-y-0.5">
                  <h3 className="text-sm font-bold text-ink-primary flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-status-elective" />
                    <span>
                      Gợi ý môn Elective đủ điều kiện — kỳ{' '}
                      <strong className="text-status-elective font-mono">
                        {formatSemester(electiveResult?.termLabel || slotSemester || 'Fall2026')}
                      </strong>
                    </span>
                  </h3>
                  <p className="text-xs text-ink-muted">
                    Bao gồm môn theo sequence mapping (mốc intake ≤{' '}
                    <strong className="font-mono text-ink-primary">{formatSemester(electiveResult?.intakeLatestUsed)}</strong>
                    ) &amp; môn ngoài lộ trình / Added · Đủ tiên quyết (Studying = tính như Pass) · Không trùng môn đã hoàn thành.
                  </p>
                </div>

                {/* Actions Toolbar */}
                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleCopyCodes}
                    disabled={!electiveResult || electiveResult.items.length === 0}
                    title="Sao chép danh sách mã môn đủ điều kiện"
                  >
                    {copiedSuccess ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-status-completed" />
                        <span className="text-status-completed">Đã chép!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy mã môn</span>
                      </>
                    )}
                  </Button>

                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={handleExportCsv}
                    disabled={!electiveResult || electiveResult.items.length === 0}
                    className="bg-status-elective! hover:bg-purple-800!"
                    title="Xuất file CSV danh sách môn gợi ý"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Xuất CSV</span>
                  </Button>
                </div>
              </div>

              {/* 4. Controls: Search & Toggle Cross-major */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div className="relative flex-1 max-w-sm">
                  <input
                    type="text"
                    placeholder="Tìm nhanh mã môn, tên môn, ngành..."
                    aria-label="Tìm nhanh mã môn, tên môn, ngành"
                    value={electiveSearch}
                    onChange={(e) => setElectiveSearch(e.target.value)}
                    className="w-full text-xs bg-surface-subtle border border-border-hairline rounded-[var(--radius-sm)] pl-8 pr-7 py-2 text-ink-primary placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-status-elective/30"
                  />
                  <Search className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-2.5" />
                  {electiveSearch && (
                    <button
                      type="button"
                      onClick={() => setElectiveSearch('')}
                      aria-label="Xóa tìm kiếm"
                      title="Xóa tìm kiếm"
                      className="absolute right-2 top-2.5 text-ink-muted hover:text-ink-primary cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <label className="inline-flex items-center gap-2 cursor-pointer bg-status-elective-bg hover:bg-purple-100/70 border border-status-elective-border px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-semibold text-status-elective transition-colors select-none">
                  <input
                    type="checkbox"
                    checked={allowCrossMajor}
                    onChange={(e) => setAllowCrossMajor(e.target.checked)}
                    className="rounded text-status-elective focus:ring-status-elective w-4 h-4 cursor-pointer"
                  />
                  <span>Cho phép liên ngành (Cross-major)</span>
                </label>
              </div>

              {/* Comprehensive Scrollable Table of Electives */}
              <div className="border border-border-hairline rounded-[var(--radius-lg)] overflow-hidden max-h-[55vh] min-h-[220px] overflow-y-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="bg-surface-subtle border-b border-border-hairline text-ink-secondary font-bold sticky top-0 z-10">
                    <tr>
                      <th className="py-2.5 px-3 text-center w-12">STT</th>
                      <th className="py-2.5 px-3 w-28">Mã</th>
                      <th className="py-2.5 px-3 min-w-[200px]">Tên</th>
                      <th className="py-2.5 px-3 text-center w-16">CPS</th>
                      <th className="py-2.5 px-3 min-w-[150px]">Nguồn ngành/pathway</th>
                      <th className="py-2.5 px-3 min-w-[160px]">Tiên quyết rút gọn</th>
                      <th className="py-2.5 px-3 min-w-[150px]">Ghi chú</th>
                      <th className="py-2.5 px-3 text-center w-24">Hành động</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-hairline">
                    {!electiveResult || electiveResult.items.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-12 text-center text-ink-muted italic">
                          Không có môn nào đủ điều kiện mở trong kỳ này (theo mốc cắt intake ≤ {formatSemester(electiveResult?.intakeLatestUsed)}).
                        </td>
                      </tr>
                    ) : (
                      electiveResult.items.map((item, idx) => (
                        <tr
                          key={item.code}
                          className="hover:bg-status-elective-bg/50 transition-colors"
                        >
                          <td className="py-2.5 px-3 text-center text-ink-muted font-mono">
                            {idx + 1}
                          </td>
                          <td className="py-2.5 px-3 font-mono font-bold text-ink-primary">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <button
                                type="button"
                                onClick={() => onNavigateToCourse?.(item.code)}
                                className="text-brand-red hover:text-brand-red-hover hover:underline cursor-pointer"
                                title="Bấm để xem chi tiết & điều kiện tiên quyết của môn này"
                              >
                                {item.code}
                              </button>
                              {item.isAdded && (
                                <StatusBadge variant="warning">Added</StatusBadge>
                              )}
                              {!item.isAdded && item.isOffSequence && (
                                <StatusBadge variant="warning">Ngoài lộ trình</StatusBadge>
                              )}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 font-medium text-ink-primary">
                            {item.name}
                          </td>
                          <td className="py-2.5 px-3 text-center font-mono font-semibold text-ink-secondary">
                            {item.cps}
                          </td>
                          <td className="py-2.5 px-3 text-ink-secondary">
                            <span className="bg-surface-subtle px-2 py-0.5 rounded-[var(--radius-sm)] text-[11px] font-mono text-ink-secondary border border-border-hairline">
                              {item.sourceSheet}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 font-mono text-[11px] text-ink-secondary">
                            {item.requisites || 'None'}
                          </td>
                          <td className="py-2.5 px-3">
                            <StatusBadge
                              variant={
                                item.isStudying
                                  ? 'studying'
                                  : item.isSameFaculty
                                  ? 'completed'
                                  : 'elective'
                              }
                            >
                              {item.statusNote}
                            </StatusBadge>
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <button
                              type="button"
                              onClick={() => onNavigateToCourse?.(item.code)}
                              className="text-[11px] text-status-elective hover:underline font-semibold cursor-pointer"
                            >
                              Xem môn →
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between text-xs text-ink-muted pt-1 gap-2">
                <span>
                  Tổng số môn đủ điều kiện: <strong className="text-ink-primary font-bold font-mono">{electiveResult?.items.length || 0}</strong> môn
                  (Ưu tiên đúng ngành trước, liên ngành sau)
                </span>
                <span>💡 Click vào mã môn hoặc &ldquo;Xem môn&rdquo; để kiểm tra đề cương &amp; tiên quyết</span>
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="p-4 border-t border-border-hairline bg-surface-subtle/60 flex items-center justify-between">
            <span className="text-xs text-ink-muted">
              Swinburne Vietnam Academic Affairs · Bảng gợi ý tự chọn 9 kỳ
            </span>
            <Button variant="outline" size="sm" onClick={onClose}>
              Đóng
            </Button>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // VIEW 2: STANDARD COURSE DETAILS DRAWER (FOR CORE / MAJOR / OJT)
  // =========================================================================
  return (
    <DrawerShell
      isOpen={true}
      onClose={onClose}
      maxWidthClass="max-w-2xl lg:max-w-3xl"
      ariaLabel={`Chi tiết môn ${cleanCode}`}
    >
      {/* Drawer Header */}
      <div className="p-5 border-b border-border-hairline bg-surface-subtle/60 flex items-start justify-between gap-4 shrink-0">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-base font-bold text-ink-primary px-2.5 py-0.5 bg-surface border border-border-hairline rounded-[var(--radius-sm)] shadow-(--shadow-card)">
              {cleanCode}
            </span>

            <StatusBadge variant="neutral">
              {isExempted
                ? exemption?.isXM
                  ? 'Elective (Exemption)'
                  : 'Miễn môn (Exemption)'
                : isOjt
                ? catalogCourse?.type || 'OJT'
                : catalogCourse?.type || 'Core'}
            </StatusBadge>

            {courseLevel && (
              <StatusBadge variant="ne" mono>
                Level {courseLevel}
              </StatusBadge>
            )}
          </div>

          <h2 className="text-base font-bold text-ink-primary mt-2 leading-snug">
            {exemption?.subject_name ||
              catalogCourse?.name ||
              (isOjt
                ? ojtConfig?.name || 'Thực tập doanh nghiệp (OJT)'
                : attempts[0]?.unit_name || (cleanCode.startsWith('XM') ? 'Miễn tín chỉ tự chọn (Elective)' : 'Chi tiết môn học'))}
          </h2>

          <div className="flex flex-wrap items-center gap-3 text-xs text-ink-muted mt-1 font-mono">
            <span className="font-semibold text-ink-secondary">
              {exemption
                ? `${exemption.number_credit} CPS`
                : isOjt
                ? '25 CPS'
                : catalogCourse?.cps
                ? `${catalogCourse.cps} CPS`
                : '12.5 CPS'}
            </span>
            <span aria-hidden="true">·</span>
            <span>Khoa: {catalogCourse?.faculty || ojtConfig?.faculty || 'CS'}</span>
            {slotSemester && (
              <>
                <span aria-hidden="true">·</span>
                <span>Kỳ lộ trình: <strong className="text-ink-primary">{formatSemester(slotSemester)}</strong></span>
              </>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng"
          title="Đóng (hoặc bấm ra ngoài)"
          className="p-1.5 text-ink-muted hover:text-ink-primary bg-surface hover:bg-surface-subtle rounded-[var(--radius-sm)] border border-border-hairline transition-colors cursor-pointer shrink-0"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {/* Exemption Detailed Information Panel */}
          {exemption && (
            <div className="bg-gradient-to-br from-teal-50/90 via-white to-emerald-50/50 rounded-xl p-4 border border-teal-200 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-teal-600" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-teal-900">
                    Nguồn công nhận miễn môn (Exemption)
                  </h3>
                </div>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-teal-100 text-teal-800 border border-teal-300">
                  {exemption.isXM ? 'Miễn Elective (XM)' : 'Miễn môn học'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-white/80 p-3.5 rounded-lg border border-teal-100/80">
                <div>
                  <span className="text-slate-500 block text-[11px]">Kỳ ghi nhận:</span>
                  <span className="font-semibold text-slate-900">
                    {formatSemester(`${exemption.semester} ${exemption.year}`)} {exemption.half ? `(${exemption.half})` : ''}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[11px]">Tín chỉ công nhận (Credit):</span>
                  <span className="font-mono font-bold text-teal-800">
                    {exemption.number_credit} CPS {exemption.number_credit === 0 ? '(0 tín chỉ - hoàn thành nghĩa vụ)' : ''}
                  </span>
                </div>
                <div className="sm:col-span-2">
                  <span className="text-slate-500 block text-[11px]">Lý do / Căn cứ miễn (Note):</span>
                  <span className="font-medium text-slate-800 bg-slate-50 p-2 rounded border border-slate-200 block">
                    {exemption.note || 'Không có ghi chú chi tiết'}
                  </span>
                </div>
                {exemption.subject_name && (
                  <div className="sm:col-span-2">
                    <span className="text-slate-500 block text-[11px]">Tên môn trong quyết định:</span>
                    <span className="font-medium text-slate-800">{exemption.subject_name}</span>
                  </div>
                )}
                <div>
                  <span className="text-slate-500 block text-[11px]">Sinh viên / User:</span>
                  <span className="font-mono text-slate-700">{exemption.student_code} ({exemption.user})</span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[11px]">Hiệu lực đào tạo:</span>
                  <span className="text-teal-900 font-medium">
                    {exemption.isXM ? 'Cộng CPS Elective, thỏa mãn slot tự chọn' : 'Hoàn thành môn & thỏa mãn điều kiện tiên quyết'}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Current Student Status Section */}
          <div className="bg-slate-50/80 rounded-xl p-4 border border-slate-200">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
              Trạng thái của sinh viên {profile.student.student_code}
            </h3>
            <div className="flex items-center justify-between">
              {statusBadge}
              <div className="text-right">
                <span className="text-xs text-slate-500 block">Điểm số:</span>
                <span className="font-mono text-base font-bold text-slate-900">
                  {attempts.length > 0 && attempts[attempts.length - 1]?.mark && String(attempts[attempts.length - 1]?.mark).trim() !== ''
                    ? attempts[attempts.length - 1]?.mark
                    : isExempted
                    ? 'Miễn (Exempt)'
                    : '--'}
                </span>
              </div>
            </div>
          </div>

          {/* Prerequisite & Eligibility Evaluation */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-slate-600" />
                <span>Đánh giá điều kiện tiên quyết</span>
              </h3>
              <span className="text-[11px] text-slate-500 font-mono">
                CPS hiện có: {profile.totalEarnedCPS.toFixed(1)}
                {profile.totalStudyingCPS > 0 && ` (+${profile.totalStudyingCPS.toFixed(1)} đang học = ${(profile.totalEarnedCPS + profile.totalStudyingCPS).toFixed(1)} CPS)`}
              </span>
            </div>

            {/* Level CPS Breakdown when course has Level-CPS criterion */}
            {evaluation.levelEarnedCPS &&
              evaluation.criteria.some((c) => c.type === 'LEVEL_CPS') && (
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono bg-surface-subtle/80 border border-border-hairline rounded-[var(--radius-md)] px-3 py-2 text-ink-secondary">
                  <span className="font-sans font-semibold text-ink-primary">CPS theo Level (Pass + Studying):</span>
                  {[1, 2, 3].map((lvl) => {
                    const e = evaluation.levelEarnedCPS?.[lvl] || 0;
                    const s = evaluation.levelStudyingCPS?.[lvl] || 0;
                    const eff = e + s;
                    return (
                      <span
                        key={lvl}
                        className="px-2 py-0.5 rounded bg-surface border border-border-hairline"
                      >
                        Lv.{lvl}: <strong className="text-ink-primary">{eff}</strong>
                        {s > 0 ? ` (${e}+${s})` : ''}
                      </span>
                    );
                  })}
                </div>
              )}

            {/* Overall Verdict Banner */}
            {isExempted ? (
              <div className="p-3.5 bg-teal-50 border border-teal-200 rounded-xl flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-teal-600 shrink-0 mt-0.5" />
                <div>
                  <h4 className="text-xs font-bold text-teal-900">
                    {exemption?.isXM ? 'ĐÃ ĐƯỢC MIỄN TÍN CHỈ ELECTIVE (XM)' : 'ĐÃ ĐƯỢC CÔNG NHẬN MIỄN HỌC PHẦN'}
                  </h4>
                  <p className="text-xs text-teal-700 mt-0.5">
                    Môn học được công nhận theo quyết định miễn môn ({exemption?.note || 'Quyết định miễn'}).
                    {exemption && exemption.number_credit > 0
                      ? ` Được cộng ${exemption.number_credit} CPS vào tiến độ tích lũy.`
                      : ' Hoàn thành nghĩa vụ môn học (0 CPS).'}
                    {!exemption?.isXM && ' Tự động thỏa mãn điều kiện tiên quyết cho các môn học tiếp theo.'}
                  </p>
                </div>
              </div>
            ) : isCompleted ? (
              <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <h4 className="text-xs font-bold text-emerald-900">ĐÃ HOÀN THÀNH MÔN HỌC</h4>
                  <p className="text-xs text-emerald-700 mt-0.5">
                    Sinh viên đã vượt qua môn học này và được tính tích lũy vào chương trình đào tạo.
                  </p>
                </div>
              </div>
            ) : isStudying ? (
              <div className="p-3.5 bg-status-studying-bg border border-status-studying-border rounded-[var(--radius-lg)] flex items-start gap-3">
                <RotateCw className="w-5 h-5 text-status-studying shrink-0 mt-0.5" />
                <div>
                  <h4 className="text-xs font-bold text-status-studying">ĐANG THEO HỌC KỲ NÀY</h4>
                  <p className="text-xs text-ink-secondary mt-0.5">
                    Môn học đang diễn ra trong học kỳ hiện tại. Theo quy tắc, môn này được tính như sẽ Pass khi kiểm tra tiên quyết cho các môn kỳ sau.
                  </p>
                </div>
              </div>
            ) : evaluation.isEligible ? (
              <div className="p-3.5 bg-status-completed-bg border border-status-completed-border rounded-[var(--radius-lg)] flex items-start gap-3">
                <ShieldCheck className="w-5 h-5 text-status-completed shrink-0 mt-0.5" />
                <div>
                  <h4 className="text-xs font-bold text-status-completed">
                    ĐỦ ĐIỀU KIỆN ĐĂNG KÝ HỌC
                  </h4>
                  <p className="text-xs text-ink-secondary mt-0.5">
                    {evaluation.summaryMessage ||
                      'Sinh viên đã thỏa mãn toàn bộ yêu cầu môn tiên quyết và tích lũy tín chỉ cần thiết.'}
                  </p>
                </div>
              </div>
            ) : (
              <div className="p-3.5 bg-status-failed-bg border border-status-failed-border rounded-[var(--radius-lg)] flex items-start gap-3">
                <ShieldAlert className="w-5 h-5 text-status-failed shrink-0 mt-0.5" />
                <div>
                  <h4 className="text-xs font-bold text-status-failed">
                    CHƯA ĐỦ ĐIỀU KIỆN ĐĂNG KÝ
                  </h4>
                  <p className="text-xs text-ink-secondary mt-0.5">
                    {evaluation.summaryMessage ||
                      'Sinh viên còn thiếu môn tiên quyết hoặc chưa tích lũy đủ số tín chỉ CPS theo quy định.'}
                  </p>
                </div>
              </div>
            )}

            {/* Raw Requisite Formula */}
            <div className="p-3 bg-surface-subtle rounded-[var(--radius-md)] border border-border-hairline text-xs">
              <span className="text-ink-muted block text-[11px] font-medium mb-0.5">
                Quy định điều kiện gốc (Subj. List):
              </span>
              <code className="font-mono text-ink-primary font-semibold text-xs break-all">
                {rawRequisites}
              </code>
            </div>

            {/* Checklist of individual criteria */}
            {evaluation.criteria.length > 0 && (
              <div className="space-y-2 pt-1">
                <span className="text-xs font-semibold text-ink-secondary block">
                  Chi tiết từng tiêu chí:
                </span>
                {evaluation.criteria.map((item, idx) => {
                  const isAdvisory = item.type === 'ASSUMED_KNOWLEDGE';
                  const isBlockingRule = item.type === 'ANTIREQ' || item.type === 'EXCLUSION';

                  return (
                    <div
                      key={idx}
                      className={`p-3 rounded-[var(--radius-md)] border text-xs flex items-start justify-between gap-3 ${
                        isAdvisory
                          ? 'bg-sky-50/70 border-sky-200 text-ink-primary'
                          : item.isSatisfied
                          ? 'bg-surface border-border-hairline text-ink-primary'
                          : 'bg-status-failed-bg/60 border-status-failed-border text-ink-primary'
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        {isAdvisory ? (
                          <Info className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
                        ) : item.isSatisfied ? (
                          <CheckCircle2 className="w-4 h-4 text-status-completed shrink-0 mt-0.5" />
                        ) : (
                          <AlertCircle className="w-4 h-4 text-status-failed shrink-0 mt-0.5" />
                        )}
                        <div>
                          <p className="font-medium text-ink-primary">{item.label}</p>
                          <p className="text-[11px] text-ink-muted mt-0.5">
                            {isAdvisory ? 'Ghi chú:' : 'Trạng thái SV:'}{' '}
                            <strong className="text-ink-primary">{item.currentValue}</strong>
                            {item.statusNote && item.statusNote !== item.currentValue && ` · ${item.statusNote}`}
                          </p>
                        </div>
                      </div>

                      {isAdvisory ? (
                        <StatusBadge variant="studying">Không chặn</StatusBadge>
                      ) : isBlockingRule ? (
                        <StatusBadge variant={item.isSatisfied ? 'completed' : 'failed'}>
                          {item.isSatisfied
                            ? 'Không vướng'
                            : item.type === 'ANTIREQ'
                            ? 'Vướng Anti-req'
                            : 'Vướng Exclusion'}
                        </StatusBadge>
                      ) : (
                        <StatusBadge variant={item.isSatisfied ? 'completed' : 'failed'}>
                          {item.isSatisfied ? 'Đạt' : 'Chưa đạt'}
                        </StatusBadge>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Note on Studying rule */}
            <div className="p-3 bg-status-warning-bg/70 rounded-[var(--radius-md)] border border-status-warning-border text-[11px] text-status-warning">
              📌 <strong>Lưu ý học vụ:</strong> Môn học đang có trạng thái &ldquo;Studying&rdquo; được coi như sẽ Pass khi đánh giá điều kiện tiên quyết cho các môn kỳ tiếp theo.
            </div>
          </div>

          {/* Student's enrollment history with this course */}
          <div className="space-y-2 pt-2 border-t border-border-hairline">
            <h3 className="text-xs font-bold uppercase tracking-wider text-ink-primary">
              Lịch sử ghi danh môn này ({attempts.length} lần)
            </h3>
            {attempts.length === 0 ? (
              <p className="text-xs text-ink-muted italic">
                {isExempted
                  ? 'Sinh viên được công nhận theo quyết định miễn môn (Exemption), không phát sinh điểm số từng lần thi tại trường.'
                  : 'Sinh viên chưa từng ghi danh môn học này trong hệ thống.'}
              </p>
            ) : (
              <div className="border border-border-hairline rounded-[var(--radius-md)] overflow-hidden">
                <table className="w-full text-xs text-left">
                  <thead className="bg-surface-subtle border-b border-border-hairline text-ink-secondary font-medium">
                    <tr>
                      <th className="py-2 px-3">Học kỳ</th>
                      <th className="py-2 px-3">Phân loại</th>
                      <th className="py-2 px-3 text-right">Điểm</th>
                      <th className="py-2 px-3 text-right">Kết quả</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-hairline">
                    {attempts.map((att, i) => (
                      <tr key={i} className="hover:bg-surface-subtle/50">
                        <td className="py-2 px-3 font-mono font-medium text-ink-primary">
                          {formatSemester(att.subject_semester) || '--'}
                        </td>
                        <td className="py-2 px-3 text-ink-secondary">{att.category}</td>
                        <td className="py-2 px-3 text-right font-mono font-bold text-ink-primary">
                          {att.mark || '--'}
                        </td>
                        <td className="py-2 px-3 text-right">
                          <span
                            className={`font-semibold ${
                              att.status === 'Pass' || att.status === 'Transfer'
                                ? 'text-status-completed'
                                : att.status === 'Studying'
                                ? 'text-status-studying'
                                : att.status === 'Fail'
                                ? 'text-status-failed'
                                : 'text-ink-muted'
                            }`}
                          >
                            {att.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Drawer Footer */}
        <div className="p-4 border-t border-border-hairline bg-surface-subtle/60 flex items-center justify-between shrink-0">
          <span className="text-xs text-ink-muted">
            Swinburne Vietnam Academic Affairs · Lộ trình đào tạo 9 kỳ
          </span>
          <Button variant="outline" size="sm" onClick={onClose}>
            Đóng
          </Button>
        </div>
    </DrawerShell>
  );
};
