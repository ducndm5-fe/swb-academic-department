import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Check, Search, X } from 'lucide-react';
import {
  STATUS_GROUPS,
  StatusGroupKey,
  StackedBreakdownItem,
  formatPct,
} from './statsAnalytics';

// ============================================================
// 1. Multi-Select Power BI Slicer Dropdown
// ============================================================
export interface SlicerOption {
  value: string;
  label: string;
  count: number;
  swatchColor?: string;
}

interface MultiSelectSlicerProps {
  label: string;
  selected: string[];
  options: SlicerOption[];
  onChange: (next: string[]) => void;
  placeholder?: string;
}

export const MultiSelectSlicer: React.FC<MultiSelectSlicerProps> = ({
  label,
  selected,
  options,
  onChange,
  placeholder = 'Tất cả',
}) => {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const filteredOpts = q.trim()
    ? options.filter((o) => o.label.toLowerCase().includes(q.trim().toLowerCase()))
    : options;

  const toggleVal = (val: string) => {
    if (selected.includes(val)) {
      onChange(selected.filter((v) => v !== val));
    } else {
      onChange([...selected, val]);
    }
  };

  const active = selected.length > 0;
  const summaryText =
    selected.length === 0
      ? placeholder
      : selected.length === 1
      ? options.find((o) => o.value === selected[0])?.label || selected[0]
      : `${selected.length} đã chọn`;

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((p) => !p)}
        className={`h-9 px-3 rounded-[var(--radius-md)] border text-left flex items-center gap-2 text-xs transition-all duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/30 ${
          active
            ? 'bg-blue-50 border-blue-200 text-blue-700 font-semibold shadow-2xs'
            : 'bg-surface border-border-hairline text-ink-secondary hover:border-slate-300 hover:bg-slate-50/70 hover:text-ink-primary font-medium'
        }`}
      >
        <span className={active ? 'text-blue-500 font-medium' : 'text-ink-muted font-normal'}>
          {label}:
        </span>
        <span className="max-w-[130px] truncate">{summaryText}</span>
        {active ? (
          <span
            role="button"
            tabIndex={0}
            aria-label={`Xóa lọc ${label}`}
            onClick={(e) => {
              e.stopPropagation();
              onChange([]);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.stopPropagation();
                onChange([]);
              }
            }}
            className="ml-0.5 p-0.5 rounded hover:bg-blue-100 text-blue-700"
          >
            <X className="w-3 h-3" />
          </span>
        ) : (
          <ChevronDown className="w-3.5 h-3.5 text-ink-muted shrink-0" />
        )}
      </button>

      {open && (
        <div className="absolute left-0 top-[calc(100%+6px)] z-50 w-[268px] bg-surface border border-border-hairline rounded-[var(--radius-lg)] shadow-(--shadow-overlay) p-2.5 animate-fadeIn">
          <div className="flex items-center justify-between px-1.5 pb-1.5 mb-1.5 border-b border-border-hairline">
            <span className="text-[11px] font-semibold text-ink-primary truncate">{label}</span>
            {selected.length > 0 && (
              <button
                type="button"
                onClick={() => onChange([])}
                className="text-[11px] font-medium text-rose-600 hover:underline whitespace-nowrap shrink-0"
              >
                Bỏ chọn ({selected.length})
              </button>
            )}
          </div>
          {options.length > 7 && (
            <div className="relative mb-2">
              <Search className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Tìm nhanh..."
                className="w-full h-8 pl-8 pr-2 text-xs bg-slate-50 border border-border-hairline rounded-[var(--radius-sm)] text-ink-primary placeholder:text-ink-muted focus:outline-none focus:bg-white focus:border-blue-400"
              />
            </div>
          )}
          <div className="max-h-[240px] overflow-y-auto space-y-0.5 pr-0.5">
            {filteredOpts.length === 0 ? (
              <div className="py-4 text-center text-xs text-ink-muted">Không có giá trị phù hợp</div>
            ) : (
              filteredOpts.map((opt) => {
                const isSelected = selected.includes(opt.value);
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => toggleVal(opt.value)}
                    className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-[var(--radius-sm)] text-xs text-left transition-colors ${
                      isSelected
                        ? 'bg-blue-50 text-blue-800 font-semibold'
                        : 'text-ink-secondary hover:bg-slate-50 hover:text-ink-primary'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-3.5 h-3.5 rounded-[4px] border flex items-center justify-center shrink-0 transition-colors ${
                          isSelected
                            ? 'bg-blue-600 border-blue-600 text-white'
                            : 'border-slate-300 bg-surface'
                        }`}
                      >
                        {isSelected && <Check className="w-2.5 h-2.5" strokeWidth={3} />}
                      </span>
                      {opt.swatchColor && (
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: opt.swatchColor }}
                        />
                      )}
                      <span className="truncate" title={opt.label}>
                        {opt.label}
                      </span>
                    </span>
                    <span className="font-mono tabular-nums text-[11px] text-ink-muted shrink-0">
                      {opt.count.toLocaleString()}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================
// 2. Interactive SVG Donut Chart (Friendly separated rings + micro-bars)
// ============================================================
export interface DonutSegment {
  key: string;
  label: string;
  count: number;
  color: string;
}

interface InteractiveDonutChartProps {
  segments: DonutSegment[];
  total: number;
  selectedKeys: string[];
  onToggleKey: (key: string) => void;
  centerLabel?: string;
}

export const InteractiveDonutChart: React.FC<InteractiveDonutChartProps> = ({
  segments,
  total,
  selectedKeys,
  onToggleKey,
  centerLabel = 'Sinh viên',
}) => {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const size = 204;
  const strokeWidth = 26;
  const radius = (size - strokeWidth - 8) / 2;
  const circumference = 2 * Math.PI * radius;

  const nonZero = segments.filter((s) => s.count > 0);
  const hoveredSeg = hoveredKey ? nonZero.find((s) => s.key === hoveredKey) : null;
  const gapPx = nonZero.length > 1 ? 2.5 : 0;

  let cumulativeOffset = 0;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-6 w-full">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          className="-rotate-90"
          role="img"
          aria-label="Biểu đồ phân bổ trạng thái sinh viên"
        >
          {/* Soft ambient track ring */}
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="#f1f5f9"
            strokeWidth={strokeWidth}
          />
          {nonZero.map((seg) => {
            const frac = total > 0 ? seg.count / total : 0;
            const segArc = frac * circumference;
            const dashLen = Math.max(segArc - gapPx, 1.5);
            const dashOffset = -(cumulativeOffset + gapPx / 2);
            cumulativeOffset += segArc;

            const isSelected = selectedKeys.length === 0 || selectedKeys.includes(seg.key);
            const isHovered = hoveredKey === seg.key;

            return (
              <circle
                key={seg.key}
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke={seg.color}
                strokeWidth={isHovered ? strokeWidth + 6 : strokeWidth}
                strokeDasharray={`${dashLen} ${circumference}`}
                strokeDashoffset={dashOffset}
                className="cursor-pointer transition-all duration-200"
                style={{
                  opacity: hoveredKey ? (isHovered ? 1 : 0.32) : isSelected ? 1 : 0.25,
                }}
                onMouseEnter={() => setHoveredKey(seg.key)}
                onMouseLeave={() => setHoveredKey(null)}
                onClick={() => onToggleKey(seg.key)}
              >
                <title>
                  {seg.label}: {seg.count.toLocaleString()} SV ({formatPct(seg.count, total)})
                </title>
              </circle>
            );
          })}
        </svg>

        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center px-5">
          <span
            className="text-[28px] font-bold tracking-tight font-mono tabular-nums leading-none transition-colors duration-150"
            style={{ color: hoveredSeg ? hoveredSeg.color : '#0f172a' }}
          >
            {(hoveredSeg ? hoveredSeg.count : total).toLocaleString()}
          </span>
          <span className="text-[11px] font-medium text-ink-muted mt-1.5 max-w-[116px] truncate">
            {hoveredSeg ? hoveredSeg.label : centerLabel}
          </span>
          {hoveredSeg && (
            <span className="text-[11px] font-mono tabular-nums font-semibold text-ink-secondary mt-0.5">
              {formatPct(hoveredSeg.count, total)}
            </span>
          )}
        </div>
      </div>

      {/* Interactive Legend with mini proportional bars */}
      <div className="flex-1 w-full min-w-0 max-h-[252px] overflow-y-auto space-y-1.5 pr-1">
        {nonZero.length === 0 ? (
          <div className="py-6 text-center text-xs text-ink-muted">Không có dữ liệu</div>
        ) : (
          nonZero.map((seg) => {
            const isSelected = selectedKeys.includes(seg.key);
            const dimmed = selectedKeys.length > 0 && !isSelected;
            const pct = total > 0 ? (seg.count / total) * 100 : 0;
            return (
              <button
                key={seg.key}
                type="button"
                onMouseEnter={() => setHoveredKey(seg.key)}
                onMouseLeave={() => setHoveredKey(null)}
                onClick={() => onToggleKey(seg.key)}
                className={`w-full px-2.5 py-2 text-left rounded-[var(--radius-md)] border transition-all duration-150 ${
                  isSelected
                    ? 'bg-blue-50/70 border-blue-200 shadow-2xs'
                    : 'bg-transparent border-transparent hover:bg-slate-50'
                } ${dimmed ? 'opacity-40' : ''}`}
              >
                <div className="flex items-center justify-between gap-2.5 mb-1">
                  <span className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: seg.color }}
                    />
                    <span className="text-xs font-medium text-ink-primary truncate" title={seg.label}>
                      {seg.label}
                    </span>
                  </span>
                  <span className="flex items-center gap-2 shrink-0 font-mono tabular-nums text-xs">
                    <span className="font-semibold text-ink-primary">
                      {seg.count.toLocaleString()}
                    </span>
                    <span className="text-[11px] text-ink-muted w-[44px] text-right">
                      {pct.toFixed(1)}%
                    </span>
                  </span>
                </div>
                <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-200"
                    style={{
                      width: `${Math.max(pct, 1.5)}%`,
                      backgroundColor: seg.color,
                    }}
                  />
                </div>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
};

// ============================================================
// 3. Intake Course Stacked Vertical Column Chart
// ============================================================
interface IntakeTrendChartProps {
  items: StackedBreakdownItem[];
  selectedKeys: string[];
  onToggleKey: (key: string) => void;
  mode: 'stacked' | 'percent' | 'total';
  selectedStatusGroups: StatusGroupKey[];
  onToggleStatusGroup: (g: StatusGroupKey) => void;
}

export const IntakeTrendChart: React.FC<IntakeTrendChartProps> = ({
  items,
  selectedKeys,
  onToggleKey,
  mode,
  selectedStatusGroups,
  onToggleStatusGroup,
}) => {
  const [hovered, setHovered] = useState<{ item: StackedBreakdownItem; index: number } | null>(
    null
  );

  if (items.length === 0) {
    return (
      <div className="h-[260px] flex items-center justify-center text-xs text-ink-muted">
        Không có dữ liệu Intake course cho bộ lọc hiện tại.
      </div>
    );
  }

  const maxTotal = Math.max(...items.map((i) => i.total), 1);
  const yTicks =
    mode === 'percent'
      ? [100, 75, 50, 25, 0]
      : [
          maxTotal,
          Math.round(maxTotal * 0.75),
          Math.round(maxTotal * 0.5),
          Math.round(maxTotal * 0.25),
          0,
        ];

  return (
    <div className="space-y-3.5">
      {/* Friendly interactive legend */}
      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
        {STATUS_GROUPS.map((g) => {
          const isSelected = selectedStatusGroups.includes(g.key);
          const dimmed = selectedStatusGroups.length > 0 && !isSelected;
          return (
            <button
              key={g.key}
              type="button"
              onClick={() => onToggleStatusGroup(g.key)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border transition-all duration-150 ${
                dimmed ? 'opacity-40' : ''
              } ${
                isSelected
                  ? 'font-semibold shadow-2xs'
                  : 'border-transparent hover:bg-slate-50 text-ink-secondary'
              }`}
              style={
                isSelected
                  ? {
                      backgroundColor: g.softBg,
                      borderColor: g.borderColor,
                      color: g.textColor,
                    }
                  : undefined
              }
            >
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: g.color }}
              />
              <span>{g.shortLabel}</span>
            </button>
          );
        })}
      </div>

      {/* Chart Area */}
      <div className="relative overflow-x-auto pb-1.5">
        <div className="min-w-[560px] flex">
          {/* Y-axis labels */}
          <div className="w-10 pr-2 flex flex-col justify-between h-[238px] text-right font-mono tabular-nums text-[10px] text-ink-muted shrink-0">
            {yTicks.map((t, i) => (
              <span key={`${t}-${i}`}>{mode === 'percent' ? `${t}%` : t.toLocaleString()}</span>
            ))}
          </div>

          {/* Grid + Bars */}
          <div className="relative flex-1 h-[238px]">
            {/* Horizontal grid lines */}
            <div className="absolute inset-0 flex flex-col justify-between pointer-events-none">
              {yTicks.map((_, idx) => (
                <div
                  key={idx}
                  className={`w-full border-t ${
                    idx === yTicks.length - 1
                      ? 'border-slate-200'
                      : 'border-dashed border-slate-200/75'
                  }`}
                />
              ))}
            </div>

            {/* Columns */}
            <div className="relative z-10 h-full flex items-end justify-around gap-1.5 px-1.5">
              {items.map((item, idx) => {
                const heightPct =
                  mode === 'percent' ? 100 : (item.total / maxTotal) * 100;
                const isSelected =
                  selectedKeys.length === 0 || selectedKeys.includes(item.key);
                const isHovered = hovered?.item.key === item.key;

                return (
                  <button
                    key={item.key}
                    type="button"
                    onMouseEnter={() => setHovered({ item, index: idx })}
                    onMouseLeave={() => setHovered(null)}
                    onClick={() => onToggleKey(item.key)}
                    className={`group relative flex-1 min-w-[26px] max-w-[62px] h-full flex flex-col justify-end items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/30 rounded-t-md transition-opacity duration-150 ${
                      !isSelected ? 'opacity-28' : ''
                    }`}
                  >
                    {/* Value label above bar */}
                    <span
                      className={`text-[10px] font-mono tabular-nums mb-1 leading-none transition-colors ${
                        isHovered ? 'font-bold text-blue-700' : 'font-semibold text-ink-secondary'
                      }`}
                    >
                      {item.total.toLocaleString()}
                    </span>

                    {/* Rounded Bar Body */}
                    <div
                      className={`w-full max-w-[42px] flex flex-col-reverse overflow-hidden rounded-t-[7px] transition-all duration-200 ${
                        isHovered ? 'ring-2 ring-blue-400/70 ring-offset-2 brightness-105' : ''
                      }`}
                      style={{
                        height: `${Math.max(heightPct, 3)}%`,
                        gap: mode === 'total' ? '0px' : '1.5px',
                        backgroundColor: mode === 'total' ? undefined : '#ffffff',
                      }}
                    >
                      {mode === 'total' ? (
                        <div
                          className="w-full h-full rounded-t-[7px]"
                          style={{
                            background: 'linear-gradient(180deg, #3B82F6 0%, #1D4ED8 100%)',
                          }}
                        />
                      ) : (
                        STATUS_GROUPS.map((g) => {
                          const cnt = item.countsByStatus[g.key];
                          if (!cnt) return null;
                          const segPct = (cnt / item.total) * 100;
                          return (
                            <div
                              key={g.key}
                              style={{
                                height: `${segPct}%`,
                                backgroundColor: g.color,
                              }}
                              className="w-full transition-all duration-150"
                            />
                          );
                        })
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Friendly Soft-Surface Floating Tooltip */}
            {hovered && (
              <div
                className="pointer-events-none absolute top-1 z-30 w-[232px] bg-white/97 backdrop-blur-xs border border-slate-200/90 text-ink-primary rounded-[var(--radius-lg)] shadow-(--shadow-overlay) p-3.5 text-xs animate-fadeIn"
                style={{
                  left:
                    hovered.index > items.length / 2
                      ? `calc(${((hovered.index + 0.5) / items.length) * 100}% - 242px)`
                      : `calc(${((hovered.index + 0.5) / items.length) * 100}% + 12px)`,
                }}
              >
                <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100">
                  <span className="font-bold text-ink-primary">{hovered.item.label}</span>
                  <span className="font-mono tabular-nums font-bold text-blue-700">
                    {hovered.item.total.toLocaleString()} SV
                  </span>
                </div>
                <div className="space-y-1.5">
                  {STATUS_GROUPS.map((g) => {
                    const cnt = hovered.item.countsByStatus[g.key];
                    if (!cnt) return null;
                    const pct = (cnt / hovered.item.total) * 100;
                    return (
                      <div key={g.key} className="space-y-0.5">
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="flex items-center gap-1.5 text-ink-secondary truncate">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: g.color }}
                            />
                            {g.shortLabel}
                          </span>
                          <span className="font-mono tabular-nums text-ink-primary font-semibold shrink-0">
                            {cnt.toLocaleString()} ({pct.toFixed(1)}%)
                          </span>
                        </div>
                        <div className="h-1 w-full bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className="h-full rounded-full"
                            style={{ width: `${pct}%`, backgroundColor: g.color }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* X-axis labels */}
        <div className="min-w-[560px] flex mt-2">
          <div className="w-10 shrink-0" />
          <div className="flex-1 flex justify-around gap-1.5 px-1.5">
            {items.map((item) => {
              const isSelected = selectedKeys.includes(item.key);
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => onToggleKey(item.key)}
                  className={`flex-1 min-w-[26px] max-w-[62px] text-center text-[10px] font-mono truncate transition-colors ${
                    isSelected
                      ? 'font-bold text-blue-700 underline underline-offset-2'
                      : 'text-ink-muted hover:text-ink-primary'
                  }`}
                  title={item.label}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

// ============================================================
// 4. Stacked Horizontal Bar Chart (Major / Program / Scholarship)
// ============================================================
interface StackedHorizontalBarsProps {
  items: StackedBreakdownItem[];
  grandTotal: number;
  selectedKeys: string[];
  onToggleKey: (key: string) => void;
  maxVisible?: number;
  metricMode?: 'count' | 'activePct' | 'dropoutPct';
}

export const StackedHorizontalBars: React.FC<StackedHorizontalBarsProps> = ({
  items,
  grandTotal,
  selectedKeys,
  onToggleKey,
  maxVisible = 14,
  metricMode = 'count',
}) => {
  const [showAll, setShowAll] = useState(false);

  if (items.length === 0) {
    return (
      <div className="py-10 text-center text-xs text-ink-muted">
        Không có dữ liệu phù hợp bộ lọc.
      </div>
    );
  }

  const visibleItems = showAll ? items : items.slice(0, maxVisible);
  const maxVal =
    metricMode === 'count'
      ? Math.max(...visibleItems.map((i) => i.total), 1)
      : 100;

  return (
    <div className="space-y-1.5">
      {visibleItems.map((item) => {
        const isSelected = selectedKeys.includes(item.key);
        const dimmed = selectedKeys.length > 0 && !isSelected;

        const barWidthPct =
          metricMode === 'count'
            ? (item.total / maxVal) * 100
            : metricMode === 'activePct'
            ? item.activePct
            : item.dropoutPct;

        return (
          <button
            key={item.key}
            type="button"
            onClick={() => onToggleKey(item.key)}
            title={`${item.label}: ${item.total} SV (${formatPct(item.total, grandTotal)}) · Đang học ${item.countsByStatus.active} · Tốt nghiệp ${item.countsByStatus.graduated} · Defer/Chờ ${item.countsByStatus.defer_waiting} · DO/Chuyển ${item.countsByStatus.dropout_transfer}`}
            className={`w-full text-left px-3 py-2 rounded-[var(--radius-md)] border transition-all duration-150 ${
              isSelected
                ? 'bg-blue-50/75 border-blue-200 shadow-2xs'
                : 'bg-transparent border-transparent hover:bg-slate-50/90'
            } ${dimmed ? 'opacity-38' : ''}`}
          >
            <div className="flex items-center justify-between gap-3 mb-1.5">
              <span
                className={`text-xs truncate ${
                  isSelected ? 'font-semibold text-blue-800' : 'font-medium text-ink-primary'
                }`}
              >
                {item.shortLabel || item.label}
              </span>
              <span className="flex items-center gap-2 shrink-0 font-mono tabular-nums text-[11px]">
                <span className="font-bold text-ink-primary">
                  {metricMode === 'count'
                    ? item.total.toLocaleString()
                    : metricMode === 'activePct'
                    ? `${item.activePct.toFixed(1)}%`
                    : `${item.dropoutPct.toFixed(1)}%`}
                </span>
                <span className="text-ink-muted w-[46px] text-right">
                  {metricMode === 'count'
                    ? formatPct(item.total, grandTotal)
                    : `${item.total} SV`}
                </span>
              </span>
            </div>

            <div className="w-full h-3 rounded-full bg-slate-100 overflow-hidden p-[1px]">
              {metricMode === 'count' ? (
                <div
                  className="h-full flex overflow-hidden rounded-full transition-all duration-300"
                  style={{
                    width: `${Math.max(barWidthPct, item.total > 0 ? 2 : 0)}%`,
                    gap: '1.5px',
                  }}
                >
                  {STATUS_GROUPS.map((g) => {
                    const cnt = item.countsByStatus[g.key];
                    if (!cnt) return null;
                    return (
                      <div
                        key={g.key}
                        style={{
                          width: `${(cnt / item.total) * 100}%`,
                          backgroundColor: g.color,
                        }}
                        className="h-full first:rounded-l-full last:rounded-r-full"
                      />
                    );
                  })}
                </div>
              ) : (
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${Math.max(barWidthPct, barWidthPct > 0 ? 2 : 0)}%`,
                    background:
                      metricMode === 'activePct'
                        ? 'linear-gradient(90deg, #60A5FA 0%, #2563EB 100%)'
                        : 'linear-gradient(90deg, #FB7185 0%, #F43F5E 100%)',
                  }}
                />
              )}
            </div>
          </button>
        );
      })}

      {items.length > maxVisible && (
        <div className="pt-1.5 text-center">
          <button
            type="button"
            onClick={() => setShowAll((p) => !p)}
            className="text-xs font-medium text-blue-700 hover:text-blue-800 hover:underline px-3 py-1 rounded-full hover:bg-blue-50 transition-colors"
          >
            {showAll
              ? 'Thu gọn danh sách'
              : `Xem tất cả ${items.length} mục (+${items.length - maxVisible})`}
          </button>
        </div>
      )}
    </div>
  );
};
