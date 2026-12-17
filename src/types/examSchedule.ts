import { AcademicSignerRole } from './examDocuments';

export type ExamOfficerRole = AcademicSignerRole;

export interface ExamScheduleTermOption {
  key: string; // e.g. 'Fall|2026'
  semester: string; // 'Fall' | 'Spring' | 'Summer'
  year: number;
  termCode: string; // 'Sep-26', 'Jan-26', 'May-26'
  sortOrder: number;
}

export interface ExamCourseRow {
  key: string; // uppercase class_name
  stt: number;
  subjectCode: string;
  subjectName: string;
  className: string;
  semester: string;
  year: number;
  half: string;
  courseLecturers: string[]; // mapped full names from course_list.lecturers
  numberOfStudent?: number;
  startDay?: string;
  endDay?: string;
}

export interface ExamSchedSession {
  id: string;
  className: string;
  date: string; // YYYY-MM-DD
  slotIds: number[];
  rawSlot: string;
  formattedSlot: string;
  room: string;
  lecturer1Raw: string;
  lecturer1FullName: string;
  lecturer2Raw: string;
  lecturer2FullName: string;
  desc: string;
}

export interface ExamStudentRosterItem {
  studentId: string;
  fullName: string;
  className: string;
  isActive: boolean;
}

export interface ExamScheduleRecord {
  id: string; // UUID in DB or 'local_...' before first save
  isNew?: boolean;
  isDirty?: boolean;
  semester: string;
  year: number;
  termCode: string;
  subjectCode: string;
  subjectName: string;
  className: string;
  examTitle: string; // always uppercase
  examDate: string; // YYYY-MM-DD or ''
  examSlot: string;
  examRoom: string;
  proctor1: string;
  proctor2: string;
  academicOfficerRole: ExamOfficerRole;
  academicOfficerName: string;
  notes?: string;
  matchedSchedSessionId?: string | null;
  isMatchedSchedDate?: boolean;
  updatedAt?: string;
}

export interface ExamDocumentsHandoff {
  handoffId: number;
  semester: string;
  year: number;
  termCode: string;
  className: string;
  courseName: string; // `${subjectCode} - ${subjectName}`
  examName: string; // examTitle
  examDate: string;
  examSlot: string;
  examRoom: string;
  proctor1Name: string;
  proctor2Name: string;
  academicRepRole: ExamOfficerRole;
  academicRepName: string;
  studentListRaw: string;
}
