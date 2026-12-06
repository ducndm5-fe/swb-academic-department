import { FIXED_SLOTS } from './constants';
import { ShiftType } from '../../types/reschedule';

export function normalizeIdentifier(value?: string | null): string {
  return (value ?? '').trim().replace(/\s+/g, ' ').toUpperCase();
}

export function parseLocalDate(dateStr?: string | null): Date | null {
  if (!dateStr) return null;
  const trimmed = dateStr.trim();
  const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const d = new Date(`${match[1]}-${match[2]}-${match[3]}T00:00:00`);
  if (
    Number.isNaN(d.getTime()) ||
    d.getFullYear() !== year ||
    d.getMonth() + 1 !== month ||
    d.getDate() !== day
  ) {
    return null;
  }
  return d;
}

export function addDaysLocal(dateStr: string, daysToAdd: number): string {
  const base = parseLocalDate(dateStr);
  if (!base) return '';
  base.setDate(base.getDate() + daysToAdd);
  const yyyy = base.getFullYear();
  const mm = String(base.getMonth() + 1).padStart(2, '0');
  const dd = String(base.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function formatDateVN(dateStr?: string | null): string {
  if (!dateStr) return 'Chưa chốt ngày';
  const match = dateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return dateStr;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function getDayOfWeekVN(dateStr?: string | null): string {
  const d = parseLocalDate(dateStr);
  if (!d) return '';
  const map = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
  return map[d.getDay()] || '';
}

export function formatDateEnglish(dateStr?: string | null): string {
  const d = parseLocalDate(dateStr);
  if (!d) return 'To be confirmed';
  const weekday = new Intl.DateTimeFormat('en-GB', { weekday: 'long' }).format(d);
  const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric' }).format(d);
  const month = new Intl.DateTimeFormat('en-GB', { month: 'long' }).format(d);
  const year = new Intl.DateTimeFormat('en-GB', { year: 'numeric' }).format(d);
  return `${weekday}, ${day} ${month} ${year}`;
}

export function formatSlotsLabel(slotIds?: number[] | null): string {
  if (!slotIds || slotIds.length === 0) return 'Chưa chốt slot / To be confirmed';
  const sorted = [...slotIds].sort((a, b) => a - b);
  const minId = sorted[0];
  const maxId = sorted[sorted.length - 1];

  const firstSlot = FIXED_SLOTS.find((s) => s.id === minId);
  const lastSlot = FIXED_SLOTS.find((s) => s.id === maxId);

  if (!firstSlot || !lastSlot) {
    return 'Slot không hợp lệ';
  }

  if (minId === maxId) {
    return `${firstSlot.name} (${firstSlot.startTime} – ${firstSlot.endTime})`;
  }
  return `${firstSlot.name} – ${lastSlot.name} (${firstSlot.startTime} – ${lastSlot.endTime})`;
}

export function getSlotTimeRange(slotIds?: number[] | null): string {
  if (!slotIds || slotIds.length === 0) return 'To be confirmed';
  const sorted = [...slotIds].sort((a, b) => a - b);
  const firstSlot = FIXED_SLOTS.find((s) => s.id === sorted[0]);
  const lastSlot = FIXED_SLOTS.find((s) => s.id === sorted[sorted.length - 1]);
  if (!firstSlot || !lastSlot) return 'To be confirmed';
  return `${firstSlot.startTime} – ${lastSlot.endTime}`;
}

export function getShiftForSlots(slotIds?: number[] | null): ShiftType {
  if (!slotIds || slotIds.length === 0) return 'morning';
  const shifts = new Set<'morning' | 'afternoon' | 'evening'>();
  for (const id of slotIds) {
    if (id >= 1 && id <= 4) shifts.add('morning');
    else if (id >= 5 && id <= 8) shifts.add('afternoon');
    else if (id >= 9 && id <= 10) shifts.add('evening');
  }
  if (shifts.size > 1) return 'cross_shift';
  if (shifts.size === 1) return Array.from(shifts)[0];
  return 'morning';
}

export function formatShiftLabelVN(shift: ShiftType): string {
  switch (shift) {
    case 'morning':
      return 'Buổi Sáng';
    case 'afternoon':
      return 'Buổi Chiều';
    case 'evening':
      return 'Buổi Tối';
    case 'cross_shift':
      return 'Vượt ca';
  }
}
