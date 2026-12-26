import React, { useMemo, useState } from 'react';
import { Globe2, MapPin } from 'lucide-react';
import {
  VN_EAST_SEA_LABEL,
  VN_HOANG_SA,
  VN_MAP_VIEWBOX,
  VN_PHU_QUOC,
  VN_PROVINCES,
  VN_TRUONG_SA,
  VnProvinceShape,
} from './vietnamMapData';
import { GroupOutcomeStats } from './highSchoolAnalytics';
import { formatPct } from '../statistics/statsAnalytics';

export type VnMapMetric = 'students' | 'schools' | 'retention';

interface VietnamProvinceMapProps {
  provinceStats: GroupOutcomeStats[];
  selectedProvinces: string[];
  totalCoveredStudents: number;
  onToggleProvinces: (rawLabels: string[]) => void;
}

interface AggregatedProvinceStat {
  id: string;
  shape: VnProvinceShape;
  rawLabels: string[];
  total: number;
  distinctSchools: number;
  activeCount: number;
  gradCount: number;
  deferCount: number;
  dropoutCount: number;
  scholarshipCount: number;
  retentionPct: number;
  dropoutPct: number;
  scholarshipPct: number;
}

/** Normalize raw Excel province strings to match our 63 official province IDs */
function normalizeText(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/^(tp\.?|thanh pho|tinh|t\.?)\s+/i, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const PROVINCE_ID_SET = new Set(VN_PROVINCES.map((p) => p.id));

const ALIAS_TO_ID: Record<string, string> = {
  // Common abbreviations & variations
  hcm: 'tp_ho_chi_minh',
  tphcm: 'tp_ho_chi_minh',
  'tp hcm': 'tp_ho_chi_minh',
  'ho chi minh': 'tp_ho_chi_minh',
  'ho chi minh city': 'tp_ho_chi_minh',
  'sai gon': 'tp_ho_chi_minh',
  saigon: 'tp_ho_chi_minh',
  'ha noi': 'ha_noi',
  hanoi: 'ha_noi',
  'ha noi city': 'ha_noi',
  hn: 'ha_noi',
  'ha tay': 'ha_noi', // Merged into Hà Nội (2008)
  'da nang': 'da_nang',
  danang: 'da_nang',
  'da nang city': 'da_nang',
  dn: 'da_nang',
  'hai phong': 'hai_phong',
  haiphong: 'hai_phong',
  'hai phong city': 'hai_phong',
  hp: 'hai_phong',
  'can tho': 'can_tho',
  cantho: 'can_tho',
  'can tho city': 'can_tho',
  'thua thien hue': 'thua_thien_hue',
  hue: 'thua_thien_hue',
  tth: 'thua_thien_hue',
  'tt hue': 'thua_thien_hue',
  'ba ria vung tau': 'ba_ria_vung_tau',
  brvt: 'ba_ria_vung_tau',
  'br vt': 'ba_ria_vung_tau',
  'vung tau': 'ba_ria_vung_tau',
  'dak lak': 'dak_lak',
  'dac lac': 'dak_lak',
  'dak lac': 'dak_lak',
  'dac lak': 'dak_lak',
  'dak nong': 'dak_nong',
  'dac nong': 'dak_nong',
  'phu quoc': 'kien_giang',
  'hoang sa': 'da_nang',
  'truong sa': 'khanh_hoa',
  'quang nam': 'quang_nam',
  'q nam': 'quang_nam',
  'quang ngai': 'quang_ngai',
  'q ngai': 'quang_ngai',
  'binh dinh': 'binh_dinh',
  'phu yen': 'phu_yen',
  'khanh hoa': 'khanh_hoa',
  'nha trang': 'khanh_hoa',
  'da lat': 'lam_dong',
  dalat: 'lam_dong',
  'buon ma thuot': 'dak_lak',
  bmt: 'dak_lak',
  pleiku: 'gia_lai',
  'quy nhon': 'binh_dinh',
};

const NAME_NORM_TO_ID = new Map<string, string>();
for (const p of VN_PROVINCES) {
  NAME_NORM_TO_ID.set(normalizeText(p.name), p.id);
}

export function resolveProvinceId(raw: string): string | null {
  const norm = normalizeText(raw);
  if (!norm) return null;
  if (ALIAS_TO_ID[norm]) return ALIAS_TO_ID[norm];
  const exact = NAME_NORM_TO_ID.get(norm);
  if (exact) return exact;
  // Remove leading/trailing common prefixes again (e.g. "TP. Hồ Chí Minh" -> "ho chi minh")
  const stripped = norm.replace(/^(tp|tinh|thanh pho)\s+/, '');
  if (ALIAS_TO_ID[stripped]) return ALIAS_TO_ID[stripped];
  if (NAME_NORM_TO_ID.has(stripped)) return NAME_NORM_TO_ID.get(stripped)!;
  const slug = stripped.replace(/\s+/g, '_');
  if (PROVINCE_ID_SET.has(slug)) return slug;
  // Fallback substring match for longer strings (avoiding overseas countries)
  if (norm.includes('viet nam') || norm.length <= 28) {
    for (const [key, id] of NAME_NORM_TO_ID.entries()) {
      if (key.length >= 5 && norm.includes(key)) return id;
    }
  }
  return null;
}

const TEAL_STEPS = ['#94A3B8', '#5EEAD4', '#14B8A6', '#0D9488', '#0F766E', '#115E59'] as const;
const EMERALD_STEPS = ['#94A3B8', '#6EE7B7', '#34D399', '#10B981', '#059669', '#047857'] as const;

function getFillColor(value: number, maxVal: number, metric: VnMapMetric): string {
  if (value <= 0 || maxVal <= 0) return TEAL_STEPS[0];
  if (metric === 'retention') {
    if (value >= 90) return EMERALD_STEPS[5];
    if (value >= 80) return EMERALD_STEPS[4];
    if (value >= 70) return EMERALD_STEPS[3];
    if (value >= 55) return EMERALD_STEPS[2];
    return EMERALD_STEPS[1];
  }
  // Power curve so smaller provinces stay visibly distinct even with a dominant hub like Đà Nẵng
  const ratio = Math.pow(value / maxVal, 0.42);
  if (ratio >= 0.82) return TEAL_STEPS[5];
  if (ratio >= 0.62) return TEAL_STEPS[4];
  if (ratio >= 0.42) return TEAL_STEPS[3];
  if (ratio >= 0.22) return TEAL_STEPS[2];
  return TEAL_STEPS[1];
}

export const VietnamProvinceMap: React.FC<VietnamProvinceMapProps> = ({
  provinceStats,
  selectedProvinces,
  totalCoveredStudents,
  onToggleProvinces,
}) => {
  const [metric, setMetric] = useState<VnMapMetric>('students');
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [hoveredNote, setHoveredNote] = useState<string | null>(null);
  const [mousePos, setMousePos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  const { byId, externalGroups, maxVal, representedCount, regionTotals } = useMemo(() => {
    const aggMap = new Map<
      string,
      {
        shape: VnProvinceShape;
        rawLabels: string[];
        total: number;
        distinctSchools: number;
        activeCount: number;
        gradCount: number;
        deferCount: number;
        dropoutCount: number;
        scholarshipCount: number;
      }
    >();
    const external: GroupOutcomeStats[] = [];

    for (const p of provinceStats) {
      const id = resolveProvinceId(p.label);
      if (!id) {
        external.push(p);
        continue;
      }
      const shape = VN_PROVINCES.find((s) => s.id === id);
      if (!shape) {
        external.push(p);
        continue;
      }
      let cur = aggMap.get(id);
      if (!cur) {
        cur = {
          shape,
          rawLabels: [],
          total: 0,
          distinctSchools: 0,
          activeCount: 0,
          gradCount: 0,
          deferCount: 0,
          dropoutCount: 0,
          scholarshipCount: 0,
        };
        aggMap.set(id, cur);
      }
      cur.rawLabels.push(p.label);
      cur.total += p.total;
      cur.distinctSchools += p.distinctSchools ?? 0;
      cur.activeCount += p.activeCount;
      cur.gradCount += p.gradCount;
      cur.deferCount += p.deferCount;
      cur.dropoutCount += p.dropoutCount;
      cur.scholarshipCount += p.scholarshipCount;
    }

    const result = new Map<string, AggregatedProvinceStat>();
    let max = 0;
    const regions = new Map<string, number>();
    for (const [id, v] of aggMap.entries()) {
      const stat: AggregatedProvinceStat = {
        id,
        ...v,
        retentionPct: v.total > 0 ? ((v.activeCount + v.gradCount) / v.total) * 100 : 0,
        dropoutPct: v.total > 0 ? (v.dropoutCount / v.total) * 100 : 0,
        scholarshipPct: v.total > 0 ? (v.scholarshipCount / v.total) * 100 : 0,
      };
      result.set(id, stat);
      const val = metric === 'students' ? stat.total : metric === 'schools' ? stat.distinctSchools : stat.retentionPct;
      if (val > max) max = val;
      regions.set(v.shape.region, (regions.get(v.shape.region) ?? 0) + v.total);
    }

    const sortedRegions = Array.from(regions.entries()).sort((a, b) => b[1] - a[1]);
    return {
      byId: result,
      externalGroups: external,
      maxVal: max,
      representedCount: result.size,
      regionTotals: sortedRegions,
    };
  }, [provinceStats, metric]);

  const selectedSet = useMemo(() => new Set(selectedProvinces), [selectedProvinces]);

  const isProvinceSelected = (id: string) => {
    const stat = byId.get(id);
    if (!stat || stat.rawLabels.length === 0) return false;
    return stat.rawLabels.some((lbl) => selectedSet.has(lbl));
  };

  const hasAnySelectedProvince = selectedProvinces.length > 0;

  const hoveredShape = hoveredId ? VN_PROVINCES.find((p) => p.id === hoveredId) ?? null : null;
  const hoveredStat = hoveredId ? byId.get(hoveredId) ?? null : null;

  const handleProvinceClick = (id: string) => {
    const stat = byId.get(id);
    if (!stat || stat.rawLabels.length === 0) return;
    onToggleProvinces(stat.rawLabels);
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setMousePos({
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    });
  };

  const getMetricValue = (stat?: AggregatedProvinceStat | null) => {
    if (!stat) return 0;
    if (metric === 'students') return stat.total;
    if (metric === 'schools') return stat.distinctSchools;
    return stat.retentionPct;
  };

  const externalTotal = externalGroups.reduce((s, g) => s + g.total, 0);

  return (
    <div className="space-y-3">
      {/* Top strip: Coverage + Metric toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span className="inline-flex items-center gap-1.5 font-semibold text-teal-800 bg-teal-50 border border-teal-200/80 px-2.5 py-1 rounded-full font-mono tabular-nums">
            <MapPin className="w-3 h-3 text-teal-600" />
            {representedCount}/63 tỉnh/thành
          </span>
          {regionTotals.map(([reg, cnt]) => (
            <span
              key={reg}
              className="text-ink-secondary bg-slate-50 border border-slate-200/70 px-2 py-0.5 rounded-full font-mono tabular-nums"
            >
              {reg}: <strong className="text-ink-primary">{cnt}</strong>
            </span>
          ))}
        </div>

        <div className="inline-flex items-center p-0.5 rounded-[var(--radius-md)] bg-slate-100 border border-slate-200/70">
          {([
            ['students', 'Số SV'],
            ['schools', 'Số trường'],
            ['retention', '% Giữ chân'],
          ] as Array<[VnMapMetric, string]>).map(([val, lbl]) => (
            <button
              key={val}
              type="button"
              onClick={() => setMetric(val)}
              className={`px-2.5 py-1 text-[11px] font-medium rounded-[var(--radius-sm)] transition-all whitespace-nowrap ${
                metric === val
                  ? 'bg-white text-teal-700 shadow-2xs font-semibold'
                  : 'text-ink-secondary hover:text-ink-primary'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      {/* Main Map Canvas */}
      <div
        className="relative rounded-[var(--radius-lg)] border border-slate-200 bg-white overflow-hidden select-none"
        onMouseMove={handleMouseMove}
        onMouseLeave={() => {
          setHoveredId(null);
          setHoveredNote(null);
        }}
      >
        <svg
          viewBox={`0 0 ${VN_MAP_VIEWBOX.width} ${VN_MAP_VIEWBOX.height}`}
          className="w-full h-auto max-h-[540px] mx-auto block"
          role="img"
          aria-label="Bản đồ Việt Nam gồm 63 tỉnh thành, quần đảo Hoàng Sa (TP. Đà Nẵng), quần đảo Trường Sa (tỉnh Khánh Hòa) và đảo Phú Quốc (tỉnh Kiên Giang)"
        >
          <defs>
            <filter id="vn-land-shadow" x="-5%" y="-3%" width="110%" height="106%">
              <feDropShadow dx="0" dy="1.5" stdDeviation="2.2" floodColor="#0F172A" floodOpacity="0.09" />
            </filter>
          </defs>

          <rect x="0" y="0" width={VN_MAP_VIEWBOX.width} height={VN_MAP_VIEWBOX.height} fill="#FFFFFF" />

          {/* Subtle latitude / longitude gridlines */}
          <g stroke="#E2E8F0" strokeOpacity="0.7" strokeWidth="0.6" strokeDasharray="3 4" pointerEvents="none">
            <line x1="0" y1="150" x2={VN_MAP_VIEWBOX.width} y2="150" />
            <line x1="0" y1="300" x2={VN_MAP_VIEWBOX.width} y2="300" />
            <line x1="0" y1="450" x2={VN_MAP_VIEWBOX.width} y2="450" />
            <line x1="150" y1="0" x2="150" y2={VN_MAP_VIEWBOX.height} />
            <line x1="300" y1="0" x2="300" y2={VN_MAP_VIEWBOX.height} />
            <line x1="450" y1="0" x2="450" y2={VN_MAP_VIEWBOX.height} />
          </g>

          {/* Subtle Compass Rose */}
          <g transform="translate(492, 46)" pointerEvents="none" opacity="0.75">
            <circle cx="0" cy="0" r="15" fill="#F8FAFC" stroke="#64748B" strokeWidth="0.8" />
            <polygon points="0,-10 3,0 0,-2 -3,0" fill="#0F766E" />
            <polygon points="0,10 3,0 0,2 -3,0" fill="#64748B" />
            <text x="0" y="-18" textAnchor="middle" fontSize="8" fontWeight="700" fill="#334155">B</text>
          </g>

          {/* Water Label: Biển Đông */}
          <text
            x={VN_EAST_SEA_LABEL.x}
            y={VN_EAST_SEA_LABEL.y}
            textAnchor="middle"
            fontSize="13"
            fontWeight="600"
            fontStyle="italic"
            letterSpacing="2.4"
            fill="#64748B"
            fillOpacity="0.4"
            pointerEvents="none"
          >
            BIỂN ĐÔNG
          </text>

          {/* 63 Mainland Provinces */}
          <g filter="url(#vn-land-shadow)">
            {VN_PROVINCES.map((prov) => {
              const stat = byId.get(prov.id);
              const val = getMetricValue(stat);
              const fill = getFillColor(val, maxVal, metric);
              const isSelected = isProvinceSelected(prov.id);
              const isHovered = hoveredId === prov.id;
              const dimmed = hasAnySelectedProvince && !isSelected && !isHovered;

              return (
                <path
                  key={prov.id}
                  d={prov.d}
                  fill={fill}
                  fillOpacity={dimmed ? 0.35 : 1}
                  stroke={isSelected ? '#C2410C' : isHovered ? '#0F172A' : '#FFFFFF'}
                  strokeWidth={isSelected ? 1.9 : isHovered ? 1.5 : 0.9}
                  strokeLinejoin="round"
                  className={stat ? 'cursor-pointer transition-all duration-150' : 'transition-colors duration-150'}
                  onMouseEnter={() => {
                    setHoveredId(prov.id);
                    setHoveredNote(null);
                  }}
                  onClick={() => handleProvinceClick(prov.id)}
                />
              );
            })}
          </g>

          {/* Highlighted Đảo Phú Quốc (Kiên Giang) */}
          {(() => {
            const stat = byId.get(VN_PHU_QUOC.parentId);
            const val = getMetricValue(stat);
            const fill = getFillColor(val, maxVal, metric);
            const isSelected = isProvinceSelected(VN_PHU_QUOC.parentId);
            const isHovered = hoveredId === VN_PHU_QUOC.parentId;
            return (
              <g>
                <path
                  d={VN_PHU_QUOC.d}
                  fill={fill}
                  stroke={isSelected ? '#C2410C' : isHovered ? '#0F172A' : '#FFFFFF'}
                  strokeWidth={isSelected ? 1.9 : 1.0}
                  className={stat ? 'cursor-pointer' : ''}
                  onMouseEnter={() => {
                    setHoveredId(VN_PHU_QUOC.parentId);
                    setHoveredNote('Đảo Phú Quốc (Tỉnh Kiên Giang)');
                  }}
                  onClick={() => handleProvinceClick(VN_PHU_QUOC.parentId)}
                />
                <g pointerEvents="none">
                  <line
                    x1={VN_PHU_QUOC.leftEdge - 2}
                    y1={VN_PHU_QUOC.cy}
                    x2={VN_PHU_QUOC.leftEdge - 16}
                    y2={VN_PHU_QUOC.cy}
                    stroke="#475569"
                    strokeWidth="0.8"
                    strokeOpacity="0.75"
                  />
                  <text
                    x={VN_PHU_QUOC.leftEdge - 19}
                    y={VN_PHU_QUOC.cy - 1}
                    textAnchor="end"
                    fontSize="8.5"
                    fontWeight="600"
                    fill="#0F172A"
                  >
                    Đ. Phú Quốc
                  </text>
                  <text
                    x={VN_PHU_QUOC.leftEdge - 19}
                    y={VN_PHU_QUOC.cy + 9}
                    textAnchor="end"
                    fontSize="7.2"
                    fill="#475569"
                  >
                    (Kiên Giang)
                  </text>
                </g>
              </g>
            );
          })()}

          {/* Quần đảo Hoàng Sa (TP. Đà Nẵng) */}
          {(() => {
            const stat = byId.get(VN_HOANG_SA.parentId);
            const val = getMetricValue(stat);
            const islandFill = val > 0 ? getFillColor(val, maxVal, metric) : '#64748B';
            const isSelected = isProvinceSelected(VN_HOANG_SA.parentId);
            const isHovered = hoveredId === VN_HOANG_SA.parentId;
            const frameX = VN_HOANG_SA.minX - 9;
            const frameY = VN_HOANG_SA.minY - 9;
            const frameW = VN_HOANG_SA.maxX - VN_HOANG_SA.minX + 18;
            const frameH = VN_HOANG_SA.maxY - VN_HOANG_SA.minY + 18;
            const labelX = frameX + frameW / 2;
            return (
              <g
                className={stat ? 'cursor-pointer' : ''}
                onMouseEnter={() => {
                  setHoveredId(VN_HOANG_SA.parentId);
                  setHoveredNote('Quần đảo Hoàng Sa (TP. Đà Nẵng)');
                }}
                onClick={() => handleProvinceClick(VN_HOANG_SA.parentId)}
              >
                <rect
                  x={frameX}
                  y={frameY}
                  width={frameW}
                  height={frameH}
                  rx="10"
                  fill={isHovered || isSelected ? '#0D9488' : '#F8FAFC'}
                  fillOpacity={isHovered || isSelected ? 0.12 : 0.9}
                  stroke={isSelected ? '#C2410C' : isHovered ? '#0F172A' : '#64748B'}
                  strokeWidth={isSelected ? 1.5 : 0.9}
                  strokeDasharray="3 3"
                  strokeOpacity={isHovered || isSelected ? 0.95 : 0.65}
                />
                <path
                  d={VN_HOANG_SA.d}
                  fill={islandFill}
                  stroke="#FFFFFF"
                  strokeWidth="0.6"
                />
                {VN_HOANG_SA.islands.map(([x, y], idx) => (
                  <circle
                    key={idx}
                    cx={x}
                    cy={y}
                    r={isHovered || isSelected ? 2.5 : 2.0}
                    fill={val > 0 ? islandFill : '#64748B'}
                    stroke="#FFFFFF"
                    strokeWidth="0.7"
                  />
                ))}
                <g pointerEvents="none">
                  <text
                    x={labelX}
                    y={frameY + frameH + 12}
                    textAnchor="middle"
                    fontSize="8.8"
                    fontWeight="700"
                    fill="#0F172A"
                  >
                    QĐ. Hoàng Sa
                  </text>
                  <text
                    x={labelX}
                    y={frameY + frameH + 22}
                    textAnchor="middle"
                    fontSize="7.5"
                    fontWeight="500"
                    fill="#334155"
                  >
                    (TP. Đà Nẵng)
                  </text>
                </g>
              </g>
            );
          })()}

          {/* Quần đảo Trường Sa (Tỉnh Khánh Hòa) */}
          {(() => {
            const stat = byId.get(VN_TRUONG_SA.parentId);
            const val = getMetricValue(stat);
            const islandFill = val > 0 ? getFillColor(val, maxVal, metric) : '#64748B';
            const isSelected = isProvinceSelected(VN_TRUONG_SA.parentId);
            const isHovered = hoveredId === VN_TRUONG_SA.parentId;
            const frameX = VN_TRUONG_SA.minX - 10;
            const frameY = VN_TRUONG_SA.minY - 10;
            const frameW = VN_TRUONG_SA.maxX - VN_TRUONG_SA.minX + 20;
            const frameH = VN_TRUONG_SA.maxY - VN_TRUONG_SA.minY + 20;
            const labelX = frameX + frameW / 2;
            return (
              <g
                className={stat ? 'cursor-pointer' : ''}
                onMouseEnter={() => {
                  setHoveredId(VN_TRUONG_SA.parentId);
                  setHoveredNote('Quần đảo Trường Sa (Tỉnh Khánh Hòa)');
                }}
                onClick={() => handleProvinceClick(VN_TRUONG_SA.parentId)}
              >
                <rect
                  x={frameX}
                  y={frameY}
                  width={frameW}
                  height={frameH}
                  rx="14"
                  fill={isHovered || isSelected ? '#0D9488' : '#F8FAFC'}
                  fillOpacity={isHovered || isSelected ? 0.12 : 0.9}
                  stroke={isSelected ? '#C2410C' : isHovered ? '#0F172A' : '#64748B'}
                  strokeWidth={isSelected ? 1.5 : 0.9}
                  strokeDasharray="3 3"
                  strokeOpacity={isHovered || isSelected ? 0.95 : 0.65}
                />
                <path
                  d={VN_TRUONG_SA.d}
                  fill={islandFill}
                  stroke="#FFFFFF"
                  strokeWidth="0.6"
                />
                {VN_TRUONG_SA.islands.map(([x, y], idx) => (
                  <circle
                    key={idx}
                    cx={x}
                    cy={y}
                    r={isHovered || isSelected ? 2.5 : 2.0}
                    fill={val > 0 ? islandFill : '#64748B'}
                    stroke="#FFFFFF"
                    strokeWidth="0.7"
                  />
                ))}
                <g pointerEvents="none">
                  <text
                    x={labelX}
                    y={frameY + frameH + 13}
                    textAnchor="middle"
                    fontSize="8.8"
                    fontWeight="700"
                    fill="#0F172A"
                  >
                    QĐ. Trường Sa
                  </text>
                  <text
                    x={labelX}
                    y={frameY + frameH + 23}
                    textAnchor="middle"
                    fontSize="7.5"
                    fontWeight="500"
                    fill="#334155"
                  >
                    (Tỉnh Khánh Hòa)
                  </text>
                </g>
              </g>
            );
          })()}

          {/* Subtle reference markers for 3 key hubs */}
          <g pointerEvents="none">
            {[
              { id: 'ha_noi', label: 'Hà Nội', dx: 6, dy: 2.5, anchor: 'start' as const },
              { id: 'da_nang', label: 'Đà Nẵng', dx: 7, dy: 2.5, anchor: 'start' as const },
              { id: 'tp_ho_chi_minh', label: 'TP. HCM', dx: 7, dy: 3, anchor: 'start' as const },
            ].map((hub) => {
              const p = VN_PROVINCES.find((x) => x.id === hub.id);
              if (!p) return null;
              return (
                <g key={hub.id}>
                  <circle cx={p.cx} cy={p.cy} r="2.8" fill="#EA580C" stroke="#FFFFFF" strokeWidth="1.2" />
                  <text
                    x={p.cx + hub.dx}
                    y={p.cy + hub.dy}
                    textAnchor={hub.anchor}
                    fontSize="8"
                    fontWeight="700"
                    fill="#0F172A"
                    paintOrder="stroke"
                    stroke="#FFFFFF"
                    strokeWidth="2.4"
                    strokeLinejoin="round"
                  >
                    {hub.label}
                  </text>
                </g>
              );
            })}
          </g>
        </svg>

        {/* Floating Tooltip */}
        {hoveredShape && (
          <div
            className="absolute z-20 pointer-events-none bg-white/95 backdrop-blur-xs border border-slate-200 rounded-[var(--radius-md)] shadow-lg px-3 py-2 text-[11px] min-w-[175px]"
            style={{
              left: Math.min(mousePos.x + 14, 240),
              top: Math.max(mousePos.y - 12, 8),
            }}
          >
            <div className="font-bold text-ink-primary flex items-center justify-between gap-2">
              <span>{hoveredNote || hoveredShape.name}</span>
            </div>
            <div className="text-[10px] text-ink-muted mb-1.5">{hoveredShape.region}</div>
            {hoveredStat ? (
              <div className="space-y-0.5 font-mono tabular-nums text-[10.5px]">
                <div className="flex justify-between gap-3">
                  <span className="text-ink-secondary font-sans">Số sinh viên:</span>
                  <strong className="text-teal-700">
                    {hoveredStat.total.toLocaleString()} ({formatPct(hoveredStat.total, totalCoveredStudents)})
                  </strong>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-ink-secondary font-sans">Số trường THPT:</span>
                  <strong className="text-ink-primary">{hoveredStat.distinctSchools}</strong>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-ink-secondary font-sans">Giữ chân (ĐH+TN):</span>
                  <strong className="text-emerald-700">{hoveredStat.retentionPct.toFixed(1)}%</strong>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-ink-secondary font-sans">DO / Chuyển:</span>
                  <strong className="text-rose-600">{hoveredStat.dropoutPct.toFixed(1)}%</strong>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-ink-secondary font-sans">Học bổng:</span>
                  <strong className="text-orange-700">{hoveredStat.scholarshipPct.toFixed(1)}%</strong>
                </div>
                <div className="text-[9.5px] font-sans text-teal-700 pt-1 border-t border-slate-100 mt-1">
                  Chạm để lọc theo {hoveredShape.name}
                </div>
              </div>
            ) : (
              <div className="text-[10.5px] text-ink-muted">Chưa có sinh viên trong bộ lọc hiện tại.</div>
            )}
          </div>
        )}
      </div>

      {/* Color Scale Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-ink-secondary">
        <div className="flex items-center gap-1.5">
          <span className="text-ink-muted">
            {metric === 'retention' ? 'Giữ chân:' : metric === 'schools' ? 'Số trường:' : 'Mật độ SV:'}
          </span>
          {(metric === 'retention' ? EMERALD_STEPS : TEAL_STEPS).map((color, idx) => (
            <span key={color} className="inline-flex items-center gap-1">
              <span
                className="w-4 h-2.5 rounded-[3px] border border-slate-300/60"
                style={{ backgroundColor: color }}
              />
              {idx === 0 && <span className="text-[10px] text-ink-secondary font-medium mr-1">0 SV</span>}
            </span>
          ))}
          <span className="font-mono tabular-nums text-[10px] text-ink-primary font-semibold ml-0.5">
            {metric === 'retention'
              ? '≥90%'
              : `${Math.round(maxVal).toLocaleString()}${metric === 'schools' ? ' trường' : ' SV'}`}
          </span>
        </div>

        <span className="inline-flex items-center gap-1 text-[10px] text-ink-muted">
          <span className="w-2 h-2 rounded-full bg-orange-600 inline-block" />
          Đô thị lớn
        </span>
      </div>

      {/* Overseas / Unmatched localities chip bar */}
      {externalGroups.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
          <span className="inline-flex items-center gap-1 text-[10.5px] text-ink-muted mr-1">
            <Globe2 className="w-3 h-3 text-pink-600" />
            Ngoài 63 tỉnh / chưa khớp ({externalTotal}):
          </span>
          {externalGroups.map((ext) => {
            const active = selectedSet.has(ext.label);
            return (
              <button
                key={ext.label}
                type="button"
                onClick={() => onToggleProvinces([ext.label])}
                className={`px-2 py-0.5 rounded-full text-[10.5px] border transition-colors ${
                  active
                    ? 'bg-pink-50 border-pink-300 text-pink-800 font-semibold'
                    : 'bg-white border-slate-200 text-ink-secondary hover:border-pink-200 hover:bg-pink-50/40'
                }`}
              >
                {ext.label} <span className="font-mono font-semibold ml-0.5">{ext.total}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Dignified administrative sovereignty note */}
      <p className="text-[10px] leading-relaxed text-ink-muted">
        Bản đồ thể hiện đầy đủ 63 tỉnh/thành phố Việt Nam, bao gồm{' '}
        <strong className="text-ink-secondary font-medium">Quần đảo Hoàng Sa</strong> (TP. Đà Nẵng),{' '}
        <strong className="text-ink-secondary font-medium">Quần đảo Trường Sa</strong> (Tỉnh Khánh Hòa) và{' '}
        <strong className="text-ink-secondary font-medium">Đảo Phú Quốc</strong> (Tỉnh Kiên Giang).
      </p>
    </div>
  );
};
