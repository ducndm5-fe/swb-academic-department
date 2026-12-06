import {
  RescheduleRequest,
  ScheduleSession,
  RescheduleStudent,
  CandidateSlotEvaluation,
  SlotCompatibilityStatus,
  RoomCategory,
  RoomDefinition,
  RescheduleCourseInfo,
  MatrixCellData,
} from '../../types/reschedule';
import {
  ALL_ROOM_DEFINITIONS,
  FUNCTIONAL_ROOMS,
} from './constants';
import {
  formatSlotsLabel,
  getSlotTimeRange,
  getShiftForSlots,
  normalizeIdentifier,
} from './dateUtils';
import {
  checkRoomConflict,
  checkStudentConflicts,
  isStudentActiveStatus,
} from './conflictChecker';

export function getEffectiveRoomDefinitions(
  sessions?: ScheduleSession[]
): RoomDefinition[] {
  const byName = new Map<string, RoomDefinition>();
  for (const def of ALL_ROOM_DEFINITIONS) {
    byName.set(normalizeIdentifier(def.name), def);
  }

  if (sessions && sessions.length > 0) {
    for (const sess of sessions) {
      const normRoom = normalizeIdentifier(sess.room);
      if (!normRoom || byName.has(normRoom)) continue;
      const isFunctional =
        normRoom.includes('HALL') ||
        normRoom.includes('LAB') ||
        normRoom.includes('STUDIO');
      byName.set(normRoom, {
        name: normRoom,
        category: isFunctional ? 'functional' : 'standard',
        capacity: isFunctional ? 60 : 35,
        description: 'Phòng học đồng bộ từ dữ liệu lịch học.',
      });
    }
  }

  return Array.from(byName.values());
}

export function generateContiguousSlotTuples(duration: number): number[][] {
  if (duration === 1) {
    return [[1], [2], [3], [4], [5], [6], [7], [8], [9], [10]];
  }

  if (duration === 2) {
    const canonical = [
      [1, 2],
      [3, 4],
      [5, 6],
      [7, 8],
      [9, 10],
    ];
    const secondary = [
      [2, 3],
      [6, 7],
      [8, 9],
    ];
    return [...canonical, ...secondary];
  }

  if (duration === 3) {
    return [
      [1, 2, 3],
      [2, 3, 4],
      [5, 6, 7],
      [6, 7, 8],
      [7, 8, 9],
    ];
  }

  if (duration === 4) {
    return [
      [1, 2, 3, 4],
      [2, 3, 4, 5],
      [3, 4, 5, 6],
      [4, 5, 6, 7],
      [5, 6, 7, 8],
      [6, 7, 8, 9],
      [7, 8, 9, 10],
    ];
  }

  const clampedDuration = Math.min(Math.max(Math.round(duration), 1), 4);
  if (clampedDuration !== duration) {
    return generateContiguousSlotTuples(clampedDuration);
  }
  return [];
}

export function resolveTargetStudents(
  request: RescheduleRequest,
  allStudents: RescheduleStudent[],
  excludeInactive = true
): RescheduleStudent[] {
  const activePool = excludeInactive
    ? allStudents.filter((s) =>
        s.isActive !== undefined ? s.isActive : isStudentActiveStatus(s.status)
      )
    : allStudents;

  if (request.targetType === 'individual_students' && request.selectedStudentIds.length > 0) {
    const selectedSet = new Set(request.selectedStudentIds.map((id) => normalizeIdentifier(id)));
    return activePool.filter((s) => selectedSet.has(normalizeIdentifier(s.studentId)));
  }

  const targetClass = normalizeIdentifier(request.className);
  if (!targetClass) return [];
  return activePool.filter((s) => normalizeIdentifier(s.className) === targetClass);
}

export function evaluateCandidateSlot(
  targetDate: string,
  slotIds: number[],
  roomName: string,
  request: RescheduleRequest,
  allSessions: ScheduleSession[],
  allStudents: RescheduleStudent[],
  courses?: RescheduleCourseInfo[],
  roomDefinitions?: RoomDefinition[]
): CandidateSlotEvaluation {
  const effectiveRooms = roomDefinitions ?? getEffectiveRoomDefinitions(allSessions);
  const normRoomName = normalizeIdentifier(roomName);
  const roomDef = effectiveRooms.find((r) => normalizeIdentifier(r.name) === normRoomName);
  const resolvedRoomName = roomDef?.name || normRoomName;

  const isKnownFunctional = FUNCTIONAL_ROOMS.some(
    (r) => normalizeIdentifier(r) === normRoomName
  );
  const roomCategory: RoomCategory =
    roomDef?.category || (isKnownFunctional ? 'functional' : 'standard');

  const targetStudents = resolveTargetStudents(request, allStudents, true);
  const targetStudentIds = targetStudents.map((s) => s.studentId);

  const roomConflict = checkRoomConflict(
    resolvedRoomName,
    targetDate,
    slotIds,
    allSessions,
    request.originalSessionId
  );

  const studentConflicts = checkStudentConflicts(
    targetStudentIds,
    targetDate,
    slotIds,
    allSessions,
    allStudents,
    request.originalSessionId
  );

  const sortedOrigSlots = [...request.originalSlotIds].sort((a, b) => a - b);
  const sortedCandidateSlots = [...slotIds].sort((a, b) => a - b);
  const isCurrentSession =
    request.originalDate === targetDate &&
    normalizeIdentifier(request.originalRoom) === normRoomName &&
    sortedOrigSlots.length === sortedCandidateSlots.length &&
    sortedOrigSlots.every((id, idx) => id === sortedCandidateSlots[idx]);

  let status: SlotCompatibilityStatus = 'PERFECT';
  if (roomConflict && studentConflicts.length > 0) {
    status = 'BOTH_CONFLICT';
  } else if (roomConflict) {
    status = 'ROOM_CONFLICT';
  } else if (studentConflicts.length > 0) {
    status = 'STUDENT_CONFLICT';
  } else if (roomCategory === 'functional') {
    status = 'USABLE_FUNCTIONAL';
  } else {
    status = 'PERFECT';
  }

  const shift = getShiftForSlots(slotIds);
  const crossesShift = shift === 'cross_shift';

  const matchingCourse = courses?.find(
    (c) => normalizeIdentifier(c.className) === normalizeIdentifier(request.className)
  );
  const expectedHeadcount = Math.max(
    targetStudents.length,
    matchingCourse?.numberOfStudent ?? 0
  );
  const roomCapacity = roomDef?.capacity;
  const capacityWarning =
    roomCapacity && expectedHeadcount > roomCapacity
      ? `Sức chứa phòng (${roomCapacity} chỗ) nhỏ hơn sĩ số (${expectedHeadcount} SV)`
      : undefined;

  let score = 0;
  if (status === 'PERFECT') score += 1000;
  else if (status === 'USABLE_FUNCTIONAL') score += 700;
  else if (status === 'STUDENT_CONFLICT') score += 200 - studentConflicts.length * 15;
  else if (status === 'ROOM_CONFLICT') score += 100;
  else score += 0;

  if (request.shiftPreference !== 'all' && request.shiftPreference === shift) {
    score += 150;
  }

  if (
    request.preferredRoom !== 'auto' &&
    normalizeIdentifier(request.preferredRoom) === normRoomName
  ) {
    score += 200;
  }

  if (roomCategory === 'standard') {
    score += 80;
  }

  if (crossesShift) {
    score -= 120;
  }

  if (capacityWarning) {
    score -= 40;
  }

  const isCanonicalPair =
    slotIds.length === 2 &&
    ((slotIds[0] === 1 && slotIds[1] === 2) ||
      (slotIds[0] === 3 && slotIds[1] === 4) ||
      (slotIds[0] === 5 && slotIds[1] === 6) ||
      (slotIds[0] === 7 && slotIds[1] === 8) ||
      (slotIds[0] === 9 && slotIds[1] === 10));
  const isCanonicalBlock4 =
    slotIds.length === 4 &&
    ((slotIds[0] === 1 && slotIds[3] === 4) || (slotIds[0] === 5 && slotIds[3] === 8));
  if (isCanonicalPair || isCanonicalBlock4) score += 50;

  const reasons: string[] = [];
  if (status === 'PERFECT') {
    reasons.push('Phòng học và toàn bộ sinh viên trống 100%');
  } else if (status === 'USABLE_FUNCTIONAL') {
    reasons.push('Phòng học trống, 0 sinh viên trùng lịch');
    reasons.push(`Lưu ý: ${resolvedRoomName} là phòng đa năng / sự kiện`);
  }
  if (crossesShift) {
    reasons.push('Vượt ca: Khung slot kéo dài qua ranh giới hai buổi học');
  }
  if (capacityWarning) {
    reasons.push(`Cảnh báo sức chứa: ${capacityWarning}`);
  }
  if (roomConflict) {
    reasons.push(
      `Phòng bận: Lớp ${roomConflict.conflictingSession.className} (${roomConflict.conflictingSession.courseCode}) đang sử dụng`
    );
  }
  if (studentConflicts.length > 0) {
    const count = studentConflicts.length;
    const names = studentConflicts
      .slice(0, 3)
      .map((c) => `${c.studentId} - ${c.fullName}`)
      .join(', ');
    const more = count > 3 ? ` và ${count - 3} SV khác` : '';
    reasons.push(`${count} sinh viên bị trùng lịch: ${names}${more}`);
  }

  return {
    date: targetDate,
    slotIds,
    slotLabel: formatSlotsLabel(slotIds),
    timeRange: getSlotTimeRange(slotIds),
    shift,
    crossesShift,
    room: resolvedRoomName,
    roomCategory,
    roomCapacity,
    capacityWarning,
    status,
    isCurrentSession,
    roomConflict,
    studentConflicts,
    score,
    reasons,
  };
}

export function findAvailableSlots(
  request: RescheduleRequest,
  allSessions: ScheduleSession[],
  allStudents: RescheduleStudent[],
  courses?: RescheduleCourseInfo[],
  roomDefinitionsOverride?: RoomDefinition[]
): CandidateSlotEvaluation[] {
  if (!request.targetDate) return [];

  const duration = Math.min(Math.max(request.slotDuration || 2, 1), 4);
  const slotTuples = generateContiguousSlotTuples(duration);
  const effectiveRooms =
    roomDefinitionsOverride ?? getEffectiveRoomDefinitions(allSessions);

  const roomsToEvaluate =
    request.preferredRoom !== 'auto'
      ? effectiveRooms.filter(
          (r) => normalizeIdentifier(r.name) === normalizeIdentifier(request.preferredRoom)
        )
      : effectiveRooms;

  const evaluations: CandidateSlotEvaluation[] = [];

  for (const tuple of slotTuples) {
    if (request.shiftPreference === 'evening' && tuple.length > 2) {
      continue;
    }

    const shift = getShiftForSlots(tuple);
    if (request.shiftPreference !== 'all' && request.shiftPreference !== shift) {
      continue;
    }

    for (const roomDef of roomsToEvaluate) {
      const evalResult = evaluateCandidateSlot(
        request.targetDate,
        tuple,
        roomDef.name,
        request,
        allSessions,
        allStudents,
        courses,
        effectiveRooms
      );
      evaluations.push(evalResult);
    }
  }

  return evaluations.sort((a, b) => b.score - a.score);
}

export interface RoomMatrixRow {
  room: RoomDefinition;
  slots: MatrixCellData[];
}

export function buildRoomBySlotMatrix(
  targetDate: string,
  request: RescheduleRequest,
  allSessions: ScheduleSession[],
  allStudents: RescheduleStudent[],
  courses?: RescheduleCourseInfo[],
  roomDefinitionsOverride?: RoomDefinition[]
): RoomMatrixRow[] {
  const effectiveRooms =
    roomDefinitionsOverride ?? getEffectiveRoomDefinitions(allSessions);
  const result: RoomMatrixRow[] = [];

  for (const roomDef of effectiveRooms) {
    const slots: MatrixCellData[] = [];
    for (let slotId = 1; slotId <= 10; slotId++) {
      const evaluation = evaluateCandidateSlot(
        targetDate,
        [slotId],
        roomDef.name,
        request,
        allSessions,
        allStudents,
        courses,
        effectiveRooms
      );

      slots.push({
        slotId,
        roomName: roomDef.name,
        roomCategory: roomDef.category,
        evaluation,
      });
    }

    result.push({
      room: roomDef,
      slots,
    });
  }

  return result;
}
