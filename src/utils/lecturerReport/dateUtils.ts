/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export function parseScheduleDate(
  rawVal: any,
  rowYear?: number | string
): { date: Date | null; formatted: string } {
  if (rawVal === undefined || rawVal === null || rawVal === '') {
    return { date: null, formatted: '' };
  }

  const defaultYear = rowYear ? parseInt(String(rowYear), 10) || 2026 : 2026;

  if (rawVal instanceof Date && !isNaN(rawVal.getTime())) {
    return {
      date: rawVal,
      formatted: formatDateDMY(rawVal),
    };
  }

  if (typeof rawVal === 'number' && rawVal > 30000 && rawVal < 60000) {
    const utcDays = Math.floor(rawVal - 25569);
    const utcValue = utcDays * 86400;
    const dateInfo = new Date(utcValue * 1000);
    const d = new Date(
      dateInfo.getFullYear(),
      dateInfo.getMonth(),
      dateInfo.getDate()
    );
    return { date: d, formatted: formatDateDMY(d) };
  }

  const str = String(rawVal).trim();

  if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(str)) {
    const [y, m, d] = str.split('-').map(Number);
    const date = new Date(y, m - 1, d);
    return { date, formatted: formatDateDMY(date) };
  }

  if (/^\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{4}$/.test(str)) {
    const parts = str.split(/[\/\-\.]/).map(Number);
    const date = new Date(parts[2], parts[1] - 1, parts[0]);
    return { date, formatted: formatDateDMY(date) };
  }

  const matchShort = str.match(/^(\d{1,2})[\/\-\.](\d{1,2})$/);
  if (matchShort) {
    const day = parseInt(matchShort[1], 10);
    const month = parseInt(matchShort[2], 10);
    const date = new Date(defaultYear, month - 1, day);
    return { date, formatted: formatDateDMY(date) };
  }

  const parsed = new Date(str);
  if (!isNaN(parsed.getTime())) {
    return { date: parsed, formatted: formatDateDMY(parsed) };
  }

  return { date: null, formatted: str };
}

export function formatDateDMY(date: Date, delimiter = '-'): string {
  const d = String(date.getDate()).padStart(2, '0');
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const y = date.getFullYear();
  return `${d}${delimiter}${m}${delimiter}${y}`;
}

export function formatDisplayDateVN(val: string | Date): string {
  if (!val) return '___/___/____';
  if (val instanceof Date) {
    return formatDateDMY(val, '/');
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(val)) {
    const [y, m, d] = val.split('-');
    return `${d}/${m}/${y}`;
  }
  return val;
}

export function formatDocumentDateText(dateStr: string): {
  vi: string;
  en: string;
} {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const currentYear = new Date().getFullYear();
    return {
      vi: `Ngày .... tháng .... năm ${currentYear}`,
      en: `Date: .... / .... / ${currentYear}`,
    };
  }
  const [y, m, d] = dateStr.split('-');
  return {
    vi: `Ngày ${d} tháng ${m} năm ${y}`,
    en: `Date: ${d} / ${m} / ${y}`,
  };
}

export function formatLocalDateToISO(val: any): string {
  if (!val) return '';
  if (val instanceof Date) {
    if (isNaN(val.getTime())) return '';
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, '0');
    const d = String(val.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const str = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    return str;
  }
  if (str.length >= 10 && /^\d{4}-\d{2}-\d{2}/.test(str)) {
    return str.slice(0, 10);
  }
  const parts = str.split(/[\/\-\.]/);
  if (parts.length === 3) {
    if (parts[0].length === 4) {
      return `${parts[0]}-${parts[1].padStart(2, '0')}-${parts[2].padStart(2, '0')}`;
    }
    const [d, m, y] = parts;
    return `${y.padStart(4, '0')}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }
  const parsed = parseScheduleDate(str);
  if (parsed.date && !isNaN(parsed.date.getTime())) {
    const y = parsed.date.getFullYear();
    const m = String(parsed.date.getMonth() + 1).padStart(2, '0');
    const d = String(parsed.date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return str;
}

export function toISODateString(val: any): string {
  return formatLocalDateToISO(val);
}

/**
 * When a start date is on the 16th of a month (YYYY-MM-16), returns the 15th of the following month (YYYY-MM-15).
 * Returns null if the input is not a valid YYYY-MM-16 ISO date string.
 */
export function computeNextMonth15thIf16th(fromIso: string): string | null {
  if (!fromIso) return null;
  const match = /^(\d{4})-(\d{2})-16$/.exec(fromIso.trim());
  if (!match) return null;
  const year = parseInt(match[1], 10);
  const month = parseInt(match[2], 10);
  if (month < 1 || month > 12) return null;
  if (month === 12) {
    return `${year + 1}-01-15`;
  }
  return `${year}-${String(month + 1).padStart(2, '0')}-15`;
}

