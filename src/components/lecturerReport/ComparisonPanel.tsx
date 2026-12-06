/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  X,
} from 'lucide-react';
import { ComparisonResult } from '../../types/lecturerReport';

interface ComparisonPanelProps {
  comparison: ComparisonResult | null;
  onClose: () => void;
}

export const ComparisonPanel: React.FC<ComparisonPanelProps> = ({
  comparison,
  onClose,
}) => {
  if (!comparison) return null;

  if (!comparison.hasDatabase) {
    return (
      <div className="bg-amber-50 border-2 border-amber-300 rounded-xl p-4 md:p-5 no-print shadow-sm relative">
        <button
          type="button"
          onClick={onClose}
          className="absolute top-3 right-3 text-amber-700 hover:text-amber-900 p-1 rounded-md hover:bg-amber-100 transition-colors cursor-pointer"
          title="Đóng thông báo"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex items-start gap-3.5 pr-8">
          <div className="p-2 bg-amber-200 text-amber-900 rounded-lg shrink-0 mt-0.5">
            <AlertTriangle className="w-5 h-5" />
          </div>

          <div className="space-y-1.5">
            <h3 className="text-sm font-bold text-amber-950 uppercase tracking-wide flex items-center gap-2">
              <span>Cảnh báo: Chưa có Database thời khóa biểu</span>
              <span className="text-xs font-normal text-amber-800 lowercase">
                (No schedule database)
              </span>
            </h3>

            <p className="text-xs text-amber-900 font-semibold leading-relaxed">
              Không có database thời khóa biểu. Người dùng tự chịu trách nhiệm với số liệu biên bản báo cáo giờ dạy của giảng viên.
            </p>

            <p className="text-[11px] text-amber-800/90 italic leading-relaxed">
              No schedule database loaded. The user is solely responsible for the accuracy of this teaching hours report.
            </p>

            <div className="pt-1 text-xs text-amber-900">
              Tổng giờ chính thức trong file báo cáo:{' '}
              <strong className="text-amber-950 font-bold">{comparison.totalReportOfficial} giờ</strong>
              {' '}• Bạn vẫn có thể xem, tinh chỉnh COD hours, ghi chú và in biên bản bình thường.
            </div>
          </div>
        </div>
      </div>
    );
  }

  const { rows, isAllMatch, totalReportOfficial, totalDbOfficial, totalDiff } = comparison;

  return (
    <div className="bg-white border-2 border-slate-300 rounded-xl p-4 md:p-6 no-print shadow-md relative space-y-4">
      <div className="flex items-center justify-between pb-3 border-b border-slate-100">
        <div className="flex items-center gap-3">
          <div
            className={`p-2 rounded-lg ${
              isAllMatch
                ? 'bg-emerald-100 text-emerald-800'
                : 'bg-rose-100 text-rose-800'
            }`}
          >
            {isAllMatch ? (
              <CheckCircle2 className="w-5 h-5" />
            ) : (
              <AlertTriangle className="w-5 h-5" />
            )}
          </div>

          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wide">
                Bảng so sánh Báo cáo &amp; Database (Official Hours Comparison)
              </h3>
              {isAllMatch ? (
                <span className="text-xs bg-emerald-100 text-emerald-800 font-bold px-2 py-0.5 rounded-full border border-emerald-300 flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Official hours match database
                </span>
              ) : (
                <span className="text-xs bg-rose-100 text-rose-800 font-bold px-2 py-0.5 rounded-full border border-rose-300 flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  Phát hiện chênh lệch (Mismatch)
                </span>
              )}
            </div>

            <p className="text-xs text-slate-500 mt-0.5">
              Hệ thống tự động so khớp <strong>Giờ dạy chính thức (Official Hours)</strong> giữa file báo cáo và Database thời khóa biểu theo cùng bộ lọc.
              <span className="italic text-slate-400 ml-1">
                (Cột COD hours được người dùng quyết định linh hoạt nên không so sánh).
              </span>
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="text-slate-400 hover:text-slate-700 p-1.5 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
          title="Đóng bảng so sánh"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="overflow-x-auto border border-slate-200 rounded-lg">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="bg-slate-100 text-slate-800 font-bold border-b border-slate-200">
              <th className="py-2 px-3 text-center w-12">STT</th>
              <th className="py-2 px-3 text-left">Giảng viên / Lecturer</th>
              <th className="py-2 px-3 text-center w-28">Mã GV / ID</th>
              <th className="py-2 px-3 text-center w-32 bg-blue-50/60 text-blue-900 border-x border-slate-200">
                Báo cáo (Report)
              </th>
              <th className="py-2 px-3 text-center w-32 bg-purple-50/60 text-purple-900 border-r border-slate-200">
                Database (TKB)
              </th>
              <th className="py-2 px-3 text-center w-28">Chênh lệch</th>
              <th className="py-2 px-3 text-center w-32">Trạng thái</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, idx) => {
              const isMatch = row.isMatch;
              return (
                <tr
                  key={row.localUser}
                  className={`border-b border-slate-200 transition-colors ${
                    isMatch
                      ? 'hover:bg-slate-50'
                      : 'bg-rose-50/70 hover:bg-rose-100/60 font-semibold'
                  }`}
                >
                  <td className="py-2 px-3 text-center text-slate-600">{idx + 1}</td>
                  <td className="py-2 px-3 font-semibold text-slate-900">
                    {row.fullName}
                  </td>
                  <td className="py-2 px-3 text-center font-mono text-slate-700">
                    {row.localUser}
                  </td>
                  <td className="py-2 px-3 text-center font-bold text-blue-900 bg-blue-50/30 border-x border-slate-200">
                    {row.reportOfficial}h
                  </td>
                  <td className="py-2 px-3 text-center font-bold text-purple-900 bg-purple-50/30 border-r border-slate-200">
                    {row.dbOfficial}h
                  </td>
                  <td
                    className={`py-2 px-3 text-center font-bold font-mono ${
                      row.diff === 0
                        ? 'text-slate-400'
                        : row.diff > 0
                        ? 'text-rose-600'
                        : 'text-amber-600'
                    }`}
                  >
                    {row.diff === 0 ? '0' : row.diff > 0 ? `+${row.diff}h` : `${row.diff}h`}
                  </td>
                  <td className="py-2 px-3 text-center">
                    {isMatch ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                        <CheckCircle2 className="w-3 h-3" />
                        Khớp
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-700 bg-rose-100 px-2 py-0.5 rounded-full border border-rose-300">
                        <AlertTriangle className="w-3 h-3" />
                        Lệch {Math.abs(row.diff)}h
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}

            <tr className="bg-slate-100 font-bold border-t-2 border-slate-300 text-slate-900">
              <td colSpan={3} className="py-2.5 px-3 text-center uppercase">
                TỔNG CỘNG CHÍNH THỨC / TOTAL OFFICIAL
              </td>
              <td className="py-2.5 px-3 text-center text-blue-950 font-bold text-xs bg-blue-100/40 border-x border-slate-200">
                {totalReportOfficial}h
              </td>
              <td className="py-2.5 px-3 text-center text-purple-950 font-bold text-xs bg-purple-100/40 border-r border-slate-200">
                {totalDbOfficial}h
              </td>
              <td
                className={`py-2.5 px-3 text-center font-bold font-mono ${
                  totalDiff === 0
                    ? 'text-slate-500'
                    : totalDiff > 0
                    ? 'text-rose-700'
                    : 'text-amber-700'
                }`}
              >
                {totalDiff === 0 ? '0' : totalDiff > 0 ? `+${totalDiff}h` : `${totalDiff}h`}
              </td>
              <td className="py-2.5 px-3 text-center">
                {isAllMatch ? (
                  <span className="text-xs font-bold text-emerald-700">Khớp 100%</span>
                ) : (
                  <span className="text-xs font-bold text-rose-700">Lệch tổng {Math.abs(totalDiff)}h</span>
                )}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
};
