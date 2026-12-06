/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { FilterSettings } from '../../types/lecturerReport';

export const SWINBURNE_RED = '#C8102E'; // Official Swinburne Red Pantone 186C
export const SWINBURNE_LOGO_URL = '/logo-sut.png';

export const FACULTY_HEAD_OPTIONS = [
  'Dr. Nguyễn Thị Huỳnh Lộc',
  'Dr. Dương Hoài Lan',
  'Dr. Lý Quỳnh Trân',
  'Dr. Võ Thị Kim Oanh',
] as const;

export const DEFAULT_ACADEMIC_OFFICER = 'Nguyễn Đăng Minh Đức';
export const DEFAULT_HEAD_OF_ACADEMIC = 'Dr. Dương Hoài Lan';
export const DEFAULT_FACULTY_HEAD = 'Dr. Nguyễn Thị Huỳnh Lộc';

export const FACULTY_PREFIX_MAP: Record<string, string> = {
  'Dr. Nguyễn Thị Huỳnh Lộc': 'GC',
  'Dr. Lý Quỳnh Trân': 'CS',
  'Dr. Dương Hoài Lan': 'MC',
  'Dr. Võ Thị Kim Oanh': 'BIZ',
};

/**
 * Formats ISO date string (YYYY-MM-DD) to d/m/yy (e.g. 16/9/26) for report file names
 */
export function formatReportFileNameDate(isoDateStr: string): string {
  if (!isoDateStr) return '';
  const parts = isoDateStr.split('-');
  if (parts.length === 3) {
    const day = parseInt(parts[2], 10);
    const month = parseInt(parts[1], 10);
    const yy = parts[0].slice(-2);
    return `${day}/${month}/${yy}`;
  }
  return isoDateStr;
}

/**
 * Returns standardized report filename: {PREFIX}_LecturesHoursReport_{fromDate}-{toDate}
 */
export function getReportFileName(
  facultyHeadOrHeads: string | { name: string }[] | undefined,
  fromDate: string,
  toDate: string
): string {
  let prefix = 'GC';
  if (Array.isArray(facultyHeadOrHeads) && facultyHeadOrHeads.length > 0) {
    const prefixes = facultyHeadOrHeads.map((f) => FACULTY_PREFIX_MAP[f.name] || 'GC');
    prefix = Array.from(new Set(prefixes)).join('_');
  } else if (typeof facultyHeadOrHeads === 'string' && facultyHeadOrHeads) {
    prefix = FACULTY_PREFIX_MAP[facultyHeadOrHeads] || 'GC';
  }
  const fromPart = formatReportFileNameDate(fromDate);
  const toPart = formatReportFileNameDate(toDate);
  return `${prefix}_LecturesHoursReport_${fromPart}-${toPart}`;
}

const getTodayIso = (): string => {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

export const DEFAULT_FILTER_SETTINGS: FilterSettings = {
  reportName: 'Báo cáo giờ dạy 16/09/2026 – 15/10/2026',
  semester: 'Fall',
  year: 2026,
  half: 'Không chia Half',
  fromDate: '2026-09-16',
  toDate: '2026-10-15',
  selectedClasses: [],
  selectedLecturers: [],
  academicOfficer: DEFAULT_ACADEMIC_OFFICER,
  facultyHead: DEFAULT_FACULTY_HEAD,
  facultyHeads: [],
  headOfAcademic: DEFAULT_HEAD_OF_ACADEMIC,
  documentDate: getTodayIso(),
  showAcademicOfficer: true,
  showFacultyHead: false,
  showHeadOfAcademic: true,
};

export const SPECIAL_LECTURER_MAPPING: Record<
  string,
  { fullName: string; emailFpt?: string; title?: string }
> = {
  landh4: {
    fullName: 'Dương Hoài Lan',
    emailFpt: 'landh4@fe.edu.vn',
    title: 'Head of Academic Department',
  },
  huongmv: {
    fullName: 'Mai Vân Hương',
    emailFpt: 'huongvm@fpt.edu.vn',
    title: 'Lecturer',
  },
  huongvm: {
    fullName: 'Mai Vân Hương',
    emailFpt: 'huongvm@fpt.edu.vn',
    title: 'Lecturer',
  },
  locnth: {
    fullName: 'Dr. Nguyễn Thị Huỳnh Lộc',
    emailFpt: 'locnth@fe.edu.vn',
    title: 'Faculty Head (GC)',
  },
  tranlq: {
    fullName: 'Dr. Lý Quỳnh Trân',
    emailFpt: 'tranlq@fe.edu.vn',
    title: 'Faculty Head (CS)',
  },
  oanhvtk8: {
    fullName: 'Dr. Võ Thị Kim Oanh',
    emailFpt: 'oanhvtk8@fe.edu.vn',
    title: 'Faculty Head (BIZ)',
  },
};

export const KNOWN_LECTURER_FALLBACKS: Record<string, string> = {
  landh4: 'Dương Hoài Lan',
  huongmv: 'Mai Vân Hương',
  huongvm: 'Mai Vân Hương',
  tuln11: 'Lê Ngọc Tú',
  hantp9: 'Nguyễn Thị Phương Hà',
  anhttt20: 'Thân Thị Tú Anh',
  anhvv33: 'Võ Vân Anh',
  'paul.allen.benavides': 'Benavides Allen Paul',
  locnth: 'Dr. Nguyễn Thị Huỳnh Lộc',
  thaovtt23: 'Võ Thị Thanh Thảo',
  baotdq2: 'Trương Đình Quốc Bảo',
  hattv7: 'Trần Thị Việt Hà',
  ngocptb29: 'Phan Thị Bích Ngọc',
  kynm: 'Nguyễn Minh Ký',
  nhanptn2: 'Phạm Thị Ngọc Nhân',
  cucttk2: 'Trần Thị Kim Cúc',
  tungtm: 'Trần Minh Tùng',
  minhnht4: 'Nguyễn Hồng Tiểu Minh',
  quangnva: 'Nguyễn Vũ Anh Quang',
  sonnp5: 'Nguyễn Phong Sơn',
  mynhh3: 'Nguyễn Huỳnh Hoài My',
  kumarka: 'Ananta Kumar Kar',
  trapt4: 'Phan Thanh Trà',
  thutt25: 'Trịnh Thị Thu',
  vutt31: 'Trần Thanh Vũ',
};
