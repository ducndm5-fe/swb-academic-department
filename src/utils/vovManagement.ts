/**
 * VOV Management Service & Domain Logic
 * - Evaluates each student's Vovinam completion status across levels (VOV101, VOV201, VOV301, plus legacy VOV102/VOV401)
 * - Merges official `exemption` table / transcript exemptions with managed `public.vov_exemptions` records
 * - Handles Supabase Storage upload (`vov-evidence` bucket) + DB persistence + localStorage fallback
 * - Provides Excel/CSV Export, Template Download, Bulk Import parser, and SQL Migration scripts
 */

import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { DatasetState, ExemptionEntry, Student, TranscriptEntry } from '../types';
import { formatSemester } from './formatSemester';
import { getStatusLabel } from './mappingRules';

export const VOV_EXEMPTIONS_LOCAL_STORAGE_KEY = 'swn_vov_exemptions_v1';
export const VOV_EVIDENCE_BUCKET = 'vov-evidence';

export type VovLevelCode = 'VOV101' | 'VOV201' | 'VOV301' | 'VOV102' | 'VOV401';
export type VovStandardLevel = 'VOV101' | 'VOV201' | 'VOV301';
export type VovUnitStatus = 'Pass' | 'Studying' | 'Fail' | 'Exempt' | 'NotStarted';
export type VovExemptionScope = 'ALL_VOV' | 'PARTIAL';
export type VovApprovalStatus = 'Approved' | 'Pending' | 'Rejected';

export type VovOverallStatus =
  | 'EXEMPTED_FULL'
  | 'COMPLETED'
  | 'EXEMPTED_PARTIAL'
  | 'STUDYING'
  | 'HAS_FAIL'
  | 'NOT_STARTED';

export interface VovExemptionRecord {
  id: string;
  studentCode: string;
  studentLogin: string;
  fullName: string;
  exemptionScope: VovExemptionScope;
  exemptedLevels: VovStandardLevel[];
  reason: string;
  decisionNo: string;
  exemptedDate: string;
  evidenceUrl: string;
  evidencePath: string;
  evidenceName: string;
  evidenceMime: string;
  evidenceSize: number;
  evidenceDataUrl: string;
  status: VovApprovalStatus;
  note: string;
  updatedByEmail: string | null;
  source: 'supabase' | 'local';
  createdAt: string;
  updatedAt: string;
}

export interface UpsertVovExemptionInput {
  studentCode: string;
  studentLogin?: string;
  fullName?: string;
  exemptionScope: VovExemptionScope;
  exemptedLevels: VovStandardLevel[];
  reason: string;
  decisionNo?: string;
  exemptedDate?: string;
  evidenceUrl?: string;
  evidencePath?: string;
  evidenceName?: string;
  evidenceMime?: string;
  evidenceSize?: number;
  evidenceDataUrl?: string;
  status: VovApprovalStatus;
  note?: string;
  updatedByEmail?: string | null;
}

export interface StudentVovLevelDetail {
  code: VovLevelCode;
  status: VovUnitStatus;
  semester?: string;
  mark?: string;
  sourceLabel?: string;
}

export interface StudentVovSummary {
  student: Student;
  studentCode: string;
  studentLogin: string;
  fullName: string;
  majorDisplay: string;
  intakeDisplay: string;
  studentStatus: string;
  isTargetStudent: boolean;
  trackLabel: string;
  trackLevels: VovLevelCode[];
  levelStatuses: Record<VovLevelCode, StudentVovLevelDetail>;
  completedLevels: VovLevelCode[];
  exemptedLevels: VovLevelCode[];
  studyingLevels: VovLevelCode[];
  failedLevels: VovLevelCode[];
  remainingLevels: VovLevelCode[];
  completedOrExemptedCount: number;
  requiredCount: number;
  isExempted: boolean;
  isFullExempted: boolean;
  exemptionSources: ('OFFICIAL_SHEET' | 'TRANSCRIPT' | 'VOV_DB')[];
  officialExemptionNotes: string[];
  dbRecord: VovExemptionRecord | null;
  hasEvidence: boolean;
  evidencePreviewUrl: string;
  overallStatus: VovOverallStatus;
  overallLabel: string;
}

export interface FetchVovExemptionsResult {
  records: VovExemptionRecord[];
  source: 'supabase' | 'local';
  tableMissing?: boolean;
  error?: string;
}

export interface SaveVovExemptionResult {
  success: boolean;
  record: VovExemptionRecord;
  syncedToSupabase: boolean;
  tableMissing?: boolean;
  error?: string;
}

export interface UploadEvidenceResult {
  success: boolean;
  uploadedToStorage: boolean;
  bucketMissing?: boolean;
  evidenceUrl: string;
  evidencePath: string;
  evidenceName: string;
  evidenceMime: string;
  evidenceSize: number;
  evidenceDataUrl: string;
  warning?: string;
  error?: string;
}

export interface VovImportPreviewRow {
  rowIndex: number;
  studentCode: string;
  fullName: string;
  matchedInMaster: boolean;
  exemptionScope: VovExemptionScope;
  exemptedLevels: VovStandardLevel[];
  reason: string;
  decisionNo: string;
  exemptedDate: string;
  status: VovApprovalStatus;
  evidenceUrl: string;
  note: string;
  warning?: string;
}

interface VovExemptionDbRow {
  id: string;
  student_code: string;
  student_login: string | null;
  full_name: string | null;
  exemption_scope: string | null;
  exempted_levels: string[] | null;
  reason: string | null;
  decision_no: string | null;
  exempted_date: string | null;
  evidence_url: string | null;
  evidence_path: string | null;
  evidence_name: string | null;
  evidence_mime: string | null;
  evidence_size: number | null;
  evidence_data_url: string | null;
  status: string | null;
  note: string | null;
  updated_by_email: string | null;
  is_active: boolean | null;
  created_at: string;
  updated_at: string;
}

export const STANDARD_VOV_LEVELS: VovStandardLevel[] = ['VOV101', 'VOV201', 'VOV301'];

function isMissingTableOrBucketError(error: { code?: string; message?: string; statusCode?: string | number } | null): boolean {
  if (!error) return false;
  const msg = (error.message || '').toLowerCase();
  return (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    msg.includes('schema cache') ||
    msg.includes('does not exist') ||
    msg.includes('bucket not found') ||
    msg.includes('not found')
  );
}

function normalizeLevels(raw: unknown, scope: VovExemptionScope): VovStandardLevel[] {
  if (scope === 'ALL_VOV') return [...STANDARD_VOV_LEVELS];
  const arr = Array.isArray(raw) ? raw : [];
  const valid = new Set<VovStandardLevel>();
  for (const item of arr) {
    const up = String(item || '').trim().toUpperCase();
    if (up === 'VOV101' || up === 'VOV201' || up === 'VOV301') {
      valid.add(up);
    }
  }
  return valid.size > 0 ? Array.from(valid) : [...STANDARD_VOV_LEVELS];
}

function dbRowToRecord(row: VovExemptionDbRow): VovExemptionRecord {
  const scope: VovExemptionScope =
    (row.exemption_scope || '').toUpperCase() === 'PARTIAL' ? 'PARTIAL' : 'ALL_VOV';
  const rawStatus = (row.status || 'Approved').trim();
  const status: VovApprovalStatus =
    rawStatus === 'Pending' || rawStatus === 'Rejected' ? rawStatus : 'Approved';

  return {
    id: row.id,
    studentCode: (row.student_code || '').trim().toUpperCase(),
    studentLogin: (row.student_login || '').trim().toLowerCase(),
    fullName: (row.full_name || '').trim(),
    exemptionScope: scope,
    exemptedLevels: normalizeLevels(row.exempted_levels, scope),
    reason: row.reason || '',
    decisionNo: row.decision_no || '',
    exemptedDate: row.exempted_date || '',
    evidenceUrl: row.evidence_url || '',
    evidencePath: row.evidence_path || '',
    evidenceName: row.evidence_name || '',
    evidenceMime: row.evidence_mime || '',
    evidenceSize: Number(row.evidence_size) || 0,
    evidenceDataUrl: row.evidence_data_url || '',
    status,
    note: row.note || '',
    updatedByEmail: row.updated_by_email || null,
    source: 'supabase',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function getLocalVovExemptions(): VovExemptionRecord[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(VOV_EXEMPTIONS_LOCAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function setLocalVovExemptions(records: VovExemptionRecord[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(VOV_EXEMPTIONS_LOCAL_STORAGE_KEY, JSON.stringify(records));
  } catch (err) {
    console.warn('Cannot write VOV exemptions cache to localStorage:', err);
  }
}

export async function fetchVovExemptions(): Promise<FetchVovExemptionsResult> {
  const localRecords = getLocalVovExemptions();

  if (!isSupabaseConfigured()) {
    return { records: localRecords, source: 'local' };
  }

  try {
    const { data, error } = await supabase
      .from('vov_exemptions')
      .select('*')
      .eq('is_active', true)
      .order('updated_at', { ascending: false });

    if (error) {
      const missing = isMissingTableOrBucketError(error);
      return {
        records: localRecords,
        source: 'local',
        tableMissing: missing,
        error: error.message,
      };
    }

    const records = ((data as VovExemptionDbRow[]) || []).map(dbRowToRecord);
    setLocalVovExemptions(records);
    return { records, source: 'supabase', tableMissing: false };
  } catch (err) {
    return {
      records: localRecords,
      source: 'local',
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Không thể đọc file bằng chứng.'));
    reader.readAsDataURL(file);
  });
}

function sanitizeFileName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 80);
}

/**
 * Uploads evidence image/PDF to Supabase Storage bucket `vov-evidence`.
 * If the bucket is not provisioned yet, falls back to Base64 data URL (<= 1.5MB) so the user doesn't lose work.
 */
export async function uploadVovEvidenceFile(
  studentCode: string,
  file: File
): Promise<UploadEvidenceResult> {
  const cleanCode = (studentCode || 'UNKNOWN').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  const safeName = sanitizeFileName(file.name || 'evidence');
  const storagePath = `${cleanCode}/${Date.now()}_${safeName}`;

  if (isSupabaseConfigured()) {
    try {
      const { error: uploadError } = await supabase.storage
        .from(VOV_EVIDENCE_BUCKET)
        .upload(storagePath, file, {
          cacheControl: '3600',
          upsert: true,
          contentType: file.type || undefined,
        });

      if (!uploadError) {
        const { data: pubData } = supabase.storage
          .from(VOV_EVIDENCE_BUCKET)
          .getPublicUrl(storagePath);
        return {
          success: true,
          uploadedToStorage: true,
          evidenceUrl: pubData?.publicUrl || '',
          evidencePath: storagePath,
          evidenceName: file.name,
          evidenceMime: file.type || 'application/octet-stream',
          evidenceSize: file.size,
          evidenceDataUrl: '',
        };
      }

      const bucketMissing = isMissingTableOrBucketError(uploadError);
      // Fallback to Data URL for files <= 1.5MB so users can still save & preview immediately
      if (file.size <= 1.5 * 1024 * 1024) {
        const dataUrl = await readFileAsDataUrl(file);
        return {
          success: true,
          uploadedToStorage: false,
          bucketMissing,
          evidenceUrl: '',
          evidencePath: '',
          evidenceName: file.name,
          evidenceMime: file.type || 'application/octet-stream',
          evidenceSize: file.size,
          evidenceDataUrl: dataUrl,
          warning: bucketMissing
            ? 'Bucket Storage `vov-evidence` chưa được tạo trên Supabase — tạm lưu bản xem trước trực tiếp (hãy chạy SQL Setup để lưu file Storage chuẩn).'
            : `Upload Storage thất bại (${uploadError.message}) — đã chuyển sang lưu bản xem trước trực tiếp.`,
        };
      }

      return {
        success: false,
        uploadedToStorage: false,
        bucketMissing,
        evidenceUrl: '',
        evidencePath: '',
        evidenceName: file.name,
        evidenceMime: file.type,
        evidenceSize: file.size,
        evidenceDataUrl: '',
        error: `Upload thất bại: ${uploadError.message}. Với file > 1.5MB cần chạy SQL Setup để tạo bucket "${VOV_EVIDENCE_BUCKET}".`,
      };
    } catch (err) {
      return {
        success: false,
        uploadedToStorage: false,
        evidenceUrl: '',
        evidencePath: '',
        evidenceName: file.name,
        evidenceMime: file.type,
        evidenceSize: file.size,
        evidenceDataUrl: '',
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  // Offline / no Supabase configured
  if (file.size <= 1.5 * 1024 * 1024) {
    const dataUrl = await readFileAsDataUrl(file);
    return {
      success: true,
      uploadedToStorage: false,
      evidenceUrl: '',
      evidencePath: '',
      evidenceName: file.name,
      evidenceMime: file.type || 'application/octet-stream',
      evidenceSize: file.size,
      evidenceDataUrl: dataUrl,
      warning: 'Đang chạy ở chế độ Local — file bằng chứng được lưu vào bộ nhớ trình duyệt.',
    };
  }

  return {
    success: false,
    uploadedToStorage: false,
    evidenceUrl: '',
    evidencePath: '',
    evidenceName: file.name,
    evidenceMime: file.type,
    evidenceSize: file.size,
    evidenceDataUrl: '',
    error: 'File > 1.5MB không thể lưu ở chế độ Local.',
  };
}

export async function upsertVovExemption(
  input: UpsertVovExemptionInput
): Promise<SaveVovExemptionResult> {
  const cleanCode = (input.studentCode || '').trim().toUpperCase();
  if (!cleanCode) {
    throw new Error('Mã sinh viên không được để trống.');
  }

  const nowIso = new Date().toISOString();
  const levels = normalizeLevels(input.exemptedLevels, input.exemptionScope);
  const existingLocal = getLocalVovExemptions();
  const prev = existingLocal.find((r) => r.studentCode.toUpperCase() === cleanCode);

  const localRecord: VovExemptionRecord = {
    id: prev?.id || `vov_${Date.now()}`,
    studentCode: cleanCode,
    studentLogin: (input.studentLogin || prev?.studentLogin || '').trim().toLowerCase(),
    fullName: (input.fullName || prev?.fullName || '').trim(),
    exemptionScope: input.exemptionScope,
    exemptedLevels: levels,
    reason: (input.reason || '').trim(),
    decisionNo: (input.decisionNo || '').trim(),
    exemptedDate: (input.exemptedDate || '').trim(),
    evidenceUrl: input.evidenceUrl ?? prev?.evidenceUrl ?? '',
    evidencePath: input.evidencePath ?? prev?.evidencePath ?? '',
    evidenceName: input.evidenceName ?? prev?.evidenceName ?? '',
    evidenceMime: input.evidenceMime ?? prev?.evidenceMime ?? '',
    evidenceSize: input.evidenceSize ?? prev?.evidenceSize ?? 0,
    evidenceDataUrl: input.evidenceDataUrl ?? prev?.evidenceDataUrl ?? '',
    status: input.status || 'Approved',
    note: (input.note || '').trim(),
    updatedByEmail: input.updatedByEmail ?? prev?.updatedByEmail ?? null,
    source: 'local',
    createdAt: prev?.createdAt || nowIso,
    updatedAt: nowIso,
  };

  if (!isSupabaseConfigured()) {
    const updated = [
      localRecord,
      ...existingLocal.filter((r) => r.studentCode.toUpperCase() !== cleanCode),
    ];
    setLocalVovExemptions(updated);
    return { success: true, record: localRecord, syncedToSupabase: false };
  }

  const dbPayload = {
    student_code: cleanCode,
    student_login: localRecord.studentLogin || null,
    full_name: localRecord.fullName || null,
    exemption_scope: localRecord.exemptionScope,
    exempted_levels: localRecord.exemptedLevels,
    reason: localRecord.reason,
    decision_no: localRecord.decisionNo,
    exempted_date: localRecord.exemptedDate || null,
    evidence_url: localRecord.evidenceUrl || null,
    evidence_path: localRecord.evidencePath || null,
    evidence_name: localRecord.evidenceName || null,
    evidence_mime: localRecord.evidenceMime || null,
    evidence_size: localRecord.evidenceSize || 0,
    evidence_data_url: localRecord.evidenceDataUrl || null,
    status: localRecord.status,
    note: localRecord.note,
    updated_by_email: localRecord.updatedByEmail,
    is_active: true,
    updated_at: nowIso,
  };

  try {
    const { data, error } = await supabase
      .from('vov_exemptions')
      .upsert(dbPayload, { onConflict: 'student_code' })
      .select('*')
      .single();

    if (error) {
      const updated = [
        localRecord,
        ...existingLocal.filter((r) => r.studentCode.toUpperCase() !== cleanCode),
      ];
      setLocalVovExemptions(updated);
      return {
        success: false,
        record: localRecord,
        syncedToSupabase: false,
        tableMissing: isMissingTableOrBucketError(error),
        error: error.message,
      };
    }

    const saved = dbRowToRecord(data as VovExemptionDbRow);
    const updated = [
      saved,
      ...existingLocal.filter((r) => r.studentCode.toUpperCase() !== cleanCode),
    ];
    setLocalVovExemptions(updated);
    return { success: true, record: saved, syncedToSupabase: true };
  } catch (err) {
    const updated = [
      localRecord,
      ...existingLocal.filter((r) => r.studentCode.toUpperCase() !== cleanCode),
    ];
    setLocalVovExemptions(updated);
    return {
      success: false,
      record: localRecord,
      syncedToSupabase: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function deleteVovExemption(
  record: Pick<VovExemptionRecord, 'studentCode' | 'evidencePath'>
): Promise<{ success: boolean; syncedToSupabase: boolean; error?: string }> {
  const cleanCode = (record.studentCode || '').trim().toUpperCase();
  const remaining = getLocalVovExemptions().filter(
    (r) => r.studentCode.toUpperCase() !== cleanCode
  );
  setLocalVovExemptions(remaining);

  if (!isSupabaseConfigured()) {
    return { success: true, syncedToSupabase: false };
  }

  try {
    if (record.evidencePath) {
      await supabase.storage.from(VOV_EVIDENCE_BUCKET).remove([record.evidencePath]);
    }
    const { error } = await supabase
      .from('vov_exemptions')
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

export async function bulkUpsertVovExemptions(
  inputs: UpsertVovExemptionInput[]
): Promise<{
  importedCount: number;
  records: VovExemptionRecord[];
  syncedToSupabase: boolean;
  tableMissing?: boolean;
  error?: string;
}> {
  if (inputs.length === 0) {
    return {
      importedCount: 0,
      records: getLocalVovExemptions(),
      syncedToSupabase: false,
    };
  }

  const nowIso = new Date().toISOString();
  const deduped = new Map<string, UpsertVovExemptionInput>();
  for (const item of inputs) {
    const code = (item.studentCode || '').trim().toUpperCase();
    if (!code) continue;
    deduped.set(code, { ...item, studentCode: code });
  }
  const unique = Array.from(deduped.values());

  if (!isSupabaseConfigured()) {
    const existing = getLocalVovExemptions();
    const map = new Map(existing.map((r) => [r.studentCode.toUpperCase(), r]));
    for (const item of unique) {
      const levels = normalizeLevels(item.exemptedLevels, item.exemptionScope);
      const prev = map.get(item.studentCode);
      map.set(item.studentCode, {
        id: prev?.id || `vov_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        studentCode: item.studentCode,
        studentLogin: item.studentLogin || prev?.studentLogin || '',
        fullName: item.fullName || prev?.fullName || '',
        exemptionScope: item.exemptionScope,
        exemptedLevels: levels,
        reason: item.reason || '',
        decisionNo: item.decisionNo || '',
        exemptedDate: item.exemptedDate || '',
        evidenceUrl: item.evidenceUrl || prev?.evidenceUrl || '',
        evidencePath: item.evidencePath || prev?.evidencePath || '',
        evidenceName: item.evidenceName || prev?.evidenceName || '',
        evidenceMime: item.evidenceMime || prev?.evidenceMime || '',
        evidenceSize: item.evidenceSize || prev?.evidenceSize || 0,
        evidenceDataUrl: item.evidenceDataUrl || prev?.evidenceDataUrl || '',
        status: item.status || 'Approved',
        note: item.note || '',
        updatedByEmail: item.updatedByEmail ?? prev?.updatedByEmail ?? null,
        source: 'local',
        createdAt: prev?.createdAt || nowIso,
        updatedAt: nowIso,
      });
    }
    const merged = Array.from(map.values());
    setLocalVovExemptions(merged);
    return { importedCount: unique.length, records: merged, syncedToSupabase: false };
  }

  const payloads = unique.map((item) => {
    const levels = normalizeLevels(item.exemptedLevels, item.exemptionScope);
    return {
      student_code: item.studentCode,
      student_login: item.studentLogin || null,
      full_name: item.fullName || null,
      exemption_scope: item.exemptionScope,
      exempted_levels: levels,
      reason: item.reason || '',
      decision_no: item.decisionNo || '',
      exempted_date: item.exemptedDate || null,
      evidence_url: item.evidenceUrl || null,
      status: item.status || 'Approved',
      note: item.note || '',
      updated_by_email: item.updatedByEmail || null,
      is_active: true,
      updated_at: nowIso,
    };
  });

  try {
    const { data, error } = await supabase
      .from('vov_exemptions')
      .upsert(payloads, { onConflict: 'student_code' })
      .select('*');

    if (error) {
      return {
        importedCount: 0,
        records: getLocalVovExemptions(),
        syncedToSupabase: false,
        tableMissing: isMissingTableOrBucketError(error),
        error: error.message,
      };
    }

    const refreshed = await fetchVovExemptions();
    return {
      importedCount: data?.length ?? unique.length,
      records: refreshed.records,
      syncedToSupabase: true,
    };
  } catch (err) {
    return {
      importedCount: 0,
      records: getLocalVovExemptions(),
      syncedToSupabase: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

// ==================== DOMAIN EVALUATION ====================

export function isVovTranscriptCourse(code?: string, name?: string): boolean {
  const c = (code || '').trim().toUpperCase();
  const n = (name || '').trim().toUpperCase();
  return c.startsWith('VOV') || n.includes('VOVINAM') || /\bVOV\b/.test(n);
}

export function isVovExemptionRecordEntry(ex: ExemptionEntry): boolean {
  const code = (ex.subject_code || '').trim().toUpperCase();
  const name = (ex.subject_name || '').trim().toUpperCase();
  const note = (ex.note || '').trim().toUpperCase();
  return (
    code.startsWith('VOV') ||
    name.includes('VOVINAM') ||
    /\bVOV\b/.test(name) ||
    note.includes('VOVINAM') ||
    note.includes('MIỄN VÕ') ||
    note.includes('MIEN VO')
  );
}

function tokenToVovCode(token: string): VovLevelCode | null {
  const t = token.trim().toUpperCase();
  if (t === '101' || t === '1' || t === '01' || t === 'I') return 'VOV101';
  if (t === '102') return 'VOV102';
  if (t === '201' || t === '2' || t === '02' || t === 'II') return 'VOV201';
  if (t === '301' || t === '3' || t === '03' || t === 'III') return 'VOV301';
  if (t === '401' || t === '4' || t === '04' || t === 'IV') return 'VOV401';
  return null;
}

export function extractVovCodesFromText(text?: string): VovLevelCode[] {
  const raw = (text || '').trim().toUpperCase();
  if (!raw) return [];
  const found = new Set<VovLevelCode>();

  // 1. Phrase lists like "VOV101", "VOV2 3", "VOV 2, 3", "VOV2 & 3", "VOVINAM 1-2", "LEVEL 2, 3"
  const listRegex =
    /\b(?:VOVINAM|VOV(?![A-Z])|VÕ|VO(?![A-Z])|LEVEL)[\s\-_:]*((?:(?:101|102|201|301|401|0?[1-4]|IV|III|II|I)\b(?:\s*(?:,|\/|&|\+|AND|VÀ|\-|\s)\s*(?=(?:101|102|201|301|401|0?[1-4]|IV|III|II|I)\b))?)+)/g;
  for (const m of raw.matchAll(listRegex)) {
    const seq = m[1] || '';
    const itemMatches = seq.matchAll(
      /(?:^|[^A-Z0-9])(101|102|201|301|401|0?[1-4]|IV|III|II|I)\b/g
    );
    for (const item of itemMatches) {
      const tok = item[1];
      if (!tok) continue;
      const code = tokenToVovCode(tok);
      if (code) found.add(code);
    }
  }

  // 2. Fallback single-token patterns (handles cases like VOV101_OLD or VOV2A)
  const codeMatches = raw.matchAll(/\bVOV[\s\-_]*(101|102|201|301|401)\b/g);
  for (const m of codeMatches) {
    found.add(`VOV${m[1]}` as VovLevelCode);
  }

  const shortMatches = raw.matchAll(/\bVOV[\s\-_]*0?([1-4])\b/g);
  for (const m of shortMatches) {
    const code = tokenToVovCode(m[1]);
    if (code) found.add(code);
  }

  // Vietnamese / English level names e.g. Vovinam 1, Vovinam I, Võ 2, Level 3
  if (/\b(?:VOVINAM|VO|VÕ|LEVEL)\s*(?:1|I)\b/.test(raw)) found.add('VOV101');
  if (/\b(?:VOVINAM|VO|VÕ|LEVEL)\s*(?:2|II)\b/.test(raw)) found.add('VOV201');
  if (/\b(?:VOVINAM|VO|VÕ|LEVEL)\s*(?:3|III)\b/.test(raw)) found.add('VOV301');
  if (/\b(?:VOVINAM|VO|VÕ|LEVEL)\s*(?:4|IV)\b/.test(raw)) found.add('VOV401');

  return Array.from(found);
}

export function normalizeVovCode(rawCode?: string, rawName?: string): VovLevelCode | null {
  const fromCode = extractVovCodesFromText(rawCode);
  if (fromCode.length === 1) return fromCode[0];
  if (fromCode.length > 1) return fromCode[0];

  const fromName = extractVovCodesFromText(rawName);
  if (fromName.length >= 1) return fromName[0];

  return null;
}

export interface VovExemptionCoverage {
  isFullVovExempt: boolean;
  exemptedVovCodes: Set<VovLevelCode>;
  exemptionByCode: Map<VovLevelCode, ExemptionEntry>;
  genericExemption: ExemptionEntry | null;
  vovExemptionEntries: ExemptionEntry[];
}

export function extractVovExemptionCoverage(
  exemptions: ExemptionEntry[] = [],
  transcriptExemptUnits?: Set<string>
): VovExemptionCoverage {
  const exemptedVovCodes = new Set<VovLevelCode>();
  const exemptionByCode = new Map<VovLevelCode, ExemptionEntry>();
  const vovExemptionEntries: ExemptionEntry[] = [];
  let genericExemption: ExemptionEntry | null = null;
  let hasGenericFull = false;

  if (transcriptExemptUnits) {
    for (const u of transcriptExemptUnits) {
      if (!isVovTranscriptCourse(u)) continue;
      const codes = extractVovCodesFromText(u);
      if (codes.length > 0) {
        codes.forEach((c) => exemptedVovCodes.add(c));
      } else {
        hasGenericFull = true;
      }
    }
  }

  for (const ex of exemptions) {
    if (!isVovExemptionRecordEntry(ex)) continue;
    vovExemptionEntries.push(ex);

    const codeHits = extractVovCodesFromText(ex.subject_code);
    const nameHits = extractVovCodesFromText(ex.subject_name);
    const noteHits = extractVovCodesFromText(ex.note);
    const specificCodes = Array.from(new Set([...codeHits, ...nameHits, ...noteHits]));

    const noteUpper = (ex.note || '').toUpperCase();
    const explicitlyFullNote =
      noteUpper.includes('TOÀN BỘ') ||
      noteUpper.includes('TOAN BO') ||
      noteUpper.includes('CẢ 3') ||
      noteUpper.includes('ALL VOV');

    if (explicitlyFullNote) {
      hasGenericFull = true;
      if (!genericExemption) genericExemption = ex;
    }

    if (specificCodes.length > 0) {
      for (const c of specificCodes) {
        exemptedVovCodes.add(c);
        if (!exemptionByCode.has(c)) {
          exemptionByCode.set(c, ex);
        }
      }
    } else {
      hasGenericFull = true;
      if (!genericExemption) genericExemption = ex;
    }
  }

  const hasAll3Standard =
    exemptedVovCodes.has('VOV101') &&
    exemptedVovCodes.has('VOV201') &&
    exemptedVovCodes.has('VOV301');
  const hasAll3Legacy234 =
    exemptedVovCodes.has('VOV201') &&
    exemptedVovCodes.has('VOV301') &&
    exemptedVovCodes.has('VOV401');
  const hasAll3Legacy102 =
    exemptedVovCodes.has('VOV102') &&
    exemptedVovCodes.has('VOV201') &&
    exemptedVovCodes.has('VOV301');

  const isFullVovExempt =
    hasGenericFull || hasAll3Standard || hasAll3Legacy234 || hasAll3Legacy102;

  return {
    isFullVovExempt,
    exemptedVovCodes,
    exemptionByCode,
    genericExemption,
    vovExemptionEntries,
  };
}

const ALL_VOV_CODES: VovLevelCode[] = ['VOV101', 'VOV201', 'VOV301', 'VOV102', 'VOV401'];

function classifyTranscriptStatus(rawStatus?: string): VovUnitStatus {
  const s = (rawStatus || '')
    .trim()
    .toLowerCase()
    .replace(/[-_]/g, ' ')
    .replace(/\s+/g, ' ');
  if (s === 'exemption' || s === 'exempt' || s === 'exempted' || s.startsWith('exempt')) {
    return 'Exempt';
  }
  if (s === 'pass' || s === 'passed' || s === 'transfer') return 'Pass';
  if (s === 'studying' || s === 'enrolled' || s === 'in progress') return 'Studying';
  if (s === 'fail' || s === 'failed') return 'Fail';
  return 'NotStarted';
}

const STATUS_PRIORITY: Record<VovUnitStatus, number> = {
  Exempt: 5,
  Pass: 4,
  Studying: 3,
  Fail: 2,
  NotStarted: 1,
};

function isTargetStudentStatus(status?: string): boolean {
  const s = (status || '').trim().toLowerCase();
  return (
    s.includes('intake course') ||
    s.includes('defer') ||
    s.includes('waiting for b2') ||
    s.includes('waiting for conditions') ||
    s.includes('waiting for graduation')
  );
}

export const VOV_ELIGIBLE_STUDENT_STATUSES = [
  'SUT Completed and Waiting for graduation',
  'INTAKE COURSE',
  'DEFER',
  'Waiting for B2',
  'Intake Pre.Uni (GC)',
] as const;

export function matchesVovStudentStatusOption(
  studentStatus: string | null | undefined,
  targetOption: string
): boolean {
  const raw = (studentStatus || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const target = targetOption.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!raw || !target) return false;
  if (target === 'sut completed and waiting for graduation') {
    return (
      raw === 'sut completed and waiting for graduation' ||
      raw === 'waiting for conditions' ||
      raw === 'waiting for graduation'
    );
  }
  if (target === 'intake pre.uni (gc)') {
    return (
      raw === 'intake pre.uni (gc)' ||
      raw === 'intake pre.uni(gc)' ||
      raw === 'intake pre uni (gc)'
    );
  }
  return raw === target;
}

const MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export function formatVovIntakeDisplay(
  intakeCourse?: string | null,
  intake?: string | null
): string {
  const raw = (intakeCourse || intake || '').trim();
  if (!raw) return '—';

  const formatted = formatSemester(raw);
  if (formatted !== raw) return formatted;

  const isoMatch = raw.match(/^(\d{4})[-/](\d{1,2})(?:[-/]\d{1,2})?$/);
  if (isoMatch) {
    const year2 = isoMatch[1].slice(2);
    const monthNum = parseInt(isoMatch[2], 10);
    if (monthNum >= 1 && monthNum <= 12) {
      return `${MONTH_NAMES[monthNum - 1]}-${year2}`;
    }
  }

  const mmmMatch = raw.match(
    /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\s\-_/]*(\d{2,4})$/i
  );
  if (mmmMatch) {
    const mon =
      mmmMatch[1].slice(0, 1).toUpperCase() + mmmMatch[1].slice(1, 3).toLowerCase();
    const y2 = mmmMatch[2].length === 4 ? mmmMatch[2].slice(2) : mmmMatch[2];
    return `${mon}-${y2}`;
  }

  const yrMmmMatch = raw.match(
    /^(\d{2,4})[\s\-_/]*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*$/i
  );
  if (yrMmmMatch) {
    const y2 = yrMmmMatch[1].length === 4 ? yrMmmMatch[1].slice(2) : yrMmmMatch[1];
    const mon =
      yrMmmMatch[2].slice(0, 1).toUpperCase() + yrMmmMatch[2].slice(1, 3).toLowerCase();
    return `${mon}-${y2}`;
  }

  return formatted || '—';
}

export function isVovEligibleStudentStatus(status?: string | null): boolean {
  const s = (status || '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!s) return false;
  return (
    s === 'sut completed and waiting for graduation' ||
    s === 'waiting for conditions' ||
    s === 'waiting for graduation' ||
    s === 'intake course' ||
    s === 'defer' ||
    s === 'waiting for b2' ||
    s === 'intake pre.uni (gc)' ||
    s === 'intake pre.uni(gc)' ||
    s === 'intake pre uni (gc)'
  );
}

/**
 * Computes full VOV status matrix for eligible students in the dataset
 * (only ['SUT Completed and Waiting for graduation', 'INTAKE COURSE', 'DEFER', 'Waiting for B2', 'Intake Pre.Uni (GC)']).
 */
export function buildStudentVovSummaries(
  dataset: DatasetState,
  dbRecords: VovExemptionRecord[]
): StudentVovSummary[] {
  const dbMapByCode = new Map<string, VovExemptionRecord>();
  const dbMapByLogin = new Map<string, VovExemptionRecord>();
  for (const r of dbRecords) {
    if (r.studentCode) dbMapByCode.set(r.studentCode.toUpperCase(), r);
    if (r.studentLogin) dbMapByLogin.set(r.studentLogin.toLowerCase(), r);
  }

  return dataset.students
    .filter((student) => isVovEligibleStudentStatus(student.status))
    .map((student) => {
    const codeKey = (student.student_code || '').trim().toUpperCase();
    const loginKey = (student.student_login || '').trim().toLowerCase();

    const transcripts: TranscriptEntry[] =
      dataset.transcriptsByStudent.get(codeKey) ||
      (loginKey ? dataset.transcriptsByStudent.get(loginKey) : undefined) ||
      [];

    const exemptions: ExemptionEntry[] =
      dataset.exemptionsByStudent.get(codeKey) ||
      (loginKey ? dataset.exemptionsByStudent.get(loginKey) : undefined) ||
      [];

    const dbRecord =
      dbMapByCode.get(codeKey) ||
      (loginKey ? dbMapByLogin.get(loginKey) : undefined) ||
      null;

    const levelStatuses: Record<VovLevelCode, StudentVovLevelDetail> = {
      VOV101: { code: 'VOV101', status: 'NotStarted' },
      VOV201: { code: 'VOV201', status: 'NotStarted' },
      VOV301: { code: 'VOV301', status: 'NotStarted' },
      VOV102: { code: 'VOV102', status: 'NotStarted' },
      VOV401: { code: 'VOV401', status: 'NotStarted' },
    };

    const setIfHigher = (code: VovLevelCode, next: StudentVovLevelDetail) => {
      const curr = levelStatuses[code];
      if (STATUS_PRIORITY[next.status] >= STATUS_PRIORITY[curr.status]) {
        levelStatuses[code] = next;
      }
    };

    let hasTranscriptExemption = false;

    // 1. Parse transcript VOV entries
    for (const t of transcripts) {
      if (!isVovTranscriptCourse(t.unit_code, t.unit_name)) continue;
      const vovCode = normalizeVovCode(t.unit_code, t.unit_name);
      if (!vovCode) continue;
      const st = classifyTranscriptStatus(t.status);
      if (st === 'NotStarted') continue;
      if (st === 'Exempt') hasTranscriptExemption = true;
      setIfHigher(vovCode, {
        code: vovCode,
        status: st,
        semester: t.subject_semester ? formatSemester(t.subject_semester) : '',
        mark: t.mark || '',
        sourceLabel: 'Transcript',
      });
    }

    // 2. Layer official `exemption` sheet records (using shared Course Planning rules)
    const officialExemptionNotes: string[] = [];
    const coverage = extractVovExemptionCoverage(exemptions);
    const hasOfficialFullExemption = coverage.isFullVovExempt;
    const hasOfficialAnyExemption = coverage.vovExemptionEntries.length > 0;

    for (const ex of coverage.vovExemptionEntries) {
      const noteParts = [ex.subject_code, ex.subject_name, ex.note].filter(Boolean);
      if (noteParts.length > 0) {
        officialExemptionNotes.push(noteParts.join(' — '));
      }
    }

    for (const code of coverage.exemptedVovCodes) {
      const ex = coverage.exemptionByCode.get(code);
      const rawExSem = ex ? [ex.semester, ex.year].filter(Boolean).join(' ') : '';
      setIfHigher(code, {
        code,
        status: 'Exempt',
        semester: rawExSem ? formatSemester(rawExSem) : '',
        sourceLabel: 'Exemption Sheet',
      });
    }

    if (coverage.isFullVovExempt) {
      for (const stdCode of STANDARD_VOV_LEVELS) {
        if (levelStatuses[stdCode].status !== 'Pass') {
          const rawGenericSem = coverage.genericExemption
            ? [coverage.genericExemption.semester, coverage.genericExemption.year]
                .filter(Boolean)
                .join(' ')
            : '';
          setIfHigher(stdCode, {
            code: stdCode,
            status: 'Exempt',
            semester: rawGenericSem ? formatSemester(rawGenericSem) : '',
            sourceLabel: 'Exemption Sheet',
          });
        }
      }
    }

    // 3. Layer managed `public.vov_exemptions` DB record (when Approved)
    let hasDbApprovedExemption = false;
    let hasDbFullExemption = false;
    if (dbRecord && dbRecord.status === 'Approved') {
      hasDbApprovedExemption = true;
      if (dbRecord.exemptionScope === 'ALL_VOV') {
        hasDbFullExemption = true;
        for (const stdCode of STANDARD_VOV_LEVELS) {
          setIfHigher(stdCode, {
            code: stdCode,
            status: 'Exempt',
            semester: dbRecord.exemptedDate || '',
            sourceLabel: 'VOV DB',
          });
        }
      } else {
        for (const lvl of dbRecord.exemptedLevels) {
          setIfHigher(lvl, {
            code: lvl,
            status: 'Exempt',
            semester: dbRecord.exemptedDate || '',
            sourceLabel: 'VOV DB',
          });
        }
      }
    }

    // 4. Determine student's track (1-2-3 standard vs legacy 2-3-4 or 102-201-301)
    const has101 = levelStatuses.VOV101.status !== 'NotStarted';
    const has102 = levelStatuses.VOV102.status !== 'NotStarted';
    const has401 = levelStatuses.VOV401.status !== 'NotStarted';

    let trackLevels: VovLevelCode[] = ['VOV101', 'VOV201', 'VOV301'];
    let trackLabel = 'VOV 1-2-3';
    if (has401 && !has101) {
      trackLevels = ['VOV201', 'VOV301', 'VOV401'];
      trackLabel = 'Legacy 2-3-4';
    } else if (has102 && !has101) {
      trackLevels = ['VOV102', 'VOV201', 'VOV301'];
      trackLabel = 'Legacy 102-201-301';
    }

    const completedLevels: VovLevelCode[] = [];
    const exemptedLevels: VovLevelCode[] = [];
    const studyingLevels: VovLevelCode[] = [];
    const failedLevels: VovLevelCode[] = [];
    const remainingLevels: VovLevelCode[] = [];

    for (const code of ALL_VOV_CODES) {
      const st = levelStatuses[code].status;
      if (st === 'Pass') completedLevels.push(code);
      else if (st === 'Exempt') exemptedLevels.push(code);
      else if (st === 'Studying') studyingLevels.push(code);
      else if (st === 'Fail') failedLevels.push(code);
    }

    for (const code of trackLevels) {
      const st = levelStatuses[code].status;
      if (st === 'NotStarted' || st === 'Fail') {
        remainingLevels.push(code);
      }
    }

    const trackSatisfiedCount = trackLevels.filter((code) => {
      const st = levelStatuses[code].status;
      return st === 'Pass' || st === 'Exempt';
    }).length;

    const allSatisfiedUnique = new Set([...completedLevels, ...exemptedLevels]).size;
    const completedOrExemptedCount = Math.max(trackSatisfiedCount, Math.min(3, allSatisfiedUnique));

    const exemptionSources: ('OFFICIAL_SHEET' | 'TRANSCRIPT' | 'VOV_DB')[] = [];
    if (hasOfficialAnyExemption) exemptionSources.push('OFFICIAL_SHEET');
    if (hasTranscriptExemption) exemptionSources.push('TRANSCRIPT');
    if (hasDbApprovedExemption) exemptionSources.push('VOV_DB');

    const isExempted = exemptionSources.length > 0 || exemptedLevels.length > 0;
    const allTrackLevelsExempt = trackLevels.every(
      (code) => levelStatuses[code].status === 'Exempt'
    );
    const isFullExempted =
      hasOfficialFullExemption || hasDbFullExemption || allTrackLevelsExempt;

    let overallStatus: VovOverallStatus = 'NOT_STARTED';
    let overallLabel = 'Chưa hoàn thành';
    const exemptCount = Math.min(3, exemptedLevels.length);

    if (isFullExempted) {
      overallStatus = 'EXEMPTED_FULL';
      overallLabel = 'Miễn toàn bộ';
    } else if (completedOrExemptedCount >= 3) {
      overallStatus = 'COMPLETED';
      overallLabel =
        exemptCount > 0
          ? `Miễn ${exemptCount}/3 · Hoàn thành 3/3`
          : 'Hoàn thành 3/3';
    } else if (isExempted) {
      overallStatus = 'EXEMPTED_PARTIAL';
      overallLabel = exemptCount > 0 ? `Miễn ${exemptCount}/3` : 'Miễn giảm VOV';
    } else if (studyingLevels.length > 0) {
      overallStatus = 'STUDYING';
      overallLabel = `Đang học (${completedOrExemptedCount}/3)`;
    } else if (failedLevels.length > 0) {
      overallStatus = 'HAS_FAIL';
      overallLabel = 'Có môn Fail';
    } else if (completedLevels.length > 0) {
      overallStatus = 'NOT_STARTED';
      overallLabel = `Còn thiếu (${completedOrExemptedCount}/3)`;
    } else {
      overallStatus = 'NOT_STARTED';
      overallLabel = 'Chưa học VOV';
    }

    const evidencePreviewUrl = dbRecord?.evidenceUrl || dbRecord?.evidenceDataUrl || '';
    const hasEvidence = Boolean(evidencePreviewUrl);

    return {
      student,
      studentCode: codeKey,
      studentLogin: student.student_login || '',
      fullName: student.full_name || '',
      majorDisplay: student.major_intake || student.course_intake || '—',
      intakeDisplay: formatVovIntakeDisplay(student.intake_course, student.intake),
      studentStatus: student.status || '—',
      isTargetStudent: isTargetStudentStatus(student.status),
      trackLabel,
      trackLevels,
      levelStatuses,
      completedLevels,
      exemptedLevels,
      studyingLevels,
      failedLevels,
      remainingLevels,
      completedOrExemptedCount,
      requiredCount: 3,
      isExempted,
      isFullExempted,
      exemptionSources,
      officialExemptionNotes,
      dbRecord,
      hasEvidence,
      evidencePreviewUrl,
      overallStatus,
      overallLabel,
    };
  });
}

// ==================== EXPORT & IMPORT ====================

function statusLabelVi(st: VovUnitStatus): string {
  switch (st) {
    case 'Pass':
      return 'Pass';
    case 'Exempt':
      return 'Miễn';
    case 'Studying':
      return 'Đang học';
    case 'Fail':
      return 'Fail';
    default:
      return 'Chưa học';
  }
}

export function exportVovManagementExcel(
  summaries: StudentVovSummary[],
  dbRecords: VovExemptionRecord[],
  filterNote?: string
): void {
  const wb = XLSX.utils.book_new();

  // Sheet 1: Full Student VOV Tracking
  const headers = [
    'STT',
    'Mã SV',
    'Login',
    'Họ và tên',
    'Ngành',
    'Intake',
    'Trạng thái SV',
    'Lộ trình VOV',
    'VOV101',
    'VOV201',
    'VOV301',
    'Legacy (VOV102/VOV401)',
    'Đã hoàn thành/Miễn',
    'Còn thiếu',
    'Tình trạng tổng',
    'Miễn giảm (Exempted)',
    'Số QĐ miễn',
    'Lý do miễn giảm',
    'Link bằng chứng',
    'Ghi chú',
  ];

  const rows = summaries.map((s, idx) => {
    const legacyNotes: string[] = [];
    if (s.levelStatuses.VOV102.status !== 'NotStarted') {
      legacyNotes.push(`VOV102: ${statusLabelVi(s.levelStatuses.VOV102.status)}`);
    }
    if (s.levelStatuses.VOV401.status !== 'NotStarted') {
      legacyNotes.push(`VOV401: ${statusLabelVi(s.levelStatuses.VOV401.status)}`);
    }

    const exemptionLabel = s.isExempted
      ? s.isFullExempted
        ? 'Miễn toàn bộ'
        : `Miễn: ${s.exemptedLevels.join(', ') || 'Có'}`
      : 'Không';

    const reasonText =
      s.dbRecord?.reason ||
      (s.officialExemptionNotes.length > 0 ? s.officialExemptionNotes.join('; ') : '');

    return [
      idx + 1,
      s.studentCode,
      s.studentLogin,
      s.fullName,
      s.majorDisplay,
      s.intakeDisplay,
      getStatusLabel(s.studentStatus),
      s.trackLabel,
      statusLabelVi(s.levelStatuses.VOV101.status),
      statusLabelVi(s.levelStatuses.VOV201.status),
      statusLabelVi(s.levelStatuses.VOV301.status),
      legacyNotes.join('; ') || '—',
      `${s.completedOrExemptedCount}/3`,
      s.isFullExempted || s.completedOrExemptedCount >= 3
        ? '—'
        : s.remainingLevels.join(', ') || '—',
      s.overallLabel,
      exemptionLabel,
      s.dbRecord?.decisionNo || '',
      reasonText,
      s.dbRecord?.evidenceUrl || (s.dbRecord?.evidenceDataUrl ? '[Inline File Attached]' : ''),
      s.dbRecord?.note || '',
    ];
  });

  const wsTracking = XLSX.utils.aoa_to_sheet([
    ['BÁO CÁO QUẢN LÝ VOVINAM (VOV MANAGEMENT) — GVBM: ThS. Nguyễn Minh Ký'],
    [
      `Tổng số SV: ${summaries.length} · Xuất lúc: ${new Date().toLocaleString('vi-VN')}${
        filterNote ? ` · Bộ lọc: ${filterNote}` : ''
      }`,
    ],
    [],
    headers,
    ...rows,
  ]);

  wsTracking['!cols'] = [
    { wch: 6 },
    { wch: 13 },
    { wch: 20 },
    { wch: 24 },
    { wch: 24 },
    { wch: 13 },
    { wch: 22 },
    { wch: 15 },
    { wch: 12 },
    { wch: 12 },
    { wch: 12 },
    { wch: 22 },
    { wch: 16 },
    { wch: 20 },
    { wch: 20 },
    { wch: 18 },
    { wch: 16 },
    { wch: 30 },
    { wch: 36 },
    { wch: 28 },
  ];
  XLSX.utils.book_append_sheet(wb, wsTracking, 'VOV_Tracking');

  // Sheet 2: Managed Exemptions DB Backup (import-compatible)
  const dbHeaders = [
    'student_code',
    'student_login',
    'full_name',
    'exemption_scope',
    'exempted_levels',
    'reason',
    'decision_no',
    'exempted_date',
    'status',
    'evidence_url',
    'note',
    'updated_at',
  ];
  const dbRows = dbRecords.map((r) => [
    r.studentCode,
    r.studentLogin,
    r.fullName,
    r.exemptionScope,
    r.exemptedLevels.join(', '),
    r.reason,
    r.decisionNo,
    r.exemptedDate,
    r.status,
    r.evidenceUrl,
    r.note,
    r.updatedAt,
  ]);
  const wsDb = XLSX.utils.aoa_to_sheet([dbHeaders, ...dbRows]);
  wsDb['!cols'] = [
    { wch: 14 },
    { wch: 20 },
    { wch: 24 },
    { wch: 16 },
    { wch: 22 },
    { wch: 30 },
    { wch: 18 },
    { wch: 14 },
    { wch: 12 },
    { wch: 40 },
    { wch: 28 },
    { wch: 22 },
  ];
  XLSX.utils.book_append_sheet(wb, wsDb, 'VOV_Exemptions_DB');

  XLSX.writeFile(wb, `VOV_Management_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function downloadVovImportTemplate(): void {
  const wb = XLSX.utils.book_new();
  const headers = [
    'student_code',
    'full_name',
    'exemption_scope',
    'exempted_levels',
    'reason',
    'decision_no',
    'exempted_date',
    'status',
    'evidence_url',
    'note',
  ];
  const sampleRows = [
    [
      'SWD00139',
      'Nguyen Van A',
      'ALL_VOV',
      'VOV101, VOV201, VOV301',
      'Chứng nhận sức khỏe không đủ điều kiện học Vovinam',
      'QD-123/SWN',
      '2026-09-15',
      'Approved',
      '',
      'ThS. Nguyễn Minh Ký xác nhận',
    ],
    [
      'SWH03736',
      'Tran Thi B',
      'PARTIAL',
      'VOV101, VOV201',
      'Đã có chứng chỉ tương đương VOV1-2',
      'QD-124/SWN',
      '2026-09-20',
      'Approved',
      '',
      'Cần học tiếp VOV301',
    ],
  ];
  const ws = XLSX.utils.aoa_to_sheet([headers, ...sampleRows]);
  ws['!cols'] = [
    { wch: 14 },
    { wch: 22 },
    { wch: 16 },
    { wch: 24 },
    { wch: 40 },
    { wch: 16 },
    { wch: 14 },
    { wch: 12 },
    { wch: 32 },
    { wch: 28 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'VOV_Import_Template');

  const guideRows = [
    ['HƯỚNG DẪN IMPORT DANH SÁCH MIỄN GIẢM VOV'],
    ['Cột', 'Mô tả & Giá trị hợp lệ'],
    ['student_code', 'Bắt buộc. Mã sinh viên VN (VD: SWD00139, SWH03736).'],
    ['full_name', 'Tùy chọn. Tự động điền từ danh sách sinh viên nếu để trống.'],
    ['exemption_scope', 'ALL_VOV (miễn toàn bộ 3 cấp độ) hoặc PARTIAL (miễn từng cấp độ).'],
    ['exempted_levels', 'Danh sách cấp độ miễn, phân tách bởi dấu phẩy: VOV101, VOV201, VOV301.'],
    ['reason', 'Lý do miễn giảm (chấn thương, bệnh lý, chứng chỉ tương đương...).'],
    ['decision_no', 'Số quyết định / công văn miễn võ.'],
    ['exempted_date', 'Ngày hiệu lực (YYYY-MM-DD).'],
    ['status', 'Approved | Pending | Rejected (mặc định Approved).'],
    ['evidence_url', 'Link file bằng chứng (nếu có sẵn URL, hoặc upload file trực tiếp trên giao diện app).'],
    ['note', 'Ghi chú bổ sung của GVBM.'],
  ];
  const wsGuide = XLSX.utils.aoa_to_sheet(guideRows);
  wsGuide['!cols'] = [{ wch: 20 }, { wch: 70 }];
  XLSX.utils.book_append_sheet(wb, wsGuide, 'Huong_Dan');

  XLSX.writeFile(wb, 'VOV_Exemption_Import_Template.xlsx');
}

function normalizeHeaderKey(key: string): string {
  return key
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
}

function getField(row: Record<string, unknown>, candidates: string[]): string {
  const normalizedMap = new Map<string, unknown>();
  for (const [k, v] of Object.entries(row)) {
    normalizedMap.set(normalizeHeaderKey(k), v);
  }
  for (const cand of candidates) {
    const val = normalizedMap.get(cand);
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      return String(val).trim();
    }
  }
  return '';
}

function parseExcelDate(raw: string): string {
  if (!raw) return '';
  // Handle Excel serial number
  if (/^\d{5}$/.test(raw)) {
    const serial = Number(raw);
    const utcDays = Math.floor(serial - 25569);
    const d = new Date(utcDays * 86400 * 1000);
    if (!isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  }
  // YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  // DD/MM/YYYY
  const dmy = raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  return '';
}

export async function parseVovImportFile(
  file: File,
  studentMap: Map<string, Student>
): Promise<VovImportPreviewRow[]> {
  const lower = file.name.toLowerCase();
  let rawObjects: Record<string, unknown>[] = [];

  if (lower.endsWith('.csv')) {
    const text = await file.text();
    const parsed = Papa.parse<Record<string, unknown>>(text, {
      header: true,
      skipEmptyLines: true,
    });
    rawObjects = parsed.data || [];
  } else {
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: 'array' });
    const preferredSheet =
      wb.SheetNames.find((n) => n.toLowerCase().includes('exempt')) ||
      wb.SheetNames.find((n) => n.toLowerCase().includes('import')) ||
      wb.SheetNames[0];
    if (!preferredSheet) return [];
    rawObjects = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[preferredSheet], {
      defval: '',
    });
  }

  const results: VovImportPreviewRow[] = [];
  rawObjects.forEach((row, idx) => {
    const code = getField(row, ['student_code', 'ma_sv', 'std_id_vn', 'code', 'masv']).toUpperCase();
    if (!code || code === 'STUDENT_CODE' || code === 'MA_SV') return;

    const master = studentMap.get(code);
    const fullName =
      getField(row, ['full_name', 'ho_va_ten', 'ho_ten', 'name', 'student_name']) ||
      master?.full_name ||
      '';

    const rawScope = getField(row, ['exemption_scope', 'pham_vi', 'scope']).toUpperCase();
    const rawLevels = getField(row, ['exempted_levels', 'levels', 'cap_do_mien', 'mon_mien']);

    const extractedSet = new Set<VovStandardLevel>();
    const upperLvl = rawLevels.toUpperCase();
    if (upperLvl.includes('101')) extractedSet.add('VOV101');
    if (upperLvl.includes('201')) extractedSet.add('VOV201');
    if (upperLvl.includes('301')) extractedSet.add('VOV301');
    for (const c of extractVovCodesFromText(rawLevels)) {
      if (c === 'VOV101' || c === 'VOV201' || c === 'VOV301') {
        extractedSet.add(c);
      }
    }
    const extractedLevels = Array.from(extractedSet);

    const scope: VovExemptionScope =
      rawScope === 'PARTIAL' || (extractedLevels.length > 0 && extractedLevels.length < 3 && rawScope !== 'ALL_VOV')
        ? 'PARTIAL'
        : 'ALL_VOV';

    const exemptedLevels: VovStandardLevel[] =
      scope === 'ALL_VOV'
        ? [...STANDARD_VOV_LEVELS]
        : extractedLevels.length > 0
        ? extractedLevels
        : [...STANDARD_VOV_LEVELS];

    const rawStatus = getField(row, ['status', 'trang_thai']);
    const status: VovApprovalStatus =
      rawStatus.toLowerCase() === 'pending'
        ? 'Pending'
        : rawStatus.toLowerCase() === 'rejected'
        ? 'Rejected'
        : 'Approved';

    const reason = getField(row, ['reason', 'ly_do', 'ly_do_mien', 'ly_do_mien_giam']);
    const decisionNo = getField(row, ['decision_no', 'so_qd', 'so_quyet_dinh', 'qd']);
    const exemptedDate = parseExcelDate(getField(row, ['exempted_date', 'ngay_mien', 'date']));
    const evidenceUrl = getField(row, ['evidence_url', 'link_bang_chung', 'bang_chung', 'url']);
    const note = getField(row, ['note', 'ghi_chu']);

    let warning: string | undefined;
    if (!master) {
      warning = 'Mã SV chưa có trong danh sách std_stt hiện tại';
    }

    results.push({
      rowIndex: idx + 2,
      studentCode: code,
      fullName,
      matchedInMaster: Boolean(master),
      exemptionScope: scope,
      exemptedLevels,
      reason,
      decisionNo,
      exemptedDate,
      status,
      evidenceUrl,
      note,
      warning,
    });
  });

  return results;
}

// ==================== SQL MIGRATION TEMPLATE ====================

export const VOV_MANAGEMENT_SQL = `-- ============================================================================
-- VOV MANAGEMENT — TẠO BẢNG QUẢN LÝ MIỄN GIẢM & STORAGE LƯU BẰNG CHỨNG MIỄN VÕ
-- GVBM quản lý: ThS. Nguyễn Minh Ký
-- Chạy script này trong Supabase Dashboard -> SQL Editor -> New Query -> Run
-- ============================================================================

-- 1. Tạo bảng lưu hồ sơ miễn giảm & bằng chứng Vovinam
CREATE TABLE IF NOT EXISTS public.vov_exemptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_code TEXT UNIQUE NOT NULL,
    student_login TEXT,
    full_name TEXT,
    exemption_scope TEXT NOT NULL DEFAULT 'ALL_VOV' CHECK (exemption_scope IN ('ALL_VOV', 'PARTIAL')),
    exempted_levels TEXT[] NOT NULL DEFAULT ARRAY['VOV101', 'VOV201', 'VOV301']::TEXT[],
    reason TEXT DEFAULT '',
    decision_no TEXT DEFAULT '',
    exempted_date DATE,
    evidence_url TEXT,
    evidence_path TEXT,
    evidence_name TEXT,
    evidence_mime TEXT,
    evidence_size BIGINT DEFAULT 0,
    evidence_data_url TEXT,
    status TEXT NOT NULL DEFAULT 'Approved' CHECK (status IN ('Approved', 'Pending', 'Rejected')),
    note TEXT DEFAULT '',
    updated_by_email TEXT,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_vov_exemptions_student_code ON public.vov_exemptions (student_code);
CREATE INDEX IF NOT EXISTS idx_vov_exemptions_updated_at ON public.vov_exemptions (updated_at DESC);

-- 2. Bật RLS & cấp quyền đọc/ghi cho ứng dụng
ALTER TABLE public.vov_exemptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow read vov_exemptions" ON public.vov_exemptions;
CREATE POLICY "Allow read vov_exemptions"
    ON public.vov_exemptions FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Allow insert vov_exemptions" ON public.vov_exemptions;
CREATE POLICY "Allow insert vov_exemptions"
    ON public.vov_exemptions FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "Allow update vov_exemptions" ON public.vov_exemptions;
CREATE POLICY "Allow update vov_exemptions"
    ON public.vov_exemptions FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow delete vov_exemptions" ON public.vov_exemptions;
CREATE POLICY "Allow delete vov_exemptions"
    ON public.vov_exemptions FOR DELETE TO anon, authenticated USING (true);

-- 3. Tạo Storage Bucket 'vov-evidence' để upload ảnh/PDF bằng chứng miễn võ
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'vov-evidence',
    'vov-evidence',
    true,
    10485760,
    ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf']
)
ON CONFLICT (id) DO UPDATE SET
    public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

-- 4. Cấp quyền Storage trên bucket 'vov-evidence'
DROP POLICY IF EXISTS "Public read vov-evidence" ON storage.objects;
CREATE POLICY "Public read vov-evidence"
    ON storage.objects FOR SELECT TO anon, authenticated
    USING (bucket_id = 'vov-evidence');

DROP POLICY IF EXISTS "Allow upload vov-evidence" ON storage.objects;
CREATE POLICY "Allow upload vov-evidence"
    ON storage.objects FOR INSERT TO anon, authenticated
    WITH CHECK (bucket_id = 'vov-evidence');

DROP POLICY IF EXISTS "Allow update vov-evidence" ON storage.objects;
CREATE POLICY "Allow update vov-evidence"
    ON storage.objects FOR UPDATE TO anon, authenticated
    USING (bucket_id = 'vov-evidence')
    WITH CHECK (bucket_id = 'vov-evidence');

DROP POLICY IF EXISTS "Allow delete vov-evidence" ON storage.objects;
CREATE POLICY "Allow delete vov-evidence"
    ON storage.objects FOR DELETE TO anon, authenticated
    USING (bucket_id = 'vov-evidence');`;
