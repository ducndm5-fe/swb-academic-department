/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  CodReconciliationDiff,
  CodReconciliationResult,
  NoteStore,
  OvertimeStore,
  TeachingReportRecord,
  TeachingSession,
  UnsavedChangeItem,
  UnsavedChangesSummary,
} from '../../types/lecturerReport';
import { formatDisplayDateVN, formatLocalDateToISO, toISODateString } from './dateUtils';

function normalizeUser(user: string): string {
  return (user || '').toLowerCase().trim().split('@')[0];
}

function resolveSessionIsoDate(s: TeachingSession): string {
  if (s.parsedDate instanceof Date && !isNaN(s.parsedDate.getTime()) && s.parsedDate.getTime() !== 0) {
    return formatLocalDateToISO(s.parsedDate);
  }
  return toISODateString(s.dateFormatted);
}

export function reconcileReportCodWithPrevious(
  currentSessions: TeachingSession[],
  previousSessions: TeachingSession[],
  previousReport: Pick<TeachingReportRecord, 'id' | 'name' | 'updated_at' | 'overtime_hours'>
): CodReconciliationResult {
  const activeCurrent = currentSessions.filter((s) => !s.isExcluded);
  const activePrevious = previousSessions.filter((s) => !s.isExcluded);

  const currentTotalCod = activeCurrent.reduce((sum, s) => sum + (Number(s.overtimeHours) || 0), 0);
  const previousTotalCod = activePrevious.reduce((sum, s) => sum + (Number(s.overtimeHours) || 0), 0);

  const diffs: CodReconciliationDiff[] = [];

  const officialCurrentMap = new Map<string, TeachingSession>();
  for (const s of activeCurrent) {
    if (s.isManual) continue;
    const key = `${normalizeUser(s.lecturerUser)}::${resolveSessionIsoDate(s)}::${s.className.trim()}`;
    officialCurrentMap.set(key, s);
  }

  const officialPrevMap = new Map<string, TeachingSession>();
  for (const s of activePrevious) {
    if (s.isManual) continue;
    const key = `${normalizeUser(s.lecturerUser)}::${resolveSessionIsoDate(s)}::${s.className.trim()}`;
    officialPrevMap.set(key, s);
  }

  const allOfficialKeys = new Set([...officialCurrentMap.keys(), ...officialPrevMap.keys()]);
  for (const key of allOfficialKeys) {
    const cur = officialCurrentMap.get(key);
    const prev = officialPrevMap.get(key);
    const curCod = Number(cur?.overtimeHours) || 0;
    const prevCod = Number(prev?.overtimeHours) || 0;

    if (Math.abs(curCod - prevCod) > 0.001) {
      const ref = cur || prev!;
      const isoDate = resolveSessionIsoDate(ref);
      diffs.push({
        key: `official::${key}`,
        lecturerUser: normalizeUser(ref.lecturerUser),
        sessionDate: isoDate,
        dateFormatted: ref.dateFormatted || formatDisplayDateVN(isoDate),
        className: ref.className,
        isManual: false,
        previousCod: prevCod,
        currentCod: curCod,
        diffHours: curCod - prevCod,
        status: prevCod === 0 ? 'added_in_current' : curCod === 0 ? 'missing_in_current' : 'changed',
        note: cur?.note || prev?.note || '',
      });
    }
  }

  const manualCurrent = activeCurrent.filter((s) => s.isManual);
  const manualPrevious = activePrevious.filter((s) => s.isManual);

  const matchedCurrentIdx = new Set<number>();
  const matchedPrevIdx = new Set<number>();

  for (let pi = 0; pi < manualPrevious.length; pi++) {
    const prev = manualPrevious[pi];
    if (!prev.manualSessionId) continue;
    const ci = manualCurrent.findIndex(
      (cur, idx) => !matchedCurrentIdx.has(idx) && cur.manualSessionId === prev.manualSessionId
    );
    if (ci !== -1) {
      matchedPrevIdx.add(pi);
      matchedCurrentIdx.add(ci);
      const cur = manualCurrent[ci];
      const curCod = Number(cur.overtimeHours) || 0;
      const prevCod = Number(prev.overtimeHours) || 0;
      if (Math.abs(curCod - prevCod) > 0.001) {
        const isoDate = resolveSessionIsoDate(cur);
        diffs.push({
          key: `manual::${cur.id}`,
          lecturerUser: normalizeUser(cur.lecturerUser),
          sessionDate: isoDate,
          dateFormatted: cur.dateFormatted || formatDisplayDateVN(isoDate),
          className: cur.className,
          isManual: true,
          previousCod: prevCod,
          currentCod: curCod,
          diffHours: curCod - prevCod,
          status: 'changed',
          note: cur.note || prev.note || '',
        });
      }
    }
  }

  for (let pi = 0; pi < manualPrevious.length; pi++) {
    if (matchedPrevIdx.has(pi)) continue;
    const prev = manualPrevious[pi];
    const pUser = normalizeUser(prev.lecturerUser);
    const pDate = resolveSessionIsoDate(prev);
    const pClass = prev.className.trim();
    const pCod = Number(prev.overtimeHours) || 0;
    const pNote = (prev.note || '').trim();

    const ci = manualCurrent.findIndex((cur, idx) => {
      if (matchedCurrentIdx.has(idx)) return false;
      return (
        normalizeUser(cur.lecturerUser) === pUser &&
        resolveSessionIsoDate(cur) === pDate &&
        cur.className.trim() === pClass &&
        Math.abs((Number(cur.overtimeHours) || 0) - pCod) <= 0.001 &&
        (cur.note || '').trim() === pNote
      );
    });

    if (ci !== -1) {
      matchedPrevIdx.add(pi);
      matchedCurrentIdx.add(ci);
    }
  }

  for (let pi = 0; pi < manualPrevious.length; pi++) {
    if (matchedPrevIdx.has(pi)) continue;
    const prev = manualPrevious[pi];
    const pUser = normalizeUser(prev.lecturerUser);
    const pDate = resolveSessionIsoDate(prev);
    const pClass = prev.className.trim();
    const pCod = Number(prev.overtimeHours) || 0;

    const ci = manualCurrent.findIndex((cur, idx) => {
      if (matchedCurrentIdx.has(idx)) return false;
      return (
        normalizeUser(cur.lecturerUser) === pUser &&
        resolveSessionIsoDate(cur) === pDate &&
        cur.className.trim() === pClass &&
        Math.abs((Number(cur.overtimeHours) || 0) - pCod) <= 0.001
      );
    });

    if (ci !== -1) {
      matchedPrevIdx.add(pi);
      matchedCurrentIdx.add(ci);
    }
  }

  for (let pi = 0; pi < manualPrevious.length; pi++) {
    if (matchedPrevIdx.has(pi)) continue;
    const prev = manualPrevious[pi];
    const prevCod = Number(prev.overtimeHours) || 0;
    const isoDate = resolveSessionIsoDate(prev);
    diffs.push({
      key: `manual_prev_${pi}_${prev.id}`,
      lecturerUser: normalizeUser(prev.lecturerUser),
      sessionDate: isoDate,
      dateFormatted: prev.dateFormatted || formatDisplayDateVN(isoDate),
      className: prev.className,
      isManual: true,
      previousCod: prevCod,
      currentCod: 0,
      diffHours: -prevCod,
      status: 'missing_in_current',
      note: prev.note || '',
    });
  }

  for (let ci = 0; ci < manualCurrent.length; ci++) {
    if (matchedCurrentIdx.has(ci)) continue;
    const cur = manualCurrent[ci];
    const curCod = Number(cur.overtimeHours) || 0;
    const isoDate = resolveSessionIsoDate(cur);
    diffs.push({
      key: `manual_cur_${ci}_${cur.id}`,
      lecturerUser: normalizeUser(cur.lecturerUser),
      sessionDate: isoDate,
      dateFormatted: cur.dateFormatted || formatDisplayDateVN(isoDate),
      className: cur.className,
      isManual: true,
      previousCod: 0,
      currentCod: curCod,
      diffHours: curCod,
      status: 'added_in_current',
      note: cur.note || '',
    });
  }

  diffs.sort((a, b) => b.sessionDate.localeCompare(a.sessionDate) || a.lecturerUser.localeCompare(b.lecturerUser));

  const diffHours = currentTotalCod - previousTotalCod;
  const isMatch = Math.abs(diffHours) <= 0.001 && diffs.length === 0;

  return {
    previousReportId: previousReport.id,
    previousReportName: previousReport.name,
    previousUpdatedAt: previousReport.updated_at,
    previousTotalCod,
    currentTotalCod,
    diffHours,
    isMatch,
    diffs,
  };
}

export function computeUnsavedChangesSummary(params: {
  sessions: TeachingSession[];
  overtimeStore: OvertimeStore;
  noteStore: NoteStore;
  baselineOvertimeStore: OvertimeStore;
  baselineNoteStore: NoteStore;
}): UnsavedChangesSummary {
  const {
    sessions,
    overtimeStore,
    noteStore,
    baselineOvertimeStore,
    baselineNoteStore,
  } = params;

  const items: UnsavedChangeItem[] = [];
  const seenKeys = new Set<string>();

  for (const s of sessions) {
    if (s.isExcluded) continue;
    const hasOtEdit = overtimeStore[s.id] !== undefined && overtimeStore[s.id] !== baselineOvertimeStore[s.id];
    const hasNoteEdit = noteStore[s.id] !== undefined && (noteStore[s.id] || '') !== (baselineNoteStore[s.id] || '');
    const isUnpersistedManual = Boolean(s.isManual && !s.manualSessionId && !s.id.startsWith('manual_rep_'));

    if (hasOtEdit || hasNoteEdit || isUnpersistedManual) {
      seenKeys.add(s.id);
      items.push({
        sessionKey: s.id,
        lecturerUser: s.lecturerUser,
        dateFormatted: s.dateFormatted,
        className: s.className,
        isManual: Boolean(s.isManual),
        overtimeHours: overtimeStore[s.id] ?? s.overtimeHours ?? 0,
        note: noteStore[s.id] ?? s.note ?? '',
      });
    }
  }

  const allStoreKeys = new Set([...Object.keys(overtimeStore), ...Object.keys(noteStore)]);
  for (const key of allStoreKeys) {
    if (seenKeys.has(key)) continue;
    const hasOtEdit = overtimeStore[key] !== undefined && overtimeStore[key] !== baselineOvertimeStore[key];
    const hasNoteEdit = noteStore[key] !== undefined && (noteStore[key] || '') !== (baselineNoteStore[key] || '');
    if (hasOtEdit || hasNoteEdit) {
      const parts = key.split('_');
      const lecturerUser = parts[0] || key;
      const dateFormatted = parts[1] || '';
      const className = parts.slice(2).join('_') || '';
      items.push({
        sessionKey: key,
        lecturerUser,
        dateFormatted,
        className,
        isManual: key.startsWith('manual_'),
        overtimeHours: overtimeStore[key] ?? 0,
        note: noteStore[key] ?? '',
      });
    }
  }

  const totalCodHours = items.reduce((sum, item) => sum + (Number(item.overtimeHours) || 0), 0);

  return {
    rowCount: items.length,
    totalCodHours,
    items,
  };
}
