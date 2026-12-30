import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertTriangle,
  ArrowUpDown,
  Award,
  BarChart3,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Database,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Pencil,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { Student } from '../../types';
import { loadCoreStudents } from '../../services/coreAcademicService';
import {
  EnglishCertType,
  EnglishQualificationRecord,
  deleteEnglishQualification,
  loadEnglishQualifications,
  upsertEnglishQualification,
  upsertEnglishQualificationsBatch,
} from '../../services/englishQualService';
import {
  ENGLISH_CERT_MAP,
  ENGLISH_CERT_TYPES,
  QUAL_STATUS_META,
  QualEvalStatus,
  QualEvaluationResult,
  StudentEnglishPolicy,
  classifyStudentEnglishPolicy,
  evaluateEnglishQualification,
  formatDateVn,
} from './englishQualConfig';
import {
  EnglishQualEditModal,
  EnglishQualImportModal,
  EnglishQualSqlModal,
  EnglishQualStandardModal,
  downloadEnglishQualTemplate,
} from './EnglishQualModals';
import { detectFeProgramGroup, formatStudentIntakeMmmYy } from '../feReport/feReportConfig';
import { useAuth } from '../AuthGate';

interface EnglishQualViewProps {
  datasetStudents: Student[];
  isDatasetLoading: boolean;
}

type EvalFilter = 'ALL' | 'HAS_CERT' | 'NEED_ACTION' | QualEvalStatus;
type SortKey = 'code' | 'name' | 'status' | 'cert' | 'overall' | 'test_date' | 'eval';

const STORAGE_KEY_SHOW_SCORES = 'eq_show_component_scores_v2';
const STORAGE_KEY_SHOW_DATES = 'eq_show_dates_v2';

function readBoolStorage(key: string, fallback: boolean): boolean {
  try {
    const val = window.localStorage.getItem(key);
    if (val === 'true') return true;
    if (val === 'false') return false;
  } catch {
    // ignore storage errors
  }
  return fallback;
}

function normalizeText(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .trim();
}

const EVAL_SORT_RANK: Record<QualEvalStatus, number> = {
  NOT_MET: 1,
  MISSING: 2,
  CONDITIONAL: 3,
  MET: 4,
  EXEMPT: 5,
};

interface EnrichedRow {
  student: Student;
  code: string;
  intakeFmt: string;
  statusKey: string;
  policy: StudentEnglishPolicy;
  programGroup: 'GC' | 'BUS' | 'MCMN' | 'CS';
  record: EnglishQualificationRecord | null;
  evaluation: QualEvaluationResult;
  searchBlob: string;
}

export const EnglishQualView: React.FC<EnglishQualViewProps> = ({
  datasetStudents,
  isDatasetLoading,
}) => {
  const auth = useAuth();
  const [dbStudents, setDbStudents] = useState<Student[]>([]);
  const [records, setRecords] = useState<EnglishQualificationRecord[]>([]);
  const [hasTable, setHasTable] = useState(true);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Filters & view state
  const [searchQuery, setSearchQuery] = useState('');
  const [evalFilter, setEvalFilter] = useState<EvalFilter>('ALL');
  const [certFilter, setCertFilter] = useState<EnglishCertType | 'ALL'>('ALL');
  const [statusFilters, setStatusFilters] = useState<string[]>([]);
  const [statusDropdownOpen, setStatusDropdownOpen] = useState(false);
  const [statusSearch, setStatusSearch] = useState('');
  const statusDropdownRef = useRef<HTMLDivElement>(null);
  const [intakeFilter, setIntakeFilter] = useState<string>('ALL');
  const [groupFilter, setGroupFilter] = useState<'ALL' | 'GC' | 'BUS' | 'MCMN' | 'CS'>('ALL');
  const [refCommencementDate, setRefCommencementDate] = useState<string>('');
  const [sortKey, setSortKey] = useState<SortKey>('code');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);

  // Column visibility toggles (persisted, hidden by default)
  const [showComponentScores, setShowComponentScores] = useState<boolean>(() =>
    readBoolStorage(STORAGE_KEY_SHOW_SCORES, false)
  );
  const [showDates, setShowDates] = useState<boolean>(() =>
    readBoolStorage(STORAGE_KEY_SHOW_DATES, false)
  );

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY_SHOW_SCORES, String(showComponentScores));
    } catch {
      // ignore
    }
  }, [showComponentScores]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY_SHOW_DATES, String(showDates));
    } catch {
      // ignore
    }
  }, [showDates]);

  useEffect(() => {
    if (!statusDropdownOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        statusDropdownRef.current &&
        !statusDropdownRef.current.contains(e.target as Node)
      ) {
        setStatusDropdownOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setStatusDropdownOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [statusDropdownOpen]);

  // Modals
  const [sqlModalOpen, setSqlModalOpen] = useState(false);
  const [standardModalOpen, setStandardModalOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [editingCode, setEditingCode] = useState<string | null>(null);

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
      const [stuRes, eqRes] = await Promise.all([
        loadCoreStudents(),
        loadEnglishQualifications(),
      ]);
      setDbStudents(stuRes.students);
      setRecords(eqRes.records);
      setHasTable(eqRes.hasTable);
    } catch (err: any) {
      setLoadError(err?.message || 'Không thể tải dữ liệu English qualification.');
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

  const recordMap = useMemo(() => {
    const map = new Map<string, EnglishQualificationRecord>();
    for (const r of records) {
      map.set(r.student_code.toUpperCase(), r);
    }
    return map;
  }, [records]);

  // Build unified enriched roster of ALL current students
  const enrichedRows = useMemo<EnrichedRow[]>(() => {
    const seen = new Set<string>();
    const list: EnrichedRow[] = [];

    for (const s of effectiveStudents) {
      const code = String(s.student_code || '').trim().toUpperCase();
      if (!code || seen.has(code)) continue;
      seen.add(code);
      const record = recordMap.get(code) ?? null;
      const statusKey = String(s.status || '').trim() || '(Trống)';
      const policy = classifyStudentEnglishPolicy(statusKey);
      const evaluation = evaluateEnglishQualification(
        record,
        refCommencementDate || null,
        statusKey
      );
      const intakeFmt = formatStudentIntakeMmmYy(s.intake_course);
      const programGroup = detectFeProgramGroup(s).group;
      const searchBlob = normalizeText(
        [
          code,
          s.full_name,
          s.student_code_au,
          s.student_login,
          s.major_intake,
          s.status,
          intakeFmt,
          record?.certificate_type ? ENGLISH_CERT_MAP[record.certificate_type]?.label : '',
          record?.certificate_no,
          record?.overall,
          record?.notes,
          evaluation.actionNote,
        ]
          .filter(Boolean)
          .join(' ')
      );
      list.push({
        student: s,
        code,
        intakeFmt,
        statusKey,
        policy,
        programGroup,
        record,
        evaluation,
        searchBlob,
      });
    }
    return list;
  }, [effectiveStudents, recordMap, refCommencementDate]);

  // Filter dropdown options with counts
  const statusOptions = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of enrichedRows) {
      map.set(r.statusKey, (map.get(r.statusKey) ?? 0) + 1);
    }
    return Array.from(map.entries())
      .map(([status, count]) => ({ status, count }))
      .sort((a, b) => b.count - a.count || a.status.localeCompare(b.status));
  }, [enrichedRows]);

  const intakeOptions = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of enrichedRows) {
      if (!r.intakeFmt) continue;
      map.set(r.intakeFmt, (map.get(r.intakeFmt) ?? 0) + 1);
    }
    return Array.from(map.entries())
      .map(([intake, count]) => ({ intake, count }))
      .sort((a, b) => b.count - a.count || a.intake.localeCompare(b.intake));
  }, [enrichedRows]);

  // Overall KPIs (all current students)
  const kpis = useMemo(() => {
    let met = 0;
    let conditional = 0;
    let notMet = 0;
    let missing = 0;
    let exempt = 0;
    let recorded = 0;
    let intakeCourseNeedUpdate = 0;
    let intakeCourseMissing = 0;
    let preUniNeedSupplement = 0;
    let needAction = 0;

    for (const r of enrichedRows) {
      if (r.record) recorded += 1;
      if (r.evaluation.status === 'EXEMPT') {
        exempt += 1;
        continue;
      }
      if (r.evaluation.status === 'MET') met += 1;
      else if (r.evaluation.status === 'CONDITIONAL') conditional += 1;
      else if (r.evaluation.status === 'NOT_MET') notMet += 1;
      else missing += 1;

      if (r.evaluation.status !== 'MET') {
        needAction += 1;
      }

      if (r.policy === 'INTAKE_COURSE') {
        if (r.evaluation.status === 'NOT_MET') intakeCourseNeedUpdate += 1;
        else if (r.evaluation.status === 'MISSING') intakeCourseMissing += 1;
      } else if (r.policy === 'PRE_UNI_OR_B2') {
        if (r.evaluation.status === 'NOT_MET' || r.evaluation.status === 'MISSING') {
          preUniNeedSupplement += 1;
        }
      }
    }
    const total = enrichedRows.length;
    return {
      total,
      recorded,
      met,
      conditional,
      notMet,
      missing,
      exempt,
      needAction,
      intakeCourseNeedUpdate,
      intakeCourseMissing,
      preUniNeedSupplement,
    };
  }, [enrichedRows]);

  // Certificate type distribution breakdown
  const certBreakdown = useMemo(() => {
    return ENGLISH_CERT_TYPES.map((meta) => {
      let met = 0;
      let conditional = 0;
      let notMet = 0;
      let exempt = 0;
      for (const r of enrichedRows) {
        if (r.record?.certificate_type !== meta.key) continue;
        if (r.evaluation.status === 'EXEMPT') exempt += 1;
        else if (r.evaluation.status === 'MET') met += 1;
        else if (r.evaluation.status === 'CONDITIONAL') conditional += 1;
        else notMet += 1;
      }
      const total = met + conditional + notMet + exempt;
      return { meta, total, met, conditional, notMet, exempt };
    }).filter((x) => x.total > 0 || x.meta.key !== 'OTHER');
  }, [enrichedRows]);

  const maxCertTotal = Math.max(...certBreakdown.map((c) => c.total), 1);

  // Top student statuses readiness summary (highlights Intake Course, Waiting for B2, Pre.Uni)
  const statusReadiness = useMemo(() => {
    const map = new Map<
      string,
      { total: number; met: number; exempt: number; missing: number; notMet: number; policy: StudentEnglishPolicy }
    >();
    for (const r of enrichedRows) {
      const cur = map.get(r.statusKey) ?? {
        total: 0,
        met: 0,
        exempt: 0,
        missing: 0,
        notMet: 0,
        policy: r.policy,
      };
      cur.total += 1;
      if (r.evaluation.status === 'EXEMPT') cur.exempt += 1;
      else if (r.evaluation.status === 'MET') cur.met += 1;
      else if (r.evaluation.status === 'MISSING') cur.missing += 1;
      else if (r.evaluation.status === 'NOT_MET') cur.notMet += 1;
      map.set(r.statusKey, cur);
    }
    const priorityRank = (p: StudentEnglishPolicy) => {
      if (p === 'INTAKE_COURSE') return 0;
      if (p === 'PRE_UNI_OR_B2') return 1;
      if (p === 'OTHER') return 2;
      return 3;
    };
    return Array.from(map.entries())
      .map(([status, stats]) => ({ status, ...stats }))
      .sort((a, b) => {
        const pa = priorityRank(a.policy);
        const pb = priorityRank(b.policy);
        if (pa !== pb) return pa - pb;
        return b.total - a.total;
      })
      .slice(0, 6);
  }, [enrichedRows]);

  const statusFilterSet = useMemo(() => new Set(statusFilters), [statusFilters]);

  const toggleStatusFilter = useCallback((status: string) => {
    setStatusFilters((prev) =>
      prev.includes(status) ? prev.filter((x) => x !== status) : [...prev, status]
    );
  }, []);

  const intakeCourseStatuses = useMemo(
    () =>
      statusOptions
        .filter((s) => classifyStudentEnglishPolicy(s.status) === 'INTAKE_COURSE')
        .map((s) => s.status),
    [statusOptions]
  );

  const preUniB2Statuses = useMemo(
    () =>
      statusOptions
        .filter((s) => classifyStudentEnglishPolicy(s.status) === 'PRE_UNI_OR_B2')
        .map((s) => s.status),
    [statusOptions]
  );

  const filteredStatusOptions = useMemo(() => {
    const q = normalizeText(statusSearch);
    if (!q) return statusOptions;
    return statusOptions.filter((s) => normalizeText(s.status).includes(q));
  }, [statusOptions, statusSearch]);

  // Filtered & sorted rows
  const filteredRows = useMemo(() => {
    const q = normalizeText(searchQuery);
    const terms = q ? q.split(/\s+/).filter(Boolean) : [];

    const out = enrichedRows.filter((r) => {
      if (evalFilter === 'HAS_CERT' && !r.record) return false;
      if (
        evalFilter === 'NEED_ACTION' &&
        (r.evaluation.status === 'MET' || r.evaluation.status === 'EXEMPT')
      ) {
        return false;
      }
      if (
        evalFilter !== 'ALL' &&
        evalFilter !== 'HAS_CERT' &&
        evalFilter !== 'NEED_ACTION' &&
        r.evaluation.status !== evalFilter
      ) {
        return false;
      }
      if (certFilter !== 'ALL' && r.record?.certificate_type !== certFilter) return false;
      if (statusFilterSet.size > 0 && !statusFilterSet.has(r.statusKey)) return false;
      if (intakeFilter !== 'ALL' && r.intakeFmt !== intakeFilter) return false;
      if (groupFilter !== 'ALL' && r.programGroup !== groupFilter) return false;
      if (terms.length > 0 && !terms.every((t) => r.searchBlob.includes(t))) return false;
      return true;
    });

    out.sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case 'name':
          cmp = (a.student.full_name || '').localeCompare(b.student.full_name || '');
          break;
        case 'status':
          cmp = a.statusKey.localeCompare(b.statusKey);
          break;
        case 'cert':
          cmp = (a.record?.certificate_type || 'ZZZ').localeCompare(
            b.record?.certificate_type || 'ZZZ'
          );
          break;
        case 'overall':
          cmp = (a.record?.overall || '').localeCompare(b.record?.overall || '', undefined, {
            numeric: true,
          });
          break;
        case 'test_date':
          cmp = (a.record?.test_date || '').localeCompare(b.record?.test_date || '');
          break;
        case 'eval':
          cmp = EVAL_SORT_RANK[a.evaluation.status] - EVAL_SORT_RANK[b.evaluation.status];
          break;
        default:
          cmp = a.code.localeCompare(b.code);
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });

    return out;
  }, [
    enrichedRows,
    searchQuery,
    evalFilter,
    certFilter,
    statusFilterSet,
    intakeFilter,
    groupFilter,
    sortKey,
    sortDir,
  ]);

  useEffect(() => {
    setPage(1);
  }, [searchQuery, evalFilter, certFilter, statusFilters, intakeFilter, groupFilter, refCommencementDate, pageSize]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedRows = useMemo(
    () => filteredRows.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filteredRows, safePage, pageSize]
  );

  // Edit modal navigation helper
  const editingIndex = editingCode ? filteredRows.findIndex((r) => r.code === editingCode) : -1;
  const editingRow = editingIndex >= 0 ? filteredRows[editingIndex] : null;
  const hasNextStudent = editingIndex >= 0 && editingIndex < filteredRows.length - 1;

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const hasActiveFilters =
    Boolean(searchQuery.trim()) ||
    evalFilter !== 'ALL' ||
    certFilter !== 'ALL' ||
    statusFilters.length > 0 ||
    intakeFilter !== 'ALL' ||
    groupFilter !== 'ALL' ||
    Boolean(refCommencementDate);

  const resetFilters = () => {
    setSearchQuery('');
    setEvalFilter('ALL');
    setCertFilter('ALL');
    setStatusFilters([]);
    setStatusSearch('');
    setIntakeFilter('ALL');
    setGroupFilter('ALL');
    setRefCommencementDate('');
  };

  const visibleColCount = 8 + (showComponentScores ? 4 : 0) + (showDates ? 2 : 0);

  // Handlers
  const handleSaveOne = async (record: EnglishQualificationRecord, goNext: boolean) => {
    const saved = await upsertEnglishQualification(record, auth.user?.email);
    setRecords((prev) => {
      const idx = prev.findIndex((r) => r.student_code === saved.student_code);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = saved;
        return next;
      }
      return [...prev, saved];
    });
    showToast(`Đã lưu chứng chỉ cho ${saved.student_code}.`);
    if (goNext && hasNextStudent) {
      setEditingCode(filteredRows[editingIndex + 1].code);
    }
  };

  const handleDeleteOne = async (studentCode: string) => {
    await deleteEnglishQualification(studentCode);
    setRecords((prev) => prev.filter((r) => r.student_code !== studentCode.toUpperCase()));
    showToast(`Đã xóa chứng chỉ của ${studentCode}.`);
  };

  const handleBatchImport = async (items: EnglishQualificationRecord[]) => {
    const res = await upsertEnglishQualificationsBatch(items, auth.user?.email);
    if (res.failed.length > 0) {
      throw new Error(res.failed[0].error);
    }
    const reloaded = await loadEnglishQualifications();
    setRecords(reloaded.records);
    showToast(`Đã lưu ${res.saved} bản ghi chứng chỉ tiếng Anh.`);
  };

  const handleExportExcel = () => {
    const wb = XLSX.utils.book_new();
    const sheet1 = filteredRows.map((r, idx) => ({
      STT: idx + 1,
      'Std.id vn': r.code,
      'Full name': r.student.full_name || '',
      'Std.id au': r.student.student_code_au || '',
      'Status SV': r.statusKey,
      Intake: r.intakeFmt,
      Khối: r.programGroup,
      Major: r.student.major_intake || '',
      'Loại bằng': r.record ? ENGLISH_CERT_MAP[r.record.certificate_type].label : '',
      Listening: r.record?.listening || '',
      Reading: r.record?.reading || '',
      Writing: r.record?.writing || '',
      Speaking: r.record?.speaking || '',
      Overall: r.record?.overall || '',
      'Ngày thi': r.record?.test_date ? formatDateVn(r.record.test_date) : '',
      'Hết hạn': r.record?.expiry_date ? formatDateVn(r.record.expiry_date) : '',
      'Số hiệu': r.record?.certificate_no || '',
      'Đánh giá chuẩn':
        r.evaluation.actionNote || QUAL_STATUS_META[r.evaluation.status].label,
      'Lưu ý xét chuyên ngành':
        r.evaluation.status === 'EXEMPT'
          ? 'Không ràng điều kiện'
          : r.evaluation.actionNote
            ? r.evaluation.actionNote
            : r.evaluation.status === 'MET'
              ? 'Đủ điều kiện'
              : '',
      'Chi tiết kiểm tra': r.evaluation.reasons.join(' | '),
      'Ghi chú': r.record?.notes || '',
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sheet1), 'English Qualification');

    const sheet2 = certBreakdown.map((c) => ({
      'Loại chứng chỉ': c.meta.label,
      'Tiêu chuẩn': c.meta.requirementText,
      'Tổng SV': c.total,
      'Đạt chuẩn': c.met,
      'Cần kiểm tra': c.conditional,
      'Chưa đạt': c.notMet,
      'Không ràng ĐK': c.exempt,
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sheet2), 'Thong ke');

    const tag = new Date().toISOString().slice(0, 10);
    XLSX.writeFile(wb, `English_Qualification_${tag}.xlsx`);
  };

  const showSkeleton = (isLoading || isDatasetLoading) && effectiveStudents.length === 0;

  return (
    <div className="space-y-5 pb-12">
      {/* Toast */}
      {toastMsg && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-[var(--radius-md)] bg-slate-900 text-white text-xs font-medium shadow-xl flex items-center gap-2">
          <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Header Banner */}
      <div className="bg-gradient-to-r from-white via-blue-50/60 to-cyan-50/35 border border-border-hairline rounded-[var(--radius-xl)] px-5 py-4.5 sm:px-6 sm:py-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-(--shadow-card)">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-ink-muted">
            <span>All of overall</span>
            <span aria-hidden="true">/</span>
            <span className="text-blue-700 font-medium">English qualification</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums font-semibold text-ink-secondary">
              {kpis.total.toLocaleString()} sinh viên
            </span>
          </div>
          <h1 className="text-2xl sm:text-[26px] font-bold tracking-tight text-ink-primary leading-tight">
            Quản lý &amp; đối chiếu chứng chỉ tiếng Anh
          </h1>
          <p className="text-xs sm:text-[13px] text-ink-secondary">
            Nhập điểm kỹ năng &amp; overall (IELTS, TOEFL iBT, TOEFL, Aptis, PEIC, PTE, VSTEP...) cho toàn bộ sinh viên — tự động kiểm tra đạt chuẩn và hạn hiệu lực.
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
            onClick={() => setStandardModalOpen(true)}
            className="h-9 px-3.5 rounded-[var(--radius-md)] border border-blue-200 bg-white hover:bg-blue-50 text-blue-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Award className="w-3.5 h-3.5" />
            <span>Bảng tiêu chuẩn</span>
          </button>
          <button
            type="button"
            onClick={downloadEnglishQualTemplate}
            className="h-9 px-3 rounded-[var(--radius-md)] border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Tải file mẫu</span>
          </button>
          <button
            type="button"
            onClick={() => setImportModalOpen(true)}
            className="h-9 px-3.5 rounded-[var(--radius-md)] bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-2xs whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Import Excel điểm</span>
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="h-9 px-3 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs font-medium text-ink-secondary hover:text-ink-primary hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap"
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
                Chưa khởi tạo bảng <span className="font-mono">english_qualifications</span> trong Supabase
              </p>
              <p className="mt-0.5 text-amber-800">
                Bấm nút bên cạnh để copy câu lệnh SQL migration và chạy 1 lần trong Supabase SQL Editor.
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

      {showSkeleton ? (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-24 bg-surface border border-border-hairline rounded-[var(--radius-xl)] animate-pulse" />
          ))}
        </div>
      ) : (
        <>
          {/* 6 Interactive KPI Cards */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            {([
              {
                key: 'ALL' as EvalFilter,
                label: 'Tổng sinh viên',
                value: kpis.total,
                sub: `${kpis.recorded} đã nhập (${kpis.total > 0 ? Math.round((kpis.recorded / kpis.total) * 100) : 0}%)`,
                color: '#1E293B',
                bg: '#F1F5F9',
                icon: <Users className="w-4 h-4" />,
              },
              {
                key: 'MET' as EvalFilter,
                label: 'Đạt chuẩn',
                value: kpis.met,
                sub: `${kpis.total > 0 ? Math.round((kpis.met / kpis.total) * 100) : 0}% toàn trường`,
                color: '#047857',
                bg: '#ECFDF5',
                icon: <CheckCircle2 className="w-4 h-4" />,
              },
              {
                key: 'CONDITIONAL' as EvalFilter,
                label: 'Cần kiểm tra',
                value: kpis.conditional,
                sub: 'Thiếu ngày thi / bằng khác',
                color: '#B45309',
                bg: '#FFFBEB',
                icon: <AlertTriangle className="w-4 h-4" />,
              },
              {
                key: 'NOT_MET' as EvalFilter,
                label: 'Chưa đạt / Update',
                value: kpis.notMet,
                sub: kpis.intakeCourseNeedUpdate > 0 ? `${kpis.intakeCourseNeedUpdate} Intake course cần update` : 'Điểm thấp / sai mốc ngày',
                color: '#BE123C',
                bg: '#FFF1F2',
                icon: <XCircle className="w-4 h-4" />,
              },
              {
                key: 'MISSING' as EvalFilter,
                label: 'Chưa nhập / Bổ sung',
                value: kpis.missing,
                sub: kpis.preUniNeedSupplement > 0 ? `Có nhóm Pre.Uni & B2` : 'Cần bổ sung hồ sơ điểm',
                color: '#475569',
                bg: '#F8FAFC',
                icon: <Award className="w-4 h-4" />,
              },
              {
                key: 'EXEMPT' as EvalFilter,
                label: 'Không ràng ĐK',
                value: kpis.exempt,
                sub: 'Chờ TN & Graduation',
                color: '#0F766E',
                bg: '#F0FDFA',
                icon: <ShieldCheck className="w-4 h-4" />,
              },
            ]).map((card) => {
              const active = evalFilter === card.key;
              return (
                <button
                  key={card.key}
                  type="button"
                  onClick={() => setEvalFilter((cur) => (cur === card.key ? 'ALL' : card.key))}
                  className={`text-left bg-surface border rounded-[var(--radius-xl)] p-3.5 flex flex-col justify-between transition-all shadow-(--shadow-card) ${
                    active ? 'border-blue-500 ring-1 ring-blue-300' : 'border-border-hairline hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="w-7.5 h-7.5 rounded-[9px] flex items-center justify-center shrink-0"
                      style={{ backgroundColor: card.bg, color: card.color }}
                    >
                      {card.icon}
                    </span>
                    <span className="text-[10.5px] font-medium text-ink-muted truncate">
                      {active ? 'Đang lọc' : 'Lọc'}
                    </span>
                  </div>
                  <div className="mt-2">
                    <div className="text-[11.5px] font-medium text-ink-secondary truncate">{card.label}</div>
                    <div
                      className="text-2xl font-bold font-mono tabular-nums mt-0.5 leading-none"
                      style={{ color: card.color }}
                    >
                      {card.value.toLocaleString()}
                    </div>
                  </div>
                  <div className="mt-1.5 text-[10.5px] text-ink-muted truncate">{card.sub}</div>
                </button>
              );
            })}
          </div>

          {/* Analytics Row */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            {/* Certificate breakdown */}
            <section className="xl:col-span-7 bg-surface border border-border-hairline rounded-[var(--radius-xl)] p-5 shadow-(--shadow-card)">
              <div className="flex flex-wrap items-start justify-between gap-2 mb-3.5">
                <div className="flex items-start gap-2.5">
                  <span className="w-8 h-8 rounded-[10px] bg-blue-50 text-blue-700 flex items-center justify-center shrink-0 mt-0.5">
                    <BarChart3 className="w-4 h-4" />
                  </span>
                  <div>
                    <h2 className="text-[15px] font-semibold text-ink-primary">
                      Phân bố theo loại chứng chỉ
                    </h2>
                    <p className="text-xs text-ink-muted mt-0.5">
                      Chạm vào từng loại bằng để lọc danh sách sinh viên
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-3 text-[11px] text-ink-secondary">
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600" />
                    Đạt
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-sm bg-amber-500" />
                    Kiểm tra
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-sm bg-rose-600" />
                    Chưa đạt
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                {certBreakdown.map(({ meta, total, met, conditional, notMet }) => {
                  const active = certFilter === meta.key;
                  return (
                    <button
                      key={meta.key}
                      type="button"
                      onClick={() => setCertFilter((cur) => (cur === meta.key ? 'ALL' : meta.key))}
                      className={`w-full text-left px-3 py-1.5 rounded-[var(--radius-md)] border transition-colors ${
                        active ? 'bg-blue-50/70 border-blue-200' : 'border-transparent hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs mb-1">
                        <span className="flex items-center gap-2 min-w-0">
                          <span className="font-semibold text-ink-primary w-[74px] shrink-0">
                            {meta.shortLabel}
                          </span>
                          <span className="text-[11px] text-ink-muted truncate hidden sm:inline">
                            {meta.requirementText}
                          </span>
                        </span>
                        <span className="font-mono tabular-nums text-[11.5px] font-bold text-ink-primary shrink-0">
                          {total} SV
                        </span>
                      </div>
                      <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden">
                        {total > 0 && (
                          <div
                            className="h-full flex gap-[1px] rounded-full overflow-hidden"
                            style={{ width: `${Math.max((total / maxCertTotal) * 100, 4)}%` }}
                          >
                            {met > 0 && (
                              <div
                                className="bg-emerald-600"
                                style={{ width: `${(met / total) * 100}%` }}
                              />
                            )}
                            {conditional > 0 && (
                              <div
                                className="bg-amber-500"
                                style={{ width: `${(conditional / total) * 100}%` }}
                              />
                            )}
                            {notMet > 0 && (
                              <div
                                className="bg-rose-600"
                                style={{ width: `${(notMet / total) * 100}%` }}
                              />
                            )}
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Status Readiness */}
            <section className="xl:col-span-5 bg-surface border border-border-hairline rounded-[var(--radius-xl)] p-5 shadow-(--shadow-card)">
              <div className="mb-3.5">
                <h2 className="text-[15px] font-semibold text-ink-primary">
                  Tiến độ theo trạng thái sinh viên
                </h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  Ưu tiên theo dõi nhóm Waiting for B2 và các trạng thái đang học
                </p>
              </div>
              <div className="divide-y divide-slate-100">
                {statusReadiness.map((s) => {
                  const active = statusFilterSet.has(s.status);
                  const isExempt = s.policy === 'EXEMPT';
                  const pctDone = s.total > 0 ? Math.round(((isExempt ? s.total : s.met) / s.total) * 100) : 0;
                  return (
                    <button
                      key={s.status}
                      type="button"
                      onClick={() => toggleStatusFilter(s.status)}
                      className={`w-full text-left py-2.5 px-2 -mx-2 rounded-[var(--radius-md)] transition-colors ${
                        active ? 'bg-blue-50/70 ring-1 ring-blue-200/80' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-ink-primary truncate inline-flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            readOnly
                            checked={active}
                            tabIndex={-1}
                            aria-hidden="true"
                            className="w-3.5 h-3.5 rounded-[3px] accent-blue-700 pointer-events-none shrink-0"
                          />
                          <span className="truncate">{s.status}</span>
                        </span>
                        <span className="font-mono tabular-nums text-[11px] text-ink-secondary shrink-0">
                          {isExempt ? (
                            <span className="text-teal-700 font-semibold">Không ràng ĐK</span>
                          ) : (
                            <>
                              <strong className="text-emerald-700">{s.met}</strong> / {s.total} đạt ({pctDone}%)
                            </>
                          )}
                        </span>
                      </div>
                      {!isExempt && (
                        <div className="mt-1.5 flex items-center gap-2 pl-5">
                          <div className="flex-1 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className="h-full bg-emerald-600 rounded-full"
                              style={{ width: `${pctDone}%` }}
                            />
                          </div>
                          <span className="text-[10.5px] font-mono tabular-nums text-ink-muted shrink-0">
                            {s.notMet > 0 && (
                              <span className="text-rose-600 mr-1.5">
                                {s.policy === 'INTAKE_COURSE' ? 'Cần update' : 'Chưa đạt'}: {s.notMet}
                              </span>
                            )}
                            Chưa nhập: {s.missing}
                          </span>
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </section>
          </div>

          {/* Major-entry Readiness Alert Strip */}
          {(kpis.intakeCourseNeedUpdate > 0 ||
            kpis.intakeCourseMissing > 0 ||
            kpis.preUniNeedSupplement > 0) && (
            <div className="bg-gradient-to-r from-rose-50/85 via-amber-50/70 to-white border border-amber-200/90 rounded-[var(--radius-xl)] px-4 py-3 flex flex-wrap items-center justify-between gap-2.5 text-xs">
              <div className="flex items-center gap-2 text-ink-primary font-semibold">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>Cần rà soát điều kiện vào chuyên ngành:</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {kpis.intakeCourseNeedUpdate > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setStatusFilters(intakeCourseStatuses);
                      setEvalFilter('NOT_MET');
                    }}
                    className="h-7.5 px-2.5 rounded-[var(--radius-md)] border border-rose-200 bg-white hover:bg-rose-50 text-rose-700 font-semibold inline-flex items-center gap-1.5 transition-colors"
                  >
                    <span className="font-mono tabular-nums">{kpis.intakeCourseNeedUpdate}</span>
                    <span>Intake course cần update mức đạt</span>
                  </button>
                )}
                {kpis.intakeCourseMissing > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setStatusFilters(intakeCourseStatuses);
                      setEvalFilter('MISSING');
                    }}
                    className="h-7.5 px-2.5 rounded-[var(--radius-md)] border border-rose-200 bg-white hover:bg-rose-50 text-rose-700 font-medium inline-flex items-center gap-1.5 transition-colors"
                  >
                    <span className="font-mono tabular-nums">{kpis.intakeCourseMissing}</span>
                    <span>Intake course chưa có bằng</span>
                  </button>
                )}
                {kpis.preUniNeedSupplement > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setStatusFilters(preUniB2Statuses);
                      setEvalFilter('NEED_ACTION');
                    }}
                    className="h-7.5 px-2.5 rounded-[var(--radius-md)] border border-amber-300 bg-white hover:bg-amber-50 text-amber-800 font-semibold inline-flex items-center gap-1.5 transition-colors"
                  >
                    <span className="font-mono tabular-nums">{kpis.preUniNeedSupplement}</span>
                    <span>Pre.Uni / Waiting for B2 cần bổ sung</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Main Full-Student Roster Table */}
          <section className="bg-surface border border-border-hairline rounded-[var(--radius-xl)] overflow-hidden shadow-(--shadow-card)">
            {/* Filter bar */}
            <div className="px-5 py-4 border-b border-border-hairline bg-slate-50/50 space-y-3">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
                <div>
                  <h2 className="text-[15px] font-semibold text-ink-primary">
                    Danh sách toàn bộ sinh viên ({filteredRows.length.toLocaleString()} / {enrichedRows.length.toLocaleString()})
                  </h2>
                  <p className="text-xs text-ink-muted mt-0.5">
                    Bấm vào dòng hoặc nút <strong>Nhập / Sửa</strong> để cập nhật điểm L/R/W/S, Overall và ngày thi.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto">
                  <button
                    type="button"
                    onClick={() => setShowComponentScores((v) => !v)}
                    aria-pressed={showComponentScores}
                    className={`h-8.5 px-2.5 rounded-[var(--radius-md)] border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                      showComponentScores
                        ? 'border-blue-200 bg-blue-50 text-blue-700'
                        : 'border-border-hairline bg-white text-ink-secondary hover:text-ink-primary hover:bg-slate-50'
                    }`}
                    title="Ẩn/hiện 4 cột điểm thành phần L / R / W / S"
                  >
                    {showComponentScores ? (
                      <Eye className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <EyeOff className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>Điểm L/R/W/S</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowDates((v) => !v)}
                    aria-pressed={showDates}
                    className={`h-8.5 px-2.5 rounded-[var(--radius-md)] border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                      showDates
                        ? 'border-blue-200 bg-blue-50 text-blue-700'
                        : 'border-border-hairline bg-white text-ink-secondary hover:text-ink-primary hover:bg-slate-50'
                    }`}
                    title="Ẩn/hiện 2 cột Ngày thi & Hết hạn"
                  >
                    {showDates ? (
                      <Eye className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <EyeOff className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>Ngày thi &amp; Hết hạn</span>
                  </button>

                  <label className="inline-flex items-center gap-2 text-xs text-ink-secondary pl-1">
                    <span className="whitespace-nowrap font-medium">Kiểm tra hạn đến ngày:</span>
                    <input
                      type="date"
                      value={refCommencementDate}
                      onChange={(e) => setRefCommencementDate(e.target.value)}
                      title="Ngày bắt đầu chuyên ngành dùng để kiểm tra hạn chứng chỉ toàn danh sách"
                      className="h-8.5 px-2.5 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs font-mono text-ink-primary focus:outline-none focus:border-blue-500"
                    />
                  </label>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[200px] max-w-[300px]">
                  <Search className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Tìm tên, MSSV, ID AU, số bằng..."
                    className="w-full h-8.5 pl-8 pr-7 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs focus:outline-none focus:border-blue-500"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink-primary"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <select
                  value={evalFilter}
                  onChange={(e) => setEvalFilter(e.target.value as EvalFilter)}
                  aria-label="Lọc kết quả đánh giá"
                  className="h-8.5 px-2.5 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs text-ink-primary"
                >
                  <option value="ALL">Tất cả kết quả</option>
                  <option value="NEED_ACTION">Cần xử lý ({kpis.needAction})</option>
                  <option value="HAS_CERT">Đã nhập bằng ({kpis.recorded})</option>
                  <option value="MET">Đạt chuẩn ({kpis.met})</option>
                  <option value="CONDITIONAL">Cần kiểm tra ({kpis.conditional})</option>
                  <option value="NOT_MET">Chưa đạt / Cần update ({kpis.notMet})</option>
                  <option value="MISSING">Chưa nhập / Cần bổ sung ({kpis.missing})</option>
                  <option value="EXEMPT">Không ràng ĐK ({kpis.exempt})</option>
                </select>

                <select
                  value={certFilter}
                  onChange={(e) => setCertFilter(e.target.value as EnglishCertType | 'ALL')}
                  aria-label="Lọc loại bằng"
                  className="h-8.5 px-2.5 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs text-ink-primary"
                >
                  <option value="ALL">Tất cả loại bằng</option>
                  {ENGLISH_CERT_TYPES.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.label}
                    </option>
                  ))}
                </select>

                {/* Multi-select Status SV with square checkboxes */}
                <div className="relative" ref={statusDropdownRef}>
                  <button
                    type="button"
                    onClick={() => setStatusDropdownOpen((o) => !o)}
                    aria-expanded={statusDropdownOpen}
                    aria-haspopup="listbox"
                    className={`h-8.5 px-2.5 rounded-[var(--radius-md)] border text-xs inline-flex items-center gap-1.5 whitespace-nowrap max-w-[230px] transition-colors ${
                      statusFilters.length > 0
                        ? 'border-blue-300 bg-blue-50 text-blue-800 font-semibold'
                        : 'border-border-hairline bg-white text-ink-primary hover:bg-slate-50'
                    }`}
                  >
                    <span className="truncate">
                      {statusFilters.length === 0
                        ? 'Tất cả Status SV'
                        : statusFilters.length === 1
                          ? statusFilters[0]
                          : `Status SV (${statusFilters.length} đã chọn)`}
                    </span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 shrink-0 opacity-70 transition-transform ${
                        statusDropdownOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {statusDropdownOpen && (
                    <div
                      role="listbox"
                      aria-multiselectable="true"
                      className="absolute left-0 mt-1.5 w-[310px] rounded-[var(--radius-lg)] border border-border-hairline bg-white shadow-xl z-40 overflow-hidden"
                    >
                      <div className="p-2 border-b border-border-hairline space-y-2 bg-slate-50/70">
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={statusSearch}
                            onChange={(e) => setStatusSearch(e.target.value)}
                            placeholder="Tìm trạng thái sinh viên..."
                            className="w-full h-8 pl-8 pr-2.5 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs focus:outline-none focus:border-blue-500"
                          />
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                          <button
                            type="button"
                            onClick={() =>
                              setStatusFilters([...intakeCourseStatuses, ...preUniB2Statuses])
                            }
                            className="font-semibold text-blue-700 hover:underline"
                          >
                            Nhóm xét chuyên ngành
                          </button>
                          <div className="flex items-center gap-2.5">
                            <button
                              type="button"
                              onClick={() => setStatusFilters(statusOptions.map((s) => s.status))}
                              className="text-ink-secondary hover:text-ink-primary font-medium"
                            >
                              Chọn tất cả
                            </button>
                            <button
                              type="button"
                              onClick={() => setStatusFilters([])}
                              className="text-rose-600 hover:underline font-medium"
                            >
                              Bỏ chọn
                            </button>
                          </div>
                        </div>
                      </div>

                      <div className="max-h-[260px] overflow-y-auto divide-y divide-slate-100">
                        {filteredStatusOptions.length === 0 ? (
                          <div className="py-5 text-center text-xs text-ink-muted">
                            Không tìm thấy trạng thái phù hợp.
                          </div>
                        ) : (
                          filteredStatusOptions.map((opt) => {
                            const checked = statusFilterSet.has(opt.status);
                            const pol = classifyStudentEnglishPolicy(opt.status);
                            return (
                              <label
                                key={opt.status}
                                className={`flex items-center justify-between gap-2.5 px-3 py-2 text-xs cursor-pointer transition-colors ${
                                  checked ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                                }`}
                              >
                                <span className="flex items-center gap-2 min-w-0">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => toggleStatusFilter(opt.status)}
                                    className="w-3.5 h-3.5 rounded-[3px] border-slate-300 accent-blue-700 shrink-0 cursor-pointer"
                                  />
                                  <span className="truncate font-medium text-ink-primary">
                                    {opt.status}
                                  </span>
                                </span>
                                <span className="flex items-center gap-1.5 shrink-0">
                                  {pol === 'EXEMPT' && (
                                    <span className="text-[10px] font-medium text-teal-700">
                                      Miễn ĐK
                                    </span>
                                  )}
                                  <span className="text-[11px] font-mono tabular-nums text-ink-muted">
                                    {opt.count}
                                  </span>
                                </span>
                              </label>
                            );
                          })
                        )}
                      </div>
                    </div>
                  )}
                </div>

                <select
                  value={intakeFilter}
                  onChange={(e) => setIntakeFilter(e.target.value)}
                  aria-label="Lọc Intake"
                  className="h-8.5 px-2.5 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs text-ink-primary"
                >
                  <option value="ALL">Tất cả Intake</option>
                  {intakeOptions.map((i) => (
                    <option key={i.intake} value={i.intake}>
                      {i.intake} ({i.count})
                    </option>
                  ))}
                </select>

                <select
                  value={groupFilter}
                  onChange={(e) =>
                    setGroupFilter(e.target.value as 'ALL' | 'GC' | 'BUS' | 'MCMN' | 'CS')
                  }
                  aria-label="Lọc khối ngành"
                  className="h-8.5 px-2.5 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs text-ink-primary"
                >
                  <option value="ALL">Tất cả khối</option>
                  <option value="GC">GC</option>
                  <option value="BUS">BUS</option>
                  <option value="MCMN">MCMN</option>
                  <option value="CS">CS</option>
                </select>

                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="h-8.5 px-2.5 text-xs font-medium text-rose-600 hover:underline whitespace-nowrap"
                  >
                    Xóa lọc
                  </button>
                )}
              </div>
            </div>

            {/* Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-border-hairline text-ink-secondary">
                    <th className="px-3.5 py-2.5 text-left font-semibold whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => toggleSort('code')}
                        className="inline-flex items-center gap-1 hover:text-ink-primary"
                      >
                        MSSV VN <ArrowUpDown className="w-3 h-3 opacity-60" />
                      </button>
                    </th>
                    <th className="px-3 py-2.5 text-left font-semibold min-w-[170px]">
                      <button
                        type="button"
                        onClick={() => toggleSort('name')}
                        className="inline-flex items-center gap-1 hover:text-ink-primary"
                      >
                        Họ tên <ArrowUpDown className="w-3 h-3 opacity-60" />
                      </button>
                    </th>
                    <th className="px-2.5 py-2.5 text-left font-semibold whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => toggleSort('status')}
                        className="inline-flex items-center gap-1 hover:text-ink-primary"
                      >
                        Status SV <ArrowUpDown className="w-3 h-3 opacity-60" />
                      </button>
                    </th>
                    <th className="px-2.5 py-2.5 text-left font-semibold whitespace-nowrap">Intake</th>
                    <th className="px-2.5 py-2.5 text-left font-semibold whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => toggleSort('cert')}
                        className="inline-flex items-center gap-1 hover:text-ink-primary"
                      >
                        Loại bằng <ArrowUpDown className="w-3 h-3 opacity-60" />
                      </button>
                    </th>
                    {showComponentScores && (
                      <>
                        <th className="px-2 py-2.5 text-center font-semibold w-[46px]">L</th>
                        <th className="px-2 py-2.5 text-center font-semibold w-[46px]">R</th>
                        <th className="px-2 py-2.5 text-center font-semibold w-[46px]">W</th>
                        <th className="px-2 py-2.5 text-center font-semibold w-[46px]">S</th>
                      </>
                    )}
                    <th className="px-2.5 py-2.5 text-center font-bold bg-blue-50/50 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => toggleSort('overall')}
                        className="inline-flex items-center gap-1 hover:text-blue-800"
                      >
                        Overall <ArrowUpDown className="w-3 h-3 opacity-60" />
                      </button>
                    </th>
                    {showDates && (
                      <>
                        <th className="px-2.5 py-2.5 text-left font-semibold whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => toggleSort('test_date')}
                            className="inline-flex items-center gap-1 hover:text-ink-primary"
                          >
                            Ngày thi <ArrowUpDown className="w-3 h-3 opacity-60" />
                          </button>
                        </th>
                        <th className="px-2.5 py-2.5 text-left font-semibold whitespace-nowrap">Hết hạn</th>
                      </>
                    )}
                    <th className="px-3 py-2.5 text-left font-semibold min-w-[165px]">
                      <button
                        type="button"
                        onClick={() => toggleSort('eval')}
                        className="inline-flex items-center gap-1 hover:text-ink-primary"
                      >
                        Đánh giá chuẩn <ArrowUpDown className="w-3 h-3 opacity-60" />
                      </button>
                    </th>
                    <th className="px-3.5 py-2.5 text-right font-semibold whitespace-nowrap">Nhập</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pagedRows.length === 0 ? (
                    <tr>
                      <td colSpan={visibleColCount} className="py-12 text-center text-xs text-ink-muted">
                        Không có sinh viên nào khớp bộ lọc hiện tại.
                      </td>
                    </tr>
                  ) : (
                    pagedRows.map((row) => {
                      const rec = row.record;
                      const certMeta = rec ? ENGLISH_CERT_MAP[rec.certificate_type] : null;
                      const stMeta = QUAL_STATUS_META[row.evaluation.status];
                      return (
                        <tr
                          key={row.code}
                          onClick={() => hasTable && setEditingCode(row.code)}
                          className={`transition-colors ${
                            hasTable ? 'cursor-pointer hover:bg-blue-50/35' : ''
                          }`}
                        >
                          <td className="px-3.5 py-2 font-mono font-semibold text-ink-primary whitespace-nowrap">
                            {row.code}
                          </td>
                          <td className="px-3 py-2">
                            <div className="font-medium text-ink-primary truncate max-w-[200px]">
                              {row.student.full_name || '—'}
                            </div>
                            <div className="text-[10.5px] text-ink-muted truncate max-w-[200px]">
                              {row.programGroup}
                              {row.student.major_intake ? ` · ${row.student.major_intake}` : ''}
                            </div>
                          </td>
                          <td className="px-2.5 py-2 text-[11px] text-ink-secondary whitespace-nowrap">
                            {row.statusKey}
                          </td>
                          <td className="px-2.5 py-2 font-mono text-[11px] text-ink-secondary whitespace-nowrap">
                            {row.intakeFmt || '—'}
                          </td>
                          <td className="px-2.5 py-2 whitespace-nowrap">
                            {certMeta ? (
                              <span
                                className="text-[11px] font-bold"
                                style={{ color: certMeta.textColor }}
                              >
                                {certMeta.shortLabel}
                              </span>
                            ) : (
                              <span className="text-slate-300">—</span>
                            )}
                          </td>
                          {showComponentScores && (
                            <>
                              <td className="px-2 py-2 text-center font-mono tabular-nums text-ink-secondary">
                                {rec?.listening || '—'}
                              </td>
                              <td className="px-2 py-2 text-center font-mono tabular-nums text-ink-secondary">
                                {rec?.reading || '—'}
                              </td>
                              <td className="px-2 py-2 text-center font-mono tabular-nums text-ink-secondary">
                                {rec?.writing || '—'}
                              </td>
                              <td className="px-2 py-2 text-center font-mono tabular-nums text-ink-secondary">
                                {rec?.speaking || '—'}
                              </td>
                            </>
                          )}
                          <td className="px-2.5 py-2 text-center font-mono tabular-nums font-bold text-ink-primary bg-blue-50/30 whitespace-nowrap">
                            {rec?.overall || <span className="text-slate-300 font-normal">—</span>}
                          </td>
                          {showDates && (
                            <>
                              <td className="px-2.5 py-2 font-mono text-[11px] text-ink-secondary whitespace-nowrap">
                                {rec?.test_date ? formatDateVn(rec.test_date) : '—'}
                              </td>
                              <td className="px-2.5 py-2 font-mono text-[11px] text-ink-secondary whitespace-nowrap">
                                {rec?.expiry_date ? formatDateVn(rec.expiry_date) : '—'}
                              </td>
                            </>
                          )}
                          <td className="px-3 py-2" title={row.evaluation.reasons.join(' | ')}>
                            <div
                              className="inline-flex items-center gap-1 text-[11px] font-semibold whitespace-nowrap"
                              style={{
                                color:
                                  row.evaluation.status === 'MISSING' && row.evaluation.actionNote
                                    ? row.policy === 'INTAKE_COURSE'
                                      ? '#BE123C'
                                      : '#B45309'
                                    : stMeta.color,
                              }}
                            >
                              {row.evaluation.status === 'MET' ? (
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              ) : row.evaluation.status === 'EXEMPT' ? (
                                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                              ) : row.evaluation.status === 'NOT_MET' ? (
                                <XCircle className="w-3.5 h-3.5 shrink-0" />
                              ) : row.evaluation.status === 'CONDITIONAL' ||
                                row.evaluation.actionNote ? (
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              ) : null}
                              <span>{row.evaluation.actionNote || stMeta.label}</span>
                            </div>
                            {row.evaluation.status !== 'MET' &&
                              row.evaluation.status !== 'EXEMPT' &&
                              (row.evaluation.status !== 'MISSING' || row.evaluation.actionNote) && (
                                <div className="text-[10px] text-ink-muted truncate max-w-[210px]">
                                  {row.evaluation.reasons[0]}
                                </div>
                              )}
                          </td>
                          <td className="px-3.5 py-2 text-right whitespace-nowrap">
                            <button
                              type="button"
                              disabled={!hasTable}
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditingCode(row.code);
                              }}
                              className="h-7 px-2.5 rounded-[var(--radius-sm)] border border-border-hairline bg-white hover:border-blue-300 hover:bg-blue-50 text-blue-700 text-[11px] font-medium inline-flex items-center gap-1 disabled:opacity-40"
                            >
                              <Pencil className="w-3 h-3" />
                              <span>{rec ? 'Sửa' : 'Nhập'}</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
            <div className="px-5 py-3 border-t border-border-hairline bg-slate-50/50 flex flex-wrap items-center justify-between gap-3 text-xs text-ink-secondary">
              <div className="flex items-center gap-2">
                <span>
                  Trang <strong className="font-mono text-ink-primary">{safePage}</strong> /{' '}
                  <strong className="font-mono">{totalPages}</strong> · Hiển thị{' '}
                  <strong className="font-mono">{pagedRows.length}</strong> /{' '}
                  <strong className="font-mono">{filteredRows.length}</strong> SV
                </span>
                <select
                  value={pageSize}
                  onChange={(e) => setPageSize(Number(e.target.value))}
                  aria-label="Số dòng mỗi trang"
                  className="h-7.5 px-2 rounded border border-border-hairline bg-white text-[11px] font-mono"
                >
                  <option value={50}>50 / trang</option>
                  <option value={100}>100 / trang</option>
                  <option value={200}>200 / trang</option>
                </select>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="h-8 px-2.5 rounded-[var(--radius-md)] border border-border-hairline bg-white hover:bg-slate-50 disabled:opacity-40 inline-flex items-center gap-1"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Trước</span>
                </button>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="h-8 px-2.5 rounded-[var(--radius-md)] border border-border-hairline bg-white hover:bg-slate-50 disabled:opacity-40 inline-flex items-center gap-1"
                >
                  <span>Sau</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </section>
        </>
      )}

      {/* Modals */}
      <EnglishQualSqlModal isOpen={sqlModalOpen} onClose={() => setSqlModalOpen(false)} />
      <EnglishQualStandardModal
        isOpen={standardModalOpen}
        onClose={() => setStandardModalOpen(false)}
      />
      <EnglishQualImportModal
        isOpen={importModalOpen}
        students={effectiveStudents}
        referenceCommencementDate={refCommencementDate || undefined}
        hasTable={hasTable}
        onClose={() => setImportModalOpen(false)}
        onImport={handleBatchImport}
      />
      <EnglishQualEditModal
        isOpen={Boolean(editingRow)}
        student={editingRow?.student ?? null}
        existing={editingRow?.record ?? null}
        referenceCommencementDate={refCommencementDate || undefined}
        hasNextStudent={hasNextStudent}
        onClose={() => setEditingCode(null)}
        onSave={handleSaveOne}
        onDelete={handleDeleteOne}
      />
    </div>
  );
};
