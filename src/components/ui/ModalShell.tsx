import React, { useEffect } from 'react';
import { X } from 'lucide-react';

export interface ModalShellProps {
  isOpen: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: React.ReactNode;
  headerActions?: React.ReactNode;
  footer?: React.ReactNode;
  maxWidthClass?: string;
  children: React.ReactNode;
  ariaLabel?: string;
  bodyClassName?: string;
  zIndexClass?: string;
}

export const ModalShell: React.FC<ModalShellProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  icon,
  headerActions,
  footer,
  maxWidthClass = 'max-w-3xl',
  children,
  ariaLabel,
  bodyClassName = 'p-5 overflow-y-auto flex-1',
  zIndexClass = 'z-60',
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className={`fixed inset-0 ${zIndexClass} flex items-center justify-center p-4 bg-slate-900/45 backdrop-blur-[2px] animate-fadeIn`}
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel || (typeof title === 'string' ? title : 'Dialog')}
      onClick={onClose}
    >
      <div
        className={`bg-surface rounded-[var(--radius-xl)] border border-border-hairline shadow-(--shadow-overlay) w-full ${maxWidthClass} max-h-[90vh] flex flex-col overflow-hidden animate-scaleUp`}
        onClick={(e) => e.stopPropagation()}
      >
        {(title || icon || headerActions) && (
          <div className="px-5 py-4 border-b border-border-hairline bg-surface flex items-center justify-between gap-4 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              {icon && (
                <div className="w-9 h-9 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline flex items-center justify-center text-ink-secondary shrink-0">
                  {icon}
                </div>
              )}
              <div className="min-w-0">
                {title && (
                  <h2 className="text-[15px] font-bold text-ink-primary leading-snug truncate">
                    {title}
                  </h2>
                )}
                {subtitle && (
                  <div className="text-xs text-ink-muted mt-0.5 truncate">{subtitle}</div>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {headerActions}
              <button
                type="button"
                onClick={onClose}
                aria-label="Close modal"
                title="Close (Esc)"
                className="p-2 rounded-[var(--radius-md)] text-ink-muted hover:text-ink-primary hover:bg-surface-subtle transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-red/35"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        <div className={bodyClassName}>{children}</div>

        {footer && (
          <div className="px-5 py-3.5 border-t border-border-hairline bg-surface-subtle/60 flex items-center justify-end gap-2 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};

export interface DrawerShellProps {
  isOpen: boolean;
  onClose: () => void;
  maxWidthClass?: string;
  ariaLabel?: string;
  children: React.ReactNode;
}

export const DrawerShell: React.FC<DrawerShellProps> = ({
  isOpen,
  onClose,
  maxWidthClass = 'max-w-lg',
  ariaLabel = 'Detail panel',
  children,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[2px] animate-fadeIn"
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
      onClick={onClose}
    >
      <div
        className={`relative w-full ${maxWidthClass} bg-surface h-full shadow-(--shadow-overlay) border-l border-border-hairline flex flex-col overflow-hidden animate-slideLeft`}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
};
