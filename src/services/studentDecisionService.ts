import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { DecisionType } from '../types';

export const STUDENT_DECISIONS_BUCKET = 'student-decisions';
export const MAX_DECISION_FILE_SIZE_BYTES = 20 * 1024 * 1024; // 20 MB

export const DECISION_TYPE_META: Record<
  DecisionType,
  {
    label: string;
    shortLabel: string;
    column: 'decision_ne' | 'decision_major' | 'decision_do' | 'decision_reback' | 'decision_graduated';
    description: string;
    badgeClass: string;
    activeBtnClass: string;
  }
> = {
  NE: {
    label: 'Nhập học / Chuyển vào (NE)',
    shortLabel: 'NE',
    column: 'decision_ne',
    description: 'Mặc định hiển thị toàn bộ sinh viên chưa có số quyết định NE (bao gồm Defer / Pending / Waiting for B2).',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
    activeBtnClass: 'bg-blue-600 text-white border-blue-600',
  },
  MAJOR: {
    label: 'Chuyển lên chuyên ngành (MAJOR)',
    shortLabel: 'MAJOR',
    column: 'decision_major',
    description: 'Mặc định hiển thị sinh viên có status Intake course (bao gồm Defer / Pending / Waiting for B2).',
    badgeClass: 'bg-violet-50 text-violet-700 border-violet-200',
    activeBtnClass: 'bg-violet-600 text-white border-violet-600',
  },
  DO: {
    label: 'Thôi học / Chuyển cơ sở (DO)',
    shortLabel: 'DO',
    column: 'decision_do',
    description: 'Mặc định hiển thị sinh viên có status DO / Drop out / Withdraw / Transfer (bao gồm Defer / Pending / Waiting for B2).',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    activeBtnClass: 'bg-rose-600 text-white border-rose-600',
  },
  REBACK: {
    label: 'Nhập học trở lại (REBACK)',
    shortLabel: 'REBACK',
    column: 'decision_reback',
    description: 'Mặc định hiển thị sinh viên từng DO / Reback (bao gồm Defer / Pending / Waiting for B2).',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    activeBtnClass: 'bg-amber-600 text-white border-amber-600',
  },
  GRAD: {
    label: 'Tốt nghiệp (GRAD)',
    shortLabel: 'GRAD',
    column: 'decision_graduated',
    description: 'Mặc định hiển thị sinh viên đã tốt nghiệp / chờ tốt nghiệp / chờ điều kiện (bao gồm Defer / Pending / Waiting for B2).',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    activeBtnClass: 'bg-emerald-600 text-white border-emerald-600',
  },
};

export interface StudentDecisionRecord {
  id: string;
  decision_number: string;
  decision_type: DecisionType;
  title: string;
  issued_date: string;
  notes: string;
  file_name: string;
  file_path: string;
  file_size: number | null;
  mime_type: string;
  file_url: string;
  created_by_email: string;
  created_at: string;
  updated_at: string;
  student_codes: string[];
}

export interface CreateDecisionPayload {
  decision_number: string;
  decision_type: DecisionType;
  title?: string;
  issued_date?: string;
  notes?: string;
  file?: File | null;
  student_codes: string[];
  created_by_email?: string;
  overwriteExisting?: boolean;
}

export interface BulkImportDecisionRow {
  student_code: string;
  decision_ne?: string;
  decision_major?: string;
  decision_do?: string;
  decision_reback?: string;
  decision_graduated?: string;
}

const ALLOWED_EXTENSIONS = new Set([
  'pdf',
  'doc',
  'docx',
  'xls',
  'xlsx',
  'jpg',
  'jpeg',
  'png',
  'webp',
]);

function sanitizeFileName(name: string): string {
  const parts = name.split('.');
  const ext = parts.length > 1 ? parts.pop()!.toLowerCase().replace(/[^a-z0-9]/g, '') : 'pdf';
  const base = parts
    .join('.')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  return `${base || 'decision'}.${ext}`;
}

export function validateDecisionFile(file: File): string | null {
  if (file.size > MAX_DECISION_FILE_SIZE_BYTES) {
    return `File "${file.name}" vượt quá giới hạn 20MB.`;
  }
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    return `Định dạng file .${ext || '?'} chưa được hỗ trợ. Chỉ nhận PDF, DOC, DOCX, XLS, XLSX, JPG, PNG, WEBP.`;
  }
  return null;
}

export function getDecisionFilePublicUrl(filePath?: string | null): string {
  const clean = String(filePath || '').trim();
  if (!clean || !isSupabaseConfigured()) return '';
  const { data } = supabase.storage.from(STUDENT_DECISIONS_BUCKET).getPublicUrl(clean);
  return data?.publicUrl || '';
}

function isMissingTableError(err: any): boolean {
  const code = String(err?.code || '');
  const msg = String(err?.message || err?.details || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('student_decisions') ||
    msg.includes('student_decision_students') ||
    msg.includes('does not exist') ||
    msg.includes('schema cache')
  );
}

/**
 * Loads all uploaded decisions and their assigned student codes.
 */
export async function loadStudentDecisionRecords(): Promise<{
  records: StudentDecisionRecord[];
  hasDecisionTables: boolean;
}> {
  if (!isSupabaseConfigured()) {
    return { records: [], hasDecisionTables: true };
  }

  try {
    const { data: decisionsData, error: decErr } = await supabase
      .from('student_decisions')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(1000);

    if (decErr) {
      if (isMissingTableError(decErr)) {
        return { records: [], hasDecisionTables: false };
      }
      throw decErr;
    }

    const decisions = decisionsData || [];
    const codesByDecisionId = new Map<string, string[]>();

    if (decisions.length > 0) {
      const PAGE = 1000;
      for (let from = 0; from < 50000; from += PAGE) {
        const { data: linkData, error: linkErr } = await supabase
          .from('student_decision_students')
          .select('decision_id, student_code')
          .range(from, from + PAGE - 1);

        if (linkErr) {
          if (isMissingTableError(linkErr)) {
            return { records: [], hasDecisionTables: false };
          }
          throw linkErr;
        }
        const batch = linkData || [];
        for (const row of batch) {
          const decId = String(row.decision_id || '');
          const code = String(row.student_code || '').trim().toUpperCase();
          if (!decId || !code) continue;
          const arr = codesByDecisionId.get(decId);
          if (arr) arr.push(code);
          else codesByDecisionId.set(decId, [code]);
        }
        if (batch.length < PAGE) break;
      }
    }

    const records: StudentDecisionRecord[] = decisions.map((d: any) => {
      const filePath = String(d.file_path || '').trim();
      const rawType = String(d.decision_type || 'NE').toUpperCase();
      const decisionType: DecisionType =
        rawType === 'MAJOR' || rawType === 'DO' || rawType === 'REBACK' || rawType === 'GRAD'
          ? rawType
          : 'NE';
      return {
        id: String(d.id),
        decision_number: String(d.decision_number || '').trim(),
        decision_type: decisionType,
        title: String(d.title || '').trim(),
        issued_date: String(d.issued_date || '').trim(),
        notes: String(d.notes || '').trim(),
        file_name: String(d.file_name || '').trim(),
        file_path: filePath,
        file_size: typeof d.file_size === 'number' ? d.file_size : null,
        mime_type: String(d.mime_type || '').trim(),
        file_url: filePath ? getDecisionFilePublicUrl(filePath) : '',
        created_by_email: String(d.created_by_email || '').trim(),
        created_at: String(d.created_at || ''),
        updated_at: String(d.updated_at || ''),
        student_codes: Array.from(new Set(codesByDecisionId.get(String(d.id)) || [])).sort(),
      };
    });

    return { records, hasDecisionTables: true };
  } catch (err: any) {
    if (isMissingTableError(err)) {
      return { records: [], hasDecisionTables: false };
    }
    throw err;
  }
}

/**
 * Splits a cell/column that may contain multiple decision numbers (separated by `,`, `;`, `|`, or newline)
 * while preserving order and deduplicating case-insensitively.
 */
export function splitDecisionNumbers(raw?: string | null): string[] {
  const clean = String(raw || '').trim();
  if (!clean) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of clean.split(/[;,\r\n|]+/)) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result;
}

/**
 * Merges incoming decision number(s) into an existing column value without duplicating or losing old ones.
 */
export function mergeDecisionNumbers(
  existingRaw?: string | null,
  incomingRaw?: string | null
): string {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of [...splitDecisionNumbers(existingRaw), ...splitDecisionNumbers(incomingRaw)]) {
    const key = item.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(item);
  }
  return result.join(', ');
}

/**
 * Removes a single decision number from a multi-value decision column while preserving other decisions.
 */
export function removeDecisionNumber(
  existingRaw: string | null | undefined,
  targetToRemove: string
): string | null {
  const targetKey = targetToRemove.trim().toLowerCase();
  const remaining = splitDecisionNumbers(existingRaw).filter(
    (item) => item.toLowerCase() !== targetKey
  );
  return remaining.length > 0 ? remaining.join(', ') : null;
}

async function uploadDecisionStorageFile(
  decisionType: DecisionType,
  file: File
): Promise<{ fileName: string; filePath: string; fileSize: number; mimeType: string }> {
  const validationErr = validateDecisionFile(file);
  if (validationErr) throw new Error(validationErr);

  const safeName = sanitizeFileName(file.name);
  const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const targetPath = `${decisionType}/${stamp}_${safeName}`;

  const { error: uploadErr } = await supabase.storage
    .from(STUDENT_DECISIONS_BUCKET)
    .upload(targetPath, file, {
      cacheControl: '3600',
      upsert: false,
      contentType: file.type || undefined,
    });

  if (uploadErr) {
    throw new Error(
      `Không thể upload file lên Storage bucket "${STUDENT_DECISIONS_BUCKET}": ${uploadErr.message}. Hãy kiểm tra bạn đã chạy file SQL supabase/core_students_decisions.sql chưa.`
    );
  }

  return {
    fileName: file.name,
    filePath: targetPath,
    fileSize: file.size,
    mimeType: file.type || '',
  };
}

/**
 * Uploads and attaches a supplementary file directly to an existing saved decision record.
 */
export async function attachFileToDecision(
  record: Pick<StudentDecisionRecord, 'id' | 'decision_type' | 'file_path'>,
  file: File
): Promise<{
  file_name: string;
  file_path: string;
  file_size: number;
  mime_type: string;
  file_url: string;
}> {
  const uploaded = await uploadDecisionStorageFile(record.decision_type, file);

  const { error: updErr } = await supabase
    .from('student_decisions')
    .update({
      file_name: uploaded.fileName,
      file_path: uploaded.filePath,
      file_size: uploaded.fileSize,
      mime_type: uploaded.mimeType || null,
    })
    .eq('id', record.id);

  if (updErr) {
    await supabase.storage
      .from(STUDENT_DECISIONS_BUCKET)
      .remove([uploaded.filePath])
      .catch(() => {});
    throw new Error(`Không thể gắn file vào quyết định: ${updErr.message}`);
  }

  // Clean up previous file only after DB update succeeds
  if (record.file_path && record.file_path !== uploaded.filePath) {
    await supabase.storage
      .from(STUDENT_DECISIONS_BUCKET)
      .remove([record.file_path])
      .catch(() => {});
  }

  return {
    file_name: uploaded.fileName,
    file_path: uploaded.filePath,
    file_size: uploaded.fileSize,
    mime_type: uploaded.mimeType,
    file_url: getDecisionFilePublicUrl(uploaded.filePath),
  };
}

async function fetchExistingDecisionStudentCodes(decisionId: string): Promise<Set<string>> {
  const existing = new Set<string>();
  const PAGE = 1000;
  for (let from = 0; from < 50000; from += PAGE) {
    const { data, error } = await supabase
      .from('student_decision_students')
      .select('student_code')
      .eq('decision_id', decisionId)
      .range(from, from + PAGE - 1);
    if (error) throw error;
    const batch = data || [];
    for (const row of batch) {
      const code = String(row.student_code || '').trim().toUpperCase();
      if (code) existing.add(code);
    }
    if (batch.length < PAGE) break;
  }
  return existing;
}

/**
 * Uploads an optional decision file, upserts metadata into student_decisions
 * (reusing an existing record if same decision_type + decision_number to prevent duplicates),
 * links selected students in student_decision_students, and merges onto core_students.
 */
export async function createAndAssignDecision(
  payload: CreateDecisionPayload
): Promise<{
  record: StudentDecisionRecord;
  updatedStudents: number;
  mergedIntoExisting: boolean;
  newStudentsLinked: number;
  storageWarning?: string;
}> {
  const decisionNumber = payload.decision_number.trim();
  if (!decisionNumber) {
    throw new Error('Vui lòng nhập số quyết định.');
  }

  const studentCodes = Array.from(
    new Set(payload.student_codes.map((c) => c.trim().toUpperCase()).filter(Boolean))
  );

  // Check if a decision with same (type, number) already exists so we never create duplicates
  const { data: sameTypeRows, error: findErr } = await supabase
    .from('student_decisions')
    .select('*')
    .eq('decision_type', payload.decision_type)
    .limit(1000);

  if (findErr) {
    throw new Error(`Không thể kiểm tra quyết định trùng: ${findErr.message}`);
  }

  const normNumber = decisionNumber.toLowerCase();
  const existingRow = (sameTypeRows || []).find(
    (row: any) => String(row.decision_number || '').trim().toLowerCase() === normNumber
  );

  let uploadedMeta: { fileName: string; filePath: string; fileSize: number; mimeType: string } | null =
    null;
  if (payload.file) {
    uploadedMeta = await uploadDecisionStorageFile(payload.decision_type, payload.file);
  }

  let savedRow: any;
  let mergedIntoExisting = false;

  if (existingRow) {
    mergedIntoExisting = true;
    const patch: Record<string, any> = {};
    if (payload.title?.trim() && !existingRow.title) patch.title = payload.title.trim();
    if (payload.issued_date?.trim() && !existingRow.issued_date) {
      patch.issued_date = payload.issued_date.trim();
    }
    if (payload.notes?.trim() && !existingRow.notes) patch.notes = payload.notes.trim();
    if (uploadedMeta) {
      patch.file_name = uploadedMeta.fileName;
      patch.file_path = uploadedMeta.filePath;
      patch.file_size = uploadedMeta.fileSize;
      patch.mime_type = uploadedMeta.mimeType || null;
    }

    if (Object.keys(patch).length > 0) {
      const { data: updated, error: updErr } = await supabase
        .from('student_decisions')
        .update(patch)
        .eq('id', existingRow.id)
        .select('*')
        .single();
      if (updErr) {
        if (uploadedMeta) {
          await supabase.storage
            .from(STUDENT_DECISIONS_BUCKET)
            .remove([uploadedMeta.filePath])
            .catch(() => {});
        }
        throw new Error(`Không thể cập nhật quyết định có sẵn: ${updErr.message}`);
      }
      savedRow = updated;
      if (uploadedMeta && existingRow.file_path && existingRow.file_path !== uploadedMeta.filePath) {
        await supabase.storage
          .from(STUDENT_DECISIONS_BUCKET)
          .remove([String(existingRow.file_path)])
          .catch(() => {});
      }
    } else {
      savedRow = existingRow;
    }
  } else {
    const { data: inserted, error: insErr } = await supabase
      .from('student_decisions')
      .insert({
        decision_number: decisionNumber,
        decision_type: payload.decision_type,
        title: payload.title?.trim() || null,
        issued_date: payload.issued_date?.trim() || null,
        notes: payload.notes?.trim() || null,
        file_name: uploadedMeta?.fileName || null,
        file_path: uploadedMeta?.filePath || null,
        file_size: uploadedMeta?.fileSize ?? null,
        mime_type: uploadedMeta?.mimeType || null,
        created_by_email: payload.created_by_email?.trim() || null,
      })
      .select('*')
      .single();

    if (insErr) {
      if (uploadedMeta) {
        await supabase.storage
          .from(STUDENT_DECISIONS_BUCKET)
          .remove([uploadedMeta.filePath])
          .catch(() => {});
      }
      throw new Error(`Không thể lưu quyết định vào database: ${insErr.message}`);
    }
    savedRow = inserted;
  }

  const decisionId = String(savedRow.id);
  const existingCodes = mergedIntoExisting
    ? await fetchExistingDecisionStudentCodes(decisionId)
    : new Set<string>();
  const newCodesToLink = studentCodes.filter((c) => !existingCodes.has(c));

  if (newCodesToLink.length > 0) {
    const CHUNK = 200;
    for (let i = 0; i < newCodesToLink.length; i += CHUNK) {
      const slice = newCodesToLink.slice(i, i + CHUNK).map((code) => ({
        decision_id: decisionId,
        student_code: code,
        assigned_by_email: payload.created_by_email?.trim() || null,
      }));
      const { error: linkErr } = await supabase
        .from('student_decision_students')
        .upsert(slice, { onConflict: 'decision_id,student_code' });
      if (linkErr) {
        throw new Error(`Đã lưu QĐ nhưng lỗi khi gắn danh sách SV: ${linkErr.message}`);
      }
    }
  }

  const allCodes = Array.from(new Set([...existingCodes, ...studentCodes])).sort();
  const updatedStudents =
    studentCodes.length > 0
      ? await updateCoreStudentsDecisionColumn(
          payload.decision_type,
          String(savedRow.decision_number || decisionNumber).trim(),
          studentCodes,
          payload.overwriteExisting ?? true
        )
      : 0;

  const finalPath = String(savedRow.file_path || '').trim();
  return {
    record: {
      id: decisionId,
      decision_number: String(savedRow.decision_number || decisionNumber).trim(),
      decision_type: payload.decision_type,
      title: String(savedRow.title || '').trim(),
      issued_date: String(savedRow.issued_date || '').trim(),
      notes: String(savedRow.notes || '').trim(),
      file_name: String(savedRow.file_name || '').trim(),
      file_path: finalPath,
      file_size: typeof savedRow.file_size === 'number' ? savedRow.file_size : null,
      mime_type: String(savedRow.mime_type || '').trim(),
      file_url: finalPath ? getDecisionFilePublicUrl(finalPath) : '',
      created_by_email: String(savedRow.created_by_email || '').trim(),
      created_at: String(savedRow.created_at || ''),
      updated_at: String(savedRow.updated_at || ''),
      student_codes: allCodes,
    },
    updatedStudents,
    mergedIntoExisting,
    newStudentsLinked: newCodesToLink.length,
  };
}

/**
 * Updates the target decision column on core_students for given student codes.
 * When `mergeExisting` is true (default), appends the new decision number alongside existing ones
 * so one student can hold multiple NE / MAJOR / DO / REBACK / GRAD decisions without overwriting.
 */
export async function updateCoreStudentsDecisionColumn(
  decisionType: DecisionType,
  decisionNumber: string | null,
  studentCodes: string[],
  mergeExisting = true
): Promise<number> {
  const uniqueCodes = Array.from(
    new Set(studentCodes.map((c) => c.trim().toUpperCase()).filter(Boolean))
  );
  if (uniqueCodes.length === 0) return 0;

  const col = DECISION_TYPE_META[decisionType].column;
  const nowIso = new Date().toISOString();
  const cleanIncoming = decisionNumber ? decisionNumber.trim() : '';
  const CHUNK = 150;
  let updated = 0;

  for (let i = 0; i < uniqueCodes.length; i += CHUNK) {
    const slice = uniqueCodes.slice(i, i + CHUNK);

    if (!cleanIncoming) {
      const { error } = await supabase
        .from('core_students')
        .update({ [col]: null, decisions_updated_at: nowIso })
        .in('student_code', slice);
      if (error) {
        throw new Error(
          `Không thể cập nhật cột ${col} trên core_students: ${error.message}. Hãy kiểm tra bạn đã chạy SQL migration supabase/core_students_decisions.sql.`
        );
      }
      updated += slice.length;
      continue;
    }

    const { data: currentRows, error: readErr } = await supabase
      .from('core_students')
      .select(`student_code, ${col}`)
      .in('student_code', slice);

    if (readErr) {
      throw new Error(
        `Không thể đọc cột ${col} trên core_students: ${readErr.message}. Hãy kiểm tra bạn đã chạy SQL migration supabase/core_students_decisions.sql.`
      );
    }

    const updates: Array<{ code: string; value: string }> = [];
    for (const row of currentRows || []) {
      const code = String((row as any).student_code || '').trim().toUpperCase();
      if (!code) continue;
      const existingVal = String((row as any)[col] || '').trim();
      if (!mergeExisting && existingVal) continue;
      const nextVal = mergeExisting
        ? mergeDecisionNumbers(existingVal, cleanIncoming)
        : cleanIncoming;
      if (nextVal !== existingVal) {
        updates.push({ code, value: nextVal });
      }
    }

    const CONCURRENCY = 8;
    let cursor = 0;
    const worker = async () => {
      while (true) {
        const idx = cursor++;
        if (idx >= updates.length) return;
        const item = updates[idx];
        const { error } = await supabase
          .from('core_students')
          .update({ [col]: item.value, decisions_updated_at: nowIso })
          .eq('student_code', item.code);
        if (error) {
          throw new Error(
            `Không thể cập nhật cột ${col} trên core_students: ${error.message}.`
          );
        }
        updated += 1;
      }
    };
    if (updates.length > 0) {
      await Promise.all(
        Array.from({ length: Math.min(CONCURRENCY, updates.length) }, () => worker())
      );
    }
  }

  return updated;
}

/**
 * Assigns additional students to an existing decision record (merging onto core_students).
 */
export async function addStudentsToDecision(
  record: StudentDecisionRecord,
  studentCodes: string[],
  assignedByEmail?: string
): Promise<number> {
  const uniqueCodes = Array.from(
    new Set(studentCodes.map((c) => c.trim().toUpperCase()).filter(Boolean))
  );
  if (uniqueCodes.length === 0) return 0;

  const CHUNK = 200;
  for (let i = 0; i < uniqueCodes.length; i += CHUNK) {
    const slice = uniqueCodes.slice(i, i + CHUNK).map((code) => ({
      decision_id: record.id,
      student_code: code,
      assigned_by_email: assignedByEmail?.trim() || null,
    }));
    const { error } = await supabase
      .from('student_decision_students')
      .upsert(slice, { onConflict: 'decision_id,student_code' });
    if (error) {
      throw new Error(`Không thể gắn thêm SV: ${error.message}`);
    }
  }

  return updateCoreStudentsDecisionColumn(
    record.decision_type,
    record.decision_number,
    uniqueCodes,
    true
  );
}

/**
 * Removes one student from a decision record and removes only that decision number
 * from core_students (preserving any other decision numbers of the same type).
 */
export async function removeStudentFromDecision(
  record: StudentDecisionRecord,
  studentCode: string,
  clearColumnIfMatched = true
): Promise<void> {
  const code = studentCode.trim().toUpperCase();
  const { error } = await supabase
    .from('student_decision_students')
    .delete()
    .eq('decision_id', record.id)
    .eq('student_code', code);

  if (error) {
    throw new Error(`Không thể gỡ SV khỏi quyết định: ${error.message}`);
  }

  if (clearColumnIfMatched) {
    const col = DECISION_TYPE_META[record.decision_type].column;
    const { data: row } = await supabase
      .from('core_students')
      .select(col)
      .eq('student_code', code)
      .maybeSingle();
    if (row) {
      const currentVal = String((row as any)[col] || '').trim();
      const nextVal = removeDecisionNumber(currentVal, record.decision_number);
      if (nextVal !== (currentVal || null)) {
        await supabase
          .from('core_students')
          .update({ [col]: nextVal, decisions_updated_at: new Date().toISOString() })
          .eq('student_code', code);
      }
    }
  }
}

/**
 * Deletes a decision record, its Storage file, and optionally removes only that decision number
 * from core_students (preserving any other decision numbers of the same type).
 */
export async function deleteDecisionRecord(
  record: StudentDecisionRecord,
  clearCoreStudentsValues = false
): Promise<void> {
  if (clearCoreStudentsValues && record.student_codes.length > 0) {
    const col = DECISION_TYPE_META[record.decision_type].column;
    const nowIso = new Date().toISOString();
    const CHUNK = 150;
    for (let i = 0; i < record.student_codes.length; i += CHUNK) {
      const slice = record.student_codes.slice(i, i + CHUNK);
      const { data: rows } = await supabase
        .from('core_students')
        .select(`student_code, ${col}`)
        .in('student_code', slice);
      for (const row of rows || []) {
        const code = String((row as any).student_code || '').trim().toUpperCase();
        const currentVal = String((row as any)[col] || '').trim();
        const nextVal = removeDecisionNumber(currentVal, record.decision_number);
        if (nextVal !== (currentVal || null)) {
          await supabase
            .from('core_students')
            .update({ [col]: nextVal, decisions_updated_at: nowIso })
            .eq('student_code', code);
        }
      }
    }
  }

  if (record.file_path) {
    await supabase.storage
      .from(STUDENT_DECISIONS_BUCKET)
      .remove([record.file_path])
      .catch(() => {});
  }

  const { error } = await supabase.from('student_decisions').delete().eq('id', record.id);
  if (error) {
    throw new Error(`Không thể xóa quyết định: ${error.message}`);
  }
}

/**
 * Updates the display file_name of an uploaded decision record in student_decisions.
 * Preserves the original extension if the user enters a new name without an extension.
 */
export async function renameDecisionFile(
  record: Pick<StudentDecisionRecord, 'id' | 'file_name'>,
  newFileNameRaw: string
): Promise<string> {
  const trimmed = String(newFileNameRaw || '').trim();
  if (!trimmed) {
    throw new Error('Vui lòng nhập tên file mới.');
  }

  let finalName = trimmed;
  const origName = String(record.file_name || '').trim();
  const origDot = origName.lastIndexOf('.');
  if (origDot > 0 && origDot < origName.length - 1) {
    const origExt = origName.slice(origDot);
    const hasExt = /\.[a-zA-Z0-9]{1,10}$/.test(finalName);
    if (!hasExt) {
      finalName = `${finalName}${origExt}`;
    }
  }

  const { error } = await supabase
    .from('student_decisions')
    .update({ file_name: finalName })
    .eq('id', record.id);

  if (error) {
    throw new Error(`Không thể đổi tên file: ${error.message}`);
  }

  return finalName;
}

/**
 * Changes the decision_type of a saved decision record in student_decisions,
 * and safely moves only that decision_number from the old column to the new column
 * (preserving any other decisions the student holds).
 */
export async function updateDecisionType(
  record: StudentDecisionRecord,
  newType: DecisionType,
  syncCoreStudents = true
): Promise<{ updatedStudents: number }> {
  if (newType === record.decision_type) {
    return { updatedStudents: 0 };
  }

  const oldType = record.decision_type;
  const oldCol = DECISION_TYPE_META[oldType].column;
  const newCol = DECISION_TYPE_META[newType].column;
  const nowIso = new Date().toISOString();

  const { error: updateErr } = await supabase
    .from('student_decisions')
    .update({ decision_type: newType })
    .eq('id', record.id);

  if (updateErr) {
    throw new Error(`Không thể đổi loại quyết định sang ${newType}: ${updateErr.message}`);
  }

  let updatedStudents = 0;

  if (syncCoreStudents && record.student_codes.length > 0) {
    const CHUNK = 150;
    try {
      for (let i = 0; i < record.student_codes.length; i += CHUNK) {
        const slice = record.student_codes.slice(i, i + CHUNK);
        const { data: rows, error: readErr } = await supabase
          .from('core_students')
          .select(`student_code, ${oldCol}, ${newCol}`)
          .in('student_code', slice);

        if (readErr) {
          throw new Error(
            `Không thể đọc cột ${oldCol}/${newCol} trên core_students: ${readErr.message}`
          );
        }

        const updates: Array<{ code: string; oldNext: string | null; newNext: string }> = [];
        for (const row of rows || []) {
          const code = String((row as any).student_code || '').trim().toUpperCase();
          if (!code) continue;
          const oldVal = String((row as any)[oldCol] || '').trim();
          const newVal = String((row as any)[newCol] || '').trim();
          updates.push({
            code,
            oldNext: removeDecisionNumber(oldVal, record.decision_number),
            newNext: mergeDecisionNumbers(newVal, record.decision_number),
          });
        }

        const CONCURRENCY = 8;
        let cursor = 0;
        const worker = async () => {
          while (true) {
            const idx = cursor++;
            if (idx >= updates.length) return;
            const item = updates[idx];
            const { error: updErr } = await supabase
              .from('core_students')
              .update({
                [newCol]: item.newNext,
                [oldCol]: item.oldNext,
                decisions_updated_at: nowIso,
              })
              .eq('student_code', item.code);
            if (updErr) {
              throw new Error(
                `Không thể chuyển cột ${oldCol} -> ${newCol} trên core_students: ${updErr.message}`
              );
            }
            updatedStudents += 1;
          }
        };
        if (updates.length > 0) {
          await Promise.all(
            Array.from({ length: Math.min(CONCURRENCY, updates.length) }, () => worker())
          );
        }
      }
    } catch (syncErr: any) {
      await supabase
        .from('student_decisions')
        .update({ decision_type: oldType })
        .eq('id', record.id);
      throw syncErr;
    }
  }

  return { updatedStudents };
}

/**
 * Bulk imports decision numbers from Excel/CSV:
 * 1. Merges incoming numbers with existing core_students values (never overwrites old decisions of the same type).
 * 2. Syncs unique (decision_type, decision_number) records into student_decisions WITHOUT duplicates,
 *    and automatically attaches any newly appearing students into student_decision_students.
 */
export async function bulkImportStudentDecisions(
  rows: BulkImportDecisionRow[],
  options?: { syncRepository?: boolean; importedByEmail?: string }
): Promise<{
  updated: number;
  skipped: number;
  failed: Array<{ student_code: string; error: string }>;
  createdDecisions: number;
  mergedDecisions: number;
  linkedNewPairs: number;
}> {
  let updated = 0;
  let skipped = 0;
  let createdDecisions = 0;
  let mergedDecisions = 0;
  let linkedNewPairs = 0;
  const failed: Array<{ student_code: string; error: string }> = [];
  const nowIso = new Date().toISOString();
  const shouldSyncRepo = options?.syncRepository !== false;

  // Normalize rows, merge repeated student_code rows, and collect unique (type, decision_number) -> Set<student_code>
  type DecisionCol =
    | 'decision_ne'
    | 'decision_major'
    | 'decision_do'
    | 'decision_reback'
    | 'decision_graduated';

  const mergedByStudent = new Map<string, Partial<Record<DecisionCol, string>>>();

  const decisionGroups = new Map<
    string,
    { type: DecisionType; number: string; codes: Set<string> }
  >();

  const fieldDefs: Array<{
    field: DecisionCol;
    type: DecisionType;
  }> = [
    { field: 'decision_ne', type: 'NE' },
    { field: 'decision_major', type: 'MAJOR' },
    { field: 'decision_do', type: 'DO' },
    { field: 'decision_reback', type: 'REBACK' },
    { field: 'decision_graduated', type: 'GRAD' },
  ];

  for (const r of rows) {
    const code = r.student_code.trim().toUpperCase();
    if (!code) {
      skipped += 1;
      continue;
    }
    const existingEntry = mergedByStudent.get(code) || {};
    let hasAny = false;
    for (const { field, type } of fieldDefs) {
      const nums = splitDecisionNumbers(r[field]);
      if (nums.length === 0) continue;
      hasAny = true;
      existingEntry[field] = mergeDecisionNumbers(existingEntry[field], nums.join(', '));
      for (const num of nums) {
        const key = `${type}::${num.toLowerCase()}`;
        const group = decisionGroups.get(key);
        if (group) group.codes.add(code);
        else decisionGroups.set(key, { type, number: num, codes: new Set([code]) });
      }
    }
    if (!hasAny) {
      skipped += 1;
      continue;
    }
    mergedByStudent.set(code, existingEntry);
  }

  const normalizedRows = Array.from(mergedByStudent.entries()).map(([code, fields]) => ({
    code,
    fields,
  }));

  // 1. Fetch existing core_students values in chunks so we MERGE instead of overwriting
  const allCodes = normalizedRows.map((r) => r.code);
  const existingColsByCode = new Map<string, Record<string, string>>();
  const neededCols = new Set<string>();
  for (const r of normalizedRows) {
    for (const k of Object.keys(r.fields)) neededCols.add(k);
  }
  const selectCols = ['student_code', ...Array.from(neededCols)].join(', ');

  const READ_CHUNK = 150;
  for (let i = 0; i < allCodes.length; i += READ_CHUNK) {
    const slice = allCodes.slice(i, i + READ_CHUNK);
    const { data, error } = await supabase
      .from('core_students')
      .select(selectCols)
      .in('student_code', slice);
    if (error) {
      throw new Error(`Không thể đọc dữ liệu hiện có từ core_students: ${error.message}`);
    }
    for (const row of data || []) {
      const code = String((row as any).student_code || '').trim().toUpperCase();
      if (!code) continue;
      const map: Record<string, string> = {};
      for (const col of neededCols) {
        map[col] = String((row as any)[col] || '').trim();
      }
      existingColsByCode.set(code, map);
    }
  }

  // 2. Write merged values onto core_students (one atomic update per student)
  const CONCURRENCY = 8;
  let idx = 0;
  const worker = async () => {
    while (true) {
      const current = idx++;
      if (current >= normalizedRows.length) return;
      const r = normalizedRows[current];
      const existing = existingColsByCode.get(r.code) || {};
      const patch: Record<string, string> = {};

      for (const [col, incoming] of Object.entries(r.fields)) {
        if (!incoming) continue;
        const merged = mergeDecisionNumbers(existing[col], incoming);
        if (merged && merged !== existing[col]) {
          patch[col] = merged;
        }
      }

      if (Object.keys(patch).length === 0) {
        skipped += 1;
        continue;
      }
      patch.decisions_updated_at = nowIso;

      const { error } = await supabase
        .from('core_students')
        .update(patch)
        .eq('student_code', r.code);

      if (error) {
        failed.push({ student_code: r.code, error: error.message });
      } else {
        updated += 1;
      }
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, Math.max(1, normalizedRows.length)) }, () => worker())
  );

  // 3. Deduplicated sync into student_decisions & student_decision_students
  if (shouldSyncRepo && decisionGroups.size > 0) {
    const existingRes = await loadStudentDecisionRecords();
    if (existingRes.hasDecisionTables) {
      const existingByKey = new Map<string, StudentDecisionRecord>();
      for (const rec of existingRes.records) {
        const key = `${rec.decision_type}::${rec.decision_number.trim().toLowerCase()}`;
        if (!existingByKey.has(key)) existingByKey.set(key, rec);
      }

      for (const [key, group] of decisionGroups.entries()) {
        const existingRec = existingByKey.get(key);
        let decisionId = '';
        let alreadyLinked = new Set<string>();

        if (existingRec) {
          decisionId = existingRec.id;
          alreadyLinked = new Set(existingRec.student_codes);
          mergedDecisions += 1;
        } else {
          const { data: inserted, error: insErr } = await supabase
            .from('student_decisions')
            .insert({
              decision_number: group.number,
              decision_type: group.type,
              created_by_email: options?.importedByEmail?.trim() || null,
            })
            .select('id')
            .single();
          if (insErr) {
            throw new Error(
              `Đã cập nhật SV nhưng lỗi tạo QĐ "${group.number}" (${group.type}) trong Kho: ${insErr.message}`
            );
          }
          decisionId = String(inserted.id);
          createdDecisions += 1;
        }

        const newCodes = Array.from(group.codes).filter((c) => !alreadyLinked.has(c));
        if (newCodes.length > 0) {
          const CHUNK = 200;
          for (let i = 0; i < newCodes.length; i += CHUNK) {
            const slice = newCodes.slice(i, i + CHUNK).map((code) => ({
              decision_id: decisionId,
              student_code: code,
              assigned_by_email: options?.importedByEmail?.trim() || null,
            }));
            const { error: linkErr } = await supabase
              .from('student_decision_students')
              .upsert(slice, { onConflict: 'decision_id,student_code' });
            if (linkErr) {
              throw new Error(
                `Lỗi khi gắn SV vào QĐ "${group.number}" trong Kho: ${linkErr.message}`
              );
            }
          }
          linkedNewPairs += newCodes.length;
        }
      }
    }
  }

  return { updated, skipped, failed, createdDecisions, mergedDecisions, linkedNewPairs };
}
