/**
 * Programme Map Engine & View
 * Swinburne Vietnam (Da Nang)
 * 
 * Derives intake x major cohort roadmap courses for a fixed target term
 * from sequence mapping sheets and Subj. List.
 */

import { Student, CourseInfo, SheetMapping } from '../types';
import { parseSemToOrder } from './failedCourses';
import { mapMajorToSheet, normalizeTermToIntakeCode, getStatusLabel } from './mappingRules';
import { isOjtCourse } from './ojtRules';
import { formatSemester } from './formatSemester';
import * as XLSX from 'xlsx';

export interface ProgrammeMapItem {
  cohortKey: string;      // e.g. 'May-25_AI', 'Sep-24_SD'
  intakeCode: string;     // e.g. 'May-25'
  intakeLabel: string;    // e.g. 'May 2025'
  sheetCode: string;      // e.g. 'CS-AI'
  majorShort: string;     // e.g. 'AI', 'SD', 'SM', 'PR', 'BA', 'MKT', 'IB'
  majorFullName: string;  // e.g. 'Artificial Intelligence'
  courseName: string;     // e.g. 'Bachelor of Computer Science'
  no: number;
  unitCode: string;       // e.g. 'COS40006' or 'Elective'
  unitName: string;       // e.g. 'Computing Technology Project B'
  requisites: string;     // e.g. '(P) COS40005'
  type: 'Core' | 'Major' | 'Elective' | 'OJT' | string;
  cps: number;
}

export interface ProgrammeMapCohort {
  cohortKey: string;      // e.g. 'May-24_AI'
  sheetCode: string;      // e.g. 'CS-AI'
  intakeCode: string;     // e.g. 'May-24'
  majorShort: string;     // e.g. 'AI'
  majorFullName: string;  // e.g. 'Artificial Intelligence'
  items: ProgrammeMapItem[];
}

export interface ProgrammeMapSection {
  courseTitle: string;    // e.g. 'Bachelor of Computer Science (CS)'
  courseShort: string;    // e.g. 'CS'
  cohorts: ProgrammeMapCohort[];
}

export function getCohortLookupKey(sheetCode: string, intakeCode: string): string {
  return `${sheetCode.trim().toUpperCase()}::${intakeCode.trim().toLowerCase()}`;
}

/**
 * Normalizes intake raw string (e.g. 'Intake May-25' or 'May-25') to short key and label
 */
export function normalizeIntakeKey(rawIntake: string): { intakeCode: string; intakeLabel: string } {
  const clean = rawIntake.replace(/^Intake\s+/i, '').trim();
  const parsed = parseSemToOrder(clean);
  if (parsed) {
    return {
      intakeCode: parsed.intakeCode,
      intakeLabel: parsed.label,
    };
  }
  return {
    intakeCode: clean,
    intakeLabel: clean,
  };
}

/**
 * Maps sheetCode to course section and major short name
 */
export function getSheetCourseInfo(sheetCode: string): { courseTitle: string; courseShort: string; majorShort: string; majorFullName: string } {
  switch (sheetCode) {
    case 'CS-AI':
      return { courseTitle: 'Bachelor of Computer Science (CS)', courseShort: 'CS', majorShort: 'AI', majorFullName: 'Artificial Intelligence' };
    case 'CS-SD':
      return { courseTitle: 'Bachelor of Computer Science (CS)', courseShort: 'CS', majorShort: 'SD', majorFullName: 'Software Development' };
    case 'MCMN-SM':
      return { courseTitle: 'Bachelor of Media and Communication (BA-MCMN)', courseShort: 'MCMN', majorShort: 'SM', majorFullName: 'Social Media' };
    case 'MCMN-PR':
      return { courseTitle: 'Bachelor of Media and Communication (BA-MCMN)', courseShort: 'MCMN', majorShort: 'PR', majorFullName: 'Public Relations' };
    case 'BUS-BA':
      return { courseTitle: 'Bachelor of Business (BA-BUS)', courseShort: 'BUS', majorShort: 'BA', majorFullName: 'Business Analytics / Administration' };
    case 'BUS-MKT':
      return { courseTitle: 'Bachelor of Business (BA-BUS)', courseShort: 'BUS', majorShort: 'MKT', majorFullName: 'Marketing' };
    case 'BUS-IB':
      return { courseTitle: 'Bachelor of Business (BA-BUS)', courseShort: 'BUS', majorShort: 'IB', majorFullName: 'International Business' };
    default:
      return { courseTitle: 'Other Courses', courseShort: 'Other', majorShort: sheetCode, majorFullName: sheetCode };
  }
}

/**
 * Groups students into their corresponding (sheetCode, intakeCode) cohort
 * using the same operational status filtering and major mapping rules as Course Planning.
 */
export function buildCohortStudentMap(
  students: Student[],
  statusFilter?: Set<string>
): Map<string, Student[]> {
  const map = new Map<string, Student[]>();

  for (const student of students) {
    if (statusFilter && statusFilter.size > 0) {
      const stStatus = String(student.status || '').trim().toUpperCase();
      if (!statusFilter.has(stStatus)) {
        const matchesAny = Array.from(statusFilter).some((filterItem) => {
          const itemUpper = filterItem.toUpperCase();
          if (stStatus.includes(itemUpper)) return true;
          if (
            itemUpper === 'SUT COMPLETED AND WAITING FOR GRADUATION' &&
            (stStatus.includes('WAITING FOR CONDITIONS') || stStatus.includes('WAITING FOR GRADUATION'))
          ) {
            return true;
          }
          return false;
        });
        if (!matchesAny) continue;
      }
    }

    const mapped = mapMajorToSheet(
      student.course_intake,
      student.major_intake,
      student.curriculum
    );
    if (!mapped.sheetCode) continue;

    const intakeCode =
      normalizeTermToIntakeCode(student.intake_course) ||
      normalizeTermToIntakeCode(student.intake);
    if (!intakeCode) continue;

    const key = getCohortLookupKey(mapped.sheetCode, intakeCode);
    const list = map.get(key);
    if (list) {
      list.push(student);
    } else {
      map.set(key, [student]);
    }
  }

  for (const list of map.values()) {
    list.sort((a, b) => (a.student_code || '').localeCompare(b.student_code || ''));
  }

  return map;
}

/**
 * Generates structured Programme Map sections for a given target term (e.g. 'Jan-27')
 * filtered by maxIntakeOrder (typically the target planning term / Kỳ tổ chức, e.g. Jan-27).
 */
export function generateProgrammeMap(
  sequenceSheets: Map<string, SheetMapping>,
  courseCatalog: Map<string, CourseInfo>,
  targetTermCode: string, // e.g. 'Jan-27'
  maxIntakeOrder: number // e.g. order of Jan-27 (Kỳ tổ chức / latest + 1)
): ProgrammeMapSection[] {
  const targetParsed = parseSemToOrder(targetTermCode);
  const targetDateCode = targetParsed ? targetParsed.intakeCode : targetTermCode;

  // Map to group items by courseTitle -> cohortKey -> items
  const courseMap = new Map<string, Map<string, ProgrammeMapItem[]>>();

  for (const [sheetCode, sheet] of sequenceSheets.entries()) {
    const info = getSheetCourseInfo(sheetCode);
    if (!courseMap.has(info.courseTitle)) {
      courseMap.set(info.courseTitle, new Map());
    }
    const cohortMap = courseMap.get(info.courseTitle)!;

    for (const [intakeRaw, block] of Object.entries(sheet.intakes)) {
      const blockOrder = parseSemToOrder(intakeRaw)?.order ?? 0;
      if (blockOrder > maxIntakeOrder) {
        continue; // Skip intake blocks starting after the target planning term
      }

      const { intakeCode, intakeLabel } = normalizeIntakeKey(intakeRaw);
      // Keep hyphen between month and year, e.g. May-24_AI, May-24_SD
      const cohortKey = `${intakeCode}_${info.majorShort}`;

      // Find courses scheduled in target term for this intake block
      let termCourses: string[] = [];
      for (const termSeq of block.terms) {
        const termParsed = parseSemToOrder(termSeq.termName);
        const termCode = termParsed ? termParsed.intakeCode : termSeq.termName;

        if (termCode.toLowerCase() === targetDateCode.toLowerCase()) {
          termCourses = termSeq.courses.map((c) => c.trim()).filter(Boolean);
          break;
        }
      }

      if (termCourses.length === 0) continue;

      if (!cohortMap.has(cohortKey)) {
        cohortMap.set(cohortKey, []);
      }
      const itemList = cohortMap.get(cohortKey)!;

      termCourses.forEach((rawCode) => {
        const isElective = rawCode.toUpperCase() === 'ELECTIVE';
        const cleanCode = isElective ? 'Elective' : rawCode.toUpperCase();
        const catInfo = courseCatalog.get(cleanCode);

        let type: 'Core' | 'Major' | 'Elective' | 'OJT' = 'Major';
        if (isElective) {
          type = 'Elective';
        } else if (isOjtCourse(cleanCode)) {
          type = 'OJT';
        } else if (catInfo?.type?.toLowerCase().includes('core') || catInfo?.faculty === 'Added') {
          type = 'Core';
        } else {
          type = 'Major';
        }

        const unitName = isElective
          ? 'Elective Unit (Choose from program map or eligible unit)'
          : (catInfo?.name || cleanCode);

        const rawReq = catInfo?.requisites;
        const cleanReq = String(rawReq || '').trim();
        const requisites = (!cleanReq || cleanReq.toUpperCase() === 'NONE') ? '—' : cleanReq;

        const cps = catInfo?.cps || (isOjtCourse(cleanCode) ? 25 : 12.5);

        itemList.push({
          cohortKey,
          intakeCode,
          intakeLabel,
          sheetCode,
          majorShort: info.majorShort,
          majorFullName: info.majorFullName,
          courseName: info.courseTitle,
          no: itemList.length + 1,
          unitCode: cleanCode,
          unitName,
          requisites,
          type,
          cps,
        });
      });
    }
  }

  // Convert map to structured sections
  const sections: ProgrammeMapSection[] = [];

  const courseOrder = ['Bachelor of Computer Science (CS)', 'Bachelor of Business (BA-BUS)', 'Bachelor of Media and Communication (BA-MCMN)'];
  const sortedCourseTitles = Array.from(courseMap.keys()).sort((a, b) => {
    const idxA = courseOrder.indexOf(a);
    const idxB = courseOrder.indexOf(b);
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
    return a.localeCompare(b);
  });

  for (const courseTitle of sortedCourseTitles) {
    const cohortMap = courseMap.get(courseTitle)!;
    const cohorts: ProgrammeMapCohort[] = [];

    // Sort cohorts chronologically by intake chronological order
    const sortedCohorts = Array.from(cohortMap.entries()).sort((a, b) => {
      // a[0] is like May-25_AI
      const intakeA = a[0].split('_')[0];
      const intakeB = b[0].split('_')[0];
      return (parseSemToOrder(intakeA)?.order ?? 0) - (parseSemToOrder(intakeB)?.order ?? 0);
    });

    for (const [cohortKey, items] of sortedCohorts) {
      if (items.length === 0) continue;
      const first = items[0];
      cohorts.push({
        cohortKey,
        sheetCode: first.sheetCode,
        intakeCode: first.intakeCode,
        majorShort: first.majorShort,
        majorFullName: first.majorFullName,
        items,
      });
    }

    if (cohorts.length > 0) {
      sections.push({
        courseTitle,
        courseShort: getSheetCourseInfo(cohorts[0].sheetCode).courseShort,
        cohorts,
      });
    }
  }

  return sections;
}

export interface ExportProgrammeMapOptions {
  cohortStudentsMap?: Map<string, Student[]>;
  onlyWithStudents?: boolean;
  latestDbIntakeOrder?: number;
}

/**
 * Returns true if a cohort has enrolled students OR represents an upcoming intake
 * beyond the latest intake currently in the database (e.g. latest + 1 / Kỳ tổ chức).
 */
export function isCohortIncludedWithStudents(
  cohort: ProgrammeMapCohort,
  cohortStudentsMap?: Map<string, Student[]>,
  latestDbIntakeOrder?: number
): boolean {
  const count = cohortStudentsMap?.get(getCohortLookupKey(cohort.sheetCode, cohort.intakeCode))?.length ?? 0;
  if (count > 0) return true;

  if (typeof latestDbIntakeOrder === 'number' && latestDbIntakeOrder > 0) {
    const cohortOrder = parseSemToOrder(cohort.intakeCode)?.order ?? 0;
    if (cohortOrder > latestDbIntakeOrder) {
      return true;
    }
  }

  return false;
}

/**
 * Exports Programme Map sections to an Excel file (.xlsx)
 * Supports exporting either the full map or only cohorts that have students.
 */
export function exportProgrammeMapToExcel(
  sections: ProgrammeMapSection[],
  termLabel: string,
  options: ExportProgrammeMapOptions = {}
): void {
  const { cohortStudentsMap, onlyWithStudents = false, latestDbIntakeOrder } = options;
  const rows: any[] = [];
  const studentRows: any[] = [];

  for (const sec of sections) {
    for (const cohort of sec.cohorts) {
      const studentsInCohort = cohortStudentsMap?.get(getCohortLookupKey(cohort.sheetCode, cohort.intakeCode)) || [];
      if (onlyWithStudents && !isCohortIncludedWithStudents(cohort, cohortStudentsMap, latestDbIntakeOrder)) {
        continue;
      }

      for (const item of cohort.items) {
        rows.push({
          'Course': sec.courseTitle,
          'Cohort Key': cohort.cohortKey,
          'Intake': formatSemester(cohort.intakeCode) || cohort.intakeCode,
          'Major': cohort.majorFullName,
          'Students': studentsInCohort.length,
          'No.': item.no,
          'Unit Code': item.unitCode,
          'Unit Name': item.unitName,
          'Type': item.type,
          'CPS': item.cps,
          'Requisites': item.requisites,
        });
      }

      studentsInCohort.forEach((stu, idx) => {
        studentRows.push({
          'Cohort Key': cohort.cohortKey,
          'Course': sec.courseTitle,
          'Intake': formatSemester(cohort.intakeCode) || cohort.intakeCode,
          'Major': cohort.majorFullName,
          'No.': idx + 1,
          'Student ID': stu.student_code,
          'Full Name': stu.full_name,
          'Login': stu.student_login,
          'Status': getStatusLabel(stu.status),
          'Intake Course': formatSemester(stu.intake_course || stu.intake) || '',
          'Earned CPS': stu.total_credit_complete ?? '',
        });
      });
    }
  }

  const workbook = XLSX.utils.book_new();
  const worksheet = XLSX.utils.json_to_sheet(
    rows.length > 0
      ? rows
      : [{ 'Notice': 'No cohorts matched the selected export criteria.' }]
  );
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Programme Map');

  worksheet['!cols'] = [
    { wch: 35 }, // Course
    { wch: 15 }, // Cohort Key
    { wch: 12 }, // Intake
    { wch: 30 }, // Major
    { wch: 10 }, // Students
    { wch: 6 },  // No.
    { wch: 15 }, // Unit Code
    { wch: 45 }, // Unit Name
    { wch: 12 }, // Type
    { wch: 8 },  // CPS
    { wch: 35 }, // Requisites
  ];

  if (studentRows.length > 0) {
    const studentSheet = XLSX.utils.json_to_sheet(studentRows);
    studentSheet['!cols'] = [
      { wch: 15 }, // Cohort Key
      { wch: 35 }, // Course
      { wch: 12 }, // Intake
      { wch: 30 }, // Major
      { wch: 6 },  // No.
      { wch: 14 }, // Student ID
      { wch: 28 }, // Full Name
      { wch: 22 }, // Login
      { wch: 22 }, // Status
      { wch: 15 }, // Intake Course
      { wch: 12 }, // Earned CPS
    ];
    XLSX.utils.book_append_sheet(workbook, studentSheet, 'Cohort Students');
  }

  const safeTerm = (formatSemester(termLabel) || termLabel).replace(/[^a-zA-Z0-9_-]/g, '_');
  const suffix = onlyWithStudents ? '_With_Students' : '_Full';
  XLSX.writeFile(workbook, `Programme_Map_${safeTerm}${suffix}.xlsx`);
}

/**
 * Exports the student list for a single cohort in Programme Map
 */
export function exportCohortStudentsToExcel(
  cohort: ProgrammeMapCohort,
  courseTitle: string,
  termLabel: string,
  students: Student[]
): void {
  const rows = students.map((stu, idx) => ({
    'No.': idx + 1,
    'Cohort': cohort.cohortKey,
    'Course': courseTitle,
    'Major': cohort.majorFullName,
    'Intake': formatSemester(cohort.intakeCode) || cohort.intakeCode,
    'Student ID': stu.student_code,
    'Full Name': stu.full_name,
    'Login': stu.student_login,
    'Status': getStatusLabel(stu.status),
    'Course Intake': stu.course_intake,
    'Major Intake': stu.major_intake,
    'Earned CPS': stu.total_credit_complete ?? '',
  }));

  const worksheet = XLSX.utils.json_to_sheet(
    rows.length > 0 ? rows : [{ 'Notice': `No students found in ${cohort.cohortKey}` }]
  );
  worksheet['!cols'] = [
    { wch: 6 },
    { wch: 14 },
    { wch: 34 },
    { wch: 28 },
    { wch: 12 },
    { wch: 14 },
    { wch: 28 },
    { wch: 22 },
    { wch: 22 },
    { wch: 30 },
    { wch: 24 },
    { wch: 12 },
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, cohort.cohortKey.slice(0, 31));
  const safeTerm = (formatSemester(termLabel) || termLabel).replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeCohort = cohort.cohortKey.replace(/[^a-zA-Z0-9_-]/g, '_');
  XLSX.writeFile(workbook, `Cohort_${safeCohort}_${safeTerm}_Students.xlsx`);
}


