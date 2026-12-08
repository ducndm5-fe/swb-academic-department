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
      <div className="bg-surface rounded-[var(--radius-lg)] border border-border-hairline p-4 sm:p-5 shadow-(--shadow-card) flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className="p-2 rounded-[var(--radius-md)] bg-brand-red-light text-brand-red border border-rose-200 shrink-0 mt-0.5">
            <FileText className="w-4 h-4" />
          </span>
          <div>
            <h2 className="text-base font-bold text-ink-primary">
              Quản trị Báo cáo Chấm công
            </h2>
            <p className="text-xs text-ink-muted mt-0.5">
              Danh sách các biên bản tính giờ dạy đã lưu trên Supabase và bộ nhớ hệ thống.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            className="px-3 py-2 bg-surface hover:bg-surface-subtle text-ink-primary text-xs font-semibold rounded-[var(--radius-md)] transition-colors border border-border-hairline inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-(--shadow-card) whitespace-nowrap shrink-0"
            title="Làm mới danh sách"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-ink-secondary ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={onNewReport}
            className="px-3.5 py-2 bg-brand-red hover:bg-brand-red-hover text-white text-xs font-semibold rounded-[var(--radius-md)] transition-colors shadow-(--shadow-card) inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Report</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-surface p-4 rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card)">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">Tổng báo cáo</div>
          <div className="text-2xl font-bold text-ink-primary mt-1.5 font-mono tabular-nums tracking-tight">
            {totalReportsCount}
          </div>
        </div>

        <div className="bg-surface p-4 rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card)">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">Draft</div>
          <div className="text-2xl font-bold text-status-warning mt-1.5 font-mono tabular-nums tracking-tight">
            {draftCount}
          </div>
        </div>

        <div className="bg-surface p-4 rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card)">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">Final</div>
          <div className="text-2xl font-bold text-status-completed mt-1.5 font-mono tabular-nums tracking-tight">
            {finalCount}
          </div>
        </div>

        <div className="bg-surface p-4 rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card)">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">Tổng giờ ghi nhận</div>
          <div className="text-2xl font-bold text-brand-navy mt-1.5 font-mono tabular-nums tracking-tight">
            {totalHoursRecorded}h
          </div>
        </div>
      </div>

      <div className="bg-surface p-3.5 sm:p-4 rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card) flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
        <div className="relative w-full sm:w-80">
          <input
            type="text"
            placeholder="Tìm theo tên báo cáo, người lập..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-8 pr-3 py-2 border border-border-hairline rounded-[var(--radius-md)] text-xs bg-surface-subtle/60 focus:bg-surface focus:ring-2 focus:ring-brand-red/25 focus:border-brand-red outline-none transition-colors"
          />
          <Search className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-2.5 pointer-events-none" />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
          <div className="inline-flex items-center gap-1 bg-surface-subtle p-1 rounded-[var(--radius-md)] border border-border-hairline">
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              className={`px-3 py-1 rounded-[var(--radius-sm)] text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                statusFilter === 'all'
                  ? 'bg-surface text-ink-primary shadow-(--shadow-card)'
                  : 'text-ink-secondary hover:text-ink-primary'
              }`}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('draft')}
              className={`px-3 py-1 rounded-[var(--radius-sm)] text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                statusFilter === 'draft'
                  ? 'bg-surface text-status-warning shadow-(--shadow-card)'
                  : 'text-ink-secondary hover:text-ink-primary'
              }`}
            >
              Draft
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('final')}
              className={`px-3 py-1 rounded-[var(--radius-sm)] text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                statusFilter === 'final'
                  ? 'bg-surface text-status-completed shadow-(--shadow-card)'
                  : 'text-ink-secondary hover:text-ink-primary'
              }`}
            >
              Final
            </button>
          </div>
        </div>
      </div>

      <div className="bg-surface rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card) overflow-hidden">
        {filteredReports.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-surface-subtle border-b border-border-hairline text-[11px] uppercase tracking-wider text-ink-secondary font-bold">
                  <th className="py-3 px-4 w-12 text-center">#</th>
                  <th className="py-3 px-4">Tên biên bản báo cáo</th>
                  <th className="py-3 px-4 w-44">Thời gian</th>
                  <th className="py-3 px-4 w-36 text-center">Tổng giờ</th>
                  <th className="py-3 px-4 w-40">Người lập / Ngày lập</th>
                  <th className="py-3 px-4 w-28 text-center">Trạng thái</th>
                  <th className="py-3 px-4 w-40 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-hairline">
                {filteredReports.map((report, idx) => {
                  const isFinal = report.status === 'final';
                  const isCloud = !report.is_local_only;

                  return (
                    <tr
                      key={report.id}
                      className="hover:bg-surface-subtle/60 transition-colors"
                    >
                      <td className="py-3 px-4 text-center text-ink-muted font-mono tabular-nums">
                        {idx + 1}
                      </td>

                      <td className="py-3 px-4">
                        <div className="font-bold text-ink-primary flex items-center gap-2 flex-wrap">
                          <span>{report.name}</span>
                          {isCloud ? (
                            <span
                              className="text-[10px] text-status-completed bg-status-completed-bg border border-status-completed-border px-1.5 py-0.5 rounded-[var(--radius-sm)] font-medium inline-flex items-center gap-1"
                              title="Đã đồng bộ lên Supabase Cloud"
                            >
                              <Cloud className="w-3 h-3" />
                              <span>Supabase</span>
                            </span>
                          ) : (
                            <span
                              className="text-[10px] text-status-warning bg-status-warning-bg border border-status-warning-border px-1.5 py-0.5 rounded-[var(--radius-sm)] font-medium inline-flex items-center gap-1"
                              title="Lưu trong bộ nhớ máy"
                            >
                              <HardDrive className="w-3 h-3" />
                              <span>Local</span>
                            </span>
                          )}
                        </div>

                        {report.is_stale && (
                          <div className="flex items-center gap-2 mt-1.5">
                            <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-status-warning bg-status-warning-bg border border-status-warning-border px-2 py-0.5 rounded-[var(--radius-sm)]">
                              <AlertTriangle className="w-3 h-3" />
                              <span>Change detected</span>
                            </span>
                            <button
                              type="button"
                              onClick={() => setSelectedStaleReport(report)}
                              className="text-[11px] text-brand-navy hover:underline font-semibold cursor-pointer px-1.5 py-0.5 rounded-[var(--radius-sm)] hover:bg-status-studying-bg transition-colors whitespace-nowrap shrink-0"
                              title="Xem chi tiết các thay đổi COD so với bản lưu"
                            >
                              View Changes
                            </button>
                          </div>
                        )}

                        <div className="text-[11px] text-ink-muted mt-1">
                          {report.signatures?.facultyHeads && report.signatures.facultyHeads.length > 0 ? (
                            <span>CNBM: {report.signatures.facultyHeads.map((f) => f.name).join(', ')} · </span>
                          ) : report.signatures?.facultyHead ? (
                            <span>CNBM: {report.signatures.facultyHead} · </span>
                          ) : null}
                          <span className="font-mono">{report.id.substring(0, 14)}</span>
                        </div>
                      </td>

                      <td className="py-3 px-4 text-ink-primary">
                        <div className="text-xs font-medium font-mono tabular-nums flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-ink-muted shrink-0" />
                          <span>
                            {formatDisplayDateVN(report.from_date)} –{' '}
                            {formatDisplayDateVN(report.to_date)}
                          </span>
                        </div>
                      </td>

                      <td className="py-3 px-4 text-center">
                        <div className="font-bold text-brand-navy text-sm font-mono tabular-nums">
                          {report.total_hours || 0}h
                        </div>
                        {report.official_hours !== undefined && (
                          <div className="text-[10.5px] text-ink-muted font-mono tabular-nums mt-0.5">
                            {report.official_hours}h + {report.overtime_hours || 0}h COD
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4 text-ink-secondary">
                        <div
                          className="font-medium text-ink-primary truncate max-w-[160px]"
                          title={report.created_by_email || report.created_by || 'Chưa rõ'}
                        >
                          {report.created_by_email || report.created_by || 'Chưa rõ'}
                        </div>
                        <div className="text-[10.5px] text-ink-muted font-mono tabular-nums mt-0.5">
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
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[var(--radius-sm)] text-[11px] font-semibold cursor-pointer transition-colors border whitespace-nowrap shrink-0 ${
                            isFinal
                              ? 'bg-status-completed-bg text-status-completed border-status-completed-border hover:bg-emerald-100'
                              : 'bg-status-warning-bg text-status-warning border-status-warning-border hover:bg-amber-100'
                          }`}
                          title="Nhấp để chuyển đổi trạng thái Draft / Final"
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              isFinal ? 'bg-status-completed' : 'bg-status-warning'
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
                            className="p-1.5 text-ink-muted hover:text-ink-primary hover:bg-surface-subtle rounded-[var(--radius-sm)] transition-colors cursor-pointer"
                            title="View"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => onEditReport(report.id)}
                            className="p-1.5 text-brand-navy hover:bg-status-studying-bg rounded-[var(--radius-sm)] transition-colors cursor-pointer"
                            title="Edit"
                          >
                            <Edit className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => onDuplicateReport(report)}
                            className="p-1.5 text-ink-muted hover:text-ink-primary hover:bg-surface-subtle rounded-[var(--radius-sm)] transition-colors cursor-pointer"
                            title="Duplicate"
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
                                className="px-2 py-1 bg-brand-red hover:bg-brand-red-hover text-white rounded-[var(--radius-sm)] text-[10px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
                              >
                                Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteConfirmId(null)}
                                className="px-2 py-1 text-ink-secondary hover:bg-surface-subtle rounded-[var(--radius-sm)] text-[10px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setDeleteConfirmId(report.id)}
                              className="p-1.5 text-ink-muted hover:text-status-failed hover:bg-status-failed-bg rounded-[var(--radius-sm)] transition-colors cursor-pointer"
                              title="Delete"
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
            <div className="w-11 h-11 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline text-ink-muted mx-auto flex items-center justify-center">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-ink-primary">
                Chưa có biên bản báo cáo nào trong hệ thống
              </p>
              <p className="text-xs text-ink-muted mt-1">
                Hãy chuyển sang tab Timekeeping, lọc thời gian và nhấn &quot;Save&quot; để lưu trữ.
              </p>
            </div>
            <button
              type="button"
              onClick={onNewReport}
              className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 bg-brand-red text-white text-xs font-semibold rounded-[var(--radius-md)] hover:bg-brand-red-hover transition-colors cursor-pointer shadow-(--shadow-card) whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Report</span>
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
