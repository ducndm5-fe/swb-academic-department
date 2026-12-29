/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as XLSX from 'xlsx';
import {
  CalculationResult,
  ComparisonResult,
  ComparisonRow,
  FacultyHeadSigner,
  FilterSettings,
  NoteStore,
  OvertimeStore,
  ScheduleRecord,
  LecturerRecord,
  TeachingDeduction,
  TeachingSession,
} from '../../types/lecturerReport';
import { DEFAULT_FILTER_SETTINGS, FACULTY_PREFIX_MAP, getReportFileName } from './constants';
import { calculateTeachingHours } from './calculator';
import { formatLocalDateToISO, parseScheduleDate } from './dateUtils';

export const REPORT_FORMAT_VERSION = '2';

const DEFAULT_PREFIX = 'GC';

const META = {
  formatVersion: 'Report Format Version',
  reportName: 'Report Name',
  semester: 'Semester',
  year: 'Year',
  half: 'Half',
  fromDate: 'From Date',
  toDate: 'To Date',
  selectedClasses: 'Selected Classes',
  selectedLecturers: 'Selected Lecturers',
  academicOfficer: 'Academic Officer',
  facultyHeads: 'Faculty Heads',
  facultyHead: 'Faculty Head',
  headOfAcademic: 'Head of Academic Department',
  documentDate: 'Document Date',
  departmentPrefix: 'Department Code (Prefix)',
  sourceFileName: 'Source File Name',
  exportTimestamp: 'Export Timestamp',
  totalOfficial: 'Total Official Hours',
  totalCod: 'Total COD Hours',
  grandTotal: 'Grand Total Hours',
} as const;

function resolveFacultyHeads(filter: Partial<FilterSettings>): FacultyHeadSigner[] {
  if (filter.facultyHeads && filter.facultyHeads.length > 0) return filter.facultyHeads;
  if (filter.facultyHead) return [{ name: filter.facultyHead, showSignature: true }];
  return [];
}

function departmentPrefix(heads: FacultyHeadSigner[]): string {
  if (heads.length === 0) return DEFAULT_PREFIX;
  return Array.from(new Set(heads.map((h) => FACULTY_PREFIX_MAP[h.name] || DEFAULT_PREFIX))).join('_');
}

export function exportReportExcel(
  result: CalculationResult,
  filter: FilterSettings,
  _overtimeStore: OvertimeStore,
  noteStore: NoteStore = {},
  currentFileName = ''
): string {
  const wb = XLSX.utils.book_new();
  const heads = resolveFacultyHeads(filter);
  const primaryHead = heads[0]?.name || '';

  const metaRows = [
    { Parameter: META.formatVersion, Value: REPORT_FORMAT_VERSION, Note: 'Do not edit' },
    { Parameter: META.reportName, Value: filter.reportName || '', Note: 'Tên biên bản' },
    { Parameter: META.semester, Value: filter.semester ?? '', Note: '' },
    { Parameter: META.year, Value: filter.year ?? '', Note: 'Năm học' },
    { Parameter: META.half, Value: filter.half ?? '', Note: '' },
    { Parameter: META.fromDate, Value: filter.fromDate, Note: 'YYYY-MM-DD' },
    { Parameter: META.toDate, Value: filter.toDate, Note: 'YYYY-MM-DD' },
    { Parameter: META.selectedClasses, Value: JSON.stringify(filter.selectedClasses || []), Note: 'JSON array of class names' },
    { Parameter: META.selectedLecturers, Value: JSON.stringify(filter.selectedLecturers || []), Note: 'JSON array of lecturer IDs' },
    { Parameter: META.academicOfficer, Value: filter.academicOfficer || '', Note: 'Signer' },
    { Parameter: META.facultyHeads, Value: JSON.stringify(heads), Note: 'JSON array of {name, showSignature}' },
    { Parameter: META.facultyHead, Value: primaryHead, Note: 'Primary signer' },
    { Parameter: META.headOfAcademic, Value: filter.headOfAcademic || '', Note: 'Signer' },
    { Parameter: META.documentDate, Value: filter.documentDate || '', Note: 'YYYY-MM-DD' },
    { Parameter: META.departmentPrefix, Value: departmentPrefix(heads), Note: 'GC | CS | MC | BIZ' },
    { Parameter: META.sourceFileName, Value: currentFileName, Note: 'Original schedule data source' },
    { Parameter: META.exportTimestamp, Value: new Date().toISOString(), Note: 'UTC timestamp' },
    { Parameter: META.totalOfficial, Value: String(result.totalOfficialHours), Note: 'Official hours' },
    { Parameter: META.totalCod, Value: String(result.totalOvertimeHours), Note: 'COD hours' },
    { Parameter: META.grandTotal, Value: String(result.grandTotalHours), Note: 'Grand total' },
  ];

  const wsMeta = XLSX.utils.json_to_sheet(metaRows);
  wsMeta['!cols'] = [{ wch: 30 }, { wch: 45 }, { wch: 28 }];
  XLSX.utils.book_append_sheet(wb, wsMeta, 'Meta');

  const summaryRows: Record<string, string | number>[] = result.lecturers.map((l) => ({
    'No.': l.stt,
    Lecturer: l.fullName,
    Type: l.lecturerType || 'Major',
    'Lecturer ID': l.localUser,
    'Official Hours': l.officialHours,
    'COD Hours': l.overtimeHours,
    'Total Hours': l.totalHours,
  }));

  summaryRows.push({
    'No.': 0,
    Lecturer: 'GRAND TOTAL',
    Type: '',
    'Lecturer ID': '',
    'Official Hours': result.totalOfficialHours,
    'COD Hours': result.totalOvertimeHours,
    'Total Hours': result.grandTotalHours,
  });

  const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
  wsSummary['!cols'] = [{ wch: 8 }, { wch: 28 }, { wch: 10 }, { wch: 18 }, { wch: 16 }, { wch: 14 }, { wch: 14 }];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Summary');

  const detailsRows: Record<string, string | number>[] = [];
  result.lecturers.forEach((l) => {
    l.sessions.forEach((s, idx) => {
      detailsRows.push({
        Lecturer: l.fullName,
        'Lecturer ID': l.localUser,
        'No.': idx + 1,
        'Teaching Date': s.dateFormatted,
        Class: s.className,
        Slots: s.slots.join(', '),
        'Session Type': s.isManual ? 'Manual' : 'Schedule',
        'Official Hours': s.officialHours,
        'COD Hours': s.overtimeHours,
        'Daily Total': s.officialHours + s.overtimeHours,
        Note: noteStore?.[s.id] || s.note || '',
        'Session Key': s.id,
      });
    });
  });

  const wsDetails = XLSX.utils.json_to_sheet(detailsRows);
  wsDetails['!cols'] = [
    { wch: 26 },
    { wch: 18 },
    { wch: 6 },
    { wch: 15 },
    { wch: 16 },
    { wch: 16 },
    { wch: 14 },
    { wch: 15 },
    { wch: 14 },
    { wch: 14 },
    { wch: 30 },
    { wch: 40 },
  ];
  XLSX.utils.book_append_sheet(wb, wsDetails, 'Details');

  const baseFileName = getReportFileName(heads, filter.fromDate, filter.toDate).replace(/[\\/:*?"<>|]/g, '_');
  const fullFileName = `${baseFileName}.xlsx`;
  XLSX.writeFile(wb, fullFileName);
  return fullFileName;
}

export interface ImportedLecturerTotal {
  localUser: string;
  fullName: string;
  officialHours: number;
  codHours: number;
  totalHours: number;
}

export interface ImportedReportData {
  success: boolean;
  error?: string;
  fileName: string;
  formatVersion: string;
  filter: Partial<FilterSettings>;
  overtimeStore: OvertimeStore;
  noteStore: NoteStore;
  manualSessions: TeachingSession[];
  importedLecturers: ImportedLecturerTotal[];
  sourceFileName: string;
  warnings: string[];
}

function emptyImport(fileName: string, error: string): ImportedReportData {
  return {
    success: false,
    error,
    fileName,
    formatVersion: '',
    filter: {},
    overtimeStore: {},
    noteStore: {},
    manualSessions: [],
    importedLecturers: [],
    sourceFileName: '',
    warnings: [],
  };
}

function normalizeHeader(key: string): string {
  return key.toLowerCase().replace(/[\s_.\-()]+/g, '');
}

function toNumber(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  const n = parseFloat(String(raw).trim().replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

function toIsoDate(raw: unknown, year: number): string {
  if (raw === null || raw === undefined || raw === '') return '';
  const { date } = parseScheduleDate(raw, year);
  return date ? formatLocalDateToISO(date) : String(raw).trim();
}

function parseJsonArray<T>(raw: string): T[] | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : null;
  } catch {
    return null;
  }
}

export async function importReportExcel(file: File): Promise<ImportedReportData> {
  try {
    const data = await file.arrayBuffer();
    const workbook = XLSX.read(data, { type: 'array', cellDates: true });
    const sheetNames = workbook.SheetNames;

    const metaSheetName = sheetNames.find((s) => s.trim().toLowerCase() === 'meta');
    const summarySheetName = sheetNames.find(
      (s) => s.toLowerCase().includes('summary') || s.toLowerCase().includes('tong_hop')
    );
    const detailsSheetName = sheetNames.find(
      (s) => s.toLowerCase().includes('detail') || s.toLowerCase().includes('chi_tiet')
    );

    if (!summarySheetName && !detailsSheetName) {
      return emptyImport(
        file.name,
        'File không đúng định dạng báo cáo của hệ thống (thiếu sheet Summary/Details). Vui lòng chọn file đã xuất từ chức năng "Xuất Excel".'
      );
    }

    const meta = new Map<string, unknown>();
    if (metaSheetName) {
      const metaRows: Record<string, unknown>[] = XLSX.utils.sheet_to_json(workbook.Sheets[metaSheetName], {
        defval: '',
      });
      for (const row of metaRows) {
        const label = String(row.Parameter ?? '').trim().toLowerCase();
        if (label) meta.set(label, row.Value);
      }
    }
    const metaText = (label: string): string => {
      const v = meta.get(label.toLowerCase());
      return v === undefined || v === null ? '' : String(v).trim();
    };

    const year = toNumber(metaText(META.year)) || Number(DEFAULT_FILTER_SETTINGS.year) || 2026;
    const warnings: string[] = [];

    const formatVersion = metaText(META.formatVersion);
    if (metaSheetName && !formatVersion) {
      warnings.push('File không có phiên bản định dạng (có thể được xuất từ phiên bản cũ). Một số thông tin có thể không khôi phục đầy đủ.');
    }

    const filterUpdates: Partial<FilterSettings> = {};

    const reportName = metaText(META.reportName);
    if (reportName) filterUpdates.reportName = reportName;
    const semester = metaText(META.semester);
    if (semester) filterUpdates.semester = semester;
    if (year && metaText(META.year)) filterUpdates.year = year;
    const half = metaText(META.half);
    if (half) filterUpdates.half = half;

    const fromDate = toIsoDate(meta.get(META.fromDate.toLowerCase()), year);
    const toDate = toIsoDate(meta.get(META.toDate.toLowerCase()), year);
    if (fromDate) filterUpdates.fromDate = fromDate;
    if (toDate) filterUpdates.toDate = toDate;

    const selectedClasses = parseJsonArray<string>(metaText(META.selectedClasses));
    if (selectedClasses) filterUpdates.selectedClasses = selectedClasses.map(String);
    const selectedLecturers = parseJsonArray<string>(metaText(META.selectedLecturers));
    if (selectedLecturers) filterUpdates.selectedLecturers = selectedLecturers.map(String);

    const academicOfficer = metaText(META.academicOfficer);
    if (academicOfficer) filterUpdates.academicOfficer = academicOfficer;
    const headOfAcademic = metaText(META.headOfAcademic);
    if (headOfAcademic) filterUpdates.headOfAcademic = headOfAcademic;
    const documentDate = toIsoDate(meta.get(META.documentDate.toLowerCase()), year);
    if (documentDate) filterUpdates.documentDate = documentDate;

    const primaryHead = metaText(META.facultyHead);
    const headsRaw = parseJsonArray<FacultyHeadSigner | string>(metaText(META.facultyHeads));
    if (headsRaw && headsRaw.length > 0) {
      filterUpdates.facultyHeads = headsRaw.map((h) =>
        typeof h === 'string'
          ? { name: h, showSignature: true }
          : { name: String(h.name), showSignature: h.showSignature !== false }
      );
    } else if (primaryHead) {
      filterUpdates.facultyHeads = [{ name: primaryHead, showSignature: true }];
    }
    if (primaryHead) filterUpdates.facultyHead = primaryHead;

    const overtimeStore: OvertimeStore = {};
    const noteStore: NoteStore = {};
    const manualSessions: TeachingSession[] = [];

    if (detailsSheetName) {
      const detailsRows: Record<string, unknown>[] = XLSX.utils.sheet_to_json(workbook.Sheets[detailsSheetName], {
        defval: '',
      });

      detailsRows.forEach((row, idx) => {
        const f = new Map<string, unknown>();
        for (const [key, val] of Object.entries(row)) f.set(normalizeHeader(key), val);
        const pick = (...keys: string[]): unknown => {
          for (const k of keys) {
            const v = f.get(k);
            if (v !== undefined && v !== null && String(v).trim() !== '') return v;
          }
          return undefined;
        };

        const localUser = String(pick('lecturerid', 'magv', 'user') ?? '')
          .toLowerCase()
          .trim()
          .split('@')[0];
        if (!localUser) return;

        const className = String(pick('class', 'lophoc', 'lop') ?? '').trim();
        const rawDate = pick('teachingdate', 'ngayday', 'date');
        const isoDate = toIsoDate(rawDate, year);
        const rawSessionKey = String(pick('sessionkey') ?? '').trim();
        const sessionKey =
          rawSessionKey || `${localUser}_${isoDate}_${className}`;
        const note = String(pick('note', 'ghichu') ?? '').trim();
        const cod = toNumber(pick('codhours', 'giotangtiet'));
        const sessionType = String(pick('sessiontype') ?? '').trim().toLowerCase();

        if (sessionType === 'manual') {
          const parsed = parseScheduleDate(rawDate, year);
          const manualId = rawSessionKey || `manual_imp_${localUser}_${isoDate}_${className}_${idx}`;
          manualSessions.push({
            id: manualId,
            lecturerUser: localUser,
            dateFormatted: parsed.formatted || String(rawDate ?? ''),
            parsedDate: parsed.date ?? new Date(),
            className,
            slots: ['COD'],
            officialHours: 0,
            overtimeHours: cod ?? 0,
            note: note || undefined,
            isManual: true,
          });
          return;
        }

        if (!isoDate) {
          warnings.push(`Dòng ${idx + 2} (Details): thiếu ngày dạy, bỏ qua COD/ghi chú.`);
          return;
        }

        if (cod !== null) overtimeStore[sessionKey] = cod;
        if (note) noteStore[sessionKey] = note;
      });
    }

    const importedLecturers: ImportedLecturerTotal[] = [];

    if (summarySheetName) {
      const summaryRows: Record<string, unknown>[] = XLSX.utils.sheet_to_json(workbook.Sheets[summarySheetName], {
        defval: '',
      });

      for (const row of summaryRows) {
        const f = new Map<string, unknown>();
        for (const [key, val] of Object.entries(row)) f.set(normalizeHeader(key), val);

        const fullName = String(f.get('lecturer') ?? f.get('giangvien') ?? '').trim();
        const localUser = String(f.get('lecturerid') ?? f.get('magv') ?? '')
          .toLowerCase()
          .trim()
          .split('@')[0];

        if (!localUser || /total|tổng/i.test(fullName)) continue;

        const officialHours = toNumber(f.get('officialhours') ?? f.get('giochinhthuc')) ?? 0;
        const codHours = toNumber(f.get('codhours') ?? f.get('giotangtiet')) ?? 0;
        const totalHours = toNumber(f.get('totalhours') ?? f.get('tonggio')) ?? officialHours + codHours;

        importedLecturers.push({
          localUser,
          fullName: fullName || localUser,
          officialHours,
          codHours,
          totalHours,
        });
      }
    }

    if (importedLecturers.length === 0 && Object.keys(overtimeStore).length === 0 && manualSessions.length === 0) {
      return emptyImport(file.name, 'File báo cáo không có dòng dữ liệu giảng viên nào.');
    }

    return {
      success: true,
      fileName: file.name,
      formatVersion,
      filter: filterUpdates,
      overtimeStore,
      noteStore,
      manualSessions,
      importedLecturers,
      sourceFileName: metaText(META.sourceFileName),
      warnings,
    };
  } catch (err: any) {
    return emptyImport(
      file.name,
      `Lỗi khi đọc file báo cáo: ${err?.message || 'Định dạng không hợp lệ'}`
    );
  }
}

export interface CompareOptions {
  excludedStore?: Record<string, boolean>;
  deductionsMap?: Map<string, TeachingDeduction>;
}

export function compareReportWithDatabase(
  importedLecturers: ImportedLecturerTotal[],
  dbSchedules: ScheduleRecord[],
  dbLecturers: LecturerRecord[],
  filter: FilterSettings,
  options: CompareOptions = {}
): ComparisonResult {
  if (!dbSchedules || dbSchedules.length === 0) {
    const totalReport = importedLecturers.reduce((sum, l) => sum + l.officialHours, 0);
    return {
      hasDatabase: false,
      rows: importedLecturers.map((l) => ({
        localUser: l.localUser,
        fullName: l.fullName,
        reportOfficial: l.officialHours,
        dbOfficial: 0,
        diff: l.officialHours,
        isMatch: false,
      })),
      totalReportOfficial: totalReport,
      totalDbOfficial: 0,
      totalDiff: totalReport,
      isAllMatch: false,
    };
  }

  const dbCalc = calculateTeachingHours(
    dbSchedules,
    dbLecturers,
    filter,
    {},
    [],
    {},
    undefined,
    options.excludedStore ?? {},
    options.deductionsMap
  );

  const dbMap = new Map<string, { fullName: string; officialHours: number }>();
  for (const l of dbCalc.lecturers) {
    dbMap.set(l.localUser.toLowerCase().trim().split('@')[0], {
      fullName: l.fullName,
      officialHours: l.officialHours,
    });
  }

  const rows: ComparisonRow[] = [];
  const processedUsers = new Set<string>();

  for (const rep of importedLecturers) {
    const cleanUser = rep.localUser.toLowerCase().trim().split('@')[0];
    processedUsers.add(cleanUser);

    const dbData = dbMap.get(cleanUser);
    const dbOfficial = dbData ? dbData.officialHours : 0;
    const diff = rep.officialHours - dbOfficial;

    rows.push({
      localUser: rep.localUser,
      fullName: rep.fullName || dbData?.fullName || rep.localUser,
      reportOfficial: rep.officialHours,
      dbOfficial,
      diff,
      isMatch: diff === 0,
    });
  }

  for (const [user, data] of dbMap.entries()) {
    if (!processedUsers.has(user) && data.officialHours > 0) {
      rows.push({
        localUser: user,
        fullName: data.fullName,
        reportOfficial: 0,
        dbOfficial: data.officialHours,
        diff: -data.officialHours,
        isMatch: false,
      });
    }
  }

  const totalReportOfficial = rows.reduce((sum, r) => sum + r.reportOfficial, 0);
  const totalDbOfficial = rows.reduce((sum, r) => sum + r.dbOfficial, 0);
  const totalDiff = totalReportOfficial - totalDbOfficial;
  const isAllMatch = rows.length > 0 && rows.every((r) => r.isMatch);

  return {
    hasDatabase: true,
    rows,
    totalReportOfficial,
    totalDbOfficial,
    totalDiff,
    isAllMatch,
  };
}
