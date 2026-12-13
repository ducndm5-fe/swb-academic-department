/**
 * Normalizes semester display format to mmm-yy
 * Input can be any format: "Fall 2027", "Fall2027", "fall-27", "Spring 2025", "spring25", "2026 Fall", "May2029", "Sep28", ...
 * Output is always: "Sep-27", "May-25", "Jan-26", ...
 *
 * Mapping:
 *   Spring / spring -> Jan  (January)
 *   Summer / summer -> May  (May)
 *   Fall / fall    -> Sep  (September)
 */

const SEMESTER_MONTH_MAP: Record<string, string> = {
  spring: 'Jan',
  summer: 'May',
  fall: 'Sep',
  sp: 'Jan',
  su: 'May',
  fa: 'Sep',
  sep: 'Sep',
  may: 'May',
  jan: 'Jan',
};

const FULL_MONTH_MAP: Record<string, string> = {
  jan: 'Jan',
  january: 'Jan',
  feb: 'Feb',
  february: 'Feb',
  mar: 'Mar',
  march: 'Mar',
  apr: 'Apr',
  april: 'Apr',
  may: 'May',
  jun: 'Jun',
  june: 'Jun',
  jul: 'Jul',
  july: 'Jul',
  aug: 'Aug',
  august: 'Aug',
  sep: 'Sep',
  sept: 'Sep',
  september: 'Sep',
  oct: 'Oct',
  october: 'Oct',
  nov: 'Nov',
  november: 'Nov',
  dec: 'Dec',
  december: 'Dec',
};

const MONTH_NUM_TO_MMM: Record<number, string> = {
  1: 'Jan',
  2: 'Feb',
  3: 'Mar',
  4: 'Apr',
  5: 'May',
  6: 'Jun',
  7: 'Jul',
  8: 'Aug',
  9: 'Sep',
  10: 'Oct',
  11: 'Nov',
  12: 'Dec',
};

/**
 * Splits semester string into { term, year2 }
 * Accepts multiple input formats:
 *   "Fall 2027" | "Fall2027" | "fall-27" | "FALL27" | "Spring 2025" | "spring-2025" | "2026 Fall" | "May2029" | "Sep-24" | "Fall 2026 (Half 1)"
 * Returns null if unparseable.
 */
export function parseSemester(raw: string | null | undefined): { term: string; year2: string } | null {
  if (!raw) return null;
  const s = raw.trim().replace(/\s*\((?:half|h)\s*\d+\)\s*$/i, '').trim();

  // Regex 1: (fall|spring|summer|fa|sp|su|sep|may|jan) followed by optional space/dash then 2 or 4 digits
  const match = s.match(/^(fall|spring|summer|fa|sp|su|sep|may|jan)[^0-9]*(\d{2,4})$/i);
  let term = '';
  let yearRaw = '';

  if (match) {
    term = match[1].toLowerCase();
    yearRaw = match[2];
  } else {
    // Regex 2: 2 or 4 digits followed by (fall|spring|summer|fa|sp|su|sep|may|jan), e.g. "2026 Fall", "26-Fall"
    const matchYearFirst = s.match(/^(\d{2,4})[^a-zA-Z]*(fall|spring|summer|fa|sp|su|sep|may|jan)$/i);
    if (matchYearFirst) {
      yearRaw = matchYearFirst[1];
      term = matchYearFirst[2].toLowerCase();
    } else {
      return null;
    }
  }

  // Normalize aliases
  if (term === 'sp' || term === 'jan') term = 'spring';
  if (term === 'su' || term === 'may') term = 'summer';
  if (term === 'fa' || term === 'sep') term = 'fall';

  // Extract 2-digit year
  const year2 = yearRaw.length === 4 ? yearRaw.slice(2) : yearRaw.padStart(2, '0');

  return { term, year2 };
}

/**
 * Formats semester/intake string into canonical mmm-yy format
 * If unparseable, returns original string to prevent data loss.
 */
export function formatSemester(raw: string | null | undefined): string {
  if (!raw) return '';
  let s = raw.trim();
  if (!s) return '';

  // Preserve optional "(Half 1)" / "(Half 2)" suffix while normalizing the term prefix
  let halfSuffix = '';
  const halfMatch = s.match(/^(.*?)\s*\(((?:half|h)\s*\d+)\)\s*$/i);
  if (halfMatch) {
    s = halfMatch[1].trim();
    halfSuffix = ` (${halfMatch[2].trim()})`;
  }

  const parsed = parseSemester(s);
  if (parsed) {
    const month = SEMESTER_MONTH_MAP[parsed.term] ?? parsed.term;
    return `${month}-${parsed.year2}${halfSuffix}`;
  }

  // ISO date format: YYYY-MM-DD
  const isoMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ].*)?$/);
  if (isoMatch) {
    const mNum = parseInt(isoMatch[2], 10);
    const mmm = MONTH_NUM_TO_MMM[mNum];
    if (mmm) {
      return `${mmm}-${isoMatch[1].slice(2)}${halfSuffix}`;
    }
  }

  // Full/abbreviated English month + year (e.g. "October 2024", "Aug-25")
  const monthFirstMatch = s.match(
    /^(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)[\s\-_.,/]*(\d{2,4})$/i
  );
  if (monthFirstMatch) {
    const mmm = FULL_MONTH_MAP[monthFirstMatch[1].toLowerCase()];
    const yr = monthFirstMatch[2];
    const year2 = yr.length === 4 ? yr.slice(2) : yr.padStart(2, '0');
    if (mmm) return `${mmm}-${year2}${halfSuffix}`;
  }

  const yearFirstMonthMatch = s.match(
    /^(\d{2,4})[\s\-_.,/]*(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)$/i
  );
  if (yearFirstMonthMatch) {
    const mmm = FULL_MONTH_MAP[yearFirstMonthMatch[2].toLowerCase()];
    const yr = yearFirstMonthMatch[1];
    const year2 = yr.length === 4 ? yr.slice(2) : yr.padStart(2, '0');
    if (mmm) return `${mmm}-${year2}${halfSuffix}`;
  }

  return raw; // fallback: preserve original if unrecognized
}

/**
 * Compares 2 semesters for chronological sorting (oldest -> newest)
 * Returns negative if a < b, positive if a > b
 */
export function compareSemesters(a: string | null | undefined, b: string | null | undefined): number {
  const pa = parseSemester(a);
  const pb = parseSemester(b);
  if (!pa || !pb) return 0;

  const TERM_ORDER: Record<string, number> = { spring: 0, summer: 1, fall: 2 };

  const yearA = parseInt(pa.year2, 10);
  const yearB = parseInt(pb.year2, 10);
  if (yearA !== yearB) return yearA - yearB;

  return (TERM_ORDER[pa.term] ?? 0) - (TERM_ORDER[pb.term] ?? 0);
}
