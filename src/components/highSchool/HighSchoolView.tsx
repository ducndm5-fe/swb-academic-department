import React, { useCallback, useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Award,
  BarChart3,
  Building2,
  Database,
  Download,
  Globe2,
  Grid3X3,
  Map as MapIcon,
  MapPin,
  Pencil,
  PieChart,
  RefreshCw,
  RotateCcw,
  School,
  Search,
  SlidersHorizontal,
  Sparkles,
  TrendingUp,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { Student } from '../../types';
import { loadCoreStudents } from '../../services/coreAcademicService';
import {
  StudentHighSchoolRow,
  loadStudentHighSchools,
  upsertStudentHighSchools,
} from '../../services/highSchoolService';
import {
  EMPTY_HS_FILTERS,
  EnrichedHighSchoolStudent,
  HS_PIVOT_DIMENSIONS,
  HighSchoolFilters,
  HsPivotDimKey,
  SCHOOL_TYPES,
  SCHOOL_TYPE_MAP,
  SchoolTypeKey,
  buildGroupOutcomeStats,
  generateHighSchoolInsights,
  getHsDimValue,
  hasActiveHsFilters,
  joinStudentsWithHighSchools,
  matchesHsFilters,
  normalizeHeaderForHs,
  parseBoolMark,
  resolvePrimarySchoolType,
} from './highSchoolAnalytics';
import {
  STATUS_GROUPS,
  STATUS_GROUP_MAP,
  StatusGroupKey,
  formatPct,
} from '../statistics/statsAnalytics';
import {
  DonutSegment,
  InteractiveDonutChart,
  MultiSelectSlicer,
  SlicerOption,
} from '../statistics/StatsCharts';
import {
  EditHighSchoolModal,
  HighSchoolImportModal,
  HighSchoolSqlModal,
  HsImportPreviewData,
  MissingHighSchoolModal,
} from './HighSchoolModals';
import { VietnamProvinceMap } from './VietnamProvinceMap';

interface HighSchoolViewProps {
  datasetStudents: Student[];
  isDatasetLoading: boolean;
}

type SchoolMetricMode = 'total' | 'retentionPct' | 'dropoutPct' | 'scholarshipPct' | 'avgCredits';
type SortKey =
  | 'student_code'
  | 'full_name'
  | 'schoolName'
  | 'province'
  | 'schoolType'
  | 'intakeCourse'
  | 'statusRaw'
  | 'totalCreditComplete';

export const HighSchoolView: React.FC<HighSchoolViewProps> = ({
  datasetStudents,
  isDatasetLoading,
}) => {
  const [dbStudents, setDbStudents] = useState<Student[]>([]);
  const [hsRows, setHsRows] = useState<StudentHighSchoolRow[]>([]);
  const [hasTable, setHasTable] = useState<boolean>(true);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [lastRefreshed, setLastRefreshed] = useState<Date | null>(null);

  // Filters
  const [filters, setFilters] = useState<HighSchoolFilters>(EMPTY_HS_FILTERS);

  // Chart options
  const [schoolMetric, setSchoolMetric] = useState<SchoolMetricMode>('total');
  const [showAllSchools, setShowAllSchools] = useState<boolean>(false);
  const [showAllProvinces, setShowAllProvinces] = useState<boolean>(false);
  const [cohortMode, setCohortMode] = useState<'count' | 'percent'>('count');
  const [includeMissingInDonut, setIncludeMissingInDonut] = useState<boolean>(false);
  const [pivotRowDim, setPivotRowDim] = useState<HsPivotDimKey>('province');
  const [pivotColDim, setPivotColDim] = useState<HsPivotDimKey>('schoolType');
  const [pivotMetric, setPivotMetric] = useState<'count' | 'rowPct' | 'colPct'>('count');

  // Table state
  const [sortKey, setSortKey] = useState<SortKey>('student_code');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState<number>(1);
  const PAGE_SIZE = 25;

  // Modals
  const [sqlModalOpen, setSqlModalOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [missingModalOpen, setMissingModalOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<EnrichedHighSchoolStudent | null>(null);

  // Import state
  const [importPreview, setImportPreview] = useState<HsImportPreviewData | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<{ saved: number; failedCount: number } | null>(null);
  const [isImporting, setIsImporting] = useState(false);

  const fetchAll = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const [stuRes, hsRes] = await Promise.all([
        loadCoreStudents(),
        loadStudentHighSchools(),
      ]);
      setDbStudents(stuRes.students);
      setHsRows(hsRes.rows);
      setHasTable(hsRes.hasTable);
      setLastRefreshed(new Date());
    } catch (err: any) {
      setLoadError(err?.message || 'Không thể tải dữ liệu High school.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const effectiveStudents = useMemo(
    () => (dbStudents.length > 0 ? dbStudents : datasetStudents),
    [dbStudents, datasetStudents]
  );

  const { records: allRecords, orphanHighSchools, schoolCatalog } = useMemo(
    () => joinStudentsWithHighSchools(effectiveStudents, hsRows),
    [effectiveStudents, hsRows]
  );

  const missingStudents = useMemo(
    () => allRecords.filter((r) => !r.hasSchool),
    [allRecords]
  );

  const missingActiveCount = useMemo(
    () => missingStudents.filter((r) => r.statusGroup === 'active').length,
    [missingStudents]
  );

  const filteredRecords = useMemo(
    () => allRecords.filter((r) => matchesHsFilters(r, filters)),
    [allRecords, filters]
  );

  useEffect(() => {
    setPage(1);
  }, [filters]);

  const toggleArrayFilter = useCallback(
    <K extends keyof HighSchoolFilters>(
      key: K,
      value: HighSchoolFilters[K] extends Array<infer U> ? U : never
    ) => {
      setFilters((prev) => {
        const cur = prev[key] as unknown as Array<unknown>;
        const next = cur.includes(value) ? cur.filter((v) => v !== value) : [...cur, value];
        return { ...prev, [key]: next };
      });
    },
    []
  );

  const toggleProvinceGroup = useCallback((rawLabels: string[]) => {
    if (rawLabels.length === 0) return;
    setFilters((prev) => {
      const curSet = new Set(prev.provinces);
      const allSelected = rawLabels.every((lbl) => curSet.has(lbl));
      const next = allSelected
        ? prev.provinces.filter((lbl) => !rawLabels.includes(lbl))
        : Array.from(new Set([...prev.provinces, ...rawLabels]));
      return { ...prev, provinces: next };
    });
  }, []);

  const resetFilters = () => setFilters(EMPTY_HS_FILTERS);

  const activeFilterCount = useMemo(
    () =>
      filters.schoolTypes.length +
      filters.provinces.length +
      filters.schools.length +
      filters.statusGroups.length +
      filters.intakeCourses.length +
      filters.majors.length +
      filters.programs.length +
      filters.scholarships.length +
      (filters.searchQuery.trim() ? 1 : 0),
    [filters]
  );

  // ============================================================
  // KPI Calculations
  // ============================================================
  const kpis = useMemo(() => {
    const total = allRecords.length;
    const filteredTotal = filteredRecords.length;
    const covered = filteredRecords.filter((r) => r.hasSchool);
    const schoolSet = new Set(covered.map((r) => r.schoolName.toLowerCase()));
    const provSet = new Set(
      covered.map((r) => r.province).filter((p) => p && p !== 'Chưa rõ tỉnh/thành')
    );

    const byType: Record<SchoolTypeKey, number> = {
      public_vn: 0,
      private_vn: 0,
      specialized: 0,
      international: 0,
      unclassified: 0,
      missing: 0,
    };
    for (const r of filteredRecords) {
      byType[r.schoolType] += 1;
    }

    const totalCoveredAll = allRecords.filter((r) => r.hasSchool).length;

    return {
      total,
      filteredTotal,
      coveredCount: covered.length,
      totalCoveredAll,
      distinctSchools: schoolSet.size,
      distinctProvinces: provSet.size,
      byType,
    };
  }, [allRecords, filteredRecords]);

  const insights = useMemo(
    () => generateHighSchoolInsights(filteredRecords),
    [filteredRecords]
  );

  // ============================================================
  // Dynamic Slicer Options
  // ============================================================
  const buildOpts = useCallback(
    (
      ignoreKey: keyof HighSchoolFilters,
      valFn: (r: EnrichedHighSchoolStudent) => string,
      opts?: {
        labelFn?: (v: string) => string;
        swatchFn?: (v: string) => string | undefined;
        sortMode?: 'count' | 'intakeOrder';
      }
    ): SlicerOption[] => {
      const counts = new Map<string, number>();
      const orderMap = new Map<string, number>();
      for (const r of allRecords) {
        if (!matchesHsFilters(r, filters, ignoreKey)) continue;
        const v = valFn(r);
        counts.set(v, (counts.get(v) ?? 0) + 1);
        if (opts?.sortMode === 'intakeOrder' && !orderMap.has(v)) {
          orderMap.set(v, r.intakeCourseOrder);
        }
      }
      const list = Array.from(counts.entries()).map(([value, count]) => ({
        value,
        label: opts?.labelFn ? opts.labelFn(value) : value,
        count,
        swatchColor: opts?.swatchFn ? opts.swatchFn(value) : undefined,
      }));
      list.sort((a, b) => {
        if (opts?.sortMode === 'intakeOrder') {
          const oa = orderMap.get(a.value) ?? 0;
          const ob = orderMap.get(b.value) ?? 0;
          if (oa === 0 && ob > 0) return 1;
          if (ob === 0 && oa > 0) return -1;
          return ob - oa || a.label.localeCompare(b.label);
        }
        return b.count - a.count || a.label.localeCompare(b.label);
      });
      return list;
    },
    [allRecords, filters]
  );

  const schoolTypeOpts = useMemo(
    () =>
      SCHOOL_TYPES.map((t) => ({
        value: t.key,
        label: t.shortLabel,
        swatchColor: t.color,
        count: allRecords.filter(
          (r) => matchesHsFilters(r, filters, 'schoolTypes') && r.schoolType === t.key
        ).length,
      })).filter((o) => o.count > 0 || filters.schoolTypes.includes(o.value as SchoolTypeKey)),
    [allRecords, filters]
  );

  const provinceOpts = useMemo(() => buildOpts('provinces', (r) => r.province), [buildOpts]);
  const schoolOpts = useMemo(() => buildOpts('schools', (r) => r.schoolName), [buildOpts]);
  const statusGroupOpts = useMemo(
    () =>
      STATUS_GROUPS.map((g) => ({
        value: g.key,
        label: g.shortLabel,
        swatchColor: g.color,
        count: allRecords.filter(
          (r) => matchesHsFilters(r, filters, 'statusGroups') && r.statusGroup === g.key
        ).length,
      })).filter((o) => o.count > 0 || filters.statusGroups.includes(o.value as StatusGroupKey)),
    [allRecords, filters]
  );
  const intakeOpts = useMemo(
    () => buildOpts('intakeCourses', (r) => r.intakeCourse, { sortMode: 'intakeOrder' }),
    [buildOpts]
  );
  const majorOpts = useMemo(() => buildOpts('majors', (r) => r.major), [buildOpts]);
  const programOpts = useMemo(
    () =>
      buildOpts('programs', (r) => r.program, {
        labelFn: (v) => allRecords.find((r) => r.program === v)?.programShort || v,
      }),
    [allRecords, buildOpts]
  );
  const scholarshipOpts = useMemo(
    () => buildOpts('scholarships', (r) => r.scholarshipGroup),
    [buildOpts]
  );

  // ============================================================
  // Chart Data
  // ============================================================
  const donutSegments = useMemo<DonutSegment[]>(() => {
    const base = allRecords.filter((r) => matchesHsFilters(r, filters, 'schoolTypes'));
    return SCHOOL_TYPES.filter((t) => includeMissingInDonut || t.key !== 'missing')
      .map((t) => ({
        key: t.key,
        label: t.shortLabel,
        count: base.filter((r) => r.schoolType === t.key).length,
        color: t.color,
      }))
      .filter((s) => s.count > 0);
  }, [allRecords, filters, includeMissingInDonut]);

  const donutTotal = useMemo(
    () => donutSegments.reduce((sum, s) => sum + s.count, 0),
    [donutSegments]
  );

  // Cohort Trend by School Type
  const cohortTrend = useMemo(() => {
    const base = allRecords.filter(
      (r) => matchesHsFilters(r, filters, 'intakeCourses') && r.hasSchool
    );
    const map = new Map<
      string,
      { order: number; total: number; counts: Record<SchoolTypeKey, number> }
    >();
    for (const r of base) {
      let entry = map.get(r.intakeCourse);
      if (!entry) {
        entry = {
          order: r.intakeCourseOrder,
          total: 0,
          counts: {
            public_vn: 0,
            private_vn: 0,
            specialized: 0,
            international: 0,
            unclassified: 0,
            missing: 0,
          },
        };
        map.set(r.intakeCourse, entry);
      }
      entry.total += 1;
      entry.counts[r.schoolType] += 1;
    }
    return Array.from(map.entries())
      .map(([label, v]) => ({ label, ...v }))
      .sort((a, b) => {
        if (a.order === 0 && b.order > 0) return 1;
        if (b.order === 0 && a.order > 0) return -1;
        return a.order - b.order || a.label.localeCompare(b.label);
      });
  }, [allRecords, filters]);

  // Top Feeder Schools
  const schoolStats = useMemo(() => {
    const base = allRecords.filter(
      (r) => matchesHsFilters(r, filters, 'schools') && r.hasSchool
    );
    const list = buildGroupOutcomeStats(
      base,
      (r) => r.schoolName,
      (sample) => `${sample.province} · ${SCHOOL_TYPE_MAP[sample.schoolType].shortLabel}`
    );
    list.sort((a, b) => {
      if (schoolMetric === 'total') return b.total - a.total || a.label.localeCompare(b.label);
      if (schoolMetric === 'retentionPct') return b.retentionPct - a.retentionPct || b.total - a.total;
      if (schoolMetric === 'dropoutPct') return b.dropoutPct - a.dropoutPct || b.total - a.total;
      if (schoolMetric === 'scholarshipPct') return b.scholarshipPct - a.scholarshipPct || b.total - a.total;
      return (b.avgCredits ?? -1) - (a.avgCredits ?? -1) || b.total - a.total;
    });
    return list;
  }, [allRecords, filters, schoolMetric]);

  // Provinces / Cities
  const provinceStats = useMemo(() => {
    const base = allRecords.filter(
      (r) => matchesHsFilters(r, filters, 'provinces') && r.hasSchool
    );
    return buildGroupOutcomeStats(base, (r) => r.province).sort(
      (a, b) => b.total - a.total || a.label.localeCompare(b.label)
    );
  }, [allRecords, filters]);

  // School Type Comparison Scorecard
  const typeScorecard = useMemo(() => {
    const stats = buildGroupOutcomeStats(filteredRecords, (r) => r.schoolType);
    const order: SchoolTypeKey[] = [
      'public_vn',
      'private_vn',
      'specialized',
      'international',
      'unclassified',
      'missing',
    ];
    return order
      .map((k) => stats.find((s) => s.key === k))
      .filter((s): s is NonNullable<typeof s> => Boolean(s));
  }, [filteredRecords]);

  // Pivot Matrix
  const pivotData = useMemo(() => {
    const cells = new Map<string, number>();
    const rowTotals = new Map<string, number>();
    const colTotals = new Map<string, number>();
    const rowOrder = new Map<string, number>();
    const colOrder = new Map<string, number>();

    for (const r of filteredRecords) {
      const rk = getHsDimValue(r, pivotRowDim);
      const ck = getHsDimValue(r, pivotColDim);
      const key = `${rk}\u0000${ck}`;
      cells.set(key, (cells.get(key) ?? 0) + 1);
      rowTotals.set(rk, (rowTotals.get(rk) ?? 0) + 1);
      colTotals.set(ck, (colTotals.get(ck) ?? 0) + 1);
      if (pivotRowDim === 'intakeCourse' && !rowOrder.has(rk)) rowOrder.set(rk, r.intakeCourseOrder);
      if (pivotColDim === 'intakeCourse' && !colOrder.has(ck)) colOrder.set(ck, r.intakeCourseOrder);
    }

    const sortKeys = (
      keys: string[],
      dim: HsPivotDimKey,
      totals: Map<string, number>,
      ordMap: Map<string, number>
    ) => {
      if (dim === 'schoolType') {
        const order = SCHOOL_TYPES.map((t) => t.shortLabel);
        return keys.sort((a, b) => order.indexOf(a) - order.indexOf(b));
      }
      if (dim === 'statusGroup') {
        const order = STATUS_GROUPS.map((g) => g.shortLabel);
        return keys.sort((a, b) => order.indexOf(a) - order.indexOf(b));
      }
      if (dim === 'intakeCourse') {
        return keys.sort((a, b) => {
          const oa = ordMap.get(a) ?? 0;
          const ob = ordMap.get(b) ?? 0;
          if (oa === 0 && ob > 0) return 1;
          if (ob === 0 && oa > 0) return -1;
          return oa - ob || a.localeCompare(b);
        });
      }
      return keys.sort((a, b) => (totals.get(b) ?? 0) - (totals.get(a) ?? 0) || a.localeCompare(b));
    };

    const rowKeys = sortKeys(Array.from(rowTotals.keys()), pivotRowDim, rowTotals, rowOrder);
    const colKeys = sortKeys(Array.from(colTotals.keys()), pivotColDim, colTotals, colOrder);
    let maxCell = 0;
    for (const v of cells.values()) if (v > maxCell) maxCell = v;

    return { rowKeys, colKeys, cells, rowTotals, colTotals, grandTotal: filteredRecords.length, maxCell };
  }, [filteredRecords, pivotRowDim, pivotColDim]);

  // Drill-down Table
  const sortedRows = useMemo(() => {
    const arr = [...filteredRecords];
    arr.sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'intakeCourse') {
        cmp = (a.intakeCourseOrder || 999999) - (b.intakeCourseOrder || 999999);
      } else if (sortKey === 'totalCreditComplete') {
        cmp = (a.totalCreditComplete ?? -1) - (b.totalCreditComplete ?? -1);
      } else {
        cmp = String(a[sortKey] || '').localeCompare(String(b[sortKey] || ''));
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return arr;
  }, [filteredRecords, sortKey, sortDir]);

  const totalPages = Math.max(1, Math.ceil(sortedRows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = useMemo(
    () => sortedRows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [sortedRows, safePage]
  );

  const handleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  // ============================================================
  // Excel Import / Template / Report Export Handlers
  // ============================================================
  const handleDownloadTemplate = () => {
    const sample = [
      {
        STT: 1,
        MSSV: 'SWD00003',
        'Tên trường THPT': 'THPT Trần Phú',
        'Tỉnh / thành / nước ngoài': 'Đà Nẵng',
        Chuyên: '',
        'Nước ngoài': '',
        'Tư thục trong nước': '',
        'Công lập trong nước': 'x',
      },
      {
        STT: 2,
        MSSV: 'SWD00009',
        'Tên trường THPT': 'THPT FPT',
        'Tỉnh / thành / nước ngoài': 'Đà Nẵng',
        Chuyên: '',
        'Nước ngoài': '',
        'Tư thục trong nước': 'x',
        'Công lập trong nước': '',
      },
    ];
    const ws = XLSX.utils.json_to_sheet(sample);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'High School');
    XLSX.writeFile(wb, 'high_school_import_template.xlsx');
  };

  const handleExportMissingExcel = () => {
    const rows = missingStudents.map((s, idx) => ({
      STT: idx + 1,
      MSSV: s.student_code,
      'Tên trường THPT': '',
      'Tỉnh / thành / nước ngoài': '',
      Chuyên: '',
      'Nước ngoài': '',
      'Tư thục trong nước': '',
      'Công lập trong nước': '',
      'Ghi chú (Họ tên / Intake / Status)': `${s.full_name} · ${s.intakeCourse} · ${s.statusRaw}`,
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Missing High School');
    const stamp = new Date().toISOString().slice(0, 10);
    XLSX.writeFile(wb, `students_missing_high_school_${stamp}.xlsx`);
  };

  const handleExportReport = () => {
    const wb = XLSX.utils.book_new();

    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        typeScorecard.map((t) => ({
          'Loại trường': SCHOOL_TYPE_MAP[t.key as SchoolTypeKey]?.label || t.label,
          'Số SV': t.total,
          'Tỷ lệ %': Number(((t.total / Math.max(filteredRecords.length, 1)) * 100).toFixed(1)),
          'Đang học': t.activeCount,
          'Tốt nghiệp': t.gradCount,
          'Defer / Chờ': t.deferCount,
          'DO / Chuyển': t.dropoutCount,
          'Giữ chân (Đang học + TN) %': Number(t.retentionPct.toFixed(1)),
          'DO / Chuyển %': Number(t.dropoutPct.toFixed(1)),
          'Tỷ lệ Học bổng %': Number(t.scholarshipPct.toFixed(1)),
          'TC hoàn tất TB': t.avgCredits !== null ? Number(t.avgCredits.toFixed(1)) : '',
        }))
      ),
      'By School Type'
    );

    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        schoolStats.map((s) => ({
          'Tên trường THPT': s.label,
          'Tỉnh / Loại': s.sublabel || '',
          'Số SV': s.total,
          'Đang học': s.activeCount,
          'Tốt nghiệp': s.gradCount,
          'Defer / Chờ': s.deferCount,
          'DO / Chuyển': s.dropoutCount,
          'Giữ chân %': Number(s.retentionPct.toFixed(1)),
          'DO / Chuyển %': Number(s.dropoutPct.toFixed(1)),
          'Học bổng %': Number(s.scholarshipPct.toFixed(1)),
          'TC hoàn tất TB': s.avgCredits !== null ? Number(s.avgCredits.toFixed(1)) : '',
        }))
      ),
      'By High School'
    );

    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        provinceStats.map((p) => ({
          'Tỉnh / thành / quốc gia': p.label,
          'Số trường': p.distinctSchools ?? 0,
          'Số SV': p.total,
          'Giữ chân %': Number(p.retentionPct.toFixed(1)),
          'DO / Chuyển %': Number(p.dropoutPct.toFixed(1)),
          'Học bổng %': Number(p.scholarshipPct.toFixed(1)),
        }))
      ),
      'By Province'
    );

    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        sortedRows.map((r, idx) => ({
          STT: idx + 1,
          MSSV: r.student_code,
          'Họ tên': r.full_name,
          'Intake course': r.intakeCourse,
          'Ngành': r.major,
          'Status': r.statusRaw,
          'Tên trường THPT': r.hasSchool ? r.schoolName : '',
          'Tỉnh / thành / nước ngoài': r.hasSchool ? r.province : '',
          Chuyên: r.is_specialized ? 'x' : '',
          'Nước ngoài': r.is_international ? 'x' : '',
          'Tư thục trong nước': r.is_private_vn ? 'x' : '',
          'Công lập trong nước': r.is_public_vn ? 'x' : '',
          'Học bổng': r.scholarshipGroup,
          'TC hoàn tất': r.totalCreditComplete ?? '',
        }))
      ),
      'Filtered Students'
    );

    if (missingStudents.length > 0) {
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(
          missingStudents.map((s, idx) => ({
            STT: idx + 1,
            MSSV: s.student_code,
            'Họ tên': s.full_name,
            'Intake course': s.intakeCourse,
            'Ngành': s.major,
            Status: s.statusRaw,
          }))
        ),
        'Missing High School'
      );
    }

    const stamp = new Date().toISOString().slice(0, 10);
    XLSX.writeFile(wb, `high_school_statistics_${stamp}.xlsx`);
  };

  const handleSelectImportFile = async (file: File | null) => {
    setImportError(null);
    setImportPreview(null);
    setImportSuccess(null);
    if (!file) return;

    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const firstSheet = wb.SheetNames[0];
      if (!firstSheet) {
        setImportError('File không có sheet dữ liệu nào.');
        return;
      }
      const rawJson = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[firstSheet], {
        defval: '',
      });
      if (rawJson.length === 0) {
        setImportError('Sheet đầu tiên không có dòng dữ liệu nào.');
        return;
      }

      const coreCodeSet = new Set(effectiveStudents.map((s) => s.student_code.trim().toUpperCase()));
      const existingHsSet = new Set(hsRows.map((h) => h.student_code.trim().toUpperCase()));

      const mapByCode = new Map<string, StudentHighSchoolRow>();
      const duplicates = new Set<string>();
      const unknowns = new Set<string>();

      for (const obj of rawJson) {
        const entries = Object.entries(obj).map(
          ([k, v]) => [normalizeHeaderForHs(k), v] as const
        );
        const pickRaw = (exact: string[], regexes: RegExp[] = []): unknown => {
          for (const [k, v] of entries) {
            if (exact.includes(k)) return v;
          }
          for (const [k, v] of entries) {
            if (regexes.some((rx) => rx.test(k))) return v;
          }
          return '';
        };

        const code = String(
          pickRaw(
            ['mssv', 'std id vn', 'student code', 'ma sv', 'id vn'],
            [/\bmssv\b/, /\bstd\s*id\s*vn\b/, /\bstudent\s*code\b/]
          ) ?? ''
        )
          .trim()
          .toUpperCase();
        if (!code) continue;

        const schoolName = String(
          pickRaw(
            ['ten truong thpt', 'truong thpt', 'ten truong', 'high school', 'school name', 'school'],
            [/truong\s*thpt/, /high\s*school/, /ten\s*truong/]
          ) ?? ''
        )
          .trim()
          .replace(/\s+/g, ' ');

        const province = String(
          pickRaw(
            ['tinh thanh nuoc ngoai', 'tinh thanh', 'tinh thanh pho', 'tinh', 'thanh pho', 'province', 'city'],
            [/tinh.*thanh/, /province/, /nuoc\s*ngoai.*tinh/]
          ) ?? ''
        )
          .trim()
          .replace(/\s+/g, ' ');

        // Match exact flag columns carefully (avoid confusing "tinh thanh nuoc ngoai" with "nuoc ngoai"!)
        const isSpecialized = parseBoolMark(pickRaw(['chuyen', 'truong chuyen', 'specialized'], [/^chuyen$/]));
        const isInternational = parseBoolMark(
          entries.find(([k]) => k === 'nuoc ngoai' || k === 'truong nuoc ngoai' || k === 'international' || k === 'overseas')?.[1]
        );
        const isPrivateVn = parseBoolMark(
          pickRaw(['tu thuc trong nuoc', 'tu thuc', 'private vn', 'private'], [/tu\s*thuc/])
        );
        const isPublicVn = parseBoolMark(
          pickRaw(['cong lap trong nuoc', 'cong lap', 'public vn', 'public'], [/cong\s*lap/])
        );

        if (!schoolName) continue;

        if (mapByCode.has(code)) duplicates.add(code);
        if (coreCodeSet.size > 0 && !coreCodeSet.has(code)) unknowns.add(code);

        mapByCode.set(code, {
          student_code: code,
          school_name: schoolName,
          province,
          is_specialized: isSpecialized,
          is_international: isInternational,
          is_private_vn: isPrivateVn,
          is_public_vn: isPublicVn,
        });
      }

      const validRows = Array.from(mapByCode.values());
      if (validRows.length === 0) {
        setImportError(
          'Không tìm thấy dòng hợp lệ. Hãy kiểm tra file có cột "MSSV" và "Tên trường THPT".'
        );
        return;
      }

      let newCount = 0;
      let updateCount = 0;
      const typeCounts: Record<string, number> = {};
      for (const r of validRows) {
        if (existingHsSet.has(r.student_code)) updateCount += 1;
        else newCount += 1;
        const t = resolvePrimarySchoolType(r);
        typeCounts[t] = (typeCounts[t] ?? 0) + 1;
      }

      setImportPreview({
        fileName: file.name,
        validRows,
        newCount,
        updateCount,
        unknownCodes: Array.from(unknowns),
        duplicateCodesInFile: Array.from(duplicates),
        typeCounts,
      });
    } catch (err: any) {
      setImportError(err?.message || 'Không thể đọc file Excel/CSV.');
    }
  };

  const handleConfirmImport = async () => {
    if (!importPreview || importPreview.validRows.length === 0) return;
    setIsImporting(true);
    setImportError(null);
    try {
      const res = await upsertStudentHighSchools(importPreview.validRows);
      setImportSuccess({ saved: res.saved, failedCount: res.failed.length });
      if (res.failed.length > 0) {
        setImportError(`Có ${res.failed.length} batch lỗi: ${res.failed[0].error}`);
      }
      setImportPreview(null);
      await fetchAll();
    } catch (err: any) {
      setImportError(err?.message || 'Không thể lưu dữ liệu vào database.');
    } finally {
      setIsImporting(false);
    }
  };

  const showSkeleton = (isLoading || isDatasetLoading) && allRecords.length === 0;
  const maxCohortTotal = Math.max(...cohortTrend.map((c) => c.total), 1);
  const visibleSchools = showAllSchools ? schoolStats : schoolStats.slice(0, 12);
  const visibleProvinces = showAllProvinces ? provinceStats : provinceStats.slice(0, 10);
  const maxSchoolMetric =
    schoolMetric === 'total'
      ? Math.max(...visibleSchools.map((s) => s.total), 1)
      : schoolMetric === 'avgCredits'
      ? Math.max(...visibleSchools.map((s) => s.avgCredits ?? 0), 1)
      : 100;
  const maxProvTotal = Math.max(...visibleProvinces.map((p) => p.total), 1);

  return (
    <div className="space-y-5 pb-12">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-white via-teal-50/50 to-orange-50/40 border border-border-hairline rounded-[var(--radius-xl)] px-5 py-4.5 sm:px-6 sm:py-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-(--shadow-card)">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-ink-muted">
            <span>All of overall</span>
            <span aria-hidden="true">/</span>
            <span className="text-teal-700 font-medium">High school</span>
            {lastRefreshed && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  Cập nhật{' '}
                  {lastRefreshed.toLocaleTimeString('vi-VN', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </>
            )}
          </div>
          <h1 className="text-2xl sm:text-[26px] font-bold tracking-tight text-ink-primary leading-tight">
            Thống kê trường THPT đầu vào
          </h1>
          <p className="text-xs sm:text-[13px] text-ink-secondary">
            Phân tích nguồn tuyển sinh, phân bổ địa lý, tỷ lệ giữ chân &amp; học bổng theo từng trường và loại trường THPT.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          {!hasTable && (
            <button
              type="button"
              onClick={() => setSqlModalOpen(true)}
              className="h-9 px-3 rounded-[var(--radius-md)] border border-amber-300 bg-amber-50 text-xs font-semibold text-amber-800 hover:bg-amber-100 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Database className="w-3.5 h-3.5" />
              <span>SQL migration</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setImportPreview(null);
              setImportError(null);
              setImportSuccess(null);
              setImportModalOpen(true);
            }}
            className="h-9 px-3.5 rounded-[var(--radius-md)] bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-2xs transition-colors whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Import Excel</span>
          </button>
          <button
            type="button"
            onClick={handleExportReport}
            disabled={allRecords.length === 0}
            className="h-9 px-3.5 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs font-medium text-ink-secondary hover:text-ink-primary hover:bg-slate-50 inline-flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Xuất báo cáo</span>
          </button>
          <button
            type="button"
            onClick={fetchAll}
            disabled={isLoading}
            className="h-9 px-3 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs font-medium text-ink-secondary hover:text-ink-primary hover:bg-slate-50 inline-flex items-center gap-1.5 disabled:opacity-60 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Làm mới</span>
          </button>
        </div>
      </div>

      {/* Missing SQL Table Notice */}
      {!hasTable && !isLoading && (
        <div className="p-4 rounded-[var(--radius-lg)] border border-amber-300 bg-amber-50/90 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <Database className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div className="text-xs text-amber-900">
              <p className="font-bold">Chưa khởi tạo bảng <span className="font-mono">public.student_high_schools</span> trong Supabase</p>
              <p className="mt-0.5 text-amber-800">
                Bạn cần chạy file SQL migration 1 lần để bật lưu trữ dữ liệu trường THPT và tự động cảnh báo sinh viên mới.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSqlModalOpen(true)}
            className="h-9 px-4 rounded-[var(--radius-md)] bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
          >
            Mở SQL migration
          </button>
        </div>
      )}

      {/* Smart Missing High School Alert Banner */}
      {hasTable && missingStudents.length > 0 && (
        <div className="p-4 rounded-[var(--radius-xl)] border border-amber-200 bg-gradient-to-r from-amber-50 via-amber-50/70 to-orange-50/50 flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-(--shadow-card)">
          <div className="flex items-start gap-3">
            <span className="w-9 h-9 rounded-[10px] bg-amber-100 text-amber-700 flex items-center justify-center shrink-0 mt-0.5">
              <AlertTriangle className="w-4.5 h-4.5" />
            </span>
            <div className="text-xs text-amber-950">
              <p className="font-bold text-[13px]">
                Cảnh báo: Còn{' '}
                <span className="font-mono tabular-nums text-amber-700">
                  {missingStudents.length.toLocaleString()}
                </span>{' '}
                sinh viên chưa có thông tin trường THPT
              </p>
              <p className="mt-0.5 text-amber-800">
                Trong đó có{' '}
                <strong className="font-mono">{missingActiveCount.toLocaleString()}</strong> sinh viên đang học (gồm Waiting for B2).
                {kpis.total > 0 && (
                  <> Độ phủ hiện tại: <strong className="font-mono">{formatPct(kpis.totalCoveredAll, kpis.total)}</strong>.</>
                )}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <button
              type="button"
              onClick={handleExportMissingExcel}
              className="h-8.5 px-3 rounded-[var(--radius-md)] border border-amber-300 bg-white text-amber-800 hover:bg-amber-100/70 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Xuất DS thiếu</span>
            </button>
            <button
              type="button"
              onClick={() => setMissingModalOpen(true)}
              className="h-8.5 px-3.5 rounded-[var(--radius-md)] bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>Xem &amp; bổ sung ngay</span>
            </button>
          </div>
        </div>
      )}

      {orphanHighSchools.length > 0 && (
        <div className="px-4 py-2.5 rounded-[var(--radius-md)] border border-sky-200 bg-sky-50/70 text-xs text-sky-900">
          Có <strong className="font-mono">{orphanHighSchools.length}</strong> MSSV trong bảng trường THPT hiện chưa có mặt trong <span className="font-mono">core_students</span>:{' '}
          <span className="font-mono text-sky-800">
            {orphanHighSchools.slice(0, 8).map((o) => o.student_code).join(', ')}
            {orphanHighSchools.length > 8 ? ` ... (+${orphanHighSchools.length - 8})` : ''}
          </span>
        </div>
      )}

      {loadError && (
        <div className="p-3.5 rounded-[var(--radius-md)] border border-rose-200 bg-rose-50 text-rose-700 text-xs flex items-center justify-between gap-2">
          <span>{loadError}</span>
          <button type="button" onClick={fetchAll} className="font-semibold underline">
            Thử lại
          </button>
        </div>
      )}

      {/* Quick Presets + Global Slicer Bar */}
      <div className="bg-surface border border-border-hairline rounded-[var(--radius-xl)] p-3.5 space-y-3 shadow-(--shadow-card)">
        <div className="flex flex-wrap items-center gap-1.5 pb-2.5 border-b border-slate-100">
          <span className="text-[11px] font-medium text-ink-muted mr-1.5">Xem nhanh:</span>
          {[
            { label: 'Tất cả SV', active: activeFilterCount === 0, color: '#334155', bg: '#F1F5F9', onClick: resetFilters },
            ...SCHOOL_TYPES.filter((t) => t.key !== 'unclassified').map((t) => ({
              label: t.key === 'missing' ? `Chưa có trường (${missingStudents.length})` : t.shortLabel,
              active: filters.schoolTypes.length === 1 && filters.schoolTypes[0] === t.key && activeFilterCount === 1,
              color: t.textColor,
              bg: t.softBg,
              onClick: () => setFilters({ ...EMPTY_HS_FILTERS, schoolTypes: [t.key] }),
            })),
          ].map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={preset.onClick}
              className={`h-7 px-3 rounded-full text-[11px] border transition-all whitespace-nowrap shrink-0 ${
                preset.active
                  ? 'font-semibold shadow-2xs'
                  : 'border-slate-200/90 bg-white text-ink-secondary hover:bg-slate-50 hover:text-ink-primary font-medium'
              }`}
              style={
                preset.active
                  ? { backgroundColor: preset.bg, color: preset.color, borderColor: `${preset.color}40` }
                  : undefined
              }
            >
              {preset.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-ink-muted mr-0.5 shrink-0">
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Lọc
          </span>
          <MultiSelectSlicer
            label="Loại trường"
            selected={filters.schoolTypes}
            options={schoolTypeOpts}
            onChange={(next) => setFilters((p) => ({ ...p, schoolTypes: next as SchoolTypeKey[] }))}
          />
          <MultiSelectSlicer
            label="Tỉnh / thành"
            selected={filters.provinces}
            options={provinceOpts}
            onChange={(next) => setFilters((p) => ({ ...p, provinces: next }))}
          />
          <MultiSelectSlicer
            label="Trường THPT"
            selected={filters.schools}
            options={schoolOpts}
            onChange={(next) => setFilters((p) => ({ ...p, schools: next }))}
          />
          <MultiSelectSlicer
            label="Nhóm status"
            selected={filters.statusGroups}
            options={statusGroupOpts}
            onChange={(next) => setFilters((p) => ({ ...p, statusGroups: next as StatusGroupKey[] }))}
          />
          <MultiSelectSlicer
            label="Intake course"
            selected={filters.intakeCourses}
            options={intakeOpts}
            onChange={(next) => setFilters((p) => ({ ...p, intakeCourses: next }))}
          />
          <MultiSelectSlicer
            label="Ngành"
            selected={filters.majors}
            options={majorOpts}
            onChange={(next) => setFilters((p) => ({ ...p, majors: next }))}
          />
          <MultiSelectSlicer
            label="Chương trình"
            selected={filters.programs}
            options={programOpts}
            onChange={(next) => setFilters((p) => ({ ...p, programs: next }))}
          />
          <MultiSelectSlicer
            label="Học bổng"
            selected={filters.scholarships}
            options={scholarshipOpts}
            onChange={(next) => setFilters((p) => ({ ...p, scholarships: next }))}
          />

          <div className="relative flex-1 min-w-[190px]">
            <Search className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={filters.searchQuery}
              onChange={(e) => setFilters((p) => ({ ...p, searchQuery: e.target.value }))}
              placeholder="Tìm MSSV, tên SV, tên trường, tỉnh..."
              className="w-full h-9 pl-8 pr-7 rounded-[var(--radius-md)] border border-border-hairline bg-slate-50/70 text-xs text-ink-primary placeholder:text-ink-muted focus:outline-none focus:bg-white focus:border-teal-400"
            />
            {filters.searchQuery && (
              <button
                type="button"
                onClick={() => setFilters((p) => ({ ...p, searchQuery: '' }))}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink-primary"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {hasActiveHsFilters(filters) && (
            <button
              type="button"
              onClick={resetFilters}
              className="h-9 px-3 rounded-[var(--radius-md)] text-xs font-medium text-rose-600 hover:bg-rose-50 inline-flex items-center gap-1 whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Xóa lọc</span>
            </button>
          )}
        </div>
      </div>

      {showSkeleton ? (
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-3.5">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-32 bg-surface border border-border-hairline rounded-[var(--radius-xl)] animate-pulse p-4" />
          ))}
        </div>
      ) : (
        <>
          {/* 6 KPI Cards */}
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5">
            {/* Coverage */}
            <button
              type="button"
              onClick={() => (missingStudents.length > 0 ? setMissingModalOpen(true) : resetFilters())}
              className="bg-surface border border-border-hairline rounded-[var(--radius-xl)] p-4 text-left hover:shadow-(--shadow-elevated) hover:-translate-y-[1px] transition-all flex flex-col justify-between shadow-(--shadow-card)"
            >
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <span className="w-8 h-8 rounded-[10px] bg-slate-100 text-slate-700 flex items-center justify-center">
                    <Users className="w-4 h-4" />
                  </span>
                  <span className="text-[11px] font-mono tabular-nums font-semibold text-emerald-700">
                    {formatPct(kpis.coveredCount, kpis.filteredTotal)}
                  </span>
                </div>
                <div className="text-[12px] font-medium text-ink-secondary">Đã có trường THPT</div>
                <div className="mt-1 flex items-baseline gap-1.5">
                  <span className="text-[26px] font-bold font-mono tabular-nums text-ink-primary leading-none">
                    {kpis.coveredCount.toLocaleString()}
                  </span>
                  <span className="text-[11px] font-mono tabular-nums text-ink-muted">
                    / {kpis.filteredTotal.toLocaleString()}
                  </span>
                </div>
              </div>
              <div className="mt-3">
                <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-emerald-500 rounded-full transition-all"
                    style={{ width: formatPct(kpis.coveredCount, kpis.filteredTotal) }}
                  />
                </div>
                <div className="mt-1.5 text-[11px] text-ink-muted truncate">
                  {missingStudents.length > 0
                    ? `Thiếu ${missingStudents.length} SV toàn DB`
                    : 'Đủ 100% dữ liệu'}
                </div>
              </div>
            </button>

            {/* Distinct Schools */}
            <div className="bg-surface border border-border-hairline rounded-[var(--radius-xl)] p-4 flex flex-col justify-between shadow-(--shadow-card)">
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <span className="w-8 h-8 rounded-[10px] bg-teal-50 text-teal-600 flex items-center justify-center">
                    <School className="w-4 h-4" />
                  </span>
                  <span className="text-[11px] font-mono tabular-nums text-ink-muted">Nguồn</span>
                </div>
                <div className="text-[12px] font-medium text-ink-secondary">Số trường THPT</div>
                <div className="mt-1 text-[26px] font-bold font-mono tabular-nums text-teal-700 leading-none">
                  {kpis.distinctSchools.toLocaleString()}
                </div>
              </div>
              <div className="mt-3 text-[11px] text-ink-muted font-mono tabular-nums">
                TB {kpis.distinctSchools > 0 ? (kpis.coveredCount / kpis.distinctSchools).toFixed(1) : '0'} SV/trường
              </div>
            </div>

            {/* Distinct Provinces */}
            <div className="bg-surface border border-border-hairline rounded-[var(--radius-xl)] p-4 flex flex-col justify-between shadow-(--shadow-card)">
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <span className="w-8 h-8 rounded-[10px] bg-cyan-50 text-cyan-700 flex items-center justify-center">
                    <MapPin className="w-4 h-4" />
                  </span>
                  <span className="text-[11px] font-mono tabular-nums text-ink-muted">Phủ sóng</span>
                </div>
                <div className="text-[12px] font-medium text-ink-secondary">Tỉnh / thành / QG</div>
                <div className="mt-1 text-[26px] font-bold font-mono tabular-nums text-cyan-700 leading-none">
                  {kpis.distinctProvinces.toLocaleString()}
                </div>
              </div>
              <div className="mt-3 text-[11px] text-ink-muted">Phạm vi tuyển sinh</div>
            </div>

            {/* Public VN */}
            <button
              type="button"
              onClick={() => toggleArrayFilter('schoolTypes', 'public_vn')}
              className="bg-surface border rounded-[var(--radius-xl)] p-4 text-left hover:shadow-(--shadow-elevated) hover:-translate-y-[1px] transition-all flex flex-col justify-between shadow-(--shadow-card)"
              style={{
                borderColor: filters.schoolTypes.includes('public_vn') ? '#0D9488' : '#e5e9f0',
                backgroundColor: filters.schoolTypes.includes('public_vn') ? '#F0FDFA' : '#ffffff',
              }}
            >
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <span className="w-8 h-8 rounded-[10px] bg-teal-50 text-teal-600 flex items-center justify-center">
                    <Building2 className="w-4 h-4" />
                  </span>
                  <span className="text-[11px] font-mono tabular-nums font-semibold text-teal-700">
                    {formatPct(kpis.byType.public_vn, kpis.coveredCount)}
                  </span>
                </div>
                <div className="text-[12px] font-medium text-ink-secondary">Công lập VN</div>
                <div className="mt-1 text-[26px] font-bold font-mono tabular-nums text-teal-700 leading-none">
                  {kpis.byType.public_vn.toLocaleString()}
                </div>
              </div>
              <div className="mt-3 text-[11px] text-ink-muted">Trên tập đã có trường</div>
            </button>

            {/* Private VN */}
            <button
              type="button"
              onClick={() => toggleArrayFilter('schoolTypes', 'private_vn')}
              className="bg-surface border rounded-[var(--radius-xl)] p-4 text-left hover:shadow-(--shadow-elevated) hover:-translate-y-[1px] transition-all flex flex-col justify-between shadow-(--shadow-card)"
              style={{
                borderColor: filters.schoolTypes.includes('private_vn') ? '#EA580C' : '#e5e9f0',
                backgroundColor: filters.schoolTypes.includes('private_vn') ? '#FFF7ED' : '#ffffff',
              }}
            >
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <span className="w-8 h-8 rounded-[10px] bg-orange-50 text-orange-600 flex items-center justify-center">
                    <Sparkles className="w-4 h-4" />
                  </span>
                  <span className="text-[11px] font-mono tabular-nums font-semibold text-orange-700">
                    {formatPct(kpis.byType.private_vn, kpis.coveredCount)}
                  </span>
                </div>
                <div className="text-[12px] font-medium text-ink-secondary">Tư thục VN</div>
                <div className="mt-1 text-[26px] font-bold font-mono tabular-nums text-orange-700 leading-none">
                  {kpis.byType.private_vn.toLocaleString()}
                </div>
              </div>
              <div className="mt-3 text-[11px] text-ink-muted">Trên tập đã có trường</div>
            </button>

            {/* Specialized + International */}
            <div className="bg-surface border border-border-hairline rounded-[var(--radius-xl)] p-4 flex flex-col justify-between shadow-(--shadow-card)">
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <span className="w-8 h-8 rounded-[10px] bg-pink-50 text-pink-600 flex items-center justify-center">
                    <Globe2 className="w-4 h-4" />
                  </span>
                  <span className="text-[11px] font-mono tabular-nums font-semibold text-pink-700">
                    {formatPct(
                      kpis.byType.specialized + kpis.byType.international,
                      kpis.coveredCount
                    )}
                  </span>
                </div>
                <div className="text-[12px] font-medium text-ink-secondary">Chuyên &amp; Quốc tế</div>
                <div className="mt-1 text-[26px] font-bold font-mono tabular-nums text-indigo-700 leading-none">
                  {(kpis.byType.specialized + kpis.byType.international).toLocaleString()}
                </div>
              </div>
              <div className="mt-3 text-[11px] text-ink-muted font-mono tabular-nums">
                <span className="text-indigo-700 font-medium">Chuyên {kpis.byType.specialized}</span> ·{' '}
                <span className="text-pink-700 font-medium">QT {kpis.byType.international}</span>
              </div>
            </div>
          </div>

          {/* Smart Live Management Insights */}
          {insights.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
              {insights.map((ins, i) => {
                const palette =
                  ins.tone === 'emerald'
                    ? 'bg-emerald-50/70 border-emerald-200/80 text-emerald-700'
                    : ins.tone === 'violet'
                    ? 'bg-orange-50/75 border-orange-200/80 text-orange-700'
                    : ins.tone === 'amber'
                    ? 'bg-amber-50/70 border-amber-200/80 text-amber-700'
                    : ins.tone === 'rose'
                    ? 'bg-rose-50/70 border-rose-200/80 text-rose-700'
                    : 'bg-blue-50/70 border-blue-200/80 text-blue-700';
                return (
                  <div
                    key={i}
                    className={`px-4 py-3 rounded-[var(--radius-lg)] border min-w-0 ${palette}`}
                  >
                    <div className="text-[11px] opacity-80 font-medium">{ins.label}</div>
                    <div className="text-[14px] font-bold truncate mt-0.5" title={ins.value}>
                      {ins.value}
                    </div>
                    <div className="text-[11px] text-ink-secondary font-mono tabular-nums truncate mt-0.5">
                      {ins.detail}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Empty State if no High School data imported yet */}
          {hsRows.length === 0 && hasTable ? (
            <div className="bg-surface border border-border-hairline rounded-[var(--radius-xl)] py-16 px-6 text-center shadow-(--shadow-card)">
              <span className="w-12 h-12 rounded-2xl bg-teal-50 text-teal-600 flex items-center justify-center mx-auto mb-3">
                <School className="w-6 h-6" />
              </span>
              <h2 className="text-base font-bold text-ink-primary">
                Chưa có dữ liệu trường THPT nào được nhập
              </h2>
              <p className="text-xs text-ink-muted max-w-[460px] mx-auto mt-1">
                Tải file Excel danh sách trường THPT (đúng 8 cột theo mẫu) để hệ thống tự động đối chiếu với toàn bộ {allRecords.length.toLocaleString()} sinh viên và tạo dashboard quản trị.
              </p>
              <div className="mt-5 flex items-center justify-center gap-2.5 flex-wrap">
                <button
                  type="button"
                  onClick={handleDownloadTemplate}
                  className="h-9 px-4 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs font-medium text-ink-secondary hover:text-ink-primary inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Tải file mẫu Excel</span>
                </button>
                <button
                  type="button"
                  onClick={() => setImportModalOpen(true)}
                  className="h-9 px-4 rounded-[var(--radius-md)] bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Import Excel ngay</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Row 1: Cohort Trend by School Type + School Type Donut */}
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
                <section className="xl:col-span-7 bg-surface border border-border-hairline rounded-[var(--radius-xl)] p-5 shadow-(--shadow-card)">
                  <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
                    <div className="flex items-start gap-2.5">
                      <span className="w-8 h-8 rounded-[10px] bg-blue-50 text-blue-600 flex items-center justify-center shrink-0 mt-0.5">
                        <TrendingUp className="w-4 h-4" />
                      </span>
                      <div>
                        <h2 className="text-[15px] font-semibold text-ink-primary">
                          Cơ cấu loại trường theo kỳ nhập học (Intake)
                        </h2>
                        <p className="text-xs text-ink-muted mt-0.5">
                          Xu hướng nguồn tuyển sinh qua các khóa · Chạm cột để lọc chéo
                        </p>
                      </div>
                    </div>
                    <div className="inline-flex items-center p-0.5 rounded-[var(--radius-md)] bg-slate-100 border border-slate-200/70">
                      {([
                        ['count', 'Số lượng'],
                        ['percent', '100%'],
                      ] as const).map(([val, lbl]) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setCohortMode(val)}
                          className={`px-2.5 py-1 text-[11px] font-medium rounded-[var(--radius-sm)] transition-all ${
                            cohortMode === val
                              ? 'bg-white text-blue-700 shadow-2xs font-semibold'
                              : 'text-ink-secondary hover:text-ink-primary'
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-[11px] mb-3">
                    {SCHOOL_TYPES.filter((t) => t.key !== 'missing').map((t) => (
                      <button
                        key={t.key}
                        type="button"
                        onClick={() => toggleArrayFilter('schoolTypes', t.key)}
                        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border transition-opacity ${
                          filters.schoolTypes.length > 0 && !filters.schoolTypes.includes(t.key)
                            ? 'opacity-35 border-transparent'
                            : filters.schoolTypes.includes(t.key)
                            ? 'font-semibold'
                            : 'border-transparent hover:bg-slate-50'
                        }`}
                        style={
                          filters.schoolTypes.includes(t.key)
                            ? { backgroundColor: t.softBg, borderColor: t.borderColor, color: t.textColor }
                            : undefined
                        }
                      >
                        <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: t.color }} />
                        <span>{t.shortLabel}</span>
                      </button>
                    ))}
                  </div>

                  {cohortTrend.length === 0 ? (
                    <div className="h-[220px] flex items-center justify-center text-xs text-ink-muted">
                      Chưa có dữ liệu theo Intake cho bộ lọc hiện tại.
                    </div>
                  ) : (
                    <div className="overflow-x-auto pb-1">
                      <div className="min-w-[460px] flex items-end justify-around gap-2 h-[225px] pt-5 border-b border-slate-200 px-2">
                        {cohortTrend.map((c) => {
                          const hPct = cohortMode === 'percent' ? 100 : (c.total / maxCohortTotal) * 100;
                          const isSelected = filters.intakeCourses.includes(c.label);
                          const dimmed = filters.intakeCourses.length > 0 && !isSelected;
                          return (
                            <button
                              key={c.label}
                              type="button"
                              onClick={() => toggleArrayFilter('intakeCourses', c.label)}
                              title={`${c.label}: ${c.total} SV · Công lập ${c.counts.public_vn} · Tư thục ${c.counts.private_vn} · Chuyên ${c.counts.specialized} · Nước ngoài ${c.counts.international}`}
                              className={`flex-1 max-w-[54px] h-full flex flex-col justify-end items-center transition-opacity ${
                                dimmed ? 'opacity-30' : ''
                              }`}
                            >
                              <span className="text-[10px] font-mono tabular-nums font-semibold text-ink-secondary mb-1">
                                {c.total}
                              </span>
                              <div
                                className={`w-full max-w-[38px] flex flex-col-reverse overflow-hidden rounded-t-[7px] gap-[1.5px] bg-white ${
                                  isSelected ? 'ring-2 ring-blue-500 ring-offset-1' : ''
                                }`}
                                style={{ height: `${Math.max(hPct, 4)}%` }}
                              >
                                {SCHOOL_TYPES.filter((t) => t.key !== 'missing').map((t) => {
                                  const cnt = c.counts[t.key];
                                  if (!cnt) return null;
                                  return (
                                    <div
                                      key={t.key}
                                      style={{ height: `${(cnt / c.total) * 100}%`, backgroundColor: t.color }}
                                      className="w-full"
                                    />
                                  );
                                })}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                      <div className="min-w-[460px] flex justify-around gap-2 px-2 mt-1.5">
                        {cohortTrend.map((c) => (
                          <span
                            key={c.label}
                            className="flex-1 max-w-[54px] text-center text-[10px] font-mono text-ink-muted truncate"
                          >
                            {c.label}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </section>

                <section className="xl:col-span-5 bg-surface border border-border-hairline rounded-[var(--radius-xl)] p-5 shadow-(--shadow-card) flex flex-col">
                  <div className="flex flex-wrap items-start justify-between gap-2 mb-4">
                    <div className="flex items-start gap-2.5">
                      <span className="w-8 h-8 rounded-[10px] bg-pink-50 text-pink-600 flex items-center justify-center shrink-0 mt-0.5">
                        <PieChart className="w-4 h-4" />
                      </span>
                      <div>
                        <h2 className="text-[15px] font-semibold text-ink-primary">
                          Tỷ trọng loại trường THPT
                        </h2>
                        <p className="text-xs text-ink-muted mt-0.5">
                          Chạm vào lát hoặc chú thích để lọc
                        </p>
                      </div>
                    </div>
                    <label className="inline-flex items-center gap-1.5 text-[11px] text-ink-secondary cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includeMissingInDonut}
                        onChange={(e) => setIncludeMissingInDonut(e.target.checked)}
                        className="w-3.5 h-3.5 rounded accent-amber-500"
                      />
                      Hiện SV thiếu
                    </label>
                  </div>
                  <div className="flex-1 flex items-center">
                    <InteractiveDonutChart
                      segments={donutSegments}
                      total={donutTotal}
                      selectedKeys={filters.schoolTypes}
                      onToggleKey={(k) => toggleArrayFilter('schoolTypes', k as SchoolTypeKey)}
                      centerLabel={includeMissingInDonut ? 'Tổng SV' : 'Đã có trường'}
                    />
                  </div>
                </section>
              </div>

              {/* Row 2: Geography — Vietnam 63-Province Map + Ranked Provinces */}
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
                <section className="xl:col-span-7 bg-surface border border-border-hairline rounded-[var(--radius-xl)] p-5 shadow-(--shadow-card)">
                  <div className="flex items-start gap-2.5 mb-3.5">
                    <span className="w-8 h-8 rounded-[10px] bg-teal-50 text-teal-600 flex items-center justify-center shrink-0 mt-0.5">
                      <MapIcon className="w-4 h-4" />
                    </span>
                    <div>
                      <h2 className="text-[15px] font-semibold text-ink-primary">
                        Bản đồ phân bổ sinh viên Việt Nam
                      </h2>
                      <p className="text-xs text-ink-muted mt-0.5">
                        Đầy đủ 63 tỉnh/thành phố, gồm QĐ. Hoàng Sa, QĐ. Trường Sa &amp; Đ. Phú Quốc · Chạm tỉnh để lọc chéo
                      </p>
                    </div>
                  </div>
                  <VietnamProvinceMap
                    provinceStats={provinceStats}
                    selectedProvinces={filters.provinces}
                    totalCoveredStudents={kpis.coveredCount}
                    onToggleProvinces={toggleProvinceGroup}
                  />
                </section>

                <section className="xl:col-span-5 bg-surface border border-border-hairline rounded-[var(--radius-xl)] p-5 shadow-(--shadow-card) flex flex-col">
                  <div className="flex items-start gap-2.5 mb-3.5">
                    <span className="w-8 h-8 rounded-[10px] bg-cyan-50 text-cyan-700 flex items-center justify-center shrink-0 mt-0.5">
                      <MapPin className="w-4 h-4" />
                    </span>
                    <div>
                      <h2 className="text-[15px] font-semibold text-ink-primary">
                        Phân bổ theo tỉnh / thành / nước ngoài
                      </h2>
                      <p className="text-xs text-ink-muted mt-0.5">
                        Kèm số lượng trường nguồn tại từng địa phương
                      </p>
                    </div>
                  </div>
                  <div className="space-y-1.5 flex-1">
                    {visibleProvinces.length === 0 ? (
                      <div className="py-10 text-center text-xs text-ink-muted">Không có dữ liệu địa phương.</div>
                    ) : (
                      visibleProvinces.map((p) => {
                        const isSelected = filters.provinces.includes(p.label);
                        const dimmed = filters.provinces.length > 0 && !isSelected;
                        return (
                          <button
                            key={p.label}
                            type="button"
                            onClick={() => toggleArrayFilter('provinces', p.label)}
                            className={`w-full text-left px-3 py-2 rounded-[var(--radius-md)] border transition-all ${
                              isSelected
                                ? 'bg-teal-50/75 border-teal-200'
                                : 'border-transparent hover:bg-slate-50/90'
                            } ${dimmed ? 'opacity-35' : ''}`}
                          >
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <span className="min-w-0 truncate">
                                <span className="text-xs font-medium text-ink-primary">{p.label}</span>
                                <span className="text-[10px] text-ink-muted ml-2 font-mono">
                                  {p.distinctSchools} trường
                                </span>
                              </span>
                              <span className="font-mono tabular-nums text-[11px] shrink-0">
                                <strong className="text-ink-primary">{p.total}</strong>
                                <span className="text-ink-muted ml-1.5">
                                  {formatPct(p.total, kpis.coveredCount)}
                                </span>
                              </span>
                            </div>
                            <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden">
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: `${Math.max((p.total / maxProvTotal) * 100, 2)}%`,
                                  background: 'linear-gradient(90deg, #2DD4BF 0%, #0F766E 100%)',
                                }}
                              />
                            </div>
                          </button>
                        );
                      })
                    )}
                    {provinceStats.length > 10 && (
                      <div className="pt-1 text-center">
                        <button
                          type="button"
                          onClick={() => setShowAllProvinces((v) => !v)}
                          className="text-xs font-medium text-teal-700 hover:underline px-3 py-1 rounded-full hover:bg-teal-50"
                        >
                          {showAllProvinces
                            ? 'Thu gọn Top 10'
                            : `Xem tất cả ${provinceStats.length} tỉnh/thành`}
                        </button>
                      </div>
                    )}
                  </div>
                </section>
              </div>

              {/* Row 3: Top Feeder Schools (with explicit color legend) */}
              <section className="bg-surface border border-border-hairline rounded-[var(--radius-xl)] p-5 shadow-(--shadow-card)">
                <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
                  <div className="flex items-start gap-2.5">
                    <span className="w-8 h-8 rounded-[10px] bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0 mt-0.5">
                      <BarChart3 className="w-4 h-4" />
                    </span>
                    <div>
                      <h2 className="text-[15px] font-semibold text-ink-primary">
                        Top trường THPT gửi sinh viên
                      </h2>
                      <p className="text-xs text-ink-muted mt-0.5">
                        So sánh quy mô, giữ chân, DO/Chuyển, học bổng và tiến độ tín chỉ · Chạm trường để lọc chéo
                      </p>
                    </div>
                  </div>
                  <div className="inline-flex flex-wrap items-center p-0.5 rounded-[var(--radius-md)] bg-slate-100 border border-slate-200/70">
                    {([
                      ['total', 'Số SV'],
                      ['retentionPct', '% Giữ chân'],
                      ['dropoutPct', '% DO/Chuyển'],
                      ['scholarshipPct', '% Học bổng'],
                      ['avgCredits', 'TB TC'],
                    ] as Array<[SchoolMetricMode, string]>).map(([val, lbl]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setSchoolMetric(val)}
                        className={`px-2.5 py-1 text-[11px] font-medium rounded-[var(--radius-sm)] transition-all whitespace-nowrap ${
                          schoolMetric === val
                            ? 'bg-white text-teal-700 shadow-2xs font-semibold'
                            : 'text-ink-secondary hover:text-ink-primary'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Color Legend */}
                <div className="flex flex-wrap items-center gap-2 text-[11px] mb-3.5 pb-3 border-b border-slate-100">
                  {schoolMetric === 'total' ? (
                    <>
                      <span className="text-ink-muted font-medium mr-0.5">Chú thích màu thanh:</span>
                      {STATUS_GROUPS.map((g) => {
                        const isSelected = filters.statusGroups.includes(g.key);
                        const dimmed = filters.statusGroups.length > 0 && !isSelected;
                        return (
                          <button
                            key={g.key}
                            type="button"
                            onClick={() => toggleArrayFilter('statusGroups', g.key)}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border transition-all ${
                              dimmed
                                ? 'opacity-35 border-transparent'
                                : isSelected
                                ? 'font-semibold shadow-2xs'
                                : 'border-slate-200/80 bg-slate-50/70 hover:bg-white'
                            }`}
                            style={
                              isSelected
                                ? { backgroundColor: `${g.color}18`, borderColor: `${g.color}55`, color: g.color }
                                : undefined
                            }
                            title={g.key === 'active' ? 'Đang học (bao gồm Waiting for B2)' : g.label}
                          >
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: g.color }}
                            />
                            <span>
                              {g.shortLabel}
                              {g.key === 'active' ? ' (gồm B2)' : ''}
                            </span>
                          </button>
                        );
                      })}
                    </>
                  ) : (
                    <span className="inline-flex items-center gap-2 text-ink-secondary">
                      <span
                        className="w-3 h-3 rounded-full shrink-0"
                        style={{
                          backgroundColor:
                            schoolMetric === 'retentionPct'
                              ? '#0D9488'
                              : schoolMetric === 'dropoutPct'
                              ? '#E11D48'
                              : schoolMetric === 'scholarshipPct'
                              ? '#EA580C'
                              : '#4F46E5',
                        }}
                      />
                      <span>
                        {schoolMetric === 'retentionPct' &&
                          'Màu xanh cổ vịt: Tỷ lệ giữ chân = (Đang học + Tốt nghiệp) / Tổng SV của trường'}
                        {schoolMetric === 'dropoutPct' &&
                          'Màu đỏ hồng: Tỷ lệ thôi học / chuyển cơ sở (DO / Chuyển) trên tổng SV của trường'}
                        {schoolMetric === 'scholarshipPct' &&
                          'Màu cam: Tỷ lệ sinh viên có học bổng trên tổng SV của trường'}
                        {schoolMetric === 'avgCredits' &&
                          'Màu xanh chàm: Số tín chỉ hoàn tất trung bình (TC) của sinh viên trường đó'}
                      </span>
                    </span>
                  )}
                </div>

                {visibleSchools.length === 0 ? (
                  <div className="py-10 text-center text-xs text-ink-muted">Không có dữ liệu trường.</div>
                ) : (
                  <>
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-6 gap-y-1.5">
                      {visibleSchools.map((s) => {
                        const isSelected = filters.schools.includes(s.label);
                        const dimmed = filters.schools.length > 0 && !isSelected;
                        const val =
                          schoolMetric === 'total'
                            ? s.total
                            : schoolMetric === 'retentionPct'
                            ? s.retentionPct
                            : schoolMetric === 'dropoutPct'
                            ? s.dropoutPct
                            : schoolMetric === 'scholarshipPct'
                            ? s.scholarshipPct
                            : s.avgCredits ?? 0;
                        const widthPct = (val / maxSchoolMetric) * 100;
                        const metricText =
                          schoolMetric === 'total'
                            ? `${s.total} SV`
                            : schoolMetric === 'avgCredits'
                            ? s.avgCredits !== null
                              ? `${s.avgCredits.toFixed(1)} TC`
                              : '—'
                            : `${val.toFixed(1)}%`;

                        return (
                          <button
                            key={s.label}
                            type="button"
                            onClick={() => toggleArrayFilter('schools', s.label)}
                            title={`${s.label} (${s.sublabel}): ${s.total} SV · Đang học ${s.activeCount} · TN ${s.gradCount} · Defer ${s.deferCount} · DO ${s.dropoutCount} · Học bổng ${s.scholarshipPct.toFixed(1)}%`}
                            className={`w-full text-left px-3 py-2 rounded-[var(--radius-md)] border transition-all ${
                              isSelected
                                ? 'bg-teal-50/75 border-teal-200'
                                : 'border-transparent hover:bg-slate-50/90'
                            } ${dimmed ? 'opacity-35' : ''}`}
                          >
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <span className="min-w-0 truncate">
                                <span className="text-xs font-medium text-ink-primary">{s.label}</span>
                                <span className="text-[10px] text-ink-muted ml-2 hidden sm:inline">
                                  {s.sublabel}
                                </span>
                              </span>
                              <span className="font-mono tabular-nums text-[11px] font-bold text-ink-primary shrink-0">
                                {metricText}
                                {schoolMetric !== 'total' && (
                                  <span className="font-normal text-ink-muted ml-1.5">
                                    ({s.total})
                                  </span>
                                )}
                              </span>
                            </div>
                            <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden">
                              {schoolMetric === 'total' ? (
                                <div
                                  className="h-full flex gap-[1.5px] rounded-full overflow-hidden"
                                  style={{ width: `${Math.max(widthPct, 2)}%` }}
                                >
                                  {STATUS_GROUPS.map((g) => {
                                    const cnt = s.countsByStatus[g.key];
                                    if (!cnt) return null;
                                    return (
                                      <div
                                        key={g.key}
                                        style={{
                                          width: `${(cnt / s.total) * 100}%`,
                                          backgroundColor: g.color,
                                        }}
                                      />
                                    );
                                  })}
                                </div>
                              ) : (
                                <div
                                  className="h-full rounded-full"
                                  style={{
                                    width: `${Math.max(widthPct, val > 0 ? 2 : 0)}%`,
                                    backgroundColor:
                                      schoolMetric === 'retentionPct'
                                        ? '#0D9488'
                                        : schoolMetric === 'dropoutPct'
                                        ? '#E11D48'
                                        : schoolMetric === 'scholarshipPct'
                                        ? '#EA580C'
                                        : '#4F46E5',
                                  }}
                                />
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                    {schoolStats.length > 12 && (
                      <div className="pt-2.5 text-center">
                        <button
                          type="button"
                          onClick={() => setShowAllSchools((p) => !p)}
                          className="text-xs font-medium text-teal-700 hover:underline px-3 py-1 rounded-full hover:bg-teal-50"
                        >
                          {showAllSchools
                            ? 'Thu gọn Top 12'
                            : `Xem tất cả ${schoolStats.length} trường (+${schoolStats.length - 12})`}
                        </button>
                      </div>
                    )}
                  </>
                )}
              </section>

              {/* Row 3: Executive School Type Outcome Scorecard */}
              <section className="bg-surface border border-border-hairline rounded-[var(--radius-xl)] overflow-hidden shadow-(--shadow-card)">
                <div className="px-5 py-4 border-b border-border-hairline flex items-start gap-2.5 bg-slate-50/40">
                  <span className="w-8 h-8 rounded-[10px] bg-amber-50 text-amber-600 flex items-center justify-center shrink-0 mt-0.5">
                    <Award className="w-4 h-4" />
                  </span>
                  <div>
                    <h2 className="text-[15px] font-semibold text-ink-primary">
                      Bảng so sánh hiệu quả học tập theo loại trường (Management Scorecard)
                    </h2>
                    <p className="text-xs text-ink-muted mt-0.5">
                      Trả lời nhanh: Nguồn trường nào có tỷ lệ giữ chân cao nhất, ít DO nhất, nhiều học bổng nhất và tiến độ tín chỉ nhanh nhất?
                    </p>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-50/80 border-b border-border-hairline text-ink-secondary">
                        <th className="px-4 py-2.5 text-left font-semibold">Loại trường</th>
                        <th className="px-3 py-2.5 text-right font-semibold">Số SV</th>
                        <th className="px-3 py-2.5 text-right font-semibold">Tỷ trọng</th>
                        <th className="px-3 py-2.5 text-right font-semibold text-blue-700">Đang học</th>
                        <th className="px-3 py-2.5 text-right font-semibold text-emerald-700">Tốt nghiệp</th>
                        <th className="px-3 py-2.5 text-right font-semibold text-amber-700">Defer / Chờ</th>
                        <th className="px-3 py-2.5 text-right font-semibold text-rose-700">DO / Chuyển</th>
                        <th className="px-3 py-2.5 text-right font-semibold">Giữ chân (ĐH+TN)</th>
                        <th className="px-3 py-2.5 text-right font-semibold">Học bổng</th>
                        <th className="px-4 py-2.5 text-right font-semibold">TC hoàn tất TB</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {typeScorecard.map((row) => {
                        const meta = SCHOOL_TYPE_MAP[row.key as SchoolTypeKey];
                        return (
                          <tr
                            key={row.key}
                            onClick={() => toggleArrayFilter('schoolTypes', row.key as SchoolTypeKey)}
                            className="hover:bg-blue-50/35 cursor-pointer transition-colors"
                          >
                            <td className="px-4 py-2.5 whitespace-nowrap">
                              <span
                                className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold"
                                style={{ backgroundColor: meta.softBg, color: meta.textColor }}
                              >
                                <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: meta.color }} />
                                {meta.label}
                              </span>
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums font-bold text-ink-primary">
                              {row.total.toLocaleString()}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums text-ink-muted">
                              {formatPct(row.total, filteredRecords.length)}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums text-blue-700">
                              {row.activeCount.toLocaleString()}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums text-emerald-700">
                              {row.gradCount.toLocaleString()}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums text-amber-700">
                              {row.deferCount.toLocaleString()}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums text-rose-700">
                              {row.dropoutCount.toLocaleString()} ({row.dropoutPct.toFixed(1)}%)
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums font-bold text-emerald-700">
                              {row.retentionPct.toFixed(1)}%
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold text-amber-700">
                              {row.scholarshipPct.toFixed(1)}%
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-sky-700">
                              {row.avgCredits !== null ? `${row.avgCredits.toFixed(1)} TC` : '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* Row 4: Interactive Pivot Heatmap */}
              <section className="bg-surface border border-border-hairline rounded-[var(--radius-xl)] p-5 shadow-(--shadow-card)">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 mb-4">
                  <div className="flex items-start gap-2.5">
                    <span className="w-8 h-8 rounded-[10px] bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0 mt-0.5">
                      <Grid3X3 className="w-4 h-4" />
                    </span>
                    <div>
                      <h2 className="text-[15px] font-semibold text-ink-primary">
                        Ma trận phân tích chéo (Pivot Heatmap)
                      </h2>
                      <p className="text-xs text-ink-muted mt-0.5">
                        Khám phá tương quan giữa Tỉnh/thành, Loại trường, Ngành học, Intake và Trạng thái
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 text-xs text-ink-secondary">
                      <span className="text-ink-muted">Dòng:</span>
                      <select
                        value={pivotRowDim}
                        onChange={(e) => setPivotRowDim(e.target.value as HsPivotDimKey)}
                        className="h-8 px-2.5 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-xs font-medium text-ink-primary"
                      >
                        {HS_PIVOT_DIMENSIONS.map((d) => (
                          <option key={d.key} value={d.key}>{d.label}</option>
                        ))}
                      </select>
                    </label>
                    <label className="inline-flex items-center gap-1.5 text-xs text-ink-secondary">
                      <span className="text-ink-muted">Cột:</span>
                      <select
                        value={pivotColDim}
                        onChange={(e) => setPivotColDim(e.target.value as HsPivotDimKey)}
                        className="h-8 px-2.5 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-xs font-medium text-ink-primary"
                      >
                        {HS_PIVOT_DIMENSIONS.map((d) => (
                          <option key={d.key} value={d.key}>{d.label}</option>
                        ))}
                      </select>
                    </label>
                    <div className="inline-flex items-center p-0.5 rounded-[var(--radius-md)] bg-slate-100 border border-slate-200/70">
                      {([
                        ['count', 'Số SV'],
                        ['rowPct', '% Dòng'],
                        ['colPct', '% Cột'],
                      ] as const).map(([val, lbl]) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setPivotMetric(val)}
                          className={`px-2 py-1 text-[11px] font-medium rounded-[var(--radius-sm)] ${
                            pivotMetric === val
                              ? 'bg-white text-indigo-700 shadow-2xs font-semibold'
                              : 'text-ink-secondary hover:text-ink-primary'
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="overflow-x-auto border border-border-hairline rounded-[var(--radius-lg)]">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-border-hairline">
                        <th className="sticky left-0 z-10 bg-slate-50 text-left px-3.5 py-2.5 font-semibold border-r border-border-hairline min-w-[170px]">
                          {HS_PIVOT_DIMENSIONS.find((d) => d.key === pivotRowDim)?.label}
                        </th>
                        {pivotData.colKeys.map((ck) => (
                          <th key={ck} className="text-right px-2.5 py-2.5 font-semibold text-ink-secondary whitespace-nowrap min-w-[80px]">
                            {ck}
                          </th>
                        ))}
                        <th className="text-right px-3.5 py-2.5 font-bold border-l border-border-hairline bg-slate-50">
                          Tổng
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {pivotData.rowKeys.map((rk) => {
                        const rTotal = pivotData.rowTotals.get(rk) ?? 0;
                        return (
                          <tr key={rk} className="hover:bg-teal-50/25">
                            <td className="sticky left-0 z-10 bg-white px-3.5 py-2 border-r border-border-hairline font-medium text-ink-primary max-w-[230px] truncate" title={rk}>
                              {rk}
                            </td>
                            {pivotData.colKeys.map((ck) => {
                              const val = pivotData.cells.get(`${rk}\u0000${ck}`) ?? 0;
                              const cTotal = pivotData.colTotals.get(ck) ?? 0;
                              const ratio =
                                pivotMetric === 'count'
                                  ? pivotData.maxCell > 0
                                    ? val / pivotData.maxCell
                                    : 0
                                  : pivotMetric === 'rowPct'
                                  ? rTotal > 0
                                    ? val / rTotal
                                    : 0
                                  : cTotal > 0
                                  ? val / cTotal
                                  : 0;
                              const alpha = val > 0 ? 0.08 + Math.pow(ratio, 0.72) * 0.62 : 0;
                              const display =
                                val === 0
                                  ? '—'
                                  : pivotMetric === 'count'
                                  ? val.toLocaleString()
                                  : pivotMetric === 'rowPct'
                                  ? formatPct(val, rTotal)
                                  : formatPct(val, cTotal);
                              return (
                                <td key={ck} className="p-0.5 text-right font-mono tabular-nums">
                                  <div
                                    style={{ backgroundColor: val > 0 ? `rgba(13, 148, 136, ${alpha.toFixed(3)})` : 'transparent' }}
                                    className={`px-2.5 py-1.5 rounded-[6px] ${
                                      val === 0
                                        ? 'text-slate-300'
                                        : ratio > 0.56
                                        ? 'text-white font-semibold'
                                        : 'text-ink-primary font-medium'
                                    }`}
                                  >
                                    {display}
                                  </div>
                                </td>
                              );
                            })}
                            <td className="px-3.5 py-2 text-right font-mono tabular-nums font-bold border-l border-border-hairline bg-slate-50/60">
                              {rTotal.toLocaleString()}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}

          {/* Row 5: Drill-down Table with Inline Edit */}
          <section className="bg-surface border border-border-hairline rounded-[var(--radius-xl)] overflow-hidden shadow-(--shadow-card)">
            <div className="px-5 py-4 border-b border-border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-50/40">
              <div>
                <h2 className="text-[15px] font-semibold text-ink-primary">
                  Danh sách chi tiết ({sortedRows.length.toLocaleString()} sinh viên)
                </h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  Nhấn nút <strong>Sửa / Bổ sung</strong> ở cuối dòng để cập nhật nhanh trường THPT cho từng sinh viên
                </p>
              </div>
              <div className="text-xs font-mono tabular-nums text-ink-muted">
                Trang {safePage} / {totalPages}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-border-hairline text-ink-secondary">
                    {([
                      ['student_code', 'MSSV', 'text-left'],
                      ['full_name', 'Họ tên', 'text-left'],
                      ['schoolName', 'Tên trường THPT', 'text-left'],
                      ['province', 'Tỉnh / thành', 'text-left'],
                      ['schoolType', 'Loại trường', 'text-left'],
                      ['intakeCourse', 'Intake', 'text-left'],
                      ['statusRaw', 'Status', 'text-left'],
                      ['totalCreditComplete', 'TC hoàn tất', 'text-right'],
                    ] as Array<[SortKey, string, string]>).map(([k, lbl, align]) => (
                      <th key={k} className={`px-3 py-2.5 font-semibold whitespace-nowrap ${align}`}>
                        <button
                          type="button"
                          onClick={() => handleSort(k)}
                          className={`inline-flex items-center gap-1 hover:text-ink-primary ${
                            sortKey === k ? 'text-teal-700' : ''
                          }`}
                        >
                          <span>{lbl}</span>
                          {sortKey === k &&
                            (sortDir === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />)}
                        </button>
                      </th>
                    ))}
                    <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pageRows.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-10 text-center text-ink-muted">
                        Không có sinh viên nào khớp bộ lọc.
                      </td>
                    </tr>
                  ) : (
                    pageRows.map((r) => {
                      const tm = SCHOOL_TYPE_MAP[r.schoolType];
                      const sm = STATUS_GROUP_MAP[r.statusGroup];
                      return (
                        <tr key={r.student_code} className="h-10 hover:bg-teal-50/30 transition-colors">
                          <td className="px-3 py-2 font-mono font-semibold whitespace-nowrap">
                            {r.student_code}
                          </td>
                          <td className="px-3 py-2 max-w-[180px] truncate" title={r.full_name}>
                            {r.full_name}
                          </td>
                          <td
                            className={`px-3 py-2 max-w-[230px] truncate ${
                              r.hasSchool ? 'text-ink-primary font-medium' : 'text-amber-600 italic'
                            }`}
                            title={r.schoolName}
                          >
                            {r.schoolName}
                          </td>
                          <td className="px-3 py-2 text-ink-secondary whitespace-nowrap">
                            {r.province}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap">
                            <span
                              className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium"
                              style={{ backgroundColor: tm.softBg, color: tm.textColor }}
                            >
                              {tm.shortLabel}
                            </span>
                          </td>
                          <td className="px-3 py-2 font-mono tabular-nums text-ink-secondary whitespace-nowrap">
                            {r.intakeCourse}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap">
                            <span
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium"
                              style={{ backgroundColor: sm.softBg, color: sm.textColor }}
                            >
                              <span className="max-w-[150px] truncate" title={r.statusRaw}>
                                {r.statusRaw}
                              </span>
                            </span>
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                            {r.totalCreditComplete !== null ? r.totalCreditComplete : '—'}
                          </td>
                          <td className="px-3 py-2 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setEditingStudent(r)}
                              className={`px-2.5 py-1 rounded-[var(--radius-sm)] text-[11px] font-semibold transition-colors ${
                                r.hasSchool
                                  ? 'text-ink-secondary hover:bg-slate-100 hover:text-ink-primary'
                                  : 'bg-amber-100 text-amber-800 hover:bg-amber-200'
                              }`}
                            >
                              {r.hasSchool ? 'Sửa' : 'Bổ sung'}
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {totalPages > 1 && (
              <div className="px-5 py-3 border-t border-border-hairline flex items-center justify-between text-xs bg-slate-50/40">
                <span className="text-ink-muted font-mono tabular-nums">
                  Hiển thị {(safePage - 1) * PAGE_SIZE + 1}–
                  {Math.min(safePage * PAGE_SIZE, sortedRows.length)} / {sortedRows.length.toLocaleString()} SV
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="h-8 px-3 rounded-[var(--radius-sm)] border border-border-hairline bg-white text-ink-secondary disabled:opacity-40"
                  >
                    Trước
                  </button>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="h-8 px-3 rounded-[var(--radius-sm)] border border-border-hairline bg-white text-ink-secondary disabled:opacity-40"
                  >
                    Sau
                  </button>
                </div>
              </div>
            )}
          </section>
        </>
      )}

      {/* Modals */}
      <HighSchoolSqlModal open={sqlModalOpen} onClose={() => setSqlModalOpen(false)} />
      <HighSchoolImportModal
        open={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        preview={importPreview}
        isImporting={isImporting}
        importError={importError}
        importSuccess={importSuccess}
        onSelectFile={handleSelectImportFile}
        onConfirmImport={handleConfirmImport}
        onDownloadTemplate={handleDownloadTemplate}
      />
      <MissingHighSchoolModal
        open={missingModalOpen}
        onClose={() => setMissingModalOpen(false)}
        missingStudents={missingStudents}
        onEditStudent={(stu) => setEditingStudent(stu)}
        onExportMissingExcel={handleExportMissingExcel}
      />
      <EditHighSchoolModal
        student={editingStudent}
        schoolCatalog={schoolCatalog}
        onClose={() => setEditingStudent(null)}
        onSaved={fetchAll}
      />
    </div>
  );
};
