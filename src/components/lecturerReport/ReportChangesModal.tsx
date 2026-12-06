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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="px-5 py-4 bg-amber-50/70 border-b border-amber-200 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="p-2 rounded-xl bg-amber-100 text-amber-800">
              <AlertTriangle className="w-5 h-5 text-amber-600" />
            </span>
            <div>
              <h3 className="font-bold text-slate-900 text-sm sm:text-base flex items-center gap-2">
                <span>Phát hiện thay đổi giờ tăng tiết (Change Detected)</span>
                <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-amber-200 text-amber-900">
                  {diffs.length} thay đổi
                </span>
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Báo cáo: <strong>{report.name}</strong>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 cursor-pointer p-1 rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 text-xs">
          {isLoading ? (
            <div className="py-12 text-center space-y-3">
              <RefreshCw className="w-6 h-6 text-amber-600 animate-spin mx-auto" />
              <div className="text-xs text-slate-500 font-medium">
                Đang đối chiếu dữ liệu snapshot báo cáo với hệ thống COD toàn cục...
              </div>
            </div>
          ) : diffs.length > 0 ? (
            <>
              <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-amber-900 space-y-1 text-xs leading-relaxed">
                <div className="font-bold flex items-center gap-1.5">
                  <Info className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>Dữ liệu COD đã được cập nhật trên hệ thống sau khi lưu báo cáo:</span>
                </div>
                <p className="text-[11.5px] text-amber-800">
                  {report.stale_reason || 'Một số ca dạy trong biên bản này đã có giờ tăng tiết (COD) hoặc ghi chú mới trong bảng COD Report. Bạn có thể xem chi tiết bên dưới và đồng ý cập nhật để đồng bộ số liệu.'}
                </p>
              </div>

              <div className="grid grid-cols-3 gap-3 p-3 bg-slate-50 border border-slate-200 rounded-xl text-center">
                <div>
                  <div className="text-[11px] text-slate-500 font-medium">Tổng giờ trong báo cáo (cũ)</div>
                  <div className="text-base font-bold text-slate-800 font-mono mt-0.5">
                    {currentTotal}h
                  </div>
                </div>

                <div>
                  <div className="text-[11px] text-slate-500 font-medium">Biến động</div>
                  <div className={`text-base font-bold font-mono mt-0.5 ${
                    totalDiff > 0 ? 'text-emerald-700' : totalDiff < 0 ? 'text-rose-700' : 'text-slate-700'
                  }`}>
                    {totalDiff > 0 ? `+${totalDiff}h` : totalDiff < 0 ? `${totalDiff}h` : '0h'}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] text-slate-500 font-medium">Tổng giờ sau khi cập nhật</div>
                  <div className="text-base font-bold text-[#002D72] font-mono mt-0.5">
                    {newTotal}h
                  </div>
                </div>
              </div>

              <div className="border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-100 border-b border-slate-200 font-bold text-slate-700">
                      <th className="py-2.5 px-3">Loại / Giảng viên</th>
                      <th className="py-2.5 px-3 text-center">Lớp</th>
                      <th className="py-2.5 px-3 text-center">Biến động (Cũ → Mới)</th>
                      <th className="py-2.5 px-3">Ghi chú / Lý do</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {diffs.map((diff, idx) => (
                      <tr key={diff.sessionId || idx} className="hover:bg-slate-50">
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`text-[9.5px] font-bold px-1.5 py-0.2 rounded font-mono ${
                                diff.diffType === 'deduction'
                                  ? 'bg-rose-100 text-rose-800 border border-rose-200'
                                  : 'bg-amber-100 text-amber-800 border border-amber-200'
                              }`}
                            >
                              {diff.diffType === 'deduction' ? 'DEDUCT' : 'COD'}
                            </span>
                            <span className="font-bold text-slate-900">{diff.lecturerName || diff.lecturerUser}</span>
                          </div>
                          <div className="text-[11px] text-slate-500 font-medium mt-0.5">
                            {formatDisplayDateVN(diff.sessionDate)} · <span className="font-mono">{diff.lecturerUser}</span>
                          </div>
                        </td>

                        <td className="py-2.5 px-3 text-center font-mono font-semibold text-slate-700">
                          {diff.className}
                        </td>

                        <td className="py-2.5 px-3 text-center">
                          {diff.diffType === 'deduction' ? (
                            <div className="flex items-center justify-center gap-1.5 font-bold">
                              <span className={`text-[11px] line-through ${diff.isExcludedInReport ? 'text-rose-600' : 'text-slate-500'}`}>
                                {diff.isExcludedInReport ? `Ẩn (${diff.officialHours}h)` : `Tính (${diff.officialHours}h)`}
                              </span>
                              <ArrowRight className="w-3 h-3 text-slate-400" />
                              <span className={`px-1.5 py-0.5 rounded border font-mono text-[11px] ${
                                diff.isExcludedInGlobal
                                  ? 'text-rose-900 bg-rose-50 border-rose-200'
                                  : 'text-emerald-900 bg-emerald-50 border-emerald-200'
                              }`}>
                                {diff.isExcludedInGlobal ? `Trừ -${diff.officialHours}h` : `Khôi phục +${diff.officialHours}h`}
                              </span>
                            </div>
                          ) : (
                            <div className="flex items-center justify-center gap-1.5 font-bold">
                              <span className="text-slate-500 line-through text-[11px]">{diff.reportOvertime}h</span>
                              <ArrowRight className="w-3 h-3 text-amber-600" />
                              <span className="text-amber-900 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200 font-mono">
                                {diff.globalOvertime}h
                              </span>
                            </div>
                          )}
                        </td>

                        <td className="py-2.5 px-3 text-[11px]">
                          {diff.reportNote !== diff.globalNote ? (
                            <div className="space-y-0.5">
                              {diff.reportNote && (
                                <div className="text-slate-400 line-through truncate max-w-xs" title={diff.reportNote}>
                                  Cũ: {diff.reportNote}
                                </div>
                              )}
                              <div className="text-slate-800 font-medium truncate max-w-xs" title={diff.globalNote || 'Không có ghi chú'}>
                                Mới: {diff.globalNote || '(trống)'}
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-500">{diff.globalNote || '–'}</span>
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
              <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
              <div className="font-bold text-slate-800 text-sm">
                Không có sự khác biệt nào
              </div>
              <p className="text-xs text-slate-500">
                Tất cả giờ COD và ghi chú trong biên bản này đã khớp hoàn toàn với dữ liệu toàn cục.
              </p>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between shrink-0">
          <div className="text-[11px] text-slate-500">
            Trạng thái báo cáo ({report.status === 'final' ? 'Chính thức' : 'Bản nháp'}) được giữ nguyên sau khi cập nhật.
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-slate-300 hover:bg-slate-100 rounded-lg text-slate-700 font-semibold cursor-pointer text-xs"
            >
              Giữ nguyên snapshot
            </button>

            {diffs.length > 0 && (
              <button
                type="button"
                disabled={isAccepting}
                onClick={handleAccept}
                className="px-5 py-2 bg-[#C8102E] hover:bg-[#b00d27] text-white rounded-lg font-bold text-xs shadow-xs transition-colors cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{isAccepting ? 'Đang cập nhật...' : 'Accept update (Đồng ý cập nhật)'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
