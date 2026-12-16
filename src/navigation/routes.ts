import { ActiveTab } from '../types';

export interface NavRouteItem {
  id: ActiveTab;
  path: string;
  label: string;
  shortLabel?: string;
}

export const TAB_TO_PATH: Record<ActiveTab, string> = {
  landing: '/',
  pathway: '/pathway',
  transcript: '/transcript',
  catalog: '/catalog',
  failed: '/failed-students',
  planning: '/course-planning',
  student_list: '/student-list',
  ne_plan: '/ne-plan',
  reschedule: '/reschedule',
  class_arrangement: '/class-arrangement',
  exam_documents: '/exam-documents',
  lecturer_report: '/lecturer-report',
  attendance_review: '/attendance-review',
  vov_management: '/vov-management',
};

export const NAV_ROUTE_ITEMS: NavRouteItem[] = [
  { id: 'landing', path: TAB_TO_PATH.landing, label: 'Academic portal' },
  { id: 'pathway', path: TAB_TO_PATH.pathway, label: 'Pathway matrix' },
  { id: 'transcript', path: TAB_TO_PATH.transcript, label: 'Transcript' },
  {
    id: 'catalog',
    path: TAB_TO_PATH.catalog,
    label: 'Catalog & prereqs',
  },
  { id: 'failed', path: TAB_TO_PATH.failed, label: 'Failed students' },
  { id: 'planning', path: TAB_TO_PATH.planning, label: 'Course planning' },
  { id: 'student_list', path: TAB_TO_PATH.student_list, label: 'Student list' },
  { id: 'ne_plan', path: TAB_TO_PATH.ne_plan, label: 'NE plan' },
  { id: 'reschedule', path: TAB_TO_PATH.reschedule, label: 'Smart reschedule' },
  { id: 'class_arrangement', path: TAB_TO_PATH.class_arrangement, label: 'Class arrangement' },
  { id: 'exam_documents', path: TAB_TO_PATH.exam_documents, label: 'Exam documents' },
  { id: 'lecturer_report', path: TAB_TO_PATH.lecturer_report, label: 'Lecturer report' },
  { id: 'attendance_review', path: TAB_TO_PATH.attendance_review, label: 'Attendance review' },
  { id: 'vov_management', path: TAB_TO_PATH.vov_management, label: 'VOV management' },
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
