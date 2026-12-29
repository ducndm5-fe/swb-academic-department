/**
 * Student Academic Performance Report Utility
 * Generates structured metrics and formal Vietnamese narrative reports
 * strictly excluding all GC (Global Citizenship) and VOV (Vovinam / GDTC / GDQP) courses.
 */

import {
  CourseInfo,
  ExemptionEntry,
  SheetMapping,
  Student,
  TranscriptEntry,
} from '../types';
import { formatSemester } from './formatSemester';
import {
  mapMajorToSheet,
  normalizeTermToIntakeCode,
  resolveDefaultIntakeCode,
} from './mappingRules';
import { isOjtCourse } from './ojtRules';
import { calculateTermsDifference, termToOrder } from './pathwayReport';
import { isGCOrVOVCourse } from './studentProfile';

export type AcademicCategory = 'Core' | 'Major' | 'Elective' | 'OJT';

export type NormalizedAttemptStatus = 'Pass' | 'Studying' | 'Fail' | 'Transfer' | 'Exempt' | 'Other';

export interface PerformanceCourseAttempt {
  unitCode: string;
  unitName: string;
  category: AcademicCategory;
  rawCategory: string;
  termCode: string;
  termOrder: number;
  cps: number;
  markNumeric: number | null;
  markDisplay: string;
  status: NormalizedAttemptStatus;
  rawStatus: string;
  enrollmentAttempt?: string;
  convertedFrom100?: boolean;
}

export interface PerformanceTermSummary {
  termCode: string;
  termOrder: number;
  termNumberFromIntake: number | null;
  attempts: PerformanceCourseAttempt[];
  /** Unique academic unit count enrolled in this term */
  courseCount: number;
  passedCount: number;
  failedCount: number;
  studyingCount: number;
  otherCount: number;
  gradedCount: number;
  termGpa10: number | null;
  termSimpleGpa10: number | null;
  isSelected: boolean;
  isPrior: boolean;
}

export interface TermLoadBucket {
  size: number;
  label: string;
  count: number;
  terms: string[];
}

export interface CategoryBreakdownCounts {
  core: number;
  major: number;
  elective: number;
  ojt: number;
  total: number;
}

export interface PerformanceReportData {
  student: Student;
  fullName: string;
  studentCodeVn: string;
  studentCodeAu: string;
  swinEmail: string;
  intakeCode: string;
  intakeRaw: string;
  majorLabel: string;
  sheetCode: string | null;

  /** All chronological academic terms (excl. GC/VOV & placeholder rows) */
  allTerms: PerformanceTermSummary[];
  /** Available selectable terms (chronological) */
  selectableTerms: string[];
  /** Selected term code (e.g. 'Sep-26') */
  selectedTermCode: string;
  /** Selected term summary (null if student has no academic terms) */
  selectedTerm: PerformanceTermSummary | null;
  /** Selected term index counted from intake_course (1-based), or null if unavailable */
  selectedTermNumberFromIntake: number | null;
  /** Default term auto-selected when viewing this student */
  defaultTermCode: string;

  /** Terms up to & including selected term */
  termsUpToSelected: PerformanceTermSummary[];
  /** Prior terms strictly before selected term */
  priorTerms: PerformanceTermSummary[];
  /** Load histogram across all terms up to & including selected term */
  termLoadUpToSelected: {
    buckets: TermLoadBucket[];
    oneCourse: TermLoadBucket;
    twoCourse: TermLoadBucket;
    threeCourse: TermLoadBucket;
    fourPlusCourse: TermLoadBucket;
    totalTerms: number;
    totalAttempts: number;
  };
  /** Load histogram across prior terms */
  priorTermLoad: {
    buckets: TermLoadBucket[];
    oneCourse: TermLoadBucket;
    twoCourse: TermLoadBucket;
    threeCourse: TermLoadBucket;
    fourPlusCourse: TermLoadBucket;
    totalPriorTerms: number;
  };
  /** Load histogram across all terms including selected term */
  allTermLoad: {
    buckets: TermLoadBucket[];
    oneCourse: TermLoadBucket;
    twoCourse: TermLoadBucket;
    threeCourse: TermLoadBucket;
    fourPlusCourse: TermLoadBucket;
    totalTerms: number;
  };

  /** Unique academic courses studied up to & including the selected term */
  studiedCounts: CategoryBreakdownCounts;
  /** Breakdown by highest outcome among unique courses studied up to selected term */
  passedCounts: CategoryBreakdownCounts;
  studyingCounts: CategoryBreakdownCounts;
  failedCounts: CategoryBreakdownCounts;
  /** All unique courses studied across entire transcript */
  overallStudiedCounts: CategoryBreakdownCounts;

  /** Cumulative pass/fail stats up to & including selected term (excl. GC/VOV) */
  cumulativeOutcomes: {
    /** All attempts up to & including selected term (incl. studying) */
    totalAttempts: number;
    /** Decided attempts (Pass/Transfer/Exempt + Fail) */
    decidedAttempts: number;
    passedAttempts: number;
    failedAttempts: number;
    studyingAttempts: number;
    otherAttempts: number;
    passRatePct: number;
    failRatePct: number;
    failedUnits: Array<{ unitCode: string; unitName: string; termCode: string; markDisplay: string }>;
    /** Unique subject outcomes up to & including selected term (best outcome per subject) */
    uniqueTotal: number;
    uniquePassed: number;
    uniqueFailed: number;
    uniqueStudying: number;
  };

  /** Prior terms pass/fail stats (strictly before selected term, excl. GC/VOV) */
  priorOutcomes: {
    /** Total attempts in prior terms (Pass/Transfer/Exempt + Fail + Studying/Other) */
    totalAttempts: number;
    passedAttempts: number;
    failedAttempts: number;
    studyingAttempts: number;
    otherAttempts: number;
    passRatePct: number;
    failRatePct: number;
    failedUnits: Array<{ unitCode: string; unitName: string; termCode: string; markDisplay: string }>;
    /** Unique subject outcomes in prior terms (latest/best outcome per subject) */
    uniqueTotal: number;
    uniquePassed: number;
    uniqueFailed: number;
  };

  /** Credit points progress up to & including selected term (excl. GC/VOV) */
  credits: {
    earnedCPS: number;
    studyingCPS: number;
    standardTotalCPS: number;
    completionPct: number;
  };

  /** Cumulative GPA on 10-point scale (up to & including selected term, excl. GC/VOV) */
  gpa: {
    weightedGpa10: number | null;
    simpleGpa10: number | null;
    passedOnlyWeightedGpa10: number | null;
    gradedAttemptsCount: number;
    totalAttemptsConsidered: number;
    totalGradedCredits: number;
    excludedFromGpaCount: number;
    excludedZeroPassCount: number;
    excludedNonNumericCount: number;
    excludedStudyingCount: number;
    excludedOtherStatusCount: number;
    convertedFrom100Count: number;
    highestMark: { unitCode: string; mark: number } | null;
    lowestMark: { unitCode: string; mark: number } | null;
  };

  /** Overall GPA across entire transcript (useful when viewing an older term) */
  overallWeightedGpa10: number | null;

  /** Counts of excluded rows for transparency */
  excludedGcVovCount: number;
  excludedPlaceholderCount: number;
  excludedNoTermCount: number;
  academicExemptionCount: number;

  /** Formatted Vietnamese prose helpers */
  selectedTermCoursesText: string;
  selectedTermActionVerb: string;
  narrativeParagraphs: string[];
  narrativePlainText: string;
  narrativeCompactText: string;
}

const PLACEHOLDER_TOKENS = new Set([
  '',
  '--',
  '—',
  '-',
  'n/a',
  'na',
  'null',
  'none',
  'tbd',
  'tba',
]);

function isPlaceholder(val?: string | null): boolean {
  if (!val) return true;
  return PLACEHOLDER_TOKENS.has(val.trim().toLowerCase());
}

export function normalizeAttemptStatus(rawStatus?: string | null): NormalizedAttemptStatus {
  const s = (rawStatus || '')
    .trim()
    .toLowerCase()
    .replace(/[-_]/g, ' ')
    .replace(/\s+/g, ' ');

  if (s === 'pass' || s === 'passed') return 'Pass';
  if (s === 'transfer') return 'Transfer';
  if (s === 'exemption' || s === 'exempt') return 'Exempt';
  if (s === 'studying' || s === 'enrolled' || s === 'in progress') return 'Studying';
  if (s === 'fail' || s === 'failed') return 'Fail';
  return 'Other';
}

function parseNumericMark(
  rawMark?: string | number | null
): { mark10: number | null; display: string; convertedFrom100: boolean } {
  if (rawMark === null || rawMark === undefined) {
    return { mark10: null, display: '—', convertedFrom100: false };
  }
  const str = String(rawMark).trim();
  if (isPlaceholder(str)) {
    return { mark10: null, display: '—', convertedFrom100: false };
  }
  const cleaned = str.replace(/,/g, '.');
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0) {
    return { mark10: null, display: str, convertedFrom100: false };
  }
  if (num > 10 && num <= 100) {
    const converted = num / 10;
    return {
      mark10: converted,
      display: converted.toFixed(2),
      convertedFrom100: true,
    };
  }
  if (num > 100) {
    return { mark10: null, display: str, convertedFrom100: false };
  }
  return {
    mark10: num,
    display: num.toFixed(2),
    convertedFrom100: false,
  };
}

function resolveSwinEmail(student: Student): string {
  const auId = (student.student_code_au || '').trim();
  if (auId && !isPlaceholder(auId)) {
    return `${auId}@student.swin.edu.au`;
  }
  const directEmail = (student.email || '').trim();
  if (directEmail.toLowerCase().includes('@student.swin.edu.au')) {
    return directEmail;
  }
  if (directEmail.toLowerCase().includes('@swin.edu.au')) {
    return directEmail;
  }
  const login = (student.student_login || '').trim();
  if (login) {
    return `${login}@student.swin.edu.au`;
  }
  return directEmail || (student.personal_email || '').trim() || 'Not available';
}

function resolveAcademicCategory(
  unitCode: string,
  rawCategory: string,
  courseCatalog?: Map<string, CourseInfo>,
  sequenceCoreCodes?: Set<string>,
  sequenceMajorCodes?: Set<string>
): AcademicCategory {
  const code = unitCode.trim().toUpperCase();
  if (isOjtCourse(code)) return 'OJT';

  const cat = (rawCategory || '').trim().toUpperCase();
  if (cat === 'CORE' || cat.includes('CORE')) return 'Core';
  if (cat === 'MAJOR' || cat.includes('MAJOR')) return 'Major';
  if (cat === 'ELECTIVE' || cat.includes('ELECTIVE')) return 'Elective';

  if (sequenceCoreCodes?.has(code)) return 'Core';
  if (sequenceMajorCodes?.has(code)) return 'Major';

  const catalogType = (courseCatalog?.get(code)?.type || '').trim().toUpperCase();
  if (catalogType.includes('CORE')) return 'Core';
  if (catalogType.includes('ELECTIVE')) return 'Elective';
  if (catalogType) return 'Major';

  return 'Elective';
}

function buildLoadHistogram(terms: PerformanceTermSummary[]) {
  const bySize = new Map<number, string[]>();
  for (const term of terms) {
    if (term.courseCount <= 0) continue;
    if (!bySize.has(term.courseCount)) {
      bySize.set(term.courseCount, []);
    }
    bySize.get(term.courseCount)!.push(term.termCode);
  }

  // Always include 1, 2, 3 subjects (even if 0), plus any exact higher counts (4, 5, ...)
  const sizes = new Set<number>([1, 2, 3, ...bySize.keys()]);
  const sortedSizes = Array.from(sizes).sort((a, b) => a - b);

  const buckets: TermLoadBucket[] = sortedSizes.map((size) => {
    const bucketTerms = bySize.get(size) || [];
    return {
      size,
      label: size === 1 ? '1 subject' : `${size} subjects`,
      count: bucketTerms.length,
      terms: bucketTerms,
    };
  });

  const bucketFor = (size: number): TermLoadBucket =>
    buckets.find((b) => b.size === size) || {
      size,
      label: size === 1 ? '1 subject' : `${size} subjects`,
      count: 0,
      terms: [],
    };

  const fourPlusTerms = buckets.filter((b) => b.size >= 4).flatMap((b) => b.terms);
  const fourPlusCourse: TermLoadBucket = {
    size: 4,
    label: '4+ subjects',
    count: fourPlusTerms.length,
    terms: fourPlusTerms,
  };

  return {
    buckets,
    oneCourse: bucketFor(1),
    twoCourse: bucketFor(2),
    threeCourse: bucketFor(3),
    fourPlusCourse,
  };
}

function emptyCounts(): CategoryBreakdownCounts {
  return { core: 0, major: 0, elective: 0, ojt: 0, total: 0 };
}

function addToCounts(counts: CategoryBreakdownCounts, category: AcademicCategory) {
  if (category === 'Core') counts.core += 1;
  else if (category === 'Major') counts.major += 1;
  else if (category === 'OJT') counts.ojt += 1;
  else counts.elective += 1;
  counts.total += 1;
}

function statusPriority(status: NormalizedAttemptStatus): number {
  switch (status) {
    case 'Pass':
    case 'Transfer':
    case 'Exempt':
      return 3;
    case 'Studying':
      return 2;
    case 'Fail':
      return 1;
    default:
      return 0;
  }
}

function isPassedStatus(status: NormalizedAttemptStatus): boolean {
  return status === 'Pass' || status === 'Transfer' || status === 'Exempt';
}

function computeGpaMetrics(attempts: PerformanceCourseAttempt[]) {
  let weightedSum = 0;
  let totalCredits = 0;
  let simpleSum = 0;
  let gradedCount = 0;
  let passedWeightedSum = 0;
  let passedCredits = 0;
  let excludedZeroPassCount = 0;
  let excludedNonNumericCount = 0;
  let excludedStudyingCount = 0;
  let excludedOtherStatusCount = 0;
  let convertedFrom100Count = 0;
  let highestMark: { unitCode: string; mark: number } | null = null;
  let lowestMark: { unitCode: string; mark: number } | null = null;

  for (const a of attempts) {
    // GPA rule: ONLY include Failed attempts (numeric mark) and Passed attempts with non-zero mark (> 0).
    // Pass with mark 0 (non-GPA / pass-only units), Transfer, Exempt, Studying, and non-numeric marks are excluded.
    const isFailWithMark = a.status === 'Fail' && a.markNumeric !== null;
    const isNonZeroPass = a.status === 'Pass' && a.markNumeric !== null && a.markNumeric > 0;

    if (isFailWithMark || isNonZeroPass) {
      const weight = a.cps > 0 ? a.cps : 12.5;
      weightedSum += a.markNumeric! * weight;
      totalCredits += weight;
      simpleSum += a.markNumeric!;
      gradedCount += 1;
      if (a.convertedFrom100) convertedFrom100Count += 1;

      if (!highestMark || a.markNumeric! > highestMark.mark) {
        highestMark = { unitCode: a.unitCode, mark: a.markNumeric! };
      }
      if (!lowestMark || a.markNumeric! < lowestMark.mark) {
        lowestMark = { unitCode: a.unitCode, mark: a.markNumeric! };
      }

      if (isNonZeroPass) {
        passedWeightedSum += a.markNumeric! * weight;
        passedCredits += weight;
      }
    } else if (a.status === 'Pass' && a.markNumeric === 0) {
      excludedZeroPassCount += 1;
    } else if (a.status === 'Studying') {
      excludedStudyingCount += 1;
    } else if (a.markNumeric === null) {
      excludedNonNumericCount += 1;
    } else {
      // Transfer / Exempt / Other status with numeric mark
      excludedOtherStatusCount += 1;
    }
  }

  const totalAttemptsConsidered = attempts.length;
  const excludedFromGpaCount = totalAttemptsConsidered - gradedCount;

  return {
    weightedGpa10: totalCredits > 0 ? weightedSum / totalCredits : null,
    simpleGpa10: gradedCount > 0 ? simpleSum / gradedCount : null,
    passedOnlyWeightedGpa10: passedCredits > 0 ? passedWeightedSum / passedCredits : null,
    gradedAttemptsCount: gradedCount,
    totalAttemptsConsidered,
    totalGradedCredits: totalCredits,
    excludedFromGpaCount,
    excludedZeroPassCount,
    excludedNonNumericCount,
    excludedStudyingCount,
    excludedOtherStatusCount,
    convertedFrom100Count,
    highestMark,
    lowestMark,
  };
}

export function formatEnglishList(items: string[]): string {
  const clean = items.map((s) => s.trim()).filter(Boolean);
  if (clean.length === 0) return '';
  if (clean.length === 1) return clean[0];
  if (clean.length === 2) return `${clean[0]} and ${clean[1]}`;
  return `${clean.slice(0, -1).join(', ')}, and ${clean[clean.length - 1]}`;
}

function pluralizeTerm(count: number): string {
  return count === 1 ? 'term' : 'terms';
}

function pluralizeSubject(count: number): string {
  return count === 1 ? 'subject' : 'subjects';
}

function formatLoadBucketTextEn(bucket: TermLoadBucket): string {
  const subjectLabel = bucket.size === 1 ? '1 subject' : `${bucket.size} subjects`;
  const termWord = pluralizeTerm(bucket.count);
  if (bucket.count <= 0) return `0 terms with ${subjectLabel}`;
  return `${bucket.count} ${termWord} with ${subjectLabel} (${bucket.terms.join(', ')})`;
}

export function buildPerformanceReport(params: {
  student: Student;
  transcripts: TranscriptEntry[];
  exemptions?: ExemptionEntry[];
  courseCatalog?: Map<string, CourseInfo>;
  sequenceSheets?: Map<string, SheetMapping>;
  selectedTermCode?: string | null;
}): PerformanceReportData {
  const {
    student,
    transcripts,
    exemptions = [],
    courseCatalog,
    sequenceSheets,
    selectedTermCode: requestedTermCode,
  } = params;

  const fullName = (student.full_name || '').trim() || student.student_code;
  const studentCodeVn = (student.student_code || '').trim();
  const studentCodeAu = (student.student_code_au || '').trim() || 'Chưa có';
  const swinEmail = resolveSwinEmail(student);

  const intakeRaw = (student.intake_course || student.intake || '').trim();
  const intakeCode =
    normalizeTermToIntakeCode(intakeRaw) ||
    (intakeRaw && !isPlaceholder(intakeRaw) ? formatSemester(intakeRaw) : '') ||
    'Chưa rõ';

  const sheetMatch = mapMajorToSheet(
    student.course_intake,
    student.major_intake,
    student.curriculum
  );
  const sheetMapping =
    sheetMatch.sheetCode && sequenceSheets ? sequenceSheets.get(sheetMatch.sheetCode) : undefined;
  const resolvedBlockCode = sheetMapping ? resolveDefaultIntakeCode(student, sheetMapping) : null;
  const sequenceCoreCodes = new Set<string>();
  const sequenceMajorCodes = new Set<string>();

  if (sheetMapping && resolvedBlockCode && sheetMapping.intakes[resolvedBlockCode]) {
    for (const termSeq of sheetMapping.intakes[resolvedBlockCode].terms) {
      for (const rawCode of termSeq.courses) {
        const clean = rawCode.trim().toUpperCase();
        if (!clean || clean.includes('ELECTIVE') || clean.includes('SUBJECT') || isOjtCourse(clean)) {
          continue;
        }
        const cType = (courseCatalog?.get(clean)?.type || '').toUpperCase();
        if (cType.includes('CORE')) sequenceCoreCodes.add(clean);
        else sequenceMajorCodes.add(clean);
      }
    }
  }

  const majorLabel =
    student.major_intake || student.course_intake || student.curriculum || 'Chưa xác định ngành';

  // 1. Filter out GC/VOV and placeholder rows; normalize academic attempts
  let excludedGcVovCount = 0;
  let excludedPlaceholderCount = 0;
  let excludedNoTermCount = 0;
  const validAttempts: PerformanceCourseAttempt[] = [];

  for (const t of transcripts) {
    const unitCode = (t.unit_code || '').trim().toUpperCase();
    const rawCat = (t.category || '').trim();
    const catalogInfo = courseCatalog?.get(unitCode);
    const unitName = (t.unit_name || catalogInfo?.name || unitCode).trim();

    if (isGCOrVOVCourse(unitCode, rawCat, unitName)) {
      excludedGcVovCount += 1;
      continue;
    }

    const status = normalizeAttemptStatus(t.status);
    const { mark10, display: markDisplay, convertedFrom100 } = parseNumericMark(t.mark);
    const formattedTerm = !isPlaceholder(t.subject_semester)
      ? formatSemester(t.subject_semester)
      : '';
    const termOrder = formattedTerm ? termToOrder(formattedTerm) : 0;

    // Exclude un-enrolled template rows like COS40005 '--', '--', null term
    if (status === 'Other' && mark10 === null && termOrder <= 0) {
      excludedPlaceholderCount += 1;
      continue;
    }

    if (termOrder <= 0) {
      excludedNoTermCount += 1;
      continue;
    }

    const category = resolveAcademicCategory(
      unitCode,
      rawCat,
      courseCatalog,
      sequenceCoreCodes,
      sequenceMajorCodes
    );

    const baseCps =
      typeof t.credit_points === 'number' && !Number.isNaN(t.credit_points) && t.credit_points > 0
        ? t.credit_points
        : catalogInfo?.cps && catalogInfo.cps > 0
        ? catalogInfo.cps
        : 12.5;
    const cps = category === 'OJT' ? 25 : baseCps;

    validAttempts.push({
      unitCode,
      unitName,
      category,
      rawCategory: rawCat,
      termCode: formattedTerm,
      termOrder,
      cps,
      markNumeric: mark10,
      markDisplay,
      status,
      rawStatus: (t.status || '').trim(),
      enrollmentAttempt: t.no_of_enrollment,
      convertedFrom100,
    });
  }

  const academicExemptionCount = exemptions.filter(
    (ex) => !isGCOrVOVCourse(ex.subject_code, undefined, ex.subject_name)
  ).length;

  // 2. Group attempts by canonical termCode and sort chronologically
  const termBuckets = new Map<string, PerformanceCourseAttempt[]>();
  for (const a of validAttempts) {
    if (!termBuckets.has(a.termCode)) {
      termBuckets.set(a.termCode, []);
    }
    termBuckets.get(a.termCode)!.push(a);
  }

  const hasValidIntakeOrder = termToOrder(intakeCode) > 0;
  const sortedTermsRaw = Array.from(termBuckets.entries()).sort(
    ([termA, listA], [termB, listB]) => {
      const orderDiff = (listA[0]?.termOrder || termToOrder(termA)) - (listB[0]?.termOrder || termToOrder(termB));
      return orderDiff !== 0 ? orderDiff : termA.localeCompare(termB);
    }
  );

  // Determine default term:
  // 1) Latest term with any 'Studying' course
  // 2) Otherwise latest term with any academic course
  let defaultTermCode = '';
  for (let i = sortedTermsRaw.length - 1; i >= 0; i--) {
    const [termCode, attempts] = sortedTermsRaw[i];
    if (attempts.some((a) => a.status === 'Studying')) {
      defaultTermCode = termCode;
      break;
    }
  }
  if (!defaultTermCode && sortedTermsRaw.length > 0) {
    defaultTermCode = sortedTermsRaw[sortedTermsRaw.length - 1][0];
  }

  const selectableTerms = sortedTermsRaw.map(([termCode]) => termCode);
  const selectedTermCode =
    requestedTermCode && selectableTerms.includes(requestedTermCode)
      ? requestedTermCode
      : defaultTermCode;
  const selectedTermOrder = selectedTermCode ? termToOrder(selectedTermCode) : 0;

  const allTerms: PerformanceTermSummary[] = sortedTermsRaw.map(([termCode, attempts]) => {
    const termOrder = attempts[0]?.termOrder || termToOrder(termCode);
    const termNumberFromIntake = hasValidIntakeOrder
      ? calculateTermsDifference(intakeCode, termCode) + 1
      : null;

    // Sort attempts inside term cleanly by category then code
    const sortedAttempts = [...attempts].sort((a, b) => {
      const catRank = (c: AcademicCategory) => (c === 'Core' ? 0 : c === 'Major' ? 1 : c === 'OJT' ? 2 : 3);
      const rDiff = catRank(a.category) - catRank(b.category);
      return rDiff !== 0 ? rDiff : a.unitCode.localeCompare(b.unitCode);
    });

    const uniqueCodes = new Set(sortedAttempts.map((a) => a.unitCode));
    let passedCount = 0;
    let failedCount = 0;
    let studyingCount = 0;
    let otherCount = 0;
    for (const a of sortedAttempts) {
      if (isPassedStatus(a.status)) passedCount += 1;
      else if (a.status === 'Fail') failedCount += 1;
      else if (a.status === 'Studying') studyingCount += 1;
      else otherCount += 1;
    }

    const termGpa = computeGpaMetrics(sortedAttempts);

    return {
      termCode,
      termOrder,
      termNumberFromIntake,
      attempts: sortedAttempts,
      courseCount: uniqueCodes.size,
      passedCount,
      failedCount,
      studyingCount,
      otherCount,
      gradedCount: termGpa.gradedAttemptsCount,
      termGpa10: termGpa.weightedGpa10,
      termSimpleGpa10: termGpa.simpleGpa10,
      isSelected: termCode === selectedTermCode,
      isPrior: selectedTermOrder > 0 && termOrder < selectedTermOrder,
    };
  });

  const selectedTerm = allTerms.find((t) => t.termCode === selectedTermCode) || null;
  const selectedTermNumberFromIntake = selectedTerm?.termNumberFromIntake ?? null;
  const termsUpToSelected =
    selectedTermOrder > 0 ? allTerms.filter((t) => t.termOrder <= selectedTermOrder) : allTerms;
  const priorTerms = allTerms.filter((t) => t.isPrior);

  // 3. Load histograms
  const upToSelectedLoadRaw = buildLoadHistogram(termsUpToSelected);
  const priorLoadRaw = buildLoadHistogram(priorTerms);
  const allLoadRaw = buildLoadHistogram(allTerms);

  // 4. Unique courses studied up to & including selected term
  const attemptsUpToSelected = selectedTermOrder > 0
    ? validAttempts.filter((a) => a.termOrder <= selectedTermOrder)
    : validAttempts;

  const uniqueUpToSelected = new Map<
    string,
    { category: AcademicCategory; status: NormalizedAttemptStatus }
  >();
  for (const a of attemptsUpToSelected) {
    const existing = uniqueUpToSelected.get(a.unitCode);
    if (!existing || statusPriority(a.status) >= statusPriority(existing.status)) {
      uniqueUpToSelected.set(a.unitCode, {
        category: existing?.category || a.category,
        status: a.status,
      });
    }
  }

  const studiedCounts = emptyCounts();
  const passedCounts = emptyCounts();
  const studyingCounts = emptyCounts();
  const failedCounts = emptyCounts();

  for (const entry of uniqueUpToSelected.values()) {
    addToCounts(studiedCounts, entry.category);
    if (isPassedStatus(entry.status)) addToCounts(passedCounts, entry.category);
    else if (entry.status === 'Studying') addToCounts(studyingCounts, entry.category);
    else if (entry.status === 'Fail') addToCounts(failedCounts, entry.category);
  }

  // Overall unique studied counts across entire transcript
  const uniqueOverall = new Map<string, AcademicCategory>();
  for (const a of validAttempts) {
    if (!uniqueOverall.has(a.unitCode)) uniqueOverall.set(a.unitCode, a.category);
  }
  const overallStudiedCounts = emptyCounts();
  for (const cat of uniqueOverall.values()) {
    addToCounts(overallStudiedCounts, cat);
  }

  // 5. Cumulative pass/fail summary (up to & including selected term)
  let cumTotalAttempts = 0;
  let cumPassedAttempts = 0;
  let cumFailedAttempts = 0;
  let cumStudyingAttempts = 0;
  let cumOtherAttempts = 0;
  const cumFailedUnits: Array<{
    unitCode: string;
    unitName: string;
    termCode: string;
    markDisplay: string;
  }> = [];
  const cumUniqueMap = new Map<string, NormalizedAttemptStatus>();

  for (const term of termsUpToSelected) {
    for (const a of term.attempts) {
      cumTotalAttempts += 1;
      if (isPassedStatus(a.status)) cumPassedAttempts += 1;
      else if (a.status === 'Fail') {
        cumFailedAttempts += 1;
        cumFailedUnits.push({
          unitCode: a.unitCode,
          unitName: a.unitName,
          termCode: term.termCode,
          markDisplay: a.markDisplay,
        });
      } else if (a.status === 'Studying') cumStudyingAttempts += 1;
      else cumOtherAttempts += 1;

      const prev = cumUniqueMap.get(a.unitCode);
      if (!prev || statusPriority(a.status) >= statusPriority(prev)) {
        cumUniqueMap.set(a.unitCode, a.status);
      }
    }
  }

  let cumUniquePassed = 0;
  let cumUniqueFailed = 0;
  let cumUniqueStudying = 0;
  for (const status of cumUniqueMap.values()) {
    if (isPassedStatus(status)) cumUniquePassed += 1;
    else if (status === 'Fail') cumUniqueFailed += 1;
    else if (status === 'Studying') cumUniqueStudying += 1;
  }

  const cumDecidedAttempts = cumPassedAttempts + cumFailedAttempts;
  const cumPassRatePct =
    cumDecidedAttempts > 0 ? Math.round((cumPassedAttempts / cumDecidedAttempts) * 1000) / 10 : 0;
  const cumFailRatePct =
    cumDecidedAttempts > 0 ? Math.round((cumFailedAttempts / cumDecidedAttempts) * 1000) / 10 : 0;

  // 5b. Prior terms pass/fail summary (strictly before selected term, retained for reference)
  let priorTotalAttempts = 0;
  let priorPassedAttempts = 0;
  let priorFailedAttempts = 0;
  let priorStudyingAttempts = 0;
  let priorOtherAttempts = 0;
  const priorFailedUnits: Array<{
    unitCode: string;
    unitName: string;
    termCode: string;
    markDisplay: string;
  }> = [];
  const priorUniqueMap = new Map<string, NormalizedAttemptStatus>();

  for (const term of priorTerms) {
    for (const a of term.attempts) {
      priorTotalAttempts += 1;
      if (isPassedStatus(a.status)) priorPassedAttempts += 1;
      else if (a.status === 'Fail') {
        priorFailedAttempts += 1;
        priorFailedUnits.push({
          unitCode: a.unitCode,
          unitName: a.unitName,
          termCode: term.termCode,
          markDisplay: a.markDisplay,
        });
      } else if (a.status === 'Studying') priorStudyingAttempts += 1;
      else priorOtherAttempts += 1;

      const prev = priorUniqueMap.get(a.unitCode);
      if (!prev || statusPriority(a.status) >= statusPriority(prev)) {
        priorUniqueMap.set(a.unitCode, a.status);
      }
    }
  }

  let priorUniquePassed = 0;
  let priorUniqueFailed = 0;
  for (const status of priorUniqueMap.values()) {
    if (isPassedStatus(status)) priorUniquePassed += 1;
    else if (status === 'Fail') priorUniqueFailed += 1;
  }

  const priorPassRatePct =
    priorTotalAttempts > 0 ? Math.round((priorPassedAttempts / priorTotalAttempts) * 1000) / 10 : 0;
  const priorFailRatePct =
    priorTotalAttempts > 0 ? Math.round((priorFailedAttempts / priorTotalAttempts) * 1000) / 10 : 0;

  // 5c. Earned / Studying CPS up to & including selected term (unique academic units)
  const uniqueCpsMap = new Map<string, { cps: number; status: NormalizedAttemptStatus }>();
  for (const a of attemptsUpToSelected) {
    const prev = uniqueCpsMap.get(a.unitCode);
    if (!prev || statusPriority(a.status) >= statusPriority(prev.status)) {
      uniqueCpsMap.set(a.unitCode, { cps: a.cps, status: a.status });
    }
  }
  let earnedCPS = 0;
  let studyingCPS = 0;
  for (const entry of uniqueCpsMap.values()) {
    if (isPassedStatus(entry.status)) earnedCPS += entry.cps;
    else if (entry.status === 'Studying') studyingCPS += entry.cps;
  }
  const standardTotalCPS = 300;
  const completionPct = Math.min(100, Math.round((earnedCPS / standardTotalCPS) * 1000) / 10);

  // 6. Cumulative GPA (up to & including selected term, and overall)
  const gpa = computeGpaMetrics(attemptsUpToSelected);
  const overallGpa = computeGpaMetrics(validAttempts);

  // 7. Narrative prose formatting (detailed formal English)
  const formatOrdinal = (n: number): string => {
    const mod100 = n % 100;
    if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
    switch (n % 10) {
      case 1:
        return `${n}st`;
      case 2:
        return `${n}nd`;
      case 3:
        return `${n}rd`;
      default:
        return `${n}th`;
    }
  };

  const selectedTermCourseLabels = (selectedTerm?.attempts || []).map((a) => {
    const statusDetail =
      a.status === 'Studying'
        ? 'currently studying'
        : a.markNumeric !== null
        ? `${a.status}, mark ${a.markDisplay}/10`
        : a.status;
    return `${a.unitCode} - ${a.unitName} (${a.category}, ${a.cps} CPS, ${statusDetail})`;
  });
  const selectedTermCoursesText = formatEnglishList(selectedTermCourseLabels);
  const selectedTermHasStudying = (selectedTerm?.attempts || []).some((a) => a.status === 'Studying');
  const selectedTermActionVerb = selectedTermHasStudying ? 'is enrolled in' : 'completed/attempted';

  const programText = student.course_intake
    ? student.major_intake
      ? `${student.course_intake}, majoring in ${student.major_intake}`
      : student.course_intake
    : majorLabel;

  const statusText = (student.status || '').trim() || 'Active';

  const narrativeParagraphs: string[] = [];

  // Paragraph 1: Student identity & enrollment profile
  narrativeParagraphs.push(
    `Student ${fullName} (Swinburne Vietnam ID: ${studentCodeVn}; Swinburne Australia ID: ${studentCodeAu}; email: ${swinEmail}) is enrolled in the ${programText} program with a course intake of ${intakeCode} (current cohort status: ${statusText}).`
  );

  // Paragraph 2: Cumulative enrollment load history (including selected term)
  if (termsUpToSelected.length > 0) {
    const loadParts = upToSelectedLoadRaw.buckets.map((bucket) => formatLoadBucketTextEn(bucket));
    const avgLoad = (cumTotalAttempts / termsUpToSelected.length).toFixed(1);
    narrativeParagraphs.push(
      `Up to ${selectedTermCode}, across ${termsUpToSelected.length} academic ${pluralizeTerm(termsUpToSelected.length)} (excluding VOV and GC subjects), the student took an average of ${avgLoad} subjects per term, including ${formatEnglishList(loadParts)}.`
    );
  } else {
    narrativeParagraphs.push(
      `No degree-level academic terms have been recorded for this student yet (excluding VOV and GC subjects).`
    );
  }

  // Paragraph 3: Course category breakdown & credit progress
  const catParts = [
    `${studiedCounts.core} Core ${pluralizeSubject(studiedCounts.core)} (${passedCounts.core} passed, ${studyingCounts.core} studying, ${failedCounts.core} failed)`,
    `${studiedCounts.major} Major ${pluralizeSubject(studiedCounts.major)} (${passedCounts.major} passed, ${studyingCounts.major} studying, ${failedCounts.major} failed)`,
    `${studiedCounts.elective} Elective ${pluralizeSubject(studiedCounts.elective)} (${passedCounts.elective} passed, ${studyingCounts.elective} studying, ${failedCounts.elective} failed)`,
  ];
  if (studiedCounts.ojt > 0) {
    catParts.push(
      `${studiedCounts.ojt} OJT placement ${pluralizeSubject(studiedCounts.ojt)} (${passedCounts.ojt} passed, ${studyingCounts.ojt} studying, ${failedCounts.ojt} failed)`
    );
  }
  const earnedCpsStr = Number.isInteger(earnedCPS) ? String(earnedCPS) : earnedCPS.toFixed(1);
  const studyingCpsStr = Number.isInteger(studyingCPS) ? String(studyingCPS) : studyingCPS.toFixed(1);
  narrativeParagraphs.push(
    `As of ${selectedTermCode || 'the current term'}, the student has attempted a total of ${studiedCounts.total} unique academic ${pluralizeSubject(studiedCounts.total)} (excluding VOV and GC), comprising ${formatEnglishList(catParts)}. In terms of credit progress, the student has earned ${earnedCpsStr} / ${standardTotalCPS} CPS (${completionPct}% of standard degree requirements)${studyingCPS > 0 ? `, with an additional ${studyingCpsStr} CPS currently in progress` : ''}.`
  );

  // Paragraph 4: Selected term detail
  if (selectedTerm) {
    const termOrderLabel =
      selectedTermNumberFromIntake !== null && selectedTermNumberFromIntake > 0
        ? `the ${formatOrdinal(selectedTermNumberFromIntake)} term since the ${intakeCode} course intake`
        : selectedTermNumberFromIntake !== null && selectedTermNumberFromIntake <= 0
        ? `a term preceding the ${intakeCode} course intake`
        : `a term whose order relative to the course intake cannot be determined`;
    narrativeParagraphs.push(
      `In ${selectedTerm.termCode} (${termOrderLabel}), the student ${selectedTermActionVerb} ${selectedTerm.courseCount} academic ${pluralizeSubject(selectedTerm.courseCount)}: ${selectedTermCoursesText}.`
    );
  }

  // Paragraph 5: Cumulative pass/fail performance (up to & including selected term)
  if (termsUpToSelected.length > 0 && cumDecidedAttempts > 0) {
    const inProgressNote =
      cumStudyingAttempts > 0
        ? `, with ${cumStudyingAttempts} ${pluralizeSubject(cumStudyingAttempts)} currently in progress (${cumTotalAttempts} total attempts)`
        : '';
    const uniqueSuffix =
      cumUniqueMap.size !== cumTotalAttempts
        ? ` On a unique-subject basis, the student has cleared ${cumUniquePassed}/${cumUniqueMap.size} subjects, with ${cumUniqueFailed}/${cumUniqueMap.size} still unpassed.`
        : '';
    const failedDetail =
      cumFailedUnits.length > 0
        ? ` Failed ${pluralizeSubject(cumFailedUnits.length)}: ${formatEnglishList(
            cumFailedUnits.map(
              (u) => `${u.unitCode} - ${u.unitName} (${u.termCode}, mark ${u.markDisplay})`
            )
          )}.`
        : ` The student has recorded no failed academic subjects.`;
    narrativeParagraphs.push(
      `Up to ${selectedTermCode} (across ${termsUpToSelected.length} academic ${pluralizeTerm(termsUpToSelected.length)}), the student achieved ${cumPassedAttempts}/${cumDecidedAttempts} passed attempts (${cumPassRatePct}%) and ${cumFailedAttempts}/${cumDecidedAttempts} failed attempts (${cumFailRatePct}%)${inProgressNote}.${uniqueSuffix}${failedDetail}`
    );
  } else {
    narrativeParagraphs.push(
      `No completed pass/fail outcomes are recorded yet up to ${selectedTermCode || 'the current term'} (excluding VOV and GC subjects).`
    );
  }

  // Paragraph 6: Cumulative GPA on 10-point scale (Fail + Pass with mark > 0 only)
  if (gpa.weightedGpa10 !== null) {
    const avgNoteParts: string[] = [];
    if (gpa.simpleGpa10 !== null && Math.abs(gpa.simpleGpa10 - gpa.weightedGpa10) >= 0.005) {
      avgNoteParts.push(`unweighted average ${gpa.simpleGpa10.toFixed(2)}/10`);
    }
    if (gpa.passedOnlyWeightedGpa10 !== null && cumFailedAttempts > 0) {
      avgNoteParts.push(`passed-subjects-only GPA ${gpa.passedOnlyWeightedGpa10.toFixed(2)}/10`);
    }
    if (gpa.highestMark && gpa.lowestMark) {
      avgNoteParts.push(
        `highest mark ${gpa.highestMark.mark.toFixed(2)} (${gpa.highestMark.unitCode}), lowest mark ${gpa.lowestMark.mark.toFixed(2)} (${gpa.lowestMark.unitCode})`
      );
    }
    const extraGpaNote = avgNoteParts.length > 0 ? `; ${avgNoteParts.join('; ')}` : '';

    const exclusionReasons: string[] = [];
    if (gpa.excludedZeroPassCount > 0) {
      exclusionReasons.push(`${gpa.excludedZeroPassCount} Pass with mark 0`);
    }
    if (gpa.excludedOtherStatusCount > 0) {
      exclusionReasons.push(`${gpa.excludedOtherStatusCount} Transfer/Exempt/other`);
    }
    if (gpa.excludedNonNumericCount > 0) {
      exclusionReasons.push(`${gpa.excludedNonNumericCount} non-numeric/no mark`);
    }
    if (gpa.excludedStudyingCount > 0) {
      exclusionReasons.push(`${gpa.excludedStudyingCount} currently studying`);
    }
    const excludedText =
      gpa.excludedFromGpaCount > 0
        ? ` ${gpa.excludedFromGpaCount}/${gpa.totalAttemptsConsidered} academic ${pluralizeSubject(gpa.totalAttemptsConsidered)} attempted so far are not counted in GPA${exclusionReasons.length > 0 ? ` (${exclusionReasons.join(', ')})` : ''}.`
        : ` 0/${gpa.totalAttemptsConsidered} academic subjects attempted so far are excluded from GPA.`;

    narrativeParagraphs.push(
      `The cumulative credit-weighted GPA through the end of ${selectedTermCode || 'the current term'} is ${gpa.weightedGpa10.toFixed(2)}/10 across ${gpa.gradedAttemptsCount} graded academic ${pluralizeSubject(gpa.gradedAttemptsCount)} (${gpa.totalGradedCredits} CPS graded${extraGpaNote}). Note: GPA is calculated only from Failed subjects and Passed subjects with a non-zero mark (> 0).${excludedText} All VOV and GC subjects are strictly excluded.`
    );
  } else {
    narrativeParagraphs.push(
      `No eligible Failed subjects or Passed subjects with a non-zero mark (> 0) are currently available to compute a cumulative GPA on the 10-point scale (${gpa.excludedFromGpaCount}/${gpa.totalAttemptsConsidered} academic subjects attempted so far are not counted in GPA; VOV and GC subjects are excluded).`
    );
  }

  const narrativePlainText = narrativeParagraphs.join('\n\n');
  const narrativeCompactText = narrativeParagraphs.join(' ');

  return {
    student,
    fullName,
    studentCodeVn,
    studentCodeAu,
    swinEmail,
    intakeCode,
    intakeRaw,
    majorLabel,
    sheetCode: sheetMatch.sheetCode,
    allTerms,
    selectableTerms,
    selectedTermCode,
    selectedTerm,
    selectedTermNumberFromIntake,
    defaultTermCode,
    termsUpToSelected,
    priorTerms,
    termLoadUpToSelected: {
      ...upToSelectedLoadRaw,
      totalTerms: termsUpToSelected.length,
      totalAttempts: cumTotalAttempts,
    },
    priorTermLoad: {
      ...priorLoadRaw,
      totalPriorTerms: priorTerms.length,
    },
    allTermLoad: {
      ...allLoadRaw,
      totalTerms: allTerms.length,
    },
    studiedCounts,
    passedCounts,
    studyingCounts,
    failedCounts,
    overallStudiedCounts,
    cumulativeOutcomes: {
      totalAttempts: cumTotalAttempts,
      decidedAttempts: cumDecidedAttempts,
      passedAttempts: cumPassedAttempts,
      failedAttempts: cumFailedAttempts,
      studyingAttempts: cumStudyingAttempts,
      otherAttempts: cumOtherAttempts,
      passRatePct: cumPassRatePct,
      failRatePct: cumFailRatePct,
      failedUnits: cumFailedUnits,
      uniqueTotal: cumUniqueMap.size,
      uniquePassed: cumUniquePassed,
      uniqueFailed: cumUniqueFailed,
      uniqueStudying: cumUniqueStudying,
    },
    priorOutcomes: {
      totalAttempts: priorTotalAttempts,
      passedAttempts: priorPassedAttempts,
      failedAttempts: priorFailedAttempts,
      studyingAttempts: priorStudyingAttempts,
      otherAttempts: priorOtherAttempts,
      passRatePct: priorPassRatePct,
      failRatePct: priorFailRatePct,
      failedUnits: priorFailedUnits,
      uniqueTotal: priorUniqueMap.size,
      uniquePassed: priorUniquePassed,
      uniqueFailed: priorUniqueFailed,
    },
    credits: {
      earnedCPS,
      studyingCPS,
      standardTotalCPS,
      completionPct,
    },
    gpa,
    overallWeightedGpa10: overallGpa.weightedGpa10,
    excludedGcVovCount,
    excludedPlaceholderCount,
    excludedNoTermCount,
    academicExemptionCount,
    selectedTermCoursesText,
    selectedTermActionVerb,
    narrativeParagraphs,
    narrativePlainText,
    narrativeCompactText,
  };
}
