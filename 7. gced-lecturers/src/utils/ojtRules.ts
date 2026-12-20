/**
 * OJT (Work Integrated Learning) Academic Rules
 * Swinburne Vietnam (Da Nang)
 * 
 * Defines fixed OJT courses (25 CPS = 2 Electives 12.5 CPS) per faculty:
 * - CS (CS-AI, CS-SD): ICT20016 (25 cps)
 * - MCMN (MCMN-SM, MCMN-PR): MDA20021 (25 cps)
 * - BUS (BUS-BA, BUS-MKT, BUS-IB): BUS20015 (25 cps)
 */

import { StudentTranscriptProfile } from '../types';

export interface OjtFacultyConfig {
  faculty: 'CS' | 'MCMN' | 'BUS';
  code: string;
  name: string;
  cps: number;
  equivalentElectivesCount: number; // 2
  sheetCodes: string[];
}

export const OJT_CONFIG: Record<'CS' | 'MCMN' | 'BUS', OjtFacultyConfig> = {
  CS: {
    faculty: 'CS',
    code: 'ICT20016',
    name: 'Work Integrated Learning Placement (ICT)',
    cps: 25,
    equivalentElectivesCount: 2,
    sheetCodes: ['CS-AI', 'CS-SD'],
  },
  MCMN: {
    faculty: 'MCMN',
    code: 'MDA20021',
    name: 'Work Integrated Learning Placement (Media and Communication)',
    cps: 25,
    equivalentElectivesCount: 2,
    sheetCodes: ['MCMN-SM', 'MCMN-PR'],
  },
  BUS: {
    faculty: 'BUS',
    code: 'BUS20015',
    name: 'WIL Placement (Business)',
    cps: 25,
    equivalentElectivesCount: 2,
    sheetCodes: ['BUS-BA', 'BUS-MKT', 'BUS-IB'],
  },
};

export const OJT_CODE_SET = new Set<string>(['ICT20016', 'MDA20021', 'BUS20015']);

export function isOjtCourse(courseCode?: string | null): boolean {
  if (!courseCode) return false;
  return OJT_CODE_SET.has(courseCode.trim().toUpperCase());
}

export function getFacultyFromSheetCode(sheetCode?: string | null): 'CS' | 'MCMN' | 'BUS' {
  if (!sheetCode) return 'CS';
  const clean = sheetCode.toUpperCase();
  if (clean.startsWith('CS')) return 'CS';
  if (clean.startsWith('MCMN')) return 'MCMN';
  if (clean.startsWith('BUS')) return 'BUS';
  return 'CS';
}

export function getExpectedOjtConfig(sheetCode?: string | null): OjtFacultyConfig {
  const fac = getFacultyFromSheetCode(sheetCode);
  return OJT_CONFIG[fac] || OJT_CONFIG.CS;
}

export function getExpectedOjtCode(sheetCode?: string | null): string {
  return getExpectedOjtConfig(sheetCode).code;
}

/**
 * Evaluates whether a student has completed OJT or has enough passed electives to substitute OJT
 */
export function evaluateStudentOjtStatus(
  profile: StudentTranscriptProfile,
  sheetCode?: string | null,
  fixedCoursesInBlock?: Set<string>
): {
  hasPassedOjt: boolean;
  isStudyingOjt: boolean;
  ojtCodeUsed: string | null;
  expectedOjtCode: string;
  hasSubstituteElectives: boolean; // >= 2 passed electives outside mandatory courses
  passedElectivesCount: number;
  substituteElectivesNeeded: number;
} {
  const expectedOjtCode = getExpectedOjtCode(sheetCode);

  // Check if student passed any OJT course
  let hasPassedOjt = false;
  let ojtCodeUsed: string | null = null;
  for (const ojtCode of OJT_CODE_SET) {
    if (profile.completedUnits.has(ojtCode)) {
      hasPassedOjt = true;
      ojtCodeUsed = ojtCode;
      break;
    }
  }

  // Check if student is currently studying OJT
  let isStudyingOjt = false;
  if (!hasPassedOjt) {
    for (const ojtCode of OJT_CODE_SET) {
      if (profile.studyingUnits.has(ojtCode)) {
        isStudyingOjt = true;
        ojtCodeUsed = ojtCode;
        break;
      }
    }
  }

  // Count passed electives outside mandatory courses
  const fixedSet = fixedCoursesInBlock || new Set<string>();
  const passedElectiveCodes = new Set<string>();

  profile.completedUnits.forEach((code) => {
    const clean = code.toUpperCase();
    if (
      !OJT_CODE_SET.has(clean) &&
      !clean.startsWith('GC') &&
      !clean.startsWith('VOV') &&
      !fixedSet.has(clean)
    ) {
      passedElectiveCodes.add(clean);
    }
  });

  const passedElectivesCount = passedElectiveCodes.size;
  const hasSubstituteElectives = !hasPassedOjt && passedElectivesCount >= 2;
  const substituteElectivesNeeded = Math.max(0, 2 - passedElectivesCount);

  return {
    hasPassedOjt,
    isStudyingOjt,
    ojtCodeUsed: ojtCodeUsed || expectedOjtCode,
    expectedOjtCode,
    hasSubstituteElectives,
    passedElectivesCount,
    substituteElectivesNeeded,
  };
}
