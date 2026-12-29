import * as XLSX from 'xlsx';
import {
  AssignmentPerson,
  AssignmentPriority,
  AssignmentStatus,
  AssignmentTask,
} from '../../services/assignmentsService';

export const DEFAULT_ASSIGN_TO_HANDLES = ['ducndm5', 'hadtt61'];
export const DEFAULT_REPORT_TO_HANDLES = ['landh4', 'locnth4', 'oanhvtk8', 'tranlq'];

export const ASSIGNMENT_CATEGORIES = [
  'Học vụ',
  'Khảo thí',
  'Sinh viên',
  'Giảng viên',
  'Báo cáo',
  'GCED / VOV',
  'Sự kiện / Họp',
  'Khác',
] as const;

export const ASSIGNMENT_STATUS_LIST: Array<{
  key: AssignmentStatus;
  label: string;
  shortLabel: string;
  textClass: string;
  btnClass: string;
  dotColor: string;
}> = [
  {
    key: 'todo',
    label: 'Chưa làm',
    shortLabel: 'Chưa làm',
    textClass: 'text-slate-700',
    btnClass: 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100',
    dotColor: 'bg-slate-400',
  },
  {
    key: 'in_progress',
    label: 'Đang làm',
    shortLabel: 'Đang làm',
    textClass: 'text-blue-700',
    btnClass: 'border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100',
    dotColor: 'bg-blue-600',
  },
  {
    key: 'waiting_review',
    label: 'Chờ báo cáo',
    shortLabel: 'Chờ báo cáo',
    textClass: 'text-amber-700',
    btnClass: 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100',
    dotColor: 'bg-amber-500',
  },
  {
    key: 'blocked',
    label: 'Vướng mắc',
    shortLabel: 'Vướng mắc',
    textClass: 'text-rose-700',
    btnClass: 'border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100',
    dotColor: 'bg-rose-600',
  },
  {
    key: 'done',
    label: 'Hoàn thành',
    shortLabel: 'Hoàn thành',
    textClass: 'text-emerald-700',
    btnClass: 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100',
    dotColor: 'bg-emerald-600',
  },
];

export const ASSIGNMENT_STATUS_MAP: Record<
  AssignmentStatus,
  (typeof ASSIGNMENT_STATUS_LIST)[number]
> = ASSIGNMENT_STATUS_LIST.reduce(
  (acc, item) => {
    acc[item.key] = item;
    return acc;
  },
  {} as Record<AssignmentStatus, (typeof ASSIGNMENT_STATUS_LIST)[number]>
);

export const ASSIGNMENT_PRIORITY_LIST: Array<{
  key: AssignmentPriority;
  label: string;
  textClass: string;
  rank: number;
}> = [
  { key: 'urgent', label: 'Khẩn', textClass: 'text-rose-700 font-semibold', rank: 4 },
  { key: 'high', label: 'Cao', textClass: 'text-amber-700 font-semibold', rank: 3 },
  { key: 'normal', label: 'Bình thường', textClass: 'text-ink-muted', rank: 2 },
  { key: 'low', label: 'Thấp', textClass: 'text-slate-400', rank: 1 },
];

export const ASSIGNMENT_PRIORITY_MAP: Record<
  AssignmentPriority,
  (typeof ASSIGNMENT_PRIORITY_LIST)[number]
> = ASSIGNMENT_PRIORITY_LIST.reduce(
  (acc, item) => {
    acc[item.key] = item;
    return acc;
  },
  {} as Record<AssignmentPriority, (typeof ASSIGNMENT_PRIORITY_LIST)[number]>
);

/* ============================================================
   Local-timezone-safe ISO Week Utilities (Monday -> Sunday)
   ============================================================ */

export function toLocalIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseLocalIsoDate(iso: string): Date {
  const parts = iso.split('-').map(Number);
  return new Date(parts[0] || 2026, (parts[1] || 1) - 1, parts[2] || 1, 12, 0, 0, 0);
}

export function getTodayIso(): string {
  return toLocalIsoDate(new Date());
}

/** Returns YYYY-MM-DD of the Monday for the week containing `dateOrIso`. */
export function getMondayIso(dateOrIso: Date | string): string {
  const d = typeof dateOrIso === 'string' ? parseLocalIsoDate(dateOrIso) : new Date(dateOrIso);
  d.setHours(12, 0, 0, 0);
  const day = d.getDay(); // 0=Sun, 1=Mon, ..., 6=Sat
  const diffToMonday = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diffToMonday);
  return toLocalIsoDate(d);
}

export function addDaysIso(iso: string, days: number): string {
  const d = parseLocalIsoDate(iso);
  d.setDate(d.getDate() + days);
  return toLocalIsoDate(d);
}

export function getWeekDays(weekStartIso: string): Array<{
  iso: string;
  labelShort: string;
  labelFull: string;
  dayNum: string;
  monthNum: string;
  ddMm: string;
  isWeekend: boolean;
  isToday: boolean;
}> {
  const todayIso = getTodayIso();
  const shortNames = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
  const fullNames = [
    'Thứ Hai',
    'Thứ Ba',
    'Thứ Tư',
    'Thứ Năm',
    'Thứ Sáu',
    'Thứ Bảy',
    'Chủ Nhật',
  ];

  return Array.from({ length: 7 }, (_, i) => {
    const iso = addDaysIso(weekStartIso, i);
    const [, m, d] = iso.split('-');
    return {
      iso,
      labelShort: shortNames[i],
      labelFull: fullNames[i],
      dayNum: d,
      monthNum: m,
      ddMm: `${d}/${m}`,
      isWeekend: i >= 5,
      isToday: iso === todayIso,
    };
  });
}

/** ISO-8601 week number (1..53). */
export function getIsoWeekNumber(dateOrIso: Date | string): { week: number; year: number } {
  const d = typeof dateOrIso === 'string' ? parseLocalIsoDate(dateOrIso) : new Date(dateOrIso);
  const utc = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dayNum = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return { week, year: utc.getUTCFullYear() };
}

export function formatShortDateVn(iso?: string | null): string {
  if (!iso) return '';
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}`;
}

export function formatFullDateVn(iso?: string | null): string {
  if (!iso) return '';
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function formatWeekRangeLabel(weekStartIso: string): string {
  const sundayIso = addDaysIso(weekStartIso, 6);
  const [y1, m1, d1] = weekStartIso.split('-');
  const [y2, m2, d2] = sundayIso.split('-');
  if (y1 === y2 && m1 === m2) return `${d1} – ${d2}/${m2}/${y2}`;
  if (y1 === y2) return `${d1}/${m1} – ${d2}/${m2}/${y2}`;
  return `${d1}/${m1}/${y1} – ${d2}/${m2}/${y2}`;
}

export function getWeekDeltaLabel(weekStartIso: string, currentWeekStartIso: string): string {
  const a = parseLocalIsoDate(weekStartIso).getTime();
  const b = parseLocalIsoDate(currentWeekStartIso).getTime();
  const diffWeeks = Math.round((a - b) / (7 * 86400000));
  if (diffWeeks === 0) return 'Tuần hiện tại';
  if (diffWeeks === -1) return 'Tuần trước';
  if (diffWeeks === 1) return 'Tuần sau';
  return diffWeeks > 0 ? `+${diffWeeks} tuần` : `${diffWeeks} tuần`;
}

export function isTaskOverdue(task: AssignmentTask, todayIso = getTodayIso()): boolean {
  if (task.status === 'done') return false;
  if (task.due_date) {
    return task.due_date < todayIso;
  }
  // If no specific due date, consider overdue only if its entire week already ended
  const weekEnd = addDaysIso(task.week_start, 6);
  return weekEnd < todayIso;
}

export function isTaskDueToday(task: AssignmentTask, todayIso = getTodayIso()): boolean {
  if (task.status === 'done') return false;
  return task.due_date === todayIso;
}

export function buildMergedRosters(people: AssignmentPerson[]): {
  assignToList: AssignmentPerson[];
  reportToList: AssignmentPerson[];
  nameMap: Map<string, string>;
} {
  const nameMap = new Map<string, string>();
  const assignMap = new Map<string, AssignmentPerson>();
  const reportMap = new Map<string, AssignmentPerson>();

  for (const h of DEFAULT_ASSIGN_TO_HANDLES) {
    assignMap.set(h, { handle: h, role_group: 'assign_to', isDefault: true });
  }
  for (const h of DEFAULT_REPORT_TO_HANDLES) {
    reportMap.set(h, { handle: h, role_group: 'report_to', isDefault: true });
  }

  for (const p of people) {
    const h = p.handle.trim().toLowerCase();
    if (!h) continue;
    if (p.display_name) nameMap.set(h, p.display_name);
    if (p.role_group === 'assign_to' || p.role_group === 'both') {
      const existing = assignMap.get(h);
      assignMap.set(h, { ...existing, ...p, handle: h, isDefault: existing?.isDefault });
    }
    if (p.role_group === 'report_to' || p.role_group === 'both') {
      const existing = reportMap.get(h);
      reportMap.set(h, { ...existing, ...p, handle: h, isDefault: existing?.isDefault });
    }
  }

  const sortFn = (a: AssignmentPerson, b: AssignmentPerson) => a.handle.localeCompare(b.handle);
  return {
    assignToList: Array.from(assignMap.values()).sort(sortFn),
    reportToList: Array.from(reportMap.values()).sort(sortFn),
    nameMap,
  };
}

export function generateWeeklyReportText(options: {
  weekStartIso: string;
  tasks: AssignmentTask[];
  groupBy: 'status' | 'report_to' | 'assign_to';
  includeNotes: boolean;
  includeDone: boolean;
}): string {
  const { weekStartIso, tasks, groupBy, includeNotes, includeDone } = options;
  const { week, year } = getIsoWeekNumber(weekStartIso);
  const range = formatWeekRangeLabel(weekStartIso);
  const filtered = includeDone ? tasks : tasks.filter((t) => t.status !== 'done');
  const todayIso = getTodayIso();

  const doneCount = tasks.filter((t) => t.status === 'done').length;
  const inProgCount = tasks.filter(
    (t) => t.status === 'in_progress' || t.status === 'waiting_review'
  ).length;
  const overdueCount = tasks.filter((t) => isTaskOverdue(t, todayIso)).length;

  const lines: string[] = [
    `BÁO CÁO CÔNG VIỆC TUẦN ${week}/${year} (${range})`,
    `Tổng quan: ${tasks.length} việc | Hoàn thành: ${doneCount} | Đang làm/Chờ báo cáo: ${inProgCount}${
      overdueCount > 0 ? ` | Quá hạn: ${overdueCount}` : ''
    }`,
    '',
  ];

  const formatTaskLine = (t: AssignmentTask, idx: number): string => {
    const statusLabel = ASSIGNMENT_STATUS_MAP[t.status]?.label || t.status;
    const dueTxt = t.due_date ? ` (Hạn ${formatShortDateVn(t.due_date)})` : '';
    const main = t.title ? `${t.title}${t.details && t.details !== t.title ? ` — ${t.details}` : ''}` : t.details;
    const compactMain = main.replace(/\s*\n\s*/g, '; ');
    const assign = t.assign_to.length > 0 ? t.assign_to.join(', ') : 'Chưa giao';
    const report = t.report_to.length > 0 ? t.report_to.join(', ') : '—';
    const parts = [`${idx + 1}. [${statusLabel}] ${compactMain}${dueTxt}`];
    parts.push(`   • Thực hiện: ${assign} | Báo cáo: ${report}`);
    if (t.report_summary) {
      parts.push(`   • Kết quả: ${t.report_summary.replace(/\s*\n\s*/g, '; ')}`);
    }
    if (includeNotes && t.note) {
      parts.push(`   • Note: ${t.note.replace(/\s*\n\s*/g, '; ')}`);
    }
    return parts.join('\n');
  };

  if (filtered.length === 0) {
    lines.push('Không có công việc nào khớp điều kiện lọc.');
    return lines.join('\n');
  }

  if (groupBy === 'status') {
    const groups: AssignmentStatus[] = ['done', 'waiting_review', 'in_progress', 'blocked', 'todo'];
    for (const s of groups) {
      const items = filtered.filter((t) => t.status === s);
      if (items.length === 0) continue;
      lines.push(`▸ ${ASSIGNMENT_STATUS_MAP[s].label.toUpperCase()} (${items.length})`);
      items.forEach((t, i) => lines.push(formatTaskLine(t, i)));
      lines.push('');
    }
  } else {
    const buckets = new Map<string, AssignmentTask[]>();
    for (const t of filtered) {
      const keys =
        groupBy === 'report_to'
          ? t.report_to.length > 0
            ? t.report_to
            : ['(Chưa gắn người báo cáo)']
          : t.assign_to.length > 0
            ? t.assign_to
            : ['(Chưa giao người thực hiện)'];
      for (const k of keys) {
        if (!buckets.has(k)) buckets.set(k, []);
        buckets.get(k)!.push(t);
      }
    }
    const sortedKeys = Array.from(buckets.keys()).sort((a, b) => a.localeCompare(b));
    for (const key of sortedKeys) {
      const items = buckets.get(key)!;
      const heading = groupBy === 'report_to' ? `Báo cáo tới: ${key}` : `Phụ trách: ${key}`;
      lines.push(`▸ ${heading} (${items.length})`);
      items.forEach((t, i) => lines.push(formatTaskLine(t, i)));
      lines.push('');
    }
  }

  return lines.join('\n').trim();
}

export function exportAssignmentsToExcel(tasks: AssignmentTask[], weekStartIso: string): void {
  const { week, year } = getIsoWeekNumber(weekStartIso);
  const rows = tasks.map((t, idx) => ({
    STT: idx + 1,
    Tuần: `Tuần ${getIsoWeekNumber(t.week_start).week}/${getIsoWeekNumber(t.week_start).year} (${formatWeekRangeLabel(t.week_start)})`,
    'Chi tiết công việc':
      t.title && t.details && t.title !== t.details ? `${t.title}\n${t.details}` : t.details || t.title,
    'Assign to': t.assign_to.join(', '),
    'Report to': t.report_to.join(', '),
    'Trạng thái': ASSIGNMENT_STATUS_MAP[t.status]?.label || t.status,
    'Ưu tiên': ASSIGNMENT_PRIORITY_MAP[t.priority]?.label || t.priority,
    'Danh mục': t.category || '',
    'Hạn hoàn thành': formatFullDateVn(t.due_date),
    Note: t.note || '',
    'Báo cáo kết quả': t.report_summary || '',
    'Kéo từ tuần trước': t.carried_from_week ? formatFullDateVn(t.carried_from_week) : '',
  }));

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [
    { wch: 5 },
    { wch: 24 },
    { wch: 46 },
    { wch: 22 },
    { wch: 26 },
    { wch: 15 },
    { wch: 12 },
    { wch: 14 },
    { wch: 14 },
    { wch: 36 },
    { wch: 36 },
    { wch: 16 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, `Tuan_${week}_${year}`);
  XLSX.writeFile(wb, `Assignments_Tuan_${week}_${year}.xlsx`);
}
