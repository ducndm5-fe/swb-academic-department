/**
 * Excel (.xlsx) Parser & Dataset Builder for Swinburne Vietnam (Da Nang)
 * 
 * Supports:
 * - FILE 1 — course_sequence_mapping.xlsx (Subj. List + CS-AI, CS-SD, MCMN-SM, MCMN-PR, BUS-BA, BUS-MKT, BUS-IB)
 * - FILE 2 — Tong_Hop_Lop_....xlsx (Std. stt, Aca. trans, Std. inf, Course list)
 * Also backward compatible with ZIP CSV archives.
 */

import * as XLSX from 'xlsx';
import {
  Student,
  TranscriptEntry,
  CourseInfo,
  SheetMapping,
  IntakeBlock,
  TermSequence,
  DatasetState,
  CurrentTermInfo,
  ExemptionEntry,
  MinorUnitRow,
  RecognizedMinorDefinition,
} from '../types';
import { normalizeTermToIntakeCode } from './mappingRules';
import { setRuntimeMinorsCatalog, syncMinorCoursesIntoCatalog } from './minorRules';
import { syncAddedCoursesIntoCatalog, getLocalCache } from './addedCoursesService';

export const SAMPLE_EXCEL_SEQ_PATH = '/assets/sample/course_sequence_mapping.xlsx';
export const SAMPLE_EXCEL_TONGHOP_PATH = '/assets/sample/Tong_Hop_Lop_Fall_2026.xlsx';

export * from './excelParsers';
import {
  parseCurrentTermFromFileName,
  parseExcelSubjectList,
  parseExcelSequenceSheet,
  parseExcelStudentStatus,
  parseExcelAcademicTranscript,
  enrichStudentsWithExcelInfo,
  parseExcelExemptions,
  parseExcelMinorSheet,
} from './excelParsers';

/**
 * Builds the complete DatasetState from 2 Excel workbooks
 */
export function buildDatasetFromWorkbooks(
  wbSeq: XLSX.WorkBook,
  wbTongHop: XLSX.WorkBook,
  isDefault = false,
  tongHopFileName?: string
): DatasetState {
  const errorMessages: string[] = [];
  const loadedSheets: string[] = [];
  const currentTermInfo = parseCurrentTermFromFileName(
    tongHopFileName || (isDefault ? 'Tong_Hop_Lop_Fall_2026.xlsx' : undefined)
  );

  // 1. Process File 1 — course_sequence_mapping.xlsx
  let courseCatalog = new Map<string, CourseInfo>();
  const sequenceSheets = new Map<string, SheetMapping>();

  // Find Subj. List
  const subjListName = wbSeq.SheetNames.find(
    (n) => n.toLowerCase().includes('subj. list') || n.toLowerCase().includes('subject')
  );

  if (subjListName) {
    const rows = XLSX.utils.sheet_to_json(wbSeq.Sheets[subjListName], { header: 1, defval: '' }) as any[][];
    courseCatalog = parseExcelSubjectList(rows);
    loadedSheets.push(`Subj. List (${courseCatalog.size} môn)`);
  } else {
    errorMessages.push('Thiếu sheet Subj. List trong file course_sequence_mapping.xlsx');
  }

  // Find sequence sheets
  const targetSheets = ['CS-AI', 'CS-SD', 'MCMN-SM', 'MCMN-PR', 'BUS-BA', 'BUS-MKT', 'BUS-IB'];
  for (const sheetName of wbSeq.SheetNames) {
    const matched = targetSheets.find((ts) => ts.toLowerCase() === sheetName.toLowerCase());
    if (matched) {
      const rows = XLSX.utils.sheet_to_json(wbSeq.Sheets[sheetName], { header: 1, defval: '' }) as any[][];
      const parsed = parseExcelSequenceSheet(matched, rows);
      if (parsed) {
        sequenceSheets.set(parsed.sheetCode, parsed);
        loadedSheets.push(`Lộ trình ${parsed.sheetCode} (${Object.keys(parsed.intakes).length} intakes)`);
      }
    }
  }

  // Parse Minor sheet (optional flat table)
  let minorRows: MinorUnitRow[] = [];
  let minorsCatalog: RecognizedMinorDefinition[] = [];
  const minorSheetName = wbSeq.SheetNames.find(
    (n) => n.trim().toLowerCase() === 'minor' || n.toLowerCase().includes('minor')
  );
  if (minorSheetName) {
    const rows = XLSX.utils.sheet_to_json(wbSeq.Sheets[minorSheetName], { header: 1, defval: '' }) as any[][];
    minorRows = parseExcelMinorSheet(rows);
    minorsCatalog = setRuntimeMinorsCatalog(minorRows);
    loadedSheets.push(`Minor (${minorsCatalog.length} minors, ${minorRows.length} dòng)`);
  } else {
    setRuntimeMinorsCatalog([]);
  }

  // 2. Process File 2 — Tong_Hop_Lop_....xlsx
  let students: Student[] = [];
  let transcripts: TranscriptEntry[] = [];

  // Sheet Std. stt
  const stdSttName = wbTongHop.SheetNames.find(
    (n) => n.toLowerCase().includes('std. stt') || n.toLowerCase().includes('status')
  );
  if (stdSttName) {
    const rows = XLSX.utils.sheet_to_json(wbTongHop.Sheets[stdSttName], { header: 1, defval: '' }) as any[][];
    students = parseExcelStudentStatus(rows);
    loadedSheets.push(`Std. stt (${students.length} SV)`);
  } else {
    errorMessages.push('Thiếu sheet Std. stt trong file Tong_Hop_Lop_....xlsx');
  }

  // Sheet Aca. trans
  const acaTransName = wbTongHop.SheetNames.find(
    (n) => n.toLowerCase().includes('aca. trans') || n.toLowerCase().includes('transcript')
  );
  if (acaTransName) {
    const rows = XLSX.utils.sheet_to_json(wbTongHop.Sheets[acaTransName], { header: 1, defval: '' }) as any[][];
    transcripts = parseExcelAcademicTranscript(rows);
    loadedSheets.push(`Aca. trans (${transcripts.length} bản ghi điểm)`);
  } else {
    errorMessages.push('Thiếu sheet Aca. trans trong file Tong_Hop_Lop_....xlsx');
  }

  // Sheet Std. inf (optional)
  const stdInfName = wbTongHop.SheetNames.find(
    (n) => n.toLowerCase().includes('std. inf') || n.toLowerCase().includes('info')
  );
  if (stdInfName && students.length > 0) {
    const rows = XLSX.utils.sheet_to_json(wbTongHop.Sheets[stdInfName], { header: 1, defval: '' }) as any[][];
    enrichStudentsWithExcelInfo(students, rows);
    loadedSheets.push('Std. inf (Đã bổ sung hồ sơ)');
  }

  // Sheet Course list (optional - currently open courses)
  const openCourses = new Set<string>();
  const courseListName = wbTongHop.SheetNames.find(
    (n) => n.toLowerCase().includes('course list') || n.toLowerCase().includes('course_list')
  );
  if (courseListName) {
    const rows = XLSX.utils.sheet_to_json(wbTongHop.Sheets[courseListName], { header: 1, defval: '' }) as any[][];
    if (rows.length > 1) {
      const headers = rows[0].map((h: any) => String(h || '').trim().toLowerCase());
      const codeIdx = headers.indexOf('subject_code');
      const idx = codeIdx >= 0 ? codeIdx : 5;
      for (let r = 1; r < rows.length; r++) {
        const val = String(rows[r]?.[idx] || '').trim().toUpperCase();
        if (val && val !== 'SUBJECT_CODE') {
          openCourses.add(val);
        }
      }
      loadedSheets.push(`Course list (${openCourses.size} môn mở kỳ này)`);
    }
  }

  // Sheet PreTerm fail (optional)
  const preTermFails: any[] = [];
  const preTermName = wbTongHop.SheetNames.find(
    (n) => n.toLowerCase().includes('preterm') || n.toLowerCase().includes('pre_term')
  );
  if (preTermName) {
    const rows = XLSX.utils.sheet_to_json(wbTongHop.Sheets[preTermName], { header: 1, defval: '' }) as any[][];
    if (rows.length > 1) {
      const headers = rows[0].map((h: any) => String(h || '').trim().toLowerCase());
      const getVal = (row: any[], name: string): string => {
        const idx = headers.indexOf(name);
        return idx >= 0 && idx < row.length ? String(row[idx] ?? '').trim() : '';
      };
      for (let r = 1; r < rows.length; r++) {
        const row = rows[r];
        if (!row || row.length < 5) continue;
        const studentCode = getVal(row, 'student_code');
        const subjectCode = getVal(row, 'subject_code') || getVal(row, 'group_name');
        if (!studentCode || !subjectCode) continue;

        preTermFails.push({
          semester: getVal(row, 'semester'),
          year: getVal(row, 'year'),
          preterm: getVal(row, 'preterm'),
          student_name: getVal(row, 'student_name'),
          student_code: studentCode,
          subject_code: subjectCode,
          subject_name: getVal(row, 'subject_name'),
          grade: getVal(row, 'grade'),
          status: getVal(row, 'status') || 'Failed',
          percent_of_absences: getVal(row, 'percent_of_absences'),
        });
      }
      if (preTermFails.length > 0) {
        loadedSheets.push(`PreTerm fail (${preTermFails.length} bản ghi fail preterm)`);
      }
    }
  }

  // Sheet Exemption (optional or present in upload)
  let exemptions: ExemptionEntry[] = [];
  const exemptionName = wbTongHop.SheetNames.find(
    (n) => n.trim().toLowerCase() === 'exemption' || n.toLowerCase().includes('exemption')
  );
  if (exemptionName) {
    const rows = XLSX.utils.sheet_to_json(wbTongHop.Sheets[exemptionName], { header: 1, defval: '' }) as any[][];
    exemptions = parseExcelExemptions(rows);
    if (exemptions.length > 0) {
      loadedSheets.push(`Exemption (${exemptions.length} bản ghi miễn môn)`);
    }
  }

  // Group transcripts by student_code
  const transcriptsByStudent = new Map<string, TranscriptEntry[]>();
  for (const t of transcripts) {
    const code = t.std_id_vn.toUpperCase();
    if (!transcriptsByStudent.has(code)) {
      transcriptsByStudent.set(code, []);
    }
    transcriptsByStudent.get(code)!.push(t);
  }

  // Index students
  const studentMap = new Map<string, Student>();
  const studentLoginMap = new Map<string, Student>();
  for (const s of students) {
    if (s.student_code) studentMap.set(s.student_code.toUpperCase(), s);
    if (s.student_login) studentLoginMap.set(s.student_login.toLowerCase(), s);
  }

  // Resolve student_code from user for exemptions if student_code was empty
  for (const ex of exemptions) {
    if (!ex.student_code && ex.user) {
      const s = studentLoginMap.get(ex.user.toLowerCase());
      if (s && s.student_code) {
        ex.student_code = s.student_code.toUpperCase();
      }
    }
  }

  // Group exemptions by student_code
  const exemptionsByStudent = new Map<string, ExemptionEntry[]>();
  for (const ex of exemptions) {
    const code = ex.student_code.toUpperCase();
    if (!code) continue;
    if (!exemptionsByStudent.has(code)) {
      exemptionsByStudent.set(code, []);
    }
    exemptionsByStudent.get(code)!.push(ex);
  }

  // Register off-sequence Minor courses from parsed Minor sheet into runtime catalog
  syncMinorCoursesIntoCatalog(courseCatalog, minorRows);
  syncAddedCoursesIntoCatalog(courseCatalog, getLocalCache());

  return {
    isLoaded: students.length > 0 && errorMessages.length === 0,
    isLoading: false,
    isDefaultLoaded: isDefault,
    errorMessages,
    loadedSheets,
    studentCount: students.length,
    transcriptCount: transcripts.length,
    courseCount: courseCatalog.size,
    students,
    studentMap,
    studentLoginMap,
    transcriptsByStudent,
    courseCatalog,
    sequenceSheets,
    allTranscripts: transcripts,
    openCourses,
    preTermFails,
    exemptions,
    exemptionsByStudent,
    currentTermInfo,
    minorRows,
    minorsCatalog,
  };
}

/**
 * Loads the default pre-bundled Excel dataset
 */
export async function loadDefaultExcelDataset(): Promise<DatasetState> {
  try {
    const [resSeq, resTongHop] = await Promise.all([
      fetch(SAMPLE_EXCEL_SEQ_PATH),
      fetch(SAMPLE_EXCEL_TONGHOP_PATH),
    ]);

    if (!resSeq.ok || !resTongHop.ok) {
      throw new Error(`Không thể tải file mẫu Excel: HTTP ${resSeq.status} / ${resTongHop.status}`);
    }

    const [bufSeq, bufTongHop] = await Promise.all([
      resSeq.arrayBuffer(),
      resTongHop.arrayBuffer(),
    ]);

    const wbSeq = XLSX.read(bufSeq, { type: 'array' });
    const wbTongHop = XLSX.read(bufTongHop, { type: 'array' });

    return buildDatasetFromWorkbooks(wbSeq, wbTongHop, true, 'Tong_Hop_Lop_Fall_2026.xlsx');
  } catch (err: any) {
    return {
      isLoaded: false,
      isLoading: false,
      isDefaultLoaded: false,
      errorMessages: [`Lỗi nạp Excel mẫu: ${err.message || String(err)}`],
      loadedSheets: [],
      studentCount: 0,
      transcriptCount: 0,
      courseCount: 0,
      students: [],
      studentMap: new Map(),
      studentLoginMap: new Map(),
      transcriptsByStudent: new Map(),
      courseCatalog: new Map(),
      sequenceSheets: new Map(),
      allTranscripts: [],
      openCourses: new Set<string>(),
      preTermFails: [],
      exemptions: [],
      exemptionsByStudent: new Map(),
      currentTermInfo: parseCurrentTermFromFileName('Tong_Hop_Lop_Fall_2026.xlsx'),
      minorRows: [],
      minorsCatalog: [],
    };
  }
}
