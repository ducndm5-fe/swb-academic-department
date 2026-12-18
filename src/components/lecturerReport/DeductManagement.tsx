/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo } from 'react';
import {
  MinusCircle,
  Plus,
  Search,
  Edit2,
  RefreshCw,
  AlertCircle,
  X,
  RotateCcw,
  Info,
} from 'lucide-react';
import { LecturerRecord, TeachingDeduction } from '../../types/lecturerReport';
import {
  formatLocalDateToISO,
  formatDisplayDateVN,
  computeNextMonth15thIf16th,
} from '../../utils/lecturerReport/dateUtils';
import {
  buildLecturerIndex,
  resolveLecturerRecord,
  getLecturerType,
  normalizeLecturerHandle,
  LecturerType,
} from '../../utils/lecturerReport/calculator';
import { LecturerSearchSelect } from './LecturerSearchSelect';

interface DeductManagementProps {
  deductions: TeachingDeduction[];
  lecturers: LecturerRecord[];
  classes: string[];
  isLoading: boolean;
  onRefresh: () => void;
  onSaveDeduction: (ded: TeachingDeduction) => Promise<{ success: boolean; error?: string }>;
  onDeleteDeduction: (
    id?: string,
    lecturerUser?: string,
    sessionDate?: string,
    className?: string
  ) => Promise<{ success: boolean; error?: string }>;
  currentUserEmail?: string;
}

export const DeductManagement: React.FC<DeductManagementProps> = ({
  deductions,
  lecturers,
  classes,
  isLoading,
  onRefresh,
  onSaveDeduction,
  onDeleteDeduction,
  currentUserEmail,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [lecturerTypeFilter, setLecturerTypeFilter] = useState<'all' | LecturerType>('all');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingDed, setEditingDed] = useState<TeachingDeduction | null>(null);
  const [deleteConfirmDed, setDeleteConfirmDed] = useState<TeachingDeduction | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [formLecturer, setFormLecturer] = useState('');
  const [formDate, setFormDate] = useState('');
  const [formClass, setFormClass] = useState('');
  const [formHours, setFormHours] = useState<number>(1);
  const [formNote, setFormNote] = useState('');

  const lecturerIndex = useMemo(() => buildLecturerIndex(lecturers), [lecturers]);

  const filteredDeductions = useMemo(() => {
    return deductions
      .filter((ded) => {
        const q = searchTerm.toLowerCase().trim();
        const resolved = resolveLecturerRecord(
          lecturerIndex,
          ded.lecturer_local_user,
          ded.lecturer_full_name
        );
        const fullName = (ded.lecturer_full_name || resolved.fullName || '').toLowerCase();
        const localUser = ded.lecturer_local_user.toLowerCase();
        const className = (ded.class_name || '').toLowerCase();
        const note = (ded.note || '').toLowerCase();
        const lecturerType = resolved.lecturerType;

        const matchesSearch =
          !q ||
          fullName.includes(q) ||
          localUser.includes(q) ||
          className.includes(q) ||
          note.includes(q);

        const matchesType =
          lecturerTypeFilter === 'all' || lecturerType === lecturerTypeFilter;

        const matchesFromDate = !fromDate || ded.session_date >= fromDate;
        const matchesToDate = !toDate || ded.session_date <= toDate;

        return matchesSearch && matchesType && matchesFromDate && matchesToDate;
      })
      .sort((a, b) => {
        const dateCmp = (b.session_date || '').localeCompare(a.session_date || '');
        if (dateCmp !== 0) return dateCmp;
        return (b.updated_at || '').localeCompare(a.updated_at || '');
      });
  }, [deductions, searchTerm, lecturerTypeFilter, fromDate, toDate, lecturerIndex]);

  const totalRecords = deductions.length;
  const totalDeductedHours = useMemo(() => {
    return deductions.reduce((sum, d) => sum + (Number(d.official_hours) || 0), 0);
  }, [deductions]);

  const uniqueLecturers = useMemo(() => {
    return new Set(deductions.map((d) => d.lecturer_local_user.toLowerCase().trim())).size;
  }, [deductions]);

  const uniqueClasses = useMemo(() => {
    return new Set(deductions.map((d) => d.class_name.trim())).size;
  }, [deductions]);

  const handleOpenCreate = () => {
    setEditingDed(null);
    setFormLecturer(lecturers[0]?.localUser || '');
    const today = formatLocalDateToISO(new Date());
    setFormDate(today);
    setFormClass(classes[0] || 'COS10009');
    setFormHours(1);
    setFormNote('Ẩn khỏi biên bản');
    setModalError(null);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (ded: TeachingDeduction) => {
    setEditingDed(ded);
    setFormLecturer(ded.lecturer_local_user);
    setFormDate(ded.session_date);
    setFormClass(ded.class_name);
    setFormHours(Number(ded.official_hours) || 1);
    setFormNote(ded.note || '');
    setModalError(null);
    setIsModalOpen(true);
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formLecturer.trim()) {
      setModalError('Vui lòng chọn giảng viên');
      return;
    }
    if (!formDate) {
      setModalError('Vui lòng chọn ngày dạy của ca bị trừ');
      return;
    }
    if (!formClass.trim()) {
      setModalError('Vui lòng nhập mã lớp học');
      return;
    }
    if (formHours <= 0) {
      setModalError('Số giờ official bị trừ phải lớn hơn 0');
      return;
    }

    setIsSubmitting(true);
    setModalError(null);

    const cleanUser = normalizeLecturerHandle(formLecturer);
    const resolvedLec = resolveLecturerRecord(lecturerIndex, cleanUser);

    const payload: TeachingDeduction = {
      id: editingDed?.id,
      lecturer_local_user: cleanUser,
      lecturer_full_name: editingDed?.lecturer_full_name || resolvedLec.fullName || cleanUser,
      session_date: formDate,
      class_name: formClass.trim(),
      official_hours: formHours,
      note: formNote.trim() || 'Ẩn khỏi biên bản',
      updated_by_email: currentUserEmail,
    };

    const res = await onSaveDeduction(payload);
    setIsSubmitting(false);

    if (res.success) {
      setIsModalOpen(false);
    } else {
      setModalError(res.error || 'Lỗi khi lưu dữ liệu trừ giờ');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteConfirmDed) return;
    setIsSubmitting(true);
    await onDeleteDeduction(
      deleteConfirmDed.id,
      deleteConfirmDed.lecturer_local_user,
      deleteConfirmDed.session_date,
      deleteConfirmDed.class_name
    );
    setIsSubmitting(false);
    setDeleteConfirmDed(null);
  };

  const formatTimestamp = (ts?: string) => {
    if (!ts) return '—';
    try {
      const d = new Date(ts);
      if (isNaN(d.getTime())) return ts;
      const day = String(d.getDate()).padStart(2, '0');
      const mon = String(d.getMonth() + 1).padStart(2, '0');
      const yr = d.getFullYear();
      const hh = String(d.getHours()).padStart(2, '0');
      const mm = String(d.getMinutes()).padStart(2, '0');
      return `${day}/${mon}/${yr} ${hh}:${mm}`;
    } catch {
      return ts;
    }
  };

  return (
    <div className="w-full space-y-5 no-print">
      <div className="bg-surface rounded-[var(--radius-lg)] border border-border-hairline p-4 sm:p-5 shadow-(--shadow-card) flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className="p-2 rounded-[var(--radius-md)] bg-status-failed-bg text-status-failed border border-status-failed-border shrink-0 mt-0.5">
            <MinusCircle className="w-4 h-4" />
          </span>
          <div>
            <h2 className="text-base font-bold text-ink-primary">
              Deduct Report · Quản trị Giờ chính thức bị trừ
            </h2>
            <p className="text-xs text-ink-muted mt-0.5">
              Quản trị các ca dạy chính thức (official) đã bị ẩn hoặc loại khỏi biên bản thanh toán. Khôi phục dòng sẽ tính lại giờ chính thức.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            className="px-3 py-2 bg-surface hover:bg-surface-subtle text-ink-primary text-xs font-semibold rounded-[var(--radius-md)] transition-colors border border-border-hairline inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-(--shadow-card) whitespace-nowrap shrink-0"
            title="Làm mới danh sách ca bị trừ"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-ink-secondary ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={handleOpenCreate}
            className="px-3.5 py-2 bg-brand-red hover:bg-brand-red-hover text-white text-xs font-semibold rounded-[var(--radius-md)] transition-colors shadow-(--shadow-card) inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Deduction</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-surface p-4 rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card)">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">Số ca bị trừ</div>
          <div className="text-2xl font-bold text-status-failed mt-1.5 font-mono tabular-nums tracking-tight">
            {totalRecords}
          </div>
        </div>

        <div className="bg-surface p-4 rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card)">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">Tổng giờ trừ</div>
          <div className="text-2xl font-bold text-status-failed mt-1.5 font-mono tabular-nums tracking-tight">
            -{totalDeductedHours}h
          </div>
        </div>

        <div className="bg-surface p-4 rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card)">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">Giảng viên</div>
          <div className="text-2xl font-bold text-ink-primary mt-1.5 font-mono tabular-nums tracking-tight">
            {uniqueLecturers}
          </div>
        </div>

        <div className="bg-surface p-4 rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card)">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">Lớp ảnh hưởng</div>
          <div className="text-2xl font-bold text-ink-primary mt-1.5 font-mono tabular-nums tracking-tight">
            {uniqueClasses}
          </div>
        </div>
      </div>

      <div className="bg-surface p-4 rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card) space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 text-xs items-end">
          <div className="lg:col-span-5">
            <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
              Tìm kiếm (GV, lớp, ghi chú)
            </label>
            <div className="relative">
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Tìm tên, local_user, lớp..."
                className="w-full pl-8 pr-3 py-2 border border-border-hairline rounded-[var(--radius-md)] bg-surface-subtle/60 focus:bg-surface focus:outline-none focus:ring-2 focus:ring-brand-red/25 focus:border-brand-red text-xs transition-colors"
              />
              <Search className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-2.5" />
            </div>
          </div>

          <div className="lg:col-span-3">
            <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
              Loại GV
            </label>
            <div
              className="inline-flex w-full items-center bg-surface-subtle p-0.5 rounded-[var(--radius-md)] border border-border-hairline"
              role="group"
              aria-label="Lọc loại giảng viên"
            >
              {(['all', 'GC', 'Major'] as const).map((typeKey) => {
                const active = lecturerTypeFilter === typeKey;
                const label =
                  typeKey === 'all' ? 'All' : typeKey === 'GC' ? 'GC lecturers' : 'Major lecturers';
                return (
                  <button
                    key={typeKey}
                    type="button"
                    onClick={() => setLecturerTypeFilter(typeKey)}
                    className={`flex-1 px-2 py-1.5 text-[11px] font-semibold rounded-[var(--radius-sm)] transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-brand-navy text-white shadow-2xs'
                        : 'text-ink-secondary hover:text-ink-primary'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-2">
            <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
              Từ ngày
            </label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => {
                const val = e.target.value;
                setFromDate(val);
                const autoTo = computeNextMonth15thIf16th(val);
                if (autoTo) {
                  setToDate(autoTo);
                }
              }}
              className="w-full px-2.5 py-2 border border-border-hairline rounded-[var(--radius-md)] font-mono tabular-nums bg-surface focus:outline-none focus:ring-2 focus:ring-brand-red/25 text-xs"
            />
          </div>

          <div className="lg:col-span-2">
            <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
              Đến ngày
            </label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="w-full px-2.5 py-2 border border-border-hairline rounded-[var(--radius-md)] font-mono tabular-nums bg-surface focus:outline-none focus:ring-2 focus:ring-brand-red/25 text-xs"
            />
          </div>
        </div>

        {(searchTerm || lecturerTypeFilter !== 'all' || fromDate || toDate) && (
          <div className="flex items-center justify-between pt-2.5 border-t border-border-hairline text-xs">
            <span className="text-ink-muted font-mono tabular-nums">
              Hiển thị <strong>{filteredDeductions.length}</strong> / {totalRecords}
            </span>
            <button
              type="button"
              onClick={() => {
                setSearchTerm('');
                setLecturerTypeFilter('all');
                setFromDate('');
                setToDate('');
              }}
              className="text-status-failed hover:bg-rose-100 bg-status-failed-bg border border-status-failed-border px-2.5 py-1 rounded-[var(--radius-sm)] font-semibold cursor-pointer inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <X className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>
          </div>
        )}
      </div>

      <div className="bg-surface rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card) overflow-hidden">
        {filteredDeductions.length === 0 ? (
          <div className="p-12 text-center text-ink-muted space-y-3">
            <div className="w-11 h-11 rounded-[var(--radius-md)] bg-status-failed-bg border border-status-failed-border text-status-failed mx-auto flex items-center justify-center">
              <MinusCircle className="w-5 h-5" />
            </div>
            <div>
              <p className="font-bold text-ink-primary text-sm">Chưa có ca dạy official nào bị trừ</p>
              <p className="text-xs text-ink-muted mt-1 max-w-md mx-auto">
                Khi người dùng ẩn một ca dạy thời khóa biểu trong bảng chi tiết giảng viên, ca đó sẽ tự động xuất hiện tại đây và bị trừ khỏi giờ chính thức.
              </p>
            </div>
            {(searchTerm || lecturerTypeFilter !== 'all' || fromDate || toDate) && (
              <button
                type="button"
                onClick={() => {
                  setSearchTerm('');
                  setLecturerTypeFilter('all');
                  setFromDate('');
                  setToDate('');
                }}
                className="px-3.5 py-1.5 bg-surface hover:bg-surface-subtle border border-border-hairline rounded-[var(--radius-md)] text-xs font-semibold text-ink-primary cursor-pointer whitespace-nowrap shrink-0"
              >
                Reset Filters
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-surface-subtle text-ink-secondary border-b border-border-hairline font-bold uppercase tracking-wider text-[11px]">
                  <th className="py-3 px-3 text-center w-12">#</th>
                  <th className="py-3 px-3">Giảng viên</th>
                  <th className="py-3 px-3 text-center w-24">Type</th>
                  <th className="py-3 px-3 text-center">Ngày dạy</th>
                  <th className="py-3 px-3 text-center">Lớp</th>
                  <th className="py-3 px-3 text-center text-status-failed">Giờ trừ</th>
                  <th className="py-3 px-3">Lý do</th>
                  <th className="py-3 px-3 text-center">Ẩn lúc</th>
                  <th className="py-3 px-3">Người thao tác</th>
                  <th className="py-3 px-3 text-right w-24">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-hairline font-medium">
                {filteredDeductions.map((ded, idx) => {
                  const resolved = resolveLecturerRecord(
                    lecturerIndex,
                    ded.lecturer_local_user,
                    ded.lecturer_full_name
                  );
                  const displayName =
                    (ded.lecturer_full_name &&
                    normalizeLecturerHandle(ded.lecturer_full_name) !==
                      normalizeLecturerHandle(ded.lecturer_local_user)
                      ? ded.lecturer_full_name
                      : resolved.fullName) || ded.lecturer_local_user;
                  const lecturerType = resolved.lecturerType || getLecturerType(resolved.major);

                  return (
                    <tr
                      key={ded.id || `${ded.lecturer_local_user}_${ded.session_date}_${ded.class_name}`}
                      className="hover:bg-surface-subtle/60 transition-colors"
                    >
                      <td className="py-2.5 px-3 text-center text-ink-muted font-mono tabular-nums text-[11px]">
                        {idx + 1}
                      </td>

                      <td className="py-2.5 px-3">
                        <div className="font-bold text-ink-primary">{displayName}</div>
                        <div className="text-[11px] font-mono text-ink-muted">
                          {ded.lecturer_local_user}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 text-center">
                        <span
                          className={`inline-block text-[11px] font-bold px-2 py-0.5 rounded-[var(--radius-sm)] border ${
                            lecturerType === 'GC'
                              ? 'bg-status-studying-bg text-brand-navy border-status-studying-border'
                              : 'bg-surface-subtle text-ink-secondary border-border-hairline'
                          }`}
                        >
                          {lecturerType}
                        </span>
                      </td>

                      <td className="py-2.5 px-3 text-center whitespace-nowrap font-semibold font-mono tabular-nums text-ink-primary">
                        {formatDisplayDateVN(ded.session_date)}
                      </td>

                      <td className="py-2.5 px-3 text-center">
                        <span className="inline-block px-2 py-0.5 rounded-[var(--radius-sm)] bg-surface-subtle border border-border-hairline font-mono font-bold text-ink-primary text-[11px]">
                          {ded.class_name}
                        </span>
                      </td>

                      <td className="py-2.5 px-3 text-center">
                        <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-[var(--radius-sm)] bg-status-failed-bg text-status-failed font-bold font-mono tabular-nums text-xs border border-status-failed-border">
                          -{ded.official_hours}h
                        </span>
                      </td>

                      <td className="py-2.5 px-3 max-w-xs text-ink-secondary break-words">
                        {ded.note ? (
                          <span>{ded.note}</span>
                        ) : (
                          <span className="text-ink-muted italic">–</span>
                        )}
                      </td>

                      <td className="py-2.5 px-3 text-center whitespace-nowrap font-mono tabular-nums text-[11px] text-ink-muted">
                        {formatTimestamp(ded.updated_at)}
                      </td>

                      <td className="py-2.5 px-3 text-ink-secondary text-[11px] truncate max-w-[150px]">
                        {ded.updated_by_email ? (
                          <span title={ded.updated_by_email}>{ded.updated_by_email}</span>
                        ) : (
                          <span className="text-ink-muted">Hệ thống</span>
                        )}
                      </td>

                      <td className="py-2.5 px-3 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(ded)}
                            className="p-1.5 text-ink-muted hover:text-brand-navy hover:bg-status-studying-bg rounded-[var(--radius-sm)] transition-colors cursor-pointer"
                            title="Edit"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => setDeleteConfirmDed(ded)}
                            className="p-1.5 text-ink-muted hover:text-status-completed hover:bg-status-completed-bg rounded-[var(--radius-sm)] transition-colors cursor-pointer"
                            title="Restore"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4 animate-fadeIn">
          <div
            className="bg-surface rounded-[var(--radius-xl)] shadow-(--shadow-overlay) border border-border-hairline w-full max-w-md overflow-hidden animate-scaleUp"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-status-failed-border bg-status-failed-bg flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-[var(--radius-md)] bg-rose-100 text-status-failed flex items-center justify-center">
                  <MinusCircle className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-ink-primary">
                    {editingDed ? 'Sửa lý do trừ giờ' : 'Thêm ca trừ giờ thủ công'}
                  </h3>
                  <p className="text-[11px] text-ink-secondary mt-0.5">
                    {editingDed
                      ? 'Cập nhật lý do hoặc số giờ official bị trừ'
                      : 'Đăng ký trừ giờ official cho giảng viên'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 text-ink-muted hover:text-ink-primary hover:bg-surface rounded-[var(--radius-md)] cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitForm} className="p-5 space-y-4 text-xs">
              {modalError && (
                <div className="p-3 rounded-[var(--radius-md)] bg-status-failed-bg border border-status-failed-border text-status-failed flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{modalError}</span>
                </div>
              )}

              <div>
                <label className="block text-[11px] font-semibold text-ink-primary mb-1">
                  Giảng viên <span className="text-brand-red">*</span>
                </label>
                {editingDed ? (
                  <div className="px-3 py-2 bg-surface-subtle rounded-[var(--radius-md)] border border-border-hairline font-semibold text-ink-primary">
                    {editingDed.lecturer_full_name || editingDed.lecturer_local_user} ({editingDed.lecturer_local_user})
                  </div>
                ) : (
                  <LecturerSearchSelect
                    lecturers={lecturers}
                    value={formLecturer}
                    onChange={setFormLecturer}
                    placeholder="Chọn giảng viên..."
                    searchPlaceholder="Gõ tên hoặc mã giảng viên..."
                  />
                )}
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-ink-primary mb-1">
                  Ngày dạy ca bị trừ <span className="text-brand-red">*</span>
                </label>
                <input
                  type="date"
                  value={formDate}
                  onChange={(e) => setFormDate(e.target.value)}
                  disabled={Boolean(editingDed)}
                  required
                  className="w-full px-3 py-2 border border-border-hairline rounded-[var(--radius-md)] font-mono tabular-nums bg-surface focus:outline-none focus:ring-2 focus:ring-brand-red/25 text-xs disabled:bg-surface-subtle"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-ink-primary mb-1">
                  Mã lớp học <span className="text-brand-red">*</span>
                </label>
                <input
                  type="text"
                  value={formClass}
                  onChange={(e) => setFormClass(e.target.value)}
                  disabled={Boolean(editingDed)}
                  placeholder="Ví dụ: COS10009, SWE20001..."
                  required
                  className="w-full px-3 py-2 border border-border-hairline rounded-[var(--radius-md)] bg-surface focus:outline-none focus:ring-2 focus:ring-brand-red/25 text-xs disabled:bg-surface-subtle"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-ink-primary mb-1">
                  Số giờ official bị trừ (hours) <span className="text-brand-red">*</span>
                </label>
                <input
                  type="number"
                  min="0.5"
                  max="24"
                  step="0.5"
                  value={formHours}
                  onChange={(e) => setFormHours(parseFloat(e.target.value) || 0)}
                  required
                  className="w-full px-3 py-2 border border-border-hairline rounded-[var(--radius-md)] bg-surface focus:outline-none focus:ring-2 focus:ring-brand-red/25 text-xs font-mono tabular-nums font-bold"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-ink-primary mb-1">
                  Lý do ẩn / trừ giờ <span className="text-brand-red">*</span>
                </label>
                <textarea
                  rows={2}
                  value={formNote}
                  onChange={(e) => setFormNote(e.target.value)}
                  placeholder="Ví dụ: Giảng viên nghỉ phép, dồn ca, đổi GV..."
                  required
                  className="w-full px-3 py-2 border border-border-hairline rounded-[var(--radius-md)] bg-surface focus:outline-none focus:ring-2 focus:ring-brand-red/25 text-xs resize-none"
                />
              </div>

              <div className="pt-3 border-t border-border-hairline flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 border border-border-hairline bg-surface hover:bg-surface-subtle rounded-[var(--radius-md)] text-ink-secondary hover:text-ink-primary font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-2 bg-brand-red hover:bg-brand-red-hover text-white rounded-[var(--radius-md)] font-semibold cursor-pointer transition-colors shadow-(--shadow-card) disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  {isSubmitting ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <span>{editingDed ? 'Save' : 'Create'}</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deleteConfirmDed && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4 animate-fadeIn">
          <div
            className="bg-surface rounded-[var(--radius-xl)] shadow-(--shadow-overlay) border border-border-hairline w-full max-w-md overflow-hidden animate-scaleUp"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-status-completed-border bg-status-completed-bg flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-[var(--radius-md)] bg-emerald-100 text-status-completed flex items-center justify-center">
                  <RotateCcw className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-ink-primary">
                    Khôi phục ca dạy official
                  </h3>
                  <p className="text-[11px] text-ink-secondary mt-0.5">
                    Đưa ca dạy trở lại tính giờ chính thức trong biên bản
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDeleteConfirmDed(null)}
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
                    {deleteConfirmDed.lecturer_full_name || deleteConfirmDed.lecturer_local_user} ({deleteConfirmDed.lecturer_local_user})
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-ink-muted">Ngày dạy:</span>
                  <span className="font-semibold font-mono tabular-nums">{formatDisplayDateVN(deleteConfirmDed.session_date)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-ink-muted">Lớp học:</span>
                  <span className="font-semibold font-mono">{deleteConfirmDed.class_name}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-ink-muted">Số giờ sẽ khôi phục:</span>
                  <span className="font-bold text-status-completed font-mono tabular-nums">
                    +{deleteConfirmDed.official_hours}h Chính thức
                  </span>
                </div>
                {deleteConfirmDed.note && (
                  <div className="pt-1.5 border-t border-border-hairline text-ink-secondary">
                    <span className="text-ink-muted">Lý do đã ẩn:</span> {deleteConfirmDed.note}
                  </div>
                )}
              </div>

              <div className="p-3 bg-status-completed-bg border border-status-completed-border rounded-[var(--radius-md)] text-emerald-950 flex items-start gap-2 leading-relaxed text-[11.5px]">
                <Info className="w-4 h-4 text-status-completed shrink-0 mt-0.5" />
                <span>
                  Thao tác này sẽ xóa bản ghi khỏi bảng <strong>teaching_deductions</strong>. Ca dạy này sẽ xuất hiện trở lại và được tính vào tổng giờ chính thức của giảng viên trên mọi biên bản.
                </span>
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-border-hairline bg-surface-subtle/60 flex items-center justify-end gap-2 text-xs">
              <button
                type="button"
                onClick={() => setDeleteConfirmDed(null)}
                className="px-4 py-2 bg-surface border border-border-hairline rounded-[var(--radius-md)] text-ink-secondary hover:text-ink-primary hover:bg-surface-subtle font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={isSubmitting}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-[var(--radius-md)] font-semibold cursor-pointer transition-colors shadow-(--shadow-card) inline-flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {isSubmitting ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Restoring...</span>
                  </>
                ) : (
                  <>
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Restore</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
