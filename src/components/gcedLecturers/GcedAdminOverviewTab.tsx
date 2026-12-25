import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  Eye,
  FileSpreadsheet,
  Lock,
  Search,
  ShieldAlert,
  Unlock,
  Users,
} from 'lucide-react';
import {
  GCED_POSITION_MAP,
  GCED_POSITION_OPTIONS,
  GcedCodBooking,
  GcedLecturerOverviewRow,
  GcedPayrollCycle,
  GcedPositionType,
  GcedTutoringBooking,
} from '../../types/gcedAdmin';
import {
  exportGcedHoursSummaryCsv,
  formatHours,
  isDateInRange,
} from '../../services/gcedAdminService';
import { Button, EmptyState, SectionCard, StatCard } from '../ui';

type QuickFilter = 'all' | 'active' | 'programme_head' | 'unit_chair' | 'pending' | 'locked';
type SummaryScope = 'cycle' | 'term' | 'all';
type SummaryStatusMode = 'combined' | 'approved_only';
type SummarySortKey = 'total' | 'cod' | 'tutor' | 'name';

interface GcedAdminOverviewTabProps {
  rows: GcedLecturerOverviewRow[];
  codBookings: GcedCodBooking[];
  tutoringBookings: GcedTutoringBooking[];
  cycle: GcedPayrollCycle;
  termCode: string;
  onInspectLecturer: (row: GcedLecturerOverviewRow) => void;
  onOpenApprovalsForLecturer: (lecturerUser?: string) => void;
  onQuickChangePosition: (row: GcedLecturerOverviewRow, nextPos: GcedPositionType) => Promise<void>;
  savingRoleUser: string | null;
}

export const GcedAdminOverviewTab: React.FC<GcedAdminOverviewTabProps> = ({
  rows,
  codBookings,
  tutoringBookings,
  cycle,
  termCode,
  onInspectLecturer,
  onOpenApprovalsForLecturer,
  onQuickChangePosition,
  savingRoleUser,
}) => {
  const [search, setSearch] = useState('');
  const [quickFilter, setQuickFilter] = useState<QuickFilter>('all');
  const [summaryScope, setSummaryScope] = useState<SummaryScope>('cycle');
  const [summaryStatusMode, setSummaryStatusMode] = useState<SummaryStatusMode>('combined');
  const [summarySort, setSummarySort] = useState<{ key: SummarySortKey; dir: 'asc' | 'desc' }>({
    key: 'total',
    dir: 'desc',
  });
  const [hideZeroRows, setHideZeroRows] = useState<boolean>(false);

  const kpis = useMemo(() => {
    const activeCount = rows.filter((r) => r.profile.isActiveInTerm).length;
    const totalPending = rows.reduce((s, r) => s + r.totalPending, 0);
    const pendingTut = rows.reduce((s, r) => s + r.pendingTutoring, 0);
    const pendingCod = rows.reduce((s, r) => s + r.pendingCod, 0);
    const pendingLog = rows.reduce((s, r) => s + r.pendingLogistics, 0);
    const partialLog = rows.reduce((s, r) => s + r.partialLogistics, 0);

    const quotaRows = rows.filter((r) => r.role.require_cod_tutor_hours);
    const quotaMet = quotaRows.filter((r) => r.isTeachingReportUnlocked).length;
    const chairCount = rows.filter((r) => r.role.position === 'unit_chair').length;
    const headCount = rows.filter((r) => r.role.position === 'programme_head').length;

    const totalStudentReports = rows.reduce((s, r) => s + r.studentReportsCount, 0);
    const totalClassReports = rows.reduce((s, r) => s + r.classReportsCount, 0);
    const totalAtRisk = rows.reduce((s, r) => s + r.atRiskStudentsCount, 0);

    const totalCycleHours = rows.reduce((s, r) => s + r.cycleCombinedHours, 0);
    const totalApprovedHours = rows.reduce((s, r) => s + r.cycleApprovedOnlyHours, 0);

    return {
      totalLecturers: rows.length,
      activeCount,
      totalPending,
      pendingTut,
      pendingCod,
      pendingLog,
      partialLog,
      quotaTotal: quotaRows.length,
      quotaMet,
      chairCount,
      headCount,
      totalStudentReports,
      totalClassReports,
      totalAtRisk,
      totalCycleHours,
      totalApprovedHours,
    };
  }, [rows]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (quickFilter === 'active' && !r.profile.isActiveInTerm) return false;
      if (quickFilter === 'programme_head' && r.role.position !== 'programme_head') return false;
      if (quickFilter === 'unit_chair' && r.role.position !== 'unit_chair') return false;
      if (quickFilter === 'pending' && r.totalPending === 0) return false;
      if (quickFilter === 'locked' && r.isTeachingReportUnlocked) return false;
      if (!q) return true;
      const haystack = [
        r.profile.fullName,
        r.profile.displayHandle,
        r.profile.emailFpt,
        r.profile.major,
        GCED_POSITION_MAP[r.role.position].label,
        ...r.classes.map((c) => c.className),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [rows, search, quickFilter]);

  const filterButtons: Array<{ id: QuickFilter; label: string; count: number }> = [
    { id: 'all', label: 'Tất cả', count: rows.length },
    { id: 'active', label: 'Đang dạy kỳ này', count: kpis.activeCount },
    { id: 'programme_head', label: 'Programme Head', count: kpis.headCount },
    { id: 'unit_chair', label: 'Unit Chair', count: kpis.chairCount },
    { id: 'pending', label: 'Chờ duyệt', count: rows.filter((r) => r.totalPending > 0).length },
    { id: 'locked', label: 'Chưa đủ 8h', count: rows.filter((r) => !r.isTeachingReportUnlocked).length },
  ];

  // Detailed COD / Tutor / Total hours summary per lecturer
  const summaryData = useMemo(() => {
    const matchesScope = (bookingTerm: string, bookingDate: string) => {
      if (summaryScope === 'cycle') return isDateInRange(bookingDate, cycle.start, cycle.end);
      if (summaryScope === 'term') return bookingTerm === termCode;
      return true;
    };

    const computed = rows.map((row) => {
      const user = row.profile.localUser;
      const myCod = codBookings.filter(
        (b) =>
          b.lecturer_user === user &&
          (b.status === 'approved' || b.status === 'pending_approval') &&
          matchesScope(b.term_code, b.booking_date)
      );
      const myTut = tutoringBookings.filter(
        (b) =>
          b.lecturer_user === user &&
          (b.status === 'approved' || b.status === 'pending_approval') &&
          matchesScope(b.term_code, b.booking_date)
      );

      const codApproved = myCod
        .filter((b) => b.status === 'approved')
        .reduce((s, b) => s + (Number(b.total_hours) || 0), 0);
      const codPending = myCod
        .filter((b) => b.status === 'pending_approval')
        .reduce((s, b) => s + (Number(b.total_hours) || 0), 0);
      const codApprovedCount = myCod.filter((b) => b.status === 'approved').length;
      const codPendingCount = myCod.filter((b) => b.status === 'pending_approval').length;

      const tutorApproved = myTut
        .filter((b) => b.status === 'approved')
        .reduce((s, b) => s + (Number(b.total_hours) || 0), 0);
      const tutorPending = myTut
        .filter((b) => b.status === 'pending_approval')
        .reduce((s, b) => s + (Number(b.total_hours) || 0), 0);
      const tutorApprovedCount = myTut.filter((b) => b.status === 'approved').length;
      const tutorPendingCount = myTut.filter((b) => b.status === 'pending_approval').length;

      const codTotal = summaryStatusMode === 'approved_only' ? codApproved : codApproved + codPending;
      const tutorTotal =
        summaryStatusMode === 'approved_only' ? tutorApproved : tutorApproved + tutorPending;
      const codCount =
        summaryStatusMode === 'approved_only' ? codApprovedCount : codApprovedCount + codPendingCount;
      const tutorCount =
        summaryStatusMode === 'approved_only'
          ? tutorApprovedCount
          : tutorApprovedCount + tutorPendingCount;
      const grandApproved = codApproved + tutorApproved;
      const grandPending = summaryStatusMode === 'approved_only' ? 0 : codPending + tutorPending;
      const grandTotal = codTotal + tutorTotal;

      const enforced = row.role.require_cod_tutor_hours;
      const target = enforced ? Math.max(0, Number(row.role.min_required_hours) || 8) : 0;
      const missing = enforced ? Math.max(0, target - grandTotal) : 0;
      const quotaStatus = !enforced
        ? 'Miễn ràng'
        : grandTotal >= target
        ? `Đạt (${formatHours(target)}h)`
        : `Thiếu ${formatHours(missing)}h`;

      return {
        row,
        codApproved,
        codPending: summaryStatusMode === 'approved_only' ? 0 : codPending,
        codTotal,
        codCount,
        tutorApproved,
        tutorPending: summaryStatusMode === 'approved_only' ? 0 : tutorPending,
        tutorTotal,
        tutorCount,
        grandApproved,
        grandPending,
        grandTotal,
        enforced,
        target,
        missing,
        quotaStatus,
      };
    });

    const visible = hideZeroRows ? computed.filter((item) => item.grandTotal > 0) : computed;

    visible.sort((a, b) => {
      const mul = summarySort.dir === 'asc' ? 1 : -1;
      if (summarySort.key === 'name') {
        return a.row.profile.fullName.localeCompare(b.row.profile.fullName) * mul;
      }
      if (summarySort.key === 'cod') {
        if (a.codTotal !== b.codTotal) return (a.codTotal - b.codTotal) * mul;
      } else if (summarySort.key === 'tutor') {
        if (a.tutorTotal !== b.tutorTotal) return (a.tutorTotal - b.tutorTotal) * mul;
      } else {
        if (a.grandTotal !== b.grandTotal) return (a.grandTotal - b.grandTotal) * mul;
      }
      return a.row.profile.fullName.localeCompare(b.row.profile.fullName);
    });

    const totals = visible.reduce(
      (acc, r) => ({
        codApproved: acc.codApproved + r.codApproved,
        codPending: acc.codPending + r.codPending,
        codTotal: acc.codTotal + r.codTotal,
        codCount: acc.codCount + r.codCount,
        tutorApproved: acc.tutorApproved + r.tutorApproved,
        tutorPending: acc.tutorPending + r.tutorPending,
        tutorTotal: acc.tutorTotal + r.tutorTotal,
        tutorCount: acc.tutorCount + r.tutorCount,
        grandApproved: acc.grandApproved + r.grandApproved,
        grandPending: acc.grandPending + r.grandPending,
        grandTotal: acc.grandTotal + r.grandTotal,
      }),
      {
        codApproved: 0,
        codPending: 0,
        codTotal: 0,
        codCount: 0,
        tutorApproved: 0,
        tutorPending: 0,
        tutorTotal: 0,
        tutorCount: 0,
        grandApproved: 0,
        grandPending: 0,
        grandTotal: 0,
      }
    );

    const maxTotal = visible.reduce((m, r) => Math.max(m, r.grandTotal), 0);

    return { items: visible, totals, maxTotal, totalAllLecturers: computed.length };
  }, [rows, codBookings, tutoringBookings, summaryScope, summaryStatusMode, cycle, termCode, summarySort, hideZeroRows]);

  const toggleSummarySort = (key: SummarySortKey) => {
    setSummarySort((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === 'desc' ? 'asc' : 'desc' }
        : { key, dir: key === 'name' ? 'asc' : 'desc' }
    );
  };

  const renderSortIcon = (key: SummarySortKey) => {
    if (summarySort.key !== key) return null;
    return summarySort.dir === 'asc' ? (
      <ArrowUp className="w-3 h-3 inline ml-1" />
    ) : (
      <ArrowDown className="w-3 h-3 inline ml-1" />
    );
  };

  const summaryScopeLabel =
    summaryScope === 'cycle'
      ? `Chu kỳ ${cycle.shortLabel}`
      : summaryScope === 'term'
      ? `Học kỳ ${termCode}`
      : 'Tất cả thời gian';

  return (
    <div className="space-y-4">
      {/* 5 KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <StatCard
          label="GCED Lecturers"
          value={kpis.totalLecturers}
          sublabel={`${kpis.activeCount} dạy EGC/GCS`}
          icon={<Users className="w-4 h-4" />}
          accent="neutral"
        />
        <StatCard
          label="Pending Approvals"
          value={kpis.totalPending}
          sublabel={`Tut ${kpis.pendingTut} · COD ${kpis.pendingCod} · Log ${kpis.pendingLog}${
            kpis.partialLog > 0 ? ` (${kpis.partialLog} 1 phần)` : ''
          }`}
          icon={<ClipboardCheck className="w-4 h-4" />}
          accent={kpis.totalPending > 0 ? 'warning' : 'completed'}
        />
        <StatCard
          label="Unit Chair 8h Quota"
          value={`${kpis.quotaMet}/${kpis.quotaTotal}`}
          sublabel={`${kpis.chairCount} Unit Chair · ${termCode}`}
          icon={<ShieldAlert className="w-4 h-4" />}
          accent={
            kpis.quotaTotal > 0 && kpis.quotaMet < kpis.quotaTotal ? 'failed' : 'completed'
          }
        />
        <StatCard
          label="Weekly Reports"
          value={kpis.totalStudentReports + kpis.totalClassReports}
          sublabel={`SV ${kpis.totalStudentReports} · Lớp ${kpis.totalClassReports}`}
          icon={<FileSpreadsheet className="w-4 h-4" />}
          accent="studying"
        />
        <StatCard
          label="Cycle COD + Tutoring"
          value={`${formatHours(kpis.totalCycleHours)}h`}
          sublabel={`Đã duyệt ${formatHours(kpis.totalApprovedHours)}h`}
          icon={<Clock className="w-4 h-4" />}
          accent="completed"
        />
      </div>

      {/* Pending Queue Action Strip */}
      {kpis.totalPending > 0 && (
        <div className="bg-amber-50/90 border border-amber-200 rounded-[var(--radius-lg)] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-2.5 text-amber-950">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5 sm:mt-0" />
            <div className="text-xs leading-relaxed">
              Có{' '}
              <strong className="font-mono tabular-nums">{kpis.totalPending}</strong> yêu cầu cần
              Admin xử lý ({kpis.pendingTut} Tutoring · {kpis.pendingCod} COD ·{' '}
              {kpis.pendingLog} Logistics chờ
              {kpis.partialLog > 0 ? ` · ${kpis.partialLog} Logistics duyệt 1 phần` : ''}). Sau khi
              duyệt, giờ sẽ tự động tính vào báo cáo.
            </div>
          </div>
          <Button
            variant="primary"
            size="sm"
            className="whitespace-nowrap shrink-0"
            onClick={() => onOpenApprovalsForLecturer(undefined)}
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
            <span>Mở hàng chờ duyệt ({kpis.totalPending})</span>
          </Button>
        </div>
      )}

      {/* COD / Tutor / Total Summary Table */}
      <SectionCard padding="none" className="overflow-hidden">
        <div className="px-4 py-3.5 border-b border-border-hairline flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-brand-navy tracking-tight">
              Bảng thống kê giờ COD · Tutor · Total
            </h2>
            <p className="text-[11px] text-ink-secondary mt-0.5">
              Phạm vi: <strong className="text-ink-primary">{summaryScopeLabel}</strong> ·{' '}
              {summaryStatusMode === 'combined'
                ? 'Tính cả Đã duyệt & Chờ duyệt (bỏ qua Nháp / Từ chối)'
                : 'Chỉ tính các buổi Đã duyệt'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Scope Segmented Toggle */}
            <div className="inline-flex items-center rounded-[var(--radius-sm)] border border-border-hairline bg-surface-subtle p-0.5">
              {(
                [
                  { id: 'cycle', label: `Chu kỳ ${cycle.shortLabel}` },
                  { id: 'term', label: `Kỳ ${termCode}` },
                  { id: 'all', label: 'Tất cả' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSummaryScope(opt.id)}
                  className={`px-2.5 py-1 rounded-[calc(var(--radius-sm)-2px)] text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    summaryScope === opt.id
                      ? 'bg-surface text-brand-navy shadow-sm'
                      : 'text-ink-secondary hover:text-ink-primary'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* Status Mode Toggle */}
            <div className="inline-flex items-center rounded-[var(--radius-sm)] border border-border-hairline bg-surface-subtle p-0.5">
              <button
                type="button"
                onClick={() => setSummaryStatusMode('combined')}
                className={`px-2.5 py-1 rounded-[calc(var(--radius-sm)-2px)] text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  summaryStatusMode === 'combined'
                    ? 'bg-surface text-ink-primary shadow-sm'
                    : 'text-ink-secondary hover:text-ink-primary'
                }`}
              >
                Duyệt + Chờ
              </button>
              <button
                type="button"
                onClick={() => setSummaryStatusMode('approved_only')}
                className={`px-2.5 py-1 rounded-[calc(var(--radius-sm)-2px)] text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  summaryStatusMode === 'approved_only'
                    ? 'bg-surface text-emerald-700 shadow-sm'
                    : 'text-ink-secondary hover:text-ink-primary'
                }`}
              >
                Chỉ Đã duyệt
              </button>
            </div>

            <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-ink-secondary px-2 py-1 rounded-[var(--radius-sm)] border border-border-hairline bg-surface cursor-pointer select-none whitespace-nowrap">
              <input
                type="checkbox"
                checked={hideZeroRows}
                onChange={(e) => setHideZeroRows(e.target.checked)}
                className="accent-brand-navy cursor-pointer"
              />
              <span>Ẩn GV 0h</span>
            </label>

            <Button
              variant="outline"
              size="sm"
              className="whitespace-nowrap shrink-0"
              disabled={summaryData.items.length === 0}
              onClick={() =>
                exportGcedHoursSummaryCsv(
                  summaryData.items.map((it) => ({
                    fullName: it.row.profile.fullName,
                    handle: it.row.profile.displayHandle,
                    positionLabel: GCED_POSITION_MAP[it.row.role.position].label,
                    codApproved: it.codApproved,
                    codPending: it.codPending,
                    codTotal: it.codTotal,
                    codCount: it.codCount,
                    tutorApproved: it.tutorApproved,
                    tutorPending: it.tutorPending,
                    tutorTotal: it.tutorTotal,
                    tutorCount: it.tutorCount,
                    grandApproved: it.grandApproved,
                    grandPending: it.grandPending,
                    grandTotal: it.grandTotal,
                    quotaStatus: it.quotaStatus,
                  })),
                  summaryScopeLabel,
                  termCode
                )
              }
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </Button>
          </div>
        </div>

        {/* Legend Strip */}
        <div className="px-4 py-2 bg-surface-subtle/50 border-b border-border-hairline flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-secondary">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-violet-600 inline-block" />
              <span>COD</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-sky-600 inline-block" />
              <span>Tutor</span>
            </span>
            <span className="text-ink-muted">·</span>
            <span>Bấm vào tiêu đề cột để sắp xếp</span>
          </div>
          <span className="font-mono tabular-nums text-ink-muted">
            {summaryData.items.length}/{summaryData.totalAllLecturers} giảng viên
          </span>
        </div>

        {summaryData.items.length === 0 ? (
          <div className="p-6 text-center text-xs text-ink-muted">
            Không có giảng viên nào có giờ COD hoặc Tutoring trong phạm vi đã chọn.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-surface-subtle border-b border-border-hairline text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                  <th className="py-2.5 pl-4 pr-2 w-10 text-center">#</th>
                  <th className="py-2.5 px-3 min-w-[210px]">
                    <button
                      type="button"
                      onClick={() => toggleSummarySort('name')}
                      className="uppercase font-bold hover:text-brand-navy transition-colors cursor-pointer"
                    >
                      Giảng viên{renderSortIcon('name')}
                    </button>
                  </th>
                  <th className="py-2.5 px-3 text-right min-w-[140px]">
                    <button
                      type="button"
                      onClick={() => toggleSummarySort('cod')}
                      className="uppercase font-bold hover:text-violet-700 transition-colors cursor-pointer"
                    >
                      COD{renderSortIcon('cod')}
                    </button>
                  </th>
                  <th className="py-2.5 px-3 text-right min-w-[140px]">
                    <button
                      type="button"
                      onClick={() => toggleSummarySort('tutor')}
                      className="uppercase font-bold hover:text-sky-700 transition-colors cursor-pointer"
                    >
                      Tutor{renderSortIcon('tutor')}
                    </button>
                  </th>
                  <th className="py-2.5 px-3 text-right min-w-[190px]">
                    <button
                      type="button"
                      onClick={() => toggleSummarySort('total')}
                      className="uppercase font-bold hover:text-brand-navy transition-colors cursor-pointer"
                    >
                      Total{renderSortIcon('total')}
                    </button>
                  </th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap w-[140px]">Định mức</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-hairline text-xs">
                {summaryData.items.map((item, idx) => {
                  const barScale =
                    summaryData.maxTotal > 0 ? (item.grandTotal / summaryData.maxTotal) * 100 : 0;
                  const codShare =
                    item.grandTotal > 0 ? (item.codTotal / item.grandTotal) * barScale : 0;
                  const tutorShare =
                    item.grandTotal > 0 ? (item.tutorTotal / item.grandTotal) * barScale : 0;

                  return (
                    <tr
                      key={item.row.profile.localUser}
                      onClick={() => onInspectLecturer(item.row)}
                      className="transition-colors hover:bg-surface-subtle/70 cursor-pointer"
                    >
                      <td className="py-3 pl-4 pr-2 text-center font-mono tabular-nums text-[11px] text-ink-muted">
                        {idx + 1}
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-semibold text-ink-primary">
                          {item.row.profile.fullName}
                          {item.row.profile.isFallback && (
                            <span
                              className="ml-0.5 text-amber-600 font-bold"
                              title="Tên fallback (không lấy từ core_people)"
                            >
                              (*)
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-ink-muted mt-0.5">
                          <span className="font-mono">{item.row.profile.displayHandle}</span>
                          <span aria-hidden="true"> · </span>
                          <span>{GCED_POSITION_MAP[item.row.role.position].shortLabel}</span>
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        <div
                          className={`text-sm font-bold ${
                            item.codTotal > 0 ? 'text-violet-700' : 'text-ink-muted/60'
                          }`}
                        >
                          {item.codTotal > 0 ? `${formatHours(item.codTotal)}h` : '—'}
                        </div>
                        {item.codTotal > 0 && (
                          <div className="text-[10.5px] font-sans text-ink-muted mt-0.5">
                            {item.codCount} lượt · Duyệt {formatHours(item.codApproved)}h
                            {item.codPending > 0 ? (
                              <span className="text-amber-700 font-medium">
                                {' '}
                                · Chờ {formatHours(item.codPending)}h
                              </span>
                            ) : null}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        <div
                          className={`text-sm font-bold ${
                            item.tutorTotal > 0 ? 'text-sky-700' : 'text-ink-muted/60'
                          }`}
                        >
                          {item.tutorTotal > 0 ? `${formatHours(item.tutorTotal)}h` : '—'}
                        </div>
                        {item.tutorTotal > 0 && (
                          <div className="text-[10.5px] font-sans text-ink-muted mt-0.5">
                            {item.tutorCount} lượt · Duyệt {formatHours(item.tutorApproved)}h
                            {item.tutorPending > 0 ? (
                              <span className="text-amber-700 font-medium">
                                {' '}
                                · Chờ {formatHours(item.tutorPending)}h
                              </span>
                            ) : null}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right">
                        <div className="flex items-baseline justify-end gap-2 font-mono tabular-nums">
                          <span
                            className={`text-sm font-extrabold ${
                              item.grandTotal > 0 ? 'text-brand-navy' : 'text-ink-muted/60'
                            }`}
                          >
                            {item.grandTotal > 0 ? `${formatHours(item.grandTotal)}h` : '0h'}
                          </span>
                        </div>
                        {item.grandTotal > 0 && (
                          <>
                            <div className="mt-1 h-1.5 w-full rounded-full bg-surface-subtle overflow-hidden flex justify-end">
                              <div
                                className="h-full bg-violet-600 transition-all"
                                style={{ width: `${codShare}%` }}
                              />
                              <div
                                className="h-full bg-sky-600 transition-all"
                                style={{ width: `${tutorShare}%` }}
                              />
                            </div>
                            <div className="text-[10.5px] text-ink-muted mt-0.5">
                              Duyệt {formatHours(item.grandApproved)}h
                              {item.grandPending > 0 ? (
                                <span className="text-amber-700 font-medium">
                                  {' '}
                                  · Chờ {formatHours(item.grandPending)}h
                                </span>
                              ) : null}
                            </div>
                          </>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {!item.enforced ? (
                          <span className="text-[11px] text-ink-muted">Miễn ràng</span>
                        ) : item.grandTotal >= item.target ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span className="font-mono tabular-nums">
                              Đạt {formatHours(item.target)}h
                            </span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand-red">
                            <Lock className="w-3.5 h-3.5" />
                            <span className="font-mono tabular-nums">
                              Thiếu {formatHours(item.missing)}h
                            </span>
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-surface-subtle border-t-2 border-border-hairline text-xs font-bold text-brand-navy">
                  <td className="py-3 pl-4 pr-2 text-center">—</td>
                  <td className="py-3 px-3">
                    Tổng cộng ({summaryData.items.length} giảng viên)
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-violet-800">
                    <div className="text-sm">{formatHours(summaryData.totals.codTotal)}h</div>
                    <div className="text-[10.5px] font-sans font-normal text-ink-secondary">
                      {summaryData.totals.codCount} lượt · Duyệt{' '}
                      {formatHours(summaryData.totals.codApproved)}h
                      {summaryData.totals.codPending > 0
                        ? ` · Chờ ${formatHours(summaryData.totals.codPending)}h`
                        : ''}
                    </div>
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-sky-800">
                    <div className="text-sm">{formatHours(summaryData.totals.tutorTotal)}h</div>
                    <div className="text-[10.5px] font-sans font-normal text-ink-secondary">
                      {summaryData.totals.tutorCount} lượt · Duyệt{' '}
                      {formatHours(summaryData.totals.tutorApproved)}h
                      {summaryData.totals.tutorPending > 0
                        ? ` · Chờ ${formatHours(summaryData.totals.tutorPending)}h`
                        : ''}
                    </div>
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-brand-navy">
                    <div className="text-sm">{formatHours(summaryData.totals.grandTotal)}h</div>
                    <div className="text-[10.5px] font-sans font-normal text-ink-secondary">
                      Duyệt {formatHours(summaryData.totals.grandApproved)}h
                      {summaryData.totals.grandPending > 0
                        ? ` · Chờ ${formatHours(summaryData.totals.grandPending)}h`
                        : ''}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-right text-[11px] font-normal text-ink-muted">
                    COD{' '}
                    {summaryData.totals.grandTotal > 0
                      ? Math.round(
                          (summaryData.totals.codTotal / summaryData.totals.grandTotal) * 100
                        )
                      : 0}
                    % · Tutor{' '}
                    {summaryData.totals.grandTotal > 0
                      ? Math.round(
                          (summaryData.totals.tutorTotal / summaryData.totals.grandTotal) * 100
                        )
                      : 0}
                    %
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </SectionCard>

      {/* Main Matrix Card */}
      <SectionCard padding="none" className="overflow-hidden">
        <div className="px-4 py-3 border-b border-border-hairline flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {filterButtons.map((btn) => {
              const active = quickFilter === btn.id;
              return (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => setQuickFilter(btn.id)}
                  className={`px-2.5 py-1.5 rounded-[var(--radius-sm)] text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                    active
                      ? 'bg-brand-navy text-white border-brand-navy'
                      : 'bg-surface text-ink-secondary border-border-hairline hover:bg-surface-subtle hover:text-ink-primary'
                  }`}
                >
                  {btn.label}{' '}
                  <span className={`font-mono tabular-nums ${active ? 'text-white/80' : 'text-ink-muted'}`}>
                    ({btn.count})
                  </span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full lg:w-72">
            <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm tên GV, mã TK, lớp EGC/GCS..."
              className="w-full h-8 pl-8 pr-3 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-xs text-ink-primary placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-brand-navy/20 focus:border-brand-navy"
            />
          </div>
        </div>

        {filteredRows.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<BookOpen className="w-5 h-5" />}
              title="Không tìm thấy giảng viên phù hợp"
              description="Thử xóa bộ lọc tìm kiếm hoặc đổi học kỳ ở thanh tiêu đề."
              className="shadow-none border-dashed"
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-surface-subtle border-b border-border-hairline text-[10.5px] font-bold uppercase tracking-wider text-ink-muted">
                  <th className="py-2.5 px-4 whitespace-nowrap">Giảng viên</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Chức vụ</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Lớp & SV</th>
                  <th className="py-2.5 px-3 whitespace-nowrap min-w-[190px]">
                    COD + Tutoring ({cycle.shortLabel})
                  </th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Teaching Report Gate</th>
                  <th className="py-2.5 px-3 whitespace-nowrap text-right">Báo cáo tuần</th>
                  <th className="py-2.5 px-3 whitespace-nowrap text-center">Chờ duyệt</th>
                  <th className="py-2.5 px-4 whitespace-nowrap text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-hairline text-xs">
                {filteredRows.map((row) => {
                  const isChair = row.role.position === 'unit_chair';
                  const isHead = row.role.position === 'programme_head';
                  const enforced = row.role.require_cod_tutor_hours;
                  const targetHours = enforced ? Math.max(0, Number(row.role.min_required_hours) || 8) : 0;
                  const pct =
                    enforced && targetHours > 0
                      ? Math.min(100, Math.round((row.cycleCombinedHours / targetHours) * 100))
                      : 0;

                  return (
                    <tr
                      key={row.profile.localUser}
                      className={`transition-colors hover:bg-surface-subtle/60 ${
                        row.totalPending > 0 ? 'bg-amber-50/25' : ''
                      }`}
                    >
                      {/* Lecturer */}
                      <td className="py-3 px-4 align-top">
                        <div className="font-semibold text-ink-primary">
                          {row.profile.fullName}
                          {row.profile.isFallback && (
                            <span
                              className="ml-0.5 text-amber-600 font-bold"
                              title="Tên fallback (không lấy từ core_people)"
                            >
                              (*)
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-ink-muted font-mono flex items-center gap-1.5 mt-0.5">
                          <span>{row.profile.displayHandle}</span>
                          {row.profile.major && (
                            <>
                              <span>·</span>
                              <span className="font-sans">{row.profile.major}</span>
                            </>
                          )}
                          {!row.profile.isActiveInTerm && (
                            <>
                              <span>·</span>
                              <span className="font-sans text-amber-700">Ngoài lịch kỳ</span>
                            </>
                          )}
                        </div>
                      </td>

                      {/* Position dropdown */}
                      <td className="py-3 px-3 align-top">
                        <select
                          aria-label={`Chức vụ của ${row.profile.fullName}`}
                          value={row.role.position}
                          disabled={savingRoleUser === row.profile.localUser}
                          onChange={(e) =>
                            onQuickChangePosition(row, e.target.value as GcedPositionType)
                          }
                          className={`h-7 px-2 pr-6 rounded-[var(--radius-sm)] border text-[11px] font-semibold focus:outline-none focus:ring-2 focus:ring-brand-navy/20 cursor-pointer ${
                            isChair
                              ? 'bg-brand-navy text-white border-brand-navy'
                              : isHead
                              ? 'bg-[#eef4ff] text-[#002D72] border-[#c8dafc]'
                              : 'bg-surface text-ink-primary border-border-hairline hover:border-slate-300'
                          }`}
                        >
                          {GCED_POSITION_OPTIONS.map((opt) => (
                            <option
                              key={opt.id}
                              value={opt.id}
                              className="bg-surface text-ink-primary"
                            >
                              {opt.shortLabel}
                            </option>
                          ))}
                        </select>
                      </td>

                      {/* Classes & Students */}
                      <td className="py-3 px-3 align-top">
                        {row.classes.length > 0 ? (
                          <div>
                            <div className="font-mono tabular-nums font-semibold text-ink-primary">
                              {row.classes.length} lớp · {row.totalStudents} SV
                            </div>
                            <div
                              className="text-[11px] text-ink-muted truncate max-w-[180px] mt-0.5"
                              title={row.classes.map((c) => c.className).join(', ')}
                            >
                              {row.classes
                                .slice(0, 2)
                                .map((c) => c.className)
                                .join(', ')}
                              {row.classes.length > 2 ? ` +${row.classes.length - 2}` : ''}
                            </div>
                          </div>
                        ) : (
                          <span className="text-[11px] text-ink-muted">—</span>
                        )}
                      </td>

                      {/* Cycle Hours */}
                      <td className="py-3 px-3 align-top">
                        <div className="flex items-baseline justify-between gap-2 font-mono tabular-nums">
                          <span className="font-bold text-ink-primary">
                            {formatHours(row.cycleCombinedHours)}h
                            {enforced && (
                              <span className="font-normal text-ink-muted">
                                {' '}
                                / {formatHours(targetHours)}h
                              </span>
                            )}
                          </span>
                          <span className="text-[10.5px] text-ink-muted">
                            COD {formatHours(row.cycleCodApprovedHours + row.cycleCodPendingHours)} · Tut{' '}
                            {formatHours(
                              row.cycleTutoringApprovedHours + row.cycleTutoringPendingHours
                            )}
                          </span>
                        </div>
                        {enforced ? (
                          <div className="mt-1.5 h-1.5 w-full rounded-full bg-surface-subtle overflow-hidden border border-border-hairline/60">
                            <div
                              className={`h-full transition-all ${
                                row.isTeachingReportUnlocked ? 'bg-emerald-600' : 'bg-brand-red'
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        ) : (
                          <div className="mt-1 text-[10.5px] text-ink-muted">
                            Đã duyệt: {formatHours(row.cycleApprovedOnlyHours)}h
                          </div>
                        )}
                      </td>

                      {/* Teaching Hours Report Gate */}
                      <td className="py-3 px-3 align-top whitespace-nowrap">
                        {!enforced ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-ink-secondary">
                            <CheckCircle2 className="w-3.5 h-3.5 text-ink-muted" />
                            <span>Miễn ràng giờ</span>
                          </span>
                        ) : row.isTeachingReportUnlocked ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                            <Unlock className="w-3.5 h-3.5" />
                            <span>Đã mở báo cáo</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand-red">
                            <Lock className="w-3.5 h-3.5" />
                            <span className="font-mono tabular-nums">
                              Thiếu {formatHours(row.missingHoursForReport)}h
                            </span>
                          </span>
                        )}
                      </td>

                      {/* Weekly Reports */}
                      <td className="py-3 px-3 align-top text-right whitespace-nowrap">
                        <div className="font-mono tabular-nums text-ink-primary font-semibold">
                          {row.studentReportsCount} / {row.classReportsCount}
                        </div>
                        {row.atRiskStudentsCount > 0 ? (
                          <div className="text-[10.5px] text-amber-700 font-medium mt-0.5">
                            {row.atRiskStudentsCount} SV cần hỗ trợ
                          </div>
                        ) : (
                          <div className="text-[10.5px] text-ink-muted mt-0.5">SV / Lớp</div>
                        )}
                      </td>

                      {/* Pending */}
                      <td className="py-3 px-3 align-top text-center whitespace-nowrap">
                        {row.totalPending > 0 ? (
                          <button
                            type="button"
                            onClick={() => onOpenApprovalsForLecturer(row.profile.localUser)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-[var(--radius-sm)] bg-amber-100 hover:bg-amber-200/80 text-amber-900 border border-amber-300 font-mono tabular-nums text-[11px] font-bold transition-colors cursor-pointer"
                            title={`Tut: ${row.pendingTutoring}, COD: ${row.pendingCod}, Logistics chờ: ${row.pendingLogistics}, Duyệt 1 phần: ${row.partialLogistics}`}
                          >
                            <span>
                              {row.totalPending} chờ
                              {row.partialLogistics > 0 ? ` (${row.partialLogistics} 1p)` : ''}
                            </span>
                          </button>
                        ) : (
                          <span className="text-[11px] text-ink-muted font-mono">0</span>
                        )}
                      </td>

                      {/* Action */}
                      <td className="py-3 px-4 align-top text-right whitespace-nowrap">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => onInspectLecturer(row)}
                          className="whitespace-nowrap"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Chi tiết</span>
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>
    </div>
  );
};
