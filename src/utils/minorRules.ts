/**
 * Academic Minor Definition & Eligibility Evaluation Engine
 * Swinburne Vietnam (Da Nang)
 *
 * Driven dynamically by the `Minor` sheet in course_sequence_mapping.xlsx
 * (no hardcoded minor unit lists or BUS/Non-BUS exceptions).
 */

import {
  Student,
  StudentTranscriptProfile,
  CourseInfo,
  SheetMapping,
  TermSequence,
  TranscriptEntry,
  MinorUnitRow,
  MinorSlotDefinition,
  MinorCourseItem,
  RecognizedMinorDefinition,
} from '../types';
import { parseSemToOrder } from './failedCourses';
import { computeLevelCPSFromUnits, evaluatePrerequisites } from './prerequisiteEngine';
import { inferCourseLevel } from './courseLevel';
import { mapMajorToSheet } from './mappingRules';

export type {
  MinorUnitRow,
  MinorSlotDefinition,
  MinorCourseItem,
  RecognizedMinorDefinition,
};

export interface MinorDefinition {
  code: string;
  name: string;
  label: string;
  courses: string[];
  slots: MinorSlotDefinition[];
}

// Runtime store populated when loading course_sequence_mapping.xlsx
let runtimeMinorRows: MinorUnitRow[] = [];
let runtimeMinorsCatalog: RecognizedMinorDefinition[] = [];

/**
 * Extracts uppercase course codes (e.g. MKT20019, MKT20033) from free-form note text.
 */
function extractUnitCodesFromNote(text: string): string[] {
  if (!text) return [];
  const matches = text.toUpperCase().match(/\b[A-Z]{2,6}\d{3,6}[A-Z0-9]*\b/g);
  return matches ? Array.from(new Set(matches)) : [];
}

/**
 * Builds structured RecognizedMinorDefinition objects (with paired Replacement <-> Phasing out slots)
 * directly from parsed `Minor` sheet rows.
 */
export function buildMinorsCatalogFromRows(rows: MinorUnitRow[]): RecognizedMinorDefinition[] {
  if (!rows || rows.length === 0) return [];

  const grouped = new Map<string, MinorUnitRow[]>();
  for (const row of rows) {
    const mCode = (row.minor_code || '').trim().toUpperCase();
    const uCode = (row.unit_code || '').trim().toUpperCase();
    if (!mCode || !uCode) continue;

    if (!grouped.has(mCode)) {
      grouped.set(mCode, []);
    }
    grouped.get(mCode)!.push({
      ...row,
      minor_code: mCode,
      unit_code: uCode,
    });
  }

  const catalog: RecognizedMinorDefinition[] = [];

  for (const [minorCode, groupRows] of grouped.entries()) {
    const minorName =
      groupRows.find((r) => r.minor_name && r.minor_name.trim())?.minor_name.trim() || minorCode;

    // 1. Create slots from Active / Replacement rows in sheet order
    const primaryRows = groupRows.filter(
      (r) => r.status.trim().toLowerCase() !== 'phasing out'
    );
    const phasingRows = groupRows.filter(
      (r) => r.status.trim().toLowerCase() === 'phasing out'
    );

    const slots: MinorSlotDefinition[] = primaryRows.map((row, idx) => {
      const roleLower = (row.role || '').trim().toLowerCase();
      const isBusRequiredAlternative =
        roleLower.includes('bus-required') || roleLower.includes('bus required');
      const isGenericAlternative =
        !isBusRequiredAlternative && roleLower.includes('alternative');

      return {
        slotIndex: idx + 1,
        primaryCode: row.unit_code,
        legacyCodes: [],
        acceptedCodes: [row.unit_code],
        primaryRow: row,
        legacyRows: [],
        role: row.role || 'Required',
        isBusRequiredAlternative,
        isGenericAlternative,
      };
    });

    const replacedByMap = new Map<string, string>(); // oldUnit -> newUnit
    const replacesMap = new Map<string, string>();   // newUnit -> oldUnit

    // 2. Pair Phasing out rows with their Replacement slot via note references (or adjacent same-role fallback)
    for (const oldRow of phasingRows) {
      const oldNoteCodes = extractUnitCodesFromNote(oldRow.note);
      let targetSlot = slots.find((slot) => {
        if (slot.primaryRow.status.trim().toLowerCase() !== 'replacement') return false;
        const newNoteCodes = extractUnitCodesFromNote(slot.primaryRow.note);
        return (
          newNoteCodes.includes(oldRow.unit_code) ||
          oldNoteCodes.includes(slot.primaryCode)
        );
      });

      if (!targetSlot) {
        const oldRowIndex = groupRows.indexOf(oldRow);
        const candidates = slots.filter(
          (slot) =>
            slot.primaryRow.status.trim().toLowerCase() === 'replacement' &&
            slot.primaryRow.role.trim().toLowerCase() === oldRow.role.trim().toLowerCase() &&
            slot.legacyCodes.length === 0
        );
        if (candidates.length > 0) {
          candidates.sort(
            (a, b) =>
              Math.abs(groupRows.indexOf(a.primaryRow) - oldRowIndex) -
              Math.abs(groupRows.indexOf(b.primaryRow) - oldRowIndex)
          );
          targetSlot = candidates[0];
        }
      }

      if (targetSlot) {
        if (!targetSlot.legacyCodes.includes(oldRow.unit_code)) {
          targetSlot.legacyCodes.push(oldRow.unit_code);
          targetSlot.legacyRows.push(oldRow);
          targetSlot.acceptedCodes = [targetSlot.primaryCode, ...targetSlot.legacyCodes];
        }
        replacedByMap.set(oldRow.unit_code, targetSlot.primaryCode);
        replacesMap.set(targetSlot.primaryCode, oldRow.unit_code);
      } else {
        // Orphan Phasing out unit without a Replacement in sheet
        const roleLower = (oldRow.role || '').trim().toLowerCase();
        const isBusRequiredAlternative =
          roleLower.includes('bus-required') || roleLower.includes('bus required');
        const isGenericAlternative =
          !isBusRequiredAlternative && roleLower.includes('alternative');

        slots.push({
          slotIndex: slots.length + 1,
          primaryCode: oldRow.unit_code,
          legacyCodes: [],
          acceptedCodes: [oldRow.unit_code],
          primaryRow: oldRow,
          legacyRows: [],
          role: oldRow.role || 'Required',
          isBusRequiredAlternative,
          isGenericAlternative,
        });
      }
    }

    // 3. Build display items preserving sheet rows
    const courses: MinorCourseItem[] = groupRows.map((row, idx) => {
      const reqStr =
        row.requisites && row.requisites.trim() && row.requisites.trim().toUpperCase() !== '#N/A'
          ? row.requisites.trim()
          : 'None';
      const defaultArrangement =
        row.note && row.note.trim()
          ? row.note.trim()
          : reqStr.toLowerCase() === 'none'
          ? 'Giai đoạn sớm (Foundation)'
          : `Yêu cầu: ${reqStr}`;

      return {
        stt: idx + 1,
        code: row.unit_code,
        name: row.unit_name || row.unit_code,
        cps: row.cps || 12.5,
        requisites: reqStr,
        role: row.role || 'Required',
        status: row.status || 'Active',
        pathBus: Boolean(row.path_bus),
        pathNonBus: Boolean(row.path_non_bus),
        note: row.note || '',
        outsideArrangement: defaultArrangement,
        replacesCode: replacesMap.get(row.unit_code),
        replacedByCode: replacedByMap.get(row.unit_code),
      };
    });

    catalog.push({
      code: minorCode,
      name: minorName,
      label: `${minorCode} – ${minorName}`,
      title: `${minorCode} — ${minorName}`,
      rows: groupRows,
      courses,
      slots,
    });
  }

  return catalog;
}

/**
 * Sets the runtime Minor catalog parsed from course_sequence_mapping.xlsx.
 */
export function setRuntimeMinorsCatalog(rows: MinorUnitRow[]): RecognizedMinorDefinition[] {
  runtimeMinorRows = rows ? [...rows] : [];
  runtimeMinorsCatalog = buildMinorsCatalogFromRows(runtimeMinorRows);
  return runtimeMinorsCatalog;
}

export function getRuntimeMinorRows(): MinorUnitRow[] {
  return runtimeMinorRows;
}

export function getRuntimeMinorsCatalog(): RecognizedMinorDefinition[] {
  return runtimeMinorsCatalog;
}

/**
 * Looks up a minor definition from the provided catalog or runtime catalog.
 */
export function getMinorDefinition(
  minorCode: string,
  minorsCatalog?: RecognizedMinorDefinition[]
): RecognizedMinorDefinition | undefined {
  const code = (minorCode || '').trim().toUpperCase();
  const list = minorsCatalog && minorsCatalog.length > 0 ? minorsCatalog : runtimeMinorsCatalog;
  return list.find((m) => m.code.toUpperCase() === code);
}

/**
 * Registers off-sequence / missing Minor courses from the `Minor` sheet into runtime courseCatalog
 * and ensures their requisites match the `Minor` sheet when Subj. List is missing or stale.
 */
export function syncMinorCoursesIntoCatalog(
  catalog: Map<string, CourseInfo>,
  minorRows?: MinorUnitRow[]
): Map<string, CourseInfo> {
  const rows = minorRows && minorRows.length > 0 ? minorRows : runtimeMinorRows;
  for (const row of rows) {
    const code = (row.unit_code || '').trim().toUpperCase();
    if (!code) continue;

    const req =
      row.requisites && row.requisites.trim() && row.requisites.trim().toUpperCase() !== '#N/A'
        ? row.requisites.trim()
        : '';

    const existing = catalog.get(code);
    if (!existing) {
      catalog.set(code, {
        faculty: row.minor_code,
        code,
        type: 'Elective-minor',
        name: row.unit_name || code,
        cps: row.cps || 12.5,
        requisites: req || 'None',
        level: inferCourseLevel(code),
        sourceType: 'off_sequence',
      });
    } else if (
      req &&
      (!existing.requisites ||
        !existing.requisites.trim() ||
        existing.requisites.trim().toUpperCase() === '#N/A' ||
        /Media\s+and\s+Communication/i.test(existing.requisites))
    ) {
      catalog.set(code, {
        ...existing,
        level: existing.level ?? inferCourseLevel(code),
        requisites: req,
      });
    } else if (!existing.level) {
      catalog.set(code, { ...existing, level: inferCourseLevel(code) });
    }
  }
  return catalog;
}

/**
 * Dynamically extracts active/replacement courses for the Design minor (`MN-MMDESV`)
 * from the parsed `Minor` sheet catalog (replaces hardcoded DCO_MINOR_COURSES).
 */
export function getMinorDesignCoursesFromCatalog(
  minorsCatalog?: RecognizedMinorDefinition[]
): CourseInfo[] {
  const list = minorsCatalog && minorsCatalog.length > 0 ? minorsCatalog : runtimeMinorsCatalog;
  const designMinor = list.find((m) => m.code.toUpperCase() === 'MN-MMDESV');
  if (!designMinor) return [];

  return designMinor.slots
    .filter((slot) => slot.primaryRow.status.trim().toLowerCase() !== 'phasing out')
    .map((slot) => ({
      code: slot.primaryCode,
      name: slot.primaryRow.unit_name || slot.primaryCode,
      cps: slot.primaryRow.cps || 12.5,
      requisites:
        slot.primaryRow.requisites && slot.primaryRow.requisites.trim()
          ? slot.primaryRow.requisites.trim()
          : 'None',
      level: inferCourseLevel(slot.primaryCode),
      faculty: 'MN-MMDESV',
      type: 'Elective-minor',
      sourceType: 'off_sequence',
    }));
}

/**
 * Determines whether a student belongs to Business (`BUS`) vs `Non-BUS`.
 * BUS = BUS-BA, BUS-MKT, BUS-IB or course_intake / major_intake / curriculum indicating Bachelor of Business.
 */
export function isBusStudent(
  student?: Student | null,
  sheetCodeOverride?: string | null
): boolean {
  if (sheetCodeOverride && sheetCodeOverride.trim()) {
    return sheetCodeOverride.trim().toUpperCase().startsWith('BUS');
  }
  if (!student) return false;

  const mapped = mapMajorToSheet(
    student.course_intake,
    student.major_intake,
    student.curriculum
  );
  if (mapped.sheetCode) {
    return mapped.sheetCode.toUpperCase().startsWith('BUS');
  }

  const combined = `${student.course_intake || ''} ${student.major_intake || ''} ${student.curriculum || ''}`;
  if (/CS-|MCMN-|Computer\s+Science|Software|Data\s+Science|Artificial\s+Intelligence|Media\s+and\s+Communication/i.test(combined)) {
    return false;
  }
  return /\bBUS\b|BA-BUS|Bachelor\s+of\s+Business|Business\s+Administration|Business\s+Analytics|International\s+Business/i.test(
    combined
  );
}

/**
 * Resolves the ordered list of Minor slots applicable to a student (BUS vs Non-BUS)
 * directly from the `Minor` sheet rows (`path_bus`, `path_non_bus`, `role`, `status`).
 *
 * - Excludes `Phasing out` standalone recommendations (legacy units only appear inside `slot.legacyCodes`).
 * - BUS students follow `path_bus = Yes` (including `BUS-required alternative` and core-conflict `Alternative` slots).
 * - Non-BUS students follow `path_non_bus = Yes`, excluding `BUS-required alternative` and core-conflict `Alternative` slots.
 */
export function getMinorSlotsForStudent(
  minor: RecognizedMinorDefinition,
  student?: Student | null,
  sheetCodeOverride?: string | null,
  studentMandatoryCourses?: Set<string>
): MinorSlotDefinition[] {
  const bus = isBusStudent(student, sheetCodeOverride);

  const hasRequiredOverlapWithMandatory = Boolean(
    studentMandatoryCourses &&
      studentMandatoryCourses.size > 0 &&
      minor.slots.some(
        (s) =>
          !s.isBusRequiredAlternative &&
          !s.isGenericAlternative &&
          s.acceptedCodes.some((c) => studentMandatoryCourses.has(c.toUpperCase()))
      )
  );

  return minor.slots.filter((slot) => {
    // Only recommend/plan Active or Replacement primary slots
    if (slot.primaryRow.status.trim().toLowerCase() === 'phasing out') {
      return false;
    }

    const pathApplies = bus ? slot.primaryRow.path_bus : slot.primaryRow.path_non_bus;
    if (!pathApplies) {
      return false;
    }

    if (slot.isBusRequiredAlternative) {
      return bus;
    }

    if (slot.isGenericAlternative) {
      // Generic core-conflict alternatives (e.g. "Alternative if equivalent already completed as Core")
      // apply to BUS students (who share foundation units like INF10024/SCM20003 on Core),
      // and NOT to Non-BUS students taking the 4 required courses.
      if (!bus) {
        return false;
      }
      if (studentMandatoryCourses && studentMandatoryCourses.size > 0 && !hasRequiredOverlapWithMandatory) {
        return false;
      }
    }

    return true;
  });
}

/**
 * Resolves the effective prerequisite string for a course.
 * Priority: Minor sheet -> Subj. List (courseCatalog) -> 'None'
 */
export function getCourseRequisite(
  courseCode: string,
  courseCatalog?: Map<string, CourseInfo>,
  minorRows?: MinorUnitRow[]
): string {
  const code = courseCode.trim().toUpperCase();

  const rows = minorRows && minorRows.length > 0 ? minorRows : runtimeMinorRows;
  const minorMatch = rows.find(
    (r) =>
      r.unit_code.toUpperCase() === code &&
      r.requisites &&
      r.requisites.trim() &&
      r.requisites.trim().toUpperCase() !== '#N/A'
  );
  if (minorMatch) {
    return minorMatch.requisites.trim();
  }

  const catalogReq = courseCatalog?.get(code)?.requisites;
  if (
    catalogReq &&
    catalogReq.trim() &&
    catalogReq.trim().toUpperCase() !== '#N/A' &&
    catalogReq.trim().toLowerCase() !== 'none'
  ) {
    return catalogReq.trim();
  }

  return 'None';
}

export interface OverloadCandidate {
  courseCode: string;
  courseName: string;
  termIndex: number;
  termName: string;
  termOrder: number;
  cps: number;
  reason: string;
}

export interface RebalancedSlot {
  slotKey: string;
  termIndex: number;
  termName: string;
  forCourse: string;
}

export interface MinorSlotAssignment {
  courseCode: string;
  courseName: string;
  termIndex: number;
  termName: string;
  slotKey: string;
  minorCode: string;
  minorName: string;
  cps: number;
  isOverload?: boolean;
  isPlannedPrereqPending?: boolean;
}

export interface MinorEvaluationResult {
  success: boolean;
  isNone?: boolean;
  minorCode: string;
  minorName: string;
  isBusPath?: boolean;
  needSlots: number;
  freeElectiveSlots: number;
  completedOrStudyingCourses: string[];
  remainingCourses: string[];
  assignedSlots: Map<string, MinorSlotAssignment>;
  overloadAssignedSlots: Map<string, MinorSlotAssignment>;
  overloadCandidates: OverloadCandidate[];
  rebalancedSlots: RebalancedSlot[];
  allAlreadyCompletedOrStudying?: boolean;
  noRebalanceSlotAvailable?: boolean;
  reason?: string;
  details: string[];
}

function isUnitInAnySequenceSheet(
  cleanCode: string,
  sequenceSheets: Map<string, SheetMapping>
): boolean {
  for (const sheet of sequenceSheets.values()) {
    for (const block of Object.values(sheet.intakes)) {
      for (const termSeq of block.terms) {
        for (const rawCode of termSeq.courses) {
          if (rawCode.trim().toUpperCase() === cleanCode) {
            return true;
          }
        }
      }
    }
  }
  return false;
}

function isUnitInMinorsCatalog(
  cleanCode: string,
  minorsCatalog?: RecognizedMinorDefinition[]
): boolean {
  const list = minorsCatalog && minorsCatalog.length > 0 ? minorsCatalog : runtimeMinorsCatalog;
  return list.some((m) =>
    m.slots.some((s) => s.acceptedCodes.includes(cleanCode))
  );
}

/**
 * Checks whether a course code is planned/offered in a given target semester column
 * across sequence sheets, filtering by Intake <= mốc kỳ K (order của cột K).
 * Off-sequence minor units (present in the `Minor` sheet but absent from all 7 sequence sheets)
 * are treated as dynamically offerable in future operational terms.
 */
export function isCourseOfferedInTerm(
  courseCode: string,
  termName: string,
  sequenceSheets: Map<string, SheetMapping>,
  maxIntakeOrder?: number,
  minorsCatalog?: RecognizedMinorDefinition[]
): boolean {
  const targetParsed = parseSemToOrder(termName);
  const targetCode = targetParsed ? targetParsed.intakeCode.toLowerCase() : termName.trim().toLowerCase();
  const cleanCode = courseCode.trim().toUpperCase();

  if (isUnitInMinorsCatalog(cleanCode, minorsCatalog) && !isUnitInAnySequenceSheet(cleanCode, sequenceSheets)) {
    return true;
  }

  // Rule Cột K: Mốc cắt intake block <= thứ tự kỳ K của cột đang xét (targetParsed.order)
  const termKOrder = targetParsed?.order ?? 0;
  const effectiveCutoffOrder = maxIntakeOrder !== undefined ? maxIntakeOrder : (termKOrder > 0 ? termKOrder : 999999);

  for (const sheet of sequenceSheets.values()) {
    for (const [intakeCode, block] of Object.entries(sheet.intakes)) {
      const blockOrder = parseSemToOrder(intakeCode)?.order ?? 0;
      if (blockOrder > effectiveCutoffOrder) continue;

      for (const termSeq of block.terms) {
        const termParsed = parseSemToOrder(termSeq.termName);
        const tCode = termParsed ? termParsed.intakeCode.toLowerCase() : termSeq.termName.trim().toLowerCase();

        if (tCode === targetCode) {
          for (const rawCode of termSeq.courses) {
            if (rawCode.trim().toUpperCase() === cleanCode) {
              return true;
            }
          }
        }
      }
    }
  }

  return false;
}

/**
 * Expands a unit set with Minor Phasing out <-> Replacement equivalence pairs
 * so completing/planning a Replacement unit satisfies legacy prerequisite formulas
 * referencing the Phasing out code (and vice versa).
 */
function expandWithMinorEquivalents(
  units: Set<string>,
  equivalenceMap: Map<string, string[]>
): Set<string> {
  if (equivalenceMap.size === 0) return units;
  const expanded = new Set<string>(units);
  for (const u of units) {
    const eqs = equivalenceMap.get(u.toUpperCase());
    if (eqs) {
      for (const eq of eqs) {
        expanded.add(eq);
      }
    }
  }
  return expanded;
}

/**
 * Evaluates whether a student can register for a given minor, greedily schedules
 * remaining courses into future free elective slots on the 9-term matrix,
 * detects Overload candidates when slots are lacking in offering terms,
 * supports user-accepted Overload assignments with automatic slot rebalancing,
 * and chains prerequisite unlocks to subsequent terms.
 */
export function evaluateMinorEligibility(
  student: Student,
  profile: StudentTranscriptProfile,
  minorCode: string,
  effectiveTerms: TermSequence[],
  electiveAllocation: Map<string, TranscriptEntry>,
  courseCatalog: Map<string, CourseInfo>,
  sequenceSheets: Map<string, SheetMapping>,
  latestIntakeOrder: number = 24321,
  currentRefTerm: string = 'Fall2026',
  acceptedOverloads?: Map<string, number>,
  minorsCatalog?: RecognizedMinorDefinition[]
): MinorEvaluationResult {
  if (!minorCode || minorCode === 'NONE') {
    return {
      success: true,
      isNone: true,
      minorCode: 'NONE',
      minorName: 'Tự do',
      needSlots: 0,
      freeElectiveSlots: 0,
      completedOrStudyingCourses: [],
      remainingCourses: [],
      assignedSlots: new Map(),
      overloadAssignedSlots: new Map(),
      overloadCandidates: [],
      rebalancedSlots: [],
      details: [],
    };
  }

  const minor = getMinorDefinition(minorCode, minorsCatalog);
  if (!minor) {
    return {
      success: false,
      minorCode,
      minorName: minorCode,
      needSlots: 0,
      freeElectiveSlots: 0,
      completedOrStudyingCourses: [],
      remainingCourses: [],
      assignedSlots: new Map(),
      overloadAssignedSlots: new Map(),
      overloadCandidates: [],
      rebalancedSlots: [],
      reason: `Không tìm thấy thông tin cấu hình cho Minor ${minorCode}`,
      details: [`Mã Minor '${minorCode}' không nằm trong danh mục minor được công nhận (sheet Minor).`],
    };
  }

  const studentMajorSheetCode = mapMajorToSheet(
    student.course_intake,
    student.major_intake,
    student.curriculum
  ).sheetCode;
  const busPath = isBusStudent(student, studentMajorSheetCode);

  // Build Phasing out <-> Replacement equivalence map for prerequisite resolution within this minor
  const equivalenceMap = new Map<string, string[]>();
  for (const slot of minor.slots) {
    if (slot.acceptedCodes.length > 1) {
      for (const code of slot.acceptedCodes) {
        equivalenceMap.set(
          code,
          slot.acceptedCodes.filter((c) => c !== code)
        );
      }
    }
  }

  // 1. Scan effectiveTerms for already-materialized courses & classify minor slots
  const placedCoursesMap = new Map<string, {
    slotKey: string;
    termIndex: number;
    termNumber: number;
    termName: string;
    termOrder: number;
    courseIndex: number;
  }>();
  const studentMandatoryCourses = new Set<string>();

  effectiveTerms.forEach((term, tIdx) => {
    const termOrder = parseSemToOrder(term.termName)?.order ?? tIdx;
    term.courses.forEach((c, cIdx) => {
      const clean = (c || '').trim().toUpperCase();
      if (clean && clean !== 'ELECTIVE') {
        studentMandatoryCourses.add(clean);
        if (!placedCoursesMap.has(clean)) {
          placedCoursesMap.set(clean, {
            slotKey: `${tIdx}-${cIdx}`,
            termIndex: tIdx,
            termNumber: term.termIndex,
            termName: term.termName,
            termOrder,
            courseIndex: cIdx,
          });
        }
      }
    });
  });

  // Resolve applicable slots for BUS vs Non-BUS
  const applicableSlots = getMinorSlotsForStudent(
    minor,
    student,
    studentMajorSheetCode,
    studentMandatoryCourses
  );

  // Identify minor slots already completed (Pass/Transfer/Exempt), in-flight (Studying), or materialized on matrix
  // Counting both primary (Active/Replacement) and paired legacy (Phasing out) unit codes.
  const completedOrStudyingCourses: string[] = [];
  const alreadyPlacedMinorCourses: string[] = [];
  const remainingCourses: string[] = [];

  for (const slot of applicableSlots) {
    const completedOrStudyingCode = slot.acceptedCodes.find(
      (c) => profile.completedUnits.has(c) || profile.studyingUnits.has(c)
    );
    if (completedOrStudyingCode) {
      completedOrStudyingCourses.push(completedOrStudyingCode);
      continue;
    }

    const placedCode = slot.acceptedCodes.find((c) => placedCoursesMap.has(c));
    if (placedCode) {
      alreadyPlacedMinorCourses.push(placedCode);
      continue;
    }

    // Never suggest Phasing out code for new scheduling; always schedule slot.primaryCode
    remainingCourses.push(slot.primaryCode);
  }

  const needSlots = remainingCourses.length;

  // 2. Identify candidate terms and free elective slots
  const currentRefOrder = parseSemToOrder(currentRefTerm)?.order ?? 24321;

  interface CandidateSlot {
    slotKey: string;
    termIndex: number;
    termNumber: number;
    termName: string;
    termOrder: number;
    courseIndex: number;
  }

  const candidateSlotsByTerm = new Map<number, CandidateSlot[]>();
  let totalFreeElectiveSlots = 0;

  effectiveTerms.forEach((term, tIdx) => {
    const termParsed = parseSemToOrder(term.termName);
    const termOrder = termParsed ? termParsed.order : 0;

    // Filter out past and current terms (must be > currentRefOrder)
    if (termOrder <= currentRefOrder) {
      return;
    }

    term.courses.forEach((courseCode, cIdx) => {
      if (courseCode.toLowerCase() === 'elective') {
        const slotKey = `${tIdx}-${cIdx}`;
        if (!electiveAllocation.has(slotKey)) {
          totalFreeElectiveSlots++;
          if (!candidateSlotsByTerm.has(tIdx)) {
            candidateSlotsByTerm.set(tIdx, []);
          }
          candidateSlotsByTerm.get(tIdx)!.push({
            slotKey,
            termIndex: tIdx,
            termNumber: term.termIndex,
            termName: term.termName,
            termOrder,
            courseIndex: cIdx,
          });
        }
      }
    });
  });

  // Snapshot of current real completed units & CPS
  const currentRealCompleted = expandWithMinorEquivalents(
    new Set<string>([
      ...Array.from(profile.completedUnits),
      ...Array.from(profile.studyingUnits),
    ]),
    equivalenceMap
  );
  const currentRealCPS = profile.totalEarnedCPS;
  const currentStudyingCPS = profile.totalStudyingCPS;
  const currentLevelEarnedCPS = computeLevelCPSFromUnits(profile.completedUnits, courseCatalog);
  const currentLevelStudyingCPS = computeLevelCPSFromUnits(profile.studyingUnits, courseCatalog);
  const studentCtx = {
    student,
    sheetCode: studentMajorSheetCode,
    levelEarnedCPS: currentLevelEarnedCPS,
    levelStudyingCPS: currentLevelStudyingCPS,
  };

  const assignedSlots = new Map<string, MinorSlotAssignment>();
  const placedMinorCourses = new Map<string, number>();

  for (const clean of alreadyPlacedMinorCourses) {
    const placed = placedCoursesMap.get(clean)!;
    const catalogInfo = courseCatalog.get(clean);
    const req = getCourseRequisite(clean, courseCatalog, minor.rows);
    const currentEval = evaluatePrerequisites(
      clean,
      req,
      currentRealCompleted,
      new Set(),
      new Set(),
      currentRealCPS,
      courseCatalog,
      currentStudyingCPS,
      studentCtx
    );
    assignedSlots.set(placed.slotKey, {
      courseCode: clean,
      courseName: catalogInfo?.name || clean,
      termIndex: placed.termIndex,
      termName: placed.termName,
      slotKey: placed.slotKey,
      minorCode: minor.code,
      minorName: minor.name,
      cps: catalogInfo?.cps || 12.5,
      isOverload: false,
      isPlannedPrereqPending: !currentEval.isEligible,
    });
    placedMinorCourses.set(clean, placed.termOrder);
  }

  // If all applicable minor slots are already completed, in-flight, or materialized on matrix
  if (needSlots === 0) {
    return {
      success: true,
      minorCode,
      minorName: minor.name,
      isBusPath: busPath,
      needSlots: 0,
      freeElectiveSlots: totalFreeElectiveSlots,
      completedOrStudyingCourses,
      remainingCourses: [],
      assignedSlots,
      overloadAssignedSlots: new Map(),
      overloadCandidates: [],
      rebalancedSlots: [],
      allAlreadyCompletedOrStudying: alreadyPlacedMinorCourses.length === 0,
      details: [
        alreadyPlacedMinorCourses.length === 0
          ? `Sinh viên (${busPath ? 'BUS' : 'Non-BUS'}) đã hoàn thành hoặc đang học toàn bộ ${applicableSlots.length} môn thuộc minor ${minor.name}. Không cần chiếm thêm slot tự chọn.`
          : `Toàn bộ ${applicableSlots.length} môn thuộc minor ${minor.name} (${busPath ? 'BUS' : 'Non-BUS'}) đã được xếp trên lộ trình.`,
      ],
    };
  }

  // 3. Chronological Simulation across all strictly future terms (> currentRefOrder)
  const sortedTermIndices = effectiveTerms
    .map((term, tIdx) => {
      const termParsed = parseSemToOrder(term.termName);
      const termOrder = termParsed ? termParsed.order : tIdx;
      return { tIdx, termOrder, termName: term.termName };
    })
    .filter((t) => t.termOrder > currentRefOrder)
    .sort((a, b) => a.termOrder - b.termOrder)
    .map((t) => t.tIdx);

  const overloadAssignedSlots = new Map<string, MinorSlotAssignment>();
  const overloadCandidates: OverloadCandidate[] = [];
  const rebalancedSlots: RebalancedSlot[] = [];
  const rebalancedSlotKeys = new Set<string>();
  let noRebalanceSlotAvailable = false;

  let unassigned = [...remainingCourses];
  const acceptedOverloadsMap = acceptedOverloads ? new Map(acceptedOverloads) : new Map<string, number>();

  // Helper to compute projectedCompleted and projectedCPS chronologically at term K
  const getProjectedStateAtTerm = (targetTermOrder: number) => {
    const rawUnits = new Set<string>([
      ...Array.from(profile.completedUnits),
      ...Array.from(profile.studyingUnits),
    ]);

    // 1. Core/major courses from roadmap terms that occur BEFORE targetTermOrder
    for (const term of effectiveTerms) {
      const tOrder = parseSemToOrder(term.termName)?.order ?? 0;
      if (tOrder < targetTermOrder) {
        for (const rawCode of term.courses) {
          const clean = rawCode.trim().toUpperCase();
          if (clean.toLowerCase() !== 'elective' && !clean.startsWith('GC') && !clean.startsWith('VOV')) {
            rawUnits.add(clean);
          }
        }
      }
    }

    // 2. Minor courses placed in terms BEFORE targetTermOrder
    for (const [cCode, placedOrder] of placedMinorCourses.entries()) {
      if (placedOrder < targetTermOrder) {
        rawUnits.add(cCode.toUpperCase());
      }
    }

    // 3. Compute projected CPS from distinct real/planned units (before adding equivalence aliases)
    let cps = 0;
    for (const u of rawUnits) {
      if (['MDA20021', 'BUS20015', 'ICT20016'].includes(u)) {
        cps += 25;
      } else {
        cps += courseCatalog.get(u)?.cps || 12.5;
      }
    }

    return {
      projectedUnits: expandWithMinorEquivalents(rawUnits, equivalenceMap),
      projectedCPS: cps,
      projectedLevelCPS: computeLevelCPSFromUnits(rawUnits, courseCatalog),
    };
  };

  // Track current effective course counts per term for rebalance slot prioritization
  const currentCourseCounts = new Map<number, number>();
  effectiveTerms.forEach((term, tIdx) => {
    currentCourseCounts.set(tIdx, term.courses.length);
  });

  // Rebalancing helper: eliminate 1 free unallocated elective slot from another term
  const rebalanceSlotForOverload = (overloadTermIdx: number, forCourse: string): boolean => {
    interface CandidateTermChoice {
      termIndex: number;
      termOrder: number;
      courseCount: number;
      availableSlot: CandidateSlot;
    }

    const choices: CandidateTermChoice[] = [];

    for (const tIdx of sortedTermIndices) {
      if (tIdx === overloadTermIdx) continue;

      const term = effectiveTerms[tIdx];
      const termOrder = parseSemToOrder(term.termName)?.order ?? tIdx;
      const termSlots = candidateSlotsByTerm.get(tIdx) || [];

      const remainingFreeSlots = termSlots.filter(
        (s) => !assignedSlots.has(s.slotKey) && !rebalancedSlotKeys.has(s.slotKey)
      );

      if (remainingFreeSlots.length > 0) {
        const slotToEliminate = remainingFreeSlots[remainingFreeSlots.length - 1];
        choices.push({
          termIndex: tIdx,
          termOrder,
          courseCount: currentCourseCounts.get(tIdx) ?? term.courses.length,
          availableSlot: slotToEliminate,
        });
      }
    }

    if (choices.length === 0) {
      return false;
    }

    choices.sort((a, b) => {
      if (b.courseCount !== a.courseCount) {
        return b.courseCount - a.courseCount;
      }
      if (b.termOrder !== a.termOrder) {
        return b.termOrder - a.termOrder;
      }
      return b.termIndex - a.termIndex;
    });

    const chosen = choices[0];
    rebalancedSlots.push({
      slotKey: chosen.availableSlot.slotKey,
      termIndex: chosen.availableSlot.termIndex,
      termName: chosen.availableSlot.termName,
      forCourse,
    });
    rebalancedSlotKeys.add(chosen.availableSlot.slotKey);

    currentCourseCounts.set(chosen.termIndex, (currentCourseCounts.get(chosen.termIndex) ?? 1) - 1);
    return true;
  };

  // Chronological term evaluation
  for (const tIdx of sortedTermIndices) {
    if (unassigned.length === 0) break;

    const term = effectiveTerms[tIdx];
    const termKOrder = parseSemToOrder(term.termName)?.order ?? (2026 * 12 + 9);
    const { projectedUnits, projectedCPS, projectedLevelCPS } = getProjectedStateAtTerm(termKOrder);
    const projectedCtx = {
      student,
      sheetCode: studentMajorSheetCode,
      levelEarnedCPS: projectedLevelCPS,
      levelStudyingCPS: { 1: 0, 2: 0, 3: 0, 4: 0 },
    };

    // STEP A: Process any accepted overloads for this term
    for (const [courseCode, overloadTermIdx] of acceptedOverloadsMap.entries()) {
      if (overloadTermIdx === tIdx && unassigned.includes(courseCode)) {
        const req = getCourseRequisite(courseCode, courseCatalog, minor.rows);
        const evalResult = evaluatePrerequisites(
          courseCode,
          req,
          projectedUnits,
          new Set(),
          new Set(),
          projectedCPS,
          courseCatalog,
          0,
          projectedCtx
        );

        const isOffered = isCourseOfferedInTerm(
          courseCode,
          term.termName,
          sequenceSheets,
          termKOrder,
          minorsCatalog
        );

        if (evalResult.isEligible && isOffered) {
          const slotKey = `overload-${tIdx}-${courseCode}`;
          const catalogCourse = courseCatalog.get(courseCode);
          const cps = catalogCourse?.cps || 12.5;

          const currentEval = evaluatePrerequisites(
            courseCode,
            req,
            currentRealCompleted,
            new Set(),
            new Set(),
            currentRealCPS,
            courseCatalog,
            currentStudyingCPS,
            studentCtx
          );

          overloadAssignedSlots.set(slotKey, {
            courseCode,
            courseName: catalogCourse?.name || courseCode,
            termIndex: tIdx,
            termName: term.termName,
            slotKey,
            minorCode: minor.code,
            minorName: minor.name,
            cps,
            isOverload: true,
            isPlannedPrereqPending: !currentEval.isEligible,
          });

          unassigned = unassigned.filter((c) => c !== courseCode);
          placedMinorCourses.set(courseCode, termKOrder);
          currentCourseCounts.set(tIdx, (currentCourseCounts.get(tIdx) ?? term.courses.length) + 1);

          const didRebalance = rebalanceSlotForOverload(tIdx, courseCode);
          if (!didRebalance) {
            noRebalanceSlotAvailable = true;
          }
        }
      }
    }

    if (unassigned.length === 0) {
      break;
    }

    // STEP B: Evaluate unassigned courses for normal elective slots or overload candidates
    const eligibleInThisTerm: string[] = [];

    for (const cCode of unassigned) {
      const isOffered = isCourseOfferedInTerm(
        cCode,
        term.termName,
        sequenceSheets,
        termKOrder,
        minorsCatalog
      );
      if (!isOffered) continue;

      const req = getCourseRequisite(cCode, courseCatalog, minor.rows);
      const evalResult = evaluatePrerequisites(
        cCode,
        req,
        projectedUnits,
        new Set(),
        new Set(),
        projectedCPS,
        courseCatalog,
        0,
        projectedCtx
      );

      if (evalResult.isEligible) {
        eligibleInThisTerm.push(cCode);
      }
    }

    // Sort eligible courses: foundational dependencies first, lower CPS first, alphabetical
    eligibleInThisTerm.sort((a, b) => {
      const reqB = getCourseRequisite(b, courseCatalog, minor.rows);
      const reqA = getCourseRequisite(a, courseCatalog, minor.rows);
      const bDependsOnA = reqB.includes(a);
      const aDependsOnB = reqA.includes(b);
      if (bDependsOnA && !aDependsOnB) return -1;
      if (aDependsOnB && !bDependsOnA) return 1;

      const matchCpsA = reqA.match(/(\d+(?:\.\d+)?)\s*cps/i);
      const matchCpsB = reqB.match(/(\d+(?:\.\d+)?)\s*cps/i);
      const cpsA = matchCpsA ? parseFloat(matchCpsA[1]) : 0;
      const cpsB = matchCpsB ? parseFloat(matchCpsB[1]) : 0;
      if (cpsA !== cpsB) return cpsA - cpsB;

      return a.localeCompare(b);
    });

    const termSlots = candidateSlotsByTerm.get(tIdx) || [];
    const availableFreeSlots = termSlots.filter(
      (s) => !rebalancedSlotKeys.has(s.slotKey) && !assignedSlots.has(s.slotKey)
    );

    let slotCursor = 0;
    while (slotCursor < availableFreeSlots.length && eligibleInThisTerm.length > 0) {
      const courseToAssign = eligibleInThisTerm.shift()!;
      const slot = availableFreeSlots[slotCursor++];
      const catalogInfo = courseCatalog.get(courseToAssign);
      const cps = catalogInfo?.cps || 12.5;

      const req = getCourseRequisite(courseToAssign, courseCatalog, minor.rows);
      const currentEval = evaluatePrerequisites(
        courseToAssign,
        req,
        currentRealCompleted,
        new Set(),
        new Set(),
        currentRealCPS,
        courseCatalog,
        currentStudyingCPS,
        studentCtx
      );

      assignedSlots.set(slot.slotKey, {
        courseCode: courseToAssign,
        courseName: catalogInfo?.name || courseToAssign,
        termIndex: slot.termIndex,
        termName: slot.termName,
        slotKey: slot.slotKey,
        minorCode: minor.code,
        minorName: minor.name,
        cps,
        isOverload: false,
        isPlannedPrereqPending: !currentEval.isEligible,
      });

      placedMinorCourses.set(courseToAssign, termKOrder);
      unassigned = unassigned.filter((c) => c !== courseToAssign);
    }

    // STEP C: Any remaining eligible courses that could NOT get a free slot in this term
    for (const cCode of eligibleInThisTerm) {
      let hasLaterOpportunity = false;
      for (const laterTIdx of sortedTermIndices) {
        const laterTerm = effectiveTerms[laterTIdx];
        const laterTermOrder = parseSemToOrder(laterTerm.termName)?.order ?? 0;
        if (laterTermOrder <= termKOrder) continue;

        const isOfferedLater = isCourseOfferedInTerm(
          cCode,
          laterTerm.termName,
          sequenceSheets,
          laterTermOrder,
          minorsCatalog
        );
        const laterSlots = (candidateSlotsByTerm.get(laterTIdx) || []).filter(
          (s) => !rebalancedSlotKeys.has(s.slotKey) && !assignedSlots.has(s.slotKey)
        );

        if (isOfferedLater && laterSlots.length > 0) {
          hasLaterOpportunity = true;
          break;
        }
      }

      if (!hasLaterOpportunity) {
        const alreadyCandidate = overloadCandidates.some((oc) => oc.courseCode === cCode);
        const alreadyAccepted = acceptedOverloadsMap.has(cCode);

        if (!alreadyCandidate && !alreadyAccepted) {
          const catalogCourse = courseCatalog.get(cCode);
          overloadCandidates.push({
            courseCode: cCode,
            courseName: catalogCourse?.name || cCode,
            termIndex: tIdx,
            termName: term.termName,
            termOrder: parseSemToOrder(term.termName)?.order ?? tIdx,
            cps: catalogCourse?.cps || 12.5,
            reason: `Môn ${cCode} được tổ chức ở kỳ ${term.termName} nhưng các slot tự chọn ở kỳ này đã bị chiếm hoặc không đủ slot.`,
          });
        }

        placedMinorCourses.set(cCode, termKOrder);
        unassigned = unassigned.filter((c) => c !== cCode);
      }
    }
  }

  // 4. Final Evaluation & Detailed Diagnostics
  const totalAssigned = assignedSlots.size + overloadAssignedSlots.size;
  const expectedAssigned = remainingCourses.length + alreadyPlacedMinorCourses.length;
  const isCompleteSuccess =
    unassigned.length === 0 &&
    overloadCandidates.length === 0 &&
    totalAssigned === expectedAssigned;

  const failureDetails: string[] = [];

  for (const oc of overloadCandidates) {
    failureDetails.push(
      `Môn ${oc.courseCode} được tổ chức ở kỳ ${oc.termName} nhưng các slot tự chọn ở kỳ này đã bị chiếm hoặc không đủ slot.`
    );
  }

  for (const cCode of unassigned) {
    if (overloadCandidates.some((oc) => oc.courseCode === cCode)) {
      continue;
    }

    const req = getCourseRequisite(cCode, courseCatalog, minor.rows);
    const offeringTerms: string[] = [];
    let maxProjectedCPS = currentRealCPS;
    let maxProjectedTermName = currentRefTerm;

    for (const tIdx of sortedTermIndices) {
      const t = effectiveTerms[tIdx];
      const columnTermOrder = parseSemToOrder(t.termName)?.order ?? (2026 * 12 + 9);
      const isOffered = isCourseOfferedInTerm(
        cCode,
        t.termName,
        sequenceSheets,
        columnTermOrder,
        minorsCatalog
      );
      if (isOffered) {
        offeringTerms.push(t.termName);
      }

      const { projectedCPS: termCPS } = getProjectedStateAtTerm(columnTermOrder);
      if (termCPS > maxProjectedCPS) {
        maxProjectedCPS = termCPS;
        maxProjectedTermName = t.termName;
      }
    }

    if (offeringTerms.length === 0) {
      failureDetails.push(
        `Môn ${cCode} không có kỳ mở sau kỳ hiện tại (${currentRefTerm}) trên các cột lộ trình (Intake ≤ mốc kỳ tương ứng).`
      );
    } else {
      const missingUnits: string[] = [];
      const finalState = getProjectedStateAtTerm(999999);
      const evalFinal = evaluatePrerequisites(
        cCode,
        req,
        finalState.projectedUnits,
        new Set(),
        new Set(),
        finalState.projectedCPS,
        courseCatalog,
        0,
        {
          student,
          sheetCode: studentMajorSheetCode,
          levelEarnedCPS: finalState.projectedLevelCPS,
          levelStudyingCPS: { 1: 0, 2: 0, 3: 0, 4: 0 },
        }
      );

      for (const crit of evalFinal.criteria) {
        if (!crit.isSatisfied && crit.type === 'UNIT') {
          missingUnits.push(String(crit.requiredValue));
        }
      }

      let reasonText = `Môn ${cCode}: cần ${req} — không có kỳ sau CurrentTerm vừa mở môn vừa projected CPS đủ (max projected đạt ${maxProjectedCPS.toFixed(1)} CPS tại kỳ ${maxProjectedTermName})`;
      if (missingUnits.length > 0) {
        reasonText += `, thiếu môn ${missingUnits.join(' / ')}`;
      }
      failureDetails.push(reasonText);
    }
  }

  let finalReason: string | undefined = undefined;
  if (!isCompleteSuccess) {
    if (overloadCandidates.length > 0) {
      finalReason = `Có ${overloadCandidates.length} môn cần xác nhận học vượt tải (Accept Overload) do không đủ slot tự chọn ở kỳ tổ chức môn.`;
    } else {
      finalReason = `Chưa đủ điều kiện tiên quyết hoặc không có kế hoạch mở lớp cho ${unassigned.length} môn còn lại.`;
    }
  }

  const successDetails: string[] = [];
  if (isCompleteSuccess) {
    let msg = `Gán thành công toàn bộ ${totalAssigned} môn của ${minor.name} (lộ trình ${busPath ? 'BUS' : 'Non-BUS'}) vào lộ trình.`;
    if (overloadAssignedSlots.size > 0) {
      msg += ` (Gồm ${assignedSlots.size} môn theo slot tự chọn và ${overloadAssignedSlots.size} môn học vượt tải).`;
    }
    successDetails.push(msg);
  }

  return {
    success: isCompleteSuccess,
    minorCode,
    minorName: minor.name,
    isBusPath: busPath,
    needSlots,
    freeElectiveSlots: totalFreeElectiveSlots,
    completedOrStudyingCourses,
    remainingCourses,
    assignedSlots,
    overloadAssignedSlots,
    overloadCandidates,
    rebalancedSlots,
    noRebalanceSlotAvailable,
    reason: finalReason,
    details: isCompleteSuccess ? successDetails : failureDetails,
  };
}

export type MinorPhasingLifecycleState =
  | 'active_transition' // Marked Phasing out, but still scheduled on sequence_mapping from current term onward
  | 'phased_out'        // Marked Phasing out, previously on sequence_mapping, no longer scheduled from current term onward
  | 'unmapped';         // Marked Phasing out, never appears on the 7 main sequence_mapping sheets (off-sequence)

export interface MinorCourseScheduleLifecycle {
  unitCode: string;
  isPhasingOut: boolean;
  isOnAnyMapping: boolean;
  hasUpcomingOffering: boolean;
  lastScheduledTerm?: string;
  lastScheduledOrder?: number;
  upcomingTerms: string[];
  upcomingSheetCodes: string[];
  state?: MinorPhasingLifecycleState;
}

export interface SequenceCourseScheduleEntry {
  lastTerm?: string;
  lastOrder: number;
  upcomingTerms: Map<string, number>;
  upcomingSheets: Set<string>;
  allCount: number;
}

/**
 * Builds an index of every course code's scheduled terms across all sequence_mapping sheets,
 * compared against currentTermInfo (falling back to current calendar season term).
 */
export function buildSequenceScheduleIndex(
  sequenceSheets?: Map<string, SheetMapping>,
  currentTermInfo?: { termCode?: string; termOrder?: number }
): Map<string, SequenceCourseScheduleEntry> {
  const index = new Map<string, SequenceCourseScheduleEntry>();
  if (!sequenceSheets || sequenceSheets.size === 0) return index;

  let refOrder = currentTermInfo?.termOrder;
  if (!refOrder && currentTermInfo?.termCode) {
    refOrder = parseSemToOrder(currentTermInfo.termCode)?.order;
  }
  if (!refOrder) {
    const now = new Date();
    const m = now.getMonth() + 1;
    const seasonMonth = m <= 4 ? 1 : m <= 8 ? 5 : 9;
    refOrder = now.getFullYear() * 12 + seasonMonth;
  }

  for (const [sheetCode, sheet] of sequenceSheets.entries()) {
    for (const block of Object.values(sheet.intakes || {})) {
      for (const term of block.terms || []) {
        const termName = (term.termName || '').trim();
        const termOrder = parseSemToOrder(termName)?.order;
        if (!termName || !termOrder) continue;
        for (const rawCourse of term.courses || []) {
          const code = String(rawCourse || '').trim().toUpperCase();
          if (!code || code === 'ELECTIVE' || code.includes('ELECTIVE')) continue;
          let entry = index.get(code);
          if (!entry) {
            entry = {
              lastTerm: undefined,
              lastOrder: -1,
              upcomingTerms: new Map<string, number>(),
              upcomingSheets: new Set<string>(),
              allCount: 0,
            };
            index.set(code, entry);
          }
          entry.allCount += 1;
          if (termOrder > entry.lastOrder) {
            entry.lastOrder = termOrder;
            entry.lastTerm = termName;
          }
          if (termOrder >= refOrder) {
            entry.upcomingTerms.set(termName, termOrder);
            entry.upcomingSheets.add(sheetCode);
          }
        }
      }
    }
  }

  return index;
}

/**
 * Resolves the effective lifecycle of a Minor course row using the DB status label
 * combined with actual upcoming offerings in sequence_mapping.
 */
export function resolveMinorPhasingLifecycle(
  unitCode: string,
  status: string,
  scheduleIndex: Map<string, SequenceCourseScheduleEntry>
): MinorCourseScheduleLifecycle {
  const cleanCode = unitCode.trim().toUpperCase();
  const isPhasingOut = status.trim().toLowerCase() === 'phasing out';
  const entry = scheduleIndex.get(cleanCode);

  if (!isPhasingOut) {
    return {
      unitCode: cleanCode,
      isPhasingOut: false,
      isOnAnyMapping: Boolean(entry && entry.allCount > 0),
      hasUpcomingOffering: Boolean(entry && entry.upcomingTerms.size > 0),
      lastScheduledTerm: entry?.lastTerm,
      lastScheduledOrder: entry && entry.lastOrder > 0 ? entry.lastOrder : undefined,
      upcomingTerms: entry
        ? Array.from(entry.upcomingTerms.entries())
            .sort((a, b) => a[1] - b[1])
            .map(([t]) => t)
        : [],
      upcomingSheetCodes: entry ? Array.from(entry.upcomingSheets).sort() : [],
    };
  }

  if (!entry || entry.allCount === 0) {
    return {
      unitCode: cleanCode,
      isPhasingOut: true,
      isOnAnyMapping: false,
      hasUpcomingOffering: false,
      upcomingTerms: [],
      upcomingSheetCodes: [],
      state: 'unmapped',
    };
  }

  const hasUpcoming = entry.upcomingTerms.size > 0;
  return {
    unitCode: cleanCode,
    isPhasingOut: true,
    isOnAnyMapping: true,
    hasUpcomingOffering: hasUpcoming,
    lastScheduledTerm: entry.lastTerm,
    lastScheduledOrder: entry.lastOrder,
    upcomingTerms: Array.from(entry.upcomingTerms.entries())
      .sort((a, b) => a[1] - b[1])
      .map(([t]) => t),
    upcomingSheetCodes: Array.from(entry.upcomingSheets).sort(),
    state: hasUpcoming ? 'active_transition' : 'phased_out',
  };
}

