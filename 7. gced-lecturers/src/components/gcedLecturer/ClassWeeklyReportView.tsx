/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState, useCallback, useRef } from 'react';
import * as XLSX from 'xlsx';
import {
  Save,
  Download,
  MessageSquareText,
  CheckCircle2,
  AlertTriangle,
  Database,
  RefreshCw,
  Pencil,
  Lock,
  RotateCcw,
} from 'lucide-react';
import {
  ClassWeeklyReportRow,
  ClassWeeklyStatus,
  GcedClassInfo,
  GcedLecturerProfile,
  GcedTermOption,
  GcedWeekBucket,
} from '../../types/gcedPortal';
import {
  fetchClassWeeklyReports,
  resolveDisplayHandle,
  upsertClassWeeklyReports,
} from '../../services/gcedPortalService';
import {
  clearLocalDraft,
  getTodayIso,
  isNumericStaffId,
  loadLocalDraft,
  MIN_FEEDBACK_CHARS,
  normalizeHandle,
  saveLocalDraft,
} from '../../utils/gcedPortalHelpers';
import { Button, EmptyState, ModalShell, SectionCard } from '../ui';

const STATUS_OPTIONS: { value: ClassWeeklyStatus; label: string; selectClass: string }[] = [
  { value: '', label: 'Select status…', selectClass: 'text-ink-muted' },
  { value: 'great', label: 'Excellent', selectClass: 'text-status-completed' },
  { value: 'good', label: 'Good / On Track', selectClass: 'text-status-studying' },
  { value: 'needs_attention', label: 'Needs Attention', selectClass: 'text-status-warning' },
  { value: 'critical', label: 'Critical Issue', selectClass: 'text-status-failed' },
];

const statusLabelMap: Record<string, string> = {
  great: 'Excellent',
  good: 'Good / On Track',
  needs_attention: 'Needs Attention',
  critical: 'Critical Issue',
};

const statusColorMap: Record<string, string> = {
  great: 'text-emerald-700',
  good: 'text-blue-700',
  needs_attention: 'text-amber-700',
  critical: 'text-rose-700',
};

interface StoredClassDraft {
  inputs: Record<number, { overall_status: ClassWeeklyStatus; comment: string }>;
  dirtyWeeks: number[];
  savedAt: string;
}

interface ClassWeeklyReportViewProps {
  term: GcedTermOption;
  lecturer: GcedLecturerProfile;
  allLecturers: GcedLecturerProfile[];
  userEmail?: string;
  classes: GcedClassInfo[];
  initialClassName?: string;
  onTableMissing: () => void;
  onOpenSqlModal: () => void;
}

export const ClassWeeklyReportView: React.FC<ClassWeeklyReportViewProps> = ({
  term,
  lecturer,
  allLecturers,
  userEmail,
  classes,
  initialClassName,
  onTableMissing,
  onOpenSqlModal,
}) => {
  const [selectedClassName, setSelectedClassName] = useState<string>(
    initialClassName && classes.some((c) => c.className === initialClassName)
      ? initialClassName
      : classes[0]?.className || ''
  );
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [tableMissing, setTableMissing] = useState(false);
  const [saveNotice, setSaveNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [allRows, setAllRows] = useState<ClassWeeklyReportRow[]>([]);
  // Input boxes remain empty after saving so saved notes display below like co-lecturer comments
  const [myInputs, setMyInputs] = useState<
    Record<number, { overall_status: ClassWeeklyStatus; comment: string }>
  >({});
  const [dirtyWeeks, setDirtyWeeks] = useState<Set<number>>(new Set());
  const [draftMeta, setDraftMeta] = useState<{ savedAt: string; restored: boolean } | null>(null);
  const [validationAttempted, setValidationAttempted] = useState(false);
  const [lockedAlert, setLockedAlert] = useState<{
    attemptedWeek: GcedWeekBucket;
    blockingWeek: GcedWeekBucket;
  } | null>(null);

  const weekRowRefs = useRef<Record<number, HTMLTableRowElement | null>>({});
  const hydratedDraftKeyRef = useRef<string | null>(null);
  const todayIso = useMemo(() => getTodayIso(), []);

  const myDisplayHandle = useMemo(() => {
    const fromLogin = normalizeHandle(userEmail);
    const fromFpt = normalizeHandle(lecturer.emailFpt);
    if (lecturer.displayHandle && !isNumericStaffId(lecturer.displayHandle)) {
      return lecturer.displayHandle;
    }
    if (fromFpt && !isNumericStaffId(fromFpt)) return fromFpt;
    if (fromLogin && !isNumericStaffId(fromLogin)) return fromLogin;
    return lecturer.displayHandle || lecturer.localUser;
  }, [lecturer, userEmail]);

  const myAliases = useMemo(
    () =>
      new Set(
        [myDisplayHandle, lecturer.localUser, lecturer.displayHandle, ...(lecturer.aliases || [])]
          .map(normalizeHandle)
          .filter(Boolean)
      ),
    [myDisplayHandle, lecturer]
  );

  const formatAuthorHandle = useCallback(
    (rawUser: string) => resolveDisplayHandle(rawUser, allLecturers) || normalizeHandle(rawUser),
    [allLecturers]
  );

  useEffect(() => {
    if (initialClassName && classes.some((c) => c.className === initialClassName)) {
      setSelectedClassName(initialClassName);
    } else if (!classes.some((c) => c.className === selectedClassName)) {
      setSelectedClassName(classes[0]?.className || '');
    }
  }, [classes, initialClassName, selectedClassName]);

  const activeClass = useMemo(
    () => classes.find((c) => c.className === selectedClassName) || null,
    [classes, selectedClassName]
  );

  const draftStorageKey = useMemo(
    () =>
      activeClass
        ? `gced_cwr_draft::${term.termCode}::${activeClass.className}::${normalizeHandle(myDisplayHandle)}`
        : '',
    [term.termCode, activeClass, myDisplayHandle]
  );

  const loadReports = useCallback(async (preserveDraft = true) => {
    if (!activeClass) return;
    setIsLoading(true);
    try {
      const { rows, tableMissing: missing } = await fetchClassWeeklyReports(
        term.termCode,
        activeClass.className
      );
      setAllRows(rows);
      setTableMissing(missing);
      if (missing) onTableMissing();

      const key = `gced_cwr_draft::${term.termCode}::${activeClass.className}::${normalizeHandle(myDisplayHandle)}`;
      if (preserveDraft) {
        const stored = loadLocalDraft<StoredClassDraft>(key);
        if (stored && stored.dirtyWeeks && stored.dirtyWeeks.length > 0) {
          setMyInputs(stored.inputs || {});
          setDirtyWeeks(new Set(stored.dirtyWeeks));
          setDraftMeta({ savedAt: stored.savedAt || new Date().toISOString(), restored: true });
          hydratedDraftKeyRef.current = key;
          setValidationAttempted(false);
          return;
        }
      }

      setMyInputs({});
      setDirtyWeeks(new Set());
      setDraftMeta(null);
      hydratedDraftKeyRef.current = key;
      setValidationAttempted(false);
    } finally {
      setIsLoading(false);
    }
  }, [activeClass, term.termCode, myDisplayHandle, onTableMissing]);

  useEffect(() => {
    loadReports(true);
  }, [loadReports]);

  // Auto-save unsaved edits locally
  useEffect(() => {
    if (!draftStorageKey || isLoading || hydratedDraftKeyRef.current !== draftStorageKey) return;
    if (dirtyWeeks.size === 0) return;

    const timer = window.setTimeout(() => {
      const savedAt = new Date().toISOString();
      saveLocalDraft<StoredClassDraft>(draftStorageKey, {
        inputs: myInputs,
        dirtyWeeks: Array.from(dirtyWeeks),
        savedAt,
      });
      setDraftMeta((prev) => ({ savedAt, restored: Boolean(prev?.restored) }));
    }, 250);

    return () => window.clearTimeout(timer);
  }, [draftStorageKey, isLoading, myInputs, dirtyWeeks]);

  const handleDiscardDraft = () => {
    if (draftStorageKey) clearLocalDraft(draftStorageKey);
    setMyInputs({});
    setDirtyWeeks(new Set());
    setDraftMeta(null);
    setValidationAttempted(false);
    setSaveNotice(null);
  };

  // Index ALL saved notes (both own & co-lecturers) per week
  const savedByWeek = useMemo(() => {
    const map = new Map<number, ClassWeeklyReportRow[]>();
    for (const r of allRows) {
      if (!r.comment?.trim() && !r.overall_status) continue;
      if (!map.has(r.week_number)) map.set(r.week_number, []);
      map.get(r.week_number)!.push(r);
    }
    for (const list of map.values()) {
      list.sort((a, b) => {
        const aMine = myAliases.has(normalizeHandle(a.lecturer_user)) ? 0 : 1;
        const bMine = myAliases.has(normalizeHandle(b.lecturer_user)) ? 0 : 1;
        if (aMine !== bMine) return aMine - bMine;
        return formatAuthorHandle(a.lecturer_user).localeCompare(
          formatAuthorHandle(b.lecturer_user)
        );
      });
    }
    return map;
  }, [allRows, myAliases, formatAuthorHandle]);

  const getOwnSavedLength = useCallback(
    (weekNumber: number): number => {
      const own = (savedByWeek.get(weekNumber) || []).find((r) =>
        myAliases.has(normalizeHandle(r.lecturer_user))
      );
      return own ? (own.comment || '').trim().length : 0;
    },
    [savedByWeek, myAliases]
  );

  // Earliest prior week without saved feedback >= 25 chars from this lecturer
  const getBlockingPriorWeek = useCallback(
    (weekNumber: number): GcedWeekBucket | null => {
      if (!activeClass || weekNumber <= 1) return null;
      for (const w of activeClass.weeks) {
        if (w.weekNumber >= weekNumber) break;
        if (getOwnSavedLength(w.weekNumber) < MIN_FEEDBACK_CHARS) {
          return w;
        }
      }
      return null;
    },
    [activeClass, getOwnSavedLength]
  );

  const currentWeek = useMemo(() => {
    if (!activeClass) return null;
    return (
      activeClass.weeks.find(
        (w) => w.startDate && w.endDate && todayIso >= w.startDate && todayIso <= w.endDate
      ) || null
    );
  }, [activeClass, todayIso]);

  const currentWeekBlocker = useMemo(
    () => (currentWeek ? getBlockingPriorWeek(currentWeek.weekNumber) : null),
    [currentWeek, getBlockingPriorWeek]
  );

  const scrollToWeek = (weekNumber: number) => {
    const el = weekRowRefs.current[weekNumber];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const invalidDirtyWeeks = useMemo(() => {
    const map = new Map<number, 'blank' | 'short'>();
    for (const wNum of dirtyWeeks) {
      const draftLen = (myInputs[wNum]?.comment || '').trim().length;
      if (draftLen === 0) map.set(wNum, 'blank');
      else if (draftLen < MIN_FEEDBACK_CHARS) map.set(wNum, 'short');
    }
    return map;
  }, [dirtyWeeks, myInputs]);

  const handleLockedAttempt = (week: GcedWeekBucket) => {
    const blocker = getBlockingPriorWeek(week.weekNumber);
    if (!blocker) return;
    setLockedAlert({ attemptedWeek: week, blockingWeek: blocker });
  };

  const handleChange = (
    weekNumber: number,
    patch: Partial<{ overall_status: ClassWeeklyStatus; comment: string }>
  ) => {
    const blocker = getBlockingPriorWeek(weekNumber);
    if (blocker) {
      const targetWeek = activeClass?.weeks.find((w) => w.weekNumber === weekNumber);
      if (targetWeek) setLockedAlert({ attemptedWeek: targetWeek, blockingWeek: blocker });
      return;
    }

    setMyInputs((prev) => ({
      ...prev,
      [weekNumber]: {
        overall_status: prev[weekNumber]?.overall_status || '',
        comment: prev[weekNumber]?.comment || '',
        ...patch,
      },
    }));
    setDirtyWeeks((prev) => {
      const next = new Set(prev);
      next.add(weekNumber);
      return next;
    });
    setSaveNotice(null);
  };

  const handleLoadOwnIntoInput = (entry: ClassWeeklyReportRow) => {
    setMyInputs((prev) => ({
      ...prev,
      [entry.week_number]: {
        overall_status: (entry.overall_status || '') as ClassWeeklyStatus,
        comment: entry.comment || '',
      },
    }));
    setDirtyWeeks((prev) => {
      const next = new Set(prev);
      next.add(entry.week_number);
      return next;
    });
    setSaveNotice(null);
  };

  const handleSave = async () => {
    if (!activeClass || dirtyWeeks.size === 0) return;
    setSaveNotice(null);

    if (invalidDirtyWeeks.size > 0) {
      setValidationAttempted(true);
      const labels = Array.from(invalidDirtyWeeks.entries())
        .sort(([a], [b]) => a - b)
        .map(([wNum, reason]) => {
          const wLabel = activeClass.weeks.find((w) => w.weekNumber === wNum)?.label || `Week ${wNum}`;
          return `${wLabel} (${reason === 'blank' ? 'blank' : `under ${MIN_FEEDBACK_CHARS} chars`})`;
        });
      setSaveNotice({
        type: 'error',
        text: `Cannot save yet: Weekly class comment must be at least ${MIN_FEEDBACK_CHARS} characters. Please complete: ${labels.join('; ')}.`,
      });
      const firstInvalid = Array.from(invalidDirtyWeeks.keys()).sort((a, b) => a - b)[0];
      if (firstInvalid) scrollToWeek(firstInvalid);
      return;
    }

    setIsSaving(true);

    try {
      const payload: ClassWeeklyReportRow[] = Array.from(dirtyWeeks).map((weekNum) => {
        const week = activeClass.weeks.find((w) => w.weekNumber === weekNum);
        const draft = myInputs[weekNum] || { overall_status: '', comment: '' };
        const existingOwn = (savedByWeek.get(weekNum) || []).find((r) =>
          myAliases.has(normalizeHandle(r.lecturer_user))
        );
        return {
          term_code: term.termCode,
          semester: term.semester,
          year: term.year,
          half: activeClass.half || '',
          class_name: activeClass.className,
          week_number: weekNum,
          week_start: week?.startDate || null,
          week_end: week?.endDate || null,
          lecturer_user: existingOwn?.lecturer_user || myDisplayHandle,
          lecturer_name: lecturer.fullName,
          overall_status: draft.overall_status,
          comment: draft.comment.trim(),
        };
      });

      const res = await upsertClassWeeklyReports(term.termCode, activeClass.className, payload);
      if (res.success) {
        // Optimistically display saved comment in the Saved Feedback column and clear input boxes
        setAllRows((prev) => {
          const map = new Map<string, ClassWeeklyReportRow>();
          for (const r of prev) {
            map.set(`${r.week_number}::${normalizeHandle(r.lecturer_user)}`, r);
          }
          for (const r of payload) {
            const k = `${r.week_number}::${normalizeHandle(r.lecturer_user)}`;
            if (!r.overall_status && !r.comment.trim()) {
              map.delete(k);
            } else {
              map.set(k, { ...r, updated_at: new Date().toISOString() });
            }
          }
          return Array.from(map.values());
        });
        if (draftStorageKey) clearLocalDraft(draftStorageKey);
        setMyInputs({});
        setDirtyWeeks(new Set());
        setDraftMeta(null);
        setValidationAttempted(false);

        if (res.tableMissing) {
          setTableMissing(true);
          onTableMissing();
          setSaveNotice({
            type: 'success',
            text: `Saved ${payload.length} weekly report(s) locally and moved to Saved Feedback.`,
          });
        } else {
          setSaveNotice({
            type: 'success',
            text: `Saved ${payload.length} weekly class report(s) to Supabase.`,
          });
          await loadReports(false);
        }
      } else {
        setSaveNotice({
          type: 'error',
          text: res.error || 'Could not save class weekly report.',
        });
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleExportExcel = () => {
    if (!activeClass) return;
    const header = ['Week', 'Date Range', 'Sessions', 'Saved Lecturer Feedback'];
    const body = activeClass.weeks.map((w) => {
      const entries = savedByWeek.get(w.weekNumber) || [];
      const text = entries
        .map((o) => {
          const author = formatAuthorHandle(o.lecturer_user);
          const st = o.overall_status
            ? `[${statusLabelMap[o.overall_status] || o.overall_status}] `
            : '';
          return `${author}: ${st}${o.comment || ''}`;
        })
        .join('\n');

      return [w.label, w.dateRangeLabel, w.sessionCount, text];
    });

    const ws = XLSX.utils.aoa_to_sheet([
      [`Class Performance Weekly Report — ${activeClass.className} (${term.termCode})`],
      [`Subject: ${activeClass.subjectName}`],
      [],
      header,
      ...body,
    ]);
    ws['!cols'] = [{ wch: 12 }, { wch: 18 }, { wch: 10 }, { wch: 65 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Class Report');
    XLSX.writeFile(wb, `Class_Report_${activeClass.className}_${term.termCode}.xlsx`);
  };

  if (classes.length === 0) {
    return (
      <EmptyState
        icon={<MessageSquareText className="w-5 h-5" />}
        title={`No EGC/GCS classes assigned for ${term.termCode}`}
        description="Class Performance Reports automatically display classes where you appear in the timetable (sched_list)."
      />
    );
  }

  return (
    <div className="space-y-4">
      <SectionCard padding="md">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label htmlFor="cwr-class" className="block text-[11px] font-semibold text-ink-muted mb-1">
                Class (EGC / GCS)
              </label>
              <select
                id="cwr-class"
                value={selectedClassName}
                onChange={(e) => setSelectedClassName(e.target.value)}
                className="bg-surface border border-border-hairline rounded-[var(--radius-md)] px-3 py-2 text-xs font-bold font-mono text-ink-primary focus:outline-none focus:ring-2 focus:ring-brand-red/30 min-w-[210px]"
              >
                {classes.map((c) => (
                  <option key={c.className} value={c.className}>
                    {c.className} — {c.subjectName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {dirtyWeeks.size > 0 && (
              <span className="text-xs font-mono tabular-nums font-semibold text-status-warning mr-1">
                {dirtyWeeks.size} unsaved
              </span>
            )}
            <Button variant="outline" onClick={() => loadReports(true)} disabled={isLoading}>
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Reload</span>
            </Button>
            <Button variant="outline" onClick={handleExportExcel}>
              <Download className="w-3.5 h-3.5" />
              <span>Export Excel</span>
            </Button>
            <Button
              variant="primary"
              onClick={handleSave}
              disabled={dirtyWeeks.size === 0 || isSaving}
              loading={isSaving}
            >
              <Save className="w-3.5 h-3.5" />
              <span>{isSaving ? 'Saving…' : 'Save Changes'}</span>
            </Button>
          </div>
        </div>

        {activeClass && (
          <div className="mt-3 pt-3 border-t border-border-hairline flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
            <span className="font-bold text-[#0B1E3F]">{activeClass.subjectName}</span>
            <span aria-hidden="true">·</span>
            <span>{activeClass.students.length} active students</span>
            <span aria-hidden="true">·</span>
            <span>{activeClass.weeks.length} weeks</span>
            <span aria-hidden="true">·</span>
            <span>
              Minimum <strong className="font-mono">{MIN_FEEDBACK_CHARS}</strong> characters required per week before saving. Saved notes move to <strong className="text-[#002D72]">Saved Feedback</strong> under <span className="font-mono font-semibold text-[#002D72]">{myDisplayHandle}</span>.
            </span>
          </div>
        )}
      </SectionCard>

      {/* Auto-saved draft notice */}
      {draftMeta && dirtyWeeks.size > 0 && (
        <div
          role="status"
          className="rounded-[var(--radius-md)] border border-blue-200 bg-blue-50/70 px-4 py-2.5 text-xs text-brand-navy flex flex-col sm:flex-row sm:items-center justify-between gap-2"
        >
          <span>
            {draftMeta.restored ? 'Restored unsaved draft from your browser' : 'Draft auto-saved locally'} ({dirtyWeeks.size} week{dirtyWeeks.size === 1 ? '' : 's'}).{' '}
            <span className="font-mono text-[11px] text-ink-muted">
              {new Date(draftMeta.savedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </span>
          </span>
          <button
            type="button"
            onClick={handleDiscardDraft}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-status-failed hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Discard Draft</span>
          </button>
        </div>
      )}

      {/* Urgent previous-week incomplete banner */}
      {currentWeek && currentWeekBlocker && (
        <div
          role="alert"
          className="rounded-[var(--radius-md)] border border-status-failed-border bg-status-failed-bg px-4 py-3 text-xs text-status-failed flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              <strong>Urgent:</strong> You are currently in <strong>{currentWeek.label} ({currentWeek.dateRangeLabel})</strong>, but{' '}
              <strong>{currentWeekBlocker.label} ({currentWeekBlocker.dateRangeLabel})</strong> has not been saved yet (minimum {MIN_FEEDBACK_CHARS} characters). Please complete and save <strong>{currentWeekBlocker.label}</strong> first.
            </span>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => scrollToWeek(currentWeekBlocker.weekNumber)}
            className="whitespace-nowrap shrink-0 bg-surface"
          >
            Go to {currentWeekBlocker.label}
          </Button>
        </div>
      )}

      {tableMissing && (
        <div className="rounded-[var(--radius-md)] border border-status-warning-border bg-status-warning-bg px-4 py-3 text-xs text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2">
            <Database className="w-4 h-4 text-status-warning shrink-0 mt-0.5" />
            <span>
              Table <span className="font-mono font-semibold">gced_class_weekly_reports</span> is not yet created in Supabase. Reports are cached locally until your admin runs the SQL migration.
            </span>
          </div>
          <Button variant="outline" size="sm" onClick={onOpenSqlModal} className="whitespace-nowrap shrink-0">
            View SQL Setup
          </Button>
        </div>
      )}

      {saveNotice && (
        <div
          role="status"
          className={`rounded-[var(--radius-md)] border px-4 py-2.5 text-xs flex items-center gap-2 ${
            saveNotice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {saveNotice.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          )}
          <span className="font-semibold">{saveNotice.text}</span>
        </div>
      )}

      <SectionCard padding="none" className="overflow-hidden">
        {isLoading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-20 rounded-[var(--radius-sm)] bg-surface-subtle animate-pulse" />
            ))}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-surface-subtle/80 border-b border-border-hairline text-ink-primary font-bold">
                  <th className="px-5 py-3 w-48">Week &amp; Dates</th>
                  <th className="px-4 py-3 w-44">Overall Status</th>
                  <th className="px-4 py-3 min-w-[300px]">
                    Add Weekly Comment ({myDisplayHandle})
                  </th>
                  <th className="px-5 py-3 min-w-[280px]">
                    Saved Feedback
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-hairline">
                {activeClass?.weeks.map((week) => {
                  const draft = myInputs[week.weekNumber] || { overall_status: '', comment: '' };
                  const isDirty = dirtyWeeks.has(week.weekNumber);
                  const isCurrent = currentWeek?.weekNumber === week.weekNumber;
                  const blocker = getBlockingPriorWeek(week.weekNumber);
                  const isLockedWeek = Boolean(blocker);
                  const savedEntries = savedByWeek.get(week.weekNumber) || [];
                  const ownSavedLen = getOwnSavedLength(week.weekNumber);
                  const trimmedLen = draft.comment.trim().length;
                  const showInvalid = validationAttempted && isDirty && invalidDirtyWeeks.has(week.weekNumber);
                  const showCharCount = !isLockedWeek && (isDirty || showInvalid);
                  const statusMeta =
                    STATUS_OPTIONS.find((o) => o.value === draft.overall_status) || STATUS_OPTIONS[0];

                  return (
                    <tr
                      key={week.weekNumber}
                      ref={(el) => {
                        weekRowRefs.current[week.weekNumber] = el;
                      }}
                      className={
                        showInvalid
                          ? 'bg-status-failed-bg/35'
                          : isDirty
                            ? 'bg-status-warning-bg/40'
                            : isLockedWeek
                              ? 'bg-surface-subtle/25'
                              : isCurrent
                                ? 'bg-blue-50/40'
                                : 'hover:bg-surface-subtle/30'
                      }
                    >
                      <td className="px-5 py-4 align-top">
                        <div className="font-bold text-ink-primary flex items-center gap-1.5">
                          {isLockedWeek && <Lock className="w-3 h-3 text-status-warning shrink-0" />}
                          <span>{week.label}</span>
                          {isCurrent && (
                            <span className="text-[10px] font-semibold text-brand-navy">
                              (Current)
                            </span>
                          )}
                        </div>
                        <div className="font-mono tabular-nums text-[11px] text-ink-secondary mt-0.5">
                          {week.dateRangeLabel}
                        </div>
                        <div className="text-[11px] mt-1 font-mono tabular-nums flex items-center gap-2">
                          <span className="text-ink-muted">
                            {week.sessionCount} session{week.sessionCount === 1 ? '' : 's'}
                          </span>
                          {ownSavedLen >= MIN_FEEDBACK_CHARS && (
                            <span className="text-status-completed font-semibold">Saved</span>
                          )}
                        </div>
                      </td>

                      <td
                        className="px-4 py-4 align-top"
                        onClick={isLockedWeek ? () => handleLockedAttempt(week) : undefined}
                      >
                        <select
                          value={draft.overall_status}
                          disabled={isLockedWeek}
                          aria-label={`${week.label} class status`}
                          onChange={(e) =>
                            handleChange(week.weekNumber, {
                              overall_status: e.target.value as ClassWeeklyStatus,
                            })
                          }
                          className={`w-full text-xs font-semibold bg-surface border border-border-hairline rounded-[var(--radius-md)] px-2.5 py-2 focus:outline-none focus:ring-2 focus:ring-brand-red/30 ${
                            isLockedWeek ? 'opacity-60 pointer-events-none' : 'cursor-pointer'
                          } ${statusMeta.selectClass}`}
                        >
                          {STATUS_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </td>

                      <td
                        className="px-4 py-4 align-top"
                        onClick={isLockedWeek ? () => handleLockedAttempt(week) : undefined}
                      >
                        <textarea
                          rows={3}
                          value={draft.comment}
                          readOnly={isLockedWeek}
                          aria-label={`${week.label} lecturer comments`}
                          onFocus={isLockedWeek ? () => handleLockedAttempt(week) : undefined}
                          onChange={(e) =>
                            handleChange(week.weekNumber, { comment: e.target.value })
                          }
                          placeholder={
                            isLockedWeek
                              ? `Complete and save ${blocker?.label} first…`
                              : `Summarize class engagement, pacing, challenges, and follow-up actions (min ${MIN_FEEDBACK_CHARS} chars)…`
                          }
                          className={`w-full text-xs leading-relaxed text-ink-primary placeholder:text-ink-muted/70 rounded-[var(--radius-md)] px-3 py-2 focus:outline-none resize-y ${
                            isLockedWeek
                              ? 'bg-surface-subtle/50 border border-border-hairline/70 cursor-not-allowed'
                              : showInvalid
                                ? 'bg-surface border border-status-failed focus:ring-2 focus:ring-status-failed/30'
                                : 'bg-surface border border-border-hairline focus:ring-2 focus:ring-brand-red/30'
                          }`}
                        />
                        {showCharCount && (
                          <div className="flex items-center justify-between text-[10px] font-mono tabular-nums mt-1 px-0.5">
                            <span
                              className={
                                trimmedLen >= MIN_FEEDBACK_CHARS
                                  ? 'text-status-completed font-semibold'
                                  : showInvalid
                                    ? 'text-status-failed font-semibold'
                                    : 'text-status-warning font-medium'
                              }
                            >
                              {trimmedLen}/{MIN_FEEDBACK_CHARS} chars
                            </span>
                            {showInvalid && trimmedLen < MIN_FEEDBACK_CHARS && (
                              <span className="text-status-failed font-sans font-semibold">
                                {trimmedLen === 0
                                  ? 'Cannot be blank'
                                  : `Need ${MIN_FEEDBACK_CHARS - trimmedLen} more`}
                              </span>
                            )}
                          </div>
                        )}
                      </td>

                      <td className="px-5 py-4 align-top">
                        {savedEntries.length === 0 ? (
                          <span className="text-[11px] text-ink-muted italic">
                            No saved comments yet.
                          </span>
                        ) : (
                          <div className="space-y-2">
                            {savedEntries.map((entry) => {
                              const isMine = myAliases.has(normalizeHandle(entry.lecturer_user));
                              const authorHandle = isMine
                                ? myDisplayHandle
                                : formatAuthorHandle(entry.lecturer_user);

                              return (
                                <div
                                  key={`${entry.week_number}-${entry.lecturer_user}`}
                                  className="group p-2.5 rounded-[var(--radius-md)] bg-surface-subtle/70 border border-border-hairline text-[11px] leading-relaxed"
                                >
                                  <div className="flex items-center justify-between gap-2 mb-1">
                                    <div className="flex items-center gap-1.5 min-w-0">
                                      <span className="font-mono font-semibold text-brand-navy truncate">
                                        {authorHandle}:
                                      </span>
                                      {entry.overall_status && (
                                        <span
                                          className={`font-semibold ${
                                            statusColorMap[entry.overall_status] || 'text-ink-secondary'
                                          }`}
                                        >
                                          [{statusLabelMap[entry.overall_status] || entry.overall_status}]
                                        </span>
                                      )}
                                    </div>
                                    {isMine && (
                                      <button
                                        type="button"
                                        title="Load into input box to edit"
                                        onClick={() => handleLoadOwnIntoInput(entry)}
                                        className="p-0.5 rounded-xs text-ink-muted hover:text-brand-navy shrink-0 cursor-pointer"
                                      >
                                        <Pencil className="w-3 h-3" />
                                      </button>
                                    )}
                                  </div>
                                  <p className="text-ink-secondary whitespace-pre-wrap">
                                    {entry.comment || '—'}
                                  </p>
                                </div>
                              );
                            })}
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

      {/* Previous-week incomplete alert modal (in-app, no window.alert) */}
      <ModalShell
        isOpen={Boolean(lockedAlert)}
        onClose={() => setLockedAlert(null)}
        title="Previous Week Report Required"
        subtitle="Please complete the prior week class report before continuing"
        icon={<AlertTriangle className="w-4 h-4 text-status-failed" />}
        maxWidthClass="max-w-md"
        footer={
          <>
            <Button variant="outline" onClick={() => setLockedAlert(null)}>
              Close
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                if (lockedAlert) scrollToWeek(lockedAlert.blockingWeek.weekNumber);
                setLockedAlert(null);
              }}
            >
              Go to {lockedAlert?.blockingWeek.label}
            </Button>
          </>
        }
      >
        {lockedAlert && (
          <div className="space-y-2.5 text-xs text-ink-secondary leading-relaxed">
            <p>
              <strong>Urgent:</strong> Before updating{' '}
              <strong className="text-ink-primary">
                {lockedAlert.attemptedWeek.label} ({lockedAlert.attemptedWeek.dateRangeLabel})
              </strong>
              , please complete and save your class report for{' '}
              <strong className="text-status-failed">
                {lockedAlert.blockingWeek.label} ({lockedAlert.blockingWeek.dateRangeLabel})
              </strong>
              .
            </p>
            <p className="text-[11px] text-ink-muted">
              A minimum of <span className="font-mono">{MIN_FEEDBACK_CHARS}</span> characters is required before saving.
            </p>
          </div>
        )}
      </ModalShell>
    </div>
  );
};
