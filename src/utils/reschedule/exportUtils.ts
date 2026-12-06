import { AppliedChangeRecord } from '../../types/reschedule';
import { formatDateEnglish, formatSlotsLabel, getSlotTimeRange } from './dateUtils';

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function exportAppliedChangesToExcel(changes: AppliedChangeRecord[]): void {
  const headers = [
    'No',
    'Approved At',
    'Applied By',
    'Mode',
    'Class',
    'Course Code',
    'Course Name',
    'Target Type',
    'Affected Students',
    'Old Date',
    'Old Slots',
    'Old Time',
    'Old Room',
    'Old Lecturer',
    'New Date',
    'New Slots',
    'New Time',
    'New Room',
    'New Lecturer',
    'Reason',
  ];

  const rows = changes.map((c, idx) => [
    escapeCsvCell(idx + 1),
    escapeCsvCell(c.approvedAt),
    escapeCsvCell(c.appliedBy),
    escapeCsvCell(c.mode === 'supabase' ? 'Supabase' : 'Local Working Copy'),
    escapeCsvCell(c.className),
    escapeCsvCell(c.courseCode),
    escapeCsvCell(c.courseName),
    escapeCsvCell(c.targetType === 'class' ? 'Entire Class' : 'Selected Students'),
    escapeCsvCell(c.affectedStudentCount),
    escapeCsvCell(formatDateEnglish(c.oldDate)),
    escapeCsvCell(formatSlotsLabel(c.oldSlotIds)),
    escapeCsvCell(c.oldSlotIds.length > 0 ? getSlotTimeRange(c.oldSlotIds) : 'To be confirmed'),
    escapeCsvCell(c.oldRoom || 'To be confirmed'),
    escapeCsvCell(c.oldLecturer || 'To be confirmed'),
    escapeCsvCell(formatDateEnglish(c.newDate)),
    escapeCsvCell(formatSlotsLabel(c.newSlotIds)),
    escapeCsvCell(c.newSlotIds.length > 0 ? getSlotTimeRange(c.newSlotIds) : 'To be confirmed'),
    escapeCsvCell(c.newRoom || 'To be confirmed'),
    escapeCsvCell(c.newLecturer || 'Unchanged'),
    escapeCsvCell(c.reason || ''),
  ]);

  const csvContent =
    '\uFEFF' +
    [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');

  const dateStamp = new Date().toISOString().slice(0, 10);
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Swinburne_Schedule_Changes_${dateStamp}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
