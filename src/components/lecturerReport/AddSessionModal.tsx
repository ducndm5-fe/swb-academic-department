/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { X, Plus, Calendar, Clock, BookOpen, User, FileText, Sparkles, Loader2, Save, Info } from 'lucide-react';
import { LecturerFilterOption } from '../../utils/lecturerReport/calculator';
import { TeachingSession, TeachingAdjustment } from '../../types/lecturerReport';
import { formatDisplayDateVN, formatLocalDateToISO } from '../../utils/lecturerReport/dateUtils';
import { makeAdjustmentKey } from '../../services/lecturerReportService';

export interface ManualSessionInput {
  manualSessionId?: string;
  localSessionId?: string;
  lecturer_local_user: string;
  session_date: string; // YYYY-MM-DD
  class_name: string;
  slots: string[];
  overtime_hours: number;
  note: string;
}

interface AddSessionModalProps {
  isOpen: boolean;
  onClose: () => void;
  availableLecturers: LecturerFilterOption[];
  availableClasses: string[];
  defaultLecturer?: string;
  filterFromDate?: string;
  filterToDate?: string;
  editingSession?: TeachingSession | null;
  onSaveManualSession: (input: ManualSessionInput) => Promise<{ success: boolean; error?: string }>;
  adjustmentsMap?: Map<string, TeachingAdjustment>;
}

export const AddSessionModal: React.FC<AddSessionModalProps> = ({
  isOpen,
  onClose,
  availableLecturers,
  availableClasses,
  defaultLecturer,
  filterFromDate,
  filterToDate,
  editingSession,
  onSaveManualSession,
  adjustmentsMap,
}) => {
  const isEditMode = Boolean(editingSession);

  const resolveDefaultDate = () => {
    const todayIso = formatLocalDateToISO(new Date());
    if (filterFromDate && filterToDate) {
      if (todayIso >= filterFromDate && todayIso <= filterToDate) {
        return todayIso;
      }
      return filterFromDate;
    }
    return todayIso;
  };

  const [selectedLecturer, setSelectedLecturer] = useState<string>(
    defaultLecturer || availableLecturers[0]?.localUser || ''
  );
  const [dateVal, setDateVal] = useState<string>(resolveDefaultDate);
  const [className, setClassName] = useState<string>('GENERAL');
  const [isCustomClass, setIsCustomClass] = useState(false);
  const [customClassName, setCustomClassName] = useState('');
  const [slotText, setSlotText] = useState('COD 1, COD 2');
  const [overtimeHours, setOvertimeHours] = useState<number>(2);
  const [note, setNote] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [prefilledNotice, setPrefilledNotice] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setPrefilledNotice(null);

    if (editingSession) {
      setSelectedLecturer(editingSession.lecturerUser.toLowerCase().trim().split('@')[0]);
      const iso =
        editingSession.parsedDate instanceof Date &&
        !isNaN(editingSession.parsedDate.getTime()) &&
        editingSession.parsedDate.getTime() !== 0
          ? formatLocalDateToISO(editingSession.parsedDate)
          : formatLocalDateToISO(editingSession.dateFormatted);
      setDateVal(iso || resolveDefaultDate());

      const cls = editingSession.className || 'GENERAL';
      const inDropdown =
        cls === 'GENERAL' || availableClasses.some((c) => c === cls);
      if (inDropdown) {
        setIsCustomClass(false);
        setClassName(cls);
        setCustomClassName('');
      } else {
        setIsCustomClass(true);
        setCustomClassName(cls);
      }

      setSlotText(
        Array.isArray(editingSession.slots) && editingSession.slots.length > 0
          ? editingSession.slots.join(', ')
          : cls === 'GENERAL'
          ? 'GENERAL'
          : 'COD'
      );
      setOvertimeHours(Number(editingSession.overtimeHours) || 1);
      setNote(editingSession.note || '');
    } else {
      if (defaultLecturer) {
        setSelectedLecturer(defaultLecturer);
      } else if (availableLecturers[0]?.localUser) {
        setSelectedLecturer(availableLecturers[0].localUser);
      }
      setDateVal(resolveDefaultDate());
      setClassName('GENERAL');
      setIsCustomClass(false);
      setCustomClassName('');
      setSlotText('COD 1, COD 2');
      setOvertimeHours(2);
      setNote('');
    }
  }, [isOpen, editingSession, defaultLecturer, availableLecturers, availableClasses, filterFromDate, filterToDate]);

  useEffect(() => {
    if (!adjustmentsMap || !isOpen || isEditMode) return;
    const cleanUser = selectedLecturer.toLowerCase().trim().split('@')[0];
    const finalClass = isCustomClass ? customClassName.trim() : className.trim();
    if (!cleanUser || !dateVal || !finalClass || finalClass === 'GENERAL') {
      setPrefilledNotice(null);
      return;
    }

    const key = makeAdjustmentKey(cleanUser, dateVal, finalClass);
    const existing = adjustmentsMap.get(key);
    if (existing) {
      setPrefilledNotice(
        `Lớp ${finalClass} ngày này đã có ${existing.overtime_hours}h COD ở điều chỉnh toàn cục. Thêm ở đây sẽ tạo thêm một ca thủ công độc lập.`
      );
    } else {
      setPrefilledNotice(null);
    }
  }, [isOpen, isEditMode, selectedLecturer, dateVal, className, isCustomClass, customClassName, adjustmentsMap]);

  if (!isOpen) return null;

  const isOutsideActiveRange =
    Boolean(filterFromDate && filterToDate && dateVal) &&
    (dateVal < filterFromDate! || dateVal > filterToDate!);

  const handleSave = async () => {
    if (!selectedLecturer) {
      setErrorMsg('Vui lòng chọn giảng viên');
      return;
    }
    if (!dateVal) {
      setErrorMsg('Vui lòng chọn ngày dạy COD');
      return;
    }
    const finalClass = isCustomClass ? customClassName.trim() : className.trim();
    if (!finalClass) {
      setErrorMsg('Vui lòng nhập tên lớp học');
      return;
    }
    if (overtimeHours <= 0) {
      setErrorMsg('Số giờ COD phải lớn hơn 0');
      return;
    }

    const cleanUser = selectedLecturer.toLowerCase().trim().split('@')[0];
    const slotsArr = slotText
      .split(/[,;\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    const payload: ManualSessionInput = {
      manualSessionId: editingSession?.manualSessionId,
      localSessionId: editingSession?.id,
      lecturer_local_user: cleanUser,
      session_date: dateVal,
      class_name: finalClass,
      slots: slotsArr.length > 0 ? slotsArr : [finalClass === 'GENERAL' ? 'GENERAL' : 'COD'],
      overtime_hours: overtimeHours,
      note: note.trim() || (finalClass === 'GENERAL' ? 'Công tác chung / General' : 'Tăng tiết (COD)'),
    };

    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await onSaveManualSession(payload);
      if (res.success) {
        onClose();
      } else {
        setErrorMsg(res.error || 'Không thể lưu ca thủ công lên Supabase');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Lỗi khi lưu ca thủ công');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4 animate-fadeIn">
      <div
        className="bg-surface rounded-[var(--radius-xl)] shadow-(--shadow-overlay) border border-border-hairline w-full max-w-lg overflow-hidden animate-scaleUp"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-border-hairline flex items-center justify-between bg-surface">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-[var(--radius-md)] bg-brand-red-light text-brand-red border border-rose-200 flex items-center justify-center">
              {isEditMode ? <Save className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            </div>
            <div>
              <h3 className="text-sm font-bold text-ink-primary">
                {isEditMode
                  ? 'Chỉnh sửa Ca Tăng Tiết Thủ Công (COD)'
                  : 'Thêm Ca Dạy Tăng Tiết (COD / Overtime)'}
              </h3>
              <p className="text-xs text-ink-muted mt-0.5">
                Lưu trực tiếp vào bảng <code>teaching_manual_sessions</code> trên Supabase
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            className="p-1.5 text-ink-muted hover:text-ink-primary hover:bg-surface-subtle rounded-[var(--radius-md)] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          <div>
            <label className="block font-semibold text-ink-primary mb-1 flex items-center gap-1.5">
              <User className="w-3.5 h-3.5 text-ink-muted" />
              <span>Giảng viên giảng dạy</span>
              <span className="text-brand-red">*</span>
            </label>
            <select
              value={selectedLecturer}
              onChange={(e) => setSelectedLecturer(e.target.value)}
              className="w-full px-3 py-2 border border-border-hairline rounded-[var(--radius-md)] bg-surface font-medium text-ink-primary focus:ring-2 focus:ring-brand-red/25 focus:border-brand-red outline-none"
            >
              {availableLecturers.map((l) => (
                <option key={l.localUser} value={l.localUser}>
                  {l.fullName} ({l.localUser})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-ink-primary mb-1 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-ink-muted" />
                <span>Ngày dạy thực tế</span>
                <span className="text-brand-red">*</span>
              </label>
              <input
                type="date"
                value={dateVal}
                onChange={(e) => setDateVal(e.target.value)}
                className="w-full px-3 py-2 border border-border-hairline rounded-[var(--radius-md)] bg-surface font-mono tabular-nums font-semibold text-ink-primary focus:ring-2 focus:ring-brand-red/25 focus:border-brand-red outline-none"
              />
            </div>

            <div>
              <label className="block font-semibold text-ink-primary mb-1 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-ink-muted" />
                <span>Số giờ tăng tiết (COD)</span>
                <span className="text-brand-red">*</span>
              </label>
              <input
                type="number"
                min="0.5"
                max="24"
                step="0.5"
                value={overtimeHours}
                onChange={(e) => setOvertimeHours(parseFloat(e.target.value) || 0)}
                className="w-full px-3 py-2 border border-border-hairline rounded-[var(--radius-md)] bg-surface font-mono tabular-nums font-bold text-brand-red focus:ring-2 focus:ring-brand-red/25 focus:border-brand-red outline-none"
              />
            </div>
          </div>

          {isOutsideActiveRange && filterFromDate && filterToDate && (
            <div className="p-2.5 bg-status-warning-bg border border-status-warning-border text-amber-950 rounded-[var(--radius-md)] text-[11.5px] flex items-start gap-2">
              <Info className="w-4 h-4 text-status-warning shrink-0 mt-0.5" />
              <span>
                Ngày <strong>{formatDisplayDateVN(dateVal)}</strong> nằm ngoài khoảng lọc hiện tại ({formatDisplayDateVN(filterFromDate)} – {formatDisplayDateVN(filterToDate)}). Ca vẫn được lưu vào Supabase và sẽ hiển thị khi bạn chọn khoảng ngày chứa ngày này.
              </span>
            </div>
          )}

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="font-semibold text-ink-primary flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5 text-ink-muted" />
                <span>Lớp học</span>
                <span className="text-brand-red">*</span>
              </label>
              <button
                type="button"
                onClick={() => setIsCustomClass(!isCustomClass)}
                className="text-[11px] text-brand-navy hover:underline font-semibold cursor-pointer whitespace-nowrap shrink-0"
              >
                {isCustomClass ? 'Select Class' : 'Custom Class'}
              </button>
            </div>

            {prefilledNotice && (
              <div className="mb-2 p-2.5 bg-status-studying-bg border border-status-studying-border text-brand-navy rounded-[var(--radius-md)] text-[11.5px] flex items-center gap-1.5 font-medium">
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>{prefilledNotice}</span>
              </div>
            )}

            {isCustomClass ? (
              <input
                type="text"
                placeholder="Ví dụ: GCS5.1, COS10009, Workshop-AI..."
                value={customClassName}
                onChange={(e) => setCustomClassName(e.target.value)}
                className="w-full px-3 py-2 border border-border-hairline rounded-[var(--radius-md)] bg-surface font-medium text-ink-primary focus:ring-2 focus:ring-brand-red/25 focus:border-brand-red outline-none"
              />
            ) : (
              <select
                value={className}
                onChange={(e) => setClassName(e.target.value)}
                className="w-full px-3 py-2 border border-border-hairline rounded-[var(--radius-md)] bg-surface font-semibold text-ink-primary focus:ring-2 focus:ring-brand-red/25 focus:border-brand-red outline-none"
              >
                <option value="GENERAL" className="font-bold text-purple-700 bg-purple-50">
                  ★ Việc chung / General
                </option>
                <optgroup label="Danh sách lớp học (Classes)">
                  {availableClasses
                    .filter((cls) => cls !== 'GENERAL' && cls !== 'Việc chung / General')
                    .map((cls) => (
                      <option key={cls} value={cls}>
                        {cls}
                      </option>
                    ))}
                </optgroup>
              </select>
            )}

            {!isCustomClass && className === 'GENERAL' && (
              <p className="mt-1.5 text-[11px] text-status-elective bg-status-elective-bg border border-status-elective-border rounded-[var(--radius-sm)] px-2.5 py-1.5 leading-relaxed">
                <strong>Việc chung / General:</strong> Áp dụng cho các công tác giảng dạy không gắn với một lớp cụ thể (họp bộ môn, chấm thi, coi thi, chuẩn bị học liệu, công tác học thuật...). Hỗ trợ nhiều ca cùng ngày.
              </p>
            )}
          </div>

          <div>
            <label className="block font-semibold text-ink-primary mb-1">
              Ký hiệu ca / slots
            </label>
            <input
              type="text"
              placeholder="e.g. S1, S2 hoặc Ca 1, Ca 2"
              value={slotText}
              onChange={(e) => setSlotText(e.target.value)}
              className="w-full px-3 py-2 border border-border-hairline rounded-[var(--radius-md)] bg-surface font-medium text-ink-primary focus:ring-2 focus:ring-brand-red/25 focus:border-brand-red outline-none"
            />
          </div>

          <div>
            <label className="block font-semibold text-ink-primary mb-1 flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5 text-ink-muted" />
              <span>Ghi chú nguyên nhân tăng tiết</span>
            </label>
            <textarea
              rows={2}
              placeholder="Ví dụ: Tăng tiết hướng dẫn đồ án, Dạy bù nghỉ lễ 2/9 theo phê duyệt của BCN bộ môn..."
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full px-3 py-2 border border-border-hairline rounded-[var(--radius-md)] bg-surface font-medium text-ink-primary focus:ring-2 focus:ring-brand-red/25 focus:border-brand-red outline-none resize-none"
            />
          </div>

          {errorMsg && (
            <div className="p-2.5 bg-status-failed-bg border border-status-failed-border text-status-failed rounded-[var(--radius-md)] text-xs">
              {errorMsg}
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-border-hairline bg-surface-subtle/60 flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-ink-secondary hover:text-ink-primary bg-surface border border-border-hairline rounded-[var(--radius-md)] hover:bg-surface-subtle transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={handleSave}
            className="px-4 py-2 text-xs font-semibold text-white bg-brand-red hover:bg-brand-red-hover rounded-[var(--radius-md)] transition-colors shadow-(--shadow-card) cursor-pointer flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Saving...</span>
              </>
            ) : isEditMode ? (
              <>
                <Save className="w-3.5 h-3.5" />
                <span>Save</span>
              </>
            ) : (
              <>
                <Plus className="w-3.5 h-3.5" />
                <span>Add COD</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
