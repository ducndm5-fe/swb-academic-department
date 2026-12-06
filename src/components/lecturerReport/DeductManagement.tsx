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
import { formatLocalDateToISO, formatDisplayDateVN } from '../../utils/lecturerReport/dateUtils';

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
  const [selectedLecturer, setSelectedLecturer] = useState<string>('all');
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

  const lecturerMap = useMemo(() => {
    const map = new Map<string, LecturerRecord>();
    for (const l of lecturers) {
      map.set(l.localUser.toLowerCase().trim(), l);
    }
    return map;
  }, [lecturers]);

  const filteredDeductions = useMemo(() => {
    return deductions.filter((ded) => {
      const q = searchTerm.toLowerCase().trim();
      const lec = lecturerMap.get(ded.lecturer_local_user.toLowerCase().trim());
      const fullName = (ded.lecturer_full_name || lec?.fullName || '').toLowerCase();
      const localUser = ded.lecturer_local_user.toLowerCase();
      const className = (ded.class_name || '').toLowerCase();
      const note = (ded.note || '').toLowerCase();

      const matchesSearch =
        !q ||
        fullName.includes(q) ||
        localUser.includes(q) ||
        className.includes(q) ||
        note.includes(q);

      const matchesLecturer =
        selectedLecturer === 'all' ||
        localUser === selectedLecturer.toLowerCase().trim();

      const matchesFromDate = !fromDate || ded.session_date >= fromDate;
      const matchesToDate = !toDate || ded.session_date <= toDate;

      return matchesSearch && matchesLecturer && matchesFromDate && matchesToDate;
    });
  }, [deductions, searchTerm, selectedLecturer, fromDate, toDate, lecturerMap]);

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

    const cleanUser = formLecturer.trim().toLowerCase().split('@')[0];
    const lec = lecturerMap.get(cleanUser);

    const payload: TeachingDeduction = {
      id: editingDed?.id,
      lecturer_local_user: cleanUser,
      lecturer_full_name: editingDed?.lecturer_full_name || lec?.fullName || cleanUser,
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
    <div className="w-full max-w-7xl mx-auto space-y-5 no-print">
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <span className="p-1.5 rounded-lg bg-rose-100 text-rose-800">
              <MinusCircle className="w-4 h-4 text-rose-600" />
            </span>
            <span>Deduct Report – Quản trị Giờ chính thức bị ẩn / trừ</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Quản trị các ca dạy chính thức (official) từ thời khóa biểu đã bị ẩn hoặc loại khỏi biên bản thanh toán. Xóa dòng tương đương với việc khôi phục ca đó trở lại tính giờ chính thức.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg transition-colors border border-slate-200 flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
            title="Làm mới danh sách ca bị trừ"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Làm mới</span>
          </button>

          <button
            type="button"
            onClick={handleOpenCreate}
            className="px-4 py-2 bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold rounded-lg transition-colors shadow-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Thêm ca trừ giờ</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
          <div className="text-slate-500 font-medium">Tổng số ca bị trừ</div>
          <div className="text-xl font-bold text-rose-700 mt-1 font-mono">
            {totalRecords} ca
          </div>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
          <div className="text-slate-500 font-medium">Tổng giờ official bị trừ</div>
          <div className="text-xl font-bold text-rose-600 mt-1 font-mono">
            -{totalDeductedHours}h
          </div>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
          <div className="text-slate-500 font-medium">Giảng viên có ca trừ</div>
          <div className="text-xl font-bold text-slate-900 mt-1 font-mono">
            {uniqueLecturers} GV
          </div>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
          <div className="text-slate-500 font-medium">Số lớp học ảnh hưởng</div>
          <div className="text-xl font-bold text-slate-900 mt-1 font-mono">
            {uniqueClasses} lớp
          </div>
        </div>
      </div>

      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="relative">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Tìm kiếm (GV, lớp, ghi chú)
            </label>
            <div className="relative">
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Tìm tên, local_user, lớp..."
                className="w-full pl-8 pr-3 py-1.5 border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-rose-500 text-xs"
              />
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Lọc theo giảng viên
            </label>
            <select
              value={selectedLecturer}
              onChange={(e) => setSelectedLecturer(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-1 focus:ring-rose-500 text-xs"
            >
              <option value="all">Tất cả giảng viên ({lecturers.length})</option>
              {lecturers.map((l) => (
                <option key={l.localUser} value={l.localUser}>
                  {l.fullName || l.localUser} ({l.localUser})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Từ ngày
            </label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-rose-500 text-xs"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Đến ngày
            </label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-rose-500 text-xs"
            />
          </div>
        </div>

        {(searchTerm || selectedLecturer !== 'all' || fromDate || toDate) && (
          <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
            <span className="text-slate-500">
              Hiển thị <strong>{filteredDeductions.length}</strong> / {totalRecords} ca bị trừ
            </span>
            <button
              type="button"
              onClick={() => {
                setSearchTerm('');
                setSelectedLecturer('all');
                setFromDate('');
                setToDate('');
              }}
              className="text-rose-600 hover:text-rose-800 font-semibold cursor-pointer flex items-center gap-1"
            >
              <X className="w-3.5 h-3.5" />
              <span>Xóa bộ lọc</span>
            </button>
          </div>
        )}
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        {filteredDeductions.length === 0 ? (
          <div className="p-12 text-center text-slate-500 space-y-3">
            <div className="w-12 h-12 rounded-full bg-rose-50 text-rose-600 mx-auto flex items-center justify-center">
              <MinusCircle className="w-6 h-6" />
            </div>
            <div>
              <p className="font-bold text-slate-800 text-sm">Chưa có ca dạy official nào bị trừ</p>
              <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                Khi người dùng bấm &quot;Xóa&quot; một ca dạy thời khóa biểu trong bảng chi tiết giảng viên, ca đó sẽ tự động xuất hiện tại đây và bị trừ khỏi giờ chính thức.
              </p>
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
                className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 rounded-lg text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Xóa bộ lọc tìm kiếm
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 text-slate-700 border-b border-slate-200 font-bold uppercase tracking-wider text-[11px]">
                  <th className="py-3 px-3 text-center w-12">#</th>
                  <th className="py-3 px-3">Giảng viên</th>
                  <th className="py-3 px-3 text-center">Ngày dạy</th>
                  <th className="py-3 px-3 text-center">Lớp</th>
                  <th className="py-3 px-3 text-center text-rose-700">Giờ official bị trừ</th>
                  <th className="py-3 px-3">Lý do ẩn (note)</th>
                  <th className="py-3 px-3 text-center">Ẩn lúc</th>
                  <th className="py-3 px-3">Người thao tác</th>
                  <th className="py-3 px-3 text-center w-28">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium">
                {filteredDeductions.map((ded, idx) => {
                  const lec = lecturerMap.get(ded.lecturer_local_user.toLowerCase().trim());
                  const displayName = ded.lecturer_full_name || lec?.fullName || ded.lecturer_local_user;

                  return (
                    <tr
                      key={ded.id || `${ded.lecturer_local_user}_${ded.session_date}_${ded.class_name}`}
                      className="hover:bg-slate-50/80 transition-colors"
                    >
                      <td className="py-2.5 px-3 text-center text-slate-400 font-mono text-[11px]">
                        {idx + 1}
                      </td>

                      <td className="py-2.5 px-3">
                        <div className="font-bold text-slate-900">{displayName}</div>
                        <div className="text-[11px] font-mono text-slate-500">
                          {ded.lecturer_local_user}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 text-center whitespace-nowrap font-semibold text-slate-800">
                        {formatDisplayDateVN(ded.session_date)}
                      </td>

                      <td className="py-2.5 px-3 text-center">
                        <span className="inline-block px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 font-mono font-bold text-slate-800 text-[11px]">
                          {ded.class_name}
                        </span>
                      </td>

                      <td className="py-2.5 px-3 text-center">
                        <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 font-bold font-mono text-xs border border-rose-200">
                          -{ded.official_hours}h
                        </span>
                      </td>

                      <td className="py-2.5 px-3 max-w-xs text-slate-700 break-words">
                        {ded.note ? (
                          <span>{ded.note}</span>
                        ) : (
                          <span className="text-slate-400 italic">Không có lý do</span>
                        )}
                      </td>

                      <td className="py-2.5 px-3 text-center whitespace-nowrap font-mono text-[11px] text-slate-500">
                        {formatTimestamp(ded.updated_at)}
                      </td>

                      <td className="py-2.5 px-3 text-slate-600 text-[11px] truncate max-w-[150px]">
                        {ded.updated_by_email ? (
                          <span title={ded.updated_by_email}>{ded.updated_by_email}</span>
                        ) : (
                          <span className="text-slate-400">Hệ thống</span>
                        )}
                      </td>

                      <td className="py-2.5 px-3 text-center">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(ded)}
                            className="p-1.5 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                            title="Sửa lý do / ghi chú"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => setDeleteConfirmDed(ded)}
                            className="p-1.5 text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer"
                            title="Khôi phục ca này (xóa khỏi Deduct Report và đưa lại vào giờ chính thức)"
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
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b border-rose-100 bg-rose-50/70 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-rose-100 text-rose-700 flex items-center justify-center">
                  <MinusCircle className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {editingDed ? 'Sửa lý do trừ giờ' : 'Thêm ca trừ giờ thủ công'}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {editingDed
                      ? 'Cập nhật lý do hoặc số giờ official bị trừ'
                      : 'Đăng ký trừ giờ official cho giảng viên'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitForm} className="p-5 space-y-4 text-xs">
              {modalError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{modalError}</span>
                </div>
              )}

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Giảng viên <span className="text-rose-500">*</span>
                </label>
                {editingDed ? (
                  <div className="px-3 py-2 bg-slate-100 rounded-lg border border-slate-200 font-semibold text-slate-800">
                    {editingDed.lecturer_full_name || editingDed.lecturer_local_user} ({editingDed.lecturer_local_user})
                  </div>
                ) : (
                  <select
                    value={formLecturer}
                    onChange={(e) => setFormLecturer(e.target.value)}
                    required
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-1 focus:ring-rose-500 text-xs"
                  >
                    {lecturers.map((l) => (
                      <option key={l.localUser} value={l.localUser}>
                        {l.fullName || l.localUser} ({l.localUser})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Ngày dạy ca bị trừ <span className="text-rose-500">*</span>
                </label>
                <input
                  type="date"
                  value={formDate}
                  onChange={(e) => setFormDate(e.target.value)}
                  disabled={Boolean(editingDed)}
                  required
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-rose-500 text-xs disabled:bg-slate-100"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Mã lớp học <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={formClass}
                  onChange={(e) => setFormClass(e.target.value)}
                  disabled={Boolean(editingDed)}
                  placeholder="Ví dụ: COS10009, SWE20001..."
                  required
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-rose-500 text-xs disabled:bg-slate-100"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Số giờ official bị trừ (hours) <span className="text-rose-500">*</span>
                </label>
                <input
                  type="number"
                  min="0.5"
                  max="24"
                  step="0.5"
                  value={formHours}
                  onChange={(e) => setFormHours(parseFloat(e.target.value) || 0)}
                  required
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-rose-500 text-xs font-mono font-bold"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Lý do ẩn / trừ giờ <span className="text-rose-500">*</span>
                </label>
                <textarea
                  rows={2}
                  value={formNote}
                  onChange={(e) => setFormNote(e.target.value)}
                  placeholder="Ví dụ: Giảng viên nghỉ phép, dồn ca, đổi GV..."
                  required
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-rose-500 text-xs resize-none"
                />
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-100 font-semibold cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-2 bg-rose-700 hover:bg-rose-800 text-white rounded-lg font-bold cursor-pointer transition-colors shadow-xs disabled:opacity-50 flex items-center gap-1.5"
                >
                  {isSubmitting ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Đang lưu...</span>
                    </>
                  ) : (
                    <span>{editingDed ? 'Lưu thay đổi' : 'Tạo ca trừ giờ'}</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deleteConfirmDed && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b border-emerald-100 bg-emerald-50/70 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-800 flex items-center justify-center">
                  <RotateCcw className="w-4 h-4 text-emerald-700" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Khôi phục ca dạy official
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Đưa ca dạy trở lại tính giờ chính thức trong biên bản
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDeleteConfirmDed(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs">
              <div className="bg-slate-50 rounded-xl p-3 border border-slate-200 space-y-1.5 font-medium text-slate-800">
                <div className="flex justify-between">
                  <span className="text-slate-500">Giảng viên:</span>
                  <span className="font-bold text-slate-900">
                    {deleteConfirmDed.lecturer_full_name || deleteConfirmDed.lecturer_local_user} ({deleteConfirmDed.lecturer_local_user})
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Ngày dạy:</span>
                  <span className="font-semibold">{formatDisplayDateVN(deleteConfirmDed.session_date)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Lớp học:</span>
                  <span className="font-semibold">{deleteConfirmDed.class_name}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Số giờ sẽ khôi phục:</span>
                  <span className="font-bold text-emerald-700 font-mono">
                    +{deleteConfirmDed.official_hours}h Chính thức
                  </span>
                </div>
                {deleteConfirmDed.note && (
                  <div className="pt-1.5 border-t border-slate-200 text-slate-600">
                    <span className="text-slate-500">Lý do đã ẩn:</span> {deleteConfirmDed.note}
                  </div>
                )}
              </div>

              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-950 flex items-start gap-2 leading-relaxed text-[11.5px]">
                <Info className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <span>
                  Thao tác này sẽ xóa bản ghi khỏi bảng <strong>teaching_deductions</strong>. Ca dạy này sẽ xuất hiện trở lại và được tính vào tổng giờ chính thức của giảng viên trên mọi biên bản.
                </span>
              </div>
            </div>

            <div className="p-4 border-t border-slate-100 bg-slate-50 flex items-center justify-end gap-2 text-xs">
              <button
                type="button"
                onClick={() => setDeleteConfirmDed(null)}
                className="px-4 py-2 bg-white border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-100 font-semibold cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={isSubmitting}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold cursor-pointer transition-colors shadow-xs flex items-center gap-1.5 disabled:opacity-50"
              >
                {isSubmitting ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Đang khôi phục...</span>
                  </>
                ) : (
                  <>
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Xác nhận khôi phục</span>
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
