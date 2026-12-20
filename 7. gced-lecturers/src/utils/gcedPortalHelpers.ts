/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  CodBookingRecord,
  GcedScheduleItem,
  GcedWeekBucket,
  TutoringBookingRecord,
} from '../types/gcedPortal';
import {
  STANDARD_ROOMS,
  FUNCTIONAL_ROOMS,
  ALL_ROOM_NAMES,
  FIXED_SLOTS,
} from './reschedule/constants';

export const GCED_CONFIRMATION_EMAIL = 'globalcitizen_dn@fe.edu.vn';
export const MIN_COD_TUTORING_HOURS = 8;
export const LOGISTICS_MIN_LEAD_DAYS = 4;
export const MIN_FEEDBACK_CHARS = 25;

export const COD_ROOM_OPTIONS: string[] = [
  'At Home',
  'Online (MS Teams / Google Meet)',
  ...STANDARD_ROOMS,
  ...FUNCTIONAL_ROOMS,
];

export const TUTORING_ROOM_OPTIONS: string[] = [
  ...STANDARD_ROOMS,
  ...FUNCTIONAL_ROOMS,
  'Online (MS Teams / Google Meet)',
  'Other Campus Location',
];

export const ALL_CAMPUS_ROOMS: string[] = [...ALL_ROOM_NAMES, 'Online / Other'];

export const LOGISTICS_CATEGORIES: string[] = [
  'Tables',
  'Chairs',
  'Microphone Batteries',
  'Gifts / Merchandise',
  'Room Booking',
  'Sound / AV System',
  'Projector / Display',
  'Standee / Backdrop',
  'Stationery / Printed Materials',
  'Refreshments / Water',
  'Other',
];

export const LOGISTICS_UNITS: string[] = [
  'pcs',
  'sets',
  'pairs',
  'packs',
  'boxes',
  'rooms',
  'units',
];

export const TIME_OPTIONS: string[] = Array.from({ length: 29 }, (_, idx) => {
  const totalMinutes = 7 * 60 + idx * 30; // 07:00 to 21:00
  const hh = String(Math.floor(totalMinutes / 60)).padStart(2, '0');
  const mm = String(totalMinutes % 60).padStart(2, '0');
  return `${hh}:${mm}`;
});

export function normalizeHandle(raw?: string | null): string {
  if (!raw) return '';
  return String(raw).toLowerCase().trim().split('@')[0].trim();
}

/**
 * Extracts a clean lecturer handle from messy timetable/course_list strings
 * such as "21locnth", "62hantp9", "33paul.allen.benavides", ".", or "3".
 */
export function cleanLecturerHandleToken(raw?: string | null): string {
  if (!raw) return '';
  let s = String(raw).toLowerCase().trim().split('@')[0].trim();
  // Strip leading numeric weight prefixes followed by letters (e.g. "21locnth" -> "locnth")
  s = s.replace(/^\d+(?=[a-z])/, '');
  // Strip stray leading/trailing punctuation
  s = s.replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '');
  // Reject empty, pure numbers, or single punctuation/garbage tokens
  if (!s || /^\d+$/.test(s) || !/[a-z]/.test(s) || s.length < 2) return '';
  return s;
}

export function isNumericStaffId(handle?: string | null): boolean {
  if (!handle) return true;
  return /^\d+$/.test(String(handle).trim());
}

export function isEgcOrGcsClass(className?: string | null): boolean {
  if (!className) return false;
  const upper = String(className).trim().toUpperCase();
  return upper.startsWith('EGC') || upper.startsWith('GCS');
}

export function isInactiveStudentStatus(status?: string | null): boolean {
  const s = String(status || '').trim().toLowerCase();
  if (!s) return false;
  return (
    s.includes('withdrawn') ||
    s.includes('withdraw') ||
    s.includes('dropped') ||
    s.includes('drop') ||
    s.includes('defer') ||
    s.includes('cancel') ||
    s.includes('inactive') ||
    s.includes('bảo lưu') ||
    s.includes('rút môn')
  );
}

export function ordinalWeekLabel(weekNumber: number): string {
  const mod100 = weekNumber % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${weekNumber}th week`;
  switch (weekNumber % 10) {
    case 1:
      return `${weekNumber}st week`;
    case 2:
      return `${weekNumber}nd week`;
    case 3:
      return `${weekNumber}rd week`;
    default:
      return `${weekNumber}th week`;
  }
}

export function toIsoDate(raw?: string | Date | null): string {
  if (!raw) return '';
  if (raw instanceof Date && !isNaN(raw.getTime())) {
    const y = raw.getFullYear();
    const m = String(raw.getMonth() + 1).padStart(2, '0');
    const d = String(raw.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const s = String(raw).trim();
  const isoMatch = s.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoMatch) return isoMatch[1];
  const dmyMatch = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmyMatch) {
    return `${dmyMatch[3]}-${dmyMatch[2].padStart(2, '0')}-${dmyMatch[1].padStart(2, '0')}`;
  }
  return '';
}

export function getTodayIso(): string {
  return toIsoDate(new Date());
}

export function parseIsoLocal(iso?: string | null): Date | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (isNaN(dt.getTime())) return null;
  return dt;
}

export function addDaysIso(iso: string, days: number): string {
  const dt = parseIsoLocal(iso);
  if (!dt) return iso;
  dt.setDate(dt.getDate() + days);
  return toIsoDate(dt);
}

export function daysFromToday(targetIso: string): number | null {
  const target = parseIsoLocal(targetIso);
  const today = parseIsoLocal(getTodayIso());
  if (!target || !today) return null;
  const diffMs = target.getTime() - today.getTime();
  return Math.round(diffMs / (1000 * 60 * 60 * 24));
}

export function formatShortDate(iso?: string | null): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '—';
  const [, m, d] = iso.split('-');
  return `${d}/${m}`;
}

export function formatDisplayDate(iso?: string | null): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '—';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

export function formatDayOfWeekEn(iso?: string | null): string {
  const dt = parseIsoLocal(iso);
  if (!dt) return '';
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][dt.getDay()];
}

export function formatHours(value: number): string {
  const n = Number(value) || 0;
  return Number.isInteger(n) ? `${n}` : n.toFixed(1);
}

export function computeHoursBetween(timeFrom: string, timeTo: string): number {
  if (!timeFrom || !timeTo) return 0;
  const [h1, m1] = timeFrom.split(':').map(Number);
  const [h2, m2] = timeTo.split(':').map(Number);
  if ([h1, m1, h2, m2].some((v) => !Number.isFinite(v))) return 0;
  const mins = h2 * 60 + m2 - (h1 * 60 + m1);
  if (mins <= 0) return 0;
  return Math.round((mins / 60) * 100) / 100;
}

export function getMondayOfWeek(dt: Date): Date {
  const copy = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate());
  const day = copy.getDay(); // 0 = Sun, 1 = Mon
  const diff = day === 0 ? -6 : 1 - day;
  copy.setDate(copy.getDate() + diff);
  return copy;
}

export function buildWeeksForClass(
  sessions: GcedScheduleItem[],
  startDay?: string,
  endDay?: string
): GcedWeekBucket[] {
  const sessionDates = sessions
    .map((s) => toIsoDate(s.date))
    .filter(Boolean)
    .sort();

  const firstIso = startDay && toIsoDate(startDay) ? toIsoDate(startDay) : sessionDates[0];
  const lastIso = endDay && toIsoDate(endDay) ? toIsoDate(endDay) : sessionDates[sessionDates.length - 1];

  const firstDate = parseIsoLocal(firstIso);
  const lastDate = parseIsoLocal(lastIso);

  if (!firstDate || !lastDate) {
    // Default 6 weekly slots if class has no dates yet
    return Array.from({ length: 6 }, (_, i) => ({
      weekNumber: i + 1,
      label: ordinalWeekLabel(i + 1),
      startDate: '',
      endDate: '',
      dateRangeLabel: 'TBD',
      sessionCount: 0,
    }));
  }

  const startMonday = getMondayOfWeek(firstDate);
  const endMonday = getMondayOfWeek(lastDate);

  const buckets: GcedWeekBucket[] = [];
  let cursor = new Date(startMonday);
  let weekNum = 1;

  while (cursor.getTime() <= endMonday.getTime() && weekNum <= 18) {
    const wStart = toIsoDate(cursor);
    const sunday = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + 6);
    const wEnd = toIsoDate(sunday);
    const sessionCount = sessionDates.filter((d) => d >= wStart && d <= wEnd).length;

    buckets.push({
      weekNumber: weekNum,
      label: ordinalWeekLabel(weekNum),
      startDate: wStart,
      endDate: wEnd,
      dateRangeLabel: `${formatShortDate(wStart)} – ${formatShortDate(wEnd)}`,
      sessionCount,
    });

    cursor.setDate(cursor.getDate() + 7);
    weekNum++;
  }

  return buckets;
}

export function getConfirmationWindowStatus(now = new Date()): {
  isOpen: boolean;
  dayOfMonth: number;
  label: string;
  detail: string;
} {
  const day = now.getDate();
  if (day >= 10 && day <= 13) {
    return {
      isOpen: true,
      dayOfMonth: day,
      label: 'Window Open',
      detail: `Confirmation window is active (${day === 13 ? 'final day today' : `${13 - day} day(s) remaining`}, 10th–13th monthly).`,
    };
  }
  if (day < 10) {
    return {
      isOpen: false,
      dayOfMonth: day,
      label: 'Upcoming',
      detail: `Monthly confirmation window opens on the 10th (${10 - day} day(s) from now) and closes on the 13th.`,
    };
  }
  return {
    isOpen: false,
    dayOfMonth: day,
    label: 'Window Closed',
    detail: 'This month’s 10th–13th confirmation window has closed. Next window opens on the 10th of next month.',
  };
}

export function getTermOrder(semester: string, year: number): number {
  const s = (semester || '').trim().toLowerCase();
  const month = s.includes('spring') ? 1 : s.includes('summer') ? 5 : 9;
  return year * 12 + month;
}

export function formatTermMmmYy(semester: string, year: number): string {
  const s = (semester || '').trim().toLowerCase();
  const mmm = s.includes('spring') ? 'Jan' : s.includes('summer') ? 'May' : 'Sep';
  const yy = String(year).slice(-2);
  return `${mmm}-${yy}`;
}

export function getDateRangeForTerm(semester: string, year: number): { fromDate: string; toDate: string } {
  const s = (semester || '').trim().toLowerCase();
  if (s.includes('spring')) {
    return { fromDate: `${year}-01-01`, toDate: `${year}-04-30` };
  }
  if (s.includes('summer')) {
    return { fromDate: `${year}-05-01`, toDate: `${year}-08-31` };
  }
  return { fromDate: `${year}-09-01`, toDate: `${year}-12-31` };
}

export interface PayrollCycleRange {
  start: string; // YYYY-MM-DD (16th)
  end: string; // YYYY-MM-DD (15th of following month)
  label: string; // e.g. '16 Nov – 15 Dec 2026'
  shortLabel: string; // e.g. '16/11 – 15/12/2026'
}

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Computes the active payroll cycle relative to the given date:
 * - If day >= 16 (e.g. 20 Nov): 16th of current month -> 15th of next month (16/11 -> 15/12)
 * - If day <= 15 (e.g. 13 Dec): 16th of previous month -> 15th of current month (16/11 -> 15/12)
 */
export function getPayrollCycleRange(referenceDate: Date = new Date()): PayrollCycleRange {
  const day = referenceDate.getDate();
  const year = referenceDate.getFullYear();
  const monthIdx = referenceDate.getMonth(); // 0..11

  const startDateObj =
    day >= 16 ? new Date(year, monthIdx, 16) : new Date(year, monthIdx - 1, 16);
  const endDateObj =
    day >= 16 ? new Date(year, monthIdx + 1, 15) : new Date(year, monthIdx, 15);

  const start = toIsoDate(startDateObj);
  const end = toIsoDate(endDateObj);

  const startMonth = MONTH_SHORT[startDateObj.getMonth()];
  const endMonth = MONTH_SHORT[endDateObj.getMonth()];
  const startYr = startDateObj.getFullYear();
  const endYr = endDateObj.getFullYear();

  const label =
    startYr === endYr
      ? `16 ${startMonth} – 15 ${endMonth} ${endYr}`
      : `16 ${startMonth} ${startYr} – 15 ${endMonth} ${endYr}`;

  const shortLabel = `${formatShortDate(start)} – ${formatDisplayDate(end)}`;

  return { start, end, label, shortLabel };
}

export function isDateInRange(isoDate: string | null | undefined, start: string, end: string): boolean {
  const normalized = toIsoDate(isoDate);
  if (!normalized) return false;
  return normalized >= start && normalized <= end;
}

/**
 * Generates recent payroll cycles starting from the current active cycle backwards.
 */
export function getRecentPayrollCycles(
  count = 6,
  referenceDate: Date = new Date()
): PayrollCycleRange[] {
  const cycles: PayrollCycleRange[] = [];
  const current = getPayrollCycleRange(referenceDate);
  const startDt = parseIsoLocal(current.start) || new Date(referenceDate);

  for (let i = 0; i < count; i++) {
    const cycleAnchor = new Date(startDt.getFullYear(), startDt.getMonth() - i, 16);
    cycles.push(getPayrollCycleRange(cycleAnchor));
  }
  return cycles;
}

export function timeToMinutes(t?: string | null): number | null {
  if (!t || !/^\d{1,2}:\d{2}$/.test(String(t).trim())) return null;
  const [h, m] = String(t).trim().split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return null;
  }
  return h * 60 + m;
}

export function timeRangesOverlap(
  startA: string,
  endA: string,
  startB: string,
  endB: string
): boolean {
  const a1 = timeToMinutes(startA);
  const a2 = timeToMinutes(endA);
  const b1 = timeToMinutes(startB);
  const b2 = timeToMinutes(endB);
  if (a1 === null || a2 === null || b1 === null || b2 === null) return false;
  if (a2 <= a1 || b2 <= b1) return false;
  return a1 < b2 && a2 > b1;
}

export function getSlotTimeRange(slotStr?: string | null): {
  startTime: string;
  endTime: string;
  timeLabel: string;
} | null {
  if (!slotStr) return null;
  const nums = (String(slotStr).match(/\d+/g) || []).map(Number).filter((n) => n >= 1 && n <= 12);
  if (nums.length === 0) return null;
  const minSlot = Math.min(...nums);
  const maxSlot = Math.max(...nums);
  const sStart = FIXED_SLOTS.find((f) => f.id === minSlot);
  const sEnd = FIXED_SLOTS.find((f) => f.id === maxSlot);
  if (!sStart || !sEnd) return null;
  return {
    startTime: sStart.startTime,
    endTime: sEnd.endTime,
    timeLabel: `${sStart.startTime}–${sEnd.endTime}`,
  };
}

export interface BookingConflictItem {
  kind: 'class' | 'tutoring' | 'cod';
  label: string;
  timeRange: string;
  detail: string;
}

/**
 * Checks whether a proposed booking time overlaps with the lecturer's own:
 * - Scheduled teaching sessions (from sched_list)
 * - Existing Tutoring bookings (draft / pending / approved)
 * - Existing COD bookings (draft / pending / approved)
 */
export function findLecturerScheduleConflicts(params: {
  date: string;
  timeFrom: string;
  timeTo: string;
  lecturerSessions: GcedScheduleItem[];
  tutoringBookings: TutoringBookingRecord[];
  codBookings: CodBookingRecord[];
  excludeTutoringId?: string;
  excludeCodId?: string;
}): BookingConflictItem[] {
  const {
    date,
    timeFrom,
    timeTo,
    lecturerSessions,
    tutoringBookings,
    codBookings,
    excludeTutoringId,
    excludeCodId,
  } = params;

  const targetIso = toIsoDate(date);
  if (!targetIso || computeHoursBetween(timeFrom, timeTo) <= 0) return [];

  const conflicts: BookingConflictItem[] = [];

  for (const s of lecturerSessions) {
    if (toIsoDate(s.date) !== targetIso) continue;
    const range = getSlotTimeRange(s.slot);
    if (!range) continue;
    if (timeRangesOverlap(timeFrom, timeTo, range.startTime, range.endTime)) {
      conflicts.push({
        kind: 'class',
        label: `Class ${s.className}`,
        timeRange: `${range.timeLabel} (${s.slot})`,
        detail: s.room ? `Room ${s.room}` : 'Scheduled lecture',
      });
    }
  }

  for (const t of tutoringBookings) {
    if (excludeTutoringId && t.id === excludeTutoringId) continue;
    if (t.status === 'rejected') continue;
    if (toIsoDate(t.booking_date) !== targetIso) continue;
    if (timeRangesOverlap(timeFrom, timeTo, t.time_from, t.time_to)) {
      conflicts.push({
        kind: 'tutoring',
        label: `Tutoring (${t.class_name})`,
        timeRange: `${t.time_from}–${t.time_to}`,
        detail: t.room_location || t.topic || t.status,
      });
    }
  }

  for (const c of codBookings) {
    if (excludeCodId && c.id === excludeCodId) continue;
    if (c.status === 'rejected') continue;
    if (toIsoDate(c.booking_date) !== targetIso) continue;
    if (timeRangesOverlap(timeFrom, timeTo, c.time_from, c.time_to)) {
      conflicts.push({
        kind: 'cod',
        label: 'COD Booking',
        timeRange: `${c.time_from}–${c.time_to}`,
        detail: c.room_location || c.status,
      });
    }
  }

  return conflicts;
}

export function loadLocalDraft<T>(storageKey: string): T | null {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function saveLocalDraft<T>(storageKey: string, payload: T): void {
  try {
    localStorage.setItem(storageKey, JSON.stringify(payload));
  } catch {
    // Ignore quota/storage errors
  }
}

export function clearLocalDraft(storageKey: string): void {
  try {
    localStorage.removeItem(storageKey);
  } catch {
    // Ignore storage errors
  }
}

export function isMissingTableError(error: any): boolean {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('could not find the table') ||
    msg.includes('does not exist')
  );
}
