import React, { useEffect, useMemo, useState, useCallback } from 'react';
import {
  AlertTriangle,
  ShieldAlert,
  CheckCircle2,
  Calendar,
  Clock,
  Download,
  RefreshCw,
  Search,
  ChevronDown,
  ChevronRight,
  Phone,
  Mail,
  ExternalLink,
  ClipboardCheck,
  MapPin,
  User,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { DatasetState, Student } from '../types';
import {
  AttendanceCalcMode,
  AttendanceLoadResult,
  AttendanceTermOption,
  StudentAttendanceSummary,
  fetchAttendanceReviewData,
  getAlertLevel,
  getAttendanceTerms,
} from '../utils/attendanceReview';
import { Button, EmptyState, StatusBadge } from './ui';

interface AttendanceReviewViewProps {
  dataset: DatasetState;
  onSelectStudent?: (student: Student) => void;
}

type AlertFilter = 'ALL' | 'ALERT_ONLY' | 'RED' | 'YELLOW' | 'NORMAL';

export const AttendanceReviewView: React.FC<AttendanceReviewViewProps> = ({
  dataset,
  onSelectStudent,
}) => {
  const [terms, setTerms] = useState<AttendanceTermOption[]>([]);
  const [selectedTermKey, setSelectedTermKey] = useState<string>('');
  const [isLoadingTerms, setIsLoadingTerms] = useState<boolean>(true);
  const [isLoadingData, setIsLoadingData] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attendanceData, setAttendanceData] = useState<AttendanceLoadResult | null>(null);

  // Controls & filters
  const [calcMode, setCalcMode] = useState<AttendanceCalcMode>('total_sessions');
  const [halfFilter, setHalfFilter] = useState<string>('ALL');
  const [majorFilter, setMajorFilter] = useState<string>('ALL');
  const [classFilter, setClassFilter] = useState<string>('ALL');
  const [onlyMasterStudents, setOnlyMasterStudents] = useState<boolean>(false);
  const [alertFilter, setAlertFilter] = useState<AlertFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [expandedRowIds, setExpandedRowIds] = useState<Set<string>>(new Set());

  // 1. Load term list on mount
  useEffect(() => {
    let active = true;
    setIsLoadingTerms(true);
    getAttendanceTerms()
      .then((list) => {
        if (!active) return;
        setTerms(list);
        if (list.length > 0) {
          const firstWithData = list.find((t) => (t.attendanceRowCount ?? 0) > 0);
          setSelectedTermKey((prev) => prev || (firstWithData || list[0]).key);
        }
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err?.message || 'Không thể tải danh sách kỳ học.');
      })
      .finally(() => {
        if (active) setIsLoadingTerms(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const selectedTerm = useMemo(
    () => terms.find((t) => t.key === selectedTermKey) || terms[0] || null,
    [terms, selectedTermKey]
  );

  // 2. Fetch attendance + sched_list + course_list for selected term
  const loadTermAttendance = useCallback(
    async (term: AttendanceTermOption, forceRefresh = false, signal?: AbortSignal) => {
      setIsLoadingData(true);
      setLoadError(null);
      try {
        const res = await fetchAttendanceReviewData(term, dataset, {
          forceRefresh,
          signal,
        });
        setAttendanceData(res);
        setHalfFilter('ALL');
        setClassFilter('ALL');
        setExpandedRowIds(new Set());
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
        setLoadError(err?.message || 'Lỗi tải dữ liệu điểm danh từ Supabase.');
      } finally {
        setIsLoadingData(false);
      }
    },
    [dataset]
  );

  useEffect(() => {
    if (!selectedTerm) return;
    const controller = new AbortController();
    loadTermAttendance(selectedTerm, false, controller.signal);
    return () => controller.abort();
  }, [selectedTerm, loadTermAttendance]);

  // Helper to get active percentage & alert level per chosen calculation mode
  const getMetrics = useCallback(
    (row: StudentAttendanceSummary) => {
      const pct = calcMode === 'total_sessions' ? row.pctTotal : row.pctTaken;
      const denom = calcMode === 'total_sessions' ? row.totalClassSessions : row.takenCount;
      const level = getAlertLevel(pct);
      return { pct, denom, level };
    },
    [calcMode]
  );

  // Base filtered rows (by Half, Major Group, Class, Master-list toggle, and Search — before Alert Filter so KPI cards reflect current scope)
  const scopedRecords = useMemo(() => {
    if (!attendanceData) return [];
    const q = searchQuery.trim().toLowerCase();

    return attendanceData.records.filter((r) => {
      if (onlyMasterStudents && !r.inMasterList) {
        return false;
      }

      if (halfFilter !== 'ALL' && r.classHalf !== halfFilter) {
        return false;
      }

      if (majorFilter !== 'ALL') {
        if (majorFilter === 'GROUP:CS') {
          if (r.majorGroup !== 'CS') return false;
        } else if (majorFilter === 'GROUP:BUS') {
          if (r.majorGroup !== 'BUS') return false;
        } else if (majorFilter === 'GROUP:MCMN') {
          if (r.majorGroup !== 'MCMN') return false;
        } else if (majorFilter === 'GROUP:OTHER') {
          if (r.majorGroup !== 'OTHER') return false;
        } else {
          if ((r.majorSheetCode || '') !== majorFilter) return false;
        }
      }

      if (classFilter !== 'ALL' && r.className !== classFilter) {
        return false;
      }

      if (q) {
        const hit =
          r.studentCode.toLowerCase().includes(q) ||
          r.fullName.toLowerCase().includes(q) ||
          r.studentLogin.toLowerCase().includes(q) ||
          r.className.toLowerCase().includes(q) ||
          r.subjectCode.toLowerCase().includes(q) ||
          r.subjectName.toLowerCase().includes(q) ||
          r.majorDisplay.toLowerCase().includes(q);
        if (!hit) return false;
      }

      return true;
    });
  }, [attendanceData, onlyMasterStudents, halfFilter, majorFilter, classFilter, searchQuery]);

  // KPI counters for current scope
  const kpiStats = useMemo(() => {
    let red = 0;
    let yellow = 0;
    let normal = 0;

    for (const r of scopedRecords) {
      const { level } = getMetrics(r);
      if (level === 'red') red++;
      else if (level === 'yellow') yellow++;
      else normal++;
    }

    return {
      total: scopedRecords.length,
      red,
      yellow,
      alerts: red + yellow,
      normal,
    };
  }, [scopedRecords, getMetrics]);

  // Final filtered & sorted records (Red alerts first, then Yellow, then Normal; within each, higher % first)
  const displayedRecords = useMemo(() => {
    const filtered = scopedRecords.filter((r) => {
      const { level } = getMetrics(r);
      if (alertFilter === 'ALERT_ONLY') return level === 'red' || level === 'yellow';
      if (alertFilter === 'RED') return level === 'red';
      if (alertFilter === 'YELLOW') return level === 'yellow';
      if (alertFilter === 'NORMAL') return level === 'normal';
      return true;
    });

    return filtered.sort((a, b) => {
      const ma = getMetrics(a);
      const mb = getMetrics(b);
      if (mb.pct !== ma.pct) return mb.pct - ma.pct;
      if (b.absentCount !== a.absentCount) return b.absentCount - a.absentCount;
      return a.studentCode.localeCompare(b.studentCode);
    });
  }, [scopedRecords, alertFilter, getMetrics]);

  const toggleExpandRow = (rowId: string) => {
    setExpandedRowIds((prev) => {
      const next = new Set(prev);
      if (next.has(rowId)) next.delete(rowId);
      else next.add(rowId);
      return next;
    });
  };

  const handleExportExcel = () => {
    if (!attendanceData || displayedRecords.length === 0) return;

    const headers = [
      'STT',
      'Mã SV',
      'Họ và tên',
      'Nhóm ngành',
      'SĐT',
      'Email',
      'Lớp',
      'Mã môn',
      'Tên môn',
      'Số buổi vắng',
      calcMode === 'total_sessions' ? 'Tổng buổi môn' : 'Buổi đã điểm danh',
      'Tỷ lệ vắng (%)',
      'Mức cảnh báo',
      'Chi tiết ngày & slot vắng',
    ];

    const rows = displayedRecords.map((r, idx) => {
      const { pct, denom, level } = getMetrics(r);
      const levelText =
        level === 'red'
          ? 'Alert Đỏ (>= 25%)'
          : level === 'yellow'
          ? 'Alert Vàng (20% - <25%)'
          : 'Bình thường (< 20%)';
      const absentDetailText =
        r.absentSessions.length > 0
          ? r.absentSessions
              .map(
                (s) =>
                  `${s.dateDisplay}${s.slotLabel !== '—' ? ` (${s.slotLabel})` : ''}${
                    s.note ? ` [${s.note}]` : ''
                  }`
              )
              .join('; ')
          : '—';

      return [
        idx + 1,
        r.studentCode,
        r.fullName,
        r.majorDisplay,
        r.phone || '',
        r.email || '',
        r.className,
        r.subjectCode,
        r.subjectName,
        r.absentCount,
        denom,
        Number(pct.toFixed(1)),
        levelText,
        absentDetailText,
      ];
    });

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([
      [`BÁO CÁO ATTENDANCE REVIEW — ${attendanceData.term.label}`],
      [
        `Chế độ tính: ${
          calcMode === 'total_sessions' ? 'Trên tổng buổi môn' : 'Trên buổi đã điểm danh'
        } · Tổng bản ghi: ${displayedRecords.length} · Xuất lúc: ${new Date().toLocaleString('vi-VN')}`,
      ],
      [],
      headers,
      ...rows,
    ]);

    ws['!cols'] = [
      { wch: 6 },
      { wch: 13 },
      { wch: 24 },
      { wch: 16 },
      { wch: 14 },
      { wch: 28 },
      { wch: 20 },
      { wch: 12 },
      { wch: 28 },
      { wch: 13 },
      { wch: 16 },
      { wch: 14 },
      { wch: 22 },
      { wch: 52 },
    ];

    XLSX.utils.book_append_sheet(wb, ws, 'Attendance_Review');
    const safeTerm = attendanceData.term.label.replace(/[^a-zA-Z0-9_-]/g, '_');
    XLSX.writeFile(wb, `Attendance_Review_${safeTerm}_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  return (
    <div className="space-y-5">
      {/* 1. Header & Term Controls */}
      <section className="bg-surface rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card) p-5">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="p-2 rounded-[var(--radius-md)] bg-brand-red-light text-brand-red border border-brand-red/20">
                <ClipboardCheck className="w-5 h-5" />
              </span>
              <h1 className="text-lg sm:text-xl font-bold text-ink-primary tracking-tight">
                Attendance Review
              </h1>
              {attendanceData && (
                <span className="text-xs font-mono tabular-nums text-ink-muted">
                  · {attendanceData.rawAttendanceCount.toLocaleString('vi-VN')} lượt điểm danh
                </span>
              )}
            </div>
            <p className="text-xs text-ink-secondary">
              Theo dõi tỷ lệ vắng mặt theo kỳ &amp; nhóm ngành, tự động đối chiếu ngày &amp; slot vắng từ lịch học (<code className="font-mono text-ink-primary">sched_list</code>).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Term Selector */}
            <div className="flex items-center gap-2">
              <label
                htmlFor="attendance-term-select"
                className="text-xs font-medium text-ink-muted whitespace-nowrap"
              >
                Kỳ học:
              </label>
              <select
                id="attendance-term-select"
                value={selectedTerm?.key || ''}
                onChange={(e) => setSelectedTermKey(e.target.value)}
                disabled={isLoadingTerms || terms.length === 0}
                className="px-3 py-2 text-xs font-semibold bg-surface text-ink-primary border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-brand-red/25 cursor-pointer"
              >
                {terms.length === 0 ? (
                  <option value="">Đang tải danh sách kỳ...</option>
                ) : (
                  terms.map((t) => (
                    <option key={t.key} value={t.key}>
                      {t.label}
                      {typeof t.attendanceRowCount === 'number'
                        ? ` (${t.attendanceRowCount.toLocaleString('vi-VN')} dòng)`
                        : ''}
                    </option>
                  ))
                )}
              </select>
            </div>

            {/* Calculation Mode Toggle */}
            <div
              className="inline-flex items-center p-1 bg-surface-subtle border border-border-hairline rounded-[var(--radius-md)] text-xs"
              role="group"
              aria-label="Cách tính tỷ lệ vắng"
            >
              <button
                type="button"
                onClick={() => setCalcMode('total_sessions')}
                className={`px-2.5 py-1.5 rounded-[var(--radius-sm)] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  calcMode === 'total_sessions'
                    ? 'bg-surface text-ink-primary font-semibold shadow-(--shadow-card)'
                    : 'text-ink-secondary hover:text-ink-primary'
                }`}
                title="Tính % vắng trên tổng số buổi của cả môn học (theo attendance + sched_list)"
              >
                Trên tổng buổi môn
              </button>
              <button
                type="button"
                onClick={() => setCalcMode('taken_sessions')}
                className={`px-2.5 py-1.5 rounded-[var(--radius-sm)] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  calcMode === 'taken_sessions'
                    ? 'bg-surface text-ink-primary font-semibold shadow-(--shadow-card)'
                    : 'text-ink-secondary hover:text-ink-primary'
                }`}
                title="Tính % vắng trên số buổi đã điểm danh (Present + Absent)"
              >
                Trên buổi đã học
              </button>
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={() => selectedTerm && loadTermAttendance(selectedTerm, true)}
              disabled={isLoadingData || !selectedTerm}
              title="Tải lại dữ liệu điểm danh mới nhất từ Supabase"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoadingData ? 'animate-spin' : ''}`} />
              <span>Tải lại</span>
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={handleExportExcel}
              disabled={displayedRecords.length === 0}
              className="bg-status-completed-bg! text-status-completed! border-status-completed-border! hover:bg-emerald-100!"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Xuất Excel</span>
            </Button>
          </div>
        </div>
      </section>

      {/* Warning Banner if attendance table returned 0 rows despite active classes */}
      {attendanceData?.rlsWarning && !isLoadingData && (
        <div className="px-4 py-3 rounded-[var(--radius-md)] bg-status-warning-bg border border-status-warning-border text-xs text-status-warning flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{attendanceData.rlsWarning}</span>
        </div>
      )}

      {/* Error State */}
      {loadError && (
        <div className="px-4 py-3 rounded-[var(--radius-md)] bg-status-failed-bg border border-status-failed-border text-xs text-status-failed flex items-start gap-2.5">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{loadError}</span>
        </div>
      )}

      {/* 2. 4-Card KPI Summary Strip (Interactive Alert Shortcuts) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <button
          type="button"
          onClick={() => setAlertFilter('ALL')}
          className={`text-left p-4 rounded-[var(--radius-lg)] border transition-colors cursor-pointer bg-surface shadow-(--shadow-card) ${
            alertFilter === 'ALL'
              ? 'border-ink-primary/40 ring-1 ring-ink-primary/15'
              : 'border-border-hairline hover:border-ink-muted'
          }`}
        >
          <span className="text-xs font-medium text-ink-muted block">Tổng lượt SV · Môn</span>
          <span className="text-2xl font-bold text-ink-primary font-mono tabular-nums mt-1 block">
            {kpiStats.total}
          </span>
          <span className="text-[11px] text-ink-secondary mt-0.5 block">
            Trong bộ lọc ngành &amp; lớp hiện tại
          </span>
        </button>

        <button
          type="button"
          onClick={() => setAlertFilter((prev) => (prev === 'RED' ? 'ALL' : 'RED'))}
          className={`text-left p-4 rounded-[var(--radius-lg)] border transition-colors cursor-pointer bg-status-failed-bg/65 shadow-(--shadow-card) ${
            alertFilter === 'RED'
              ? 'border-status-failed ring-2 ring-status-failed/25'
              : 'border-status-failed-border hover:border-status-failed'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-status-failed">Alert Đỏ (≥ 25%)</span>
            <ShieldAlert className="w-4 h-4 text-status-failed shrink-0" />
          </div>
          <span className="text-2xl font-bold text-status-failed font-mono tabular-nums mt-1 block">
            {kpiStats.red}
          </span>
          <span className="text-[11px] text-status-failed/90 mt-0.5 block">
            Vắng từ 25% trở lên · Nguy cơ cấm thi
          </span>
        </button>

        <button
          type="button"
          onClick={() => setAlertFilter((prev) => (prev === 'YELLOW' ? 'ALL' : 'YELLOW'))}
          className={`text-left p-4 rounded-[var(--radius-lg)] border transition-colors cursor-pointer bg-status-warning-bg/75 shadow-(--shadow-card) ${
            alertFilter === 'YELLOW'
              ? 'border-status-warning ring-2 ring-status-warning/25'
              : 'border-status-warning-border hover:border-status-warning'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-status-warning">Alert Vàng (20% – &lt;25%)</span>
            <AlertTriangle className="w-4 h-4 text-status-warning shrink-0" />
          </div>
          <span className="text-2xl font-bold text-status-warning font-mono tabular-nums mt-1 block">
            {kpiStats.yellow}
          </span>
          <span className="text-[11px] text-status-warning/90 mt-0.5 block">
            Vắng từ 20% đến dưới 25% · Cần nhắc nhở
          </span>
        </button>

        <button
          type="button"
          onClick={() => setAlertFilter((prev) => (prev === 'NORMAL' ? 'ALL' : 'NORMAL'))}
          className={`text-left p-4 rounded-[var(--radius-lg)] border transition-colors cursor-pointer bg-surface shadow-(--shadow-card) ${
            alertFilter === 'NORMAL'
              ? 'border-status-completed ring-2 ring-status-completed/20'
              : 'border-border-hairline hover:border-status-completed-border'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-ink-muted">An toàn (&lt; 20%)</span>
            <CheckCircle2 className="w-4 h-4 text-status-completed shrink-0" />
          </div>
          <span className="text-2xl font-bold text-status-completed font-mono tabular-nums mt-1 block">
            {kpiStats.normal}
          </span>
          <span className="text-[11px] text-ink-secondary mt-0.5 block">
            Chưa vượt ngưỡng cảnh báo vắng
          </span>
        </button>
      </div>

      {/* 3. Filter Toolbar & Main Attendance Table */}
      <section className="bg-surface rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card) overflow-hidden">
        {/* Toolbar */}
        <div className="p-4 border-b border-border-hairline bg-surface-subtle/50 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Major Group Filter */}
            <select
              value={majorFilter}
              onChange={(e) => setMajorFilter(e.target.value)}
              aria-label="Lọc theo nhóm ngành"
              className="px-3 py-1.5 text-xs font-medium bg-surface text-ink-primary border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-brand-red/25 cursor-pointer"
            >
              <option value="ALL">Tất cả nhóm ngành</option>
              <optgroup label="Theo khối ngành">
                <option value="GROUP:CS">Khối CS (Computer Science)</option>
                <option value="GROUP:BUS">Khối BUS (Business)</option>
                <option value="GROUP:MCMN">Khối MCMN (Media &amp; Comm.)</option>
                <option value="GROUP:OTHER">Chưa phân ngành</option>
              </optgroup>
              {attendanceData && attendanceData.availableMajors.length > 0 && (
                <optgroup label="Theo chuyên ngành cụ thể">
                  {attendanceData.availableMajors.map((maj) => (
                    <option key={maj} value={maj}>
                      {maj}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>

            {/* Half Filter (when semester spans multiple halves in course_list) */}
            {attendanceData && attendanceData.availableHalves.length > 1 && (
              <select
                value={halfFilter}
                onChange={(e) => setHalfFilter(e.target.value)}
                aria-label="Lọc theo Half"
                className="px-3 py-1.5 text-xs font-medium bg-surface text-ink-primary border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-brand-red/25 cursor-pointer"
              >
                <option value="ALL">Tất cả Half</option>
                {attendanceData.availableHalves.map((h) => (
                  <option key={h} value={h}>
                    {h}
                  </option>
                ))}
              </select>
            )}

            {/* Class Filter */}
            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              aria-label="Lọc theo lớp học"
              className="px-3 py-1.5 text-xs font-medium bg-surface text-ink-primary border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-brand-red/25 cursor-pointer max-w-[220px]"
            >
              <option value="ALL">
                Tất cả lớp ({attendanceData?.classesList.length || 0})
              </option>
              {attendanceData?.classesList.map((cls) => (
                <option key={cls} value={cls}>
                  {cls}
                </option>
              ))}
            </select>

            {/* Student Master List Scope Toggle */}
            <label
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[var(--radius-md)] border border-border-hairline bg-surface text-xs text-ink-secondary hover:text-ink-primary cursor-pointer select-none whitespace-nowrap"
              title="Chỉ hiển thị sinh viên có trong danh sách hồ sơ std_stt"
            >
              <input
                type="checkbox"
                checked={onlyMasterStudents}
                onChange={(e) => setOnlyMasterStudents(e.target.checked)}
                className="rounded border-border-hairline accent-brand-red cursor-pointer"
              />
              <span>Chỉ SV trong std_stt</span>
            </label>

            {/* Alert Level Segmented Control */}
            <div className="inline-flex items-center p-1 bg-surface-subtle border border-border-hairline rounded-[var(--radius-md)] text-xs">
              {(
                [
                  { id: 'ALL', label: 'Tất cả' },
                  { id: 'ALERT_ONLY', label: `Cảnh báo (${kpiStats.alerts})` },
                  { id: 'RED', label: `Đỏ ≥25% (${kpiStats.red})` },
                  { id: 'YELLOW', label: `Vàng 20–<25% (${kpiStats.yellow})` },
                ] as { id: AlertFilter; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setAlertFilter(opt.id)}
                  className={`px-2.5 py-1 rounded-[var(--radius-sm)] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    alertFilter === opt.id
                      ? 'bg-surface text-ink-primary font-semibold shadow-(--shadow-card)'
                      : 'text-ink-secondary hover:text-ink-primary'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Search Input */}
          <div className="relative w-full lg:w-72">
            <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm mã SV, tên SV, lớp, môn học..."
              aria-label="Tìm kiếm sinh viên, lớp hoặc môn học"
              className="w-full pl-9 pr-3 py-1.5 text-xs bg-surface text-ink-primary border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-brand-red/25 focus:border-brand-red"
            />
          </div>
        </div>

        {/* Table Content */}
        {isLoadingData ? (
          <div className="p-8 space-y-3" aria-busy="true">
            <div className="flex items-center gap-2.5 text-xs text-ink-secondary">
              <span className="w-3.5 h-3.5 rounded-full border-2 border-border-hairline border-t-brand-red animate-spin" />
              <span>Đang tải dữ liệu điểm danh &amp; lịch slot của kỳ {selectedTerm?.label}...</span>
            </div>
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="h-12 bg-surface-subtle rounded-[var(--radius-md)] animate-pulse" />
            ))}
          </div>
        ) : displayedRecords.length === 0 ? (
          <div className="p-8">
            <EmptyState
              icon={<ClipboardCheck className="w-6 h-6 text-ink-muted" />}
              title="Không có bản ghi điểm danh phù hợp"
              description={
                attendanceData && attendanceData.rawAttendanceCount === 0
                  ? 'Chưa có dữ liệu điểm danh trong bảng attendance cho kỳ học này.'
                  : 'Thử điều chỉnh bộ lọc nhóm ngành, mức cảnh báo hoặc từ khóa tìm kiếm.'
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-surface-subtle/80 border-b border-border-hairline text-ink-secondary font-semibold">
                <tr>
                  <th className="py-3 px-3 w-12 text-center whitespace-nowrap">STT</th>
                  <th className="py-3 px-4 min-w-[230px]">Sinh viên &amp; Liên hệ</th>
                  <th className="py-3 px-4 min-w-[200px]">Lớp &amp; Môn học</th>
                  <th className="py-3 px-4 min-w-[190px]">Tỷ lệ vắng &amp; Cảnh báo</th>
                  <th className="py-3 px-4 min-w-[320px]">Ngày &amp; Slot vắng</th>
                  <th className="py-3 px-3 w-24 text-right whitespace-nowrap">Chi tiết</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-hairline/80">
                {displayedRecords.map((row, idx) => {
                  const { pct, denom, level } = getMetrics(row);
                  const isExpanded = expandedRowIds.has(row.id);
                  const pctDisplay = pct.toFixed(1);
                  const barWidth = Math.min(100, Math.max(0, pct));

                  const rowBgClass =
                    level === 'red'
                      ? 'bg-status-failed-bg/45 hover:bg-status-failed-bg/70'
                      : level === 'yellow'
                      ? 'bg-status-warning-bg/55 hover:bg-status-warning-bg/85'
                      : 'bg-surface hover:bg-surface-subtle/60';

                  const barColorClass =
                    level === 'red'
                      ? 'bg-status-failed'
                      : level === 'yellow'
                      ? 'bg-status-warning'
                      : 'bg-status-completed';

                  const barTrackClass =
                    level === 'red'
                      ? 'bg-rose-200/80'
                      : level === 'yellow'
                      ? 'bg-amber-200/80'
                      : 'bg-slate-200';

                  const inlineLimit = 4;
                  const visibleAbsent = row.absentSessions.slice(0, inlineLimit);
                  const hiddenCount = Math.max(0, row.absentSessions.length - inlineLimit);

                  return (
                    <React.Fragment key={row.id}>
                      <tr
                        onClick={() => row.absentSessions.length > 0 && toggleExpandRow(row.id)}
                        className={`transition-colors ${rowBgClass} ${
                          row.absentSessions.length > 0 ? 'cursor-pointer' : ''
                        }`}
                      >
                        {/* STT */}
                        <td className="py-3.5 px-3 text-center font-mono tabular-nums text-ink-muted">
                          {idx + 1}
                        </td>

                        {/* Sinh viên & Liên hệ */}
                        <td className="py-3.5 px-4 align-top">
                          <div className="space-y-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {row.student && onSelectStudent ? (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onSelectStudent(row.student!);
                                  }}
                                  title="Mở hồ sơ & lộ trình 9 kỳ của sinh viên này"
                                  className="font-semibold text-ink-primary hover:text-brand-red hover:underline inline-flex items-center gap-1 text-left cursor-pointer"
                                >
                                  <span>{row.fullName}</span>
                                  <ExternalLink className="w-3 h-3 text-ink-muted shrink-0" />
                                </button>
                              ) : (
                                <span className="font-semibold text-ink-primary">{row.fullName}</span>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-ink-secondary">
                              <span className="font-mono font-semibold text-ink-primary">
                                {row.studentCode}
                              </span>
                              <span aria-hidden="true" className="text-ink-muted">·</span>
                              <span className="font-medium">{row.majorDisplay}</span>
                            </div>

                            {(row.phone || row.email) && (
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-ink-muted">
                                {row.phone && (
                                  <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                                    <Phone className="w-3 h-3 shrink-0" />
                                    <span>{row.phone}</span>
                                  </span>
                                )}
                                {row.email && (
                                  <span
                                    className="inline-flex items-center gap-1 font-mono truncate max-w-[200px]"
                                    title={row.email}
                                  >
                                    <Mail className="w-3 h-3 shrink-0" />
                                    <span className="truncate">{row.email}</span>
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        </td>

                        {/* Lớp & Môn học */}
                        <td className="py-3.5 px-4 align-top">
                          <div className="space-y-1">
                            <div className="font-mono font-bold text-ink-primary">
                              {row.className}
                            </div>
                            <div className="text-[11px] text-ink-secondary leading-snug">
                              {row.subjectCode && (
                                <span className="font-mono font-semibold text-ink-primary mr-1.5">
                                  {row.subjectCode}
                                </span>
                              )}
                              <span>{row.subjectName !== row.subjectCode ? row.subjectName : ''}</span>
                            </div>
                            {row.courseLecturers && (
                              <div className="text-[11px] text-ink-muted">
                                GV: {row.courseLecturers}
                              </div>
                            )}
                          </div>
                        </td>

                        {/* Tỷ lệ vắng & Cảnh báo */}
                        <td className="py-3.5 px-4 align-top">
                          <div className="space-y-1.5 max-w-[210px]">
                            <div className="flex items-baseline justify-between gap-2">
                              <span
                                className={`font-mono tabular-nums text-sm font-bold ${
                                  level === 'red'
                                    ? 'text-status-failed'
                                    : level === 'yellow'
                                    ? 'text-status-warning'
                                    : 'text-status-completed'
                                }`}
                              >
                                {pctDisplay}%
                              </span>
                              <span className="font-mono tabular-nums text-[11px] text-ink-secondary">
                                {row.absentCount} / {denom} buổi
                              </span>
                            </div>

                            {/* Sleek progress bar */}
                            <div className={`w-full h-1.5 rounded-full overflow-hidden ${barTrackClass}`}>
                              <div
                                className={`h-full rounded-full transition-all ${barColorClass}`}
                                style={{ width: `${barWidth}%` }}
                              />
                            </div>

                            <div className="flex items-center justify-between gap-2 pt-0.5">
                              {level === 'red' ? (
                                <StatusBadge
                                  variant="failed"
                                  icon={<ShieldAlert className="w-3 h-3" />}
                                >
                                  Alert Đỏ · ≥ 25%
                                </StatusBadge>
                              ) : level === 'yellow' ? (
                                <StatusBadge
                                  variant="warning"
                                  icon={<AlertTriangle className="w-3 h-3" />}
                                >
                                  Alert Vàng · 20–25%
                                </StatusBadge>
                              ) : (
                                <StatusBadge
                                  variant="completed"
                                  icon={<CheckCircle2 className="w-3 h-3" />}
                                >
                                  Bình thường
                                </StatusBadge>
                              )}
                            </div>

                            {calcMode === 'total_sessions' && row.takenCount !== denom && (
                              <p className="text-[10px] text-ink-muted font-mono tabular-nums">
                                Đã học: {row.takenCount}/{row.totalClassSessions} ({row.pctTaken.toFixed(1)}% đã học)
                              </p>
                            )}
                          </div>
                        </td>

                        {/* Ngày & Slot vắng */}
                        <td className="py-3.5 px-4 align-top">
                          {row.absentSessions.length === 0 ? (
                            <span className="text-ink-muted italic">Không có buổi vắng</span>
                          ) : (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {visibleAbsent.map((sess) => {
                                const chipTone =
                                  level === 'red'
                                    ? 'bg-white/85 border-status-failed-border text-status-failed'
                                    : level === 'yellow'
                                    ? 'bg-white/85 border-status-warning-border text-status-warning'
                                    : 'bg-surface-subtle border-border-hairline text-ink-primary';

                                const tooltipParts = [
                                  `${sess.dayOfWeek ? `${sess.dayOfWeek}, ` : ''}${sess.dateDisplay}`,
                                  sess.slotLabel !== '—' ? sess.slotLabel : null,
                                  sess.room ? `Phòng ${sess.room}` : null,
                                  sess.sessionTitle || null,
                                  sess.note ? `Ghi chú: ${sess.note}` : null,
                                ].filter(Boolean);

                                return (
                                  <span
                                    key={sess.id}
                                    title={tooltipParts.join(' · ')}
                                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-[var(--radius-sm)] border text-[11px] font-mono tabular-nums leading-none ${chipTone}`}
                                  >
                                    <span className="font-semibold">{sess.shortDate}</span>
                                    {sess.slotLabel !== '—' && (
                                      <>
                                        <span aria-hidden="true" className="opacity-40">·</span>
                                        <span>{sess.slotLabel}</span>
                                      </>
                                    )}
                                  </span>
                                );
                              })}

                              {hiddenCount > 0 && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    toggleExpandRow(row.id);
                                  }}
                                  className="px-2 py-1 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-[11px] font-mono font-semibold text-ink-secondary hover:text-ink-primary hover:bg-surface-subtle transition-colors cursor-pointer"
                                >
                                  {isExpanded ? 'Thu gọn' : `+${hiddenCount} buổi`}
                                </button>
                              )}
                            </div>
                          )}
                        </td>

                        {/* Expand action */}
                        <td className="py-3.5 px-3 text-right align-top">
                          {row.absentSessions.length > 0 && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleExpandRow(row.id);
                              }}
                              aria-expanded={isExpanded}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-[var(--radius-sm)] text-[11px] font-medium text-ink-secondary hover:text-ink-primary hover:bg-surface/80 transition-colors cursor-pointer"
                            >
                              {isExpanded ? (
                                <>
                                  <ChevronDown className="w-3.5 h-3.5" />
                                  <span>Ẩn</span>
                                </>
                              ) : (
                                <>
                                  <ChevronRight className="w-3.5 h-3.5" />
                                  <span>Xem ({row.absentSessions.length})</span>
                                </>
                              )}
                            </button>
                          )}
                        </td>
                      </tr>

                      {/* Expanded Chronological Absence Timeline Sub-row */}
                      {isExpanded && row.absentSessions.length > 0 && (
                        <tr className="bg-surface-subtle/65">
                          <td colSpan={6} className="px-6 py-4 border-t border-border-hairline">
                            <div className="space-y-2.5">
                              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                <div className="font-semibold text-ink-primary flex items-center gap-2">
                                  <Calendar className="w-3.5 h-3.5 text-brand-red" />
                                  <span>
                                    Lịch sử các buổi vắng — {row.fullName} ({row.studentCode}) · {row.className}
                                  </span>
                                </div>
                                <span className="text-[11px] text-ink-muted font-mono tabular-nums">
                                  Tổng {row.absentSessions.length} buổi vắng ({row.presentCount} có mặt · {row.futureCount} chưa học)
                                </span>
                              </div>

                              <div className="bg-surface rounded-[var(--radius-md)] border border-border-hairline overflow-x-auto">
                                <table className="w-full text-[11px] text-left border-collapse">
                                  <thead className="bg-surface-subtle/80 border-b border-border-hairline text-ink-secondary font-semibold">
                                    <tr>
                                      <th className="py-2 px-3 w-12 text-center">STT</th>
                                      <th className="py-2 px-3 whitespace-nowrap">Ngày vắng</th>
                                      <th className="py-2 px-3 whitespace-nowrap">Slot</th>
                                      <th className="py-2 px-3 whitespace-nowrap">Phòng</th>
                                      <th className="py-2 px-3 min-w-[160px]">Giảng viên</th>
                                      <th className="py-2 px-3 min-w-[200px]">Nội dung buổi học</th>
                                      <th className="py-2 px-3 min-w-[140px]">Ghi chú điểm danh</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-border-hairline/70">
                                    {row.absentSessions.map((sess, sIdx) => (
                                      <tr key={sess.id} className="hover:bg-surface-subtle/40">
                                        <td className="py-2 px-3 text-center font-mono tabular-nums text-ink-muted">
                                          {sIdx + 1}
                                        </td>
                                        <td className="py-2 px-3 font-mono tabular-nums font-semibold text-ink-primary whitespace-nowrap">
                                          {sess.dayOfWeek ? `${sess.dayOfWeek}, ` : ''}
                                          {sess.dateDisplay}
                                        </td>
                                        <td className="py-2 px-3 whitespace-nowrap">
                                          <span className="inline-flex items-center gap-1 font-mono font-semibold text-ink-primary">
                                            <Clock className="w-3 h-3 text-ink-muted" />
                                            <span>{sess.slotLabel}</span>
                                          </span>
                                        </td>
                                        <td className="py-2 px-3 font-mono text-ink-secondary whitespace-nowrap">
                                          {sess.room ? (
                                            <span className="inline-flex items-center gap-1">
                                              <MapPin className="w-3 h-3 text-ink-muted" />
                                              <span>{sess.room}</span>
                                            </span>
                                          ) : (
                                            '—'
                                          )}
                                        </td>
                                        <td className="py-2 px-3 text-ink-secondary">
                                          {sess.lecturer ? (
                                            <span className="inline-flex items-center gap-1">
                                              <User className="w-3 h-3 text-ink-muted shrink-0" />
                                              <span>{sess.lecturer}</span>
                                            </span>
                                          ) : (
                                            '—'
                                          )}
                                        </td>
                                        <td className="py-2 px-3 text-ink-secondary">
                                          {sess.sessionTitle || '—'}
                                        </td>
                                        <td className="py-2 px-3 text-ink-muted">
                                          {sess.note || sess.rawStatus || '—'}
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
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
      </section>
    </div>
  );
};
