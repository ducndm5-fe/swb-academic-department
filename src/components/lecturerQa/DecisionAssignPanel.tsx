import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardPaste,
  ExternalLink,
  Eye,
  FileText,
  FileUp,
  Loader2,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../AuthGate';
import { DecisionType } from '../../types';
import { CoreStudentDecisionRow } from '../../services/coreAcademicService';
import {
  DECISION_TYPE_META,
  StudentDecisionRecord,
  addStudentsToDecision,
  attachFileToDecision,
  createAndAssignDecision,
  deleteDecisionRecord,
  removeStudentFromDecision,
  renameDecisionFile,
  updateDecisionType,
  validateDecisionFile,
} from '../../services/studentDecisionService';
import { removeVietnameseAccents } from '../../utils/vietnamese';
import { Button, EmptyState, ModalShell, SectionCard, StatusBadge } from '../ui';
import { getStudentStatusVariant } from '../materialSupport/studentPoolUtils';
import {
  StudentMatchResult,
  formatDateTimeVi,
  formatDateVi,
  formatFileSize,
  isDeferPendingOrWaitingB2Status,
  isDoStatus,
  isGradOrWaitingStatus,
  isMajorCandidate,
  isRebackCandidate,
  parseAndMatchStudents,
} from './decisionUtils';

interface DecisionAssignPanelProps {
  students: CoreStudentDecisionRow[];
  records: StudentDecisionRecord[];
  hasDecisionColumns: boolean;
  hasRebackColumn: boolean;
  hasMajorColumn: boolean;
  hasDecisionTables: boolean;
  onRefreshAll: () => Promise<void>;
  onOpenSqlModal: () => void;
}

const DECISION_TYPES: DecisionType[] = ['NE', 'MAJOR', 'DO', 'REBACK', 'GRAD'];
const PICK_PAGE_SIZE = 50;

export const DecisionAssignPanel: React.FC<DecisionAssignPanelProps> = ({
  students,
  records,
  hasDecisionColumns,
  hasRebackColumn,
  hasMajorColumn,
  hasDecisionTables,
  onRefreshAll,
  onOpenSqlModal,
}) => {
  const { user } = useAuth();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Create form state
  const [decisionType, setDecisionType] = useState<DecisionType>('NE');
  const [decisionNumber, setDecisionNumber] = useState<string>('');
  const [title, setTitle] = useState<string>('');
  const [issuedDate, setIssuedDate] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [overwriteExisting, setOverwriteExisting] = useState<boolean>(true);

  // Smart student picker state
  const [assignMode, setAssignMode] = useState<'list' | 'paste'>('list');
  const [showAllStudents, setShowAllStudents] = useState<boolean>(false);
  const [onlyMissingCurrentType, setOnlyMissingCurrentType] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [intakeFilter, setIntakeFilter] = useState<string>('');
  const [majorFilter, setMajorFilter] = useState<string>('');
  const [selectedCodes, setSelectedCodes] = useState<Set<string>>(new Set());
  const [pickPage, setPickPage] = useState<number>(1);

  // Paste matcher state
  const [pasteInput, setPasteInput] = useState<string>('');
  const [matchResult, setMatchResult] = useState<StudentMatchResult | null>(null);

  // Submit feedback
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submitBanner, setSubmitBanner] = useState<{
    kind: 'success' | 'error';
    message: string;
  } | null>(null);

  // Repository filters & modals
  const [repoTypeFilter, setRepoTypeFilter] = useState<DecisionType | 'ALL'>('ALL');
  const [repoSearch, setRepoSearch] = useState<string>('');
  const [viewingRecordId, setViewingRecordId] = useState<string | null>(null);
  const [addPasteText, setAddPasteText] = useState<string>('');
  const [addMatchResult, setAddMatchResult] = useState<StudentMatchResult | null>(null);
  const [isUpdatingRecord, setIsUpdatingRecord] = useState<boolean>(false);
  const [deletingRecord, setDeletingRecord] = useState<StudentDecisionRecord | null>(null);
  const [clearValuesOnDelete, setClearValuesOnDelete] = useState<boolean>(true);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);
  const [editingFileTarget, setEditingFileTarget] = useState<{
    id: string;
    source: 'table' | 'modal';
  } | null>(null);
  const [editingFileName, setEditingFileName] = useState<string>('');
  const [isSavingFileName, setIsSavingFileName] = useState<boolean>(false);
  const [renameFileError, setRenameFileError] = useState<string | null>(null);
  const [editingTypeTarget, setEditingTypeTarget] = useState<{
    id: string;
    source: 'table' | 'modal';
  } | null>(null);
  const [editingTypeValue, setEditingTypeValue] = useState<DecisionType>('NE');
  const [isSavingType, setIsSavingType] = useState<boolean>(false);
  const [editTypeError, setEditTypeError] = useState<string | null>(null);
  const repoFileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingUploadRecord, setPendingUploadRecord] = useState<StudentDecisionRecord | null>(null);
  const [uploadingFileRecordId, setUploadingFileRecordId] = useState<string | null>(null);
  const [repoFileUploadError, setRepoFileUploadError] = useState<{
    id: string;
    message: string;
  } | null>(null);

  const studentByCode = useMemo(() => {
    const map = new Map<string, CoreStudentDecisionRow>();
    for (const s of students) map.set(s.student_code, s);
    return map;
  }, [students]);

  const intakeOptions = useMemo(() => {
    const set = new Set<string>();
    for (const s of students) {
      const intake = s.intake_course || s.intake;
      if (intake) set.add(intake);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a, 'vi', { numeric: true }));
  }, [students]);

  const majorOptions = useMemo(() => {
    const set = new Set<string>();
    for (const s of students) {
      if (s.major_intake) set.add(s.major_intake);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'vi'));
  }, [students]);

  const getCurrentDecisionValue = (s: CoreStudentDecisionRow, type: DecisionType): string => {
    if (type === 'NE') return s.decision_ne;
    if (type === 'MAJOR') return s.decision_major;
    if (type === 'DO') return s.decision_do;
    if (type === 'REBACK') return s.decision_reback;
    return s.decision_graduated;
  };

  // Smart candidate filter per decision type
  const smartCandidates = useMemo(() => {
    return students.filter((s) => {
      const hasCurrent = Boolean(getCurrentDecisionValue(s, decisionType));
      if (!showAllStudents) {
        const isHoldStatus = isDeferPendingOrWaitingB2Status(s.status);
        if (decisionType === 'NE') {
          if (hasCurrent) return false;
        } else if (decisionType === 'MAJOR') {
          if (!isMajorCandidate(s)) return false;
          if (onlyMissingCurrentType && hasCurrent) return false;
        } else if (decisionType === 'DO') {
          if (!isDoStatus(s.status) && !isHoldStatus) return false;
          if (onlyMissingCurrentType && hasCurrent) return false;
        } else if (decisionType === 'REBACK') {
          if (!isRebackCandidate(s) && !isHoldStatus) return false;
          if (onlyMissingCurrentType && hasCurrent) return false;
        } else if (decisionType === 'GRAD') {
          if (!isGradOrWaitingStatus(s.status) && !isHoldStatus) return false;
          if (onlyMissingCurrentType && hasCurrent) return false;
        }
      } else if (onlyMissingCurrentType && hasCurrent) {
        return false;
      }
      return true;
    });
  }, [students, decisionType, showAllStudents, onlyMissingCurrentType]);

  const filteredCandidates = useMemo(() => {
    const qNorm = removeVietnameseAccents(searchQuery).trim();
    const tokens = qNorm ? qNorm.split(/\s+/).filter(Boolean) : [];
    return smartCandidates.filter((s) => {
      const intake = s.intake_course || s.intake;
      if (intakeFilter && intake !== intakeFilter) return false;
      if (majorFilter && s.major_intake !== majorFilter) return false;
      if (tokens.length > 0) {
        const hay = removeVietnameseAccents(
          [s.student_code, s.student_code_au, s.full_name, s.student_login, s.status, intake, s.major_intake].join(' ')
        );
        if (!tokens.every((t) => hay.includes(t))) return false;
      }
      return true;
    });
  }, [smartCandidates, searchQuery, intakeFilter, majorFilter]);

  const pickTotalPages = Math.max(1, Math.ceil(filteredCandidates.length / PICK_PAGE_SIZE));
  const safePickPage = Math.min(pickPage, pickTotalPages);
  const pickPageRows = useMemo(() => {
    const start = (safePickPage - 1) * PICK_PAGE_SIZE;
    return filteredCandidates.slice(start, start + PICK_PAGE_SIZE);
  }, [filteredCandidates, safePickPage]);

  const handleChangeType = (nextType: DecisionType) => {
    setDecisionType(nextType);
    setShowAllStudents(false);
    setOnlyMissingCurrentType(true);
    setPickPage(1);
    setSubmitBanner(null);
  };

  const handlePickFile = (file: File | null) => {
    setFileError(null);
    if (!file) {
      setSelectedFile(null);
      return;
    }
    const err = validateDecisionFile(file);
    if (err) {
      setFileError(err);
      return;
    }
    setSelectedFile(file);
  };

  const handleToggleCode = (code: string) => {
    setSelectedCodes((prev) => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
  };

  const allPickPageSelected =
    pickPageRows.length > 0 && pickPageRows.every((s) => selectedCodes.has(s.student_code));

  const handleTogglePickPage = () => {
    setSelectedCodes((prev) => {
      const next = new Set(prev);
      if (allPickPageSelected) {
        for (const s of pickPageRows) next.delete(s.student_code);
      } else {
        for (const s of pickPageRows) next.add(s.student_code);
      }
      return next;
    });
  };

  const handleSelectAllFiltered = () => {
    setSelectedCodes((prev) => {
      const next = new Set(prev);
      for (const s of filteredCandidates) next.add(s.student_code);
      return next;
    });
  };

  const handleRunPasteMatch = () => {
    const result = parseAndMatchStudents(pasteInput, students);
    setMatchResult(result);
    if (result.matched.length > 0) {
      setSelectedCodes((prev) => {
        const next = new Set(prev);
        for (const m of result.matched) next.add(m.student.student_code);
        return next;
      });
    }
  };

  const handleSaveAndAssign = async () => {
    setSubmitBanner(null);
    if (
      !hasDecisionTables ||
      !hasDecisionColumns ||
      (decisionType === 'REBACK' && !hasRebackColumn) ||
      (decisionType === 'MAJOR' && !hasMajorColumn)
    ) {
      setSubmitBanner({
        kind: 'error',
        message:
          'Database chưa chạy đủ SQL migration cho cột MAJOR/REBACK hoặc bảng lưu quyết định. Vui lòng bấm "Xem & copy SQL" và chạy 1 lần trong Supabase SQL Editor.',
      });
      return;
    }
    const cleanNum = decisionNumber.trim();
    if (!cleanNum) {
      setSubmitBanner({ kind: 'error', message: 'Vui lòng nhập hoặc paste số quyết định.' });
      return;
    }
    if (selectedCodes.size === 0 && !selectedFile) {
      setSubmitBanner({
        kind: 'error',
        message: 'Hãy chọn ít nhất 1 sinh viên để gán hoặc đính kèm file quyết định.',
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await createAndAssignDecision({
        decision_number: cleanNum,
        decision_type: decisionType,
        title: title.trim(),
        issued_date: issuedDate.trim(),
        notes: notes.trim(),
        file: selectedFile,
        student_codes: Array.from(selectedCodes),
        created_by_email: user?.email || undefined,
        overwriteExisting,
      });

      setSubmitBanner({
        kind: 'success',
        message: res.mergedIntoExisting
          ? `Đã gộp vào QĐ ${res.record.decision_type} "${res.record.decision_number}" đã có sẵn (không tạo trùng)${
              res.record.file_name ? ` (file: ${res.record.file_name})` : ''
            }${res.newStudentsLinked > 0 ? `, thêm ${res.newStudentsLinked} SV mới` : ''}.`
          : `Đã lưu quyết định ${res.record.decision_type} "${res.record.decision_number}"${
              res.record.file_name ? ` (file: ${res.record.file_name})` : ''
            } và gán cho ${res.record.student_codes.length} sinh viên.`,
      });

      // Reset form fields while keeping selected type
      setDecisionNumber('');
      setTitle('');
      setIssuedDate('');
      setNotes('');
      setSelectedFile(null);
      setSelectedCodes(new Set());
      setPasteInput('');
      setMatchResult(null);
      if (fileInputRef.current) fileInputRef.current.value = '';

      await onRefreshAll();
    } catch (err: any) {
      setSubmitBanner({
        kind: 'error',
        message: err?.message || 'Có lỗi xảy ra khi lưu quyết định.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Repository filtering
  const filteredRecords = useMemo(() => {
    const qNorm = removeVietnameseAccents(repoSearch).trim();
    return records.filter((rec) => {
      if (repoTypeFilter !== 'ALL' && rec.decision_type !== repoTypeFilter) return false;
      if (qNorm) {
        const hay = removeVietnameseAccents(
          [
            rec.decision_number,
            rec.decision_type,
            rec.title,
            rec.notes,
            rec.file_name,
            ...rec.student_codes,
          ].join(' ')
        );
        if (!hay.includes(qNorm)) return false;
      }
      return true;
    });
  }, [records, repoTypeFilter, repoSearch]);

  const viewingRecord = useMemo(
    () => (viewingRecordId ? records.find((r) => r.id === viewingRecordId) || null : null),
    [records, viewingRecordId]
  );

  const handleAddMoreStudentsToRecord = async () => {
    if (!viewingRecord) return;
    const res = parseAndMatchStudents(addPasteText, students);
    setAddMatchResult(res);
    if (res.matched.length === 0) return;

    setIsUpdatingRecord(true);
    try {
      await addStudentsToDecision(
        viewingRecord,
        res.matched.map((m) => m.student.student_code),
        user?.email || undefined
      );
      setAddPasteText('');
      await onRefreshAll();
    } catch (err: any) {
      setSubmitBanner({ kind: 'error', message: err?.message || 'Lỗi khi gắn thêm SV.' });
    } finally {
      setIsUpdatingRecord(false);
    }
  };

  const handleRemoveOneFromRecord = async (code: string) => {
    if (!viewingRecord) return;
    setIsUpdatingRecord(true);
    try {
      await removeStudentFromDecision(viewingRecord, code, true);
      await onRefreshAll();
    } finally {
      setIsUpdatingRecord(false);
    }
  };

  const handleConfirmDeleteRecord = async () => {
    if (!deletingRecord) return;
    setIsDeleting(true);
    try {
      await deleteDecisionRecord(deletingRecord, clearValuesOnDelete);
      if (viewingRecordId === deletingRecord.id) setViewingRecordId(null);
      setDeletingRecord(null);
      await onRefreshAll();
    } catch (err: any) {
      setSubmitBanner({ kind: 'error', message: err?.message || 'Không thể xóa quyết định.' });
    } finally {
      setIsDeleting(false);
    }
  };

  const handleStartRenameFile = (rec: StudentDecisionRecord, source: 'table' | 'modal') => {
    setRenameFileError(null);
    setEditingFileTarget({ id: rec.id, source });
    setEditingFileName(rec.file_name || '');
  };

  const handleCancelRenameFile = () => {
    setEditingFileTarget(null);
    setEditingFileName('');
    setRenameFileError(null);
  };

  const handleSaveRenameFile = async (rec: StudentDecisionRecord) => {
    const trimmed = editingFileName.trim();
    if (!trimmed) {
      setRenameFileError('Tên file không được để trống.');
      return;
    }
    if (trimmed === (rec.file_name || '').trim()) {
      handleCancelRenameFile();
      return;
    }
    setIsSavingFileName(true);
    setRenameFileError(null);
    try {
      await renameDecisionFile(rec, trimmed);
      setEditingFileTarget(null);
      setEditingFileName('');
      await onRefreshAll();
    } catch (err: any) {
      setRenameFileError(err?.message || 'Không thể đổi tên file.');
    } finally {
      setIsSavingFileName(false);
    }
  };

  const handleStartEditType = (rec: StudentDecisionRecord, source: 'table' | 'modal') => {
    setEditTypeError(null);
    setEditingTypeTarget({ id: rec.id, source });
    setEditingTypeValue(rec.decision_type);
  };

  const handleCancelEditType = () => {
    setEditingTypeTarget(null);
    setEditTypeError(null);
  };

  const handleSaveEditType = async (rec: StudentDecisionRecord) => {
    if (editingTypeValue === rec.decision_type) {
      handleCancelEditType();
      return;
    }
    if (
      !hasDecisionColumns ||
      (editingTypeValue === 'MAJOR' && !hasMajorColumn) ||
      (editingTypeValue === 'REBACK' && !hasRebackColumn)
    ) {
      setEditTypeError(
        `Database chưa có cột ${editingTypeValue}. Vui lòng chạy SQL migration trước.`
      );
      return;
    }
    setIsSavingType(true);
    setEditTypeError(null);
    try {
      const oldType = rec.decision_type;
      const res = await updateDecisionType(rec, editingTypeValue, true);
      setEditingTypeTarget(null);
      setSubmitBanner({
        kind: 'success',
        message: `Đã đổi loại QĐ "${rec.decision_number}" từ ${oldType} sang ${editingTypeValue}${
          res.updatedStudents > 0 ? ` và đồng bộ cho ${res.updatedStudents} sinh viên.` : '.'
        }`,
      });
      await onRefreshAll();
    } catch (err: any) {
      setEditTypeError(err?.message || 'Không thể đổi loại quyết định.');
    } finally {
      setIsSavingType(false);
    }
  };

  const handleTriggerUploadForRecord = (rec: StudentDecisionRecord) => {
    setRepoFileUploadError(null);
    setPendingUploadRecord(rec);
    if (repoFileInputRef.current) {
      repoFileInputRef.current.value = '';
      repoFileInputRef.current.click();
    }
  };

  const handleRepoFileSelected = async (file: File | null) => {
    const rec = pendingUploadRecord;
    setPendingUploadRecord(null);
    if (!rec || !file) return;

    const validationErr = validateDecisionFile(file);
    if (validationErr) {
      setRepoFileUploadError({ id: rec.id, message: validationErr });
      return;
    }

    setUploadingFileRecordId(rec.id);
    setRepoFileUploadError(null);
    try {
      const uploaded = await attachFileToDecision(rec, file);
      setSubmitBanner({
        kind: 'success',
        message: `Đã upload bổ sung file "${uploaded.file_name}" cho QĐ ${rec.decision_type} "${rec.decision_number}".`,
      });
      await onRefreshAll();
    } catch (err: any) {
      setRepoFileUploadError({
        id: rec.id,
        message: err?.message || 'Không thể upload file bổ sung.',
      });
    } finally {
      setUploadingFileRecordId(null);
      if (repoFileInputRef.current) repoFileInputRef.current.value = '';
    }
  };

  const activeMeta = DECISION_TYPE_META[decisionType];

  return (
    <div className="space-y-4">
      {/* Missing SQL setup notice */}
      {(!hasDecisionTables || !hasDecisionColumns || !hasRebackColumn || !hasMajorColumn) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold">
                Cần chạy SQL migration để kích hoạt cột MAJOR/REBACK, cập nhật constraint và bảng lưu quyết định.
              </div>
              <div className="text-amber-800 mt-0.5">
                File <code className="font-mono">supabase/core_students_decisions.sql</code> sẽ đảm bảo{' '}
                <code className="font-mono">decision_major</code>,{' '}
                <code className="font-mono">decision_reback</code>, bảng{' '}
                <code className="font-mono">student_decisions</code> và bucket{' '}
                <code className="font-mono">student-decisions</code>.
              </div>
            </div>
          </div>
          <Button variant="outline" size="sm" onClick={onOpenSqlModal}>
            Xem &amp; copy SQL
          </Button>
        </div>
      )}

      {/* Create & Assign Card */}
      <SectionCard className="space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="w-8 h-8 rounded-[var(--radius-md)] bg-indigo-50 border border-indigo-200 flex items-center justify-center shrink-0 mt-0.5">
              <FileUp className="w-4 h-4 text-indigo-600" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-ink-primary">
                Upload &amp; gán quyết định mới
              </h2>
              <p className="text-xs text-ink-secondary mt-0.5">
                Chọn loại quyết định, paste số QĐ, đính kèm file (PDF/DOCX/ảnh) và gán sinh viên bằng danh sách lọc thông minh hoặc paste hàng loạt MSSV/tên.
              </p>
            </div>
          </div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[var(--radius-sm)] bg-indigo-50 border border-indigo-200 text-[11px] font-semibold text-indigo-700">
            <Users className="w-3.5 h-3.5" />
            Đang chọn: <span className="font-mono tabular-nums">{selectedCodes.size}</span> SV
          </div>
        </div>

        {/* Step 1: Decision type selector */}
        <div className="space-y-2">
          <div className="text-xs font-semibold text-ink-primary">1. Chọn loại quyết định</div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
            {DECISION_TYPES.map((type) => {
              const meta = DECISION_TYPE_META[type];
              const isActive = decisionType === type;
              return (
                <button
                  key={type}
                  type="button"
                  onClick={() => handleChangeType(type)}
                  className={`text-left rounded-[var(--radius-md)] border px-3 py-2.5 transition-colors cursor-pointer ${
                    isActive
                      ? meta.activeBtnClass
                      : 'border-border-hairline bg-surface hover:border-slate-300 text-ink-primary'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold tracking-wide">{meta.shortLabel}</span>
                    {isActive && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                  </div>
                  <div
                    className={`text-[11px] mt-0.5 leading-snug ${
                      isActive ? 'text-white/90' : 'text-ink-secondary'
                    }`}
                  >
                    {meta.label.replace(/\s*\([^)]*\)$/, '')}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Step 2: Decision metadata + File upload */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 space-y-3">
            <div className="text-xs font-semibold text-ink-primary">2. Thông tin quyết định</div>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <div className="sm:col-span-7 space-y-1">
                <label className="block text-[11px] font-medium text-ink-secondary">
                  Số quyết định <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  value={decisionNumber}
                  onChange={(e) => setDecisionNumber(e.target.value)}
                  placeholder="Ví dụ: 123/QĐ-ĐHFPT hoặc QĐ-NE-2026-01"
                  className="w-full h-9 px-3 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-xs font-mono text-ink-primary focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>
              <div className="sm:col-span-5 space-y-1">
                <label className="block text-[11px] font-medium text-ink-secondary">
                  Ngày ban hành (tùy chọn)
                </label>
                <input
                  type="date"
                  value={issuedDate}
                  onChange={(e) => setIssuedDate(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-xs text-ink-primary focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>
              <div className="sm:col-span-6 space-y-1">
                <label className="block text-[11px] font-medium text-ink-secondary">
                  Tiêu đề ngắn (tùy chọn)
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={`Ví dụ: Đợt ${decisionType} Fall 2026`}
                  className="w-full h-9 px-3 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-xs text-ink-primary focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>
              <div className="sm:col-span-6 space-y-1">
                <label className="block text-[11px] font-medium text-ink-secondary">
                  Ghi chú (tùy chọn)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ghi chú nội bộ..."
                  className="w-full h-9 px-3 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-xs text-ink-primary focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-ink-secondary cursor-pointer">
              <input
                type="checkbox"
                checked={overwriteExisting}
                onChange={(e) => setOverwriteExisting(e.target.checked)}
                className="rounded border-border-hairline text-indigo-600 focus:ring-indigo-500/30"
              />
              <span>
                Gộp thêm nếu sinh viên đã có QĐ {decisionType} trước đó (giữ lại QĐ cũ)
              </span>
            </label>
          </div>

          <div className="lg:col-span-5 space-y-2">
            <div className="text-xs font-semibold text-ink-primary">
              File quyết định (lưu lên Supabase Storage)
            </div>
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                const f = e.dataTransfer.files?.[0] || null;
                handlePickFile(f);
              }}
              className={`rounded-[var(--radius-md)] border-2 border-dashed px-4 py-4 transition-colors text-center ${
                isDragging
                  ? 'border-indigo-500 bg-indigo-50/70'
                  : selectedFile
                  ? 'border-emerald-300 bg-emerald-50/40'
                  : 'border-border-hairline bg-surface-subtle/50 hover:border-indigo-300'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.webp"
                className="hidden"
                onChange={(e) => handlePickFile(e.target.files?.[0] || null)}
              />
              {selectedFile ? (
                <div className="flex items-center justify-between gap-2 text-left">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <FileText className="w-5 h-5 text-emerald-600 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-ink-primary truncate">
                        {selectedFile.name}
                      </div>
                      <div className="text-[11px] text-ink-muted font-mono">
                        {formatFileSize(selectedFile.size)}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedFile(null);
                      if (fileInputRef.current) fileInputRef.current.value = '';
                    }}
                    className="p-1 text-ink-muted hover:text-rose-600 cursor-pointer"
                    aria-label="Gỡ file"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <Upload className="w-5 h-5 text-indigo-500 mx-auto" />
                  <div className="text-xs text-ink-secondary">
                    Kéo thả file vào đây hoặc{' '}
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="font-semibold text-indigo-700 hover:underline cursor-pointer"
                    >
                      chọn từ máy tính
                    </button>
                  </div>
                  <div className="text-[11px] text-ink-muted">
                    PDF, DOC, DOCX, XLS, XLSX, JPG, PNG (tối đa 20MB · tùy chọn)
                  </div>
                </div>
              )}
            </div>
            {fileError && (
              <div className="text-[11px] text-rose-700 flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                {fileError}
              </div>
            )}
          </div>
        </div>

        {/* Step 3: Smart Student Picker */}
        <div className="pt-4 border-t border-border-hairline space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-ink-primary">
                3. Gán sinh viên vào quyết định {decisionType}
              </div>
              <div className="text-[11px] text-ink-muted flex items-center gap-1 mt-0.5">
                <Sparkles className="w-3 h-3 text-indigo-500" />
                {activeMeta.description}
              </div>
            </div>

            <div className="inline-flex rounded-[var(--radius-sm)] border border-border-hairline bg-surface-subtle p-0.5">
              <button
                type="button"
                onClick={() => setAssignMode('list')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[var(--radius-sm)] text-[11px] font-semibold transition-colors cursor-pointer ${
                  assignMode === 'list'
                    ? 'bg-surface text-indigo-700 shadow-xs'
                    : 'text-ink-secondary hover:text-ink-primary'
                }`}
              >
                <Users className="w-3 h-3" />
                Tick từ danh sách ({filteredCandidates.length})
              </button>
              <button
                type="button"
                onClick={() => setAssignMode('paste')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[var(--radius-sm)] text-[11px] font-semibold transition-colors cursor-pointer ${
                  assignMode === 'paste'
                    ? 'bg-surface text-indigo-700 shadow-xs'
                    : 'text-ink-secondary hover:text-ink-primary'
                }`}
              >
                <ClipboardPaste className="w-3 h-3" />
                Paste danh sách MSSV / Tên
              </button>
            </div>
          </div>

          {assignMode === 'paste' ? (
            <div className="space-y-3">
              <textarea
                value={pasteInput}
                onChange={(e) => setPasteInput(e.target.value)}
                rows={5}
                placeholder={`Paste mỗi dòng 1 MSSV VN hoặc họ tên (có thể copy thẳng từ Excel/Google Sheet):\nSWD00139\nNguyễn Văn An\nPSWD00231, Tran Thi Binh`}
                className="w-full p-3 rounded-[var(--radius-md)] border border-border-hairline bg-surface text-xs font-mono text-ink-primary focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="navy"
                  size="sm"
                  onClick={handleRunPasteMatch}
                  disabled={!pasteInput.trim()}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Khớp &amp; tự tick chọn
                </Button>
                {matchResult && (
                  <span className="text-[11px] text-ink-secondary">
                    Khớp <strong className="text-emerald-700">{matchResult.matched.length}</strong> · Trùng tên{' '}
                    <strong className="text-amber-700">{matchResult.ambiguous.length}</strong> · Không tìm thấy{' '}
                    <strong className="text-rose-700">{matchResult.unmatched.length}</strong>
                  </span>
                )}
              </div>

              {matchResult && (matchResult.ambiguous.length > 0 || matchResult.unmatched.length > 0) && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {matchResult.ambiguous.length > 0 && (
                    <div className="rounded-[var(--radius-md)] border border-amber-200 bg-amber-50/70 p-3 space-y-2">
                      <div className="text-[11px] font-semibold text-amber-900">
                        Trùng tên — chọn đúng sinh viên:
                      </div>
                      {matchResult.ambiguous.map((item) => (
                        <div key={item.raw} className="space-y-1 text-[11px]">
                          <div className="font-medium text-amber-900">"{item.raw}"</div>
                          <div className="flex flex-wrap gap-1">
                            {item.candidates.map((cand) => {
                              const checked = selectedCodes.has(cand.student_code);
                              return (
                                <button
                                  key={cand.student_code}
                                  type="button"
                                  onClick={() => handleToggleCode(cand.student_code)}
                                  className={`px-2 py-0.5 rounded border text-[11px] font-mono cursor-pointer ${
                                    checked
                                      ? 'bg-emerald-600 text-white border-emerald-600'
                                      : 'bg-surface border-amber-300 text-ink-primary hover:border-indigo-400'
                                  }`}
                                >
                                  {checked ? '✓ ' : '+ '}
                                  {cand.student_code} ({cand.intake_course || cand.status || '—'})
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  {matchResult.unmatched.length > 0 && (
                    <div className="rounded-[var(--radius-md)] border border-rose-200 bg-rose-50/70 p-3 space-y-1.5">
                      <div className="text-[11px] font-semibold text-rose-800">
                        Không tìm thấy trong core_students ({matchResult.unmatched.length}):
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {matchResult.unmatched.map((u) => (
                          <span
                            key={u}
                            className="px-1.5 py-0.5 rounded bg-white border border-rose-200 font-mono text-[11px] text-rose-700"
                          >
                            {u}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              {/* Smart list filter controls */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
                <div className="md:col-span-5 relative">
                  <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setPickPage(1);
                    }}
                    placeholder="Tìm tên, MSSV VN, AU, status..."
                    className="w-full h-8 pl-8 pr-7 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-xs text-ink-primary focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setPickPage(1);
                      }}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink-primary cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
                <div className="md:col-span-3">
                  <select
                    value={intakeFilter}
                    onChange={(e) => {
                      setIntakeFilter(e.target.value);
                      setPickPage(1);
                    }}
                    className="w-full h-8 px-2 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-xs text-ink-primary"
                  >
                    <option value="">Tất cả khóa (Intake)</option>
                    {intakeOptions.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="md:col-span-4">
                  <select
                    value={majorFilter}
                    onChange={(e) => {
                      setMajorFilter(e.target.value);
                      setPickPage(1);
                    }}
                    className="w-full h-8 px-2 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-xs text-ink-primary"
                  >
                    <option value="">Tất cả ngành (Major)</option>
                    {majorOptions.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-secondary">
                <div className="flex flex-wrap items-center gap-4">
                  {decisionType !== 'NE' && (
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={onlyMissingCurrentType}
                        onChange={(e) => {
                          setOnlyMissingCurrentType(e.target.checked);
                          setPickPage(1);
                        }}
                        className="rounded border-border-hairline text-indigo-600"
                      />
                      Chỉ hiện chưa có QĐ {decisionType}
                    </label>
                  )}
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showAllStudents}
                      onChange={(e) => {
                        setShowAllStudents(e.target.checked);
                        setPickPage(1);
                      }}
                      className="rounded border-border-hairline text-indigo-600"
                    />
                    Mở rộng: hiện tất cả SV (bỏ lọc gợi ý)
                  </label>
                </div>
                <div className="flex items-center gap-3">
                  {filteredCandidates.length > 0 && filteredCandidates.length <= 500 && (
                    <button
                      type="button"
                      onClick={handleSelectAllFiltered}
                      className="font-medium text-indigo-700 hover:underline cursor-pointer"
                    >
                      Chọn tất cả {filteredCandidates.length} SV đang lọc
                    </button>
                  )}
                  {selectedCodes.size > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedCodes(new Set())}
                      className="text-rose-600 hover:underline cursor-pointer"
                    >
                      Bỏ chọn hết ({selectedCodes.size})
                    </button>
                  )}
                </div>
              </div>

              {/* Candidate table */}
              <div className="rounded-[var(--radius-md)] border border-border-hairline overflow-hidden">
                <div className="max-h-[340px] overflow-auto">
                  <table className="w-full min-w-[700px] text-left border-collapse text-xs">
                    <thead className="sticky top-0 bg-surface-subtle border-b border-border-hairline text-[11px] font-semibold text-ink-secondary">
                      <tr>
                        <th className="w-10 px-3 py-2 text-center">
                          <input
                            type="checkbox"
                            checked={allPickPageSelected}
                            onChange={handleTogglePickPage}
                            className="rounded border-border-hairline text-indigo-600"
                          />
                        </th>
                        <th className="px-3 py-2">Student</th>
                        <th className="px-3 py-2 w-[115px]">std.id vn</th>
                        <th className="px-3 py-2">status</th>
                        <th className="px-3 py-2 w-[135px]">QĐ {decisionType} hiện tại</th>
                        {decisionType === 'MAJOR' && (
                          <th className="px-3 py-2 w-[130px]">QĐ NE cũ</th>
                        )}
                        {decisionType === 'REBACK' && (
                          <th className="px-3 py-2 w-[130px]">QĐ DO cũ</th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-hairline">
                      {pickPageRows.length === 0 ? (
                        <tr>
                          <td
                            colSpan={decisionType === 'REBACK' || decisionType === 'MAJOR' ? 6 : 5}
                            className="px-4 py-8 text-center text-ink-muted"
                          >
                            Không có sinh viên phù hợp bộ lọc gợi ý. Bật &ldquo;Mở rộng: hiện tất cả SV&rdquo; để tìm rộng hơn.
                          </td>
                        </tr>
                      ) : (
                        pickPageRows.map((s) => {
                          const checked = selectedCodes.has(s.student_code);
                          const currentVal = getCurrentDecisionValue(s, decisionType);
                          return (
                            <tr
                              key={s.student_code}
                              onClick={() => handleToggleCode(s.student_code)}
                              className={`cursor-pointer transition-colors ${
                                checked ? 'bg-indigo-50/70' : 'hover:bg-surface-subtle/60'
                              }`}
                            >
                              <td className="px-3 py-2 text-center">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => handleToggleCode(s.student_code)}
                                  onClick={(e) => e.stopPropagation()}
                                  className="rounded border-border-hairline text-indigo-600"
                                />
                              </td>
                              <td className="px-3 py-2">
                                <div className="font-medium text-ink-primary">
                                  {s.full_name || '—'}
                                </div>
                                <div className="text-[11px] text-ink-muted">
                                  {[s.intake_course || s.intake, s.major_intake]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </div>
                              </td>
                              <td className="px-3 py-2 font-mono text-ink-primary">
                                {s.student_code}
                              </td>
                              <td className="px-3 py-2">
                                {s.status ? (
                                  <StatusBadge variant={getStudentStatusVariant(s.status)}>
                                    {s.status}
                                  </StatusBadge>
                                ) : (
                                  <span className="text-ink-muted">—</span>
                                )}
                              </td>
                              <td className="px-3 py-2 font-mono text-[11px] text-ink-secondary">
                                {currentVal || <span className="text-ink-muted">Chưa có</span>}
                              </td>
                              {decisionType === 'MAJOR' && (
                                <td className="px-3 py-2 font-mono text-[11px] text-blue-700">
                                  {s.decision_ne || <span className="text-ink-muted">—</span>}
                                </td>
                              )}
                              {decisionType === 'REBACK' && (
                                <td className="px-3 py-2 font-mono text-[11px] text-rose-700">
                                  {s.decision_do || <span className="text-ink-muted">—</span>}
                                </td>
                              )}
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
                {pickTotalPages > 1 && (
                  <div className="flex items-center justify-between px-3 py-2 border-t border-border-hairline bg-surface-subtle/40 text-[11px] text-ink-secondary">
                    <span>
                      Trang {safePickPage}/{pickTotalPages} ({filteredCandidates.length} SV)
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={safePickPage <= 1}
                        onClick={() => setPickPage((p) => Math.max(1, p - 1))}
                        className="px-2 py-0.5 rounded border border-border-hairline bg-surface disabled:opacity-40 cursor-pointer"
                      >
                        Trước
                      </button>
                      <button
                        type="button"
                        disabled={safePickPage >= pickTotalPages}
                        onClick={() => setPickPage((p) => Math.min(pickTotalPages, p + 1))}
                        className="px-2 py-0.5 rounded border border-border-hairline bg-surface disabled:opacity-40 cursor-pointer"
                      >
                        Sau
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Selected chips preview */}
          {selectedCodes.size > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 rounded-[var(--radius-md)] border border-indigo-200/80 bg-indigo-50/40 px-3 py-2">
              <span className="text-[11px] font-semibold text-indigo-800 mr-1">
                Đã chọn ({selectedCodes.size}):
              </span>
              {Array.from(selectedCodes)
                .slice(0, 18)
                .map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => handleToggleCode(code)}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white border border-indigo-200 font-mono text-[11px] text-indigo-900 hover:border-rose-300 cursor-pointer"
                    title="Nhấn để bỏ chọn"
                  >
                    {code}
                    <X className="w-2.5 h-2.5 text-ink-muted" />
                  </button>
                ))}
              {selectedCodes.size > 18 && (
                <span className="text-[11px] text-indigo-700 font-medium">
                  +{selectedCodes.size - 18} SV khác
                </span>
              )}
            </div>
          )}
        </div>

        {/* Feedback & Submit */}
        {submitBanner && (
          <div
            className={`flex items-start gap-2 rounded-[var(--radius-md)] border px-3.5 py-2.5 text-xs ${
              submitBanner.kind === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-rose-200 bg-rose-50 text-rose-800'
            }`}
          >
            {submitBanner.kind === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span>{submitBanner.message}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-border-hairline">
          <Button
            variant="navy"
            size="md"
            disabled={isSubmitting || !decisionNumber.trim()}
            onClick={() => void handleSaveAndAssign()}
          >
            {isSubmitting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <FileUp className="w-4 h-4" />
            )}
            {isSubmitting
              ? 'Đang lưu & upload...'
              : `Lưu QĐ ${decisionType}${selectedCodes.size > 0 ? ` & gán ${selectedCodes.size} SV` : ''}`}
          </Button>
        </div>
      </SectionCard>

      {/* Saved Decisions Repository */}
      <SectionCard className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-ink-primary">
              Kho quyết định đã lưu ({filteredRecords.length})
            </h2>
            <p className="text-[11px] text-ink-muted">
              Xem/tải file quyết định, mở danh sách sinh viên đã gán, gắn thêm hoặc xóa quyết định.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-[var(--radius-sm)] border border-border-hairline bg-surface-subtle p-0.5">
              {(['ALL', ...DECISION_TYPES] as Array<DecisionType | 'ALL'>).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setRepoTypeFilter(t)}
                  className={`px-2 py-1 rounded-[var(--radius-sm)] text-[11px] font-semibold cursor-pointer ${
                    repoTypeFilter === t
                      ? 'bg-surface text-ink-primary shadow-xs'
                      : 'text-ink-secondary hover:text-ink-primary'
                  }`}
                >
                  {t === 'ALL' ? 'Tất cả' : t}
                </button>
              ))}
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={repoSearch}
                onChange={(e) => setRepoSearch(e.target.value)}
                placeholder="Tìm số QĐ, file, MSSV..."
                className="h-8 w-48 pl-8 pr-2.5 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-xs"
              />
            </div>
          </div>
        </div>

        {filteredRecords.length === 0 ? (
          <EmptyState
            icon={<FileText className="w-5 h-5 text-ink-muted" />}
            title="Chưa có quyết định nào được lưu"
            description="Hãy điền số quyết định, đính kèm file (nếu có) và chọn sinh viên ở khung phía trên để tạo quyết định đầu tiên."
          />
        ) : (
          <div className="overflow-x-auto -mx-4 sm:-mx-5">
            <table className="w-full min-w-[820px] text-left border-collapse text-xs">
              <thead>
                <tr className="border-y border-border-hairline bg-surface-subtle text-[11px] font-semibold text-ink-secondary uppercase tracking-wide">
                  <th className="px-3 py-2 w-[128px]">Loại</th>
                  <th className="px-3 py-2 min-w-[160px]">Số quyết định</th>
                  <th className="px-3 py-2 min-w-[180px]">Tiêu đề / Ngày ban hành</th>
                  <th className="px-3 py-2 min-w-[170px]">File đính kèm</th>
                  <th className="px-3 py-2 w-[90px] text-center">Số SV</th>
                  <th className="px-3 py-2 w-[150px] text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-hairline">
                {filteredRecords.map((rec) => {
                  const meta = DECISION_TYPE_META[rec.decision_type];
                  return (
                    <tr key={rec.id} className="hover:bg-surface-subtle/60">
                      <td className="px-3 py-2.5">
                        {editingTypeTarget?.id === rec.id &&
                        editingTypeTarget.source === 'table' ? (
                          <div className="space-y-1">
                            <div className="flex items-center gap-1">
                              <select
                                value={editingTypeValue}
                                disabled={isSavingType}
                                autoFocus
                                onChange={(e) => setEditingTypeValue(e.target.value as DecisionType)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    void handleSaveEditType(rec);
                                  } else if (e.key === 'Escape') {
                                    handleCancelEditType();
                                  }
                                }}
                                className="h-7 px-1.5 rounded-[var(--radius-sm)] border border-indigo-400 bg-surface text-[11px] font-semibold text-ink-primary focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                              >
                                {DECISION_TYPES.map((t) => (
                                  <option key={t} value={t}>
                                    {t}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                disabled={isSavingType}
                                onClick={() => void handleSaveEditType(rec)}
                                title="Lưu loại quyết định"
                                aria-label="Lưu loại quyết định"
                                className="inline-flex items-center justify-center w-6 h-6 rounded-[var(--radius-sm)] bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer shrink-0"
                              >
                                {isSavingType ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <Check className="w-3 h-3" />
                                )}
                              </button>
                              <button
                                type="button"
                                disabled={isSavingType}
                                onClick={handleCancelEditType}
                                title="Hủy"
                                aria-label="Hủy sửa loại quyết định"
                                className="inline-flex items-center justify-center w-6 h-6 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-ink-secondary hover:text-ink-primary disabled:opacity-50 cursor-pointer shrink-0"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                            {editTypeError && (
                              <div className="text-[10px] text-rose-600 leading-snug max-w-[170px]">
                                {editTypeError}
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-[var(--radius-sm)] border text-[10px] font-bold ${meta.badgeClass}`}
                            >
                              {meta.shortLabel}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleStartEditType(rec, 'table')}
                              title="Sửa loại quyết định"
                              aria-label={`Sửa loại quyết định ${rec.decision_number}`}
                              className="p-1 rounded text-ink-muted hover:text-indigo-700 hover:bg-indigo-50 transition-colors cursor-pointer shrink-0"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 font-mono font-semibold text-ink-primary">
                        {rec.decision_number}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="text-ink-primary">{rec.title || rec.notes || '—'}</div>
                        <div className="text-[11px] text-ink-muted">
                          {rec.issued_date ? `Ban hành: ${formatDateVi(rec.issued_date)}` : `Lưu: ${formatDateTimeVi(rec.created_at)}`}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        {rec.file_url ? (
                          editingFileTarget?.id === rec.id &&
                          editingFileTarget.source === 'table' ? (
                            <div className="space-y-1 max-w-[260px]">
                              <div className="flex items-center gap-1">
                                <input
                                  type="text"
                                  value={editingFileName}
                                  disabled={isSavingFileName}
                                  autoFocus
                                  onChange={(e) => setEditingFileName(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      void handleSaveRenameFile(rec);
                                    } else if (e.key === 'Escape') {
                                      handleCancelRenameFile();
                                    }
                                  }}
                                  placeholder="Nhập tên file mới..."
                                  className="h-7 flex-1 min-w-[140px] px-2 rounded-[var(--radius-sm)] border border-indigo-400 bg-surface text-xs text-ink-primary focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                                />
                                <button
                                  type="button"
                                  disabled={isSavingFileName}
                                  onClick={() => void handleSaveRenameFile(rec)}
                                  title="Lưu tên file"
                                  aria-label="Lưu tên file"
                                  className="inline-flex items-center justify-center w-7 h-7 rounded-[var(--radius-sm)] bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer shrink-0"
                                >
                                  {isSavingFileName ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <Check className="w-3.5 h-3.5" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  disabled={isSavingFileName}
                                  onClick={handleCancelRenameFile}
                                  title="Hủy"
                                  aria-label="Hủy sửa tên file"
                                  className="inline-flex items-center justify-center w-7 h-7 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-ink-secondary hover:text-ink-primary disabled:opacity-50 cursor-pointer shrink-0"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                              {renameFileError && (
                                <div className="text-[11px] text-rose-600">{renameFileError}</div>
                              )}
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1.5 max-w-[240px]">
                              <a
                                href={rec.file_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 text-indigo-700 hover:underline min-w-0"
                                title={rec.file_name}
                              >
                                <FileText className="w-3.5 h-3.5 shrink-0" />
                                <span className="truncate">{rec.file_name || 'Xem file'}</span>
                                <ExternalLink className="w-3 h-3 shrink-0" />
                              </a>
                              <button
                                type="button"
                                onClick={() => handleStartRenameFile(rec, 'table')}
                                title="Sửa tên file"
                                aria-label={`Sửa tên file ${rec.file_name || ''}`}
                                className="p-1 rounded text-ink-muted hover:text-indigo-700 hover:bg-indigo-50 transition-colors cursor-pointer shrink-0"
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                            </div>
                          )
                        ) : (
                          <div className="space-y-1">
                            <button
                              type="button"
                              disabled={uploadingFileRecordId === rec.id}
                              onClick={() => handleTriggerUploadForRecord(rec)}
                              className="inline-flex items-center gap-1.5 px-2 py-1 rounded-[var(--radius-sm)] border border-indigo-200 bg-indigo-50/70 text-indigo-700 hover:bg-indigo-100 hover:border-indigo-300 text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-60"
                            >
                              {uploadingFileRecordId === rec.id ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Upload className="w-3 h-3" />
                              )}
                              {uploadingFileRecordId === rec.id
                                ? 'Đang upload...'
                                : 'Upload file'}
                            </button>
                            {repoFileUploadError?.id === rec.id && (
                              <div className="text-[10px] text-rose-600 max-w-[200px] leading-snug">
                                {repoFileUploadError.message}
                              </div>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-center font-mono font-semibold text-ink-primary">
                        {rec.student_codes.length}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setViewingRecordId(rec.id);
                              setAddPasteText('');
                              setAddMatchResult(null);
                            }}
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Chi tiết
                          </Button>
                          <Button
                            variant="danger"
                            size="sm"
                            onClick={() => {
                              setDeletingRecord(rec);
                              setClearValuesOnDelete(true);
                            }}
                            aria-label="Xóa quyết định"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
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

      {/* Hidden file input for supplementary upload onto existing saved decisions */}
      <input
        ref={repoFileInputRef}
        type="file"
        accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.webp"
        className="hidden"
        onChange={(e) => void handleRepoFileSelected(e.target.files?.[0] || null)}
      />

      {/* Detail & Add-more-students modal */}
      <ModalShell
        isOpen={Boolean(viewingRecord)}
        onClose={() => {
          setViewingRecordId(null);
          if (editingFileTarget?.source === 'modal') handleCancelRenameFile();
          if (editingTypeTarget?.source === 'modal') handleCancelEditType();
        }}
        title={
          viewingRecord
            ? `QĐ ${viewingRecord.decision_type}: ${viewingRecord.decision_number}`
            : ''
        }
        subtitle={
          viewingRecord
            ? `${viewingRecord.student_codes.length} sinh viên được gắn${
                viewingRecord.issued_date ? ` · Ban hành: ${formatDateVi(viewingRecord.issued_date)}` : ''
              }`
            : undefined
        }
        icon={<FileText className="w-4 h-4 text-indigo-600" />}
        maxWidthClass="max-w-2xl"
        footer={
          <div className="flex flex-wrap items-center justify-between w-full gap-2">
            {viewingRecord?.file_url ? (
              editingFileTarget?.id === viewingRecord.id &&
              editingFileTarget.source === 'modal' ? (
                <div className="space-y-1 flex-1 min-w-[220px] max-w-md">
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={editingFileName}
                      disabled={isSavingFileName}
                      autoFocus
                      onChange={(e) => setEditingFileName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleSaveRenameFile(viewingRecord);
                        } else if (e.key === 'Escape') {
                          handleCancelRenameFile();
                        }
                      }}
                      placeholder="Nhập tên file mới..."
                      className="h-8 flex-1 px-2.5 rounded-[var(--radius-sm)] border border-indigo-400 bg-surface text-xs text-ink-primary focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                    />
                    <Button
                      variant="navy"
                      size="sm"
                      disabled={isSavingFileName}
                      onClick={() => void handleSaveRenameFile(viewingRecord)}
                    >
                      {isSavingFileName ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Check className="w-3.5 h-3.5" />
                      )}
                      Lưu
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={isSavingFileName}
                      onClick={handleCancelRenameFile}
                    >
                      Hủy
                    </Button>
                  </div>
                  {renameFileError && (
                    <div className="text-[11px] text-rose-600">{renameFileError}</div>
                  )}
                </div>
              ) : (
                <div className="inline-flex items-center gap-2 min-w-0">
                  <a
                    href={viewingRecord.file_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700 hover:underline min-w-0"
                  >
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">Mở file: {viewingRecord.file_name}</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => handleStartRenameFile(viewingRecord, 'modal')}
                    title="Sửa tên file"
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[var(--radius-sm)] border border-border-hairline text-[11px] text-ink-secondary hover:text-indigo-700 hover:border-indigo-300 cursor-pointer shrink-0"
                  >
                    <Pencil className="w-3 h-3" />
                    Đổi tên
                  </button>
                </div>
              )
            ) : viewingRecord ? (
              <div className="flex flex-col gap-1">
                <button
                  type="button"
                  disabled={uploadingFileRecordId === viewingRecord.id}
                  onClick={() => handleTriggerUploadForRecord(viewingRecord)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[var(--radius-sm)] border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {uploadingFileRecordId === viewingRecord.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Upload className="w-3.5 h-3.5" />
                  )}
                  {uploadingFileRecordId === viewingRecord.id
                    ? 'Đang upload file...'
                    : 'Upload file bổ sung'}
                </button>
                {repoFileUploadError?.id === viewingRecord.id && (
                  <span className="text-[11px] text-rose-600">{repoFileUploadError.message}</span>
                )}
              </div>
            ) : (
              <span />
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setViewingRecordId(null);
                if (editingFileTarget?.source === 'modal') handleCancelRenameFile();
                if (editingTypeTarget?.source === 'modal') handleCancelEditType();
              }}
            >
              Đóng
            </Button>
          </div>
        }
      >
        {viewingRecord && (
          <div className="space-y-4">
            {/* Inline Decision Type editor */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-border-hairline bg-surface-subtle/60 px-3 py-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-ink-secondary font-medium">Loại quyết định:</span>
                {editingTypeTarget?.id === viewingRecord.id &&
                editingTypeTarget.source === 'modal' ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <select
                      value={editingTypeValue}
                      disabled={isSavingType}
                      autoFocus
                      onChange={(e) => setEditingTypeValue(e.target.value as DecisionType)}
                      className="h-7 px-2 rounded-[var(--radius-sm)] border border-indigo-400 bg-surface text-xs font-semibold text-ink-primary"
                    >
                      {DECISION_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t} — {DECISION_TYPE_META[t].label.replace(/\s*\([^)]*\)$/, '')}
                        </option>
                      ))}
                    </select>
                    <Button
                      variant="navy"
                      size="sm"
                      disabled={isSavingType}
                      onClick={() => void handleSaveEditType(viewingRecord)}
                    >
                      {isSavingType ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Check className="w-3.5 h-3.5" />
                      )}
                      Lưu
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={isSavingType}
                      onClick={handleCancelEditType}
                    >
                      Hủy
                    </Button>
                  </div>
                ) : (
                  <div className="inline-flex items-center gap-2">
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-[var(--radius-sm)] border text-[10px] font-bold ${DECISION_TYPE_META[viewingRecord.decision_type].badgeClass}`}
                    >
                      {DECISION_TYPE_META[viewingRecord.decision_type].shortLabel}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleStartEditType(viewingRecord, 'modal')}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-[11px] text-ink-secondary hover:text-indigo-700 hover:border-indigo-300 cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" />
                      Đổi loại
                    </button>
                  </div>
                )}
              </div>
              {editTypeError && editingTypeTarget?.source === 'modal' && (
                <span className="text-[11px] text-rose-600">{editTypeError}</span>
              )}
              {!editTypeError && viewingRecord.student_codes.length > 0 && (
                <span className="text-[11px] text-ink-muted">
                  Tự chuyển cột trên {viewingRecord.student_codes.length} SV
                </span>
              )}
            </div>

            {viewingRecord.notes && (
              <div className="text-xs text-ink-secondary bg-surface-subtle rounded-[var(--radius-md)] border border-border-hairline px-3 py-2">
                {viewingRecord.notes}
              </div>
            )}

            {/* Quick add more students */}
            <div className="space-y-2 rounded-[var(--radius-md)] border border-border-hairline p-3">
              <div className="text-xs font-semibold text-ink-primary flex items-center gap-1.5">
                <Plus className="w-3.5 h-3.5 text-indigo-600" />
                Gán thêm sinh viên vào quyết định này
              </div>
              <textarea
                value={addPasteText}
                onChange={(e) => setAddPasteText(e.target.value)}
                rows={2}
                placeholder="Paste MSSV VN hoặc họ tên (cách bởi dòng mới hoặc dấu phẩy)..."
                className="w-full p-2 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-xs font-mono"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Button
                  variant="navy"
                  size="sm"
                  disabled={isUpdatingRecord || !addPasteText.trim()}
                  onClick={() => void handleAddMoreStudentsToRecord()}
                >
                  {isUpdatingRecord ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Plus className="w-3.5 h-3.5" />
                  )}
                  Khớp &amp; gắn thêm
                </Button>
                {addMatchResult && (
                  <span className="text-[11px] text-ink-secondary">
                    Đã gắn: <strong className="text-emerald-700">{addMatchResult.matched.length}</strong> · Không tìm thấy:{' '}
                    <strong className="text-rose-700">{addMatchResult.unmatched.length}</strong>
                  </span>
                )}
              </div>
            </div>

            {/* Assigned student list */}
            <div className="rounded-[var(--radius-md)] border border-border-hairline overflow-hidden">
              <div className="max-h-72 overflow-y-auto divide-y divide-border-hairline">
                {viewingRecord.student_codes.length === 0 ? (
                  <div className="p-6 text-center text-xs text-ink-muted">
                    Chưa có sinh viên nào được gắn.
                  </div>
                ) : (
                  viewingRecord.student_codes.map((code) => {
                    const st = studentByCode.get(code);
                    return (
                      <div
                        key={code}
                        className="flex items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-surface-subtle/60"
                      >
                        <div className="min-w-0">
                          <span className="font-mono font-semibold text-ink-primary mr-2">
                            {code}
                          </span>
                          <span className="text-ink-secondary">{st?.full_name || '—'}</span>
                        </div>
                        <button
                          type="button"
                          disabled={isUpdatingRecord}
                          onClick={() => void handleRemoveOneFromRecord(code)}
                          className="inline-flex items-center gap-1 text-[11px] text-rose-600 hover:underline disabled:opacity-40 cursor-pointer shrink-0"
                        >
                          <UserMinus className="w-3 h-3" />
                          Gỡ
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        )}
      </ModalShell>

      {/* Delete confirmation modal */}
      <ModalShell
        isOpen={Boolean(deletingRecord)}
        onClose={() => {
          if (!isDeleting) setDeletingRecord(null);
        }}
        title="Xác nhận xóa quyết định"
        subtitle={
          deletingRecord
            ? `${deletingRecord.decision_type} · ${deletingRecord.decision_number}`
            : undefined
        }
        icon={<Trash2 className="w-4 h-4 text-rose-600" />}
        maxWidthClass="max-w-md"
        footer={
          <div className="flex items-center justify-end gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={isDeleting}
              onClick={() => setDeletingRecord(null)}
            >
              Hủy
            </Button>
            <Button
              variant="danger"
              size="sm"
              disabled={isDeleting}
              onClick={() => void handleConfirmDeleteRecord()}
            >
              {isDeleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Xóa quyết định
            </Button>
          </div>
        }
      >
        {deletingRecord && (
          <div className="space-y-3 text-xs text-ink-secondary">
            <p>
              Bạn có chắc chắn muốn xóa quyết định{' '}
              <strong className="font-mono text-ink-primary">
                {deletingRecord.decision_number}
              </strong>
              {deletingRecord.file_name ? ` (cùng file "${deletingRecord.file_name}")` : ''}?
            </p>
            {deletingRecord.student_codes.length > 0 && (
              <label className="flex items-start gap-2 cursor-pointer text-ink-primary">
                <input
                  type="checkbox"
                  checked={clearValuesOnDelete}
                  onChange={(e) => setClearValuesOnDelete(e.target.checked)}
                  className="mt-0.5 rounded border-border-hairline text-rose-600"
                />
                <span>
                  Đồng thời xóa số quyết định này trên{' '}
                  <strong>{deletingRecord.student_codes.length}</strong> sinh viên trong{' '}
                  <code className="font-mono">core_students</code> (chỉ xóa khi giá trị đang khớp).
                </span>
              </label>
            )}
          </div>
        )}
      </ModalShell>
    </div>
  );
};
