import React, { useCallback, useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  ArrowDown,
  ArrowUp,
  Award,
  BarChart3,
  BookOpen,
  Clock,
  Download,
  FileCheck2,
  GraduationCap,
  Grid3X3,
  Layers,
  PieChart,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  TrendingDown,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import { DecisionType, Student } from '../../types';
import {
  CoreStudentDecisionRow,
  loadCoreStudentDecisions,
  loadCoreStudents,
} from '../../services/coreAcademicService';
import {
  CREDIT_BUCKET_ORDER,
  CreditBucketKey,
  DashboardFilters,
  EMPTY_DASHBOARD_FILTERS,
  EnrichedStudentRecord,
  PIVOT_DIMENSIONS,
  PivotDimensionKey,
  STATUS_GROUPS,
  STATUS_GROUP_MAP,
  StatusGroupKey,
  buildEnrichedStudents,
  buildPivotMatrix,
  buildStackedBreakdown,
  formatPct,
  generateSmartInsights,
  hasActiveFilters,
  matchesFilters,
} from './statsAnalytics';
import {
  DonutSegment,
  IntakeTrendChart,
  InteractiveDonutChart,
  MultiSelectSlicer,
  SlicerOption,
  StackedHorizontalBars,
} from './StatsCharts';

interface StatisticsDashboardViewProps {
  datasetStudents: Student[];
  isDatasetLoading: boolean;
}

const EXACT_STATUS_PALETTE = [
  '#2563EB', // Ocean Sapphire
  '#10B981', // Fresh Emerald
  '#F59E0B', // Warm Amber
  '#F43F5E', // Soft Coral Rose
  '#8B5CF6', // Modern Violet
  '#06B6D4', // Crisp Cyan
  '#6366F1', // Soft Indigo
  '#14B8A6', // Sea Teal
  '#EC4899', // Berry Pink
  '#F97316', // Sunset Orange
  '#84CC16', // Fresh Lime
  '#94A3B8', // Periwinkle Slate
];

const CREDIT_BUCKET_COLORS: Record<CreditBucketKey, string> = {
  zero: '#94A3B8',
  c1_50: '#60A5FA',
  c51_100: '#3B82F6',
  c101_150: '#6366F1',
  c151_200: '#0EA5E9',
  c201_250: '#14B8A6',
  c251_plus: '#10B981',
  missing: '#CBD5E1',
};

const STATUS_KPI_ICONS: Record<StatusGroupKey, React.ReactNode> = {
  active: <BookOpen className="w-4 h-4" />,
  graduated: <GraduationCap className="w-4 h-4" />,
  defer_waiting: <Clock className="w-4 h-4" />,
  dropout_transfer: <TrendingDown className="w-4 h-4" />,
  other: <Users className="w-4 h-4" />,
};

type SortKey =
  | 'student_code'
  | 'full_name'
  | 'intakeCourse'
  | 'major'
  | 'statusRaw'
  | 'totalCreditComplete';

type PivotMetricMode = 'count' | 'rowPct' | 'colPct' | 'totalPct';

export const StatisticsDashboardView: React.FC<StatisticsDashboardViewProps> = ({
  datasetStudents,
  isDatasetLoading,
}) => {
  const [dbStudents, setDbStudents] = useState<Student[]>([]);
  const [decisionRows, setDecisionRows] = useState<CoreStudentDecisionRow[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [lastRefreshed, setLastRefreshed] = useState<Date | null>(null);

  // Filters (Power BI slicers + cross-filtering)
  const [filters, setFilters] = useState<DashboardFilters>(EMPTY_DASHBOARD_FILTERS);

  // Chart view toggles
  const [trendMode, setTrendMode] = useState<'stacked' | 'percent' | 'total'>('stacked');
  const [donutMode, setDonutMode] = useState<'group' | 'exact'>('group');
  const [majorSort, setMajorSort] = useState<'count' | 'activePct' | 'dropoutPct'>('count');
  const [pivotRowDim, setPivotRowDim] = useState<PivotDimensionKey>('major');
  const [pivotColDim, setPivotColDim] = useState<PivotDimensionKey>('statusGroup');
  const [pivotMetric, setPivotMetric] = useState<PivotMetricMode>('count');

  // Drill-down table state
  const [sortKey, setSortKey] = useState<SortKey>('student_code');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState<number>(1);
  const PAGE_SIZE = 25;

  const fetchFullDatabase = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const [stuRes, decRes] = await Promise.all([
        loadCoreStudents(),
        loadCoreStudentDecisions(),
      ]);
      setDbStudents(stuRes.students);
      setDecisionRows(decRes.rows);
      setLastRefreshed(new Date());
    } catch (err: any) {
      setLoadError(err?.message || 'Không thể tải dữ liệu sinh viên từ Supabase.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchFullDatabase();
  }, [fetchFullDatabase]);

  // Prefer live full DB load; fall back to dataset.students for instant first render or offline mode
  const effectiveStudents = useMemo(() => {
    return dbStudents.length > 0 ? dbStudents : datasetStudents;
  }, [dbStudents, datasetStudents]);

  const allRecords = useMemo(() => {
    return buildEnrichedStudents(effectiveStudents, decisionRows);
  }, [effectiveStudents, decisionRows]);

  const filteredRecords = useMemo(() => {
    return allRecords.filter((r) => matchesFilters(r, filters));
  }, [allRecords, filters]);

  // Reset pagination whenever filtered set changes
  useEffect(() => {
    setPage(1);
  }, [filters]);

  const activeFilterCount = useMemo(() => {
    return (
      filters.statusGroups.length +
      filters.exactStatuses.length +
      filters.programs.length +
      filters.majors.length +
      filters.intakeYears.length +
      filters.intakeCourses.length +
      filters.genders.length +
      filters.scholarships.length +
      filters.creditBuckets.length +
      (filters.decisionFilter ? 1 : 0) +
      (filters.searchQuery.trim() ? 1 : 0)
    );
  }, [filters]);

  // Toggle helpers for Power BI cross-filtering
  const toggleArrayFilter = useCallback(
    <K extends keyof DashboardFilters>(
      key: K,
      value: DashboardFilters[K] extends Array<infer U> ? U : never
    ) => {
      setFilters((prev) => {
        const current = prev[key] as unknown as Array<unknown>;
        const exists = current.includes(value);
        const next = exists ? current.filter((v) => v !== value) : [...current, value];
        return { ...prev, [key]: next };
      });
    },
    []
  );

  const applyPivotCellFilter = useCallback(
    (dim: PivotDimensionKey, valueLabel: string) => {
      if (dim === 'statusGroup') {
        const match = STATUS_GROUPS.find((g) => g.shortLabel === valueLabel);
        if (match) toggleArrayFilter('statusGroups', match.key);
      } else if (dim === 'exactStatus') {
        toggleArrayFilter('exactStatuses', valueLabel);
      } else if (dim === 'intakeCourse') {
        toggleArrayFilter('intakeCourses', valueLabel);
      } else if (dim === 'intakeYear') {
        toggleArrayFilter('intakeYears', valueLabel);
      } else if (dim === 'major') {
        toggleArrayFilter('majors', valueLabel);
      } else if (dim === 'program') {
        const found = allRecords.find((r) => r.programShort === valueLabel);
        if (found) toggleArrayFilter('programs', found.program);
      } else if (dim === 'gender') {
        toggleArrayFilter('genders', valueLabel);
      } else if (dim === 'scholarship') {
        toggleArrayFilter('scholarships', valueLabel);
      } else if (dim === 'creditBucket') {
        const found = CREDIT_BUCKET_ORDER.find((b) => b.label === valueLabel);
        if (found) toggleArrayFilter('creditBuckets', found.key);
      }
    },
    [allRecords, toggleArrayFilter]
  );

  const isPivotValueSelected = useCallback(
    (dim: PivotDimensionKey, valueLabel: string): boolean => {
      if (dim === 'statusGroup') {
        const match = STATUS_GROUPS.find((g) => g.shortLabel === valueLabel);
        return Boolean(match && filters.statusGroups.includes(match.key));
      }
      if (dim === 'exactStatus') return filters.exactStatuses.includes(valueLabel);
      if (dim === 'intakeCourse') return filters.intakeCourses.includes(valueLabel);
      if (dim === 'intakeYear') return filters.intakeYears.includes(valueLabel);
      if (dim === 'major') return filters.majors.includes(valueLabel);
      if (dim === 'program') {
        const found = allRecords.find((r) => r.programShort === valueLabel);
        return Boolean(found && filters.programs.includes(found.program));
      }
      if (dim === 'gender') return filters.genders.includes(valueLabel);
      if (dim === 'scholarship') return filters.scholarships.includes(valueLabel);
      if (dim === 'creditBucket') {
        const found = CREDIT_BUCKET_ORDER.find((b) => b.label === valueLabel);
        return Boolean(found && filters.creditBuckets.includes(found.key));
      }
      return false;
    },
    [allRecords, filters]
  );

  const resetFilters = () => setFilters(EMPTY_DASHBOARD_FILTERS);

  // ============================================================
  // Dynamic Slicer Options (counts reflect other active filters!)
  // ============================================================
  const buildSlicerOpts = useCallback(
    (
      ignoreKey: keyof DashboardFilters,
      valueFn: (r: EnrichedStudentRecord) => string,
      opts?: {
        labelFn?: (val: string) => string;
        swatchFn?: (val: string) => string | undefined;
        sortMode?: 'count' | 'intakeOrder' | 'yearAsc';
      }
    ): SlicerOption[] => {
      const counts = new Map<string, number>();
      const orderMap = new Map<string, number>();
      for (const r of allRecords) {
        if (!matchesFilters(r, filters, ignoreKey)) continue;
        const v = valueFn(r);
        counts.set(v, (counts.get(v) ?? 0) + 1);
        if (opts?.sortMode === 'intakeOrder' && !orderMap.has(v)) {
          orderMap.set(v, r.intakeCourseOrder);
        }
      }
      const list: SlicerOption[] = Array.from(counts.entries()).map(([value, count]) => ({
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
        if (opts?.sortMode === 'yearAsc') {
          const na = /^\d{4}$/.test(a.value) ? Number(a.value) : 0;
          const nb = /^\d{4}$/.test(b.value) ? Number(b.value) : 0;
          return nb - na || a.label.localeCompare(b.label);
        }
        return b.count - a.count || a.label.localeCompare(b.label);
      });
      return list;
    },
    [allRecords, filters]
  );

  const statusGroupOpts = useMemo(
    () =>
      STATUS_GROUPS.map((g) => ({
        value: g.key,
        label: g.shortLabel,
        swatchColor: g.color,
        count: allRecords.filter(
          (r) => matchesFilters(r, filters, 'statusGroups') && r.statusGroup === g.key
        ).length,
      })).filter((o) => o.count > 0 || filters.statusGroups.includes(o.value as StatusGroupKey)),
    [allRecords, filters]
  );

  const exactStatusOpts = useMemo(
    () => buildSlicerOpts('exactStatuses', (r) => r.statusRaw),
    [buildSlicerOpts]
  );
  const programOpts = useMemo(
    () =>
      buildSlicerOpts('programs', (r) => r.program, {
        labelFn: (v) => allRecords.find((r) => r.program === v)?.programShort || v,
      }),
    [allRecords, buildSlicerOpts]
  );
  const majorOpts = useMemo(
    () => buildSlicerOpts('majors', (r) => r.major),
    [buildSlicerOpts]
  );
  const intakeYearOpts = useMemo(
    () => buildSlicerOpts('intakeYears', (r) => r.intakeYear, { sortMode: 'yearAsc' }),
    [buildSlicerOpts]
  );
  const intakeCourseOpts = useMemo(
    () => buildSlicerOpts('intakeCourses', (r) => r.intakeCourse, { sortMode: 'intakeOrder' }),
    [buildSlicerOpts]
  );
  const genderOpts = useMemo(
    () => buildSlicerOpts('genders', (r) => r.gender),
    [buildSlicerOpts]
  );
  const scholarshipOpts = useMemo(
    () => buildSlicerOpts('scholarships', (r) => r.scholarshipGroup),
    [buildSlicerOpts]
  );

  // ============================================================
  // Core KPI Calculations
  // ============================================================
  const kpis = useMemo(() => {
    const total = filteredRecords.length;
    const grandTotal = allRecords.length;
    const statusCounts: Record<StatusGroupKey, number> = {
      active: 0,
      graduated: 0,
      defer_waiting: 0,
      dropout_transfer: 0,
      other: 0,
    };
    let withAnyDec = 0;
    let ne = 0;
    let major = 0;
    let dDo = 0;
    let reback = 0;
    let grad = 0;
    let creditSum = 0;
    let creditCount = 0;

    for (const r of filteredRecords) {
      statusCounts[r.statusGroup] += 1;
      if (r.hasAnyDecision) withAnyDec += 1;
      if (r.hasNe) ne += 1;
      if (r.hasMajor) major += 1;
      if (r.hasDo) dDo += 1;
      if (r.hasReback) reback += 1;
      if (r.hasGrad) grad += 1;
      if (r.totalCreditComplete !== null) {
        creditSum += r.totalCreditComplete;
        creditCount += 1;
      }
    }

    return {
      total,
      grandTotal,
      statusCounts,
      withAnyDec,
      decisionCounts: { ne, major, do: dDo, reback, grad },
      avgCredits: creditCount > 0 ? creditSum / creditCount : null,
      creditCount,
    };
  }, [filteredRecords, allRecords.length]);

  const insights = useMemo(() => generateSmartInsights(filteredRecords), [filteredRecords]);

  // ============================================================
  // Chart Datasets
  // ============================================================
  const intakeTrendItems = useMemo(() => {
    const base = allRecords.filter((r) => matchesFilters(r, filters, 'intakeCourses'));
    return buildStackedBreakdown(base, (r) => r.intakeCourse, {
      orderFn: (_k, sample) => sample.intakeCourseOrder,
      sortBy: 'order',
    });
  }, [allRecords, filters]);

  const donutSegments = useMemo<DonutSegment[]>(() => {
    if (donutMode === 'group') {
      const base = allRecords.filter((r) => matchesFilters(r, filters, 'statusGroups'));
      return STATUS_GROUPS.map((g) => ({
        key: g.key,
        label: g.shortLabel,
        count: base.filter((r) => r.statusGroup === g.key).length,
        color: g.color,
      })).filter((s) => s.count > 0);
    }
    const base = allRecords.filter((r) => matchesFilters(r, filters, 'exactStatuses'));
    const counts = new Map<string, number>();
    for (const r of base) {
      counts.set(r.statusRaw, (counts.get(r.statusRaw) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([status, count], idx) => ({
        key: status,
        label: status,
        count,
        color: EXACT_STATUS_PALETTE[idx % EXACT_STATUS_PALETTE.length],
      }));
  }, [allRecords, filters, donutMode]);

  const donutTotal = useMemo(
    () => donutSegments.reduce((sum, s) => sum + s.count, 0),
    [donutSegments]
  );

  const majorBreakdown = useMemo(() => {
    const base = allRecords.filter((r) => matchesFilters(r, filters, 'majors'));
    return buildStackedBreakdown(base, (r) => r.major, { sortBy: majorSort });
  }, [allRecords, filters, majorSort]);

  const programBreakdown = useMemo(() => {
    const base = allRecords.filter((r) => matchesFilters(r, filters, 'programs'));
    return buildStackedBreakdown(base, (r) => r.program, {
      shortLabelFn: (_k, sample) => sample.programShort,
      sortBy: 'count',
    });
  }, [allRecords, filters]);

  const genderBreakdown = useMemo(() => {
    const base = allRecords.filter((r) => matchesFilters(r, filters, 'genders'));
    return buildStackedBreakdown(base, (r) => r.gender, { sortBy: 'count' });
  }, [allRecords, filters]);

  const scholarshipBreakdown = useMemo(() => {
    const base = allRecords.filter((r) => matchesFilters(r, filters, 'scholarships'));
    return buildStackedBreakdown(base, (r) => r.scholarshipGroup, { sortBy: 'count' });
  }, [allRecords, filters]);

  const creditHistogram = useMemo(() => {
    const base = allRecords.filter((r) => matchesFilters(r, filters, 'creditBuckets'));
    const counts = new Map<CreditBucketKey, number>();
    for (const r of base) {
      counts.set(r.creditBucket, (counts.get(r.creditBucket) ?? 0) + 1);
    }
    return CREDIT_BUCKET_ORDER.map((b) => ({
      ...b,
      count: counts.get(b.key) ?? 0,
    })).filter((b) => b.count > 0 || filters.creditBuckets.includes(b.key));
  }, [allRecords, filters]);

  const pivotMatrix = useMemo(
    () => buildPivotMatrix(filteredRecords, pivotRowDim, pivotColDim),
    [filteredRecords, pivotRowDim, pivotColDim]
  );

  // ============================================================
  // Drill-down table sorting & pagination
  // ============================================================
  const sortedTableRows = useMemo(() => {
    const arr = [...filteredRecords];
    arr.sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'intakeCourse') {
        cmp = (a.intakeCourseOrder || 999999) - (b.intakeCourseOrder || 999999);
        if (cmp === 0) cmp = a.intakeCourse.localeCompare(b.intakeCourse);
      } else if (sortKey === 'totalCreditComplete') {
        cmp = (a.totalCreditComplete ?? -1) - (b.totalCreditComplete ?? -1);
      } else {
        cmp = String(a[sortKey] || '').localeCompare(String(b[sortKey] || ''));
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return arr;
  }, [filteredRecords, sortKey, sortDir]);

  const totalPages = Math.max(1, Math.ceil(sortedTableRows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return sortedTableRows.slice(start, start + PAGE_SIZE);
  }, [sortedTableRows, safePage]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  // ============================================================
  // Multi-Sheet Excel Export (Power BI Report Pack)
  // ============================================================
  const handleExportWorkbook = () => {
    const wb = XLSX.utils.book_new();

    const kpiRows = [
      { Chỉ_tiêu: 'Tổng SV trong database', Giá_trị: kpis.grandTotal, Tỷ_lệ: '100%' },
      {
        Chỉ_tiêu: 'Tổng SV theo bộ lọc hiện tại',
        Giá_trị: kpis.total,
        Tỷ_lệ: formatPct(kpis.total, kpis.grandTotal),
      },
      ...STATUS_GROUPS.map((g) => ({
        Chỉ_tiêu: g.label,
        Giá_trị: kpis.statusCounts[g.key],
        Tỷ_lệ: formatPct(kpis.statusCounts[g.key], kpis.total),
      })),
      {
        Chỉ_tiêu: 'SV có ít nhất 1 quyết định',
        Giá_trị: kpis.withAnyDec,
        Tỷ_lệ: formatPct(kpis.withAnyDec, kpis.total),
      },
      { Chỉ_tiêu: 'Có QĐ NE', Giá_trị: kpis.decisionCounts.ne, Tỷ_lệ: formatPct(kpis.decisionCounts.ne, kpis.total) },
      { Chỉ_tiêu: 'Có QĐ MAJOR', Giá_trị: kpis.decisionCounts.major, Tỷ_lệ: formatPct(kpis.decisionCounts.major, kpis.total) },
      { Chỉ_tiêu: 'Có QĐ DO', Giá_trị: kpis.decisionCounts.do, Tỷ_lệ: formatPct(kpis.decisionCounts.do, kpis.total) },
      { Chỉ_tiêu: 'Có QĐ REBACK', Giá_trị: kpis.decisionCounts.reback, Tỷ_lệ: formatPct(kpis.decisionCounts.reback, kpis.total) },
      { Chỉ_tiêu: 'Có QĐ GRAD', Giá_trị: kpis.decisionCounts.grad, Tỷ_lệ: formatPct(kpis.decisionCounts.grad, kpis.total) },
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(kpiRows), 'Overview KPIs');

    const intakeSheet = buildStackedBreakdown(filteredRecords, (r) => r.intakeCourse, {
      orderFn: (_k, sample) => sample.intakeCourseOrder,
      sortBy: 'order',
    }).map((i) => ({
      'Intake course': i.label,
      'Tổng SV': i.total,
      'Đang học': i.countsByStatus.active,
      'Tốt nghiệp': i.countsByStatus.graduated,
      'Defer / Chờ': i.countsByStatus.defer_waiting,
      'DO / Chuyển': i.countsByStatus.dropout_transfer,
      Khác: i.countsByStatus.other,
      'Tỷ lệ đang học %': Number(i.activePct.toFixed(1)),
      'Tỷ lệ DO/Chuyển %': Number(i.dropoutPct.toFixed(1)),
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(intakeSheet), 'By Intake');

    const majorSheet = buildStackedBreakdown(filteredRecords, (r) => r.major, {
      sortBy: 'count',
    }).map((i) => ({
      Major: i.label,
      'Tổng SV': i.total,
      'Đang học': i.countsByStatus.active,
      'Tốt nghiệp': i.countsByStatus.graduated,
      'Defer / Chờ': i.countsByStatus.defer_waiting,
      'DO / Chuyển': i.countsByStatus.dropout_transfer,
      Khác: i.countsByStatus.other,
      'Tỷ lệ %': Number(((i.total / Math.max(kpis.total, 1)) * 100).toFixed(1)),
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(majorSheet), 'By Major');

    const matrixRows = pivotMatrix.rowKeys.map((rk) => {
      const obj: Record<string, string | number> = {
        [`${PIVOT_DIMENSIONS.find((d) => d.key === pivotRowDim)?.label || 'Row'}`]: rk,
      };
      for (const ck of pivotMatrix.colKeys) {
        obj[ck] = pivotMatrix.cells.get(`${rk}\u0000${ck}`) ?? 0;
      }
      obj['Tổng'] = pivotMatrix.rowTotals.get(rk) ?? 0;
      return obj;
    });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(matrixRows), 'Pivot Matrix');

    const studentSheet = sortedTableRows.map((r) => ({
      'std.id vn': r.student_code,
      'std.id au': r.student_code_au,
      Login: r.student_login,
      'Họ tên': r.full_name,
      'Giới tính': r.gender,
      'Intake năm': r.intakeYear,
      'Intake course': r.intakeCourse,
      'Chương trình': r.program,
      Major: r.major,
      'Nhóm status': STATUS_GROUP_MAP[r.statusGroup].shortLabel,
      Status: r.statusRaw,
      'Học bổng': r.scholarshipGroup,
      'Tín chỉ hoàn tất': r.totalCreditComplete ?? '',
      'QĐ NE': r.decision_ne,
      'QĐ MAJOR': r.decision_major,
      'QĐ DO': r.decision_do,
      'QĐ REBACK': r.decision_reback,
      'QĐ GRAD': r.decision_graduated,
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(studentSheet), 'Filtered Students');

    const stamp = new Date().toISOString().slice(0, 10);
    XLSX.writeFile(wb, `student_statistics_dashboard_${stamp}.xlsx`);
  };

  // Active filter chips for clear BI feedback
  const activeChips = useMemo(() => {
    const chips: Array<{ key: string; label: string; onRemove: () => void }> = [];
    for (const g of filters.statusGroups) {
      chips.push({
        key: `sg-${g}`,
        label: `Nhóm: ${STATUS_GROUP_MAP[g].shortLabel}`,
        onRemove: () => toggleArrayFilter('statusGroups', g),
      });
    }
    for (const s of filters.exactStatuses) {
      chips.push({
        key: `es-${s}`,
        label: `Status: ${s}`,
        onRemove: () => toggleArrayFilter('exactStatuses', s),
      });
    }
    for (const p of filters.programs) {
      const short = allRecords.find((r) => r.program === p)?.programShort || p;
      chips.push({
        key: `pr-${p}`,
        label: `CT: ${short}`,
        onRemove: () => toggleArrayFilter('programs', p),
      });
    }
    for (const m of filters.majors) {
      chips.push({
        key: `mj-${m}`,
        label: `Ngành: ${m}`,
        onRemove: () => toggleArrayFilter('majors', m),
      });
    }
    for (const y of filters.intakeYears) {
      chips.push({
        key: `iy-${y}`,
        label: `Năm: ${y}`,
        onRemove: () => toggleArrayFilter('intakeYears', y),
      });
    }
    for (const c of filters.intakeCourses) {
      chips.push({
        key: `ic-${c}`,
        label: `Intake: ${c}`,
        onRemove: () => toggleArrayFilter('intakeCourses', c),
      });
    }
    for (const g of filters.genders) {
      chips.push({
        key: `gn-${g}`,
        label: `Giới tính: ${g}`,
        onRemove: () => toggleArrayFilter('genders', g),
      });
    }
    for (const sc of filters.scholarships) {
      chips.push({
        key: `sc-${sc}`,
        label: `Học bổng: ${sc}`,
        onRemove: () => toggleArrayFilter('scholarships', sc),
      });
    }
    for (const cb of filters.creditBuckets) {
      const lbl = CREDIT_BUCKET_ORDER.find((b) => b.key === cb)?.label || cb;
      chips.push({
        key: `cb-${cb}`,
        label: `Tín chỉ: ${lbl}`,
        onRemove: () => toggleArrayFilter('creditBuckets', cb),
      });
    }
    if (filters.decisionFilter) {
      const dLabel =
        filters.decisionFilter === 'ANY'
          ? 'Có ít nhất 1 QĐ'
          : filters.decisionFilter === 'NONE'
          ? 'Chưa có QĐ nào'
          : `Có QĐ ${filters.decisionFilter}`;
      chips.push({
        key: `df-${filters.decisionFilter}`,
        label: dLabel,
        onRemove: () => setFilters((prev) => ({ ...prev, decisionFilter: null })),
      });
    }
    if (filters.searchQuery.trim()) {
      chips.push({
        key: 'q',
        label: `Tìm: "${filters.searchQuery.trim()}"`,
        onRemove: () => setFilters((prev) => ({ ...prev, searchQuery: '' })),
      });
    }
    return chips;
  }, [allRecords, filters, toggleArrayFilter]);

  const showSkeleton = (isLoading || isDatasetLoading) && allRecords.length === 0;
  const maxCreditBar = Math.max(...creditHistogram.map((b) => b.count), 1);

  const decisionFunnelItems: Array<{
    key: DecisionType;
    label: string;
    hint: string;
    count: number;
    color: string;
    softBg: string;
  }> = [
    { key: 'NE', label: 'QĐ NE', hint: 'Nhập học / chuyển tiếp', count: kpis.decisionCounts.ne, color: '#6366F1', softBg: '#EEF2FF' },
    { key: 'MAJOR', label: 'QĐ MAJOR', hint: 'Chuyển vào chuyên ngành', count: kpis.decisionCounts.major, color: '#0EA5E9', softBg: '#F0F9FF' },
    { key: 'DO', label: 'QĐ DO', hint: 'Thôi học / bảo lưu dài hạn', count: kpis.decisionCounts.do, color: '#F43F5E', softBg: '#FFF1F2' },
    { key: 'REBACK', label: 'QĐ REBACK', hint: 'Quay lại tiếp tục học', count: kpis.decisionCounts.reback, color: '#F59E0B', softBg: '#FFFBEB' },
    { key: 'GRAD', label: 'QĐ GRAD', hint: 'Công nhận tốt nghiệp', count: kpis.decisionCounts.grad, color: '#10B981', softBg: '#ECFDF5' },
  ];

  // Friendly Sapphire-to-Indigo sequential heatmap scale
  const getPivotCellBg = (val: number, rowTotal: number, colTotal: number): string => {
    if (val === 0) return 'transparent';
    let ratio = 0;
    if (pivotMetric === 'count') {
      ratio = pivotMatrix.maxCell > 0 ? val / pivotMatrix.maxCell : 0;
    } else if (pivotMetric === 'rowPct') {
      ratio = rowTotal > 0 ? val / rowTotal : 0;
    } else if (pivotMetric === 'colPct') {
      ratio = colTotal > 0 ? val / colTotal : 0;
    } else {
      ratio = pivotMatrix.grandTotal > 0 ? Math.min((val / pivotMatrix.grandTotal) * 4, 1) : 0;
    }
    const alpha = 0.08 + Math.pow(ratio, 0.72) * 0.62;
    return `rgba(37, 99, 235, ${alpha.toFixed(3)})`;
  };

  const getPivotCellTextDark = (val: number, rowTotal: number, colTotal: number): boolean => {
    let ratio = 0;
    if (pivotMetric === 'count') ratio = pivotMatrix.maxCell > 0 ? val / pivotMatrix.maxCell : 0;
    else if (pivotMetric === 'rowPct') ratio = rowTotal > 0 ? val / rowTotal : 0;
    else if (pivotMetric === 'colPct') ratio = colTotal > 0 ? val / colTotal : 0;
    else ratio = pivotMatrix.grandTotal > 0 ? Math.min((val / pivotMatrix.grandTotal) * 4, 1) : 0;
    return ratio > 0.56;
  };

  const getPivotCellDisplay = (val: number, rowTotal: number, colTotal: number): string => {
    if (val === 0) return '—';
    if (pivotMetric === 'count') return val.toLocaleString();
    if (pivotMetric === 'rowPct') return formatPct(val, rowTotal);
    if (pivotMetric === 'colPct') return formatPct(val, colTotal);
    return formatPct(val, pivotMatrix.grandTotal);
  };

  // One-click friendly quick presets
  const isPresetAll = activeFilterCount === 0;
  const isPresetActiveOnly =
    filters.statusGroups.length === 1 &&
    filters.statusGroups[0] === 'active' &&
    activeFilterCount === 1;
  const isPresetGradOnly =
    filters.statusGroups.length === 1 &&
    filters.statusGroups[0] === 'graduated' &&
    activeFilterCount === 1;
  const isPresetDeferOnly =
    filters.statusGroups.length === 1 &&
    filters.statusGroups[0] === 'defer_waiting' &&
    activeFilterCount === 1;
  const isPresetDropoutOnly =
    filters.statusGroups.length === 1 &&
    filters.statusGroups[0] === 'dropout_transfer' &&
    activeFilterCount === 1;

  return (
    <div className="space-y-5 pb-12">
      {/* Friendly Softly-Tinted Header */}
      <div className="bg-gradient-to-r from-white via-blue-50/50 to-emerald-50/40 border border-border-hairline rounded-[var(--radius-xl)] px-5 py-4.5 sm:px-6 sm:py-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-(--shadow-card)">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-ink-muted">
            <span>All of overall</span>
            <span aria-hidden="true">/</span>
            <span className="text-blue-700 font-medium">Statistics dashboard</span>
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
            Tổng quan sinh viên
          </h1>
          <p className="text-xs sm:text-[13px] text-ink-secondary">
            Theo dõi trực quan toàn bộ{' '}
            <span className="font-mono tabular-nums font-bold text-blue-700">
              {allRecords.length.toLocaleString()}
            </span>{' '}
            hồ sơ sinh viên · Chạm vào bất kỳ thẻ, cột, lát biểu đồ hoặc ô ma trận nào để xem sâu hơn.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          {hasActiveFilters(filters) && (
            <button
              type="button"
              onClick={resetFilters}
              className="h-9 px-3 rounded-[var(--radius-md)] border border-rose-200 bg-rose-50/80 text-xs font-medium text-rose-700 hover:bg-rose-100/80 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Xóa bộ lọc ({activeFilterCount})</span>
            </button>
          )}
          <button
            type="button"
            onClick={fetchFullDatabase}
            disabled={isLoading}
            className="h-9 px-3.5 rounded-[var(--radius-md)] border border-border-hairline bg-surface text-xs font-medium text-ink-secondary hover:text-ink-primary hover:bg-slate-50 inline-flex items-center gap-1.5 transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Làm mới</span>
          </button>
          <button
            type="button"
            onClick={handleExportWorkbook}
            disabled={filteredRecords.length === 0}
            className="h-9 px-4 rounded-[var(--radius-md)] bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-2xs transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Xuất Excel báo cáo</span>
          </button>
        </div>
      </div>

      {loadError && (
        <div className="p-3.5 rounded-[var(--radius-md)] border border-rose-200 bg-rose-50 text-rose-800 text-xs flex items-center justify-between gap-3">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={fetchFullDatabase}
            className="font-semibold underline whitespace-nowrap shrink-0"
          >
            Thử lại
          </button>
        </div>
      )}

      {/* Friendly Quick Presets + Global Slicer Bar */}
      <div className="bg-surface border border-border-hairline rounded-[var(--radius-xl)] p-3.5 space-y-3 shadow-(--shadow-card)">
        {/* One-click quick view strip */}
        <div className="flex flex-wrap items-center gap-1.5 pb-2.5 border-b border-slate-100">
          <span className="text-[11px] font-medium text-ink-muted mr-1.5">Xem nhanh:</span>
          {[
            {
              label: 'Tất cả SV',
              active: isPresetAll,
              color: '#334155',
              bg: '#F1F5F9',
              onClick: resetFilters,
            },
            {
              label: 'Đang học (gồm Chờ B2)',
              active: isPresetActiveOnly,
              color: '#1D4ED8',
              bg: '#EFF6FF',
              onClick: () =>
                setFilters({ ...EMPTY_DASHBOARD_FILTERS, statusGroups: ['active'] }),
            },
            {
              label: 'Tốt nghiệp',
              active: isPresetGradOnly,
              color: '#047857',
              bg: '#ECFDF5',
              onClick: () =>
                setFilters({ ...EMPTY_DASHBOARD_FILTERS, statusGroups: ['graduated'] }),
            },
            {
              label: 'Cần theo dõi (Defer / Chờ)',
              active: isPresetDeferOnly,
              color: '#B45309',
              bg: '#FFFBEB',
              onClick: () =>
                setFilters({ ...EMPTY_DASHBOARD_FILTERS, statusGroups: ['defer_waiting'] }),
            },
            {
              label: 'DO / Chuyển',
              active: isPresetDropoutOnly,
              color: '#BE123C',
              bg: '#FFF1F2',
              onClick: () =>
                setFilters({ ...EMPTY_DASHBOARD_FILTERS, statusGroups: ['dropout_transfer'] }),
            },
          ].map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={preset.onClick}
              className={`h-7 px-3 rounded-full text-[11px] font-medium border transition-all duration-150 whitespace-nowrap shrink-0 ${
                preset.active
                  ? 'font-semibold shadow-2xs border-transparent'
                  : 'border-slate-200/90 bg-white text-ink-secondary hover:bg-slate-50 hover:text-ink-primary'
              }`}
              style={
                preset.active
                  ? { backgroundColor: preset.bg, color: preset.color, borderColor: `${preset.color}35` }
                  : undefined
              }
            >
              {preset.label}
            </button>
          ))}
        </div>

        {/* Multi-select Slicers */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-ink-muted mr-0.5 shrink-0">
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Lọc chi tiết
          </span>
          <MultiSelectSlicer
            label="Nhóm status"
            selected={filters.statusGroups}
            options={statusGroupOpts}
            onChange={(next) =>
              setFilters((p) => ({ ...p, statusGroups: next as StatusGroupKey[] }))
            }
          />
          <MultiSelectSlicer
            label="Status"
            selected={filters.exactStatuses}
            options={exactStatusOpts}
            onChange={(next) => setFilters((p) => ({ ...p, exactStatuses: next }))}
          />
          <MultiSelectSlicer
            label="Chương trình"
            selected={filters.programs}
            options={programOpts}
            onChange={(next) => setFilters((p) => ({ ...p, programs: next }))}
          />
          <MultiSelectSlicer
            label="Ngành"
            selected={filters.majors}
            options={majorOpts}
            onChange={(next) => setFilters((p) => ({ ...p, majors: next }))}
          />
          <MultiSelectSlicer
            label="Intake năm"
            selected={filters.intakeYears}
            options={intakeYearOpts}
            onChange={(next) => setFilters((p) => ({ ...p, intakeYears: next }))}
          />
          <MultiSelectSlicer
            label="Intake course"
            selected={filters.intakeCourses}
            options={intakeCourseOpts}
            onChange={(next) => setFilters((p) => ({ ...p, intakeCourses: next }))}
          />
          <MultiSelectSlicer
            label="Giới tính"
            selected={filters.genders}
            options={genderOpts}
            onChange={(next) => setFilters((p) => ({ ...p, genders: next }))}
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
              placeholder="Tìm MSSV, họ tên, login..."
              className="w-full h-9 pl-8 pr-7 rounded-[var(--radius-md)] border border-border-hairline bg-slate-50/70 text-xs text-ink-primary placeholder:text-ink-muted focus:outline-none focus:bg-white focus:border-blue-400 transition-colors"
            />
            {filters.searchQuery && (
              <button
                type="button"
                onClick={() => setFilters((p) => ({ ...p, searchQuery: '' }))}
                aria-label="Xóa tìm kiếm"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink-primary"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Active removable filter strip */}
        {activeChips.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
            <span className="text-[11px] text-ink-muted mr-1">Đang lọc:</span>
            {activeChips.map((chip) => (
              <button
                key={chip.key}
                type="button"
                onClick={chip.onRemove}
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-blue-700 text-[11px] font-medium hover:bg-blue-100 transition-colors"
              >
                <span className="truncate max-w-[180px]">{chip.label}</span>
                <X className="w-3 h-3 shrink-0" />
              </button>
            ))}
            <button
              type="button"
              onClick={resetFilters}
              className="text-[11px] font-medium text-rose-600 hover:underline ml-1"
            >
              Xóa tất cả
            </button>
          </div>
        )}
      </div>

      {showSkeleton ? (
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-3.5">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="h-32 bg-surface border border-border-hairline rounded-[var(--radius-xl)] animate-pulse p-4"
            >
              <div className="h-7 w-7 bg-slate-100 rounded-lg mb-3" />
              <div className="h-3 w-20 bg-slate-100 rounded mb-2.5" />
              <div className="h-7 w-16 bg-slate-100 rounded mb-2" />
              <div className="h-2 w-full bg-slate-100 rounded-full" />
            </div>
          ))}
        </div>
      ) : allRecords.length === 0 ? (
        <div className="bg-surface border border-border-hairline rounded-[var(--radius-xl)] py-16 px-6 text-center">
          <p className="text-sm font-semibold text-ink-primary">Chưa có dữ liệu sinh viên</p>
          <p className="text-xs text-ink-muted mt-1">
            Kiểm tra kết nối Supabase hoặc đồng bộ bảng <span className="font-mono">core_students</span>.
          </p>
          <button
            type="button"
            onClick={fetchFullDatabase}
            className="mt-4 h-9 px-4 rounded-[var(--radius-md)] bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 transition-colors"
          >
            Tải lại dữ liệu
          </button>
        </div>
      ) : (
        <>
          {/* KPI Strip (6 friendly colored icon cards with hover lift) */}
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5">
            {/* Total */}
            <button
              type="button"
              onClick={resetFilters}
              className="bg-surface border border-border-hairline rounded-[var(--radius-xl)] p-4 text-left hover:border-slate-300 hover:shadow-(--shadow-elevated) hover:-translate-y-[1px] transition-all duration-150 flex flex-col justify-between shadow-(--shadow-card)"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <span className="w-8 h-8 rounded-[10px] bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                    <Users className="w-4 h-4" />
                  </span>
                  <span className="text-[11px] font-mono tabular-nums font-medium text-ink-muted">
                    {formatPct(kpis.total, kpis.grandTotal)}
                  </span>
                </div>
                <div className="text-[12px] font-medium text-ink-secondary">Tổng sinh viên</div>
                <div className="mt-1 flex items-baseline gap-1.5">
                  <span className="text-[28px] font-bold tracking-tight font-mono tabular-nums text-ink-primary leading-none">
                    {kpis.total.toLocaleString()}
                  </span>
                  {kpis.total !== kpis.grandTotal && (
                    <span className="text-[11px] font-mono tabular-nums text-ink-muted">
                      / {kpis.grandTotal.toLocaleString()}
                    </span>
                  )}
                </div>
              </div>
              <div className="mt-3.5">
                <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-slate-600 rounded-full transition-all duration-300"
                    style={{ width: formatPct(kpis.total, kpis.grandTotal) }}
                  />
                </div>
                <div className="mt-1.5 text-[11px] text-ink-muted">Toàn bộ hồ sơ database</div>
              </div>
            </button>

            {/* 4 Primary Status Lifecycle KPIs */}
            {STATUS_GROUPS.slice(0, 4).map((g) => {
              const cnt = kpis.statusCounts[g.key];
              const isSelected = filters.statusGroups.includes(g.key);
              return (
                <button
                  key={g.key}
                  type="button"
                  onClick={() => toggleArrayFilter('statusGroups', g.key)}
                  className="bg-surface border rounded-[var(--radius-xl)] p-4 text-left hover:shadow-(--shadow-elevated) hover:-translate-y-[1px] transition-all duration-150 flex flex-col justify-between shadow-(--shadow-card)"
                  style={{
                    borderColor: isSelected ? g.color : '#e5e9f0',
                    backgroundColor: isSelected ? g.softBg : '#ffffff',
                  }}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2.5">
                      <span
                        className="w-8 h-8 rounded-[10px] flex items-center justify-center shrink-0"
                        style={{ backgroundColor: g.softBg, color: g.color }}
                      >
                        {STATUS_KPI_ICONS[g.key]}
                      </span>
                      <span
                        className="text-[11px] font-mono tabular-nums font-semibold"
                        style={{ color: g.textColor }}
                      >
                        {formatPct(cnt, kpis.total)}
                      </span>
                    </div>
                    <div className="text-[12px] font-medium text-ink-secondary truncate" title={g.label}>
                      {g.shortLabel}
                    </div>
                    <div className="mt-1">
                      <span
                        className="text-[28px] font-bold tracking-tight font-mono tabular-nums leading-none"
                        style={{ color: g.textColor }}
                      >
                        {cnt.toLocaleString()}
                      </span>
                    </div>
                  </div>
                  <div className="mt-3.5">
                    <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${kpis.total > 0 ? (cnt / kpis.total) * 100 : 0}%`,
                          backgroundColor: g.color,
                        }}
                      />
                    </div>
                    <div className="mt-1.5 text-[11px] text-ink-muted truncate">
                      {isSelected
                        ? 'Đang lọc · chạm để bỏ'
                        : g.key === 'active'
                        ? 'Gồm cả Waiting for B2'
                        : 'Chạm để lọc nhóm này'}
                    </div>
                  </div>
                </button>
              );
            })}

            {/* Decision Coverage */}
            <button
              type="button"
              onClick={() =>
                setFilters((p) => ({
                  ...p,
                  decisionFilter: p.decisionFilter === 'ANY' ? null : 'ANY',
                }))
              }
              className={`bg-surface border rounded-[var(--radius-xl)] p-4 text-left hover:shadow-(--shadow-elevated) hover:-translate-y-[1px] transition-all duration-150 flex flex-col justify-between shadow-(--shadow-card) ${
                filters.decisionFilter === 'ANY'
                  ? 'border-indigo-500 bg-indigo-50/70'
                  : 'border-border-hairline'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <span className="w-8 h-8 rounded-[10px] bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                    <FileCheck2 className="w-4 h-4" />
                  </span>
                  <span className="text-[11px] font-mono tabular-nums font-semibold text-indigo-700">
                    {formatPct(kpis.withAnyDec, kpis.total)}
                  </span>
                </div>
                <div className="text-[12px] font-medium text-ink-secondary">Đã có quyết định</div>
                <div className="mt-1">
                  <span className="text-[28px] font-bold tracking-tight font-mono tabular-nums text-indigo-700 leading-none">
                    {kpis.withAnyDec.toLocaleString()}
                  </span>
                </div>
              </div>
              <div className="mt-3.5">
                <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-indigo-500 rounded-full transition-all duration-300"
                    style={{
                      width: `${kpis.total > 0 ? (kpis.withAnyDec / kpis.total) * 100 : 0}%`,
                    }}
                  />
                </div>
                <div className="mt-1.5 text-[11px] text-ink-muted font-mono tabular-nums truncate">
                  NE {kpis.decisionCounts.ne} · MJ {kpis.decisionCounts.major} · GR {kpis.decisionCounts.grad}
                </div>
              </div>
            </button>
          </div>

          {/* Friendly Quick Insights Strip */}
          {insights.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
              {insights.map((ins, i) => {
                const palette =
                  ins.tone === 'rose'
                    ? { bg: 'bg-rose-50/70', border: 'border-rose-200/80', text: 'text-rose-700', label: 'text-rose-600/80' }
                    : ins.tone === 'emerald'
                    ? { bg: 'bg-emerald-50/70', border: 'border-emerald-200/80', text: 'text-emerald-700', label: 'text-emerald-600/80' }
                    : ins.tone === 'amber'
                    ? { bg: 'bg-amber-50/70', border: 'border-amber-200/80', text: 'text-amber-700', label: 'text-amber-600/80' }
                    : ins.tone === 'navy'
                    ? { bg: 'bg-blue-50/70', border: 'border-blue-200/80', text: 'text-blue-700', label: 'text-blue-600/80' }
                    : { bg: 'bg-violet-50/60', border: 'border-violet-200/80', text: 'text-violet-700', label: 'text-violet-600/80' };

                return (
                  <div
                    key={i}
                    className={`px-4 py-3 rounded-[var(--radius-lg)] border min-w-0 ${palette.bg} ${palette.border}`}
                  >
                    <div className={`text-[11px] font-medium ${palette.label}`}>{ins.label}</div>
                    <div
                      className={`text-[14px] font-bold truncate mt-0.5 ${palette.text}`}
                      title={ins.value}
                    >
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

          {/* Row 1: Intake Trend + Status Donut */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            <section className="xl:col-span-7 bg-surface border border-border-hairline rounded-[var(--radius-xl)] p-5 shadow-(--shadow-card) flex flex-col">
              <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
                <div className="flex items-start gap-2.5">
                  <span className="w-8 h-8 rounded-[10px] bg-blue-50 text-blue-600 flex items-center justify-center shrink-0 mt-0.5">
                    <TrendingUp className="w-4 h-4" />
                  </span>
                  <div>
                    <h2 className="text-[15px] font-semibold text-ink-primary">
                      Quy mô &amp; trạng thái theo Intake course
                    </h2>
                    <p className="text-xs text-ink-muted mt-0.5">
                      Xếp theo thứ tự thời gian (Mmm-YY) · Chạm cột để lọc theo kỳ học
                    </p>
                  </div>
                </div>
                <div className="inline-flex items-center p-0.5 rounded-[var(--radius-md)] bg-slate-100 border border-slate-200/70">
                  {(
                    [
                      ['stacked', 'Số lượng'],
                      ['percent', '100%'],
                      ['total', 'Tổng cột'],
                    ] as const
                  ).map(([val, lbl]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setTrendMode(val)}
                      className={`px-2.5 py-1 text-[11px] font-medium rounded-[var(--radius-sm)] transition-all whitespace-nowrap shrink-0 ${
                        trendMode === val
                          ? 'bg-white text-blue-700 shadow-2xs font-semibold'
                          : 'text-ink-secondary hover:text-ink-primary'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>
              <IntakeTrendChart
                items={intakeTrendItems}
                selectedKeys={filters.intakeCourses}
                onToggleKey={(k) => toggleArrayFilter('intakeCourses', k)}
                mode={trendMode}
                selectedStatusGroups={filters.statusGroups}
                onToggleStatusGroup={(g) => toggleArrayFilter('statusGroups', g)}
              />
            </section>

            <section className="xl:col-span-5 bg-surface border border-border-hairline rounded-[var(--radius-xl)] p-5 shadow-(--shadow-card) flex flex-col">
              <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
                <div className="flex items-start gap-2.5">
                  <span className="w-8 h-8 rounded-[10px] bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0 mt-0.5">
                    <PieChart className="w-4 h-4" />
                  </span>
                  <div>
                    <h2 className="text-[15px] font-semibold text-ink-primary">
                      Cơ cấu trạng thái
                    </h2>
                    <p className="text-xs text-ink-muted mt-0.5">
                      Rê chuột xem nhanh · Chạm để lọc chéo
                    </p>
                  </div>
                </div>
                <div className="inline-flex items-center p-0.5 rounded-[var(--radius-md)] bg-slate-100 border border-slate-200/70">
                  <button
                    type="button"
                    onClick={() => setDonutMode('group')}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-[var(--radius-sm)] transition-all whitespace-nowrap shrink-0 ${
                      donutMode === 'group'
                        ? 'bg-white text-emerald-700 shadow-2xs font-semibold'
                        : 'text-ink-secondary hover:text-ink-primary'
                    }`}
                  >
                    Theo nhóm
                  </button>
                  <button
                    type="button"
                    onClick={() => setDonutMode('exact')}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-[var(--radius-sm)] transition-all whitespace-nowrap shrink-0 ${
                      donutMode === 'exact'
                        ? 'bg-white text-emerald-700 shadow-2xs font-semibold'
                        : 'text-ink-secondary hover:text-ink-primary'
                    }`}
                  >
                    Chi tiết
                  </button>
                </div>
              </div>
              <div className="flex-1 flex items-center">
                <InteractiveDonutChart
                  segments={donutSegments}
                  total={donutTotal}
                  selectedKeys={
                    donutMode === 'group' ? filters.statusGroups : filters.exactStatuses
                  }
                  onToggleKey={(k) =>
                    donutMode === 'group'
                      ? toggleArrayFilter('statusGroups', k as StatusGroupKey)
                      : toggleArrayFilter('exactStatuses', k)
                  }
                  centerLabel={donutMode === 'group' ? 'Tổng SV' : 'Status'}
                />
              </div>
            </section>
          </div>

          {/* Row 2: Major Breakdown + Program / Gender / Scholarship */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            <section className="xl:col-span-6 bg-surface border border-border-hairline rounded-[var(--radius-xl)] p-5 shadow-(--shadow-card)">
              <div className="flex flex-wrap items-start justify-between gap-3 mb-3.5">
                <div className="flex items-start gap-2.5">
                  <span className="w-8 h-8 rounded-[10px] bg-violet-50 text-violet-600 flex items-center justify-center shrink-0 mt-0.5">
                    <BarChart3 className="w-4 h-4" />
                  </span>
                  <div>
                    <h2 className="text-[15px] font-semibold text-ink-primary">
                      Phân bổ theo Ngành (Major)
                    </h2>
                    <p className="text-xs text-ink-muted mt-0.5">
                      Màu trong thanh thể hiện cơ cấu trạng thái của từng ngành
                    </p>
                  </div>
                </div>
                <div className="inline-flex items-center p-0.5 rounded-[var(--radius-md)] bg-slate-100 border border-slate-200/70">
                  {(
                    [
                      ['count', 'Số SV'],
                      ['activePct', '% Đang học'],
                      ['dropoutPct', '% DO/Chuyển'],
                    ] as const
                  ).map(([val, lbl]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setMajorSort(val)}
                      className={`px-2.5 py-1 text-[11px] font-medium rounded-[var(--radius-sm)] transition-all whitespace-nowrap shrink-0 ${
                        majorSort === val
                          ? 'bg-white text-violet-700 shadow-2xs font-semibold'
                          : 'text-ink-secondary hover:text-ink-primary'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>
              <StackedHorizontalBars
                items={majorBreakdown}
                grandTotal={allRecords.filter((r) => matchesFilters(r, filters, 'majors')).length}
                selectedKeys={filters.majors}
                onToggleKey={(k) => toggleArrayFilter('majors', k)}
                metricMode={majorSort}
                maxVisible={12}
              />
            </section>

            <section className="xl:col-span-6 bg-surface border border-border-hairline rounded-[var(--radius-xl)] p-5 shadow-(--shadow-card) space-y-5">
              {/* Program */}
              <div>
                <div className="flex items-start gap-2.5 mb-3">
                  <span className="w-8 h-8 rounded-[10px] bg-sky-50 text-sky-600 flex items-center justify-center shrink-0 mt-0.5">
                    <Layers className="w-4 h-4" />
                  </span>
                  <div>
                    <h2 className="text-[15px] font-semibold text-ink-primary">
                      Chương trình đào tạo (Course)
                    </h2>
                    <p className="text-xs text-ink-muted mt-0.5">
                      Xếp theo quy mô sinh viên và cấu trúc trạng thái
                    </p>
                  </div>
                </div>
                <StackedHorizontalBars
                  items={programBreakdown}
                  grandTotal={allRecords.filter((r) => matchesFilters(r, filters, 'programs')).length}
                  selectedKeys={filters.programs}
                  onToggleKey={(k) => toggleArrayFilter('programs', k)}
                  maxVisible={6}
                />
              </div>

              <div className="border-t border-slate-100 pt-4 grid grid-cols-1 md:grid-cols-2 gap-5">
                {/* Gender */}
                <div>
                  <h3 className="text-xs font-semibold text-ink-primary mb-2 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-pink-500" />
                    Giới tính
                  </h3>
                  <StackedHorizontalBars
                    items={genderBreakdown}
                    grandTotal={allRecords.filter((r) => matchesFilters(r, filters, 'genders')).length}
                    selectedKeys={filters.genders}
                    onToggleKey={(k) => toggleArrayFilter('genders', k)}
                    maxVisible={4}
                  />
                </div>

                {/* Scholarship */}
                <div>
                  <h3 className="text-xs font-semibold text-ink-primary mb-2 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-amber-500" />
                    Mức học bổng
                  </h3>
                  <StackedHorizontalBars
                    items={scholarshipBreakdown}
                    grandTotal={
                      allRecords.filter((r) => matchesFilters(r, filters, 'scholarships')).length
                    }
                    selectedKeys={filters.scholarships}
                    onToggleKey={(k) => toggleArrayFilter('scholarships', k)}
                    maxVisible={5}
                  />
                </div>
              </div>
            </section>
          </div>

          {/* Row 3: Interactive Power BI Cross-Tab Pivot Matrix Heatmap */}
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
                    Tự chọn trục dòng × cột như Power BI · Màu càng đậm số lượng càng lớn
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 text-xs text-ink-secondary">
                  <span className="text-ink-muted">Dòng:</span>
                  <select
                    value={pivotRowDim}
                    onChange={(e) => setPivotRowDim(e.target.value as PivotDimensionKey)}
                    className="h-8 px-2.5 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-xs font-medium text-ink-primary focus:outline-none focus:border-blue-400"
                  >
                    {PIVOT_DIMENSIONS.map((d) => (
                      <option key={d.key} value={d.key}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="inline-flex items-center gap-1.5 text-xs text-ink-secondary">
                  <span className="text-ink-muted">Cột:</span>
                  <select
                    value={pivotColDim}
                    onChange={(e) => setPivotColDim(e.target.value as PivotDimensionKey)}
                    className="h-8 px-2.5 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-xs font-medium text-ink-primary focus:outline-none focus:border-blue-400"
                  >
                    {PIVOT_DIMENSIONS.map((d) => (
                      <option key={d.key} value={d.key}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="inline-flex items-center p-0.5 rounded-[var(--radius-md)] bg-slate-100 border border-slate-200/70">
                  {(
                    [
                      ['count', 'Số SV'],
                      ['rowPct', '% Dòng'],
                      ['colPct', '% Cột'],
                      ['totalPct', '% Tổng'],
                    ] as const
                  ).map(([val, lbl]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setPivotMetric(val)}
                      className={`px-2 py-1 text-[11px] font-medium rounded-[var(--radius-sm)] transition-all whitespace-nowrap shrink-0 ${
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

            {pivotMatrix.rowKeys.length === 0 || pivotMatrix.colKeys.length === 0 ? (
              <div className="py-10 text-center text-xs text-ink-muted">
                Không có dữ liệu để lập ma trận.
              </div>
            ) : (
              <div className="overflow-x-auto border border-border-hairline rounded-[var(--radius-lg)]">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-border-hairline">
                      <th className="sticky left-0 z-10 bg-slate-50 text-left px-3.5 py-2.5 font-semibold text-ink-primary border-r border-border-hairline min-w-[180px] whitespace-nowrap">
                        {PIVOT_DIMENSIONS.find((d) => d.key === pivotRowDim)?.label}
                      </th>
                      {pivotMatrix.colKeys.map((ck) => (
                        <th
                          key={ck}
                          className="text-right px-2.5 py-2.5 font-semibold text-ink-secondary whitespace-nowrap min-w-[80px]"
                        >
                          <button
                            type="button"
                            onClick={() => applyPivotCellFilter(pivotColDim, ck)}
                            className={`hover:text-blue-700 hover:underline ${
                              isPivotValueSelected(pivotColDim, ck) ? 'text-blue-700 font-bold' : ''
                            }`}
                          >
                            {ck}
                          </button>
                        </th>
                      ))}
                      <th className="text-right px-3.5 py-2.5 font-bold text-ink-primary border-l border-border-hairline bg-slate-50 whitespace-nowrap">
                        Tổng
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pivotMatrix.rowKeys.map((rk) => {
                      const rTotal = pivotMatrix.rowTotals.get(rk) ?? 0;
                      const rowSelected = isPivotValueSelected(pivotRowDim, rk);
                      return (
                        <tr key={rk} className="hover:bg-blue-50/20 transition-colors">
                          <td className="sticky left-0 z-10 bg-white px-3.5 py-2 border-r border-border-hairline font-medium text-ink-primary max-w-[240px] truncate">
                            <button
                              type="button"
                              onClick={() => applyPivotCellFilter(pivotRowDim, rk)}
                              className={`text-left hover:text-blue-700 hover:underline truncate max-w-full ${
                                rowSelected ? 'text-blue-700 font-bold' : ''
                              }`}
                              title={rk}
                            >
                              {rk}
                            </button>
                          </td>
                          {pivotMatrix.colKeys.map((ck) => {
                            const val = pivotMatrix.cells.get(`${rk}\u0000${ck}`) ?? 0;
                            const cTotal = pivotMatrix.colTotals.get(ck) ?? 0;
                            const isDarkTextBg = getPivotCellTextDark(val, rTotal, cTotal);
                            return (
                              <td key={ck} className="p-0.5 text-right font-mono tabular-nums">
                                <button
                                  type="button"
                                  disabled={val === 0}
                                  onClick={() => {
                                    if (!val) return;
                                    if (!isPivotValueSelected(pivotRowDim, rk)) {
                                      applyPivotCellFilter(pivotRowDim, rk);
                                    }
                                    if (
                                      pivotRowDim !== pivotColDim &&
                                      !isPivotValueSelected(pivotColDim, ck)
                                    ) {
                                      applyPivotCellFilter(pivotColDim, ck);
                                    }
                                  }}
                                  title={`${rk} × ${ck}: ${val.toLocaleString()} SV (${formatPct(val, rTotal)} dòng · ${formatPct(val, cTotal)} cột)`}
                                  style={{ backgroundColor: getPivotCellBg(val, rTotal, cTotal) }}
                                  className={`w-full h-8.5 px-2.5 rounded-[6px] text-right transition-all disabled:cursor-default ${
                                    val > 0
                                      ? isDarkTextBg
                                        ? 'text-white font-semibold hover:brightness-110'
                                        : 'text-ink-primary font-medium hover:ring-1 hover:ring-blue-400/70'
                                      : 'text-slate-300'
                                  }`}
                                >
                                  {getPivotCellDisplay(val, rTotal, cTotal)}
                                </button>
                              </td>
                            );
                          })}
                          <td className="px-3.5 py-2 text-right font-mono tabular-nums font-bold text-ink-primary border-l border-border-hairline bg-slate-50/60">
                            {pivotMetric === 'totalPct'
                              ? formatPct(rTotal, pivotMatrix.grandTotal)
                              : rTotal.toLocaleString()}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-50 border-t border-border-hairline font-bold">
                      <td className="sticky left-0 z-10 bg-slate-50 px-3.5 py-2.5 border-r border-border-hairline text-ink-primary">
                        Tổng cộng
                      </td>
                      {pivotMatrix.colKeys.map((ck) => {
                        const cTotal = pivotMatrix.colTotals.get(ck) ?? 0;
                        return (
                          <td
                            key={ck}
                            className="px-2.5 py-2.5 text-right font-mono tabular-nums text-ink-primary"
                          >
                            {pivotMetric === 'totalPct'
                              ? formatPct(cTotal, pivotMatrix.grandTotal)
                              : cTotal.toLocaleString()}
                          </td>
                        );
                      })}
                      <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-blue-700 border-l border-border-hairline">
                        {pivotMatrix.grandTotal.toLocaleString()}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </section>

          {/* Row 4: Credit Progress Histogram (journey gradient!) + Decision Coverage Funnel */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            <section className="xl:col-span-6 bg-surface border border-border-hairline rounded-[var(--radius-xl)] p-5 shadow-(--shadow-card)">
              <div className="flex items-start justify-between gap-3 mb-4">
                <div className="flex items-start gap-2.5">
                  <span className="w-8 h-8 rounded-[10px] bg-teal-50 text-teal-600 flex items-center justify-center shrink-0 mt-0.5">
                    <Award className="w-4 h-4" />
                  </span>
                  <div>
                    <h2 className="text-[15px] font-semibold text-ink-primary">
                      Hành trình tín chỉ hoàn tất
                    </h2>
                    <p className="text-xs text-ink-muted mt-0.5">
                      Chuyển màu dần từ đầu khóa đến gần tốt nghiệp · Chạm cột để lọc
                    </p>
                  </div>
                </div>
                {kpis.avgCredits !== null && (
                  <div className="px-3 py-1.5 rounded-[var(--radius-md)] bg-teal-50 border border-teal-200/70 text-right shrink-0">
                    <div className="text-[10px] font-medium text-teal-700">Trung bình</div>
                    <div className="text-sm font-bold font-mono tabular-nums text-teal-800 leading-tight">
                      {kpis.avgCredits.toFixed(1)} TC
                    </div>
                  </div>
                )}
              </div>

              {creditHistogram.length === 0 ? (
                <div className="h-[196px] flex items-center justify-center text-xs text-ink-muted">
                  Chưa có dữ liệu tín chỉ hoàn tất.
                </div>
              ) : (
                <div className="flex items-end justify-around gap-2.5 h-[204px] pt-6 border-b border-slate-200 px-2">
                  {creditHistogram.map((b) => {
                    const hPct = (b.count / maxCreditBar) * 100;
                    const isSelected = filters.creditBuckets.includes(b.key);
                    const dimmed = filters.creditBuckets.length > 0 && !isSelected;
                    return (
                      <button
                        key={b.key}
                        type="button"
                        onClick={() => toggleArrayFilter('creditBuckets', b.key)}
                        className={`flex-1 max-w-[74px] h-full flex flex-col justify-end items-center transition-all duration-150 ${
                          dimmed ? 'opacity-30' : ''
                        }`}
                        title={`${b.label}: ${b.count.toLocaleString()} SV`}
                      >
                        <span className="text-[10px] font-mono tabular-nums font-semibold text-ink-secondary mb-1.5">
                          {b.count.toLocaleString()}
                        </span>
                        <div
                          className={`w-full max-w-[46px] rounded-t-[8px] transition-all duration-200 hover:brightness-105 ${
                            isSelected ? 'ring-2 ring-blue-500/70 ring-offset-2' : ''
                          }`}
                          style={{
                            height: `${Math.max(hPct, b.count > 0 ? 4 : 0)}%`,
                            backgroundColor: CREDIT_BUCKET_COLORS[b.key],
                          }}
                        />
                      </button>
                    );
                  })}
                </div>
              )}
              {creditHistogram.length > 0 && (
                <div className="flex justify-around gap-2.5 px-2 mt-2">
                  {creditHistogram.map((b) => (
                    <span
                      key={b.key}
                      className="flex-1 max-w-[74px] text-center text-[10px] font-mono text-ink-muted truncate"
                    >
                      {b.label}
                    </span>
                  ))}
                </div>
              )}
            </section>

            <section className="xl:col-span-6 bg-surface border border-border-hairline rounded-[var(--radius-xl)] p-5 shadow-(--shadow-card)">
              <div className="flex items-start justify-between gap-3 mb-4">
                <div className="flex items-start gap-2.5">
                  <span className="w-8 h-8 rounded-[10px] bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0 mt-0.5">
                    <FileCheck2 className="w-4 h-4" />
                  </span>
                  <div>
                    <h2 className="text-[15px] font-semibold text-ink-primary">
                      Độ phủ quyết định (Decision coverage)
                    </h2>
                    <p className="text-xs text-ink-muted mt-0.5">
                      Chạm vào từng loại để lọc nhanh nhóm sinh viên có QĐ tương ứng
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setFilters((p) => ({
                      ...p,
                      decisionFilter: p.decisionFilter === 'NONE' ? null : 'NONE',
                    }))
                  }
                  className={`text-[11px] font-medium px-2.5 py-1 rounded-full border transition-colors whitespace-nowrap shrink-0 ${
                    filters.decisionFilter === 'NONE'
                      ? 'bg-rose-50 border-rose-200 text-rose-700 font-semibold'
                      : 'border-slate-200 text-ink-secondary hover:bg-slate-50 hover:text-ink-primary'
                  }`}
                >
                  Chưa có QĐ ({(kpis.total - kpis.withAnyDec).toLocaleString()})
                </button>
              </div>

              <div className="space-y-2.5">
                {decisionFunnelItems.map((item) => {
                  const pct = kpis.total > 0 ? (item.count / kpis.total) * 100 : 0;
                  const isSelected = filters.decisionFilter === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() =>
                        setFilters((p) => ({
                          ...p,
                          decisionFilter: p.decisionFilter === item.key ? null : item.key,
                        }))
                      }
                      className="w-full text-left px-3 py-2.5 rounded-[var(--radius-md)] border transition-all duration-150"
                      style={{
                        borderColor: isSelected ? item.color : 'transparent',
                        backgroundColor: isSelected ? item.softBg : 'rgba(248, 250, 252, 0.7)',
                      }}
                    >
                      <div className="flex items-center justify-between text-xs mb-1.5 gap-2">
                        <span className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: item.color }}
                          />
                          <span className="font-semibold text-ink-primary">{item.label}</span>
                          <span className="text-[11px] text-ink-muted truncate hidden sm:inline">
                            · {item.hint}
                          </span>
                        </span>
                        <span className="font-mono tabular-nums text-[11px] text-ink-secondary shrink-0">
                          <span className="font-bold" style={{ color: item.color }}>
                            {item.count.toLocaleString()}
                          </span>{' '}
                          ({pct.toFixed(1)}%)
                        </span>
                      </div>
                      <div className="h-2.5 w-full bg-white rounded-full overflow-hidden border border-slate-100">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${Math.max(pct, item.count > 0 ? 2 : 0)}%`,
                            backgroundColor: item.color,
                          }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          </div>

          {/* Row 5: Drill-down Student Table */}
          <section className="bg-surface border border-border-hairline rounded-[var(--radius-xl)] overflow-hidden shadow-(--shadow-card)">
            <div className="px-5 py-4 border-b border-border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-50/40">
              <div>
                <h2 className="text-[15px] font-semibold text-ink-primary">
                  Danh sách sinh viên chi tiết ({sortedTableRows.length.toLocaleString()})
                </h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  Hiển thị chính xác tập sinh viên khớp mọi bộ lọc &amp; lọc chéo hiện tại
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
                    {(
                      [
                        ['student_code', 'MSSV', 'text-left'],
                        ['full_name', 'Họ tên', 'text-left'],
                        ['intakeCourse', 'Intake', 'text-left'],
                        ['major', 'Ngành (Major)', 'text-left'],
                        ['statusRaw', 'Trạng thái', 'text-left'],
                        ['totalCreditComplete', 'TC hoàn tất', 'text-right'],
                      ] as Array<[SortKey, string, string]>
                    ).map(([key, label, align]) => (
                      <th key={key} className={`px-3.5 py-2.5 font-semibold whitespace-nowrap ${align}`}>
                        <button
                          type="button"
                          onClick={() => handleSort(key)}
                          className={`inline-flex items-center gap-1 hover:text-ink-primary ${
                            sortKey === key ? 'text-blue-700' : ''
                          }`}
                        >
                          <span>{label}</span>
                          {sortKey === key &&
                            (sortDir === 'asc' ? (
                              <ArrowUp className="w-3 h-3" />
                            ) : (
                              <ArrowDown className="w-3 h-3" />
                            ))}
                        </button>
                      </th>
                    ))}
                    <th className="px-3.5 py-2.5 text-left font-semibold whitespace-nowrap">
                      Học bổng
                    </th>
                    <th className="px-3.5 py-2.5 text-left font-semibold whitespace-nowrap">
                      Quyết định
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pageRows.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-ink-muted">
                        Không có sinh viên nào khớp điều kiện lọc hiện tại.
                      </td>
                    </tr>
                  ) : (
                    pageRows.map((r) => {
                      const gm = STATUS_GROUP_MAP[r.statusGroup];
                      const decs = [
                        r.hasNe && 'NE',
                        r.hasMajor && 'MAJOR',
                        r.hasDo && 'DO',
                        r.hasReback && 'REBACK',
                        r.hasGrad && 'GRAD',
                      ].filter(Boolean) as string[];
                      return (
                        <tr
                          key={r.student_code}
                          className="h-10 hover:bg-blue-50/35 transition-colors"
                        >
                          <td className="px-3.5 py-2 font-mono font-semibold text-ink-primary whitespace-nowrap">
                            {r.student_code}
                          </td>
                          <td className="px-3.5 py-2 text-ink-primary whitespace-nowrap max-w-[210px] truncate" title={r.full_name}>
                            {r.full_name}
                          </td>
                          <td className="px-3.5 py-2 font-mono tabular-nums text-ink-secondary whitespace-nowrap">
                            {r.intakeCourse}
                          </td>
                          <td className="px-3.5 py-2 text-ink-secondary max-w-[200px] truncate" title={r.major}>
                            {r.major}
                          </td>
                          <td className="px-3.5 py-2 whitespace-nowrap">
                            <span
                              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium"
                              style={{ backgroundColor: gm.softBg, color: gm.textColor }}
                            >
                              <span
                                className="w-1.5 h-1.5 rounded-full shrink-0"
                                style={{ backgroundColor: gm.color }}
                              />
                              <span className="max-w-[195px] truncate" title={r.statusRaw}>
                                {r.statusRaw}
                              </span>
                            </span>
                          </td>
                          <td className="px-3.5 py-2 text-right font-mono tabular-nums font-medium text-ink-primary whitespace-nowrap">
                            {r.totalCreditComplete !== null ? r.totalCreditComplete : '—'}
                          </td>
                          <td className="px-3.5 py-2 text-ink-secondary whitespace-nowrap">
                            {r.scholarshipGroup}
                          </td>
                          <td className="px-3.5 py-2 font-mono text-[11px] text-indigo-700/85 whitespace-nowrap">
                            {decs.length > 0 ? decs.join(' · ') : <span className="text-ink-muted">—</span>}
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
                  {Math.min(safePage * PAGE_SIZE, sortedTableRows.length)} /{' '}
                  {sortedTableRows.length.toLocaleString()} SV
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="h-8 px-3 rounded-[var(--radius-sm)] border border-border-hairline bg-white text-ink-secondary hover:text-ink-primary hover:bg-slate-50 disabled:opacity-40 transition-colors"
                  >
                    Trước
                  </button>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="h-8 px-3 rounded-[var(--radius-sm)] border border-border-hairline bg-white text-ink-secondary hover:text-ink-primary hover:bg-slate-50 disabled:opacity-40 transition-colors"
                  >
                    Sau
                  </button>
                </div>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
};
