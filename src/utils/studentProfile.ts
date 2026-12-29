import { Student, TranscriptEntry, StudentTranscriptProfile, ExemptionEntry, CourseInfo } from '../types';
import { OJT_CODE_SET } from './ojtRules';

/**
 * Universal helper to check if a subject is GC (Global Citizenship) or VOV (Vovinam / GDTC / GDQP).
 * Throughout the entire application:
 * - GC / VOV subjects ALWAYS have 0 credit points (CPS = 0)
 * - GC / VOV subjects are NEVER counted into academic subject counts (CORE, MAJOR, ELECTIVE).
 */
export function isGCOrVOVCourse(code?: string, category?: string, name?: string): boolean {
  if (!code && !category && !name) return false;
  const c = (code || '').trim().toUpperCase();
  const cat = (category || '').trim().toUpperCase();
  const n = (name || '').trim().toUpperCase();

  if (
    c.startsWith('GC') ||
    c.startsWith('VOV') ||
    c.startsWith('EGM') ||
    c.startsWith('EG') ||
    c.includes('KOALA')
  ) {
    return true;
  }
  if (
    cat === 'GC' ||
    cat === 'VOV' ||
    cat.startsWith('GC') ||
    cat.startsWith('VOV') ||
    cat.includes('PREP') ||
    cat.includes('FOUNDATION')
  ) {
    return true;
  }
  if (
    n.includes('VOVINAM') ||
    n.includes('GLOBAL CITIZENSHIP') ||
    n.includes('GDTC') ||
    n.includes('GDQP') ||
    n.includes('CÔNG DÂN TOÀN CẦU') ||
    n.includes('GIÁO DỤC THỂ CHẤT') ||
    n.includes('GIÁO DỤC QUỐC PHÒNG') ||
    n.includes('ENGLISH GYM') ||
    n.includes('ENGLISH FOR GLOBAL') ||
    n.includes('KOALA')
  ) {
    return true;
  }
  return false;
}

export function buildStudentTranscriptProfile(
  student: Student,
  transcripts: TranscriptEntry[] = [],
  exemptions: ExemptionEntry[] = [],
  _courseCatalog?: Map<string, CourseInfo>
): StudentTranscriptProfile {
  // Academic units only (CORE, MAJOR, ELECTIVE)
  const completedUnits = new Set<string>();
  const completedAcademicUnits = new Set<string>();
  const completedGcUnits = new Set<string>();
  const allCompletedUnits = new Set<string>();

  const studyingUnits = new Set<string>();
  const studyingAcademicUnits = new Set<string>();
  const studyingGcUnits = new Set<string>();

  const failedUnits = new Set<string>();
  const failedAcademicUnits = new Set<string>();
  const failedGcUnits = new Set<string>();

  const unitHistoryMap = new Map<string, TranscriptEntry[]>();
  const electiveUnitsTaken: TranscriptEntry[] = [];

  let totalEarnedCPS = 0;
  let totalStudyingCPS = 0;
  let totalExemptionCPS = 0;

  // 1. Process Academic Transcripts
  for (const t of transcripts) {
    const code = t.unit_code.toUpperCase();
    const cat = (t.category || '').toUpperCase();
    const isGcOrVov = isGCOrVOVCourse(code, cat, t.unit_name);

    // Rule: Across entire app, GC/VOV always has 0 credit points
    if (isGcOrVov) {
      t.credit_points = 0;
    }

    const baseCps = isGcOrVov
      ? 0
      : typeof t.credit_points === 'number' && !isNaN(t.credit_points) && t.credit_points > 0
      ? t.credit_points
      : 12.5;
    const cps = isGcOrVov ? 0 : OJT_CODE_SET.has(code) ? 25 : baseCps;

    // Record attempt in history
    if (!unitHistoryMap.has(code)) {
      unitHistoryMap.set(code, []);
    }
    unitHistoryMap.get(code)!.push(t);

    // Normalize status string (case-insensitive, handles "studying", "enrolled", "in progress", "in-progress", etc.)
    const sClean = (t.status || '').trim().toLowerCase().replace(/[-_]/g, ' ').replace(/\s+/g, ' ');
    const isCompleted =
      sClean === 'pass' ||
      sClean === 'transfer' ||
      sClean === 'passed' ||
      sClean === 'exemption' ||
      sClean === 'exempt';
    const isStudying =
      sClean === 'studying' ||
      sClean === 'enrolled' ||
      sClean === 'in progress';
    const isFailed =
      sClean === 'fail' ||
      sClean === 'failed';

    if (isCompleted) {
      allCompletedUnits.add(code);
      if (isGcOrVov) {
        completedGcUnits.add(code);
      } else {
        if (!completedAcademicUnits.has(code)) {
          completedAcademicUnits.add(code);
          completedUnits.add(code);
          totalEarnedCPS += cps;
        }
        if (cat === 'ELECTIVE' || cat.includes('ELECTIVE')) {
          electiveUnitsTaken.push(t);
        }
      }
    } else if (isStudying) {
      if (isGcOrVov) {
        studyingGcUnits.add(code);
      } else {
        if (!studyingAcademicUnits.has(code) && !completedAcademicUnits.has(code)) {
          studyingAcademicUnits.add(code);
          studyingUnits.add(code);
          totalStudyingCPS += cps;
        }
        if (cat === 'ELECTIVE' || cat.includes('ELECTIVE')) {
          electiveUnitsTaken.push(t);
        }
      }
    } else if (isFailed) {
      if (isGcOrVov) {
        failedGcUnits.add(code);
      } else {
        failedAcademicUnits.add(code);
        failedUnits.add(code);
      }
    }
  }

  // 2. Process Exemptions (Layer on top of Academic Transcripts)
  const realExemptions = new Map<string, ExemptionEntry>();
  const xmExemptions: ExemptionEntry[] = [];

  for (const ex of exemptions) {
    const code = (ex.subject_code || '').trim().toUpperCase();
    if (!code) continue;

    const isGcOrVov = isGCOrVOVCourse(code, undefined, ex.subject_name);
    if (isGcOrVov) {
      ex.number_credit = 0;
    }

    if (ex.isXM || code.startsWith('XM')) {
      // XM codes: Treated as Elective exemption (credit elective)
      xmExemptions.push(ex);
      if (ex.number_credit > 0) {
        totalEarnedCPS += ex.number_credit;
        totalExemptionCPS += ex.number_credit;
      }
    } else {
      // Real course code (e.g. COS30008, VOV101, etc.)
      const alreadyInRealExemptions = realExemptions.has(code);
      if (!alreadyInRealExemptions) {
        realExemptions.set(code, ex);
      }

      allCompletedUnits.add(code);

      if (isGcOrVov) {
        completedGcUnits.add(code);
        studyingGcUnits.delete(code);
        failedGcUnits.delete(code);
      } else {
        const alreadyPassedInTranscript = completedAcademicUnits.has(code);
        completedAcademicUnits.add(code);
        completedUnits.add(code);

        // Remove from failed & studying units if student failed or enrolled earlier
        failedUnits.delete(code);
        failedAcademicUnits.delete(code);
        studyingUnits.delete(code);
        studyingAcademicUnits.delete(code);

        // CPS calculation:
        // Exclude GC/VOV, and do not double count
        if (!alreadyPassedInTranscript && !alreadyInRealExemptions) {
          if (ex.number_credit > 0) {
            totalEarnedCPS += ex.number_credit;
            totalExemptionCPS += ex.number_credit;
          }
        }
      }
    }
  }

  // Ensure completed units are removed from studying and failed sets
  for (const c of completedAcademicUnits) {
    studyingUnits.delete(c);
    studyingAcademicUnits.delete(c);
    failedUnits.delete(c);
    failedAcademicUnits.delete(c);
  }
  for (const c of completedGcUnits) {
    studyingGcUnits.delete(c);
    failedGcUnits.delete(c);
  }

  const academicExemptions = exemptions.filter(
    (e) => !isGCOrVOVCourse(e.subject_code, undefined, e.subject_name)
  );

  return {
    student,
    transcripts,
    exemptions,
    completedUnits,
    allCompletedUnits,
    completedAcademicUnits,
    completedGcUnits,
    studyingUnits,
    studyingAcademicUnits,
    studyingGcUnits,
    failedUnits,
    failedAcademicUnits,
    failedGcUnits,
    unitHistoryMap,
    totalEarnedCPS,
    totalStudyingCPS,
    totalExemptionCPS,
    // CRITICAL: completedCount and studyingCount ONLY count CORE, MAJOR, ELECTIVE courses
    completedCount: completedAcademicUnits.size,
    completedAcademicCount: completedAcademicUnits.size,
    completedGcCount: completedGcUnits.size,
    studyingCount: studyingAcademicUnits.size,
    studyingAcademicCount: studyingAcademicUnits.size,
    studyingGcCount: studyingGcUnits.size,
    failedCount: failedAcademicUnits.size,
    failedAcademicCount: failedAcademicUnits.size,
    failedGcCount: failedGcUnits.size,
    exemptionCount: academicExemptions.length,
    allExemptionCount: exemptions.length,
    electiveUnitsTaken,
    xmExemptions,
    realExemptions,
  };
}
