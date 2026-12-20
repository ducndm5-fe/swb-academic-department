import { ExamEvidenceEmailItem, ExamEvidenceScreenshot } from './examEvidence';

export type RollCallDayAttendanceState = 'taken' | 'uncounted' | 'future' | 'no_data';

export interface RollCallSessionDay {
  id: string;
  evidenceKey: string; // `${classTermKey}::${date}`
  date: string;        // YYYY-MM-DD (or raw fallback)
  dateDisplay: string; // DD/MM/YYYY
  dayOfWeek: string;   // T2..CN
  slotLabel: string;   // e.g. "Slot 2, 3, 4"
  slotIds: number[];
  slotCount: number;
  roomDisplay: string;
  lecturerFullNames: string[];
  lecturerDisplay: string;
  sessionTitles: string[];
  sessionTitleDisplay: string;
  attendanceState: RollCallDayAttendanceState;
  attendanceStatusLabel: string;
  attendanceDetailHint?: string;
  attendanceNote?: string;
  studentRowCount: number;
  isFutureDate: boolean;
}

export interface RollCallClassRow {
  classTermKey: string;
  stt: number;
  semester: string;
  year: number;
  termCode: string;
  half: string;
  subjectCode: string;
  subjectName: string;
  className: string;
  courseLecturers: string[];
  totalSchedSessions: number;
  countedSessions: number;
  uncountedPastDaysCount: number;
  uncountedPastSlotsCount: number;
  hasAttendanceDataForClass: boolean;
  sessionDays: RollCallSessionDay[];
}

export interface RollCallEvidenceRecord {
  id?: string;
  evidenceKey: string;
  classTermKey: string;
  semester: string;
  year: number;
  termCode: string;
  subjectCode: string;
  subjectName: string;
  className: string;
  sessionDate: string;
  slotLabel: string;
  slotCount: number;
  room: string;
  lecturers: string;
  attendanceStatusAtSave: string;
  emlItems: ExamEvidenceEmailItem[];
  screenshots: ExamEvidenceScreenshot[];
  notes: string;
  isStudentMarkup?: boolean;
  updatedByEmail?: string | null;
  updatedAt?: string;
  isDirty?: boolean;
}
