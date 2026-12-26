import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  FileSpreadsheet,
  Save,
  Search,
  Upload,
  X,
} from 'lucide-react';
import {
  HIGH_SCHOOL_SQL_MIGRATION,
  StudentHighSchoolRow,
  upsertStudentHighSchools,
} from '../../services/highSchoolService';
import {
  EnrichedHighSchoolStudent,
  HighSchoolCatalogEntry,
  SCHOOL_TYPE_MAP,
  resolvePrimarySchoolType,
} from './highSchoolAnalytics';
import { STATUS_GROUP_MAP } from '../statistics/statsAnalytics';

// ============================================================
// 1. SQL Migration Helper Modal
// ============================================================
interface SqlModalProps {
  open: boolean;
  onClose: () => void;
}

export const HighSchoolSqlModal: React.FC<SqlModalProps> = ({ open, onClose }) => {
  const [copied, setCopied] = useState(false);
  if (!open) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(HIGH_SCHOOL_SQL_MIGRATION);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink-primary/40 backdrop-blur-[1px] animate-fadeIn">
      <div className="bg-surface border border-border-hairline rounded-[var(--radius-xl)] shadow-(--shadow-overlay) w-full max-w-[740px] max-h-[88vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-border-hairline flex items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-ink-primary">
              SQL Migration — Bảng <span className="font-mono">student_high_schools</span>
            </h3>
            <p className="text-xs text-ink-muted mt-0.5">
              Copy và chạy 1 lần trong Supabase Dashboard → SQL Editor để kích hoạt lưu trữ bền vững.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-[var(--radius-sm)] text-ink-muted hover:text-ink-primary hover:bg-slate-100"
            aria-label="Đóng"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto flex-1">
          <pre className="p-4 rounded-[var(--radius-md)] bg-slate-900 text-slate-100 text-[11px] font-mono overflow-x-auto leading-relaxed">
            {HIGH_SCHOOL_SQL_MIGRATION}
          </pre>
        </div>

        <div className="px-5 py-3.5 border-t border-border-hairline bg-slate-50/70 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={handleCopy}
            className="h-9 px-4 rounded-[var(--radius-md)] bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Đã copy SQL!' : 'Copy SQL'}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs font-medium text-ink-secondary hover:text-ink-primary"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
};

// ============================================================
// 2. Excel Import Preview Modal
// ============================================================
export interface HsImportPreviewData {
  fileName: string;
  validRows: StudentHighSchoolRow[];
  newCount: number;
  updateCount: number;
  unknownCodes: string[];
  duplicateCodesInFile: string[];
  typeCounts: Record<string, number>;
}

interface ImportModalProps {
  open: boolean;
  onClose: () => void;
  preview: HsImportPreviewData | null;
  isImporting: boolean;
  importError: string | null;
  importSuccess: { saved: number; failedCount: number } | null;
  onSelectFile: (file: File | null) => void;
  onConfirmImport: () => void;
  onDownloadTemplate: () => void;
}

export const HighSchoolImportModal: React.FC<ImportModalProps> = ({
  open,
  onClose,
  preview,
  isImporting,
  importError,
  importSuccess,
  onSelectFile,
  onConfirmImport,
  onDownloadTemplate,
}) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink-primary/40 backdrop-blur-[1px] animate-fadeIn">
      <div className="bg-surface border border-border-hairline rounded-[var(--radius-xl)] shadow-(--shadow-overlay) w-full max-w-[920px] max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-border-hairline flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="w-9 h-9 rounded-[10px] bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-4.5 h-4.5" />
            </span>
            <div>
              <h3 className="text-base font-bold text-ink-primary">
                Import Excel trường THPT
              </h3>
              <p className="text-xs text-ink-muted mt-0.5">
                Hỗ trợ đúng 8 cột: <span className="font-mono">STT · MSSV · Tên trường THPT · Tỉnh / thành / nước ngoài · Chuyên · Nước ngoài · Tư thục trong nước · Công lập trong nước</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-[var(--radius-sm)] text-ink-muted hover:text-ink-primary hover:bg-slate-100"
            aria-label="Đóng"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto flex-1 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-[var(--radius-lg)] border border-dashed border-blue-200 bg-blue-50/40">
            <div className="text-xs text-ink-secondary space-y-0.5">
              <p className="font-semibold text-ink-primary">
                Chọn file Excel (<span className="font-mono">.xlsx / .xls / .csv</span>)
              </p>
              <p>
                Các dấu <span className="font-mono font-semibold">x / X / 1 / ✓</span> được tự nhận diện. Dữ liệu trùng MSSV sẽ được cập nhật mới nhất mà không tạo dòng trùng.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onDownloadTemplate}
                className="h-9 px-3 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs font-medium text-ink-secondary hover:text-ink-primary hover:bg-slate-50 inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Tải file mẫu</span>
              </button>
              <label className="h-9 px-4 rounded-[var(--radius-md)] bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors">
                <Upload className="w-3.5 h-3.5" />
                <span>Chọn file Excel</span>
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  className="sr-only"
                  onChange={(e) => {
                    onSelectFile(e.target.files?.[0] ?? null);
                    e.currentTarget.value = '';
                  }}
                />
              </label>
            </div>
          </div>

          {importError && (
            <div className="p-3 rounded-[var(--radius-md)] bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{importError}</span>
            </div>
          )}

          {importSuccess && (
            <div className="p-3.5 rounded-[var(--radius-md)] bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0 text-emerald-600" />
              <span>
                Đã lưu thành công <strong className="font-mono">{importSuccess.saved.toLocaleString()}</strong> sinh viên vào database
                {importSuccess.failedCount > 0 ? ` (${importSuccess.failedCount} batch lỗi)` : ''}. Dashboard đã tự động cập nhật!
              </span>
            </div>
          )}

          {preview && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="p-3 rounded-[var(--radius-md)] bg-slate-50 border border-border-hairline">
                  <div className="text-[11px] text-ink-muted">Dòng hợp lệ</div>
                  <div className="text-lg font-bold font-mono tabular-nums text-ink-primary">
                    {preview.validRows.length.toLocaleString()}
                  </div>
                </div>
                <div className="p-3 rounded-[var(--radius-md)] bg-emerald-50/70 border border-emerald-200/80">
                  <div className="text-[11px] text-emerald-700">Thêm mới</div>
                  <div className="text-lg font-bold font-mono tabular-nums text-emerald-800">
                    {preview.newCount.toLocaleString()}
                  </div>
                </div>
                <div className="p-3 rounded-[var(--radius-md)] bg-blue-50/70 border border-blue-200/80">
                  <div className="text-[11px] text-blue-700">Cập nhật dòng cũ</div>
                  <div className="text-lg font-bold font-mono tabular-nums text-blue-800">
                    {preview.updateCount.toLocaleString()}
                  </div>
                </div>
                <div className="p-3 rounded-[var(--radius-md)] bg-amber-50/70 border border-amber-200/80">
                  <div className="text-[11px] text-amber-700">MSSV chưa có ở Core</div>
                  <div className="text-lg font-bold font-mono tabular-nums text-amber-800">
                    {preview.unknownCodes.length.toLocaleString()}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                {Object.entries(preview.typeCounts).map(([k, cnt]) => {
                  if (!cnt) return null;
                  const meta = SCHOOL_TYPE_MAP[k as keyof typeof SCHOOL_TYPE_MAP];
                  if (!meta) return null;
                  return (
                    <span
                      key={k}
                      className="px-2.5 py-0.5 rounded-full font-medium font-mono tabular-nums"
                      style={{ backgroundColor: meta.softBg, color: meta.textColor }}
                    >
                      {meta.shortLabel}: {cnt}
                    </span>
                  );
                })}
                {preview.duplicateCodesInFile.length > 0 && (
                  <span className="text-amber-700 font-medium">
                    · Trùng trong file: {preview.duplicateCodesInFile.length} MSSV (tự giữ dòng sau cùng)
                  </span>
                )}
              </div>

              {preview.unknownCodes.length > 0 && (
                <div className="p-2.5 rounded-[var(--radius-md)] bg-amber-50/60 border border-amber-200/70 text-[11px] text-amber-800">
                  <strong>Lưu ý:</strong> Các MSSV sau chưa có trong <span className="font-mono">core_students</span> (vẫn sẽ lưu sẵn vào bảng trường):{' '}
                  <span className="font-mono">
                    {preview.unknownCodes.slice(0, 12).join(', ')}
                    {preview.unknownCodes.length > 12 ? ` ... (+${preview.unknownCodes.length - 12})` : ''}
                  </span>
                </div>
              )}

              <div className="overflow-x-auto border border-border-hairline rounded-[var(--radius-md)] max-h-[260px]">
                <table className="w-full text-[11px] border-collapse">
                  <thead className="bg-slate-50 sticky top-0 border-b border-border-hairline">
                    <tr className="text-ink-secondary">
                      <th className="px-2.5 py-2 text-left">MSSV</th>
                      <th className="px-2.5 py-2 text-left">Tên trường THPT</th>
                      <th className="px-2.5 py-2 text-left">Tỉnh / thành</th>
                      <th className="px-2 py-2 text-center">Chuyên</th>
                      <th className="px-2 py-2 text-center">Nước ngoài</th>
                      <th className="px-2 py-2 text-center">Tư thục VN</th>
                      <th className="px-2 py-2 text-center">Công lập VN</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {preview.validRows.slice(0, 50).map((r) => (
                      <tr key={r.student_code} className="hover:bg-slate-50/70">
                        <td className="px-2.5 py-1.5 font-mono font-semibold">{r.student_code}</td>
                        <td className="px-2.5 py-1.5">{r.school_name}</td>
                        <td className="px-2.5 py-1.5 text-ink-secondary">{r.province || '—'}</td>
                        <td className="px-2 py-1.5 text-center font-bold text-indigo-600">
                          {r.is_specialized ? 'x' : ''}
                        </td>
                        <td className="px-2 py-1.5 text-center font-bold text-pink-600">
                          {r.is_international ? 'x' : ''}
                        </td>
                        <td className="px-2 py-1.5 text-center font-bold text-orange-600">
                          {r.is_private_vn ? 'x' : ''}
                        </td>
                        <td className="px-2 py-1.5 text-center font-bold text-teal-600">
                          {r.is_public_vn ? 'x' : ''}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {preview.validRows.length > 50 && (
                <p className="text-[11px] text-ink-muted text-right">
                  Đang xem trước 50 / {preview.validRows.length.toLocaleString()} dòng đầu tiên.
                </p>
              )}
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-border-hairline bg-slate-50/70 flex items-center justify-between gap-2">
          <span className="text-xs text-ink-muted truncate">
            {preview ? `File: ${preview.fileName}` : 'Chưa chọn file nào'}
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs font-medium text-ink-secondary hover:text-ink-primary"
            >
              Đóng
            </button>
            <button
              type="button"
              disabled={!preview || preview.validRows.length === 0 || isImporting}
              onClick={onConfirmImport}
              className="h-9 px-4 rounded-[var(--radius-md)] bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 transition-colors"
            >
              <Save className="w-3.5 h-3.5" />
              <span>
                {isImporting
                  ? 'Đang lưu vào database...'
                  : preview
                  ? `Lưu ${preview.validRows.length.toLocaleString()} dòng`
                  : 'Xác nhận lưu'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

// ============================================================
// 3. Single Student High School Edit Modal (Autocomplete from Catalog!)
// ============================================================
interface EditSingleModalProps {
  student: EnrichedHighSchoolStudent | null;
  schoolCatalog: HighSchoolCatalogEntry[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}

export const EditHighSchoolModal: React.FC<EditSingleModalProps> = ({
  student,
  schoolCatalog,
  onClose,
  onSaved,
}) => {
  const [schoolName, setSchoolName] = useState('');
  const [province, setProvince] = useState('');
  const [isSpecialized, setIsSpecialized] = useState(false);
  const [isInternational, setIsInternational] = useState(false);
  const [isPrivateVn, setIsPrivateVn] = useState(false);
  const [isPublicVn, setIsPublicVn] = useState(false);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!student) return;
    setSchoolName(student.hasSchool ? student.schoolName : '');
    setProvince(student.hasSchool && student.province !== 'Chưa rõ tỉnh/thành' ? student.province : '');
    setIsSpecialized(student.is_specialized);
    setIsInternational(student.is_international);
    setIsPrivateVn(student.is_private_vn);
    setIsPublicVn(student.is_public_vn);
    setNotes(student.notes || '');
    setErr(null);
  }, [student]);

  const suggestions = useMemo(() => {
    const q = schoolName.trim().toLowerCase();
    if (!q) return schoolCatalog.slice(0, 6);
    return schoolCatalog
      .filter((s) => s.school_name.toLowerCase().includes(q))
      .slice(0, 6);
  }, [schoolCatalog, schoolName]);

  if (!student) return null;

  const pickSuggestion = (entry: HighSchoolCatalogEntry) => {
    setSchoolName(entry.school_name);
    setProvince(entry.province);
    setIsSpecialized(entry.is_specialized);
    setIsInternational(entry.is_international);
    setIsPrivateVn(entry.is_private_vn);
    setIsPublicVn(entry.is_public_vn);
  };

  const handleSave = async () => {
    if (!schoolName.trim()) {
      setErr('Vui lòng nhập tên trường THPT.');
      return;
    }
    setSaving(true);
    setErr(null);
    try {
      const res = await upsertStudentHighSchools([
        {
          student_code: student.student_code,
          school_name: schoolName.trim(),
          province: province.trim(),
          is_specialized: isSpecialized,
          is_international: isInternational,
          is_private_vn: isPrivateVn,
          is_public_vn: isPublicVn,
          notes: notes.trim() || undefined,
        },
      ]);
      if (res.failed.length > 0) {
        throw new Error(res.failed[0].error);
      }
      await onSaved();
      onClose();
    } catch (e: any) {
      setErr(e?.message || 'Không thể lưu thông tin trường.');
    } finally {
      setSaving(false);
    }
  };

  const previewType = resolvePrimarySchoolType({
    student_code: student.student_code,
    school_name: schoolName,
    province,
    is_specialized: isSpecialized,
    is_international: isInternational,
    is_private_vn: isPrivateVn,
    is_public_vn: isPublicVn,
  });

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-ink-primary/45 backdrop-blur-[1px] animate-fadeIn">
      <div className="bg-surface border border-border-hairline rounded-[var(--radius-xl)] shadow-(--shadow-overlay) w-full max-w-[540px] overflow-hidden">
        <div className="px-5 py-4 border-b border-border-hairline flex items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-ink-primary">
              {student.hasSchool ? 'Cập nhật trường THPT' : 'Bổ sung trường THPT'}
            </h3>
            <p className="text-xs text-ink-muted mt-0.5">
              <span className="font-mono font-semibold text-ink-primary">{student.student_code}</span> ·{' '}
              {student.full_name} · {student.intakeCourse}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-[var(--radius-sm)] text-ink-muted hover:text-ink-primary hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {err && (
            <div className="p-2.5 rounded-[var(--radius-md)] bg-rose-50 border border-rose-200 text-rose-700 text-xs">
              {err}
            </div>
          )}

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-ink-primary">
              Tên trường THPT <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={schoolName}
              onChange={(e) => setSchoolName(e.target.value)}
              placeholder="VD: THPT Phan Châu Trinh"
              className="w-full h-9 px-3 rounded-[var(--radius-md)] border border-border-hairline text-xs text-ink-primary focus:outline-none focus:border-blue-400"
            />
            {suggestions.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                <span className="text-[10px] text-ink-muted self-center">Gợi ý nhanh:</span>
                {suggestions.map((entry) => (
                  <button
                    key={entry.school_name}
                    type="button"
                    onClick={() => pickSuggestion(entry)}
                    className="px-2 py-0.5 rounded-full bg-slate-100 hover:bg-blue-50 hover:text-blue-700 text-[10px] font-medium text-ink-secondary transition-colors"
                    title="Chọn để tự động điền tỉnh/thành và loại trường"
                  >
                    {entry.school_name} ({entry.count})
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-ink-primary">
              Tỉnh / thành / nước ngoài
            </label>
            <input
              type="text"
              value={province}
              onChange={(e) => setProvince(e.target.value)}
              placeholder="VD: Đà Nẵng, TP.HCM, Hà Nội, Singapore..."
              className="w-full h-9 px-3 rounded-[var(--radius-md)] border border-border-hairline text-xs text-ink-primary focus:outline-none focus:border-blue-400"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-semibold text-ink-primary">
                Phân loại trường (tick chọn)
              </label>
              <span
                className="text-[10px] font-semibold px-2 py-0.5 rounded-full"
                style={{
                  backgroundColor: SCHOOL_TYPE_MAP[previewType].softBg,
                  color: SCHOOL_TYPE_MAP[previewType].textColor,
                }}
              >
                {SCHOOL_TYPE_MAP[previewType].shortLabel}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {[
                { label: 'Chuyên', checked: isSpecialized, set: setIsSpecialized, accent: 'accent-indigo-600' },
                { label: 'Nước ngoài', checked: isInternational, set: setIsInternational, accent: 'accent-pink-600' },
                { label: 'Tư thục trong nước', checked: isPrivateVn, set: setIsPrivateVn, accent: 'accent-orange-600' },
                { label: 'Công lập trong nước', checked: isPublicVn, set: setIsPublicVn, accent: 'accent-teal-600' },
              ].map((opt) => (
                <label
                  key={opt.label}
                  className="flex items-center gap-2 px-3 py-2 rounded-[var(--radius-md)] border border-border-hairline bg-slate-50/60 hover:bg-slate-50 cursor-pointer text-xs text-ink-primary"
                >
                  <input
                    type="checkbox"
                    checked={opt.checked}
                    onChange={(e) => opt.set(e.target.checked)}
                    className={`w-3.5 h-3.5 rounded ${opt.accent}`}
                  />
                  <span>{opt.label}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-ink-primary">Ghi chú (tùy chọn)</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ghi chú thêm nếu cần..."
              className="w-full h-9 px-3 rounded-[var(--radius-md)] border border-border-hairline text-xs text-ink-primary focus:outline-none focus:border-blue-400"
            />
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-border-hairline bg-slate-50/70 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs font-medium text-ink-secondary hover:text-ink-primary"
          >
            Hủy
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="h-9 px-4 rounded-[var(--radius-md)] bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Đang lưu...' : 'Lưu thông tin'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

// ============================================================
// 4. Missing High School Students Alert Modal
// ============================================================
interface MissingModalProps {
  open: boolean;
  onClose: () => void;
  missingStudents: EnrichedHighSchoolStudent[];
  onEditStudent: (stu: EnrichedHighSchoolStudent) => void;
  onExportMissingExcel: () => void;
}

export const MissingHighSchoolModal: React.FC<MissingModalProps> = ({
  open,
  onClose,
  missingStudents,
  onEditStudent,
  onExportMissingExcel,
}) => {
  const [search, setSearch] = useState('');
  const [onlyActive, setOnlyActive] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return missingStudents.filter((r) => {
      if (onlyActive && r.statusGroup !== 'active') return false;
      if (q && !r.searchBlob.includes(q)) return false;
      return true;
    });
  }, [missingStudents, search, onlyActive]);

  const cohortBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of missingStudents) {
      map.set(s.intakeCourse, (map.get(s.intakeCourse) ?? 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]).slice(0, 6);
  }, [missingStudents]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink-primary/40 backdrop-blur-[1px] animate-fadeIn">
      <div className="bg-surface border border-border-hairline rounded-[var(--radius-xl)] shadow-(--shadow-overlay) w-full max-w-[920px] max-h-[88vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-border-hairline bg-amber-50/60 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="w-9 h-9 rounded-[10px] bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-4.5 h-4.5" />
            </span>
            <div>
              <h3 className="text-base font-bold text-ink-primary">
                Sinh viên chưa cập nhật trường THPT ({missingStudents.length.toLocaleString()})
              </h3>
              <p className="text-xs text-ink-secondary mt-0.5">
                Phát hiện từ đối chiếu tự động giữa <span className="font-mono">core_students</span> và <span className="font-mono">student_high_schools</span>.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-[var(--radius-sm)] text-ink-muted hover:text-ink-primary hover:bg-amber-100/70"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-3 border-b border-border-hairline space-y-2.5">
          {cohortBreakdown.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="text-ink-muted">Tập trung nhiều ở Intake:</span>
              {cohortBreakdown.map(([term, cnt]) => (
                <span
                  key={term}
                  className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200/80 text-amber-800 font-mono tabular-nums"
                >
                  {term}: {cnt}
                </span>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-1 min-w-[220px]">
              <div className="relative flex-1 max-w-[320px]">
                <Search className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Tìm MSSV, họ tên, ngành..."
                  className="w-full h-8.5 pl-8 pr-3 rounded-[var(--radius-md)] border border-border-hairline text-xs focus:outline-none focus:border-blue-400"
                />
              </div>
              <label className="inline-flex items-center gap-1.5 text-xs text-ink-secondary cursor-pointer whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={onlyActive}
                  onChange={(e) => setOnlyActive(e.target.checked)}
                  className="w-3.5 h-3.5 rounded accent-blue-600"
                />
                Chỉ SV Đang học
              </label>
            </div>

            <button
              type="button"
              onClick={onExportMissingExcel}
              className="h-8.5 px-3 rounded-[var(--radius-md)] bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Xuất Excel mẫu để điền</span>
            </button>
          </div>
        </div>

        <div className="overflow-y-auto flex-1">
          <table className="w-full text-xs border-collapse">
            <thead className="bg-slate-50 sticky top-0 border-b border-border-hairline text-ink-secondary">
              <tr>
                <th className="px-4 py-2.5 text-left">MSSV</th>
                <th className="px-3 py-2.5 text-left">Họ tên</th>
                <th className="px-3 py-2.5 text-left">Intake</th>
                <th className="px-3 py-2.5 text-left">Ngành</th>
                <th className="px-3 py-2.5 text-left">Trạng thái</th>
                <th className="px-4 py-2.5 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-ink-muted">
                    Không có sinh viên thiếu nào khớp bộ lọc.
                  </td>
                </tr>
              ) : (
                filtered.slice(0, 150).map((stu) => {
                  const gm = STATUS_GROUP_MAP[stu.statusGroup];
                  return (
                    <tr key={stu.student_code} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2 font-mono font-semibold whitespace-nowrap">
                        {stu.student_code}
                      </td>
                      <td className="px-3 py-2 truncate max-w-[190px]">{stu.full_name}</td>
                      <td className="px-3 py-2 font-mono tabular-nums text-ink-secondary whitespace-nowrap">
                        {stu.intakeCourse}
                      </td>
                      <td className="px-3 py-2 text-ink-secondary truncate max-w-[180px]">
                        {stu.major}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <span
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium"
                          style={{ backgroundColor: gm.softBg, color: gm.textColor }}
                        >
                          {stu.statusRaw}
                        </span>
                      </td>
                      <td className="px-4 py-2 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onEditStudent(stu)}
                          className="px-2.5 py-1 rounded-[var(--radius-sm)] bg-blue-50 hover:bg-blue-100 text-blue-700 text-[11px] font-semibold transition-colors"
                        >
                          Bổ sung trường
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
          {filtered.length > 150 && (
            <div className="py-2.5 text-center text-[11px] text-ink-muted bg-slate-50 border-t border-border-hairline">
              Đang hiển thị 150 / {filtered.length.toLocaleString()} dòng. Hãy tìm kiếm hoặc xuất Excel để điền toàn bộ.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
