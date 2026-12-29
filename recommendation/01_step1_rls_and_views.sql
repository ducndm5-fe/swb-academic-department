-- =============================================================================
-- BƯỚC 1: SIẾT QUYỀN TRUY CẬP (RLS) + BẢNG KỲ HỌC CHUẨN + COMPATIBILITY VIEWS
-- Dự án: Swinburne Vietnam (Danang) — Academic Operations
-- Tính chất: AN TOÀN, KHÔNG XÓA / KHÔNG SỬA CỘT CÁC BẢNG CŨ, APP VẪN CHẠY BÌNH THƯỜNG
--
-- HƯỚNG DẪN CHẠY:
--   1. Mở Supabase Dashboard → SQL Editor
--   2. Chạy từng khối (hoặc chạy cả file) — có thể chạy lại nhiều lần (idempotent)
--   3. Kiểm tra lại mục LƯU Ý ở khối GCED Survey & GCED Lecturer Portal trước khi chạy
-- =============================================================================

-- =============================================================================
-- PHẦN 1A: HÀM TIỆN ÍCH CHUẨN HÓA (dùng chung cho Bước 1 & Bước 2)
-- =============================================================================

CREATE OR REPLACE FUNCTION public.try_parse_numeric(p_val text)
RETURNS numeric
LANGUAGE plpgsql
IMMUTABLE
AS $$
BEGIN
  IF p_val IS NULL OR btrim(p_val) = '' OR btrim(p_val) IN ('--', '-', 'N/A', 'n/a', 'nan', 'None') THEN
    RETURN NULL;
  END IF;
  RETURN replace(btrim(p_val), ',', '.')::numeric;
EXCEPTION WHEN OTHERS THEN
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.try_parse_int(p_val text)
RETURNS integer
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_num numeric;
BEGIN
  v_num := public.try_parse_numeric(p_val);
  IF v_num IS NULL THEN
    RETURN NULL;
  END IF;
  RETURN trunc(v_num)::integer;
EXCEPTION WHEN OTHERS THEN
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.norm_season(p_semester text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN lower(btrim(coalesce(p_semester, ''))) IN ('spring', 'sp', 'jan')
      OR lower(coalesce(p_semester, '')) LIKE '%spring%'
      OR lower(coalesce(p_semester, '')) LIKE '%jan%' THEN 'Spring'
    WHEN lower(btrim(coalesce(p_semester, ''))) IN ('summer', 'su', 'may')
      OR lower(coalesce(p_semester, '')) LIKE '%summer%'
      OR lower(coalesce(p_semester, '')) LIKE '%may%' THEN 'Summer'
    WHEN lower(btrim(coalesce(p_semester, ''))) IN ('fall', 'autumn', 'fa', 'sep')
      OR lower(coalesce(p_semester, '')) LIKE '%fall%'
      OR lower(coalesce(p_semester, '')) LIKE '%autumn%'
      OR lower(coalesce(p_semester, '')) LIKE '%sep%' THEN 'Fall'
    ELSE initcap(btrim(coalesce(p_semester, '')))
  END;
$$;

CREATE OR REPLACE FUNCTION public.norm_term_code(p_semester text, p_year integer)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN p_year IS NULL OR p_year <= 0 THEN NULL
    WHEN public.norm_season(p_semester) = 'Spring' THEN 'Jan-' || right(p_year::text, 2)
    WHEN public.norm_season(p_semester) = 'Summer' THEN 'May-' || right(p_year::text, 2)
    WHEN public.norm_season(p_semester) = 'Fall'   THEN 'Sep-' || right(p_year::text, 2)
    ELSE NULL
  END;
$$;

-- Chuẩn hóa handle giảng viên/nhân sự (bỏ phần ": 36", "(36)", email domain)
CREATE OR REPLACE FUNCTION public.norm_handle(p_raw text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v text;
BEGIN
  v := lower(btrim(coalesce(p_raw, '')));
  IF v = '' OR v IN ('-', 'na', 'n/a', 'tba', 'tbd', 'none', 'null') THEN
    RETURN NULL;
  END IF;
  -- Bỏ phần sau dấu '@' nếu là email
  v := split_part(v, '@', 1);
  -- Bỏ số buổi/giờ kiểu ": 36", "= 36", "(36)", " - 36"
  v := regexp_replace(v, '\s*[:=\(]\s*\d+.*$', '', 'g');
  v := regexp_replace(v, '\s+-\s*\d+\s*$', '', 'g');
  v := regexp_replace(v, '[^a-z0-9._-]', '', 'g');
  IF v = '' THEN
    RETURN NULL;
  END IF;
  RETURN v;
END;
$$;

-- =============================================================================
-- PHẦN 1B: SIẾT QUYỀN TRUY CẬP (RLS) CHO CÁC BẢNG CHÍNH
-- Mục tiêu: Dữ liệu sinh viên (CCCD, SĐT, email phụ huynh, bảng điểm...) chỉ
-- tài khoản đã đăng nhập (authenticated) mới đọc/ghi được.
-- Script Python vẫn chạy bình thường vì dùng SUPABASE_SERVICE_ROLE_KEY (vượt RLS).
-- =============================================================================

-- 1. Nhóm dữ liệu sinh viên & đào tạo nhạy cảm (chỉ authenticated SELECT)
DO $$
DECLARE
  t text;
  read_only_tables text[] := ARRAY[
    'std_stt',
    'std_inf',
    'std_list',
    'aca_trans',
    'exemption',
    'preterm_fail',
    'course_list',
    'sched_list',
    'attendance',
    'lecturer'
  ];
BEGIN
  FOREACH t IN ARRAY read_only_tables LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
      -- Xóa policy mở quá rộng cũ
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'allow_read_' || t, t);
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'anon read ' || t, t);
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'auth_read_' || t, t);
      -- Chỉ tài khoản đã đăng nhập mới được đọc
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (true)',
        'auth_read_' || t, t
      );
    END IF;
  END LOOP;
END $$;

-- 2. Nhóm bảng sync_log (chỉ authenticated đọc, service_role ghi)
DO $$
BEGIN
  IF to_regclass('public.sync_log') IS NOT NULL THEN
    ALTER TABLE public.sync_log ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS auth_read_sync_log ON public.sync_log;
    CREATE POLICY auth_read_sync_log
      ON public.sync_log FOR SELECT TO authenticated USING (true);
  END IF;
END $$;

-- 3. Khóa kín bảng mật khẩu admin khảo sát (chỉ service_role / backend mới truy cập)
DO $$
BEGIN
  IF to_regclass('public.gced_survey_admin_credentials') IS NOT NULL THEN
    ALTER TABLE public.gced_survey_admin_credentials ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS gced_survey_admin_credentials_service_policy
      ON public.gced_survey_admin_credentials;
    DROP POLICY IF EXISTS deny_all_client_admin_creds
      ON public.gced_survey_admin_credentials;
    CREATE POLICY deny_all_client_admin_creds
      ON public.gced_survey_admin_credentials
      FOR ALL TO anon, authenticated
      USING (false)
      WITH CHECK (false);
  END IF;
END $$;

-- 4. Bảng staff: chỉ authenticated đọc; việc sửa/xóa giới hạn cho role = admin/super_admin
-- Dùng hàm SECURITY DEFINER để tránh lỗi đệ quy RLS khi policy tự đọc lại bảng staff
CREATE OR REPLACE FUNCTION public.is_admin_staff()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.staff s
    WHERE lower(s.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
      AND lower(coalesce(s.role, '')) IN ('admin', 'super_admin')
      AND coalesce(s.is_active, true) = true
  );
$$;

DO $$
BEGIN
  IF to_regclass('public.staff') IS NOT NULL THEN
    ALTER TABLE public.staff ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "Staff can read" ON public.staff;
    DROP POLICY IF EXISTS "Authenticated can manage staff" ON public.staff;
    DROP POLICY IF EXISTS staff_select_auth ON public.staff;
    DROP POLICY IF EXISTS staff_manage_admin ON public.staff;

    CREATE POLICY staff_select_auth
      ON public.staff FOR SELECT TO authenticated
      USING (true);

    -- Nếu bạn muốn cho mọi nhân viên đăng nhập sửa staff thì đổi điều kiện dưới thành (true)
    CREATE POLICY staff_manage_admin
      ON public.staff FOR ALL TO authenticated
      USING (public.is_admin_staff())
      WITH CHECK (public.is_admin_staff());
  END IF;
END $$;

-- 5. Nhóm bảng nghiệp vụ nội bộ (chỉ authenticated mới đọc/ghi — chặn anon)
DO $$
DECLARE
  t text;
  ops_tables text[] := ARRAY[
    'class_arrangement',
    'exam_schedules',
    'exam_evidences',
    'roll_call_evidences',
    'ne_plans',
    'hq_duty_roster',
    'vov_exemptions',
    'added_courses',
    'closed_courses',
    'canvas_access_staff',
    'canvas_access_courses',
    'canvas_access_entries',
    'teaching_reports',
    'teaching_report_sessions',
    'teaching_adjustments',
    'teaching_deductions',
    'teaching_manual_sessions'
  ];
  pol record;
BEGIN
  FOREACH t IN ARRAY ops_tables LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
      -- Gỡ các policy PUBLIC cũ (vì role mặc định PUBLIC bao gồm cả anon!)
      FOR pol IN
        SELECT policyname
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = t
          AND ('public' = ANY(roles) OR 'anon' = ANY(roles))
      LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol.policyname, t);
      END LOOP;

      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_auth_all', t);
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (true) WITH CHECK (true)',
        t || '_auth_all', t
      );
    END IF;
  END LOOP;
END $$;

-- 6. Bài viết & danh mục Portal (cho khách xem bài đã publish, chỉ authenticated được sửa)
DO $$
BEGIN
  IF to_regclass('public.categories') IS NOT NULL THEN
    ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "Allow public read access to categories" ON public.categories;
    DROP POLICY IF EXISTS "Allow public insert categories" ON public.categories;
    DROP POLICY IF EXISTS "Allow public update categories" ON public.categories;
    DROP POLICY IF EXISTS "Allow public delete categories" ON public.categories;
    DROP POLICY IF EXISTS categories_select_all ON public.categories;
    DROP POLICY IF EXISTS categories_write_auth ON public.categories;

    CREATE POLICY categories_select_all
      ON public.categories FOR SELECT TO anon, authenticated USING (true);
    CREATE POLICY categories_write_auth
      ON public.categories FOR ALL TO authenticated USING (true) WITH CHECK (true);
  END IF;

  IF to_regclass('public.posts') IS NOT NULL THEN
    ALTER TABLE public.posts ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS "Allow public read access to published posts" ON public.posts;
    DROP POLICY IF EXISTS "Allow public insert posts" ON public.posts;
    DROP POLICY IF EXISTS "Allow public update posts" ON public.posts;
    DROP POLICY IF EXISTS "Allow public delete posts" ON public.posts;
    DROP POLICY IF EXISTS posts_select_published_or_auth ON public.posts;
    DROP POLICY IF EXISTS posts_write_auth ON public.posts;

    CREATE POLICY posts_select_published_or_auth
      ON public.posts FOR SELECT TO anon, authenticated
      USING (status = 'published' OR auth.role() = 'authenticated');
    CREATE POLICY posts_write_auth
      ON public.posts FOR ALL TO authenticated USING (true) WITH CHECK (true);
  END IF;
END $$;

-- 7. LƯU Ý CHO CÁC BẢNG GCED SURVEY & GCED LECTURER PORTAL
-- Các bảng này có thể đang được sinh viên/giảng viên truy cập không qua Supabase Auth.
-- Chỉ bỏ comment khối bên dưới nếu bạn CHẮC CHẮN app giảng viên đã đăng nhập Supabase Auth:
/*
DO $$
DECLARE
  t text;
  gced_tables text[] := ARRAY[
    'gced_student_weekly_reports',
    'gced_class_weekly_reports',
    'gced_tutoring_bookings',
    'gced_cod_bookings',
    'gced_logistics_requests',
    'gced_lecturer_roles'
  ];
  pol record;
BEGIN
  FOREACH t IN ARRAY gced_tables LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
      FOR pol IN
        SELECT policyname FROM pg_policies
        WHERE schemaname = 'public' AND tablename = t
          AND ('public' = ANY(roles) OR 'anon' = ANY(roles))
      LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol.policyname, t);
      END LOOP;
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (true) WITH CHECK (true)',
        t || '_auth_all', t
      );
    END IF;
  END LOOP;
END $$;
*/

-- Riêng bảng khảo sát công khai: sinh viên CHỈ nên được đọc form đang mở + gửi submission (không được xóa/sửa form)
-- (Mở comment nếu app khảo sát của bạn không sửa form từ phía anon)
/*
ALTER TABLE public.gced_survey_submissions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS gced_survey_submissions_all_policy ON public.gced_survey_submissions;
CREATE POLICY gced_survey_submissions_insert_public
  ON public.gced_survey_submissions FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY gced_survey_submissions_read_auth
  ON public.gced_survey_submissions FOR SELECT TO authenticated USING (true);
CREATE POLICY gced_survey_submissions_write_auth
  ON public.gced_survey_submissions FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY gced_survey_submissions_delete_auth
  ON public.gced_survey_submissions FOR DELETE TO authenticated USING (true);
*/

-- =============================================================================
-- PHẦN 1C: BẢNG KỲ HỌC CHUẨN DUY NHẤT (public.terms)
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.terms (
  term_code text PRIMARY KEY,                      -- vd: 'Sep-26', 'Jan-27', 'May-26'
  semester text NOT NULL CHECK (semester IN ('Spring', 'Summer', 'Fall')),
  year integer NOT NULL CHECK (year BETWEEN 2018 AND 2040),
  term_label text NOT NULL,                        -- vd: 'Fall2026' (khớp text trên swin360)
  sort_order integer NOT NULL,                     -- vd: 202609 để ORDER BY chuẩn
  swin360_term_id text,                            -- lưu id term_id trên swin360
  is_current boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (semester, year)
);

ALTER TABLE public.terms ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS terms_select_auth ON public.terms;
DROP POLICY IF EXISTS terms_write_auth ON public.terms;
CREATE POLICY terms_select_auth ON public.terms FOR SELECT TO authenticated USING (true);
CREATE POLICY terms_write_auth ON public.terms FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- Tự nạp mọi kỳ học đang có trong course_list + các kỳ thông dụng
WITH raw_terms AS (
  SELECT DISTINCT
    public.norm_season(semester) AS semester,
    year
  FROM public.course_list
  WHERE semester IS NOT NULL AND year IS NOT NULL
  UNION
  VALUES
    ('Summer', 2025), ('Fall', 2025),
    ('Spring', 2026), ('Summer', 2026), ('Fall', 2026),
    ('Spring', 2027)
)
INSERT INTO public.terms (term_code, semester, year, term_label, sort_order)
SELECT
  public.norm_term_code(rt.semester, rt.year),
  rt.semester,
  rt.year,
  rt.semester || rt.year::text,
  rt.year * 100 + CASE rt.semester
    WHEN 'Spring' THEN 1
    WHEN 'Summer' THEN 5
    WHEN 'Fall'   THEN 9
    ELSE 0
  END
FROM raw_terms rt
WHERE public.norm_term_code(rt.semester, rt.year) IS NOT NULL
ON CONFLICT (term_code) DO NOTHING;

-- =============================================================================
-- PHẦN 1D: CÁC SQL VIEW CHUẨN HÓA (KHÔNG ĐỤNG ĐẾN BẢNG CŨ!)
-- App mới hoặc Power BI/Excel có thể đọc thẳng các view này với tên cột sạch sẽ.
-- =============================================================================

-- 1. v_students: Gộp std_stt + std_inf, đồng nhất student_code / student_login / cccd
CREATE OR REPLACE VIEW public.v_students AS
WITH stt AS (
  SELECT DISTINCT ON (upper(btrim(student_code)))
    upper(btrim(student_code)) AS student_code,
    lower(btrim(student_login)) AS student_login,
    nullif(btrim(student_code_au), '') AS student_code_au,
    nullif(btrim(full_name), '') AS full_name,
    dob,
    nullif(btrim(gender), '') AS gender,
    nullif(btrim(cccd), '') AS cccd,
    nullif(btrim(personal_email), '') AS personal_email,
    nullif(btrim(course_intake), '') AS course_intake,
    nullif(btrim(major_intake), '') AS major_intake,
    nullif(btrim(intake_gc), '') AS intake_gc,
    nullif(btrim(intake), '') AS intake,
    nullif(btrim(intake_course), '') AS intake_course,
    nullif(btrim(change_status_term), '') AS change_status_term,
    nullif(btrim(semester_return), '') AS semester_return,
    nullif(btrim(scholarship), '') AS scholarship,
    total_credit,
    total_credit_complete,
    semester_credit,
    total_group,
    semester_group,
    nullif(btrim(status), '') AS status,
    nullif(btrim(date_change), '') AS date_change,
    nullif(btrim(description), '') AS description
  FROM public.std_stt
  WHERE nullif(btrim(student_code), '') IS NOT NULL
  ORDER BY upper(btrim(student_code)), id DESC
),
inf AS (
  SELECT DISTINCT ON (upper(btrim(student_code)))
    upper(btrim(student_code)) AS student_code,
    nullif(btrim(student_code_au), '') AS student_code_au,
    nullif(btrim(full_name), '') AS full_name,
    dob,
    nullif(btrim(gender), '') AS gender,
    nullif(btrim(ccid), '') AS cccd,
    nullif(btrim(email), '') AS email_fpt,
    nullif(btrim(personal_email), '') AS personal_email,
    nullif(btrim(phone_student), '') AS phone_student,
    nullif(btrim(phone_parent), '') AS phone_parent,
    nullif(btrim(parent_email1), '') AS parent_email,
    nullif(btrim(address), '') AS address,
    nullif(btrim(curriculum), '') AS curriculum,
    nullif(btrim(course), '') AS course_inf,
    nullif(btrim(major), '') AS major_inf,
    nullif(btrim(scholarship), '') AS scholarship,
    nullif(btrim(status), '') AS status
  FROM public.std_inf
  WHERE nullif(btrim(student_code), '') IS NOT NULL
  ORDER BY upper(btrim(student_code)), id DESC
)
SELECT
  coalesce(s.student_code, i.student_code) AS student_code,
  s.student_login,
  coalesce(s.student_code_au, i.student_code_au) AS student_code_au,
  coalesce(s.full_name, i.full_name) AS full_name,
  coalesce(s.dob, i.dob) AS dob,
  coalesce(s.gender, i.gender) AS gender,
  coalesce(s.cccd, i.cccd) AS cccd,
  i.email_fpt,
  coalesce(s.personal_email, i.personal_email) AS personal_email,
  i.phone_student,
  i.phone_parent,
  i.parent_email,
  i.address,
  i.curriculum,
  coalesce(s.course_intake, i.course_inf) AS course_intake,
  coalesce(s.major_intake, i.major_inf) AS major_intake,
  s.intake,
  s.intake_course,
  s.intake_gc,
  coalesce(s.scholarship, i.scholarship) AS scholarship,
  coalesce(s.status, i.status) AS status,
  s.change_status_term,
  s.semester_return,
  s.date_change,
  s.total_credit,
  s.total_credit_complete,
  s.semester_credit,
  s.total_group,
  s.semester_group,
  s.description
FROM stt s
FULL OUTER JOIN inf i ON i.student_code = s.student_code;

-- 2. v_people: Gộp lecturer + staff + canvas_access_staff + gced_survey_lecturers theo handle
CREATE OR REPLACE VIEW public.v_people AS
WITH lec AS (
  SELECT DISTINCT ON (public.norm_handle(local_user))
    public.norm_handle(local_user) AS handle,
    nullif(btrim(full_name), '') AS full_name,
    nullif(btrim(email), '') AS email_primary,
    nullif(btrim(email_au), '') AS email_swin,
    nullif(btrim(email_fpt), '') AS email_fpt,
    nullif(btrim(major), '') AS major,
    nullif(btrim(phone), '') AS phone,
    nullif(btrim(title), '') AS title,
    nullif(btrim(academic_rank), '') AS academic_rank,
    nullif(btrim(rate), '') AS rate,
    nullif(btrim(fulltime_parttime), '') AS employment_type,
    total_teaching_hours,
    nullif(btrim(cv), '') AS cv_url
  FROM public.lecturer
  WHERE public.norm_handle(local_user) IS NOT NULL
  ORDER BY public.norm_handle(local_user), id DESC
),
stf AS (
  SELECT DISTINCT ON (public.norm_handle(email))
    public.norm_handle(email) AS handle,
    nullif(btrim(full_name), '') AS full_name,
    nullif(btrim(email), '') AS email_fe,
    nullif(btrim(google_email), '') AS google_email,
    nullif(btrim(role), '') AS staff_role,
    coalesce(is_active, true) AS is_active
  FROM public.staff
  WHERE public.norm_handle(email) IS NOT NULL
  ORDER BY public.norm_handle(email), updated_at DESC NULLS LAST
),
cv AS (
  SELECT DISTINCT ON (public.norm_handle(handle))
    public.norm_handle(handle) AS handle,
    nullif(btrim(full_name), '') AS full_name,
    nullif(btrim(email_fe), '') AS email_fe,
    nullif(btrim(email_swin), '') AS email_swin,
    coalesce(is_active, true) AS is_active,
    coalesce(display_order, 0) AS display_order
  FROM public.canvas_access_staff
  WHERE public.norm_handle(handle) IS NOT NULL
  ORDER BY public.norm_handle(handle), updated_at DESC NULLS LAST
),
all_handles AS (
  SELECT handle FROM lec
  UNION SELECT handle FROM stf
  UNION SELECT handle FROM cv
)
SELECT
  h.handle,
  coalesce(l.full_name, s.full_name, c.full_name) AS full_name,
  coalesce(l.email_primary, l.email_fpt, s.email_fe, c.email_fe) AS email_primary,
  coalesce(l.email_fpt, s.email_fe, c.email_fe) AS email_fpt,
  coalesce(c.email_swin, l.email_swin) AS email_swin,
  l.major,
  l.phone,
  l.title,
  l.academic_rank,
  l.employment_type,
  l.total_teaching_hours,
  l.cv_url,
  (l.handle IS NOT NULL) AS is_lecturer,
  (s.handle IS NOT NULL) AS is_staff,
  s.staff_role,
  (c.handle IS NOT NULL) AS is_canvas_tracked,
  coalesce(s.is_active, c.is_active, true) AS is_active
FROM all_handles h
LEFT JOIN lec l ON l.handle = h.handle
LEFT JOIN stf s ON s.handle = h.handle
LEFT JOIN cv c ON c.handle = h.handle;

-- 3. v_course_offerings: Chuẩn hóa term_code cho course_list
CREATE OR REPLACE VIEW public.v_course_offerings AS
SELECT
  cl.id,
  public.norm_term_code(cl.semester, cl.year) AS term_code,
  public.norm_season(cl.semester) AS semester,
  cl.year,
  nullif(btrim(cl.class_name), '') AS class_name,
  upper(nullif(btrim(cl.subject_code), '')) AS subject_code,
  nullif(btrim(cl.subject_name), '') AS subject_name,
  nullif(btrim(cl.block), '') AS block,
  nullif(btrim(cl.blended), '') AS blended,
  nullif(btrim(cl.slot), '') AS slot,
  cl.lecturers AS lecturers_raw,
  coalesce(cl.number_of_student, 0) AS number_of_student,
  coalesce(cl.fail, 0) AS fail_count,
  cl.start_day,
  cl.end_day
FROM public.course_list cl;

-- 4. v_class_lecturers: Tự tách chuỗi "landh4: 36, ducndm5 (18)" thành từng dòng sạch
CREATE OR REPLACE VIEW public.v_class_lecturers AS
SELECT DISTINCT
  cl.id AS course_list_id,
  public.norm_term_code(cl.semester, cl.year) AS term_code,
  btrim(cl.class_name) AS class_name,
  upper(nullif(btrim(cl.subject_code), '')) AS subject_code,
  public.norm_handle(tok) AS lecturer_handle,
  public.try_parse_numeric(substring(tok FROM '[:=\(]\s*(\d+(?:[.,]\d+)?)')) AS allocated_hours
FROM public.course_list cl,
LATERAL regexp_split_to_table(coalesce(cl.lecturers, ''), '[,;/|\n]+') AS tok
WHERE public.norm_handle(tok) IS NOT NULL;

-- 5. v_transcripts: Đồng nhất tên cột và ép kiểu số an toàn cho aca_trans
CREATE OR REPLACE VIEW public.v_transcripts AS
SELECT
  a.id,
  lower(nullif(btrim(a."user"), '')) AS student_login,
  upper(nullif(btrim(a.std_id_vn), '')) AS student_code,
  nullif(btrim(a.name), '') AS full_name,
  upper(nullif(btrim(a.category), '')) AS category,
  upper(nullif(btrim(a.unit_code), '')) AS subject_code,
  nullif(btrim(a.unit_name), '') AS subject_name,
  public.try_parse_numeric(a.credit_points) AS credit_points,
  public.try_parse_numeric(a.mark) AS mark_numeric,
  nullif(btrim(a.mark), '') AS mark_raw,
  nullif(btrim(a.status), '') AS status,
  nullif(btrim(a.subject_semester), '') AS subject_semester,
  public.try_parse_int(a.no_of_enrollment) AS enrollment_attempt,
  a.updated_at
FROM public.aca_trans a;

-- =============================================================================
-- KIỂM TRA NHANH SAU KHI CHẠY BƯỚC 1:
--   SELECT count(*) FROM public.terms;
--   SELECT count(*) FROM public.v_students;
--   SELECT count(*) FROM public.v_people;
--   SELECT * FROM public.v_class_lecturers LIMIT 20;
--   SELECT * FROM public.v_transcripts LIMIT 20;
-- =============================================================================
