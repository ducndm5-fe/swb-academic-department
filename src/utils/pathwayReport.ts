/**
 * Pathway & Graduation Report Utility
 * Generates comprehensive academic progress, projected graduation terms,
 * delay assessments, and Excel export for student cohorts.
 */

import * as XLSX from 'xlsx';
import {
  Student,
  TranscriptEntry,
  DatasetState,
  SheetMapping,
  CourseInfo,
  ExemptionEntry,
} from '../types';
import { formatSemester } from './formatSemester';
import {
  mapMajorToSheet,
  resolveDefaultIntakeCode,
  normalizeTermToIntakeCode,
} from './mappingRules';
import { getCurrentTermCode } from './coursePlanningMatrix';
import {
  isGCOrVOVCourse,
  buildStudentTranscriptProfile,
} from './studentProfile';
import {
  isOjtCourse,
  evaluateStudentOjtStatus,
  getExpectedOjtCode,
  getExpectedOjtConfig,
} from './ojtRules';
import { parseRequisiteClauses, RequisiteAstNode } from './prerequisiteEngine';

export type PathwayGraduationStatus = 'Hoàn thành' | 'Đúng tiến độ' | 'Có nguy cơ' | 'Trễ hạn';

export interface PathwaySummaryItem {
  student: Student;
  stdId: string;
  fullName: string;
  major: string;
  intake: string;
  currentTerm: string;
  currentSlot: number;
  overBy: number;
  planDone: string;
  cummCPS: number;
  coreCPS: number;
  majorCPS: number;
  electiveCPS: number;
  missingCore: string[];
  missingCoreStr: string;
  missingMajor: string[];
  missingMajorStr: string;
  missingElectiveCount: number;
  missingElectiveStr: string;
  projectedGrad: string;
  delayTerms: number;
  status: PathwayGraduationStatus;
  notes: string;
  ojtCategory: 'A' | 'B' | 'C';
  ojtLabel: string;
  ojtCode: string;
  passedElectivesCount: number;
  hasCoursesAfterCurrentTerm: boolean;
}

export interface PathwayDetailItem {
  stdId: string;
  termIndex: number;
  mappingTerm: string;
  actualTerm: string;
  courseCode: string;
  courseName: string;
  group: 'Core' | 'Major' | 'Elective' | 'OJT' | 'VOV' | 'Other';
  credit: number;
  mark: string;
  status: 'Pass' | 'Studying' | 'Fail' | 'Chưa học' | string;
  isOutOfSequence: 'Y' | 'N';
}

export interface PathwayGridCell {
  courseCode: string;
  courseName: string;
  group: 'Core' | 'Major' | 'Elective' | 'OJT' | 'VOV';
  status: 'Pass' | 'Pass lại' | 'Studying' | 'Fail' | 'Chưa học' | 'Chưa ĐK' | 'Không có lịch' | 'ELECTIVE_EMPTY';
  mark?: string;
  actualTerm?: string;
  mappingTerm?: string;
  isOutOfSequence: boolean;
  isRetake?: boolean;
  isFail?: boolean;
  ojtOptionType?: 'OJT_OPTION' | 'ELECTIVE_OPTION';
  customLabel?: string;
  customTag?: string;
}

export interface PathwayGridStudentRow {
  student: Student;
  summary: PathwaySummaryItem;
  // Map from term string (e.g. 'Jan-24') to list of course cells in that term
  termsMap: Map<string, PathwayGridCell[]>;
}

export interface PathwayReportResult {
  currentTerm: string;
  summaries: PathwaySummaryItem[];
  details: PathwayDetailItem[];
  gridTerms: string[];
  gridRows: PathwayGridStudentRow[];
}

/**
 * Converts a canonical term string (e.g. 'Jan-25', 'May-26', 'Sep-24')
 * into a sequential integer order: year * 3 + seasonIndex (Jan=0, May=1, Sep=2).
 */
export function termToOrder(termStr: string | null | undefined): number {
  if (!termStr) return 0;
  const formatted = formatSemester(termStr);
  const match = formatted.match(/^(Jan|May|Sep)-(\d{2})$/i);
  if (match) {
    const s = match[1].toLowerCase() === 'jan' ? 0 : match[1].toLowerCase() === 'may' ? 1 : 2;
    const y = 2000 + parseInt(match[2], 10);
    return y * 3 + s;
  }
  // Fallback for 4-digit formats like "Fall2024" or "Spring 2025"
  const m4 = termStr.match(/^(Fall|Spring|Summer|Jan|May|Sep)[^\d]*(\d{4}|\d{2})$/i);
  if (m4) {
    const sName = m4[1].toLowerCase();
    const s = sName.startsWith('sp') || sName === 'jan' ? 0 : sName.startsWith('su') || sName === 'may' ? 1 : 2;
    let y = parseInt(m4[2], 10);
    if (y < 100) y += 2000;
    return y * 3 + s;
  }
  return 0;
}

/**
 * Converts a sequential integer order back to canonical term code 'Mmm-yy'.
 */
export function orderToTerm(order: number): string {
  if (order <= 0) return '—';
  const y = Math.floor(order / 3);
  const s = ((order % 3) + 3) % 3;
  const prefixes = ['Jan', 'May', 'Sep'];
  return `${prefixes[s]}-${String(y).slice(-2)}`;
}

/**
 * Calculates number of terms difference between two terms.
 */
export function calculateTermsDifference(fromTerm: string, toTerm: string): number {
  const oFrom = termToOrder(fromTerm);
  const oTo = termToOrder(toTerm);
  if (oFrom <= 0 || oTo <= 0) return 0;
  return oTo - oFrom;
}

/**
 * Step 1: Determines current operational term.
 * 1. Latest semester with transcript status = 'Studying'.
 * 2. If none, latest semester with any transcript.
 * 3. Fallback: getCurrentTermCode().
 */
export function determineCurrentTerm(
  transcripts: TranscriptEntry[] = [],
  fallbackDate: Date = new Date()
): string {
  // 1. Check transcripts with status = 'Studying'
  let latestStudyingOrder = 0;
  let latestStudyingTerm = '';

  for (const t of transcripts) {
    const s = (t.status || '').trim().toLowerCase();
    if (s === 'studying' || s === 'enrolled' || s === 'in progress') {
      const order = termToOrder(t.subject_semester);
      if (order > latestStudyingOrder) {
        latestStudyingOrder = order;
        latestStudyingTerm = t.subject_semester || '';
      }
    }
  }

  if (latestStudyingOrder > 0 && latestStudyingTerm) {
    return formatSemester(latestStudyingTerm);
  }

  // 2. If no studying transcripts, find latest term among all transcripts
  let latestAnyOrder = 0;
  let latestAnyTerm = '';

  for (const t of transcripts) {
    if (t.subject_semester) {
      const order = termToOrder(t.subject_semester);
      if (order > latestAnyOrder) {
        latestAnyOrder = order;
        latestAnyTerm = t.subject_semester;
      }
    }
  }

  if (latestAnyOrder > 0 && latestAnyTerm) {
    return formatSemester(latestAnyTerm);
  }

  // 3. Fallback to current calendar date
  return getCurrentTermCode(fallbackDate);
}

/**
 * Searches sequence sheets for the earliest future offering of a course >= currentTerm.
 */
export function findEarliestFutureOffering(
  courseCode: string,
  currentTerm: string,
  sequenceSheets: Map<string, SheetMapping> = new Map(),
  studentSheetMapping?: SheetMapping | null
): string | null {
  const cleanCode = courseCode.trim().toUpperCase();
  const currentOrder = termToOrder(currentTerm);
  let earliestOrder = Infinity;
  let earliestTerm: string | null = null;

  // Search sheets: first student's own sheet, then other sequence sheets
  const sheetsToSearch: SheetMapping[] = [];
  if (studentSheetMapping) sheetsToSearch.push(studentSheetMapping);
  for (const [code, sheet] of sequenceSheets.entries()) {
    if (!studentSheetMapping || sheet.sheetCode !== studentSheetMapping.sheetCode) {
      sheetsToSearch.push(sheet);
    }
  }

  for (const sheet of sheetsToSearch) {
    for (const block of Object.values(sheet.intakes)) {
      for (const termSeq of block.terms) {
        const order = termToOrder(termSeq.termName);
        // Strictly SAU kỳ hiện tại (order > currentOrder)
        if (order > currentOrder && order < earliestOrder) {
          const hasCourse = termSeq.courses.some(
            (c) => c.trim().toUpperCase() === cleanCode
          );
          if (hasCourse) {
            earliestOrder = order;
            earliestTerm = formatSemester(termSeq.termName);
          }
        }
      }
    }
  }

  return earliestTerm;
}

/**
 * Collects all sorted future offering term orders (> currentTermOrder) for a course
 * from the student's major sheet first, falling back to other sequence sheets.
 */
function collectFutureOfferingOrders(
  courseCode: string,
  currentTermOrder: number,
  sequenceSheets: Map<string, SheetMapping> = new Map(),
  studentSheetMapping?: SheetMapping | null
): number[] {
  const cleanCode = courseCode.trim().toUpperCase();
  const collectFromSheets = (sheets: SheetMapping[]): number[] => {
    const orders = new Set<number>();
    for (const sheet of sheets) {
      for (const block of Object.values(sheet.intakes)) {
        for (const termSeq of block.terms) {
          const order = termToOrder(termSeq.termName);
          if (order > currentTermOrder) {
            const hasCourse = termSeq.courses.some(
              (c) => c.trim().toUpperCase() === cleanCode
            );
            if (hasCourse) {
              orders.add(order);
            }
          }
        }
      }
    }
    return Array.from(orders).sort((a, b) => a - b);
  };

  if (studentSheetMapping) {
    const primary = collectFromSheets([studentSheetMapping]);
    if (primary.length > 0) return primary;
  }

  const otherSheets: SheetMapping[] = [];
  for (const sheet of sequenceSheets.values()) {
    if (!studentSheetMapping || sheet.sheetCode !== studentSheetMapping.sheetCode) {
      otherSheets.push(sheet);
    }
  }
  return collectFromSheets(otherSheets);
}

interface PendingFixedCourse {
  code: string;
  name: string;
  group: 'Core' | 'Major' | 'OJT';
  credit: number;
  weight: number; // 2 for OJT (25 CPS), 1 for regular (12.5 CPS)
  mappingTerm: string;
  mappingOrder: number;
  termIndex: number;
  ojtBadge?: string;
  offeredOrders: number[];
  earliestAllowedOrder: number;
}

interface ScheduledFixedPlacement {
  item: PendingFixedCourse;
  targetOrder: number;
  targetTerm: string;
}

interface ScheduledElectivePlacement {
  targetOrder: number;
  targetTerm: string;
  mappingTerm: string;
}

interface FutureScheduleResult {
  placedFixed: ScheduledFixedPlacement[];
  placedElectives: ScheduledElectivePlacement[];
  unscheduledFixed: PendingFixedCourse[];
  maxScheduledOrder: number;
}

/**
 * Schedules uncompleted Core, Major, OJT, and Elective courses strictly from
 * currentTermOrder + 1 onwards:
 * - Respects course_sequence_mapping offering terms and prerequisite dependencies.
 * - Max cap = 4 courses per term (overload).
 * - Uses 3 courses/term when remaining time up to planDoneOrder is sufficient.
 * - Overloads up to 4 courses/term when 3/term would exceed planDoneOrder (or already overdue),
 *   strictly keeping the 4th overloaded slot as an Elective (non-elective weight <= 3).
 */
function scheduleFutureCourses(params: {
  pendingFixed: PendingFixedCourse[];
  unfilledElectivesCount: number;
  preferredElectiveOrders: number[];
  currentTermOrder: number;
  planDoneOrder: number;
  existingFutureTermsMap: Map<string, PathwayGridCell[]>;
  initialCompletedUnits: Set<string>;
  initialStudyingUnits: Set<string>;
  initialFailedUnits: Set<string>;
  initialCPS: number;
  courseCatalog: Map<string, CourseInfo>;
  sheetCode?: string | null;
  student: Student;
}): FutureScheduleResult {
  const {
    pendingFixed,
    unfilledElectivesCount,
    preferredElectiveOrders,
    currentTermOrder,
    planDoneOrder,
    existingFutureTermsMap,
    initialCompletedUnits,
    initialStudyingUnits,
    initialFailedUnits,
    initialCPS,
    courseCatalog,
    sheetCode,
    student,
  } = params;

  const startOrder = currentTermOrder + 1;
  const unscheduledFixed = pendingFixed.filter((f) => f.offeredOrders.length === 0);
  const schedulableFixed = pendingFixed.filter((f) => f.offeredOrders.length > 0);

  if (schedulableFixed.length === 0 && unfilledElectivesCount === 0) {
    return {
      placedFixed: [],
      placedElectives: [],
      unscheduledFixed,
      maxScheduledOrder: 0,
    };
  }

  // Build base occupancy from any already-recorded future transcript entries (> currentTermOrder)
  const baseTotalWeight = new Map<number, number>();
  const baseNonElectiveWeight = new Map<number, number>();
  const baseCourseCount = new Map<number, number>();
  const baseHasOjt = new Map<number, boolean>();

  for (const [termName, cells] of existingFutureTermsMap.entries()) {
    const ord = termToOrder(termName);
    if (ord > currentTermOrder) {
      let tw = 0;
      let newt = 0;
      let nonVovCount = 0;
      let hasOjt = false;
      for (const cell of cells) {
        if (cell.group === 'VOV') continue;
        const w = cell.group === 'OJT' ? 2 : 1;
        tw += w;
        if (cell.group !== 'Elective') newt += w;
        if (cell.group === 'OJT') hasOjt = true;
        nonVovCount++;
      }
      baseTotalWeight.set(ord, tw);
      baseNonElectiveWeight.set(ord, newt);
      baseCourseCount.set(ord, nonVovCount);
      if (hasOjt) baseHasOjt.set(ord, true);
    }
  }

  // Helper to check if a course is offered in termOrder (extrapolating annual +3 cycle after max explicit offering)
  const isOfferedAt = (item: PendingFixedCourse, termOrder: number): boolean => {
    if (termOrder < item.earliestAllowedOrder) return false;
    const offerings = item.offeredOrders;
    if (offerings.includes(termOrder)) return true;
    const maxExplicit = offerings[offerings.length - 1];
    if (termOrder > maxExplicit) {
      // Extrapolate seasonal cycle (same Jan/May/Sep season mod 3) after explicit horizon
      const offeredSeasons = new Set(offerings.map((o) => ((o % 3) + 3) % 3));
      return offeredSeasons.has(((termOrder % 3) + 3) % 3);
    }
    return false;
  };

  // Helper to find the next offering strictly after termOrder (for scarcity / regret priority)
  const getNextOfferingAfter = (item: PendingFixedCourse, termOrder: number): number => {
    for (const o of item.offeredOrders) {
      if (o > termOrder) return o;
    }
    // Extrapolate annual cycle (+3)
    const seasons = new Set(item.offeredOrders.map((o) => ((o % 3) + 3) % 3));
    for (let probe = termOrder + 1; probe <= termOrder + 6; probe++) {
      if (seasons.has(((probe % 3) + 3) % 3)) return probe;
    }
    return termOrder + 3;
  };

  // Precompute how many pending fixed courses list `code` in their requisites string (to prioritize unlocking)
  const unlockScoreMap = new Map<string, number>();
  for (const f of schedulableFixed) {
    let count = 0;
    for (const other of schedulableFixed) {
      if (other.code === f.code) continue;
      const reqStr = (courseCatalog.get(other.code)?.requisites || '').toUpperCase();
      if (reqStr.includes(f.code)) count++;
    }
    unlockScoreMap.set(f.code, count);
  }

  // Helper: check only in-curriculum unit prerequisites against remainingFixed / simCompleted.
  // Avoids false blocks from unparenthesized cross-program codes (e.g. COS10025 in HRM30012 for Business IB).
  const isFutureUnitPrereqMet = (
    item: PendingFixedCourse,
    simCompleted: Set<string>,
    studyingInT: Set<string>,
    remainingFixed: PendingFixedCourse[]
  ): boolean => {
    const rawReq = (courseCatalog.get(item.code)?.requisites || '').trim();
    const clauses = parseRequisiteClauses(rawReq);
    if (clauses.length === 0) {
      return true;
    }

    const remainingCodes = new Set(remainingFixed.map((r) => r.code));

    const evalCurriculumAst = (node: RequisiteAstNode, allowConcurrent: boolean): boolean => {
      if (node.kind === 'CPS' || node.kind === 'TEXT') {
        // Standalone CPS / Level-CPS / degree text clauses are governed by curriculum mapping
        return true;
      }
      if (node.kind === 'UNIT') {
        const u = node.code.toUpperCase();
        if (simCompleted.has(u) || (allowConcurrent && studyingInT.has(u))) {
          return true;
        }
        // Only block if this prerequisite unit is pending in the student's own remainingFixed
        return !remainingCodes.has(u);
      }
      if (node.kind === 'OR') {
        return node.children.some((c) => evalCurriculumAst(c, allowConcurrent));
      }
      // AND
      return node.children.every((c) => evalCurriculumAst(c, allowConcurrent));
    };

    for (const clause of clauses) {
      if (clause.tag === 'AK' || clause.tag === 'E' || clause.tag === 'A') {
        // Assumed knowledge does not block; exclusions/anti-reqs are not scheduled concurrently on fixed sequence
        continue;
      }
      if (!clause.ast) continue;
      const allowConcurrent = clause.tag === 'CONCURRENT';
      if (!evalCurriculumAst(clause.ast, allowConcurrent)) {
        return false;
      }
    }

    return true;
  };

  const runSimulation = (allowOverload: boolean): FutureScheduleResult => {
    const termTotalWeight = new Map(baseTotalWeight);
    const termNonElectiveWeight = new Map(baseNonElectiveWeight);
    const termCourseCount = new Map(baseCourseCount);
    const termHasOjt = new Map(baseHasOjt);

    // Studying units in currentTerm are assumed Pass for future terms
    const simCompleted = new Set<string>([...initialCompletedUnits, ...initialStudyingUnits]);
    let simCPS = initialCPS;

    const remainingFixed = [...schedulableFixed];
    const placedFixed: ScheduledFixedPlacement[] = [];
    const placedElectives: ScheduledElectivePlacement[] = [];

    // Phase 1: Schedule Core / Major / OJT term-by-term from startOrder
    // Note: non-elective weight per term is ALWAYS capped at 3 (because 4th overload slot must be Elective).
    const maxNonElectiveWeightPerTerm = 3;
    let maxTermScanned = startOrder;
    const horizonLimit = startOrder + 24;

    for (let t = startOrder; t <= horizonLimit && remainingFixed.length > 0; t++) {
      maxTermScanned = t;
      let usedNonEl = termNonElectiveWeight.get(t) || 0;
      let usedCourses = termCourseCount.get(t) || 0;

      // Pick courses one-by-one for term t so same-term Concurrent-Req or capacity updates cleanly
      while (usedNonEl < maxNonElectiveWeightPerTerm && usedCourses < 3 && remainingFixed.length > 0) {
        const offeredNow = remainingFixed.filter(
          (item) =>
            isOfferedAt(item, t) &&
            usedNonEl + item.weight <= maxNonElectiveWeightPerTerm &&
            usedCourses + 1 <= 3
        );
        if (offeredNow.length === 0) break;

        // Filter by in-curriculum unit prerequisites
        const studyingInT = new Set<string>(
          placedFixed.filter((p) => p.targetOrder === t).map((p) => p.item.code)
        );
        let eligibleNow = offeredNow.filter((item) =>
          isFutureUnitPrereqMet(item, simCompleted, studyingInT, remainingFixed)
        );

        // Deadlock safeguard (e.g. mutual cycle): release if nothing placed at t and late horizon
        if (eligibleNow.length === 0 && studyingInT.size === 0 && t >= startOrder + 6) {
          eligibleNow = offeredNow;
        }

        if (eligibleNow.length === 0) break;

        // Priority sort:
        // 1) Avoid crowding OJT term if non-OJT courses have spare capacity elsewhere before planDone?
        //    Actually OJT has weight=2, and if a non-OJT course has earliestAllowedOrder > t it's already excluded.
        // 2) Scarcest next offering (furthest nextOfferingAfterT DESC) so rare offerings aren't pushed 1 year out
        // 3) Unlocks more pending courses DESC
        // 4) Earlier curriculum mappingOrder ASC
        // 5) Earlier termIndex ASC
        eligibleNow.sort((a, b) => {
          // Prefer OJT in its own mapped term first
          if (a.group === 'OJT' && a.mappingOrder === t && b.group !== 'OJT') return -1;
          if (b.group === 'OJT' && b.mappingOrder === t && a.group !== 'OJT') return 1;

          const nextA = getNextOfferingAfter(a, t);
          const nextB = getNextOfferingAfter(b, t);
          if (nextB !== nextA) return nextB - nextA;

          const unlockA = unlockScoreMap.get(a.code) || 0;
          const unlockB = unlockScoreMap.get(b.code) || 0;
          if (unlockB !== unlockA) return unlockB - unlockA;

          if (a.mappingOrder !== b.mappingOrder) return a.mappingOrder - b.mappingOrder;
          return a.termIndex - b.termIndex;
        });

        const chosen = eligibleNow[0];
        const idx = remainingFixed.findIndex((x) => x.code === chosen.code);
        if (idx >= 0) remainingFixed.splice(idx, 1);

        placedFixed.push({
          item: chosen,
          targetOrder: t,
          targetTerm: orderToTerm(t),
        });

        usedNonEl += chosen.weight;
        usedCourses += 1;
        termNonElectiveWeight.set(t, usedNonEl);
        termTotalWeight.set(t, (termTotalWeight.get(t) || 0) + chosen.weight);
        termCourseCount.set(t, usedCourses);
        if (chosen.group === 'OJT') termHasOjt.set(t, true);
      }

      // Advance simulation state after term t completes
      for (const p of placedFixed) {
        if (p.targetOrder === t) {
          simCompleted.add(p.item.code);
          simCPS += p.item.credit;
        }
      }
    }

    // Safety fallback if anything was still unplaced beyond horizonLimit
    for (const leftover of remainingFixed) {
      unscheduledFixed.push(leftover);
    }

    const maxFixedOrder =
      placedFixed.length > 0 ? Math.max(...placedFixed.map((p) => p.targetOrder)) : 0;

    // Phase 2: Schedule Electives
    let remainingElectives = unfilledElectivesCount;

    const tryPlaceElectiveInTerm = (t: number, maxWeightCap: number, maxCountCap: number): boolean => {
      if (remainingElectives <= 0) return false;
      const curW = termTotalWeight.get(t) || 0;
      const curC = termCourseCount.get(t) || 0;
      if (curW + 1 <= maxWeightCap && curC + 1 <= maxCountCap) {
        const termStr = orderToTerm(t);
        placedElectives.push({
          targetOrder: t,
          targetTerm: termStr,
          mappingTerm: termStr,
        });
        termTotalWeight.set(t, curW + 1);
        termCourseCount.set(t, curC + 1);
        remainingElectives--;
        return true;
      }
      return false;
    };

    const deadlineCeiling =
      planDoneOrder >= startOrder
        ? Math.max(planDoneOrder, maxFixedOrder)
        : Math.max(startOrder, maxFixedOrder);

    // Step 2a: Chronologically fill EVERY non-OJT term from startOrder up to minimum 3 courses
    // ("kể từ kì hiện tại +1 phải tối thiểu học 3 môn, nếu kì đó chỉ có 1 hoặc 2 môn core/major thì phải chèn elective vô fill đủ 3")
    const normalScanEnd = allowOverload ? deadlineCeiling : startOrder + 24;
    for (let t = startOrder; t <= normalScanEnd && remainingElectives > 0; t++) {
      if (termHasOjt.get(t)) continue;
      while (remainingElectives > 0 && tryPlaceElectiveInTerm(t, 3, 3)) {
        // fill up to 3
      }
    }
    // Step 2b: Also check OJT term's 3rd slot (weight 2 -> 3) if electives still remain within normalScanEnd
    for (let t = startOrder; t <= normalScanEnd && remainingElectives > 0; t++) {
      if (!termHasOjt.get(t)) continue;
      tryPlaceElectiveInTerm(t, 3, 3);
    }

    // Step 2c: If allowOverload is active and electives still remain, use 4th overload slot (strictly Elective!)
    if (allowOverload && remainingElectives > 0) {
      for (let t = startOrder; t <= deadlineCeiling && remainingElectives > 0; t++) {
        while (remainingElectives > 0 && tryPlaceElectiveInTerm(t, 4, 4)) {
          // fill 4th overload slot
        }
      }
      // Step 2d: If still remaining beyond deadlineCeiling, continue filling up to 4/term so delay is minimized
      for (let t = deadlineCeiling + 1; t <= startOrder + 24 && remainingElectives > 0; t++) {
        while (remainingElectives > 0 && tryPlaceElectiveInTerm(t, 4, 4)) {
          // fill up to 4
        }
      }
    }

    const maxElectiveOrder =
      placedElectives.length > 0
        ? Math.max(...placedElectives.map((p) => p.targetOrder))
        : 0;
    const maxScheduledOrder = Math.max(maxFixedOrder, maxElectiveOrder, maxTermScanned > startOrder ? 0 : 0);

    return {
      placedFixed,
      placedElectives,
      unscheduledFixed,
      maxScheduledOrder: Math.max(maxFixedOrder, maxElectiveOrder),
    };
  };

  // First try normal load: max 3 courses/term
  const normalResult = runSimulation(false);
  const canFinishOnTimeWith3 =
    planDoneOrder >= startOrder &&
    normalResult.maxScheduledOrder <= planDoneOrder &&
    normalResult.unscheduledFixed.length === 0;

  if (canFinishOnTimeWith3) {
    return normalResult;
  }

  // Time is tight (3/term would exceed planDone) or already past planDone -> allow flexible overload up to 4 (4th = Elective)
  return runSimulation(true);
}

/**
 * Generates the full Pathway & Graduation Report for a cohort of students.
 */
export function generatePathwayReport(
  students: Student[],
  dataset: Partial<DatasetState>,
  overrideCurrentTerm?: string,
  ojtOverrides?: Record<string, boolean>
): PathwayReportResult {
  const allTranscripts = dataset.allTranscripts || [];
  const transcriptsByStudent = dataset.transcriptsByStudent || new Map<string, TranscriptEntry[]>();
  const exemptionsByStudent = dataset.exemptionsByStudent || new Map<string, ExemptionEntry[]>();
  const courseCatalog = dataset.courseCatalog || new Map<string, CourseInfo>();
  const sequenceSheets = dataset.sequenceSheets || new Map<string, SheetMapping>();

  const currentTerm = overrideCurrentTerm || determineCurrentTerm(allTranscripts);
  const currentTermOrder = termToOrder(currentTerm);
  const transcriptCurrentTerm = determineCurrentTerm(allTranscripts);

  const summaries: PathwaySummaryItem[] = [];
  const details: PathwayDetailItem[] = [];
  const gridRows: PathwayGridStudentRow[] = [];
  const allGridTermsSet = new Set<string>();

  for (const student of students) {
    const stdCode = (student.student_code || '').trim().toUpperCase();
    const loginKey = (student.student_login || '').trim().toLowerCase();

    const byCodeT = stdCode ? transcriptsByStudent.get(stdCode) : undefined;
    const byLoginT = loginKey ? transcriptsByStudent.get(loginKey) : undefined;
    const extraTranscripts = (dataset as Partial<DatasetState> & { transcripts?: TranscriptEntry[] }).transcripts;
    const rawSingleTranscripts =
      students.length === 1 && Array.isArray(extraTranscripts) && extraTranscripts.length > 0
        ? extraTranscripts
        : undefined;
    const studentTranscripts =
      byCodeT && byCodeT.length > 0
        ? byCodeT
        : byLoginT && byLoginT.length > 0
        ? byLoginT
        : rawSingleTranscripts || [];

    const byCodeE = stdCode ? exemptionsByStudent.get(stdCode) : undefined;
    const byLoginE = loginKey ? exemptionsByStudent.get(loginKey) : undefined;
    const studentExemptions =
      byCodeE && byCodeE.length > 0
        ? byCodeE
        : byLoginE && byLoginE.length > 0
        ? byLoginE
        : [];

    // 1. Resolve sheet mapping & intake
    const sheetRes = mapMajorToSheet(student.course_intake, student.major_intake, student.curriculum);
    const sheetCode = sheetRes.sheetCode;
    const sheetMapping = sheetCode ? sequenceSheets.get(sheetCode) || null : null;

    let intakeRaw = student.intake_course || student.intake || '';
    let intakeCode = resolveDefaultIntakeCode(student, sheetMapping);
    if (!intakeCode) {
      intakeCode = normalizeTermToIntakeCode(intakeRaw) || formatSemester(intakeRaw);
    }

    const intakeOrder = termToOrder(intakeCode);

    // Resolve intake block in sheet
    let intakeBlock = null;
    if (sheetMapping && sheetMapping.intakes) {
      if (intakeCode && sheetMapping.intakes[intakeCode]) {
        intakeBlock = sheetMapping.intakes[intakeCode];
      } else {
        const keys = Object.keys(sheetMapping.intakes);
        if (keys.length > 0) {
          intakeBlock = sheetMapping.intakes[keys[0]];
        }
      }
    }

    // Safe fallback if student has no intake or mapping
    if (intakeOrder <= 0 || !intakeBlock) {
      const fallbackSummary: PathwaySummaryItem = {
        student,
        stdId: student.student_code || '—',
        fullName: student.full_name || '—',
        major: student.major_intake || student.course_intake || '—',
        intake: intakeCode || '—',
        currentTerm,
        currentSlot: 0,
        overBy: 0,
        planDone: '—',
        cummCPS: 0,
        coreCPS: 0,
        majorCPS: 0,
        electiveCPS: 0,
        missingCore: [],
        missingCoreStr: '—',
        missingMajor: [],
        missingMajorStr: '—',
        missingElectiveCount: 0,
        missingElectiveStr: '—',
        projectedGrad: '—',
        delayTerms: 0,
        status: 'Đúng tiến độ',
        notes: !sheetMapping ? 'Không tìm thấy sheet lộ trình tương ứng' : 'Chưa xác định được intake',
        ojtCategory: 'C',
        ojtLabel: '—',
        ojtCode: '—',
        passedElectivesCount: 0,
        hasCoursesAfterCurrentTerm: false,
      };
      summaries.push(fallbackSummary);
      continue;
    }

    // 2. Timeline metrics: planDone, currentSlot, overBy
    // Lộ trình chuẩn 9 kỳ: term 1 = intake, term 9 = intake + 8
    // Use actual intake order for Plan done, not resolved intake code (which may be a fallback)
    const rawIntakeCode = normalizeTermToIntakeCode(intakeRaw) || formatSemester(intakeRaw);
    const rawIntakeOrder = termToOrder(rawIntakeCode);
    const planDoneOrder = (rawIntakeOrder > 0 ? rawIntakeOrder : intakeOrder) + 8;
    const planDone = orderToTerm(planDoneOrder);


    // currentSlot: số kỳ theo lịch tính từ Intake course đến Kỳ hiện tại (kỳ 1 = intake course)
    const effectiveIntake = rawIntakeOrder > 0 ? rawIntakeCode : intakeCode;
    const diff = calculateTermsDifference(effectiveIntake, currentTerm);
    const currentSlot = diff >= 0 ? diff + 1 : 0;
    const overBy = Math.max(0, currentSlot - 9);

    // 3. Process Transcripts & Exemptions for this student
    // Index attempts per course code (ignoring GC / VOV / Foundation English for academic CPS & pathway)
    // Separately index VOV* transcript attempts & exemptions for Pathway Grid display (0 CPS, no retake scheduling)
    const attemptsByCode = new Map<string, TranscriptEntry[]>();
    const vovAttemptsByCode = new Map<string, TranscriptEntry[]>();
    for (const t of studentTranscripts) {
      const c = (t.unit_code || '').trim().toUpperCase();
      if (!c) continue;
      if (c.startsWith('VOV')) {
        if (!vovAttemptsByCode.has(c)) {
          vovAttemptsByCode.set(c, []);
        }
        vovAttemptsByCode.get(c)!.push(t);
        continue;
      }
      if (isGCOrVOVCourse(c, t.category, t.unit_name)) continue;
      if (!attemptsByCode.has(c)) {
        attemptsByCode.set(c, []);
      }
      attemptsByCode.get(c)!.push(t);
    }

    // Sort each course's attempts by semester chronologically
    for (const [, atts] of attemptsByCode.entries()) {
      atts.sort((a, b) => termToOrder(a.subject_semester) - termToOrder(b.subject_semester));
    }
    for (const [, atts] of vovAttemptsByCode.entries()) {
      atts.sort((a, b) => termToOrder(a.subject_semester) - termToOrder(b.subject_semester));
    }

    // Track exemption codes
    const exemptRealCodes = new Set<string>();
    const vovExemptMap = new Map<string, ExemptionEntry>();
    let xmExemptionCount = 0;
    for (const ex of studentExemptions) {
      const exCode = (ex.subject_code || '').trim().toUpperCase();
      if (ex.isXM || exCode.startsWith('XM')) {
        xmExemptionCount += Math.max(1, Math.round((ex.number_credit || 12.5) / 12.5));
      } else if (exCode.startsWith('VOV')) {
        if (!vovExemptMap.has(exCode)) {
          vovExemptMap.set(exCode, ex);
        }
      } else if (exCode && !isGCOrVOVCourse(exCode, undefined, ex.subject_name)) {
        exemptRealCodes.add(exCode);
      }
    }

    // Helper to evaluate a course's status for this student
    const evaluateCourseStatus = (cCode: string) => {
      const clean = cCode.trim().toUpperCase();
      if (exemptRealCodes.has(clean)) {
        return { status: 'Pass', mark: 'Exempt', actualTerm: '', isCompleted: true, isStudying: false };
      }
      const attempts = attemptsByCode.get(clean);
      if (!attempts || attempts.length === 0) {
        return { status: 'Chưa học', mark: '—', actualTerm: '', isCompleted: false, isStudying: false };
      }
      // Rule 5: If any attempt is Pass or Transfer, or if latest attempt is Pass -> Pass!
      const hasPass = attempts.some((a) => {
        const sc = (a.status || '').trim().toLowerCase();
        return sc === 'pass' || sc === 'transfer' || sc === 'passed';
      });
      if (hasPass) {
        const passAttempt = [...attempts].reverse().find((a) => {
          const sc = (a.status || '').trim().toLowerCase();
          return sc === 'pass' || sc === 'transfer' || sc === 'passed';
        }) || attempts[attempts.length - 1];
        return {
          status: 'Pass',
          mark: passAttempt.mark || 'Pass',
          actualTerm: formatSemester(passAttempt.subject_semester),
          isCompleted: true,
          isStudying: false,
        };
      }
      // Latest attempt
      const latest = attempts[attempts.length - 1];
      const sc = (latest.status || '').trim().toLowerCase();
      if (sc === 'studying' || sc === 'enrolled' || sc === 'in progress') {
        return {
          status: 'Studying',
          mark: '--',
          actualTerm: formatSemester(latest.subject_semester),
          isCompleted: false,
          isStudying: true,
        };
      }
      if (sc === 'fail' || sc === 'failed') {
        return {
          status: 'Fail',
          mark: latest.mark || 'Fail',
          actualTerm: formatSemester(latest.subject_semester),
          isCompleted: false,
          isStudying: false,
        };
      }
      return {
        status: latest.status || '--',
        mark: latest.mark || '—',
        actualTerm: formatSemester(latest.subject_semester),
        isCompleted: false,
        isStudying: false,
      };
    };

    // Build Student Transcript Profile to evaluate OJT status per-student
    const profile = buildStudentTranscriptProfile(
      student,
      studentTranscripts,
      studentExemptions,
      courseCatalog
    );

    // Collect fixed courses from intake block (excluding OJT, Electives, GC/VOV)
    const fixedSetForOjt = new Set<string>();
    intakeBlock.terms.forEach((termSeq) => {
      termSeq.courses.forEach((rawCode) => {
        const clean = rawCode.trim().toUpperCase();
        if (!clean || isGCOrVOVCourse(clean)) return;
        if (clean === 'ELECTIVE' || clean.includes('ELECTIVE') || clean.includes('SUBJECT')) return;
        if (isOjtCourse(clean) || clean === 'ICT20016' || clean === 'MDA20021' || clean === 'BUS20015') return;
        fixedSetForOjt.add(clean);
      });
    });

    const ojtEval = evaluateStudentOjtStatus(profile, sheetCode, fixedSetForOjt);
    let ojtCategory: 'A' | 'B' | 'C' = 'C';
    let ojtLabel = '';
    
    // Apply explicit override if user toggled the Eye button in Pathway grid
    const hasExplicitOjtOverride =
      ojtOverrides !== undefined &&
      Object.prototype.hasOwnProperty.call(ojtOverrides, stdCode);
    const explicitOjtValue = hasExplicitOjtOverride ? ojtOverrides![stdCode] : undefined;

    if (ojtEval.hasPassedOjt || ojtEval.isStudyingOjt) {
      ojtCategory = 'A';
      ojtLabel = 'Chốt OJT (23 môn)';
    } else if (hasExplicitOjtOverride) {
      if (explicitOjtValue) {
        ojtCategory = 'C';
        ojtLabel = 'Chọn OJT (23 môn)';
      } else {
        ojtCategory = 'B';
        ojtLabel = `Chốt 2 Elective (24 môn, đã đạt ${ojtEval.passedElectivesCount} elective)`;
      }
    } else if (ojtEval.hasSubstituteElectives) {
      ojtCategory = 'B';
      ojtLabel = `Chốt 2 Elective (24 môn, đã đạt ${ojtEval.passedElectivesCount} elective)`;
    } else {
      ojtCategory = 'C';
      ojtLabel = 'Còn 2 lựa chọn (OJT 23 môn / 2 Elective 24 môn)';
    }

    // Check if intake block has OJT mapped
    let hasOjtInSheet = false;
    let ojtMappingInfo: { code: string; mappingTerm: string; termIndex: number } | null = null;
    let requiredElectiveSlots = 0;

    intakeBlock.terms.forEach((termSeq, tIdx) => {
      const termIndex = tIdx + 1;
      const mTerm = formatSemester(termSeq.termName);
      termSeq.courses.forEach((rawCode) => {
        const clean = rawCode.trim().toUpperCase();
        if (!clean || isGCOrVOVCourse(clean)) return;
        if (clean === 'ELECTIVE' || clean.includes('ELECTIVE') || clean.includes('SUBJECT')) {
          requiredElectiveSlots++;
          return;
        }
        if (isOjtCourse(clean) || clean === 'ICT20016' || clean === 'MDA20021' || clean === 'BUS20015') {
          hasOjtInSheet = true;
          if (!ojtMappingInfo) {
            ojtMappingInfo = { code: clean, mappingTerm: mTerm, termIndex };
          }
        }
      });
    });

    const isMcmn = sheetCode?.startsWith('MCMN') || false;
    const defaultElectivesWithoutOjt = isMcmn ? 12 : 8;

    // Expected Elective Count based on Category:
    // 1. Đã Pass/Studying OJT: path 23 môn -> expectedElectiveCount = defaultElectivesWithoutOjt - 2
    // 2. Chưa OJT nhưng đã có >= 2 elective thay thế (hoặc tắt OJT): path 24 môn -> expectedElectiveCount = defaultElectivesWithoutOjt
    // 3. Chưa chốt / bật OJT: path 23 môn -> expectedElectiveCount = defaultElectivesWithoutOjt - 2
    let expectedElectiveCount = defaultElectivesWithoutOjt;
    if (hasOjtInSheet || (hasExplicitOjtOverride && explicitOjtValue)) {
      if (ojtCategory === 'B') {
        expectedElectiveCount = defaultElectivesWithoutOjt;
      } else {
        expectedElectiveCount = defaultElectivesWithoutOjt - 2;
      }
    } else {
      expectedElectiveCount = requiredElectiveSlots > 0 ? requiredElectiveSlots : defaultElectivesWithoutOjt;
    }

    // 4. Extract distinct required Core/Major/OJT subjects
    const requiredFixedCourses: {
      code: string;
      group: 'Core' | 'Major' | 'OJT';
      mappingTerm: string;
      termIndex: number;
    }[] = [];
    const seenFixedCodes = new Set<string>();

    intakeBlock.terms.forEach((termSeq, tIdx) => {
      const termIndex = tIdx + 1;
      const mTerm = formatSemester(termSeq.termName);
      if (mTerm) allGridTermsSet.add(mTerm);

      termSeq.courses.forEach((rawCode) => {
        const clean = rawCode.trim().toUpperCase();
        if (!clean || isGCOrVOVCourse(clean)) return;

        const isElective = clean === 'ELECTIVE' || clean.includes('ELECTIVE') || clean.includes('SUBJECT');
        if (isElective) return;

        const isOjt = isOjtCourse(clean) || clean === 'ICT20016' || clean === 'MDA20021' || clean === 'BUS20015';
        if (isOjt) {
          // Category B (Chưa học OJT nhưng đã có >= 2 elective thay thế / tắt OJT): KHÔNG hiện OJT trên grid
          if (ojtCategory === 'B') return;
        }

        const cInfo = courseCatalog.get(clean);
        const cType = (cInfo?.type || '').toUpperCase();
        const group: 'Core' | 'Major' | 'OJT' = isOjt ? 'OJT' : (cType.includes('CORE') ? 'Core' : 'Major');

        if (!seenFixedCodes.has(clean)) {
          seenFixedCodes.add(clean);
          requiredFixedCourses.push({
            code: clean,
            group,
            mappingTerm: mTerm,
            termIndex,
          });
        }
      });
    });

    // If user explicitly toggled OJT ON for a student whose intakeBlock omitted OJT, inject expected OJT
    if (!hasOjtInSheet && hasExplicitOjtOverride && explicitOjtValue && ojtCategory === 'C') {
      const expectedOjt = ojtEval.expectedOjtCode;
      if (expectedOjt && !seenFixedCodes.has(expectedOjt)) {
        seenFixedCodes.add(expectedOjt);
        requiredFixedCourses.push({
          code: expectedOjt,
          group: 'OJT',
          mappingTerm: orderToTerm(Math.max(currentTermOrder + 1, planDoneOrder - 1)),
          termIndex: 8,
        });
      }
    }

    // In Category B: mark all OJT codes as seen so Elective loop won't misclassify OJT as an elective
    seenFixedCodes.add(ojtEval.expectedOjtCode);
    seenFixedCodes.add('ICT20016');
    seenFixedCodes.add('MDA20021');
    seenFixedCodes.add('BUS20015');

    const studentGridTermsMap = new Map<string, PathwayGridCell[]>();
    const addGridCell = (term: string, cell: PathwayGridCell) => {
      allGridTermsSet.add(term);
      if (!studentGridTermsMap.has(term)) {
        studentGridTermsMap.set(term, []);
      }
      studentGridTermsMap.get(term)!.push(cell);
    };

    const missingCore: string[] = [];
    const missingMajor: string[] = [];
    const studyingCourseCodes: string[] = [];
    const failCourseCodes: string[] = [];
    const uncompletedTargetTerms: number[] = [];
    const outOfSequenceNotes: string[] = [];
    let hasUnscheduled = false;
    const unscheduledCourses: string[] = [];
    const pendingFixedQueue: PendingFixedCourse[] = [];
    const isExactIntakeMatch = rawIntakeCode === intakeCode;

    let coreCPS = 0;
    let majorCPS = 0;

    // Process each required Core, Major, and OJT course
    for (const req of requiredFixedCourses) {
      const clean = req.code;
      const cInfo = courseCatalog.get(clean);
      const credit = req.group === 'OJT' ? 25 : cInfo?.cps || 12.5;

      // 1. Exemption check
      if (exemptRealCodes.has(clean)) {
        if (req.group === 'Core') coreCPS += credit;
        else majorCPS += credit;

        addGridCell(intakeCode, {
          courseCode: clean,
          courseName: cInfo?.name || clean,
          group: req.group,
          status: 'Pass',
          mark: 'Exempt',
          actualTerm: intakeCode,
          mappingTerm: req.mappingTerm,
          isOutOfSequence: false,
        });

        details.push({
          stdId: student.student_code,
          termIndex: req.termIndex,
          mappingTerm: req.mappingTerm,
          actualTerm: intakeCode,
          courseCode: clean,
          courseName: cInfo?.name || clean,
          group: req.group,
          credit,
          mark: 'Exempt',
          status: 'Pass',
          isOutOfSequence: 'N',
        });
        continue;
      }

      const attempts = attemptsByCode.get(clean) || [];

      if (attempts.length > 0) {
        let hasPass = false;
        let hadPreviousFail = false;
        let isStudying = false;

        for (const att of attempts) {
          const sc = (att.status || '').trim().toLowerCase().replace(/[-_]/g, ' ').replace(/\s+/g, ' ');
          const rawActTerm = formatSemester(att.subject_semester);
          const hasRealTerm = Boolean(rawActTerm && rawActTerm !== '--' && rawActTerm !== '—' && termToOrder(rawActTerm) > 0);
          const isStudyingStatus = sc === 'studying' || sc === 'enrolled' || sc === 'in progress';
          const isPassStatus =
            sc === 'pass' || sc === 'transfer' || sc === 'passed' || sc === 'exemption' || sc === 'exempt';
          const isFailStatus = sc === 'fail' || sc === 'failed';

          // Never drop passed/studying/failed attempts when subject_semester is missing in DB
          const actTerm = hasRealTerm
            ? rawActTerm
            : isStudyingStatus
            ? transcriptCurrentTerm || currentTerm || req.mappingTerm || intakeCode
            : req.mappingTerm || intakeCode || transcriptCurrentTerm || currentTerm;
          if (!actTerm) continue;

          const isOut = hasRealTerm && actTerm !== req.mappingTerm;
          if (isOut) {
            outOfSequenceNotes.push(`${clean} (học ở ${actTerm} thay vì ${req.mappingTerm})`);
          }

          const isFuture = hasRealTerm && termToOrder(actTerm) > currentTermOrder;
          const missingTermTag = hasRealTerm ? undefined : 'Chưa rõ kỳ học';

          if (isPassStatus) {
            hasPass = true;
            const isExemptAttempt = sc === 'exemption' || sc === 'exempt';
            const statusToShow: 'Pass' | 'Pass lại' = hadPreviousFail ? 'Pass lại' : 'Pass';
            const defaultMark = isExemptAttempt ? 'Exempt' : 'Pass';
            const markToShow = isFuture ? undefined : (att.mark || defaultMark);

            addGridCell(actTerm, {
              courseCode: clean,
              courseName: cInfo?.name || clean,
              group: req.group,
              status: statusToShow,
              mark: markToShow,
              actualTerm: hasRealTerm ? actTerm : '',
              mappingTerm: req.mappingTerm,
              isOutOfSequence: isOut,
              isRetake: hadPreviousFail,
              customTag: missingTermTag,
            });

            details.push({
              stdId: student.student_code,
              termIndex: req.termIndex,
              mappingTerm: req.mappingTerm,
              actualTerm: hasRealTerm ? actTerm : '—',
              courseCode: clean,
              courseName: cInfo?.name || clean,
              group: req.group,
              credit,
              mark: markToShow || defaultMark,
              status: statusToShow,
              isOutOfSequence: isOut ? 'Y' : 'N',
            });
          } else if (isStudyingStatus) {
            isStudying = true;
            studyingCourseCodes.push(clean);
            uncompletedTargetTerms.push(currentTermOrder);

            addGridCell(actTerm, {
              courseCode: clean,
              courseName: cInfo?.name || clean,
              group: req.group,
              status: 'Studying',
              mark: undefined,
              actualTerm: hasRealTerm ? actTerm : '',
              mappingTerm: req.mappingTerm,
              isOutOfSequence: isOut,
              customTag: missingTermTag,
            });

            details.push({
              stdId: student.student_code,
              termIndex: req.termIndex,
              mappingTerm: req.mappingTerm,
              actualTerm: hasRealTerm ? actTerm : '—',
              courseCode: clean,
              courseName: cInfo?.name || clean,
              group: req.group,
              credit,
              mark: '--',
              status: 'Studying',
              isOutOfSequence: isOut ? 'Y' : 'N',
            });
          } else if (isFailStatus) {
            hadPreviousFail = true;
            const markToShow = isFuture ? undefined : (att.mark || 'Fail');

            addGridCell(actTerm, {
              courseCode: clean,
              courseName: cInfo?.name || clean,
              group: req.group,
              status: 'Fail',
              mark: markToShow,
              actualTerm: hasRealTerm ? actTerm : '',
              mappingTerm: req.mappingTerm,
              isOutOfSequence: isOut,
              isFail: true,
              customTag: missingTermTag,
            });

            details.push({
              stdId: student.student_code,
              termIndex: req.termIndex,
              mappingTerm: req.mappingTerm,
              actualTerm: hasRealTerm ? actTerm : '—',
              courseCode: clean,
              courseName: cInfo?.name || clean,
              group: req.group,
              credit: 0,
              mark: markToShow || 'Fail',
              status: 'Fail',
              isOutOfSequence: isOut ? 'Y' : 'N',
            });
          }
        }

        if (hasPass) {
          if (req.group === 'Core') coreCPS += credit;
          else majorCPS += credit;
        } else if (isStudying) {
          if (req.group === 'Core') coreCPS += credit;
          else majorCPS += credit;
        } else {
          // Failed and not yet retaken or studying -> enqueue for future scheduling >= currentTermOrder + 1
          if (hadPreviousFail) {
            failCourseCodes.push(clean);
          }
          const isOjtCourseReq = req.group === 'OJT';
          const ojtBadge = undefined;

          if (isOjtCourseReq && ojtCategory === 'C') {
            missingMajor.push(`${clean} (hoặc 2 Elective)`);
          } else if (req.group === 'Core') {
            missingCore.push(clean);
          } else {
            missingMajor.push(clean);
          }

          const mappingOrder = termToOrder(req.mappingTerm);
          let offeredOrders = collectFutureOfferingOrders(clean, currentTermOrder, sequenceSheets, sheetMapping);
          if (isOjtCourseReq && offeredOrders.length === 0) {
            offeredOrders = [Math.max(currentTermOrder + 1, mappingOrder || 0)];
          }
          const earliestAllowedOrder =
            isExactIntakeMatch && mappingOrder > currentTermOrder
              ? mappingOrder
              : currentTermOrder + 1;

          pendingFixedQueue.push({
            code: clean,
            name: cInfo?.name || clean,
            group: req.group,
            credit,
            weight: isOjtCourseReq ? 2 : 1,
            mappingTerm: req.mappingTerm,
            mappingOrder,
            termIndex: req.termIndex,
            ojtBadge,
            offeredOrders,
            earliestAllowedOrder,
          });
        }
      } else {
        // Never taken -> enqueue for future scheduling >= currentTermOrder + 1
        const isOjtCourseReq = req.group === 'OJT';
        const ojtBadge = undefined;

        if (isOjtCourseReq && ojtCategory === 'C') {
          missingMajor.push(`${clean} (hoặc 2 Elective)`);
        } else if (req.group === 'Core') {
          missingCore.push(clean);
        } else {
          missingMajor.push(clean);
        }

        const mappingOrder = termToOrder(req.mappingTerm);
        let offeredOrders = collectFutureOfferingOrders(clean, currentTermOrder, sequenceSheets, sheetMapping);
        if (isOjtCourseReq && offeredOrders.length === 0) {
          offeredOrders = [Math.max(currentTermOrder + 1, mappingOrder || 0)];
        }
        const earliestAllowedOrder =
          isExactIntakeMatch && mappingOrder > currentTermOrder
            ? mappingOrder
            : currentTermOrder + 1;

        pendingFixedQueue.push({
          code: clean,
          name: cInfo?.name || clean,
          group: req.group,
          credit,
          weight: isOjtCourseReq ? 2 : 1,
          mappingTerm: req.mappingTerm,
          mappingOrder,
          termIndex: req.termIndex,
          ojtBadge,
          offeredOrders,
          earliestAllowedOrder,
        });
      }
    }

    // Process Elective slots truthfully
    let electiveCPS = 0;
    let completedElectivesCount = 0;
    let studyingElectivesCount = 0;

    // 1. XM exemptions
    for (let i = 0; i < xmExemptionCount; i++) {
      if (completedElectivesCount < expectedElectiveCount) {
        completedElectivesCount++;
        electiveCPS += 12.5;

        addGridCell(intakeCode, {
          courseCode: 'ELECTIVE (XM)',
          courseName: 'Miễn giảm Elective (XM)',
          group: 'Elective',
          status: 'Pass',
          mark: 'Exempt',
          actualTerm: intakeCode,
          isOutOfSequence: false,
        });

        details.push({
          stdId: student.student_code,
          termIndex: 0,
          mappingTerm: intakeCode,
          actualTerm: intakeCode,
          courseCode: 'ELECTIVE (XM)',
          courseName: 'Miễn giảm Elective (XM)',
          group: 'Elective',
          credit: 12.5,
          mark: 'Exempt',
          status: 'Pass',
          isOutOfSequence: 'N',
        });
      }
    }

    // 2. Non-fixed course transcripts (Electives)
    for (const [cCode, atts] of attemptsByCode.entries()) {
      if (seenFixedCodes.has(cCode) || isGCOrVOVCourse(cCode)) continue;
      const cInfo = courseCatalog.get(cCode);

      let elHadFail = false;
      let elHasPass = false;
      let elIsStudying = false;

      for (const att of atts) {
        const sc = (att.status || '').trim().toLowerCase().replace(/[-_]/g, ' ').replace(/\s+/g, ' ');
        const rawActTerm = formatSemester(att.subject_semester);
        const hasRealTerm = Boolean(rawActTerm && rawActTerm !== '--' && rawActTerm !== '—' && termToOrder(rawActTerm) > 0);
        const isStudyingStatus = sc === 'studying' || sc === 'enrolled' || sc === 'in progress';
        const isPassStatus =
          sc === 'pass' || sc === 'transfer' || sc === 'passed' || sc === 'exemption' || sc === 'exempt';
        const isFailStatus = sc === 'fail' || sc === 'failed';

        // Never drop elective attempts when subject_semester is missing in DB
        const actTerm = hasRealTerm
          ? rawActTerm
          : isStudyingStatus
          ? transcriptCurrentTerm || currentTerm || intakeCode
          : intakeCode || transcriptCurrentTerm || currentTerm;
        if (!actTerm) continue;

        const isFuture = hasRealTerm && termToOrder(actTerm) > currentTermOrder;
        const missingTermTag = hasRealTerm ? undefined : 'Chưa rõ kỳ học';

        if (isPassStatus) {
          elHasPass = true;
          const isExemptAttempt = sc === 'exemption' || sc === 'exempt';
          const statusToShow: 'Pass' | 'Pass lại' = elHadFail ? 'Pass lại' : 'Pass';
          const defaultMark = isExemptAttempt ? 'Exempt' : 'Pass';
          const markToShow = isFuture ? undefined : (att.mark || defaultMark);

          addGridCell(actTerm, {
            courseCode: cCode,
            courseName: cInfo?.name || cCode,
            group: 'Elective',
            status: statusToShow,
            mark: markToShow,
            actualTerm: hasRealTerm ? actTerm : '',
            isOutOfSequence: false,
            isRetake: elHadFail,
            customTag: missingTermTag,
          });

          details.push({
            stdId: student.student_code,
            termIndex: 0,
            mappingTerm: actTerm,
            actualTerm: hasRealTerm ? actTerm : '—',
            courseCode: cCode,
            courseName: cInfo?.name || cCode,
            group: 'Elective',
            credit: 12.5,
            mark: markToShow || defaultMark,
            status: statusToShow,
            isOutOfSequence: 'N',
          });
        } else if (isStudyingStatus) {
          elIsStudying = true;
          studyingCourseCodes.push(cCode);
          uncompletedTargetTerms.push(currentTermOrder);

          addGridCell(actTerm, {
            courseCode: cCode,
            courseName: cInfo?.name || cCode,
            group: 'Elective',
            status: 'Studying',
            mark: undefined,
            actualTerm: hasRealTerm ? actTerm : '',
            isOutOfSequence: false,
            customTag: missingTermTag,
          });

          details.push({
            stdId: student.student_code,
            termIndex: 0,
            mappingTerm: actTerm,
            actualTerm: hasRealTerm ? actTerm : '—',
            courseCode: cCode,
            courseName: cInfo?.name || cCode,
            group: 'Elective',
            credit: 12.5,
            mark: '--',
            status: 'Studying',
            isOutOfSequence: 'N',
          });
        } else if (isFailStatus) {
          elHadFail = true;
          const markToShow = isFuture ? undefined : (att.mark || 'Fail');

          addGridCell(actTerm, {
            courseCode: cCode,
            courseName: cInfo?.name || cCode,
            group: 'Elective',
            status: 'Fail',
            mark: markToShow,
            actualTerm: hasRealTerm ? actTerm : '',
            isOutOfSequence: false,
            isFail: true,
            customTag: missingTermTag,
          });

          details.push({
            stdId: student.student_code,
            termIndex: 0,
            mappingTerm: actTerm,
            actualTerm: hasRealTerm ? actTerm : '—',
            courseCode: cCode,
            courseName: cInfo?.name || cCode,
            group: 'Elective',
            credit: 0,
            mark: markToShow || 'Fail',
            status: 'Fail',
            isOutOfSequence: 'N',
          });
        }
      }

      if (elHasPass && completedElectivesCount < expectedElectiveCount) {
        completedElectivesCount++;
        electiveCPS += 12.5;
      } else if (elIsStudying && (completedElectivesCount + studyingElectivesCount) < expectedElectiveCount) {
        studyingElectivesCount++;
        electiveCPS += 12.5;
      }
    }

    // 2B. Vovinam (VOV*) transcript & exemption entries -> display on Pathway Grid (0 CPS)
    const getVovDisplayName = (vCode: string, fallbackUnitName?: string): string => {
      const cInfo = courseCatalog.get(vCode);
      const vovFallbackName =
        vCode === 'VOV101'
          ? 'Vovinam 1'
          : vCode === 'VOV102' || vCode === 'VOV201'
          ? 'Vovinam 2'
          : vCode === 'VOV301'
          ? 'Vovinam 3'
          : vCode === 'VOV401'
          ? 'Vovinam 4'
          : vCode;
      return cInfo?.name || fallbackUnitName || vovFallbackName;
    };

    const vovStateByCode = new Map<
      string,
      { isCompleted: boolean; isStudying: boolean; studyingOrder: number; hasFailedOnly: boolean }
    >();

    const allStudentVovCodes = Array.from(
      new Set([...vovAttemptsByCode.keys(), ...vovExemptMap.keys()])
    ).sort((a, b) => a.localeCompare(b));

    for (const vCode of allStudentVovCodes) {
      const atts = vovAttemptsByCode.get(vCode) || [];
      const ex = vovExemptMap.get(vCode);
      const vovName = getVovDisplayName(
        vCode,
        atts[atts.length - 1]?.unit_name || ex?.subject_name
      );

      const hasPassOrExemptAttempt = atts.some((a) => {
        const sc = (a.status || '').trim().toLowerCase().replace(/[-_]/g, ' ').replace(/\s+/g, ' ');
        return sc === 'pass' || sc === 'transfer' || sc === 'passed' || sc === 'exemption' || sc === 'exempt';
      });

      if (ex && !hasPassOrExemptAttempt && intakeCode) {
        addGridCell(intakeCode, {
          courseCode: vCode,
          courseName: vovName,
          group: 'VOV',
          status: 'Pass',
          mark: 'Exempt',
          actualTerm: intakeCode,
          isOutOfSequence: false,
        });

        details.push({
          stdId: student.student_code,
          termIndex: 0,
          mappingTerm: intakeCode,
          actualTerm: intakeCode,
          courseCode: vCode,
          courseName: vovName,
          group: 'VOV',
          credit: 0,
          mark: 'Exempt',
          status: 'Pass',
          isOutOfSequence: 'N',
        });
      }

      let vovHadFail = false;
      let vovHasPass = Boolean(ex) || hasPassOrExemptAttempt;
      let isStudyingLatest = false;
      let studyingOrder = 0;

      for (const att of atts) {
        const sc = (att.status || '').trim().toLowerCase().replace(/[-_]/g, ' ').replace(/\s+/g, ' ');
        const actTerm = formatSemester(att.subject_semester) || intakeCode;
        if (!actTerm) continue;

        const actOrder = termToOrder(actTerm);
        const isFuture = actOrder > currentTermOrder;

        if (sc === 'pass' || sc === 'transfer' || sc === 'passed' || sc === 'exemption' || sc === 'exempt') {
          vovHasPass = true;
          isStudyingLatest = false;
          const statusToShow: 'Pass' | 'Pass lại' = vovHadFail ? 'Pass lại' : 'Pass';
          const defaultMark = sc === 'exemption' || sc === 'exempt' ? 'Exempt' : 'Pass';
          const markToShow = isFuture ? undefined : (att.mark || defaultMark);

          addGridCell(actTerm, {
            courseCode: vCode,
            courseName: vovName,
            group: 'VOV',
            status: statusToShow,
            mark: markToShow,
            actualTerm: actTerm,
            isOutOfSequence: false,
            isRetake: vovHadFail,
          });

          details.push({
            stdId: student.student_code,
            termIndex: 0,
            mappingTerm: actTerm,
            actualTerm: actTerm,
            courseCode: vCode,
            courseName: vovName,
            group: 'VOV',
            credit: 0,
            mark: markToShow || defaultMark,
            status: statusToShow,
            isOutOfSequence: 'N',
          });
        } else if (sc === 'studying' || sc === 'enrolled' || sc === 'in progress') {
          isStudyingLatest = true;
          studyingOrder = Math.max(studyingOrder, actOrder);
          addGridCell(actTerm, {
            courseCode: vCode,
            courseName: vovName,
            group: 'VOV',
            status: 'Studying',
            mark: undefined,
            actualTerm: actTerm,
            isOutOfSequence: false,
          });

          details.push({
            stdId: student.student_code,
            termIndex: 0,
            mappingTerm: actTerm,
            actualTerm: actTerm,
            courseCode: vCode,
            courseName: vovName,
            group: 'VOV',
            credit: 0,
            mark: '--',
            status: 'Studying',
            isOutOfSequence: 'N',
          });
        } else if (sc === 'fail' || sc === 'failed') {
          vovHadFail = true;
          isStudyingLatest = false;
          const markToShow = isFuture ? undefined : (att.mark || 'Fail');

          addGridCell(actTerm, {
            courseCode: vCode,
            courseName: vovName,
            group: 'VOV',
            status: 'Fail',
            mark: markToShow,
            actualTerm: actTerm,
            isOutOfSequence: false,
            isFail: true,
          });

          details.push({
            stdId: student.student_code,
            termIndex: 0,
            mappingTerm: actTerm,
            actualTerm: actTerm,
            courseCode: vCode,
            courseName: vovName,
            group: 'VOV',
            credit: 0,
            mark: markToShow || 'Fail',
            status: 'Fail',
            isOutOfSequence: 'N',
          });
        }
      }

      const isCompleted = vovHasPass;
      const isStudying = !isCompleted && isStudyingLatest;
      const hasFailedOnly = !isCompleted && !isStudying && vovHadFail;
      vovStateByCode.set(vCode, {
        isCompleted,
        isStudying,
        studyingOrder,
        hasFailedOnly,
      });
    }

    // 3. Unfilled Electives slots & adaptive future scheduling (>= currentTermOrder + 1)
    const totalValidElectives = completedElectivesCount + studyingElectivesCount;
    const missingElectiveCount = Math.max(0, expectedElectiveCount - completedElectivesCount);
    const missingElectiveStr = missingElectiveCount > 0 ? `ELECTIVE x ${missingElectiveCount}` : '—';
    const unfilledElectivesCount = Math.max(0, expectedElectiveCount - totalValidElectives);

    const preferredElectiveOrders: number[] = [];
    if (isExactIntakeMatch) {
      intakeBlock.terms.forEach((termSeq) => {
        const mTerm = formatSemester(termSeq.termName);
        const mOrder = termToOrder(mTerm);
        if (mOrder > currentTermOrder) {
          const elCount = termSeq.courses.filter(
            (c) => c.toUpperCase().includes('ELECTIVE') || c.toUpperCase().includes('SUBJECT')
          ).length;
          for (let i = 0; i < elCount; i++) {
            preferredElectiveOrders.push(mOrder);
          }
        }
      });
    }

    const cummCPS = coreCPS + majorCPS + electiveCPS;

    const scheduleResult = scheduleFutureCourses({
      pendingFixed: pendingFixedQueue,
      unfilledElectivesCount,
      preferredElectiveOrders,
      currentTermOrder,
      planDoneOrder,
      existingFutureTermsMap: studentGridTermsMap,
      initialCompletedUnits: profile.completedUnits,
      initialStudyingUnits: profile.studyingUnits,
      initialFailedUnits: profile.failedUnits,
      initialCPS: cummCPS,
      courseCatalog,
      sheetCode,
      student,
    });

    for (const placed of scheduleResult.placedFixed) {
      const { item, targetOrder, targetTerm } = placed;
      uncompletedTargetTerms.push(targetOrder);

      addGridCell(targetTerm, {
        courseCode: item.code,
        courseName: item.name,
        group: item.group,
        status: 'Chưa ĐK',
        mark: undefined,
        mappingTerm: item.mappingTerm,
        isOutOfSequence: false,
        customTag: item.ojtBadge,
      });

      details.push({
        stdId: student.student_code,
        termIndex: item.termIndex,
        mappingTerm: item.mappingTerm,
        actualTerm: targetTerm,
        courseCode: item.code,
        courseName: item.name,
        group: item.group,
        credit: item.credit,
        mark: '—',
        status: item.ojtBadge ? 'Chưa ĐK (có thể thay bằng 2 Elective)' : 'Chưa ĐK',
        isOutOfSequence: 'N',
      });
    }

    for (const unsched of scheduleResult.unscheduledFixed) {
      hasUnscheduled = true;
      unscheduledCourses.push(unsched.code);

      addGridCell('Không có lịch', {
        courseCode: unsched.code,
        courseName: unsched.name,
        group: unsched.group,
        status: 'Không có lịch',
        mark: undefined,
        mappingTerm: unsched.mappingTerm,
        isOutOfSequence: false,
      });

      details.push({
        stdId: student.student_code,
        termIndex: unsched.termIndex,
        mappingTerm: unsched.mappingTerm,
        actualTerm: 'Không có lịch',
        courseCode: unsched.code,
        courseName: unsched.name,
        group: unsched.group,
        credit: unsched.credit,
        mark: '—',
        status: 'Không có lịch',
        isOutOfSequence: 'N',
      });
    }

    for (const el of scheduleResult.placedElectives) {
      uncompletedTargetTerms.push(el.targetOrder);

      addGridCell(el.targetTerm, {
        courseCode: 'ELECTIVE',
        courseName: 'Môn tự chọn (Elective)',
        group: 'Elective',
        status: 'Chưa ĐK',
        mark: undefined,
        mappingTerm: el.mappingTerm,
        isOutOfSequence: false,
      });

      details.push({
        stdId: student.student_code,
        termIndex: 0,
        mappingTerm: el.mappingTerm,
        actualTerm: el.targetTerm,
        courseCode: 'ELECTIVE',
        courseName: 'Môn tự chọn (Elective)',
        group: 'Elective',
        credit: 12.5,
        mark: '—',
        status: 'Chưa ĐK',
        isOutOfSequence: 'N',
      });
    }

    // 4. Future Vovinam (VOV101 -> VOV201 -> VOV301) scheduling on Pathway Grid (0 CPS, parallel with academic load):
    // - If failed previously -> schedule retake at currentTermOrder + 1 (then remaining VOV levels consecutively)
    // - If currently Studying -> keep in studying term and schedule subsequent VOV levels consecutively after it
    // - If never taken any VOV -> schedule VOV101, VOV201, VOV301 consecutively from currentTermOrder + 1
    let nextVovOrder = Math.max(currentTermOrder + 1, intakeOrder);
    for (const vCode of ['VOV101', 'VOV201', 'VOV301'] as const) {
      const state = vovStateByCode.get(vCode);
      if (state?.isCompleted) {
        continue;
      }
      if (state?.isStudying) {
        if (state.studyingOrder > 0) {
          nextVovOrder = Math.max(nextVovOrder, state.studyingOrder + 1);
        }
        continue;
      }

      const targetOrder = nextVovOrder;
      const targetTerm = orderToTerm(targetOrder);
      nextVovOrder = targetOrder + 1;

      const isRetake = Boolean(state?.hasFailedOnly);
      const vovName = getVovDisplayName(vCode);

      addGridCell(targetTerm, {
        courseCode: vCode,
        courseName: vovName,
        group: 'VOV',
        status: 'Chưa ĐK',
        mark: undefined,
        mappingTerm: targetTerm,
        isOutOfSequence: false,
        isRetake,
        customTag: isRetake ? 'Học lại (từng Fail)' : undefined,
      });

      details.push({
        stdId: student.student_code,
        termIndex: 0,
        mappingTerm: targetTerm,
        actualTerm: targetTerm,
        courseCode: vCode,
        courseName: vovName,
        group: 'VOV',
        credit: 0,
        mark: '—',
        status: isRetake ? 'Chưa ĐK (Học lại)' : 'Chưa ĐK',
        isOutOfSequence: 'N',
      });
    }

    // 5. Projected Graduation (projectedGrad) (Rule 3)
    // "Dự kiến tốt nghiệp = kỳ muộn nhất trong các môn chưa hoàn thành."
    let projectedGrad = '—';
    if (hasUnscheduled) {
      projectedGrad = 'Không có lịch';
    } else if (uncompletedTargetTerms.length > 0) {
      const maxTargetOrder = Math.max(...uncompletedTargetTerms);
      projectedGrad = orderToTerm(maxTargetOrder);
    } else {
      // Không còn môn nào chưa hoàn thành (all passed)
      let lastPassOrder = 0;
      for (const t of studentTranscripts) {
        const sc = (t.status || '').trim().toLowerCase().replace(/[-_]/g, ' ').replace(/\s+/g, ' ');
        if (sc === 'pass' || sc === 'transfer' || sc === 'passed' || sc === 'exemption' || sc === 'exempt') {
          const ord = termToOrder(t.subject_semester);
          if (ord > lastPassOrder) {
            lastPassOrder = ord;
          }
        }
      }
      projectedGrad = lastPassOrder > 0 ? orderToTerm(lastPassOrder) : planDone;
    }

    // Delay terms: số kỳ giữa projectedGrad và planDone (chỉ khi > 0)
    let delayTerms = 0;
    if (projectedGrad !== 'Không có lịch' && projectedGrad !== '—') {
      const pOrder = termToOrder(projectedGrad);
      if (pOrder > planDoneOrder) {
        delayTerms = pOrder - planDoneOrder;
      }
    } else if (hasUnscheduled) {
      delayTerms = Math.max(1, currentSlot > 9 ? currentSlot - 9 : 1);
    }

    // 6. Status determination (Rule 4)
    // - "Trễ hạn": dự kiến tốt nghiệp > plan done. Trễ (kỳ) = số kỳ chênh lệch.
    // - "Có nguy cơ": dự kiến = plan done nhưng còn môn Studying hoặc Chưa ĐK ở kỳ cuối.
    // - "Hoàn thành": không còn môn nào chưa Pass.
    // - "Đúng tiến độ": các trường hợp còn lại.
    let status: PathwayGraduationStatus = 'Đúng tiến độ';

    const isAllPassed = (missingCore.length === 0 && missingMajor.length === 0 && missingElectiveCount === 0 && studyingCourseCodes.length === 0);

    if (isAllPassed) {
      status = 'Hoàn thành';
      delayTerms = 0;
    } else if (hasUnscheduled || termToOrder(projectedGrad) > planDoneOrder) {
      status = 'Trễ hạn';
      if (!hasUnscheduled) {
        delayTerms = termToOrder(projectedGrad) - planDoneOrder;
      }
    } else if (termToOrder(projectedGrad) === planDoneOrder) {
      // Có nguy cơ: dự kiến = plan done nhưng còn môn Studying hoặc Chưa ĐK ở kỳ cuối
      if (currentSlot >= 9 || failCourseCodes.length > 0) {
        status = 'Có nguy cơ';
      } else {
        status = 'Đúng tiến độ';
      }
      delayTerms = 0;
    } else {
      status = 'Đúng tiến độ';
      delayTerms = 0;
    }

    // 7. Assemble Notes
    const notesParts: string[] = [];
    if (ojtCategory === 'A') {
      notesParts.push('Đã chốt lộ trình OJT (23 môn)');
    } else if (ojtCategory === 'B') {
      notesParts.push(`Đã chốt 2 Elective thay OJT (24 môn, đã đạt ${ojtEval.passedElectivesCount} elective)`);
    } else {
      notesParts.push(`Còn 2 lựa chọn: OJT (25cps) hoặc 2 Elective thay thế (đã có ${ojtEval.passedElectivesCount}/2 elective)`);
    }

    if (outOfSequenceNotes.length > 0) {
      notesParts.push(`Lệch kỳ: ${outOfSequenceNotes.slice(0, 3).join(', ')}${outOfSequenceNotes.length > 3 ? '...' : ''}`);
    }
    if (failCourseCodes.length > 0) {
      notesParts.push(`Fail chưa học lại: ${failCourseCodes.join(', ')}`);
    }
    if (unscheduledCourses.length > 0) {
      notesParts.push(`Không có lịch mở: ${unscheduledCourses.join(', ')}`);
    }
    const notes = notesParts.length > 0 ? notesParts.join('; ') : '—';

    const hasCoursesAfterCurrentTerm =
      hasUnscheduled ||
      projectedGrad === 'Không có lịch' ||
      (projectedGrad !== '—' && termToOrder(projectedGrad) > currentTermOrder);

    const summaryItem: PathwaySummaryItem = {
      student,
      stdId: student.student_code,
      fullName: student.full_name,
      major: student.major_intake || student.course_intake || '—',
      intake: rawIntakeCode || intakeCode,
      currentTerm,
      currentSlot,
      overBy,
      planDone,
      cummCPS,
      coreCPS,
      majorCPS,
      electiveCPS,
      missingCore,
      missingCoreStr: missingCore.length > 0 ? missingCore.join(', ') : '—',
      missingMajor,
      missingMajorStr: missingMajor.length > 0 ? missingMajor.join(', ') : '—',
      missingElectiveCount,
      missingElectiveStr,
      projectedGrad,
      delayTerms,
      status,
      notes,
      ojtCategory,
      ojtLabel,
      ojtCode: ojtEval.expectedOjtCode,
      passedElectivesCount: ojtEval.passedElectivesCount,
      hasCoursesAfterCurrentTerm,
    };

    summaries.push(summaryItem);
    gridRows.push({
      student,
      summary: summaryItem,
      termsMap: studentGridTermsMap,
    });
  }

  // Sort grid terms chronologically, with 'Không có lịch' at the end
  const sortedGridTerms = Array.from(allGridTermsSet)
    .filter((t) => t !== 'Không có lịch')
    .sort((a, b) => termToOrder(a) - termToOrder(b));

  if (allGridTermsSet.has('Không có lịch')) {
    sortedGridTerms.push('Không có lịch');
  }

  return {
    currentTerm,
    summaries,
    details,
    gridTerms: sortedGridTerms,
    gridRows,
  };
}

/**
 * Step 3: Exports Pathway & Graduation Report to Excel with 3 sheets:
 * Sheet 1: Summary
 * Sheet 2: Detail
 * Sheet 3: Definitions
 */
export function exportPathwayReportToExcel(
  report: PathwayReportResult,
  filenamePrefix = 'Pathway_Graduation_Report'
): void {
  const wb = XLSX.utils.book_new();

  // Sheet 1: Summary
  const summaryRows = report.summaries.map((s) => ({
    'Std. ID': s.stdId,
    'Full name': s.fullName,
    'Major': s.major,
    'Intake': s.intake,
    'Lộ trình OJT / Elective': s.ojtLabel,
    'Kỳ hiện tại': s.currentTerm,
    'Kỳ thứ': s.currentSlot > 0 ? s.currentSlot : '—',
    'Plan done': s.planDone,
    'Cumm CPS': s.cummCPS,
    'Core CPS': s.coreCPS,
    'Major CPS': s.majorCPS,
    'Elective CPS': s.electiveCPS,
    'Core còn thiếu': s.missingCoreStr,
    'Major còn thiếu': s.missingMajorStr,
    'ELECTIVE còn thiếu': s.missingElectiveStr,
    'Dự kiến TN': s.projectedGrad,
    'Trễ (kỳ)': s.delayTerms > 0 ? s.delayTerms : 0,
    'Trạng thái': s.status,
    'Ghi chú': s.notes,
  }));

  const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
  wsSummary['!cols'] = [
    { wch: 14 }, // Std. ID
    { wch: 26 }, // Full name
    { wch: 26 }, // Major
    { wch: 12 }, // Intake
    { wch: 28 }, // Lộ trình OJT / Elective
    { wch: 14 }, // Kỳ hiện tại
    { wch: 10 }, // Kỳ thứ
    { wch: 12 }, // Plan done
    { wch: 12 }, // Cumm CPS
    { wch: 12 }, // Core CPS
    { wch: 12 }, // Major CPS
    { wch: 14 }, // Elective CPS
    { wch: 30 }, // Core còn thiếu
    { wch: 30 }, // Major còn thiếu
    { wch: 20 }, // ELECTIVE còn thiếu
    { wch: 16 }, // Dự kiến TN
    { wch: 12 }, // Trễ (kỳ)
    { wch: 16 }, // Trạng thái
    { wch: 45 }, // Ghi chú
  ];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Summary');

  // Sheet 2: Detail
  const detailRows = report.details.map((d) => ({
    'Std. ID': d.stdId,
    'Kỳ thứ': d.termIndex,
    'Kỳ mapping': d.mappingTerm,
    'Kỳ học thực tế': d.actualTerm,
    'Mã môn': d.courseCode,
    'Tên môn': d.courseName,
    'Nhóm': d.group,
    'Credit': d.credit,
    'Mark': d.mark,
    'Status': d.status,
    'Lệch kỳ (Y/N)': d.isOutOfSequence,
  }));

  const wsDetail = XLSX.utils.json_to_sheet(detailRows);
  wsDetail['!cols'] = [
    { wch: 14 }, // Std. ID
    { wch: 10 }, // Kỳ thứ
    { wch: 14 }, // Kỳ mapping
    { wch: 16 }, // Kỳ học thực tế
    { wch: 14 }, // Mã môn
    { wch: 36 }, // Tên môn
    { wch: 12 }, // Nhóm
    { wch: 10 }, // Credit
    { wch: 10 }, // Mark
    { wch: 14 }, // Status
    { wch: 14 }, // Lệch kỳ (Y/N)
  ];
  XLSX.utils.book_append_sheet(wb, wsDetail, 'Detail');

  // Sheet 3: Definitions
  const defsRows = [
    {
      'Thuật ngữ / Mục': 'Quy ước kỳ học (Semesters)',
      'Ý nghĩa & Quy tắc tính toán': 'Spring → Jan (tháng 1), Summer → May (tháng 5), Fall → Sep (tháng 9). Thứ tự thời gian: Jan < May < Sep.',
    },
    {
      'Thuật ngữ / Mục': 'Kỳ hiện tại (currentTerm)',
      'Ý nghĩa & Quy tắc tính toán': '1) Kỳ mới nhất có transcript status = Studying; 2) Nếu không có, kỳ mới nhất có transcript bất kỳ; 3) Dự phòng: getCurrentTermCode().',
    },
    {
      'Thuật ngữ / Mục': 'Kỳ thứ (currentSlot)',
      'Ý nghĩa & Quy tắc tính toán': 'Số kỳ theo lịch (Jan/May/Sep) tính từ Intake đến Kỳ hiện tại + 1. Ví dụ intake Jan-24, current Sep-26 → 9.',
    },
    {
      'Thuật ngữ / Mục': 'Plan done (Hạn 9 kỳ)',
      'Ý nghĩa & Quy tắc tính toán': 'Kỳ thứ 9 trên lộ trình chuẩn của Intake (Intake + 8 kỳ). Ví dụ intake Jan-24 → Sep-26.',
    },
    {
      'Thuật ngữ / Mục': 'OverBy',
      'Ý nghĩa & Quy tắc tính toán': 'max(0, currentSlot - 9). Số kỳ sinh viên đã vượt quá lộ trình 9 kỳ chuẩn.',
    },
    {
      'Thuật ngữ / Mục': 'Tính tín chỉ (CPS)',
      'Ý nghĩa & Quy tắc tính toán': 'Tổng credit các môn có status Pass, Transfer, Exemption hoặc Studying theo nhóm Core, Major, Elective. Môn GC/VOV = 0 CPS.',
    },
    {
      'Thuật ngữ / Mục': 'Dự kiến tốt nghiệp (projectedGrad)',
      'Ý nghĩa & Quy tắc tính toán': 'Với mỗi môn thiếu (không tính ELECTIVE placeholder), tìm kỳ mapping đầu tiên ≥ currentTerm mở môn. Môn Studying tính hoàn thành ở currentTerm. projectedGrad = kỳ muộn nhất trong các kỳ này. Nếu không còn môn thiếu thì lấy kỳ cuối có Pass. Nếu có môn không có lịch trong tương lai thì ghi "Không có lịch" và không đoán.',
    },
    {
      'Thuật ngữ / Mục': 'Trễ (kỳ) (delayTerms)',
      'Ý nghĩa & Quy tắc tính toán': 'Số kỳ giữa projectedGrad và Plan done (chỉ tính khi > 0).',
    },
    {
      'Thuật ngữ / Mục': 'Trạng thái: Hoàn thành',
      'Ý nghĩa & Quy tắc tính toán': 'Đã hoàn thành toàn bộ các môn Core, Major và Elective trong lộ trình (không còn môn thiếu hoặc studying).',
    },
    {
      'Thuật ngữ / Mục': 'Trạng thái: Trễ hạn',
      'Ý nghĩa & Quy tắc tính toán': 'Đã quá 9 kỳ (overBy > 0) và vẫn còn môn Core/Major thiếu hoặc còn ELECTIVE thiếu.',
    },
    {
      'Thuật ngữ / Mục': 'Trạng thái: Có nguy cơ',
      'Ý nghĩa & Quy tắc tính toán': 'Đang ở kỳ thứ 9 (currentSlot = 9) và còn môn Studying / Fail, hoặc còn môn thiếu có lịch mở sau Plan done.',
    },
    {
      'Thuật ngữ / Mục': 'Trạng thái: Đúng tiến độ',
      'Ý nghĩa & Quy tắc tính toán': 'Các trường hợp còn lại đang theo sát hoặc đi trước tiến độ 9 kỳ.',
    },
    {
      'Thuật ngữ / Mục': 'Ghi chú',
      'Ý nghĩa & Quy tắc tính toán': 'Liệt kê các trường hợp học môn lệch kỳ mapping, môn Fail chưa học lại, và các môn thiếu không có lịch mở.',
    },
  ];

  const wsDefs = XLSX.utils.json_to_sheet(defsRows);
  wsDefs['!cols'] = [{ wch: 32 }, { wch: 95 }];
  XLSX.utils.book_append_sheet(wb, wsDefs, 'Definitions');

  const cleanTerm = report.currentTerm.replace(/[^a-zA-Z0-9_-]/g, '_');
  const filename = `${filenamePrefix}_${cleanTerm}_${Date.now()}.xlsx`;
  XLSX.writeFile(wb, filename);
}
