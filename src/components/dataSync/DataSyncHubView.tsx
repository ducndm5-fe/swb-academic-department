import React, { useEffect, useState } from 'react';
import { RefreshCw, Network, EyeOff } from 'lucide-react';
import { SyncRunnerPanel } from './SyncRunnerPanel';
import { DatabaseErdView } from './DatabaseErdView';
import { LegacyDeactivatePanel } from './LegacyDeactivatePanel';
import {
  isLegacyTablesHidden,
  setLegacyTablesHidden,
  subscribeLegacyHideChanges,
} from '../../services/legacyHideConfig';

type SubTab = 'sync' | 'erd' | 'legacy';

interface DataSyncHubViewProps {
  onReloadDataset?: () => void;
}

export const DataSyncHubView: React.FC<DataSyncHubViewProps> = ({ onReloadDataset }) => {
  const [subTab, setSubTab] = useState<SubTab>('sync');
  const [legacyHidden, setLegacyHidden] = useState<boolean>(() => isLegacyTablesHidden());

  useEffect(() => {
    return subscribeLegacyHideChanges(() => {
      setLegacyHidden(isLegacyTablesHidden());
    });
  }, []);

  const tabs: Array<{ id: SubTab; label: string; icon: React.ReactNode }> = [
    { id: 'sync', label: 'Đồng bộ Swin360', icon: <RefreshCw className="w-3.5 h-3.5" /> },
    { id: 'erd', label: 'Mô hình dữ liệu (ERD)', icon: <Network className="w-3.5 h-3.5" /> },
    { id: 'legacy', label: 'Tạm ẩn bảng cũ', icon: <EyeOff className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="space-y-5">
      {/* Header + Segmented View Switcher */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-3 border-b border-border-hairline">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
            Tools &amp; Data
          </div>
          <h1 className="text-xl font-bold tracking-tight text-ink-primary mt-0.5">
            Data sync &amp; schema
          </h1>
          <p className="text-xs text-ink-secondary mt-1">
            Chạy trên hệ bảng mới (<span className="font-mono">terms, core_*, v_transcripts</span>) và các bảng kế thừa còn dùng — toàn bộ bảng cũ đã thay thế được bỏ qua hoàn toàn.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Data sync views"
          className="inline-flex items-center p-1 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline shrink-0 self-start md:self-auto"
        >
          {tabs.map((tab) => {
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSubTab(tab.id)}
                className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-[var(--radius-sm)] text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-surface text-ink-primary shadow-2xs border border-border-hairline/80'
                    : 'text-ink-secondary hover:text-ink-primary border border-transparent'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Subtle bar indicating replaced tables are ignored */}
      {legacyHidden && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2 rounded-[var(--radius-md)] bg-emerald-50/70 border border-emerald-200 text-xs text-emerald-900">
          <span className="inline-flex items-center gap-2 font-medium">
            <EyeOff className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
            <span>
              Đang bỏ qua hoàn toàn 5 bảng cũ (<span className="font-mono">std_stt, std_inf, course_list, lecturer, aca_trans</span>) — app chạy bằng hệ bảng mới &amp; kế thừa (không xóa dữ liệu).
            </span>
          </span>
          <button
            type="button"
            onClick={() => {
              setLegacyTablesHidden(false);
              onReloadDataset?.();
            }}
            className="text-xs font-semibold text-emerald-900 underline hover:no-underline whitespace-nowrap shrink-0"
          >
            Bật lại fallback cũ
          </button>
        </div>
      )}

      {subTab === 'sync' && <SyncRunnerPanel onSyncCompleted={onReloadDataset} />}
      {subTab === 'erd' && <DatabaseErdView />}
      {subTab === 'legacy' && <LegacyDeactivatePanel onReloadDataset={onReloadDataset} />}
    </div>
  );
};
