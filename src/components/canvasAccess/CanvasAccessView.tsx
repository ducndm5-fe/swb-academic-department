import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardPaste,
  Copy,
  Database,
  Download,
  ExternalLink,
  Globe,
  GripVertical,
  Link2Off,
  Mail,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../AuthGate';
import {
  CANVAS_STATUS_META,
  CanvasAccessBundle,
  CanvasAccessStatus,
  CanvasCourseRow,
  CanvasReconciledRow,
  CanvasStaffMember,
  ParsedExcelPasteResult,
} from '../../types/canvasAccess';
import {
  STANDARD_CANVAS_MAJORS,
  copyAccessFromPreviousTerm,
  deleteCanvasCourse,
  deleteCanvasStaff,
  exportCanvasAccessCsv,
  importParsedExcelPaste,
  loadCanvasAccessBundle,
  normalizeHandle,
  reconcileCanvasAccessRows,
  reorderCanvasStaff,
  setCanvasAccessCell,
  upsertCanvasCourse,
  upsertCanvasStaff,
} from '../../services/canvasAccessService';
import { Button, SectionCard } from '../ui';
import { CanvasSqlSetupModal } from './CanvasSqlSetupModal';
import { CanvasPasteImportModal } from './CanvasPasteImportModal';
import {
  CanvasCourseModal,
  CanvasEmailRequestModal,
  CanvasStaffModal,
} from './CanvasModals';

type ReconcileFilter =
  | 'all'
  | 'matched'
  | 'missing_link'
  | 'orphan_link'
  | 'no_convenor'
  | 'lecturer_missing'
  | 'issues';

interface ToastState {
  tone: 'success' | 'warning' | 'error';
  message: string;
}

export const CanvasAccessView: React.FC = () => {
  const auth = useAuth();
  const editorEmail = auth.user?.email || undefined;

  const [bundle, setBundle] = useState<CanvasAccessBundle | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isMutating, setIsMutating] = useState(false);

  const [selectedTerm, setSelectedTerm] = useState<string>(''); // '' = All terms
  const [selectedMajor, setSelectedMajor] = useState<string>('ALL');
  const [reconcileFilter, setReconcileFilter] = useState<ReconcileFilter>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [showEmailsInHeader, setShowEmailsInHeader] = useState<boolean>(true);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Modals
  const [isSqlOpen, setIsSqlOpen] = useState(false);
  const [isPasteOpen, setIsPasteOpen] = useState(false);
  const [isStaffOpen, setIsStaffOpen] = useState(false);
  const [isEmailOpen, setIsEmailOpen] = useState(false);
  const [courseModalData, setCourseModalData] = useState<{
    isOpen: boolean;
    initial: Partial<CanvasCourseRow> | null;
  }>({ isOpen: false, initial: null });
  const [confirmDeleteCourse, setConfirmDeleteCourse] = useState<CanvasReconciledRow | null>(null);

  const [toast, setToast] = useState<ToastState | null>(null);

  // Drag & drop state for reordering staff columns
  const [draggingHandle, setDraggingHandle] = useState<string | null>(null);
  const [dragOverInfo, setDragOverInfo] = useState<{
    handle: string;
    position: 'before' | 'after';
  } | null>(null);

  const showToast = useCallback((tone: ToastState['tone'], message: string) => {
    setToast({ tone, message });
    window.setTimeout(() => {
      setToast((cur) => (cur?.message === message ? null : cur));
    }, 4200);
  }, []);

  const loadData = useCallback(
    async (silent = false) => {
      if (silent) setIsRefreshing(true);
      else setIsLoading(true);
      try {
        const data = await loadCanvasAccessBundle();
        setBundle(data);
        setSelectedTerm((prev) => {
          if (prev === 'ALL' || (prev && data.availableTerms.includes(prev))) return prev;
          return data.availableTerms[0] || 'ALL';
        });
      } catch (err: any) {
        showToast('error', err?.message || 'Không thể tải dữ liệu Canvas access.');
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    loadData(false);
  }, [loadData]);

  const allReconciledRows = useMemo(
    () => (bundle ? reconcileCanvasAccessRows(bundle) : []),
    [bundle]
  );

  const termFilteredRows = useMemo(() => {
    if (!selectedTerm || selectedTerm === 'ALL') return allReconciledRows;
    return allReconciledRows.filter((r) => r.semester === selectedTerm);
  }, [allReconciledRows, selectedTerm]);

  const availableMajors = useMemo(() => {
    const s = new Set<string>(STANDARD_CANVAS_MAJORS);
    for (const r of allReconciledRows) {
      if (r.major) s.add(r.major.trim().toUpperCase());
    }
    return Array.from(s).sort();
  }, [allReconciledRows]);

  const kpis = useMemo(() => {
    const total = termFilteredRows.length;
    const matched = termFilteredRows.filter((r) => r.reconcileStatus === 'matched').length;
    const missingLink = termFilteredRows.filter((r) => r.reconcileStatus === 'missing_link').length;
    const orphanLink = termFilteredRows.filter((r) => r.reconcileStatus === 'orphan_link').length;
    const noConvenor = termFilteredRows.filter((r) => r.hasNoConvenor).length;
    const lecMissing = termFilteredRows.filter(
      (r) => r.link_canvas && r.missingAssignedLecturers.length > 0
    ).length;
    const dupLinks = termFilteredRows.filter((r) => r.isDuplicateLink).length;
    return { total, matched, missingLink, orphanLink, noConvenor, lecMissing, dupLinks };
  }, [termFilteredRows]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return termFilteredRows.filter((r) => {
      if (selectedMajor !== 'ALL' && r.major !== selectedMajor) return false;
      if (reconcileFilter === 'matched' && r.reconcileStatus !== 'matched') return false;
      if (reconcileFilter === 'missing_link' && r.reconcileStatus !== 'missing_link') return false;
      if (reconcileFilter === 'orphan_link' && r.reconcileStatus !== 'orphan_link') return false;
      if (reconcileFilter === 'no_convenor' && !r.hasNoConvenor) return false;
      if (
        reconcileFilter === 'lecturer_missing' &&
        !(r.link_canvas && r.missingAssignedLecturers.length > 0)
      ) {
        return false;
      }
      if (
        reconcileFilter === 'issues' &&
        r.reconcileStatus === 'matched' &&
        !r.hasNoConvenor &&
        !r.isDuplicateLink &&
        !r.isInvalidUrl &&
        r.missingAssignedLecturers.length === 0
      ) {
        return false;
      }
      if (!q) return true;
      return (
        r.subj_code.toLowerCase().includes(q) ||
        r.subj_name.toLowerCase().includes(q) ||
        r.major.toLowerCase().includes(q) ||
        r.semester.toLowerCase().includes(q) ||
        r.link_canvas.toLowerCase().includes(q) ||
        (r.canvas_course_id || '').includes(q) ||
        (r.courseListItem?.lecturer_handles.join(' ') || '').toLowerCase().includes(q) ||
        (r.courseListItem?.class_names.join(' ') || '').toLowerCase().includes(q)
      );
    });
  }, [termFilteredRows, selectedMajor, reconcileFilter, searchQuery]);

  const staffCoverageByHandle = useMemo(() => {
    const map: Record<string, { convenor: number; ta: number }> = {};
    if (!bundle) return map;
    for (const st of bundle.staff) {
      const h = normalizeHandle(st.handle);
      let convenor = 0;
      let ta = 0;
      for (const r of termFilteredRows) {
        const s = r.accessByHandle[h];
        if (s === 'convenor') convenor++;
        else if (s === 'ta') ta++;
      }
      map[h] = { convenor, ta };
    }
    return map;
  }, [bundle, termFilteredRows]);

  const missingTablesCount = useMemo(() => {
    if (!bundle) return 0;
    return [
      bundle.tableState.staffTable,
      bundle.tableState.coursesTable,
      bundle.tableState.entriesTable,
    ].filter((ok) => !ok).length;
  }, [bundle]);

  const previousTermOption = useMemo(() => {
    if (!bundle || !selectedTerm || selectedTerm === 'ALL') return null;
    const idx = bundle.availableTerms.indexOf(selectedTerm);
    if (idx < 0 || idx >= bundle.availableTerms.length - 1) return null;
    return bundle.availableTerms[idx + 1];
  }, [bundle, selectedTerm]);

  // --------------------------------------------------------------------------
  // Action Handlers
  // --------------------------------------------------------------------------

  const handleReorderStaffColumns = useCallback(
    async (sourceHandle: string, targetHandle: string, position: 'before' | 'after') => {
      if (!bundle) return;
      const src = normalizeHandle(sourceHandle);
      const tgt = normalizeHandle(targetHandle);
      if (!src || !tgt || src === tgt) return;

      const currentStaff = [...bundle.staff];
      const fromIdx = currentStaff.findIndex((s) => normalizeHandle(s.handle) === src);
      const targetIdx = currentStaff.findIndex((s) => normalizeHandle(s.handle) === tgt);
      if (fromIdx < 0 || targetIdx < 0) return;

      const nextStaff = [...currentStaff];
      const [moved] = nextStaff.splice(fromIdx, 1);
      const newTargetIdx = nextStaff.findIndex((s) => normalizeHandle(s.handle) === tgt);
      const insertIdx = position === 'after' ? newTargetIdx + 1 : newTargetIdx;
      nextStaff.splice(insertIdx, 0, moved);

      // No-op if order didn't actually change
      const unchanged = nextStaff.every(
        (s, i) => normalizeHandle(s.handle) === normalizeHandle(currentStaff[i].handle)
      );
      if (unchanged) return;

      const withOrders = nextStaff.map((s, idx) => ({
        ...s,
        display_order: (idx + 1) * 10,
      }));

      // Optimistic UI update
      setBundle((prev) => (prev ? { ...prev, staff: withOrders } : prev));

      const res = await reorderCanvasStaff(
        withOrders.map((s) => s.handle),
        bundle.isLocalFallback
      );
      if (!res.success) {
        // Rollback on failure
        setBundle((prev) => (prev ? { ...prev, staff: currentStaff } : prev));
        showToast('error', res.error || 'Không thể lưu thứ tự cột.');
        return;
      }
      showToast('success', `Đã đổi thứ tự cột ${moved.handle}.`);
    },
    [bundle, showToast]
  );

  const handleToggleCell = async (row: CanvasReconciledRow, staffHandle: string) => {
    if (!bundle) return;
    const h = normalizeHandle(staffHandle);
    const currentStatus: CanvasAccessStatus = row.accessByHandle[h] || 'no_access';
    const nextStatus = CANVAS_STATUS_META[currentStatus].nextStatus;

    let courseId = row.course?.id;
    // If user clicks a cell on a Missing Link row sourced purely from course_list, create course row automatically first!
    if (!courseId) {
      setIsMutating(true);
      const createRes = await upsertCanvasCourse(
        {
          semester: row.semester,
          major: row.major,
          subj_code: row.subj_code,
          subj_name: row.subj_name,
          link_canvas: '',
        },
        bundle.isLocalFallback,
        editorEmail
      );
      if (!createRes.success || !createRes.saved) {
        setIsMutating(false);
        showToast('error', createRes.error || 'Không thể khởi tạo dòng môn.');
        return;
      }
      courseId = createRes.saved.id;
      const savedCourse = createRes.saved;
      setBundle((prev) =>
        prev ? { ...prev, courses: [...prev.courses, savedCourse] } : prev
      );
      setIsMutating(false);
    }

    // Optimistic update
    const finalCourseId = courseId;
    setBundle((prev) => {
      if (!prev) return prev;
      const idx = prev.entries.findIndex(
        (e) => e.course_id === finalCourseId && normalizeHandle(e.staff_handle) === h
      );
      const nextEntries = [...prev.entries];
      if (idx >= 0) {
        nextEntries[idx] = { ...nextEntries[idx], access_status: nextStatus };
      } else {
        nextEntries.push({
          course_id: finalCourseId,
          staff_handle: h,
          access_status: nextStatus,
          updated_by_email: editorEmail || null,
        });
      }
      return { ...prev, entries: nextEntries };
    });

    const res = await setCanvasAccessCell(
      finalCourseId,
      h,
      nextStatus,
      bundle.isLocalFallback,
      editorEmail
    );
    if (!res.success) {
      showToast('error', res.error || 'Lỗi lưu quyền truy cập.');
      await loadData(true);
    }
  };

  const handleSaveCourse = async (input: {
    id?: string;
    semester: string;
    major: string;
    subj_code: string;
    subj_name: string;
    link_canvas: string;
    note?: string;
  }): Promise<boolean> => {
    if (!bundle) return false;
    setIsMutating(true);
    try {
      const res = await upsertCanvasCourse(input, bundle.isLocalFallback, editorEmail);
      if (!res.success) {
        showToast('error', res.error || 'Không thể lưu môn học.');
        return false;
      }
      await loadData(true);
      showToast('success', `Đã lưu ${input.subj_code} (${input.semester}).`);
      return true;
    } finally {
      setIsMutating(false);
    }
  };

  const handleDeleteCourse = async (row: CanvasReconciledRow) => {
    if (!bundle || !row.course) return;
    setIsMutating(true);
    try {
      const res = await deleteCanvasCourse(row.course.id, bundle.isLocalFallback);
      if (!res.success) {
        showToast('error', res.error || 'Không thể xóa dòng.');
        return;
      }
      setConfirmDeleteCourse(null);
      await loadData(true);
      showToast('success', `Đã xóa ${row.subj_code} (${row.semester}).`);
    } finally {
      setIsMutating(false);
    }
  };

  const handleSaveStaff = async (
    input: Omit<CanvasStaffMember, 'id'> & { id?: string }
  ): Promise<boolean> => {
    if (!bundle) return false;
    setIsMutating(true);
    try {
      const res = await upsertCanvasStaff(input, bundle.isLocalFallback);
      if (!res.success) {
        showToast('error', res.error || 'Không thể lưu nhân sự.');
        return false;
      }
      await loadData(true);
      showToast('success', `Đã cập nhật nhân sự ${input.handle}.`);
      return true;
    } finally {
      setIsMutating(false);
    }
  };

  const handleDeleteStaff = async (handle: string) => {
    if (!bundle) return;
    setIsMutating(true);
    try {
      const res = await deleteCanvasStaff(handle, bundle.isLocalFallback);
      if (!res.success) {
        showToast('error', res.error || 'Không thể xóa cột nhân sự.');
        return;
      }
      await loadData(true);
      showToast('success', `Đã xóa cột ${handle}.`);
    } finally {
      setIsMutating(false);
    }
  };

  const handleImportPaste = async (
    parsed: ParsedExcelPasteResult,
    skipEmptyPlaceholderStaff: boolean
  ) => {
    if (!bundle) return;
    setIsMutating(true);
    try {
      const res = await importParsedExcelPaste(parsed, {
        isLocalFallback: bundle.isLocalFallback,
        skipEmptyPlaceholderStaff,
        editorEmail,
        existingStaffCount: bundle.staff.length,
      });
      if (!res.success) {
        showToast('error', res.error || 'Lỗi import dữ liệu.');
        return;
      }
      await loadData(true);
      showToast(
        'success',
        `Đã import ${res.importedCourses} môn và đồng bộ ${res.importedStaff} cột nhân sự.`
      );
    } finally {
      setIsMutating(false);
    }
  };

  const handleCopyFromPreviousTerm = async () => {
    if (!bundle || !previousTermOption || !selectedTerm || selectedTerm === 'ALL') return;
    setIsMutating(true);
    try {
      const res = await copyAccessFromPreviousTerm(
        bundle,
        previousTermOption,
        selectedTerm,
        editorEmail
      );
      if (!res.success) {
        showToast('error', res.error || 'Không thể sao chép quyền từ kỳ trước.');
        return;
      }
      await loadData(true);
      if (res.copiedCells === 0) {
        showToast(
          'warning',
          `Không có ô trống nào trùng mã môn giữa ${previousTermOption} và ${selectedTerm}.`
        );
      } else {
        showToast(
          'success',
          `Đã sao chép ${res.copiedCells} quyền cho ${res.matchedCourses} môn trùng từ ${previousTermOption} sang ${selectedTerm}.`
        );
      }
    } finally {
      setIsMutating(false);
    }
  };

  const handleCopyText = async (key: string, text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      showToast('success', `Đã copy ${label}: ${text}`);
      window.setTimeout(() => setCopiedKey(null), 1500);
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-4">
      {/* Header Card */}
      <SectionCard padding="md">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <div className="w-8 h-8 rounded-[var(--radius-md)] bg-fuchsia-600 text-white flex items-center justify-center shrink-0">
                <Globe className="w-4 h-4" />
              </div>
              <h1 className="text-lg font-bold text-ink-primary tracking-tight">
                Canvas access
              </h1>
              {bundle && (
                <span className="text-xs text-ink-muted font-mono tabular-nums">
                  {kpis.total} units · {bundle.staff.length} staff
                </span>
              )}
            </div>
            <p className="text-xs text-ink-secondary mt-1">
              Tổng hợp link Canvas và quyền Convenor / TA theo từng kỳ, tự đối chiếu trực tiếp với bảng{' '}
              <code className="font-mono text-ink-primary">core_class_offerings</code> để phát hiện môn thiếu link, link thừa hoặc giảng viên chưa được cấp quyền.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={() => loadData(true)}
              disabled={isLoading || isRefreshing}
              className="whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>Sync</span>
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsPasteOpen(true)}
              className="whitespace-nowrap shrink-0"
            >
              <ClipboardPaste className="w-3.5 h-3.5" />
              <span>Paste Excel</span>
            </Button>

            <Button
              variant="navy"
              size="sm"
              onClick={() =>
                setCourseModalData({
                  isOpen: true,
                  initial: {
                    semester: selectedTerm !== 'ALL' ? selectedTerm : bundle?.availableTerms[0] || 'Jan-27',
                  },
                })
              }
              className="whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Thêm môn</span>
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsStaffOpen(true)}
              className="whitespace-nowrap shrink-0"
            >
              <Users className="w-3.5 h-3.5" />
              <span>Staff</span>
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsEmailOpen(true)}
              className="whitespace-nowrap shrink-0"
            >
              <Mail className="w-3.5 h-3.5" />
              <span>Soạn mail</span>
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                bundle &&
                exportCanvasAccessCsv(filteredRows, bundle.staff, selectedTerm || 'all')
              }
              disabled={!bundle || filteredRows.length === 0}
              className="whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </Button>

            <Button
              variant={missingTablesCount > 0 ? 'danger' : 'outline'}
              size="sm"
              onClick={() => setIsSqlOpen(true)}
              className="whitespace-nowrap shrink-0"
            >
              <Database className="w-3.5 h-3.5" />
              <span>
                SQL{missingTablesCount > 0 ? ` (${missingTablesCount} thiếu)` : ''}
              </span>
            </Button>
          </div>
        </div>
      </SectionCard>

      {/* Local fallback banner */}
      {bundle && bundle.isLocalFallback && (
        <div className="rounded-[var(--radius-lg)] border border-amber-300 bg-amber-50 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-950">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <strong>Đang chạy tạm trên bộ nhớ trình duyệt (LocalStorage)</strong> — vẫn đang đối chiếu live với <code className="font-mono">core_class_offerings</code>. Bấm <strong>SQL</strong> để tạo 3 bảng trên Supabase lưu online dùng chung.
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setIsSqlOpen(true)}
            className="whitespace-nowrap shrink-0 border-amber-400 bg-white text-amber-900 hover:bg-amber-100"
          >
            <Database className="w-3.5 h-3.5" />
            <span>Mở SQL Setup</span>
          </Button>
        </div>
      )}

      {/* Toast */}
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

      {/* Summary KPI Strip (Clickable Quick Filters) */}
      {bundle && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {[
            {
              id: 'all' as ReconcileFilter,
              label: 'Tổng môn',
              value: kpis.total,
              sub: selectedTerm === 'ALL' ? 'Mọi kỳ' : selectedTerm,
              activeClass: 'border-brand-navy bg-slate-50',
              valueClass: 'text-ink-primary',
            },
            {
              id: 'matched' as ReconcileFilter,
              label: 'Matched',
              value: kpis.matched,
              sub: 'Có môn & link',
              activeClass: 'border-emerald-500 bg-emerald-50/70',
              valueClass: 'text-emerald-700',
            },
            {
              id: 'missing_link' as ReconcileFilter,
              label: 'Missing link',
              value: kpis.missingLink,
              sub: 'Có môn, chưa link',
              activeClass: 'border-rose-500 bg-rose-50/70',
              valueClass: kpis.missingLink > 0 ? 'text-brand-red' : 'text-ink-muted',
            },
            {
              id: 'orphan_link' as ReconcileFilter,
              label: 'Orphan link',
              value: kpis.orphanLink,
              sub: 'Có link, chưa môn',
              activeClass: 'border-amber-500 bg-amber-50/70',
              valueClass: kpis.orphanLink > 0 ? 'text-amber-700' : 'text-ink-muted',
            },
            {
              id: 'no_convenor' as ReconcileFilter,
              label: 'No Convenor',
              value: kpis.noConvenor,
              sub: 'Chưa có Convenor',
              activeClass: 'border-orange-500 bg-orange-50/70',
              valueClass: kpis.noConvenor > 0 ? 'text-orange-700' : 'text-ink-muted',
            },
            {
              id: 'lecturer_missing' as ReconcileFilter,
              label: 'GV thiếu quyền',
              value: kpis.lecMissing,
              sub: 'Theo core_class_offerings',
              activeClass: 'border-indigo-500 bg-indigo-50/70',
              valueClass: kpis.lecMissing > 0 ? 'text-indigo-700' : 'text-ink-muted',
            },
          ].map((card) => {
            const isActive = reconcileFilter === card.id;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() =>
                  setReconcileFilter((prev) => (prev === card.id && card.id !== 'all' ? 'all' : card.id))
                }
                className={`text-left rounded-[var(--radius-lg)] border px-3.5 py-3 transition-colors cursor-pointer ${
                  isActive
                    ? card.activeClass
                    : 'border-border-hairline bg-surface hover:bg-surface-subtle/60'
                }`}
              >
                <div className="text-[11px] font-medium text-ink-secondary">{card.label}</div>
                <div className={`text-xl font-mono font-bold tabular-nums mt-0.5 ${card.valueClass}`}>
                  {card.value}
                </div>
                <div className="text-[11px] text-ink-muted mt-0.5 truncate">{card.sub}</div>
              </button>
            );
          })}
        </div>
      )}

      {/* Filter & Toolbar */}
      <SectionCard padding="sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {/* Semester Filter Dropdown */}
            <label className="inline-flex items-center gap-1.5 text-xs text-ink-secondary">
              <span className="font-medium shrink-0">Học kỳ:</span>
              <select
                aria-label="Lọc theo học kỳ"
                value={selectedTerm || 'ALL'}
                onChange={(e) => setSelectedTerm(e.target.value)}
                className="h-8 px-2.5 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-xs font-mono font-semibold text-ink-primary focus:outline-none focus:ring-2 focus:ring-brand-navy/20 cursor-pointer"
              >
                <option value="ALL">Tất cả kỳ</option>
                {(bundle?.availableTerms || []).map((term) => (
                  <option key={term} value={term}>
                    {term}
                  </option>
                ))}
              </select>
            </label>

            {/* Major Filter Dropdown */}
            <label className="inline-flex items-center gap-1.5 text-xs text-ink-secondary">
              <span className="font-medium shrink-0">Major:</span>
              <select
                aria-label="Lọc theo ngành"
                value={selectedMajor}
                onChange={(e) => setSelectedMajor(e.target.value)}
                className="h-8 px-2.5 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-xs font-semibold text-ink-primary focus:outline-none focus:ring-2 focus:ring-brand-navy/20 cursor-pointer"
              >
                <option value="ALL">Tất cả Major</option>
                {availableMajors.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </label>

            {/* Copy access from previous term */}
            {previousTermOption && selectedTerm !== 'ALL' && (
              <Button
                variant="outline"
                size="sm"
                onClick={handleCopyFromPreviousTerm}
                disabled={isMutating}
                title={`Sao chép quyền từ kỳ ${previousTermOption} cho các ô còn trống trùng mã môn`}
                className="whitespace-nowrap shrink-0"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Chép quyền từ {previousTermOption}</span>
              </Button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Search */}
            <div className="relative flex-1 sm:flex-none sm:w-64">
              <Search className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm mã môn, tên, ID Canvas, GV…"
                className="w-full h-8 pl-8 pr-7 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-xs text-ink-primary focus:outline-none focus:ring-2 focus:ring-brand-navy/20"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink-primary cursor-pointer"
                  aria-label="Xóa tìm kiếm"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <label className="inline-flex items-center gap-1.5 text-xs text-ink-secondary cursor-pointer select-none whitespace-nowrap px-1">
              <input
                type="checkbox"
                checked={showEmailsInHeader}
                onChange={(e) => setShowEmailsInHeader(e.target.checked)}
                className="accent-brand-navy"
              />
              <span>Hiện email</span>
            </label>
          </div>
        </div>

        {/* Legend & Filter Reset */}
        <div className="mt-2.5 pt-2.5 border-t border-border-hairline/70 flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-secondary">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="font-medium text-ink-muted">Click ô để đổi trạng thái:</span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-[3px] bg-emerald-100 border border-emerald-300 inline-block" />
              <strong className="text-emerald-800">Convenor</strong>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-[3px] bg-amber-100 border border-amber-300 inline-block" />
              <strong className="text-amber-800">TA</strong>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-[3px] bg-surface border border-border-hairline inline-block" />
              <span>No access</span>
            </span>
          </div>

          <div className="flex items-center gap-3 font-mono tabular-nums text-ink-muted">
            <span>Hiển thị {filteredRows.length}/{termFilteredRows.length} dòng</span>
            {(reconcileFilter !== 'all' || selectedMajor !== 'ALL' || searchQuery) && (
              <button
                type="button"
                onClick={() => {
                  setReconcileFilter('all');
                  setSelectedMajor('ALL');
                  setSearchQuery('');
                }}
                className="font-sans font-semibold text-brand-navy hover:underline cursor-pointer"
              >
                Xóa bộ lọc
              </button>
            )}
          </div>
        </div>
      </SectionCard>

      {/* Main Matrix Table */}
      <div className="bg-surface border border-border-hairline rounded-[var(--radius-lg)] overflow-hidden">
        {isLoading || !bundle ? (
          <div className="p-6 space-y-2.5" aria-busy="true">
            <div className="flex items-center gap-2 text-xs font-medium text-ink-secondary mb-3">
              <span className="w-3.5 h-3.5 rounded-full border-2 border-border-hairline border-t-brand-navy animate-spin" />
              <span>Đang tải ma trận Canvas Access &amp; đối chiếu core_class_offerings…</span>
            </div>
            {[0, 1, 2, 3, 4, 5].map((idx) => (
              <div key={idx} className="h-10 rounded-[var(--radius-sm)] bg-surface-subtle animate-pulse" />
            ))}
          </div>
        ) : filteredRows.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Link2Off className="w-6 h-6 text-ink-muted mx-auto" />
            <div className="text-sm font-semibold text-ink-primary">
              Không có dòng môn học phù hợp với bộ lọc
            </div>
            <p className="text-xs text-ink-secondary">
              Thử đổi học kỳ, xóa tìm kiếm hoặc bấm <strong>Paste Excel</strong> / <strong>Thêm môn</strong>.
            </p>
          </div>
        ) : (
          <div className="overflow-auto max-h-[68vh]">
            <table
              className="table-fixed border-collapse text-xs"
              style={{
                width: '100%',
                minWidth: `${78 + 264 + 122 + 152 + 76 + bundle.staff.length * 156}px`,
              }}
            >
              <colgroup>
                <col style={{ width: '78px' }} />
                <col />
                <col style={{ width: '122px' }} />
                <col style={{ width: '152px' }} />
                {bundle.staff.map((st) => (
                  <col key={normalizeHandle(st.handle)} style={{ width: '156px' }} />
                ))}
                <col style={{ width: '76px' }} />
              </colgroup>
              <thead className="sticky top-0 z-20 bg-surface-subtle text-ink-secondary">
                <tr className="border-b border-border-hairline">
                  {/* Sticky Major Column */}
                  <th className="sticky left-0 z-30 bg-surface-subtle text-left px-3 py-2.5 font-semibold border-r border-border-hairline align-top whitespace-nowrap">
                    <div className="text-ink-primary">Major</div>
                  </th>

                  {/* Sticky Course Column (absorbs extra viewport width) */}
                  <th className="sticky left-[78px] z-30 bg-surface-subtle text-left px-3 py-2.5 font-semibold border-r border-border-hairline align-top">
                    <div className="text-ink-primary">Course</div>
                    <div className="text-[10.5px] font-normal text-ink-muted mt-0.5">
                      Code · Term · Name
                    </div>
                  </th>

                  {/* Canvas Link Column */}
                  <th className="text-left px-3 py-2.5 font-semibold border-r border-border-hairline align-top whitespace-nowrap">
                    <div className="text-ink-primary">Canvas link</div>
                    <div className="text-[10.5px] font-normal text-ink-muted mt-0.5">
                      ID / URL
                    </div>
                  </th>

                  {/* Reconciliation Column */}
                  <th className="text-left px-3 py-2.5 font-semibold border-r border-border-hairline align-top whitespace-nowrap">
                    <div className="text-ink-primary">Đối chiếu</div>
                    <div className="text-[10.5px] font-normal text-ink-muted mt-0.5">
                      core_class_offerings &amp; GV
                    </div>
                  </th>

                  {/* Equal-Width Dynamic Staff Columns (draggable to reorder) */}
                  {bundle.staff.map((st) => {
                    const h = normalizeHandle(st.handle);
                    const cov = staffCoverageByHandle[h] || { convenor: 0, ta: 0 };
                    const isDragging = draggingHandle === h;
                    const isDropBefore =
                      dragOverInfo?.handle === h &&
                      dragOverInfo.position === 'before' &&
                      draggingHandle !== h;
                    const isDropAfter =
                      dragOverInfo?.handle === h &&
                      dragOverInfo.position === 'after' &&
                      draggingHandle !== h;

                    return (
                      <th
                        key={h}
                        draggable
                        title="Kéo thả để đổi thứ tự cột"
                        onDragStart={(e) => {
                          setDraggingHandle(h);
                          setDragOverInfo(null);
                          e.dataTransfer.effectAllowed = 'move';
                          e.dataTransfer.setData('text/plain', h);
                        }}
                        onDragOver={(e) => {
                          if (!draggingHandle || draggingHandle === h) return;
                          e.preventDefault();
                          e.dataTransfer.dropEffect = 'move';
                          const rect = e.currentTarget.getBoundingClientRect();
                          const position: 'before' | 'after' =
                            e.clientX - rect.left < rect.width / 2 ? 'before' : 'after';
                          setDragOverInfo((prev) =>
                            prev?.handle === h && prev.position === position
                              ? prev
                              : { handle: h, position }
                          );
                        }}
                        onDragLeave={(e) => {
                          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                            setDragOverInfo((prev) => (prev?.handle === h ? null : prev));
                          }
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          const src =
                            draggingHandle || e.dataTransfer.getData('text/plain') || '';
                          const rect = e.currentTarget.getBoundingClientRect();
                          const position: 'before' | 'after' =
                            e.clientX - rect.left < rect.width / 2 ? 'before' : 'after';
                          setDraggingHandle(null);
                          setDragOverInfo(null);
                          if (src && src !== h) {
                            void handleReorderStaffColumns(src, h, position);
                          }
                        }}
                        onDragEnd={() => {
                          setDraggingHandle(null);
                          setDragOverInfo(null);
                        }}
                        className={`group/col text-center px-2 py-2 border-r border-border-hairline/70 align-top overflow-hidden select-none cursor-grab active:cursor-grabbing transition-all ${
                          isDragging ? 'opacity-40 bg-cyan-50/40' : 'hover:bg-surface-subtle/90'
                        } ${isDropBefore ? 'shadow-[inset_3px_0_0_0_#0891b2] bg-cyan-50/60' : ''} ${
                          isDropAfter ? 'shadow-[inset_-3px_0_0_0_#0891b2] bg-cyan-50/60' : ''
                        }`}
                      >
                        <div className="flex items-center justify-center gap-1 min-w-0">
                          <GripVertical className="w-3 h-3 text-ink-muted/45 group-hover/col:text-cyan-700 shrink-0 transition-colors" />
                          <span
                            className="font-mono font-bold text-ink-primary truncate"
                            title={st.full_name || h}
                          >
                            {st.handle}
                          </span>
                          {(st.email_swin || st.email_fe) && (
                            <button
                              type="button"
                              draggable={false}
                              onMouseDown={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleCopyText(
                                  `hdr-${h}`,
                                  st.email_swin || st.email_fe || '',
                                  `email ${h}`
                                );
                              }}
                              title={`Copy ${st.email_swin || st.email_fe}`}
                              className="p-0.5 text-ink-muted hover:text-brand-navy cursor-pointer shrink-0"
                            >
                              {copiedKey === `hdr-${h}` ? (
                                <Check className="w-3 h-3 text-emerald-600" />
                              ) : (
                                <Copy className="w-2.5 h-2.5" />
                              )}
                            </button>
                          )}
                        </div>
                        <div className="text-[10px] font-mono tabular-nums text-ink-muted mt-0.5">
                          <span className="text-emerald-700 font-semibold">{cov.convenor}C</span>
                          {cov.ta > 0 && (
                            <>
                              {' · '}
                              <span className="text-amber-700 font-semibold">{cov.ta}T</span>
                            </>
                          )}
                        </div>
                        {showEmailsInHeader && (
                          <div className="mt-1 space-y-0.5 font-mono font-normal text-[9.5px] leading-tight text-ink-muted w-full overflow-hidden">
                            {st.email_fe && (
                              <div className="truncate" title={st.email_fe}>
                                {st.email_fe}
                              </div>
                            )}
                            {st.email_swin && (
                              <div className="truncate text-ink-secondary" title={st.email_swin}>
                                {st.email_swin}
                              </div>
                            )}
                          </div>
                        )}
                      </th>
                    );
                  })}

                  {/* Actions Column */}
                  <th className="text-right px-2.5 py-2.5 font-semibold align-top whitespace-nowrap">
                    Thao tác
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-border-hairline/80">
                {filteredRows.map((row) => {
                  const isMissing = row.reconcileStatus === 'missing_link';
                  const isOrphan = row.reconcileStatus === 'orphan_link';
                  const isConfirmingDel = confirmDeleteCourse?.key === row.key;

                  return (
                    <tr
                      key={row.key}
                      className={`group transition-colors ${
                        isMissing
                          ? 'bg-rose-50/25 hover:bg-rose-50/50'
                          : isOrphan
                          ? 'bg-amber-50/25 hover:bg-amber-50/50'
                          : 'bg-surface hover:bg-surface-subtle/50'
                      }`}
                    >
                      {/* Sticky Major Column */}
                      <td
                        className={`sticky left-0 z-10 px-3 py-2 border-r border-border-hairline align-middle font-mono font-bold text-[11px] whitespace-nowrap ${
                          isMissing
                            ? 'bg-[#fff9f9] group-hover:bg-[#fff2f2] text-ink-primary'
                            : isOrphan
                            ? 'bg-[#fffcf5] group-hover:bg-[#fff6e5] text-ink-primary'
                            : 'bg-surface group-hover:bg-surface-subtle/90 text-ink-primary'
                        }`}
                      >
                        {row.major || '—'}
                      </td>

                      {/* Sticky Course Info */}
                      <td
                        className={`sticky left-[78px] z-10 px-3 py-2 border-r border-border-hairline align-middle ${
                          isMissing
                            ? 'bg-[#fff9f9] group-hover:bg-[#fff2f2]'
                            : isOrphan
                            ? 'bg-[#fffcf5] group-hover:bg-[#fff6e5]'
                            : 'bg-surface group-hover:bg-surface-subtle/90'
                        }`}
                      >
                        <div className="flex items-baseline gap-2 min-w-0">
                          <span className="font-mono font-bold text-ink-primary shrink-0">
                            {row.subj_code}
                          </span>
                          <span className="text-[11px] text-ink-muted font-mono shrink-0">
                            {row.semester}
                          </span>
                        </div>
                        <div className="text-[11.5px] text-ink-secondary truncate" title={row.subj_name}>
                          {row.subj_name || '—'}
                        </div>
                        {row.courseListItem && row.courseListItem.class_names.length > 0 && (
                          <div className="text-[10.5px] text-ink-muted font-mono truncate mt-0.5">
                            {row.courseListItem.class_names.length} lớp · {row.courseListItem.total_students} SV
                            {row.courseListItem.lecturer_handles.length > 0
                              ? ` · GV: ${row.courseListItem.lecturer_handles.join(', ')}`
                              : ''}
                          </div>
                        )}
                      </td>

                      {/* Canvas Link Cell */}
                      <td className="px-3 py-2 border-r border-border-hairline align-middle whitespace-nowrap">
                        {row.link_canvas ? (
                          <div className="space-y-0.5">
                            <a
                              href={row.link_canvas}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={`inline-flex items-center gap-1 font-mono font-semibold hover:underline ${
                                row.isInvalidUrl ? 'text-brand-red' : 'text-brand-navy'
                              }`}
                              title={row.link_canvas}
                            >
                              <span>{row.canvas_course_id ? `#${row.canvas_course_id}` : 'Mở link'}</span>
                              <ExternalLink className="w-3 h-3 shrink-0" />
                            </a>
                            {row.isDuplicateLink && (
                              <div className="text-[10.5px] font-medium text-brand-red">
                                Trùng link trong kỳ
                              </div>
                            )}
                            {row.isInvalidUrl && (
                              <div className="text-[10.5px] font-medium text-brand-red">
                                URL sai định dạng
                              </div>
                            )}
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              setCourseModalData({
                                isOpen: true,
                                initial: row.course || {
                                  semester: row.semester,
                                  major: row.major,
                                  subj_code: row.subj_code,
                                  subj_name: row.subj_name,
                                  link_canvas: '',
                                },
                              })
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand-red hover:underline cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                            <span>Gắn link</span>
                          </button>
                        )}
                      </td>

                      {/* Reconciliation Status Cell */}
                      <td className="px-3 py-2 border-r border-border-hairline align-middle">
                        <div className="space-y-0.5">
                          <div
                            className={`text-[11.5px] font-semibold whitespace-nowrap ${
                              row.reconcileStatus === 'matched'
                                ? 'text-emerald-700'
                                : row.reconcileStatus === 'missing_link'
                                ? 'text-brand-red'
                                : 'text-amber-700'
                            }`}
                          >
                            {row.reconcileStatus === 'matched'
                              ? 'Matched'
                              : row.reconcileStatus === 'missing_link'
                              ? 'Missing link'
                              : 'Orphan link'}
                          </div>
                          {row.hasNoConvenor && (
                            <div className="text-[10.5px] text-orange-700 font-medium whitespace-nowrap">
                              Chưa có Convenor
                            </div>
                          )}
                          {row.link_canvas && row.missingAssignedLecturers.length > 0 && (
                            <div
                              className="text-[10.5px] text-indigo-700 truncate max-w-[165px]"
                              title={`GV phụ trách chưa có quyền: ${row.missingAssignedLecturers.join(', ')}`}
                            >
                              Thiếu GV: {row.missingAssignedLecturers.join(', ')}
                            </div>
                          )}
                        </div>
                      </td>

                      {/* Staff Access Matrix Cells */}
                      {bundle.staff.map((st) => {
                        const h = normalizeHandle(st.handle);
                        const status = row.accessByHandle[h] || 'no_access';
                        const meta = CANVAS_STATUS_META[status];
                        const isAssignedLecturer = Boolean(
                          row.courseListItem?.lecturer_handles.includes(h)
                        );
                        const isDraggingCol = draggingHandle === h;
                        const isDropBeforeCol =
                          dragOverInfo?.handle === h &&
                          dragOverInfo.position === 'before' &&
                          draggingHandle !== h;
                        const isDropAfterCol =
                          dragOverInfo?.handle === h &&
                          dragOverInfo.position === 'after' &&
                          draggingHandle !== h;
                        return (
                          <td
                            key={h}
                            className={`p-1 border-r border-border-hairline/70 align-middle text-center transition-opacity ${
                              isDraggingCol ? 'opacity-35 bg-cyan-50/30' : ''
                            } ${isDropBeforeCol ? 'shadow-[inset_3px_0_0_0_#0891b2]' : ''} ${
                              isDropAfterCol ? 'shadow-[inset_-3px_0_0_0_#0891b2]' : ''
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => handleToggleCell(row, h)}
                              title={`${row.subj_code} · ${st.handle}: ${meta.label}${
                                isAssignedLecturer ? ' (GV phụ trách trong core_class_lecturers)' : ''
                              } — Click để đổi`}
                              aria-label={`${row.subj_code} ${st.handle} ${meta.label}`}
                              className={`w-full h-8 rounded-[var(--radius-sm)] border text-[11px] transition-colors duration-150 cursor-pointer whitespace-nowrap px-1.5 ${meta.cellClass} ${
                                isAssignedLecturer && status === 'no_access'
                                  ? 'ring-1 ring-indigo-300 ring-inset text-indigo-700'
                                  : ''
                              }`}
                            >
                              {status === 'no_access' && isAssignedLecturer
                                ? 'Cần cấp'
                                : meta.shortLabel}
                            </button>
                          </td>
                        );
                      })}

                      {/* Row Actions */}
                      <td className="px-2 py-2 align-middle text-right whitespace-nowrap">
                        {isConfirmingDel ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleDeleteCourse(row)}
                              className="px-1.5 py-0.5 rounded bg-brand-red text-white text-[10.5px] font-semibold cursor-pointer"
                            >
                              Xóa
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteCourse(null)}
                              className="px-1.5 py-0.5 rounded border border-border-hairline text-[10.5px] text-ink-secondary cursor-pointer"
                            >
                              Hủy
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() =>
                                setCourseModalData({
                                  isOpen: true,
                                  initial: row.course || {
                                    semester: row.semester,
                                    major: row.major,
                                    subj_code: row.subj_code,
                                    subj_name: row.subj_name,
                                    link_canvas: '',
                                  },
                                })
                              }
                              title={row.course ? 'Chỉnh sửa môn' : 'Thêm môn & gắn link'}
                              className="p-1.5 rounded-[var(--radius-sm)] text-ink-muted hover:text-brand-navy hover:bg-surface-subtle transition-colors cursor-pointer"
                            >
                              {row.course ? (
                                <Pencil className="w-3.5 h-3.5" />
                              ) : (
                                <Plus className="w-3.5 h-3.5" />
                              )}
                            </button>
                            {row.course && (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteCourse(row)}
                                title={`Xóa ${row.subj_code}`}
                                className="p-1.5 rounded-[var(--radius-sm)] text-ink-muted hover:text-brand-red hover:bg-status-failed-bg transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modals */}
      {bundle && (
        <>
          <CanvasSqlSetupModal
            isOpen={isSqlOpen}
            onClose={() => setIsSqlOpen(false)}
            tableState={bundle.tableState}
            onRecheck={() => loadData(true)}
            isLoading={isRefreshing}
          />
          <CanvasPasteImportModal
            isOpen={isPasteOpen}
            onClose={() => setIsPasteOpen(false)}
            defaultSemester={selectedTerm !== 'ALL' ? selectedTerm : bundle.availableTerms[0] || 'Jan-27'}
            onConfirmImport={handleImportPaste}
            isSubmitting={isMutating}
          />
          <CanvasCourseModal
            isOpen={courseModalData.isOpen}
            onClose={() => setCourseModalData({ isOpen: false, initial: null })}
            initial={courseModalData.initial}
            defaultSemester={selectedTerm !== 'ALL' ? selectedTerm : bundle.availableTerms[0] || 'Jan-27'}
            availableTerms={bundle.availableTerms}
            availableMajors={availableMajors}
            onSave={handleSaveCourse}
            isSubmitting={isMutating}
          />
          <CanvasStaffModal
            isOpen={isStaffOpen}
            onClose={() => setIsStaffOpen(false)}
            staff={bundle.staff}
            availableLecturers={bundle.availableLecturers}
            onSaveStaff={handleSaveStaff}
            onDeleteStaff={handleDeleteStaff}
            isSubmitting={isMutating}
          />
          <CanvasEmailRequestModal
            isOpen={isEmailOpen}
            onClose={() => setIsEmailOpen(false)}
            rows={termFilteredRows}
            staff={bundle.staff}
          />
        </>
      )}
    </div>
  );
};
