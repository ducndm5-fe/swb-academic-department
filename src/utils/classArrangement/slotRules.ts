import { CurrentTermInfo, SheetMapping } from '../../types';
import {
  ArrangementProgram,
  UnitProgramLookup,
  NextTermResolution,
  WeekdayNumber,
} from '../../types/classArrangement';
import {
  FIXED_SLOTS,
  ALL_ROOM_DEFINITIONS,
  STANDARD_ROOMS,
  FUNCTIONAL_ROOMS,
  ALL_ROOM_NAMES,
} from '../reschedule/constants';
import { parseSemToOrder } from '../failedCourses';
import { formatSemester } from '../formatSemester';
import { normalizeTermToIntakeCode } from '../mappingRules';
import { getSheetCourseInfo } from '../programmeMap';
import { getMinorDesignCoursesFromCatalog } from '../minorRules';

export {
  FIXED_SLOTS,
  ALL_ROOM_DEFINITIONS,
  STANDARD_ROOMS,
  FUNCTIONAL_ROOMS,
  ALL_ROOM_NAMES,
};

export const ARRANGEMENT_ACTIVE_SLOTS = FIXED_SLOTS.filter((s) => s.id >= 1 && s.id <= 8);
export const ARRANGEMENT_LOCKED_SLOTS = FIXED_SLOTS.filter((s) => s.id >= 9 && s.id <= 10);

export interface WeekdayOption {
  value: WeekdayNumber;
  label: string;
  shortLabel: string;
}

export const WEEKDAYS: WeekdayOption[] = [
  { value: 2, label: 'Thứ 2', shortLabel: 'T2' },
  { value: 3, label: 'Thứ 3', shortLabel: 'T3' },
  { value: 4, label: 'Thứ 4', shortLabel: 'T4' },
  { value: 5, label: 'Thứ 5', shortLabel: 'T5' },
  { value: 6, label: 'Thứ 6', shortLabel: 'T6' },
  { value: 7, label: 'Thứ 7', shortLabel: 'T7' },
];

export function getWeekdayLabel(weekday: WeekdayNumber): string {
  return WEEKDAYS.find((w) => w.value === weekday)?.label || `Thứ ${weekday}`;
}

/**
 * Formats any semester/intake string into canonical `mmm-yy` (e.g. Jan-25, May-24, Sep-26).
 */
export function formatTermMmmYy(raw?: string | null): string {
  if (!raw) return '—';
  const trimmed = String(raw).trim();
  if (!trimmed || trimmed === '—') return '—';

  const intakeNorm = normalizeTermToIntakeCode(trimmed);
  if (intakeNorm) return intakeNorm;

  const parsed = parseSemToOrder(trimmed);
  if (parsed?.intakeCode) return parsed.intakeCode;

  const formatted = formatSemester(trimmed);
  return formatted || trimmed;
}

/**
 * Computes Next Term (kỳ hiện tại + 1) strictly from current term metadata,
 * returning canonical `mmm-yy` codes/labels (e.g. Sep-26 -> Jan-27).
 * - Spring (Jan-YY) -> Summer (May-YY)
 * - Summer (May-YY) -> Fall (Sep-YY)
 * - Fall (Sep-YY)   -> Spring (Jan-(YY+1))
 */
export function computeNextTerm(currentTermInfo?: CurrentTermInfo): NextTermResolution {
  const rawRef = currentTermInfo?.termCode || currentTermInfo?.seasonYear || 'Sep-26';
  const normalizedRef = formatTermMmmYy(rawRef);
  const baseCode = /^(Jan|May|Sep)-\d{2}$/.test(normalizedRef) ? normalizedRef : 'Sep-26';

  const yy = Number.parseInt(baseCode.slice(-2), 10);
  const fullYear = Number.isFinite(yy) ? 2000 + yy : 2026;

  if (baseCode.startsWith('Jan')) {
    const nextCode = `May-${String(fullYear).slice(-2)}`;
    return {
      currentTermCode: baseCode,
      currentTermLabel: baseCode,
      nextTermCode: nextCode,
      nextTermLabel: nextCode,
      order: fullYear * 12 + 5,
    };
  }

  if (baseCode.startsWith('May')) {
    const nextCode = `Sep-${String(fullYear).slice(-2)}`;
    return {
      currentTermCode: baseCode,
      currentTermLabel: baseCode,
      nextTermCode: nextCode,
      nextTermLabel: nextCode,
      order: fullYear * 12 + 9,
    };
  }

  const nextYear = fullYear + 1;
  const nextCode = `Jan-${String(nextYear).slice(-2)}`;
  return {
    currentTermCode: baseCode,
    currentTermLabel: baseCode,
    nextTermCode: nextCode,
    nextTermLabel: nextCode,
    order: nextYear * 12 + 1,
  };
}

export function normalizeValidProgram(raw?: string | null): ArrangementProgram | null {
  const clean = String(raw || '').trim().toUpperCase();
  if (clean === 'CS') return 'CS';
  if (clean === 'BUS') return 'BUS';
  if (clean === 'MCMN') return 'MCMN';
  if (clean === 'MN-MMDESV' || clean === 'DESIGN') return 'MN-MMDESV';
  if (clean === 'VOV') return 'VOV';
  return null;
}

/**
 * Derives program ('CS' | 'BUS' | 'MCMN' | 'MN-MMDESV' | 'VOV') strictly from:
 * 1. `sequence_mapping` sheets
 * 2. Official Minor Design (`MN-MMDESV` / DCO*)
 * 3. Vovinam (`VOV*`)
 * 4. Explicit `added_courses` records (`faculty` field stored in DB)
 * NEVER guesses major from arbitrary unit code prefix.
 */
export function buildUnitProgramMap(
  sequenceSheets: Map<string, SheetMapping>,
  options: {
    minorDesignCodes?: string[];
    vovCodes?: string[];
    addedCourses?: Array<{ code: string; faculty?: string | null }>;
  } = {}
): Map<string, UnitProgramLookup> {
  const collector = new Map<
    string,
    {
      programs: Set<ArrangementProgram>;
      sheetCodes: Set<string>;
      sourceTag: UnitProgramLookup['sourceTag'];
    }
  >();

  const addEntry = (
    rawCode: string,
    program: ArrangementProgram,
    sheetLabel: string,
    sourceTag: NonNullable<UnitProgramLookup['sourceTag']>
  ) => {
    const code = String(rawCode || '').trim().toUpperCase();
    if (!code || code === 'ELECTIVE' || code.includes('SUBJECT') || code.length < 4) {
      return;
    }
    if (!collector.has(code)) {
      collector.set(code, {
        programs: new Set<ArrangementProgram>(),
        sheetCodes: new Set<string>(),
        sourceTag,
      });
    }
    const entry = collector.get(code)!;
    entry.programs.add(program);
    entry.sheetCodes.add(sheetLabel);
  };

  // 1. sequence_mapping sheets
  for (const [sheetCode, sheet] of sequenceSheets.entries()) {
    const info = getSheetCourseInfo(sheetCode);
    const program = normalizeValidProgram(info.courseShort);
    if (!program) continue;

    for (const block of Object.values(sheet.intakes)) {
      for (const term of block.terms) {
        for (const rawUnit of term.courses) {
          addEntry(rawUnit, program, sheetCode, 'sequence');
        }
      }
    }
  }

  // 2. Minor Design (MN-MMDESV)
  const dcoList =
    options.minorDesignCodes ?? getMinorDesignCoursesFromCatalog().map((d) => d.code);
  for (const code of dcoList) {
    addEntry(code, 'MN-MMDESV', 'Minor MN-MMDESV', 'minor_design');
  }

  // 3. Vovinam (VOV)
  for (const code of options.vovCodes || []) {
    addEntry(code, 'VOV', 'Vovinam (VOV)', 'vov');
  }

  // 4. Added courses (uses explicit faculty stored in added_courses)
  for (const added of options.addedCourses || []) {
    const prog = normalizeValidProgram(added.faculty);
    if (!prog) continue;
    addEntry(added.code, prog, `Added (${prog})`, 'added');
  }

  const result = new Map<string, UnitProgramLookup>();
  const priorityOrder: ArrangementProgram[] = ['CS', 'BUS', 'MCMN', 'MN-MMDESV', 'VOV'];

  for (const [unitCode, data] of collector.entries()) {
    const programs = priorityOrder.filter((p) => data.programs.has(p));
    result.set(unitCode, {
      unitCode,
      programs,
      primaryProgram: programs[0] ?? null,
      sheetCodes: Array.from(data.sheetCodes).sort(),
      inSequenceMapping: programs.length > 0,
      sourceTag: data.sourceTag,
    });
  }

  return result;
}

export interface SlotSpanRule {
  program: ArrangementProgram | null;
  span: number;
  validStartSlots: number[];
  windowsLabel: string;
}

/**
 * Slot spanning rules:
 * - CS: 4 contiguous slots; valid start slots: 1 ([1,2,3,4]) and 5 ([5,6,7,8]).
 * - BUS / MCMN / MN-MMDESV (Minor Design): 3 contiguous slots; valid start slots: 1 ([1,2,3]) and 6 ([6,7,8]).
 * - VOV: 2 contiguous slots; flexible within the same shift (never mixing slot 4 & 5):
 *   Morning: 1 ([1,2]), 2 ([2,3]), 3 ([3,4])
 *   Afternoon: 5 ([5,6]), 6 ([6,7]), 7 ([7,8])
 * - Null (unmapped): cannot schedule.
 */
export function getSlotSpanRule(program: ArrangementProgram | null | undefined): SlotSpanRule {
  if (program === 'CS') {
    return {
      program: 'CS',
      span: 4,
      validStartSlots: [1, 5],
      windowsLabel: '4 slot (S1–4 hoặc S5–8)',
    };
  }
  if (program === 'BUS' || program === 'MCMN' || program === 'MN-MMDESV') {
    return {
      program,
      span: 3,
      validStartSlots: [1, 6],
      windowsLabel: '3 slot (S1–3 hoặc S6–8)',
    };
  }
  if (program === 'VOV') {
    return {
      program: 'VOV',
      span: 2,
      validStartSlots: [1, 2, 3, 5, 6, 7],
      windowsLabel: '2 slot linh hoạt (S1–3 hoặc S5–7)',
    };
  }
  return {
    program: null,
    span: 0,
    validStartSlots: [],
    windowsLabel: 'Chưa có mapping ngành/nhóm môn',
  };
}

export function isValidStartSlot(
  program: ArrangementProgram | null | undefined,
  startSlot: number
): boolean {
  const rule = getSlotSpanRule(program);
  return rule.validStartSlots.includes(startSlot);
}

export function computeSpannedSlots(
  program: ArrangementProgram | null | undefined,
  startSlot: number
): number[] {
  const rule = getSlotSpanRule(program);
  if (!rule.program || !rule.validStartSlots.includes(startSlot)) {
    return [];
  }
  const slots: number[] = [];
  for (let i = 0; i < rule.span; i++) {
    const slotId = startSlot + i;
    if (slotId >= 1 && slotId <= 8) {
      slots.push(slotId);
    }
  }
  // Never allow mixing morning slot 4 with afternoon slot 5
  if (slots.includes(4) && slots.includes(5)) {
    return [];
  }
  return slots.length === rule.span ? slots : [];
}

export function formatSlotRangeLabel(slotIds: number[]): string {
  if (!slotIds || slotIds.length === 0) return '—';
  const sorted = [...slotIds].sort((a, b) => a - b);
  const first = FIXED_SLOTS.find((s) => s.id === sorted[0]);
  const last = FIXED_SLOTS.find((s) => s.id === sorted[sorted.length - 1]);
  const slotText =
    sorted.length === 1 ? `S${sorted[0]}` : `S${sorted[0]}–${sorted[sorted.length - 1]}`;
  if (first && last) {
    return `${slotText} (${first.startTime}–${last.endTime})`;
  }
  return slotText;
}

export function getRoomDefinition(roomName: string) {
  return ALL_ROOM_DEFINITIONS.find(
    (r) => r.name.toUpperCase() === String(roomName || '').trim().toUpperCase()
  );
}

export function isFunctionalRoom(roomName: string): boolean {
  return FUNCTIONAL_ROOMS.some(
    (r) => r.toUpperCase() === String(roomName || '').trim().toUpperCase()
  );
}

export function buildDefaultClassName(unitCode: string, indexOneBased: number): string {
  const cleanUnit = unitCode.trim().toUpperCase();
  const suffix = String(indexOneBased).padStart(2, '0');
  return `${cleanUnit}-${suffix}`;
}
