import { LogOut, GraduationCap, FileText, BookOpen, AlertTriangle, Calendar, Users, Sparkles } from 'lucide-react';
import { useAuth } from './AuthGate';
import { ActiveTab } from '../types';

interface HeaderProps {
  studentCount: number;
  transcriptCount: number;
  isLoaded: boolean;
  activeView: ActiveTab;
  setActiveView: (view: ActiveTab) => void;
  pendingFailCount?: number;
  onOpenUpload: () => void;
  onOpenHelp: () => void;
  onOpenSupabaseHub?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  studentCount,
  transcriptCount,
  isLoaded,
  activeView,
  setActiveView,
  pendingFailCount = 0,
  onOpenUpload,
  onOpenHelp,
  onOpenSupabaseHub,
}) => {
  const auth = useAuth();

  const navItems: { id: ActiveTab; label: string; icon: React.ReactNode; badge?: React.ReactNode }[] = [
    { id: 'pathway', label: 'Pathway matrix', icon: <GraduationCap className="w-4 h-4" /> },
    { id: 'transcript', label: 'Academic transcript', icon: <FileText className="w-4 h-4" /> },
    { id: 'catalog', label: 'Course catalog & Prerequisites', icon: <BookOpen className="w-4 h-4" /> },
    {
      id: 'failed',
      label: 'Failed students',
      icon: <AlertTriangle className="w-4 h-4" />,
      badge:
        pendingFailCount > 0 ? (
          <span className="text-[11px] font-bold px-1.5 py-0.5 rounded-[var(--radius-sm)] bg-status-failed-bg text-status-failed border border-status-failed-border font-mono tabular-nums leading-none">
            {pendingFailCount}
          </span>
        ) : undefined,
    },
    { id: 'planning', label: 'Course planning', icon: <Calendar className="w-4 h-4" /> },
    { id: 'student_list', label: 'Student list', icon: <Users className="w-4 h-4" /> },
    {
      id: 'ne_plan',
      label: 'NE plan',
      icon: <Sparkles className="w-4 h-4" />,
    },
  ];

  return (
    <header className="sticky top-0 z-30 bg-surface/95 backdrop-blur-xs border-b border-border-hairline shadow-(--shadow-card) no-print">
      <div className="max-w-[1720px] w-full mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between gap-4 h-15">
          {/* Zone 1: SWN Brand Mark & Title */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onOpenHelp}
              className="w-9 h-9 rounded-[var(--radius-md)] bg-brand-red hover:bg-brand-red-hover active:scale-95 text-white flex items-center justify-center font-extrabold text-xs tracking-tight shadow-(--shadow-card) cursor-pointer transition-all shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-red/40 focus-visible:ring-offset-1"
              title="Academic Regulations & Rules"
              aria-label="Academic Regulations & Rules"
            >
              SWN
            </button>
            <div className="flex flex-col justify-center">
              <span className="text-sm sm:text-[15px] font-bold tracking-tight text-ink-primary leading-tight">
                Swinburne Vietnam
              </span>
              <span className="text-[11px] text-ink-muted font-medium leading-tight mt-0.5">
                Danang Campus · Academic Department
              </span>
            </div>
          </div>

          {/* Zone 2: Desktop Tab Navigation with clean underline indicator */}
          <nav
            aria-label="Primary navigation"
            className="hidden xl:flex items-stretch gap-1 text-xs font-medium overflow-x-auto no-scrollbar h-15"
          >
            {navItems.map((item) => {
              const isActive = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveView(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative inline-flex items-center gap-2 px-3 border-b-2 transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:bg-surface-subtle ${
                    isActive
                      ? 'border-brand-red text-ink-primary font-semibold'
                      : 'border-transparent text-ink-secondary hover:text-ink-primary hover:bg-surface-subtle/60'
                  }`}
                >
                  <span className={isActive ? 'text-brand-red' : 'text-ink-muted'}>
                    {item.icon}
                  </span>
                  <span>{item.label}</span>
                  {item.badge}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: User Info & Quick Actions */}
          <div className="flex items-center gap-2 shrink-0">
            {auth.isOfflineMode && (
              <span
                className="hidden sm:inline-flex items-center px-2.5 py-1 rounded-[var(--radius-sm)] bg-surface-subtle border border-border-hairline text-[11px] font-semibold text-ink-secondary"
                title="Chế độ ngoại tuyến cục bộ / Local offline fallback mode"
              >
                Local mode
              </span>
            )}
            {auth.user ? (
              <div className="flex items-center gap-2 bg-surface-subtle/70 border border-border-hairline px-2.5 py-1 rounded-[var(--radius-md)]">
                <div
                  className="w-6 h-6 rounded-[var(--radius-sm)] bg-brand-red-light text-brand-red flex items-center justify-center font-bold text-xs shrink-0"
                  aria-hidden="true"
                >
                  {auth.user.email?.charAt(0).toUpperCase()}
                </div>
                <span
                  className="text-xs text-ink-primary font-medium max-w-[140px] truncate hidden sm:inline"
                  title={auth.user.email}
                >
                  {auth.user.email}
                </span>
                <button
                  type="button"
                  onClick={auth.signOut}
                  className="p-1.5 text-ink-muted hover:text-brand-red rounded-[var(--radius-sm)] hover:bg-surface transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-red/35"
                  title="Sign out"
                  aria-label="Sign out"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : null}
          </div>
        </div>

        {/* Mobile / Tablet Horizontal Underline Nav Bar */}
        <nav
          aria-label="Primary navigation (compact)"
          className="xl:hidden flex items-center gap-1 overflow-x-auto border-t border-border-hairline no-scrollbar"
        >
          {navItems.map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveView(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`inline-flex items-center gap-1.5 px-3 py-2.5 border-b-2 text-xs transition-colors whitespace-nowrap cursor-pointer shrink-0 ${
                  isActive
                    ? 'border-brand-red text-ink-primary font-semibold'
                    : 'border-transparent text-ink-secondary hover:text-ink-primary'
                }`}
              >
                <span className={isActive ? 'text-brand-red' : 'text-ink-muted'}>{item.icon}</span>
                <span>{item.label}</span>
                {item.badge}
              </button>
            );
          })}
        </nav>
      </div>
    </header>
  );
};
