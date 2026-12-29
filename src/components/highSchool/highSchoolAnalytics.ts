import { Student } from '../../types';
import { StudentHighSchoolRow } from '../../services/highSchoolService';
import {
  STATUS_GROUPS,
  STATUS_GROUP_MAP,
  StatusGroupKey,
  classifyStatusGroup,
  extractIntakeYear,
  formatProgramShort,
  normalizeScholarshipGroup,
} from '../statistics/statsAnalytics';
import { formatTermMmmYy } from '../../utils/classArrangement/slotRules';
import { parseSemToOrder } from '../../utils/failedCourses';

export type SchoolTypeKey =
  | 'specialized'
  | 'international'
  | 'private_vn'
  | 'public_vn'
  | 'unclassified'
  | 'missing';

export interface SchoolTypeMeta {
  key: SchoolTypeKey;
  label: string;
  shortLabel: string;
  color: string;
  softBg: string;
  textColor: string;
  borderColor: string;
}

export const SCHOOL_TYPES: SchoolTypeMeta[] = [
  {
    key: 'public_vn',
    label: 'Công lập trong nước',
    shortLabel: 'Công lập VN',
    color: '#0D9488',
    softBg: '#F0FDFA',
    textColor: '#0F766E',
    borderColor: '#99F6E4',
  },
  {
    key: 'private_vn',
    label: 'Tư thục trong nước',
    shortLabel: 'Tư thục VN',
    color: '#EA580C',
    softBg: '#FFF7ED',
    textColor: '#C2410C',
    borderColor: '#FED7AA',
  },
  {
    key: 'specialized',
    label: 'Trường Chuyên',
    shortLabel: 'Chuyên',
    color: '#4F46E5',
    softBg: '#EEF2FF',
    textColor: '#4338CA',
    borderColor: '#C7D2FE',
  },
  {
    key: 'international',
    label: 'Trường Nước ngoài / Quốc tế',
    shortLabel: 'Nước ngoài',
    color: '#DB2777',
    softBg: '#FDF2F8',
    textColor: '#BE185D',
    borderColor: '#FBCFE8',
  },
  {
    key: 'unclassified',
    label: 'Chưa phân loại',
    shortLabel: 'Chưa phân loại',
    color: '#64748B',
    softBg: '#F8FAFC',
    textColor: '#475569',
    borderColor: '#CBD5E1',
  },
  {
    key: 'missing',
    label: 'Chưa cập nhật trường',
    shortLabel: 'Thiếu dữ liệu',
    color: '#D97706',
    softBg: '#FFFBEB',
    textColor: '#B45309',
    borderColor: '#FDE68A',
  },
];

export const SCHOOL_TYPE_MAP: Record<SchoolTypeKey, SchoolTypeMeta> = SCHOOL_TYPES.reduce(
  (acc, m) => {
    acc[m.key] = m;
    return acc;
  },
  {} as Record<SchoolTypeKey, SchoolTypeMeta>
);

export function resolvePrimarySchoolType(hs?: StudentHighSchoolRow | null): SchoolTypeKey {
  if (!hs || !hs.school_name || !hs.school_name.trim()) return 'missing';
  if (hs.is_specialized) return 'specialized';
  if (hs.is_international) return 'international';
  if (hs.is_private_vn) return 'private_vn';
  if (hs.is_public_vn) return 'public_vn';
  return 'unclassified';
}

export interface EnrichedHighSchoolStudent {
  student_code: string;
  student_login: string;
  full_name: string;
  statusRaw: string;
  statusGroup: StatusGroupKey;
  program: string;
  programShort: string;
  major: string;
  intakeYear: string;
  intakeCourse: string;
  intakeCourseOrder: number;
  scholarshipGroup: string;
  hasScholarship: boolean;
  totalCreditComplete: number | null;
  schoolName: string;
  province: string;
  schoolType: SchoolTypeKey;
  hasSchool: boolean;
  is_specialized: boolean;
  is_international: boolean;
  is_private_vn: boolean;
  is_public_vn: boolean;
  notes?: string;
  searchBlob: string;
}

export interface HighSchoolCatalogEntry {
  school_name: string;
  province: string;
  is_specialized: boolean;
  is_international: boolean;
  is_private_vn: boolean;
  is_public_vn: boolean;
  count: number;
}

function parseNumericCredit(raw?: string | number | null): number | null {
  if (raw === null || raw === undefined) return null;
  const s = String(raw).trim().replace(/,/g, '');
  if (!s || s === '-' || s === '—') return null;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export function joinStudentsWithHighSchools(
  students: Student[],
  hsRows: StudentHighSchoolRow[]
): {
  records: EnrichedHighSchoolStudent[];
  orphanHighSchools: StudentHighSchoolRow[];
  schoolCatalog: HighSchoolCatalogEntry[];
} {
  const hsMap = new Map<string, StudentHighSchoolRow>();
  for (const h of hsRows) {
    const code = h.student_code.trim().toUpperCase();
    if (code) hsMap.set(code, h);
  }

  const seenStudentCodes = new Set<string>();
  const records: EnrichedHighSchoolStudent[] = [];

  for (const s of students) {
    const code = String(s.student_code || '').trim().toUpperCase();
    if (!code || seenStudentCodes.has(code)) continue;
    seenStudentCodes.add(code);

    const hs = hsMap.get(code);
    const schoolName = hs?.school_name?.trim() || '';
    const hasSchool = schoolName.length > 0;
    const province = hasSchool ? hs?.province?.trim() || 'Chưa rõ tỉnh/thành' : 'Chưa cập nhật';
    const schoolType = resolvePrimarySchoolType(hs);

    const statusRaw = String(s.status || '').trim() || 'Chưa rõ';
    const statusGroup = classifyStatusGroup(statusRaw);
    const program = String(s.course_intake || '').trim() || 'Chưa có CT';
    const programShort = formatProgramShort(s.course_intake);
    const major = String(s.major_intake || '').trim() || 'Chưa có ngành';
    const rawIntakeCourse = String(s.intake_course || '').trim();
    const formattedCourse = rawIntakeCourse ? formatTermMmmYy(rawIntakeCourse) : 'Chưa rõ';
    const intakeCourse = formattedCourse && formattedCourse !== '—' ? formattedCourse : 'Chưa rõ';
    const intakeCourseOrder = parseSemToOrder(rawIntakeCourse || intakeCourse)?.order ?? 0;
    const intakeYear = extractIntakeYear(s.intake, intakeCourse);
    const scholarshipGroup = normalizeScholarshipGroup(s.scholarship);
    const hasScholarship = scholarshipGroup !== 'Không học bổng';
    const totalCreditComplete = parseNumericCredit(s.total_credit_complete);

    records.push({
      student_code: code,
      student_login: String(s.student_login || '').trim(),
      full_name: String(s.full_name || '').trim() || '—',
      statusRaw,
      statusGroup,
      program,
      programShort,
      major,
      intakeYear,
      intakeCourse,
      intakeCourseOrder,
      scholarshipGroup,
      hasScholarship,
      totalCreditComplete,
      schoolName: hasSchool ? schoolName : 'Chưa cập nhật trường',
      province,
      schoolType,
      hasSchool,
      is_specialized: Boolean(hs?.is_specialized),
      is_international: Boolean(hs?.is_international),
      is_private_vn: Boolean(hs?.is_private_vn),
      is_public_vn: Boolean(hs?.is_public_vn),
      notes: hs?.notes,
      searchBlob: [code, s.student_login, s.full_name, schoolName, province, major, statusRaw, intakeCourse]
        .filter(Boolean)
        .join(' ')
        .toLowerCase(),
    });
  }

  // High school rows whose MSSV is not in core_students
  const orphanHighSchools = hsRows.filter(
    (h) => !seenStudentCodes.has(h.student_code.trim().toUpperCase())
  );

  // Build autocomplete catalog of known schools with most common province & flags
  const catalogMap = new Map<string, HighSchoolCatalogEntry>();
  for (const h of hsRows) {
    const cleanName = h.school_name.trim().replace(/\s+/g, ' ');
    if (!cleanName) continue;
    const key = cleanName.toLowerCase();
    const existing = catalogMap.get(key);
    if (existing) {
      existing.count += 1;
      if (!existing.province && h.province) existing.province = h.province.trim();
      if (h.is_specialized) existing.is_specialized = true;
      if (h.is_international) existing.is_international = true;
      if (h.is_private_vn) existing.is_private_vn = true;
      if (h.is_public_vn) existing.is_public_vn = true;
    } else {
      catalogMap.set(key, {
        school_name: cleanName,
        province: h.province.trim(),
        is_specialized: Boolean(h.is_specialized),
        is_international: Boolean(h.is_international),
        is_private_vn: Boolean(h.is_private_vn),
        is_public_vn: Boolean(h.is_public_vn),
        count: 1,
      });
    }
  }

  const schoolCatalog = Array.from(catalogMap.values()).sort(
    (a, b) => b.count - a.count || a.school_name.localeCompare(b.school_name)
  );

  return { records, orphanHighSchools, schoolCatalog };
}

export interface HighSchoolFilters {
  schoolTypes: SchoolTypeKey[];
  provinces: string[];
  schools: string[];
  statusGroups: StatusGroupKey[];
  intakeCourses: string[];
  majors: string[];
  programs: string[];
  scholarships: string[];
  searchQuery: string;
}

export const EMPTY_HS_FILTERS: HighSchoolFilters = {
  schoolTypes: [],
  provinces: [],
  schools: [],
  statusGroups: [],
  intakeCourses: [],
  majors: [],
  programs: [],
  scholarships: [],
  searchQuery: '',
};

export function hasActiveHsFilters(f: HighSchoolFilters): boolean {
  return (
    f.schoolTypes.length > 0 ||
    f.provinces.length > 0 ||
    f.schools.length > 0 ||
    f.statusGroups.length > 0 ||
    f.intakeCourses.length > 0 ||
    f.majors.length > 0 ||
    f.programs.length > 0 ||
    f.scholarships.length > 0 ||
    f.searchQuery.trim().length > 0
  );
}

export function matchesHsFilters(
  r: EnrichedHighSchoolStudent,
  f: HighSchoolFilters,
  ignore?: keyof HighSchoolFilters
): boolean {
  if (ignore !== 'schoolTypes' && f.schoolTypes.length > 0) {
    if (!f.schoolTypes.includes(r.schoolType)) return false;
  }
  if (ignore !== 'provinces' && f.provinces.length > 0) {
    if (!f.provinces.includes(r.province)) return false;
  }
  if (ignore !== 'schools' && f.schools.length > 0) {
    if (!f.schools.includes(r.schoolName)) return false;
  }
  if (ignore !== 'statusGroups' && f.statusGroups.length > 0) {
    if (!f.statusGroups.includes(r.statusGroup)) return false;
  }
  if (ignore !== 'intakeCourses' && f.intakeCourses.length > 0) {
    if (!f.intakeCourses.includes(r.intakeCourse)) return false;
  }
  if (ignore !== 'majors' && f.majors.length > 0) {
    if (!f.majors.includes(r.major)) return false;
  }
  if (ignore !== 'programs' && f.programs.length > 0) {
    if (!f.programs.includes(r.program)) return false;
  }
  if (ignore !== 'scholarships' && f.scholarships.length > 0) {
    if (!f.scholarships.includes(r.scholarshipGroup)) return false;
  }
  if (ignore !== 'searchQuery' && f.searchQuery.trim().length > 0) {
    if (!r.searchBlob.includes(f.searchQuery.trim().toLowerCase())) return false;
  }
  return true;
}

export interface GroupOutcomeStats {
  key: string;
  label: string;
  sublabel?: string;
  total: number;
  countsByStatus: Record<StatusGroupKey, number>;
  activeCount: number;
  gradCount: number;
  deferCount: number;
  dropoutCount: number;
  retentionPct: number; // (active + graduated) / total
  dropoutPct: number;
  scholarshipCount: number;
  scholarshipPct: number;
  avgCredits: number | null;
  creditCount: number;
  distinctSchools?: number;
}

export function buildGroupOutcomeStats(
  rows: EnrichedHighSchoolStudent[],
  keyFn: (r: EnrichedHighSchoolStudent) => string,
  sublabelFn?: (sample: EnrichedHighSchoolStudent) => string
): GroupOutcomeStats[] {
  const map = new Map<
    string,
    {
      sample: EnrichedHighSchoolStudent;
      total: number;
      countsByStatus: Record<StatusGroupKey, number>;
      scholarshipCount: number;
      creditSum: number;
      creditCount: number;
      schoolSet: Set<string>;
    }
  >();

  for (const r of rows) {
    const k = keyFn(r);
    let b = map.get(k);
    if (!b) {
      b = {
        sample: r,
        total: 0,
        countsByStatus: {
          active: 0,
          graduated: 0,
          defer_waiting: 0,
          dropout_transfer: 0,
          other: 0,
        },
        scholarshipCount: 0,
        creditSum: 0,
        creditCount: 0,
        schoolSet: new Set(),
      };
      map.set(k, b);
    }
    b.total += 1;
    b.countsByStatus[r.statusGroup] += 1;
    if (r.hasScholarship) b.scholarshipCount += 1;
    if (r.totalCreditComplete !== null) {
      b.creditSum += r.totalCreditComplete;
      b.creditCount += 1;
    }
    if (r.hasSchool) b.schoolSet.add(r.schoolName.toLowerCase());
  }

  return Array.from(map.entries()).map(([key, b]) => {
    const activeCount = b.countsByStatus.active;
    const gradCount = b.countsByStatus.graduated;
    const deferCount = b.countsByStatus.defer_waiting;
    const dropoutCount = b.countsByStatus.dropout_transfer;
    return {
      key,
      label: key,
      sublabel: sublabelFn ? sublabelFn(b.sample) : undefined,
      total: b.total,
      countsByStatus: b.countsByStatus,
      activeCount,
      gradCount,
      deferCount,
      dropoutCount,
      retentionPct: b.total > 0 ? ((activeCount + gradCount) / b.total) * 100 : 0,
      dropoutPct: b.total > 0 ? (dropoutCount / b.total) * 100 : 0,
      scholarshipCount: b.scholarshipCount,
      scholarshipPct: b.total > 0 ? (b.scholarshipCount / b.total) * 100 : 0,
      avgCredits: b.creditCount > 0 ? b.creditSum / b.creditCount : null,
      creditCount: b.creditCount,
      distinctSchools: b.schoolSet.size,
    };
  });
}

export type HsPivotDimKey =
  | 'schoolType'
  | 'province'
  | 'major'
  | 'program'
  | 'intakeCourse'
  | 'statusGroup';

export const HS_PIVOT_DIMENSIONS: Array<{ key: HsPivotDimKey; label: string }> = [
  { key: 'schoolType', label: 'Loại trường' },
  { key: 'province', label: 'Tỉnh / thành / quốc gia' },
  { key: 'major', label: 'Ngành (Major)' },
  { key: 'program', label: 'Chương trình (Course)' },
  { key: 'intakeCourse', label: 'Intake course (Mmm-YY)' },
  { key: 'statusGroup', label: 'Nhóm trạng thái' },
];

export function getHsDimValue(r: EnrichedHighSchoolStudent, dim: HsPivotDimKey): string {
  switch (dim) {
    case 'schoolType':
      return SCHOOL_TYPE_MAP[r.schoolType].shortLabel;
    case 'province':
      return r.province;
    case 'major':
      return r.major;
    case 'program':
      return r.programShort;
    case 'intakeCourse':
      return r.intakeCourse;
    case 'statusGroup':
      return STATUS_GROUP_MAP[r.statusGroup].shortLabel;
  }
}

export interface HsInsight {
  label: string;
  value: string;
  detail: string;
  tone: 'blue' | 'emerald' | 'violet' | 'amber' | 'rose';
}

export function generateHighSchoolInsights(rows: EnrichedHighSchoolStudent[]): HsInsight[] {
  const covered = rows.filter((r) => r.hasSchool);
  if (covered.length === 0) return [];
  const insights: HsInsight[] = [];

  // 1. Top feeder school
  const schools = buildGroupOutcomeStats(
    covered,
    (r) => r.schoolName,
    (s) => s.province
  ).sort((a, b) => b.total - a.total);
  if (schools.length > 0) {
    const top = schools[0];
    insights.push({
      label: 'Trường nguồn số 1',
      value: top.label,
      detail: `${top.total} SV (${((top.total / covered.length) * 100).toFixed(1)}%) · Giữ chân ${top.retentionPct.toFixed(0)}%`,
      tone: 'blue',
    });
  }

  // 2. Top province
  const provinces = buildGroupOutcomeStats(covered, (r) => r.province).sort(
    (a, b) => b.total - a.total
  );
  if (provinces.length > 0) {
    const topProv = provinces[0];
    insights.push({
      label: 'Địa phương dẫn đầu',
      value: topProv.label,
      detail: `${topProv.total} SV (${((topProv.total / covered.length) * 100).toFixed(1)}%) · ${topProv.distinctSchools} trường`,
      tone: 'violet',
    });
  }

  // 3. Best retention school type (min 5 students)
  const typeStats = buildGroupOutcomeStats(
    covered,
    (r) => SCHOOL_TYPE_MAP[r.schoolType].shortLabel
  )
    .filter((t) => t.total >= 5)
    .sort((a, b) => b.retentionPct - a.retentionPct);
  if (typeStats.length > 0) {
    const best = typeStats[0];
    insights.push({
      label: 'Loại trường giữ chân tốt nhất',
      value: best.label,
      detail: `${best.retentionPct.toFixed(1)}% đang học / TN (${best.total} SV)`,
      tone: 'emerald',
    });
  }

  // 4. Highest scholarship rate school type (min 5 students)
  const scholTypes = [...typeStats].sort((a, b) => b.scholarshipPct - a.scholarshipPct);
  if (scholTypes.length > 0) {
    const bestSchol = scholTypes[0];
    insights.push({
      label: 'Tỷ lệ học bổng cao nhất',
      value: bestSchol.label,
      detail: `${bestSchol.scholarshipPct.toFixed(1)}% nhận học bổng (${bestSchol.scholarshipCount}/${bestSchol.total} SV)`,
      tone: 'amber',
    });
  }

  return insights;
}

export function normalizeHeaderForHs(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function parseBoolMark(raw: unknown): boolean {
  if (typeof raw === 'boolean') return raw;
  if (typeof raw === 'number') return raw > 0;
  const s = String(raw ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (!s || s === '0' || s === 'no' || s === 'khong' || s === 'false' || s === '-' || s === '—') {
    return false;
  }
  return ['x', '1', 'true', 'yes', 'co', '✓', '✔', 'v', 'y'].includes(s) || s.includes('x');
}

export { STATUS_GROUPS };
