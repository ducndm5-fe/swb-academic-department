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
  Clock,
  CheckCircle2,
  AlertTriangle,
  Database,
} from 'lucide-react';
import {
  CodBookingRecord,
  GcedClassInfo,
  GcedLecturerProfile,
  GcedTermOption,
  RequestStatus,
  TutoringBookingRecord,
} from '../../types/gcedPortal';
import { deleteCodDraft, saveCodBooking } from '../../services/gcedPortalService';
import {
  COD_ROOM_OPTIONS,
  computeHoursBetween,
  findLecturerScheduleConflicts,
  formatDisplayDate,
  formatHours,
  getTodayIso,
} from '../../utils/gcedPortalHelpers';
import { Button, SectionCard } from '../ui';

const STATUS_META: Record<RequestStatus, { label: string; color: string }> = {
  draft: { label: 'Draft (Editable)', color: 'text-ink-secondary' },
  pending_approval: { label: 'Pending Approval (Locked)', color: 'text-status-warning' },
  approved: { label: 'Approved (Locked)', color: 'text-status-completed' },
  rejected: { label: 'Rejected (Locked)', color: 'text-status-failed' },
};

interface CodBookingViewProps {
  term: GcedTermOption;
  lecturer: GcedLecturerProfile;
  classes: GcedClassInfo[];
  bookings: CodBookingRecord[];
  allTutoringBookings: TutoringBookingRecord[];
  allCodBookings: CodBookingRecord[];
  onReloadBookings: () => Promise<void>;
  tableMissing: boolean;
  onTableMissing: () => void;
  onOpenSqlModal: () => void;
  userEmail?: string;
}

export const CodBookingView: React.FC<CodBookingViewProps> = ({
  term,
  lecturer,
  classes,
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
  const [timeFrom, setTimeFrom] = useState<string>('09:00');
  const [timeTo, setTimeTo] = useState<string>('11:00');
  const [roomLocation, setRoomLocation] = useState<string>(COD_ROOM_OPTIONS[0]); // 'At Home' prioritized first
  const [details, setDetails] = useState<string>('');

  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const totalHours = useMemo(() => computeHoursBetween(timeFrom, timeTo), [timeFrom, timeTo]);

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
        excludeCodId: editingId,
      }),
    [bookingDate, timeFrom, timeTo, lecturerSessions, allTutoringBookings, allCodBookings, editingId]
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
    setTimeFrom('09:00');
    setTimeTo('11:00');
    setRoomLocation(COD_ROOM_OPTIONS[0]);
    setDetails('');
  };

  const handleSubmit = async (targetStatus: 'draft' | 'pending_approval') => {
    setFeedback(null);
    if (!bookingDate) {
      setFeedback({ type: 'error', text: 'Please select a date.' });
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
    if (!details.trim()) {
      setFeedback({
        type: 'error',
        text: 'Please provide a description of your COD task or activity.',
      });
      return;
    }

    setIsSaving(true);
    try {
      const res = await saveCodBooking({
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
        details: details.trim(),
        status: targetStatus,
      });

      if (!res.success) {
        setFeedback({ type: 'error', text: res.error || 'Failed to save COD booking.' });
        return;
      }

      if (res.tableMissing) onTableMissing();
      setFeedback({
        type: 'success',
        text:
          targetStatus === 'pending_approval'
            ? `COD booking (${formatHours(totalHours)}h) sent for approval and locked.`
            : `COD draft (${formatHours(totalHours)}h) saved.`,
      });
      resetForm();
      await onReloadBookings();
    } finally {
      setIsSaving(false);
    }
  };

  const handleEditDraft = (row: CodBookingRecord) => {
    if (row.status !== 'draft') return;
    setEditingId(row.id);
    setBookingDate(row.booking_date);
    setTimeFrom(row.time_from);
    setTimeTo(row.time_to);
    setRoomLocation(row.room_location);
    setDetails(row.details);
    setFeedback(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDeleteDraft = async (row: CodBookingRecord) => {
    if (row.status !== 'draft' || !row.id) return;
    const res = await deleteCodDraft(lecturer.localUser, row.id);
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
              Table <span className="font-mono font-semibold">gced_cod_bookings</span> is not yet created in Supabase. Bookings are temporarily stored locally until your admin runs the SQL migration.
            </span>
          </div>
          <Button variant="outline" size="sm" onClick={onOpenSqlModal} className="whitespace-nowrap shrink-0">
            View SQL Setup
          </Button>
        </div>
      )}

      <SectionCard padding="lg">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 mb-5 border-b border-border-hairline">
          <div>
            <h2 className="text-base font-bold text-ink-primary flex items-center gap-2">
              <Clock className="w-4 h-4 text-brand-red" />
              <span>{editingId ? 'Edit COD Draft' : 'New COD Booking'}</span>
            </h2>
            <p className="text-xs text-ink-muted mt-0.5">
              &ldquo;At Home&rdquo; is listed first for remote preparation, grading, or consultation work. Sent bookings are locked.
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
            <label htmlFor="cod-date" className="block text-xs font-semibold text-ink-primary mb-1.5">
              Date
            </label>
            <input
              id="cod-date"
              type="date"
              value={bookingDate}
              onChange={(e) => setBookingDate(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono bg-surface border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-brand-red/30"
            />
          </div>

          <div>
            <label htmlFor="cod-from" className="block text-xs font-semibold text-ink-primary mb-1.5">
              Time From
            </label>
            <input
              id="cod-from"
              type="time"
              value={timeFrom}
              onChange={(e) => setTimeFrom(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono bg-surface border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-brand-red/30"
            />
          </div>

          <div>
            <label htmlFor="cod-to" className="block text-xs font-semibold text-ink-primary mb-1.5">
              Time To
            </label>
            <input
              id="cod-to"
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

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mt-4">
          <div>
            <label htmlFor="cod-room" className="block text-xs font-semibold text-ink-primary mb-1.5">
              Room / Location
            </label>
            <select
              id="cod-room"
              value={roomLocation}
              onChange={(e) => setRoomLocation(e.target.value)}
              className="w-full px-3 py-2 text-xs font-medium bg-surface border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-brand-red/30"
            >
              {COD_ROOM_OPTIONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <label htmlFor="cod-details" className="block text-xs font-semibold text-ink-primary mb-1.5">
              Details Description
            </label>
            <textarea
              id="cod-details"
              rows={3}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Describe the COD activities, deliverables, classes supported, or consultation scope…"
              className="w-full px-3 py-2 text-xs bg-surface border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-brand-red/30 resize-y"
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

      {/* COD History */}
      <SectionCard padding="none" className="overflow-hidden">
        <div className="px-5 py-4 border-b border-border-hairline flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-ink-primary">COD Booking History</h3>
            <p className="text-xs text-ink-muted mt-0.5">
              Once sent for approval, entries are permanently locked from editing, deleting, or cancelling.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-ink-muted">
            {bookings.length} record{bookings.length === 1 ? '' : 's'}
          </span>
        </div>

        {bookings.length === 0 ? (
          <div className="p-8 text-center text-xs text-ink-muted">
            No COD bookings recorded for {term.termCode} yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-surface-subtle/70 border-b border-border-hairline text-ink-muted font-semibold">
                  <th className="px-5 py-3">Date &amp; Time</th>
                  <th className="px-3 py-3 text-right">Hours</th>
                  <th className="px-4 py-3">Location</th>
                  <th className="px-4 py-3">Details</th>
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
                      <td className="px-4 py-3.5 text-ink-primary font-medium whitespace-nowrap">
                        {b.room_location}
                      </td>
                      <td className="px-4 py-3.5 text-ink-secondary max-w-md">
                        <div className="line-clamp-2 whitespace-pre-wrap">{b.details}</div>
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
