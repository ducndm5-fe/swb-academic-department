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
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4 no-print animate-fadeIn">
      <div
        className="bg-surface rounded-[var(--radius-xl)] shadow-(--shadow-overlay) border border-border-hairline w-full max-w-xl overflow-hidden flex flex-col max-h-[90vh] animate-scaleUp"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b bg-status-warning-bg border-status-warning-border flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-[var(--radius-md)] bg-amber-100 text-status-warning flex items-center justify-center shrink-0">
              <AlertTriangle className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-ink-primary">
                Còn thay đổi COD / ghi chú chưa lưu
              </h3>
              <p className="text-[11px] text-status-warning mt-0.5">
                Thao tác sắp thực hiện: <strong>{actionLabel}</strong>
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isSaving}
            onClick={onCancel}
            className="p-1.5 text-ink-muted hover:text-ink-primary hover:bg-surface rounded-[var(--radius-md)] cursor-pointer disabled:opacity-50 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-3.5 text-xs">
          <div className="p-3 bg-status-warning-bg/70 border border-status-warning-border rounded-[var(--radius-md)] text-amber-950 leading-relaxed">
            Hệ thống phát hiện <strong>{summary.rowCount} dòng</strong> thay đổi chưa lưu (tổng{' '}
            <strong className="font-mono tabular-nums text-brand-red">{summary.totalCodHours}h COD</strong>).
            Ghi chú và COD của ca chính thức hiện chỉ lưu tạm cho đến khi bạn lưu vào hệ thống.
          </div>

          {summary.items.length > 0 && (
            <div className="border border-border-hairline rounded-[var(--radius-md)] overflow-hidden max-h-60 overflow-y-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-surface-subtle text-ink-secondary font-bold border-b border-border-hairline sticky top-0">
                  <tr>
                    <th className="py-2 px-3">Giảng viên</th>
                    <th className="py-2 px-3 text-center">Ngày</th>
                    <th className="py-2 px-3 text-center">Lớp</th>
                    <th className="py-2 px-3 text-center">COD</th>
                    <th className="py-2 px-3">Ghi chú</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-hairline">
                  {summary.items.map((item) => (
                    <tr key={item.sessionKey} className="hover:bg-surface-subtle/60">
                      <td className="py-2 px-3 font-mono font-semibold text-ink-primary">
                        {item.lecturerUser}
                      </td>
                      <td className="py-2 px-3 text-center text-ink-secondary font-mono tabular-nums">
                        {item.dateFormatted}
                      </td>
                      <td className="py-2 px-3 text-center font-medium text-ink-primary">
                        {item.className === 'GENERAL' ? 'Việc chung / General' : item.className}
                      </td>
                      <td className="py-2 px-3 text-center font-bold text-status-warning font-mono tabular-nums">
                        {item.overtimeHours}h
                      </td>
                      <td className="py-2 px-3 text-ink-secondary truncate max-w-[160px]" title={item.note}>
                        {item.note || '–'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-border-hairline bg-surface-subtle/60 flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            disabled={isSaving}
            onClick={onCancel}
            className="px-4 py-2 text-xs font-semibold text-ink-secondary hover:text-ink-primary bg-surface border border-border-hairline rounded-[var(--radius-md)] hover:bg-surface-subtle transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={onSaveAndContinue}
            className="px-4 py-2 text-xs font-semibold text-white bg-brand-red hover:bg-brand-red-hover rounded-[var(--radius-md)] transition-colors shadow-(--shadow-card) cursor-pointer flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {isSaving ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Saving...</span>
              </>
            ) : (
              <>
                <Save className="w-3.5 h-3.5" />
                <span>Save &amp; Continue</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
