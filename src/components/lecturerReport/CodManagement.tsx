/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo } from 'react';
import {
  Clock,
  Plus,
  Search,
  Edit2,
  Trash2,
  RefreshCw,
  AlertCircle,
  X,
} from 'lucide-react';
import { LecturerRecord, TeachingAdjustment } from '../../types/lecturerReport';
import {
  formatDisplayDateVN,
  formatLocalDateToISO,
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

interface CodManagementProps {
  adjustments: TeachingAdjustment[];
  lecturers: LecturerRecord[];
  classes: string[];
  isLoading: boolean;
  onRefresh: () => void;
  onSaveAdjustment: (adj: TeachingAdjustment) => Promise<{ success: boolean; error?: string }>;
  onDeleteAdjustment: (id?: string, lecturerUser?: string, sessionDate?: string, className?: string) => Promise<{ success: boolean; error?: string }>;
  currentUserEmail?: string;
}

export const CodManagement: React.FC<CodManagementProps> = ({
  adjustments,
  lecturers,
  classes,
  isLoading,
  onRefresh,
  onSaveAdjustment,
  onDeleteAdjustment,
  currentUserEmail,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [lecturerTypeFilter, setLecturerTypeFilter] = useState<'all' | LecturerType>('all');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingAdj, setEditingAdj] = useState<TeachingAdjustment | null>(null);
  const [deleteConfirmAdj, setDeleteConfirmAdj] = useState<TeachingAdjustment | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [formLecturer, setFormLecturer] = useState('');
  const [formDate, setFormDate] = useState('');
  const [formClass, setFormClass] = useState('');
  const [formHours, setFormHours] = useState<number>(1);
  const [formNote, setFormNote] = useState('');

  const lecturerIndex = useMemo(() => buildLecturerIndex(lecturers), [lecturers]);

  const filteredAdjustments = useMemo(() => {
    return adjustments
      .filter((adj) => {
        const q = searchTerm.toLowerCase().trim();
        const resolved = resolveLecturerRecord(lecturerIndex, adj.lecturer_local_user);
        const fullName = resolved.fullName.toLowerCase();
        const localUser = adj.lecturer_local_user.toLowerCase();
        const className = (adj.class_name || '').toLowerCase();
        const note = (adj.note || '').toLowerCase();
        const lecturerType = resolved.lecturerType;

        const matchesSearch =
          !q ||
          fullName.includes(q) ||
          localUser.includes(q) ||
          className.includes(q) ||
          note.includes(q);

        const matchesType =
          lecturerTypeFilter === 'all' || lecturerType === lecturerTypeFilter;

        const matchesFromDate = !fromDate || adj.session_date >= fromDate;
        const matchesToDate = !toDate || adj.session_date <= toDate;

        return matchesSearch && matchesType && matchesFromDate && matchesToDate;
      })
      .sort((a, b) => {
        const dateCmp = (b.session_date || '').localeCompare(a.session_date || '');
        if (dateCmp !== 0) return dateCmp;
        return (b.updated_at || '').localeCompare(a.updated_at || '');
      });
  }, [adjustments, searchTerm, lecturerTypeFilter, fromDate, toDate, lecturerIndex]);

  const totalRecords = adjustments.length;
  const totalHours = useMemo(() => {
    return adjustments.reduce((sum, a) => sum + (Number(a.overtime_hours) || 0), 0);
  }, [adjustments]);

  const uniqueLecturers = useMemo(() => {
    return new Set(adjustments.map((a) => a.lecturer_local_user.toLowerCase().trim())).size;
  }, [adjustments]);

  const uniqueClasses = useMemo(() => {
    return new Set(adjustments.map((a) => a.class_name.trim())).size;
  }, [adjustments]);

  const handleOpenCreate = () => {
    setEditingAdj(null);
    setFormLecturer(lecturers[0]?.localUser || '');
    const today = formatLocalDateToISO(new Date());
    setFormDate(today);
    setFormClass(classes[0] || 'COS10009');
    setFormHours(1);
    setFormNote('');
    setModalError(null);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (adj: TeachingAdjustment) => {
    setEditingAdj(adj);
    setFormLecturer(adj.lecturer_local_user);
    setFormDate(adj.session_date);
    setFormClass(adj.class_name);
    setFormHours(Number(adj.overtime_hours) || 1);
    setFormNote(adj.note || '');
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
      setModalError('Vui lòng chọn ngày dạy tăng tiết');
      return;
    }
    if (!formClass.trim()) {
      setModalError('Vui lòng nhập mã lớp học');
      return;
    }
    if (formHours <= 0) {
      setModalError('Số giờ tăng tiết COD phải lớn hơn 0');
      return;
    }

    setIsSubmitting(true);
    setModalError(null);

    const payload: TeachingAdjustment = {
      id: editingAdj?.id,
      lecturer_local_user: formLecturer.trim().toLowerCase().split('@')[0],
      session_date: formDate,
      class_name: formClass.trim(),
      overtime_hours: formHours,
      note: formNote.trim() || null,
      updated_by_email: currentUserEmail,
    };

    const res = await onSaveAdjustment(payload);
    setIsSubmitting(false);

    if (res.success) {
      setIsModalOpen(false);
    } else {
      setModalError(res.error || 'Lỗi khi lưu dữ liệu tăng tiết');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteConfirmAdj) return;
    setIsSubmitting(true);
    await onDeleteAdjustment(
      deleteConfirmAdj.id,
      deleteConfirmAdj.lecturer_local_user,
      deleteConfirmAdj.session_date,
      deleteConfirmAdj.class_name
    );
    setIsSubmitting(false);
    setDeleteConfirmAdj(null);
  };

  return (
    <div className="w-full space-y-5 no-print">
      <div className="bg-surface rounded-[var(--radius-lg)] border border-border-hairline p-4 sm:p-5 shadow-(--shadow-card) flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className="p-2 rounded-[var(--radius-md)] bg-status-warning-bg text-status-warning border border-status-warning-border shrink-0 mt-0.5">
            <Clock className="w-4 h-4" />
          </span>
          <div>
            <h2 className="text-base font-bold text-ink-primary">
              COD Report · Quản trị Tăng tiết
            </h2>
            <p className="text-xs text-ink-muted mt-0.5">
              Trung tâm quản lý giờ tăng tiết (COD) và ghi chú giảng viên, tự động đồng bộ khi tạo báo cáo.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            className="px-3 py-2 bg-surface hover:bg-surface-subtle text-ink-primary text-xs font-semibold rounded-[var(--radius-md)] transition-colors border border-border-hairline inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-(--shadow-card) whitespace-nowrap shrink-0"
            title="Làm mới danh sách COD"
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
            <span>Add COD</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-surface p-4 rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card)">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">Tổng dòng COD</div>
          <div className="text-2xl font-bold text-ink-primary mt-1.5 font-mono tabular-nums tracking-tight">
            {totalRecords}
          </div>
        </div>

        <div className="bg-surface p-4 rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card)">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">Tổng giờ COD</div>
          <div className="text-2xl font-bold text-status-warning mt-1.5 font-mono tabular-nums tracking-tight">
            {totalHours}h
          </div>
        </div>

        <div className="bg-surface p-4 rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card)">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">Giảng viên</div>
          <div className="text-2xl font-bold text-brand-navy mt-1.5 font-mono tabular-nums tracking-tight">
            {uniqueLecturers}
          </div>
        </div>

        <div className="bg-surface p-4 rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card)">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">Lớp học</div>
          <div className="text-2xl font-bold text-status-completed mt-1.5 font-mono tabular-nums tracking-tight">
            {uniqueClasses}
          </div>
        </div>
      </div>

      <div className="bg-surface p-3.5 sm:p-4 rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card) flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 text-xs">
        <div className="relative flex-1 min-w-[220px]">
          <input
            type="text"
            placeholder="Tìm theo tên GV, mã GV, lớp, ghi chú..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-8 pr-3 py-2 border border-border-hairline rounded-[var(--radius-md)] text-xs bg-surface-subtle/60 focus:bg-surface focus:ring-2 focus:ring-brand-red/25 focus:border-brand-red outline-none transition-colors"
          />
          <Search className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-2.5 pointer-events-none" />
        </div>

        <div className="flex flex-wrap items-center gap-2 justify-end">
          <div
            className="inline-flex items-center bg-surface-subtle p-0.5 rounded-[var(--radius-md)] border border-border-hairline"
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
                  className={`px-2.5 py-1.5 text-[11px] font-semibold rounded-[var(--radius-sm)] transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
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

          <div className="flex items-center gap-1">
            <span className="text-ink-muted text-[11px] font-medium hidden sm:inline">Từ:</span>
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
              className="px-2.5 py-1.5 border border-border-hairline rounded-[var(--radius-md)] text-xs font-mono tabular-nums bg-surface text-ink-primary focus:ring-2 focus:ring-brand-navy/25 outline-none"
            />
          </div>

          <div className="flex items-center gap-1">
            <span className="text-ink-muted text-[11px] font-medium hidden sm:inline">Đến:</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="px-2.5 py-1.5 border border-border-hairline rounded-[var(--radius-md)] text-xs font-mono tabular-nums bg-surface text-ink-primary focus:ring-2 focus:ring-brand-navy/25 outline-none"
            />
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
              className="text-[11px] font-semibold text-status-failed px-2.5 py-1.5 rounded-[var(--radius-sm)] bg-status-failed-bg hover:bg-rose-100 border border-status-failed-border transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      <div className="bg-surface rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card) overflow-hidden">
        {filteredAdjustments.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-surface-subtle border-b border-border-hairline text-[11px] uppercase tracking-wider text-ink-secondary font-bold">
                  <th className="py-3 px-4 w-12 text-center">#</th>
                  <th className="py-3 px-4">Giảng viên</th>
                  <th className="py-3 px-3 w-24 text-center">Type</th>
                  <th className="py-3 px-4 w-32 text-center">Ngày dạy</th>
                  <th className="py-3 px-4 w-32 text-center">Lớp học</th>
                  <th className="py-3 px-4 w-28 text-center">Giờ COD</th>
                  <th className="py-3 px-4">Ghi chú</th>
                  <th className="py-3 px-4 w-36 text-center">Cập nhật</th>
                  <th className="py-3 px-4 w-44">Người sửa</th>
                  <th className="py-3 px-4 w-24 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-hairline">
                {filteredAdjustments.map((adj, idx) => {
                  const resolved = resolveLecturerRecord(lecturerIndex, adj.lecturer_local_user);
                  const displayName = resolved.fullName || adj.lecturer_local_user;
                  const lecturerType = resolved.lecturerType || getLecturerType(resolved.major);

                  return (
                    <tr
                      key={adj.id || `${adj.lecturer_local_user}_${adj.session_date}_${adj.class_name}`}
                      className="hover:bg-surface-subtle/60 transition-colors"
                    >
                      <td className="py-3 px-4 text-center text-ink-muted font-mono tabular-nums">
                        {idx + 1}
                      </td>

                      <td className="py-3 px-4">
                        <div className="font-bold text-ink-primary">{displayName}</div>
                        <div className="text-[11px] text-ink-muted font-mono">
                          {adj.lecturer_local_user}
                        </div>
                      </td>

                      <td className="py-3 px-3 text-center">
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

                      <td className="py-3 px-4 text-center font-semibold font-mono tabular-nums text-ink-primary">
                        {formatDisplayDateVN(adj.session_date)}
                      </td>

                      <td className="py-3 px-4 text-center">
                        {adj.class_name === 'GENERAL' || adj.class_name?.toUpperCase() === 'GENERAL' ? (
                          <span className="inline-block bg-status-elective-bg text-status-elective font-semibold text-[11px] px-2 py-0.5 rounded-[var(--radius-sm)] border border-status-elective-border">
                            General
                          </span>
                        ) : (
                          <span className="inline-block bg-surface-subtle text-ink-primary font-mono text-[11px] font-semibold px-2 py-0.5 rounded-[var(--radius-sm)] border border-border-hairline">
                            {adj.class_name}
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-4 text-center">
                        <span className="inline-flex items-center gap-1 font-bold text-status-warning bg-status-warning-bg border border-status-warning-border px-2 py-0.5 rounded-[var(--radius-sm)] text-xs font-mono tabular-nums">
                          <Clock className="w-3 h-3" />
                          <span>{adj.overtime_hours}h</span>
                        </span>
                      </td>

                      <td className="py-3 px-4 text-ink-secondary">
                        {adj.note ? (
                          <div className="max-w-xs break-words whitespace-pre-wrap text-[11.5px] leading-snug">
                            {adj.note}
                          </div>
                        ) : (
                          <span className="text-ink-muted italic text-[11px]">–</span>
                        )}
                      </td>

                      <td className="py-3 px-4 text-center text-ink-muted font-mono tabular-nums text-[11px]">
                        {adj.updated_at
                          ? new Date(adj.updated_at).toLocaleString('vi-VN', {
                              day: '2-digit',
                              month: '2-digit',
                              year: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : '–'}
                      </td>

                      <td className="py-3 px-4 text-ink-secondary text-[11px]">
                        <span className="truncate block max-w-[150px]" title={adj.updated_by_email || adj.updated_by || 'Hệ thống'}>
                          {adj.updated_by_email || adj.updated_by || 'Hệ thống'}
                        </span>
                      </td>

                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(adj)}
                            className="p-1.5 text-ink-muted hover:text-brand-navy hover:bg-status-studying-bg rounded-[var(--radius-sm)] transition-colors cursor-pointer"
                            title="Edit"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => setDeleteConfirmAdj(adj)}
                            className="p-1.5 text-ink-muted hover:text-status-failed hover:bg-status-failed-bg rounded-[var(--radius-sm)] transition-colors cursor-pointer"
                            title="Delete"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="text-center py-14 px-4 space-y-3">
            <div className="w-11 h-11 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline text-ink-muted mx-auto flex items-center justify-center">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-ink-primary">Chưa có dữ liệu tăng tiết (COD) phù hợp</h3>
              <p className="text-xs text-ink-muted max-w-sm mx-auto mt-1">
                {adjustments.length === 0
                  ? 'Chưa có giờ tăng tiết nào được lưu. Bạn có thể thêm mới hoặc nhập giờ COD trực tiếp khi lập biên bản chấm công.'
                  : 'Không tìm thấy ca tăng tiết nào khớp với từ khóa hoặc bộ lọc đã chọn.'}
              </p>
            </div>
            {adjustments.length === 0 && (
              <button
                type="button"
                onClick={handleOpenCreate}
                className="mt-2 px-4 py-2 bg-brand-red hover:bg-brand-red-hover text-white text-xs font-semibold rounded-[var(--radius-md)] transition-colors shadow-(--shadow-card) inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add COD</span>
              </button>
            )}
          </div>
        )}
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 backdrop-blur-[2px] animate-fadeIn">
          <div className="bg-surface rounded-[var(--radius-xl)] shadow-(--shadow-overlay) border border-border-hairline w-full max-w-md overflow-hidden animate-scaleUp">
            <div className="px-5 py-4 bg-surface border-b border-border-hairline flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="p-2 rounded-[var(--radius-md)] bg-status-warning-bg text-status-warning border border-status-warning-border">
                  <Clock className="w-4 h-4" />
                </span>
                <h3 className="font-bold text-ink-primary text-sm">
                  {editingAdj ? 'Chỉnh sửa giờ tăng tiết (COD)' : 'Thêm mới giờ tăng tiết (COD)'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="text-ink-muted hover:text-ink-primary hover:bg-surface-subtle cursor-pointer p-1.5 rounded-[var(--radius-md)] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitForm} className="p-5 space-y-4 text-xs">
              {modalError && (
                <div className="p-3 bg-status-failed-bg border border-status-failed-border rounded-[var(--radius-md)] text-status-failed flex items-center gap-2 text-xs">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{modalError}</span>
                </div>
              )}

              <div className="space-y-1">
                <label className="block font-semibold text-ink-primary">
                  Giảng viên <span className="text-brand-red">*</span>
                </label>
                <LecturerSearchSelect
                  lecturers={lecturers}
                  value={formLecturer}
                  onChange={setFormLecturer}
                  disabled={!!editingAdj}
                  placeholder="Chọn giảng viên..."
                  searchPlaceholder="Gõ tên hoặc mã giảng viên..."
                />
                {editingAdj && (
                  <span className="text-[10.5px] text-ink-muted italic">
                    Không thay đổi giảng viên khi đang chỉnh sửa dòng COD đã có.
                  </span>
                )}
              </div>

              <div className="space-y-1">
                <label className="block font-semibold text-ink-primary">
                  Ngày dạy COD <span className="text-brand-red">*</span>
                </label>
                <input
                  type="date"
                  disabled={!!editingAdj}
                  value={formDate}
                  onChange={(e) => setFormDate(e.target.value)}
                  className="w-full px-3 py-2 border border-border-hairline rounded-[var(--radius-md)] bg-surface font-mono tabular-nums text-ink-primary font-medium focus:ring-2 focus:ring-brand-navy/25 outline-none disabled:bg-surface-subtle"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="block font-semibold text-ink-primary">
                    Lớp học <span className="text-brand-red">*</span>
                  </label>
                  {!editingAdj && (
                    <button
                      type="button"
                      onClick={() => setFormClass('GENERAL')}
                      className="text-[11px] font-semibold text-status-elective bg-status-elective-bg hover:bg-purple-100 px-2 py-0.5 rounded-[var(--radius-sm)] border border-status-elective-border cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Use General
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  disabled={!!editingAdj}
                  placeholder="Ví dụ: GENERAL, COS10009, ICT10001..."
                  value={formClass}
                  onChange={(e) => setFormClass(e.target.value)}
                  className="w-full px-3 py-2 border border-border-hairline rounded-[var(--radius-md)] bg-surface text-ink-primary font-medium focus:ring-2 focus:ring-brand-navy/25 outline-none disabled:bg-surface-subtle"
                />
                {formClass === 'GENERAL' && (
                  <p className="text-[10.5px] text-status-elective italic">
                    Áp dụng cho các công tác giảng dạy không gắn lớp cụ thể (họp, chấm thi, hành chính...).
                  </p>
                )}
              </div>

              <div className="space-y-1">
                <label className="block font-semibold text-ink-primary">
                  Số giờ tăng tiết COD <span className="text-brand-red">*</span>
                </label>
                <input
                  type="number"
                  min="0.5"
                  max="24"
                  step="0.5"
                  value={formHours}
                  onChange={(e) => setFormHours(parseFloat(e.target.value) || 0)}
                  className="w-full px-3 py-2 border border-border-hairline rounded-[var(--radius-md)] bg-surface text-status-warning font-mono tabular-nums font-bold focus:ring-2 focus:ring-amber-500/30 outline-none text-sm"
                />
              </div>

              <div className="space-y-1">
                <label className="block font-semibold text-ink-primary">
                  Ghi chú lý do tăng tiết
                </label>
                <textarea
                  rows={2}
                  placeholder="Ví dụ: COD ôn tập cuối kỳ, phụ đạo bài tập lớn..."
                  value={formNote}
                  onChange={(e) => setFormNote(e.target.value)}
                  className="w-full px-3 py-2 border border-border-hairline rounded-[var(--radius-md)] bg-surface text-ink-primary focus:ring-2 focus:ring-brand-navy/25 outline-none resize-none"
                />
              </div>

              <div className="pt-3 flex items-center justify-end gap-2 border-t border-border-hairline">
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
                  className="px-4 py-2 bg-brand-red hover:bg-brand-red-hover text-white rounded-[var(--radius-md)] font-semibold shadow-(--shadow-card) transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  {isSubmitting ? 'Saving...' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deleteConfirmAdj && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 backdrop-blur-[2px] animate-fadeIn">
          <div className="bg-surface rounded-[var(--radius-xl)] shadow-(--shadow-overlay) border border-border-hairline w-full max-w-sm p-5 space-y-4 text-xs animate-scaleUp">
            <div className="flex items-center gap-3 text-status-failed">
              <span className="p-2 rounded-[var(--radius-md)] bg-status-failed-bg border border-status-failed-border">
                <AlertCircle className="w-5 h-5" />
              </span>
              <h3 className="font-bold text-ink-primary text-sm">Xác nhận xóa dòng COD</h3>
            </div>

            <p className="text-ink-secondary leading-relaxed">
              Bạn có chắc chắn muốn xóa dòng tăng tiết của giảng viên{' '}
              <strong className="text-ink-primary">{deleteConfirmAdj.lecturer_local_user}</strong> ngày{' '}
              <strong className="font-mono">{deleteConfirmAdj.session_date}</strong> (Lớp {deleteConfirmAdj.class_name}) với{' '}
              <strong className="font-mono">{deleteConfirmAdj.overtime_hours}h</strong> không?
            </p>

            <div className="p-3 bg-status-warning-bg border border-status-warning-border rounded-[var(--radius-md)] text-amber-950 text-[11px] leading-snug">
              Lưu ý: Các biên bản báo cáo đã lưu có chứa ca dạy này sẽ được hệ thống gắn cờ <strong>Change detected</strong> để đối chiếu.
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-border-hairline">
              <button
                type="button"
                onClick={() => setDeleteConfirmAdj(null)}
                className="px-4 py-2 border border-border-hairline bg-surface hover:bg-surface-subtle rounded-[var(--radius-md)] text-ink-secondary hover:text-ink-primary font-semibold cursor-pointer whitespace-nowrap shrink-0"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleConfirmDelete}
                className="px-4 py-2 bg-brand-red hover:bg-brand-red-hover text-white rounded-[var(--radius-md)] font-semibold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {isSubmitting ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
