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

/**
 * Splits semester string into { term, year2 }
 * Accepts multiple input formats:
 *   "Fall 2027" | "Fall2027" | "fall-27" | "FALL27" | "Spring 2025" | "spring-2025" | "2026 Fall" | "May2029" | "Sep-24"
 * Returns null if unparseable.
 */
export function parseSemester(raw: string | null | undefined): { term: string; year2: string } | null {
  if (!raw) return null;
  const s = raw.trim();

  // Regex 1: (fall|spring|summer|fa|sp|su|sep|may|jan) followed by optional space/dash then 2 or 4 digits
  let match = s.match(/^(fall|spring|summer|fa|sp|su|sep|may|jan)[^0-9]*(\d{2,4})$/i);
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
  const year2 = yearRaw.length === 4 ? yearRaw.slice(2) : yearRaw;

  return { term, year2 };
}

/**
 * Formats semester/intake string into canonical mmm-yy format
 * If unparseable, returns original string to prevent data loss.
 */
export function formatSemester(raw: string | null | undefined): string {
  if (!raw) return '';
  const parsed = parseSemester(raw);
  if (!parsed) return raw; // fallback: preserve original if unrecognized

  const month = SEMESTER_MONTH_MAP[parsed.term] ?? parsed.term;
  return `${month}-${parsed.year2}`;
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
