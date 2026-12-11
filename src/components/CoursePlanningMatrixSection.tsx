import React, { useState, useMemo, useEffect } from 'react';
import {
  Calendar,
  Filter,
  Search,
  RotateCcw,
  Layers,
  FileSpreadsheet,
  Clock,
  Eye,
  EyeOff,
} from 'lucide-react';
import {
  CourseInfo,
  SheetMapping,
  AddedCourseRecord,
  RecognizedMinorDefinition,
} from '../types';
import {
  extractCoursePlanningMatrixData,
  isCellTicked,
  exportCoursePlanningMatrixToExcel,
  compareTerms,
} from '../utils/coursePlanningMatrix';
import { fetchActiveAddedCourses } from '../utils/addedCoursesService';
import { Button, StatusBadge } from './ui';

interface CoursePlanningMatrixSectionProps {
  sequenceSheets?: Map<string, SheetMapping>;
  courseCatalog: Map<string, CourseInfo>;
  onSelectCourse: (courseCode: string) => void;
  currentTermOverride?: string;
  minorsCatalog?: RecognizedMinorDefinition[];
}

export const CoursePlanningMatrixSection: React.FC<CoursePlanningMatrixSectionProps> = ({
  sequenceSheets = new Map(),
  courseCatalog,
  onSelectCourse,
  currentTermOverride,
  minorsCatalog,
}) => {
  // 1. Added courses from Supabase/localStorage pool
  const [addedCoursesPool, setAddedCoursesPool] = useState<AddedCourseRecord[]>([]);

  useEffect(() => {
    let isMounted = true;
    fetchActiveAddedCourses()
      .then((records) => {
        if (isMounted && records) {
          setAddedCoursesPool(records);
        }
      })
      .catch(() => {});
    return () => {
      isMounted = false;
    };
  }, []);

  // 2. Extract full raw matrix data
  const matrixData = useMemo(() => {
    return extractCoursePlanningMatrixData(
      sequenceSheets,
      courseCatalog,
      addedCoursesPool,
      [],
      currentTermOverride,
      minorsCatalog
    );
  }, [sequenceSheets, courseCatalog, addedCoursesPool, currentTermOverride, minorsCatalog]);

  const { allTerms, currentTerm, lastTerm, rows } = matrixData;

  // 3. Filter States
  const [sheetFilter, setSheetFilter] = useState<string>('ALL'); // ALL, CS-AI, CS-SD, MCMN-PR, MCMN-SM, BUS-BA, BUS-IB, BUS-MKT
  const [showMinorWhenFiltered, setShowMinorWhenFiltered] = useState<boolean>(true);
  const [showAddedWhenFiltered, setShowAddedWhenFiltered] = useState<boolean>(true);

  // Term Range States
  const [showAllTerms, setShowAllTerms] = useState<boolean>(false);
  const [fromTerm, setFromTerm] = useState<string>(currentTerm);
  const [toTerm, setToTerm] = useState<string>(lastTerm);

  // Sync default range when allTerms or currentTerm loads
  useEffect(() => {
    if (!showAllTerms) {
      // Find currentTerm or first term >= currentTerm
      const idx = allTerms.findIndex((t) => compareTerms(t, currentTerm) >= 0);
      const effectiveStart = idx !== -1 ? allTerms[idx] : allTerms[0];
      setFromTerm(effectiveStart);
      setToTerm(lastTerm || allTerms[allTerms.length - 1]);
    } else {
      setFromTerm(allTerms[0]);
      setToTerm(allTerms[allTerms.length - 1]);
    }
  }, [showAllTerms, allTerms, currentTerm, lastTerm]);

  // Row Type Filter: 'ALL' | 'path' | 'minor' | 'added'
  const [rowTypeFilter, setRowTypeFilter] = useState<'ALL' | 'path' | 'minor' | 'added'>('ALL');

  // Search Query
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Hovered Cell Tooltip state
  const [hoveredCell, setHoveredCell] = useState<{
    code: string;
    term: string;
    tooltip: string;
    x: number;
    y: number;
  } | null>(null);

  // Compute visible term columns
  const visibleTerms = useMemo(() => {
    if (allTerms.length === 0) return [];
    if (showAllTerms) return allTerms;

    const fromIdx = allTerms.indexOf(fromTerm);
    const toIdx = allTerms.indexOf(toTerm);

    const start = fromIdx !== -1 ? fromIdx : 0;
    const end = toIdx !== -1 ? toIdx : allTerms.length - 1;

    if (start <= end) {
      return allTerms.slice(start, end + 1);
    }
    return allTerms.slice(end, start + 1);
  }, [allTerms, showAllTerms, fromTerm, toTerm]);

  // Compute filtered course rows
  const filteredRows = useMemo(() => {
    return rows.filter((row) => {
      // 1. Sheet Filter
      if (sheetFilter !== 'ALL') {
        const isSheetCourse = row.sheets.has(sheetFilter);
        const isMinor = row.rowType === 'minor';
        const isAdded = row.rowType === 'added';

        if (!isSheetCourse) {
          if (isMinor && !showMinorWhenFiltered) return false;
          if (isAdded && !showAddedWhenFiltered) return false;
          if (!isMinor && !isAdded) return false;
        }
      }

      // 2. Row Type Filter
      if (rowTypeFilter === 'path' && row.rowType !== 'path') return false;
      if (rowTypeFilter === 'minor' && row.rowType !== 'minor') return false;
      if (rowTypeFilter === 'added' && row.rowType !== 'added') return false;

      // 3. Search Query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchCode = row.code.toLowerCase().includes(q);
        const matchName = row.name.toLowerCase().includes(q);
        const matchFaculty = row.faculty.toLowerCase().includes(q);
        if (!matchCode && !matchName && !matchFaculty) return false;
      }

      return true;
    });
  }, [rows, sheetFilter, showMinorWhenFiltered, showAddedWhenFiltered, rowTypeFilter, searchQuery]);

  // Compute summary stats: column tick counts
  const columnTickCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const term of visibleTerms) {
      let count = 0;
      for (const row of filteredRows) {
        if (isCellTicked(row, term, sheetFilter).ticked) {
          count++;
        }
      }
      counts[term] = count;
    }
    return counts;
  }, [visibleTerms, filteredRows, sheetFilter]);

  // Reset all filters to default
  const handleResetFilters = () => {
    setSheetFilter('ALL');
    setShowMinorWhenFiltered(true);
    setShowAddedWhenFiltered(true);
    setShowAllTerms(false);
    setRowTypeFilter('ALL');
    setSearchQuery('');
  };

  // Export to Excel
  const handleExportExcel = () => {
    const filename = `Course_Planning_Matrix_${sheetFilter}_${new Date().toISOString().slice(0, 10)}.xlsx`;
    exportCoursePlanningMatrixToExcel(visibleTerms, filteredRows, sheetFilter, filename);
  };

  return (
    <section id="course-planning-section" className="space-y-6 pt-2">
      <div className="bg-surface rounded-[var(--radius-xl)] border border-border-hairline shadow-(--shadow-card) p-5 sm:p-6 space-y-6">
        {/* Section Header */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-border-hairline">
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="p-1.5 rounded-[var(--radius-md)] bg-brand-red-light text-brand-red border border-brand-red/15">
                <Calendar className="w-5 h-5" />
              </span>
              <h2 className="text-base font-bold text-ink-primary tracking-tight">
                Course planning
              </h2>
              <StatusBadge variant="neutral">Ma trận môn × kỳ</StatusBadge>
            </div>
            <p className="text-xs text-ink-secondary mt-1">
              Tra cứu và đối chiếu các kỳ tổ chức môn học trên lộ trình đào tạo chuẩn (7 sheet sequence),
              các môn Minor và môn bổ sung ngoài mapping.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-status-completed bg-status-completed-bg hover:bg-emerald-100/80 border border-status-completed-border rounded-[var(--radius-md)] transition-colors cursor-pointer"
              title="Xuất bảng ma trận môn × kỳ đang hiển thị ra file Excel (.xlsx)"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-status-completed" />
              <span>Xuất Excel (.xlsx)</span>
            </button>

            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={handleResetFilters}
              title="Đặt lại các bộ lọc về mặc định"
            >
              <RotateCcw className="w-3.5 h-3.5 text-ink-muted" />
              <span>Đặt lại bộ lọc</span>
            </Button>
          </div>
        </div>

        {/* Filters Area (BẮT BUỘC) */}
        <div className="space-y-4 bg-surface-subtle/60 p-4 rounded-[var(--radius-lg)] border border-border-hairline text-xs">
          {/* Row 1: Major/Sheet Filter & Search */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-3.5">
            {/* 1. Ngành / Sheet selector */}
            <div className="lg:col-span-5 space-y-1.5">
              <label className="text-xs font-bold text-ink-primary flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-status-ne" />
                  <span>Ngành / Lộ trình (7 sheet):</span>
                </span>
                {sheetFilter !== 'ALL' && (
                  <span className="text-[11px] text-status-ne font-medium">
                    Đang lọc theo {sheetFilter}
                  </span>
                )}
              </label>

              <div className="flex flex-wrap gap-1 p-1 bg-surface border border-border-hairline rounded-[var(--radius-md)]">
                {[
                  { id: 'ALL', label: 'Tất cả' },
                  { id: 'CS-AI', label: 'CS-AI' },
                  { id: 'CS-SD', label: 'CS-SD' },
                  { id: 'MCMN-PR', label: 'MCMN-PR' },
                  { id: 'MCMN-SM', label: 'MCMN-SM' },
                  { id: 'BUS-BA', label: 'BUS-BA' },
                  { id: 'BUS-IB', label: 'BUS-IB' },
                  { id: 'BUS-MKT', label: 'BUS-MKT' },
                ].map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSheetFilter(s.id)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-[var(--radius-sm)] transition-colors cursor-pointer whitespace-nowrap ${
                      sheetFilter === s.id
                        ? 'bg-ink-primary text-white font-semibold'
                        : 'text-ink-secondary hover:text-ink-primary hover:bg-surface-subtle'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 2. Loại hàng (Row Type Filter) */}
            <div className="lg:col-span-4 space-y-1.5">
              <label className="text-xs font-bold text-ink-primary flex items-center gap-1.5">
                <Filter className="w-3.5 h-3.5 text-ink-muted" />
                <span>Phân loại môn (hàng):</span>
              </label>

              <div className="grid grid-cols-4 gap-1 p-1 bg-surface border border-border-hairline rounded-[var(--radius-md)]">
                {[
                  { id: 'ALL', label: 'Tất cả' },
                  { id: 'path', label: 'Path only' },
                  { id: 'minor', label: 'Minor' },
                  { id: 'added', label: 'Added' },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setRowTypeFilter(t.id as 'ALL' | 'path' | 'minor' | 'added')}
                    className={`px-2 py-1 text-xs font-medium rounded-[var(--radius-sm)] transition-colors text-center cursor-pointer whitespace-nowrap ${
                      rowTypeFilter === t.id
                        ? 'bg-status-studying text-white font-semibold'
                        : 'text-ink-secondary hover:text-ink-primary hover:bg-surface-subtle'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 3. Search Box */}
            <div className="lg:col-span-3 space-y-1.5">
              <label className="text-xs font-bold text-ink-primary flex items-center gap-1.5">
                <Search className="w-3.5 h-3.5 text-ink-muted" />
                <span>Tìm kiếm môn:</span>
              </label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Mã môn (COS...), tên..."
                  aria-label="Tìm kiếm môn học"
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-surface text-ink-primary border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-brand-red/20 focus:border-brand-red"
                />
              </div>
            </div>
          </div>

          {/* Row 2: Term Column Range, Toggles for Minor/Added */}
          <div className="pt-2.5 border-t border-border-hairline flex flex-wrap items-center justify-between gap-4">
            {/* Term Controls */}
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-bold text-ink-primary flex items-center gap-1 shrink-0">
                <Clock className="w-3.5 h-3.5 text-brand-red" />
                <span>Phạm vi kỳ:</span>
              </span>

              {/* Show All Terms Toggle */}
              <button
                type="button"
                onClick={() => setShowAllTerms(!showAllTerms)}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-[var(--radius-md)] text-xs font-semibold border transition-colors cursor-pointer ${
                  showAllTerms
                    ? 'bg-brand-red-light text-brand-red border-brand-red/25 hover:bg-rose-100/70'
                    : 'bg-surface text-ink-secondary border-border-hairline hover:bg-surface-subtle hover:text-ink-primary'
                }`}
              >
                {showAllTerms ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                <span>{showAllTerms ? 'Đang hiện tất cả kỳ' : 'Hiện tất cả kỳ'}</span>
              </button>

              {/* From - To dropdowns */}
              <div className="flex items-center gap-1.5 bg-surface border border-border-hairline px-2.5 py-1 rounded-[var(--radius-md)]">
                <span className="text-ink-muted font-medium">Từ:</span>
                <select
                  value={fromTerm}
                  onChange={(e) => {
                    setFromTerm(e.target.value);
                    setShowAllTerms(false);
                  }}
                  aria-label="Từ kỳ"
                  className="text-xs font-mono font-semibold text-ink-primary bg-transparent focus:outline-none cursor-pointer"
                >
                  {allTerms.map((t) => (
                    <option key={t} value={t}>
                      {t} {t === currentTerm ? '(Kỳ hiện tại)' : ''}
                    </option>
                  ))}
                </select>

                <span className="text-ink-muted font-medium ml-1">Đến:</span>
                <select
                  value={toTerm}
                  onChange={(e) => {
                    setToTerm(e.target.value);
                    setShowAllTerms(false);
                  }}
                  aria-label="Đến kỳ"
                  className="text-xs font-mono font-semibold text-ink-primary bg-transparent focus:outline-none cursor-pointer"
                >
                  {allTerms.map((t) => (
                    <option key={t} value={t}>
                      {t} {t === lastTerm ? '(Kỳ cuối)' : ''}
                    </option>
                  ))}
                </select>
              </div>

              {!showAllTerms && fromTerm === currentTerm && (
                <span className="text-[11px] text-ink-muted italic">
                  (Mặc định ẩn các kỳ cũ trước {currentTerm})
                </span>
              )}
            </div>

            {/* Minor & Added Toggles when filtering by major */}
            {sheetFilter !== 'ALL' && (
              <div className="flex items-center gap-3">
                <label className="inline-flex items-center gap-1.5 text-ink-primary font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showMinorWhenFiltered}
                    onChange={(e) => setShowMinorWhenFiltered(e.target.checked)}
                    className="rounded text-status-ne focus:ring-status-ne/40 w-3.5 h-3.5 cursor-pointer"
                  />
                  <span>Hiện môn Minor</span>
                </label>

                <label className="inline-flex items-center gap-1.5 text-ink-primary font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showAddedWhenFiltered}
                    onChange={(e) => setShowAddedWhenFiltered(e.target.checked)}
                    className="rounded text-status-warning focus:ring-status-warning/40 w-3.5 h-3.5 cursor-pointer"
                  />
                  <span>Hiện môn Added</span>
                </label>
              </div>
            )}
          </div>
        </div>

        {/* Short Legend (Mục 8) */}
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-ink-secondary px-1">
          <div className="flex flex-wrap items-center gap-4">
            <span className="font-semibold text-ink-primary">Chú thích:</span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-flex items-center justify-center w-5 h-5 rounded-[var(--radius-sm)] bg-status-completed-bg text-status-completed font-bold border border-status-completed-border">
                ✓
              </span>
              <span className="text-ink-primary font-medium">
                = có trên lộ trình / dự kiến mở kỳ này
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-5 h-5 rounded-[var(--radius-sm)] bg-surface border border-border-hairline" />
              <span>= không mở / không có trên lộ trình</span>
            </span>
          </div>

          <div className="flex items-center gap-2 font-mono tabular-nums text-ink-secondary">
            <span>Hiển thị: <strong className="text-ink-primary">{filteredRows.length}</strong> môn</span>
            <span aria-hidden="true">·</span>
            <span><strong className="text-ink-primary">{visibleTerms.length}</strong> cột kỳ</span>
          </div>
        </div>

        {/* Matrix Table with Sticky Column */}
        <div className="border border-border-hairline rounded-[var(--radius-lg)] overflow-hidden shadow-(--shadow-card) bg-surface">
          <div className="overflow-x-auto max-h-[640px] relative">
            <table className="w-full text-xs text-left border-collapse">
              {/* Table Header */}
              <thead className="bg-surface-subtle border-b border-border-hairline text-ink-secondary sticky top-0 z-20">
                <tr>
                  {/* Left Sticky Column Header */}
                  <th className="py-3 px-3.5 sticky left-0 z-30 bg-surface-subtle border-r border-border-hairline font-bold min-w-[220px] max-w-[260px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-ink-primary">Mã môn học</span>
                      <span className="text-[11px] text-ink-muted font-medium">Khoa / Nhóm</span>
                    </div>
                  </th>

                  {/* Term Headers */}
                  {visibleTerms.map((term) => {
                    const isCurrent = term === currentTerm;
                    return (
                      <th
                        key={term}
                        className={`py-3 px-2 text-center font-mono font-bold whitespace-nowrap min-w-[72px] border-r border-border-hairline ${
                          isCurrent
                            ? 'bg-status-studying-bg text-status-studying border-b-2 border-b-status-studying'
                            : 'text-ink-primary'
                        }`}
                        title={isCurrent ? `${term} — Kỳ hiện tại` : term}
                      >
                        <div className="flex flex-col items-center">
                          <span>{term}</span>
                          {isCurrent && (
                            <span className="text-[11px] font-sans font-semibold text-status-studying">
                              Hiện tại
                            </span>
                          )}
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>

              {/* Table Body */}
              <tbody className="divide-y divide-border-hairline/70 text-xs">
                {filteredRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={visibleTerms.length + 1}
                      className="py-12 text-center text-ink-muted text-xs"
                    >
                      Không tìm thấy môn học nào phù hợp với bộ lọc hiện tại. Thử chọn &quot;Tất cả&quot; hoặc đổi từ khóa tìm kiếm.
                    </td>
                  </tr>
                ) : (
                  filteredRows.map((row) => (
                    <tr
                      key={row.code}
                      className="hover:bg-surface-subtle/80 transition-colors group"
                    >
                      {/* Left Sticky Column Cell */}
                      <td className="py-2.5 px-3.5 sticky left-0 z-10 bg-surface group-hover:bg-surface-subtle/90 border-r border-border-hairline">
                        <div className="flex flex-col gap-0.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <button
                              type="button"
                              onClick={() => onSelectCourse(row.code)}
                              className="font-mono font-bold text-ink-primary hover:text-brand-red hover:underline cursor-pointer text-left"
                              title={`Xem chi tiết môn ${row.code} trong Subj. List`}
                            >
                              {row.code}
                            </button>

                            {/* Badge Minor */}
                            {row.badge === 'Minor' && (
                              <StatusBadge variant="ne">Minor</StatusBadge>
                            )}

                            {/* Badge Added */}
                            {row.badge === 'Added' && (
                              <StatusBadge variant="warning">Added</StatusBadge>
                            )}

                            {/* Faculty tag for sequence courses */}
                            {!row.badge && row.faculty && (
                              <span className="text-[11px] font-mono text-ink-muted font-semibold ml-auto">
                                {row.faculty}
                              </span>
                            )}
                          </div>

                          <span
                            className="text-[11px] text-ink-secondary truncate max-w-[220px]"
                            title={row.name}
                          >
                            {row.name}
                          </span>
                        </div>
                      </td>

                      {/* Term Columns Cells */}
                      {visibleTerms.map((term) => {
                        const { ticked, tooltip } = isCellTicked(row, term, sheetFilter);
                        const isCurrent = term === currentTerm;

                        return (
                          <td
                            key={term}
                            title={tooltip}
                            onMouseEnter={(e) => {
                              const rect = e.currentTarget.getBoundingClientRect();
                              setHoveredCell({
                                code: row.code,
                                term,
                                tooltip,
                                x: rect.left + rect.width / 2,
                                y: rect.top,
                              });
                            }}
                            onMouseLeave={() => setHoveredCell(null)}
                            className={`py-2 px-1 text-center border-r border-border-hairline/70 transition-colors ${
                              isCurrent ? 'bg-status-studying-bg/40' : ''
                            } ${
                              ticked
                                ? 'bg-status-completed-bg text-status-completed hover:bg-emerald-100/80 font-bold cursor-pointer'
                                : 'text-ink-muted/30 hover:bg-surface-subtle/60'
                            }`}
                          >
                            {ticked ? (
                              <span className="inline-flex items-center justify-center w-5 h-5 rounded-[var(--radius-sm)] text-status-completed text-sm font-bold">
                                ✓
                              </span>
                            ) : (
                              <span className="text-ink-muted/40 select-none font-mono text-[11px]">·</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))
                )}
              </tbody>

              {/* Table Footer: Summary Row (Hàng tổng số môn có tick) */}
              {filteredRows.length > 0 && (
                <tfoot className="bg-surface-subtle border-t-2 border-border-hairline font-bold sticky bottom-0 z-20">
                  <tr>
                    {/* Left Sticky Summary Header */}
                    <td className="py-2.5 px-3.5 sticky left-0 z-30 bg-surface-subtle border-r border-border-hairline text-ink-primary font-bold">
                      <div className="flex items-center justify-between text-xs">
                        <span>Tổng số môn mở kỳ này:</span>
                        <span className="text-[11px] text-ink-secondary font-mono tabular-nums">
                          ({filteredRows.length} môn)
                        </span>
                      </div>
                    </td>

                    {/* Column Counts */}
                    {visibleTerms.map((term) => {
                      const count = columnTickCounts[term] || 0;
                      const isCurrent = term === currentTerm;

                      return (
                        <td
                          key={`summary-${term}`}
                          className={`py-2 px-1 text-center font-mono font-bold tabular-nums border-r border-border-hairline text-xs ${
                            isCurrent
                              ? 'bg-status-studying-bg text-status-studying'
                              : count > 0
                              ? 'bg-surface-subtle text-status-completed'
                              : 'text-ink-muted'
                          }`}
                          title={`Tổng cộng ${count} môn có trên lộ trình hoặc dự kiến mở ở kỳ ${term}`}
                        >
                          {count > 0 ? count : '—'}
                        </td>
                      );
                    })}
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>

        {/* Interactive Floating Tooltip (Hover) */}
        {hoveredCell && (
          <div
            className="fixed z-50 pointer-events-none transform -translate-x-1/2 -translate-y-full mb-2 px-3 py-2 bg-ink-primary text-white rounded-[var(--radius-md)] shadow-(--shadow-overlay) text-xs max-w-sm border border-slate-700 animate-fadeIn"
            style={{
              left: `${hoveredCell.x}px`,
              top: `${hoveredCell.y - 8}px`,
            }}
          >
            <div className="font-semibold text-slate-100">{hoveredCell.tooltip}</div>
            <div className="text-[11px] text-slate-300 mt-0.5">
              Nhấp vào mã môn ở cột trái để xem điều kiện tiên quyết và chi tiết môn học.
            </div>
          </div>
        )}
      </div>
    </section>
  );
};

