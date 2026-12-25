import { Student } from '../../types';
import { removeVietnameseAccents } from '../../utils/vietnamese';
import { StatusVariant } from '../ui';

export const NO_STATUS_KEY = '__NO_STATUS__';

export interface StatusCountOption {
  key: string;
  label: string;
  count: number;
}

export interface PoolStudentTarget {
  studentId: string;
  fullName?: string;
  className?: string;
  status?: string;
  intake?: string;
  major?: string;
  login?: string;
  source?: 'matched' | 'raw' | 'name_match';
}

export function normalizeStatusKey(status?: string | null): string {
  const clean = String(status || '').trim();
  return clean ? clean : NO_STATUS_KEY;
}

export function formatStatusDisplay(statusKey: string): string {
  return statusKey === NO_STATUS_KEY ? 'Chưa có status' : statusKey;
}

export function getStudentStatusVariant(status?: string | null): StatusVariant {
  const norm = removeVietnameseAccents(String(status || ''));
  if (!norm) return 'neutral';
  if (
    norm.includes('drop') ||
    norm.includes('withdraw') ||
    norm.includes('cancel') ||
    norm.includes('expel') ||
    norm.includes('suspend') ||
    norm.includes('stop') ||
    norm.includes('thoi hoc') ||
    norm.includes('nghi hoc')
  ) {
    return 'failed';
  }
  if (
    norm.includes('defer') ||
    norm.includes('waiting') ||
    norm.includes('pending') ||
    norm.includes('bao luu') ||
    norm.includes('tam dung') ||
    norm.includes('condition')
  ) {
    return 'warning';
  }
  if (norm.includes('completed') || norm.includes('graduat') || norm.includes('tot nghiep')) {
    return 'studying';
  }
  if (norm.includes('intake') || norm.includes('active') || norm.includes('studying') || norm.includes('dang hoc')) {
    return 'completed';
  }
  return 'neutral';
}

export function buildStatusOptions(
  items: Array<{ status?: string | null }>
): StatusCountOption[] {
  const counts = new Map<string, number>();
  for (const item of items) {
    const key = normalizeStatusKey(item.status);
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return Array.from(counts.entries())
    .map(([key, count]) => ({
      key,
      label: formatStatusDisplay(key),
      count,
    }))
    .sort((a, b) => {
      if (a.key === NO_STATUS_KEY && b.key !== NO_STATUS_KEY) return 1;
      if (b.key === NO_STATUS_KEY && a.key !== NO_STATUS_KEY) return -1;
      if (b.count !== a.count) return b.count - a.count;
      return a.label.localeCompare(b.label, 'vi');
    });
}

export function matchesTextTokens(haystackNorm: string, queryNorm: string): boolean {
  if (!queryNorm) return true;
  const tokens = queryNorm.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return true;
  return tokens.every((tok) => haystackNorm.includes(tok));
}

export interface IndexedStudent {
  student: Student;
  studentId: string;
  searchNorm: string;
  nameNorm: string;
  statusKey: string;
  intakeValue: string;
  majorValue: string;
}

export function indexStudentsForPool(students: Student[]): IndexedStudent[] {
  const seen = new Set<string>();
  const out: IndexedStudent[] = [];
  for (const student of students) {
    const studentId = (student.student_code || '').trim().toUpperCase();
    if (!studentId || seen.has(studentId)) continue;
    seen.add(studentId);
    const nameNorm = removeVietnameseAccents(student.full_name || '');
    const searchNorm = removeVietnameseAccents(
      [
        studentId,
        student.full_name || '',
        student.student_code_au || '',
        student.student_login || '',
        student.email || '',
        student.personal_email || '',
        student.intake_course || '',
        student.intake || '',
        student.major_intake || '',
        student.course_intake || '',
        student.status || '',
      ].join(' ')
    );
    const intakeValue = (student.intake_course || student.intake || '').trim();
    const majorValue = (student.major_intake || '').trim();
    out.push({
      student,
      studentId,
      searchNorm,
      nameNorm,
      statusKey: normalizeStatusKey(student.status),
      intakeValue,
      majorValue,
    });
  }
  return out;
}

/**
 * Splits a smart query into OR-clauses when separated by newlines, semicolons, or commas.
 * Single-line queries with spaces are treated as one AND-clause (e.g. "nguyen van an").
 */
export function parseSmartQueryClauses(rawQuery: string): string[] {
  const trimmed = rawQuery.trim();
  if (!trimmed) return [];
  const hasListSeparators = /[\r\n,;]+/.test(trimmed);
  const parts = hasListSeparators ? trimmed.split(/[\r\n,;]+/) : [trimmed];
  return parts
    .map((part) => removeVietnameseAccents(part))
    .filter(Boolean);
}

export function matchesIndexedStudentQuery(
  indexed: IndexedStudent,
  clauses: string[]
): boolean {
  if (clauses.length === 0) return true;
  return clauses.some((clause) => matchesTextTokens(indexed.searchNorm, clause));
}

export interface SmartPasteResolution {
  targets: PoolStudentTarget[];
  rawCount: number;
  duplicateDropped: number;
  matchedById: number;
  matchedByName: number;
  unmatchedRaw: number;
  unmatchedNames: string[];
}

const STUDENT_CODE_LIKE_RE = /^[A-Z]{2,6}\d{3,10}$/i;
const NUMERIC_CODE_RE = /^\d{6,12}$/;
const LOGIN_LIKE_RE = /^[A-Za-z0-9._-]{3,40}$/;

/**
 * Smart parser for pasted text: accepts Student IDs, Australian IDs, logins,
 * or student full names (with or without Vietnamese accents) separated by lines/commas/tabs.
 */
export function resolveSmartPasteInput(
  raw: string,
  indexedStudents: IndexedStudent[],
  deduplicate: boolean
): SmartPasteResolution {
  const trimmed = raw.trim();
  if (!trimmed) {
    return {
      targets: [],
      rawCount: 0,
      duplicateDropped: 0,
      matchedById: 0,
      matchedByName: 0,
      unmatchedRaw: 0,
      unmatchedNames: [],
    };
  }

  const byCode = new Map<string, IndexedStudent>();
  const byAusCode = new Map<string, IndexedStudent>();
  const byLogin = new Map<string, IndexedStudent>();
  for (const item of indexedStudents) {
    byCode.set(item.studentId, item);
    const au = (item.student.student_code_au || '').trim().toUpperCase();
    if (au && !byAusCode.has(au)) byAusCode.set(au, item);
    const login = (item.student.student_login || '').trim().toLowerCase();
    if (login && !byLogin.has(login)) byLogin.set(login, item);
  }

  // Decide line-by-line vs whitespace-token parsing
  const lines = trimmed
    .split(/[\r\n,;|\t]+/)
    .map((l) => l.trim())
    .filter(Boolean);

  const pieces: string[] = [];
  for (const line of lines) {
    const words = line.split(/\s+/).filter(Boolean);
    const allLookLikeCodes =
      words.length > 1 &&
      words.every(
        (w) =>
          STUDENT_CODE_LIKE_RE.test(w) ||
          NUMERIC_CODE_RE.test(w) ||
          byCode.has(w.toUpperCase()) ||
          byAusCode.has(w.toUpperCase()) ||
          byLogin.has(w.toLowerCase())
      );
    if (allLookLikeCodes) {
      pieces.push(...words);
    } else {
      pieces.push(line);
    }
  }

  const targets: PoolStudentTarget[] = [];
  const seen = new Set<string>();
  const unmatchedNames: string[] = [];
  let duplicateDropped = 0;
  let matchedById = 0;
  let matchedByName = 0;
  let unmatchedRaw = 0;

  const pushTarget = (target: PoolStudentTarget) => {
    const key = target.studentId.toUpperCase();
    if (deduplicate && seen.has(key)) {
      duplicateDropped += 1;
      return;
    }
    seen.add(key);
    targets.push(target);
  };

  for (const piece of pieces) {
    const upper = piece.toUpperCase();
    const lower = piece.toLowerCase();

    const directMatch = byCode.get(upper) || byAusCode.get(upper) || byLogin.get(lower);
    if (directMatch) {
      matchedById += 1;
      pushTarget({
        studentId: directMatch.studentId,
        fullName: directMatch.student.full_name || undefined,
        status: directMatch.student.status || undefined,
        intake: directMatch.intakeValue || undefined,
        major: directMatch.majorValue || undefined,
        login: directMatch.student.student_login || undefined,
        source: 'matched',
      });
      continue;
    }

    // Contains spaces or non-ID characters → try matching by Vietnamese name
    const looksLikeName = piece.includes(' ') || !LOGIN_LIKE_RE.test(piece);
    if (looksLikeName && indexedStudents.length > 0) {
      const pieceNorm = removeVietnameseAccents(piece);
      const exactNameMatches = indexedStudents.filter((s) => s.nameNorm === pieceNorm);
      const partialMatches =
        exactNameMatches.length > 0
          ? exactNameMatches
          : indexedStudents.filter((s) => matchesTextTokens(s.nameNorm, pieceNorm));

      if (partialMatches.length > 0) {
        matchedByName += partialMatches.length;
        for (const m of partialMatches) {
          pushTarget({
            studentId: m.studentId,
            fullName: m.student.full_name || undefined,
            status: m.student.status || undefined,
            intake: m.intakeValue || undefined,
            major: m.majorValue || undefined,
            login: m.student.student_login || undefined,
            source: 'name_match',
          });
        }
      } else {
        unmatchedNames.push(piece);
      }
      continue;
    }

    // Preserve unknown ID-like token so brand-new Swin360 IDs still work
    unmatchedRaw += 1;
    pushTarget({
      studentId: upper,
      source: 'raw',
    });
  }

  return {
    targets,
    rawCount: pieces.length,
    duplicateDropped,
    matchedById,
    matchedByName,
    unmatchedRaw,
    unmatchedNames,
  };
}
