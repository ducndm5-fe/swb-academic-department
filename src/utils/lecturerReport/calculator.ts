/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  CalculationResult,
  FilterSettings,
  LecturerRecord,
  LecturerSummary,
  NoteStore,
  OvertimeStore,
  ScheduleRecord,
  TeachingAdjustment,
  TeachingDeduction,
  TeachingReportRecord,
  TeachingSession,
} from '../../types/lecturerReport';
import { formatDisplayDateVN, parseScheduleDate, formatLocalDateToISO } from './dateUtils';
import { SPECIAL_LECTURER_MAPPING, KNOWN_LECTURER_FALLBACKS } from './constants';
import { makeAdjustmentKey, toISODate } from '../../services/lecturerReportService';

export type LecturerType = 'GC' | 'Major';

export function getLecturerType(major?: string | null): LecturerType {
  return (major || '').trim().toUpperCase() === 'GC' ? 'GC' : 'Major';
}

export function normalizeLecturerHandle(raw?: string | null): string {
  if (!raw) return '';
  return String(raw).toLowerCase().trim().split('@')[0].trim();
}

export function normalizeLecturerName(name?: string | null): string {
  if (!name) return '';
  return String(name)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/\b(mr|ms|mrs|dr|prof)\.?\s*/gi, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function pickPreferredMajor(a?: string, b?: string): string | undefined {
  const cleanA = (a || '').trim();
  const cleanB = (b || '').trim();
  if (cleanA.toUpperCase() === 'GC') return 'GC';
  if (cleanB.toUpperCase() === 'GC') return 'GC';
  return cleanA || cleanB || undefined;
}

export interface LecturerLookupIndex {
  byHandle: Map<string, LecturerRecord>;
  byName: Map<string, LecturerRecord>;
}

export function buildLecturerIndex(lecturers: LecturerRecord[]): LecturerLookupIndex {
  const byHandle = new Map<string, LecturerRecord>();
  const byName = new Map<string, LecturerRecord>();

  for (const [key, val] of Object.entries(SPECIAL_LECTURER_MAPPING)) {
    const k = normalizeLecturerHandle(key);
    if (!k) continue;
    byHandle.set(k, {
      fullName: val.fullName,
      localUser: k,
      emailFpt: val.emailFpt,
      title: val.title,
      isFallback: true,
    });
  }

  for (const [key, val] of Object.entries(KNOWN_LECTURER_FALLBACKS)) {
    const k = normalizeLecturerHandle(key);
    if (!k || byHandle.has(k)) continue;
    byHandle.set(k, {
      fullName: val,
      localUser: k,
      isFallback: true,
    });
  }

  const mergeIntoHandleMap = (key: string, record: LecturerRecord) => {
    if (!key) return;
    const existing = byHandle.get(key);
    if (!existing) {
      byHandle.set(key, record);
      return;
    }
    const existingIsSpecial = Boolean(SPECIAL_LECTURER_MAPPING[key]);
    const recHandle = normalizeLecturerHandle(record.localUser);
    const hasRealIncomingName =
      Boolean(record.fullName) && normalizeLecturerHandle(record.fullName) !== recHandle;
    const hasRealExistingName =
      Boolean(existing.fullName) && normalizeLecturerHandle(existing.fullName) !== key;

    byHandle.set(key, {
      ...existing,
      ...record,
      localUser: existingIsSpecial ? existing.localUser : record.localUser || existing.localUser,
      fullName:
        existingIsSpecial && hasRealExistingName
          ? existing.fullName
          : hasRealIncomingName
          ? record.fullName
          : existing.fullName,
      emailFpt: record.emailFpt || existing.emailFpt,
      email: record.email || existing.email,
      emailAu: record.emailAu || existing.emailAu,
      major: pickPreferredMajor(existing.major, record.major),
      isFallback:
        record.isFallback === false || existing.isFallback === false
          ? false
          : Boolean(record.isFallback ?? existing.isFallback),
    });
  };

  for (const l of lecturers) {
    const handleKeys = new Set<string>();
    const addKey = (raw?: string | null) => {
      if (!raw) return;
      const lower = String(raw).toLowerCase().trim();
      if (lower) handleKeys.add(lower);
      const prefix = normalizeLecturerHandle(raw);
      if (prefix) handleKeys.add(prefix);
    };

    addKey(l.localUser);
    addKey(l.emailFpt);
    addKey(l.email);
    addKey(l.emailAu);
    if (Array.isArray(l.aliases)) {
      for (const alias of l.aliases) {
        addKey(alias);
      }
    }

    for (const key of handleKeys) {
      mergeIntoHandleMap(key, l);
    }

    const normName = normalizeLecturerName(l.fullName);
    const cleanLocal = normalizeLecturerHandle(l.localUser);
    if (normName && normName !== cleanLocal) {
      const existingByName = byName.get(normName);
      if (!existingByName) {
        byName.set(normName, l);
      } else {
        byName.set(normName, {
          ...existingByName,
          ...l,
          major: pickPreferredMajor(existingByName.major, l.major),
          emailFpt: existingByName.emailFpt || l.emailFpt,
          email: existingByName.email || l.email,
          emailAu: existingByName.emailAu || l.emailAu,
        });
      }
    }
  }

  for (const [key, rec] of byHandle.entries()) {
    const normName = normalizeLecturerName(rec.fullName);
    if (!normName) continue;
    const matchedByName = byName.get(normName);
    if (!matchedByName) continue;
    const mergedMajor = pickPreferredMajor(rec.major, matchedByName.major);
    if (mergedMajor !== rec.major || (!rec.emailFpt && matchedByName.emailFpt)) {
      byHandle.set(key, {
        ...rec,
        major: mergedMajor,
        emailFpt: rec.emailFpt || matchedByName.emailFpt,
        email: rec.email || matchedByName.email,
        emailAu: rec.emailAu || matchedByName.emailAu,
      });
    }
  }

  return { byHandle, byName };
}

export function resolveLecturerRecord(
  index: LecturerLookupIndex,
  localUserOrEmail?: string | null,
  fullNameHint?: string | null
): {
  localUser: string;
  fullName: string;
  emailFpt?: string;
  major?: string;
  lecturerType: LecturerType;
  isFallback?: boolean;
} {
  const rawLower = (localUserOrEmail || '').toLowerCase().trim();
  const cleanUser = normalizeLecturerHandle(localUserOrEmail);

  const handleMatch =
    (cleanUser ? index.byHandle.get(cleanUser) : undefined) ||
    (rawLower ? index.byHandle.get(rawLower) : undefined);

  const candidateNames = [
    handleMatch?.fullName,
    cleanUser ? SPECIAL_LECTURER_MAPPING[cleanUser]?.fullName : undefined,
    cleanUser ? KNOWN_LECTURER_FALLBACKS[cleanUser] : undefined,
    fullNameHint,
  ].filter((n): n is string => Boolean(n && n.trim()));

  let nameMatch: LecturerRecord | undefined;
  for (const candidate of candidateNames) {
    const norm = normalizeLecturerName(candidate);
    if (!norm) continue;
    const found = index.byName.get(norm);
    if (found) {
      nameMatch = found;
      break;
    }
  }

  const major = pickPreferredMajor(handleMatch?.major, nameMatch?.major);
  const fullName =
    candidateNames.find((n) => normalizeLecturerHandle(n) !== cleanUser) ||
    handleMatch?.fullName ||
    nameMatch?.fullName ||
    cleanUser;

  const isFallback =
    handleMatch?.isFallback === true ||
    (!handleMatch &&
      Boolean(
        cleanUser &&
          (SPECIAL_LECTURER_MAPPING[cleanUser] || KNOWN_LECTURER_FALLBACKS[cleanUser])
      ));

  return {
    localUser: handleMatch?.localUser || cleanUser || nameMatch?.localUser || '',
    fullName,
    emailFpt: handleMatch?.emailFpt || nameMatch?.emailFpt,
    major,
    lecturerType: getLecturerType(major),
    isFallback,
  };
}

export function calculateTeachingHours(
  schedules: ScheduleRecord[],
  lecturers: LecturerRecord[],
  filter: FilterSettings,
  overtimeStore: OvertimeStore = {},
  manualSessions: TeachingSession[] = [],
  noteStore: NoteStore = {},
  adjustmentsMap?: Map<string, TeachingAdjustment>,
  excludedStore: Record<string, boolean> = {},
  deductionsMap?: Map<string, TeachingDeduction>
): CalculationResult {
  const lecturerIndex = buildLecturerIndex(lecturers);

  const allClassSet = new Set<string>();
  for (const s of schedules) {
    if (s.className) allClassSet.add(s.className);
  }
  for (const m of manualSessions) {
    if (m.className) allClassSet.add(m.className);
  }
  const allClasses = Array.from(allClassSet).sort();

  const fromTime = filter.fromDate
    ? new Date(`${filter.fromDate}T00:00:00`).getTime()
    : -Infinity;
  const toTime = filter.toDate
    ? new Date(`${filter.toDate}T23:59:59`).getTime()
    : Infinity;

  const selectedClassSet = new Set(filter.selectedClasses || []);
  const selectedLecturerSet = new Set(
    (filter.selectedLecturers || []).map((u) => u.toLowerCase().trim().split('@')[0])
  );

  interface SessionBuilder {
    id: string;
    originalId?: string;
    manualSessionId?: string;
    lecturerUser: string;
    dateFormatted: string;
    parsedDate: Date;
    className: string;
    slots: string[];
    isManual?: boolean;
    manualOvertime?: number;
    manualNote?: string;
  }

  const lecturerSessionsMap = new Map<string, Map<string, SessionBuilder>>();

  const addSlotToLecturer = (user: string, sched: ScheduleRecord) => {
    let cleanUser = user.toLowerCase().trim();
    if (cleanUser.includes('@')) {
      cleanUser = cleanUser.split('@')[0].trim();
    }
    if (!cleanUser) return;

    if (!lecturerSessionsMap.has(cleanUser)) {
      lecturerSessionsMap.set(cleanUser, new Map());
    }

    const userMap = lecturerSessionsMap.get(cleanUser)!;
    const sessionDate =
      sched.parsedDate instanceof Date && !isNaN(sched.parsedDate.getTime())
        ? sched.parsedDate
        : parseScheduleDate(sched.dateRaw || sched.dateFormatted).date ||
          (sched.dateRaw ? new Date(sched.dateRaw) : new Date());

    const dateIso = formatLocalDateToISO(sessionDate) || toISODate(sched.dateFormatted);
    const sessionKey = `${cleanUser}_${dateIso}_${sched.className}`;

    if (!userMap.has(sessionKey)) {
      userMap.set(sessionKey, {
        id: sessionKey,
        lecturerUser: cleanUser,
        dateFormatted: sched.dateFormatted,
        parsedDate: sessionDate,
        className: sched.className,
        slots: [sched.slot],
        isManual: false,
      });
    } else {
      const existing = userMap.get(sessionKey)!;
      if (!existing.slots.includes(sched.slot)) {
        existing.slots.push(sched.slot);
      }
    }
  };

  let totalSessionsCount = 0;

  for (const sched of schedules) {
    if (selectedClassSet.size > 0 && !selectedClassSet.has(sched.className)) {
      continue;
    }

    const sessionDate =
      sched.parsedDate instanceof Date && !isNaN(sched.parsedDate.getTime())
        ? sched.parsedDate
        : parseScheduleDate(sched.dateRaw || sched.dateFormatted).date ||
          (sched.dateRaw ? new Date(sched.dateRaw) : null);

    if (sessionDate && !isNaN(sessionDate.getTime())) {
      const time = sessionDate.getTime();
      if (time < fromTime || time > toTime) {
        continue;
      }
    }

    if (sched.lecturer1) {
      const u1 = sched.lecturer1.toLowerCase().trim().split('@')[0];
      if (selectedLecturerSet.size === 0 || selectedLecturerSet.has(u1)) {
        addSlotToLecturer(sched.lecturer1, sched);
        totalSessionsCount++;
      }
    }

    if (sched.lecturer2 && sched.lecturer2 !== sched.lecturer1) {
      const u2 = sched.lecturer2.toLowerCase().trim().split('@')[0];
      if (selectedLecturerSet.size === 0 || selectedLecturerSet.has(u2)) {
        addSlotToLecturer(sched.lecturer2, sched);
        totalSessionsCount++;
      }
    }
  }

  for (let manualIdx = 0; manualIdx < manualSessions.length; manualIdx++) {
    const manual = manualSessions[manualIdx];
    const cleanUser = manual.lecturerUser.toLowerCase().trim().split('@')[0];
    if (selectedLecturerSet.size > 0 && !selectedLecturerSet.has(cleanUser)) {
      continue;
    }
    if (selectedClassSet.size > 0 && !selectedClassSet.has(manual.className)) {
      continue;
    }

    const { date } = parseScheduleDate(manual.dateFormatted);
    const parsedD = manual.parsedDate instanceof Date && !isNaN(manual.parsedDate.getTime())
      ? manual.parsedDate
      : date || new Date(0);

    if (parsedD && !isNaN(parsedD.getTime()) && parsedD.getTime() !== 0) {
      const time = parsedD.getTime();
      if (time < fromTime || time > toTime) {
        continue;
      }
    }

    if (!lecturerSessionsMap.has(cleanUser)) {
      lecturerSessionsMap.set(cleanUser, new Map());
    }

    const userMap = lecturerSessionsMap.get(cleanUser)!;
    const dateIso = formatLocalDateToISO(parsedD) || toISODate(manual.dateFormatted);
    const canonicalKey = `${cleanUser}_${dateIso}_${manual.className}`;

    let manualKey = manual.manualSessionId
      ? `manual_${manual.manualSessionId}`
      : manual.id && manual.id !== canonicalKey
      ? manual.id
      : `manual_${canonicalKey}_${manualIdx}`;

    while (userMap.has(manualKey)) {
      manualKey = `${manualKey}_${manualIdx}`;
    }

    userMap.set(manualKey, {
      id: manualKey,
      originalId: manual.id,
      manualSessionId: manual.manualSessionId,
      lecturerUser: cleanUser,
      dateFormatted: manual.dateFormatted || formatDisplayDateVN(dateIso).replace(/\//g, '-'),
      parsedDate: parsedD,
      className: manual.className,
      slots: manual.slots && manual.slots.length > 0 ? manual.slots : [manual.className === 'GENERAL' ? 'GENERAL' : 'COD'],
      isManual: true,
      manualOvertime: manual.overtimeHours,
      manualNote: manual.note,
    });
    totalSessionsCount++;
  }

  const lecturerSummaries: LecturerSummary[] = [];

  for (const [user, sessionMap] of lecturerSessionsMap.entries()) {
    const cleanUser = normalizeLecturerHandle(user);
    const resolvedMeta = resolveLecturerRecord(lecturerIndex, user);
    const fullName = resolvedMeta.fullName || user;
    const resolvedLocalUser = resolvedMeta.localUser || cleanUser;
    const lecturerMeta = resolvedMeta;

    const sessions: TeachingSession[] = [];
    const excludedSessions: TeachingSession[] = [];
    const allSessions: TeachingSession[] = [];
    let officialHours = 0;
    let overtimeHours = 0;
    let dbOfficialHours = 0;
    let hiddenOfficialHours = 0;
    let hiddenCount = 0;

    const builders = Array.from(sessionMap.values());
    builders.sort((a, b) => b.parsedDate.getTime() - a.parsedDate.getTime());

    for (const b of builders) {
      const isManual = b.isManual || false;
      const sessionOfficial = isManual ? 0 : b.slots.length;
      const sessionKey = b.id;

      const sessionDateIso =
        b.parsedDate instanceof Date && !isNaN(b.parsedDate.getTime())
          ? formatLocalDateToISO(b.parsedDate)
          : toISODate(b.dateFormatted);
      const adjKey = makeAdjustmentKey(cleanUser, sessionDateIso, b.className);
      const altKey = `${cleanUser}_${sessionDateIso}_${b.className}`;
      const globalAdj = adjustmentsMap?.get(adjKey);
      const globalDed = deductionsMap?.get(adjKey);

      const isExplicitlyKept = isManual
        ? excludedStore[sessionKey] === false
        : excludedStore[sessionKey] === false ||
          excludedStore[altKey] === false ||
          excludedStore[adjKey] === false;

      const isExcluded = isManual
        ? Boolean(
            !isExplicitlyKept &&
              (excludedStore[sessionKey] === true ||
                (b.originalId ? excludedStore[b.originalId] === true : false))
          )
        : !isExplicitlyKept &&
          Boolean(
            excludedStore[sessionKey] === true ||
              excludedStore[altKey] === true ||
              excludedStore[adjKey] === true ||
              Boolean(globalDed)
          );

      if (!isManual) {
        dbOfficialHours += sessionOfficial;
        if (isExcluded) {
          hiddenOfficialHours += sessionOfficial;
          hiddenCount++;
        }
      }

      let sessionOvertime = 0;
      let isOvertimePrefilled = false;

      if (isManual) {
        if (overtimeStore[sessionKey] !== undefined) {
          sessionOvertime = overtimeStore[sessionKey];
        } else if (b.originalId && overtimeStore[b.originalId] !== undefined) {
          sessionOvertime = overtimeStore[b.originalId];
        } else {
          sessionOvertime = b.manualOvertime || 0;
        }
      } else {
        if (overtimeStore[sessionKey] !== undefined) {
          sessionOvertime = overtimeStore[sessionKey];
        } else if (overtimeStore[altKey] !== undefined) {
          sessionOvertime = overtimeStore[altKey];
        } else if (globalAdj && globalAdj.overtime_hours !== undefined && globalAdj.overtime_hours !== null) {
          sessionOvertime = Number(globalAdj.overtime_hours) || 0;
          if (sessionOvertime > 0) isOvertimePrefilled = true;
        } else {
          sessionOvertime = b.manualOvertime || 0;
        }
      }

      let sessionNote = '';
      let isNotePrefilled = false;

      if (isManual) {
        if (noteStore[sessionKey] !== undefined) {
          sessionNote = noteStore[sessionKey];
        } else if (b.originalId && noteStore[b.originalId] !== undefined) {
          sessionNote = noteStore[b.originalId];
        } else {
          sessionNote = b.manualNote || '';
        }
      } else {
        if (noteStore[sessionKey] !== undefined) {
          sessionNote = noteStore[sessionKey];
        } else if (noteStore[altKey] !== undefined) {
          sessionNote = noteStore[altKey];
        } else if (globalAdj && globalAdj.note !== undefined && globalAdj.note !== null) {
          sessionNote = globalAdj.note || '';
          if (sessionNote.trim() !== '') isNotePrefilled = true;
        } else if (isExcluded && globalDed?.note) {
          sessionNote = globalDed.note;
          isNotePrefilled = true;
        } else {
          sessionNote = b.manualNote || '';
        }
      }

      const isPrefilledFromGlobal = isOvertimePrefilled || isNotePrefilled;

      if (!isExcluded) {
        officialHours += sessionOfficial;
        overtimeHours += sessionOvertime;
      }

      const sessionObj: TeachingSession = {
        id: sessionKey,
        manualSessionId: b.manualSessionId,
        lecturerUser: resolvedLocalUser,
        dateFormatted: b.dateFormatted,
        parsedDate: b.parsedDate,
        className: b.className,
        slots: b.slots,
        officialHours: sessionOfficial,
        overtimeHours: sessionOvertime,
        note: sessionNote,
        isManual,
        isPrefilledFromGlobal,
        isExcluded,
      };

      allSessions.push(sessionObj);
      if (isExcluded) {
        excludedSessions.push(sessionObj);
      } else {
        sessions.push(sessionObj);
      }
    }

    const totalHours = officialHours + overtimeHours;
    const hasDiscrepancy = dbOfficialHours !== officialHours;

    if (totalHours > 0 || sessions.length > 0 || excludedSessions.length > 0) {
      lecturerSummaries.push({
        stt: 0,
        localUser: resolvedLocalUser,
        fullName,
        emailFpt: lecturerMeta?.emailFpt,
        major: lecturerMeta?.major,
        lecturerType: getLecturerType(lecturerMeta?.major),
        officialHours,
        overtimeHours,
        totalHours,
        dbOfficialHours,
        hiddenOfficialHours,
        hiddenCount,
        hasDiscrepancy,
        sessions,
        excludedSessions,
        allSessions,
      });
    }
  }

  lecturerSummaries.sort((a, b) => {
    if (b.totalHours !== a.totalHours) {
      return b.totalHours - a.totalHours;
    }
    return a.fullName.localeCompare(b.fullName);
  });

  lecturerSummaries.forEach((l, idx) => {
    l.stt = idx + 1;
  });

  const totalOfficialHours = lecturerSummaries.reduce((sum, l) => sum + l.officialHours, 0);
  const totalOvertimeHours = lecturerSummaries.reduce((sum, l) => sum + l.overtimeHours, 0);
  const grandTotalHours = totalOfficialHours + totalOvertimeHours;
  const dbTotalOfficialHours = lecturerSummaries.reduce((sum, l) => sum + l.dbOfficialHours, 0);
  const totalHiddenCount = lecturerSummaries.reduce((sum, l) => sum + l.hiddenCount, 0);
  const hasAnyDiscrepancy = dbTotalOfficialHours !== totalOfficialHours;

  const periodText = `${formatDisplayDateVN(filter.fromDate)} – ${formatDisplayDateVN(filter.toDate)}`;

  return {
    periodText,
    fromDate: filter.fromDate,
    toDate: filter.toDate,
    totalOfficialHours,
    totalOvertimeHours,
    grandTotalHours,
    dbTotalOfficialHours,
    totalHiddenCount,
    hasAnyDiscrepancy,
    lecturers: lecturerSummaries,
    allClasses,
    activeClassCount: filter.selectedClasses.length,
    totalSessionsCount,
  };
}

export interface LecturerFilterOption {
  localUser: string;
  fullName: string;
  major?: string;
  lecturerType: LecturerType;
  isFallback?: boolean;
}

export function getCrossFilterOptions(
  schedules: ScheduleRecord[],
  lecturers: LecturerRecord[],
  selectedClasses: string[],
  selectedLecturers: string[],
  manualSessions: TeachingSession[] = []
): {
  allLecturers: LecturerFilterOption[];
  availableLecturers: LecturerFilterOption[];
  allClasses: string[];
  availableClasses: string[];
} {
  const lecturerIndex = buildLecturerIndex(lecturers);

  const allClassSet = new Set<string>();
  const allLecturerUserSet = new Set<string>();

  for (const s of schedules) {
    if (s.className) allClassSet.add(s.className);
    if (s.lecturer1) {
      const u1 = normalizeLecturerHandle(s.lecturer1);
      if (u1) allLecturerUserSet.add(u1);
    }
    if (s.lecturer2) {
      const u2 = normalizeLecturerHandle(s.lecturer2);
      if (u2) allLecturerUserSet.add(u2);
    }
  }

  for (const m of manualSessions) {
    if (m.className) allClassSet.add(m.className);
    if (m.lecturerUser) {
      const u = normalizeLecturerHandle(m.lecturerUser);
      if (u) allLecturerUserSet.add(u);
    }
  }

  for (const l of lecturers) {
    if (l.localUser) {
      const u = normalizeLecturerHandle(l.localUser);
      if (u) allLecturerUserSet.add(u);
    }
  }

  const allClasses = Array.from(allClassSet).sort();

  const allLecturers: LecturerFilterOption[] = Array.from(allLecturerUserSet)
    .map((user) => {
      const resolved = resolveLecturerRecord(lecturerIndex, user);
      return {
        localUser: user,
        fullName: resolved.fullName || user,
        major: resolved.major,
        lecturerType: resolved.lecturerType,
        isFallback: resolved.isFallback,
      };
    })
    .sort((a, b) => {
      const aFb = a.isFallback ? 1 : 0;
      const bFb = b.isFallback ? 1 : 0;
      if (aFb !== bFb) return aFb - bFb;
      return a.fullName.localeCompare(b.fullName);
    });

  const selectedLecSet = new Set(
    selectedLecturers.map((u) => u.toLowerCase().trim().split('@')[0])
  );
  let availableClasses: string[] = [];
  if (selectedLecSet.size === 0) {
    availableClasses = allClasses;
  } else {
    const classSet = new Set<string>();
    for (const s of schedules) {
      const u1 = s.lecturer1 ? s.lecturer1.toLowerCase().trim().split('@')[0] : '';
      const u2 = s.lecturer2 ? s.lecturer2.toLowerCase().trim().split('@')[0] : '';
      if ((u1 && selectedLecSet.has(u1)) || (u2 && selectedLecSet.has(u2))) {
        if (s.className) classSet.add(s.className);
      }
    }
    for (const m of manualSessions) {
      const u = m.lecturerUser ? m.lecturerUser.toLowerCase().trim().split('@')[0] : '';
      if (u && selectedLecSet.has(u) && m.className) {
        classSet.add(m.className);
      }
    }
    availableClasses = Array.from(classSet).sort();
  }

  const selectedClassSet = new Set(selectedClasses);
  let availableLecturers: LecturerFilterOption[] = [];
  if (selectedClassSet.size === 0) {
    availableLecturers = allLecturers;
  } else {
    const lecSet = new Set<string>();
    for (const s of schedules) {
      if (s.className && selectedClassSet.has(s.className)) {
        if (s.lecturer1) {
          const u1 = s.lecturer1.toLowerCase().trim().split('@')[0];
          if (u1) lecSet.add(u1);
        }
        if (s.lecturer2) {
          const u2 = s.lecturer2.toLowerCase().trim().split('@')[0];
          if (u2) lecSet.add(u2);
        }
      }
    }
    for (const m of manualSessions) {
      if (m.className && selectedClassSet.has(m.className) && m.lecturerUser) {
        const u = m.lecturerUser.toLowerCase().trim().split('@')[0];
        if (u) lecSet.add(u);
      }
    }
    availableLecturers = Array.from(lecSet)
      .map((user) => {
        const resolved = resolveLecturerRecord(lecturerIndex, user);
        return {
          localUser: user,
          fullName: resolved.fullName || user,
          major: resolved.major,
          lecturerType: resolved.lecturerType,
          isFallback: resolved.isFallback,
        };
      })
      .sort((a, b) => {
        const aFb = a.isFallback ? 1 : 0;
        const bFb = b.isFallback ? 1 : 0;
        if (aFb !== bFb) return aFb - bFb;
        return a.fullName.localeCompare(b.fullName);
      });
  }

  return {
    allLecturers,
    availableLecturers,
    allClasses,
    availableClasses,
  };
}

export function buildSnapshotCalculationResult(
  report: TeachingReportRecord,
  sessions: TeachingSession[],
  lecturers: LecturerRecord[]
): CalculationResult {
  const lecturerIndex = buildLecturerIndex(lecturers);

  const sessionsByLecturer = new Map<string, TeachingSession[]>();
  for (const s of sessions) {
    const cleanUser = s.lecturerUser.toLowerCase().trim().split('@')[0];
    if (!sessionsByLecturer.has(cleanUser)) {
      sessionsByLecturer.set(cleanUser, []);
    }
    sessionsByLecturer.get(cleanUser)!.push(s);
  }

  const lecturerSummaries: LecturerSummary[] = [];

  for (const [user, userSessions] of sessionsByLecturer.entries()) {
    const sortedSessions = [...userSessions].sort((a, b) => {
      const ta = a.parsedDate instanceof Date && !isNaN(a.parsedDate.getTime()) ? a.parsedDate.getTime() : 0;
      const tb = b.parsedDate instanceof Date && !isNaN(b.parsedDate.getTime()) ? b.parsedDate.getTime() : 0;
      return tb - ta;
    });
    const activeSessions = sortedSessions.filter((s) => !s.isExcluded);
    const excludedSessions = sortedSessions.filter((s) => s.isExcluded);

    const officialHours = activeSessions.reduce((sum, s) => sum + (s.officialHours || 0), 0);
    const overtimeHours = activeSessions.reduce((sum, s) => sum + (s.overtimeHours || 0), 0);
    const totalHours = officialHours + overtimeHours;

    const dbOfficialHours = sortedSessions
      .filter((s) => !s.isManual)
      .reduce((sum, s) => sum + (s.officialHours || 0), 0);
    const hiddenOfficialHours = excludedSessions
      .filter((s) => !s.isManual)
      .reduce((sum, s) => sum + (s.officialHours || 0), 0);
    const hiddenCount = excludedSessions.filter((s) => !s.isManual).length;
    const hasDiscrepancy = hiddenCount > 0 || dbOfficialHours !== officialHours;

    const meta = resolveLecturerRecord(lecturerIndex, user);
    const fullName = meta.fullName || user;
    const emailFpt = meta.emailFpt;

    lecturerSummaries.push({
      stt: 0,
      localUser: user,
      fullName,
      emailFpt,
      major: meta.major,
      lecturerType: meta.lecturerType,
      officialHours,
      overtimeHours,
      totalHours,
      dbOfficialHours,
      hiddenOfficialHours,
      hiddenCount,
      hasDiscrepancy,
      sessions: activeSessions,
      excludedSessions,
      allSessions: sortedSessions,
    });
  }

  lecturerSummaries.sort((a, b) => {
    if (b.totalHours !== a.totalHours) {
      return b.totalHours - a.totalHours;
    }
    return a.fullName.localeCompare(b.fullName);
  });

  lecturerSummaries.forEach((l, idx) => {
    l.stt = idx + 1;
  });

  const totalOfficialHours =
    report.official_hours !== undefined
      ? report.official_hours
      : lecturerSummaries.reduce((sum, l) => sum + l.officialHours, 0);

  const totalOvertimeHours =
    report.overtime_hours !== undefined
      ? report.overtime_hours
      : lecturerSummaries.reduce((sum, l) => sum + l.overtimeHours, 0);

  const grandTotalHours =
    report.total_hours !== undefined
      ? report.total_hours
      : totalOfficialHours + totalOvertimeHours;

  const dbTotalOfficialHours = lecturerSummaries.reduce((sum, l) => sum + l.dbOfficialHours, 0);
  const totalHiddenCount = lecturerSummaries.reduce((sum, l) => sum + l.hiddenCount, 0);
  const hasAnyDiscrepancy = dbTotalOfficialHours !== totalOfficialHours;

  const allClasses = Array.from(
    new Set(sessions.map((s) => s.className).filter(Boolean))
  ).sort();

  const periodText = `${formatDisplayDateVN(report.from_date)} – ${formatDisplayDateVN(report.to_date)}`;

  return {
    periodText,
    fromDate: report.from_date,
    toDate: report.to_date,
    totalOfficialHours,
    totalOvertimeHours,
    grandTotalHours,
    dbTotalOfficialHours,
    totalHiddenCount,
    hasAnyDiscrepancy,
    lecturers: lecturerSummaries,
    allClasses,
    activeClassCount: report.filters?.selectedClasses?.length || 0,
    totalSessionsCount: sessions.length,
  };
}
