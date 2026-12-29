-- =============================================================================
-- BƯỚC 2: BỘ KHUNG LÕI 5 BẢNG MASTER + BẢNG NỐI GIẢNG VIÊN (core_*)
-- Dự án: Swinburne Vietnam (Danang) — Academic Operations
-- Yêu cầu: Đã chạy xong file 01_step1_rls_and_views.sql
-- Tính chất:
--   • CHỈ TẠO BẢNG MỚI (core_*) VÀ CHÉP DỮ LIỆU TỪ BẢNG CŨ SANG (backfill).
--   • KHÔNG XÓA / KHÔNG ĐỔI TÊN BẢNG CŨ → app hiện tại vẫn hoạt động 100%.
--   • Có thể chạy lại nhiều lần an toàn (idempotent: ON CONFLICT DO UPDATE).
-- =============================================================================

-- =============================================================================
-- 1. core_students — Nguồn chân lý duy nhất cho hồ sơ sinh viên
--    (Gộp std_stt + std_inf, giải quyết trùng cột & lệch tên cccd/ccid)
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.core_students (
  student_code text PRIMARY KEY,                   -- vd: 'SWD00124'
  student_login text UNIQUE,                       -- vd: 'ducndmswd00124'
  student_code_au text,                            -- vd: '104224477'
  full_name text,
  dob date,
  gender text,
  cccd text,
  email_fpt text,
  personal_email text,
  phone_student text,
  phone_parent text,
  parent_email text,
  address text,
  curriculum text,
  course_intake text,
  major_intake text,
  intake text,
  intake_course text,
  intake_gc text,
  scholarship text,
  status text,
  change_status_term text,
  semester_return text,
  date_change text,
  total_credit numeric,
  total_credit_complete numeric,
  semester_credit numeric,
  total_group integer,
  semester_group integer,
  description text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_core_students_status ON public.core_students (status);
CREATE INDEX IF NOT EXISTS idx_core_students_intake ON public.core_students (intake_course);
CREATE INDEX IF NOT EXISTS idx_core_students_login  ON public.core_students (student_login);

-- =============================================================================
-- 2. core_people — Nguồn chân lý duy nhất cho Giảng viên & Nhân sự
--    (Gộp lecturer + staff + canvas_access_staff + gced_survey_lecturers)
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.core_people (
  handle text PRIMARY KEY,                         -- vd: 'ducndm5', 'landh4'
  full_name text,
  email_primary text,
  email_fpt text,
  email_swin text,
  major text,
  phone text,
  title text,
  academic_rank text,
  rate text,
  employment_type text,
  total_teaching_hours numeric,
  cv_url text,
  is_lecturer boolean NOT NULL DEFAULT false,
  is_staff boolean NOT NULL DEFAULT false,
  staff_role text,
  is_canvas_tracked boolean NOT NULL DEFAULT false,
  display_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_core_people_roles ON public.core_people (is_lecturer, is_staff, is_active);

-- =============================================================================
-- 3. core_courses — Danh mục môn học duy nhất (không lặp theo từng lớp)
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.core_courses (
  subject_code text PRIMARY KEY,                   -- vd: 'MDA10008', 'COS20019'
  subject_name text NOT NULL DEFAULT '',
  major text,                                      -- vd: 'BUS', 'CS', 'MCMN', 'GCED', 'VOV'
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_core_courses_major ON public.core_courses (major);

-- =============================================================================
-- 4. core_class_offerings — Các lớp mở theo từng kỳ (liên kết FK chuẩn)
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.core_class_offerings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  term_code text NOT NULL REFERENCES public.terms (term_code) ON UPDATE CASCADE,
  class_name text NOT NULL,
  subject_code text REFERENCES public.core_courses (subject_code) ON UPDATE CASCADE,
  block text,
  blended text,
  slot text,
  number_of_student integer NOT NULL DEFAULT 0,
  fail_count integer NOT NULL DEFAULT 0,
  start_day date,
  end_day date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (term_code, class_name)
);

CREATE INDEX IF NOT EXISTS idx_core_offerings_term    ON public.core_class_offerings (term_code);
CREATE INDEX IF NOT EXISTS idx_core_offerings_subject ON public.core_class_offerings (subject_code);

-- =============================================================================
-- 5. core_class_lecturers — Bảng nối Lớp ↔ Giảng viên (chấm dứt lỗi dính ": 36")
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.core_class_lecturers (
  offering_id uuid NOT NULL REFERENCES public.core_class_offerings (id) ON DELETE CASCADE,
  lecturer_handle text NOT NULL REFERENCES public.core_people (handle) ON UPDATE CASCADE,
  allocated_hours numeric,                         -- tách riêng số giờ/buổi khỏi tên GV
  role text NOT NULL DEFAULT 'lecturer',           -- vd: 'lecturer' | 'co_lecturer' | 'ta'
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (offering_id, lecturer_handle)
);

CREATE INDEX IF NOT EXISTS idx_core_class_lecturers_handle
  ON public.core_class_lecturers (lecturer_handle);

-- =============================================================================
-- BẬT RLS CHO TẤT CẢ BẢNG core_* (chỉ authenticated truy cập)
-- =============================================================================
DO $$
DECLARE
  t text;
  core_tables text[] := ARRAY[
    'core_students',
    'core_people',
    'core_courses',
    'core_class_offerings',
    'core_class_lecturers'
  ];
BEGIN
  FOREACH t IN ARRAY core_tables LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_select_auth', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_write_auth', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (true)',
      t || '_select_auth', t
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (true) WITH CHECK (true)',
      t || '_write_auth', t
    );
  END LOOP;
END $$;

-- =============================================================================
-- BACKFILL (CHÉP DỮ LIỆU TỪ BẢNG CŨ SANG core_* — KHÔNG MẤT DỮ LIỆU CŨ)
-- =============================================================================

-- 1. Backfill core_students từ v_students
INSERT INTO public.core_students (
  student_code, student_login, student_code_au, full_name, dob, gender, cccd,
  email_fpt, personal_email, phone_student, phone_parent, parent_email, address,
  curriculum, course_intake, major_intake, intake, intake_course, intake_gc,
  scholarship, status, change_status_term, semester_return, date_change,
  total_credit, total_credit_complete, semester_credit, total_group, semester_group,
  description, updated_at
)
SELECT
  v.student_code,
  CASE
    -- tránh đụng UNIQUE nếu hiếm khi 2 mã SV có cùng login
    WHEN count(*) OVER (PARTITION BY v.student_login) = 1 THEN v.student_login
    ELSE NULL
  END AS student_login,
  v.student_code_au, v.full_name, v.dob, v.gender, v.cccd,
  v.email_fpt, v.personal_email, v.phone_student, v.phone_parent, v.parent_email, v.address,
  v.curriculum, v.course_intake, v.major_intake, v.intake, v.intake_course, v.intake_gc,
  v.scholarship, v.status, v.change_status_term, v.semester_return, v.date_change,
  v.total_credit, v.total_credit_complete, v.semester_credit, v.total_group, v.semester_group,
  v.description, now()
FROM public.v_students v
WHERE v.student_code IS NOT NULL
ON CONFLICT (student_code) DO UPDATE SET
  student_login         = coalesce(EXCLUDED.student_login, public.core_students.student_login),
  student_code_au       = coalesce(EXCLUDED.student_code_au, public.core_students.student_code_au),
  full_name             = coalesce(EXCLUDED.full_name, public.core_students.full_name),
  dob                   = coalesce(EXCLUDED.dob, public.core_students.dob),
  gender                = coalesce(EXCLUDED.gender, public.core_students.gender),
  cccd                  = coalesce(EXCLUDED.cccd, public.core_students.cccd),
  email_fpt             = coalesce(EXCLUDED.email_fpt, public.core_students.email_fpt),
  personal_email        = coalesce(EXCLUDED.personal_email, public.core_students.personal_email),
  phone_student         = coalesce(EXCLUDED.phone_student, public.core_students.phone_student),
  phone_parent          = coalesce(EXCLUDED.phone_parent, public.core_students.phone_parent),
  parent_email          = coalesce(EXCLUDED.parent_email, public.core_students.parent_email),
  address               = coalesce(EXCLUDED.address, public.core_students.address),
  curriculum            = coalesce(EXCLUDED.curriculum, public.core_students.curriculum),
  course_intake         = coalesce(EXCLUDED.course_intake, public.core_students.course_intake),
  major_intake          = coalesce(EXCLUDED.major_intake, public.core_students.major_intake),
  intake                = coalesce(EXCLUDED.intake, public.core_students.intake),
  intake_course         = coalesce(EXCLUDED.intake_course, public.core_students.intake_course),
  intake_gc             = coalesce(EXCLUDED.intake_gc, public.core_students.intake_gc),
  scholarship           = coalesce(EXCLUDED.scholarship, public.core_students.scholarship),
  status                = coalesce(EXCLUDED.status, public.core_students.status),
  change_status_term    = EXCLUDED.change_status_term,
  semester_return       = EXCLUDED.semester_return,
  date_change           = EXCLUDED.date_change,
  total_credit          = EXCLUDED.total_credit,
  total_credit_complete = EXCLUDED.total_credit_complete,
  semester_credit       = EXCLUDED.semester_credit,
  total_group           = EXCLUDED.total_group,
  semester_group        = EXCLUDED.semester_group,
  description           = EXCLUDED.description,
  updated_at            = now();

-- 2. Backfill core_people từ v_people + bổ sung GV xuất hiện trong course_list
INSERT INTO public.core_people (
  handle, full_name, email_primary, email_fpt, email_swin, major, phone, title,
  academic_rank, employment_type, total_teaching_hours, cv_url,
  is_lecturer, is_staff, staff_role, is_canvas_tracked, is_active, updated_at
)
SELECT
  p.handle, p.full_name, p.email_primary, p.email_fpt, p.email_swin, p.major, p.phone,
  p.title, p.academic_rank, p.employment_type, p.total_teaching_hours, p.cv_url,
  p.is_lecturer, p.is_staff, p.staff_role, p.is_canvas_tracked, p.is_active, now()
FROM public.v_people p
WHERE p.handle IS NOT NULL
ON CONFLICT (handle) DO UPDATE SET
  full_name            = coalesce(EXCLUDED.full_name, public.core_people.full_name),
  email_primary        = coalesce(EXCLUDED.email_primary, public.core_people.email_primary),
  email_fpt            = coalesce(EXCLUDED.email_fpt, public.core_people.email_fpt),
  email_swin           = coalesce(EXCLUDED.email_swin, public.core_people.email_swin),
  major                = coalesce(EXCLUDED.major, public.core_people.major),
  phone                = coalesce(EXCLUDED.phone, public.core_people.phone),
  title                = coalesce(EXCLUDED.title, public.core_people.title),
  academic_rank        = coalesce(EXCLUDED.academic_rank, public.core_people.academic_rank),
  employment_type      = coalesce(EXCLUDED.employment_type, public.core_people.employment_type),
  total_teaching_hours = coalesce(EXCLUDED.total_teaching_hours, public.core_people.total_teaching_hours),
  cv_url               = coalesce(EXCLUDED.cv_url, public.core_people.cv_url),
  is_lecturer          = (public.core_people.is_lecturer OR EXCLUDED.is_lecturer),
  is_staff             = (public.core_people.is_staff OR EXCLUDED.is_staff),
  staff_role           = coalesce(EXCLUDED.staff_role, public.core_people.staff_role),
  is_canvas_tracked    = (public.core_people.is_canvas_tracked OR EXCLUDED.is_canvas_tracked),
  is_active            = EXCLUDED.is_active,
  updated_at           = now();

-- Tạo bản ghi tối thiểu cho bất kỳ handle GV nào có trong course_list nhưng chưa có ở bảng lecturer
INSERT INTO public.core_people (handle, full_name, is_lecturer)
SELECT DISTINCT vcl.lecturer_handle, vcl.lecturer_handle, true
FROM public.v_class_lecturers vcl
WHERE vcl.lecturer_handle IS NOT NULL
ON CONFLICT (handle) DO NOTHING;

-- 3. Backfill core_courses từ course_list + canvas_access_courses (suy major khi có)
INSERT INTO public.core_courses (subject_code, subject_name, major, updated_at)
SELECT DISTINCT ON (upper(btrim(cl.subject_code)))
  upper(btrim(cl.subject_code)) AS subject_code,
  coalesce(nullif(btrim(cl.subject_name), ''), upper(btrim(cl.subject_code))) AS subject_name,
  CASE
    WHEN upper(btrim(cl.subject_code)) ~ '^(COS|SWE|ICT|INF|TNE)' THEN 'CS'
    WHEN upper(btrim(cl.subject_code)) ~ '^(BUS|ACC|FIN|ECO|MGT|MKT|SCM|HRM)' THEN 'BUS'
    WHEN upper(btrim(cl.subject_code)) ~ '^(MDA|PUB|JOU|ADV|COM|PRN)' THEN 'MCMN'
    WHEN upper(btrim(cl.subject_code)) ~ '^(DCO|DES|DDD|PHO)' THEN 'DES'
    WHEN upper(btrim(cl.subject_code)) ~ '^(VOV)' THEN 'VOV'
    WHEN upper(btrim(cl.subject_code)) ~ '^(ENG|GCED|GEN|SKL|EAP|FND)' THEN 'GCED'
    ELSE NULL
  END AS major,
  now()
FROM public.course_list cl
WHERE nullif(btrim(cl.subject_code), '') IS NOT NULL
ORDER BY upper(btrim(cl.subject_code)), cl.year DESC, cl.id DESC
ON CONFLICT (subject_code) DO UPDATE SET
  subject_name = CASE
    WHEN EXCLUDED.subject_name <> '' THEN EXCLUDED.subject_name
    ELSE public.core_courses.subject_name
  END,
  major = coalesce(EXCLUDED.major, public.core_courses.major),
  updated_at = now();

-- 4. Đảm bảo mọi kỳ trong course_list đã có ở bảng terms
INSERT INTO public.terms (term_code, semester, year, term_label, sort_order)
SELECT DISTINCT
  public.norm_term_code(cl.semester, cl.year),
  public.norm_season(cl.semester),
  cl.year,
  public.norm_season(cl.semester) || cl.year::text,
  cl.year * 100 + CASE public.norm_season(cl.semester)
    WHEN 'Spring' THEN 1
    WHEN 'Summer' THEN 5
    WHEN 'Fall'   THEN 9
    ELSE 0
  END
FROM public.course_list cl
WHERE public.norm_term_code(cl.semester, cl.year) IS NOT NULL
ON CONFLICT (term_code) DO NOTHING;

-- 5. Backfill core_class_offerings từ course_list
INSERT INTO public.core_class_offerings (
  term_code, class_name, subject_code, block, blended, slot,
  number_of_student, fail_count, start_day, end_day, updated_at
)
SELECT DISTINCT ON (public.norm_term_code(cl.semester, cl.year), btrim(cl.class_name))
  public.norm_term_code(cl.semester, cl.year) AS term_code,
  btrim(cl.class_name) AS class_name,
  upper(nullif(btrim(cl.subject_code), '')) AS subject_code,
  nullif(btrim(cl.block), '') AS block,
  nullif(btrim(cl.blended), '') AS blended,
  nullif(btrim(cl.slot), '') AS slot,
  coalesce(cl.number_of_student, 0) AS number_of_student,
  coalesce(cl.fail, 0) AS fail_count,
  cl.start_day,
  cl.end_day,
  now()
FROM public.course_list cl
WHERE public.norm_term_code(cl.semester, cl.year) IS NOT NULL
  AND nullif(btrim(cl.class_name), '') IS NOT NULL
ORDER BY public.norm_term_code(cl.semester, cl.year), btrim(cl.class_name), cl.id DESC
ON CONFLICT (term_code, class_name) DO UPDATE SET
  subject_code      = coalesce(EXCLUDED.subject_code, public.core_class_offerings.subject_code),
  block             = EXCLUDED.block,
  blended           = EXCLUDED.blended,
  slot              = EXCLUDED.slot,
  number_of_student = EXCLUDED.number_of_student,
  fail_count        = EXCLUDED.fail_count,
  start_day         = EXCLUDED.start_day,
  end_day           = EXCLUDED.end_day,
  updated_at        = now();

-- 6. Backfill core_class_lecturers từ v_class_lecturers
INSERT INTO public.core_class_lecturers (offering_id, lecturer_handle, allocated_hours)
SELECT DISTINCT ON (o.id, vcl.lecturer_handle)
  o.id,
  vcl.lecturer_handle,
  vcl.allocated_hours
FROM public.v_class_lecturers vcl
JOIN public.core_class_offerings o
  ON o.term_code = vcl.term_code AND o.class_name = vcl.class_name
JOIN public.core_people p
  ON p.handle = vcl.lecturer_handle
ORDER BY o.id, vcl.lecturer_handle, vcl.allocated_hours DESC NULLS LAST
ON CONFLICT (offering_id, lecturer_handle) DO UPDATE SET
  allocated_hours = coalesce(EXCLUDED.allocated_hours, public.core_class_lecturers.allocated_hours);

-- =============================================================================
-- KIỂM TRA ĐỐI SOÁT SỐ DÒNG SAU KHI BACKFILL:
--   SELECT 'core_students' AS tbl, count(*) FROM public.core_students
--   UNION ALL SELECT 'core_people', count(*) FROM public.core_people
--   UNION ALL SELECT 'core_courses', count(*) FROM public.core_courses
--   UNION ALL SELECT 'core_class_offerings', count(*) FROM public.core_class_offerings
--   UNION ALL SELECT 'core_class_lecturers', count(*) FROM public.core_class_lecturers;
--
-- THỐNG KÊ NHANH MẪU (xem thử sức mạnh của cấu trúc mới):
--   SELECT o.term_code, o.class_name, c.subject_code, c.major, cl.lecturer_handle, cl.allocated_hours
--   FROM public.core_class_offerings o
--   LEFT JOIN public.core_courses c ON c.subject_code = o.subject_code
--   LEFT JOIN public.core_class_lecturers cl ON cl.offering_id = o.id
--   WHERE o.term_code = 'Sep-26'
--   ORDER BY o.class_name;
-- =============================================================================
