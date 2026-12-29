import React, { useCallback, useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  BarChart3,
  Calendar,
  Check,
  ClipboardList,
  ClipboardPaste,
  Copy,
  Database,
  Download,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Table2,
  Trash2,
  TrendingDown,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import { Student } from '../../types';
import { loadCoreStudents } from '../../services/coreAcademicService';
import {
  FeProgramGroup,
  FeReportEntry,
  FeReportPeriod,
  createFeReportPeriod,
  deleteFeReportEntry,
  deleteFeReportPeriod,
  loadFeReportEntriesByPeriods,
  loadFeReportPeriods,
  updateFeReportEntry,
  upsertFeReportEntries,
} from '../../services/feReportService';
import {
  FE_CATEGORY_MAP,
  FE_FLOW_SECTIONS,
  FE_GROUP_MAP,
  FE_PROGRAM_GROUPS,
  FE_REPORT_CATEGORIES,
  FE_SECTION_MAP,
  FeFlowSection,
  formatDelta,
  formatStudentIntakeMmmYy,
  getMonthLabel,
} from './feReportConfig';
import {
  ConfirmDeletePeriodModal,
  CopyFromPreviousModal,
  CreatePeriodModal,
  EntryPasteModal,
  FeReportSqlModal,
} from './FeReportModals';
import { FeReportMultiMonthMatrix } from './FeReportMultiMonthMatrix';
import { useAuth } from '../AuthGate';

interface FeReportViewProps {
  datasetStudents: Student[];
  isDatasetLoading: boolean;
}

type MatrixViewMode = 'standard52' | 'compact13x4' | 'allMonths';

export const FeReportView: React.FC<FeReportViewProps> = ({
  datasetStudents,
  isDatasetLoading,
}) => {
  const auth = useAuth();
  const [dbStudents, setDbStudents] = useState<Student[]>([]);
  const [periods, setPeriods] = useState<FeReportPeriod[]>([]);
  const [allEntries, setAllEntries] = useState<FeReportEntry[]>([]);
  const [selectedPeriodId, setSelectedPeriodId] = useState<string | null>(null);
  const [hasTable, setHasTable] = useState<boolean>(true);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [copiedTsv, setCopiedTsv] = useState(false);

  // View state
  const [matrixMode, setMatrixMode] = useState<MatrixViewMode>('compact13x4');
  const [detailCatFilter, setDetailCatFilter] = useState<string>('ALL');
  const [detailGroupFilter, setDetailGroupFilter] = useState<FeProgramGroup | 'ALL'>('ALL');
  const [detailSearch, setDetailSearch] = useState<string>('');
  const [isSyncingCore, setIsSyncingCore] = useState(false);

  // Modals
  const [sqlModalOpen, setSqlModalOpen] = useState(false);
  const [createPeriodOpen, setCreatePeriodOpen] = useState(false);
  const [copyPrevOpen, setCopyPrevOpen] = useState(false);
  const [deletePeriodTarget, setDeletePeriodTarget] = useState<FeReportPeriod | null>(null);
  const [pasteModal, setPasteModal] = useState<{
    open: boolean;
    periodId?: string | null;
    categoryKey: string;
    group: FeProgramGroup | null;
  }>({ open: false, periodId: null, categoryKey: FE_REPORT_CATEGORIES[0].key, group: null });

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((cur) => (cur === msg ? null : cur));
    }, 3000);
  }, []);

  const fetchAll = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const [stuRes, perRes] = await Promise.all([
        loadCoreStudents(),
        loadFeReportPeriods(),
      ]);
      setDbStudents(stuRes.students);
      setPeriods(perRes.periods);
      setHasTable(perRes.hasTable);

      if (perRes.hasTable && perRes.periods.length > 0) {
        const entryList = await loadFeReportEntriesByPeriods(
          perRes.periods.map((p) => p.id)
        );
        setAllEntries(entryList);
        setSelectedPeriodId((prev) => {
          if (prev && perRes.periods.some((p) => p.id === prev)) return prev;
          return perRes.periods[0].id;
        });
      } else {
        setAllEntries([]);
        setSelectedPeriodId(null);
      }
    } catch (err: any) {
      setLoadError(err?.message || 'Không thể tải dữ liệu FE report.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const effectiveStudents = useMemo(
    () => (dbStudents.length > 0 ? dbStudents : datasetStudents),
    [dbStudents, datasetStudents]
  );

  const studentMap = useMemo(() => {
    const map = new Map<string, Student>();
    for (const s of effectiveStudents) {
      const code = String(s.student_code || '').trim().toUpperCase();
      if (code && !map.has(code)) map.set(code, s);
    }
    return map;
  }, [effectiveStudents]);

  const selectedPeriod = useMemo(
    () => periods.find((p) => p.id === selectedPeriodId) ?? null,
    [periods, selectedPeriodId]
  );

  // Immediately preceding chronological period for automatic MoM comparison
  const previousPeriod = useMemo(() => {
    if (!selectedPeriod) return null;
    const curVal = selectedPeriod.year * 12 + selectedPeriod.month;
    const earlier = periods
      .filter((p) => p.year * 12 + p.month < curVal)
      .sort((a, b) => b.year * 12 + b.month - (a.year * 12 + a.month));
    return earlier[0] ?? null;
  }, [periods, selectedPeriod]);

  const periodEntryCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of allEntries) {
      map.set(e.period_id, (map.get(e.period_id) ?? 0) + 1);
    }
    return map;
  }, [allEntries]);

  const currentEntries = useMemo(
    () => (selectedPeriod ? allEntries.filter((e) => e.period_id === selectedPeriod.id) : []),
    [allEntries, selectedPeriod]
  );

  const prevEntries = useMemo(
    () => (previousPeriod ? allEntries.filter((e) => e.period_id === previousPeriod.id) : []),
    [allEntries, previousPeriod]
  );

  // Matrix lookup helpers
  const buildMatrix = useCallback((rows: FeReportEntry[]) => {
    const cellMap = new Map<string, FeReportEntry[]>();
    const catTotals = new Map<string, number>();
    const grpTotals: Record<FeProgramGroup, number> = { GC: 0, BUS: 0, MCMN: 0, CS: 0 };
    const sectionTotals: Record<FeFlowSection, number> = {
      inflow: 0,
      completion: 0,
      outflow: 0,
      academic: 0,
    };
    const sectionGroupTotals: Record<FeFlowSection, Record<FeProgramGroup, number>> = {
      inflow: { GC: 0, BUS: 0, MCMN: 0, CS: 0 },
      completion: { GC: 0, BUS: 0, MCMN: 0, CS: 0 },
      outflow: { GC: 0, BUS: 0, MCMN: 0, CS: 0 },
      academic: { GC: 0, BUS: 0, MCMN: 0, CS: 0 },
    };

    for (const e of rows) {
      const ck = `${e.category_key}::${e.program_group}`;
      let list = cellMap.get(ck);
      if (!list) {
        list = [];
        cellMap.set(ck, list);
      }
      list.push(e);
      catTotals.set(e.category_key, (catTotals.get(e.category_key) ?? 0) + 1);
      grpTotals[e.program_group] = (grpTotals[e.program_group] ?? 0) + 1;
      const cat = FE_CATEGORY_MAP[e.category_key];
      if (cat) {
        sectionTotals[cat.section] += 1;
        sectionGroupTotals[cat.section][e.program_group] =
          (sectionGroupTotals[cat.section][e.program_group] ?? 0) + 1;
      }
    }

    return {
      cellMap,
      catTotals,
      grpTotals,
      sectionTotals,
      sectionGroupTotals,
      total: rows.length,
    };
  }, []);

  const curMatrix = useMemo(() => buildMatrix(currentEntries), [buildMatrix, currentEntries]);
  const prevMatrix = useMemo(
    () => (previousPeriod ? buildMatrix(prevEntries) : null),
    [buildMatrix, prevEntries, previousPeriod]
  );

  const uniqueStudentCount = useMemo(
    () => new Set(currentEntries.map((e) => e.student_code)).size,
    [currentEntries]
  );

  // Net student movement = Inflow - (DO + Change location to + Graduated + Completion non-grad)
  const calcNet = (m: ReturnType<typeof buildMatrix>) =>
    m.sectionTotals.inflow - m.sectionTotals.outflow - (m.catTotals.get('graduated') ?? 0);

  const curNet = calcNet(curMatrix);
  const prevNet = prevMatrix ? calcNet(prevMatrix) : null;

  // Per-group breakdown by section for mini stacked bar chart
  const groupSectionBreakdown = useMemo(() => {
    return FE_PROGRAM_GROUPS.map((g) => {
      const rows = currentEntries.filter((e) => e.program_group === g.key);
      const counts = { inflow: 0, completion: 0, outflow: 0, academic: 0 };
      for (const r of rows) {
        const sec = FE_CATEGORY_MAP[r.category_key]?.section;
        if (sec) counts[sec] += 1;
      }
      return { group: g, total: rows.length, counts };
    });
  }, [currentEntries]);

  const maxGroupTotal = Math.max(...groupSectionBreakdown.map((x) => x.total), 1);

  // Monthly trend sorted oldest -> newest (up to 12 most recent)
  const monthlyTrend = useMemo(() => {
    const sorted = [...periods].sort((a, b) => a.year * 12 + a.month - (b.year * 12 + b.month));
    return sorted.slice(-12).map((p) => {
      const rows = allEntries.filter((e) => e.period_id === p.id);
      const inflow = rows.filter((r) => FE_CATEGORY_MAP[r.category_key]?.section === 'inflow').length;
      const outflow = rows.filter((r) => FE_CATEGORY_MAP[r.category_key]?.section === 'outflow').length;
      return {
        period: p,
        label: `${String(p.month).padStart(2, '0')}/${String(p.year).slice(-2)}`,
        total: rows.length,
        inflow,
        outflow,
      };
    });
  }, [periods, allEntries]);
  const maxTrendTotal = Math.max(...monthlyTrend.map((m) => m.total), 1);

  // Filtered student detail table
  const filteredDetailRows = useMemo(() => {
    const q = detailSearch.trim().toLowerCase();
    return currentEntries
      .filter((e) => {
        if (detailCatFilter !== 'ALL' && e.category_key !== detailCatFilter) return false;
        if (detailGroupFilter !== 'ALL' && e.program_group !== detailGroupFilter) return false;
        if (q) {
          const blob = [
            e.student_code,
            e.full_name,
            e.student_code_au,
            e.intake_course,
            e.status,
            e.major,
            e.notes,
            FE_CATEGORY_MAP[e.category_key]?.label,
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          if (!blob.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const oa = FE_CATEGORY_MAP[a.category_key]?.sectionOrder ?? 99;
        const ob = FE_CATEGORY_MAP[b.category_key]?.sectionOrder ?? 99;
        if (oa !== ob) return oa - ob;
        if (a.program_group !== b.program_group) return a.program_group.localeCompare(b.program_group);
        return a.student_code.localeCompare(b.student_code);
      });
  }, [currentEntries, detailCatFilter, detailGroupFilter, detailSearch]);

  // ============================================================
  // Handlers
  // ============================================================
  const handleCreatePeriod = async (input: { month: number; year: number; notes: string }) => {
    const created = await createFeReportPeriod({
      year: input.year,
      month: input.month,
      notes: input.notes,
      createdByEmail: auth.user?.email,
    });
    setPeriods((prev) =>
      [created, ...prev].sort((a, b) => b.year * 12 + b.month - (a.year * 12 + a.month))
    );
    setSelectedPeriodId(created.id);
    showToast(`Đã tạo đợt báo cáo trống ${getMonthLabel(created.month, created.year)}.`);
  };

  const handleDeletePeriod = async () => {
    if (!deletePeriodTarget) return;
    await deleteFeReportPeriod(deletePeriodTarget.id);
    const remaining = periods.filter((p) => p.id !== deletePeriodTarget.id);
    setPeriods(remaining);
    setAllEntries((prev) => prev.filter((e) => e.period_id !== deletePeriodTarget.id));
    setSelectedPeriodId(remaining[0]?.id ?? null);
    showToast(`Đã xóa đợt ${getMonthLabel(deletePeriodTarget.month, deletePeriodTarget.year)}.`);
  };

  const handleSaveEntries = async (entries: FeReportEntry[]) => {
    const res = await upsertFeReportEntries(entries, auth.user?.email);
    if (res.failed.length > 0) {
      throw new Error(res.failed[0].error);
    }
    if (selectedPeriod) {
      const reloaded = await loadFeReportEntriesByPeriods(periods.map((p) => p.id));
      setAllEntries(reloaded);
    }
    showToast(`Đã lưu ${res.saved} sinh viên vào báo cáo.`);
  };

  const handleDeleteEntry = async (entryId: string) => {
    await deleteFeReportEntry(entryId);
    setAllEntries((prev) => prev.filter((e) => e.id !== entryId));
    showToast('Đã xóa dòng sinh viên.');
  };

  const handleMoveEntryGroup = async (entry: FeReportEntry, nextGroup: FeProgramGroup) => {
    if (!entry.id || entry.program_group === nextGroup) return;
    try {
      await updateFeReportEntry(entry.id, { program_group: nextGroup });
      setAllEntries((prev) =>
        prev.map((e) => (e.id === entry.id ? { ...e, program_group: nextGroup } : e))
      );
      showToast(`Đã chuyển ${entry.student_code} sang khối ${nextGroup}.`);
    } catch (err: any) {
      showToast(err?.message || 'Không thể đổi khối.');
    }
  };

  const handleMoveEntryCategory = async (entry: FeReportEntry, nextCategoryKey: string) => {
    if (!entry.id || entry.category_key === nextCategoryKey) return;
    try {
      await updateFeReportEntry(entry.id, { category_key: nextCategoryKey });
      setAllEntries((prev) =>
        prev.map((e) => (e.id === entry.id ? { ...e, category_key: nextCategoryKey } : e))
      );
      showToast(
        `Đã chuyển ${entry.student_code} sang ${FE_CATEGORY_MAP[nextCategoryKey]?.shortLabel}.`
      );
    } catch (err: any) {
      showToast(err?.message || 'Không thể đổi hạng mục.');
    }
  };

  const handleSyncSnapshotsFromCore = async () => {
    if (!selectedPeriod || currentEntries.length === 0) return;
    setIsSyncingCore(true);
    try {
      const updates: FeReportEntry[] = [];
      for (const e of currentEntries) {
        const stu = studentMap.get(e.student_code);
        if (!stu) continue;
        const nextFull = stu.full_name?.trim() || e.full_name;
        const nextAu = stu.student_code_au?.trim() || e.student_code_au;
        const nextIntake = formatStudentIntakeMmmYy(stu.intake_course) || e.intake_course;
        const nextStatus = stu.status?.trim() || e.status;
        const nextMajor = stu.major_intake?.trim() || e.major;
        if (
          nextFull !== e.full_name ||
          nextAu !== e.student_code_au ||
          nextIntake !== e.intake_course ||
          nextStatus !== e.status ||
          nextMajor !== e.major
        ) {
          updates.push({
            ...e,
            full_name: nextFull,
            student_code_au: nextAu,
            intake_course: nextIntake,
            status: nextStatus,
            major: nextMajor,
          });
        }
      }
      if (updates.length === 0) {
        showToast('Thông tin sinh viên đã khớp mới nhất với Core DB.');
        return;
      }
      await upsertFeReportEntries(updates, auth.user?.email);
      const reloaded = await loadFeReportEntriesByPeriods(periods.map((p) => p.id));
      setAllEntries(reloaded);
      showToast(`Đã cập nhật thông tin mới nhất cho ${updates.length} sinh viên từ Core DB.`);
    } catch (err: any) {
      showToast(err?.message || 'Không thể đồng bộ từ Core DB.');
    } finally {
      setIsSyncingCore(false);
    }
  };

  const handleCopyTsv = async () => {
    if (!selectedPeriod) return;
    const lines: string[] = [];
    for (const cat of FE_REPORT_CATEGORIES) {
      for (const grp of FE_PROGRAM_GROUPS) {
        const list = curMatrix.cellMap.get(`${cat.key}::${grp.key}`) ?? [];
        lines.push(`${cat.label}\t${grp.label}\t${list.length}`);
      }
    }
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedTsv(true);
      showToast('Đã copy bảng 52 dòng (dán thẳng vào Excel / Google Sheets).');
      setTimeout(() => setCopiedTsv(false), 2200);
    } catch {
      showToast('Không thể copy tự động.');
    }
  };

  const handleExportExcel = () => {
    if (!selectedPeriod) return;
    const wb = XLSX.utils.book_new();
    const tag = `${selectedPeriod.year}_${String(selectedPeriod.month).padStart(2, '0')}`;

    // Sheet 1: Exact 52-row FE Report format
    const rows52: Array<Record<string, string | number>> = [];
    for (const cat of FE_REPORT_CATEGORIES) {
      for (const grp of FE_PROGRAM_GROUPS) {
        const list = curMatrix.cellMap.get(`${cat.key}::${grp.key}`) ?? [];
        const prevCount = prevMatrix
          ? (prevMatrix.cellMap.get(`${cat.key}::${grp.key}`) ?? []).length
          : null;
        rows52.push({
          'Nhóm biến động': FE_SECTION_MAP[cat.section].label,
          'Hạng mục': cat.label,
          Khối: grp.label,
          'Số SV': list.length,
          'Tháng trước': prevCount ?? '',
          'Chênh lệch': prevCount !== null ? list.length - prevCount : '',
          'Danh sách MSSV VN': list.map((x) => x.student_code).join(', '),
        });
      }
    }
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows52), 'FE Report 52 Rows');

    // Sheet 2: Compact 13x4 Matrix
    const rows13 = FE_REPORT_CATEGORIES.map((cat) => {
      const gc = (curMatrix.cellMap.get(`${cat.key}::GC`) ?? []).length;
      const bus = (curMatrix.cellMap.get(`${cat.key}::BUS`) ?? []).length;
      const mcmn = (curMatrix.cellMap.get(`${cat.key}::MCMN`) ?? []).length;
      const cs = (curMatrix.cellMap.get(`${cat.key}::CS`) ?? []).length;
      const total = gc + bus + mcmn + cs;
      const prevTotal = prevMatrix ? prevMatrix.catTotals.get(cat.key) ?? 0 : null;
      return {
        'Hạng mục': cat.label,
        GC: gc,
        BUS: bus,
        MCMN: mcmn,
        CS: cs,
        Tổng: total,
        'Tháng trước': prevTotal ?? '',
        'Chênh lệch': prevTotal !== null ? total - prevTotal : '',
      };
    });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows13), 'Matrix 13x4');

    // Sheet 3: Student Details
    const detailSheet = currentEntries.map((e, idx) => ({
      STT: idx + 1,
      'Hạng mục': FE_CATEGORY_MAP[e.category_key]?.label || e.category_key,
      Khối: e.program_group,
      'Full name': e.full_name,
      'Std.id vn': e.student_code,
      'Std.id au': e.student_code_au,
      'Intake course': e.intake_course,
      Status: e.status,
      Major: e.major,
      'Ghi chú': e.notes || '',
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(detailSheet), 'Student Details');

    XLSX.writeFile(wb, `FE_Report_${tag}.xlsx`);
  };

  const openCellPaste = (
    categoryKey: string,
    group: FeProgramGroup | null,
    periodIdOverride?: string | null
  ) => {
    setPasteModal({
      open: true,
      periodId: periodIdOverride ?? selectedPeriodId,
      categoryKey,
      group,
    });
  };

  const showSkeleton = (isLoading || isDatasetLoading) && periods.length === 0 && hasTable;

  return (
    <div className="space-y-5 pb-12">
      {/* Toast Notification */}
      {toastMsg && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-[var(--radius-md)] bg-slate-900 text-white text-xs font-medium shadow-xl flex items-center gap-2">
          <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Header Banner */}
      <div className="bg-gradient-to-r from-white via-indigo-50/55 to-rose-50/35 border border-border-hairline rounded-[var(--radius-xl)] px-5 py-4.5 sm:px-6 sm:py-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-(--shadow-card)">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-ink-muted">
            <span>All of overall</span>
            <span aria-hidden="true">/</span>
            <span className="text-indigo-700 font-medium">FE report</span>
            {selectedPeriod && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums font-semibold text-ink-secondary">
                  {getMonthLabel(selectedPeriod.month, selectedPeriod.year)}
                </span>
              </>
            )}
          </div>
          <h1 className="text-2xl sm:text-[26px] font-bold tracking-tight text-ink-primary leading-tight">
            Báo cáo biến động sinh viên hằng tháng (FE Report)
          </h1>
          <p className="text-xs sm:text-[13px] text-ink-secondary">
            Tạo đợt báo cáo theo tháng/năm, paste MSSV VN để tự động tra cứu thông tin từ Core DB, phân khối GC/BUS/MCMN/CS và so sánh tháng trước.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          {!hasTable && (
            <button
              type="button"
              onClick={() => setSqlModalOpen(true)}
              className="h-9 px-3 rounded-[var(--radius-md)] border border-amber-300 bg-amber-50 text-xs font-semibold text-amber-800 hover:bg-amber-100 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Database className="w-3.5 h-3.5" />
              <span>SQL migration</span>
            </button>
          )}
          <button
            type="button"
            disabled={!hasTable}
            onClick={() => setCreatePeriodOpen(true)}
            className="h-9 px-3.5 rounded-[var(--radius-md)] border border-indigo-200 bg-white hover:bg-indigo-50 text-indigo-700 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Tạo tháng mới</span>
          </button>
          <button
            type="button"
            disabled={!selectedPeriod}
            onClick={() => openCellPaste(FE_REPORT_CATEGORIES[0].key, null)}
            className="h-9 px-3.5 rounded-[var(--radius-md)] bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-2xs disabled:opacity-50 whitespace-nowrap"
          >
            <ClipboardPaste className="w-3.5 h-3.5" />
            <span>Paste nhanh MSSV</span>
          </button>
          <button
            type="button"
            disabled={!selectedPeriod}
            onClick={handleCopyTsv}
            className="h-9 px-3 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs font-medium text-ink-secondary hover:text-ink-primary hover:bg-slate-50 inline-flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap"
          >
            {copiedTsv ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedTsv ? 'Đã copy' : 'Copy 52 dòng'}</span>
          </button>
          <button
            type="button"
            disabled={!selectedPeriod}
            onClick={handleExportExcel}
            className="h-9 px-3 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs font-medium text-ink-secondary hover:text-ink-primary hover:bg-slate-50 inline-flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Xuất Excel</span>
          </button>
          <button
            type="button"
            onClick={fetchAll}
            disabled={isLoading}
            className="h-9 px-3 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs font-medium text-ink-secondary hover:text-ink-primary hover:bg-slate-50 inline-flex items-center gap-1.5 disabled:opacity-60 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Làm mới</span>
          </button>
        </div>
      </div>

      {/* Missing SQL Table Notice */}
      {!hasTable && !isLoading && (
        <div className="p-4 rounded-[var(--radius-lg)] border border-amber-300 bg-amber-50/90 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <Database className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div className="text-xs text-amber-900">
              <p className="font-bold">
                Chưa khởi tạo bảng <span className="font-mono">fe_report_periods</span> &amp; <span className="font-mono">fe_report_entries</span> trong Supabase
              </p>
              <p className="mt-0.5 text-amber-800">
                Chạy file SQL migration 1 lần để lưu trữ các đợt báo cáo hằng tháng và danh sách sinh viên biến động.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSqlModalOpen(true)}
            className="h-9 px-4 rounded-[var(--radius-md)] bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
          >
            Mở SQL migration
          </button>
        </div>
      )}

      {loadError && (
        <div className="p-3.5 rounded-[var(--radius-md)] border border-rose-200 bg-rose-50 text-rose-700 text-xs flex items-center justify-between gap-2">
          <span>{loadError}</span>
          <button type="button" onClick={fetchAll} className="font-semibold underline">
            Thử lại
          </button>
        </div>
      )}

      {/* Period Selector Strip */}
      {hasTable && (
        <div className="bg-surface border border-border-hairline rounded-[var(--radius-xl)] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-(--shadow-card)">
          <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-ink-muted shrink-0 mr-1">
              <Calendar className="w-3.5 h-3.5" />
              Đợt báo cáo:
            </span>
            {periods.length === 0 ? (
              <span className="text-xs text-ink-muted italic">Chưa có đợt báo cáo nào.</span>
            ) : (
              periods.map((p) => {
                const active = p.id === selectedPeriodId;
                const count = periodEntryCounts.get(p.id) ?? 0;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setSelectedPeriodId(p.id);
                      setDetailCatFilter('ALL');
                      setDetailGroupFilter('ALL');
                    }}
                    className={`h-8 px-3 rounded-full text-xs border transition-all inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-indigo-700 border-indigo-700 text-white font-semibold shadow-2xs'
                        : 'bg-white border-slate-200 text-ink-secondary hover:bg-indigo-50/60 hover:border-indigo-200'
                    }`}
                  >
                    <span className="font-mono tabular-nums">
                      {String(p.month).padStart(2, '0')}/{p.year}
                    </span>
                    <span
                      className={`text-[10.5px] font-mono tabular-nums px-1.5 py-0.2 rounded-full ${
                        active ? 'bg-white/20 text-white' : 'bg-slate-100 text-ink-muted'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })
            )}
          </div>

          {selectedPeriod && (
            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              {previousPeriod && (
                <>
                  <span className="text-[11px] text-ink-muted whitespace-nowrap">
                    So với:{' '}
                    <strong className="font-mono text-ink-secondary">
                      {String(previousPeriod.month).padStart(2, '0')}/{previousPeriod.year}
                    </strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => setCopyPrevOpen(true)}
                    disabled={prevEntries.length === 0}
                    className="h-8 px-2.5 rounded-[var(--radius-md)] border border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100 text-indigo-700 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap disabled:opacity-50"
                    title={`Sao chép số liệu từ ${getMonthLabel(previousPeriod.month, previousPeriod.year)} sang ${getMonthLabel(selectedPeriod.month, selectedPeriod.year)}`}
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>
                      Copy từ T{String(previousPeriod.month).padStart(2, '0')}/{previousPeriod.year}
                    </span>
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => setDeletePeriodTarget(selectedPeriod)}
                className="h-8 px-2.5 rounded-[var(--radius-md)] border border-rose-200/80 text-rose-600 hover:bg-rose-50 text-[11px] font-medium inline-flex items-center gap-1 whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Xóa đợt</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Empty state if no period created yet */}
      {hasTable && !showSkeleton && periods.length === 0 ? (
        <div className="bg-surface border border-border-hairline rounded-[var(--radius-xl)] py-16 px-6 text-center shadow-(--shadow-card)">
          <span className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-700 flex items-center justify-center mx-auto mb-3">
            <ClipboardList className="w-6 h-6" />
          </span>
          <h2 className="text-base font-bold text-ink-primary">
            Bắt đầu báo cáo FE hằng tháng
          </h2>
          <p className="text-xs text-ink-muted max-w-[460px] mx-auto mt-1">
            Tạo đợt báo cáo tháng/năm đầu tiên (bảng trống 13 hạng mục × 4 khối GC, BUS, MCMN, CS). Sau đó chỉ cần paste MSSV VN để hệ thống tự động lấy đầy đủ thông tin sinh viên và lưu lại.
          </p>
          <button
            type="button"
            onClick={() => setCreatePeriodOpen(true)}
            className="mt-5 h-9 px-4 rounded-[var(--radius-md)] bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Tạo đợt báo cáo tháng đầu tiên</span>
          </button>
        </div>
      ) : null}

      {showSkeleton && (
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-3.5">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-28 bg-surface border border-border-hairline rounded-[var(--radius-xl)] animate-pulse" />
          ))}
        </div>
      )}

      {selectedPeriod && (
        <>
          {/* 6 Executive KPI Cards */}
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5">
            {[
              {
                label: 'Tổng lượt biến động',
                value: curMatrix.total,
                prev: prevMatrix?.total ?? null,
                sub: `${uniqueStudentCount} SV duy nhất`,
                color: '#334155',
                bg: '#F1F5F9',
                icon: <Users className="w-4 h-4" />,
              },
              {
                label: 'Tăng / Đầu vào',
                value: curMatrix.sectionTotals.inflow,
                prev: prevMatrix?.sectionTotals.inflow ?? null,
                sub: 'NE + DropIn + Chuyển đến + Reback',
                color: '#059669',
                bg: '#ECFDF5',
                icon: <TrendingUp className="w-4 h-4" />,
              },
              {
                label: 'TN / Hoàn thành',
                value: curMatrix.sectionTotals.completion,
                prev: prevMatrix?.sectionTotals.completion ?? null,
                sub: 'Tốt nghiệp + Hoàn thành GĐ',
                color: '#2563EB',
                bg: '#EFF6FF',
                icon: <Sparkles className="w-4 h-4" />,
              },
              {
                label: 'Giảm / Rời đi',
                value: curMatrix.sectionTotals.outflow,
                prev: prevMatrix?.sectionTotals.outflow ?? null,
                sub: 'Chuyển đi + DO + Không TN',
                color: '#E11D48',
                bg: '#FFF1F2',
                icon: <TrendingDown className="w-4 h-4" />,
              },
              {
                label: 'Biến động học vụ',
                value: curMatrix.sectionTotals.academic,
                prev: prevMatrix?.sectionTotals.academic ?? null,
                sub: 'Học đi + Học lại + Defer + Pending',
                color: '#D97706',
                bg: '#FFFBEB',
                icon: <ClipboardList className="w-4 h-4" />,
              },
              {
                label: 'Biến động ròng (Net)',
                value: curNet,
                prev: prevNet,
                sub: 'Đầu vào − (Rời đi + TN)',
                color: curNet >= 0 ? '#0F766E' : '#BE123C',
                bg: curNet >= 0 ? '#F0FDFA' : '#FFF1F2',
                icon: curNet >= 0 ? <TrendingUp className="w-4 h-4" /> : <TrendingDown className="w-4 h-4" />,
                signed: true,
              },
            ].map((card) => {
              const delta = formatDelta(card.value, card.prev);
              return (
                <div
                  key={card.label}
                  className="bg-surface border border-border-hairline rounded-[var(--radius-xl)] p-4 flex flex-col justify-between shadow-(--shadow-card)"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2.5">
                      <span
                        className="w-8 h-8 rounded-[10px] flex items-center justify-center shrink-0"
                        style={{ backgroundColor: card.bg, color: card.color }}
                      >
                        {card.icon}
                      </span>
                      {delta.tone !== 'none' && (
                        <span
                          className={`text-[11px] font-mono tabular-nums font-semibold px-1.5 py-0.5 rounded-full ${
                            delta.tone === 'up'
                              ? 'bg-emerald-50 text-emerald-700'
                              : delta.tone === 'down'
                              ? 'bg-rose-50 text-rose-700'
                              : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {delta.text}
                        </span>
                      )}
                    </div>
                    <div className="text-[12px] font-medium text-ink-secondary">{card.label}</div>
                    <div
                      className="mt-1 text-[26px] font-bold font-mono tabular-nums leading-none"
                      style={{ color: card.color }}
                    >
                      {card.signed && card.value > 0 ? `+${card.value}` : card.value.toLocaleString()}
                    </div>
                  </div>
                  <div className="mt-2.5 text-[10.5px] text-ink-muted truncate" title={card.sub}>
                    {card.sub}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Visual Summary Row */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            {/* Group Stacked Bar Chart */}
            <section className="xl:col-span-7 bg-surface border border-border-hairline rounded-[var(--radius-xl)] p-5 shadow-(--shadow-card)">
              <div className="flex flex-wrap items-start justify-between gap-2 mb-3.5">
                <div className="flex items-start gap-2.5">
                  <span className="w-8 h-8 rounded-[10px] bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0 mt-0.5">
                    <BarChart3 className="w-4 h-4" />
                  </span>
                  <div>
                    <h2 className="text-[15px] font-semibold text-ink-primary">
                      Cơ cấu biến động theo khối (GC / BUS / MCMN / CS)
                    </h2>
                    <p className="text-xs text-ink-muted mt-0.5">
                      Chạm vào khối để lọc danh sách chi tiết phía dưới
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-[11px] mb-3.5">
                {FE_FLOW_SECTIONS.map((s) => (
                  <span key={s.key} className="inline-flex items-center gap-1.5 text-ink-secondary">
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: s.color }} />
                    <span>{s.shortLabel}</span>
                  </span>
                ))}
              </div>

              <div className="space-y-2.5">
                {groupSectionBreakdown.map(({ group, total, counts }) => {
                  const active = detailGroupFilter === group.key;
                  return (
                    <button
                      key={group.key}
                      type="button"
                      onClick={() =>
                        setDetailGroupFilter((cur) => (cur === group.key ? 'ALL' : group.key))
                      }
                      className={`w-full text-left px-3 py-2 rounded-[var(--radius-md)] border transition-all ${
                        active
                          ? 'bg-indigo-50/70 border-indigo-200'
                          : 'border-transparent hover:bg-slate-50/80'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="inline-flex items-center gap-2">
                          <span
                            className="px-2 py-0.5 rounded-full text-[11px] font-bold"
                            style={{ backgroundColor: group.softBg, color: group.textColor }}
                          >
                            {group.label}
                          </span>
                          <span className="text-[11px] text-ink-muted font-mono tabular-nums hidden sm:inline">
                            Vào {counts.inflow} · TN/HT {counts.completion} · Đi {counts.outflow} · HV {counts.academic}
                          </span>
                        </span>
                        <span className="font-mono tabular-nums text-xs font-bold text-ink-primary">
                          {total} lượt
                        </span>
                      </div>
                      <div className="w-full h-3 rounded-full bg-slate-100 overflow-hidden">
                        {total > 0 && (
                          <div
                            className="h-full flex gap-[1.5px] rounded-full overflow-hidden"
                            style={{ width: `${Math.max((total / maxGroupTotal) * 100, 3)}%` }}
                          >
                            {FE_FLOW_SECTIONS.map((s) => {
                              const cnt = counts[s.key];
                              if (!cnt) return null;
                              return (
                                <div
                                  key={s.key}
                                  style={{
                                    width: `${(cnt / total) * 100}%`,
                                    backgroundColor: s.color,
                                  }}
                                />
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Monthly Trend Mini Chart */}
            <section className="xl:col-span-5 bg-surface border border-border-hairline rounded-[var(--radius-xl)] p-5 shadow-(--shadow-card) flex flex-col">
              <div className="flex items-start gap-2.5 mb-3">
                <span className="w-8 h-8 rounded-[10px] bg-slate-100 text-slate-700 flex items-center justify-center shrink-0 mt-0.5">
                  <Calendar className="w-4 h-4" />
                </span>
                <div>
                  <h2 className="text-[15px] font-semibold text-ink-primary">
                    Xu hướng các tháng đã lập báo cáo
                  </h2>
                  <p className="text-xs text-ink-muted mt-0.5">
                    Chạm cột tháng để chuyển nhanh sang báo cáo tháng đó
                  </p>
                </div>
              </div>

              {monthlyTrend.length <= 1 ? (
                <div className="flex-1 min-h-[140px] flex items-center justify-center text-xs text-ink-muted text-center px-4">
                  Khi tạo thêm từ 2 đợt báo cáo tháng trở lên, biểu đồ xu hướng và chỉ số chênh lệch tháng trước sẽ hiển thị tại đây.
                </div>
              ) : (
                <div className="flex-1 flex flex-col justify-end">
                  <div className="flex items-end justify-around gap-2 h-[155px] pt-4 border-b border-slate-200 px-1">
                    {monthlyTrend.map((m) => {
                      const active = m.period.id === selectedPeriodId;
                      const hPct = (m.total / maxTrendTotal) * 100;
                      return (
                        <button
                          key={m.period.id}
                          type="button"
                          onClick={() => setSelectedPeriodId(m.period.id)}
                          title={`${getMonthLabel(m.period.month, m.period.year)}: ${m.total} lượt (Vào ${m.inflow} / Rời đi ${m.outflow})`}
                          className="flex-1 max-w-[46px] h-full flex flex-col justify-end items-center"
                        >
                          <span className="text-[10px] font-mono tabular-nums font-semibold text-ink-secondary mb-1">
                            {m.total}
                          </span>
                          <div
                            className={`w-full max-w-[30px] rounded-t-[6px] transition-all ${
                              active ? 'bg-indigo-700 ring-2 ring-indigo-300 ring-offset-1' : 'bg-indigo-200 hover:bg-indigo-400'
                            }`}
                            style={{ height: `${Math.max(hPct, m.total > 0 ? 5 : 2)}%` }}
                          />
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex justify-around gap-2 px-1 mt-1.5">
                    {monthlyTrend.map((m) => (
                      <span
                        key={m.period.id}
                        className={`flex-1 max-w-[46px] text-center text-[10px] font-mono truncate ${
                          m.period.id === selectedPeriodId
                            ? 'text-indigo-700 font-bold'
                            : 'text-ink-muted'
                        }`}
                      >
                        {m.label}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </div>

          {/* Core Report Matrix / Standard 52-Row Table */}
          <section className="bg-surface border border-border-hairline rounded-[var(--radius-xl)] overflow-hidden shadow-(--shadow-card)">
            <div className="px-5 py-4 border-b border-border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/50">
              <div className="flex items-start gap-2.5">
                <span className="w-8 h-8 rounded-[10px] bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0 mt-0.5">
                  <Table2 className="w-4 h-4" />
                </span>
                <div>
                  <h2 className="text-[15px] font-semibold text-ink-primary">
                    {matrixMode === 'allMonths'
                      ? `Ma trận biến động toàn bộ các tháng (${periods.length} kỳ)`
                      : `Bảng thống kê hằng tháng — ${getMonthLabel(selectedPeriod.month, selectedPeriod.year)}`}
                  </h2>
                  <p className="text-xs text-ink-muted mt-0.5">
                    {matrixMode === 'allMonths'
                      ? 'Theo dõi tăng/giảm theo tháng của 4 hạng mục cha, 13 hạng mục con và 4 khối GC / BUS / MCMN / CS.'
                      : (
                        <>
                          Chạm trực tiếp vào bất kỳ ô số lượng nào để xem danh sách hoặc paste thêm <strong>Std.id vn</strong>.
                        </>
                      )}
                  </p>
                </div>
              </div>

              <div className="inline-flex items-center p-0.5 rounded-[var(--radius-md)] bg-slate-100 border border-slate-200/70 self-start sm:self-auto flex-wrap">
                <button
                  type="button"
                  onClick={() => setMatrixMode('compact13x4')}
                  className={`px-3 py-1.5 text-[11px] font-medium rounded-[var(--radius-sm)] transition-all whitespace-nowrap ${
                    matrixMode === 'compact13x4'
                      ? 'bg-white text-indigo-700 shadow-2xs font-semibold'
                      : 'text-ink-secondary hover:text-ink-primary'
                  }`}
                >
                  Ma trận gọn (13 × 4)
                </button>
                <button
                  type="button"
                  onClick={() => setMatrixMode('standard52')}
                  className={`px-3 py-1.5 text-[11px] font-medium rounded-[var(--radius-sm)] transition-all whitespace-nowrap ${
                    matrixMode === 'standard52'
                      ? 'bg-white text-indigo-700 shadow-2xs font-semibold'
                      : 'text-ink-secondary hover:text-ink-primary'
                  }`}
                >
                  Bảng FE chuẩn (52 dòng)
                </button>
                <button
                  type="button"
                  onClick={() => setMatrixMode('allMonths')}
                  className={`px-3 py-1.5 text-[11px] font-medium rounded-[var(--radius-sm)] transition-all whitespace-nowrap ${
                    matrixMode === 'allMonths'
                      ? 'bg-white text-indigo-700 shadow-2xs font-semibold'
                      : 'text-ink-secondary hover:text-ink-primary'
                  }`}
                >
                  Toàn bộ các tháng ({periods.length})
                </button>
              </div>
            </div>

            {matrixMode === 'allMonths' ? (
              <FeReportMultiMonthMatrix
                periods={periods}
                allEntries={allEntries}
                selectedPeriodId={selectedPeriodId}
                onSelectPeriod={(pid) => setSelectedPeriodId(pid)}
                onOpenCell={(pid, categoryKey, group) => {
                  setSelectedPeriodId(pid);
                  openCellPaste(categoryKey, group, pid);
                }}
                onNotify={showToast}
              />
            ) : matrixMode === 'compact13x4' ? (
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-border-hairline text-ink-secondary">
                      <th className="px-4 py-2.5 text-left font-semibold min-w-[270px]">Hạng mục</th>
                      {FE_PROGRAM_GROUPS.map((g) => (
                        <th key={g.key} className="px-3 py-2.5 text-center font-bold min-w-[92px]">
                          <span
                            className="inline-block px-2.5 py-0.5 rounded-full text-[11px]"
                            style={{ backgroundColor: g.softBg, color: g.textColor }}
                          >
                            {g.label}
                          </span>
                        </th>
                      ))}
                      <th className="px-3 py-2.5 text-right font-bold bg-slate-100/70 min-w-[78px]">Tổng</th>
                      {prevMatrix && (
                        <th className="px-3 py-2.5 text-right font-semibold bg-slate-100/70 min-w-[80px]">
                          MoM
                        </th>
                      )}
                      <th className="px-4 py-2.5 text-right font-semibold min-w-[110px]">Nhập nhanh</th>
                    </tr>
                  </thead>
                  <tbody>
                    {FE_FLOW_SECTIONS.map((sec) => {
                      const cats = FE_REPORT_CATEGORIES.filter((c) => c.section === sec.key);
                      const secTotal = curMatrix.sectionTotals[sec.key];
                      const prevSecTotal = prevMatrix ? prevMatrix.sectionTotals[sec.key] : null;
                      const secDelta = formatDelta(secTotal, prevSecTotal);
                      const secGrpTotals = curMatrix.sectionGroupTotals[sec.key];
                      return (
                        <React.Fragment key={sec.key}>
                          <tr
                            className="border-y"
                            style={{ backgroundColor: sec.softBg, borderColor: sec.borderColor }}
                          >
                            <td
                              className="px-4 py-2 text-[11px] font-bold uppercase tracking-wider"
                              style={{ color: sec.textColor }}
                            >
                              {sec.label} ({secTotal} lượt)
                            </td>
                            {FE_PROGRAM_GROUPS.map((g) => (
                              <td
                                key={g.key}
                                className="px-3 py-2 text-center font-mono tabular-nums text-xs font-bold"
                                style={{ color: sec.textColor }}
                              >
                                {secGrpTotals[g.key]}
                              </td>
                            ))}
                            <td
                              className="px-3 py-2 text-right font-mono tabular-nums text-xs font-bold"
                              style={{ color: sec.textColor }}
                            >
                              {secTotal}
                            </td>
                            {prevMatrix && (
                              <td className="px-3 py-2 text-right font-mono tabular-nums text-[11px] font-semibold">
                                <span
                                  className={
                                    secDelta.tone === 'up'
                                      ? 'text-emerald-700'
                                      : secDelta.tone === 'down'
                                      ? 'text-rose-700'
                                      : 'text-slate-500'
                                  }
                                >
                                  {secDelta.text}
                                </span>
                              </td>
                            )}
                            <td
                              className="px-4 py-2 text-right text-[10.5px] font-semibold"
                              style={{ color: sec.textColor }}
                            >
                              Subtotal
                            </td>
                          </tr>
                          {cats.map((cat) => {
                            const rowTotal = curMatrix.catTotals.get(cat.key) ?? 0;
                            const prevRowTotal = prevMatrix ? prevMatrix.catTotals.get(cat.key) ?? 0 : null;
                            const delta = formatDelta(rowTotal, prevRowTotal);
                            return (
                              <tr key={cat.key} className="border-b border-slate-100 hover:bg-indigo-50/20">
                                <td className="px-4 py-2.5">
                                  <div className="font-medium text-ink-primary">{cat.label}</div>
                                </td>
                                {FE_PROGRAM_GROUPS.map((g) => {
                                  const list = curMatrix.cellMap.get(`${cat.key}::${g.key}`) ?? [];
                                  const cnt = list.length;
                                  return (
                                    <td key={g.key} className="px-2 py-1.5 text-center">
                                      <button
                                        type="button"
                                        onClick={() => openCellPaste(cat.key, g.key)}
                                        className={`w-full min-w-[68px] h-8 rounded-[var(--radius-md)] border font-mono tabular-nums text-xs transition-all inline-flex items-center justify-center gap-1 ${
                                          cnt > 0
                                            ? 'font-bold shadow-2xs hover:brightness-95'
                                            : 'border-dashed border-slate-200 text-slate-300 hover:border-indigo-300 hover:text-indigo-600 hover:bg-indigo-50/40'
                                        }`}
                                        style={
                                          cnt > 0
                                            ? {
                                                backgroundColor: g.softBg,
                                                borderColor: g.borderColor,
                                                color: g.textColor,
                                              }
                                            : undefined
                                        }
                                        title={`Chạm để xem / paste SV vào ${cat.shortLabel} · ${g.label}`}
                                      >
                                        {cnt > 0 ? cnt : '+'}
                                      </button>
                                    </td>
                                  );
                                })}
                                <td className="px-3 py-2.5 text-right font-mono tabular-nums font-bold text-ink-primary bg-slate-50/70">
                                  {rowTotal}
                                </td>
                                {prevMatrix && (
                                  <td className="px-3 py-2.5 text-right font-mono tabular-nums bg-slate-50/70">
                                    <span
                                      className={`text-[11px] font-semibold ${
                                        delta.tone === 'up'
                                          ? 'text-emerald-700'
                                          : delta.tone === 'down'
                                          ? 'text-rose-700'
                                          : 'text-slate-400'
                                      }`}
                                    >
                                      {delta.text}
                                    </span>
                                  </td>
                                )}
                                <td className="px-4 py-2 text-right">
                                  <button
                                    type="button"
                                    onClick={() => openCellPaste(cat.key, null)}
                                    className="h-7 px-2.5 rounded-[var(--radius-sm)] border border-indigo-200/80 bg-white hover:bg-indigo-50 text-indigo-700 text-[11px] font-medium inline-flex items-center gap-1 whitespace-nowrap"
                                    title="Paste MSSV và tự phân khối GC/BUS/MCMN/CS"
                                  >
                                    <ClipboardPaste className="w-3 h-3" />
                                    <span>Paste</span>
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-border-hairline text-ink-secondary">
                      <th className="px-4 py-2.5 text-left font-semibold min-w-[260px]">Hạng mục</th>
                      <th className="px-3 py-2.5 text-center font-semibold w-[90px]">Khối</th>
                      <th className="px-3 py-2.5 text-right font-semibold w-[90px]">Số SV</th>
                      {prevMatrix && (
                        <th className="px-3 py-2.5 text-right font-semibold w-[90px]">MoM</th>
                      )}
                      <th className="px-3 py-2.5 text-left font-semibold min-w-[240px]">Danh sách MSSV VN</th>
                      <th className="px-4 py-2.5 text-right font-semibold w-[130px]">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {FE_REPORT_CATEGORIES.map((cat) => {
                      const sec = FE_SECTION_MAP[cat.section];
                      return FE_PROGRAM_GROUPS.map((g, gIdx) => {
                        const list = curMatrix.cellMap.get(`${cat.key}::${g.key}`) ?? [];
                        const prevCnt = prevMatrix
                          ? (prevMatrix.cellMap.get(`${cat.key}::${g.key}`) ?? []).length
                          : null;
                        const delta = formatDelta(list.length, prevCnt);
                        return (
                          <tr
                            key={`${cat.key}::${g.key}`}
                            className={`hover:bg-indigo-50/20 ${gIdx === 0 ? 'border-t border-slate-200' : ''}`}
                          >
                            {gIdx === 0 && (
                              <td
                                rowSpan={4}
                                className="px-4 py-2.5 align-top border-r border-slate-100 bg-white"
                              >
                                <div className="font-semibold text-ink-primary">{cat.label}</div>
                                <div className="mt-1 flex items-center gap-1.5">
                                  <span
                                    className="inline-block w-2 h-2 rounded-full"
                                    style={{ backgroundColor: sec.color }}
                                  />
                                  <span className="text-[10.5px] text-ink-muted">
                                    {sec.shortLabel} · Tổng:{' '}
                                    <strong className="font-mono text-ink-secondary">
                                      {curMatrix.catTotals.get(cat.key) ?? 0}
                                    </strong>
                                  </span>
                                </div>
                              </td>
                            )}
                            <td className="px-3 py-2 text-center">
                              <span
                                className="inline-block px-2 py-0.5 rounded-full text-[11px] font-bold"
                                style={{ backgroundColor: g.softBg, color: g.textColor }}
                              >
                                {g.label}
                              </span>
                            </td>
                            <td className="px-3 py-2 text-right font-mono tabular-nums font-bold text-ink-primary">
                              {list.length}
                            </td>
                            {prevMatrix && (
                              <td className="px-3 py-2 text-right font-mono tabular-nums text-[11px]">
                                <span
                                  className={
                                    delta.tone === 'up'
                                      ? 'text-emerald-700 font-semibold'
                                      : delta.tone === 'down'
                                      ? 'text-rose-700 font-semibold'
                                      : 'text-slate-400'
                                  }
                                >
                                  {delta.text}
                                </span>
                              </td>
                            )}
                            <td className="px-3 py-2 text-[11px] font-mono text-ink-secondary max-w-[360px] truncate" title={list.map((x) => `${x.student_code} (${x.full_name})`).join(', ')}>
                              {list.length > 0 ? list.map((x) => x.student_code).join(', ') : <span className="text-slate-300">—</span>}
                            </td>
                            <td className="px-4 py-1.5 text-right">
                              <button
                                type="button"
                                onClick={() => openCellPaste(cat.key, g.key)}
                                className="h-7 px-2.5 rounded-[var(--radius-sm)] border border-border-hairline bg-white hover:border-indigo-300 hover:bg-indigo-50 text-indigo-700 text-[11px] font-medium inline-flex items-center gap-1 whitespace-nowrap"
                              >
                                <ClipboardPaste className="w-3 h-3" />
                                <span>{list.length > 0 ? 'Sửa / Paste' : 'Paste SV'}</span>
                              </button>
                            </td>
                          </tr>
                        );
                      });
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Student Detail Table */}
          <section className="bg-surface border border-border-hairline rounded-[var(--radius-xl)] overflow-hidden shadow-(--shadow-card)">
            <div className="px-5 py-4 border-b border-border-hairline flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-slate-50/40">
              <div>
                <h2 className="text-[15px] font-semibold text-ink-primary">
                  Danh sách sinh viên chi tiết ({filteredDetailRows.length} / {currentEntries.length} dòng)
                </h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  Hiển thị đầy đủ Full name, Std.id vn, Std.id au, Intake course, Status, Major · Có thể đổi hạng mục / khối trực tiếp trên từng dòng.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={detailCatFilter}
                  onChange={(e) => setDetailCatFilter(e.target.value)}
                  className="h-8.5 px-2.5 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs text-ink-primary"
                >
                  <option value="ALL">Tất cả hạng mục (13)</option>
                  {FE_REPORT_CATEGORIES.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.shortLabel}
                    </option>
                  ))}
                </select>
                <select
                  value={detailGroupFilter}
                  onChange={(e) => setDetailGroupFilter(e.target.value as FeProgramGroup | 'ALL')}
                  className="h-8.5 px-2.5 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs text-ink-primary"
                >
                  <option value="ALL">Tất cả khối</option>
                  {FE_PROGRAM_GROUPS.map((g) => (
                    <option key={g.key} value={g.key}>
                      {g.label}
                    </option>
                  ))}
                </select>
                <div className="relative min-w-[180px]">
                  <Search className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={detailSearch}
                    onChange={(e) => setDetailSearch(e.target.value)}
                    placeholder="Tìm tên, MSSV, AU, ngành..."
                    className="w-full h-8.5 pl-8 pr-7 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs focus:outline-none focus:border-indigo-400"
                  />
                  {detailSearch && (
                    <button
                      type="button"
                      onClick={() => setDetailSearch('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink-primary"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  disabled={isSyncingCore || currentEntries.length === 0}
                  onClick={handleSyncSnapshotsFromCore}
                  className="h-8.5 px-3 rounded-[var(--radius-md)] border border-border-hairline bg-white hover:bg-slate-50 text-xs font-medium text-ink-secondary inline-flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap"
                  title="Cập nhật lại Full name, ID AU, Intake course, Status, Major mới nhất từ Core DB"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isSyncingCore ? 'animate-spin' : ''}`} />
                  <span>Đồng bộ Core DB</span>
                </button>
              </div>
            </div>

            {filteredDetailRows.length === 0 ? (
              <div className="py-12 px-4 text-center space-y-3">
                <p className="text-xs text-ink-muted">
                  Chưa có sinh viên nào trong bộ lọc hiện tại. Hãy bấm vào bảng phía trên hoặc nút <strong>Paste nhanh MSSV</strong> để thêm sinh viên.
                </p>
                {currentEntries.length === 0 && previousPeriod && prevEntries.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setCopyPrevOpen(true)}
                    className="h-8.5 px-3.5 rounded-[var(--radius-md)] border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>
                      Copy nhanh {prevEntries.length} lượt từ T{String(previousPeriod.month).padStart(2, '0')}/{previousPeriod.year}
                    </span>
                  </button>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50/80 border-b border-border-hairline text-ink-secondary">
                      <th className="px-3.5 py-2.5 text-left font-semibold">Hạng mục</th>
                      <th className="px-2.5 py-2.5 text-left font-semibold">Khối</th>
                      <th className="px-3 py-2.5 text-left font-semibold">Full name</th>
                      <th className="px-3 py-2.5 text-left font-semibold">Std.id vn</th>
                      <th className="px-3 py-2.5 text-left font-semibold">Std.id au</th>
                      <th className="px-3 py-2.5 text-left font-semibold">Intake course</th>
                      <th className="px-3 py-2.5 text-left font-semibold">Status</th>
                      <th className="px-3 py-2.5 text-left font-semibold">Major</th>
                      <th className="px-3 py-2.5 text-left font-semibold">Ghi chú</th>
                      <th className="px-3.5 py-2.5 text-right font-semibold">Xóa</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredDetailRows.map((e) => {
                      const grp = FE_GROUP_MAP[e.program_group];
                      return (
                        <tr key={e.id || `${e.category_key}-${e.program_group}-${e.student_code}`} className="hover:bg-indigo-50/20">
                          <td className="px-3.5 py-2">
                            <select
                              value={e.category_key}
                              onChange={(ev) => handleMoveEntryCategory(e, ev.target.value)}
                              className="h-7 px-2 rounded border border-slate-200 bg-white text-[11px] font-medium text-ink-primary max-w-[175px]"
                            >
                              {FE_REPORT_CATEGORIES.map((c) => (
                                <option key={c.key} value={c.key}>
                                  {c.shortLabel}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-2.5 py-2">
                            <select
                              value={e.program_group}
                              onChange={(ev) =>
                                handleMoveEntryGroup(e, ev.target.value as FeProgramGroup)
                              }
                              className="h-7 px-1.5 rounded border text-[11px] font-bold"
                              style={{
                                backgroundColor: grp.softBg,
                                color: grp.textColor,
                                borderColor: grp.borderColor,
                              }}
                            >
                              {FE_PROGRAM_GROUPS.map((g) => (
                                <option key={g.key} value={g.key}>
                                  {g.label}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-3 py-2 font-medium text-ink-primary whitespace-nowrap">
                            {e.full_name}
                          </td>
                          <td className="px-3 py-2 font-mono font-semibold text-ink-primary whitespace-nowrap">
                            {e.student_code}
                          </td>
                          <td className="px-3 py-2 font-mono text-ink-secondary whitespace-nowrap">
                            {e.student_code_au || '—'}
                          </td>
                          <td className="px-3 py-2 font-mono text-ink-secondary whitespace-nowrap">
                            {e.intake_course || '—'}
                          </td>
                          <td className="px-3 py-2 text-ink-secondary whitespace-nowrap">
                            {e.status || '—'}
                          </td>
                          <td className="px-3 py-2 text-ink-secondary whitespace-nowrap">
                            {e.major || '—'}
                          </td>
                          <td className="px-3 py-2 text-ink-muted max-w-[160px] truncate" title={e.notes}>
                            {e.notes || '—'}
                          </td>
                          <td className="px-3.5 py-2 text-right">
                            <button
                              type="button"
                              onClick={() => e.id && handleDeleteEntry(e.id)}
                              className="p-1 text-slate-400 hover:text-rose-600 rounded hover:bg-rose-50"
                              title="Xóa khỏi báo cáo"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {/* Modals */}
      <FeReportSqlModal isOpen={sqlModalOpen} onClose={() => setSqlModalOpen(false)} />
      <CreatePeriodModal
        isOpen={createPeriodOpen}
        existingPeriods={periods}
        onClose={() => setCreatePeriodOpen(false)}
        onCreate={handleCreatePeriod}
      />
      <ConfirmDeletePeriodModal
        period={deletePeriodTarget}
        entryCount={deletePeriodTarget ? periodEntryCounts.get(deletePeriodTarget.id) ?? 0 : 0}
        onClose={() => setDeletePeriodTarget(null)}
        onConfirm={handleDeletePeriod}
      />
      <CopyFromPreviousModal
        isOpen={copyPrevOpen}
        sourcePeriod={previousPeriod}
        targetPeriod={selectedPeriod}
        sourceEntries={prevEntries}
        targetEntries={currentEntries}
        students={effectiveStudents}
        onClose={() => setCopyPrevOpen(false)}
        onConfirmCopy={handleSaveEntries}
      />
      <EntryPasteModal
        isOpen={pasteModal.open}
        period={
          (pasteModal.periodId
            ? periods.find((p) => p.id === pasteModal.periodId)
            : null) ?? selectedPeriod
        }
        initialCategoryKey={pasteModal.categoryKey}
        initialGroup={pasteModal.group}
        students={effectiveStudents}
        existingEntries={allEntries}
        onClose={() => setPasteModal((p) => ({ ...p, open: false }))}
        onSaveEntries={handleSaveEntries}
        onDeleteEntry={handleDeleteEntry}
      />
    </div>
  );
};
