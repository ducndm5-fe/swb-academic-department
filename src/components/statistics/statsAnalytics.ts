import { DecisionType } from '../../types';
import { CoreStudentDecisionRow } from '../../services/coreAcademicService';
import { Student } from '../../types';
import { formatTermMmmYy } from '../../utils/classArrangement/slotRules';
import { parseSemToOrder } from '../../utils/failedCourses';
import { splitDecisionNumbers } from '../../services/studentDecisionService';

export type StatusGroupKey =
  | 'active'
  | 'graduated'
  | 'defer_waiting'
  | 'dropout_transfer'
  | 'other';

export interface StatusGroupMeta {
  key: StatusGroupKey;
  label: string;
  shortLabel: string;
  color: string;
  softBg: string;
  textColor: string;
  borderColor: string;
  description: string;
}

export const STATUS_GROUPS: StatusGroupMeta[] = [
  {
    key: 'active',
    label: 'Đang học (Intake course / Waiting for B2)',
    shortLabel: 'Đang học',
    color: '#2563EB',
    softBg: '#EFF6FF',
    textColor: '#1D4ED8',
    borderColor: '#BFDBFE',
    description: 'Sinh viên đang theo học chính khóa (Intake course, Waiting for B2, Active).',
  },
  {
    key: 'graduated',
    label: 'Tốt nghiệp / Hoàn tất',
    shortLabel: 'Tốt nghiệp',
    color: '#10B981',
    softBg: '#ECFDF5',
    textColor: '#047857',
    borderColor: '#A7F3D0',
    description: 'Sinh viên đã tốt nghiệp hoặc hoàn tất chờ xét tốt nghiệp.',
  },
  {
    key: 'defer_waiting',
    label: 'Defer / Pending / Chờ điều kiện khác',
    shortLabel: 'Defer / Chờ',
    color: '#F59E0B',
    softBg: '#FFFBEB',
    textColor: '#B45309',
    borderColor: '#FDE68A',
    description: 'Sinh viên bảo lưu, tạm hoãn, pending hoặc chờ điều kiện khác (không gồm Waiting for B2).',
  },
  {
    key: 'dropout_transfer',
    label: 'DO / Chuyển trường / Campus',
    shortLabel: 'DO / Chuyển',
    color: '#F43F5E',
    softBg: '#FFF1F2',
    textColor: '#BE123C',
    borderColor: '#FECDD3',
    description: 'Sinh viên thôi học (DO), chuyển ngành/trường hoặc Change Campus.',
  },
  {
    key: 'other',
    label: 'No App / Khác',
    shortLabel: 'Khác',
    color: '#94A3B8',
    softBg: '#F8FAFC',
    textColor: '#475569',
    borderColor: '#E2E8F0',
    description: 'Hồ sơ chưa có Application hoặc trạng thái khác.',
  },
];

export const STATUS_GROUP_MAP: Record<StatusGroupKey, StatusGroupMeta> = STATUS_GROUPS.reduce(
  (acc, item) => {
    acc[item.key] = item;
    return acc;
  },
  {} as Record<StatusGroupKey, StatusGroupMeta>
);

export type PivotDimensionKey =
  | 'statusGroup'
  | 'exactStatus'
  | 'intakeCourse'
  | 'intakeYear'
  | 'major'
  | 'program'
  | 'gender'
  | 'scholarship'
  | 'creditBucket';

export const PIVOT_DIMENSIONS: Array<{ key: PivotDimensionKey; label: string }> = [
  { key: 'major', label: 'Ngành (Major)' },
  { key: 'program', label: 'Chương trình (Course)' },
  { key: 'intakeCourse', label: 'Intake course (Mmm-YY)' },
  { key: 'intakeYear', label: 'Khóa / Năm (Intake)' },
  { key: 'statusGroup', label: 'Nhóm trạng thái' },
  { key: 'exactStatus', label: 'Status chi tiết' },
  { key: 'gender', label: 'Giới tính' },
  { key: 'scholarship', label: 'Học bổng' },
  { key: 'creditBucket', label: 'Tiến độ tín chỉ' },
];

export type CreditBucketKey =
  | 'missing'
  | 'zero'
  | 'c1_50'
  | 'c51_100'
  | 'c101_150'
  | 'c151_200'
  | 'c201_250'
  | 'c251_plus';

export const CREDIT_BUCKET_ORDER: Array<{ key: CreditBucketKey; label: string }> = [
  { key: 'zero', label: '0 TC' },
  { key: 'c1_50', label: '1–50 TC' },
  { key: 'c51_100', label: '51–100 TC' },
  { key: 'c101_150', label: '101–150 TC' },
  { key: 'c151_200', label: '151–200 TC' },
  { key: 'c201_250', label: '201–250 TC' },
  { key: 'c251_plus', label: '250+ TC' },
  { key: 'missing', label: 'Chưa có TC' },
];

export interface EnrichedStudentRecord {
  student_code: string;
  student_login: string;
  student_code_au: string;
  full_name: string;
  email: string;
  gender: string;
  dob: string;
  statusRaw: string;
  statusGroup: StatusGroupKey;
  program: string;
  programShort: string;
  major: string;
  intakeYear: string;
  intakeCourse: string;
  intakeCourseOrder: number;
  intakeGc: string;
  scholarshipRaw: string;
  scholarshipGroup: string;
  totalCredit: number | null;
  totalCreditComplete: number | null;
  creditBucket: CreditBucketKey;
  creditBucketLabel: string;
  hasNe: boolean;
  hasMajor: boolean;
  hasDo: boolean;
  hasReback: boolean;
  hasGrad: boolean;
  hasAnyDecision: boolean;
  decision_ne: string;
  decision_major: string;
  decision_do: string;
  decision_reback: string;
  decision_graduated: string;
  searchBlob: string;
}

export function classifyStatusGroup(rawStatus?: string | null): StatusGroupKey {
  const s = String(rawStatus || '')
    .trim()
    .toLowerCase();
  if (!s || s === '0' || s === 'unknown' || s === '—' || s === '-') return 'other';

  // Graduated / completed check first so "SUT Completed and Waiting for graduation" maps to graduated
  if (
    s.includes('graduat') ||
    s.includes('completed') ||
    s.includes('tốt nghiệp') ||
    s.includes('tot nghiep')
  ) {
    return 'graduated';
  }

  // Drop out / transfer / change campus
  if (
    s === 'do' ||
    s.startsWith('do ') ||
    s.startsWith('do-') ||
    s.startsWith('do/') ||
    s.includes('drop') ||
    s.includes('transfer') ||
    s.includes('change campus') ||
    s.includes('withdraw') ||
    s.includes('expel') ||
    s.includes('dismiss') ||
    s.includes('terminated') ||
    s.includes('thôi học') ||
    s.includes('thoi hoc')
  ) {
    return 'dropout_transfer';
  }

  // Waiting for B2 is counted as Active (Đang học)
  if (
    s.includes('waiting for b2') ||
    s.includes('waiting b2') ||
    s.includes('wait for b2') ||
    s.includes('wait b2')
  ) {
    return 'active';
  }

  // Defer / Pending / other waiting / reserve
  if (
    s.includes('defer') ||
    s.includes('pending') ||
    s.includes('waiting') ||
    s.includes('reserve') ||
    s.includes('hold') ||
    s.includes('suspend') ||
    s.includes('leave') ||
    s.includes('bảo lưu') ||
    s.includes('bao luu')
  ) {
    return 'defer_waiting';
  }

  // Active / Intake course
  if (
    s.includes('intake course') ||
    s.includes('studying') ||
    s.includes('enrolled') ||
    s.includes('active') ||
    s.includes('đang học') ||
    s.includes('in progress') ||
    s.includes('main course') ||
    s.includes('gc') ||
    s.includes('global citizen') ||
    s.includes('pre-') ||
    s.includes('transition')
  ) {
    return 'active';
  }

  if (s.includes('no application') || s.includes('no app')) {
    return 'other';
  }

  return 'other';
}

export function formatProgramShort(raw?: string | null): string {
  const s = String(raw || '').trim();
  if (!s) return 'Chưa có CT';
  const codeMatch = s.match(/\(([^)]+)\)/);
  if (codeMatch) {
    const code = codeMatch[1].trim();
    const base = s
      .replace(/\([^)]*\)/g, '')
      .replace(/^Bachelor of\s+/i, '')
      .trim();
    if (base.length > 22) {
      return `${code} · ${base.slice(0, 20).trim()}…`;
    }
    return `${code} · ${base}`;
  }
  return s.replace(/^Bachelor of\s+/i, '').trim() || s;
}

export function normalizeGender(raw?: string | null): string {
  const s = String(raw || '')
    .trim()
    .toLowerCase();
  if (!s) return 'Chưa rõ';
  if (s === 'm' || s === 'male' || s === 'nam') return 'Nam (Male)';
  if (s === 'f' || s === 'female' || s === 'nữ' || s === 'nu') return 'Nữ (Female)';
  return String(raw || '').trim();
}

export function normalizeScholarshipGroup(raw?: string | null): string {
  const s = String(raw || '').trim();
  if (!s || s === '0' || s === '0%' || s === '-' || s === '—') return 'Không học bổng';
  const lower = s.toLowerCase();
  if (
    lower === 'none' ||
    lower === 'no' ||
    lower === 'n/a' ||
    lower === 'khong' ||
    lower === 'không'
  ) {
    return 'Không học bổng';
  }
  const numMatch = s.replace(/,/g, '').match(/(\d+(?:\.\d+)?)/);
  if (numMatch) {
    const n = parseFloat(numMatch[1]);
    if (n === 0) return 'Không học bổng';
    if (n <= 100 && (s.includes('%') || s === numMatch[1])) {
      if (n >= 100) return '100%';
      if (n >= 70) return '70%–99%';
      if (n >= 50) return '50%–69%';
      if (n >= 30) return '30%–49%';
      return 'Dưới 30%';
    }
    if (n > 100) {
      // Monetary scholarship in VND or millions
      return s;
    }
  }
  return s;
}

function parseNumericCredit(raw?: string | number | null): number | null {
  if (raw === null || raw === undefined) return null;
  const s = String(raw).trim().replace(/,/g, '');
  if (!s || s === '-' || s === '—') return null;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function resolveCreditBucket(val: number | null): { key: CreditBucketKey; label: string } {
  if (val === null) return { key: 'missing', label: 'Chưa có TC' };
  if (val === 0) return { key: 'zero', label: '0 TC' };
  if (val <= 50) return { key: 'c1_50', label: '1–50 TC' };
  if (val <= 100) return { key: 'c51_100', label: '51–100 TC' };
  if (val <= 150) return { key: 'c101_150', label: '101–150 TC' };
  if (val <= 200) return { key: 'c151_200', label: '151–200 TC' };
  if (val <= 250) return { key: 'c201_250', label: '201–250 TC' };
  return { key: 'c251_plus', label: '250+ TC' };
}

export function extractIntakeYear(intake?: string, intakeCourse?: string): string {
  const clean = String(intake || '').trim();
  if (clean && clean !== '—' && clean !== '-') {
    const yearMatch = clean.match(/\b(20\d{2})\b/);
    if (yearMatch) return yearMatch[1];
    return clean;
  }
  const fromCourse = String(intakeCourse || '').trim();
  if (fromCourse) {
    const m4 = fromCourse.match(/\b(20\d{2})\b/);
    if (m4) return m4[1];
    const m2 = fromCourse.match(/(?:Jan|May|Sep)-(\d{2})/i);
    if (m2) return `20${m2[1]}`;
  }
  return 'Chưa rõ';
}

export function buildEnrichedStudents(
  students: Student[],
  decisionRows: CoreStudentDecisionRow[]
): EnrichedStudentRecord[] {
  const decMap = new Map<string, CoreStudentDecisionRow>();
  for (const d of decisionRows) {
    const code = d.student_code.trim().toUpperCase();
    if (code) decMap.set(code, d);
  }

  const seenCodes = new Set<string>();
  const result: EnrichedStudentRecord[] = [];

  for (const s of students) {
    const code = String(s.student_code || '').trim().toUpperCase();
    if (!code || seenCodes.has(code)) continue;
    seenCodes.add(code);

    const dec = decMap.get(code);
    const statusRaw = String(s.status || dec?.status || '').trim() || 'Chưa rõ';
    const statusGroup = classifyStatusGroup(statusRaw);
    const program = String(s.course_intake || '').trim() || 'Chưa có chương trình';
    const programShort = formatProgramShort(s.course_intake);
    const major = String(s.major_intake || dec?.major_intake || '').trim() || 'Chưa có ngành';
    const rawIntakeCourse = String(s.intake_course || dec?.intake_course || '').trim();
    const formattedCourse = rawIntakeCourse ? formatTermMmmYy(rawIntakeCourse) : 'Chưa rõ';
    const intakeCourse = formattedCourse && formattedCourse !== '—' ? formattedCourse : 'Chưa rõ';
    const parsedOrder = parseSemToOrder(rawIntakeCourse || intakeCourse)?.order ?? 0;
    const intakeYear = extractIntakeYear(s.intake || dec?.intake, intakeCourse);
    const gender = normalizeGender(s.gender);
    const scholarshipRaw = String(s.scholarship || '').trim();
    const scholarshipGroup = normalizeScholarshipGroup(scholarshipRaw);
    const totalCredit = parseNumericCredit(s.total_credit);
    const totalCreditComplete = parseNumericCredit(s.total_credit_complete);
    const creditInfo = resolveCreditBucket(totalCreditComplete);

    const dNe = String(dec?.decision_ne ?? s.decision_ne ?? '').trim();
    const dMajor = String(dec?.decision_major ?? s.decision_major ?? '').trim();
    const dDo = String(dec?.decision_do ?? s.decision_do ?? '').trim();
    const dReback = String(dec?.decision_reback ?? s.decision_reback ?? '').trim();
    const dGrad = String(dec?.decision_graduated ?? s.decision_graduated ?? '').trim();

    const hasNe = splitDecisionNumbers(dNe).length > 0;
    const hasMajor = splitDecisionNumbers(dMajor).length > 0;
    const hasDo = splitDecisionNumbers(dDo).length > 0;
    const hasReback = splitDecisionNumbers(dReback).length > 0;
    const hasGrad = splitDecisionNumbers(dGrad).length > 0;

    result.push({
      student_code: code,
      student_login: String(s.student_login || dec?.student_login || '').trim(),
      student_code_au: String(s.student_code_au || dec?.student_code_au || '').trim(),
      full_name: String(s.full_name || dec?.full_name || '').trim() || '—',
      email: String(s.email || s.personal_email || '').trim(),
      gender,
      dob: String(s.dob || '').trim(),
      statusRaw,
      statusGroup,
      program,
      programShort,
      major,
      intakeYear,
      intakeCourse,
      intakeCourseOrder: parsedOrder,
      intakeGc: String(s.intake_gc || '').trim(),
      scholarshipRaw,
      scholarshipGroup,
      totalCredit,
      totalCreditComplete,
      creditBucket: creditInfo.key,
      creditBucketLabel: creditInfo.label,
      hasNe,
      hasMajor,
      hasDo,
      hasReback,
      hasGrad,
      hasAnyDecision: hasNe || hasMajor || hasDo || hasReback || hasGrad,
      decision_ne: dNe,
      decision_major: dMajor,
      decision_do: dDo,
      decision_reback: dReback,
      decision_graduated: dGrad,
      searchBlob: [
        code,
        s.student_login,
        s.student_code_au,
        s.full_name,
        s.email,
        major,
        program,
        statusRaw,
        intakeCourse,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase(),
    });
  }

  return result;
}

export function getDimensionValue(r: EnrichedStudentRecord, dim: PivotDimensionKey): string {
  switch (dim) {
    case 'statusGroup':
      return STATUS_GROUP_MAP[r.statusGroup].shortLabel;
    case 'exactStatus':
      return r.statusRaw;
    case 'intakeCourse':
      return r.intakeCourse;
    case 'intakeYear':
      return r.intakeYear;
    case 'major':
      return r.major;
    case 'program':
      return r.programShort;
    case 'gender':
      return r.gender;
    case 'scholarship':
      return r.scholarshipGroup;
    case 'creditBucket':
      return r.creditBucketLabel;
  }
}

export interface DashboardFilters {
  statusGroups: StatusGroupKey[];
  exactStatuses: string[];
  programs: string[];
  majors: string[];
  intakeYears: string[];
  intakeCourses: string[];
  genders: string[];
  scholarships: string[];
  creditBuckets: CreditBucketKey[];
  decisionFilter: DecisionType | 'ANY' | 'NONE' | null;
  searchQuery: string;
}

export const EMPTY_DASHBOARD_FILTERS: DashboardFilters = {
  statusGroups: [],
  exactStatuses: [],
  programs: [],
  majors: [],
  intakeYears: [],
  intakeCourses: [],
  genders: [],
  scholarships: [],
  creditBuckets: [],
  decisionFilter: null,
  searchQuery: '',
};

export function hasActiveFilters(f: DashboardFilters): boolean {
  return (
    f.statusGroups.length > 0 ||
    f.exactStatuses.length > 0 ||
    f.programs.length > 0 ||
    f.majors.length > 0 ||
    f.intakeYears.length > 0 ||
    f.intakeCourses.length > 0 ||
    f.genders.length > 0 ||
    f.scholarships.length > 0 ||
    f.creditBuckets.length > 0 ||
    f.decisionFilter !== null ||
    f.searchQuery.trim().length > 0
  );
}

export function matchesFilters(
  r: EnrichedStudentRecord,
  f: DashboardFilters,
  ignore?: keyof DashboardFilters
): boolean {
  if (ignore !== 'statusGroups' && f.statusGroups.length > 0) {
    if (!f.statusGroups.includes(r.statusGroup)) return false;
  }
  if (ignore !== 'exactStatuses' && f.exactStatuses.length > 0) {
    if (!f.exactStatuses.includes(r.statusRaw)) return false;
  }
  if (ignore !== 'programs' && f.programs.length > 0) {
    if (!f.programs.includes(r.program)) return false;
  }
  if (ignore !== 'majors' && f.majors.length > 0) {
    if (!f.majors.includes(r.major)) return false;
  }
  if (ignore !== 'intakeYears' && f.intakeYears.length > 0) {
    if (!f.intakeYears.includes(r.intakeYear)) return false;
  }
  if (ignore !== 'intakeCourses' && f.intakeCourses.length > 0) {
    if (!f.intakeCourses.includes(r.intakeCourse)) return false;
  }
  if (ignore !== 'genders' && f.genders.length > 0) {
    if (!f.genders.includes(r.gender)) return false;
  }
  if (ignore !== 'scholarships' && f.scholarships.length > 0) {
    if (!f.scholarships.includes(r.scholarshipGroup)) return false;
  }
  if (ignore !== 'creditBuckets' && f.creditBuckets.length > 0) {
    if (!f.creditBuckets.includes(r.creditBucket)) return false;
  }
  if (ignore !== 'decisionFilter' && f.decisionFilter !== null) {
    if (f.decisionFilter === 'NE' && !r.hasNe) return false;
    if (f.decisionFilter === 'MAJOR' && !r.hasMajor) return false;
    if (f.decisionFilter === 'DO' && !r.hasDo) return false;
    if (f.decisionFilter === 'REBACK' && !r.hasReback) return false;
    if (f.decisionFilter === 'GRAD' && !r.hasGrad) return false;
    if (f.decisionFilter === 'ANY' && !r.hasAnyDecision) return false;
    if (f.decisionFilter === 'NONE' && r.hasAnyDecision) return false;
  }
  if (ignore !== 'searchQuery' && f.searchQuery.trim().length > 0) {
    const q = f.searchQuery.trim().toLowerCase();
    if (!r.searchBlob.includes(q)) return false;
  }
  return true;
}

export interface StackedBreakdownItem {
  key: string;
  label: string;
  shortLabel?: string;
  total: number;
  order?: number;
  countsByStatus: Record<StatusGroupKey, number>;
  activePct: number;
  gradPct: number;
  deferPct: number;
  dropoutPct: number;
}

export function buildStackedBreakdown(
  rows: EnrichedStudentRecord[],
  keyFn: (r: EnrichedStudentRecord) => string,
  opts?: {
    shortLabelFn?: (key: string, sample: EnrichedStudentRecord) => string;
    orderFn?: (key: string, sample: EnrichedStudentRecord) => number;
    sortBy?: 'count' | 'order' | 'activePct' | 'dropoutPct';
  }
): StackedBreakdownItem[] {
  const map = new Map<
    string,
    {
      sample: EnrichedStudentRecord;
      total: number;
      countsByStatus: Record<StatusGroupKey, number>;
    }
  >();

  for (const r of rows) {
    const key = keyFn(r);
    let bucket = map.get(key);
    if (!bucket) {
      bucket = {
        sample: r,
        total: 0,
        countsByStatus: {
          active: 0,
          graduated: 0,
          defer_waiting: 0,
          dropout_transfer: 0,
          other: 0,
        },
      };
      map.set(key, bucket);
    }
    bucket.total += 1;
    bucket.countsByStatus[r.statusGroup] += 1;
  }

  const list: StackedBreakdownItem[] = Array.from(map.entries()).map(([key, val]) => ({
    key,
    label: key,
    shortLabel: opts?.shortLabelFn ? opts.shortLabelFn(key, val.sample) : key,
    total: val.total,
    order: opts?.orderFn ? opts.orderFn(key, val.sample) : undefined,
    countsByStatus: val.countsByStatus,
    activePct: val.total > 0 ? (val.countsByStatus.active / val.total) * 100 : 0,
    gradPct: val.total > 0 ? (val.countsByStatus.graduated / val.total) * 100 : 0,
    deferPct: val.total > 0 ? (val.countsByStatus.defer_waiting / val.total) * 100 : 0,
    dropoutPct: val.total > 0 ? (val.countsByStatus.dropout_transfer / val.total) * 100 : 0,
  }));

  const sortMode = opts?.sortBy ?? 'count';
  list.sort((a, b) => {
    if (sortMode === 'order') {
      const oa = a.order ?? 0;
      const ob = b.order ?? 0;
      if (oa === 0 && ob > 0) return 1;
      if (ob === 0 && oa > 0) return -1;
      if (oa !== ob) return oa - ob;
      return a.label.localeCompare(b.label);
    }
    if (sortMode === 'activePct') {
      return b.activePct - a.activePct || b.total - a.total;
    }
    if (sortMode === 'dropoutPct') {
      return b.dropoutPct - a.dropoutPct || b.total - a.total;
    }
    return b.total - a.total || a.label.localeCompare(b.label);
  });

  return list;
}

export interface PivotMatrixResult {
  rowKeys: string[];
  colKeys: string[];
  cells: Map<string, number>;
  rowTotals: Map<string, number>;
  colTotals: Map<string, number>;
  grandTotal: number;
  maxCell: number;
}

export function buildPivotMatrix(
  rows: EnrichedStudentRecord[],
  rowDim: PivotDimensionKey,
  colDim: PivotDimensionKey
): PivotMatrixResult {
  const cells = new Map<string, number>();
  const rowTotals = new Map<string, number>();
  const colTotals = new Map<string, number>();
  const rowOrderMap = new Map<string, number>();
  const colOrderMap = new Map<string, number>();

  for (const r of rows) {
    const rk = getDimensionValue(r, rowDim);
    const ck = getDimensionValue(r, colDim);
    const cellKey = `${rk}\u0000${ck}`;
    cells.set(cellKey, (cells.get(cellKey) ?? 0) + 1);
    rowTotals.set(rk, (rowTotals.get(rk) ?? 0) + 1);
    colTotals.set(ck, (colTotals.get(ck) ?? 0) + 1);

    if (rowDim === 'intakeCourse' && !rowOrderMap.has(rk)) {
      rowOrderMap.set(rk, r.intakeCourseOrder);
    }
    if (colDim === 'intakeCourse' && !colOrderMap.has(ck)) {
      colOrderMap.set(ck, r.intakeCourseOrder);
    }
  }

  const sortKeys = (keys: string[], dim: PivotDimensionKey, totals: Map<string, number>, orderMap: Map<string, number>) => {
    if (dim === 'statusGroup') {
      const order = STATUS_GROUPS.map((g) => g.shortLabel);
      return keys.sort((a, b) => order.indexOf(a) - order.indexOf(b));
    }
    if (dim === 'creditBucket') {
      const order = CREDIT_BUCKET_ORDER.map((g) => g.label);
      return keys.sort((a, b) => order.indexOf(a) - order.indexOf(b));
    }
    if (dim === 'intakeCourse') {
      return keys.sort((a, b) => {
        const oa = orderMap.get(a) ?? 0;
        const ob = orderMap.get(b) ?? 0;
        if (oa === 0 && ob > 0) return 1;
        if (ob === 0 && oa > 0) return -1;
        return oa - ob || a.localeCompare(b);
      });
    }
    if (dim === 'intakeYear') {
      return keys.sort((a, b) => {
        const na = /^\d{4}$/.test(a) ? Number(a) : 99999;
        const nb = /^\d{4}$/.test(b) ? Number(b) : 99999;
        return na - nb || a.localeCompare(b);
      });
    }
    return keys.sort((a, b) => (totals.get(b) ?? 0) - (totals.get(a) ?? 0) || a.localeCompare(b));
  };

  const rowKeys = sortKeys(Array.from(rowTotals.keys()), rowDim, rowTotals, rowOrderMap);
  const colKeys = sortKeys(Array.from(colTotals.keys()), colDim, colTotals, colOrderMap);

  let maxCell = 0;
  for (const v of cells.values()) {
    if (v > maxCell) maxCell = v;
  }

  return {
    rowKeys,
    colKeys,
    cells,
    rowTotals,
    colTotals,
    grandTotal: rows.length,
    maxCell,
  };
}

export interface SmartInsight {
  label: string;
  value: string;
  detail: string;
  tone: 'navy' | 'emerald' | 'amber' | 'rose' | 'neutral';
}

export function generateSmartInsights(rows: EnrichedStudentRecord[]): SmartInsight[] {
  if (rows.length === 0) return [];
  const total = rows.length;
  const insights: SmartInsight[] = [];

  // 1. Largest major
  const majors = buildStackedBreakdown(rows, (r) => r.major).filter(
    (m) => m.key !== 'Chưa có ngành'
  );
  if (majors.length > 0) {
    const top = majors[0];
    insights.push({
      label: 'Ngành đông nhất',
      value: top.label,
      detail: `${top.total.toLocaleString()} SV (${((top.total / total) * 100).toFixed(1)}%) · ${top.activePct.toFixed(0)}% đang học`,
      tone: 'navy',
    });
  }

  // 2. Peak intake course
  const cohorts = buildStackedBreakdown(rows, (r) => r.intakeCourse, {
    orderFn: (_k, sample) => sample.intakeCourseOrder,
    sortBy: 'count',
  }).filter((c) => c.key !== 'Chưa rõ');
  if (cohorts.length > 0) {
    const peak = cohorts[0];
    insights.push({
      label: 'Kỳ nhập học cao nhất',
      value: peak.label,
      detail: `${peak.total.toLocaleString()} SV (${((peak.total / total) * 100).toFixed(1)}%)`,
      tone: 'emerald',
    });
  }

  // 3. Highest attrition major (min 5 students so small outliers don't skew)
  const majorsWithSize = majors.filter((m) => m.total >= 5);
  if (majorsWithSize.length > 0) {
    const highestDrop = [...majorsWithSize].sort((a, b) => b.dropoutPct - a.dropoutPct)[0];
    insights.push({
      label: highestDrop.dropoutPct > 0 ? 'Tỷ lệ DO/Chuyển cao nhất' : 'Ngành giữ chân tốt nhất',
      value: highestDrop.label,
      detail:
        highestDrop.dropoutPct > 0
          ? `${highestDrop.countsByStatus.dropout_transfer} SV (${highestDrop.dropoutPct.toFixed(1)}%)`
          : `0% DO/Chuyển (${highestDrop.total} SV)`,
      tone: highestDrop.dropoutPct >= 20 ? 'rose' : 'amber',
    });
  }

  // 4. Average completed credits or Reback/Defer watch
  const withCredits = rows.filter((r) => r.totalCreditComplete !== null);
  const rebackCount = rows.filter((r) => r.hasReback).length;
  const deferCount = rows.filter((r) => r.statusGroup === 'defer_waiting').length;
  if (withCredits.length > 0) {
    const avg =
      withCredits.reduce((sum, r) => sum + (r.totalCreditComplete ?? 0), 0) / withCredits.length;
    insights.push({
      label: 'Tín chỉ hoàn tất TB',
      value: `${avg.toFixed(1)} TC`,
      detail: `Tính trên ${withCredits.length.toLocaleString()} SV có dữ liệu · ${rebackCount} SV có QĐ REBACK`,
      tone: 'neutral',
    });
  } else {
    insights.push({
      label: 'Cần theo dõi (Defer / Chờ)',
      value: `${deferCount.toLocaleString()} SV`,
      detail: `${((deferCount / total) * 100).toFixed(1)}% tập lọc · ${rebackCount} SV có QĐ REBACK`,
      tone: 'amber',
    });
  }

  return insights;
}

export function formatPct(part: number, total: number, digits = 1): string {
  if (!total || total <= 0) return '0%';
  return `${((part / total) * 100).toFixed(digits)}%`;
}
