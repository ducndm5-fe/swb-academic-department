/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { AlertTriangle, CheckCircle2, X } from 'lucide-react';
import { CodReconciliationResult } from '../../types/lecturerReport';

interface CodReconciliationBannerProps {
  reconciliation: CodReconciliationResult | null;
  onClose: () => void;
}

export const CodReconciliationBanner: React.FC<CodReconciliationBannerProps> = ({
  reconciliation,
  onClose,
}) => {
  if (!reconciliation) return null;

  if (reconciliation.isMatch) {
    return (
      <div className="bg-status-completed-bg border border-status-completed-border rounded-[var(--radius-lg)] px-4 py-2.5 flex items-center justify-between gap-3 text-xs text-status-completed no-print shadow-(--shadow-card)">
        <div className="flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>
            <strong>Đối chiếu COD khớp 100%:</strong> Tổng COD hiện tại{' '}
            <strong className="font-mono tabular-nums">{reconciliation.currentTotalCod}h</strong> khớp với báo cáo đã lưu cùng khoảng ngày (
            <strong>{reconciliation.previousReportName}</strong>: <span className="font-mono tabular-nums">{reconciliation.previousTotalCod}h</span>).
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="text-status-completed hover:bg-emerald-100 p-1 rounded-[var(--radius-sm)] cursor-pointer transition-colors"
          title="Close"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  return (
    <div className="bg-status-failed-bg border border-status-failed-border rounded-[var(--radius-lg)] p-4 space-y-3 text-xs text-rose-950 no-print shadow-(--shadow-card)">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <AlertTriangle className="w-5 h-5 text-status-failed shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="font-bold text-sm text-status-failed">
              Cảnh báo đối chiếu COD: Chênh lệch so với báo cáo đã lưu trước đó
            </div>
            <p className="text-rose-900 leading-relaxed">
              Báo cáo trước (<strong>{reconciliation.previousReportName}</strong>) có tổng COD{' '}
              <strong className="font-mono tabular-nums">{reconciliation.previousTotalCod}h</strong>, trong khi bản mới tạo có tổng COD{' '}
              <strong className="font-mono tabular-nums">{reconciliation.currentTotalCod}h</strong> (chênh lệch{' '}
              <strong className="font-mono tabular-nums">
                {reconciliation.diffHours > 0 ? `+${reconciliation.diffHours}h` : `${reconciliation.diffHours}h`}
              </strong>
              ). Vui lòng kiểm tra danh sách các dòng khác nhau bên dưới:
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="text-status-failed hover:bg-rose-100 p-1 rounded-[var(--radius-sm)] cursor-pointer shrink-0 transition-colors"
          title="Close"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {reconciliation.diffs.length > 0 && (
        <div className="bg-surface border border-status-failed-border rounded-[var(--radius-md)] overflow-hidden">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-rose-100/70 text-rose-950 font-bold border-b border-status-failed-border">
                <th className="py-2 px-3">Giảng viên</th>
                <th className="py-2 px-3 text-center">Ngày dạy</th>
                <th className="py-2 px-3 text-center">Lớp / Loại</th>
                <th className="py-2 px-3 text-center">Báo cáo trước</th>
                <th className="py-2 px-3 text-center">Hiện tại</th>
                <th className="py-2 px-3 text-center">Chênh lệch</th>
                <th className="py-2 px-3">Ghi chú</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-rose-100">
              {reconciliation.diffs.map((d) => (
                <tr key={d.key} className="hover:bg-rose-50/40">
                  <td className="py-2 px-3 font-mono font-semibold text-ink-primary">
                    {d.lecturerUser}
                  </td>
                  <td className="py-2 px-3 text-center font-mono tabular-nums text-ink-secondary">
                    {d.dateFormatted}
                  </td>
                  <td className="py-2 px-3 text-center">
                    <span className="font-medium text-ink-primary">
                      {d.className === 'GENERAL' ? 'General' : d.className}
                    </span>
                    {d.isManual && (
                      <span className="ml-1.5 text-[9.5px] font-bold px-1.5 py-0.5 rounded-[var(--radius-sm)] bg-status-warning-bg text-status-warning border border-status-warning-border">
                        Manual
                      </span>
                    )}
                  </td>
                  <td className="py-2 px-3 text-center font-mono tabular-nums font-semibold text-ink-secondary">
                    {d.previousCod}h
                  </td>
                  <td className="py-2 px-3 text-center font-mono tabular-nums font-bold text-brand-navy">
                    {d.currentCod}h
                  </td>
                  <td className="py-2 px-3 text-center font-mono tabular-nums font-bold text-status-failed">
                    {d.diffHours > 0 ? `+${d.diffHours}h` : `${d.diffHours}h`}
                  </td>
                  <td className="py-2 px-3 text-ink-secondary truncate max-w-[180px]" title={d.note || ''}>
                    {d.note || '–'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
