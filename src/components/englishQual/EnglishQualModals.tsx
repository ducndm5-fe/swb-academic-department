import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertTriangle,
  Award,
  Check,
  CheckCircle2,
  Copy,
  Database,
  FileSpreadsheet,
  SkipForward,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { Student } from '../../types';
import {
  ENGLISH_QUAL_SQL_MIGRATION,
  EnglishCertType,
  EnglishQualificationRecord,
} from '../../services/englishQualService';
import {
  ENGLISH_CERT_MAP,
  ENGLISH_CERT_TYPES,
  QUAL_STATUS_META,
  addYearsIso,
  evaluateEnglishQualification,
  formatDateVn,
  normalizeCertTypeInput,
} from './englishQualConfig';

/* ============================================================
   1. SQL Migration Modal
   ============================================================ */
interface EnglishQualSqlModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const EnglishQualSqlModal: React.FC<EnglishQualSqlModalProps> = ({ isOpen, onClose }) => {
  const [copied, setCopied] = useState(false);
  if (!isOpen) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(ENGLISH_QUAL_SQL_MIGRATION);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-[1px] p-4">
      <div className="bg-surface border border-border-hairline rounded-[var(--radius-xl)] shadow-2xl max-w-3xl w-full max-h-[86vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-border-hairline flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-[10px] bg-amber-50 text-amber-700 flex items-center justify-center">
              <Database className="w-4 h-4" />
            </span>
            <div>
              <h3 className="text-[15px] font-bold text-ink-primary">
                SQL migration — English Qualification
              </h3>
              <p className="text-xs text-ink-muted">
                Chạy 1 lần trong Supabase SQL Editor để tạo bảng{' '}
                <span className="font-mono">english_qualifications</span>.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-[var(--radius-sm)] text-ink-muted hover:text-ink-primary hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 flex-1 overflow-auto bg-slate-950">
          <pre className="text-[11.5px] leading-relaxed text-emerald-300 font-mono whitespace-pre-wrap">
            {ENGLISH_QUAL_SQL_MIGRATION}
          </pre>
        </div>

        <div className="px-5 py-3.5 border-t border-border-hairline bg-slate-50/70 flex items-center justify-between gap-3">
          <span className="text-xs text-ink-muted">
            Sau khi chạy xong trên Supabase, quay lại đây và bấm <strong>Làm mới</strong>.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="h-9 px-4 rounded-[var(--radius-md)] bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Đã copy SQL' : 'Copy SQL'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-3.5 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs font-medium text-ink-secondary hover:bg-slate-50"
            >
              Đóng
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ============================================================
   2. Reference Standard Modal (Rules + Original Image)
   ============================================================ */
interface EnglishQualStandardModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const EnglishQualStandardModal: React.FC<EnglishQualStandardModalProps> = ({
  isOpen,
  onClose,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-[1px] p-4">
      <div className="bg-surface border border-border-hairline rounded-[var(--radius-xl)] shadow-2xl max-w-3xl w-full max-h-[88vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-border-hairline flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-[10px] bg-blue-50 text-blue-700 flex items-center justify-center">
              <Award className="w-4 h-4" />
            </span>
            <div>
              <h3 className="text-[15px] font-bold text-ink-primary">
                Bảng tiêu chuẩn chứng chỉ tiếng Anh đầu vào chuyên ngành
              </h3>
              <p className="text-xs text-ink-muted">
                Hệ thống tự động đối chiếu điểm Overall, ngày thi và hạn hiệu lực theo đúng quy định này.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-[var(--radius-sm)] text-ink-muted hover:text-ink-primary hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5">
          <div className="border border-slate-200 rounded-[var(--radius-lg)] overflow-hidden">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-blue-900 text-white">
                  <th className="px-4 py-2.5 text-left font-semibold">Type of Certificate</th>
                  <th className="px-4 py-2.5 text-left font-semibold">Requirement</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {ENGLISH_CERT_TYPES.filter((c) => c.key !== 'OTHER').map((c) => (
                  <tr key={c.key} className="bg-white">
                    <td className="px-4 py-2.5 font-semibold text-ink-primary">{c.label}</td>
                    <td className="px-4 py-2.5 text-ink-secondary">{c.requirementText}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 text-xs text-ink-secondary italic">
              *Certificates must be valid until the commencement date of the major study
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-ink-muted">Ảnh gốc tham chiếu</div>
            <div className="border border-slate-200 rounded-[var(--radius-lg)] overflow-hidden bg-white p-2">
              <img
                src="/assets/aistudio/image_89c2c7f3.png"
                alt="English Qualification Standard Table"
                referrerPolicy="no-referrer"
                className="w-full h-auto rounded-[var(--radius-sm)] block"
              />
            </div>
          </div>
        </div>

        <div className="px-5 py-3 border-t border-border-hairline bg-slate-50/70 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-[var(--radius-md)] bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
          >
            Đã hiểu
          </button>
        </div>
      </div>
    </div>
  );
};

/* ============================================================
   3. Fast Input / Edit Qualification Modal (No file upload)
   ============================================================ */
interface EnglishQualEditModalProps {
  isOpen: boolean;
  student: Student | null;
  existing: EnglishQualificationRecord | null;
  referenceCommencementDate?: string;
  hasNextStudent: boolean;
  onClose: () => void;
  onSave: (record: EnglishQualificationRecord, goNext: boolean) => Promise<void>;
  onDelete: (studentCode: string) => Promise<void>;
}

export const EnglishQualEditModal: React.FC<EnglishQualEditModalProps> = ({
  isOpen,
  student,
  existing,
  referenceCommencementDate,
  hasNextStudent,
  onClose,
  onSave,
  onDelete,
}) => {
  const [certType, setCertType] = useState<EnglishCertType>('IELTS');
  const [listening, setListening] = useState('');
  const [reading, setReading] = useState('');
  const [writing, setWriting] = useState('');
  const [speaking, setSpeaking] = useState('');
  const [overall, setOverall] = useState('');
  const [testDate, setTestDate] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [majorStartDate, setMajorStartDate] = useState('');
  const [certNo, setCertNo] = useState('');
  const [notes, setNotes] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && student) {
      setCertType(existing?.certificate_type ?? 'IELTS');
      setListening(existing?.listening ?? '');
      setReading(existing?.reading ?? '');
      setWriting(existing?.writing ?? '');
      setSpeaking(existing?.speaking ?? '');
      setOverall(existing?.overall ?? '');
      setTestDate(existing?.test_date ?? '');
      setExpiryDate(existing?.expiry_date ?? '');
      setMajorStartDate(existing?.major_commencement_date ?? '');
      setCertNo(existing?.certificate_no ?? '');
      setNotes(existing?.notes ?? '');
      setError(null);
    }
  }, [isOpen, student, existing]);

  const draftRecord = useMemo<EnglishQualificationRecord | null>(() => {
    if (!student) return null;
    return {
      student_code: student.student_code,
      certificate_type: certType,
      listening: listening.trim() || null,
      reading: reading.trim() || null,
      writing: writing.trim() || null,
      speaking: speaking.trim() || null,
      overall: overall.trim() || null,
      test_date: testDate || null,
      expiry_date: expiryDate || null,
      major_commencement_date: majorStartDate || null,
      certificate_no: certNo.trim() || null,
      notes: notes.trim() || null,
    };
  }, [student, certType, listening, reading, writing, speaking, overall, testDate, expiryDate, majorStartDate, certNo, notes]);

  const liveEval = useMemo(
    () => evaluateEnglishQualification(draftRecord, referenceCommencementDate, student?.status),
    [draftRecord, referenceCommencementDate, student?.status]
  );

  if (!isOpen || !student || !draftRecord) return null;

  const meta = ENGLISH_CERT_MAP[certType];
  const stMeta = QUAL_STATUS_META[liveEval.status];

  const handleSaveClick = async (goNext: boolean) => {
    setIsSaving(true);
    setError(null);
    try {
      await onSave(draftRecord, goNext);
      if (!goNext) onClose();
    } catch (err: any) {
      setError(err?.message || 'Không thể lưu chứng chỉ.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteClick = async () => {
    setIsDeleting(true);
    setError(null);
    try {
      await onDelete(student.student_code);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Không thể xóa chứng chỉ.');
    } finally {
      setIsDeleting(false);
    }
  };

  const handleAutoExpiry = () => {
    if (!testDate) return;
    const next = addYearsIso(testDate, meta.defaultValidYears ?? 2);
    if (next) setExpiryDate(next);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-[1px] p-3 sm:p-5">
      <div className="bg-surface border border-border-hairline rounded-[var(--radius-xl)] shadow-2xl max-w-2xl w-full max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-border-hairline flex items-start justify-between gap-3 bg-gradient-to-r from-blue-50/70 via-white to-slate-50/60">
          <div className="flex items-start gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-[10px] bg-blue-100 text-blue-700 flex items-center justify-center shrink-0 mt-0.5">
              <Award className="w-4.5 h-4.5" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-[15px] font-bold text-ink-primary truncate">
                  {student.full_name || student.student_code}
                </h3>
                <span className="font-mono text-xs font-semibold text-blue-700">
                  {student.student_code}
                </span>
              </div>
              <p className="text-xs text-ink-muted mt-0.5 truncate">
                {[student.student_code_au, student.intake_course, student.status, student.major_intake]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-[var(--radius-sm)] text-ink-muted hover:text-ink-primary hover:bg-slate-100 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Certificate type selector */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-ink-secondary">Loại chứng chỉ</span>
              <span className="text-[11px] text-ink-muted">Không yêu cầu upload file</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {ENGLISH_CERT_TYPES.map((c) => {
                const active = certType === c.key;
                return (
                  <button
                    key={c.key}
                    type="button"
                    onClick={() => setCertType(c.key)}
                    className={`h-8.5 px-2.5 rounded-[var(--radius-md)] border text-xs transition-all whitespace-nowrap ${
                      active
                        ? 'font-bold shadow-2xs ring-1 ring-inset ring-current/25'
                        : 'bg-white border-slate-200 text-ink-secondary hover:bg-slate-50 font-medium'
                    }`}
                    style={
                      active
                        ? {
                            backgroundColor: c.softBg,
                            borderColor: c.borderColor,
                            color: c.textColor,
                          }
                        : undefined
                    }
                  >
                    {c.shortLabel}
                  </button>
                );
              })}
            </div>
            <div className="text-[11.5px] text-ink-secondary bg-slate-50/90 border border-slate-200/70 rounded-[var(--radius-md)] px-3 py-1.5">
              Tiêu chuẩn <strong>{meta.label}</strong>: {meta.requirementText}
            </div>
          </div>

          {/* 4 Skills + Overall */}
          <div className="space-y-2">
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              {([
                ['Listening', listening, setListening],
                ['Reading', reading, setReading],
                ['Writing', writing, setWriting],
                ['Speaking', speaking, setSpeaking],
              ] as Array<[string, string, React.Dispatch<React.SetStateAction<string>>]>).map(
                ([lbl, val, setter]) => (
                  <label key={lbl} className="block space-y-1">
                    <span className="text-[11px] font-semibold text-ink-secondary">{lbl}</span>
                    <input
                      type="text"
                      value={val}
                      onChange={(e) => setter(e.target.value)}
                      placeholder="Tùy chọn"
                      className="w-full h-9 px-2.5 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs font-mono text-ink-primary focus:outline-none focus:border-blue-500"
                    />
                  </label>
                )
              )}

              <label className="block space-y-1 col-span-2 sm:col-span-1">
                <span className="text-[11px] font-bold text-blue-800">Overall *</span>
                <input
                  type="text"
                  value={overall}
                  onChange={(e) => setOverall(e.target.value)}
                  placeholder={meta.levelPresets ? meta.levelPresets[2] || 'B2' : 'Điểm'}
                  className="w-full h-9 px-2.5 rounded-[var(--radius-md)] border border-blue-300 bg-blue-50/35 text-xs font-mono font-bold text-ink-primary focus:outline-none focus:border-blue-600 focus:bg-white"
                />
              </label>
            </div>

            {meta.levelPresets ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10.5px] text-ink-muted">Chọn nhanh Overall:</span>
                {meta.levelPresets.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setOverall(preset)}
                    className={`h-6.5 px-2 rounded-[var(--radius-sm)] border text-[11px] font-mono transition-colors ${
                      overall.trim().toLowerCase() === preset.toLowerCase()
                        ? 'bg-blue-700 border-blue-700 text-white font-semibold'
                        : 'bg-white border-slate-200 text-ink-secondary hover:bg-blue-50'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-[11px] text-ink-muted">{meta.inputHint}</p>
            )}
          </div>

          {/* Dates */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-ink-secondary">
                Ngày thi (Test date)
                {meta.minTestDateLabel && (
                  <span className="text-amber-700 font-normal"> · sau {meta.minTestDateLabel}</span>
                )}
              </span>
              <input
                type="date"
                value={testDate}
                onChange={(e) => setTestDate(e.target.value)}
                className="w-full h-9 px-2.5 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs font-mono text-ink-primary focus:outline-none focus:border-blue-500"
              />
            </label>

            <div className="space-y-1">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-semibold text-ink-secondary">Ngày hết hạn</span>
                {testDate && (
                  <button
                    type="button"
                    onClick={handleAutoExpiry}
                    className="text-[10.5px] text-blue-700 hover:underline font-medium"
                  >
                    +2 năm
                  </button>
                )}
              </div>
              <input
                type="date"
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="w-full h-9 px-2.5 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs font-mono text-ink-primary focus:outline-none focus:border-blue-500"
              />
            </div>

            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-ink-secondary">
                Ngày vào chuyên ngành
              </span>
              <input
                type="date"
                value={majorStartDate}
                onChange={(e) => setMajorStartDate(e.target.value)}
                className="w-full h-9 px-2.5 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs font-mono text-ink-primary focus:outline-none focus:border-blue-500"
              />
            </label>
          </div>

          {/* Cert No + Notes */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-ink-secondary">
                Số hiệu / TRF chứng chỉ (tùy chọn)
              </span>
              <input
                type="text"
                value={certNo}
                onChange={(e) => setCertNo(e.target.value)}
                placeholder="Ví dụ: 24VN001234..."
                className="w-full h-9 px-2.5 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs font-mono text-ink-primary focus:outline-none focus:border-blue-500"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-ink-secondary">Ghi chú</span>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ghi chú thêm..."
                className="w-full h-9 px-2.5 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs text-ink-primary focus:outline-none focus:border-blue-500"
              />
            </label>
          </div>

          {/* Live Evaluation Preview */}
          <div
            className="rounded-[var(--radius-lg)] border px-3.5 py-2.5 flex items-start gap-2.5"
            style={{
              backgroundColor: stMeta.bg,
              borderColor: stMeta.border,
              color: stMeta.color,
            }}
          >
            {liveEval.status === 'MET' || liveEval.status === 'EXEMPT' ? (
              <CheckCircle2 className="w-4.5 h-4.5 shrink-0 mt-0.5" />
            ) : liveEval.status === 'NOT_MET' ? (
              <XCircle className="w-4.5 h-4.5 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-4.5 h-4.5 shrink-0 mt-0.5" />
            )}
            <div className="text-xs space-y-0.5">
              <div className="font-bold">
                Đánh giá tự động: {liveEval.actionNote || stMeta.label}
                {liveEval.actionNote && (
                  <span className="font-normal opacity-80"> ({stMeta.label})</span>
                )}
              </div>
              <ul className="text-[11.5px] opacity-90 space-y-0.5">
                {liveEval.reasons.map((r, i) => (
                  <li key={i}>• {r}</li>
                ))}
              </ul>
            </div>
          </div>

          {error && (
            <div className="px-3.5 py-2.5 rounded-[var(--radius-md)] border border-rose-200 bg-rose-50 text-rose-700 text-xs">
              {error}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-border-hairline bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
          <div>
            {existing && (
              <button
                type="button"
                disabled={isDeleting || isSaving}
                onClick={handleDeleteClick}
                className="h-9 px-3 rounded-[var(--radius-md)] border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{isDeleting ? 'Đang xóa...' : 'Xóa chứng chỉ'}</span>
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-3.5 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs font-medium text-ink-secondary hover:bg-slate-50"
            >
              Hủy
            </button>
            {hasNextStudent && (
              <button
                type="button"
                disabled={isSaving}
                onClick={() => handleSaveClick(true)}
                className="h-9 px-3.5 rounded-[var(--radius-md)] border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-800 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <SkipForward className="w-3.5 h-3.5" />
                <span>Lưu &amp; tiếp SV sau</span>
              </button>
            )}
            <button
              type="button"
              disabled={isSaving}
              onClick={() => handleSaveClick(false)}
              className="h-9 px-4 rounded-[var(--radius-md)] bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{isSaving ? 'Đang lưu...' : 'Lưu chứng chỉ'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ============================================================
   4. Optional Smart Excel Import Modal (Scores Only)
   ============================================================ */
interface EnglishQualImportModalProps {
  isOpen: boolean;
  students: Student[];
  referenceCommencementDate?: string;
  onClose: () => void;
  onImport: (records: EnglishQualificationRecord[]) => Promise<void>;
}

function parseExcelDateCell(raw: unknown): string | null {
  if (!raw) return null;
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const y = raw.getFullYear();
    const m = String(raw.getMonth() + 1).padStart(2, '0');
    const d = String(raw.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  if (typeof raw === 'number' && raw > 25000 && raw < 80000) {
    const parsed = XLSX.SSF.parse_date_code(raw);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      return `${parsed.y}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
    }
  }
  const s = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  return null;
}

function normalizeHeaderKey(raw: string): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function findColumnVal(row: Record<string, unknown>, aliases: string[]): unknown {
  const keys = Object.keys(row);
  for (const alias of aliases) {
    const normAlias = normalizeHeaderKey(alias);
    const matchKey = keys.find((k) => normalizeHeaderKey(k) === normAlias);
    if (matchKey !== undefined) return row[matchKey];
  }
  for (const alias of aliases) {
    const normAlias = normalizeHeaderKey(alias);
    // Skip substring fallback for very short aliases (e.g. 'l', 'r', 'w', 's')
    if (normAlias.length < 3) continue;
    const matchKey = keys.find((k) => normalizeHeaderKey(k).includes(normAlias));
    if (matchKey !== undefined) return row[matchKey];
  }
  return undefined;
}

export const ENGLISH_QUAL_TEMPLATE_ROWS = [
  {
    MSSV: 'SWD00003',
    'Loại bằng': 'IELTS',
    Listening: 6.0,
    Reading: 6.5,
    Writing: 5.5,
    Speaking: 6.0,
    Overall: 6.0,
    'Ngày thi': '2025-02-15',
    'Hết hạn': '2027-02-15',
    'Ngày vào chuyên ngành': '',
    'Số hiệu': '24VN001234',
    'Ghi chú': 'Ví dụ IELTS Academic (≥ 5.5)',
  },
  {
    MSSV: 'SWD00006',
    'Loại bằng': 'TOEFL_IBT',
    Listening: 14,
    Reading: 15,
    Writing: 13,
    Speaking: 14,
    Overall: 56,
    'Ngày thi': '2025-01-20',
    'Hết hạn': '2027-01-20',
    'Ngày vào chuyên ngành': '',
    'Số hiệu': '',
    'Ghi chú': 'Ví dụ TOEFL iBT (≥ 46)',
  },
  {
    MSSV: 'SWD00008',
    'Loại bằng': 'TOEFL',
    Listening: '',
    Reading: '',
    Writing: '',
    Speaking: '',
    Overall: 515,
    'Ngày thi': '2025-01-10',
    'Hết hạn': '2027-01-10',
    'Ngày vào chuyên ngành': '',
    'Số hiệu': '',
    'Ghi chú': 'Ví dụ TOEFL ITP/PBT (≥ 500)',
  },
  {
    MSSV: 'SWD00009',
    'Loại bằng': 'APTIS',
    Listening: 'B2',
    Reading: 'B2',
    Writing: 'B2',
    Speaking: 'B2',
    Overall: 'B2',
    'Ngày thi': '2024-06-12',
    'Hết hạn': '',
    'Ngày vào chuyên ngành': '',
    'Số hiệu': '',
    'Ghi chú': 'Ví dụ Aptis (≥ B2, thi sau 31/03/2023)',
  },
  {
    MSSV: 'SWD00010',
    'Loại bằng': 'PEIC',
    Listening: '',
    Reading: '',
    Writing: '',
    Speaking: '',
    Overall: 'Level 3',
    'Ngày thi': '2024-08-18',
    'Hết hạn': '',
    'Ngày vào chuyên ngành': '',
    'Số hiệu': '',
    'Ghi chú': 'Ví dụ PEIC (≥ Level 3, thi sau 05/01/2024)',
  },
  {
    MSSV: 'SWD00011',
    'Loại bằng': 'PTE',
    Listening: 60,
    Reading: 62,
    Writing: 58,
    Speaking: 61,
    Overall: 60,
    'Ngày thi': '2025-03-10',
    'Hết hạn': '2027-03-10',
    'Ngày vào chuyên ngành': '',
    'Số hiệu': '',
    'Ghi chú': 'Ví dụ PTE Academic (≥ 59, thi sau 30/08/2024)',
  },
  {
    MSSV: 'SWD00012',
    'Loại bằng': 'VSTEP',
    Listening: 6.5,
    Reading: 7.0,
    Writing: 6.0,
    Speaking: 6.5,
    Overall: 'Level 4 (B2)',
    'Ngày thi': '2025-02-01',
    'Hết hạn': '2027-02-01',
    'Ngày vào chuyên ngành': '',
    'Số hiệu': '',
    'Ghi chú': 'Ví dụ VSTEP (Level 4 / B2 hoặc điểm ≥ 6.0)',
  },
];

export function downloadEnglishQualTemplate(): void {
  const wb = XLSX.utils.book_new();
  const wsData = XLSX.utils.json_to_sheet(ENGLISH_QUAL_TEMPLATE_ROWS);
  wsData['!cols'] = [
    { wch: 12 }, // MSSV
    { wch: 13 }, // Loại bằng
    { wch: 10 }, // L
    { wch: 10 }, // R
    { wch: 10 }, // W
    { wch: 10 }, // S
    { wch: 15 }, // Overall
    { wch: 13 }, // Ngày thi
    { wch: 13 }, // Hết hạn
    { wch: 22 }, // Ngày vào chuyên ngành
    { wch: 14 }, // Số hiệu
    { wch: 42 }, // Ghi chú
  ];
  XLSX.utils.book_append_sheet(wb, wsData, 'EnglishQual');

  const guideRows = [
    { 'Cột': 'MSSV (bắt buộc)', 'Giá trị / Định dạng': 'Ví dụ: SWD00003', 'Ghi chú': 'Khớp với Std.id vn trên hệ thống' },
    {
      'Cột': 'Loại bằng (bắt buộc)',
      'Giá trị / Định dạng': 'IELTS | TOEFL_IBT | TOEFL | APTIS | PEIC | PTE | VSTEP | OTHER',
      'Ghi chú': 'Tự động nhận diện cả viết thường / có dấu ngoặc',
    },
    { 'Cột': 'Listening / Reading / Writing / Speaking', 'Giá trị / Định dạng': 'Điểm số hoặc bậc CEFR (tùy chọn)', 'Ghi chú': 'Không bắt buộc nếu chỉ có điểm Overall' },
    { 'Cột': 'Overall (khuyến nghị)', 'Giá trị / Định dạng': 'IELTS ≥ 5.5 | TOEFL iBT ≥ 46 | TOEFL ≥ 500 | Aptis ≥ B2 | PEIC ≥ Level 3 | PTE ≥ 59 | VSTEP ≥ Level 4 (B2)', 'Ghi chú': 'Dùng để tự động chấm Đạt / Chưa đạt' },
    { 'Cột': 'Ngày thi', 'Giá trị / Định dạng': 'YYYY-MM-DD hoặc DD/MM/YYYY', 'Ghi chú': 'Bắt buộc cho Aptis (> 31/03/2023), PEIC (> 05/01/2024), PTE (> 30/08/2024)' },
    { 'Cột': 'Hết hạn', 'Giá trị / Định dạng': 'YYYY-MM-DD hoặc DD/MM/YYYY (tùy chọn)', 'Ghi chú': 'Dùng kiểm tra còn hạn đến ngày vào chuyên ngành' },
    { 'Cột': 'Ngày vào chuyên ngành', 'Giá trị / Định dạng': 'YYYY-MM-DD hoặc DD/MM/YYYY (tùy chọn)', 'Ghi chú': 'Có thể để trống và chọn ngày chung ở thanh lọc trên web' },
    { 'Cột': 'Số hiệu / Ghi chú', 'Giá trị / Định dạng': 'Văn bản tự do (tùy chọn)', 'Ghi chú': 'Số TRF hoặc ghi chú hồ sơ' },
  ];
  const wsGuide = XLSX.utils.json_to_sheet(guideRows);
  wsGuide['!cols'] = [{ wch: 36 }, { wch: 68 }, { wch: 52 }];
  XLSX.utils.book_append_sheet(wb, wsGuide, 'Huong dan & Tieu chuan');

  XLSX.writeFile(wb, 'Template_English_Qualification.xlsx');
}

interface EnglishQualImportModalProps {
  isOpen: boolean;
  hasTable?: boolean;
  students: Student[];
  referenceCommencementDate?: string;
  onClose: () => void;
  onImport: (records: EnglishQualificationRecord[]) => Promise<void>;
}

export const EnglishQualImportModal: React.FC<EnglishQualImportModalProps> = ({
  isOpen,
  hasTable = true,
  students,
  referenceCommencementDate,
  onClose,
  onImport,
}) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const [parsedRecords, setParsedRecords] = useState<EnglishQualificationRecord[]>([]);
  const [fileName, setFileName] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const studentStatusMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of students) {
      const c = String(s.student_code || '').trim().toUpperCase();
      if (c) map.set(c, String(s.status || ''));
    }
    return map;
  }, [students]);

  const studentSet = useMemo(() => new Set(studentStatusMap.keys()), [studentStatusMap]);

  useEffect(() => {
    if (isOpen) {
      setParsedRecords([]);
      setFileName('');
      setError(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleFile = async (file: File) => {
    setError(null);
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array', cellDates: true });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' });
      const out: EnglishQualificationRecord[] = [];
      for (const r of rows) {
        const rawCode = String(
          findColumnVal(r, ['studentcode', 'stdidvn', 'mssv', 'masv', 'studentid']) || ''
        )
          .trim()
          .toUpperCase();
        if (!rawCode) continue;
        const rawType = String(
          findColumnVal(r, [
            'certificatetype',
            'type',
            'loaibang',
            'loaicert',
            'loaichungchi',
            'certificate',
          ]) || ''
        ).trim();
        const certType = rawType ? (normalizeCertTypeInput(rawType) ?? 'OTHER') : 'IELTS';
        const valOrNull = (v: unknown) => {
          const s = String(v ?? '').trim();
          return s || null;
        };
        out.push({
          student_code: rawCode,
          certificate_type: certType,
          listening: valOrNull(findColumnVal(r, ['listening', 'nghe', 'l'])),
          reading: valOrNull(findColumnVal(r, ['reading', 'doc', 'r'])),
          writing: valOrNull(findColumnVal(r, ['writing', 'viet', 'w'])),
          speaking: valOrNull(findColumnVal(r, ['speaking', 'noi', 's'])),
          overall: valOrNull(findColumnVal(r, ['overall', 'score', 'band', 'level', 'ketqua', 'tong'])),
          test_date: parseExcelDateCell(findColumnVal(r, ['testdate', 'ngaythi', 'examdate', 'date'])),
          expiry_date: parseExcelDateCell(findColumnVal(r, ['expirydate', 'ngayhethan', 'expire', 'validuntil', 'hethan'])),
          major_commencement_date: parseExcelDateCell(
            findColumnVal(r, ['majorcommencementdate', 'ngayvaochuyennganh', 'commencement'])
          ),
          certificate_no: valOrNull(findColumnVal(r, ['certificateno', 'trf', 'sobang', 'sohieu', 'mahieu'])),
          notes: valOrNull(findColumnVal(r, ['notes', 'note', 'ghichu'])),
        });
      }
      if (out.length === 0) {
        setError('Không tìm thấy dòng hợp lệ (cần có cột MSSV / Std.id vn).');
        return;
      }
      setFileName(file.name);
      setParsedRecords(out);
    } catch (err: any) {
      setError(err?.message || 'Không thể đọc file Excel.');
    }
  };

  const handleSave = async () => {
    if (parsedRecords.length === 0) return;
    setIsSaving(true);
    setError(null);
    try {
      await onImport(parsedRecords);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Không thể import dữ liệu.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-[1px] p-4">
      <div className="bg-surface border border-border-hairline rounded-[var(--radius-xl)] shadow-2xl max-w-5xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-border-hairline flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-[10px] bg-blue-50 text-blue-700 flex items-center justify-center">
              <FileSpreadsheet className="w-4 h-4" />
            </span>
            <div>
              <h3 className="text-[15px] font-bold text-ink-primary">
                Import nhanh bảng điểm tiếng Anh từ Excel
              </h3>
              <p className="text-xs text-ink-muted">
                Chỉ đọc điểm số vào database, không lưu file đính kèm. Hỗ trợ định dạng ngày YYYY-MM-DD và DD/MM/YYYY.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-[var(--radius-sm)] text-ink-muted hover:text-ink-primary hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 flex-1 overflow-y-auto space-y-4">
          {!hasTable && (
            <div className="px-3.5 py-2.5 rounded-[var(--radius-md)] border border-amber-300 bg-amber-50 text-amber-900 text-xs">
              Bảng <span className="font-mono font-semibold">english_qualifications</span> chưa được tạo trên Supabase. Bạn vẫn có thể tải file mẫu hoặc xem trước file Excel, sau đó chạy SQL migration để bấm lưu.
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <input
                ref={fileRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleFile(f);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="h-9 px-4 rounded-[var(--radius-md)] bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Chọn file Excel / CSV</span>
              </button>
              {fileName && <span className="text-xs text-ink-secondary font-medium">{fileName}</span>}
            </div>
            <button
              type="button"
              onClick={downloadEnglishQualTemplate}
              className="h-9 px-3.5 rounded-[var(--radius-md)] border border-blue-200 bg-blue-50/70 hover:bg-blue-100 text-blue-800 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Tải file mẫu Excel (.xlsx)</span>
            </button>
          </div>

          {error && (
            <div className="px-3.5 py-2.5 rounded-[var(--radius-md)] border border-rose-200 bg-rose-50 text-rose-700 text-xs">
              {error}
            </div>
          )}

          {parsedRecords.length === 0 ? (
            <div className="border border-slate-200 rounded-[var(--radius-lg)] overflow-hidden">
              <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-ink-primary">
                  Cấu trúc file Excel mẫu (đủ 7 loại chứng chỉ)
                </span>
                <span className="text-[11px] text-ink-muted">
                  Bắt buộc: <strong>MSSV</strong> &amp; <strong>Loại bằng</strong> · Khuyến nghị: <strong>Overall</strong> &amp; <strong>Ngày thi</strong>
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-[11px] border-collapse">
                  <thead>
                    <tr className="bg-blue-50/60 border-b border-slate-200 text-blue-900">
                      <th className="px-2.5 py-2 text-left font-semibold whitespace-nowrap">MSSV</th>
                      <th className="px-2.5 py-2 text-left font-semibold whitespace-nowrap">Loại bằng</th>
                      <th className="px-2 py-2 text-center font-semibold">L</th>
                      <th className="px-2 py-2 text-center font-semibold">R</th>
                      <th className="px-2 py-2 text-center font-semibold">W</th>
                      <th className="px-2 py-2 text-center font-semibold">S</th>
                      <th className="px-2.5 py-2 text-center font-bold whitespace-nowrap">Overall</th>
                      <th className="px-2.5 py-2 text-left font-semibold whitespace-nowrap">Ngày thi</th>
                      <th className="px-2.5 py-2 text-left font-semibold whitespace-nowrap">Hết hạn</th>
                      <th className="px-2.5 py-2 text-left font-semibold whitespace-nowrap">Ghi chú</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {ENGLISH_QUAL_TEMPLATE_ROWS.map((row) => (
                      <tr key={row.MSSV}>
                        <td className="px-2.5 py-1.5 font-mono font-semibold text-ink-primary whitespace-nowrap">{row.MSSV}</td>
                        <td className="px-2.5 py-1.5 font-mono text-blue-700 font-semibold whitespace-nowrap">{row['Loại bằng']}</td>
                        <td className="px-2 py-1.5 text-center font-mono text-ink-secondary">{row.Listening === '' ? '—' : row.Listening}</td>
                        <td className="px-2 py-1.5 text-center font-mono text-ink-secondary">{row.Reading === '' ? '—' : row.Reading}</td>
                        <td className="px-2 py-1.5 text-center font-mono text-ink-secondary">{row.Writing === '' ? '—' : row.Writing}</td>
                        <td className="px-2 py-1.5 text-center font-mono text-ink-secondary">{row.Speaking === '' ? '—' : row.Speaking}</td>
                        <td className="px-2.5 py-1.5 text-center font-mono font-bold text-ink-primary whitespace-nowrap">{row.Overall}</td>
                        <td className="px-2.5 py-1.5 font-mono text-ink-secondary whitespace-nowrap">{row['Ngày thi']}</td>
                        <td className="px-2.5 py-1.5 font-mono text-ink-secondary whitespace-nowrap">{row['Hết hạn'] || '—'}</td>
                        <td className="px-2.5 py-1.5 text-ink-muted whitespace-nowrap">{row['Ghi chú']}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="border border-border-hairline rounded-[var(--radius-lg)] overflow-hidden">
              <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 text-xs text-ink-secondary flex items-center justify-between">
                <span>
                  Xem trước <strong className="font-mono text-ink-primary">{parsedRecords.length}</strong> dòng
                </span>
                <span className="text-[11px] text-ink-muted">
                  Khớp Core DB:{' '}
                  <strong className="font-mono text-emerald-700">
                    {parsedRecords.filter((r) => studentSet.has(r.student_code)).length}
                  </strong>
                </span>
              </div>
              <div className="overflow-x-auto max-h-[300px]">
                <table className="w-full text-[11.5px] border-collapse">
                  <thead className="sticky top-0 bg-slate-50 border-b border-slate-200">
                    <tr className="text-ink-secondary">
                      <th className="px-2.5 py-2 text-left font-semibold">MSSV</th>
                      <th className="px-2.5 py-2 text-left font-semibold">Loại bằng</th>
                      <th className="px-2 py-2 text-center font-semibold">L</th>
                      <th className="px-2 py-2 text-center font-semibold">R</th>
                      <th className="px-2 py-2 text-center font-semibold">W</th>
                      <th className="px-2 py-2 text-center font-semibold">S</th>
                      <th className="px-2 py-2 text-center font-semibold">Overall</th>
                      <th className="px-2.5 py-2 text-left font-semibold">Ngày thi</th>
                      <th className="px-2.5 py-2 text-left font-semibold">Hết hạn</th>
                      <th className="px-2.5 py-2 text-left font-semibold">Đánh giá</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {parsedRecords.slice(0, 120).map((r, idx) => {
                      const stuStatus = studentStatusMap.get(r.student_code.toUpperCase());
                      const ev = evaluateEnglishQualification(
                        r,
                        referenceCommencementDate,
                        stuStatus
                      );
                      const sm = QUAL_STATUS_META[ev.status];
                      return (
                        <tr key={`${r.student_code}-${idx}`}>
                          <td className="px-2.5 py-1.5 font-mono font-semibold text-ink-primary">
                            {r.student_code}
                          </td>
                          <td className="px-2.5 py-1.5">{ENGLISH_CERT_MAP[r.certificate_type].shortLabel}</td>
                          <td className="px-2 py-1.5 text-center font-mono">{r.listening || '—'}</td>
                          <td className="px-2 py-1.5 text-center font-mono">{r.reading || '—'}</td>
                          <td className="px-2 py-1.5 text-center font-mono">{r.writing || '—'}</td>
                          <td className="px-2 py-1.5 text-center font-mono">{r.speaking || '—'}</td>
                          <td className="px-2 py-1.5 text-center font-mono font-bold">{r.overall || '—'}</td>
                          <td className="px-2.5 py-1.5 font-mono">{formatDateVn(r.test_date)}</td>
                          <td className="px-2.5 py-1.5 font-mono">{formatDateVn(r.expiry_date)}</td>
                          <td className="px-2.5 py-1.5">
                            <span className="text-[11px] font-semibold" style={{ color: sm.color }}>
                              {ev.actionNote || sm.label}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-border-hairline bg-slate-50/70 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-3.5 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs font-medium text-ink-secondary hover:bg-slate-50"
          >
            Hủy
          </button>
          <button
            type="button"
            disabled={!hasTable || isSaving || parsedRecords.length === 0}
            onClick={handleSave}
            className="h-9 px-4 rounded-[var(--radius-md)] bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold disabled:opacity-50"
          >
            {isSaving ? 'Đang lưu...' : `Import ${parsedRecords.length} dòng`}
          </button>
        </div>
      </div>
    </div>
  );
};
