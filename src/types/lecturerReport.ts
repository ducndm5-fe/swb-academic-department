/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface LecturerRecord {
  id?: string | number;
  stt?: number | string;
  fullName: string;
  localUser: string;
  email?: string;
  emailAu?: string;
  emailFpt?: string;
  major?: string;
  phone?: string;
  title?: string;
  academicRank?: string;
  rate?: number | string;
  fulltimeParttime?: string;
  totalTeachingHours?: number | string;
  cv?: string;
  action?: string;
  aliases?: string[];
  isFallback?: boolean;
}

export interface ScheduleRecord {
  id: string;
  semester?: string;
  year?: number | string;
  half?: string;
  className: string;
  lecSequence?: string | number;
  desc?: string;
  dateRaw: any;
  parsedDate: Date | null;
  dateFormatted: string;
  slot: string;
  lecturer1: string;
  lecturer2?: string;
  room?: string;
  isManual?: boolean;
}

export interface TeachingSession {
  id: string;
  manualSessionId?: string;
  lecturerUser: string;
  dateFormatted: string;
  parsedDate: Date;
  className: string;
  slots: string[];
  officialHours: number;
  overtimeHours: number;
  note?: string;
  isManual?: boolean;
  isPrefilledFromGlobal?: boolean;
  isExcluded?: boolean;
}

export interface TeachingManualSessionRecord {
  id: string;
  lecturer_local_user: string;
  session_date: string; // YYYY-MM-DD
  class_name: string;
  slots: string[];
  overtime_hours: number;
  note?: string | null;
  created_by?: string | null;
  created_by_email?: string | null;
  is_deleted: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface TeachingAdjustment {
  id?: string;
  lecturer_local_user: string;
  session_date: string; // YYYY-MM-DD
  class_name: string;
  overtime_hours: number;
  note?: string | null;
  updated_by?: string | null;
  updated_by_email?: string | null;
  updated_at?: string;
}

export interface TeachingDeduction {
  id?: string;
  lecturer_local_user: string;
  lecturer_full_name?: string | null;
  session_date: string; // YYYY-MM-DD
  class_name: string;
  official_hours: number;
  note?: string | null;
  source_sched_id?: number | string | null;
  updated_by?: string | null;
  updated_by_email?: string | null;
  updated_at?: string;
}

export interface LecturerSummary {
  stt: number;
  localUser: string;
  fullName: string;
  emailFpt?: string;
  major?: string;
  lecturerType?: 'GC' | 'Major';
  officialHours: number;
  overtimeHours: number;
  totalHours: number;
  dbOfficialHours: number;
  hiddenOfficialHours: number;
  hiddenCount: number;
  hasDiscrepancy: boolean;
  sessions: TeachingSession[];
  excludedSessions: TeachingSession[];
  allSessions: TeachingSession[];
}

export interface CalculationResult {
  periodText: string;
  fromDate: string;
  toDate: string;
  totalOfficialHours: number;
  totalOvertimeHours: number;
  grandTotalHours: number;
  dbTotalOfficialHours: number;
  totalHiddenCount: number;
  hasAnyDiscrepancy: boolean;
  lecturers: LecturerSummary[];
  allClasses: string[];
  activeClassCount: number;
  totalSessionsCount: number;
}

export interface FacultyHeadSigner {
  name: string;
  showSignature: boolean;
}

export interface FilterSettings {
  reportName: string;
  semester?: string;
  year?: number;
  half?: string;
  fromDate: string; // YYYY-MM-DD
  toDate: string; // YYYY-MM-DD
  selectedClasses: string[];
  selectedLecturers: string[];
  academicOfficer: string;
  facultyHead?: string;
  facultyHeads?: FacultyHeadSigner[];
  headOfAcademic: string;
  documentDate: string; // YYYY-MM-DD
  showAcademicOfficer: boolean;
  showFacultyHead?: boolean;
  showHeadOfAcademic: boolean;
}

export type OvertimeStore = Record<string, number>;
export type NoteStore = Record<string, string>;

export interface TeachingReportSignatures {
  academicOfficer: string;
  facultyHead?: string;
  facultyHeads?: FacultyHeadSigner[];
  headOfAcademic: string;
  documentDate: string;
  showAcademicOfficer?: boolean;
  showFacultyHead?: boolean;
  showHeadOfAcademic?: boolean;
}

export interface TeachingReportRecord {
  id: string;
  name: string;
  from_date: string;
  to_date: string;
  semester?: string;
  year?: number;
  half?: string;
  filters: FilterSettings;
  signatures: TeachingReportSignatures;
  created_by?: string | null;
  created_by_email?: string | null;
  created_at?: string;
  updated_at?: string;
  status: 'draft' | 'final';
  total_hours?: number;
  official_hours?: number;
  overtime_hours?: number;
  sessions_count?: number;
  is_local_only?: boolean;
  is_stale?: boolean;
  stale_reason?: string | null;
}

export interface ReportStaleDiff {
  sessionId?: string;
  lecturerUser: string;
  lecturerName?: string;
  sessionDate: string;
  className: string;
  reportOvertime: number;
  globalOvertime: number;
  reportNote: string;
  globalNote: string;
  diffHours: number;
  diffType?: 'overtime' | 'deduction';
  isExcludedInReport?: boolean;
  isExcludedInGlobal?: boolean;
  officialHours?: number;
}

export type ExcludedStore = Record<string, boolean>;

export interface TeachingReportSessionRecord {
  id?: string;
  report_id?: string;
  lecturer_local_user: string;
  session_date: string;
  class_name: string;
  slots: string[];
  official_hours: number;
  overtime_hours: number;
  note?: string;
  is_manual: boolean;
  is_excluded?: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface ComparisonRow {
  localUser: string;
  fullName: string;
  reportOfficial: number;
  dbOfficial: number;
  diff: number;
  isMatch: boolean;
}

export interface ComparisonResult {
  hasDatabase: boolean;
  rows: ComparisonRow[];
  totalReportOfficial: number;
  totalDbOfficial: number;
  totalDiff: number;
  isAllMatch: boolean;
}

export interface CodReconciliationDiff {
  key: string;
  lecturerUser: string;
  sessionDate: string;
  dateFormatted: string;
  className: string;
  isManual: boolean;
  previousCod: number;
  currentCod: number;
  diffHours: number;
  status: 'missing_in_current' | 'added_in_current' | 'changed';
  note?: string;
}

export interface CodReconciliationResult {
  previousReportId: string;
  previousReportName: string;
  previousUpdatedAt?: string;
  previousTotalCod: number;
  currentTotalCod: number;
  diffHours: number;
  isMatch: boolean;
  diffs: CodReconciliationDiff[];
}

export interface UnsavedChangeItem {
  sessionKey: string;
  lecturerUser: string;
  dateFormatted: string;
  className: string;
  isManual: boolean;
  overtimeHours: number;
  note: string;
}

export interface UnsavedChangesSummary {
  rowCount: number;
  totalCodHours: number;
  items: UnsavedChangeItem[];
}
