/**
 * Supabase Added Courses Service
 * Manages the global free pool of manually added off-sequence courses (added_courses table).
 * - They are NOT tied to any organization term.
 * - Global unique on `code`.
 * - Required faculty: 'CS' | 'BUS' | 'MCMN'.
 * - Soft-delete via `is_active = false`.
 * - Includes offline localStorage caching for resilient, instant loading.
 */

import { supabase } from '../lib/supabase';
import { AddedCourseRecord, CustomPlannedCourse, CourseInfo } from '../types';
import { inferCourseLevel } from './courseLevel';

export type { AddedCourseRecord };

const LOCAL_STORAGE_KEY = 'swin_added_courses_pool';

// Helper to get local cache
export function getLocalCache(): AddedCourseRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

// Helper to save local cache
function setLocalCache(items: AddedCourseRecord[]) {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(items));
  } catch (err) {
    console.warn('Cannot write to localStorage:', err);
  }
}

/**
 * Fetch all active added courses from Supabase table `added_courses`.
 * Falls back to localStorage cache if table is empty or network fails.
 */
export async function fetchActiveAddedCourses(): Promise<AddedCourseRecord[]> {
  try {
    const { data, error } = await supabase
      .from('added_courses')
      .select('*')
      .eq('is_active', true)
      .order('code', { ascending: true });

    if (error) {
      console.warn('fetchActiveAddedCourses error from Supabase, using local cache:', error.message);
      return getLocalCache();
    }

    const records = (data as AddedCourseRecord[]) || [];
    setLocalCache(records);
    return records;
  } catch (err) {
    console.warn('fetchActiveAddedCourses exception, using local cache:', err);
    return getLocalCache();
  }
}

/**
 * Upsert course into `added_courses` table (onConflict: code)
 */
export async function upsertAddedCourse(course: {
  code: string;
  name: string;
  faculty: 'CS' | 'BUS' | 'MCMN' | string;
  requisites?: string;
  cps?: number;
  type?: string;
  category?: string;
  note?: string | null;
  suggested_term?: string | null;
  created_by?: string | null;
  created_by_email?: string | null;
}): Promise<AddedCourseRecord> {
  const code = course.code.trim().toUpperCase();
  const name = course.name.trim();
  const rawReq = course.requisites?.trim() || '';
  const requisites = (!rawReq || rawReq.toUpperCase() === 'NONE') ? 'None' : rawReq;
  const cps = Number(course.cps) || 12.5;
  const faculty = course.faculty;

  const payload = {
    code,
    name,
    requisites,
    cps,
    type: course.type || 'Elective',
    category: course.category || 'ELECTIVE',
    faculty,
    source_type: 'off_sequence' as const,
    note: course.note || null,
    suggested_term: course.suggested_term || null,
    created_by: course.created_by || null,
    created_by_email: course.created_by_email || null,
    is_active: true,
    updated_at: new Date().toISOString(),
  };

  // Optimistically update local cache
  const local = getLocalCache().filter((c) => c.code !== code);
  const localRecord: AddedCourseRecord = {
    ...payload,
    id: local.find((c) => c.code === code)?.id || 'local-' + Date.now(),
    created_at: new Date().toISOString(),
  };
  setLocalCache([...local, localRecord]);

  try {
    const { data, error } = await supabase
      .from('added_courses')
      .upsert(payload, { onConflict: 'code' })
      .select('*')
      .single();

    if (error) {
      console.warn('upsertAddedCourse warning from Supabase (saved to local cache):', error.message);
      return localRecord;
    }

    const saved = data as AddedCourseRecord;
    // Update local cache with server data
    const updated = getLocalCache().filter((c) => c.code !== code);
    setLocalCache([...updated, saved]);
    return saved;
  } catch (err) {
    console.warn('upsertAddedCourse exception (saved to local cache):', err);
    return localRecord;
  }
}

/**
 * Soft-delete an added course (is_active = false)
 */
export async function softDeleteAddedCourse(code: string): Promise<boolean> {
  const cleanCode = code.trim().toUpperCase();

  // Optimistically update local cache
  const local = getLocalCache().filter((c) => c.code !== cleanCode);
  setLocalCache(local);

  try {
    const { error } = await supabase
      .from('added_courses')
      .update({ is_active: false, updated_at: new Date().toISOString() })
      .eq('code', cleanCode);

    if (error) {
      console.warn('softDeleteAddedCourse warning from Supabase (removed from local cache):', error.message);
      return true;
    }
    return true;
  } catch (err) {
    console.warn('softDeleteAddedCourse exception (removed from local cache):', err);
    return true;
  }
}

/**
 * Convert AddedCourseRecord to CustomPlannedCourse for planning view
 */
export function addedRecordToCustomCourse(record: AddedCourseRecord): CustomPlannedCourse {
  return {
    code: record.code,
    name: record.name,
    requisites: record.requisites || 'None',
    sourceType: 'off_sequence',
    faculty: record.faculty,
    cps: record.cps || 12.5,
    type: record.type || 'Elective',
    note: record.note || undefined,
    id: record.id,
  };
}

/**
 * Synchronizes added course records into a course catalog Map
 */
export function syncAddedCoursesIntoCatalog(
  catalog: Map<string, CourseInfo>,
  records: (AddedCourseRecord | CustomPlannedCourse)[]
): Map<string, CourseInfo> {
  for (const r of records) {
    const rawReq = r.requisites?.trim() || '';
    const requisites =
      !rawReq || rawReq.toUpperCase() === 'NONE' || rawReq.toUpperCase() === '#N/A'
        ? 'None'
        : rawReq;
    catalog.set(r.code, {
      code: r.code,
      name: r.name,
      faculty: r.faculty || 'CS',
      cps: ('cps' in r ? Number(r.cps) : 12.5) || 12.5,
      requisites,
      level: inferCourseLevel(r.code),
      type: ('type' in r ? r.type : 'Elective') || 'Elective',
      isAdded: true,
      sourceType: 'off_sequence',
    });
  }
  return catalog;
}

/**
 * Loads active added courses and populates the given course catalog Map
 */
export async function populateCatalogWithAddedCourses(
  catalog: Map<string, CourseInfo>
): Promise<Map<string, CourseInfo>> {
  try {
    const activeAdded = await fetchActiveAddedCourses();
    return syncAddedCoursesIntoCatalog(catalog, activeAdded);
  } catch (err) {
    console.warn('populateCatalogWithAddedCourses warning, falling back to local cache:', err);
    const local = getLocalCache();
    return syncAddedCoursesIntoCatalog(catalog, local);
  }
}

