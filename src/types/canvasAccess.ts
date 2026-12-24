export type CanvasAccessStatus = 'convenor' | 'ta' | 'no_access';

export type CanvasReconcileStatus =
  | 'matched'       // Có trong course_list & có link Canvas
  | 'missing_link'  // Có mở lớp trong course_list nhưng chưa có link Canvas (hoặc chưa có trong bảng)
  | 'orphan_link';  // Có link Canvas nhưng chưa thấy trong course_list

export interface CanvasStaffMember {
  id: string;
  handle: string;
  full_name?: string | null;
  email_fe?: string | null;
  email_swin?: string | null;
  display_order: number;
  is_active?: boolean;
}

export interface CanvasCourseRow {
  id: string;
  semester: string;          // e.g. 'Sep-26', 'Jan-27'
  major: string;             // e.g. 'BUS', 'CS', 'MCMN', 'DES'
  subj_code: string;         // e.g. 'MDA10008'
  subj_name: string;
  link_canvas: string;
  canvas_course_id?: string | null;
  note?: string;
  updated_by_email?: string | null;
  updated_at?: string;
}

export interface CanvasAccessEntry {
  course_id: string;
  staff_handle: string;
  access_status: CanvasAccessStatus;
  updated_by_email?: string | null;
  updated_at?: string;
}

export interface CourseListSummaryItem {
  semester: string;          // normalized 'Mmm-YY'
  subj_code: string;         // uppercase
  subj_name: string;
  class_names: string[];
  lecturer_handles: string[]; // lowercased normalized tokens from course_list.lecturers
  total_students: number;
}

export interface CanvasReconciledRow {
  key: string;                        // `${semester}::${subj_code}`
  course: CanvasCourseRow | null;     // null when purely missing from canvas_access_courses
  courseListItem: CourseListSummaryItem | null;
  semester: string;
  major: string;
  subj_code: string;
  subj_name: string;
  link_canvas: string;
  canvas_course_id: string | null;
  reconcileStatus: CanvasReconcileStatus;
  accessByHandle: Record<string, CanvasAccessStatus>;
  convenorCount: number;
  taCount: number;
  hasNoConvenor: boolean;
  hasNoAccessAtAll: boolean;
  isDuplicateLink: boolean;
  isInvalidUrl: boolean;
  missingAssignedLecturers: string[]; // handles in course_list.lecturers that lack access in matrix
}

export interface CanvasTableState {
  staffTable: boolean;
  coursesTable: boolean;
  entriesTable: boolean;
}

export interface CanvasAccessBundle {
  staff: CanvasStaffMember[];
  courses: CanvasCourseRow[];
  entries: CanvasAccessEntry[];
  courseListItems: CourseListSummaryItem[];
  availableLecturers: Array<{
    handle: string;
    fullName: string;
    emailFe: string;
    emailSwin: string;
  }>;
  availableTerms: string[];
  tableState: CanvasTableState;
  isLocalFallback: boolean;
}

export interface ParsedPasteStaffColumn {
  handle: string;
  email_fe: string;
  email_swin: string;
  colIndex: number;
}

export interface ParsedPasteCourseRow {
  semester: string;
  major: string;
  subj_code: string;
  subj_name: string;
  link_canvas: string;
  accessByHandle: Record<string, CanvasAccessStatus>;
}

export interface ParsedExcelPasteResult {
  staffColumns: ParsedPasteStaffColumn[];
  rows: ParsedPasteCourseRow[];
  warnings: string[];
  detectedSemesters: string[];
}

export const CANVAS_STATUS_META: Record<
  CanvasAccessStatus,
  {
    label: string;
    shortLabel: string;
    cellClass: string;
    badgeClass: string;
    nextStatus: CanvasAccessStatus;
  }
> = {
  convenor: {
    label: 'Convenor',
    shortLabel: 'Convenor',
    cellClass:
      'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100/90 font-semibold',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    nextStatus: 'ta',
  },
  ta: {
    label: 'TA',
    shortLabel: 'TA',
    cellClass:
      'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100/90 font-semibold',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    nextStatus: 'no_access',
  },
  no_access: {
    label: 'No access',
    shortLabel: '—',
    cellClass:
      'bg-surface text-ink-muted border-transparent hover:bg-surface-subtle hover:text-ink-secondary',
    badgeClass: 'bg-surface-subtle text-ink-muted border-border-hairline',
    nextStatus: 'convenor',
  },
};
