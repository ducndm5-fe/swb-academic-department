import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Check,
  CheckCircle2,
  ChevronDown,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FileText,
  FileUp,
  Image as ImageIcon,
  Paperclip,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { DatasetState, Student } from '../types';
import {
  STANDARD_VOV_LEVELS,
  StudentVovLevelDetail,
  StudentVovSummary,
  UpsertVovExemptionInput,
  VOV_ELIGIBLE_STUDENT_STATUSES,
  VOV_MANAGEMENT_SQL,
  VovApprovalStatus,
  VovExemptionRecord,
  VovExemptionScope,
  VovImportPreviewRow,
  VovStandardLevel,
  VovUnitStatus,
  buildStudentVovSummaries,
  bulkUpsertVovExemptions,
  deleteVovExemption,
  downloadVovImportTemplate,
  exportVovManagementExcel,
  fetchVovExemptions,
  formatVovIntakeDisplay,
  isVovEligibleStudentStatus,
  matchesVovStudentStatusOption,
  parseVovImportFile,
  uploadVovEvidenceFile,
  upsertVovExemption,
} from '../utils/vovManagement';
import { compareSemesters } from '../utils/formatSemester';
import { getStatusLabel } from '../utils/mappingRules';
import { useAuth } from './AuthGate';
import { Button, EmptyState, ModalShell, StatusBadge } from './ui';

interface VovManagementViewProps {
  dataset: DatasetState;
  onSelectStudent?: (student: Student) => void;
}

type StatusFilter =
  | 'ALL'
  | 'INCOMPLETE'
  | 'COMPLETED'
  | 'STUDYING'
  | 'HAS_FAIL'
  | 'NOT_STARTED'
  | 'EXEMPTED'
  | 'EXEMPTED_NO_EVIDENCE';

type MissingLevelFilter = 'ALL' | 'VOV101' | 'VOV201' | 'VOV301';

const PAGE_SIZE = 50;

const DEFAULT_SELECTED_STUDENT_STATUSES: string[] = VOV_ELIGIBLE_STUDENT_STATUSES.filter(
  (st) => st !== 'SUT Completed and Waiting for graduation'
);

export const VovManagementView: React.FC<VovManagementViewProps> = ({
  dataset,
  onSelectStudent,
}) => {
  const auth = useAuth();

  // DB State
  const [dbRecords, setDbRecords] = useState<VovExemptionRecord[]>([]);
  const [isLoadingDb, setIsLoadingDb] = useState<boolean>(true);
  const [dbSource, setDbSource] = useState<'supabase' | 'local'>('local');
  const [tableMissing, setTableMissing] = useState<boolean>(false);
  const [dbMessage, setDbMessage] = useState<{ type: 'success' | 'warning' | 'error'; text: string } | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [missingLevelFilter, setMissingLevelFilter] = useState<MissingLevelFilter>('ALL');
  const [intakeFilter, setIntakeFilter] = useState<string>('ALL');
  const [selectedStudentStatuses, setSelectedStudentStatuses] = useState<string[]>(
    () => [...DEFAULT_SELECTED_STUDENT_STATUSES]
  );
  const [isStatusMenuOpen, setIsStatusMenuOpen] = useState<boolean>(false);
  const statusMenuRef = useRef<HTMLDivElement | null>(null);
  const [currentPage, setCurrentPage] = useState<number>(1);

  // Evidence Upload / Edit Modal State
  const [isEditModalOpen, setIsEditModalOpen] = useState<boolean>(false);
  const [editStudentSearch, setEditStudentSearch] = useState<string>('');
  const [formStudentCode, setFormStudentCode] = useState<string>('');
  const [formStudentLogin, setFormStudentLogin] = useState<string>('');
  const [formFullName, setFormFullName] = useState<string>('');
  const [formScope, setFormScope] = useState<VovExemptionScope>('ALL_VOV');
  const [formLevels, setFormLevels] = useState<VovStandardLevel[]>([...STANDARD_VOV_LEVELS]);
  const [formStatus, setFormStatus] = useState<VovApprovalStatus>('Approved');
  const [formDecisionNo, setFormDecisionNo] = useState<string>('');
  const [formExemptedDate, setFormExemptedDate] = useState<string>('');
  const [formReason, setFormReason] = useState<string>('');
  const [formNote, setFormNote] = useState<string>('');
  const [formEvidenceUrl, setFormEvidenceUrl] = useState<string>('');
  const [formEvidencePath, setFormEvidencePath] = useState<string>('');
  const [formEvidenceName, setFormEvidenceName] = useState<string>('');
  const [formEvidenceMime, setFormEvidenceMime] = useState<string>('');
  const [formEvidenceSize, setFormEvidenceSize] = useState<number>(0);
  const [formEvidenceDataUrl, setFormEvidenceDataUrl] = useState<string>('');
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [pendingFilePreview, setPendingFilePreview] = useState<string>('');
  const [isSavingForm, setIsSavingForm] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);
  const evidenceFileInputRef = useRef<HTMLInputElement | null>(null);

  // Evidence Preview Modal
  const [previewSummary, setPreviewSummary] = useState<StudentVovSummary | null>(null);

  // SQL Modal
  const [isSqlModalOpen, setIsSqlModalOpen] = useState<boolean>(false);
  const [hasCopiedSql, setHasCopiedSql] = useState<boolean>(false);

  // Import Modal
  const importFileInputRef = useRef<HTMLInputElement | null>(null);
  const [importRows, setImportRows] = useState<VovImportPreviewRow[]>([]);
  const [importFileName, setImportFileName] = useState<string>('');
  const [isImportModalOpen, setIsImportModalOpen] = useState<boolean>(false);
  const [isImporting, setIsImporting] = useState<boolean>(false);

  const loadDbRecords = useCallback(async () => {
    setIsLoadingDb(true);
    try {
      const res = await fetchVovExemptions();
      setDbRecords(res.records);
      setDbSource(res.source);
      setTableMissing(Boolean(res.tableMissing));
      if (res.error && !res.tableMissing) {
        setDbMessage({ type: 'warning', text: `Không thể đồng bộ Supabase: ${res.error}` });
      }
    } finally {
      setIsLoadingDb(false);
    }
  }, []);

  useEffect(() => {
    loadDbRecords();
  }, [loadDbRecords]);

  // Cleanup blob object URL for pending preview
  useEffect(() => {
    return () => {
      if (pendingFilePreview && pendingFilePreview.startsWith('blob:')) {
        URL.revokeObjectURL(pendingFilePreview);
      }
    };
  }, [pendingFilePreview]);

  // Close multi-select status dropdown on outside click or Escape
  useEffect(() => {
    if (!isStatusMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (statusMenuRef.current && !statusMenuRef.current.contains(e.target as Node)) {
        setIsStatusMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsStatusMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isStatusMenuOpen]);

  // Compute full VOV status for all students
  const allSummaries = useMemo(
    () => buildStudentVovSummaries(dataset, dbRecords),
    [dataset, dbRecords]
  );

  // Count per eligible student status
  const studentStatusCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const st of VOV_ELIGIBLE_STUDENT_STATUSES) {
      counts.set(st, 0);
    }
    for (const s of allSummaries) {
      for (const st of VOV_ELIGIBLE_STUDENT_STATUSES) {
        if (matchesVovStudentStatusOption(s.studentStatus, st)) {
          counts.set(st, (counts.get(st) || 0) + 1);
          break;
        }
      }
    }
    return counts;
  }, [allSummaries]);

  // Available intakes for filter dropdown (chronological Mmm-YY)
  const intakeOptions = useMemo(() => {
    const set = new Set<string>();
    for (const s of allSummaries) {
      if (s.intakeDisplay && s.intakeDisplay !== '—') {
        set.add(s.intakeDisplay);
      }
    }
    return Array.from(set).sort((a, b) => {
      const cmp = compareSemesters(b, a);
      return cmp !== 0 ? cmp : a.localeCompare(b);
    });
  }, [allSummaries]);

  // Base scope (student status + intake + missing level + search) for KPI counters
  const scopedSummaries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allSummaries.filter((s) => {
      if (selectedStudentStatuses.length === 0) return false;
      const matchesAnyStatus = selectedStudentStatuses.some((target) =>
        matchesVovStudentStatusOption(s.studentStatus, target)
      );
      if (!matchesAnyStatus) return false;

      if (intakeFilter !== 'ALL' && s.intakeDisplay !== intakeFilter) return false;
      if (missingLevelFilter !== 'ALL' && !s.remainingLevels.includes(missingLevelFilter)) {
        return false;
      }
      if (q) {
        const hit =
          s.studentCode.toLowerCase().includes(q) ||
          s.studentLogin.toLowerCase().includes(q) ||
          s.fullName.toLowerCase().includes(q) ||
          s.majorDisplay.toLowerCase().includes(q) ||
          (s.dbRecord?.decisionNo || '').toLowerCase().includes(q) ||
          (s.dbRecord?.reason || '').toLowerCase().includes(q) ||
          s.officialExemptionNotes.some((n) => n.toLowerCase().includes(q));
        if (!hit) return false;
      }
      return true;
    });
  }, [allSummaries, selectedStudentStatuses, intakeFilter, missingLevelFilter, searchQuery]);

  // KPI metrics
  const kpiStats = useMemo(() => {
    let completed = 0;
    let studying = 0;
    let hasFail = 0;
    let notStarted = 0;
    let exempted = 0;
    let withEvidence = 0;

    for (const s of scopedSummaries) {
      if (s.isExempted) exempted++;
      if (s.hasEvidence) withEvidence++;
      if (s.overallStatus === 'COMPLETED') completed++;
      else if (s.overallStatus === 'EXEMPTED_FULL') {
        // Counted under exempted; also note completedOrExemptedCount >= 3
      } else if (s.overallStatus === 'STUDYING') studying++;
      else if (s.overallStatus === 'HAS_FAIL') hasFail++;
      else if (s.overallStatus === 'NOT_STARTED') notStarted++;
    }

    const incomplete = scopedSummaries.filter(
      (s) => !s.isFullExempted && s.completedOrExemptedCount < 3
    ).length;

    return {
      total: scopedSummaries.length,
      completed,
      incomplete,
      studying,
      hasFail,
      notStarted,
      exempted,
      withEvidence,
    };
  }, [scopedSummaries]);

  // Apply status filter + sort
  const displayedSummaries = useMemo(() => {
    const filtered = scopedSummaries.filter((s) => {
      switch (statusFilter) {
        case 'INCOMPLETE':
          return !s.isFullExempted && s.completedOrExemptedCount < 3;
        case 'COMPLETED':
          return s.overallStatus === 'COMPLETED' || s.overallStatus === 'EXEMPTED_FULL';
        case 'STUDYING':
          return s.overallStatus === 'STUDYING';
        case 'HAS_FAIL':
          return s.overallStatus === 'HAS_FAIL' || s.failedLevels.length > 0;
        case 'NOT_STARTED':
          return s.overallStatus === 'NOT_STARTED';
        case 'EXEMPTED':
          return s.isExempted || Boolean(s.dbRecord);
        case 'EXEMPTED_NO_EVIDENCE':
          return (s.isExempted || Boolean(s.dbRecord)) && !s.hasEvidence;
        default:
          return true;
      }
    });

    // Sort: records with evidence/DB or fail/incomplete prioritized logically, then student code
    return filtered.sort((a, b) => a.studentCode.localeCompare(b.studentCode));
  }, [scopedSummaries, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(displayedSummaries.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedSummaries = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return displayedSummaries.slice(start, start + PAGE_SIZE);
  }, [displayedSummaries, safePage]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, statusFilter, missingLevelFilter, intakeFilter, selectedStudentStatuses]);

  // Student suggestions inside modal (only eligible 5 statuses)
  const modalStudentSuggestions = useMemo(() => {
    const eligible = dataset.students.filter((st) => isVovEligibleStudentStatus(st.status));
    const q = editStudentSearch.trim().toLowerCase();
    if (!q) return eligible.slice(0, 8);
    return eligible
      .filter(
        (st) =>
          st.student_code.toLowerCase().includes(q) ||
          st.full_name.toLowerCase().includes(q) ||
          st.student_login.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [dataset.students, editStudentSearch]);

  const openModalForStudent = (summary?: StudentVovSummary) => {
    setFormError(null);
    setPendingFile(null);
    if (pendingFilePreview && pendingFilePreview.startsWith('blob:')) {
      URL.revokeObjectURL(pendingFilePreview);
    }
    setPendingFilePreview('');

    if (summary) {
      const existing = summary.dbRecord;
      setFormStudentCode(summary.studentCode);
      setFormStudentLogin(summary.studentLogin);
      setFormFullName(summary.fullName);
      setEditStudentSearch(`${summary.studentCode} - ${summary.fullName}`);
      const existingStdExempted = summary.exemptedLevels.filter(
        (lvl): lvl is VovStandardLevel =>
          lvl === 'VOV101' || lvl === 'VOV201' || lvl === 'VOV301'
      );
      const inferredPartial =
        !existing && !summary.isFullExempted && existingStdExempted.length > 0;
      setFormScope(
        existing?.exemptionScope || (inferredPartial ? 'PARTIAL' : 'ALL_VOV')
      );
      setFormLevels(
        existing?.exemptedLevels?.length
          ? existing.exemptedLevels
          : inferredPartial
          ? existingStdExempted
          : [...STANDARD_VOV_LEVELS]
      );
      setFormStatus(existing?.status || 'Approved');
      setFormDecisionNo(existing?.decisionNo || '');
      setFormExemptedDate(existing?.exemptedDate || new Date().toISOString().slice(0, 10));
      setFormReason(
        existing?.reason ||
          (summary.officialExemptionNotes.length > 0
            ? summary.officialExemptionNotes.join('\n')
            : '')
      );
      setFormNote(existing?.note || '');
      setFormEvidenceUrl(existing?.evidenceUrl || '');
      setFormEvidencePath(existing?.evidencePath || '');
      setFormEvidenceName(existing?.evidenceName || '');
      setFormEvidenceMime(existing?.evidenceMime || '');
      setFormEvidenceSize(existing?.evidenceSize || 0);
      setFormEvidenceDataUrl(existing?.evidenceDataUrl || '');
    } else {
      setFormStudentCode('');
      setFormStudentLogin('');
      setFormFullName('');
      setEditStudentSearch('');
      setFormScope('ALL_VOV');
      setFormLevels([...STANDARD_VOV_LEVELS]);
      setFormStatus('Approved');
      setFormDecisionNo('');
      setFormExemptedDate(new Date().toISOString().slice(0, 10));
      setFormReason('');
      setFormNote('');
      setFormEvidenceUrl('');
      setFormEvidencePath('');
      setFormEvidenceName('');
      setFormEvidenceMime('');
      setFormEvidenceSize(0);
      setFormEvidenceDataUrl('');
    }
    setIsEditModalOpen(true);
  };

  const handlePickModalStudent = (st: Student) => {
    setFormStudentCode(st.student_code.toUpperCase());
    setFormStudentLogin(st.student_login || '');
    setFormFullName(st.full_name || '');
    setEditStudentSearch(`${st.student_code.toUpperCase()} - ${st.full_name}`);

    const existing = dbRecords.find(
      (r) => r.studentCode.toUpperCase() === st.student_code.toUpperCase()
    );
    if (existing) {
      setFormScope(existing.exemptionScope);
      setFormLevels(existing.exemptedLevels);
      setFormStatus(existing.status);
      setFormDecisionNo(existing.decisionNo);
      setFormExemptedDate(existing.exemptedDate);
      setFormReason(existing.reason);
      setFormNote(existing.note);
      setFormEvidenceUrl(existing.evidenceUrl);
      setFormEvidencePath(existing.evidencePath);
      setFormEvidenceName(existing.evidenceName);
      setFormEvidenceMime(existing.evidenceMime);
      setFormEvidenceSize(existing.evidenceSize);
      setFormEvidenceDataUrl(existing.evidenceDataUrl);
    }
  };

  const handleSelectEvidenceFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setFormError('File bằng chứng vượt quá giới hạn 10MB.');
      return;
    }
    setFormError(null);
    if (pendingFilePreview && pendingFilePreview.startsWith('blob:')) {
      URL.revokeObjectURL(pendingFilePreview);
    }
    setPendingFile(file);
    setPendingFilePreview(URL.createObjectURL(file));
  };

  const handleToggleFormLevel = (lvl: VovStandardLevel) => {
    setFormLevels((prev) =>
      prev.includes(lvl) ? prev.filter((item) => item !== lvl) : [...prev, lvl]
    );
  };

  const handleSaveExemption = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = formStudentCode.trim().toUpperCase();
    if (!cleanCode) {
      setFormError('Vui lòng chọn hoặc nhập Mã sinh viên.');
      return;
    }
    if (formScope === 'PARTIAL' && formLevels.length === 0) {
      setFormError('Vui lòng chọn ít nhất 1 cấp độ VOV được miễn giảm.');
      return;
    }

    setIsSavingForm(true);
    setFormError(null);

    try {
      let nextUrl = formEvidenceUrl;
      let nextPath = formEvidencePath;
      let nextName = formEvidenceName;
      let nextMime = formEvidenceMime;
      let nextSize = formEvidenceSize;
      let nextDataUrl = formEvidenceDataUrl;
      let uploadWarning = '';

      if (pendingFile) {
        const up = await uploadVovEvidenceFile(cleanCode, pendingFile);
        if (!up.success) {
          setFormError(up.error || 'Upload bằng chứng thất bại.');
          setIsSavingForm(false);
          return;
        }
        nextUrl = up.evidenceUrl;
        nextPath = up.evidencePath;
        nextName = up.evidenceName;
        nextMime = up.evidenceMime;
        nextSize = up.evidenceSize;
        nextDataUrl = up.evidenceDataUrl;
        if (up.warning) uploadWarning = up.warning;
      }

      const masterStudent = dataset.studentMap.get(cleanCode);
      const saveRes = await upsertVovExemption({
        studentCode: cleanCode,
        studentLogin: formStudentLogin || masterStudent?.student_login || '',
        fullName: formFullName || masterStudent?.full_name || '',
        exemptionScope: formScope,
        exemptedLevels: formScope === 'ALL_VOV' ? [...STANDARD_VOV_LEVELS] : formLevels,
        reason: formReason,
        decisionNo: formDecisionNo,
        exemptedDate: formExemptedDate,
        evidenceUrl: nextUrl,
        evidencePath: nextPath,
        evidenceName: nextName,
        evidenceMime: nextMime,
        evidenceSize: nextSize,
        evidenceDataUrl: nextDataUrl,
        status: formStatus,
        note: formNote,
        updatedByEmail: auth.user?.email || null,
      });

      await loadDbRecords();

      if (saveRes.syncedToSupabase) {
        setDbMessage({
          type: uploadWarning ? 'warning' : 'success',
          text: uploadWarning
            ? `Đã lưu hồ sơ ${cleanCode} (${uploadWarning})`
            : `Đã lưu hồ sơ miễn giảm & bằng chứng cho ${cleanCode} lên Supabase.`,
        });
      } else {
        setTableMissing(Boolean(saveRes.tableMissing));
        setDbMessage({
          type: 'warning',
          text: saveRes.tableMissing
            ? `Đã lưu tạm vào trình duyệt cho ${cleanCode}. Hãy chạy SQL Setup để đồng bộ lên bảng Supabase.`
            : `Đã lưu cục bộ cho ${cleanCode} (${saveRes.error || 'Chưa đồng bộ Supabase'}).`,
        });
      }
      setIsEditModalOpen(false);
    } catch (err: any) {
      setFormError(err?.message || 'Lỗi lưu dữ liệu miễn giảm VOV.');
    } finally {
      setIsSavingForm(false);
    }
  };

  const handleDeleteDbRecord = async (record: VovExemptionRecord) => {
    setIsSavingForm(true);
    try {
      const res = await deleteVovExemption(record);
      await loadDbRecords();
      setDbMessage({
        type: res.syncedToSupabase ? 'success' : 'warning',
        text: res.syncedToSupabase
          ? `Đã xóa hồ sơ miễn giảm DB của ${record.studentCode}.`
          : `Đã xóa bản ghi cục bộ (${res.error || 'offline'}).`,
      });
      setIsEditModalOpen(false);
    } finally {
      setIsSavingForm(false);
    }
  };

  const handleChooseImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const parsed = await parseVovImportFile(file, dataset.studentMap);
      if (parsed.length === 0) {
        setDbMessage({
          type: 'warning',
          text: 'File import không có dòng dữ liệu hợp lệ (cần ít nhất cột student_code).',
        });
        return;
      }
      setImportRows(parsed);
      setImportFileName(file.name);
      setIsImportModalOpen(true);
    } catch (err: any) {
      setDbMessage({
        type: 'error',
        text: `Không thể đọc file import: ${err?.message || 'Định dạng không hợp lệ'}`,
      });
    }
  };

  const handleConfirmImport = async () => {
    if (importRows.length === 0) return;
    setIsImporting(true);
    try {
      const inputs: UpsertVovExemptionInput[] = importRows.map((row) => {
        const master = dataset.studentMap.get(row.studentCode);
        return {
          studentCode: row.studentCode,
          studentLogin: master?.student_login || '',
          fullName: row.fullName || master?.full_name || '',
          exemptionScope: row.exemptionScope,
          exemptedLevels: row.exemptedLevels,
          reason: row.reason,
          decisionNo: row.decisionNo,
          exemptedDate: row.exemptedDate,
          status: row.status,
          evidenceUrl: row.evidenceUrl,
          note: row.note,
          updatedByEmail: auth.user?.email || null,
        };
      });

      const res = await bulkUpsertVovExemptions(inputs);
      setDbRecords(res.records);
      setTableMissing(Boolean(res.tableMissing));
      setIsImportModalOpen(false);
      setDbMessage({
        type: res.syncedToSupabase ? 'success' : 'warning',
        text: res.syncedToSupabase
          ? `Đã import thành công ${res.importedCount} hồ sơ miễn giảm VOV lên Supabase.`
          : res.tableMissing
          ? `Đã import ${res.importedCount} hồ sơ vào bộ nhớ tạm. Hãy chạy SQL Setup để lưu lên Supabase.`
          : `Import cục bộ ${res.importedCount} hồ sơ (${res.error || 'Supabase error'}).`,
      });
    } finally {
      setIsImporting(false);
    }
  };

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(VOV_MANAGEMENT_SQL);
      setHasCopiedSql(true);
      setTimeout(() => setHasCopiedSql(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const renderLevelCell = (detail: StudentVovLevelDetail) => {
    const semTitle = detail.semester ? `Kỳ: ${detail.semester}` : undefined;
    switch (detail.status) {
      case 'Pass':
        return (
          <StatusBadge variant="completed" title={semTitle}>
            Pass
          </StatusBadge>
        );
      case 'Exempt':
        return (
          <span
            title={detail.sourceLabel || semTitle}
            className="inline-flex items-center px-2 py-0.5 text-[11px] font-semibold leading-tight rounded-[var(--radius-sm)] border bg-slate-600 text-white border-slate-600 whitespace-nowrap"
          >
            Miễn
          </span>
        );
      case 'Studying':
        return (
          <StatusBadge variant="studying" title={semTitle}>
            Đang học
          </StatusBadge>
        );
      case 'Fail':
        return (
          <StatusBadge variant="failed" title={semTitle}>
            Fail
          </StatusBadge>
        );
      default:
        return <span className="text-xs text-ink-muted font-mono">—</span>;
    }
  };

  const currentEditingDbRecord = useMemo(
    () =>
      formStudentCode
        ? dbRecords.find((r) => r.studentCode.toUpperCase() === formStudentCode.trim().toUpperCase()) || null
        : null,
    [dbRecords, formStudentCode]
  );

  const activePreviewUrl = pendingFilePreview || formEvidenceUrl || formEvidenceDataUrl;
  const activePreviewName = pendingFile?.name || formEvidenceName;
  const activePreviewIsPdf =
    (pendingFile?.type || formEvidenceMime || '').toLowerCase().includes('pdf') ||
    activePreviewName.toLowerCase().endsWith('.pdf') ||
    activePreviewUrl.toLowerCase().includes('.pdf');

  return (
    <div className="space-y-4">
      {/* 1. Highlight Note Banner for GVBM */}
      <div className="bg-brand-red-light/55 border border-brand-red/25 rounded-[var(--radius-lg)] px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-[var(--radius-md)] bg-surface border border-brand-red/25 text-brand-red flex items-center justify-center shrink-0">
            <Award className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-[15px] font-bold text-ink-primary tracking-tight">
              GVBM quản lý: ThS. Nguyễn Minh Ký
            </div>
            <p className="text-xs text-ink-secondary mt-0.5">
              Theo dõi tình trạng hoàn thành các cấp độ Vovinam (VOV101, VOV201, VOV301), danh sách miễn giảm và lưu trữ bằng chứng miễn võ.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <StatusBadge variant={dbSource === 'supabase' && !tableMissing ? 'completed' : 'warning'}>
            {dbSource === 'supabase' && !tableMissing ? 'Supabase Synced' : 'Cần SQL Setup / Local'}
          </StatusBadge>
        </div>
      </div>

      {/* 2. Header & Primary Actions */}
      <section className="bg-surface rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card) p-5">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="p-2 rounded-[var(--radius-md)] bg-surface-subtle text-ink-primary border border-border-hairline">
                <ShieldCheck className="w-5 h-5 text-brand-red" />
              </span>
              <h1 className="text-lg sm:text-xl font-bold text-ink-primary tracking-tight">
                VOV Management
              </h1>
              <span className="text-xs font-mono tabular-nums text-ink-muted">
                · {displayedSummaries.length.toLocaleString('vi-VN')} / {allSummaries.length.toLocaleString('vi-VN')} sinh viên
              </span>
            </div>
            <p className="text-xs text-ink-secondary">
              Tổng hợp tiến độ VOV từ bảng điểm (<code className="font-mono text-ink-primary">core_transcripts</code>), bảng miễn môn (<code className="font-mono text-ink-primary">exemption</code>) và hồ sơ miễn võ (<code className="font-mono text-ink-primary">vov_exemptions</code>).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsSqlModalOpen(true)}
              className="whitespace-nowrap shrink-0"
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>SQL Setup</span>
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={downloadVovImportTemplate}
              className="whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Tải mẫu Import</span>
            </Button>

            <input
              ref={importFileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleChooseImportFile}
              className="hidden"
            />
            <Button
              variant="outline"
              size="sm"
              onClick={() => importFileInputRef.current?.click()}
              className="whitespace-nowrap shrink-0"
            >
              <FileUp className="w-3.5 h-3.5" />
              <span>Import Excel/CSV</span>
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                exportVovManagementExcel(
                  displayedSummaries,
                  dbRecords,
                  statusFilter !== 'ALL' ? statusFilter : undefined
                )
              }
              disabled={displayedSummaries.length === 0}
              className="whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Excel</span>
            </Button>

            <Button
              variant="primary"
              size="sm"
              onClick={() => openModalForStudent()}
              className="whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Upload bằng chứng miễn võ</span>
            </Button>

            <Button
              variant="ghost"
              size="sm"
              onClick={loadDbRecords}
              disabled={isLoadingDb}
              title="Làm mới dữ liệu từ Supabase"
              className="whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoadingDb ? 'animate-spin' : ''}`} />
            </Button>
          </div>
        </div>

        {/* Table missing or feedback alert */}
        {tableMissing && (
          <div className="mt-4 p-3.5 rounded-[var(--radius-md)] bg-status-warning-bg border border-status-warning-border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div className="flex items-start gap-2.5 text-ink-primary">
              <ShieldAlert className="w-4 h-4 text-status-warning shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold">Bảng <code className="font-mono">public.vov_exemptions</code> hoặc bucket <code className="font-mono">vov-evidence</code> chưa được tạo trên Supabase.</span>{' '}
                <span className="text-ink-secondary">
                  App vẫn hoạt động ở chế độ xem &amp; lưu tạm cục bộ. Nhấn &quot;Xem SQL Setup&quot; để sao chép query chạy trong Supabase SQL Editor.
                </span>
              </div>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsSqlModalOpen(true)}
              className="whitespace-nowrap shrink-0"
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>Xem SQL Setup</span>
            </Button>
          </div>
        )}

        {dbMessage && (
          <div
            className={`mt-3 px-3.5 py-2.5 rounded-[var(--radius-md)] border text-xs flex items-center justify-between gap-3 ${
              dbMessage.type === 'success'
                ? 'bg-status-completed-bg border-status-completed-border text-status-completed'
                : dbMessage.type === 'error'
                ? 'bg-status-failed-bg border-status-failed-border text-status-failed'
                : 'bg-status-warning-bg border-status-warning-border text-status-warning'
            }`}
          >
            <span className="font-medium">{dbMessage.text}</span>
            <button
              type="button"
              onClick={() => setDbMessage(null)}
              className="p-1 rounded hover:bg-black/5 shrink-0"
              aria-label="Đóng thông báo"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </section>

      {/* 3. KPI Summary Grid */}
      <section className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <button
          type="button"
          onClick={() => setStatusFilter('ALL')}
          className={`text-left p-4 rounded-[var(--radius-lg)] border transition-colors bg-surface ${
            statusFilter === 'ALL'
              ? 'border-ink-primary ring-1 ring-ink-primary/20'
              : 'border-border-hairline hover:border-ink-muted'
          }`}
        >
          <div className="text-xs font-medium text-ink-muted">Tổng sinh viên</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-ink-primary">
            {kpiStats.total.toLocaleString('vi-VN')}
          </div>
          <div
            className="mt-1 text-[11px] text-ink-secondary truncate"
            title={selectedStudentStatuses.map((st) => getStatusLabel(st)).join(', ')}
          >
            {selectedStudentStatuses.length === VOV_ELIGIBLE_STUDENT_STATUSES.length
              ? '5 nhóm trạng thái quy định'
              : `${selectedStudentStatuses.length}/5 nhóm trạng thái đang bật`}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('COMPLETED')}
          className={`text-left p-4 rounded-[var(--radius-lg)] border transition-colors bg-surface ${
            statusFilter === 'COMPLETED'
              ? 'border-status-completed ring-1 ring-status-completed/30'
              : 'border-border-hairline hover:border-status-completed-border'
          }`}
        >
          <div className="text-xs font-medium text-ink-muted">Đã hoàn thành (3/3)</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-status-completed">
            {kpiStats.completed.toLocaleString('vi-VN')}
          </div>
          <div className="mt-1 text-[11px] text-ink-secondary">Đạt đủ 3 cấp độ VOV</div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('INCOMPLETE')}
          className={`text-left p-4 rounded-[var(--radius-lg)] border transition-colors bg-surface ${
            statusFilter === 'INCOMPLETE'
              ? 'border-status-warning ring-1 ring-status-warning/30'
              : 'border-border-hairline hover:border-status-warning-border'
          }`}
        >
          <div className="text-xs font-medium text-ink-muted">Chưa hoàn thành</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-status-warning">
            {kpiStats.incomplete.toLocaleString('vi-VN')}
          </div>
          <div className="mt-1 text-[11px] text-ink-secondary font-mono tabular-nums">
            Đang học: {kpiStats.studying} · Chưa học: {kpiStats.notStarted}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('HAS_FAIL')}
          className={`text-left p-4 rounded-[var(--radius-lg)] border transition-colors bg-surface ${
            statusFilter === 'HAS_FAIL'
              ? 'border-status-failed ring-1 ring-status-failed/30'
              : 'border-border-hairline hover:border-status-failed-border'
          }`}
        >
          <div className="text-xs font-medium text-ink-muted">Có môn VOV Fail</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-status-failed">
            {kpiStats.hasFail.toLocaleString('vi-VN')}
          </div>
          <div className="mt-1 text-[11px] text-ink-secondary">Cần học lại level bị trượt</div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('EXEMPTED')}
          className={`text-left p-4 rounded-[var(--radius-lg)] border transition-colors bg-surface col-span-2 lg:col-span-1 ${
            statusFilter === 'EXEMPTED'
              ? 'border-slate-600 ring-1 ring-slate-600/25'
              : 'border-border-hairline hover:border-slate-400'
          }`}
        >
          <div className="text-xs font-medium text-ink-muted">Miễn giảm (Exempted)</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-700">
            {kpiStats.exempted.toLocaleString('vi-VN')}
          </div>
          <div className="mt-1 text-[11px] text-ink-secondary font-mono tabular-nums">
            Đã có bằng chứng: {kpiStats.withEvidence}
          </div>
        </button>
      </section>

      {/* 4. Filter Bar & Table */}
      <section className="bg-surface rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card)">
        {/* Filter Controls */}
        <div className="p-4 border-b border-border-hairline bg-surface-subtle/50 rounded-t-[var(--radius-lg)] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[240px] max-w-md">
            <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm Mã SV, Login, Họ tên, Số QĐ, Lý do miễn..."
              className="w-full pl-9 pr-8 py-2 text-xs bg-surface text-ink-primary border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-brand-red/25"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink-primary"
                aria-label="Xóa từ khóa tìm kiếm"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
              aria-label="Lọc theo tình trạng VOV"
              className="px-3 py-2 text-xs font-medium bg-surface text-ink-primary border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-brand-red/25"
            >
              <option value="ALL">Tất cả tình trạng VOV</option>
              <option value="INCOMPLETE">Chưa hoàn thành VOV</option>
              <option value="COMPLETED">Đã hoàn thành / Miễn đủ (3/3)</option>
              <option value="STUDYING">Đang học VOV</option>
              <option value="NOT_STARTED">Chưa học / Còn thiếu level</option>
              <option value="HAS_FAIL">Có môn VOV Fail</option>
              <option value="EXEMPTED">Miễn giảm (Exempted)</option>
              <option value="EXEMPTED_NO_EVIDENCE">Miễn giảm chưa có bằng chứng</option>
            </select>

            <select
              value={missingLevelFilter}
              onChange={(e) => setMissingLevelFilter(e.target.value as MissingLevelFilter)}
              aria-label="Lọc theo level còn thiếu"
              className="px-3 py-2 text-xs font-medium bg-surface text-ink-primary border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-brand-red/25"
            >
              <option value="ALL">Tất cả level VOV</option>
              <option value="VOV101">Còn thiếu VOV101</option>
              <option value="VOV201">Còn thiếu VOV201</option>
              <option value="VOV301">Còn thiếu VOV301</option>
            </select>

            <select
              value={intakeFilter}
              onChange={(e) => setIntakeFilter(e.target.value)}
              aria-label="Lọc theo Intake"
              className="px-3 py-2 text-xs font-medium bg-surface text-ink-primary border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-brand-red/25"
            >
              <option value="ALL">Tất cả Intake</option>
              {intakeOptions.map((intake) => (
                <option key={intake} value={intake}>
                  {intake}
                </option>
              ))}
            </select>

            {/* Multiple-Choice Student Status Filter */}
            <div className="relative" ref={statusMenuRef}>
              <button
                type="button"
                onClick={() => setIsStatusMenuOpen((prev) => !prev)}
                aria-expanded={isStatusMenuOpen}
                aria-haspopup="listbox"
                className="inline-flex items-center justify-between gap-2 px-3 py-2 text-xs font-medium bg-surface text-ink-primary border border-border-hairline rounded-[var(--radius-md)] hover:bg-surface-subtle focus:outline-none focus:ring-2 focus:ring-brand-red/25 whitespace-nowrap"
              >
                <span>
                  {selectedStudentStatuses.length === VOV_ELIGIBLE_STUDENT_STATUSES.length
                    ? 'Trạng thái SV: Tất cả (5/5)'
                    : selectedStudentStatuses.length === 0
                    ? 'Trạng thái SV: Chưa chọn (0/5)'
                    : `Trạng thái SV (${selectedStudentStatuses.length}/5)`}
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-ink-muted transition-transform ${
                    isStatusMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {isStatusMenuOpen && (
                <div className="absolute right-0 mt-1.5 w-80 bg-surface border border-border-hairline rounded-[var(--radius-lg)] shadow-lg z-30 p-2">
                  <div className="flex items-center justify-between px-2 py-1.5 mb-1 border-b border-border-hairline text-[11px]">
                    <span className="font-semibold text-ink-primary">
                      Chọn nhóm trạng thái SV ({selectedStudentStatuses.length}/5)
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedStudentStatuses([...VOV_ELIGIBLE_STUDENT_STATUSES])
                        }
                        className="font-medium text-brand-red hover:underline"
                      >
                        Tất cả
                      </button>
                      <span className="text-border-hairline">|</span>
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedStudentStatuses([...DEFAULT_SELECTED_STUDENT_STATUSES])
                        }
                        className="font-medium text-ink-secondary hover:text-ink-primary hover:underline"
                      >
                        Mặc định
                      </button>
                    </div>
                  </div>

                  <div className="space-y-0.5">
                    {VOV_ELIGIBLE_STUDENT_STATUSES.map((st) => {
                      const checked = selectedStudentStatuses.includes(st);
                      const count = studentStatusCounts.get(st) ?? 0;
                      return (
                        <label
                          key={st}
                          className={`flex items-center justify-between gap-2 px-2 py-1.5 rounded-[var(--radius-sm)] cursor-pointer text-xs transition-colors ${
                            checked
                              ? 'bg-surface-subtle text-ink-primary font-medium'
                              : 'text-ink-secondary hover:bg-surface-subtle/60'
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => {
                                setSelectedStudentStatuses((prev) =>
                                  prev.includes(st)
                                    ? prev.filter((item) => item !== st)
                                    : [...prev, st]
                                );
                              }}
                              className="rounded border-border-hairline text-brand-red focus:ring-brand-red/30 w-3.5 h-3.5 shrink-0 cursor-pointer"
                            />
                            <span className="truncate" title={getStatusLabel(st)}>
                              {getStatusLabel(st)}
                            </span>
                          </span>
                          <span className="font-mono tabular-nums text-[11px] text-ink-muted shrink-0">
                            {count.toLocaleString('vi-VN')}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Student VOV Table */}
        {dataset.students.length === 0 ? (
          <div className="p-8">
            <EmptyState
              icon={<ShieldCheck className="w-6 h-6 text-ink-muted" />}
              title="Chưa có dữ liệu sinh viên"
              description="Vui lòng tải dữ liệu từ Supabase hoặc upload workbook Excel để xem tiến độ Vovinam."
            />
          </div>
        ) : paginatedSummaries.length === 0 ? (
          <div className="p-8">
            <EmptyState
              icon={<Search className="w-6 h-6 text-ink-muted" />}
              title="Không tìm thấy sinh viên phù hợp"
              description="Thử thay đổi bộ lọc trạng thái VOV hoặc xóa từ khóa tìm kiếm."
              action={
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setSearchQuery('');
                    setStatusFilter('ALL');
                    setMissingLevelFilter('ALL');
                    setIntakeFilter('ALL');
                    setSelectedStudentStatuses([...DEFAULT_SELECTED_STUDENT_STATUSES]);
                  }}
                >
                  Đặt lại bộ lọc
                </Button>
              }
            />
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-border-hairline bg-surface-subtle/70 text-[11px] font-semibold text-ink-muted uppercase tracking-wider">
                    <th className="py-3 px-3 w-12 text-center">STT</th>
                    <th className="py-3 px-3 min-w-[200px]">Sinh viên</th>
                    <th className="py-3 px-3 min-w-[160px]">Ngành / Khóa</th>
                    <th className="py-3 px-2.5 text-center w-24">VOV101</th>
                    <th className="py-3 px-2.5 text-center w-24">VOV201</th>
                    <th className="py-3 px-2.5 text-center w-24">VOV301</th>
                    <th className="py-3 px-3 min-w-[180px]">Tiến độ &amp; Còn thiếu</th>
                    <th className="py-3 px-3 min-w-[280px]">Miễn giảm &amp; Bằng chứng</th>
                    <th className="py-3 px-3 text-right w-32">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-hairline text-xs">
                  {paginatedSummaries.map((item, idx) => {
                    const rowNum = (safePage - 1) * PAGE_SIZE + idx + 1;
                    const hasLegacy =
                      item.levelStatuses.VOV102.status !== 'NotStarted' ||
                      item.levelStatuses.VOV401.status !== 'NotStarted';

                    const overallBadgeVariant =
                      item.overallStatus === 'COMPLETED'
                        ? 'completed'
                        : item.overallStatus === 'EXEMPTED_FULL' || item.overallStatus === 'EXEMPTED_PARTIAL'
                        ? 'exempt'
                        : item.overallStatus === 'STUDYING'
                        ? 'studying'
                        : item.overallStatus === 'HAS_FAIL'
                        ? 'failed'
                        : 'warning';

                    return (
                      <tr
                        key={item.studentCode}
                        className="hover:bg-surface-subtle/60 transition-colors align-top"
                      >
                        <td className="py-3 px-3 text-center font-mono tabular-nums text-ink-muted">
                          {rowNum}
                        </td>

                        <td className="py-3 px-3">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {onSelectStudent ? (
                              <button
                                type="button"
                                onClick={() => onSelectStudent(item.student)}
                                className="font-mono font-bold text-ink-primary hover:text-brand-red underline-offset-2 hover:underline text-left"
                                title="Mở Pathway matrix của sinh viên"
                              >
                                {item.studentCode}
                              </button>
                            ) : (
                              <span className="font-mono font-bold text-ink-primary">
                                {item.studentCode}
                              </span>
                            )}
                            {item.studentLogin && (
                              <span className="text-[11px] font-mono text-ink-muted">
                                · {item.studentLogin}
                              </span>
                            )}
                          </div>
                          <div className="font-medium text-ink-primary mt-0.5">
                            {item.fullName || '—'}
                          </div>
                        </td>

                        <td className="py-3 px-3">
                          <div className="font-medium text-ink-primary truncate max-w-[200px]" title={item.majorDisplay}>
                            {item.majorDisplay}
                          </div>
                          <div className="text-[11px] text-ink-muted mt-0.5">
                            {item.intakeDisplay} · {getStatusLabel(item.studentStatus)}
                          </div>
                        </td>

                        <td className="py-3 px-2.5 text-center">
                          {renderLevelCell(item.levelStatuses.VOV101)}
                        </td>

                        <td className="py-3 px-2.5 text-center">
                          {renderLevelCell(item.levelStatuses.VOV201)}
                        </td>

                        <td className="py-3 px-2.5 text-center">
                          <div className="flex flex-col items-center gap-1">
                            {renderLevelCell(item.levelStatuses.VOV301)}
                            {hasLegacy && (
                              <span className="text-[10px] font-mono text-ink-muted">
                                {item.levelStatuses.VOV102.status !== 'NotStarted'
                                  ? `102:${item.levelStatuses.VOV102.status}`
                                  : ''}
                                {item.levelStatuses.VOV401.status !== 'NotStarted'
                                  ? ` 401:${item.levelStatuses.VOV401.status}`
                                  : ''}
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="py-3 px-3">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {item.overallStatus === 'EXEMPTED_FULL' ||
                            item.overallStatus === 'EXEMPTED_PARTIAL' ? (
                              <span className="inline-flex items-center px-2 py-0.5 text-[11px] font-semibold leading-tight rounded-[var(--radius-sm)] border bg-slate-600 text-white border-slate-600 font-mono tabular-nums whitespace-nowrap">
                                {item.overallLabel}
                              </span>
                            ) : item.overallStatus === 'COMPLETED' &&
                              item.exemptedLevels.length > 0 ? (
                              <>
                                <span className="inline-flex items-center px-2 py-0.5 text-[11px] font-semibold leading-tight rounded-[var(--radius-sm)] border bg-slate-600 text-white border-slate-600 font-mono tabular-nums whitespace-nowrap">
                                  Miễn {Math.min(3, item.exemptedLevels.length)}/3
                                </span>
                                <StatusBadge variant="completed" mono>
                                  Hoàn thành 3/3
                                </StatusBadge>
                              </>
                            ) : (
                              <StatusBadge variant={overallBadgeVariant} mono>
                                {item.overallLabel}
                              </StatusBadge>
                            )}
                          </div>
                          {!item.isFullExempted && item.remainingLevels.length > 0 && (
                            <div className="text-[11px] text-ink-secondary mt-1">
                              Thiếu:{' '}
                              <span className="font-mono font-semibold text-ink-primary">
                                {item.remainingLevels.join(', ')}
                              </span>
                            </div>
                          )}
                          {item.studyingLevels.length > 0 && (
                            <div className="text-[11px] text-status-studying mt-0.5">
                              Đang học: <span className="font-mono">{item.studyingLevels.join(', ')}</span>
                            </div>
                          )}
                        </td>

                        <td className="py-3 px-3">
                          {item.isExempted || item.dbRecord ? (
                            <div className="space-y-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                {item.dbRecord && (
                                  item.dbRecord.status === 'Approved' ? (
                                    <span className="inline-flex items-center px-2 py-0.5 text-[11px] font-semibold leading-tight rounded-[var(--radius-sm)] border bg-slate-600 text-white border-slate-600 whitespace-nowrap">
                                      {item.dbRecord.exemptionScope === 'ALL_VOV'
                                        ? 'Miễn toàn bộ'
                                        : `Miễn ${item.dbRecord.exemptedLevels.join('+')}`}
                                    </span>
                                  ) : (
                                    <StatusBadge
                                      variant={
                                        item.dbRecord.status === 'Pending' ? 'warning' : 'failed'
                                      }
                                    >
                                      {item.dbRecord.exemptionScope === 'ALL_VOV'
                                        ? 'Miễn toàn bộ'
                                        : `Miễn ${item.dbRecord.exemptedLevels.join('+')}`}
                                    </StatusBadge>
                                  )
                                )}
                                {item.exemptionSources.includes('OFFICIAL_SHEET') && (
                                  <span className="inline-flex items-center px-2 py-0.5 text-[11px] font-semibold leading-tight rounded-[var(--radius-sm)] border bg-slate-200/80 text-slate-700 border-slate-300 whitespace-nowrap">
                                    Exemption Sheet
                                  </span>
                                )}
                              </div>

                              {(item.dbRecord?.decisionNo || item.dbRecord?.reason) && (
                                <div className="space-y-1 text-[11px] text-ink-secondary leading-relaxed">
                                  {item.dbRecord.decisionNo ? (
                                    <div className="font-mono font-semibold text-ink-primary">
                                      [{item.dbRecord.decisionNo}]
                                    </div>
                                  ) : null}
                                  {item.dbRecord.reason
                                    ? item.dbRecord.reason
                                        .split(/\r?\n|;\s*(?=VOV)/i)
                                        .map((line) => line.trim())
                                        .filter(Boolean)
                                        .map((line, lineIdx) => (
                                          <div
                                            key={lineIdx}
                                            className="whitespace-normal break-words"
                                          >
                                            {line}
                                          </div>
                                        ))
                                    : null}
                                </div>
                              )}

                              {!item.dbRecord?.reason && item.officialExemptionNotes.length > 0 && (
                                <div className="space-y-1 text-[11px] text-ink-secondary leading-relaxed">
                                  {item.officialExemptionNotes.map((noteLine, noteIdx) => {
                                    const sepIdx = noteLine.indexOf(' — ');
                                    const hasCodePrefix =
                                      sepIdx > 0 && /^VOV/i.test(noteLine.slice(0, sepIdx).trim());
                                    return (
                                      <div
                                        key={noteIdx}
                                        className="whitespace-normal break-words"
                                      >
                                        {hasCodePrefix ? (
                                          <>
                                            <span className="font-mono font-semibold text-ink-primary">
                                              {noteLine.slice(0, sepIdx)}
                                            </span>
                                            <span>{noteLine.slice(sepIdx)}</span>
                                          </>
                                        ) : (
                                          noteLine
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              )}

                              {item.hasEvidence ? (
                                <button
                                  type="button"
                                  onClick={() => setPreviewSummary(item)}
                                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-status-studying hover:underline"
                                >
                                  <Eye className="w-3 h-3" />
                                  <span>
                                    Xem bằng chứng
                                    {item.dbRecord?.evidenceName
                                      ? ` (${item.dbRecord.evidenceName.slice(0, 18)}${
                                          item.dbRecord.evidenceName.length > 18 ? '…' : ''
                                        })`
                                      : ''}
                                  </span>
                                </button>
                              ) : (
                                <span className="text-[11px] text-status-warning font-medium">
                                  Chưa đính kèm file bằng chứng
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-[11px] text-ink-muted">—</span>
                          )}
                        </td>

                        <td className="py-3 px-3 text-right">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => openModalForStudent(item)}
                            className="whitespace-nowrap"
                          >
                            <Paperclip className="w-3.5 h-3.5" />
                            <span>{item.dbRecord ? 'Cập nhật' : 'Miễn / Upload'}</span>
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
            <div className="px-4 py-3 border-t border-border-hairline bg-surface-subtle/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-ink-secondary">
              <div className="font-mono tabular-nums">
                Hiển thị {((safePage - 1) * PAGE_SIZE + 1).toLocaleString('vi-VN')}–
                {Math.min(safePage * PAGE_SIZE, displayedSummaries.length).toLocaleString('vi-VN')} trên{' '}
                {displayedSummaries.length.toLocaleString('vi-VN')} sinh viên
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={safePage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                >
                  Trước
                </Button>
                <span className="px-2.5 font-mono tabular-nums font-semibold text-ink-primary">
                  Trang {safePage} / {totalPages}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={safePage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                >
                  Sau
                </Button>
              </div>
            </div>
          </>
        )}
      </section>

      {/* ==================== MODAL 1: ADD / EDIT VOV EXEMPTION & UPLOAD EVIDENCE ==================== */}
      <ModalShell
        isOpen={isEditModalOpen}
        onClose={() => setIsEditModalOpen(false)}
        title="Hồ sơ Miễn giảm & Bằng chứng Vovinam"
        subtitle="Lưu thông tin miễn võ và file ảnh/PDF bằng chứng vào Supabase"
        icon={<Upload className="w-4 h-4 text-brand-red" />}
        maxWidthClass="max-w-2xl"
        footer={
          <div className="flex items-center justify-between w-full gap-2">
            <div>
              {currentEditingDbRecord && (
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => handleDeleteDbRecord(currentEditingDbRecord)}
                  disabled={isSavingForm}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Xóa hồ sơ DB</span>
                </Button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsEditModalOpen(false)}
                disabled={isSavingForm}
              >
                Hủy
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={handleSaveExemption}
                disabled={isSavingForm}
              >
                {isSavingForm ? 'Đang lưu...' : 'Lưu vào Database'}
              </Button>
            </div>
          </div>
        }
      >
        <form onSubmit={handleSaveExemption} className="space-y-4 text-xs">
          {formError && (
            <div className="p-3 rounded-[var(--radius-md)] bg-status-failed-bg border border-status-failed-border text-status-failed font-medium">
              {formError}
            </div>
          )}

          {/* Student Picker */}
          <div className="space-y-1.5">
            <label className="block font-semibold text-ink-primary">
              Sinh viên (Mã SV / Họ tên) <span className="text-brand-red">*</span>
            </label>
            <input
              type="text"
              value={editStudentSearch}
              onChange={(e) => {
                setEditStudentSearch(e.target.value);
                const maybeCode = e.target.value.split(/[\s-]+/)[0]?.trim().toUpperCase();
                if (maybeCode && dataset.studentMap.has(maybeCode)) {
                  handlePickModalStudent(dataset.studentMap.get(maybeCode)!);
                } else {
                  setFormStudentCode(e.target.value.trim().toUpperCase());
                }
              }}
              placeholder="Nhập mã SV (VD: SWD00139) hoặc tìm tên sinh viên..."
              className="w-full px-3 py-2 bg-surface border border-border-hairline rounded-[var(--radius-md)] text-ink-primary focus:outline-none focus:ring-2 focus:ring-brand-red/25"
            />
            {editStudentSearch && !dataset.studentMap.has(formStudentCode.trim().toUpperCase()) && modalStudentSuggestions.length > 0 && (
              <div className="border border-border-hairline rounded-[var(--radius-md)] divide-y divide-border-hairline max-h-40 overflow-y-auto bg-surface">
                {modalStudentSuggestions.map((st) => (
                  <button
                    key={st.student_code}
                    type="button"
                    onClick={() => handlePickModalStudent(st)}
                    className="w-full px-3 py-2 text-left hover:bg-surface-subtle flex items-center justify-between gap-2"
                  >
                    <span>
                      <strong className="font-mono text-ink-primary">{st.student_code}</strong> ·{' '}
                      <span className="text-ink-primary">{st.full_name}</span>
                    </span>
                    <span className="text-[11px] font-mono text-ink-muted">
                      {formatVovIntakeDisplay(st.intake_course, st.intake)}
                    </span>
                  </button>
                ))}
              </div>
            )}
            {formStudentCode && (
              <div className="text-[11px] text-ink-secondary">
                Đang chọn: <strong className="font-mono text-ink-primary">{formStudentCode}</strong>
                {formFullName ? ` · ${formFullName}` : ''}
              </div>
            )}
          </div>

          {/* Scope & Levels */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block font-semibold text-ink-primary">Phạm vi miễn giảm</label>
              <select
                value={formScope}
                onChange={(e) => {
                  const next = e.target.value as VovExemptionScope;
                  setFormScope(next);
                  if (next === 'ALL_VOV') setFormLevels([...STANDARD_VOV_LEVELS]);
                }}
                className="w-full px-3 py-2 bg-surface border border-border-hairline rounded-[var(--radius-md)] text-ink-primary focus:outline-none focus:ring-2 focus:ring-brand-red/25"
              >
                <option value="ALL_VOV">Miễn toàn bộ VOV (VOV101–VOV301)</option>
                <option value="PARTIAL">Miễn từng cấp độ cụ thể</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block font-semibold text-ink-primary">Trạng thái duyệt</label>
              <select
                value={formStatus}
                onChange={(e) => setFormStatus(e.target.value as VovApprovalStatus)}
                className="w-full px-3 py-2 bg-surface border border-border-hairline rounded-[var(--radius-md)] text-ink-primary focus:outline-none focus:ring-2 focus:ring-brand-red/25"
              >
                <option value="Approved">Approved (Đã duyệt miễn)</option>
                <option value="Pending">Pending (Chờ xác nhận)</option>
                <option value="Rejected">Rejected (Không đạt yêu cầu)</option>
              </select>
            </div>
          </div>

          {formScope === 'PARTIAL' && (
            <div className="space-y-1.5">
              <label className="block font-semibold text-ink-primary">Chọn cấp độ được miễn</label>
              <div className="flex flex-wrap gap-3">
                {STANDARD_VOV_LEVELS.map((lvl) => (
                  <label
                    key={lvl}
                    className="inline-flex items-center gap-2 px-3 py-2 rounded-[var(--radius-md)] border border-border-hairline bg-surface-subtle/50 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={formLevels.includes(lvl)}
                      onChange={() => handleToggleFormLevel(lvl)}
                      className="rounded border-border-hairline text-brand-red focus:ring-brand-red/30"
                    />
                    <span className="font-mono font-semibold text-ink-primary">{lvl}</span>
                  </label>
                ))}
              </div>
            </div>
          )}

          {/* Decision No & Date */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block font-semibold text-ink-primary">Số quyết định / Công văn</label>
              <input
                type="text"
                value={formDecisionNo}
                onChange={(e) => setFormDecisionNo(e.target.value)}
                placeholder="VD: QD-125/SWN"
                className="w-full px-3 py-2 bg-surface border border-border-hairline rounded-[var(--radius-md)] text-ink-primary focus:outline-none focus:ring-2 focus:ring-brand-red/25"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block font-semibold text-ink-primary">Ngày hiệu lực miễn</label>
              <input
                type="date"
                value={formExemptedDate}
                onChange={(e) => setFormExemptedDate(e.target.value)}
                className="w-full px-3 py-2 bg-surface border border-border-hairline rounded-[var(--radius-md)] text-ink-primary focus:outline-none focus:ring-2 focus:ring-brand-red/25"
              />
            </div>
          </div>

          {/* Reason & Note */}
          <div className="space-y-1.5">
            <label className="block font-semibold text-ink-primary">Lý do miễn giảm</label>
            <input
              type="text"
              value={formReason}
              onChange={(e) => setFormReason(e.target.value)}
              placeholder="VD: Giấy xác nhận bệnh lý / chấn thương không đủ sức khỏe tập võ..."
              className="w-full px-3 py-2 bg-surface border border-border-hairline rounded-[var(--radius-md)] text-ink-primary focus:outline-none focus:ring-2 focus:ring-brand-red/25"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block font-semibold text-ink-primary">Ghi chú bổ sung (GVBM)</label>
            <textarea
              rows={2}
              value={formNote}
              onChange={(e) => setFormNote(e.target.value)}
              placeholder="Ghi chú xác nhận của ThS. Nguyễn Minh Ký hoặc phòng đào tạo..."
              className="w-full px-3 py-2 bg-surface border border-border-hairline rounded-[var(--radius-md)] text-ink-primary focus:outline-none focus:ring-2 focus:ring-brand-red/25"
            />
          </div>

          {/* Evidence File Upload */}
          <div className="space-y-2 pt-1">
            <label className="block font-semibold text-ink-primary">
              Bằng chứng miễn võ (Ảnh JPG/PNG/WEBP hoặc PDF, tối đa 10MB)
            </label>
            <input
              ref={evidenceFileInputRef}
              type="file"
              accept="image/*,.pdf,application/pdf"
              onChange={handleSelectEvidenceFile}
              className="hidden"
            />
            <div className="p-4 rounded-[var(--radius-lg)] border border-dashed border-border-hairline bg-surface-subtle/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-[var(--radius-md)] bg-surface border border-border-hairline flex items-center justify-center text-ink-secondary shrink-0">
                  {activePreviewIsPdf ? (
                    <FileText className="w-4 h-4 text-brand-red" />
                  ) : (
                    <ImageIcon className="w-4 h-4 text-ink-secondary" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="font-medium text-ink-primary truncate">
                    {activePreviewName || 'Chưa chọn file bằng chứng'}
                  </div>
                  <div className="text-[11px] text-ink-muted">
                    {pendingFile
                      ? `${(pendingFile.size / 1024).toFixed(1)} KB · Sẵn sàng upload`
                      : formEvidenceUrl
                      ? 'Đã lưu trên Supabase Storage'
                      : formEvidenceDataUrl
                      ? 'Đã lưu bản xem trước cục bộ'
                      : 'Chọn ảnh chụp giấy khám bệnh, công văn hoặc PDF quyết định'}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => evidenceFileInputRef.current?.click()}
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{activePreviewUrl ? 'Đổi file' : 'Chọn file'}</span>
                </Button>
                {activePreviewUrl && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setPendingFile(null);
                      setPendingFilePreview('');
                      setFormEvidenceUrl('');
                      setFormEvidencePath('');
                      setFormEvidenceName('');
                      setFormEvidenceMime('');
                      setFormEvidenceSize(0);
                      setFormEvidenceDataUrl('');
                    }}
                    title="Gỡ file bằng chứng"
                  >
                    <X className="w-3.5 h-3.5" />
                  </Button>
                )}
              </div>
            </div>

            {activePreviewUrl && (
              <div className="border border-border-hairline rounded-[var(--radius-md)] overflow-hidden bg-surface">
                {activePreviewIsPdf ? (
                  <div className="p-3 flex items-center justify-between gap-3">
                    <span className="text-xs text-ink-secondary flex items-center gap-2">
                      <FileText className="w-4 h-4 text-brand-red" />
                      <span>Tài liệu PDF đính kèm: {activePreviewName || 'evidence.pdf'}</span>
                    </span>
                    <a
                      href={activePreviewUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-brand-red hover:underline"
                    >
                      <span>Mở PDF</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                ) : (
                  <img
                    src={activePreviewUrl}
                    alt="Xem trước bằng chứng miễn VOV"
                    className="max-h-56 w-full object-contain bg-surface-subtle/50"
                  />
                )}
              </div>
            )}
          </div>
        </form>
      </ModalShell>

      {/* ==================== MODAL 2: EVIDENCE PREVIEW ==================== */}
      <ModalShell
        isOpen={Boolean(previewSummary)}
        onClose={() => setPreviewSummary(null)}
        title={
          previewSummary
            ? `Bằng chứng miễn võ — ${previewSummary.studentCode} (${previewSummary.fullName})`
            : 'Bằng chứng miễn võ'
        }
        subtitle={
          previewSummary?.dbRecord
            ? [
                previewSummary.dbRecord.decisionNo && `QĐ: ${previewSummary.dbRecord.decisionNo}`,
                previewSummary.dbRecord.exemptedDate && `Ngày: ${previewSummary.dbRecord.exemptedDate}`,
                previewSummary.dbRecord.reason,
              ]
                .filter(Boolean)
                .join(' · ')
            : undefined
        }
        icon={<Eye className="w-4 h-4 text-brand-red" />}
        maxWidthClass="max-w-3xl"
        footer={
          previewSummary && (
            <div className="flex items-center justify-between w-full gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  const s = previewSummary;
                  setPreviewSummary(null);
                  openModalForStudent(s);
                }}
              >
                Chỉnh sửa / Đổi bằng chứng
              </Button>
              <div className="flex items-center gap-2">
                {previewSummary.evidencePreviewUrl && (
                  <a
                    href={previewSummary.evidencePreviewUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    download={previewSummary.dbRecord?.evidenceName || `VOV_Evidence_${previewSummary.studentCode}`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-[var(--radius-md)] border border-border-hairline bg-surface hover:bg-surface-subtle text-ink-primary"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Mở tab mới / Tải về</span>
                  </a>
                )}
                <Button variant="primary" size="sm" onClick={() => setPreviewSummary(null)}>
                  Đóng
                </Button>
              </div>
            </div>
          )
        }
      >
        {previewSummary && (
          <div className="space-y-4">
            {(() => {
              const url = previewSummary.evidencePreviewUrl;
              const name = previewSummary.dbRecord?.evidenceName || '';
              const mime = previewSummary.dbRecord?.evidenceMime || '';
              const isPdf =
                mime.toLowerCase().includes('pdf') ||
                name.toLowerCase().endsWith('.pdf') ||
                url.toLowerCase().includes('.pdf');

              if (!url) {
                return (
                  <EmptyState
                    icon={<FileText className="w-6 h-6 text-ink-muted" />}
                    title="Chưa có file xem trước"
                    description="Hồ sơ này chưa đính kèm file ảnh hoặc PDF."
                  />
                );
              }

              if (isPdf) {
                return (
                  <iframe
                    src={url}
                    title={`Bằng chứng ${previewSummary.studentCode}`}
                    className="w-full h-[60vh] rounded-[var(--radius-md)] border border-border-hairline"
                  />
                );
              }

              return (
                <div className="rounded-[var(--radius-md)] border border-border-hairline bg-surface-subtle/50 overflow-hidden flex items-center justify-center p-2">
                  <img
                    src={url}
                    alt={`Bằng chứng miễn võ ${previewSummary.studentCode}`}
                    className="max-h-[60vh] w-auto object-contain rounded"
                  />
                </div>
              );
            })()}

            {previewSummary.dbRecord && (
              <div className="p-3.5 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <div>
                  <span className="text-ink-muted">Phạm vi miễn: </span>
                  <strong className="text-ink-primary font-mono">
                    {previewSummary.dbRecord.exemptionScope === 'ALL_VOV'
                      ? 'Toàn bộ VOV (VOV101–VOV301)'
                      : previewSummary.dbRecord.exemptedLevels.join(', ')}
                  </strong>
                </div>
                <div>
                  <span className="text-ink-muted">Trạng thái: </span>
                  <strong className="text-ink-primary">{previewSummary.dbRecord.status}</strong>
                </div>
                {previewSummary.dbRecord.note && (
                  <div className="sm:col-span-2">
                    <span className="text-ink-muted">Ghi chú: </span>
                    <span className="text-ink-primary">{previewSummary.dbRecord.note}</span>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </ModalShell>

      {/* ==================== MODAL 3: IMPORT PREVIEW ==================== */}
      <ModalShell
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        title={`Xem trước Import miễn giảm VOV (${importRows.length} dòng)`}
        subtitle={`File: ${importFileName}`}
        icon={<FileUp className="w-4 h-4 text-brand-red" />}
        maxWidthClass="max-w-4xl"
        footer={
          <div className="flex items-center justify-end gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsImportModalOpen(false)}
              disabled={isImporting}
            >
              Hủy
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={handleConfirmImport}
              disabled={isImporting || importRows.length === 0}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{isImporting ? 'Đang import...' : `Xác nhận Import (${importRows.length} dòng)`}</span>
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          <p className="text-xs text-ink-secondary">
            Dữ liệu sẽ được cập nhật (upsert theo <code className="font-mono text-ink-primary">student_code</code>) vào bảng <code className="font-mono text-ink-primary">public.vov_exemptions</code>.
          </p>
          <div className="border border-border-hairline rounded-[var(--radius-md)] overflow-x-auto max-h-[55vh]">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-surface-subtle border-b border-border-hairline text-[11px] font-semibold text-ink-muted uppercase">
                  <th className="py-2 px-3">Mã SV</th>
                  <th className="py-2 px-3">Họ tên</th>
                  <th className="py-2 px-3">Phạm vi</th>
                  <th className="py-2 px-3">Số QĐ</th>
                  <th className="py-2 px-3">Lý do</th>
                  <th className="py-2 px-3">Trạng thái</th>
                  <th className="py-2 px-3">Kiểm tra</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-hairline">
                {importRows.map((row) => (
                  <tr key={`${row.rowIndex}-${row.studentCode}`}>
                    <td className="py-2 px-3 font-mono font-bold text-ink-primary">
                      {row.studentCode}
                    </td>
                    <td className="py-2 px-3 text-ink-primary">{row.fullName || '—'}</td>
                    <td className="py-2 px-3 font-mono">
                      {row.exemptionScope === 'ALL_VOV'
                        ? 'ALL_VOV'
                        : row.exemptedLevels.join(', ')}
                    </td>
                    <td className="py-2 px-3 font-mono">{row.decisionNo || '—'}</td>
                    <td className="py-2 px-3 max-w-[200px] truncate">{row.reason || '—'}</td>
                    <td className="py-2 px-3">{row.status}</td>
                    <td className="py-2 px-3">
                      {row.matchedInMaster ? (
                        <StatusBadge variant="completed">Khớp Master</StatusBadge>
                      ) : (
                        <StatusBadge variant="warning" title={row.warning}>
                          Ngoài Master
                        </StatusBadge>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </ModalShell>

      {/* ==================== MODAL 4: SQL SETUP SCRIPT ==================== */}
      <ModalShell
        isOpen={isSqlModalOpen}
        onClose={() => setIsSqlModalOpen(false)}
        title="SQL Query tạo bảng VOV Exemptions & Storage Bucket"
        subtitle="Chạy 1 lần trong Supabase Dashboard → SQL Editor để bật lưu DB & upload bằng chứng miễn võ"
        icon={<Code2 className="w-4 h-4 text-brand-red" />}
        maxWidthClass="max-w-4xl"
        footer={
          <div className="flex items-center justify-end gap-2">
            <Button variant="outline" size="sm" onClick={handleCopySql}>
              {hasCopiedSql ? <Check className="w-3.5 h-3.5 text-status-completed" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{hasCopiedSql ? 'Đã sao chép SQL!' : 'Sao chép toàn bộ SQL'}</span>
            </Button>
            <Button variant="primary" size="sm" onClick={() => setIsSqlModalOpen(false)}>
              Đóng
            </Button>
          </div>
        }
      >
        <div className="space-y-3 text-xs">
          <div className="p-3.5 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline text-ink-secondary space-y-1">
            <div className="font-semibold text-ink-primary">Hướng dẫn triển khai nhanh:</div>
            <ol className="list-decimal list-inside space-y-1">
              <li>Mở <strong className="text-ink-primary">Supabase Dashboard → SQL Editor → New Query</strong>.</li>
              <li>Dán đoạn SQL bên dưới và nhấn <strong className="text-ink-primary">Run</strong> để tạo bảng <code className="font-mono text-ink-primary">public.vov_exemptions</code>, chính sách RLS và bucket Storage <code className="font-mono text-ink-primary">vov-evidence</code>.</li>
              <li>Quay lại tab <strong className="text-ink-primary">VOV management</strong> và nhấn nút Làm mới (<RefreshCw className="w-3 h-3 inline" />) để xác nhận kết nối Supabase.</li>
            </ol>
          </div>

          <pre className="p-4 bg-slate-950 text-emerald-300 rounded-[var(--radius-lg)] font-mono text-xs overflow-x-auto leading-relaxed border border-slate-800 max-h-[52vh]">
            {VOV_MANAGEMENT_SQL}
          </pre>
        </div>
      </ModalShell>
    </div>
  );
};
