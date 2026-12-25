-- =============================================================================
-- BƯỚC 3: TẠO BẢNG LÕI public.core_transcripts (BẢNG ĐIỂM CHUẨN HÓA)
-- Dự án: Swinburne Vietnam (Danang) — Academic Operations
-- Yêu cầu: Đã chạy xong 01_step1_rls_and_views.sql và 02_step2_core_schema_migration.sql
-- Tính chất:
--   • Tạo bảng `public.core_transcripts` có FK tới `core_students(student_code)`.
--   • Ép kiểu chuẩn: credit_points (numeric), mark_numeric (numeric), enrollment_attempt (int), row_no (int).
--   • Tự backfill 1 lần từ dữ liệu hiện có (chỉ chạy khi bảng core_transcripts đang rỗng, tránh nhân đôi dữ liệu).
--   • Trỏ view `public.v_transcripts` sang đọc từ `public.core_transcripts`.
--   • Chạy lại nhiều lần an toàn (idempotent).
-- =============================================================================

-- =============================================================================
-- 1. TẠO BẢNG public.core_transcripts
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.core_transcripts (
  id bigserial PRIMARY KEY,
  student_code text NOT NULL REFERENCES public.core_students (student_code) ON UPDATE CASCADE ON DELETE CASCADE,
  student_login text,
  full_name text,
  term_code text,                                   -- vd: 'Sep-25', 'Jan-26' (suy từ subject_semester nếu parse được)
  category text NOT NULL DEFAULT 'UNKNOWN',         -- 'CORE' | 'MAJOR' | 'ELECTIVE' | 'GC' | 'UNKNOWN'
  row_no integer,
  subject_code text NOT NULL,                       -- vd: 'COS20019'
  subject_name text NOT NULL DEFAULT '',
  credit_points numeric,
  mark_numeric numeric,
  mark_raw text,
  status text NOT NULL DEFAULT '--',
  subject_semester text,                            -- chuỗi kỳ gốc từ Swin360
  enrollment_attempt integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_core_transcripts_student ON public.core_transcripts (student_code);
CREATE INDEX IF NOT EXISTS idx_core_transcripts_login   ON public.core_transcripts (student_login);
CREATE INDEX IF NOT EXISTS idx_core_transcripts_subject ON public.core_transcripts (subject_code);
CREATE INDEX IF NOT EXISTS idx_core_transcripts_term    ON public.core_transcripts (term_code);
CREATE INDEX IF NOT EXISTS idx_core_transcripts_status  ON public.core_transcripts (status);

-- =============================================================================
-- 2. BẬT RLS (chỉ tài khoản đã đăng nhập mới đọc/ghi; server sync dùng service_role)
-- =============================================================================
ALTER TABLE public.core_transcripts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS core_transcripts_select_auth ON public.core_transcripts;
DROP POLICY IF EXISTS core_transcripts_write_auth  ON public.core_transcripts;

CREATE POLICY core_transcripts_select_auth
  ON public.core_transcripts FOR SELECT TO authenticated USING (true);

CREATE POLICY core_transcripts_write_auth
  ON public.core_transcripts FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- =============================================================================
-- 3. HÀM CHUẨN HÓA KỲ TỪ subject_semester (vd: 'Fall 2025' / 'Sep-25' -> 'Sep-25')
-- =============================================================================
CREATE OR REPLACE FUNCTION public.parse_transcript_term_code(p_raw text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v text := lower(btrim(coalesce(p_raw, '')));
  v_m text[];
  v_yy text;
BEGIN
  IF v = '' THEN
    RETURN NULL;
  END IF;

  -- Dạng 'Jan-25', 'May-25', 'Sep-25' hoặc 'Sep 2025'
  v_m := regexp_match(v, '^(jan|feb|may|sep|oct|spring|summer|fall|autumn)[\s\-_]*(\d{2}|\d{4})$');
  IF v_m IS NOT NULL THEN
    v_yy := right(v_m[2], 2);
    IF v_m[1] IN ('jan', 'feb', 'spring') THEN RETURN 'Jan-' || v_yy; END IF;
    IF v_m[1] IN ('may', 'summer') THEN RETURN 'May-' || v_yy; END IF;
    IF v_m[1] IN ('sep', 'oct', 'fall', 'autumn') THEN RETURN 'Sep-' || v_yy; END IF;
  END IF;

  -- Dạng '2025 Fall' / '2026-Spring'
  v_m := regexp_match(v, '^(\d{4})[\s\-_]*(spring|summer|fall|autumn|jan|may|sep)$');
  IF v_m IS NOT NULL THEN
    v_yy := right(v_m[1], 2);
    IF v_m[2] IN ('jan', 'spring') THEN RETURN 'Jan-' || v_yy; END IF;
    IF v_m[2] IN ('may', 'summer') THEN RETURN 'May-' || v_yy; END IF;
    IF v_m[2] IN ('sep', 'fall', 'autumn') THEN RETURN 'Sep-' || v_yy; END IF;
  END IF;

  RETURN NULL;
END;
$$;

-- =============================================================================
-- 4. BACKFILL MỘT LẦN TỪ BẢNG NỀN HIỆN CÓ (CHỈ CHẠY KHI core_transcripts RỖNG)
--    An toàn khi re-run: không ghi đè hoặc nhân đôi dữ liệu đã sync.
-- =============================================================================
DO $$
BEGIN
  IF to_regclass('public.aca_trans') IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.core_transcripts LIMIT 1) THEN
    INSERT INTO public.core_transcripts (
      student_code,
      student_login,
      full_name,
      term_code,
      category,
      row_no,
      subject_code,
      subject_name,
      credit_points,
      mark_numeric,
      mark_raw,
      status,
      subject_semester,
      enrollment_attempt,
      updated_at
    )
    SELECT
      cs.student_code,
      lower(nullif(btrim(a."user"), '')) AS student_login,
      coalesce(nullif(btrim(a.name), ''), cs.full_name) AS full_name,
      public.parse_transcript_term_code(a.subject_semester) AS term_code,
      coalesce(upper(nullif(btrim(a.category), '')), 'UNKNOWN') AS category,
      public.try_parse_int(a.no) AS row_no,
      upper(btrim(a.unit_code)) AS subject_code,
      coalesce(nullif(btrim(a.unit_name), ''), '') AS subject_name,
      public.try_parse_numeric(a.credit_points) AS credit_points,
      public.try_parse_numeric(a.mark) AS mark_numeric,
      nullif(btrim(a.mark), '') AS mark_raw,
      coalesce(nullif(btrim(a.status), ''), '--') AS status,
      nullif(btrim(a.subject_semester), '') AS subject_semester,
      public.try_parse_int(a.no_of_enrollment) AS enrollment_attempt,
      coalesce(a.updated_at, now()) AS updated_at
    FROM public.aca_trans a
    JOIN public.core_students cs
      ON cs.student_code = upper(nullif(btrim(a.std_id_vn), ''))
      OR (
        nullif(btrim(a.std_id_vn), '') IS NULL
        AND lower(nullif(btrim(a."user"), '')) = cs.student_login
      )
    WHERE nullif(btrim(a.unit_code), '') IS NOT NULL
      AND upper(btrim(a.unit_code)) NOT IN ('NO.', 'UNIT CODE', '--', 'NAN');
  END IF;
END $$;

-- =============================================================================
-- 5. CẬP NHẬT VIEW v_transcripts TRỎ SANG public.core_transcripts
--    (Giữ tương thích nếu có báo cáo BI/Excel bên ngoài đọc v_transcripts)
-- =============================================================================
CREATE OR REPLACE VIEW public.v_transcripts AS
SELECT
  t.id,
  t.student_login,
  t.student_code,
  t.full_name,
  t.category,
  t.subject_code,
  t.subject_name,
  t.credit_points,
  t.mark_numeric,
  t.mark_raw,
  t.status,
  t.subject_semester,
  t.enrollment_attempt,
  t.updated_at
FROM public.core_transcripts t;

-- =============================================================================
-- KIỂM TRA NHANH SAU KHI CHẠY BƯỚC 3:
--   SELECT count(*) AS total_rows, count(DISTINCT student_code) AS students
--   FROM public.core_transcripts;
--
--   SELECT term_code, count(*) FROM public.core_transcripts
--   GROUP BY term_code ORDER BY term_code DESC NULLS LAST;
--
--   SELECT * FROM public.core_transcripts LIMIT 20;
-- =============================================================================
