import ExcelJS from 'exceljs';
import {
  PlanningCellResult,
  PlanningCourseColumn,
  PlanningStudentRow,
} from '../types';
import { getStatusLabel } from './mappingRules';
import { parseSemToOrder } from './failedCourses';
import { formatSemester } from './formatSemester';

export type CourseGroupKey =
  | 'BUSINESS'
  | 'MEDIA & COMMUNICATION'
  | 'COMPUTER SCIENCE'
  | 'MINOR DESIGN'
  | 'VOVINAM'
  | 'ADDED'
  | 'KHÁC';

const COURSE_GROUP_ORDER: CourseGroupKey[] = [
  'BUSINESS',
  'MEDIA & COMMUNICATION',
  'COMPUTER SCIENCE',
  'MINOR DESIGN',
  'VOVINAM',
  'ADDED',
  'KHÁC',
];

const COURSE_GROUP_RANK: Record<CourseGroupKey, number> = {
  BUSINESS: 0,
  'MEDIA & COMMUNICATION': 1,
  'COMPUTER SCIENCE': 2,
  'MINOR DESIGN': 3,
  VOVINAM: 4,
  ADDED: 5,
  KHÁC: 6,
};

const COURSE_GROUP_STYLES: Record<
  CourseGroupKey,
  { fillArgb: string; fontArgb: string }
> = {
  BUSINESS: { fillArgb: 'FFDCE6F1', fontArgb: 'FF1F3864' },
  'MEDIA & COMMUNICATION': { fillArgb: 'FFE4DFEC', fontArgb: 'FF3F3151' },
  'COMPUTER SCIENCE': { fillArgb: 'FFE2EFDA', fontArgb: 'FF274E13' },
  'MINOR DESIGN': { fillArgb: 'FFFCE4D6', fontArgb: 'FF833C0C' },
  VOVINAM: { fillArgb: 'FFCCFBF1', fontArgb: 'FF115E59' },
  ADDED: { fillArgb: 'FFEDE9FE', fontArgb: 'FF5B21B6' },
  KHÁC: { fillArgb: 'FFEDEDED', fontArgb: 'FF333333' },
};

const THIN_GRAY_BORDER_SIDE: Partial<ExcelJS.Border> = {
  style: 'thin',
  color: { argb: 'FFD9D9D9' },
};

const MEDIUM_DIVIDER_BORDER_SIDE: Partial<ExcelJS.Border> = {
  style: 'medium',
  color: { argb: 'FF9CA3AF' },
};

const STANDARD_BORDER: Partial<ExcelJS.Borders> = {
  top: THIN_GRAY_BORDER_SIDE,
  left: THIN_GRAY_BORDER_SIDE,
  bottom: THIN_GRAY_BORDER_SIDE,
  right: THIN_GRAY_BORDER_SIDE,
};

const MAX_EXCEL_COLUMNS = 16384;
const FIXED_LEFT_COLS_COUNT = 9;

interface MatrixIntakeGroup {
  intakeLabel: string;
  intakeOrder: number;
  rows: PlanningStudentRow[];
  totalYesSum: number;
  retakeYesSum: number;
  courseYesCounts: Map<string, number>;
}

interface MatrixMajorGroup {
  majorKey: string;
  majorHeaderText: string;
  intakes: MatrixIntakeGroup[];
  studentCount: number;
  totalYesSum: number;
  retakeYesSum: number;
  courseYesCounts: Map<string, number>;
}

export interface CoursePlanningExcelBuildResult {
  workbook: ExcelJS.Workbook;
  otherFacultyCourses: string[];
  reconciliationOk: boolean;
  reconciliationErrors: string[];
  rightPathwayFlagUsed: 'isCurrentRightPathway';
  autoFilterEnabledOnMatrix: boolean;
}

export function resolveCourseGroup(c: PlanningCourseColumn): CourseGroupKey {
  const isOffSequence =
    c.sourceType === 'off_sequence' ||
    (c.sheetSources || []).some((s) => s.includes('Ngoài sequence'));
  if (isOffSequence) return 'ADDED';

  const fac = (c.faculty || '').trim().toUpperCase();
  if (fac === 'VOV' || (c.code || '').trim().toUpperCase().startsWith('VOV')) {
    return 'VOVINAM';
  }
  if (fac === 'BUS') return 'BUSINESS';
  if (fac === 'MCMN') return 'MEDIA & COMMUNICATION';
  if (fac === 'CS') return 'COMPUTER SCIENCE';
  if (fac === 'MN-MMDESV') return 'MINOR DESIGN';
  return 'KHÁC';
}

function getMajorFacultyLabel(majorKey: string): string {
  if (majorKey === 'Unmapped Major') return 'Unmapped Major';
  if (majorKey.startsWith('CS-')) return `${majorKey} - COMPUTER SCIENCE`;
  if (majorKey.startsWith('BUS-')) return `${majorKey} - BUSINESS`;
  if (majorKey.startsWith('MCMN-')) return `${majorKey} - MEDIA & COMMUNICATION`;
  return majorKey;
}

function formatCourseRoleLabel(col: PlanningCourseColumn): {
  label: string;
  fillArgb: string;
  fontArgb: string;
} {
  const isOffSeq =
    col.sourceType === 'off_sequence' ||
    (col.sheetSources || []).some((s) => s.includes('Ngoài sequence'));

  if (isOffSeq) {
    return {
      label: 'Added / Elective',
      fillArgb: 'FFF5F3FF',
      fontArgb: 'FF5B21B6',
    };
  }

  if (
    col.faculty?.trim().toUpperCase() === 'VOV' ||
    col.category?.trim().toUpperCase() === 'VOV' ||
    col.code.trim().toUpperCase().startsWith('VOV')
  ) {
    return {
      label: 'Vovinam (0 CPS)',
      fillArgb: 'FFF0FDFA',
      fontArgb: 'FF0F766E',
    };
  }

  const rawType = (col.type || '').trim();
  const upperType = rawType.toUpperCase();

  if (col.category === 'CORE') {
    return {
      label: 'Core',
      fillArgb: 'FFEEF2F6',
      fontArgb: 'FF334155',
    };
  }

  if (col.category === 'MAJOR') {
    let label = rawType || 'Major';
    if (!upperType.includes('MAJOR')) {
      label = rawType ? `Major (${rawType})` : 'Major';
    }
    return {
      label,
      fillArgb: 'FFEFF6FF',
      fontArgb: 'FF1E40AF',
    };
  }

  if (col.category === 'ELECTIVE') {
    const isMinor =
      upperType.includes('MINOR') || col.faculty === 'MN-MMDESV';
    return {
      label: isMinor ? rawType || 'Elective-minor' : 'Elective',
      fillArgb: 'FFF5F3FF',
      fontArgb: 'FF5B21B6',
    };
  }

  return {
    label: rawType || col.category || 'Core',
    fillArgb: 'FFEEF2F6',
    fontArgb: 'FF334155',
  };
}

function getMatrixCellStyleAndText(cell: PlanningCellResult | undefined): {
  text: string;
  fillArgb?: string;
  fontArgb: string;
  bold: boolean;
} {
  if (!cell || cell.status === 'IRRELEVANT') {
    return {
      text: '—',
      fontArgb: 'FF9CA3AF',
      bold: false,
    };
  }

  if (cell.status === 'YES') {
    if (cell.reasonType === 'RETAKE') {
      return {
        text: 'Re-study',
        fillArgb: 'FFC6EFCE',
        fontArgb: 'FF006100',
        bold: false,
      };
    }
    if (cell.isCurrentRightPathway) {
      return {
        text: 'Right path',
        fillArgb: 'FF2E7D32',
        fontArgb: 'FFFFFFFF',
        bold: true,
      };
    }
    return {
      text: 'Can choose',
      fillArgb: 'FFC6EFCE',
      fontArgb: 'FF006100',
      bold: false,
    };
  }

  if (cell.status === 'ELECTIVE') {
    return {
      text: 'Elective',
      fillArgb: 'FF1F4E79',
      fontArgb: 'FFFFFFFF',
      bold: false,
    };
  }

  if (cell.status === 'NO') {
    return {
      text: 'No',
      fillArgb: 'FFC00000',
      fontArgb: 'FFFFFFFF',
      bold: false,
    };
  }

  if (cell.status === 'EXEMPTED') {
    return {
      text: 'Exempted',
      fillArgb: 'FF4B5563',
      fontArgb: 'FFFFFFFF',
      bold: true,
    };
  }

  if (cell.status === 'DONE') {
    return {
      text: 'Studied',
      fillArgb: 'FFFFF2CC',
      fontArgb: 'FF7F6000',
      bold: false,
    };
  }

  if (cell.status === 'STUDYING') {
    return {
      text: 'Studying',
      fillArgb: 'FFFFD966',
      fontArgb: 'FF7F6000',
      bold: true,
    };
  }

  return {
    text: '—',
    fontArgb: 'FF9CA3AF',
    bold: false,
  };
}

function buildMatrixHierarchy(
  rows: PlanningStudentRow[],
  columns: PlanningCourseColumn[]
): {
  majorGroups: MatrixMajorGroup[];
  reconciliationOk: boolean;
  reconciliationErrors: string[];
} {
  const majorMap = new Map<
    string,
    Map<string, { intakeOrder: number; rows: PlanningStudentRow[] }>
  >();

  for (const r of rows) {
    const majorKey = r.majorSheetCode ? r.majorSheetCode : 'Unmapped Major';
    const rawIntake = (r.student.intake_course || r.student.intake || '').trim();
    const formattedIntake = rawIntake ? formatSemester(rawIntake) : '';
    const intakeLabel = formattedIntake
      ? formattedIntake.toLowerCase().startsWith('intake')
        ? formattedIntake
        : `Intake ${formattedIntake}`
      : 'Unknown Intake';
    const intakeOrder = formattedIntake
      ? (parseSemToOrder(formattedIntake)?.order ??
        parseSemToOrder(rawIntake)?.order ??
        Number.MAX_SAFE_INTEGER - 1)
      : Number.MAX_SAFE_INTEGER;

    let intakeMap = majorMap.get(majorKey);
    if (!intakeMap) {
      intakeMap = new Map();
      majorMap.set(majorKey, intakeMap);
    }

    let bucket = intakeMap.get(intakeLabel);
    if (!bucket) {
      bucket = { intakeOrder, rows: [] };
      intakeMap.set(intakeLabel, bucket);
    }
    bucket.rows.push(r);
  }

  const sortedMajors = Array.from(majorMap.entries()).sort(([a], [b]) => {
    if (a === 'Unmapped Major' && b !== 'Unmapped Major') return 1;
    if (b === 'Unmapped Major' && a !== 'Unmapped Major') return -1;
    return a.localeCompare(b);
  });

  const majorGroups: MatrixMajorGroup[] = [];
  const reconciliationErrors: string[] = [];

  for (const [majorKey, intakeMap] of sortedMajors) {
    const sortedIntakes = Array.from(intakeMap.entries()).sort(
      ([labelA, a], [labelB, b]) => {
        if (a.intakeOrder !== b.intakeOrder) return a.intakeOrder - b.intakeOrder;
        return labelA.localeCompare(labelB);
      }
    );

    const intakes: MatrixIntakeGroup[] = [];
    let majorStudentCount = 0;
    let majorYesSum = 0;
    let majorRetakeSum = 0;
    const majorCourseYesCounts = new Map<string, number>();

    for (const c of columns) {
      majorCourseYesCounts.set(c.code, 0);
    }

    for (const [intakeLabel, bucket] of sortedIntakes) {
      let intakeYesSum = 0;
      let intakeRetakeSum = 0;
      const intakeCourseYesCounts = new Map<string, number>();

      for (const c of columns) {
        intakeCourseYesCounts.set(c.code, 0);
      }

      for (const r of bucket.rows) {
        intakeYesSum += r.totalYesCount;
        intakeRetakeSum += r.retakeYesCount;

        for (const c of columns) {
          const cell = r.cells.get(c.code);
          if (cell && cell.status === 'YES') {
            intakeCourseYesCounts.set(
              c.code,
              (intakeCourseYesCounts.get(c.code) || 0) + 1
            );
          }
        }
      }

      intakes.push({
        intakeLabel,
        intakeOrder: bucket.intakeOrder,
        rows: bucket.rows,
        totalYesSum: intakeYesSum,
        retakeYesSum: intakeRetakeSum,
        courseYesCounts: intakeCourseYesCounts,
      });

      majorStudentCount += bucket.rows.length;
      majorYesSum += intakeYesSum;
      majorRetakeSum += intakeRetakeSum;

      for (const c of columns) {
        majorCourseYesCounts.set(
          c.code,
          (majorCourseYesCounts.get(c.code) || 0) +
            (intakeCourseYesCounts.get(c.code) || 0)
        );
      }
    }

    // Reconcile intake subtotals against major subtotals
    const sumIntakeYes = intakes.reduce((s, i) => s + i.totalYesSum, 0);
    const sumIntakeRetake = intakes.reduce((s, i) => s + i.retakeYesSum, 0);
    if (sumIntakeYes !== majorYesSum || sumIntakeRetake !== majorRetakeSum) {
      reconciliationErrors.push(
        `Sai lệch subtotal tổng ở ngành ${majorKey}: intake=${sumIntakeYes}/${sumIntakeRetake} vs ngành=${majorYesSum}/${majorRetakeSum}`
      );
    }

    majorGroups.push({
      majorKey,
      majorHeaderText: `${getMajorFacultyLabel(majorKey)} (${majorStudentCount} students)`,
      intakes,
      studentCount: majorStudentCount,
      totalYesSum: majorYesSum,
      retakeYesSum: majorRetakeSum,
      courseYesCounts: majorCourseYesCounts,
    });
  }

  // Reconcile major subtotals against grand totals & column totals
  const allMajorsYesSum = majorGroups.reduce((s, m) => s + m.totalYesSum, 0);
  const allMajorsRetakeSum = majorGroups.reduce((s, m) => s + m.retakeYesSum, 0);
  const rowsYesSum = rows.reduce((s, r) => s + r.totalYesCount, 0);
  const rowsRetakeSum = rows.reduce((s, r) => s + r.retakeYesCount, 0);

  if (allMajorsYesSum !== rowsYesSum) {
    reconciliationErrors.push(
      `Sai lệch Tổng môn YES: tổng các ngành=${allMajorsYesSum} vs tổng SV=${rowsYesSum}`
    );
  }
  if (allMajorsRetakeSum !== rowsRetakeSum) {
    reconciliationErrors.push(
      `Sai lệch Trong đó Học lại: tổng các ngành=${allMajorsRetakeSum} vs tổng SV=${rowsRetakeSum}`
    );
  }

  for (const c of columns) {
    const sumCourseAcrossMajors = majorGroups.reduce(
      (s, m) => s + (m.courseYesCounts.get(c.code) || 0),
      0
    );
    if (sumCourseAcrossMajors !== c.totalYesCount) {
      reconciliationErrors.push(
        `Sai lệch cột môn ${c.code}: tổng các ngành=${sumCourseAcrossMajors} vs c.totalYesCount=${c.totalYesCount}`
      );
    }
  }

  if (reconciliationErrors.length > 0) {
    console.error('[Excel Matrix Reconciliation Error]', reconciliationErrors);
  }

  return {
    majorGroups,
    reconciliationOk: reconciliationErrors.length === 0,
    reconciliationErrors,
  };
}

function autoFitSheetColumns(
  ws: ExcelJS.Worksheet,
  headers: string[],
  maxLengths: number[],
  minWidth = 10,
  maxWidth = 48
): void {
  headers.forEach((h, idx) => {
    const len = Math.max(h.length + 4, (maxLengths[idx] || 0) + 3, minWidth);
    ws.getColumn(idx + 1).width = Math.min(len, maxWidth);
  });
}

export function buildCoursePlanningExcelWorkbook(
  columns: PlanningCourseColumn[],
  rows: PlanningStudentRow[],
  termLabel: string,
  intakeLatestCode: string,
  termShortCode: string
): CoursePlanningExcelBuildResult {
  const formattedTermLabel = formatSemester(termLabel) || termLabel;
  const formattedIntakeLatest = formatSemester(intakeLatestCode) || intakeLatestCode;
  const formattedTermShort = formatSemester(termShortCode) || termShortCode;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Academic Planning System';
  workbook.created = new Date();

  // Sort course columns by fixed group order while preserving original relative order inside each group
  const indexedCols = columns.map((col, idx) => ({
    col,
    idx,
    group: resolveCourseGroup(col),
  }));
  indexedCols.sort((a, b) => {
    const rankDiff = COURSE_GROUP_RANK[a.group] - COURSE_GROUP_RANK[b.group];
    if (rankDiff !== 0) return rankDiff;
    return a.idx - b.idx;
  });

  const maxCoursesAllowed = MAX_EXCEL_COLUMNS - FIXED_LEFT_COLS_COUNT;
  if (indexedCols.length > maxCoursesAllowed) {
    console.warn(
      `Số cột vượt giới hạn Excel (${MAX_EXCEL_COLUMNS}). Cắt bớt từ ${indexedCols.length} xuống ${maxCoursesAllowed} môn.`
    );
  }
  const boundedIndexedCols = indexedCols.slice(0, maxCoursesAllowed);
  const sortedColumns = boundedIndexedCols.map((item) => item.col);
  const otherFacultyCourses = boundedIndexedCols
    .filter((item) => item.group === 'KHÁC')
    .map((item) => item.col.code);

  if (otherFacultyCourses.length > 0) {
    console.warn(
      'Các môn rơi vào nhóm KHÁC khi xuất Excel Ma trận:',
      otherFacultyCourses
    );
  }

  // =========================================================================
  // SHEET 1: Planning_Matrix
  // =========================================================================
  const wsMatrix = workbook.addWorksheet('Planning_Matrix');
  wsMatrix.properties.outlineLevelRow = 3;
  wsMatrix.properties.outlineLevelCol = 2;
  wsMatrix.properties.outlineProperties = {
    summaryBelow: false,
    summaryRight: false,
  };
  wsMatrix.views = [
    {
      state: 'frozen',
      xSplit: 4,
      ySplit: 5,
      showGridLines: true,
    },
  ];

  // Configure left fixed column widths
  const fixedLeftConfigs: Array<{ header: string; width: number }> = [
    { header: 'No.', width: 6 },
    { header: 'Student ID (VN)', width: 15 },
    { header: 'Student ID (AU)', width: 15 },
    { header: 'Full Name', width: 24 },
    { header: 'Status', width: 16 },
    { header: 'Major', width: 22 },
    { header: 'CPS (Earned + Studying)', width: 15 },
    { header: 'Total YES', width: 12 },
    { header: 'Incl. Re-study', width: 13 },
  ];

  fixedLeftConfigs.forEach((cfg, i) => {
    wsMatrix.getColumn(i + 1).width = cfg.width;
  });

  // Build 5-row header:
  // Row 1: Faculty Group | Row 2: Course Code | Row 3: Core/Major | Row 4: Course Name | Row 5: Prerequisites
  const row1 = wsMatrix.getRow(1);
  const row2 = wsMatrix.getRow(2);
  const row3 = wsMatrix.getRow(3);
  const row4 = wsMatrix.getRow(4);
  const row5 = wsMatrix.getRow(5);

  const maxNameLen = boundedIndexedCols.reduce(
    (max, item) => Math.max(max, (item.col.name || '').length),
    0
  );
  const maxReqLen = boundedIndexedCols.reduce(
    (max, item) => Math.max(max, (item.col.requisites || 'None').length),
    0
  );

  row1.height = 22;
  row2.height = 19;
  row3.height = 18;
  row4.height = Math.min(44, Math.max(28, Math.ceil(maxNameLen / 13) * 11 + 6));
  row5.height = Math.min(44, Math.max(22, Math.ceil(maxReqLen / 13) * 11 + 6));

  // Fixed columns merged vertically across rows 1..5
  fixedLeftConfigs.forEach((cfg, idx) => {
    const colIdx = idx + 1;
    wsMatrix.mergeCells(1, colIdx, 5, colIdx);
    const cell = row1.getCell(colIdx);
    cell.value = cfg.header;
    cell.font = { name: 'Arial', size: 9, bold: true, color: { argb: 'FF1F2937' } };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFE5E7EB' },
    };
    cell.alignment = {
      horizontal: 'center',
      vertical: 'middle',
      wrapText: true,
    };

    for (let r = 1; r <= 5; r++) {
      wsMatrix.getRow(r).getCell(colIdx).border = {
        top: THIN_GRAY_BORDER_SIDE,
        left: THIN_GRAY_BORDER_SIDE,
        bottom: r === 5 ? MEDIUM_DIVIDER_BORDER_SIDE : THIN_GRAY_BORDER_SIDE,
        right:
          colIdx === FIXED_LEFT_COLS_COUNT
            ? MEDIUM_DIVIDER_BORDER_SIDE
            : THIN_GRAY_BORDER_SIDE,
      };
    }
  });

  // Compute contiguous group spans for Row 1 + style Rows 2..5 for course columns
  interface GroupSpan {
    group: CourseGroupKey;
    startCol: number;
    endCol: number;
    count: number;
  }
  const groupSpans: GroupSpan[] = [];
  let activeSpan: GroupSpan | null = null;

  boundedIndexedCols.forEach((item, idx) => {
    const colIdx = FIXED_LEFT_COLS_COUNT + 1 + idx;
    const isAdded = item.group === 'ADDED';

    // Set column width (~12 chars for square-ish cells) and column outlineLevel = 1
    const excelCol = wsMatrix.getColumn(colIdx);
    excelCol.width = 12;
    excelCol.outlineLevel = 1;

    if (!activeSpan || activeSpan.group !== item.group) {
      if (activeSpan) groupSpans.push(activeSpan);
      activeSpan = {
        group: item.group,
        startCol: colIdx,
        endCol: colIdx,
        count: 1,
      };
    } else {
      activeSpan.endCol = colIdx;
      activeSpan.count += 1;
    }

    // Row 2: Course code
    const c2 = row2.getCell(colIdx);
    c2.value = item.col.code;
    c2.font = {
      name: 'Arial',
      size: 9,
      bold: true,
      color: { argb: isAdded ? 'FF5B21B6' : 'FF111827' },
    };
    c2.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: isAdded ? 'FFF5F3FF' : 'FFF3F4F6' },
    };
    c2.alignment = { horizontal: 'center', vertical: 'middle' };
    c2.border = STANDARD_BORDER;

    // Row 3: Core / Major / Elective role for that faculty/major
    const roleMeta = formatCourseRoleLabel(item.col);
    const c3 = row3.getCell(colIdx);
    c3.value = roleMeta.label;
    c3.font = {
      name: 'Arial',
      size: 8.5,
      bold: true,
      color: { argb: roleMeta.fontArgb },
    };
    c3.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: roleMeta.fillArgb },
    };
    c3.alignment = {
      horizontal: 'center',
      vertical: 'middle',
      wrapText: true,
    };
    c3.border = STANDARD_BORDER;

    // Row 4: Course name (slightly smaller font: 8pt)
    const c4 = row4.getCell(colIdx);
    c4.value = item.col.name;
    c4.font = {
      name: 'Arial',
      size: 8,
      bold: true,
      color: { argb: isAdded ? 'FF5B21B6' : 'FF374151' },
    };
    c4.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: isAdded ? 'FFF5F3FF' : 'FFF9FAFB' },
    };
    c4.alignment = {
      horizontal: 'center',
      vertical: 'middle',
      wrapText: true,
    };
    c4.border = STANDARD_BORDER;

    // Row 5: Prerequisites (slightly smaller font: 8pt)
    const reqText = (item.col.requisites || '').trim() || 'None';
    const isNoneReq = reqText.toLowerCase() === 'none';
    const c5 = row5.getCell(colIdx);
    c5.value = reqText;
    c5.font = {
      name: 'Arial',
      size: 8,
      italic: isNoneReq,
      color: {
        argb: isNoneReq ? 'FF6B7280' : isAdded ? 'FF5B21B6' : 'FF374151',
      },
    };
    c5.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: isAdded ? 'FFF5F3FF' : 'FFFFFFFF' },
    };
    c5.alignment = {
      horizontal: 'center',
      vertical: 'middle',
      wrapText: true,
    };
    c5.border = {
      top: THIN_GRAY_BORDER_SIDE,
      left: THIN_GRAY_BORDER_SIDE,
      bottom: MEDIUM_DIVIDER_BORDER_SIDE,
      right: THIN_GRAY_BORDER_SIDE,
    };
  });
  if (activeSpan) groupSpans.push(activeSpan);

  // Render Row 1 merged group banners
  for (const span of groupSpans) {
    if (span.endCol > span.startCol) {
      wsMatrix.mergeCells(1, span.startCol, 1, span.endCol);
    }
    const styleCfg = COURSE_GROUP_STYLES[span.group];
    const headerCell = row1.getCell(span.startCol);
    headerCell.value = `${span.group} (${span.count} units)`;
    headerCell.font = {
      name: 'Arial',
      size: 9,
      bold: true,
      color: { argb: styleCfg.fontArgb },
    };
    headerCell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: styleCfg.fillArgb },
    };
    headerCell.alignment = {
      horizontal: 'center',
      vertical: 'middle',
      wrapText: true,
    };

    for (let colIdx = span.startCol; colIdx <= span.endCol; colIdx++) {
      row1.getCell(colIdx).border = {
        top: THIN_GRAY_BORDER_SIDE,
        bottom: THIN_GRAY_BORDER_SIDE,
        left:
          colIdx === span.startCol
            ? MEDIUM_DIVIDER_BORDER_SIDE
            : THIN_GRAY_BORDER_SIDE,
        right:
          colIdx === span.endCol
            ? MEDIUM_DIVIDER_BORDER_SIDE
            : THIN_GRAY_BORDER_SIDE,
      };
    }
  }

  // Build 2-level hierarchy & reconcile subtotals
  const { majorGroups, reconciliationOk, reconciliationErrors } =
    buildMatrixHierarchy(rows, sortedColumns);

  let currentRowNum = 6;
  let runningStt = 1;

  for (const majorGroup of majorGroups) {
    // --- Level 1 Row: Ngành (outlineLevel = 0) ---
    const majorRow = wsMatrix.getRow(currentRowNum++);
    majorRow.outlineLevel = 0;
    majorRow.height = 20;

    // Merge A..D inside frozen left pane so label stays visible while scrolling horizontally
    wsMatrix.mergeCells(majorRow.number, 1, majorRow.number, 4);
    const majorLabelCell = majorRow.getCell(1);
    majorLabelCell.value = majorGroup.majorHeaderText;
    majorLabelCell.alignment = { horizontal: 'left', vertical: 'middle' };

    for (let c = 1; c <= FIXED_LEFT_COLS_COUNT; c++) {
      const cell = majorRow.getCell(c);
      cell.font = {
        name: 'Arial',
        size: 9,
        bold: true,
        color: { argb: 'FF111827' },
      };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFE5E7EB' },
      };
      cell.border = {
        top: THIN_GRAY_BORDER_SIDE,
        bottom: THIN_GRAY_BORDER_SIDE,
        left: THIN_GRAY_BORDER_SIDE,
        right:
          c === FIXED_LEFT_COLS_COUNT
            ? MEDIUM_DIVIDER_BORDER_SIDE
            : THIN_GRAY_BORDER_SIDE,
      };
    }

    // Col 7 (CPS): blank in group rows
    majorRow.getCell(7).value = '';
    majorRow.getCell(7).alignment = { horizontal: 'center', vertical: 'middle' };

    // Col 8 (Tổng môn YES) & Col 9 (Trong đó Học lại)
    majorRow.getCell(8).value = majorGroup.totalYesSum;
    majorRow.getCell(8).alignment = { horizontal: 'center', vertical: 'middle' };
    majorRow.getCell(9).value = majorGroup.retakeYesSum;
    majorRow.getCell(9).alignment = { horizontal: 'center', vertical: 'middle' };

    // Course subtotals (YES count only; 0 left blank)
    sortedColumns.forEach((col, idx) => {
      const colIdx = FIXED_LEFT_COLS_COUNT + 1 + idx;
      const cnt = majorGroup.courseYesCounts.get(col.code) || 0;
      const cell = majorRow.getCell(colIdx);
      cell.value = cnt > 0 ? cnt : null;
      cell.font = {
        name: 'Arial',
        size: 9,
        bold: true,
        color: { argb: cnt > 0 ? 'FF111827' : 'FF9CA3AF' },
      };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFE5E7EB' },
      };
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      cell.border = STANDARD_BORDER;
    });

    // --- Level 2 Rows: Intake (outlineLevel = 1) ---
    for (const intakeGroup of majorGroup.intakes) {
      const intakeRow = wsMatrix.getRow(currentRowNum++);
      intakeRow.outlineLevel = 1;
      intakeRow.height = 19;

      wsMatrix.mergeCells(intakeRow.number, 1, intakeRow.number, 4);
      const intakeLabelCell = intakeRow.getCell(1);
      intakeLabelCell.value = `${intakeGroup.intakeLabel} (${intakeGroup.rows.length} students)`;
      intakeLabelCell.alignment = {
        horizontal: 'left',
        vertical: 'middle',
        indent: 1,
      };

      for (let c = 1; c <= FIXED_LEFT_COLS_COUNT; c++) {
        const cell = intakeRow.getCell(c);
        cell.font = {
          name: 'Arial',
          size: 9,
          bold: true,
          color: { argb: 'FF374151' },
        };
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFF3F4F6' },
        };
        cell.border = {
          top: THIN_GRAY_BORDER_SIDE,
          bottom: THIN_GRAY_BORDER_SIDE,
          left: THIN_GRAY_BORDER_SIDE,
          right:
            c === FIXED_LEFT_COLS_COUNT
              ? MEDIUM_DIVIDER_BORDER_SIDE
              : THIN_GRAY_BORDER_SIDE,
        };
      }

      intakeRow.getCell(7).value = '';
      intakeRow.getCell(7).alignment = { horizontal: 'center', vertical: 'middle' };

      intakeRow.getCell(8).value = intakeGroup.totalYesSum;
      intakeRow.getCell(8).alignment = { horizontal: 'center', vertical: 'middle' };

      intakeRow.getCell(9).value = intakeGroup.retakeYesSum;
      intakeRow.getCell(9).alignment = { horizontal: 'center', vertical: 'middle' };

      sortedColumns.forEach((col, idx) => {
        const colIdx = FIXED_LEFT_COLS_COUNT + 1 + idx;
        const cnt = intakeGroup.courseYesCounts.get(col.code) || 0;
        const cell = intakeRow.getCell(colIdx);
        cell.value = cnt > 0 ? cnt : null;
        cell.font = {
          name: 'Arial',
          size: 9,
          bold: true,
          color: { argb: cnt > 0 ? 'FF374151' : 'FF9CA3AF' },
        };
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFF3F4F6' },
        };
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
        cell.border = STANDARD_BORDER;
      });

      // --- Level 3 Rows: Students (outlineLevel = 2) ---
      for (const r of intakeGroup.rows) {
        const svRow = wsMatrix.getRow(currentRowNum++);
        svRow.outlineLevel = 2;
        svRow.height = 17;

        const cpsVal =
          r.cpsDisplay ||
          (r.studyingCPS ? `${r.earnedCPS} + ${r.studyingCPS}` : r.earnedCPS);

        const leftValues: Array<string | number> = [
          runningStt++,
          r.student.student_code,
          r.student.student_code_au || '',
          r.student.full_name,
          getStatusLabel(r.student.status),
          r.student.major_intake || r.student.course_intake || '',
          cpsVal,
          r.totalYesCount,
          r.retakeYesCount,
        ];

        leftValues.forEach((val, idx) => {
          const colIdx = idx + 1;
          const cell = svRow.getCell(colIdx);
          cell.value = val;
          cell.font = {
            name: 'Arial',
            size: 9,
            bold: colIdx === 2 || colIdx === 8,
            color: { argb: 'FF111827' },
          };
          cell.alignment = {
            horizontal:
              colIdx === 1 || colIdx === 7 || colIdx === 8 || colIdx === 9
                ? 'center'
                : 'left',
            vertical: 'middle',
          };
          cell.border = {
            top: THIN_GRAY_BORDER_SIDE,
            bottom: THIN_GRAY_BORDER_SIDE,
            left: THIN_GRAY_BORDER_SIDE,
            right:
              colIdx === FIXED_LEFT_COLS_COUNT
                ? MEDIUM_DIVIDER_BORDER_SIDE
                : THIN_GRAY_BORDER_SIDE,
          };
        });

        sortedColumns.forEach((col, idx) => {
          const colIdx = FIXED_LEFT_COLS_COUNT + 1 + idx;
          const cellResult = r.cells.get(col.code);
          const styled = getMatrixCellStyleAndText(cellResult);
          const cell = svRow.getCell(colIdx);
          cell.value = styled.text;
          cell.font = {
            name: 'Arial',
            size: 9,
            bold: styled.bold,
            color: { argb: styled.fontArgb },
          };
          if (styled.fillArgb) {
            cell.fill = {
              type: 'pattern',
              pattern: 'solid',
              fgColor: { argb: styled.fillArgb },
            };
          }
          cell.alignment = { horizontal: 'center', vertical: 'middle' };
          cell.border = STANDARD_BORDER;
        });
      }
    }
  }

  // --- Summary Rows at Bottom (outlineLevel = 0) ---
  const grandTotalYes = rows.reduce((sum, r) => sum + r.totalYesCount, 0);
  const grandTotalRetake = rows.reduce((sum, r) => sum + r.retakeYesCount, 0);
  const grandTotalElective = rows.reduce(
    (sum, r) => sum + (r.totalElectiveCount || 0),
    0
  );

  const summaryYesRow = wsMatrix.getRow(currentRowNum++);
  summaryYesRow.outlineLevel = 0;
  summaryYesRow.height = 20;
  wsMatrix.mergeCells(summaryYesRow.number, 1, summaryYesRow.number, 4);
  summaryYesRow.getCell(1).value = 'TOTAL (Mandatory / Path)';
  summaryYesRow.getCell(6).value = 'Total Mandatory Eligible (YES):';
  summaryYesRow.getCell(8).value = grandTotalYes;
  summaryYesRow.getCell(9).value = grandTotalRetake;

  for (let c = 1; c <= FIXED_LEFT_COLS_COUNT; c++) {
    const cell = summaryYesRow.getCell(c);
    cell.font = { name: 'Arial', size: 9, bold: true, color: { argb: 'FF111827' } };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFF2F2F2' },
    };
    cell.alignment = {
      horizontal: c === 1 || c === 6 ? 'left' : 'center',
      vertical: 'middle',
    };
    cell.border = {
      top: MEDIUM_DIVIDER_BORDER_SIDE,
      bottom: THIN_GRAY_BORDER_SIDE,
      left: THIN_GRAY_BORDER_SIDE,
      right:
        c === FIXED_LEFT_COLS_COUNT
          ? MEDIUM_DIVIDER_BORDER_SIDE
          : THIN_GRAY_BORDER_SIDE,
    };
  }

  sortedColumns.forEach((col, idx) => {
    const colIdx = FIXED_LEFT_COLS_COUNT + 1 + idx;
    const cell = summaryYesRow.getCell(colIdx);
    cell.value = col.totalYesCount;
    cell.font = { name: 'Arial', size: 9, bold: true, color: { argb: 'FF006100' } };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFF2F2F2' },
    };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = {
      top: MEDIUM_DIVIDER_BORDER_SIDE,
      bottom: THIN_GRAY_BORDER_SIDE,
      left: THIN_GRAY_BORDER_SIDE,
      right: THIN_GRAY_BORDER_SIDE,
    };
  });

  const summaryElectiveRow = wsMatrix.getRow(currentRowNum++);
  summaryElectiveRow.outlineLevel = 0;
  summaryElectiveRow.height = 20;
  wsMatrix.mergeCells(
    summaryElectiveRow.number,
    1,
    summaryElectiveRow.number,
    4
  );
  summaryElectiveRow.getCell(1).value = 'TOTAL (Elective)';
  summaryElectiveRow.getCell(6).value = 'Total Elective Eligible:';
  summaryElectiveRow.getCell(8).value = grandTotalElective;

  for (let c = 1; c <= FIXED_LEFT_COLS_COUNT; c++) {
    const cell = summaryElectiveRow.getCell(c);
    cell.font = { name: 'Arial', size: 9, bold: true, color: { argb: 'FF1F4E79' } };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFF2F2F2' },
    };
    cell.alignment = {
      horizontal: c === 1 || c === 6 ? 'left' : 'center',
      vertical: 'middle',
    };
    cell.border = {
      top: THIN_GRAY_BORDER_SIDE,
      bottom: MEDIUM_DIVIDER_BORDER_SIDE,
      left: THIN_GRAY_BORDER_SIDE,
      right:
        c === FIXED_LEFT_COLS_COUNT
          ? MEDIUM_DIVIDER_BORDER_SIDE
          : THIN_GRAY_BORDER_SIDE,
    };
  }

  sortedColumns.forEach((col, idx) => {
    const colIdx = FIXED_LEFT_COLS_COUNT + 1 + idx;
    const cell = summaryElectiveRow.getCell(colIdx);
    cell.value = col.electiveCount || 0;
    cell.font = { name: 'Arial', size: 9, bold: true, color: { argb: 'FF1F4E79' } };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFF2F2F2' },
    };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = {
      top: THIN_GRAY_BORDER_SIDE,
      bottom: MEDIUM_DIVIDER_BORDER_SIDE,
      left: THIN_GRAY_BORDER_SIDE,
      right: THIN_GRAY_BORDER_SIDE,
    };
  });

  // Note: autoFilter on Planning_Matrix is intentionally omitted because
  // Excel's AutoFilter breaks/hides 2-level Ngành/Intake outline group rows when filtering.

  // =========================================================================
  // SHEET 2: Flat_List
  // =========================================================================
  const wsFlat = workbook.addWorksheet('Flat_List');
  const flatHeaders = [
    'Kỳ tổ chức',
    'Mã môn',
    'Tên môn học',
    'Khoa',
    'Số tín chỉ (CPS)',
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
    'CPS tích lũy (Pass)',
    'CPS đang học (giả định Pass)',
    'Treat',
    'Kết quả đánh giá',
    'Phân loại',
    'Chi tiết điều kiện',
  ];

  const flatHeaderRow = wsFlat.addRow(flatHeaders);
  flatHeaderRow.height = 22;
  flatHeaderRow.eachCell((cell) => {
    cell.font = { name: 'Arial', size: 9, bold: true, color: { argb: 'FF1F2937' } };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFE5E7EB' },
    };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.border = STANDARD_BORDER;
  });

  const flatMaxLens = new Array<number>(flatHeaders.length).fill(0);

  for (const r of rows) {
    for (const c of columns) {
      const cell = r.cells.get(c.code);
      if (!cell || cell.status === 'IRRELEVANT') continue;

      const rowVals: Array<string | number> = [
        formattedTermLabel,
        c.code,
        c.name,
        c.faculty,
        c.cps,
        r.student.student_code,
        r.student.full_name,
        r.student.student_login,
        getStatusLabel(r.student.status),
        r.student.major_intake || r.student.course_intake,
        formatSemester(r.student.intake_course || r.student.intake) || '—',
        formatSemester(cell.planDone || r.planDone) || '—',
        cell.isCurrentRightPathway
          ? `${formatSemester(cell.currentOccur || formattedTermShort)} (right pathway)`
          : formatSemester(cell.currentOccur || formattedTermShort),
        cell.soonestAfter && cell.soonestAfter !== '—'
          ? cell.isSoonestRightPathway
            ? `${formatSemester(cell.soonestAfter)} (right pathway)`
            : formatSemester(cell.soonestAfter)
          : '—',
        r.cpsDisplay ||
          (r.studyingCPS ? `${r.earnedCPS} + ${r.studyingCPS}` : `${r.earnedCPS}`),
        r.earnedCPS,
        r.studyingCPS || 0,
        cell.treat || '—',
        cell.status === 'YES'
          ? 'ĐỦ ĐIỀU KIỆN (YES)'
          : cell.status === 'ELECTIVE'
          ? 'ĐỦ ĐIỀU KIỆN (ELECTIVE)'
          : cell.status === 'NO'
          ? 'CHƯA ĐỦ ĐK (NO)'
          : cell.status === 'EXEMPTED'
          ? 'MIỄN MÔN (EXEMPTED)'
          : cell.status === 'DONE'
          ? 'ĐÃ HOÀN THÀNH'
          : 'ĐANG HỌC',
        cell.status === 'EXEMPTED'
          ? 'Miễn môn (Exempted)'
          : cell.reasonLabel ||
            (cell.status === 'DONE'
              ? 'Đã học'
              : cell.status === 'STUDYING'
              ? 'Đang học'
              : '—'),
        cell.details,
      ];

      const added = wsFlat.addRow(rowVals);
      added.height = 17;
      for (let i = 0; i < rowVals.length; i++) {
        const sLen = String(rowVals[i] ?? '').length;
        if (sLen > flatMaxLens[i]) flatMaxLens[i] = sLen;
        const cCell = added.getCell(i + 1);
        cCell.font = { name: 'Arial', size: 9, color: { argb: 'FF111827' } };
        cCell.alignment = {
          horizontal:
            i === 4 || i === 15 || i === 16 || i === 17 ? 'center' : 'left',
          vertical: 'middle',
        };
        cCell.border = STANDARD_BORDER;
      }
    }
  }

  autoFitSheetColumns(wsFlat, flatHeaders, flatMaxLens, 10, 46);
  wsFlat.views = [{ state: 'frozen', ySplit: 1, showGridLines: true }];
  wsFlat.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: flatHeaders.length },
  };

  // =========================================================================
  // SHEET 3: Subject_Report
  // =========================================================================
  const wsDemand = workbook.addWorksheet('Subject_Report');
  const demandHeaders = [
    'Kỳ tổ chức',
    'Mã môn',
    'Tên môn học',
    'Khoa',
    'Số tín chỉ',
    'Loại',
    'Category',
    'Tiên quyết',
    'Nguồn lộ trình',
    'Tổng SV Đủ ĐK bắt buộc (YES)',
    'Số SV Đủ ĐK tự chọn (Elective)',
    'Tổng SV có thể xếp (YES + Elective)',
    'Trong đó Học lại sau fail',
    'Theo lộ trình chuẩn',
    'Số SV Chưa đủ ĐK (NO)',
    'Số SV Đã học trước đó',
    'Số SV Đang học',
    'Khuyến nghị Academic',
  ];

  const demandHeaderRow = wsDemand.addRow(demandHeaders);
  demandHeaderRow.height = 24;
  demandHeaderRow.eachCell((cell) => {
    cell.font = { name: 'Arial', size: 9, bold: true, color: { argb: 'FF1F2937' } };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFE5E7EB' },
    };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.border = STANDARD_BORDER;
  });

  const demandMaxLens = new Array<number>(demandHeaders.length).fill(0);

  for (const c of columns) {
    let recommendation = 'Đủ điều kiện mở lớp';
    if (c.totalYesCount === 0 && (c.electiveCount || 0) === 0) {
      recommendation = 'Không có SV đủ ĐK (Không nên mở)';
    } else if (c.totalYesCount === 0 && (c.electiveCount || 0) > 0) {
      recommendation = `Chỉ có SV tự chọn (${c.electiveCount} Elective), không có nhu cầu bắt buộc`;
    } else if (c.totalYesCount < 10) {
      recommendation = 'Nguy cơ thiếu sĩ số (Xem xét ghép hoặc mở lớp nhỏ)';
    } else if (c.totalYesCount >= 25) {
      recommendation = 'Nhu cầu cao (Cân nhắc mở 2 lớp)';
    }

    const rowVals: Array<string | number> = [
      formattedTermLabel,
      c.code,
      c.name,
      c.faculty,
      c.cps,
      c.type,
      c.category,
      c.requisites,
      (c.sheetSources || []).join(', '),
      c.totalYesCount,
      c.electiveCount || 0,
      c.totalYesCount + (c.electiveCount || 0),
      c.retakeCount,
      c.sequenceCount,
      c.totalNoCount,
      c.doneCount,
      c.studyingCount,
      recommendation,
    ];

    const added = wsDemand.addRow(rowVals);
    added.height = 18;
    for (let i = 0; i < rowVals.length; i++) {
      const sLen = String(rowVals[i] ?? '').length;
      if (sLen > demandMaxLens[i]) demandMaxLens[i] = sLen;
      const dCell = added.getCell(i + 1);
      dCell.font = { name: 'Arial', size: 9, color: { argb: 'FF111827' } };
      dCell.alignment = {
        horizontal:
          i === 4 || (i >= 9 && i <= 16) ? 'center' : 'left',
        vertical: 'middle',
      };
      dCell.border = STANDARD_BORDER;
    }
  }

  autoFitSheetColumns(wsDemand, demandHeaders, demandMaxLens, 10, 48);
  wsDemand.views = [{ state: 'frozen', ySplit: 1, showGridLines: true }];
  wsDemand.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: demandHeaders.length },
  };

  // =========================================================================
  // SHEET 4: Note (Legend)
  // =========================================================================
  const wsLegend = workbook.addWorksheet('Note');
  wsLegend.getColumn(1).width = 22;
  wsLegend.getColumn(2).width = 22;
  wsLegend.getColumn(3).width = 58;

  const titleRow = wsLegend.addRow([
    `COURSE PLANNING MATRIX LEGEND (${formattedTermLabel} · Intake Latest ${formattedIntakeLatest})`,
  ]);
  titleRow.height = 24;
  wsLegend.mergeCells(1, 1, 1, 3);
  titleRow.getCell(1).font = {
    name: 'Arial',
    size: 11,
    bold: true,
    color: { argb: 'FF111827' },
  };
  titleRow.getCell(1).alignment = { horizontal: 'left', vertical: 'middle' };

  wsLegend.addRow([]);

  const legendHeader = wsLegend.addRow([
    'Sample Cell in Matrix',
    'Status Label',
    'Description',
  ]);
  legendHeader.height = 20;
  legendHeader.eachCell((cell) => {
    cell.font = { name: 'Arial', size: 9, bold: true, color: { argb: 'FF1F2937' } };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFE5E7EB' },
    };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = STANDARD_BORDER;
  });

  const legendItems: Array<{
    sampleText: string;
    label: string;
    description: string;
    fillArgb: string;
    fontArgb: string;
    bold: boolean;
  }> = [
    {
      sampleText: 'Can choose',
      label: 'Can choose',
      description: 'Eligible (outside current intake term pathway)',
      fillArgb: 'FFC6EFCE',
      fontArgb: 'FF006100',
      bold: false,
    },
    {
      sampleText: 'Right path',
      label: 'Right path',
      description: 'Eligible on current right pathway (isCurrentRightPathway = true)',
      fillArgb: 'FF2E7D32',
      fontArgb: 'FFFFFFFF',
      bold: true,
    },
    {
      sampleText: 'Re-study',
      label: 'Re-study',
      description: 'Eligible retake after prior fail (YES - Học lại)',
      fillArgb: 'FFC6EFCE',
      fontArgb: 'FF006100',
      bold: false,
    },
    {
      sampleText: 'Elective',
      label: 'Elective',
      description: 'Eligible as Elective (cross-major / non-mandatory)',
      fillArgb: 'FF1F4E79',
      fontArgb: 'FFFFFFFF',
      bold: false,
    },
    {
      sampleText: 'No',
      label: 'No',
      description: 'Not eligible (missing prerequisites)',
      fillArgb: 'FFC00000',
      fontArgb: 'FFFFFFFF',
      bold: false,
    },
    {
      sampleText: 'Studied',
      label: 'Studied',
      description: 'Already completed (Pass / Transfer)',
      fillArgb: 'FFFFF2CC',
      fontArgb: 'FF7F6000',
      bold: false,
    },
    {
      sampleText: 'Exempted',
      label: 'Exempted',
      description: 'Exempted from this course (Miễn môn / Exemption)',
      fillArgb: 'FF4B5563',
      fontArgb: 'FFFFFFFF',
      bold: true,
    },
    {
      sampleText: 'Studying',
      label: 'Studying',
      description: 'Currently studying this term',
      fillArgb: 'FFFFD966',
      fontArgb: 'FF7F6000',
      bold: true,
    },
  ];

  for (const item of legendItems) {
    const r = wsLegend.addRow([item.sampleText, item.label, item.description]);
    r.height = 19;

    const c1 = r.getCell(1);
    c1.font = {
      name: 'Arial',
      size: 9,
      bold: item.bold,
      color: { argb: item.fontArgb },
    };
    c1.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: item.fillArgb },
    };
    c1.alignment = { horizontal: 'center', vertical: 'middle' };
    c1.border = STANDARD_BORDER;

    const c2 = r.getCell(2);
    c2.font = { name: 'Arial', size: 9, bold: true, color: { argb: 'FF111827' } };
    c2.alignment = { horizontal: 'left', vertical: 'middle' };
    c2.border = STANDARD_BORDER;

    const c3 = r.getCell(3);
    c3.font = { name: 'Arial', size: 9, color: { argb: 'FF374151' } };
    c3.alignment = { horizontal: 'left', vertical: 'middle' };
    c3.border = STANDARD_BORDER;
  }

  wsLegend.addRow([]);
  const groupHeaderTitle = wsLegend.addRow([
    'Course Groups (Row 1)',
    'Fixed Order',
    COURSE_GROUP_ORDER.filter((g) => g !== 'KHÁC').join('  |  '),
  ]);
  groupHeaderTitle.height = 19;
  groupHeaderTitle.eachCell((cell, colNumber) => {
    cell.font = {
      name: 'Arial',
      size: 9,
      bold: colNumber === 1,
      color: { argb: 'FF1F2937' },
    };
    cell.alignment = { horizontal: 'left', vertical: 'middle' };
    cell.border = STANDARD_BORDER;
  });

  const outlineNoteRow = wsLegend.addRow([
    'Row Outline Hierarchy',
    'Levels 1 / 2 / 3',
    'Click 1 / 2 / 3 on the left Excel margin to collapse/expand: (1) Major -> (2) Intake -> (3) Student',
  ]);
  outlineNoteRow.height = 19;
  outlineNoteRow.eachCell((cell, colNumber) => {
    cell.font = {
      name: 'Arial',
      size: 9,
      bold: colNumber === 1,
      color: { argb: 'FF1F2937' },
    };
    cell.alignment = { horizontal: 'left', vertical: 'middle' };
    cell.border = STANDARD_BORDER;
  });

  return {
    workbook,
    otherFacultyCourses,
    reconciliationOk,
    reconciliationErrors,
    rightPathwayFlagUsed: 'isCurrentRightPathway',
    autoFilterEnabledOnMatrix: false,
  };
}

export async function downloadExcelJSWorkbook(
  workbook: ExcelJS.Workbook,
  fileName: string
): Promise<void> {
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}
