import { ExamFormData, ExamStudent } from '../../types/examDocuments';
import { RescheduleStudent, TermOption } from '../../types/reschedule';
import { ACADEMIC_SIGNER_OPTIONS, ALL_EXAM_ROOMS, EXAM_SLOT_LIST } from './constants';
import { computeTermInfo } from '../supabaseLoader';

/**
 * Parses raw text into a structured list of students.
 * Supports pipe, tab, semicolon, comma, and space separated lines.
 */
export function parseStudentList(raw: string): ExamStudent[] {
  if (!raw || !raw.trim()) return [];

  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const students: ExamStudent[] = [];

  let count = 1;
  for (const line of lines) {
    if (
      line.toLowerCase().includes('mssv') &&
      (line.toLowerCase().includes('họ') || line.toLowerCase().includes('tên'))
    ) {
      continue;
    }

    let parts: string[] = [];
    if (line.includes('|')) {
      parts = line.split('|');
    } else if (line.includes('\t')) {
      parts = line.split('\t');
    } else if (line.includes(';')) {
      parts = line.split(';');
    } else {
      const commaIdx = line.indexOf(',');
      if (commaIdx !== -1) {
        parts = [line.slice(0, commaIdx), line.slice(commaIdx + 1)];
      } else {
        const match = line.match(/^(\d+[.\s]*)?([A-Za-z0-9]+)\s+(.+)$/);
        if (match) {
          parts = [match[2], match[3]];
        } else {
          parts = [line, ''];
        }
      }
    }

    if (parts.length >= 2) {
      let studentId = parts[0].trim().replace(/^\d+[.)\-\s]+/, '').trim();
      let fullName = parts[1].trim();
      let note = parts[2]?.trim() || '';

      if (/^\d+$/.test(studentId) && parts.length >= 3) {
        studentId = parts[1].trim();
        fullName = parts[2].trim();
        note = parts[3]?.trim() || '';
      }

      if (studentId || fullName) {
        students.push({
          index: count++,
          studentId: studentId.toUpperCase(),
          fullName,
          note,
        });
      }
    } else if (parts.length === 1 && parts[0].trim()) {
      students.push({
        index: count++,
        studentId: parts[0].trim().toUpperCase(),
        fullName: '',
        note: '',
      });
    }
  }

  return students;
}

/**
 * Formats "YYYY-MM-DD" to "DD/MM/YYYY"
 */
export function formatDateVN(dateStr: string): string {
  if (!dateStr) return '___/___/___';
  try {
    const [year, month, day] = dateStr.split('-');
    if (!year || !month || !day) return dateStr;
    return `${day.padStart(2, '0')}/${month.padStart(2, '0')}/${year}`;
  } catch {
    return dateStr;
  }
}

/**
 * Normalizes different date formats to "YYYY-MM-DD"
 */
export function normalizeDateToISO(dateStr?: string, defaultYear = '2026'): string {
  if (!dateStr || !dateStr.trim()) return '';
  const clean = dateStr.trim();

  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    return clean;
  }

  const dmyMatch = clean.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmyMatch) {
    const day = dmyMatch[1].padStart(2, '0');
    const month = dmyMatch[2].padStart(2, '0');
    const year = dmyMatch[3];
    return `${year}-${month}-${day}`;
  }

  const dmMatch = clean.match(/^(\d{1,2})[/-](\d{1,2})$/);
  if (dmMatch) {
    const day = dmMatch[1].padStart(2, '0');
    const month = dmMatch[2].padStart(2, '0');
    return `${defaultYear}-${month}-${day}`;
  }

  return clean;
}

/**
 * Checks whether a schedule date matches the chosen exam date
 */
export function isDateMatch(scheduleDateStr?: string, examDateISO?: string): boolean {
  if (!scheduleDateStr || !examDateISO) return false;
  const isoFromSchedule = normalizeDateToISO(scheduleDateStr);
  if (isoFromSchedule === examDateISO) return true;

  const [eYear, eMonth, eDay] = examDateISO.split('-');
  if (!eMonth || !eDay) return false;

  const vnDate = `${eDay}/${eMonth}/${eYear}`;
  const shortVnDate = `${eDay}/${eMonth}`;

  const cleanSched = scheduleDateStr.trim();
  return cleanSched.includes(vnDate) || cleanSched.includes(shortVnDate) || cleanSched.includes(examDateISO);
}

export function formatSlotIdsToExamSlot(slotIds: number[]): string {
  if (!slotIds || slotIds.length === 0) return 'Slot 1 (08:00 - 09:00)';
  const sorted = [...slotIds].sort((a, b) => a - b);
  const minId = sorted[0];
  const maxId = sorted[sorted.length - 1];
  const startDef = EXAM_SLOT_LIST.find((s) => s.id === minId) || EXAM_SLOT_LIST[0];
  const endDef = EXAM_SLOT_LIST.find((s) => s.id === maxId) || startDef;

  if (minId === maxId) {
    return `${startDef.name} (${startDef.timeRange})`;
  }
  return `${startDef.name} - ${endDef.name} (${startDef.startTime} - ${endDef.endTime})`;
}

/**
 * Maps raw slot string from Supabase into formatted system slot string
 * Example: "Slot 1 - 2" or "1 - 2" -> "Slot 1 - Slot 2 (08:00 - 10:00)"
 */
export function mapSwinSlotToExamSlot(rawSlot?: string): string {
  if (!rawSlot || !rawSlot.trim()) return 'Slot 1 - Slot 2 (08:00 - 10:00)';

  const numbers = [...rawSlot.matchAll(/\d+/g)]
    .map((m) => Number.parseInt(m[0], 10))
    .filter((n) => n >= 1 && n <= 10);
  if (numbers.length === 0) {
    return rawSlot;
  }

  return formatSlotIdsToExamSlot(numbers);
}

function parseClockToMinutes(clock: string): number | null {
  const m = clock.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = Number.parseInt(m[1], 10);
  const min = Number.parseInt(m[2], 10);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

function padClock(clock: string): string {
  const m = clock.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return clock.trim();
  return `${m[1].padStart(2, '0')}:${m[2]}`;
}

export function formatSlotIdsToTimeRange(slotIds: number[]): string {
  if (!slotIds || slotIds.length === 0) return '08:00 - 10:00';
  const sorted = [...slotIds].sort((a, b) => a - b);
  const startDef = EXAM_SLOT_LIST.find((s) => s.id === sorted[0]) || EXAM_SLOT_LIST[0];
  const endDef = EXAM_SLOT_LIST.find((s) => s.id === sorted[sorted.length - 1]) || startDef;
  return `${startDef.startTime} - ${endDef.endTime}`;
}

/**
 * Extracts "HH:MM - HH:MM" from either a raw time range or a formatted "Slot 1 - Slot 2 (08:00 - 10:00)" string.
 */
export function extractTimeRangeFromSlot(raw?: string): string {
  if (!raw || !raw.trim()) return '08:00 - 10:00';
  const match = raw.match(/(\d{1,2}:\d{2})\s*[-–—to]+\s*(\d{1,2}:\d{2})/i);
  if (match) {
    return `${padClock(match[1])} - ${padClock(match[2])}`;
  }

  const slotNums = [...raw.matchAll(/Slot\s*(\d+)/gi)]
    .map((m) => Number.parseInt(m[1], 10))
    .filter((n) => n >= 1 && n <= 10);
  if (slotNums.length > 0) {
    return formatSlotIdsToTimeRange(slotNums);
  }

  return raw.trim();
}

/**
 * Converts a time range (e.g. "08:00 - 10:00" or "08:30 - 10:00") into Exam Documents'
 * canonical slot string (e.g. "Slot 1 - Slot 2 (08:30 - 10:00)").
 */
export function formatTimeRangeToExamSlot(rawTimeRange?: string): string {
  const cleanRange = extractTimeRangeFromSlot(rawTimeRange);
  const match = cleanRange.match(/^(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})$/);
  if (!match) {
    return mapSwinSlotToExamSlot(rawTimeRange);
  }

  const startStr = padClock(match[1]);
  const endStr = padClock(match[2]);
  const startMin = parseClockToMinutes(startStr);
  const endMin = parseClockToMinutes(endStr);

  if (startMin === null || endMin === null || endMin <= startMin) {
    return `${startStr} - ${endStr}`;
  }

  const overlappingSlotIds = EXAM_SLOT_LIST.filter((slot) => {
    const sStart = parseClockToMinutes(slot.startTime)!;
    const sEnd = parseClockToMinutes(slot.endTime)!;
    return sStart < endMin && sEnd > startMin;
  }).map((s) => s.id);

  if (overlappingSlotIds.length === 0) {
    return `${startStr} - ${endStr}`;
  }

  const minId = Math.min(...overlappingSlotIds);
  const maxId = Math.max(...overlappingSlotIds);
  const startSlotDef = EXAM_SLOT_LIST.find((s) => s.id === minId)!;
  const endSlotDef = EXAM_SLOT_LIST.find((s) => s.id === maxId)!;

  if (minId === maxId) {
    return `${startSlotDef.name} (${startStr} - ${endStr})`;
  }
  return `${startSlotDef.name} - ${endSlotDef.name} (${startStr} - ${endStr})`;
}

/**
 * Normalizes room name to standard Swinburne campus room
 */
export function normalizeRoomName(rawRoom?: string): string {
  if (!rawRoom || !rawRoom.trim()) return 'CANBERRA';
  const trimmed = rawRoom.trim().toUpperCase();

  const matched = ALL_EXAM_ROOMS.find(
    (r) => r.toUpperCase() === trimmed || trimmed.includes(r.toUpperCase())
  );
  if (matched) return matched;

  return trimmed;
}

/**
 * Converts shared RescheduleStudent list to standardized raw string
 * format: "SWD00435 | Bạch Thị Trà My\n..."
 */
export function formatExamStudentList(students: Pick<RescheduleStudent, 'studentId' | 'fullName'>[]): string {
  if (!students || students.length === 0) return '';
  return students
    .map((s) => `${(s.studentId || '').trim()} | ${(s.fullName || '').trim()}`)
    .filter((line) => line.length > 3)
    .join('\n');
}

/**
 * Extracts day, month, year from "YYYY-MM-DD"
 */
export function formatDateParts(dateStr: string): { day: string; month: string; year: string } {
  if (!dateStr) {
    const d = new Date();
    return {
      day: String(d.getDate()).padStart(2, '0'),
      month: String(d.getMonth() + 1).padStart(2, '0'),
      year: String(d.getFullYear()),
    };
  }

  try {
    const [year, month, day] = dateStr.split('-');
    return {
      day: day ? day.padStart(2, '0') : '___',
      month: month ? month.padStart(2, '0') : '___',
      year: year || '2026',
    };
  } catch {
    return { day: '___', month: '___', year: '2026' };
  }
}

/**
 * Triggers printing of a specific document
 */
export function printTargetDocument(elementId: string): void {
  const targetEl = document.getElementById(elementId);
  if (!targetEl) {
    window.print();
    return;
  }

  document.querySelectorAll('.print-target').forEach((el) => el.classList.remove('print-target'));
  document.querySelectorAll('.print-target-wrapper').forEach((el) => el.classList.remove('print-target-wrapper'));

  document.body.classList.add('printing-single');
  targetEl.classList.add('print-target');
  const wrapper = targetEl.closest('.doc-page-wrapper');
  if (wrapper) {
    wrapper.classList.add('print-target-wrapper');
  }

  const cleanup = () => {
    document.body.classList.remove('printing-single');
    targetEl.classList.remove('print-target');
    if (wrapper) {
      wrapper.classList.remove('print-target-wrapper');
    }
    window.removeEventListener('afterprint', cleanup);
  };

  window.addEventListener('afterprint', cleanup);
  window.print();

  setTimeout(cleanup, 2000);
}

/**
 * Prints all documents together
 */
export function printAllDocuments(): void {
  document.body.classList.remove('printing-single');
  document.querySelectorAll('.print-target').forEach((el) => el.classList.remove('print-target'));
  document.querySelectorAll('.print-target-wrapper').forEach((el) => el.classList.remove('print-target-wrapper'));
  window.print();
}

/**
 * Calculates received time (15 minutes before exam start time)
 */
export function getExamHandoverTime(slotStr?: string): string {
  if (!slotStr) return '07:45';
  const match = slotStr.match(/(\d{1,2}):(\d{2})/);
  if (!match) return '07:45';
  const hours = Number.parseInt(match[1], 10);
  const minutes = Number.parseInt(match[2], 10);
  let totalMin = hours * 60 + minutes - 15;
  if (totalMin < 0) totalMin += 24 * 60;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Formats a TermOption strictly to canonical mmm-yy (e.g. Sep-26, Jan-26, May-26),
 * preserving Half suffix if present.
 */
export function formatTermOptionMmmYy(
  term: Pick<TermOption, 'semester' | 'year' | 'half'>
): string {
  const { termCode } = computeTermInfo(term.semester, term.year, term.half);
  const half = term.half?.trim();
  if (half && half !== 'None' && !half.toLowerCase().includes('không')) {
    return `${termCode} (${half})`;
  }
  return termCode;
}

/**
 * Resolves the selected Academic Head / Academic Department Representative option.
 */
export function resolveAcademicSigner(formData: Pick<ExamFormData, 'academicRepRole' | 'academicRepName'>) {
  if (formData.academicRepRole) {
    const foundByRole = ACADEMIC_SIGNER_OPTIONS.find((opt) => opt.id === formData.academicRepRole);
    if (foundByRole) return foundByRole;
  }

  const rawName = (formData.academicRepName || '').toLowerCase();
  if (rawName.includes('dương hoài lan')) {
    return ACADEMIC_SIGNER_OPTIONS[0];
  }
  if (rawName.includes('đỗ thanh thu hạ')) {
    return ACADEMIC_SIGNER_OPTIONS[2];
  }
  return ACADEMIC_SIGNER_OPTIONS[1];
}
