import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  CalendarDays,
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Database,
  Download,
  FileText,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Table2,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  AssignmentPerson,
  AssignmentPriority,
  AssignmentRoleGroup,
  AssignmentStatus,
  AssignmentTask,
  addAssignmentPerson,
  createAssignmentTask,
  createAssignmentTasksBatch,
  deleteAssignmentPerson,
  deleteAssignmentTask,
  loadAssignmentsData,
  updateAssignmentTask,
} from '../../services/assignmentsService';
import {
  ASSIGNMENT_CATEGORIES,
  ASSIGNMENT_PRIORITY_LIST,
  ASSIGNMENT_PRIORITY_MAP,
  ASSIGNMENT_STATUS_LIST,
  ASSIGNMENT_STATUS_MAP,
  addDaysIso,
  buildMergedRosters,
  exportAssignmentsToExcel,
  formatShortDateVn,
  formatWeekRangeLabel,
  getIsoWeekNumber,
  getMondayIso,
  getTodayIso,
  getWeekDays,
  getWeekDeltaLabel,
  isTaskDueToday,
  isTaskOverdue,
} from './assignmentsConfig';
import {
  AssignmentsSqlModal,
  CarryOverModal,
  PeopleManagerModal,
  TaskEditorModal,
  WeeklyReportModal,
} from './AssignmentsModals';
import { useAuth } from '../AuthGate';

type ViewMode = 'table' | 'calendar' | 'assignee';

interface InlineCellPopoverProps {
  handles: string[];
  options: AssignmentPerson[];
  nameMap: Map<string, string>;
  roleGroup: 'assign_to' | 'report_to';
  onSave: (next: string[]) => Promise<void>;
  onAddPerson: (handle: string, roleGroup: AssignmentRoleGroup, displayName?: string) => Promise<void>;
  disabled?: boolean;
}

const InlinePeopleCell: React.FC<InlineCellPopoverProps> = ({
  handles,
  options,
  nameMap,
  roleGroup,
  onSave,
  onAddPerson,
  disabled = false,
}) => {
  const [open, setOpen] = useState(false);
  const [newHandle, setNewHandle] = useState('');
  const [adding, setAdding] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onClickOutside);
    window.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onClickOutside);
      window.removeEventListener('keydown', onEsc);
    };
  }, [open]);

  const allHandles = useMemo(() => {
    const set = new Set<string>(options.map((o) => o.handle));
    handles.forEach((h) => set.add(h));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [options, handles]);

  const toggle = async (h: string) => {
    if (disabled) return;
    const next = handles.includes(h) ? handles.filter((x) => x !== h) : [...handles, h];
    await onSave(next);
  };

  const handleQuickAdd = async () => {
    const clean = newHandle.trim().toLowerCase().replace(/\s+/g, '');
    if (!clean || disabled) return;
    setAdding(true);
    try {
      await onAddPerson(clean, roleGroup);
      if (!handles.includes(clean)) {
        await onSave([...handles, clean]);
      }
      setNewHandle('');
    } finally {
      setAdding(false);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        className="w-full text-left min-h-[28px] px-1.5 py-1 rounded-[var(--radius-sm)] hover:bg-slate-100/90 transition-colors flex flex-wrap items-center gap-x-1 gap-y-0.5 disabled:opacity-60"
        title="Bấm để chọn / thêm người"
      >
        {handles.length > 0 ? (
          handles.map((h, i) => (
            <span
              key={h}
              title={nameMap.get(h) || h}
              className="text-xs font-medium text-ink-primary whitespace-nowrap"
            >
              {h}
              {i < handles.length - 1 ? <span className="text-ink-muted">,</span> : ''}
            </span>
          ))
        ) : (
          <span className="text-xs text-slate-400 hover:text-blue-700 inline-flex items-center gap-1">
            <Plus className="w-3 h-3" />
            <span>Chọn</span>
          </span>
        )}
      </button>

      {open && (
        <div className="absolute left-0 top-full mt-1 z-30 w-56 bg-white border border-border-hairline rounded-[var(--radius-md)] shadow-lg p-2 space-y-1.5">
          <div className="text-[11px] font-semibold text-ink-muted px-1">
            {roleGroup === 'assign_to' ? 'Assign to' : 'Report to'}
          </div>
          <div className="max-h-48 overflow-y-auto space-y-0.5">
            {allHandles.map((h) => {
              const checked = handles.includes(h);
              return (
                <button
                  key={h}
                  type="button"
                  onClick={() => void toggle(h)}
                  className={`w-full px-2 py-1.5 rounded-[var(--radius-sm)] text-xs flex items-center justify-between gap-2 transition-colors ${
                    checked
                      ? 'bg-blue-50 text-blue-800 font-semibold'
                      : 'text-ink-secondary hover:bg-slate-50'
                  }`}
                >
                  <span className="truncate">
                    {h}
                    {nameMap.get(h) ? (
                      <span className="text-ink-muted font-normal ml-1">({nameMap.get(h)})</span>
                    ) : null}
                  </span>
                  {checked && <Check className="w-3.5 h-3.5 text-blue-700 shrink-0" />}
                </button>
              );
            })}
          </div>
          <div className="pt-1.5 border-t border-border-hairline flex items-center gap-1">
            <input
              type="text"
              value={newHandle}
              onChange={(e) => setNewHandle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleQuickAdd();
                }
              }}
              placeholder="+ Thêm mã mới..."
              className="flex-1 min-w-0 h-7 px-2 rounded-[var(--radius-sm)] border border-border-hairline text-xs focus:outline-none focus:border-blue-600"
            />
            <button
              type="button"
              disabled={adding || !newHandle.trim()}
              onClick={() => void handleQuickAdd()}
              className="h-7 px-2 rounded-[var(--radius-sm)] bg-blue-700 hover:bg-blue-800 text-white text-[11px] font-semibold disabled:opacity-40"
            >
              Thêm
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

/* Inline editable Note cell */
interface InlineNoteCellProps {
  note?: string | null;
  reportSummary?: string | null;
  disabled?: boolean;
  onSaveNote: (nextNote: string) => Promise<void>;
  onOpenDetail: () => void;
}

const InlineNoteCell: React.FC<InlineNoteCellProps> = ({
  note,
  reportSummary,
  disabled,
  onSaveNote,
  onOpenDetail,
}) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(note || '');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDraft(note || '');
  }, [note]);

  const commit = async () => {
    if (draft.trim() === (note || '').trim()) {
      setEditing(false);
      return;
    }
    setSaving(true);
    try {
      await onSaveNote(draft.trim());
    } finally {
      setSaving(false);
      setEditing(false);
    }
  };

  if (editing && !disabled) {
    return (
      <div className="space-y-1">
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => void commit()}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void commit();
            } else if (e.key === 'Escape') {
              setDraft(note || '');
              setEditing(false);
            }
          }}
          rows={2}
          autoFocus
          placeholder="Nhập ghi chú (Enter để lưu)..."
          className="w-full px-2 py-1.5 rounded-[var(--radius-sm)] border border-blue-500 bg-white text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-500/20 resize-y"
        />
        {saving && <div className="text-[10px] text-ink-muted">Đang lưu...</div>}
      </div>
    );
  }

  return (
    <div className="space-y-1">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setEditing(true)}
        className="w-full text-left px-1.5 py-1 rounded-[var(--radius-sm)] hover:bg-slate-100/90 transition-colors min-h-[28px]"
        title="Bấm để sửa ghi chú nhanh"
      >
        {note ? (
          <p className="text-xs text-ink-secondary whitespace-pre-wrap leading-relaxed line-clamp-3">
            {note}
          </p>
        ) : (
          <span className="text-xs text-slate-400">+ Thêm note</span>
        )}
      </button>
      {reportSummary && (
        <button
          type="button"
          onClick={onOpenDetail}
          className="w-full text-left px-1.5 text-[11px] text-emerald-700 hover:underline line-clamp-1"
          title={`Báo cáo kết quả: ${reportSummary}`}
        >
          KQ: {reportSummary}
        </button>
      )}
    </div>
  );
};

export const AssignmentsView: React.FC = () => {
  const auth = useAuth();
  const userEmail = auth.user?.email || undefined;

  // Always start anchored on the current week (Monday -> Sunday)
  const currentWeekStart = useMemo(() => getMondayIso(new Date()), []);
  const todayIso = useMemo(() => getTodayIso(), []);
  const [selectedWeekStart, setSelectedWeekStart] = useState<string>(currentWeekStart);
  const [selectedDayFilter, setSelectedDayFilter] = useState<string | null>(null);

  const [tasks, setTasks] = useState<AssignmentTask[]>([]);
  const [people, setPeople] = useState<AssignmentPerson[]>([]);
  const [hasTable, setHasTable] = useState<boolean>(true);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // View & Filters
  const [viewMode, setViewMode] = useState<ViewMode>('table');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterAssignTo, setFilterAssignTo] = useState<string>('ALL');
  const [filterReportTo, setFilterReportTo] = useState<string>('ALL');
  const [filterStatus, setFilterStatus] = useState<'ALL' | AssignmentStatus>('ALL');
  const [filterPriority, setFilterPriority] = useState<'ALL' | AssignmentPriority>('ALL');
  const [filterCategory, setFilterCategory] = useState<string>('ALL');
  const [onlyOverdue, setOnlyOverdue] = useState(false);

  // Modals
  const [editorState, setEditorState] = useState<{
    open: boolean;
    task: AssignmentTask | null;
    defaultDueDate?: string | null;
  }>({ open: false, task: null, defaultDueDate: null });
  const [carryModalOpen, setCarryModalOpen] = useState(false);
  const [peopleModalOpen, setPeopleModalOpen] = useState(false);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [sqlModalOpen, setSqlModalOpen] = useState(false);

  // Quick-add inline row state
  const [quickDetails, setQuickDetails] = useState('');
  const [quickAssignTo, setQuickAssignTo] = useState<string[]>([]);
  const [quickReportTo, setQuickReportTo] = useState<string[]>([]);
  const [quickNote, setQuickNote] = useState('');
  const [quickDueDate, setQuickDueDate] = useState('');
  const [quickSaving, setQuickSaving] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((curr) => (curr === msg ? null : curr));
    }, 2800);
  }, []);

  const fetchAll = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const res = await loadAssignmentsData();
      setTasks(res.tasks);
      setPeople(res.people);
      setHasTable(res.hasTable);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Không thể tải dữ liệu Assignments.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  // Reset day filter when switching weeks
  useEffect(() => {
    setSelectedDayFilter(null);
    setQuickDueDate('');
  }, [selectedWeekStart]);

  const { assignToList, reportToList, nameMap } = useMemo(
    () => buildMergedRosters(people),
    [people]
  );

  const weekDays = useMemo(() => getWeekDays(selectedWeekStart), [selectedWeekStart]);
  const weekMeta = useMemo(() => getIsoWeekNumber(selectedWeekStart), [selectedWeekStart]);
  const weekDeltaLabel = useMemo(
    () => getWeekDeltaLabel(selectedWeekStart, currentWeekStart),
    [selectedWeekStart, currentWeekStart]
  );
  const isCurrentWeek = selectedWeekStart === currentWeekStart;

  // All tasks belonging to selected week
  const weekTasks = useMemo(
    () =>
      tasks
        .filter((t) => t.week_start === selectedWeekStart)
        .sort((a, b) => {
          const doneA = a.status === 'done' ? 1 : 0;
          const doneB = b.status === 'done' ? 1 : 0;
          if (doneA !== doneB) return doneA - doneB;
          const prioDiff =
            (ASSIGNMENT_PRIORITY_MAP[b.priority]?.rank || 0) -
            (ASSIGNMENT_PRIORITY_MAP[a.priority]?.rank || 0);
          if (prioDiff !== 0) return prioDiff;
          if (a.due_date && b.due_date && a.due_date !== b.due_date) {
            return a.due_date.localeCompare(b.due_date);
          }
          if (a.due_date && !b.due_date) return -1;
          if (!a.due_date && b.due_date) return 1;
          return (a.sort_order || 0) - (b.sort_order || 0);
        }),
    [tasks, selectedWeekStart]
  );

  // Smart carryover detector: unfinished tasks from earlier weeks not yet copied/moved into this week
  const carryOverCandidates = useMemo(() => {
    const existingKeys = new Set(
      weekTasks.map((t) => `${(t.title || '').toLowerCase()}|${t.details.toLowerCase()}`)
    );
    return tasks
      .filter((t) => t.week_start < selectedWeekStart && t.status !== 'done')
      .filter((t) => !existingKeys.has(`${(t.title || '').toLowerCase()}|${t.details.toLowerCase()}`))
      .sort((a, b) => b.week_start.localeCompare(a.week_start));
  }, [tasks, weekTasks, selectedWeekStart]);

  // Day counts for the 7-day strip
  const dayStatsMap = useMemo(() => {
    const map = new Map<string, { total: number; done: number; overdue: number }>();
    for (const d of weekDays) {
      map.set(d.iso, { total: 0, done: 0, overdue: 0 });
    }
    for (const t of weekTasks) {
      if (!t.due_date || !map.has(t.due_date)) continue;
      const entry = map.get(t.due_date)!;
      entry.total += 1;
      if (t.status === 'done') entry.done += 1;
      else if (isTaskOverdue(t, todayIso)) entry.overdue += 1;
    }
    return map;
  }, [weekDays, weekTasks, todayIso]);

  // Filtered tasks
  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return weekTasks.filter((t) => {
      if (selectedDayFilter && t.due_date !== selectedDayFilter) return false;
      if (filterAssignTo !== 'ALL') {
        if (filterAssignTo === '__NONE__') {
          if (t.assign_to.length > 0) return false;
        } else if (!t.assign_to.includes(filterAssignTo)) {
          return false;
        }
      }
      if (filterReportTo !== 'ALL') {
        if (filterReportTo === '__NONE__') {
          if (t.report_to.length > 0) return false;
        } else if (!t.report_to.includes(filterReportTo)) {
          return false;
        }
      }
      if (filterStatus !== 'ALL' && t.status !== filterStatus) return false;
      if (filterPriority !== 'ALL' && t.priority !== filterPriority) return false;
      if (filterCategory !== 'ALL' && (t.category || '') !== filterCategory) return false;
      if (onlyOverdue && !isTaskOverdue(t, todayIso)) return false;
      if (q) {
        const hay = [
          t.title,
          t.details,
          t.note || '',
          t.report_summary || '',
          t.category || '',
          ...t.assign_to,
          ...t.report_to,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    weekTasks,
    selectedDayFilter,
    filterAssignTo,
    filterReportTo,
    filterStatus,
    filterPriority,
    filterCategory,
    onlyOverdue,
    searchQuery,
    todayIso,
  ]);

  // Summary metrics
  const summary = useMemo(() => {
    const total = weekTasks.length;
    const done = weekTasks.filter((t) => t.status === 'done').length;
    const inProgress = weekTasks.filter((t) => t.status === 'in_progress').length;
    const waitingReview = weekTasks.filter((t) => t.status === 'waiting_review').length;
    const blocked = weekTasks.filter((t) => t.status === 'blocked').length;
    const overdue = weekTasks.filter((t) => isTaskOverdue(t, todayIso)).length;
    const carriedCount = weekTasks.filter((t) => Boolean(t.carried_from_week)).length;
    const progressPct = total > 0 ? Math.round((done / total) * 100) : 0;
    return { total, done, inProgress, waitingReview, blocked, overdue, carriedCount, progressPct };
  }, [weekTasks, todayIso]);

  const activeFilterCount =
    (filterAssignTo !== 'ALL' ? 1 : 0) +
    (filterReportTo !== 'ALL' ? 1 : 0) +
    (filterStatus !== 'ALL' ? 1 : 0) +
    (filterPriority !== 'ALL' ? 1 : 0) +
    (filterCategory !== 'ALL' ? 1 : 0) +
    (onlyOverdue ? 1 : 0) +
    (selectedDayFilter ? 1 : 0) +
    (searchQuery.trim() ? 1 : 0);

  const resetFilters = () => {
    setSearchQuery('');
    setFilterAssignTo('ALL');
    setFilterReportTo('ALL');
    setFilterStatus('ALL');
    setFilterPriority('ALL');
    setFilterCategory('ALL');
    setOnlyOverdue(false);
    setSelectedDayFilter(null);
  };

  /* CRUD Handlers */
  const handleAddPerson = useCallback(
    async (handle: string, roleGroup: AssignmentRoleGroup, displayName?: string) => {
      const saved = await addAssignmentPerson(handle, roleGroup, displayName);
      setPeople((prev) => {
        const filtered = prev.filter(
          (p) => !(p.handle === saved.handle && p.role_group === saved.role_group)
        );
        return [...filtered, saved].sort((a, b) => a.handle.localeCompare(b.handle));
      });
      showToast(`Đã thêm ${saved.handle}`);
    },
    [showToast]
  );

  const handleDeletePerson = useCallback(
    async (id: string) => {
      await deleteAssignmentPerson(id);
      setPeople((prev) => prev.filter((p) => p.id !== id));
      showToast('Đã xóa nhân sự khỏi danh sách');
    },
    [showToast]
  );

  const handleSaveTask = useCallback(
    async (
      data: Omit<AssignmentTask, 'id' | 'created_at' | 'updated_at'>,
      existingId?: string
    ) => {
      if (existingId) {
        const updated = await updateAssignmentTask(existingId, data, userEmail);
        setTasks((prev) => prev.map((t) => (t.id === existingId ? updated : t)));
        showToast('Đã cập nhật công việc');
      } else {
        const created = await createAssignmentTask(data, userEmail);
        setTasks((prev) => [...prev, created]);
        showToast('Đã tạo công việc mới');
      }
    },
    [userEmail, showToast]
  );

  const handleQuickPatch = useCallback(
    async (id: string, patch: Partial<AssignmentTask>, successMsg?: string) => {
      // Optimistic update
      setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)));
      try {
        const updated = await updateAssignmentTask(id, patch, userEmail);
        setTasks((prev) => prev.map((t) => (t.id === id ? updated : t)));
        if (successMsg) showToast(successMsg);
      } catch (err: any) {
        setErrorMsg(err?.message || 'Cập nhật thất bại');
        void fetchAll();
      }
    },
    [userEmail, showToast, fetchAll]
  );

  const handleDeleteTask = useCallback(
    async (id: string) => {
      await deleteAssignmentTask(id);
      setTasks((prev) => prev.filter((t) => t.id !== id));
      showToast('Đã xóa công việc');
    },
    [showToast]
  );

  const handleMoveToNextWeek = useCallback(
    async (task: AssignmentTask) => {
      if (!task.id) return;
      const nextWeek = addDaysIso(task.week_start, 7);
      const nextDue = task.due_date ? addDaysIso(task.due_date, 7) : null;
      await handleQuickPatch(
        task.id,
        {
          week_start: nextWeek,
          due_date: nextDue,
          carried_from_week: task.carried_from_week || task.week_start,
        },
        `Đã dời sang Tuần ${getIsoWeekNumber(nextWeek).week}`
      );
    },
    [handleQuickPatch]
  );

  const handleCarryOverConfirm = useCallback(
    async (selected: AssignmentTask[], mode: 'copy' | 'move') => {
      if (mode === 'copy') {
        const payloads = selected.map((t) => ({
          week_start: selectedWeekStart,
          due_date: null,
          title: t.title,
          details: t.details,
          assign_to: t.assign_to,
          report_to: t.report_to,
          status: (t.status === 'blocked' ? 'blocked' : 'todo') as AssignmentStatus,
          priority: t.priority,
          category: t.category ?? null,
          note: t.note ?? null,
          report_summary: null,
          carried_from_week: t.week_start,
          sort_order: 0,
        }));
        const created = await createAssignmentTasksBatch(payloads, userEmail);
        setTasks((prev) => [...prev, ...created]);
        showToast(`Đã sao chép ${created.length} việc vào tuần này`);
      } else {
        const updatedList: AssignmentTask[] = [];
        for (const t of selected) {
          if (!t.id) continue;
          const u = await updateAssignmentTask(
            t.id,
            {
              week_start: selectedWeekStart,
              due_date: null,
              carried_from_week: t.carried_from_week || t.week_start,
            },
            userEmail
          );
          updatedList.push(u);
        }
        const map = new Map(updatedList.map((u) => [u.id, u]));
        setTasks((prev) => prev.map((t) => (t.id && map.has(t.id) ? map.get(t.id)! : t)));
        showToast(`Đã di chuyển ${updatedList.length} việc sang tuần này`);
      }
    },
    [selectedWeekStart, userEmail, showToast]
  );

  const handleQuickAddSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!quickDetails.trim() || !hasTable || quickSaving) return;
    setQuickSaving(true);
    setErrorMsg(null);
    try {
      const created = await createAssignmentTask(
        {
          week_start: selectedWeekStart,
          due_date: quickDueDate || selectedDayFilter || null,
          title: '',
          details: quickDetails.trim(),
          assign_to: quickAssignTo,
          report_to: quickReportTo,
          status: 'todo',
          priority: 'normal',
          category: null,
          note: quickNote.trim() || null,
          report_summary: null,
          carried_from_week: null,
          sort_order: weekTasks.length + 1,
        },
        userEmail
      );
      setTasks((prev) => [...prev, created]);
      setQuickDetails('');
      setQuickNote('');
      setQuickDueDate('');
      showToast('Đã thêm nhanh công việc');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Không thể thêm công việc.');
    } finally {
      setQuickSaving(false);
    }
  };

  // Grouping for Assignee Workload View
  const assigneeGroups = useMemo(() => {
    const groups: Array<{
      key: string;
      label: string;
      subtitle?: string;
      tasks: AssignmentTask[];
      done: number;
      overdue: number;
    }> = [];

    const handles = Array.from(
      new Set([
        ...assignToList.map((p) => p.handle),
        ...filteredTasks.flatMap((t) => t.assign_to),
      ])
    ).sort((a, b) => a.localeCompare(b));

    for (const h of handles) {
      const list = filteredTasks.filter((t) => t.assign_to.includes(h));
      if (filterAssignTo !== 'ALL' && filterAssignTo !== h) continue;
      groups.push({
        key: h,
        label: h,
        subtitle: nameMap.get(h),
        tasks: list,
        done: list.filter((t) => t.status === 'done').length,
        overdue: list.filter((t) => isTaskOverdue(t, todayIso)).length,
      });
    }

    const unassigned = filteredTasks.filter((t) => t.assign_to.length === 0);
    if (unassigned.length > 0 || filterAssignTo === '__NONE__') {
      groups.push({
        key: '__NONE__',
        label: 'Chưa giao người thực hiện',
        tasks: unassigned,
        done: unassigned.filter((t) => t.status === 'done').length,
        overdue: unassigned.filter((t) => isTaskOverdue(t, todayIso)).length,
      });
    }

    return groups;
  }, [assignToList, filteredTasks, filterAssignTo, nameMap, todayIso]);

  // Calendar view tasks: always keep completed tasks visible (struck through) even if
  // the overdue toggle or top-strip single-day highlight is active.
  const calendarTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return weekTasks.filter((t) => {
      if (filterAssignTo !== 'ALL') {
        if (filterAssignTo === '__NONE__') {
          if (t.assign_to.length > 0) return false;
        } else if (!t.assign_to.includes(filterAssignTo)) {
          return false;
        }
      }
      if (filterReportTo !== 'ALL') {
        if (filterReportTo === '__NONE__') {
          if (t.report_to.length > 0) return false;
        } else if (!t.report_to.includes(filterReportTo)) {
          return false;
        }
      }
      if (filterStatus !== 'ALL' && t.status !== filterStatus) return false;
      if (filterPriority !== 'ALL' && t.priority !== filterPriority) return false;
      if (filterCategory !== 'ALL' && (t.category || '') !== filterCategory) return false;
      if (q) {
        const hay = [
          t.title,
          t.details,
          t.note || '',
          t.report_summary || '',
          t.category || '',
          ...t.assign_to,
          ...t.report_to,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    weekTasks,
    filterAssignTo,
    filterReportTo,
    filterStatus,
    filterPriority,
    filterCategory,
    searchQuery,
  ]);

  // Tasks without due date for Calendar view
  const undatedWeekTasks = useMemo(
    () => calendarTasks.filter((t) => !t.due_date || !weekDays.some((d) => d.iso === t.due_date)),
    [calendarTasks, weekDays]
  );

  return (
    <div className="space-y-4">
      {/* Page Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="text-xs font-medium text-ink-muted flex items-center gap-1.5">
            <span>All of overall</span>
            <span aria-hidden="true">/</span>
            <span className="text-ink-primary">Assignments</span>
          </div>
          <h1 className="text-2xl sm:text-[26px] font-bold tracking-tight text-ink-primary leading-tight">
            Giao nhận &amp; báo cáo công việc theo tuần
          </h1>
          <p className="text-xs sm:text-[13px] text-ink-secondary">
            Theo dõi đầu việc hằng tuần, người thực hiện, người nhận báo cáo và tự động tổng hợp báo cáo gửi quản lý.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          {!hasTable && (
            <button
              type="button"
              onClick={() => setSqlModalOpen(true)}
              className="h-9 px-3 rounded-[var(--radius-md)] border border-amber-300 bg-amber-50 text-xs font-semibold text-amber-800 hover:bg-amber-100 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Database className="w-3.5 h-3.5" />
              <span>SQL migration</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setPeopleModalOpen(true)}
            className="h-9 px-3 rounded-[var(--radius-md)] border border-border-hairline bg-white hover:bg-slate-50 text-ink-secondary hover:text-ink-primary text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Users className="w-3.5 h-3.5" />
            <span>Nhân sự</span>
          </button>
          <button
            type="button"
            onClick={() => setReportModalOpen(true)}
            className="h-9 px-3 rounded-[var(--radius-md)] border border-border-hairline bg-white hover:bg-slate-50 text-ink-secondary hover:text-ink-primary text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Báo cáo tuần</span>
          </button>
          <button
            type="button"
            onClick={() => exportAssignmentsToExcel(filteredTasks, selectedWeekStart)}
            className="h-9 px-3 rounded-[var(--radius-md)] border border-border-hairline bg-white hover:bg-slate-50 text-ink-secondary hover:text-ink-primary text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Xuất Excel</span>
          </button>
          <button
            type="button"
            onClick={() => void fetchAll()}
            disabled={isLoading}
            className="h-9 w-9 rounded-[var(--radius-md)] border border-border-hairline bg-white hover:bg-slate-50 text-ink-secondary hover:text-ink-primary inline-flex items-center justify-center disabled:opacity-50"
            title="Làm mới dữ liệu"
            aria-label="Làm mới dữ liệu"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() =>
              setEditorState({ open: true, task: null, defaultDueDate: selectedDayFilter })
            }
            className="h-9 px-3.5 rounded-[var(--radius-md)] bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Giao việc mới</span>
          </button>
        </div>
      </div>

      {/* Missing SQL table notice */}
      {!hasTable && !isLoading && (
        <div className="p-4 rounded-[var(--radius-lg)] border border-amber-300 bg-amber-50/90 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <Database className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div className="text-xs text-amber-900">
              <p className="font-bold">
                Chưa khởi tạo bảng <span className="font-mono">assignment_tasks</span> &amp;{' '}
                <span className="font-mono">assignment_people</span> trong Supabase
              </p>
              <p className="mt-0.5 text-amber-800">
                Bấm nút bên cạnh để copy câu lệnh SQL migration và chạy 1 lần trong Supabase SQL Editor (đã kèm sẵn danh sách mặc định ducndm5, hadtt61, landh4, locnth4, oanhvtk8, tranlq).
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSqlModalOpen(true)}
            className="h-8 px-3.5 rounded-[var(--radius-md)] bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold shrink-0 whitespace-nowrap"
          >
            Xem &amp; copy SQL
          </button>
        </div>
      )}

      {/* Error banner */}
      {errorMsg && (
        <div className="p-3 rounded-[var(--radius-md)] border border-rose-200 bg-rose-50 text-xs text-rose-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-rose-700 hover:text-rose-900"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Toast */}
      {toastMsg && (
        <div className="fixed bottom-5 right-5 z-40 px-4 py-2.5 rounded-[var(--radius-md)] bg-slate-900 text-white text-xs font-medium shadow-lg flex items-center gap-2">
          <Check className="w-3.5 h-3.5 text-emerald-400" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Weekly Calendar Strip & Navigator */}
      <section className="bg-surface border border-border-hairline rounded-[var(--radius-lg)] p-4 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="inline-flex items-center rounded-[var(--radius-md)] border border-border-hairline bg-white overflow-hidden">
              <button
                type="button"
                onClick={() => setSelectedWeekStart((w) => addDaysIso(w, -7))}
                className="h-9 px-2.5 hover:bg-slate-50 text-ink-secondary hover:text-ink-primary border-r border-border-hairline inline-flex items-center gap-1 text-xs font-medium"
                title="Tuần trước"
              >
                <ChevronLeft className="w-4 h-4" />
                <span className="hidden sm:inline">Tuần trước</span>
              </button>
              <div className="h-9 px-3.5 inline-flex items-center gap-2 bg-slate-50/60">
                <Calendar className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                <span className="text-sm font-bold text-ink-primary tabular-nums whitespace-nowrap">
                  Tuần {weekMeta.week}/{weekMeta.year}
                </span>
                <span className="text-xs text-ink-muted tabular-nums whitespace-nowrap hidden sm:inline">
                  · {formatWeekRangeLabel(selectedWeekStart)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedWeekStart((w) => addDaysIso(w, 7))}
                className="h-9 px-2.5 hover:bg-slate-50 text-ink-secondary hover:text-ink-primary border-l border-border-hairline inline-flex items-center gap-1 text-xs font-medium"
                title="Tuần sau"
              >
                <span className="hidden sm:inline">Tuần sau</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {isCurrentWeek ? (
              <span className="text-xs font-medium text-blue-700">· Tuần hiện tại</span>
            ) : (
              <button
                type="button"
                onClick={() => setSelectedWeekStart(currentWeekStart)}
                className="h-8 px-2.5 rounded-[var(--radius-md)] border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-800 text-xs font-semibold whitespace-nowrap"
              >
                Về tuần hiện tại
              </button>
            )}
            {!isCurrentWeek && (
              <span className="text-xs text-ink-muted">· {weekDeltaLabel}</span>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {carryOverCandidates.length > 0 && hasTable && (
              <button
                type="button"
                onClick={() => setCarryModalOpen(true)}
                className="h-8 px-3 rounded-[var(--radius-md)] border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <ArrowRight className="w-3.5 h-3.5" />
                <span>Kéo {carryOverCandidates.length} việc tuần trước</span>
              </button>
            )}
            <label className="h-8 px-2.5 rounded-[var(--radius-md)] border border-border-hairline bg-white hover:bg-slate-50 text-xs text-ink-secondary inline-flex items-center gap-1.5 cursor-pointer">
              <span className="text-[11px] whitespace-nowrap">Chọn ngày:</span>
              <input
                type="date"
                value={selectedWeekStart}
                onChange={(e) => {
                  if (e.target.value) setSelectedWeekStart(getMondayIso(e.target.value));
                }}
                className="bg-transparent text-xs font-medium text-ink-primary tabular-nums focus:outline-none"
              />
            </label>
          </div>
        </div>

        {/* 7-Day Interactive Strip */}
        <div className="grid grid-cols-7 gap-1.5">
          {weekDays.map((d) => {
            const stats = dayStatsMap.get(d.iso) || { total: 0, done: 0, overdue: 0 };
            const isSelected = selectedDayFilter === d.iso;
            return (
              <div
                key={d.iso}
                className={`group rounded-[var(--radius-md)] border transition-colors p-2 flex flex-col gap-1 min-w-0 ${
                  isSelected
                    ? 'border-blue-700 bg-blue-700 text-white'
                    : d.isToday
                      ? 'border-blue-300 bg-blue-50/70 text-ink-primary hover:bg-blue-50'
                      : d.isWeekend
                        ? 'border-border-hairline bg-slate-50/60 text-ink-secondary hover:bg-slate-100/70'
                        : 'border-border-hairline bg-white text-ink-primary hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <button
                    type="button"
                    onClick={() => setSelectedDayFilter((prev) => (prev === d.iso ? null : d.iso))}
                    className="flex-1 text-left min-w-0"
                    title={`Lọc công việc có hạn ${d.labelFull} (${d.ddMm})`}
                  >
                    <div
                      className={`text-[11px] font-medium flex items-center gap-1 ${
                        isSelected
                          ? 'text-blue-100'
                          : d.isToday
                            ? 'text-blue-700 font-semibold'
                            : 'text-ink-muted'
                      }`}
                    >
                      <span>{d.labelShort}</span>
                      {d.isToday && <span className="hidden md:inline">· Hôm nay</span>}
                    </div>
                    <div className="text-sm font-bold tabular-nums leading-tight mt-0.5">
                      {d.ddMm}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setEditorState({ open: true, task: null, defaultDueDate: d.iso })
                    }
                    title={`Thêm việc hạn ${d.ddMm}`}
                    className={`opacity-0 group-hover:opacity-100 focus:opacity-100 p-0.5 rounded transition-opacity ${
                      isSelected
                        ? 'hover:bg-blue-600 text-white'
                        : 'hover:bg-slate-200/80 text-ink-muted'
                    }`}
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedDayFilter((prev) => (prev === d.iso ? null : d.iso))}
                  className={`text-left text-[11px] tabular-nums truncate ${
                    isSelected
                      ? 'text-blue-50'
                      : stats.overdue > 0
                        ? 'text-rose-700 font-semibold'
                        : stats.total > 0
                          ? 'text-ink-secondary'
                          : 'text-slate-300'
                  }`}
                >
                  {stats.total > 0
                    ? `${stats.done}/${stats.total} xong${stats.overdue > 0 ? ` · ${stats.overdue} trễ` : ''}`
                    : 'Trống'}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* 4-Column Summary Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-surface border border-border-hairline rounded-[var(--radius-lg)] px-4 py-3">
          <div className="text-xs text-ink-muted">Tổng việc tuần {weekMeta.week}</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-ink-primary tabular-nums">{summary.total}</span>
            {summary.carriedCount > 0 && (
              <span className="text-[11px] text-ink-muted tabular-nums">
                · {summary.carriedCount} từ tuần trước
              </span>
            )}
          </div>
        </div>

        <div className="bg-surface border border-border-hairline rounded-[var(--radius-lg)] px-4 py-3">
          <div className="text-xs text-ink-muted">Đang làm / Chờ báo cáo</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-blue-700 tabular-nums">
              {summary.inProgress + summary.waitingReview}
            </span>
            <span className="text-[11px] text-ink-muted tabular-nums">
              · {summary.waitingReview} chờ báo cáo
            </span>
          </div>
        </div>

        <div className="bg-surface border border-border-hairline rounded-[var(--radius-lg)] px-4 py-3">
          <div className="text-xs text-ink-muted">Hoàn thành</div>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold text-emerald-700 tabular-nums">
              {summary.done}
              <span className="text-sm font-normal text-ink-muted">/{summary.total}</span>
            </span>
            <span className="text-xs font-semibold text-emerald-700 tabular-nums">
              {summary.progressPct}%
            </span>
          </div>
          <div className="mt-2 h-1 w-full bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-emerald-600 transition-all duration-300"
              style={{ width: `${summary.progressPct}%` }}
            />
          </div>
        </div>

        <button
          type="button"
          onClick={() => setOnlyOverdue((v) => !v)}
          className={`text-left border rounded-[var(--radius-lg)] px-4 py-3 transition-colors ${
            onlyOverdue
              ? 'border-rose-300 bg-rose-50'
              : 'border-border-hairline bg-surface hover:bg-slate-50/70'
          }`}
        >
          <div className="text-xs text-ink-muted">
            Quá hạn / Vướng mắc {onlyOverdue ? '· Đang lọc' : ''}
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span
              className={`text-2xl font-bold tabular-nums ${
                summary.overdue > 0 || summary.blocked > 0 ? 'text-rose-700' : 'text-ink-primary'
              }`}
            >
              {summary.overdue}
            </span>
            <span className="text-[11px] text-ink-muted tabular-nums">
              · {summary.blocked} vướng mắc
            </span>
          </div>
        </button>
      </section>

      {/* Toolbar: View Switcher + Filters */}
      <section className="bg-surface border border-border-hairline rounded-[var(--radius-lg)] p-3 space-y-2.5">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2.5">
          {/* View mode segmented buttons */}
          <div className="inline-flex items-center p-0.5 rounded-[var(--radius-md)] bg-slate-100 shrink-0 self-start">
            {[
              { id: 'table' as ViewMode, label: 'Bảng công việc', icon: <Table2 className="w-3.5 h-3.5" /> },
              { id: 'calendar' as ViewMode, label: 'Lịch tuần', icon: <CalendarDays className="w-3.5 h-3.5" /> },
              { id: 'assignee' as ViewMode, label: 'Theo phụ trách', icon: <Columns3 className="w-3.5 h-3.5" /> },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setViewMode(m.id)}
                className={`h-8 px-3 rounded-[var(--radius-sm)] text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  viewMode === m.id
                    ? 'bg-white text-ink-primary shadow-2xs font-semibold'
                    : 'text-ink-secondary hover:text-ink-primary'
                }`}
              >
                {m.icon}
                <span>{m.label}</span>
              </button>
            ))}
          </div>

          {/* Search & Dropdown Filters */}
          <div className="flex flex-wrap items-center gap-2 flex-1 xl:justify-end">
            <div className="relative flex-1 min-w-[200px] max-w-xs">
              <Search className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm công việc, note, người..."
                className="w-full h-8 pl-8 pr-2.5 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            <select
              value={filterAssignTo}
              onChange={(e) => setFilterAssignTo(e.target.value)}
              className="h-8 px-2.5 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs text-ink-secondary focus:outline-none focus:border-blue-600"
            >
              <option value="ALL">Assign to: Tất cả</option>
              <option value="__NONE__">Chưa giao</option>
              {assignToList.map((p) => (
                <option key={p.handle} value={p.handle}>
                  {p.handle}
                </option>
              ))}
            </select>

            <select
              value={filterReportTo}
              onChange={(e) => setFilterReportTo(e.target.value)}
              className="h-8 px-2.5 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs text-ink-secondary focus:outline-none focus:border-blue-600"
            >
              <option value="ALL">Report to: Tất cả</option>
              <option value="__NONE__">Chưa gắn</option>
              {reportToList.map((p) => (
                <option key={p.handle} value={p.handle}>
                  {p.handle}
                </option>
              ))}
            </select>

            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value as 'ALL' | AssignmentStatus)}
              className="h-8 px-2.5 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs text-ink-secondary focus:outline-none focus:border-blue-600"
            >
              <option value="ALL">Trạng thái: Tất cả</option>
              {ASSIGNMENT_STATUS_LIST.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label}
                </option>
              ))}
            </select>

            <select
              value={filterPriority}
              onChange={(e) => setFilterPriority(e.target.value as 'ALL' | AssignmentPriority)}
              className="h-8 px-2.5 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs text-ink-secondary focus:outline-none focus:border-blue-600"
            >
              <option value="ALL">Ưu tiên: Tất cả</option>
              {ASSIGNMENT_PRIORITY_LIST.map((p) => (
                <option key={p.key} value={p.key}>
                  {p.label}
                </option>
              ))}
            </select>

            <select
              value={filterCategory}
              onChange={(e) => setFilterCategory(e.target.value)}
              className="h-8 px-2.5 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs text-ink-secondary focus:outline-none focus:border-blue-600"
            >
              <option value="ALL">Danh mục: Tất cả</option>
              {ASSIGNMENT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={resetFilters}
                className="h-8 px-2.5 rounded-[var(--radius-md)] text-xs font-medium text-blue-700 hover:bg-blue-50 whitespace-nowrap"
              >
                Xóa lọc ({activeFilterCount})
              </button>
            )}
          </div>
        </div>

        {selectedDayFilter && (
          <div className="text-xs text-ink-secondary flex items-center gap-2 pt-1 border-t border-border-hairline/70">
            <span>
              Đang lọc các việc có hạn vào ngày{' '}
              <span className="font-semibold text-ink-primary tabular-nums">
                {formatShortDateVn(selectedDayFilter)}
              </span>
            </span>
            <button
              type="button"
              onClick={() => setSelectedDayFilter(null)}
              className="text-blue-700 font-medium hover:underline"
            >
              Xem cả tuần
            </button>
          </div>
        )}
      </section>

      {/* Main Content */}
      {isLoading ? (
        <div className="bg-surface border border-border-hairline rounded-[var(--radius-lg)] p-4 space-y-3">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-12 bg-slate-100 rounded-[var(--radius-md)] animate-pulse" />
          ))}
        </div>
      ) : viewMode === 'table' ? (
        /* ============ TABLE VIEW (Primary) ============ */
        <section className="bg-surface border border-border-hairline rounded-[var(--radius-lg)] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[980px]">
              <thead>
                <tr className="bg-slate-50 border-b border-border-hairline text-xs font-semibold text-ink-secondary">
                  <th className="py-2.5 pl-4 pr-2 w-10 text-center">#</th>
                  <th className="py-2.5 px-2 w-[34%]">Chi tiết công việc</th>
                  <th className="py-2.5 px-2 w-[14%]">Assign to</th>
                  <th className="py-2.5 px-2 w-[16%]">Report to</th>
                  <th className="py-2.5 px-2 w-[13%]">Trạng thái</th>
                  <th className="py-2.5 px-2 w-[17%]">Note</th>
                  <th className="py-2.5 pl-2 pr-4 w-[84px] text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-hairline">
                {filteredTasks.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 px-4 text-center text-xs text-ink-muted">
                      {weekTasks.length === 0 ? (
                        <div className="space-y-2">
                          <p className="text-sm font-medium text-ink-secondary">
                            Tuần {weekMeta.week}/{weekMeta.year} chưa có công việc nào.
                          </p>
                          <p>
                            Nhập nhanh ở hàng bên dưới hoặc bấm{' '}
                            <button
                              type="button"
                              onClick={() =>
                                setEditorState({
                                  open: true,
                                  task: null,
                                  defaultDueDate: selectedDayFilter,
                                })
                              }
                              className="text-blue-700 font-semibold hover:underline"
                            >
                              Giao việc mới
                            </button>
                            {carryOverCandidates.length > 0 && hasTable && (
                              <>
                                {' '}
                                hoặc{' '}
                                <button
                                  type="button"
                                  onClick={() => setCarryModalOpen(true)}
                                  className="text-amber-700 font-semibold hover:underline"
                                >
                                  kéo {carryOverCandidates.length} việc tồn từ tuần trước
                                </button>
                              </>
                            )}
                            .
                          </p>
                        </div>
                      ) : (
                        <p>Không có công việc phù hợp với bộ lọc hiện tại.</p>
                      )}
                    </td>
                  </tr>
                ) : (
                  filteredTasks.map((task, idx) => {
                    const overdue = isTaskOverdue(task, todayIso);
                    const dueToday = isTaskDueToday(task, todayIso);
                    const statusMeta = ASSIGNMENT_STATUS_MAP[task.status] || ASSIGNMENT_STATUS_LIST[0];
                    const prioMeta = ASSIGNMENT_PRIORITY_MAP[task.priority] || ASSIGNMENT_PRIORITY_LIST[2];
                    const isDone = task.status === 'done';

                    return (
                      <tr
                        key={task.id || idx}
                        className={`align-top transition-colors hover:bg-slate-50/70 ${
                          isDone ? 'bg-slate-50/40' : ''
                        }`}
                      >
                        <td className="py-3 pl-4 pr-2 text-center text-xs text-ink-muted tabular-nums">
                          {idx + 1}
                        </td>

                        {/* Chi tiết công việc */}
                        <td className="py-3 px-2">
                          <button
                            type="button"
                            onClick={() =>
                              setEditorState({ open: true, task, defaultDueDate: null })
                            }
                            className="text-left w-full group space-y-1"
                          >
                            {task.title && (
                              <div
                                className={`text-sm font-semibold leading-snug group-hover:text-blue-700 transition-colors ${
                                  isDone ? 'line-through text-ink-muted' : 'text-ink-primary'
                                }`}
                              >
                                {task.title}
                              </div>
                            )}
                            <div
                              className={`text-xs leading-relaxed whitespace-pre-wrap ${
                                task.title
                                  ? 'text-ink-secondary line-clamp-3'
                                  : isDone
                                    ? 'line-through text-ink-muted text-sm'
                                    : 'text-ink-primary text-[13px] font-medium'
                              }`}
                            >
                              {task.details}
                            </div>
                          </button>

                          {/* Clean unboxed inline metadata */}
                          <div className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-ink-muted">
                            {task.priority !== 'normal' && (
                              <span className={prioMeta.textClass}>{prioMeta.label}</span>
                            )}
                            {task.priority !== 'normal' &&
                              (task.category || task.due_date || task.carried_from_week) && (
                                <span aria-hidden="true">·</span>
                              )}
                            {task.category && <span>{task.category}</span>}
                            {task.category && (task.due_date || task.carried_from_week) && (
                              <span aria-hidden="true">·</span>
                            )}
                            {task.due_date && (
                              <span
                                className={`tabular-nums ${
                                  overdue
                                    ? 'text-rose-700 font-semibold'
                                    : dueToday
                                      ? 'text-blue-700 font-semibold'
                                      : ''
                                }`}
                              >
                                Hạn {formatShortDateVn(task.due_date)}
                                {overdue ? ' (Quá hạn)' : dueToday ? ' (Hôm nay)' : ''}
                              </span>
                            )}
                            {task.due_date && task.carried_from_week && (
                              <span aria-hidden="true">·</span>
                            )}
                            {task.carried_from_week && (
                              <span className="text-amber-700 tabular-nums">
                                Kéo từ tuần {getIsoWeekNumber(task.carried_from_week).week}
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Assign to */}
                        <td className="py-2.5 px-2">
                          <InlinePeopleCell
                            handles={task.assign_to}
                            options={assignToList}
                            nameMap={nameMap}
                            roleGroup="assign_to"
                            disabled={!hasTable || !task.id}
                            onAddPerson={handleAddPerson}
                            onSave={(next) =>
                              handleQuickPatch(task.id!, { assign_to: next })
                            }
                          />
                        </td>

                        {/* Report to */}
                        <td className="py-2.5 px-2">
                          <InlinePeopleCell
                            handles={task.report_to}
                            options={reportToList}
                            nameMap={nameMap}
                            roleGroup="report_to"
                            disabled={!hasTable || !task.id}
                            onAddPerson={handleAddPerson}
                            onSave={(next) =>
                              handleQuickPatch(task.id!, { report_to: next })
                            }
                          />
                        </td>

                        {/* Status inline selector */}
                        <td className="py-2.5 px-2">
                          <select
                            value={task.status}
                            disabled={!hasTable || !task.id}
                            onChange={(e) =>
                              void handleQuickPatch(task.id!, {
                                status: e.target.value as AssignmentStatus,
                              })
                            }
                            className={`h-7 px-2 rounded-[var(--radius-md)] border text-xs font-medium cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-600/20 ${statusMeta.btnClass}`}
                          >
                            {ASSIGNMENT_STATUS_LIST.map((s) => (
                              <option key={s.key} value={s.key}>
                                {s.label}
                              </option>
                            ))}
                          </select>
                        </td>

                        {/* Note inline editor */}
                        <td className="py-2.5 px-2">
                          <InlineNoteCell
                            note={task.note}
                            reportSummary={task.report_summary}
                            disabled={!hasTable || !task.id}
                            onSaveNote={(nextNote) =>
                              handleQuickPatch(task.id!, { note: nextNote || null })
                            }
                            onOpenDetail={() =>
                              setEditorState({ open: true, task, defaultDueDate: null })
                            }
                          />
                        </td>

                        {/* Actions */}
                        <td className="py-2.5 pl-2 pr-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() =>
                                setEditorState({ open: true, task, defaultDueDate: null })
                              }
                              className="p-1.5 rounded-[var(--radius-sm)] text-ink-muted hover:text-blue-700 hover:bg-blue-50"
                              title="Chỉnh sửa chi tiết"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            {hasTable && task.id && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => void handleMoveToNextWeek(task)}
                                  className="p-1.5 rounded-[var(--radius-sm)] text-ink-muted hover:text-amber-700 hover:bg-amber-50"
                                  title="Dời sang tuần sau"
                                >
                                  <CalendarPlus className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteTask(task.id!)}
                                  className="p-1.5 rounded-[var(--radius-sm)] text-ink-muted hover:text-rose-700 hover:bg-rose-50"
                                  title="Xóa công việc"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}

                {/* Inline Quick-Add Row */}
                {hasTable && (
                  <tr className="bg-slate-50/70 align-top">
                    <td className="py-3 pl-4 pr-2 text-center text-ink-muted">
                      <Plus className="w-3.5 h-3.5 mx-auto mt-1.5" />
                    </td>
                    <td className="py-2.5 px-2">
                      <textarea
                        value={quickDetails}
                        onChange={(e) => setQuickDetails(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            void handleQuickAddSubmit();
                          }
                        }}
                        rows={1}
                        placeholder="Thêm nhanh công việc mới (Enter để lưu)..."
                        className="w-full min-h-[32px] px-2.5 py-1.5 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 resize-y"
                      />
                    </td>
                    <td className="py-2.5 px-2">
                      <InlinePeopleCell
                        handles={quickAssignTo}
                        options={assignToList}
                        nameMap={nameMap}
                        roleGroup="assign_to"
                        onAddPerson={handleAddPerson}
                        onSave={async (next) => setQuickAssignTo(next)}
                      />
                    </td>
                    <td className="py-2.5 px-2">
                      <InlinePeopleCell
                        handles={quickReportTo}
                        options={reportToList}
                        nameMap={nameMap}
                        roleGroup="report_to"
                        onAddPerson={handleAddPerson}
                        onSave={async (next) => setQuickReportTo(next)}
                      />
                    </td>
                    <td className="py-2.5 px-2">
                      <input
                        type="date"
                        value={quickDueDate || selectedDayFilter || ''}
                        onChange={(e) => setQuickDueDate(e.target.value)}
                        className="w-full h-8 px-1.5 rounded-[var(--radius-md)] border border-border-hairline bg-white text-[11px] tabular-nums"
                        title="Hạn hoàn thành (tùy chọn)"
                      />
                    </td>
                    <td className="py-2.5 px-2">
                      <input
                        type="text"
                        value={quickNote}
                        onChange={(e) => setQuickNote(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleQuickAddSubmit();
                          }
                        }}
                        placeholder="Note..."
                        className="w-full h-8 px-2.5 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs focus:outline-none focus:border-blue-600"
                      />
                    </td>
                    <td className="py-2.5 pl-2 pr-4 text-right">
                      <button
                        type="button"
                        disabled={!quickDetails.trim() || quickSaving}
                        onClick={() => void handleQuickAddSubmit()}
                        className="h-8 px-3 rounded-[var(--radius-md)] bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold disabled:opacity-40 whitespace-nowrap"
                      >
                        {quickSaving ? '...' : 'Thêm'}
                      </button>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      ) : viewMode === 'calendar' ? (
        /* ============ WEEKLY CALENDAR VIEW (T2 - CN) ============ */
        <section className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-2.5">
            {weekDays.map((d) => {
              const dayTasks = calendarTasks.filter((t) => t.due_date === d.iso);
              const isHighlighted = selectedDayFilter === d.iso;
              return (
                <div
                  key={d.iso}
                  className={`border rounded-[var(--radius-lg)] flex flex-col min-h-[240px] overflow-hidden ${
                    isHighlighted
                      ? 'border-blue-600 ring-2 ring-blue-500/20 bg-blue-50/20'
                      : d.isToday
                        ? 'border-blue-300 bg-blue-50/25'
                        : d.isWeekend
                          ? 'border-border-hairline bg-slate-50/50'
                          : 'border-border-hairline bg-surface'
                  }`}
                >
                  <div className="px-3 py-2 border-b border-border-hairline flex items-center justify-between gap-2 bg-white/80">
                    <div>
                      <div
                        className={`text-[11px] font-semibold ${
                          d.isToday ? 'text-blue-700' : 'text-ink-muted'
                        }`}
                      >
                        {d.labelFull}
                        {d.isToday ? ' · Hôm nay' : ''}
                      </div>
                      <div className="text-sm font-bold text-ink-primary tabular-nums">{d.ddMm}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setEditorState({ open: true, task: null, defaultDueDate: d.iso })
                      }
                      className="p-1 rounded-[var(--radius-sm)] text-ink-muted hover:text-blue-700 hover:bg-blue-50"
                      title={`Thêm việc ngày ${d.ddMm}`}
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="p-2 space-y-2 flex-1">
                    {dayTasks.length === 0 ? (
                      <div className="text-[11px] text-slate-300 text-center py-8">
                        Không có việc
                      </div>
                    ) : (
                      dayTasks.map((t) => {
                        const overdue = isTaskOverdue(t, todayIso);
                        const isDone = t.status === 'done';
                        const statusMeta = ASSIGNMENT_STATUS_MAP[t.status];
                        return (
                          <div
                            key={t.id}
                            className={`p-2.5 rounded-[var(--radius-md)] border space-y-1.5 transition-colors ${
                              isDone
                                ? 'bg-slate-50/90 border-slate-200/80 hover:border-slate-300'
                                : overdue
                                  ? 'bg-white border-rose-200 hover:border-rose-300'
                                  : 'bg-white border-border-hairline hover:border-blue-300'
                            }`}
                          >
                            <div className="flex items-start gap-2">
                              <input
                                type="checkbox"
                                checked={isDone}
                                disabled={!hasTable || !t.id}
                                onChange={() =>
                                  t.id &&
                                  void handleQuickPatch(t.id, {
                                    status: isDone ? 'todo' : 'done',
                                  })
                                }
                                className="mt-0.5 shrink-0 accent-emerald-600 cursor-pointer"
                                title={isDone ? 'Đánh dấu chưa xong' : 'Đánh dấu hoàn thành'}
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  setEditorState({ open: true, task: t, defaultDueDate: null })
                                }
                                className={`text-left text-xs leading-snug font-medium flex-1 min-w-0 line-clamp-3 ${
                                  isDone
                                    ? 'line-through decoration-slate-400 decoration-[1.5px] text-slate-400'
                                    : 'text-ink-primary'
                                }`}
                              >
                                {t.title || t.details}
                              </button>
                            </div>
                            <div
                              className={`text-[11px] flex flex-wrap items-center gap-x-1 ${
                                isDone ? 'text-slate-400' : 'text-ink-muted'
                              }`}
                            >
                              <span
                                className={
                                  isDone
                                    ? 'text-emerald-700/80 font-medium'
                                    : overdue
                                      ? 'text-rose-700 font-semibold'
                                      : statusMeta.textClass
                                }
                              >
                                {overdue ? 'Quá hạn' : statusMeta.shortLabel}
                              </span>
                              {t.assign_to.length > 0 && (
                                <>
                                  <span>·</span>
                                  <span
                                    className={`truncate ${
                                      isDone ? 'line-through decoration-slate-300' : ''
                                    }`}
                                  >
                                    {t.assign_to.join(', ')}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {undatedWeekTasks.length > 0 && (
            <div className="bg-surface border border-border-hairline rounded-[var(--radius-lg)] p-4 space-y-2.5">
              <div className="text-xs font-semibold text-ink-secondary">
                Công việc trong tuần chưa gắn ngày hạn ({undatedWeekTasks.length})
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                {undatedWeekTasks.map((t) => {
                  const isDone = t.status === 'done';
                  return (
                    <div
                      key={t.id}
                      className={`p-3 rounded-[var(--radius-md)] border transition-colors flex items-start gap-2.5 ${
                        isDone
                          ? 'bg-slate-50/90 border-slate-200/80 hover:border-slate-300'
                          : 'bg-white border-border-hairline hover:border-blue-300'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={isDone}
                        disabled={!hasTable || !t.id}
                        onChange={() =>
                          t.id &&
                          void handleQuickPatch(t.id, { status: isDone ? 'todo' : 'done' })
                        }
                        className="mt-0.5 shrink-0 accent-emerald-600 cursor-pointer"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setEditorState({ open: true, task: t, defaultDueDate: null })
                        }
                        className="text-left min-w-0 flex-1 space-y-0.5"
                      >
                        <div
                          className={`text-xs font-medium line-clamp-2 ${
                            isDone
                              ? 'line-through decoration-slate-400 decoration-[1.5px] text-slate-400'
                              : 'text-ink-primary'
                          }`}
                        >
                          {t.title || t.details}
                        </div>
                        <div
                          className={`text-[11px] truncate ${
                            isDone ? 'text-slate-400' : 'text-ink-muted'
                          }`}
                        >
                          <span className={isDone ? 'text-emerald-700/80 font-medium' : ''}>
                            {ASSIGNMENT_STATUS_MAP[t.status]?.label}
                          </span>
                          {t.assign_to.length > 0 ? (
                            <span className={isDone ? 'line-through decoration-slate-300' : ''}>
                              {` · ${t.assign_to.join(', ')}`}
                            </span>
                          ) : (
                            ''
                          )}
                          {t.report_to.length > 0 ? (
                            <span className={isDone ? 'line-through decoration-slate-300' : ''}>
                              {` → ${t.report_to.join(', ')}`}
                            </span>
                          ) : (
                            ''
                          )}
                        </div>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      ) : (
        /* ============ WORKLOAD BY ASSIGNEE VIEW ============ */
        <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {assigneeGroups.map((g) => (
            <div
              key={g.key}
              className="bg-surface border border-border-hairline rounded-[var(--radius-lg)] flex flex-col overflow-hidden"
            >
              <div className="px-4 py-3 border-b border-border-hairline bg-slate-50/70 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-ink-primary truncate">{g.label}</div>
                  {g.subtitle && (
                    <div className="text-[11px] text-ink-muted truncate">{g.subtitle}</div>
                  )}
                </div>
                <div className="text-xs tabular-nums text-ink-secondary shrink-0">
                  {g.done}/{g.tasks.length} xong
                  {g.overdue > 0 && (
                    <span className="text-rose-700 font-semibold"> · {g.overdue} trễ</span>
                  )}
                </div>
              </div>

              <div className="divide-y divide-border-hairline flex-1">
                {g.tasks.length === 0 ? (
                  <div className="p-6 text-center text-xs text-ink-muted">
                    Chưa có công việc trong tuần này.
                  </div>
                ) : (
                  g.tasks.map((t) => {
                    const isDone = t.status === 'done';
                    const overdue = isTaskOverdue(t, todayIso);
                    return (
                      <div
                        key={`${g.key}-${t.id}`}
                        className="px-4 py-2.5 flex items-start gap-2.5 hover:bg-slate-50/70 transition-colors"
                      >
                        <input
                          type="checkbox"
                          checked={isDone}
                          disabled={!hasTable || !t.id}
                          onChange={() =>
                            t.id &&
                            void handleQuickPatch(t.id, { status: isDone ? 'todo' : 'done' })
                          }
                          className="mt-1 shrink-0"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setEditorState({ open: true, task: t, defaultDueDate: null })
                          }
                          className="text-left min-w-0 flex-1 space-y-0.5"
                        >
                          <div
                            className={`text-xs font-medium leading-snug ${
                              isDone ? 'line-through text-ink-muted' : 'text-ink-primary'
                            }`}
                          >
                            {t.title || t.details}
                          </div>
                          <div className="text-[11px] text-ink-muted flex flex-wrap items-center gap-x-1">
                            <span className={overdue ? 'text-rose-700 font-semibold' : ''}>
                              {overdue ? 'Quá hạn' : ASSIGNMENT_STATUS_MAP[t.status]?.label}
                            </span>
                            {t.due_date && (
                              <>
                                <span>·</span>
                                <span className="tabular-nums">{formatShortDateVn(t.due_date)}</span>
                              </>
                            )}
                            {t.report_to.length > 0 && (
                              <>
                                <span>·</span>
                                <span>Báo cáo: {t.report_to.join(', ')}</span>
                              </>
                            )}
                          </div>
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          ))}
        </section>
      )}

      {/* Modals */}
      <TaskEditorModal
        isOpen={editorState.open}
        task={editorState.task}
        defaultWeekStart={selectedWeekStart}
        defaultDueDate={editorState.defaultDueDate}
        assignToOptions={assignToList}
        reportToOptions={reportToList}
        nameMap={nameMap}
        hasTable={hasTable}
        onClose={() => setEditorState({ open: false, task: null, defaultDueDate: null })}
        onSave={handleSaveTask}
        onDelete={handleDeleteTask}
        onMoveToNextWeek={handleMoveToNextWeek}
        onAddPerson={handleAddPerson}
      />

      <CarryOverModal
        isOpen={carryModalOpen}
        targetWeekStart={selectedWeekStart}
        candidates={carryOverCandidates}
        onClose={() => setCarryModalOpen(false)}
        onConfirm={handleCarryOverConfirm}
      />

      <PeopleManagerModal
        isOpen={peopleModalOpen}
        assignToList={assignToList}
        reportToList={reportToList}
        hasTable={hasTable}
        onClose={() => setPeopleModalOpen(false)}
        onAddPerson={handleAddPerson}
        onDeletePerson={handleDeletePerson}
      />

      <WeeklyReportModal
        isOpen={reportModalOpen}
        weekStartIso={selectedWeekStart}
        tasks={filteredTasks}
        onClose={() => setReportModalOpen(false)}
      />

      <AssignmentsSqlModal isOpen={sqlModalOpen} onClose={() => setSqlModalOpen(false)} />
    </div>
  );
};
