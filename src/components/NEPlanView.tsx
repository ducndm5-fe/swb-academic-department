import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Sparkles,
  BookOpen,
  CheckCircle2,
  Layers,
  Search,
  Trash2,
  Calendar,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  FileText,
  Save,
  FolderOpen,
  X,
  SlidersHorizontal,
  Award,
  Database,
  Download,
  Upload,
  Copy,
  Check,
  AlertCircle,
  Cloud,
} from 'lucide-react';
import {
  DatasetState,
  Student,
  SheetMapping,
  ExemptionEntry,
  NEPlanRecord,
  TermSequence,
} from '../types';
import { buildStudentTranscriptProfile } from '../utils/studentProfile';
import { PathwayMatrix, deriveEffectiveTerms } from './PathwayMatrix';
import { CourseDetailDrawer } from './CourseDetailDrawer';
import { isOjtCourse } from '../utils/ojtRules';
import { termToOrder, orderToTerm } from '../utils/pathwayReport';
import { formatSemester } from '../utils/formatSemester';
import {
  computeElectiveAllocation,
  computeXmAllocation,
  materializeAllocation,
} from '../utils/electiveAllocation';
import { Button, StatusBadge, ModalShell } from './ui';
import { useAuth } from './AuthGate';
import {
  fetchSavedNEPlans,
  upsertNEPlan,
  deleteNEPlan,
  bulkImportNEPlans,
  getLocalNEPlans,
  buildNEPlansExportJson,
  buildNEPlansExportCsv,
  downloadTextFile,
  parseImportedNEPlansText,
  NE_PLANS_SQL_CREATE,
  NE_PLANS_SQL_EXPORT,
  buildSinglePlanUpsertSql,
  buildBulkImportSql,
} from '../utils/nePlansService';

export interface MajorOption {
  sheetCode: string;
  code: string;
  nameVi: string;
  nameEn: string;
  faculty: string;
  courseIntake: string;
  majorIntake: string;
  totalCps: number;
}

export const MAJOR_OPTIONS: MajorOption[] = [
  {
    sheetCode: 'CS-AI',
    code: 'CS-AI',
    nameVi: 'Computer Science - Artificial Intelligence (AI)',
    nameEn: 'Computer Science - Artificial Intelligence',
    faculty: 'CS',
    courseIntake: 'Bachelor of Computer Science',
    majorIntake: 'Artificial Intelligence',
    totalCps: 300,
  },
  {
    sheetCode: 'CS-SD',
    code: 'CS-SD',
    nameVi: 'Computer Science - Software Development (SD)',
    nameEn: 'Computer Science - Software Development',
    faculty: 'CS',
    courseIntake: 'Bachelor of Computer Science',
    majorIntake: 'Software Development',
    totalCps: 300,
  },
  {
    sheetCode: 'BUS-BA',
    code: 'BUS-BA',
    nameVi: 'Business - Business Analytics (BA)',
    nameEn: 'Business - Business Analytics',
    faculty: 'BUS',
    courseIntake: 'Bachelor of Business',
    majorIntake: 'Business Analytics',
    totalCps: 300,
  },
  {
    sheetCode: 'BUS-MKT',
    code: 'BUS-MKT',
    nameVi: 'Business - Marketing (MKT)',
    nameEn: 'Business - Marketing',
    faculty: 'BUS',
    courseIntake: 'Bachelor of Business',
    majorIntake: 'Marketing',
    totalCps: 300,
  },
  {
    sheetCode: 'BUS-IB',
    code: 'BUS-IB',
    nameVi: 'Business - International Business (IB)',
    nameEn: 'Business - International Business',
    faculty: 'BUS',
    courseIntake: 'Bachelor of Business',
    majorIntake: 'International Business',
    totalCps: 300,
  },
  {
    sheetCode: 'MCMN-SM',
    code: 'MCMN-SM',
    nameVi: 'Media and Communication - Social Media (SM)',
    nameEn: 'Media and Communication - Social Media',
    faculty: 'MCMN',
    courseIntake: 'Bachelor of Media and Communication',
    majorIntake: 'Social Media',
    totalCps: 300,
  },
  {
    sheetCode: 'MCMN-PR',
    code: 'MCMN-PR',
    nameVi: 'Media and Communication - Public Relations (PR)',
    nameEn: 'Media and Communication - Public Relations',
    faculty: 'MCMN',
    courseIntake: 'Bachelor of Media and Communication',
    majorIntake: 'Public Relations',
    totalCps: 300,
  },
];

interface NEPlanViewProps {
  dataset: DatasetState;
  onSelectCourse?: (courseCode: string, slotSemester?: string, isElective?: boolean) => void;
}

export const NEPlanView: React.FC<NEPlanViewProps> = ({
  dataset,
  onSelectCourse: externalSelectCourse,
}) => {
  const auth = useAuth();

  // Form input state
  const [studentName, setStudentName] = useState<string>('Alex Johnson');
  const [studentCode, setStudentCode] = useState<string>('NE-2025-01');
  const [selectedSheetCode, setSelectedSheetCode] = useState<string>('CS-AI');
  const [selectedIntakeCode, setSelectedIntakeCode] = useState<string>('Jan-25');
  const [selectedExemptedCourses, setSelectedExemptedCourses] = useState<Set<string>>(new Set());
  const [exemptedElectivesCount, setExemptedElectivesCount] = useState<number>(0);
  const [exemptionReason, setExemptionReason] = useState<string>('Credit transfer from prior degree');

  // Quick course search & paste state
  const [courseSearchQuery, setCourseSearchQuery] = useState<string>('');
  const [quickPasteText, setQuickPasteText] = useState<string>('');
  const [quickPasteMsg, setQuickPasteMsg] = useState<string | null>(null);

  // Plan generation state
  const [hasMadePlan, setHasMadePlan] = useState<boolean>(false);
  const [isConfigExpanded, setIsConfigExpanded] = useState<boolean>(true);
  const [activePlanTab, setActivePlanTab] = useState<'matrix' | 'schedule' | 'exemptions'>('matrix');

  // OJT toggle inside NE Plan
  const [isOjtEnabled, setIsOjtEnabled] = useState<boolean>(true);

  // Hide Exemptions toggle inside NE Plan (syncs with PathwayMatrix)
  const [hideExemptions, setHideExemptions] = useState<boolean>(false);

  // Customized 9-term plan terms (materialized on drag & drop)
  const [customPlanTerms, setCustomPlanTerms] = useState<TermSequence[] | null>(null);
  const skipNextCustomResetRef = useRef<boolean>(false);

  // Course detail drawer state
  const [drawerCourseCode, setDrawerCourseCode] = useState<string | null>(null);
  const [drawerSlotSemester, setDrawerSlotSemester] = useState<string | undefined>(undefined);
  const [drawerIsElective, setDrawerIsElective] = useState<boolean>(false);

  // Saved plans (Supabase + localStorage cache)
  const [savedPlans, setSavedPlans] = useState<NEPlanRecord[]>(() => getLocalNEPlans());
  const [dbSource, setDbSource] = useState<'supabase' | 'local'>('local');
  const [isNeTableMissing, setIsNeTableMissing] = useState<boolean>(false);
  const [isLoadingPlans, setIsLoadingPlans] = useState<boolean>(false);
  const [isSavingPlan, setIsSavingPlan] = useState<boolean>(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState<boolean>(false);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);

  // Modals & SQL helper state
  const [isSavedPlansModalOpen, setIsSavedPlansModalOpen] = useState<boolean>(false);
  const [isSqlModalOpen, setIsSqlModalOpen] = useState<boolean>(false);
  const [sqlTab, setSqlTab] = useState<'create' | 'upsert' | 'export' | 'import'>('create');
  const [copiedSqlKey, setCopiedSqlKey] = useState<string | null>(null);
  const importFileInputRef = useRef<HTMLInputElement | null>(null);

  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  const refreshPlansFromSupabase = async (silent = true) => {
    setIsLoadingPlans(true);
    try {
      const res = await fetchSavedNEPlans();
      setSavedPlans(res.records);
      setDbSource(res.source);
      setIsNeTableMissing(Boolean(res.tableMissing));
      if (!silent) {
        if (res.source === 'supabase') {
          showToast(`Loaded ${res.records.length} NE plans from Supabase`);
        } else if (res.tableMissing) {
          showToast('Table ne_plans not found in Supabase — open SQL & Sync to create it');
        } else {
          showToast(`Loaded ${res.records.length} plans from local cache`);
        }
      }
    } finally {
      setIsLoadingPlans(false);
    }
  };

  useEffect(() => {
    refreshPlansFromSupabase(true);
  }, []);

  // Find currently selected major metadata
  const currentMajor = useMemo(() => {
    return (
      MAJOR_OPTIONS.find((m) => m.sheetCode === selectedSheetCode) ||
      MAJOR_OPTIONS[0]
    );
  }, [selectedSheetCode]);

  // Current sheet mapping from dataset
  const currentSheetMapping = useMemo<SheetMapping | null>(() => {
    return dataset.sequenceSheets?.get(selectedSheetCode) || null;
  }, [dataset.sequenceSheets, selectedSheetCode]);

  // Available intakes for this sheet
  const availableIntakes = useMemo<string[]>(() => {
    if (currentSheetMapping && Object.keys(currentSheetMapping.intakes).length > 0) {
      return Object.keys(currentSheetMapping.intakes);
    }
    return [
      'Jan-23', 'May-23', 'Sep-23',
      'Jan-24', 'May-24', 'Sep-24',
      'Jan-25', 'May-25', 'Sep-25',
      'Jan-26', 'May-26', 'Sep-26',
      'Jan-27', 'May-27', 'Sep-27'
    ];
  }, [currentSheetMapping]);

  // Auto ensure selected intake is valid when major changes
  useEffect(() => {
    if (availableIntakes.length > 0 && !availableIntakes.includes(selectedIntakeCode)) {
      if (availableIntakes.includes('Jan-25')) {
        setSelectedIntakeCode('Jan-25');
      } else if (availableIntakes.includes('Sep-25')) {
        setSelectedIntakeCode('Sep-25');
      } else {
        setSelectedIntakeCode(availableIntakes[availableIntakes.length - 1]);
      }
    }
  }, [availableIntakes, selectedIntakeCode]);

  // Extract all courses belonging to this major's sequence sheet for the selected intake
  const majorCoursesList = useMemo(() => {
    const coursesMap = new Map<string, {
      code: string;
      name: string;
      cps: number;
      faculty: string;
      type: string;
      isCore: boolean;
      isMajor: boolean;
      isOjt: boolean;
      termIndex?: number;
    }>();

    const block = currentSheetMapping?.intakes[selectedIntakeCode] ||
      (currentSheetMapping ? Object.values(currentSheetMapping.intakes)[0] : null);

    if (block) {
      block.terms.forEach((term) => {
        term.courses.forEach((c) => {
          const code = c.trim().toUpperCase();
          if (code && code !== 'ELECTIVE' && !code.startsWith('GC') && !code.startsWith('VOV')) {
            if (!coursesMap.has(code)) {
              const catInfo = dataset.courseCatalog?.get(code);
              const name = catInfo?.name || code;
              const cps = catInfo?.cps || (isOjtCourse(code) ? 25 : 12.5);
              const faculty = catInfo?.faculty || currentMajor.faculty;
              const type = catInfo?.type || '';

              const isOjt = isOjtCourse(code);
              const isCore =
                type.toLowerCase().includes('core') ||
                code.startsWith('COS10') ||
                code.startsWith('BUS10') ||
                code.startsWith('MDA10') ||
                code === 'COS10009' ||
                code === 'COS10026' ||
                code === 'INF10003' ||
                code === 'MGT10009' ||
                code === 'ECO10005' ||
                code === 'BUS10015' ||
                code === 'MDA10001' ||
                code === 'SWE20004' ||
                code === 'TNE10006';

              coursesMap.set(code, {
                code,
                name,
                cps,
                faculty,
                type: type || (isCore ? 'Core' : 'Major'),
                isCore,
                isMajor: !isCore && !isOjt,
                isOjt,
                termIndex: term.termIndex,
              });
            }
          }
        });
      });
    }

    return Array.from(coursesMap.values());
  }, [currentSheetMapping, selectedIntakeCode, dataset.courseCatalog, currentMajor.faculty]);

  // Split into Core units, Major units, and OJT units
  const coreCourses = useMemo(() => {
    return majorCoursesList.filter((c) => c.isCore);
  }, [majorCoursesList]);

  const majorSpecificCourses = useMemo(() => {
    return majorCoursesList.filter((c) => c.isMajor);
  }, [majorCoursesList]);

  const ojtCourses = useMemo(() => {
    return majorCoursesList.filter((c) => c.isOjt);
  }, [majorCoursesList]);

  // Filtered course list for searching
  const filteredCourses = useMemo(() => {
    if (!courseSearchQuery.trim()) return majorCoursesList;
    const q = courseSearchQuery.trim().toLowerCase();
    return majorCoursesList.filter(
      (c) => c.code.toLowerCase().includes(q) || c.name.toLowerCase().includes(q)
    );
  }, [majorCoursesList, courseSearchQuery]);

  // Toggle exemption for a course
  const toggleCourseExemption = (code: string) => {
    const clean = code.trim().toUpperCase();
    setSelectedExemptedCourses((prev) => {
      const next = new Set(prev);
      if (next.has(clean)) {
        next.delete(clean);
      } else {
        next.add(clean);
      }
      return next;
    });
  };

  // Quick select actions
  const selectAllCore = () => {
    setSelectedExemptedCourses((prev) => {
      const next = new Set(prev);
      coreCourses.forEach((c) => next.add(c.code));
      return next;
    });
    showToast(`Selected all ${coreCourses.length} Core units for exemption`);
  };

  const selectAllMajor = () => {
    setSelectedExemptedCourses((prev) => {
      const next = new Set(prev);
      majorSpecificCourses.forEach((c) => next.add(c.code));
      return next;
    });
    showToast(`Selected all ${majorSpecificCourses.length} Major units for exemption`);
  };

  const clearAllExemptions = () => {
    setSelectedExemptedCourses(new Set());
    setExemptedElectivesCount(0);
    showToast('Cleared all exemptions');
  };

  // Quick apply text/pasted codes (e.g. "COS10009, INF10003, COS10026")
  const handleApplyQuickPaste = () => {
    if (!quickPasteText.trim()) return;
    const rawTokens = quickPasteText.split(/[\s,;|]+/);
    const added: string[] = [];

    setSelectedExemptedCourses((prev) => {
      const next = new Set(prev);
      rawTokens.forEach((token) => {
        const clean = token.trim().toUpperCase();
        if (/^[A-Z]{3,4}\d{4,5}$/.test(clean)) {
          next.add(clean);
          added.push(clean);
        }
      });
      return next;
    });

    if (added.length > 0) {
      setQuickPasteMsg(`Identified & added ${added.length} unit codes: ${added.join(', ')}`);
      showToast(`Added ${added.length} unit codes to exemptions`);
    } else {
      setQuickPasteMsg('No valid unit codes found (e.g. COS10009, BUS10014)');
    }
  };

  // Quick Presets
  const applyPreset = (presetType: 'freshman' | 'core4' | 'core4_ele2' | 'core_all') => {
    if (presetType === 'freshman') {
      setSelectedExemptedCourses(new Set());
      setExemptedElectivesCount(0);
      showToast('Template applied: Freshman (0 exemptions)');
    } else if (presetType === 'core4') {
      const first4 = coreCourses.slice(0, 4).map((c) => c.code);
      setSelectedExemptedCourses(new Set(first4));
      setExemptedElectivesCount(0);
      showToast(`Template applied: 4 Foundational Core units (${first4.join(', ')})`);
    } else if (presetType === 'core4_ele2') {
      const first4 = coreCourses.slice(0, 4).map((c) => c.code);
      setSelectedExemptedCourses(new Set(first4));
      setExemptedElectivesCount(2);
      showToast(`Template applied: 4 Core units + 2 Elective units`);
    } else if (presetType === 'core_all') {
      const allCoreCodes = coreCourses.map((c) => c.code);
      setSelectedExemptedCourses(new Set(allCoreCodes));
      setExemptedElectivesCount(0);
      showToast(`Template applied: All ${allCoreCodes.length} Core units`);
    }
  };

  // Synthetic student & transcript profile for the plan
  const planData = useMemo(() => {
    const stdCode = studentCode.trim().toUpperCase() || 'NE-2025-01';
    const stdName = studentName.trim() || 'NE Student';
    const stdLogin = stdCode.toLowerCase();

    const syntheticStudent: Student = {
      student_code: stdCode,
      student_login: stdLogin,
      full_name: stdName,
      course_intake: currentMajor.courseIntake,
      major_intake: currentMajor.majorIntake,
      intake_course: selectedIntakeCode,
      curriculum: selectedSheetCode,
      status: 'INTAKE COURSE',
    };

    const allExemptions: ExemptionEntry[] = [];

    // Real Core & Major exemptions
    selectedExemptedCourses.forEach((code) => {
      const catInfo = dataset.courseCatalog?.get(code);
      allExemptions.push({
        semester: selectedIntakeCode,
        year: 2025,
        user: stdLogin,
        student_code: stdCode,
        subject_code: code,
        subject_name: catInfo?.name || code,
        number_credit: catInfo?.cps || (isOjtCourse(code) ? 25 : 12.5),
        note: exemptionReason || 'Exemption (NE Plan)',
        isXM: false,
      });
    });

    // XM Elective exemptions
    for (let i = 1; i <= exemptedElectivesCount; i++) {
      allExemptions.push({
        semester: selectedIntakeCode,
        year: 2025,
        user: stdLogin,
        student_code: stdCode,
        subject_code: `XM00${i}`,
        subject_name: `Elective Transfer ${i}`,
        number_credit: 12.5,
        note: exemptionReason || 'Elective Exemption (NE Plan)',
        isXM: true,
      });
    }

    const profile = buildStudentTranscriptProfile(
      syntheticStudent,
      [],
      allExemptions,
      dataset.courseCatalog
    );

    // Calculate plan metrics
    const totalProgramCps = 300;
    const totalExemptedCps = profile.totalEarnedCPS;
    const remainingCps = Math.max(0, totalProgramCps - totalExemptedCps);
    const totalExemptedCoursesCount = profile.completedUnits.size + profile.xmExemptions.length;
    const estimatedRemainingCoursesCount = Math.ceil(remainingCps / 12.5);

    // Compute estimated graduation term based on terms and remaining load
    let estimatedGradTerm = selectedIntakeCode;
    const startOrder = termToOrder(selectedIntakeCode);
    if (startOrder > 0) {
      // 9 terms nominal, subtract ~1 term for every 3-4 exempted courses
      const savedTerms = Math.floor(totalExemptedCoursesCount / 3.5);
      const effectiveTermsCount = Math.max(3, 9 - savedTerms);
      const finishOrder = startOrder + effectiveTermsCount - 1;
      estimatedGradTerm = orderToTerm(finishOrder);
    }

    return {
      student: syntheticStudent,
      profile,
      exemptions: allExemptions,
      totalProgramCps,
      totalExemptedCps,
      remainingCps,
      totalExemptedCoursesCount,
      estimatedRemainingCoursesCount,
      completionRate: Math.round((totalExemptedCps / totalProgramCps) * 100),
      estimatedGradTerm,
    };
  }, [
    studentName,
    studentCode,
    selectedSheetCode,
    selectedIntakeCode,
    selectedExemptedCourses,
    exemptedElectivesCount,
    exemptionReason,
    currentMajor,
    dataset.courseCatalog,
  ]);

  // Make plan handler
  const handleMakePlan = () => {
    setHasMadePlan(true);
    setIsConfigExpanded(false);
    setHasUnsavedChanges(true);
    showToast(`Generated Degree Pathway Matrix for ${planData.student.full_name}`);
  };

  // Save or update plan into Supabase (+ localStorage cache)
  const handleSavePlan = async () => {
    setIsSavingPlan(true);
    try {
      const res = await upsertNEPlan({
        studentName: planData.student.full_name,
        studentCode: planData.student.student_code,
        sheetCode: selectedSheetCode,
        intakeCode: selectedIntakeCode,
        exemptedCourses: Array.from(selectedExemptedCourses),
        exemptedElectivesCount,
        exemptionReason,
        customPlanTerms,
        isOjtEnabled,
        hideExemptions,
        updatedByEmail: auth.user?.email || null,
      });

      setSavedPlans((prev) => [
        res.record,
        ...prev.filter((p) => p.studentCode.toUpperCase() !== res.record.studentCode.toUpperCase()),
      ]);
      setLastSavedAt(res.record.updatedAt);

      if (res.syncedToSupabase) {
        setDbSource('supabase');
        setIsNeTableMissing(false);
        setHasUnsavedChanges(false);
        showToast(`Saved & synced ${res.record.studentName} to Supabase`);
      } else {
        setDbSource('local');
        setIsNeTableMissing(Boolean(res.tableMissing));
        setHasUnsavedChanges(false);
        if (res.tableMissing) {
          showToast('Saved locally — create table public.ne_plans in Supabase SQL Editor to sync');
        } else {
          showToast(`Saved locally (${res.error || 'offline fallback'})`);
        }
      }
    } finally {
      setIsSavingPlan(false);
    }
  };

  // Handle drag-and-drop matrix changes from PathwayMatrix
  const handleMatrixTermsChange = (nextTerms: TermSequence[] | null) => {
    setCustomPlanTerms(nextTerms);
    setHasUnsavedChanges(true);
  };

  // Reset customPlanTerms when user changes student, major, intake, OJT, or exemptions manually
  useEffect(() => {
    if (skipNextCustomResetRef.current) {
      skipNextCustomResetRef.current = false;
      return;
    }
    setCustomPlanTerms(null);
    if (hasMadePlan) {
      setHasUnsavedChanges(true);
    }
  }, [
    studentCode,
    selectedSheetCode,
    selectedIntakeCode,
    isOjtEnabled,
    selectedExemptedCourses,
    exemptedElectivesCount,
  ]);

  // Load a saved plan (including any saved drag-and-drop customPlanTerms)
  const handleLoadPlan = (record: NEPlanRecord) => {
    skipNextCustomResetRef.current = true;
    setStudentName(record.studentName);
    setStudentCode(record.studentCode);
    setSelectedSheetCode(record.sheetCode);
    setSelectedIntakeCode(record.intakeCode);
    setSelectedExemptedCourses(new Set(record.exemptedCourses));
    setExemptedElectivesCount(record.exemptedElectivesCount || 0);
    setExemptionReason(record.exemptionReason || '');
    setIsOjtEnabled(record.isOjtEnabled !== false);
    setHideExemptions(Boolean(record.hideExemptions));
    setCustomPlanTerms(record.customPlanTerms ?? null);
    setLastSavedAt(record.updatedAt);
    setHasUnsavedChanges(false);
    setIsSavedPlansModalOpen(false);
    setHasMadePlan(true);
    setIsConfigExpanded(false);
    showToast(`Loaded plan for ${record.studentName}`);
  };

  // Delete a saved plan from Supabase & local cache
  const handleDeletePlan = async (plan: NEPlanRecord, e: React.MouseEvent) => {
    e.stopPropagation();
    setSavedPlans((prev) =>
      prev.filter((p) => p.id !== plan.id && p.studentCode.toUpperCase() !== plan.studentCode.toUpperCase())
    );
    const res = await deleteNEPlan(plan);
    if (res.syncedToSupabase) {
      showToast(`Deleted ${plan.studentCode} from Supabase`);
    } else {
      showToast(`Deleted ${plan.studentCode} from local cache`);
    }
  };

  // Export saved plans to JSON or CSV
  const handleExportPlans = (format: 'json' | 'csv') => {
    if (savedPlans.length === 0) {
      showToast('No saved plans to export');
      return;
    }
    const dateSlug = new Date().toISOString().slice(0, 10);
    if (format === 'json') {
      downloadTextFile(
        buildNEPlansExportJson(savedPlans),
        `ne_plans_export_${dateSlug}.json`,
        'application/json;charset=utf-8'
      );
      showToast(`Exported ${savedPlans.length} plans to JSON`);
    } else {
      downloadTextFile(
        buildNEPlansExportCsv(savedPlans),
        `ne_plans_export_${dateSlug}.csv`,
        'text/csv;charset=utf-8'
      );
      showToast(`Exported ${savedPlans.length} plans to CSV`);
    }
  };

  // Import JSON / CSV file and bulk upsert into Supabase
  const handleImportFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = parseImportedNEPlansText(text, file.name);
      if (parsed.length === 0) {
        showToast('No valid NE Plan rows found in file');
        return;
      }
      const withAuthor = parsed.map((p) => ({
        ...p,
        updatedByEmail: p.updatedByEmail || auth.user?.email || null,
      }));
      const res = await bulkImportNEPlans(withAuthor);
      setSavedPlans(res.records);
      if (res.syncedToSupabase) {
        setDbSource('supabase');
        setIsNeTableMissing(false);
        showToast(`Imported & synced ${res.importedCount} plans to Supabase`);
      } else {
        setDbSource('local');
        setIsNeTableMissing(Boolean(res.tableMissing));
        showToast(
          res.tableMissing
            ? 'Imported locally — create table public.ne_plans in Supabase SQL Editor first'
            : `Imported ${res.importedCount} plans to local cache`
        );
      }
    } catch (err) {
      console.error('Import NE plans error:', err);
      showToast('Invalid JSON or CSV format');
    }
  };

  const handleCopySql = async (key: string, sql: string) => {
    try {
      await navigator.clipboard.writeText(sql);
      setCopiedSqlKey(key);
      setTimeout(() => setCopiedSqlKey(null), 2000);
    } catch {
      showToast('Copy failed — please select and copy manually');
    }
  };

  // Reset form to create new plan
  const handleResetForm = () => {
    setStudentName('');
    setStudentCode(`NE-${Date.now().toString().slice(-4)}`);
    setSelectedExemptedCourses(new Set());
    setExemptedElectivesCount(0);
    setCustomPlanTerms(null);
    setHasUnsavedChanges(false);
    setLastSavedAt(null);
    setHasMadePlan(false);
    setIsConfigExpanded(true);
    showToast('Ready to create a new plan');
  };

  // Trigger print
  const handlePrint = () => {
    window.print();
  };

  const currentPlanBlock = useMemo(() => {
    return (
      currentSheetMapping?.intakes[selectedIntakeCode] ||
      (currentSheetMapping ? Object.values(currentSheetMapping.intakes)[0] : null)
    );
  }, [currentSheetMapping, selectedIntakeCode]);

  const effectivePlanTerms = useMemo(() => {
    return deriveEffectiveTerms(currentPlanBlock, isOjtEnabled);
  }, [currentPlanBlock, isOjtEnabled]);

  const activePlanTerms = useMemo(() => {
    if (customPlanTerms) {
      return customPlanTerms;
    }
    if (!currentPlanBlock || effectivePlanTerms.length === 0) {
      return effectivePlanTerms;
    }
    const elecAlloc = computeElectiveAllocation(
      effectivePlanTerms,
      currentPlanBlock,
      planData.profile,
      isOjtEnabled
    );
    const xmAlloc = computeXmAllocation(
      effectivePlanTerms,
      currentPlanBlock,
      planData.profile,
      elecAlloc
    );
    return materializeAllocation(effectivePlanTerms, elecAlloc, xmAlloc);
  }, [customPlanTerms, currentPlanBlock, effectivePlanTerms, planData.profile, isOjtEnabled]);

  // Compute term-by-term breakdown list for the Schedule Tab using activePlanTerms (materialized)
  const termScheduleBreakdown = useMemo(() => {
    if (!activePlanTerms || activePlanTerms.length === 0) return [];

    return activePlanTerms.map((term) => {
      const termCourses = term.courses;
      const toStudyList: { code: string; name: string; cps: number; isElective: boolean }[] = [];
      const exemptedList: { code: string; name: string; cps: number; note: string }[] = [];

      termCourses.forEach((c) => {
        const raw = c.trim().toUpperCase();
        if (!raw || raw.startsWith('GC') || raw.startsWith('VOV')) return;

        if (raw === 'ELECTIVE') {
          toStudyList.push({
            code: 'Elective',
            name: 'Elective Unit',
            cps: 12.5,
            isElective: true,
          });
        } else if (raw.startsWith('XM')) {
          const xmEntry = planData.profile.xmExemptions.find(
            (xm) => xm.subject_code.trim().toUpperCase() === raw
          );
          exemptedList.push({
            code: raw,
            name: xmEntry?.subject_name || 'Elective Credit Transfer',
            cps: xmEntry?.number_credit || 12.5,
            note: xmEntry?.note || exemptionReason || 'Elective Exemption',
          });
        } else if (planData.profile.realExemptions.has(raw)) {
          const ex = planData.profile.realExemptions.get(raw)!;
          exemptedList.push({
            code: raw,
            name: ex.subject_name || raw,
            cps: ex.number_credit || 12.5,
            note: ex.note || 'Exempted',
          });
        } else {
          const catInfo = dataset.courseCatalog?.get(raw);
          toStudyList.push({
            code: raw,
            name: catInfo?.name || raw,
            cps: catInfo?.cps || (isOjtCourse(raw) ? 25 : 12.5),
            isElective: false,
          });
        }
      });

      const termCpsToStudy = toStudyList.reduce((sum, item) => sum + item.cps, 0);
      const termCpsExempted = exemptedList.reduce((sum, item) => sum + item.cps, 0);

      return {
        termIndex: term.termIndex,
        termName: term.termName,
        toStudyList,
        exemptedList,
        termCpsToStudy,
        termCpsExempted,
        totalTermCps: termCpsToStudy + termCpsExempted,
      };
    });
  }, [
    activePlanTerms,
    planData.profile.realExemptions,
    planData.profile.xmExemptions,
    dataset.courseCatalog,
    exemptionReason,
  ]);

  return (
    <div className="space-y-6">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-70 bg-ink-primary text-white px-4 py-2.5 rounded-[var(--radius-lg)] shadow-(--shadow-overlay) flex items-center gap-2.5 text-xs font-medium animate-scaleUp border border-slate-700">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Hero Header & Introduction */}
      <div className="bg-surface rounded-[var(--radius-xl)] border border-border-hairline p-5 sm:p-6 shadow-(--shadow-card)">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <StatusBadge
              variant="ne"
              icon={<Sparkles className="w-3.5 h-3.5" />}
            >
              NE Plan & Credit Transfer Builder
            </StatusBadge>
            <h2 className="text-xl font-bold text-ink-primary tracking-tight flex items-center gap-2">
              <span>Personalized Degree Pathway Planner (NE Plan)</span>
            </h2>
            <p className="text-xs text-ink-secondary max-w-3xl leading-relaxed">
              Build a personalized 9-term Degree Pathway Matrix for new enrolments or credit-transfer students (Non-Exam / Transfer).
              Enter student details, select major and planned intake, and specify exempted Core, Major, or Elective units to automatically schedule remaining units across academic terms.
            </p>
          </div>

          {/* Action buttons */}
          <div className="flex items-center gap-2 flex-wrap shrink-0">
            <input
              ref={importFileInputRef}
              type="file"
              accept=".json,.csv"
              onChange={handleImportFileChange}
              className="hidden"
            />

            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setIsSavedPlansModalOpen(true)}
              title="View saved NE plans in Supabase / local cache"
            >
              <FolderOpen className="w-3.5 h-3.5 text-status-ne" />
              <span className="tabular-nums">Saved Plans ({savedPlans.length})</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsSqlModalOpen(true)}
              title="Supabase SQL Setup, Export & Import"
            >
              <Database className="w-3.5 h-3.5 text-status-completed" />
              <span>Supabase SQL &amp; Export/Import</span>
            </Button>

            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={handleResetForm}
              title="Reset and start new plan"
            >
              <RefreshCw className="w-3.5 h-3.5 text-ink-muted" />
              <span className="hidden sm:inline">New Plan</span>
            </Button>
          </div>
        </div>

        {/* Supabase sync status banner when table public.ne_plans is missing */}
        {isNeTableMissing && (
          <div className="mt-4 p-3 rounded-[var(--radius-lg)] bg-status-warning-bg border border-status-warning-border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
            <div className="flex items-start gap-2 text-ink-primary">
              <AlertCircle className="w-4 h-4 text-status-warning shrink-0 mt-0.5" />
              <span>
                Bảng <code className="font-mono font-bold">public.ne_plans</code> chưa được tạo trên Supabase — dữ liệu tạm thời đang lưu ở trình duyệt. Mở <strong>Supabase SQL &amp; Export/Import</strong> để copy mã SQL tạo bảng.
              </span>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setSqlTab('create');
                setIsSqlModalOpen(true);
              }}
              className="shrink-0"
            >
              <Database className="w-3.5 h-3.5 text-status-warning" />
              <span>Xem SQL tạo bảng</span>
            </Button>
          </div>
        )}
      </div>

      {/* Main Configuration Card (Collapsible) */}
      <div className="bg-surface rounded-[var(--radius-xl)] border border-border-hairline shadow-(--shadow-card) overflow-hidden transition-all">
        {/* Accordion Bar */}
        <button
          type="button"
          onClick={() => setIsConfigExpanded(!isConfigExpanded)}
          aria-expanded={isConfigExpanded}
          className="w-full text-left p-4 sm:p-5 flex items-center justify-between cursor-pointer bg-surface-subtle/60 hover:bg-surface-subtle border-b border-border-hairline transition-colors"
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-[var(--radius-md)] bg-status-ne text-white flex items-center justify-center font-bold text-sm shrink-0">
              <SlidersHorizontal className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-ink-primary">
                1. Student Information & Course Exemption Setup
              </h3>
              <p className="text-xs text-ink-secondary">
                {studentName ? studentName : 'No name entered'} • {currentMajor.nameVi} • Intake {selectedIntakeCode} • {selectedExemptedCourses.size} Core/Major + {exemptedElectivesCount} Elective exemptions
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-status-ne hidden sm:inline">
              {isConfigExpanded ? 'Collapse Setup' : 'Expand Setup'}
            </span>
            <div className="p-1 rounded-[var(--radius-sm)] bg-surface border border-border-hairline text-ink-muted">
              {isConfigExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </div>
          </div>
        </button>

        {/* Form Body */}
        {isConfigExpanded && (
          <div className="p-5 sm:p-6 space-y-6">
            {/* Row 1: Student info & Major & Intake */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {/* Student Name */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-ink-primary flex items-center gap-1.5">
                  <span>Student Full Name</span>
                  <span className="text-brand-red">*</span>
                </label>
                <input
                  type="text"
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  placeholder="Enter student full name..."
                  aria-label="Student Full Name"
                  className="w-full px-3 py-2 text-xs text-ink-primary border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-status-ne/20 focus:border-status-ne bg-surface"
                />
              </div>

              {/* Student Code */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-ink-primary flex items-center justify-between">
                  <span>Student ID (Optional)</span>
                  <span className="text-[11px] text-ink-muted font-normal">Auto-generated if empty</span>
                </label>
                <input
                  type="text"
                  value={studentCode}
                  onChange={(e) => setStudentCode(e.target.value)}
                  placeholder="e.g. NE-2025-01"
                  aria-label="Student ID"
                  className="w-full px-3 py-2 text-xs text-ink-primary border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-status-ne/20 focus:border-status-ne bg-surface uppercase font-mono"
                />
              </div>

              {/* Major Selector */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-ink-primary flex items-center gap-1.5">
                  <span>Degree Program & Major</span>
                  <span className="text-brand-red">*</span>
                </label>
                <select
                  value={selectedSheetCode}
                  onChange={(e) => {
                    setSelectedSheetCode(e.target.value);
                    // Clear exemptions from previous major that don't match
                    setSelectedExemptedCourses(new Set());
                  }}
                  aria-label="Degree Program and Major"
                  className="w-full px-3 py-2 text-xs text-ink-primary border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-status-ne/20 focus:border-status-ne bg-surface cursor-pointer font-medium"
                >
                  {MAJOR_OPTIONS.map((opt) => (
                    <option key={opt.sheetCode} value={opt.sheetCode}>
                      {opt.sheetCode} - {opt.nameVi}
                    </option>
                  ))}
                </select>
              </div>

              {/* Intake Course */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-ink-primary flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-ink-muted" />
                  <span>Planned Intake Term</span>
                  <span className="text-brand-red">*</span>
                </label>
                <select
                  value={selectedIntakeCode}
                  onChange={(e) => setSelectedIntakeCode(e.target.value)}
                  aria-label="Planned Intake Term"
                  className="w-full px-3 py-2 text-xs border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-status-ne/20 focus:border-status-ne bg-surface cursor-pointer font-bold text-status-ne"
                >
                  {availableIntakes.map((itk) => (
                    <option key={itk} value={itk}>
                      Intake {itk} ({formatSemester(itk)})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Row 2: Presets & Templates */}
            <div className="bg-surface-subtle/60 rounded-[var(--radius-lg)] p-3.5 border border-border-hairline space-y-2">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-ink-primary">
                  <Award className="w-3.5 h-3.5 text-status-warning" />
                  <span>Quick Presets & Templates</span>
                </div>
                <span className="text-[11px] text-ink-muted">Select a template to quickly populate exemptions</span>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => applyPreset('freshman')}
                  className="px-2.5 py-1.5 text-xs font-medium rounded-[var(--radius-md)] bg-surface border border-border-hairline hover:bg-surface-subtle text-ink-primary transition-colors cursor-pointer"
                >
                  🌱 Freshman (0 Exemptions)
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset('core4')}
                  className="px-2.5 py-1.5 text-xs font-medium rounded-[var(--radius-md)] bg-surface border border-border-hairline hover:border-status-ne-border hover:bg-status-ne-bg text-status-ne transition-colors cursor-pointer"
                >
                  ⚡ 4 Foundational Core (50 CPs)
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset('core4_ele2')}
                  className="px-2.5 py-1.5 text-xs font-semibold rounded-[var(--radius-md)] border border-status-ne-border bg-status-ne-bg hover:bg-indigo-100/80 text-status-ne transition-colors cursor-pointer"
                >
                  🚀 4 Core + 2 Electives (75 CPs)
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset('core_all')}
                  className="px-2.5 py-1.5 text-xs font-medium rounded-[var(--radius-md)] bg-surface border border-border-hairline hover:border-status-completed-border hover:bg-status-completed-bg text-status-completed transition-colors cursor-pointer"
                >
                  🏢 All Major Core Units ({coreCourses.length} Units)
                </button>
              </div>
            </div>

            {/* Row 3: Elective Exemptions & Reason */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
              {/* Elective Exemption Count Stepper */}
              <div className="bg-surface p-3.5 rounded-[var(--radius-lg)] border border-border-hairline space-y-2">
                <label className="text-xs font-bold text-ink-primary flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <BookOpen className="w-3.5 h-3.5 text-status-ne" />
                    <span>Number of Exempted Elective Units</span>
                  </span>
                  <StatusBadge variant="ne" mono>
                    {exemptedElectivesCount * 12.5} CPs
                  </StatusBadge>
                </label>
                <div className="flex items-center gap-3">
                  <div className="flex items-center border border-border-hairline rounded-[var(--radius-md)] overflow-hidden bg-surface">
                    <button
                      type="button"
                      onClick={() => setExemptedElectivesCount((v) => Math.max(0, v - 1))}
                      disabled={exemptedElectivesCount <= 0}
                      aria-label="Decrease exempted elective units"
                      className="px-3 py-1.5 text-sm font-bold text-ink-secondary hover:bg-surface-subtle disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                    >
                      -
                    </button>
                    <input
                      type="number"
                      min={0}
                      max={8}
                      value={exemptedElectivesCount}
                      onChange={(e) => setExemptedElectivesCount(Math.max(0, Math.min(8, parseInt(e.target.value) || 0)))}
                      aria-label="Number of exempted elective units"
                      className="w-12 text-center text-xs font-mono font-bold py-1.5 border-x border-border-hairline focus:outline-none text-ink-primary"
                    />
                    <button
                      type="button"
                      onClick={() => setExemptedElectivesCount((v) => Math.min(8, v + 1))}
                      disabled={exemptedElectivesCount >= 8}
                      aria-label="Increase exempted elective units"
                      className="px-3 py-1.5 text-sm font-bold text-ink-secondary hover:bg-surface-subtle disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                    >
                      +
                    </button>
                  </div>
                  <span className="text-xs text-ink-secondary">
                    {exemptedElectivesCount === 0
                      ? 'No elective units exempted'
                      : `Exempted ${exemptedElectivesCount} Elective units (recorded as XM001 -> XM00${exemptedElectivesCount})`}
                  </span>
                </div>
              </div>

              {/* Exemption Reason */}
              <div className="bg-surface p-3.5 rounded-[var(--radius-lg)] border border-border-hairline space-y-2">
                <label className="text-xs font-bold text-ink-primary flex items-center justify-between">
                  <span>Exemption Basis / Notes</span>
                  <span className="text-[11px] text-ink-muted font-normal">Displayed in transcript exemption notes</span>
                </label>
                <input
                  type="text"
                  value={exemptionReason}
                  onChange={(e) => setExemptionReason(e.target.value)}
                  placeholder="e.g. Credit transfer from prior degree, A-Level, AP..."
                  aria-label="Exemption Basis or Notes"
                  className="w-full px-3 py-2 text-xs text-ink-primary border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-status-ne/20 focus:border-status-ne bg-surface"
                />
              </div>
            </div>

            {/* Row 4: Core & Major Subjects Checklist Selector */}
            <div className="space-y-3 pt-2">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border-hairline pb-2.5">
                <div>
                  <h4 className="text-xs font-bold text-ink-primary flex items-center gap-2 flex-wrap">
                    <span>Select Exempted Core & Major Units ({selectedExemptedCourses.size} selected)</span>
                    <StatusBadge variant="completed" mono>
                      {selectedExemptedCourses.size * 12.5} CPs
                    </StatusBadge>
                  </h4>
                  <p className="text-[11px] text-ink-secondary mt-0.5">
                    Click a unit to toggle exemption. Remaining units are automatically mapped to respective terms in the matrix.
                  </p>
                </div>

                {/* Quick select buttons */}
                <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                  <button
                    type="button"
                    onClick={selectAllCore}
                    className="px-2.5 py-1 text-[11px] font-semibold text-status-ne bg-status-ne-bg hover:bg-indigo-100/80 rounded-[var(--radius-sm)] border border-status-ne-border transition-colors cursor-pointer"
                  >
                    Select All Core
                  </button>
                  <button
                    type="button"
                    onClick={selectAllMajor}
                    className="px-2.5 py-1 text-[11px] font-semibold text-status-studying bg-status-studying-bg hover:bg-sky-100/80 rounded-[var(--radius-sm)] border border-status-studying-border transition-colors cursor-pointer"
                  >
                    Select All Major
                  </button>
                  <button
                    type="button"
                    onClick={clearAllExemptions}
                    className="px-2.5 py-1 text-[11px] font-semibold text-ink-secondary bg-surface-subtle hover:bg-slate-200/70 rounded-[var(--radius-sm)] border border-border-hairline transition-colors cursor-pointer"
                  >
                    Clear All
                  </button>
                </div>
              </div>

              {/* Quick Paste or Search Box */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {/* Search in course list */}
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={courseSearchQuery}
                    onChange={(e) => setCourseSearchQuery(e.target.value)}
                    placeholder="Quick search by unit code (COS10009) or title..."
                    aria-label="Quick search by unit code or title"
                    className="w-full pl-8 pr-3 py-1.5 text-xs text-ink-primary border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-status-ne/20 focus:border-status-ne bg-surface"
                  />
                </div>

                {/* Paste multiple codes */}
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={quickPasteText}
                    onChange={(e) => setQuickPasteText(e.target.value)}
                    placeholder="Paste unit codes (e.g. COS10009, INF10003, COS10026)..."
                    aria-label="Paste unit codes"
                    className="flex-1 px-3 py-1.5 text-xs text-ink-primary border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-status-ne/20 focus:border-status-ne bg-surface font-mono uppercase"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleApplyQuickPaste}
                    className="shrink-0 bg-ink-primary! text-white! border-ink-primary! hover:opacity-90"
                  >
                    Add Codes
                  </Button>
                </div>
              </div>

              {quickPasteMsg && (
                <div className="text-[11px] text-status-ne bg-status-ne-bg px-3 py-1.5 rounded-[var(--radius-md)] border border-status-ne-border flex items-center justify-between">
                  <span>{quickPasteMsg}</span>
                  <button
                    type="button"
                    onClick={() => setQuickPasteMsg(null)}
                    aria-label="Dismiss quick paste message"
                    className="text-status-ne/70 hover:text-status-ne cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Grouped Courses Grid */}
              <div className="space-y-4 max-h-[360px] overflow-y-auto pr-1">
                {/* 1. Core Courses */}
                {coreCourses.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[11px] font-bold text-ink-secondary uppercase tracking-wider flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-status-warning"></span>
                      <span>Foundational Core Units ({coreCourses.length})</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2">
                      {coreCourses.map((c) => {
                        const isSelected = selectedExemptedCourses.has(c.code);
                        return (
                          <div
                            key={c.code}
                            onClick={() => toggleCourseExemption(c.code)}
                            className={`p-2.5 rounded-[var(--radius-lg)] border text-left cursor-pointer transition-all flex items-start gap-2.5 select-none ${
                              isSelected
                                ? 'bg-status-completed-bg border-status-completed-border ring-1 ring-status-completed/30'
                                : 'bg-surface border-border-hairline hover:border-slate-300 hover:bg-surface-subtle/60'
                            }`}
                          >
                            <div className="pt-0.5 shrink-0">
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => {}}
                                aria-label={`Toggle exemption for ${c.code}`}
                                className="w-4 h-4 text-status-completed rounded border-slate-300 focus:ring-status-completed/40 cursor-pointer"
                              />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-1">
                                <span className={`text-xs font-bold font-mono ${isSelected ? 'text-status-completed' : 'text-ink-primary'}`}>
                                  {c.code}
                                </span>
                                <span className="text-[11px] font-mono tabular-nums font-medium text-ink-muted">
                                  {c.cps} CPs
                                </span>
                              </div>
                              <p className={`text-[11px] line-clamp-1 mt-0.5 ${isSelected ? 'text-status-completed font-medium' : 'text-ink-secondary'}`} title={c.name}>
                                {c.name}
                              </p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 2. Major Specific Courses */}
                {majorSpecificCourses.length > 0 && (
                  <div className="space-y-2 pt-2">
                    <div className="text-[11px] font-bold text-ink-secondary uppercase tracking-wider flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-status-studying"></span>
                      <span>Major Units ({currentMajor.sheetCode} · {majorSpecificCourses.length})</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2">
                      {majorSpecificCourses.map((c) => {
                        const isSelected = selectedExemptedCourses.has(c.code);
                        return (
                          <div
                            key={c.code}
                            onClick={() => toggleCourseExemption(c.code)}
                            className={`p-2.5 rounded-[var(--radius-lg)] border text-left cursor-pointer transition-all flex items-start gap-2.5 select-none ${
                              isSelected
                                ? 'bg-status-completed-bg border-status-completed-border ring-1 ring-status-completed/30'
                                : 'bg-surface border-border-hairline hover:border-slate-300 hover:bg-surface-subtle/60'
                            }`}
                          >
                            <div className="pt-0.5 shrink-0">
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => {}}
                                aria-label={`Toggle exemption for ${c.code}`}
                                className="w-4 h-4 text-status-completed rounded border-slate-300 focus:ring-status-completed/40 cursor-pointer"
                              />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-1">
                                <span className={`text-xs font-bold font-mono ${isSelected ? 'text-status-completed' : 'text-ink-primary'}`}>
                                  {c.code}
                                </span>
                                <span className="text-[11px] font-mono tabular-nums font-medium text-ink-muted">
                                  {c.cps} CPs
                                </span>
                              </div>
                              <p className={`text-[11px] line-clamp-1 mt-0.5 ${isSelected ? 'text-status-completed font-medium' : 'text-ink-secondary'}`} title={c.name}>
                                {c.name}
                              </p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 3. OJT Course (if present) */}
                {ojtCourses.length > 0 && (
                  <div className="space-y-2 pt-2">
                    <div className="text-[11px] font-bold text-ink-secondary uppercase tracking-wider flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-status-elective"></span>
                      <span>Industry Internship / OJT (25 CPs)</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2">
                      {ojtCourses.map((c) => {
                        const isSelected = selectedExemptedCourses.has(c.code);
                        return (
                          <div
                            key={c.code}
                            onClick={() => toggleCourseExemption(c.code)}
                            className={`p-2.5 rounded-[var(--radius-lg)] border text-left cursor-pointer transition-all flex items-start gap-2.5 select-none ${
                              isSelected
                                ? 'bg-status-completed-bg border-status-completed-border ring-1 ring-status-completed/30'
                                : 'bg-surface border-border-hairline hover:border-slate-300 hover:bg-surface-subtle/60'
                            }`}
                          >
                            <div className="pt-0.5 shrink-0">
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => {}}
                                aria-label={`Toggle exemption for ${c.code}`}
                                className="w-4 h-4 text-status-completed rounded border-slate-300 focus:ring-status-completed/40 cursor-pointer"
                              />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-1">
                                <span className={`text-xs font-bold font-mono ${isSelected ? 'text-status-completed' : 'text-ink-primary'}`}>
                                  {c.code}
                                </span>
                                <StatusBadge variant="elective" mono>
                                  OJT (25 CPs)
                                </StatusBadge>
                              </div>
                              <p className={`text-[11px] line-clamp-1 mt-0.5 ${isSelected ? 'text-status-completed font-medium' : 'text-ink-secondary'}`} title={c.name}>
                                {c.name}
                              </p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Bottom Actions Row: Make Plan Button */}
            <div className="pt-4 border-t border-border-hairline flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="text-xs text-ink-secondary">
                <span>Total Exempted: </span>
                <strong className="text-ink-primary font-bold font-mono tabular-nums">{selectedExemptedCourses.size}</strong>
                <strong className="text-ink-primary font-bold"> Core/Major</strong>
                <span> + </span>
                <strong className="text-ink-primary font-bold font-mono tabular-nums">{exemptedElectivesCount}</strong>
                <strong className="text-ink-primary font-bold"> Electives</strong>
                <span> = </span>
                <strong className="text-status-completed font-bold font-mono tabular-nums">{(selectedExemptedCourses.size + exemptedElectivesCount) * 12.5} CPs</strong>
                <span className="text-ink-muted"> (out of 300 Total Program CPs)</span>
              </div>

              <div className="flex items-center gap-2.5 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={handleMakePlan}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-2.5 text-xs font-bold text-white bg-status-ne hover:opacity-95 rounded-[var(--radius-lg)] shadow-(--shadow-elevated) transition-all cursor-pointer select-none"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>Make Plan (Generate Pathway Matrix)</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Generated Plan Section */}
      {hasMadePlan && (
        <div className="space-y-5 animate-fadeIn">
          {/* Executive Metrics Bar */}
          <div className="bg-surface rounded-[var(--radius-xl)] border border-border-hairline p-5 shadow-(--shadow-card) space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-border-hairline">
              <div className="flex items-center gap-3.5">
                <div className="w-11 h-11 rounded-[var(--radius-lg)] bg-status-ne text-white flex items-center justify-center font-bold text-base shrink-0">
                  {planData.student.full_name.charAt(0).toUpperCase()}
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-base font-bold text-ink-primary">{planData.student.full_name}</h3>
                    <span className="text-xs font-mono font-semibold px-2 py-0.5 rounded-[var(--radius-sm)] bg-surface-subtle text-ink-primary border border-border-hairline">
                      {planData.student.student_code}
                    </span>
                    <StatusBadge variant="completed">NE Plan Active</StatusBadge>
                  </div>
                  <p className="text-xs text-ink-secondary mt-0.5">
                    {currentMajor.nameVi} • Planned Intake: <strong className="font-mono text-ink-primary">{selectedIntakeCode}</strong> ({formatSemester(selectedIntakeCode)})
                  </p>
                </div>
              </div>

              {/* Action buttons */}
              <div className="flex items-center gap-2 flex-wrap">
                <Button
                  type="button"
                  variant={hasUnsavedChanges ? 'primary' : 'secondary'}
                  size="sm"
                  onClick={handleSavePlan}
                  disabled={isSavingPlan}
                  title="Save or update this NE Plan (including drag-and-drop matrix) to Supabase"
                >
                  {isSavingPlan ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className={`w-3.5 h-3.5 ${hasUnsavedChanges ? 'text-white' : 'text-status-ne'}`} />
                  )}
                  <span>
                    {isSavingPlan
                      ? 'Saving to DB...'
                      : hasUnsavedChanges
                      ? 'Save / Update DB'
                      : 'Update DB'}
                  </span>
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={handlePrint}
                  className="no-print"
                  title="Export NE Plan Report to PDF"
                >
                  <FileText className="w-4 h-4" />
                  <span>Export PDF Report</span>
                </Button>
                <button
                  type="button"
                  onClick={() => setIsConfigExpanded(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-status-ne bg-status-ne-bg border border-status-ne-border hover:bg-indigo-100/80 rounded-[var(--radius-md)] transition-colors cursor-pointer"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Edit Settings</span>
                </button>
              </div>
            </div>

            {/* 5 Stats Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
              {/* Card 1: Total Program CPs */}
              <div className="p-3.5 rounded-[var(--radius-lg)] bg-surface-subtle/70 border border-border-hairline">
                <span className="text-[11px] font-medium text-ink-secondary block">Total Program Credits</span>
                <span className="text-lg font-bold font-mono tabular-nums text-ink-primary mt-1 block">300 CPs</span>
                <span className="text-[11px] text-ink-muted">24 Standard Units</span>
              </div>

              {/* Card 2: Exempted CPs */}
              <div className="p-3.5 rounded-[var(--radius-lg)] bg-status-completed-bg border border-status-completed-border">
                <span className="text-[11px] font-medium text-status-completed block">Exempted Credits</span>
                <span className="text-lg font-bold font-mono tabular-nums text-status-completed mt-1 block">
                  {planData.totalExemptedCps} CPs
                </span>
                <span className="text-[11px] text-status-completed font-medium">
                  {planData.totalExemptedCoursesCount} units ({selectedExemptedCourses.size} Core/Major + {exemptedElectivesCount} Elective)
                </span>
              </div>

              {/* Card 3: Remaining to Study */}
              <div className="p-3.5 rounded-[var(--radius-lg)] bg-status-ne-bg border border-status-ne-border">
                <span className="text-[11px] font-medium text-status-ne block">Remaining to Study</span>
                <span className="text-lg font-bold font-mono tabular-nums text-status-ne mt-1 block">
                  {planData.remainingCps} CPs
                </span>
                <span className="text-[11px] text-status-ne font-medium">
                  Approx. {planData.estimatedRemainingCoursesCount} units
                </span>
              </div>

              {/* Card 4: Estimated Graduation Term */}
              <div className="p-3.5 rounded-[var(--radius-lg)] bg-status-elective-bg border border-status-elective-border">
                <span className="text-[11px] font-medium text-status-elective block">Estimated Graduation</span>
                <span className="text-lg font-bold font-mono text-status-elective mt-1 block">
                  {planData.estimatedGradTerm}
                </span>
                <span className="text-[11px] text-status-elective font-medium">
                  {formatSemester(planData.estimatedGradTerm)}
                </span>
              </div>

              {/* Card 5: Progress Bar */}
              <div className="p-3.5 rounded-[var(--radius-lg)] bg-status-warning-bg border border-status-warning-border col-span-2 lg:col-span-1">
                <span className="text-[11px] font-medium text-status-warning block">Completion Rate</span>
                <div className="flex items-center justify-between mt-1">
                  <span className="text-lg font-bold font-mono tabular-nums text-status-warning">{planData.completionRate}%</span>
                  <span className="text-[11px] text-status-warning">Accumulated</span>
                </div>
                <div className="w-full bg-amber-200/80 rounded-full h-1.5 mt-1.5 overflow-hidden">
                  <div
                    className="bg-status-warning h-1.5 rounded-full transition-all duration-500"
                    style={{ width: `${Math.min(100, planData.completionRate)}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* View Mode Switcher (Matrix vs Detailed Schedule vs Exemptions list) */}
          <div className="flex items-center justify-between border-b border-border-hairline pb-2">
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setActivePlanTab('matrix')}
                className={`px-3.5 py-1.5 text-xs font-bold rounded-[var(--radius-md)] transition-colors cursor-pointer flex items-center gap-1.5 ${
                  activePlanTab === 'matrix'
                    ? 'bg-status-ne text-white shadow-(--shadow-card)'
                    : 'text-ink-secondary hover:text-ink-primary hover:bg-surface-subtle'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>9-Term Pathway Matrix</span>
              </button>

              <button
                type="button"
                onClick={() => setActivePlanTab('schedule')}
                className={`px-3.5 py-1.5 text-xs font-bold rounded-[var(--radius-md)] transition-colors cursor-pointer flex items-center gap-1.5 ${
                  activePlanTab === 'schedule'
                    ? 'bg-status-ne text-white shadow-(--shadow-card)'
                    : 'text-ink-secondary hover:text-ink-primary hover:bg-surface-subtle'
                }`}
              >
                <Calendar className="w-3.5 h-3.5" />
                <span>Term-by-Term Schedule</span>
              </button>

              <button
                type="button"
                onClick={() => setActivePlanTab('exemptions')}
                className={`px-3.5 py-1.5 text-xs font-bold rounded-[var(--radius-md)] transition-colors cursor-pointer flex items-center gap-1.5 ${
                  activePlanTab === 'exemptions'
                    ? 'bg-status-ne text-white shadow-(--shadow-card)'
                    : 'text-ink-secondary hover:text-ink-primary hover:bg-surface-subtle'
                }`}
              >
                <Award className="w-3.5 h-3.5" />
                <span>Exemption Certificate ({planData.totalExemptedCoursesCount})</span>
              </button>
            </div>

          </div>

          {/* TAB 1: Interactive Pathway Matrix */}
          {activePlanTab === 'matrix' && (
            <div className="space-y-4">
              {/* Matrix Database Sync & Save Bar */}
              <div className="bg-surface rounded-[var(--radius-xl)] border border-border-hairline px-4 py-3 shadow-(--shadow-card) flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
                <div className="flex items-center gap-2.5 flex-wrap text-xs">
                  <Cloud className={`w-4 h-4 shrink-0 ${dbSource === 'supabase' ? 'text-status-completed' : 'text-ink-muted'}`} />
                  <span className="font-semibold text-ink-primary">
                    {customPlanTerms !== null
                      ? 'Ma trận đã chỉnh sửa bằng kéo-thả (Custom Drag & Drop Layout)'
                      : 'Ma trận lộ trình tự động theo khung chuẩn'}
                  </span>
                  <span aria-hidden="true" className="text-ink-muted">·</span>
                  <span className={hasUnsavedChanges ? 'text-status-warning font-semibold' : 'text-status-completed font-medium'}>
                    {hasUnsavedChanges
                      ? 'Chưa lưu thay đổi vào database'
                      : lastSavedAt
                      ? `Đã đồng bộ (${dbSource === 'supabase' ? 'Supabase' : 'Local'})`
                      : 'Sẵn sàng lưu vào Supabase'}
                  </span>
                </div>

                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setSqlTab('upsert');
                      setIsSqlModalOpen(true);
                    }}
                    title="View SQL Upsert query for this matrix"
                  >
                    <Database className="w-3.5 h-3.5 text-ink-secondary" />
                    <span>SQL Query</span>
                  </Button>

                  <Button
                    type="button"
                    variant={hasUnsavedChanges || customPlanTerms !== null ? 'primary' : 'secondary'}
                    size="sm"
                    onClick={handleSavePlan}
                    disabled={isSavingPlan}
                    title="Save or update this NE Plan and its drag-and-drop matrix layout to Supabase"
                  >
                    {isSavingPlan ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Save className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {isSavingPlan
                        ? 'Đang lưu...'
                        : customPlanTerms !== null
                        ? 'Save / Update Matrix to DB'
                        : 'Save / Update DB'}
                    </span>
                  </Button>
                </div>
              </div>

              <div className="bg-surface rounded-[var(--radius-xl)] border border-border-hairline p-2 sm:p-4 shadow-(--shadow-card) overflow-hidden">
                <PathwayMatrix
                  profile={planData.profile}
                  sheetMapping={currentSheetMapping}
                  sheetCode={selectedSheetCode}
                  selectedIntakeCode={selectedIntakeCode}
                  courseCatalog={dataset.courseCatalog}
                  onSelectCourse={(courseCode, slotSemester, isElective) => {
                    setDrawerCourseCode(courseCode);
                    setDrawerSlotSemester(slotSemester);
                    setDrawerIsElective(isElective || false);
                    if (externalSelectCourse) {
                      externalSelectCourse(courseCode, slotSemester, isElective);
                    }
                  }}
                  onIntakeChange={(newIntake) => setSelectedIntakeCode(newIntake)}
                  isOjtEnabled={isOjtEnabled}
                  onToggleOjt={(val) => setIsOjtEnabled(val !== undefined ? val : !isOjtEnabled)}
                  sequenceSheets={dataset.sequenceSheets}
                  currentTermInfo={dataset.currentTermInfo}
                  dataset={dataset}
                  allTranscripts={[]}
                  hideExemptions={hideExemptions}
                  onToggleHideExemptions={(val) => setHideExemptions(val !== undefined ? val : !hideExemptions)}
                  customTerms={customPlanTerms}
                  onCustomTermsChange={handleMatrixTermsChange}
                />
              </div>
            </div>
          )}

          {/* TAB 2: Term-by-Term Detailed Schedule */}
          {activePlanTab === 'schedule' && (
            <div className="bg-surface rounded-[var(--radius-xl)] border border-border-hairline shadow-(--shadow-card) overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-border-hairline flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-bold text-ink-primary">
                    Term-by-Term Course Schedule (Roadmap)
                  </h4>
                  <p className="text-xs text-ink-secondary mt-0.5">
                    Scheduled courses reflecting Intake {selectedIntakeCode} with exempted units removed from study load.
                  </p>
                </div>
                <div className="text-xs text-ink-secondary font-medium">
                  9 Terms Total
                </div>
              </div>

              <div className="divide-y divide-border-hairline">
                {termScheduleBreakdown.map((term) => {
                  const isFullyExempted = term.toStudyList.length === 0;

                  return (
                    <div
                      key={term.termIndex}
                      className={`p-4 sm:p-5 transition-colors ${
                        isFullyExempted ? 'bg-status-completed-bg/40' : 'hover:bg-surface-subtle/50'
                      }`}
                    >
                      <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                        {/* Term info column */}
                        <div className="md:w-56 shrink-0 space-y-1.5">
                          <div className="flex items-center gap-2">
                            <span className="w-6 h-6 rounded-[var(--radius-sm)] bg-status-ne-bg text-status-ne border border-status-ne-border font-mono font-bold text-xs flex items-center justify-center">
                              {term.termIndex}
                            </span>
                            <span className="text-sm font-bold text-ink-primary">
                              Term {term.termIndex} ({term.termName})
                            </span>
                          </div>
                          <p className="text-xs text-ink-secondary">
                            {formatSemester(term.termName)}
                          </p>
                          <div className="pt-1 flex items-center gap-1.5 flex-wrap">
                            <StatusBadge variant="ne" mono>
                              {term.termCpsToStudy} CPs to study
                            </StatusBadge>
                            {term.termCpsExempted > 0 && (
                              <StatusBadge variant="completed" mono>
                                {term.termCpsExempted} CPs exempted
                              </StatusBadge>
                            )}
                          </div>
                          {isFullyExempted && (
                            <div className="pt-0.5">
                              <StatusBadge variant="completed">
                                ✓ Completed / Fully Exempted Term
                              </StatusBadge>
                            </div>
                          )}
                        </div>

                        {/* Courses list column */}
                        <div className="flex-1 space-y-3">
                          {/* Courses to Study */}
                          {term.toStudyList.length > 0 && (
                            <div className="space-y-1.5">
                              <span className="text-[11px] font-bold text-ink-secondary uppercase tracking-wider block">
                                Units to study ({term.toStudyList.length})
                              </span>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                {term.toStudyList.map((c, i) => (
                                  <button
                                    type="button"
                                    key={i}
                                    onClick={() => {
                                      setDrawerCourseCode(c.code);
                                      setDrawerSlotSemester(term.termName);
                                      setDrawerIsElective(c.isElective);
                                    }}
                                    className="p-2.5 rounded-[var(--radius-lg)] border border-border-hairline bg-surface hover:border-status-ne-border hover:shadow-(--shadow-card) transition-all cursor-pointer flex items-center justify-between gap-2 text-left"
                                  >
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-1.5">
                                        <span className="text-xs font-bold font-mono text-status-ne">
                                          {c.code}
                                        </span>
                                        {c.isElective && (
                                          <StatusBadge variant="elective">Elective</StatusBadge>
                                        )}
                                      </div>
                                      <p className="text-[11px] text-ink-secondary line-clamp-1 mt-0.5">
                                        {c.name}
                                      </p>
                                    </div>
                                    <span className="text-[11px] font-mono tabular-nums font-bold text-ink-muted shrink-0">
                                      {c.cps} CPs
                                    </span>
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Exempted courses in this term */}
                          {term.exemptedList.length > 0 && (
                            <div className="space-y-1.5 pt-1">
                              <span className="text-[11px] font-bold text-status-completed uppercase tracking-wider block">
                                Units exempted in this term ({term.exemptedList.length})
                              </span>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                {term.exemptedList.map((ex, i) => (
                                  <div
                                    key={i}
                                    className="p-2.5 rounded-[var(--radius-lg)] border border-status-completed-border bg-status-completed-bg flex items-center justify-between gap-2"
                                  >
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-1.5">
                                        <CheckCircle2 className="w-3.5 h-3.5 text-status-completed shrink-0" />
                                        <span className="text-xs font-bold font-mono text-status-completed">
                                          {ex.code}
                                        </span>
                                        <StatusBadge variant="completed">Exempted</StatusBadge>
                                      </div>
                                      <p className="text-[11px] text-status-completed line-clamp-1 mt-0.5 font-medium">
                                        {ex.name}
                                      </p>
                                    </div>
                                    <span className="text-[11px] font-mono tabular-nums font-bold text-status-completed shrink-0">
                                      {ex.cps} CPs
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 3: Exemption Details Certificate */}
          {activePlanTab === 'exemptions' && (
            <div className="bg-surface rounded-[var(--radius-xl)] border border-border-hairline shadow-(--shadow-card) overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-border-hairline flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-bold text-ink-primary">
                    Exempted Units Breakdown & Recognition
                  </h4>
                  <p className="text-xs text-ink-secondary mt-0.5">
                    Total of {planData.totalExemptedCoursesCount} units totaling {planData.totalExemptedCps} credit points (CPS)
                  </p>
                </div>
                <StatusBadge variant="completed" mono>
                  {planData.totalExemptedCps} / 300 CPs
                </StatusBadge>
              </div>

              {planData.exemptions.length === 0 ? (
                <div className="p-8 text-center text-ink-muted text-xs">
                  No exemptions have been granted for this student.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-surface-subtle text-ink-secondary font-bold border-b border-border-hairline">
                      <tr>
                        <th className="py-2.5 px-4">#</th>
                        <th className="py-2.5 px-4">Unit Code</th>
                        <th className="py-2.5 px-4">Unit Title</th>
                        <th className="py-2.5 px-4">Exemption Type</th>
                        <th className="py-2.5 px-4 text-center">Credit Points (CPS)</th>
                        <th className="py-2.5 px-4">Basis / Notes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-hairline/70">
                      {planData.exemptions.map((ex, idx) => (
                        <tr key={idx} className="hover:bg-surface-subtle/60 transition-colors">
                          <td className="py-2.5 px-4 text-ink-muted font-mono tabular-nums">{idx + 1}</td>
                          <td className="py-2.5 px-4 font-mono font-bold text-ink-primary">
                            {ex.subject_code}
                          </td>
                          <td className="py-2.5 px-4 font-medium text-ink-primary">
                            {ex.subject_name}
                          </td>
                          <td className="py-2.5 px-4">
                            {ex.isXM ? (
                              <StatusBadge variant="elective">Elective (XM)</StatusBadge>
                            ) : (
                              <StatusBadge variant="completed">Core / Major</StatusBadge>
                            )}
                          </td>
                          <td className="py-2.5 px-4 text-center font-mono tabular-nums font-bold text-ink-primary">
                            {ex.number_credit} CPs
                          </td>
                          <td className="py-2.5 px-4 text-ink-secondary italic">
                            {ex.note || 'Exempted'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Course Detail Drawer inside NE Plan */}
      {drawerCourseCode && (
        <CourseDetailDrawer
          courseCode={drawerCourseCode}
          slotSemester={drawerSlotSemester}
          isElectiveSlot={drawerIsElective}
          profile={planData.profile}
          courseCatalog={dataset.courseCatalog}
          sequenceSheets={dataset.sequenceSheets}
          students={dataset.students}
          sheetCode={selectedSheetCode}
          isOjtEnabled={isOjtEnabled}
          onToggleOjt={(val) => setIsOjtEnabled(val !== undefined ? val : !isOjtEnabled)}
          onClose={() => {
            setDrawerCourseCode(null);
            setDrawerSlotSemester(undefined);
            setDrawerIsElective(false);
          }}
          onNavigateToCourse={(newCode) => setDrawerCourseCode(newCode)}
        />
      )}

      {/* Saved Plans Modal */}
      <ModalShell
        isOpen={isSavedPlansModalOpen}
        onClose={() => setIsSavedPlansModalOpen(false)}
        title="Saved NE Plans"
        subtitle={
          dbSource === 'supabase'
            ? 'Synced with Supabase (public.ne_plans)'
            : 'Showing local browser cache'
        }
        icon={<FolderOpen className="w-4 h-4 text-status-ne" />}
        maxWidthClass="max-w-2xl"
        headerActions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => refreshPlansFromSupabase(false)}
            disabled={isLoadingPlans}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoadingPlans ? 'animate-spin' : ''}`} />
            <span>Sync</span>
          </Button>
        }
        footer={
          <div className="w-full flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 flex-wrap">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleExportPlans('json')}
                disabled={savedPlans.length === 0}
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export JSON</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleExportPlans('csv')}
                disabled={savedPlans.length === 0}
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => importFileInputRef.current?.click()}
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Import JSON/CSV</span>
              </Button>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setIsSavedPlansModalOpen(false)}
            >
              Close
            </Button>
          </div>
        }
      >
        <div className="max-h-96 overflow-y-auto space-y-2">
          {savedPlans.length === 0 ? (
            <div className="p-8 text-center text-ink-muted text-xs space-y-2">
              <p>No saved NE plans found.</p>
              <p>Create a plan and click &quot;Save / Update DB&quot;, or import a JSON/CSV file below.</p>
            </div>
          ) : (
            savedPlans.map((plan) => (
              <div
                key={plan.id || plan.studentCode}
                onClick={() => handleLoadPlan(plan)}
                className="p-3 rounded-[var(--radius-lg)] border border-border-hairline hover:border-status-ne-border hover:bg-status-ne-bg/50 transition-all cursor-pointer flex items-center justify-between gap-3 group"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-bold text-ink-primary group-hover:text-status-ne">
                      {plan.studentName}
                    </span>
                    <span className="text-[11px] font-mono px-1.5 py-0.5 rounded-[var(--radius-sm)] bg-surface-subtle text-ink-secondary border border-border-hairline">
                      {plan.studentCode}
                    </span>
                    {plan.customPlanTerms && (
                      <StatusBadge variant="ne">Custom Matrix</StatusBadge>
                    )}
                  </div>
                  <p className="text-[11px] text-ink-secondary mt-0.5 truncate">
                    {plan.sheetCode} · Intake {plan.intakeCode} · {plan.exemptedCourses.length} Core/Major + {plan.exemptedElectivesCount} Electives
                  </p>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={(e) => handleDeletePlan(plan, e)}
                    aria-label={`Delete plan for ${plan.studentName}`}
                    className="p-1.5 text-ink-muted hover:text-status-failed hover:bg-status-failed-bg rounded-[var(--radius-md)] transition-colors cursor-pointer"
                    title="Delete this plan"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </ModalShell>

      {/* Supabase SQL & Export/Import Modal */}
      <ModalShell
        isOpen={isSqlModalOpen}
        onClose={() => setIsSqlModalOpen(false)}
        title="Supabase NE Plan Setup, SQL Queries & Export/Import"
        subtitle="Thiết lập bảng public.ne_plans, Save/Upsert, Export và Import vào Supabase"
        icon={<Database className="w-4 h-4 text-status-completed" />}
        maxWidthClass="max-w-4xl"
        footer={
          <div className="w-full flex items-center justify-between gap-3 flex-wrap text-xs text-ink-muted">
            <span>File SQL đầy đủ cũng có sẵn tại supabase/ne_plans.sql</span>
            <Button variant="secondary" size="sm" onClick={() => setIsSqlModalOpen(false)}>
              Đóng
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          {/* Quick App-level Export / Import Bar */}
          <div className="p-3.5 rounded-[var(--radius-lg)] bg-surface-subtle border border-border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs space-y-0.5">
              <div className="font-bold text-ink-primary">Xuất / Nhập trực tiếp qua App (Supabase Sync)</div>
              <div className="text-ink-secondary">
                Export toàn bộ NE Plans (bao gồm cả bố cục kéo-thả) ra JSON/CSV hoặc Import file lên Supabase.
              </div>
            </div>
            <div className="flex items-center gap-2 flex-wrap shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleExportPlans('json')}
                disabled={savedPlans.length === 0}
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export JSON</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleExportPlans('csv')}
                disabled={savedPlans.length === 0}
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() => importFileInputRef.current?.click()}
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Import File → Supabase</span>
              </Button>
            </div>
          </div>

          {/* SQL Tabs */}
          <div className="flex items-center gap-2 border-b border-border-hairline text-xs font-medium overflow-x-auto">
            {[
              { id: 'create', label: '1. Tạo bảng & RLS' },
              { id: 'upsert', label: '2. SQL Save / Update (Plan hiện tại)' },
              { id: 'export', label: '3. SQL Export' },
              { id: 'import', label: '4. SQL Bulk Import (JSON)' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSqlTab(tab.id as typeof sqlTab)}
                className={`py-2 px-3 border-b-2 whitespace-nowrap transition-colors cursor-pointer ${
                  sqlTab === tab.id
                    ? 'border-brand-red text-ink-primary font-semibold'
                    : 'border-transparent text-ink-secondary hover:text-ink-primary'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Active SQL Snippet */}
          {(() => {
            const currentSql =
              sqlTab === 'create'
                ? NE_PLANS_SQL_CREATE
                : sqlTab === 'upsert'
                ? buildSinglePlanUpsertSql({
                    studentName: planData.student.full_name,
                    studentCode: planData.student.student_code,
                    sheetCode: selectedSheetCode,
                    intakeCode: selectedIntakeCode,
                    exemptedCourses: Array.from(selectedExemptedCourses),
                    exemptedElectivesCount,
                    exemptionReason,
                    customPlanTerms,
                    isOjtEnabled,
                    hideExemptions,
                    updatedByEmail: auth.user?.email || null,
                  })
                : sqlTab === 'export'
                ? NE_PLANS_SQL_EXPORT
                : buildBulkImportSql(savedPlans);

            return (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-ink-secondary">
                    {sqlTab === 'create' && 'Chạy 1 lần trong Supabase Dashboard → SQL Editor để tạo bảng public.ne_plans:'}
                    {sqlTab === 'upsert' && 'Câu lệnh SQL Upsert cho sinh viên & ma trận kéo-thả đang mở:'}
                    {sqlTab === 'export' && 'Truy vấn lấy toàn bộ NE Plan đang hoạt động để tải CSV/JSON:'}
                    {sqlTab === 'import' && 'Câu lệnh Bulk Upsert từ mảng JSON vào bảng public.ne_plans:'}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleCopySql(sqlTab, currentSql)}
                  >
                    {copiedSqlKey === sqlTab ? (
                      <Check className="w-3.5 h-3.5 text-status-completed" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedSqlKey === sqlTab ? 'Đã sao chép!' : 'Copy SQL'}</span>
                  </Button>
                </div>
                <pre className="p-4 bg-slate-950 text-slate-200 rounded-[var(--radius-lg)] font-mono text-xs overflow-x-auto leading-relaxed border border-slate-800 max-h-80">
                  {currentSql}
                </pre>
              </div>
            );
          })()}
        </div>
      </ModalShell>
    </div>
  );
};
