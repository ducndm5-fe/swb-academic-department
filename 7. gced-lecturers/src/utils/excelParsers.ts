/**
 * Reusable Excel Sheet Parsers & Formatters
 * Swinburne Vietnam (Da Nang)
 */

import {
  Student,
  TranscriptEntry,
  CourseInfo,
  SheetMapping,
  IntakeBlock,
  TermSequence,
  CurrentTermInfo,
  ExemptionEntry,
  MinorUnitRow,
} from '../types';
import { normalizeTermToIntakeCode } from './mappingRules';
import { isGCOrVOVCourse } from './studentProfile';
import { parseCourseLevel } from './courseLevel';

/**
 * Parses current term (season + year -> termCode, e.g. Fall_2026 -> Sep-26)
 * from the Tong_Hop_Lop_....xlsx filename.
 */
export function parseCurrentTermFromFileName(fileName?: string): CurrentTermInfo {
  const defaultInfo: CurrentTermInfo = {
    seasonYear: 'Fall2026',
    termCode: 'Sep-26',
    termOrder: 2026 * 12 + 9, // 24321
    fileName: fileName || 'Tong_Hop_Lop_Fall_2026.xlsx',
  };

  if (!fileName) return defaultInfo;

  const match = fileName.match(/(Fall|Spring|Summer)[_ ]*(\d{4}|\d{2})/i);
  if (!match) return defaultInfo;

  const rawSeason = match[1].toLowerCase();
  let year = parseInt(match[2], 10);
  if (year < 100) year += 2000;

  const yy = String(year).slice(2);
  let seasonFormatted = 'Fall';
  let termMonth = 9;
  let termPrefix = 'Sep';

  if (rawSeason === 'spring') {
    seasonFormatted = 'Spring';
    termMonth = 1;
    termPrefix = 'Jan';
  } else if (rawSeason === 'summer') {
    seasonFormatted = 'Summer';
    termMonth = 5;
    termPrefix = 'May';
  } else {
    seasonFormatted = 'Fall';
    termMonth = 9;
    termPrefix = 'Sep';
  }

  const seasonYear = `${seasonFormatted}${year}`;
  const termCode = `${termPrefix}-${yy}`;
  const termOrder = year * 12 + termMonth;

  return {
    seasonYear,
    termCode,
    termOrder,
    fileName,
  };
}

/**
 * Normalizes an Excel column header cell (which can be a date string, text, or serial date number)
 * into a canonical term code like 'Jan-25', 'May-25', 'Sep-24'.
 */
export function normalizeExcelTermHeader(val: any): string {
  if (val === null || val === undefined || val === '') return '';

  // 1. If it's an Excel numeric serial date
  if (typeof val === 'number') {
    const date = new Date(Math.round((val - 25569) * 86400 * 1000));
    const m = date.getUTCMonth() + 1;
    const y = String(date.getUTCFullYear()).slice(2);
    let month = 'Jan';
    if (m === 5) month = 'May';
    else if (m === 9) month = 'Sep';
    else if (m === 1) month = 'Jan';
    else month = m < 10 ? `0${m}` : `${m}`;
    return `${month}-${y}`;
  }

  const s = String(val).trim();

  // 2. Direct format Jan-25, May-25, Sep-24
  const termMatch = s.match(/^(Jan|May|Sep)[- ](\d{2,4})$/i);
  if (termMatch) {
    const m = termMatch[1].charAt(0).toUpperCase() + termMatch[1].slice(1).toLowerCase();
    const y = termMatch[2].length === 4 ? termMatch[2].slice(2) : termMatch[2];
    return `${m}-${y}`;
  }

  // 3. Date string format YYYY-MM-DD or YYYY-MM
  const dateMatch = s.match(/^(\d{4})[-/](01|05|09)/);
  if (dateMatch) {
    const y = dateMatch[1].slice(2);
    const m = dateMatch[2] === '01' ? 'Jan' : dateMatch[2] === '05' ? 'May' : 'Sep';
    return `${m}-${y}`;
  }

  // 4. Season string e.g. Fall2024, Spring 2025
  const seasonMatch = s.match(/^(Fall|Spring|Summer)\s*(\d{4}|\d{2})$/i);
  if (seasonMatch) {
    const season = seasonMatch[1].toLowerCase();
    const y = seasonMatch[2].length === 4 ? seasonMatch[2].slice(2) : seasonMatch[2];
    const m = season === 'spring' ? 'Jan' : season === 'summer' ? 'May' : 'Sep';
    return `${m}-${y}`;
  }

  return s;
}

/**
 * Parses Subj. List sheet from course_sequence_mapping.xlsx
 * Reads explicit `level` column (1-4) first, falling back to inferCourseLevel(code).
 */
export function parseExcelSubjectList(rows: any[][]): Map<string, CourseInfo> {
  const catalog = new Map<string, CourseInfo>();
  if (rows.length < 2) return catalog;

  const headerRow = rows[0] || [];
  let facultyIdx = 0;
  let codeIdx = 1;
  let typeIdx = 2;
  let nameIdx = 3;
  let cpsIdx = 4;
  let requisitesIdx = 5;
  let levelIdx = -1;

  // Detect columns in the primary table only (stop before any side-by-side pivot summary table)
  const seenHeaders = new Set<string>();
  for (let i = 0; i < headerRow.length; i++) {
    const h = String(headerRow[i] || '').trim().toLowerCase();
    if (!h) continue;
    if (seenHeaders.has(h) && (h === 'code' || h === 'falcuty' || h === 'faculty')) {
      break;
    }
    seenHeaders.add(h);

    if (h === 'faculty' || h === 'falcuty') facultyIdx = i;
    else if (h === 'code' || h === 'unit_code' || h === 'mã môn') codeIdx = i;
    else if (h === 'type') typeIdx = i;
    else if (h === 'name' || h === 'unit_name') nameIdx = i;
    else if (h === 'cps' || h === 'credit_points') cpsIdx = i;
    else if (h === 'requisites' || h === 'requisite') requisitesIdx = i;
    else if (h === 'level') levelIdx = i;
  }

  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row || row.length < 2) continue;

    const faculty = String(row[facultyIdx] || '').trim();
    const code = String(row[codeIdx] || '').trim().toUpperCase();
    const type = String(row[typeIdx] || '').trim();
    const name = String(row[nameIdx] || '').trim();
    const cpsRaw = row[cpsIdx];
    const isGcOrVov = isGCOrVOVCourse(code, type, name);
    const cps = isGcOrVov ? 0 : (typeof cpsRaw === 'number' ? cpsRaw : parseFloat(String(cpsRaw)) || 12.5);
    const requisites = String(row[requisitesIdx] || '').trim();
    const rawLevel = levelIdx >= 0 ? row[levelIdx] : undefined;
    const level = parseCourseLevel(rawLevel, code);

    if (code && code !== 'CODE' && code !== 'MÃ MÔN') {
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
 * Parses a sequence sheet (e.g. CS-AI, CS-SD, MCMN-SM, MCMN-PR, BUS-BA, BUS-MKT, BUS-IB)
 */
export function parseExcelSequenceSheet(sheetName: string, rows: any[][]): SheetMapping | null {
  if (rows.length < 2) return null;

  const row0 = rows[0];
  let sheetCode = String(row0[0] || sheetName).trim();
  const cleanMatch = sheetCode.match(/(CS-AI|CS-SD|MCMN-PR|MCMN-SM|BUS-BA|BUS-IB|BUS-MKT)/i);
  if (cleanMatch) {
    sheetCode = cleanMatch[1].toUpperCase();
  }

  const termHeaders: string[] = [];
  for (let c = 1; c < row0.length; c++) {
    const rawHeader = row0[c];
    const normalized = normalizeExcelTermHeader(rawHeader);
    if (normalized) {
      termHeaders.push(normalized);
    }
  }

  const intakes: Record<string, IntakeBlock> = {};

  for (let r = 1; r < rows.length; r++) {
    const firstCell = String(rows[r]?.[0] || '').trim();

    if (firstCell.toLowerCase().startsWith('intake ')) {
      const intakeRaw = firstCell;
      const cleanIntakeCode =
        normalizeTermToIntakeCode(firstCell.replace(/^intake\s+/i, '').trim()) ||
        firstCell.replace(/^intake\s+/i, '').trim();

      const blockRows: string[][] = [];
      for (let offset = 0; offset < 3 && r + offset < rows.length; offset++) {
        const rowData = rows[r + offset];
        const cols = (rowData || []).slice(1).map((cell: any) => String(cell || '').trim());
        blockRows.push(cols);
      }

      const terms: TermSequence[] = [];
      let totalCoursesCount = 0;

      for (let cIdx = 0; cIdx < termHeaders.length; cIdx++) {
        const termName = termHeaders[cIdx];
        const courses: string[] = [];

        for (const rowCols of blockRows) {
          if (cIdx < rowCols.length) {
            const val = rowCols[cIdx];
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

      if (terms.length > 0) {
        intakes[cleanIntakeCode] = {
          intakeRaw,
          intakeCode: cleanIntakeCode,
          terms,
          totalCoursesCount,
        };
      }
    }
  }

  return {
    sheetCode,
    termHeaders,
    intakes,
  };
}

/**
 * Parses Std. stt sheet from Tong_Hop_Lop_....xlsx
 */
export function parseExcelStudentStatus(rows: any[][]): Student[] {
  if (rows.length < 2) return [];

  const headers = rows[0].map((h: any) => String(h || '').trim().toLowerCase());
  const getCol = (row: any[], name: string): string => {
    const idx = headers.indexOf(name.toLowerCase());
    return idx >= 0 && idx < row.length ? String(row[idx] ?? '').trim() : '';
  };

  const students: Student[] = [];

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    if (!row || row.length === 0) continue;

    const studentCode = getCol(row, 'student_code');
    if (!studentCode) continue;

    students.push({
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
    });
  }

  return students;
}

/**
 * Parses Aca. trans sheet from Tong_Hop_Lop_....xlsx
 */
export function parseExcelAcademicTranscript(rows: any[][]): TranscriptEntry[] {
  if (rows.length < 2) return [];

  const headers = rows[0].map((h: any) => String(h || '').trim().toLowerCase());
  const statusValues = new Set(['pass', 'studying', 'fail', 'transfer', '--']);

  let isShifted = false;
  for (let i = 1; i < Math.min(rows.length, 12); i++) {
    const r = rows[i];
    if (r && r.length > 13) {
      const col13Val = String(r[13] || '').trim().toLowerCase();
      if (statusValues.has(col13Val)) {
        isShifted = true;
        break;
      }
    }
  }

  const entries: TranscriptEntry[] = [];

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r || r.length < 6) continue;

    const stdId = String(r[4] || '').trim();
    if (!stdId || stdId.toLowerCase() === 'std_id_vn') continue;

    let unitCode = '';
    let unitName = '';
    let creditPoints = 0;
    let mark = '';
    let status = '--';
    let semester = '';
    const category = String(r[6] || '').trim().toUpperCase();

    const c8 = String(r[8] || '').trim().toLowerCase();
    const c9 = String(r[9] || '').trim().toLowerCase();
    if (c8 === 'unit code' || c9 === 'unit name' || c8 === 'no.') {
      continue;
    }

    if (isShifted) {
      unitCode = String(r[9] || '').trim();
      unitName = String(r[10] || '').trim();
      creditPoints = typeof r[11] === 'number' ? r[11] : parseFloat(String(r[11])) || 0;
      mark = String(r[12] ?? '').trim();
      status = String(r[13] || '--').trim();
      semester = String(r[14] || '').trim();
    } else {
      const getVal = (name: string): string => {
        const idx = headers.indexOf(name);
        return idx >= 0 && idx < r.length ? String(r[idx] ?? '').trim() : '';
      };
      unitCode = getVal('unit_code');
      unitName = getVal('unit_name');
      const cpsVal = r[headers.indexOf('credit_points')];
      const isGcOrVov = isGCOrVOVCourse(unitCode, category, unitName);
      creditPoints = isGcOrVov ? 0 : (typeof cpsVal === 'number' ? cpsVal : parseFloat(String(cpsVal)) || 0);
      mark = getVal('mark');
      status = getVal('status') || '--';
      semester = getVal('subject_semester');
    }

    if (!unitCode || unitCode === 'No.' || unitCode === 'Unit Code' || unitCode === '--') {
      continue;
    }

    let normStatus = status;
    const sLower = status.toLowerCase();
    if (sLower === 'pass') normStatus = 'Pass';
    else if (sLower === 'studying') normStatus = 'Studying';
    else if (sLower === 'fail') normStatus = 'Fail';
    else if (sLower === 'transfer') normStatus = 'Transfer';
    else if (sLower === '--') normStatus = '--';

    entries.push({
      user: String(r[3] || '').trim(),
      std_id_vn: stdId,
      name: String(r[5] || '').trim(),
      category: category || 'CORE',
      unit_code: unitCode,
      unit_name: unitName,
      credit_points: creditPoints,
      mark,
      status: normStatus,
      subject_semester: semester,
      no_of_enrollment: r[14] ? String(r[14]) : '',
    });
  }

  return entries;
}

/**
 * Enriches students with optional curriculum/major from Std. inf sheet
 */
export function enrichStudentsWithExcelInfo(students: Student[], rows: any[][]): void {
  if (rows.length < 2) return;
  const headers = rows[0].map((h: any) => String(h || '').trim().toLowerCase());
  const getCol = (row: any[], name: string): string => {
    const idx = headers.indexOf(name.toLowerCase());
    return idx >= 0 && idx < row.length ? String(row[idx] ?? '').trim() : '';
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
 * Parses Exemption sheet from Tong_Hop_Lop_....xlsx
 */
export function parseExcelExemptions(rows: any[][]): ExemptionEntry[] {
  if (rows.length < 2) return [];

  const headers = rows[0].map((h: any) => String(h || '').trim().toLowerCase());
  const getCol = (row: any[], name: string): string => {
    const idx = headers.indexOf(name.toLowerCase());
    return idx >= 0 && idx < row.length ? String(row[idx] ?? '').trim() : '';
  };

  const getNumCol = (row: any[], name: string): number => {
    const idx = headers.indexOf(name.toLowerCase());
    if (idx < 0 || idx >= row.length) return 0;
    const val = row[idx];
    if (typeof val === 'number') return isNaN(val) ? 0 : val;
    const parsed = parseFloat(String(val ?? '').trim());
    return isNaN(parsed) ? 0 : parsed;
  };

  const exemptions: ExemptionEntry[] = [];

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    if (!row || row.length === 0) continue;

    const subjectCode = getCol(row, 'subject_code').toUpperCase();
    if (!subjectCode || subjectCode === 'SUBJECT_CODE' || subjectCode === 'MÃ MÔN') continue;

    const studentCode = getCol(row, 'student_code').toUpperCase();
    const user = getCol(row, 'user').toLowerCase();
    if (!studentCode && !user) continue;

    const numberCredit = getNumCol(row, 'number_credit');
    const isXM = subjectCode.startsWith('XM');

    exemptions.push({
      semester: getCol(row, 'semester'),
      year: getCol(row, 'year'),
      half: getCol(row, 'half'),
      no: getCol(row, 'no'),
      user,
      student_code: studentCode,
      subject_code: subjectCode,
      subject_name: getCol(row, 'subject_name'),
      number_credit: numberCredit,
      note: getCol(row, 'note'),
      isXM,
    });
  }

  return exemptions;
}

/**
 * Parses Minor sheet (flat table) from course_sequence_mapping.xlsx
 * Headers: minor_code, minor_name, unit_code, unit_name, role, cps, requisites, status, path_bus, path_non_bus, note
 * Ignores blank rows and footer LEGEND / PATH SUMMARY blocks.
 */
export function parseExcelMinorSheet(rows: any[][]): MinorUnitRow[] {
  if (!rows || rows.length < 2) return [];

  const headers = (rows[0] || []).map((h: any) =>
    String(h || '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, '_')
  );

  const findColIdx = (candidates: string[], fallbackIdx: number): number => {
    for (const c of candidates) {
      const idx = headers.indexOf(c);
      if (idx >= 0) return idx;
    }
    return fallbackIdx;
  };

  const idxMinorCode = findColIdx(['minor_code', 'minor'], 0);
  const idxMinorName = findColIdx(['minor_name'], 1);
  const idxUnitCode = findColIdx(['unit_code', 'code', 'subject_code'], 2);
  const idxUnitName = findColIdx(['unit_name', 'name', 'subject_name'], 3);
  const idxRole = findColIdx(['role'], 4);
  const idxCps = findColIdx(['cps', 'credit_points', 'credits'], 5);
  const idxRequisites = findColIdx(['requisites', 'prerequisite', 'prerequisites'], 6);
  const idxStatus = findColIdx(['status'], 7);
  const idxPathBus = findColIdx(['path_bus', 'bus'], 8);
  const idxPathNonBus = findColIdx(['path_non_bus', 'non_bus'], 9);
  const idxNote = findColIdx(['note', 'notes'], 10);

  const getCellStr = (row: any[], idx: number): string => {
    if (idx < 0 || idx >= row.length) return '';
    return String(row[idx] ?? '').trim();
  };

  const parseBool = (raw: string): boolean => {
    const s = raw.trim().toLowerCase();
    return s === 'yes' || s === 'y' || s === 'true' || s === '1' || s === 'x';
  };

  const result: MinorUnitRow[] = [];

  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row || row.length === 0) continue;

    const rawMinorCode = getCellStr(row, idxMinorCode);
    const rawUnitCode = getCellStr(row, idxUnitCode);

    if (!rawMinorCode || !rawUnitCode) continue;

    const minorUpper = rawMinorCode.toUpperCase();
    const unitUpper = rawUnitCode.toUpperCase();

    // Skip repeated headers, PATH SUMMARY, LEGEND, or descriptive note rows
    if (
      minorUpper === 'MINOR_CODE' ||
      unitUpper === 'UNIT_CODE' ||
      minorUpper.startsWith('PATH SUMMARY') ||
      minorUpper.startsWith('LEGEND') ||
      !/^[A-Z]{2,6}\d{3,6}[A-Z0-9]*$/i.test(unitUpper)
    ) {
      continue;
    }

    const cpsRaw = idxCps >= 0 && idxCps < row.length ? row[idxCps] : '';
    const isGcOrVov = isGCOrVOVCourse(unitUpper, '', getCellStr(row, idxUnitName));
    const parsedCps =
      typeof cpsRaw === 'number'
        ? cpsRaw
        : parseFloat(String(cpsRaw ?? '').trim());
    const cps = isGcOrVov ? 0 : !isNaN(parsedCps) && parsedCps > 0 ? parsedCps : 12.5;

    const rawReq = getCellStr(row, idxRequisites);
    const requisites =
      !rawReq || rawReq.toUpperCase() === '#N/A' ? '' : rawReq;

    result.push({
      minor_code: minorUpper,
      minor_name: getCellStr(row, idxMinorName) || minorUpper,
      unit_code: unitUpper,
      unit_name: getCellStr(row, idxUnitName) || unitUpper,
      role: getCellStr(row, idxRole) || 'Required',
      cps,
      requisites,
      status: getCellStr(row, idxStatus) || 'Active',
      path_bus: parseBool(getCellStr(row, idxPathBus)),
      path_non_bus: parseBool(getCellStr(row, idxPathNonBus)),
      note: getCellStr(row, idxNote),
    });
  }

  return result;
}

