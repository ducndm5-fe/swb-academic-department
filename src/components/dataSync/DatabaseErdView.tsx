import React, { useEffect, useMemo, useState, useCallback } from 'react';
import {
  RefreshCw,
  KeyRound,
  Link2,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  AlertTriangle,
  X,
} from 'lucide-react';
import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import {
  ERD_CANVAS_HEIGHT,
  ERD_CANVAS_WIDTH,
  LAYER_META,
  SCHEMA_RELATIONS,
  SCHEMA_TABLES,
  type SchemaLayer,
  type SchemaTableNode,
} from './schemaMetadata';

interface TableCountState {
  status: 'idle' | 'loading' | 'ok' | 'hidden' | 'missing';
  count: number | null;
  note?: string;
}

function estimateNodeHeight(node: SchemaTableNode): number {
  const headerH = 44;
  const rowH = 22;
  const maxVisibleCols = Math.min(node.columns.length, 10);
  const footerH = 24;
  return headerH + maxVisibleCols * rowH + footerH;
}

function buildOrthogonalPath(
  from: SchemaTableNode,
  to: SchemaTableNode
): { d: string; labelX: number; labelY: number } {
  const fh = estimateNodeHeight(from);
  const th = estimateNodeHeight(to);

  const fCenterX = from.x + from.width / 2;
  const fCenterY = from.y + fh / 2;
  const tCenterX = to.x + to.width / 2;
  const tCenterY = to.y + th / 2;

  const dx = tCenterX - fCenterX;
  const dy = tCenterY - fCenterY;

  if (Math.abs(dx) > Math.abs(dy) * 0.9) {
    const startX = dx >= 0 ? from.x + from.width : from.x;
    const startY = fCenterY;
    const endX = dx >= 0 ? to.x : to.x + to.width;
    const endY = tCenterY;
    const midX = (startX + endX) / 2;
    return {
      d: `M ${startX} ${startY} C ${midX} ${startY}, ${midX} ${endY}, ${endX} ${endY}`,
      labelX: midX,
      labelY: (startY + endY) / 2 - 6,
    };
  }

  const startX = fCenterX;
  const startY = dy >= 0 ? from.y + fh : from.y;
  const endX = tCenterX;
  const endY = dy >= 0 ? to.y : to.y + th;
  const midY = (startY + endY) / 2;
  return {
    d: `M ${startX} ${startY} C ${startX} ${midY}, ${endX} ${midY}, ${endX} ${endY}`,
    labelX: (startX + endX) / 2,
    labelY: midY - 6,
  };
}

export const DatabaseErdView: React.FC = () => {
  const [selectedId, setSelectedId] = useState<string | null>('core_class_offerings');
  const [zoom, setZoom] = useState<number>(0.92);
  const [counts, setCounts] = useState<Record<string, TableCountState>>({});
  const [isRefreshingCounts, setIsRefreshingCounts] = useState<boolean>(false);

  const loadRowCounts = useCallback(async () => {
    if (!isSupabaseConfigured()) return;
    setIsRefreshingCounts(true);
    const next: Record<string, TableCountState> = {};

    await Promise.all(
      SCHEMA_TABLES.map(async (tbl) => {
        try {
          const { count, error } = await (supabase as any)
            .from(tbl.name)
            .select('*', { count: 'exact', head: true });
          if (error) {
            const msg = String(error.message || '').toLowerCase();
            if (msg.includes('permission denied') || error.code === '42501') {
              next[tbl.name] = { status: 'hidden', count: null, note: 'Đã khóa quyền đọc' };
            } else if (error.code === '42P01' || msg.includes('schema cache')) {
              next[tbl.name] = { status: 'missing', count: null, note: 'Chưa tồn tại' };
            } else {
              next[tbl.name] = { status: 'missing', count: null, note: error.message };
            }
          } else {
            next[tbl.name] = { status: 'ok', count: typeof count === 'number' ? count : 0 };
          }
        } catch {
          next[tbl.name] = { status: 'missing', count: null };
        }
      })
    );

    setCounts(next);
    setIsRefreshingCounts(false);
  }, []);

  useEffect(() => {
    void loadRowCounts();
  }, [loadRowCounts]);

  const tableMap = useMemo(() => new Map(SCHEMA_TABLES.map((t) => [t.id, t])), []);
  const selectedTable = selectedId ? tableMap.get(selectedId) || null : null;

  const connectedToSelected = useMemo(() => {
    const set = new Set<string>();
    if (!selectedId) return set;
    set.add(selectedId);
    for (const r of SCHEMA_RELATIONS) {
      if (r.from === selectedId) set.add(r.to);
      if (r.to === selectedId) set.add(r.from);
    }
    return set;
  }, [selectedId]);

  const selectedRelations = useMemo(() => {
    if (!selectedId) return [];
    return SCHEMA_RELATIONS.filter((r) => r.from === selectedId || r.to === selectedId);
  }, [selectedId]);

  const layerSummary = useMemo(() => {
    const stats: Record<SchemaLayer, number> = {
      core: 0,
      view: 0,
      operational: 0,
    };
    for (const t of SCHEMA_TABLES) stats[t.layer] += 1;
    return stats;
  }, []);

  return (
    <div className="space-y-4">
      {/* Control Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-surface border border-border-hairline rounded-[var(--radius-lg)]">
        <div className="flex flex-wrap items-center gap-4 text-xs text-ink-secondary">
          {(Object.keys(LAYER_META) as SchemaLayer[]).map((layer) => (
            <span key={layer} className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span
                className="w-2.5 h-2.5 rounded-[2px] shrink-0"
                style={{ backgroundColor: LAYER_META[layer].edgeColor }}
              />
              <span className="font-medium text-ink-primary">{LAYER_META[layer].short}</span>
              <span className="font-mono tabular-nums text-ink-muted">{layerSummary[layer]}</span>
            </span>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex items-center border border-border-hairline rounded-[var(--radius-md)] bg-surface-subtle/50 overflow-hidden">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.1).toFixed(2))))}
              className="w-8 h-8 flex items-center justify-center text-ink-secondary hover:bg-surface hover:text-ink-primary transition-colors"
              title="Thu nhỏ"
              aria-label="Thu nhỏ sơ đồ"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="px-2 text-[11px] font-mono tabular-nums text-ink-primary select-none">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(1.25, Number((z + 0.1).toFixed(2))))}
              className="w-8 h-8 flex items-center justify-center text-ink-secondary hover:bg-surface hover:text-ink-primary transition-colors"
              title="Phóng to"
              aria-label="Phóng to sơ đồ"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(0.92)}
              className="w-8 h-8 flex items-center justify-center border-l border-border-hairline text-ink-secondary hover:bg-surface hover:text-ink-primary transition-colors"
              title="Đặt lại tỉ lệ"
              aria-label="Đặt lại tỉ lệ"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => void loadRowCounts()}
            disabled={isRefreshingCounts}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[var(--radius-md)] border border-border-hairline bg-surface text-xs font-medium text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingCounts ? 'animate-spin' : ''}`} />
            <span>Đếm dòng</span>
          </button>
        </div>
      </div>

      {/* Main ERD Canvas + Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_320px] gap-4 items-start">
        <div className="bg-surface border border-border-hairline rounded-[var(--radius-lg)] overflow-auto max-h-[680px]">
          <div
            className="relative"
            style={{
              width: `${ERD_CANVAS_WIDTH * zoom}px`,
              height: `${ERD_CANVAS_HEIGHT * zoom}px`,
              minWidth: '100%',
              backgroundImage:
                'radial-gradient(circle, rgba(148,163,184,0.28) 1px, transparent 1px)',
              backgroundSize: `${20 * zoom}px ${20 * zoom}px`,
            }}
          >
            <div
              className="relative origin-top-left"
              style={{
                width: `${ERD_CANVAS_WIDTH}px`,
                height: `${ERD_CANVAS_HEIGHT}px`,
                transform: `scale(${zoom})`,
              }}
            >
              {/* Layer Zone Bands */}
              <div className="absolute left-3 top-2 right-3 h-[412px] rounded-[var(--radius-lg)] border border-emerald-200/70 bg-emerald-50/20 pointer-events-none">
                <span className="absolute top-2 right-3 text-[10px] font-semibold uppercase tracking-[0.06em] text-emerald-700/80">
                  Hệ bảng mới chuẩn hóa (core_* &amp; v_transcripts)
                </span>
              </div>
              <div className="absolute left-3 top-[426px] right-3 h-[210px] rounded-[var(--radius-lg)] border border-indigo-200/70 bg-indigo-50/15 pointer-events-none">
                <span className="absolute bottom-2 left-3 text-[10px] font-semibold uppercase tracking-[0.06em] text-indigo-700/75">
                  Bảng kế thừa đang sử dụng trực tiếp (sched_list, std_list, attendance, preterm_fail, exemption)
                </span>
              </div>

              {/* SVG Orthogonal Relation Curves */}
              <svg
                width={ERD_CANVAS_WIDTH}
                height={ERD_CANVAS_HEIGHT}
                className="absolute inset-0 pointer-events-none"
                aria-hidden="true"
              >
                <defs>
                  {(['core', 'view', 'operational'] as SchemaLayer[]).map((layer) => (
                    <marker
                      key={layer}
                      id={`arrow-${layer}`}
                      viewBox="0 0 10 10"
                      refX="8"
                      refY="5"
                      markerWidth="6"
                      markerHeight="6"
                      orient="auto-start-reverse"
                    >
                      <path
                        d="M 0 1.5 L 8 5 L 0 8.5 z"
                        fill={LAYER_META[layer].edgeColor}
                      />
                    </marker>
                  ))}
                </defs>

                {SCHEMA_RELATIONS.map((rel) => {
                  const from = tableMap.get(rel.from);
                  const to = tableMap.get(rel.to);
                  if (!from || !to) return null;
                  const { d, labelX, labelY } = buildOrthogonalPath(from, to);
                  const isHighlighted =
                    !selectedId || rel.from === selectedId || rel.to === selectedId;
                  const color = LAYER_META[rel.layer].edgeColor;
                  return (
                    <g key={rel.id} opacity={isHighlighted ? 0.92 : 0.16}>
                      <path
                        d={d}
                        fill="none"
                        stroke={color}
                        strokeWidth={selectedId && isHighlighted ? 2.2 : 1.5}
                        strokeDasharray={rel.label.includes('mềm') ? '5 4' : undefined}
                        markerEnd={`url(#arrow-${rel.layer})`}
                      />
                      <text
                        x={labelX}
                        y={labelY}
                        textAnchor="middle"
                        fontSize="10"
                        fontFamily="ui-monospace, SFMono-Regular, monospace"
                        fill={color}
                        fontWeight={selectedId && isHighlighted ? 700 : 500}
                      >
                        {rel.cardinality === 'view' ? 'view' : rel.cardinality}
                      </text>
                    </g>
                  );
                })}
              </svg>

              {/* Table Nodes */}
              {SCHEMA_TABLES.map((tbl) => {
                const meta = LAYER_META[tbl.layer];
                const isSelected = selectedId === tbl.id;
                const isConnected = connectedToSelected.has(tbl.id);
                const countInfo = counts[tbl.name];
                const isFaded = Boolean(selectedId) && !isConnected;

                return (
                  <button
                    key={tbl.id}
                    type="button"
                    onClick={() => setSelectedId((cur) => (cur === tbl.id ? null : tbl.id))}
                    className={`absolute text-left rounded-[var(--radius-md)] border bg-surface transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-red/35 ${
                      meta.border
                    } ${isSelected ? 'ring-2 ring-brand-navy shadow-(--shadow-card) z-20' : 'hover:shadow-sm z-10'} ${
                      isFaded ? 'opacity-35' : 'opacity-100'
                    }`}
                    style={{
                      left: `${tbl.x}px`,
                      top: `${tbl.y}px`,
                      width: `${tbl.width}px`,
                    }}
                  >
                    <div
                      className={`px-2.5 py-2 border-b border-border-hairline rounded-t-[var(--radius-md)] ${meta.headerBg}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className={`text-[12px] font-mono font-bold truncate ${meta.accentText}`}>
                          {tbl.name}
                        </span>
                        <span className="text-[10px] font-mono tabular-nums text-ink-muted shrink-0">
                          {countInfo?.status === 'ok'
                            ? countInfo.count?.toLocaleString('vi-VN')
                            : countInfo?.status === 'hidden'
                            ? 'locked'
                            : '—'}
                        </span>
                      </div>
                      <div className="text-[10px] text-ink-secondary truncate mt-0.5">
                        {tbl.label}
                      </div>
                    </div>

                    <div className="px-2.5 py-1.5 space-y-0.5">
                      {tbl.columns.slice(0, 10).map((col) => (
                        <div
                          key={col.name}
                          className="flex items-center justify-between gap-2 text-[11px] leading-[18px]"
                        >
                          <span className="flex items-center gap-1 min-w-0">
                            {col.isPk && (
                              <KeyRound className="w-2.5 h-2.5 text-amber-600 shrink-0" />
                            )}
                            {col.isFk && !col.isPk && (
                              <Link2 className="w-2.5 h-2.5 text-sky-600 shrink-0" />
                            )}
                            <span
                              className={`font-mono truncate ${
                                col.isPk
                                  ? 'font-semibold text-ink-primary'
                                  : col.isFk
                                  ? 'text-sky-800'
                                  : 'text-ink-secondary'
                              }`}
                            >
                              {col.name}
                            </span>
                          </span>
                          <span className="text-[10px] font-mono text-ink-muted shrink-0">
                            {col.type}
                          </span>
                        </div>
                      ))}
                    </div>

                    <div className="px-2.5 py-1 border-t border-border-hairline/70 flex items-center justify-between text-[10px] text-ink-muted">
                      <span>{tbl.columns.length} nhóm cột</span>
                      <span>{meta.short}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Table Inspector Side Panel */}
        <aside className="bg-surface border border-border-hairline rounded-[var(--radius-lg)] p-4 space-y-4">
          {selectedTable ? (
            <>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-ink-muted">
                    {LAYER_META[selectedTable.layer].label}
                  </div>
                  <h3 className="text-sm font-mono font-bold text-ink-primary truncate mt-0.5">
                    {selectedTable.name}
                  </h3>
                  <p className="text-xs text-ink-secondary mt-1 leading-relaxed">
                    {selectedTable.description}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedId(null)}
                  className="p-1 text-ink-muted hover:text-ink-primary rounded-[var(--radius-sm)] hover:bg-surface-subtle shrink-0"
                  aria-label="Bỏ chọn bảng"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-center justify-between py-2 border-y border-border-hairline text-xs">
                <span className="text-ink-muted">Số dòng hiện tại (Supabase)</span>
                <span className="font-mono tabular-nums font-semibold text-ink-primary">
                  {counts[selectedTable.name]?.status === 'ok'
                    ? `${counts[selectedTable.name].count?.toLocaleString('vi-VN')} dòng`
                    : counts[selectedTable.name]?.status === 'hidden'
                    ? 'Đang khóa SELECT'
                    : counts[selectedTable.name]?.status === 'missing'
                    ? 'Chưa tạo / lỗi đọc'
                    : 'Đang kiểm tra…'}
                </span>
              </div>

              {selectedTable.caution && (
                <div className="flex items-start gap-2 text-xs bg-amber-50/70 border border-amber-200 rounded-[var(--radius-md)] px-3 py-2 text-amber-900">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600" />
                  <span>{selectedTable.caution}</span>
                </div>
              )}

              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-ink-muted">
                  Cấu trúc cột
                </div>
                <div className="divide-y divide-border-hairline/70 border border-border-hairline rounded-[var(--radius-md)]">
                  {selectedTable.columns.map((col) => (
                    <div key={col.name} className="px-2.5 py-1.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-medium text-ink-primary flex items-center gap-1 min-w-0 truncate">
                          {col.isPk && <KeyRound className="w-3 h-3 text-amber-600 shrink-0" />}
                          {col.isFk && !col.isPk && <Link2 className="w-3 h-3 text-sky-600 shrink-0" />}
                          <span className="truncate">{col.name}</span>
                        </span>
                        <span className="font-mono text-[10px] text-ink-muted shrink-0">
                          {col.type}
                        </span>
                      </div>
                      {(col.fkTarget || col.note) && (
                        <div className="text-[11px] text-ink-muted mt-0.5">
                          {col.fkTarget ? `→ ${col.fkTarget}` : ''}
                          {col.fkTarget && col.note ? ' · ' : ''}
                          {col.note || ''}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-ink-muted">
                  Liên kết ({selectedRelations.length})
                </div>
                {selectedRelations.length === 0 ? (
                  <p className="text-xs text-ink-muted">Không có liên kết trực tiếp.</p>
                ) : (
                  <div className="space-y-1.5">
                    {selectedRelations.map((r) => {
                      const otherId = r.from === selectedTable.id ? r.to : r.from;
                      const dir = r.from === selectedTable.id ? '→' : '←';
                      return (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => setSelectedId(otherId)}
                          className="w-full text-left px-2.5 py-1.5 rounded-[var(--radius-md)] border border-border-hairline hover:bg-surface-subtle transition-colors text-xs"
                        >
                          <div className="flex items-center justify-between gap-2 font-mono">
                            <span className="text-ink-primary truncate">
                              {dir} {otherId}
                            </span>
                            <span className="text-[10px] text-ink-muted shrink-0">
                              {r.cardinality}
                            </span>
                          </div>
                          <div className="text-[11px] text-ink-muted mt-0.5">
                            {r.fromCol} = {r.toCol}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="py-10 text-center space-y-2">
              <p className="text-sm font-medium text-ink-primary">Chọn 1 bảng để xem chi tiết</p>
              <p className="text-xs text-ink-muted">
                Bấm vào bất kỳ bảng nào trên sơ đồ để làm nổi bật đường nối FK, kiểu cột và số dòng thực tế.
              </p>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};
