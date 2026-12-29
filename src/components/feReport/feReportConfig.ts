import { Student } from '../../types';
import { FeProgramGroup } from '../../services/feReportService';
import { mapMajorToSheet } from '../../utils/mappingRules';
import { formatTermMmmYy } from '../../utils/classArrangement/slotRules';

export type FeFlowSection = 'inflow' | 'completion' | 'outflow' | 'academic';

export interface FeCategoryDef {
  key: string;
  label: string;
  shortLabel: string;
  section: FeFlowSection;
  sectionOrder: number;
  hint: string;
}

export interface FeSectionMeta {
  key: FeFlowSection;
  label: string;
  shortLabel: string;
  color: string;
  softBg: string;
  borderColor: string;
  textColor: string;
}

export const FE_FLOW_SECTIONS: FeSectionMeta[] = [
  {
    key: 'inflow',
    label: 'Tăng / Đầu vào',
    shortLabel: 'Đầu vào',
    color: '#059669',
    softBg: '#ECFDF5',
    borderColor: '#A7F3D0',
    textColor: '#047857',
  },
  {
    key: 'completion',
    label: 'Đầu ra tích cực (Tốt nghiệp / Hoàn thành)',
    shortLabel: 'TN / Hoàn thành',
    color: '#2563EB',
    softBg: '#EFF6FF',
    borderColor: '#BFDBFE',
    textColor: '#1D4ED8',
  },
  {
    key: 'outflow',
    label: 'Giảm / Rời đi',
    shortLabel: 'Rời đi',
    color: '#E11D48',
    softBg: '#FFF1F2',
    borderColor: '#FECDD3',
    textColor: '#BE123C',
  },
  {
    key: 'academic',
    label: 'Biến động học vụ (Học đi / Học lại / Bảo lưu / Chờ)',
    shortLabel: 'Học vụ',
    color: '#D97706',
    softBg: '#FFFBEB',
    borderColor: '#FDE68A',
    textColor: '#B45309',
  },
];

export const FE_SECTION_MAP: Record<FeFlowSection, FeSectionMeta> = FE_FLOW_SECTIONS.reduce(
  (acc, s) => {
    acc[s.key] = s;
    return acc;
  },
  {} as Record<FeFlowSection, FeSectionMeta>
);

export const FE_REPORT_CATEGORIES: FeCategoryDef[] = [
  {
    key: 'ne_new',
    label: 'Số SV tuyển mới (NE có QĐ)',
    shortLabel: 'NE mới (có QĐ)',
    section: 'inflow',
    sectionOrder: 1,
    hint: 'Sinh viên nhập học mới đã có quyết định NE.',
  },
  {
    key: 'drop_in',
    label: 'DropIn (Chuyển tiếp giai đoạn, chuyển trường, lên lớp)',
    shortLabel: 'DropIn',
    section: 'inflow',
    sectionOrder: 2,
    hint: 'Chuyển tiếp giai đoạn, chuyển từ trường/hệ khác hoặc lên lớp.',
  },
  {
    key: 'change_location_from',
    label: 'Chuyển đến nội bộ (Change location from)',
    shortLabel: 'Chuyển đến nội bộ',
    section: 'inflow',
    sectionOrder: 3,
    hint: 'Sinh viên chuyển từ campus khác về Đà Nẵng.',
  },
  {
    key: 'reback',
    label: 'Nhập học trở lại (Reback)',
    shortLabel: 'Reback',
    section: 'inflow',
    sectionOrder: 4,
    hint: 'Sinh viên quay lại học sau thời gian bảo lưu / tạm nghỉ.',
  },
  {
    key: 'graduated',
    label: 'Tốt nghiệp',
    shortLabel: 'Tốt nghiệp',
    section: 'completion',
    sectionOrder: 5,
    hint: 'Sinh viên đủ điều kiện / có quyết định tốt nghiệp.',
  },
  {
    key: 'stage_complete',
    label: 'Hoàn thành giai đoạn',
    shortLabel: 'Hoàn thành giai đoạn',
    section: 'completion',
    sectionOrder: 6,
    hint: 'Sinh viên hoàn thành giai đoạn (ví dụ hoàn thành GC / chuyển tiếp).',
  },
  {
    key: 'change_location_to',
    label: 'Chuyển đi nội bộ (Change location to)',
    shortLabel: 'Chuyển đi nội bộ',
    section: 'outflow',
    sectionOrder: 7,
    hint: 'Sinh viên chuyển từ Đà Nẵng sang campus khác.',
  },
  {
    key: 'dropout',
    label: 'Thôi học (DO)',
    shortLabel: 'Thôi học (DO)',
    section: 'outflow',
    sectionOrder: 8,
    hint: 'Sinh viên thôi học / có quyết định DO.',
  },
  {
    key: 'completion_non_grad',
    label: 'Không tốt nghiệp (Completion)',
    shortLabel: 'Không TN (Completion)',
    section: 'outflow',
    sectionOrder: 9,
    hint: 'Hoàn tất chương trình không cấp bằng tốt nghiệp / Completion.',
  },
  {
    key: 'study_on',
    label: 'Học đi',
    shortLabel: 'Học đi',
    section: 'academic',
    sectionOrder: 10,
    hint: 'Sinh viên đăng ký / học môn mới trong kỳ.',
  },
  {
    key: 'retake',
    label: 'Học lại',
    shortLabel: 'Học lại',
    section: 'academic',
    sectionOrder: 11,
    hint: 'Sinh viên học lại môn chưa đạt.',
  },
  {
    key: 'defer',
    label: 'Tạm nghỉ (defer)',
    shortLabel: 'Tạm nghỉ (defer)',
    section: 'academic',
    sectionOrder: 12,
    hint: 'Sinh viên bảo lưu / tạm nghỉ học.',
  },
  {
    key: 'pending',
    label: 'Chờ (pending)',
    shortLabel: 'Chờ (pending)',
    section: 'academic',
    sectionOrder: 13,
    hint: 'Sinh viên đang ở trạng thái chờ xử lý / pending.',
  },
];

export const FE_CATEGORY_MAP: Record<string, FeCategoryDef> = FE_REPORT_CATEGORIES.reduce(
  (acc, c) => {
    acc[c.key] = c;
    return acc;
  },
  {} as Record<string, FeCategoryDef>
);

export interface FeGroupMeta {
  key: FeProgramGroup;
  label: string;
  color: string;
  softBg: string;
  borderColor: string;
  textColor: string;
}

export const FE_PROGRAM_GROUPS: FeGroupMeta[] = [
  {
    key: 'GC',
    label: 'GC',
    color: '#6366F1',
    softBg: '#EEF2FF',
    borderColor: '#C7D2FE',
    textColor: '#4338CA',
  },
  {
    key: 'BUS',
    label: 'BUS',
    color: '#D97706',
    softBg: '#FFFBEB',
    borderColor: '#FDE68A',
    textColor: '#B45309',
  },
  {
    key: 'MCMN',
    label: 'MCMN',
    color: '#DB2777',
    softBg: '#FDF2F8',
    borderColor: '#FBCFE8',
    textColor: '#BE185D',
  },
  {
    key: 'CS',
    label: 'CS',
    color: '#0D9488',
    softBg: '#F0FDFA',
    borderColor: '#99F6E4',
    textColor: '#0F766E',
  },
];

export const FE_GROUP_MAP: Record<FeProgramGroup, FeGroupMeta> = FE_PROGRAM_GROUPS.reduce(
  (acc, g) => {
    acc[g.key] = g;
    return acc;
  },
  {} as Record<FeProgramGroup, FeGroupMeta>
);

/**
 * Parse a pasted blob of Student ID VN values (newline, tab, comma, semicolon, or whitespace separated).
 * Preserves first-seen order and deduplicates uppercase codes.
 */
export function parsePastedStudentCodes(raw: string): {
  uniqueCodes: string[];
  duplicateCount: number;
  ignoredTokens: string[];
} {
  const tokens = String(raw || '')
    .split(/[\r\n,;\t ]+/)
    .map((t) => t.trim().toUpperCase())
    .filter(Boolean);

  const seen = new Set<string>();
  const uniqueCodes: string[] = [];
  let duplicateCount = 0;
  const ignoredTokens: string[] = [];

  for (const tok of tokens) {
    // Strip common invisible chars / surrounding quotes
    const clean = tok.replace(/^["'`]+|["'`]+$/g, '').trim();
    if (!clean) continue;
    // Skip accidental header words pasted from Excel
    if (['STD', 'ID', 'VN', 'MSSV', 'STUDENT', 'CODE', 'STD.ID', 'STT', 'FULL', 'NAME'].includes(clean)) {
      ignoredTokens.push(clean);
      continue;
    }
    if (clean.length < 3 || !/[0-9]/.test(clean)) {
      ignoredTokens.push(clean);
      continue;
    }
    if (seen.has(clean)) {
      duplicateCount += 1;
      continue;
    }
    seen.add(clean);
    uniqueCodes.push(clean);
  }

  return { uniqueCodes, duplicateCount, ignoredTokens };
}

/**
 * Automatically suggests which FE group (GC / BUS / MCMN / CS) a student belongs to.
 */
export function detectFeProgramGroup(
  student: Student | null | undefined,
  categoryKey?: string
): { group: FeProgramGroup; reason: string } {
  if (!student) {
    return { group: 'GC', reason: 'Mặc định (chưa có trong Core DB)' };
  }

  const statusLower = String(student.status || '').toLowerCase();
  // Stage completion / GC status hints
  const isGcStatus =
    statusLower.includes('global citizen') ||
    statusLower.includes('waiting for b2') ||
    statusLower.includes('wait b2') ||
    statusLower.includes('english') ||
    statusLower.includes('foundation') ||
    /\bgc\b/.test(statusLower);

  if (categoryKey === 'stage_complete' && isGcStatus) {
    return { group: 'GC', reason: `Status: ${student.status}` };
  }

  if (isGcStatus) {
    return { group: 'GC', reason: `Status thuộc GC (${student.status})` };
  }

  const matched = mapMajorToSheet(
    student.course_intake,
    student.major_intake,
    student.curriculum
  );
  if (matched.sheetCode?.startsWith('CS')) {
    return { group: 'CS', reason: `Ngành ${student.major_intake || student.course_intake}` };
  }
  if (matched.sheetCode?.startsWith('MCMN')) {
    return { group: 'MCMN', reason: `Ngành ${student.major_intake || student.course_intake}` };
  }
  if (matched.sheetCode?.startsWith('BUS')) {
    return { group: 'BUS', reason: `Ngành ${student.major_intake || student.course_intake}` };
  }

  // Additional keyword fallbacks
  const blob = `${student.course_intake || ''} ${student.major_intake || ''}`.toLowerCase();
  if (blob.includes('computer') || blob.includes('software') || blob.includes('it') || blob.includes('data')) {
    return { group: 'CS', reason: 'Từ khóa ngành CNTT/CS' };
  }
  if (blob.includes('media') || blob.includes('comm') || blob.includes('pr')) {
    return { group: 'MCMN', reason: 'Từ khóa ngành Truyền thông' };
  }
  if (blob.includes('bus') || blob.includes('market') || blob.includes('manage')) {
    return { group: 'BUS', reason: 'Từ khóa ngành Kinh doanh' };
  }

  return { group: 'GC', reason: 'Chưa xác định chuyên ngành → mặc định GC' };
}

export function formatStudentIntakeMmmYy(raw?: string | null): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  const fmt = formatTermMmmYy(s);
  return fmt && fmt !== '—' ? fmt : s;
}

export function getMonthLabel(month: number, year: number): string {
  return `Tháng ${String(month).padStart(2, '0')}/${year}`;
}

export function formatDelta(cur: number, prev: number | null): {
  text: string;
  tone: 'up' | 'down' | 'flat' | 'none';
} {
  if (prev === null) return { text: '—', tone: 'none' };
  const diff = cur - prev;
  if (diff > 0) return { text: `+${diff}`, tone: 'up' };
  if (diff < 0) return { text: `${diff}`, tone: 'down' };
  return { text: '0', tone: 'flat' };
}
