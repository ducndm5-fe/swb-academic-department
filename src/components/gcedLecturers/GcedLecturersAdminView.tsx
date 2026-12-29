import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Database,
  Download,
  FileSpreadsheet,
  LayoutDashboard,
  Lock,
  MessageSquareText,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Unlock,
  X,
} from 'lucide-react';
import { useAuth } from '../AuthGate';
import {
  GCED_POSITION_MAP,
  GCED_POSITION_OPTIONS,
  GcedAdminBundle,
  GcedAdminSubTab,
  GcedLecturerOverviewRow,
  GcedLecturerRoleRecord,
  GcedLogisticsItem,
  GcedPayrollCycle,
  GcedPositionType,
  GcedRequestStatus,
  GcedTermOption,
  GcedUnifiedApprovalItem,
} from '../../types/gcedAdmin';
import {
  batchApproveGcedRequests,
  buildLecturerOverviewRows,
  buildUnifiedApprovalItems,
  copyRolesFromTerm,
  exportGcedOverviewCsv,
  formatDisplayDate,
  formatHours,
  formatLogisticsSummaryLabel,
  getRecentPayrollCycles,
  isDateInRange,
  loadGcedAdminBundle,
  loadGcedAdminTerms,
  reviewGcedRequest,
  reviewLogisticsItems,
  updateGcedRequestDetails,
  upsertGcedLecturerRole,
} from '../../services/gcedAdminService';
import { Button, DrawerShell, ModalShell, SectionCard, StatusBadge } from '../ui';
import { GcedAdminOverviewTab } from './GcedAdminOverviewTab';
import { GcedApprovalsTab } from './GcedApprovalsTab';
import { GcedRolesQuotaTab } from './GcedRolesQuotaTab';
import { GcedReportsAuditTab } from './GcedReportsAuditTab';
import { GcedSqlSetupModal } from './GcedSqlSetupModal';

const SUB_TABS: Array<{ id: GcedAdminSubTab; label: string; icon: React.ReactNode }> = [
  { id: 'overview', label: 'Overview', icon: <LayoutDashboard className="w-3.5 h-3.5" /> },
  { id: 'approvals', label: 'Approvals', icon: <ClipboardCheck className="w-3.5 h-3.5" /> },
  { id: 'roles', label: 'Roles & 8h Quota', icon: <ShieldCheck className="w-3.5 h-3.5" /> },
  { id: 'reports', label: 'Weekly Reports', icon: <FileSpreadsheet className="w-3.5 h-3.5" /> },
];

interface ToastState {
  tone: 'success' | 'error' | 'warning';
  message: string;
}

export const GcedLecturersAdminView: React.FC = () => {
  const auth = useAuth();
  const reviewerEmail = auth.user?.email || undefined;

  const recentCycles = useMemo(() => getRecentPayrollCycles(6), []);
  const [selectedCycleStart, setSelectedCycleStart] = useState<string>(recentCycles[0].start);
  const activeCycle: GcedPayrollCycle = useMemo(
    () => recentCycles.find((c) => c.start === selectedCycleStart) || recentCycles[0],
    [recentCycles, selectedCycleStart]
  );

  const [terms, setTerms] = useState<GcedTermOption[]>([]);
  const [selectedTermCode, setSelectedTermCode] = useState<string>('');
  const [bundle, setBundle] = useState<GcedAdminBundle | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [isMutating, setIsMutating] = useState<boolean>(false);
  const [savingRoleUser, setSavingRoleUser] = useState<string | null>(null);

  const [activeSubTab, setActiveSubTab] = useState<GcedAdminSubTab>('overview');
  const [approvalLecturerFilter, setApprovalLecturerFilter] = useState<string>('');
  const [isSqlModalOpen, setIsSqlModalOpen] = useState<boolean>(false);
  const [inspectedUser, setInspectedUser] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  // Drawer inline role editor state
  const [drawerRoleDraft, setDrawerRoleDraft] = useState<GcedLecturerRoleRecord | null>(null);
  const [drawerDecisionModal, setDrawerDecisionModal] = useState<{
    item: GcedUnifiedApprovalItem;
    decision: 'rejected' | 'draft';
  } | null>(null);
  const [drawerReviewNote, setDrawerReviewNote] = useState<string>('');

  const showToast = useCallback((tone: ToastState['tone'], message: string) => {
    setToast({ tone, message });
    window.setTimeout(() => {
      setToast((cur) => (cur?.message === message ? null : cur));
    }, 4500);
  }, []);

  const loadData = useCallback(
    async (termOverride?: GcedTermOption, silent = false) => {
      if (silent) setIsRefreshing(true);
      else setIsLoading(true);
      try {
        let activeTerm = termOverride;
        if (!activeTerm) {
          const loadedTerms = await loadGcedAdminTerms();
          setTerms(loadedTerms);
          activeTerm =
            loadedTerms.find((t) => t.termCode === selectedTermCode) || loadedTerms[0];
          if (activeTerm && activeTerm.termCode !== selectedTermCode) {
            setSelectedTermCode(activeTerm.termCode);
          }
        }
        if (activeTerm) {
          const data = await loadGcedAdminBundle(activeTerm);
          setBundle(data);
        }
      } catch (err: any) {
        showToast('error', err?.message || 'Không thể tải dữ liệu GCED Lecturers.');
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [selectedTermCode, showToast]
  );

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleChangeTerm = async (nextTermCode: string) => {
    setSelectedTermCode(nextTermCode);
    const termObj = terms.find((t) => t.termCode === nextTermCode);
    if (termObj) {
      await loadData(termObj, true);
    }
  };

  const handleRefresh = async () => {
    const termObj = terms.find((t) => t.termCode === selectedTermCode);
    await loadData(termObj, true);
  };

  const overviewRows = useMemo(
    () => (bundle ? buildLecturerOverviewRows(bundle, activeCycle) : []),
    [bundle, activeCycle]
  );

  const unifiedApprovals = useMemo(
    () => (bundle ? buildUnifiedApprovalItems(bundle) : []),
    [bundle]
  );

  const totalPendingCount = useMemo(
    () =>
      unifiedApprovals.filter(
        (i) => i.status === 'pending_approval' || i.status === 'partially_approved'
      ).length,
    [unifiedApprovals]
  );

  const missingTablesCount = useMemo(() => {
    if (!bundle) return 0;
    return Object.values(bundle.tableState).filter((ok) => !ok).length;
  }, [bundle]);

  const inspectedRow: GcedLecturerOverviewRow | null = useMemo(() => {
    if (!inspectedUser) return null;
    return overviewRows.find((r) => r.profile.localUser === inspectedUser) || null;
  }, [inspectedUser, overviewRows]);

  const inspectedBookings = useMemo(() => {
    if (!inspectedUser) return [];
    return unifiedApprovals.filter((it) => it.lecturer_user === inspectedUser);
  }, [inspectedUser, unifiedApprovals]);

  useEffect(() => {
    if (inspectedRow) {
      setDrawerRoleDraft({ ...inspectedRow.role });
    } else {
      setDrawerRoleDraft(null);
    }
  }, [inspectedRow]);

  const handleSaveRole = async (record: GcedLecturerRoleRecord) => {
    setSavingRoleUser(record.lecturer_user);
    try {
      const res = await upsertGcedLecturerRole(record, reviewerEmail);
      if (res.saved) {
        setBundle((prev) =>
          prev
            ? {
                ...prev,
                rolesByUser: {
                  ...prev.rolesByUser,
                  [res.saved!.lecturer_user]: res.saved!,
                },
              }
            : prev
        );
      }
      if (res.success) {
        showToast(
          'success',
          `Đã cập nhật chức vụ ${GCED_POSITION_MAP[record.position].label} cho ${
            record.lecturer_name || record.lecturer_user
          }.`
        );
      } else {
        showToast('warning', res.error || 'Đã lưu tạm local. Hãy chạy SQL migration.');
        if (res.tableMissing) setIsSqlModalOpen(true);
      }
    } finally {
      setSavingRoleUser(null);
    }
  };

  const handleSaveAllRoles = async (records: GcedLecturerRoleRecord[]) => {
    setIsMutating(true);
    let okCount = 0;
    let warnCount = 0;
    let openedSql = false;
    try {
      const nextMap: Record<string, GcedLecturerRoleRecord> = {};
      for (const rec of records) {
        const res = await upsertGcedLecturerRole(rec, reviewerEmail);
        if (res.saved) nextMap[res.saved.lecturer_user] = res.saved;
        if (res.success) okCount++;
        else {
          warnCount++;
          if (res.tableMissing && !openedSql) {
            openedSql = true;
            setIsSqlModalOpen(true);
          }
        }
      }
      setBundle((prev) =>
        prev ? { ...prev, rolesByUser: { ...prev.rolesByUser, ...nextMap } } : prev
      );
      if (warnCount === 0) {
        showToast('success', `Đã lưu ${okCount} cấu hình chức vụ giảng viên.`);
      } else {
        showToast(
          'warning',
          `Đã lưu ${okCount} bản ghi lên DB, ${warnCount} bản ghi lưu tạm local (thiếu bảng).`
        );
      }
    } finally {
      setIsMutating(false);
    }
  };

  const handleQuickChangePosition = async (
    row: GcedLecturerOverviewRow,
    nextPos: GcedPositionType
  ) => {
    const meta = GCED_POSITION_MAP[nextPos];
    await handleSaveRole({
      ...row.role,
      term_code: selectedTermCode,
      lecturer_user: row.profile.localUser,
      lecturer_name: row.profile.fullName,
      lecturer_email: row.profile.emailFpt || row.profile.email || null,
      position: nextPos,
      require_cod_tutor_hours: meta.defaultRequireHours,
      min_required_hours: meta.defaultMinHours,
    });
  };

  const handleCopyRolesFromTerm = async (sourceTermCode: string) => {
    const res = await copyRolesFromTerm(sourceTermCode, selectedTermCode, reviewerEmail);
    if (Object.keys(res.savedMap).length > 0) {
      setBundle((prev) =>
        prev ? { ...prev, rolesByUser: { ...prev.rolesByUser, ...res.savedMap } } : prev
      );
    }
    if (res.tableMissing) {
      showToast('warning', res.error || 'Cần chạy SQL nâng cấp cột term_code trước khi sao chép.');
      setIsSqlModalOpen(true);
    } else if (res.copied === 0 && res.error) {
      showToast('warning', res.error);
    } else if (res.failed === 0) {
      showToast(
        'success',
        `Đã sao chép ${res.copied} chức vụ từ kỳ ${sourceTermCode} sang kỳ ${selectedTermCode}.`
      );
    } else {
      showToast(
        'warning',
        `Đã chép ${res.copied} chức vụ (${res.failed} lỗi). ${res.error || ''}`
      );
    }
  };

  const handleReviewOne = async (
    item: GcedUnifiedApprovalItem,
    decision: GcedRequestStatus,
    note?: string
  ) => {
    setIsMutating(true);
    try {
      const res = await reviewGcedRequest({
        kind: item.kind,
        id: item.id,
        decision,
        reviewerEmail,
        reviewNote: note,
        logisticsItems: item.rawLogistics?.items,
      });
      if (!res.success) {
        showToast('error', res.error || 'Không thể cập nhật trạng thái.');
        if (res.tableMissing) setIsSqlModalOpen(true);
        return;
      }

      const nowIso = new Date().toISOString();
      const applyPatch = <T extends { id: string }>(arr: T[]): T[] =>
        arr.map((row) =>
          row.id === item.id
            ? {
                ...row,
                status: decision,
                reviewed_by: reviewerEmail || 'admin',
                reviewed_at: nowIso,
                review_note: (note || '').trim() || null,
                ...(res.reviewAction ? { review_action: res.reviewAction } : {}),
                ...(item.kind === 'logistics' && res.updatedItems ? { items: res.updatedItems } : {}),
              }
            : row
        );

      setBundle((prev) => {
        if (!prev) return prev;
        if (item.kind === 'tutoring') return { ...prev, tutoringBookings: applyPatch(prev.tutoringBookings) };
        if (item.kind === 'cod') return { ...prev, codBookings: applyPatch(prev.codBookings) };
        return { ...prev, logisticsRequests: applyPatch(prev.logisticsRequests) };
      });

      const actionLabel =
        decision === 'approved'
          ? 'Đã phê duyệt'
          : decision === 'rejected'
          ? 'Đã từ chối'
          : 'Đã trả về nháp';
      showToast('success', `${actionLabel}: ${item.summary_title}`);
    } finally {
      setIsMutating(false);
    }
  };

  const handleReviewLogisticsItems = async (
    item: GcedUnifiedApprovalItem,
    draftItems: GcedLogisticsItem[],
    note?: string
  ): Promise<boolean> => {
    setIsMutating(true);
    try {
      const res = await reviewLogisticsItems({
        id: item.id,
        items: draftItems,
        reviewerEmail,
        reviewNote: note,
      });
      if (!res.success || !res.nextStatus || !res.nextItems) {
        showToast('error', res.error || 'Không thể lưu kết quả duyệt từng vật tư.');
        if (res.tableMissing) setIsSqlModalOpen(true);
        return false;
      }

      const nowIso = new Date().toISOString();
      setBundle((prev) =>
        prev
          ? {
              ...prev,
              logisticsRequests: prev.logisticsRequests.map((row) =>
                row.id === item.id
                  ? {
                      ...row,
                      status: res.nextStatus!,
                      items: res.nextItems!,
                      reviewed_by: reviewerEmail || 'admin',
                      reviewed_at: nowIso,
                      review_note: (note || '').trim() || null,
                      ...(res.reviewAction ? { review_action: res.reviewAction } : {}),
                    }
                  : row
              ),
            }
          : prev
      );

      const stText =
        res.nextStatus === 'approved'
          ? 'Đã duyệt toàn bộ'
          : res.nextStatus === 'rejected'
          ? 'Đã từ chối toàn bộ'
          : res.nextStatus === 'partially_approved'
          ? 'Duyệt một phần'
          : 'Chờ duyệt';
      showToast('success', `Đã lưu kết quả duyệt vật tư (${stText}): ${item.summary_title}`);
      return true;
    } finally {
      setIsMutating(false);
    }
  };

  const handleUpdateRequestDetails = async (
    item: GcedUnifiedApprovalItem,
    fields: Record<string, any>
  ): Promise<boolean> => {
    setIsMutating(true);
    try {
      const res = await updateGcedRequestDetails({
        kind: item.kind,
        id: item.id,
        fields,
        editorEmail: reviewerEmail,
      });
      if (!res.success || !res.savedFields) {
        showToast('error', res.error || 'Không thể lưu thay đổi thông tin phiếu.');
        if (res.tableMissing) setIsSqlModalOpen(true);
        return false;
      }

      const patch = res.savedFields;
      const applyEdit = <T extends { id: string }>(arr: T[]): T[] =>
        arr.map((row) => (row.id === item.id ? { ...row, ...patch } : row));

      setBundle((prev) => {
        if (!prev) return prev;
        if (item.kind === 'tutoring') return { ...prev, tutoringBookings: applyEdit(prev.tutoringBookings) };
        if (item.kind === 'cod') return { ...prev, codBookings: applyEdit(prev.codBookings) };
        return { ...prev, logisticsRequests: applyEdit(prev.logisticsRequests) };
      });

      if (res.auditColumnsMissing) {
        showToast(
          'warning',
          `Đã lưu thay đổi (${item.summary_title}). Chạy bổ sung SQL Schema để lưu vết người chỉnh sửa (admin_edited_by/at).`
        );
      } else {
        showToast('success', `Đã cập nhật thông tin: ${item.summary_title}`);
      }
      return true;
    } finally {
      setIsMutating(false);
    }
  };

  const handleBatchApprove = async (itemsToApprove: GcedUnifiedApprovalItem[]) => {
    setIsMutating(true);
    try {
      const res = await batchApproveGcedRequests(itemsToApprove, reviewerEmail);
      await handleRefresh();
      if (res.failed === 0) {
        showToast('success', `Đã phê duyệt hàng loạt ${res.approved} yêu cầu.`);
      } else {
        showToast(
          'warning',
          `Duyệt thành công ${res.approved}, lỗi ${res.failed}. ${res.lastError || ''}`
        );
      }
    } finally {
      setIsMutating(false);
    }
  };

  const handleOpenApprovalsForLecturer = (user?: string) => {
    setApprovalLecturerFilter(user || '');
    setActiveSubTab('approvals');
  };

  return (
    <div className="space-y-4">
      {/* Header Card */}
      <SectionCard padding="md">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <div className="w-8 h-8 rounded-[var(--radius-md)] bg-brand-navy text-white flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <h1 className="text-lg font-extrabold text-ink-primary tracking-tight">
                GCED Lecturers · Admin Console
              </h1>
              {bundle && (
                <span className="text-[11px] font-mono text-ink-muted">
                  {Object.keys(bundle.classesByNorm).length} lớp EGC/GCS
                </span>
              )}
            </div>
            <p className="text-xs text-ink-secondary mt-1">
              Quản lý toàn diện giảng viên GCED, phê duyệt yêu cầu Tutoring / COD / Logistics, định
              danh <strong>Unit Chair</strong> ràng 8h báo cáo và giám sát nhận xét hàng tuần.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {/* Term Selector */}
            <select
              aria-label="Chọn học kỳ"
              value={selectedTermCode}
              onChange={(e) => handleChangeTerm(e.target.value)}
              disabled={terms.length === 0 || isLoading}
              className="h-8 px-2.5 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-xs font-semibold text-ink-primary focus:outline-none focus:ring-2 focus:ring-brand-navy/20 cursor-pointer"
            >
              {terms.map((t) => (
                <option key={t.termCode} value={t.termCode}>
                  Kỳ {t.termCode} ({t.semester} {t.year} · {t.classCount} lớp)
                </option>
              ))}
            </select>

            {/* Payroll Cycle Selector */}
            <select
              aria-label="Chọn chu kỳ lương"
              value={selectedCycleStart}
              onChange={(e) => setSelectedCycleStart(e.target.value)}
              className="h-8 px-2.5 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-xs font-mono text-ink-primary focus:outline-none focus:ring-2 focus:ring-brand-navy/20 cursor-pointer"
            >
              {recentCycles.map((c) => (
                <option key={c.start} value={c.start}>
                  Chu kỳ: {c.shortLabel}
                </option>
              ))}
            </select>

            <Button
              variant="outline"
              size="sm"
              onClick={handleRefresh}
              disabled={isLoading || isRefreshing}
              className="whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>Sync</span>
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={() => exportGcedOverviewCsv(overviewRows, selectedTermCode, activeCycle)}
              disabled={overviewRows.length === 0}
              className="whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </Button>

            <Button
              variant={missingTablesCount > 0 ? 'danger' : 'outline'}
              size="sm"
              onClick={() => setIsSqlModalOpen(true)}
              className="whitespace-nowrap shrink-0"
            >
              <Database className="w-3.5 h-3.5" />
              <span>
                SQL Schema{missingTablesCount > 0 ? ` (${missingTablesCount} thiếu)` : ''}
              </span>
            </Button>
          </div>
        </div>

        {/* Sub-tab Segmented Bar */}
        <div className="mt-4 pt-3 border-t border-border-hairline flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex flex-wrap items-center gap-1 bg-surface-subtle p-1 rounded-[var(--radius-md)] border border-border-hairline">
            {SUB_TABS.map((tab) => {
              const active = activeSubTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveSubTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-surface text-brand-navy shadow-sm border border-border-hairline/80'
                      : 'text-ink-secondary hover:text-ink-primary border border-transparent'
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                  {tab.id === 'approvals' && totalPendingCount > 0 && (
                    <span className="ml-0.5 px-1.5 py-0.5 rounded bg-brand-red text-white text-[10px] font-mono tabular-nums font-bold leading-none">
                      {totalPendingCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="text-[11px] text-ink-muted font-mono">
            Chu kỳ tính 8h Unit Chair: <strong className="text-ink-primary">{activeCycle.label}</strong>
          </div>
        </div>
      </SectionCard>

      {/* Missing Tables Warning */}
      {bundle && missingTablesCount > 0 && (
        <div className="rounded-[var(--radius-lg)] border border-amber-300 bg-amber-50 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-amber-950 text-xs">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              {missingTablesCount === 1 && !bundle.tableState.reviewAuditColumns ? (
                <>
                  <strong>Cần bổ sung cột ghi vết duyệt & chỉnh sửa Admin.</strong> Bấm{' '}
                  <strong>SQL Schema</strong> để copy đoạn migration thêm{' '}
                  <code className="font-mono">review_action</code>,{' '}
                  <code className="font-mono">admin_edited_by</code>,{' '}
                  <code className="font-mono">admin_edited_at</code> (dữ liệu hiện tại vẫn hoạt động bình thường).
                </>
              ) : missingTablesCount === 1 && !bundle.tableState.rolesTermScoped && bundle.tableState.lecturerRoles ? (
                <>
                  <strong>Bảng gced_lecturer_roles cần nâng cấp theo từng học kỳ.</strong> Bấm{' '}
                  <strong>SQL Schema</strong> để copy đoạn migration bổ sung cột{' '}
                  <code className="font-mono">term_code</code> và chức vụ{' '}
                  <strong>Programme Head</strong> (giữ nguyên dữ liệu cũ).
                </>
              ) : (
                <>
                  <strong>Phát hiện {missingTablesCount} mục Supabase cần thiết lập/nâng cấp.</strong>{' '}
                  Bấm <strong>SQL Schema</strong> để copy đoạn migration tạo/nâng cấp{' '}
                  <code className="font-mono">gced_lecturer_roles</code> (theo từng kỳ +{' '}
                  Programme Head), cột audit <code className="font-mono">review_action / admin_edited_*</code> và cấp quyền phê duyệt Admin (không mất dữ liệu cũ).
                </>
              )}
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setIsSqlModalOpen(true)}
            className="whitespace-nowrap shrink-0 border-amber-400 bg-white text-amber-900 hover:bg-amber-100"
          >
            <Database className="w-3.5 h-3.5" />
            <span>Mở SQL Schema</span>
          </Button>
        </div>
      )}

      {/* Toast Feedback */}
      {toast && (
        <div
          role="status"
          className={`rounded-[var(--radius-md)] border px-4 py-2.5 text-xs font-medium flex items-center justify-between gap-3 ${
            toast.tone === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : toast.tone === 'warning'
              ? 'bg-amber-50 border-amber-300 text-amber-900'
              : 'bg-status-failed-bg border-status-failed-border text-status-failed'
          }`}
        >
          <div className="flex items-center gap-2">
            {toast.tone === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{toast.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="p-0.5 opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Loading Skeleton */}
      {isLoading || !bundle ? (
        <SectionCard padding="lg">
          <div className="flex items-center gap-2.5 text-xs font-medium text-ink-secondary">
            <span className="w-4 h-4 rounded-full border-2 border-border-hairline border-t-brand-navy animate-spin" />
            <span>Đang đồng bộ dữ liệu GCED Lecturers từ Supabase…</span>
          </div>
        </SectionCard>
      ) : (
        <>
          {activeSubTab === 'overview' && (
            <GcedAdminOverviewTab
              rows={overviewRows}
              codBookings={bundle.codBookings}
              tutoringBookings={bundle.tutoringBookings}
              cycle={activeCycle}
              termCode={selectedTermCode}
              onInspectLecturer={(row) => setInspectedUser(row.profile.localUser)}
              onOpenApprovalsForLecturer={handleOpenApprovalsForLecturer}
              onQuickChangePosition={handleQuickChangePosition}
              savingRoleUser={savingRoleUser}
            />
          )}

          {activeSubTab === 'approvals' && (
            <GcedApprovalsTab
              items={unifiedApprovals}
              lecturers={bundle.lecturers}
              cycle={activeCycle}
              termCode={selectedTermCode}
              lecturerFilter={approvalLecturerFilter}
              onChangeLecturerFilter={setApprovalLecturerFilter}
              onReviewOne={handleReviewOne}
              onReviewLogisticsItems={handleReviewLogisticsItems}
              onUpdateRequestDetails={handleUpdateRequestDetails}
              onBatchApprove={handleBatchApprove}
              isMutating={isMutating}
            />
          )}

          {activeSubTab === 'roles' && (
            <GcedRolesQuotaTab
              rows={overviewRows}
              cycle={activeCycle}
              termCode={selectedTermCode}
              terms={terms}
              onSaveRole={handleSaveRole}
              onSaveAllRoles={handleSaveAllRoles}
              onCopyFromTerm={handleCopyRolesFromTerm}
              tableExists={bundle.tableState.lecturerRoles}
              rolesTermScoped={bundle.tableState.rolesTermScoped}
            />
          )}

          {activeSubTab === 'reports' && (
            <GcedReportsAuditTab
              studentReports={bundle.studentReports}
              classReports={bundle.classReports}
              classes={Object.values(bundle.classesByNorm)}
              studentRoster={bundle.studentRoster}
              lecturers={bundle.lecturers}
            />
          )}
        </>
      )}

      {/* Lecturer 360° Drawer */}
      <DrawerShell
        isOpen={Boolean(inspectedRow)}
        onClose={() => setInspectedUser(null)}
        maxWidthClass="max-w-xl"
        ariaLabel="Chi tiết giảng viên GCED"
      >
        {inspectedRow && drawerRoleDraft && (
          <div className="flex flex-col h-full">
            <div className="px-5 py-4 border-b border-border-hairline flex items-start justify-between gap-3 shrink-0 bg-surface">
              <div className="min-w-0">
                <h2 className="text-base font-bold text-ink-primary truncate">
                  {inspectedRow.profile.fullName}
                </h2>
                <div className="text-xs text-ink-muted font-mono mt-0.5 truncate">
                  {inspectedRow.profile.displayHandle}
                  {inspectedRow.profile.emailFpt ? ` · ${inspectedRow.profile.emailFpt}` : ''}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInspectedUser(null)}
                aria-label="Đóng"
                className="p-1.5 rounded-[var(--radius-sm)] text-ink-muted hover:text-ink-primary hover:bg-surface-subtle cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
              {/* Role & 8h Quota Inline Editor */}
              <div className="rounded-[var(--radius-lg)] border border-border-hairline bg-surface-subtle/60 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-bold text-ink-primary">
                    Chức vụ kỳ {selectedTermCode} & Quota mở báo cáo
                  </div>
                  {inspectedRow.role.require_cod_tutor_hours ? (
                    inspectedRow.isTeachingReportUnlocked ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                        <Unlock className="w-3.5 h-3.5" />
                        Đã mở ({formatHours(inspectedRow.cycleCombinedHours)}h)
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand-red">
                        <Lock className="w-3.5 h-3.5" />
                        Thiếu {formatHours(inspectedRow.missingHoursForReport)}h
                      </span>
                    )
                  ) : (
                    <span className="text-[11px] text-ink-muted">Miễn ràng giờ</span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[10.5px] font-bold uppercase text-ink-muted mb-1">
                      Chức vụ
                    </label>
                    <select
                      value={drawerRoleDraft.position}
                      onChange={(e) => {
                        const pos = e.target.value as GcedPositionType;
                        const meta = GCED_POSITION_MAP[pos];
                        setDrawerRoleDraft({
                          ...drawerRoleDraft,
                          position: pos,
                          require_cod_tutor_hours: meta.defaultRequireHours,
                          min_required_hours: meta.defaultMinHours,
                        });
                      }}
                      className="w-full h-8 px-2 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-xs font-semibold"
                    >
                      {GCED_POSITION_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10.5px] font-bold uppercase text-ink-muted mb-1">
                      Ràng giờ báo cáo
                    </label>
                    <label className="h-8 px-2.5 rounded-[var(--radius-sm)] border border-border-hairline bg-surface flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={drawerRoleDraft.require_cod_tutor_hours}
                        onChange={(e) =>
                          setDrawerRoleDraft({
                            ...drawerRoleDraft,
                            require_cod_tutor_hours: e.target.checked,
                            min_required_hours:
                              e.target.checked && Number(drawerRoleDraft.min_required_hours) <= 0
                                ? 8
                                : drawerRoleDraft.min_required_hours,
                          })
                        }
                        className="accent-brand-navy"
                      />
                      <span>{drawerRoleDraft.require_cod_tutor_hours ? 'Bắt buộc' : 'Miễn'}</span>
                    </label>
                  </div>

                  <div>
                    <label className="block text-[10.5px] font-bold uppercase text-ink-muted mb-1">
                      Số giờ tối thiểu
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step={0.5}
                      disabled={!drawerRoleDraft.require_cod_tutor_hours}
                      value={
                        drawerRoleDraft.require_cod_tutor_hours
                          ? drawerRoleDraft.min_required_hours
                          : 0
                      }
                      onChange={(e) =>
                        setDrawerRoleDraft({
                          ...drawerRoleDraft,
                          min_required_hours: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="w-full h-8 px-2.5 font-mono tabular-nums rounded-[var(--radius-sm)] border border-border-hairline bg-surface disabled:bg-surface-subtle"
                    />
                  </div>
                </div>

                <div className="flex justify-end">
                  <Button
                    variant="navy"
                    size="sm"
                    loading={savingRoleUser === inspectedRow.profile.localUser}
                    onClick={() =>
                      handleSaveRole({
                        ...drawerRoleDraft,
                        term_code: selectedTermCode,
                      })
                    }
                  >
                    Lưu chức vụ kỳ {selectedTermCode}
                  </Button>
                </div>
              </div>

              {/* Cycle Breakdown */}
              <div className="grid grid-cols-3 gap-2.5">
                <div className="rounded-[var(--radius-md)] border border-border-hairline p-3">
                  <div className="text-[10.5px] uppercase font-bold text-ink-muted">COD chu kỳ</div>
                  <div className="text-lg font-mono font-bold text-ink-primary mt-0.5 tabular-nums">
                    {formatHours(
                      inspectedRow.cycleCodApprovedHours + inspectedRow.cycleCodPendingHours
                    )}
                    h
                  </div>
                  <div className="text-[10.5px] text-ink-muted">
                    Duyệt {formatHours(inspectedRow.cycleCodApprovedHours)}h
                  </div>
                </div>
                <div className="rounded-[var(--radius-md)] border border-border-hairline p-3">
                  <div className="text-[10.5px] uppercase font-bold text-ink-muted">
                    Tutoring chu kỳ
                  </div>
                  <div className="text-lg font-mono font-bold text-ink-primary mt-0.5 tabular-nums">
                    {formatHours(
                      inspectedRow.cycleTutoringApprovedHours +
                        inspectedRow.cycleTutoringPendingHours
                    )}
                    h
                  </div>
                  <div className="text-[10.5px] text-ink-muted">
                    Duyệt {formatHours(inspectedRow.cycleTutoringApprovedHours)}h
                  </div>
                </div>
                <div className="rounded-[var(--radius-md)] border border-border-hairline p-3">
                  <div className="text-[10.5px] uppercase font-bold text-ink-muted">Báo cáo tuần</div>
                  <div className="text-lg font-mono font-bold text-ink-primary mt-0.5 tabular-nums">
                    {inspectedRow.studentReportsCount}/{inspectedRow.classReportsCount}
                  </div>
                  <div className="text-[10.5px] text-amber-700">
                    {inspectedRow.atRiskStudentsCount > 0
                      ? `${inspectedRow.atRiskStudentsCount} SV cần hỗ trợ`
                      : 'SV / Lớp'}
                  </div>
                </div>
              </div>

              {/* Assigned Classes */}
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 font-bold text-ink-primary">
                  <BookOpen className="w-3.5 h-3.5 text-ink-muted" />
                  <span>Lớp EGC/GCS phụ trách ({inspectedRow.classes.length})</span>
                </div>
                {inspectedRow.classes.length === 0 ? (
                  <div className="text-ink-muted italic">Chưa có lớp EGC/GCS trong kỳ này.</div>
                ) : (
                  <div className="border border-border-hairline rounded-[var(--radius-md)] divide-y divide-border-hairline">
                    {inspectedRow.classes.map((c) => (
                      <div
                        key={c.className}
                        className="px-3 py-2 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="font-mono font-bold text-ink-primary">{c.className}</div>
                          <div className="text-[11px] text-ink-muted truncate">{c.subjectName}</div>
                        </div>
                        <div className="font-mono tabular-nums text-[11px] text-ink-secondary whitespace-nowrap">
                          {c.studentCount} SV · {c.sessionCount} buổi
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Recent Bookings / Approvals */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-ink-primary">
                    Yêu cầu Tutoring / COD / Logistics ({inspectedBookings.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const u = inspectedRow.profile.localUser;
                      setInspectedUser(null);
                      handleOpenApprovalsForLecturer(u);
                    }}
                    className="text-[11px] font-semibold text-brand-navy hover:underline cursor-pointer"
                  >
                    Mở trong Approvals →
                  </button>
                </div>

                {inspectedBookings.length === 0 ? (
                  <div className="text-ink-muted italic">Chưa có yêu cầu nào.</div>
                ) : (
                  <div className="border border-border-hairline rounded-[var(--radius-md)] divide-y divide-border-hairline">
                    {inspectedBookings.slice(0, 12).map((it) => {
                      const inCycle = isDateInRange(it.target_date, activeCycle.start, activeCycle.end);
                      return (
                        <div key={it.key} className="p-3 space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-semibold text-ink-primary truncate">
                                [{it.kind.toUpperCase()}] {it.summary_title}
                              </div>
                              <div className="text-[11px] text-ink-muted font-mono">
                                {formatDisplayDate(it.target_date)} · {it.time_label}
                                {it.hours > 0 ? ` · ${formatHours(it.hours)}h` : ''}
                                {it.rawLogistics && it.logisticsSummary
                                  ? ` · ${formatLogisticsSummaryLabel(it.logisticsSummary)}`
                                  : ''}
                                {inCycle ? ' · Trong chu kỳ' : ''}
                              </div>
                            </div>
                            <StatusBadge
                              variant={
                                it.status === 'approved'
                                  ? 'completed'
                                  : it.status === 'partially_approved'
                                  ? 'studying'
                                  : it.status === 'pending_approval'
                                  ? 'warning'
                                  : it.status === 'rejected'
                                  ? 'failed'
                                  : 'neutral'
                              }
                            >
                              {it.status === 'approved'
                                ? 'Đã duyệt'
                                : it.status === 'partially_approved'
                                ? 'Duyệt một phần'
                                : it.status === 'pending_approval'
                                ? 'Chờ duyệt'
                                : it.status === 'rejected'
                                ? 'Từ chối'
                                : 'Nháp'}
                            </StatusBadge>
                          </div>
                          {it.review_note && (
                            <div className="flex items-start gap-1.5 text-[11px] text-ink-secondary bg-surface-subtle/80 border border-border-hairline rounded-[var(--radius-sm)] px-2 py-1">
                              <MessageSquareText className="w-3.5 h-3.5 text-ink-muted shrink-0 mt-0.5" />
                              <span className="break-words">{it.review_note}</span>
                            </div>
                          )}
                          {(it.status === 'pending_approval' ||
                            it.status === 'partially_approved') && (
                            <div className="flex flex-wrap items-center gap-1.5 pt-1">
                              <Button
                                variant="navy"
                                size="sm"
                                disabled={isMutating}
                                onClick={() => handleReviewOne(it, 'approved')}
                              >
                                <Check className="w-3 h-3" />
                                <span>{it.kind === 'logistics' ? 'Duyệt hết' : 'Duyệt'}</span>
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={isMutating}
                                onClick={() => {
                                  setDrawerReviewNote(it.review_note || '');
                                  setDrawerDecisionModal({ item: it, decision: 'draft' });
                                }}
                              >
                                <RotateCcw className="w-3 h-3" />
                                <span>Trả nháp</span>
                              </Button>
                              <Button
                                variant="danger"
                                size="sm"
                                disabled={isMutating}
                                onClick={() => {
                                  setDrawerReviewNote(it.review_note || '');
                                  setDrawerDecisionModal({ item: it, decision: 'rejected' });
                                }}
                              >
                                <X className="w-3 h-3" />
                                <span>{it.kind === 'logistics' ? 'Từ chối hết' : 'Từ chối'}</span>
                              </Button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </DrawerShell>

      {/* Drawer Reject / Return to Draft Comment Modal */}
      <ModalShell
        isOpen={Boolean(drawerDecisionModal)}
        onClose={() => setDrawerDecisionModal(null)}
        maxWidthClass="max-w-md"
        ariaLabel={
          drawerDecisionModal?.decision === 'draft'
            ? 'Trả yêu cầu về nháp'
            : 'Từ chối yêu cầu'
        }
      >
        {drawerDecisionModal && (
          <div className="p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-ink-primary">
                  {drawerDecisionModal.decision === 'draft'
                    ? 'Trả yêu cầu về nháp'
                    : 'Từ chối yêu cầu'}
                </h3>
                <p className="text-xs text-ink-secondary mt-0.5">
                  [{drawerDecisionModal.item.kind.toUpperCase()}]{' '}
                  {drawerDecisionModal.item.summary_title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerDecisionModal(null)}
                aria-label="Đóng"
                className="p-1 rounded-[var(--radius-sm)] text-ink-muted hover:text-ink-primary hover:bg-surface-subtle cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold uppercase text-ink-muted">
                Ý kiến / đề nghị cho giảng viên (không bắt buộc)
              </label>
              <textarea
                rows={3}
                value={drawerReviewNote}
                onChange={(e) => setDrawerReviewNote(e.target.value)}
                placeholder={
                  drawerDecisionModal.decision === 'draft'
                    ? 'Ví dụ: Vui lòng bổ sung phòng học hoặc cập nhật lại khung giờ…'
                    : 'Ví dụ: Trùng lịch sự kiện khoa, đề nghị đổi sang ngày khác…'
                }
                className="w-full px-3 py-2 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-xs text-ink-primary focus:outline-none focus:ring-2 focus:ring-brand-navy/20 resize-y"
              />
            </div>

            <div className="flex items-center justify-end gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setDrawerDecisionModal(null)}
                disabled={isMutating}
              >
                Hủy
              </Button>
              <Button
                variant={drawerDecisionModal.decision === 'draft' ? 'navy' : 'danger'}
                size="sm"
                loading={isMutating}
                onClick={async () => {
                  const target = drawerDecisionModal;
                  await handleReviewOne(target.item, target.decision, drawerReviewNote);
                  setDrawerDecisionModal(null);
                  setDrawerReviewNote('');
                }}
              >
                {drawerDecisionModal.decision === 'draft' ? 'Xác nhận trả nháp' : 'Xác nhận từ chối'}
              </Button>
            </div>
          </div>
        )}
      </ModalShell>

      {/* SQL Schema Modal */}
      {bundle && (
        <GcedSqlSetupModal
          isOpen={isSqlModalOpen}
          onClose={() => setIsSqlModalOpen(false)}
          tableState={bundle.tableState}
          onRecheck={handleRefresh}
          isLoading={isRefreshing}
        />
      )}
    </div>
  );
};
