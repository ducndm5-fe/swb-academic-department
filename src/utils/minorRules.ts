/**
 * Academic Minor Definition & Eligibility Evaluation Engine
 * Swinburne Vietnam (Da Nang)
 * 
 * Rules:
 * 1. Available to all majors (CS, BUS, MCMN...).
 * 2. Minors catalog:
 *    - MN-DIGMKT: Digital Marketing Minor (5 courses)
 *    - MN-INBS2: International Business Minor (4 courses)
 *    - MN-MKT10: Marketing Minor (5 courses)
 * 3. Prerequisites:
 *    - Studying = assume Pass for prerequisite evaluation.
 *    - CPS = CORE + MAJOR + ELECTIVE (Pass/Transfer).
 *    - Priority: Subj. List first; fallback to fixed requisites table.
 * 4. Scheduling:
 *    - Greedy chronological assignment into future/current free elective slots (term >= current term).
 *    - Course must be offered in that term on at least one sequence sheet with Intake <= Intake_latest.
 *    - Maximum 1 course per free elective slot in each term.
 *    - Internal dependencies respected (prereq before advanced course).
 */

import {
  Student,
  StudentTranscriptProfile,
  CourseInfo,
  SheetMapping,
  TermSequence,
  TranscriptEntry,
} from '../types';
import { parseSemToOrder } from './failedCourses';
import { evaluatePrerequisites } from './prerequisiteEngine';
import { mapMajorToSheet } from './mappingRules';

export const DCO_MINOR_COURSES: CourseInfo[] = [
  {
    code: 'DCO10001',
    name: 'Concepts and Narratives',
    cps: 12.5,
    requisites: 'None',
    faculty: 'MN-MMDESV',
    type: 'Elective-minor',
  },
  {
    code: 'DCO10002',
    name: 'Digital Design',
    cps: 12.5,
    requisites: 'None',
    faculty: 'MN-MMDESV',
    type: 'Elective-minor',
  },
  {
    code: 'DCO10007',
    name: 'Visual Communication Studio',
    cps: 12.5,
    requisites: 'None',
    faculty: 'MN-MMDESV',
    type: 'Elective-minor',
  },
  {
    code: 'DCO20004',
    name: 'Web Design',
    cps: 12.5,
    requisites: 'None',
    faculty: 'MN-MMDESV',
    type: 'Elective-minor',
  },
];

export function ensureDcoCoursesInCatalog(catalog: Map<string, CourseInfo>): Map<string, CourseInfo> {
  for (const c of DCO_MINOR_COURSES) {
    const existing = catalog.get(c.code);
    if (!existing) {
      catalog.set(c.code, { ...c });
    } else if (
      c.code === 'DCO20004' &&
      existing.requisites &&
      /Media\s+and\s+Communication/i.test(existing.requisites)
    ) {
      catalog.set(c.code, { ...existing, requisites: 'None' });
    }
  }
  return catalog;
}

export interface MinorDefinition {
  code: string;
  name: string;
  label: string;
  courses: string[];
}

export const MINOR_CATALOG: Record<string, MinorDefinition> = {
  'MN-DIGMKT': {
    code: 'MN-DIGMKT',
    name: 'Digital Marketing Minor',
    label: 'MN-DIGMKT – Digital Marketing Minor',
    courses: ['MKT10009', 'MKT20031', 'MKT20019', 'MKT20032', 'MKT30018'],
  },
  'MN-INBS2': {
    code: 'MN-INBS2',
    name: 'International Business Minor',
    label: 'MN-INBS2 – International Business Minor',
    courses: ['INB10002', 'INB20009', 'INB20012', 'INB30020'],
  },
  'MN-MKT10': {
    code: 'MN-MKT10',
    name: 'Marketing Minor',
    label: 'MN-MKT10 – Marketing Minor',
    courses: ['MKT10009', 'MKT20021', 'MKT20025', 'MKT20031', 'MKT30016'],
  },
  'MN-MMDESV': {
    code: 'MN-MMDESV',
    name: 'Multimedia Design Minor',
    label: 'MN-MMDESV – Multimedia Design Minor',
    courses: ['DCO10001', 'DCO10002', 'DCO10007', 'DCO20004'],
  },
};

/**
 * Fallback prerequisite table for minor courses as specified in academic policy
 */
export const FALLBACK_MINOR_REQUISITES: Record<string, string> = {
  // MN-DIGMKT
  MKT10009: 'None',
  MKT20019: '(P) 87.5 cps AND MKT10007 OR MKT10009',
  MKT20032: '(P) MKT20031 OR MKT20019',
  MKT30018: '(P) MKT20019 AND 150 cps',
  MKT20031: '(P) MKT10007 OR MKT10009',

  // MN-INBS2
  INB10002: 'None',
  INB20009: 'None',
  INB20012: '(P) 137.5 cps AND INB10002',
  INB30020: '(P) 150 cps',

  // MN-MKT10
  MKT20021: '(P) MKT10007 OR MKT10009',
  MKT20025: '(P) MKT10007 OR MKT10009',
  MKT30016: '(P) 175 cps AND MKT20025',

  // MN-MMDESV
  DCO10001: 'None',
  DCO10002: 'None',
  DCO10007: 'None',
  DCO20004: 'None',
};

export interface MinorCourseItem {
  stt: number;
  code: string;
  name: string;
  cps: number;
  requisites: string;
  outsideArrangement: string;
}

export interface RecognizedMinorDefinition {
  code: string;
  name: string;
  title: string;
  courses: MinorCourseItem[];
}

export const RECOGNIZED_MINORS_CATALOG: RecognizedMinorDefinition[] = [
  {
    code: 'MN-DIGMKT',
    name: 'Digital Marketing Minor',
    title: 'MN-DIGMKT — Digital Marketing Minor',
    courses: [
      {
        stt: 1,
        code: 'MKT10009',
        name: 'Marketing and the Consumer Experience',
        cps: 12.5,
        requisites: 'None',
        outsideArrangement: 'Giai đoạn sớm (Foundation)',
      },
      {
        stt: 2,
        code: 'MKT20031',
        name: 'Marketing and Innovation',
        cps: 12.5,
        requisites: '(P) MKT10007 OR MKT10009',
        outsideArrangement: 'Giai đoạn sớm / giữa (sau MKT10009)',
      },
      {
        stt: 3,
        code: 'MKT20019',
        name: 'Marketing Research and Analytics',
        cps: 12.5,
        requisites: '(P) 87.5 cps AND MKT10007 OR MKT10009',
        outsideArrangement: 'Giai đoạn giữa (≥87.5 cps + MKT10009)',
      },
      {
        stt: 4,
        code: 'MKT20032',
        name: 'Frontiers in Digital Marketing',
        cps: 12.5,
        requisites: '(P) MKT20031 OR MKT20019',
        outsideArrangement: 'Giai đoạn giữa / muộn (sau MKT20031 hoặc MKT20019)',
      },
      {
        stt: 5,
        code: 'MKT30018',
        name: 'Marketing Insights',
        cps: 12.5,
        requisites: '(P) MKT20019 AND 150 cps',
        outsideArrangement: 'Giai đoạn muộn (≥150 cps + MKT20019)',
      },
    ],
  },
  {
    code: 'MN-INBS2',
    name: 'International Business Minor',
    title: 'MN-INBS2 — International Business Minor',
    courses: [
      {
        stt: 1,
        code: 'INB10002',
        name: 'International Business Operations',
        cps: 12.5,
        requisites: 'None',
        outsideArrangement: 'Giai đoạn sớm (Foundation)',
      },
      {
        stt: 2,
        code: 'INB20009',
        name: 'Global and Digital Marketplaces',
        cps: 12.5,
        requisites: 'None',
        outsideArrangement: 'Giai đoạn sớm (Foundation)',
      },
      {
        stt: 3,
        code: 'INB20012',
        name: 'Asian Regionalism and Global Business',
        cps: 12.5,
        requisites: '(P) 137.5 cps AND INB10002',
        outsideArrangement: 'Giai đoạn giữa / muộn (≥137.5 cps + INB10002)',
      },
      {
        stt: 4,
        code: 'INB30020',
        name: 'Sustainable International Business Strategy',
        cps: 12.5,
        requisites: '(P) 150 cps',
        outsideArrangement: 'Giai đoạn muộn (≥150 cps)',
      },
    ],
  },
  {
    code: 'MN-MKT10',
    name: 'Marketing Minor',
    title: 'MN-MKT10 — Marketing Minor',
    courses: [
      {
        stt: 1,
        code: 'MKT10009',
        name: 'Marketing and the Consumer Experience',
        cps: 12.5,
        requisites: 'None',
        outsideArrangement: 'Giai đoạn sớm (Foundation)',
      },
      {
        stt: 2,
        code: 'MKT20021',
        name: 'Integrated Marketing Communication',
        cps: 12.5,
        requisites: '(P) MKT10007 OR MKT10009',
        outsideArrangement: 'Giai đoạn sớm / giữa (sau MKT10009)',
      },
      {
        stt: 3,
        code: 'MKT20025',
        name: 'Consumer Behaviour',
        cps: 12.5,
        requisites: '(P) MKT10007 OR MKT10009',
        outsideArrangement: 'Giai đoạn sớm / giữa (sau MKT10009)',
      },
      {
        stt: 4,
        code: 'MKT20031',
        name: 'Marketing and Innovation',
        cps: 12.5,
        requisites: '(P) MKT10007 OR MKT10009',
        outsideArrangement: 'Giai đoạn sớm / giữa (sau MKT10009)',
      },
      {
        stt: 5,
        code: 'MKT30016',
        name: 'Marketing Strategy and Planning',
        cps: 12.5,
        requisites: '(P) 175 cps AND MKT20025',
        outsideArrangement: 'Giai đoạn muộn (≥175 cps + MKT20025)',
      },
    ],
  },
  {
    code: 'MN-MMDESV',
    name: 'Multimedia Design Minor',
    title: 'MN-MMDESV — Multimedia Design Minor',
    courses: [
      {
        stt: 1,
        code: 'DCO10001',
        name: 'Concepts and Narratives',
        cps: 12.5,
        requisites: 'None',
        outsideArrangement: 'Giai đoạn sớm (Foundation)',
      },
      {
        stt: 2,
        code: 'DCO10002',
        name: 'Digital Design',
        cps: 12.5,
        requisites: 'None',
        outsideArrangement: 'Giai đoạn sớm (Foundation)',
      },
      {
        stt: 3,
        code: 'DCO10007',
        name: 'Visual Communication Studio',
        cps: 12.5,
        requisites: 'None',
        outsideArrangement: 'Giai đoạn sớm / giữa',
      },
      {
        stt: 4,
        code: 'DCO20004',
        name: 'Web Design',
        cps: 12.5,
        requisites: 'None',
        outsideArrangement: 'Giai đoạn giữa / muộn (Mở cho mọi ngành)',
      },
    ],
  },
];

/**
 * Resolves the effective prerequisite string for a course
 */
export function getCourseRequisite(
  courseCode: string,
  courseCatalog?: Map<string, CourseInfo>
): string {
  const code = courseCode.toUpperCase();
  const catalogReq = courseCatalog?.get(code)?.requisites;
  if (
    catalogReq &&
    catalogReq.trim() &&
    catalogReq.trim().toUpperCase() !== '#N/A' &&
    catalogReq.trim().toLowerCase() !== 'none'
  ) {
    return catalogReq.trim();
  }
  return FALLBACK_MINOR_REQUISITES[code] || 'None';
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

/**
 * Checks whether a course code is planned/offered in a given target semester column
 * across sequence sheets, filtering by Intake <= mốc kỳ K (order của cột K).
 * Rule Cột K: intakeAllowed(K) = mọi block Intake Xxx-YY có thứ tự kỳ <= order(K).
 */
export function isCourseOfferedInTerm(
  courseCode: string,
  termName: string,
  sequenceSheets: Map<string, SheetMapping>,
  maxIntakeOrder?: number
): boolean {
  const targetParsed = parseSemToOrder(termName);
  const targetCode = targetParsed ? targetParsed.intakeCode.toLowerCase() : termName.trim().toLowerCase();
  const cleanCode = courseCode.trim().toUpperCase();

  // DCO minor courses (MN-MMDESV) are off-sequence / outside 9-term mapping,
  // but available to be offered / scheduled in any operational future term
  if (cleanCode.startsWith('DCO')) {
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
  acceptedOverloads?: Map<string, number>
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

  const minor = MINOR_CATALOG[minorCode];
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
      details: [`Mã Minor '${minorCode}' không nằm trong danh mục minor được công nhận.`],
    };
  }

  // 1. Scan effectiveTerms for already-materialized courses & classify minor courses
  const placedCoursesMap = new Map<string, {
    slotKey: string;
    termIndex: number;
    termNumber: number;
    termName: string;
    termOrder: number;
    courseIndex: number;
  }>();

  effectiveTerms.forEach((term, tIdx) => {
    const termOrder = parseSemToOrder(term.termName)?.order ?? tIdx;
    term.courses.forEach((c, cIdx) => {
      const clean = (c || '').trim().toUpperCase();
      if (clean && clean !== 'ELECTIVE') {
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

  // Identify minor courses already completed (Pass/Transfer), in-flight (Studying), or already materialized on matrix
  const completedOrStudyingCourses: string[] = [];
  const alreadyPlacedMinorCourses: string[] = [];
  const remainingCourses: string[] = [];

  for (const cCode of minor.courses) {
    const clean = cCode.toUpperCase();
    if (profile.completedUnits.has(clean) || profile.studyingUnits.has(clean)) {
      completedOrStudyingCourses.push(clean);
    } else if (placedCoursesMap.has(clean)) {
      alreadyPlacedMinorCourses.push(clean);
    } else {
      remainingCourses.push(clean);
    }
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

    // Filter out past and current terms (STRICT REQUIREMENT: must be > currentRefOrder)
    // Forbidden to assign new minor courses or overload into CurrentTerm or past terms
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
  const currentRealCompleted = new Set<string>([
    ...Array.from(profile.completedUnits),
    ...Array.from(profile.studyingUnits),
  ]);
  const currentRealCPS = profile.totalEarnedCPS;
  const currentStudyingCPS = profile.totalStudyingCPS;
  const studentMajorSheetCode = mapMajorToSheet(student.course_intake, student.major_intake, student.curriculum).sheetCode;
  const studentCtx = { student, sheetCode: studentMajorSheetCode };

  const assignedSlots = new Map<string, MinorSlotAssignment>();
  const placedMinorCourses = new Map<string, number>();

  for (const clean of alreadyPlacedMinorCourses) {
    const placed = placedCoursesMap.get(clean)!;
    const catalogInfo = courseCatalog.get(clean);
    const req = getCourseRequisite(clean, courseCatalog);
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

  // If all minor courses are already completed, in-flight, or materialized on matrix
  if (needSlots === 0) {
    return {
      success: true,
      minorCode,
      minorName: minor.name,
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
          ? `Sinh viên đã hoàn thành hoặc đang học toàn bộ ${minor.courses.length} môn thuộc minor ${minor.name}. Không cần chiếm thêm slot tự chọn.`
          : `Toàn bộ ${minor.courses.length} môn thuộc minor ${minor.name} đã được xếp trên lộ trình.`,
      ],
    };
  }

  // 3. Chronological Simulation across all strictly future terms (> currentRefOrder)
  // Include ALL future terms where termOrder > currentRefOrder (even if no elective slots initially)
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
    const units = new Set<string>(currentRealCompleted);

    // 1. Core/major courses from roadmap terms that occur BEFORE targetTermOrder
    for (const term of effectiveTerms) {
      const tOrder = parseSemToOrder(term.termName)?.order ?? 0;
      if (tOrder < targetTermOrder) {
        for (const rawCode of term.courses) {
          const clean = rawCode.trim().toUpperCase();
          if (clean.toLowerCase() !== 'elective' && !clean.startsWith('GC') && !clean.startsWith('VOV')) {
            units.add(clean);
          }
        }
      }
    }

    // 2. Minor courses placed in terms BEFORE targetTermOrder
    for (const [cCode, placedOrder] of placedMinorCourses.entries()) {
      if (placedOrder < targetTermOrder) {
        units.add(cCode.toUpperCase());
      }
    }

    // 3. Compute projected CPS from units
    let cps = 0;
    for (const u of units) {
      if (['MDA20021', 'BUS20015', 'ICT20016'].includes(u)) {
        cps += 25;
      } else {
        cps += (courseCatalog.get(u)?.cps || 12.5);
      }
    }

    return { projectedUnits: units, projectedCPS: cps };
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
      if (tIdx === overloadTermIdx) continue; // Rule: Không xóa ô trong chính kỳ vừa Accept Overload

      const term = effectiveTerms[tIdx];
      const termOrder = parseSemToOrder(term.termName)?.order ?? tIdx;
      const termSlots = candidateSlotsByTerm.get(tIdx) || [];

      // Find slots that are still free (not assigned to minor, not already rebalanced)
      const remainingFreeSlots = termSlots.filter(
        (s) => !assignedSlots.has(s.slotKey) && !rebalancedSlotKeys.has(s.slotKey)
      );

      if (remainingFreeSlots.length > 0) {
        // Pick the last free slot in this term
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
      return false; // No free elective slot available across other terms
    }

    // Sort priority:
    // 1. Highest course count first (kỳ có tổng số môn/ô học nhiều hơn trước)
    // 2. Later term in sequence first (xa hơn về cuối chương trình)
    // 3. Stable termIndex descending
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

    // Decrement effective course count for that chosen term
    currentCourseCounts.set(chosen.termIndex, (currentCourseCounts.get(chosen.termIndex) ?? 1) - 1);
    return true;
  };

  // Chronological term evaluation
  for (const tIdx of sortedTermIndices) {
    if (unassigned.length === 0) break;

    const term = effectiveTerms[tIdx];
    const newlyAssignedInThisTerm: string[] = [];

    // Rule Cột K: Mốc cắt intake block theo đúng thứ tự kỳ K của cột đang xét
    const termKOrder = parseSemToOrder(term.termName)?.order ?? (2026 * 12 + 9);

    // Compute projectedCompleted & projectedCPS at the start of term K
    const { projectedUnits, projectedCPS } = getProjectedStateAtTerm(termKOrder);

    // STEP A: Process any accepted overloads for this term
    for (const [courseCode, overloadTermIdx] of acceptedOverloadsMap.entries()) {
      if (overloadTermIdx === tIdx && unassigned.includes(courseCode)) {
        // Overload requires prerequisites satisfied at this term using projected state
        const req = getCourseRequisite(courseCode, courseCatalog);
        const evalResult = evaluatePrerequisites(
          courseCode,
          req,
          projectedUnits,
          new Set(),
          new Set(),
          projectedCPS,
          courseCatalog,
          0,
          studentCtx
        );

        // Verify course is offered in this term according to Column K cutoff
        const isOffered = isCourseOfferedInTerm(
          courseCode,
          term.termName,
          sequenceSheets,
          termKOrder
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
          newlyAssignedInThisTerm.push(courseCode);
          placedMinorCourses.set(courseCode, termKOrder);

          // Increment course count for this overload term
          currentCourseCounts.set(tIdx, (currentCourseCounts.get(tIdx) ?? term.courses.length) + 1);

          // Slot rebalancing: eliminate 1 free elective slot from another term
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
      // Rule 1: Course must be offered in this term according to Column K cutoff (Intake <= Column K)
      const isOffered = isCourseOfferedInTerm(
        cCode,
        term.termName,
        sequenceSheets,
        termKOrder
      );
      if (!isOffered) continue;

      // Rule 2: Meets prerequisites with timeline projected completed units & projected CPS
      const req = getCourseRequisite(cCode, courseCatalog);
      const evalResult = evaluatePrerequisites(
        cCode,
        req,
        projectedUnits,
        new Set(),
        new Set(),
        projectedCPS,
        courseCatalog,
        0,
        studentCtx
      );

      if (evalResult.isEligible) {
        eligibleInThisTerm.push(cCode);
      }
    }

    // Sort eligible courses per Rule E:
    // 1. Foundational courses / dependencies first
    // 2. Lower CPS threshold first
    // 3. Fewer remaining offering terms first
    // 4. Stable sort
    eligibleInThisTerm.sort((a, b) => {
      const reqB = getCourseRequisite(b, courseCatalog);
      const reqA = getCourseRequisite(a, courseCatalog);
      const bDependsOnA = reqB.includes(a);
      const aDependsOnB = reqA.includes(b);
      if (bDependsOnA && !aDependsOnB) return -1;
      if (aDependsOnB && !bDependsOnA) return 1;

      // Parse CPS requirement if any
      const matchCpsA = reqA.match(/(\d+(?:\.\d+)?)\s*cps/i);
      const matchCpsB = reqB.match(/(\d+(?:\.\d+)?)\s*cps/i);
      const cpsA = matchCpsA ? parseFloat(matchCpsA[1]) : 0;
      const cpsB = matchCpsB ? parseFloat(matchCpsB[1]) : 0;
      if (cpsA !== cpsB) return cpsA - cpsB;

      return a.localeCompare(b);
    });

    // Available free elective slots in this term (excluding rebalanced slots and already assigned slots)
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

      const req = getCourseRequisite(courseToAssign, courseCatalog);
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

      newlyAssignedInThisTerm.push(courseToAssign);
      placedMinorCourses.set(courseToAssign, termKOrder);
      unassigned = unassigned.filter((c) => c !== courseToAssign);
    }

    // STEP C: Any remaining eligible courses that could NOT get a free slot in this term
    // Check if they can be scheduled in a subsequent term:
    for (const cCode of eligibleInThisTerm) {
      // Check if this course has any future term with available free elective slots where it is offered
      let hasLaterOpportunity = false;
      for (const laterTIdx of sortedTermIndices) {
        const laterTerm = effectiveTerms[laterTIdx];
        const laterTermOrder = parseSemToOrder(laterTerm.termName)?.order ?? 0;
        if (laterTermOrder <= termKOrder) continue;

        const isOfferedLater = isCourseOfferedInTerm(
          cCode,
          laterTerm.termName,
          sequenceSheets,
          laterTermOrder
        );
        const laterSlots = (candidateSlotsByTerm.get(laterTIdx) || []).filter(
          (s) => !rebalancedSlotKeys.has(s.slotKey) && !assignedSlots.has(s.slotKey)
        );

        if (isOfferedLater && laterSlots.length > 0) {
          hasLaterOpportunity = true;
          break;
        }
      }

      // If no future term can offer this course with an available slot:
      // It MUST become an overload candidate for this term K!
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

        // For forward simulation chaining: assume this overload candidate completes
        // in this term so subsequent terms can evaluate dependent courses
        newlyAssignedInThisTerm.push(cCode);
        placedMinorCourses.set(cCode, termKOrder);
        unassigned = unassigned.filter((c) => c !== cCode);
      }
    }
  }

  // 4. Final Evaluation & Detailed Diagnostics
  const totalAssigned = assignedSlots.size + overloadAssignedSlots.size;
  const expectedAssigned = remainingCourses.length + alreadyPlacedMinorCourses.length;
  // All-or-Nothing: Success ONLY when all remaining courses have confirmed places (normal slot or accepted overload)
  // and NO overload candidates are left unconfirmed.
  const isCompleteSuccess = unassigned.length === 0 && overloadCandidates.length === 0 && totalAssigned === expectedAssigned;

  const failureDetails: string[] = [];

  // Add overload candidates details
  for (const oc of overloadCandidates) {
    failureDetails.push(
      `Môn ${oc.courseCode} được tổ chức ở kỳ ${oc.termName} nhưng các slot tự chọn ở kỳ này đã bị chiếm hoặc không đủ slot.`
    );
  }

  // Add details for unassigned courses that are not overload candidates
  for (const cCode of unassigned) {
    if (overloadCandidates.some((oc) => oc.courseCode === cCode)) {
      continue;
    }

    const req = getCourseRequisite(cCode, courseCatalog);

    // Check offering terms across all strictly future terms (> currentRefOrder)
    const offeringTerms: string[] = [];
    let maxProjectedCPS = currentRealCPS;
    let maxProjectedTermName = currentRefTerm;

    for (const tIdx of sortedTermIndices) {
      const t = effectiveTerms[tIdx];
      const columnTermOrder = parseSemToOrder(t.termName)?.order ?? (2026 * 12 + 9);
      const isOffered = isCourseOfferedInTerm(cCode, t.termName, sequenceSheets, columnTermOrder);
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
      // Diagnostic per Rule D:
      // INB30020: cần 150 cps — không có kỳ sau CurrentTerm vừa mở môn vừa projected CPS đủ (max projected đạt … tại kỳ …)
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
        studentCtx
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
    let msg = `Gán thành công toàn bộ ${totalAssigned} môn của ${minor.name} vào lộ trình.`;
    if (overloadAssignedSlots.size > 0) {
      msg += ` (Gồm ${assignedSlots.size} môn theo slot tự chọn và ${overloadAssignedSlots.size} môn học vượt tải).`;
    }
    successDetails.push(msg);
  }

  return {
    success: isCompleteSuccess,
    minorCode,
    minorName: minor.name,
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
