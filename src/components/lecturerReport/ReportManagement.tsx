/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  FileText,
  Search,
  Calendar,
  Eye,
  Edit,
  Trash2,
  Copy,
  AlertTriangle,
  Cloud,
  HardDrive,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { TeachingReportRecord } from '../../types/lecturerReport';
import { formatDisplayDateVN } from '../../utils/lecturerReport/dateUtils';
import { ReportChangesModal } from './ReportChangesModal';

interface ReportManagementProps {
  reports: TeachingReportRecord[];
  isLoading: boolean;
  onRefresh: () => void;
  onEditReport: (reportId: string) => void;
  onViewReport: (reportId: string) => void;
  onDeleteReport: (reportId: string) => void;
  onToggleStatus: (reportId: string, currentStatus: 'draft' | 'final') => void;
  onDuplicateReport: (report: TeachingReportRecord) => void;
  onNewReport: () => void;
  onAcceptReportUpdate?: (reportId: string) => Promise<void>;
}

export const ReportManagement: React.FC<ReportManagementProps> = ({
  reports,
  isLoading,
  onRefresh,
  onEditReport,
  onViewReport,
  onDeleteReport,
  onToggleStatus,
  onDuplicateReport,
  onNewReport,
  onAcceptReportUpdate,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'draft' | 'final'>('all');
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [selectedStaleReport, setSelectedStaleReport] = useState<TeachingReportRecord | null>(null);

  const filteredReports = reports.filter((r) => {
    const q = searchTerm.toLowerCase().trim();
    const matchesSearch =
      !q ||
      r.name?.toLowerCase().includes(q) ||
      r.created_by?.toLowerCase().includes(q) ||
      r.created_by_email?.toLowerCase().includes(q);

    const matchesStatus = statusFilter === 'all' || r.status === statusFilter;

    return matchesSearch && matchesStatus;
  });

  const totalReportsCount = reports.length;
  const draftCount = reports.filter((r) => r.status === 'draft').length;
  const finalCount = reports.filter((r) => r.status === 'final').length;
  const totalHoursRecorded = reports.reduce((sum, r) => sum + (r.total_hours || 0), 0);

  return (
    <div className="w-full max-w-7xl mx-auto space-y-5 no-print">
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <span className="p-1.5 rounded-lg bg-red-100 text-[#C8102E]">
              <FileText className="w-4 h-4" />
            </span>
            <span>Quản trị Báo cáo Chấm công (Teaching Reports Management)</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Danh sách tất cả các biên bản tính giờ dạy đã lưu trên Supabase và bộ nhớ hệ thống.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg transition-colors border border-slate-200 flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
            title="Làm mới danh sách"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Làm mới</span>
          </button>

          <button
            type="button"
            onClick={onNewReport}
            className="px-4 py-2 bg-[#C8102E] hover:bg-[#b00d27] text-white text-xs font-bold rounded-lg transition-colors shadow-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Tạo biên bản mới</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
          <div className="text-slate-500 font-medium">Tổng số báo cáo</div>
          <div className="text-xl font-bold text-slate-900 mt-1 font-mono">
            {totalReportsCount}
          </div>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
          <div className="text-slate-500 font-medium">Đang soạn thảo (Draft)</div>
          <div className="text-xl font-bold text-amber-700 mt-1 font-mono">
            {draftCount}
          </div>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
          <div className="text-slate-500 font-medium">Đã chốt (Finalized)</div>
          <div className="text-xl font-bold text-emerald-700 mt-1 font-mono">
            {finalCount}
          </div>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
          <div className="text-slate-500 font-medium">Tổng giờ đã ghi nhận</div>
          <div className="text-xl font-bold text-[#002D72] mt-1 font-mono">
            {totalHoursRecorded}h
          </div>
        </div>
      </div>

      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
        <div className="relative w-full sm:w-72">
          <input
            type="text"
            placeholder="Tìm theo tên báo cáo, người lập..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-8 pr-3 py-1.5 border border-slate-300 rounded-lg text-xs bg-slate-50 focus:bg-white focus:ring-1 focus:ring-[#C8102E] outline-none"
          />
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5 pointer-events-none" />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
          <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg border border-slate-200">
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                statusFilter === 'all'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Tất cả
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('draft')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                statusFilter === 'draft'
                  ? 'bg-white text-amber-800 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Draft
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('final')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                statusFilter === 'final'
                  ? 'bg-white text-emerald-800 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Final
            </button>
          </div>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        {filteredReports.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-bold">
                  <th className="py-3 px-4 w-12 text-center">STT</th>
                  <th className="py-3 px-4">Tên biên bản báo cáo</th>
                  <th className="py-3 px-4 w-44">Thời gian (from–to)</th>
                  <th className="py-3 px-4 w-36 text-center">Tổng giờ dạy</th>
                  <th className="py-3 px-4 w-36">Người lập / Ngày lập</th>
                  <th className="py-3 px-4 w-28 text-center">Trạng thái</th>
                  <th className="py-3 px-4 w-44 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredReports.map((report, idx) => {
                  const isFinal = report.status === 'final';
                  const isCloud = !report.is_local_only;

                  return (
                    <tr
                      key={report.id}
                      className="hover:bg-slate-50/80 transition-colors"
                    >
                      <td className="py-3 px-4 text-center text-slate-500 font-medium">
                        {idx + 1}
                      </td>

                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900 flex items-center gap-2">
                          <span>{report.name}</span>
                          {isCloud ? (
                            <span
                              className="text-[10px] text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.2 rounded font-medium flex items-center gap-0.5"
                              title="Đã đồng bộ lên Supabase Cloud"
                            >
                              <Cloud className="w-3 h-3" />
                              <span>Supabase</span>
                            </span>
                          ) : (
                            <span
                              className="text-[10px] text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.2 rounded font-medium flex items-center gap-0.5"
                              title="Lưu trong bộ nhớ máy"
                            >
                              <HardDrive className="w-3 h-3" />
                              <span>Local</span>
                            </span>
                          )}
                        </div>

                        {report.is_stale && (
                          <div className="flex items-center gap-1.5 mt-1.5">
                            <span className="inline-flex items-center gap-1 text-[10.5px] font-bold text-amber-900 bg-amber-50 border border-amber-300 px-2 py-0.5 rounded-full">
                              <AlertTriangle className="w-3 h-3 text-amber-600 animate-pulse" />
                              <span>Change detected</span>
                            </span>
                            <button
                              type="button"
                              onClick={() => setSelectedStaleReport(report)}
                              className="text-[11px] text-blue-700 hover:text-blue-900 font-bold underline cursor-pointer hover:bg-blue-50 px-1 py-0.5 rounded transition-colors"
                              title="Xem chi tiết các thay đổi COD so với bản lưu"
                            >
                              View changes
                            </button>
                          </div>
                        )}

                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {report.signatures?.facultyHeads && report.signatures.facultyHeads.length > 0 ? (
                            <span>CNBM: {report.signatures.facultyHeads.map((f) => f.name).join(', ')} · </span>
                          ) : report.signatures?.facultyHead ? (
                            <span>CNBM: {report.signatures.facultyHead} · </span>
                          ) : null}
                          <span>Mã: {report.id.substring(0, 16)}</span>
                        </div>
                      </td>

                      <td className="py-3 px-4 text-slate-700">
                        <div className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>
                            {formatDisplayDateVN(report.from_date)} –{' '}
                            {formatDisplayDateVN(report.to_date)}
                          </span>
                        </div>
                      </td>

                      <td className="py-3 px-4 text-center">
                        <div className="font-bold text-[#002D72] text-sm font-mono">
                          {report.total_hours || 0} giờ
                        </div>
                        {report.official_hours !== undefined && (
                          <div className="text-[10.5px] text-slate-500 mt-0.5">
                            {report.official_hours}h chính thức + {report.overtime_hours || 0}h COD
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4 text-slate-600">
                        <div
                          className="font-medium text-slate-800 truncate max-w-[160px]"
                          title={report.created_by_email || report.created_by || 'Chưa rõ'}
                        >
                          {report.created_by_email || report.created_by || 'Chưa rõ'}
                        </div>
                        <div className="text-[10.5px] text-slate-400 mt-0.5">
                          {report.created_at
                            ? new Date(report.created_at).toLocaleDateString('vi-VN')
                            : 'Mới tạo'}
                        </div>
                      </td>

                      <td className="py-3 px-4 text-center">
                        <button
                          type="button"
                          onClick={() =>
                            onToggleStatus(report.id, isFinal ? 'final' : 'draft')
                          }
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer transition-colors border ${
                            isFinal
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                              : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                          }`}
                          title="Nhấp để chuyển đổi trạng thái Draft / Final"
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              isFinal ? 'bg-emerald-600' : 'bg-amber-600'
                            }`}
                          ></span>
                          <span>{isFinal ? 'Final' : 'Draft'}</span>
                        </button>
                      </td>

                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => onViewReport(report.id)}
                            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
                            title="Xem biên bản"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => onEditReport(report.id)}
                            className="p-1.5 text-blue-600 hover:text-blue-800 hover:bg-blue-50 rounded-md transition-colors cursor-pointer"
                            title="Chỉnh sửa biên bản"
                          >
                            <Edit className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => onDuplicateReport(report)}
                            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
                            title="Nhân bản biên bản này"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>

                          {deleteConfirmId === report.id ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  onDeleteReport(report.id);
                                  setDeleteConfirmId(null);
                                }}
                                className="px-2 py-0.5 bg-rose-600 text-white rounded text-[10px] font-bold cursor-pointer"
                              >
                                Xóa
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteConfirmId(null)}
                                className="px-1.5 py-0.5 text-slate-500 rounded text-[10px] cursor-pointer"
                              >
                                Hủy
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setDeleteConfirmId(report.id)}
                              className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-md transition-colors cursor-pointer"
                              title="Xóa biên bản"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-12 text-center space-y-3">
            <div className="w-12 h-12 rounded-xl bg-slate-100 text-slate-400 mx-auto flex items-center justify-center">
              <FileText className="w-6 h-6" />
            </div>
            <div>
              <p className="text-sm font-bold text-slate-700">
                Chưa có biên bản báo cáo nào trong hệ thống
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Hãy chuyển sang tab &quot;Chấm công&quot;, lọc thời gian và nhấn nút &quot;Lưu báo cáo&quot; màu đỏ để lưu trữ.
              </p>
            </div>
            <button
              type="button"
              onClick={onNewReport}
              className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 bg-[#C8102E] text-white text-xs font-bold rounded-lg hover:bg-[#b00d27] transition-colors cursor-pointer shadow-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Chuyển sang Chấm công ngay</span>
            </button>
          </div>
        )}
      </div>

      {selectedStaleReport && (
        <ReportChangesModal
          isOpen={!!selectedStaleReport}
          onClose={() => setSelectedStaleReport(null)}
          report={selectedStaleReport}
          onAcceptUpdate={async (reportId) => {
            if (onAcceptReportUpdate) {
              await onAcceptReportUpdate(reportId);
            }
            setSelectedStaleReport(null);
            onRefresh();
          }}
        />
      )}
    </div>
  );
};
