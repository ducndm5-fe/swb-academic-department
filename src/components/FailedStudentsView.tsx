import React, { useState, useMemo } from 'react';
import {
  AlertTriangle,
  AlertCircle,
  CheckCircle2,
  RotateCw,
  Search,
  Download,
  Calendar,
  Users,
  BookOpen,
  ArrowRight,
  TrendingUp,
  Sparkles,
  Layers,
  ChevronRight,
  ListFilter,
  FileSpreadsheet,
} from 'lucide-react';
import {
  Student,
  DatasetState,
  FailedCourseRecord,
} from '../types';
import {
  buildFailedCourseRecords,
  getUniqueSemesters,
  exportFailedRecordsToExcel,
  exportFailedRecordsToCSV,
} from '../utils/failedCourses';
import { formatSemester } from '../utils/formatSemester';
import { getStatusLabel, isWaitingForConditions } from '../utils/mappingRules';
import { Button, StatusBadge } from './ui';

interface FailedStudentsViewProps {
  dataset: DatasetState;
  onSelectStudent: (student: Student) => void;
  onSelectCourse: (courseCode: string) => void;
  onSwitchToPathway: () => void;
}

export const FailedStudentsView: React.FC<FailedStudentsViewProps> = ({
  dataset,
  onSelectStudent,
  onSelectCourse,
  onSwitchToPathway,
}) => {
  // Available semesters extracted from actual data
  const availableSemesters = useMemo(() => {
    return getUniqueSemesters(dataset.allTranscripts, dataset.preTermFails);
  }, [dataset.allTranscripts, dataset.preTermFails]);

  // Current semester reference: default to newest semester in data (e.g. Fall2026)
  const defaultSemester = useMemo(() => {
    if (availableSemesters.includes('Fall2026')) return 'Fall2026';
    return availableSemesters[0] || 'Fall2026';
  }, [availableSemesters]);

  const [currentSemester, setCurrentSemester] = useState<string>(defaultSemester);

  // Filters state
  const [failSemesterFilter, setFailSemesterFilter] = useState<string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | 'CORE' | 'MAJOR' | 'ELECTIVE' | 'GC'>('ALL');
  const [majorFilter, setMajorFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'CURRENTLY_STUDYING' | 'PASSED_LATER'>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [onlyEnrolled, setOnlyEnrolled] = useState<boolean>(true); // default true: filter out Graduated / Dropped out
  const [includeWaitingConditions, setIncludeWaitingConditions] = useState<boolean>(false); // default false: exclude Waiting for conditions
  const [onlyCoreAndMajorPending, setOnlyCoreAndMajorPending] = useState<boolean>(false);

  // View mode: 'list' (each row is 1 fail) vs 'grouped' (grouped by course code)
  const [viewMode, setViewMode] = useState<'list' | 'grouped'>('list');

  // Build raw records based on current semester reference
  const allFailedRecords = useMemo(() => {
    return buildFailedCourseRecords(
      dataset.allTranscripts,
      dataset.studentMap,
      dataset.transcriptsByStudent,
      dataset.courseCatalog,
      dataset.sequenceSheets,
      dataset.openCourses,
      dataset.preTermFails,
      currentSemester,
      dataset.exemptionsByStudent
    );
  }, [
    dataset.allTranscripts,
    dataset.studentMap,
    dataset.transcriptsByStudent,
    dataset.courseCatalog,
    dataset.sequenceSheets,
    dataset.openCourses,
    dataset.preTermFails,
    currentSemester,
    dataset.exemptionsByStudent,
  ]);

  // Extract unique majors for filter
  const uniqueMajors = useMemo(() => {
    const set = new Set<string>();
    dataset.students.forEach((s) => {
      if (s.major_intake) set.add(s.major_intake);
      else if (s.course_intake) set.add(s.course_intake);
    });
    return Array.from(set).sort();
  }, [dataset.students]);

  // Base enrollment scope (exclude Graduated/DO & Waiting for conditions when toggled off)
  const baseScopeRecords = useMemo(() => {
    return allFailedRecords.filter((r) => {
      if (onlyEnrolled) {
        const st = (r.studentStatus || '').trim().toLowerCase();
        if (
          st.includes('graduated') ||
          st === 'do' ||
          st.startsWith('do ') ||
          st.startsWith('do-') ||
          st.includes('dropped out')
        ) {
          return false;
        }
      }
      if (!includeWaitingConditions && isWaitingForConditions(r.studentStatus)) {
        return false;
      }
      return true;
    });
  }, [allFailedRecords, onlyEnrolled, includeWaitingConditions]);

  // Filter records
  const filteredRecords = useMemo(() => {
    return baseScopeRecords.filter((r) => {
      // 1. Fail semester filter
      if (failSemesterFilter !== 'ALL') {
        if (r.failSemester.toLowerCase() !== failSemesterFilter.toLowerCase()) {
          return false;
        }
      }

      // 2. Category filter
      if (categoryFilter !== 'ALL') {
        const cat = (r.category || '').toUpperCase();
        if (categoryFilter === 'GC') {
          if (cat !== 'GC' && !r.courseCode.startsWith('GC') && !r.courseCode.startsWith('VOV')) {
            return false;
          }
        } else if (!cat.includes(categoryFilter)) {
          return false;
        }
      }

      // 3. Major filter
      if (majorFilter !== 'ALL') {
        if (!r.major.toLowerCase().includes(majorFilter.toLowerCase())) {
          return false;
        }
      }

      // 4. Retake status filter
      if (statusFilter !== 'ALL') {
        if (r.retakeStatus !== statusFilter) {
          return false;
        }
      }

      // 5. Only CORE / MAJOR pending retake
      if (onlyCoreAndMajorPending) {
        if (r.retakeStatus !== 'PENDING') return false;
        const cat = (r.category || '').toUpperCase();
        if (!cat.includes('CORE') && !cat.includes('MAJOR')) {
          return false;
        }
      }

      // 6. Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchName = r.fullName.toLowerCase().includes(q);
        const matchCode = r.studentCode.toLowerCase().includes(q);
        const matchCourse = r.courseCode.toLowerCase().includes(q);
        const matchCourseName = r.courseName.toLowerCase().includes(q);
        const matchLogin = r.login.toLowerCase().includes(q);
        return matchName || matchCode || matchCourse || matchCourseName || matchLogin;
      }

      return true;
    });
  }, [
    baseScopeRecords,
    failSemesterFilter,
    categoryFilter,
    majorFilter,
    statusFilter,
    onlyCoreAndMajorPending,
    searchQuery,
  ]);

  // Aggregate stats
  const stats = useMemo(() => {
    const totalFails = filteredRecords.length;
    const uniqueStudents = new Set(filteredRecords.map((r) => r.studentCode)).size;
    const uniqueCourses = new Set(filteredRecords.map((r) => r.courseCode)).size;

    let pendingCount = 0;
    let studyingCount = 0;
    let passedCount = 0;

    const courseCounts = new Map<string, { code: string; name: string; count: number; pendingCount: number }>();

    filteredRecords.forEach((r) => {
      if (r.retakeStatus === 'PENDING') pendingCount++;
      else if (r.retakeStatus === 'CURRENTLY_STUDYING') studyingCount++;
      else if (r.retakeStatus === 'PASSED_LATER') passedCount++;

      if (!courseCounts.has(r.courseCode)) {
        courseCounts.set(r.courseCode, {
          code: r.courseCode,
          name: r.courseName,
          count: 0,
          pendingCount: 0,
        });
      }
      const item = courseCounts.get(r.courseCode)!;
      item.count++;
      if (r.retakeStatus === 'PENDING') item.pendingCount++;
    });

    // Top 5 most failed courses
    const topCourses = Array.from(courseCounts.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    return {
      totalFails,
      uniqueStudents,
      uniqueCourses,
      pendingCount,
      studyingCount,
      passedCount,
      topCourses,
    };
  }, [filteredRecords]);

  // Grouped by course data for 'grouped' view
  const groupedCourses = useMemo(() => {
    const map = new Map<string, {
      courseCode: string;
      courseName: string;
      category: string;
      upcomingTerm: string;
      isCurrentlyOpen: boolean;
      totalRecords: FailedCourseRecord[];
      pendingStudents: FailedCourseRecord[];
      studyingStudents: FailedCourseRecord[];
      passedStudents: FailedCourseRecord[];
    }>();

    filteredRecords.forEach((r) => {
      if (!map.has(r.courseCode)) {
        map.set(r.courseCode, {
          courseCode: r.courseCode,
          courseName: r.courseName,
          category: r.category,
          upcomingTerm: r.upcomingTerm,
          isCurrentlyOpen: r.isCurrentlyOpen,
          totalRecords: [],
          pendingStudents: [],
          studyingStudents: [],
          passedStudents: [],
        });
      }
      const group = map.get(r.courseCode)!;
      group.totalRecords.push(r);
      if (r.retakeStatus === 'PENDING') group.pendingStudents.push(r);
      else if (r.retakeStatus === 'CURRENTLY_STUDYING') group.studyingStudents.push(r);
      else if (r.retakeStatus === 'PASSED_LATER') group.passedStudents.push(r);
    });

    return Array.from(map.values()).sort((a, b) => b.pendingStudents.length - a.pendingStudents.length);
  }, [filteredRecords]);

  // Handle jump to student
  const handleStudentClick = (studentCode: string) => {
    const student = dataset.studentMap.get(studentCode.toUpperCase());
    if (student) {
      onSelectStudent(student);
      onSwitchToPathway();
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. Header & Filters Card */}
      <div className="bg-surface rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card) p-5 space-y-4">
        {/* Title row & Reference Semester */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-border-hairline">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="p-2 bg-status-failed-bg text-status-failed rounded-[var(--radius-md)] border border-status-failed-border">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-lg font-bold text-ink-primary tracking-tight">
                  Theo dõi Sinh viên Fail môn &amp; Lịch mở học lại
                </h1>
                <p className="text-xs text-ink-muted mt-0.5">
                  Tổng hợp học phần không đạt, tự động tính mốc mở môn tiếp theo từ sequence mapping và kiểm tra điều kiện tiên quyết.
                </p>
              </div>
            </div>
          </div>

          {/* Right Action: Current Reference Term & Export buttons */}
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Kỳ hiện tại (Reference Semester) */}
            <div className="flex items-center gap-1.5 bg-surface-subtle px-3 py-1.5 rounded-[var(--radius-md)] border border-border-hairline text-xs">
              <Calendar className="w-3.5 h-3.5 text-ink-secondary" />
              <label htmlFor="ref-semester-select" className="text-ink-secondary font-medium">Kỳ hiện tại:</label>
              <select
                id="ref-semester-select"
                value={currentSemester}
                onChange={(e) => setCurrentSemester(e.target.value)}
                className="font-mono font-bold text-ink-primary bg-transparent border-0 focus:ring-0 focus:outline-none cursor-pointer pr-2"
                title="Chọn kỳ làm mốc để tính kỳ mở gần nhất sắp tới (> kỳ này)"
              >
                {availableSemesters.map((sem) => (
                  <option key={sem} value={sem}>
                    {formatSemester(sem)}
                  </option>
                ))}
              </select>
            </div>

            {/* Export Buttons */}
            <button
              type="button"
              onClick={() => exportFailedRecordsToExcel(filteredRecords, currentSemester)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-status-completed hover:opacity-95 text-white text-xs font-semibold rounded-[var(--radius-md)] shadow-(--shadow-card) transition-opacity cursor-pointer"
              title="Xuất file Excel (.xlsx) với danh sách đang lọc"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Xuất Excel</span>
            </button>

            <Button
              variant="outline"
              size="md"
              onClick={() => exportFailedRecordsToCSV(filteredRecords, currentSemester)}
              title="Xuất file CSV"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </Button>
          </div>
        </div>

        {/* Filter controls row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          {/* Quick Search */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm SV, mã SV, mã môn..."
              aria-label="Tìm sinh viên, mã sinh viên hoặc mã môn"
              className="w-full pl-9 pr-3 py-2 text-xs bg-surface text-ink-primary border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-brand-red/25 focus:border-brand-red"
            />
          </div>

          {/* Lọc theo Kỳ fail */}
          <div>
            <select
              value={failSemesterFilter}
              onChange={(e) => setFailSemesterFilter(e.target.value)}
              aria-label="Lọc theo kỳ fail"
              className="w-full px-3 py-2 text-xs bg-surface text-ink-primary border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-brand-red/25 focus:border-brand-red cursor-pointer"
            >
              <option value="ALL">Kỳ fail: Tất cả các kỳ ({availableSemesters.length} kỳ)</option>
              {availableSemesters.map((s) => (
                <option key={s} value={s}>
                  Kỳ fail: {formatSemester(s)}
                </option>
              ))}
            </select>
          </div>

          {/* Category filter */}
          <div>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as any)}
              aria-label="Lọc theo phân loại học phần"
              className="w-full px-3 py-2 text-xs bg-surface text-ink-primary border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-brand-red/25 focus:border-brand-red cursor-pointer"
            >
              <option value="ALL">Phân loại: Tất cả (Core, Major, Elective, GC)</option>
              <option value="CORE">Chỉ môn Core</option>
              <option value="MAJOR">Chỉ môn Major</option>
              <option value="ELECTIVE">Chỉ môn Elective (Tự chọn)</option>
              <option value="GC">Môn GC / Vovinam</option>
            </select>
          </div>

          {/* Major filter */}
          <div>
            <select
              value={majorFilter}
              onChange={(e) => setMajorFilter(e.target.value)}
              aria-label="Lọc theo ngành học"
              className="w-full px-3 py-2 text-xs bg-surface text-ink-primary border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-brand-red/25 focus:border-brand-red cursor-pointer"
            >
              <option value="ALL">Ngành: Tất cả các ngành</option>
              {uniqueMajors.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Quick status tabs & Checkboxes row */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs">
          {/* Status buttons */}
          <div className="flex flex-wrap items-center gap-1 p-1 bg-surface-subtle rounded-[var(--radius-md)]">
            <button
              type="button"
              onClick={() => setStatusFilter('ALL')}
              className={`px-3 py-1 rounded-[var(--radius-sm)] transition-colors font-medium ${
                statusFilter === 'ALL'
                  ? 'bg-surface text-ink-primary font-semibold shadow-(--shadow-card)'
                  : 'text-ink-secondary hover:text-ink-primary'
              }`}
            >
              Tất cả ({baseScopeRecords.length})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('PENDING')}
              className={`px-3 py-1 rounded-[var(--radius-sm)] transition-colors font-medium flex items-center gap-1.5 ${
                statusFilter === 'PENDING'
                  ? 'bg-surface text-status-failed font-semibold shadow-(--shadow-card)'
                  : 'text-ink-secondary hover:text-status-failed'
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-status-failed" />
              <span>Chưa hoàn thành ({baseScopeRecords.filter((r) => r.retakeStatus === 'PENDING').length})</span>
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('CURRENTLY_STUDYING')}
              className={`px-3 py-1 rounded-[var(--radius-sm)] transition-colors font-medium flex items-center gap-1.5 ${
                statusFilter === 'CURRENTLY_STUDYING'
                  ? 'bg-surface text-status-studying font-semibold shadow-(--shadow-card)'
                  : 'text-ink-secondary hover:text-status-studying'
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-status-studying" />
              <span>Đang học lại ({baseScopeRecords.filter((r) => r.retakeStatus === 'CURRENTLY_STUDYING').length})</span>
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('PASSED_LATER')}
              className={`px-3 py-1 rounded-[var(--radius-sm)] transition-colors font-medium flex items-center gap-1.5 ${
                statusFilter === 'PASSED_LATER'
                  ? 'bg-surface text-status-completed font-semibold shadow-(--shadow-card)'
                  : 'text-ink-secondary hover:text-status-completed'
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-status-completed" />
              <span>Đã Pass lại ({baseScopeRecords.filter((r) => r.retakeStatus === 'PASSED_LATER').length})</span>
            </button>
          </div>

          {/* Toggle Switches */}
          <div className="flex flex-wrap items-center gap-4 text-ink-secondary">
            <label className="inline-flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={onlyEnrolled}
                onChange={(e) => setOnlyEnrolled(e.target.checked)}
                className="w-4 h-4 accent-brand-red rounded-[var(--radius-sm)] border-border-hairline focus:ring-brand-red/30"
              />
              <span className="text-xs font-medium">Chỉ SV còn theo học (bỏ Graduated / DO)</span>
            </label>

            <label className="inline-flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeWaitingConditions}
                onChange={(e) => setIncludeWaitingConditions(e.target.checked)}
                className="w-4 h-4 accent-brand-red rounded-[var(--radius-sm)] border-border-hairline focus:ring-brand-red/30"
              />
              <span className="text-xs font-medium">Bao gồm Waiting for conditions</span>
            </label>

            <label className="inline-flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={onlyCoreAndMajorPending}
                onChange={(e) => setOnlyCoreAndMajorPending(e.target.checked)}
                className="w-4 h-4 accent-brand-red rounded-[var(--radius-sm)] border-border-hairline focus:ring-brand-red/30"
              />
              <span className="text-xs font-medium text-status-warning">
                Chỉ CORE/MAJOR chưa Pass lại (Ưu tiên cảnh báo)
              </span>
            </label>
          </div>
        </div>
      </div>

      {/* 2. Top Summary Metric Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
        {/* Card 1: Tổng lượt fail */}
        <div className="bg-surface p-4 rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card) flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs text-ink-muted mb-1">
            <span className="font-medium">Tổng số lượt fail</span>
            <AlertTriangle className="w-4 h-4 text-status-failed" />
          </div>
          <div>
            <span className="text-2xl font-bold text-ink-primary font-mono tabular-nums">
              {stats.totalFails}
            </span>
            <span className="text-xs text-ink-muted ml-1.5">lượt ghi nhận</span>
          </div>
          <p className="text-[11px] text-ink-muted mt-1">
            Theo bộ lọc đang chọn
          </p>
        </div>

        {/* Card 2: Sinh viên unique */}
        <div className="bg-surface p-4 rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card) flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs text-ink-muted mb-1">
            <span className="font-medium">Sinh viên bị fail</span>
            <Users className="w-4 h-4 text-status-ne" />
          </div>
          <div>
            <span className="text-2xl font-bold text-ink-primary font-mono tabular-nums">
              {stats.uniqueStudents}
            </span>
            <span className="text-xs text-status-ne ml-1.5 font-medium">sinh viên</span>
          </div>
          <p className="text-[11px] text-ink-muted mt-1">
            Số cá nhân cần theo dõi
          </p>
        </div>

        {/* Card 3: Môn học unique */}
        <div className="bg-surface p-4 rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card) flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs text-ink-muted mb-1">
            <span className="font-medium">Học phần có sinh viên fail</span>
            <BookOpen className="w-4 h-4 text-status-studying" />
          </div>
          <div>
            <span className="text-2xl font-bold text-ink-primary font-mono tabular-nums">
              {stats.uniqueCourses}
            </span>
            <span className="text-xs text-ink-muted ml-1.5">môn học</span>
          </div>
          <p className="text-[11px] text-ink-muted mt-1">
            Cần rà soát xếp lớp học lại
          </p>
        </div>

        {/* Card 4: Tỷ lệ xử lý retake */}
        <div className="bg-surface p-4 rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card) flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs text-ink-muted mb-1">
            <span className="font-medium">Tình trạng xử lý</span>
            <TrendingUp className="w-4 h-4 text-status-completed" />
          </div>
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="text-status-failed font-semibold flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-status-failed" />
                Chưa hoàn thành:
              </span>
              <strong className="font-mono tabular-nums text-status-failed">{stats.pendingCount}</strong>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-status-studying font-medium flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-status-studying" />
                Đang học lại:
              </span>
              <strong className="font-mono tabular-nums text-status-studying">{stats.studyingCount}</strong>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-status-completed font-medium flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-status-completed" />
                Đã Pass lại:
              </span>
              <strong className="font-mono tabular-nums text-status-completed">{stats.passedCount}</strong>
            </div>
          </div>
        </div>

        {/* Card 5: Top 5 môn fail nhiều nhất */}
        <div className="bg-surface p-4 rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card) flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs text-ink-muted mb-1">
            <span className="font-medium">Top môn fail nhiều</span>
            <Sparkles className="w-4 h-4 text-status-warning" />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {stats.topCourses.map((tc) => (
              <button
                key={tc.code}
                type="button"
                onClick={() => setSearchQuery(tc.code)}
                className="px-2 py-0.5 bg-surface-subtle hover:bg-slate-200/80 text-ink-primary border border-border-hairline rounded-[var(--radius-sm)] text-[11px] font-mono font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                title={`${tc.name}: ${tc.count} lượt fail (${tc.pendingCount} chưa pass)`}
              >
                <span>{tc.code}</span>
                <span className="text-[11px] bg-surface px-1 rounded-[var(--radius-sm)] text-status-failed font-bold border border-border-hairline tabular-nums">
                  {tc.count}
                </span>
              </button>
            ))}
            {stats.topCourses.length === 0 && (
              <span className="text-xs text-ink-muted">Không có dữ liệu</span>
            )}
          </div>
          <p className="text-[11px] text-ink-muted mt-1">
            Click mã môn để lọc nhanh
          </p>
        </div>
      </div>

      {/* 3. Main Data Container: View Mode Switcher + Table */}
      <div className="bg-surface rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card) overflow-hidden">
        {/* Table Top Toolbar */}
        <div className="p-4 sm:p-5 border-b border-border-hairline bg-surface-subtle/60 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-ink-primary tracking-tight flex items-center gap-2">
              <Users className="w-4 h-4 text-ink-secondary" />
              <span>Kết quả danh sách sinh viên fail môn</span>
            </h2>
            <p className="text-xs text-ink-muted mt-0.5">
              Hiển thị <strong className="text-ink-primary font-mono tabular-nums">{filteredRecords.length} lượt</strong> ·
              Mốc tính mở lại tương lai so với kỳ: <strong className="font-mono text-brand-red font-bold">{formatSemester(currentSemester)}</strong>
            </p>
          </div>

          {/* View Mode Toggle */}
          <div className="flex items-center gap-1 p-1 bg-surface-subtle border border-border-hairline rounded-[var(--radius-md)] text-xs font-semibold">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`px-3 py-1.5 rounded-[var(--radius-sm)] transition-colors flex items-center gap-1.5 ${
                viewMode === 'list'
                  ? 'bg-surface text-ink-primary shadow-(--shadow-card)'
                  : 'text-ink-secondary hover:text-ink-primary'
              }`}
            >
              <ListFilter className="w-3.5 h-3.5" />
              <span>Danh sách chi tiết</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('grouped')}
              className={`px-3 py-1.5 rounded-[var(--radius-sm)] transition-colors flex items-center gap-1.5 ${
                viewMode === 'grouped'
                  ? 'bg-surface text-ink-primary shadow-(--shadow-card)'
                  : 'text-ink-secondary hover:text-ink-primary'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Gom nhóm theo môn ({groupedCourses.length})</span>
            </button>
          </div>
        </div>

        {/* VIEW 1: Detailed List View */}
        {viewMode === 'list' && (
          <div className="overflow-x-auto max-h-[640px]">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 z-10 bg-surface-subtle text-ink-secondary uppercase text-[11px] tracking-wider font-semibold border-b border-border-hairline">
                <tr>
                  <th className="py-3 px-3.5">Sinh viên</th>
                  <th className="py-3 px-3">Status SV</th>
                  <th className="py-3 px-3">Ngành học</th>
                  <th className="py-3 px-3">Môn học</th>
                  <th className="py-3 px-2.5 text-center">Type</th>
                  <th className="py-3 px-2 text-center">Điểm</th>
                  <th className="py-3 px-2.5">Kỳ fail</th>
                  <th className="py-3 px-2 text-center">Lần ĐK</th>
                  <th className="py-3 px-3">Kỳ mở gần nhất</th>
                  <th className="py-3 px-3">Tình trạng học lại</th>
                  <th className="py-3 px-3">Đủ ĐK học lại?</th>
                  <th className="py-3 px-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-hairline/70">
                {filteredRecords.map((r) => {
                  const isPending = r.retakeStatus === 'PENDING';
                  const rowAlertBg = isPending
                    ? 'bg-status-failed-bg/35 hover:bg-status-failed-bg/60'
                    : 'hover:bg-surface-subtle/60';

                  return (
                    <tr key={r.id} className={`transition-colors ${rowAlertBg}`}>
                      {/* 1. Sinh viên */}
                      <td className="py-3 px-3.5">
                        <div className="font-semibold text-ink-primary flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleStudentClick(r.studentCode)}
                            className="hover:text-brand-red hover:underline text-left font-bold"
                            title="Click để chuyển sang hồ sơ & lộ trình của sinh viên"
                          >
                            {r.fullName}
                          </button>
                        </div>
                        <div className="flex items-center gap-1 text-[11px] text-ink-muted font-mono mt-0.5">
                          <span className="font-semibold text-ink-secondary">{r.studentCode}</span>
                          {r.login && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{r.login}</span>
                            </>
                          )}
                        </div>
                      </td>

                      {/* 2. Status SV */}
                      <td className="py-3 px-3 whitespace-nowrap">
                        <StatusBadge variant="neutral">
                          {getStatusLabel(r.studentStatus)}
                        </StatusBadge>
                      </td>

                      {/* 3. Ngành học */}
                      <td className="py-3 px-3 max-w-[140px] truncate" title={r.major}>
                        <span className="text-ink-secondary">{r.major}</span>
                      </td>

                      {/* 4. Môn học */}
                      <td className="py-3 px-3">
                        <button
                          type="button"
                          onClick={() => onSelectCourse(r.courseCode)}
                          className="font-mono font-bold text-ink-primary hover:text-brand-red hover:underline block cursor-pointer"
                          title="Xem điều kiện tiên quyết và chi tiết môn học"
                        >
                          {r.courseCode}
                        </button>
                        <span
                          className="text-[11px] text-ink-muted truncate block max-w-[170px]"
                          title={r.courseName}
                        >
                          {r.courseName}
                        </span>
                      </td>

                      {/* 5. Type (CORE / MAJOR / ELECTIVE / GC) */}
                      <td className="py-3 px-2.5 text-center">
                        <StatusBadge
                          variant={
                            r.category.includes('CORE')
                              ? 'studying'
                              : r.category.includes('MAJOR')
                              ? 'elective'
                              : r.category.includes('ELECTIVE')
                              ? 'warning'
                              : 'neutral'
                          }
                          mono
                        >
                          {r.category}
                        </StatusBadge>
                      </td>

                      {/* 6. Điểm */}
                      <td className="py-3 px-2 text-center font-mono tabular-nums font-bold text-status-failed">
                        {r.mark}
                      </td>

                      {/* 7. Kỳ fail */}
                      <td className="py-3 px-2.5 whitespace-nowrap">
                        <span className="font-mono text-ink-primary font-medium">
                          {formatSemester(r.failSemester)}
                        </span>
                        {r.source === 'PreTerm' && (
                          <span className="block text-[11px] text-status-warning font-semibold">PreTerm</span>
                        )}
                      </td>

                      {/* 8. Lần ĐK */}
                      <td className="py-3 px-2 text-center font-mono tabular-nums text-ink-secondary">
                        {r.enrollmentCount}
                      </td>

                      {/* 9. Kỳ mở gần nhất */}
                      <td className="py-3 px-3 whitespace-nowrap">
                        {r.isCurrentlyOpen ? (
                          <StatusBadge variant="completed" icon={<CheckCircle2 className="w-3 h-3" />}>
                            Đang mở kỳ này
                          </StatusBadge>
                        ) : r.upcomingTerm.includes('Không thấy') ? (
                          <span className="text-ink-muted font-medium text-[11px]">
                            {r.upcomingTerm}
                          </span>
                        ) : (
                          <span
                            className="font-mono font-semibold text-ink-primary bg-surface-subtle px-2 py-0.5 rounded-[var(--radius-sm)] border border-border-hairline text-[11px]"
                            title={r.upcomingNote}
                          >
                            {formatSemester(r.upcomingTerm)}
                          </span>
                        )}
                      </td>

                      {/* 10. Tình trạng học lại */}
                      <td className="py-3 px-3 whitespace-nowrap">
                        {r.retakeStatus === 'PASSED_LATER' ? (
                          <StatusBadge variant="completed" icon={<CheckCircle2 className="w-3 h-3" />}>
                            Đã Pass lại
                          </StatusBadge>
                        ) : r.retakeStatus === 'CURRENTLY_STUDYING' ? (
                          <StatusBadge variant="studying" icon={<RotateCw className="w-3 h-3" />}>
                            Đang học lại
                          </StatusBadge>
                        ) : (
                          <StatusBadge variant="failed" icon={<AlertCircle className="w-3 h-3" />}>
                            Chưa hoàn thành
                          </StatusBadge>
                        )}
                      </td>

                      {/* 11. Đủ ĐK học lại? */}
                      <td className="py-3 px-3 whitespace-nowrap">
                        {r.isEligibleToRetake ? (
                          <span
                            className="text-status-completed font-semibold inline-flex items-center gap-1.5"
                            title={r.eligibilityReason}
                          >
                            <span className="w-1.5 h-1.5 rounded-full bg-status-completed" />
                            <span>Đủ ĐK (YES)</span>
                          </span>
                        ) : (
                          <span
                            className="text-status-failed font-medium inline-flex items-center gap-1.5"
                            title={r.eligibilityReason}
                          >
                            <span className="w-1.5 h-1.5 rounded-full bg-status-failed" />
                            <span>Chưa đủ (NO)</span>
                          </span>
                        )}
                      </td>

                      {/* 12. Actions */}
                      <td className="py-3 px-3 text-right whitespace-nowrap space-x-1.5">
                        <button
                          type="button"
                          onClick={() => handleStudentClick(r.studentCode)}
                          className="px-2.5 py-1 bg-surface-subtle hover:bg-brand-red-light hover:text-brand-red text-ink-secondary border border-border-hairline hover:border-brand-red/30 rounded-[var(--radius-sm)] text-[11px] font-semibold transition-colors cursor-pointer inline-flex items-center gap-1"
                          title="Mở ma trận 9 kỳ của sinh viên"
                        >
                          <span>Lộ trình</span>
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      </td>
                    </tr>
                  );
                })}

                {filteredRecords.length === 0 && (
                  <tr>
                    <td colSpan={12} className="py-12 text-center text-ink-muted">
                      <CheckCircle2 className="w-8 h-8 text-status-completed mx-auto mb-2" />
                      <p className="font-semibold text-ink-primary">
                        Không tìm thấy sinh viên fail môn nào khớp với bộ lọc
                      </p>
                      <p className="text-xs text-ink-muted mt-1">
                        Hãy thử điều chỉnh lại bộ lọc Kỳ fail, Phân loại hoặc từ khóa tìm kiếm.
                      </p>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* VIEW 2: Grouped by Course View (for Academic scheduling) */}
        {viewMode === 'grouped' && (
          <div className="p-5 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {groupedCourses.map((gc) => (
                <div
                  key={gc.courseCode}
                  className="bg-surface rounded-[var(--radius-lg)] border border-border-hairline p-4 shadow-(--shadow-card) hover:border-slate-300 transition-colors flex flex-col justify-between"
                >
                  <div>
                    {/* Header: Course Code + Tag + Next Open */}
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <div>
                        <button
                          type="button"
                          onClick={() => onSelectCourse(gc.courseCode)}
                          className="font-mono text-base font-bold text-ink-primary hover:text-brand-red text-left block"
                        >
                          {gc.courseCode}
                        </button>
                        <h4 className="text-xs text-ink-secondary line-clamp-1 mt-0.5 font-medium">
                          {gc.courseName}
                        </h4>
                      </div>
                      <StatusBadge variant="neutral" mono>
                        {gc.category}
                      </StatusBadge>
                    </div>

                    {/* Upcoming schedule pill */}
                    <div className="my-2.5 p-2.5 bg-surface-subtle rounded-[var(--radius-md)] border border-border-hairline text-xs">
                      <span className="text-ink-muted text-[11px] block">Kỳ mở gần nhất sắp tới:</span>
                      <strong className="text-ink-primary font-mono text-xs">
                        {formatSemester(gc.upcomingTerm)}
                      </strong>
                    </div>

                    {/* Metric row */}
                    <div className="flex items-center justify-between text-xs py-2 border-t border-border-hairline font-medium">
                      <span className="text-status-failed flex items-center gap-1 font-bold">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>{gc.pendingStudents.length} SV chưa Pass</span>
                      </span>
                      {gc.studyingStudents.length > 0 && (
                        <span className="text-status-studying flex items-center gap-1">
                          <RotateCw className="w-3.5 h-3.5" />
                          <span>{gc.studyingStudents.length} đang học</span>
                        </span>
                      )}
                    </div>

                    {/* Students list sample */}
                    <div className="space-y-1.5 pt-2 border-t border-border-hairline">
                      <span className="text-[11px] text-ink-muted uppercase tracking-wider font-semibold block">
                        Danh sách sinh viên nợ môn ({gc.pendingStudents.length}):
                      </span>
                      <div className="max-h-36 overflow-y-auto space-y-1 pr-1 text-xs">
                        {gc.pendingStudents.slice(0, 10).map((st) => (
                          <div
                            key={st.id}
                            className="flex items-center justify-between p-1.5 rounded-[var(--radius-sm)] hover:bg-surface-subtle text-[11px]"
                          >
                            <button
                              type="button"
                              onClick={() => handleStudentClick(st.studentCode)}
                              className="font-medium text-ink-primary hover:text-brand-red hover:underline truncate text-left max-w-[160px]"
                            >
                              {st.fullName}
                            </button>
                            <span className="font-mono text-ink-muted shrink-0">
                              {st.studentCode}
                            </span>
                          </div>
                        ))}
                        {gc.pendingStudents.length > 10 && (
                          <p className="text-[11px] text-ink-muted text-center pt-1">
                            + {gc.pendingStudents.length - 10} sinh viên khác
                          </p>
                        )}
                        {gc.pendingStudents.length === 0 && (
                          <p className="text-xs text-status-completed font-medium">
                            Toàn bộ sinh viên đã Pass lại hoặc đang học lại.
                          </p>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Card bottom action */}
                  <div className="pt-3 mt-3 border-t border-border-hairline flex items-center justify-between text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery(gc.courseCode);
                        setViewMode('list');
                      }}
                      className="text-brand-red hover:underline font-semibold flex items-center gap-1"
                    >
                      <span>Xem bảng chi tiết</span>
                      <ChevronRight className="w-3 h-3" />
                    </button>

                    <button
                      type="button"
                      onClick={() => onSelectCourse(gc.courseCode)}
                      className="text-ink-muted hover:text-ink-primary text-[11px] font-medium"
                    >
                      Tiên quyết
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Footer of Table */}
        <div className="p-4 bg-surface-subtle/70 border-t border-border-hairline flex flex-wrap items-center justify-between gap-3 text-xs text-ink-muted">
          <div className="flex items-center gap-2">
            <span>Nguyên tắc học vụ:</span>
            <strong className="text-ink-secondary">
              Sinh viên rớt môn được tính kỳ mở gần nhất sắp tới từ lộ trình 7 sheet chuyên ngành (hoặc môn dùng chung).
            </strong>
          </div>
          <div>
            <span>Đang xem:</span>{' '}
            <strong className="text-ink-primary font-mono tabular-nums">{filteredRecords.length}</strong> / {baseScopeRecords.length} lượt fail
          </div>
        </div>
      </div>
    </div>
  );
};
