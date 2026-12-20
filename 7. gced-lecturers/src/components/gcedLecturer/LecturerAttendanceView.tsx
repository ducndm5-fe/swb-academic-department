/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState, useCallback } from 'react';
import * as XLSX from 'xlsx';
import {
  Search,
  Download,
  RefreshCw,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  AlertTriangle,
  ShieldAlert,
  CheckCircle2,
} from 'lucide-react';
import {
  GcedClassInfo,
  GcedTermOption,
  LecturerAttendanceStudent,
} from '../../types/gcedPortal';
import { loadLecturerAttendance } from '../../services/gcedPortalService';
import { Button, EmptyState, SectionCard } from '../ui';

type CalcMode = 'total_sessions' | 'taken_sessions';
type AlertFilter = 'ALL' | 'ALERT' | 'RED' | 'YELLOW' | 'NORMAL';

interface LecturerAttendanceViewProps {
  term: GcedTermOption;
  classes: GcedClassInfo[];
  initialClassName?: string;
}

function getLevel(pct: number): 'red' | 'yellow' | 'normal' {
  if (pct >= 25) return 'red';
  if (pct >= 20) return 'yellow';
  return 'normal';
}

export const LecturerAttendanceView: React.FC<LecturerAttendanceViewProps> = ({
  term,
  classes,
  initialClassName,
}) => {
  const [rows, setRows] = useState<LecturerAttendanceStudent[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [calcMode, setCalcMode] = useState<CalcMode>('total_sessions');
  const [classFilter, setClassFilter] = useState<string>(
    initialClassName && classes.some((c) => c.className === initialClassName)
      ? initialClassName
      : 'ALL'
  );
  const [alertFilter, setAlertFilter] = useState<AlertFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (initialClassName && classes.some((c) => c.className === initialClassName)) {
      setClassFilter(initialClassName);
    } else if (classFilter !== 'ALL' && !classes.some((c) => c.className === classFilter)) {
      setClassFilter('ALL');
    }
  }, [classes, initialClassName, classFilter]);

  const fetchAttendance = useCallback(async () => {
    if (classes.length === 0) {
      setRows([]);
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const data = await loadLecturerAttendance(term, classes);
      setRows(data);
    } catch (err: any) {
      setError(err?.message || 'Unable to load attendance records from Supabase.');
    } finally {
      setIsLoading(false);
    }
  }, [term, classes]);

  useEffect(() => {
    fetchAttendance();
  }, [fetchAttendance]);

  const getPct = useCallback(
    (r: LecturerAttendanceStudent) => (calcMode === 'taken_sessions' ? r.pctTaken : r.pctTotal),
    [calcMode]
  );

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rows
      .filter((r) => {
        if (classFilter !== 'ALL' && r.className !== classFilter) return false;
        const pct = getPct(r);
        const lvl = getLevel(pct);
        if (alertFilter === 'ALERT' && lvl === 'normal') return false;
        if (alertFilter === 'RED' && lvl !== 'red') return false;
        if (alertFilter === 'YELLOW' && lvl !== 'yellow') return false;
        if (alertFilter === 'NORMAL' && lvl !== 'normal') return false;
        if (q) {
          return (
            r.fullName.toLowerCase().includes(q) ||
            r.studentCode.toLowerCase().includes(q) ||
            r.studentLogin.toLowerCase().includes(q) ||
            r.className.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => getPct(b) - getPct(a));
  }, [rows, classFilter, alertFilter, searchQuery, getPct]);

  const stats = useMemo(() => {
    const scope = classFilter === 'ALL' ? rows : rows.filter((r) => r.className === classFilter);
    let red = 0;
    let yellow = 0;
    let normal = 0;
    for (const r of scope) {
      const lvl = getLevel(getPct(r));
      if (lvl === 'red') red++;
      else if (lvl === 'yellow') yellow++;
      else normal++;
    }
    return { total: scope.length, red, yellow, normal };
  }, [rows, classFilter, getPct]);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleExport = () => {
    const header = [
      'Student ID',
      'Full Name',
      'Class',
      'Subject',
      'Absent',
      'Present',
      'Taken',
      'Total Sessions',
      calcMode === 'taken_sessions' ? 'Absent % (Taken)' : 'Absent % (Total)',
      'Alert Level',
      'Absent Dates',
    ];
    const body = filtered.map((r) => {
      const pct = getPct(r);
      const lvl = getLevel(pct);
      return [
        r.studentCode,
        r.fullName,
        r.className,
        r.subjectName,
        r.absentCount,
        r.presentCount,
        r.takenCount,
        r.totalSessions,
        `${pct.toFixed(1)}%`,
        lvl === 'red' ? 'Critical (>=25%)' : lvl === 'yellow' ? 'Warning (20-24.9%)' : 'Normal',
        r.absentSessions.map((a) => `${a.dateDisplay} (${a.slotLabel})`).join('; '),
      ];
    });
    const ws = XLSX.utils.aoa_to_sheet([
      [`Attendance Review — GCED Lecturers (${term.termCode})`],
      [],
      header,
      ...body,
    ]);
    ws['!cols'] = [
      { wch: 14 },
      { wch: 26 },
      { wch: 16 },
      { wch: 24 },
      { wch: 8 },
      { wch: 8 },
      { wch: 8 },
      { wch: 14 },
      { wch: 16 },
      { wch: 18 },
      { wch: 45 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Attendance');
    XLSX.writeFile(wb, `GCED_Attendance_${term.termCode}.xlsx`);
  };

  if (classes.length === 0) {
    return (
      <EmptyState
        icon={<ClipboardCheck className="w-5 h-5" />}
        title={`No EGC/GCS classes assigned for ${term.termCode}`}
        description="Attendance Review automatically filters to the classes you teach in the selected term."
      />
    );
  }

  return (
    <div className="space-y-4">
      {/* Compact Stats Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-surface border border-border-hairline rounded-[var(--radius-lg)] p-4">
          <div className="text-[11px] font-semibold text-ink-muted">Student Enrollments</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-ink-primary mt-1">
            {stats.total}
          </div>
        </div>
        <div className="bg-surface border border-border-hairline rounded-[var(--radius-lg)] p-4">
          <div className="text-[11px] font-semibold text-status-failed flex items-center gap-1.5">
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>Critical (&ge; 25%)</span>
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-status-failed mt-1">
            {stats.red}
          </div>
        </div>
        <div className="bg-surface border border-border-hairline rounded-[var(--radius-lg)] p-4">
          <div className="text-[11px] font-semibold text-status-warning flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>Warning (20%–24.9%)</span>
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-status-warning mt-1">
            {stats.yellow}
          </div>
        </div>
        <div className="bg-surface border border-border-hairline rounded-[var(--radius-lg)] p-4">
          <div className="text-[11px] font-semibold text-status-completed flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Normal (&lt; 20%)</span>
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-status-completed mt-1">
            {stats.normal}
          </div>
        </div>
      </div>

      {/* Filters Toolbar */}
      <SectionCard padding="md">
        <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label htmlFor="att-class" className="block text-[11px] font-semibold text-ink-muted mb-1">
                Class
              </label>
              <select
                id="att-class"
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                className="bg-surface border border-border-hairline rounded-[var(--radius-md)] px-3 py-2 text-xs font-semibold font-mono text-ink-primary focus:outline-none focus:ring-2 focus:ring-brand-red/30 min-w-[180px]"
              >
                <option value="ALL">All My Classes ({classes.length})</option>
                {classes.map((c) => (
                  <option key={c.className} value={c.className}>
                    {c.className}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="text-[11px] font-semibold text-ink-muted mb-1">Absence Calculation</div>
              <div className="inline-flex items-center p-0.5 bg-surface-subtle border border-border-hairline rounded-[var(--radius-md)]">
                <button
                  type="button"
                  onClick={() => setCalcMode('total_sessions')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-[var(--radius-sm)] transition-colors whitespace-nowrap shrink-0 ${
                    calcMode === 'total_sessions'
                      ? 'bg-surface text-ink-primary shadow-xs'
                      : 'text-ink-muted hover:text-ink-primary'
                  }`}
                >
                  Total Sessions
                </button>
                <button
                  type="button"
                  onClick={() => setCalcMode('taken_sessions')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-[var(--radius-sm)] transition-colors whitespace-nowrap shrink-0 ${
                    calcMode === 'taken_sessions'
                      ? 'bg-surface text-ink-primary shadow-xs'
                      : 'text-ink-muted hover:text-ink-primary'
                  }`}
                >
                  Taken Only
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="att-alert" className="block text-[11px] font-semibold text-ink-muted mb-1">
                Alert Status
              </label>
              <select
                id="att-alert"
                value={alertFilter}
                onChange={(e) => setAlertFilter(e.target.value as AlertFilter)}
                className="bg-surface border border-border-hairline rounded-[var(--radius-md)] px-3 py-2 text-xs font-semibold text-ink-primary focus:outline-none focus:ring-2 focus:ring-brand-red/30"
              >
                <option value="ALL">All Students</option>
                <option value="ALERT">Alerts Only (&ge; 20%)</option>
                <option value="RED">Critical (&ge; 25%)</option>
                <option value="YELLOW">Warning (20%–24.9%)</option>
                <option value="NORMAL">Normal (&lt; 20%)</option>
              </select>
            </div>

            <div>
              <label htmlFor="att-search" className="block text-[11px] font-semibold text-ink-muted mb-1">
                Search
              </label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="att-search"
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Student name or ID…"
                  className="bg-surface border border-border-hairline rounded-[var(--radius-md)] pl-8 pr-3 py-2 text-xs text-ink-primary placeholder:text-ink-muted/70 focus:outline-none focus:ring-2 focus:ring-brand-red/30 w-48"
                />
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button variant="outline" onClick={fetchAttendance} disabled={isLoading}>
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Reload</span>
            </Button>
            <Button variant="outline" onClick={handleExport} disabled={filtered.length === 0}>
              <Download className="w-3.5 h-3.5" />
              <span>Export Excel</span>
            </Button>
          </div>
        </div>
      </SectionCard>

      {error && (
        <div role="alert" className="rounded-[var(--radius-md)] border border-status-failed-border bg-status-failed-bg px-4 py-3 text-xs text-status-failed">
          {error}
        </div>
      )}

      {/* Attendance Table */}
      <SectionCard padding="none" className="overflow-hidden">
        {isLoading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-11 rounded-[var(--radius-sm)] bg-surface-subtle animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-8">
            <EmptyState
              icon={<ClipboardCheck className="w-5 h-5" />}
              title="No attendance records match your filters"
              description={
                rows.length === 0
                  ? `No attendance rows were found in Supabase for your EGC/GCS classes in ${term.termCode}.`
                  : 'Try adjusting the class, alert status, or search filter.'
              }
              className="border-0 shadow-none py-6"
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-surface-subtle/80 border-b border-border-hairline text-ink-muted font-semibold">
                  <th className="px-4 py-3 w-10"></th>
                  <th className="px-3 py-3">Student</th>
                  <th className="px-4 py-3">Class</th>
                  <th className="px-3 py-3 text-right">Absent</th>
                  <th className="px-3 py-3 text-right">Present</th>
                  <th className="px-3 py-3 text-right">Taken / Total</th>
                  <th className="px-4 py-3 text-right">Absence Rate</th>
                  <th className="px-5 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-hairline">
                {filtered.map((r) => {
                  const pct = getPct(r);
                  const lvl = getLevel(pct);
                  const isOpen = expandedIds.has(r.id);

                  return (
                    <React.Fragment key={r.id}>
                      <tr
                        className="hover:bg-surface-subtle/40 transition-colors cursor-pointer"
                        onClick={() => toggleExpand(r.id)}
                      >
                        <td className="px-4 py-3 text-ink-muted">
                          {isOpen ? (
                            <ChevronDown className="w-4 h-4" />
                          ) : (
                            <ChevronRight className="w-4 h-4" />
                          )}
                        </td>
                        <td className="px-3 py-3">
                          <div className="font-semibold text-ink-primary">{r.fullName}</div>
                          <div className="text-[11px] font-mono text-ink-muted mt-0.5">
                            {r.studentCode}
                            {r.studentLogin ? ` · ${r.studentLogin}` : ''}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono font-bold text-brand-navy whitespace-nowrap">
                          {r.className}
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums font-bold text-ink-primary">
                          {r.absentCount}
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums text-ink-secondary">
                          {r.presentCount}
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums text-ink-secondary">
                          {r.takenCount} / {r.totalSessions}
                        </td>
                        <td
                          className={`px-4 py-3 text-right font-mono tabular-nums font-bold ${
                            lvl === 'red'
                              ? 'text-status-failed'
                              : lvl === 'yellow'
                              ? 'text-status-warning'
                              : 'text-status-completed'
                          }`}
                        >
                          {pct.toFixed(1)}%
                        </td>
                        <td className="px-5 py-3 whitespace-nowrap">
                          {lvl === 'red' ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-status-failed">
                              <ShieldAlert className="w-3.5 h-3.5" />
                              <span>Critical</span>
                            </span>
                          ) : lvl === 'yellow' ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-status-warning">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              <span>Warning</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 font-medium text-status-completed">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Normal</span>
                            </span>
                          )}
                        </td>
                      </tr>

                      {isOpen && (
                        <tr className="bg-surface-subtle/50">
                          <td colSpan={8} className="px-6 py-3.5">
                            {r.absentSessions.length === 0 ? (
                              <div className="text-xs text-ink-muted italic">
                                No recorded absences for this student.
                              </div>
                            ) : (
                              <div className="space-y-2">
                                <div className="text-[11px] font-bold text-ink-primary">
                                  Absent Session Details ({r.absentSessions.length})
                                </div>
                                <div className="overflow-x-auto">
                                  <table className="w-full text-left border-collapse text-[11px] bg-surface border border-border-hairline rounded-[var(--radius-sm)]">
                                    <thead>
                                      <tr className="bg-surface-subtle border-b border-border-hairline text-ink-muted font-semibold">
                                        <th className="px-3 py-1.5">Date</th>
                                        <th className="px-3 py-1.5">Slot</th>
                                        <th className="px-3 py-1.5">Room</th>
                                        <th className="px-3 py-1.5">Session</th>
                                        <th className="px-3 py-1.5">Note</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border-hairline">
                                      {r.absentSessions.map((a) => (
                                        <tr key={a.id}>
                                          <td className="px-3 py-1.5 font-mono tabular-nums text-ink-primary whitespace-nowrap">
                                            {a.dateDisplay}{' '}
                                            <span className="text-ink-muted">{a.dayOfWeek}</span>
                                          </td>
                                          <td className="px-3 py-1.5 font-mono text-ink-secondary whitespace-nowrap">
                                            {a.slotLabel}
                                          </td>
                                          <td className="px-3 py-1.5 font-mono text-ink-secondary whitespace-nowrap">
                                            {a.room || '—'}
                                          </td>
                                          <td className="px-3 py-1.5 text-ink-secondary">
                                            {a.sessionTitle || '—'}
                                          </td>
                                          <td className="px-3 py-1.5 text-ink-muted">
                                            {a.note || '—'}
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              </div>
                            )}
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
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
