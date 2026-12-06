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
import { formatDisplayDateVN, formatLocalDateToISO } from '../../utils/lecturerReport/dateUtils';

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
  const [selectedLecturer, setSelectedLecturer] = useState<string>('all');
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

  const lecturerMap = useMemo(() => {
    const map = new Map<string, LecturerRecord>();
    for (const l of lecturers) {
      map.set(l.localUser.toLowerCase().trim(), l);
    }
    return map;
  }, [lecturers]);

  const filteredAdjustments = useMemo(() => {
    return adjustments.filter((adj) => {
      const q = searchTerm.toLowerCase().trim();
      const lec = lecturerMap.get(adj.lecturer_local_user.toLowerCase().trim());
      const fullName = (lec?.fullName || '').toLowerCase();
      const localUser = adj.lecturer_local_user.toLowerCase();
      const className = (adj.class_name || '').toLowerCase();
      const note = (adj.note || '').toLowerCase();

      const matchesSearch =
        !q ||
        fullName.includes(q) ||
        localUser.includes(q) ||
        className.includes(q) ||
        note.includes(q);

      const matchesLecturer =
        selectedLecturer === 'all' ||
        localUser === selectedLecturer.toLowerCase().trim();

      const matchesFromDate = !fromDate || adj.session_date >= fromDate;
      const matchesToDate = !toDate || adj.session_date <= toDate;

      return matchesSearch && matchesLecturer && matchesFromDate && matchesToDate;
    });
  }, [adjustments, searchTerm, selectedLecturer, fromDate, toDate, lecturerMap]);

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
    <div className="w-full max-w-7xl mx-auto space-y-5 no-print">
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <span className="p-1.5 rounded-lg bg-amber-100 text-amber-800">
              <Clock className="w-4 h-4" />
            </span>
            <span>COD Report – Quản trị Tăng tiết Toàn hệ thống</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Trung tâm quản lý tập trung toàn bộ giờ tăng tiết (COD) và ghi chú của tất cả giảng viên. Dữ liệu này tự động đồng bộ và gợi ý khi tạo báo cáo mới.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg transition-colors border border-slate-200 flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
            title="Làm mới danh sách COD"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Làm mới</span>
          </button>

          <button
            type="button"
            onClick={handleOpenCreate}
            className="px-4 py-2 bg-[#C8102E] hover:bg-[#b00d27] text-white text-xs font-bold rounded-lg transition-colors shadow-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Thêm COD mới</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
          <div className="text-slate-500 font-medium">Tổng số dòng COD</div>
          <div className="text-xl font-bold text-slate-900 mt-1 font-mono">
            {totalRecords}
          </div>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
          <div className="text-slate-500 font-medium">Tổng giờ COD tích lũy</div>
          <div className="text-xl font-bold text-amber-800 mt-1 font-mono">
            {totalHours}h
          </div>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
          <div className="text-slate-500 font-medium">Giảng viên có COD</div>
          <div className="text-xl font-bold text-[#002D72] mt-1 font-mono">
            {uniqueLecturers}
          </div>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
          <div className="text-slate-500 font-medium">Lớp học có COD</div>
          <div className="text-xl font-bold text-emerald-800 mt-1 font-mono">
            {uniqueClasses}
          </div>
        </div>
      </div>

      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 text-xs">
        <div className="relative flex-1 max-w-sm">
          <input
            type="text"
            placeholder="Tìm theo tên GV, mã GV, lớp, ghi chú..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-8 pr-3 py-1.5 border border-slate-300 rounded-lg text-xs bg-slate-50 focus:bg-white focus:ring-1 focus:ring-[#C8102E] outline-none"
          />
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5 pointer-events-none" />
        </div>

        <div className="flex flex-wrap items-center gap-2 justify-end">
          <div className="flex items-center gap-1.5">
            <span className="text-slate-500 text-[11px] font-medium hidden sm:inline">GV:</span>
            <select
              value={selectedLecturer}
              onChange={(e) => setSelectedLecturer(e.target.value)}
              className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-xs text-slate-800 focus:ring-1 focus:ring-[#002D72] outline-none max-w-[170px]"
            >
              <option value="all">Tất cả giảng viên</option>
              {lecturers.map((l) => (
                <option key={l.localUser} value={l.localUser}>
                  {l.fullName} ({l.localUser})
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1">
            <span className="text-slate-500 text-[11px] font-medium hidden sm:inline">Từ:</span>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="px-2 py-1 border border-slate-300 rounded-lg text-xs bg-white text-slate-800 focus:ring-1 focus:ring-[#002D72] outline-none"
            />
          </div>

          <div className="flex items-center gap-1">
            <span className="text-slate-500 text-[11px] font-medium hidden sm:inline">Đến:</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="px-2 py-1 border border-slate-300 rounded-lg text-xs bg-white text-slate-800 focus:ring-1 focus:ring-[#002D72] outline-none"
            />
          </div>

          {(searchTerm || selectedLecturer !== 'all' || fromDate || toDate) && (
            <button
              type="button"
              onClick={() => {
                setSearchTerm('');
                setSelectedLecturer('all');
                setFromDate('');
                setToDate('');
              }}
              className="text-[11px] font-semibold text-rose-700 hover:text-rose-900 px-2 py-1 rounded bg-rose-50 hover:bg-rose-100 transition-colors cursor-pointer"
            >
              Xóa bộ lọc
            </button>
          )}
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        {filteredAdjustments.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-bold">
                  <th className="py-3 px-4 w-12 text-center">STT</th>
                  <th className="py-3 px-4">Giảng viên</th>
                  <th className="py-3 px-4 w-32 text-center">Ngày dạy</th>
                  <th className="py-3 px-4 w-32 text-center">Lớp học</th>
                  <th className="py-3 px-4 w-28 text-center">Số giờ COD</th>
                  <th className="py-3 px-4">Ghi chú (Note)</th>
                  <th className="py-3 px-4 w-36 text-center">Cập nhật lúc</th>
                  <th className="py-3 px-4 w-44">Người sửa</th>
                  <th className="py-3 px-4 w-28 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredAdjustments.map((adj, idx) => {
                  const lec = lecturerMap.get(adj.lecturer_local_user.toLowerCase().trim());
                  const displayName = lec?.fullName || adj.lecturer_local_user;

                  return (
                    <tr
                      key={adj.id || `${adj.lecturer_local_user}_${adj.session_date}_${adj.class_name}`}
                      className="hover:bg-slate-50/80 transition-colors"
                    >
                      <td className="py-3 px-4 text-center text-slate-500 font-medium">
                        {idx + 1}
                      </td>

                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900">{displayName}</div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          Mã GV: {adj.lecturer_local_user}
                        </div>
                      </td>

                      <td className="py-3 px-4 text-center font-semibold text-slate-800">
                        {formatDisplayDateVN(adj.session_date)}
                      </td>

                      <td className="py-3 px-4 text-center">
                        {adj.class_name === 'GENERAL' || adj.class_name?.toUpperCase() === 'GENERAL' ? (
                          <span className="inline-block bg-purple-50 text-purple-700 font-semibold text-[11px] px-2 py-0.5 rounded border border-purple-200">
                            Việc chung / General
                          </span>
                        ) : (
                          <span className="inline-block bg-slate-100 text-slate-800 font-mono text-[11px] font-semibold px-2 py-0.5 rounded border border-slate-200">
                            {adj.class_name}
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-4 text-center">
                        <span className="inline-flex items-center gap-1 font-bold text-amber-900 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md text-xs">
                          <Clock className="w-3 h-3 text-amber-700" />
                          <span>{adj.overtime_hours}h</span>
                        </span>
                      </td>

                      <td className="py-3 px-4 text-slate-700">
                        {adj.note ? (
                          <div className="max-w-xs break-words whitespace-pre-wrap text-[11.5px] leading-snug">
                            {adj.note}
                          </div>
                        ) : (
                          <span className="text-slate-400 italic text-[11px]">Không có ghi chú</span>
                        )}
                      </td>

                      <td className="py-3 px-4 text-center text-slate-500 text-[11px]">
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

                      <td className="py-3 px-4 text-slate-600 text-[11px]">
                        <span className="truncate block max-w-[150px]" title={adj.updated_by_email || adj.updated_by || 'Hệ thống'}>
                          {adj.updated_by_email || adj.updated_by || 'Hệ thống'}
                        </span>
                      </td>

                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(adj)}
                            className="p-1.5 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                            title="Sửa giờ COD và ghi chú"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => setDeleteConfirmAdj(adj)}
                            className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                            title="Xóa dòng COD này"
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
          <div className="text-center py-16 px-4">
            <Clock className="w-12 h-12 text-slate-300 mx-auto mb-3" />
            <h3 className="text-sm font-bold text-slate-700">Chưa có dữ liệu tăng tiết (COD) phù hợp</h3>
            <p className="text-xs text-slate-500 max-w-sm mx-auto mt-1">
              {adjustments.length === 0
                ? 'Chưa có giờ tăng tiết nào được lưu. Bạn có thể thêm mới hoặc nhập giờ COD trực tiếp khi lập biên bản chấm công.'
                : 'Không tìm thấy ca tăng tiết nào khớp với từ khóa hoặc bộ lọc đã chọn.'}
            </p>
            {adjustments.length === 0 && (
              <button
                type="button"
                onClick={handleOpenCreate}
                className="mt-4 px-4 py-2 bg-[#C8102E] hover:bg-[#b00d27] text-white text-xs font-bold rounded-lg transition-colors shadow-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Thêm ca COD đầu tiên</span>
              </button>
            )}
          </div>
        )}
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="p-1.5 rounded-lg bg-amber-100 text-amber-800">
                  <Clock className="w-4 h-4" />
                </span>
                <h3 className="font-bold text-slate-900 text-sm">
                  {editingAdj ? 'Chỉnh sửa giờ tăng tiết (COD)' : 'Thêm mới giờ tăng tiết (COD)'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer p-1 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitForm} className="p-5 space-y-4 text-xs">
              {modalError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 flex items-center gap-2 text-xs">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{modalError}</span>
                </div>
              )}

              <div className="space-y-1">
                <label className="block font-bold text-slate-700">
                  Giảng viên <span className="text-red-500">*</span>:
                </label>
                <select
                  disabled={!!editingAdj}
                  value={formLecturer}
                  onChange={(e) => setFormLecturer(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-800 font-medium focus:ring-1 focus:ring-[#002D72] outline-none disabled:bg-slate-100"
                >
                  {lecturers.map((l) => (
                    <option key={l.localUser} value={l.localUser}>
                      {l.fullName} ({l.localUser})
                    </option>
                  ))}
                </select>
                {editingAdj && (
                  <span className="text-[10.5px] text-slate-400 italic">
                    Không thay đổi giảng viên khi đang chỉnh sửa dòng COD đã có.
                  </span>
                )}
              </div>

              <div className="space-y-1">
                <label className="block font-bold text-slate-700">
                  Ngày dạy COD <span className="text-red-500">*</span>:
                </label>
                <input
                  type="date"
                  disabled={!!editingAdj}
                  value={formDate}
                  onChange={(e) => setFormDate(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-800 font-medium focus:ring-1 focus:ring-[#002D72] outline-none disabled:bg-slate-100"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="block font-bold text-slate-700">
                    Lớp học <span className="text-red-500">*</span>:
                  </label>
                  {!editingAdj && (
                    <button
                      type="button"
                      onClick={() => setFormClass('GENERAL')}
                      className="text-[11px] font-semibold text-purple-700 hover:text-purple-900 bg-purple-50 hover:bg-purple-100 px-2 py-0.5 rounded border border-purple-200 cursor-pointer"
                    >
                      ★ Việc chung / General
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  disabled={!!editingAdj}
                  placeholder="Ví dụ: GENERAL, COS10009, ICT10001..."
                  value={formClass}
                  onChange={(e) => setFormClass(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-800 font-medium focus:ring-1 focus:ring-[#002D72] outline-none disabled:bg-slate-100"
                />
                {formClass === 'GENERAL' && (
                  <p className="text-[10.5px] text-purple-700 italic">
                    Áp dụng cho các công tác giảng dạy không gắn lớp cụ thể (họp, chấm thi, hành chính...).
                  </p>
                )}
              </div>

              <div className="space-y-1">
                <label className="block font-bold text-slate-700">
                  Số giờ tăng tiết COD <span className="text-red-500">*</span>:
                </label>
                <input
                  type="number"
                  min="0.5"
                  max="24"
                  step="0.5"
                  value={formHours}
                  onChange={(e) => setFormHours(parseFloat(e.target.value) || 0)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-amber-900 font-bold focus:ring-1 focus:ring-amber-500 outline-none text-sm"
                />
              </div>

              <div className="space-y-1">
                <label className="block font-bold text-slate-700">
                  Ghi chú lý do tăng tiết:
                </label>
                <textarea
                  rows={2}
                  placeholder="Ví dụ: COD ôn tập cuối kỳ, phụ đạo bài tập lớn..."
                  value={formNote}
                  onChange={(e) => setFormNote(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-800 focus:ring-1 focus:ring-[#002D72] outline-none"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 border border-slate-300 hover:bg-slate-100 rounded-lg text-slate-700 font-semibold cursor-pointer"
                >
                  Hủy
                </button>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 bg-[#C8102E] hover:bg-[#b00d27] text-white rounded-lg font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isSubmitting ? 'Đang lưu...' : 'Lưu dữ liệu COD'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deleteConfirmAdj && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-sm p-5 space-y-4 text-xs">
            <div className="flex items-center gap-3 text-red-600">
              <span className="p-2 rounded-full bg-red-100">
                <AlertCircle className="w-5 h-5" />
              </span>
              <h3 className="font-bold text-slate-900 text-sm">Xác nhận xóa dòng COD</h3>
            </div>

            <p className="text-slate-600 leading-relaxed">
              Bạn có chắc chắn muốn xóa dòng tăng tiết của giảng viên{' '}
              <strong>{deleteConfirmAdj.lecturer_local_user}</strong> ngày{' '}
              <strong>{deleteConfirmAdj.session_date}</strong> (Lớp {deleteConfirmAdj.class_name}) với{' '}
              <strong>{deleteConfirmAdj.overtime_hours}h</strong> không?
            </p>

            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-amber-800 text-[11px] leading-snug">
              Lưu ý: Các biên bản báo cáo đã lưu có chứa ca dạy này sẽ được hệ thống gắn cờ <strong>Change detected</strong> để đối chiếu.
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setDeleteConfirmAdj(null)}
                className="px-4 py-2 border border-slate-300 hover:bg-slate-100 rounded-lg text-slate-700 font-semibold cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleConfirmDelete}
                className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg font-bold transition-colors cursor-pointer disabled:opacity-50"
              >
                {isSubmitting ? 'Đang xóa...' : 'Xóa ngay'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
