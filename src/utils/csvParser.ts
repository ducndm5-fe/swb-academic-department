/**
 * CSV parsing engine using PapaParse with smart schema & shift detection
 */
import Papa from 'papaparse';
import {
  Student,
  TranscriptEntry,
  CourseInfo,
  SheetMapping,
  IntakeBlock,
  TermSequence,
} from '../types';
import { normalizeTermToIntakeCode } from './mappingRules';
import { isGCOrVOVCourse } from './studentProfile';
import { parseCourseLevel } from './courseLevel';

/**
 * Parses raw CSV string to rows array
 */
export function parseRawCSV(csvText: string): string[][] {
  const result = Papa.parse<string[]>(csvText, {
    skipEmptyLines: 'greedy',
    header: false,
  });
  return result.data || [];
}

/**
 * Parses Std. stt.csv into Student array
 */
export function parseStudentStatusCSV(csvText: string): Student[] {
  const rows = parseRawCSV(csvText);
  if (rows.length < 2) return [];

  const headers = rows[0].map((h) => h.trim().toLowerCase());
  const getCol = (row: string[], name: string): string => {
    const idx = headers.indexOf(name.toLowerCase());
    return idx >= 0 && idx < row.length ? row[idx].trim() : '';
  };

  const students: Student[] = [];

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    const studentCode = getCol(row, 'student_code');
    if (!studentCode) continue;

    const student: Student = {
      stt: getCol(row, 'stt'),
      student_login: getCol(row, 'student_login'),
      full_name: getCol(row, 'full_name'),
      student_code: studentCode,
      student_code_au: getCol(row, 'student_code_au'),
      gender: getCol(row, 'gender'),
      dob: getCol(row, 'dob'),
      personal_email: getCol(row, 'personal_email'),
      course_intake: getCol(row, 'course_intake'),
      major_intake: getCol(row, 'major_intake'),
      intake_gc: getCol(row, 'intake_gc'),
      intake: getCol(row, 'intake'),
      intake_course: getCol(row, 'intake_course'),
      status: getCol(row, 'status') || 'Unknown',
      total_credit: getCol(row, 'total_credit'),
      total_credit_complete: getCol(row, 'total_credit_complete'),
      scholarship: getCol(row, 'scholarship'),
      description: getCol(row, 'description'),
    };

    students.push(student);
  }

  return students;
}

/**
 * Enriches students with optional curriculum and address from Std. inf.csv
 */
export function enrichWithStudentInfo(
  students: Student[],
  csvText: string
): void {
  const rows = parseRawCSV(csvText);
  if (rows.length < 2) return;

  const headers = rows[0].map((h) => h.trim().toLowerCase());
  const getCol = (row: string[], name: string): string => {
    const idx = headers.indexOf(name.toLowerCase());
    return idx >= 0 && idx < row.length ? row[idx].trim() : '';
  };

  const infoMap = new Map<string, { curriculum?: string; address?: string; phone?: string; major?: string; email?: string; personalEmail?: string }>();

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    const code = getCol(row, 'student_code');
    if (code) {
      infoMap.set(code.toUpperCase(), {
        curriculum: getCol(row, 'curriculum'),
        address: getCol(row, 'address'),
        phone: getCol(row, 'phone_student'),
        major: getCol(row, 'major'),
        email: getCol(row, 'email'),
        personalEmail: getCol(row, 'personal_email'),
      });
    }
  }

  for (const s of students) {
    const info = infoMap.get(s.student_code.toUpperCase());
    if (info) {
      if (info.curriculum && !s.curriculum) s.curriculum = info.curriculum;
      if (info.address && !s.address) s.address = info.address;
      if (info.phone && !s.phone_student) s.phone_student = info.phone;
      if (!s.major_intake && info.major) s.major_intake = info.major;
      if (info.email && !s.email) s.email = info.email;
      if (info.personalEmail && !s.personal_email) s.personal_email = info.personalEmail;
    }
  }
}

/**
 * Parses Aca. trans.csv with auto-detection for shifted columns
 */
export function parseAcademicTranscriptCSV(csvText: string): TranscriptEntry[] {
  const rows = parseRawCSV(csvText);
  if (rows.length < 2) return [];

  const headers = rows[0].map((h) => h.trim().toLowerCase());
  const statusValues = new Set(['pass', 'studying', 'fail', 'transfer', '--']);

  // Detect column shift:
  // In standard export:
  // unit_code (col 8), unit_name (col 9), credit_points (col 10), mark (col 11), status (col 12), subject_semester (col 13)
  // In shifted export (where 'no' was empty and columns slid right):
  // col 8 is '1', col 9 is 'ACC10007', col 10 is 'Financial Info...', col 11 is '12.5', col 12 is '5.50', col 13 is 'Pass', col 14 is 'Spring2024'
  
  let isShifted = false;
  // Inspect first 10 data rows to confirm
  for (let i = 1; i < Math.min(rows.length, 12); i++) {
    const r = rows[i];
    if (r.length > 13) {
      const col13Val = r[13].trim().toLowerCase();
      if (statusValues.has(col13Val)) {
        isShifted = true;
        break;
      }
    }
  }

  const entries: TranscriptEntry[] = [];

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (r.length < 6) continue;

    const stdId = (r[4] || '').trim();
    if (!stdId || stdId.toLowerCase() === 'std_id_vn') continue;

    let unitCode = '';
    let unitName = '';
    let creditPoints = 0;
    let mark = '';
    let status = '--';
    let semester = '';
    const category = (r[6] || '').trim().toUpperCase();

    // Skip internal header artifact rows (e.g. VOV subheader in CSV)
    if (r[8] && (r[8].trim().toLowerCase() === 'unit code' || r[9]?.trim().toLowerCase() === 'unit name')) {
      continue;
    }

    if (isShifted) {
      // Shifted mapping:
      // r[9] = unit_code (e.g. ACC10007)
      // r[10] = unit_name
      // r[11] = credit_points (e.g. 12.5)
      // r[12] = mark
      // r[13] = status (Pass, Studying, Fail, Transfer, --)
      // r[14] = subject_semester
      unitCode = (r[9] || '').trim();
      unitName = (r[10] || '').trim();
      creditPoints = parseFloat(r[11]) || 0;
      mark = (r[12] || '').trim();
      status = (r[13] || '--').trim();
      semester = (r[14] || '').trim();
    } else {
      // Standard header matching
      const getVal = (name: string): string => {
        const idx = headers.indexOf(name);
        return idx >= 0 && idx < r.length ? r[idx].trim() : '';
      };

      unitCode = getVal('unit_code');
      unitName = getVal('unit_name');
      const isGcOrVov = isGCOrVOVCourse(unitCode, category, unitName);
      creditPoints = isGcOrVov ? 0 : (parseFloat(getVal('credit_points')) || 0);
      mark = getVal('mark');
      status = getVal('status') || '--';
      semester = getVal('subject_semester');
    }

    // Skip empty or invalid unit code
    if (!unitCode || unitCode === 'No.' || unitCode === 'Unit Code') continue;

    // Normalize status casing
    let normStatus = status;
    const sLower = status.toLowerCase();
    if (sLower === 'pass') normStatus = 'Pass';
    else if (sLower === 'studying') normStatus = 'Studying';
    else if (sLower === 'fail') normStatus = 'Fail';
    else if (sLower === 'transfer') normStatus = 'Transfer';
    else if (sLower === '--') normStatus = '--';

    entries.push({
      user: (r[3] || '').trim(),
      std_id_vn: stdId,
      name: (r[5] || '').trim(),
      category: category || 'CORE',
      unit_code: unitCode,
      unit_name: unitName,
      credit_points: creditPoints,
      mark: mark,
      status: normStatus,
      subject_semester: semester,
      no_of_enrollment: r[14] || '',
    });
  }

  return entries;
}

/**
 * Parses Subj. List.csv into CourseInfo catalog
 */
export function parseSubjectListCSV(csvText: string): Map<string, CourseInfo> {
  const rows = parseRawCSV(csvText);
  const catalog = new Map<string, CourseInfo>();
  if (rows.length < 2) return catalog;

  const headerRow = rows[0] || [];
  let levelIdx = -1;
  for (let i = 0; i < Math.min(headerRow.length, 8); i++) {
    if (String(headerRow[i] || '').trim().toLowerCase() === 'level') {
      levelIdx = i;
      break;
    }
  }

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (r.length < 5) continue;

    const faculty = (r[0] || '').trim();
    const code = (r[1] || '').trim().toUpperCase();
    const type = (r[2] || '').trim();
    const name = (r[3] || '').trim();
    const cps = parseFloat(r[4]) || 12.5;
    const requisites = (r[5] || '').trim();
    const level = parseCourseLevel(levelIdx >= 0 ? r[levelIdx] : undefined, code);

    if (code && code !== 'CODE') {
      catalog.set(code, {
        faculty,
        code,
        type,
        name,
        cps,
        requisites: requisites || 'None',
        level,
      });
    }
  }

  return catalog;
}

/**
 * Parses a sequence mapping CSV sheet (e.g. CS-AI.csv, BUS-IB.csv)
 */
export function parseSequenceSheetCSV(csvText: string, fallbackSheetName?: string): SheetMapping | null {
  const rows = parseRawCSV(csvText);
  if (rows.length < 2) return null;

  // Row 0 has sheetCode and column term headers
  const row0 = rows[0];
  let sheetCode = (row0[0] || '').trim();
  if (!sheetCode && fallbackSheetName) sheetCode = fallbackSheetName;

  // Standardize sheetCode if prefixed
  const cleanMatch = sheetCode.match(/(CS-AI|CS-SD|MCMN-PR|MCMN-SM|BUS-BA|BUS-IB|BUS-MKT)/i);
  if (cleanMatch) {
    sheetCode = cleanMatch[1].toUpperCase();
  }

  const termHeaders: string[] = [];
  for (let c = 1; c < row0.length; c++) {
    const h = row0[c].trim();
    if (h) termHeaders.push(h);
  }

  // Parse blocks
  const intakes: Record<string, IntakeBlock> = {};
  let currentIntakeRaw: string | null = null;
  let currentBlockRows: string[][] = [];

  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    const firstCell = (row[0] || '').trim();

    if (firstCell.startsWith('Intake ')) {
      // Save previous block if exists
      if (currentIntakeRaw && currentBlockRows.length > 0) {
        const parsed = processBlock(currentIntakeRaw, termHeaders, currentBlockRows);
        if (parsed) {
          intakes[parsed.intakeCode] = parsed;
        }
      }
      currentIntakeRaw = firstCell;
      currentBlockRows = [row.slice(1)];
    } else if (currentIntakeRaw) {
      currentBlockRows.push(row.slice(1));
    }
  }

  // Process the final block
  if (currentIntakeRaw && currentBlockRows.length > 0) {
    const parsed = processBlock(currentIntakeRaw, termHeaders, currentBlockRows);
    if (parsed) {
      intakes[parsed.intakeCode] = parsed;
    }
  }

  return {
    sheetCode,
    termHeaders,
    intakes,
  };
}

/**
 * Helper to process an intake block into 9 TermSequences
 */
function processBlock(
  intakeRaw: string,
  termHeaders: string[],
  blockRows: string[][]
): IntakeBlock | null {
  // intakeRaw is e.g. "Intake Sep-24" or "Intake Jan-25"
  const rawClean = intakeRaw.replace(/^Intake\s+/i, '').trim();
  const intakeCode = normalizeTermToIntakeCode(rawClean) || rawClean;

  const terms: TermSequence[] = [];
  let totalCoursesCount = 0;

  for (let cIdx = 0; cIdx < termHeaders.length; cIdx++) {
    const termName = termHeaders[cIdx];
    const courses: string[] = [];

    for (const r of blockRows) {
      if (cIdx < r.length) {
        const val = r[cIdx].trim();
        // Ignore row count descriptors like "23 subjects" or empty
        if (val && !val.toLowerCase().includes('subject')) {
          courses.push(val);
        }
      }
    }

    if (courses.length > 0) {
      terms.push({
        termIndex: terms.length + 1,
        termName,
        courses,
      });
      totalCoursesCount += courses.length;
    }
  }

  return {
    intakeRaw,
    intakeCode,
    terms,
    totalCoursesCount,
  };
}
