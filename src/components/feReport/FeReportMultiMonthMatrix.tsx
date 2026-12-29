import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  Flame,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { FeProgramGroup, FeReportEntry, FeReportPeriod } from '../../services/feReportService';
import {
  FE_CATEGORY_MAP,
  FE_FLOW_SECTIONS,
  FE_PROGRAM_GROUPS,
  FE_REPORT_CATEGORIES,
  FE_SECTION_MAP,
  FeFlowSection,
  getMonthLabel,
} from './feReportConfig';

type DeltaDisplayMode = 'delta' | 'percent' | 'count';

interface FeReportMultiMonthMatrixProps {
  periods: FeReportPeriod[];
  allEntries: FeReportEntry[];
  selectedPeriodId: string | null;
  onSelectPeriod: (periodId: string) => void;
  onOpenCell: (periodId: string, categoryKey: string, group: FeProgramGroup | null) => void;
  onNotify?: (msg: string) => void;
}

/**
 * Determine semantic tone for a change in value based on section meaning.
 * For Outflow (DO, Chuyển đi, Không TN): going UP is adverse (negative tone), going DOWN is favorable (positive tone).
 * For Inflow & Completion: going UP is favorable, going DOWN is adverse.
 * For Academic: neutral informational tone.
 */
function getSemanticDeltaTone(
  diff: number,
  section: FeFlowSection
): 'good' | 'bad' | 'neutral' | 'flat' {
  if (diff === 0) return 'flat';
  if (section === 'academic') return 'neutral';
  if (section === 'outflow') return diff > 0 ? 'bad' : 'good';
  return diff > 0 ? 'good' : 'bad';
}

function getDeltaTextClass(tone: 'good' | 'bad' | 'neutral' | 'flat'): string {
  switch (tone) {
    case 'good':
      return 'text-emerald-700';
    case 'bad':
      return 'text-rose-700';
    case 'neutral':
      return 'text-indigo-700';
    default:
      return 'text-slate-400';
  }
}

function formatDeltaBadge(
  cur: number,
  prev: number | null,
  mode: DeltaDisplayMode
): string | null {
  if (prev === null || mode === 'count') return null;
  const diff = cur - prev;
  if (mode === 'delta') {
    if (diff === 0) return '0';
    return diff > 0 ? `▲+${diff}` : `▼${diff}`;
  }
  // Percent mode
  if (diff === 0) return '0%';
  if (prev === 0) return 'Mới';
  const pct = Math.round((diff / prev) * 100);
  return pct > 0 ? `▲+${pct}%` : `▼${pct}%`;
}

function getHeatmapBackground(
  value: number,
  maxInRow: number,
  enabled: boolean,
  section: FeFlowSection
): string | undefined {
  if (!enabled || value <= 0 || maxInRow <= 0) return undefined;
  const ratio = Math.min(value / maxInRow, 1);
  // Subtle opacity range (0.05 to 0.24) so dark text contrast stays well above WCAG AA
  const alpha = (0.05 + ratio * 0.19).toFixed(3);
  switch (section) {
    case 'inflow':
      return `rgba(5, 150, 105, ${alpha})`;
    case 'completion':
      return `rgba(37, 99, 235, ${alpha})`;
    case 'outflow':
      return `rgba(225, 29, 72, ${alpha})`;
    case 'academic':
      return `rgba(217, 119, 6, ${alpha})`;
  }
}

interface MiniSparklineProps {
  values: number[];
  color: string;
}

const MiniSparkline: React.FC<MiniSparklineProps> = ({ values, color }) => {
  const width = 68;
  const height = 22;
  const padX = 4;
  const padY = 4;
  if (values.length === 0) return <span className="text-slate-300">—</span>;

  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const span = Math.max(max - min, 1);

  const coords = values.map((v, i) => {
    const x =
      values.length === 1
        ? width / 2
        : padX + (i / (values.length - 1)) * (width - padX * 2);
    const y = padY + (1 - (v - min) / span) * (height - padY * 2);
    return { x, y, v };
  });

  const allZero = values.every((v) => v === 0);
  const pathD = coords.map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ');
  const last = coords[coords.length - 1];

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="inline-block align-middle overflow-visible"
      aria-hidden="true"
    >
      {values.length > 1 && (
        <path
          d={pathD}
          fill="none"
          stroke={allZero ? '#CBD5E1' : color}
          strokeWidth={1.6}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      <circle
        cx={last.x}
        cy={last.y}
        r={2.5}
        fill={allZero ? '#94A3B8' : color}
        stroke="#FFFFFF"
        strokeWidth={1}
      />
    </svg>
  );
};

export const FeReportMultiMonthMatrix: React.FC<FeReportMultiMonthMatrixProps> = ({
  periods,
  allEntries,
  selectedPeriodId,
  onSelectPeriod,
  onOpenCell,
  onNotify,
}) => {
  const [yearFilter, setYearFilter] = useState<string>('ALL');
  const [groupFilter, setGroupFilter] = useState<FeProgramGroup | 'ALL'>('ALL');
  const [deltaMode, setDeltaMode] = useState<DeltaDisplayMode>('delta');
  const [heatmapOn, setHeatmapOn] = useState<boolean>(true);
  const [copiedTsv, setCopiedTsv] = useState(false);

  // Expanded state: all 4 parent sections expanded by default, categories collapsed until toggled
  const [expandedSections, setExpandedSections] = useState<Record<FeFlowSection, boolean>>({
    inflow: true,
    completion: true,
    outflow: true,
    academic: true,
  });
  const [expandedCategories, setExpandedCategories] = useState<Record<string, boolean>>({});

  // Available years sorted newest first
  const years = useMemo(() => {
    const set = new Set<number>(periods.map((p) => p.year));
    return Array.from(set).sort((a, b) => b - a);
  }, [periods]);

  // Displayed periods sorted chronologically (oldest -> newest) for natural trend reading
  const orderedPeriods = useMemo(() => {
    return periods
      .filter((p) => yearFilter === 'ALL' || String(p.year) === yearFilter)
      .sort((a, b) => a.year * 12 + a.month - (b.year * 12 + b.month));
  }, [periods, yearFilter]);

  // Fast indexed count lookup: periodId -> section/category/group counts
  const indexed = useMemo(() => {
    const cellCounts = new Map<string, number>(); // `${pid}::${catKey}::${group}`
    const catCounts = new Map<string, number>(); // `${pid}::${catKey}`
    const secCounts = new Map<string, number>(); // `${pid}::${secKey}`
    const secGrpCounts = new Map<string, number>(); // `${pid}::${secKey}::${group}`

    for (const e of allEntries) {
      if (groupFilter !== 'ALL' && e.program_group !== groupFilter) continue;
      const cat = FE_CATEGORY_MAP[e.category_key];
      if (!cat) continue;

      const kCell = `${e.period_id}::${e.category_key}::${e.program_group}`;
      cellCounts.set(kCell, (cellCounts.get(kCell) ?? 0) + 1);

      const kCat = `${e.period_id}::${e.category_key}`;
      catCounts.set(kCat, (catCounts.get(kCat) ?? 0) + 1);

      const kSec = `${e.period_id}::${cat.section}`;
      secCounts.set(kSec, (secCounts.get(kSec) ?? 0) + 1);

      const kSecGrp = `${e.period_id}::${cat.section}::${e.program_group}`;
      secGrpCounts.set(kSecGrp, (secGrpCounts.get(kSecGrp) ?? 0) + 1);
    }

    return { cellCounts, catCounts, secCounts, secGrpCounts };
  }, [allEntries, groupFilter]);

  // Compute series helpers
  const getSectionSeries = (secKey: FeFlowSection): number[] =>
    orderedPeriods.map((p) => indexed.secCounts.get(`${p.id}::${secKey}`) ?? 0);

  const getCategorySeries = (catKey: string): number[] =>
    orderedPeriods.map((p) => indexed.catCounts.get(`${p.id}::${catKey}`) ?? 0);

  const getCatGroupSeries = (catKey: string, group: FeProgramGroup): number[] =>
    orderedPeriods.map((p) => indexed.cellCounts.get(`${p.id}::${catKey}::${group}`) ?? 0);

  // Executive insight: latest month vs previous month swings
  const latestInsight = useMemo(() => {
    if (orderedPeriods.length === 0) return null;
    const latestP = orderedPeriods[orderedPeriods.length - 1];
    const prevP = orderedPeriods.length >= 2 ? orderedPeriods[orderedPeriods.length - 2] : null;

    const sectionStats = FE_FLOW_SECTIONS.map((sec) => {
      const cur = indexed.secCounts.get(`${latestP.id}::${sec.key}`) ?? 0;
      const prev = prevP ? indexed.secCounts.get(`${prevP.id}::${sec.key}`) ?? 0 : null;
      return { sec, cur, prev, diff: prev !== null ? cur - prev : null };
    });

    let biggestSwing: { label: string; diff: number; cur: number; prev: number; section: FeFlowSection } | null = null;
    if (prevP) {
      for (const cat of FE_REPORT_CATEGORIES) {
        const cur = indexed.catCounts.get(`${latestP.id}::${cat.key}`) ?? 0;
        const prev = indexed.catCounts.get(`${prevP.id}::${cat.key}`) ?? 0;
        const diff = cur - prev;
        if (diff !== 0 && (!biggestSwing || Math.abs(diff) > Math.abs(biggestSwing.diff))) {
          biggestSwing = { label: cat.shortLabel, diff, cur, prev, section: cat.section };
        }
      }
    }

    return { latestP, prevP, sectionStats, biggestSwing };
  }, [orderedPeriods, indexed]);

  // Hierarchy preset controls
  const setHierarchyLevel = (level: 1 | 2 | 3) => {
    if (level === 1) {
      setExpandedSections({ inflow: false, completion: false, outflow: false, academic: false });
      setExpandedCategories({});
    } else if (level === 2) {
      setExpandedSections({ inflow: true, completion: true, outflow: true, academic: true });
      setExpandedCategories({});
    } else {
      setExpandedSections({ inflow: true, completion: true, outflow: true, academic: true });
      const allCats: Record<string, boolean> = {};
      for (const c of FE_REPORT_CATEGORIES) allCats[c.key] = true;
      setExpandedCategories(allCats);
    }
  };

  const toggleSection = (secKey: FeFlowSection) => {
    setExpandedSections((prev) => ({ ...prev, [secKey]: !prev[secKey] }));
  };

  const toggleCategory = (catKey: string) => {
    setExpandedCategories((prev) => ({ ...prev, [catKey]: !prev[catKey] }));
  };

  const allThreeExpanded =
    FE_FLOW_SECTIONS.every((s) => expandedSections[s.key]) &&
    FE_REPORT_CATEGORIES.every((c) => expandedCategories[c.key]);
  const onlyParentsCollapsed = FE_FLOW_SECTIONS.every((s) => !expandedSections[s.key]);

  const monthColLabel = (p: FeReportPeriod) =>
    `T${String(p.month).padStart(2, '0')}/${String(p.year).slice(-2)}`;

  // Export Multi-Month TSV (current expanded hierarchy)
  const handleCopyTsv = async () => {
    const header = [
      'Cấp',
      'Hạng mục',
      ...orderedPeriods.map(monthColLabel),
      'Tổng',
      'TB/tháng',
      'Biến động kỳ cuối',
    ];
    const lines: string[] = [header.join('\t')];

    const pushRow = (levelLabel: string, name: string, values: number[]) => {
      const sum = values.reduce((a, b) => a + b, 0);
      const avg = values.length > 0 ? (sum / values.length).toFixed(1) : '0';
      const lastDiff =
        values.length >= 2 ? values[values.length - 1] - values[values.length - 2] : '';
      lines.push([levelLabel, name, ...values, sum, avg, lastDiff].join('\t'));
    };

    for (const sec of FE_FLOW_SECTIONS) {
      pushRow('Cha', sec.label, getSectionSeries(sec.key));
      if (expandedSections[sec.key]) {
        for (const cat of FE_REPORT_CATEGORIES.filter((c) => c.section === sec.key)) {
          pushRow('Con', cat.label, getCategorySeries(cat.key));
          if (expandedCategories[cat.key]) {
            const groupsToShow =
              groupFilter === 'ALL'
                ? FE_PROGRAM_GROUPS
                : FE_PROGRAM_GROUPS.filter((g) => g.key === groupFilter);
            for (const g of groupsToShow) {
              pushRow(`Khối`, `${cat.shortLabel} - ${g.label}`, getCatGroupSeries(cat.key, g.key));
            }
          }
        }
      }
    }

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedTsv(true);
      onNotify?.('Đã copy bảng so sánh toàn bộ các tháng (dán thẳng vào Excel / Google Sheets).');
      setTimeout(() => setCopiedTsv(false), 2200);
    } catch {
      onNotify?.('Không thể copy tự động.');
    }
  };

  // Export Multi-Month Excel workbook (3 rich sheets)
  const handleExportMultiMonthExcel = () => {
    const wb = XLSX.utils.book_new();
    const grpTag = groupFilter === 'ALL' ? 'ALL' : groupFilter;

    // Sheet 1: Parent Sections + 13 Child Categories across all months
    const sheet1Rows: Array<Record<string, string | number>> = [];
    const buildExcelRow = (
      type: string,
      parent: string,
      name: string,
      values: number[]
    ) => {
      const sum = values.reduce((a, b) => a + b, 0);
      const row: Record<string, string | number> = {
        'Cấp độ': type,
        'Nhóm cha': parent,
        'Hạng mục': name,
      };
      orderedPeriods.forEach((p, idx) => {
        row[monthColLabel(p)] = values[idx];
      });
      row['Tổng'] = sum;
      row['TB/tháng'] = orderedPeriods.length > 0 ? Number((sum / orderedPeriods.length).toFixed(1)) : 0;
      row['Δ Kỳ cuối'] =
        values.length >= 2 ? values[values.length - 1] - values[values.length - 2] : '';
      return row;
    };

    for (const sec of FE_FLOW_SECTIONS) {
      sheet1Rows.push(buildExcelRow('Hạng mục cha', sec.shortLabel, sec.label, getSectionSeries(sec.key)));
      for (const cat of FE_REPORT_CATEGORIES.filter((c) => c.section === sec.key)) {
        sheet1Rows.push(buildExcelRow('Hạng mục con', sec.shortLabel, cat.label, getCategorySeries(cat.key)));
      }
    }
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sheet1Rows), 'Tong hop Cha & Con');

    // Sheet 2: Full breakdown by Category x Program Group
    const sheet2Rows: Array<Record<string, string | number>> = [];
    const groupsToExport =
      groupFilter === 'ALL'
        ? FE_PROGRAM_GROUPS
        : FE_PROGRAM_GROUPS.filter((g) => g.key === groupFilter);
    for (const sec of FE_FLOW_SECTIONS) {
      for (const cat of FE_REPORT_CATEGORIES.filter((c) => c.section === sec.key)) {
        for (const g of groupsToExport) {
          sheet2Rows.push(
            buildExcelRow(
              `Khối ${g.label}`,
              sec.shortLabel,
              `${cat.label} [${g.label}]`,
              getCatGroupSeries(cat.key, g.key)
            )
          );
        }
      }
    }
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sheet2Rows), 'Chi tiet theo Khoi');

    // Sheet 3: Month-over-Month Change (Δ) for Parents & Children
    const sheet3Rows: Array<Record<string, string | number>> = [];
    const buildDeltaRow = (type: string, name: string, values: number[]) => {
      const row: Record<string, string | number> = { 'Cấp độ': type, 'Hạng mục': name };
      orderedPeriods.forEach((p, idx) => {
        row[monthColLabel(p)] = idx === 0 ? '—' : values[idx] - values[idx - 1];
      });
      return row;
    };
    for (const sec of FE_FLOW_SECTIONS) {
      sheet3Rows.push(buildDeltaRow('Hạng mục cha', sec.label, getSectionSeries(sec.key)));
      for (const cat of FE_REPORT_CATEGORIES.filter((c) => c.section === sec.key)) {
        sheet3Rows.push(buildDeltaRow('Hạng mục con', cat.label, getCategorySeries(cat.key)));
      }
    }
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sheet3Rows), 'Chenh lech MoM');

    const yrTag = yearFilter === 'ALL' ? 'AllYears' : yearFilter;
    XLSX.writeFile(wb, `FE_Report_Matrix_${yrTag}_${grpTag}.xlsx`);
  };

  if (orderedPeriods.length === 0) {
    return (
      <div className="py-12 px-6 text-center text-xs text-ink-muted">
        Không có đợt báo cáo nào trong bộ lọc năm hiện tại.
      </div>
    );
  }

  const visibleGroups =
    groupFilter === 'ALL'
      ? FE_PROGRAM_GROUPS
      : FE_PROGRAM_GROUPS.filter((g) => g.key === groupFilter);

  const avgHeader = orderedPeriods.length > 1 ? 'TB/tháng' : 'TB';

  return (
    <div className="space-y-4 p-4 sm:p-5">
      {/* Executive Snapshot Strip: Latest Month vs Previous Month for the 4 Parent Sections */}
      {latestInsight && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {latestInsight.sectionStats.map(({ sec, cur, diff }) => {
            const tone = diff !== null ? getSemanticDeltaTone(diff, sec.key) : 'flat';
            return (
              <div
                key={sec.key}
                className="px-3.5 py-2.5 rounded-[var(--radius-md)] border border-slate-200/80 bg-white flex flex-col justify-between"
              >
                <div className="flex items-center justify-between gap-2 text-[11px] text-ink-secondary font-medium">
                  <span className="truncate">{sec.shortLabel}</span>
                  <span className="font-mono text-[10.5px] text-ink-muted">
                    {monthColLabel(latestInsight.latestP)}
                  </span>
                </div>
                <div className="mt-1 flex items-baseline justify-between gap-2">
                  <span
                    className="text-xl font-bold font-mono tabular-nums"
                    style={{ color: sec.textColor }}
                  >
                    {cur}
                  </span>
                  {diff !== null ? (
                    <span className={`text-[11px] font-mono tabular-nums font-semibold ${getDeltaTextClass(tone)}`}>
                      {diff === 0 ? '0' : diff > 0 ? `▲+${diff}` : `▼${diff}`}
                    </span>
                  ) : (
                    <span className="text-[10.5px] text-ink-muted">Kỳ đầu</span>
                  )}
                </div>
              </div>
            );
          })}

          <div className="px-3.5 py-2.5 rounded-[var(--radius-md)] border border-slate-200/80 bg-slate-50/70 flex flex-col justify-between">
            <div className="text-[11px] text-ink-secondary font-medium">
              Biến động mạnh nhất
            </div>
            {latestInsight.biggestSwing ? (
              <div className="mt-1">
                <div className="text-xs font-semibold text-ink-primary truncate" title={latestInsight.biggestSwing.label}>
                  {latestInsight.biggestSwing.label}
                </div>
                <div className="flex items-center gap-1.5 text-[11px] font-mono tabular-nums mt-0.5">
                  <span className="text-ink-muted">
                    {latestInsight.biggestSwing.prev} → {latestInsight.biggestSwing.cur}
                  </span>
                  <span
                    className={`font-bold ${getDeltaTextClass(
                      getSemanticDeltaTone(
                        latestInsight.biggestSwing.diff,
                        latestInsight.biggestSwing.section
                      )
                    )}`}
                  >
                    ({latestInsight.biggestSwing.diff > 0 ? `+${latestInsight.biggestSwing.diff}` : latestInsight.biggestSwing.diff})
                  </span>
                </div>
              </div>
            ) : (
              <div className="mt-1 text-[11px] text-ink-muted">
                {orderedPeriods.length < 2 ? 'Cần ≥ 2 tháng để so sánh' : 'Không thay đổi so với tháng trước'}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Smart Controls Toolbar */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2.5 pb-1">
        <div className="flex flex-wrap items-center gap-2">
          {/* Hierarchy expand presets */}
          <div className="inline-flex items-center p-0.5 rounded-[var(--radius-md)] bg-slate-100 border border-slate-200/70">
            <button
              type="button"
              onClick={() => setHierarchyLevel(1)}
              className={`h-7 px-2.5 rounded-[var(--radius-sm)] text-[11px] font-medium transition-colors whitespace-nowrap ${
                onlyParentsCollapsed
                  ? 'bg-white text-indigo-700 shadow-2xs font-semibold'
                  : 'text-ink-secondary hover:text-ink-primary'
              }`}
            >
              Chỉ mục cha (4)
            </button>
            <button
              type="button"
              onClick={() => setHierarchyLevel(2)}
              className={`h-7 px-2.5 rounded-[var(--radius-sm)] text-[11px] font-medium transition-colors whitespace-nowrap ${
                !onlyParentsCollapsed && !allThreeExpanded
                  ? 'bg-white text-indigo-700 shadow-2xs font-semibold'
                  : 'text-ink-secondary hover:text-ink-primary'
              }`}
            >
              Cha + Con (13)
            </button>
            <button
              type="button"
              onClick={() => setHierarchyLevel(3)}
              className={`h-7 px-2.5 rounded-[var(--radius-sm)] text-[11px] font-medium transition-colors whitespace-nowrap ${
                allThreeExpanded
                  ? 'bg-white text-indigo-700 shadow-2xs font-semibold'
                  : 'text-ink-secondary hover:text-ink-primary'
              }`}
            >
              Mở hết (+ khối)
            </button>
          </div>

          {/* Group filter */}
          <select
            value={groupFilter}
            onChange={(e) => setGroupFilter(e.target.value as FeProgramGroup | 'ALL')}
            aria-label="Lọc khối ngành"
            className="h-8 px-2.5 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs text-ink-primary focus:outline-none focus:border-indigo-500"
          >
            <option value="ALL">Tất cả khối (GC / BUS / MCMN / CS)</option>
            {FE_PROGRAM_GROUPS.map((g) => (
              <option key={g.key} value={g.key}>
                Chỉ khối {g.label}
              </option>
            ))}
          </select>

          {/* Year filter (if >1 year) */}
          {years.length > 1 && (
            <select
              value={yearFilter}
              onChange={(e) => setYearFilter(e.target.value)}
              aria-label="Lọc theo năm"
              className="h-8 px-2.5 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs font-mono text-ink-primary focus:outline-none focus:border-indigo-500"
            >
              <option value="ALL">Tất cả năm</option>
              {years.map((y) => (
                <option key={y} value={String(y)}>
                  Năm {y}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Delta Display Mode */}
          <div className="inline-flex items-center p-0.5 rounded-[var(--radius-md)] bg-slate-100 border border-slate-200/70">
            {([
              ['delta', 'Số + Δ'],
              ['percent', 'Số + %'],
              ['count', 'Chỉ số'],
            ] as Array<[DeltaDisplayMode, string]>).map(([mode, lbl]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setDeltaMode(mode)}
                className={`h-7 px-2.5 rounded-[var(--radius-sm)] text-[11px] font-medium transition-colors whitespace-nowrap ${
                  deltaMode === mode
                    ? 'bg-white text-indigo-700 shadow-2xs font-semibold'
                    : 'text-ink-secondary hover:text-ink-primary'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setHeatmapOn((v) => !v)}
            className={`h-8 px-2.5 rounded-[var(--radius-md)] border text-[11px] font-medium inline-flex items-center gap-1 whitespace-nowrap transition-colors ${
              heatmapOn
                ? 'bg-amber-50 border-amber-300 text-amber-800'
                : 'bg-white border-border-hairline text-ink-secondary hover:bg-slate-50'
            }`}
            title="Tô màu đậm dần theo tháng cao nhất của từng dòng"
          >
            <Flame className="w-3.5 h-3.5" />
            <span>Màu nhiệt</span>
          </button>

          <button
            type="button"
            onClick={handleCopyTsv}
            className="h-8 px-2.5 rounded-[var(--radius-md)] border border-border-hairline bg-white hover:bg-slate-50 text-[11px] font-medium text-ink-secondary inline-flex items-center gap-1 whitespace-nowrap"
          >
            {copiedTsv ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedTsv ? 'Đã copy' : 'Copy bảng'}</span>
          </button>

          <button
            type="button"
            onClick={handleExportMultiMonthExcel}
            className="h-8 px-3 rounded-[var(--radius-md)] bg-indigo-700 hover:bg-indigo-800 text-white text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Xuất Excel toàn kỳ</span>
          </button>
        </div>
      </div>

      {/* Main Multi-Month Matrix Table */}
      <div className="border border-slate-200/80 rounded-[var(--radius-lg)] overflow-x-auto bg-white">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-ink-secondary">
              <th className="sticky left-0 z-20 bg-slate-50 px-4 py-2.5 text-left font-semibold min-w-[280px] border-r border-slate-200/80">
                Hạng mục cha / con / khối
              </th>
              {orderedPeriods.map((p) => {
                const isSelected = p.id === selectedPeriodId;
                return (
                  <th
                    key={p.id}
                    className={`px-2.5 py-2 text-center font-mono tabular-nums min-w-[82px] border-r border-slate-100 ${
                      isSelected ? 'bg-indigo-50/90 text-indigo-800' : ''
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectPeriod(p.id)}
                      className="w-full text-center hover:text-indigo-700 transition-colors"
                      title={`Chọn ${getMonthLabel(p.month, p.year)}`}
                    >
                      <div className="text-[11.5px] font-bold">{monthColLabel(p)}</div>
                      {isSelected && (
                        <div className="text-[9.5px] font-sans font-semibold text-indigo-600">
                          Đang xem
                        </div>
                      )}
                    </button>
                  </th>
                );
              })}
              <th className="px-2.5 py-2.5 text-center font-semibold bg-slate-50/90 min-w-[82px] border-l border-slate-200/80">
                Xu hướng
              </th>
              <th className="px-3 py-2.5 text-right font-bold bg-slate-50/90 min-w-[66px]">
                Tổng
              </th>
              <th className="px-3 py-2.5 text-right font-semibold bg-slate-50/90 min-w-[68px]">
                {avgHeader}
              </th>
              <th className="px-3 py-2.5 text-right font-semibold bg-slate-50/90 min-w-[78px]">
                Δ Kỳ cuối
              </th>
            </tr>
          </thead>

          <tbody>
            {FE_FLOW_SECTIONS.map((sec) => {
              const secValues = getSectionSeries(sec.key);
              const secSum = secValues.reduce((a, b) => a + b, 0);
              const secAvg = orderedPeriods.length > 0 ? secSum / orderedPeriods.length : 0;
              const secLastDiff =
                secValues.length >= 2
                  ? secValues[secValues.length - 1] - secValues[secValues.length - 2]
                  : null;
              const secLastTone =
                secLastDiff !== null ? getSemanticDeltaTone(secLastDiff, sec.key) : 'flat';
              const isSecOpen = expandedSections[sec.key];
              const cats = FE_REPORT_CATEGORIES.filter((c) => c.section === sec.key);

              return (
                <React.Fragment key={sec.key}>
                  {/* Level 1: Parent Section Row */}
                  <tr
                    className="border-y"
                    style={{ backgroundColor: sec.softBg, borderColor: sec.borderColor }}
                  >
                    <td
                      className="sticky left-0 z-10 px-3 py-2.5 border-r border-slate-200/70"
                      style={{ backgroundColor: sec.softBg }}
                    >
                      <button
                        type="button"
                        onClick={() => toggleSection(sec.key)}
                        className="w-full text-left flex items-center gap-2 font-bold text-[11.5px]"
                        style={{ color: sec.textColor }}
                      >
                        {isSecOpen ? (
                          <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span className="truncate">{sec.label}</span>
                        <span className="ml-auto text-[10px] font-mono font-normal opacity-80 shrink-0">
                          {cats.length} mục
                        </span>
                      </button>
                    </td>

                    {orderedPeriods.map((p, idx) => {
                      const val = secValues[idx];
                      const prev = idx > 0 ? secValues[idx - 1] : null;
                      const diff = prev !== null ? val - prev : 0;
                      const tone = prev !== null ? getSemanticDeltaTone(diff, sec.key) : 'flat';
                      const deltaText = formatDeltaBadge(val, prev, deltaMode);
                      const isSelected = p.id === selectedPeriodId;
                      return (
                        <td
                          key={p.id}
                          className={`px-2 py-2 text-center font-mono tabular-nums border-r border-slate-200/40 ${
                            isSelected ? 'ring-1 ring-inset ring-indigo-300' : ''
                          }`}
                        >
                          <div className="text-[12.5px] font-bold" style={{ color: sec.textColor }}>
                            {val}
                          </div>
                          {deltaText && (
                            <div className={`text-[10px] font-semibold leading-tight ${getDeltaTextClass(tone)}`}>
                              {deltaText}
                            </div>
                          )}
                        </td>
                      );
                    })}

                    <td className="px-2 py-2 text-center border-l border-slate-200/70">
                      <MiniSparkline values={secValues} color={sec.color} />
                    </td>
                    <td
                      className="px-3 py-2 text-right font-mono tabular-nums font-bold text-[12.5px]"
                      style={{ color: sec.textColor }}
                    >
                      {secSum}
                    </td>
                    <td
                      className="px-3 py-2 text-right font-mono tabular-nums text-[11px] font-medium"
                      style={{ color: sec.textColor }}
                    >
                      {secAvg.toFixed(1)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-[11px] font-bold">
                      {secLastDiff !== null ? (
                        <span className={`inline-flex items-center gap-0.5 ${getDeltaTextClass(secLastTone)}`}>
                          {secLastDiff > 0 ? (
                            <TrendingUp className="w-3 h-3" />
                          ) : secLastDiff < 0 ? (
                            <TrendingDown className="w-3 h-3" />
                          ) : null}
                          {secLastDiff === 0 ? '0' : secLastDiff > 0 ? `+${secLastDiff}` : secLastDiff}
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                  </tr>

                  {/* Level 2: Category Rows */}
                  {isSecOpen &&
                    cats.map((cat) => {
                      const catValues = getCategorySeries(cat.key);
                      const catSum = catValues.reduce((a, b) => a + b, 0);
                      const catMax = Math.max(...catValues, 0);
                      const catAvg = orderedPeriods.length > 0 ? catSum / orderedPeriods.length : 0;
                      const catLastDiff =
                        catValues.length >= 2
                          ? catValues[catValues.length - 1] - catValues[catValues.length - 2]
                          : null;
                      const catLastTone =
                        catLastDiff !== null ? getSemanticDeltaTone(catLastDiff, sec.key) : 'flat';
                      const isCatOpen = Boolean(expandedCategories[cat.key]);

                      return (
                        <React.Fragment key={cat.key}>
                          <tr className="border-b border-slate-100 hover:bg-indigo-50/20 transition-colors">
                            <td className="sticky left-0 z-10 bg-white hover:bg-indigo-50/20 pl-7 pr-3 py-2 border-r border-slate-200/70">
                              <button
                                type="button"
                                onClick={() => toggleCategory(cat.key)}
                                className="w-full text-left flex items-center gap-1.5 text-ink-primary hover:text-indigo-700"
                                title="Bấm để mở rộng/thu gọn 4 khối GC, BUS, MCMN, CS"
                              >
                                {isCatOpen ? (
                                  <ChevronDown className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                                ) : (
                                  <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                )}
                                <span className="font-medium leading-snug">{cat.label}</span>
                              </button>
                            </td>

                            {orderedPeriods.map((p, idx) => {
                              const val = catValues[idx];
                              const prev = idx > 0 ? catValues[idx - 1] : null;
                              const diff = prev !== null ? val - prev : 0;
                              const tone = prev !== null ? getSemanticDeltaTone(diff, sec.key) : 'flat';
                              const deltaText = formatDeltaBadge(val, prev, deltaMode);
                              const heatBg = getHeatmapBackground(val, catMax, heatmapOn, sec.key);
                              const isSelected = p.id === selectedPeriodId;
                              return (
                                <td
                                  key={p.id}
                                  className={`p-0 border-r border-slate-100 ${
                                    isSelected ? 'ring-1 ring-inset ring-indigo-200' : ''
                                  }`}
                                  style={heatBg ? { backgroundColor: heatBg } : undefined}
                                >
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onSelectPeriod(p.id);
                                      onOpenCell(
                                        p.id,
                                        cat.key,
                                        groupFilter === 'ALL' ? null : groupFilter
                                      );
                                    }}
                                    className="w-full h-full px-2 py-2 text-center font-mono tabular-nums hover:bg-indigo-100/40 transition-colors"
                                    title={`${cat.shortLabel} · ${getMonthLabel(p.month, p.year)}: ${val} SV (chạm để xem / thêm)`}
                                  >
                                    <div
                                      className={`text-[12px] ${
                                        val > 0 ? 'font-bold text-ink-primary' : 'text-slate-300'
                                      }`}
                                    >
                                      {val}
                                    </div>
                                    {deltaText && (val > 0 || (prev !== null && prev > 0)) && (
                                      <div className={`text-[9.5px] font-semibold leading-tight ${getDeltaTextClass(tone)}`}>
                                        {deltaText}
                                      </div>
                                    )}
                                  </button>
                                </td>
                              );
                            })}

                            <td className="px-2 py-1.5 text-center border-l border-slate-200/70 bg-slate-50/40">
                              <MiniSparkline values={catValues} color={sec.color} />
                            </td>
                            <td className="px-3 py-2 text-right font-mono tabular-nums font-bold text-ink-primary bg-slate-50/40">
                              {catSum}
                            </td>
                            <td className="px-3 py-2 text-right font-mono tabular-nums text-[11px] text-ink-muted bg-slate-50/40">
                              {catAvg.toFixed(1)}
                            </td>
                            <td className="px-3 py-2 text-right font-mono tabular-nums text-[11px] font-semibold bg-slate-50/40">
                              {catLastDiff !== null ? (
                                <span className={getDeltaTextClass(catLastTone)}>
                                  {catLastDiff === 0
                                    ? '0'
                                    : catLastDiff > 0
                                    ? `▲+${catLastDiff}`
                                    : `▼${catLastDiff}`}
                                </span>
                              ) : (
                                <span className="text-slate-300">—</span>
                              )}
                            </td>
                          </tr>

                          {/* Level 3: Program Group Sub-rows (GC / BUS / MCMN / CS) */}
                          {isCatOpen &&
                            visibleGroups.map((g) => {
                              const grpValues = getCatGroupSeries(cat.key, g.key);
                              const grpSum = grpValues.reduce((a, b) => a + b, 0);
                              const grpMax = Math.max(...grpValues, 0);
                              const grpAvg =
                                orderedPeriods.length > 0 ? grpSum / orderedPeriods.length : 0;
                              const grpLastDiff =
                                grpValues.length >= 2
                                  ? grpValues[grpValues.length - 1] - grpValues[grpValues.length - 2]
                                  : null;
                              const grpLastTone =
                                grpLastDiff !== null
                                  ? getSemanticDeltaTone(grpLastDiff, sec.key)
                                  : 'flat';

                              return (
                                <tr
                                  key={`${cat.key}::${g.key}`}
                                  className="border-b border-slate-100/80 bg-slate-50/35 hover:bg-indigo-50/20"
                                >
                                  <td className="sticky left-0 z-10 bg-slate-50/90 pl-12 pr-3 py-1.5 border-r border-slate-200/70">
                                    <span className="inline-flex items-center gap-1.5 text-[11px]">
                                      <span
                                        className="font-mono font-bold"
                                        style={{ color: g.textColor }}
                                      >
                                        {g.label}
                                      </span>
                                      <span className="text-ink-muted truncate">
                                        {FE_SECTION_MAP[sec.key].shortLabel} · {cat.shortLabel}
                                      </span>
                                    </span>
                                  </td>

                                  {orderedPeriods.map((p, idx) => {
                                    const val = grpValues[idx];
                                    const prev = idx > 0 ? grpValues[idx - 1] : null;
                                    const diff = prev !== null ? val - prev : 0;
                                    const tone =
                                      prev !== null ? getSemanticDeltaTone(diff, sec.key) : 'flat';
                                    const deltaText = formatDeltaBadge(val, prev, deltaMode);
                                    const heatBg = getHeatmapBackground(
                                      val,
                                      grpMax,
                                      heatmapOn,
                                      sec.key
                                    );
                                    return (
                                      <td
                                        key={p.id}
                                        className="p-0 border-r border-slate-100"
                                        style={heatBg ? { backgroundColor: heatBg } : undefined}
                                      >
                                        <button
                                          type="button"
                                          onClick={() => {
                                            onSelectPeriod(p.id);
                                            onOpenCell(p.id, cat.key, g.key);
                                          }}
                                          className="w-full h-full px-2 py-1.5 text-center font-mono tabular-nums hover:bg-indigo-100/40"
                                          title={`${cat.shortLabel} · ${g.label} · ${getMonthLabel(p.month, p.year)}: ${val} SV`}
                                        >
                                          <div
                                            className={`text-[11px] ${
                                              val > 0 ? 'font-semibold text-ink-primary' : 'text-slate-300'
                                            }`}
                                          >
                                            {val}
                                          </div>
                                          {deltaText && (val > 0 || (prev !== null && prev > 0)) && (
                                            <div className={`text-[9px] leading-tight ${getDeltaTextClass(tone)}`}>
                                              {deltaText}
                                            </div>
                                          )}
                                        </button>
                                      </td>
                                    );
                                  })}

                                  <td className="px-2 py-1 text-center border-l border-slate-200/70">
                                    <MiniSparkline values={grpValues} color={g.color} />
                                  </td>
                                  <td
                                    className="px-3 py-1.5 text-right font-mono tabular-nums text-[11px] font-semibold"
                                    style={{ color: g.textColor }}
                                  >
                                    {grpSum}
                                  </td>
                                  <td className="px-3 py-1.5 text-right font-mono tabular-nums text-[10.5px] text-ink-muted">
                                    {grpAvg.toFixed(1)}
                                  </td>
                                  <td className="px-3 py-1.5 text-right font-mono tabular-nums text-[10.5px] font-medium">
                                    {grpLastDiff !== null ? (
                                      <span className={getDeltaTextClass(grpLastTone)}>
                                        {grpLastDiff === 0
                                          ? '0'
                                          : grpLastDiff > 0
                                          ? `+${grpLastDiff}`
                                          : grpLastDiff}
                                      </span>
                                    ) : (
                                      <span className="text-slate-300">—</span>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                        </React.Fragment>
                      );
                    })}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Subtle reading guide */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-muted pt-0.5">
        <span>
          Bấm tên hạng mục cha/con để mở rộng tới cấp khối (GC / BUS / MCMN / CS) · Bấm trực tiếp vào ô số liệu để xem hoặc thêm sinh viên của tháng đó.
        </span>
        <span className="inline-flex items-center gap-3">
          <span className="text-emerald-700 font-medium">Xanh lá: biến động tích cực</span>
          <span className="text-rose-700 font-medium">Đỏ: cần chú ý (giảm đầu vào / tăng rời đi)</span>
          <span className="text-indigo-700 font-medium">Tím: biến động học vụ</span>
        </span>
      </div>
    </div>
  );
};
