import React, { useCallback, useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertCircle,
  Check,
  ChevronLeft,
  ChevronRight,
  Contact,
  Copy,
  Download,
  Loader2,
  Mail,
  Phone,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { Student } from '../../types';
import {
  CoreTermOption,
  loadCoreStudents,
  loadCoreTermEnrollmentsByStudent,
  loadCoreTerms,
} from '../../services/coreAcademicService';
import { removeVietnameseAccents } from '../../utils/vietnamese';
import { Button, EmptyState, SectionCard, StatusBadge } from '../ui';
import { StatusMultiFilterBar } from './SmartStudentFilterPanel';
import {
  buildStatusOptions,
  getStudentStatusVariant,
  matchesTextTokens,
  normalizeStatusKey,
  parseSmartQueryClauses,
} from './studentPoolUtils';

interface StudentInformationViewProps {
  datasetStudents?: Student[];
}

type SortKey = 'name' | 'id_vn' | 'id_au' | 'class_count' | 'intake';

const CLASS_FILTER_ALL = '__ALL__';
const CLASS_FILTER_HAS_CLASS = '__HAS_CLASS__';
const CLASS_FILTER_NO_CLASS = '__NO_CLASS__';
const PAGE_SIZE = 100;

interface StudentInfoRow {
  studentId: string;
  studentIdAu: string;
  fullName: string;
  dobRaw: string;
  dobDisplay: string;
  phone: string;
  personalEmail: string;
  schoolEmail: string;
  login: string;
  intake: string;
  major: string;
  status: string;
  statusKey: string;
  classes: string[];
  searchNorm: string;
}

function formatDobDisplay(raw?: string | null): string {
  const clean = String(raw || '').trim();
  if (!clean) return '';

  // Match ISO YYYY-MM-DD (optionally followed by T...)
  const isoMatch = clean.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    return `${isoMatch[3]}/${isoMatch[2]}/${isoMatch[1]}`;
  }

  // Already DD/MM/YYYY or D/M/YYYY
  const vnMatch = clean.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (vnMatch) {
    const dd = vnMatch[1].padStart(2, '0');
    const mm = vnMatch[2].padStart(2, '0');
    return `${dd}/${mm}/${vnMatch[3]}`;
  }

  return clean;
}

export const StudentInformationView: React.FC<StudentInformationViewProps> = ({
  datasetStudents = [],
}) => {
  // Students source (prefers already-loaded datasetStudents, falls back to core_students)
  const [fallbackStudents, setFallbackStudents] = useState<Student[]>([]);
  const [refreshedStudents, setRefreshedStudents] = useState<Student[] | null>(null);
  const [isLoadingStudents, setIsLoadingStudents] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Terms & current-term class enrollments from std_list
  const [terms, setTerms] = useState<CoreTermOption[]>([]);
  const [isLoadingTerms, setIsLoadingTerms] = useState<boolean>(false);
  const [selectedTermKey, setSelectedTermKey] = useState<string>('');
  const [classesByStudent, setClassesByStudent] = useState<Map<string, string[]>>(new Map());
  const [isLoadingEnrollments, setIsLoadingEnrollments] = useState<boolean>(false);
  const [enrollmentError, setEnrollmentError] = useState<string | null>(null);

  // Filters & sorting
  const [query, setQuery] = useState<string>('');
  const [selectedClass, setSelectedClass] = useState<string>(CLASS_FILTER_ALL);
  const [selectedIntake, setSelectedIntake] = useState<string>('');
  const [selectedMajor, setSelectedMajor] = useState<string>('');
  const [selectedStatuses, setSelectedStatuses] = useState<Set<string>>(new Set());
  const [sortBy, setSortBy] = useState<SortKey>('name');
  const [showOnlySelected, setShowOnlySelected] = useState<boolean>(false);

  // Selection & pagination
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [page, setPage] = useState<number>(1);
  const [copiedCellKey, setCopiedCellKey] = useState<string | null>(null);
  const [copiedBulkHint, setCopiedBulkHint] = useState<string | null>(null);

  // Load students fallback if App dataset isn't loaded yet
  useEffect(() => {
    if (datasetStudents.length > 0 || fallbackStudents.length > 0 || refreshedStudents !== null) {
      return;
    }
    let cancelled = false;
    setIsLoadingStudents(true);
    setLoadError(null);
    void loadCoreStudents()
      .then(({ students }) => {
        if (!cancelled) {
          setFallbackStudents(students);
        }
      })
      .catch((err: any) => {
        if (!cancelled) {
          setLoadError(err?.message || 'Không thể tải danh sách sinh viên từ core_students.');
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoadingStudents(false);
      });
    return () => {
      cancelled = true;
    };
  }, [datasetStudents.length, fallbackStudents.length, refreshedStudents]);

  // Load available terms from public.terms
  const fetchTerms = useCallback(async () => {
    setIsLoadingTerms(true);
    try {
      let { terms: loadedTerms } = await loadCoreTerms({ onlyWithOfferings: true });
      if (loadedTerms.length === 0) {
        const allRes = await loadCoreTerms();
        loadedTerms = allRes.terms;
      }
      setTerms(loadedTerms);
      setSelectedTermKey((prev) => {
        if (prev && loadedTerms.some((t) => t.key === prev)) return prev;
        return loadedTerms[0]?.key || '';
      });
    } catch (err: any) {
      setEnrollmentError(err?.message || 'Không thể tải danh sách học kỳ.');
    } finally {
      setIsLoadingTerms(false);
    }
  }, []);

  useEffect(() => {
    void fetchTerms();
  }, [fetchTerms]);

  const selectedTerm = useMemo(
    () => terms.find((t) => t.key === selectedTermKey) || null,
    [terms, selectedTermKey]
  );

  // Load enrolled classes per student for selected term from std_list
  const fetchEnrollments = useCallback(async (term: CoreTermOption | null) => {
    if (!term) {
      setClassesByStudent(new Map());
      return;
    }
    setIsLoadingEnrollments(true);
    setEnrollmentError(null);
    try {
      const map = await loadCoreTermEnrollmentsByStudent(term);
      setClassesByStudent(map);
    } catch (err: any) {
      setClassesByStudent(new Map());
      setEnrollmentError(
        err?.message || `Không thể tải danh sách lớp kỳ ${term.label} từ std_list.`
      );
    } finally {
      setIsLoadingEnrollments(false);
    }
  }, []);

  useEffect(() => {
    void fetchEnrollments(selectedTerm);
  }, [selectedTerm, fetchEnrollments]);

  const handleRefreshAll = async () => {
    setIsLoadingStudents(true);
    setLoadError(null);
    try {
      const [{ students }] = await Promise.all([
        loadCoreStudents(),
        fetchEnrollments(selectedTerm),
      ]);
      setRefreshedStudents(students);
    } catch (err: any) {
      setLoadError(err?.message || 'Không thể làm mới dữ liệu sinh viên.');
    } finally {
      setIsLoadingStudents(false);
    }
  };

  const effectiveStudents =
    refreshedStudents !== null
      ? refreshedStudents
      : datasetStudents.length > 0
      ? datasetStudents
      : fallbackStudents;

  // Build normalized rows enriched with current-term classes
  const allRows = useMemo<StudentInfoRow[]>(() => {
    const seen = new Set<string>();
    const out: StudentInfoRow[] = [];

    for (const s of effectiveStudents) {
      const studentId = (s.student_code || '').trim().toUpperCase();
      if (!studentId || seen.has(studentId)) continue;
      seen.add(studentId);

      const classes = classesByStudent.get(studentId) || [];
      const studentIdAu = (s.student_code_au || '').trim();
      const fullName = (s.full_name || '').trim();
      const dobRaw = (s.dob || '').trim();
      const dobDisplay = formatDobDisplay(dobRaw);
      const phone = (s.phone_student || '').trim();
      const personalEmail = (s.personal_email || '').trim();
      const schoolEmail = (s.email || '').trim();
      const login = (s.student_login || '').trim();
      const intake = (s.intake_course || s.intake || '').trim();
      const major = (s.major_intake || '').trim();
      const status = (s.status || '').trim();

      const searchNorm = removeVietnameseAccents(
        [
          studentId,
          studentIdAu,
          fullName,
          login,
          phone,
          personalEmail,
          schoolEmail,
          dobDisplay,
          dobRaw,
          intake,
          major,
          status,
          ...classes,
        ].join(' ')
      );

      out.push({
        studentId,
        studentIdAu,
        fullName,
        dobRaw,
        dobDisplay,
        phone,
        personalEmail,
        schoolEmail,
        login,
        intake,
        major,
        status,
        statusKey: normalizeStatusKey(status),
        classes,
        searchNorm,
      });
    }

    return out;
  }, [effectiveStudents, classesByStudent]);

  // Reset class filter if switching term invalidates the chosen class
  useEffect(() => {
    if (
      selectedClass === CLASS_FILTER_ALL ||
      selectedClass === CLASS_FILTER_HAS_CLASS ||
      selectedClass === CLASS_FILTER_NO_CLASS
    ) {
      return;
    }
    const exists = allRows.some((r) => r.classes.includes(selectedClass));
    if (!exists && !isLoadingEnrollments) {
      setSelectedClass(CLASS_FILTER_ALL);
    }
  }, [allRows, selectedClass, isLoadingEnrollments]);

  // Distinct dropdown options with counts
  const classOptions = useMemo(() => {
    const counts = new Map<string, number>();
    let withClassCount = 0;
    for (const row of allRows) {
      if (row.classes.length > 0) withClassCount += 1;
      for (const cls of row.classes) {
        counts.set(cls, (counts.get(cls) || 0) + 1);
      }
    }
    return {
      withClassCount,
      withoutClassCount: allRows.length - withClassCount,
      items: Array.from(counts.entries())
        .map(([value, count]) => ({ value, count }))
        .sort((a, b) => a.value.localeCompare(b.value, 'en')),
    };
  }, [allRows]);

  const intakeOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const row of allRows) {
      if (!row.intake) continue;
      counts.set(row.intake, (counts.get(row.intake) || 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([value, count]) => ({ value, count }))
      .sort((a, b) => b.value.localeCompare(a.value, 'en'));
  }, [allRows]);

  const majorOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const row of allRows) {
      if (!row.major) continue;
      counts.set(row.major, (counts.get(row.major) || 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([value, count]) => ({ value, count }))
      .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value, 'vi'));
  }, [allRows]);

  const queryClauses = useMemo(() => parseSmartQueryClauses(query), [query]);

  // Pre-status filtered list so StatusMultiFilterBar displays live counts
  const preStatusRows = useMemo(() => {
    return allRows.filter((row) => {
      if (selectedClass === CLASS_FILTER_HAS_CLASS && row.classes.length === 0) return false;
      if (selectedClass === CLASS_FILTER_NO_CLASS && row.classes.length > 0) return false;
      if (
        selectedClass !== CLASS_FILTER_ALL &&
        selectedClass !== CLASS_FILTER_HAS_CLASS &&
        selectedClass !== CLASS_FILTER_NO_CLASS &&
        !row.classes.includes(selectedClass)
      ) {
        return false;
      }
      if (selectedIntake && row.intake !== selectedIntake) return false;
      if (selectedMajor && row.major !== selectedMajor) return false;
      if (showOnlySelected && !selectedIds.has(row.studentId)) return false;
      if (queryClauses.length > 0) {
        return queryClauses.some((clause) => matchesTextTokens(row.searchNorm, clause));
      }
      return true;
    });
  }, [
    allRows,
    selectedClass,
    selectedIntake,
    selectedMajor,
    showOnlySelected,
    selectedIds,
    queryClauses,
  ]);

  const statusOptions = useMemo(
    () => buildStatusOptions(preStatusRows.map((r) => ({ status: r.status }))),
    [preStatusRows]
  );

  const filteredRows = useMemo(() => {
    const list =
      selectedStatuses.size === 0
        ? preStatusRows
        : preStatusRows.filter((row) => selectedStatuses.has(row.statusKey));

    return [...list].sort((a, b) => {
      if (sortBy === 'id_vn') {
        return a.studentId.localeCompare(b.studentId);
      }
      if (sortBy === 'id_au') {
        const cmp = (a.studentIdAu || 'zzz').localeCompare(b.studentIdAu || 'zzz');
        return cmp !== 0 ? cmp : a.studentId.localeCompare(b.studentId);
      }
      if (sortBy === 'class_count') {
        const cmp = b.classes.length - a.classes.length;
        return cmp !== 0 ? cmp : a.fullName.localeCompare(b.fullName, 'vi');
      }
      if (sortBy === 'intake') {
        const cmp = b.intake.localeCompare(a.intake);
        return cmp !== 0 ? cmp : a.fullName.localeCompare(b.fullName, 'vi');
      }
      const nameCmp = a.fullName.localeCompare(b.fullName, 'vi');
      return nameCmp !== 0 ? nameCmp : a.studentId.localeCompare(b.studentId);
    });
  }, [preStatusRows, selectedStatuses, sortBy]);

  // Reset pagination when filter results change
  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageStartIndex = (safePage - 1) * PAGE_SIZE;
  const pagedRows = useMemo(
    () => filteredRows.slice(pageStartIndex, pageStartIndex + PAGE_SIZE),
    [filteredRows, pageStartIndex]
  );

  const hasAnyFilter =
    query.trim().length > 0 ||
    selectedClass !== CLASS_FILTER_ALL ||
    Boolean(selectedIntake) ||
    Boolean(selectedMajor) ||
    selectedStatuses.size > 0 ||
    showOnlySelected;

  const filteredSelectedCount = useMemo(() => {
    let count = 0;
    for (const r of filteredRows) {
      if (selectedIds.has(r.studentId)) count += 1;
    }
    return count;
  }, [filteredRows, selectedIds]);

  const allFilteredSelected =
    filteredRows.length > 0 && filteredSelectedCount === filteredRows.length;

  const toggleStatus = (key: string) => {
    setPage(1);
    setSelectedStatuses((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleRow = (studentId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(studentId)) next.delete(studentId);
      else next.add(studentId);
      return next;
    });
  };

  const handleToggleAllFiltered = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allFilteredSelected) {
        for (const r of filteredRows) next.delete(r.studentId);
      } else {
        for (const r of filteredRows) next.add(r.studentId);
      }
      return next;
    });
  };

  const handleClearFilters = () => {
    setQuery('');
    setSelectedClass(CLASS_FILTER_ALL);
    setSelectedIntake('');
    setSelectedMajor('');
    setSelectedStatuses(new Set());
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
      return filteredRows.filter((r) => selectedIds.has(r.studentId));
    }
    return filteredRows;
  }, [filteredRows, selectedIds]);

  const handleCopyFieldBulk = (kind: 'id_vn' | 'email') => {
    const values = targetExportRows
      .map((r) => (kind === 'id_vn' ? r.studentId : r.personalEmail))
      .filter(Boolean);
    if (values.length === 0) return;
    const text = kind === 'id_vn' ? values.join('\n') : values.join('; ');
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedBulkHint(
      kind === 'id_vn'
        ? `Đã copy ${values.length} Std ID VN`
        : `Đã copy ${values.length} personal email`
    );
    window.setTimeout(() => setCopiedBulkHint(null), 2200);
  };

  const handleExportExcel = () => {
    if (targetExportRows.length === 0) return;
    const termLabel = selectedTerm?.label || 'current';
    const sheetRows = targetExportRows.map((row, idx) => ({
      Stt: idx + 1,
      'Họ và tên': row.fullName,
      'Ngày sinh': row.dobDisplay,
      'Std ID AU': row.studentIdAu,
      'Std ID VN': row.studentId,
      SĐT: row.phone,
      'Personal email': row.personalEmail,
      [`Lớp đang học (${termLabel})`]: row.classes.join(', '),
      Status: row.status,
      Intake: row.intake,
      Ngành: row.major,
    }));

    const ws = XLSX.utils.json_to_sheet(sheetRows);
    ws['!cols'] = [
      { wch: 6 },
      { wch: 28 },
      { wch: 13 },
      { wch: 14 },
      { wch: 14 },
      { wch: 15 },
      { wch: 30 },
      { wch: 36 },
      { wch: 20 },
      { wch: 12 },
      { wch: 24 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Student Information');
    const safeTerm = termLabel.replace(/[^A-Za-z0-9_-]/g, '_');
    XLSX.writeFile(wb, `Student_Information_${safeTerm}.xlsx`);
  };

  const currentTermDisplay = selectedTerm?.label || 'kỳ hiện tại';

  return (
    <div className="space-y-5">
      {/* Header Card */}
      <SectionCard padding="sm" className="px-4 py-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-[var(--radius-md)] bg-cyan-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <Contact className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-medium text-ink-muted">Material support</div>
              <h1 className="text-lg font-extrabold text-ink-primary tracking-tight leading-tight">
                Student information
              </h1>
              <p className="text-xs text-ink-secondary mt-0.5">
                Danh sách thông tin liên hệ sinh viên từ <code className="font-mono text-ink-primary">core_students</code> kèm lớp đang học tại kỳ{' '}
                <strong className="text-ink-primary">{currentTermDisplay}</strong> từ <code className="font-mono text-ink-primary">std_list</code>. Không hiển thị CCCD hay SĐT phụ huynh.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={() => void handleRefreshAll()}
              disabled={isLoadingStudents || isLoadingEnrollments}
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${
                  isLoadingStudents || isLoadingEnrollments ? 'animate-spin' : ''
                }`}
              />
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

      {/* Errors */}
      {(loadError || enrollmentError) && (
        <div className="p-3 bg-status-failed-bg border border-status-failed-border rounded-[var(--radius-md)] text-xs text-status-failed flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            {loadError && <p>{loadError}</p>}
            {enrollmentError && <p>{enrollmentError}</p>}
          </div>
        </div>
      )}

      {/* Filter Panel */}
      <SectionCard padding="md" className="space-y-4">
        {/* Row 1: Search + Term + Class */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-5 space-y-1.5">
            <label
              htmlFor="std-info-search"
              className="block text-xs font-semibold text-ink-primary"
            >
              Tìm kiếm thông minh (tên, ID VN/AU, SĐT, email, lớp — dán nhiều mục cách dấu phẩy)
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="std-info-search"
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="VD: nguyen van an, 104224477, SWD00124, 0905..., COS10009…"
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

          <div className="md:col-span-3 space-y-1.5">
            <label
              htmlFor="std-info-term"
              className="block text-xs font-semibold text-ink-primary"
            >
              Kỳ học (nguồn lớp đang học)
            </label>
            <select
              id="std-info-term"
              value={selectedTermKey}
              disabled={isLoadingTerms || terms.length === 0}
              onChange={(e) => {
                setSelectedTermKey(e.target.value);
                setSelectedClass(CLASS_FILTER_ALL);
                setPage(1);
              }}
              className="w-full h-9 rounded-[var(--radius-md)] border border-border-hairline bg-surface px-2.5 text-sm text-ink-primary focus:outline-none focus:ring-2 focus:ring-cyan-500/35 focus:border-cyan-500 disabled:opacity-60"
            >
              {terms.length === 0 && <option value="">Chưa có kỳ học</option>}
              {terms.map((t) => (
                <option key={t.key} value={t.key}>
                  {t.label} ({t.semester} {t.year})
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-4 space-y-1.5">
            <label
              htmlFor="std-info-class"
              className="block text-xs font-semibold text-ink-primary"
            >
              Lớp đang học tại kỳ {currentTermDisplay}
            </label>
            <select
              id="std-info-class"
              value={selectedClass}
              disabled={isLoadingEnrollments}
              onChange={(e) => {
                setSelectedClass(e.target.value);
                setPage(1);
              }}
              className="w-full h-9 rounded-[var(--radius-md)] border border-border-hairline bg-surface px-2.5 text-sm text-ink-primary focus:outline-none focus:ring-2 focus:ring-cyan-500/35 focus:border-cyan-500 disabled:opacity-60"
            >
              <option value={CLASS_FILTER_ALL}>
                Tất cả ({allRows.length} SV)
              </option>
              <option value={CLASS_FILTER_HAS_CLASS}>
                Có đăng ký lớp kỳ này ({classOptions.withClassCount})
              </option>
              <option value={CLASS_FILTER_NO_CLASS}>
                Chưa có lớp kỳ này ({classOptions.withoutClassCount})
              </option>
              {classOptions.items.length > 0 && (
                <optgroup label={`Danh sách lớp (${classOptions.items.length})`}>
                  {classOptions.items.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.value} ({opt.count})
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>
        </div>

        {/* Row 2: Intake + Major + Sort */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="space-y-1.5">
            <label
              htmlFor="std-info-intake"
              className="block text-xs font-semibold text-ink-primary"
            >
              Intake
            </label>
            <select
              id="std-info-intake"
              value={selectedIntake}
              disabled={intakeOptions.length === 0}
              onChange={(e) => {
                setSelectedIntake(e.target.value);
                setPage(1);
              }}
              className="w-full h-9 rounded-[var(--radius-md)] border border-border-hairline bg-surface px-2.5 text-sm text-ink-primary focus:outline-none focus:ring-2 focus:ring-cyan-500/35 focus:border-cyan-500 disabled:opacity-60"
            >
              <option value="">Tất cả intake</option>
              {intakeOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.value} ({opt.count})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="std-info-major"
              className="block text-xs font-semibold text-ink-primary"
            >
              Ngành
            </label>
            <select
              id="std-info-major"
              value={selectedMajor}
              disabled={majorOptions.length === 0}
              onChange={(e) => {
                setSelectedMajor(e.target.value);
                setPage(1);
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

          <div className="space-y-1.5">
            <label
              htmlFor="std-info-sort"
              className="block text-xs font-semibold text-ink-primary"
            >
              Sắp xếp
            </label>
            <select
              id="std-info-sort"
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value as SortKey);
                setPage(1);
              }}
              className="w-full h-9 rounded-[var(--radius-md)] border border-border-hairline bg-surface px-2.5 text-sm text-ink-primary focus:outline-none focus:ring-2 focus:ring-cyan-500/35 focus:border-cyan-500"
            >
              <option value="name">Theo họ và tên (A→Z)</option>
              <option value="id_vn">Theo Std ID VN</option>
              <option value="id_au">Theo Std ID AU</option>
              <option value="class_count">Theo số lớp kỳ này (nhiều nhất)</option>
              <option value="intake">Theo intake mới nhất</option>
            </select>
          </div>
        </div>

        {/* Row 3: Multi-select Status Filter */}
        <StatusMultiFilterBar
          options={statusOptions}
          selectedStatuses={selectedStatuses}
          onToggleStatus={toggleStatus}
          onClearStatuses={() => {
            setSelectedStatuses(new Set());
            setPage(1);
          }}
        />

        {/* Row 4: Summary & Quick Bulk Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-border-hairline/70">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            <span className="font-semibold text-ink-primary tabular-nums">
              Hiển thị {filteredRows.length} / {allRows.length} sinh viên
            </span>
            {isLoadingEnrollments && (
              <span className="inline-flex items-center gap-1 text-cyan-700">
                <Loader2 className="w-3 h-3 animate-spin" />
                Đang tải lớp kỳ {currentTermDisplay}…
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
                  Chỉ xem SV đã chọn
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
              onClick={() => handleCopyFieldBulk('id_vn')}
            >
              <Copy className="w-3.5 h-3.5" />
              Copy ID VN
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={targetExportRows.filter((r) => Boolean(r.personalEmail)).length === 0}
              onClick={() => handleCopyFieldBulk('email')}
            >
              <Mail className="w-3.5 h-3.5" />
              Copy Email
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
        {isLoadingStudents && allRows.length === 0 ? (
          <div className="py-16 flex items-center justify-center gap-2 text-xs text-ink-muted">
            <Loader2 className="w-4 h-4 animate-spin text-cyan-600" />
            Đang tải danh sách sinh viên từ core_students…
          </div>
        ) : filteredRows.length === 0 ? (
          <div className="p-8">
            <EmptyState
              icon={<Contact className="w-6 h-6" />}
              title={
                allRows.length === 0
                  ? 'Chưa có dữ liệu sinh viên'
                  : 'Không tìm thấy sinh viên phù hợp'
              }
              description={
                allRows.length === 0
                  ? 'Kiểm tra kết nối Supabase hoặc nhấn Làm mới để tải lại từ core_students.'
                  : 'Thử nới lỏng bộ lọc từ khóa, lớp học, intake, ngành hoặc status.'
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
                    <th className="py-2.5 px-2 w-12 text-center">Stt</th>
                    <th className="py-2.5 px-3 min-w-[190px]">Họ và tên</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Ngày sinh</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Std ID AU</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Std ID VN</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">SĐT</th>
                    <th className="py-2.5 px-3 min-w-[210px]">Personal email</th>
                    <th className="py-2.5 px-3 min-w-[220px]">
                      Lớp đang học tại kỳ này
                      {selectedTerm && (
                        <span className="ml-1 font-mono font-normal normal-case text-ink-muted/80">
                          ({selectedTerm.label})
                        </span>
                      )}
                    </th>
                    <th className="py-2.5 pl-3 pr-4 whitespace-nowrap">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-hairline/60">
                  {pagedRows.map((row, idx) => {
                    const rowNumber = pageStartIndex + idx + 1;
                    const checked = selectedIds.has(row.studentId);
                    const auKey = `${row.studentId}:au`;
                    const vnKey = `${row.studentId}:vn`;
                    const phoneKey = `${row.studentId}:phone`;
                    const emailKey = `${row.studentId}:email`;

                    return (
                      <tr
                        key={row.studentId}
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
                            onChange={() => toggleRow(row.studentId)}
                            aria-label={`Chọn ${row.studentId}`}
                            className="w-3.5 h-3.5 rounded accent-cyan-600 cursor-pointer mt-0.5"
                          />
                        </td>

                        <td className="py-2.5 px-2 text-center font-mono tabular-nums text-ink-muted align-top">
                          {rowNumber}
                        </td>

                        <td className="py-2.5 px-3 align-top">
                          <div className="font-semibold text-ink-primary leading-snug">
                            {row.fullName || '—'}
                          </div>
                          {(row.intake || row.major) && (
                            <div className="text-[11px] text-ink-muted truncate max-w-[230px]">
                              {[row.intake, row.major].filter(Boolean).join(' · ')}
                            </div>
                          )}
                        </td>

                        <td className="py-2.5 px-3 font-mono tabular-nums text-ink-secondary whitespace-nowrap align-top">
                          {row.dobDisplay || '—'}
                        </td>

                        <td className="py-2.5 px-3 font-mono tabular-nums text-ink-secondary whitespace-nowrap align-top">
                          {row.studentIdAu ? (
                            <button
                              type="button"
                              onClick={() => handleCopyCell(auKey, row.studentIdAu)}
                              title="Click để copy Std ID AU"
                              className="group inline-flex items-center gap-1 hover:text-cyan-700 cursor-pointer"
                            >
                              <span>{row.studentIdAu}</span>
                              {copiedCellKey === auKey ? (
                                <Check className="w-3 h-3 text-status-completed" />
                              ) : (
                                <Copy className="w-3 h-3 opacity-0 group-hover:opacity-70 transition-opacity" />
                              )}
                            </button>
                          ) : (
                            <span className="text-ink-muted/60">—</span>
                          )}
                        </td>

                        <td className="py-2.5 px-3 font-mono font-bold tabular-nums text-ink-primary whitespace-nowrap align-top">
                          <button
                            type="button"
                            onClick={() => handleCopyCell(vnKey, row.studentId)}
                            title="Click để copy Std ID VN"
                            className="group inline-flex items-center gap-1 hover:text-cyan-700 cursor-pointer"
                          >
                            <span>{row.studentId}</span>
                            {copiedCellKey === vnKey ? (
                              <Check className="w-3 h-3 text-status-completed" />
                            ) : (
                              <Copy className="w-3 h-3 opacity-0 group-hover:opacity-70 transition-opacity" />
                            )}
                          </button>
                        </td>

                        <td className="py-2.5 px-3 font-mono tabular-nums text-ink-secondary whitespace-nowrap align-top">
                          {row.phone ? (
                            <div className="group inline-flex items-center gap-1">
                              <a
                                href={`tel:${row.phone.replace(/\s+/g, '')}`}
                                className="inline-flex items-center gap-1 hover:text-cyan-700 hover:underline"
                              >
                                <Phone className="w-3 h-3 text-ink-muted shrink-0" />
                                {row.phone}
                              </a>
                              <button
                                type="button"
                                aria-label="Copy số điện thoại"
                                onClick={() => handleCopyCell(phoneKey, row.phone)}
                                className="text-ink-muted hover:text-cyan-700 cursor-pointer"
                              >
                                {copiedCellKey === phoneKey ? (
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

                        <td className="py-2.5 px-3 text-ink-secondary align-top">
                          {row.personalEmail ? (
                            <button
                              type="button"
                              onClick={() => handleCopyCell(emailKey, row.personalEmail)}
                              title="Click để copy Personal email"
                              className="group inline-flex items-center gap-1 hover:text-cyan-700 cursor-pointer text-left break-all"
                            >
                              <span>{row.personalEmail}</span>
                              {copiedCellKey === emailKey ? (
                                <Check className="w-3 h-3 text-status-completed shrink-0" />
                              ) : (
                                <Copy className="w-3 h-3 opacity-0 group-hover:opacity-70 transition-opacity shrink-0" />
                              )}
                            </button>
                          ) : (
                            <span className="text-ink-muted/60">—</span>
                          )}
                        </td>

                        <td className="py-2.5 px-3 align-top">
                          {isLoadingEnrollments ? (
                            <span className="text-ink-muted/70">Đang tải…</span>
                          ) : row.classes.length > 0 ? (
                            <div className="flex flex-wrap gap-1">
                              {row.classes.map((cls) => (
                                <span
                                  key={cls}
                                  className="inline-block font-mono text-[11px] font-medium px-1.5 py-0.5 rounded-[var(--radius-sm)] bg-cyan-50 text-cyan-800 border border-cyan-200/80 whitespace-nowrap"
                                >
                                  {cls}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="text-ink-muted/60">—</span>
                          )}
                        </td>

                        <td className="py-2.5 pl-3 pr-4 align-top whitespace-nowrap">
                          <StatusBadge variant={getStudentStatusVariant(row.status)}>
                            {row.status || 'Chưa có status'}
                          </StatusBadge>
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
                trên tổng {filteredRows.length} sinh viên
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
