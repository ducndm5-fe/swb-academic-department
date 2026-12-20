import React from 'react';
import { AlertCircle } from 'lucide-react';

export interface SectionCardProps {
  children: React.ReactNode;
  className?: string;
  padding?: 'none' | 'sm' | 'md' | 'lg';
}

const paddingMap = {
  none: '',
  sm: 'p-3.5',
  md: 'p-4 sm:p-5',
  lg: 'p-6',
};

export const SectionCard: React.FC<SectionCardProps> = ({
  children,
  className = '',
  padding = 'md',
}) => (
  <section
    className={`bg-surface rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card) ${paddingMap[padding]} ${className}`}
  >
    {children}
  </section>
);

export interface StatCardProps {
  label: string;
  value: React.ReactNode;
  sublabel?: React.ReactNode;
  icon?: React.ReactNode;
  accent?: 'neutral' | 'completed' | 'studying' | 'failed' | 'warning';
  className?: string;
}

const accentText: Record<NonNullable<StatCardProps['accent']>, string> = {
  neutral: 'text-ink-primary',
  completed: 'text-status-completed',
  studying: 'text-status-studying',
  failed: 'text-status-failed',
  warning: 'text-status-warning',
};

export const StatCard: React.FC<StatCardProps> = ({
  label,
  value,
  sublabel,
  icon,
  accent = 'neutral',
  className = '',
}) => (
  <div
    className={`bg-surface rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card) p-4 flex flex-col justify-between gap-2 ${className}`}
  >
    <div className="flex items-center justify-between gap-2">
      <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
        {label}
      </span>
      {icon && <span className="text-ink-muted shrink-0">{icon}</span>}
    </div>
    <div className="flex items-baseline justify-between gap-2">
      <span className={`text-2xl font-bold font-mono tabular-nums tracking-tight ${accentText[accent]}`}>
        {value}
      </span>
      {sublabel && <span className="text-xs text-ink-secondary">{sublabel}</span>}
    </div>
  </div>
);

export interface EmptyStateProps {
  icon?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  action,
  className = '',
}) => (
  <div
    className={`bg-surface rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card) px-6 py-12 text-center flex flex-col items-center justify-center ${className}`}
  >
    {icon && (
      <div className="w-11 h-11 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline flex items-center justify-center text-ink-muted mb-3.5">
        {icon}
      </div>
    )}
    <h3 className="text-base font-bold text-ink-primary">{title}</h3>
    {description && (
      <p className="text-sm text-ink-secondary mt-1.5 max-w-lg leading-relaxed">{description}</p>
    )}
    {action && <div className="mt-5">{action}</div>}
  </div>
);

export interface ErrorCardProps {
  title?: string;
  message: string;
  action?: React.ReactNode;
  className?: string;
}

export const ErrorCard: React.FC<ErrorCardProps> = ({
  title = 'Notice',
  message,
  action,
  className = '',
}) => (
  <div
    role="alert"
    className={`rounded-[var(--radius-md)] border border-status-failed-border bg-status-failed-bg px-4 py-3 text-status-failed flex items-start gap-2.5 ${className}`}
  >
    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
    <div className="flex-1 min-w-0 text-xs">
      {title && <div className="font-bold">{title}</div>}
      <div className="leading-relaxed mt-0.5">{message}</div>
    </div>
    {action}
  </div>
);
