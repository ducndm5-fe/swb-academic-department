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
      <div className="bg-emerald-50 border border-emerald-300 rounded-xl px-4 py-2.5 flex items-center justify-between gap-3 text-xs text-emerald-950 no-print shadow-2xs">
        <div className="flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>
            <strong>Đối chiếu COD khớp 100%:</strong> Tổng COD hiện tại{' '}
            <strong className="font-mono">{reconciliation.currentTotalCod}h</strong> khớp với báo cáo đã lưu cùng khoảng ngày (
            <strong>{reconciliation.previousReportName}</strong>: {reconciliation.previousTotalCod}h).
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="text-emerald-700 hover:text-emerald-950 p-1 rounded cursor-pointer"
          title="Đóng thông báo đối chiếu"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  return (
    <div className="bg-rose-50 border-2 border-rose-300 rounded-xl p-4 space-y-3 text-xs text-rose-950 no-print shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="font-bold text-sm text-rose-900">
              Cảnh báo đối chiếu COD: Chênh lệch so với báo cáo đã lưu trước đó!
            </div>
            <p className="text-rose-800 leading-relaxed">
              Báo cáo trước (<strong>{reconciliation.previousReportName}</strong>) có tổng COD{' '}
              <strong className="font-mono">{reconciliation.previousTotalCod}h</strong>, trong khi bản mới tạo có tổng COD{' '}
              <strong className="font-mono">{reconciliation.currentTotalCod}h</strong> (chênh lệch{' '}
              <strong className="font-mono">
                {reconciliation.diffHours > 0 ? `+${reconciliation.diffHours}h` : `${reconciliation.diffHours}h`}
              </strong>
              ). Vui lòng kiểm tra danh sách các dòng khác nhau bên dưới:
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="text-rose-700 hover:text-rose-950 p-1 rounded cursor-pointer shrink-0"
          title="Đóng cảnh báo đối chiếu"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {reconciliation.diffs.length > 0 && (
        <div className="bg-white border border-rose-200 rounded-lg overflow-hidden">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-rose-100/70 text-rose-950 font-bold border-b border-rose-200">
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
                  <td className="py-2 px-3 font-mono font-semibold text-slate-800">
                    {d.lecturerUser}
                  </td>
                  <td className="py-2 px-3 text-center text-slate-700">
                    {d.dateFormatted}
                  </td>
                  <td className="py-2 px-3 text-center">
                    <span className="font-medium text-slate-800">
                      {d.className === 'GENERAL' ? 'Việc chung / General' : d.className}
                    </span>
                    {d.isManual && (
                      <span className="ml-1 text-[9.5px] font-bold px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 border border-amber-200">
                        Thủ công
                      </span>
                    )}
                  </td>
                  <td className="py-2 px-3 text-center font-mono font-semibold text-slate-700">
                    {d.previousCod}h
                  </td>
                  <td className="py-2 px-3 text-center font-mono font-bold text-[#002D72]">
                    {d.currentCod}h
                  </td>
                  <td className="py-2 px-3 text-center font-mono font-bold text-rose-700">
                    {d.diffHours > 0 ? `+${d.diffHours}h` : `${d.diffHours}h`}
                  </td>
                  <td className="py-2 px-3 text-slate-600 truncate max-w-[180px]" title={d.note || ''}>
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
