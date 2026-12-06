import React, { useMemo, useState } from 'react';
import {
  MatrixCellData,
  RescheduleCourseInfo,
  RescheduleRequest,
  RescheduleStudent,
  RoomDefinition,
  ScheduleSession,
  StudentConflictDetail,
} from '../../types/reschedule';
import { FIXED_SLOTS } from '../../utils/reschedule/constants';
import {
  buildRoomBySlotMatrix,
  resolveTargetStudents,
  RoomMatrixRow,
} from '../../utils/reschedule/rescheduleAlgorithm';
import { formatDateVN, getDayOfWeekVN } from '../../utils/reschedule/dateUtils';
import { AlertTriangle, Building2, Check, CheckCircle2, Info, Users, X } from 'lucide-react';
import { Button, SectionCard } from '../ui';

interface ConflictMatrixProps {
  request: RescheduleRequest;
  sessions: ScheduleSession[];
  students: RescheduleStudent[];
  courses: RescheduleCourseInfo[];
  rooms: RoomDefinition[];
  onSelectMatrixSlot?: (slotId: number, roomName: string) => void;
}

export const ConflictMatrix: React.FC<ConflictMatrixProps> = ({
  request,
  sessions,
  students,
  courses,
  rooms,
  onSelectMatrixSlot,
}) => {
  const [selectedCell, setSelectedCell] = useState<MatrixCellData | null>(null);
  const [roomFilter, setRoomFilter] = useState<'all' | 'standard' | 'functional'>('all');

  const roomRows = useMemo<RoomMatrixRow[]>(() => {
    if (!request.targetDate) return [];
    return buildRoomBySlotMatrix(
      request.targetDate,
      request,
      sessions,
      students,
      courses,
      rooms
    );
  }, [request, sessions, students, courses, rooms]);

  const targetStudents = useMemo(() => {
    return resolveTargetStudents(request, students, true);
  }, [request, students]);

  const filteredRows = useMemo(() => {
    if (roomFilter === 'standard') {
      return roomRows.filter((r) => r.room.category === 'standard');
    }
    if (roomFilter === 'functional') {
      return roomRows.filter((r) => r.room.category === 'functional');
    }
    return roomRows;
  }, [roomRows, roomFilter]);

  const standardCount = rooms.filter((r) => r.category === 'standard').length;
  const functionalCount = rooms.filter((r) => r.category === 'functional').length;

  return (
    <SectionCard padding="none">
      <div className="px-5 py-4 border-b border-border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            Ma trận {rooms.length} phòng × 10 slot / Room Availability Matrix
          </div>
          <h2 className="text-base font-bold text-ink-primary mt-0.5">
            {request.targetDate
              ? `Phân bổ ${rooms.length} phòng học & sinh viên ngày ${formatDateVN(request.targetDate)}`
              : 'Ma trận phòng học theo ngày'}
          </h2>
          <p className="text-xs text-ink-secondary mt-0.5">
            {request.targetDate
              ? `${getDayOfWeekVN(request.targetDate)} · Đối soát ${targetStudents.length} sinh viên ${
                  request.className ? `lớp ${request.className}` : ''
                }`
              : 'Vui lòng chọn ngày đề xuất mới ở tab Đề xuất đổi lịch.'}
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-surface-subtle border border-border-hairline rounded-[var(--radius-md)] self-start sm:self-auto shrink-0">
          <button
            type="button"
            onClick={() => setRoomFilter('all')}
            className={`px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
              roomFilter === 'all'
                ? 'bg-surface text-brand-navy shadow-(--shadow-card)'
                : 'text-ink-secondary hover:text-ink-primary'
            }`}
          >
            Tất cả ({rooms.length})
          </button>
          <button
            type="button"
            onClick={() => setRoomFilter('standard')}
            className={`px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
              roomFilter === 'standard'
                ? 'bg-surface text-brand-navy shadow-(--shadow-card)'
                : 'text-ink-secondary hover:text-ink-primary'
            }`}
          >
            Phòng chuẩn ({standardCount})
          </button>
          <button
            type="button"
            onClick={() => setRoomFilter('functional')}
            className={`px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
              roomFilter === 'functional'
                ? 'bg-surface text-brand-navy shadow-(--shadow-card)'
                : 'text-ink-secondary hover:text-ink-primary'
            }`}
          >
            Đa năng ({functionalCount})
          </button>
        </div>
      </div>

      {/* Legend Bar */}
      <div className="px-5 py-3 bg-surface-subtle border-b border-border-hairline flex flex-wrap items-center gap-y-2 gap-x-5 text-xs text-ink-secondary">
        <span className="font-semibold text-ink-primary">Chú thích:</span>
        <div className="flex items-center gap-1.5">
          <span className="w-3.5 h-3.5 rounded bg-emerald-600" />
          <span>Trống 100% (Chuẩn)</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-3.5 h-3.5 rounded bg-teal-600" />
          <span>Trống 100% (Đa năng)</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-3.5 h-3.5 rounded bg-amber-300 border border-amber-500" />
          <span>Phòng trống, SV trùng</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-3.5 h-3.5 rounded bg-rose-200 border border-rose-400" />
          <span>Phòng bận</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-3.5 h-3.5 rounded bg-purple-200 border border-purple-400" />
          <span>Trùng cả phòng &amp; SV</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-3.5 h-3.5 rounded ring-2 ring-brand-navy bg-blue-100" />
          <span>Ca gốc</span>
        </div>
      </div>

      {!request.targetDate ? (
        <div className="p-6">
          <div className="p-4 rounded-[var(--radius-md)] border border-status-studying-border bg-status-studying-bg/60 text-xs text-ink-primary flex items-start gap-2.5">
            <Info className="w-4 h-4 text-status-studying shrink-0 mt-0.5" />
            <div>
              <div className="font-bold text-status-studying">Chưa chọn ngày đề xuất</div>
              <p className="text-ink-secondary mt-0.5">
                Chọn lớp và ngày đề xuất mới ở màn hình Đề xuất đổi lịch để hiển thị ma trận phòng và slot.
              </p>
            </div>
          </div>
        </div>
      ) : (
        <div className="p-4 sm:p-5 overflow-x-auto relative">
          <table className="w-full border-separate border-spacing-0 text-xs table-fixed min-w-[1120px]">
            <colgroup>
              <col style={{ width: '190px' }} />
              {FIXED_SLOTS.map((slot) => (
                <col key={slot.id} style={{ width: 'calc((100% - 190px) / 10)' }} />
              ))}
            </colgroup>
            <thead>
              <tr>
                <th
                  rowSpan={2}
                  className="sticky left-0 top-0 z-30 bg-surface-subtle border-b-2 border-r-2 border-border-hairline p-3 text-left font-bold text-ink-primary align-bottom"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span>Phòng ({filteredRows.length})</span>
                    <span className="text-[11px] font-mono text-ink-muted font-normal">
                      Slots
                    </span>
                  </div>
                </th>
                <th
                  colSpan={4}
                  className="sticky top-0 z-20 bg-status-studying-bg text-brand-navy font-bold border-b border-r border-border-hairline py-1.5 px-2 text-center text-[11px]"
                >
                  Buổi Sáng (08:00 – 12:00)
                </th>
                <th
                  colSpan={4}
                  className="sticky top-0 z-20 bg-status-warning-bg text-status-warning font-bold border-b border-r border-border-hairline py-1.5 px-2 text-center text-[11px]"
                >
                  Buổi Chiều (13:00 – 17:00)
                </th>
                <th
                  colSpan={2}
                  className="sticky top-0 z-20 bg-status-elective-bg text-status-elective font-bold border-b border-border-hairline py-1.5 px-2 text-center text-[11px]"
                >
                  Buổi Tối (17:00 – 19:00)
                </th>
              </tr>

              <tr className="bg-surface-subtle text-ink-primary font-semibold">
                {FIXED_SLOTS.map((slot) => {
                  const isEndOfShift = slot.id === 4 || slot.id === 8 || slot.id === 10;
                  return (
                    <th
                      key={slot.id}
                      className={`sticky top-0 z-20 bg-surface-subtle border-b-2 border-border-hairline px-2 py-2 text-center whitespace-nowrap ${
                        isEndOfShift ? 'border-r-2 border-r-slate-300' : 'border-r border-r-border-hairline'
                      }`}
                    >
                      <div className="font-bold text-xs font-mono">{slot.name}</div>
                      <div className="text-[11px] font-mono text-ink-muted tabular-nums font-normal">
                        {slot.startTime}–{slot.endTime}
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>

            <tbody>
              {filteredRows.map((row) => {
                const isFunc = row.room.category === 'functional';
                return (
                  <tr key={row.room.name} className="group hover:bg-surface-subtle/50">
                    <td className="sticky left-0 z-20 bg-surface group-hover:bg-surface-subtle border-b border-r-2 border-border-hairline p-2.5 whitespace-nowrap">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-bold text-xs text-ink-primary">
                          {row.room.name}
                        </span>
                        <span
                          className={`text-[11px] font-medium ${
                            isFunc ? 'text-status-warning' : 'text-status-completed'
                          }`}
                        >
                          {isFunc ? 'Đa năng' : 'Chuẩn'}
                        </span>
                      </div>
                      <div className="text-[11px] text-ink-muted mt-0.5 font-mono tabular-nums">
                        {row.room.capacity || 35} chỗ
                      </div>
                    </td>

                    {row.slots.map((cell) => {
                      const status = cell.evaluation.status;
                      const isSelected =
                        selectedCell &&
                        selectedCell.slotId === cell.slotId &&
                        selectedCell.roomName === cell.roomName;

                      const isOrig = cell.evaluation.isCurrentSession;
                      const isEndOfShift = cell.slotId === 4 || cell.slotId === 8 || cell.slotId === 10;

                      let bgClass =
                        'bg-surface-subtle text-ink-secondary border border-border-hairline';
                      let label = 'Trống';

                      if (isOrig) {
                        bgClass =
                          'bg-blue-100 text-brand-navy ring-2 ring-brand-navy font-bold border border-blue-300';
                        label = 'Ca gốc';
                      } else if (status === 'PERFECT') {
                        bgClass =
                          'bg-emerald-600 hover:bg-emerald-700 text-white font-semibold border border-emerald-700';
                        label = 'Khả dụng';
                      } else if (status === 'USABLE_FUNCTIONAL') {
                        bgClass =
                          'bg-teal-600 hover:bg-teal-700 text-white font-semibold border border-teal-700';
                        label = 'Đa năng';
                      } else if (status === 'STUDENT_CONFLICT') {
                        bgClass =
                          'bg-status-warning-bg hover:bg-amber-100 text-status-warning border border-status-warning-border font-semibold';
                        label = `${cell.evaluation.studentConflicts.length} SV trùng`;
                      } else if (status === 'ROOM_CONFLICT') {
                        bgClass =
                          'bg-status-failed-bg hover:bg-rose-100 text-status-failed border border-status-failed-border font-semibold';
                        label = cell.evaluation.roomConflict?.conflictingSession.className || 'Có lớp';
                      } else if (status === 'BOTH_CONFLICT') {
                        bgClass =
                          'bg-status-elective-bg hover:bg-purple-100 text-status-elective border border-status-elective-border font-semibold';
                        label = 'Trùng 2 phía';
                      }

                      return (
                        <td
                          key={cell.slotId}
                          onClick={() => setSelectedCell(cell)}
                          className={`p-1.5 text-center cursor-pointer border-b border-border-hairline ${
                            isEndOfShift
                              ? 'border-r-2 border-r-slate-300'
                              : 'border-r border-r-border-hairline'
                          } ${isSelected ? 'ring-2 ring-ink-primary z-10' : ''}`}
                        >
                          <div
                            className={`w-full h-11 rounded-[var(--radius-sm)] flex flex-col items-center justify-center px-1 text-[11px] leading-tight transition-colors ${bgClass}`}
                          >
                            <span className="truncate max-w-[85px] font-mono">{label}</span>
                            {status === 'STUDENT_CONFLICT' && (
                              <span className="text-[11px] opacity-85">Phòng trống</span>
                            )}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Cell Detail Drawer */}
      {selectedCell && (
        <div className="p-5 bg-surface-subtle border-t border-border-hairline space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <div
                className={`w-10 h-10 rounded-[var(--radius-md)] flex items-center justify-center ${
                  selectedCell.evaluation.status === 'PERFECT'
                    ? 'bg-status-completed-bg text-status-completed'
                    : selectedCell.evaluation.status === 'STUDENT_CONFLICT'
                    ? 'bg-status-warning-bg text-status-warning'
                    : 'bg-status-failed-bg text-status-failed'
                }`}
              >
                {selectedCell.evaluation.status === 'PERFECT' ? (
                  <CheckCircle2 className="w-5 h-5" />
                ) : selectedCell.evaluation.status === 'STUDENT_CONFLICT' ? (
                  <Users className="w-5 h-5" />
                ) : (
                  <Building2 className="w-5 h-5" />
                )}
              </div>
              <div>
                <h3 className="text-[15px] font-bold text-ink-primary">
                  Chi tiết ô lịch: Phòng <span className="font-mono">{selectedCell.roomName}</span> · Slot{' '}
                  <span className="font-mono">{selectedCell.slotId}</span>
                </h3>
                <p className="text-xs text-ink-secondary">
                  Ngày {formatDateVN(request.targetDate)} ({getDayOfWeekVN(request.targetDate)}) ·{' '}
                  <span className="font-mono tabular-nums">
                    {FIXED_SLOTS.find((s) => s.id === selectedCell.slotId)?.timeRange}
                  </span>{' '}
                  · {selectedCell.roomCategory === 'standard' ? 'Phòng chuẩn' : 'Phòng đa năng'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setSelectedCell(null)}
              aria-label="Đóng chi tiết"
              className="p-1.5 text-ink-muted hover:text-ink-primary rounded-[var(--radius-sm)] hover:bg-surface cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {selectedCell.evaluation.capacityWarning && (
            <div className="p-3 rounded-[var(--radius-md)] border border-status-warning-border bg-status-warning-bg text-xs text-ink-primary flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-status-warning shrink-0 mt-0.5" />
              <div>
                <span className="font-bold text-status-warning">Cảnh báo sức chứa phòng: </span>
                <span className="text-ink-secondary">{selectedCell.evaluation.capacityWarning}</span>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="p-4 bg-surface rounded-[var(--radius-md)] border border-border-hairline space-y-2">
              <div className="flex items-center justify-between font-bold">
                <span className="text-ink-primary">
                  Trạng thái phòng {selectedCell.roomName}
                </span>
                <span
                  className={
                    selectedCell.evaluation.roomConflict
                      ? 'text-status-failed'
                      : 'text-status-completed'
                  }
                >
                  {selectedCell.evaluation.roomConflict ? 'Đã có lớp sử dụng' : 'Phòng trống'}
                </span>
              </div>
              {selectedCell.evaluation.roomConflict ? (
                <div className="p-3 bg-status-failed-bg rounded-[var(--radius-sm)] border border-status-failed-border space-y-1 text-ink-primary">
                  <div className="font-bold">
                    {selectedCell.evaluation.roomConflict.conflictingSession.className} ·{' '}
                    <span className="font-mono">
                      {selectedCell.evaluation.roomConflict.conflictingSession.courseCode}
                    </span>
                  </div>
                  <div className="text-ink-secondary">
                    {selectedCell.evaluation.roomConflict.conflictingSession.courseName}
                  </div>
                  <div className="text-ink-secondary">
                    GV: {selectedCell.evaluation.roomConflict.conflictingSession.lecturer || 'Chưa phân công'}
                  </div>
                </div>
              ) : (
                <p className="text-ink-secondary">
                  Phòng trống trong slot này.
                </p>
              )}
            </div>

            <div className="p-4 bg-surface rounded-[var(--radius-md)] border border-border-hairline space-y-2">
              <div className="flex items-center justify-between font-bold">
                <span className="text-ink-primary">
                  Trạng thái sinh viên ({targetStudents.length} SV)
                </span>
                <span
                  className={
                    selectedCell.evaluation.studentConflicts.length > 0
                      ? 'text-status-warning'
                      : 'text-status-completed'
                  }
                >
                  {selectedCell.evaluation.studentConflicts.length > 0
                    ? `${selectedCell.evaluation.studentConflicts.length} SV trùng lịch`
                    : '100% SV rảnh'}
                </span>
              </div>
              {selectedCell.evaluation.studentConflicts.length > 0 ? (
                <div className="max-h-36 overflow-y-auto space-y-1.5">
                  {selectedCell.evaluation.studentConflicts.map(
                    (sc: StudentConflictDetail, i: number) => (
                      <div
                        key={i}
                        className="p-2 bg-status-warning-bg rounded-[var(--radius-sm)] border border-status-warning-border text-xs flex items-center justify-between gap-2"
                      >
                        <div className="truncate">
                          <strong className="font-mono mr-1.5">{sc.studentId}</strong>
                          <span>{sc.fullName}</span>
                        </div>
                        <span className="font-mono text-[11px] text-status-warning shrink-0">
                          {sc.conflictingSession.className}
                        </span>
                      </div>
                    )
                  )}
                </div>
              ) : (
                <p className="text-ink-secondary">
                  Không có sinh viên nào bị trùng lịch trong khung giờ này.
                </p>
              )}
            </div>
          </div>

          {onSelectMatrixSlot &&
            (selectedCell.evaluation.status === 'PERFECT' ||
              selectedCell.evaluation.status === 'USABLE_FUNCTIONAL') && (
              <div className="flex justify-end">
                <Button
                  variant="navy"
                  size="md"
                  onClick={() => {
                    onSelectMatrixSlot(selectedCell.slotId, selectedCell.roomName);
                    setSelectedCell(null);
                  }}
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Chọn phòng &amp; slot này vào đề xuất</span>
                </Button>
              </div>
            )}
        </div>
      )}
    </SectionCard>
  );
};
