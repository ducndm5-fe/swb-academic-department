/**
 * Course Planning & Class Organization Engine
 * Swinburne Vietnam (Da Nang)
 * 
 * Implements logic for "Tổ chức môn" (Academic Course Planning Matrix):
 * - Detects latest actual intake (Intake_latest) from operational student cohort
 * - Extracts courses planned to open in a target future semester based on sequence sheets
 * - Filters out future intake blocks (> Intake_latest)
 * - Evaluates eligibility for each operational student against each planned course:
 *   - YES: Meets prerequisites and needs to take (Regular sequence or Retake after fail)
 *   - NO: Needs to take but missing prerequisites (with explicit reasons)
 *   - DONE: Already passed / transferred
 *   - STUDYING: Currently taking
 *   - —: Irrelevant to degree
 * - Exports multi-sheet Excel (.xlsx) and single course rosters
 */

import * as XLSX from 'xlsx';
import {
  Student,
  TranscriptEntry,
  CourseInfo,
  SheetMapping,
  IntakeBlock,
  PreTermFailEntry,
  PlanningCourseColumn,
  PlanningCellResult,
  PlanningStudentRow,
  CoursePlanningSummary,
  TreatType,
  ExemptionEntry,
  CustomPlannedCourse,
} from '../types';
import {
  mapMajorToSheet,
  normalizeTermToIntakeCode,
  getIntakeChronologicalOrder,
  getStatusLabel,
  STATUS_LABELS,
} from './mappingRules';
import { evaluatePrerequisites } from './prerequisiteEngine';
import { parseSemToOrder } from './failedCourses';
import { formatSemester } from './formatSemester';
import { isGCOrVOVCourse } from './studentProfile';
import { extractVovCodesFromText, extractVovExemptionCoverage, normalizeVovCode } from './vovManagement';
import {
  buildCoursePlanningExcelWorkbook,
  downloadExcelJSWorkbook,
  ReflectionEnrollmentInput,
} from './coursePlanningExcelStyle';

export { getStatusLabel, STATUS_LABELS };

export const DEFAULT_OPERATIONAL_STATUSES = [
  'INTAKE COURSE',
  'DEFER',
  'Waiting for B2',
  'SUT Completed and Waiting for graduation',
];

export interface TermOption {
  label: string;      // e.g. 'Spring2027'
  dateCode: string;   // e.g. 'Jan-27'
  fullDate: string;   // e.g. '2027-01-01'
  order: number;
  isPast: boolean;
}

/**
 * Normalizes term codes from student record or column header to standard intake code (e.g. 'Sep-26')
 */
export function normalizeToIntakeCode(raw: string | undefined | null): string | null {
  const parsed = parseSemToOrder(raw);
  return parsed ? parsed.intakeCode : null;
}

/**
 * Detects the latest actual intake among operational students in the dataset.
 * Defaults to 'Sep-26' (Fall2026) if not detected.
 */
export function detectLatestIntake(
  students: Student[],
  operationalStatuses: string[] = DEFAULT_OPERATIONAL_STATUSES
): { code: string; label: string; order: number } {
  const targetSet = new Set(operationalStatuses.map((s) => s.trim().toUpperCase()));
  let maxOrder = 0;
  let maxCode = 'Sep-26';
  let maxLabel = 'Fall2026 (Sep-26)';

  for (const s of students) {
    const st = String(s.status || '').trim().toUpperCase();
    const isTarget = targetSet.has(st) || operationalStatuses.some((target) => st.includes(target.toUpperCase()));
    if (!isTarget) continue;

    // Check intake_course and intake
    const candidates = [s.intake_course, s.intake];
    for (const cand of candidates) {
      if (!cand) continue;
      const parsed = parseSemToOrder(cand);
      if (parsed && parsed.order > maxOrder) {
        maxOrder = parsed.order;
        maxCode = parsed.intakeCode;
        maxLabel = `${parsed.label} (${parsed.intakeCode})`;
      }
    }
  }

  // Fallback to Fall2026 (Sep-26) if empty
  if (maxOrder === 0) {
    const defaultParsed = parseSemToOrder('Fall2026');
    return {
      code: defaultParsed?.intakeCode || 'Sep-26',
      label: 'Fall2026 (Sep-26)',
      order: defaultParsed?.order || 24321,
    };
  }

  return {
    code: maxCode,
    label: maxLabel,
    order: maxOrder,
  };
}

/**
 * Gathers all planning semester options from sequence sheets headers and standard academic calendar.
 */
export function getAvailablePlanningTerms(
  sequenceSheets: Map<string, SheetMapping>,
  includePast: boolean = false,
  currentRefTerm: string = 'Fall2026'
): TermOption[] {
  const currentOrder = parseSemToOrder(currentRefTerm)?.order ?? (2026 * 12 + 9);
  const termMap = new Map<string, TermOption>();

  // Collect terms from sequence sheets
  for (const sheet of sequenceSheets.values()) {
    for (const termName of sheet.termHeaders) {
      const parsed = parseSemToOrder(termName);
      if (parsed) {
        const isPast = parsed.order < currentOrder;
        const monthNum = parsed.intakeCode.startsWith('Jan')
          ? '01'
          : parsed.intakeCode.startsWith('May')
          ? '05'
          : '09';
        const yearNum = '20' + parsed.intakeCode.slice(-2);
        const fullDate = `${yearNum}-${monthNum}-01`;

        if (!termMap.has(parsed.label)) {
          termMap.set(parsed.label, {
            label: parsed.label,
            dateCode: parsed.intakeCode,
            fullDate,
            order: parsed.order,
            isPast,
          });
        }
      }
    }
  }

  // Ensure canonical future terms are present even if sequence sheets have different column styles
  const futureDefaults = [
    { label: 'Spring2027', dateCode: 'Jan-27', fullDate: '2027-01-01', order: 2027 * 12 + 1 },
    { label: 'Summer2027', dateCode: 'May-27', fullDate: '2027-05-01', order: 2027 * 12 + 5 },
    { label: 'Fall2027', dateCode: 'Sep-27', fullDate: '2027-09-01', order: 2027 * 12 + 9 },
    { label: 'Spring2028', dateCode: 'Jan-28', fullDate: '2028-01-01', order: 2028 * 12 + 1 },
    { label: 'Summer2028', dateCode: 'May-28', fullDate: '2028-05-01', order: 2028 * 12 + 5 },
    { label: 'Fall2028', dateCode: 'Sep-28', fullDate: '2028-09-01', order: 2028 * 12 + 9 },
    { label: 'Spring2029', dateCode: 'Jan-29', fullDate: '2029-01-01', order: 2029 * 12 + 1 },
  ];

  for (const item of futureDefaults) {
    if (!termMap.has(item.label)) {
      termMap.set(item.label, {
        ...item,
        isPast: item.order < currentOrder,
      });
    }
  }

  const allTerms = Array.from(termMap.values());

  // Filter past terms if not requested
  const filtered = includePast ? allTerms : allTerms.filter((t) => t.order >= currentOrder);

  // Sort ascending chronologically
  return filtered.sort((a, b) => a.order - b.order);
}

/**
 * Extracts courses scheduled to be offered in targetTermDateCode across the 7 sequence sheets.
 * Filters out intake blocks that have intakeOrder > latestIntakeOrder.
 */
export function getPlannedCoursesForTerm(
  sequenceSheets: Map<string, SheetMapping>,
  targetTermDateCode: string, // e.g. 'Jan-27'
  latestIntakeOrder: number,  // e.g. order of Sep-26
  courseCatalog: Map<string, CourseInfo>,
  manuallyAdded: (string | CustomPlannedCourse)[] = []
): PlanningCourseColumn[] {
  const targetParsed = parseSemToOrder(targetTermDateCode);
  const targetDateCode = targetParsed ? targetParsed.intakeCode : targetTermDateCode;

  // Key: uppercase course code -> set of sources (e.g. "CS-AI (Jan-25)")
  const courseSources = new Map<string, Set<string>>();

  for (const [sheetCode, sheet] of sequenceSheets.entries()) {
    // Check if target term is in sheet's columns
    for (const [intakeCode, block] of Object.entries(sheet.intakes)) {
      const blockOrder = parseSemToOrder(intakeCode)?.order ?? 0;
      // CRITICAL RULE: Skip future intake blocks (> latestIntakeOrder)
      if (blockOrder > latestIntakeOrder) {
        continue;
      }

      // Check all terms in this intake block
      for (const termSeq of block.terms) {
        const termParsed = parseSemToOrder(termSeq.termName);
        const termCode = termParsed ? termParsed.intakeCode : termSeq.termName;

        if (termCode.toLowerCase() === targetDateCode.toLowerCase()) {
          for (const rawCode of termSeq.courses) {
            const code = rawCode.trim().toUpperCase();
            if (!code || code === 'ELECTIVE' || code.includes('SUBJECT') || code.length < 4) {
              continue;
            }

            if (!courseSources.has(code)) {
              courseSources.set(code, new Set());
            }
            courseSources.get(code)!.add(`${sheetCode} (${intakeCode})`);
          }
        }
      }
    }
  }

  // Add manual courses if any
  const manualMap = new Map<string, CustomPlannedCourse>();
  for (const item of manuallyAdded) {
    if (typeof item === 'string') {
      const code = item.trim().toUpperCase();
      if (!code) continue;
      manualMap.set(code, {
        code,
        name: courseCatalog.get(code)?.name || code,
        requisites: courseCatalog.get(code)?.requisites || 'None',
        sourceType: 'sequence',
      });
      if (!courseSources.has(code)) {
        courseSources.set(code, new Set(['Bổ sung thủ công']));
      } else {
        courseSources.get(code)!.add('Bổ sung thủ công');
      }
    } else if (item && item.code) {
      const code = item.code.trim().toUpperCase();
      if (!code) continue;
      manualMap.set(code, item);
      const tag = item.sourceType === 'off_sequence'
        ? 'Ngoài sequence (Bổ sung thủ công)'
        : 'Thuộc sequence (Bổ sung thủ công)';
      if (!courseSources.has(code)) {
        courseSources.set(code, new Set([tag]));
      } else {
        courseSources.get(code)!.add(tag);
      }
    }
  }

  // Convert to PlanningCourseColumn objects with catalog details
  const result: PlanningCourseColumn[] = [];

  for (const [code, sources] of courseSources.entries()) {
    const manual = manualMap.get(code);
    const cat = courseCatalog.get(code);
    const isOffSeq = manual?.sourceType === 'off_sequence';

    const faculty = isVovCourse(code)
      ? 'VOV'
      : (manual?.faculty || cat?.faculty || deduceFaculty(code));
    const name = manual?.name || cat?.name || code;
    const cps = isGCOrVOVCourse(code) ? 0 : (manual?.cps ?? cat?.cps ?? 12.5);

    let rawReq = manual?.requisites;
    if (rawReq === undefined || rawReq === null) {
      rawReq = cat?.requisites || 'None';
    }
    const cleanReq = String(rawReq).trim();
    const requisites = (!cleanReq || cleanReq.toUpperCase() === 'NONE') ? 'None' : cleanReq;

    // Deduce category:
    // If it's an off-sequence course, it's not in the sequence of any major -> treat as off-roadmap (ELECTIVE)!
    let type = isVovCourse(code)
      ? 'VOV'
      : (manual?.type || cat?.type || (isOffSeq ? 'Elective' : 'Core'));
    let category = 'CORE';
    if (isVovCourse(code)) {
      category = 'VOV';
    } else if (isOffSeq) {
      category = 'ELECTIVE';
    } else {
      const upperType = type.toUpperCase();
      if (upperType.includes('ELECTIVE') || upperType.includes('MINOR')) {
        category = 'ELECTIVE';
      } else if (
        upperType.includes('AI') ||
        upperType.includes('SD') ||
        upperType.includes('MKT') ||
        upperType.includes('IB') ||
        upperType.includes('BA') ||
        upperType.includes('SM') ||
        upperType.includes('PR') ||
        upperType.includes('MAJOR')
      ) {
        category = 'MAJOR';
      }
    }

    const isManuallyAdded =
      sources.has('Bổ sung thủ công') ||
      sources.has('Thuộc sequence (Bổ sung thủ công)') ||
      sources.has('Ngoài sequence (Bổ sung thủ công)');

    const sourceType: 'sequence' | 'off_sequence' | undefined =
      manual?.sourceType || (isOffSeq ? 'off_sequence' : (cat ? 'sequence' : undefined));

    result.push({
      code,
      name,
      faculty,
      cps,
      type,
      category,
      requisites,
      sheetSources: Array.from(sources),
      isManuallyAdded,
      sourceType,
      note: manual?.note,
      totalYesCount: 0,
      electiveCount: 0,
      retakeCount: 0,
      sequenceCount: 0,
      totalNoCount: 0,
      doneCount: 0,
      studyingCount: 0,
    });
  }

  // Sort by Faculty, then Category (CORE first, then MAJOR, then ELECTIVE, then VOV), then Code
  return result.sort((a, b) => {
    if (a.faculty !== b.faculty) return a.faculty.localeCompare(b.faculty);
    const catOrder: Record<string, number> = { CORE: 1, MAJOR: 2, ELECTIVE: 3, VOV: 4 };
    const ordA = catOrder[a.category] || 5;
    const ordB = catOrder[b.category] || 5;
    if (ordA !== ordB) return ordA - ordB;
    return a.code.localeCompare(b.code);
  });
}

export function isVovCourse(code?: string | null): boolean {
  return (code || '').trim().toUpperCase().startsWith('VOV');
}

export function isActiveVovCourse(code?: string | null): boolean {
  const clean = (code || '').trim().toUpperCase();
  return clean === 'VOV101' || clean === 'VOV201' || clean === 'VOV301';
}

const DEFAULT_VOV_NAMES: Record<string, string> = {
  VOV101: 'Vovinam 1',
  VOV102: 'Vovinam 2',
  VOV201: 'Vovinam 2',
  VOV301: 'Vovinam 3',
  VOV401: 'Vovinam 4',
};

function resolveVovDefaultRequisites(code: string, discoveredCodes: Set<string>): string {
  const clean = code.trim().toUpperCase();
  if (clean === 'VOV201' || clean === 'VOV102') return '(P) VOV101';
  if (clean === 'VOV301') {
    return discoveredCodes.has('VOV102') ? '(P) VOV201 OR VOV102' : '(P) VOV201';
  }
  if (clean === 'VOV401') return '(P) VOV301';
  return 'None';
}

export function collectVovCoursesMeta(
  allTranscripts: TranscriptEntry[] = [],
  exemptions: ExemptionEntry[] = [],
  courseCatalog?: Map<string, CourseInfo>
): Array<{
  code: string;
  name: string;
  requisites: string;
  isLegacy: boolean;
}> {
  const nameByCode = new Map<string, string>();
  const discoveredCodes = new Set<string>(['VOV101', 'VOV201', 'VOV301']);

  if (courseCatalog) {
    for (const [rawCode, info] of courseCatalog.entries()) {
      const code = rawCode.trim().toUpperCase();
      if (!isVovCourse(code)) continue;
      discoveredCodes.add(code);
      if (info.name && info.name.trim() && info.name.trim().toUpperCase() !== code) {
        nameByCode.set(code, info.name.trim());
      }
    }
  }

  for (const t of allTranscripts) {
    const code = (t.unit_code || '').trim().toUpperCase();
    if (!isVovCourse(code)) continue;
    discoveredCodes.add(code);
    if (!nameByCode.has(code) && t.unit_name && t.unit_name.trim()) {
      nameByCode.set(code, t.unit_name.trim());
    }
  }

  for (const ex of exemptions) {
    const code = (ex.subject_code || '').trim().toUpperCase();
    if (!isVovCourse(code)) continue;
    discoveredCodes.add(code);
    if (!nameByCode.has(code) && ex.subject_name && ex.subject_name.trim()) {
      nameByCode.set(code, ex.subject_name.trim());
    }
  }

  const sortedCodes = Array.from(discoveredCodes).sort((a, b) => a.localeCompare(b));

  return sortedCodes.map((code) => {
    const cat = courseCatalog?.get(code);
    const rawCatReq = (cat?.requisites || '').trim();
    const requisites =
      rawCatReq && rawCatReq.toUpperCase() !== 'NONE'
        ? rawCatReq
        : resolveVovDefaultRequisites(code, discoveredCodes);

    return {
      code,
      name: nameByCode.get(code) || DEFAULT_VOV_NAMES[code] || code,
      requisites,
      isLegacy: !isActiveVovCourse(code),
    };
  });
}

export function ensureVovCoursesInCatalog(
  catalog: Map<string, CourseInfo>,
  allTranscripts: TranscriptEntry[] = [],
  exemptions: ExemptionEntry[] = []
): void {
  const metas = collectVovCoursesMeta(allTranscripts, exemptions, catalog);
  for (const m of metas) {
    const existing = catalog.get(m.code);
    catalog.set(m.code, {
      faculty: 'VOV',
      code: m.code,
      type: 'VOV',
      name: existing?.name || m.name,
      cps: 0,
      requisites:
        existing?.requisites && existing.requisites.trim().toUpperCase() !== 'NONE'
          ? existing.requisites
          : m.requisites,
    });
  }
}

export function collectVovPlannedCourses(
  allTranscripts: TranscriptEntry[] = [],
  exemptions: ExemptionEntry[] = [],
  courseCatalog?: Map<string, CourseInfo>,
  existingCodes?: Set<string>
): PlanningCourseColumn[] {
  const metas = collectVovCoursesMeta(allTranscripts, exemptions, courseCatalog);
  const columns: PlanningCourseColumn[] = [];

  for (const m of metas) {
    if (existingCodes?.has(m.code)) continue;
    columns.push({
      code: m.code,
      name: m.name,
      faculty: 'VOV',
      cps: 0,
      type: 'VOV',
      category: 'VOV',
      requisites: m.requisites,
      sheetSources: [m.isLegacy ? 'Bảng điểm (Vovinam cũ)' : 'Bảng điểm (Vovinam)'],
      sourceType: 'sequence',
      totalYesCount: 0,
      electiveCount: 0,
      retakeCount: 0,
      sequenceCount: 0,
      totalNoCount: 0,
      doneCount: 0,
      studyingCount: 0,
    });
  }

  return columns;
}

export function deduceFaculty(code: string): string {
  const prefix = code.slice(0, 3).toUpperCase();
  if (prefix === 'VOV') return 'VOV';
  if (prefix === 'DCO') return 'MN-MMDESV';
  if (['COS', 'SWE', 'TNE', 'ICT', 'INF'].includes(prefix)) return 'CS';
  if (['BUS', 'MKT', 'INB', 'ACC', 'FIN', 'MGT', 'HRM', 'LAW', 'PRM', 'SCM'].includes(prefix)) return 'BUS';
  if (['MDA', 'PUB', 'COM', 'JOU', 'ART', 'DIG'].includes(prefix)) return 'MCMN';
  return 'GEN';
}

/**
 * Builds set of all courses in a specific sequence sheet
 */
export function getCoursesInSequenceSheet(sheetMapping: SheetMapping | undefined | null): Set<string> {
  const set = new Set<string>();
  if (!sheetMapping) return set;

  for (const block of Object.values(sheetMapping.intakes)) {
    for (const term of block.terms) {
      for (const c of term.courses) {
        const code = c.trim().toUpperCase();
        if (code && code !== 'ELECTIVE' && !code.includes('SUBJECT')) {
          set.add(code);
        }
      }
    }
  }
  return set;
}

/**
 * Determines how a course is treated on an individual student's roadmap:
 * 1. Nếu unit_code ∈ {ICT20016, MDA20021, BUS20015} và toggle/path OJT đang dùng → OJT
 * 2. Else nếu môn thuộc tập core bắt buộc trên sheet lộ trình + intake của SV → Core
 * 3. Else nếu môn thuộc tập major bắt buộc đúng pathway SV → Major
 * 4. Else nếu SV được xếp vào môn theo hướng elective / cross-major / ngoài bắt buộc → Elective
 * 5. Else → —
 */
export function determineCourseTreat(
  courseCode: string,
  student: Student,
  courseCatalog: Map<string, CourseInfo>,
  sequenceSheets: Map<string, SheetMapping>,
  isOjtEnabled: boolean = true
): TreatType {
  const cleanCode = (courseCode || '').trim().toUpperCase();
  if (!cleanCode) return '—';

  // Vovinam courses: treated as VOV (0 CPS, no retake when failed)
  if (isVovCourse(cleanCode)) {
    return 'VOV';
  }

  // Rule 1: unit_code ∈ {ICT20016, MDA20021, BUS20015} và toggle/path OJT đang dùng → OJT
  if (isOjtEnabled && (cleanCode === 'ICT20016' || cleanCode === 'MDA20021' || cleanCode === 'BUS20015')) {
    return 'OJT';
  }

  // Map student's major to sheet
  const majorMapped = mapMajorToSheet(
    student.course_intake,
    student.major_intake,
    student.curriculum
  );
  const sheetCode = majorMapped.sheetCode;
  const sheetMapping = sheetCode ? sequenceSheets.get(sheetCode) : null;

  const studentIntake =
    normalizeTermToIntakeCode(student.intake_course) ||
    normalizeTermToIntakeCode(student.intake) ||
    '';

  let block: IntakeBlock | null = null;
  if (sheetMapping) {
    if (studentIntake && sheetMapping.intakes[studentIntake]) {
      block = sheetMapping.intakes[studentIntake];
    } else {
      const keys = Object.keys(sheetMapping.intakes);
      if (keys.length > 0) {
        block = sheetMapping.intakes[keys[0]];
      }
    }
  }

  let isCourseOnStudentRoadmap = false;
  if (block) {
    for (const term of block.terms) {
      for (const c of term.courses) {
        if (c.trim().toUpperCase() === cleanCode) {
          isCourseOnStudentRoadmap = true;
          break;
        }
      }
      if (isCourseOnStudentRoadmap) break;
    }
  } else if (sheetMapping) {
    for (const b of Object.values(sheetMapping.intakes)) {
      for (const term of b.terms) {
        for (const c of term.courses) {
          if (c.trim().toUpperCase() === cleanCode) {
            isCourseOnStudentRoadmap = true;
            break;
          }
        }
        if (isCourseOnStudentRoadmap) break;
      }
      if (isCourseOnStudentRoadmap) break;
    }
  }

  const catCourse = courseCatalog.get(cleanCode);
  const typeLower = (catCourse?.type || '').toLowerCase();

  // Rule 2: Môn thuộc tập core bắt buộc trên sheet lộ trình + intake của SV → Core
  if (isCourseOnStudentRoadmap && typeLower.includes('core')) {
    return 'Core';
  }

  // Rule 3: Môn thuộc tập major bắt buộc đúng pathway SV → Major
  if (isCourseOnStudentRoadmap) {
    return 'Major';
  }

  // Rule 4: SV được xếp vào môn theo hướng elective / cross-major / ngoài bắt buộc → Elective
  return 'Elective';
}

/**
 * Calculates Plan Done term: the 9th term from intake (intake = term 1, so +8 terms).
 * Standard cycle: Spring (Jan) -> Summer (May) -> Fall (Sep) -> Spring (Jan) ...
 * 
 * Rules:
 * - Prioritize student.intake_course, fallback to student.intake
 * - Intake Fall2026 / Sep-26 -> May2029 (Summer2029)
 * - Intake Jan26 / Spring2026 -> Sep28 (Fall2028)
 * - Intake May26 / Summer2026 -> Jan29 (Spring2029)
 * - Intake Sep24 / Fall2024 -> May2027
 * - Returns operational label (e.g. 'May2029', 'Sep28', 'Jan29') and metadata
 */
export function planDoneFromIntake(
  intakeCourseRaw?: string | null,
  intakeRaw?: string | null
): {
  label: string;
  order: number;
  seasonLabel: string;
  fullDate: string;
} | null {
  const candidate = (intakeCourseRaw && intakeCourseRaw.trim())
    ? intakeCourseRaw.trim()
    : (intakeRaw && intakeRaw.trim())
    ? intakeRaw.trim()
    : null;

  if (!candidate) return null;

  // Check whether input had 4-digit year e.g. 2026 vs 26
  const has4Digit = (intakeCourseRaw && /\b20\d{2}\b/i.test(intakeCourseRaw)) ||
    (intakeRaw && /\b20\d{2}\b/i.test(intakeRaw)) ||
    /(?:Fall|Spring|Summer|Jan|May|Sep)[^\d]*(\d{4})/i.test(candidate) ||
    /^\d{4}$/.test(candidate.trim());

  let parsed = parseSemToOrder(candidate);

  // Fallback for year only e.g. "2024" or "2026"
  if (!parsed) {
    const yrMatch = candidate.match(/\b(20\d{2}|\d{2})\b/);
    if (yrMatch) {
      let y = parseInt(yrMatch[1], 10);
      if (y < 100) y += 2000;
      // Default to Fall (Sep)
      parsed = {
        order: y * 12 + 9,
        label: `Fall${y}`,
        intakeCode: `Sep-${String(y).slice(-2)}`,
      };
    }
  }

  if (!parsed) return null;

  // Extract year and season index (0 = Jan/Spring, 1 = May/Summer, 2 = Sep/Fall)
  const baseYear = Math.floor(parsed.order / 12);
  const baseMonth = parsed.order % 12;
  const baseSeason = baseMonth === 1 ? 0 : baseMonth === 5 ? 1 : 2;

  // Add 8 terms (intake = term 1, plan done = term 9)
  const totalTerms = baseYear * 3 + baseSeason + 8;
  const targetYear = Math.floor(totalTerms / 3);
  const targetSeason = ((totalTerms % 3) + 3) % 3;

  const monthCodes = ['Jan', 'May', 'Sep'];
  const seasonNames = ['Spring', 'Summer', 'Fall'];
  const monthNums = ['01', '05', '09'];

  const targetMonthCode = monthCodes[targetSeason];
  const targetSeasonName = seasonNames[targetSeason];
  const targetMonthNum = monthNums[targetSeason];
  const targetOrder = targetYear * 12 + (targetSeason === 0 ? 1 : targetSeason === 1 ? 5 : 9);
  const targetYy = String(targetYear).slice(-2);

  // Format label as mmm-yy (e.g. May-29, Sep-28, Jan-29)
  const label = `${targetMonthCode}-${targetYy}`;

  return {
    label,
    order: targetOrder,
    seasonLabel: `${targetSeasonName}${targetYear}`,
    fullDate: `${targetYear}-${targetMonthNum}-01`,
  };
}

/**
 * Determines the earliest term strictly after targetTermOrder where courseCode is scheduled to open.
 * Evaluates student's major sequence sheet first, then all sequence sheets (union mapping).
 */
export function getSoonestAfterCourseTerm(
  courseCode: string,
  targetTermOrder: number, // K order e.g. 24325 for Jan-27
  student: Student,
  sequenceSheets: Map<string, SheetMapping>,
  majorSheetCode: string | null
): {
  label: string;
  order: number;
  seasonLabel: string;
  sourceSheet: string;
} | null {
  const cleanCode = courseCode.trim().toUpperCase();
  if (!cleanCode) return null;

  interface TermMatch {
    order: number;
    label: string;
    seasonLabel: string;
    sourceSheet: string;
  }

  const findTermsInSheet = (sheet: SheetMapping, sheetCode: string): TermMatch[] => {
    const matches: TermMatch[] = [];
    for (const [intakeCode, block] of Object.entries(sheet.intakes)) {
      for (const termSeq of block.terms) {
        const hasCourse = termSeq.courses.some(
          (c) => c.trim().toUpperCase() === cleanCode
        );
        if (hasCourse) {
          const parsed = parseSemToOrder(termSeq.termName);
          if (parsed && parsed.order > targetTermOrder) {
            const shortYy = String(Math.floor(parsed.order / 12)).slice(-2);
            const mCode = parsed.order % 12 === 1 ? 'Jan' : parsed.order % 12 === 5 ? 'May' : 'Sep';
            matches.push({
              order: parsed.order,
              label: `${mCode}${shortYy}`,
              seasonLabel: parsed.label,
              sourceSheet: `${sheetCode} (${intakeCode})`,
            });
          }
        }
      }
    }
    return matches;
  };

  // 1. Try student's own major sequence sheet first
  if (majorSheetCode && sequenceSheets.has(majorSheetCode)) {
    const studentSheet = sequenceSheets.get(majorSheetCode)!;
    const majorMatches = findTermsInSheet(studentSheet, majorSheetCode);
    if (majorMatches.length > 0) {
      majorMatches.sort((a, b) => a.order - b.order);
      return majorMatches[0];
    }
  }

  // 2. Fallback to all sequence sheets (union mapping)
  const allMatches: TermMatch[] = [];
  for (const [sCode, sheet] of sequenceSheets.entries()) {
    const matches = findTermsInSheet(sheet, sCode);
    allMatches.push(...matches);
  }

  if (allMatches.length > 0) {
    allMatches.sort((a, b) => a.order - b.order);
    return allMatches[0];
  }

  return null;
}

/**
 * Formats any term code, label, or order object into a short canonical format (e.g. 'Jan27', 'May27', 'Sep27').
 */
export function formatTermToShortCode(
  termInput?: string | number | { order?: number; dateCode?: string; label?: string } | null
): string {
  if (!termInput) return '—';

  if (typeof termInput === 'object') {
    if (termInput.dateCode) {
      const cleaned = termInput.dateCode.replace(/[^a-zA-Z0-9]/g, '').trim();
      const m = cleaned.match(/^(Jan|May|Sep)(\d{2})$/i);
      if (m) {
        return `${m[1].charAt(0).toUpperCase()}${m[1].slice(1).toLowerCase()}${m[2]}`;
      }
    }
    if (termInput.order) {
      const y = Math.floor(termInput.order / 12);
      const m = termInput.order % 12;
      const mCode = m === 1 ? 'Jan' : m === 5 ? 'May' : 'Sep';
      return `${mCode}${String(y).slice(-2)}`;
    }
    if (termInput.label) {
      return formatTermToShortCode(termInput.label);
    }
  }

  const str = String(termInput).trim();
  if (str === '—' || str === '') return '—';

  // Direct match: Jan-27 or Jan27
  const directMatch = str.match(/^(Jan|May|Sep)-?(\d{2})$/i);
  if (directMatch) {
    const m = directMatch[1].charAt(0).toUpperCase() + directMatch[1].slice(1).toLowerCase();
    return `${m}${directMatch[2]}`;
  }

  // Parse via parseSemToOrder (handles Spring2027, Fall 2026, 2027-01-01, etc.)
  const parsed = parseSemToOrder(str);
  if (parsed) {
    const y = Math.floor(parsed.order / 12);
    const m = parsed.order % 12;
    const mCode = m === 1 ? 'Jan' : m === 5 ? 'May' : 'Sep';
    return `${mCode}${String(y).slice(-2)}`;
  }

  return str;
}

/**
 * Finds the scheduled term on the student's major sequence roadmap for their intake block.
 * Matches: student major sequence sheet + student intake block (intake_course / intake) + courseCode.
 * Returns the short term code (e.g. 'Jan27', 'Sep26') or null if not found.
 */
export function getStudentPathTerm(
  courseCode: string,
  student: Student,
  sequenceSheets: Map<string, SheetMapping>,
  majorSheetCode?: string | null
): {
  pathTerm: string;          // e.g. 'Jan27'
  termName: string;          // e.g. 'Jan-27'
  termIndex: number;         // 1 to 9
  intakeCode: string;        // e.g. 'Sep-24'
} | null {
  const cleanCode = courseCode.trim().toUpperCase();
  if (!cleanCode) return null;

  let sheetCode = majorSheetCode;
  if (!sheetCode) {
    const match = mapMajorToSheet(student.course_intake, student.major_intake, student.curriculum);
    sheetCode = match.sheetCode;
  }
  if (!sheetCode || !sequenceSheets.has(sheetCode)) return null;

  const sheet = sequenceSheets.get(sheetCode);
  if (!sheet || !sheet.intakes) return null;

  const rawIntake = student.intake_course || student.intake || '';
  const studentIntake = normalizeTermToIntakeCode(rawIntake) || normalizeToIntakeCode(rawIntake) || '';
  if (!studentIntake) return null;

  // Find the matching intake block
  let block: IntakeBlock | undefined = sheet.intakes[studentIntake];
  if (!block) {
    for (const [k, b] of Object.entries(sheet.intakes)) {
      if (
        k.toLowerCase() === studentIntake.toLowerCase() ||
        normalizeTermToIntakeCode(k) === studentIntake ||
        b.intakeCode === studentIntake ||
        normalizeTermToIntakeCode(b.intakeCode) === studentIntake ||
        b.intakeRaw.toLowerCase().includes(studentIntake.toLowerCase())
      ) {
        block = b;
        break;
      }
    }
  }

  if (!block || !block.terms) return null;

  // Search terms in sequence order (term 1 to 9)
  for (const termSeq of block.terms) {
    const hasCourse = termSeq.courses.some((c) => {
      const trimmed = c.trim().toUpperCase();
      return (
        trimmed === cleanCode ||
        trimmed.replace(/\s+/g, '') === cleanCode.replace(/\s+/g, '')
      );
    });
    if (hasCourse) {
      const pathTerm = formatTermToShortCode(termSeq.termName);
      return {
        pathTerm,
        termName: termSeq.termName,
        termIndex: termSeq.termIndex,
        intakeCode: block.intakeCode || studentIntake,
      };
    }
  }

  return null;
}

/**
 * Identifies the term orders where OJT courses (ICT20016, MDA20021, BUS20015) are scheduled
 * for this student's major pathway.
 */
export function getStudentOjtTermOrders(
  student: Student,
  sequenceSheets: Map<string, SheetMapping>,
  majorSheetCode: string | null
): Set<number> {
  const ojtOrders = new Set<number>();
  const OJT_CODES = new Set(['ICT20016', 'MDA20021', 'BUS20015']);

  const inspectSheet = (sheet: SheetMapping) => {
    const studentIntake =
      normalizeTermToIntakeCode(student.intake_course) ||
      normalizeTermToIntakeCode(student.intake) ||
      '';

    let blocksToCheck: IntakeBlock[] = [];
    if (studentIntake && sheet.intakes[studentIntake]) {
      blocksToCheck.push(sheet.intakes[studentIntake]);
    } else {
      blocksToCheck = Object.values(sheet.intakes);
    }

    for (const block of blocksToCheck) {
      for (const termSeq of block.terms) {
        const hasOjt = termSeq.courses.some((c) => OJT_CODES.has(c.trim().toUpperCase()));
        if (hasOjt) {
          const parsed = parseSemToOrder(termSeq.termName);
          if (parsed) {
            ojtOrders.add(parsed.order);
          }
        }
      }
    }
  };

  if (majorSheetCode && sequenceSheets.has(majorSheetCode)) {
    inspectSheet(sequenceSheets.get(majorSheetCode)!);
  } else {
    for (const sheet of sequenceSheets.values()) {
      inspectSheet(sheet);
    }
  }

  // Also check standard term 7 of the student's intake if sequence sheet didn't specify
  // In Swinburne 9-term sequence, OJT is typically Term 7 (intake + 6 terms)
  if (ojtOrders.size === 0) {
    const intakeParsed = parseSemToOrder(student.intake_course || student.intake);
    if (intakeParsed) {
      const baseYear = Math.floor(intakeParsed.order / 12);
      const baseMonth = intakeParsed.order % 12;
      const baseSeason = baseMonth === 1 ? 0 : baseMonth === 5 ? 1 : 2;
      const ojtTermIdx = baseYear * 3 + baseSeason + 6; // Term 7 (0-indexed + 6)
      const ojtYear = Math.floor(ojtTermIdx / 3);
      const ojtSeason = ((ojtTermIdx % 3) + 3) % 3;
      const ojtMonth = ojtSeason === 0 ? 1 : ojtSeason === 1 ? 5 : 9;
      ojtOrders.add(ojtYear * 12 + ojtMonth);
    }
  }

  return ojtOrders;
}

/**
 * Main evaluation function:
 * Evaluates all operational students against all planned courses for the term.
 */
export function evaluateCoursePlanningMatrix(
  students: Student[],
  plannedCourses: PlanningCourseColumn[],
  transcriptsByStudent: Map<string, TranscriptEntry[]>,
  preTermFails: PreTermFailEntry[],
  courseCatalog: Map<string, CourseInfo>,
  sequenceSheets: Map<string, SheetMapping>,
  options: {
    statusFilter: Set<string>;
    majorFilter?: string; // 'ALL' or sheetCode e.g. 'CS-AI'
    searchQuery?: string;
    onlyWithYes?: boolean;
    showIneligibleCells?: boolean;
    allowCrossMajorElectives?: boolean;
    exemptionsByStudent?: Map<string, ExemptionEntry[]>;
    targetTermOrder?: number;
    targetTermLabel?: string;
    targetTermDateCode?: string;
  }
): {
  rows: PlanningStudentRow[];
  columns: PlanningCourseColumn[];
  summary: CoursePlanningSummary;
} {
  const query = (options.searchQuery || '').trim().toLowerCase();

  // Resolve current planning term order (K order)
  const currentPlanningOrder =
    options.targetTermOrder ??
    (parseSemToOrder(options.targetTermDateCode || options.targetTermLabel || 'Spring2027')?.order ??
      2027 * 12 + 1);

  const currentOccurCode = formatTermToShortCode(
    options.targetTermDateCode || options.targetTermLabel || { order: currentPlanningOrder }
  );

  // Cache sequence courses per sheet
  const sheetCoursesCache = new Map<string, Set<string>>();
  for (const [code, sheet] of sequenceSheets.entries()) {
    sheetCoursesCache.set(code, getCoursesInSequenceSheet(sheet));
  }

  // Pre-index preTermFails by student code
  const preTermMap = new Map<string, Set<string>>();
  for (const p of preTermFails) {
    const sc = (p.student_code || '').trim().toUpperCase();
    const sub = (p.subject_code || '').trim().toUpperCase();
    if (sc && sub) {
      if (!preTermMap.has(sc)) preTermMap.set(sc, new Set());
      preTermMap.get(sc)!.add(sub);
    }
  }

  // Clone columns to accumulate totals cleanly
  const colMap = new Map<string, PlanningCourseColumn>();
  for (const c of plannedCourses) {
    colMap.set(c.code, {
      ...c,
      totalYesCount: 0,
      electiveCount: 0,
      retakeCount: 0,
      sequenceCount: 0,
      totalNoCount: 0,
      doneCount: 0,
      studyingCount: 0,
    });
  }

  const studentRows: PlanningStudentRow[] = [];

  for (const student of students) {
    const stStatus = String(student.status || '').trim().toUpperCase();

    // Check status filter
    if (options.statusFilter.size > 0 && !options.statusFilter.has(stStatus)) {
      // Check partial match for operational statuses
      const matchesAny = Array.from(options.statusFilter).some((filterItem) => {
        const itemUpper = filterItem.toUpperCase();
        if (stStatus === itemUpper || stStatus.includes(itemUpper)) return true;
        if (
          itemUpper === 'SUT COMPLETED AND WAITING FOR GRADUATION' &&
          (stStatus.includes('WAITING FOR CONDITIONS') || stStatus.includes('WAITING FOR GRADUATION'))
        ) {
          return true;
        }
        if (
          itemUpper === 'INTAKE PRE.UNI (GC)' &&
          (stStatus.includes('PRE.UNI') || stStatus.includes('PRE-UNI') || stStatus.includes('PRE UNI'))
        ) {
          return true;
        }
        return false;
      });
      if (!matchesAny) continue;
    }

    // Check major mapping
    const mapped = mapMajorToSheet(
      student.course_intake,
      student.major_intake,
      student.curriculum
    );
    const majorSheetCode = mapped.sheetCode;

    if (options.majorFilter && options.majorFilter !== 'ALL') {
      if (majorSheetCode !== options.majorFilter) continue;
    }

    // Check search query (student_code, full_name, student_login)
    if (query) {
      const codeMatch = (student.student_code || '').toLowerCase().includes(query);
      const nameMatch = (student.full_name || '').toLowerCase().includes(query);
      const loginMatch = (student.student_login || '').toLowerCase().includes(query);
      if (!codeMatch && !nameMatch && !loginMatch) continue;
    }

    // Extract student's academic history
    const sCode = (student.student_code || '').trim().toUpperCase();
    const sLogin = (student.student_login || '').trim().toLowerCase();
    const records =
      transcriptsByStudent.get(sCode) ||
      (sLogin ? transcriptsByStudent.get(sLogin) : undefined) ||
      [];

    const completedUnits = new Set<string>();
    const transcriptExemptUnits = new Set<string>();
    const studyingUnits = new Set<string>();
    const studyingUnitCpsMap = new Map<string, number>();
    const failedUnits = new Set<string>();
    let earnedCPS = 0;

    for (const r of records) {
      const uCode = (r.unit_code || '').trim().toUpperCase();
      const sClean = (r.status || '').trim().toLowerCase().replace(/[-_]/g, ' ').replace(/\s+/g, ' ');
      if (!uCode) continue;

      const isTranscriptExempt =
        sClean === 'exemption' ||
        sClean === 'exempt' ||
        sClean === 'exempted' ||
        sClean.startsWith('exempt');
      const isCompleted =
        sClean === 'pass' ||
        sClean === 'transfer' ||
        sClean === 'passed' ||
        isTranscriptExempt;
      const isStudying =
        sClean === 'studying' ||
        sClean === 'enrolled' ||
        sClean === 'in progress';
      const isFailed =
        sClean === 'fail' ||
        sClean === 'failed';

      if (isCompleted) {
        completedUnits.add(uCode);
        if (isTranscriptExempt) {
          transcriptExemptUnits.add(uCode);
        }
        // Only CORE, MAJOR, ELECTIVE contribute to CPS (never GC or VOV)
        const cat = (r.category || '').toUpperCase();
        if (cat === 'CORE' || cat === 'MAJOR' || cat === 'ELECTIVE') {
          if (!isGCOrVOVCourse(uCode, cat, r.unit_name)) {
            const cpsVal = typeof r.credit_points === 'number' && !isNaN(r.credit_points) ? r.credit_points : 12.5;
            earnedCPS += cpsVal;
          }
        }
      } else if (isStudying) {
        studyingUnits.add(uCode);
        const cat = (r.category || '').toUpperCase();
        // Only CORE, MAJOR, ELECTIVE count towards studying CPS (exclude GC, VOV)
        if (cat !== 'GC' && !uCode.startsWith('GC') && !uCode.startsWith('VOV') && !isGCOrVOVCourse(uCode, cat, r.unit_name)) {
          const cpsVal = typeof r.credit_points === 'number' && !isNaN(r.credit_points) ? r.credit_points : 12.5;
          if (cpsVal > 0) {
            studyingUnitCpsMap.set(uCode, cpsVal);
          }
        }
      } else if (isFailed) {
        failedUnits.add(uCode);
      }
    }

    // Merge Exemptions (real codes and XM elective credits)
    const studentExemptions =
      options.exemptionsByStudent?.get(sCode) ||
      (sLogin ? options.exemptionsByStudent?.get(sLogin) : undefined) ||
      [];
    const exemptRealMap = new Map<string, ExemptionEntry>();

    for (const ex of studentExemptions) {
      const exCode = (ex.subject_code || '').trim().toUpperCase();
      if (!exCode) continue;

      if (ex.isXM || exCode.startsWith('XM')) {
        // XM codes add to elective CPS
        if (ex.number_credit > 0) {
          earnedCPS += ex.number_credit;
        }
      } else {
        const isVovEx =
          isVovCourse(exCode) ||
          isVovCourse(ex.subject_name) ||
          /\bVOV/i.test(ex.note || '') ||
          /VOVINAM/i.test(ex.note || '');
        const vovCodes = isVovEx
          ? extractVovCodesFromText(`${exCode} ${ex.subject_name || ''} ${ex.note || ''}`)
          : [];
        if (vovCodes.length > 0) {
          for (const targetExCode of vovCodes) {
            const alreadyInMap = exemptRealMap.has(targetExCode);
            if (!alreadyInMap) exemptRealMap.set(targetExCode, ex);
            completedUnits.add(targetExCode);
          }
        } else {
          const normalizedVov = isVovCourse(exCode)
            ? normalizeVovCode(exCode, ex.subject_name)
            : null;
          const targetExCode = normalizedVov || exCode;
          const alreadyPassed = completedUnits.has(targetExCode);
          const alreadyInMap = exemptRealMap.has(targetExCode);
          if (!alreadyInMap) exemptRealMap.set(targetExCode, ex);

          // Mark as completed unit (so it satisfies prereqs & removes retake demand)
          completedUnits.add(targetExCode);

          // Do not double count CPS if already passed in transcript or repeated in exemptions
          if (!alreadyPassed && !alreadyInMap && ex.number_credit > 0) {
            if (!targetExCode.startsWith('GC') && !targetExCode.startsWith('VOV')) {
              earnedCPS += ex.number_credit;
            }
          }
        }
      }
    }

    // Also include preTerm fails if any
    const pretermSet = preTermMap.get(sCode);
    if (pretermSet) {
      for (const sub of pretermSet) {
        if (!completedUnits.has(sub)) {
          failedUnits.add(sub);
        }
      }
    }

    // Clean failed & studying units: if student passed later or was exempted, it's completed
    for (const passUnit of completedUnits) {
      failedUnits.delete(passUnit);
      studyingUnits.delete(passUnit);
    }

    // Compute effective studying CPS from active studying units (CORE/MAJOR/ELECTIVE)
    let studyingCPS = 0;
    for (const uCode of studyingUnits) {
      studyingCPS += studyingUnitCpsMap.get(uCode) ?? 12.5;
    }

    // Courses belonging to student's major sequence
    const studentSequenceCourses = majorSheetCode
      ? sheetCoursesCache.get(majorSheetCode) || new Set()
      : new Set();

    // Compute student's Plan Done (9th term from intake)
    const planDoneResult = planDoneFromIntake(student.intake_course, student.intake);
    const studentPlanDone = planDoneResult?.label || '—';

    // Compute terms containing OJT on student's pathway
    const ojtOrders = getStudentOjtTermOrders(student, sequenceSheets, majorSheetCode);

    // Precompute student-level Vovinam completion & exemption flags (consistent with VOV Management):
    // 1. Generic / full VOV exemption -> exempt all VOV columns;
    //    Specific 1-level exemption (e.g. VOV101 only) -> exempt ONLY that specific level!
    // 2. Passed 3 VOV levels (2-3-4 track: VOV201+VOV301+VOV401, or 1-2-3 track: VOV101+VOV201+VOV301,
    //    or legacy VOV102+VOV201+VOV301, or >= 3 distinct VOV units passed) -> skip all VOV
    const vovCoverage = extractVovExemptionCoverage(studentExemptions, transcriptExemptUnits);
    const isStudentExemptedAllVov = vovCoverage.isFullVovExempt;
    const firstVovExemption =
      vovCoverage.genericExemption || vovCoverage.vovExemptionEntries[0];

    const completedVovUnits = new Set<string>();
    for (const u of completedUnits) {
      if (isVovCourse(u)) {
        completedVovUnits.add(u.trim().toUpperCase());
      }
    }
    const studyingVovUnits = new Set<string>();
    for (const u of studyingUnits) {
      if (isVovCourse(u)) {
        studyingVovUnits.add(u.trim().toUpperCase());
      }
    }
    const completedOrStudyingVov = new Set<string>([...completedVovUnits, ...studyingVovUnits]);

    const hasPassedAll3Vov =
      (completedVovUnits.has('VOV101') &&
        completedVovUnits.has('VOV201') &&
        completedVovUnits.has('VOV301')) ||
      (completedVovUnits.has('VOV201') &&
        completedVovUnits.has('VOV301') &&
        completedVovUnits.has('VOV401')) ||
      (completedVovUnits.has('VOV102') &&
        completedVovUnits.has('VOV201') &&
        completedVovUnits.has('VOV301')) ||
      completedVovUnits.size >= 3;

    // Also avoid suggesting VOV101 to a legacy 2-3-4 or 102-201-301 student who is currently studying their 3rd VOV
    const isCompletingLegacy3Vov =
      (completedVovUnits.has('VOV201') &&
        completedVovUnits.has('VOV301') &&
        completedOrStudyingVov.has('VOV401')) ||
      (completedVovUnits.has('VOV102') &&
        completedVovUnits.has('VOV201') &&
        completedOrStudyingVov.has('VOV301'));

    const studentCells = new Map<string, PlanningCellResult>();
    let totalYes = 0;
    let totalElective = 0;
    let retakeYes = 0;
    let sequenceYes = 0;
    let totalNo = 0;
    let totalDone = 0;
    let totalStudying = 0;

    for (const course of plannedCourses) {
      const cCode = course.code;
      const col = colMap.get(cCode)!;
      const treat = determineCourseTreat(cCode, student, courseCatalog, sequenceSheets);

      // Compute Soonest After (earliest term strictly after current planning term where course opens)
      const soonestAfterResult = getSoonestAfterCourseTerm(
        cCode,
        currentPlanningOrder,
        student,
        sequenceSheets,
        majorSheetCode
      );
      const soonestAfterLabel = soonestAfterResult?.label || '—';

      // Path term on student roadmap (for "right pathway" indicator)
      const pathTermResult = getStudentPathTerm(
        cCode,
        student,
        sequenceSheets,
        majorSheetCode
      );
      const pathTermCode = pathTermResult?.pathTerm || null;
      const isCurrentRightPathway = pathTermCode !== null && pathTermCode === currentOccurCode;
      const isSoonestRightPathway = pathTermCode !== null && soonestAfterResult !== null && pathTermCode === soonestAfterResult.label;

      // Helper to compute delay notes for candidate cells (YES, NO, ELECTIVE)
      const computeDelayNotes = (): string[] => {
        if (!soonestAfterResult) return [];
        const notes: string[] = [];
        // A. Trúng kì OJT nếu delay
        if (ojtOrders.has(soonestAfterResult.order)) {
          notes.push('Trúng kì OJT nếu delay');
        }
        // B. Trễ grad nếu delay (Soonest after > Plan done)
        if (planDoneResult && soonestAfterResult.order > planDoneResult.order) {
          notes.push('Trễ grad nếu delay');
        }
        return notes;
      };

      // Priority 1: Already completed (Exemption vs Pass/Transfer)
      if (completedUnits.has(cCode)) {
        const isExempt =
          exemptRealMap.has(cCode) ||
          transcriptExemptUnits.has(cCode) ||
          (isVovCourse(cCode) &&
            (isStudentExemptedAllVov || vovCoverage.exemptedVovCodes.has(cCode as any)));
        const exemptNote =
          exemptRealMap.get(cCode)?.note ||
          (isVovCourse(cCode)
            ? vovCoverage.exemptionByCode.get(cCode as any)?.note || firstVovExemption?.note || ''
            : '');
        studentCells.set(cCode, {
          status: isExempt ? 'EXEMPTED' : 'DONE',
          isEligible: false,
          treat,
          reasonLabel: 'Pathway',
          isExempted: isExempt,
          exemptionNote: exemptNote || undefined,
          details: isExempt
            ? `Đã được miễn môn (Exemption: ${exemptNote || 'Miễn môn'})`
            : 'Đã hoàn thành môn học (Pass/Transfer)',
          planDone: studentPlanDone,
          soonestAfter: soonestAfterLabel,
          currentOccur: currentOccurCode,
          pathTerm: pathTermCode || undefined,
          isCurrentRightPathway,
          isSoonestRightPathway,
        });
        totalDone++;
        col.doneCount++;
        continue;
      }

      // Priority 2: Currently studying in current term
      if (studyingUnits.has(cCode)) {
        studentCells.set(cCode, {
          status: 'STUDYING',
          isEligible: false,
          treat,
          details: 'Đang theo học môn này trong kỳ hiện tại',
          planDone: studentPlanDone,
          soonestAfter: soonestAfterLabel,
          currentOccur: currentOccurCode,
          pathTerm: pathTermCode || undefined,
          isCurrentRightPathway,
          isSoonestRightPathway,
        });
        totalStudying++;
        col.studyingCount++;
        continue;
      }

      // Priority 2B: Vovinam (VOV*) rules:
      // - 0 CPS (never contributes to CPS)
      // - If student is exempted VOV -> EXEMPTED across VOV columns (never YES)
      // - If student already passed 3 VOVs (1-2-3 or 2-3-4) -> DONE across VOV columns (never YES)
      // - NEVER emit IRRELEVANT ('—') for any VOV cell: every student cell must have a clear status
      //   (EXEMPTED, DONE, STUDYING, YES / YES Học lại [Re-study], or NO)
      if (isVovCourse(cCode)) {
        const isSpecificVovExempt = vovCoverage.exemptedVovCodes.has(cCode as any);
        if (isStudentExemptedAllVov || isSpecificVovExempt) {
          const matchedEx =
            vovCoverage.exemptionByCode.get(cCode as any) || firstVovExemption;
          const exemptNote = matchedEx?.note || '';
          studentCells.set(cCode, {
            status: 'EXEMPTED',
            isEligible: false,
            treat: 'VOV',
            reasonLabel: 'Pathway',
            isExempted: true,
            exemptionNote: exemptNote || undefined,
            details: `Đã được miễn học phần Vovinam (${exemptNote || matchedEx?.subject_code || 'Exemption'})`,
            planDone: studentPlanDone,
            soonestAfter: soonestAfterLabel,
            currentOccur: currentOccurCode,
            pathTerm: pathTermCode || undefined,
            isCurrentRightPathway,
            isSoonestRightPathway,
          });
          totalDone++;
          col.doneCount++;
          continue;
        }

        if (hasPassedAll3Vov || isCompletingLegacy3Vov) {
          studentCells.set(cCode, {
            status: 'DONE',
            isEligible: false,
            treat: 'VOV',
            reasonLabel: 'Pathway',
            details: hasPassedAll3Vov
              ? 'Đã hoàn thành đủ 3 học phần Vovinam'
              : 'Đang hoàn tất học phần Vovinam thứ 3 (lộ trình cũ)',
            planDone: studentPlanDone,
            soonestAfter: soonestAfterLabel,
            currentOccur: currentOccurCode,
            pathTerm: pathTermCode || undefined,
            isCurrentRightPathway,
            isSoonestRightPathway,
          });
          totalDone++;
          col.doneCount++;
          continue;
        }

        const isFailedRetake = failedUnits.has(cCode);
        const catCourse = courseCatalog.get(cCode);
        const requisites = (course.requisites && course.requisites !== 'None')
          ? course.requisites
          : (catCourse?.requisites || course.requisites || 'None');

        const prereqEval = evaluatePrerequisites(
          cCode,
          requisites,
          completedUnits,
          studyingUnits,
          failedUnits,
          earnedCPS,
          courseCatalog,
          studyingCPS,
          { student, sheetCode: majorSheetCode }
        );

        // Legacy VOV (e.g. VOV401, VOV102) only allows YES (Học lại) if student previously failed it; otherwise NO (never '—')
        if (!isActiveVovCourse(cCode) && !isFailedRetake) {
          const legacyReason = 'Môn Vovinam chương trình cũ (không mở đăng ký mới)';
          studentCells.set(cCode, {
            status: 'NO',
            isEligible: false,
            treat: 'VOV',
            details: legacyReason,
            missingReasons: ['Chương trình cũ'],
            evaluation: prereqEval,
            planDone: studentPlanDone,
            soonestAfter: soonestAfterLabel,
            currentOccur: currentOccurCode,
            pathTerm: pathTermCode || undefined,
            isCurrentRightPathway,
            isSoonestRightPathway,
          });
          totalNo++;
          col.totalNoCount++;
          continue;
        }

        if (prereqEval.isEligible) {
          const reasonType: 'RETAKE' | 'SEQUENCE' = isFailedRetake ? 'RETAKE' : 'SEQUENCE';
          const reasonLabel = isFailedRetake ? 'Retake' : 'Pathway';
          const hasStudyingPrereq = prereqEval.criteria.some(
            (c) =>
              c.isSatisfied &&
              (String(c.currentValue || '').includes('Studying') ||
                String(c.statusNote || '').includes('Studying') ||
                String(c.statusNote || '').includes('giả định Pass'))
          );
          const studyingNote = hasStudyingPrereq ? ' [Môn/CPS tiên quyết đang học - tính như Pass]' : '';
          studentCells.set(cCode, {
            status: 'YES',
            isEligible: true,
            treat: 'VOV',
            reasonType,
            reasonLabel,
            details: isFailedRetake
              ? `Từng Fail Vovinam, đủ điều kiện học lại${studyingNote}`
              : `Đủ điều kiện học môn Vovinam${studyingNote}`,
            evaluation: prereqEval,
            planDone: studentPlanDone,
            soonestAfter: soonestAfterLabel,
            currentOccur: currentOccurCode,
            pathTerm: pathTermCode || undefined,
            isCurrentRightPathway,
            isSoonestRightPathway,
          });
          totalYes++;
          col.totalYesCount++;
          if (isFailedRetake) {
            retakeYes++;
            col.retakeCount++;
          } else {
            sequenceYes++;
            col.sequenceCount++;
          }
        } else {
          const missingReasons: string[] = [];
          for (const crit of prereqEval.criteria) {
            if (!crit.isSatisfied) {
              missingReasons.push(`${crit.label} (${crit.statusNote || crit.currentValue})`);
            }
          }
          const reasonText =
            missingReasons.length > 0
              ? missingReasons.join('; ')
              : 'Chưa đạt điều kiện tiên quyết Vovinam';
          studentCells.set(cCode, {
            status: 'NO',
            isEligible: false,
            treat: 'VOV',
            details: `Chưa đủ điều kiện: ${reasonText}`,
            missingReasons,
            evaluation: prereqEval,
            planDone: studentPlanDone,
            soonestAfter: soonestAfterLabel,
            currentOccur: currentOccurCode,
            pathTerm: pathTermCode || undefined,
            isCurrentRightPathway,
            isSoonestRightPathway,
          });
          totalNo++;
          col.totalNoCount++;
        }
        continue;
      }

      // Relevance check & priority evaluation
      const isFailedRetake = failedUnits.has(cCode);
      const isInSequence = studentSequenceCourses.has(cCode) && (treat === 'Core' || treat === 'Major' || treat === 'OJT');
      const isMandatoryPath = isInSequence || isFailedRetake || treat === 'Core' || treat === 'Major' || treat === 'OJT';

      // Evaluate Prerequisites (Studying = assume Pass; CPS = CORE+MAJOR+ELECTIVE)
      const catCourse = courseCatalog.get(cCode);
      const requisites = (course.requisites && course.requisites !== 'None')
        ? course.requisites
        : (catCourse?.requisites || course.requisites || 'None');

      const prereqEval = evaluatePrerequisites(
        cCode,
        requisites,
        completedUnits,
        studyingUnits,
        failedUnits,
        earnedCPS,
        courseCatalog,
        studyingCPS,
        { student, sheetCode: majorSheetCode }
      );

      if (isMandatoryPath) {
        if (prereqEval.isEligible) {
          // Priority 3: YES – bắt buộc / retake / đúng path (bao gồm tiên quyết đang Studying = tính như Pass)
          const reasonType: 'RETAKE' | 'SEQUENCE' = isFailedRetake ? 'RETAKE' : 'SEQUENCE';
          const reasonLabel = isFailedRetake ? 'Retake' : 'Pathway';
          const hasStudyingPrereq = prereqEval.criteria.some(
            (c) =>
              c.isSatisfied &&
              (String(c.currentValue || '').includes('Studying') ||
                String(c.statusNote || '').includes('Studying') ||
                String(c.statusNote || '').includes('giả định Pass'))
          );
          const studyingNote = hasStudyingPrereq ? ' [Môn/CPS tiên quyết đang học - tính như Pass]' : '';
          const baseDetails = isFailedRetake
            ? `Từng Fail, đủ điều kiện học lại${studyingNote}`
            : `Đủ điều kiện học đi${studyingNote}`;

          const delayNotes = computeDelayNotes();
          const details = delayNotes.length > 0
            ? `${baseDetails}. ${delayNotes.join('; ')}`
            : baseDetails;

          studentCells.set(cCode, {
            status: 'YES',
            isEligible: true,
            treat,
            reasonType,
            reasonLabel,
            details,
            evaluation: prereqEval,
            planDone: studentPlanDone,
            soonestAfter: soonestAfterLabel,
            currentOccur: currentOccurCode,
            pathTerm: pathTermCode || undefined,
            isCurrentRightPathway,
            isSoonestRightPathway,
            delayNotes,
          });

          totalYes++;
          col.totalYesCount++;

          if (isFailedRetake) {
            retakeYes++;
            col.retakeCount++;
          } else {
            sequenceYes++;
            col.sequenceCount++;
          }
        } else {
          // Priority 5: NO – liên quan trên lộ trình nhưng chưa đủ ĐK
          const missingReasons: string[] = [];
          for (const crit of prereqEval.criteria) {
            if (!crit.isSatisfied) {
              missingReasons.push(`${crit.label} (${crit.statusNote || crit.currentValue})`);
            }
          }

          const reasonText =
            missingReasons.length > 0
              ? missingReasons.join('; ')
              : 'Chưa đạt điều kiện tiên quyết';
          const baseDetails = `Chưa đủ điều kiện: ${reasonText}`;

          const delayNotes = computeDelayNotes();
          const details = delayNotes.length > 0
            ? `${baseDetails}. ${delayNotes.join('; ')}`
            : baseDetails;

          studentCells.set(cCode, {
            status: 'NO',
            isEligible: false,
            treat,
            details,
            missingReasons,
            evaluation: prereqEval,
            planDone: studentPlanDone,
            soonestAfter: soonestAfterLabel,
            currentOccur: currentOccurCode,
            pathTerm: pathTermCode || undefined,
            isCurrentRightPathway,
            isSoonestRightPathway,
            delayNotes,
          });

          totalNo++;
          col.totalNoCount++;
        }
      } else {
        // Môn KHÔNG thuộc core/major bắt buộc còn lại trên lộ trình của SV (treat === 'Elective' && !isFailedRetake)
        if (prereqEval.isEligible) {
          // Priority 4: Elective – đủ ĐK theo hướng elective / cross-major (bao gồm tiên quyết đang Studying = tính như Pass)
          const hasStudyingPrereq = prereqEval.criteria.some(
            (c) =>
              c.isSatisfied &&
              (String(c.currentValue || '').includes('Studying') ||
                String(c.statusNote || '').includes('Studying') ||
                String(c.statusNote || '').includes('giả định Pass'))
          );
          const studyingNote = hasStudyingPrereq ? ' [Môn/CPS tiên quyết đang học - tính như Pass]' : '';
          const baseDetails = `Elective-eligible (optional)${studyingNote}`;
          const delayNotes = computeDelayNotes();
          const details = delayNotes.length > 0
            ? `${baseDetails}. ${delayNotes.join('; ')}`
            : baseDetails;

          studentCells.set(cCode, {
            status: 'ELECTIVE',
            isEligible: true,
            treat: 'Elective',
            reasonType: 'ELECTIVE',
            reasonLabel: 'Elective',
            details,
            evaluation: prereqEval,
            planDone: studentPlanDone,
            soonestAfter: soonestAfterLabel,
            currentOccur: currentOccurCode,
            pathTerm: pathTermCode || undefined,
            isCurrentRightPathway,
            isSoonestRightPathway,
            delayNotes,
          });

          totalElective++;
          col.electiveCount++;
        } else {
          // Priority 5 / 6: Chưa đủ ĐK môn ngoài bắt buộc
          if (options.showIneligibleCells && course.category === 'ELECTIVE') {
            const missingReasons: string[] = [];
            for (const crit of prereqEval.criteria) {
              if (!crit.isSatisfied) {
                missingReasons.push(`${crit.label} (${crit.statusNote || crit.currentValue})`);
              }
            }
            const baseDetails = `Chưa đủ điều kiện như Elective: ${missingReasons.join('; ')}`;
            const delayNotes = computeDelayNotes();
            const details = delayNotes.length > 0
              ? `${baseDetails}. ${delayNotes.join('; ')}`
              : baseDetails;

            studentCells.set(cCode, {
              status: 'NO',
              isEligible: false,
              treat: 'Elective',
              details,
              missingReasons,
              evaluation: prereqEval,
              planDone: studentPlanDone,
              soonestAfter: soonestAfterLabel,
              currentOccur: currentOccurCode,
              pathTerm: pathTermCode || undefined,
              isCurrentRightPathway,
              isSoonestRightPathway,
              delayNotes,
            });
            totalNo++;
            col.totalNoCount++;
          } else {
            // Priority 6: — không liên quan
            studentCells.set(cCode, {
              status: 'IRRELEVANT',
              isEligible: false,
              treat: 'Elective',
              details: 'Không thuộc lộ trình chuyên ngành của sinh viên',
              planDone: studentPlanDone,
              soonestAfter: soonestAfterLabel,
              currentOccur: currentOccurCode,
              pathTerm: pathTermCode || undefined,
              isCurrentRightPathway,
              isSoonestRightPathway,
            });
          }
        }
      }
    }

    // Filter toggle: Chỉ hiện dòng có >= 1 ô YES (hoặc có ô Elective nếu đang xét)
    if (options.onlyWithYes && totalYes === 0 && totalElective === 0) {
      continue;
    }

    // Format CPS display as e.g. "62.5 + 37.5" if student has studying CPS
    const effectiveCPS = earnedCPS + studyingCPS;
    const cpsDisplay = studyingCPS > 0 ? `${earnedCPS} + ${studyingCPS}` : `${earnedCPS}`;

    studentRows.push({
      student,
      majorSheetCode,
      earnedCPS,
      studyingCPS,
      effectiveCPS,
      cpsDisplay,
      cells: studentCells,
      totalYesCount: totalYes,
      totalElectiveCount: totalElective,
      retakeYesCount: retakeYes,
      sequenceYesCount: sequenceYes,
      totalNoCount: totalNo,
      totalDoneCount: totalDone,
      totalStudyingCount: totalStudying,
      planDone: studentPlanDone,
    });
  }

  // Final columns array with updated totals
  const finalColumns = Array.from(colMap.values());

  const totalYesCells = finalColumns.reduce((sum, c) => sum + c.totalYesCount, 0);
  const totalElectiveCells = finalColumns.reduce((sum, c) => sum + (c.electiveCount || 0), 0);
  const totalRetakeYesCells = finalColumns.reduce((sum, c) => sum + c.retakeCount, 0);
  const lowEnrollmentCount = finalColumns.filter((c) => c.totalYesCount > 0 && c.totalYesCount < 10).length;

  return {
    rows: studentRows,
    columns: finalColumns,
    summary: {
      termLabel: '',
      termDateCode: '',
      intakeLatestUsed: '',
      totalPlannedCourses: finalColumns.length,
      totalCohortStudents: students.length,
      filteredStudentsCount: studentRows.length,
      totalYesCells,
      totalElectiveCells,
      totalRetakeYesCells,
      lowEnrollmentCount,
    },
  };
}

/**
 * Generates and downloads a multi-sheet Excel workbook (.xlsx) for Academic Course Planning:
 * - Sheet 1: Matrix view (Student x Course)
 * - Sheet 2: Flat List with granular eligibility details
 * - Sheet 3: Course Demand & Offering Recommendation Summary
 */
export async function exportCoursePlanningToExcel(
  columns: PlanningCourseColumn[],
  rows: PlanningStudentRow[],
  termLabel: string,
  intakeLatestCode: string,
  reflectionInput?: ReflectionEnrollmentInput
): Promise<void> {
  const formattedTerm = formatSemester(termLabel) || termLabel;
  const formattedIntake = formatSemester(intakeLatestCode) || intakeLatestCode;
  const { workbook } = buildCoursePlanningExcelWorkbook(
    columns,
    rows,
    formattedTerm,
    formattedIntake,
    formatSemester(termLabel) || formatTermToShortCode(termLabel),
    reflectionInput
  );
  const suffix = reflectionInput ? '_With_Reflection' : '';
  await downloadExcelJSWorkbook(
    workbook,
    `Swinburne_Ke_Hoach_To_Chuc_Mon_${formattedTerm}_Intake_${formattedIntake}${suffix}.xlsx`
  );
}

/**
 * Exports roster of students for a single specific course (including YES, ELECTIVE, and NO with reasons)
 */
export function exportSingleCourseRosterToExcel(
  course: PlanningCourseColumn,
  rows: PlanningStudentRow[],
  termLabel: string
) {
  const formattedTerm = formatSemester(termLabel) || termLabel;
  const eligibleStudents = rows
    .filter((r) => {
      const cell = r.cells.get(course.code);
      return cell && cell.status === 'YES';
    })
    .map((r, idx) => {
      const cell = r.cells.get(course.code)!;
      return {
        'STT': idx + 1,
        'Kỳ tổ chức': formattedTerm,
        'Mã môn': course.code,
        'Tên môn học': course.name,
        'Mã SV': r.student.student_code,
        'Họ và tên': r.student.full_name,
        'Username': r.student.student_login,
        'Email cá nhân': r.student.personal_email || '',
        'Trạng thái SV': getStatusLabel(r.student.status),
        'Chuyên ngành': r.student.major_intake || r.student.course_intake,
        'Intake': formatSemester(r.student.intake_course || r.student.intake) || '—',
        'Plan done': formatSemester(cell.planDone || r.planDone) || '—',
        'Current occur': cell.isCurrentRightPathway
          ? `${cell.currentOccur || formatTermToShortCode(termLabel)} (right pathway)`
          : (cell.currentOccur || formatTermToShortCode(termLabel)),
        'Soonest after': cell.soonestAfter && cell.soonestAfter !== '—'
          ? (cell.isSoonestRightPathway ? `${cell.soonestAfter} (right pathway)` : cell.soonestAfter)
          : '—',
        'CPS (Đã đạt + Đang học)': r.cpsDisplay || (r.studyingCPS ? `${r.earnedCPS} + ${r.studyingCPS}` : `${r.earnedCPS}`),
        'CPS tích lũy (Pass)': r.earnedCPS,
        'CPS đang học (giả định Pass)': r.studyingCPS || 0,
        'Treat': cell.treat || '—',
        'Loại đăng ký': cell.reasonLabel || 'Lộ trình',
        'Ghi chú': cell.details,
      };
    });

  const ineligibleStudents = rows
    .filter((r) => {
      const cell = r.cells.get(course.code);
      return cell && cell.status === 'NO';
    })
    .map((r, idx) => {
      const cell = r.cells.get(course.code)!;
      return {
        'STT': idx + 1,
        'Kỳ tổ chức': formattedTerm,
        'Mã môn': course.code,
        'Tên môn học': course.name,
        'Mã SV': r.student.student_code,
        'Họ và tên': r.student.full_name,
        'Username': r.student.student_login,
        'Email cá nhân': r.student.personal_email || '',
        'Trạng thái SV': getStatusLabel(r.student.status),
        'Chuyên ngành': r.student.major_intake || r.student.course_intake,
        'Intake': formatSemester(r.student.intake_course || r.student.intake) || '—',
        'Plan done': formatSemester(cell.planDone || r.planDone) || '—',
        'Current occur': cell.isCurrentRightPathway
          ? `${cell.currentOccur || formatTermToShortCode(termLabel)} (right pathway)`
          : (cell.currentOccur || formatTermToShortCode(termLabel)),
        'Soonest after': cell.soonestAfter && cell.soonestAfter !== '—'
          ? (cell.isSoonestRightPathway ? `${cell.soonestAfter} (right pathway)` : cell.soonestAfter)
          : '—',
        'CPS (Đã đạt + Đang học)': r.cpsDisplay || (r.studyingCPS ? `${r.earnedCPS} + ${r.studyingCPS}` : `${r.earnedCPS}`),
        'CPS tích lũy (Pass)': r.earnedCPS,
        'CPS đang học (giả định Pass)': r.studyingCPS || 0,
        'Treat': cell.treat || '—',
        'Lý do chưa đủ điều kiện': cell.missingReasons?.join('; ') || cell.details,
      };
    });

  const electiveStudents = rows
    .filter((r) => {
      const cell = r.cells.get(course.code);
      return cell && cell.status === 'ELECTIVE';
    })
    .map((r, idx) => {
      const cell = r.cells.get(course.code)!;
      return {
        'STT': idx + 1,
        'Kỳ tổ chức': formattedTerm,
        'Mã môn': course.code,
        'Tên môn học': course.name,
        'Mã SV': r.student.student_code,
        'Họ và tên': r.student.full_name,
        'Username': r.student.student_login,
        'Email cá nhân': r.student.personal_email || '',
        'Trạng thái SV': getStatusLabel(r.student.status),
        'Chuyên ngành': r.student.major_intake || r.student.course_intake,
        'Intake': formatSemester(r.student.intake_course || r.student.intake) || '—',
        'Plan done': formatSemester(cell.planDone || r.planDone) || '—',
        'Current occur': cell.isCurrentRightPathway
          ? `${cell.currentOccur || formatTermToShortCode(termLabel)} (right pathway)`
          : (cell.currentOccur || formatTermToShortCode(termLabel)),
        'Soonest after': cell.soonestAfter && cell.soonestAfter !== '—'
          ? (cell.isSoonestRightPathway ? `${cell.soonestAfter} (right pathway)` : cell.soonestAfter)
          : '—',
        'CPS (Đã đạt + Đang học)': r.cpsDisplay || (r.studyingCPS ? `${r.earnedCPS} + ${r.studyingCPS}` : `${r.earnedCPS}`),
        'CPS tích lũy (Pass)': r.earnedCPS,
        'CPS đang học (giả định Pass)': r.studyingCPS || 0,
        'Treat': cell.treat || 'Elective',
        'Phân loại': 'Tự chọn (Elective)',
        'Ghi chú': cell.details,
      };
    });

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(eligibleStudents.length > 0 ? eligibleStudents : [{ 'Thông báo': 'Không có sinh viên đủ điều kiện bắt buộc' }]);
  XLSX.utils.book_append_sheet(wb, ws, `Du_DK_YES`);

  if (electiveStudents.length > 0) {
    const wsElective = XLSX.utils.json_to_sheet(electiveStudents);
    XLSX.utils.book_append_sheet(wb, wsElective, `Du_DK_Elective`);
  }

  if (ineligibleStudents.length > 0) {
    const wsIneligible = XLSX.utils.json_to_sheet(ineligibleStudents);
    XLSX.utils.book_append_sheet(wb, wsIneligible, `Chua_Du_DK_NO`);
  }

  XLSX.writeFile(wb, `Danh_Sach_Lop_${course.code}_${formattedTerm}.xlsx`);
}

/**
 * Exports roster of students for a single specific course to CSV format with UTF-8 BOM
 */
export function exportSingleCourseRosterToCsv(
  course: PlanningCourseColumn,
  rows: PlanningStudentRow[],
  termLabel: string,
  filterMode: 'YES' | 'ELECTIVE' | 'RETAKE' | 'NO' | 'ALL' = 'YES'
) {
  const formattedTerm = formatSemester(termLabel) || termLabel;
  const filteredRows = rows.filter((r) => {
    const cell = r.cells.get(course.code);
    if (!cell) return false;

    if (filterMode === 'YES') return cell.status === 'YES';
    if (filterMode === 'ELECTIVE') return cell.status === 'ELECTIVE';
    if (filterMode === 'RETAKE') return cell.status === 'YES' && cell.reasonType === 'RETAKE';
    if (filterMode === 'NO') return cell.status === 'NO';
    if (filterMode === 'ALL') return cell.status !== 'IRRELEVANT';
    return true;
  });

  const headers = [
    'STT',
    'Kỳ tổ chức',
    'Mã môn',
    'Tên môn học',
    'Mã SV',
    'Họ và tên',
    'Username',
    'Trạng thái SV',
    'Chuyên ngành',
    'Intake',
    'Plan done',
    'Current occur',
    'Soonest after',
    'CPS (Đã đạt + Đang học)',
    'Treat',
    'Kết quả',
    'Chi tiết điều kiện',
  ];

  const csvRows = filteredRows.map((r, idx) => {
    const cell = r.cells.get(course.code)!;
    return [
      idx + 1,
      `"${formattedTerm}"`,
      `"${course.code}"`,
      `"${(course.name || '').replace(/"/g, '""')}"`,
      `"${r.student.student_code}"`,
      `"${(r.student.full_name || '').replace(/"/g, '""')}"`,
      `"${r.student.student_login || ''}"`,
      `"${getStatusLabel(r.student.status) || ''}"`,
      `"${(r.student.major_intake || r.student.course_intake || '').replace(/"/g, '""')}"`,
      `"${(formatSemester(r.student.intake_course || r.student.intake) || '—').replace(/"/g, '""')}"`,
      `"${formatSemester(cell.planDone || r.planDone) || '—'}"`,
      `"${cell.isCurrentRightPathway ? `${cell.currentOccur || formatTermToShortCode(termLabel)} (right pathway)` : (cell.currentOccur || formatTermToShortCode(termLabel))}"`,
      `"${cell.soonestAfter && cell.soonestAfter !== '—' ? (cell.isSoonestRightPathway ? `${cell.soonestAfter} (right pathway)` : cell.soonestAfter) : '—'}"`,
      `"${r.cpsDisplay || (r.studyingCPS ? `${r.earnedCPS} + ${r.studyingCPS}` : r.earnedCPS)}"`,
      `"${cell.treat || '—'}"`,
      `"${cell.status === 'YES' && cell.reasonType === 'RETAKE' ? 'YES (Học lại)' : cell.status === 'EXEMPTED' ? 'Exempted (Miễn môn)' : cell.status}"`,
      `"${(cell.details || '').replace(/"/g, '""')}"`,
    ];
  });

  const csvContent = '\uFEFF' + [headers.join(','), ...csvRows.map((row) => row.join(','))].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `Danh_Sach_Lop_${course.code}_${formattedTerm}_${filterMode}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Exports single-sheet Excel list of planned courses for the term
 * Includes current_occur_right_pathway, soonest_after_right_pathway, and unique_intake
 */
export function exportCourseListToExcel(
  courses: PlanningCourseColumn[],
  termLabel: string,
  rows?: PlanningStudentRow[]
) {
  const data = courses.map((c) => {
    let currentOccurRightPathway = 0;
    let soonestAfterRightPathway = 0;
    const intakeSet = new Set<string>();

    if (rows) {
      for (const r of rows) {
        const cell = r.cells.get(c.code);
        if (!cell) continue;

        // Student is in the roster for this course (YES, ELECTIVE, or NO)
        const isRosterCandidate = cell.status === 'YES' || cell.status === 'ELECTIVE' || cell.status === 'NO';
        if (!isRosterCandidate) continue;

        // 1. current_occur_right_pathway: Số SV YES mà Current occur đúng right pathway
        if (cell.status === 'YES' && cell.isCurrentRightPathway) {
          currentOccurRightPathway++;
        }

        // 2. soonest_after_right_pathway: Số SV (trong roster môn đó) mà Soonest after trùng right pathway
        if (cell.isSoonestRightPathway) {
          soonestAfterRightPathway++;
        }

        // 3. unique_intake: Danh sách intake unique của mọi SV đang được xét/liệt kê cho môn đó
        const rawIntake = r.student.intake_course || r.student.intake || '';
        const norm = normalizeTermToIntakeCode(rawIntake) || (rawIntake.trim() ? formatSemester(rawIntake.trim()) : '');
        if (norm) {
          intakeSet.add(norm);
        }
      }
    }

    const uniqueIntakesList = Array.from(intakeSet).sort((a, b) => {
      return getIntakeChronologicalOrder(a) - getIntakeChronologicalOrder(b);
    });
    const unique_intake = uniqueIntakesList.join(', ');

    return {
      'subject_code': c.code,
      'subject_name': c.name,
      'major': c.faculty || c.type || '',
      'cps': c.cps,
      'YES_no.': c.totalYesCount,
      'ELEC_no.': c.electiveCount || 0,
      'FAIL_no.': c.retakeCount || 0,
      'current_occur_right_pathway': currentOccurRightPathway,
      'soonest_after_right_pathway': soonestAfterRightPathway,
      'unique_intake': unique_intake,
    };
  });

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(data);

  ws['!cols'] = [
    { wch: 16 }, // subject_code
    { wch: 45 }, // subject_name
    { wch: 14 }, // major
    { wch: 8 },  // cps
    { wch: 12 }, // YES_no.
    { wch: 12 }, // ELEC_no.
    { wch: 12 }, // FAIL_no.
    { wch: 28 }, // current_occur_right_pathway
    { wch: 28 }, // soonest_after_right_pathway
    { wch: 35 }, // unique_intake
  ];

  const formattedTerm = formatSemester(termLabel) || termLabel;
  XLSX.utils.book_append_sheet(wb, ws, 'Danh_Sach_Mon');
  XLSX.writeFile(wb, `Danhsach_mon_tochuc_${formattedTerm}.xlsx`);
}
