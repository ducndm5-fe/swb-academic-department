import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCheck,
  Clock,
  Download,
  Eye,
  MessageSquareText,
  Package,
  Pencil,
  RotateCcw,
  Save,
  Search,
  Users,
  X,
} from 'lucide-react';
import {
  GCED_POSITION_MAP,
  GcedLecturerProfile,
  GcedLogisticsItem,
  GcedLogisticsItemStatus,
  GcedPayrollCycle,
  GcedRequestKind,
  GcedRequestStatus,
  GcedUnifiedApprovalItem,
} from '../../types/gcedAdmin';
import {
  calculateDurationHours,
  computeLogisticsTicketStatus,
  exportGcedApprovalsCsv,
  formatDisplayDate,
  formatHours,
  formatLogisticsSummaryLabel,
  isDateInRange,
  normalizeLogisticsItems,
  summarizeLogisticsItems,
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
  partially_approved: { label: 'Duyệt một phần', variant: 'studying' },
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
  onReviewLogisticsItems: (
    item: GcedUnifiedApprovalItem,
    draftItems: GcedLogisticsItem[],
    note?: string
  ) => Promise<boolean>;
  onUpdateRequestDetails: (
    item: GcedUnifiedApprovalItem,
    fields: Record<string, any>
  ) => Promise<boolean>;
  onBatchApprove: (items: GcedUnifiedApprovalItem[]) => Promise<void>;
  isMutating: boolean;
}

interface DecisionModalState {
  item: GcedUnifiedApprovalItem;
  decision: 'rejected' | 'draft';
}

interface TutoringEditDraft {
  booking_date: string;
  time_from: string;
  time_to: string;
  total_hours: string;
  room_location: string;
  class_name: string;
  topic: string;
  notes: string;
  review_note: string;
}

interface CodEditDraft {
  booking_date: string;
  time_from: string;
  time_to: string;
  total_hours: string;
  room_location: string;
  details: string;
  review_note: string;
}

interface LogisticsMetaDraft {
  event_title: string;
  class_name: string;
  use_date: string;
  time_window: string;
  location: string;
  additional_notes: string;
}

export const GcedApprovalsTab: React.FC<GcedApprovalsTabProps> = ({
  items,
  lecturers,
  cycle,
  termCode,
  lecturerFilter,
  onChangeLecturerFilter,
  onReviewOne,
  onReviewLogisticsItems,
  onUpdateRequestDetails,
  onBatchApprove,
  isMutating,
}) => {
  const [kindFilter, setKindFilter] = useState<'all' | GcedRequestKind>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | GcedRequestStatus>('pending_approval');
  const [scopeFilter, setScopeFilter] = useState<'all' | 'cycle'>('all');
  const [search, setSearch] = useState('');
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());

  // Detail, Edit & Decision (Reject / Return to Draft) modals
  const [detailItem, setDetailItem] = useState<GcedUnifiedApprovalItem | null>(null);
  const [isEditingDetail, setIsEditingDetail] = useState<boolean>(false);
  const [decisionModal, setDecisionModal] = useState<DecisionModalState | null>(null);
  const [reviewNote, setReviewNote] = useState('');

  // Editable drafts inside Detail modal
  const [tutoringDraft, setTutoringDraft] = useState<TutoringEditDraft | null>(null);
  const [codDraft, setCodDraft] = useState<CodEditDraft | null>(null);
  const [logisticsMetaDraft, setLogisticsMetaDraft] = useState<LogisticsMetaDraft | null>(null);

  // Logistics item-level draft state inside Detail modal
  const [logisticsDrafts, setLogisticsDrafts] = useState<GcedLogisticsItem[]>([]);
  const [ticketReviewNote, setTicketReviewNote] = useState('');

  useEffect(() => {
    if (detailItem?.rawTutoring) {
      const t = detailItem.rawTutoring;
      setTutoringDraft({
        booking_date: t.booking_date || '',
        time_from: t.time_from || '',
        time_to: t.time_to || '',
        total_hours: String(t.total_hours ?? 0),
        room_location: t.room_location || '',
        class_name: t.class_name || '',
        topic: t.topic || '',
        notes: t.notes || '',
        review_note: t.review_note || '',
      });
    } else {
      setTutoringDraft(null);
    }

    if (detailItem?.rawCod) {
      const c = detailItem.rawCod;
      setCodDraft({
        booking_date: c.booking_date || '',
        time_from: c.time_from || '',
        time_to: c.time_to || '',
        total_hours: String(c.total_hours ?? 0),
        room_location: c.room_location || '',
        details: c.details || '',
        review_note: c.review_note || '',
      });
    } else {
      setCodDraft(null);
    }

    if (detailItem?.rawLogistics) {
      const l = detailItem.rawLogistics;
      setLogisticsDrafts(normalizeLogisticsItems(l.items, detailItem.status));
      setTicketReviewNote(detailItem.review_note || '');
      setLogisticsMetaDraft({
        event_title: l.event_title || '',
        class_name: l.class_name || '',
        use_date: l.use_date || '',
        time_window: l.time_window || '',
        location: l.location || '',
        additional_notes: l.additional_notes || '',
      });
    } else {
      setLogisticsDrafts([]);
      setTicketReviewNote('');
      setLogisticsMetaDraft(null);
    }
  }, [detailItem]);

  const openDetailModal = (item: GcedUnifiedApprovalItem, startInEdit = false) => {
    setDetailItem(item);
    setIsEditingDetail(startInEdit);
  };

  const closeDetailModal = () => {
    setDetailItem(null);
    setIsEditingDetail(false);
  };

  const handleSaveDetailEdits = async () => {
    if (!detailItem) return;

    if (detailItem.rawTutoring && tutoringDraft) {
      const parsedHours = Math.max(0, Number(tutoringDraft.total_hours) || 0);
      const ok = await onUpdateRequestDetails(detailItem, {
        booking_date: tutoringDraft.booking_date.trim(),
        time_from: tutoringDraft.time_from.trim(),
        time_to: tutoringDraft.time_to.trim(),
        total_hours: parsedHours,
        room_location: tutoringDraft.room_location.trim(),
        class_name: tutoringDraft.class_name.trim(),
        topic: tutoringDraft.topic.trim(),
        notes: tutoringDraft.notes.trim(),
        review_note: tutoringDraft.review_note.trim() || null,
      });
      if (ok) {
        setIsEditingDetail(false);
        closeDetailModal();
      }
      return;
    }

    if (detailItem.rawCod && codDraft) {
      const parsedHours = Math.max(0, Number(codDraft.total_hours) || 0);
      const ok = await onUpdateRequestDetails(detailItem, {
        booking_date: codDraft.booking_date.trim(),
        time_from: codDraft.time_from.trim(),
        time_to: codDraft.time_to.trim(),
        total_hours: parsedHours,
        room_location: codDraft.room_location.trim(),
        details: codDraft.details.trim(),
        review_note: codDraft.review_note.trim() || null,
      });
      if (ok) {
        setIsEditingDetail(false);
        closeDetailModal();
      }
      return;
    }

    if (detailItem.rawLogistics && logisticsMetaDraft) {
      const ok = await onUpdateRequestDetails(detailItem, {
        event_title: logisticsMetaDraft.event_title.trim(),
        class_name: logisticsMetaDraft.class_name.trim() || null,
        use_date: logisticsMetaDraft.use_date.trim(),
        time_window: logisticsMetaDraft.time_window.trim() || null,
        location: logisticsMetaDraft.location.trim() || null,
        additional_notes: logisticsMetaDraft.additional_notes.trim() || null,
        review_note: ticketReviewNote.trim() || null,
      });
      if (ok) {
        setIsEditingDetail(false);
        closeDetailModal();
      }
    }
  };

  const previewTicketStatus = useMemo(
    () => computeLogisticsTicketStatus(logisticsDrafts),
    [logisticsDrafts]
  );

  const previewSummary = useMemo(
    () => summarizeLogisticsItems(logisticsDrafts),
    [logisticsDrafts]
  );

  const updateLogisticsDraftItem = (
    idx: number,
    patch: Partial<GcedLogisticsItem>
  ) => {
    setLogisticsDrafts((prev) =>
      prev.map((it, i) => (i === idx ? { ...it, ...patch } : it))
    );
  };

  const setLogisticsItemDecision = (idx: number, nextStatus: GcedLogisticsItemStatus) => {
    setLogisticsDrafts((prev) =>
      prev.map((it, i) => {
        if (i !== idx) return it;
        const approvedQty =
          nextStatus === 'approved'
            ? it.approved_quantity !== null &&
              it.approved_quantity !== undefined &&
              it.approved_quantity > 0
              ? it.approved_quantity
              : it.quantity
            : nextStatus === 'rejected'
            ? 0
            : null;
        return { ...it, item_status: nextStatus, approved_quantity: approvedQty };
      })
    );
  };

  const handleSaveLogisticsItemReview = async () => {
    if (!detailItem?.rawLogistics) return;
    const ok = await onReviewLogisticsItems(detailItem, logisticsDrafts, ticketReviewNote);
    if (ok) {
      setDetailItem(null);
    }
  };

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
      partially_approved: base.filter((i) => i.status === 'partially_approved').length,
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
    () =>
      filteredItems.filter(
        (it) => it.status === 'pending_approval' || it.status === 'partially_approved'
      ),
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

  const openDecisionModal = (item: GcedUnifiedApprovalItem, decision: 'rejected' | 'draft') => {
    setDecisionModal({ item, decision });
    setReviewNote(item.review_note || '');
  };

  const handleConfirmDecision = async () => {
    if (!decisionModal) return;
    await onReviewOne(decisionModal.item, decisionModal.decision, reviewNote);
    const key = decisionModal.item.key;
    setDecisionModal(null);
    if (detailItem?.key === key) closeDetailModal();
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
                  {
                    id: 'partially_approved',
                    label: 'Duyệt một phần',
                    count: statusCounts.partially_approved,
                  },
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
                          : st.id === 'partially_approved'
                          ? 'bg-sky-700 text-white border-sky-700'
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
                cầu (sẽ duyệt toàn bộ vật tư nếu là Logistics)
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
                      aria-label="Chọn tất cả mục cần xử lý"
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
                  const isActionable =
                    it.status === 'pending_approval' || it.status === 'partially_approved';
                  const checked = selectedKeys.has(it.key);
                  const logSummaryText = it.rawLogistics
                    ? formatLogisticsSummaryLabel(it.logisticsSummary)
                    : '';

                  return (
                    <tr
                      key={it.key}
                      className={`hover:bg-surface-subtle/60 transition-colors ${
                        it.status === 'pending_approval'
                          ? 'bg-amber-50/20'
                          : it.status === 'partially_approved'
                          ? 'bg-sky-50/25'
                          : ''
                      }`}
                    >
                      <td className="py-3 pl-4 pr-2 align-top">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSelect(it.key)}
                          disabled={!isActionable}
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
                        {logSummaryText && (
                          <div className="text-[10.5px] font-mono text-ink-secondary mt-1">
                            {logSummaryText}
                          </div>
                        )}
                        {it.review_note && (
                          <div
                            className="mt-1 flex items-start gap-1 text-[10.5px] text-amber-800 max-w-[190px]"
                            title={it.review_note}
                          >
                            <MessageSquareText className="w-3 h-3 shrink-0 mt-0.5 text-amber-600" />
                            <span className="truncate">{it.review_note}</span>
                          </div>
                        )}
                        <div className="text-[10px] text-ink-muted mt-0.5 max-w-[180px] truncate">
                          {it.reviewed_by ? `by ${it.reviewed_by.split('@')[0]}` : ''}
                          {it.admin_edited_at ? (
                            <span className="text-brand-navy font-medium">
                              {it.reviewed_by ? ' · ' : ''}Admin đã sửa
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="py-3 px-4 align-top text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {isActionable && (
                            <>
                              <Button
                                variant="navy"
                                size="sm"
                                disabled={isMutating}
                                onClick={() => onReviewOne(it, 'approved')}
                                title={
                                  it.kind === 'logistics'
                                    ? 'Duyệt toàn bộ vật tư'
                                    : 'Phê duyệt'
                                }
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>{it.kind === 'logistics' ? 'Duyệt hết' : 'Duyệt'}</span>
                              </Button>
                              <Button
                                variant="danger"
                                size="sm"
                                disabled={isMutating}
                                onClick={() => openDecisionModal(it, 'rejected')}
                                title={
                                  it.kind === 'logistics'
                                    ? 'Từ chối toàn bộ vật tư'
                                    : 'Từ chối'
                                }
                              >
                                <X className="w-3.5 h-3.5" />
                                <span>{it.kind === 'logistics' ? 'Từ chối hết' : 'Từ chối'}</span>
                              </Button>
                            </>
                          )}
                          {it.status !== 'draft' && (
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={isMutating}
                              onClick={() => openDecisionModal(it, 'draft')}
                              title="Trả về nháp kèm ý kiến đề nghị (không bắt buộc)"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </Button>
                          )}
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={isMutating}
                            onClick={() => openDetailModal(it, true)}
                            title="Chỉnh sửa thông tin phiếu"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => openDetailModal(it, false)}
                            title={
                              it.kind === 'logistics'
                                ? 'Mở duyệt từng vật tư'
                                : 'Xem chi tiết'
                            }
                          >
                            <Eye className="w-3.5 h-3.5" />
                            {it.kind === 'logistics' && <span>Duyệt món</span>}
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

      {/* Reject / Return to Draft Feedback Modal */}
      <ModalShell
        isOpen={Boolean(decisionModal)}
        onClose={() => setDecisionModal(null)}
        title={
          decisionModal?.decision === 'draft'
            ? 'Trả về nháp để chỉnh sửa'
            : decisionModal?.item.kind === 'logistics'
            ? 'Từ chối toàn bộ vật tư'
            : 'Từ chối yêu cầu'
        }
        subtitle={
          decisionModal
            ? `${KIND_LABELS[decisionModal.item.kind]} · ${decisionModal.item.lecturer_name}`
            : ''
        }
        maxWidthClass="max-w-lg"
      >
        {decisionModal && (
          <div className="space-y-4">
            <div className="rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline p-3 text-xs space-y-1">
              <div className="font-semibold text-ink-primary">{decisionModal.item.summary_title}</div>
              <div className="text-ink-secondary">
                {formatDisplayDate(decisionModal.item.target_date)} · {decisionModal.item.time_label}
                {decisionModal.item.hours > 0 ? ` (${formatHours(decisionModal.item.hours)}h)` : ''}
              </div>
              {decisionModal.decision === 'rejected' && decisionModal.item.rawLogistics && (
                <div className="text-[11px] text-amber-800 pt-1">
                  Sẽ đánh dấu <strong>Từ chối</strong> (số lượng thực cấp = 0) cho toàn bộ{' '}
                  {decisionModal.item.rawLogistics.items.length} vật tư trong phiếu này.
                </div>
              )}
              {decisionModal.decision === 'draft' && (
                <div className="text-[11px] text-sky-800 pt-1">
                  Phiếu sẽ chuyển về trạng thái <strong>Nháp</strong> để giảng viên chỉnh sửa và
                  bấm gửi duyệt lại.
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink-primary mb-1.5">
                Ý kiến / đề nghị của Admin cho giảng viên{' '}
                <span className="font-normal text-ink-muted">(không bắt buộc)</span>
              </label>
              <textarea
                rows={3}
                value={reviewNote}
                onChange={(e) => setReviewNote(e.target.value)}
                placeholder={
                  decisionModal.decision === 'draft'
                    ? 'Ví dụ: Vui lòng bổ sung danh sách sinh viên / điều chỉnh lại khung giờ rồi gửi lại...'
                    : 'Ví dụ: Hết vật tư trong kho / trùng lịch sự kiện / chưa đúng định mức...'
                }
                className="w-full rounded-[var(--radius-md)] border border-border-hairline bg-surface p-2.5 text-xs text-ink-primary placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-brand-navy/25"
              />
            </div>

            <div className="flex items-center justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setDecisionModal(null)}>
                Hủy
              </Button>
              <Button
                variant={decisionModal.decision === 'draft' ? 'navy' : 'primary'}
                size="sm"
                loading={isMutating}
                onClick={handleConfirmDecision}
              >
                {decisionModal.decision === 'draft' ? (
                  <>
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Xác nhận trả về nháp</span>
                  </>
                ) : (
                  <>
                    <X className="w-3.5 h-3.5" />
                    <span>Xác nhận từ chối</span>
                  </>
                )}
              </Button>
            </div>
          </div>
        )}
      </ModalShell>

      {/* Detail & Edit Modal (Tutoring, COD & Logistics Item-Level Approval Editor) */}
      <ModalShell
        isOpen={Boolean(detailItem)}
        onClose={closeDetailModal}
        title={detailItem ? detailItem.summary_title : 'Chi tiết yêu cầu'}
        subtitle={
          detailItem
            ? `${KIND_LABELS[detailItem.kind]} · ${detailItem.lecturer_name} (${detailItem.lecturer_user})`
            : ''
        }
        maxWidthClass={detailItem?.rawLogistics ? 'max-w-4xl' : 'max-w-2xl'}
        headerActions={
          detailItem ? (
            <Button
              variant={isEditingDetail ? 'navy' : 'outline'}
              size="sm"
              onClick={() => setIsEditingDetail((prev) => !prev)}
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>{isEditingDetail ? 'Đang chỉnh sửa' : 'Chỉnh sửa'}</span>
            </Button>
          ) : null
        }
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

            {/* Tutoring View / Edit */}
            {detailItem.rawTutoring && tutoringDraft && (
              isEditingDetail ? (
                <div className="rounded-[var(--radius-md)] border border-brand-navy/25 bg-sky-50/30 p-4 space-y-3">
                  <div className="font-bold text-brand-navy">Chỉnh sửa thông tin Tutoring</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
                        Ngày học
                      </label>
                      <input
                        type="date"
                        value={tutoringDraft.booking_date}
                        onChange={(e) =>
                          setTutoringDraft({ ...tutoringDraft, booking_date: e.target.value })
                        }
                        className="w-full h-8 px-2.5 rounded-[var(--radius-sm)] border border-border-hairline bg-surface font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
                        Giờ bắt đầu
                      </label>
                      <input
                        type="time"
                        value={tutoringDraft.time_from}
                        onChange={(e) => {
                          const nextFrom = e.target.value;
                          const calc = calculateDurationHours(nextFrom, tutoringDraft.time_to);
                          setTutoringDraft({
                            ...tutoringDraft,
                            time_from: nextFrom,
                            total_hours: calc !== null ? String(calc) : tutoringDraft.total_hours,
                          });
                        }}
                        className="w-full h-8 px-2.5 rounded-[var(--radius-sm)] border border-border-hairline bg-surface font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
                        Giờ kết thúc
                      </label>
                      <input
                        type="time"
                        value={tutoringDraft.time_to}
                        onChange={(e) => {
                          const nextTo = e.target.value;
                          const calc = calculateDurationHours(tutoringDraft.time_from, nextTo);
                          setTutoringDraft({
                            ...tutoringDraft,
                            time_to: nextTo,
                            total_hours: calc !== null ? String(calc) : tutoringDraft.total_hours,
                          });
                        }}
                        className="w-full h-8 px-2.5 rounded-[var(--radius-sm)] border border-border-hairline bg-surface font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
                        Số giờ (tổng)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step={0.25}
                        value={tutoringDraft.total_hours}
                        onChange={(e) =>
                          setTutoringDraft({ ...tutoringDraft, total_hours: e.target.value })
                        }
                        className="w-full h-8 px-2.5 rounded-[var(--radius-sm)] border border-border-hairline bg-surface font-mono text-xs"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
                        Lớp
                      </label>
                      <input
                        type="text"
                        value={tutoringDraft.class_name}
                        onChange={(e) =>
                          setTutoringDraft({ ...tutoringDraft, class_name: e.target.value })
                        }
                        className="w-full h-8 px-2.5 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
                        Phòng / Địa điểm
                      </label>
                      <input
                        type="text"
                        value={tutoringDraft.room_location}
                        onChange={(e) =>
                          setTutoringDraft({ ...tutoringDraft, room_location: e.target.value })
                        }
                        className="w-full h-8 px-2.5 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-xs"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
                      Chủ đề Tutoring
                    </label>
                    <input
                      type="text"
                      value={tutoringDraft.topic}
                      onChange={(e) =>
                        setTutoringDraft({ ...tutoringDraft, topic: e.target.value })
                      }
                      className="w-full h-8 px-2.5 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
                      Ghi chú buổi học
                    </label>
                    <textarea
                      rows={2}
                      value={tutoringDraft.notes}
                      onChange={(e) =>
                        setTutoringDraft({ ...tutoringDraft, notes: e.target.value })
                      }
                      className="w-full p-2.5 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
                      Ý kiến / ghi chú của Admin cho giảng viên (không bắt buộc)
                    </label>
                    <textarea
                      rows={2}
                      value={tutoringDraft.review_note}
                      onChange={(e) =>
                        setTutoringDraft({ ...tutoringDraft, review_note: e.target.value })
                      }
                      placeholder="Ví dụ: Đã chỉnh lại số giờ cho khớp lịch phòng..."
                      className="w-full p-2.5 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-xs"
                    />
                  </div>
                </div>
              ) : (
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
              )
            )}

            {/* COD View / Edit */}
            {detailItem.rawCod && codDraft && (
              isEditingDetail ? (
                <div className="rounded-[var(--radius-md)] border border-brand-navy/25 bg-violet-50/30 p-4 space-y-3">
                  <div className="font-bold text-brand-navy">Chỉnh sửa thông tin COD</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
                        Ngày thực hiện
                      </label>
                      <input
                        type="date"
                        value={codDraft.booking_date}
                        onChange={(e) =>
                          setCodDraft({ ...codDraft, booking_date: e.target.value })
                        }
                        className="w-full h-8 px-2.5 rounded-[var(--radius-sm)] border border-border-hairline bg-surface font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
                        Giờ bắt đầu
                      </label>
                      <input
                        type="time"
                        value={codDraft.time_from}
                        onChange={(e) => {
                          const nextFrom = e.target.value;
                          const calc = calculateDurationHours(nextFrom, codDraft.time_to);
                          setCodDraft({
                            ...codDraft,
                            time_from: nextFrom,
                            total_hours: calc !== null ? String(calc) : codDraft.total_hours,
                          });
                        }}
                        className="w-full h-8 px-2.5 rounded-[var(--radius-sm)] border border-border-hairline bg-surface font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
                        Giờ kết thúc
                      </label>
                      <input
                        type="time"
                        value={codDraft.time_to}
                        onChange={(e) => {
                          const nextTo = e.target.value;
                          const calc = calculateDurationHours(codDraft.time_from, nextTo);
                          setCodDraft({
                            ...codDraft,
                            time_to: nextTo,
                            total_hours: calc !== null ? String(calc) : codDraft.total_hours,
                          });
                        }}
                        className="w-full h-8 px-2.5 rounded-[var(--radius-sm)] border border-border-hairline bg-surface font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
                        Số giờ (tổng)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step={0.25}
                        value={codDraft.total_hours}
                        onChange={(e) =>
                          setCodDraft({ ...codDraft, total_hours: e.target.value })
                        }
                        className="w-full h-8 px-2.5 rounded-[var(--radius-sm)] border border-border-hairline bg-surface font-mono text-xs"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
                      Phòng / Địa điểm
                    </label>
                    <input
                      type="text"
                      value={codDraft.room_location}
                      onChange={(e) =>
                        setCodDraft({ ...codDraft, room_location: e.target.value })
                      }
                      className="w-full h-8 px-2.5 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
                      Nội dung COD
                    </label>
                    <textarea
                      rows={3}
                      value={codDraft.details}
                      onChange={(e) =>
                        setCodDraft({ ...codDraft, details: e.target.value })
                      }
                      className="w-full p-2.5 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
                      Ý kiến / ghi chú của Admin cho giảng viên (không bắt buộc)
                    </label>
                    <textarea
                      rows={2}
                      value={codDraft.review_note}
                      onChange={(e) =>
                        setCodDraft({ ...codDraft, review_note: e.target.value })
                      }
                      placeholder="Ví dụ: Đã cập nhật phòng họp / điều chỉnh số giờ..."
                      className="w-full p-2.5 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-xs"
                    />
                  </div>
                </div>
              ) : (
                <div className="p-3 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline">
                  <div className="font-bold text-ink-primary mb-1">Nội dung COD</div>
                  <div className="text-ink-secondary whitespace-pre-wrap leading-relaxed">
                    {detailItem.rawCod.details || 'Không có mô tả chi tiết.'}
                  </div>
                </div>
              )
            )}

            {/* Logistics Metadata Edit (when editing) + Item-Level Approval Editor */}
            {detailItem.rawLogistics && (
              <div className="space-y-3">
                {isEditingDetail && logisticsMetaDraft && (
                  <div className="rounded-[var(--radius-md)] border border-brand-navy/25 bg-amber-50/35 p-4 space-y-3">
                    <div className="font-bold text-brand-navy">Chỉnh sửa thông tin chung phiếu Logistics</div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
                          Tên sự kiện / dự án
                        </label>
                        <input
                          type="text"
                          value={logisticsMetaDraft.event_title}
                          onChange={(e) =>
                            setLogisticsMetaDraft({
                              ...logisticsMetaDraft,
                              event_title: e.target.value,
                            })
                          }
                          className="w-full h-8 px-2.5 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
                          Lớp liên quan
                        </label>
                        <input
                          type="text"
                          value={logisticsMetaDraft.class_name}
                          onChange={(e) =>
                            setLogisticsMetaDraft({
                              ...logisticsMetaDraft,
                              class_name: e.target.value,
                            })
                          }
                          className="w-full h-8 px-2.5 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-xs"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
                          Ngày sử dụng
                        </label>
                        <input
                          type="date"
                          value={logisticsMetaDraft.use_date}
                          onChange={(e) =>
                            setLogisticsMetaDraft({
                              ...logisticsMetaDraft,
                              use_date: e.target.value,
                            })
                          }
                          className="w-full h-8 px-2.5 rounded-[var(--radius-sm)] border border-border-hairline bg-surface font-mono text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
                          Khung giờ
                        </label>
                        <input
                          type="text"
                          value={logisticsMetaDraft.time_window}
                          onChange={(e) =>
                            setLogisticsMetaDraft({
                              ...logisticsMetaDraft,
                              time_window: e.target.value,
                            })
                          }
                          className="w-full h-8 px-2.5 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
                          Địa điểm
                        </label>
                        <input
                          type="text"
                          value={logisticsMetaDraft.location}
                          onChange={(e) =>
                            setLogisticsMetaDraft({
                              ...logisticsMetaDraft,
                              location: e.target.value,
                            })
                          }
                          className="w-full h-8 px-2.5 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-xs"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
                        Ghi chú thêm
                      </label>
                      <textarea
                        rows={2}
                        value={logisticsMetaDraft.additional_notes}
                        onChange={(e) =>
                          setLogisticsMetaDraft({
                            ...logisticsMetaDraft,
                            additional_notes: e.target.value,
                          })
                        }
                        className="w-full p-2.5 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-xs"
                      />
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold text-ink-primary">
                    Duyệt từng vật tư / hậu cần ({logisticsDrafts.length} món)
                  </div>
                  <div className="flex items-center gap-2 text-[11px]">
                    <span className="text-ink-muted">Trạng thái dự kiến:</span>
                    <StatusBadge variant={STATUS_META[previewTicketStatus].variant}>
                      {STATUS_META[previewTicketStatus].label}
                    </StatusBadge>
                    <span className="font-mono text-ink-secondary">
                      {formatLogisticsSummaryLabel(previewSummary)}
                    </span>
                  </div>
                </div>

                {logisticsDrafts.length === 0 ? (
                  <div className="p-4 rounded-[var(--radius-md)] border border-dashed border-border-hairline text-center text-ink-muted">
                    Phiếu này chưa có dòng vật tư nào.
                  </div>
                ) : (
                  <div className="border border-border-hairline rounded-[var(--radius-md)] overflow-x-auto">
                    <table className="w-full min-w-[700px] text-left border-collapse">
                      <thead className="bg-surface-subtle border-b border-border-hairline text-[10.5px] font-bold uppercase text-ink-muted">
                        <tr>
                          <th className="py-2 px-3">Vật tư & Ghi chú GV</th>
                          <th className="py-2 px-2.5 text-center whitespace-nowrap w-[88px]">
                            Yêu cầu
                          </th>
                          <th className="py-2 px-2.5 text-center whitespace-nowrap w-[205px]">
                            Quyết định
                          </th>
                          <th className="py-2 px-2.5 text-center whitespace-nowrap w-[105px]">
                            Thực cấp
                          </th>
                          <th className="py-2 px-3 min-w-[180px]">Ghi chú Admin</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-hairline">
                        {logisticsDrafts.map((it, idx) => {
                          const itemSt: GcedLogisticsItemStatus = it.item_status || 'pending';
                          return (
                            <tr
                              key={it.item_id || idx}
                              className={
                                itemSt === 'approved'
                                  ? 'bg-emerald-50/35'
                                  : itemSt === 'rejected'
                                  ? 'bg-rose-50/35'
                                  : ''
                              }
                            >
                              <td className="py-2.5 px-3 align-top">
                                <div className="text-[10.5px] text-ink-muted font-medium">
                                  {it.category}
                                </div>
                                <div className="font-semibold text-ink-primary">{it.item_name}</div>
                                {it.note && (
                                  <div className="text-[11px] text-ink-secondary mt-0.5 italic">
                                    GV: {it.note}
                                  </div>
                                )}
                              </td>
                              <td className="py-2.5 px-2.5 align-top text-center font-mono tabular-nums whitespace-nowrap">
                                <span className="font-bold text-ink-primary">{it.quantity}</span>{' '}
                                <span className="text-ink-muted text-[11px]">{it.unit}</span>
                              </td>
                              <td className="py-2.5 px-2.5 align-top text-center">
                                <div className="inline-flex items-center rounded-[var(--radius-sm)] border border-border-hairline bg-surface p-0.5 gap-0.5">
                                  {(
                                    [
                                      { id: 'approved', label: 'Duyệt' },
                                      { id: 'rejected', label: 'Từ chối' },
                                      { id: 'pending', label: 'Chờ' },
                                    ] as const
                                  ).map((opt) => {
                                    const active = itemSt === opt.id;
                                    const activeCls =
                                      opt.id === 'approved'
                                        ? 'bg-emerald-600 text-white'
                                        : opt.id === 'rejected'
                                        ? 'bg-brand-red text-white'
                                        : 'bg-amber-500 text-white';
                                    return (
                                      <button
                                        key={opt.id}
                                        type="button"
                                        onClick={() => setLogisticsItemDecision(idx, opt.id)}
                                        className={`px-2 py-1 rounded-[calc(var(--radius-sm)-2px)] text-[10.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                                          active
                                            ? activeCls
                                            : 'text-ink-secondary hover:bg-surface-subtle'
                                        }`}
                                      >
                                        {opt.label}
                                      </button>
                                    );
                                  })}
                                </div>
                              </td>
                              <td className="py-2.5 px-2.5 align-top text-center">
                                <input
                                  type="number"
                                  min={0}
                                  step="any"
                                  aria-label={`Số lượng thực cấp cho ${it.item_name}`}
                                  disabled={itemSt !== 'approved'}
                                  value={
                                    itemSt === 'approved'
                                      ? it.approved_quantity ?? it.quantity
                                      : itemSt === 'rejected'
                                      ? 0
                                      : ''
                                  }
                                  placeholder="—"
                                  onChange={(e) => {
                                    const v = e.target.value;
                                    updateLogisticsDraftItem(idx, {
                                      approved_quantity:
                                        v === '' ? 0 : Math.max(0, Number(v) || 0),
                                    });
                                  }}
                                  className="w-20 h-7 px-2 text-center font-mono tabular-nums rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-xs text-ink-primary disabled:bg-surface-subtle disabled:text-ink-muted focus:outline-none focus:ring-2 focus:ring-brand-navy/20"
                                />
                              </td>
                              <td className="py-2.5 px-3 align-top">
                                <input
                                  type="text"
                                  value={it.admin_note || ''}
                                  onChange={(e) =>
                                    updateLogisticsDraftItem(idx, { admin_note: e.target.value })
                                  }
                                  placeholder="Ghi chú riêng cho món..."
                                  className="w-full h-7 px-2 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-xs text-ink-primary placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-brand-navy/20"
                                />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}

                {detailItem.rawLogistics.additional_notes && !isEditingDetail && (
                  <div className="p-3 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline text-ink-secondary">
                    <strong className="text-ink-primary">Ghi chú thêm của GV: </strong>
                    {detailItem.rawLogistics.additional_notes}
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
                    Ghi chú chung của phiếu (tuỳ chọn)
                  </label>
                  <input
                    type="text"
                    value={ticketReviewNote}
                    onChange={(e) => setTicketReviewNote(e.target.value)}
                    placeholder="Ví dụ: Liên hệ phòng hậu cần nhận đồ trước 15 phút..."
                    className="w-full h-8 px-3 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-xs text-ink-primary placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-brand-navy/20"
                  />
                </div>
              </div>
            )}

            {/* Review & Edit History */}
            {(detailItem.reviewed_by || detailItem.review_note || detailItem.admin_edited_at) && (
              <div className="p-3 rounded-[var(--radius-md)] bg-slate-50 border border-border-hairline space-y-1">
                <div className="font-bold text-ink-primary">Lịch sử phản hồi & chỉnh sửa Admin</div>
                {detailItem.reviewed_by && (
                  <div className="text-ink-secondary">
                    Người xử lý: <span className="font-mono">{detailItem.reviewed_by}</span>
                    {detailItem.reviewed_at
                      ? ` · ${new Date(detailItem.reviewed_at).toLocaleString('vi-VN')}`
                      : ''}
                    {detailItem.review_action === 'returned_to_draft' ? ' · Đã trả về nháp' : ''}
                  </div>
                )}
                {detailItem.admin_edited_at && (
                  <div className="text-brand-navy">
                    Chỉnh sửa gần nhất:{' '}
                    <span className="font-mono">{detailItem.admin_edited_by || 'admin'}</span> ·{' '}
                    {new Date(detailItem.admin_edited_at).toLocaleString('vi-VN')}
                  </div>
                )}
                {detailItem.review_note && (
                  <div className="text-ink-primary">Ý kiến Admin: {detailItem.review_note}</div>
                )}
              </div>
            )}

            {/* Actions */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border-hairline">
              <div className="flex items-center gap-2">
                {!isEditingDetail && detailItem.status !== 'draft' && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={isMutating}
                    onClick={() => openDecisionModal(detailItem, 'draft')}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Trả về nháp</span>
                  </Button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {isEditingDetail ? (
                  <>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={isMutating}
                      onClick={() => setIsEditingDetail(false)}
                    >
                      Hủy sửa
                    </Button>
                    <Button
                      variant="navy"
                      size="sm"
                      loading={isMutating}
                      onClick={handleSaveDetailEdits}
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>Lưu chỉnh sửa</span>
                    </Button>
                  </>
                ) : detailItem.rawLogistics ? (
                  <>
                    <Button
                      variant="danger"
                      size="sm"
                      disabled={isMutating}
                      onClick={() => openDecisionModal(detailItem, 'rejected')}
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Từ chối toàn bộ</span>
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={isMutating}
                      onClick={async () => {
                        await onReviewOne(detailItem, 'approved', ticketReviewNote);
                        closeDetailModal();
                      }}
                    >
                      <CheckCheck className="w-3.5 h-3.5" />
                      <span>Duyệt toàn bộ</span>
                    </Button>
                    <Button
                      variant="navy"
                      size="sm"
                      loading={isMutating}
                      disabled={logisticsDrafts.length === 0}
                      onClick={handleSaveLogisticsItemReview}
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>Lưu kết quả duyệt</span>
                    </Button>
                  </>
                ) : (
                  <>
                    {detailItem.status !== 'rejected' && (
                      <Button
                        variant="danger"
                        size="sm"
                        disabled={isMutating}
                        onClick={() => openDecisionModal(detailItem, 'rejected')}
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
                          closeDetailModal();
                        }}
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Phê duyệt</span>
                      </Button>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </ModalShell>
    </div>
  );
};
