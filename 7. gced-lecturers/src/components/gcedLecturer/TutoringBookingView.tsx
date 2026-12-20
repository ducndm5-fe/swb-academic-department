/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import {
  Send,
  Save,
  Lock,
  Trash2,
  Edit3,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Database,
  BookOpenCheck,
} from 'lucide-react';
import {
  CodBookingRecord,
  GcedClassInfo,
  GcedLecturerProfile,
  GcedScheduleItem,
  GcedTermOption,
  RequestStatus,
  TutoringBookingRecord,
  TutoringStudentRef,
} from '../../types/gcedPortal';
import {
  deleteTutoringDraft,
  saveTutoringBooking,
} from '../../services/gcedPortalService';
import {
  computeHoursBetween,
  findLecturerScheduleConflicts,
  formatDisplayDate,
  formatHours,
  getTodayIso,
  TUTORING_ROOM_OPTIONS,
} from '../../utils/gcedPortalHelpers';
import { FIXED_SLOTS } from '../../utils/reschedule/constants';
import { Button, SectionCard } from '../ui';

const STATUS_META: Record<RequestStatus, { label: string; color: string }> = {
  draft: { label: 'Draft (Editable)', color: 'text-ink-secondary' },
  pending_approval: { label: 'Pending Approval (Locked)', color: 'text-status-warning' },
  approved: { label: 'Approved (Locked)', color: 'text-status-completed' },
  rejected: { label: 'Rejected (Locked)', color: 'text-status-failed' },
};

interface TutoringBookingViewProps {
  term: GcedTermOption;
  lecturer: GcedLecturerProfile;
  classes: GcedClassInfo[];
  allTermSessions: GcedScheduleItem[];
  bookings: TutoringBookingRecord[];
  allTutoringBookings: TutoringBookingRecord[];
  allCodBookings: CodBookingRecord[];
  onReloadBookings: () => Promise<void>;
  tableMissing: boolean;
  onTableMissing: () => void;
  onOpenSqlModal: () => void;
  userEmail?: string;
}

function getSlotOverlaps(
  room: string,
  date: string,
  timeFrom: string,
  timeTo: string,
  sessions: GcedScheduleItem[]
): GcedScheduleItem[] {
  if (!room || !date || !timeFrom || !timeTo) return [];
  const normRoom = room.trim().toUpperCase();
  if (normRoom.includes('ONLINE') || normRoom.includes('OTHER')) return [];

  const toMins = (t: string) => {
    const [h, m] = t.split(':').map(Number);
    return h * 60 + m;
  };
  const startMin = toMins(timeFrom);
  const endMin = toMins(timeTo);
  if (endMin <= startMin) return [];

  return sessions.filter((s) => {
    if (s.date !== date) return false;
    if (s.room.trim().toUpperCase() !== normRoom) return false;
    const matchedSlotNums = (s.slot.match(/\d+/g) || []).map(Number);
    if (matchedSlotNums.length === 0) return false;
    const minSlot = Math.min(...matchedSlotNums);
    const maxSlot = Math.max(...matchedSlotNums);
    const sDefStart = FIXED_SLOTS.find((f) => f.id === minSlot);
    const sDefEnd = FIXED_SLOTS.find((f) => f.id === maxSlot);
    if (!sDefStart || !sDefEnd) return false;
    const sStart = toMins(sDefStart.startTime);
    const sEnd = toMins(sDefEnd.endTime);
    return startMin < sEnd && endMin > sStart;
  });
}

export const TutoringBookingView: React.FC<TutoringBookingViewProps> = ({
  term,
  lecturer,
  classes,
  allTermSessions,
  bookings,
  allTutoringBookings,
  allCodBookings,
  onReloadBookings,
  tableMissing,
  onTableMissing,
  onOpenSqlModal,
  userEmail,
}) => {
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [bookingDate, setBookingDate] = useState<string>(getTodayIso());
  const [timeFrom, setTimeFrom] = useState<string>('13:00');
  const [timeTo, setTimeTo] = useState<string>('15:00');
  const [roomLocation, setRoomLocation] = useState<string>(TUTORING_ROOM_OPTIONS[0]);
  const [scopeType, setScopeType] = useState<'full_class' | 'by_students'>('full_class');
  const [className, setClassName] = useState<string>(classes[0]?.className || '');
  const [selectedStudentKeys, setSelectedStudentKeys] = useState<string[]>([]);
  const [topic, setTopic] = useState<string>('');
  const [notes, setNotes] = useState<string>('');

  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const totalHours = useMemo(() => computeHoursBetween(timeFrom, timeTo), [timeFrom, timeTo]);

  const activeClass = useMemo(
    () => classes.find((c) => c.className === className) || null,
    [classes, className]
  );

  const lecturerSessions = useMemo(
    () => classes.flatMap((c) => c.sessions),
    [classes]
  );

  const scheduleConflicts = useMemo(
    () =>
      findLecturerScheduleConflicts({
        date: bookingDate,
        timeFrom,
        timeTo,
        lecturerSessions,
        tutoringBookings: allTutoringBookings,
        codBookings: allCodBookings,
        excludeTutoringId: editingId,
      }),
    [bookingDate, timeFrom, timeTo, lecturerSessions, allTutoringBookings, allCodBookings, editingId]
  );

  const roomConflicts = useMemo(
    () => getSlotOverlaps(roomLocation, bookingDate, timeFrom, timeTo, allTermSessions),
    [roomLocation, bookingDate, timeFrom, timeTo, allTermSessions]
  );

  const submittedHoursTotal = useMemo(
    () =>
      bookings
        .filter((b) => b.status === 'pending_approval' || b.status === 'approved')
        .reduce((sum, b) => sum + (Number(b.total_hours) || 0), 0),
    [bookings]
  );

  const resetForm = () => {
    setEditingId(undefined);
    setBookingDate(getTodayIso());
    setTimeFrom('13:00');
    setTimeTo('15:00');
    setRoomLocation(TUTORING_ROOM_OPTIONS[0]);
    setScopeType('full_class');
    setClassName(classes[0]?.className || '');
    setSelectedStudentKeys([]);
    setTopic('');
    setNotes('');
  };

  const toggleStudent = (studentKey: string) => {
    setSelectedStudentKeys((prev) =>
      prev.includes(studentKey) ? prev.filter((k) => k !== studentKey) : [...prev, studentKey]
    );
  };

  const handleSubmit = async (targetStatus: 'draft' | 'pending_approval') => {
    setFeedback(null);

    if (!bookingDate) {
      setFeedback({ type: 'error', text: 'Please select a tutoring date.' });
      return;
    }
    if (totalHours <= 0) {
      setFeedback({ type: 'error', text: 'End time must be after start time.' });
      return;
    }
    if (scheduleConflicts.length > 0) {
      setFeedback({
        type: 'error',
        text: `Time conflict detected with ${scheduleConflicts[0].label} (${scheduleConflicts[0].timeRange}). Please choose a non-overlapping time slot.`,
      });
      return;
    }
    if (!className.trim()) {
      setFeedback({ type: 'error', text: 'Please select or enter a class name.' });
      return;
    }
    if (scopeType === 'by_students' && selectedStudentKeys.length === 0) {
      setFeedback({
        type: 'error',
        text: 'Select at least one student when booking by students.',
      });
      return;
    }
    if (!topic.trim()) {
      setFeedback({ type: 'error', text: 'Please enter the tutoring topic.' });
      return;
    }

    const selectedStudents: TutoringStudentRef[] =
      scopeType === 'by_students' && activeClass
        ? activeClass.students
            .filter((s) => selectedStudentKeys.includes(s.studentKey))
            .map((s) => ({
              student_code: s.studentCode,
              student_login: s.studentLogin,
              name: s.fullName,
            }))
        : [];

    setIsSaving(true);
    try {
      const res = await saveTutoringBooking({
        id: editingId,
        term_code: term.termCode,
        semester: term.semester,
        year: term.year,
        lecturer_user: lecturer.displayHandle || lecturer.localUser,
        lecturer_name: lecturer.fullName,
        lecturer_email: userEmail || lecturer.emailFpt || undefined,
        booking_date: bookingDate,
        time_from: timeFrom,
        time_to: timeTo,
        total_hours: totalHours,
        room_location: roomLocation,
        scope_type: scopeType,
        class_name: className.trim(),
        selected_students: selectedStudents,
        topic: topic.trim(),
        notes: notes.trim(),
        status: targetStatus,
      });

      if (!res.success) {
        setFeedback({ type: 'error', text: res.error || 'Could not save tutoring booking.' });
        return;
      }

      if (res.tableMissing) onTableMissing();
      setFeedback({
        type: 'success',
        text:
          targetStatus === 'pending_approval'
            ? `Tutoring booking (${formatHours(totalHours)}h) sent for approval and locked from further edits.`
            : `Tutoring draft (${formatHours(totalHours)}h) saved.`,
      });
      resetForm();
      await onReloadBookings();
    } finally {
      setIsSaving(false);
    }
  };

  const handleEditDraft = (row: TutoringBookingRecord) => {
    if (row.status !== 'draft') return;
    setEditingId(row.id);
    setBookingDate(row.booking_date);
    setTimeFrom(row.time_from);
    setTimeTo(row.time_to);
    setRoomLocation(row.room_location);
    setScopeType(row.scope_type);
    setClassName(row.class_name);
    setSelectedStudentKeys(
      (row.selected_students || []).map((s) =>
        s.student_code && s.student_code !== '—'
          ? s.student_code
          : s.student_login.toUpperCase()
      )
    );
    setTopic(row.topic);
    setNotes(row.notes || '');
    setFeedback(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDeleteDraft = async (row: TutoringBookingRecord) => {
    if (row.status !== 'draft' || !row.id) return;
    const res = await deleteTutoringDraft(lecturer.localUser, row.id);
    if (res.success) {
      if (editingId === row.id) resetForm();
      await onReloadBookings();
    } else {
      setFeedback({ type: 'error', text: res.error || 'Could not delete draft.' });
    }
  };

  return (
    <div className="space-y-6">
      {tableMissing && (
        <div className="rounded-[var(--radius-md)] border border-status-warning-border bg-status-warning-bg px-4 py-3 text-xs text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2">
            <Database className="w-4 h-4 text-status-warning shrink-0 mt-0.5" />
            <span>
              Table <span className="font-mono font-semibold">gced_tutoring_bookings</span> is not yet created in Supabase. Bookings are temporarily stored locally until your admin runs the SQL migration.
            </span>
          </div>
          <Button variant="outline" size="sm" onClick={onOpenSqlModal} className="whitespace-nowrap shrink-0">
            View SQL Setup
          </Button>
        </div>
      )}

      {/* Booking Form */}
      <SectionCard padding="lg">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 mb-5 border-b border-border-hairline">
          <div>
            <h2 className="text-base font-bold text-ink-primary flex items-center gap-2">
              <BookOpenCheck className="w-4 h-4 text-brand-red" />
              <span>{editingId ? 'Edit Tutoring Draft' : 'New Tutoring Booking'}</span>
            </h2>
            <p className="text-xs text-ink-muted mt-0.5">
              Once sent for approval, bookings are permanently locked and cannot be edited, deleted, or cancelled.
            </p>
          </div>
          <div className="text-xs font-mono tabular-nums text-ink-secondary">
            Submitted in {term.termCode}: <strong className="text-ink-primary">{formatHours(submittedHoursTotal)}h</strong>
          </div>
        </div>

        {feedback && (
          <div
            role="status"
            className={`mb-5 rounded-[var(--radius-md)] border px-4 py-2.5 text-xs flex items-center gap-2 ${
              feedback.type === 'success'
                ? 'bg-status-completed-bg border-status-completed-border text-status-completed'
                : 'bg-status-failed-bg border-status-failed-border text-status-failed'
            }`}
          >
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span className="font-medium">{feedback.text}</span>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label htmlFor="tut-date" className="block text-xs font-semibold text-ink-primary mb-1.5">
              Date
            </label>
            <input
              id="tut-date"
              type="date"
              value={bookingDate}
              onChange={(e) => setBookingDate(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono bg-surface border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-brand-red/30"
            />
          </div>

          <div>
            <label htmlFor="tut-from" className="block text-xs font-semibold text-ink-primary mb-1.5">
              Time From
            </label>
            <input
              id="tut-from"
              type="time"
              value={timeFrom}
              onChange={(e) => setTimeFrom(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono bg-surface border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-brand-red/30"
            />
          </div>

          <div>
            <label htmlFor="tut-to" className="block text-xs font-semibold text-ink-primary mb-1.5">
              Time To
            </label>
            <input
              id="tut-to"
              type="time"
              value={timeTo}
              onChange={(e) => setTimeTo(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono bg-surface border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-brand-red/30"
            />
          </div>

          <div>
            <div className="block text-xs font-semibold text-ink-primary mb-1.5">Total Hours</div>
            <div
              className={`h-[34px] px-3 flex items-center gap-2 rounded-[var(--radius-md)] border font-mono tabular-nums text-xs font-bold ${
                totalHours > 0
                  ? 'bg-surface-subtle border-border-hairline text-brand-navy'
                  : 'bg-status-failed-bg border-status-failed-border text-status-failed'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>{totalHours > 0 ? `${formatHours(totalHours)} hour${totalHours === 1 ? '' : 's'}` : 'Invalid range'}</span>
            </div>
          </div>
        </div>

        {scheduleConflicts.length > 0 && (
          <div
            role="alert"
            className="mt-4 rounded-[var(--radius-md)] border border-status-failed-border bg-status-failed-bg px-4 py-3 text-xs text-status-failed space-y-1"
          >
            <div className="font-bold flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>Schedule Conflict Detected ({scheduleConflicts.length}) — Booking blocked</span>
            </div>
            <ul className="list-disc list-inside space-y-0.5 pl-1 text-[11px]">
              {scheduleConflicts.map((c, idx) => (
                <li key={idx}>
                  <strong>{c.label}</strong> · <span className="font-mono">{c.timeRange}</span> ({c.detail})
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mt-4">
          <div>
            <label htmlFor="tut-room" className="block text-xs font-semibold text-ink-primary mb-1.5">
              Room / Location
            </label>
            <select
              id="tut-room"
              value={roomLocation}
              onChange={(e) => setRoomLocation(e.target.value)}
              className="w-full px-3 py-2 text-xs font-medium bg-surface border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-brand-red/30"
            >
              {TUTORING_ROOM_OPTIONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            {roomConflicts.length > 0 && (
              <p className="mt-1.5 text-[11px] text-status-warning flex items-start gap-1">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>
                  Conflict notice: {roomLocation} has scheduled class {roomConflicts[0].className} (Slot {roomConflicts[0].slot}) on {formatDisplayDate(bookingDate)}.
                </span>
              </p>
            )}
          </div>

          <div>
            <label htmlFor="tut-class" className="block text-xs font-semibold text-ink-primary mb-1.5">
              Class
            </label>
            {classes.length > 0 ? (
              <select
                id="tut-class"
                value={className}
                onChange={(e) => {
                  setClassName(e.target.value);
                  setSelectedStudentKeys([]);
                }}
                className="w-full px-3 py-2 text-xs font-mono font-semibold bg-surface border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-brand-red/30"
              >
                {classes.map((c) => (
                  <option key={c.className} value={c.className}>
                    {c.className} — {c.subjectName}
                  </option>
                ))}
              </select>
            ) : (
              <input
                id="tut-class"
                type="text"
                value={className}
                onChange={(e) => setClassName(e.target.value)}
                placeholder="e.g. EGC101.01"
                className="w-full px-3 py-2 text-xs font-mono bg-surface border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-brand-red/30"
              />
            )}
          </div>

          <div>
            <div className="block text-xs font-semibold text-ink-primary mb-1.5">Audience</div>
            <div className="inline-flex w-full p-0.5 bg-surface-subtle border border-border-hairline rounded-[var(--radius-md)]">
              <button
                type="button"
                onClick={() => setScopeType('full_class')}
                className={`flex-1 py-1.5 text-xs font-semibold rounded-[var(--radius-sm)] transition-colors ${
                  scopeType === 'full_class'
                    ? 'bg-surface text-ink-primary shadow-xs'
                    : 'text-ink-muted hover:text-ink-primary'
                }`}
              >
                Full Class
              </button>
              <button
                type="button"
                onClick={() => setScopeType('by_students')}
                className={`flex-1 py-1.5 text-xs font-semibold rounded-[var(--radius-sm)] transition-colors ${
                  scopeType === 'by_students'
                    ? 'bg-surface text-ink-primary shadow-xs'
                    : 'text-ink-muted hover:text-ink-primary'
                }`}
              >
                By Students
              </button>
            </div>
          </div>
        </div>

        {/* Multi-select student checklist when By Students */}
        {scopeType === 'by_students' && activeClass && (
          <div className="mt-4 p-4 rounded-[var(--radius-md)] bg-surface-subtle/60 border border-border-hairline">
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <span className="text-xs font-semibold text-ink-primary">
                Select Students ({selectedStudentKeys.length} / {activeClass.students.length} selected)
              </span>
              <div className="flex items-center gap-2 text-[11px]">
                <button
                  type="button"
                  onClick={() => setSelectedStudentKeys(activeClass.students.map((s) => s.studentKey))}
                  className="text-brand-navy font-semibold hover:underline"
                >
                  Select all
                </button>
                <span aria-hidden="true" className="text-ink-muted">·</span>
                <button
                  type="button"
                  onClick={() => setSelectedStudentKeys([])}
                  className="text-ink-secondary font-medium hover:underline"
                >
                  Clear
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 max-h-48 overflow-y-auto pr-1">
              {activeClass.students.map((st) => {
                const checked = selectedStudentKeys.includes(st.studentKey);
                return (
                  <label
                    key={st.studentKey}
                    className={`flex items-center gap-2 px-2.5 py-1.5 rounded-[var(--radius-sm)] text-xs cursor-pointer border transition-colors ${
                      checked
                        ? 'bg-surface border-brand-navy/40 text-ink-primary font-medium'
                        : 'bg-surface/60 border-border-hairline text-ink-secondary hover:bg-surface'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleStudent(st.studentKey)}
                      className="rounded border-slate-300 text-brand-red focus:ring-brand-red/30"
                    />
                    <span className="truncate">{st.fullName}</span>
                    <span className="font-mono text-[10px] text-ink-muted ml-auto shrink-0">
                      {st.studentCode}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
          <div>
            <label htmlFor="tut-topic" className="block text-xs font-semibold text-ink-primary mb-1.5">
              Tutoring Topic
            </label>
            <input
              id="tut-topic"
              type="text"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="e.g. Academic writing citation workshop & essay consultation"
              className="w-full px-3 py-2 text-xs bg-surface border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-brand-red/30"
            />
          </div>
          <div>
            <label htmlFor="tut-notes" className="block text-xs font-semibold text-ink-primary mb-1.5">
              Notes (Optional)
            </label>
            <input
              id="tut-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Special equipment or student preparation notes…"
              className="w-full px-3 py-2 text-xs bg-surface border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-brand-red/30"
            />
          </div>
        </div>

        <div className="mt-5 pt-4 border-t border-border-hairline flex flex-wrap items-center justify-end gap-2">
          {editingId && (
            <Button variant="ghost" onClick={resetForm}>
              Cancel Edit
            </Button>
          )}
          <Button
            variant="outline"
            disabled={isSaving || scheduleConflicts.length > 0}
            onClick={() => handleSubmit('draft')}
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save Draft</span>
          </Button>
          <Button
            variant="primary"
            disabled={isSaving || totalHours <= 0 || scheduleConflicts.length > 0}
            loading={isSaving}
            onClick={() => handleSubmit('pending_approval')}
          >
            <Send className="w-3.5 h-3.5" />
            <span>Send for Approval</span>
          </Button>
        </div>
      </SectionCard>

      {/* Booking History */}
      <SectionCard padding="none" className="overflow-hidden">
        <div className="px-5 py-4 border-b border-border-hairline flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-ink-primary">Tutoring Booking History</h3>
            <p className="text-xs text-ink-muted mt-0.5">
              Submitted bookings are locked and cannot be edited, deleted, or cancelled.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-ink-muted">
            {bookings.length} record{bookings.length === 1 ? '' : 's'}
          </span>
        </div>

        {bookings.length === 0 ? (
          <div className="p-8 text-center text-xs text-ink-muted">
            No tutoring bookings recorded for {term.termCode} yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-surface-subtle/70 border-b border-border-hairline text-ink-muted font-semibold">
                  <th className="px-5 py-3">Date &amp; Time</th>
                  <th className="px-3 py-3 text-right">Hours</th>
                  <th className="px-4 py-3">Room / Location</th>
                  <th className="px-4 py-3">Class &amp; Audience</th>
                  <th className="px-4 py-3">Topic</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-hairline">
                {bookings.map((b) => {
                  const isLocked = b.status !== 'draft';
                  const stMeta = STATUS_META[b.status] || STATUS_META.draft;
                  return (
                    <tr key={b.id} className="hover:bg-surface-subtle/40 transition-colors">
                      <td className="px-5 py-3.5 font-mono tabular-nums whitespace-nowrap">
                        <div className="font-semibold text-ink-primary">
                          {formatDisplayDate(b.booking_date)}
                        </div>
                        <div className="text-[11px] text-ink-muted">
                          {b.time_from} – {b.time_to}
                        </div>
                      </td>
                      <td className="px-3 py-3.5 text-right font-mono tabular-nums font-bold text-brand-navy">
                        {formatHours(b.total_hours)}h
                      </td>
                      <td className="px-4 py-3.5 text-ink-primary whitespace-nowrap">
                        {b.room_location}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="font-mono font-semibold text-ink-primary">{b.class_name}</div>
                        <div className="text-[11px] text-ink-muted">
                          {b.scope_type === 'full_class'
                            ? 'Full class'
                            : `${b.selected_students?.length || 0} student(s)`}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-ink-secondary max-w-xs">
                        <div className="line-clamp-2">{b.topic}</div>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <span className={`inline-flex items-center gap-1 font-semibold ${stMeta.color}`}>
                          {isLocked && <Lock className="w-3 h-3" />}
                          <span>{stMeta.label}</span>
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        {isLocked ? (
                          <span className="text-[11px] text-ink-muted inline-flex items-center gap-1">
                            <Lock className="w-3 h-3" />
                            <span>Locked</span>
                          </span>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleEditDraft(b)}
                              title="Edit draft"
                              className="p-1.5 rounded-[var(--radius-sm)] text-ink-secondary hover:text-brand-navy hover:bg-surface-subtle"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteDraft(b)}
                              title="Delete draft"
                              className="p-1.5 rounded-[var(--radius-sm)] text-ink-secondary hover:text-status-failed hover:bg-status-failed-bg"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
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
