export type DutyOfficer = 'Duc' | 'Ha' | 'Holiday';

export type DutyAssignment = DutyOfficer | null;

export interface HqDutyRosterRow {
  duty_date: string;
  officer: string | null;
  updated_by_email?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface DutyCalendarCell {
  dateIso: string | null;
  dayLabel: string;
  isSunday: boolean;
  isCurrentMonth: boolean;
}

export interface MonthSelection {
  year: number;
  month: number; // 1-12
}

export interface MonthRangeInfo {
  startDate: string; // YYYY-MM-DD (inclusive)
  nextMonthStartDate: string; // YYYY-MM-DD (exclusive)
  monthTitle: string; // e.g. "December 2026"
  displayRange: string; // e.g. "Dec 01 – 31"
  daysInMonth: number;
}

export interface ParsedMonthRoster {
  assignmentsByDate: Record<string, DutyAssignment>;
  warnings: string[];
}

export interface DutyChangeItem {
  duty_date: string;
  officer: DutyAssignment;
}

export const HQ_DUTY_DAYS = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
] as const;

export const DUTY_OFFICER_OPTIONS: readonly DutyOfficer[] = ['Duc', 'Ha', 'Holiday'] as const;

export const OFFICER_DISPLAY_NAMES: Record<DutyOfficer, string> = {
  Duc: 'Minh Duc',
  Ha: 'Thu Ha',
  Holiday: 'Holiday',
};

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

const MONTH_ABBR = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

const WEEKDAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function isValidDutyOfficer(value: unknown): value is DutyOfficer {
  return value === 'Duc' || value === 'Ha' || value === 'Holiday';
}

export function getOfficerDisplayName(officer: DutyAssignment): string {
  if (officer === 'Duc' || officer === 'Ha' || officer === 'Holiday') {
    return OFFICER_DISPLAY_NAMES[officer];
  }
  return 'Unassigned';
}

export function getCurrentMonthInHoChiMinh(now: Date = new Date()): MonthSelection {
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
    });
    const parts = formatter.formatToParts(now);
    const yearPart = parts.find((p) => p.type === 'year')?.value;
    const monthPart = parts.find((p) => p.type === 'month')?.value;
    const year = yearPart ? Number(yearPart) : now.getUTCFullYear();
    const month = monthPart ? Number(monthPart) : now.getUTCMonth() + 1;
    if (Number.isFinite(year) && Number.isFinite(month) && month >= 1 && month <= 12) {
      return { year, month };
    }
  } catch {
    // Fallback below
  }
  const vnTime = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  return {
    year: vnTime.getUTCFullYear(),
    month: vnTime.getUTCMonth() + 1,
  };
}

export function shiftMonth(year: number, month: number, delta: number): MonthSelection {
  const zeroBased = year * 12 + (month - 1) + delta;
  const nextYear = Math.floor(zeroBased / 12);
  const nextMonth = ((zeroBased % 12) + 12) % 12 + 1;
  return { year: nextYear, month: nextMonth };
}

export function getDaysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function getMonthRange(year: number, month: number): MonthRangeInfo {
  const daysInMonth = getDaysInMonth(year, month);
  const startDate = `${year}-${pad2(month)}-01`;
  const next = shiftMonth(year, month, 1);
  const nextMonthStartDate = `${next.year}-${pad2(next.month)}-01`;
  const monthName = MONTH_NAMES[month - 1] ?? '';
  const monthAbbr = MONTH_ABBR[month - 1] ?? '';

  return {
    startDate,
    nextMonthStartDate,
    monthTitle: `${monthName} ${year}`,
    displayRange: `${monthAbbr} 01 – ${pad2(daysInMonth)}`,
    daysInMonth,
  };
}

export function toDateIso(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

export function getIsoWeekdayFromDateIso(dateIso: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateIso);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  const jsDay = date.getUTCDay(); // 0 = Sun .. 6 = Sat
  return jsDay === 0 ? 7 : jsDay; // 1 = Mon .. 7 = Sun (ISODOW)
}

export function isIsoDateSunday(dateIso: string): boolean {
  return getIsoWeekdayFromDateIso(dateIso) === 7;
}

export function formatDutyCellLabel(dateIso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateIso);
  if (!match) return dateIso;
  const month = Number(match[2]);
  const day = match[3];
  const abbr = MONTH_ABBR[month - 1] ?? match[2];
  return `${day}-${abbr}`;
}

export function formatDutyFullDate(dateIso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateIso);
  if (!match) return dateIso;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  const weekday = WEEKDAY_NAMES[date.getUTCDay()] ?? '';
  const monthAbbr = MONTH_ABBR[month - 1] ?? match[2];
  return `${weekday}, ${pad2(day)} ${monthAbbr} ${year}`;
}

export function buildMonthWeeks(year: number, month: number): DutyCalendarCell[][] {
  const daysInMonth = getDaysInMonth(year, month);
  const firstDayJs = new Date(Date.UTC(year, month - 1, 1)).getUTCDay(); // 0 = Sun..6 = Sat
  const leadingEmptyCount = (firstDayJs + 6) % 7; // Mon = 0 .. Sun = 6

  const weeks: DutyCalendarCell[][] = [];
  let currentWeek: DutyCalendarCell[] = [];

  for (let i = 0; i < leadingEmptyCount; i += 1) {
    currentWeek.push({
      dateIso: null,
      dayLabel: '',
      isSunday: i === 6,
      isCurrentMonth: false,
    });
  }

  for (let day = 1; day <= daysInMonth; day += 1) {
    const dateIso = toDateIso(year, month, day);
    const colIndex = currentWeek.length;
    currentWeek.push({
      dateIso,
      dayLabel: formatDutyCellLabel(dateIso),
      isSunday: colIndex === 6,
      isCurrentMonth: true,
    });

    if (currentWeek.length === 7) {
      weeks.push(currentWeek);
      currentWeek = [];
    }
  }

  if (currentWeek.length > 0) {
    while (currentWeek.length < 7) {
      const colIndex = currentWeek.length;
      currentWeek.push({
        dateIso: null,
        dayLabel: '',
        isSunday: colIndex === 6,
        isCurrentMonth: false,
      });
    }
    weeks.push(currentWeek);
  }

  return weeks;
}

export function parseRosterRows(rows: HqDutyRosterRow[]): ParsedMonthRoster {
  const assignmentsByDate: Record<string, DutyAssignment> = {};
  const warnings: string[] = [];

  for (const row of rows) {
    const dateIso = (row.duty_date || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) {
      continue;
    }

    const rawOfficer = typeof row.officer === 'string' ? row.officer.trim() : row.officer;
    const isNonEmpty = rawOfficer !== null && rawOfficer !== undefined && rawOfficer !== '';

    if (isIsoDateSunday(dateIso)) {
      if (isNonEmpty) {
        warnings.push(
          `Sunday rule warning: ${formatDutyFullDate(dateIso)} has "${String(rawOfficer)}" assigned in the database. Sundays are Off and cannot be assigned.`
        );
      }
      continue;
    }

    if (!isNonEmpty) {
      assignmentsByDate[dateIso] = null;
      continue;
    }

    if (isValidDutyOfficer(rawOfficer)) {
      assignmentsByDate[dateIso] = rawOfficer;
    } else {
      assignmentsByDate[dateIso] = null;
      warnings.push(
        `Invalid officer "${String(rawOfficer)}" on ${formatDutyFullDate(dateIso)}; treated as unassigned.`
      );
    }
  }

  return { assignmentsByDate, warnings };
}

export function getChangedDutyEntries(
  saved: Record<string, DutyAssignment>,
  draft: Record<string, DutyAssignment>
): DutyChangeItem[] {
  const allDates = new Set<string>([...Object.keys(saved), ...Object.keys(draft)]);
  const changes: DutyChangeItem[] = [];

  for (const dateIso of Array.from(allDates).sort()) {
    if (isIsoDateSunday(dateIso)) continue;
    const prevVal: DutyAssignment = saved[dateIso] ?? null;
    const nextVal: DutyAssignment = draft[dateIso] ?? null;
    if (prevVal !== nextVal) {
      changes.push({
        duty_date: dateIso,
        officer: nextVal,
      });
    }
  }

  return changes;
}
