import { ActiveTab } from '../types';

export interface NavRouteItem {
  id: ActiveTab;
  path: string;
  label: string;
  shortLabel?: string;
}

export const TAB_TO_PATH: Record<ActiveTab, string> = {
  landing: '/',
  statistics_dashboard: '/statistics-dashboard',
  high_school: '/high-school',
  fe_report: '/fe-report',
  english_qualification: '/english-qualification',
  assignments: '/assignments',
  canvas_access: '/canvas-access',
  pathway: '/pathway',
  transcript: '/transcript',
  course_sequence: '/course-sequence',
  catalog: '/catalog',
  failed: '/failed-students',
  planning: '/course-planning',
  student_list: '/student-list',
  performance_report: '/performance-report',
  ne_plan: '/ne-plan',
  reschedule: '/reschedule',
  class_arrangement: '/class-arrangement',
  exam_schedule: '/exam-schedule',
  exam_documents: '/exam-documents',
  lecturer_report: '/lecturer-report',
  attendance_review: '/attendance-review',
  vov_management: '/vov-management',
  gced_survey: '/gced-vov-survey',
  gced_lecturers: '/gced-lecturers',
  placement_check: '/placement-check',
  exam_evidence: '/exam-evidence',
  roll_call_attendance: '/roll-call-attendance',
  student_decision: '/student-decision',
  transcript_pool: '/transcript-pool',
  qr_pool: '/qr-pool',
  student_information: '/student-information',
  lecturer_information: '/lecturer-information',
  data_sync: '/data-sync',
  admin: '/admin',
};

export interface NavSection {
  id: string;
  label: string;
  itemIds: ActiveTab[];
}

export const NAV_SECTIONS: NavSection[] = [
  {
    id: 'all_of_overall',
    label: 'All of overall',
    itemIds: ['landing', 'statistics_dashboard', 'high_school', 'fe_report', 'english_qualification', 'assignments', 'canvas_access'],
  },
  {
    id: 'portal',
    label: 'Portal & Students',
    itemIds: ['pathway', 'transcript', 'student_list', 'performance_report', 'ne_plan'],
  },
  {
    id: 'planning',
    label: 'Curriculum & Planning',
    itemIds: ['course_sequence', 'catalog', 'failed', 'planning', 'reschedule', 'class_arrangement'],
  },
  {
    id: 'operations',
    label: 'Exam & Attendance',
    itemIds: ['exam_schedule', 'exam_documents', 'attendance_review'],
  },
  {
    id: 'gced_vov',
    label: 'GCED & VOV',
    itemIds: ['vov_management', 'gced_survey', 'gced_lecturers', 'placement_check'],
  },
  {
    id: 'lecturer_qa',
    label: 'Lecturer & QA',
    itemIds: ['lecturer_report', 'exam_evidence', 'roll_call_attendance', 'student_decision'],
  },
  {
    id: 'material_support',
    label: 'Material support',
    itemIds: ['transcript_pool', 'qr_pool', 'student_information', 'lecturer_information'],
  },
];

export const NAV_ROUTE_ITEMS: NavRouteItem[] = [
  { id: 'landing', path: TAB_TO_PATH.landing, label: 'Academic portal' },
  {
    id: 'statistics_dashboard',
    path: TAB_TO_PATH.statistics_dashboard,
    label: 'Statistics dashboard',
  },
  { id: 'high_school', path: TAB_TO_PATH.high_school, label: 'High school' },
  { id: 'fe_report', path: TAB_TO_PATH.fe_report, label: 'FE report' },
  { id: 'english_qualification', path: TAB_TO_PATH.english_qualification, label: 'English qualification' },
  { id: 'assignments', path: TAB_TO_PATH.assignments, label: 'Assignments' },
  { id: 'canvas_access', path: TAB_TO_PATH.canvas_access, label: 'Canvas access' },
  { id: 'pathway', path: TAB_TO_PATH.pathway, label: 'Pathway matrix' },
  { id: 'transcript', path: TAB_TO_PATH.transcript, label: 'Transcript' },
  {
    id: 'course_sequence',
    path: TAB_TO_PATH.course_sequence,
    label: 'Course sequence',
  },
  {
    id: 'catalog',
    path: TAB_TO_PATH.catalog,
    label: 'Catalog & prereqs',
  },
  { id: 'failed', path: TAB_TO_PATH.failed, label: 'Failed students' },
  { id: 'planning', path: TAB_TO_PATH.planning, label: 'Course planning' },
  { id: 'student_list', path: TAB_TO_PATH.student_list, label: 'Student list' },
  { id: 'performance_report', path: TAB_TO_PATH.performance_report, label: 'Performance report' },
  { id: 'ne_plan', path: TAB_TO_PATH.ne_plan, label: 'NE plan' },
  { id: 'reschedule', path: TAB_TO_PATH.reschedule, label: 'Smart reschedule' },
  { id: 'class_arrangement', path: TAB_TO_PATH.class_arrangement, label: 'Class arrangement' },
  { id: 'exam_schedule', path: TAB_TO_PATH.exam_schedule, label: 'Exam schedule' },
  { id: 'exam_documents', path: TAB_TO_PATH.exam_documents, label: 'Exam documents' },
  { id: 'lecturer_report', path: TAB_TO_PATH.lecturer_report, label: 'Teaching hours report' },
  { id: 'attendance_review', path: TAB_TO_PATH.attendance_review, label: 'Attendance review' },
  { id: 'vov_management', path: TAB_TO_PATH.vov_management, label: 'VOV management' },
  { id: 'gced_survey', path: TAB_TO_PATH.gced_survey, label: 'GCED & VOV survey' },
  { id: 'gced_lecturers', path: TAB_TO_PATH.gced_lecturers, label: 'GCED lecturers' },
  { id: 'placement_check', path: TAB_TO_PATH.placement_check, label: 'Placement check' },
  { id: 'exam_evidence', path: TAB_TO_PATH.exam_evidence, label: 'Exam evidence' },
  {
    id: 'roll_call_attendance',
    path: TAB_TO_PATH.roll_call_attendance,
    label: 'Roll call attendance',
  },
  {
    id: 'student_decision',
    path: TAB_TO_PATH.student_decision,
    label: 'Student decision',
  },
  { id: 'transcript_pool', path: TAB_TO_PATH.transcript_pool, label: 'Transcript pool' },
  { id: 'qr_pool', path: TAB_TO_PATH.qr_pool, label: 'QR pool' },
  { id: 'student_information', path: TAB_TO_PATH.student_information, label: 'Student information' },
  { id: 'lecturer_information', path: TAB_TO_PATH.lecturer_information, label: 'Lecturer information' },
  { id: 'data_sync', path: TAB_TO_PATH.data_sync, label: 'Data sync & schema' },
  { id: 'admin', path: TAB_TO_PATH.admin, label: 'Admin' },
];

const PATH_TO_TAB_MAP = new Map<string, ActiveTab>(
  (Object.entries(TAB_TO_PATH) as [ActiveTab, string][]).map(([tab, path]) => [path, tab])
);

export function normalizePathname(pathname: string): string {
  const trimmed = (pathname || '/').trim();
  if (!trimmed || trimmed === '/') return '/';
  const withoutTrailing = trimmed.replace(/\/+$/, '');
  return (withoutTrailing || '/').toLowerCase();
}

export function pathToTab(pathname: string): ActiveTab | null {
  const normalized = normalizePathname(pathname);
  return PATH_TO_TAB_MAP.get(normalized) ?? null;
}
