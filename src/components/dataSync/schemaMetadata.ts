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
 * Active normalized database architecture: `core_*`, `terms`,
 * and operational tables.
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
      { name: 'decision_ne / major / do / reback / grad', type: 'text' },
      { name: 'decisions_updated_at', type: 'timestamptz' },
      { name: 'total_credit / complete', type: 'numeric' },
      { name: 'cccd (bảo mật - không query UI)', type: 'text' },
    ],
  },

  // === ROW 2: OPERATIONAL TABLES & ACTIVE VIEW ===
  {
    id: 'sched_list',
    name: 'sched_list',
    label: 'Lịch học từng buổi',
    layer: 'operational',
    description: 'Dữ liệu lịch học từng buổi dùng cho Reschedule, Teaching report & GCED survey.',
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
    id: 'core_class_enrollments',
    name: 'core_class_enrollments',
    label: 'DS sinh viên theo lớp',
    layer: 'core',
    description: 'Ghi danh sinh viên theo lớp và kỳ học (FK offering_id).',
    x: 238,
    y: 444,
    width: 214,
    columns: [
      { name: 'id', type: 'uuid', isPk: true },
      { name: 'offering_id', type: 'uuid', isFk: true },
      { name: 'term_code / class_name', type: 'text' },
      { name: 'student_code', type: 'text', isFk: true },
      { name: 'full_name / status', type: 'text' },
    ],
  },
  {
    id: 'attendance',
    name: 'attendance',
    label: 'Điểm danh (long)',
    layer: 'operational',
    description: 'Bảng điểm danh chi tiết theo ngày chuẩn ISO YYYY-MM-DD.',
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
    description: 'Danh sách sinh viên rớt môn kỳ liền trước.',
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
    description: 'Hồ sơ miễn môn và chuyển đổi tín chỉ.',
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
    id: 'core_transcripts',
    name: 'core_transcripts',
    label: 'Bảng điểm chuẩn hóa',
    layer: 'core',
    description: 'Bảng điểm lõi đã chuẩn hóa tên cột, ép kiểu số và gắn FK về core_students.',
    x: 696,
    y: 288,
    width: 260,
    columns: [
      { name: 'id', type: 'int8', isPk: true },
      { name: 'student_code', type: 'text', isFk: true, fkTarget: 'core_students.student_code' },
      { name: 'student_login / full_name', type: 'text' },
      { name: 'term_code', type: 'text', note: 'Sep-25, Jan-26' },
      { name: 'category / row_no', type: 'text / int4' },
      { name: 'subject_code / name', type: 'text' },
      { name: 'credit_points', type: 'numeric' },
      { name: 'mark_numeric / raw', type: 'numeric / text' },
      { name: 'status / enrollment_attempt', type: 'text / int4' },
    ],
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
    id: 'rel_offerings_enrollments',
    from: 'core_class_offerings',
    to: 'core_class_enrollments',
    fromCol: 'id',
    toCol: 'offering_id',
    cardinality: '1:N',
    label: 'offering_id',
    layer: 'core',
  },
  {
    id: 'rel_students_enrollments',
    from: 'core_students',
    to: 'core_class_enrollments',
    fromCol: 'student_code',
    toCol: 'student_code',
    cardinality: '1:N',
    label: 'student_code',
    layer: 'core',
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
    id: 'rel_students_core_trans',
    from: 'core_students',
    to: 'core_transcripts',
    fromCol: 'student_code',
    toCol: 'student_code',
    cardinality: '1:N',
    label: 'student_code',
    layer: 'core',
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
    label: 'Bảng dữ liệu lõi',
    short: 'Dữ liệu lõi',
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
    label: 'Bảng nghiệp vụ',
    short: 'Nghiệp vụ',
    headerBg: 'bg-indigo-50',
    border: 'border-indigo-200',
    accentText: 'text-indigo-800',
    edgeColor: '#4f46e5',
  },
};
