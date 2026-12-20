import React from 'react';

export type StatusVariant =
  | 'completed'
  | 'studying'
  | 'failed'
  | 'warning'
  | 'elective'
  | 'minor'
  | 'ne'
  | 'exempt'
  | 'neutral';

export interface StatusBadgeProps {
  variant?: StatusVariant;
  icon?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  mono?: boolean;
  title?: string;
}

const variantStyles: Record<StatusVariant, string> = {
  completed: 'bg-status-completed-bg text-status-completed border-status-completed-border',
  studying: 'bg-status-studying-bg text-status-studying border-status-studying-border',
  failed: 'bg-status-failed-bg text-status-failed border-status-failed-border',
  warning: 'bg-status-warning-bg text-status-warning border-status-warning-border',
  elective: 'bg-status-elective-bg text-status-elective border-status-elective-border',
  minor: 'bg-status-elective-bg text-status-elective border-status-elective-border',
  ne: 'bg-status-ne-bg text-status-ne border-status-ne-border',
  exempt: 'bg-status-exempt-bg text-status-exempt border-status-exempt-border',
  neutral: 'bg-surface-subtle text-ink-secondary border-border-hairline',
};

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  variant = 'neutral',
  icon,
  children,
  className = '',
  mono = false,
  title,
}) => {
  return (
    <span
      title={title}
      className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold leading-tight rounded-[var(--radius-sm)] border whitespace-nowrap ${
        mono ? 'font-mono tabular-nums' : ''
      } ${variantStyles[variant]} ${className}`}
    >
      {icon && <span className="shrink-0 flex items-center">{icon}</span>}
      <span>{children}</span>
    </span>
  );
};
