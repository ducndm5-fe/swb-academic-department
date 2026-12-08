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
      <div className="bg-status-warning-bg border border-status-warning-border rounded-[var(--radius-lg)] p-4 md:p-5 no-print shadow-(--shadow-card) relative">
        <button
          type="button"
          onClick={onClose}
          className="absolute top-3 right-3 text-status-warning hover:bg-amber-100 p-1.5 rounded-[var(--radius-sm)] transition-colors cursor-pointer"
          title="Close"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex items-start gap-3.5 pr-8">
          <div className="p-2 bg-amber-100 text-status-warning rounded-[var(--radius-md)] shrink-0 mt-0.5">
            <AlertTriangle className="w-5 h-5" />
          </div>

          <div className="space-y-1.5">
            <h3 className="text-sm font-bold text-amber-950 uppercase tracking-wide flex items-center gap-2">
              <span>Cảnh báo: Chưa có Database thời khóa biểu</span>
              <span className="text-xs font-normal text-amber-800 lowercase">
                (No schedule database)
              </span>
            </h3>

            <p className="text-xs text-amber-950 font-semibold leading-relaxed">
              Không có database thời khóa biểu. Người dùng tự chịu trách nhiệm với số liệu biên bản báo cáo giờ dạy của giảng viên.
            </p>

            <p className="text-[11px] text-amber-900 italic leading-relaxed">
              No schedule database loaded. The user is solely responsible for the accuracy of this teaching hours report.
            </p>

            <div className="pt-1 text-xs text-amber-950">
              Tổng giờ chính thức trong file báo cáo:{' '}
              <strong className="font-mono tabular-nums font-bold">{comparison.totalReportOfficial}h</strong>
              {' '}· Bạn vẫn có thể xem, tinh chỉnh COD hours, ghi chú và in biên bản bình thường.
            </div>
          </div>
        </div>
      </div>
    );
  }

  const { rows, isAllMatch, totalReportOfficial, totalDbOfficial, totalDiff } = comparison;

  return (
    <div className="bg-surface border border-border-hairline rounded-[var(--radius-lg)] p-4 md:p-5 no-print shadow-(--shadow-card) relative space-y-4">
      <div className="flex items-center justify-between pb-3 border-b border-border-hairline">
        <div className="flex items-center gap-3">
          <div
            className={`p-2 rounded-[var(--radius-md)] border ${
              isAllMatch
                ? 'bg-status-completed-bg text-status-completed border-status-completed-border'
                : 'bg-status-failed-bg text-status-failed border-status-failed-border'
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
              <h3 className="text-sm font-bold text-ink-primary uppercase tracking-wide">
                Official Hours Comparison
              </h3>
              {isAllMatch ? (
                <span className="text-[11px] bg-status-completed-bg text-status-completed font-semibold px-2 py-0.5 rounded-[var(--radius-sm)] border border-status-completed-border inline-flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Matched
                </span>
              ) : (
                <span className="text-[11px] bg-status-failed-bg text-status-failed font-semibold px-2 py-0.5 rounded-[var(--radius-sm)] border border-status-failed-border inline-flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  Mismatch
                </span>
              )}
            </div>

            <p className="text-xs text-ink-muted mt-0.5">
              So khớp <strong>Official Hours</strong> giữa file báo cáo và Database thời khóa biểu theo cùng bộ lọc.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="text-ink-muted hover:text-ink-primary p-1.5 rounded-[var(--radius-md)] hover:bg-surface-subtle transition-colors cursor-pointer"
          title="Close"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="overflow-x-auto border border-border-hairline rounded-[var(--radius-md)]">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="bg-surface-subtle text-ink-secondary font-bold border-b border-border-hairline text-[11px] uppercase tracking-wider">
              <th className="py-2.5 px-3 text-center w-12">#</th>
              <th className="py-2.5 px-3 text-left">Lecturer</th>
              <th className="py-2.5 px-3 text-center w-28">ID</th>
              <th className="py-2.5 px-3 text-center w-32 bg-status-studying-bg text-brand-navy border-x border-border-hairline">
                Report
              </th>
              <th className="py-2.5 px-3 text-center w-32 bg-status-elective-bg text-status-elective border-r border-border-hairline">
                Database
              </th>
              <th className="py-2.5 px-3 text-center w-28">Diff</th>
              <th className="py-2.5 px-3 text-center w-32">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, idx) => {
              const isMatch = row.isMatch;
              return (
                <tr
                  key={row.localUser}
                  className={`border-b border-border-hairline transition-colors ${
                    isMatch
                      ? 'hover:bg-surface-subtle/60'
                      : 'bg-status-failed-bg/60 hover:bg-rose-100/50 font-semibold'
                  }`}
                >
                  <td className="py-2 px-3 text-center text-ink-muted font-mono tabular-nums">{idx + 1}</td>
                  <td className="py-2 px-3 font-semibold text-ink-primary">
                    {row.fullName}
                  </td>
                  <td className="py-2 px-3 text-center font-mono text-ink-secondary">
                    {row.localUser}
                  </td>
                  <td className="py-2 px-3 text-center font-bold font-mono tabular-nums text-brand-navy bg-status-studying-bg/40 border-x border-border-hairline">
                    {row.reportOfficial}h
                  </td>
                  <td className="py-2 px-3 text-center font-bold font-mono tabular-nums text-status-elective bg-status-elective-bg/40 border-r border-border-hairline">
                    {row.dbOfficial}h
                  </td>
                  <td
                    className={`py-2 px-3 text-center font-bold font-mono tabular-nums ${
                      row.diff === 0
                        ? 'text-ink-muted'
                        : row.diff > 0
                        ? 'text-status-failed'
                        : 'text-status-warning'
                    }`}
                  >
                    {row.diff === 0 ? '0' : row.diff > 0 ? `+${row.diff}h` : `${row.diff}h`}
                  </td>
                  <td className="py-2 px-3 text-center">
                    {isMatch ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-status-completed bg-status-completed-bg px-2 py-0.5 rounded-[var(--radius-sm)] border border-status-completed-border">
                        <CheckCircle2 className="w-3 h-3" />
                        Match
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-status-failed bg-status-failed-bg px-2 py-0.5 rounded-[var(--radius-sm)] border border-status-failed-border font-mono tabular-nums">
                        <AlertTriangle className="w-3 h-3" />
                        {Math.abs(row.diff)}h diff
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}

            <tr className="bg-surface-subtle font-bold border-t border-border-hairline text-ink-primary">
              <td colSpan={3} className="py-2.5 px-3 text-center uppercase text-[11px] tracking-wider">
                Total Official
              </td>
              <td className="py-2.5 px-3 text-center text-brand-navy font-bold font-mono tabular-nums text-xs bg-status-studying-bg/60 border-x border-border-hairline">
                {totalReportOfficial}h
              </td>
              <td className="py-2.5 px-3 text-center text-status-elective font-bold font-mono tabular-nums text-xs bg-status-elective-bg/60 border-r border-border-hairline">
                {totalDbOfficial}h
              </td>
              <td
                className={`py-2.5 px-3 text-center font-bold font-mono tabular-nums ${
                  totalDiff === 0
                    ? 'text-ink-muted'
                    : totalDiff > 0
                    ? 'text-status-failed'
                    : 'text-status-warning'
                }`}
              >
                {totalDiff === 0 ? '0' : totalDiff > 0 ? `+${totalDiff}h` : `${totalDiff}h`}
              </td>
              <td className="py-2.5 px-3 text-center">
                {isAllMatch ? (
                  <span className="text-xs font-bold text-status-completed">100% Match</span>
                ) : (
                  <span className="text-xs font-bold font-mono tabular-nums text-status-failed">{Math.abs(totalDiff)}h diff</span>
                )}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
};
