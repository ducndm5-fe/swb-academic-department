import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Database,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileUp,
  Filter,
  Loader2,
  RefreshCw,
  ScrollText,
  Search,
  Upload,
  X,
} from 'lucide-react';
import { DecisionType } from '../../types';
import {
  CoreStudentDecisionRow,
  loadCoreStudentDecisions,
} from '../../services/coreAcademicService';
import {
  BulkImportDecisionRow,
  StudentDecisionRecord,
  bulkImportStudentDecisions,
  loadStudentDecisionRecords,
  splitDecisionNumbers,
} from '../../services/studentDecisionService';
import { removeVietnameseAccents } from '../../utils/vietnamese';
import { formatTermMmmYy } from '../../utils/classArrangement/slotRules';
import { parseSemToOrder } from '../../utils/failedCourses';
import { Button, EmptyState, ModalShell, SectionCard, StatusBadge } from '../ui';
import { StatusMultiFilterBar } from '../materialSupport/SmartStudentFilterPanel';
import {
  buildStatusOptions,
  getStudentStatusVariant,
  matchesTextTokens,
  normalizeStatusKey,
  parseSmartQueryClauses,
} from '../materialSupport/studentPoolUtils';
import { DecisionAssignPanel } from './DecisionAssignPanel';
import {
  DecisionRequirementAnalysis,
  FULL_DECISION_MIGRATION_SQL,
  analyzeDecisionRequirements,
  formatDateTimeVi,
} from './decisionUtils';

type SubTabKey = 'overview' | 'assign';
type SortKey = 'missing_first' | 'name' | 'id_vn' | 'id_au' | 'intake';
type DecisionColKey = 'ne' | 'major' | 'do' | 'reback' | 'grad';
type DecisionColFilterValue = 'all' | 'has' | 'empty' | 'missing';
type HeaderFilterKey = 'status' | DecisionColKey | 'needed';
type MissingFilterKey =
  | 'all'
  | 'missing'
  | 'missing_ne'
  | 'missing_major'
  | 'missing_do'
  | 'missing_reback'
  | 'missing_grad'
  | 'complete'
  | 'has_ne'
  | 'has_major'
  | 'has_do'
  | 'has_reback'
  | 'has_grad';

const PAGE_SIZE = 100;

interface DecisionDisplayRow extends CoreStudentDecisionRow, DecisionRequirementAnalysis {
  intakeDisplay: string;
  intakeCourseMmmYy: string;
  statusKey: string;
  searchNorm: string;
}

interface ParsedImportPreview {
  fileName: string;
  validRows: BulkImportDecisionRow[];
  unknownCodes: string[];
  counts: {
    ne: number;
    major: number;
    do: number;
    reback: number;
    grad: number;
  };
}

function normalizeHeaderKey(raw: string): string {
  return removeVietnameseAccents(String(raw || ''))
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export const StudentDecisionView: React.FC = () => {
  const [subTab, setSubTab] = useState<SubTabKey>('overview');

  const [rawRows, setRawRows] = useState<CoreStudentDecisionRow[]>([]);
  const [records, setRecords] = useState<StudentDecisionRecord[]>([]);
  const [hasDecisionColumns, setHasDecisionColumns] = useState<boolean>(true);
  const [hasRebackColumn, setHasRebackColumn] = useState<boolean>(true);
  const [hasMajorColumn, setHasMajorColumn] = useState<boolean>(true);
  const [hasDecisionTables, setHasDecisionTables] = useState<boolean>(true);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Filters & sorting (matching StudentInformationView, without class filter)
  const [query, setQuery] = useState<string>('');
  const [selectedIntake, setSelectedIntake] = useState<string>('');
  const [selectedMajor, setSelectedMajor] = useState<string>('');
  const [selectedStatuses, setSelectedStatuses] = useState<Set<string>>(new Set());
  const [missingFilter, setMissingFilter] = useState<MissingFilterKey>('all');
  const [colFilters, setColFilters] = useState<Record<DecisionColKey, DecisionColFilterValue>>({
    ne: 'all',
    major: 'all',
    do: 'all',
    reback: 'all',
    grad: 'all',
  });
  const [sortBy, setSortBy] = useState<SortKey>('missing_first');
  const [showOnlySelected, setShowOnlySelected] = useState<boolean>(false);

  // Column header filter popover state (fixed positioned to avoid table overflow clipping)
  const [openHeaderFilter, setOpenHeaderFilter] = useState<HeaderFilterKey | null>(null);
  const [popoverPos, setPopoverPos] = useState<{ top: number; left: number }>({
    top: 0,
    left: 0,
  });
  const headerPopoverRef = useRef<HTMLDivElement | null>(null);

  // Selection, pagination & copy feedback
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [page, setPage] = useState<number>(1);
  const [copiedCellKey, setCopiedCellKey] = useState<string | null>(null);
  const [copiedSql, setCopiedSql] = useState<boolean>(false);

  // Modals
  const [isSqlModalOpen, setIsSqlModalOpen] = useState<boolean>(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState<boolean>(false);

  // Excel/CSV import state
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const [importPreview, setImportPreview] = useState<ParsedImportPreview | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [isImporting, setIsImporting] = useState<boolean>(false);
  const [importResult, setImportResult] = useState<{
    updated: number;
    skipped: number;
    failedCount: number;
    createdDecisions: number;
    mergedDecisions: number;
    linkedNewPairs: number;
  } | null>(null);

  const fetchAll = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const [studentsRes, recordsRes] = await Promise.all([
        loadCoreStudentDecisions(),
        loadStudentDecisionRecords(),
      ]);
      setRawRows(studentsRes.rows);
      setHasDecisionColumns(studentsRes.hasDecisionColumns);
      setHasRebackColumn(studentsRes.hasRebackColumn);
      setHasMajorColumn(studentsRes.hasMajorColumn);
      setRecords(recordsRes.records);
      setHasDecisionTables(recordsRes.hasDecisionTables);
    } catch (err: any) {
      setLoadError(
        err?.message || 'Không thể tải dữ liệu quyết định sinh viên từ core_students.'
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  useEffect(() => {
    if (!openHeaderFilter) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        headerPopoverRef.current?.contains(target) ||
        target?.closest('[data-header-filter-trigger="true"]')
      ) {
        return;
      }
      setOpenHeaderFilter(null);
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenHeaderFilter(null);
    };
    const handleResize = () => setOpenHeaderFilter(null);
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    window.addEventListener('resize', handleResize);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
      window.removeEventListener('resize', handleResize);
    };
  }, [openHeaderFilter]);

  // Quick lookup for uploaded decision files by `${type}::${number}`
  const fileUrlByKey = useMemo(() => {
    const map = new Map<string, { url: string; name: string }>();
    for (const rec of records) {
      if (!rec.file_url) continue;
      const key = `${rec.decision_type}::${rec.decision_number.trim().toLowerCase()}`;
      if (!map.has(key)) {
        map.set(key, { url: rec.file_url, name: rec.file_name || 'Xem file' });
      }
    }
    return map;
  }, [records]);

  const studentCodeSet = useMemo(
    () => new Set(rawRows.map((r) => r.student_code)),
    [rawRows]
  );

  const allRows = useMemo<DecisionDisplayRow[]>(() => {
    return rawRows.map((r) => {
      const rawIntakeCourse = String(r.intake_course || '').trim();
      const rawIntake = String(r.intake || '').trim();
      const intakeCourseMmmYy = rawIntakeCourse ? formatTermMmmYy(rawIntakeCourse) : '';
      const intakeDisplay =
        intakeCourseMmmYy && intakeCourseMmmYy !== '—'
          ? intakeCourseMmmYy
          : rawIntake
          ? formatTermMmmYy(rawIntake)
          : '';
      const statusKey = normalizeStatusKey(r.status);
      const req = analyzeDecisionRequirements(r);

      const searchNorm = removeVietnameseAccents(
        [
          r.student_code,
          r.student_code_au,
          r.full_name,
          r.student_login,
          rawIntakeCourse,
          intakeCourseMmmYy,
          intakeDisplay,
          r.major_intake,
          r.status,
          r.decision_ne,
          r.decision_major,
          r.decision_do,
          r.decision_reback,
          r.decision_graduated,
        ].join(' ')
      );

      return {
        ...r,
        ...req,
        intakeDisplay,
        intakeCourseMmmYy: intakeCourseMmmYy === '—' ? '' : intakeCourseMmmYy,
        statusKey,
        searchNorm,
      };
    });
  }, [rawRows]);

  const intakeOptions = useMemo(() => {
    const set = new Set<string>();
    for (const r of allRows) {
      if (r.intakeDisplay) set.add(r.intakeDisplay);
    }
    return Array.from(set).sort((a, b) => {
      const oa = parseSemToOrder(a)?.order ?? -1;
      const ob = parseSemToOrder(b)?.order ?? -1;
      if (oa !== ob) return ob - oa;
      return b.localeCompare(a, 'vi', { numeric: true });
    });
  }, [allRows]);

  const majorOptions = useMemo(() => {
    const set = new Set<string>();
    for (const r of allRows) {
      if (r.major_intake) set.add(r.major_intake);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'vi'));
  }, [allRows]);

  const matchesColFilter = (
    val: string,
    isMissing: boolean,
    filter: DecisionColFilterValue
  ): boolean => {
    if (filter === 'all') return true;
    if (filter === 'has') return Boolean(val);
    if (filter === 'empty') return !val;
    if (filter === 'missing') return isMissing;
    return true;
  };

  const preStatusFiltered = useMemo(() => {
    const clauses = parseSmartQueryClauses(query);
    return allRows.filter((r) => {
      if (showOnlySelected && !selectedIds.has(r.student_code)) return false;
      if (selectedIntake && r.intakeDisplay !== selectedIntake) return false;
      if (selectedMajor && r.major_intake !== selectedMajor) return false;
      if (missingFilter === 'missing' && r.missingCount === 0) return false;
      if (missingFilter === 'missing_ne' && !r.missingNe) return false;
      if (missingFilter === 'missing_major' && !r.missingMajor) return false;
      if (missingFilter === 'missing_do' && !r.missingDo) return false;
      if (missingFilter === 'missing_reback' && !r.missingReback) return false;
      if (missingFilter === 'missing_grad' && !r.missingGrad) return false;
      if (missingFilter === 'has_ne' && !r.decision_ne) return false;
      if (missingFilter === 'has_major' && !r.decision_major) return false;
      if (missingFilter === 'has_do' && !r.decision_do) return false;
      if (missingFilter === 'has_reback' && !r.decision_reback) return false;
      if (missingFilter === 'has_grad' && !r.decision_graduated) return false;
      if (missingFilter === 'complete' && (r.requiredCount === 0 || r.missingCount > 0)) {
        return false;
      }
      if (!matchesColFilter(r.decision_ne, r.missingNe, colFilters.ne)) return false;
      if (!matchesColFilter(r.decision_major, r.missingMajor, colFilters.major)) return false;
      if (!matchesColFilter(r.decision_do, r.missingDo, colFilters.do)) return false;
      if (!matchesColFilter(r.decision_reback, r.missingReback, colFilters.reback)) return false;
      if (!matchesColFilter(r.decision_graduated, r.missingGrad, colFilters.grad)) return false;
      if (clauses.length > 0 && !clauses.some((clause) => matchesTextTokens(r.searchNorm, clause))) {
        return false;
      }
      return true;
    });
  }, [
    allRows,
    query,
    selectedIntake,
    selectedMajor,
    missingFilter,
    colFilters,
    showOnlySelected,
    selectedIds,
  ]);

  const statusOptions = useMemo(() => buildStatusOptions(preStatusFiltered), [preStatusFiltered]);

  const filteredRows = useMemo(() => {
    const list =
      selectedStatuses.size === 0
        ? preStatusFiltered
        : preStatusFiltered.filter((r) => selectedStatuses.has(r.statusKey));

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sortBy === 'missing_first') {
        if (b.missingCount !== a.missingCount) return b.missingCount - a.missingCount;
        return (a.full_name || a.student_code).localeCompare(b.full_name || b.student_code, 'vi');
      }
      if (sortBy === 'id_vn') return a.student_code.localeCompare(b.student_code, 'en');
      if (sortBy === 'id_au') {
        if (Boolean(a.student_code_au) !== Boolean(b.student_code_au)) {
          return a.student_code_au ? -1 : 1;
        }
        return a.student_code_au.localeCompare(b.student_code_au, 'en');
      }
      if (sortBy === 'intake') {
        const oa = parseSemToOrder(a.intakeCourseMmmYy || a.intakeDisplay)?.order ?? -1;
        const ob = parseSemToOrder(b.intakeCourseMmmYy || b.intakeDisplay)?.order ?? -1;
        if (oa !== ob) return ob - oa;
        return (a.full_name || a.student_code).localeCompare(b.full_name || b.student_code, 'vi');
      }
      return (a.full_name || a.student_code).localeCompare(b.full_name || b.student_code, 'vi');
    });
    return sorted;
  }, [preStatusFiltered, selectedStatuses, sortBy]);

  useEffect(() => {
    setPage(1);
  }, [
    query,
    selectedIntake,
    selectedMajor,
    selectedStatuses,
    missingFilter,
    colFilters,
    showOnlySelected,
    sortBy,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredRows.slice(start, start + PAGE_SIZE);
  }, [filteredRows, safePage]);

  const filterCounts = useMemo(() => {
    const c = {
      complete: 0,
      has_ne: 0,
      has_major: 0,
      has_do: 0,
      has_reback: 0,
      has_grad: 0,
      missing: 0,
      missing_ne: 0,
      missing_major: 0,
      missing_do: 0,
      missing_reback: 0,
      missing_grad: 0,
    };
    for (const r of allRows) {
      if (r.requiredCount > 0 && r.missingCount === 0) c.complete += 1;
      if (r.decision_ne) c.has_ne += 1;
      if (r.decision_major) c.has_major += 1;
      if (r.decision_do) c.has_do += 1;
      if (r.decision_reback) c.has_reback += 1;
      if (r.decision_graduated) c.has_grad += 1;
      if (r.missingCount > 0) c.missing += 1;
      if (r.missingNe) c.missing_ne += 1;
      if (r.missingMajor) c.missing_major += 1;
      if (r.missingDo) c.missing_do += 1;
      if (r.missingReback) c.missing_reback += 1;
      if (r.missingGrad) c.missing_grad += 1;
    }
    return c;
  }, [allRows]);

  const kpis = useMemo(() => {
    let withAnyCount = 0;
    let completeCount = 0;
    let missingCount = 0;
    let latestUpdatedAt = '';

    for (const r of allRows) {
      if (
        r.decision_ne ||
        r.decision_major ||
        r.decision_do ||
        r.decision_reback ||
        r.decision_graduated
      ) {
        withAnyCount += 1;
      }
      if (r.decisions_updated_at && r.decisions_updated_at > latestUpdatedAt) {
        latestUpdatedAt = r.decisions_updated_at;
      }
      if (r.missingCount > 0) missingCount += 1;
      else if (r.requiredCount > 0) completeCount += 1;
    }

    return {
      total: allRows.length,
      withAnyCount,
      completeCount,
      missingCount,
      uploadedCount: records.length,
      latestUpdatedAt,
    };
  }, [allRows, records.length]);

  const hasMigrationGap =
    !hasDecisionColumns || !hasRebackColumn || !hasMajorColumn || !hasDecisionTables;

  const hasAnyColFilter =
    colFilters.ne !== 'all' ||
    colFilters.major !== 'all' ||
    colFilters.do !== 'all' ||
    colFilters.reback !== 'all' ||
    colFilters.grad !== 'all';

  const hasActiveFilters =
    Boolean(query.trim()) ||
    Boolean(selectedIntake) ||
    Boolean(selectedMajor) ||
    selectedStatuses.size > 0 ||
    missingFilter !== 'all' ||
    hasAnyColFilter ||
    showOnlySelected;

  const clearAllFilters = () => {
    setQuery('');
    setSelectedIntake('');
    setSelectedMajor('');
    setSelectedStatuses(new Set());
    setMissingFilter('all');
    setColFilters({ ne: 'all', major: 'all', do: 'all', reback: 'all', grad: 'all' });
    setOpenHeaderFilter(null);
    setShowOnlySelected(false);
  };

  const handleToggleHeaderFilter = (
    key: HeaderFilterKey,
    e: React.MouseEvent<HTMLButtonElement>
  ) => {
    e.stopPropagation();
    if (openHeaderFilter === key) {
      setOpenHeaderFilter(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const popoverWidth = key === 'status' ? 250 : 210;
    const rawLeft = rect.left;
    const clampedLeft = Math.max(8, Math.min(rawLeft, window.innerWidth - popoverWidth - 8));
    setPopoverPos({ top: rect.bottom + 6, left: clampedLeft });
    setOpenHeaderFilter(key);
  };

  const setColFilter = (key: DecisionColKey, value: DecisionColFilterValue) => {
    setColFilters((prev) => ({ ...prev, [key]: value }));
    setOpenHeaderFilter(null);
  };

  const toggleMissingChip = (key: MissingFilterKey) => {
    setMissingFilter((prev) => (prev === key ? 'all' : key));
  };

  const toggleStatus = (statusKey: string) => {
    setSelectedStatuses((prev) => {
      const next = new Set(prev);
      if (next.has(statusKey)) next.delete(statusKey);
      else next.add(statusKey);
      return next;
    });
  };

  const allPageSelected =
    pageRows.length > 0 && pageRows.every((r) => selectedIds.has(r.student_code));

  const toggleSelectPage = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allPageSelected) {
        for (const r of pageRows) next.delete(r.student_code);
      } else {
        for (const r of pageRows) next.add(r.student_code);
      }
      return next;
    });
  };

  const toggleSelectRow = (studentCode: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(studentCode)) next.delete(studentCode);
      else next.add(studentCode);
      return next;
    });
  };

  const handleCopy = async (value: string, cellKey: string) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedCellKey(cellKey);
      setTimeout(() => {
        setCopiedCellKey((cur) => (cur === cellKey ? null : cur));
      }, 1400);
    } catch {
      // Clipboard may be restricted
    }
  };

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(FULL_DECISION_MIGRATION_SQL);
      setCopiedSql(true);
      setTimeout(() => setCopiedSql(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleExportExcel = () => {
    const data = filteredRows.map((r, idx) => ({
      '#': idx + 1,
      Student: r.full_name,
      Login: r.student_login,
      'std.id vn': r.student_code,
      'std.id au': r.student_code_au,
      'Intake course': r.intakeCourseMmmYy,
      Intake: r.intakeDisplay,
      Major: r.major_intake,
      status: r.status,
      'decision NE': r.decision_ne,
      'decision MAJOR': r.decision_major,
      'decision DO': r.decision_do,
      'decision REBACK': r.decision_reback,
      'decision GRAD': r.decision_graduated,
      'Cần bổ sung':
        r.missingLabels.length > 0
          ? `Thiếu QĐ ${r.missingLabels.join(', ')}`
          : r.requiredCount > 0
          ? 'Đủ'
          : '',
      'Cập nhật lúc': formatDateTimeVi(r.decisions_updated_at),
    }));
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Student Decisions');
    const stamp = new Date().toISOString().slice(0, 10);
    XLSX.writeFile(wb, `student_decisions_${stamp}.xlsx`);
  };

  const handleDownloadImportTemplate = () => {
    const sample = [
      {
        'std.id vn': 'SWD00139',
        'decision NE': '123/QĐ-NE',
        'decision MAJOR': '210/QĐ-MAJOR',
        'decision DO': '',
        'decision REBACK': '',
        'decision GRAD': '',
      },
      {
        'std.id vn': 'PSWD00231',
        'decision NE': '123/QĐ-NE',
        'decision MAJOR': '210/QĐ-MAJOR',
        'decision DO': '45/QĐ-DO',
        'decision REBACK': '89/QĐ-RB',
        'decision GRAD': '',
      },
    ];
    const ws = XLSX.utils.json_to_sheet(sample);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Import Decisions');
    XLSX.writeFile(wb, 'student_decisions_import_template.xlsx');
  };

  const handleParseImportFile = async (file: File | null) => {
    setImportError(null);
    setImportPreview(null);
    setImportResult(null);
    if (!file) return;

    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const firstSheet = wb.SheetNames[0];
      if (!firstSheet) {
        setImportError('File không có sheet dữ liệu nào.');
        return;
      }
      const rawJson = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[firstSheet], {
        defval: '',
      });
      if (rawJson.length === 0) {
        setImportError('Sheet đầu tiên không có dòng dữ liệu nào.');
        return;
      }

      const validRows: BulkImportDecisionRow[] = [];
      const unknownCodes: string[] = [];
      const counts = { ne: 0, major: 0, do: 0, reback: 0, grad: 0 };

      for (const obj of rawJson) {
        const entries = Object.entries(obj).map(([k, v]) => [
          normalizeHeaderKey(k),
          String(v ?? '').trim(),
        ] as const);

        const pick = (exactNames: string[], regexes: RegExp[] = []) => {
          for (const [k, v] of entries) {
            if (exactNames.includes(k)) return v;
          }
          for (const [k, v] of entries) {
            if (regexes.some((rx) => rx.test(k))) return v;
          }
          return '';
        };

        const code = pick(
          ['std id vn', 'student code', 'mssv vn', 'mssv', 'ma sv', 'id vn'],
          [/\bstd\s*id\s*vn\b/, /\bstudent\s*code\b/, /\bmssv\b/]
        ).toUpperCase();
        if (!code) continue;

        if (!studentCodeSet.has(code)) {
          unknownCodes.push(code);
          continue;
        }

        const decision_ne = pick(
          ['decision ne', 'qd ne', 'quyet dinh ne', 'ne'],
          [/\b(decision|qd|quyet\s*dinh)\s*ne\b/]
        );
        // Never match bare "major" so we don't accidentally read the academic Major column
        const decision_major = pick(
          ['decision major', 'qd major', 'quyet dinh major', 'major decision', 'ne len major'],
          [/\b(decision|qd|quyet\s*dinh)\s*major\b/]
        );
        const decision_do = pick(
          ['decision do', 'qd do', 'quyet dinh do', 'do'],
          [/\b(decision|qd|quyet\s*dinh)\s*do\b/]
        );
        const decision_reback = pick(
          ['decision reback', 'qd reback', 'quyet dinh reback', 'reback'],
          [/\b(decision|qd|quyet\s*dinh)\s*reback\b/, /\breback\b/]
        );
        const decision_graduated = pick(
          [
            'decision grad',
            'decision graduated',
            'qd grad',
            'qd graduated',
            'quyet dinh grad',
            'quyet dinh graduated',
            'graduated',
            'grad',
          ],
          [/\b(decision|qd|quyet\s*dinh)\s*grad(uated)?\b/]
        );

        if (
          !decision_ne &&
          !decision_major &&
          !decision_do &&
          !decision_reback &&
          !decision_graduated
        ) {
          continue;
        }
        if (decision_ne) counts.ne += 1;
        if (decision_major) counts.major += 1;
        if (decision_do) counts.do += 1;
        if (decision_reback) counts.reback += 1;
        if (decision_graduated) counts.grad += 1;

        validRows.push({
          student_code: code,
          decision_ne: decision_ne || undefined,
          decision_major: decision_major || undefined,
          decision_do: decision_do || undefined,
          decision_reback: decision_reback || undefined,
          decision_graduated: decision_graduated || undefined,
        });
      }

      if (validRows.length === 0) {
        setImportError(
          'Không tìm thấy dòng hợp lệ. Hãy kiểm tra tên cột có chứa "std.id vn" (hoặc "student_code") và ít nhất 1 cột quyết định (NE/MAJOR/DO/REBACK/GRAD).'
        );
        return;
      }

      setImportPreview({
        fileName: file.name,
        validRows,
        unknownCodes: Array.from(new Set(unknownCodes)),
        counts,
      });
    } catch (err: any) {
      setImportError(err?.message || 'Không thể đọc file Excel/CSV.');
    }
  };

  const handleConfirmImport = async () => {
    if (!importPreview || importPreview.validRows.length === 0) return;
    if (
      !hasDecisionColumns ||
      (importPreview.counts.reback > 0 && !hasRebackColumn) ||
      (importPreview.counts.major > 0 && !hasMajorColumn)
    ) {
      setImportError(
        'Database chưa chạy đủ SQL migration cho các cột quyết định (MAJOR / REBACK). Hãy bấm "SQL migration" để chạy 1 lần trong Supabase.'
      );
      return;
    }

    setIsImporting(true);
    setImportError(null);
    try {
      const res = await bulkImportStudentDecisions(importPreview.validRows, {
        syncRepository: hasDecisionTables,
      });
      setImportResult({
        updated: res.updated,
        skipped: res.skipped,
        failedCount: res.failed.length,
        createdDecisions: res.createdDecisions,
        mergedDecisions: res.mergedDecisions,
        linkedNewPairs: res.linkedNewPairs,
      });
      await fetchAll();
    } catch (err: any) {
      setImportError(err?.message || 'Có lỗi khi nhập dữ liệu vào database.');
    } finally {
      setIsImporting(false);
    }
  };

  const renderDecisionCell = (
    value: string,
    cellKey: string,
    isMissing: boolean,
    type: DecisionType
  ) => {
    const items = splitDecisionNumbers(value);
    if (items.length === 0) {
      return isMissing ? (
        <span className="inline-flex items-center px-1.5 py-0.5 rounded-[var(--radius-sm)] bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-medium">
          Chưa có
        </span>
      ) : (
        <span className="text-ink-muted text-xs">—</span>
      );
    }
    return (
      <div className="flex flex-col gap-1">
        {items.map((item, idx) => {
          const itemKey = `${cellKey}-${idx}`;
          const isCopied = copiedCellKey === itemKey;
          const fileMeta = fileUrlByKey.get(`${type}::${item.trim().toLowerCase()}`);
          return (
            <div key={itemKey} className="inline-flex items-center gap-1 max-w-[185px]">
              <button
                type="button"
                onClick={() => void handleCopy(item, itemKey)}
                title={`Nhấn để copy QĐ ${type}: ${item}`}
                className={`group inline-flex items-center gap-1 min-w-0 text-left font-mono text-xs hover:text-indigo-700 cursor-pointer ${
                  items.length > 1
                    ? 'px-1.5 py-0.5 rounded-[var(--radius-sm)] bg-surface-subtle border border-border-hairline text-ink-primary'
                    : 'text-ink-primary'
                }`}
              >
                <span className="truncate">{item}</span>
                {isCopied ? (
                  <Check className="w-3 h-3 shrink-0 text-emerald-600" />
                ) : (
                  <Copy className="w-3 h-3 shrink-0 opacity-0 group-hover:opacity-70 transition-opacity" />
                )}
              </button>
              {fileMeta && (
                <a
                  href={fileMeta.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={`Mở file QĐ: ${fileMeta.name}`}
                  className="text-indigo-600 hover:text-indigo-800 shrink-0"
                >
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Header card with sub-tabs */}
      <SectionCard className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 rounded-[var(--radius-md)] bg-indigo-50 border border-indigo-200 flex items-center justify-center shrink-0 mt-0.5">
              <ScrollText className="w-4 h-4 text-indigo-600" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base font-bold text-ink-primary leading-snug">
                Student decision
              </h1>
              <p className="text-xs text-ink-secondary mt-0.5 leading-relaxed">
                Quản lý &amp; lưu trữ file quyết định nhập học (NE), chuyển lên chuyên ngành (MAJOR), thôi học (DO), nhập học lại (REBACK) và tốt nghiệp (GRAD) gắn trực tiếp vào bảng <code className="font-mono">core_students</code>.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {hasMigrationGap && (
              <Button variant="outline" size="sm" onClick={() => setIsSqlModalOpen(true)}>
                <Database className="w-3.5 h-3.5 text-amber-600" />
                SQL migration
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={() => void fetchAll()}
              disabled={isLoading}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              Làm mới
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setImportError(null);
                setImportPreview(null);
                setImportResult(null);
                setIsImportModalOpen(true);
              }}
            >
              <Upload className="w-3.5 h-3.5" />
              Nhập Excel
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportExcel}
              disabled={filteredRows.length === 0}
            >
              <Download className="w-3.5 h-3.5" />
              Xuất Excel
            </Button>
            <Button
              variant="navy"
              size="sm"
              onClick={() => setSubTab(subTab === 'assign' ? 'overview' : 'assign')}
            >
              <FileUp className="w-3.5 h-3.5" />
              {subTab === 'assign' ? 'Về danh sách SV' : 'Upload & Gán QĐ'}
            </Button>
          </div>
        </div>

        {/* Summary KPIs */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="rounded-[var(--radius-md)] border border-border-hairline bg-surface-subtle/60 px-3.5 py-2.5">
            <div className="text-[11px] font-medium text-ink-muted">Tổng sinh viên</div>
            <div className="mt-0.5 text-xl font-semibold font-mono tabular-nums text-ink-primary">
              {kpis.total.toLocaleString('vi-VN')}
            </div>
          </div>
          <div className="rounded-[var(--radius-md)] border border-border-hairline bg-surface-subtle/60 px-3.5 py-2.5">
            <div className="text-[11px] font-medium text-ink-muted">SV đã có ít nhất 1 QĐ</div>
            <div className="mt-0.5 text-xl font-semibold font-mono tabular-nums text-indigo-700">
              {kpis.withAnyCount.toLocaleString('vi-VN')}
            </div>
          </div>
          <div className="rounded-[var(--radius-md)] border border-emerald-200/80 bg-emerald-50/50 px-3.5 py-2.5">
            <div className="text-[11px] font-medium text-emerald-800">Đủ QĐ cần có</div>
            <div className="mt-0.5 text-xl font-semibold font-mono tabular-nums text-emerald-700">
              {kpis.completeCount.toLocaleString('vi-VN')}
            </div>
          </div>
          <div className="rounded-[var(--radius-md)] border border-rose-200/80 bg-rose-50/50 px-3.5 py-2.5">
            <div className="text-[11px] font-medium text-rose-800">Cần bổ sung</div>
            <div className="mt-0.5 text-xl font-semibold font-mono tabular-nums text-rose-700">
              {kpis.missingCount.toLocaleString('vi-VN')}
            </div>
          </div>
          <div className="rounded-[var(--radius-md)] border border-indigo-200/80 bg-indigo-50/40 px-3.5 py-2.5 col-span-2 lg:col-span-1">
            <div className="text-[11px] font-medium text-indigo-800">Văn bản QĐ đã lưu</div>
            <div className="mt-0.5 text-xl font-semibold font-mono tabular-nums text-indigo-700">
              {kpis.uploadedCount.toLocaleString('vi-VN')}
            </div>
            {kpis.latestUpdatedAt && (
              <div className="text-[10px] text-ink-muted truncate mt-0.5">
                Cập nhật: {formatDateTimeVi(kpis.latestUpdatedAt)}
              </div>
            )}
          </div>
        </div>

        {/* Sub-tab switcher */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border-hairline">
          <button
            type="button"
            onClick={() => setSubTab('overview')}
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-semibold border transition-colors cursor-pointer ${
              subTab === 'overview'
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'bg-surface border-border-hairline text-ink-secondary hover:text-ink-primary'
            }`}
          >
            <ScrollText className="w-3.5 h-3.5" />
            Danh sách sinh viên
            <span className={`font-mono text-[10px] ${subTab === 'overview' ? 'text-white/80' : 'text-ink-muted'}`}>
              {allRows.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('assign')}
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-semibold border transition-colors cursor-pointer ${
              subTab === 'assign'
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'bg-surface border-border-hairline text-ink-secondary hover:text-ink-primary'
            }`}
          >
            <FileUp className="w-3.5 h-3.5" />
            Decision Assign (Upload &amp; Gán)
            <span className={`font-mono text-[10px] ${subTab === 'assign' ? 'text-white/80' : 'text-ink-muted'}`}>
              {records.length}
            </span>
          </button>
        </div>
      </SectionCard>

      {loadError && (
        <div className="flex items-center gap-2 rounded-[var(--radius-md)] border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{loadError}</span>
        </div>
      )}

      {subTab === 'assign' ? (
        <DecisionAssignPanel
          students={rawRows}
          records={records}
          hasDecisionColumns={hasDecisionColumns}
          hasRebackColumn={hasRebackColumn}
          hasMajorColumn={hasMajorColumn}
          hasDecisionTables={hasDecisionTables}
          onRefreshAll={fetchAll}
          onOpenSqlModal={() => setIsSqlModalOpen(true)}
        />
      ) : (
        <>
          {/* Missing migration banner */}
          {hasMigrationGap && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900">
              <div className="flex items-start gap-2.5 min-w-0">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <div className="font-semibold">
                    {!hasDecisionColumns
                      ? 'Bảng public.core_students chưa có các cột số quyết định.'
                      : !hasMajorColumn
                      ? 'Bảng public.core_students chưa có cột decision_major (hoặc constraint chưa cho phép MAJOR).'
                      : !hasRebackColumn
                      ? 'Bảng public.core_students chưa có cột decision_reback.'
                      : 'Chưa có bảng lưu văn bản quyết định (student_decisions) hoặc bucket Storage.'}
                  </div>
                  <div className="text-amber-800">
                    Chạy file <code className="font-mono">supabase/core_students_decisions.sql</code> 1 lần trong Supabase SQL Editor (an toàn khi chạy lại).
                  </div>
                </div>
              </div>
              <Button variant="outline" size="sm" onClick={() => setIsSqlModalOpen(true)}>
                <Database className="w-3.5 h-3.5" />
                Xem &amp; copy SQL
              </Button>
            </div>
          )}

          {/* Filters card (no class filter as requested) */}
          <SectionCard>
            <div className="space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
                <div className="md:col-span-6 relative">
                  <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Tìm tên, MSSV VN/AU, login, số QĐ NE/MAJOR/DO/REBACK/GRAD..."
                    className="w-full h-9 pl-8 pr-8 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-xs text-ink-primary placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => setQuery('')}
                      aria-label="Xóa tìm kiếm"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink-primary cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="md:col-span-2">
                  <select
                    value={selectedIntake}
                    onChange={(e) => setSelectedIntake(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-xs text-ink-primary"
                  >
                    <option value="">Tất cả khóa (Intake)</option>
                    {intakeOptions.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-2">
                  <select
                    value={selectedMajor}
                    onChange={(e) => setSelectedMajor(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-xs text-ink-primary"
                  >
                    <option value="">Tất cả ngành (Major)</option>
                    {majorOptions.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-2">
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as SortKey)}
                    title="Sắp xếp"
                    className="w-full h-9 px-2.5 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-xs text-ink-primary"
                  >
                    <option value="missing_first">Ưu tiên thiếu QĐ</option>
                    <option value="name">Tên A–Z</option>
                    <option value="id_vn">MSSV VN</option>
                    <option value="id_au">MSSV AU</option>
                    <option value="intake">Khóa mới nhất</option>
                  </select>
                </div>
              </div>

              {/* Decision status filter split cleanly into 2 UI groups: Đủ vs Thiếu */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
                {/* Đủ / Đã có */}
                <div className="rounded-[var(--radius-md)] border border-emerald-200/80 bg-emerald-50/40 px-3 py-2 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-800">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      Đủ / Đã có quyết định
                    </span>
                    {missingFilter !== 'all' &&
                      (missingFilter === 'complete' || missingFilter.startsWith('has_')) && (
                        <button
                          type="button"
                          onClick={() => setMissingFilter('all')}
                          className="text-[10px] font-medium text-emerald-700 hover:underline cursor-pointer"
                        >
                          Bỏ chọn
                        </button>
                      )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { key: 'complete', label: 'Đủ tất cả', count: filterCounts.complete },
                        { key: 'has_ne', label: 'Đã có NE', count: filterCounts.has_ne },
                        { key: 'has_major', label: 'Đã có MAJOR', count: filterCounts.has_major },
                        { key: 'has_do', label: 'Đã có DO', count: filterCounts.has_do },
                        { key: 'has_reback', label: 'Đã có REBACK', count: filterCounts.has_reback },
                        { key: 'has_grad', label: 'Đã có GRAD', count: filterCounts.has_grad },
                      ] as Array<{ key: MissingFilterKey; label: string; count: number }>
                    ).map((item) => {
                      const active = missingFilter === item.key;
                      return (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() => toggleMissingChip(item.key)}
                          className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-[var(--radius-sm)] border text-[11px] font-medium transition-colors cursor-pointer ${
                            active
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-surface text-emerald-900 border-emerald-200 hover:bg-emerald-50 hover:border-emerald-300'
                          }`}
                        >
                          <span>{item.label}</span>
                          <span
                            className={`font-mono text-[10px] tabular-nums ${
                              active ? 'text-white/85' : 'text-emerald-700/80'
                            }`}
                          >
                            {item.count.toLocaleString('vi-VN')}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Thiếu / Cần bổ sung */}
                <div className="rounded-[var(--radius-md)] border border-rose-200/80 bg-rose-50/40 px-3 py-2 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-rose-800">
                      <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
                      Thiếu / Cần bổ sung
                    </span>
                    {missingFilter !== 'all' &&
                      (missingFilter === 'missing' || missingFilter.startsWith('missing_')) && (
                        <button
                          type="button"
                          onClick={() => setMissingFilter('all')}
                          className="text-[10px] font-medium text-rose-700 hover:underline cursor-pointer"
                        >
                          Bỏ chọn
                        </button>
                      )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { key: 'missing', label: 'Thiếu bất kỳ', count: filterCounts.missing },
                        { key: 'missing_ne', label: 'Thiếu NE', count: filterCounts.missing_ne },
                        { key: 'missing_major', label: 'Thiếu MAJOR', count: filterCounts.missing_major },
                        { key: 'missing_do', label: 'Thiếu DO', count: filterCounts.missing_do },
                        { key: 'missing_reback', label: 'Thiếu REBACK', count: filterCounts.missing_reback },
                        { key: 'missing_grad', label: 'Thiếu GRAD', count: filterCounts.missing_grad },
                      ] as Array<{ key: MissingFilterKey; label: string; count: number }>
                    ).map((item) => {
                      const active = missingFilter === item.key;
                      return (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() => toggleMissingChip(item.key)}
                          className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-[var(--radius-sm)] border text-[11px] font-medium transition-colors cursor-pointer ${
                            active
                              ? 'bg-rose-600 text-white border-rose-600'
                              : 'bg-surface text-rose-900 border-rose-200 hover:bg-rose-50 hover:border-rose-300'
                          }`}
                        >
                          <span>{item.label}</span>
                          <span
                            className={`font-mono text-[10px] tabular-nums ${
                              active ? 'text-white/85' : 'text-rose-700/80'
                            }`}
                          >
                            {item.count.toLocaleString('vi-VN')}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <StatusMultiFilterBar
                options={statusOptions}
                selectedStatuses={selectedStatuses}
                onToggleStatus={toggleStatus}
                onClearStatuses={() => setSelectedStatuses(new Set())}
                label="Lọc theo status"
                compact
              />

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border-hairline text-[11px] text-ink-secondary">
                <div className="flex flex-wrap items-center gap-3">
                  <span>
                    Hiển thị{' '}
                    <strong className="font-mono text-ink-primary">
                      {filteredRows.length.toLocaleString('vi-VN')}
                    </strong>{' '}
                    / {allRows.length.toLocaleString('vi-VN')} sinh viên
                  </span>
                  {selectedIds.size > 0 && (
                    <label className="inline-flex items-center gap-1.5 cursor-pointer text-indigo-700 font-medium">
                      <input
                        type="checkbox"
                        checked={showOnlySelected}
                        onChange={(e) => setShowOnlySelected(e.target.checked)}
                        className="rounded border-border-hairline text-indigo-600"
                      />
                      Chỉ hiện {selectedIds.size} SV đã chọn
                    </label>
                  )}
                  {selectedIds.size > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedIds(new Set());
                        setShowOnlySelected(false);
                      }}
                      className="text-ink-muted hover:text-ink-primary underline cursor-pointer"
                    >
                      Bỏ chọn
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <span
                    className="text-ink-muted"
                    title="Quy tắc gợi ý: NE cần cho SV đã nhập học; MAJOR cần cho SV đã lên chuyên ngành (INTAKE COURSE / Waiting for graduation / Graduated); DO cần cho SV Drop out/Withdraw/Transfer; REBACK cần cho SV đã có QĐ DO nhưng status đã học lại/tốt nghiệp; GRAD cần cho SV Graduated/Completed."
                  >
                    Icon mũi tên mở file QĐ đính kèm nếu có
                  </span>
                  {hasActiveFilters && (
                    <button
                      type="button"
                      onClick={clearAllFilters}
                      className="font-medium text-indigo-700 hover:underline cursor-pointer"
                    >
                      Xóa bộ lọc
                    </button>
                  )}
                </div>
              </div>
            </div>
          </SectionCard>

          {/* Main data table */}
          <SectionCard className="overflow-hidden">
            {isLoading && rawRows.length === 0 ? (
              <div className="flex items-center justify-center py-16 text-xs text-ink-muted gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
                <span>Đang tải danh sách quyết định sinh viên...</span>
              </div>
            ) : filteredRows.length === 0 ? (
              <EmptyState
                icon={<ScrollText className="w-6 h-6 text-ink-muted" />}
                title="Không tìm thấy sinh viên phù hợp"
                description="Thử thay đổi từ khóa tìm kiếm, khóa, ngành hoặc bộ lọc status."
                action={
                  hasActiveFilters ? (
                    <Button variant="outline" size="sm" onClick={clearAllFilters}>
                      Xóa bộ lọc
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <>
                <div
                  className="overflow-x-auto -mx-4 sm:-mx-5"
                  onScroll={() => {
                    if (openHeaderFilter) setOpenHeaderFilter(null);
                  }}
                >
                  <table className="w-full min-w-[1440px] text-left border-collapse">
                    <thead>
                      <tr className="border-y border-border-hairline bg-surface-subtle text-[11px] font-semibold text-ink-secondary uppercase tracking-wide">
                        <th className="w-10 px-3 py-2.5 text-center">
                          <input
                            type="checkbox"
                            checked={allPageSelected}
                            onChange={toggleSelectPage}
                            aria-label="Chọn tất cả sinh viên trang này"
                            className="rounded border-border-hairline text-indigo-600"
                          />
                        </th>
                        <th className="w-12 px-2 py-2.5 text-center">#</th>
                        <th className="px-3 py-2.5 min-w-[200px]">Student</th>
                        <th className="px-3 py-2.5 w-[112px]">std.id vn</th>
                        <th className="px-3 py-2.5 w-[112px]">std.id au</th>
                        <th className="px-3 py-2.5 w-[110px]">Intake course</th>
                        {(
                          [
                            { key: 'status', label: 'status', minW: 'min-w-[175px]', active: selectedStatuses.size > 0 },
                            { key: 'ne', label: 'decision NE', minW: 'min-w-[138px]', active: colFilters.ne !== 'all' },
                            { key: 'major', label: 'decision MAJOR', minW: 'min-w-[148px]', active: colFilters.major !== 'all' },
                            { key: 'do', label: 'decision DO', minW: 'min-w-[138px]', active: colFilters.do !== 'all' },
                            { key: 'reback', label: 'decision REBACK', minW: 'min-w-[150px]', active: colFilters.reback !== 'all' },
                            { key: 'grad', label: 'decision GRAD', minW: 'min-w-[142px]', active: colFilters.grad !== 'all' },
                            { key: 'needed', label: 'Cần bổ sung', minW: 'min-w-[150px]', active: missingFilter !== 'all' },
                          ] as Array<{ key: HeaderFilterKey; label: string; minW: string; active: boolean }>
                        ).map((col) => (
                          <th key={col.key} className={`px-3 py-2.5 ${col.minW}`}>
                            <div className="inline-flex items-center gap-1.5">
                              <span>{col.label}</span>
                              <button
                                type="button"
                                data-header-filter-trigger="true"
                                onClick={(e) => handleToggleHeaderFilter(col.key, e)}
                                title={`Lọc theo ${col.label}`}
                                aria-label={`Lọc theo ${col.label}`}
                                className={`inline-flex items-center justify-center w-5 h-5 rounded border transition-colors cursor-pointer ${
                                  col.active || openHeaderFilter === col.key
                                    ? 'bg-indigo-100 border-indigo-300 text-indigo-700'
                                    : 'border-transparent text-ink-muted hover:text-indigo-700 hover:bg-indigo-50/70 hover:border-border-hairline'
                                }`}
                              >
                                <Filter className="w-3 h-3" />
                              </button>
                            </div>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-hairline text-xs">
                      {pageRows.map((row, idx) => {
                        const rowNumber = (safePage - 1) * PAGE_SIZE + idx + 1;
                        const isSelected = selectedIds.has(row.student_code);
                        return (
                          <tr
                            key={row.student_code}
                            className={`transition-colors ${
                              isSelected
                                ? 'bg-indigo-50/50 hover:bg-indigo-50/80'
                                : 'hover:bg-surface-subtle/60'
                            }`}
                          >
                            <td className="px-3 py-2.5 text-center">
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => toggleSelectRow(row.student_code)}
                                aria-label={`Chọn ${row.full_name || row.student_code}`}
                                className="rounded border-border-hairline text-indigo-600"
                              />
                            </td>
                            <td className="px-2 py-2.5 text-center font-mono text-[11px] text-ink-muted tabular-nums">
                              {rowNumber}
                            </td>
                            <td className="px-3 py-2.5">
                              <div className="font-medium text-ink-primary leading-snug">
                                {row.full_name || '—'}
                              </div>
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-ink-muted mt-0.5">
                                {row.student_login && (
                                  <span className="font-mono">{row.student_login}</span>
                                )}
                                {row.intakeDisplay && <span>{row.intakeDisplay}</span>}
                                {row.major_intake && <span>{row.major_intake}</span>}
                              </div>
                            </td>
                            <td className="px-3 py-2.5">
                              <button
                                type="button"
                                onClick={() =>
                                  void handleCopy(row.student_code, `vn-${row.student_code}`)
                                }
                                title="Nhấn để copy MSSV VN"
                                className="group inline-flex items-center gap-1 font-mono text-xs text-ink-primary hover:text-indigo-700 cursor-pointer"
                              >
                                <span>{row.student_code}</span>
                                {copiedCellKey === `vn-${row.student_code}` ? (
                                  <Check className="w-3 h-3 text-emerald-600" />
                                ) : (
                                  <Copy className="w-3 h-3 opacity-0 group-hover:opacity-70" />
                                )}
                              </button>
                            </td>
                            <td className="px-3 py-2.5">
                              {row.student_code_au ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleCopy(row.student_code_au, `au-${row.student_code}`)
                                  }
                                  title="Nhấn để copy MSSV AU"
                                  className="group inline-flex items-center gap-1 font-mono text-xs text-ink-secondary hover:text-indigo-700 cursor-pointer"
                                >
                                  <span>{row.student_code_au}</span>
                                  {copiedCellKey === `au-${row.student_code}` ? (
                                    <Check className="w-3 h-3 text-emerald-600" />
                                  ) : (
                                    <Copy className="w-3 h-3 opacity-0 group-hover:opacity-70" />
                                  )}
                                </button>
                              ) : (
                                <span className="text-ink-muted">—</span>
                              )}
                            </td>
                            <td className="px-3 py-2.5 font-mono text-xs text-ink-secondary whitespace-nowrap">
                              {row.intakeCourseMmmYy ? (
                                row.intakeCourseMmmYy
                              ) : (
                                <span className="text-ink-muted">—</span>
                              )}
                            </td>
                            <td className="px-3 py-2.5">
                              {row.status ? (
                                <StatusBadge variant={getStudentStatusVariant(row.status)}>
                                  {row.status}
                                </StatusBadge>
                              ) : (
                                <span className="text-ink-muted">—</span>
                              )}
                            </td>
                            <td className="px-3 py-2.5">
                              {renderDecisionCell(
                                row.decision_ne,
                                `ne-${row.student_code}`,
                                row.missingNe,
                                'NE'
                              )}
                            </td>
                            <td className="px-3 py-2.5">
                              {renderDecisionCell(
                                row.decision_major,
                                `major-${row.student_code}`,
                                row.missingMajor,
                                'MAJOR'
                              )}
                            </td>
                            <td className="px-3 py-2.5">
                              {renderDecisionCell(
                                row.decision_do,
                                `do-${row.student_code}`,
                                row.missingDo,
                                'DO'
                              )}
                            </td>
                            <td className="px-3 py-2.5">
                              {renderDecisionCell(
                                row.decision_reback,
                                `rb-${row.student_code}`,
                                row.missingReback,
                                'REBACK'
                              )}
                            </td>
                            <td className="px-3 py-2.5">
                              {renderDecisionCell(
                                row.decision_graduated,
                                `grad-${row.student_code}`,
                                row.missingGrad,
                                'GRAD'
                              )}
                            </td>
                            <td className="px-3 py-2.5">
                              {row.missingLabels.length > 0 ? (
                                <div className="flex flex-wrap gap-1">
                                  {row.missingLabels.map((lbl) => (
                                    <span
                                      key={lbl}
                                      className="inline-flex items-center px-1.5 py-0.5 rounded-[var(--radius-sm)] border border-rose-200 bg-rose-50 text-rose-700 text-[10px] font-semibold"
                                    >
                                      Thiếu QĐ {lbl}
                                    </span>
                                  ))}
                                </div>
                              ) : row.requiredCount > 0 ? (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[var(--radius-sm)] border border-emerald-200 bg-emerald-50 text-emerald-700 text-[10px] font-semibold">
                                  <CheckCircle2 className="w-3 h-3" />
                                  Đủ
                                </span>
                              ) : (
                                <span className="text-ink-muted">—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Fixed-position column header filter popover (never clipped by table scroll) */}
                {openHeaderFilter && (
                  <div
                    ref={headerPopoverRef}
                    style={{ top: popoverPos.top, left: popoverPos.left }}
                    className={`fixed z-50 rounded-[var(--radius-md)] border border-border-hairline bg-surface shadow-lg p-2.5 text-xs ${
                      openHeaderFilter === 'status' ? 'w-[250px]' : 'w-[210px]'
                    }`}
                  >
                    {openHeaderFilter === 'status' ? (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between border-b border-border-hairline pb-1.5">
                          <span className="font-semibold text-ink-primary">Lọc theo status</span>
                          {selectedStatuses.size > 0 && (
                            <button
                              type="button"
                              onClick={() => setSelectedStatuses(new Set())}
                              className="text-[11px] text-indigo-700 hover:underline cursor-pointer"
                            >
                              Bỏ chọn
                            </button>
                          )}
                        </div>
                        <div className="max-h-60 overflow-y-auto space-y-1">
                          {statusOptions.map((opt) => {
                            const checked = selectedStatuses.has(opt.key);
                            return (
                              <label
                                key={opt.key}
                                className="flex items-center justify-between gap-2 px-1.5 py-1 rounded hover:bg-surface-subtle cursor-pointer"
                              >
                                <span className="flex items-center gap-2 min-w-0">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => toggleStatus(opt.key)}
                                    className="rounded border-border-hairline text-indigo-600 shrink-0"
                                  />
                                  <span className="truncate text-[11px] text-ink-primary">
                                    {opt.label}
                                  </span>
                                </span>
                                <span className="font-mono text-[10px] text-ink-muted shrink-0">
                                  {opt.count}
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    ) : openHeaderFilter === 'needed' ? (
                      <div className="space-y-1">
                        <div className="font-semibold text-ink-primary border-b border-border-hairline pb-1.5 mb-1">
                          Lọc: Cần bổ sung
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setMissingFilter('all');
                            setOpenHeaderFilter(null);
                          }}
                          className={`w-full text-left px-2 py-1.5 rounded cursor-pointer ${
                            missingFilter === 'all'
                              ? 'bg-indigo-50 text-indigo-700 font-semibold'
                              : 'hover:bg-surface-subtle text-ink-primary'
                          }`}
                        >
                          Tất cả
                        </button>
                        <div className="px-2 pt-1.5 pb-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-700">
                          Đủ
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setMissingFilter('complete');
                            setOpenHeaderFilter(null);
                          }}
                          className={`w-full flex items-center justify-between px-2 py-1 rounded cursor-pointer ${
                            missingFilter === 'complete'
                              ? 'bg-emerald-50 text-emerald-700 font-semibold'
                              : 'hover:bg-surface-subtle text-ink-primary'
                          }`}
                        >
                          <span>Đủ tất cả QĐ</span>
                          <span className="font-mono text-[10px] text-emerald-700">
                            {filterCounts.complete}
                          </span>
                        </button>
                        <div className="px-2 pt-1.5 pb-0.5 text-[10px] font-semibold uppercase tracking-wide text-rose-700">
                          Thiếu
                        </div>
                        {(
                          [
                            { key: 'missing', label: 'Thiếu bất kỳ', count: filterCounts.missing },
                            { key: 'missing_ne', label: 'Thiếu NE', count: filterCounts.missing_ne },
                            { key: 'missing_major', label: 'Thiếu MAJOR', count: filterCounts.missing_major },
                            { key: 'missing_do', label: 'Thiếu DO', count: filterCounts.missing_do },
                            { key: 'missing_reback', label: 'Thiếu REBACK', count: filterCounts.missing_reback },
                            { key: 'missing_grad', label: 'Thiếu GRAD', count: filterCounts.missing_grad },
                          ] as Array<{ key: MissingFilterKey; label: string; count: number }>
                        ).map((opt) => (
                          <button
                            key={opt.key}
                            type="button"
                            onClick={() => {
                              setMissingFilter(opt.key);
                              setOpenHeaderFilter(null);
                            }}
                            className={`w-full flex items-center justify-between px-2 py-1 rounded cursor-pointer ${
                              missingFilter === opt.key
                                ? 'bg-rose-50 text-rose-700 font-semibold'
                                : 'hover:bg-surface-subtle text-ink-primary'
                            }`}
                          >
                            <span>{opt.label}</span>
                            <span className="font-mono text-[10px] text-rose-700">{opt.count}</span>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div className="space-y-1">
                        <div className="font-semibold text-ink-primary border-b border-border-hairline pb-1.5 mb-1">
                          Lọc: decision {openHeaderFilter.toUpperCase()}
                        </div>
                        {(
                          [
                            { value: 'all', label: 'Tất cả' },
                            { value: 'has', label: 'Đã có quyết định (Đủ)' },
                            { value: 'empty', label: 'Chưa có (Trống)' },
                            { value: 'missing', label: 'Thiếu (Cần bổ sung)' },
                          ] as Array<{ value: DecisionColFilterValue; label: string }>
                        ).map((opt) => {
                          const active = colFilters[openHeaderFilter] === opt.value;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() => setColFilter(openHeaderFilter, opt.value)}
                              className={`w-full text-left px-2 py-1.5 rounded cursor-pointer ${
                                active
                                  ? opt.value === 'has'
                                    ? 'bg-emerald-50 text-emerald-700 font-semibold'
                                    : opt.value === 'missing'
                                    ? 'bg-rose-50 text-rose-700 font-semibold'
                                    : 'bg-indigo-50 text-indigo-700 font-semibold'
                                  : 'hover:bg-surface-subtle text-ink-primary'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {totalPages > 1 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-3 mt-1 border-t border-border-hairline text-xs text-ink-secondary">
                    <span>
                      Trang <strong className="font-mono text-ink-primary">{safePage}</strong> /{' '}
                      <strong className="font-mono text-ink-primary">{totalPages}</strong> (
                      {((safePage - 1) * PAGE_SIZE + 1).toLocaleString('vi-VN')}–
                      {Math.min(safePage * PAGE_SIZE, filteredRows.length).toLocaleString('vi-VN')} /{' '}
                      {filteredRows.length.toLocaleString('vi-VN')})
                    </span>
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
                  </div>
                )}
              </>
            )}
          </SectionCard>
        </>
      )}

      {/* SQL Migration Modal */}
      <ModalShell
        isOpen={isSqlModalOpen}
        onClose={() => setIsSqlModalOpen(false)}
        title="SQL migration Quản lý Quyết định (NE / MAJOR / DO / REBACK / GRAD)"
        subtitle="Chạy 1 lần trong Supabase Dashboard → SQL Editor (file supabase/core_students_decisions.sql)."
        icon={<Database className="w-4 h-4 text-amber-600" />}
        maxWidthClass="max-w-3xl"
        footer={
          <div className="flex items-center justify-between w-full gap-2">
            <span className="text-[11px] text-ink-muted">
              An toàn khi chạy lại nhiều lần (idempotent).
            </span>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => setIsSqlModalOpen(false)}>
                Đóng
              </Button>
              <Button variant="navy" size="sm" onClick={() => void handleCopySql()}>
                {copiedSql ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedSql ? 'Đã copy SQL' : 'Copy SQL'}
              </Button>
            </div>
          </div>
        }
      >
        <pre className="p-3.5 rounded-[var(--radius-md)] border border-border-hairline bg-slate-950 text-slate-100 text-[11px] font-mono overflow-x-auto leading-relaxed max-h-[55vh]">
          {FULL_DECISION_MIGRATION_SQL}
        </pre>
      </ModalShell>

      {/* Excel/CSV Import Modal */}
      <ModalShell
        isOpen={isImportModalOpen}
        onClose={() => {
          if (!isImporting) setIsImportModalOpen(false);
        }}
        title="Nhập số quyết định hàng loạt từ Excel / CSV"
        subtitle="Các ô trống trong file sẽ KHÔNG ghi đè xóa dữ liệu đang có trong database."
        icon={<FileSpreadsheet className="w-4 h-4 text-emerald-600" />}
        maxWidthClass="max-w-2xl"
        footer={
          <div className="flex items-center justify-between w-full gap-2">
            <Button variant="outline" size="sm" onClick={handleDownloadImportTemplate}>
              <Download className="w-3.5 h-3.5" />
              Tải file mẫu (.xlsx)
            </Button>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={isImporting}
                onClick={() => setIsImportModalOpen(false)}
              >
                Đóng
              </Button>
              <Button
                variant="navy"
                size="sm"
                disabled={isImporting || !importPreview || importPreview.validRows.length === 0}
                onClick={() => void handleConfirmImport()}
              >
                {isImporting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Upload className="w-3.5 h-3.5" />
                )}
                {isImporting
                  ? 'Đang nhập...'
                  : importPreview
                  ? `Cập nhật ${importPreview.validRows.length} SV`
                  : 'Xác nhận nhập'}
              </Button>
            </div>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="rounded-[var(--radius-md)] border-2 border-dashed border-border-hairline bg-surface-subtle/50 p-5 text-center space-y-2">
            <input
              ref={importInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={(e) => void handleParseImportFile(e.target.files?.[0] || null)}
            />
            <FileSpreadsheet className="w-6 h-6 text-emerald-600 mx-auto" />
            <div className="text-xs text-ink-secondary">
              <button
                type="button"
                onClick={() => importInputRef.current?.click()}
                className="font-semibold text-indigo-700 hover:underline cursor-pointer"
              >
                Chọn file Excel / CSV
              </button>{' '}
              gồm cột <code className="font-mono">std.id vn</code> và các cột{' '}
              <code className="font-mono">decision NE</code>,{' '}
              <code className="font-mono">decision MAJOR</code>,{' '}
              <code className="font-mono">decision DO</code>,{' '}
              <code className="font-mono">decision REBACK</code>,{' '}
              <code className="font-mono">decision GRAD</code>.
            </div>
          </div>

          {importError && (
            <div className="flex items-start gap-2 rounded-[var(--radius-md)] border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{importError}</span>
            </div>
          )}

          {importResult && (
            <div className="flex items-start gap-2 rounded-[var(--radius-md)] border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-800">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Đã cập nhật <strong>{importResult.updated}</strong> sinh viên (gộp thêm nếu đã có QĐ cũ)
                {importResult.skipped > 0 ? ` · bỏ qua ${importResult.skipped}` : ''}
                {importResult.failedCount > 0 ? ` · lỗi ${importResult.failedCount}` : ''}.
                {(importResult.createdDecisions > 0 || importResult.mergedDecisions > 0) && (
                  <>
                    {' '}
                    Kho QĐ: tạo mới <strong>{importResult.createdDecisions}</strong>, gộp không trùng{' '}
                    <strong>{importResult.mergedDecisions}</strong>
                    {importResult.linkedNewPairs > 0
                      ? ` (+${importResult.linkedNewPairs} lượt gán SV mới)`
                      : ''}
                    .
                  </>
                )}
              </span>
            </div>
          )}

          {importPreview && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-ink-primary">{importPreview.fileName}:</span>
                <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 font-mono">
                  {importPreview.validRows.length} SV hợp lệ
                </span>
                <span className="text-ink-secondary font-mono text-[11px]">
                  NE: {importPreview.counts.ne} · MAJOR: {importPreview.counts.major} · DO:{' '}
                  {importPreview.counts.do} · REBACK: {importPreview.counts.reback} · GRAD:{' '}
                  {importPreview.counts.grad}
                </span>
              </div>

              {importPreview.unknownCodes.length > 0 && (
                <div className="rounded-[var(--radius-md)] border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
                  <strong>{importPreview.unknownCodes.length} mã SV không tồn tại</strong> trong{' '}
                  <code className="font-mono">core_students</code> (sẽ bị bỏ qua):{' '}
                  <span className="font-mono">
                    {importPreview.unknownCodes.slice(0, 10).join(', ')}
                    {importPreview.unknownCodes.length > 10 ? '…' : ''}
                  </span>
                </div>
              )}

              <div className="max-h-52 overflow-auto rounded-[var(--radius-md)] border border-border-hairline">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead className="sticky top-0 bg-surface-subtle border-b border-border-hairline font-semibold text-ink-secondary">
                    <tr>
                      <th className="px-2.5 py-1.5">std.id vn</th>
                      <th className="px-2.5 py-1.5">NE</th>
                      <th className="px-2.5 py-1.5">MAJOR</th>
                      <th className="px-2.5 py-1.5">DO</th>
                      <th className="px-2.5 py-1.5">REBACK</th>
                      <th className="px-2.5 py-1.5">GRAD</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-hairline font-mono">
                    {importPreview.validRows.slice(0, 30).map((r) => (
                      <tr key={r.student_code}>
                        <td className="px-2.5 py-1.5 font-semibold text-ink-primary">
                          {r.student_code}
                        </td>
                        <td className="px-2.5 py-1.5 text-ink-secondary">{r.decision_ne || '—'}</td>
                        <td className="px-2.5 py-1.5 text-ink-secondary">
                          {r.decision_major || '—'}
                        </td>
                        <td className="px-2.5 py-1.5 text-ink-secondary">{r.decision_do || '—'}</td>
                        <td className="px-2.5 py-1.5 text-ink-secondary">
                          {r.decision_reback || '—'}
                        </td>
                        <td className="px-2.5 py-1.5 text-ink-secondary">
                          {r.decision_graduated || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </ModalShell>
    </div>
  );
};
