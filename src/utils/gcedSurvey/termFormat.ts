import { AcademicTermConfig } from '../../types/gcedSurvey';

export const SEASON_OPTIONS = ['Spring', 'Summer', 'Fall'] as const;
export const HALF_OPTIONS = ['Half 1', 'Half 2', ''] as const;

export const DEFAULT_TERM_CONFIG: AcademicTermConfig = {
  season: 'Fall',
  year: 2026,
  half: '',
  showInTitle: true,
};

export interface TermFields {
  semester?: string | null;
  year?: number | null;
  half?: string | null;
}

export interface TermFilterState {
  semester: string;
  year: string;
  half: string;
}

export interface CanonicalTermOption {
  key: string;
  semester: string;
  year: number;
  half: string;
  label: string;
  mmmYy: string;
  sortOrder: number;
}

const SEASON_TO_MMM: Record<string, { mmm: string; canonicalSeason: string; month: number }> = {
  spring: { mmm: 'Jan', canonicalSeason: 'Spring', month: 1 },
  sp: { mmm: 'Jan', canonicalSeason: 'Spring', month: 1 },
  jan: { mmm: 'Jan', canonicalSeason: 'Spring', month: 1 },
  summer: { mmm: 'May', canonicalSeason: 'Summer', month: 5 },
  su: { mmm: 'May', canonicalSeason: 'Summer', month: 5 },
  may: { mmm: 'May', canonicalSeason: 'Summer', month: 5 },
  fall: { mmm: 'Sep', canonicalSeason: 'Fall', month: 9 },
  fa: { mmm: 'Sep', canonicalSeason: 'Fall', month: 9 },
  sep: { mmm: 'Sep', canonicalSeason: 'Fall', month: 9 },
  autumn: { mmm: 'Sep', canonicalSeason: 'Fall', month: 9 },
};

export function normalizeSeasonName(raw?: string | null): string {
  const key = (raw || '').trim().toLowerCase();
  if (!key) return '';
  if (SEASON_TO_MMM[key]) return SEASON_TO_MMM[key].canonicalSeason;
  if (key.includes('spring') || key.includes('jan')) return 'Spring';
  if (key.includes('summer') || key.includes('may')) return 'Summer';
  if (key.includes('fall') || key.includes('autumn') || key.includes('sep')) return 'Fall';
  return (raw || '').trim();
}

export function normalizeSurveyHalf(raw?: string | null): string {
  const s = (raw || '').trim();
  if (!s) return '';
  const lower = s.toLowerCase();
  if (
    lower === 'none' ||
    lower === '__none__' ||
    lower === 'full term' ||
    lower === 'full_term' ||
    lower.includes('không chia') ||
    lower.includes('khong chia')
  ) {
    return '';
  }
  if (lower === 'half 1' || lower === 'h1' || lower === '1' || lower.includes('half 1')) {
    return 'Half 1';
  }
  if (lower === 'half 2' || lower === 'h2' || lower === '2' || lower.includes('half 2')) {
    return 'Half 2';
  }
  return s;
}

/**
 * Formats (semester, year) strictly into Mmm-YY (e.g., Sep-26, Jan-26, May-26).
 */
export function formatSemesterYearToMmmYy(
  semester?: string | null,
  year?: number | string | null
): string {
  const rawSem = (semester || '').trim();
  const parsedYr =
    typeof year === 'number'
      ? year
      : year
      ? Number.parseInt(String(year).trim(), 10)
      : NaN;

  if (!rawSem && Number.isNaN(parsedYr)) return '';

  // Handle already formatted Mmm-YY
  const mmmMatch = rawSem.match(/^(jan|may|sep)[\s\-_]*(\d{2,4})$/i);
  if (mmmMatch) {
    const info = SEASON_TO_MMM[mmmMatch[1].toLowerCase()];
    const yy = mmmMatch[2].slice(-2).padStart(2, '0');
    return `${info.mmm}-${yy}`;
  }

  const lower = rawSem.toLowerCase();
  let mmm = rawSem;
  for (const [k, v] of Object.entries(SEASON_TO_MMM)) {
    if (lower === k || lower.includes(k)) {
      mmm = v.mmm;
      break;
    }
  }

  if (!Number.isNaN(parsedYr)) {
    const yy = String(parsedYr).slice(-2).padStart(2, '0');
    return mmm ? `${mmm}-${yy}` : yy;
  }

  return mmm;
}

/**
 * Canonical survey term formatter: strictly `Mmm-YY Half 1`, `Mmm-YY Half 2`, or `Mmm-YY`.
 */
export function formatSurveyTerm(
  semester?: string | null,
  year?: number | string | null,
  half?: string | null
): string {
  const mmmYy = formatSemesterYearToMmmYy(semester, year);
  const normHalf = normalizeSurveyHalf(half);
  if (mmmYy && normHalf) return `${mmmYy} ${normHalf}`;
  return mmmYy || normHalf || '';
}

export function formatEntityTerm(entity?: TermFields): string {
  if (!entity) return '';
  return formatSurveyTerm(entity.semester, entity.year, entity.half);
}

export function formatTermConfigLabel(term?: AcademicTermConfig): string {
  if (!term) return '';
  return formatSurveyTerm(term.season, term.year, term.half);
}

export function getTermSortOrder(
  semester?: string | null,
  year?: number | null,
  half?: string | null
): number {
  const normSeason = normalizeSeasonName(semester).toLowerCase();
  const month = SEASON_TO_MMM[normSeason]?.month ?? 0;
  const yr = typeof year === 'number' && !Number.isNaN(year) ? year : 0;
  const normHalf = normalizeSurveyHalf(half);
  const halfOrder = normHalf === 'Half 2' ? 2 : normHalf === 'Half 1' ? 1 : 0;
  return yr * 100 + month * 3 + halfOrder;
}

export function buildTermKey(
  semester: string,
  year: number,
  half?: string | null
): string {
  return `${normalizeSeasonName(semester)}|${year}|${normalizeSurveyHalf(half)}`;
}

export function parseTermKey(key: string): { semester: string; year: number; half: string } | null {
  const parts = key.split('|');
  if (parts.length < 2) return null;
  const semester = normalizeSeasonName(parts[0]);
  const year = Number.parseInt(parts[1], 10);
  const half = normalizeSurveyHalf(parts[2] ?? '');
  if (!semester || Number.isNaN(year)) return null;
  return { semester, year, half };
}

export function matchesAcademicTerm(
  entity: TermFields | undefined,
  term?: AcademicTermConfig
): boolean {
  if (!term) return true;
  const entitySemester = normalizeSeasonName(entity?.semester || DEFAULT_TERM_CONFIG.season).toLowerCase();
  const entityYear =
    typeof entity?.year === 'number' && !Number.isNaN(entity.year)
      ? entity.year
      : DEFAULT_TERM_CONFIG.year;

  return (
    entitySemester === normalizeSeasonName(term.season).toLowerCase() &&
    entityYear === term.year
  );
}

export function matchesTermFilter(
  entity: TermFields | undefined,
  filter: TermFilterState,
  fallbackTerm: AcademicTermConfig = DEFAULT_TERM_CONFIG
): boolean {
  const semesterVal = normalizeSeasonName(entity?.semester || fallbackTerm.season).toLowerCase();
  const yearVal =
    typeof entity?.year === 'number' && !Number.isNaN(entity.year)
      ? String(entity.year)
      : String(fallbackTerm.year);
  const halfVal = normalizeSurveyHalf(
    entity?.half !== undefined ? entity.half : fallbackTerm.half
  );

  if (
    filter.semester !== 'all' &&
    semesterVal !== normalizeSeasonName(filter.semester).toLowerCase()
  ) {
    return false;
  }
  if (filter.year !== 'all' && yearVal !== String(filter.year)) {
    return false;
  }
  if (filter.half !== 'all') {
    if (filter.half === '__none__') {
      if (halfVal !== '') return false;
    } else if (halfVal.toLowerCase() !== normalizeSurveyHalf(filter.half).toLowerCase()) {
      return false;
    }
  }
  return true;
}

export function formatSeasonOptionMmm(season: string, year?: number): string {
  if (typeof year === 'number' && !Number.isNaN(year)) {
    return formatSemesterYearToMmmYy(season, year);
  }
  const info = SEASON_TO_MMM[normalizeSeasonName(season).toLowerCase()];
  return info ? info.mmm : season;
}
