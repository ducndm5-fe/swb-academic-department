import React from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'navy' | 'ghost' | 'danger' | 'outline';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    'bg-brand-red text-white hover:bg-brand-red-hover border border-transparent shadow-(--shadow-card) disabled:opacity-50',
  secondary:
    'bg-ink-primary text-white hover:bg-slate-800 border border-transparent shadow-(--shadow-card) disabled:opacity-50',
  navy:
    'bg-brand-navy text-white hover:bg-brand-navy-hover border border-transparent shadow-(--shadow-card) disabled:opacity-50',
  outline:
    'bg-surface text-ink-primary border border-border-hairline hover:bg-surface-subtle hover:border-slate-300 shadow-(--shadow-card) disabled:opacity-50',
  ghost:
    'bg-transparent text-ink-secondary border border-transparent hover:bg-surface-subtle hover:text-ink-primary disabled:opacity-50',
  danger:
    'bg-status-failed-bg text-status-failed border border-status-failed-border hover:bg-rose-100 disabled:opacity-50',
};

const sizeClasses: Record<ButtonSize, string> = {
  sm: 'px-2.5 py-1.5 text-[11px] font-semibold rounded-[var(--radius-sm)] gap-1.5',
  md: 'px-3.5 py-2 text-xs font-semibold rounded-[var(--radius-md)] gap-2',
  lg: 'px-4 py-2.5 text-sm font-semibold rounded-[var(--radius-md)] gap-2',
};

export const Button: React.FC<ButtonProps> = ({
  variant = 'outline',
  size = 'md',
  loading = false,
  disabled,
  className = '',
  type = 'button',
  children,
  ...rest
}) => {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-red/35 focus-visible:ring-offset-1 cursor-pointer disabled:cursor-not-allowed ${variantClasses[variant]} ${sizeClasses[size]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
};
