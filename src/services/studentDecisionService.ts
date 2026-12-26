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
 * Uploads an optional decision file, inserts metadata into student_decisions,
 * links selected students in student_decision_students, and updates core_students.
 */
export async function createAndAssignDecision(
  payload: CreateDecisionPayload
): Promise<{
  record: StudentDecisionRecord;
  updatedStudents: number;
  storageWarning?: string;
}> {
  const decisionNumber = payload.decision_number.trim();
  if (!decisionNumber) {
    throw new Error('Vui lòng nhập số quyết định.');
  }

  const studentCodes = Array.from(
    new Set(payload.student_codes.map((c) => c.trim().toUpperCase()).filter(Boolean))
  );

  let fileName = '';
  let filePath = '';
  let fileSize: number | null = null;
  let mimeType = '';
  let storageWarning: string | undefined;

  if (payload.file) {
    const validationErr = validateDecisionFile(payload.file);
    if (validationErr) throw new Error(validationErr);

    const safeName = sanitizeFileName(payload.file.name);
    const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const targetPath = `${payload.decision_type}/${stamp}_${safeName}`;

    const { error: uploadErr } = await supabase.storage
      .from(STUDENT_DECISIONS_BUCKET)
      .upload(targetPath, payload.file, {
        cacheControl: '3600',
        upsert: false,
        contentType: payload.file.type || undefined,
      });

    if (uploadErr) {
      throw new Error(
        `Không thể upload file lên Storage bucket "${STUDENT_DECISIONS_BUCKET}": ${uploadErr.message}. Hãy kiểm tra bạn đã chạy file SQL supabase/core_students_decisions.sql chưa.`
      );
    }

    fileName = payload.file.name;
    filePath = targetPath;
    fileSize = payload.file.size;
    mimeType = payload.file.type || '';
  }

  // Insert metadata record
  const { data: inserted, error: insErr } = await supabase
    .from('student_decisions')
    .insert({
      decision_number: decisionNumber,
      decision_type: payload.decision_type,
      title: payload.title?.trim() || null,
      issued_date: payload.issued_date?.trim() || null,
      notes: payload.notes?.trim() || null,
      file_name: fileName || null,
      file_path: filePath || null,
      file_size: fileSize,
      mime_type: mimeType || null,
      created_by_email: payload.created_by_email?.trim() || null,
    })
    .select('*')
    .single();

  if (insErr) {
    // Cleanup uploaded file on DB failure
    if (filePath) {
      await supabase.storage.from(STUDENT_DECISIONS_BUCKET).remove([filePath]).catch(() => {});
    }
    throw new Error(`Không thể lưu quyết định vào database: ${insErr.message}`);
  }

  const decisionId = String(inserted.id);

  // Link students in join table
  if (studentCodes.length > 0) {
    const CHUNK = 200;
    for (let i = 0; i < studentCodes.length; i += CHUNK) {
      const slice = studentCodes.slice(i, i + CHUNK).map((code) => ({
        decision_id: decisionId,
        student_code: code,
        assigned_by_email: payload.created_by_email?.trim() || null,
      }));
      const { error: linkErr } = await supabase
        .from('student_decision_students')
        .upsert(slice, { onConflict: 'decision_id,student_code' });
      if (linkErr) {
        throw new Error(`Đã tạo QĐ nhưng lỗi khi gắn danh sách SV: ${linkErr.message}`);
      }
    }
  }

  // Sync decision number column onto core_students
  const updatedStudents =
    studentCodes.length > 0
      ? await updateCoreStudentsDecisionColumn(
          payload.decision_type,
          decisionNumber,
          studentCodes,
          payload.overwriteExisting ?? true
        )
      : 0;

  return {
    record: {
      id: decisionId,
      decision_number: decisionNumber,
      decision_type: payload.decision_type,
      title: String(inserted.title || '').trim(),
      issued_date: String(inserted.issued_date || '').trim(),
      notes: String(inserted.notes || '').trim(),
      file_name: fileName,
      file_path: filePath,
      file_size: fileSize,
      mime_type: mimeType,
      file_url: filePath ? getDecisionFilePublicUrl(filePath) : '',
      created_by_email: String(inserted.created_by_email || '').trim(),
      created_at: String(inserted.created_at || ''),
      updated_at: String(inserted.updated_at || ''),
      student_codes: studentCodes,
    },
    updatedStudents,
    storageWarning,
  };
}

/**
 * Updates the target decision column on core_students for given student codes.
 */
export async function updateCoreStudentsDecisionColumn(
  decisionType: DecisionType,
  decisionNumber: string | null,
  studentCodes: string[],
  overwriteExisting = true
): Promise<number> {
  const uniqueCodes = Array.from(
    new Set(studentCodes.map((c) => c.trim().toUpperCase()).filter(Boolean))
  );
  if (uniqueCodes.length === 0) return 0;

  const col = DECISION_TYPE_META[decisionType].column;
  const nowIso = new Date().toISOString();
  const CHUNK = 150;
  let updated = 0;

  for (let i = 0; i < uniqueCodes.length; i += CHUNK) {
    const slice = uniqueCodes.slice(i, i + CHUNK);
    let q = supabase
      .from('core_students')
      .update({
        [col]: decisionNumber ? decisionNumber.trim() : null,
        decisions_updated_at: nowIso,
      })
      .in('student_code', slice);

    if (!overwriteExisting && decisionNumber) {
      q = q.is(col, null);
    }

    const { error } = await q;
    if (error) {
      throw new Error(
        `Không thể cập nhật cột ${col} trên core_students: ${error.message}. Hãy kiểm tra bạn đã chạy SQL migration supabase/core_students_decisions.sql.`
      );
    }
    updated += slice.length;
  }

  return updated;
}

/**
 * Assigns additional students to an existing decision record.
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

  return updateCoreStudentsDecisionColumn(record.decision_type, record.decision_number, uniqueCodes, true);
}

/**
 * Removes one student from a decision record (optionally clearing core_students column if it matches).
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
    await supabase
      .from('core_students')
      .update({ [col]: null, decisions_updated_at: new Date().toISOString() })
      .eq('student_code', code)
      .eq(col, record.decision_number);
  }
}

/**
 * Deletes a decision record, its Storage file, and optionally clears matching core_students values.
 */
export async function deleteDecisionRecord(
  record: StudentDecisionRecord,
  clearCoreStudentsValues = false
): Promise<void> {
  if (clearCoreStudentsValues && record.student_codes.length > 0) {
    const col = DECISION_TYPE_META[record.decision_type].column;
    const CHUNK = 150;
    for (let i = 0; i < record.student_codes.length; i += CHUNK) {
      const slice = record.student_codes.slice(i, i + CHUNK);
      await supabase
        .from('core_students')
        .update({ [col]: null, decisions_updated_at: new Date().toISOString() })
        .in('student_code', slice)
        .eq(col, record.decision_number);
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
 * and safely moves its decision_number from the old column to the new column on core_students.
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

        // Set the new column before clearing the old one to prevent data loss on missing column errors
        const { error: setErr } = await supabase
          .from('core_students')
          .update({
            [newCol]: record.decision_number.trim(),
            decisions_updated_at: nowIso,
          })
          .in('student_code', slice);

        if (setErr) {
          throw new Error(
            `Không thể cập nhật cột ${newCol} trên core_students: ${setErr.message}`
          );
        }

        const { error: clearErr } = await supabase
          .from('core_students')
          .update({
            [oldCol]: null,
            decisions_updated_at: nowIso,
          })
          .in('student_code', slice)
          .eq(oldCol, record.decision_number);

        if (clearErr) {
          throw new Error(`Không thể xóa giá trị cũ ở cột ${oldCol}: ${clearErr.message}`);
        }

        updatedStudents += slice.length;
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
 * Bulk updates core_students decision columns from an imported Excel/CSV dataset.
 * Only non-empty fields are written so blank cells never erase existing decisions.
 */
export async function bulkImportStudentDecisions(
  rows: BulkImportDecisionRow[]
): Promise<{ updated: number; skipped: number; failed: Array<{ student_code: string; error: string }> }> {
  let updated = 0;
  let skipped = 0;
  const failed: Array<{ student_code: string; error: string }> = [];
  const nowIso = new Date().toISOString();

  const CONCURRENCY = 8;
  let idx = 0;

  const worker = async () => {
    while (true) {
      const current = idx++;
      if (current >= rows.length) return;
      const r = rows[current];
      const code = r.student_code.trim().toUpperCase();
      if (!code) {
        skipped += 1;
        continue;
      }
      const patch: Record<string, string> = {};
      if (r.decision_ne?.trim()) patch.decision_ne = r.decision_ne.trim();
      if (r.decision_major?.trim()) patch.decision_major = r.decision_major.trim();
      if (r.decision_do?.trim()) patch.decision_do = r.decision_do.trim();
      if (r.decision_reback?.trim()) patch.decision_reback = r.decision_reback.trim();
      if (r.decision_graduated?.trim()) patch.decision_graduated = r.decision_graduated.trim();
      if (Object.keys(patch).length === 0) {
        skipped += 1;
        continue;
      }
      patch.decisions_updated_at = nowIso;

      const { error } = await supabase
        .from('core_students')
        .update(patch)
        .eq('student_code', code);

      if (error) {
        failed.push({ student_code: code, error: error.message });
      } else {
        updated += 1;
      }
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, Math.max(1, rows.length)) }, () => worker())
  );

  return { updated, skipped, failed };
}
