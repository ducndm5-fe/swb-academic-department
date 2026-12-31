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
  MessageSquareMore,
  ChevronDown,
  ChevronUp,
  ChevronsDownUp,
  ChevronsUpDown,
  ListChecks,
  FolderCheck,
  UserCheck,
  UserCog,
  CalendarRange,
  Compass,
  Layers,
  Award,
  Wrench,
  Globe,
  LayoutDashboard,
  FileStack,
  QrCode,
  Package,
  RefreshCw,
  Contact,
  Briefcase,
  ScrollText,
  BarChart3,
  ClipboardList,
  School,
  CalendarCheck2,
  FileSpreadsheet,
  ListTree,
} from 'lucide-react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { useAuth } from './AuthGate';
import { usePermissions } from '../context/PermissionsContext';
import { ActiveTab } from '../types';
import { NAV_ROUTE_ITEMS, NAV_SECTIONS, TAB_TO_PATH, pathToTab } from '../navigation/routes';

interface SidebarProps {
  studentCount: number;
  transcriptCount: number;
  isLoaded: boolean;
  onOpenUpload: () => void;
  onOpenHelp: () => void;
  onOpenSupabaseHub?: () => void;
}

const COLLAPSED_STORAGE_KEY = 'swn_sidebar_collapsed';
const GROUPS_STORAGE_KEY = 'swn_sidebar_groups_v1';

const TAB_ICONS: Record<ActiveTab, React.ReactNode> = {
  landing: <Home className="w-[18px] h-[18px] shrink-0" />,
  statistics_dashboard: <BarChart3 className="w-[18px] h-[18px] shrink-0" />,
  high_school: <School className="w-[18px] h-[18px] shrink-0" />,
  fe_report: <ClipboardList className="w-[18px] h-[18px] shrink-0" />,
  english_qualification: <Award className="w-[18px] h-[18px] shrink-0" />,
  assignments: <CalendarCheck2 className="w-[18px] h-[18px] shrink-0" />,
  canvas_access: <Globe className="w-[18px] h-[18px] shrink-0" />,
  pathway: <GraduationCap className="w-[18px] h-[18px] shrink-0" />,
  transcript: <FileText className="w-[18px] h-[18px] shrink-0" />,
  course_sequence: <ListTree className="w-[18px] h-[18px] shrink-0" />,
  catalog: <BookOpen className="w-[18px] h-[18px] shrink-0" />,
  failed: <AlertTriangle className="w-[18px] h-[18px] shrink-0" />,
  planning: <Calendar className="w-[18px] h-[18px] shrink-0" />,
  student_list: <Users className="w-[18px] h-[18px] shrink-0" />,
  performance_report: <FileSpreadsheet className="w-[18px] h-[18px] shrink-0" />,
  ne_plan: <Sparkles className="w-[18px] h-[18px] shrink-0" />,
  reschedule: <CalendarClock className="w-[18px] h-[18px] shrink-0" />,
  class_arrangement: <LayoutGrid className="w-[18px] h-[18px] shrink-0" />,
  exam_schedule: <CalendarRange className="w-[18px] h-[18px] shrink-0" />,
  exam_documents: <FileCheck2 className="w-[18px] h-[18px] shrink-0" />,
  lecturer_report: <Presentation className="w-[18px] h-[18px] shrink-0" />,
  attendance_review: <ClipboardCheck className="w-[18px] h-[18px] shrink-0" />,
  vov_management: <ShieldCheck className="w-[18px] h-[18px] shrink-0" />,
  gced_survey: <MessageSquareMore className="w-[18px] h-[18px] shrink-0" />,
  gced_lecturers: <UserCog className="w-[18px] h-[18px] shrink-0" />,
  placement_check: <ListChecks className="w-[18px] h-[18px] shrink-0" />,
  exam_evidence: <FolderCheck className="w-[18px] h-[18px] shrink-0" />,
  roll_call_attendance: <UserCheck className="w-[18px] h-[18px] shrink-0" />,
  student_decision: <ScrollText className="w-[18px] h-[18px] shrink-0" />,
  transcript_pool: <FileStack className="w-[18px] h-[18px] shrink-0" />,
  qr_pool: <QrCode className="w-[18px] h-[18px] shrink-0" />,
  student_information: <Contact className="w-[18px] h-[18px] shrink-0" />,
  lecturer_information: <Briefcase className="w-[18px] h-[18px] shrink-0" />,
  data_sync: <RefreshCw className="w-[18px] h-[18px] shrink-0" />,
  admin: <ShieldCheck className="w-[18px] h-[18px] shrink-0" />,
};

interface SectionTheme {
  headerBg: string;
  headerText: string;
  headerBorder: string;
  iconBg: string;
  branchBorder: string;
  activeTabBg: string;
  activeTabText: string;
  collapsedDot: string;
  icon: React.ReactNode;
}

const SECTION_THEMES: Record<string, SectionTheme> = {
  all_of_overall: {
    headerBg: 'bg-fuchsia-50/90 hover:bg-fuchsia-100/75',
    headerText: 'text-fuchsia-800',
    headerBorder: 'border-fuchsia-200/90',
    iconBg: 'bg-fuchsia-600 text-white',
    branchBorder: 'border-fuchsia-200',
    activeTabBg: 'bg-fuchsia-50',
    activeTabText: 'text-fuchsia-800',
    collapsedDot: 'bg-fuchsia-600',
    icon: <LayoutDashboard className="w-3 h-3 shrink-0" />,
  },
  portal: {
    headerBg: 'bg-[#eef4ff]/90 hover:bg-[#e3edff]',
    headerText: 'text-[#002D72]',
    headerBorder: 'border-[#c8dafc]',
    iconBg: 'bg-[#002D72] text-white',
    branchBorder: 'border-[#c8dafc]',
    activeTabBg: 'bg-[#eef4ff]',
    activeTabText: 'text-[#002D72]',
    collapsedDot: 'bg-[#002D72]',
    icon: <Compass className="w-3 h-3 shrink-0" />,
  },
  planning: {
    headerBg: 'bg-emerald-50/90 hover:bg-emerald-100/75',
    headerText: 'text-emerald-800',
    headerBorder: 'border-emerald-200/90',
    iconBg: 'bg-emerald-700 text-white',
    branchBorder: 'border-emerald-200',
    activeTabBg: 'bg-emerald-50',
    activeTabText: 'text-emerald-800',
    collapsedDot: 'bg-emerald-600',
    icon: <Layers className="w-3 h-3 shrink-0" />,
  },
  operations: {
    headerBg: 'bg-rose-50/90 hover:bg-rose-100/75',
    headerText: 'text-brand-red',
    headerBorder: 'border-rose-200/90',
    iconBg: 'bg-brand-red text-white',
    branchBorder: 'border-rose-200',
    activeTabBg: 'bg-brand-red-light',
    activeTabText: 'text-brand-red',
    collapsedDot: 'bg-brand-red',
    icon: <CalendarRange className="w-3 h-3 shrink-0" />,
  },
  gced_vov: {
    headerBg: 'bg-amber-50/90 hover:bg-amber-100/75',
    headerText: 'text-amber-800',
    headerBorder: 'border-amber-200/90',
    iconBg: 'bg-amber-600 text-white',
    branchBorder: 'border-amber-200',
    activeTabBg: 'bg-amber-50',
    activeTabText: 'text-amber-800',
    collapsedDot: 'bg-amber-600',
    icon: <ShieldCheck className="w-3 h-3 shrink-0" />,
  },
  lecturer_qa: {
    headerBg: 'bg-indigo-50/90 hover:bg-indigo-100/75',
    headerText: 'text-indigo-800',
    headerBorder: 'border-indigo-200/90',
    iconBg: 'bg-indigo-600 text-white',
    branchBorder: 'border-indigo-200',
    activeTabBg: 'bg-indigo-50',
    activeTabText: 'text-indigo-800',
    collapsedDot: 'bg-indigo-600',
    icon: <Award className="w-3 h-3 shrink-0" />,
  },
  material_support: {
    headerBg: 'bg-cyan-50/90 hover:bg-cyan-100/75',
    headerText: 'text-cyan-800',
    headerBorder: 'border-cyan-200/90',
    iconBg: 'bg-cyan-600 text-white',
    branchBorder: 'border-cyan-200',
    activeTabBg: 'bg-cyan-50',
    activeTabText: 'text-cyan-800',
    collapsedDot: 'bg-cyan-600',
    icon: <Package className="w-3 h-3 shrink-0" />,
  },
};

const DEFAULT_SECTION_THEME: SectionTheme = SECTION_THEMES.portal;

export const Sidebar: React.FC<SidebarProps> = ({
  studentCount,
  isLoaded,
  onOpenUpload,
  onOpenHelp,
  onOpenSupabaseHub,
}) => {
  const auth = useAuth();
  const { isSuperAdmin, canAccessTab } = usePermissions();
  const location = useLocation();
  const activeView: ActiveTab = pathToTab(location.pathname) ?? 'landing';

  const [isCollapsed, setIsCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(COLLAPSED_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [isMobileOpen, setIsMobileOpen] = useState<boolean>(false);
  const [logoError, setLogoError] = useState<boolean>(false);
  const [isToolsOpen, setIsToolsOpen] = useState<boolean>(false);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem(GROUPS_STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(COLLAPSED_STORAGE_KEY, String(isCollapsed));
    } catch {
      // Ignore storage errors
    }
  }, [isCollapsed]);

  useEffect(() => {
    try {
      localStorage.setItem(GROUPS_STORAGE_KEY, JSON.stringify(collapsedGroups));
    } catch {
      // Ignore storage errors
    }
  }, [collapsedGroups]);

  // Auto-expand the group containing the active route (or Tools & Data for data_sync)
  useEffect(() => {
    if (activeView === 'data_sync') {
      setIsToolsOpen(true);
      return;
    }
    const activeSection = NAV_SECTIONS.find((sec) => sec.itemIds.includes(activeView));
    if (activeSection && collapsedGroups[activeSection.id]) {
      setCollapsedGroups((prev) => ({ ...prev, [activeSection.id]: false }));
    }
  }, [activeView]);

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

  const navItems: Array<
    (typeof NAV_ROUTE_ITEMS)[number] & { icon: React.ReactNode; badgeCount?: number }
  > = NAV_ROUTE_ITEMS.map((item) => ({
    ...item,
    icon: TAB_ICONS[item.id],
  }));

  const navItemMap = new Map(navItems.map((item) => [item.id, item]));
  const activeNavItem = navItemMap.get(activeView);

  const toggleGroup = (groupId: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [groupId]: !prev[groupId] }));
  };

  const areAllGroupsCollapsed = NAV_SECTIONS.every((sec) => Boolean(collapsedGroups[sec.id]));
  const areAllGroupsExpanded = NAV_SECTIONS.every((sec) => !collapsedGroups[sec.id]);

  const expandAllGroups = () => {
    const next: Record<string, boolean> = {};
    for (const sec of NAV_SECTIONS) {
      next[sec.id] = false;
    }
    setCollapsedGroups(next);
  };

  const collapseAllGroups = () => {
    const next: Record<string, boolean> = {};
    for (const sec of NAV_SECTIONS) {
      next[sec.id] = true;
    }
    setCollapsedGroups(next);
  };

  const closeMobileDrawer = () => {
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
        <Link
          to={TAB_TO_PATH.landing}
          onClick={closeMobileDrawer}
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
        </Link>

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

      {/* Collapse All / Expand All Controls */}
      {!collapsed && (
        <div className="px-3 pt-2.5 pb-1.5 border-b border-border-hairline/70 flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={expandAllGroups}
            disabled={areAllGroupsExpanded}
            title="Expand all menu groups"
            className="flex-1 inline-flex items-center justify-center gap-1.5 h-7 px-2 rounded-[var(--radius-sm)] border border-border-hairline bg-surface-subtle/60 text-[11px] font-medium text-ink-secondary hover:text-ink-primary hover:bg-surface-subtle disabled:opacity-45 disabled:pointer-events-none transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-red/35"
          >
            <ChevronsUpDown className="w-3.5 h-3.5 shrink-0" />
            <span>Expand all</span>
          </button>
          <button
            type="button"
            onClick={collapseAllGroups}
            disabled={areAllGroupsCollapsed}
            title="Collapse all menu groups"
            className="flex-1 inline-flex items-center justify-center gap-1.5 h-7 px-2 rounded-[var(--radius-sm)] border border-border-hairline bg-surface-subtle/60 text-[11px] font-medium text-ink-secondary hover:text-ink-primary hover:bg-surface-subtle disabled:opacity-45 disabled:pointer-events-none transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-red/35"
          >
            <ChevronsDownUp className="w-3.5 h-3.5 shrink-0" />
            <span>Collapse all</span>
          </button>
        </div>
      )}

      {/* Primary Navigation List */}
      <nav
        aria-label="Primary navigation"
        className={`flex-1 overflow-y-auto py-3 ${collapsed ? 'px-2 space-y-1.5' : 'px-3 space-y-3.5'}`}
      >
        {NAV_SECTIONS.map((section, sectionIndex) => {
          const sectionItems = section.itemIds
            .filter((id) => canAccessTab(id))
            .map((id) => navItemMap.get(id))
            .filter((item): item is NonNullable<typeof item> => Boolean(item));
          if (sectionItems.length === 0) return null;
          const isGroupCollapsed = !collapsed && Boolean(collapsedGroups[section.id]);
          const theme = SECTION_THEMES[section.id] || DEFAULT_SECTION_THEME;
          const hasActiveChild = sectionItems.some((item) => item.id === activeView);

          return (
            <div key={section.id} className="space-y-1.5">
              {collapsed ? (
                sectionIndex > 0 && (
                  <div className="my-2 flex items-center justify-center">
                    <span className={`w-6 h-0.5 rounded-full opacity-50 ${theme.collapsedDot}`} />
                  </div>
                )
              ) : (
                <button
                  type="button"
                  onClick={() => toggleGroup(section.id)}
                  aria-expanded={!isGroupCollapsed}
                  className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-[var(--radius-md)] border text-[11px] font-bold uppercase tracking-[0.04em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-red/35 ${theme.headerBg} ${theme.headerText} ${theme.headerBorder} ${
                    hasActiveChild ? 'shadow-xs' : ''
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span
                      className={`w-5 h-5 rounded-[var(--radius-sm)] flex items-center justify-center shrink-0 ${theme.iconBg}`}
                    >
                      {theme.icon}
                    </span>
                    <span className="truncate">{section.label}</span>
                  </span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${
                      isGroupCollapsed ? '-rotate-90' : ''
                    }`}
                  />
                </button>
              )}

              {!isGroupCollapsed && (
                <div
                  className={
                    collapsed
                      ? 'space-y-1'
                      : `ml-2.5 pl-2 border-l-2 space-y-0.5 ${theme.branchBorder}`
                  }
                >
                  {sectionItems.map((item) => {
                    const isActive = activeView === item.id;
                    return (
                      <NavLink
                        key={item.id}
                        to={item.path}
                        end={item.path === '/'}
                        onClick={closeMobileDrawer}
                        aria-current={isActive ? 'page' : undefined}
                        title={item.label}
                        className={`group relative w-full flex items-center rounded-[var(--radius-md)] text-[13px] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-red/35 ${
                          collapsed ? 'justify-center h-10 px-0' : 'justify-between gap-2 h-8.5 px-2.5'
                        } ${
                          isActive
                            ? `${theme.activeTabBg} ${theme.activeTabText} font-semibold shadow-2xs`
                            : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary font-medium'
                        }`}
                      >
                        <span className={`flex items-center min-w-0 ${collapsed ? '' : 'gap-2.5'}`}>
                          <span
                            className={
                              isActive
                                ? theme.activeTabText
                                : 'text-ink-muted group-hover:text-ink-primary transition-colors'
                            }
                          >
                            {item.icon}
                          </span>
                          {!collapsed && (
                            <span className="truncate whitespace-nowrap">
                              {item.shortLabel || item.label}
                            </span>
                          )}
                        </span>
                      </NavLink>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      {/* Utilities & Account Footer */}
      <div className={`border-t border-border-hairline py-2.5 space-y-1 shrink-0 ${collapsed ? 'px-2' : 'px-3'}`}>
        {isToolsOpen && (
          <div className="space-y-1 pb-1.5 mb-1 border-b border-border-hairline/70">
            <button
              type="button"
              onClick={() => {
                onOpenUpload();
                setIsMobileOpen(false);
              }}
              title="Data Source & Backup Upload"
              className={`w-full flex items-center rounded-[var(--radius-md)] text-[13px] font-medium text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary transition-colors h-9 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-red/35 ${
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

            {canAccessTab('data_sync') && (
              <NavLink
                to={TAB_TO_PATH.data_sync}
                onClick={() => setIsMobileOpen(false)}
                title="Data sync & schema (Swin360 v2 + ERD)"
                className={({ isActive }) =>
                  `w-full flex items-center rounded-[var(--radius-md)] text-[13px] transition-colors h-9 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-red/35 ${
                    collapsed ? 'justify-center px-0' : 'justify-between gap-2.5 px-3'
                  } ${
                    isActive
                      ? 'bg-emerald-50 text-emerald-800 font-semibold'
                      : 'font-medium text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary'
                  }`
                }
              >
                <span className={`flex items-center min-w-0 ${collapsed ? '' : 'gap-2.5'}`}>
                  <RefreshCw className="w-[17px] h-[17px] shrink-0" />
                  {!collapsed && <span className="truncate whitespace-nowrap">Data sync &amp; schema</span>}
                </span>
              </NavLink>
            )}

            {onOpenSupabaseHub && (
              <button
                type="button"
                onClick={() => {
                  onOpenSupabaseHub();
                  setIsMobileOpen(false);
                }}
                title="Supabase Data Hub"
                className={`w-full flex items-center rounded-[var(--radius-md)] text-[13px] font-medium text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary transition-colors h-9 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-red/35 ${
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
              className={`w-full flex items-center rounded-[var(--radius-md)] text-[13px] font-medium text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary transition-colors h-9 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-red/35 ${
                collapsed ? 'justify-center px-0' : 'gap-2.5 px-3'
              }`}
            >
              <BookMarked className="w-[17px] h-[17px] text-ink-muted shrink-0" />
              {!collapsed && <span className="truncate whitespace-nowrap">Academic rules</span>}
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={() => setIsToolsOpen((prev) => !prev)}
          aria-expanded={isToolsOpen}
          title={isToolsOpen ? 'Hide Tools & Data' : 'Show Tools & Data'}
          className={`w-full flex items-center rounded-[var(--radius-md)] text-[12px] font-semibold text-ink-secondary hover:text-ink-primary hover:bg-surface-subtle transition-colors h-8.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-red/35 ${
            collapsed ? 'justify-center px-0 gap-0.5' : 'justify-between px-2.5'
          }`}
        >
          {collapsed ? (
            <>
              <Wrench className="w-3.5 h-3.5 text-ink-muted shrink-0" />
              <ChevronUp
                className={`w-3 h-3 text-ink-muted shrink-0 transition-transform duration-150 ${
                  isToolsOpen ? 'rotate-180' : ''
                }`}
              />
            </>
          ) : (
            <>
              <span className="flex items-center gap-2 min-w-0">
                <Wrench className="w-3.5 h-3.5 text-ink-muted shrink-0" />
                <span className="truncate whitespace-nowrap">Tools &amp; Data</span>
              </span>
              <ChevronUp
                className={`w-3.5 h-3.5 text-ink-muted shrink-0 transition-transform duration-150 ${
                  isToolsOpen ? 'rotate-180' : ''
                }`}
              />
            </>
          )}
        </button>

        {/* Super Admin Tab directly below Tools & Data */}
        {isSuperAdmin && (
          <NavLink
            to={TAB_TO_PATH.admin}
            onClick={() => setIsMobileOpen(false)}
            title="Admin — Quản lý phân quyền tài khoản"
            className={({ isActive }) =>
              `w-full flex items-center rounded-[var(--radius-md)] text-[12px] transition-colors h-8.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/30 ${
                collapsed ? 'justify-center px-0' : 'justify-between px-2.5'
              } ${
                isActive
                  ? 'bg-blue-50 text-blue-800 font-semibold border border-blue-200/80'
                  : 'font-semibold text-ink-secondary hover:text-blue-800 hover:bg-blue-50/60'
              }`
            }
          >
            <span className={`flex items-center min-w-0 ${collapsed ? '' : 'gap-2'}`}>
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              {!collapsed && <span className="truncate whitespace-nowrap">Admin</span>}
            </span>
          </NavLink>
        )}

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
