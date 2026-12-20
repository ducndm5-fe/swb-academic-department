import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Clock,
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
  GcedLecturerOverviewRow,
  GcedPayrollCycle,
  GcedPositionType,
} from '../../types/gcedAdmin';
import { formatHours } from '../../services/gcedAdminService';
import { Button, EmptyState, SectionCard, StatCard } from '../ui';

type QuickFilter = 'all' | 'active' | 'programme_head' | 'unit_chair' | 'pending' | 'locked';

interface GcedAdminOverviewTabProps {
  rows: GcedLecturerOverviewRow[];
  cycle: GcedPayrollCycle;
  termCode: string;
  onInspectLecturer: (row: GcedLecturerOverviewRow) => void;
  onOpenApprovalsForLecturer: (lecturerUser?: string) => void;
  onQuickChangePosition: (row: GcedLecturerOverviewRow, nextPos: GcedPositionType) => Promise<void>;
  savingRoleUser: string | null;
}

export const GcedAdminOverviewTab: React.FC<GcedAdminOverviewTabProps> = ({
  rows,
  cycle,
  termCode,
  onInspectLecturer,
  onOpenApprovalsForLecturer,
  onQuickChangePosition,
  savingRoleUser,
}) => {
  const [search, setSearch] = useState('');
  const [quickFilter, setQuickFilter] = useState<QuickFilter>('all');

  const kpis = useMemo(() => {
    const activeCount = rows.filter((r) => r.profile.isActiveInTerm).length;
    const totalPending = rows.reduce((s, r) => s + r.totalPending, 0);
    const pendingTut = rows.reduce((s, r) => s + r.pendingTutoring, 0);
    const pendingCod = rows.reduce((s, r) => s + r.pendingCod, 0);
    const pendingLog = rows.reduce((s, r) => s + r.pendingLogistics, 0);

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
          sublabel={`Tut ${kpis.pendingTut} · COD ${kpis.pendingCod} · Log ${kpis.pendingLog}`}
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
              <strong className="font-mono tabular-nums">{kpis.totalPending}</strong> yêu cầu đang
              chờ Admin phê duyệt ({kpis.pendingTut} Tutoring · {kpis.pendingCod} COD ·{' '}
              {kpis.pendingLog} Logistics). Sau khi duyệt, giờ sẽ tự động tính vào báo cáo.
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
                        <div className="font-semibold text-ink-primary">{row.profile.fullName}</div>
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
                            title={`Tut: ${row.pendingTutoring}, COD: ${row.pendingCod}, Logistics: ${row.pendingLogistics}`}
                          >
                            <span>{row.totalPending} chờ</span>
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
