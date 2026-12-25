import React, { useEffect, useState, useCallback } from 'react';
import {
  ShieldAlert,
  ShieldCheck,
  Copy,
  Check,
  RefreshCw,
  Trash2,
  EyeOff,
  Eye,
  AlertTriangle,
} from 'lucide-react';
import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import {
  LEGACY_HIDDEN_TABLES,
  clearBlockedLegacyReads,
  getBlockedLegacyReads,
  isLegacyTablesHidden,
  setLegacyTablesHidden,
  subscribeLegacyHideChanges,
  type BlockedLegacyReadEvent,
} from '../../services/legacyHideConfig';
import { HIDE_LEGACY_TABLES_SQL, RESTORE_LEGACY_TABLES_SQL } from './schemaMetadata';
import { Button } from '../ui';

interface ComparisonRow {
  domain: string;
  coreTable: string;
  legacyTable: string;
  coreCount: number | null;
  coreStatus: 'ok' | 'missing' | 'error';
  legacyCount: number | null;
  legacyStatus: 'ok' | 'hidden' | 'missing' | 'error';
}

const COMPARISONS = [
  { domain: 'Kỳ học', coreTable: 'terms', legacyTable: 'course_list' },
  { domain: 'Hồ sơ sinh viên', coreTable: 'core_students', legacyTable: 'std_stt' },
  { domain: 'Hồ sơ bổ sung SV', coreTable: 'core_students', legacyTable: 'std_inf' },
  { domain: 'Giảng viên & nhân sự', coreTable: 'core_people', legacyTable: 'lecturer' },
  { domain: 'Lớp mở theo kỳ', coreTable: 'core_class_offerings', legacyTable: 'course_list' },
  { domain: 'Bảng điểm học vụ', coreTable: 'v_transcripts', legacyTable: 'aca_trans' },
];

interface LegacyDeactivatePanelProps {
  onReloadDataset?: () => void;
}

export const LegacyDeactivatePanel: React.FC<LegacyDeactivatePanelProps> = ({
  onReloadDataset,
}) => {
  const [hiddenMode, setHiddenMode] = useState<boolean>(() => isLegacyTablesHidden());
  const [blockedEvents, setBlockedEvents] = useState<BlockedLegacyReadEvent[]>(() =>
    getBlockedLegacyReads()
  );
  const [comparisons, setComparisons] = useState<ComparisonRow[]>([]);
  const [isProbing, setIsProbing] = useState<boolean>(false);
  const [copiedKey, setCopiedKey] = useState<'hide' | 'restore' | null>(null);

  useEffect(() => {
    return subscribeLegacyHideChanges(() => {
      setHiddenMode(isLegacyTablesHidden());
      setBlockedEvents(getBlockedLegacyReads());
    });
  }, []);

  const probeTable = async (tableName: string): Promise<{ count: number | null; status: 'ok' | 'hidden' | 'missing' | 'error' }> => {
    try {
      const { count, error } = await (supabase as any)
        .from(tableName)
        .select('*', { count: 'exact', head: true });
      if (error) {
        const msg = String(error.message || '').toLowerCase();
        if (error.code === '42501' || msg.includes('permission denied')) {
          return { count: null, status: 'hidden' };
        }
        if (error.code === '42P01' || msg.includes('schema cache')) {
          return { count: null, status: 'missing' };
        }
        return { count: null, status: 'error' };
      }
      return { count: typeof count === 'number' ? count : 0, status: 'ok' };
    } catch {
      return { count: null, status: 'error' };
    }
  };

  const runHealthComparison = useCallback(async () => {
    if (!isSupabaseConfigured()) return;
    setIsProbing(true);
    const cache = new Map<string, { count: number | null; status: 'ok' | 'hidden' | 'missing' | 'error' }>();
    const uniqueTables = Array.from(
      new Set(COMPARISONS.flatMap((c) => [c.coreTable, c.legacyTable]))
    );
    await Promise.all(
      uniqueTables.map(async (tbl) => {
        cache.set(tbl, await probeTable(tbl));
      })
    );
    setComparisons(
      COMPARISONS.map((c) => {
        const core = cache.get(c.coreTable) || { count: null, status: 'error' as const };
        const leg = cache.get(c.legacyTable) || { count: null, status: 'error' as const };
        return {
          domain: c.domain,
          coreTable: c.coreTable,
          legacyTable: c.legacyTable,
          coreCount: core.count,
          coreStatus: core.status === 'hidden' ? 'error' : core.status,
          legacyCount: leg.count,
          legacyStatus: leg.status,
        };
      })
    );
    setIsProbing(false);
  }, []);

  useEffect(() => {
    void runHealthComparison();
  }, [runHealthComparison]);

  const handleToggleHiddenMode = () => {
    const next = !hiddenMode;
    setLegacyTablesHidden(next);
    setHiddenMode(next);
    onReloadDataset?.();
  };

  const copyText = async (key: 'hide' | 'restore', text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="space-y-4">
      {/* Main Runtime Test Switch */}
      <div
        className={`border rounded-[var(--radius-lg)] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors ${
          hiddenMode
            ? 'bg-amber-50/70 border-amber-300'
            : 'bg-surface border-border-hairline'
        }`}
      >
        <div className="flex items-start gap-3 min-w-0">
          {hiddenMode ? (
            <EyeOff className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
          ) : (
            <Eye className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
          )}
          <div className="space-y-1 min-w-0">
            <h3 className="text-sm font-semibold text-ink-primary">
              {hiddenMode
                ? 'Đang TẠM ẨN bảng cũ trong app (Chế độ Test)'
                : 'Tạm ngắt kết nối bảng cũ để test (Không xóa dữ liệu)'}
            </h3>
            <p className="text-xs text-ink-secondary leading-relaxed">
              Khi bật công tắc này, toàn bộ app sẽ bị chặn đọc fallback từ 5 bảng cũ (
              <span className="font-mono">{LEGACY_HIDDEN_TABLES.join(', ')}</span>) và chỉ chạy
              bằng hệ bảng mới (<span className="font-mono">terms, core_*, v_transcripts</span>)
              cùng các bảng nghiệp vụ đang dùng (<span className="font-mono">sched_list, std_list, attendance</span>).
              Không có bất kỳ bảng hay dòng dữ liệu nào bị xóa trên Supabase.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            variant={hiddenMode ? 'secondary' : 'primary'}
            size="md"
            onClick={handleToggleHiddenMode}
            className="whitespace-nowrap shrink-0"
          >
            {hiddenMode ? (
              <>
                <Eye className="w-3.5 h-3.5" />
                <span>Mở lại bảng cũ</span>
              </>
            ) : (
              <>
                <EyeOff className="w-3.5 h-3.5" />
                <span>Bật tắt tạm bảng cũ</span>
              </>
            )}
          </Button>
        </div>
      </div>

      {/* Live Comparison & Blocked Read Log */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_380px] gap-4 items-start">
        <div className="bg-surface border border-border-hairline rounded-[var(--radius-lg)] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-semibold text-ink-primary">Đối soát hệ bảng mới vs bảng cũ</h4>
              <p className="text-xs text-ink-muted mt-0.5">
                Kiểm tra trực tiếp số dòng để đảm bảo bảng mới đã đầy đủ trước khi ẩn bảng cũ trên Supabase.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void runHealthComparison()}
              disabled={isProbing}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary hover:text-ink-primary disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isProbing ? 'animate-spin' : ''}`} />
              <span>Kiểm tra lại</span>
            </button>
          </div>

          <div className="border border-border-hairline rounded-[var(--radius-md)] overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-surface-subtle text-ink-muted text-[11px]">
                <tr>
                  <th className="text-left font-medium px-3 py-2">Miền dữ liệu</th>
                  <th className="text-left font-medium px-2 py-2">Bảng mới</th>
                  <th className="text-right font-medium px-2 py-2">Dòng mới</th>
                  <th className="text-left font-medium px-2 py-2">Bảng cũ</th>
                  <th className="text-right font-medium px-3 py-2">Dòng cũ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-hairline/70">
                {comparisons.map((row) => (
                  <tr key={`${row.domain}-${row.legacyTable}`}>
                    <td className="px-3 py-2 text-ink-primary font-medium whitespace-nowrap">
                      {row.domain}
                    </td>
                    <td className="px-2 py-2 font-mono text-emerald-800 whitespace-nowrap">
                      {row.coreTable}
                    </td>
                    <td className="px-2 py-2 text-right font-mono tabular-nums text-ink-primary">
                      {row.coreStatus === 'ok'
                        ? (row.coreCount ?? 0).toLocaleString('vi-VN')
                        : '—'}
                    </td>
                    <td className="px-2 py-2 font-mono text-ink-secondary whitespace-nowrap">
                      {row.legacyTable}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">
                      {row.legacyStatus === 'hidden' ? (
                        <span className="text-amber-700 font-medium">Đã ẩn</span>
                      ) : row.legacyStatus === 'ok' ? (
                        <span className="text-ink-primary">
                          {(row.legacyCount ?? 0).toLocaleString('vi-VN')}
                        </span>
                      ) : (
                        <span className="text-ink-muted">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Blocked Fallback Calls Monitor */}
        <div className="bg-surface border border-border-hairline rounded-[var(--radius-lg)] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-primary">
              {blockedEvents.length > 0 ? (
                <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
              ) : (
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              )}
              <span>Nhật ký chặn bảng cũ</span>
            </div>
            {blockedEvents.length > 0 && (
              <button
                type="button"
                onClick={clearBlockedLegacyReads}
                className="inline-flex items-center gap-1 text-[11px] text-ink-muted hover:text-ink-primary"
              >
                <Trash2 className="w-3 h-3" />
                <span>Xóa log</span>
              </button>
            )}
          </div>

          {blockedEvents.length === 0 ? (
            <div className="py-6 text-center space-y-1.5 bg-emerald-50/40 border border-emerald-200/70 rounded-[var(--radius-md)] px-3">
              <p className="text-xs font-semibold text-emerald-900">
                0 lần fallback về bảng cũ
              </p>
              <p className="text-[11px] text-emerald-800/85 leading-relaxed">
                {hiddenMode
                  ? 'Hãy mở thử các tab Pathway, Student list, Exam schedule, Canvas access, Teaching report... Nếu con số này vẫn là 0, app đang chạy 100% bằng hệ bảng mới!'
                  : 'Bật công tắc "Tạm ngắt kết nối bảng cũ" ở trên rồi duyệt qua các tab để kiểm chứng.'}
              </p>
            </div>
          ) : (
            <div className="max-h-60 overflow-y-auto divide-y divide-border-hairline/70 border border-border-hairline rounded-[var(--radius-md)]">
              {blockedEvents.map((ev) => (
                <div key={ev.id} className="px-3 py-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-amber-800">{ev.table}</span>
                    <span className="font-mono text-[10px] text-ink-muted">{ev.at}</span>
                  </div>
                  <div className="text-[11px] font-mono text-ink-secondary truncate mt-0.5">
                    {ev.context}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Non-destructive SQL Scripts (NO DROP TABLE!) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-surface border border-border-hairline rounded-[var(--radius-lg)] p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-semibold text-ink-primary">
                SQL tạm ẩn trên Supabase (REVOKE SELECT — KHÔNG XÓA)
              </h4>
              <p className="text-[11px] text-ink-muted mt-0.5">
                Dán vào Supabase SQL Editor nếu muốn khóa đọc trực tiếp từ client để test thật.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void copyText('hide', HIDE_LEGACY_TABLES_SQL)}
              className="inline-flex items-center gap-1 h-7 px-2.5 rounded-[var(--radius-sm)] border border-border-hairline text-xs font-medium text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary whitespace-nowrap shrink-0"
            >
              {copiedKey === 'hide' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedKey === 'hide' ? 'Đã chép' : 'Copy SQL'}</span>
            </button>
          </div>
          <pre className="p-3 rounded-[var(--radius-md)] bg-[#0f172a] text-slate-200 text-[11px] font-mono overflow-x-auto leading-relaxed">
            {HIDE_LEGACY_TABLES_SQL}
          </pre>
        </div>

        <div className="bg-surface border border-border-hairline rounded-[var(--radius-lg)] p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-semibold text-ink-primary">
                SQL mở lại ngay lập tức (GRANT SELECT — 1 Click Rollback)
              </h4>
              <p className="text-[11px] text-ink-muted mt-0.5">
                Khôi phục lại nguyên trạng quyền đọc cho toàn bộ 5 bảng cũ bất kỳ lúc nào.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void copyText('restore', RESTORE_LEGACY_TABLES_SQL)}
              className="inline-flex items-center gap-1 h-7 px-2.5 rounded-[var(--radius-sm)] border border-border-hairline text-xs font-medium text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary whitespace-nowrap shrink-0"
            >
              {copiedKey === 'restore' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedKey === 'restore' ? 'Đã chép' : 'Copy SQL'}</span>
            </button>
          </div>
          <pre className="p-3 rounded-[var(--radius-md)] bg-[#0f172a] text-emerald-200 text-[11px] font-mono overflow-x-auto leading-relaxed">
            {RESTORE_LEGACY_TABLES_SQL}
          </pre>
        </div>
      </div>

      {/* Explicit safety reminder about aca_trans */}
      <div className="flex items-start gap-2.5 px-4 py-3 bg-surface-subtle/80 border border-border-hairline rounded-[var(--radius-md)] text-xs text-ink-secondary">
        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
        <span>
          Lưu ý nhỏ: View <span className="font-mono text-ink-primary">v_transcripts</span> đang đọc
          ngầm từ bảng gốc <span className="font-mono text-ink-primary">aca_trans</span>. Việc
          chạy <span className="font-mono">REVOKE SELECT</span> vẫn an toàn cho{' '}
          <span className="font-mono">v_transcripts</span> (nhờ quyền chủ sở hữu view), nhưng
          tuyệt đối không xóa bảng <span className="font-mono">aca_trans</span> cho đến khi
          chuyển hẳn sang bảng điểm mới.
        </span>
      </div>
    </div>
  );
};
