export type SchemaLayer = 'core' | 'view' | 'operational';

export interface SchemaColumn {
  name: string;
  type: string;
  isPk?: boolean;
  isFk?: boolean;
  fkTarget?: string;
  note?: string;
}

export interface SchemaTableNode {
  id: string;
  name: string;
  label: string;
  layer: SchemaLayer;
  description: string;
  x: number;
  y: number;
  width: number;
  columns: SchemaColumn[];
  caution?: string;
}

export interface SchemaRelationEdge {
  id: string;
  from: string;
  to: string;
  fromCol: string;
  toCol: string;
  cardinality: '1:N' | 'N:1' | 'view';
  label: string;
  layer: SchemaLayer;
}

export const ERD_CANVAS_WIDTH = 1360;
export const ERD_CANVAS_HEIGHT = 650;

/**
 * Active normalized architecture: ONLY new `core_*` / `terms` tables,
 * active SQL views, and still-inherited operational tables.
 * Replaced tables (course_list, lecturer, std_stt, std_inf) are intentionally excluded.
 */
export const SCHEMA_TABLES: SchemaTableNode[] = [
  // === ROW 1: CORE MASTER ENTITIES (clean horizontal flow) ===
  {
    id: 'terms',
    name: 'terms',
    label: 'Kỳ học chuẩn',
    layer: 'core',
    description: 'Nguồn chân lý duy nhất cho mã kỳ học (Jan/May/Sep-YY), tránh lệch chuỗi Spring/Fall giữa các bảng.',
    x: 24,
    y: 36,
    width: 240,
    columns: [
      { name: 'term_code', type: 'text', isPk: true, note: 'Sep-26, Jan-27' },
      { name: 'semester', type: 'text', note: 'Spring | Summer | Fall' },
      { name: 'year', type: 'int4' },
      { name: 'term_label', type: 'text', note: 'Fall2026 (khớp Swin360)' },
      { name: 'sort_order', type: 'int4', note: '202609' },
      { name: 'swin360_term_id', type: 'text' },
      { name: 'is_current', type: 'bool' },
    ],
  },
  {
    id: 'core_courses',
    name: 'core_courses',
    label: 'Danh mục môn học',
    layer: 'core',
    description: 'Mỗi mã môn chỉ lưu 1 dòng duy nhất, không lặp tên môn & ngành ở hàng trăm lớp.',
    x: 24,
    y: 258,
    width: 240,
    columns: [
      { name: 'subject_code', type: 'text', isPk: true, note: 'COS20019, MDA10008' },
      { name: 'subject_name', type: 'text' },
      { name: 'major', type: 'text', note: 'CS | BUS | MCMN | GCED | VOV' },
      { name: 'updated_at', type: 'timestamptz' },
    ],
  },
  {
    id: 'core_class_offerings',
    name: 'core_class_offerings',
    label: 'Lớp mở theo kỳ',
    layer: 'core',
    description: 'Bảng lớp học chuẩn hóa với FK rõ ràng tới terms và core_courses. UNIQUE (term_code, class_name).',
    x: 344,
    y: 96,
    width: 270,
    columns: [
      { name: 'id', type: 'uuid', isPk: true },
      { name: 'term_code', type: 'text', isFk: true, fkTarget: 'terms.term_code' },
      { name: 'class_name', type: 'text' },
      { name: 'subject_code', type: 'text', isFk: true, fkTarget: 'core_courses.subject_code' },
      { name: 'block', type: 'text' },
      { name: 'blended', type: 'text' },
      { name: 'slot', type: 'text' },
      { name: 'number_of_student', type: 'int4' },
      { name: 'fail_count', type: 'int4' },
      { name: 'start_day', type: 'date' },
      { name: 'end_day', type: 'date' },
    ],
  },
  {
    id: 'core_class_lecturers',
    name: 'core_class_lecturers',
    label: 'Nối Lớp ↔ Giảng viên',
    layer: 'core',
    description: 'Bảng trung gian chuẩn N-N, tách riêng số giờ khỏi chuỗi "landh4: 36".',
    x: 696,
    y: 132,
    width: 260,
    columns: [
      { name: 'offering_id', type: 'uuid', isPk: true, isFk: true, fkTarget: 'core_class_offerings.id' },
      { name: 'lecturer_handle', type: 'text', isPk: true, isFk: true, fkTarget: 'core_people.handle' },
      { name: 'allocated_hours', type: 'numeric', note: 'Tách từ ": 36"' },
      { name: 'role', type: 'text', note: 'lecturer | co_lecturer | ta' },
    ],
  },
  {
    id: 'core_people',
    name: 'core_people',
    label: 'Giảng viên & Nhân sự',
    layer: 'core',
    description: 'Nguồn chân lý duy nhất cho giảng viên & nhân sự theo handle duy nhất.',
    x: 1036,
    y: 44,
    width: 280,
    columns: [
      { name: 'handle', type: 'text', isPk: true, note: 'ducndm5, landh4' },
      { name: 'full_name', type: 'text' },
      { name: 'email_primary', type: 'text' },
      { name: 'email_fpt', type: 'text' },
      { name: 'email_swin', type: 'text' },
      { name: 'major', type: 'text' },
      { name: 'title / academic_rank', type: 'text' },
      { name: 'employment_type', type: 'text' },
      { name: 'is_lecturer / is_staff', type: 'bool' },
      { name: 'is_canvas_tracked', type: 'bool' },
    ],
  },
  {
    id: 'core_students',
    name: 'core_students',
    label: 'Hồ sơ sinh viên lõi',
    layer: 'core',
    description: 'Hồ sơ sinh viên chuẩn hóa duy nhất. Đồng nhất student_code, login và cccd.',
    x: 1036,
    y: 342,
    width: 280,
    columns: [
      { name: 'student_code', type: 'text', isPk: true, note: 'SWD00124' },
      { name: 'student_login', type: 'text', note: 'UNIQUE' },
      { name: 'student_code_au', type: 'text' },
      { name: 'full_name / dob / gender', type: 'text' },
      { name: 'email_fpt / personal_email', type: 'text' },
      { name: 'curriculum / major_intake', type: 'text' },
      { name: 'intake / intake_course', type: 'text' },
      { name: 'status / scholarship', type: 'text' },
      { name: 'total_credit / complete', type: 'numeric' },
      { name: 'cccd (bảo mật - không query UI)', type: 'text' },
    ],
  },

  // === ROW 2: STILL-INHERITED OPERATIONAL TABLES & ACTIVE VIEW ===
  {
    id: 'sched_list',
    name: 'sched_list',
    label: 'Lịch học từng buổi',
    layer: 'operational',
    description: 'Kế thừa vận hành trực tiếp cho Reschedule, Teaching report & GCED survey.',
    x: 24,
    y: 444,
    width: 196,
    columns: [
      { name: 'id', type: 'int8', isPk: true },
      { name: 'semester / year', type: 'text' },
      { name: 'class', type: 'text' },
      { name: 'date / slot / room', type: 'date / text' },
      { name: 'lecturer1 / lecturer2', type: 'text' },
    ],
  },
  {
    id: 'std_list',
    name: 'std_list',
    label: 'DS sinh viên theo lớp',
    layer: 'operational',
    description: 'Kế thừa ghi danh lớp học theo kỳ (giữ half = "Không chia Half").',
    x: 238,
    y: 444,
    width: 196,
    columns: [
      { name: 'id', type: 'int8', isPk: true },
      { name: 'semester / year', type: 'text' },
      { name: 'class', type: 'text' },
      { name: 'std_id_vn', type: 'text' },
      { name: 'name / status', type: 'text' },
    ],
  },
  {
    id: 'attendance',
    name: 'attendance',
    label: 'Điểm danh (long)',
    layer: 'operational',
    description: 'Kế thừa bảng điểm danh theo ngày chuẩn ISO YYYY-MM-DD.',
    x: 452,
    y: 444,
    width: 190,
    columns: [
      { name: 'id', type: 'int8', isPk: true },
      { name: 'semester / year', type: 'text' },
      { name: 'class / std_id_vn', type: 'text' },
      { name: 'attendance_date', type: 'date' },
      { name: 'status / note', type: 'text' },
    ],
  },
  {
    id: 'preterm_fail',
    name: 'preterm_fail',
    label: 'PreTerm Fail',
    layer: 'operational',
    description: 'Kế thừa danh sách sinh viên rớt môn kỳ liền trước.',
    x: 660,
    y: 444,
    width: 175,
    columns: [
      { name: 'id', type: 'int8', isPk: true },
      { name: 'semester / year', type: 'text' },
      { name: 'student_code', type: 'text' },
      { name: 'subject_code', type: 'text' },
      { name: 'grade / status', type: 'text' },
    ],
  },
  {
    id: 'exemption',
    name: 'exemption',
    label: 'Miễn giảm môn học',
    layer: 'operational',
    description: 'Kế thừa hồ sơ miễn môn / chuyển đổi tín chỉ.',
    x: 850,
    y: 444,
    width: 170,
    columns: [
      { name: 'id', type: 'int8', isPk: true },
      { name: 'user / user_code', type: 'text' },
      { name: 'subject_code', type: 'text' },
      { name: 'number_credit', type: 'numeric' },
      { name: 'note', type: 'text' },
    ],
  },
  {
    id: 'v_transcripts',
    name: 'v_transcripts',
    label: 'View bảng điểm sạch',
    layer: 'view',
    description: 'SQL View chuẩn hóa tên cột & ép kiểu số (credit_points, mark_numeric) cho toàn app.',
    x: 696,
    y: 288,
    width: 260,
    columns: [
      { name: 'student_code / login', type: 'text' },
      { name: 'subject_code / name', type: 'text' },
      { name: 'category', type: 'text' },
      { name: 'credit_points', type: 'numeric' },
      { name: 'mark_numeric / raw', type: 'numeric / text' },
      { name: 'status / enrollment_attempt', type: 'text / int4' },
    ],
    caution: 'View đọc ngầm từ bảng gốc nội bộ aca_trans (app không query thẳng aca_trans).',
  },
];

export const SCHEMA_RELATIONS: SchemaRelationEdge[] = [
  {
    id: 'rel_terms_offerings',
    from: 'terms',
    to: 'core_class_offerings',
    fromCol: 'term_code',
    toCol: 'term_code',
    cardinality: '1:N',
    label: 'term_code',
    layer: 'core',
  },
  {
    id: 'rel_courses_offerings',
    from: 'core_courses',
    to: 'core_class_offerings',
    fromCol: 'subject_code',
    toCol: 'subject_code',
    cardinality: '1:N',
    label: 'subject_code',
    layer: 'core',
  },
  {
    id: 'rel_offerings_join',
    from: 'core_class_offerings',
    to: 'core_class_lecturers',
    fromCol: 'id',
    toCol: 'offering_id',
    cardinality: '1:N',
    label: 'offering_id',
    layer: 'core',
  },
  {
    id: 'rel_people_join',
    from: 'core_people',
    to: 'core_class_lecturers',
    fromCol: 'handle',
    toCol: 'lecturer_handle',
    cardinality: '1:N',
    label: 'handle',
    layer: 'core',
  },
  {
    id: 'rel_offerings_sched',
    from: 'core_class_offerings',
    to: 'sched_list',
    fromCol: 'class_name',
    toCol: 'class',
    cardinality: '1:N',
    label: 'class_name (mềm)',
    layer: 'operational',
  },
  {
    id: 'rel_offerings_stdlist',
    from: 'core_class_offerings',
    to: 'std_list',
    fromCol: 'class_name',
    toCol: 'class',
    cardinality: '1:N',
    label: 'class_name (mềm)',
    layer: 'operational',
  },
  {
    id: 'rel_students_stdlist',
    from: 'core_students',
    to: 'std_list',
    fromCol: 'student_code',
    toCol: 'std_id_vn',
    cardinality: '1:N',
    label: 'std_id_vn',
    layer: 'operational',
  },
  {
    id: 'rel_students_att',
    from: 'core_students',
    to: 'attendance',
    fromCol: 'student_code',
    toCol: 'std_id_vn',
    cardinality: '1:N',
    label: 'std_id_vn',
    layer: 'operational',
  },
  {
    id: 'rel_students_preterm',
    from: 'core_students',
    to: 'preterm_fail',
    fromCol: 'student_code',
    toCol: 'student_code',
    cardinality: '1:N',
    label: 'student_code',
    layer: 'operational',
  },
  {
    id: 'rel_students_exemption',
    from: 'core_students',
    to: 'exemption',
    fromCol: 'student_code',
    toCol: 'user_code',
    cardinality: '1:N',
    label: 'user_code',
    layer: 'operational',
  },
  {
    id: 'rel_students_vtrans',
    from: 'core_students',
    to: 'v_transcripts',
    fromCol: 'student_code',
    toCol: 'student_code',
    cardinality: '1:N',
    label: 'student_code',
    layer: 'view',
  },
];

export const LAYER_META: Record<
  SchemaLayer,
  {
    label: string;
    short: string;
    headerBg: string;
    border: string;
    accentText: string;
    edgeColor: string;
  }
> = {
  core: {
    label: 'Hệ bảng lõi mới (core_*)',
    short: 'Core mới',
    headerBg: 'bg-emerald-50',
    border: 'border-emerald-300',
    accentText: 'text-emerald-800',
    edgeColor: '#059669',
  },
  view: {
    label: 'SQL View chuẩn hóa',
    short: 'SQL View',
    headerBg: 'bg-sky-50',
    border: 'border-sky-300',
    accentText: 'text-sky-800',
    edgeColor: '#0284c7',
  },
  operational: {
    label: 'Bảng kế thừa đang dùng',
    short: 'Kế thừa',
    headerBg: 'bg-indigo-50',
    border: 'border-indigo-200',
    accentText: 'text-indigo-800',
    edgeColor: '#4f46e5',
  },
};

// Non-destructive SQL scripts (STRICTLY NO DROP TABLE / NO DELETE)
export const HIDE_LEGACY_TABLES_SQL = `-- =============================================================================
-- TẠM ẨN (DEACTIVATE) QUYỀN ĐỌC TRỰC TIẾP 4 BẢNG CŨ ĐỂ TEST APP TRÊN SUPABASE
-- AN TOÀN 100%: KHÔNG XÓA BẢNG, KHÔNG MẤT DỮ LIỆU, KHÔNG DROP BẤT CỨ THỨ GÌ!
-- Chỉ thu hồi quyền SELECT từ role anon/authenticated trên các bảng đã thay thế.
-- =============================================================================

REVOKE SELECT ON public.std_stt     FROM anon, authenticated;
REVOKE SELECT ON public.std_inf     FROM anon, authenticated;
REVOKE SELECT ON public.course_list FROM anon, authenticated;
REVOKE SELECT ON public.lecturer    FROM anon, authenticated;

-- Khóa đọc trực tiếp bảng aca_trans từ phía client
-- (giữ v_transcripts hoạt động vì view chạy với quyền chủ sở hữu):
REVOKE SELECT ON public.aca_trans   FROM anon, authenticated;`;

export const RESTORE_LEGACY_TABLES_SQL = `-- =============================================================================
-- KHÔI PHỤC LẠI NGAY LẬP TỨC QUYỀN ĐỌC 5 BẢNG CŨ (1 CLICK ROLLBACK)
-- =============================================================================

GRANT SELECT ON public.std_stt     TO authenticated;
GRANT SELECT ON public.std_inf     TO authenticated;
GRANT SELECT ON public.course_list TO authenticated;
GRANT SELECT ON public.lecturer    TO authenticated;
GRANT SELECT ON public.aca_trans   TO authenticated;`;
