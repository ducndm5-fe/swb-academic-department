/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type PortalTabId =
  | 'overview'
  | 'schedule'
  | 'student-report'
  | 'class-report'
  | 'attendance'
  | 'tutoring'
  | 'cod'
  | 'teaching-hours'
  | 'logistics';

export type RequestStatus = 'draft' | 'pending_approval' | 'approved' | 'rejected';

export interface GcedTermOption {
  termCode: string; // canonical Mmm-YY, e.g. 'Sep-26'
  semester: string; // 'Fall' | 'Summer' | 'Spring'
  year: number;
  termOrder: number;
  classCount?: number;
}

export interface GcedLecturerProfile {
  localUser: string;
  displayHandle?: string; // prefix before '@' of login email / email_fpt (e.g. 'hantp9')
  fullName: string;
  emailFpt?: string;
  email?: string;
  emailAu?: string;
  major?: string;
  title?: string;
  academicRank?: string;
  phone?: string;
  fulltimeParttime?: string;
  aliases: string[];
  isMatchedInDb: boolean;
}

export interface GcedStudentInClass {
  studentKey: string;
  studentCode: string;
  studentLogin: string;
  fullName: string;
  status: string;
  email?: string;
  jointDate?: string;
}

export interface GcedScheduleItem {
  id: string;
  className: string;
  date: string; // YYYY-MM-DD
  slot: string;
  room: string;
  lecturer1: string;
  lecturer2?: string;
  lecSequence?: string;
  desc?: string;
  half: string;
}

export interface GcedWeekBucket {
  weekNumber: number;
  label: string; // e.g. '1st week'
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  dateRangeLabel: string; // e.g. '07/09 - 13/09'
  sessionCount: number;
}

export interface GcedClassInfo {
  className: string;
  subjectCode: string;
  subjectName: string;
  half: string;
  block?: string;
  slot?: string;
  lecturersRaw?: string;
  coLecturerHandles: string[];
  startDay?: string;
  endDay?: string;
  students: GcedStudentInClass[];
  sessions: GcedScheduleItem[];
  weeks: GcedWeekBucket[];
}

export type StudentWeeklyRating = '' | 'excelling' | 'on_track' | 'needs_support' | 'at_risk';

export interface StudentWeeklyReportRow {
  id?: string;
  term_code: string;
  semester: string;
  year: number;
  half: string;
  class_name: string;
  week_number: number;
  week_start?: string | null;
  week_end?: string | null;
  student_key: string;
  student_code?: string | null;
  student_name?: string | null;
  lecturer_user: string;
  lecturer_name?: string | null;
  rating: StudentWeeklyRating;
  comment: string;
  updated_at?: string;
}

export type ClassWeeklyStatus = '' | 'great' | 'good' | 'needs_attention' | 'critical';

export interface ClassWeeklyReportRow {
  id?: string;
  term_code: string;
  semester: string;
  year: number;
  half: string;
  class_name: string;
  week_number: number;
  week_start?: string | null;
  week_end?: string | null;
  lecturer_user: string;
  lecturer_name?: string | null;
  overall_status: ClassWeeklyStatus;
  comment: string;
  updated_at?: string;
}

export interface TutoringStudentRef {
  student_code: string;
  student_login: string;
  name: string;
}

export interface TutoringBookingRecord {
  id?: string;
  term_code: string;
  semester: string;
  year: number;
  lecturer_user: string;
  lecturer_name?: string | null;
  lecturer_email?: string | null;
  booking_date: string;
  time_from: string;
  time_to: string;
  total_hours: number;
  room_location: string;
  scope_type: 'full_class' | 'by_students';
  class_name: string;
  selected_students: TutoringStudentRef[];
  topic: string;
  notes?: string;
  status: RequestStatus;
  submitted_at?: string | null;
  review_note?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface CodBookingRecord {
  id?: string;
  term_code: string;
  semester: string;
  year: number;
  lecturer_user: string;
  lecturer_name?: string | null;
  lecturer_email?: string | null;
  booking_date: string;
  time_from: string;
  time_to: string;
  total_hours: number;
  room_location: string;
  details: string;
  status: RequestStatus;
  submitted_at?: string | null;
  review_note?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface LogisticsItem {
  category: string;
  item_name: string;
  quantity: number;
  unit: string;
  note?: string;
}

export interface LogisticsRequestRecord {
  id?: string;
  term_code: string;
  semester: string;
  year: number;
  lecturer_user: string;
  lecturer_name?: string | null;
  lecturer_email?: string | null;
  event_title: string;
  class_name?: string;
  use_date: string;
  time_window?: string;
  location?: string;
  items: LogisticsItem[];
  additional_notes?: string;
  policy_acknowledged: boolean;
  status: RequestStatus;
  submitted_at?: string | null;
  review_note?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface AttendanceAbsentRow {
  id: string;
  date: string;
  dateDisplay: string;
  dayOfWeek: string;
  slotLabel: string;
  room?: string;
  sessionTitle?: string;
  status: string;
  note?: string;
}

export interface LecturerAttendanceStudent {
  id: string;
  studentCode: string;
  studentLogin: string;
  fullName: string;
  className: string;
  subjectCode: string;
  subjectName: string;
  half: string;
  absentCount: number;
  presentCount: number;
  futureCount: number;
  takenCount: number;
  totalSessions: number;
  pctTotal: number;
  pctTaken: number;
  absentSessions: AttendanceAbsentRow[];
}

export interface PersonalTeachingSession {
  id: string;
  date: string;
  dateDisplay: string;
  className: string;
  slots: string[];
  officialHours: number;
  overtimeHours: number;
  note: string;
  isManual: boolean;
  isExcluded: boolean;
}

export interface PersonalTeachingReportSummary {
  sourceType: 'official_report' | 'live_database';
  reportId?: string;
  reportName: string;
  reportStatus?: string;
  fromDate: string;
  toDate: string;
  semester?: string;
  year?: number;
  officialHours: number;
  overtimeHours: number;
  totalHours: number;
  sessions: PersonalTeachingSession[];
}

export interface TableSyncState {
  studentWeeklyReports: boolean;
  classWeeklyReports: boolean;
  tutoringBookings: boolean;
  codBookings: boolean;
  logisticsRequests: boolean;
}
