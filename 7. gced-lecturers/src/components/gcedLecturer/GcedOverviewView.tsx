/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import {
  Users,
  BookOpen,
  Clock,
  ArrowRight,
  ClipboardCheck,
  MessageSquareText,
  Lock,
  CheckCircle2,
  UserCheck,
  AlertTriangle,
} from 'lucide-react';
import {
  GcedClassInfo,
  GcedLecturerProfile,
  GcedTermOption,
  PortalTabId,
} from '../../types/gcedPortal';
import {
  formatDisplayDate,
  formatHours,
  isNumericStaffId,
  MIN_COD_TUTORING_HOURS,
  normalizeHandle,
  PayrollCycleRange,
} from '../../utils/gcedPortalHelpers';
import { Button, EmptyState, SectionCard } from '../ui';

export interface ClassReportProgressSummary {
  weekNumber: number;
  weekLabel: string;
  done: number;
  total: number;
  isOverduePrior: boolean;
  allComplete: boolean;
}

interface GcedOverviewViewProps {
  lecturer: GcedLecturerProfile;
  term: GcedTermOption;
  classes: GcedClassInfo[];
  classReportProgress: Record<string, ClassReportProgressSummary>;
  combinedCodTutoringHours: number;
  tutoringHours: number;
  codHours: number;
  payrollCycle: PayrollCycleRange;
  pendingBookingsCount: number;
  onNavigate: (tab: PortalTabId, className?: string, weekNumber?: number) => void;
  availablePreviewLecturers: GcedLecturerProfile[];
  isPreviewMode: boolean;
  onSelectPreviewLecturer: (localUser: string) => void;
  isLoading: boolean;
}

export const GcedOverviewView: React.FC<GcedOverviewViewProps> = ({
  lecturer,
  term,
  classes,
  classReportProgress,
  combinedCodTutoringHours,
  tutoringHours,
  codHours,
  payrollCycle,
  pendingBookingsCount,
  onNavigate,
  availablePreviewLecturers,
  isPreviewMode,
  onSelectPreviewLecturer,
  isLoading,
}) => {
  const totalStudents = classes.reduce((sum, c) => sum + c.students.length, 0);
  const progressPct = Math.min(100, (combinedCodTutoringHours / MIN_COD_TUTORING_HOURS) * 100);
  const isUnlocked = combinedCodTutoringHours >= MIN_COD_TUTORING_HOURS;

  const fptPrefix = normalizeHandle(lecturer.emailFpt);
  const displayHandle =
    (lecturer.displayHandle && !isNumericStaffId(lecturer.displayHandle)
      ? lecturer.displayHandle
      : '') ||
    (fptPrefix && !isNumericStaffId(fptPrefix) ? fptPrefix : '') ||
    lecturer.displayHandle ||
    lecturer.localUser;

  return (
    <div className="space-y-6">
      {/* Welcome Banner (original light clean style) */}
      <SectionCard padding="lg" className="bg-surface">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-1.5 min-w-0">
            <p className="text-xs font-semibold text-brand-red tracking-wide">
              Global Citizenship Education · Swinburne Vietnam (Danang)
            </p>
            <h2 className="text-2xl sm:text-[28px] font-bold tracking-tight text-ink-primary leading-tight text-balance">
              Welcome, {lecturer.fullName} to {term.termCode}
            </h2>
            <p className="text-xs text-ink-muted flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="font-mono">{displayHandle}</span>
              <span aria-hidden="true">·</span>
              <span>{term.semester} {term.year}</span>
              <span aria-hidden="true">·</span>
              <span>{classes.length} assigned EGC/GCS class{classes.length === 1 ? '' : 'es'}</span>
              <span aria-hidden="true">·</span>
              <span>{totalStudents} enrolled student{totalStudents === 1 ? '' : 's'}</span>
              <span aria-hidden="true">·</span>
              <span>Payroll cycle: <span className="font-mono">{payrollCycle.label}</span></span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              variant="primary"
              onClick={() => onNavigate('student-report')}
              className="whitespace-nowrap shrink-0"
            >
              <span>Student Report</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Button>
            <Button
              variant="outline"
              onClick={() => onNavigate('tutoring')}
              className="whitespace-nowrap shrink-0"
            >
              <span>Book Tutoring</span>
            </Button>
          </div>
        </div>

        {/* Unmatched / Preview switcher (only shown if account has no direct match or already previewing) */}
        {(isPreviewMode || (!isLoading && classes.length === 0 && availablePreviewLecturers.length > 0)) && (
          <div className="mt-5 pt-4 border-t border-border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2 text-xs text-ink-secondary">
              <UserCheck className="w-4 h-4 text-brand-navy shrink-0 mt-0.5" />
              <span>
                {isPreviewMode
                  ? `Previewing workspace for ${lecturer.fullName} (${displayHandle}). Select another EGC/GCS lecturer to inspect:`
                  : `No EGC/GCS classes matched your sign-in handle in ${term.termCode}. You can preview an active lecturer below:`}
              </span>
            </div>
            <select
              value={lecturer.localUser}
              onChange={(e) => onSelectPreviewLecturer(e.target.value)}
              aria-label="Preview lecturer account"
              className="bg-surface-subtle border border-border-hairline rounded-[var(--radius-md)] px-3 py-1.5 text-xs font-semibold text-ink-primary focus:outline-none focus:ring-2 focus:ring-brand-red/30 min-w-[220px]"
            >
              {availablePreviewLecturers.map((l) => (
                <option key={l.localUser} value={l.localUser}>
                  {l.fullName} ({l.displayHandle || l.localUser})
                </option>
              ))}
            </select>
          </div>
        )}
      </SectionCard>

      {/* 4-column Summary Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-surface rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card) p-4 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between text-xs text-ink-muted font-medium">
            <span>Assigned Classes</span>
            <BookOpen className="w-4 h-4 text-ink-muted" />
          </div>
          <div>
            <div className="text-2xl font-bold font-mono tabular-nums text-ink-primary">
              {isLoading ? '—' : classes.length}
            </div>
            <p className="text-[11px] text-ink-muted mt-1">
              EGC &amp; GCS prefix in {term.termCode}
            </p>
          </div>
        </div>

        <div className="bg-surface rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card) p-4 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between text-xs text-ink-muted font-medium">
            <span>Enrolled Students</span>
            <Users className="w-4 h-4 text-ink-muted" />
          </div>
          <div>
            <div className="text-2xl font-bold font-mono tabular-nums text-ink-primary">
              {isLoading ? '—' : totalStudents}
            </div>
            <p className="text-[11px] text-ink-muted mt-1">
              Active students across your classes
            </p>
          </div>
        </div>

        <div className="bg-surface rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card) p-4 flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between text-xs text-ink-muted font-medium">
            <span>COD + Tutoring Hours</span>
            {isUnlocked ? (
              <CheckCircle2 className="w-4 h-4 text-status-completed" />
            ) : (
              <Lock className="w-4 h-4 text-status-warning" />
            )}
          </div>
          <div>
            <div className="flex items-baseline gap-1.5">
              <span
                className={`text-2xl font-bold font-mono tabular-nums ${
                  isUnlocked ? 'text-status-completed' : 'text-ink-primary'
                }`}
              >
                {formatHours(combinedCodTutoringHours)}
              </span>
              <span className="text-xs font-mono text-ink-muted">
                / {MIN_COD_TUTORING_HOURS}h required
              </span>
            </div>
            <div className="mt-2 h-1.5 w-full bg-surface-subtle rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  isUnlocked ? 'bg-status-completed' : 'bg-brand-navy'
                }`}
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <p className="text-[11px] text-ink-muted mt-1.5 font-mono tabular-nums">
              {payrollCycle.shortLabel} · COD {formatHours(codHours)}h · Tut {formatHours(tutoringHours)}h
            </p>
          </div>
        </div>

        <div className="bg-surface rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card) p-4 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between text-xs text-ink-muted font-medium">
            <span>Pending Approvals</span>
            <Clock className="w-4 h-4 text-ink-muted" />
          </div>
          <div>
            <div className="text-2xl font-bold font-mono tabular-nums text-ink-primary">
              {pendingBookingsCount}
            </div>
            <p className="text-[11px] text-ink-muted mt-1">
              Tutoring, COD &amp; logistics submitted
            </p>
          </div>
        </div>
      </div>

      {/* Assigned Classes Table (Half column, Recent Sessions, and Teaching Hours Confirmation card stay removed) */}
      <SectionCard padding="none" className="overflow-hidden">
        <div className="px-5 py-4 border-b border-border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-ink-primary">My EGC &amp; GCS Classes</h3>
            <p className="text-xs text-ink-muted mt-0.5">
              Automatically mapped from timetable (<span className="font-mono">sched_list</span>) and student rosters (<span className="font-mono">std_list</span>)
            </p>
          </div>
          <span className="text-xs font-mono text-ink-muted tabular-nums">
            {classes.length} class{classes.length === 1 ? '' : 'es'}
          </span>
        </div>

        {isLoading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-10 rounded-[var(--radius-sm)] bg-surface-subtle animate-pulse" />
            ))}
          </div>
        ) : classes.length === 0 ? (
          <div className="p-8">
            <EmptyState
              icon={<BookOpen className="w-5 h-5" />}
              title={`No EGC or GCS classes found in ${term.termCode}`}
              description="Try switching to another term using the filter in the top right bar, or contact the Academic Department if your timetable has not been synced yet."
              className="border-0 shadow-none py-6"
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-surface-subtle/70 border-b border-border-hairline text-ink-muted font-semibold">
                  <th className="px-5 py-3">Class</th>
                  <th className="px-4 py-3">Subject</th>
                  <th className="px-4 py-3 text-right">Students</th>
                  <th className="px-4 py-3 text-right">Sessions</th>
                  <th className="px-4 py-3">Period</th>
                  <th className="px-4 py-3">Report Progress</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-hairline">
                {classes.map((cls) => {
                  const prog = classReportProgress[cls.className];
                  return (
                  <tr key={cls.className} className="hover:bg-surface-subtle/40 transition-colors">
                    <td className="px-5 py-3.5 font-mono font-bold text-brand-navy whitespace-nowrap">
                      {cls.className}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="font-semibold text-ink-primary">{cls.subjectName}</div>
                      <div className="text-[11px] text-ink-muted mt-0.5 font-mono">
                        {cls.subjectCode}
                        {cls.coLecturerHandles.length > 1 && (
                          <span className="font-sans">
                            {' '}· Co-lecturers: {cls.coLecturerHandles.join(', ')}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono tabular-nums font-semibold text-ink-primary">
                      {cls.students.length}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono tabular-nums text-ink-secondary">
                      {cls.sessions.length}
                    </td>
                    <td className="px-4 py-3.5 font-mono tabular-nums text-ink-secondary whitespace-nowrap">
                      {cls.startDay ? formatDisplayDate(cls.startDay) : '—'} –{' '}
                      {cls.endDay ? formatDisplayDate(cls.endDay) : '—'}
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      {!prog ? (
                        <span className="text-[11px] text-ink-muted">—</span>
                      ) : prog.allComplete ? (
                        <button
                          type="button"
                          onClick={() => onNavigate('student-report', cls.className, prog.weekNumber)}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-status-completed hover:underline cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span className="font-mono">
                            W{prog.weekNumber}: {prog.done}/{prog.total}
                          </span>
                        </button>
                      ) : prog.isOverduePrior ? (
                        <button
                          type="button"
                          onClick={() => onNavigate('student-report', cls.className, prog.weekNumber)}
                          title={`Jump to ${prog.weekLabel}`}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-status-failed hover:underline cursor-pointer"
                        >
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            W{prog.weekNumber} overdue ({prog.done}/{prog.total})
                          </span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onNavigate('student-report', cls.className, prog.weekNumber)}
                          title={`Jump to ${prog.weekLabel}`}
                          className="inline-flex items-center gap-1 text-[11px] font-mono font-semibold text-status-warning hover:underline cursor-pointer"
                        >
                          <span>
                            W{prog.weekNumber}: {prog.done}/{prog.total}
                          </span>
                        </button>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onNavigate('student-report', cls.className, prog?.weekNumber)}
                          className="px-2.5 py-1 text-[11px] font-semibold text-ink-secondary hover:text-brand-navy hover:bg-surface-subtle rounded-[var(--radius-sm)] transition-colors inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Users className="w-3 h-3" />
                          <span>Students</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onNavigate('class-report', cls.className)}
                          className="px-2.5 py-1 text-[11px] font-semibold text-ink-secondary hover:text-brand-navy hover:bg-surface-subtle rounded-[var(--radius-sm)] transition-colors inline-flex items-center gap-1 cursor-pointer"
                        >
                          <MessageSquareText className="w-3 h-3" />
                          <span>Class</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onNavigate('attendance', cls.className)}
                          className="px-2.5 py-1 text-[11px] font-semibold text-ink-secondary hover:text-brand-navy hover:bg-surface-subtle rounded-[var(--radius-sm)] transition-colors inline-flex items-center gap-1 cursor-pointer"
                        >
                          <ClipboardCheck className="w-3 h-3" />
                          <span>Attendance</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>
    </div>
  );
};
