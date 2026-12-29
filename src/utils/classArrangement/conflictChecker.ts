import {
  ArrangementClassItem,
  ArrangementPlacement,
  ClassArrangementRecord,
  PlacementConflictEvaluation,
  WeekdayNumber,
} from '../../types/classArrangement';
import {
  ALL_ROOM_DEFINITIONS,
  computeSpannedSlots,
  formatSlotRangeLabel,
  getSlotSpanRule,
  getWeekdayLabel,
  isFunctionalRoom,
  isValidStartSlot,
} from './slotRules';

export interface CanPlaceOptions {
  /** Override class lookup map if passing partial state */
  classesById?: Map<string, ArrangementClassItem>;
}

/**
 * Pure conflict evaluation function for placing `classItem` at `(room, weekday, startSlot)`.
 *
 * Rules (1st come, 1st serve against already-placed classes in `arrangement.placements`):
 * - Invalid program or invalid startSlot -> level 'invalid', canPlace = false
 * - Slot 9/10 forbidden -> level 'invalid', canPlace = false
 * - Room busy on any spanned slot -> level 'red', canPlace = false
 * - >= 1 active student (`student_ids`) overlaps another placed class on same weekday + overlapping slot -> level 'red', canPlace = false
 * - Same `lecturer_key` teaches another placed class on same weekday + overlapping slot -> level 'amber', canPlace = true (soft warning)
 * - Functional room adds `"Kiểm tra lịch sự kiện"` warning even on green/amber.
 */
export function canPlace(
  classItem: ArrangementClassItem,
  room: string,
  weekday: WeekdayNumber,
  startSlot: number,
  arrangement: Pick<ClassArrangementRecord, 'classes' | 'placements'>,
  options: CanPlaceOptions = {}
): PlacementConflictEvaluation {
  const normalizedRoom = String(room || '').trim().toUpperCase();
  const roomCategory = isFunctionalRoom(normalizedRoom) ? 'functional' : 'standard';
  const functionalWarning =
    roomCategory === 'functional' ? 'Kiểm tra lịch sự kiện' : null;

  if (!classItem.program) {
    return {
      canPlace: false,
      level: 'invalid',
      spannedSlots: [],
      roomCategory,
      functionalWarning,
      roomConflictClass: null,
      overlappingStudentIds: [],
      studentConflictClasses: [],
      lecturerConflictClasses: [],
      reasons: [
        `Môn ${classItem.unit_code} chưa có trong sequence_mapping nên không thể xếp lịch.`,
      ],
    };
  }

  const rule = getSlotSpanRule(classItem.program);
  if (!isValidStartSlot(classItem.program, startSlot)) {
    return {
      canPlace: false,
      level: 'invalid',
      spannedSlots: [],
      roomCategory,
      functionalWarning,
      roomConflictClass: null,
      overlappingStudentIds: [],
      studentConflictClasses: [],
      lecturerConflictClasses: [],
      reasons: [
        `Ngành ${classItem.program} yêu cầu ${rule.windowsLabel}. Slot ${startSlot} không phải điểm bắt đầu hợp lệ.`,
      ],
    };
  }

  const spannedSlots = computeSpannedSlots(classItem.program, startSlot);
  if (spannedSlots.length === 0 || spannedSlots.some((s) => s >= 9)) {
    return {
      canPlace: false,
      level: 'invalid',
      spannedSlots: [],
      roomCategory,
      functionalWarning,
      roomConflictClass: null,
      overlappingStudentIds: [],
      studentConflictClasses: [],
      lecturerConflictClasses: [],
      reasons: ['Không thể xếp vào slot tối (Slot 9–10).'],
    };
  }

  const spannedSet = new Set(spannedSlots);
  const classesById =
    options.classesById ||
    new Map<string, ArrangementClassItem>(
      arrangement.classes.map((c) => [c.id, c])
    );

  const activeStudentsSet = new Set(
    (classItem.student_ids || []).map((id) => id.trim().toUpperCase()).filter(Boolean)
  );
  const lecturerKey = (classItem.lecturer_key || '').trim().toLowerCase();

  let roomConflictClass: ArrangementPlacement | null = null;
  const overlappingStudentIdsSet = new Set<string>();
  const studentConflictClasses: PlacementConflictEvaluation['studentConflictClasses'] = [];
  const lecturerConflictClasses: PlacementConflictEvaluation['lecturerConflictClasses'] = [];
  const reasons: string[] = [];

  for (const placed of arrangement.placements) {
    // Ignore self when moving an already-placed class
    if (placed.class_id === classItem.id) continue;
    if (placed.weekday !== weekday) continue;

    const overlappingSlots = placed.slot_ids.filter((s) => spannedSet.has(s));
    if (overlappingSlots.length === 0) continue;

    // 1. Check room collision
    if (placed.room.trim().toUpperCase() === normalizedRoom) {
      roomConflictClass = placed;
      reasons.push(
        `Phòng ${normalizedRoom} đã có lớp ${placed.class_name} (${formatSlotRangeLabel(overlappingSlots)}) vào ${getWeekdayLabel(weekday)}.`
      );
    }

    const otherClass = classesById.get(placed.class_id);
    if (!otherClass) continue;

    // 2. Check student collision (STRICT: uses confirmed student_ids only)
    if (activeStudentsSet.size > 0 && otherClass.student_ids.length > 0) {
      const overlappedForThisClass: string[] = [];
      for (const sid of otherClass.student_ids) {
        const cleanSid = sid.trim().toUpperCase();
        if (cleanSid && activeStudentsSet.has(cleanSid)) {
          overlappingStudentIdsSet.add(cleanSid);
          overlappedForThisClass.push(cleanSid);
        }
      }
      if (overlappedForThisClass.length > 0) {
        studentConflictClasses.push({
          class_id: otherClass.id,
          class_name: otherClass.class_name,
          unit_code: otherClass.unit_code,
          student_ids: overlappedForThisClass,
          overlapping_slots: overlappingSlots,
        });
        reasons.push(
          `${overlappedForThisClass.length} sinh viên của lớp này đã có lớp ${otherClass.class_name} vào ${getWeekdayLabel(weekday)} ${formatSlotRangeLabel(overlappingSlots)}.`
        );
      }
    }

    // 3. Check lecturer soft collision
    const otherLecturer = (otherClass.lecturer_key || '').trim().toLowerCase();
    if (lecturerKey && otherLecturer && lecturerKey === otherLecturer) {
      lecturerConflictClasses.push({
        class_id: otherClass.id,
        class_name: otherClass.class_name,
        unit_code: otherClass.unit_code,
        lecturer_key: otherClass.lecturer_key!,
        overlapping_slots: overlappingSlots,
      });
      reasons.push(
        `Giảng viên ${classItem.lecturer_key} đang dạy lớp ${otherClass.class_name} vào ${getWeekdayLabel(weekday)} ${formatSlotRangeLabel(overlappingSlots)}.`
      );
    }
  }

  if (functionalWarning) {
    reasons.push(`Phòng chức năng (${normalizedRoom}): ${functionalWarning}.`);
  }

  const hasHardConflict = Boolean(roomConflictClass) || overlappingStudentIdsSet.size > 0;
  const hasLecturerWarning = lecturerConflictClasses.length > 0;

  if (hasHardConflict) {
    return {
      canPlace: false,
      level: 'red',
      spannedSlots,
      roomCategory,
      functionalWarning,
      roomConflictClass,
      overlappingStudentIds: Array.from(overlappingStudentIdsSet),
      studentConflictClasses,
      lecturerConflictClasses,
      reasons,
    };
  }

  if (hasLecturerWarning) {
    return {
      canPlace: true,
      level: 'amber',
      spannedSlots,
      roomCategory,
      functionalWarning,
      roomConflictClass: null,
      overlappingStudentIds: [],
      studentConflictClasses: [],
      lecturerConflictClasses,
      reasons,
    };
  }

  return {
    canPlace: true,
    level: 'green',
    spannedSlots,
    roomCategory,
    functionalWarning,
    roomConflictClass: null,
    overlappingStudentIds: [],
    studentConflictClasses: [],
    lecturerConflictClasses: [],
    reasons:
      reasons.length > 0
        ? reasons
        : [
            `Phòng ${normalizedRoom} trống và không trùng sinh viên/giảng viên (${formatSlotRangeLabel(spannedSlots)}).`,
          ],
  };
}

/**
 * Counts how many placements each room already has on a given weekday.
 */
export function countRoomUsageOnWeekday(
  weekday: WeekdayNumber,
  placements: ArrangementPlacement[]
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const roomDef of ALL_ROOM_DEFINITIONS) {
    counts.set(roomDef.name, 0);
  }
  for (const p of placements) {
    if (p.weekday !== weekday) continue;
    const key = p.room.trim().toUpperCase();
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return counts;
}

/**
 * Orders the 14 rooms for display on the selected weekday.
 * When `prioritizeUnused` is true, rooms with 0 placements on `weekday` appear first
 * (standard rooms before functional rooms), followed by used rooms.
 */
export function sortRoomsForWeekday(
  weekday: WeekdayNumber,
  placements: ArrangementPlacement[],
  prioritizeUnused = true
) {
  const usage = countRoomUsageOnWeekday(weekday, placements);
  const list = [...ALL_ROOM_DEFINITIONS];

  if (!prioritizeUnused) {
    return list;
  }

  return list.sort((a, b) => {
    const countA = usage.get(a.name) || 0;
    const countB = usage.get(b.name) || 0;
    const unusedA = countA === 0 ? 0 : 1;
    const unusedB = countB === 0 ? 0 : 1;
    if (unusedA !== unusedB) return unusedA - unusedB;
    if (countA !== countB) return countA - countB;
    if (a.category !== b.category) return a.category === 'standard' ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

/**
 * Returns class IDs that have at least one lecturer time overlap across placed classes.
 */
export function findLecturerOverlaps(
  classes: ArrangementClassItem[],
  placements: ArrangementPlacement[]
): Map<string, string[]> {
  const overlapsByClassId = new Map<string, string[]>();
  const classesById = new Map(classes.map((c) => [c.id, c]));

  for (let i = 0; i < placements.length; i++) {
    const a = placements[i];
    const classA = classesById.get(a.class_id);
    const lecA = (classA?.lecturer_key || '').trim().toLowerCase();
    if (!classA || !lecA) continue;

    for (let j = i + 1; j < placements.length; j++) {
      const b = placements[j];
      if (a.weekday !== b.weekday) continue;
      const classB = classesById.get(b.class_id);
      const lecB = (classB?.lecturer_key || '').trim().toLowerCase();
      if (!classB || lecA !== lecB) continue;

      const setA = new Set(a.slot_ids);
      const sharedSlots = b.slot_ids.filter((s) => setA.has(s));
      if (sharedSlots.length === 0) continue;

      const msgA = `Trùng giảng viên ${classA.lecturer_key} với ${classB.class_name} (${getWeekdayLabel(a.weekday)} ${formatSlotRangeLabel(sharedSlots)})`;
      const msgB = `Trùng giảng viên ${classB.lecturer_key} với ${classA.class_name} (${getWeekdayLabel(b.weekday)} ${formatSlotRangeLabel(sharedSlots)})`;

      overlapsByClassId.set(a.class_id, [...(overlapsByClassId.get(a.class_id) || []), msgA]);
      overlapsByClassId.set(b.class_id, [...(overlapsByClassId.get(b.class_id) || []), msgB]);
    }
  }

  return overlapsByClassId;
}

export interface PlacementSuggestion {
  room: string;
  weekday: WeekdayNumber;
  startSlot: number;
  evaluation: PlacementConflictEvaluation;
  roomUnusedOnDay: boolean;
}

/**
 * Finds top valid slot suggestions for an unscheduled class on a target weekday,
 * prioritizing unused rooms first, standard rooms before functional rooms, and green over amber.
 */
export function findSuggestedPlacementsForDay(
  classItem: ArrangementClassItem,
  weekday: WeekdayNumber,
  arrangement: Pick<ClassArrangementRecord, 'classes' | 'placements'>,
  limit = 5
): PlacementSuggestion[] {
  if (!classItem.program) return [];
  const rule = getSlotSpanRule(classItem.program);
  const usage = countRoomUsageOnWeekday(weekday, arrangement.placements);
  const classesById = new Map(arrangement.classes.map((c) => [c.id, c]));

  const suggestions: PlacementSuggestion[] = [];

  for (const roomDef of ALL_ROOM_DEFINITIONS) {
    const roomUnusedOnDay = (usage.get(roomDef.name) || 0) === 0;
    for (const startSlot of rule.validStartSlots) {
      const evaluation = canPlace(
        classItem,
        roomDef.name,
        weekday,
        startSlot,
        arrangement,
        { classesById }
      );
      if (!evaluation.canPlace) continue;

      suggestions.push({
        room: roomDef.name,
        weekday,
        startSlot,
        evaluation,
        roomUnusedOnDay,
      });
    }
  }

  suggestions.sort((a, b) => {
    const levelScoreA = a.evaluation.level === 'green' ? 0 : 1;
    const levelScoreB = b.evaluation.level === 'green' ? 0 : 1;
    if (levelScoreA !== levelScoreB) return levelScoreA - levelScoreB;
    if (a.roomUnusedOnDay !== b.roomUnusedOnDay) return a.roomUnusedOnDay ? -1 : 1;
    if (a.evaluation.roomCategory !== b.evaluation.roomCategory) {
      return a.evaluation.roomCategory === 'standard' ? -1 : 1;
    }
    if (a.startSlot !== b.startSlot) return a.startSlot - b.startSlot;
    return a.room.localeCompare(b.room);
  });

  return suggestions.slice(0, limit);
}
