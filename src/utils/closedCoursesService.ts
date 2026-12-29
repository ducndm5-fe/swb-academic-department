/**
 * Supabase Closed Courses Service & Centralized Filter Helpers
 * Manages per-term course closure decisions (`public.closed_courses`).
 *
 * Key guarantees:
 * - Scoped strictly per organization term (`term_code`, e.g. 'Jan-27', 'May-27', 'Sep-26').
 * - Unique on `(term_code, unit_code)`.
 * - Soft state (`is_active = true` = closed, `is_active = false` = re-opened).
 * - Single filter point (`buildClosedUnitSet`, `isUnitClosedForTerm`,
 *   `filterOpenPlannedCourses`, `filterProgrammeMapByClosedUnits`) shared across
 *   Matrix, Matrix Excel Export, and Programme Map.
 */

import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { ClosedCourseRecord } from '../types';
import { parseSemToOrder } from './failedCourses';
import { ProgrammeMapSection } from './programmeMap';

export type { ClosedCourseRecord };

const LOCAL_STORAGE_KEY = 'swin_closed_courses_by_term_v1';

export function normalizeTermCode(termCodeOrLabel: string): string {
  const raw = String(termCodeOrLabel || '').trim();
  if (!raw) return '';
  const parsed = parseSemToOrder(raw);
  return parsed ? parsed.intakeCode : raw;
}

export function normalizeUnitCode(unitCode: string): string {
  return String(unitCode || '').trim().toUpperCase();
}

function readLocalStore(): Record<string, ClosedCourseRecord[]> {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, ClosedCourseRecord[]>) : {};
  } catch {
    return {};
  }
}

function writeLocalStore(store: Record<string, ClosedCourseRecord[]>): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(store));
  } catch (err) {
    console.warn('Cannot write closed courses cache to localStorage:', err);
  }
}

function getLocalClosedForTerm(termCode: string): ClosedCourseRecord[] {
  const cleanTerm = normalizeTermCode(termCode);
  const store = readLocalStore();
  return (store[cleanTerm] || []).filter((r) => r.is_active !== false);
}

function setLocalClosedForTerm(termCode: string, records: ClosedCourseRecord[]): void {
  const cleanTerm = normalizeTermCode(termCode);
  const store = readLocalStore();
  store[cleanTerm] = records.filter((r) => r.is_active !== false);
  writeLocalStore(store);
}

export interface FetchClosedCoursesResult {
  records: ClosedCourseRecord[];
  source: 'supabase' | 'offline';
  error?: string;
}

/**
 * Fetches all actively closed courses (`is_active = true`) for a given organization term.
 */
export async function fetchClosedCoursesByTerm(
  termCode: string
): Promise<FetchClosedCoursesResult> {
  const cleanTerm = normalizeTermCode(termCode);
  if (!cleanTerm) {
    return { records: [], source: isSupabaseConfigured() ? 'supabase' : 'offline' };
  }

  if (!isSupabaseConfigured()) {
    return {
      records: getLocalClosedForTerm(cleanTerm),
      source: 'offline',
    };
  }

  try {
    const { data, error } = await supabase
      .from('closed_courses')
      .select('*')
      .eq('term_code', cleanTerm)
      .eq('is_active', true)
      .order('unit_code', { ascending: true });

    if (error) {
      console.warn('fetchClosedCoursesByTerm error from Supabase:', error.message);
      return {
        records: getLocalClosedForTerm(cleanTerm),
        source: 'supabase',
        error: error.message,
      };
    }

    const records = ((data as ClosedCourseRecord[]) || []).map((r) => ({
      ...r,
      term_code: normalizeTermCode(r.term_code),
      unit_code: normalizeUnitCode(r.unit_code),
    }));
    setLocalClosedForTerm(cleanTerm, records);

    return {
      records,
      source: 'supabase',
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn('fetchClosedCoursesByTerm exception:', message);
    return {
      records: getLocalClosedForTerm(cleanTerm),
      source: 'supabase',
      error: message,
    };
  }
}

export interface MutateClosedCourseResult {
  success: boolean;
  record?: ClosedCourseRecord;
  error?: string;
}

/**
 * Closes a subject for a specific organization term (`term_code`, `unit_code`).
 * Upserts with `is_active = true` on `(term_code, unit_code)`.
 */
export async function closeCourseForTerm(params: {
  termCode: string;
  termLabel?: string;
  unitCode: string;
  unitName?: string;
  closedBy?: string | null;
  closedByEmail?: string | null;
}): Promise<MutateClosedCourseResult> {
  const cleanTerm = normalizeTermCode(params.termCode);
  const cleanUnit = normalizeUnitCode(params.unitCode);

  if (!cleanTerm || !cleanUnit) {
    return { success: false, error: 'Thiếu mã kỳ tổ chức hoặc mã môn học.' };
  }

  const nowIso = new Date().toISOString();
  const payload = {
    term_code: cleanTerm,
    term_label: params.termLabel?.trim() || cleanTerm,
    unit_code: cleanUnit,
    unit_name: params.unitName?.trim() || cleanUnit,
    is_active: true,
    closed_by: params.closedBy || null,
    closed_by_email: params.closedByEmail || null,
    closed_at: nowIso,
    updated_at: nowIso,
  };

  if (!isSupabaseConfigured()) {
    const existing = getLocalClosedForTerm(cleanTerm).filter(
      (r) => normalizeUnitCode(r.unit_code) !== cleanUnit
    );
    const localRecord: ClosedCourseRecord = {
      ...payload,
      id: `local-${cleanTerm}-${cleanUnit}`,
    };
    setLocalClosedForTerm(cleanTerm, [...existing, localRecord]);
    return { success: true, record: localRecord };
  }

  try {
    const { data, error } = await supabase
      .from('closed_courses')
      .upsert(payload, { onConflict: 'term_code,unit_code' })
      .select('*')
      .single();

    if (error) {
      console.warn('closeCourseForTerm error from Supabase:', error.message);
      return { success: false, error: error.message };
    }

    const saved: ClosedCourseRecord = {
      ...(data as ClosedCourseRecord),
      term_code: normalizeTermCode((data as ClosedCourseRecord).term_code),
      unit_code: normalizeUnitCode((data as ClosedCourseRecord).unit_code),
    };

    const existing = getLocalClosedForTerm(cleanTerm).filter(
      (r) => normalizeUnitCode(r.unit_code) !== cleanUnit
    );
    setLocalClosedForTerm(cleanTerm, [...existing, saved]);

    return { success: true, record: saved };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn('closeCourseForTerm exception:', message);
    return { success: false, error: message };
  }
}

/**
 * Re-opens a closed subject for a specific organization term by deleting its row from `closed_courses`.
 */
export async function reopenCourseForTerm(params: {
  termCode: string;
  unitCode: string;
}): Promise<MutateClosedCourseResult> {
  const cleanTerm = normalizeTermCode(params.termCode);
  const cleanUnit = normalizeUnitCode(params.unitCode);

  if (!cleanTerm || !cleanUnit) {
    return { success: false, error: 'Thiếu mã kỳ tổ chức hoặc mã môn học.' };
  }

  if (!isSupabaseConfigured()) {
    const remaining = getLocalClosedForTerm(cleanTerm).filter(
      (r) => normalizeUnitCode(r.unit_code) !== cleanUnit
    );
    setLocalClosedForTerm(cleanTerm, remaining);
    return { success: true };
  }

  try {
    const { error } = await supabase
      .from('closed_courses')
      .delete()
      .eq('term_code', cleanTerm)
      .eq('unit_code', cleanUnit);

    if (error) {
      console.warn('reopenCourseForTerm error from Supabase:', error.message);
      return { success: false, error: error.message };
    }

    const remaining = getLocalClosedForTerm(cleanTerm).filter(
      (r) => normalizeUnitCode(r.unit_code) !== cleanUnit
    );
    setLocalClosedForTerm(cleanTerm, remaining);

    return { success: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn('reopenCourseForTerm exception:', message);
    return { success: false, error: message };
  }
}

// ==================== SINGLE FILTER POINT HELPERS ====================

/**
 * Builds an uppercase Set of closed unit codes for the currently selected term.
 */
export function buildClosedUnitSet(records: ClosedCourseRecord[]): Set<string> {
  const set = new Set<string>();
  for (const r of records) {
    if (r.is_active !== false && r.unit_code) {
      set.add(normalizeUnitCode(r.unit_code));
    }
  }
  return set;
}

/**
 * Single check used by Matrix, Matrix Excel Export, Programme Map, and Roster UI.
 */
export function isUnitClosedForTerm(
  unitCode: string,
  closedUnitSet: Set<string>
): boolean {
  if (!unitCode || closedUnitSet.size === 0) return false;
  return closedUnitSet.has(normalizeUnitCode(unitCode));
}

/**
 * Filters planned courses to exclude units closed for the active term.
 * Used as the single source of truth for Matrix (web), Matrix (.xlsx export), and KPIs.
 */
export function filterOpenPlannedCourses<T extends { code: string }>(
  courses: T[],
  closedUnitSet: Set<string>
): T[] {
  if (closedUnitSet.size === 0) return courses;
  return courses.filter((c) => !isUnitClosedForTerm(c.code, closedUnitSet));
}

/**
 * Filters Programme Map sections to exclude units closed for the active term.
 * Keeps 'Elective' placeholder slots, renumbers remaining unit rows per cohort,
 * and drops cohorts/sections that become empty.
 */
export function filterProgrammeMapByClosedUnits(
  sections: ProgrammeMapSection[],
  closedUnitSet: Set<string>
): ProgrammeMapSection[] {
  if (closedUnitSet.size === 0) return sections;

  return sections
    .map((sec) => {
      const filteredCohorts = sec.cohorts
        .map((cohort) => {
          const openItems = cohort.items
            .filter((item) => {
              if (item.unitCode === 'Elective') return true;
              return !isUnitClosedForTerm(item.unitCode, closedUnitSet);
            })
            .map((item, idx) => ({
              ...item,
              no: idx + 1,
            }));

          if (openItems.length === 0) return null;
          return {
            ...cohort,
            items: openItems,
          };
        })
        .filter((cohort): cohort is NonNullable<typeof cohort> => cohort !== null);

      if (filteredCohorts.length === 0) return null;
      return {
        ...sec,
        cohorts: filteredCohorts,
      };
    })
    .filter((sec): sec is NonNullable<typeof sec> => sec !== null);
}
