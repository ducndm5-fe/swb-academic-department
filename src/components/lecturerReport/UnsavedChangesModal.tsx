/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { AlertTriangle, Save, X, Loader2 } from 'lucide-react';
import { UnsavedChangesSummary } from '../../types/lecturerReport';

interface UnsavedChangesModalProps {
  isOpen: boolean;
  actionLabel: string;
  summary: UnsavedChangesSummary;
  isSaving: boolean;
  onSaveAndContinue: () => void;
  onCancel: () => void;
}

export const UnsavedChangesModal: React.FC<UnsavedChangesModalProps> = ({
  isOpen,
  actionLabel,
  summary,
  isSaving,
  onSaveAndContinue,
  onCancel,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 no-print">
      <div
        className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-4 border-b bg-amber-50 border-amber-200 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Còn thay đổi COD / ghi chú chưa lưu
              </h3>
              <p className="text-[11px] text-amber-800">
                Thao tác sắp thực hiện: <strong>{actionLabel}</strong>
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isSaving}
            onClick={onCancel}
            className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-3.5 text-xs">
          <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-xl text-amber-950 leading-relaxed">
            Hệ thống phát hiện <strong>{summary.rowCount} dòng</strong> thay đổi chưa lưu (tổng{' '}
            <strong className="font-mono text-[#C8102E]">{summary.totalCodHours}h COD</strong>).
            Ghi chú và COD của ca chính thức hiện chỉ lưu tạm cho đến khi bạn lưu vào hệ thống.
          </div>

          {summary.items.length > 0 && (
            <div className="border border-slate-200 rounded-xl overflow-hidden max-h-60 overflow-y-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200 sticky top-0">
                  <tr>
                    <th className="py-2 px-3">Giảng viên</th>
                    <th className="py-2 px-3 text-center">Ngày</th>
                    <th className="py-2 px-3 text-center">Lớp</th>
                    <th className="py-2 px-3 text-center">COD</th>
                    <th className="py-2 px-3">Ghi chú</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {summary.items.map((item) => (
                    <tr key={item.sessionKey} className="hover:bg-slate-50">
                      <td className="py-2 px-3 font-mono font-semibold text-slate-800">
                        {item.lecturerUser}
                      </td>
                      <td className="py-2 px-3 text-center text-slate-700">
                        {item.dateFormatted}
                      </td>
                      <td className="py-2 px-3 text-center font-medium text-slate-800">
                        {item.className === 'GENERAL' ? 'Việc chung / General' : item.className}
                      </td>
                      <td className="py-2 px-3 text-center font-bold text-amber-900 font-mono">
                        {item.overtimeHours}h
                      </td>
                      <td className="py-2 px-3 text-slate-600 truncate max-w-[160px]" title={item.note}>
                        {item.note || '–'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="p-4 border-t border-slate-100 bg-slate-50 flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            disabled={isSaving}
            onClick={onCancel}
            className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50"
          >
            Hủy
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={onSaveAndContinue}
            className="px-4 py-2 text-xs font-bold text-white bg-[#C8102E] hover:bg-[#b00d27] rounded-lg transition-colors shadow-xs cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
          >
            {isSaving ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Đang lưu...</span>
              </>
            ) : (
              <>
                <Save className="w-3.5 h-3.5" />
                <span>Lưu rồi tiếp tục</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
