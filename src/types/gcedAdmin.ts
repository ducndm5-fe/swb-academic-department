export type GcedAdminSubTab = 'overview' | 'approvals' | 'roles' | 'reports';

export type GcedRequestStatus =
  | 'draft'
  | 'pending_approval'
  | 'partially_approved'
  | 'approved'
  | 'rejected';

export type GcedLogisticsItemStatus = 'pending' | 'approved' | 'rejected';

export type GcedRequestKind = 'tutoring' | 'cod' | 'logistics';

export type GcedReviewAction =
  | 'approved'
  | 'partially_approved'
  | 'rejected'
  | 'returned_to_draft'
  | 'edited';

export type GcedPositionType =
  | 'programme_head'
  | 'unit_chair'
  | 'lecturer'
  | 'coordinator'
  | 'tutor';

export interface GcedPositionMeta {
  id: GcedPositionType;
  label: string;
  shortLabel: string;
  description: string;
  defaultRequireHours: boolean;
  defaultMinHours: number;
}

export const GCED_POSITION_OPTIONS: GcedPositionMeta[] = [
  {
    id: 'programme_head',
    label: 'Programme Head',
    shortLabel: 'Programme Head',
    description: 'Chức vụ hiển thị — không bị ràng quota 8h',
    defaultRequireHours: false,
    defaultMinHours: 0,
  },
  {
    id: 'unit_chair',
    label: 'Unit Chair',
    shortLabel: 'Unit Chair',
    description: 'Bắt buộc đủ 8h (COD + Tutoring) trong chu kỳ lương mới hiện Teaching Hours Report',
    defaultRequireHours: true,
    defaultMinHours: 8,
  },
  {
    id: 'lecturer',
    label: 'Lecturer',
    shortLabel: 'Lecturer',
    description: 'Giảng viên thường — mặc định không bị ràng 8h để xem Teaching Hours Report',
    defaultRequireHours: false,
    defaultMinHours: 0,
  },
  {
    id: 'coordinator',
    label: 'Course Coordinator',
    shortLabel: 'Coordinator',
    description: 'Điều phối môn học — mặc định không bị ràng 8h',
    defaultRequireHours: false,
    defaultMinHours: 0,
  },
  {
    id: 'tutor',
    label: 'Tutor / TA',
    shortLabel: 'Tutor',
    description: 'Trợ giảng / Tutor — mặc định không bị ràng 8h',
    defaultRequireHours: false,
    defaultMinHours: 0,
  },
];

export const GCED_POSITION_MAP: Record<GcedPositionType, GcedPositionMeta> = {
  programme_head: GCED_POSITION_OPTIONS[0],
  unit_chair: GCED_POSITION_OPTIONS[1],
  lecturer: GCED_POSITION_OPTIONS[2],
  coordinator: GCED_POSITION_OPTIONS[3],
  tutor: GCED_POSITION_OPTIONS[4],
};

export interface GcedTermOption {
  termCode: string; // e.g. 'Sep-26'
  semester: string; // 'Fall' | 'Summer' | 'Spring'
  year: number;
  termOrder: number;
  classCount: number;
}

export interface GcedPayrollCycle {
  start: string; // YYYY-MM-DD (16th)
  end: string; // YYYY-MM-DD (15th)
  label: string; // e.g. '16 Nov – 15 Dec 2026'
  shortLabel: string; // e.g. '16/11 – 15/12/2026'
}

export interface GcedLecturerProfile {
  localUser: string;
  displayHandle: string;
  fullName: string;
  emailFpt?: string;
  email?: string;
  emailAu?: string;
  major?: string;
  title?: string;
  fulltimeParttime?: string;
  aliases: string[];
  isActiveInTerm: boolean;
  isFallback?: boolean;
}

export interface GcedLecturerRoleRecord {
  id?: string;
  term_code: string;
  lecturer_user: string;
  lecturer_name?: string | null;
  lecturer_email?: string | null;
  position: GcedPositionType;
  require_cod_tutor_hours: boolean;
  min_required_hours: number;
  notes: string;
  updated_by_email?: string | null;
  updated_at?: string;
}

export interface GcedTutoringStudentRef {
  student_code: string;
  student_login: string;
  name: string;
}

export interface GcedTutoringBooking {
  id: string;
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
  selected_students: GcedTutoringStudentRef[];
  topic: string;
  notes?: string;
  status: GcedRequestStatus;
  submitted_at?: string | null;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  review_note?: string | null;
  review_action?: GcedReviewAction | null;
  admin_edited_by?: string | null;
  admin_edited_at?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface GcedCodBooking {
  id: string;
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
  status: GcedRequestStatus;
  submitted_at?: string | null;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  review_note?: string | null;
  review_action?: GcedReviewAction | null;
  admin_edited_by?: string | null;
  admin_edited_at?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface GcedLogisticsItem {
  item_id?: string;
  category: string;
  item_name: string;
  quantity: number;
  unit: string;
  note?: string;
  item_status?: GcedLogisticsItemStatus;
  approved_quantity?: number | null;
  admin_note?: string | null;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
}

export interface GcedLogisticsItemSummary {
  total: number;
  approved: number;
  rejected: number;
  pending: number;
}

export interface GcedLogisticsRequest {
  id: string;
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
  items: GcedLogisticsItem[];
  additional_notes?: string;
  policy_acknowledged: boolean;
  status: GcedRequestStatus;
  submitted_at?: string | null;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  review_note?: string | null;
  review_action?: GcedReviewAction | null;
  admin_edited_by?: string | null;
  admin_edited_at?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface GcedUnifiedApprovalItem {
  key: string; // `${kind}:${id}`
  id: string;
  kind: GcedRequestKind;
  term_code: string;
  lecturer_user: string;
  lecturer_name: string;
  lecturer_email?: string;
  position: GcedPositionType;
  target_date: string; // booking_date or use_date
  time_label: string;
  hours: number; // 0 for logistics
  class_name?: string;
  room_location?: string;
  summary_title: string;
  details: string;
  status: GcedRequestStatus;
  submitted_at?: string | null;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  review_note?: string | null;
  review_action?: GcedReviewAction | null;
  admin_edited_by?: string | null;
  admin_edited_at?: string | null;
  created_at?: string;
  rawTutoring?: GcedTutoringBooking;
  rawCod?: GcedCodBooking;
  rawLogistics?: GcedLogisticsRequest;
  logisticsSummary?: GcedLogisticsItemSummary;
}

export interface GcedStudentWeeklyReport {
  id: string;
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
  rating: '' | 'excelling' | 'on_track' | 'needs_support' | 'at_risk';
  comment: string;
  updated_at?: string;
}

export interface GcedClassWeeklyReport {
  id: string;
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
  overall_status: '' | 'great' | 'good' | 'needs_attention' | 'critical';
  comment: string;
  updated_at?: string;
}

export interface GcedClassSummary {
  className: string;
  subjectCode: string;
  subjectName: string;
  studentCount: number;
  sessionCount: number;
  lecturerHandles: string[];
}

export interface GcedStudentRosterItem {
  studentKey: string;
  studentCode: string;
  studentLogin: string;
  studentName: string;
  className: string;
  lecturerHandles: string[];
}

export interface GcedLecturerOverviewRow {
  profile: GcedLecturerProfile;
  role: GcedLecturerRoleRecord;
  classes: GcedClassSummary[];
  totalStudents: number;
  totalSessions: number;
  // Payroll cycle hours (16th -> 15th)
  cycleCodApprovedHours: number;
  cycleCodPendingHours: number;
  cycleTutoringApprovedHours: number;
  cycleTutoringPendingHours: number;
  cycleCombinedHours: number; // approved + pending (same metric as lecturer portal)
  cycleApprovedOnlyHours: number;
  isTeachingReportUnlocked: boolean;
  missingHoursForReport: number;
  // Approval queue counts
  pendingTutoring: number;
  pendingCod: number;
  pendingLogistics: number;
  partialLogistics: number;
  totalPending: number;
  // Weekly report counts in selected term
  studentReportsCount: number;
  classReportsCount: number;
  atRiskStudentsCount: number;
  // Official teaching_reports status if published
  officialReportHours: number;
  hasOfficialReport: boolean;
}

export interface GcedAdminTableState {
  lecturerRoles: boolean;
  rolesTermScoped: boolean;
  studentWeeklyReports: boolean;
  classWeeklyReports: boolean;
  tutoringBookings: boolean;
  codBookings: boolean;
  logisticsRequests: boolean;
  reviewAuditColumns: boolean;
}

export interface GcedAdminBundle {
  term: GcedTermOption;
  lecturers: GcedLecturerProfile[];
  rolesByUser: Record<string, GcedLecturerRoleRecord>;
  classesByNorm: Record<string, GcedClassSummary>;
  studentRoster: GcedStudentRosterItem[];
  lecturerClassesMap: Record<string, GcedClassSummary[]>;
  tutoringBookings: GcedTutoringBooking[];
  codBookings: GcedCodBooking[];
  logisticsRequests: GcedLogisticsRequest[];
  studentReports: GcedStudentWeeklyReport[];
  classReports: GcedClassWeeklyReport[];
  officialReportHoursByHandle: Record<string, number>;
  tableState: GcedAdminTableState;
}
