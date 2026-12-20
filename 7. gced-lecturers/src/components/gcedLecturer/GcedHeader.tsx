/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Menu, RefreshCw, CalendarDays } from 'lucide-react';
import { GcedTermOption, PortalTabId } from '../../types/gcedPortal';

const TAB_TITLES: Record<PortalTabId, string> = {
  overview: 'Overview',
  schedule: 'Schedule Calendar',
  'student-report': 'Student Performance Report',
  'class-report': 'Class Performance Report',
  attendance: 'Attendance Review',
  tutoring: 'Tutoring Booking',
  cod: 'COD Booking',
  'teaching-hours': 'Teaching Hours Confirmation',
  logistics: 'Project Logistics Request',
};

interface GcedHeaderProps {
  activeTab: PortalTabId;
  terms: GcedTermOption[];
  selectedTermCode: string;
  onChangeTerm: (termCode: string) => void;
  onRefresh: () => void;
  isLoading: boolean;
  onOpenMobileMenu: () => void;
}

export const GcedHeader: React.FC<GcedHeaderProps> = ({
  activeTab,
  terms,
  selectedTermCode,
  onChangeTerm,
  onRefresh,
  isLoading,
  onOpenMobileMenu,
}) => {
  return (
    <header className="h-16 sticky top-0 z-30 bg-surface/95 backdrop-blur-xs border-b border-border-hairline px-4 sm:px-6 flex items-center justify-between gap-4 no-print">
      {/* Left zone: Mobile trigger + Breadcrumb */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open menu"
          className="lg:hidden p-2 -ml-1.5 rounded-[var(--radius-md)] text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary transition-colors shrink-0"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2 min-w-0 text-sm">
          <span className="hidden sm:inline text-ink-muted whitespace-nowrap">GCED Lecturers</span>
          <span className="hidden sm:inline text-border-hairline" aria-hidden="true">/</span>
          <h1 className="font-bold text-ink-primary truncate whitespace-nowrap">
            {TAB_TITLES[activeTab]}
          </h1>
        </div>
      </div>

      {/* Right zone: Term Filter (Mmm-YY) + Refresh */}
      <div className="flex items-center gap-2.5 shrink-0">
        <div className="flex items-center gap-1.5 bg-surface-subtle border border-border-hairline rounded-[var(--radius-md)] px-2.5 py-1.5">
          <CalendarDays className="w-3.5 h-3.5 text-ink-muted shrink-0" />
          <label htmlFor="gced-term-filter" className="text-[11px] font-medium text-ink-muted hidden sm:inline whitespace-nowrap">
            Term
          </label>
          <select
            id="gced-term-filter"
            value={selectedTermCode}
            onChange={(e) => onChangeTerm(e.target.value)}
            aria-label="Select term"
            className="bg-transparent text-xs font-bold font-mono text-ink-primary focus:outline-none cursor-pointer pr-1"
          >
            {terms.map((t) => (
              <option key={t.termCode} value={t.termCode}>
                {t.termCode}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={isLoading}
          title="Reload live data from Supabase"
          aria-label="Refresh data"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-ink-primary bg-surface border border-border-hairline rounded-[var(--radius-md)] hover:bg-surface-subtle disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-brand-red' : 'text-ink-muted'}`} />
          <span className="hidden sm:inline">Refresh</span>
        </button>
      </div>
    </header>
  );
};
