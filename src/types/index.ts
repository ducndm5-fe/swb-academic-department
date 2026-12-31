/**
 * Core domain types for Academic Department
 * Swinburne Vietnam (Danang)
 */

export interface Student {
  stt?: string;
  student_login: string;
  full_name: string;
  student_code: string;       // e.g. SWD00139
  student_code_au?: string;    // e.g. 104224477
  gender?: string;
  dob?: string;
  personal_email?: string;
  email?: string;
  course_intake: string;      // e.g. Bachelor of Business (BA-BUS10)
  major_intake: string;       // e.g. International Business
  intake_gc?: string;
  intake?: string;            // e.g. 2024
  intake_course: string;      // e.g. Fall2024
  status: string;             // e.g. INTAKE COURSE, Waiting for conditions, DEFER, etc.
  total_credit?: string | number;
  total_credit_complete?: string | number;
  scholarship?: string;
  description?: string;
  curriculum?: string;        // from Std. inf if available
  address?: string;
  phone_student?: string;
  decision_ne?: string;
  decision_major?: string;
  decision_do?: string;
  decision_reback?: string;
  decision_graduated?: string;
  decisions_synced_at?: string;
  decisions_updated_at?: string;
}

export type DecisionType = 'NE' | 'MAJOR' | 'DO' | 'REBACK' | 'GRAD';

export interface TranscriptEntry {
  user: string;
  std_id_vn: string;
  name: string;
  category: 'CORE' | 'MAJOR' | 'ELECTIVE' | 'GC' | string;
  unit_code: string;          // e.g. MGT10009
  unit_name: string;          // e.g. Contemporary Management Principles
  credit_points: number;      // e.g. 12.5
  mark?: string;              // e.g. 7.40, --
  status: 'Pass' | 'Studying' | 'Fail' | 'Transfer' | '--' | string;
  subject_semester?: string;  // e.g. Fall2024
  no_of_enrollment?: string;
}

export interface ExemptionEntry {
  semester: string;       // e.g. Fall, Spring, Summer
  year: number | string;  // e.g. 2024
  half?: string;          // e.g. Half 1, Full term
  no?: string | number;
  user: string;           // e.g. hoangdhswd00118
  student_code: string;   // e.g. SWD00118
  subject_code: string;   // e.g. COS30008, VOV101, XM001
  subject_name: string;   // e.g. Data Structures, ...
  number_credit: number;  // e.g. 0, 12.5
  note: string;           // Exemption reason
  isXM: boolean;          // true if subject_code starts with 'XM'
}

export interface StudentTranscriptProfile {
  student: Student;
  transcripts: TranscriptEntry[];
  exemptions: ExemptionEntry[]; // List of exemptions for this student
  completedUnits: Set<string>;  // Pass, Transfer, Exemption (CORE/MAJOR/ELECTIVE only)
  allCompletedUnits: Set<string>; // All completed units including GC/VOV for prerequisites
  completedAcademicUnits: Set<string>; // CORE, MAJOR, ELECTIVE only
  completedGcUnits: Set<string>; // GC / VOV completed units
  studyingUnits: Set<string>;   // Studying (CORE/MAJOR/ELECTIVE only)
  studyingAcademicUnits: Set<string>; // Studying CORE, MAJOR, ELECTIVE only
  studyingGcUnits: Set<string>; // Studying GC / VOV only
  failedUnits: Set<string>;     // Fail (CORE/MAJOR/ELECTIVE only)
  failedAcademicUnits: Set<string>;
  failedGcUnits: Set<string>;
  unitHistoryMap: Map<string, TranscriptEntry[]>;
  totalEarnedCPS: number;       // CORE + MAJOR + ELECTIVE (Pass/Transfer/Exemptions)
  totalStudyingCPS: number;     // CORE + MAJOR + ELECTIVE studying
  totalExemptionCPS: number;    // CPS contributed by exemptions
  completedCount: number;       // Only CORE, MAJOR, ELECTIVE (excluding GC/VOV)
  completedAcademicCount: number; // Only CORE, MAJOR, ELECTIVE
  completedGcCount: number;     // GC/VOV completed count
  studyingCount: number;        // Only CORE, MAJOR, ELECTIVE (excluding GC/VOV)
  studyingAcademicCount: number; // Only CORE, MAJOR, ELECTIVE
  studyingGcCount: number;      // GC/VOV studying count
  failedCount: number;          // Only CORE, MAJOR, ELECTIVE
  failedAcademicCount: number;
  failedGcCount: number;
  exemptionCount: number;       // Number of academic exemptions
  allExemptionCount?: number;   // Total exemptions including GC/VOV
  electiveUnitsTaken: TranscriptEntry[];
  xmExemptions: ExemptionEntry[]; // XM exemptions (credit elective)
  realExemptions: Map<string, ExemptionEntry>; // Keyed by uppercase real subject_code
}

export interface CourseInfo {
  faculty: string;            // CS, BUS, MCMN, MN-MMDESV, Added
  code: string;               // e.g. COS20019, DCO10001
  type: string;               // AI, Core, SD, MKT, Elective-minor, etc.
  name: string;               // Cloud Computing Architecture
  cps: number;                // 12.5
  requisites: string;         // (P) 50 cps
  level?: number;             // 1..4 (from Subj. List `level` column or inferred from code)
  isAdded?: boolean;          // true if manually Added off-sequence course
  sourceType?: 'off_sequence' | 'sequence' | 'standard' | string;
  note?: string;
}

export type MinorUnitStatus = 'Active' | 'Phasing out' | 'Replacement' | string;

export interface MinorUnitRow {
  minor_code: string;         // e.g. MN-DIGMKT, MN-MKT10, MN-INBS2, MN-MMDESV, MN-LSCM
  minor_name: string;         // e.g. Digital Marketing Minor
  unit_code: string;          // e.g. MKT20033
  unit_name: string;          // e.g. Marketing Research and Insights
  role: string;               // Required | BUS-required alternative | Alternative | ...
  cps: number;                // 12.5
  requisites: string;         // None or (P) ...
  status: MinorUnitStatus;    // Active | Phasing out | Replacement
  path_bus: boolean;          // Yes / No
  path_non_bus: boolean;      // Yes / No
  note: string;
}

export interface MinorSlotDefinition {
  slotIndex: number;
  primaryCode: string;        // Active or Replacement unit code
  legacyCodes: string[];      // Phasing out unit code(s) mapped to this slot
  acceptedCodes: string[];    // [primaryCode, ...legacyCodes]
  primaryRow: MinorUnitRow;
  legacyRows: MinorUnitRow[];
  role: string;
  isBusRequiredAlternative: boolean;
  isGenericAlternative: boolean;
}

export interface MinorCourseItem {
  stt: number;
  code: string;
  name: string;
  cps: number;
  requisites: string;
  role: string;
  status: MinorUnitStatus;
  pathBus: boolean;
  pathNonBus: boolean;
  note: string;
  outsideArrangement: string;
  replacesCode?: string;
  replacedByCode?: string;
}

export interface RecognizedMinorDefinition {
  code: string;
  name: string;
  label: string;
  title: string;
  rows: MinorUnitRow[];
  courses: MinorCourseItem[];
  slots: MinorSlotDefinition[];
}

export interface TermSequence {
  termIndex: number;          // 1 to 9
  termName: string;           // e.g. 'Sep-24', 'Jan-25', 'May-25'
  courses: string[];          // list of course codes or 'Elective'
}

export interface IntakeBlock {
  intakeRaw: string;          // 'Intake Sep-24' or 'Intake Jan-25'
  intakeCode: string;         // 'Sep-24'
  terms: TermSequence[];      // 9 terms
  totalCoursesCount: number;
}

export interface SheetMapping {
  sheetCode: string;          // 'CS-AI', 'CS-SD', 'MCMN-SM', 'MCMN-PR', 'BUS-BA', 'BUS-MKT', 'BUS-IB'
  termHeaders: string[];      // columns: ['Sep-24', 'Jan-25', ...]
  intakes: Record<string, IntakeBlock>; // keyed by intake code e.g. 'Sep-24'
}

export interface PrerequisiteCriterion {
  type:
    | 'CPS'
    | 'LEVEL_CPS'
    | 'UNIT'
    | 'CONCURRENT'
    | 'EXCLUSION'
    | 'ANTIREQ'
    | 'ASSUMED_KNOWLEDGE'
    | 'OTHER';
  label: string;
  requiredValue: string | number;
  currentValue: string | number;
  isSatisfied: boolean;
  statusNote?: string;
  level?: number;
  blockedUnits?: string[];
}

export interface EligibilityEvaluation {
  rawRequisites: string;
  isEligible: boolean;
  alreadyPassed: boolean;
  isStudying: boolean;
  hasFailedBefore: boolean;
  criteria: PrerequisiteCriterion[];
  summaryMessage: string;
  earnedCPS?: number;
  studyingCPS?: number;
  effectiveCPS?: number;
  levelEarnedCPS?: Record<number, number>;
  levelStudyingCPS?: Record<number, number>;
  assumedKnowledgeNotes?: string[];
}

export interface PreTermFailEntry {
  semester: string;
  year: number | string;
  preterm?: string;
  student_name: string;
  student_code: string;
  subject_code: string;
  subject_name: string;
  grade: string | number;
  status: string;
  percent_of_absences?: string | number;
}

export interface FailedCourseRecord {
  id: string;
  studentCode: string;
  fullName: string;
  login: string;
  studentStatus: string;
  major: string;
  courseCode: string;
  courseName: string;
  category: string;
  mark: string;
  failSemester: string;
  enrollmentCount: string | number;
  upcomingTerm: string;
  upcomingNote?: string;
  isCurrentlyOpen: boolean;
  retakeStatus: 'PASSED_LATER' | 'CURRENTLY_STUDYING' | 'PENDING';
  retakeStatusLabel: 'Passed later' | 'Currently retaking' | 'Pending' | 'Exempted (Credit Exemption)';
  isEligibleToRetake: boolean;
  eligibilityReason: string;
  source: 'Aca. trans' | 'PreTerm';
  student?: Student;
}

export interface CurrentTermInfo {
  seasonYear: string;  // e.g. 'Fall2026'
  termCode: string;    // e.g. 'Sep-26'
  termOrder: number;   // e.g. 24321
  fileName: string;    // e.g. 'Tong_Hop_Lop_Fall_2026_Half1.xlsx'
}

export interface DatasetState {
  isLoaded: boolean;
  isLoading: boolean;
  isDefaultLoaded: boolean;
  errorMessages: string[];
  loadedSheets: string[];
  studentCount: number;
  transcriptCount: number;
  courseCount: number;
  students: Student[];
  studentMap: Map<string, Student>; // keyed by student_code (uppercase)
  studentLoginMap: Map<string, Student>;
  transcriptsByStudent: Map<string, TranscriptEntry[]>;
  courseCatalog: Map<string, CourseInfo>;
  sequenceSheets: Map<string, SheetMapping>;
  allTranscripts: TranscriptEntry[];
  openCourses: Set<string>;
  preTermFails: PreTermFailEntry[];
  exemptions: ExemptionEntry[];
  exemptionsByStudent: Map<string, ExemptionEntry[]>; // keyed by student_code (uppercase)
  currentTermInfo?: CurrentTermInfo;
  minorRows?: MinorUnitRow[];
  minorsCatalog?: RecognizedMinorDefinition[];
}

export type ActiveTab =
  | 'landing'
  | 'statistics_dashboard'
  | 'high_school'
  | 'fe_report'
  | 'english_qualification'
  | 'assignments'
  | 'canvas_access'
  | 'pathway'
  | 'student_list'
  | 'performance_report'
  | 'ne_plan'
  | 'transcript'
  | 'course_sequence'
  | 'catalog'
  | 'failed'
  | 'planning'
  | 'reschedule'
  | 'class_arrangement'
  | 'exam_schedule'
  | 'exam_documents'
  | 'lecturer_report'
  | 'attendance_review'
  | 'vov_management'
  | 'gced_survey'
  | 'gced_lecturers'
  | 'placement_check'
  | 'exam_evidence'
  | 'roll_call_attendance'
  | 'student_decision'
  | 'transcript_pool'
  | 'qr_pool'
  | 'student_information'
  | 'lecturer_information'
  | 'data_sync'
  | 'admin';

export interface NEPlanRecord {
  id: string;
  studentName: string;
  studentCode: string;
  sheetCode: string;
  intakeCode: string;
  exemptedCourses: string[];
  exemptedElectivesCount: number;
  exemptionReason: string;
  customPlanTerms?: TermSequence[] | null;
  isOjtEnabled?: boolean;
  hideExemptions?: boolean;
  updatedByEmail?: string | null;
  source?: 'supabase' | 'local';
  createdAt: string;
  updatedAt: string;
}

export interface AddedCourseRecord {
  id?: string;
  code: string;
  name: string;
  requisites: string;
  cps: number;
  type?: string;
  category?: string;
  faculty: 'CS' | 'BUS' | 'MCMN' | string;
  source_type: 'off_sequence';
  note?: string | null;
  suggested_term?: string | null;
  created_by?: string | null;
  created_by_email?: string | null;
  is_active?: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface ClosedCourseRecord {
  id?: number | string;
  term_code: string;          // Canonical short term code, e.g. 'Jan-27', 'May-27', 'Sep-26'
  term_label?: string | null; // Display label, e.g. 'Spring2027'
  unit_code: string;          // Uppercase unit code, e.g. 'COS20019'
  unit_name?: string | null;
  is_active: boolean;         // true = closed for term_code; false = re-opened
  closed_by?: string | null;
  closed_by_email?: string | null;
  closed_at?: string;
  updated_at?: string;
}

export interface CustomPlannedCourse {
  code: string;
  name: string;
  requisites: string;
  sourceType: 'sequence' | 'off_sequence'; // 'sequence' (Sequence course) vs 'off_sequence' (Off-sequence course)
  faculty?: string;
  cps?: number;
  type?: string;
  note?: string;
  id?: string;
}

export interface PlanningCourseColumn {
  code: string;
  name: string;
  faculty: string;
  cps: number;
  type: string;
  category: string; // CORE | MAJOR | ELECTIVE
  requisites: string;
  sheetSources: string[]; // e.g. ['CS-AI (Jan-25)', 'CS-SD (Jan-25)']
  isManuallyAdded?: boolean;
  sourceType?: 'sequence' | 'off_sequence';
  note?: string;
  totalYesCount: number; // YES count (required / retake / on pathway)
  electiveCount: number; // Elective count (eligible elective / cross-major)
  retakeCount: number; // YES count specifically from students who previously failed
  sequenceCount: number; // YES count from students following normal sequence
  totalNoCount: number; // NO count (missing requisites)
  doneCount: number; // Already completed (Pass / Transfer)
  studyingCount: number; // Currently studying
}

export type TreatType = 'Core' | 'Major' | 'Elective' | 'OJT' | 'VOV' | '—';

export interface PlanningCellResult {
  status: 'YES' | 'ELECTIVE' | 'NO' | 'DONE' | 'EXEMPTED' | 'STUDYING' | 'IRRELEVANT';
  isEligible: boolean;
  treat?: TreatType;
  reasonType?: 'SEQUENCE' | 'RETAKE' | 'ELECTIVE';
  reasonLabel?: 'Pathway' | 'Retake' | 'Elective';
  isExempted?: boolean;
  exemptionNote?: string;
  details: string; // Explanation for tooltip / dialog
  missingReasons?: string[];
  evaluation?: EligibilityEvaluation;
  planDone?: string;
  soonestAfter?: string;
  currentOccur?: string;
  pathTerm?: string;
  isCurrentRightPathway?: boolean;
  isSoonestRightPathway?: boolean;
  delayNotes?: string[];
}

export interface PlanningStudentRow {
  student: Student;
  majorSheetCode: string | null;
  earnedCPS: number;
  studyingCPS?: number;
  effectiveCPS?: number;
  cpsDisplay?: string;
  cells: Map<string, PlanningCellResult>; // keyed by courseCode
  totalYesCount: number;
  totalElectiveCount: number;
  retakeYesCount: number;
  sequenceYesCount: number;
  totalNoCount: number;
  totalDoneCount: number;
  totalStudyingCount: number;
  planDone?: string;
}

export interface CoursePlanningSummary {
  termLabel: string;
  termDateCode: string;
  intakeLatestUsed: string;
  totalPlannedCourses: number;
  totalCohortStudents: number;
  filteredStudentsCount: number;
  totalYesCells: number;
  totalElectiveCells: number;
  totalRetakeYesCells: number;
  lowEnrollmentCount: number;
}

