import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CalendarPlus,
  Check,
  Copy,
  Database,
  FileText,
  Plus,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  ASSIGNMENTS_SQL_MIGRATION,
  AssignmentPerson,
  AssignmentPriority,
  AssignmentRoleGroup,
  AssignmentStatus,
  AssignmentTask,
} from '../../services/assignmentsService';
import {
  ASSIGNMENT_CATEGORIES,
  ASSIGNMENT_PRIORITY_LIST,
  ASSIGNMENT_STATUS_LIST,
  ASSIGNMENT_STATUS_MAP,
  addDaysIso,
  formatFullDateVn,
  formatShortDateVn,
  formatWeekRangeLabel,
  generateWeeklyReportText,
  getIsoWeekNumber,
  getWeekDays,
} from './assignmentsConfig';

/* ============================================================
   1. Multi-select Handle Picker with inline "+ Thêm"
   ============================================================ */
interface HandleMultiPickerProps {
  label: string;
  roleGroup: 'assign_to' | 'report_to';
  options: AssignmentPerson[];
  nameMap: Map<string, string>;
  selected: string[];
  onChange: (next: string[]) => void;
  onAddPerson: (handle: string, roleGroup: AssignmentRoleGroup, displayName?: string) => Promise<void>;
  accent?: 'blue' | 'slate';
}

export const HandleMultiPicker: React.FC<HandleMultiPickerProps> = ({
  label,
  roleGroup,
  options,
  nameMap,
  selected,
  onChange,
  onAddPerson,
  accent = 'blue',
}) => {
  const [isAdding, setIsAdding] = useState(false);
  const [newHandle, setNewHandle] = useState('');
  const [newName, setNewName] = useState('');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const toggle = (handle: string) => {
    const h = handle.toLowerCase();
    if (selected.includes(h)) {
      onChange(selected.filter((x) => x !== h));
    } else {
      onChange([...selected, h]);
    }
  };

  const handleQuickAdd = async () => {
    const clean = newHandle.trim().toLowerCase().replace(/\s+/g, '');
    if (!clean) {
      setErr('Nhập mã/username');
      return;
    }
    setSaving(true);
    setErr(null);
    try {
      await onAddPerson(clean, roleGroup, newName.trim() || undefined);
      if (!selected.includes(clean)) {
        onChange([...selected, clean]);
      }
      setNewHandle('');
      setNewName('');
      setIsAdding(false);
    } catch (e: any) {
      setErr(e?.message || 'Lỗi khi thêm');
    } finally {
      setSaving(false);
    }
  };

  const activeCls =
    accent === 'blue'
      ? 'bg-blue-700 text-white border-blue-700'
      : 'bg-slate-800 text-white border-slate-800';

  const mergedHandles = useMemo(() => {
    const set = new Set<string>(options.map((o) => o.handle));
    selected.forEach((s) => set.add(s));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [options, selected]);

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-ink-secondary">{label}</span>
        {selected.length > 0 && (
          <span className="text-[11px] text-ink-muted tabular-nums">
            Đã chọn {selected.length}
          </span>
        )}
      </div>

      <div className="flex flex-wrap gap-1.5">
        {mergedHandles.map((handle) => {
          const isSelected = selected.includes(handle);
          const fullName = nameMap.get(handle);
          return (
            <button
              key={handle}
              type="button"
              onClick={() => toggle(handle)}
              title={fullName ? `${handle} — ${fullName}` : handle}
              className={`h-7 px-2.5 rounded-[var(--radius-md)] border text-xs font-medium inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
                isSelected
                  ? activeCls
                  : 'border-border-hairline bg-white text-ink-secondary hover:bg-slate-50 hover:text-ink-primary'
              }`}
            >
              {isSelected && <Check className="w-3 h-3 shrink-0" />}
              <span>{handle}</span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => {
            setIsAdding((v) => !v);
            setErr(null);
          }}
          className="h-7 px-2 rounded-[var(--radius-md)] border border-dashed border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-ink-secondary hover:text-ink-primary inline-flex items-center gap-1 transition-colors whitespace-nowrap"
        >
          <Plus className="w-3 h-3" />
          <span>Thêm</span>
        </button>
      </div>

      {isAdding && (
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-1.5 pt-1">
          <input
            type="text"
            value={newHandle}
            onChange={(e) => setNewHandle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void handleQuickAdd();
              } else if (e.key === 'Escape') {
                setIsAdding(false);
              }
            }}
            placeholder="Mã (vd: minhnh3)"
            autoFocus
            className="h-8 px-2.5 flex-1 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
          />
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void handleQuickAdd();
              }
            }}
            placeholder="Tên hiển thị (tùy chọn)"
            className="h-8 px-2.5 flex-1 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
          />
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleQuickAdd()}
              className="h-8 px-3 rounded-[var(--radius-md)] bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold disabled:opacity-50"
            >
              {saving ? 'Lưu...' : 'Lưu'}
            </button>
            <button
              type="button"
              onClick={() => setIsAdding(false)}
              className="h-8 px-2 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs text-ink-muted hover:text-ink-primary"
            >
              Hủy
            </button>
          </div>
        </div>
      )}
      {err && <p className="text-[11px] text-rose-600">{err}</p>}
    </div>
  );
};

/* ============================================================
   2. Create / Edit Task Modal
   ============================================================ */
interface TaskEditorModalProps {
  isOpen: boolean;
  task: AssignmentTask | null;
  defaultWeekStart: string;
  defaultDueDate?: string | null;
  assignToOptions: AssignmentPerson[];
  reportToOptions: AssignmentPerson[];
  nameMap: Map<string, string>;
  hasTable: boolean;
  onClose: () => void;
  onSave: (
    data: Omit<AssignmentTask, 'id' | 'created_at' | 'updated_at'>,
    existingId?: string
  ) => Promise<void>;
  onDelete?: (id: string) => Promise<void>;
  onMoveToNextWeek?: (task: AssignmentTask) => Promise<void>;
  onAddPerson: (handle: string, roleGroup: AssignmentRoleGroup, displayName?: string) => Promise<void>;
}

export const TaskEditorModal: React.FC<TaskEditorModalProps> = ({
  isOpen,
  task,
  defaultWeekStart,
  defaultDueDate,
  assignToOptions,
  reportToOptions,
  nameMap,
  hasTable,
  onClose,
  onSave,
  onDelete,
  onMoveToNextWeek,
  onAddPerson,
}) => {
  const [title, setTitle] = useState('');
  const [details, setDetails] = useState('');
  const [weekStart, setWeekStart] = useState(defaultWeekStart);
  const [dueDate, setDueDate] = useState('');
  const [assignTo, setAssignTo] = useState<string[]>([]);
  const [reportTo, setReportTo] = useState<string[]>([]);
  const [status, setStatus] = useState<AssignmentStatus>('todo');
  const [priority, setPriority] = useState<AssignmentPriority>('normal');
  const [category, setCategory] = useState('');
  const [note, setNote] = useState('');
  const [reportSummary, setReportSummary] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (task) {
      setTitle(task.title || '');
      setDetails(task.details || '');
      setWeekStart(task.week_start || defaultWeekStart);
      setDueDate(task.due_date || '');
      setAssignTo(task.assign_to || []);
      setReportTo(task.report_to || []);
      setStatus(task.status || 'todo');
      setPriority(task.priority || 'normal');
      setCategory(task.category || '');
      setNote(task.note || '');
      setReportSummary(task.report_summary || '');
    } else {
      setTitle('');
      setDetails('');
      setWeekStart(defaultWeekStart);
      setDueDate(defaultDueDate || '');
      setAssignTo([]);
      setReportTo([]);
      setStatus('todo');
      setPriority('normal');
      setCategory('');
      setNote('');
      setReportSummary('');
    }
    setError(null);
  }, [isOpen, task, defaultWeekStart, defaultDueDate]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const weekDays = useMemo(() => getWeekDays(weekStart || defaultWeekStart), [weekStart, defaultWeekStart]);
  const weekMeta = getIsoWeekNumber(weekStart || defaultWeekStart);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!details.trim() && !title.trim()) {
      setError('Vui lòng nhập nội dung / chi tiết công việc.');
      return;
    }
    setIsSaving(true);
    setError(null);
    try {
      const cleanTitle = title.trim();
      const cleanDetails = details.trim() || cleanTitle;
      await onSave(
        {
          week_start: weekStart || defaultWeekStart,
          due_date: dueDate || null,
          title: cleanTitle,
          details: cleanDetails,
          assign_to: assignTo,
          report_to: reportTo,
          status,
          priority,
          category: category.trim() || null,
          note: note.trim() || null,
          report_summary: reportSummary.trim() || null,
          carried_from_week: task?.carried_from_week ?? null,
          sort_order: task?.sort_order ?? 0,
        },
        task?.id
      );
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Không thể lưu công việc.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-3 sm:p-5 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[92vh] bg-white rounded-[var(--radius-lg)] border border-border-hairline shadow-xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-border-hairline flex items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-ink-primary">
              {task ? 'Cập nhật công việc' : 'Giao việc mới'}
            </h3>
            <p className="text-xs text-ink-muted tabular-nums">
              Tuần {weekMeta.week}/{weekMeta.year} · {formatWeekRangeLabel(weekStart)}
              {task?.carried_from_week && ` · Kéo từ tuần ${getIsoWeekNumber(task.carried_from_week).week}`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-[var(--radius-sm)] text-ink-muted hover:text-ink-primary hover:bg-slate-100"
            aria-label="Đóng"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {!hasTable && (
            <div className="p-3 rounded-[var(--radius-md)] border border-amber-300 bg-amber-50 text-xs text-amber-900 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
              <span>Chưa khởi tạo bảng SQL trên Supabase. Vui lòng chạy SQL migration để lưu dữ liệu.</span>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-[var(--radius-md)] border border-rose-200 bg-rose-50 text-xs text-rose-800">
              {error}
            </div>
          )}

          {/* Title + Details */}
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1">
                Tiêu đề ngắn (tùy chọn)
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ví dụ: Tổng hợp danh sách thi lại Spring 2027"
                className="w-full h-9 px-3 rounded-[var(--radius-md)] border border-border-hairline bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-ink-secondary">
                  Chi tiết công việc <span className="text-rose-600">*</span>
                </label>
                <button
                  type="button"
                  onClick={() => setDetails((prev) => `${prev ? `${prev}\n` : ''}• `)}
                  className="text-[11px] font-medium text-blue-700 hover:underline"
                >
                  + Thêm gạch đầu dòng
                </button>
              </div>
              <textarea
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                rows={3}
                autoFocus={!task}
                placeholder="Mô tả rõ đầu việc, yêu cầu đầu ra, đường dẫn tài liệu hoặc các bước cần làm..."
                className="w-full px-3 py-2 rounded-[var(--radius-md)] border border-border-hairline bg-white text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 resize-y"
              />
            </div>
          </div>

          {/* Assign to & Report to */}
          <div className="space-y-3 pt-1 border-t border-border-hairline">
            <HandleMultiPicker
              label="Assign to (Người thực hiện)"
              roleGroup="assign_to"
              options={assignToOptions}
              nameMap={nameMap}
              selected={assignTo}
              onChange={setAssignTo}
              onAddPerson={onAddPerson}
              accent="blue"
            />
            <HandleMultiPicker
              label="Report to (Người nhận báo cáo)"
              roleGroup="report_to"
              options={reportToOptions}
              nameMap={nameMap}
              selected={reportTo}
              onChange={setReportTo}
              onAddPerson={onAddPerson}
              accent="slate"
            />
          </div>

          {/* Status / Priority / Category / Due date */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1 border-t border-border-hairline">
            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1">
                Trạng thái
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as AssignmentStatus)}
                className="w-full h-9 px-2.5 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs font-medium text-ink-primary focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              >
                {ASSIGNMENT_STATUS_LIST.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1">
                Mức ưu tiên
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as AssignmentPriority)}
                className="w-full h-9 px-2.5 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs font-medium text-ink-primary focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              >
                {ASSIGNMENT_PRIORITY_LIST.map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1">
                Danh mục
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full h-9 px-2.5 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs font-medium text-ink-primary focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              >
                <option value="">— Không phân loại —</option>
                {ASSIGNMENT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Due Date quick buttons inside the week */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <label className="text-xs font-semibold text-ink-secondary">
                Hạn hoàn thành (tùy chọn)
              </label>
              {dueDate && (
                <button
                  type="button"
                  onClick={() => setDueDate('')}
                  className="text-[11px] text-ink-muted hover:text-ink-primary"
                >
                  Xóa hạn
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {weekDays.map((d) => {
                const active = dueDate === d.iso;
                return (
                  <button
                    key={d.iso}
                    type="button"
                    onClick={() => setDueDate(active ? '' : d.iso)}
                    className={`h-7 px-2 rounded-[var(--radius-md)] border text-[11px] font-medium tabular-nums transition-colors ${
                      active
                        ? 'border-blue-700 bg-blue-700 text-white'
                        : d.isToday
                          ? 'border-blue-300 bg-blue-50 text-blue-800 hover:bg-blue-100'
                          : 'border-border-hairline bg-white text-ink-secondary hover:bg-slate-50'
                    }`}
                  >
                    {d.labelShort} {d.ddMm}
                  </button>
                );
              })}
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="h-7 px-2 rounded-[var(--radius-md)] border border-border-hairline bg-white text-[11px] tabular-nums"
              />
            </div>
          </div>

          {/* Note & Report Summary */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 border-t border-border-hairline">
            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1">
                Note (Ghi chú / trao đổi)
              </label>
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={3}
                placeholder="Ghi chú tiến độ, vướng mắc, lưu ý..."
                className="w-full px-3 py-2 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 resize-y"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1">
                Báo cáo kết quả (gửi Report to)
              </label>
              <textarea
                value={reportSummary}
                onChange={(e) => setReportSummary(e.target.value)}
                rows={3}
                placeholder="Tóm tắt kết quả, link file hoặc số liệu đã gửi..."
                className="w-full px-3 py-2 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 resize-y"
              />
            </div>
          </div>

          {/* Footer actions */}
          <div className="pt-3 border-t border-border-hairline flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {task?.id && onDelete && (
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={async () => {
                    if (!task.id) return;
                    setIsDeleting(true);
                    try {
                      await onDelete(task.id);
                      onClose();
                    } finally {
                      setIsDeleting(false);
                    }
                  }}
                  className="h-9 px-3 rounded-[var(--radius-md)] border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{isDeleting ? 'Đang xóa...' : 'Xóa'}</span>
                </button>
              )}
              {task?.id && onMoveToNextWeek && (
                <button
                  type="button"
                  onClick={async () => {
                    await onMoveToNextWeek(task);
                    onClose();
                  }}
                  className="h-9 px-3 rounded-[var(--radius-md)] border border-border-hairline bg-white hover:bg-slate-50 text-ink-secondary text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <CalendarPlus className="w-3.5 h-3.5" />
                  <span>Dời sang tuần sau</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="h-9 px-4 rounded-[var(--radius-md)] border border-border-hairline bg-white hover:bg-slate-50 text-ink-secondary text-xs font-medium"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={isSaving || !hasTable}
                className="h-9 px-4 rounded-[var(--radius-md)] bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{isSaving ? 'Đang lưu...' : task ? 'Lưu thay đổi' : 'Tạo công việc'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};

/* ============================================================
   3. Carry-Over Unfinished Tasks Modal
   ============================================================ */
interface CarryOverModalProps {
  isOpen: boolean;
  targetWeekStart: string;
  candidates: AssignmentTask[];
  onClose: () => void;
  onConfirm: (selectedTasks: AssignmentTask[], mode: 'copy' | 'move') => Promise<void>;
}

export const CarryOverModal: React.FC<CarryOverModalProps> = ({
  isOpen,
  targetWeekStart,
  candidates,
  onClose,
  onConfirm,
}) => {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [mode, setMode] = useState<'copy' | 'move'>('copy');
  const [isProcessing, setIsProcessing] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setSelectedIds(new Set(candidates.map((c) => c.id || '').filter(Boolean)));
      setMode('copy');
    }
  }, [isOpen, candidates]);

  if (!isOpen) return null;

  const targetMeta = getIsoWeekNumber(targetWeekStart);
  const toggleOne = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSubmit = async () => {
    const picked = candidates.filter((c) => c.id && selectedIds.has(c.id));
    if (picked.length === 0) return;
    setIsProcessing(true);
    try {
      await onConfirm(picked, mode);
      onClose();
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-3 sm:p-5 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[88vh] bg-white rounded-[var(--radius-lg)] border border-border-hairline shadow-xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-border-hairline flex items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-ink-primary">
              Kéo việc chưa xong về Tuần {targetMeta.week}/{targetMeta.year}
            </h3>
            <p className="text-xs text-ink-muted">
              Tìm thấy {candidates.length} công việc chưa hoàn thành từ các tuần trước.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-[var(--radius-sm)] text-ink-muted hover:text-ink-primary hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-3 border-b border-border-hairline bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-3">
            <label className="inline-flex items-center gap-1.5 cursor-pointer font-medium text-ink-secondary">
              <input
                type="radio"
                name="carry_mode"
                checked={mode === 'copy'}
                onChange={() => setMode('copy')}
              />
              <span>Sao chép (giữ lịch sử tuần cũ)</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer font-medium text-ink-secondary">
              <input
                type="radio"
                name="carry_mode"
                checked={mode === 'move'}
                onChange={() => setMode('move')}
              />
              <span>Di chuyển sang tuần này</span>
            </label>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedIds(new Set(candidates.map((c) => c.id || '').filter(Boolean)))}
              className="text-blue-700 font-medium hover:underline"
            >
              Chọn tất cả
            </button>
            <span className="text-slate-300">|</span>
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="text-ink-muted hover:text-ink-primary"
            >
              Bỏ chọn
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-border-hairline">
          {candidates.length === 0 ? (
            <div className="p-8 text-center text-xs text-ink-muted">
              Không có công việc tồn nào từ các tuần trước.
            </div>
          ) : (
            candidates.map((t) => {
              const id = t.id || '';
              const checked = selectedIds.has(id);
              const wMeta = getIsoWeekNumber(t.week_start);
              return (
                <label
                  key={id}
                  className={`flex items-start gap-3 px-5 py-3 cursor-pointer hover:bg-slate-50/80 transition-colors ${
                    checked ? 'bg-blue-50/40' : ''
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleOne(id)}
                    className="mt-1"
                  />
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="text-sm font-medium text-ink-primary">
                      {t.title || t.details}
                    </div>
                    {t.title && t.details && t.title !== t.details && (
                      <div className="text-xs text-ink-secondary line-clamp-2">{t.details}</div>
                    )}
                    <div className="text-[11px] text-ink-muted flex flex-wrap items-center gap-x-1.5">
                      <span className="tabular-nums">Tuần {wMeta.week}/{wMeta.year}</span>
                      <span>·</span>
                      <span>{ASSIGNMENT_STATUS_MAP[t.status]?.label}</span>
                      {t.assign_to.length > 0 && (
                        <>
                          <span>·</span>
                          <span>Giao: {t.assign_to.join(', ')}</span>
                        </>
                      )}
                      {t.due_date && (
                        <>
                          <span>·</span>
                          <span className="tabular-nums">Hạn {formatShortDateVn(t.due_date)}</span>
                        </>
                      )}
                    </div>
                  </div>
                </label>
              );
            })
          )}
        </div>

        <div className="px-5 py-3 border-t border-border-hairline bg-slate-50/70 flex items-center justify-between gap-2">
          <span className="text-xs text-ink-muted tabular-nums">
            Đã chọn {selectedIds.size} công việc
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-[var(--radius-md)] border border-border-hairline bg-white hover:bg-slate-50 text-xs font-medium text-ink-secondary"
            >
              Đóng
            </button>
            <button
              type="button"
              disabled={isProcessing || selectedIds.size === 0}
              onClick={() => void handleSubmit()}
              className="h-9 px-4 rounded-[var(--radius-md)] bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <ArrowRight className="w-3.5 h-3.5" />
              <span>
                {isProcessing
                  ? 'Đang xử lý...'
                  : `${mode === 'copy' ? 'Sao chép' : 'Di chuyển'} ${selectedIds.size} việc`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ============================================================
   4. Team Roster Manager Modal (Assign to / Report to + thêm)
   ============================================================ */
interface PeopleManagerModalProps {
  isOpen: boolean;
  assignToList: AssignmentPerson[];
  reportToList: AssignmentPerson[];
  hasTable: boolean;
  onClose: () => void;
  onAddPerson: (handle: string, roleGroup: AssignmentRoleGroup, displayName?: string) => Promise<void>;
  onDeletePerson: (id: string) => Promise<void>;
}

export const PeopleManagerModal: React.FC<PeopleManagerModalProps> = ({
  isOpen,
  assignToList,
  reportToList,
  hasTable,
  onClose,
  onAddPerson,
  onDeletePerson,
}) => {
  const [roleGroup, setRoleGroup] = useState<'assign_to' | 'report_to'>('assign_to');
  const [handle, setHandle] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = handle.trim().toLowerCase().replace(/\s+/g, '');
    if (!clean) {
      setError('Vui lòng nhập tài khoản / mã nhân sự.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onAddPerson(clean, roleGroup, displayName.trim() || undefined);
      setHandle('');
      setDisplayName('');
    } catch (err: any) {
      setError(err?.message || 'Không thể thêm nhân sự.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-3 sm:p-5 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl max-h-[88vh] bg-white rounded-[var(--radius-lg)] border border-border-hairline shadow-xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-border-hairline flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Users className="w-4 h-4 text-blue-700" />
            <div>
              <h3 className="text-base font-bold text-ink-primary">
                Danh sách Assign to &amp; Report to
              </h3>
              <p className="text-xs text-ink-muted">
                Quản lý tài khoản mặc định và các thành viên được thêm mới.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-[var(--radius-sm)] text-ink-muted hover:text-ink-primary hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5">
          <form onSubmit={handleSubmit} className="space-y-2.5 pb-4 border-b border-border-hairline">
            <div className="text-xs font-semibold text-ink-primary flex items-center gap-1.5">
              <UserPlus className="w-3.5 h-3.5 text-blue-700" />
              <span>Thêm nhân sự mới</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <select
                value={roleGroup}
                onChange={(e) => setRoleGroup(e.target.value as 'assign_to' | 'report_to')}
                className="h-9 px-2.5 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs font-medium"
              >
                <option value="assign_to">Assign to</option>
                <option value="report_to">Report to</option>
              </select>
              <input
                type="text"
                value={handle}
                onChange={(e) => setHandle(e.target.value)}
                placeholder="Mã (vd: linhnt12)"
                className="h-9 px-3 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs"
              />
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Tên đầy đủ (tùy chọn)"
                className="h-9 px-3 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs"
              />
            </div>
            {error && <p className="text-xs text-rose-600">{error}</p>}
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving || !hasTable}
                className="h-8 px-3.5 rounded-[var(--radius-md)] bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold disabled:opacity-50"
              >
                {saving ? 'Đang thêm...' : '+ Thêm vào danh sách'}
              </button>
            </div>
          </form>

          {[
            { title: 'Assign to (Người thực hiện)', list: assignToList },
            { title: 'Report to (Người nhận báo cáo)', list: reportToList },
          ].map((sec) => (
            <div key={sec.title} className="space-y-2">
              <div className="text-xs font-semibold text-ink-secondary">
                {sec.title} ({sec.list.length})
              </div>
              <div className="divide-y divide-border-hairline border border-border-hairline rounded-[var(--radius-md)]">
                {sec.list.map((p) => (
                  <div
                    key={`${sec.title}-${p.handle}`}
                    className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-semibold text-ink-primary">{p.handle}</span>
                      {p.display_name && (
                        <span className="text-ink-muted ml-2">{p.display_name}</span>
                      )}
                      {p.isDefault && (
                        <span className="text-[11px] text-ink-muted ml-2">· Mặc định</span>
                      )}
                    </div>
                    {!p.isDefault && p.id && hasTable && (
                      <button
                        type="button"
                        onClick={() => void onDeletePerson(p.id!)}
                        className="p-1 text-ink-muted hover:text-rose-600 rounded"
                        title="Xóa khỏi danh sách"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="px-5 py-3 border-t border-border-hairline bg-slate-50/70 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-[var(--radius-md)] bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
};

/* ============================================================
   5. Weekly Report Copy-Ready Modal
   ============================================================ */
interface WeeklyReportModalProps {
  isOpen: boolean;
  weekStartIso: string;
  tasks: AssignmentTask[];
  onClose: () => void;
}

export const WeeklyReportModal: React.FC<WeeklyReportModalProps> = ({
  isOpen,
  weekStartIso,
  tasks,
  onClose,
}) => {
  const [groupBy, setGroupBy] = useState<'report_to' | 'assign_to' | 'status'>('report_to');
  const [includeNotes, setIncludeNotes] = useState(true);
  const [includeDone, setIncludeDone] = useState(true);
  const [copied, setCopied] = useState(false);

  const reportText = useMemo(
    () =>
      generateWeeklyReportText({
        weekStartIso,
        tasks,
        groupBy,
        includeNotes,
        includeDone,
      }),
    [weekStartIso, tasks, groupBy, includeNotes, includeDone]
  );

  if (!isOpen) return null;

  const weekMeta = getIsoWeekNumber(weekStartIso);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(reportText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-3 sm:p-5 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[88vh] bg-white rounded-[var(--radius-lg)] border border-border-hairline shadow-xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-border-hairline flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <FileText className="w-4 h-4 text-blue-700" />
            <div>
              <h3 className="text-base font-bold text-ink-primary">
                Tổng hợp báo cáo Tuần {weekMeta.week}/{weekMeta.year}
              </h3>
              <p className="text-xs text-ink-muted tabular-nums">
                {formatWeekRangeLabel(weekStartIso)} · {tasks.length} công việc — copy dán ngay vào Zalo / Teams / Email
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-[var(--radius-sm)] text-ink-muted hover:text-ink-primary hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-3 border-b border-border-hairline bg-slate-50/70 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-1 p-0.5 bg-slate-200/70 rounded-[var(--radius-md)]">
            {[
              { id: 'report_to', label: 'Theo Report to' },
              { id: 'assign_to', label: 'Theo Assign to' },
              { id: 'status', label: 'Theo Trạng thái' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setGroupBy(opt.id as 'report_to' | 'assign_to' | 'status')}
                className={`px-2.5 py-1 rounded-[var(--radius-sm)] font-medium transition-colors whitespace-nowrap ${
                  groupBy === opt.id
                    ? 'bg-white text-ink-primary shadow-2xs'
                    : 'text-ink-secondary hover:text-ink-primary'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3">
            <label className="inline-flex items-center gap-1.5 cursor-pointer text-ink-secondary">
              <input
                type="checkbox"
                checked={includeDone}
                onChange={(e) => setIncludeDone(e.target.checked)}
              />
              <span>Gồm việc xong</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer text-ink-secondary">
              <input
                type="checkbox"
                checked={includeNotes}
                onChange={(e) => setIncludeNotes(e.target.checked)}
              />
              <span>Gồm Note</span>
            </label>
          </div>
        </div>

        <div className="p-5 flex-1 overflow-y-auto">
          <textarea
            readOnly
            value={reportText}
            rows={15}
            className="w-full p-3.5 rounded-[var(--radius-md)] border border-border-hairline bg-slate-50 text-xs font-mono leading-relaxed text-ink-primary focus:outline-none resize-none"
          />
        </div>

        <div className="px-5 py-3 border-t border-border-hairline bg-slate-50/70 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-[var(--radius-md)] border border-border-hairline bg-white hover:bg-slate-50 text-xs font-medium text-ink-secondary"
          >
            Đóng
          </button>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="h-9 px-4 rounded-[var(--radius-md)] bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Đã copy báo cáo' : 'Copy văn bản báo cáo'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

/* ============================================================
   6. SQL Migration Modal
   ============================================================ */
interface AssignmentsSqlModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const AssignmentsSqlModal: React.FC<AssignmentsSqlModalProps> = ({ isOpen, onClose }) => {
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(ASSIGNMENTS_SQL_MIGRATION);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-3 sm:p-5 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[88vh] bg-white rounded-[var(--radius-lg)] border border-border-hairline shadow-xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-border-hairline flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Database className="w-4 h-4 text-amber-700" />
            <div>
              <h3 className="text-base font-bold text-ink-primary">
                SQL khởi tạo bảng Assignments (Supabase)
              </h3>
              <p className="text-xs text-ink-muted">
                Copy và chạy 1 lần trong Supabase SQL Editor để tạo bảng{' '}
                <span className="font-mono">assignment_tasks</span> và{' '}
                <span className="font-mono">assignment_people</span>.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-[var(--radius-sm)] text-ink-muted hover:text-ink-primary hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 flex-1 overflow-y-auto">
          <pre className="p-4 rounded-[var(--radius-md)] bg-slate-900 text-slate-100 text-[11px] font-mono leading-relaxed overflow-x-auto whitespace-pre">
            {ASSIGNMENTS_SQL_MIGRATION}
          </pre>
        </div>

        <div className="px-5 py-3 border-t border-border-hairline bg-slate-50/70 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-[var(--radius-md)] border border-border-hairline bg-white hover:bg-slate-50 text-xs font-medium text-ink-secondary"
          >
            Đóng
          </button>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="h-9 px-4 rounded-[var(--radius-md)] bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Đã copy SQL' : 'Copy SQL migration'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

// Keep helper exported in case callers need week jump offset
export { addDaysIso, formatFullDateVn };
