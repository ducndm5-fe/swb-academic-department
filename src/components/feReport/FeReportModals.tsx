import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ClipboardPaste,
  Copy,
  Database,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { Student } from '../../types';
import {
  FE_REPORT_SQL_MIGRATION,
  FeProgramGroup,
  FeReportEntry,
  FeReportPeriod,
} from '../../services/feReportService';
import {
  FE_CATEGORY_MAP,
  FE_FLOW_SECTIONS,
  FE_GROUP_MAP,
  FE_PROGRAM_GROUPS,
  FE_REPORT_CATEGORIES,
  detectFeProgramGroup,
  formatStudentIntakeMmmYy,
  getMonthLabel,
  parsePastedStudentCodes,
} from './feReportConfig';

/* ============================================================
   1. SQL Migration Modal
   ============================================================ */
interface FeReportSqlModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const FeReportSqlModal: React.FC<FeReportSqlModalProps> = ({ isOpen, onClose }) => {
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(FE_REPORT_SQL_MIGRATION);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-[1px] p-4">
      <div className="bg-surface border border-border-hairline rounded-[var(--radius-xl)] shadow-2xl max-w-3xl w-full max-h-[86vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-border-hairline flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-[10px] bg-amber-50 text-amber-700 flex items-center justify-center">
              <Database className="w-4 h-4" />
            </span>
            <div>
              <h3 className="text-[15px] font-bold text-ink-primary">
                SQL migration — FE Report
              </h3>
              <p className="text-xs text-ink-muted">
                Chạy 1 lần trong Supabase SQL Editor để tạo bảng <span className="font-mono">fe_report_periods</span> &amp; <span className="font-mono">fe_report_entries</span>.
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

        <div className="p-4 flex-1 overflow-auto bg-slate-950">
          <pre className="text-[11.5px] leading-relaxed text-emerald-300 font-mono whitespace-pre-wrap">
            {FE_REPORT_SQL_MIGRATION}
          </pre>
        </div>

        <div className="px-5 py-3.5 border-t border-border-hairline bg-slate-50/70 flex items-center justify-between gap-3">
          <span className="text-xs text-ink-muted">
            Sau khi chạy xong trên Supabase, quay lại đây và bấm <strong>Làm mới</strong>.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="h-9 px-4 rounded-[var(--radius-md)] bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Đã copy SQL' : 'Copy SQL'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-3.5 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs font-medium text-ink-secondary hover:bg-slate-50"
            >
              Đóng
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ============================================================
   2. Create New Monthly Period Modal
   ============================================================ */
interface CreatePeriodModalProps {
  isOpen: boolean;
  existingPeriods: FeReportPeriod[];
  onClose: () => void;
  onCreate: (input: { month: number; year: number; notes: string }) => Promise<void>;
}

export const CreatePeriodModal: React.FC<CreatePeriodModalProps> = ({
  isOpen,
  existingPeriods,
  onClose,
  onCreate,
}) => {
  const now = new Date();
  const [month, setMonth] = useState<number>(now.getMonth() + 1);
  const [year, setYear] = useState<number>(now.getFullYear());
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setError(null);
      setNotes('');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const isDuplicate = existingPeriods.some((p) => p.year === year && p.month === month);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDuplicate) {
      setError(`Đợt ${getMonthLabel(month, year)} đã tồn tại trong danh sách.`);
      return;
    }
    if (year < 2000 || year > 2100) {
      setError('Năm không hợp lệ (2000–2100).');
      return;
    }
    setIsSaving(true);
    setError(null);
    try {
      await onCreate({ month, year, notes });
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Không thể tạo đợt báo cáo.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-[1px] p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-surface border border-border-hairline rounded-[var(--radius-xl)] shadow-2xl max-w-md w-full overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-border-hairline flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-[10px] bg-indigo-50 text-indigo-700 flex items-center justify-center">
              <Plus className="w-4 h-4" />
            </span>
            <div>
              <h3 className="text-[15px] font-bold text-ink-primary">
                Tạo đợt báo cáo tháng mới
              </h3>
              <p className="text-xs text-ink-muted">
                Khởi tạo bảng trống 13 hạng mục × 4 khối (GC, BUS, MCMN, CS)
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

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-ink-secondary">Tháng</span>
              <select
                value={month}
                onChange={(e) => {
                  setMonth(Number(e.target.value));
                  setError(null);
                }}
                className="w-full h-9 px-3 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs font-medium text-ink-primary focus:outline-none focus:border-indigo-500"
              >
                {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                  <option key={m} value={m}>
                    Tháng {String(m).padStart(2, '0')}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-semibold text-ink-secondary">Năm</span>
              <input
                type="number"
                min={2000}
                max={2100}
                value={year}
                onChange={(e) => {
                  setYear(Number(e.target.value));
                  setError(null);
                }}
                className="w-full h-9 px-3 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs font-mono font-semibold text-ink-primary focus:outline-none focus:border-indigo-500"
              />
            </label>
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-semibold text-ink-secondary">
              Ghi chú đợt báo cáo (tùy chọn)
            </span>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ví dụ: Chốt số liệu ngày 28 hàng tháng..."
              className="w-full h-9 px-3 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs text-ink-primary placeholder:text-ink-muted focus:outline-none focus:border-indigo-500"
            />
          </label>

          {isDuplicate && (
            <div className="px-3 py-2 rounded-[var(--radius-md)] border border-amber-200 bg-amber-50 text-amber-800 text-xs flex items-center gap-2">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>Đợt {getMonthLabel(month, year)} đã tồn tại.</span>
            </div>
          )}

          {error && (
            <div className="px-3 py-2 rounded-[var(--radius-md)] border border-rose-200 bg-rose-50 text-rose-700 text-xs">
              {error}
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-border-hairline bg-slate-50/70 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-3.5 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs font-medium text-ink-secondary hover:bg-slate-50"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={isSaving || isDuplicate}
            className="h-9 px-4 rounded-[var(--radius-md)] bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{isSaving ? 'Đang tạo...' : `Tạo ${getMonthLabel(month, year)}`}</span>
          </button>
        </div>
      </form>
    </div>
  );
};

/* ============================================================
   3. Confirm Delete Period Modal
   ============================================================ */
interface ConfirmDeletePeriodModalProps {
  period: FeReportPeriod | null;
  entryCount: number;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}

export const ConfirmDeletePeriodModal: React.FC<ConfirmDeletePeriodModalProps> = ({
  period,
  entryCount,
  onClose,
  onConfirm,
}) => {
  const [deleting, setDeleting] = useState(false);

  if (!period) return null;

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await onConfirm();
      onClose();
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-[1px] p-4">
      <div className="bg-surface border border-border-hairline rounded-[var(--radius-xl)] shadow-2xl max-w-md w-full overflow-hidden">
        <div className="p-5 space-y-3">
          <div className="flex items-start gap-3">
            <span className="w-9 h-9 rounded-[10px] bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
              <Trash2 className="w-4.5 h-4.5" />
            </span>
            <div>
              <h3 className="text-[15px] font-bold text-ink-primary">
                Xóa đợt báo cáo {getMonthLabel(period.month, period.year)}?
              </h3>
              <p className="text-xs text-ink-secondary mt-1">
                Thao tác này sẽ xóa vĩnh viễn đợt báo cáo cùng toàn bộ{' '}
                <strong className="font-mono text-rose-700">{entryCount}</strong> lượt sinh viên đã lưu trong tháng này.
              </p>
            </div>
          </div>
        </div>
        <div className="px-5 py-3.5 border-t border-border-hairline bg-slate-50/70 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-3.5 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs font-medium text-ink-secondary hover:bg-slate-50"
          >
            Hủy
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={handleDelete}
            className="h-9 px-4 rounded-[var(--radius-md)] bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold disabled:opacity-50"
          >
            {deleting ? 'Đang xóa...' : 'Xác nhận xóa'}
          </button>
        </div>
      </div>
    </div>
  );
};

/* ============================================================
   4. Smart Student Paste & Cell Editor Modal
   ============================================================ */
interface EntryPasteModalProps {
  isOpen: boolean;
  period: FeReportPeriod | null;
  initialCategoryKey: string;
  /** If null, opens in Smart Bulk Auto-Classify mode across GC/BUS/MCMN/CS */
  initialGroup: FeProgramGroup | null;
  students: Student[];
  existingEntries: FeReportEntry[];
  onClose: () => void;
  onSaveEntries: (entries: FeReportEntry[]) => Promise<void>;
  onDeleteEntry: (entryId: string) => Promise<void>;
}

interface PreviewRow {
  student_code: string;
  matched: boolean;
  full_name: string;
  student_code_au: string;
  intake_course: string;
  status: string;
  major: string;
  program_group: FeProgramGroup;
  suggested_group: FeProgramGroup;
  suggest_reason: string;
  notes: string;
  alreadyInTarget: boolean;
  otherCategoriesInPeriod: string[];
}

function normalizeSearchText(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .trim();
}

function matchesCategorySmartHint(student: Student, categoryKey: string): boolean {
  const s = String(student.status || '').toLowerCase();
  switch (categoryKey) {
    case 'dropout':
      return s === 'do' || s.startsWith('do ') || s.startsWith('do-') || s.includes('drop') || s.includes('withdraw') || s.includes('thôi học');
    case 'defer':
      return s.includes('defer') || s.includes('reserve') || s.includes('bảo lưu');
    case 'pending':
      return s.includes('pending') || s.includes('waiting') || s.includes('hold');
    case 'graduated':
      return s.includes('graduat') || s.includes('completed');
    case 'completion_non_grad':
      return s.includes('complet') || s.includes('condition') || s.includes('non-grad');
    case 'change_location_from':
    case 'change_location_to':
      return s.includes('transfer') || s.includes('change campus') || s.includes('location');
    case 'ne_new':
    case 'study_on':
    case 'drop_in':
      return s.includes('intake course') || s.includes('waiting for b2') || s.includes('active');
    case 'reback':
      return s.includes('reback') || s.includes('defer') || s.includes('intake course');
    default:
      return true;
  }
}

export const EntryPasteModal: React.FC<EntryPasteModalProps> = ({
  isOpen,
  period,
  initialCategoryKey,
  initialGroup,
  students,
  existingEntries,
  onClose,
  onSaveEntries,
  onDeleteEntry,
}) => {
  const [categoryKey, setCategoryKey] = useState<string>(initialCategoryKey);
  const [lockedGroup, setLockedGroup] = useState<FeProgramGroup | 'AUTO'>(initialGroup ?? 'AUTO');
  const [inputMode, setInputMode] = useState<'paste' | 'search'>('search');
  const [pasteText, setPasteText] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFilter, setSearchFilter] = useState<'all' | 'smart_cat' | 'unsaved'>('all');
  const [selectedStatus, setSelectedStatus] = useState<string>('ALL');
  const [selectedGroupFilter, setSelectedGroupFilter] = useState<FeProgramGroup | 'ALL'>('ALL');
  const [tickedCodes, setTickedCodes] = useState<string[]>([]);
  const [groupOverrides, setGroupOverrides] = useState<Record<string, FeProgramGroup>>({});
  const [manualEdits, setManualEdits] = useState<
    Record<string, { full_name?: string; major?: string; notes?: string }>
  >({});
  const [removedFromPreview, setRemovedFromPreview] = useState<string[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setCategoryKey(initialCategoryKey);
      setLockedGroup(initialGroup ?? 'AUTO');
      setInputMode('search');
      setPasteText('');
      setSearchQuery('');
      setSearchFilter('all');
      setSelectedStatus('ALL');
      setSelectedGroupFilter('ALL');
      setTickedCodes([]);
      setRemovedFromPreview([]);
      setGroupOverrides({});
      setManualEdits({});
      setSaveError(null);
    }
  }, [isOpen, initialCategoryKey, initialGroup]);

  const studentMap = useMemo(() => {
    const map = new Map<string, Student>();
    for (const s of students) {
      const code = String(s.student_code || '').trim().toUpperCase();
      if (code && !map.has(code)) map.set(code, s);
    }
    return map;
  }, [students]);

  const searchableStudents = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{
      student: Student;
      code: string;
      autoGroup: FeProgramGroup;
      intakeFmt: string;
      statusKey: string;
      blob: string;
    }> = [];
    for (const s of students) {
      const code = String(s.student_code || '').trim().toUpperCase();
      if (!code || seen.has(code)) continue;
      seen.add(code);
      const auto = detectFeProgramGroup(s, categoryKey);
      const intakeFmt = formatStudentIntakeMmmYy(s.intake_course);
      const statusKey = String(s.status || '').trim() || '(Trống)';
      const blob = normalizeSearchText(
        [code, s.full_name, s.student_code_au, s.student_login, s.major_intake, s.course_intake, s.status, intakeFmt]
          .filter(Boolean)
          .join(' ')
      );
      list.push({ student: s, code, autoGroup: auto.group, intakeFmt, statusKey, blob });
    }
    return list;
  }, [students, categoryKey]);

  const statusOptions = useMemo(() => {
    const countMap = new Map<string, number>();
    for (const item of searchableStudents) {
      countMap.set(item.statusKey, (countMap.get(item.statusKey) ?? 0) + 1);
    }
    return Array.from(countMap.entries())
      .map(([status, count]) => ({ status, count }))
      .sort((a, b) => b.count - a.count || a.status.localeCompare(b.status));
  }, [searchableStudents]);

  const groupOptions = useMemo(() => {
    const counts: Record<FeProgramGroup, number> = { GC: 0, BUS: 0, MCMN: 0, CS: 0 };
    for (const item of searchableStudents) {
      counts[item.autoGroup] = (counts[item.autoGroup] ?? 0) + 1;
    }
    return FE_PROGRAM_GROUPS.map((g) => ({ ...g, count: counts[g.key] }));
  }, [searchableStudents]);

  const currentSavedInCell = useMemo(() => {
    if (!period) return [];
    return existingEntries.filter(
      (e) =>
        e.period_id === period.id &&
        e.category_key === categoryKey &&
        (lockedGroup === 'AUTO' || e.program_group === lockedGroup)
    );
  }, [existingEntries, period, categoryKey, lockedGroup]);

  const savedCodeSetInScope = useMemo(() => {
    if (!period) return new Set<string>();
    const set = new Set<string>();
    for (const e of existingEntries) {
      if (
        e.period_id === period.id &&
        e.category_key === categoryKey &&
        (lockedGroup === 'AUTO' || e.program_group === lockedGroup)
      ) {
        set.add(e.student_code);
      }
    }
    return set;
  }, [existingEntries, period, categoryKey, lockedGroup]);

  const otherCatsMap = useMemo(() => {
    const map = new Map<string, string[]>();
    if (!period) return map;
    for (const e of existingEntries) {
      if (e.period_id !== period.id) continue;
      if (e.category_key === categoryKey && (lockedGroup === 'AUTO' || e.program_group === lockedGroup)) continue;
      const list = map.get(e.student_code) ?? [];
      const tag = `${FE_CATEGORY_MAP[e.category_key]?.shortLabel || e.category_key} (${e.program_group})`;
      if (!list.includes(tag)) list.push(tag);
      map.set(e.student_code, list);
    }
    return map;
  }, [existingEntries, period, categoryKey, lockedGroup]);

  const searchResults = useMemo(() => {
    const q = normalizeSearchText(searchQuery);
    const terms = q ? q.split(/\s+/).filter(Boolean) : [];
    const filtered = searchableStudents.filter((item) => {
      if (selectedStatus !== 'ALL' && item.statusKey !== selectedStatus) return false;
      if (selectedGroupFilter !== 'ALL' && item.autoGroup !== selectedGroupFilter) return false;
      if (searchFilter === 'smart_cat' && !matchesCategorySmartHint(item.student, categoryKey)) return false;
      if (searchFilter === 'unsaved' && savedCodeSetInScope.has(item.code)) return false;
      if (terms.length > 0 && !terms.every((t) => item.blob.includes(t))) return false;
      return true;
    });
    // Sort students matching current category hint first when viewing All
    if (searchFilter === 'all' && !q) {
      filtered.sort((a, b) => {
        const ha = matchesCategorySmartHint(a.student, categoryKey) ? 0 : 1;
        const hb = matchesCategorySmartHint(b.student, categoryKey) ? 0 : 1;
        if (ha !== hb) return ha - hb;
        return a.code.localeCompare(b.code);
      });
    }
    return filtered;
  }, [searchableStudents, selectedStatus, selectedGroupFilter, searchQuery, searchFilter, categoryKey, savedCodeSetInScope]);

  const visibleSearchResults = useMemo(() => searchResults.slice(0, 80), [searchResults]);

  const parsed = useMemo(() => parsePastedStudentCodes(pasteText), [pasteText]);

  // Unified selection: ticked from search + pasted from Excel, minus any manually removed
  const combinedCodes = useMemo(() => {
    const removedSet = new Set(removedFromPreview);
    const seen = new Set<string>();
    const out: string[] = [];
    for (const c of [...tickedCodes, ...parsed.uniqueCodes]) {
      if (!c || removedSet.has(c) || seen.has(c)) continue;
      seen.add(c);
      out.push(c);
    }
    return out;
  }, [tickedCodes, parsed.uniqueCodes, removedFromPreview]);

  const tickedSet = useMemo(() => new Set(tickedCodes), [tickedCodes]);

  const previewRows = useMemo<PreviewRow[]>(() => {
    if (!period) return [];
    return combinedCodes.map((code) => {
      const s = studentMap.get(code);
      const auto = detectFeProgramGroup(s, categoryKey);
      const defaultGroup: FeProgramGroup =
        lockedGroup === 'AUTO' ? auto.group : lockedGroup;
      const effectiveGroup = groupOverrides[code] ?? defaultGroup;
      const edit = manualEdits[code] || {};

      const alreadyInTarget = existingEntries.some(
        (e) =>
          e.period_id === period.id &&
          e.category_key === categoryKey &&
          e.program_group === effectiveGroup &&
          e.student_code === code
      );

      const otherCats = Array.from(
        new Set(
          existingEntries
            .filter(
              (e) =>
                e.period_id === period.id &&
                e.student_code === code &&
                !(e.category_key === categoryKey && e.program_group === effectiveGroup)
            )
            .map((e) => `${FE_CATEGORY_MAP[e.category_key]?.shortLabel || e.category_key} (${e.program_group})`)
        )
      );

      return {
        student_code: code,
        matched: Boolean(s),
        full_name: edit.full_name !== undefined ? edit.full_name : s?.full_name?.trim() || '',
        student_code_au: s?.student_code_au?.trim() || '',
        intake_course: formatStudentIntakeMmmYy(s?.intake_course),
        status: s?.status?.trim() || '',
        major: edit.major !== undefined ? edit.major : s?.major_intake?.trim() || '',
        program_group: effectiveGroup,
        suggested_group: auto.group,
        suggest_reason: auto.reason,
        notes: edit.notes ?? '',
        alreadyInTarget,
        otherCategoriesInPeriod: otherCats,
      };
    });
  }, [combinedCodes, studentMap, categoryKey, lockedGroup, groupOverrides, manualEdits, existingEntries, period]);

  const newRowsToSave = useMemo(
    () => previewRows.filter((r) => !r.alreadyInTarget),
    [previewRows]
  );

  const mismatchedCount = useMemo(() => {
    if (lockedGroup === 'AUTO') return 0;
    return newRowsToSave.filter(
      (r) => r.matched && r.program_group !== r.suggested_group
    ).length;
  }, [newRowsToSave, lockedGroup]);

  if (!isOpen || !period) return null;

  const catDef = FE_CATEGORY_MAP[categoryKey];

  const handleApplyAutoGroups = () => {
    const next: Record<string, FeProgramGroup> = { ...groupOverrides };
    for (const r of previewRows) {
      if (r.matched) next[r.student_code] = r.suggested_group;
    }
    setGroupOverrides(next);
  };

  const handleSave = async () => {
    if (newRowsToSave.length === 0) return;
    setIsSaving(true);
    setSaveError(null);
    try {
      const payload: FeReportEntry[] = newRowsToSave.map((r) => ({
        period_id: period.id,
        category_key: categoryKey,
        program_group: r.program_group,
        student_code: r.student_code,
        full_name: r.full_name || 'Chưa có tên',
        student_code_au: r.student_code_au,
        intake_course: r.intake_course,
        status: r.status,
        major: r.major,
        notes: r.notes || undefined,
      }));
      await onSaveEntries(payload);
      setPasteText('');
      setTickedCodes([]);
      setRemovedFromPreview([]);
      setSearchQuery('');
      setGroupOverrides({});
      setManualEdits({});
      onClose();
    } catch (err: any) {
      setSaveError(err?.message || 'Không thể lưu danh sách sinh viên.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleRemoveSaved = async (id?: string) => {
    if (!id) return;
    setDeletingId(id);
    try {
      await onDeleteEntry(id);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-[1px] p-3 sm:p-5">
      <div className="bg-surface border border-border-hairline rounded-[var(--radius-xl)] shadow-2xl max-w-5xl w-full max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-border-hairline flex items-start justify-between gap-3 bg-gradient-to-r from-indigo-50/60 via-white to-slate-50/60">
          <div className="flex items-start gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-[10px] bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0 mt-0.5">
              <ClipboardPaste className="w-4.5 h-4.5" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-[15px] font-bold text-ink-primary">
                  Nhập / Paste danh sách sinh viên — {getMonthLabel(period.month, period.year)}
                </h3>
                {lockedGroup !== 'AUTO' && (
                  <span
                    className="px-2 py-0.5 rounded-full text-[11px] font-bold border"
                    style={{
                      backgroundColor: FE_GROUP_MAP[lockedGroup].softBg,
                      color: FE_GROUP_MAP[lockedGroup].textColor,
                      borderColor: FE_GROUP_MAP[lockedGroup].borderColor,
                    }}
                  >
                    {lockedGroup}
                  </span>
                )}
              </div>
              <p className="text-xs text-ink-muted mt-0.5 truncate">
                {catDef?.label} · Paste MSSV VN từ Excel để tự động tra cứu Full name, ID AU, Intake course, Status &amp; Major.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-[var(--radius-sm)] text-ink-muted hover:text-ink-primary hover:bg-slate-100 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Category + Group selector */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <label className="md:col-span-7 block space-y-1">
              <span className="text-xs font-semibold text-ink-secondary">Hạng mục biến động</span>
              <select
                value={categoryKey}
                onChange={(e) => {
                  setCategoryKey(e.target.value);
                  setGroupOverrides({});
                }}
                className="w-full h-9 px-3 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs font-medium text-ink-primary focus:outline-none focus:border-indigo-500"
              >
                {FE_REPORT_CATEGORIES.map((c) => (
                  <option key={c.key} value={c.key}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>

            <div className="md:col-span-5 space-y-1">
              <span className="text-xs font-semibold text-ink-secondary">Chế độ phân khối (GC / BUS / MCMN / CS)</span>
              <div className="flex items-center p-0.5 rounded-[var(--radius-md)] bg-slate-100 border border-slate-200/80 h-9">
                <button
                  type="button"
                  onClick={() => {
                    setLockedGroup('AUTO');
                    setGroupOverrides({});
                  }}
                  className={`flex-1 h-full rounded-[var(--radius-sm)] text-[11px] font-medium transition-all inline-flex items-center justify-center gap-1 ${
                    lockedGroup === 'AUTO'
                      ? 'bg-white text-indigo-700 shadow-2xs font-semibold'
                      : 'text-ink-secondary hover:text-ink-primary'
                  }`}
                >
                  <Sparkles className="w-3 h-3" />
                  Tự động
                </button>
                {FE_PROGRAM_GROUPS.map((g) => (
                  <button
                    key={g.key}
                    type="button"
                    onClick={() => {
                      setLockedGroup(g.key);
                      setGroupOverrides({});
                    }}
                    className={`flex-1 h-full rounded-[var(--radius-sm)] text-[11px] font-medium transition-all ${
                      lockedGroup === g.key
                        ? 'bg-white shadow-2xs font-bold'
                        : 'text-ink-secondary hover:text-ink-primary'
                    }`}
                    style={lockedGroup === g.key ? { color: g.textColor } : undefined}
                  >
                    {g.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Mode Switcher: Search & Tick vs Paste MSSV */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center p-0.5 rounded-[var(--radius-md)] bg-slate-100 border border-slate-200/80">
                <button
                  type="button"
                  onClick={() => setInputMode('search')}
                  className={`h-8 px-3 rounded-[var(--radius-sm)] text-xs font-medium transition-all inline-flex items-center gap-1.5 ${
                    inputMode === 'search'
                      ? 'bg-white text-indigo-700 shadow-2xs font-semibold'
                      : 'text-ink-secondary hover:text-ink-primary'
                  }`}
                >
                  <Search className="w-3.5 h-3.5" />
                  <span>Tìm &amp; tick chọn SV</span>
                  {tickedCodes.length > 0 && (
                    <span className="px-1.5 py-0.2 rounded-full bg-indigo-100 text-indigo-700 text-[10.5px] font-mono font-bold">
                      {tickedCodes.length}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setInputMode('paste')}
                  className={`h-8 px-3 rounded-[var(--radius-sm)] text-xs font-medium transition-all inline-flex items-center gap-1.5 ${
                    inputMode === 'paste'
                      ? 'bg-white text-indigo-700 shadow-2xs font-semibold'
                      : 'text-ink-secondary hover:text-ink-primary'
                  }`}
                >
                  <ClipboardPaste className="w-3.5 h-3.5" />
                  <span>Paste MSSV (Excel)</span>
                  {parsed.uniqueCodes.length > 0 && (
                    <span className="px-1.5 py-0.2 rounded-full bg-indigo-100 text-indigo-700 text-[10.5px] font-mono font-bold">
                      {parsed.uniqueCodes.length}
                    </span>
                  )}
                </button>
              </div>

              {mismatchedCount > 0 && (
                <button
                  type="button"
                  onClick={handleApplyAutoGroups}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 border border-amber-300 text-amber-800 text-[11px] font-semibold hover:bg-amber-100"
                >
                  <Sparkles className="w-3 h-3" />
                  Có {mismatchedCount} SV khác khối gợi ý · Tự động phân đúng
                </button>
              )}
            </div>

            {inputMode === 'search' ? (
              <div className="space-y-2.5 p-3.5 rounded-[var(--radius-lg)] border border-indigo-100 bg-indigo-50/25">
                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Gõ tên không dấu/có dấu, MSSV VN, ID AU, ngành, intake..."
                      className="w-full h-9 pl-9 pr-8 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs text-ink-primary placeholder:text-ink-muted focus:outline-none focus:border-indigo-500"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink-primary"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {([
                      ['all', 'Tất cả'],
                      ['smart_cat', 'Khớp hạng mục'],
                      ['unsaved', 'Chưa lưu'],
                    ] as Array<[typeof searchFilter, string]>).map(([val, lbl]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setSearchFilter(val)}
                        className={`h-8 px-2.5 rounded-full text-[11px] border transition-colors whitespace-nowrap ${
                          searchFilter === val
                            ? 'bg-indigo-700 border-indigo-700 text-white font-semibold'
                            : 'bg-white border-slate-200 text-ink-secondary hover:bg-indigo-50'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Status & Program Group dropdown filters */}
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={selectedStatus}
                    onChange={(e) => setSelectedStatus(e.target.value)}
                    aria-label="Lọc theo Status"
                    className="h-8.5 px-2.5 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs text-ink-primary focus:outline-none focus:border-indigo-500 min-w-[180px]"
                  >
                    <option value="ALL">Tất cả Status ({searchableStudents.length})</option>
                    {statusOptions.map(({ status, count }) => (
                      <option key={status} value={status}>
                        {status} ({count})
                      </option>
                    ))}
                  </select>

                  <select
                    value={selectedGroupFilter}
                    onChange={(e) =>
                      setSelectedGroupFilter(e.target.value as FeProgramGroup | 'ALL')
                    }
                    aria-label="Lọc theo ngành khối"
                    className="h-8.5 px-2.5 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs text-ink-primary focus:outline-none focus:border-indigo-500 min-w-[155px]"
                  >
                    <option value="ALL">Tất cả khối (GC / BUS / MCMN / CS)</option>
                    {groupOptions.map((g) => (
                      <option key={g.key} value={g.key}>
                        {g.label} ({g.count})
                      </option>
                    ))}
                  </select>

                  {(selectedStatus !== 'ALL' || selectedGroupFilter !== 'ALL') && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedStatus('ALL');
                        setSelectedGroupFilter('ALL');
                      }}
                      className="h-8 px-2 text-[11px] font-medium text-rose-600 hover:underline whitespace-nowrap"
                    >
                      Xóa lọc
                    </button>
                  )}
                </div>

                {/* Selected chips */}
                {tickedCodes.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[10.5px] text-ink-muted font-medium">Đã tick ({tickedCodes.length}):</span>
                    {tickedCodes.slice(0, 14).map((code) => {
                      const s = studentMap.get(code);
                      return (
                        <span
                          key={code}
                          className="inline-flex items-center gap-1 pl-2 pr-1 py-0.5 rounded-full bg-indigo-100/90 text-indigo-800 text-[10.5px] font-medium"
                        >
                          <span className="font-mono font-bold">{code}</span>
                          {s?.full_name && (
                            <span className="max-w-[110px] truncate opacity-85">{s.full_name}</span>
                          )}
                          <button
                            type="button"
                            onClick={() => setTickedCodes((p) => p.filter((c) => c !== code))}
                            className="p-0.5 rounded-full hover:bg-indigo-200/80"
                          >
                            <X className="w-2.5 h-2.5" />
                          </button>
                        </span>
                      );
                    })}
                    {tickedCodes.length > 14 && (
                      <span className="text-[10.5px] text-indigo-700 font-semibold">
                        +{tickedCodes.length - 14} SV khác
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => setTickedCodes([])}
                      className="text-[10.5px] text-rose-600 hover:underline font-medium ml-1"
                    >
                      Bỏ tick tất cả
                    </button>
                  </div>
                )}

                {/* Results list */}
                <div className="bg-white border border-border-hairline rounded-[var(--radius-md)] overflow-hidden">
                  <div className="px-3 py-1.5 bg-slate-50 border-b border-slate-100 flex items-center justify-between gap-2 text-[11px] text-ink-muted">
                    <span>
                      Hiển thị <strong className="font-mono text-ink-primary">{visibleSearchResults.length}</strong> /{' '}
                      <strong className="font-mono">{searchResults.length}</strong> sinh viên
                      {searchResults.length > 80 && ' (gõ thêm để thu hẹp)'}
                    </span>
                    {visibleSearchResults.some((i) => !savedCodeSetInScope.has(i.code)) && (
                      <button
                        type="button"
                        onClick={() => {
                          const toAdd = visibleSearchResults
                            .filter((i) => !savedCodeSetInScope.has(i.code))
                            .map((i) => i.code);
                          const allChecked = toAdd.every((c) => tickedSet.has(c));
                          setTickedCodes((prev) =>
                            allChecked
                              ? prev.filter((c) => !toAdd.includes(c))
                              : Array.from(new Set([...prev, ...toAdd]))
                          );
                          setRemovedFromPreview((prev) => prev.filter((c) => !toAdd.includes(c)));
                        }}
                        className="text-indigo-700 font-semibold hover:underline"
                      >
                        {visibleSearchResults
                          .filter((i) => !savedCodeSetInScope.has(i.code))
                          .every((i) => tickedSet.has(i.code))
                          ? 'Bỏ chọn trang này'
                          : 'Tick tất cả đang hiện'}
                      </button>
                    )}
                  </div>
                  <div className="max-h-[210px] overflow-y-auto divide-y divide-slate-100">
                    {visibleSearchResults.length === 0 ? (
                      <div className="py-6 text-center text-xs text-ink-muted">
                        Không tìm thấy sinh viên phù hợp.
                      </div>
                    ) : (
                      visibleSearchResults.map((item) => {
                        const alreadySaved = savedCodeSetInScope.has(item.code);
                        const isChecked = alreadySaved || tickedSet.has(item.code);
                        const otherCats = otherCatsMap.get(item.code) ?? [];
                        const grpMeta = FE_GROUP_MAP[item.autoGroup];
                        const isSmartMatch = matchesCategorySmartHint(item.student, categoryKey);
                        return (
                          <label
                            key={item.code}
                            className={`flex items-center gap-2.5 px-3 py-2 text-[11.5px] transition-colors ${
                              alreadySaved
                                ? 'bg-slate-50/70 opacity-60 cursor-not-allowed'
                                : isChecked
                                ? 'bg-indigo-50/60 cursor-pointer'
                                : 'hover:bg-slate-50 cursor-pointer'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={isChecked}
                              disabled={alreadySaved}
                              onChange={() => {
                                setRemovedFromPreview((p) => p.filter((c) => c !== item.code));
                                setTickedCodes((prev) =>
                                  prev.includes(item.code)
                                    ? prev.filter((c) => c !== item.code)
                                    : [...prev, item.code]
                                );
                              }}
                              className="w-3.5 h-3.5 rounded accent-indigo-700 shrink-0"
                            />
                            <span className="font-mono font-bold text-ink-primary w-[78px] shrink-0">
                              {item.code}
                            </span>
                            <span className="font-medium text-ink-primary min-w-[140px] truncate flex-1">
                              {item.student.full_name || '—'}
                            </span>
                            <span className="font-mono text-[10.5px] text-ink-muted hidden sm:inline w-[76px] shrink-0">
                              {item.student.student_code_au || '—'}
                            </span>
                            <span className="font-mono text-[10.5px] text-ink-secondary hidden md:inline w-[54px] shrink-0">
                              {item.intakeFmt || '—'}
                            </span>
                            <span className="text-[10.5px] text-ink-secondary hidden lg:inline max-w-[130px] truncate">
                              {item.student.status || '—'}
                            </span>
                            <span
                              className="px-1.5 py-0.5 rounded-full text-[10px] font-bold shrink-0"
                              style={{ backgroundColor: grpMeta.softBg, color: grpMeta.textColor }}
                            >
                              {item.autoGroup}
                            </span>
                            {alreadySaved ? (
                              <span className="text-[10px] font-medium text-slate-500 shrink-0">Đã lưu</span>
                            ) : otherCats.length > 0 ? (
                              <span
                                className="text-[10px] font-semibold text-amber-700 shrink-0"
                                title={`Đã có ở: ${otherCats.join(', ')}`}
                              >
                                Mục khác
                              </span>
                            ) : isSmartMatch && searchFilter === 'all' ? (
                              <span className="text-[10px] font-semibold text-emerald-700 shrink-0">Khớp</span>
                            ) : null}
                          </label>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-ink-secondary">
                    Paste danh sách Std.id vn (mỗi dòng 1 mã, hoặc copy thẳng cột từ Excel)
                  </label>
                  {pasteText && (
                    <button
                      type="button"
                      onClick={() => {
                        setPasteText('');
                        setRemovedFromPreview([]);
                        setGroupOverrides({});
                        setManualEdits({});
                      }}
                      className="text-[11px] text-rose-600 hover:underline font-medium"
                    >
                      Xóa ô nhập
                    </button>
                  )}
                </div>
                <textarea
                  value={pasteText}
                  onChange={(e) => {
                    setPasteText(e.target.value);
                    setRemovedFromPreview([]);
                  }}
                  rows={4}
                  placeholder={'Ví dụ:\nSWD00003\nSWD00006\nSWD00008, SWD00009'}
                  className="w-full p-3 rounded-[var(--radius-md)] border border-border-hairline bg-slate-50/70 focus:bg-white focus:border-indigo-500 focus:outline-none text-xs font-mono text-ink-primary placeholder:text-ink-muted"
                />
                {parsed.uniqueCodes.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-ink-secondary">
                    <span>
                      Nhận diện: <strong className="font-mono text-indigo-700">{parsed.uniqueCodes.length}</strong> MSSV duy nhất
                    </span>
                    {parsed.duplicateCount > 0 && (
                      <span className="text-amber-700">· Đã lọc bỏ {parsed.duplicateCount} mã trùng trong đoạn paste</span>
                    )}
                    <span className="text-emerald-700">
                      · Tìm thấy trong Core DB:{' '}
                      <strong className="font-mono">{previewRows.filter((r) => r.matched).length}</strong>/{previewRows.length}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Live Preview Table */}
          {previewRows.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-bold text-ink-primary uppercase tracking-wider">
                  Xem trước thông tin sinh viên ({newRowsToSave.length} dòng mới sẽ lưu)
                </h4>
              </div>
              <div className="overflow-x-auto border border-border-hairline rounded-[var(--radius-lg)]">
                <table className="w-full text-[11.5px] border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-border-hairline text-ink-secondary">
                      <th className="px-2.5 py-2 text-left font-semibold">Std.id vn</th>
                      <th className="px-2.5 py-2 text-left font-semibold">Full name</th>
                      <th className="px-2.5 py-2 text-left font-semibold">Std.id au</th>
                      <th className="px-2.5 py-2 text-left font-semibold">Intake course</th>
                      <th className="px-2.5 py-2 text-left font-semibold">Status</th>
                      <th className="px-2.5 py-2 text-left font-semibold">Major</th>
                      <th className="px-2.5 py-2 text-left font-semibold">Khối</th>
                      <th className="px-2.5 py-2 text-left font-semibold">Ghi chú</th>
                      <th className="px-2.5 py-2 text-left font-semibold">Kiểm tra</th>
                      <th className="px-2 py-2 text-right font-semibold">Bỏ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {previewRows.map((row) => {
                      const grpMeta = FE_GROUP_MAP[row.program_group];
                      return (
                        <tr
                          key={row.student_code}
                          className={
                            row.alreadyInTarget
                              ? 'bg-slate-50/80 opacity-60'
                              : !row.matched
                              ? 'bg-amber-50/50'
                              : 'hover:bg-indigo-50/20'
                          }
                        >
                          <td className="px-2.5 py-2 font-mono font-semibold text-ink-primary whitespace-nowrap">
                            {row.student_code}
                          </td>
                          <td className="px-2.5 py-2 min-w-[155px]">
                            {row.matched ? (
                              <span className="font-medium text-ink-primary">{row.full_name}</span>
                            ) : (
                              <input
                                type="text"
                                value={row.full_name}
                                placeholder="Nhập họ tên..."
                                onChange={(e) =>
                                  setManualEdits((p) => ({
                                    ...p,
                                    [row.student_code]: {
                                      ...p[row.student_code],
                                      full_name: e.target.value,
                                    },
                                  }))
                                }
                                className="w-full h-7 px-2 rounded border border-amber-300 bg-white text-[11px]"
                              />
                            )}
                          </td>
                          <td className="px-2.5 py-2 font-mono text-ink-secondary whitespace-nowrap">
                            {row.student_code_au || '—'}
                          </td>
                          <td className="px-2.5 py-2 font-mono text-ink-secondary whitespace-nowrap">
                            {row.intake_course || '—'}
                          </td>
                          <td className="px-2.5 py-2 text-ink-secondary whitespace-nowrap">
                            {row.status || '—'}
                          </td>
                          <td className="px-2.5 py-2 min-w-[130px]">
                            {row.matched ? (
                              <span className="text-ink-secondary">{row.major || '—'}</span>
                            ) : (
                              <input
                                type="text"
                                value={row.major}
                                placeholder="Nhập ngành..."
                                onChange={(e) =>
                                  setManualEdits((p) => ({
                                    ...p,
                                    [row.student_code]: {
                                      ...p[row.student_code],
                                      major: e.target.value,
                                    },
                                  }))
                                }
                                className="w-full h-7 px-2 rounded border border-amber-300 bg-white text-[11px]"
                              />
                            )}
                          </td>
                          <td className="px-2.5 py-2 whitespace-nowrap">
                            <select
                              value={row.program_group}
                              disabled={row.alreadyInTarget}
                              onChange={(e) =>
                                setGroupOverrides((p) => ({
                                  ...p,
                                  [row.student_code]: e.target.value as FeProgramGroup,
                                }))
                              }
                              title={`Gợi ý thông minh: ${row.suggested_group} (${row.suggest_reason})`}
                              className="h-7 px-1.5 rounded border text-[11px] font-bold"
                              style={{
                                backgroundColor: grpMeta.softBg,
                                color: grpMeta.textColor,
                                borderColor: grpMeta.borderColor,
                              }}
                            >
                              {FE_PROGRAM_GROUPS.map((g) => (
                                <option key={g.key} value={g.key}>
                                  {g.label}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-2.5 py-2 min-w-[110px]">
                            <input
                              type="text"
                              disabled={row.alreadyInTarget}
                              value={row.notes}
                              placeholder="Tùy chọn..."
                              onChange={(e) =>
                                setManualEdits((p) => ({
                                  ...p,
                                  [row.student_code]: {
                                    ...p[row.student_code],
                                    notes: e.target.value,
                                  },
                                }))
                              }
                              className="w-full h-7 px-2 rounded border border-border-hairline bg-white text-[11px]"
                            />
                          </td>
                          <td className="px-2.5 py-2 whitespace-nowrap">
                            {row.alreadyInTarget ? (
                              <span className="text-[10.5px] font-medium text-slate-500">
                                Đã có (bỏ qua)
                              </span>
                            ) : !row.matched ? (
                              <span className="text-[10.5px] font-semibold text-amber-700">
                                Chưa có Core DB
                              </span>
                            ) : row.otherCategoriesInPeriod.length > 0 ? (
                              <span
                                className="text-[10.5px] font-semibold text-amber-700"
                                title={`Đã có ở: ${row.otherCategoriesInPeriod.join(', ')}`}
                              >
                                Trùng mục khác
                              </span>
                            ) : row.program_group !== row.suggested_group ? (
                              <span
                                className="text-[10.5px] font-medium text-indigo-700"
                                title={row.suggest_reason}
                              >
                                Gợi ý: {row.suggested_group}
                              </span>
                            ) : (
                              <span className="text-[10.5px] font-semibold text-emerald-700">
                                Hợp lệ
                              </span>
                            )}
                          </td>
                          <td className="px-2 py-2 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                setTickedCodes((p) => p.filter((c) => c !== row.student_code));
                                setRemovedFromPreview((p) =>
                                  p.includes(row.student_code) ? p : [...p, row.student_code]
                                );
                              }}
                              className="p-1 text-slate-400 hover:text-rose-600 rounded hover:bg-rose-50"
                              title="Bỏ dòng này khỏi danh sách lưu"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Already saved students in this cell */}
          <div className="space-y-2 pt-2 border-t border-slate-100">
            <h4 className="text-xs font-bold text-ink-secondary">
              Đã lưu trong {catDef?.shortLabel}
              {lockedGroup !== 'AUTO' ? ` · ${lockedGroup}` : ''} ({currentSavedInCell.length} SV)
            </h4>
            {currentSavedInCell.length === 0 ? (
              <p className="text-xs text-ink-muted py-3 px-3 rounded-[var(--radius-md)] bg-slate-50 border border-dashed border-slate-200">
                Chưa có sinh viên nào được lưu trong mục này của tháng {String(period.month).padStart(2, '0')}/{period.year}.
              </p>
            ) : (
              <div className="overflow-x-auto border border-border-hairline rounded-[var(--radius-lg)] max-h-[240px]">
                <table className="w-full text-[11.5px] border-collapse">
                  <thead className="sticky top-0 bg-slate-50 z-10">
                    <tr className="border-b border-border-hairline text-ink-secondary">
                      <th className="px-2.5 py-2 text-left font-semibold">Std.id vn</th>
                      <th className="px-2.5 py-2 text-left font-semibold">Full name</th>
                      <th className="px-2.5 py-2 text-left font-semibold">Std.id au</th>
                      <th className="px-2.5 py-2 text-left font-semibold">Intake course</th>
                      <th className="px-2.5 py-2 text-left font-semibold">Status</th>
                      <th className="px-2.5 py-2 text-left font-semibold">Major</th>
                      {lockedGroup === 'AUTO' && (
                        <th className="px-2.5 py-2 text-left font-semibold">Khối</th>
                      )}
                      <th className="px-2.5 py-2 text-right font-semibold">Xóa</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {currentSavedInCell.map((e) => (
                      <tr key={e.id || `${e.program_group}-${e.student_code}`} className="hover:bg-slate-50/70">
                        <td className="px-2.5 py-1.5 font-mono font-semibold text-ink-primary whitespace-nowrap">
                          {e.student_code}
                        </td>
                        <td className="px-2.5 py-1.5 text-ink-primary whitespace-nowrap">{e.full_name}</td>
                        <td className="px-2.5 py-1.5 font-mono text-ink-secondary whitespace-nowrap">{e.student_code_au || '—'}</td>
                        <td className="px-2.5 py-1.5 font-mono text-ink-secondary whitespace-nowrap">{e.intake_course || '—'}</td>
                        <td className="px-2.5 py-1.5 text-ink-secondary whitespace-nowrap">{e.status || '—'}</td>
                        <td className="px-2.5 py-1.5 text-ink-secondary whitespace-nowrap">{e.major || '—'}</td>
                        {lockedGroup === 'AUTO' && (
                          <td className="px-2.5 py-1.5 whitespace-nowrap">
                            <span
                              className="px-2 py-0.5 rounded-full text-[10.5px] font-bold"
                              style={{
                                backgroundColor: FE_GROUP_MAP[e.program_group].softBg,
                                color: FE_GROUP_MAP[e.program_group].textColor,
                              }}
                            >
                              {e.program_group}
                            </span>
                          </td>
                        )}
                        <td className="px-2.5 py-1.5 text-right">
                          <button
                            type="button"
                            disabled={deletingId === e.id}
                            onClick={() => handleRemoveSaved(e.id)}
                            className="p-1 text-slate-400 hover:text-rose-600 rounded hover:bg-rose-50 disabled:opacity-40"
                            title="Xóa khỏi mục này"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {saveError && (
            <div className="px-3.5 py-2.5 rounded-[var(--radius-md)] border border-rose-200 bg-rose-50 text-rose-700 text-xs">
              {saveError}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-border-hairline bg-slate-50/70 flex items-center justify-between gap-3">
          <span className="text-xs text-ink-muted">
            {newRowsToSave.length > 0
              ? `Sẵn sàng lưu ${newRowsToSave.length} sinh viên mới vào báo cáo.`
              : 'Paste thêm MSSV VN ở trên để tự động tra cứu và lưu.'}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-3.5 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs font-medium text-ink-secondary hover:bg-slate-50"
            >
              Đóng
            </button>
            <button
              type="button"
              disabled={isSaving || newRowsToSave.length === 0}
              onClick={handleSave}
              className="h-9 px-4 rounded-[var(--radius-md)] bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{isSaving ? 'Đang lưu...' : `Lưu ${newRowsToSave.length} SV`}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ============================================================
   5. Copy Entries From Immediately Preceding Month Modal
   ============================================================ */
interface CopyFromPreviousModalProps {
  isOpen: boolean;
  sourcePeriod: FeReportPeriod | null;
  targetPeriod: FeReportPeriod | null;
  sourceEntries: FeReportEntry[];
  targetEntries: FeReportEntry[];
  students: Student[];
  onClose: () => void;
  onConfirmCopy: (entries: FeReportEntry[]) => Promise<void>;
}

export const CopyFromPreviousModal: React.FC<CopyFromPreviousModalProps> = ({
  isOpen,
  sourcePeriod,
  targetPeriod,
  sourceEntries,
  targetEntries,
  students,
  onClose,
  onConfirmCopy,
}) => {
  const [selectedCats, setSelectedCats] = useState<string[]>([]);
  const [refreshFromCore, setRefreshFromCore] = useState<boolean>(true);
  const [isCopying, setIsCopying] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const targetKeySet = useMemo(() => {
    const set = new Set<string>();
    for (const e of targetEntries) {
      set.add(`${e.category_key}::${e.program_group}::${e.student_code}`);
    }
    return set;
  }, [targetEntries]);

  const studentMap = useMemo(() => {
    const map = new Map<string, Student>();
    for (const s of students) {
      const code = String(s.student_code || '').trim().toUpperCase();
      if (code && !map.has(code)) map.set(code, s);
    }
    return map;
  }, [students]);

  const categorySummaries = useMemo(() => {
    const byCat = new Map<
      string,
      {
        total: number;
        newCount: number;
        dupCount: number;
        groups: Record<FeProgramGroup, number>;
        entries: FeReportEntry[];
      }
    >();

    for (const e of sourceEntries) {
      let bucket = byCat.get(e.category_key);
      if (!bucket) {
        bucket = {
          total: 0,
          newCount: 0,
          dupCount: 0,
          groups: { GC: 0, BUS: 0, MCMN: 0, CS: 0 },
          entries: [],
        };
        byCat.set(e.category_key, bucket);
      }
      bucket.total += 1;
      bucket.groups[e.program_group] = (bucket.groups[e.program_group] ?? 0) + 1;
      bucket.entries.push(e);
      if (targetKeySet.has(`${e.category_key}::${e.program_group}::${e.student_code}`)) {
        bucket.dupCount += 1;
      } else {
        bucket.newCount += 1;
      }
    }

    return FE_REPORT_CATEGORIES.map((cat) => {
      const data = byCat.get(cat.key);
      if (!data || data.total === 0) return null;
      return { cat, ...data };
    }).filter((x): x is NonNullable<typeof x> => x !== null);
  }, [sourceEntries, targetKeySet]);

  useEffect(() => {
    if (isOpen) {
      // Pre-select all categories that have at least 1 new student to copy
      setSelectedCats(
        categorySummaries.filter((c) => c.newCount > 0).map((c) => c.cat.key)
      );
      setRefreshFromCore(true);
      setError(null);
    }
  }, [isOpen, sourcePeriod?.id, targetPeriod?.id, categorySummaries]);

  if (!isOpen || !sourcePeriod || !targetPeriod) return null;

  const selectedSet = new Set(selectedCats);
  const rowsToCopy = categorySummaries
    .filter((c) => selectedSet.has(c.cat.key))
    .flatMap((c) =>
      c.entries.filter(
        (e) => !targetKeySet.has(`${e.category_key}::${e.program_group}::${e.student_code}`)
      )
    );
  const skippedDupCount = categorySummaries
    .filter((c) => selectedSet.has(c.cat.key))
    .reduce((sum, c) => sum + c.dupCount, 0);

  const toggleCat = (catKey: string) => {
    setSelectedCats((prev) =>
      prev.includes(catKey) ? prev.filter((k) => k !== catKey) : [...prev, catKey]
    );
  };

  const handleConfirm = async () => {
    if (rowsToCopy.length === 0) return;
    setIsCopying(true);
    setError(null);
    try {
      const payload: FeReportEntry[] = rowsToCopy.map((e) => {
        const stu = refreshFromCore ? studentMap.get(e.student_code) : undefined;
        return {
          period_id: targetPeriod.id,
          category_key: e.category_key,
          program_group: e.program_group,
          student_code: e.student_code,
          full_name: stu?.full_name?.trim() || e.full_name,
          student_code_au: stu?.student_code_au?.trim() || e.student_code_au,
          intake_course: (stu && formatStudentIntakeMmmYy(stu.intake_course)) || e.intake_course,
          status: stu?.status?.trim() || e.status,
          major: stu?.major_intake?.trim() || e.major,
          notes: e.notes || undefined,
        };
      });
      await onConfirmCopy(payload);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Không thể sao chép số liệu từ tháng trước.');
    } finally {
      setIsCopying(false);
    }
  };

  const srcShort = `${String(sourcePeriod.month).padStart(2, '0')}/${sourcePeriod.year}`;
  const tgtShort = `${String(targetPeriod.month).padStart(2, '0')}/${targetPeriod.year}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-[1px] p-4">
      <div className="bg-surface border border-border-hairline rounded-[var(--radius-xl)] shadow-2xl max-w-2xl w-full max-h-[88vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-border-hairline flex items-start justify-between gap-3 bg-gradient-to-r from-indigo-50/60 via-white to-slate-50/60">
          <div className="flex items-start gap-2.5">
            <span className="w-9 h-9 rounded-[10px] bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0 mt-0.5">
              <Copy className="w-4.5 h-4.5" />
            </span>
            <div>
              <h3 className="text-[15px] font-bold text-ink-primary">
                Copy số liệu từ {getMonthLabel(sourcePeriod.month, sourcePeriod.year)} → {tgtShort}
              </h3>
              <p className="text-xs text-ink-muted mt-0.5">
                Chọn các hạng mục muốn kế thừa sang tháng mới. Sinh viên đã tồn tại trong {tgtShort} sẽ tự động được bỏ qua.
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

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {categorySummaries.length === 0 ? (
            <div className="py-10 text-center text-xs text-ink-muted border border-dashed border-slate-200 rounded-[var(--radius-lg)] bg-slate-50/60">
              {getMonthLabel(sourcePeriod.month, sourcePeriod.year)} chưa có sinh viên nào để sao chép.
            </div>
          ) : (
            <>
              {/* Quick select toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSelectedCats(categorySummaries.map((c) => c.cat.key))}
                    className="h-7.5 px-2.5 rounded-[var(--radius-sm)] border border-slate-200 bg-white hover:bg-indigo-50 text-[11px] font-medium text-ink-secondary hover:text-indigo-700"
                  >
                    Chọn tất cả
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedCats(
                        categorySummaries
                          .filter((c) => c.cat.section === 'academic')
                          .map((c) => c.cat.key)
                      )
                    }
                    className="h-7.5 px-2.5 rounded-[var(--radius-sm)] border border-amber-200 bg-amber-50/70 hover:bg-amber-100/70 text-[11px] font-medium text-amber-800"
                  >
                    Chỉ nhóm học vụ
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedCats([])}
                    className="h-7.5 px-2.5 rounded-[var(--radius-sm)] border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-medium text-ink-muted"
                  >
                    Bỏ chọn
                  </button>
                </div>
                <span className="text-[11px] text-ink-muted font-mono tabular-nums">
                  Nguồn ({srcShort}): {sourceEntries.length} lượt
                </span>
              </div>

              {/* Category checklist grouped by section */}
              <div className="border border-border-hairline rounded-[var(--radius-lg)] overflow-hidden divide-y divide-slate-100">
                {FE_FLOW_SECTIONS.map((sec) => {
                  const items = categorySummaries.filter((c) => c.cat.section === sec.key);
                  if (items.length === 0) return null;
                  return (
                    <div key={sec.key}>
                      <div
                        className="px-3.5 py-1.5 text-[11px] font-bold uppercase tracking-wider border-b"
                        style={{
                          backgroundColor: sec.softBg,
                          borderColor: sec.borderColor,
                          color: sec.textColor,
                        }}
                      >
                        {sec.label}
                      </div>
                      <div className="divide-y divide-slate-100">
                        {items.map((item) => {
                          const checked = selectedSet.has(item.cat.key);
                          return (
                            <label
                              key={item.cat.key}
                              className={`flex items-center gap-3 px-3.5 py-2.5 cursor-pointer transition-colors ${
                                checked ? 'bg-indigo-50/40' : 'hover:bg-slate-50'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleCat(item.cat.key)}
                                className="w-4 h-4 rounded accent-indigo-700 shrink-0"
                              />
                              <div className="flex-1 min-w-0">
                                <div className="text-xs font-semibold text-ink-primary truncate">
                                  {item.cat.label}
                                </div>
                                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10.5px] font-mono tabular-nums text-ink-muted mt-0.5">
                                  {FE_PROGRAM_GROUPS.map((g) => (
                                    <span key={g.key}>
                                      <strong style={{ color: g.textColor }}>{g.label}:</strong>{' '}
                                      {item.groups[g.key]}
                                    </span>
                                  ))}
                                </div>
                              </div>
                              <div className="text-right shrink-0 font-mono tabular-nums">
                                <div className="text-xs font-bold text-ink-primary">
                                  +{item.newCount} mới
                                </div>
                                {item.dupCount > 0 && (
                                  <div className="text-[10px] text-slate-500">
                                    bỏ qua {item.dupCount} trùng
                                  </div>
                                )}
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Core DB refresh toggle */}
              <label className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-[var(--radius-md)] border border-slate-200/80 bg-slate-50/60 cursor-pointer">
                <input
                  type="checkbox"
                  checked={refreshFromCore}
                  onChange={(e) => setRefreshFromCore(e.target.checked)}
                  className="w-3.5 h-3.5 rounded accent-indigo-700 mt-0.5 shrink-0"
                />
                <span className="text-xs text-ink-secondary">
                  <strong className="text-ink-primary">Tự động cập nhật thông tin mới nhất từ Core DB</strong>{' '}
                  (Full name, ID AU, Intake course, Status, Major) khi sao chép sang {tgtShort}.
                </span>
              </label>
            </>
          )}

          {error && (
            <div className="px-3.5 py-2.5 rounded-[var(--radius-md)] border border-rose-200 bg-rose-50 text-rose-700 text-xs">
              {error}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-border-hairline bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-ink-secondary">
            Sẽ copy <strong className="font-mono text-indigo-700">{rowsToCopy.length}</strong> lượt sinh viên mới
            {skippedDupCount > 0 ? ` (bỏ qua ${skippedDupCount} đã có sẵn)` : ''}.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-3.5 rounded-[var(--radius-md)] border border-border-hairline bg-white text-xs font-medium text-ink-secondary hover:bg-slate-50"
            >
              Hủy
            </button>
            <button
              type="button"
              disabled={isCopying || rowsToCopy.length === 0}
              onClick={handleConfirm}
              className="h-9 px-4 rounded-[var(--radius-md)] bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>{isCopying ? 'Đang sao chép...' : `Copy ${rowsToCopy.length} SV sang ${tgtShort}`}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
