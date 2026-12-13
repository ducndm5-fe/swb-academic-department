/**
 * Course Level Inference & Parsing Helpers
 * Swinburne Vietnam (Da Nang)
 *
 * Rules:
 * - Prefer explicit `level` column (integer 1-4) from Subj. List.
 * - Fallback: infer from the first digit in the numeric part of the unit code:
 *   e.g. MDA10001 -> 1, JOU20007 -> 2, COS30045 -> 3, COS40005 -> 4.
 * - GC/VOV/XM subjects do not carry an academic level (1-4).
 */

import { isGCOrVOVCourse } from './studentProfile';

/**
 * Infers academic unit level (1-4) from the first digit of the unit code's numeric suffix.
 */
export function inferCourseLevel(unitCode?: string | null): number | undefined {
  if (!unitCode) return undefined;
  const clean = unitCode.trim().toUpperCase();
  if (!clean || clean.startsWith('XM') || isGCOrVOVCourse(clean)) {
    return undefined;
  }
  const match = clean.match(/^[A-Z]+(\d)/);
  if (!match) return undefined;
  const level = parseInt(match[1], 10);
  if (level >= 1 && level <= 4) {
    return level;
  }
  return undefined;
}

/**
 * Parses an explicit `level` value (1-4), falling back to inferCourseLevel(unitCode) when absent or invalid.
 */
export function parseCourseLevel(rawLevel: unknown, unitCode?: string | null): number | undefined {
  if (rawLevel !== null && rawLevel !== undefined && rawLevel !== '') {
    const parsed =
      typeof rawLevel === 'number'
        ? rawLevel
        : Number(String(rawLevel).trim());
    if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 4) {
      return parsed;
    }
  }
  return inferCourseLevel(unitCode);
}
