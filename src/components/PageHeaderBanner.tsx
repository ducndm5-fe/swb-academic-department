import React from 'react';

export type PageHeaderTone =
  | 'blue'
  | 'fuchsia'
  | 'navy'
  | 'emerald'
  | 'indigo'
  | 'rose'
  | 'amber'
  | 'cyan'
  | 'teal';

const TONE_CLASSES: Record<PageHeaderTone, { bg: string; accent: string }> = {
  blue: {
    bg: 'bg-gradient-to-r from-white via-blue-50/50 to-emerald-50/40',
    accent: 'text-blue-700',
  },
  fuchsia: {
    bg: 'bg-gradient-to-r from-white via-fuchsia-50/45 to-blue-50/35',
    accent: 'text-fuchsia-700',
  },
  navy: {
    bg: 'bg-gradient-to-r from-white via-[#eef4ff]/85 to-slate-50/50',
    accent: 'text-[#002D72]',
  },
  emerald: {
    bg: 'bg-gradient-to-r from-white via-emerald-50/55 to-teal-50/35',
    accent: 'text-emerald-700',
  },
  indigo: {
    bg: 'bg-gradient-to-r from-white via-indigo-50/55 to-rose-50/35',
    accent: 'text-indigo-700',
  },
  rose: {
    bg: 'bg-gradient-to-r from-white via-rose-50/55 to-amber-50/30',
    accent: 'text-brand-red',
  },
  amber: {
    bg: 'bg-gradient-to-r from-white via-amber-50/60 to-orange-50/35',
    accent: 'text-amber-700',
  },
  cyan: {
    bg: 'bg-gradient-to-r from-white via-cyan-50/55 to-blue-50/35',
    accent: 'text-cyan-700',
  },
  teal: {
    bg: 'bg-gradient-to-r from-white via-teal-50/50 to-orange-50/40',
    accent: 'text-teal-700',
  },
};

export interface PageHeaderBannerProps {
  section: string;
  tab: string;
  title: React.ReactNode;
  description?: React.ReactNode;
  meta?: React.ReactNode;
  actions?: React.ReactNode;
  tone?: PageHeaderTone;
  className?: string;
}

export const PageHeaderBanner: React.FC<PageHeaderBannerProps> = ({
  section,
  tab,
  title,
  description,
  meta,
  actions,
  tone = 'blue',
  className = '',
}) => {
  const styles = TONE_CLASSES[tone] || TONE_CLASSES.blue;

  return (
    <div
      className={`${styles.bg} border border-border-hairline rounded-[var(--radius-xl)] px-5 py-4.5 sm:px-6 sm:py-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-(--shadow-card) ${className}`}
    >
      <div className="space-y-1 min-w-0">
        <div className="flex items-center gap-2 text-xs text-ink-muted flex-wrap">
          <span>{section}</span>
          <span aria-hidden="true">/</span>
          <span className={`${styles.accent} font-medium`}>{tab}</span>
          {meta && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{meta}</span>
            </>
          )}
        </div>
        <h1 className="text-2xl sm:text-[26px] font-bold tracking-tight text-ink-primary leading-tight">
          {title}
        </h1>
        {description && (
          <p className="text-xs sm:text-[13px] text-ink-secondary">{description}</p>
        )}
      </div>

      {actions && (
        <div className="flex items-center gap-2 shrink-0 flex-wrap">{actions}</div>
      )}
    </div>
  );
};
