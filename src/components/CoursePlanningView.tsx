import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Calendar,
  FileSpreadsheet,
  Download,
  Search,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  X,
  ChevronRight,
  ChevronDown,
  Plus,
  Layers,
  Table as TableIcon,
  List,
  Sparkles,
  GraduationCap,
  Info,
  Clock,
  ArrowUpDown,
  Trash2,
  Check,
  Users,
  ExternalLink,
  Ban,
  RotateCcw,
  Upload,
} from 'lucide-react';
import { Button, StatusBadge, ModalShell } from './ui';
import { useAuth } from './AuthGate';
import {
  fetchActiveAddedCourses,
  upsertAddedCourse,
  softDeleteAddedCourse,
  addedRecordToCustomCourse,
} from '../utils/addedCoursesService';
import {
  fetchClosedCoursesByTerm,
  closeCourseForTerm,
  reopenCourseForTerm,
  buildClosedUnitSet,
  isUnitClosedForTerm,
  filterOpenPlannedCourses,
  filterProgrammeMapByClosedUnits,
  normalizeTermCode,
} from '../utils/closedCoursesService';
import {
  Student,
  DatasetState,
  PlanningCourseColumn,
  PlanningCellResult,
  PlanningStudentRow,
  TreatType,
  CustomPlannedCourse,
  CourseInfo,
  ClosedCourseRecord,
} from '../types';
import { inferCourseLevel } from '../utils/courseLevel';
import {
  DEFAULT_OPERATIONAL_STATUSES,
  getStatusLabel,
  detectLatestIntake,
  getAvailablePlanningTerms,
  getPlannedCoursesForTerm,
  evaluateCoursePlanningMatrix,
  exportCoursePlanningToExcel,
  exportSingleCourseRosterToExcel,
  exportSingleCourseRosterToCsv,
  exportCourseListToExcel,
  formatTermToShortCode,
  deduceFaculty,
  collectVovPlannedCourses,
  ensureVovCoursesInCatalog,
  isVovCourse,
  TermOption,
} from '../utils/coursePlanning';
import {
  syncMinorCoursesIntoCatalog,
  getMinorDesignCoursesFromCatalog,
} from '../utils/minorRules';
import { formatSemester, compareSemesters } from '../utils/formatSemester';
import { parseSemToOrder } from '../utils/failedCourses';
import {
  parseReflectionExcelFile,
  computeReflectionMatchPreview,
  ParsedReflectionEnrollment,
} from '../utils/reflectionEnrollment';
import { getMajorDisplayName } from '../utils/mappingRules';
import {
  generateProgrammeMap,
  exportProgrammeMapToExcel,
  exportCohortStudentsToExcel,
  buildCohortStudentMap,
  getCohortLookupKey,
  isCohortIncludedWithStudents,
  ProgrammeMapSection,
  ProgrammeMapCohort,
} from '../utils/programmeMap';

interface MatrixCourseSubtotal {
  yes: number;
  elective: number;
}

interface MatrixIntakeGroup {
  key: string;
  intakeLabel: string;
  intakeOrder: number;
  rows: Array<{ row: PlanningStudentRow; stt: number }>;
  totalEarnedCPS: number;
  totalEffectiveCPS: number;
  totalYesSum: number;
  totalElectiveSum: number;
  courseSubtotals: Map<string, MatrixCourseSubtotal>;
}

interface MatrixMajorGroup {
  key: string;
  majorKey: string;
  intakes: MatrixIntakeGroup[];
  studentCount: number;
  totalEarnedCPS: number;
  totalEffectiveCPS: number;
  totalYesSum: number;
  totalElectiveSum: number;
  courseSubtotals: Map<string, MatrixCourseSubtotal>;
}

interface CoursePlanningViewProps {
  dataset: DatasetState;
  onSelectStudent?: (student: Student) => void;
  onSelectCourse?: (courseCode: string) => void;
  onUpdateCourseCatalog?: (updatedCatalog: Map<string, CourseInfo>) => void;
}

export const CoursePlanningView: React.FC<CoursePlanningViewProps> = ({
  dataset,
  onSelectStudent,
  onSelectCourse,
  onUpdateCourseCatalog,
}) => {
  // 1. Detect latest intake among operational students
  const detectedIntake = useMemo(() => {
    return detectLatestIntake(dataset.students, DEFAULT_OPERATIONAL_STATUSES);
  }, [dataset.students]);

  // Intake latest override option
  const [overrideIntake, setOverrideIntake] = useState<string>('');
  const activeIntakeCode = overrideIntake || detectedIntake.code;

  // 2. Planning term options
  const [includePastTerms, setIncludePastTerms] = useState<boolean>(false);
  const availableTerms = useMemo(() => {
    return getAvailablePlanningTerms(dataset.sequenceSheets, includePastTerms, 'Fall2026');
  }, [dataset.sequenceSheets, includePastTerms]);

  // Default selected term: Spring2027 or first available future term
  const defaultSelectedTerm = useMemo(() => {
    const s27 = availableTerms.find((t) => t.label === 'Spring2027');
    if (s27) return s27.label;
    const firstFuture = availableTerms.find((t) => !t.isPast);
    return firstFuture ? firstFuture.label : availableTerms[0]?.label || 'Spring2027';
  }, [availableTerms]);

  const [selectedTermLabel, setSelectedTermLabel] = useState<string>(defaultSelectedTerm);

  // Selected term info
  const selectedTerm = useMemo(() => {
    return availableTerms.find((t) => t.label === selectedTermLabel) || availableTerms[0] || {
      label: 'Spring2027',
      dateCode: 'Jan-27',
      fullDate: '2027-01-01',
      order: 2027 * 12 + 1,
      isPast: false,
    };
  }, [availableTerms, selectedTermLabel]);

  // Short formatted code for current planning term (e.g. 'Jan27', 'May27', 'Sep27')
  const currentOccurFormatted = useMemo(() => {
    return formatTermToShortCode(selectedTerm.dateCode || selectedTerm.label);
  }, [selectedTerm]);

  // 3. Operational student status filters: default ticks INTAKE COURSE, DEFER, Waiting for B2; unticks "Waiting for conditions"
  const [selectedStatuses, setSelectedStatuses] = useState<Set<string>>(
    new Set(['INTAKE COURSE', 'DEFER', 'Waiting for B2'])
  );
  const [showAdvancedStatuses, setShowAdvancedStatuses] = useState<boolean>(false);

  // 4. Secondary filters
  const [majorFilter, setMajorFilter] = useState<string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL'); // ALL, CORE, MAJOR, ELECTIVE
  const [facultyFilter, setFacultyFilter] = useState<string>('ALL'); // ALL, CS, BUS, MCMN
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [onlyWithYes, setOnlyWithYes] = useState<boolean>(false);
  const [showIneligibleCells, setShowIneligibleCells] = useState<boolean>(true);
  const [lowEnrollmentThreshold, setLowEnrollmentThreshold] = useState<number>(10);

  // View modes: 'matrix' vs 'roster' vs 'programme-map'
  const [viewMode, setViewMode] = useState<'matrix' | 'roster' | 'programme-map'>('matrix');
  const [pmCourseFilter, setPmCourseFilter] = useState<string>('ALL');
  const [pmSearchQuery, setPmSearchQuery] = useState<string>('');
  const [pmOnlyWithStudents, setPmOnlyWithStudents] = useState<boolean>(false);
  const [pmExportMenuOpen, setPmExportMenuOpen] = useState<boolean>(false);
  const pmExportMenuRef = useRef<HTMLDivElement | null>(null);
  const [matrixExportMenuOpen, setMatrixExportMenuOpen] = useState<boolean>(false);
  const matrixExportMenuRef = useRef<HTMLDivElement | null>(null);
  const [isReflectionModalOpen, setIsReflectionModalOpen] = useState<boolean>(false);
  const [reflectionParsed, setReflectionParsed] = useState<ParsedReflectionEnrollment | null>(null);
  const [reflectionError, setReflectionError] = useState<string>('');
  const [isParsingReflection, setIsParsingReflection] = useState<boolean>(false);
  const [isExportingReflection, setIsExportingReflection] = useState<boolean>(false);
  const reflectionFileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedCohortModal, setSelectedCohortModal] = useState<{
    cohort: ProgrammeMapCohort;
    courseTitle: string;
  } | null>(null);
  const [cohortModalSearch, setCohortModalSearch] = useState<string>('');

  // Matrix 2-level outline grouping collapse state (default empty => all expanded)
  const [collapsedMatrixGroups, setCollapsedMatrixGroups] = useState<Set<string>>(() => new Set());

  // Auth context for created_by attribution
  const auth = useAuth();

  // Canonical term code for per-term Close Subj. persistence (e.g. 'Jan-27', 'May-27', 'Sep-26')
  const activeTermCode = useMemo(
    () => normalizeTermCode(selectedTerm.dateCode || selectedTerm.label),
    [selectedTerm.dateCode, selectedTerm.label]
  );

  // Per-term closed subjects state (loaded from Supabase on mount / term change)
  const [closedCourses, setClosedCourses] = useState<ClosedCourseRecord[]>([]);
  const [closedCoursesLoading, setClosedCoursesLoading] = useState<boolean>(false);
  const [closeModalCourse, setCloseModalCourse] = useState<PlanningCourseColumn | null>(null);
  const [reopenModalCourse, setReopenModalCourse] = useState<PlanningCourseColumn | null>(null);
  const [isSubmittingCloseAction, setIsSubmittingCloseAction] = useState<boolean>(false);
  const [closeActionError, setCloseActionError] = useState<string>('');

  // Custom courses added by academic planner (supports both sequence and off-sequence)
  const [customCourses, setCustomCourses] = useState<CustomPlannedCourse[]>([]);
  const [isAddCourseModalOpen, setIsAddCourseModalOpen] = useState<boolean>(false);
  const [addCourseType, setAddCourseType] = useState<'sequence' | 'off_sequence'>('sequence');
  const [seqCourseInput, setSeqCourseInput] = useState<string>('');
  const [offSeqCode, setOffSeqCode] = useState<string>('');
  const [offSeqName, setOffSeqName] = useState<string>('');
  const [offSeqFaculty, setOffSeqFaculty] = useState<'CS' | 'BUS' | 'MCMN' | 'MN-MMDESV' | ''>('');
  const [offSeqRequisites, setOffSeqRequisites] = useState<string>('');
  const [offSeqCps, setOffSeqCps] = useState<number>(12.5);
  const [offSeqNote, setOffSeqNote] = useState<string>('');
  const [addCourseError, setAddCourseError] = useState<string>('');
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [toastVariant, setToastVariant] = useState<'success' | 'error'>('success');

  const showToast = (msg: string, variant: 'success' | 'error' = 'success') => {
    setToastVariant(variant);
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3500);
  };

  // Fetch per-term closed subjects from Supabase whenever activeTermCode changes
  useEffect(() => {
    let isCancelled = false;
    setClosedCourses([]);
    if (!activeTermCode) return;

    setClosedCoursesLoading(true);
    fetchClosedCoursesByTerm(activeTermCode)
      .then((res) => {
        if (isCancelled) return;
        setClosedCourses(res.records);
      })
      .catch((err) => {
        if (isCancelled) return;
        console.warn('Lỗi tải danh sách môn đã đóng từ Supabase:', err);
        setClosedCourses([]);
      })
      .finally(() => {
        if (!isCancelled) {
          setClosedCoursesLoading(false);
        }
      });

    return () => {
      isCancelled = true;
    };
  }, [activeTermCode]);

  const closedUnitSet = useMemo(() => buildClosedUnitSet(closedCourses), [closedCourses]);

  // Fetch active global pool of added_courses from Supabase on mount
  useEffect(() => {
    let isMounted = true;
    fetchActiveAddedCourses()
      .then((records) => {
        if (!isMounted) return;
        if (records && records.length > 0) {
          const poolCourses = records.map(addedRecordToCustomCourse);
          setCustomCourses((prev) => {
            const map = new Map<string, CustomPlannedCourse>();
            // Add pool courses first
            for (const pc of poolCourses) {
              map.set(pc.code, pc);
            }
            // Preserve any existing session custom courses
            for (const c of prev) {
              map.set(c.code, c);
            }
            return Array.from(map.values());
          });

          // Ensure any pool courses are present in shared dataset.courseCatalog
          const updatedCatalog = new Map(dataset.courseCatalog);
          let hasDiff = false;
          for (const pc of poolCourses) {
            if (!updatedCatalog.has(pc.code) || !updatedCatalog.get(pc.code)?.isAdded) {
              updatedCatalog.set(pc.code, {
                code: pc.code,
                name: pc.name,
                requisites: pc.requisites || 'None',
                faculty: pc.faculty || 'CS',
                cps: pc.cps || 12.5,
                type: pc.type || 'Elective',
                isAdded: true,
                sourceType: 'off_sequence',
              });
              hasDiff = true;
            }
          }
          if (hasDiff) {
            onUpdateCourseCatalog?.(updatedCatalog);
          }
        }
      })
      .catch((err) => {
        console.warn('Lỗi tải pool added_courses từ Supabase:', err);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  // Close Programme Map export menu on outside click or Escape
  useEffect(() => {
    if (!pmExportMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (pmExportMenuRef.current && !pmExportMenuRef.current.contains(e.target as Node)) {
        setPmExportMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPmExportMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [pmExportMenuOpen]);

  // Close Matrix Export menu on outside click or Escape
  useEffect(() => {
    if (!matrixExportMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (matrixExportMenuRef.current && !matrixExportMenuRef.current.contains(e.target as Node)) {
        setMatrixExportMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMatrixExportMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [matrixExportMenuOpen]);

  // Active selected course code for Roster View (persists across clicks, never triggers popup)
  const [selectedRosterCourseCode, setSelectedRosterCourseCode] = useState<string>('');

  // Course search inside Roster View left panel
  const [rosterCourseSearch, setRosterCourseSearch] = useState<string>('');

  // Filter mode inside Roster View right panel: 'YES' | 'ELECTIVE' | 'RETAKE' | 'NO' | 'ALL'
  const [rosterFilterMode, setRosterFilterMode] = useState<'YES' | 'ELECTIVE' | 'RETAKE' | 'NO' | 'ALL'>('YES');

  // Treat filter inside Roster View right panel: 'ALL' | 'Core' | 'Major' | 'Elective' | 'OJT' | 'VOV'
  const [rosterTreatFilter, setRosterTreatFilter] = useState<'ALL' | 'Core' | 'Major' | 'Elective' | 'OJT' | 'VOV'>('ALL');

  // Treat sort inside Roster View: 'NONE' | 'ASC' | 'DESC'
  const [rosterTreatSort, setRosterTreatSort] = useState<'NONE' | 'ASC' | 'DESC'>('NONE');

  // Intake sort inside Roster View: 'NONE' | 'ASC' | 'DESC'
  const [rosterIntakeSort, setRosterIntakeSort] = useState<'NONE' | 'ASC' | 'DESC'>('NONE');

  // Plan done sort inside Roster View: 'NONE' | 'ASC' | 'DESC'
  const [rosterPlanDoneSort, setRosterPlanDoneSort] = useState<'NONE' | 'ASC' | 'DESC'>('NONE');

  // Soonest after sort inside Roster View: 'NONE' | 'ASC' | 'DESC'
  const [rosterSoonestSort, setRosterSoonestSort] = useState<'NONE' | 'ASC' | 'DESC'>('NONE');

  // Current occur sort inside Roster View: 'NONE' | 'ASC' | 'DESC'
  const [rosterCurrentOccurSort, setRosterCurrentOccurSort] = useState<'NONE' | 'ASC' | 'DESC'>('NONE');

  // CPS sort inside Roster View: 'NONE' | 'ASC' | 'DESC'
  const [rosterCpsSort, setRosterCpsSort] = useState<'NONE' | 'ASC' | 'DESC'>('NONE');

  // Course detail modal state (strictly for popup info modal, completely decoupled from active roster course)
  const [courseDetailModalCourse, setCourseDetailModalCourse] = useState<PlanningCourseColumn | null>(null);

  // Merge custom courses into effective course catalog so prerequisite checker, treat evaluator
  // and detail modals have full info (code, name, requisites, cps, faculty)
  const effectiveCourseCatalog = useMemo(() => {
    const merged = new Map(dataset.courseCatalog);
    for (const c of customCourses) {
      const code = c.code.trim().toUpperCase();
      const existing = merged.get(code);
      merged.set(code, {
        code,
        name: c.name || existing?.name || code,
        faculty: c.faculty || existing?.faculty || deduceFaculty(code),
        type: c.sourceType === 'off_sequence' ? 'Elective' : (c.type || existing?.type || 'Core'),
        cps: c.cps || existing?.cps || 12.5,
        requisites: (!c.requisites || c.requisites.trim().toUpperCase() === 'NONE')
          ? (existing?.requisites || 'None')
          : c.requisites.trim(),
      });
    }
    syncMinorCoursesIntoCatalog(merged, dataset.minorRows);
    ensureVovCoursesInCatalog(merged, dataset.allTranscripts, dataset.exemptions);
    return merged;
  }, [dataset.courseCatalog, dataset.minorRows, customCourses, dataset.allTranscripts, dataset.exemptions]);

  // 5. Extract planned courses for selected term
  const activeIntakeOrder = useMemo(() => {
    // If override set, find order or approximate
    const match = activeIntakeCode.match(/(Jan|May|Sep)[^\d]*(\d{2})/i);
    if (match) {
      const month = match[1].toLowerCase() === 'jan' ? 1 : match[1].toLowerCase() === 'may' ? 5 : 9;
      const year = 2000 + parseInt(match[2], 10);
      return year * 12 + month;
    }
    return detectedIntake.order;
  }, [activeIntakeCode, detectedIntake]);

  const rawPlannedCourses = useMemo(() => {
    const planned = getPlannedCoursesForTerm(
      dataset.sequenceSheets,
      selectedTerm.dateCode,
      activeIntakeOrder,
      effectiveCourseCatalog,
      customCourses
    );

    // Minor MN-MMDESV design courses read dynamically from Minor sheet
    const existing = new Set(planned.map((p) => p.code.toUpperCase()));
    const dynamicDesignCourses = getMinorDesignCoursesFromCatalog(dataset.minorsCatalog);

    for (const dco of dynamicDesignCourses) {
      const code = dco.code.toUpperCase();
      if (!existing.has(code)) {
        planned.push({
          code,
          name: dco.name,
          faculty: 'MN-MMDESV',
          cps: dco.cps || 12.5,
          type: dco.type || 'Elective-minor',
          category: 'ELECTIVE',
          requisites: dco.requisites || 'None',
          sheetSources: ['Minor MN-MMDESV'],
          sourceType: 'off_sequence',
          totalYesCount: 0,
          electiveCount: 0,
          retakeCount: 0,
          sequenceCount: 0,
          totalNoCount: 0,
          doneCount: 0,
          studyingCount: 0,
        });
        existing.add(code);
      }
    }

    // Vovinam (VOV*) courses from student transcripts / exemptions / catalog (0 CPS)
    const vovColumns = collectVovPlannedCourses(
      dataset.allTranscripts,
      dataset.exemptions,
      effectiveCourseCatalog,
      existing
    );
    for (const vovCol of vovColumns) {
      planned.push(vovCol);
      existing.add(vovCol.code);
    }

    return planned;
  }, [
    dataset.sequenceSheets,
    dataset.minorsCatalog,
    selectedTerm.dateCode,
    activeIntakeOrder,
    effectiveCourseCatalog,
    customCourses,
    dataset.allTranscripts,
    dataset.exemptions,
  ]);

  // Programme Map sections for selected term (includes cohorts up to Kỳ tổ chức / selectedTerm, i.e. latest + 1)
  // Filtered through the single closed-unit filter point so closed units are removed from every cohort in the term.
  const rawProgrammeMapSections = useMemo(() => {
    return generateProgrammeMap(
      dataset.sequenceSheets,
      effectiveCourseCatalog,
      selectedTerm.dateCode,
      selectedTerm.order || activeIntakeOrder + 4
    );
  }, [dataset.sequenceSheets, effectiveCourseCatalog, selectedTerm.dateCode, selectedTerm.order, activeIntakeOrder]);

  const programmeMapSections = useMemo(() => {
    return filterProgrammeMapByClosedUnits(rawProgrammeMapSections, closedUnitSet);
  }, [rawProgrammeMapSections, closedUnitSet]);

  // Students grouped by cohort (sheetCode::intakeCode), respecting operational status filter
  const cohortStudentsMap = useMemo(() => {
    return buildCohortStudentMap(dataset.students, selectedStatuses);
  }, [dataset.students, selectedStatuses]);

  const { pmTotalCohorts, pmCohortsWithStudentsCount } = useMemo(() => {
    let total = 0;
    let withStudents = 0;
    for (const sec of programmeMapSections) {
      for (const cohort of sec.cohorts) {
        total++;
        if (isCohortIncludedWithStudents(cohort, cohortStudentsMap, activeIntakeOrder)) {
          withStudents++;
        }
      }
    }
    return { pmTotalCohorts: total, pmCohortsWithStudentsCount: withStudents };
  }, [programmeMapSections, cohortStudentsMap, activeIntakeOrder]);

  const visibleProgrammeMapSections = useMemo(() => {
    const q = pmSearchQuery.trim().toLowerCase();
    return programmeMapSections
      .filter((sec) => pmCourseFilter === 'ALL' || sec.courseShort === pmCourseFilter)
      .map((sec) => {
        const filteredCohorts = sec.cohorts
          .map((cohort) => {
            const studentsInCohort =
              cohortStudentsMap.get(getCohortLookupKey(cohort.sheetCode, cohort.intakeCode)) || [];
            if (
              pmOnlyWithStudents &&
              !isCohortIncludedWithStudents(cohort, cohortStudentsMap, activeIntakeOrder)
            ) {
              return null;
            }
            const filteredItems = cohort.items.filter((item) => {
              if (!q) return true;
              return (
                item.unitCode.toLowerCase().includes(q) ||
                item.unitName.toLowerCase().includes(q) ||
                cohort.cohortKey.toLowerCase().includes(q) ||
                cohort.cohortKey.replace('-', '').toLowerCase().includes(q) ||
                cohort.majorFullName.toLowerCase().includes(q)
              );
            });
            if (filteredItems.length === 0) return null;
            return {
              cohort,
              filteredItems,
              studentsInCohort,
            };
          })
          .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

        return {
          ...sec,
          filteredCohorts,
        };
      })
      .filter((sec) => sec.filteredCohorts.length > 0);
  }, [programmeMapSections, pmCourseFilter, pmOnlyWithStudents, pmSearchQuery, cohortStudentsMap, activeIntakeOrder]);

  // Filter courses by faculty & category
  const filteredPlannedCourses = useMemo(() => {
    return rawPlannedCourses.filter((c) => {
      if (facultyFilter === 'ADDED') {
        const isOffSeq =
          c.sourceType === 'off_sequence' ||
          c.sheetSources.some((s) => s.includes('Ngoài sequence') || s.includes('Bổ sung thủ công'));
        if (!isOffSeq) return false;
      } else if (facultyFilter === 'MN-MMDESV') {
        const isDcoOrMmdesv =
          c.faculty === 'MN-MMDESV' ||
          c.code.startsWith('DCO') ||
          c.sheetSources.some((s) => s.includes('MN-MMDESV'));
        if (!isDcoOrMmdesv) return false;
      } else if (facultyFilter === 'VOV') {
        const isVov = c.faculty === 'VOV' || c.code.startsWith('VOV');
        if (!isVov) return false;
      } else if (facultyFilter !== 'ALL' && c.faculty !== facultyFilter) {
        return false;
      }

      if (categoryFilter !== 'ALL' && c.category !== categoryFilter) return false;
      return true;
    });
  }, [rawPlannedCourses, facultyFilter, categoryFilter]);

  // Single filter point: exclude courses closed for the active term from Matrix, Excel Export, and KPIs
  const operationalPlannedCourses = useMemo(() => {
    return filterOpenPlannedCourses(filteredPlannedCourses, closedUnitSet);
  }, [filteredPlannedCourses, closedUnitSet]);

  // 6. Evaluate full planning matrix (OPEN courses only -> feeds Matrix, Excel Export, KPIs)
  const { rows, columns, summary } = useMemo(() => {
    return evaluateCoursePlanningMatrix(
      dataset.students,
      operationalPlannedCourses,
      dataset.transcriptsByStudent,
      dataset.preTermFails,
      effectiveCourseCatalog,
      dataset.sequenceSheets,
      {
        statusFilter: selectedStatuses,
        majorFilter,
        searchQuery,
        onlyWithYes,
        showIneligibleCells,
        exemptionsByStudent: dataset.exemptionsByStudent,
        targetTermOrder: selectedTerm.order,
        targetTermLabel: selectedTerm.label,
        targetTermDateCode: selectedTerm.dateCode,
      }
    );
  }, [
    dataset.students,
    operationalPlannedCourses,
    dataset.transcriptsByStudent,
    dataset.preTermFails,
    effectiveCourseCatalog,
    dataset.sequenceSheets,
    dataset.exemptionsByStudent,
    selectedStatuses,
    majorFilter,
    searchQuery,
    onlyWithYes,
    showIneligibleCells,
    selectedTerm.order,
    selectedTerm.label,
    selectedTerm.dateCode,
  ]);

  // Roster evaluation preserves ALL courses (open + closed) so closed units remain visible in Danh sách môn for inspection & Re-open
  const rosterEvaluation = useMemo(() => {
    if (closedUnitSet.size === 0 || viewMode !== 'roster') {
      return { rows, columns };
    }
    const res = evaluateCoursePlanningMatrix(
      dataset.students,
      filteredPlannedCourses,
      dataset.transcriptsByStudent,
      dataset.preTermFails,
      effectiveCourseCatalog,
      dataset.sequenceSheets,
      {
        statusFilter: selectedStatuses,
        majorFilter,
        searchQuery,
        onlyWithYes,
        showIneligibleCells,
        exemptionsByStudent: dataset.exemptionsByStudent,
        targetTermOrder: selectedTerm.order,
        targetTermLabel: selectedTerm.label,
        targetTermDateCode: selectedTerm.dateCode,
      }
    );
    return { rows: res.rows, columns: res.columns };
  }, [
    closedUnitSet.size,
    viewMode,
    rows,
    columns,
    dataset.students,
    filteredPlannedCourses,
    dataset.transcriptsByStudent,
    dataset.preTermFails,
    effectiveCourseCatalog,
    dataset.sequenceSheets,
    dataset.exemptionsByStudent,
    selectedStatuses,
    majorFilter,
    searchQuery,
    onlyWithYes,
    showIneligibleCells,
    selectedTerm.order,
    selectedTerm.label,
    selectedTerm.dateCode,
  ]);

  const rosterColumns = rosterEvaluation.columns;
  const rosterRows = rosterEvaluation.rows;

  // Build 2-level Matrix group tree (Level 1: Ngành -> Level 2: Intake -> Level 3: SV)
  const { groupedMatrixTree, allMatrixGroupKeys } = useMemo<{
    groupedMatrixTree: MatrixMajorGroup[];
    allMatrixGroupKeys: string[];
  }>(() => {
    const majorMap = new Map<string, Map<string, { intakeOrder: number; rows: PlanningStudentRow[] }>>();

    for (const r of rows) {
      const majorKey = r.majorSheetCode ? r.majorSheetCode : 'Chưa map ngành';
      const rawIntake = (r.student.intake_course || r.student.intake || '').trim();
      const formattedIntake = rawIntake ? formatSemester(rawIntake) : '';
      const intakeLabel = formattedIntake
        ? (formattedIntake.toLowerCase().startsWith('intake') ? formattedIntake : `Intake ${formattedIntake}`)
        : 'Không rõ intake';
      const intakeOrder = formattedIntake
        ? (parseSemToOrder(formattedIntake)?.order ?? parseSemToOrder(rawIntake)?.order ?? Number.MAX_SAFE_INTEGER - 1)
        : Number.MAX_SAFE_INTEGER;

      let intakeMap = majorMap.get(majorKey);
      if (!intakeMap) {
        intakeMap = new Map();
        majorMap.set(majorKey, intakeMap);
      }

      let bucket = intakeMap.get(intakeLabel);
      if (!bucket) {
        bucket = { intakeOrder, rows: [] };
        intakeMap.set(intakeLabel, bucket);
      }
      bucket.rows.push(r);
    }

    const sortedMajors = Array.from(majorMap.entries()).sort(([a], [b]) => {
      if (a === 'Chưa map ngành' && b !== 'Chưa map ngành') return 1;
      if (b === 'Chưa map ngành' && a !== 'Chưa map ngành') return -1;
      return a.localeCompare(b);
    });

    const tree: MatrixMajorGroup[] = [];
    const allKeys: string[] = [];
    let runningStt = 1;

    for (const [majorKey, intakeMap] of sortedMajors) {
      const majorGroupKey = `ng:${majorKey}`;
      allKeys.push(majorGroupKey);

      const sortedIntakes = Array.from(intakeMap.entries()).sort(([labelA, a], [labelB, b]) => {
        if (a.intakeOrder !== b.intakeOrder) return a.intakeOrder - b.intakeOrder;
        return labelA.localeCompare(labelB);
      });

      const intakes: MatrixIntakeGroup[] = [];
      let majorStudentCount = 0;
      let majorEarnedCPS = 0;
      let majorEffectiveCPS = 0;
      let majorYesSum = 0;
      let majorElectiveSum = 0;
      const majorCourseSubtotals = new Map<string, MatrixCourseSubtotal>();

      for (const col of columns) {
        majorCourseSubtotals.set(col.code, { yes: 0, elective: 0 });
      }

      for (const [intakeLabel, bucket] of sortedIntakes) {
        const intakeGroupKey = `in:${majorKey}|${intakeLabel}`;
        allKeys.push(intakeGroupKey);

        let intakeEarnedCPS = 0;
        let intakeEffectiveCPS = 0;
        let intakeYesSum = 0;
        let intakeElectiveSum = 0;
        const intakeCourseSubtotals = new Map<string, MatrixCourseSubtotal>();

        for (const col of columns) {
          intakeCourseSubtotals.set(col.code, { yes: 0, elective: 0 });
        }

        const numberedRows: Array<{ row: PlanningStudentRow; stt: number }> = [];

        for (const r of bucket.rows) {
          numberedRows.push({ row: r, stt: runningStt++ });
          const eff = r.effectiveCPS ?? (r.earnedCPS + (r.studyingCPS || 0));
          intakeEarnedCPS += r.earnedCPS;
          intakeEffectiveCPS += eff;
          intakeYesSum += r.totalYesCount;
          intakeElectiveSum += r.totalElectiveCount || 0;

          for (const col of columns) {
            const cell = r.cells.get(col.code);
            if (!cell) continue;
            if (cell.status === 'YES') {
              const sub = intakeCourseSubtotals.get(col.code);
              if (sub) sub.yes += 1;
            } else if (cell.status === 'ELECTIVE') {
              const sub = intakeCourseSubtotals.get(col.code);
              if (sub) sub.elective += 1;
            }
          }
        }

        intakes.push({
          key: intakeGroupKey,
          intakeLabel,
          intakeOrder: bucket.intakeOrder,
          rows: numberedRows,
          totalEarnedCPS: intakeEarnedCPS,
          totalEffectiveCPS: intakeEffectiveCPS,
          totalYesSum: intakeYesSum,
          totalElectiveSum: intakeElectiveSum,
          courseSubtotals: intakeCourseSubtotals,
        });

        majorStudentCount += numberedRows.length;
        majorEarnedCPS += intakeEarnedCPS;
        majorEffectiveCPS += intakeEffectiveCPS;
        majorYesSum += intakeYesSum;
        majorElectiveSum += intakeElectiveSum;

        for (const col of columns) {
          const intakeSub = intakeCourseSubtotals.get(col.code);
          const majorSub = majorCourseSubtotals.get(col.code);
          if (intakeSub && majorSub) {
            majorSub.yes += intakeSub.yes;
            majorSub.elective += intakeSub.elective;
          }
        }
      }

      tree.push({
        key: majorGroupKey,
        majorKey,
        intakes,
        studentCount: majorStudentCount,
        totalEarnedCPS: majorEarnedCPS,
        totalEffectiveCPS: majorEffectiveCPS,
        totalYesSum: majorYesSum,
        totalElectiveSum: majorElectiveSum,
        courseSubtotals: majorCourseSubtotals,
      });
    }

    return { groupedMatrixTree: tree, allMatrixGroupKeys: allKeys };
  }, [rows, columns]);

  const handleToggleMatrixGroup = (groupKey: string) => {
    setCollapsedMatrixGroups((prev) => {
      const next = new Set(prev);
      if (next.has(groupKey)) {
        next.delete(groupKey);
      } else {
        next.add(groupKey);
      }
      return next;
    });
  };

  const handleExpandAllMatrixGroups = () => {
    setCollapsedMatrixGroups(new Set());
  };

  const handleCollapseAllMatrixGroups = () => {
    setCollapsedMatrixGroups(new Set(allMatrixGroupKeys));
  };

  // Active selected course in the Roster view:
  // Maintains user selection (including closed courses in Danh sách môn); defaults smoothly to first column
  const activeSelectedCourse = useMemo(() => {
    if (rosterColumns.length === 0) return null;
    if (selectedRosterCourseCode) {
      const found = rosterColumns.find((c) => c.code === selectedRosterCourseCode);
      if (found) return found;
    }
    return rosterColumns[0] || null;
  }, [selectedRosterCourseCode, rosterColumns]);

  // Filtered and sorted students for the active roster course
  const filteredAndSortedRosterRows = useMemo(() => {
    if (!activeSelectedCourse) return [];
    const code = activeSelectedCourse.code;

    let list = rosterRows.filter((r) => {
      const cell = r.cells.get(code);
      if (!cell) return false;

      if (rosterFilterMode === 'YES') {
        if (cell.status !== 'YES') return false;
      } else if (rosterFilterMode === 'ELECTIVE') {
        if (cell.status !== 'ELECTIVE') return false;
      } else if (rosterFilterMode === 'RETAKE') {
        if (!(cell.status === 'YES' && cell.reasonType === 'RETAKE')) return false;
      } else if (rosterFilterMode === 'NO') {
        if (cell.status !== 'NO') return false;
      } else if (rosterFilterMode === 'ALL') {
        if (cell.status === 'IRRELEVANT') return false;
      }

      // Treat filter
      if (rosterTreatFilter !== 'ALL') {
        const t = cell.treat || '—';
        if (t !== rosterTreatFilter) return false;
      }

      return true;
    });

    if (rosterTreatSort === 'ASC') {
      list = [...list].sort((a, b) => {
        const tA = a.cells.get(code)?.treat || '—';
        const tB = b.cells.get(code)?.treat || '—';
        return tA.localeCompare(tB);
      });
    } else if (rosterTreatSort === 'DESC') {
      list = [...list].sort((a, b) => {
        const tA = a.cells.get(code)?.treat || '—';
        const tB = b.cells.get(code)?.treat || '—';
        return tB.localeCompare(tA);
      });
    } else if (rosterIntakeSort === 'ASC') {
      list = [...list].sort((a, b) => {
        const iA = a.student.intake_course || a.student.intake || '';
        const iB = b.student.intake_course || b.student.intake || '';
        return compareSemesters(iA, iB);
      });
    } else if (rosterIntakeSort === 'DESC') {
      list = [...list].sort((a, b) => {
        const iA = a.student.intake_course || a.student.intake || '';
        const iB = b.student.intake_course || b.student.intake || '';
        return compareSemesters(iB, iA);
      });
    } else if (rosterPlanDoneSort === 'ASC') {
      list = [...list].sort((a, b) => {
        const pA = a.cells.get(code)?.planDone || a.planDone || '';
        const pB = b.cells.get(code)?.planDone || b.planDone || '';
        return compareSemesters(pA, pB);
      });
    } else if (rosterPlanDoneSort === 'DESC') {
      list = [...list].sort((a, b) => {
        const pA = a.cells.get(code)?.planDone || a.planDone || '';
        const pB = b.cells.get(code)?.planDone || b.planDone || '';
        return compareSemesters(pB, pA);
      });
    } else if (rosterCurrentOccurSort === 'DESC') {
      list = [...list].sort((a, b) => {
        const pA = a.cells.get(code)?.isCurrentRightPathway ? 1 : 0;
        const pB = b.cells.get(code)?.isCurrentRightPathway ? 1 : 0;
        return pB - pA;
      });
    } else if (rosterCurrentOccurSort === 'ASC') {
      list = [...list].sort((a, b) => {
        const pA = a.cells.get(code)?.isCurrentRightPathway ? 1 : 0;
        const pB = b.cells.get(code)?.isCurrentRightPathway ? 1 : 0;
        return pA - pB;
      });
    } else if (rosterSoonestSort === 'ASC') {
      list = [...list].sort((a, b) => {
        const sA = a.cells.get(code)?.soonestAfter || '—';
        const sB = b.cells.get(code)?.soonestAfter || '—';
        return sA.localeCompare(sB);
      });
    } else if (rosterSoonestSort === 'DESC') {
      list = [...list].sort((a, b) => {
        const sA = a.cells.get(code)?.soonestAfter || '—';
        const sB = b.cells.get(code)?.soonestAfter || '—';
        return sB.localeCompare(sA);
      });
    } else if (rosterCpsSort === 'ASC') {
      list = [...list].sort((a, b) => {
        const cA = a.effectiveCPS ?? (a.earnedCPS + (a.studyingCPS || 0));
        const cB = b.effectiveCPS ?? (b.earnedCPS + (b.studyingCPS || 0));
        return cA - cB;
      });
    } else if (rosterCpsSort === 'DESC') {
      list = [...list].sort((a, b) => {
        const cA = a.effectiveCPS ?? (a.earnedCPS + (a.studyingCPS || 0));
        const cB = b.effectiveCPS ?? (b.earnedCPS + (b.studyingCPS || 0));
        return cB - cA;
      });
    }

    return list;
  }, [rosterRows, activeSelectedCourse, rosterFilterMode, rosterTreatFilter, rosterTreatSort, rosterIntakeSort, rosterPlanDoneSort, rosterCurrentOccurSort, rosterSoonestSort, rosterCpsSort]);

  // Precompute Intake breakdown for YES students for each planned course (including closed courses in Roster)
  const courseYesIntakeMap = useMemo(() => {
    const map = new Map<string, { summaryText: string; fullText: string; count: number }>();

    for (const col of rosterColumns) {
      const intakeCountMap = new Map<string, number>();
      let totalYes = 0;

      for (const r of rosterRows) {
        const cell = r.cells.get(col.code);
        if (cell && cell.status === 'YES') {
          totalYes++;
          const rawIntake = r.student.intake_course || r.student.intake;
          const intakeLabel = (rawIntake && rawIntake.trim()) ? formatSemester(rawIntake.trim()) : 'Không rõ';
          intakeCountMap.set(intakeLabel, (intakeCountMap.get(intakeLabel) || 0) + 1);
        }
      }

      if (totalYes === 0 || intakeCountMap.size === 0) {
        map.set(col.code, { summaryText: '—', fullText: '—', count: 0 });
        continue;
      }

      // Sort by student count descending, then semester chronological
      const sorted = Array.from(intakeCountMap.entries()).sort((a, b) => {
        if (b[1] !== a[1]) return b[1] - a[1];
        return compareSemesters(a[0], b[0]);
      });

      const items = sorted.map(([label, cnt]) => `${label} (${cnt})`);
      const fullText = items.join(', ');

      // Summary text: up to 3 items, then +N khác
      let summaryText = fullText;
      if (items.length > 3) {
        const shown = items.slice(0, 3).join(', ');
        summaryText = `${shown}, +${items.length - 3} khác`;
      }

      map.set(col.code, { summaryText, fullText, count: totalYes });
    }

    return map;
  }, [rosterColumns, rosterRows]);

  // Top courses by YES count
  const topCourses = useMemo(() => {
    return [...columns].sort((a, b) => b.totalYesCount - a.totalYesCount).slice(0, 3);
  }, [columns]);

  // Courses with low enrollment warning (< threshold and > 0)
  const lowEnrollmentCourses = useMemo(() => {
    return columns.filter((c) => c.totalYesCount > 0 && c.totalYesCount < lowEnrollmentThreshold);
  }, [columns, lowEnrollmentThreshold]);

  // Handlers for status checkboxes
  const handleToggleStatus = (status: string) => {
    setSelectedStatuses((prev) => {
      const next = new Set(prev);
      if (next.has(status)) {
        next.delete(status);
      } else {
        next.add(status);
      }
      return next;
    });
  };

  const handleSelectAllOperational = () => {
    setSelectedStatuses(new Set(['INTAKE COURSE', 'DEFER', 'Waiting for B2']));
  };

  const handleSelectFaculty = (id: string) => {
    setFacultyFilter(id);
    if (id === 'VOV') {
      setSelectedStatuses((prev) => {
        if (prev.has('Intake Pre.Uni (GC)')) return prev;
        const next = new Set(prev);
        next.add('Intake Pre.Uni (GC)');
        return next;
      });
    }
  };

  // Handler to add custom course (supports both sequence and off-sequence)
  const handleAddCustomCourse = () => {
    setAddCourseError('');

    if (addCourseType === 'sequence') {
      const code = seqCourseInput.trim().toUpperCase();
      if (!code) {
        setAddCourseError('Vui lòng nhập mã môn học');
        return;
      }
      if (
        customCourses.some((c) => c.code === code) ||
        rawPlannedCourses.some((c) => c.code === code)
      ) {
        setAddCourseError(`Môn học "${code}" đã có trong danh sách kỳ ${formatSemester(selectedTerm.label)}`);
        return;
      }

      // Check if code exists in catalog or sequence
      const cat = dataset.courseCatalog.get(code);
      const name = cat?.name || code;
      const requisites = cat?.requisites || 'None';
      const faculty = cat?.faculty || deduceFaculty(code);
      const cps = cat?.cps || 12.5;
      const type = cat?.type || 'Core';

      const newEntry: CustomPlannedCourse = {
        code,
        name,
        requisites,
        sourceType: 'sequence',
        faculty,
        cps,
        type,
      };

      setCustomCourses((prev) => [...prev, newEntry]);
      setSelectedRosterCourseCode(code);
      setSeqCourseInput('');
      setAddCourseError('');
      setIsAddCourseModalOpen(false);
    } else {
      // Ngoài sequence
      const code = offSeqCode.trim().toUpperCase();
      const name = offSeqName.trim();
      const rawReq = offSeqRequisites.trim();
      const faculty = offSeqFaculty;
      const cps = Number(offSeqCps) || 12.5;
      const note = offSeqNote.trim();

      if (!code) {
        setAddCourseError('Vui lòng nhập Subject code (mã môn học)');
        return;
      }
      if (code.length < 3) {
        setAddCourseError('Mã môn học phải có ít nhất 3 ký tự');
        return;
      }
      if (!name) {
        setAddCourseError('Vui lòng nhập Subject name (tên môn học)');
        return;
      }
      if (!faculty) {
        setAddCourseError('Vui lòng chọn Khoa (CS, BUS, MCMN, hoặc MN-MMDESV)');
        return;
      }
      if (
        customCourses.some((c) => c.code === code) ||
        rawPlannedCourses.some((c) => c.code === code)
      ) {
        setAddCourseError(`Môn học "${code}" đã có trong danh sách kỳ ${formatSemester(selectedTerm.label)}`);
        return;
      }

      // Requisites normalization:
      // Empty, whitespace, or "NONE" (case-insensitive) -> "None"
      const requisites = (!rawReq || rawReq.toUpperCase() === 'NONE') ? 'None' : rawReq;

      const newEntry: CustomPlannedCourse = {
        code,
        name,
        requisites,
        sourceType: 'off_sequence',
        faculty,
        cps,
        type: 'Elective',
        note: note || undefined,
      };

      setCustomCourses((prev) => [...prev.filter((c) => c.code !== code), newEntry]);
      setSelectedRosterCourseCode(code);
      setRosterFilterMode('ELECTIVE'); // Off-sequence courses qualify students under Elective

      // Update shared dataset.courseCatalog
      const updatedCatalog = new Map(dataset.courseCatalog);
      updatedCatalog.set(code, {
        code,
        name,
        faculty,
        requisites,
        cps,
        level: inferCourseLevel(code),
        type: 'Elective',
        isAdded: true,
        sourceType: 'off_sequence',
      });
      onUpdateCourseCatalog?.(updatedCatalog);

      // Upsert into Supabase added_courses pool in background (optimistic)
      upsertAddedCourse({
        code,
        name,
        faculty,
        requisites,
        cps,
        type: 'Elective',
        category: 'ELECTIVE',
        note: note || null,
        suggested_term: selectedTerm.dateCode || null,
        created_by: auth.user?.id || null,
        created_by_email: auth.user?.email || null,
      }).catch((err) => {
        console.warn('Lỗi upsert added_courses:', err);
      });

      showToast(`Đã thêm môn ngoài lộ trình ${code} (${faculty}) vào pool và kỳ ${formatSemester(selectedTerm.label)}!`);

      setOffSeqCode('');
      setOffSeqName('');
      setOffSeqFaculty('');
      setOffSeqRequisites('');
      setOffSeqCps(12.5);
      setOffSeqNote('');
      setAddCourseError('');
      setIsAddCourseModalOpen(false);
    }
  };

  const handleRemoveCustomCourse = async (codeToRemove: string) => {
    const target = customCourses.find((c) => c.code === codeToRemove);
    const isOffSeq = target?.sourceType === 'off_sequence';

    // Optimistic removal from state
    setCustomCourses((prev) => prev.filter((c) => c.code !== codeToRemove));
    if (selectedRosterCourseCode === codeToRemove) {
      setSelectedRosterCourseCode('');
    }

    if (isOffSeq) {
      const updatedCatalog = new Map(dataset.courseCatalog);
      updatedCatalog.delete(codeToRemove);
      onUpdateCourseCatalog?.(updatedCatalog);

      try {
        await softDeleteAddedCourse(codeToRemove);
        showToast(`Đã xóa môn ${codeToRemove} khỏi pool môn ngoài lộ trình.`);
      } catch (err) {
        console.warn('Lỗi xóa added_courses:', err);
        showToast(`Đã gỡ môn ${codeToRemove} khỏi danh sách.`);
      }
    } else {
      showToast(`Đã gỡ môn ${codeToRemove} khỏi danh sách kỳ này.`);
    }
  };

  // Handler for full Excel Export (uses open-only columns & rows)
  const handleExportFullExcel = () => {
    setMatrixExportMenuOpen(false);
    exportCoursePlanningToExcel(columns, rows, selectedTerm.label, activeIntakeCode);
  };

  const reflectionMatchPreview = useMemo(() => {
    if (!reflectionParsed) return null;
    return computeReflectionMatchPreview(reflectionParsed, rows, columns);
  }, [reflectionParsed, rows, columns]);

  const handleSelectReflectionFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setReflectionError('');
    setIsParsingReflection(true);
    try {
      const parsed = await parseReflectionExcelFile(file);
      setReflectionParsed(parsed);
    } catch (err: any) {
      setReflectionParsed(null);
      setReflectionError(err?.message || 'Không thể đọc file Excel đã chọn.');
    } finally {
      setIsParsingReflection(false);
      e.target.value = '';
    }
  };

  const handleDownloadWithReflection = async () => {
    if (!reflectionParsed) return;
    setIsExportingReflection(true);
    setReflectionError('');
    try {
      await exportCoursePlanningToExcel(
        columns,
        rows,
        selectedTerm.label,
        activeIntakeCode,
        {
          enrollmentsByAuId: reflectionParsed.enrollmentsByAuId,
          fileName: reflectionParsed.fileName,
        }
      );
      setIsReflectionModalOpen(false);
      showToast(
        `Đã xuất file Excel kèm sheet Reflection (${reflectionMatchPreview?.matchedCellCount ?? 0} lượt enroll được đánh dấu 'x').`
      );
    } catch (err: any) {
      setReflectionError(err?.message || 'Có lỗi khi tạo file Excel.');
    } finally {
      setIsExportingReflection(false);
    }
  };

  // Handler for single course roster export
  const handleExportCourseRoster = (
    course: PlanningCourseColumn,
    sourceRows: PlanningStudentRow[] = rows
  ) => {
    exportSingleCourseRosterToExcel(course, sourceRows, selectedTerm.label);
  };

  // Confirm closing a subject for the active organization term
  const handleConfirmCloseCourse = async () => {
    if (!closeModalCourse) return;
    setIsSubmittingCloseAction(true);
    setCloseActionError('');

    const res = await closeCourseForTerm({
      termCode: activeTermCode,
      termLabel: selectedTerm.label,
      unitCode: closeModalCourse.code,
      unitName: closeModalCourse.name,
      closedBy: auth.user?.id || null,
      closedByEmail: auth.user?.email || null,
    });

    setIsSubmittingCloseAction(false);

    if (!res.success) {
      setCloseActionError(res.error || 'Không thể đóng môn học trong cơ sở dữ liệu.');
      showToast(`Lỗi khi đóng môn ${closeModalCourse.code}: ${res.error || 'Vui lòng kiểm tra bảng closed_courses trên Supabase.'}`, 'error');
      return;
    }

    const refreshed = await fetchClosedCoursesByTerm(activeTermCode);
    setClosedCourses(refreshed.records);
    const closedCode = closeModalCourse.code;
    setCloseModalCourse(null);
    showToast(`Đã đóng môn ${closedCode} cho kỳ ${formatSemester(selectedTerm.label || activeTermCode)}.`);
  };

  // Confirm re-opening a closed subject for the active organization term
  const handleConfirmReopenCourse = async () => {
    if (!reopenModalCourse) return;
    setIsSubmittingCloseAction(true);
    setCloseActionError('');

    const res = await reopenCourseForTerm({
      termCode: activeTermCode,
      unitCode: reopenModalCourse.code,
    });

    setIsSubmittingCloseAction(false);

    if (!res.success) {
      setCloseActionError(res.error || 'Không thể mở lại môn học trong cơ sở dữ liệu.');
      showToast(`Lỗi khi mở lại môn ${reopenModalCourse.code}: ${res.error || 'Vui lòng kiểm tra kết nối Supabase.'}`, 'error');
      return;
    }

    const refreshed = await fetchClosedCoursesByTerm(activeTermCode);
    setClosedCourses(refreshed.records);
    const reopenedCode = reopenModalCourse.code;
    setReopenModalCourse(null);
    showToast(`Đã mở lại môn ${reopenedCode} cho kỳ ${formatSemester(selectedTerm.label || activeTermCode)}.`);
  };

  return (
    <div className="space-y-6">
      {/* 1. Header & Primary Controls */}
      <div className="bg-surface rounded-[var(--radius-xl)] border border-border-hairline p-5 sm:p-6 shadow-(--shadow-card) space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-border-hairline pb-5">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-[var(--radius-md)] bg-brand-red-light text-brand-red border border-status-failed-border flex items-center justify-center font-bold">
                <Calendar className="w-4 h-4" />
              </div>
              <h1 className="text-lg font-bold text-ink-primary tracking-tight">
                Tổ chức môn học · Kế hoạch mở lớp
              </h1>
              <StatusBadge variant="completed">Academic Planning</StatusBadge>
            </div>
            <p className="text-xs text-ink-muted">
              Ma trận đánh giá điều kiện xếp lớp theo từng môn dự kiến mở cho nhóm sinh viên vận hành. Ô màu xanh là sinh viên đủ điều kiện (YES).
            </p>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              variant="outline"
              size="md"
              onClick={() => setIsAddCourseModalOpen(true)}
              className="border-status-elective-border text-status-elective bg-status-elective-bg hover:bg-purple-100/80"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Thêm môn ngoài lộ trình</span>
            </Button>

            <div className="relative" ref={matrixExportMenuRef}>
              <Button
                variant="primary"
                size="md"
                onClick={() => setMatrixExportMenuOpen((prev) => !prev)}
                aria-expanded={matrixExportMenuOpen}
                aria-haspopup="menu"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Xuất toàn bộ Ma trận (.xlsx)</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform ${
                    matrixExportMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </Button>

              {matrixExportMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-1.5 w-80 bg-surface rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-overlay) py-1.5 z-40 animate-scaleUp"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleExportFullExcel}
                    className="w-full px-3.5 py-2.5 text-left hover:bg-surface-subtle transition-colors flex items-start gap-2.5 cursor-pointer"
                  >
                    <Download className="w-4 h-4 text-brand-red shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-ink-primary">
                        1. Download matrix
                      </div>
                      <div className="text-[11px] text-ink-muted mt-0.5">
                        Xuất bộ sheet chuẩn (Planning_Matrix, Flat_List, Subject_Report, Note)
                      </div>
                    </div>
                  </button>
                  <div className="my-1 border-t border-border-hairline" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMatrixExportMenuOpen(false);
                      setReflectionError('');
                      setIsReflectionModalOpen(true);
                    }}
                    className="w-full px-3.5 py-2.5 text-left hover:bg-surface-subtle transition-colors flex items-start gap-2.5 cursor-pointer"
                  >
                    <Upload className="w-4 h-4 text-status-studying shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-ink-primary">
                        2. Include reflection sheet
                      </div>
                      <div className="text-[11px] text-ink-muted mt-0.5">
                        Upload Excel (Student ID, Study Package Code) → thêm tab Reflection
                      </div>
                    </div>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Custom Added Courses Bar */}
        {customCourses.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 p-3 bg-status-elective-bg/70 rounded-[var(--radius-lg)] border border-status-elective-border text-xs">
            <span className="font-semibold text-status-elective flex items-center gap-1.5 shrink-0">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Môn ngoài lộ trình trong pool ({customCourses.length}):</span>
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {customCourses.map((c) => (
                <div
                  key={c.code}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[var(--radius-md)] bg-surface border border-status-elective-border text-xs shadow-(--shadow-card)"
                >
                  <span className="font-bold font-mono text-status-elective">{c.code}</span>
                  <span className="text-ink-secondary truncate max-w-[130px]" title={c.name}>
                    {c.name}
                  </span>
                  {c.faculty && (
                    <StatusBadge variant="elective" mono className="px-1.5 py-0.5">
                      {c.faculty}
                    </StatusBadge>
                  )}
                  <StatusBadge
                    variant={c.sourceType === 'off_sequence' ? 'elective' : 'studying'}
                    className="px-1.5 py-0.5"
                  >
                    {c.sourceType === 'off_sequence' ? 'Added' : 'Sequence'}
                  </StatusBadge>
                  <button
                    type="button"
                    onClick={() => handleRemoveCustomCourse(c.code)}
                    className="text-ink-muted hover:text-status-failed p-0.5 rounded-[var(--radius-sm)] cursor-pointer ml-0.5 transition-colors"
                    title={`Xóa môn ${c.code} khỏi pool`}
                    aria-label={`Xóa môn ${c.code} khỏi pool`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Filter Controls Row */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* 1. Kỳ tổ chức (Bắt buộc) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-ink-primary flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-brand-red" />
                <span>Kỳ tổ chức:</span>
              </label>
              <label className="text-[11px] text-ink-muted flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includePastTerms}
                  onChange={(e) => setIncludePastTerms(e.target.checked)}
                  className="rounded-[var(--radius-sm)] text-brand-red focus:ring-brand-red/30 w-3.5 h-3.5 cursor-pointer"
                />
                <span>Kỳ đã qua</span>
              </label>
            </div>
            <select
              aria-label="Chọn kỳ tổ chức"
              value={selectedTermLabel}
              onChange={(e) => setSelectedTermLabel(e.target.value)}
              className="w-full text-xs font-semibold bg-surface-subtle border border-border-hairline rounded-[var(--radius-md)] px-3 py-2 text-ink-primary focus:ring-2 focus:ring-brand-red/25 focus:border-brand-red cursor-pointer"
            >
              {availableTerms.map((t) => (
                <option key={t.label} value={t.label}>
                  {formatSemester(t.label || t.dateCode)} {t.fullDate ? `(${t.fullDate})` : ''}{t.isPast ? ' [Đã qua]' : ''}
                </option>
              ))}
            </select>
          </div>

          {/* 2. Intake Latest Reference */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-ink-primary flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5 text-status-studying" />
              <span>Intake latest (mốc cắt):</span>
            </label>
            <div className="flex items-center gap-2">
              <div className="flex-1 px-3 py-1.5 bg-surface-subtle border border-border-hairline rounded-[var(--radius-md)] text-xs font-medium text-ink-secondary truncate">
                Đang dùng:{' '}
                <strong className="text-ink-primary font-mono">
                  {formatSemester(activeIntakeCode)}
                </strong>
                {activeIntakeCode === detectedIntake.code && (
                  <StatusBadge variant="completed" className="ml-1.5 px-1.5 py-0">
                    Auto-detect
                  </StatusBadge>
                )}
              </div>
              {/* Optional Quick Intake Selector */}
              <select
                aria-label="Thay đổi mốc Intake latest"
                value={overrideIntake}
                onChange={(e) => setOverrideIntake(e.target.value)}
                className="text-xs bg-surface border border-border-hairline rounded-[var(--radius-md)] px-2 py-1.5 text-ink-primary cursor-pointer"
                title="Thay đổi mốc Intake latest nếu cần kiểm tra giả định"
              >
                <option value="">(Tự động)</option>
                <option value="Sep-26">Sep-26</option>
                <option value="May-26">May-26</option>
                <option value="Jan-26">Jan-26</option>
                <option value="Sep-25">Sep-25</option>
                <option value="May-25">May-25</option>
                <option value="Jan-25">Jan-25</option>
                <option value="Sep-24">Sep-24</option>
              </select>
            </div>
          </div>

          {/* 3. Lọc theo Ngành */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-ink-primary flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-status-elective" />
              <span>Ngành / Lộ trình:</span>
            </label>
            <select
              aria-label="Lọc theo Ngành hoặc Lộ trình"
              value={majorFilter}
              onChange={(e) => setMajorFilter(e.target.value)}
              className="w-full text-xs font-medium bg-surface-subtle border border-border-hairline rounded-[var(--radius-md)] px-3 py-2 text-ink-primary focus:ring-2 focus:ring-brand-red/25 cursor-pointer"
            >
              <option value="ALL">Tất cả ngành (7 Sheet)</option>
              <option value="CS-AI">CS-AI (Trí tuệ nhân tạo)</option>
              <option value="CS-SD">CS-SD (Phát triển phần mềm)</option>
              <option value="BUS-BA">BUS-BA (Phân tích kinh doanh)</option>
              <option value="BUS-MKT">BUS-MKT (Marketing)</option>
              <option value="BUS-IB">BUS-IB (Kinh doanh quốc tế)</option>
              <option value="MCMN-SM">MCMN-SM (Social Media)</option>
              <option value="MCMN-PR">MCMN-PR (Quan hệ công chúng)</option>
            </select>
          </div>

          {/* 4. Tìm kiếm nhanh */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-ink-primary flex items-center gap-1.5">
              <Search className="w-3.5 h-3.5 text-ink-muted" />
              <span>Tìm kiếm SV:</span>
            </label>
            <div className="relative">
              <input
                type="text"
                aria-label="Tìm kiếm sinh viên theo mã SV, họ tên, username"
                placeholder="Mã SV, họ tên, username..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full text-xs bg-surface-subtle border border-border-hairline rounded-[var(--radius-md)] pl-8 pr-8 py-2 text-ink-primary placeholder:text-ink-muted focus:ring-2 focus:ring-brand-red/25"
              />
              <Search className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-2.5" />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Xóa tìm kiếm sinh viên"
                  title="Xóa tìm kiếm"
                  className="absolute right-2.5 top-2.5 text-ink-muted hover:text-ink-primary cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Operational Student Status Selectors */}
        <div className="pt-2 border-t border-border-hairline flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-bold text-ink-primary shrink-0">
              Nhóm SV đưa vào:
            </span>
            {DEFAULT_OPERATIONAL_STATUSES.map((status) => (
              <label
                key={status}
                className="inline-flex items-center gap-1.5 text-ink-primary font-medium cursor-pointer bg-surface-subtle hover:bg-slate-200/70 px-2.5 py-1 rounded-[var(--radius-sm)] border border-border-hairline transition-colors"
              >
                <input
                  type="checkbox"
                  checked={selectedStatuses.has(status)}
                  onChange={() => handleToggleStatus(status)}
                  className="rounded-[var(--radius-sm)] text-brand-red focus:ring-brand-red/30 w-3.5 h-3.5 cursor-pointer"
                />
                <span>{getStatusLabel(status)}</span>
              </label>
            ))}

            {!showAdvancedStatuses &&
              ['CHANGE CAMPUS', 'GRADUATED', 'DO', 'DO - Transfer', 'Intake Pre.Uni (GC)']
                .filter((extraStatus) => selectedStatuses.has(extraStatus))
                .map((extraStatus) => (
                  <label
                    key={extraStatus}
                    className="inline-flex items-center gap-1.5 text-ink-primary font-medium cursor-pointer bg-status-exempt-bg/70 hover:bg-status-exempt-bg px-2.5 py-1 rounded-[var(--radius-sm)] border border-status-exempt-border transition-colors"
                  >
                    <input
                      type="checkbox"
                      checked={true}
                      onChange={() => handleToggleStatus(extraStatus)}
                      className="rounded-[var(--radius-sm)] text-brand-red focus:ring-brand-red/30 w-3.5 h-3.5 cursor-pointer"
                    />
                    <span>{extraStatus}</span>
                  </label>
                ))}

            <button
              type="button"
              onClick={() => setShowAdvancedStatuses(!showAdvancedStatuses)}
              className="text-ink-muted hover:text-ink-primary underline text-[11px] cursor-pointer"
            >
              {showAdvancedStatuses ? 'Ẩn nhóm phụ' : '+ Thêm nhóm khác (GC, DO, Graduated)'}
            </button>
          </div>

          {/* Quick Filter Toggles */}
          <div className="flex items-center gap-4">
            <label className="inline-flex items-center gap-1.5 text-ink-primary font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={onlyWithYes}
                onChange={(e) => setOnlyWithYes(e.target.checked)}
                className="rounded-[var(--radius-sm)] text-brand-red focus:ring-brand-red/30 w-3.5 h-3.5 cursor-pointer"
              />
              <span className="text-xs">Chỉ hiện dòng có ≥1 ô YES</span>
            </label>

            <label className="inline-flex items-center gap-1.5 text-ink-primary font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={showIneligibleCells}
                onChange={(e) => setShowIneligibleCells(e.target.checked)}
                className="rounded-[var(--radius-sm)] text-brand-red focus:ring-brand-red/30 w-3.5 h-3.5 cursor-pointer"
              />
              <span className="text-xs">Hiện ô chưa đủ ĐK (NO)</span>
            </label>
          </div>
        </div>

        {/* Advanced statuses expandable row */}
        {showAdvancedStatuses && (
          <div className="p-3 bg-surface-subtle rounded-[var(--radius-md)] border border-border-hairline text-xs flex flex-wrap items-center gap-4">
            <span className="font-semibold text-ink-secondary">Nhóm nâng cao:</span>
            {['CHANGE CAMPUS', 'GRADUATED', 'DO', 'DO - Transfer', 'Intake Pre.Uni (GC)'].map(
              (extraStatus) => (
                <label
                  key={extraStatus}
                  className="inline-flex items-center gap-1.5 text-ink-secondary cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={selectedStatuses.has(extraStatus)}
                    onChange={() => handleToggleStatus(extraStatus)}
                    className="rounded-[var(--radius-sm)] text-brand-red focus:ring-brand-red/30 w-3.5 h-3.5 cursor-pointer"
                  />
                  <span>{extraStatus}</span>
                </label>
              )
            )}
            <button
              type="button"
              onClick={handleSelectAllOperational}
              className="text-xs text-brand-red hover:text-brand-red-hover font-medium ml-auto cursor-pointer"
            >
              Đặt lại nhóm mặc định
            </button>
          </div>
        )}
      </div>

      {/* 2. KPI Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-surface rounded-[var(--radius-lg)] border border-border-hairline p-4 shadow-(--shadow-card)">
          <div className="text-[11px] font-semibold text-ink-muted uppercase tracking-wider">
            Môn dự kiến mở
          </div>
          <div className="mt-1 text-2xl font-bold text-ink-primary font-mono">
            {columns.length}
          </div>
          <div className="mt-1 text-[11px] text-ink-muted">
            Kỳ {formatSemester(selectedTerm.label)}
          </div>
        </div>

        <div className="bg-surface rounded-[var(--radius-lg)] border border-border-hairline p-4 shadow-(--shadow-card)">
          <div className="text-[11px] font-semibold text-ink-muted uppercase tracking-wider">
            SV nhóm lọc
          </div>
          <div className="mt-1 text-2xl font-bold text-ink-primary font-mono">
            {rows.length}
          </div>
          <div className="mt-1 text-[11px] text-ink-muted">
            {selectedStatuses.size} nhóm trạng thái
          </div>
        </div>

        <div className="bg-status-completed-bg/60 rounded-[var(--radius-lg)] border border-status-completed-border p-4 shadow-(--shadow-card)">
          <div className="text-[11px] font-semibold text-status-completed uppercase tracking-wider">
            Tổng lượt YES
          </div>
          <div className="mt-1 text-2xl font-bold text-status-completed font-mono">
            {summary.totalYesCells}
          </div>
          <div className="mt-1 text-[11px] text-status-completed">
            Lượt sinh viên đủ điều kiện
          </div>
        </div>

        <div className="bg-status-warning-bg/60 rounded-[var(--radius-lg)] border border-status-warning-border p-4 shadow-(--shadow-card)">
          <div className="text-[11px] font-semibold text-status-warning uppercase tracking-wider">
            Học lại sau Fail
          </div>
          <div className="mt-1 text-2xl font-bold text-status-warning font-mono">
            {summary.totalRetakeYesCells}
          </div>
          <div className="mt-1 text-[11px] text-status-warning">
            Đủ ĐK trả nợ môn
          </div>
        </div>

        <div className="bg-status-failed-bg/60 rounded-[var(--radius-lg)] border border-status-failed-border p-4 shadow-(--shadow-card)">
          <div className="text-[11px] font-semibold text-status-failed uppercase tracking-wider">
            Cảnh báo ít SV
          </div>
          <div className="mt-1 text-2xl font-bold text-status-failed font-mono">
            {lowEnrollmentCourses.length}
          </div>
          <div className="mt-1 text-[11px] text-status-failed">
            &lt; {lowEnrollmentThreshold} SV đủ điều kiện
          </div>
        </div>

        <div className="bg-status-studying-bg/60 rounded-[var(--radius-lg)] border border-status-studying-border p-4 shadow-(--shadow-card)">
          <div className="text-[11px] font-semibold text-status-studying uppercase tracking-wider">
            Môn cao nhất
          </div>
          <div className="mt-1 text-base font-bold text-status-studying truncate font-mono">
            {topCourses[0] ? `${topCourses[0].code} (${topCourses[0].totalYesCount})` : '—'}
          </div>
          <div className="mt-1 text-[11px] text-status-studying truncate font-mono">
            {topCourses[1] ? `2. ${topCourses[1].code} (${topCourses[1].totalYesCount})` : ''}
          </div>
        </div>
      </div>

      {/* 3. View Mode Switcher & Category Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-surface p-3 rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card)">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold text-ink-primary">Khoa:</span>
          <div className="inline-flex flex-wrap p-0.5 bg-surface-subtle rounded-[var(--radius-md)] text-xs font-medium text-ink-secondary">
            {[
              { id: 'ALL', label: 'Tất cả khoa' },
              { id: 'CS', label: 'CS' },
              { id: 'BUS', label: 'BUS' },
              { id: 'MCMN', label: 'MCMN' },
              { id: 'MN-MMDESV', label: 'MN-MMDESV' },
              { id: 'VOV', label: 'VOV' },
              { id: 'ADDED', label: 'Added' },
            ].map(({ id, label }) => (
              <button
                key={id}
                type="button"
                onClick={() => handleSelectFaculty(id)}
                className={`px-3 py-1 rounded-[var(--radius-sm)] transition-colors cursor-pointer flex items-center gap-1.5 ${
                  facultyFilter === id
                    ? id === 'ADDED'
                      ? 'bg-status-elective text-white font-semibold shadow-(--shadow-card)'
                      : id === 'MN-MMDESV'
                      ? 'bg-status-ne text-white font-semibold shadow-(--shadow-card)'
                      : id === 'VOV'
                      ? 'bg-status-exempt text-white font-semibold shadow-(--shadow-card)'
                      : 'bg-surface text-ink-primary font-semibold shadow-(--shadow-card)'
                    : id === 'ADDED'
                      ? 'text-status-elective hover:bg-status-elective-bg'
                      : id === 'MN-MMDESV'
                      ? 'text-status-ne hover:bg-status-ne-bg font-semibold'
                      : id === 'VOV'
                      ? 'text-status-exempt hover:bg-status-exempt-bg font-semibold'
                      : 'text-ink-secondary hover:text-ink-primary'
                }`}
              >
                {id === 'ADDED' && <Sparkles className="w-3 h-3" />}
                {id === 'MN-MMDESV' && <Layers className="w-3 h-3" />}
                {label}
              </button>
            ))}
          </div>

          <span className="text-xs font-bold text-ink-primary ml-2">Loại:</span>
          <div className="inline-flex p-0.5 bg-surface-subtle rounded-[var(--radius-md)] text-xs font-medium text-ink-secondary">
            {['ALL', 'CORE', 'MAJOR', 'ELECTIVE', 'VOV'].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-2.5 py-1 rounded-[var(--radius-sm)] transition-colors cursor-pointer ${
                  categoryFilter === cat
                    ? 'bg-surface text-ink-primary font-semibold shadow-(--shadow-card)'
                    : 'text-ink-secondary hover:text-ink-primary'
                }`}
              >
                {cat === 'ALL' ? 'Tất cả' : cat}
              </button>
            ))}
          </div>
        </div>

        {/* View mode toggle */}
        <div className="flex items-center gap-2">
          <span className="text-xs text-ink-muted">View Mode:</span>
          <div className="inline-flex p-0.5 bg-surface-subtle rounded-[var(--radius-md)] text-xs font-medium">
            <button
              type="button"
              onClick={() => setViewMode('matrix')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-[var(--radius-sm)] transition-colors cursor-pointer ${
                viewMode === 'matrix'
                  ? 'bg-surface text-ink-primary font-semibold shadow-(--shadow-card)'
                  : 'text-ink-secondary hover:text-ink-primary'
              }`}
            >
              <TableIcon className="w-3.5 h-3.5" />
              <span>Matrix (Student x Course)</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('roster')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-[var(--radius-sm)] transition-colors cursor-pointer ${
                viewMode === 'roster'
                  ? 'bg-surface text-ink-primary font-semibold shadow-(--shadow-card)'
                  : 'text-ink-secondary hover:text-ink-primary'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span>Class Roster by Course</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('programme-map')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-[var(--radius-sm)] transition-colors cursor-pointer ${
                viewMode === 'programme-map'
                  ? 'bg-surface text-ink-primary font-semibold shadow-(--shadow-card)'
                  : 'text-ink-secondary hover:text-ink-primary'
              }`}
            >
              <GraduationCap className="w-3.5 h-3.5 text-brand-red" />
              <span>Programme Map</span>
            </button>
          </div>
        </div>
      </div>

      {/* 4. MAIN VIEW AREA */}
      {viewMode === 'matrix' ? (
        /* ==================== 4A. MATRIX VIEW ==================== */
        <div className="bg-surface rounded-[var(--radius-xl)] border border-border-hairline overflow-hidden shadow-(--shadow-card)">
          {/* Legend Bar on Top of Matrix */}
          <div className="px-4 py-2.5 bg-surface-subtle border-b border-border-hairline flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-3 sm:gap-4">
              <span className="font-bold text-ink-primary uppercase tracking-wider text-[11px]">Chú thích:</span>
              <div className="inline-flex items-center gap-1.5">
                <StatusBadge variant="completed" mono className="px-1.5 py-0.5">YES</StatusBadge>
                <span className="text-ink-primary text-xs font-medium">= Đủ ĐK</span>
              </div>
              <div className="inline-flex items-center gap-1.5">
                <div className="inline-flex flex-col items-center">
                  <StatusBadge variant="completed" mono className="px-1.5 py-0.5">YES</StatusBadge>
                  <span className="text-[11px] font-semibold text-status-completed leading-tight">right pathway</span>
                </div>
                <span className="text-ink-primary text-xs font-medium">= Đúng lộ trình</span>
              </div>
              <div className="inline-flex items-center gap-1.5">
                <div className="inline-flex flex-col items-center">
                  <StatusBadge variant="completed" mono className="px-1.5 py-0.5">YES</StatusBadge>
                  <span className="text-[11px] font-bold text-status-warning leading-tight">Học lại</span>
                </div>
                <span className="text-ink-primary text-xs font-medium">= Đủ ĐK học lại</span>
              </div>
              <div className="inline-flex items-center gap-1.5">
                <span className="px-2 py-0.5 rounded-[var(--radius-sm)] bg-status-studying text-white font-bold text-[11px]">Elective</span>
                <span className="text-ink-primary text-xs font-medium">= Đủ ĐK hướng tự chọn (cross-major / ngoài bắt buộc)</span>
              </div>
              <div className="inline-flex items-center gap-1.5">
                <StatusBadge variant="failed" mono className="px-1.5 py-0.5">NO</StatusBadge>
                <span className="text-ink-primary text-xs font-medium">= Chưa đủ ĐK</span>
              </div>
              <div className="inline-flex items-center gap-1.5">
                <div className="inline-flex flex-col items-center">
                  <span className="px-1.5 py-0.5 rounded-[var(--radius-sm)] bg-slate-600 text-white font-bold font-mono text-[11px]">Exempted</span>
                  <span className="text-[11px] font-medium text-slate-700 leading-tight">Miễn môn</span>
                </div>
                <span className="text-ink-muted text-xs">= Miễn môn</span>
              </div>
              <div className="inline-flex items-center gap-1.5">
                <StatusBadge variant="neutral" className="px-1.5 py-0.5">Đã học</StatusBadge>
                <span className="text-ink-muted text-xs">= Pass / Transfer</span>
              </div>
              <div className="inline-flex items-center gap-1.5">
                <StatusBadge variant="studying" className="px-1.5 py-0.5">Đang học</StatusBadge>
                <span className="text-ink-muted text-xs">= Đang học kỳ này</span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 ml-auto">
              <div className="inline-flex items-center gap-1.5">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleExpandAllMatrixGroups}
                  disabled={collapsedMatrixGroups.size === 0 || groupedMatrixTree.length === 0}
                  title="Mở tất cả các nhóm Ngành và Intake"
                >
                  <ChevronDown className="w-3.5 h-3.5" />
                  <span>Mở tất cả</span>
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleCollapseAllMatrixGroups}
                  disabled={
                    groupedMatrixTree.length === 0 ||
                    allMatrixGroupKeys.every((k) => collapsedMatrixGroups.has(k))
                  }
                  title="Thu gọn tất cả các nhóm Ngành và Intake"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                  <span>Thu gọn tất cả</span>
                </Button>
              </div>
              <div className="text-[11px] text-ink-muted italic hidden sm:block">
                * Click ô môn học để xem điều kiện tiên quyết hoặc danh sách SV
              </div>
            </div>
          </div>

          {/* Scrollable Container with Sticky Table Headers and Left Columns */}
          <div className="overflow-x-auto max-h-[750px] overflow-y-auto relative">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-surface-subtle text-ink-primary sticky top-0 z-20 shadow-(--shadow-card)">
                {/* Row 1: Course Faculty & Category Groups */}
                <tr>
                  <th
                    rowSpan={2}
                    className="p-3 font-bold border-b border-r border-border-hairline bg-surface-subtle sticky left-0 z-30 min-w-[50px] text-center"
                  >
                    STT
                  </th>
                  <th
                    rowSpan={2}
                    className="p-3 font-bold border-b border-r border-border-hairline bg-surface-subtle sticky left-[50px] z-30 min-w-[100px]"
                  >
                    Mã SV
                  </th>
                  <th
                    rowSpan={2}
                    className="p-3 font-bold border-b border-r border-border-hairline bg-surface-subtle sticky left-[150px] z-30 min-w-[170px]"
                  >
                    Họ và tên
                  </th>
                  <th
                    rowSpan={2}
                    className="p-3 font-bold border-b border-r border-border-hairline bg-surface-subtle sticky left-[320px] z-30 min-w-[130px]"
                  >
                    Trạng thái
                  </th>
                  <th
                    rowSpan={2}
                    className="p-3 font-bold border-b border-r border-border-hairline bg-surface-subtle sticky left-[450px] z-30 min-w-[150px]"
                  >
                    Chuyên ngành
                  </th>
                  <th
                    rowSpan={2}
                    className="p-3 font-bold border-b border-r border-border-hairline bg-surface-subtle sticky left-[600px] z-30 min-w-[85px] text-center text-ink-primary"
                    title="CPS (earned + studying)"
                  >
                    <div>CPS</div>
                    <div className="text-[11px] font-normal text-ink-muted font-sans whitespace-nowrap">(Đã đạt + Học)</div>
                  </th>
                  <th
                    rowSpan={2}
                    className="p-3 font-bold border-b border-r-2 border-slate-300 bg-status-completed-bg text-status-completed sticky left-[685px] z-30 min-w-[85px] text-center"
                    title="Tổng số môn sinh viên đủ điều kiện để xếp vào trong kỳ này (Bắt buộc + Tự chọn)"
                  >
                    <div>Tổng YES</div>
                    <div className="text-[11px] font-normal text-status-completed/80 font-sans">(+ Elective)</div>
                  </th>

                  {/* Course Column Headers */}
                  {columns.map((c) => {
                    const isOffSeq =
                      c.sourceType === 'off_sequence' ||
                      c.sheetSources.some((s) => s.includes('Ngoài sequence'));
                    const isLow = c.totalYesCount > 0 && c.totalYesCount < lowEnrollmentThreshold;
                    const isZero = c.totalYesCount === 0;

                    return (
                      <th
                        key={c.code}
                        onClick={() => setCourseDetailModalCourse(c)}
                        className={`p-2.5 font-bold border-b border-r min-w-[125px] max-w-[155px] transition-colors cursor-pointer ${
                          isOffSeq
                            ? 'bg-status-elective-bg hover:bg-purple-100/90 border-status-elective-border text-status-elective border-t-2 border-t-status-elective'
                            : isZero
                            ? 'bg-surface-subtle text-ink-muted border-border-hairline hover:bg-slate-200/80'
                            : isLow
                            ? 'bg-status-warning-bg text-ink-primary border-border-hairline hover:bg-amber-100/70'
                            : 'bg-surface-subtle text-ink-primary border-border-hairline hover:bg-slate-200/80'
                        }`}
                        title={`Bấm để xem danh sách sinh viên đủ điều kiện môn ${c.code} - ${c.name}${
                          isOffSeq ? ' (Môn ngoài lộ trình - Added)' : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <div className="flex items-center gap-1">
                            <span
                              className={`font-mono font-bold text-xs ${
                                isOffSeq ? 'text-status-elective' : 'text-brand-red'
                              }`}
                            >
                              {c.code}
                            </span>
                            {isOffSeq && (
                              <StatusBadge variant="elective" className="px-1 py-0">
                                Added
                              </StatusBadge>
                            )}
                          </div>
                          <span
                            className={`text-[11px] px-1.5 py-0.5 rounded-[var(--radius-sm)] font-mono font-semibold ${
                              isOffSeq
                                ? 'bg-status-elective-bg text-status-elective border border-status-elective-border'
                                : 'bg-surface text-ink-secondary border border-border-hairline'
                            }`}
                          >
                            {c.faculty}
                          </span>
                        </div>
                        <div className="text-[11px] font-medium text-ink-secondary line-clamp-1 mt-0.5" title={c.name}>
                          {c.name}
                        </div>
                        <div className="flex items-center justify-between mt-1 text-[11px]">
                          <span className={isOffSeq ? 'text-status-elective font-medium' : 'text-ink-muted'}>
                            {isOffSeq ? 'Ngoài sequence' : c.category}
                          </span>
                          <div className="flex items-center gap-1 font-mono font-bold">
                            <span
                              className={`px-1.5 py-0.5 rounded-[var(--radius-sm)] ${
                                c.totalYesCount >= 20
                                  ? 'bg-emerald-200 text-emerald-900'
                                  : c.totalYesCount >= 10
                                  ? 'bg-status-completed-bg text-status-completed'
                                  : isLow
                                  ? 'bg-status-warning-bg text-status-warning'
                                  : isOffSeq
                                  ? 'bg-status-elective-bg text-status-elective'
                                  : 'bg-surface text-ink-muted border border-border-hairline'
                              }`}
                              title="Số lượng SV đủ ĐK bắt buộc (YES)"
                            >
                              {c.totalYesCount} YES
                            </span>
                            {(c.electiveCount || 0) > 0 && (
                              <span
                                className="px-1.5 py-0.5 rounded-[var(--radius-sm)] bg-status-studying-bg text-status-studying text-[11px]"
                                title="# eligible (elective)"
                              >
                                +{c.electiveCount} El
                              </span>
                            )}
                          </div>
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>

              <tbody className="divide-y divide-border-hairline">
                {groupedMatrixTree.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7 + columns.length}
                      className="p-8 text-center text-ink-muted"
                    >
                      Không tìm thấy sinh viên nào khớp với bộ lọc hiện tại.
                    </td>
                  </tr>
                ) : (
                  groupedMatrixTree.map((majorGroup) => {
                    const isMajorCollapsed = collapsedMatrixGroups.has(majorGroup.key);
                    const majorDisplayLabel =
                      majorGroup.majorKey === 'Chưa map ngành'
                        ? 'Chưa map ngành'
                        : getMajorDisplayName(majorGroup.majorKey);

                    return (
                      <React.Fragment key={majorGroup.key}>
                        {/* Level 1 Header: Ngành */}
                        <tr className="bg-slate-100 hover:bg-slate-200/70 transition-colors border-y border-slate-300/80">
                          <td
                            colSpan={5}
                            className="p-2.5 bg-slate-100 border-r border-slate-300/80 border-l-4 border-l-brand-red sticky left-0 z-10"
                          >
                            <button
                              type="button"
                              onClick={() => handleToggleMatrixGroup(majorGroup.key)}
                              aria-expanded={!isMajorCollapsed}
                              className="w-full max-w-[575px] overflow-hidden flex items-center gap-2 text-left cursor-pointer group"
                            >
                              <span className="w-5 h-5 rounded-[var(--radius-sm)] bg-surface border border-border-hairline flex items-center justify-center text-ink-secondary group-hover:text-brand-red group-hover:border-brand-red/40 shrink-0 transition-colors">
                                {isMajorCollapsed ? (
                                  <ChevronRight className="w-3.5 h-3.5" />
                                ) : (
                                  <ChevronDown className="w-3.5 h-3.5" />
                                )}
                              </span>
                              <span className="font-mono font-bold text-xs px-2 py-0.5 rounded-[var(--radius-sm)] bg-surface border border-border-hairline text-ink-primary shrink-0">
                                {majorGroup.majorKey}
                              </span>
                              {majorGroup.majorKey !== 'Chưa map ngành' && (
                                <span className="text-xs font-bold text-ink-primary truncate">
                                  {majorDisplayLabel}
                                </span>
                              )}
                              <StatusBadge variant="neutral" mono className="shrink-0">
                                {majorGroup.studentCount} SV
                              </StatusBadge>
                              <span className="text-[11px] text-ink-muted font-mono shrink-0">
                                ({majorGroup.intakes.length} intake)
                              </span>
                            </button>
                          </td>
                          <td
                            className="p-2 text-center font-mono font-bold text-xs text-ink-primary bg-slate-100 border-r border-slate-300/80 sticky left-[600px] z-10 min-w-[85px] whitespace-nowrap"
                            title={`Tổng CPS nhóm ${majorGroup.majorKey}:\n• CPS đã đạt: ${Math.round(majorGroup.totalEarnedCPS * 10) / 10}\n• CPS xét ĐK (gồm Studying): ${Math.round(majorGroup.totalEffectiveCPS * 10) / 10}`}
                          >
                            <div>Σ {Math.round(majorGroup.totalEffectiveCPS * 10) / 10}</div>
                            <div className="text-[10px] font-normal text-ink-muted">
                              (Đạt {Math.round(majorGroup.totalEarnedCPS * 10) / 10})
                            </div>
                          </td>
                          <td
                            className="p-2 text-center font-mono font-bold bg-emerald-100 border-r-2 border-slate-300 sticky left-[685px] z-10 min-w-[85px]"
                            title={`Tổng lượt đủ ĐK nhóm ${majorGroup.majorKey}: ${majorGroup.totalYesSum} YES${majorGroup.totalElectiveSum > 0 ? ` + ${majorGroup.totalElectiveSum} Elective` : ''}`}
                          >
                            <div className="inline-flex items-center justify-center gap-1">
                              <span className="px-1.5 py-0.5 rounded-[var(--radius-sm)] bg-status-completed text-white text-xs font-bold">
                                {majorGroup.totalYesSum}
                              </span>
                              {majorGroup.totalElectiveSum > 0 && (
                                <span className="px-1 py-0.5 rounded-[var(--radius-sm)] bg-status-studying-bg text-status-studying text-[11px] font-semibold">
                                  +{majorGroup.totalElectiveSum}
                                </span>
                              )}
                            </div>
                          </td>
                          {columns.map((c) => {
                            const sub = majorGroup.courseSubtotals.get(c.code);
                            const yesCnt = sub?.yes ?? 0;
                            const elCnt = sub?.elective ?? 0;
                            return (
                              <td
                                key={`${majorGroup.key}-${c.code}`}
                                onClick={() => setCourseDetailModalCourse(c)}
                                className="p-2 text-center font-mono border-r border-slate-300/70 bg-slate-100 hover:bg-slate-200/70 transition-colors cursor-pointer"
                                title={`${majorGroup.majorKey} · ${c.code}: ${yesCnt} YES${elCnt > 0 ? ` + ${elCnt} Elective` : ''}`}
                              >
                                {yesCnt > 0 || elCnt > 0 ? (
                                  <div className="inline-flex items-center justify-center gap-1">
                                    {yesCnt > 0 && (
                                      <span className="px-1.5 py-0.5 rounded-[var(--radius-sm)] bg-status-completed-bg text-status-completed border border-status-completed-border font-bold text-[11px]">
                                        {yesCnt}
                                      </span>
                                    )}
                                    {elCnt > 0 && (
                                      <span className="px-1 py-0.5 rounded-[var(--radius-sm)] bg-status-studying-bg text-status-studying font-semibold text-[11px]">
                                        +{elCnt}
                                      </span>
                                    )}
                                  </div>
                                ) : (
                                  <span className="text-ink-muted/50 text-[11px]">0</span>
                                )}
                              </td>
                            );
                          })}
                        </tr>

                        {/* Level 2 + Level 3 (when Major is expanded) */}
                        {!isMajorCollapsed &&
                          majorGroup.intakes.map((intakeGroup) => {
                            const isIntakeCollapsed = collapsedMatrixGroups.has(intakeGroup.key);

                            return (
                              <React.Fragment key={intakeGroup.key}>
                                {/* Level 2 Header: Intake */}
                                <tr className="bg-slate-50 hover:bg-slate-100/90 transition-colors border-b border-border-hairline">
                                  <td
                                    colSpan={5}
                                    className="py-2 pr-2.5 pl-7 bg-slate-50 border-r border-border-hairline border-l-4 border-l-status-studying/50 sticky left-0 z-10"
                                  >
                                    <button
                                      type="button"
                                      onClick={() => handleToggleMatrixGroup(intakeGroup.key)}
                                      aria-expanded={!isIntakeCollapsed}
                                      className="w-full max-w-[555px] overflow-hidden flex items-center gap-2 text-left cursor-pointer group"
                                    >
                                      <span className="w-4 h-4 rounded-[var(--radius-sm)] bg-surface border border-border-hairline flex items-center justify-center text-ink-muted group-hover:text-status-studying group-hover:border-status-studying/50 shrink-0 transition-colors">
                                        {isIntakeCollapsed ? (
                                          <ChevronRight className="w-3 h-3" />
                                        ) : (
                                          <ChevronDown className="w-3 h-3" />
                                        )}
                                      </span>
                                      <span className="font-mono font-semibold text-xs text-ink-primary">
                                        {intakeGroup.intakeLabel}
                                      </span>
                                      <StatusBadge variant="studying" mono className="shrink-0">
                                        {intakeGroup.rows.length} SV
                                      </StatusBadge>
                                    </button>
                                  </td>
                                  <td
                                    className="p-2 text-center font-mono text-[11px] font-semibold text-ink-secondary bg-slate-50 border-r border-border-hairline sticky left-[600px] z-10 min-w-[85px] whitespace-nowrap"
                                    title={`Tổng CPS ${majorGroup.majorKey} · ${intakeGroup.intakeLabel}:\n• CPS đã đạt: ${Math.round(intakeGroup.totalEarnedCPS * 10) / 10}\n• CPS xét ĐK (gồm Studying): ${Math.round(intakeGroup.totalEffectiveCPS * 10) / 10}`}
                                  >
                                    Σ {Math.round(intakeGroup.totalEffectiveCPS * 10) / 10}
                                  </td>
                                  <td
                                    className="p-2 text-center font-mono font-bold bg-emerald-50 border-r-2 border-slate-300 sticky left-[685px] z-10 min-w-[85px]"
                                    title={`Tổng lượt đủ ĐK ${majorGroup.majorKey} · ${intakeGroup.intakeLabel}: ${intakeGroup.totalYesSum} YES${intakeGroup.totalElectiveSum > 0 ? ` + ${intakeGroup.totalElectiveSum} Elective` : ''}`}
                                  >
                                    <div className="inline-flex items-center justify-center gap-1">
                                      <span className="px-1.5 py-0.5 rounded-[var(--radius-sm)] bg-emerald-200 text-emerald-900 text-[11px] font-bold">
                                        {intakeGroup.totalYesSum}
                                      </span>
                                      {intakeGroup.totalElectiveSum > 0 && (
                                        <span className="px-1 py-0.5 rounded-[var(--radius-sm)] bg-status-studying-bg text-status-studying text-[11px] font-semibold">
                                          +{intakeGroup.totalElectiveSum}
                                        </span>
                                      )}
                                    </div>
                                  </td>
                                  {columns.map((c) => {
                                    const sub = intakeGroup.courseSubtotals.get(c.code);
                                    const yesCnt = sub?.yes ?? 0;
                                    const elCnt = sub?.elective ?? 0;
                                    return (
                                      <td
                                        key={`${intakeGroup.key}-${c.code}`}
                                        onClick={() => setCourseDetailModalCourse(c)}
                                        className="p-2 text-center font-mono border-r border-border-hairline bg-slate-50 hover:bg-slate-100/90 transition-colors cursor-pointer"
                                        title={`${majorGroup.majorKey} · ${intakeGroup.intakeLabel} · ${c.code}: ${yesCnt} YES${elCnt > 0 ? ` + ${elCnt} Elective` : ''}`}
                                      >
                                        {yesCnt > 0 || elCnt > 0 ? (
                                          <div className="inline-flex items-center justify-center gap-1">
                                            {yesCnt > 0 && (
                                              <span className="text-[11px] font-bold text-status-completed">
                                                {yesCnt}
                                              </span>
                                            )}
                                            {elCnt > 0 && (
                                              <span className="text-[11px] font-semibold text-status-studying">
                                                +{elCnt}
                                              </span>
                                            )}
                                          </div>
                                        ) : (
                                          <span className="text-ink-muted/40 text-[11px]">—</span>
                                        )}
                                      </td>
                                    );
                                  })}
                                </tr>

                                {/* Level 3 Rows: Students */}
                                {!isIntakeCollapsed &&
                                  intakeGroup.rows.map(({ row: r, stt }) => (
                                    <tr
                                      key={r.student.student_code}
                                      className="hover:bg-surface-subtle/80 transition-colors group"
                                    >
                                      {/* Left sticky columns */}
                                      <td className="p-2.5 text-center text-ink-muted border-r border-border-hairline bg-surface group-hover:bg-surface-subtle sticky left-0 z-10 font-mono">
                                        {stt}
                                      </td>
                                      <td className="p-2.5 font-mono font-bold text-ink-primary border-r border-border-hairline bg-surface group-hover:bg-surface-subtle sticky left-[50px] z-10">
                                        <button
                                          type="button"
                                          onClick={() => onSelectStudent?.(r.student)}
                                          className="hover:text-brand-red hover:underline cursor-pointer"
                                          title="Bấm để xem hồ sơ và lộ trình cá nhân của SV"
                                        >
                                          {r.student.student_code}
                                        </button>
                                      </td>
                                      <td className="p-2.5 font-medium text-ink-primary border-r border-border-hairline bg-surface group-hover:bg-surface-subtle sticky left-[150px] z-10 truncate max-w-[170px]">
                                        {r.student.full_name}
                                      </td>
                                      <td className="p-2.5 text-ink-secondary border-r border-border-hairline bg-surface group-hover:bg-surface-subtle sticky left-[320px] z-10 truncate max-w-[130px]">
                                        <StatusBadge
                                          variant={
                                            r.student.status === 'INTAKE COURSE'
                                              ? 'completed'
                                              : r.student.status === 'DEFER'
                                              ? 'warning'
                                              : 'studying'
                                          }
                                        >
                                          {getStatusLabel(r.student.status)}
                                        </StatusBadge>
                                      </td>
                                      <td className="p-2.5 text-ink-secondary border-r border-border-hairline bg-surface group-hover:bg-surface-subtle sticky left-[450px] z-10 truncate max-w-[150px]">
                                        {r.student.major_intake || r.student.course_intake}
                                      </td>
                                      <td className="p-2 text-center font-mono font-semibold text-ink-primary border-r border-border-hairline bg-surface group-hover:bg-surface-subtle sticky left-[600px] z-10 min-w-[85px] whitespace-nowrap">
                                        {r.studyingCPS && r.studyingCPS > 0 ? (
                                          <div
                                            className="inline-flex flex-col items-center leading-tight cursor-help"
                                            title={`Bao gồm CPS môn đang Studying (giả định Pass):\n• CPS đã tích lũy (Pass/Transfer): ${r.earnedCPS}\n• CPS đang học (Studying giả định Pass): ${r.studyingCPS}\n• Tổng CPS xét điều kiện: ${r.effectiveCPS ?? (r.earnedCPS + r.studyingCPS)}`}
                                          >
                                            <span className="text-[11px] font-bold text-ink-primary">
                                              {r.earnedCPS} <span className="text-status-studying font-bold">+{r.studyingCPS}</span>
                                            </span>
                                            <span className="text-[11px] text-ink-muted font-sans">
                                              (= {r.effectiveCPS ?? (r.earnedCPS + r.studyingCPS)})
                                            </span>
                                          </div>
                                        ) : (
                                          <span
                                            className="text-xs text-ink-primary font-mono"
                                            title={`CPS đã tích lũy (Pass/Transfer): ${r.earnedCPS}`}
                                          >
                                            {r.earnedCPS}
                                          </span>
                                        )}
                                      </td>
                                      <td className="p-2.5 text-center font-mono font-bold border-r-2 border-slate-300 bg-status-completed-bg group-hover:bg-emerald-100 sticky left-[685px] z-10 min-w-[85px]">
                                        <div className="inline-flex items-center justify-center gap-1">
                                          <span
                                            className={`inline-block px-1.5 py-0.5 rounded-[var(--radius-sm)] text-xs ${
                                              r.totalYesCount >= 3
                                                ? 'bg-status-completed text-white font-bold'
                                                : r.totalYesCount > 0
                                                ? 'bg-emerald-200 text-emerald-900 font-bold'
                                                : 'bg-surface text-ink-muted border border-border-hairline'
                                            }`}
                                            title="Số môn đủ ĐK bắt buộc (YES)"
                                          >
                                            {r.totalYesCount}
                                          </span>
                                          {(r.totalElectiveCount || 0) > 0 && (
                                            <span
                                              className="inline-block px-1.5 py-0.5 rounded-[var(--radius-sm)] text-[11px] bg-status-studying-bg text-status-studying font-semibold"
                                              title="Số môn đủ ĐK như Elective"
                                            >
                                              +{r.totalElectiveCount}
                                            </span>
                                          )}
                                        </div>
                                      </td>

                                      {/* Course cells */}
                                      {columns.map((c) => {
                                        const cell = r.cells.get(c.code);
                                        if (!cell) {
                                          return (
                                            <td
                                              key={c.code}
                                              className="p-2.5 text-center text-ink-muted/40 border-r border-border-hairline"
                                            >
                                              —
                                            </td>
                                          );
                                        }

                                        if (cell.status === 'YES') {
                                          const isRetake = cell.reasonType === 'RETAKE';
                                          return (
                                            <td
                                              key={c.code}
                                              onClick={() => setCourseDetailModalCourse(c)}
                                              className={`p-2 text-center border-r transition-colors cursor-pointer ${
                                                isRetake
                                                  ? 'border-status-warning-border/70 bg-status-warning-bg/45 hover:bg-status-warning-bg/80'
                                                  : 'border-status-completed-border bg-status-completed-bg/50 hover:bg-status-completed-bg'
                                              }`}
                                              title={
                                                cell.isCurrentRightPathway
                                                  ? `Đủ ĐK · đúng cột lộ trình theo intake · ${cell.details}`
                                                  : `${cell.details} · Bấm để xem chi tiết`
                                              }
                                            >
                                              <div className="inline-flex flex-col items-center">
                                                <span className="px-1.5 py-0.5 rounded-[var(--radius-sm)] bg-status-completed-bg text-status-completed border border-status-completed-border font-bold font-mono text-[11px]">
                                                  YES
                                                </span>
                                                {isRetake && (
                                                  <span
                                                    className="text-[11px] font-sans font-bold text-status-warning mt-0.5 whitespace-nowrap"
                                                    title="Retake eligible (prior fail)"
                                                  >
                                                    Học lại
                                                  </span>
                                                )}
                                                {cell.isCurrentRightPathway && (
                                                  <span
                                                    className="text-[11px] font-sans font-semibold text-status-completed mt-0.5 whitespace-nowrap"
                                                    title="Đủ ĐK · đúng cột lộ trình theo intake"
                                                  >
                                                    right pathway
                                                  </span>
                                                )}
                                              </div>
                                            </td>
                                          );
                                        }

                                        if (cell.status === 'ELECTIVE') {
                                          return (
                                            <td
                                              key={c.code}
                                              onClick={() => setCourseDetailModalCourse(c)}
                                              className="p-2 text-center border-r border-status-studying-border bg-status-studying-bg/60 hover:bg-status-studying-bg transition-colors cursor-pointer"
                                              title={`${cell.details || 'Elective-eligible (optional)'} · Bấm để xem chi tiết`}
                                            >
                                              <div className="inline-flex flex-col items-center">
                                                <span className="px-1.5 py-0.5 rounded-[var(--radius-sm)] bg-status-studying text-white font-bold text-[11px]">
                                                  Elective
                                                </span>
                                                <span className="text-[11px] font-medium text-status-studying mt-0.5">
                                                  Tự chọn
                                                </span>
                                              </div>
                                            </td>
                                          );
                                        }

                                        if (cell.status === 'NO') {
                                          if (!showIneligibleCells && !isVovCourse(c.code)) {
                                            return (
                                              <td
                                                key={c.code}
                                                className="p-2 text-center text-ink-muted/40 border-r border-border-hairline"
                                              >
                                                —
                                              </td>
                                            );
                                          }

                                          return (
                                            <td
                                              key={c.code}
                                              onClick={() => setCourseDetailModalCourse(c)}
                                              className="p-2 text-center border-r border-status-failed-border/60 bg-status-failed-bg/40 hover:bg-status-failed-bg transition-colors cursor-pointer"
                                              title={cell.details}
                                            >
                                              <div className="inline-flex flex-col items-center">
                                                <span className="px-1.5 py-0.5 rounded-[var(--radius-sm)] bg-status-failed-bg text-status-failed border border-status-failed-border font-bold font-mono text-[11px]">
                                                  NO
                                                </span>
                                                <span className="text-[11px] text-status-failed mt-0.5 line-clamp-1 max-w-[95px]">
                                                  {cell.missingReasons?.[0]?.replace(/^Tích lũy tối thiểu\s*/i, 'Thiếu ') || 'Thiếu ĐK'}
                                                </span>
                                              </div>
                                            </td>
                                          );
                                        }

                                        if (cell.status === 'EXEMPTED') {
                                          return (
                                            <td
                                              key={c.code}
                                              className="p-2 text-center border-r border-slate-400/50 bg-slate-600/15 text-ink-primary"
                                              title={cell.details || 'Sinh viên đã được miễn môn (Exemption)'}
                                            >
                                              <div className="inline-flex flex-col items-center">
                                                <span className="px-1.5 py-0.5 rounded-[var(--radius-sm)] bg-slate-600 text-white font-bold font-mono text-[11px]">
                                                  Exempted
                                                </span>
                                                <span className="text-[11px] font-medium text-slate-700 mt-0.5 whitespace-nowrap">
                                                  Miễn môn
                                                </span>
                                              </div>
                                            </td>
                                          );
                                        }

                                        if (cell.status === 'DONE') {
                                          return (
                                            <td
                                              key={c.code}
                                              className="p-2 text-center border-r border-border-hairline bg-surface-subtle/70 text-ink-muted"
                                              title="Sinh viên đã hoàn thành môn học này"
                                            >
                                              <div className="inline-flex items-center gap-0.5 text-[11px] text-ink-muted font-medium">
                                                <CheckCircle2 className="w-3 h-3 text-ink-muted shrink-0" />
                                                <span>Đã học</span>
                                              </div>
                                            </td>
                                          );
                                        }

                                        if (cell.status === 'STUDYING') {
                                          return (
                                            <td
                                              key={c.code}
                                              className="p-2 text-center border-r border-status-studying-border/70 bg-status-studying-bg/50 text-status-studying"
                                              title="Sinh viên đang học môn này trong kỳ hiện tại"
                                            >
                                              <StatusBadge variant="studying" className="px-1.5 py-0.5">
                                                Đang học
                                              </StatusBadge>
                                            </td>
                                          );
                                        }

                                        return (
                                          <td
                                            key={c.code}
                                            className="p-2 text-center text-ink-muted/40 border-r border-border-hairline"
                                          >
                                            —
                                          </td>
                                        );
                                      })}
                                    </tr>
                                  ))}
                              </React.Fragment>
                            );
                          })}
                      </React.Fragment>
                    );
                  })
                )}
              </tbody>

              {/* Bottom Sticky Summary Rows: Separating YES vs Elective per course */}
              <tfoot className="bg-surface-subtle text-ink-primary sticky bottom-0 z-20 font-bold shadow-(--shadow-elevated)">
                {/* Row 1: Mandatory / Path (YES) */}
                <tr className="border-b border-border-hairline">
                  <td
                    colSpan={6}
                    className="p-2.5 text-right border-r border-slate-300 bg-surface-subtle sticky left-0 z-30 text-xs font-bold text-status-completed"
                  >
                    Σ ĐỦ ĐIỀU KIỆN BẮT BUỘC (YES):
                  </td>
                  <td className="p-2.5 text-center font-mono text-sm text-status-completed bg-emerald-200 border-r-2 border-slate-300 sticky left-[685px] z-30 min-w-[85px]">
                    {summary.totalYesCells}
                  </td>

                  {columns.map((c) => {
                    const isLow = c.totalYesCount > 0 && c.totalYesCount < lowEnrollmentThreshold;
                    const isZero = c.totalYesCount === 0;

                    return (
                      <td
                        key={`yes-${c.code}`}
                        onClick={() => setCourseDetailModalCourse(c)}
                        className={`p-2 text-center border-r border-border-hairline cursor-pointer ${
                          isZero
                            ? 'bg-surface-subtle text-ink-muted'
                            : isLow
                            ? 'bg-status-warning-bg text-status-warning'
                            : 'bg-status-completed-bg text-status-completed'
                        }`}
                        title={`Môn ${c.code}: ${c.totalYesCount} SV đủ ĐK bắt buộc (YES)`}
                      >
                        <div className="font-mono text-xs font-extrabold">
                          {c.totalYesCount}
                        </div>
                        <div className="text-[11px] text-status-completed font-semibold">
                          YES
                        </div>
                      </td>
                    );
                  })}
                </tr>

                {/* Row 2: Elective (Tự chọn / Cross-major) */}
                <tr>
                  <td
                    colSpan={6}
                    className="p-2.5 text-right border-r border-slate-300 bg-surface-subtle sticky left-0 z-30 text-xs font-bold text-status-studying"
                  >
                    Σ ĐỦ ĐIỀU KIỆN TỰ CHỌN (ELECTIVE):
                  </td>
                  <td className="p-2.5 text-center font-mono text-sm text-status-studying bg-sky-200 border-r-2 border-slate-300 sticky left-[685px] z-30 min-w-[85px]">
                    {summary.totalElectiveCells || 0}
                  </td>

                  {columns.map((c) => {
                    const elCount = c.electiveCount || 0;
                    return (
                      <td
                        key={`el-${c.code}`}
                        onClick={() => setCourseDetailModalCourse(c)}
                        className={`p-2 text-center border-r border-border-hairline cursor-pointer ${
                          elCount === 0
                            ? 'bg-surface text-ink-muted'
                            : 'bg-status-studying-bg text-status-studying hover:bg-sky-100'
                        }`}
                        title={`Môn ${c.code}: ${elCount} SV đủ điều kiện hướng tự chọn (Elective)`}
                      >
                        <div className="font-mono text-xs font-extrabold">
                          {elCount}
                        </div>
                        <div className="text-[11px] text-status-studying font-semibold">
                          Elective
                        </div>
                      </td>
                    );
                  })}
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      ) : viewMode === 'roster' ? (
        /* ==================== 4B. COURSE ROSTER VIEW ==================== */
        <div className="flex flex-col lg:flex-row gap-5 items-start">
          {/* Left Panel: Course Selector List (co lại ~28-30% desktop) */}
          <div className="w-full lg:w-[29%] xl:w-[27%] 2xl:w-[25%] shrink-0 bg-surface rounded-[var(--radius-xl)] border border-border-hairline p-4 shadow-(--shadow-card) space-y-3">
            <div className="flex flex-col gap-2 border-b border-border-hairline pb-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <h3 className="text-xs font-bold text-ink-primary uppercase tracking-wider truncate">
                    Danh sách môn ({rosterColumns.length})
                  </h3>
                  {closedUnitSet.size > 0 && (
                    <StatusBadge variant="failed" mono className="px-1.5 py-0">
                      {rosterColumns.filter((c) => isUnitClosedForTerm(c.code, closedUnitSet)).length} CLOSED
                    </StatusBadge>
                  )}
                </div>
                <span className="text-[11px] text-ink-muted shrink-0">
                  {closedCoursesLoading ? 'Đang tải...' : 'Theo kỳ ' + activeTermCode}
                </span>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => exportCourseListToExcel(columns, selectedTerm.label, rows)}
                className="w-full border-status-completed-border text-status-completed bg-status-completed-bg hover:bg-emerald-100/80"
                title="Export unit list + counts"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Xuất Excel danh sách môn ({columns.length})</span>
              </Button>
            </div>

            {/* Quick search course in roster view */}
            <div className="relative">
              <input
                type="text"
                aria-label="Tìm nhanh mã hoặc tên môn học"
                placeholder="Tìm nhanh mã / tên môn..."
                value={rosterCourseSearch}
                onChange={(e) => setRosterCourseSearch(e.target.value)}
                className="w-full text-xs bg-surface-subtle border border-border-hairline rounded-[var(--radius-md)] pl-8 pr-8 py-1.5 text-ink-primary placeholder:text-ink-muted focus:ring-1 focus:ring-brand-red"
              />
              <Search className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-2" />
              {rosterCourseSearch && (
                <button
                  type="button"
                  onClick={() => setRosterCourseSearch('')}
                  aria-label="Xóa tìm kiếm môn học"
                  title="Xóa tìm kiếm"
                  className="absolute right-2 top-2 text-ink-muted hover:text-ink-primary cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="max-h-[620px] xl:max-h-[680px] overflow-y-auto space-y-1.5 pr-1">
              {rosterColumns
                .filter((c) => {
                  if (!rosterCourseSearch.trim()) return true;
                  const q = rosterCourseSearch.trim().toLowerCase();
                  return c.code.toLowerCase().includes(q) || c.name.toLowerCase().includes(q);
                })
                .map((course) => {
                  const isOffSeq =
                    course.sourceType === 'off_sequence' ||
                    course.sheetSources.some((s) => s.includes('Ngoài sequence'));
                  const isClosed = isUnitClosedForTerm(course.code, closedUnitSet);
                  const isSelected = activeSelectedCourse?.code === course.code;
                  const isLow = course.totalYesCount > 0 && course.totalYesCount < lowEnrollmentThreshold;
                  const intakeInfo = courseYesIntakeMap.get(course.code);

                  return (
                    <div
                      key={course.code}
                      role="button"
                      tabIndex={0}
                      onClick={() => {
                        setSelectedRosterCourseCode(course.code);
                        if (course.totalYesCount === 0 && (course.electiveCount || 0) > 0 && rosterFilterMode === 'YES') {
                          setRosterFilterMode('ELECTIVE');
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedRosterCourseCode(course.code);
                          if (course.totalYesCount === 0 && (course.electiveCount || 0) > 0 && rosterFilterMode === 'YES') {
                            setRosterFilterMode('ELECTIVE');
                          }
                        }
                      }}
                      className={`w-full text-left p-3 rounded-[var(--radius-lg)] border transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-red/35 ${
                        isSelected
                          ? isClosed
                            ? 'border-status-failed bg-status-failed-bg/60 shadow-(--shadow-card) ring-1 ring-status-failed'
                            : isOffSeq
                            ? 'border-status-elective bg-status-elective-bg shadow-(--shadow-card) ring-1 ring-status-elective'
                            : 'border-brand-red bg-brand-red-light shadow-(--shadow-card) ring-1 ring-brand-red'
                          : isClosed
                          ? 'border-status-failed-border/80 bg-status-failed-bg/25 hover:bg-status-failed-bg/45 opacity-90'
                          : isOffSeq
                          ? 'border-status-elective-border bg-status-elective-bg/50 border-l-4 border-l-status-elective hover:bg-status-elective-bg'
                          : 'border-border-hairline hover:border-slate-300 hover:bg-surface-subtle'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                          <span
                            className={`font-mono font-bold text-xs ${
                              isClosed
                                ? 'text-status-failed line-through'
                                : isOffSeq
                                ? 'text-status-elective'
                                : 'text-ink-primary'
                            }`}
                          >
                            {course.code}
                          </span>
                          {isClosed && (
                            <StatusBadge variant="failed" mono className="px-1.5 py-0 font-bold">
                              CLOSED
                            </StatusBadge>
                          )}
                          {isOffSeq && (
                            <StatusBadge variant="elective" className="px-1.5 py-0">
                              Added
                            </StatusBadge>
                          )}
                        </div>
                        <span
                          className={`text-xs font-mono font-bold px-2 py-0.5 rounded-full shrink-0 ${
                            isClosed
                              ? 'bg-status-failed-bg text-status-failed border border-status-failed-border'
                              : course.totalYesCount >= 20
                              ? 'bg-emerald-200 text-emerald-900'
                              : course.totalYesCount >= 10
                              ? 'bg-status-completed-bg text-status-completed'
                              : isLow
                              ? 'bg-status-warning-bg text-status-warning'
                              : (course.electiveCount || 0) > 0
                              ? 'bg-status-studying-bg text-status-studying'
                              : isOffSeq
                              ? 'bg-status-elective-bg text-status-elective'
                              : 'bg-surface-subtle text-ink-muted'
                          }`}
                        >
                          {course.totalYesCount > 0
                            ? `${course.totalYesCount} YES`
                            : (course.electiveCount || 0) > 0
                            ? `${course.electiveCount} Elec`
                            : '0 YES'}
                        </span>
                      </div>

                      {/* Intake (YES) list right under subject_code */}
                      {intakeInfo && intakeInfo.count > 0 ? (
                        <div
                          className="text-[11px] text-ink-secondary mt-1 line-clamp-2 leading-tight"
                          title={`Intake (YES): ${intakeInfo.fullText}`}
                        >
                          <span className="font-semibold text-ink-primary">Intake (YES):</span>{' '}
                          <span className="font-mono text-ink-secondary">{intakeInfo.summaryText}</span>
                        </div>
                      ) : (
                        <div className="text-[11px] text-ink-muted mt-0.5">
                          <span>Intake (YES): —</span>
                        </div>
                      )}

                      <div className={`text-xs font-medium truncate mt-1 ${isClosed ? 'text-ink-secondary' : 'text-ink-primary'}`}>
                        {course.name}
                      </div>

                      <div className="flex items-center justify-between gap-2 mt-2 pt-2 border-t border-border-hairline/70">
                        <div className="flex items-center gap-1.5 text-[11px] text-ink-muted min-w-0 flex-wrap">
                          <span className={isOffSeq ? 'font-semibold text-status-elective font-mono' : 'font-mono'}>
                            {course.faculty}
                          </span>
                          <span>·</span>
                          <span className="font-mono">{course.cps} CPS</span>
                          <span>·</span>
                          <span>{isOffSeq ? 'Ngoài sequence' : course.category}</span>
                          {course.retakeCount > 0 && (
                            <>
                              <span>·</span>
                              <span className="text-status-warning font-semibold">
                                {course.retakeCount} học lại
                              </span>
                            </>
                          )}
                        </div>

                        {/* Close Subj. / Re-open action per term */}
                        <div className="shrink-0">
                          {isClosed ? (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={(e) => {
                                e.stopPropagation();
                                setCloseActionError('');
                                setReopenModalCourse(course);
                              }}
                              className="px-2 py-1 text-[11px] border-status-completed-border text-status-completed bg-status-completed-bg hover:bg-emerald-100"
                              title={`Mở lại môn ${course.code} cho kỳ ${activeTermCode}`}
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Re-open</span>
                            </Button>
                          ) : (
                            <Button
                              variant="danger"
                              size="sm"
                              onClick={(e) => {
                                e.stopPropagation();
                                setCloseActionError('');
                                setCloseModalCourse(course);
                              }}
                              className="px-2 py-1 text-[11px]"
                              title={`Đóng môn ${course.code} trong kỳ ${activeTermCode}`}
                            >
                              <Ban className="w-3 h-3" />
                              <span>Close Subj.</span>
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>

          {/* Right Panel: Students Roster for Active Selected Course (rộng ~71-75% desktop) */}
          <div className="w-full lg:flex-1 min-w-0 bg-surface rounded-[var(--radius-xl)] border border-border-hairline p-5 shadow-(--shadow-card) space-y-4">
            {activeSelectedCourse ? (
              <>
                {(() => {
                  const isActiveClosed = isUnitClosedForTerm(activeSelectedCourse.code, closedUnitSet);
                  return (
                    <>
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border-hairline pb-4">
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className={`text-base font-bold font-mono ${isActiveClosed ? 'text-status-failed line-through' : 'text-ink-primary'}`}>
                              {activeSelectedCourse.code}
                            </span>
                            <span className="text-sm font-medium text-ink-secondary">
                              — {activeSelectedCourse.name}
                            </span>
                            {isActiveClosed && (
                              <StatusBadge variant="failed" mono className="font-bold">
                                CLOSED ({activeTermCode})
                              </StatusBadge>
                            )}
                            {(activeSelectedCourse.sourceType === 'off_sequence' ||
                              activeSelectedCourse.sheetSources.some((s) => s.includes('Ngoài sequence'))) && (
                              <StatusBadge variant="elective" icon={<Sparkles className="w-3 h-3" />}>
                                Ngoài sequence (Added)
                              </StatusBadge>
                            )}
                          </div>
                          {activeSelectedCourse.note && (
                            <div className="text-xs text-status-elective bg-status-elective-bg px-2.5 py-1 rounded-[var(--radius-sm)] border border-status-elective-border inline-block">
                              <span className="font-semibold">Ghi chú:</span> {activeSelectedCourse.note}
                            </div>
                          )}
                          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                            <span>Khoa: <strong className="text-ink-primary font-mono">{activeSelectedCourse.faculty}</strong></span>
                            <span>·</span>
                            <span className="font-mono">{activeSelectedCourse.cps} CPS</span>
                            <span>·</span>
                            <span>
                              Tiên quyết:{' '}
                              <strong className="text-ink-primary font-mono">
                                {activeSelectedCourse.requisites || 'None'}
                              </strong>
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {isActiveClosed ? (
                            <Button
                              variant="outline"
                              size="md"
                              onClick={() => {
                                setCloseActionError('');
                                setReopenModalCourse(activeSelectedCourse);
                              }}
                              className="border-status-completed-border text-status-completed bg-status-completed-bg hover:bg-emerald-100"
                              title={`Mở lại môn ${activeSelectedCourse.code} cho kỳ ${activeTermCode}`}
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>Re-open</span>
                            </Button>
                          ) : (
                            <Button
                              variant="danger"
                              size="md"
                              onClick={() => {
                                setCloseActionError('');
                                setCloseModalCourse(activeSelectedCourse);
                              }}
                              title={`Đóng môn ${activeSelectedCourse.code} cho kỳ ${activeTermCode}`}
                            >
                              <Ban className="w-3.5 h-3.5" />
                              <span>Close Subj.</span>
                            </Button>
                          )}

                          {(activeSelectedCourse.sourceType === 'off_sequence' ||
                            customCourses.some((c) => c.code === activeSelectedCourse.code)) && (
                            <Button
                              variant="danger"
                              size="md"
                              onClick={() => handleRemoveCustomCourse(activeSelectedCourse.code)}
                              title="Xóa môn này khỏi pool (soft-delete)"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Xóa khỏi pool</span>
                            </Button>
                          )}

                          <Button
                            variant="outline"
                            size="md"
                            onClick={() => setCourseDetailModalCourse(activeSelectedCourse)}
                            title="Bấm để xem chi tiết môn học & điều kiện tiên quyết"
                          >
                            <Info className="w-3.5 h-3.5 text-status-studying" />
                            <span>Chi tiết môn</span>
                          </Button>

                          <Button
                            variant="primary"
                            size="md"
                            onClick={() => handleExportCourseRoster(activeSelectedCourse, rosterRows)}
                            title="Export Excel (+ Treat)"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Xuất Excel ({activeSelectedCourse.totalYesCount} SV)</span>
                          </Button>

                          <Button
                            variant="outline"
                            size="md"
                            onClick={() => exportSingleCourseRosterToCsv(activeSelectedCourse, rosterRows, selectedTerm.label, rosterFilterMode)}
                            title="Export CSV (+ Treat)"
                          >
                            <Download className="w-3.5 h-3.5 text-ink-muted" />
                            <span>Xuất CSV</span>
                          </Button>
                        </div>
                      </div>

                      {isActiveClosed && (
                        <div className="p-3 rounded-[var(--radius-lg)] bg-status-failed-bg/60 border border-status-failed-border text-xs text-status-failed flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Ban className="w-4 h-4 shrink-0" />
                            <span>
                              Môn <strong>{activeSelectedCourse.code}</strong> đang ở trạng thái <strong>CLOSED</strong> cho kỳ{' '}
                              <strong className="font-mono">{formatSemester(selectedTerm.label || activeTermCode)}</strong> — đã được ẩn khỏi Matrix, Xuất Ma trận (.xlsx) và Programme Map.
                            </span>
                          </div>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setCloseActionError('');
                              setReopenModalCourse(activeSelectedCourse);
                            }}
                            className="border-status-completed-border text-status-completed bg-white hover:bg-emerald-50"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Re-open môn này</span>
                          </Button>
                        </div>
                      )}
                    </>
                  );
                })()}

                {/* KPI interactive cards for this course */}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-center">
                  <button
                    type="button"
                    onClick={() => setRosterFilterMode('YES')}
                    className={`p-3 rounded-[var(--radius-lg)] border text-left transition-all cursor-pointer ${
                      rosterFilterMode === 'YES'
                        ? 'bg-status-completed-bg border-status-completed-border ring-2 ring-status-completed/25'
                        : 'bg-status-completed-bg/50 border-status-completed-border/60 hover:bg-status-completed-bg'
                    }`}
                  >
                    <div className="text-[11px] text-status-completed font-semibold">
                      Đủ ĐK bắt buộc (YES)
                    </div>
                    <div className="text-xl font-bold font-mono text-status-completed mt-0.5">
                      {activeSelectedCourse.totalYesCount} SV
                    </div>
                    <div className="text-[11px] text-status-completed/80 mt-0.5">
                      Đúng path / học lại
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setRosterFilterMode('ELECTIVE')}
                    className={`p-3 rounded-[var(--radius-lg)] border text-left transition-all cursor-pointer ${
                      rosterFilterMode === 'ELECTIVE'
                        ? 'bg-status-studying-bg border-status-studying-border ring-2 ring-status-studying/25'
                        : 'bg-status-studying-bg/50 border-status-studying-border/60 hover:bg-status-studying-bg'
                    }`}
                  >
                    <div className="text-[11px] text-status-studying font-semibold">
                      Tự chọn (Elective)
                    </div>
                    <div className="text-xl font-bold font-mono text-status-studying mt-0.5">
                      {activeSelectedCourse.electiveCount || 0} SV
                    </div>
                    <div className="text-[11px] text-status-studying/80 mt-0.5">
                      Đủ ĐK hướng tự chọn
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setRosterFilterMode('RETAKE')}
                    className={`p-3 rounded-[var(--radius-lg)] border text-left transition-all cursor-pointer ${
                      rosterFilterMode === 'RETAKE'
                        ? 'bg-status-warning-bg border-status-warning-border ring-2 ring-status-warning/25'
                        : 'bg-status-warning-bg/50 border-status-warning-border/60 hover:bg-status-warning-bg'
                    }`}
                  >
                    <div className="text-[11px] text-status-warning font-semibold">
                      Học lại sau Fail
                    </div>
                    <div className="text-xl font-bold font-mono text-status-warning mt-0.5">
                      {activeSelectedCourse.retakeCount} SV
                    </div>
                    <div className="text-[11px] text-status-warning/80 mt-0.5">
                      Cần ưu tiên trả nợ môn
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setRosterFilterMode('NO')}
                    className={`p-3 rounded-[var(--radius-lg)] border text-left transition-all cursor-pointer ${
                      rosterFilterMode === 'NO'
                        ? 'bg-status-failed-bg border-status-failed-border ring-2 ring-status-failed/25'
                        : 'bg-status-failed-bg/50 border-status-failed-border/60 hover:bg-status-failed-bg'
                    }`}
                  >
                    <div className="text-[11px] text-status-failed font-semibold">
                      Chưa đủ ĐK (NO)
                    </div>
                    <div className="text-xl font-bold font-mono text-status-failed mt-0.5">
                      {activeSelectedCourse.totalNoCount} SV
                    </div>
                    <div className="text-[11px] text-status-failed/80 mt-0.5">
                      Thiếu tiên quyết / CPS
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setRosterFilterMode('ALL')}
                    className={`p-3 rounded-[var(--radius-lg)] border text-left transition-all cursor-pointer ${
                      rosterFilterMode === 'ALL'
                        ? 'bg-surface-subtle border-slate-300 ring-2 ring-slate-400/25'
                        : 'bg-surface-subtle/60 border-border-hairline hover:bg-surface-subtle'
                    }`}
                  >
                    <div className="text-[11px] text-ink-primary font-semibold">
                      Tất cả SV được xét
                    </div>
                    <div className="text-xl font-bold font-mono text-ink-primary mt-0.5">
                      {rosterRows.filter((r) => {
                        const c = r.cells.get(activeSelectedCourse.code);
                        return c && c.status !== 'IRRELEVANT';
                      }).length} SV
                    </div>
                    <div className="text-[11px] text-ink-muted mt-0.5">
                      Trong nhóm vận hành
                    </div>
                  </button>
                </div>

                {/* Filter Tabs Bar & Treat Filter */}
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs pt-1 border-b border-border-hairline pb-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex flex-wrap p-0.5 bg-surface-subtle rounded-[var(--radius-md)]">
                      <button
                        type="button"
                        onClick={() => setRosterFilterMode('YES')}
                        className={`px-3 py-1 rounded-[var(--radius-sm)] transition-colors cursor-pointer ${
                          rosterFilterMode === 'YES'
                            ? 'bg-surface text-status-completed font-bold shadow-(--shadow-card)'
                            : 'text-ink-secondary hover:text-ink-primary font-medium'
                        }`}
                      >
                        Đủ điều kiện ({activeSelectedCourse.totalYesCount})
                      </button>
                      <button
                        type="button"
                        onClick={() => setRosterFilterMode('ELECTIVE')}
                        className={`px-3 py-1 rounded-[var(--radius-sm)] transition-colors cursor-pointer ${
                          rosterFilterMode === 'ELECTIVE'
                            ? 'bg-surface text-status-studying font-bold shadow-(--shadow-card)'
                            : 'text-ink-secondary hover:text-ink-primary font-medium'
                        }`}
                      >
                        Tự chọn Elective ({activeSelectedCourse.electiveCount || 0})
                      </button>
                      <button
                        type="button"
                        onClick={() => setRosterFilterMode('RETAKE')}
                        className={`px-3 py-1 rounded-[var(--radius-sm)] transition-colors cursor-pointer ${
                          rosterFilterMode === 'RETAKE'
                            ? 'bg-surface text-status-warning font-bold shadow-(--shadow-card)'
                            : 'text-ink-secondary hover:text-ink-primary font-medium'
                        }`}
                      >
                        Học lại sau Fail ({activeSelectedCourse.retakeCount})
                      </button>
                      <button
                        type="button"
                        onClick={() => setRosterFilterMode('NO')}
                        className={`px-3 py-1 rounded-[var(--radius-sm)] transition-colors cursor-pointer ${
                          rosterFilterMode === 'NO'
                            ? 'bg-surface text-status-failed font-bold shadow-(--shadow-card)'
                            : 'text-ink-secondary hover:text-ink-primary font-medium'
                        }`}
                      >
                        Chưa đủ ĐK ({activeSelectedCourse.totalNoCount})
                      </button>
                      <button
                        type="button"
                        onClick={() => setRosterFilterMode('ALL')}
                        className={`px-3 py-1 rounded-[var(--radius-sm)] transition-colors cursor-pointer ${
                          rosterFilterMode === 'ALL'
                            ? 'bg-surface text-ink-primary font-bold shadow-(--shadow-card)'
                            : 'text-ink-secondary hover:text-ink-primary font-medium'
                        }`}
                      >
                        Tất cả
                      </button>
                    </div>

                    {/* Filter by Treat */}
                    <div className="inline-flex items-center gap-1.5 bg-surface-subtle border border-border-hairline rounded-[var(--radius-md)] px-2.5 py-1">
                      <span className="text-[11px] font-semibold text-ink-secondary">Lọc Treat:</span>
                      <select
                        aria-label="Lọc theo loại Treat"
                        value={rosterTreatFilter}
                        onChange={(e) => setRosterTreatFilter(e.target.value as 'ALL' | 'Core' | 'Major' | 'Elective' | 'OJT' | 'VOV')}
                        className="bg-transparent text-xs font-bold text-ink-primary cursor-pointer focus:outline-none"
                        title="Path treatment"
                      >
                        <option value="ALL">Tất cả Treat</option>
                        <option value="Core">Core</option>
                        <option value="Major">Major</option>
                        <option value="Elective">Elective</option>
                        <option value="OJT">OJT</option>
                        <option value="VOV">VOV</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <span className="text-[11px] text-ink-muted">
                      Hiển thị: <strong className="text-ink-primary font-mono">{filteredAndSortedRosterRows.length}</strong> SV
                    </span>
                    <span className="text-[11px] text-ink-muted">·</span>
                    <span className="text-[11px] text-ink-muted">
                      Môn: <strong className="font-mono text-ink-primary">{activeSelectedCourse.code}</strong>
                    </span>
                  </div>
                </div>

                {/* Table of Students for this Course */}
                <div className="overflow-x-auto max-h-[500px] xl:max-h-[560px] overflow-y-auto border border-border-hairline rounded-[var(--radius-lg)]">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-surface-subtle text-ink-primary sticky top-0 z-10 shadow-(--shadow-card)">
                      <tr>
                        <th className="p-2.5 font-bold border-b border-border-hairline text-center w-12">
                          STT
                        </th>
                        <th className="p-2.5 font-bold border-b border-border-hairline">
                          Mã SV
                        </th>
                        <th className="p-2.5 font-bold border-b border-border-hairline">
                          Họ và tên
                        </th>
                        <th className="p-2.5 font-bold border-b border-border-hairline">
                          Trạng thái SV
                        </th>
                        <th className="p-2.5 font-bold border-b border-border-hairline">
                          Chuyên ngành
                        </th>
                        <th
                          className="p-2.5 font-bold border-b border-border-hairline cursor-pointer hover:bg-slate-200/80 transition-colors select-none group"
                          onClick={() => {
                            setRosterTreatSort('NONE');
                            setRosterPlanDoneSort('NONE');
                            setRosterCurrentOccurSort('NONE');
                            setRosterSoonestSort('NONE');
                            setRosterCpsSort('NONE');
                            setRosterIntakeSort((prev) => (prev === 'NONE' ? 'ASC' : prev === 'ASC' ? 'DESC' : 'NONE'));
                          }}
                          title="Kỳ nhập học của sinh viên (Bấm để sắp xếp)"
                        >
                          <div className="inline-flex items-center gap-1">
                            <span>Intake</span>
                            <ArrowUpDown className={`w-3 h-3 ${rosterIntakeSort !== 'NONE' ? 'text-brand-red' : 'text-ink-muted group-hover:text-ink-primary'}`} />
                          </div>
                        </th>
                        <th
                          className="p-2.5 font-bold border-b border-border-hairline text-center cursor-pointer hover:bg-slate-200/80 transition-colors select-none group"
                          onClick={() => {
                            setRosterTreatSort('NONE');
                            setRosterIntakeSort('NONE');
                            setRosterCurrentOccurSort('NONE');
                            setRosterSoonestSort('NONE');
                            setRosterCpsSort('NONE');
                            setRosterPlanDoneSort((prev) => (prev === 'NONE' ? 'ASC' : prev === 'ASC' ? 'DESC' : 'NONE'));
                          }}
                          title="Plan end term"
                        >
                          <div className="inline-flex items-center justify-center gap-1">
                            <span>Plan done</span>
                            <ArrowUpDown className={`w-3 h-3 ${rosterPlanDoneSort !== 'NONE' ? 'text-brand-red' : 'text-ink-muted group-hover:text-ink-primary'}`} />
                          </div>
                        </th>
                        <th
                          className="p-2.5 font-bold border-b border-border-hairline text-center cursor-pointer hover:bg-slate-200/80 transition-colors select-none group"
                          onClick={() => {
                            setRosterTreatSort('NONE');
                            setRosterIntakeSort('NONE');
                            setRosterPlanDoneSort('NONE');
                            setRosterSoonestSort('NONE');
                            setRosterCpsSort('NONE');
                            setRosterCurrentOccurSort((prev) => (prev === 'NONE' ? 'DESC' : prev === 'DESC' ? 'ASC' : 'NONE'));
                          }}
                          title={`Kỳ tổ chức đang chọn trên UI (${formatSemester(selectedTerm.label)} - ${formatSemester(currentOccurFormatted)}). Bấm để sắp xếp ưu tiên SV đúng lộ trình (right pathway).`}
                        >
                          <div className="inline-flex items-center justify-center gap-1">
                            <span>Current occur</span>
                            <ArrowUpDown className={`w-3 h-3 ${rosterCurrentOccurSort !== 'NONE' ? 'text-brand-red' : 'text-ink-muted group-hover:text-ink-primary'}`} />
                          </div>
                        </th>
                        <th
                          className="p-2.5 font-bold border-b border-border-hairline text-center cursor-pointer hover:bg-slate-200/80 transition-colors select-none group"
                          onClick={() => {
                            setRosterTreatSort('NONE');
                            setRosterIntakeSort('NONE');
                            setRosterPlanDoneSort('NONE');
                            setRosterCurrentOccurSort('NONE');
                            setRosterCpsSort('NONE');
                            setRosterSoonestSort((prev) => (prev === 'NONE' ? 'ASC' : prev === 'ASC' ? 'DESC' : 'NONE'));
                          }}
                          title={`Kỳ sớm nhất sau ${formatSemester(selectedTerm.label)} mà ${activeSelectedCourse.code} có trên lộ trình/mapping (Bấm để sắp xếp)`}
                        >
                          <div className="inline-flex items-center justify-center gap-1">
                            <span>Soonest after</span>
                            <ArrowUpDown className={`w-3 h-3 ${rosterSoonestSort !== 'NONE' ? 'text-brand-red' : 'text-ink-muted group-hover:text-ink-primary'}`} />
                          </div>
                        </th>
                        <th
                          className="p-2.5 font-bold border-b border-border-hairline text-center cursor-pointer hover:bg-slate-200/80 transition-colors select-none group min-w-[95px]"
                          onClick={() => {
                            setRosterIntakeSort('NONE');
                            setRosterPlanDoneSort('NONE');
                            setRosterCurrentOccurSort('NONE');
                            setRosterSoonestSort('NONE');
                            setRosterTreatSort('NONE');
                            setRosterCpsSort((prev) => (prev === 'NONE' ? 'DESC' : prev === 'DESC' ? 'ASC' : 'NONE'));
                          }}
                          title="CPS (earned + studying)"
                        >
                          <div className="inline-flex flex-col items-center">
                            <div className="inline-flex items-center gap-1">
                              <span>CPS xét ĐK</span>
                              <ArrowUpDown className={`w-3 h-3 ${rosterCpsSort !== 'NONE' ? 'text-brand-red' : 'text-ink-muted group-hover:text-ink-primary'}`} />
                            </div>
                            <span className="text-[11px] font-normal text-ink-muted font-sans whitespace-nowrap">(Pass + Đang học)</span>
                          </div>
                        </th>
                        <th
                          className="p-2.5 font-bold border-b border-border-hairline text-center cursor-pointer hover:bg-slate-200/80 transition-colors select-none group"
                          onClick={() => {
                            setRosterIntakeSort('NONE');
                            setRosterPlanDoneSort('NONE');
                            setRosterCurrentOccurSort('NONE');
                            setRosterSoonestSort('NONE');
                            setRosterCpsSort('NONE');
                            setRosterTreatSort((prev) => (prev === 'NONE' ? 'ASC' : prev === 'ASC' ? 'DESC' : 'NONE'));
                          }}
                          title="Path treatment"
                        >
                          <div className="inline-flex items-center justify-center gap-1">
                            <span>Treat</span>
                            <ArrowUpDown className={`w-3 h-3 ${rosterTreatSort !== 'NONE' ? 'text-brand-red' : 'text-ink-muted group-hover:text-ink-primary'}`} />
                          </div>
                        </th>
                        <th className="p-2.5 font-bold border-b border-border-hairline">
                          Kết quả
                        </th>
                        <th className="p-2.5 font-bold border-b border-border-hairline">
                          Chi tiết đánh giá / Lý do
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-hairline">
                      {filteredAndSortedRosterRows.length === 0 ? (
                        <tr>
                          <td colSpan={13} className="p-8 text-center text-ink-muted italic">
                            Không có sinh viên nào khớp với bộ lọc hiện tại.
                          </td>
                        </tr>
                      ) : (
                        filteredAndSortedRosterRows.map((r, idx) => {
                          const cell = r.cells.get(activeSelectedCourse.code)!;
                          return (
                            <tr key={r.student.student_code} className="hover:bg-surface-subtle transition-colors">
                              <td className="p-2.5 text-center text-ink-muted font-mono">
                                {idx + 1}
                              </td>
                              <td className="p-2.5 font-mono font-bold text-ink-primary">
                                <button
                                  type="button"
                                  onClick={() => onSelectStudent?.(r.student)}
                                  className="hover:text-brand-red hover:underline cursor-pointer"
                                  title="Bấm để xem hồ sơ và lộ trình cá nhân của SV"
                                >
                                  {r.student.student_code}
                                </button>
                              </td>
                              <td className="p-2.5 font-medium text-ink-primary">
                                {r.student.full_name}
                              </td>
                              <td className="p-2.5 text-ink-secondary">
                                <StatusBadge
                                  variant={
                                    r.student.status === 'INTAKE COURSE'
                                      ? 'completed'
                                      : r.student.status === 'DEFER'
                                      ? 'warning'
                                      : 'studying'
                                  }
                                >
                                  {getStatusLabel(r.student.status)}
                                </StatusBadge>
                              </td>
                              <td className="p-2.5 text-ink-secondary truncate max-w-[150px]">
                                {r.student.major_intake || r.student.course_intake}
                              </td>
                              <td className="p-2.5 font-mono text-[11px] font-semibold text-ink-primary whitespace-nowrap">
                                {formatSemester(r.student.intake_course || r.student.intake) || '—'}
                              </td>
                              <td
                                className="p-2.5 text-center font-mono text-[11px] font-semibold text-ink-primary whitespace-nowrap"
                                title={`Kỳ thứ 9 kết thúc lộ trình chuẩn: ${formatSemester(cell.planDone || r.planDone) || '—'}`}
                              >
                                {formatSemester(cell.planDone || r.planDone) || '—'}
                              </td>
                              <td
                                className="p-2.5 text-center font-mono text-[11px] font-semibold text-ink-primary whitespace-nowrap"
                                title={`Kỳ tổ chức đang chọn trên UI (${formatSemester(selectedTerm.label)} - ${formatSemester(currentOccurFormatted)})`}
                              >
                                <div className="flex flex-col items-center justify-center leading-tight">
                                  <span className="font-bold text-ink-primary">{formatSemester(cell.currentOccur || currentOccurFormatted)}</span>
                                  {cell.isCurrentRightPathway && (
                                    <StatusBadge
                                      variant="completed"
                                      className="mt-0.5 cursor-help px-1.5 py-0 font-sans"
                                      title={`Đúng cột lộ trình 9 kỳ theo intake ${formatSemester(r.student.intake_course || r.student.intake) || '—'}`}
                                    >
                                      right pathway
                                    </StatusBadge>
                                  )}
                                </div>
                              </td>
                              <td
                                className="p-2.5 text-center font-mono text-[11px] font-semibold text-ink-primary whitespace-nowrap"
                                title={`Kỳ sớm nhất sau ${formatSemester(selectedTerm.label)} mà ${activeSelectedCourse.code} có trên lộ trình/mapping: ${formatSemester(cell.soonestAfter) || '—'}`}
                              >
                                {cell.soonestAfter && cell.soonestAfter !== '—' ? (
                                  <div className="flex flex-col items-center justify-center leading-tight">
                                    <span className={`inline-flex items-center px-2 py-0.5 rounded-[var(--radius-sm)] font-mono text-[11px] font-bold ${
                                      cell.delayNotes && cell.delayNotes.length > 0
                                        ? 'bg-status-warning-bg text-status-warning border border-status-warning-border'
                                        : 'bg-surface-subtle text-ink-primary'
                                    }`}>
                                      {formatSemester(cell.soonestAfter)}
                                    </span>
                                    {cell.isSoonestRightPathway && (
                                      <StatusBadge
                                        variant="completed"
                                        className="mt-0.5 cursor-help px-1.5 py-0 font-sans"
                                        title={`Đúng cột lộ trình 9 kỳ theo intake ${formatSemester(r.student.intake_course || r.student.intake) || '—'}`}
                                      >
                                        right pathway
                                      </StatusBadge>
                                    )}
                                  </div>
                                ) : (
                                  <span className="text-ink-muted font-mono" title="Không thấy mở lại trên mapping">—</span>
                                )}
                              </td>
                              <td className="p-2.5 text-center font-mono font-semibold text-ink-primary whitespace-nowrap">
                                {r.studyingCPS && r.studyingCPS > 0 ? (
                                  <div
                                    className="inline-flex flex-col items-center leading-tight cursor-help"
                                    title={`Bao gồm CPS môn đang Studying (giả định Pass):\n• CPS đã tích lũy (Pass/Transfer): ${r.earnedCPS}\n• CPS đang học (Studying giả định Pass): ${r.studyingCPS}\n• Tổng CPS xét điều kiện: ${r.effectiveCPS ?? (r.earnedCPS + r.studyingCPS)}`}
                                  >
                                    <span className="text-xs font-bold text-ink-primary">
                                      {r.earnedCPS} <span className="text-status-studying font-bold">+{r.studyingCPS}</span>
                                    </span>
                                    <span className="text-[11px] text-ink-muted font-sans">
                                      (= {r.effectiveCPS ?? (r.earnedCPS + r.studyingCPS)})
                                    </span>
                                  </div>
                                ) : (
                                  <span
                                    className="text-xs text-ink-primary font-mono"
                                    title={`CPS đã tích lũy (Pass/Transfer): ${r.earnedCPS}`}
                                  >
                                    {r.earnedCPS}
                                  </span>
                                )}
                              </td>
                              <td className="p-2.5 text-center">
                                {cell.treat === 'Core' ? (
                                  <StatusBadge
                                    variant="studying"
                                    title="Core"
                                  >
                                    Core
                                  </StatusBadge>
                                ) : cell.treat === 'Major' ? (
                                  <StatusBadge
                                    variant="elective"
                                    title="Major"
                                  >
                                    Major
                                  </StatusBadge>
                                ) : cell.treat === 'Elective' ? (
                                  <StatusBadge
                                    variant="warning"
                                    title="Elective"
                                  >
                                    Elective
                                  </StatusBadge>
                                ) : cell.treat === 'OJT' ? (
                                  <StatusBadge
                                    variant="warning"
                                    title="OJT"
                                  >
                                    OJT
                                  </StatusBadge>
                                ) : cell.treat === 'VOV' ? (
                                  <StatusBadge
                                    variant="exempt"
                                    title="VOV"
                                  >
                                    VOV
                                  </StatusBadge>
                                ) : (
                                  <span className="text-ink-muted font-mono" title="Unknown">—</span>
                                )}
                              </td>
                              <td className="p-2.5">
                                {cell.status === 'YES' ? (
                                  cell.reasonType === 'RETAKE' ? (
                                    <div className="inline-flex flex-col items-start gap-0.5">
                                      <StatusBadge variant="completed" mono className="px-1.5 py-0.5">
                                        YES
                                      </StatusBadge>
                                      <span className="text-[11px] font-bold text-status-warning">
                                        Học lại
                                      </span>
                                    </div>
                                  ) : (
                                    <StatusBadge variant="completed" mono className="px-1.5 py-0.5">
                                      YES
                                    </StatusBadge>
                                  )
                                ) : cell.status === 'ELECTIVE' ? (
                                  <span className="inline-flex items-center px-2 py-0.5 rounded-[var(--radius-sm)] bg-status-studying text-white font-bold text-[11px]">
                                    Elective
                                  </span>
                                ) : cell.status === 'NO' ? (
                                  <StatusBadge variant="failed" mono>
                                    NO
                                  </StatusBadge>
                                ) : cell.status === 'EXEMPTED' ? (
                                  <span className="inline-flex items-center px-2 py-0.5 rounded-[var(--radius-sm)] bg-slate-600 text-white font-bold text-[11px]">
                                    Exempted · Miễn môn
                                  </span>
                                ) : cell.status === 'DONE' ? (
                                  <StatusBadge variant="neutral" icon={<CheckCircle2 className="w-3 h-3" />}>
                                    Đã học
                                  </StatusBadge>
                                ) : cell.status === 'STUDYING' ? (
                                  <StatusBadge variant="studying">
                                    Đang học
                                  </StatusBadge>
                                ) : (
                                  <span className="text-ink-muted">—</span>
                                )}
                              </td>
                              <td className="p-2.5 text-ink-secondary">
                                <div>
                                  {cell.status === 'YES' ? (
                                    cell.reasonType === 'RETAKE' ? (
                                      <StatusBadge variant="warning" className="whitespace-normal">
                                        Học lại sau Fail ({cell.details.split('.')[0]})
                                      </StatusBadge>
                                    ) : (
                                      <span className="text-[11px] text-status-completed font-medium">
                                        {cell.details.split('.')[0]}
                                      </span>
                                    )
                                  ) : cell.status === 'ELECTIVE' ? (
                                    <span className="text-[11px] text-status-studying font-medium">
                                      {cell.details.split('.')[0] || 'Elective-eligible (optional)'}
                                    </span>
                                  ) : cell.status === 'NO' ? (
                                    <span className="text-[11px] text-status-failed font-medium">
                                      {cell.missingReasons?.join('; ') || cell.details.split('.')[0]}
                                    </span>
                                  ) : (
                                    <span className="text-[11px] text-ink-muted">
                                      {cell.details}
                                    </span>
                                  )}
                                </div>

                                {/* Visual Delay Risk Badges */}
                                {cell.delayNotes && cell.delayNotes.length > 0 && (
                                  <div className="mt-1 flex flex-wrap gap-1.5">
                                    {cell.delayNotes.map((note, nIdx) => (
                                      <StatusBadge
                                        key={nIdx}
                                        variant={note.includes('OJT') ? 'warning' : 'failed'}
                                        icon={<AlertTriangle className="w-3 h-3" />}
                                        className="whitespace-normal"
                                        title={`Cảnh báo trì hoãn môn: ${note}`}
                                      >
                                        {note}
                                      </StatusBadge>
                                    ))}
                                  </div>
                                )}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </>
            ) : (
              <div className="p-8 text-center text-ink-muted">
                Please select a course on the left to view the student roster.
              </div>
            )}
          </div>
        </div>
      ) : (
        /* ==================== 4C. PROGRAMME MAP VIEW ==================== */
        <div className="bg-surface rounded-[var(--radius-xl)] border border-border-hairline overflow-hidden shadow-(--shadow-card) p-6 space-y-6">
          {/* Header & Controls */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-border-hairline pb-5">
            <div>
              <div className="flex items-center gap-2">
                <GraduationCap className="w-5 h-5 text-brand-red" />
                <h2 className="text-lg font-bold text-ink-primary uppercase tracking-tight">
                  Programme Map – {formatSemester(selectedTerm.dateCode || selectedTerm.label)}
                </h2>
              </div>
              <p className="text-xs text-ink-muted mt-1">
                Standard 9-term path courses for each Intake × Major at Danang location (derived from sequence mapping & Subj. List).
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-2 bg-surface-subtle border border-border-hairline rounded-[var(--radius-md)] px-3 py-1.5">
                <Search className="w-4 h-4 text-ink-muted" />
                <input
                  type="text"
                  aria-label="Search unit code or cohort in Programme Map"
                  placeholder="Search unit code or cohort..."
                  value={pmSearchQuery}
                  onChange={(e) => setPmSearchQuery(e.target.value)}
                  className="bg-transparent text-xs text-ink-primary focus:outline-none w-44"
                />
                {pmSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setPmSearchQuery('')}
                    aria-label="Clear search"
                    className="text-ink-muted hover:text-ink-primary cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <select
                aria-label="Filter Programme Map by faculty"
                value={pmCourseFilter}
                onChange={(e) => setPmCourseFilter(e.target.value)}
                className="bg-surface-subtle border border-border-hairline rounded-[var(--radius-md)] px-3 py-1.5 text-xs text-ink-primary font-medium cursor-pointer"
              >
                <option value="ALL">All Courses (CS, BUS, MCMN)</option>
                <option value="CS">Computer Science (CS)</option>
                <option value="BUS">Business (BUS)</option>
                <option value="MCMN">Media & Communication (MCMN)</option>
              </select>

              <button
                type="button"
                onClick={() => setPmOnlyWithStudents((prev) => !prev)}
                aria-pressed={pmOnlyWithStudents}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-md)] text-xs font-semibold border transition-colors cursor-pointer ${
                  pmOnlyWithStudents
                    ? 'bg-status-studying text-white border-status-studying shadow-(--shadow-card)'
                    : 'bg-surface-subtle text-ink-primary border-border-hairline hover:bg-slate-200/70'
                }`}
                title="Show cohorts with enrolled students and upcoming new intake"
              >
                <Users className="w-3.5 h-3.5" />
                <span>Cohorts w/ Students</span>
                <span
                  className={`px-1.5 py-0.5 rounded-[var(--radius-sm)] font-mono text-[11px] leading-none ${
                    pmOnlyWithStudents
                      ? 'bg-white/20 text-white'
                      : 'bg-surface text-ink-secondary border border-border-hairline'
                  }`}
                >
                  {pmCohortsWithStudentsCount}/{pmTotalCohorts}
                </span>
              </button>

              {/* Export Programme Map Excel Dropdown (Full vs With Students Only) */}
              <div className="relative" ref={pmExportMenuRef}>
                <Button
                  variant="primary"
                  size="md"
                  onClick={() => setPmExportMenuOpen((prev) => !prev)}
                  aria-expanded={pmExportMenuOpen}
                  aria-haspopup="menu"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export Programme Map Excel</span>
                  <ChevronDown className={`w-3.5 h-3.5 transition-transform ${pmExportMenuOpen ? 'rotate-180' : ''}`} />
                </Button>

                {pmExportMenuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 mt-1.5 w-72 bg-surface rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-overlay) py-1.5 z-40 animate-scaleUp"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setPmExportMenuOpen(false);
                        exportProgrammeMapToExcel(programmeMapSections, selectedTerm.label, {
                          cohortStudentsMap,
                          onlyWithStudents: false,
                          latestDbIntakeOrder: activeIntakeOrder,
                        });
                      }}
                      className="w-full px-3.5 py-2.5 text-left hover:bg-surface-subtle transition-colors flex items-start gap-2.5 cursor-pointer"
                    >
                      <FileSpreadsheet className="w-4 h-4 text-brand-red shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-ink-primary">
                          Export Full ({pmTotalCohorts} cohorts)
                        </div>
                        <div className="text-[11px] text-ink-muted mt-0.5">
                          All cohorts on the roadmap, including empty ones
                        </div>
                      </div>
                    </button>
                    <div className="my-1 border-t border-border-hairline" />
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setPmExportMenuOpen(false);
                        exportProgrammeMapToExcel(programmeMapSections, selectedTerm.label, {
                          cohortStudentsMap,
                          onlyWithStudents: true,
                          latestDbIntakeOrder: activeIntakeOrder,
                        });
                      }}
                      className="w-full px-3.5 py-2.5 text-left hover:bg-surface-subtle transition-colors flex items-start gap-2.5 cursor-pointer"
                    >
                      <Users className="w-4 h-4 text-status-studying shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-ink-primary">
                          Export w/ Students Only ({pmCohortsWithStudentsCount} cohorts)
                        </div>
                        <div className="text-[11px] text-ink-muted mt-0.5">
                          Cohorts with students + upcoming new intake ({formatSemester(selectedTerm.dateCode)})
                        </div>
                      </div>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Legend */}
          <div className="flex flex-wrap items-center gap-4 text-xs bg-surface-subtle px-4 py-2.5 rounded-[var(--radius-lg)] border border-border-hairline">
            <span className="font-bold text-ink-primary uppercase tracking-wider text-[11px]">Type Legend:</span>
            <span className="inline-flex items-center gap-1.5">
              <StatusBadge variant="studying" mono>Core</StatusBadge>
              <span className="text-ink-secondary">= Core Course</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <StatusBadge variant="elective" mono>Major</StatusBadge>
              <span className="text-ink-secondary">= Major / Specialisation</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <StatusBadge variant="warning" mono>Elective</StatusBadge>
              <span className="text-ink-secondary">= Elective Slot</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <StatusBadge variant="warning" mono>OJT</StatusBadge>
              <span className="text-ink-secondary">= Internship / OJT</span>
            </span>
          </div>

          {/* Programme Map Sections & Cohort Tables */}
          {visibleProgrammeMapSections.length === 0 ? (
            <div className="p-12 text-center text-ink-muted bg-surface-subtle rounded-[var(--radius-xl)] border border-dashed border-border-hairline">
              <Info className="w-8 h-8 text-ink-muted mx-auto mb-2" />
              <div className="font-semibold text-ink-primary">
                {programmeMapSections.length === 0
                  ? `No units scheduled on roadmap for ${formatSemester(selectedTerm.dateCode || selectedTerm.label)}`
                  : 'No cohorts match the current filters'}
              </div>
              <div className="text-xs text-ink-muted mt-1">
                {programmeMapSections.length === 0
                  ? `Within ${formatSemester(selectedTerm.label || selectedTerm.dateCode)} scope and sequence mapping.`
                  : 'Try clearing the search query or turning off "Cohorts w/ Students".'}
              </div>
            </div>
          ) : (
            <div className="space-y-8">
              {visibleProgrammeMapSections.map((sec) => (
                <div key={sec.courseTitle} className="space-y-4">
                  <div className="flex items-center gap-3 border-b border-border-hairline pb-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-brand-red"></span>
                    <h3 className="text-sm font-bold text-ink-primary tracking-wide uppercase">
                      {sec.courseTitle}
                    </h3>
                  </div>

                  <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                    {sec.filteredCohorts.map(({ cohort, filteredItems, studentsInCohort }) => (
                      <div
                        key={cohort.cohortKey}
                        className="bg-surface rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card) overflow-hidden flex flex-col"
                      >
                        {/* Cohort Header */}
                        <div className="px-4 py-3 bg-surface-subtle border-b border-border-hairline flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <button
                                type="button"
                                onClick={() => {
                                  setCohortModalSearch('');
                                  setSelectedCohortModal({ cohort, courseTitle: sec.courseTitle });
                                }}
                                className="font-mono font-bold text-ink-primary text-xs px-2 py-0.5 bg-surface border border-border-hairline rounded-[var(--radius-sm)] hover:border-brand-red/50 hover:text-brand-red transition-colors cursor-pointer"
                                title="Click to view student list of this cohort"
                              >
                                {cohort.cohortKey}
                              </button>
                              <span className="text-xs font-bold text-ink-primary truncate">
                                {cohort.majorFullName}
                              </span>
                            </div>
                            <div className="text-[11px] text-ink-muted mt-0.5 font-mono">
                              Intake: {cohort.intakeCode} ({cohort.items.length} units in term)
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setCohortModalSearch('');
                              setSelectedCohortModal({ cohort, courseTitle: sec.courseTitle });
                            }}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer shrink-0 ${
                              studentsInCohort.length > 0
                                ? 'bg-status-studying-bg text-status-studying border-status-studying-border hover:bg-status-studying hover:text-white'
                                : 'bg-surface text-ink-muted border-border-hairline hover:bg-surface-subtle hover:text-ink-primary'
                            }`}
                            title="View student list of this cohort"
                          >
                            <Users className="w-3.5 h-3.5" />
                            <span className="font-mono">{studentsInCohort.length}</span>
                            <span>{studentsInCohort.length === 1 ? 'Student' : 'Students'}</span>
                            <ChevronRight className="w-3 h-3" />
                          </button>
                        </div>

                        {/* Cohort Units Table */}
                        <div className="overflow-x-auto flex-1">
                          <table className="w-full text-left border-collapse text-xs">
                            <thead className="bg-surface-subtle/70 text-ink-secondary border-b border-border-hairline">
                              <tr>
                                <th className="p-2.5 font-bold w-10 text-center">No.</th>
                                <th className="p-2.5 font-bold w-24">Unit Code</th>
                                <th className="p-2.5 font-bold">Unit Name</th>
                                <th className="p-2.5 font-bold w-20 text-center">Type</th>
                                <th className="p-2.5 font-bold w-14 text-center">CPS</th>
                                <th className="p-2.5 font-bold">Requisites</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-border-hairline">
                              {filteredItems.map((item) => (
                                <tr key={item.unitCode + item.no} className="hover:bg-surface-subtle transition-colors">
                                  <td className="p-2.5 text-center text-ink-muted font-mono">{item.no}</td>
                                  <td className="p-2.5 font-mono font-bold text-ink-primary">
                                    <span className={item.unitCode === 'Elective' ? 'text-status-elective italic' : ''}>
                                      {item.unitCode}
                                    </span>
                                  </td>
                                  <td className="p-2.5 text-ink-primary font-medium">
                                    {item.unitName}
                                  </td>
                                  <td className="p-2.5 text-center">
                                    <StatusBadge
                                      variant={
                                        item.type === 'Core'
                                          ? 'studying'
                                          : item.type === 'Major'
                                          ? 'elective'
                                          : 'warning'
                                      }
                                    >
                                      {item.type}
                                    </StatusBadge>
                                  </td>
                                  <td className="p-2.5 text-center font-mono text-ink-secondary">{item.cps}</td>
                                  <td className="p-2.5 font-mono text-[11px] text-ink-secondary">
                                    {item.requisites}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Footer Note */}
          <div className="p-4 bg-surface-subtle rounded-[var(--radius-lg)] border border-border-hairline text-xs text-ink-secondary flex items-start gap-2.5">
            <Info className="w-4 h-4 text-ink-muted shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold text-ink-primary">Programme Map Guidance:</span> Programme Map reflects the standard 9-term curriculum pathway for each Intake × Major cohort. For individual student eligibility verification, please refer to the <strong>Matrix (Student × Course)</strong> or <strong>Class Roster</strong> views.
            </div>
          </div>
        </div>
      )}

      {/* 5. Course Detail & Eligibility Modal */}
      <ModalShell
        isOpen={Boolean(courseDetailModalCourse)}
        onClose={() => setCourseDetailModalCourse(null)}
        maxWidthClass="max-w-2xl"
        title={
          courseDetailModalCourse && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono font-bold text-brand-red">{courseDetailModalCourse.code}</span>
              <StatusBadge variant="neutral" mono>{courseDetailModalCourse.faculty}</StatusBadge>
              <StatusBadge variant="studying" mono>{courseDetailModalCourse.cps} CPS</StatusBadge>
            </div>
          )
        }
        subtitle={courseDetailModalCourse?.name}
        footer={
          courseDetailModalCourse && (
            <>
              <Button
                variant="outline"
                size="md"
                onClick={() => {
                  setSelectedRosterCourseCode(courseDetailModalCourse.code);
                  setCourseDetailModalCourse(null);
                  setViewMode('roster');
                }}
              >
                Xem chi tiết ở Danh sách lớp
              </Button>
              <Button
                variant="primary"
                size="md"
                onClick={() => handleExportCourseRoster(courseDetailModalCourse)}
              >
                <Download className="w-3.5 h-3.5" />
                <span>Xuất file Excel lớp này</span>
              </Button>
            </>
          )
        }
      >
        {courseDetailModalCourse && (
          <div className="space-y-4">
            {/* Course Details Info */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-surface-subtle p-3.5 rounded-[var(--radius-lg)] border border-border-hairline">
              <div>
                <span className="text-ink-muted">Điều kiện tiên quyết:</span>
                <div className="font-semibold text-ink-primary font-mono mt-0.5">
                  {courseDetailModalCourse.requisites || 'None'}
                </div>
              </div>
              <div>
                <span className="text-ink-muted">Nguồn lộ trình:</span>
                <div className="font-medium text-ink-primary mt-0.5 line-clamp-2">
                  {courseDetailModalCourse.sheetSources.join(', ') || 'Chương trình chuẩn'}
                </div>
              </div>
            </div>

            {/* Eligibility Stats */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center text-xs">
              <div className="p-2.5 rounded-[var(--radius-md)] bg-status-completed-bg text-status-completed border border-status-completed-border">
                <div className="text-[11px] uppercase font-bold">Đủ ĐK (YES)</div>
                <div className="text-lg font-bold font-mono mt-0.5">{courseDetailModalCourse.totalYesCount}</div>
              </div>
              <div className="p-2.5 rounded-[var(--radius-md)] bg-status-studying-bg text-status-studying border border-status-studying-border">
                <div className="text-[11px] uppercase font-bold">Tự chọn (Elective)</div>
                <div className="text-lg font-bold font-mono mt-0.5">{courseDetailModalCourse.electiveCount || 0}</div>
              </div>
              <div className="p-2.5 rounded-[var(--radius-md)] bg-status-warning-bg text-status-warning border border-status-warning-border">
                <div className="text-[11px] uppercase font-bold">Học lại</div>
                <div className="text-lg font-bold font-mono mt-0.5">{courseDetailModalCourse.retakeCount}</div>
              </div>
              <div className="p-2.5 rounded-[var(--radius-md)] bg-status-failed-bg text-status-failed border border-status-failed-border">
                <div className="text-[11px] uppercase font-bold">Chưa đủ ĐK</div>
                <div className="text-lg font-bold font-mono mt-0.5">{courseDetailModalCourse.totalNoCount}</div>
              </div>
              <div className="p-2.5 rounded-[var(--radius-md)] bg-surface-subtle text-ink-primary border border-border-hairline">
                <div className="text-[11px] uppercase font-bold text-ink-secondary">Đã học trước</div>
                <div className="text-lg font-bold font-mono mt-0.5">{courseDetailModalCourse.doneCount}</div>
              </div>
            </div>
          </div>
        )}
      </ModalShell>

      {/* 6. Add Custom Course Modal */}
      <ModalShell
        isOpen={isAddCourseModalOpen}
        onClose={() => {
          setIsAddCourseModalOpen(false);
          setAddCourseError('');
        }}
        maxWidthClass="max-w-xl"
        icon={<Plus className="w-4 h-4 text-brand-red" />}
        title="Thêm môn ngoài lộ trình"
        subtitle={
          <>
            Thêm môn vào kỳ tổ chức <strong className="text-ink-primary font-mono">{formatSemester(selectedTerm.label || selectedTerm.dateCode)}</strong> để đánh giá danh sách sinh viên đủ điều kiện.
          </>
        }
        footer={
          <>
            <Button
              variant="outline"
              size="md"
              onClick={() => {
                setIsAddCourseModalOpen(false);
                setAddCourseError('');
              }}
            >
              Hủy
            </Button>
            <Button
              variant="primary"
              size="md"
              onClick={handleAddCustomCourse}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Thêm vào kỳ tổ chức</span>
            </Button>
          </>
        }
      >
        <div className="space-y-5">
          {/* Segmented Option Selector: 1. Thuộc sequence vs 2. Ngoài sequence */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => {
                setAddCourseType('sequence');
                setAddCourseError('');
              }}
              className={`flex flex-col items-start p-3.5 rounded-[var(--radius-lg)] border text-left transition-all cursor-pointer ${
                addCourseType === 'sequence'
                  ? 'bg-status-studying-bg/70 border-status-studying-border ring-2 ring-status-studying/20'
                  : 'bg-surface-subtle border-border-hairline hover:bg-slate-200/60'
              }`}
            >
              <div className="flex items-center gap-2">
                <div
                  className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold font-mono ${
                    addCourseType === 'sequence'
                      ? 'bg-status-studying text-white'
                      : 'bg-slate-200 text-ink-secondary'
                  }`}
                >
                  1
                </div>
                <span
                  className={`text-xs font-bold ${
                    addCourseType === 'sequence' ? 'text-status-studying' : 'text-ink-primary'
                  }`}
                >
                  Thuộc sequence
                </span>
              </div>
              <span className="text-[11px] text-ink-muted mt-1 pl-7">
                Môn có tồn tại trong file mapping / sequence sheet
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setAddCourseType('off_sequence');
                setAddCourseError('');
              }}
              className={`flex flex-col items-start p-3.5 rounded-[var(--radius-lg)] border text-left transition-all cursor-pointer ${
                addCourseType === 'off_sequence'
                  ? 'bg-status-elective-bg/70 border-status-elective-border ring-2 ring-status-elective/20'
                  : 'bg-surface-subtle border-border-hairline hover:bg-slate-200/60'
              }`}
            >
              <div className="flex items-center gap-2">
                <div
                  className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold font-mono ${
                    addCourseType === 'off_sequence'
                      ? 'bg-status-elective text-white'
                      : 'bg-slate-200 text-ink-secondary'
                  }`}
                >
                  2
                </div>
                <span
                  className={`text-xs font-bold ${
                    addCourseType === 'off_sequence' ? 'text-status-elective' : 'text-ink-primary'
                  }`}
                >
                  Ngoài sequence (Ngoài mapping)
                </span>
              </div>
              <span className="text-[11px] text-ink-muted mt-1 pl-7">
                Môn không tồn tại trong file mapping (nhập tay)
              </span>
            </button>
          </div>

          {/* TAB 1: Thuộc sequence Form */}
          {addCourseType === 'sequence' ? (
            <div className="space-y-3 p-4 bg-surface-subtle/70 rounded-[var(--radius-lg)] border border-border-hairline">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-ink-primary flex items-center justify-between">
                  <span>Mã môn học (Subject code):</span>
                  <span className="text-[11px] font-normal text-ink-muted">Tự động lấy thông tin từ catalog</span>
                </label>
                <input
                  type="text"
                  aria-label="Mã môn học (Subject code)"
                  placeholder="Ví dụ: COS10009, INF10003, SWE20001..."
                  value={seqCourseInput}
                  onChange={(e) => {
                    setSeqCourseInput(e.target.value.toUpperCase());
                    setAddCourseError('');
                  }}
                  className="w-full text-xs font-mono uppercase bg-surface border border-border-hairline rounded-[var(--radius-md)] px-3 py-2 text-ink-primary focus:ring-2 focus:ring-status-studying/30 focus:border-status-studying"
                  autoFocus
                />
              </div>

              {/* Catalog match feedback */}
              {seqCourseInput.trim() && (
                (() => {
                  const code = seqCourseInput.trim().toUpperCase();
                  const cat = dataset.courseCatalog.get(code);
                  if (cat) {
                    return (
                      <div className="p-3 bg-status-completed-bg/80 border border-status-completed-border rounded-[var(--radius-md)] text-xs space-y-1">
                        <div className="flex items-center gap-2 text-status-completed font-semibold">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>Tìm thấy môn: <strong>{cat.name}</strong></span>
                        </div>
                        <div className="text-[11px] text-status-completed pl-5 flex flex-wrap items-center gap-2">
                          <span>Khoa: {cat.faculty}</span>
                          <span>·</span>
                          <span className="font-mono">{cat.cps} CPS</span>
                          <span>·</span>
                          <span>Tiên quyết: <strong className="font-mono">{cat.requisites || 'None'}</strong></span>
                        </div>
                      </div>
                    );
                  } else if (code.length >= 4) {
                    return (
                      <div className="p-3 bg-status-warning-bg/80 border border-status-warning-border rounded-[var(--radius-md)] text-xs space-y-2">
                        <div className="flex items-start gap-2 text-status-warning">
                          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                          <div>
                            <span>Mã môn <strong className="font-mono">{code}</strong> chưa có trong file catalog / sequence sheets.</span>
                            <p className="text-[11px] text-status-warning/90 mt-0.5">
                              Vui lòng chuyển sang tab "Ngoài sequence" để tự nhập tên môn và điều kiện tiên quyết.
                            </p>
                          </div>
                        </div>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setAddCourseType('off_sequence');
                            setOffSeqCode(code);
                            setAddCourseError('');
                          }}
                          className="ml-6 border-status-elective-border text-status-elective bg-status-elective-bg hover:bg-purple-100"
                        >
                          <span>Chuyển sang "Ngoài sequence" với mã {code}</span>
                          <ChevronRight className="w-3 h-3" />
                        </Button>
                      </div>
                    );
                  }
                  return null;
                })()
              )}
            </div>
          ) : (
            /* TAB 2: Ngoài sequence (Ngoài mapping) Form */
            <div className="space-y-4 p-4 bg-status-elective-bg/30 rounded-[var(--radius-lg)] border border-status-elective-border">
              <div className="text-xs text-status-elective bg-status-elective-bg p-2.5 rounded-[var(--radius-md)] border border-status-elective-border">
                Môn ngoài sequence được mở cho kỳ đang chọn và xếp theo diện ngoài lộ trình (Elective). Toàn bộ logic đánh giá tiên quyết (Studying giả định Pass, effective CPS = earned + studying) áp dụng đầy đủ.
              </div>

              {/* 1. Subject code */}
              <div className="space-y-1">
                <label className="text-xs font-bold text-ink-primary flex items-center justify-between">
                  <span>Subject code (Mã môn học) <span className="text-status-failed">*</span>:</span>
                  <span className="text-[11px] text-ink-muted font-normal">Tự động viết hoa</span>
                </label>
                <input
                  type="text"
                  aria-label="Subject code (Mã môn học)"
                  placeholder="Ví dụ: DCO10001, COS30043, INF30015, SWE40006..."
                  value={offSeqCode}
                  onChange={(e) => {
                    const codeVal = e.target.value.toUpperCase();
                    setOffSeqCode(codeVal);
                    setAddCourseError('');
                    const match = effectiveCourseCatalog.get(codeVal);
                    if (match) {
                      setOffSeqName(match.name);
                      setOffSeqRequisites(match.requisites || 'None');
                      setOffSeqCps(match.cps || 12.5);
                      if (match.faculty === 'CS' || match.faculty === 'BUS' || match.faculty === 'MCMN' || match.faculty === 'MN-MMDESV') {
                        setOffSeqFaculty(match.faculty);
                      }
                    } else if (codeVal.startsWith('DCO')) {
                      setOffSeqFaculty('MN-MMDESV');
                    }
                  }}
                  className="w-full text-xs font-mono uppercase bg-surface border border-border-hairline rounded-[var(--radius-md)] px-3 py-2 text-ink-primary focus:ring-2 focus:ring-status-elective/30 focus:border-status-elective"
                  autoFocus
                />
              </div>

              {/* 2. Subject name */}
              <div className="space-y-1">
                <label className="text-xs font-bold text-ink-primary">
                  Subject name (Tên môn học) <span className="text-status-failed">*</span>:
                </label>
                <input
                  type="text"
                  aria-label="Subject name (Tên môn học)"
                  placeholder="Ví dụ: Concepts and Narratives, Advanced Web Development..."
                  value={offSeqName}
                  onChange={(e) => {
                    setOffSeqName(e.target.value);
                    setAddCourseError('');
                  }}
                  className="w-full text-xs bg-surface border border-border-hairline rounded-[var(--radius-md)] px-3 py-2 text-ink-primary focus:ring-2 focus:ring-status-elective/30 focus:border-status-elective"
                />
              </div>

              {/* 3. Faculty (Choice: CS | BUS | MCMN | MN-MMDESV) */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-ink-primary flex items-center justify-between">
                  <span>Khoa / Viện / Minor <span className="text-status-failed">*</span>:</span>
                  <span className="text-[11px] text-ink-muted font-normal">Bắt buộc chọn 1</span>
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(['CS', 'BUS', 'MCMN', 'MN-MMDESV'] as const).map((fac) => {
                    const isSelected = offSeqFaculty === fac;
                    return (
                      <button
                        key={fac}
                        type="button"
                        onClick={() => {
                          setOffSeqFaculty(fac);
                          setAddCourseError('');
                        }}
                        className={`py-2 px-2.5 rounded-[var(--radius-md)] text-xs font-bold border transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                          isSelected
                            ? 'bg-status-elective text-white border-status-elective shadow-(--shadow-card)'
                            : 'bg-surface text-ink-primary border-border-hairline hover:border-status-elective-border hover:bg-status-elective-bg/60'
                        }`}
                      >
                        <span className="truncate font-mono">{fac}</span>
                        {isSelected && <Check className="w-3.5 h-3.5 text-white shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 4. CPS & Note */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-ink-primary">
                    Tín chỉ (CPS):
                  </label>
                  <input
                    type="number"
                    aria-label="Tín chỉ (CPS)"
                    step="12.5"
                    min="0"
                    placeholder="12.5"
                    value={offSeqCps}
                    onChange={(e) => setOffSeqCps(parseFloat(e.target.value) || 12.5)}
                    className="w-full text-xs font-mono bg-surface border border-border-hairline rounded-[var(--radius-md)] px-3 py-2 text-ink-primary focus:ring-2 focus:ring-status-elective/30 focus:border-status-elective"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-ink-primary">
                    Ghi chú môn học (Tùy chọn):
                  </label>
                  <input
                    type="text"
                    aria-label="Ghi chú môn học (Tùy chọn)"
                    placeholder="Ví dụ: Mở theo nhu cầu DN, liên kết kỳ hè..."
                    value={offSeqNote}
                    onChange={(e) => setOffSeqNote(e.target.value)}
                    className="w-full text-xs bg-surface border border-border-hairline rounded-[var(--radius-md)] px-3 py-2 text-ink-primary focus:ring-2 focus:ring-status-elective/30 focus:border-status-elective"
                  />
                </div>
              </div>

              {/* 3. Requisites */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-ink-primary">
                    Điều kiện tiên quyết (Requisites):
                  </label>
                  <span className="text-[11px] text-ink-muted font-normal">
                    Để trống hoặc gõ "NONE" = không có điều kiện
                  </span>
                </div>
                <input
                  type="text"
                  aria-label="Điều kiện tiên quyết (Requisites)"
                  placeholder="Ví dụ: NONE hoặc (P) 100 cps AND COS10009"
                  value={offSeqRequisites}
                  onChange={(e) => {
                    setOffSeqRequisites(e.target.value);
                    setAddCourseError('');
                  }}
                  className="w-full text-xs font-mono bg-surface border border-border-hairline rounded-[var(--radius-md)] px-3 py-2 text-ink-primary focus:ring-2 focus:ring-status-elective/30 focus:border-status-elective"
                />

                {/* Format Guide & Clickable Example Chips */}
                <div className="p-3 bg-surface rounded-[var(--radius-md)] border border-border-hairline space-y-2 text-xs">
                  <div className="text-[11px] font-semibold text-ink-secondary">
                    Định dạng mẫu (Bấm vào để điền nhanh):
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { label: 'NONE', value: 'NONE', tip: 'Không có ĐK (None)' },
                      { label: '(P) 87.5 cps', value: '(P) 87.5 cps', tip: 'Điều kiện CPS' },
                      { label: '(P) 100 cps AND COS10009', value: '(P) 100 cps AND COS10009', tip: 'Kết hợp CPS + môn' },
                      { label: '(P) COS10009 OR COS10005', value: '(P) COS10009 OR COS10005', tip: 'Nhiều môn OR' },
                      { label: '(Concurrent-Req) INF20003', value: '(Concurrent-Req) INF20003', tip: 'Học cùng kỳ / trước' },
                      { label: '(P) COS20007 AND 150 cps', value: '(P) COS20007 AND 150 cps', tip: 'Môn + CPS' },
                    ].map((item) => (
                      <button
                        key={item.label}
                        type="button"
                        onClick={() => setOffSeqRequisites(item.value)}
                        className="px-2 py-1 rounded-[var(--radius-sm)] bg-surface-subtle hover:bg-status-elective-bg hover:text-status-elective text-ink-primary font-mono text-[11px] border border-border-hairline transition-colors cursor-pointer"
                        title={item.tip}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                  <div className="text-[11px] text-ink-muted">
                    * Môn đang Studying được tính như đã Pass; CPS bao gồm cả môn đang học (Effective CPS = Earned + Studying).
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Error Message */}
          {addCourseError && (
            <div className="p-3 bg-status-failed-bg border border-status-failed-border text-status-failed text-xs rounded-[var(--radius-lg)] flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{addCourseError}</span>
            </div>
          )}
        </div>
      </ModalShell>

      {/* 7. Programme Map Cohort Student List Modal */}
      {(() => {
        const modalCohort = selectedCohortModal?.cohort;
        const modalStudents = modalCohort
          ? cohortStudentsMap.get(getCohortLookupKey(modalCohort.sheetCode, modalCohort.intakeCode)) || []
          : [];
        const q = cohortModalSearch.trim().toLowerCase();
        const filteredModalStudents = q
          ? modalStudents.filter(
              (stu) =>
                (stu.student_code || '').toLowerCase().includes(q) ||
                (stu.full_name || '').toLowerCase().includes(q) ||
                (stu.student_login || '').toLowerCase().includes(q) ||
                getStatusLabel(stu.status).toLowerCase().includes(q)
            )
          : modalStudents;

        return (
          <ModalShell
            isOpen={Boolean(selectedCohortModal)}
            onClose={() => setSelectedCohortModal(null)}
            maxWidthClass="max-w-3xl"
            icon={<Users className="w-4 h-4 text-brand-red" />}
            title={
              modalCohort ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-bold text-brand-red">{modalCohort.cohortKey}</span>
                  <span>—</span>
                  <span>{modalCohort.majorFullName}</span>
                </div>
              ) : undefined
            }
            subtitle={
              selectedCohortModal
                ? `${selectedCohortModal.courseTitle} · Intake ${selectedCohortModal.cohort.intakeCode} · ${modalStudents.length} ${modalStudents.length === 1 ? 'student' : 'students'}`
                : undefined
            }
            footer={
              selectedCohortModal && (
                <>
                  <Button variant="outline" size="md" onClick={() => setSelectedCohortModal(null)}>
                    Close
                  </Button>
                  <Button
                    variant="primary"
                    size="md"
                    disabled={modalStudents.length === 0}
                    onClick={() =>
                      exportCohortStudentsToExcel(
                        selectedCohortModal.cohort,
                        selectedCohortModal.courseTitle,
                        selectedTerm.label,
                        modalStudents
                      )
                    }
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export Cohort Students (.xlsx)</span>
                  </Button>
                </>
              )
            }
          >
            {modalCohort && (
              <div className="space-y-4">
                {modalStudents.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="relative flex-1 min-w-52">
                      <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-2.5" />
                      <input
                        type="text"
                        aria-label="Filter students in cohort"
                        placeholder="Search by Student ID, name, login..."
                        value={cohortModalSearch}
                        onChange={(e) => setCohortModalSearch(e.target.value)}
                        className="w-full text-xs bg-surface-subtle border border-border-hairline rounded-[var(--radius-md)] pl-8 pr-8 py-2 text-ink-primary focus:outline-none focus:ring-2 focus:ring-brand-red/25"
                      />
                      {cohortModalSearch && (
                        <button
                          type="button"
                          onClick={() => setCohortModalSearch('')}
                          aria-label="Clear student filter"
                          className="absolute right-2.5 top-2.5 text-ink-muted hover:text-ink-primary cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <div className="text-xs text-ink-muted font-mono">
                      Showing {filteredModalStudents.length} / {modalStudents.length}
                    </div>
                  </div>
                )}

                {filteredModalStudents.length === 0 ? (
                  <div className="p-8 text-center text-ink-muted bg-surface-subtle rounded-[var(--radius-lg)] border border-dashed border-border-hairline">
                    <Users className="w-7 h-7 text-ink-muted mx-auto mb-2" />
                    <div className="text-xs font-semibold text-ink-primary">
                      {modalStudents.length === 0
                        ? `No students found in ${modalCohort.cohortKey} under the selected status filter.`
                        : 'No students match your search query.'}
                    </div>
                    {modalStudents.length === 0 && (
                      <div className="text-[11px] text-ink-muted mt-1">
                        Adjust "Nhóm SV đưa vào" above if you want to include Graduated, DO, or Pre-Uni students.
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="border border-border-hairline rounded-[var(--radius-lg)] overflow-hidden">
                    <div className="overflow-x-auto max-h-[52vh]">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead className="bg-surface-subtle text-ink-secondary border-b border-border-hairline sticky top-0 z-10">
                          <tr>
                            <th className="p-2.5 font-bold w-10 text-center">#</th>
                            <th className="p-2.5 font-bold w-28">Student ID</th>
                            <th className="p-2.5 font-bold">Full Name</th>
                            <th className="p-2.5 font-bold">Login</th>
                            <th className="p-2.5 font-bold">Status</th>
                            <th className="p-2.5 font-bold text-center w-20">CPS</th>
                            {onSelectStudent && <th className="p-2.5 font-bold text-right w-24">Action</th>}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border-hairline">
                          {filteredModalStudents.map((stu, idx) => (
                            <tr key={stu.student_code || stu.student_login || idx} className="hover:bg-surface-subtle transition-colors">
                              <td className="p-2.5 text-center font-mono text-ink-muted">{idx + 1}</td>
                              <td className="p-2.5 font-mono font-bold text-ink-primary">{stu.student_code}</td>
                              <td className="p-2.5 font-medium text-ink-primary">{stu.full_name}</td>
                              <td className="p-2.5 font-mono text-ink-secondary">{stu.student_login}</td>
                              <td className="p-2.5">
                                <StatusBadge variant="neutral">
                                  {getStatusLabel(stu.status)}
                                </StatusBadge>
                              </td>
                              <td className="p-2.5 text-center font-mono text-ink-secondary">
                                {stu.total_credit_complete || '—'}
                              </td>
                              {onSelectStudent && (
                                <td className="p-2.5 text-right">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedCohortModal(null);
                                      onSelectStudent(stu);
                                    }}
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-[var(--radius-sm)] text-[11px] font-semibold text-brand-red hover:bg-brand-red/10 transition-colors cursor-pointer"
                                  >
                                    <span>Pathway</span>
                                    <ExternalLink className="w-3 h-3" />
                                  </button>
                                </td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}
          </ModalShell>
        );
      })()}

      {/* 8. Close Subject Confirmation Modal */}
      <ModalShell
        isOpen={Boolean(closeModalCourse)}
        onClose={() => {
          if (!isSubmittingCloseAction) {
            setCloseModalCourse(null);
            setCloseActionError('');
          }
        }}
        maxWidthClass="max-w-lg"
        icon={<Ban className="w-4 h-4 text-status-failed" />}
        title={
          closeModalCourse ? (
            <div className="flex flex-wrap items-center gap-2">
              <span>Đóng môn học</span>
              <span className="font-mono font-bold text-brand-red">{closeModalCourse.code}</span>
            </div>
          ) : undefined
        }
        subtitle={
          closeModalCourse
            ? `${closeModalCourse.name} · Kỳ tổ chức: ${formatSemester(selectedTerm.label || activeTermCode)}`
            : undefined
        }
        footer={
          closeModalCourse && (
            <>
              <Button
                variant="outline"
                size="md"
                disabled={isSubmittingCloseAction}
                onClick={() => {
                  setCloseModalCourse(null);
                  setCloseActionError('');
                }}
              >
                Hủy
              </Button>
              <Button
                variant="primary"
                size="md"
                loading={isSubmittingCloseAction}
                onClick={handleConfirmCloseCourse}
              >
                <Ban className="w-3.5 h-3.5" />
                <span>{isSubmittingCloseAction ? 'Đang lưu...' : 'Xác nhận Close Subj.'}</span>
              </Button>
            </>
          )
        }
      >
        {closeModalCourse && (
          <div className="space-y-4 text-xs">
            <div className="p-3.5 rounded-[var(--radius-lg)] bg-surface-subtle border border-border-hairline space-y-1.5">
              <div>
                <span className="text-ink-muted">Môn học: </span>
                <strong className="font-mono text-ink-primary">{closeModalCourse.code}</strong>
                <span className="text-ink-primary"> — {closeModalCourse.name}</span>
              </div>
              <div>
                <span className="text-ink-muted">Kỳ tổ chức áp dụng: </span>
                <strong className="font-mono text-brand-red">
                  {formatSemester(selectedTerm.label || activeTermCode)}
                </strong>
              </div>
            </div>

            <div className="p-3.5 rounded-[var(--radius-lg)] bg-status-warning-bg/70 border border-status-warning-border text-status-warning space-y-1.5">
              <div className="font-bold flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Tác động khi đóng môn trong kỳ {formatSemester(selectedTerm.label || activeTermCode)}:</span>
              </div>
              <ul className="list-disc pl-5 space-y-1 text-ink-primary">
                <li><strong>Matrix (Student × Course)</strong> sẽ không còn cột môn {closeModalCourse.code}.</li>
                <li><strong>Xuất toàn bộ Ma trận (.xlsx)</strong> sẽ không còn cột môn {closeModalCourse.code}.</li>
                <li><strong>Programme Map</strong> sẽ không liệt kê môn {closeModalCourse.code} cho mọi cohort trong kỳ {formatSemester(selectedTerm.label || activeTermCode)}.</li>
                <li><strong>Danh sách môn (Class Roster)</strong> vẫn giữ môn này với nhãn <strong>CLOSED</strong> để bạn có thể <strong>Re-open</strong> bất kỳ lúc nào.</li>
                <li>Không xóa dữ liệu gốc trong Subj. List, sequence mapping, transcript hay các kỳ tổ chức khác.</li>
              </ul>
            </div>

            {closeActionError && (
              <div className="p-3 rounded-[var(--radius-md)] bg-status-failed-bg border border-status-failed-border text-status-failed flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{closeActionError}</span>
              </div>
            )}
          </div>
        )}
      </ModalShell>

      {/* 9. Re-open Subject Confirmation Modal */}
      <ModalShell
        isOpen={Boolean(reopenModalCourse)}
        onClose={() => {
          if (!isSubmittingCloseAction) {
            setReopenModalCourse(null);
            setCloseActionError('');
          }
        }}
        maxWidthClass="max-w-md"
        icon={<RotateCcw className="w-4 h-4 text-status-completed" />}
        title={
          reopenModalCourse ? (
            <div className="flex flex-wrap items-center gap-2">
              <span>Mở lại môn học</span>
              <span className="font-mono font-bold text-status-completed">{reopenModalCourse.code}</span>
            </div>
          ) : undefined
        }
        subtitle={
          reopenModalCourse
            ? `${reopenModalCourse.name} · Kỳ tổ chức: ${formatSemester(selectedTerm.label || activeTermCode)}`
            : undefined
        }
        footer={
          reopenModalCourse && (
            <>
              <Button
                variant="outline"
                size="md"
                disabled={isSubmittingCloseAction}
                onClick={() => {
                  setReopenModalCourse(null);
                  setCloseActionError('');
                }}
              >
                Hủy
              </Button>
              <Button
                variant="primary"
                size="md"
                loading={isSubmittingCloseAction}
                onClick={handleConfirmReopenCourse}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{isSubmittingCloseAction ? 'Đang mở...' : 'Xác nhận Re-open'}</span>
              </Button>
            </>
          )
        }
      >
        {reopenModalCourse && (
          <div className="space-y-3 text-xs">
            <p className="text-ink-primary leading-relaxed">
              Mở lại môn <strong className="font-mono">{reopenModalCourse.code}</strong> ({reopenModalCourse.name}) cho kỳ{' '}
              <strong className="font-mono">{formatSemester(selectedTerm.label || activeTermCode)}</strong>?
              Môn này sẽ hiển thị trở lại trong <strong>Matrix</strong>, <strong>Xuất Ma trận (.xlsx)</strong> và <strong>Programme Map</strong> của kỳ này.
            </p>

            {closeActionError && (
              <div className="p-3 rounded-[var(--radius-md)] bg-status-failed-bg border border-status-failed-border text-status-failed flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{closeActionError}</span>
              </div>
            )}
          </div>
        )}
      </ModalShell>

      {/* Modal: Include Reflection Sheet (Upload Enrolled Student ID + Study Package Code) */}
      <ModalShell
        isOpen={isReflectionModalOpen}
        onClose={() => {
          if (!isExportingReflection) {
            setIsReflectionModalOpen(false);
          }
        }}
        maxWidthClass="max-w-lg"
        icon={<FileSpreadsheet className="w-4 h-4 text-status-studying" />}
        title="Include reflection sheet"
        subtitle="Upload file Excel đối chiếu môn đã enroll (Student ID = Student ID AU)"
        footer={
          <>
            <Button
              variant="outline"
              size="md"
              disabled={isExportingReflection}
              onClick={() => setIsReflectionModalOpen(false)}
            >
              Đóng
            </Button>
            <Button
              variant="primary"
              size="md"
              disabled={!reflectionParsed || isParsingReflection}
              loading={isExportingReflection}
              onClick={handleDownloadWithReflection}
            >
              <Download className="w-3.5 h-3.5" />
              <span>
                {isExportingReflection ? 'Đang tạo Excel...' : 'Download Matrix + Reflection'}
              </span>
            </Button>
          </>
        }
      >
        <div className="space-y-4 text-xs">
          <div className="p-3 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline space-y-1.5 text-ink-secondary">
            <p className="font-semibold text-ink-primary">
              Cấu trúc file Excel tải lên (không quy định tên file):
            </p>
            <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
              <li>
                Cột 1: <strong className="font-mono text-ink-primary">Student ID</strong> (khớp với{' '}
                <strong className="font-mono text-ink-primary">Student ID (AU)</strong>)
              </li>
              <li>
                Cột 2: <strong className="font-mono text-ink-primary">Study Package Code</strong> (mã môn SV đã enroll)
              </li>
              <li>
                Tab <strong className="font-mono text-ink-primary">Reflection</strong> giữ nguyên màu ma trận, xóa text trạng thái, điền{' '}
                <strong className="font-mono text-ink-primary">x</strong> vào môn đã enroll, thêm cột{' '}
                <strong className="font-mono text-ink-primary">Enrolled</strong> dùng hàm{' '}
                <strong className="font-mono text-ink-primary">COUNTA</strong> bên phải cột{' '}
                <strong className="font-mono text-ink-primary">Incl. Re-study</strong> và ghi chú các môn đăng ký không mở ở cột{' '}
                <strong className="font-mono text-ink-primary">Note (Not Opened)</strong>.
              </li>
            </ul>
          </div>

          {/* File Picker */}
          <div>
            <input
              ref={reflectionFileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleSelectReflectionFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => reflectionFileInputRef.current?.click()}
              disabled={isParsingReflection || isExportingReflection}
              className="w-full border-2 border-dashed border-border-hairline hover:border-brand-red/60 bg-surface hover:bg-surface-subtle/70 rounded-[var(--radius-lg)] p-5 text-center transition-colors cursor-pointer"
            >
              <Upload className="w-6 h-6 text-brand-red mx-auto mb-2" />
              <div className="text-xs font-bold text-ink-primary">
                {isParsingReflection
                  ? 'Đang đọc file Excel...'
                  : reflectionParsed
                  ? `Đã chọn: ${reflectionParsed.fileName} (bấm để đổi file)`
                  : 'Chọn file Excel (.xlsx, .xls, .csv)'}
              </div>
              <div className="text-[11px] text-ink-muted mt-1">
                Sheet đầu tiên chứa 2 cột Student ID &amp; Study Package Code
              </div>
            </button>
          </div>

          {reflectionError && (
            <div className="p-3 rounded-[var(--radius-md)] bg-status-failed-bg border border-status-failed-border text-status-failed flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{reflectionError}</span>
            </div>
          )}

          {reflectionParsed && reflectionMatchPreview && (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-2.5">
                <div className="p-2.5 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline">
                  <div className="text-[11px] text-ink-muted">Lượt enroll đọc được</div>
                  <div className="text-sm font-bold font-mono text-ink-primary mt-0.5">
                    {reflectionParsed.totalPairs}
                  </div>
                </div>
                <div className="p-2.5 rounded-[var(--radius-md)] bg-status-completed-bg/60 border border-status-completed-border">
                  <div className="text-[11px] text-status-completed">SV khớp AU ID</div>
                  <div className="text-sm font-bold font-mono text-status-completed mt-0.5">
                    {reflectionMatchPreview.matchedStudentCount}/{reflectionMatchPreview.totalMatrixStudents}
                  </div>
                </div>
                <div className="p-2.5 rounded-[var(--radius-md)] bg-status-studying-bg/60 border border-status-studying-border">
                  <div className="text-[11px] text-status-studying">Ô đánh dấu 'x'</div>
                  <div className="text-sm font-bold font-mono text-status-studying mt-0.5">
                    {reflectionMatchPreview.matchedCellCount}
                  </div>
                </div>
              </div>

              {(reflectionMatchPreview.unmatchedStudentIds.length > 0 ||
                reflectionMatchPreview.unmatchedCourseCodes.length > 0) && (
                <div className="p-3 rounded-[var(--radius-md)] bg-status-warning-bg border border-status-warning-border text-[11px] text-ink-primary space-y-1.5">
                  {reflectionMatchPreview.unmatchedStudentIds.length > 0 && (
                    <div>
                      <strong className="text-status-warning">
                        {reflectionMatchPreview.unmatchedStudentIds.length} Student ID
                      </strong>{' '}
                      không nằm trong danh sách SV đang lọc trên ma trận:{' '}
                      <span className="font-mono text-ink-secondary">
                        {reflectionMatchPreview.unmatchedStudentIds.slice(0, 8).join(', ')}
                        {reflectionMatchPreview.unmatchedStudentIds.length > 8 ? '…' : ''}
                      </span>
                    </div>
                  )}
                  {reflectionMatchPreview.unmatchedCourseCodes.length > 0 && (
                    <div>
                      <strong className="text-status-warning">
                        {reflectionMatchPreview.unmatchedCourseCodes.length} Study Package Code
                      </strong>{' '}
                      không có trong các cột môn đang mở của ma trận (sẽ được note vào cột{' '}
                      <strong className="font-mono">Note (Not Opened)</strong> ở dòng từng SV trong sheet{' '}
                      <strong className="font-mono">Reflection</strong>):{' '}
                      <span className="font-mono text-ink-secondary">
                        {reflectionMatchPreview.unmatchedCourseCodes.slice(0, 12).join(', ')}
                        {reflectionMatchPreview.unmatchedCourseCodes.length > 12 ? '…' : ''}
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </ModalShell>

      {/* Floating Toast Notification */}
      {toastMessage && (
        <div
          className={`fixed bottom-6 right-6 z-70 flex items-center gap-2.5 px-4 py-3 rounded-[var(--radius-lg)] text-xs font-medium shadow-(--shadow-overlay) border animate-scaleUp ${
            toastVariant === 'error'
              ? 'bg-status-failed text-white border-rose-700'
              : 'bg-ink-primary text-white border-slate-800'
          }`}
        >
          {toastVariant === 'error' ? (
            <AlertCircle className="w-4 h-4 text-rose-200 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          )}
          <span>{toastMessage}</span>
        </div>
      )}
    </div>
  );
};
