/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  CalculationResult,
  FilterSettings,
  NoteStore,
  OvertimeStore,
  TeachingSession,
} from '../../types/lecturerReport';
import { SWINBURNE_LOGO_URL } from '../../utils/lecturerReport/constants';
import { formatDocumentDateText, formatDisplayDateVN } from '../../utils/lecturerReport/dateUtils';
import {
  Printer,
  ChevronDown,
  ChevronUp,
  Edit3,
  FileDown,
  Plus,
  Trash2,
  FileSpreadsheet,
  Save,
  Clock,
  AlertTriangle,
  RotateCcw,
  Eye,
  EyeOff,
  X,
  CheckCircle2,
  Info,
} from 'lucide-react';

interface TeachingHoursDocumentProps {
  result: CalculationResult;
  filter: FilterSettings;
  overtimeStore: OvertimeStore;
  noteStore?: NoteStore;
  onUpdateOvertime: (sessionKey: string, hours: number) => void;
  onUpdateNote?: (sessionKey: string, note: string) => void;
  onDeleteSession?: (sessionId: string) => void;
  onExcludeSession?: (session: TeachingSession, note?: string) => void;
  onRestoreSession?: (session: TeachingSession) => void;
  onRestoreAllForLecturer?: (lecturerUser: string) => void;
  onDeleteManualSession?: (session: TeachingSession, deleteGlobal?: boolean) => void;
  onEditManualSession?: (session: TeachingSession) => void;
  onPersistManualSessionInline?: (session: TeachingSession, overtimeHours: number, note: string) => void;
  onOpenAddSessionForLecturer?: (localUser: string) => void;
  onPrint: () => void;
  onSavePDF: () => void;
  onExportExcel: () => void;
  onSaveReport?: () => void;
  isSaving?: boolean;
  isFinalReport?: boolean;
  onRecalculate?: () => void;
  unsavedChangesCount?: number;
}

interface NoteCellProps {
  sessionId: string;
  note: string;
  onChange?: (sessionId: string, val: string) => void;
  onBlur?: () => void;
  isPrefilled?: boolean;
}

const NoteCell: React.FC<NoteCellProps> = ({ sessionId, note, onChange, onBlur, isPrefilled }) => {
  const textareaRef = React.useRef<HTMLTextAreaElement>(null);

  React.useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${Math.max(34, textareaRef.current.scrollHeight)}px`;
    }
  }, [note]);

  return (
    <td className="border border-black px-2 py-1 align-middle text-left w-[26%] overflow-hidden relative">
      <div className="relative flex items-center">
        <textarea
          ref={textareaRef}
          rows={1}
          value={note}
          onChange={(e) => {
            onChange?.(sessionId, e.target.value);
          }}
          onBlur={onBlur}
          placeholder="Ghi chú tăng tiết..."
          className="w-full block text-left text-[11px] leading-snug bg-transparent no-print focus:outline-none focus:bg-blue-50/50 rounded px-1.5 py-0.5 text-slate-800 border border-transparent hover:border-slate-300 focus:border-blue-400 resize-none break-words whitespace-pre-wrap word-break-break-word overflow-hidden min-h-[34px]"
        />
        {isPrefilled && (
          <span
            className="no-print absolute right-1 bottom-1 text-emerald-600 hover:text-emerald-700 cursor-help"
            title="Đã tự động lấy ghi chú từ lần lưu trước"
          >
            <Clock className="w-2.5 h-2.5" />
          </span>
        )}
      </div>
      <div className="hidden print:block text-[10px] leading-tight text-left text-black whitespace-pre-wrap break-words word-break-break-word min-h-[1rem]">
        {note}
      </div>
    </td>
  );
};

export const TeachingHoursDocument: React.FC<TeachingHoursDocumentProps> = ({
  result,
  filter,
  overtimeStore,
  noteStore,
  onUpdateOvertime,
  onUpdateNote,
  onDeleteSession,
  onExcludeSession,
  onRestoreSession,
  onRestoreAllForLecturer,
  onDeleteManualSession,
  onEditManualSession,
  onPersistManualSessionInline,
  onOpenAddSessionForLecturer,
  onPrint,
  onSavePDF,
  onExportExcel,
  onSaveReport,
  isSaving,
  isFinalReport,
  onRecalculate,
  unsavedChangesCount = 0,
}) => {
  const [logoErr, setLogoErr] = useState(false);
  const [collapsedLecturers, setCollapsedLecturers] = useState<Record<string, boolean>>({});
  const [showHiddenMap, setShowHiddenMap] = useState<Record<string, boolean>>({});
  const [showRecalculateConfirm, setShowRecalculateConfirm] = useState(false);

  const [confirmDeleteSession, setConfirmDeleteSession] = useState<{
    session: TeachingSession;
    isManual: boolean;
  } | null>(null);
  const [deleteGlobalAdjustment, setDeleteGlobalAdjustment] = useState(false);
  const [deductReason, setDeductReason] = useState('Ẩn khỏi biên bản');

  const toggleCollapse = (user: string) => {
    setCollapsedLecturers((prev) => ({
      ...prev,
      [user]: !prev[user],
    }));
  };

  const toggleShowHidden = (user: string) => {
    setShowHiddenMap((prev) => ({
      ...prev,
      [user]: !prev[user],
    }));
  };

  const { vi: dateViText, en: dateEnText } = formatDocumentDateText(filter.documentDate);

  const autoFilledSignDate = (() => {
    if (filter.documentDate && /^\d{4}-\d{2}-\d{2}$/.test(filter.documentDate)) {
      const [y, m, d] = filter.documentDate.split('-');
      return `${d} / ${m} / ${y}`;
    }
    const now = new Date();
    const d = String(now.getDate()).padStart(2, '0');
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const y = now.getFullYear();
    return `${d} / ${m} / ${y}`;
  })();

  const visibleFacultyHeads = React.useMemo(() => {
    if (filter.facultyHeads && Array.isArray(filter.facultyHeads)) {
      return filter.facultyHeads.filter((h) => h.showSignature && h.name?.trim());
    }
    if (filter.showFacultyHead && filter.facultyHead?.trim()) {
      return [{ name: filter.facultyHead, showSignature: true }];
    }
    return [];
  }, [filter.facultyHeads, filter.showFacultyHead, filter.facultyHead]);

  const showAO = filter.showAcademicOfficer ?? true;
  const showHA = filter.showHeadOfAcademic ?? true;
  const totalVisibleSigners = (showAO ? 1 : 0) + visibleFacultyHeads.length + (showHA ? 1 : 0);

  const gridColsClass =
    totalVisibleSigners >= 4
      ? 'grid-cols-2 sm:grid-cols-4'
      : totalVisibleSigners === 3
      ? 'grid-cols-1 sm:grid-cols-3'
      : totalVisibleSigners === 2
      ? 'grid-cols-1 sm:grid-cols-2 max-w-2xl mx-auto'
      : totalVisibleSigners === 1
      ? 'grid-cols-1 max-w-xs mx-auto'
      : 'hidden';

  return (
    <div className="w-full pb-6 space-y-6">
      <div
        id="print-document-container"
        className="doc-container bg-white text-black p-6 sm:p-10 md:p-12 border border-border-hairline shadow-(--shadow-elevated) print:shadow-none print:border-none print:p-0 font-sans w-full max-w-5xl mx-auto rounded-[var(--radius-lg)] print:max-w-none"
      >
        <div className="border-b border-black/20 pb-4 mb-4">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              {!logoErr ? (
                <img
                  src={SWINBURNE_LOGO_URL}
                  alt="Swinburne Vietnam"
                  className="h-12 w-auto object-contain shrink-0"
                  onError={() => setLogoErr(true)}
                />
              ) : (
                <div className="h-11 px-2.5 bg-[#C8102E] text-white flex flex-col justify-center items-start leading-tight rounded-xs shrink-0 font-bold text-xs uppercase">
                  <span>SWIN</span>
                  <span className="text-black bg-white px-0.5">BURNE</span>
                </div>
              )}
              <div>
                <div className="text-[13px] font-bold text-black tracking-tight uppercase leading-none">
                  Swinburne Vietnam
                </div>
                <div className="text-[11px] text-gray-700 font-medium tracking-tight mt-0.5">
                  Danang Location · Academic Department
                </div>
              </div>
            </div>

            <div className="text-right">
              <span className="text-[10px] font-mono text-gray-600 border border-gray-400 px-2 py-0.5 rounded-xs">
                SWB-DANANG / ACA-08
              </span>
            </div>
          </div>

          <div className="text-center mt-5 space-y-1">
            <h1 className="text-[18px] sm:text-[20px] font-bold text-[#C8102E] uppercase tracking-wide leading-tight">
              BIÊN BẢN TÍNH GIỜ DẠY CỦA GIẢNG VIÊN
            </h1>
            <h2 className="text-[13px] sm:text-[14px] font-bold text-gray-800 uppercase tracking-wider not-italic">
              MINUTES OF TEACHING HOURS CALCULATION FOR LECTURERS
            </h2>
          </div>

          {isFinalReport && (
            <div className="mt-4 px-3.5 py-2.5 bg-status-completed-bg border border-status-completed-border rounded-[var(--radius-md)] flex items-center justify-between gap-3 text-xs text-status-completed no-print">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  <strong>Báo cáo Chính thức (Final):</strong> Đang hiển thị chính xác số liệu đã chốt và lưu trong cơ sở dữ liệu. Không tự động tính lại.
                </span>
              </div>
              {onRecalculate && (
                <button
                  type="button"
                  onClick={() => setShowRecalculateConfirm(true)}
                  className="px-3 py-1.5 bg-surface hover:bg-emerald-100 text-status-completed font-semibold text-[11px] rounded-[var(--radius-sm)] border border-status-completed-border cursor-pointer transition-colors flex items-center gap-1.5 shrink-0 whitespace-nowrap"
                  title="Tính lại toàn bộ số liệu theo lịch và COD hiện tại"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Recalculate</span>
                </button>
              )}
            </div>
          )}
        </div>

        <div className="text-[12px] space-y-2 mb-5 leading-relaxed">
          <p className="font-semibold text-slate-900">
            Căn cứ vào thời khóa biểu và bảng điểm danh giảng dạy thực tế trên hệ thống Supabase, Phòng Đào tạo Swinburne Vietnam (Danang) lập biên bản thống kê giờ dạy của các giảng viên như sau:
          </p>
          <p className="italic text-gray-700 -mt-1">
            Based on the timetable and actual teaching records in the Supabase database, the Academic Department of Swinburne Vietnam (Danang) hereby records the teaching hours of the lecturers as follows:
          </p>

          <div className="pt-2 border-t border-gray-200 space-y-1.5 text-[12px]">
            <div>
              <span className="font-bold text-black">Thời gian thống kê / Statistical period:</span>{' '}
              <span className="font-bold text-[#002D72] underline underline-offset-2">
                {result.periodText}
              </span>
            </div>
            <div>
              <span className="font-bold text-black">Đơn vị tính / Unit:</span>{' '}
              <span className="font-semibold text-[#002D72]">
                Giờ giảng (Teaching hours)
              </span>
            </div>
          </div>
        </div>

        <div className="my-6">
          <h2 className="text-[14px] font-bold uppercase text-[#002D72] tracking-wide mb-2 flex items-center justify-between">
            <span>I. TỔNG HỢP GIỜ DẠY / SUMMARY OF TEACHING HOURS</span>
            <span className="text-[11px] font-normal text-gray-600 lowercase italic no-print">
              (sắp xếp theo tổng giờ giảm dần)
            </span>
          </h2>

          {result.hasAnyDiscrepancy && (
            <div className="mb-3 bg-amber-50 border border-amber-300 rounded-lg p-2.5 text-xs text-amber-950 flex items-center gap-2 no-print shadow-2xs">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                <strong>Lưu ý:</strong> Biên bản đang có <strong>{result.totalHiddenCount}</strong> ca dạy chính thức bị ẩn khỏi tính toán. Số liệu thời khóa biểu gốc: <strong>{result.dbTotalOfficialHours}h</strong>, hiện đang tính: <strong>{result.totalOfficialHours}h</strong>.
              </span>
            </div>
          )}

          <div className="overflow-x-auto print:overflow-visible">
            <table className="w-full border-collapse border border-black text-[11px] leading-tight">
              <thead className="table-header-group">
                <tr className="bg-gray-100 print:bg-transparent font-bold text-center text-black">
                  <th className="border border-black px-2 py-2 w-14 text-center align-middle">
                    STT<br /><span className="text-[9.5px] font-normal text-gray-700 italic">No.</span>
                  </th>
                  <th className="border border-black px-3 py-2 text-left align-middle">
                    Giảng viên<br /><span className="text-[9.5px] font-normal text-gray-700 italic">Lecturer</span>
                  </th>
                  <th className="border border-black px-2.5 py-2 w-20 text-center align-middle">
                    Loại<br /><span className="text-[9.5px] font-normal text-gray-700 italic">Type</span>
                  </th>
                  <th className="border border-black px-3 py-2 w-28 text-center align-middle">
                    Mã GV<br /><span className="text-[9.5px] font-normal text-gray-700 italic">ID</span>
                  </th>
                  <th className="border border-black px-3 py-2 w-28 text-center align-middle">
                    Chính thức<br /><span className="text-[9.5px] font-normal text-gray-700 italic">Official</span>
                  </th>
                  <th className="border border-black px-3 py-2 w-28 text-center align-middle">
                    Tăng tiết (COD)<br /><span className="text-[9.5px] font-normal text-gray-700 italic">Overtime</span>
                  </th>
                  <th className="border border-black px-3 py-2 w-32 text-center align-middle">
                    Tổng giờ<br /><span className="text-[9.5px] font-normal text-gray-700 italic">Total Hours</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {result.lecturers.length > 0 ? (
                  result.lecturers.map((lecturer) => (
                    <tr key={lecturer.localUser} className="h-9 hover:bg-slate-50 print:hover:bg-transparent">
                      <td className="border border-black px-2 py-1.5 text-center font-medium">
                        {lecturer.stt}
                      </td>
                      <td className="border border-black px-3 py-1.5 font-bold text-blue-950">
                        <div className="flex items-center gap-1.5">
                          <span>{lecturer.fullName}</span>
                          {lecturer.overtimeHours > 0 && (
                            <span className="no-print text-[9.5px] font-bold text-amber-900 bg-amber-100/90 border border-amber-300 px-1.5 py-0.2 rounded-full">
                              +{lecturer.overtimeHours}h COD
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="border border-black px-2.5 py-1.5 text-center font-semibold text-slate-800">
                        {lecturer.lecturerType || 'Major'}
                      </td>
                      <td className="border border-black px-3 py-1.5 text-center font-mono font-medium text-slate-800">
                        {lecturer.localUser}
                      </td>
                      <td className="border border-black px-3 py-1.5 text-center font-medium text-slate-800">
                        <div>{lecturer.officialHours}</div>
                        {lecturer.hasDiscrepancy && (
                          <div
                            className="no-print text-[9px] font-bold text-amber-800 bg-amber-50 border border-amber-300 rounded px-1 py-0.2 mt-0.5 inline-block"
                            title={`TKB gốc: ${lecturer.dbOfficialHours}h (Đã ẩn ${lecturer.hiddenCount} ca)`}
                          >
                            TKB: {lecturer.dbOfficialHours}h (-{lecturer.hiddenOfficialHours}h)
                          </div>
                        )}
                      </td>
                      <td className="border border-black px-3 py-1.5 text-center font-semibold text-amber-900">
                        {lecturer.overtimeHours > 0 ? lecturer.overtimeHours : '-'}
                      </td>
                      <td className="border border-black px-3 py-1.5 text-center font-bold text-[12.5px] text-[#002D72]">
                        {lecturer.totalHours}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={7} className="border border-black py-6 text-center text-gray-500 italic">
                      Không có ca dạy nào khớp với bộ lọc ngày, giảng viên và lớp đã chọn.
                    </td>
                  </tr>
                )}
                <tr className="bg-gray-100 print:bg-transparent font-bold text-black h-9 border-t-2 border-black">
                  <td colSpan={4} className="border border-black px-3 py-1.5 text-center uppercase tracking-wider text-[11.5px]">
                    TỔNG CỘNG / GRAND TOTAL
                  </td>
                  <td className="border border-black px-3 py-1.5 text-center font-bold text-[12px] text-slate-900">
                    <div>{result.totalOfficialHours}</div>
                    {result.hasAnyDiscrepancy && (
                      <div className="no-print text-[9.5px] font-semibold text-amber-800 mt-0.5">
                        (TKB: {result.dbTotalOfficialHours}h · Ẩn {result.totalHiddenCount} ca)
                      </div>
                    )}
                  </td>
                  <td className="border border-black px-3 py-1.5 text-center font-bold text-[12px] text-amber-900">
                    {result.totalOvertimeHours}
                  </td>
                  <td className="border border-black px-3 py-1.5 text-center font-bold text-[13px] text-[#C8102E] print:text-black">
                    {result.grandTotalHours}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div className="my-6 space-y-6">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="text-[14px] font-bold uppercase text-[#002D72] tracking-wide">
                II. CHI TIẾT GIỜ DẠY THEO TỪNG GIẢNG VIÊN / DETAILED TEACHING HOURS BY LECTURER
              </h2>
              <div className="text-[11px] text-slate-500 italic no-print flex items-center gap-1">
                <Edit3 className="w-3.5 h-3.5 text-blue-700" />
                <span>Chỉnh sửa giờ COD, ghi chú và xóa ca dạy trực tiếp</span>
              </div>
            </div>

            <div className="no-print px-3.5 py-2.5 rounded-[var(--radius-md)] border border-border-hairline bg-surface-subtle/70 text-[11px] text-ink-secondary flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Info className="w-3.5 h-3.5 text-brand-navy shrink-0" />
                <span>
                  Ca tăng tiết thủ công (COD độc lập) và ẩn ca TKB được lưu trực tiếp lên Supabase.{' '}
                  <strong>COD &amp; ghi chú của ca chính thức</strong> chỉ lưu tạm theo phiên làm việc cho tới khi bấm{' '}
                  <strong>&quot;Save&quot;</strong>.
                </span>
              </div>
              {unsavedChangesCount > 0 && (
                <span className="font-semibold text-status-warning bg-status-warning-bg border border-status-warning-border px-2 py-0.5 rounded-[var(--radius-sm)] font-mono tabular-nums whitespace-nowrap shrink-0">
                  {unsavedChangesCount} unsaved
                </span>
              )}
            </div>
          </div>

          {result.lecturers.map((lecturer) => {
            const isCollapsed = !!collapsedLecturers[lecturer.localUser];
            return (
              <div
                key={lecturer.localUser}
                className="space-y-2 pt-3 border-t border-gray-300 first:border-t-0"
              >
                <div className="flex items-center justify-between flex-wrap gap-2" style={{ breakAfter: 'avoid', pageBreakAfter: 'avoid' }}>
                  <h3 className="text-[13px] font-bold text-black flex items-center flex-wrap gap-2">
                    <span>
                      {lecturer.stt}. Giảng viên / Lecturer{' '}
                      <span className="text-[#002D72] underline underline-offset-2">
                        {lecturer.fullName}
                      </span>
                    </span>
                    <span className="font-mono text-[11px] font-normal text-gray-600">
                      (Mã GV: {lecturer.localUser})
                    </span>

                    {lecturer.overtimeHours > 0 && (
                      <span className="no-print text-[10px] font-bold px-2 py-0.5 rounded-[var(--radius-sm)] bg-status-warning-bg text-status-warning border border-status-warning-border font-mono tabular-nums">
                        +{lecturer.overtimeHours}h COD
                      </span>
                    )}

                    {lecturer.hasDiscrepancy && (
                      <span className="no-print text-[10px] font-semibold px-2 py-0.5 rounded-[var(--radius-sm)] bg-status-warning-bg text-status-warning border border-status-warning-border flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3" />
                        <span>{lecturer.hiddenCount} hidden</span>
                      </span>
                    )}
                  </h3>

                  <div className="flex items-center gap-1.5 no-print">
                    <button
                      type="button"
                      onClick={() => onOpenAddSessionForLecturer?.(lecturer.localUser)}
                      className="text-[11px] text-brand-navy bg-status-studying-bg hover:bg-sky-100 border border-status-studying-border px-2.5 py-1 rounded-[var(--radius-sm)] font-semibold flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap shrink-0"
                      title="Thêm ca dạy tăng tiết (COD) cho giảng viên này"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Add COD</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => toggleCollapse(lecturer.localUser)}
                      className="text-[11px] text-ink-secondary hover:text-ink-primary flex items-center gap-1 px-2.5 py-1 rounded-[var(--radius-sm)] border border-border-hairline bg-surface hover:bg-surface-subtle font-semibold cursor-pointer transition-colors whitespace-nowrap shrink-0"
                    >
                      {isCollapsed ? (
                        <>
                          <ChevronDown className="w-3.5 h-3.5" />
                          <span>Expand ({lecturer.sessions.length})</span>
                        </>
                      ) : (
                        <>
                          <ChevronUp className="w-3.5 h-3.5" />
                          <span>Collapse</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {lecturer.hasDiscrepancy && (
                  <div className="bg-status-warning-bg border border-status-warning-border rounded-[var(--radius-md)] p-3 sm:p-3.5 text-xs text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
                    <div className="flex items-start sm:items-center gap-2.5">
                      <AlertTriangle className="w-4 h-4 text-status-warning shrink-0 mt-0.5 sm:mt-0" />
                      <div>
                        <div className="font-bold text-amber-950">
                          Lệch tổng Giờ chính thức với database (đã ẩn {lecturer.hiddenCount} ca dạy)
                        </div>
                        <div className="text-[11.5px] text-amber-900 font-mono tabular-nums">
                          Theo TKB gốc: <strong>{lecturer.dbOfficialHours}h</strong> | Đang tính: <strong>{lecturer.officialHours}h</strong> (giảm {lecturer.hiddenOfficialHours}h).
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => toggleShowHidden(lecturer.localUser)}
                        className="px-2.5 py-1.5 bg-surface hover:bg-amber-100 text-amber-900 border border-status-warning-border rounded-[var(--radius-sm)] text-xs font-semibold cursor-pointer transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
                      >
                        {showHiddenMap[lecturer.localUser] ? <EyeOff className="w-3.5 h-3.5 text-status-warning" /> : <Eye className="w-3.5 h-3.5 text-status-warning" />}
                        <span>{showHiddenMap[lecturer.localUser] ? 'Hide List' : `Hidden (${lecturer.hiddenCount})`}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onRestoreAllForLecturer?.(lecturer.localUser)}
                        className="px-2.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-[var(--radius-sm)] text-xs font-semibold cursor-pointer transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
                        title="Khôi phục lại tất cả các ca đã ẩn của giảng viên này"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Restore All</span>
                      </button>
                    </div>
                  </div>
                )}

                {showHiddenMap[lecturer.localUser] && lecturer.excludedSessions && lecturer.excludedSessions.length > 0 && (
                  <div className="bg-status-warning-bg/60 border border-dashed border-status-warning-border rounded-[var(--radius-md)] p-3 space-y-2 no-print">
                    <div className="flex items-center justify-between text-xs font-bold text-amber-950">
                      <span className="flex items-center gap-1.5">
                        <EyeOff className="w-3.5 h-3.5 text-status-warning" />
                        <span>Danh sách {lecturer.excludedSessions.length} ca dạy đã ẩn khỏi biên bản:</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => onRestoreAllForLecturer?.(lecturer.localUser)}
                        className="text-[11px] text-amber-900 hover:text-amber-950 underline font-semibold cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Restore All
                      </button>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left border-collapse border border-amber-200 bg-surface rounded-[var(--radius-sm)] overflow-hidden">
                        <thead>
                          <tr className="bg-amber-100/70 text-amber-950 font-bold text-[11px]">
                            <th className="border border-amber-200 px-2 py-1.5 text-center w-12">STT</th>
                            <th className="border border-amber-200 px-3 py-1.5">Ngày dạy</th>
                            <th className="border border-amber-200 px-3 py-1.5">Lớp</th>
                            <th className="border border-amber-200 px-3 py-1.5 text-center">Giờ TKB</th>
                            <th className="border border-amber-200 px-3 py-1.5">Slots</th>
                            <th className="border border-amber-200 px-3 py-1.5 text-center w-28">Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {lecturer.excludedSessions.map((ex, exIdx) => (
                            <tr key={ex.id} className="hover:bg-amber-50/50 text-ink-secondary">
                              <td className="border border-amber-200 px-2 py-1.5 text-center font-mono text-ink-muted">
                                {exIdx + 1}
                              </td>
                              <td className="border border-amber-200 px-3 py-1.5 font-semibold text-ink-primary font-mono tabular-nums line-through">
                                {ex.dateFormatted}
                              </td>
                              <td className="border border-amber-200 px-3 py-1.5 line-through">
                                {ex.className === 'GENERAL' || ex.className?.toUpperCase() === 'GENERAL'
                                  ? 'Việc chung / General'
                                  : ex.className}
                              </td>
                              <td className="border border-amber-200 px-3 py-1.5 text-center font-bold font-mono tabular-nums text-ink-secondary">
                                {ex.officialHours}h
                              </td>
                              <td className="border border-amber-200 px-3 py-1.5 text-ink-secondary">
                                {ex.slots.join(', ')}
                              </td>
                              <td className="border border-amber-200 px-2 py-1.5 text-center">
                                <button
                                  type="button"
                                  onClick={() => onRestoreSession?.(ex)}
                                  className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-[var(--radius-sm)] text-[11px] font-semibold cursor-pointer transition-colors inline-flex items-center gap-1 mx-auto whitespace-nowrap shrink-0"
                                  title="Khôi phục ca này vào biên bản"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  <span>Restore</span>
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {!isCollapsed && (
                  <div className="overflow-x-auto print:overflow-visible">
                    <table className="w-full table-fixed border-collapse border border-black text-[10.5px] leading-tight">
                      <colgroup>
                        <col className="w-[5%]" style={{ width: '5%' }} />
                        <col className="w-[15%]" style={{ width: '15%' }} />
                        <col className="w-[16%]" style={{ width: '16%' }} />
                        <col className="w-[15%]" style={{ width: '15%' }} />
                        <col className="w-[16%]" style={{ width: '16%' }} />
                        <col className="w-[26%]" style={{ width: '26%' }} />
                        <col className="w-[7%] print:hidden" style={{ width: '7%' }} />
                      </colgroup>
                      <thead className="table-header-group">
                        <tr className="bg-gray-100 print:bg-transparent font-bold text-center text-black">
                          <th className="border border-black px-1 py-1.5 w-[5%] text-center align-middle">
                            STT<br /><span className="text-[8.5px] font-normal text-gray-700 italic">No.</span>
                          </th>
                          <th className="border border-black px-1.5 py-1.5 w-[15%] text-center align-middle">
                            Ngày dạy<br /><span className="text-[8.5px] font-normal text-gray-700 italic">Teaching Date</span>
                          </th>
                          <th className="border border-black px-1.5 py-1.5 w-[16%] text-center align-middle">
                            Lớp<br /><span className="text-[8.5px] font-normal text-gray-700 italic">Class</span>
                          </th>
                          <th className="border border-black px-1.5 py-1.5 w-[15%] text-center align-middle">
                            Giờ chính thức<br />
                            <span className="text-[8.5px] font-normal text-gray-700 italic">Official hours</span>
                          </th>
                          <th className="border border-black px-1.5 py-1.5 w-[16%] text-center align-middle">
                            Giờ tăng tiết (COD)<br />
                            <span className="text-[8.5px] font-normal text-gray-700 italic">COD hours</span>
                          </th>
                          <th className="border border-black px-2 py-1.5 w-[26%] text-center align-middle">
                            Ghi chú<br />
                            <span className="text-[8.5px] font-normal text-gray-700 italic">Note</span>
                          </th>
                          <th className="border border-black px-1 py-1.5 w-[7%] text-center align-middle print:hidden">
                            Xóa
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {lecturer.sessions.map((session, sIdx) => {
                          const overtimeVal = overtimeStore[session.id] ?? session.overtimeHours ?? 0;
                          return (
                            <tr
                              key={session.id}
                              className={`h-8 hover:bg-slate-50 print:hover:bg-transparent ${
                                session.isManual ? 'bg-amber-50/50 print:bg-transparent' : ''
                              }`}
                            >
                              <td className="border border-black px-1 py-1 text-center font-medium align-middle">
                                {sIdx + 1}
                              </td>
                              <td className="border border-black px-1.5 py-1 text-center font-semibold text-slate-800 align-middle">
                                {session.dateFormatted}
                              </td>
                              <td className="border border-black px-1.5 py-1 text-center font-medium text-slate-700 align-middle break-words">
                                {session.className === 'GENERAL' || session.className?.toUpperCase() === 'GENERAL' ? (
                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 font-bold border border-purple-200 text-[10px]">
                                    Việc chung / General
                                  </span>
                                ) : (
                                  <span>{session.className}</span>
                                )}
                                {session.isManual && session.className !== 'GENERAL' && (
                                  <span className="no-print ml-1 text-[9px] bg-amber-100 text-amber-800 font-bold px-1 py-0.2 rounded">
                                    COD
                                  </span>
                                )}
                              </td>
                              <td className="border border-black px-1.5 py-1 text-center font-bold text-[#002D72] align-middle">
                                {session.officialHours}
                              </td>
                              <td className="border border-black px-1.5 py-1 text-center align-middle">
                                <div className="flex items-center justify-center gap-1">
                                  <input
                                    type="number"
                                    min="0"
                                    max="24"
                                    step="0.5"
                                    value={overtimeVal === 0 ? '' : overtimeVal}
                                    onChange={(e) => {
                                      const val = parseFloat(e.target.value) || 0;
                                      onUpdateOvertime(session.id, Math.max(0, val));
                                    }}
                                    onBlur={() => {
                                      if (session.isManual && onPersistManualSessionInline) {
                                        const currentNote = noteStore?.[session.id] ?? session.note ?? '';
                                        onPersistManualSessionInline(session, overtimeVal, currentNote);
                                      }
                                    }}
                                    placeholder="0"
                                    className="w-14 text-center font-bold text-amber-950 bg-transparent no-print focus:outline-none focus:ring-1 focus:ring-amber-500 border border-slate-300 rounded px-1 py-0.5 text-xs"
                                  />
                                  {session.isPrefilledFromGlobal && overtimeVal > 0 && (
                                    <span
                                      className="no-print text-emerald-600 hover:text-emerald-700 cursor-help"
                                      title="Đã tự động lấy giờ tăng tiết từ lần lưu trước"
                                    >
                                      <Clock className="w-3 h-3 inline-block" />
                                    </span>
                                  )}
                                  <span className="hidden print:inline-block font-bold text-black text-center text-xs">
                                    {overtimeVal > 0 ? overtimeVal : 0}
                                  </span>
                                </div>
                              </td>

                              <NoteCell
                                sessionId={session.id}
                                note={noteStore?.[session.id] ?? session.note ?? ''}
                                onChange={onUpdateNote}
                                onBlur={() => {
                                  if (session.isManual && onPersistManualSessionInline) {
                                    const currentNote = noteStore?.[session.id] ?? session.note ?? '';
                                    onPersistManualSessionInline(session, overtimeVal, currentNote);
                                  }
                                }}
                                isPrefilled={session.isPrefilledFromGlobal && !!(noteStore?.[session.id] ?? session.note)}
                              />

                              <td className="border border-black px-1 py-1 text-center align-middle print:hidden">
                                <div className="flex items-center justify-center gap-0.5">
                                  {session.isManual && onEditManualSession && (
                                    <button
                                      type="button"
                                      onClick={() => onEditManualSession(session)}
                                      className="p-1 rounded text-slate-400 hover:text-blue-700 hover:bg-blue-50 transition-colors cursor-pointer"
                                      title="Sửa ca tăng tiết thủ công này"
                                    >
                                      <Edit3 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setDeleteGlobalAdjustment(false);
                                      setDeductReason(noteStore?.[session.id] ?? session.note ?? 'Ẩn khỏi biên bản');
                                      setConfirmDeleteSession({
                                        session,
                                        isManual: Boolean(session.isManual),
                                      });
                                    }}
                                    className={`p-1 rounded transition-colors cursor-pointer ${
                                      session.isManual
                                        ? 'text-slate-400 hover:text-red-600 hover:bg-red-50'
                                        : 'text-slate-400 hover:text-amber-700 hover:bg-amber-50'
                                    }`}
                                    title={
                                      session.isManual
                                        ? 'Xóa ca tăng tiết (COD) này khỏi hệ thống'
                                        : 'Ẩn ca dạy chính thức này khỏi biên bản'
                                    }
                                  >
                                    <Trash2 className="w-3.5 h-3.5 mx-auto" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}

                        <tr className="bg-gray-100 print:bg-transparent font-bold text-black h-8">
                          <td colSpan={3} className="border border-black px-3 py-1 text-center font-bold uppercase">
                            Tổng / Subtotal
                          </td>
                          <td className="border border-black px-1.5 py-1 text-center font-bold text-[11.5px] text-[#002D72]">
                            <div>{lecturer.officialHours}</div>
                            {lecturer.hasDiscrepancy && (
                              <div className="no-print text-[9px] font-normal text-amber-800">
                                (TKB: {lecturer.dbOfficialHours}h)
                              </div>
                            )}
                          </td>
                          <td className="border border-black px-1.5 py-1 text-center font-bold text-[11.5px] text-amber-900">
                            {lecturer.overtimeHours > 0 ? lecturer.overtimeHours : '0'}
                          </td>
                          <td className="border border-black px-2 py-1 text-center text-xs font-bold text-[#002D72]">
                            Tổng: {lecturer.totalHours}h
                          </td>
                          <td className="border border-black px-1 py-1 print:hidden"></td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="my-8 pt-4 border-t-2 border-black space-y-4 break-inside-avoid print-break-before print:break-before-page">
          <h2 className="text-[14px] font-bold uppercase text-[#002D72] tracking-wide">
            III. KẾT LUẬN / CONCLUSION
          </h2>

          <div className="text-[12px] space-y-1 leading-relaxed">
            <p className="font-semibold text-black">
              Tổng số giờ dạy của tất cả giảng viên trên từ {formatDisplayDateVN(filter.fromDate)} đến {formatDisplayDateVN(filter.toDate)} là{' '}
              <strong className="text-[#C8102E] print:text-black font-bold text-[13px] underline underline-offset-4">
                {result.grandTotalHours} giờ
              </strong>
              {' '}(trong đó: {result.totalOfficialHours} giờ chính thức, {result.totalOvertimeHours} giờ tăng tiết COD).
            </p>
            <p className="italic text-gray-700">
              The total teaching hours of all lecturers above during {formatDisplayDateVN(filter.fromDate)} to {formatDisplayDateVN(filter.toDate)} is{' '}
              <strong>{result.grandTotalHours} hours</strong> (including {result.totalOfficialHours} official hours, {result.totalOvertimeHours} COD hours).
            </p>
          </div>

          <div className="text-[12px] space-y-1 pt-2 leading-relaxed text-slate-800">
            <p>
              Biên bản này được lập để làm cơ sở thanh toán thù lao giảng dạy và lưu hồ sơ theo quy định của Nhà trường.
            </p>
            <p className="italic text-gray-600">
              This minutes is made as the basis for teaching remuneration payment and for record-keeping in accordance with the University’s regulations.
            </p>
          </div>

          <div className="text-right text-[12px] pt-3">
            <span className="font-semibold text-slate-900">Đà Nẵng, {dateViText}</span>
            <span className="text-gray-600 italic ml-2">/ {dateEnText}</span>
          </div>

          {totalVisibleSigners > 0 && (
            <div className={`mt-6 pt-3 border-t border-gray-300 grid ${gridColsClass} gap-6 text-center break-inside-avoid`}>
              {showAO && (
                <div className="flex flex-col items-center">
                  <div className="font-bold text-[13px] text-black uppercase leading-tight">
                    CÁN BỘ TC&amp;QLĐT
                  </div>
                  <div className="italic text-[11px] text-gray-700 leading-tight">Academic Officer</div>
                  <div className="italic text-[10px] text-gray-500 mt-0.5">(Ký, ghi rõ họ tên)</div>
                  <div className="h-16 w-full"></div>
                  <div className="font-bold text-[13px] text-blue-950 pt-1">
                    {filter.academicOfficer}
                  </div>
                </div>
              )}

              {visibleFacultyHeads.map((head, idx) => (
                <div key={`fh-${idx}-${head.name}`} className="flex flex-col items-center">
                  <div className="font-bold text-[13px] text-black uppercase leading-tight">
                    CHỦ NHIỆM BỘ MÔN
                  </div>
                  <div className="italic text-[11px] text-gray-700 leading-tight">Faculty Head</div>
                  <div className="italic text-[10px] text-gray-500 mt-0.5">(Ký, ghi rõ họ tên)</div>
                  <div className="h-16 w-full"></div>
                  <div className="font-bold text-[13px] text-blue-950 pt-1">
                    {head.name}
                  </div>
                </div>
              ))}

              {showHA && (
                <div className="flex flex-col items-center">
                  <div className="font-bold text-[13px] text-black uppercase leading-tight">
                    TRƯỞNG BAN ĐÀO TẠO
                  </div>
                  <div className="italic text-[11px] text-gray-700 leading-tight">Head of Academic Department</div>
                  <div className="italic text-[10px] text-gray-500 mt-0.5">(Ký, ghi rõ họ tên)</div>
                  <div className="h-16 w-full"></div>
                  <div className="font-bold text-[13px] text-blue-950 pt-1">
                    {filter.headOfAcademic}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="mt-8 pt-4 border-t border-gray-300 break-inside-avoid">
            <div className="text-[12.5px] font-bold text-black uppercase tracking-wide mb-3">
              XÁC NHẬN CỦA CÁC GIẢNG VIÊN GIẢNG DẠY / CONFIRMATION BY LECTURERS:
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
              {result.lecturers.map((lecturer) => (
                <div
                  key={`sign-${lecturer.localUser}`}
                  className="border border-slate-400 p-2.5 rounded-xs text-center flex flex-col justify-between min-h-[115px] bg-slate-50/25 print:bg-transparent"
                >
                  <div>
                    <div className="font-bold text-[12px] text-blue-950 truncate" title={lecturer.fullName}>
                      {lecturer.fullName}
                    </div>
                    <div className="text-[10.5px] text-gray-700 font-mono mt-0.5">
                      Mã GV: {lecturer.localUser} • {lecturer.totalHours} giờ
                    </div>
                    <div className="text-[9.5px] text-gray-500 italic mt-0.5">
                      (Ký xác nhận giờ dạy)
                    </div>
                  </div>
                  <div className="flex-1 min-h-[30px]"></div>
                  <div className="text-[10px] font-medium text-gray-800 border-t border-dotted border-gray-300 pt-1">
                    Ngày / Date: {autoFilledSignDate}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Sticky Bottom Bar cleanly scoped inside main workspace */}
      <div className="sticky bottom-3 z-30 rounded-[var(--radius-lg)] bg-surface/95 backdrop-blur-md border border-border-hairline px-4 sm:px-5 py-3 shadow-(--shadow-overlay) no-print max-w-5xl mx-auto">
        <div className="w-full flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="text-xs text-ink-secondary flex items-center gap-2.5">
            <span className="font-bold text-ink-primary">
              Total: <span className="text-brand-red font-mono tabular-nums text-sm">{result.grandTotalHours}h</span>
            </span>
            <span className="text-slate-300">|</span>
            <span className="hidden sm:inline font-mono tabular-nums text-[11.5px]">
              {result.lecturers.length} lecturers · {result.totalOfficialHours}h official + {result.totalOvertimeHours}h COD
            </span>
          </div>

          <div className="flex items-center flex-wrap gap-2 w-full sm:w-auto justify-end">
            <button
              type="button"
              onClick={onExportExcel}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-status-completed bg-status-completed-bg hover:bg-emerald-100 rounded-[var(--radius-md)] border border-status-completed-border transition-colors cursor-pointer whitespace-nowrap shrink-0"
              title="Xuất bảng tính tổng hợp và chi tiết ra Excel (.xlsx)"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Export .xlsx</span>
            </button>

            <button
              type="button"
              onClick={onSavePDF}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-ink-primary bg-surface hover:bg-surface-subtle rounded-[var(--radius-md)] border border-border-hairline transition-colors cursor-pointer whitespace-nowrap shrink-0"
              title="Lưu biên bản dưới dạng PDF"
            >
              <FileDown className="w-3.5 h-3.5 text-ink-secondary" />
              <span>PDF</span>
            </button>

            <button
              type="button"
              onClick={onPrint}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-brand-navy hover:bg-brand-navy-hover rounded-[var(--radius-md)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              title="In biên bản theo khổ giấy A4"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print</span>
            </button>

            {onSaveReport && (
              <button
                type="button"
                disabled={isSaving}
                onClick={onSaveReport}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-brand-red hover:bg-brand-red-hover text-white rounded-[var(--radius-md)] font-semibold text-xs shadow-(--shadow-card) transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                title="Lưu báo cáo vào hệ thống Quản trị báo cáo Supabase"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{isSaving ? 'Saving...' : 'Save'}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {confirmDeleteSession && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4 no-print animate-fadeIn">
          <div
            className="bg-surface rounded-[var(--radius-xl)] shadow-(--shadow-overlay) border border-border-hairline w-full max-w-md overflow-hidden animate-scaleUp"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className={`px-5 py-4 border-b flex items-center justify-between ${
                confirmDeleteSession.isManual
                  ? 'bg-status-failed-bg border-status-failed-border'
                  : 'bg-status-warning-bg border-status-warning-border'
              }`}
            >
              <div className="flex items-center gap-3">
                <div
                  className={`w-9 h-9 rounded-[var(--radius-md)] flex items-center justify-center ${
                    confirmDeleteSession.isManual
                      ? 'bg-rose-100 text-status-failed'
                      : 'bg-amber-100 text-status-warning'
                  }`}
                >
                  <Trash2 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-ink-primary">
                    {confirmDeleteSession.isManual
                      ? 'Xác nhận xóa ca tăng tiết (COD)'
                      : 'Ẩn ca dạy khỏi biên bản'}
                  </h3>
                  <p className="text-[11px] text-ink-secondary mt-0.5">
                    {confirmDeleteSession.isManual
                      ? 'Ca dạy thêm ngoài thời khóa biểu'
                      : 'Ca dạy chính thức từ thời khóa biểu'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setConfirmDeleteSession(null)}
                className="p-1.5 text-ink-muted hover:text-ink-primary hover:bg-surface rounded-[var(--radius-md)] cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs">
              <div className="bg-surface-subtle rounded-[var(--radius-md)] p-3.5 border border-border-hairline space-y-1.5 font-medium text-ink-primary">
                <div className="flex justify-between">
                  <span className="text-ink-muted">Giảng viên:</span>
                  <span className="font-bold text-ink-primary">
                    {confirmDeleteSession.session.lecturerUser}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-ink-muted">Ngày dạy:</span>
                  <span className="font-semibold font-mono tabular-nums">{confirmDeleteSession.session.dateFormatted}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-ink-muted">Lớp học:</span>
                  <span className="font-semibold">
                    {confirmDeleteSession.session.className === 'GENERAL' ||
                    confirmDeleteSession.session.className?.toUpperCase() === 'GENERAL'
                      ? 'Việc chung / General'
                      : confirmDeleteSession.session.className}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-ink-muted">Số giờ ca dạy:</span>
                  <span className="font-bold text-brand-navy font-mono tabular-nums">
                    {confirmDeleteSession.isManual
                      ? `${confirmDeleteSession.session.overtimeHours}h COD`
                      : `${confirmDeleteSession.session.officialHours}h Chính thức`}
                  </span>
                </div>
                {confirmDeleteSession.session.note && (
                  <div className="pt-1.5 border-t border-border-hairline text-ink-secondary">
                    <span className="text-ink-muted">Ghi chú:</span> {confirmDeleteSession.session.note}
                  </div>
                )}
              </div>

              {confirmDeleteSession.isManual ? (
                <div className="space-y-2">
                  <p className="text-ink-secondary leading-relaxed">
                    Ca dạy này được lưu trong bảng ca tăng tiết thủ công (<code>teaching_manual_sessions</code>). Khi xác nhận xóa, hệ thống sẽ đánh dấu xóa mềm (<code>is_deleted = true</code>) và gỡ khỏi biên bản.
                  </p>
                  <label className="flex items-center gap-2 p-2.5 rounded-[var(--radius-md)] bg-status-warning-bg border border-status-warning-border cursor-pointer">
                    <input
                      type="checkbox"
                      checked={deleteGlobalAdjustment}
                      onChange={(e) => setDeleteGlobalAdjustment(e.target.checked)}
                      className="rounded text-brand-red focus:ring-brand-red"
                    />
                    <span className="text-[11.5px] font-semibold text-amber-950">
                      Đồng thời xóa bản ghi điều chỉnh COD trên toàn hệ thống (nếu có)
                    </span>
                  </label>
                </div>
              ) : (
                <div className="text-ink-secondary space-y-2.5 leading-relaxed">
                  <p>
                    Ca này nằm trong <strong>thời khóa biểu chính thức ({confirmDeleteSession.session.officialHours} giờ)</strong>.
                  </p>
                  <div>
                    <label className="block text-[11px] font-bold text-ink-primary mb-1">
                      Lý do ẩn / trừ giờ (ghi vào Deduct):
                    </label>
                    <input
                      type="text"
                      value={deductReason}
                      onChange={(e) => setDeductReason(e.target.value)}
                      placeholder="Ví dụ: Giảng viên nghỉ phép, dồn lớp, đổi ca..."
                      className="w-full px-3 py-2 border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500 text-xs bg-surface"
                    />
                  </div>
                  <div className="text-amber-950 bg-status-warning-bg border border-status-warning-border rounded-[var(--radius-md)] p-2.5 text-[11.5px] flex items-start gap-2">
                    <Info className="w-4 h-4 text-status-warning shrink-0 mt-0.5" />
                    <span>
                      Ca này sẽ bị ẩn khỏi biên bản ngay lập tức và đồng bộ vào bảng <strong>Deduct</strong>. Bạn có thể khôi phục lại bất kỳ lúc nào qua nút &quot;Hidden&quot; hoặc tab Deduct.
                    </span>
                  </div>
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-border-hairline bg-surface-subtle/60 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteSession(null)}
                className="px-4 py-2 text-xs font-semibold text-ink-secondary hover:text-ink-primary bg-surface border border-border-hairline rounded-[var(--radius-md)] hover:bg-surface-subtle transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const sess = confirmDeleteSession.session;
                  const isMan = confirmDeleteSession.isManual;
                  const reason = deductReason.trim() || 'Ẩn khỏi biên bản';
                  setConfirmDeleteSession(null);
                  if (isMan) {
                    if (onDeleteManualSession) {
                      onDeleteManualSession(sess, deleteGlobalAdjustment);
                    } else {
                      onDeleteSession?.(sess.id);
                    }
                  } else {
                    if (onExcludeSession) {
                      onExcludeSession(sess, reason);
                    } else {
                      onDeleteSession?.(sess.id);
                    }
                  }
                }}
                className={`px-4 py-2 text-xs font-semibold text-white rounded-[var(--radius-md)] transition-colors shadow-(--shadow-card) cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  confirmDeleteSession.isManual
                    ? 'bg-brand-red hover:bg-brand-red-hover'
                    : 'bg-amber-600 hover:bg-amber-700'
                }`}
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{confirmDeleteSession.isManual ? 'Delete COD' : 'Hide Session'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {showRecalculateConfirm && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4 no-print animate-fadeIn">
          <div
            className="bg-surface rounded-[var(--radius-xl)] shadow-(--shadow-overlay) border border-border-hairline w-full max-w-md overflow-hidden animate-scaleUp"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b bg-status-warning-bg border-status-warning-border flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-[var(--radius-md)] bg-amber-100 text-status-warning flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-ink-primary">
                    Xác nhận Tính lại Báo cáo Chính thức
                  </h3>
                  <p className="text-[11px] text-status-warning mt-0.5">
                    Báo cáo này đã chốt (Final)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowRecalculateConfirm(false)}
                className="text-ink-muted hover:text-ink-primary hover:bg-surface p-1.5 rounded-[var(--radius-md)] cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs text-ink-secondary leading-relaxed">
              <p>
                Bạn có chắc chắn muốn <strong>tính lại toàn bộ số liệu</strong> của biên bản báo cáo này theo lịch giảng dạy và dữ liệu COD hiện tại trong cơ sở dữ liệu?
              </p>
              <div className="p-3 bg-status-warning-bg/70 border border-status-warning-border rounded-[var(--radius-md)] text-amber-950 text-[11.5px]">
                Số liệu đã chốt trước đây sẽ được làm mới lại. Bạn có thể lưu lại bản mới sau khi tính toán.
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-border-hairline bg-surface-subtle/60 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowRecalculateConfirm(false)}
                className="px-4 py-2 text-xs font-semibold text-ink-secondary hover:text-ink-primary bg-surface border border-border-hairline rounded-[var(--radius-md)] hover:bg-surface-subtle transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowRecalculateConfirm(false);
                  onRecalculate?.();
                }}
                className="px-4 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-[var(--radius-md)] transition-colors shadow-(--shadow-card) cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Recalculate</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
