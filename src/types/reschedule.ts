export type Season = 'Spring' | 'Summer' | 'Fall';
export type HalfTerm = 'Half 1' | 'Half 2' | 'None';

export type ShiftType = 'morning' | 'afternoon' | 'evening' | 'cross_shift';
export type ShiftPreference = 'all' | 'morning' | 'afternoon' | 'evening';

export interface ExamSlotDefinition {
  id: number;
  name: string;
  timeRange: string;
  startTime: string;
  endTime: string;
  shift: 'morning' | 'afternoon' | 'evening';
}

export type RoomCategory = 'standard' | 'functional';

export interface RoomDefinition {
  name: string;
  category: RoomCategory;
  capacity?: number;
  description?: string;
}

export interface RescheduleStudent {
  id?: string;
  studentId: string;
  fullName: string;
  username?: string;
  studentIdAU?: string;
  email?: string;
  personalEmail?: string;
  status?: string;
  className?: string;
  jointDate?: string;
  fee?: string;
  semester?: string;
  year?: number;
  half?: string;
  isActive?: boolean;
}

export interface StudentDirectoryEntry {
  id: string;
  studentId: string;
  studentIdAU?: string;
  fullName: string;
  email: string;
  personalEmail?: string;
  status?: string;
  isActive: boolean;
}

export interface RescheduleCourseInfo {
  id: string;
  semester: string;
  year: number;
  half: string;
  stt?: string;
  className: string;
  subjectCode: string;
  subjectName: string;
  block?: string;
  blended?: string;
  slot?: string;
  lecturers?: string;
  numberOfStudent?: number;
  fail?: string;
  startDay?: string;
  endDay?: string;
  action?: string;
}

export interface LecturerInfo {
  id: string;
  stt?: string;
  fullName: string;
  localUser?: string;
  email?: string;
  emailAu?: string;
  emailFpt?: string;
  major?: string;
  title?: string;
  academicRank?: string;
  fulltimeParttime?: string;
}

export interface ScheduleSession {
  id: string;
  season: Season;
  year: number;
  half: HalfTerm;
  className: string;
  courseCode: string;
  courseName: string;
  sessionTitle: string;
  date: string; // YYYY-MM-DD
  slotIds: number[];
  rawSlot?: string;
  slotParseError?: string;
  room: string;
  lecturer: string;
  lecturer2?: string;
  isExam?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface RescheduleRequest {
  id: string;
  targetType: 'class' | 'individual_students';
  className: string;
  selectedStudentIds: string[];
  originalSessionId?: string;
  courseCode: string;
  courseName: string;
  originalDate: string;
  originalSlotIds: number[];
  originalRoom: string;
  targetDate: string;
  slotDuration: number; // 1, 2, 3, or 4 contiguous slots
  shiftPreference: ShiftPreference;
  preferredRoom: string; // 'auto' or specific room name
  reason: string;
  requestedBy: string;
  lecturerName: string;
  newLecturerName?: string;
}

export interface StudentConflictDetail {
  studentId: string;
  fullName: string;
  conflictingSession: ScheduleSession;
  conflictingSlotIds: number[];
}

export interface RoomConflictDetail {
  room: string;
  conflictingSession: ScheduleSession;
  conflictingSlotIds: number[];
}

export type SlotCompatibilityStatus =
  | 'PERFECT'
  | 'USABLE_FUNCTIONAL'
  | 'STUDENT_CONFLICT'
  | 'ROOM_CONFLICT'
  | 'BOTH_CONFLICT';

export interface CandidateSlotEvaluation {
  date: string;
  slotIds: number[];
  slotLabel: string;
  timeRange: string;
  shift: ShiftType;
  crossesShift: boolean;
  room: string;
  roomCategory: RoomCategory;
  roomCapacity?: number;
  capacityWarning?: string;
  status: SlotCompatibilityStatus;
  isCurrentSession: boolean;
  roomConflict?: RoomConflictDetail;
  studentConflicts: StudentConflictDetail[];
  score: number;
  reasons: string[];
}

export interface MatrixCellData {
  slotId: number;
  roomName: string;
  roomCategory: RoomCategory;
  evaluation: CandidateSlotEvaluation;
}

export interface TermOption {
  semester: string;
  year: number;
  half: string;
  key: string;
  label: string;
}

export interface DataQualityWarning {
  table: 'sched_list' | 'course_list' | 'std_list' | 'core_class_enrollments' | 'lecturer';
  rowId?: string;
  field?: string;
  rawValue?: string;
  message: string;
}

export type SyncState = 'idle' | 'loading' | 'success' | 'error' | 'aborted';

export interface TableSyncCounts {
  sched_list: number;
  course_list: number;
  std_list: number;
  lecturer: number;
  dataset_students: number;
}

export interface RescheduleSyncResult {
  term: TermOption | null;
  sessions: ScheduleSession[];
  courses: RescheduleCourseInfo[];
  students: RescheduleStudent[];
  studentDirectory: StudentDirectoryEntry[];
  allStudentsRawCount: number;
  excludedInactiveCount: number;
  missingClassCount: number;
  lecturers: LecturerInfo[];
  lecturerRlsWarning: string | null;
  stdListRlsWarning: string | null;
  warnings: DataQualityWarning[];
  counts: TableSyncCounts;
  syncedAt: string;
}

export interface StudentEnrollmentDiagnostics {
  totalStudents: number;
  activeStudentsCount: number;
  inactiveExcludedCount: number;
  missingClassNameCount: number;
  missingClassStudents: RescheduleStudent[];
}

export interface AppliedChangeRecord {
  id: string;
  approvedAt: string;
  approvedDate: string;
  appliedBy: string;
  mode: 'local' | 'supabase';
  className: string;
  courseCode: string;
  courseName: string;
  targetType: 'class' | 'individual_students';
  affectedStudentCount: number;
  oldDate: string;
  oldSlotIds: number[];
  oldTimeRange: string;
  oldRoom: string;
  oldLecturer: string;
  newDate: string;
  newSlotIds: number[];
  newTimeRange: string;
  newRoom: string;
  newLecturer: string;
  reason: string;
  sessionId?: string;
}
