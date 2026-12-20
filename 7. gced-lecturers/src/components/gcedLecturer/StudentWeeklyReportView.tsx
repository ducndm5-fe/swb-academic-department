/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState, useCallback, useRef } from 'react';
import * as XLSX from 'xlsx';
import {
  Save,
  Download,
  Search,
  Users,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertTriangle,
  Database,
  RefreshCw,
  Pencil,
  Lock,
  RotateCcw,
} from 'lucide-react';
import {
  GcedClassInfo,
  GcedLecturerProfile,
  GcedTermOption,
  GcedWeekBucket,
  StudentWeeklyRating,
  StudentWeeklyReportRow,
} from '../../types/gcedPortal';
import {
  fetchStudentWeeklyReports,
  resolveDisplayHandle,
  upsertStudentWeeklyReports,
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

const RATING_OPTIONS: {
  value: StudentWeeklyRating;
  label: string;
  selectClass: string;
  badgeClass: string;
}[] = [
  { value: '', label: 'Status…', selectClass: 'text-ink-muted', badgeClass: 'text-ink-muted' },
  { value: 'excelling', label: 'Excelling', selectClass: 'text-status-completed', badgeClass: 'text-status-completed' },
  { value: 'on_track', label: 'On Track', selectClass: 'text-status-studying', badgeClass: 'text-status-studying' },
  { value: 'needs_support', label: 'Needs Support', selectClass: 'text-status-warning', badgeClass: 'text-status-warning' },
  { value: 'at_risk', label: 'At Risk', selectClass: 'text-status-failed', badgeClass: 'text-status-failed' },
];

const ratingLabelMap: Record<string, string> = {
  excelling: 'Excelling',
  on_track: 'On Track',
  needs_support: 'Needs Support',
  at_risk: 'At Risk',
};

const ratingTextClassMap: Record<string, string> = {
  excelling: 'text-emerald-700',
  on_track: 'text-blue-700',
  needs_support: 'text-amber-700',
  at_risk: 'text-rose-700',
};

interface StudentWeeklyReportViewProps {
  term: GcedTermOption;
  lecturer: GcedLecturerProfile;
  allLecturers: GcedLecturerProfile[];
  userEmail?: string;
  classes: GcedClassInfo[];
  initialClassName?: string;
  initialWeekNumber?: number;
  onTableMissing: () => void;
  onOpenSqlModal: () => void;
}

interface StoredStudentDraft {
  inputs: Record<string, { rating: StudentWeeklyRating; comment: string }>;
  dirtyKeys: string[];
  savedAt: string;
}

export const StudentWeeklyReportView: React.FC<StudentWeeklyReportViewProps> = ({
  term,
  lecturer,
  allLecturers,
  userEmail,
  classes,
  initialClassName,
  initialWeekNumber,
  onTableMissing,
  onOpenSqlModal,
}) => {
  const [selectedClassName, setSelectedClassName] = useState<string>(
    initialClassName && classes.some((c) => c.className === initialClassName)
      ? initialClassName
      : classes[0]?.className || ''
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [showSavedComments, setShowSavedComments] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [tableMissing, setTableMissing] = useState(false);
  const [saveNotice, setSaveNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // All saved rows from DB (both self & co-lecturers)
  const [allRows, setAllRows] = useState<StudentWeeklyReportRow[]>([]);
  // Current unsaved input values only (cleared right after Save so saved feedback lives below)
  const [myInputs, setMyInputs] = useState<
    Record<string, { rating: StudentWeeklyRating; comment: string }>
  >({});
  const [dirtyKeys, setDirtyKeys] = useState<Set<string>>(new Set());
  const [draftMeta, setDraftMeta] = useState<{ savedAt: string; restored: boolean } | null>(null);
  const [validationAttempted, setValidationAttempted] = useState(false);
  const [lockedAlert, setLockedAlert] = useState<{
    attemptedWeek: GcedWeekBucket;
    blockingWeek: GcedWeekBucket;
    missingCount: number;
  } | null>(null);

  const weekHeaderRefs = useRef<Record<number, HTMLTableCellElement | null>>({});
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
        ? `gced_swr_draft::${term.termCode}::${activeClass.className}::${normalizeHandle(myDisplayHandle)}`
        : '',
    [term.termCode, activeClass, myDisplayHandle]
  );

  const loadReports = useCallback(async (preserveDraft = true) => {
    if (!activeClass) return;
    setIsLoading(true);
    try {
      const { rows, tableMissing: missing } = await fetchStudentWeeklyReports(
        term.termCode,
        activeClass.className
      );
      setAllRows(rows);
      setTableMissing(missing);
      if (missing) onTableMissing();

      const key = `gced_swr_draft::${term.termCode}::${activeClass.className}::${normalizeHandle(myDisplayHandle)}`;
      if (preserveDraft) {
        const stored = loadLocalDraft<StoredStudentDraft>(key);
        if (stored && stored.dirtyKeys && stored.dirtyKeys.length > 0) {
          setMyInputs(stored.inputs || {});
          setDirtyKeys(new Set(stored.dirtyKeys));
          setDraftMeta({ savedAt: stored.savedAt || new Date().toISOString(), restored: true });
          hydratedDraftKeyRef.current = key;
          setValidationAttempted(false);
          return;
        }
      }

      // Keep input boxes empty on load so saved feedback (including own) displays cleanly below
      setMyInputs({});
      setDirtyKeys(new Set());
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

  // Auto-save unsaved edits to localStorage so accidental reloads never lose progress
  useEffect(() => {
    if (!draftStorageKey || isLoading || hydratedDraftKeyRef.current !== draftStorageKey) return;
    if (dirtyKeys.size === 0) return;

    const timer = window.setTimeout(() => {
      const savedAt = new Date().toISOString();
      saveLocalDraft<StoredStudentDraft>(draftStorageKey, {
        inputs: myInputs,
        dirtyKeys: Array.from(dirtyKeys),
        savedAt,
      });
      setDraftMeta((prev) => ({ savedAt, restored: Boolean(prev?.restored) }));
    }, 250);

    return () => window.clearTimeout(timer);
  }, [draftStorageKey, isLoading, myInputs, dirtyKeys]);

  // Scroll directly to initialWeekNumber when navigated from Overview
  useEffect(() => {
    if (!isLoading && initialWeekNumber && activeClass) {
      const t = window.setTimeout(() => {
        const el = weekHeaderRefs.current[initialWeekNumber];
        if (el) el.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      }, 150);
      return () => window.clearTimeout(t);
    }
  }, [isLoading, initialWeekNumber, activeClass]);

  const handleDiscardDraft = () => {
    if (draftStorageKey) clearLocalDraft(draftStorageKey);
    setMyInputs({});
    setDirtyKeys(new Set());
    setDraftMeta(null);
    setValidationAttempted(false);
    setSaveNotice(null);
  };

  // Index ALL saved rows (own + co-lecturers) by `${studentKey}::${weekNumber}`
  const savedCommentsMap = useMemo(() => {
    const map = new Map<string, StudentWeeklyReportRow[]>();
    for (const r of allRows) {
      if (!r.comment?.trim() && !r.rating) continue;
      const key = `${r.student_key}::${r.week_number}`;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(r);
    }
    // Sort own saved entry first, then alphabetically by author handle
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

  const filteredStudents = useMemo(() => {
    if (!activeClass) return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return activeClass.students;
    return activeClass.students.filter(
      (s) =>
        s.fullName.toLowerCase().includes(q) ||
        s.studentCode.toLowerCase().includes(q) ||
        s.studentLogin.toLowerCase().includes(q)
    );
  }, [activeClass, searchQuery]);

  // Count how many students have valid saved feedback (>= 25 chars) by THIS lecturer per week
  const savedValidCountByWeek = useMemo(() => {
    const map = new Map<number, number>();
    if (!activeClass) return map;
    for (const w of activeClass.weeks) {
      let done = 0;
      for (const st of activeClass.students) {
        const list = savedCommentsMap.get(`${st.studentKey}::${w.weekNumber}`) || [];
        const own = list.find((r) => myAliases.has(normalizeHandle(r.lecturer_user)));
        if (own && (own.comment || '').trim().length >= MIN_FEEDBACK_CHARS) {
          done++;
        }
      }
      map.set(w.weekNumber, done);
    }
    return map;
  }, [activeClass, savedCommentsMap, myAliases]);

  const getOwnSavedLength = useCallback(
    (studentKey: string, weekNumber: number): number => {
      const list = savedCommentsMap.get(`${studentKey}::${weekNumber}`) || [];
      const own = list.find((r) => myAliases.has(normalizeHandle(r.lecturer_user)));
      return own ? (own.comment || '').trim().length : 0;
    },
    [savedCommentsMap, myAliases]
  );

  // Earliest incomplete prior week before `weekNumber`
  const getBlockingPriorWeek = useCallback(
    (weekNumber: number): { week: GcedWeekBucket; missingCount: number } | null => {
      if (!activeClass || activeClass.students.length === 0 || weekNumber <= 1) return null;
      const totalStudents = activeClass.students.length;
      for (const w of activeClass.weeks) {
        if (w.weekNumber >= weekNumber) break;
        const done = savedValidCountByWeek.get(w.weekNumber) || 0;
        if (done < totalStudents) {
          return { week: w, missingCount: totalStudents - done };
        }
      }
      return null;
    },
    [activeClass, savedValidCountByWeek]
  );

  // Detect the week covering today's date (e.g. '2nd week' 28/12 - 03/01)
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
    const el = weekHeaderRefs.current[weekNumber];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  };

  // Validate active interacted weeks: EVERY student in those weeks must have >= 25 chars
  const touchedWeekNumbers = useMemo(() => {
    const set = new Set<number>();
    for (const k of dirtyKeys) {
      const wNum = Number(k.split('::')[1]);
      if (Number.isFinite(wNum) && wNum > 0) set.add(wNum);
    }
    return Array.from(set).sort((a, b) => a - b);
  }, [dirtyKeys]);

  const touchedWeekValidation = useMemo(() => {
    const invalidByWeek = new Map<number, { blank: number; tooShort: number }>();
    const invalidCellKeys = new Set<string>();
    if (!activeClass) return { invalidByWeek, invalidCellKeys };

    for (const wNum of touchedWeekNumbers) {
      let blank = 0;
      let tooShort = 0;
      for (const st of activeClass.students) {
        const key = `${st.studentKey}::${wNum}`;
        const hasInput = Object.prototype.hasOwnProperty.call(myInputs, key);
        const effLen = hasInput
          ? (myInputs[key]?.comment || '').trim().length
          : getOwnSavedLength(st.studentKey, wNum);

        if (effLen === 0) {
          blank++;
          invalidCellKeys.add(key);
        } else if (effLen < MIN_FEEDBACK_CHARS) {
          tooShort++;
          invalidCellKeys.add(key);
        }
      }
      if (blank > 0 || tooShort > 0) {
        invalidByWeek.set(wNum, { blank, tooShort });
      }
    }

    return { invalidByWeek, invalidCellKeys };
  }, [activeClass, touchedWeekNumbers, myInputs, getOwnSavedLength]);

  const handleLockedAttempt = (week: GcedWeekBucket) => {
    const blocker = getBlockingPriorWeek(week.weekNumber);
    if (!blocker) return;
    setLockedAlert({
      attemptedWeek: week,
      blockingWeek: blocker.week,
      missingCount: blocker.missingCount,
    });
  };

  const handleCellChange = (
    studentKey: string,
    weekNumber: number,
    patch: Partial<{ rating: StudentWeeklyRating; comment: string }>
  ) => {
    const blocker = getBlockingPriorWeek(weekNumber);
    if (blocker) {
      const targetWeek = activeClass?.weeks.find((w) => w.weekNumber === weekNumber);
      if (targetWeek) {
        setLockedAlert({
          attemptedWeek: targetWeek,
          blockingWeek: blocker.week,
          missingCount: blocker.missingCount,
        });
      }
      return;
    }

    const key = `${studentKey}::${weekNumber}`;
    setMyInputs((prev) => {
      const current = prev[key] || { rating: '', comment: '' };
      return {
        ...prev,
        [key]: { ...current, ...patch },
      };
    });
    setDirtyKeys((prev) => {
      const next = new Set(prev);
      next.add(key);
      return next;
    });
    setSaveNotice(null);
  };

  const handleLoadOwnIntoInput = (row: StudentWeeklyReportRow) => {
    const key = `${row.student_key}::${row.week_number}`;
    setMyInputs((prev) => ({
      ...prev,
      [key]: {
        rating: (row.rating || '') as StudentWeeklyRating,
        comment: row.comment || '',
      },
    }));
    setDirtyKeys((prev) => {
      const next = new Set(prev);
      next.add(key);
      return next;
    });
    setSaveNotice(null);
  };

  const handleSave = async () => {
    if (!activeClass || dirtyKeys.size === 0) return;
    setSaveNotice(null);

    // Block save if any interacted week has a missing or < 25 character feedback
    if (touchedWeekValidation.invalidByWeek.size > 0) {
      setValidationAttempted(true);
      const details: string[] = [];
      for (const [wNum, counts] of touchedWeekValidation.invalidByWeek.entries()) {
        const wLabel = activeClass.weeks.find((w) => w.weekNumber === wNum)?.label || `Week ${wNum}`;
        const parts: string[] = [];
        if (counts.blank > 0) parts.push(`${counts.blank} blank`);
        if (counts.tooShort > 0) parts.push(`${counts.tooShort} under ${MIN_FEEDBACK_CHARS} chars`);
        details.push(`${wLabel} (${parts.join(', ')})`);
      }
      setSaveNotice({
        type: 'error',
        text: `Cannot save yet: Every student in an active week must have weekly feedback with at least ${MIN_FEEDBACK_CHARS} characters. Please complete: ${details.join('; ')}.`,
      });
      // Scroll to the first incomplete week column so the user sees highlighted cells immediately
      const firstInvalidWeek = Array.from(touchedWeekValidation.invalidByWeek.keys())[0];
      if (firstInvalidWeek) scrollToWeek(firstInvalidWeek);
      return;
    }

    setIsSaving(true);

    try {
      const payload: StudentWeeklyReportRow[] = [];
      for (const key of dirtyKeys) {
        const [studentKey, weekStr] = key.split('::');
        const weekNum = Number(weekStr);
        const student = activeClass.students.find((s) => s.studentKey === studentKey);
        const week = activeClass.weeks.find((w) => w.weekNumber === weekNum);
        const val = myInputs[key] || { rating: '', comment: '' };
        // If user already has a saved row under a legacy alias (e.g. '00263182'), update that row or save with friendly handle
        const existingOwn = (savedCommentsMap.get(key) || []).find((r) =>
          myAliases.has(normalizeHandle(r.lecturer_user))
        );
        payload.push({
          term_code: term.termCode,
          semester: term.semester,
          year: term.year,
          half: activeClass.half || '',
          class_name: activeClass.className,
          week_number: weekNum,
          week_start: week?.startDate || null,
          week_end: week?.endDate || null,
          student_key: studentKey,
          student_code: student?.studentCode || null,
          student_name: student?.fullName || null,
          lecturer_user: existingOwn?.lecturer_user || myDisplayHandle,
          lecturer_name: lecturer.fullName,
          rating: val.rating,
          comment: val.comment.trim(),
        });
      }

      const res = await upsertStudentWeeklyReports(term.termCode, activeClass.className, payload);
      if (res.success) {
        // Optimistically move saved comments down below and clear the input boxes immediately
        setAllRows((prev) => {
          const map = new Map<string, StudentWeeklyReportRow>();
          for (const r of prev) {
            map.set(`${r.week_number}::${r.student_key}::${normalizeHandle(r.lecturer_user)}`, r);
          }
          for (const r of payload) {
            const k = `${r.week_number}::${r.student_key}::${normalizeHandle(r.lecturer_user)}`;
            if (!r.rating && !r.comment.trim()) {
              map.delete(k);
            } else {
              map.set(k, { ...r, updated_at: new Date().toISOString() });
            }
          }
          return Array.from(map.values());
        });
        if (draftStorageKey) clearLocalDraft(draftStorageKey);
        setMyInputs({});
        setDirtyKeys(new Set());
        setDraftMeta(null);
        setValidationAttempted(false);

        if (res.tableMissing) {
          setTableMissing(true);
          onTableMissing();
          setSaveNotice({
            type: 'success',
            text: `Saved ${payload.length} feedback item(s) locally and moved below.`,
          });
        } else {
          setSaveNotice({
            type: 'success',
            text: `Saved ${payload.length} update(s) to Supabase. Feedback is now displayed below each cell.`,
          });
          await loadReports(false);
        }
      } else {
        setSaveNotice({
          type: 'error',
          text: res.error || 'Failed to save student performance reports.',
        });
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleExportExcel = () => {
    if (!activeClass) return;
    const header = [
      'No.',
      'Student ID',
      'Student Name',
      ...activeClass.weeks.map((w) => `${w.label} (${w.dateRangeLabel})`),
    ];
    const body = activeClass.students.map((st, idx) => {
      const weekCells = activeClass.weeks.map((w) => {
        const key = `${st.studentKey}::${w.weekNumber}`;
        const entries = savedCommentsMap.get(key) || [];
        return entries
          .map((o) => {
            const author = formatAuthorHandle(o.lecturer_user);
            const rLabel = o.rating ? `[${ratingLabelMap[o.rating] || o.rating}] ` : '';
            return `${author}: ${rLabel}${(o.comment || '').trim()}`;
          })
          .join('\n');
      });
      return [idx + 1, st.studentCode, st.fullName, ...weekCells];
    });

    const ws = XLSX.utils.aoa_to_sheet([
      [`Student Performance Weekly Report — ${activeClass.className} (${term.termCode})`],
      [`Lecturer: ${lecturer.fullName} (${myDisplayHandle})`],
      [],
      header,
      ...body,
    ]);
    ws['!cols'] = [
      { wch: 6 },
      { wch: 15 },
      { wch: 28 },
      ...activeClass.weeks.map(() => ({ wch: 30 })),
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Student Report');
    XLSX.writeFile(wb, `Student_Report_${activeClass.className}_${term.termCode}.xlsx`);
  };

  if (classes.length === 0) {
    return (
      <EmptyState
        icon={<Users className="w-5 h-5" />}
        title={`No EGC/GCS classes assigned for ${term.termCode}`}
        description="Student Performance Reports automatically map to classes where your handle appears in the timetable (sched_list)."
      />
    );
  }

  return (
    <div className="space-y-4">
      {/* Header Controls Bar */}
      <SectionCard padding="md">
        <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label htmlFor="swr-class" className="block text-[11px] font-semibold text-ink-muted mb-1">
                Class (EGC / GCS)
              </label>
              <select
                id="swr-class"
                value={selectedClassName}
                onChange={(e) => setSelectedClassName(e.target.value)}
                className="bg-surface border border-border-hairline rounded-[var(--radius-md)] px-3 py-2 text-xs font-bold font-mono text-ink-primary focus:outline-none focus:ring-2 focus:ring-brand-red/30 min-w-[210px]"
              >
                {classes.map((c) => (
                  <option key={c.className} value={c.className}>
                    {c.className} — {c.students.length} students
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="swr-search" className="block text-[11px] font-semibold text-ink-muted mb-1">
                Search Student
              </label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="swr-search"
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Name or student ID…"
                  className="bg-surface border border-border-hairline rounded-[var(--radius-md)] pl-8 pr-3 py-2 text-xs text-ink-primary placeholder:text-ink-muted/70 focus:outline-none focus:ring-2 focus:ring-brand-red/30 w-52"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowSavedComments((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-ink-secondary bg-surface-subtle hover:bg-slate-200/70 border border-border-hairline rounded-[var(--radius-md)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {showSavedComments ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              <span>{showSavedComments ? 'Feedback Shown' : 'Feedback Hidden'}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {dirtyKeys.size > 0 && (
              <span className="text-xs font-mono tabular-nums font-semibold text-status-warning mr-1">
                {dirtyKeys.size} unsaved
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
              disabled={dirtyKeys.size === 0 || isSaving}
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
            <span>{activeClass.weeks.length} weeks</span>
            {activeClass.coLecturerHandles.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  Teaching team:{' '}
                  <span className="font-mono font-medium text-[#002D72]">
                    {activeClass.coLecturerHandles.join(', ')}
                  </span>
                </span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span className="text-[11px]">
              Minimum <strong className="font-mono">{MIN_FEEDBACK_CHARS}</strong> characters required for every student in the active week before saving. Saved comments move below each cell under <span className="font-mono font-semibold text-ink-primary">{myDisplayHandle}</span>.
            </span>
          </div>
        )}
      </SectionCard>

      {/* Auto-saved draft notice */}
      {draftMeta && dirtyKeys.size > 0 && (
        <div
          role="status"
          className="rounded-[var(--radius-md)] border border-blue-200 bg-blue-50/70 px-4 py-2.5 text-xs text-brand-navy flex flex-col sm:flex-row sm:items-center justify-between gap-2"
        >
          <span>
            {draftMeta.restored ? 'Restored unsaved draft from your browser' : 'Draft auto-saved locally'} ({dirtyKeys.size} cell{dirtyKeys.size === 1 ? '' : 's'}).{' '}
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

      {/* Urgent previous-week incomplete banner when current week is active */}
      {currentWeek && currentWeekBlocker && (
        <div
          role="alert"
          className="rounded-[var(--radius-md)] border border-status-failed-border bg-status-failed-bg px-4 py-3 text-xs text-status-failed flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              <strong>Urgent:</strong> You are currently in <strong>{currentWeek.label} ({currentWeek.dateRangeLabel})</strong>, but{' '}
              <strong>{currentWeekBlocker.week.label} ({currentWeekBlocker.week.dateRangeLabel})</strong> is incomplete ({currentWeekBlocker.missingCount} student{currentWeekBlocker.missingCount === 1 ? '' : 's'} missing or under {MIN_FEEDBACK_CHARS} characters). Please update and save <strong>{currentWeekBlocker.week.label}</strong> first before typing in {currentWeek.label}.
            </span>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => scrollToWeek(currentWeekBlocker.week.weekNumber)}
            className="whitespace-nowrap shrink-0 bg-surface"
          >
            Go to {currentWeekBlocker.week.label}
          </Button>
        </div>
      )}

      {/* Missing SQL table notice */}
      {tableMissing && (
        <div className="rounded-[var(--radius-md)] border border-status-warning-border bg-status-warning-bg px-4 py-3 text-xs text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2">
            <Database className="w-4 h-4 text-status-warning shrink-0 mt-0.5" />
            <span>
              Table <span className="font-mono font-semibold">gced_student_weekly_reports</span> is not yet created in Supabase. Edits are temporarily cached locally until your admin runs the SQL migration.
            </span>
          </div>
          <Button variant="outline" size="sm" onClick={onOpenSqlModal} className="whitespace-nowrap shrink-0">
            View SQL Setup
          </Button>
        </div>
      )}

      {/* Save Feedback */}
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

      {/* Weekly Spreadsheet Matrix (Full-width) */}
      <SectionCard padding="none" className="overflow-hidden">
        {isLoading ? (
          <div className="p-8 space-y-3">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-14 rounded-[var(--radius-sm)] bg-surface-subtle animate-pulse" />
            ))}
          </div>
        ) : !activeClass || activeClass.students.length === 0 ? (
          <div className="p-8">
            <EmptyState
              icon={<Users className="w-5 h-5" />}
              title="No active students enrolled in this class"
              description="Check std_list for this class and term in Supabase."
              className="border-0 shadow-none py-6"
            />
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[75vh] overflow-y-auto">
            <table className="w-full border-collapse text-xs">
              <thead className="sticky top-0 z-20 bg-surface-subtle">
                <tr>
                  <th className="sticky left-0 z-30 bg-surface-subtle border-b border-r border-border-hairline px-3 py-3 text-left font-bold text-ink-primary min-w-[230px] max-w-[230px]">
                    <div>Student Name</div>
                    <div className="text-[10px] font-normal text-ink-muted font-mono mt-0.5">
                      {activeClass.className} · {filteredStudents.length} students
                    </div>
                  </th>
                  {activeClass.weeks.map((week) => {
                    const done = savedValidCountByWeek.get(week.weekNumber) || 0;
                    const total = activeClass.students.length;
                    const blocker = getBlockingPriorWeek(week.weekNumber);
                    const isCurrent = currentWeek?.weekNumber === week.weekNumber;

                    return (
                      <th
                        key={week.weekNumber}
                        ref={(el) => {
                          weekHeaderRefs.current[week.weekNumber] = el;
                        }}
                        className={`border-b border-r border-border-hairline px-3 py-2.5 text-left font-bold text-ink-primary min-w-[225px] align-top ${
                          isCurrent ? 'bg-blue-50/70' : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1">
                            {blocker && <Lock className="w-3 h-3 text-status-warning shrink-0" />}
                            <span>{week.label}</span>
                            {isCurrent && (
                              <span className="text-[10px] font-semibold text-brand-navy ml-1">
                                (Current)
                              </span>
                            )}
                          </span>
                          <span className="text-[10px] font-mono font-normal text-ink-muted tabular-nums">
                            {week.sessionCount}s
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 mt-0.5">
                          <span className="text-[11px] font-mono font-normal text-ink-secondary tabular-nums">
                            {week.dateRangeLabel}
                          </span>
                          <span
                            className={`text-[10px] font-mono tabular-nums ${
                              total > 0 && done === total
                                ? 'text-status-completed font-semibold'
                                : 'text-ink-muted font-normal'
                            }`}
                          >
                            {done}/{total}
                          </span>
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {filteredStudents.map((student, sIdx) => (
                  <tr
                    key={student.studentKey}
                    className="border-b border-border-hairline hover:bg-surface-subtle/30"
                  >
                    <td className="sticky left-0 z-10 bg-surface border-r border-border-hairline px-3 py-2.5 align-top min-w-[230px] max-w-[230px]">
                      <div className="flex items-start gap-2">
                        <span className="font-mono tabular-nums text-[11px] text-ink-muted w-5 shrink-0 pt-0.5">
                          {sIdx + 1}
                        </span>
                        <div className="min-w-0">
                          <div className="font-semibold text-ink-primary leading-snug">
                            {student.fullName}
                          </div>
                          <div className="text-[11px] font-mono text-ink-muted mt-0.5 truncate">
                            {student.studentCode}
                            {student.studentLogin ? ` · ${student.studentLogin}` : ''}
                          </div>
                        </div>
                      </div>
                    </td>

                    {activeClass.weeks.map((week) => {
                      const key = `${student.studentKey}::${week.weekNumber}`;
                      const cell = myInputs[key] || { rating: '', comment: '' };
                      const isDirty = dirtyKeys.has(key);
                      const isTouchedWeek = touchedWeekNumbers.includes(week.weekNumber);
                      const blocker = getBlockingPriorWeek(week.weekNumber);
                      const isLockedWeek = Boolean(blocker);
                      const trimmedLen = cell.comment.trim().length;
                      const savedOwnLen = getOwnSavedLength(student.studentKey, week.weekNumber);
                      const showInvalid =
                        validationAttempted &&
                        isTouchedWeek &&
                        touchedWeekValidation.invalidCellKeys.has(key);
                      const showCharCount =
                        !isLockedWeek &&
                        (isDirty || showInvalid || (trimmedLen > 0 && trimmedLen < MIN_FEEDBACK_CHARS));
                      const savedEntries = savedCommentsMap.get(key) || [];
                      const selectedRatingObj =
                        RATING_OPTIONS.find((o) => o.value === cell.rating) || RATING_OPTIONS[0];

                      return (
                        <td
                          key={week.weekNumber}
                          onClick={isLockedWeek ? () => handleLockedAttempt(week) : undefined}
                          className={`border-r border-border-hairline p-2 align-top min-w-[225px] ${
                            showInvalid
                              ? 'bg-status-failed-bg/35'
                              : isDirty
                                ? 'bg-status-warning-bg/50'
                                : isLockedWeek
                                  ? 'bg-surface-subtle/35 cursor-not-allowed'
                                  : 'bg-surface'
                          }`}
                        >
                          <div className="space-y-1.5">
                            <select
                              value={cell.rating}
                              disabled={isLockedWeek}
                              aria-label={`${student.fullName} ${week.label} status`}
                              onChange={(e) =>
                                handleCellChange(student.studentKey, week.weekNumber, {
                                  rating: e.target.value as StudentWeeklyRating,
                                })
                              }
                              className={`w-full text-[11px] font-semibold bg-surface-subtle/70 border border-border-hairline rounded-[var(--radius-sm)] px-2 py-1 focus:outline-none focus:ring-1 focus:ring-brand-red/40 ${
                                isLockedWeek ? 'opacity-60 pointer-events-none' : 'cursor-pointer'
                              } ${selectedRatingObj.selectClass}`}
                            >
                              {RATING_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>

                            <textarea
                              rows={2}
                              value={cell.comment}
                              readOnly={isLockedWeek}
                              aria-label={`${student.fullName} ${week.label} comment`}
                              onFocus={isLockedWeek ? () => handleLockedAttempt(week) : undefined}
                              onChange={(e) =>
                                handleCellChange(student.studentKey, week.weekNumber, {
                                  comment: e.target.value,
                                })
                              }
                              placeholder={
                                isLockedWeek
                                  ? `Complete ${blocker?.week.label} first…`
                                  : `Add weekly feedback (min ${MIN_FEEDBACK_CHARS} chars)…`
                              }
                              className={`w-full text-[11px] leading-snug text-ink-primary placeholder:text-ink-muted/60 rounded-[var(--radius-sm)] px-2 py-1.5 resize-y focus:outline-none ${
                                isLockedWeek
                                  ? 'bg-surface-subtle/50 border border-border-hairline/70 cursor-not-allowed'
                                  : showInvalid
                                    ? 'bg-surface border border-status-failed focus:ring-1 focus:ring-status-failed/40'
                                    : 'bg-transparent border border-border-hairline focus:bg-surface focus:ring-1 focus:ring-brand-red/40'
                              }`}
                            />

                            {showCharCount && (
                              <div className="flex items-center justify-between text-[10px] font-mono tabular-nums px-0.5">
                                <span
                                  className={
                                    trimmedLen >= MIN_FEEDBACK_CHARS
                                      ? 'text-status-completed font-semibold'
                                      : showInvalid
                                        ? 'text-status-failed font-semibold'
                                        : 'text-status-warning font-medium'
                                  }
                                >
                                  {trimmedLen === 0 && !isDirty && savedOwnLen < MIN_FEEDBACK_CHARS
                                    ? 'Required'
                                    : `${trimmedLen}/${MIN_FEEDBACK_CHARS} chars`}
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

                            {/* Saved comments (both own & co-lecturers displayed below!) */}
                            {showSavedComments && savedEntries.length > 0 && (
                              <div className="pt-1 border-t border-border-hairline/70 space-y-1">
                                {savedEntries.map((entry) => {
                                  const isMine = myAliases.has(normalizeHandle(entry.lecturer_user));
                                  const authorLabel = isMine
                                    ? myDisplayHandle
                                    : formatAuthorHandle(entry.lecturer_user);

                                  return (
                                    <div
                                      key={`${entry.lecturer_user}-${entry.student_key}-${entry.week_number}`}
                                      className="group text-[10.5px] leading-snug bg-surface-subtle/60 rounded-[var(--radius-sm)] px-2 py-1 text-ink-secondary"
                                    >
                                      <div className="flex items-start justify-between gap-1">
                                        <div className="min-w-0 break-words">
                                          <span className="font-mono font-semibold text-brand-navy">
                                            {authorLabel}:
                                          </span>{' '}
                                          {entry.rating && (
                                            <span
                                              className={`font-semibold mr-1 ${
                                                ratingTextClassMap[entry.rating] || 'text-ink-primary'
                                              }`}
                                            >
                                              [{ratingLabelMap[entry.rating] || entry.rating}]
                                            </span>
                                          )}
                                          <span className="whitespace-pre-wrap">{entry.comment}</span>
                                        </div>
                                        {isMine && (
                                          <button
                                            type="button"
                                            title="Load into input box to edit"
                                            onClick={() => handleLoadOwnIntoInput(entry)}
                                            className="p-0.5 rounded-xs text-ink-muted hover:text-brand-navy shrink-0 opacity-70 group-hover:opacity-100 transition-opacity cursor-pointer"
                                          >
                                            <Pencil className="w-2.5 h-2.5" />
                                          </button>
                                        )}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      {/* Previous-week incomplete alert modal (in-app, no window.alert) */}
      <ModalShell
        isOpen={Boolean(lockedAlert)}
        onClose={() => setLockedAlert(null)}
        title="Previous Week Update Required"
        subtitle="Please complete prior week feedback before continuing"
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
              <strong>Urgent:</strong> Before entering feedback for{' '}
              <strong className="text-ink-primary">
                {lockedAlert.attemptedWeek.label} ({lockedAlert.attemptedWeek.dateRangeLabel})
              </strong>
              , you must complete and save all students for{' '}
              <strong className="text-status-failed">
                {lockedAlert.blockingWeek.label} ({lockedAlert.blockingWeek.dateRangeLabel})
              </strong>
              .
            </p>
            <p className="text-[11px] text-ink-muted">
              Currently <strong>{lockedAlert.missingCount}</strong> student
              {lockedAlert.missingCount === 1 ? '' : 's'} in {lockedAlert.blockingWeek.label}{' '}
              {lockedAlert.missingCount === 1 ? 'is' : 'are'} missing saved feedback (minimum{' '}
              <span className="font-mono">{MIN_FEEDBACK_CHARS}</span> characters per student).
            </p>
          </div>
        )}
      </ModalShell>
    </div>
  );
};
