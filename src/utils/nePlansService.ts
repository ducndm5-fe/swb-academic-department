/**
 * Supabase NE Plans Service
 * Manages persistent storage of Personalized Degree Pathway Plans (`public.ne_plans`),
 * including drag-and-drop matrix customizations (`custom_plan_terms`), plus
 * localStorage fallback cache and JSON/CSV export & import utilities.
 */

import Papa from 'papaparse';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { NEPlanRecord, TermSequence } from '../types';

export const NE_PLANS_LOCAL_STORAGE_KEY = 'swn_ne_plans_v1';

interface NEPlanDbRow {
  id: string;
  student_code: string;
  student_name: string;
  sheet_code: string;
  intake_code: string;
  exempted_courses: string[] | null;
  exempted_electives_count: number | null;
  exemption_reason: string | null;
  custom_plan_terms: TermSequence[] | null;
  is_ojt_enabled: boolean | null;
  hide_exemptions: boolean | null;
  updated_by_email?: string | null;
  is_active?: boolean | null;
  created_at: string;
  updated_at: string;
}

function isMissingTableError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const msg = (error.message || '').toLowerCase();
  return (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    msg.includes('schema cache') ||
    msg.includes('does not exist')
  );
}

function dbRowToRecord(row: NEPlanDbRow): NEPlanRecord {
  return {
    id: row.id,
    studentCode: (row.student_code || '').trim().toUpperCase(),
    studentName: row.student_name || 'NE Student',
    sheetCode: row.sheet_code || 'CS-AI',
    intakeCode: row.intake_code || 'Jan-25',
    exemptedCourses: Array.isArray(row.exempted_courses) ? row.exempted_courses : [],
    exemptedElectivesCount: Number(row.exempted_electives_count) || 0,
    exemptionReason: row.exemption_reason || '',
    customPlanTerms: Array.isArray(row.custom_plan_terms) ? row.custom_plan_terms : null,
    isOjtEnabled: row.is_ojt_enabled !== false,
    hideExemptions: Boolean(row.hide_exemptions),
    updatedByEmail: row.updated_by_email || null,
    source: 'supabase',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function getLocalNEPlans(): NEPlanRecord[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(NE_PLANS_LOCAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function setLocalNEPlans(plans: NEPlanRecord[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(NE_PLANS_LOCAL_STORAGE_KEY, JSON.stringify(plans));
  } catch (err) {
    console.warn('Cannot write NE plans cache to localStorage:', err);
  }
}

export interface FetchNEPlansResult {
  records: NEPlanRecord[];
  source: 'supabase' | 'local';
  tableMissing?: boolean;
  error?: string;
}

/**
 * Fetch all active NE Plans from `public.ne_plans`.
 * Falls back to localStorage cache if Supabase is unavailable or table is not yet created.
 */
export async function fetchSavedNEPlans(): Promise<FetchNEPlansResult> {
  const localRecords = getLocalNEPlans();

  if (!isSupabaseConfigured()) {
    return { records: localRecords, source: 'local' };
  }

  try {
    const { data, error } = await supabase
      .from('ne_plans')
      .select('*')
      .eq('is_active', true)
      .order('updated_at', { ascending: false });

    if (error) {
      const missing = isMissingTableError(error);
      console.warn('fetchSavedNEPlans warning:', error.message);
      return {
        records: localRecords,
        source: 'local',
        tableMissing: missing,
        error: error.message,
      };
    }

    const records = ((data as NEPlanDbRow[]) || []).map(dbRowToRecord);
    setLocalNEPlans(records);
    return { records, source: 'supabase', tableMissing: false };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { records: localRecords, source: 'local', error: msg };
  }
}

export interface SaveNEPlanInput {
  studentName: string;
  studentCode: string;
  sheetCode: string;
  intakeCode: string;
  exemptedCourses: string[];
  exemptedElectivesCount: number;
  exemptionReason: string;
  customPlanTerms?: TermSequence[] | null;
  isOjtEnabled?: boolean;
  hideExemptions?: boolean;
  updatedByEmail?: string | null;
}

export interface SaveNEPlanResult {
  success: boolean;
  record: NEPlanRecord;
  syncedToSupabase: boolean;
  tableMissing?: boolean;
  error?: string;
}

/**
 * Save or update an NE Plan (including drag-and-drop matrix layout) into `public.ne_plans`
 * on conflict `student_code`, while updating local cache.
 */
export async function upsertNEPlan(input: SaveNEPlanInput): Promise<SaveNEPlanResult> {
  const cleanCode = (input.studentCode || '').trim().toUpperCase() || `NE-${Date.now().toString().slice(-4)}`;
  const cleanName = (input.studentName || '').trim() || 'NE Student';
  const nowIso = new Date().toISOString();

  const existingLocal = getLocalNEPlans();
  const prevMatch = existingLocal.find((p) => p.studentCode.toUpperCase() === cleanCode);

  const localRecord: NEPlanRecord = {
    id: prevMatch?.id || `ne_${Date.now()}`,
    studentName: cleanName,
    studentCode: cleanCode,
    sheetCode: input.sheetCode,
    intakeCode: input.intakeCode,
    exemptedCourses: [...input.exemptedCourses],
    exemptedElectivesCount: input.exemptedElectivesCount || 0,
    exemptionReason: input.exemptionReason || '',
    customPlanTerms: input.customPlanTerms ?? null,
    isOjtEnabled: input.isOjtEnabled !== false,
    hideExemptions: Boolean(input.hideExemptions),
    updatedByEmail: input.updatedByEmail || null,
    source: 'local',
    createdAt: prevMatch?.createdAt || nowIso,
    updatedAt: nowIso,
  };

  if (!isSupabaseConfigured()) {
    const updated = [localRecord, ...existingLocal.filter((p) => p.studentCode.toUpperCase() !== cleanCode)];
    setLocalNEPlans(updated);
    return { success: true, record: localRecord, syncedToSupabase: false };
  }

  const dbPayload = {
    student_code: cleanCode,
    student_name: cleanName,
    sheet_code: input.sheetCode,
    intake_code: input.intakeCode,
    exempted_courses: input.exemptedCourses,
    exempted_electives_count: input.exemptedElectivesCount || 0,
    exemption_reason: input.exemptionReason || '',
    custom_plan_terms: input.customPlanTerms ?? null,
    is_ojt_enabled: input.isOjtEnabled !== false,
    hide_exemptions: Boolean(input.hideExemptions),
    updated_by_email: input.updatedByEmail || null,
    is_active: true,
    updated_at: nowIso,
  };

  try {
    const { data, error } = await supabase
      .from('ne_plans')
      .upsert(dbPayload, { onConflict: 'student_code' })
      .select('*')
      .single();

    if (error) {
      const updated = [localRecord, ...existingLocal.filter((p) => p.studentCode.toUpperCase() !== cleanCode)];
      setLocalNEPlans(updated);
      return {
        success: false,
        record: localRecord,
        syncedToSupabase: false,
        tableMissing: isMissingTableError(error),
        error: error.message,
      };
    }

    const saved = dbRowToRecord(data as NEPlanDbRow);
    const updated = [saved, ...existingLocal.filter((p) => p.studentCode.toUpperCase() !== cleanCode)];
    setLocalNEPlans(updated);
    return { success: true, record: saved, syncedToSupabase: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const updated = [localRecord, ...existingLocal.filter((p) => p.studentCode.toUpperCase() !== cleanCode)];
    setLocalNEPlans(updated);
    return {
      success: false,
      record: localRecord,
      syncedToSupabase: false,
      error: msg,
    };
  }
}

/**
 * Delete an NE Plan from Supabase (`public.ne_plans`) and local cache.
 */
export async function deleteNEPlan(plan: Pick<NEPlanRecord, 'id' | 'studentCode'>): Promise<{
  success: boolean;
  syncedToSupabase: boolean;
  error?: string;
}> {
  const cleanCode = (plan.studentCode || '').trim().toUpperCase();
  const remaining = getLocalNEPlans().filter(
    (p) => p.id !== plan.id && p.studentCode.toUpperCase() !== cleanCode
  );
  setLocalNEPlans(remaining);

  if (!isSupabaseConfigured()) {
    return { success: true, syncedToSupabase: false };
  }

  try {
    const { error } = await supabase
      .from('ne_plans')
      .delete()
      .eq('student_code', cleanCode);

    if (error) {
      return { success: false, syncedToSupabase: false, error: error.message };
    }
    return { success: true, syncedToSupabase: true };
  } catch (err) {
    return {
      success: false,
      syncedToSupabase: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Bulk upsert NE Plans into Supabase (used for JSON/CSV import).
 */
export async function bulkImportNEPlans(
  plans: SaveNEPlanInput[]
): Promise<{
  importedCount: number;
  records: NEPlanRecord[];
  syncedToSupabase: boolean;
  tableMissing?: boolean;
  error?: string;
}> {
  if (plans.length === 0) {
    return { importedCount: 0, records: getLocalNEPlans(), syncedToSupabase: false };
  }

  const nowIso = new Date().toISOString();
  // Deduplicate by uppercase studentCode (last wins)
  const dedupedMap = new Map<string, SaveNEPlanInput>();
  for (const p of plans) {
    const code = (p.studentCode || '').trim().toUpperCase();
    if (!code) continue;
    dedupedMap.set(code, { ...p, studentCode: code });
  }
  const uniquePlans = Array.from(dedupedMap.values());

  if (!isSupabaseConfigured()) {
    const existing = getLocalNEPlans();
    const mergedMap = new Map<string, NEPlanRecord>(
      existing.map((r) => [r.studentCode.toUpperCase(), r])
    );
    for (const p of uniquePlans) {
      mergedMap.set(p.studentCode, {
        id: mergedMap.get(p.studentCode)?.id || `ne_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        studentName: p.studentName || 'NE Student',
        studentCode: p.studentCode,
        sheetCode: p.sheetCode || 'CS-AI',
        intakeCode: p.intakeCode || 'Jan-25',
        exemptedCourses: p.exemptedCourses || [],
        exemptedElectivesCount: p.exemptedElectivesCount || 0,
        exemptionReason: p.exemptionReason || '',
        customPlanTerms: p.customPlanTerms ?? null,
        isOjtEnabled: p.isOjtEnabled !== false,
        hideExemptions: Boolean(p.hideExemptions),
        updatedByEmail: p.updatedByEmail || null,
        source: 'local',
        createdAt: mergedMap.get(p.studentCode)?.createdAt || nowIso,
        updatedAt: nowIso,
      });
    }
    const merged = Array.from(mergedMap.values());
    setLocalNEPlans(merged);
    return { importedCount: uniquePlans.length, records: merged, syncedToSupabase: false };
  }

  const dbPayloads = uniquePlans.map((p) => ({
    student_code: p.studentCode,
    student_name: (p.studentName || '').trim() || 'NE Student',
    sheet_code: p.sheetCode || 'CS-AI',
    intake_code: p.intakeCode || 'Jan-25',
    exempted_courses: p.exemptedCourses || [],
    exempted_electives_count: p.exemptedElectivesCount || 0,
    exemption_reason: p.exemptionReason || '',
    custom_plan_terms: p.customPlanTerms ?? null,
    is_ojt_enabled: p.isOjtEnabled !== false,
    hide_exemptions: Boolean(p.hideExemptions),
    updated_by_email: p.updatedByEmail || null,
    is_active: true,
    updated_at: nowIso,
  }));

  try {
    const { data, error } = await supabase
      .from('ne_plans')
      .upsert(dbPayloads, { onConflict: 'student_code' })
      .select('*');

    if (error) {
      return {
        importedCount: 0,
        records: getLocalNEPlans(),
        syncedToSupabase: false,
        tableMissing: isMissingTableError(error),
        error: error.message,
      };
    }

    const fetched = await fetchSavedNEPlans();
    return {
      importedCount: (data?.length ?? uniquePlans.length),
      records: fetched.records,
      syncedToSupabase: true,
    };
  } catch (err) {
    return {
      importedCount: 0,
      records: getLocalNEPlans(),
      syncedToSupabase: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

// ==================== EXPORT & IMPORT HELPERS ====================

export function buildNEPlansExportJson(records: NEPlanRecord[]): string {
  const payload = records.map((r) => ({
    student_code: r.studentCode,
    student_name: r.studentName,
    sheet_code: r.sheetCode,
    intake_code: r.intakeCode,
    exempted_courses: r.exemptedCourses,
    exempted_electives_count: r.exemptedElectivesCount,
    exemption_reason: r.exemptionReason,
    custom_plan_terms: r.customPlanTerms ?? null,
    is_ojt_enabled: r.isOjtEnabled !== false,
    hide_exemptions: Boolean(r.hideExemptions),
    updated_by_email: r.updatedByEmail ?? null,
    created_at: r.createdAt,
    updated_at: r.updatedAt,
  }));
  return JSON.stringify(payload, null, 2);
}

export function buildNEPlansExportCsv(records: NEPlanRecord[]): string {
  const rows = records.map((r) => ({
    student_code: r.studentCode,
    student_name: r.studentName,
    sheet_code: r.sheetCode,
    intake_code: r.intakeCode,
    exempted_courses: JSON.stringify(r.exemptedCourses || []),
    exempted_electives_count: r.exemptedElectivesCount || 0,
    exemption_reason: r.exemptionReason || '',
    custom_plan_terms: r.customPlanTerms ? JSON.stringify(r.customPlanTerms) : '',
    is_ojt_enabled: r.isOjtEnabled !== false ? 'true' : 'false',
    hide_exemptions: r.hideExemptions ? 'true' : 'false',
    updated_at: r.updatedAt,
  }));
  return Papa.unparse(rows);
}

export function downloadTextFile(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function safeJsonParse<T>(val: unknown, fallback: T): T {
  if (val === null || val === undefined || val === '') return fallback;
  if (typeof val === 'object') return val as T;
  if (typeof val === 'string') {
    try {
      return JSON.parse(val) as T;
    } catch {
      return fallback;
    }
  }
  return fallback;
}

export function parseImportedNEPlansText(text: string, filename: string): SaveNEPlanInput[] {
  const trimmed = text.trim();
  if (!trimmed) return [];

  const isJson = filename.toLowerCase().endsWith('.json') || trimmed.startsWith('[') || trimmed.startsWith('{');

  if (isJson) {
    const parsed = JSON.parse(trimmed);
    const arr = Array.isArray(parsed) ? parsed : [parsed];
    return arr
      .map((item: any): SaveNEPlanInput | null => {
        const studentCode = String(item.student_code || item.studentCode || '').trim().toUpperCase();
        if (!studentCode) return null;
        return {
          studentCode,
          studentName: String(item.student_name || item.studentName || 'NE Student').trim(),
          sheetCode: String(item.sheet_code || item.sheetCode || 'CS-AI').trim(),
          intakeCode: String(item.intake_code || item.intakeCode || 'Jan-25').trim(),
          exemptedCourses: safeJsonParse<string[]>(item.exempted_courses ?? item.exemptedCourses, []),
          exemptedElectivesCount: Number(item.exempted_electives_count ?? item.exemptedElectivesCount) || 0,
          exemptionReason: String(item.exemption_reason ?? item.exemptionReason ?? ''),
          customPlanTerms: safeJsonParse<TermSequence[] | null>(
            item.custom_plan_terms ?? item.customPlanTerms,
            null
          ),
          isOjtEnabled: item.is_ojt_enabled !== undefined ? Boolean(item.is_ojt_enabled) : item.isOjtEnabled !== false,
          hideExemptions: Boolean(item.hide_exemptions ?? item.hideExemptions ?? false),
        };
      })
      .filter((x): x is SaveNEPlanInput => x !== null);
  }

  const csvResult = Papa.parse<Record<string, string>>(trimmed, {
    header: true,
    skipEmptyLines: true,
  });

  return (csvResult.data || [])
    .map((row): SaveNEPlanInput | null => {
      const studentCode = String(row.student_code || row.studentCode || '').trim().toUpperCase();
      if (!studentCode) return null;
      const rawCourses = row.exempted_courses || row.exemptedCourses || '[]';
      const parsedCourses = rawCourses.trim().startsWith('[')
        ? safeJsonParse<string[]>(rawCourses, [])
        : rawCourses
            .split(/[;,|\s]+/)
            .map((s) => s.trim().toUpperCase())
            .filter(Boolean);

      return {
        studentCode,
        studentName: String(row.student_name || row.studentName || 'NE Student').trim(),
        sheetCode: String(row.sheet_code || row.sheetCode || 'CS-AI').trim(),
        intakeCode: String(row.intake_code || row.intakeCode || 'Jan-25').trim(),
        exemptedCourses: parsedCourses,
        exemptedElectivesCount: Number(row.exempted_electives_count || row.exemptedElectivesCount || 0) || 0,
        exemptionReason: String(row.exemption_reason || row.exemptionReason || ''),
        customPlanTerms: safeJsonParse<TermSequence[] | null>(
          row.custom_plan_terms || row.customPlanTerms,
          null
        ),
        isOjtEnabled: String(row.is_ojt_enabled ?? row.isOjtEnabled ?? 'true').toLowerCase() !== 'false',
        hideExemptions: String(row.hide_exemptions ?? row.hideExemptions ?? 'false').toLowerCase() === 'true',
      };
    })
    .filter((x): x is SaveNEPlanInput => x !== null);
}

// ==================== SQL TEMPLATES FOR IN-APP GUIDE ====================

export const NE_PLANS_SQL_CREATE = `-- 1. Tạo bảng public.ne_plans + RLS trong Supabase SQL Editor
CREATE TABLE IF NOT EXISTS public.ne_plans (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_code TEXT UNIQUE NOT NULL,
    student_name TEXT NOT NULL,
    sheet_code TEXT NOT NULL,
    intake_code TEXT NOT NULL,
    exempted_courses JSONB NOT NULL DEFAULT '[]'::jsonb,
    exempted_electives_count INTEGER NOT NULL DEFAULT 0,
    exemption_reason TEXT DEFAULT '',
    custom_plan_terms JSONB DEFAULT NULL,
    is_ojt_enabled BOOLEAN NOT NULL DEFAULT true,
    hide_exemptions BOOLEAN NOT NULL DEFAULT false,
    updated_by_email TEXT,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_ne_plans_updated_at ON public.ne_plans (updated_at DESC);

ALTER TABLE public.ne_plans ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow read ne_plans" ON public.ne_plans;
CREATE POLICY "Allow read ne_plans" ON public.ne_plans FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Allow insert ne_plans" ON public.ne_plans;
CREATE POLICY "Allow insert ne_plans" ON public.ne_plans FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "Allow update ne_plans" ON public.ne_plans;
CREATE POLICY "Allow update ne_plans" ON public.ne_plans FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow delete ne_plans" ON public.ne_plans;
CREATE POLICY "Allow delete ne_plans" ON public.ne_plans FOR DELETE TO anon, authenticated USING (true);`;

export const NE_PLANS_SQL_EXPORT = `-- Export toàn bộ NE Plan đang hoạt động (tải CSV / JSON từ SQL Editor)
SELECT
    student_code,
    student_name,
    sheet_code,
    intake_code,
    exempted_courses,
    exempted_electives_count,
    exemption_reason,
    custom_plan_terms,
    is_ojt_enabled,
    hide_exemptions,
    updated_by_email,
    created_at,
    updated_at
FROM public.ne_plans
WHERE is_active = true
ORDER BY updated_at DESC;`;

export function buildSinglePlanUpsertSql(plan: SaveNEPlanInput): string {
  const esc = (v: string) => v.replace(/'/g, "''");
  const code = esc((plan.studentCode || 'NE-2025-01').trim().toUpperCase());
  const name = esc((plan.studentName || 'NE Student').trim());
  const sheet = esc(plan.sheetCode || 'CS-AI');
  const intake = esc(plan.intakeCode || 'Jan-25');
  const coursesJson = esc(JSON.stringify(plan.exemptedCourses || []));
  const reason = esc(plan.exemptionReason || '');
  const termsSql = plan.customPlanTerms
    ? `'${esc(JSON.stringify(plan.customPlanTerms))}'::jsonb`
    : 'NULL';
  const emailSql = plan.updatedByEmail ? `'${esc(plan.updatedByEmail)}'` : 'NULL';

  return `-- Save / Update (Upsert) NE Plan hiện tại vào Supabase
INSERT INTO public.ne_plans (
    student_code,
    student_name,
    sheet_code,
    intake_code,
    exempted_courses,
    exempted_electives_count,
    exemption_reason,
    custom_plan_terms,
    is_ojt_enabled,
    hide_exemptions,
    updated_by_email,
    is_active
) VALUES (
    '${code}',
    '${name}',
    '${sheet}',
    '${intake}',
    '${coursesJson}'::jsonb,
    ${plan.exemptedElectivesCount || 0},
    '${reason}',
    ${termsSql},
    ${plan.isOjtEnabled !== false ? 'true' : 'false'},
    ${plan.hideExemptions ? 'true' : 'false'},
    ${emailSql},
    true
)
ON CONFLICT (student_code) DO UPDATE SET
    student_name = EXCLUDED.student_name,
    sheet_code = EXCLUDED.sheet_code,
    intake_code = EXCLUDED.intake_code,
    exempted_courses = EXCLUDED.exempted_courses,
    exempted_electives_count = EXCLUDED.exempted_electives_count,
    exemption_reason = EXCLUDED.exemption_reason,
    custom_plan_terms = EXCLUDED.custom_plan_terms,
    is_ojt_enabled = EXCLUDED.is_ojt_enabled,
    hide_exemptions = EXCLUDED.hide_exemptions,
    updated_by_email = EXCLUDED.updated_by_email,
    is_active = true,
    updated_at = timezone('utc'::text, now())
RETURNING *;`;
}

export function buildBulkImportSql(records: NEPlanRecord[]): string {
  const sample = records.length > 0 ? records : [];
  const jsonPayload = JSON.stringify(
    sample.map((r) => ({
      student_code: r.studentCode,
      student_name: r.studentName,
      sheet_code: r.sheetCode,
      intake_code: r.intakeCode,
      exempted_courses: r.exemptedCourses,
      exempted_electives_count: r.exemptedElectivesCount,
      exemption_reason: r.exemptionReason,
      custom_plan_terms: r.customPlanTerms ?? null,
      is_ojt_enabled: r.isOjtEnabled !== false,
      hide_exemptions: Boolean(r.hideExemptions),
    })),
    null,
    2
  ).replace(/'/g, "''");

  return `-- Import hàng loạt (Bulk Upsert) danh sách NE Plans từ JSON vào Supabase
WITH incoming AS (
    SELECT *
    FROM jsonb_to_recordset(
        '${jsonPayload}'::jsonb
    ) AS x(
        student_code text,
        student_name text,
        sheet_code text,
        intake_code text,
        exempted_courses jsonb,
        exempted_electives_count integer,
        exemption_reason text,
        custom_plan_terms jsonb,
        is_ojt_enabled boolean,
        hide_exemptions boolean
    )
)
INSERT INTO public.ne_plans (
    student_code,
    student_name,
    sheet_code,
    intake_code,
    exempted_courses,
    exempted_electives_count,
    exemption_reason,
    custom_plan_terms,
    is_ojt_enabled,
    hide_exemptions,
    is_active
)
SELECT
    UPPER(TRIM(student_code)),
    TRIM(student_name),
    sheet_code,
    intake_code,
    COALESCE(exempted_courses, '[]'::jsonb),
    COALESCE(exempted_electives_count, 0),
    COALESCE(exemption_reason, ''),
    custom_plan_terms,
    COALESCE(is_ojt_enabled, true),
    COALESCE(hide_exemptions, false),
    true
FROM incoming
WHERE student_code IS NOT NULL AND TRIM(student_code) <> ''
ON CONFLICT (student_code) DO UPDATE SET
    student_name = EXCLUDED.student_name,
    sheet_code = EXCLUDED.sheet_code,
    intake_code = EXCLUDED.intake_code,
    exempted_courses = EXCLUDED.exempted_courses,
    exempted_electives_count = EXCLUDED.exempted_electives_count,
    exemption_reason = EXCLUDED.exemption_reason,
    custom_plan_terms = EXCLUDED.custom_plan_terms,
    is_ojt_enabled = EXCLUDED.is_ojt_enabled,
    hide_exemptions = EXCLUDED.hide_exemptions,
    is_active = true,
    updated_at = timezone('utc'::text, now())
RETURNING student_code, student_name, updated_at;`;
}
