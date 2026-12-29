import React, { useCallback, useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertTriangle,
  ArrowUpDown,
  Award,
  BarChart3,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Database,
  Download,
  FileSpreadsheet,
  Pencil,
  RefreshCw,
  Search,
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

type EvalFilter = 'ALL' | 'HAS_CERT' | QualEvalStatus;
type SortKey = 'code' | 'name' | 'status' | 'cert' | 'overall' | 'test_date' | 'eval';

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
  CONDITIONAL: 2,
  MISSING: 3,
  MET: 4,
};

interface EnrichedRow {
  student: Student;
  code: string;
  intakeFmt: string;
  statusKey: string;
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
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [intakeFilter, setIntakeFilter] = useState<string>('ALL');
  const [groupFilter, setGroupFilter] = useState<'ALL' | 'GC' | 'BUS' | 'MCMN' | 'CS'>('ALL');
  const [refCommencementDate, setRefCommencementDate] = useState<string>('');
  const [sortKey, setSortKey] = useState<SortKey>('code');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);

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
      const evaluation = evaluateEnglishQualification(record, refCommencementDate || null);
      const intakeFmt = formatStudentIntakeMmmYy(s.intake_course);
      const statusKey = String(s.status || '').trim() || '(Trống)';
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
        ]
          .filter(Boolean)
          .join(' ')
      );
      list.push({
        student: s,
        code,
        intakeFmt,
        statusKey,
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
    for (const r of enrichedRows) {
      if (r.evaluation.status === 'MET') met += 1;
      else if (r.evaluation.status === 'CONDITIONAL') conditional += 1;
      else if (r.evaluation.status === 'NOT_MET') notMet += 1;
      else missing += 1;
    }
    const total = enrichedRows.length;
    const recorded = total - missing;
    return { total, recorded, met, conditional, notMet, missing };
  }, [enrichedRows]);

  // Certificate type distribution breakdown
  const certBreakdown = useMemo(() => {
    return ENGLISH_CERT_TYPES.map((meta) => {
      let met = 0;
      let conditional = 0;
      let notMet = 0;
      for (const r of enrichedRows) {
        if (r.record?.certificate_type !== meta.key) continue;
        if (r.evaluation.status === 'MET') met += 1;
        else if (r.evaluation.status === 'CONDITIONAL') conditional += 1;
        else notMet += 1;
      }
      const total = met + conditional + notMet;
      return { meta, total, met, conditional, notMet };
    }).filter((x) => x.total > 0 || x.meta.key !== 'OTHER');
  }, [enrichedRows]);

  const maxCertTotal = Math.max(...certBreakdown.map((c) => c.total), 1);

  // Top student statuses readiness summary (highlights Waiting for B2)
  const statusReadiness = useMemo(() => {
    const map = new Map<string, { total: number; met: number; missing: number; notMet: number }>();
    for (const r of enrichedRows) {
      const cur = map.get(r.statusKey) ?? { total: 0, met: 0, missing: 0, notMet: 0 };
      cur.total += 1;
      if (r.evaluation.status === 'MET') cur.met += 1;
      else if (r.evaluation.status === 'MISSING') cur.missing += 1;
      else if (r.evaluation.status === 'NOT_MET') cur.notMet += 1;
      map.set(r.statusKey, cur);
    }
    return Array.from(map.entries())
      .map(([status, stats]) => ({ status, ...stats }))
      .sort((a, b) => {
        const wa = a.status.toLowerCase().includes('waiting for b2') ? 0 : 1;
        const wb = b.status.toLowerCase().includes('waiting for b2') ? 0 : 1;
        if (wa !== wb) return wa - wb;
        return b.total - a.total;
      })
      .slice(0, 6);
  }, [enrichedRows]);

  // Filtered & sorted rows
  const filteredRows = useMemo(() => {
    const q = normalizeText(searchQuery);
    const terms = q ? q.split(/\s+/).filter(Boolean) : [];

    const out = enrichedRows.filter((r) => {
      if (evalFilter === 'HAS_CERT' && !r.record) return false;
      if (evalFilter !== 'ALL' && evalFilter !== 'HAS_CERT' && r.evaluation.status !== evalFilter)
        return false;
      if (certFilter !== 'ALL' && r.record?.certificate_type !== certFilter) return false;
      if (statusFilter !== 'ALL' && r.statusKey !== statusFilter) return false;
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
    statusFilter,
    intakeFilter,
    groupFilter,
    sortKey,
    sortDir,
  ]);

  useEffect(() => {
    setPage(1);
  }, [searchQuery, evalFilter, certFilter, statusFilter, intakeFilter, groupFilter, refCommencementDate, pageSize]);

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
    statusFilter !== 'ALL' ||
    intakeFilter !== 'ALL' ||
    groupFilter !== 'ALL' ||
    Boolean(refCommencementDate);

  const resetFilters = () => {
    setSearchQuery('');
    setEvalFilter('ALL');
    setCertFilter('ALL');
    setStatusFilter('ALL');
    setIntakeFilter('ALL');
    setGroupFilter('ALL');
    setRefCommencementDate('');
  };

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
      'Đánh giá chuẩn': QUAL_STATUS_META[r.evaluation.status].label,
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
          {/* 5 Interactive KPI Cards */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3.5">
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
                label: 'Chưa đạt / Hết hạn',
                value: kpis.notMet,
                sub: 'Điểm thấp / sai mốc ngày',
                color: '#BE123C',
                bg: '#FFF1F2',
                icon: <XCircle className="w-4 h-4" />,
              },
              {
                key: 'MISSING' as EvalFilter,
                label: 'Chưa nhập bằng',
                value: kpis.missing,
                sub: 'Cần bổ sung hồ sơ điểm',
                color: '#475569',
                bg: '#F8FAFC',
                icon: <Award className="w-4 h-4" />,
              },
            ]).map((card) => {
              const active = evalFilter === card.key;
              return (
                <button
                  key={card.key}
                  type="button"
                  onClick={() => setEvalFilter((cur) => (cur === card.key ? 'ALL' : card.key))}
                  className={`text-left bg-surface border rounded-[var(--radius-xl)] p-4 flex flex-col justify-between transition-all shadow-(--shadow-card) ${
                    active ? 'border-blue-500 ring-1 ring-blue-300' : 'border-border-hairline hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="w-8 h-8 rounded-[10px] flex items-center justify-center shrink-0"
                      style={{ backgroundColor: card.bg, color: card.color }}
                    >
                      {card.icon}
                    </span>
                    <span className="text-[11px] font-medium text-ink-muted truncate">
                      {active ? 'Đang lọc' : 'Lọc nhanh'}
                    </span>
                  </div>
                  <div className="mt-2.5">
                    <div className="text-xs font-medium text-ink-secondary">{card.label}</div>
                    <div
                      className="text-2xl font-bold font-mono tabular-nums mt-0.5 leading-none"
                      style={{ color: card.color }}
                    >
                      {card.value.toLocaleString()}
                    </div>
                  </div>
                  <div className="mt-2 text-[11px] text-ink-muted truncate">{card.sub}</div>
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
                  const active = statusFilter === s.status;
                  const pctMet = s.total > 0 ? Math.round((s.met / s.total) * 100) : 0;
                  return (
                    <button
                      key={s.status}
                      type="button"
                      onClick={() => setStatusFilter((cur) => (cur === s.status ? 'ALL' : s.status))}
                      className={`w-full text-left py-2.5 px-2 -mx-2 rounded-[var(--radius-md)] transition-colors ${
                        active ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-ink-primary truncate">{s.status}</span>
                        <span className="font-mono tabular-nums text-[11px] text-ink-secondary shrink-0">
                          <strong className="text-emerald-700">{s.met}</strong> / {s.total} đạt ({pctMet}%)
                        </span>
                      </div>
                      <div className="mt-1.5 flex items-center gap-2">
                        <div className="flex-1 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className="h-full bg-emerald-600 rounded-full"
                            style={{ width: `${pctMet}%` }}
                          />
                        </div>
                        <span className="text-[10.5px] font-mono tabular-nums text-ink-muted shrink-0">
                          Chưa nhập: {s.missing}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          </div>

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

                <label className="inline-flex items-center gap-2 text-xs text-ink-secondary self-start lg:self-auto">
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
                  <option value="HAS_CERT">Đã nhập bằng ({kpis.recorded})</option>
                  <option value="MET">Đạt chuẩn ({kpis.met})</option>
                  <option value="CONDITIONAL">Cần kiểm tra ({kpis.conditional})</option>
                  <option value="NOT_MET">Chưa đạt / Hết hạn ({kpis.notMet})</option>
                  <option value="MISSING">Chưa nhập ({kpis.missing})</option>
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

                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  aria-label="Lọc trạng thái SV"
                  className="h-8.5 px-2.5 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs text-ink-primary max-w-[200px]"
                >
                  <option value="ALL">Tất cả Status SV</option>
                  {statusOptions.map((s) => (
                    <option key={s.status} value={s.status}>
                      {s.status} ({s.count})
                    </option>
                  ))}
                </select>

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
                    <th className="px-2 py-2.5 text-center font-semibold w-[46px]">L</th>
                    <th className="px-2 py-2.5 text-center font-semibold w-[46px]">R</th>
                    <th className="px-2 py-2.5 text-center font-semibold w-[46px]">W</th>
                    <th className="px-2 py-2.5 text-center font-semibold w-[46px]">S</th>
                    <th className="px-2.5 py-2.5 text-center font-bold bg-blue-50/50 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => toggleSort('overall')}
                        className="inline-flex items-center gap-1 hover:text-blue-800"
                      >
                        Overall <ArrowUpDown className="w-3 h-3 opacity-60" />
                      </button>
                    </th>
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
                    <th className="px-3 py-2.5 text-left font-semibold min-w-[140px]">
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
                      <td colSpan={14} className="py-12 text-center text-xs text-ink-muted">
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
                          <td className="px-2.5 py-2 text-center font-mono tabular-nums font-bold text-ink-primary bg-blue-50/30 whitespace-nowrap">
                            {rec?.overall || <span className="text-slate-300 font-normal">—</span>}
                          </td>
                          <td className="px-2.5 py-2 font-mono text-[11px] text-ink-secondary whitespace-nowrap">
                            {rec?.test_date ? formatDateVn(rec.test_date) : '—'}
                          </td>
                          <td className="px-2.5 py-2 font-mono text-[11px] text-ink-secondary whitespace-nowrap">
                            {rec?.expiry_date ? formatDateVn(rec.expiry_date) : '—'}
                          </td>
                          <td className="px-3 py-2" title={row.evaluation.reasons.join(' | ')}>
                            <div
                              className="inline-flex items-center gap-1 text-[11px] font-semibold whitespace-nowrap"
                              style={{ color: stMeta.color }}
                            >
                              {row.evaluation.status === 'MET' ? (
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              ) : row.evaluation.status === 'NOT_MET' ? (
                                <XCircle className="w-3.5 h-3.5 shrink-0" />
                              ) : row.evaluation.status === 'CONDITIONAL' ? (
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              ) : null}
                              <span>{stMeta.label}</span>
                            </div>
                            {row.evaluation.status !== 'MISSING' &&
                              row.evaluation.status !== 'MET' && (
                                <div className="text-[10px] text-ink-muted truncate max-w-[190px]">
                                  {row.evaluation.summary}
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
