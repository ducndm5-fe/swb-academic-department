import React, { useMemo, useState } from 'react';
import {
  LecturerInfo,
  RescheduleRequest,
  RescheduleStudent,
  RoomDefinition,
  ScheduleSession,
  ShiftPreference,
} from '../../types/reschedule';
import {
  addDaysLocal,
  formatDateVN,
  formatSlotsLabel,
  getDayOfWeekVN,
  normalizeIdentifier,
} from '../../utils/reschedule/dateUtils';
import { resolveTargetStudents } from '../../utils/reschedule/rescheduleAlgorithm';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  User,
  Users,
} from 'lucide-react';
import { Button, SectionCard } from '../ui';

interface DaySessionGroup {
  date: string;
  slotIds: number[];
  room: string;
  lecturer: string;
  courseCode: string;
  courseName: string;
  sessions: ScheduleSession[];
  label: string;
}

interface RescheduleRequestFormProps {
  request: RescheduleRequest;
  setRequest: React.Dispatch<React.SetStateAction<RescheduleRequest>>;
  sessions: ScheduleSession[];
  students: RescheduleStudent[];
  lecturers: LecturerInfo[];
  availableClasses: string[];
  rooms: RoomDefinition[];
  isSyncing?: boolean;
}

export const RescheduleRequestForm: React.FC<RescheduleRequestFormProps> = ({
  request,
  setRequest,
  sessions,
  students,
  lecturers,
  availableClasses,
  rooms,
  isSyncing = false,
}) => {
  const [durationCapWarning, setDurationCapWarning] = useState<string | null>(null);

  const classSessions = useMemo(() => {
    const normTarget = normalizeIdentifier(request.className);
    if (!normTarget) return [];
    return sessions.filter((s) => normalizeIdentifier(s.className) === normTarget);
  }, [sessions, request.className]);

  const classStudents = useMemo(() => {
    const normTarget = normalizeIdentifier(request.className);
    if (!normTarget) return [];
    return resolveTargetStudents({ ...request, targetType: 'class', selectedStudentIds: [] }, students, true);
  }, [students, request]);

  const daySessionGroups = useMemo<DaySessionGroup[]>(() => {
    const groupsMap = new Map<string, ScheduleSession[]>();
    classSessions.forEach((s) => {
      if (!s.date) return;
      if (!groupsMap.has(s.date)) {
        groupsMap.set(s.date, []);
      }
      groupsMap.get(s.date)!.push(s);
    });

    const list: DaySessionGroup[] = [];
    groupsMap.forEach((daySessions, date) => {
      const combinedSlotIds = Array.from(
        new Set(daySessions.flatMap((s) => s.slotIds))
      ).sort((a, b) => a - b);

      const uniqueRooms = Array.from(
        new Set(daySessions.map((s) => s.room.trim()).filter(Boolean))
      );
      const roomStr = uniqueRooms.join(', ');
      const lecturer = daySessions[0]?.lecturer || '';
      const courseCode = daySessions[0]?.courseCode || request.courseCode;
      const courseName = daySessions[0]?.courseName || request.courseName;
      const sessionTitles = daySessions
        .map((s) => s.sessionTitle)
        .filter(Boolean)
        .join(' + ');

      const slotPart =
        combinedSlotIds.length > 0
          ? `${combinedSlotIds.length} slot (${formatSlotsLabel(combinedSlotIds)})`
          : 'Chưa chốt slot';
      const roomPart = roomStr ? `Phòng ${roomStr}` : 'Chưa chốt phòng';

      list.push({
        date,
        slotIds: combinedSlotIds,
        room: roomStr,
        lecturer,
        courseCode,
        courseName,
        sessions: daySessions,
        label: `Ngày ${formatDateVN(date)} (${getDayOfWeekVN(date)}) · ${slotPart} · ${roomPart}${
          sessionTitles ? ` · ${sessionTitles}` : ''
        }`,
      });
    });

    return list.sort((a, b) => a.date.localeCompare(b.date));
  }, [classSessions, request.courseCode, request.courseName]);

  const standardRooms = useMemo(
    () => rooms.filter((r) => r.category === 'standard'),
    [rooms]
  );
  const functionalRooms = useMemo(
    () => rooms.filter((r) => r.category === 'functional'),
    [rooms]
  );

  const handleClassChange = (newClass: string) => {
    const normClass = normalizeIdentifier(newClass);
    const matchingSessions = sessions.filter(
      (s) => normalizeIdentifier(s.className) === normClass
    );
    const groupsMap = new Map<string, ScheduleSession[]>();
    matchingSessions.forEach((s) => {
      if (!s.date) return;
      if (!groupsMap.has(s.date)) groupsMap.set(s.date, []);
      groupsMap.get(s.date)!.push(s);
    });

    const firstDate = Array.from(groupsMap.keys()).sort()[0] || '';
    const firstDaySessions = firstDate ? groupsMap.get(firstDate)! : [];
    const combinedSlotIds =
      firstDaySessions.length > 0
        ? Array.from(new Set(firstDaySessions.flatMap((s) => s.slotIds))).sort((a, b) => a - b)
        : [];

    const rawDuration = combinedSlotIds.length;
    if (rawDuration > 4) {
      setDurationCapWarning(
        `Ngày ${formatDateVN(firstDate)} có ${rawDuration} slot; hệ thống tự động giới hạn tối đa 4 slots liền khi tìm phòng.`
      );
    } else {
      setDurationCapWarning(null);
    }

    const clampedDuration = rawDuration > 0 ? Math.min(rawDuration, 4) : 2;
    const firstSession = firstDaySessions[0];
    const suggestedTarget = firstDate ? addDaysLocal(firstDate, 1) : '';

    setRequest((prev) => ({
      ...prev,
      className: newClass,
      selectedStudentIds: [],
      courseCode: firstSession ? firstSession.courseCode : '',
      courseName: firstSession ? firstSession.courseName : '',
      originalDate: firstDate,
      originalSlotIds: combinedSlotIds,
      slotDuration: clampedDuration,
      originalRoom: firstSession ? firstSession.room : '',
      originalSessionId: firstSession ? firstSession.id : undefined,
      targetDate: suggestedTarget || prev.targetDate,
      lecturerName: firstSession ? firstSession.lecturer : '',
      newLecturerName: firstSession ? firstSession.lecturer : '',
      requestedBy: (firstSession ? firstSession.lecturer : '') || prev.requestedBy,
    }));
  };

  const handleSelectDayGroup = (selectedDate: string) => {
    const group = daySessionGroups.find((g) => g.date === selectedDate);
    if (!group) return;

    const rawDuration = group.slotIds.length;
    if (rawDuration > 4) {
      setDurationCapWarning(
        `Ngày ${formatDateVN(group.date)} có ${rawDuration} slot; hệ thống tự động giới hạn tối đa 4 slots liền.`
      );
    } else {
      setDurationCapWarning(null);
    }

    const clampedDuration = rawDuration > 0 ? Math.min(rawDuration, 4) : 2;

    setRequest((prev) => ({
      ...prev,
      originalDate: group.date,
      originalSlotIds: group.slotIds,
      slotDuration: clampedDuration,
      originalRoom: group.room,
      originalSessionId: group.sessions[0]?.id,
      courseCode: group.courseCode,
      courseName: group.courseName,
      lecturerName: group.lecturer || '',
      newLecturerName: group.lecturer || '',
      requestedBy: group.lecturer || prev.requestedBy,
    }));
  };

  const handleToggleStudent = (studentId: string) => {
    setRequest((prev) => {
      const exists = prev.selectedStudentIds.includes(studentId);
      const next = exists
        ? prev.selectedStudentIds.filter((id) => id !== studentId)
        : [...prev.selectedStudentIds, studentId];
      return { ...prev, selectedStudentIds: next };
    });
  };

  const handleQuickDateJump = (daysToAdd: number) => {
    const baseStr = request.targetDate || request.originalDate;
    if (!baseStr) return;
    const nextStr = addDaysLocal(baseStr, daysToAdd);
    if (nextStr) {
      setRequest((prev) => ({ ...prev, targetDate: nextStr }));
    }
  };

  const eveningCapacityConflict =
    request.shiftPreference === 'evening' && request.slotDuration >= 3;

  return (
    <SectionCard padding="none">
      <div className="px-5 py-4 border-b border-border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            Bước 1 · Thiết lập yêu cầu / Reschedule Request
          </div>
          <h2 className="text-base font-bold text-ink-primary mt-0.5">
            Thiết lập yêu cầu đổi lịch học
          </h2>
          <p className="text-xs text-ink-secondary mt-0.5">
            Chọn lớp và ngày học gốc từ dữ liệu dùng chung, xác định đối tượng sinh viên và ràng buộc tìm slot mới.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-surface-subtle border border-border-hairline rounded-[var(--radius-md)] self-start sm:self-auto shrink-0">
          <button
            type="button"
            onClick={() => setRequest((prev) => ({ ...prev, targetType: 'class' }))}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              request.targetType === 'class'
                ? 'bg-brand-red text-white shadow-(--shadow-card)'
                : 'text-ink-secondary hover:text-ink-primary'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Đổi cả lớp ({classStudents.length} SV)</span>
          </button>
          <button
            type="button"
            onClick={() =>
              setRequest((prev) => ({ ...prev, targetType: 'individual_students' }))
            }
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              request.targetType === 'individual_students'
                ? 'bg-brand-red text-white shadow-(--shadow-card)'
                : 'text-ink-secondary hover:text-ink-primary'
            }`}
          >
            <User className="w-3.5 h-3.5" />
            <span>Sinh viên lẻ</span>
          </button>
        </div>
      </div>

      <div className="p-5 space-y-5">
        {availableClasses.length === 0 ? (
          <div className="p-4 rounded-[var(--radius-md)] border border-status-warning-border bg-status-warning-bg text-xs text-ink-primary flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-status-warning shrink-0 mt-0.5" />
            <div>
              <div className="font-bold text-status-warning">
                {isSyncing ? 'Đang tải dữ liệu lịch học...' : 'Chưa có dữ liệu lịch học cho học kỳ này'}
              </div>
              <p className="text-ink-secondary mt-0.5">
                {isSyncing
                  ? 'Hệ thống đang đồng bộ bảng sched_list, std_list và course_list từ Supabase.'
                  : 'Vui lòng chọn học kỳ khác hoặc bấm Đồng bộ lịch ở thanh công cụ phía trên.'}
              </p>
            </div>
          </div>
        ) : (
          <>
            {/* Row 1: Class & Original Session */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <label
                  htmlFor="req-class-select"
                  className="block text-xs font-semibold text-ink-primary mb-1.5"
                >
                  Lớp học cần đổi / Class <span className="text-brand-red">*</span>
                </label>
                <select
                  id="req-class-select"
                  value={request.className}
                  onChange={(e) => handleClassChange(e.target.value)}
                  className="w-full px-3 py-2 text-[13px] border border-border-hairline rounded-[var(--radius-md)] focus:ring-2 focus:ring-brand-navy/30 focus:border-brand-navy outline-none font-semibold text-ink-primary bg-surface"
                >
                  <option value="">-- Chọn lớp --</option>
                  {availableClasses.map((cls) => (
                    <option key={cls} value={cls}>
                      {cls}
                    </option>
                  ))}
                </select>
                <div className="flex items-center justify-between text-[11px] text-ink-muted mt-1.5">
                  <span>
                    Sĩ số đang học:{' '}
                    <strong className="font-mono tabular-nums text-ink-primary">
                      {classStudents.length}
                    </strong>{' '}
                    SV
                  </span>
                  <span>
                    Mã môn:{' '}
                    <strong className="font-mono text-ink-primary">
                      {request.courseCode || 'Chưa rõ'}
                    </strong>
                  </span>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5 gap-2">
                  <label
                    htmlFor="req-day-select"
                    className="block text-xs font-semibold text-ink-primary"
                  >
                    Buổi học gốc theo ngày / Original Date{' '}
                    <span className="text-brand-red">*</span>
                  </label>
                  <span className="text-[11px] text-ink-muted">
                    Gom toàn bộ slot trong ngày
                  </span>
                </div>
                <select
                  id="req-day-select"
                  value={request.originalDate}
                  onChange={(e) => handleSelectDayGroup(e.target.value)}
                  className="w-full px-3 py-2 text-[13px] border border-border-hairline rounded-[var(--radius-md)] focus:ring-2 focus:ring-brand-navy/30 focus:border-brand-navy outline-none font-semibold text-ink-primary bg-surface truncate"
                >
                  {daySessionGroups.length === 0 ? (
                    <option value="">Không có buổi học nào cho lớp này</option>
                  ) : (
                    daySessionGroups.map((group) => (
                      <option key={group.date} value={group.date}>
                        {group.label}
                      </option>
                    ))
                  )}
                </select>
                <div className="text-[11px] text-ink-muted mt-1.5 flex items-center justify-between gap-2 flex-wrap">
                  <span>
                    Phòng gốc:{' '}
                    <strong className="font-mono text-brand-navy">
                      {request.originalRoom || 'To be confirmed'}
                    </strong>
                  </span>
                  <span>
                    Giảng viên:{' '}
                    <strong className="text-ink-primary">
                      {request.lecturerName || 'Chưa phân công'}
                    </strong>
                  </span>
                </div>
              </div>
            </div>

            {durationCapWarning && (
              <div className="p-3 rounded-[var(--radius-md)] border border-status-warning-border bg-status-warning-bg text-xs text-ink-primary flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-status-warning shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold text-status-warning">Giới hạn số slot tìm kiếm: </span>
                  <span className="text-ink-secondary">{durationCapWarning}</span>
                </div>
              </div>
            )}

            {/* Individual Students Picker */}
            {request.targetType === 'individual_students' && (
              <div className="p-4 bg-surface-subtle rounded-[var(--radius-md)] border border-border-hairline space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-ink-primary">
                      Chọn sinh viên tham gia buổi đổi lịch
                    </div>
                    <div className="text-[11px] text-ink-muted font-mono tabular-nums">
                      Đã chọn {request.selectedStudentIds.length} / {classStudents.length} sinh viên
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setRequest((prev) => ({
                          ...prev,
                          selectedStudentIds: classStudents.map((s) => s.studentId),
                        }))
                      }
                    >
                      Chọn tất cả ({classStudents.length})
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setRequest((prev) => ({ ...prev, selectedStudentIds: [] }))
                      }
                    >
                      Bỏ chọn
                    </Button>
                  </div>
                </div>

                <div className="max-h-44 overflow-y-auto p-2 bg-surface rounded-[var(--radius-md)] border border-border-hairline grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
                  {classStudents.map((st) => {
                    const isSelected = request.selectedStudentIds.includes(st.studentId);
                    return (
                      <button
                        key={st.studentId}
                        type="button"
                        onClick={() => handleToggleStudent(st.studentId)}
                        className={`flex items-center justify-between px-2.5 py-2 rounded-[var(--radius-sm)] text-xs text-left transition-colors cursor-pointer border ${
                          isSelected
                            ? 'bg-status-studying-bg border-status-studying-border text-brand-navy font-semibold'
                            : 'bg-surface border-border-hairline hover:bg-surface-subtle text-ink-secondary'
                        }`}
                      >
                        <div className="truncate">
                          <span className="font-mono font-bold mr-1.5">{st.studentId}</span>
                          <span>{st.fullName}</span>
                        </div>
                        {isSelected && (
                          <CheckCircle2 className="w-3.5 h-3.5 text-brand-navy shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Original vs Target Summary Strip */}
            <div className="p-4 bg-surface-subtle border border-border-hairline rounded-[var(--radius-md)] flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-start gap-3 min-w-0">
                <span className="px-2 py-0.5 rounded-[var(--radius-sm)] bg-brand-red-light text-brand-red border border-status-failed-border font-bold text-[11px] shrink-0">
                  LỊCH GỐC
                </span>
                <div className="min-w-0">
                  <div className="text-[13px] font-semibold text-ink-primary">
                    {formatDateVN(request.originalDate)}
                    {getDayOfWeekVN(request.originalDate)
                      ? ` (${getDayOfWeekVN(request.originalDate)})`
                      : ''}
                  </div>
                  <div className="text-xs text-ink-secondary font-mono tabular-nums">
                    {formatSlotsLabel(request.originalSlotIds)} · Phòng{' '}
                    {request.originalRoom || 'To be confirmed'}
                  </div>
                </div>
              </div>

              <ArrowRight className="w-4 h-4 text-ink-muted hidden md:block shrink-0" />

              <div className="flex items-start gap-3 min-w-0">
                <span className="px-2 py-0.5 rounded-[var(--radius-sm)] bg-status-studying-bg text-brand-navy border border-status-studying-border font-bold text-[11px] shrink-0">
                  MỤC TIÊU
                </span>
                <div className="min-w-0">
                  <div className="text-[13px] font-semibold text-ink-primary">
                    {formatDateVN(request.targetDate)}
                    {getDayOfWeekVN(request.targetDate)
                      ? ` (${getDayOfWeekVN(request.targetDate)})`
                      : ''}
                  </div>
                  <div className="text-xs text-ink-secondary">
                    <span className="font-mono tabular-nums">{request.slotDuration} slot liền</span>{' '}
                    ·{' '}
                    {request.shiftPreference === 'all'
                      ? 'Tất cả buổi'
                      : request.shiftPreference === 'morning'
                      ? 'Buổi sáng'
                      : request.shiftPreference === 'afternoon'
                      ? 'Buổi chiều'
                      : 'Buổi tối'}
                  </div>
                </div>
              </div>
            </div>

            {/* Row 2: Constraints */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {/* Target Date */}
              <div>
                <label
                  htmlFor="req-target-date"
                  className="block text-xs font-semibold text-ink-primary mb-1.5"
                >
                  Ngày đề xuất mới / Target Date{' '}
                  <span className="text-brand-red">*</span>
                </label>
                <input
                  id="req-target-date"
                  type="date"
                  required
                  value={request.targetDate}
                  onChange={(e) =>
                    setRequest((prev) => ({ ...prev, targetDate: e.target.value }))
                  }
                  className="w-full px-3 py-2 text-[13px] font-mono tabular-nums border border-border-hairline rounded-[var(--radius-md)] focus:ring-2 focus:ring-brand-navy/30 focus:border-brand-navy outline-none font-semibold text-ink-primary bg-surface"
                />
                <div className="flex items-center gap-1.5 mt-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => handleQuickDateJump(1)}
                    className="text-[11px] px-2.5 py-1 bg-surface-subtle hover:bg-slate-200 rounded-[var(--radius-sm)] text-ink-secondary font-medium cursor-pointer"
                  >
                    +1 ngày
                  </button>
                  <button
                    type="button"
                    onClick={() => handleQuickDateJump(2)}
                    className="text-[11px] px-2.5 py-1 bg-surface-subtle hover:bg-slate-200 rounded-[var(--radius-sm)] text-ink-secondary font-medium cursor-pointer"
                  >
                    +2 ngày
                  </button>
                  <button
                    type="button"
                    onClick={() => handleQuickDateJump(7)}
                    className="text-[11px] px-2.5 py-1 bg-surface-subtle hover:bg-slate-200 rounded-[var(--radius-sm)] text-ink-secondary font-medium cursor-pointer"
                  >
                    +1 tuần
                  </button>
                </div>
              </div>

              {/* Slot Duration (1-4 slots) */}
              <div>
                <span className="block text-xs font-semibold text-ink-primary mb-1.5">
                  Số Slots Liền Cần Tìm <span className="text-brand-red">*</span>
                </span>
                <div className="grid grid-cols-2 gap-1 bg-surface-subtle p-1 rounded-[var(--radius-md)] border border-border-hairline">
                  {[
                    { val: 1, label: '1 Slot (60p)' },
                    { val: 2, label: '2 Slots (120p)' },
                    { val: 3, label: '3 Slots (180p)' },
                    { val: 4, label: '4 Slots (240p)' },
                  ].map((opt) => (
                    <button
                      key={opt.val}
                      type="button"
                      onClick={() => {
                        setDurationCapWarning(null);
                        setRequest((prev) => ({ ...prev, slotDuration: opt.val }));
                      }}
                      className={`py-1.5 px-2 text-[11px] font-semibold rounded-[var(--radius-sm)] transition-colors whitespace-nowrap cursor-pointer ${
                        request.slotDuration === opt.val
                          ? 'bg-surface text-brand-navy shadow-(--shadow-card)'
                          : 'text-ink-secondary hover:text-ink-primary'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-ink-muted mt-1.5">
                  Tìm {request.slotDuration} slot liên tiếp trống 100%.
                </p>
              </div>

              {/* Shift Preference */}
              <div>
                <label
                  htmlFor="req-shift-select"
                  className="block text-xs font-semibold text-ink-primary mb-1.5"
                >
                  Buổi ưu tiên / Shift
                </label>
                <select
                  id="req-shift-select"
                  value={request.shiftPreference}
                  onChange={(e) =>
                    setRequest((prev) => ({
                      ...prev,
                      shiftPreference: e.target.value as ShiftPreference,
                    }))
                  }
                  className="w-full px-3 py-2 text-[13px] border border-border-hairline rounded-[var(--radius-md)] focus:ring-2 focus:ring-brand-navy/30 focus:border-brand-navy outline-none font-semibold text-ink-primary bg-surface"
                >
                  <option value="all">Tất cả các buổi (Sáng / Chiều / Tối)</option>
                  <option value="morning">Sáng (Slot 1 – 4: 08:00 – 12:00)</option>
                  <option value="afternoon">Chiều (Slot 5 – 8: 13:00 – 17:00)</option>
                  <option value="evening">Tối (Slot 9 – 10: 17:00 – 19:00)</option>
                </select>
                <p className="text-[11px] text-ink-muted mt-1.5">
                  Chỉ chọn slot nằm trọn trong buổi đã lọc.
                </p>
              </div>

              {/* Room Preference */}
              <div>
                <label
                  htmlFor="req-room-select"
                  className="block text-xs font-semibold text-ink-primary mb-1.5"
                >
                  Phòng học ưu tiên / Room
                </label>
                <select
                  id="req-room-select"
                  value={request.preferredRoom}
                  onChange={(e) =>
                    setRequest((prev) => ({ ...prev, preferredRoom: e.target.value }))
                  }
                  className="w-full px-3 py-2 text-[13px] border border-border-hairline rounded-[var(--radius-md)] focus:ring-2 focus:ring-brand-navy/30 focus:border-brand-navy outline-none font-semibold text-ink-primary bg-surface"
                >
                  <option value="auto">Auto tìm phòng trống tối ưu ({rooms.length} phòng)</option>
                  <optgroup label={`${standardRooms.length} Phòng Tiêu Chuẩn`}>
                    {standardRooms.map((r) => (
                      <option key={r.name} value={r.name}>
                        {r.name} ({r.capacity || 35} chỗ)
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label={`${functionalRooms.length} Phòng Đa Năng / Hội Trường`}>
                    {functionalRooms.map((r) => (
                      <option key={r.name} value={r.name}>
                        {r.name} (Đa năng)
                      </option>
                    ))}
                  </optgroup>
                </select>
                <p className="text-[11px] text-ink-muted mt-1.5">
                  Ưu tiên phòng tiêu chuẩn trước phòng đa năng.
                </p>
              </div>
            </div>

            {eveningCapacityConflict && (
              <div className="p-3 rounded-[var(--radius-md)] border border-status-warning-border bg-status-warning-bg text-xs text-ink-primary flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-status-warning shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold text-status-warning">
                    Buổi tối chỉ có 2 slot (Slot 9 – 10)
                  </div>
                  <div className="text-ink-secondary mt-0.5">
                    Không thể xếp {request.slotDuration} slot liền trọn vẹn trong buổi tối. Hãy chọn “Tất cả các buổi” nếu chấp nhận phương án vượt ca, hoặc đổi sang buổi sáng / chiều.
                  </div>
                </div>
              </div>
            )}

            {/* Row 3: Reason & Lecturers */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-3 border-t border-border-hairline">
              <div>
                <label
                  htmlFor="req-reason-input"
                  className="block text-xs font-semibold text-ink-primary mb-1"
                >
                  Lý do đổi lịch (tùy chọn)
                </label>
                <input
                  id="req-reason-input"
                  type="text"
                  value={request.reason || ''}
                  onChange={(e) =>
                    setRequest((prev) => ({ ...prev, reason: e.target.value }))
                  }
                  placeholder="Để trống nếu không hiển thị trong email..."
                  className="w-full px-3 py-2 text-[13px] border border-border-hairline rounded-[var(--radius-md)] focus:ring-2 focus:ring-brand-navy/30 focus:border-brand-navy outline-none bg-surface"
                />
              </div>

              <div>
                <label
                  htmlFor="req-new-lecturer"
                  className="block text-xs font-semibold text-ink-primary mb-1"
                >
                  Giảng viên buổi mới (nếu thay đổi)
                </label>
                <input
                  id="req-new-lecturer"
                  type="text"
                  list="lecturer-options-list"
                  value={request.newLecturerName ?? ''}
                  onChange={(e) =>
                    setRequest((prev) => ({
                      ...prev,
                      newLecturerName: e.target.value,
                    }))
                  }
                  placeholder="Giữ nguyên như giảng viên gốc..."
                  className="w-full px-3 py-2 text-[13px] border border-border-hairline rounded-[var(--radius-md)] focus:ring-2 focus:ring-brand-navy/30 focus:border-brand-navy outline-none bg-surface"
                />
                {lecturers.length > 0 && (
                  <datalist id="lecturer-options-list">
                    {lecturers.map((l) => (
                      <option key={l.id} value={l.fullName} />
                    ))}
                  </datalist>
                )}
              </div>

              <div>
                <label
                  htmlFor="req-requested-by"
                  className="block text-xs font-semibold text-ink-primary mb-1"
                >
                  Người thực hiện / Requested By
                </label>
                <input
                  id="req-requested-by"
                  type="text"
                  value={request.requestedBy || ''}
                  onChange={(e) =>
                    setRequest((prev) => ({
                      ...prev,
                      requestedBy: e.target.value,
                    }))
                  }
                  placeholder="VD: Academic Department"
                  className="w-full px-3 py-2 text-[13px] border border-border-hairline rounded-[var(--radius-md)] focus:ring-2 focus:ring-brand-navy/30 focus:border-brand-navy outline-none bg-surface"
                />
              </div>
            </div>
          </>
        )}
      </div>
    </SectionCard>
  );
};
