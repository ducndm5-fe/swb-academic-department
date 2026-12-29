import { CoreStudentDecisionRow } from '../../services/coreAcademicService';
import { removeVietnameseAccents } from '../../utils/vietnamese';

export function isDoStatus(statusRaw: string): boolean {
  const s = removeVietnameseAccents(String(statusRaw || '')).trim();
  if (!s) return false;
  return (
    /\bdo\b/.test(s) ||
    s.includes('drop out') ||
    s.includes('dropout') ||
    s.includes('withdraw') ||
    s.includes('transfer') ||
    s.includes('expell') ||
    s.includes('forced') ||
    s.includes('terminated') ||
    s.includes('thoi hoc')
  );
}

export function isGradOrWaitingStatus(statusRaw: string): boolean {
  const s = removeVietnameseAccents(String(statusRaw || '')).trim();
  if (!s) return false;
  return (
    s.includes('graduat') ||
    /\bgrad\b/.test(s) ||
    s.includes('completed and waiting') ||
    s.includes('waiting for grad') ||
    s.includes('waiting for condition') ||
    s.includes('tot nghiep') ||
    s.includes('cho dieu kien')
  );
}

export function isStrictGradStatus(statusRaw: string): boolean {
  const s = removeVietnameseAccents(String(statusRaw || '')).trim();
  if (!s) return false;
  return (
    s.includes('graduat') ||
    /\bgrad\b/.test(s) ||
    s.includes('completed and waiting') ||
    s.includes('waiting for grad') ||
    s.includes('tot nghiep')
  );
}

export function isPreEnrollmentCancelOrWait(statusRaw: string): boolean {
  const s = removeVietnameseAccents(String(statusRaw || '')).trim();
  if (!s) return false;
  return (
    s.includes('cancel') ||
    s.includes('reject') ||
    s.includes('waiting for conditions') ||
    s.includes('waiting for intake') ||
    s.includes('waiting for offer')
  );
}

export function isActiveOrReturningStatus(statusRaw: string): boolean {
  const s = removeVietnameseAccents(String(statusRaw || '')).trim();
  if (!s) return false;
  return (
    s.includes('reback') ||
    s.includes('return') ||
    s.includes('intake course') ||
    s.includes('intake pre') ||
    s.includes('defer') ||
    s.includes('waiting for b2') ||
    s.includes('studying') ||
    s.includes('completed') ||
    s.includes('graduat')
  );
}

export function isPreUniOnlyStatus(statusRaw: string): boolean {
  const s = removeVietnameseAccents(String(statusRaw || '')).trim();
  if (!s) return false;
  return (
    s.includes('intake pre') ||
    s.includes('pre.uni') ||
    s.includes('pre-uni') ||
    s.includes('pre uni') ||
    s.includes('waiting for b2') ||
    s.includes('no application')
  );
}

/**
 * Matches operational hold / pending statuses (Defer, Pending, Waiting for B2, etc.)
 * that should be included across all decision autofill lists.
 */
export function isDeferPendingOrWaitingB2Status(statusRaw: string): boolean {
  const s = removeVietnameseAccents(String(statusRaw || '')).trim();
  if (!s) return false;
  return (
    s.includes('defer') ||
    s.includes('pending') ||
    s.includes('waiting for b2') ||
    /\bb2\b/.test(s) ||
    s.includes('bao luu') ||
    s.includes('tam dung')
  );
}

export function isIntakeCourseStatus(statusRaw: string): boolean {
  const s = removeVietnameseAccents(String(statusRaw || '')).trim();
  if (!s) return false;
  return s.includes('intake course');
}

/**
 * Returns true when a student's status clearly indicates they are in or completed the MAJOR program
 * (i.e. progressed beyond Pre-Uni / NE).
 */
export function isMajorStatus(statusRaw: string): boolean {
  const s = removeVietnameseAccents(String(statusRaw || '')).trim();
  if (!s) return false;
  if (isPreUniOnlyStatus(s) || isPreEnrollmentCancelOrWait(s)) return false;
  return (
    s.includes('intake course') ||
    s.includes('sut completed') ||
    s.includes('completed and waiting') ||
    s.includes('waiting for grad') ||
    s.includes('graduat') ||
    /\bgrad\b/.test(s) ||
    s.includes('tot nghiep')
  );
}

/**
 * Smart candidate filter for assigning a MAJOR decision (NE -> MAJOR).
 * Matches students with status "Intake course", plus Defer / Pending / Waiting for B2.
 */
export function isMajorCandidate(
  row: Pick<CoreStudentDecisionRow, 'status'>
): boolean {
  return isIntakeCourseStatus(row.status) || isDeferPendingOrWaitingB2Status(row.status);
}

export function isRebackCandidate(row: Pick<CoreStudentDecisionRow, 'status' | 'decision_do'>): boolean {
  const s = removeVietnameseAccents(String(row.status || '')).trim();
  return (
    Boolean(row.decision_do) ||
    isDoStatus(row.status) ||
    isDeferPendingOrWaitingB2Status(row.status) ||
    s.includes('reback') ||
    s.includes('return')
  );
}

export interface DecisionRequirementAnalysis {
  needsNe: boolean;
  needsMajor: boolean;
  needsDo: boolean;
  needsReback: boolean;
  needsGrad: boolean;
  missingNe: boolean;
  missingMajor: boolean;
  missingDo: boolean;
  missingReback: boolean;
  missingGrad: boolean;
  missingLabels: string[];
  missingCount: number;
  requiredCount: number;
}

export function analyzeDecisionRequirements(
  row: Pick<
    CoreStudentDecisionRow,
    | 'status'
    | 'decision_ne'
    | 'decision_major'
    | 'decision_do'
    | 'decision_reback'
    | 'decision_graduated'
  >
): DecisionRequirementAnalysis {
  const s = String(row.status || '').trim();
  const hasDoDecision = Boolean(row.decision_do);
  const needsDo = isDoStatus(s);
  const needsGrad = isStrictGradStatus(s);
  const needsNe = Boolean(s) && !isPreEnrollmentCancelOrWait(s);
  const needsMajor = isMajorStatus(s);
  // Needs REBACK when student previously had a DO decision but status is now active/returning/graduated
  const needsReback = hasDoDecision && isActiveOrReturningStatus(s) && !isDoStatus(s);

  const missingNe = needsNe && !row.decision_ne;
  const missingMajor = needsMajor && !row.decision_major;
  const missingDo = needsDo && !row.decision_do;
  const missingReback = needsReback && !row.decision_reback;
  const missingGrad = needsGrad && !row.decision_graduated;

  const missingLabels: string[] = [];
  if (missingNe) missingLabels.push('NE');
  if (missingMajor) missingLabels.push('MAJOR');
  if (missingDo) missingLabels.push('DO');
  if (missingReback) missingLabels.push('REBACK');
  if (missingGrad) missingLabels.push('GRAD');

  return {
    needsNe,
    needsMajor,
    needsDo,
    needsReback,
    needsGrad,
    missingNe,
    missingMajor,
    missingDo,
    missingReback,
    missingGrad,
    missingLabels,
    missingCount: missingLabels.length,
    requiredCount:
      Number(needsNe) +
      Number(needsMajor) +
      Number(needsDo) +
      Number(needsReback) +
      Number(needsGrad),
  };
}

export interface StudentMatchResult {
  matched: Array<{ raw: string; student: CoreStudentDecisionRow; by: 'code' | 'name' }>;
  ambiguous: Array<{ raw: string; candidates: CoreStudentDecisionRow[] }>;
  unmatched: string[];
}

/**
 * Matches pasted student codes (std.id vn) or full names against core_students rows.
 */
export function parseAndMatchStudents(
  rawText: string,
  students: CoreStudentDecisionRow[]
): StudentMatchResult {
  const byCode = new Map<string, CoreStudentDecisionRow>();
  const byName = new Map<string, CoreStudentDecisionRow[]>();

  for (const st of students) {
    const code = st.student_code.trim().toUpperCase();
    if (code) byCode.set(code, st);
    const normName = removeVietnameseAccents(st.full_name).replace(/\s+/g, ' ').trim();
    if (normName) {
      const list = byName.get(normName);
      if (list) list.push(st);
      else byName.set(normName, [st]);
    }
  }

  const tokens = rawText
    .split(/[\r\n,;\t]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  const seenRaw = new Set<string>();
  const seenMatchedCodes = new Set<string>();
  const matched: StudentMatchResult['matched'] = [];
  const ambiguous: StudentMatchResult['ambiguous'] = [];
  const unmatched: string[] = [];

  for (const raw of tokens) {
    const rawKey = raw.toLowerCase();
    if (seenRaw.has(rawKey)) continue;
    seenRaw.add(rawKey);

    const upper = raw.toUpperCase();
    const directCode = byCode.get(upper);
    if (directCode) {
      if (!seenMatchedCodes.has(directCode.student_code)) {
        seenMatchedCodes.add(directCode.student_code);
        matched.push({ raw, student: directCode, by: 'code' });
      }
      continue;
    }

    // Try extracting embedded MSSV code (e.g. "SWD00139 - Nguyen Van A")
    const codeMatch = upper.match(/\b([A-Z]{2,6}\d{4,6})\b/);
    if (codeMatch) {
      const extracted = byCode.get(codeMatch[1]);
      if (extracted) {
        if (!seenMatchedCodes.has(extracted.student_code)) {
          seenMatchedCodes.add(extracted.student_code);
          matched.push({ raw, student: extracted, by: 'code' });
        }
        continue;
      }
    }

    // Fallback to accent-insensitive full name match
    const norm = removeVietnameseAccents(raw).replace(/\s+/g, ' ').trim();
    const candidates = byName.get(norm);
    if (candidates && candidates.length === 1) {
      const st = candidates[0];
      if (!seenMatchedCodes.has(st.student_code)) {
        seenMatchedCodes.add(st.student_code);
        matched.push({ raw, student: st, by: 'name' });
      }
    } else if (candidates && candidates.length > 1) {
      ambiguous.push({ raw, candidates });
    } else {
      unmatched.push(raw);
    }
  }

  return { matched, ambiguous, unmatched };
}

export function formatDateTimeVi(iso?: string | null): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function formatDateVi(isoDate?: string | null): string {
  const s = String(isoDate || '').trim();
  if (!s) return '';
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return s;
}

export function formatFileSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const FULL_DECISION_MIGRATION_SQL = `-- Quản lý Quyết định sinh viên (NE, MAJOR, DO, REBACK, GRAD) + Lưu file Supabase Storage
-- Chạy 1 lần trong Supabase Dashboard -> SQL Editor (an toàn khi chạy lại nhiều lần)

-- 1. Cột số quyết định trên public.core_students
ALTER TABLE public.core_students
  ADD COLUMN IF NOT EXISTS decision_ne text,
  ADD COLUMN IF NOT EXISTS decision_major text,
  ADD COLUMN IF NOT EXISTS decision_do text,
  ADD COLUMN IF NOT EXISTS decision_reback text,
  ADD COLUMN IF NOT EXISTS decision_graduated text,
  ADD COLUMN IF NOT EXISTS decisions_updated_at timestamptz;

COMMENT ON COLUMN public.core_students.decision_ne IS 'Số quyết định nhập học / chuyển vào (NE)';
COMMENT ON COLUMN public.core_students.decision_major IS 'Số quyết định chuyển lên chuyên ngành / từ NE lên MAJOR (MAJOR)';
COMMENT ON COLUMN public.core_students.decision_do IS 'Số quyết định thôi học / chuyển cơ sở (DO)';
COMMENT ON COLUMN public.core_students.decision_reback IS 'Số quyết định nhập học trở lại đối với SV đã DO (REBACK)';
COMMENT ON COLUMN public.core_students.decision_graduated IS 'Số quyết định tốt nghiệp (GRAD)';
COMMENT ON COLUMN public.core_students.decisions_updated_at IS 'Thời điểm gần nhất cập nhật số quyết định trong hệ thống';

-- 2. Bảng lưu văn bản Quyết định & file đính kèm
CREATE TABLE IF NOT EXISTS public.student_decisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  decision_number text NOT NULL,
  decision_type text NOT NULL CHECK (decision_type IN ('NE', 'MAJOR', 'DO', 'REBACK', 'GRAD')),
  title text,
  issued_date date,
  notes text,
  file_name text,
  file_path text,
  file_size bigint,
  mime_type text,
  created_by_email text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now())
);

-- Nâng cấp CHECK constraint nếu bảng student_decisions đã được tạo từ bản cũ
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.student_decisions'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%decision_type%'
  LOOP
    EXECUTE format('ALTER TABLE public.student_decisions DROP CONSTRAINT %I', r.conname);
  END LOOP;

  ALTER TABLE public.student_decisions
    ADD CONSTRAINT student_decisions_decision_type_check
    CHECK (decision_type IN ('NE', 'MAJOR', 'DO', 'REBACK', 'GRAD'));
END $$;

CREATE INDEX IF NOT EXISTS idx_student_decisions_type ON public.student_decisions (decision_type);
CREATE INDEX IF NOT EXISTS idx_student_decisions_number ON public.student_decisions (decision_number);
CREATE INDEX IF NOT EXISTS idx_student_decisions_created_at ON public.student_decisions (created_at DESC);

CREATE OR REPLACE FUNCTION public.update_student_decisions_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = timezone('utc'::text, now());
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_student_decisions_updated_at ON public.student_decisions;
CREATE TRIGGER trg_student_decisions_updated_at
  BEFORE UPDATE ON public.student_decisions
  FOR EACH ROW
  EXECUTE FUNCTION public.update_student_decisions_updated_at();

-- 3. Bảng nối Quyết định <-> Sinh viên
CREATE TABLE IF NOT EXISTS public.student_decision_students (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  decision_id uuid NOT NULL REFERENCES public.student_decisions(id) ON DELETE CASCADE,
  student_code text NOT NULL REFERENCES public.core_students(student_code) ON DELETE CASCADE,
  assigned_by_email text,
  assigned_at timestamptz NOT NULL DEFAULT timezone('utc'::text, now()),
  UNIQUE (decision_id, student_code)
);

CREATE INDEX IF NOT EXISTS idx_student_decision_students_decision ON public.student_decision_students (decision_id);
CREATE INDEX IF NOT EXISTS idx_student_decision_students_code ON public.student_decision_students (student_code);

-- 4. RLS Policies
ALTER TABLE public.student_decisions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow read student_decisions" ON public.student_decisions;
CREATE POLICY "Allow read student_decisions" ON public.student_decisions FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "Allow insert student_decisions" ON public.student_decisions;
CREATE POLICY "Allow insert student_decisions" ON public.student_decisions FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "Allow update student_decisions" ON public.student_decisions;
CREATE POLICY "Allow update student_decisions" ON public.student_decisions FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "Allow delete student_decisions" ON public.student_decisions;
CREATE POLICY "Allow delete student_decisions" ON public.student_decisions FOR DELETE TO anon, authenticated USING (true);

ALTER TABLE public.student_decision_students ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow read student_decision_students" ON public.student_decision_students;
CREATE POLICY "Allow read student_decision_students" ON public.student_decision_students FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "Allow insert student_decision_students" ON public.student_decision_students;
CREATE POLICY "Allow insert student_decision_students" ON public.student_decision_students FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "Allow update student_decision_students" ON public.student_decision_students;
CREATE POLICY "Allow update student_decision_students" ON public.student_decision_students FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "Allow delete student_decision_students" ON public.student_decision_students;
CREATE POLICY "Allow delete student_decision_students" ON public.student_decision_students FOR DELETE TO anon, authenticated USING (true);

-- 5. Storage Bucket 'student-decisions' (tối đa 20MB)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'student-decisions',
  'student-decisions',
  true,
  20971520,
  ARRAY[
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'image/jpeg',
    'image/png',
    'image/webp'
  ]
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Public read student-decisions" ON storage.objects;
CREATE POLICY "Public read student-decisions" ON storage.objects FOR SELECT TO anon, authenticated USING (bucket_id = 'student-decisions');
DROP POLICY IF EXISTS "Allow upload student-decisions" ON storage.objects;
CREATE POLICY "Allow upload student-decisions" ON storage.objects FOR INSERT TO anon, authenticated WITH CHECK (bucket_id = 'student-decisions');
DROP POLICY IF EXISTS "Allow update student-decisions" ON storage.objects;
CREATE POLICY "Allow update student-decisions" ON storage.objects FOR UPDATE TO anon, authenticated USING (bucket_id = 'student-decisions') WITH CHECK (bucket_id = 'student-decisions');
DROP POLICY IF EXISTS "Allow delete student-decisions" ON storage.objects;
CREATE POLICY "Allow delete student-decisions" ON storage.objects FOR DELETE TO anon, authenticated USING (bucket_id = 'student-decisions');

NOTIFY pgrst, 'reload schema';`;
