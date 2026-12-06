import { SheetMapping } from '../types';
import { parseSemToOrder } from './failedCourses';
import { isOjtCourse } from './ojtRules';

export interface CourseOfferingCheckResult {
  isOffered: boolean;
  cleanCode: string;
  targetTermName: string;
  offeredTerms: string[];
  reason?: string;
}

/**
 * Checks whether a course is offered / organized in a target semester column.
 * Inspects all sequence sheets, explicit term mapping, openCourses, and seasonal cadence.
 */
export function checkCourseOfferingInTerm(
  courseCode: string,
  targetTermName: string,
  sequenceSheets?: Map<string, SheetMapping>,
  currentSheetMapping?: SheetMapping | null,
  openCourses?: Set<string>
): CourseOfferingCheckResult {
  const cleanCode = (courseCode || '').trim().toUpperCase();
  const targetParsed = parseSemToOrder(targetTermName);
  const targetCode = targetParsed ? targetParsed.intakeCode.toLowerCase() : targetTermName.trim().toLowerCase();

  // 1. Elective slots and XM exemptions are always allowed in any term
  if (!cleanCode || cleanCode === 'ELECTIVE' || cleanCode.startsWith('XM')) {
    return {
      isOffered: true,
      cleanCode,
      targetTermName,
      offeredTerms: [],
    };
  }

  // 2. OJT courses can be scheduled in any eligible semester
  if (isOjtCourse(cleanCode)) {
    return {
      isOffered: true,
      cleanCode,
      targetTermName,
      offeredTerms: [],
    };
  }

  // 3. DCO courses (design/minor electives) are flexible
  if (cleanCode.startsWith('DCO')) {
    return {
      isOffered: true,
      cleanCode,
      targetTermName,
      offeredTerms: [],
    };
  }

  // 4. Collect all explicit terms offering this course across sequence sheets
  const explicitTerms = new Set<string>();
  const explicitOrders = new Set<number>();

  const allSheets = new Map<string, SheetMapping>(sequenceSheets || []);
  if (currentSheetMapping) {
    allSheets.set(currentSheetMapping.sheetCode, currentSheetMapping);
  }

  for (const sheet of allSheets.values()) {
    for (const block of Object.values(sheet.intakes)) {
      for (const termSeq of block.terms) {
        if (termSeq.courses.some((c) => c.trim().toUpperCase() === cleanCode)) {
          explicitTerms.add(termSeq.termName);
          const o = parseSemToOrder(termSeq.termName)?.order;
          if (o) explicitOrders.add(o);
        }
      }
    }
  }

  const offeredTermsList = Array.from(explicitTerms);

  // If no sequence sheet mentions this course at all
  if (offeredTermsList.length === 0) {
    if (openCourses && openCourses.has(cleanCode)) {
      return {
        isOffered: true,
        cleanCode,
        targetTermName,
        offeredTerms: [targetTermName],
      };
    }
    // Neutral fallback for uncatalogued subjects
    return {
      isOffered: true,
      cleanCode,
      targetTermName,
      offeredTerms: [],
    };
  }

  // 5. Check exact term match
  const isExactTermOffered = offeredTermsList.some((t) => {
    if (t.trim().toLowerCase() === targetTermName.trim().toLowerCase()) return true;
    const tP = parseSemToOrder(t);
    return tP && tP.intakeCode.toLowerCase() === targetCode;
  });

  if (isExactTermOffered) {
    return {
      isOffered: true,
      cleanCode,
      targetTermName,
      offeredTerms: offeredTermsList,
    };
  }

  // 6. Check seasonal match for future terms (Jan = Spring / 1, May = Summer / 5, Sep = Fall / 9)
  if (targetParsed && targetParsed.order > 0) {
    const targetSeason = ((targetParsed.order % 3) + 3) % 3;
    const seasonsOffered = new Set(Array.from(explicitOrders).map((o) => ((o % 3) + 3) % 3));

    const maxOrder = Math.max(...Array.from(explicitOrders), 0);
    if (targetParsed.order > maxOrder && seasonsOffered.has(targetSeason)) {
      return {
        isOffered: true,
        cleanCode,
        targetTermName,
        offeredTerms: offeredTermsList,
      };
    }
  }

  return {
    isOffered: false,
    cleanCode,
    targetTermName,
    offeredTerms: offeredTermsList,
    reason: `Kỳ ${targetTermName} không có kế hoạch tổ chức môn học này theo lộ trình chuẩn.`,
  };
}
