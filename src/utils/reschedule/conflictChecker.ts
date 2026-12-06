import {
  ScheduleSession,
  RescheduleStudent,
  RoomConflictDetail,
  StudentConflictDetail,
  StudentEnrollmentDiagnostics,
} from '../../types/reschedule';
import { INACTIVE_STUDENT_STATUS_KEYWORDS } from './constants';
import { normalizeIdentifier } from './dateUtils';

export function isStudentActiveStatus(status?: string | null): boolean {
  if (!status || !status.trim()) return true;
  const lower = status.trim().toLowerCase();
  if (lower === 'do' || lower.startsWith('do ') || lower.startsWith('do-')) {
    return false;
  }
  return !INACTIVE_STUDENT_STATUS_KEYWORDS.some((kw) => lower.includes(kw));
}

export function analyzeStudentEnrollmentData(
  allStudents: RescheduleStudent[]
): StudentEnrollmentDiagnostics {
  let activeStudentsCount = 0;
  let inactiveExcludedCount = 0;
  const missingClassStudents: RescheduleStudent[] = [];

  for (const st of allStudents) {
    const active = st.isActive !== undefined ? st.isActive : isStudentActiveStatus(st.status);
    if (!active) {
      inactiveExcludedCount++;
      continue;
    }
    activeStudentsCount++;
    if (!normalizeIdentifier(st.className)) {
      missingClassStudents.push(st);
    }
  }

  return {
    totalStudents: allStudents.length,
    activeStudentsCount,
    inactiveExcludedCount,
    missingClassNameCount: missingClassStudents.length,
    missingClassStudents,
  };
}

export function checkRoomConflict(
  room: string,
  targetDate: string,
  targetSlotIds: number[],
  allSessions: ScheduleSession[],
  ignoreSessionId?: string
): RoomConflictDetail | undefined {
  const normalizedRoom = normalizeIdentifier(room);
  if (!normalizedRoom || !targetDate || targetSlotIds.length === 0) return undefined;

  const conflicting = allSessions.find((sess) => {
    if (ignoreSessionId && sess.id === ignoreSessionId) return false;
    if (sess.date !== targetDate) return false;
    if (normalizeIdentifier(sess.room) !== normalizedRoom) return false;
    return sess.slotIds.some((s) => targetSlotIds.includes(s));
  });

  if (!conflicting) return undefined;

  const overlappingSlots = conflicting.slotIds.filter((s) => targetSlotIds.includes(s));
  return {
    room,
    conflictingSession: conflicting,
    conflictingSlotIds: overlappingSlots,
  };
}

export interface StudentConflictCheckResult {
  conflicts: StudentConflictDetail[];
  missingClassNameCount: number;
  inactiveSkippedCount: number;
}

export function checkStudentConflictsDetailed(
  targetStudentIds: string[],
  targetDate: string,
  targetSlotIds: number[],
  allSessions: ScheduleSession[],
  allStudents: RescheduleStudent[],
  ignoreSessionId?: string,
  excludeInactive = true
): StudentConflictCheckResult {
  if (targetStudentIds.length === 0 || !targetDate || targetSlotIds.length === 0) {
    return { conflicts: [], missingClassNameCount: 0, inactiveSkippedCount: 0 };
  }

  const normalizedTargetIds = new Set(targetStudentIds.map((id) => normalizeIdentifier(id)));
  const conflicts: StudentConflictDetail[] = [];
  const studentMap = new Map<string, RescheduleStudent>();
  const classToStudentsMap = new Map<string, Set<string>>();

  let missingClassNameCount = 0;
  let inactiveSkippedCount = 0;

  for (const st of allStudents) {
    const normStudentId = normalizeIdentifier(st.studentId);
    if (!normStudentId) continue;

    const active = st.isActive !== undefined ? st.isActive : isStudentActiveStatus(st.status);
    if (excludeInactive && !active) {
      inactiveSkippedCount++;
      continue;
    }

    if (!studentMap.has(normStudentId)) {
      studentMap.set(normStudentId, st);
    }

    const normClass = normalizeIdentifier(st.className);
    if (!normClass) {
      missingClassNameCount++;
      continue;
    }

    if (!classToStudentsMap.has(normClass)) {
      classToStudentsMap.set(normClass, new Set());
    }
    classToStudentsMap.get(normClass)!.add(normStudentId);
  }

  const potentialClashingSessions = allSessions.filter((sess) => {
    if (ignoreSessionId && sess.id === ignoreSessionId) return false;
    if (sess.date !== targetDate) return false;
    return sess.slotIds.some((s) => targetSlotIds.includes(s));
  });

  for (const session of potentialClashingSessions) {
    const normSessionClass = normalizeIdentifier(session.className);
    const studentsInSession = classToStudentsMap.get(normSessionClass);
    if (!studentsInSession) continue;

    const overlappingSlots = session.slotIds.filter((s) => targetSlotIds.includes(s));

    for (const normStudentId of normalizedTargetIds) {
      if (studentsInSession.has(normStudentId)) {
        const studentInfo = studentMap.get(normStudentId);
        const displayId = studentInfo?.studentId || normStudentId;
        const displayName = studentInfo?.fullName || `Sinh viên ${displayId}`;

        const alreadyRecorded = conflicts.some(
          (c) =>
            normalizeIdentifier(c.studentId) === normStudentId &&
            c.conflictingSession.id === session.id
        );
        if (!alreadyRecorded) {
          conflicts.push({
            studentId: displayId,
            fullName: displayName,
            conflictingSession: session,
            conflictingSlotIds: overlappingSlots,
          });
        }
      }
    }
  }

  return {
    conflicts,
    missingClassNameCount,
    inactiveSkippedCount,
  };
}

export function checkStudentConflicts(
  targetStudentIds: string[],
  targetDate: string,
  targetSlotIds: number[],
  allSessions: ScheduleSession[],
  allStudents: RescheduleStudent[],
  ignoreSessionId?: string
): StudentConflictDetail[] {
  return checkStudentConflictsDetailed(
    targetStudentIds,
    targetDate,
    targetSlotIds,
    allSessions,
    allStudents,
    ignoreSessionId,
    true
  ).conflicts;
}
