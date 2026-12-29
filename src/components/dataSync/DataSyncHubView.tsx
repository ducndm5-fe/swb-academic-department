import React, { useState } from 'react';
import { RefreshCw, Network } from 'lucide-react';
import { SyncRunnerPanel } from './SyncRunnerPanel';
import { DatabaseErdView } from './DatabaseErdView';

type SubTab = 'sync' | 'erd';

interface DataSyncHubViewProps {
  onReloadDataset?: () => void;
}

export const DataSyncHubView: React.FC<DataSyncHubViewProps> = ({ onReloadDataset }) => {
  const [subTab, setSubTab] = useState<SubTab>('sync');

  const tabs: Array<{ id: SubTab; label: string; icon: React.ReactNode }> = [
    { id: 'sync', label: 'Đồng bộ Swin360', icon: <RefreshCw className="w-3.5 h-3.5" /> },
    { id: 'erd', label: 'Mô hình dữ liệu (ERD)', icon: <Network className="w-3.5 h-3.5" /> },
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
            Đồng bộ và đọc dữ liệu trực tiếp trên hệ bảng chuẩn hóa (<span className="font-mono">terms, core_*</span>) và các bảng nghiệp vụ.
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

      {subTab === 'sync' && <SyncRunnerPanel onSyncCompleted={onReloadDataset} />}
      {subTab === 'erd' && <DatabaseErdView />}
    </div>
  );
};
