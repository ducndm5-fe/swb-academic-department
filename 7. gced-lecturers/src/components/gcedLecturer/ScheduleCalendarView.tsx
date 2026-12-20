/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState, useEffect } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  CalendarDays,
  Clock,
  MapPin,
  Layers,
  BookOpenCheck,
  Users,
} from 'lucide-react';
import {
  GcedClassInfo,
  GcedScheduleItem,
  GcedTermOption,
  TutoringBookingRecord,
} from '../../types/gcedPortal';
import {
  formatDisplayDate,
  formatHours,
  getSlotTimeRange,
  getTodayIso,
  toIsoDate,
} from '../../utils/gcedPortalHelpers';
import { Button, ModalShell, SectionCard } from '../ui';

const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

interface CalendarClassEvent {
  type: 'class';
  id: string;
  date: string;
  className: string;
  subjectName: string;
  slot: string;
  timeRange: string;
  sortMinutes: number;
  room: string;
  desc?: string;
  raw: GcedScheduleItem;
}

interface CalendarTutoringEvent {
  type: 'tutoring';
  id: string;
  date: string;
  className: string;
  timeRange: string;
  sortMinutes: number;
  room: string;
  topic: string;
  hours: number;
  status: TutoringBookingRecord['status'];
  audienceLabel: string;
  raw: TutoringBookingRecord;
}

type CalendarEvent = CalendarClassEvent | CalendarTutoringEvent;

interface ScheduleCalendarViewProps {
  term: GcedTermOption;
  classes: GcedClassInfo[];
  tutoringBookings: TutoringBookingRecord[];
  isLoading: boolean;
}

function toSortMins(timeStr?: string | null): number {
  if (!timeStr) return 9999;
  const match = String(timeStr).match(/^(\d{1,2}):(\d{2})/);
  if (!match) return 9999;
  return Number(match[1]) * 60 + Number(match[2]);
}

export const ScheduleCalendarView: React.FC<ScheduleCalendarViewProps> = ({
  term,
  classes,
  tutoringBookings,
  isLoading,
}) => {
  const todayIso = useMemo(() => getTodayIso(), []);
  const [selectedClassFilter, setSelectedClassFilter] = useState<string>('ALL');

  // Toggleable calendar display layers
  const [showSlotLayer, setShowSlotLayer] = useState(true);
  const [showTimeLayer, setShowTimeLayer] = useState(true);
  const [showRoomLayer, setShowRoomLayer] = useState(true);
  const [showTutoringLayer, setShowTutoringLayer] = useState(true);

  const [selectedDayIso, setSelectedDayIso] = useState<string | null>(null);

  const classMap = useMemo(() => {
    const map = new Map<string, GcedClassInfo>();
    for (const c of classes) map.set(c.className, c);
    return map;
  }, [classes]);

  // Flatten all lecturer teaching sessions + tutoring bookings
  const allEvents = useMemo<CalendarEvent[]>(() => {
    const items: CalendarEvent[] = [];

    for (const cls of classes) {
      if (selectedClassFilter !== 'ALL' && cls.className !== selectedClassFilter) continue;
      for (const s of cls.sessions) {
        const d = toIsoDate(s.date);
        if (!d) continue;
        const range = getSlotTimeRange(s.slot);
        items.push({
          type: 'class',
          id: `cls-${s.id}`,
          date: d,
          className: s.className,
          subjectName: cls.subjectName,
          slot: s.slot || 'TBD',
          timeRange: range?.timeLabel || '',
          sortMinutes: range ? toSortMins(range.startTime) : 9999,
          room: s.room || '—',
          desc: s.desc || s.lecSequence || '',
          raw: s,
        });
      }
    }

    if (showTutoringLayer) {
      for (const t of tutoringBookings) {
        if (t.status === 'rejected') continue;
        if (selectedClassFilter !== 'ALL' && t.class_name !== selectedClassFilter) continue;
        const d = toIsoDate(t.booking_date);
        if (!d) continue;
        items.push({
          type: 'tutoring',
          id: `tut-${t.id || `${d}-${t.time_from}`}`,
          date: d,
          className: t.class_name,
          timeRange: `${t.time_from}–${t.time_to}`,
          sortMinutes: toSortMins(t.time_from),
          room: t.room_location || '—',
          topic: t.topic || 'Tutoring session',
          hours: Number(t.total_hours) || 0,
          status: t.status,
          audienceLabel:
            t.scope_type === 'full_class'
              ? 'Full class'
              : `${t.selected_students?.length || 0} student(s)`,
          raw: t,
        });
      }
    }

    items.sort((a, b) => a.sortMinutes - b.sortMinutes);
    return items;
  }, [classes, tutoringBookings, selectedClassFilter, showTutoringLayer]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const ev of allEvents) {
      if (!map.has(ev.date)) map.set(ev.date, []);
      map.get(ev.date)!.push(ev);
    }
    return map;
  }, [allEvents]);

  // Smart initial month: today's month if it has events, else the first month with events
  const [cursorYearMonth, setCursorYearMonth] = useState<{ year: number; month: number }>(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });

  useEffect(() => {
    const currentPrefix = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;
    const hasCurrentMonth = allEvents.some((e) => e.date.startsWith(currentPrefix));
    if (hasCurrentMonth) {
      const now = new Date();
      setCursorYearMonth({ year: now.getFullYear(), month: now.getMonth() });
      return;
    }
    const sortedDates = allEvents.map((e) => e.date).sort();
    if (sortedDates.length > 0) {
      const [y, m] = sortedDates[0].split('-').map(Number);
      if (y && m) setCursorYearMonth({ year: y, month: m - 1 });
    }
  }, [term.termCode]); // eslint-disable-line react-hooks/exhaustive-deps

  const { year, month } = cursorYearMonth;

  const calendarDays = useMemo(() => {
    const firstOfMonth = new Date(year, month, 1);
    const lastOfMonth = new Date(year, month + 1, 0);
    // Monday-first offset: Sun(0) -> 6, Mon(1) -> 0, ...
    const startOffset = (firstOfMonth.getDay() + 6) % 7;
    const totalDays = lastOfMonth.getDate();

    const cells: { iso: string; dayNum: number; inMonth: boolean; isWeekend: boolean }[] = [];

    // Leading days from previous month
    for (let i = startOffset - 1; i >= 0; i--) {
      const d = new Date(year, month, -i);
      const iso = toIsoDate(d);
      const dow = d.getDay();
      cells.push({
        iso,
        dayNum: d.getDate(),
        inMonth: false,
        isWeekend: dow === 0 || dow === 6,
      });
    }

    // Current month days
    for (let day = 1; day <= totalDays; day++) {
      const d = new Date(year, month, day);
      const iso = toIsoDate(d);
      const dow = d.getDay();
      cells.push({
        iso,
        dayNum: day,
        inMonth: true,
        isWeekend: dow === 0 || dow === 6,
      });
    }

    // Trailing days to complete the final week row
    while (cells.length % 7 !== 0) {
      const trailingIdx = cells.length - startOffset - totalDays + 1;
      const d = new Date(year, month + 1, trailingIdx);
      const iso = toIsoDate(d);
      const dow = d.getDay();
      cells.push({
        iso,
        dayNum: d.getDate(),
        inMonth: false,
        isWeekend: dow === 0 || dow === 6,
      });
    }

    return cells;
  }, [year, month]);

  const monthStats = useMemo(() => {
    const prefix = `${year}-${String(month + 1).padStart(2, '0')}`;
    const inMonth = allEvents.filter((e) => e.date.startsWith(prefix));
    const classCount = inMonth.filter((e) => e.type === 'class').length;
    const tutEvents = inMonth.filter((e): e is CalendarTutoringEvent => e.type === 'tutoring');
    const tutHours = tutEvents.reduce((sum, t) => sum + t.hours, 0);
    return { classCount, tutCount: tutEvents.length, tutHours };
  }, [allEvents, year, month]);

  const goPrevMonth = () => {
    setCursorYearMonth((prev) => {
      const d = new Date(prev.year, prev.month - 1, 1);
      return { year: d.getFullYear(), month: d.getMonth() };
    });
  };

  const goNextMonth = () => {
    setCursorYearMonth((prev) => {
      const d = new Date(prev.year, prev.month + 1, 1);
      return { year: d.getFullYear(), month: d.getMonth() };
    });
  };

  const goToday = () => {
    const now = new Date();
    setCursorYearMonth({ year: now.getFullYear(), month: now.getMonth() });
  };

  const selectedDayEvents = selectedDayIso ? eventsByDate.get(selectedDayIso) || [] : [];

  return (
    <div className="space-y-4">
      {/* Top Controls & Layers Toolbar */}
      <SectionCard padding="md">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          {/* Month navigation */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center rounded-[var(--radius-md)] border border-border-hairline bg-surface overflow-hidden">
              <button
                type="button"
                onClick={goPrevMonth}
                aria-label="Previous month"
                className="p-2 text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <div className="px-4 py-1.5 text-sm font-bold text-ink-primary min-w-[165px] text-center border-x border-border-hairline">
                {MONTH_NAMES[month]} {year}
              </div>
              <button
                type="button"
                onClick={goNextMonth}
                aria-label="Next month"
                className="p-2 text-ink-secondary hover:bg-surface-subtle hover:text-ink-primary transition-colors cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <Button variant="outline" size="sm" onClick={goToday}>
              Today
            </Button>

            <select
              value={selectedClassFilter}
              onChange={(e) => setSelectedClassFilter(e.target.value)}
              aria-label="Filter by class"
              className="bg-surface border border-border-hairline rounded-[var(--radius-md)] px-3 py-1.5 text-xs font-mono font-semibold text-ink-primary focus:outline-none focus:ring-2 focus:ring-brand-red/30"
            >
              <option value="ALL">All classes ({classes.length})</option>
              {classes.map((c) => (
                <option key={c.className} value={c.className}>
                  {c.className}
                </option>
              ))}
            </select>
          </div>

          {/* Toggleable Layers */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-ink-muted mr-1">
              <Layers className="w-3.5 h-3.5" />
              <span>Layers:</span>
            </span>

            <button
              type="button"
              onClick={() => setShowSlotLayer((v) => !v)}
              className={`px-2.5 py-1 rounded-[var(--radius-sm)] text-[11px] font-semibold border transition-colors cursor-pointer ${
                showSlotLayer
                  ? 'bg-brand-navy text-white border-brand-navy'
                  : 'bg-surface text-ink-muted border-border-hairline hover:bg-surface-subtle'
              }`}
            >
              Slot
            </button>

            <button
              type="button"
              onClick={() => setShowTimeLayer((v) => !v)}
              className={`px-2.5 py-1 rounded-[var(--radius-sm)] text-[11px] font-semibold border transition-colors cursor-pointer ${
                showTimeLayer
                  ? 'bg-brand-navy text-white border-brand-navy'
                  : 'bg-surface text-ink-muted border-border-hairline hover:bg-surface-subtle'
              }`}
            >
              Time
            </button>

            <button
              type="button"
              onClick={() => setShowRoomLayer((v) => !v)}
              className={`px-2.5 py-1 rounded-[var(--radius-sm)] text-[11px] font-semibold border transition-colors cursor-pointer ${
                showRoomLayer
                  ? 'bg-brand-navy text-white border-brand-navy'
                  : 'bg-surface text-ink-muted border-border-hairline hover:bg-surface-subtle'
              }`}
            >
              Room
            </button>

            <button
              type="button"
              onClick={() => setShowTutoringLayer((v) => !v)}
              className={`px-2.5 py-1 rounded-[var(--radius-sm)] text-[11px] font-semibold border transition-colors cursor-pointer ${
                showTutoringLayer
                  ? 'bg-emerald-700 text-white border-emerald-700'
                  : 'bg-surface text-ink-muted border-border-hairline hover:bg-surface-subtle'
              }`}
            >
              Tutoring Bookings
            </button>
          </div>
        </div>

        {/* Summary row & legend */}
        <div className="mt-3 pt-3 border-t border-border-hairline flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-brand-navy inline-block" />
              <span>Class Session ({monthStats.classCount} in month)</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600 inline-block" />
              <span>
                Tutoring Booking ({monthStats.tutCount} session{monthStats.tutCount === 1 ? '' : 's'}
                {monthStats.tutHours > 0 ? ` · ${formatHours(monthStats.tutHours)}h` : ''})
              </span>
            </span>
          </div>
          <span className="text-[11px]">
            Term <strong className="font-mono text-ink-primary">{term.termCode}</strong> · Click any day to view details
          </span>
        </div>
      </SectionCard>

      {/* Monthly Calendar Grid */}
      <SectionCard padding="none" className="overflow-hidden">
        {isLoading ? (
          <div className="p-8 space-y-3">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-24 rounded-[var(--radius-sm)] bg-surface-subtle animate-pulse" />
            ))}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <div className="min-w-[820px]">
              {/* Day-of-week Header */}
              <div className="grid grid-cols-7 border-b border-border-hairline bg-surface-subtle/80">
                {WEEKDAY_LABELS.map((wd, idx) => (
                  <div
                    key={wd}
                    className={`px-3 py-2.5 text-[11px] font-bold tracking-wide text-center border-r last:border-r-0 border-border-hairline ${
                      idx >= 5 ? 'text-ink-muted' : 'text-ink-primary'
                    }`}
                  >
                    {wd}
                  </div>
                ))}
              </div>

              {/* Calendar Day Cells */}
              <div className="grid grid-cols-7 divide-x divide-y divide-border-hairline">
                {calendarDays.map((cell) => {
                  const dayEvents = eventsByDate.get(cell.iso) || [];
                  const isToday = cell.iso === todayIso;
                  const maxVisible = 3;
                  const overflowCount = Math.max(0, dayEvents.length - maxVisible);

                  return (
                    <div
                      key={cell.iso}
                      onClick={() => dayEvents.length > 0 && setSelectedDayIso(cell.iso)}
                      className={`min-h-[124px] p-2 flex flex-col transition-colors ${
                        dayEvents.length > 0 ? 'cursor-pointer hover:bg-blue-50/30' : ''
                      } ${
                        !cell.inMonth
                          ? 'bg-surface-subtle/50 text-ink-muted/60'
                          : cell.isWeekend
                            ? 'bg-surface-subtle/25'
                            : 'bg-surface'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1.5">
                        <span
                          className={`inline-flex items-center justify-center w-6 h-6 text-[11px] font-mono tabular-nums rounded-full ${
                            isToday
                              ? 'bg-brand-red text-white font-bold'
                              : cell.inMonth
                                ? 'font-semibold text-ink-primary'
                                : 'text-ink-muted/70'
                          }`}
                        >
                          {cell.dayNum}
                        </span>
                        {dayEvents.length > 0 && (
                          <span className="text-[10px] font-mono text-ink-muted tabular-nums">
                            {dayEvents.length}
                          </span>
                        )}
                      </div>

                      <div className="space-y-1 flex-1">
                        {dayEvents.slice(0, maxVisible).map((ev) => {
                          if (ev.type === 'tutoring') {
                            return (
                              <div
                                key={ev.id}
                                className="px-1.5 py-1 rounded-[var(--radius-sm)] bg-emerald-50 border border-emerald-200 border-l-2 border-l-emerald-600 text-[10.5px] leading-tight"
                              >
                                <div className="font-bold text-emerald-900 truncate flex items-center gap-1">
                                  <BookOpenCheck className="w-2.5 h-2.5 shrink-0" />
                                  <span className="truncate">Tutor · {ev.className}</span>
                                </div>
                                {showTimeLayer && (
                                  <div className="font-mono text-[10px] text-emerald-800/90 tabular-nums">
                                    {ev.timeRange}
                                  </div>
                                )}
                                {showRoomLayer && ev.room && ev.room !== '—' && (
                                  <div className="text-[9.5px] text-emerald-800/80 truncate">
                                    {ev.room}
                                  </div>
                                )}
                              </div>
                            );
                          }

                          return (
                            <div
                              key={ev.id}
                              className="px-1.5 py-1 rounded-[var(--radius-sm)] bg-slate-50 border border-slate-200 border-l-2 border-l-brand-navy text-[10.5px] leading-tight"
                            >
                              <div className="font-mono font-bold text-brand-navy truncate flex items-center justify-between gap-1">
                                <span className="truncate">{ev.className}</span>
                                {showSlotLayer && (
                                  <span className="text-[9.5px] font-semibold text-ink-secondary shrink-0">
                                    {ev.slot}
                                  </span>
                                )}
                              </div>
                              {showTimeLayer && ev.timeRange && (
                                <div className="font-mono text-[10px] text-ink-secondary tabular-nums">
                                  {ev.timeRange}
                                </div>
                              )}
                              {showRoomLayer && ev.room && ev.room !== '—' && (
                                <div className="text-[9.5px] text-ink-muted truncate">
                                  {ev.room}
                                </div>
                              )}
                            </div>
                          );
                        })}

                        {overflowCount > 0 && (
                          <div className="text-[10px] font-semibold text-brand-navy pl-1 pt-0.5">
                            +{overflowCount} more
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </SectionCard>

      {/* Day Detail Modal */}
      <ModalShell
        isOpen={Boolean(selectedDayIso)}
        onClose={() => setSelectedDayIso(null)}
        title={selectedDayIso ? `Schedule — ${formatDisplayDate(selectedDayIso)}` : 'Schedule Details'}
        subtitle={`${selectedDayEvents.length} scheduled item${selectedDayEvents.length === 1 ? '' : 's'}`}
        icon={<CalendarDays className="w-4 h-4 text-brand-navy" />}
        maxWidthClass="max-w-lg"
        footer={
          <Button variant="outline" onClick={() => setSelectedDayIso(null)}>
            Close
          </Button>
        }
      >
        <div className="space-y-2.5 text-xs">
          {selectedDayEvents.map((ev) => {
            if (ev.type === 'tutoring') {
              return (
                <div
                  key={ev.id}
                  className="p-3 rounded-[var(--radius-md)] bg-emerald-50/70 border border-emerald-200 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-emerald-900 inline-flex items-center gap-1.5">
                      <BookOpenCheck className="w-3.5 h-3.5" />
                      <span>Tutoring · {ev.className}</span>
                    </span>
                    <span className="text-[10.5px] font-mono font-semibold text-emerald-800 uppercase">
                      {ev.status.replace('_', ' ')}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-emerald-900/90">
                    <span className="inline-flex items-center gap-1 font-mono">
                      <Clock className="w-3 h-3" />
                      {ev.timeRange} ({formatHours(ev.hours)}h)
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3 h-3" />
                      {ev.room}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Users className="w-3 h-3" />
                      {ev.audienceLabel}
                    </span>
                  </div>
                  <p className="text-[11px] text-emerald-950 pt-0.5">{ev.topic}</p>
                </div>
              );
            }

            const clsInfo = classMap.get(ev.className);
            return (
              <div
                key={ev.id}
                className="p-3 rounded-[var(--radius-md)] bg-surface-subtle/60 border border-border-hairline space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-brand-navy">{ev.className}</span>
                  <span className="text-[11px] font-mono font-semibold text-ink-secondary">
                    Slot {ev.slot}
                  </span>
                </div>
                <div className="font-medium text-ink-primary">{ev.subjectName}</div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-secondary">
                  {ev.timeRange && (
                    <span className="inline-flex items-center gap-1 font-mono">
                      <Clock className="w-3 h-3" />
                      {ev.timeRange}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3 h-3" />
                    {ev.room}
                  </span>
                  {clsInfo && (
                    <span className="inline-flex items-center gap-1">
                      <Users className="w-3 h-3" />
                      {clsInfo.students.length} students
                    </span>
                  )}
                </div>
                {ev.desc && <p className="text-[11px] text-ink-muted">{ev.desc}</p>}
              </div>
            );
          })}
        </div>
      </ModalShell>
    </div>
  );
};
