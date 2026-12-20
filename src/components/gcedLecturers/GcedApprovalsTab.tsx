import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCheck,
  Clock,
  Download,
  Eye,
  Package,
  RotateCcw,
  Search,
  Users,
  X,
} from 'lucide-react';
import {
  GCED_POSITION_MAP,
  GcedLecturerProfile,
  GcedPayrollCycle,
  GcedRequestKind,
  GcedRequestStatus,
  GcedUnifiedApprovalItem,
} from '../../types/gcedAdmin';
import {
  exportGcedApprovalsCsv,
  formatDisplayDate,
  formatHours,
  isDateInRange,
} from '../../services/gcedAdminService';
import { Button, EmptyState, ModalShell, SectionCard, StatusBadge } from '../ui';
import type { StatusVariant } from '../ui';

const KIND_LABELS: Record<GcedRequestKind, string> = {
  tutoring: 'Tutoring',
  cod: 'COD',
  logistics: 'Logistics',
};

const KIND_BADGE_CLASS: Record<GcedRequestKind, string> = {
  tutoring: 'bg-sky-50 text-sky-800 border-sky-200',
  cod: 'bg-violet-50 text-violet-800 border-violet-200',
  logistics: 'bg-amber-50 text-amber-800 border-amber-200',
};

const STATUS_META: Record<GcedRequestStatus, { label: string; variant: StatusVariant }> = {
  draft: { label: 'Nháp', variant: 'neutral' },
  pending_approval: { label: 'Chờ duyệt', variant: 'warning' },
  approved: { label: 'Đã duyệt', variant: 'completed' },
  rejected: { label: 'Từ chối', variant: 'failed' },
};

interface GcedApprovalsTabProps {
  items: GcedUnifiedApprovalItem[];
  lecturers: GcedLecturerProfile[];
  cycle: GcedPayrollCycle;
  termCode: string;
  lecturerFilter: string;
  onChangeLecturerFilter: (user: string) => void;
  onReviewOne: (
    item: GcedUnifiedApprovalItem,
    decision: GcedRequestStatus,
    note?: string
  ) => Promise<void>;
  onBatchApprove: (items: GcedUnifiedApprovalItem[]) => Promise<void>;
  isMutating: boolean;
}

export const GcedApprovalsTab: React.FC<GcedApprovalsTabProps> = ({
  items,
  lecturers,
  cycle,
  termCode,
  lecturerFilter,
  onChangeLecturerFilter,
  onReviewOne,
  onBatchApprove,
  isMutating,
}) => {
  const [kindFilter, setKindFilter] = useState<'all' | GcedRequestKind>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | GcedRequestStatus>('pending_approval');
  const [scopeFilter, setScopeFilter] = useState<'all' | 'cycle'>('all');
  const [search, setSearch] = useState('');
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());

  // Detail & Reject modals
  const [detailItem, setDetailItem] = useState<GcedUnifiedApprovalItem | null>(null);
  const [rejectItem, setRejectItem] = useState<GcedUnifiedApprovalItem | null>(null);
  const [reviewNote, setReviewNote] = useState('');

  const statusCounts = useMemo(() => {
    const base = items.filter((it) => {
      if (kindFilter !== 'all' && it.kind !== kindFilter) return false;
      if (lecturerFilter && it.lecturer_user !== lecturerFilter) return false;
      if (scopeFilter === 'cycle' && !isDateInRange(it.target_date, cycle.start, cycle.end))
        return false;
      return true;
    });
    return {
      all: base.length,
      pending_approval: base.filter((i) => i.status === 'pending_approval').length,
      approved: base.filter((i) => i.status === 'approved').length,
      rejected: base.filter((i) => i.status === 'rejected').length,
      draft: base.filter((i) => i.status === 'draft').length,
    };
  }, [items, kindFilter, lecturerFilter, scopeFilter, cycle]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((it) => {
      if (kindFilter !== 'all' && it.kind !== kindFilter) return false;
      if (statusFilter !== 'all' && it.status !== statusFilter) return false;
      if (lecturerFilter && it.lecturer_user !== lecturerFilter) return false;
      if (scopeFilter === 'cycle' && !isDateInRange(it.target_date, cycle.start, cycle.end))
        return false;
      if (!q) return true;
      const hay = [
        it.lecturer_name,
        it.lecturer_user,
        it.summary_title,
        it.details,
        it.class_name,
        it.room_location,
        it.term_code,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [items, kindFilter, statusFilter, lecturerFilter, scopeFilter, cycle, search]);

  const selectablePending = useMemo(
    () => filteredItems.filter((it) => it.status === 'pending_approval'),
    [filteredItems]
  );

  const selectedPendingItems = useMemo(
    () => selectablePending.filter((it) => selectedKeys.has(it.key)),
    [selectablePending, selectedKeys]
  );

  const toggleSelect = (key: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleSelectAllPending = () => {
    if (selectedPendingItems.length === selectablePending.length && selectablePending.length > 0) {
      setSelectedKeys(new Set());
    } else {
      setSelectedKeys(new Set(selectablePending.map((it) => it.key)));
    }
  };

  const handleConfirmBatchApprove = async () => {
    if (selectedPendingItems.length === 0) return;
    await onBatchApprove(selectedPendingItems);
    setSelectedKeys(new Set());
  };

  const openRejectModal = (item: GcedUnifiedApprovalItem) => {
    setRejectItem(item);
    setReviewNote(item.review_note || '');
  };

  const handleConfirmReject = async () => {
    if (!rejectItem) return;
    await onReviewOne(rejectItem, 'rejected', reviewNote);
    setRejectItem(null);
    if (detailItem?.key === rejectItem.key) setDetailItem(null);
    setReviewNote('');
  };

  const activeLecturers = useMemo(() => {
    const used = new Set(items.map((it) => it.lecturer_user));
    return lecturers
      .filter((l) => used.has(l.localUser))
      .sort((a, b) => a.fullName.localeCompare(b.fullName));
  }, [items, lecturers]);

  return (
    <div className="space-y-4">
      <SectionCard padding="none" className="overflow-hidden">
        {/* Top Filter Controls */}
        <div className="p-4 border-b border-border-hairline space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            {/* Kind Tabs */}
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'Tất cả loại' },
                  { id: 'tutoring', label: 'Tutoring' },
                  { id: 'cod', label: 'COD' },
                  { id: 'logistics', label: 'Logistics' },
                ] as const
              ).map((k) => {
                const active = kindFilter === k.id;
                return (
                  <button
                    key={k.id}
                    type="button"
                    onClick={() => setKindFilter(k.id)}
                    className={`px-3 py-1.5 rounded-[var(--radius-sm)] text-[11px] font-semibold border transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-brand-navy text-white border-brand-navy'
                        : 'bg-surface text-ink-secondary border-border-hairline hover:bg-surface-subtle'
                    }`}
                  >
                    {k.label}
                  </button>
                );
              })}

              <div className="h-5 w-px bg-border-hairline mx-1 hidden sm:block" />

              {/* Status Tabs */}
              {(
                [
                  { id: 'pending_approval', label: 'Chờ duyệt', count: statusCounts.pending_approval },
                  { id: 'approved', label: 'Đã duyệt', count: statusCounts.approved },
                  { id: 'rejected', label: 'Từ chối', count: statusCounts.rejected },
                  { id: 'draft', label: 'Nháp', count: statusCounts.draft },
                  { id: 'all', label: 'Tất cả', count: statusCounts.all },
                ] as const
              ).map((st) => {
                const active = statusFilter === st.id;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setStatusFilter(st.id)}
                    className={`px-2.5 py-1.5 rounded-[var(--radius-sm)] text-[11px] font-semibold border transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? st.id === 'pending_approval'
                          ? 'bg-amber-600 text-white border-amber-600'
                          : 'bg-ink-primary text-white border-ink-primary'
                        : 'bg-surface text-ink-secondary border-border-hairline hover:bg-surface-subtle'
                    }`}
                  >
                    {st.label}{' '}
                    <span className={`font-mono tabular-nums ${active ? 'text-white/80' : 'text-ink-muted'}`}>
                      ({st.count})
                    </span>
                  </button>
                );
              })}
            </div>

            <Button
              variant="outline"
              size="sm"
              className="whitespace-nowrap shrink-0 self-start lg:self-auto"
              onClick={() => exportGcedApprovalsCsv(filteredItems, termCode)}
              disabled={filteredItems.length === 0}
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </Button>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm theo GV, lớp, chủ đề, phòng..."
                className="w-full h-8 pl-8 pr-3 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-xs text-ink-primary placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-brand-navy/20"
              />
            </div>

            <select
              value={lecturerFilter}
              onChange={(e) => onChangeLecturerFilter(e.target.value)}
              className="h-8 px-2.5 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-xs text-ink-primary focus:outline-none focus:ring-2 focus:ring-brand-navy/20"
            >
              <option value="">Tất cả giảng viên ({activeLecturers.length})</option>
              {activeLecturers.map((l) => (
                <option key={l.localUser} value={l.localUser}>
                  {l.fullName} ({l.displayHandle})
                </option>
              ))}
            </select>

            <div className="flex items-center rounded-[var(--radius-sm)] border border-border-hairline overflow-hidden bg-surface-subtle p-0.5">
              <button
                type="button"
                onClick={() => setScopeFilter('all')}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-[calc(var(--radius-sm)-2px)] cursor-pointer whitespace-nowrap ${
                  scopeFilter === 'all' ? 'bg-surface text-ink-primary shadow-sm' : 'text-ink-secondary'
                }`}
              >
                Tất cả kỳ
              </button>
              <button
                type="button"
                onClick={() => setScopeFilter('cycle')}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-[calc(var(--radius-sm)-2px)] cursor-pointer whitespace-nowrap ${
                  scopeFilter === 'cycle' ? 'bg-surface text-ink-primary shadow-sm' : 'text-ink-secondary'
                }`}
              >
                Chu kỳ {cycle.shortLabel}
              </button>
            </div>
          </div>

          {/* Bulk Action Bar */}
          {selectedPendingItems.length > 0 && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-[var(--radius-md)] px-3.5 py-2 flex items-center justify-between gap-3">
              <span className="text-xs font-semibold text-emerald-900">
                Đã chọn{' '}
                <span className="font-mono tabular-nums">{selectedPendingItems.length}</span> yêu
                cầu chờ duyệt
              </span>
              <div className="flex items-center gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setSelectedKeys(new Set())}
                  disabled={isMutating}
                >
                  Bỏ chọn
                </Button>
                <Button
                  variant="navy"
                  size="sm"
                  onClick={handleConfirmBatchApprove}
                  loading={isMutating}
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  <span>Duyệt hàng loạt ({selectedPendingItems.length})</span>
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* Table */}
        {filteredItems.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<CheckCheck className="w-5 h-5" />}
              title={
                statusFilter === 'pending_approval'
                  ? 'Không có yêu cầu nào đang chờ duyệt'
                  : 'Không có bản ghi phù hợp'
              }
              description="Khi giảng viên bấm “Send for Approval” bên GCED Lecturers Portal, yêu cầu sẽ tự động xuất hiện tại đây."
              className="shadow-none border-dashed"
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-surface-subtle border-b border-border-hairline text-[10.5px] font-bold uppercase tracking-wider text-ink-muted">
                  <th className="py-2.5 pl-4 pr-2 w-9">
                    <input
                      type="checkbox"
                      aria-label="Chọn tất cả mục chờ duyệt"
                      checked={
                        selectablePending.length > 0 &&
                        selectedPendingItems.length === selectablePending.length
                      }
                      onChange={toggleSelectAllPending}
                      disabled={selectablePending.length === 0}
                      className="rounded border-slate-300 cursor-pointer"
                    />
                  </th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Loại</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Giảng viên</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Ngày & Giờ</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Nội dung</th>
                  <th className="py-2.5 px-3 whitespace-nowrap text-right">Giờ</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Trạng thái</th>
                  <th className="py-2.5 px-4 whitespace-nowrap text-right">Phê duyệt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-hairline text-xs">
                {filteredItems.map((it) => {
                  const stMeta = STATUS_META[it.status];
                  const isPending = it.status === 'pending_approval';
                  const checked = selectedKeys.has(it.key);

                  return (
                    <tr
                      key={it.key}
                      className={`hover:bg-surface-subtle/60 transition-colors ${
                        isPending ? 'bg-amber-50/20' : ''
                      }`}
                    >
                      <td className="py-3 pl-4 pr-2 align-top">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSelect(it.key)}
                          disabled={!isPending}
                          className="rounded border-slate-300 cursor-pointer disabled:opacity-30"
                        />
                      </td>
                      <td className="py-3 px-3 align-top whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-[var(--radius-sm)] border text-[10.5px] font-bold ${KIND_BADGE_CLASS[it.kind]}`}
                        >
                          {it.kind === 'tutoring' && <Users className="w-3 h-3" />}
                          {it.kind === 'cod' && <Clock className="w-3 h-3" />}
                          {it.kind === 'logistics' && <Package className="w-3 h-3" />}
                          <span>{KIND_LABELS[it.kind]}</span>
                        </span>
                        <div className="text-[10px] font-mono text-ink-muted mt-1">{it.term_code}</div>
                      </td>
                      <td className="py-3 px-3 align-top">
                        <div className="font-semibold text-ink-primary">{it.lecturer_name}</div>
                        <div className="text-[11px] text-ink-muted font-mono">
                          {it.lecturer_user} ·{' '}
                          <span className="font-sans">
                            {GCED_POSITION_MAP[it.position].shortLabel}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-3 align-top whitespace-nowrap">
                        <div className="font-mono tabular-nums font-semibold text-ink-primary">
                          {formatDisplayDate(it.target_date)}
                        </div>
                        <div className="text-[11px] text-ink-muted font-mono">{it.time_label}</div>
                      </td>
                      <td className="py-3 px-3 align-top max-w-[340px]">
                        <div className="font-semibold text-ink-primary truncate">
                          {it.summary_title}
                        </div>
                        <div className="text-[11px] text-ink-secondary line-clamp-2 mt-0.5">
                          {it.details}
                        </div>
                        {it.room_location && (
                          <div className="text-[10.5px] text-ink-muted mt-0.5">
                            Phòng/địa điểm: {it.room_location}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 align-top text-right whitespace-nowrap font-mono tabular-nums font-bold text-ink-primary">
                        {it.hours > 0 ? `${formatHours(it.hours)}h` : '—'}
                      </td>
                      <td className="py-3 px-3 align-top whitespace-nowrap">
                        <StatusBadge variant={stMeta.variant}>{stMeta.label}</StatusBadge>
                        {it.reviewed_by && (
                          <div className="text-[10px] text-ink-muted mt-1 max-w-[140px] truncate" title={it.review_note || ''}>
                            by {it.reviewed_by.split('@')[0]}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 align-top text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {isPending && (
                            <>
                              <Button
                                variant="navy"
                                size="sm"
                                disabled={isMutating}
                                onClick={() => onReviewOne(it, 'approved')}
                                title="Phê duyệt"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>Duyệt</span>
                              </Button>
                              <Button
                                variant="danger"
                                size="sm"
                                disabled={isMutating}
                                onClick={() => openRejectModal(it)}
                                title="Từ chối"
                              >
                                <X className="w-3.5 h-3.5" />
                                <span>Từ chối</span>
                              </Button>
                            </>
                          )}
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setDetailItem(it)}
                            title="Xem chi tiết"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      {/* Reject Modal */}
      <ModalShell
        isOpen={Boolean(rejectItem)}
        onClose={() => setRejectItem(null)}
        title="Từ chối yêu cầu"
        subtitle={rejectItem ? `${KIND_LABELS[rejectItem.kind]} · ${rejectItem.lecturer_name}` : ''}
        maxWidthClass="max-w-lg"
      >
        {rejectItem && (
          <div className="space-y-4">
            <div className="rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline p-3 text-xs space-y-1">
              <div className="font-semibold text-ink-primary">{rejectItem.summary_title}</div>
              <div className="text-ink-secondary">
                {formatDisplayDate(rejectItem.target_date)} · {rejectItem.time_label}
                {rejectItem.hours > 0 ? ` (${formatHours(rejectItem.hours)}h)` : ''}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink-primary mb-1.5">
                Lý do từ chối / ghi chú cho giảng viên
              </label>
              <textarea
                rows={3}
                value={reviewNote}
                onChange={(e) => setReviewNote(e.target.value)}
                placeholder="Ví dụ: Trùng lịch phòng học, vui lòng đổi sang khung giờ khác..."
                className="w-full rounded-[var(--radius-md)] border border-border-hairline bg-surface p-2.5 text-xs text-ink-primary placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-brand-red/25"
              />
            </div>

            <div className="flex items-center justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setRejectItem(null)}>
                Hủy
              </Button>
              <Button
                variant="primary"
                size="sm"
                loading={isMutating}
                onClick={handleConfirmReject}
              >
                <X className="w-3.5 h-3.5" />
                <span>Xác nhận từ chối</span>
              </Button>
            </div>
          </div>
        )}
      </ModalShell>

      {/* Detail Modal */}
      <ModalShell
        isOpen={Boolean(detailItem)}
        onClose={() => setDetailItem(null)}
        title={detailItem ? detailItem.summary_title : 'Chi tiết yêu cầu'}
        subtitle={
          detailItem
            ? `${KIND_LABELS[detailItem.kind]} · ${detailItem.lecturer_name} (${detailItem.lecturer_user})`
            : ''
        }
        maxWidthClass="max-w-2xl"
      >
        {detailItem && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="p-2.5 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline">
                <div className="text-[10.5px] uppercase font-bold text-ink-muted">Trạng thái</div>
                <div className="mt-1">
                  <StatusBadge variant={STATUS_META[detailItem.status].variant}>
                    {STATUS_META[detailItem.status].label}
                  </StatusBadge>
                </div>
              </div>
              <div className="p-2.5 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline">
                <div className="text-[10.5px] uppercase font-bold text-ink-muted">Ngày thực hiện</div>
                <div className="font-mono font-bold text-ink-primary mt-1">
                  {formatDisplayDate(detailItem.target_date)}
                </div>
              </div>
              <div className="p-2.5 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline">
                <div className="text-[10.5px] uppercase font-bold text-ink-muted">Khung giờ</div>
                <div className="font-mono font-bold text-ink-primary mt-1">
                  {detailItem.time_label}
                  {detailItem.hours > 0 ? ` (${formatHours(detailItem.hours)}h)` : ''}
                </div>
              </div>
              <div className="p-2.5 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline">
                <div className="text-[10.5px] uppercase font-bold text-ink-muted">Địa điểm</div>
                <div className="font-semibold text-ink-primary mt-1 truncate">
                  {detailItem.room_location || '—'}
                </div>
              </div>
            </div>

            {/* Tutoring students breakdown */}
            {detailItem.rawTutoring && (
              <div className="space-y-2">
                <div className="font-bold text-ink-primary">
                  Đối tượng sinh viên (
                  {detailItem.rawTutoring.scope_type === 'full_class'
                    ? 'Cả lớp'
                    : `${detailItem.rawTutoring.selected_students.length} sinh viên`}
                  )
                </div>
                {detailItem.rawTutoring.scope_type === 'by_students' &&
                  detailItem.rawTutoring.selected_students.length > 0 && (
                    <div className="border border-border-hairline rounded-[var(--radius-md)] divide-y divide-border-hairline max-h-48 overflow-y-auto">
                      {detailItem.rawTutoring.selected_students.map((st, idx) => (
                        <div key={idx} className="px-3 py-1.5 flex items-center justify-between gap-2">
                          <span className="font-medium text-ink-primary">{st.name}</span>
                          <span className="font-mono text-ink-muted">
                            {st.student_code || st.student_login}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                {detailItem.rawTutoring.notes && (
                  <div className="p-3 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline text-ink-secondary">
                    <strong className="text-ink-primary">Ghi chú: </strong>
                    {detailItem.rawTutoring.notes}
                  </div>
                )}
              </div>
            )}

            {/* COD details */}
            {detailItem.rawCod && (
              <div className="p-3 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline">
                <div className="font-bold text-ink-primary mb-1">Nội dung COD</div>
                <div className="text-ink-secondary whitespace-pre-wrap leading-relaxed">
                  {detailItem.rawCod.details || 'Không có mô tả chi tiết.'}
                </div>
              </div>
            )}

            {/* Logistics items */}
            {detailItem.rawLogistics && (
              <div className="space-y-2">
                <div className="font-bold text-ink-primary">
                  Danh mục vật tư / hậu cần ({detailItem.rawLogistics.items.length})
                </div>
                <div className="border border-border-hairline rounded-[var(--radius-md)] overflow-hidden">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-surface-subtle border-b border-border-hairline text-[10.5px] uppercase text-ink-muted">
                      <tr>
                        <th className="py-2 px-3">Danh mục</th>
                        <th className="py-2 px-3">Vật tư</th>
                        <th className="py-2 px-3 text-right">SL</th>
                        <th className="py-2 px-3">Ghi chú</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-hairline">
                      {detailItem.rawLogistics.items.map((it, idx) => (
                        <tr key={idx}>
                          <td className="py-1.5 px-3 text-ink-muted">{it.category}</td>
                          <td className="py-1.5 px-3 font-medium text-ink-primary">{it.item_name}</td>
                          <td className="py-1.5 px-3 text-right font-mono tabular-nums">
                            {it.quantity} {it.unit}
                          </td>
                          <td className="py-1.5 px-3 text-ink-secondary">{it.note || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {detailItem.rawLogistics.additional_notes && (
                  <div className="p-3 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline text-ink-secondary">
                    <strong className="text-ink-primary">Ghi chú thêm: </strong>
                    {detailItem.rawLogistics.additional_notes}
                  </div>
                )}
              </div>
            )}

            {/* Review History */}
            {(detailItem.reviewed_by || detailItem.review_note) && (
              <div className="p-3 rounded-[var(--radius-md)] bg-slate-50 border border-border-hairline space-y-1">
                <div className="font-bold text-ink-primary">Lịch sử phản hồi Admin</div>
                <div className="text-ink-secondary">
                  Người xử lý: <span className="font-mono">{detailItem.reviewed_by || '—'}</span>
                  {detailItem.reviewed_at
                    ? ` · ${new Date(detailItem.reviewed_at).toLocaleString('vi-VN')}`
                    : ''}
                </div>
                {detailItem.review_note && (
                  <div className="text-ink-primary">Ghi chú: {detailItem.review_note}</div>
                )}
              </div>
            )}

            {/* Actions */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border-hairline">
              <div className="flex items-center gap-2">
                {detailItem.status !== 'draft' && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={isMutating}
                    onClick={async () => {
                      await onReviewOne(detailItem, 'draft', 'Returned to draft by Admin');
                      setDetailItem(null);
                    }}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Trả về nháp</span>
                  </Button>
                )}
              </div>
              <div className="flex items-center gap-2">
                {detailItem.status !== 'rejected' && (
                  <Button
                    variant="danger"
                    size="sm"
                    disabled={isMutating}
                    onClick={() => openRejectModal(detailItem)}
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Từ chối</span>
                  </Button>
                )}
                {detailItem.status !== 'approved' && (
                  <Button
                    variant="navy"
                    size="sm"
                    disabled={isMutating}
                    onClick={async () => {
                      await onReviewOne(detailItem, 'approved');
                      setDetailItem(null);
                    }}
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Phê duyệt</span>
                  </Button>
                )}
              </div>
            </div>
          </div>
        )}
      </ModalShell>
    </div>
  );
};
