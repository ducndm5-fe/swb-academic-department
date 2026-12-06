import React, { useState } from 'react';
import {
  CandidateSlotEvaluation,
  RescheduleRequest,
  StudentEnrollmentDiagnostics,
} from '../../types/reschedule';
import { formatDateVN, formatShiftLabelVN } from '../../utils/reschedule/dateUtils';
import {
  AlertTriangle,
  Building,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Info,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { Button, SectionCard } from '../ui';

interface SmartSuggestionsProps {
  candidates: CandidateSlotEvaluation[];
  request: RescheduleRequest;
  totalStudentsChecked: number;
  studentDiagnostics: StudentEnrollmentDiagnostics;
  roomCount: number;
  onSelectAndCompose: (candidate: CandidateSlotEvaluation) => void;
  onApplyChange: (candidate: CandidateSlotEvaluation) => void;
  selectedCandidate: CandidateSlotEvaluation | null;
  onViewMatrix: () => void;
}

export const SmartSuggestions: React.FC<SmartSuggestionsProps> = ({
  candidates,
  request,
  totalStudentsChecked,
  studentDiagnostics,
  roomCount,
  onSelectAndCompose,
  onApplyChange,
  selectedCandidate,
  onViewMatrix,
}) => {
  const [filterMode, setFilterMode] = useState<'available_only' | 'standard_only' | 'all'>(
    'available_only'
  );

  const filteredCandidates = candidates.filter((c) => {
    if (filterMode === 'standard_only') {
      return (
        (c.status === 'PERFECT' || c.status === 'USABLE_FUNCTIONAL') &&
        c.roomCategory === 'standard'
      );
    }
    if (filterMode === 'available_only') {
      return c.status === 'PERFECT' || c.status === 'USABLE_FUNCTIONAL';
    }
    return true;
  });

  const availableCount = candidates.filter(
    (c) => c.status === 'PERFECT' || c.status === 'USABLE_FUNCTIONAL'
  ).length;
  const perfectCount = candidates.filter((c) => c.status === 'PERFECT').length;

  return (
    <SectionCard padding="none">
      <div className="px-5 py-4 border-b border-border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            Bước 2 · Kiểm tra xung đột &amp; đề xuất / Conflict Resolution Engine
          </div>
          <h2 className="text-base font-bold text-ink-primary mt-0.5">
            Gợi ý ca học khả dụng
          </h2>
          <p className="text-xs text-ink-secondary mt-0.5">
            {request.targetDate
              ? `Tìm thấy ${availableCount} phương án khả dụng cho ngày ${formatDateVN(
                  request.targetDate
                )} (${totalStudentsChecked} sinh viên được đối soát).`
              : 'Chọn lớp và ngày đề xuất để xem các phương án khả dụng.'}
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-surface-subtle border border-border-hairline rounded-[var(--radius-md)] self-start sm:self-auto shrink-0">
          <button
            type="button"
            onClick={() => setFilterMode('available_only')}
            className={`px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              filterMode === 'available_only'
                ? 'bg-surface text-brand-navy shadow-(--shadow-card)'
                : 'text-ink-secondary hover:text-ink-primary'
            }`}
          >
            Khả dụng ({availableCount})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('standard_only')}
            className={`px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              filterMode === 'standard_only'
                ? 'bg-surface text-brand-navy shadow-(--shadow-card)'
                : 'text-ink-secondary hover:text-ink-primary'
            }`}
          >
            Phòng chuẩn ({perfectCount})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('all')}
            className={`px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              filterMode === 'all'
                ? 'bg-surface text-brand-navy shadow-(--shadow-card)'
                : 'text-ink-secondary hover:text-ink-primary'
            }`}
          >
            Tất cả ({candidates.length})
          </button>
        </div>
      </div>

      {/* Metric Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 border-b border-border-hairline bg-surface-subtle/50 divide-y sm:divide-y-0 sm:divide-x divide-border-hairline">
        <div className="px-5 py-3.5 flex items-center gap-3">
          <div className="w-8 h-8 rounded-[var(--radius-md)] bg-status-completed-bg text-status-completed flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] text-ink-muted font-medium">
              Sinh viên đối soát
            </div>
            <div className="text-[13px] font-bold text-ink-primary truncate">
              <span className="font-mono tabular-nums">{totalStudentsChecked}</span> SV{' '}
              {request.className ? `lớp ${request.className}` : ''}
            </div>
          </div>
        </div>

        <div className="px-5 py-3.5 flex items-center gap-3">
          <div className="w-8 h-8 rounded-[var(--radius-md)] bg-status-studying-bg text-brand-navy flex items-center justify-center shrink-0">
            <Building className="w-4 h-4" />
          </div>
          <div>
            <div className="text-[11px] text-ink-muted font-medium">
              Không gian phòng học
            </div>
            <div className="text-[13px] font-bold text-ink-primary">
              <span className="font-mono tabular-nums">{roomCount}</span> phòng khả dụng từ dữ liệu
            </div>
          </div>
        </div>

        <div className="px-5 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-[var(--radius-md)] bg-brand-red-light text-brand-red flex items-center justify-center shrink-0">
              <Clock className="w-4 h-4" />
            </div>
            <div>
              <div className="text-[11px] text-ink-muted font-medium">
                Độ dài ca tìm kiếm
              </div>
              <div className="text-[13px] font-bold text-ink-primary font-mono tabular-nums">
                {request.slotDuration} slots liền
              </div>
            </div>
          </div>
          <Button variant="ghost" size="sm" onClick={onViewMatrix} className="whitespace-nowrap">
            Mở ma trận →
          </Button>
        </div>
      </div>

      {/* Diagnostics Notices */}
      {(studentDiagnostics.inactiveExcludedCount > 0 ||
        studentDiagnostics.missingClassNameCount > 0) && (
        <div className="px-5 pt-4 space-y-2">
          {studentDiagnostics.inactiveExcludedCount > 0 && (
            <div className="p-3 rounded-[var(--radius-md)] border border-status-studying-border bg-status-studying-bg/60 text-xs text-ink-primary flex items-start gap-2">
              <Info className="w-4 h-4 text-status-studying shrink-0 mt-0.5" />
              <div>
                <span className="font-bold text-status-studying">Lọc sinh viên không còn học: </span>
                Đã loại trừ{' '}
                <strong className="font-mono tabular-nums">
                  {studentDiagnostics.inactiveExcludedCount}
                </strong>{' '}
                lượt sinh viên có trạng thái đã rút / bảo lưu / nghỉ học khỏi kiểm tra xung đột.
              </div>
            </div>
          )}
          {studentDiagnostics.missingClassNameCount > 0 && (
            <div className="p-3 rounded-[var(--radius-md)] border border-status-warning-border bg-status-warning-bg text-xs text-ink-primary flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-status-warning shrink-0 mt-0.5" />
              <div>
                <span className="font-bold text-status-warning">Sinh viên thiếu tên lớp: </span>
                Có{' '}
                <strong className="font-mono tabular-nums">
                  {studentDiagnostics.missingClassNameCount}
                </strong>{' '}
                sinh viên trong <code className="font-mono">std_list</code> không có{' '}
                <code className="font-mono">class</code> nên không thể gán vào lớp khi kiểm tra trùng lịch.
              </div>
            </div>
          )}
        </div>
      )}

      {/* Candidate Cards */}
      <div className="p-5">
        {filteredCandidates.length === 0 ? (
          <div className="p-8 text-center bg-surface-subtle rounded-[var(--radius-lg)] border border-dashed border-border-hairline space-y-3">
            <div className="w-11 h-11 rounded-[var(--radius-md)] bg-status-warning-bg text-status-warning mx-auto flex items-center justify-center">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <h3 className="text-[15px] font-bold text-ink-primary">
              Không có phương án trống 100% theo bộ lọc hiện tại
            </h3>
            <p className="text-[13px] text-ink-secondary max-w-lg mx-auto leading-relaxed">
              Vào ngày {formatDateVN(request.targetDate)}, các phòng đều có lớp hoặc sinh viên vướng lịch theo tiêu chí đã chọn.
            </p>
            <div className="flex items-center justify-center gap-2.5 pt-1 flex-wrap">
              <Button variant="outline" size="md" onClick={() => setFilterMode('all')}>
                Xem tất cả kết quả ({candidates.length})
              </Button>
              <Button variant="navy" size="md" onClick={onViewMatrix}>
                Xem ma trận {roomCount} phòng × 10 slot
              </Button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredCandidates.map((candidate, idx) => {
              const isSelected =
                selectedCandidate &&
                selectedCandidate.date === candidate.date &&
                selectedCandidate.room === candidate.room &&
                selectedCandidate.slotLabel === candidate.slotLabel;

              const isPerfect = candidate.status === 'PERFECT';
              const isFunctional = candidate.status === 'USABLE_FUNCTIONAL';
              const hasConflict = !isPerfect && !isFunctional;

              return (
                <div
                  key={`${candidate.room}-${candidate.slotLabel}-${idx}`}
                  className={`p-4 rounded-[var(--radius-lg)] border flex flex-col justify-between gap-3 transition-colors ${
                    isSelected
                      ? 'border-brand-navy ring-2 ring-brand-navy/15 bg-status-studying-bg/40'
                      : isPerfect
                      ? 'border-status-completed-border bg-surface'
                      : isFunctional
                      ? 'border-status-warning-border bg-status-warning-bg/30'
                      : 'border-status-failed-border bg-status-failed-bg/25'
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                      {isPerfect && (
                        <span className="text-status-completed flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Khả dụng 100% · Phòng chuẩn
                        </span>
                      )}
                      {isFunctional && (
                        <span className="text-status-warning flex items-center gap-1">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          Khả dụng · Phòng đa năng
                        </span>
                      )}
                      {hasConflict && (
                        <span className="text-status-failed flex items-center gap-1">
                          <XCircle className="w-3.5 h-3.5" />
                          Có xung đột lịch
                        </span>
                      )}

                      {candidate.crossesShift && (
                        <span className="text-status-warning font-semibold">
                          · Vượt ca
                        </span>
                      )}
                    </div>

                    <div>
                      <div className="text-[15px] font-bold text-ink-primary font-mono tabular-nums">
                        {candidate.slotLabel}
                      </div>
                      <div className="text-xs text-ink-secondary mt-0.5 flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-bold text-brand-navy">
                          {candidate.room}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{formatShiftLabelVN(candidate.shift)}</span>
                        {candidate.roomCapacity && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">{candidate.roomCapacity} chỗ</span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="pt-2 border-t border-border-hairline text-xs space-y-1">
                      {candidate.reasons.map((r, i) => (
                        <div
                          key={i}
                          className={
                            r.includes('bị trùng') || r.includes('Phòng bận')
                              ? 'text-status-failed'
                              : r.includes('Lưu ý') || r.includes('Vượt ca') || r.includes('Cảnh báo')
                              ? 'text-status-warning'
                              : 'text-status-completed'
                          }
                        >
                          · {r}
                        </div>
                      ))}
                    </div>
                  </div>

                  {!hasConflict ? (
                    <div className="flex items-center gap-2 pt-2 border-t border-border-hairline">
                      <Button
                        variant={isSelected ? 'secondary' : 'navy'}
                        size="sm"
                        className="flex-1 whitespace-nowrap"
                        onClick={() => onApplyChange(candidate)}
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>{isSelected ? 'Đã áp dụng' : 'Áp dụng thay đổi'}</span>
                      </Button>
                      <Button
                        variant="primary"
                        size="sm"
                        className="whitespace-nowrap"
                        onClick={() => onSelectAndCompose(candidate)}
                      >
                        <span>Soạn Email</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  ) : (
                    <div className="pt-2 border-t border-border-hairline text-[11px] font-semibold text-status-failed">
                      Không thể chọn do trùng lịch
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </SectionCard>
  );
};
