import * as XLSX from 'xlsx';
import { PlanningCourseColumn, PlanningStudentRow } from '../types';

export interface ParsedReflectionEnrollment {
  fileName: string;
  enrollmentsByAuId: Map<string, Set<string>>;
  totalPairs: number;
  uniqueStudentCount: number;
  uniqueCourseCount: number;
  allStudentIds: string[];
  allCourseCodes: string[];
  detectedStudentColHeader: string;
  detectedCourseColHeader: string;
}

export interface ReflectionMatchPreview {
  totalMatrixStudents: number;
  matchedStudentCount: number;
  matchedCellCount: number;
  unmatchedStudentIds: string[];
  unmatchedCourseCodes: string[];
}

export function normalizeStudentAuId(value: unknown): string {
  const s = String(value ?? '').trim();
  if (!s) return '';
  // Handle Excel numeric formatting like "104682570.0"
  return s.replace(/\.0+$/, '');
}

export function normalizeStudyPackageCode(value: unknown): string {
  return String(value ?? '')
    .trim()
    .toUpperCase();
}

function normalizeHeaderName(value: unknown): string {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, ' ');
}

function isStudentIdHeader(header: string): boolean {
  return (
    header === 'student id' ||
    header === 'student id au' ||
    header === 'student id (au)' ||
    header === 'student code au' ||
    header === 'au id' ||
    header === 'stud id' ||
    header === 'id' ||
    (header.includes('student') && header.includes('id'))
  );
}

function isCourseCodeHeader(header: string): boolean {
  return (
    header === 'study package code' ||
    header === 'package code' ||
    header === 'unit code' ||
    header === 'subject code' ||
    header === 'course code' ||
    header.includes('study package') ||
    header.includes('package code') ||
    header.includes('unit code') ||
    header.includes('subject code')
  );
}

export function parseReflectionWorkbookBuffer(
  buffer: ArrayBuffer | Uint8Array,
  fileName: string
): ParsedReflectionEnrollment {
  const wb = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = wb.SheetNames[0];
  if (!firstSheetName) {
    throw new Error('File Excel không có sheet nào.');
  }

  const sheet = wb.Sheets[firstSheetName];
  const rawRows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    blankrows: false,
  });

  if (!rawRows || rawRows.length === 0) {
    throw new Error('Sheet đầu tiên trong file không có dữ liệu.');
  }

  // Locate header row within the first 10 non-empty rows
  let headerRowIdx = -1;
  let studentColIdx = -1;
  let courseColIdx = -1;
  let detectedStudentColHeader = 'Student ID';
  let detectedCourseColHeader = 'Study Package Code';

  const scanLimit = Math.min(rawRows.length, 10);
  for (let r = 0; r < scanLimit; r++) {
    const row = Array.isArray(rawRows[r]) ? rawRows[r] : [];
    let sIdx = -1;
    let cIdx = -1;

    for (let c = 0; c < row.length; c++) {
      const norm = normalizeHeaderName(row[c]);
      if (!norm) continue;
      if (sIdx === -1 && isStudentIdHeader(norm)) {
        sIdx = c;
      } else if (cIdx === -1 && isCourseCodeHeader(norm)) {
        cIdx = c;
      }
    }

    if (sIdx !== -1 && cIdx !== -1) {
      headerRowIdx = r;
      studentColIdx = sIdx;
      courseColIdx = cIdx;
      detectedStudentColHeader = String(row[sIdx] ?? '').trim() || 'Student ID';
      detectedCourseColHeader = String(row[cIdx] ?? '').trim() || 'Study Package Code';
      break;
    }
  }

  // Fallback: if headers were not explicitly matched, check whether row 0 is a 2-column header or headerless data
  let startDataRowIdx = headerRowIdx + 1;
  if (headerRowIdx === -1) {
    const firstNonEmptyRow = Array.isArray(rawRows[0]) ? rawRows[0] : [];
    const nonEmptyColIndices: number[] = [];
    for (let c = 0; c < firstNonEmptyRow.length; c++) {
      if (String(firstNonEmptyRow[c] ?? '').trim() !== '') {
        nonEmptyColIndices.push(c);
      }
    }

    if (nonEmptyColIndices.length < 2) {
      throw new Error(
        'Không tìm thấy 2 cột "Student ID" và "Study Package Code" trong file.'
      );
    }

    studentColIdx = nonEmptyColIndices[0];
    courseColIdx = nonEmptyColIndices[1];

    const cell0 = normalizeStudentAuId(firstNonEmptyRow[studentColIdx]);
    const cell1 = normalizeStudyPackageCode(firstNonEmptyRow[courseColIdx]);
    const looksLikeDataRow =
      /^\d{6,12}$/.test(cell0) && /^[A-Z]{2,5}\d{3,6}[A-Z0-9]*$/.test(cell1);

    if (looksLikeDataRow) {
      startDataRowIdx = 0;
      detectedStudentColHeader = 'Column 1';
      detectedCourseColHeader = 'Column 2';
    } else {
      startDataRowIdx = 1;
      detectedStudentColHeader = String(firstNonEmptyRow[studentColIdx] ?? '').trim() || 'Column 1';
      detectedCourseColHeader = String(firstNonEmptyRow[courseColIdx] ?? '').trim() || 'Column 2';
    }
  }

  const enrollmentsByAuId = new Map<string, Set<string>>();
  const allCourseSet = new Set<string>();
  let totalPairs = 0;

  for (let r = startDataRowIdx; r < rawRows.length; r++) {
    const row = Array.isArray(rawRows[r]) ? rawRows[r] : [];
    const auId = normalizeStudentAuId(row[studentColIdx]);
    const courseCode = normalizeStudyPackageCode(row[courseColIdx]);

    if (!auId || !courseCode) continue;

    let set = enrollmentsByAuId.get(auId);
    if (!set) {
      set = new Set<string>();
      enrollmentsByAuId.set(auId, set);
    }
    if (!set.has(courseCode)) {
      set.add(courseCode);
      totalPairs++;
    }
    allCourseSet.add(courseCode);
  }

  if (enrollmentsByAuId.size === 0 || totalPairs === 0) {
    throw new Error(
      'Không đọc được dữ liệu Student ID / Study Package Code hợp lệ từ file.'
    );
  }

  return {
    fileName,
    enrollmentsByAuId,
    totalPairs,
    uniqueStudentCount: enrollmentsByAuId.size,
    uniqueCourseCount: allCourseSet.size,
    allStudentIds: Array.from(enrollmentsByAuId.keys()),
    allCourseCodes: Array.from(allCourseSet.values()).sort(),
    detectedStudentColHeader,
    detectedCourseColHeader,
  };
}

export async function parseReflectionExcelFile(
  file: File
): Promise<ParsedReflectionEnrollment> {
  const buffer = await file.arrayBuffer();
  return parseReflectionWorkbookBuffer(buffer, file.name);
}

export function computeReflectionMatchPreview(
  parsed: ParsedReflectionEnrollment,
  rows: PlanningStudentRow[],
  columns: PlanningCourseColumn[]
): ReflectionMatchPreview {
  const matrixAuIds = new Set<string>();
  const matrixCourseCodes = new Set<string>(
    columns.map((c) => normalizeStudyPackageCode(c.code))
  );

  let matchedStudentCount = 0;
  let matchedCellCount = 0;

  for (const r of rows) {
    const auId = normalizeStudentAuId(r.student.student_code_au);
    if (!auId) continue;
    matrixAuIds.add(auId);

    const enrolledCourses = parsed.enrollmentsByAuId.get(auId);
    if (!enrolledCourses || enrolledCourses.size === 0) continue;

    matchedStudentCount++;
    for (const cCode of matrixCourseCodes) {
      if (enrolledCourses.has(cCode)) {
        matchedCellCount++;
      }
    }
  }

  const unmatchedStudentIds = parsed.allStudentIds.filter(
    (id) => !matrixAuIds.has(id)
  );
  const unmatchedCourseCodes = parsed.allCourseCodes.filter(
    (code) => !matrixCourseCodes.has(code)
  );

  return {
    totalMatrixStudents: rows.length,
    matchedStudentCount,
    matchedCellCount,
    unmatchedStudentIds,
    unmatchedCourseCodes,
  };
}
