/**
 * Elective Course Recommendation Engine
 * Swinburne Vietnam (Da Nang) Academic Affairs
 * 
 * Recommends eligible elective courses for a specific semester slot on the 9-term matrix:
 * 1. Matches the specific term of the clicked slot (e.g. Fall2026 / 2026-09-01)
 * 2. Scans courses planned for that term based on the established Intake_latest rule (blocks <= Intake_latest)
 * 3. Includes all eligible courses outside the sequence pathway (user Added courses, minor courses, off-sequence catalog courses)
 * 4. Filters out completed courses (Pass/Transfer/Exempt)
 * 5. Filters out student's own mandatory core/major courses
 * 6. Evaluates prerequisite eligibility in real time (Studying counts as Pass)
 * 7. Allows cross-major courses (CS-AI can take CS-SD, BUS, MCMN courses as electives)
 */

import {
  Student,
  StudentTranscriptProfile,
  CourseInfo,
  SheetMapping,
  EligibilityEvaluation,
  RecognizedMinorDefinition,
} from '../types';
import {
  detectLatestIntake,
  getPlannedCoursesForTerm,
  deduceFaculty,
} from './coursePlanning';
import { evaluatePrerequisites } from './prerequisiteEngine';
import { parseSemToOrder } from './failedCourses';
import { OJT_CODE_SET, getFacultyFromSheetCode } from './ojtRules';
import { mapMajorToSheet } from './mappingRules';
import { getRuntimeMinorsCatalog, getMinorSlotsForStudent } from './minorRules';

export interface ElectiveRecommendationItem {
  code: string;
  name: string;
  cps: number;
  faculty: string;
  sourceSheet: string;
  requisites: string;
  isEligible: boolean;
  statusNote: string;
  isSameFaculty: boolean;
  isStudying: boolean;
  evaluation: EligibilityEvaluation;
  isOnSequence: boolean;
  isOffSequence: boolean;
  isAdded: boolean;
  sourceType: 'sequence' | 'off_sequence' | 'minor' | 'catalog';
}

export interface ElectiveRecommendationResult {
  termLabel: string;
  termDateCode: string;
  intakeLatestUsed: string;
  totalPlannedForTerm: number;
  items: ElectiveRecommendationItem[];
}

/**
 * Gathers all fixed mandatory core/major course codes for a student from their sequence sheet
 */
export function getStudentMandatoryCourses(
  sheetMapping?: SheetMapping | null,
  intakeCode?: string | null
): Set<string> {
  const mandatory = new Set<string>();
  if (!sheetMapping) return mandatory;

  let block = intakeCode && sheetMapping.intakes[intakeCode] ? sheetMapping.intakes[intakeCode] : null;
  if (!block) {
    const keys = Object.keys(sheetMapping.intakes);
    if (keys.length > 0) {
      block = sheetMapping.intakes[keys[0]];
    }
  }

  if (block) {
    block.terms.forEach((t) => {
      t.courses.forEach((c) => {
        const clean = c.trim().toUpperCase();
        if (clean && clean !== 'ELECTIVE' && !clean.includes('SUBJECT') && clean.length >= 4) {
          mandatory.add(clean);
        }
      });
    });
  }

  return mandatory;
}

/**
 * Generates eligible elective recommendations for a student in a specific term,
 * including both mapped sequence courses and off-sequence / user Added / minor courses.
 */
export function getEligibleElectivesForStudentAndTerm(
  student: Student,
  profile: StudentTranscriptProfile,
  slotSemester: string | undefined | null,
  sequenceSheets: Map<string, SheetMapping>,
  courseCatalog: Map<string, CourseInfo>,
  students: Student[],
  sheetCode?: string | null,
  options: {
    allowCrossMajor?: boolean;
    searchQuery?: string;
    minorsCatalog?: RecognizedMinorDefinition[];
  } = {}
): ElectiveRecommendationResult {
  const allowCrossMajor = options.allowCrossMajor !== false;
  const query = (options.searchQuery || '').trim().toLowerCase();

  // 1. Parse target term of the clicked slot (Column K)
  const parsedTerm = parseSemToOrder(slotSemester || 'Fall2026');
  const termLabel = parsedTerm?.label || 'Fall2026';
  const termDateCode = parsedTerm?.intakeCode || 'Sep-26';

  // 2. Rule Cột K: Mốc cắt intake block <= thứ tự kỳ cột K đang xét (order của K)
  const detected = detectLatestIntake(students);
  const columnKOrder = parsedTerm && parsedTerm.order > 0 ? parsedTerm.order : detected.order;
  const columnKIntakeCode = parsedTerm ? parsedTerm.intakeCode : detected.code;

  // 3. Planned courses for that term across sequence sheets (intake blocks <= columnKOrder)
  const plannedColumns = getPlannedCoursesForTerm(
    sequenceSheets,
    termDateCode,
    columnKOrder,
    courseCatalog
  );
  const plannedMap = new Map<string, (typeof plannedColumns)[0]>();
  for (const col of plannedColumns) {
    plannedMap.set(col.code.toUpperCase(), col);
  }

  // 4. Student's own mandatory courses
  const effectiveSheetCode =
    sheetCode || mapMajorToSheet(student.course_intake, student.major_intake, student.curriculum).sheetCode;

  const studentCtx = {
    student,
    sheetCode: effectiveSheetCode,
  };

  const studentSheet = effectiveSheetCode ? sequenceSheets.get(effectiveSheetCode) || null : null;
  const studentIntakeCode = student.intake_course || student.intake || null;
  const studentMandatoryCourses = getStudentMandatoryCourses(studentSheet, studentIntakeCode);
  const studentFaculty = getFacultyFromSheetCode(effectiveSheetCode);

  // Map of recognized minor courses applicable for this student's BUS vs Non-BUS path
  const effectiveMinors =
    options.minorsCatalog && options.minorsCatalog.length > 0
      ? options.minorsCatalog
      : getRuntimeMinorsCatalog();
  const minorCourseMap = new Map<string, string>();
  const phasingOutMinorCodes = new Set<string>();
  const minorCodeUpperSet = new Set<string>();
  for (const minor of effectiveMinors) {
    minorCodeUpperSet.add(minor.code.toUpperCase());
    for (const r of minor.rows) {
      if (r.status.trim().toLowerCase() === 'phasing out') {
        phasingOutMinorCodes.add(r.unit_code.toUpperCase());
      }
    }
    const applicableSlots = getMinorSlotsForStudent(
      minor,
      student,
      effectiveSheetCode,
      studentMandatoryCourses
    );
    for (const slot of applicableSlots) {
      minorCourseMap.set(slot.primaryCode.toUpperCase(), minor.code);
    }
  }

  // 5. Evaluate and filter candidates across the entire runtime course catalog
  const items: ElectiveRecommendationItem[] = [];
  const processedCodes = new Set<string>();

  const processCandidate = (
    code: string,
    catInfo?: CourseInfo,
    colInfo?: (typeof plannedColumns)[0]
  ) => {
    const cleanCode = code.toUpperCase();
    if (!cleanCode || processedCodes.has(cleanCode)) return;
    processedCodes.add(cleanCode);

    // Exclusion 1: Already completed (Pass / Transfer / Exempt)
    if (profile.completedUnits.has(cleanCode)) {
      return;
    }

    // Exclusion 2: OJT 25 cps courses
    if (OJT_CODE_SET.has(cleanCode)) {
      return;
    }

    // Exclusion 3: Foundation / VOV / GC / placeholder codes
    if (
      cleanCode.startsWith('GC') ||
      cleanCode.startsWith('VOV') ||
      cleanCode.startsWith('ELECTIVE') ||
      cleanCode.startsWith('SUBJECT') ||
      cleanCode === 'OJT' ||
      catInfo?.type === 'GC' ||
      colInfo?.category === 'GC'
    ) {
      return;
    }

    // Exclusion 4: Mandatory course on student's own pathway
    if (studentMandatoryCourses.has(cleanCode)) {
      return;
    }

    const faculty = catInfo?.faculty || colInfo?.faculty || deduceFaculty(cleanCode);
    const isSameFaculty = faculty === studentFaculty;

    // Exclusion 6: Cross-major filter if user disabled cross-major
    if (!allowCrossMajor && !isSameFaculty) {
      return;
    }

    // Exclusion 7: Search query filter
    const name = catInfo?.name || colInfo?.name || cleanCode;
    if (query) {
      const matchCode = cleanCode.toLowerCase().includes(query);
      const matchName = name.toLowerCase().includes(query);
      const matchFac = faculty.toLowerCase().includes(query);
      if (!matchCode && !matchName && !matchFac) {
        return;
      }
    }

    // Check prerequisite eligibility (Studying counts as Pass)
    const requisites =
      catInfo?.requisites &&
      catInfo.requisites.trim() &&
      catInfo.requisites.trim().toUpperCase() !== '#N/A'
        ? catInfo.requisites.trim()
        : colInfo?.requisites || 'None';

    const prereqEval = evaluatePrerequisites(
      cleanCode,
      requisites,
      profile.completedUnits,
      profile.studyingUnits,
      profile.failedUnits,
      profile.totalEarnedCPS,
      courseCatalog,
      profile.totalStudyingCPS,
      studentCtx
    );

    // Rule: Must be eligible (YES)
    if (!prereqEval.isEligible) {
      return;
    }

    const isStudying = profile.studyingUnits.has(cleanCode);
    const hasStudyingPrereq = prereqEval.criteria.some(
      (c) =>
        c.isSatisfied &&
        (String(c.currentValue || '').includes('Studying') ||
          String(c.statusNote || '').includes('Studying'))
    );

    const isOnSequence = colInfo !== undefined;
    const isAdded = Boolean(catInfo?.isAdded);
    const minorCode = minorCourseMap.get(cleanCode);
    const isMinor = Boolean(minorCode) || minorCodeUpperSet.has(faculty.toUpperCase());
    const isOffSequence = !isOnSequence || isAdded || isMinor;

    // Do not suggest Phasing out minor units if they are not actively scheduled on sequence
    if (phasingOutMinorCodes.has(cleanCode) && !isOnSequence) {
      return;
    }

    let sourceType: 'sequence' | 'off_sequence' | 'minor' | 'catalog' = 'catalog';
    let sourceSheet = '';

    if (isAdded) {
      sourceType = 'off_sequence';
      sourceSheet = 'Môn Added (ngoài mapping)';
    } else if (isMinor) {
      sourceType = 'minor';
      sourceSheet = `${minorCode || faculty} (Minor)`;
    } else if (isOnSequence && colInfo) {
      sourceType = 'sequence';
      sourceSheet = Array.from(colInfo.sheetSources || []).join(', ') || faculty;
    } else {
      sourceType = 'off_sequence';
      sourceSheet = faculty ? `${faculty} (Ngoài lộ trình)` : 'Ngoài lộ trình';
    }

    let statusNote = 'Đủ điều kiện';
    if (isStudying) {
      statusNote = 'Đang học kỳ này';
    } else if (hasStudyingPrereq) {
      statusNote = 'Tiên quyết đang học (tính như Pass)';
    } else if (isAdded) {
      statusNote = isSameFaculty
        ? `Đủ điều kiện · Cùng khối ${faculty} (Added)`
        : `Đủ điều kiện · Liên ngành (${faculty}) (Added)`;
    } else if (isMinor) {
      statusNote = `Đủ điều kiện · Minor ${minorCode || faculty}`;
    } else if (isOnSequence) {
      statusNote = isSameFaculty ? `Cùng khối ${faculty}` : `Liên ngành (${faculty})`;
    } else {
      statusNote = isSameFaculty
        ? `Cùng khối ${faculty} · Ngoài lộ trình`
        : `Liên ngành (${faculty}) · Ngoài lộ trình`;
    }

    items.push({
      code: cleanCode,
      name,
      cps: catInfo?.cps || colInfo?.cps || 12.5,
      faculty,
      sourceSheet,
      requisites,
      isEligible: true,
      statusNote,
      isSameFaculty,
      isStudying,
      evaluation: prereqEval,
      isOnSequence,
      isOffSequence,
      isAdded,
      sourceType,
    });
  };

  // Phase A: Process planned courses from sequence mapping for this term
  for (const col of plannedColumns) {
    const cat = courseCatalog.get(col.code.toUpperCase());
    processCandidate(col.code, cat, col);
  }

  // Phase B: Process all other courses in runtime courseCatalog (Added, Minors, off-sequence)
  for (const [code, cat] of courseCatalog.entries()) {
    processCandidate(code, cat, plannedMap.get(code.toUpperCase()));
  }

  // Sort: Same faculty first, then on-sequence first, then alphabetical by course code
  items.sort((a, b) => {
    if (a.isSameFaculty !== b.isSameFaculty) {
      return a.isSameFaculty ? -1 : 1;
    }
    if (a.isOnSequence !== b.isOnSequence) {
      return a.isOnSequence ? -1 : 1;
    }
    return a.code.localeCompare(b.code);
  });

  return {
    termLabel,
    termDateCode,
    intakeLatestUsed: columnKIntakeCode,
    totalPlannedForTerm: plannedColumns.length,
    items,
  };
}

/**
 * Downloads a CSV file with BOM of recommended electives
 */
export function exportElectivesToCsv(
  items: ElectiveRecommendationItem[],
  termLabel: string,
  studentCode: string
): void {
  const headers = [
    'STT',
    'Mã môn',
    'Tên môn học',
    'Số tín chỉ (CPS)',
    'Khoa',
    'Phân loại lộ trình',
    'Nguồn lộ trình',
    'Điều kiện tiên quyết',
    'Đánh giá',
    'Ghi chú',
  ];

  const rows = items.map((item, idx) => {
    const classification = item.isAdded
      ? 'Môn Added'
      : item.isOffSequence
      ? 'Ngoài lộ trình'
      : 'Theo sequence';

    return [
      idx + 1,
      `"${item.code}"`,
      `"${item.name.replace(/"/g, '""')}"`,
      item.cps,
      `"${item.faculty}"`,
      `"${classification}"`,
      `"${item.sourceSheet.replace(/"/g, '""')}"`,
      `"${item.requisites.replace(/"/g, '""')}"`,
      'YES (Đủ điều kiện)',
      `"${item.statusNote}"`,
    ];
  });

  const csvContent =
    '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `Goi_Y_Elective_${termLabel}_${studentCode}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
