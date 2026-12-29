import React, { useState } from 'react';
import { RefreshCw, Network } from 'lucide-react';
import { SyncRunnerPanel } from './SyncRunnerPanel';
import { DatabaseErdView } from './DatabaseErdView';
import { PageHeaderBanner } from '../PageHeaderBanner';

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
      <PageHeaderBanner
        section="Tools & Data"
        tab="Data sync & schema"
        tone="emerald"
        title="Data sync & schema"
        description={
          <>
            Đồng bộ và đọc dữ liệu trực tiếp trên hệ bảng chuẩn hóa (<span className="font-mono">terms, core_*</span>) và các bảng nghiệp vụ.
          </>
        }
        actions={
          <div
            role="tablist"
            aria-label="Data sync views"
            className="inline-flex items-center p-1 rounded-[var(--radius-md)] bg-white/90 border border-border-hairline shrink-0"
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
                      ? 'bg-emerald-50 text-emerald-800 shadow-2xs border border-emerald-200/80'
                      : 'text-ink-secondary hover:text-ink-primary border border-transparent'
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        }
      />

      {subTab === 'sync' && <SyncRunnerPanel onSyncCompleted={onReloadDataset} />}
      {subTab === 'erd' && <DatabaseErdView />}
    </div>
  );
};
