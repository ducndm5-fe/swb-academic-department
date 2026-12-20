/**
 * Utility functions for analyzing failed courses, calculating next upcoming terms,
 * and evaluating retake eligibility across students.
 */

import * as XLSX from 'xlsx';
import {
  Student,
  TranscriptEntry,
  CourseInfo,
  SheetMapping,
  PreTermFailEntry,
  FailedCourseRecord,
  ExemptionEntry,
} from '../types';
import { getStatusLabel, mapMajorToSheet } from './mappingRules';
import { evaluatePrerequisites } from './prerequisiteEngine';
import { formatSemester } from './formatSemester';

export interface SemesterInfo {
  order: number;
  label: string;
  intakeCode: string;
}

/**
 * Normalizes and converts any semester representation to a chronological numeric order
 * (e.g. Fall2026 -> 2026*12 + 9 = 24321; Jan-27 -> 2027*12 + 1 = 24325)
 */
export function parseSemToOrder(s: string | undefined | null): SemesterInfo | null {
  if (!s) return null;
  const str = s.trim();
  let year = 0;
  let month = 0;

  // Format 1: 2026-09-01 or 2026-09
  const dateMatch = str.match(/^(\d{4})-(\d{2})/);
  if (dateMatch) {
    year = parseInt(dateMatch[1], 10);
    month = parseInt(dateMatch[2], 10);
  }

  // Format 2: Fall2026, Spring2025, Summer2024
  if (!year) {
    const nameMatch = str.match(/^(Fall|Spring|Summer)\s*(\d{4}|\d{2})/i);
    if (nameMatch) {
      const season = nameMatch[1].toLowerCase();
      let y = parseInt(nameMatch[2], 10);
      if (y < 100) y += 2000;
      year = y;
      if (season === 'spring') month = 1;
      else if (season === 'summer') month = 5;
      else if (season === 'fall') month = 9;
    }
  }

  // Format 3: Sep-26, Jan-25, May-27
  if (!year) {
    const codeMatch = str.match(/^(Jan|May|Sep)\s*-?\s*(\d{4}|\d{2})/i);
    if (codeMatch) {
      const season = codeMatch[1].toLowerCase();
      let y = parseInt(codeMatch[2], 10);
      if (y < 100) y += 2000;
      year = y;
      if (season === 'jan') month = 1;
      else if (season === 'may') month = 5;
      else if (season === 'sep') month = 9;
    }
  }

  if (year > 0 && month > 0) {
    const seasonName = month === 1 ? 'Spring' : month === 5 ? 'Summer' : 'Fall';
    const shortSeason = month === 1 ? 'Jan' : month === 5 ? 'May' : 'Sep';
    const yy = String(year).slice(-2);
    return {
      order: year * 12 + month,
      label: `${seasonName}${year}`,
      intakeCode: `${shortSeason}-${yy}`,
    };
  }

  return null;
}

/**
 * Extracts and sorts unique semesters present in transcripts (Newest to Oldest)
 */
export function getUniqueSemesters(
  transcripts: TranscriptEntry[],
  preTermFails: PreTermFailEntry[] = []
): string[] {
  const semSet = new Set<string>();

  for (const t of transcripts) {
    if (t.subject_semester && t.subject_semester !== '--' && t.subject_semester !== 'Semester') {
      const parsed = parseSemToOrder(t.subject_semester);
      if (parsed) {
        semSet.add(parsed.label);
      }
    }
  }

  for (const p of preTermFails) {
    if (p.preterm) {
      const parsed = parseSemToOrder(p.preterm);
      if (parsed) semSet.add(parsed.label);
    }
    if (p.semester && p.year) {
      const parsed = parseSemToOrder(`${p.semester}${p.year}`);
      if (parsed) semSet.add(parsed.label);
    }
  }

  // Always include current canonical semesters if none found
  if (semSet.size === 0) {
    semSet.add('Fall2026');
    semSet.add('Summer2026');
    semSet.add('Spring2026');
  }

  // Sort descending by order
  return Array.from(semSet).sort((a, b) => {
    const ordA = parseSemToOrder(a)?.order ?? 0;
    const ordB = parseSemToOrder(b)?.order ?? 0;
    return ordB - ordA;
  });
}

/**
 * Calculates the next upcoming term for a course based on sequence mapping sheets
 */
export function findNearestUpcomingTerm(
  courseCode: string,
  student: Student | undefined,
  currentSemester: string,
  sequenceSheets: Map<string, SheetMapping>,
  openCourses: Set<string>
): { termText: string; isCurrentlyOpen: boolean; note?: string } {
  const cleanCode = courseCode.toUpperCase();

  /*
  // Disabled openCourses check so that upcoming term is determined strictly by sequence mapping timetable
  if (openCourses.has(cleanCode)) {
    return {
      termText: 'Đang mở kỳ này',
      isCurrentlyOpen: true,
      note: 'Có lớp đang mở trong Course list',
    };
  }
  */

  const currentOrder = parseSemToOrder(currentSemester)?.order ?? 0;

  // 2. Identify student primary sheet
  let primarySheetCode: string | null = null;
  if (student) {
    const mapped = mapMajorToSheet(
      student.course_intake,
      student.major_intake,
      student.curriculum
    );
    primarySheetCode = mapped.sheetCode;
  }

  interface Candidate {
    order: number;
    label: string;
    intakeCode: string;
    sheet: string;
    isPrimary: boolean;
  }

  const candidates: Candidate[] = [];

  // Search in primary sheet first
  if (primarySheetCode && sequenceSheets.has(primarySheetCode)) {
    const sheetMapping = sequenceSheets.get(primarySheetCode)!;
    for (const block of Object.values(sheetMapping.intakes)) {
      for (const term of block.terms) {
        if (term.courses.some((c) => c.toUpperCase() === cleanCode)) {
          const tOrder = parseSemToOrder(term.termName);
          if (tOrder && tOrder.order > currentOrder) {
            candidates.push({
              ...tOrder,
              sheet: primarySheetCode,
              isPrimary: true,
            });
          }
        }
      }
    }
  }

  // If not found in primary sheet, search all sequence sheets (shared core/elective)
  if (candidates.length === 0) {
    for (const [sCode, sheetMapping] of sequenceSheets.entries()) {
      for (const block of Object.values(sheetMapping.intakes)) {
        for (const term of block.terms) {
          if (term.courses.some((c) => c.toUpperCase() === cleanCode)) {
            const tOrder = parseSemToOrder(term.termName);
            if (tOrder && tOrder.order > currentOrder) {
              candidates.push({
                ...tOrder,
                sheet: sCode,
                isPrimary: false,
              });
            }
          }
        }
      }
    }
  }

  if (candidates.length > 0) {
    // Sort to find the earliest upcoming term
    candidates.sort((a, b) => a.order - b.order);
    const earliest = candidates[0];
    const sheetTag = earliest.isPrimary ? '' : ` (${earliest.sheet})`;
    return {
      termText: `${formatSemester(earliest.intakeCode || earliest.label)}${sheetTag}`,
      isCurrentlyOpen: false,
      note: earliest.isPrimary
        ? `Theo lộ trình ${earliest.sheet}`
        : `Môn mở chung lộ trình ${earliest.sheet}`,
    };
  }

  return {
    termText: 'Không thấy trên lộ trình',
    isCurrentlyOpen: false,
    note: 'Không xuất hiện trên 7 sheet khung lộ trình',
  };
}

/**
 * Builds the complete list of failed course records for the cohort
 */
export function buildFailedCourseRecords(
  transcripts: TranscriptEntry[],
  studentMap: Map<string, Student>,
  transcriptsByStudent: Map<string, TranscriptEntry[]>,
  courseCatalog: Map<string, CourseInfo>,
  sequenceSheets: Map<string, SheetMapping>,
  openCourses: Set<string>,
  preTermFails: PreTermFailEntry[] = [],
  currentSemester = 'Fall2026',
  exemptionsByStudent?: Map<string, ExemptionEntry[]>
): FailedCourseRecord[] {
  const records: FailedCourseRecord[] = [];
  const seenKeys = new Set<string>();

  // 1. Process fails from Aca. trans
  for (const t of transcripts) {
    const sLower = (t.status || '').trim().toLowerCase();
    if (sLower !== 'fail' && sLower !== 'failed') continue;

    const studentCode = t.std_id_vn.toUpperCase();
    const courseCode = t.unit_code.toUpperCase();
    const sem = t.subject_semester || 'Unknown';
    const key = `${studentCode}_${courseCode}_${sem}`;

    if (seenKeys.has(key)) continue;
    seenKeys.add(key);

    const student = studentMap.get(studentCode);
    const catalogCourse = courseCatalog.get(courseCode);
    const allStudentAttempts = transcriptsByStudent.get(studentCode) || [];

    const studentExemptions = exemptionsByStudent?.get(studentCode) || [];
    const hasExemption = studentExemptions.some(
      (ex) => !ex.isXM && ex.subject_code.toUpperCase() === courseCode
    );

    // Check retake status
    const hasPassedInTranscript = allStudentAttempts.some((a) => {
      const codeMatches = a.unit_code.toUpperCase() === courseCode;
      const st = (a.status || '').toLowerCase();
      return codeMatches && (st === 'pass' || st === 'transfer' || st === 'passed');
    });

    const hasPassedLater = hasPassedInTranscript || hasExemption;

    const isStudyingNow =
      !hasPassedLater &&
      allStudentAttempts.some((a) => {
        const codeMatches = a.unit_code.toUpperCase() === courseCode;
        const st = (a.status || '').toLowerCase();
        return codeMatches && (st === 'studying' || st === 'enrolled');
      });

    let retakeStatus: FailedCourseRecord['retakeStatus'] = 'PENDING';
    let retakeStatusLabel: FailedCourseRecord['retakeStatusLabel'] = 'Pending';

    if (hasExemption) {
      retakeStatus = 'PASSED_LATER';
      retakeStatusLabel = 'Exempted (Credit Exemption)';
    } else if (hasPassedLater) {
      retakeStatus = 'PASSED_LATER';
      retakeStatusLabel = 'Passed later';
    } else if (isStudyingNow) {
      retakeStatus = 'CURRENTLY_STUDYING';
      retakeStatusLabel = 'Currently retaking';
    }

    // Check prerequisite eligibility
    const completedSet = new Set<string>();
    const studyingSet = new Set<string>();
    const failedSet = new Set<string>();
    let totalEarnedCPS = 0;
    let totalStudyingCPS = 0;

    for (const a of allStudentAttempts) {
      const c = a.unit_code.toUpperCase();
      const sClean = (a.status || '').trim().toLowerCase().replace(/[-_]/g, ' ').replace(/\s+/g, ' ');
      const cat = (a.category || '').toUpperCase();
      const cps = typeof a.credit_points === 'number' ? a.credit_points : 12.5;

      if (sClean === 'pass' || sClean === 'transfer' || sClean === 'passed' || sClean === 'exemption' || sClean === 'exempt') {
        completedSet.add(c);
        if (cat !== 'GC' && !c.startsWith('GC') && !c.startsWith('VOV')) {
          totalEarnedCPS += cps;
        }
      } else if (sClean === 'studying' || sClean === 'enrolled' || sClean === 'in progress') {
        studyingSet.add(c);
        if (cat !== 'GC' && !c.startsWith('GC') && !c.startsWith('VOV')) {
          totalStudyingCPS += cps;
        }
      } else if (sClean === 'fail' || sClean === 'failed') {
        failedSet.add(c);
      }
    }

    // Include exemptions in completed set and earned CPS
    for (const ex of studentExemptions) {
      if (!ex.isXM) {
        completedSet.add(ex.subject_code.toUpperCase());
        if (ex.number_credit > 0 && !ex.subject_code.startsWith('VOV') && !ex.subject_code.startsWith('GC')) {
          totalEarnedCPS += ex.number_credit;
        }
      } else if (ex.number_credit > 0) {
        totalEarnedCPS += ex.number_credit;
      }
    }

    const evalResult = evaluatePrerequisites(
      courseCode,
      catalogCourse?.requisites,
      completedSet,
      studyingSet,
      failedSet,
      totalEarnedCPS,
      courseCatalog,
      totalStudyingCPS
    );

    // Calculate upcoming term
    const upcoming = findNearestUpcomingTerm(
      courseCode,
      student,
      currentSemester,
      sequenceSheets,
      openCourses
    );

    // Category / Type resolution
    let finalCategory = (t.category || '').trim().toUpperCase();
    if (!finalCategory || finalCategory === '--') {
      finalCategory = (catalogCourse?.type || 'CORE').toUpperCase();
    }

    records.push({
      id: key,
      studentCode,
      fullName: student?.full_name || t.name,
      login: student?.student_login || t.user,
      studentStatus: student?.status || 'Unknown',
      major: student?.major_intake || student?.course_intake || 'Chưa phân ngành',
      courseCode,
      courseName: catalogCourse?.name || t.unit_name || courseCode,
      category: finalCategory,
      mark: t.mark || '--',
      failSemester: sem,
      enrollmentCount: t.no_of_enrollment || allStudentAttempts.filter((a) => a.unit_code.toUpperCase() === courseCode).length || 1,
      upcomingTerm: upcoming.termText,
      upcomingNote: upcoming.note,
      isCurrentlyOpen: upcoming.isCurrentlyOpen,
      retakeStatus,
      retakeStatusLabel,
      isEligibleToRetake: evalResult.isEligible,
      eligibilityReason: evalResult.summaryMessage,
      source: 'Aca. trans',
      student,
    });
  }

  // 2. Process fails from PreTerm fail sheet (if not already captured)
  for (const p of preTermFails) {
    const studentCode = p.student_code.toUpperCase();
    const courseCode = p.subject_code.toUpperCase();
    const sem = p.preterm || `${p.semester}${p.year}`;
    const key = `${studentCode}_${courseCode}_${sem}`;

    if (seenKeys.has(key)) continue;
    seenKeys.add(key);

    const student = studentMap.get(studentCode);
    const catalogCourse = courseCatalog.get(courseCode);
    const allStudentAttempts = transcriptsByStudent.get(studentCode) || [];

    const studentExemptions = exemptionsByStudent?.get(studentCode) || [];
    const hasExemption = studentExemptions.some(
      (ex) => !ex.isXM && ex.subject_code.toUpperCase() === courseCode
    );

    const hasPassedInTranscript = allStudentAttempts.some((a) => {
      const codeMatches = a.unit_code.toUpperCase() === courseCode;
      const st = (a.status || '').toLowerCase();
      return codeMatches && (st === 'pass' || st === 'transfer' || st === 'passed');
    });

    const hasPassedLater = hasPassedInTranscript || hasExemption;

    const isStudyingNow =
      !hasPassedLater &&
      allStudentAttempts.some((a) => {
        const codeMatches = a.unit_code.toUpperCase() === courseCode;
        const st = (a.status || '').toLowerCase();
        return codeMatches && (st === 'studying' || st === 'enrolled');
      });

    let retakeStatus: FailedCourseRecord['retakeStatus'] = 'PENDING';
    let retakeStatusLabel: FailedCourseRecord['retakeStatusLabel'] = 'Pending';

    if (hasExemption) {
      retakeStatus = 'PASSED_LATER';
      retakeStatusLabel = 'Exempted (Credit Exemption)';
    } else if (hasPassedLater) {
      retakeStatus = 'PASSED_LATER';
      retakeStatusLabel = 'Passed later';
    } else if (isStudyingNow) {
      retakeStatus = 'CURRENTLY_STUDYING';
      retakeStatusLabel = 'Currently retaking';
    }

    const upcoming = findNearestUpcomingTerm(
      courseCode,
      student,
      currentSemester,
      sequenceSheets,
      openCourses
    );

    records.push({
      id: key,
      studentCode,
      fullName: student?.full_name || p.student_name,
      login: student?.student_login || '',
      studentStatus: student?.status || 'Unknown',
      major: student?.major_intake || student?.course_intake || 'Chưa phân ngành',
      courseCode,
      courseName: catalogCourse?.name || p.subject_name || courseCode,
      category: (catalogCourse?.type || 'CORE').toUpperCase(),
      mark: String(p.grade || '--'),
      failSemester: sem,
      enrollmentCount: allStudentAttempts.filter((a) => a.unit_code.toUpperCase() === courseCode).length || 1,
      upcomingTerm: upcoming.termText,
      upcomingNote: upcoming.note,
      isCurrentlyOpen: upcoming.isCurrentlyOpen,
      retakeStatus,
      retakeStatusLabel,
      isEligibleToRetake: true,
      eligibilityReason: 'Đủ điều kiện đăng ký',
      source: 'PreTerm',
      student,
    });
  }

  // Sort default: fail semester newest -> oldest, then course code, then student name
  return records.sort((a, b) => {
    const ordA = parseSemToOrder(a.failSemester)?.order ?? 0;
    const ordB = parseSemToOrder(b.failSemester)?.order ?? 0;
    if (ordB !== ordA) return ordB - ordA;
    if (a.courseCode !== b.courseCode) return a.courseCode.localeCompare(b.courseCode);
    return a.fullName.localeCompare(b.fullName);
  });
}

function formatUpcomingExportTerm(raw: string): string {
  if (!raw) return '';
  if (raw.includes('Không') || raw.includes('Đang mở')) return raw;
  return formatSemester(raw) || raw;
}

/**
 * Exports the filtered failed records to an Excel (.xlsx) file
 */
export function exportFailedRecordsToExcel(
  records: FailedCourseRecord[],
  currentSemester: string
) {
  const formattedSem = formatSemester(currentSemester) || currentSemester;
  const exportData = records.map((r, idx) => ({
    STT: idx + 1,
    'Mã SV': r.studentCode,
    'Họ và tên': r.fullName,
    Username: r.login,
    'Trạng thái SV': getStatusLabel(r.studentStatus),
    'Ngành học': r.major,
    'Mã môn': r.courseCode,
    'Tên môn học': r.courseName,
    'Phân loại (Category)': r.category,
    'Điểm số': r.mark,
    'Kỳ thi rớt': formatSemester(r.failSemester) || r.failSemester,
    'Số lần ĐK': r.enrollmentCount,
    'Kỳ mở gần nhất sắp tới': formatUpcomingExportTerm(r.upcomingTerm),
    'Tình trạng xử lý': r.retakeStatusLabel,
    'Đủ ĐK học lại': r.isEligibleToRetake ? 'YES' : 'NO',
    'Lý do ĐK': r.eligibilityReason,
    'Nguồn dữ liệu': r.source,
  }));

  const ws = XLSX.utils.json_to_sheet(exportData);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'SV Fail Mon');
  XLSX.writeFile(wb, `Swinburne_SV_Fail_Mon_${formattedSem}.xlsx`);
}

/**
 * Exports the filtered failed records to a CSV file with BOM for Excel UTF-8 display
 */
export function exportFailedRecordsToCSV(
  records: FailedCourseRecord[],
  currentSemester: string
) {
  const formattedSem = formatSemester(currentSemester) || currentSemester;
  const headers = [
    'STT',
    'Mã SV',
    'Họ và tên',
    'Username',
    'Trạng thái SV',
    'Ngành học',
    'Mã môn',
    'Tên môn học',
    'Category',
    'Điểm',
    'Kỳ fail',
    'Số lần ĐK',
    'Kỳ mở gần nhất sắp tới',
    'Tình trạng xử lý',
    'Đủ ĐK học lại',
    'Lý do ĐK',
    'Nguồn',
  ];

  const escapeCSV = (str: any) => {
    const s = String(str ?? '').replace(/"/g, '""');
    return `"${s}"`;
  };

  const rows = records.map((r, idx) => [
    idx + 1,
    r.studentCode,
    r.fullName,
    r.login,
    getStatusLabel(r.studentStatus),
    r.major,
    r.courseCode,
    r.courseName,
    r.category,
    r.mark,
    formatSemester(r.failSemester) || r.failSemester,
    r.enrollmentCount,
    formatUpcomingExportTerm(r.upcomingTerm),
    r.retakeStatusLabel,
    r.isEligibleToRetake ? 'YES' : 'NO',
    r.eligibilityReason,
    r.source,
  ]);

  const csvContent =
    '\uFEFF' +
    [headers.join(','), ...rows.map((row) => row.map(escapeCSV).join(','))].join('\r\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `Swinburne_SV_Fail_Mon_${formattedSem}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
