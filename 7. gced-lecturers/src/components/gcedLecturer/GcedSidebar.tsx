/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  LayoutDashboard,
  Users,
  MessageSquareText,
  ClipboardCheck,
  BookOpenCheck,
  Clock,
  FileCheck2,
  Package,
  LogOut,
  X,
  CalendarDays,
} from 'lucide-react';
import { GcedLecturerProfile, PortalTabId } from '../../types/gcedPortal';
import { isNumericStaffId, normalizeHandle } from '../../utils/gcedPortalHelpers';

interface NavGroup {
  label: string;
  items: {
    id: PortalTabId;
    label: string;
    icon: React.ReactNode;
    badgeCount?: number;
  }[];
}

interface GcedSidebarProps {
  activeTab: PortalTabId;
  onSelectTab: (tab: PortalTabId) => void;
  lecturer: GcedLecturerProfile;
  userEmail?: string;
  onSignOut: () => void;
  isMobileOpen: boolean;
  onCloseMobile: () => void;
  pendingCount: number;
  unlockedTeachingHours: boolean;
}

export const GcedSidebar: React.FC<GcedSidebarProps> = ({
  activeTab,
  onSelectTab,
  lecturer,
  userEmail,
  onSignOut,
  isMobileOpen,
  onCloseMobile,
  pendingCount,
  unlockedTeachingHours,
}) => {
  const [logoErr, setLogoErr] = useState(false);

  const emailPrefix = normalizeHandle(userEmail) || normalizeHandle(lecturer.emailFpt);
  const displayHandle =
    (lecturer.displayHandle && !isNumericStaffId(lecturer.displayHandle)
      ? lecturer.displayHandle
      : '') ||
    (emailPrefix && !isNumericStaffId(emailPrefix) ? emailPrefix : '') ||
    lecturer.displayHandle ||
    lecturer.localUser;

  const groups: NavGroup[] = [
    {
      label: 'Academic',
      items: [
        {
          id: 'overview',
          label: 'Overview',
          icon: <LayoutDashboard className="w-4 h-4" />,
        },
        {
          id: 'schedule',
          label: 'Schedule Calendar',
          icon: <CalendarDays className="w-4 h-4" />,
        },
        {
          id: 'student-report',
          label: 'Student Report',
          icon: <Users className="w-4 h-4" />,
        },
        {
          id: 'class-report',
          label: 'Class Report',
          icon: <MessageSquareText className="w-4 h-4" />,
        },
        {
          id: 'attendance',
          label: 'Attendance Review',
          icon: <ClipboardCheck className="w-4 h-4" />,
        },
      ],
    },
    {
      label: 'Bookings & Hours',
      items: [
        {
          id: 'tutoring',
          label: 'Tutoring Booking',
          icon: <BookOpenCheck className="w-4 h-4" />,
        },
        {
          id: 'cod',
          label: 'COD Booking',
          icon: <Clock className="w-4 h-4" />,
        },
        {
          id: 'teaching-hours',
          label: 'Teaching Hours',
          icon: <FileCheck2 className="w-4 h-4" />,
        },
      ],
    },
    {
      label: 'Support',
      items: [
        {
          id: 'logistics',
          label: 'Project Logistics',
          icon: <Package className="w-4 h-4" />,
          badgeCount: pendingCount > 0 ? pendingCount : undefined,
        },
      ],
    },
  ];

  const handleNavClick = (id: PortalTabId) => {
    onSelectTab(id);
    onCloseMobile();
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-surface border-r border-border-hairline select-none">
      {/* Brand header */}
      <div className="h-16 px-4 flex items-center justify-between border-b border-border-hairline shrink-0">
        <button
          type="button"
          onClick={() => handleNavClick('overview')}
          className="flex items-center gap-2.5 min-w-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-red/30 rounded-[var(--radius-sm)] cursor-pointer"
        >
          {logoErr ? (
            <div className="w-8 h-8 rounded-[var(--radius-sm)] bg-brand-red text-white flex items-center justify-center font-extrabold text-xs shrink-0">
              GC
            </div>
          ) : (
            <img
              src="/logo-sut.png"
              alt="Swinburne Vietnam"
              referrerPolicy="no-referrer"
              onError={() => setLogoErr(true)}
              className="h-8 w-auto object-contain shrink-0"
            />
          )}
          <span className="text-[15px] font-bold tracking-tight text-ink-primary whitespace-nowrap truncate">
            GCED Lecturers
          </span>
        </button>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation"
          className="lg:hidden p-1.5 rounded-[var(--radius-sm)] text-ink-muted hover:text-ink-primary hover:bg-surface-subtle"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Navigation groups */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5" aria-label="Primary navigation">
        {groups.map((group) => (
          <div key={group.label}>
            <div className="px-2.5 mb-1.5 text-[11px] font-semibold text-ink-muted tracking-wide">
              {group.label}
            </div>
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const isActive = activeTab === item.id;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => handleNavClick(item.id)}
                      aria-current={isActive ? 'page' : undefined}
                      className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-[var(--radius-md)] text-[13px] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-red/30 ${
                        isActive
                          ? 'bg-brand-red-light text-brand-red font-semibold'
                          : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary font-medium'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <span className={isActive ? 'text-brand-red' : 'text-ink-muted'}>
                          {item.icon}
                        </span>
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.id === 'teaching-hours' && (
                        <span className="text-[10px] font-mono text-ink-muted">
                          {unlockedTeachingHours ? 'Open' : '8h'}
                        </span>
                      )}
                      {item.badgeCount !== undefined && item.id !== 'teaching-hours' && (
                        <span className="text-[11px] font-mono tabular-nums text-ink-muted">
                          {item.badgeCount}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/* Bottom account card (Database SQL Setup button stays removed) */}
      <div className="p-3 border-t border-border-hairline shrink-0 bg-surface-subtle/40">
        <div className="px-2.5 py-2 flex items-center justify-between gap-2 rounded-[var(--radius-md)] bg-surface border border-border-hairline">
          <div className="min-w-0">
            <div className="text-xs font-bold text-ink-primary truncate" title={lecturer.fullName}>
              {lecturer.fullName}
            </div>
            <div
              className="text-[11px] font-mono text-ink-muted truncate"
              title={userEmail || lecturer.emailFpt || displayHandle}
            >
              {displayHandle}
            </div>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            title="Sign out"
            aria-label="Sign out"
            className="p-1.5 rounded-[var(--radius-sm)] text-ink-muted hover:text-status-failed hover:bg-status-failed-bg transition-colors shrink-0 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 h-screen sticky top-0 no-print">
        {sidebarContent}
      </aside>

      {/* Mobile drawer */}
      {isMobileOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex bg-slate-900/40 backdrop-blur-[2px] animate-fadeIn no-print"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
          onClick={onCloseMobile}
        >
          <div
            className="w-72 max-w-[85vw] h-full shadow-(--shadow-overlay)"
            onClick={(e) => e.stopPropagation()}
          >
            {sidebarContent}
          </div>
        </div>
      )}
    </>
  );
};
