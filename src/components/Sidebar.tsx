import React, { useEffect, useState } from 'react';
import {
  LogOut,
  GraduationCap,
  FileText,
  BookOpen,
  AlertTriangle,
  Calendar,
  CalendarClock,
  Users,
  Sparkles,
  PanelLeftClose,
  PanelLeftOpen,
  Menu,
  X,
  Database,
  BookMarked,
  Server,
  LayoutGrid,
  FileCheck2,
  Home,
  Presentation,
  ClipboardCheck,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from './AuthGate';
import { ActiveTab } from '../types';

interface SidebarProps {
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

const COLLAPSED_STORAGE_KEY = 'swn_sidebar_collapsed';

export const Sidebar: React.FC<SidebarProps> = ({
  studentCount,
  isLoaded,
  activeView,
  setActiveView,
  pendingFailCount = 0,
  onOpenUpload,
  onOpenHelp,
  onOpenSupabaseHub,
}) => {
  const auth = useAuth();

  const [isCollapsed, setIsCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(COLLAPSED_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [isMobileOpen, setIsMobileOpen] = useState<boolean>(false);
  const [logoError, setLogoError] = useState<boolean>(false);

  useEffect(() => {
    try {
      localStorage.setItem(COLLAPSED_STORAGE_KEY, String(isCollapsed));
    } catch {
      // Ignore storage errors
    }
  }, [isCollapsed]);

  useEffect(() => {
    if (!isMobileOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsMobileOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isMobileOpen]);

  const navItems: {
    id: ActiveTab;
    label: string;
    shortLabel?: string;
    icon: React.ReactNode;
    badgeCount?: number;
  }[] = [
    { id: 'landing', label: 'Academic portal', icon: <Home className="w-[18px] h-[18px] shrink-0" /> },
    { id: 'pathway', label: 'Pathway matrix', icon: <GraduationCap className="w-[18px] h-[18px] shrink-0" /> },
    { id: 'transcript', label: 'Academic transcript', icon: <FileText className="w-[18px] h-[18px] shrink-0" /> },
    {
      id: 'catalog',
      label: 'Course catalog & Prerequisites',
      shortLabel: 'Course catalog',
      icon: <BookOpen className="w-[18px] h-[18px] shrink-0" />,
    },
    {
      id: 'failed',
      label: 'Failed students',
      icon: <AlertTriangle className="w-[18px] h-[18px] shrink-0" />,
      badgeCount: pendingFailCount,
    },
    { id: 'planning', label: 'Course planning', icon: <Calendar className="w-[18px] h-[18px] shrink-0" /> },
    { id: 'student_list', label: 'Student list', icon: <Users className="w-[18px] h-[18px] shrink-0" /> },
    { id: 'ne_plan', label: 'NE plan', icon: <Sparkles className="w-[18px] h-[18px] shrink-0" /> },
    { id: 'reschedule', label: 'Smart reschedule', icon: <CalendarClock className="w-[18px] h-[18px] shrink-0" /> },
    { id: 'class_arrangement', label: 'Class arrangement', icon: <LayoutGrid className="w-[18px] h-[18px] shrink-0" /> },
    { id: 'exam_documents', label: 'Exam documents', icon: <FileCheck2 className="w-[18px] h-[18px] shrink-0" /> },
    { id: 'lecturer_report', label: 'Lecturer report', icon: <Presentation className="w-[18px] h-[18px] shrink-0" /> },
    { id: 'attendance_review', label: 'Attendance review', icon: <ClipboardCheck className="w-[18px] h-[18px] shrink-0" /> },
    { id: 'vov_management', label: 'VOV management', icon: <ShieldCheck className="w-[18px] h-[18px] shrink-0" /> },
  ];

  const activeNavItem = navItems.find((item) => item.id === activeView);

  const handleSelectView = (view: ActiveTab) => {
    setActiveView(view);
    setIsMobileOpen(false);
  };

  const renderSidebarContent = (collapsed: boolean, mobile: boolean) => (
    <div className="flex flex-col h-full bg-surface text-ink-primary select-none">
      {/* Brand Header & Slide Toggle */}
      <div
        className={`flex items-center border-b border-border-hairline h-15 shrink-0 ${
          collapsed ? 'justify-center px-2' : 'justify-between px-4'
        }`}
      >
        <button
          type="button"
          onClick={() => handleSelectView('landing')}
          className={`flex items-center gap-2.5 min-w-0 text-left rounded-[var(--radius-md)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-red/35 ${
            collapsed ? 'justify-center' : ''
          }`}
          title="Swinburne Vietnam — Academic Portal"
        >
          {logoError ? (
            <span className="w-9 h-9 rounded-[var(--radius-md)] bg-brand-red hover:bg-brand-red-hover text-white flex items-center justify-center font-extrabold text-xs tracking-tight shadow-(--shadow-card) shrink-0 transition-colors">
              SWN
            </span>
          ) : (
            <img
              src="/logo-sut.png"
              alt="Swinburne Vietnam"
              referrerPolicy="no-referrer"
              onError={() => setLogoError(true)}
              className="w-9 h-9 object-contain shrink-0 block"
            />
          )}
          {!collapsed && (
            <span className="flex flex-col min-w-0">
              <span className="text-[14px] font-bold tracking-tight text-ink-primary leading-tight truncate">
                Swinburne Vietnam
              </span>
              <span className="text-[11px] text-ink-muted font-medium leading-tight mt-0.5 truncate">
                Academic Department
              </span>
            </span>
          )}
        </button>

        {mobile ? (
          <button
            type="button"
            onClick={() => setIsMobileOpen(false)}
            className="p-2 rounded-[var(--radius-md)] text-ink-muted hover:text-ink-primary hover:bg-surface-subtle transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-red/35"
            aria-label="Close navigation menu"
          >
            <X className="w-4 h-4" />
          </button>
        ) : !collapsed ? (
          <button
            type="button"
            onClick={() => setIsCollapsed(true)}
            className="p-1.5 rounded-[var(--radius-sm)] text-ink-muted hover:text-ink-primary hover:bg-surface-subtle transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-red/35"
            title="Thu gọn menu / Collapse sidebar"
            aria-label="Collapse sidebar"
          >
            <PanelLeftClose className="w-4 h-4" />
          </button>
        ) : null}
      </div>

      {/* Expand button row when collapsed on desktop */}
      {!mobile && collapsed && (
        <div className="flex justify-center pt-2.5 pb-1 px-2 shrink-0">
          <button
            type="button"
            onClick={() => setIsCollapsed(false)}
            className="w-10 h-9 flex items-center justify-center rounded-[var(--radius-md)] text-ink-muted hover:text-ink-primary hover:bg-surface-subtle transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-red/35"
            title="Mở rộng menu / Expand sidebar"
            aria-label="Expand sidebar"
          >
            <PanelLeftOpen className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Primary Navigation List */}
      <nav
        aria-label="Primary navigation"
        className={`flex-1 overflow-y-auto py-3 space-y-1 ${collapsed ? 'px-2' : 'px-3'}`}
      >
        {!collapsed && (
          <div className="px-2.5 pb-1.5 text-[11px] font-semibold text-ink-muted tracking-wide">
            Workspace
          </div>
        )}
        {navItems.map((item) => {
          const isActive = activeView === item.id;
          const hasBadge = typeof item.badgeCount === 'number' && item.badgeCount > 0;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelectView(item.id)}
              aria-current={isActive ? 'page' : undefined}
              title={item.label}
              className={`group relative w-full flex items-center rounded-[var(--radius-md)] text-[13px] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-red/35 ${
                collapsed ? 'justify-center h-10 px-0' : 'justify-between gap-2.5 h-10 px-3'
              } ${
                isActive
                  ? 'bg-brand-red-light text-brand-red font-semibold'
                  : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary font-medium'
              }`}
            >
              <span className={`flex items-center min-w-0 ${collapsed ? '' : 'gap-2.5'}`}>
                <span className={isActive ? 'text-brand-red' : 'text-ink-muted group-hover:text-ink-primary transition-colors'}>
                  {item.icon}
                </span>
                {!collapsed && (
                  <span className="truncate whitespace-nowrap">
                    {item.shortLabel || item.label}
                  </span>
                )}
              </span>

              {!collapsed && hasBadge && (
                <span className="text-[11px] font-bold px-1.5 py-0.5 rounded-[var(--radius-sm)] bg-status-failed-bg text-status-failed border border-status-failed-border font-mono tabular-nums leading-none shrink-0">
                  {item.badgeCount}
                </span>
              )}

              {collapsed && hasBadge && (
                <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-[var(--radius-sm)] bg-status-failed text-white text-[10px] font-bold font-mono tabular-nums flex items-center justify-center leading-none">
                  {item.badgeCount! > 99 ? '99+' : item.badgeCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Utilities & Account Footer */}
      <div className={`border-t border-border-hairline py-3 space-y-1 shrink-0 ${collapsed ? 'px-2' : 'px-3'}`}>
        {!collapsed && (
          <div className="px-2.5 pb-1 text-[11px] font-semibold text-ink-muted tracking-wide">
            Tools &amp; Data
          </div>
        )}

        <button
          type="button"
          onClick={() => {
            onOpenUpload();
            setIsMobileOpen(false);
          }}
          title="Data Source & Backup Upload"
          className={`w-full flex items-center rounded-[var(--radius-md)] text-[13px] font-medium text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary transition-colors h-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-red/35 ${
            collapsed ? 'justify-center px-0' : 'justify-between gap-2.5 px-3'
          }`}
        >
          <span className={`flex items-center min-w-0 ${collapsed ? '' : 'gap-2.5'}`}>
            <Database className="w-[17px] h-[17px] text-ink-muted shrink-0" />
            {!collapsed && <span className="truncate whitespace-nowrap">Data source</span>}
          </span>
          {!collapsed && isLoaded && studentCount > 0 && (
            <span className="text-[11px] font-mono tabular-nums text-ink-muted shrink-0">
              {studentCount}
            </span>
          )}
        </button>

        {onOpenSupabaseHub && (
          <button
            type="button"
            onClick={() => {
              onOpenSupabaseHub();
              setIsMobileOpen(false);
            }}
            title="Supabase Data Hub"
            className={`w-full flex items-center rounded-[var(--radius-md)] text-[13px] font-medium text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary transition-colors h-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-red/35 ${
              collapsed ? 'justify-center px-0' : 'gap-2.5 px-3'
            }`}
          >
            <Server className="w-[17px] h-[17px] text-ink-muted shrink-0" />
            {!collapsed && <span className="truncate whitespace-nowrap">Supabase hub</span>}
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            onOpenHelp();
            setIsMobileOpen(false);
          }}
          title="Academic Regulations & Rules"
          className={`w-full flex items-center rounded-[var(--radius-md)] text-[13px] font-medium text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary transition-colors h-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-red/35 ${
            collapsed ? 'justify-center px-0' : 'gap-2.5 px-3'
          }`}
        >
          <BookMarked className="w-[17px] h-[17px] text-ink-muted shrink-0" />
          {!collapsed && <span className="truncate whitespace-nowrap">Academic rules</span>}
        </button>

        {/* User / Mode Footer */}
        {(auth.user || auth.isOfflineMode) && (
          <div className="pt-2 mt-2 border-t border-border-hairline">
            {auth.user ? (
              <div
                className={`flex items-center rounded-[var(--radius-md)] bg-surface-subtle/80 border border-border-hairline ${
                  collapsed ? 'flex-col gap-1.5 py-2 px-1' : 'justify-between gap-2 px-2.5 py-2'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <div
                    className="w-7 h-7 rounded-[var(--radius-sm)] bg-brand-red-light text-brand-red flex items-center justify-center font-bold text-xs shrink-0"
                    aria-hidden="true"
                  >
                    {auth.user.email?.charAt(0).toUpperCase()}
                  </div>
                  {!collapsed && (
                    <span
                      className="text-xs text-ink-primary font-medium truncate"
                      title={auth.user.email}
                    >
                      {auth.user.email}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={auth.signOut}
                  className="p-1.5 text-ink-muted hover:text-brand-red rounded-[var(--radius-sm)] hover:bg-surface transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-red/35"
                  title="Sign out"
                  aria-label="Sign out"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <div
                className={`flex items-center rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline text-[11px] font-semibold text-ink-secondary ${
                  collapsed ? 'justify-center py-2 px-1' : 'justify-between px-3 py-2'
                }`}
                title="Local offline mode"
              >
                <span>{collapsed ? 'Local' : 'Local mode'}</span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Mobile / Tablet Compact Top Bar (opens Slide Menu) */}
      <header className="lg:hidden sticky top-0 z-30 h-14 bg-surface/95 backdrop-blur-xs border-b border-border-hairline px-4 flex items-center justify-between gap-3 no-print">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setIsMobileOpen(true)}
            className="w-10 h-10 -ml-1.5 flex items-center justify-center rounded-[var(--radius-md)] text-ink-primary hover:bg-surface-subtle transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-red/35"
            aria-label="Open navigation menu"
            aria-expanded={isMobileOpen}
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-2 min-w-0">
            {logoError ? (
              <span className="w-7 h-7 rounded-[var(--radius-sm)] bg-brand-red text-white flex items-center justify-center font-extrabold text-[10px] tracking-tight shrink-0">
                SWN
              </span>
            ) : (
              <img
                src="/logo-sut.png"
                alt="Swinburne Vietnam"
                referrerPolicy="no-referrer"
                onError={() => setLogoError(true)}
                className="w-7 h-7 object-contain shrink-0 block"
              />
            )}
            <span className="text-sm font-semibold text-ink-primary truncate">
              {activeNavItem?.label || 'Academic Portal'}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenHelp}
          className="px-2.5 py-1.5 rounded-[var(--radius-md)] text-xs font-medium text-ink-secondary hover:text-ink-primary hover:bg-surface-subtle transition-colors whitespace-nowrap shrink-0"
        >
          Rules
        </button>
      </header>

      {/* Desktop Persistent Light Slide Sidebar */}
      <aside
        aria-label="Sidebar navigation"
        className={`hidden lg:block sticky top-0 h-screen shrink-0 border-r border-border-hairline bg-surface z-30 transition-[width] duration-200 ease-out no-print ${
          isCollapsed ? 'w-[72px]' : 'w-[252px]'
        }`}
      >
        {renderSidebarContent(isCollapsed, false)}
      </aside>

      {/* Mobile / Tablet Slide-Over Drawer */}
      <div
        className={`lg:hidden fixed inset-0 z-50 transition-opacity duration-200 no-print ${
          isMobileOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
        aria-hidden={!isMobileOpen}
      >
        {/* Backdrop */}
        <div
          className="absolute inset-0 bg-ink-primary/25 backdrop-blur-[1px]"
          onClick={() => setIsMobileOpen(false)}
        />

        {/* Sliding Panel */}
        <aside
          aria-label="Mobile navigation drawer"
          className={`relative w-[272px] max-w-[82vw] h-full bg-surface border-r border-border-hairline shadow-(--shadow-overlay) transition-transform duration-200 ease-out ${
            isMobileOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          {renderSidebarContent(false, true)}
        </aside>
      </div>
    </>
  );
};
