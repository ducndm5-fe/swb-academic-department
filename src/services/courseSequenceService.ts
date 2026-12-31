/**
 * Course Sequence Service (Supabase CRUD + Excel Import/Export)
 * Manages the 3 curriculum configuration sources:
 *   1. subject_list      (Subj. List: unit catalog, CPS, level, requisites)
 *   2. sequence_mapping  (Major/Specialization intake × term matrices)
 *   3. minor_units       (Minor sheet: minor programs, roles, BUS/Non-BUS paths)
 */

import * as XLSX from 'xlsx';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import {
  CourseInfo,
  IntakeBlock,
  MinorUnitRow,
  SheetMapping,
} from '../types';
import {
  parseExcelMinorSheet,
  parseExcelSequenceSheet,
  parseExcelSubjectList,
} from '../utils/excelParsers';
import { parseCourseLevel } from '../utils/courseLevel';
import { isGCOrVOVCourse } from '../utils/studentProfile';
import { parseSemToOrder } from '../utils/failedCourses';

export const MAJOR_SHEET_GROUPS = [
  {
    key: 'CS',
    label: 'Computer Science',
    shortLabel: 'CS',
    sheets: [
      { code: 'CS-AI', name: 'Artificial Intelligence' },
      { code: 'CS-SD', name: 'Software Development' },
    ],
  },
  {
    key: 'BUS',
    label: 'Business',
    shortLabel: 'BUS',
    sheets: [
      { code: 'BUS-BA', name: 'Business Analytics / Administration' },
      { code: 'BUS-MKT', name: 'Marketing' },
      { code: 'BUS-IB', name: 'International Business' },
    ],
  },
  {
    key: 'MCMN',
    label: 'Media & Communication',
    shortLabel: 'MCMN',
    sheets: [
      { code: 'MCMN-SM', name: 'Social Media' },
      { code: 'MCMN-PR', name: 'Public Relations' },
    ],
  },
] as const;

export const ALL_MAJOR_SHEET_CODES = MAJOR_SHEET_GROUPS.flatMap((g) =>
  g.sheets.map((s) => s.code)
);

export interface SequenceDbStatus {
  subjectListCount: number;
  sequenceRowCount: number;
  minorUnitsCount: number;
  hasMinorTable: boolean;
  hasLevelColumn: boolean;
}

export interface ParsedCourseSequenceWorkbook {
  courseCatalog: Map<string, CourseInfo>;
  sequenceSheets: Map<string, SheetMapping>;
  minorRows: MinorUnitRow[];
  loadedSheets: string[];
  warnings: string[];
}

function isMissingTableError(error: any): boolean {
  const msg = String(error?.message || '').toLowerCase();
  return error?.code === '42P01' || msg.includes('schema cache') || msg.includes('does not exist');
}

function isMissingColumnError(error: any): boolean {
  const msg = String(error?.message || '').toLowerCase();
  return error?.code === '42703' || (msg.includes('column') && msg.includes('does not exist'));
}

async function fetchAllRows<T>(
  tableName: string,
  selectCols: string,
  orderBy?: { col: string; ascending?: boolean }
): Promise<{ data: T[]; missingTable: boolean; error: string | null }> {
  if (!isSupabaseConfigured()) {
    return { data: [], missingTable: false, error: 'Chưa cấu hình kết nối Supabase.' };
  }
  const PAGE_SIZE = 1000;
  let from = 0;
  const all: T[] = [];

  while (true) {
    let query = (supabase as any).from(tableName).select(selectCols);
    if (orderBy) {
      query = query.order(orderBy.col, { ascending: orderBy.ascending ?? true });
    }
    const { data, error } = await query.range(from, from + PAGE_SIZE - 1);
    if (error) {
      if (isMissingTableError(error)) {
        return { data: [], missingTable: true, error: null };
      }
      return { data: [], missingTable: false, error: error.message || String(error) };
    }
    if (!data || data.length === 0) break;
    all.push(...(data as T[]));
    if (data.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }

  return { data: all, missingTable: false, error: null };
}

function chunkArray<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

// ============================================================================
// 1. SUBJECT LIST (public.subject_list)
// ============================================================================

export async function loadSubjectListFromSupabase(): Promise<{
  catalog: Map<string, CourseInfo>;
  hasLevelColumn: boolean;
  missingTable: boolean;
  error: string | null;
}> {
  const resFull = await fetchAllRows<any>(
    'subject_list',
    'faculty, code, type, name, cps, requisites, level, source_type, note',
    { col: 'code', ascending: true }
  );

  let rows = resFull.data;
  let hasLevelColumn = true;

  if (resFull.missingTable) {
    return { catalog: new Map(), hasLevelColumn: false, missingTable: true, error: null };
  }

  if (resFull.error && resFull.error.toLowerCase().includes('column')) {
    hasLevelColumn = false;
    const resFallback = await fetchAllRows<any>(
      'subject_list',
      'faculty, code, type, name, cps, requisites',
      { col: 'code', ascending: true }
    );
    if (resFallback.error || resFallback.missingTable) {
      return {
        catalog: new Map(),
        hasLevelColumn: false,
        missingTable: resFallback.missingTable,
        error: resFallback.error,
      };
    }
    rows = resFallback.data;
  } else if (resFull.error) {
    return { catalog: new Map(), hasLevelColumn: false, missingTable: false, error: resFull.error };
  }

  const catalog = new Map<string, CourseInfo>();
  for (const r of rows) {
    const code = String(r.code || '').trim().toUpperCase();
    if (!code) continue;
    const isGcOrVov = isGCOrVOVCourse(code, r.type, r.name);
    const rawCps = typeof r.cps === 'number' ? r.cps : parseFloat(String(r.cps)) || 12.5;
    catalog.set(code, {
      faculty: String(r.faculty || '').trim(),
      code,
      type: String(r.type || '').trim(),
      name: String(r.name || '').trim() || code,
      cps: isGcOrVov ? 0 : rawCps,
      requisites: String(r.requisites || 'None').trim() || 'None',
      level: parseCourseLevel(r.level, code),
      sourceType: r.source_type || undefined,
      note: r.note ? String(r.note) : undefined,
    });
  }

  return { catalog, hasLevelColumn, missingTable: false, error: null };
}

function toSubjectDbRow(item: CourseInfo, includeExtendedCols: boolean) {
  const code = item.code.trim().toUpperCase();
  const isGcOrVov = isGCOrVOVCourse(code, item.type, item.name);
  const base: Record<string, any> = {
    faculty: (item.faculty || '').trim(),
    code,
    type: (item.type || '').trim(),
    name: (item.name || code).trim(),
    cps: isGcOrVov ? 0 : Number.isFinite(item.cps) ? item.cps : 12.5,
    requisites: (item.requisites || 'None').trim() || 'None',
  };
  if (includeExtendedCols) {
    base.level = parseCourseLevel(item.level, code) ?? null;
    base.source_type = item.sourceType || 'sequence';
    base.note = item.note ? item.note.trim() : null;
  }
  return base;
}

export async function upsertSubjectItem(
  item: CourseInfo
): Promise<{ success: boolean; error?: string }> {
  if (!isSupabaseConfigured()) {
    return { success: false, error: 'Chưa cấu hình Supabase.' };
  }
  const fullPayload = toSubjectDbRow(item, true);
  let { error } = await (supabase as any)
    .from('subject_list')
    .upsert(fullPayload, { onConflict: 'code' });

  if (error && isMissingColumnError(error)) {
    const basicPayload = toSubjectDbRow(item, false);
    const retry = await (supabase as any)
      .from('subject_list')
      .upsert(basicPayload, { onConflict: 'code' });
    error = retry.error;
  }

  if (error) return { success: false, error: error.message || String(error) };
  return { success: true };
}

export async function deleteSubjectItem(
  code: string
): Promise<{ success: boolean; error?: string }> {
  if (!isSupabaseConfigured()) {
    return { success: false, error: 'Chưa cấu hình Supabase.' };
  }
  const cleanCode = code.trim().toUpperCase();
  const { error } = await (supabase as any)
    .from('subject_list')
    .delete()
    .eq('code', cleanCode);
  if (error) return { success: false, error: error.message || String(error) };
  return { success: true };
}

export async function syncSubjectListToSupabase(
  items: CourseInfo[],
  mode: 'upsert' | 'replace' = 'upsert'
): Promise<{ success: boolean; count: number; error?: string }> {
  if (!isSupabaseConfigured()) {
    return { success: false, count: 0, error: 'Chưa cấu hình Supabase.' };
  }

  const deduped = new Map<string, CourseInfo>();
  for (const item of items) {
    const code = item.code.trim().toUpperCase();
    if (!code) continue;
    deduped.set(code, { ...item, code });
  }
  const uniqueItems = Array.from(deduped.values());
  if (uniqueItems.length === 0) {
    return { success: false, count: 0, error: 'Không có môn học hợp lệ để lưu.' };
  }

  let includeExtendedCols = true;
  for (const chunk of chunkArray(uniqueItems, 250)) {
    const payload = chunk.map((it) => toSubjectDbRow(it, includeExtendedCols));
    let { error } = await (supabase as any)
      .from('subject_list')
      .upsert(payload, { onConflict: 'code' });

    if (error && includeExtendedCols && isMissingColumnError(error)) {
      includeExtendedCols = false;
      const basicPayload = chunk.map((it) => toSubjectDbRow(it, false));
      const retry = await (supabase as any)
        .from('subject_list')
        .upsert(basicPayload, { onConflict: 'code' });
      error = retry.error;
    }

    if (error) {
      return { success: false, count: 0, error: error.message || String(error) };
    }
  }

  if (mode === 'replace') {
    const keepCodes = new Set(uniqueItems.map((it) => it.code));
    const existingRes = await fetchAllRows<{ code: string }>('subject_list', 'code');
    if (!existingRes.error) {
      const toDelete = existingRes.data
        .map((r) => String(r.code || '').trim().toUpperCase())
        .filter((c) => c && !keepCodes.has(c));
      for (const delChunk of chunkArray(toDelete, 200)) {
        const { error: delError } = await (supabase as any)
          .from('subject_list')
          .delete()
          .in('code', delChunk);
        if (delError) {
          return {
            success: false,
            count: uniqueItems.length,
            error: `Đã upsert nhưng lỗi xóa môn cũ: ${delError.message}`,
          };
        }
      }
    }
  }

  return { success: true, count: uniqueItems.length };
}

// ============================================================================
// 2. SEQUENCE MAPPING (public.sequence_mapping)
// ============================================================================

export function buildSequenceSheetsFromDbRows(rows: any[]): Map<string, SheetMapping> {
  const sequenceSheets = new Map<string, SheetMapping>();
  const grouped = new Map<string, any[]>();

  for (const r of rows) {
    const sheetCode = String(r.sheet_code || '').trim().toUpperCase();
    if (!sheetCode) continue;
    if (!grouped.has(sheetCode)) grouped.set(sheetCode, []);
    grouped.get(sheetCode)!.push(r);
  }

  for (const [sheetCode, sheetRows] of grouped.entries()) {
    const termHeadersSet = new Set<string>();
    const intakes: Record<string, IntakeBlock> = {};

    for (const row of sheetRows) {
      const intakeCode = String(row.intake_code || '').trim();
      if (!intakeCode) continue;
      const intakeRaw = String(row.intake_raw || `Intake ${intakeCode}`).trim();
      const termName = String(row.term_name || '').trim();
      const termIndex = parseInt(String(row.term_index), 10) || 1;
      const totalCourses = parseInt(String(row.total_courses), 10) || 0;

      let courses: string[] = [];
      if (Array.isArray(row.courses)) {
        courses = row.courses.map((c: any) => String(c).trim()).filter(Boolean);
      } else if (typeof row.courses === 'string') {
        try {
          const parsed = JSON.parse(row.courses);
          if (Array.isArray(parsed)) {
            courses = parsed.map((c: any) => String(c).trim()).filter(Boolean);
          }
        } catch {
          courses = row.courses.trim() ? [row.courses.trim()] : [];
        }
      }

      if (termName) termHeadersSet.add(termName);

      if (!intakes[intakeCode]) {
        intakes[intakeCode] = {
          intakeRaw,
          intakeCode,
          terms: [],
          totalCoursesCount: totalCourses,
        };
      }
      intakes[intakeCode].terms.push({ termIndex, termName, courses });
    }

    for (const block of Object.values(intakes)) {
      block.terms.sort((a, b) => a.termIndex - b.termIndex);
      if (block.totalCoursesCount === 0) {
        block.totalCoursesCount = block.terms.reduce((sum, t) => sum + t.courses.length, 0);
      }
    }

    const termHeaders = Array.from(termHeadersSet).sort((a, b) => {
      const orderA = parseSemToOrder(a)?.order ?? 0;
      const orderB = parseSemToOrder(b)?.order ?? 0;
      if (orderA !== orderB) return orderA - orderB;
      return a.localeCompare(b);
    });

    sequenceSheets.set(sheetCode, { sheetCode, termHeaders, intakes });
  }

  return sequenceSheets;
}

export async function loadSequenceMappingFromSupabase(): Promise<{
  sheets: Map<string, SheetMapping>;
  rowCount: number;
  missingTable: boolean;
  error: string | null;
}> {
  const res = await fetchAllRows<any>(
    'sequence_mapping',
    'sheet_code, intake_raw, intake_code, term_index, term_name, courses, total_courses'
  );
  if (res.missingTable || res.error) {
    return {
      sheets: new Map(),
      rowCount: 0,
      missingTable: res.missingTable,
      error: res.error,
    };
  }
  return {
    sheets: buildSequenceSheetsFromDbRows(res.data),
    rowCount: res.data.length,
    missingTable: false,
    error: null,
  };
}

export function flattenSequenceSheetToRows(sheet: SheetMapping) {
  const rows: Array<{
    sheet_code: string;
    intake_raw: string;
    intake_code: string;
    term_index: number;
    term_name: string;
    courses: string[];
    total_courses: number;
  }> = [];

  const sheetCode = sheet.sheetCode.trim().toUpperCase();
  for (const [intakeKey, block] of Object.entries(sheet.intakes)) {
    const intakeCode = (block.intakeCode || intakeKey).trim();
    if (!intakeCode) continue;
    const intakeRaw = (block.intakeRaw || `Intake ${intakeCode}`).trim();
    const sortedTerms = [...block.terms]
      .filter((t) => t.courses.length > 0)
      .sort((a, b) => {
        const oa = parseSemToOrder(a.termName)?.order ?? a.termIndex;
        const ob = parseSemToOrder(b.termName)?.order ?? b.termIndex;
        return oa - ob;
      });
    const totalCourses = sortedTerms.reduce((acc, t) => acc + t.courses.length, 0);

    sortedTerms.forEach((term, idx) => {
      rows.push({
        sheet_code: sheetCode,
        intake_raw: intakeRaw,
        intake_code: intakeCode,
        term_index: idx + 1,
        term_name: term.termName.trim(),
        courses: term.courses.map((c) => c.trim()).filter(Boolean),
        total_courses: totalCourses,
      });
    });
  }

  return rows;
}

export async function saveSequenceSheetToSupabase(
  sheet: SheetMapping
): Promise<{ success: boolean; rowCount: number; error?: string }> {
  if (!isSupabaseConfigured()) {
    return { success: false, rowCount: 0, error: 'Chưa cấu hình Supabase.' };
  }
  const sheetCode = sheet.sheetCode.trim().toUpperCase();
  const payload = flattenSequenceSheetToRows(sheet);

  // Replace cleanly per sheet_code so removed intakes / terms don't remain as stale rows
  const { error: delError } = await (supabase as any)
    .from('sequence_mapping')
    .delete()
    .eq('sheet_code', sheetCode);
  if (delError) {
    return { success: false, rowCount: 0, error: delError.message || String(delError) };
  }

  for (const chunk of chunkArray(payload, 200)) {
    const { error: insError } = await (supabase as any)
      .from('sequence_mapping')
      .upsert(chunk, { onConflict: 'sheet_code,intake_code,term_index' });
    if (insError) {
      return { success: false, rowCount: 0, error: insError.message || String(insError) };
    }
  }

  return { success: true, rowCount: payload.length };
}

export async function syncAllSequenceSheetsToSupabase(
  sheets: Map<string, SheetMapping>
): Promise<{ success: boolean; rowCount: number; error?: string }> {
  let totalRows = 0;
  for (const sheet of sheets.values()) {
    const res = await saveSequenceSheetToSupabase(sheet);
    if (!res.success) {
      return {
        success: false,
        rowCount: totalRows,
        error: `Lỗi lưu sheet ${sheet.sheetCode}: ${res.error}`,
      };
    }
    totalRows += res.rowCount;
  }
  return { success: true, rowCount: totalRows };
}

// ============================================================================
// 3. MINOR UNITS (public.minor_units)
// ============================================================================

export async function loadMinorUnitsFromSupabase(): Promise<{
  rows: MinorUnitRow[];
  missingTable: boolean;
  error: string | null;
}> {
  const res = await fetchAllRows<any>(
    'minor_units',
    'minor_code, minor_name, unit_code, unit_name, role, cps, requisites, status, path_bus, path_non_bus, note, sort_order',
    { col: 'sort_order', ascending: true }
  );
  if (res.missingTable || res.error) {
    return { rows: [], missingTable: res.missingTable, error: res.error };
  }

  const rows: MinorUnitRow[] = res.data
    .map((r: any) => ({
      minor_code: String(r.minor_code || '').trim().toUpperCase(),
      minor_name: String(r.minor_name || '').trim(),
      unit_code: String(r.unit_code || '').trim().toUpperCase(),
      unit_name: String(r.unit_name || '').trim(),
      role: String(r.role || 'Required').trim(),
      cps: typeof r.cps === 'number' ? r.cps : parseFloat(String(r.cps)) || 12.5,
      requisites: String(r.requisites || '').trim(),
      status: String(r.status || 'Active').trim(),
      path_bus: Boolean(r.path_bus),
      path_non_bus: Boolean(r.path_non_bus),
      note: String(r.note || '').trim(),
    }))
    .filter((r) => r.minor_code && r.unit_code);

  return { rows, missingTable: false, error: null };
}

export async function upsertMinorUnit(
  row: MinorUnitRow,
  sortOrder = 0
): Promise<{ success: boolean; error?: string }> {
  if (!isSupabaseConfigured()) {
    return { success: false, error: 'Chưa cấu hình Supabase.' };
  }
  const payload = {
    minor_code: row.minor_code.trim().toUpperCase(),
    minor_name: (row.minor_name || row.minor_code).trim(),
    unit_code: row.unit_code.trim().toUpperCase(),
    unit_name: (row.unit_name || row.unit_code).trim(),
    role: (row.role || 'Required').trim(),
    cps: isGCOrVOVCourse(row.unit_code, '', row.unit_name)
      ? 0
      : Number.isFinite(row.cps)
      ? row.cps
      : 12.5,
    requisites: (row.requisites || '').trim(),
    status: (row.status || 'Active').trim(),
    path_bus: Boolean(row.path_bus),
    path_non_bus: Boolean(row.path_non_bus),
    note: (row.note || '').trim(),
    sort_order: sortOrder,
  };

  const { error } = await (supabase as any)
    .from('minor_units')
    .upsert(payload, { onConflict: 'minor_code,unit_code' });
  if (error) {
    if (isMissingTableError(error)) {
      return {
        success: false,
        error: 'Bảng public.minor_units chưa được tạo trên Supabase. Hãy chạy file supabase/course_sequence.sql trước.',
      };
    }
    return { success: false, error: error.message || String(error) };
  }
  return { success: true };
}

export async function deleteMinorUnit(
  minorCode: string,
  unitCode: string
): Promise<{ success: boolean; error?: string }> {
  if (!isSupabaseConfigured()) {
    return { success: false, error: 'Chưa cấu hình Supabase.' };
  }
  const { error } = await (supabase as any)
    .from('minor_units')
    .delete()
    .eq('minor_code', minorCode.trim().toUpperCase())
    .eq('unit_code', unitCode.trim().toUpperCase());
  if (error) return { success: false, error: error.message || String(error) };
  return { success: true };
}

export async function syncMinorUnitsToSupabase(
  rows: MinorUnitRow[],
  mode: 'upsert' | 'replace' = 'upsert'
): Promise<{ success: boolean; count: number; error?: string }> {
  if (!isSupabaseConfigured()) {
    return { success: false, count: 0, error: 'Chưa cấu hình Supabase.' };
  }

  const deduped = new Map<string, { row: MinorUnitRow; sortOrder: number }>();
  rows.forEach((row, idx) => {
    const mc = row.minor_code.trim().toUpperCase();
    const uc = row.unit_code.trim().toUpperCase();
    if (!mc || !uc) return;
    deduped.set(`${mc}::${uc}`, {
      row: { ...row, minor_code: mc, unit_code: uc },
      sortOrder: idx + 1,
    });
  });

  const payload = Array.from(deduped.values()).map(({ row, sortOrder }) => ({
    minor_code: row.minor_code,
    minor_name: (row.minor_name || row.minor_code).trim(),
    unit_code: row.unit_code,
    unit_name: (row.unit_name || row.unit_code).trim(),
    role: (row.role || 'Required').trim(),
    cps: isGCOrVOVCourse(row.unit_code, '', row.unit_name)
      ? 0
      : Number.isFinite(row.cps)
      ? row.cps
      : 12.5,
    requisites: (row.requisites || '').trim(),
    status: (row.status || 'Active').trim(),
    path_bus: Boolean(row.path_bus),
    path_non_bus: Boolean(row.path_non_bus),
    note: (row.note || '').trim(),
    sort_order: sortOrder,
  }));

  if (payload.length === 0) {
    return { success: false, count: 0, error: 'Không có dòng Minor hợp lệ để lưu.' };
  }

  if (mode === 'replace') {
    const { error: delError } = await (supabase as any)
      .from('minor_units')
      .delete()
      .neq('minor_code', '__IMPOSSIBLE__');
    if (delError) {
      if (isMissingTableError(delError)) {
        return {
          success: false,
          count: 0,
          error: 'Bảng public.minor_units chưa được tạo trên Supabase. Hãy chạy file supabase/course_sequence.sql trước.',
        };
      }
      return { success: false, count: 0, error: delError.message || String(delError) };
    }
  }

  for (const chunk of chunkArray(payload, 200)) {
    const { error } = await (supabase as any)
      .from('minor_units')
      .upsert(chunk, { onConflict: 'minor_code,unit_code' });
    if (error) {
      if (isMissingTableError(error)) {
        return {
          success: false,
          count: 0,
          error: 'Bảng public.minor_units chưa được tạo trên Supabase. Hãy chạy file supabase/course_sequence.sql trước.',
        };
      }
      return { success: false, count: 0, error: error.message || String(error) };
    }
  }

  return { success: true, count: payload.length };
}

// ============================================================================
// 4. EXCEL IMPORT / EXPORT (Full Workbook Round-trip)
// ============================================================================

export function parseCourseSequenceWorkbookBuffer(
  buffer: ArrayBuffer
): ParsedCourseSequenceWorkbook {
  const wb = XLSX.read(buffer, { type: 'array' });
  const loadedSheets: string[] = [];
  const warnings: string[] = [];

  let courseCatalog = new Map<string, CourseInfo>();
  const subjListName = wb.SheetNames.find(
    (n) => n.toLowerCase().includes('subj. list') || n.toLowerCase().includes('subject')
  );
  if (subjListName) {
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[subjListName], { header: 1, defval: '' }) as any[][];
    courseCatalog = parseExcelSubjectList(rows);
    loadedSheets.push(`Subj. List (${courseCatalog.size} môn)`);
  } else {
    warnings.push('Không tìm thấy sheet "Subj. List" trong file.');
  }

  const sequenceSheets = new Map<string, SheetMapping>();
  for (const sheetName of wb.SheetNames) {
    const matched = ALL_MAJOR_SHEET_CODES.find((ts) => ts.toLowerCase() === sheetName.trim().toLowerCase());
    if (!matched) continue;
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { header: 1, defval: '' }) as any[][];
    const parsed = parseExcelSequenceSheet(matched, rows);
    if (parsed) {
      sequenceSheets.set(parsed.sheetCode, parsed);
      loadedSheets.push(`${parsed.sheetCode} (${Object.keys(parsed.intakes).length} intakes)`);
    }
  }
  if (sequenceSheets.size === 0) {
    warnings.push('Không tìm thấy sheet chuyên ngành nào (CS-AI, CS-SD, BUS-BA, BUS-MKT, BUS-IB, MCMN-SM, MCMN-PR).');
  }

  let minorRows: MinorUnitRow[] = [];
  const minorSheetName = wb.SheetNames.find(
    (n) => n.trim().toLowerCase() === 'minor' || n.toLowerCase().includes('minor')
  );
  if (minorSheetName) {
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[minorSheetName], { header: 1, defval: '' }) as any[][];
    minorRows = parseExcelMinorSheet(rows);
    loadedSheets.push(`Minor (${minorRows.length} dòng)`);
  } else {
    warnings.push('Không tìm thấy sheet "Minor" trong file.');
  }

  return { courseCatalog, sequenceSheets, minorRows, loadedSheets, warnings };
}

export async function parseCourseSequenceExcelFile(
  file: File
): Promise<ParsedCourseSequenceWorkbook> {
  const buffer = await file.arrayBuffer();
  return parseCourseSequenceWorkbookBuffer(buffer);
}

export async function loadBundledSampleCourseSequence(): Promise<ParsedCourseSequenceWorkbook> {
  const res = await fetch('/assets/sample/course_sequence_mapping.xlsx');
  if (!res.ok) {
    throw new Error('Không tìm thấy file mẫu /assets/sample/course_sequence_mapping.xlsx');
  }
  const buffer = await res.arrayBuffer();
  return parseCourseSequenceWorkbookBuffer(buffer);
}

function buildSubjectListSheet(courseCatalog: Map<string, CourseInfo>): XLSX.WorkSheet {
  const sorted = Array.from(courseCatalog.values()).sort((a, b) => {
    const f = (a.faculty || '').localeCompare(b.faculty || '');
    if (f !== 0) return f;
    return a.code.localeCompare(b.code);
  });

  const rows: any[][] = [
    ['Faculty', 'Code', 'Type', 'Name', 'CPS', 'Requisites', 'Level'],
    ...sorted.map((c) => [
      c.faculty || '',
      c.code,
      c.type || '',
      c.name || '',
      c.cps ?? 12.5,
      c.requisites || 'None',
      parseCourseLevel(c.level, c.code) ?? '',
    ]),
  ];

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [
    { wch: 12 },
    { wch: 13 },
    { wch: 16 },
    { wch: 44 },
    { wch: 8 },
    { wch: 46 },
    { wch: 8 },
  ];
  return ws;
}

function buildSequenceMatrixSheet(sheet: SheetMapping): XLSX.WorkSheet {
  const intakeList = Object.values(sheet.intakes).sort((a, b) => {
    const oa = parseSemToOrder(a.intakeCode)?.order ?? 0;
    const ob = parseSemToOrder(b.intakeCode)?.order ?? 0;
    return oa - ob;
  });

  const headerSet = new Set<string>(sheet.termHeaders);
  for (const block of intakeList) {
    for (const term of block.terms) {
      if (term.termName) headerSet.add(term.termName);
    }
  }
  const termHeaders = Array.from(headerSet).sort((a, b) => {
    const oa = parseSemToOrder(a)?.order ?? 0;
    const ob = parseSemToOrder(b)?.order ?? 0;
    if (oa !== ob) return oa - ob;
    return a.localeCompare(b);
  });

  const rows: any[][] = [[sheet.sheetCode, ...termHeaders]];

  for (const block of intakeList) {
    const maxCourses = Math.max(
      3,
      ...block.terms.map((t) => t.courses.length)
    );
    const termMap = new Map(block.terms.map((t) => [t.termName, t.courses]));

    for (let lineIdx = 0; lineIdx < maxCourses; lineIdx++) {
      const firstCol =
        lineIdx === 0
          ? block.intakeRaw || `Intake ${block.intakeCode}`
          : '';
      const row = [
        firstCol,
        ...termHeaders.map((th) => termMap.get(th)?.[lineIdx] || ''),
      ];
      rows.push(row);
    }
    rows.push([]); // visual separator row between intakes
  }

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [{ wch: 18 }, ...termHeaders.map(() => ({ wch: 13 }))];
  return ws;
}

function buildMinorSheet(minorRows: MinorUnitRow[]): XLSX.WorkSheet {
  const rows: any[][] = [
    [
      'minor_code',
      'minor_name',
      'unit_code',
      'unit_name',
      'role',
      'cps',
      'requisites',
      'status',
      'path_bus',
      'path_non_bus',
      'note',
    ],
    ...minorRows.map((r) => [
      r.minor_code,
      r.minor_name,
      r.unit_code,
      r.unit_name,
      r.role,
      r.cps,
      r.requisites || '',
      r.status,
      r.path_bus ? 'Yes' : 'No',
      r.path_non_bus ? 'Yes' : 'No',
      r.note || '',
    ]),
  ];

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [
    { wch: 14 },
    { wch: 28 },
    { wch: 13 },
    { wch: 38 },
    { wch: 24 },
    { wch: 8 },
    { wch: 36 },
    { wch: 14 },
    { wch: 10 },
    { wch: 13 },
    { wch: 36 },
  ];
  return ws;
}

export function exportCourseSequenceWorkbookToExcel(
  courseCatalog: Map<string, CourseInfo>,
  sequenceSheets: Map<string, SheetMapping>,
  minorRows: MinorUnitRow[],
  filenameSuffix?: string
): void {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, buildSubjectListSheet(courseCatalog), 'Subj. List');

  const orderedCodes = [
    ...ALL_MAJOR_SHEET_CODES,
    ...Array.from(sequenceSheets.keys()).filter((k) => !ALL_MAJOR_SHEET_CODES.includes(k as any)),
  ];

  for (const code of orderedCodes) {
    const sheet = sequenceSheets.get(code);
    if (!sheet) continue;
    XLSX.utils.book_append_sheet(wb, buildSequenceMatrixSheet(sheet), code.slice(0, 31));
  }

  XLSX.utils.book_append_sheet(wb, buildMinorSheet(minorRows), 'Minor');

  const dateStamp = new Date().toISOString().slice(0, 10);
  const suffix = filenameSuffix ? `_${filenameSuffix}` : '';
  XLSX.writeFile(wb, `course_sequence_mapping${suffix}_${dateStamp}.xlsx`);
}

export function exportSingleTabToExcel(
  tab: 'subjects' | 'major' | 'minor',
  payload: {
    courseCatalog?: Map<string, CourseInfo>;
    sheet?: SheetMapping;
    minorRows?: MinorUnitRow[];
  }
): void {
  const wb = XLSX.utils.book_new();
  const dateStamp = new Date().toISOString().slice(0, 10);

  if (tab === 'subjects' && payload.courseCatalog) {
    XLSX.utils.book_append_sheet(wb, buildSubjectListSheet(payload.courseCatalog), 'Subj. List');
    XLSX.writeFile(wb, `subject_list_${dateStamp}.xlsx`);
  } else if (tab === 'major' && payload.sheet) {
    XLSX.utils.book_append_sheet(
      wb,
      buildSequenceMatrixSheet(payload.sheet),
      payload.sheet.sheetCode.slice(0, 31)
    );
    XLSX.writeFile(wb, `sequence_${payload.sheet.sheetCode}_${dateStamp}.xlsx`);
  } else if (tab === 'minor' && payload.minorRows) {
    XLSX.utils.book_append_sheet(wb, buildMinorSheet(payload.minorRows), 'Minor');
    XLSX.writeFile(wb, `minor_units_${dateStamp}.xlsx`);
  }
}

/**
 * Helper to advance a canonical term code (Jan-YY -> May-YY -> Sep-YY -> Jan-(YY+1))
 */
export function shiftTermCodeByStep(termCode: string, steps = 1): string {
  const match = termCode.trim().match(/^(Jan|May|Sep)-(\d{2})$/i);
  if (!match) return termCode;
  const monthMap: Record<string, number> = { jan: 0, may: 1, sep: 2 };
  const labels = ['Jan', 'May', 'Sep'];
  const currentMonthIdx = monthMap[match[1].toLowerCase()];
  const year = 2000 + parseInt(match[2], 10);
  const totalIdx = year * 3 + currentMonthIdx + steps;
  const nextYear = Math.floor(totalIdx / 3);
  const nextMonthIdx = ((totalIdx % 3) + 3) % 3;
  return `${labels[nextMonthIdx]}-${String(nextYear).slice(-2)}`;
}
