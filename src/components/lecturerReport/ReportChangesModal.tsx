/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  X,
  ArrowRight,
  RefreshCw,
  Info,
} from 'lucide-react';
import { ReportStaleDiff, TeachingReportRecord } from '../../types/lecturerReport';
import { loadReportStaleComparison } from '../../services/lecturerReportService';
import { formatDisplayDateVN } from '../../utils/lecturerReport/dateUtils';

interface ReportChangesModalProps {
  isOpen: boolean;
  onClose: () => void;
  report: TeachingReportRecord | null;
  onAcceptUpdate: (reportId: string) => Promise<void>;
}

export const ReportChangesModal: React.FC<ReportChangesModalProps> = ({
  isOpen,
  onClose,
  report,
  onAcceptUpdate,
}) => {
  const [isLoading, setIsLoading] = useState(true);
  const [diffs, setDiffs] = useState<ReportStaleDiff[]>([]);
  const [currentTotal, setCurrentTotal] = useState(0);
  const [newTotal, setNewTotal] = useState(0);
  const [isAccepting, setIsAccepting] = useState(false);

  useEffect(() => {
    if (!isOpen || !report) return;

    let isMounted = true;
    setIsLoading(true);

    loadReportStaleComparison(report.id)
      .then((res) => {
        if (!isMounted) return;
        setDiffs(res.diffs);
        setCurrentTotal(res.currentTotal);
        setNewTotal(res.newTotal);
      })
      .catch((err) => {
        console.error('Error in ReportChangesModal:', err);
      })
      .finally(() => {
        if (isMounted) setIsLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [isOpen, report]);

  if (!isOpen || !report) return null;

  const handleAccept = async () => {
    setIsAccepting(true);
    try {
      await onAcceptUpdate(report.id);
      onClose();
    } finally {
      setIsAccepting(false);
    }
  };

  const totalDiff = newTotal - currentTotal;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 backdrop-blur-[2px] animate-fadeIn">
      <div className="bg-surface rounded-[var(--radius-xl)] shadow-(--shadow-overlay) border border-border-hairline w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh] animate-scaleUp">
        <div className="px-5 py-4 bg-status-warning-bg border-b border-status-warning-border flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <span className="p-2 rounded-[var(--radius-md)] bg-amber-100 text-status-warning">
              <AlertTriangle className="w-5 h-5" />
            </span>
            <div>
              <h3 className="font-bold text-ink-primary text-sm sm:text-base flex items-center gap-2">
                <span>Phát hiện thay đổi giờ tăng tiết (Change Detected)</span>
                <span className="text-[10.5px] font-bold font-mono tabular-nums px-2 py-0.5 rounded-[var(--radius-sm)] bg-amber-200 text-amber-900">
                  {diffs.length}
                </span>
              </h3>
              <p className="text-xs text-ink-secondary mt-0.5">
                Báo cáo: <strong>{report.name}</strong>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-ink-muted hover:text-ink-primary hover:bg-surface cursor-pointer p-1.5 rounded-[var(--radius-md)] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 text-xs">
          {isLoading ? (
            <div className="py-12 text-center space-y-3">
              <RefreshCw className="w-6 h-6 text-status-warning animate-spin mx-auto" />
              <div className="text-xs text-ink-secondary font-medium">
                Đang đối chiếu dữ liệu snapshot báo cáo với hệ thống COD toàn cục...
              </div>
            </div>
          ) : diffs.length > 0 ? (
            <>
              <div className="p-3.5 bg-status-warning-bg border border-status-warning-border rounded-[var(--radius-md)] text-amber-950 space-y-1 text-xs leading-relaxed">
                <div className="font-bold flex items-center gap-1.5">
                  <Info className="w-4 h-4 text-status-warning shrink-0" />
                  <span>Dữ liệu COD đã được cập nhật trên hệ thống sau khi lưu báo cáo:</span>
                </div>
                <p className="text-[11.5px] text-amber-900">
                  {report.stale_reason || 'Một số ca dạy trong biên bản này đã có giờ tăng tiết (COD) hoặc ghi chú mới trong bảng COD Report. Bạn có thể xem chi tiết bên dưới và đồng ý cập nhật để đồng bộ số liệu.'}
                </p>
              </div>

              <div className="grid grid-cols-3 gap-3 p-3.5 bg-surface-subtle border border-border-hairline rounded-[var(--radius-md)] text-center">
                <div>
                  <div className="text-[11px] text-ink-muted font-medium">Tổng giờ trong báo cáo (cũ)</div>
                  <div className="text-base font-bold text-ink-primary font-mono tabular-nums mt-0.5">
                    {currentTotal}h
                  </div>
                </div>

                <div>
                  <div className="text-[11px] text-ink-muted font-medium">Biến động</div>
                  <div className={`text-base font-bold font-mono tabular-nums mt-0.5 ${
                    totalDiff > 0 ? 'text-status-completed' : totalDiff < 0 ? 'text-status-failed' : 'text-ink-secondary'
                  }`}>
                    {totalDiff > 0 ? `+${totalDiff}h` : totalDiff < 0 ? `${totalDiff}h` : '0h'}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] text-ink-muted font-medium">Tổng giờ sau khi cập nhật</div>
                  <div className="text-base font-bold text-brand-navy font-mono tabular-nums mt-0.5">
                    {newTotal}h
                  </div>
                </div>
              </div>

              <div className="border border-border-hairline rounded-[var(--radius-md)] overflow-hidden">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-surface-subtle border-b border-border-hairline font-bold text-ink-secondary">
                      <th className="py-2.5 px-3">Loại / Giảng viên</th>
                      <th className="py-2.5 px-3 text-center">Lớp</th>
                      <th className="py-2.5 px-3 text-center">Biến động (Cũ → Mới)</th>
                      <th className="py-2.5 px-3">Ghi chú / Lý do</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-hairline">
                    {diffs.map((diff, idx) => (
                      <tr key={diff.sessionId || idx} className="hover:bg-surface-subtle/60">
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`text-[9.5px] font-bold px-1.5 py-0.5 rounded-[var(--radius-sm)] font-mono ${
                                diff.diffType === 'deduction'
                                  ? 'bg-status-failed-bg text-status-failed border border-status-failed-border'
                                  : 'bg-status-warning-bg text-status-warning border border-status-warning-border'
                              }`}
                            >
                              {diff.diffType === 'deduction' ? 'DEDUCT' : 'COD'}
                            </span>
                            <span className="font-bold text-ink-primary">{diff.lecturerName || diff.lecturerUser}</span>
                          </div>
                          <div className="text-[11px] text-ink-muted font-medium mt-0.5">
                            {formatDisplayDateVN(diff.sessionDate)} · <span className="font-mono">{diff.lecturerUser}</span>
                          </div>
                        </td>

                        <td className="py-2.5 px-3 text-center font-mono font-semibold text-ink-secondary">
                          {diff.className}
                        </td>

                        <td className="py-2.5 px-3 text-center">
                          {diff.diffType === 'deduction' ? (
                            <div className="flex items-center justify-center gap-1.5 font-bold">
                              <span className={`text-[11px] line-through font-mono tabular-nums ${diff.isExcludedInReport ? 'text-status-failed' : 'text-ink-muted'}`}>
                                {diff.isExcludedInReport ? `Ẩn (${diff.officialHours}h)` : `Tính (${diff.officialHours}h)`}
                              </span>
                              <ArrowRight className="w-3 h-3 text-ink-muted" />
                              <span className={`px-1.5 py-0.5 rounded-[var(--radius-sm)] border font-mono tabular-nums text-[11px] ${
                                diff.isExcludedInGlobal
                                  ? 'text-status-failed bg-status-failed-bg border-status-failed-border'
                                  : 'text-status-completed bg-status-completed-bg border-status-completed-border'
                              }`}>
                                {diff.isExcludedInGlobal ? `Trừ -${diff.officialHours}h` : `Khôi phục +${diff.officialHours}h`}
                              </span>
                            </div>
                          ) : (
                            <div className="flex items-center justify-center gap-1.5 font-bold">
                              <span className="text-ink-muted line-through text-[11px] font-mono tabular-nums">{diff.reportOvertime}h</span>
                              <ArrowRight className="w-3 h-3 text-status-warning" />
                              <span className="text-status-warning bg-status-warning-bg px-1.5 py-0.5 rounded-[var(--radius-sm)] border border-status-warning-border font-mono tabular-nums">
                                {diff.globalOvertime}h
                              </span>
                            </div>
                          )}
                        </td>

                        <td className="py-2.5 px-3 text-[11px]">
                          {diff.reportNote !== diff.globalNote ? (
                            <div className="space-y-0.5">
                              {diff.reportNote && (
                                <div className="text-ink-muted line-through truncate max-w-xs" title={diff.reportNote}>
                                  Cũ: {diff.reportNote}
                                </div>
                              )}
                              <div className="text-ink-primary font-medium truncate max-w-xs" title={diff.globalNote || 'Không có ghi chú'}>
                                Mới: {diff.globalNote || '(trống)'}
                              </div>
                            </div>
                          ) : (
                            <span className="text-ink-muted">{diff.globalNote || '–'}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <div className="py-8 text-center space-y-2">
              <CheckCircle2 className="w-10 h-10 text-status-completed mx-auto" />
              <div className="font-bold text-ink-primary text-sm">
                Không có sự khác biệt nào
              </div>
              <p className="text-xs text-ink-secondary">
                Tất cả giờ COD và ghi chú trong biên bản này đã khớp hoàn toàn với dữ liệu toàn cục.
              </p>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 bg-surface-subtle/60 border-t border-border-hairline flex items-center justify-between gap-3 shrink-0">
          <div className="text-[11px] text-ink-muted">
            Trạng thái báo cáo ({report.status === 'final' ? 'Final' : 'Draft'}) được giữ nguyên sau khi cập nhật.
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-border-hairline bg-surface hover:bg-surface-subtle rounded-[var(--radius-md)] text-ink-secondary hover:text-ink-primary font-semibold cursor-pointer text-xs whitespace-nowrap shrink-0 transition-colors"
            >
              Close
            </button>

            {diffs.length > 0 && (
              <button
                type="button"
                disabled={isAccepting}
                onClick={handleAccept}
                className="px-4 py-2 bg-brand-red hover:bg-brand-red-hover text-white rounded-[var(--radius-md)] font-semibold text-xs shadow-(--shadow-card) transition-colors cursor-pointer flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{isAccepting ? 'Updating...' : 'Accept Update'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
