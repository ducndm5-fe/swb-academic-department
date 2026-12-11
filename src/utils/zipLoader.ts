/**
 * ZIP loader and dataset assembler using JSZip and PapaParse
 */
import JSZip from 'jszip';
import {
  Student,
  TranscriptEntry,
  CourseInfo,
  SheetMapping,
  DatasetState,
} from '../types';
import {
  parseStudentStatusCSV,
  enrichWithStudentInfo,
  parseAcademicTranscriptCSV,
  parseSubjectListCSV,
  parseSequenceSheetCSV,
} from './csvParser';

export const SAMPLE_ZIP1_PATH =
  '/assets/aistudio/Tong_Hop_Lop_Fall_2026_Half1__1_-Aca._trans_Tong_Hop_Lop_Fall_2026_Half1__1_-Attendance_Tong_Ho_...__7a2262fd.zip';
export const SAMPLE_ZIP2_PATH =
  '/assets/aistudio/course_sequence_mapping__count_-BUS-BA_course_sequence_mapping__count_-BUS-IB_course_sequence_m_...__f1e2d1af.zip';

export interface UnpackedFiles {
  [fileName: string]: string; // filename -> text content
}

/**
 * Extracts all CSV files from a ZIP array buffer
 */
export async function extractCsvsFromZip(zipBuffer: ArrayBuffer): Promise<UnpackedFiles> {
  const zip = new JSZip();
  const loadedZip = await zip.loadAsync(zipBuffer);
  const files: UnpackedFiles = {};

  for (const [path, zipEntry] of Object.entries(loadedZip.files)) {
    if (!zipEntry.dir && (path.endsWith('.csv') || path.endsWith('.txt'))) {
      const content = await zipEntry.async('string');
      // Normalize filename to base name
      const baseName = path.split('/').pop() || path;
      files[baseName] = content;
    }
  }

  return files;
}

/**
 * Combines parsed CSVs from both ZIPs into a complete DatasetState
 */
export function buildDataset(
  zip1Files: UnpackedFiles,
  zip2Files: UnpackedFiles,
  isDefault = false
): DatasetState {
  const errorMessages: string[] = [];
  const loadedSheets: string[] = [];

  // 1. Process ZIP 1 - Tong Hop
  let stdSttContent: string | null = null;
  let acaTransContent: string | null = null;
  let stdInfContent: string | null = null;

  for (const [name, content] of Object.entries(zip1Files)) {
    const lower = name.toLowerCase();
    if (lower.includes('std. stt') || lower.includes('std_stt') || lower.includes('status')) {
      stdSttContent = content;
      loadedSheets.push('Std. stt (Trạng thái sinh viên)');
    } else if (lower.includes('aca. trans') || lower.includes('transcript')) {
      acaTransContent = content;
      loadedSheets.push('Aca. trans (Bảng điểm)');
    } else if (lower.includes('std. inf') || lower.includes('std_inf') || lower.includes('info')) {
      stdInfContent = content;
      loadedSheets.push('Std. inf (Hồ sơ sinh viên)');
    }
  }

  if (!stdSttContent) {
    errorMessages.push('Thiếu file Std. stt.csv trong ZIP 1 (Dữ liệu sinh viên & trạng thái)');
  }
  if (!acaTransContent) {
    errorMessages.push('Thiếu file Aca. trans.csv trong ZIP 1 (Dữ liệu bảng điểm)');
  }

  // 2. Process ZIP 2 - Course Sequence Mapping & Subj List
  let subjListContent: string | null = null;
  const sequenceCsvs: { name: string; content: string }[] = [];

  for (const [name, content] of Object.entries(zip2Files)) {
    const lower = name.toLowerCase();
    if (lower.includes('subj. list') || lower.includes('subject list')) {
      // Prefer the full Subj. List over DPCache if present
      if (!lower.includes('dpcache') || !subjListContent) {
        subjListContent = content;
      }
    } else if (
      lower.includes('bus-ba') ||
      lower.includes('bus-ib') ||
      lower.includes('bus-mkt') ||
      lower.includes('cs-ai') ||
      lower.includes('cs-sd') ||
      lower.includes('mcmn-pr') ||
      lower.includes('mcmn-sm')
    ) {
      sequenceCsvs.push({ name, content });
    }
  }

  if (!subjListContent) {
    errorMessages.push('Thiếu file Subj. List.csv trong ZIP 2 (Danh mục môn & tiên quyết)');
  }

  // Parse Students
  const students: Student[] = stdSttContent ? parseStudentStatusCSV(stdSttContent) : [];
  if (stdInfContent && students.length > 0) {
    enrichWithStudentInfo(students, stdInfContent);
  }

  // Parse Transcripts
  const transcripts: TranscriptEntry[] = acaTransContent
    ? parseAcademicTranscriptCSV(acaTransContent)
    : [];

  // Group transcripts by student_code
  const transcriptsByStudent = new Map<string, TranscriptEntry[]>();
  for (const t of transcripts) {
    const code = t.std_id_vn.toUpperCase();
    if (!transcriptsByStudent.has(code)) {
      transcriptsByStudent.set(code, []);
    }
    transcriptsByStudent.get(code)!.push(t);
  }

  // Parse Subject Catalog
  const courseCatalog: Map<string, CourseInfo> = subjListContent
    ? parseSubjectListCSV(subjListContent)
    : new Map();

  if (courseCatalog.size > 0) {
    loadedSheets.push(`Subj. List (${courseCatalog.size} môn học)`);
  }

  // Parse Sequence Sheets
  const sequenceSheets = new Map<string, SheetMapping>();
  for (const { name, content } of sequenceCsvs) {
    const parsed = parseSequenceSheetCSV(content, name);
    if (parsed) {
      sequenceSheets.set(parsed.sheetCode, parsed);
      loadedSheets.push(`Lộ trình ${parsed.sheetCode} (${Object.keys(parsed.intakes).length} intakes)`);
    }
  }

  // Index students
  const studentMap = new Map<string, Student>();
  const studentLoginMap = new Map<string, Student>();

  for (const s of students) {
    if (s.student_code) {
      studentMap.set(s.student_code.toUpperCase(), s);
    }
    if (s.student_login) {
      studentLoginMap.set(s.student_login.toLowerCase(), s);
    }
  }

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
    openCourses: new Set<string>(),
    preTermFails: [],
    exemptions: [],
    exemptionsByStudent: new Map(),
    currentTermInfo: {
      seasonYear: 'Fall2026',
      termCode: 'Sep-26',
      termOrder: 2026 * 12 + 9,
      fileName: 'Tong_Hop_Lop_Fall_2026_Half1.xlsx',
    },
    minorRows: [],
    minorsCatalog: [],
  };
}

/**
 * Loads the default pre-bundled sample dataset from public assets
 */
export async function loadDefaultSampleDataset(): Promise<DatasetState> {
  try {
    const [zip1Res, zip2Res] = await Promise.all([
      fetch(SAMPLE_ZIP1_PATH),
      fetch(SAMPLE_ZIP2_PATH),
    ]);

    if (!zip1Res.ok || !zip2Res.ok) {
      throw new Error(`Không thể tải dữ liệu mẫu: HTTP ${zip1Res.status} / ${zip2Res.status}`);
    }

    const [zip1Buf, zip2Buf] = await Promise.all([
      zip1Res.arrayBuffer(),
      zip2Res.arrayBuffer(),
    ]);

    const [zip1Files, zip2Files] = await Promise.all([
      extractCsvsFromZip(zip1Buf),
      extractCsvsFromZip(zip2Buf),
    ]);

    return buildDataset(zip1Files, zip2Files, true);
  } catch (err: any) {
    return {
      isLoaded: false,
      isLoading: false,
      isDefaultLoaded: false,
      errorMessages: [`Lỗi tải dữ liệu mẫu: ${err.message || String(err)}`],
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
      currentTermInfo: {
        seasonYear: 'Fall2026',
        termCode: 'Sep-26',
        termOrder: 2026 * 12 + 9,
        fileName: 'Tong_Hop_Lop_Fall_2026_Half1.xlsx',
      },
      minorRows: [],
      minorsCatalog: [],
    };
  }
}
