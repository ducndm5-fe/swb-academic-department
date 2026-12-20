/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import {
  Plus,
  Trash2,
  Send,
  Save,
  Lock,
  AlertTriangle,
  CheckCircle2,
  Package,
  Edit3,
  Database,
  Info,
} from 'lucide-react';
import {
  GcedClassInfo,
  GcedLecturerProfile,
  GcedTermOption,
  LogisticsItem,
  LogisticsRequestRecord,
  RequestStatus,
} from '../../types/gcedPortal';
import {
  deleteLogisticsDraft,
  saveLogisticsRequest,
} from '../../services/gcedPortalService';
import {
  addDaysIso,
  ALL_CAMPUS_ROOMS,
  daysFromToday,
  formatDisplayDate,
  getTodayIso,
  LOGISTICS_CATEGORIES,
  LOGISTICS_MIN_LEAD_DAYS,
  LOGISTICS_UNITS,
} from '../../utils/gcedPortalHelpers';
import { Button, SectionCard } from '../ui';

const STATUS_META: Record<RequestStatus, { label: string; color: string }> = {
  draft: { label: 'Draft (Editable)', color: 'text-ink-secondary' },
  pending_approval: { label: 'Pending Approval (Locked)', color: 'text-status-warning' },
  approved: { label: 'Approved (Locked)', color: 'text-status-completed' },
  rejected: { label: 'Rejected (Locked)', color: 'text-status-failed' },
};

const createEmptyItem = (): LogisticsItem => ({
  category: LOGISTICS_CATEGORIES[0],
  item_name: '',
  quantity: 1,
  unit: 'pcs',
  note: '',
});

interface ProjectLogisticsViewProps {
  term: GcedTermOption;
  lecturer: GcedLecturerProfile;
  classes: GcedClassInfo[];
  requests: LogisticsRequestRecord[];
  onReloadRequests: () => Promise<void>;
  tableMissing: boolean;
  onTableMissing: () => void;
  onOpenSqlModal: () => void;
  userEmail?: string;
}

export const ProjectLogisticsView: React.FC<ProjectLogisticsViewProps> = ({
  term,
  lecturer,
  classes,
  requests,
  onReloadRequests,
  tableMissing,
  onTableMissing,
  onOpenSqlModal,
  userEmail,
}) => {
  const minAllowedDate = useMemo(() => addDaysIso(getTodayIso(), LOGISTICS_MIN_LEAD_DAYS), []);

  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [eventTitle, setEventTitle] = useState('');
  const [className, setClassName] = useState(classes[0]?.className || '');
  const [useDate, setUseDate] = useState(minAllowedDate);
  const [timeWindow, setTimeWindow] = useState('08:00 - 11:00');
  const [location, setLocation] = useState(ALL_CAMPUS_ROOMS[0]);
  const [items, setItems] = useState<LogisticsItem[]>([createEmptyItem()]);
  const [additionalNotes, setAdditionalNotes] = useState('');
  const [policyAcknowledged, setPolicyAcknowledged] = useState(false);

  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const leadDays = useMemo(() => daysFromToday(useDate), [useDate]);
  const violatesLeadTime = leadDays === null || leadDays < LOGISTICS_MIN_LEAD_DAYS;

  const updateItem = (idx: number, patch: Partial<LogisticsItem>) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  };

  const addItem = () => setItems((prev) => [...prev, createEmptyItem()]);
  const removeItem = (idx: number) =>
    setItems((prev) => (prev.length === 1 ? [createEmptyItem()] : prev.filter((_, i) => i !== idx)));

  const resetForm = () => {
    setEditingId(undefined);
    setEventTitle('');
    setClassName(classes[0]?.className || '');
    setUseDate(minAllowedDate);
    setTimeWindow('08:00 - 11:00');
    setLocation(ALL_CAMPUS_ROOMS[0]);
    setItems([createEmptyItem()]);
    setAdditionalNotes('');
    setPolicyAcknowledged(false);
  };

  const handleSubmit = async (targetStatus: 'draft' | 'pending_approval') => {
    setFeedback(null);

    if (!eventTitle.trim()) {
      setFeedback({ type: 'error', text: 'Please enter the project or event name.' });
      return;
    }
    if (!useDate) {
      setFeedback({ type: 'error', text: 'Please select the requested use date.' });
      return;
    }
    if (targetStatus === 'pending_approval' && violatesLeadTime) {
      setFeedback({
        type: 'error',
        text: `Logistics requests must be submitted at least ${LOGISTICS_MIN_LEAD_DAYS} days in advance. Earliest allowed date is ${formatDisplayDate(minAllowedDate)}.`,
      });
      return;
    }

    const validItems = items
      .map((it) => ({
        ...it,
        item_name: it.item_name.trim(),
        quantity: Math.max(1, Number(it.quantity) || 1),
        note: (it.note || '').trim(),
      }))
      .filter((it) => it.item_name.length > 0);

    if (validItems.length === 0) {
      setFeedback({
        type: 'error',
        text: 'Please add at least one logistics item with a description.',
      });
      return;
    }

    if (targetStatus === 'pending_approval' && !policyAcknowledged) {
      setFeedback({
        type: 'error',
        text: 'Please acknowledge the logistics setup & return policy before sending for approval.',
      });
      return;
    }

    setIsSaving(true);
    try {
      const res = await saveLogisticsRequest({
        id: editingId,
        term_code: term.termCode,
        semester: term.semester,
        year: term.year,
        lecturer_user: lecturer.displayHandle || lecturer.localUser,
        lecturer_name: lecturer.fullName,
        lecturer_email: userEmail || lecturer.emailFpt || undefined,
        event_title: eventTitle.trim(),
        class_name: className.trim(),
        use_date: useDate,
        time_window: timeWindow.trim(),
        location,
        items: validItems,
        additional_notes: additionalNotes.trim(),
        policy_acknowledged: policyAcknowledged,
        status: targetStatus,
      });

      if (!res.success) {
        setFeedback({ type: 'error', text: res.error || 'Failed to save logistics request.' });
        return;
      }

      if (res.tableMissing) onTableMissing();
      setFeedback({
        type: 'success',
        text:
          targetStatus === 'pending_approval'
            ? 'Logistics request sent for approval and locked.'
            : 'Logistics request draft saved.',
      });
      resetForm();
      await onReloadRequests();
    } finally {
      setIsSaving(false);
    }
  };

  const handleEditDraft = (row: LogisticsRequestRecord) => {
    if (row.status !== 'draft') return;
    setEditingId(row.id);
    setEventTitle(row.event_title);
    setClassName(row.class_name || '');
    setUseDate(row.use_date);
    setTimeWindow(row.time_window || '');
    setLocation(row.location || ALL_CAMPUS_ROOMS[0]);
    setItems(row.items && row.items.length > 0 ? row.items : [createEmptyItem()]);
    setAdditionalNotes(row.additional_notes || '');
    setPolicyAcknowledged(Boolean(row.policy_acknowledged));
    setFeedback(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDeleteDraft = async (row: LogisticsRequestRecord) => {
    if (row.status !== 'draft' || !row.id) return;
    const res = await deleteLogisticsDraft(lecturer.localUser, row.id);
    if (res.success) {
      if (editingId === row.id) resetForm();
      await onReloadRequests();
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
              Table <span className="font-mono font-semibold">gced_logistics_requests</span> is not yet created in Supabase. Requests are temporarily stored locally until your admin runs the SQL migration.
            </span>
          </div>
          <Button variant="outline" size="sm" onClick={onOpenSqlModal} className="whitespace-nowrap shrink-0">
            View SQL Setup
          </Button>
        </div>
      )}

      {/* Clear Logistics Policy Notice */}
      <div className="rounded-[var(--radius-lg)] border border-status-warning-border bg-status-warning-bg/70 p-4 sm:p-5 flex items-start gap-3">
        <Info className="w-5 h-5 text-status-warning shrink-0 mt-0.5" />
        <div className="space-y-1 text-xs leading-relaxed text-amber-950">
          <div className="font-bold text-sm">Important Logistics Policy &amp; Responsibility</div>
          <p>
            The <strong>Academic Department</strong> supports providing the requested logistics items upon approval.{' '}
            <strong>The lecturer is solely responsible for assigning and coordinating students</strong> to assist with setup and to return all borrowed items and venues in their original condition.
          </p>
          <p className="text-[11px] text-amber-900">
            Submission lead time: Requests must be submitted at least <strong>{LOGISTICS_MIN_LEAD_DAYS} calendar days</strong> before the requested use date (earliest eligible date today: <span className="font-mono font-bold">{formatDisplayDate(minAllowedDate)}</span>).
          </p>
        </div>
      </div>

      {/* Order Form */}
      <SectionCard padding="lg">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 mb-5 border-b border-border-hairline">
          <div>
            <h2 className="text-base font-bold text-ink-primary flex items-center gap-2">
              <Package className="w-4 h-4 text-brand-red" />
              <span>{editingId ? 'Edit Logistics Request Draft' : 'New Project Logistics Order'}</span>
            </h2>
            <p className="text-xs text-ink-muted mt-0.5">
              Build your itemized order table below. Sent requests are locked from edits.
            </p>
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

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2">
            <label htmlFor="log-title" className="block text-xs font-semibold text-ink-primary mb-1.5">
              Project / Event Title
            </label>
            <input
              id="log-title"
              type="text"
              value={eventTitle}
              onChange={(e) => setEventTitle(e.target.value)}
              placeholder="e.g. Global Citizenship Showcase Day – Final Presentations"
              className="w-full px-3 py-2 text-xs bg-surface border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-brand-red/30"
            />
          </div>

          <div>
            <label htmlFor="log-class" className="block text-xs font-semibold text-ink-primary mb-1.5">
              Class (Optional)
            </label>
            {classes.length > 0 ? (
              <select
                id="log-class"
                value={className}
                onChange={(e) => setClassName(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono font-semibold bg-surface border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-brand-red/30"
              >
                <option value="">All / Multi-class Event</option>
                {classes.map((c) => (
                  <option key={c.className} value={c.className}>
                    {c.className}
                  </option>
                ))}
              </select>
            ) : (
              <input
                id="log-class"
                type="text"
                value={className}
                onChange={(e) => setClassName(e.target.value)}
                placeholder="e.g. EGC101.01"
                className="w-full px-3 py-2 text-xs font-mono bg-surface border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-brand-red/30"
              />
            )}
          </div>

          <div>
            <label htmlFor="log-date" className="block text-xs font-semibold text-ink-primary mb-1.5">
              Requested Use Date
            </label>
            <input
              id="log-date"
              type="date"
              value={useDate}
              onChange={(e) => setUseDate(e.target.value)}
              className={`w-full px-3 py-2 text-xs font-mono bg-surface border rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-brand-red/30 ${
                violatesLeadTime ? 'border-status-failed' : 'border-border-hairline'
              }`}
            />
            {violatesLeadTime ? (
              <p className="mt-1.5 text-[11px] font-semibold text-status-failed flex items-start gap-1">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>
                  Less than {LOGISTICS_MIN_LEAD_DAYS} days lead time ({leadDays ?? '—'} day(s) away). Sending for approval is blocked — pick {formatDisplayDate(minAllowedDate)} or later.
                </span>
              </p>
            ) : (
              <p className="mt-1 text-[11px] text-status-completed font-mono">
                {leadDays} days ahead — eligible for approval
              </p>
            )}
          </div>

          <div>
            <label htmlFor="log-time" className="block text-xs font-semibold text-ink-primary mb-1.5">
              Time Window
            </label>
            <input
              id="log-time"
              type="text"
              value={timeWindow}
              onChange={(e) => setTimeWindow(e.target.value)}
              placeholder="e.g. 08:00 - 11:30"
              className="w-full px-3 py-2 text-xs font-mono bg-surface border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-brand-red/30"
            />
          </div>

          <div>
            <label htmlFor="log-loc" className="block text-xs font-semibold text-ink-primary mb-1.5">
              Venue / Location
            </label>
            <select
              id="log-loc"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              className="w-full px-3 py-2 text-xs font-medium bg-surface border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-brand-red/30"
            >
              {ALL_CAMPUS_ROOMS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Itemized Order Table */}
        <div className="mt-6">
          <div className="flex items-center justify-between mb-2.5">
            <h3 className="text-xs font-bold text-ink-primary">Order Items Table</h3>
            <Button variant="outline" size="sm" onClick={addItem}>
              <Plus className="w-3.5 h-3.5" />
              <span>Add Item Row</span>
            </Button>
          </div>

          <div className="overflow-x-auto border border-border-hairline rounded-[var(--radius-md)]">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-surface-subtle/80 border-b border-border-hairline text-ink-muted font-semibold">
                  <th className="px-3 py-2.5 w-10 text-center">#</th>
                  <th className="px-3 py-2.5 min-w-[175px]">Category</th>
                  <th className="px-3 py-2.5 min-w-[200px]">Item Description / Spec</th>
                  <th className="px-3 py-2.5 w-24">Quantity</th>
                  <th className="px-3 py-2.5 w-28">Unit</th>
                  <th className="px-3 py-2.5 min-w-[160px]">Note</th>
                  <th className="px-3 py-2.5 w-12 text-center"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-hairline">
                {items.map((item, idx) => (
                  <tr key={idx} className="bg-surface">
                    <td className="px-3 py-2 text-center font-mono text-ink-muted">{idx + 1}</td>
                    <td className="px-2 py-2">
                      <select
                        value={item.category}
                        onChange={(e) => updateItem(idx, { category: e.target.value })}
                        className="w-full px-2 py-1.5 text-xs bg-surface-subtle/50 border border-border-hairline rounded-[var(--radius-sm)] focus:outline-none focus:ring-1 focus:ring-brand-red/40"
                      >
                        {LOGISTICS_CATEGORIES.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-2 py-2">
                      <input
                        type="text"
                        value={item.item_name}
                        onChange={(e) => updateItem(idx, { item_name: e.target.value })}
                        placeholder="e.g. AA alkaline batteries, 1.8m folding tables…"
                        className="w-full px-2 py-1.5 text-xs bg-surface border border-border-hairline rounded-[var(--radius-sm)] focus:outline-none focus:ring-1 focus:ring-brand-red/40"
                      />
                    </td>
                    <td className="px-2 py-2">
                      <input
                        type="number"
                        min={1}
                        max={999}
                        value={item.quantity}
                        onChange={(e) =>
                          updateItem(idx, { quantity: Math.max(1, Number(e.target.value) || 1) })
                        }
                        className="w-full px-2 py-1.5 text-xs font-mono tabular-nums text-right bg-surface border border-border-hairline rounded-[var(--radius-sm)] focus:outline-none focus:ring-1 focus:ring-brand-red/40"
                      />
                    </td>
                    <td className="px-2 py-2">
                      <select
                        value={item.unit}
                        onChange={(e) => updateItem(idx, { unit: e.target.value })}
                        className="w-full px-2 py-1.5 text-xs bg-surface-subtle/50 border border-border-hairline rounded-[var(--radius-sm)] focus:outline-none focus:ring-1 focus:ring-brand-red/40"
                      >
                        {LOGISTICS_UNITS.map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-2 py-2">
                      <input
                        type="text"
                        value={item.note || ''}
                        onChange={(e) => updateItem(idx, { note: e.target.value })}
                        placeholder="Optional note"
                        className="w-full px-2 py-1.5 text-xs bg-surface border border-border-hairline rounded-[var(--radius-sm)] focus:outline-none focus:ring-1 focus:ring-brand-red/40"
                      />
                    </td>
                    <td className="px-2 py-2 text-center">
                      <button
                        type="button"
                        onClick={() => removeItem(idx)}
                        title="Remove row"
                        className="p-1.5 rounded-[var(--radius-sm)] text-ink-muted hover:text-status-failed hover:bg-status-failed-bg"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="mt-4">
          <label htmlFor="log-notes" className="block text-xs font-semibold text-ink-primary mb-1.5">
            Additional Setup Notes (Optional)
          </label>
          <textarea
            id="log-notes"
            rows={2}
            value={additionalNotes}
            onChange={(e) => setAdditionalNotes(e.target.value)}
            placeholder="Describe student setup team count, pickup point, or special instructions…"
            className="w-full px-3 py-2 text-xs bg-surface border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-brand-red/30 resize-y"
          />
        </div>

        <label className="mt-4 flex items-start gap-2.5 text-xs text-ink-secondary cursor-pointer select-none">
          <input
            type="checkbox"
            checked={policyAcknowledged}
            onChange={(e) => setPolicyAcknowledged(e.target.checked)}
            className="mt-0.5 rounded border-slate-300 text-brand-red focus:ring-brand-red/30"
          />
          <span>
            I acknowledge that the Academic Department supplies approved items only, and I take full responsibility for assigning students to set up and return all items and venues in their original condition.
          </span>
        </label>

        <div className="mt-5 pt-4 border-t border-border-hairline flex flex-wrap items-center justify-end gap-2">
          {editingId && (
            <Button variant="ghost" onClick={resetForm}>
              Cancel Edit
            </Button>
          )}
          <Button variant="outline" disabled={isSaving} onClick={() => handleSubmit('draft')}>
            <Save className="w-3.5 h-3.5" />
            <span>Save Draft</span>
          </Button>
          <Button
            variant="primary"
            disabled={isSaving || violatesLeadTime}
            loading={isSaving}
            onClick={() => handleSubmit('pending_approval')}
            title={
              violatesLeadTime
                ? `Requires at least ${LOGISTICS_MIN_LEAD_DAYS} days advance notice`
                : 'Send request for approval'
            }
          >
            <Send className="w-3.5 h-3.5" />
            <span>Send for Approval</span>
          </Button>
        </div>
      </SectionCard>

      {/* Logistics History */}
      <SectionCard padding="none" className="overflow-hidden">
        <div className="px-5 py-4 border-b border-border-hairline flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-ink-primary">Logistics Request History</h3>
            <p className="text-xs text-ink-muted mt-0.5">
              Submitted requests are locked from editing, deleting, or cancelling.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-ink-muted">
            {requests.length} record{requests.length === 1 ? '' : 's'}
          </span>
        </div>

        {requests.length === 0 ? (
          <div className="p-8 text-center text-xs text-ink-muted">
            No logistics requests submitted for {term.termCode} yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-surface-subtle/70 border-b border-border-hairline text-ink-muted font-semibold">
                  <th className="px-5 py-3">Use Date</th>
                  <th className="px-4 py-3">Project / Event</th>
                  <th className="px-4 py-3">Location</th>
                  <th className="px-4 py-3">Requested Items</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-hairline">
                {requests.map((req) => {
                  const isLocked = req.status !== 'draft';
                  const stMeta = STATUS_META[req.status] || STATUS_META.draft;
                  return (
                    <tr key={req.id} className="hover:bg-surface-subtle/40 transition-colors">
                      <td className="px-5 py-3.5 font-mono tabular-nums whitespace-nowrap align-top">
                        <div className="font-semibold text-ink-primary">
                          {formatDisplayDate(req.use_date)}
                        </div>
                        {req.time_window && (
                          <div className="text-[11px] text-ink-muted">{req.time_window}</div>
                        )}
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <div className="font-semibold text-ink-primary">{req.event_title}</div>
                        {req.class_name && (
                          <div className="text-[11px] font-mono text-ink-muted mt-0.5">
                            {req.class_name}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-ink-secondary whitespace-nowrap align-top">
                        {req.location || '—'}
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <ul className="space-y-0.5 text-[11px] text-ink-secondary">
                          {(req.items || []).map((it, i) => (
                            <li key={i}>
                              <span className="font-mono font-semibold text-ink-primary">
                                {it.quantity} {it.unit}
                              </span>{' '}
                              · {it.category}: {it.item_name}
                            </li>
                          ))}
                        </ul>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap align-top">
                        <span className={`inline-flex items-center gap-1 font-semibold ${stMeta.color}`}>
                          {isLocked && <Lock className="w-3 h-3" />}
                          <span>{stMeta.label}</span>
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap align-top">
                        {isLocked ? (
                          <span className="text-[11px] text-ink-muted inline-flex items-center gap-1">
                            <Lock className="w-3 h-3" />
                            <span>Locked</span>
                          </span>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleEditDraft(req)}
                              title="Edit draft"
                              className="p-1.5 rounded-[var(--radius-sm)] text-ink-secondary hover:text-brand-navy hover:bg-surface-subtle"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteDraft(req)}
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
