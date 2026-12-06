import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarRange,
  CheckCircle2,
  GripVertical,
  Info,
  Lock,
  Search,
  Sparkles,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import {
  ArrangementClassItem,
  ArrangementPlacement,
  ClassArrangementRecord,
  PlacementConflictEvaluation,
  WeekdayNumber,
} from '../../types/classArrangement';
import {
  ARRANGEMENT_ACTIVE_SLOTS,
  ARRANGEMENT_LOCKED_SLOTS,
  WEEKDAYS,
  formatSlotRangeLabel,
  getSlotSpanRule,
  getWeekdayLabel,
  isValidStartSlot,
} from '../../utils/classArrangement/slotRules';
import {
  canPlace,
  countRoomUsageOnWeekday,
  findLecturerOverlaps,
  findSuggestedPlacementsForDay,
  sortRoomsForWeekday,
} from '../../utils/classArrangement/conflictChecker';
import { StatusBadge } from '../ui';

interface ArrangementMatrixProps {
  arrangement: ClassArrangementRecord;
  isConfirmed: boolean;
  onPlaceClass: (placement: ArrangementPlacement) => void;
  onRemovePlacement: (classId: string) => void;
}

export const ArrangementMatrix: React.FC<ArrangementMatrixProps> = ({
  arrangement,
  isConfirmed,
  onPlaceClass,
  onRemovePlacement,
}) => {
  const [selectedWeekday, setSelectedWeekday] = useState<WeekdayNumber>(2);
  const [prioritizeUnusedRooms, setPrioritizeUnusedRooms] = useState<boolean>(true);
  const [roomCategoryFilter, setRoomCategoryFilter] = useState<'all' | 'standard' | 'functional'>('all');
  const [queueSearch, setQueueSearch] = useState('');

  // Dragging or click-selected class for placement
  const [draggedClassId, setDraggedClassId] = useState<string | null>(null);
  const [selectedClassId, setSelectedClassId] = useState<string | null>(null);
  const [hoveredTarget, setHoveredTarget] = useState<{
    room: string;
    startSlot: number;
    evaluation: PlacementConflictEvaluation;
  } | null>(null);
  const [blockedDropFeedback, setBlockedDropFeedback] = useState<string | null>(null);

  const classesById = useMemo(
    () => new Map(arrangement.classes.map((c) => [c.id, c])),
    [arrangement.classes]
  );

  const placementsByClassId = useMemo(
    () => new Map(arrangement.placements.map((p) => [p.class_id, p])),
    [arrangement.placements]
  );

  const unscheduledClasses = useMemo(() => {
    const q = queueSearch.trim().toLowerCase();
    return arrangement.classes.filter((c) => {
      if (placementsByClassId.has(c.id)) return false;
      if (!q) return true;
      return (
        c.class_name.toLowerCase().includes(q) ||
        c.unit_code.toLowerCase().includes(q) ||
        c.unit_name.toLowerCase().includes(q) ||
        (c.lecturer_key || '').toLowerCase().includes(q)
      );
    });
  }, [arrangement.classes, placementsByClassId, queueSearch]);

  const scheduledCountsByWeekday = useMemo(() => {
    const counts = new Map<WeekdayNumber, number>();
    for (const w of WEEKDAYS) counts.set(w.value, 0);
    for (const p of arrangement.placements) {
      counts.set(p.weekday, (counts.get(p.weekday) || 0) + 1);
    }
    return counts;
  }, [arrangement.placements]);

  const roomUsageOnSelectedDay = useMemo(
    () => countRoomUsageOnWeekday(selectedWeekday, arrangement.placements),
    [selectedWeekday, arrangement.placements]
  );

  const orderedRooms = useMemo(() => {
    const sorted = sortRoomsForWeekday(
      selectedWeekday,
      arrangement.placements,
      prioritizeUnusedRooms
    );
    if (roomCategoryFilter === 'all') return sorted;
    return sorted.filter((r) => r.category === roomCategoryFilter);
  }, [selectedWeekday, arrangement.placements, prioritizeUnusedRooms, roomCategoryFilter]);

  const lecturerOverlaps = useMemo(
    () => findLecturerOverlaps(arrangement.classes, arrangement.placements),
    [arrangement.classes, arrangement.placements]
  );

  // Active target class being dragged OR selected for click-to-place
  const activeClassId = draggedClassId || selectedClassId;
  const activeClass: ArrangementClassItem | null = activeClassId
    ? classesById.get(activeClassId) || null
    : null;

  // Quick suggestions when a class is selected/active
  const activeSuggestions = useMemo(() => {
    if (!activeClass) return [];
    return findSuggestedPlacementsForDay(activeClass, selectedWeekday, arrangement, 4);
  }, [activeClass, selectedWeekday, arrangement]);

  // Index placements on selected weekday by room -> Map<startSlot, ArrangementPlacement> & occupied set
  const weekdayRoomGrid = useMemo(() => {
    const byRoom = new Map<
      string,
      {
        byStartSlot: Map<number, ArrangementPlacement>;
        occupiedSlots: Set<number>;
      }
    >();

    for (const p of arrangement.placements) {
      if (p.weekday !== selectedWeekday) continue;
      const key = p.room.trim().toUpperCase();
      if (!byRoom.has(key)) {
        byRoom.set(key, {
          byStartSlot: new Map(),
          occupiedSlots: new Set(),
        });
      }
      const entry = byRoom.get(key)!;
      entry.byStartSlot.set(p.start_slot, p);
      for (const s of p.slot_ids) {
        entry.occupiedSlots.add(s);
      }
    }
    return byRoom;
  }, [arrangement.placements, selectedWeekday]);

  // Evaluate candidate start slots for activeClass across all visible rooms on selectedWeekday
  const cellEvaluations = useMemo(() => {
    const map = new Map<string, PlacementConflictEvaluation>();
    if (!activeClass || !activeClass.program) return map;

    const rule = getSlotSpanRule(activeClass.program);
    for (const roomDef of orderedRooms) {
      for (const startSlot of rule.validStartSlots) {
        const evalResult = canPlace(
          activeClass,
          roomDef.name,
          selectedWeekday,
          startSlot,
          arrangement,
          { classesById }
        );
        map.set(`${roomDef.name}::${startSlot}`, evalResult);
      }
    }
    return map;
  }, [activeClass, orderedRooms, selectedWeekday, arrangement, classesById]);

  const attemptPlaceAtCell = (
    targetClass: ArrangementClassItem,
    roomName: string,
    startSlot: number
  ) => {
    if (isConfirmed) return;
    const evaluation =
      cellEvaluations.get(`${roomName}::${startSlot}`) ||
      canPlace(targetClass, roomName, selectedWeekday, startSlot, arrangement, { classesById });

    if (!evaluation.canPlace) {
      setBlockedDropFeedback(
        evaluation.reasons[0] ||
          `Không thể xếp ${targetClass.class_name} vào ${roomName} Slot ${startSlot}.`
      );
      setTimeout(() => setBlockedDropFeedback(null), 5000);
      return;
    }

    setBlockedDropFeedback(null);
    onPlaceClass({
      class_id: targetClass.id,
      class_name: targetClass.class_name,
      unit_code: targetClass.unit_code,
      room: roomName,
      weekday: selectedWeekday,
      start_slot: startSlot,
      slot_ids: evaluation.spannedSlots,
    });
    setDraggedClassId(null);
    setSelectedClassId(null);
    setHoveredTarget(null);
  };

  const hoveredSpannedSet = useMemo(() => {
    if (!hoveredTarget || !hoveredTarget.evaluation.canPlace) return new Set<number>();
    return new Set(hoveredTarget.evaluation.spannedSlots);
  }, [hoveredTarget]);

  const totalPlaced = arrangement.placements.length;
  const totalClasses = arrangement.classes.length;

  return (
    <div className="space-y-4">
      {/* Weekday Switcher & Controls Bar */}
      <div className="bg-surface border border-border-hairline rounded-[var(--radius-lg)] p-3.5 shadow-(--shadow-card) space-y-3">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          {/* Weekday Tabs */}
          <div className="flex flex-wrap items-center gap-1.5">
            {WEEKDAYS.map((day) => {
              const count = scheduledCountsByWeekday.get(day.value) || 0;
              const isActive = selectedWeekday === day.value;
              return (
                <button
                  key={day.value}
                  type="button"
                  onClick={() => {
                    setSelectedWeekday(day.value);
                    setHoveredTarget(null);
                  }}
                  className={`h-9 px-3 rounded-[var(--radius-md)] text-xs font-semibold border transition-colors inline-flex items-center gap-2 whitespace-nowrap ${
                    isActive
                      ? 'bg-brand-red text-white border-brand-red shadow-(--shadow-card)'
                      : 'bg-surface border-border-hairline text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary'
                  }`}
                >
                  <span>{day.label}</span>
                  <span
                    className={`font-mono tabular-nums text-[11px] px-1.5 py-0.5 rounded ${
                      isActive ? 'bg-white/20 text-white' : 'bg-surface-subtle text-ink-muted'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Room Sorting & Filter */}
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <label className="inline-flex items-center gap-1.5 cursor-pointer text-ink-secondary select-none">
              <input
                type="checkbox"
                checked={prioritizeUnusedRooms}
                onChange={(e) => setPrioritizeUnusedRooms(e.target.checked)}
                className="rounded border-border-hairline text-brand-red focus:ring-brand-red"
              />
              <span>Ưu tiên phòng trống ngày này</span>
            </label>

            <div className="inline-flex items-center rounded-[var(--radius-md)] border border-border-hairline bg-surface-subtle p-0.5">
              {(['all', 'standard', 'functional'] as const).map((cat) => {
                const labels = {
                  all: '14 phòng',
                  standard: 'Tiêu chuẩn (8)',
                  functional: 'Chức năng (6)',
                };
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setRoomCategoryFilter(cat)}
                    className={`px-2.5 py-1 rounded-[var(--radius-sm)] font-medium transition-colors whitespace-nowrap ${
                      roomCategoryFilter === cat
                        ? 'bg-surface text-ink-primary shadow-(--shadow-card)'
                        : 'text-ink-secondary hover:text-ink-primary'
                    }`}
                  >
                    {labels[cat]}
                  </button>
                );
              })}
            </div>

            <div className="text-xs font-mono tabular-nums text-ink-secondary pl-1">
              Đã xếp: <strong className="text-status-completed">{totalPlaced}</strong>/{totalClasses} lớp
            </div>
          </div>
        </div>

        {/* Legend & Active Feedback Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border-hairline text-[11px]">
          <div className="flex flex-wrap items-center gap-4 text-ink-secondary">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded bg-status-completed-bg border border-status-completed-border inline-block" />
              <span>Xanh: Phòng trống &amp; không trùng SV/GV</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded bg-status-warning-bg border border-status-warning-border inline-block" />
              <span>Vàng: Trùng giảng viên (cho phép xếp)</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded bg-status-failed-bg border border-status-failed-border inline-block" />
              <span>Đỏ: Trùng phòng hoặc sinh viên (chặn thả)</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Lock className="w-3 h-3 text-ink-muted" />
              <span>Slot 9–10 khóa</span>
            </span>
          </div>

          {activeClass && (
            <div className="flex items-center gap-2 text-brand-navy font-semibold">
              <span>
                Đang chọn: <code className="font-mono">{activeClass.class_name}</code> ({getSlotSpanRule(activeClass.program).windowsLabel})
              </span>
              <button
                type="button"
                onClick={() => {
                  setSelectedClassId(null);
                  setDraggedClassId(null);
                  setHoveredTarget(null);
                }}
                className="text-ink-muted hover:text-ink-primary underline"
              >
                Bỏ chọn
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Live Conflict / Hover Reason Inspector */}
      {(blockedDropFeedback || hoveredTarget) && (
        <div
          className={`rounded-[var(--radius-md)] border px-4 py-2.5 text-xs flex items-start gap-2.5 ${
            blockedDropFeedback || hoveredTarget?.evaluation.level === 'red'
              ? 'bg-status-failed-bg border-status-failed-border text-status-failed'
              : hoveredTarget?.evaluation.level === 'amber'
              ? 'bg-status-warning-bg border-status-warning-border text-status-warning'
              : 'bg-status-completed-bg border-status-completed-border text-status-completed'
          }`}
        >
          {blockedDropFeedback || hoveredTarget?.evaluation.level === 'red' ? (
            <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
          ) : hoveredTarget?.evaluation.level === 'amber' ? (
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <div className="space-y-0.5">
            {blockedDropFeedback ? (
              <div className="font-semibold">{blockedDropFeedback}</div>
            ) : (
              hoveredTarget && (
                <>
                  <div className="font-semibold">
                    {hoveredTarget.room} · {getWeekdayLabel(selectedWeekday)}{' '}
                    {formatSlotRangeLabel(hoveredTarget.evaluation.spannedSlots)}
                  </div>
                  {hoveredTarget.evaluation.reasons.map((r, i) => (
                    <div key={i}>{r}</div>
                  ))}
                </>
              )
            )}
          </div>
        </div>
      )}

      {/* Main Split Workspace: Unscheduled Classes Queue (Left) + Room x Slot Matrix (Right) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* LEFT QUEUE */}
        <div className="xl:col-span-3 bg-surface border border-border-hairline rounded-[var(--radius-lg)] shadow-(--shadow-card) overflow-hidden">
          <div className="p-3 border-b border-border-hairline space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-ink-primary flex items-center gap-1.5">
                <CalendarRange className="w-4 h-4 text-brand-red" />
                <span>Lớp chưa xếp lịch</span>
              </span>
              <span className="font-mono tabular-nums text-xs font-bold text-ink-secondary">
                {unscheduledClasses.length}
              </span>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={queueSearch}
                onChange={(e) => setQueueSearch(e.target.value)}
                placeholder="Tìm lớp, môn, GV..."
                className="w-full h-8 pl-8 pr-3 text-xs bg-surface border border-border-hairline rounded-[var(--radius-md)] text-ink-primary placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-brand-red/25"
              />
            </div>

            <p className="text-[11px] text-ink-muted leading-snug">
              Kéo thả thẻ lớp vào ô xanh/vàng trên ma trận, hoặc click chọn lớp rồi click vào ô giờ bắt đầu hợp lệ.
            </p>
          </div>

          <div className="max-h-[540px] overflow-y-auto divide-y divide-border-hairline">
            {unscheduledClasses.length === 0 ? (
              <div className="p-6 text-center text-xs text-ink-muted">
                <CheckCircle2 className="w-5 h-5 mx-auto mb-1.5 text-status-completed" />
                Tất cả các lớp đều đã được xếp vào ma trận!
              </div>
            ) : (
              unscheduledClasses.map((cls) => {
                const isSelected = selectedClassId === cls.id;
                const rule = getSlotSpanRule(cls.program);
                const disabledUnmapped = !cls.program;

                return (
                  <div
                    key={cls.id}
                    draggable={!isConfirmed && !disabledUnmapped}
                    onDragStart={(e) => {
                      if (isConfirmed || disabledUnmapped) return;
                      e.dataTransfer.setData('application/x-class-id', cls.id);
                      e.dataTransfer.effectAllowed = 'move';
                      setDraggedClassId(cls.id);
                      setSelectedClassId(cls.id);
                      setBlockedDropFeedback(null);
                    }}
                    onDragEnd={() => {
                      setDraggedClassId(null);
                      setHoveredTarget(null);
                    }}
                    onClick={() => {
                      if (isConfirmed || disabledUnmapped) return;
                      setSelectedClassId((prev) => (prev === cls.id ? null : cls.id));
                      setHoveredTarget(null);
                    }}
                    className={`p-3 transition-colors select-none ${
                      disabledUnmapped
                        ? 'bg-status-failed-bg/40 opacity-75 cursor-not-allowed'
                        : isSelected
                        ? 'bg-brand-red-light/65 ring-1 ring-inset ring-brand-red/35 cursor-pointer'
                        : 'hover:bg-surface-subtle/60 cursor-grab active:cursor-grabbing'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-1.5 min-w-0">
                        <GripVertical className="w-3.5 h-3.5 text-ink-muted shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <div className="font-mono font-bold text-xs text-ink-primary truncate">
                            {cls.class_name}
                          </div>
                          <div className="text-[11px] text-ink-secondary truncate" title={cls.unit_name}>
                            {cls.unit_name}
                          </div>
                        </div>
                      </div>
                      <StatusBadge
                        variant={
                          cls.program === 'CS'
                            ? 'studying'
                            : cls.program === 'BUS'
                            ? 'completed'
                            : cls.program === 'VOV'
                            ? 'exempt'
                            : cls.program === 'MCMN' || cls.program === 'MN-MMDESV'
                            ? 'elective'
                            : 'failed'
                        }
                      >
                        {cls.program === 'MN-MMDESV' ? 'Design' : cls.program || 'Lỗi'}
                      </StatusBadge>
                    </div>

                    <div className="mt-2 flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-mono text-ink-muted">{rule.windowsLabel}</span>
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums font-semibold text-ink-primary">
                        <Users className="w-3 h-3 text-ink-muted" />
                        {cls.student_ids.length}
                      </span>
                    </div>

                    <div className="mt-1 text-[11px] truncate">
                      {cls.lecturer_key ? (
                        <span className="font-mono font-semibold text-brand-navy">
                          GV: {cls.lecturer_key}
                        </span>
                      ) : (
                        <span className="text-status-warning font-medium">
                          Đang tìm giảng viên
                        </span>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Smart Suggestions for Active Unscheduled Class */}
          {activeClass && activeSuggestions.length > 0 && !isConfirmed && (
            <div className="p-3 border-t border-border-hairline bg-surface-subtle/60 space-y-2">
              <div className="text-[11px] font-bold text-ink-primary flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-brand-red" />
                <span>Gợi ý phòng trống {getWeekdayLabel(selectedWeekday)} cho {activeClass.class_name}</span>
              </div>
              <div className="space-y-1">
                {activeSuggestions.map((sug) => (
                  <button
                    key={`${sug.room}-${sug.startSlot}`}
                    type="button"
                    onClick={() => attemptPlaceAtCell(activeClass, sug.room, sug.startSlot)}
                    className="w-full text-left px-2.5 py-1.5 rounded-[var(--radius-sm)] border border-border-hairline bg-surface hover:border-status-completed text-[11px] flex items-center justify-between gap-2 transition-colors"
                  >
                    <span className="font-medium text-ink-primary truncate">
                      {sug.room} · {formatSlotRangeLabel(sug.evaluation.spannedSlots)}
                    </span>
                    <span
                      className={`font-semibold shrink-0 ${
                        sug.evaluation.level === 'amber'
                          ? 'text-status-warning'
                          : 'text-status-completed'
                      }`}
                    >
                      {sug.evaluation.level === 'amber' ? 'Trùng GV' : sug.roomUnusedOnDay ? 'Trống cả ngày' : 'Khả dụng'}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* RIGHT MATRIX (14 Rooms x Slots 1..8 + Locked 9..10) */}
        <div className="xl:col-span-9 bg-surface border border-border-hairline rounded-[var(--radius-lg)] shadow-(--shadow-card) overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs min-w-[980px]">
              <thead>
                <tr className="border-b border-border-hairline bg-surface-subtle text-ink-secondary">
                  <th className="sticky left-0 z-20 bg-surface-subtle py-2.5 px-3 text-left font-bold border-r border-border-hairline w-[190px] min-w-[190px]">
                    Phòng học ({orderedRooms.length})
                  </th>
                  {ARRANGEMENT_ACTIVE_SLOTS.map((slot) => (
                    <th
                      key={slot.id}
                      className={`py-2 px-1.5 text-center font-semibold border-r border-border-hairline min-w-[88px] ${
                        slot.id === 4 ? 'border-r-2 border-r-ink-muted/35' : ''
                      }`}
                    >
                      <div className="font-bold text-ink-primary">{slot.name}</div>
                      <div className="text-[10px] font-mono text-ink-muted font-normal">
                        {slot.startTime}–{slot.endTime}
                      </div>
                    </th>
                  ))}
                  {ARRANGEMENT_LOCKED_SLOTS.map((slot) => (
                    <th
                      key={slot.id}
                      className="py-2 px-1.5 text-center font-medium bg-surface-subtle/80 text-ink-muted border-r border-border-hairline/60 min-w-[72px]"
                      title="Slot tối không dùng xếp lớp mới"
                    >
                      <div className="inline-flex items-center gap-1">
                        <Lock className="w-3 h-3" />
                        <span>S{slot.id}</span>
                      </div>
                      <div className="text-[10px] font-mono">
                        {slot.startTime}–{slot.endTime}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody className="divide-y divide-border-hairline">
                {orderedRooms.map((roomDef) => {
                  const roomGrid = weekdayRoomGrid.get(roomDef.name.toUpperCase());
                  const usageCount = roomUsageOnSelectedDay.get(roomDef.name) || 0;
                  const isFunctional = roomDef.category === 'functional';

                  const cells: React.ReactNode[] = [];
                  let slotCursor = 1;

                  while (slotCursor <= 8) {
                    const placedHere = roomGrid?.byStartSlot.get(slotCursor);

                    if (placedHere) {
                      const cls = classesById.get(placedHere.class_id);
                      const overlapMsgs = lecturerOverlaps.get(placedHere.class_id) || [];
                      const span = placedHere.slot_ids.length || 1;
                      const isBeingDragged = draggedClassId === placedHere.class_id;

                      cells.push(
                        <td
                          key={`placed-${roomDef.name}-${slotCursor}`}
                          colSpan={span}
                          className="p-1 border-r border-border-hairline align-top bg-surface"
                        >
                          <div
                            draggable={!isConfirmed}
                            onDragStart={(e) => {
                              if (isConfirmed) return;
                              e.dataTransfer.setData('application/x-class-id', placedHere.class_id);
                              e.dataTransfer.effectAllowed = 'move';
                              setDraggedClassId(placedHere.class_id);
                              setSelectedClassId(placedHere.class_id);
                              setBlockedDropFeedback(null);
                            }}
                            onDragEnd={() => {
                              setDraggedClassId(null);
                              setHoveredTarget(null);
                            }}
                            className={`rounded-[var(--radius-md)] border p-2 h-full min-h-[70px] flex flex-col justify-between transition-all ${
                              isBeingDragged
                                ? 'opacity-45 border-dashed border-brand-navy bg-status-studying-bg'
                                : overlapMsgs.length > 0
                                ? 'border-status-warning-border bg-status-warning-bg/75'
                                : 'border-brand-navy/25 bg-status-studying-bg/65 hover:border-brand-navy/60'
                            } ${isConfirmed ? '' : 'cursor-grab active:cursor-grabbing'}`}
                          >
                            <div className="flex items-start justify-between gap-1.5">
                              <div className="min-w-0">
                                <div className="font-mono font-bold text-xs text-ink-primary truncate">
                                  {placedHere.class_name}
                                </div>
                                <div className="text-[10px] text-ink-secondary truncate" title={cls?.unit_name}>
                                  {cls?.unit_name || placedHere.unit_code}
                                </div>
                              </div>
                              {!isConfirmed && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onRemovePlacement(placedHere.class_id);
                                  }}
                                  title="Gỡ khỏi lịch"
                                  aria-label={`Gỡ ${placedHere.class_name} khỏi lịch`}
                                  className="p-1 rounded hover:bg-surface text-ink-muted hover:text-status-failed shrink-0"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>

                            <div className="mt-1.5 flex items-center justify-between gap-1.5 text-[10px]">
                              <span
                                className={`truncate font-medium ${
                                  cls?.lecturer_key ? 'font-mono text-brand-navy' : 'text-status-warning'
                                }`}
                              >
                                {cls?.lecturer_key || 'Đang tìm GV'}
                              </span>
                              <span className="font-mono tabular-nums font-bold text-ink-primary shrink-0">
                                {cls?.student_ids.length ?? 0} SV
                              </span>
                            </div>

                            {(overlapMsgs.length > 0 || isFunctional) && (
                              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-status-warning font-semibold">
                                {overlapMsgs.length > 0 && (
                                  <span title={overlapMsgs.join('\n')} className="inline-flex items-center gap-0.5">
                                    <AlertTriangle className="w-3 h-3 shrink-0" />
                                    Trùng GV
                                  </span>
                                )}
                                {isFunctional && (
                                  <span title="Phòng chức năng — cần kiểm tra lịch sự kiện">
                                    Kiểm tra sự kiện
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        </td>
                      );

                      slotCursor += span;
                      continue;
                    }

                    // If covered by a previous placement, skip cleanly
                    if (roomGrid?.occupiedSlots.has(slotCursor)) {
                      slotCursor += 1;
                      continue;
                    }

                    // Empty slot cell
                    const currentSlot = slotCursor;
                    const isValidAnchor =
                      activeClass && activeClass.program
                        ? isValidStartSlot(activeClass.program, currentSlot)
                        : false;
                    const evaluation =
                      activeClass && isValidAnchor
                        ? cellEvaluations.get(`${roomDef.name}::${currentSlot}`)
                        : undefined;

                    const isInsideHoveredSpan =
                      hoveredTarget?.room === roomDef.name &&
                      hoveredSpannedSet.has(currentSlot);

                    let cellBgClass = 'bg-surface hover:bg-surface-subtle/50';
                    if (activeClass) {
                      if (evaluation) {
                        if (evaluation.level === 'green') {
                          cellBgClass =
                            'bg-status-completed-bg/75 hover:bg-status-completed-bg border-status-completed-border cursor-pointer';
                        } else if (evaluation.level === 'amber') {
                          cellBgClass =
                            'bg-status-warning-bg/75 hover:bg-status-warning-bg border-status-warning-border cursor-pointer';
                        } else {
                          cellBgClass =
                            'bg-status-failed-bg/65 border-status-failed-border cursor-not-allowed';
                        }
                      } else if (isInsideHoveredSpan) {
                        cellBgClass =
                          hoveredTarget?.evaluation.level === 'amber'
                            ? 'bg-status-warning-bg/45'
                            : 'bg-status-completed-bg/45';
                      } else {
                        cellBgClass = 'bg-surface-subtle/40 opacity-65';
                      }
                    }

                    cells.push(
                      <td
                        key={`empty-${roomDef.name}-${currentSlot}`}
                        onDragOver={(e) => {
                          if (!activeClass || !isValidAnchor || !evaluation) return;
                          e.preventDefault();
                          e.dataTransfer.dropEffect = evaluation.canPlace ? 'move' : 'none';
                          if (
                            hoveredTarget?.room !== roomDef.name ||
                            hoveredTarget?.startSlot !== currentSlot
                          ) {
                            setHoveredTarget({
                              room: roomDef.name,
                              startSlot: currentSlot,
                              evaluation,
                            });
                          }
                        }}
                        onDragLeave={() => {
                          if (
                            hoveredTarget?.room === roomDef.name &&
                            hoveredTarget?.startSlot === currentSlot
                          ) {
                            setHoveredTarget(null);
                          }
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          const droppedId =
                            e.dataTransfer.getData('application/x-class-id') || draggedClassId;
                          const targetCls = droppedId ? classesById.get(droppedId) : activeClass;
                          if (!targetCls) return;
                          attemptPlaceAtCell(targetCls, roomDef.name, currentSlot);
                        }}
                        onMouseEnter={() => {
                          if (activeClass && isValidAnchor && evaluation) {
                            setHoveredTarget({
                              room: roomDef.name,
                              startSlot: currentSlot,
                              evaluation,
                            });
                          }
                        }}
                        onMouseLeave={() => {
                          if (
                            hoveredTarget?.room === roomDef.name &&
                            hoveredTarget?.startSlot === currentSlot
                          ) {
                            setHoveredTarget(null);
                          }
                        }}
                        onClick={() => {
                          if (!activeClass || !isValidAnchor || isConfirmed) return;
                          attemptPlaceAtCell(activeClass, roomDef.name, currentSlot);
                        }}
                        className={`p-1.5 border-r border-border-hairline align-middle text-center transition-colors min-h-[72px] h-[74px] ${
                          currentSlot === 4 ? 'border-r-2 border-r-ink-muted/35' : ''
                        } ${cellBgClass} ${
                          isInsideHoveredSpan
                            ? 'ring-2 ring-inset ring-brand-navy/45'
                            : ''
                        }`}
                        title={
                          evaluation
                            ? evaluation.reasons.join(' · ')
                            : activeClass?.program === 'VOV' && currentSlot === 4
                            ? 'Không thể xếp VOV từ Slot 4 (tránh trộn ca sáng 4 và chiều 5)'
                            : activeClass?.program === 'VOV' && currentSlot === 8
                            ? 'Không thể xếp VOV từ Slot 8 (Slot 9 đã khóa)'
                            : undefined
                        }
                      >
                        {evaluation ? (
                          <div className="flex flex-col items-center justify-center gap-0.5 leading-tight">
                            <span
                              className={`text-[10px] font-bold ${
                                evaluation.level === 'green'
                                  ? 'text-status-completed'
                                  : evaluation.level === 'amber'
                                  ? 'text-status-warning'
                                  : 'text-status-failed'
                              }`}
                            >
                              {evaluation.level === 'green'
                                ? `Xếp S${evaluation.spannedSlots[0]}–${evaluation.spannedSlots[evaluation.spannedSlots.length - 1]}`
                                : evaluation.level === 'amber'
                                ? 'Trùng GV'
                                : evaluation.roomConflictClass
                                ? 'Trùng phòng'
                                : `Trùng ${evaluation.overlappingStudentIds.length} SV`}
                            </span>
                            {isFunctional && evaluation.canPlace && (
                              <span className="text-[9px] text-status-warning font-medium">
                                Sự kiện
                              </span>
                            )}
                          </div>
                        ) : null}
                      </td>
                    );

                    slotCursor += 1;
                  }

                  return (
                    <tr key={roomDef.name} className="hover:bg-surface-subtle/20">
                      <td className="sticky left-0 z-10 bg-surface py-2 px-3 border-r border-border-hairline align-middle">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="font-bold text-ink-primary text-xs">
                            {roomDef.name}
                          </span>
                          {usageCount === 0 && (
                            <span className="text-[10px] text-status-completed font-semibold">
                              Trống
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 text-[10px]">
                          <span className="font-mono text-ink-muted">
                            ~{roomDef.capacity} chỗ
                          </span>
                          <span>·</span>
                          {isFunctional ? (
                            <span
                              className="text-status-warning font-semibold inline-flex items-center gap-0.5"
                              title="Phòng chức năng — Kiểm tra lịch sự kiện trước khi xếp"
                            >
                              <Info className="w-3 h-3 shrink-0" />
                              Kiểm tra lịch sự kiện
                            </span>
                          ) : (
                            <span className="text-ink-muted">Tiêu chuẩn</span>
                          )}
                        </div>
                      </td>

                      {cells}

                      {/* Locked evening slots 9 & 10 */}
                      {ARRANGEMENT_LOCKED_SLOTS.map((lockedSlot) => (
                        <td
                          key={`locked-${roomDef.name}-${lockedSlot.id}`}
                          className="bg-surface-subtle/80 border-r border-border-hairline/60 text-center align-middle text-ink-muted/60 select-none"
                          title="Slot 9–10 không dùng xếp lớp học kỳ mới"
                        >
                          <Lock className="w-3 h-3 mx-auto opacity-55" />
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
