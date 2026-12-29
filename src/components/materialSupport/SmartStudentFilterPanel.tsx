import React, { useMemo, useState } from 'react';
import {
  CheckSquare,
  Filter,
  Loader2,
  Search,
  Square,
  X,
} from 'lucide-react';
import { Button, StatusBadge } from '../ui';
import {
  IndexedStudent,
  StatusCountOption,
  buildStatusOptions,
  getStudentStatusVariant,
  matchesIndexedStudentQuery,
  parseSmartQueryClauses,
} from './studentPoolUtils';

interface StatusMultiFilterBarProps {
  options: StatusCountOption[];
  selectedStatuses: Set<string>;
  onToggleStatus: (statusKey: string) => void;
  onClearStatuses: () => void;
  onSelectAllStatuses?: () => void;
  disabled?: boolean;
  label?: string;
  compact?: boolean;
}

export const StatusMultiFilterBar: React.FC<StatusMultiFilterBarProps> = ({
  options,
  selectedStatuses,
  onToggleStatus,
  onClearStatuses,
  disabled = false,
  label = 'Lọc theo status',
  compact = false,
}) => {
  if (options.length === 0) return null;
  const hasFilter = selectedStatuses.size > 0;

  return (
    <div className={compact ? 'space-y-1.5' : 'space-y-2'}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-ink-secondary">
          <Filter className="w-3 h-3 text-cyan-600" />
          {label}
          {hasFilter && (
            <span className="text-cyan-700 font-mono tabular-nums">
              ({selectedStatuses.size} đang chọn)
            </span>
          )}
        </span>
        {hasFilter && (
          <button
            type="button"
            disabled={disabled}
            onClick={onClearStatuses}
            className="text-[11px] font-medium text-cyan-700 hover:text-cyan-900 hover:underline cursor-pointer disabled:opacity-50"
          >
            Hiện tất cả
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {options.map((opt) => {
          const isSelected = selectedStatuses.has(opt.key);
          const variant = getStudentStatusVariant(opt.key);
          const activeClass =
            variant === 'failed'
              ? 'bg-rose-600 text-white border-rose-600'
              : variant === 'warning'
              ? 'bg-amber-600 text-white border-amber-600'
              : variant === 'studying'
              ? 'bg-blue-600 text-white border-blue-600'
              : variant === 'completed'
              ? 'bg-emerald-600 text-white border-emerald-600'
              : 'bg-cyan-700 text-white border-cyan-700';

          return (
            <button
              key={opt.key}
              type="button"
              disabled={disabled}
              aria-pressed={isSelected}
              onClick={() => onToggleStatus(opt.key)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[var(--radius-sm)] border text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                isSelected
                  ? activeClass
                  : 'bg-surface border-border-hairline text-ink-secondary hover:border-cyan-400 hover:text-ink-primary'
              }`}
            >
              <span className="truncate max-w-[200px]" title={opt.label}>
                {opt.label}
              </span>
              <span
                className={`font-mono tabular-nums text-[10px] ${
                  isSelected ? 'text-white/85' : 'text-ink-muted'
                }`}
              >
                {opt.count}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

interface SmartStudentFilterPanelProps {
  indexedStudents: IndexedStudent[];
  isLoadingStudents?: boolean;
  selectedIds: Set<string>;
  onChangeSelectedIds: (next: Set<string>) => void;
  disabled?: boolean;
  primaryActionLabel?: string;
  onApplySelection?: (selectedStudents: IndexedStudent[]) => void;
}

const INITIAL_VISIBLE_ROWS = 120;

export const SmartStudentFilterPanel: React.FC<SmartStudentFilterPanelProps> = ({
  indexedStudents,
  isLoadingStudents = false,
  selectedIds,
  onChangeSelectedIds,
  disabled = false,
  primaryActionLabel,
  onApplySelection,
}) => {
  const [query, setQuery] = useState<string>('');
  const [selectedStatuses, setSelectedStatuses] = useState<Set<string>>(new Set());
  const [selectedIntake, setSelectedIntake] = useState<string>('');
  const [selectedMajor, setSelectedMajor] = useState<string>('');
  const [sortBy, setSortBy] = useState<'name' | 'id' | 'intake'>('name');
  const [visibleLimit, setVisibleLimit] = useState<number>(INITIAL_VISIBLE_ROWS);
  const [showOnlySelected, setShowOnlySelected] = useState<boolean>(false);

  const queryClauses = useMemo(() => parseSmartQueryClauses(query), [query]);

  // Distinct dropdown options with counts from the full student pool
  const intakeOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of indexedStudents) {
      if (!item.intakeValue) continue;
      counts.set(item.intakeValue, (counts.get(item.intakeValue) || 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([value, count]) => ({ value, count }))
      .sort((a, b) => b.value.localeCompare(a.value, 'en'));
  }, [indexedStudents]);

  const majorOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of indexedStudents) {
      if (!item.majorValue) continue;
      counts.set(item.majorValue, (counts.get(item.majorValue) || 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([value, count]) => ({ value, count }))
      .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value, 'vi'));
  }, [indexedStudents]);

  // Students matched by query + intake + major (used to compute live status counts!)
  const preStatusStudents = useMemo(() => {
    return indexedStudents.filter((item) => {
      if (selectedIntake && item.intakeValue !== selectedIntake) return false;
      if (selectedMajor && item.majorValue !== selectedMajor) return false;
      if (showOnlySelected && !selectedIds.has(item.studentId)) return false;
      return matchesIndexedStudentQuery(item, queryClauses);
    });
  }, [indexedStudents, selectedIntake, selectedMajor, showOnlySelected, selectedIds, queryClauses]);

  const statusOptions = useMemo(
    () =>
      buildStatusOptions(
        preStatusStudents.map((s) => ({ status: s.student.status }))
      ),
    [preStatusStudents]
  );

  const filteredStudents = useMemo(() => {
    const list =
      selectedStatuses.size === 0
        ? preStatusStudents
        : preStatusStudents.filter((item) => selectedStatuses.has(item.statusKey));

    return [...list].sort((a, b) => {
      if (sortBy === 'id') return a.studentId.localeCompare(b.studentId);
      if (sortBy === 'intake') {
        const cmp = b.intakeValue.localeCompare(a.intakeValue);
        return cmp !== 0 ? cmp : a.studentId.localeCompare(b.studentId);
      }
      const nameCmp = (a.student.full_name || '').localeCompare(
        b.student.full_name || '',
        'vi'
      );
      return nameCmp !== 0 ? nameCmp : a.studentId.localeCompare(b.studentId);
    });
  }, [preStatusStudents, selectedStatuses, sortBy]);

  const visibleStudents = useMemo(
    () => filteredStudents.slice(0, visibleLimit),
    [filteredStudents, visibleLimit]
  );

  const filteredSelectedCount = useMemo(() => {
    let count = 0;
    for (const s of filteredStudents) {
      if (selectedIds.has(s.studentId)) count += 1;
    }
    return count;
  }, [filteredStudents, selectedIds]);

  const allFilteredSelected =
    filteredStudents.length > 0 && filteredSelectedCount === filteredStudents.length;

  const hasAnyFilter =
    query.trim().length > 0 ||
    selectedStatuses.size > 0 ||
    Boolean(selectedIntake) ||
    Boolean(selectedMajor) ||
    showOnlySelected;

  const toggleStatus = (key: string) => {
    setVisibleLimit(INITIAL_VISIBLE_ROWS);
    setSelectedStatuses((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleStudent = (studentId: string) => {
    const next = new Set(selectedIds);
    if (next.has(studentId)) next.delete(studentId);
    else next.add(studentId);
    onChangeSelectedIds(next);
  };

  const handleSelectAllFiltered = () => {
    const next = new Set(selectedIds);
    for (const s of filteredStudents) next.add(s.studentId);
    onChangeSelectedIds(next);
  };

  const handleDeselectFiltered = () => {
    const next = new Set(selectedIds);
    for (const s of filteredStudents) next.delete(s.studentId);
    onChangeSelectedIds(next);
  };

  const handleClearFilters = () => {
    setQuery('');
    setSelectedStatuses(new Set());
    setSelectedIntake('');
    setSelectedMajor('');
    setShowOnlySelected(false);
    setVisibleLimit(INITIAL_VISIBLE_ROWS);
  };

  const selectedObjects = useMemo(() => {
    if (selectedIds.size === 0) return [];
    return indexedStudents.filter((item) => selectedIds.has(item.studentId));
  }, [indexedStudents, selectedIds]);

  if (isLoadingStudents && indexedStudents.length === 0) {
    return (
      <div className="py-8 flex items-center justify-center gap-2 text-xs text-ink-muted">
        <Loader2 className="w-4 h-4 animate-spin text-cyan-600" />
        Đang tải danh sách sinh viên từ core_students…
      </div>
    );
  }

  return (
    <div className="space-y-3.5">
      {/* Row 1: Smart Search + Intake + Major + Sort */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
        <div className="md:col-span-5 space-y-1.5">
          <label
            htmlFor="smart-pool-search"
            className="block text-xs font-semibold text-ink-primary"
          >
            Tìm theo tên, mã SV, login hoặc dán nhiều tên (ngăn cách dấu phẩy)
          </label>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="smart-pool-search"
              type="text"
              value={query}
              disabled={disabled}
              onChange={(e) => {
                setQuery(e.target.value);
                setVisibleLimit(INITIAL_VISIBLE_ROWS);
              }}
              placeholder="Ví dụ: nguyen van an, SWD00124, tran minh…"
              className="w-full h-9 rounded-[var(--radius-md)] border border-border-hairline bg-surface pl-8 pr-8 text-sm text-ink-primary placeholder:text-ink-muted/70 focus:outline-none focus:ring-2 focus:ring-cyan-500/35 focus:border-cyan-500 disabled:opacity-60"
            />
            {query && (
              <button
                type="button"
                aria-label="Xóa từ khóa tìm kiếm"
                onClick={() => setQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink-primary cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="md:col-span-2 space-y-1.5">
          <label
            htmlFor="smart-pool-intake"
            className="block text-xs font-semibold text-ink-primary"
          >
            Intake
          </label>
          <select
            id="smart-pool-intake"
            value={selectedIntake}
            disabled={disabled || intakeOptions.length === 0}
            onChange={(e) => {
              setSelectedIntake(e.target.value);
              setVisibleLimit(INITIAL_VISIBLE_ROWS);
            }}
            className="w-full h-9 rounded-[var(--radius-md)] border border-border-hairline bg-surface px-2.5 text-sm text-ink-primary focus:outline-none focus:ring-2 focus:ring-cyan-500/35 focus:border-cyan-500 disabled:opacity-60"
          >
            <option value="">Tất cả ({indexedStudents.length})</option>
            {intakeOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.value} ({opt.count})
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-3 space-y-1.5">
          <label
            htmlFor="smart-pool-major"
            className="block text-xs font-semibold text-ink-primary"
          >
            Ngành
          </label>
          <select
            id="smart-pool-major"
            value={selectedMajor}
            disabled={disabled || majorOptions.length === 0}
            onChange={(e) => {
              setSelectedMajor(e.target.value);
              setVisibleLimit(INITIAL_VISIBLE_ROWS);
            }}
            className="w-full h-9 rounded-[var(--radius-md)] border border-border-hairline bg-surface px-2.5 text-sm text-ink-primary focus:outline-none focus:ring-2 focus:ring-cyan-500/35 focus:border-cyan-500 disabled:opacity-60"
          >
            <option value="">Tất cả ngành</option>
            {majorOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.value} ({opt.count})
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-2 space-y-1.5">
          <label
            htmlFor="smart-pool-sort"
            className="block text-xs font-semibold text-ink-primary"
          >
            Sắp xếp
          </label>
          <select
            id="smart-pool-sort"
            value={sortBy}
            disabled={disabled}
            onChange={(e) => setSortBy(e.target.value as 'name' | 'id' | 'intake')}
            className="w-full h-9 rounded-[var(--radius-md)] border border-border-hairline bg-surface px-2.5 text-sm text-ink-primary focus:outline-none focus:ring-2 focus:ring-cyan-500/35 focus:border-cyan-500 disabled:opacity-60"
          >
            <option value="name">Theo tên (A→Z)</option>
            <option value="id">Theo mã SV</option>
            <option value="intake">Theo intake mới</option>
          </select>
        </div>
      </div>

      {/* Row 2: Multi-select Status Filter */}
      <StatusMultiFilterBar
        options={statusOptions}
        selectedStatuses={selectedStatuses}
        onToggleStatus={toggleStatus}
        onClearStatuses={() => {
          setSelectedStatuses(new Set());
          setVisibleLimit(INITIAL_VISIBLE_ROWS);
        }}
        disabled={disabled}
      />

      {/* Row 3: Selection Summary & Quick Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border-hairline/70">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          <span className="font-semibold text-ink-primary tabular-nums">
            Khớp {filteredStudents.length} / {indexedStudents.length} SV
          </span>
          <span className="text-cyan-700 font-semibold tabular-nums">
            Đã chọn: {selectedIds.size}
          </span>
          {selectedIds.size > 0 && (
            <label className="inline-flex items-center gap-1.5 text-ink-secondary cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showOnlySelected}
                onChange={(e) => setShowOnlySelected(e.target.checked)}
                className="w-3.5 h-3.5 rounded accent-cyan-600 cursor-pointer"
              />
              Chỉ xem SV đã chọn
            </label>
          )}
          {hasAnyFilter && (
            <button
              type="button"
              disabled={disabled}
              onClick={handleClearFilters}
              className="text-ink-muted hover:text-ink-primary underline cursor-pointer disabled:opacity-50"
            >
              Xóa bộ lọc
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={disabled || filteredStudents.length === 0}
            onClick={allFilteredSelected ? handleDeselectFiltered : handleSelectAllFiltered}
          >
            {allFilteredSelected ? (
              <>
                <Square className="w-3.5 h-3.5" />
                Bỏ chọn kết quả ({filteredStudents.length})
              </>
            ) : (
              <>
                <CheckSquare className="w-3.5 h-3.5" />
                Chọn tất cả kết quả ({filteredStudents.length})
              </>
            )}
          </Button>

          {selectedIds.size > 0 && (
            <Button
              variant="ghost"
              size="sm"
              disabled={disabled}
              onClick={() => onChangeSelectedIds(new Set())}
            >
              Bỏ chọn hết
            </Button>
          )}

          {primaryActionLabel && onApplySelection && (
            <button
              type="button"
              disabled={disabled || selectedIds.size === 0}
              onClick={() => onApplySelection(selectedObjects)}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-[var(--radius-md)] bg-cyan-600 text-white hover:bg-cyan-700 border border-transparent shadow-(--shadow-card) transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {primaryActionLabel} ({selectedIds.size})
            </button>
          )}
        </div>
      </div>

      {/* Row 4: Compact Scrollable Student Table */}
      <div className="rounded-[var(--radius-md)] border border-border-hairline overflow-hidden bg-surface">
        {filteredStudents.length === 0 ? (
          <div className="py-8 px-4 text-center text-xs text-ink-muted">
            {indexedStudents.length === 0
              ? 'Chưa có dữ liệu sinh viên trong bộ nhớ. Kiểm tra kết nối Supabase hoặc làm mới trang.'
              : 'Không tìm thấy sinh viên nào khớp với bộ lọc hiện tại.'}
          </div>
        ) : (
          <div className="max-h-72 overflow-y-auto overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 z-10 bg-surface-subtle border-b border-border-hairline text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                <tr>
                  <th className="py-2 pl-3 pr-2 w-9">
                    <input
                      type="checkbox"
                      aria-label="Chọn tất cả kết quả lọc"
                      checked={allFilteredSelected}
                      disabled={disabled}
                      onChange={() =>
                        allFilteredSelected
                          ? handleDeselectFiltered()
                          : handleSelectAllFiltered()
                      }
                      className="w-3.5 h-3.5 rounded accent-cyan-600 cursor-pointer"
                    />
                  </th>
                  <th className="py-2 pr-3 w-28">Student ID</th>
                  <th className="py-2 pr-3">Họ và tên</th>
                  <th className="py-2 pr-3 hidden sm:table-cell">Intake</th>
                  <th className="py-2 pr-3 hidden md:table-cell">Ngành</th>
                  <th className="py-2 pr-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-hairline/60">
                {visibleStudents.map((item) => {
                  const checked = selectedIds.has(item.studentId);
                  return (
                    <tr
                      key={item.studentId}
                      onClick={() => !disabled && toggleStudent(item.studentId)}
                      className={`cursor-pointer transition-colors ${
                        checked
                          ? 'bg-cyan-50/70 hover:bg-cyan-50'
                          : 'hover:bg-surface-subtle/60'
                      }`}
                    >
                      <td
                        className="py-1.5 pl-3 pr-2"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={disabled}
                          onChange={() => toggleStudent(item.studentId)}
                          aria-label={`Chọn ${item.studentId}`}
                          className="w-3.5 h-3.5 rounded accent-cyan-600 cursor-pointer"
                        />
                      </td>
                      <td className="py-1.5 pr-3 font-mono font-bold text-ink-primary whitespace-nowrap">
                        {item.studentId}
                      </td>
                      <td className="py-1.5 pr-3 text-ink-primary">
                        {item.student.full_name || '—'}
                      </td>
                      <td className="py-1.5 pr-3 text-ink-muted whitespace-nowrap hidden sm:table-cell">
                        {item.intakeValue || '—'}
                      </td>
                      <td className="py-1.5 pr-3 text-ink-muted whitespace-nowrap hidden md:table-cell max-w-[160px] truncate">
                        {item.majorValue || '—'}
                      </td>
                      <td className="py-1.5 pr-3">
                        <StatusBadge
                          variant={getStudentStatusVariant(item.student.status)}
                        >
                          {item.student.status || 'Chưa có status'}
                        </StatusBadge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {filteredStudents.length > visibleLimit && (
          <div className="flex items-center justify-between gap-2 px-3 py-2 border-t border-border-hairline bg-surface-subtle/40 text-[11px] text-ink-muted">
            <span>
              Đang hiển thị {visibleStudents.length} / {filteredStudents.length} sinh viên
            </span>
            <button
              type="button"
              onClick={() => setVisibleLimit((prev) => prev + 200)}
              className="font-semibold text-cyan-700 hover:underline cursor-pointer"
            >
              Xem thêm 200 dòng
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
