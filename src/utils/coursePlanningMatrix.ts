/**
 * Course Planning Matrix Utility
 * Swinburne Vietnam (Da Nang)
 *
 * Implements logic for the "Course planning" (Ma trận môn × kỳ) section
 * in the "Danh mục môn & Tiên quyết" (CourseCatalogView) tab.
 *
 * Rules:
 * - Rows: unit_code from 7 sequence sheets + Minor courses (DCO...) + Added courses
 * - Sorted by Faculty: CS -> MCMN -> BUS -> Minor -> Added, then alphabetical
 * - Columns: union of all terms (Jan-YY / May-YY / Sep-YY), sorted chronologically
 * - Default display: from current term (e.g. Sep-26) to the last term available in mapping
 * - Tick rule:
 *   - Sequence sheets: course X appears in term K on intake blocks -> tick ✓
 *   - Minor: default empty, tick if added to term K in app
 *   - Added: tick if suggested_term matches term K
 */

import * as XLSX from 'xlsx';
import {
  CourseInfo,
  SheetMapping,
  AddedCourseRecord,
  RecognizedMinorDefinition,
} from '../types';
import { normalizeTermToIntakeCode, getIntakeChronologicalOrder } from './mappingRules';
import { getRuntimeMinorsCatalog } from './minorRules';
import { getLocalCache } from './addedCoursesService';

export interface CourseMatrixRow {
  code: string;
  name: string;
  faculty: string;
  group: 'CS' | 'MCMN' | 'BUS' | 'Minor' | 'Added' | string;
  groupOrder: number;
  rowType: 'path' | 'minor' | 'added';
  badge?: 'Minor' | 'Added';
  cps: number;
  requisites: string;
  sheets: Set<string>;
  // term -> map of (sheetCode -> Set of intake names)
  termOffersBySheet: Map<string, Map<string, Set<string>>>;
  // term -> summary string for tooltip
  tooltipByTerm: Map<string, string>;
  // Set of terms where course is offered
  offeredTerms: Set<string>;
  // for Added courses
  addedSuggestedTerm?: string | null;
}

export interface CoursePlanningMatrixData {
  allTerms: string[];
  currentTerm: string;
  lastTerm: string;
  rows: CourseMatrixRow[];
}

/**
 * Computes canonical "kỳ hiện tại" based on current date:
 * Jan - Apr: Jan-YY
 * May - Aug: May-YY
 * Sep - Dec: Sep-YY
 * Example: 06/11/2026 -> Sep-26
 */
export function getCurrentTermCode(refDate = new Date()): string {
  const year = refDate.getFullYear();
  const month = refDate.getMonth(); // 0 to 11
  let prefix = 'Sep';
  if (month < 4) {
    prefix = 'Jan';
  } else if (month < 8) {
    prefix = 'May';
  } else {
    prefix = 'Sep';
  }
  const yy = String(year).slice(-2);
  return `${prefix}-${yy}`;
}

/**
 * Compare two terms chronologically
 */
export function compareTerms(termA: string, termB: string): number {
  return getIntakeChronologicalOrder(termA) - getIntakeChronologicalOrder(termB);
}

/**
 * Extracts and compiles all data for the Course Planning Matrix.
 */
export function extractCoursePlanningMatrixData(
  sequenceSheets: Map<string, SheetMapping>,
  courseCatalog: Map<string, CourseInfo>,
  addedCoursesPool: AddedCourseRecord[] = [],
  customPlanningCourses: { code: string; suggested_term?: string }[] = [],
  currentTermOverride?: string,
  minorsCatalog?: RecognizedMinorDefinition[]
): CoursePlanningMatrixData {
  const currentTerm = currentTermOverride || getCurrentTermCode();
  const allTermsSet = new Set<string>();
  const courseRowsMap = new Map<string, CourseMatrixRow>();
  const effectiveMinors =
    minorsCatalog && minorsCatalog.length > 0 ? minorsCatalog : getRuntimeMinorsCatalog();
  const minorFacultyCodes = new Set(effectiveMinors.map((m) => m.code.toUpperCase()));

  // 1. Collect all terms & sequence courses from the 7 sheets
  for (const [sheetCode, sheet] of sequenceSheets.entries()) {
    // Collect term headers
    for (const rawHeader of sheet.termHeaders) {
      const normalized = normalizeTermToIntakeCode(rawHeader) || rawHeader.trim();
      if (normalized) {
        allTermsSet.add(normalized);
      }
    }

    // Inspect intake blocks
    for (const [intakeCode, block] of Object.entries(sheet.intakes)) {
      const intakeName = block.intakeRaw || `Intake ${intakeCode}`;

      for (const termSeq of block.terms) {
        const termName = normalizeTermToIntakeCode(termSeq.termName) || termSeq.termName.trim();
        if (!termName) continue;
        allTermsSet.add(termName);

        for (const rawCourse of termSeq.courses) {
          const code = rawCourse.trim().toUpperCase();
          if (
            !code ||
            code.toLowerCase().includes('subject') ||
            code.toLowerCase() === 'elective' ||
            code.startsWith('GC') ||
            code.startsWith('VOV')
          ) {
            continue;
          }

          if (!courseRowsMap.has(code)) {
            const catInfo = courseCatalog.get(code);
            const facultyRaw = catInfo?.faculty || deduceFacultyFromCode(code);
            const group = determineFacultyGroup(facultyRaw, code, false);

            courseRowsMap.set(code, {
              code,
              name: catInfo?.name || code,
              faculty: facultyRaw,
              group,
              groupOrder: getGroupOrder(group),
              rowType: 'path',
              cps: catInfo?.cps || 12.5,
              requisites: catInfo?.requisites || 'None',
              sheets: new Set(),
              termOffersBySheet: new Map(),
              tooltipByTerm: new Map(),
              offeredTerms: new Set(),
            });
          }

          const row = courseRowsMap.get(code)!;
          row.sheets.add(sheetCode);
          row.offeredTerms.add(termName);

          if (!row.termOffersBySheet.has(termName)) {
            row.termOffersBySheet.set(termName, new Map());
          }
          const sheetMap = row.termOffersBySheet.get(termName)!;
          if (!sheetMap.has(sheetCode)) {
            sheetMap.set(sheetCode, new Set());
          }
          sheetMap.get(sheetCode)!.add(intakeName);
        }
      }
    }
  }

  // 2. Incorporate Minor Courses dynamically from parsed Minor sheet
  // Ensure off-sequence Active/Replacement minor units exist as Minor rows
  const recognizedMinorCodes = new Set<string>();
  for (const minor of effectiveMinors) {
    for (const slot of minor.slots) {
      const code = slot.primaryCode.toUpperCase();
      recognizedMinorCodes.add(code);

      if (slot.primaryRow.status.trim().toLowerCase() === 'phasing out') {
        continue;
      }

      if (!courseRowsMap.has(code)) {
        const catInfo = courseCatalog.get(code);
        courseRowsMap.set(code, {
          code,
          name: slot.primaryRow.unit_name || catInfo?.name || code,
          faculty: minor.code,
          group: 'Minor',
          groupOrder: 3, // Minor group
          rowType: 'minor',
          badge: 'Minor',
          cps: slot.primaryRow.cps || catInfo?.cps || 12.5,
          requisites: slot.primaryRow.requisites || catInfo?.requisites || 'None',
          sheets: new Set(),
          termOffersBySheet: new Map(),
          tooltipByTerm: new Map(),
          offeredTerms: new Set(),
        });
      } else {
        const row = courseRowsMap.get(code)!;
        if (minorFacultyCodes.has((row.faculty || '').toUpperCase())) {
          row.rowType = 'minor';
          row.badge = 'Minor';
          row.group = 'Minor';
          row.groupOrder = 3;
        }
      }
    }
  }

  // 3. Incorporate Added Courses (from added_courses pool + courseCatalog isAdded)
  const effectiveAddedPool = addedCoursesPool.length > 0 ? addedCoursesPool : getLocalCache();
  const addedMap = new Map<string, AddedCourseRecord>();
  for (const rec of effectiveAddedPool) {
    if (rec.code) {
      addedMap.set(rec.code.trim().toUpperCase(), rec);
    }
  }

  // Check courseCatalog for any explicitly user-added off-sequence courses (excluding Minor sheet courses)
  for (const [code, info] of courseCatalog.entries()) {
    if (
      info.isAdded ||
      (info.sourceType === 'off_sequence' &&
        !recognizedMinorCodes.has(code.toUpperCase()) &&
        !minorFacultyCodes.has((info.faculty || '').toUpperCase()))
    ) {
      if (!addedMap.has(code)) {
        addedMap.set(code, {
          code,
          name: info.name,
          faculty: (info.faculty as any) || 'CS',
          requisites: info.requisites,
          cps: info.cps,
          source_type: 'off_sequence',
          suggested_term: null,
        });
      }
    }
  }

  for (const [code, rec] of addedMap.entries()) {
    const suggestedTermNorm = rec.suggested_term
      ? normalizeTermToIntakeCode(rec.suggested_term) || rec.suggested_term.trim()
      : null;

    if (!courseRowsMap.has(code)) {
      const row: CourseMatrixRow = {
        code,
        name: rec.name || code,
        faculty: rec.faculty || 'Added',
        group: 'Added',
        groupOrder: 4, // Added group
        rowType: 'added',
        badge: 'Added',
        cps: rec.cps || 12.5,
        requisites: rec.requisites || 'None',
        sheets: new Set(),
        termOffersBySheet: new Map(),
        tooltipByTerm: new Map(),
        offeredTerms: new Set(),
        addedSuggestedTerm: suggestedTermNorm,
      };

      if (suggestedTermNorm) {
        row.offeredTerms.add(suggestedTermNorm);
        row.tooltipByTerm.set(
          suggestedTermNorm,
          `${code} · ${rec.name} · ${suggestedTermNorm} · Môn Added (kỳ dự kiến mở)`
        );
      }

      courseRowsMap.set(code, row);
    } else {
      const existing = courseRowsMap.get(code)!;
      existing.badge = 'Added';
      existing.rowType = 'added';
      existing.addedSuggestedTerm = suggestedTermNorm;
      if (suggestedTermNorm) {
        existing.offeredTerms.add(suggestedTermNorm);
        existing.tooltipByTerm.set(
          suggestedTermNorm,
          `${code} · ${existing.name} · ${suggestedTermNorm} · Môn Added (kỳ dự kiến mở)`
        );
      }
    }
  }

  // Also check customPlanningCourses from app session if any
  for (const c of customPlanningCourses) {
    const code = c.code.trim().toUpperCase();
    const row = courseRowsMap.get(code);
    if (row && c.suggested_term) {
      const termNorm = normalizeTermToIntakeCode(c.suggested_term) || c.suggested_term;
      row.offeredTerms.add(termNorm);
      row.tooltipByTerm.set(
        termNorm,
        `${code} · ${row.name} · ${termNorm} · Đã thêm vào kỳ tổ chức trong ứng dụng`
      );
    }
  }

  // 4. Build tooltips for Sequence Mapping rows
  for (const row of courseRowsMap.values()) {
    if (row.rowType === 'path') {
      for (const [term, sheetMap] of row.termOffersBySheet.entries()) {
        const parts: string[] = [];
        for (const [sh, intakeSet] of sheetMap.entries()) {
          const intakeList = Array.from(intakeSet);
          parts.push(`${sh} (${intakeList.join(', ')})`);
        }
        const pathDesc = parts.length > 0 ? `Có trên path: ${parts.join('; ')}` : 'Có trên lộ trình mapping';
        row.tooltipByTerm.set(term, `${row.code} · ${row.name} · ${term} · ${pathDesc}`);
      }
    }
  }

  // 5. Sort all terms chronologically
  const sortedTerms = Array.from(allTermsSet).sort(compareTerms);

  // If no terms found, provide standard fallback terms
  const fallbackTerms = [
    'Sep-24', 'Jan-25', 'May-25', 'Sep-25', 'Jan-26', 'May-26', 'Sep-26',
    'Jan-27', 'May-27', 'Sep-27', 'Jan-28', 'May-28', 'Sep-28', 'Jan-29',
    'May-29', 'Sep-29', 'Jan-30', 'May-30'
  ];
  const finalTerms = sortedTerms.length > 0 ? sortedTerms : fallbackTerms;
  const lastTerm = finalTerms[finalTerms.length - 1] || 'May-30';

  // 6. Sort all course rows: CS -> MCMN -> BUS -> Minor -> Added, then by alphabet
  const rows = Array.from(courseRowsMap.values()).sort((a, b) => {
    if (a.groupOrder !== b.groupOrder) {
      return a.groupOrder - b.groupOrder;
    }
    return a.code.localeCompare(b.code);
  });

  return {
    allTerms: finalTerms,
    currentTerm,
    lastTerm,
    rows,
  };
}

/**
 * Determines grouping priority: CS (0) -> MCMN (1) -> BUS (2) -> Minor (3) -> Added (4)
 */
function getGroupOrder(group: string): number {
  switch (group) {
    case 'CS':
      return 0;
    case 'MCMN':
      return 1;
    case 'BUS':
      return 2;
    case 'Minor':
      return 3;
    case 'Added':
      return 4;
    default:
      return 5;
  }
}

function determineFacultyGroup(
  faculty: string,
  code: string,
  isAdded: boolean
): 'CS' | 'MCMN' | 'BUS' | 'Minor' | 'Added' {
  if (isAdded) return 'Added';
  const fUpper = faculty.toUpperCase();
  if (fUpper.startsWith('MN-')) return 'Minor';
  if (fUpper.includes('CS') || fUpper.includes('COMP')) return 'CS';
  if (fUpper.includes('MCMN') || fUpper.includes('MEDIA') || fUpper.includes('COMM')) return 'MCMN';
  if (fUpper.includes('BUS')) return 'BUS';
  return deduceFacultyFromCode(code);
}

function deduceFacultyFromCode(code: string): 'CS' | 'MCMN' | 'BUS' | 'Minor' {
  const c = code.toUpperCase();
  if (
    c.startsWith('COS') ||
    c.startsWith('SWE') ||
    c.startsWith('ICT') ||
    c.startsWith('TNE') ||
    c.startsWith('CSE')
  ) {
    return 'CS';
  }
  if (
    c.startsWith('MDA') ||
    c.startsWith('COM') ||
    c.startsWith('JOU') ||
    c.startsWith('DDD') ||
    c.startsWith('ART')
  ) {
    return 'MCMN';
  }
  return 'BUS';
}

/**
 * Evaluates whether a cell has a tick based on active filters:
 * - If sheetFilter is 'ALL':
 *   - sequence course: offered on any sheet
 *   - minor / added: offered in that term
 * - If sheetFilter is specific (e.g. 'CS-AI'):
 *   - sequence course: offered in that term on the selected sheet
 *   - minor / added: check if explicitly marked for that term
 */
export function isCellTicked(
  row: CourseMatrixRow,
  term: string,
  sheetFilter: string
): { ticked: boolean; tooltip: string } {
  if (sheetFilter === 'ALL') {
    const isOffered = row.offeredTerms.has(term);
    const tooltip = row.tooltipByTerm.get(term) || `${row.code} · ${row.name} · ${term}`;
    return { ticked: isOffered, tooltip };
  }

  // When filtered to a specific sheet (e.g. CS-AI)
  if (row.rowType === 'path') {
    const sheetOffers = row.termOffersBySheet.get(term);
    const intakes = sheetOffers?.get(sheetFilter);
    if (intakes && intakes.size > 0) {
      const intakeList = Array.from(intakes).join(', ');
      const tooltip = `${row.code} · ${row.name} · ${term} · Có trên path: ${sheetFilter} (${intakeList})`;
      return { ticked: true, tooltip };
    }
    return { ticked: false, tooltip: `${row.code} · ${row.name} · ${term}` };
  }

  // Minor or Added courses under a specific sheet filter
  if (row.rowType === 'added' || row.rowType === 'minor') {
    const isOffered = row.offeredTerms.has(term);
    const tooltip = row.tooltipByTerm.get(term) || `${row.code} · ${row.name} · ${term}`;
    return { ticked: isOffered, tooltip };
  }

  return { ticked: false, tooltip: `${row.code} · ${row.name} · ${term}` };
}

/**
 * Exports the filtered Course Planning Matrix to an Excel file (.xlsx)
 */
export function exportCoursePlanningMatrixToExcel(
  visibleTerms: string[],
  rows: CourseMatrixRow[],
  sheetFilter: string,
  filename = 'Course_Planning_Matrix.xlsx'
) {
  // Construct 2D array
  const headerRow = ['Mã môn', 'Tên môn học', 'Khoa', 'Nhóm / Phân loại', ...visibleTerms];
  const dataRows: (string | number)[][] = [headerRow];

  for (const row of rows) {
    const line: (string | number)[] = [
      row.code,
      row.name,
      row.faculty,
      row.badge ? `${row.group} (${row.badge})` : row.group,
    ];

    for (const term of visibleTerms) {
      const { ticked } = isCellTicked(row, term, sheetFilter);
      line.push(ticked ? '✓' : '');
    }

    dataRows.push(line);
  }

  // Summary Row: count of ticked courses in each column
  const summaryRow: (string | number)[] = ['Tổng môn mở', '', '', ''];
  for (const term of visibleTerms) {
    let count = 0;
    for (const row of rows) {
      if (isCellTicked(row, term, sheetFilter).ticked) {
        count++;
      }
    }
    summaryRow.push(count);
  }
  dataRows.push(summaryRow);

  const ws = XLSX.utils.aoa_to_sheet(dataRows);

  // Column width hints
  ws['!cols'] = [
    { wch: 14 }, // Code
    { wch: 36 }, // Name
    { wch: 12 }, // Faculty
    { wch: 18 }, // Group
    ...visibleTerms.map(() => ({ wch: 9 })),
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Course Planning');
  XLSX.writeFile(wb, filename);
}
