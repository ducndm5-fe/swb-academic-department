import React, { useCallback, useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertCircle,
  Briefcase,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Loader2,
  Mail,
  Phone,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import {
  CorePersonFullRow,
  loadCorePeopleFull,
} from '../../services/coreAcademicService';
import { removeVietnameseAccents } from '../../utils/vietnamese';
import { Button, EmptyState, SectionCard, StatusBadge, StatusVariant } from '../ui';
import { matchesTextTokens, parseSmartQueryClauses } from './studentPoolUtils';

type RoleFilter = 'all' | 'lecturer' | 'staff' | 'both';
type SortKey = 'name' | 'local_user' | 'major' | 'rank' | 'rate_desc' | 'contract';

const PAGE_SIZE = 100;

interface LecturerInfoRow extends CorePersonFullRow {
  fullNameClean: string;
  emailClean: string;
  emailAuClean: string;
  emailFptClean: string;
  majorClean: string;
  phoneClean: string;
  titleClean: string;
  academicRankClean: string;
  rateRaw: string;
  rateNumeric: number | null;
  contractClean: string;
  isFallback: boolean;
  searchNorm: string;
}

function parseRateNumeric(raw?: string | null): number | null {
  const clean = String(raw || '').trim();
  if (!clean) return null;
  const digits = clean.replace(/[,.\s₫vndVND]/g, '');
  if (!/^\d+$/.test(digits)) return null;
  const num = Number(digits);
  return Number.isFinite(num) ? num : null;
}

function formatRateDisplay(raw: string, numeric: number | null): string {
  if (!raw) return '—';
  if (numeric !== null && /^[\d,.\s]+$/.test(raw)) {
    return numeric.toLocaleString('en-US');
  }
  return raw;
}

function getContractVariant(contract: string): StatusVariant {
  const norm = removeVietnameseAccents(contract);
  if (!norm) return 'neutral';
  if (norm.includes('full')) return 'completed';
  if (norm.includes('part') || norm.includes('visiting') || norm.includes('thinh giang')) {
    return 'studying';
  }
  return 'warning';
}

export const LecturerInformationView: React.FC = () => {
  const [rawPeople, setRawPeople] = useState<CorePersonFullRow[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Filters & sorting
  const [query, setQuery] = useState<string>('');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('lecturer');
  const [selectedMajor, setSelectedMajor] = useState<string>('');
  const [selectedContract, setSelectedContract] = useState<string>('');
  const [selectedTitle, setSelectedTitle] = useState<string>('');
  const [selectedRank, setSelectedRank] = useState<string>('');
  const [sortBy, setSortBy] = useState<SortKey>('name');
  const [showOnlySelected, setShowOnlySelected] = useState<boolean>(false);

  // Selection, copy & pagination
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [page, setPage] = useState<number>(1);
  const [copiedCellKey, setCopiedCellKey] = useState<string | null>(null);
  const [copiedBulkHint, setCopiedBulkHint] = useState<string | null>(null);

  const fetchPeople = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const { rows } = await loadCorePeopleFull();
      setRawPeople(rows);
    } catch (err: any) {
      setLoadError(
        err?.message || 'Không thể tải danh sách giảng viên từ core_people.'
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchPeople();
  }, [fetchPeople]);

  const allRows = useMemo<LecturerInfoRow[]>(() => {
    return rawPeople.map((p) => {
      const fullNameClean = String(p.full_name || '').trim();
      const emailClean = String(p.email || '').trim();
      const emailAuClean = String(p.email_au || '').trim();
      const emailFptClean = String(p.email_fpt || '').trim();
      const majorClean = String(p.major || '').trim();
      const phoneClean = String(p.phone || '').trim();
      const titleClean = String(p.title || '').trim();
      const academicRankClean = String(p.academic_rank || '').trim();
      const rateRaw = String(p.rate || '').trim();
      const rateNumeric = parseRateNumeric(rateRaw);
      const contractClean = String(p.fulltime_parttime || '').trim();
      const isFallback =
        !fullNameClean ||
        fullNameClean.toLowerCase() === String(p.local_user || '').toLowerCase();

      const searchNorm = removeVietnameseAccents(
        [
          fullNameClean,
          p.local_user,
          emailClean,
          emailAuClean,
          emailFptClean,
          majorClean,
          phoneClean,
          titleClean,
          academicRankClean,
          rateRaw,
          contractClean,
        ].join(' ')
      );

      return {
        ...p,
        fullNameClean,
        emailClean,
        emailAuClean,
        emailFptClean,
        majorClean,
        phoneClean,
        titleClean,
        academicRankClean,
        rateRaw,
        rateNumeric,
        contractClean,
        isFallback,
        searchNorm,
      };
    });
  }, [rawPeople]);

  const roleCounts = useMemo(() => {
    let lecturer = 0;
    let staff = 0;
    let both = 0;
    for (const r of allRows) {
      if (r.is_lecturer) lecturer += 1;
      if (r.is_staff) staff += 1;
      if (r.is_lecturer && r.is_staff) both += 1;
    }
    return { all: allRows.length, lecturer, staff, both };
  }, [allRows]);

  // Build dropdown options with counts from full list
  const buildOptions = useCallback(
    (getter: (row: LecturerInfoRow) => string) => {
      const counts = new Map<string, number>();
      for (const r of allRows) {
        const val = getter(r);
        if (!val) continue;
        counts.set(val, (counts.get(val) || 0) + 1);
      }
      return Array.from(counts.entries())
        .map(([value, count]) => ({ value, count }))
        .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value, 'vi'));
    },
    [allRows]
  );

  const majorOptions = useMemo(() => buildOptions((r) => r.majorClean), [buildOptions]);
  const contractOptions = useMemo(() => buildOptions((r) => r.contractClean), [buildOptions]);
  const titleOptions = useMemo(() => buildOptions((r) => r.titleClean), [buildOptions]);
  const rankOptions = useMemo(() => buildOptions((r) => r.academicRankClean), [buildOptions]);

  const queryClauses = useMemo(() => parseSmartQueryClauses(query), [query]);

  const filteredRows = useMemo(() => {
    const list = allRows.filter((row) => {
      if (roleFilter === 'lecturer' && !row.is_lecturer) return false;
      if (roleFilter === 'staff' && !row.is_staff) return false;
      if (roleFilter === 'both' && !(row.is_lecturer && row.is_staff)) return false;
      if (selectedMajor && row.majorClean !== selectedMajor) return false;
      if (selectedContract && row.contractClean !== selectedContract) return false;
      if (selectedTitle && row.titleClean !== selectedTitle) return false;
      if (selectedRank && row.academicRankClean !== selectedRank) return false;
      if (showOnlySelected && !selectedIds.has(row.id)) return false;
      if (queryClauses.length > 0) {
        return queryClauses.some((clause) => matchesTextTokens(row.searchNorm, clause));
      }
      return true;
    });

    return [...list].sort((a, b) => {
      const aFb = a.isFallback ? 1 : 0;
      const bFb = b.isFallback ? 1 : 0;
      if (aFb !== bFb) return aFb - bFb;

      if (sortBy === 'local_user') {
        return a.local_user.localeCompare(b.local_user, 'en');
      }
      if (sortBy === 'major') {
        const cmp = (a.majorClean || 'zzz').localeCompare(b.majorClean || 'zzz', 'vi');
        return cmp !== 0 ? cmp : a.fullNameClean.localeCompare(b.fullNameClean, 'vi');
      }
      if (sortBy === 'rank') {
        const cmp = (a.academicRankClean || 'zzz').localeCompare(
          b.academicRankClean || 'zzz',
          'vi'
        );
        return cmp !== 0 ? cmp : a.fullNameClean.localeCompare(b.fullNameClean, 'vi');
      }
      if (sortBy === 'contract') {
        const cmp = (a.contractClean || 'zzz').localeCompare(
          b.contractClean || 'zzz',
          'vi'
        );
        return cmp !== 0 ? cmp : a.fullNameClean.localeCompare(b.fullNameClean, 'vi');
      }
      if (sortBy === 'rate_desc') {
        const ra = a.rateNumeric ?? -1;
        const rb = b.rateNumeric ?? -1;
        if (rb !== ra) return rb - ra;
        return a.fullNameClean.localeCompare(b.fullNameClean, 'vi');
      }
      const nameCmp = a.fullNameClean.localeCompare(b.fullNameClean, 'vi');
      return nameCmp !== 0 ? nameCmp : a.local_user.localeCompare(b.local_user, 'en');
    });
  }, [
    allRows,
    roleFilter,
    selectedMajor,
    selectedContract,
    selectedTitle,
    selectedRank,
    showOnlySelected,
    selectedIds,
    queryClauses,
    sortBy,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageStartIndex = (safePage - 1) * PAGE_SIZE;
  const pagedRows = useMemo(
    () => filteredRows.slice(pageStartIndex, pageStartIndex + PAGE_SIZE),
    [filteredRows, pageStartIndex]
  );

  const hasAnyFilter =
    query.trim().length > 0 ||
    roleFilter !== 'lecturer' ||
    Boolean(selectedMajor) ||
    Boolean(selectedContract) ||
    Boolean(selectedTitle) ||
    Boolean(selectedRank) ||
    showOnlySelected;

  const filteredSelectedCount = useMemo(() => {
    let count = 0;
    for (const r of filteredRows) {
      if (selectedIds.has(r.id)) count += 1;
    }
    return count;
  }, [filteredRows, selectedIds]);

  const allFilteredSelected =
    filteredRows.length > 0 && filteredSelectedCount === filteredRows.length;

  const toggleRow = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleToggleAllFiltered = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allFilteredSelected) {
        for (const r of filteredRows) next.delete(r.id);
      } else {
        for (const r of filteredRows) next.add(r.id);
      }
      return next;
    });
  };

  const handleClearFilters = () => {
    setQuery('');
    setRoleFilter('lecturer');
    setSelectedMajor('');
    setSelectedContract('');
    setSelectedTitle('');
    setSelectedRank('');
    setShowOnlySelected(false);
    setPage(1);
  };

  const handleCopyCell = (cellKey: string, value: string) => {
    if (!value) return;
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedCellKey(cellKey);
    window.setTimeout(() => {
      setCopiedCellKey((prev) => (prev === cellKey ? null : prev));
    }, 1400);
  };

  const targetExportRows = useMemo(() => {
    if (selectedIds.size > 0) {
      return filteredRows.filter((r) => selectedIds.has(r.id));
    }
    return filteredRows;
  }, [filteredRows, selectedIds]);

  const handleCopyBulk = (kind: 'local_user' | 'email_fpt' | 'email_au') => {
    const values = targetExportRows
      .map((r) => {
        if (kind === 'local_user') return r.local_user;
        if (kind === 'email_fpt') return r.emailFptClean;
        return r.emailAuClean;
      })
      .filter(Boolean);
    if (values.length === 0) return;
    const text = kind === 'local_user' ? values.join('\n') : values.join('; ');
    navigator.clipboard?.writeText(text).catch(() => {});
    const label =
      kind === 'local_user'
        ? 'local user'
        : kind === 'email_fpt'
        ? 'Email FPT'
        : 'Email Au';
    setCopiedBulkHint(`Đã copy ${values.length} ${label}`);
    window.setTimeout(() => setCopiedBulkHint(null), 2200);
  };

  const handleExportExcel = () => {
    if (targetExportRows.length === 0) return;
    const sheetRows = targetExportRows.map((row, idx) => ({
      '#': idx + 1,
      'Full name': row.fullNameClean,
      'Local user': row.local_user,
      Email: row.emailClean,
      'Email Au': row.emailAuClean,
      'Email FPT': row.emailFptClean,
      Major: row.majorClean,
      Phone: row.phoneClean,
      Title: row.titleClean,
      'Academic Rank': row.academicRankClean,
      Rate: row.rateRaw,
      'Contract (Fulltime/parttime)': row.contractClean,
    }));

    const ws = XLSX.utils.json_to_sheet(sheetRows);
    ws['!cols'] = [
      { wch: 6 },
      { wch: 28 },
      { wch: 16 },
      { wch: 28 },
      { wch: 30 },
      { wch: 26 },
      { wch: 20 },
      { wch: 15 },
      { wch: 16 },
      { wch: 18 },
      { wch: 14 },
      { wch: 22 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Lecturer Information');
    XLSX.writeFile(wb, 'Lecturer_Information.xlsx');
  };

  const renderCopyableText = (
    cellKey: string,
    value: string,
    options?: { mono?: boolean; bold?: boolean; breakAll?: boolean; title?: string }
  ) => {
    if (!value) return <span className="text-ink-muted/60">—</span>;
    return (
      <button
        type="button"
        onClick={() => handleCopyCell(cellKey, value)}
        title={options?.title || `Click để copy`}
        className={`group inline-flex items-center gap-1 hover:text-cyan-700 cursor-pointer text-left ${
          options?.mono ? 'font-mono tabular-nums' : ''
        } ${options?.bold ? 'font-semibold text-ink-primary' : ''} ${
          options?.breakAll ? 'break-all' : 'whitespace-nowrap'
        }`}
      >
        <span>{value}</span>
        {copiedCellKey === cellKey ? (
          <Check className="w-3 h-3 text-status-completed shrink-0" />
        ) : (
          <Copy className="w-3 h-3 opacity-0 group-hover:opacity-70 transition-opacity shrink-0" />
        )}
      </button>
    );
  };

  return (
    <div className="space-y-5">
      {/* Header Card */}
      <SectionCard padding="sm" className="px-4 py-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-[var(--radius-md)] bg-cyan-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <Briefcase className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-medium text-ink-muted">Material support</div>
              <h1 className="text-lg font-extrabold text-ink-primary tracking-tight leading-tight">
                Lecturer information
              </h1>
              <p className="text-xs text-ink-secondary mt-0.5">
                Danh bạ giảng viên &amp; nhân sự đang hoạt động từ bảng{' '}
                <code className="font-mono text-ink-primary">core_people</code> gồm đầy đủ email Au/FPT, chuyên ngành, SĐT, học hàm, rate và loại hợp đồng.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={() => void fetchPeople()}
              disabled={isLoading}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              Làm mới
            </Button>

            <button
              type="button"
              disabled={targetExportRows.length === 0}
              onClick={handleExportExcel}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-[var(--radius-md)] bg-cyan-600 text-white hover:bg-cyan-700 border border-transparent shadow-(--shadow-card) transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Xuất Excel ({targetExportRows.length})
            </button>
          </div>
        </div>
      </SectionCard>

      {/* Error Banner */}
      {loadError && (
        <div className="p-3 bg-status-failed-bg border border-status-failed-border rounded-[var(--radius-md)] text-xs text-status-failed flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <p>{loadError}</p>
        </div>
      )}

      {/* Filter Panel */}
      <SectionCard padding="md" className="space-y-4">
        {/* Row 1: Smart Search + Role Segmented Filter */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
          <div className="lg:col-span-6 space-y-1.5">
            <label
              htmlFor="lec-info-search"
              className="block text-xs font-semibold text-ink-primary"
            >
              Tìm kiếm thông minh (tên, local user, email, SĐT, ngành, title, rank…)
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="lec-info-search"
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="VD: ducndm5, nguyen dang minh duc, @swin.edu.au, CS…"
                className="w-full h-9 rounded-[var(--radius-md)] border border-border-hairline bg-surface pl-8 pr-8 text-sm text-ink-primary placeholder:text-ink-muted/70 focus:outline-none focus:ring-2 focus:ring-cyan-500/35 focus:border-cyan-500"
              />
              {query && (
                <button
                  type="button"
                  aria-label="Xóa từ khóa tìm kiếm"
                  onClick={() => {
                    setQuery('');
                    setPage(1);
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink-primary cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="lg:col-span-6 space-y-1.5">
            <span className="block text-xs font-semibold text-ink-primary">Vai trò</span>
            <div
              role="tablist"
              aria-label="Lọc theo vai trò"
              className="flex flex-wrap p-1 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline gap-0.5"
            >
              {(
                [
                  { id: 'lecturer', label: `Giảng viên (${roleCounts.lecturer})` },
                  { id: 'staff', label: `Nhân sự (${roleCounts.staff})` },
                  { id: 'both', label: `GV & NS (${roleCounts.both})` },
                  { id: 'all', label: `Tất cả (${roleCounts.all})` },
                ] as const
              ).map((tab) => {
                const active = roleFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      setRoleFilter(tab.id);
                      setPage(1);
                    }}
                    className={`flex-1 min-w-fit px-2.5 py-1 rounded-[var(--radius-sm)] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-cyan-600 text-white shadow-xs'
                        : 'text-ink-secondary hover:text-ink-primary hover:bg-surface'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Row 2: Major + Contract + Title + Academic Rank + Sort */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="space-y-1.5">
            <label
              htmlFor="lec-info-major"
              className="block text-xs font-semibold text-ink-primary"
            >
              Major
            </label>
            <select
              id="lec-info-major"
              value={selectedMajor}
              disabled={majorOptions.length === 0}
              onChange={(e) => {
                setSelectedMajor(e.target.value);
                setPage(1);
              }}
              className="w-full h-9 rounded-[var(--radius-md)] border border-border-hairline bg-surface px-2.5 text-sm text-ink-primary focus:outline-none focus:ring-2 focus:ring-cyan-500/35 focus:border-cyan-500 disabled:opacity-60"
            >
              <option value="">Tất cả major</option>
              {majorOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.value} ({opt.count})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="lec-info-contract"
              className="block text-xs font-semibold text-ink-primary"
            >
              Contract
            </label>
            <select
              id="lec-info-contract"
              value={selectedContract}
              disabled={contractOptions.length === 0}
              onChange={(e) => {
                setSelectedContract(e.target.value);
                setPage(1);
              }}
              className="w-full h-9 rounded-[var(--radius-md)] border border-border-hairline bg-surface px-2.5 text-sm text-ink-primary focus:outline-none focus:ring-2 focus:ring-cyan-500/35 focus:border-cyan-500 disabled:opacity-60"
            >
              <option value="">Tất cả hợp đồng</option>
              {contractOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.value} ({opt.count})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="lec-info-title"
              className="block text-xs font-semibold text-ink-primary"
            >
              Title
            </label>
            <select
              id="lec-info-title"
              value={selectedTitle}
              disabled={titleOptions.length === 0}
              onChange={(e) => {
                setSelectedTitle(e.target.value);
                setPage(1);
              }}
              className="w-full h-9 rounded-[var(--radius-md)] border border-border-hairline bg-surface px-2.5 text-sm text-ink-primary focus:outline-none focus:ring-2 focus:ring-cyan-500/35 focus:border-cyan-500 disabled:opacity-60"
            >
              <option value="">Tất cả title</option>
              {titleOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.value} ({opt.count})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="lec-info-rank"
              className="block text-xs font-semibold text-ink-primary"
            >
              Academic Rank
            </label>
            <select
              id="lec-info-rank"
              value={selectedRank}
              disabled={rankOptions.length === 0}
              onChange={(e) => {
                setSelectedRank(e.target.value);
                setPage(1);
              }}
              className="w-full h-9 rounded-[var(--radius-md)] border border-border-hairline bg-surface px-2.5 text-sm text-ink-primary focus:outline-none focus:ring-2 focus:ring-cyan-500/35 focus:border-cyan-500 disabled:opacity-60"
            >
              <option value="">Tất cả rank</option>
              {rankOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.value} ({opt.count})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="lec-info-sort"
              className="block text-xs font-semibold text-ink-primary"
            >
              Sắp xếp
            </label>
            <select
              id="lec-info-sort"
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value as SortKey);
                setPage(1);
              }}
              className="w-full h-9 rounded-[var(--radius-md)] border border-border-hairline bg-surface px-2.5 text-sm text-ink-primary focus:outline-none focus:ring-2 focus:ring-cyan-500/35 focus:border-cyan-500"
            >
              <option value="name">Full name (A→Z)</option>
              <option value="local_user">Local user (A→Z)</option>
              <option value="major">Major</option>
              <option value="rank">Academic Rank</option>
              <option value="contract">Contract</option>
              <option value="rate_desc">Rate (cao → thấp)</option>
            </select>
          </div>
        </div>

        {/* Row 3: Summary & Bulk Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-border-hairline/70">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            <span className="font-semibold text-ink-primary tabular-nums">
              Hiển thị {filteredRows.length} / {allRows.length} người
            </span>
            {filteredRows.some((r) => r.isFallback) && (
              <span className="text-[11px] text-ink-muted">
                <span className="text-amber-600 font-bold">(*)</span> Bản ghi rút gọn/fallback (chưa có họ tên đầy đủ trong <code className="font-mono">core_people</code>, xếp phía dưới)
              </span>
            )}
            {selectedIds.size > 0 && (
              <>
                <span className="text-cyan-700 font-semibold tabular-nums">
                  Đã chọn: {selectedIds.size}
                </span>
                <label className="inline-flex items-center gap-1.5 text-ink-secondary cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={showOnlySelected}
                    onChange={(e) => {
                      setShowOnlySelected(e.target.checked);
                      setPage(1);
                    }}
                    className="w-3.5 h-3.5 rounded accent-cyan-600 cursor-pointer"
                  />
                  Chỉ xem đã chọn
                </label>
              </>
            )}
            {hasAnyFilter && (
              <button
                type="button"
                onClick={handleClearFilters}
                className="text-ink-muted hover:text-ink-primary underline cursor-pointer"
              >
                Xóa bộ lọc
              </button>
            )}
            {copiedBulkHint && (
              <span className="inline-flex items-center gap-1 text-status-completed font-medium">
                <Check className="w-3.5 h-3.5" />
                {copiedBulkHint}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={targetExportRows.length === 0}
              onClick={() => handleCopyBulk('local_user')}
            >
              <Copy className="w-3.5 h-3.5" />
              Copy Local user
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={targetExportRows.filter((r) => Boolean(r.emailFptClean)).length === 0}
              onClick={() => handleCopyBulk('email_fpt')}
            >
              <Mail className="w-3.5 h-3.5" />
              Copy Email FPT
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={targetExportRows.filter((r) => Boolean(r.emailAuClean)).length === 0}
              onClick={() => handleCopyBulk('email_au')}
            >
              <Mail className="w-3.5 h-3.5" />
              Copy Email Au
            </Button>
            {selectedIds.size > 0 && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSelectedIds(new Set());
                  setShowOnlySelected(false);
                }}
              >
                Bỏ chọn ({selectedIds.size})
              </Button>
            )}
          </div>
        </div>
      </SectionCard>

      {/* Main Data Table */}
      <SectionCard padding="none" className="overflow-hidden">
        {isLoading && allRows.length === 0 ? (
          <div className="py-16 flex items-center justify-center gap-2 text-xs text-ink-muted">
            <Loader2 className="w-4 h-4 animate-spin text-cyan-600" />
            Đang tải danh sách giảng viên từ core_people…
          </div>
        ) : filteredRows.length === 0 ? (
          <div className="p-8">
            <EmptyState
              icon={<Briefcase className="w-6 h-6" />}
              title={
                allRows.length === 0
                  ? 'Chưa có dữ liệu giảng viên'
                  : 'Không tìm thấy giảng viên phù hợp'
              }
              description={
                allRows.length === 0
                  ? 'Kiểm tra kết nối Supabase hoặc nhấn Làm mới để tải lại từ core_people.'
                  : 'Thử nới lỏng từ khóa hoặc các bộ lọc major, contract, title, academic rank.'
              }
            />
          </div>
        ) : (
          <>
            <div className="overflow-x-auto max-h-[68vh] overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 z-10 bg-surface-subtle border-b border-border-hairline text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                  <tr>
                    <th className="py-2.5 pl-3 pr-2 w-9">
                      <input
                        type="checkbox"
                        aria-label="Chọn tất cả kết quả lọc"
                        checked={allFilteredSelected}
                        onChange={handleToggleAllFiltered}
                        className="w-3.5 h-3.5 rounded accent-cyan-600 cursor-pointer"
                      />
                    </th>
                    <th className="py-2.5 px-2 w-10 text-center">#</th>
                    <th className="py-2.5 px-3 min-w-[190px]">Full name</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Local user</th>
                    <th className="py-2.5 px-3 min-w-[190px]">Email</th>
                    <th className="py-2.5 px-3 min-w-[200px]">Email Au</th>
                    <th className="py-2.5 px-3 min-w-[190px]">Email FPT</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Major</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Phone</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Title</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Academic Rank</th>
                    <th className="py-2.5 px-3 whitespace-nowrap text-right">Rate</th>
                    <th className="py-2.5 pl-3 pr-4 whitespace-nowrap">
                      Contract (Fulltime/parttime)
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-hairline/60">
                  {pagedRows.map((row, idx) => {
                    const rowNumber = pageStartIndex + idx + 1;
                    const checked = selectedIds.has(row.id);

                    return (
                      <tr
                        key={row.id}
                        className={`transition-colors ${
                          checked
                            ? 'bg-cyan-50/70 hover:bg-cyan-50'
                            : 'hover:bg-surface-subtle/60'
                        }`}
                      >
                        <td className="py-2.5 pl-3 pr-2 align-top">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleRow(row.id)}
                            aria-label={`Chọn ${row.local_user}`}
                            className="w-3.5 h-3.5 rounded accent-cyan-600 cursor-pointer mt-0.5"
                          />
                        </td>

                        <td className="py-2.5 px-2 text-center font-mono tabular-nums text-ink-muted align-top">
                          {rowNumber}
                        </td>

                        <td className="py-2.5 px-3 align-top">
                          <div className="font-semibold text-ink-primary leading-snug">
                            {row.fullNameClean || '—'}
                            {row.isFallback && (
                              <span
                                className="ml-0.5 text-amber-600 font-bold"
                                title="Bản ghi rút gọn / fallback (chưa có họ tên đầy đủ trong core_people)"
                              >
                                (*)
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="py-2.5 px-3 align-top text-ink-primary">
                          {renderCopyableText(`${row.id}:local`, row.local_user, {
                            mono: true,
                            bold: true,
                            title: 'Click để copy Local user',
                          })}
                        </td>

                        <td className="py-2.5 px-3 align-top text-ink-secondary">
                          {renderCopyableText(`${row.id}:email`, row.emailClean, {
                            breakAll: true,
                            title: 'Click để copy Email',
                          })}
                        </td>

                        <td className="py-2.5 px-3 align-top text-ink-secondary">
                          {renderCopyableText(`${row.id}:emailAu`, row.emailAuClean, {
                            breakAll: true,
                            title: 'Click để copy Email Au',
                          })}
                        </td>

                        <td className="py-2.5 px-3 align-top text-ink-secondary">
                          {renderCopyableText(`${row.id}:emailFpt`, row.emailFptClean, {
                            breakAll: true,
                            title: 'Click để copy Email FPT',
                          })}
                        </td>

                        <td className="py-2.5 px-3 align-top text-ink-secondary whitespace-nowrap">
                          {row.majorClean || <span className="text-ink-muted/60">—</span>}
                        </td>

                        <td className="py-2.5 px-3 align-top font-mono tabular-nums text-ink-secondary whitespace-nowrap">
                          {row.phoneClean ? (
                            <div className="group inline-flex items-center gap-1">
                              <a
                                href={`tel:${row.phoneClean.replace(/\s+/g, '')}`}
                                className="inline-flex items-center gap-1 hover:text-cyan-700 hover:underline"
                              >
                                <Phone className="w-3 h-3 text-ink-muted shrink-0" />
                                {row.phoneClean}
                              </a>
                              <button
                                type="button"
                                aria-label="Copy số điện thoại"
                                onClick={() =>
                                  handleCopyCell(`${row.id}:phone`, row.phoneClean)
                                }
                                className="text-ink-muted hover:text-cyan-700 cursor-pointer"
                              >
                                {copiedCellKey === `${row.id}:phone` ? (
                                  <Check className="w-3 h-3 text-status-completed" />
                                ) : (
                                  <Copy className="w-3 h-3 opacity-0 group-hover:opacity-70 transition-opacity" />
                                )}
                              </button>
                            </div>
                          ) : (
                            <span className="text-ink-muted/60">—</span>
                          )}
                        </td>

                        <td className="py-2.5 px-3 align-top text-ink-secondary whitespace-nowrap">
                          {row.titleClean || <span className="text-ink-muted/60">—</span>}
                        </td>

                        <td className="py-2.5 px-3 align-top text-ink-secondary whitespace-nowrap">
                          {row.academicRankClean || (
                            <span className="text-ink-muted/60">—</span>
                          )}
                        </td>

                        <td className="py-2.5 px-3 align-top font-mono tabular-nums text-ink-primary whitespace-nowrap text-right">
                          {formatRateDisplay(row.rateRaw, row.rateNumeric)}
                        </td>

                        <td className="py-2.5 pl-3 pr-4 align-top whitespace-nowrap">
                          {row.contractClean ? (
                            <StatusBadge variant={getContractVariant(row.contractClean)}>
                              {row.contractClean}
                            </StatusBadge>
                          ) : (
                            <span className="text-ink-muted/60">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-t border-border-hairline bg-surface-subtle/50 text-xs text-ink-muted">
              <span className="tabular-nums">
                Dòng {pageStartIndex + 1}–{Math.min(pageStartIndex + PAGE_SIZE, filteredRows.length)}{' '}
                trên tổng {filteredRows.length} bản ghi
              </span>

              {totalPages > 1 && (
                <div className="flex items-center gap-1.5">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    Trước
                  </Button>
                  <span className="px-2 font-mono tabular-nums text-ink-primary font-semibold">
                    {safePage} / {totalPages}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  >
                    Sau
                    <ChevronRight className="w-3.5 h-3.5" />
                  </Button>
                </div>
              )}
            </div>
          </>
        )}
      </SectionCard>
    </div>
  );
};
