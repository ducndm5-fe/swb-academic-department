import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarRange,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Code,
  Copy,
  Layers,
  Lock,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  Unlock,
} from 'lucide-react';
import {
  AddedCourseRecord,
  ClosedCourseRecord,
  CustomPlannedCourse,
  DatasetState,
  PlanningCourseColumn,
} from '../../types';
import {
  ArrangementClassItem,
  ArrangementPlacement,
  ArrangementSourceBundle,
  ClassArrangementRecord,
  OpenCourseItem,
} from '../../types/classArrangement';
import { useAuth } from '../AuthGate';
import { Button, ModalShell, StatusBadge } from '../ui';
import {
  DEFAULT_OPERATIONAL_STATUSES,
  collectVovPlannedCourses,
  detectLatestIntake,
  ensureVovCoursesInCatalog,
  evaluateCoursePlanningMatrix,
  getAvailablePlanningTerms,
  getPlannedCoursesForTerm,
  isVovCourse,
} from '../../utils/coursePlanning';
import {
  getMinorDesignCoursesFromCatalog,
  syncMinorCoursesIntoCatalog,
} from '../../utils/minorRules';
import {
  addedRecordToCustomCourse,
  fetchActiveAddedCourses,
  syncAddedCoursesIntoCatalog,
} from '../../utils/addedCoursesService';
import {
  buildClosedUnitSet,
  fetchClosedCoursesByTerm,
  isUnitClosedForTerm,
  normalizeTermCode,
} from '../../utils/closedCoursesService';
import {
  buildDefaultClassName,
  buildUnitProgramMap,
  computeNextTerm,
  formatTermMmmYy,
} from '../../utils/classArrangement/slotRules';
import {
  CLASS_ARRANGEMENT_SQL,
  deleteClassArrangement,
  fetchArrangementsByTerm,
  fetchArrangementSources,
  saveClassArrangement,
} from '../../utils/classArrangement/arrangementService';
import { OpenCoursesStep } from './OpenCoursesStep';
import { ClassRosterLecturerPanel } from './ClassRosterLecturerPanel';
import { ArrangementMatrix } from './ArrangementMatrix';

interface ClassArrangementViewProps {
  dataset: DatasetState;
}

type WorkflowStep = 1 | 2 | 3;

// Match CoursePlanningView default operational cohort ('INTAKE COURSE', 'DEFER', 'Waiting for B2')
const CLASS_ARRANGEMENT_OPERATIONAL_STATUSES = [
  'INTAKE COURSE',
  'DEFER',
  'Waiting for B2',
];

function isElectiveTrackedCourse(item: {
  unit_code: string;
  program?: string | null;
  is_added?: boolean;
  source_tag?: string | null;
}): boolean {
  return (
    item.program === 'MN-MMDESV' ||
    Boolean(item.is_added) ||
    item.source_tag === 'minor_design' ||
    item.source_tag === 'added' ||
    item.unit_code.toUpperCase().startsWith('DCO')
  );
}

export const ClassArrangementView: React.FC<ClassArrangementViewProps> = ({ dataset }) => {
  const auth = useAuth();

  // Compute default next term = currentTerm + 1
  const nextTermDefault = useMemo(
    () => computeNextTerm(dataset.currentTermInfo),
    [dataset.currentTermInfo]
  );

  // Term options from sequenceSheets normalized strictly to canonical mmm-yy
  const termOptions = useMemo(() => {
    const rawTerms = getAvailablePlanningTerms(
      dataset.sequenceSheets,
      false,
      dataset.currentTermInfo?.seasonYear || 'Fall2026'
    );
    const byCode = new Map<
      string,
      { label: string; dateCode: string; fullDate: string; order: number; isPast: boolean }
    >();

    for (const t of rawTerms) {
      const code = formatTermMmmYy(t.dateCode || t.label);
      if (!byCode.has(code)) {
        byCode.set(code, {
          ...t,
          label: code,
          dateCode: code,
        });
      }
    }

    const nextCode = formatTermMmmYy(nextTermDefault.nextTermCode);
    if (!byCode.has(nextCode)) {
      byCode.set(nextCode, {
        label: nextCode,
        dateCode: nextCode,
        fullDate: '',
        order: nextTermDefault.order,
        isPast: false,
      });
    }

    return Array.from(byCode.values()).sort((a, b) => a.order - b.order);
  }, [dataset.sequenceSheets, dataset.currentTermInfo, nextTermDefault]);

  const [selectedTermCode, setSelectedTermCode] = useState<string>(
    nextTermDefault.nextTermCode
  );

  const selectedTermOption = useMemo(
    () =>
      termOptions.find(
        (t) => normalizeTermCode(t.dateCode) === normalizeTermCode(selectedTermCode)
      ) || {
        label: nextTermDefault.nextTermCode,
        dateCode: nextTermDefault.nextTermCode,
        order: nextTermDefault.order,
      },
    [termOptions, selectedTermCode, nextTermDefault]
  );

  // Read-only sources: lecturer, std_list, course_list, closed_courses, added_courses
  const [sources, setSources] = useState<ArrangementSourceBundle | null>(null);
  const [addedCourses, setAddedCourses] = useState<AddedCourseRecord[]>([]);
  const [sourcesLoading, setSourcesLoading] = useState<boolean>(true);
  const [closedCourses, setClosedCourses] = useState<ClosedCourseRecord[]>([]);
  const [showMismatchDetails, setShowMismatchDetails] = useState<boolean>(false);

  const effectiveCourseCatalog = useMemo(() => {
    const merged = new Map(dataset.courseCatalog);
    syncAddedCoursesIntoCatalog(merged, addedCourses);
    syncMinorCoursesIntoCatalog(merged, dataset.minorRows);
    ensureVovCoursesInCatalog(merged, dataset.allTranscripts, dataset.exemptions);
    return merged;
  }, [dataset.courseCatalog, dataset.minorRows, addedCourses, dataset.allTranscripts, dataset.exemptions]);

  const minorDesignCourses = useMemo(
    () => getMinorDesignCoursesFromCatalog(dataset.minorsCatalog),
    [dataset.minorsCatalog]
  );

  const vovColumnsSeed = useMemo(
    () =>
      collectVovPlannedCourses(
        dataset.allTranscripts,
        dataset.exemptions,
        effectiveCourseCatalog
      ),
    [dataset.allTranscripts, dataset.exemptions, effectiveCourseCatalog]
  );

  // Build strict unit -> program lookup from sequence_mapping + MN-MMDESV + VOV + added_courses
  const unitProgramMap = useMemo(
    () =>
      buildUnitProgramMap(dataset.sequenceSheets, {
        minorDesignCodes: minorDesignCourses.map((d) => d.code),
        vovCodes: vovColumnsSeed.map((v) => v.code),
        addedCourses,
      }),
    [dataset.sequenceSheets, minorDesignCourses, vovColumnsSeed, addedCourses]
  );

  const detectedIntake = useMemo(
    () => detectLatestIntake(dataset.students, DEFAULT_OPERATIONAL_STATUSES),
    [dataset.students]
  );

  // Saved arrangements for selected term
  const [arrangements, setArrangements] = useState<ClassArrangementRecord[]>([]);
  const [activeArrangement, setActiveArrangement] = useState<ClassArrangementRecord | null>(null);
  const [activeStep, setActiveStep] = useState<WorkflowStep>(1);

  // Save state
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [saveMessage, setSaveMessage] = useState<string>('');
  const [tableMissing, setTableMissing] = useState<boolean>(false);
  const [isSqlModalOpen, setIsSqlModalOpen] = useState<boolean>(false);
  const [copiedSql, setCopiedSql] = useState<boolean>(false);
  const [isCreatingNew, setIsCreatingNew] = useState<boolean>(false);
  const [newArrangementName, setNewArrangementName] = useState<string>('');

  const autoSaveTimerRef = useRef<number | null>(null);
  const skipNextAutoSaveRef = useRef<boolean>(false);

  // Load read-only Supabase sources once on mount (refreshable)
  const loadSources = useCallback(async () => {
    setSourcesLoading(true);
    try {
      const [bundle, added] = await Promise.all([
        fetchArrangementSources(),
        fetchActiveAddedCourses().catch(() => [] as AddedCourseRecord[]),
      ]);
      setSources(bundle);
      setAddedCourses(added);
    } finally {
      setSourcesLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSources();
  }, [loadSources]);

  // Compute fresh candidate openCourses & initial student_ids per unit for target term
  const buildFreshSeedForTerm = useCallback(
    (
      termCode: string,
      termLabel: string,
      closedList: ClosedCourseRecord[],
      sourceBundle: ArrangementSourceBundle | null
    ): {
      openCourses: OpenCourseItem[];
      expectedStudentsByUnit: Map<string, string[]>;
    } => {
      const closedSet = buildClosedUnitSet(closedList);
      const customAddedList: CustomPlannedCourse[] = addedCourses.map(addedRecordToCustomCourse);
      const addedCodesSet = new Set(addedCourses.map((a) => a.code.trim().toUpperCase()));

      const plannedList = getPlannedCoursesForTerm(
        dataset.sequenceSheets,
        termCode,
        detectedIntake.order,
        effectiveCourseCatalog,
        customAddedList
      );

      const existingCodes = new Set(plannedList.map((p) => p.code.toUpperCase()));

      // Include Minor Design (MN-MMDESV) dynamically from Minor sheet
      for (const dco of minorDesignCourses) {
        const code = dco.code.toUpperCase();
        if (!existingCodes.has(code)) {
          plannedList.push({
            code,
            name: dco.name,
            faculty: 'MN-MMDESV',
            cps: dco.cps,
            type: 'Elective-minor',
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
          existingCodes.add(code);
        }
      }

      // Include Vovinam (VOV) courses
      for (const vovCol of vovColumnsSeed) {
        if (!existingCodes.has(vovCol.code)) {
          plannedList.push({ ...vovCol });
          existingCodes.add(vovCol.code);
        }
      }

      const rawPlanned: PlanningCourseColumn[] = plannedList.filter(
        (c) => !isUnitClosedForTerm(c.code, closedSet)
      );

      // Evaluate regular courses on standard Bachelor cohort (matching CoursePlanningView defaults),
      // and VOV courses on standard + Intake Pre.Uni (GC)
      const regularPlanned = rawPlanned.filter((c) => !isVovCourse(c.code));
      const vovPlanned = rawPlanned.filter((c) => isVovCourse(c.code));

      // MN-MMDESV (Minor Design) and Added (off-sequence) courses recruit via Elective (+ any Retake/YES)
      const electiveTrackedUnits = new Set<string>();
      for (const col of rawPlanned) {
        const unitCode = col.code.toUpperCase();
        const lookup = unitProgramMap.get(unitCode);
        const isMinorDesign =
          lookup?.primaryProgram === 'MN-MMDESV' ||
          lookup?.sourceTag === 'minor_design' ||
          col.faculty === 'MN-MMDESV' ||
          unitCode.startsWith('DCO');
        const isAdded =
          addedCodesSet.has(unitCode) ||
          Boolean(col.isManuallyAdded) ||
          col.sourceType === 'off_sequence' ||
          lookup?.sourceTag === 'added';
        if (isMinorDesign || isAdded) {
          electiveTrackedUnits.add(unitCode);
        }
      }

      const regularMatrix = evaluateCoursePlanningMatrix(
        dataset.students,
        regularPlanned,
        dataset.transcriptsByStudent,
        dataset.preTermFails,
        effectiveCourseCatalog,
        dataset.sequenceSheets,
        {
          statusFilter: new Set(CLASS_ARRANGEMENT_OPERATIONAL_STATUSES),
          exemptionsByStudent: dataset.exemptionsByStudent,
          targetTermLabel: termLabel,
          targetTermDateCode: termCode,
        }
      );

      const vovStatusFilter = new Set([
        ...CLASS_ARRANGEMENT_OPERATIONAL_STATUSES,
        'Intake Pre.Uni (GC)',
      ]);
      const vovMatrix =
        vovPlanned.length > 0
          ? evaluateCoursePlanningMatrix(
              dataset.students,
              vovPlanned,
              dataset.transcriptsByStudent,
              dataset.preTermFails,
              effectiveCourseCatalog,
              dataset.sequenceSheets,
              {
                statusFilter: vovStatusFilter,
                exemptionsByStudent: dataset.exemptionsByStudent,
                targetTermLabel: termLabel,
                targetTermDateCode: termCode,
              }
            )
          : null;

      const evaluatedColMap = new Map<string, PlanningCourseColumn>();
      for (const col of regularMatrix.columns) {
        evaluatedColMap.set(col.code.toUpperCase(), col);
      }
      if (vovMatrix) {
        for (const col of vovMatrix.columns) {
          evaluatedColMap.set(col.code.toUpperCase(), col);
        }
      }

      const expectedStudentsByUnit = new Map<string, string[]>();
      for (const c of rawPlanned) {
        expectedStudentsByUnit.set(c.code.toUpperCase(), []);
      }

      for (const row of regularMatrix.rows) {
        const sid = row.student.student_code.toUpperCase();
        for (const [unitCode, cell] of row.cells.entries()) {
          const code = unitCode.toUpperCase();
          const includeElective = electiveTrackedUnits.has(code);
          if (cell.status === 'YES' || (includeElective && cell.status === 'ELECTIVE')) {
            if (!expectedStudentsByUnit.has(code)) {
              expectedStudentsByUnit.set(code, []);
            }
            expectedStudentsByUnit.get(code)!.push(sid);
          }
        }
      }

      if (vovMatrix) {
        for (const row of vovMatrix.rows) {
          const sid = row.student.student_code.toUpperCase();
          for (const [unitCode, cell] of row.cells.entries()) {
            if (cell.status === 'YES') {
              const code = unitCode.toUpperCase();
              if (!expectedStudentsByUnit.has(code)) {
                expectedStudentsByUnit.set(code, []);
              }
              expectedStudentsByUnit.get(code)!.push(sid);
            }
          }
        }
      }

      // Fallback to std_list (matched via course_list) only for non-elective-tracked units when planning yielded 0
      if (sourceBundle) {
        for (const [unitCode, ids] of expectedStudentsByUnit.entries()) {
          if (ids.length === 0 && !electiveTrackedUnits.has(unitCode)) {
            const fromStd = sourceBundle.stdListBySubject.get(unitCode);
            if (fromStd && fromStd.length > 0) {
              expectedStudentsByUnit.set(unitCode, [...fromStd]);
            }
          }
        }
      }

      const orderedColumns = rawPlanned.map(
        (c) => evaluatedColMap.get(c.code.toUpperCase()) || c
      );

      const openCourses: OpenCourseItem[] = orderedColumns.map((col) => {
        const unitCode = col.code.toUpperCase();
        const lookup = unitProgramMap.get(unitCode);
        const inSeq = Boolean(lookup?.inSequenceMapping);
        const isElectiveTracked = electiveTrackedUnits.has(unitCode);
        const fallbackCount = isElectiveTracked
          ? col.totalYesCount + (col.electiveCount || 0)
          : col.totalYesCount;
        const expectedCount = expectedStudentsByUnit.get(unitCode)?.length ?? fallbackCount;
        const isAdded =
          addedCodesSet.has(unitCode) ||
          Boolean(col.isManuallyAdded) ||
          col.sourceType === 'off_sequence';

        return {
          unit_code: unitCode,
          unit_name: col.name,
          program: lookup?.primaryProgram ?? null,
          available_programs: lookup?.programs ?? [],
          sheet_codes: lookup?.sheetCodes ?? [],
          in_sequence_mapping: inSeq,
          is_added: isAdded,
          source_tag: lookup?.sourceTag || (isAdded ? 'added' : 'sequence'),
          is_open: inSeq && expectedCount > 0,
          class_count: 1,
          expected_students: expectedCount,
          retake_students: col.retakeCount,
          elective_students: col.electiveCount,
        };
      });

      return { openCourses, expectedStudentsByUnit };
    },
    [
      dataset.sequenceSheets,
      effectiveCourseCatalog,
      addedCourses,
      vovColumnsSeed,
      dataset.students,
      dataset.transcriptsByStudent,
      dataset.preTermFails,
      dataset.exemptionsByStudent,
      detectedIntake.order,
      unitProgramMap,
      minorDesignCourses,
    ]
  );

  // Sync classes array from open_courses preserving existing lecturer_key and student_ids
  const materializeClassesFromOpenCourses = useCallback(
    (
      openCourses: OpenCourseItem[],
      prevClasses: ArrangementClassItem[],
      prevPlacements: ArrangementPlacement[],
      expectedMap: Map<string, string[]>
    ): {
      classes: ArrangementClassItem[];
      placements: ArrangementPlacement[];
    } => {
      const prevByClassName = new Map(prevClasses.map((c) => [c.class_name, c]));
      const nextClasses: ArrangementClassItem[] = [];

      for (const oc of openCourses) {
        if (!oc.is_open || !oc.in_sequence_mapping || !oc.program) continue;
        const count = Math.max(1, oc.class_count);
        const defaultExpected =
          expectedMap.get(oc.unit_code) ||
          sources?.stdListBySubject.get(oc.unit_code) ||
          [];

        for (let idx = 1; idx <= count; idx++) {
          const className = buildDefaultClassName(oc.unit_code, idx);
          const existing = prevByClassName.get(className);
          if (existing) {
            nextClasses.push({
              ...existing,
              unit_name: oc.unit_name,
              program: oc.program,
              expected_student_ids:
                existing.expected_student_ids.length > 0
                  ? existing.expected_student_ids
                  : [...defaultExpected],
            });
          } else {
            // For split classes (#2+), start empty or copy initial cohort on #1
            const initialIds = idx === 1 ? [...defaultExpected] : [];
            nextClasses.push({
              id: `cls_${oc.unit_code}_${String(idx).padStart(2, '0')}`,
              class_name: className,
              unit_code: oc.unit_code,
              unit_name: oc.unit_name,
              program: oc.program,
              lecturer_key: null,
              lecturer_name: null,
              student_ids: initialIds,
              expected_student_ids: [...defaultExpected],
            });
          }
        }
      }

      const validIds = new Set(nextClasses.map((c) => c.id));
      const nextPlacements = prevPlacements.filter((p) => validIds.has(p.class_id));

      return { classes: nextClasses, placements: nextPlacements };
    },
    [sources]
  );

  // Load closed_courses + saved class_arrangement whenever term or sources change
  const seedRef = useRef<{
    openCourses: OpenCourseItem[];
    expectedStudentsByUnit: Map<string, string[]>;
  }>({ openCourses: [], expectedStudentsByUnit: new Map() });

  useEffect(() => {
    let cancelled = false;

    const loadTermData = async () => {
      const cleanTerm = formatTermMmmYy(normalizeTermCode(selectedTermOption.dateCode));
      const [closedRes, arrRes] = await Promise.all([
        fetchClosedCoursesByTerm(cleanTerm),
        fetchArrangementsByTerm(cleanTerm),
      ]);

      if (cancelled) return;

      setClosedCourses(closedRes.records);
      setTableMissing(Boolean(arrRes.tableMissing));

      const freshSeed = buildFreshSeedForTerm(
        cleanTerm,
        cleanTerm,
        closedRes.records,
        sources
      );
      seedRef.current = freshSeed;

      const sameIdSet = (a: string[], b: string[]) => {
        if (a.length !== b.length) return false;
        const setA = new Set(a.map((x) => x.toUpperCase()));
        if (setA.size !== b.length) return false;
        return b.every((x) => setA.has(x.toUpperCase()));
      };

      if (arrRes.records.length > 0) {
        const freshCourseMap = new Map(
          freshSeed.openCourses.map((oc) => [oc.unit_code.toUpperCase(), oc])
        );

        // Merge updated demand counts & newly available courses into saved arrangement
        const mergedRecords = arrRes.records.map((rec) => {
          const existingMap = new Map(
            rec.open_courses.map((oc) => [oc.unit_code.toUpperCase(), oc])
          );

          const updatedOpenCourses: OpenCourseItem[] = rec.open_courses.map((existingOc) => {
            const freshOc = freshCourseMap.get(existingOc.unit_code.toUpperCase());
            if (!freshOc) return existingOc;
            const shouldAutoOpenNewlyPopulatedElective =
              rec.status === 'draft' &&
              !existingOc.is_open &&
              (existingOc.expected_students ?? 0) === 0 &&
              (freshOc.expected_students ?? 0) > 0 &&
              freshOc.in_sequence_mapping &&
              isElectiveTrackedCourse(freshOc);
            return {
              ...existingOc,
              unit_name: freshOc.unit_name,
              available_programs: freshOc.available_programs,
              sheet_codes: freshOc.sheet_codes,
              in_sequence_mapping: freshOc.in_sequence_mapping,
              is_added: freshOc.is_added,
              source_tag: freshOc.source_tag,
              program:
                existingOc.program && freshOc.available_programs?.includes(existingOc.program)
                  ? existingOc.program
                  : freshOc.program,
              is_open: shouldAutoOpenNewlyPopulatedElective ? true : existingOc.is_open,
              expected_students: freshOc.expected_students,
              retake_students: freshOc.retake_students,
              elective_students: freshOc.elective_students,
            };
          });

          for (const seedCourse of freshSeed.openCourses) {
            if (!existingMap.has(seedCourse.unit_code.toUpperCase())) {
              updatedOpenCourses.push({
                ...seedCourse,
                is_open: false,
              });
            }
          }

          const refreshedClasses = rec.classes.map((cls) => {
            const freshExpected = freshSeed.expectedStudentsByUnit.get(
              cls.unit_code.toUpperCase()
            );
            if (!freshExpected) return cls;
            const untouched = sameIdSet(cls.student_ids, cls.expected_student_ids);
            return {
              ...cls,
              expected_student_ids: [...freshExpected],
              student_ids:
                rec.status === 'draft' && untouched ? [...freshExpected] : cls.student_ids,
            };
          });

          const mat =
            rec.status === 'draft'
              ? materializeClassesFromOpenCourses(
                  updatedOpenCourses,
                  refreshedClasses,
                  rec.placements,
                  freshSeed.expectedStudentsByUnit
                )
              : { classes: refreshedClasses, placements: rec.placements };

          return {
            ...rec,
            term_code: cleanTerm,
            term_label: cleanTerm,
            open_courses: updatedOpenCourses,
            classes: mat.classes,
            placements: mat.placements,
          };
        });
        skipNextAutoSaveRef.current = true;
        setArrangements(mergedRecords);
        setActiveArrangement(mergedRecords[0]);
      } else {
        const nowIso = new Date().toISOString();
        const initialMat = materializeClassesFromOpenCourses(
          freshSeed.openCourses,
          [],
          [],
          freshSeed.expectedStudentsByUnit
        );
        const draft: ClassArrangementRecord = {
          id: `local_${cleanTerm}_${Date.now()}`,
          term_code: cleanTerm,
          term_label: cleanTerm,
          arrangement_name: `Phương án ${cleanTerm}`,
          status: 'draft',
          open_courses: freshSeed.openCourses,
          classes: initialMat.classes,
          placements: initialMat.placements,
          created_by: auth.user?.email || null,
          created_by_email: auth.user?.email || null,
          source: 'local',
          created_at: nowIso,
          updated_at: nowIso,
        };
        skipNextAutoSaveRef.current = true;
        setArrangements([draft]);
        setActiveArrangement(draft);
      }
      setSaveState('idle');
      setSaveMessage('');
    };

    loadTermData();
    return () => {
      cancelled = true;
    };
  }, [
    selectedTermOption.dateCode,
    selectedTermOption.label,
    sources,
    buildFreshSeedForTerm,
    materializeClassesFromOpenCourses,
    auth.user?.email,
  ]);

  // Persist helper (write ONLY to class_arrangement)
  const persistArrangement = useCallback(
    async (recordToSave: ClassArrangementRecord, explicitToast?: string) => {
      setSaveState('saving');
      const res = await saveClassArrangement({
        ...recordToSave,
        created_by: recordToSave.created_by || auth.user?.email || null,
        created_by_email: recordToSave.created_by_email || auth.user?.email || null,
      });

      if (res.tableMissing) {
        setTableMissing(true);
      }

      if (res.success) {
        skipNextAutoSaveRef.current = true;
        setActiveArrangement(res.record);
        setArrangements((prev) => {
          const rest = prev.filter((a) => a.id !== recordToSave.id && a.id !== res.record.id);
          return [res.record, ...rest];
        });
        setSaveState('saved');
        setSaveMessage(
          explicitToast ||
            (res.syncedToSupabase
              ? 'Đã lưu vào Supabase'
              : 'Đã lưu cục bộ (chưa đồng bộ Supabase)')
        );
      } else {
        setSaveState('error');
        setSaveMessage(
          res.tableMissing
            ? 'Bảng class_arrangement chưa tồn tại trên Supabase (đã lưu nháp cục bộ).'
            : res.error || 'Lỗi lưu vào Supabase (đã lưu cục bộ).'
        );
      }
    },
    [auth.user?.email]
  );

  // Debounced auto-save (1.5s) whenever activeArrangement mutates from user actions
  useEffect(() => {
    if (!activeArrangement) return;
    if (skipNextAutoSaveRef.current) {
      skipNextAutoSaveRef.current = false;
      return;
    }

    if (autoSaveTimerRef.current) {
      window.clearTimeout(autoSaveTimerRef.current);
    }

    setSaveState('saving');
    autoSaveTimerRef.current = window.setTimeout(() => {
      persistArrangement(activeArrangement);
    }, 1500);

    return () => {
      if (autoSaveTimerRef.current) {
        window.clearTimeout(autoSaveTimerRef.current);
      }
    };
  }, [activeArrangement, persistArrangement]);

  const mutateArrangement = (
    updater: (prev: ClassArrangementRecord) => ClassArrangementRecord
  ) => {
    setActiveArrangement((prev) => {
      if (!prev) return prev;
      return {
        ...updater(prev),
        updated_at: new Date().toISOString(),
      };
    });
  };

  const handleUpdateOpenCourses = (nextOpenCourses: OpenCourseItem[]) => {
    mutateArrangement((prev) => {
      const mat = materializeClassesFromOpenCourses(
        nextOpenCourses,
        prev.classes,
        prev.placements,
        seedRef.current.expectedStudentsByUnit
      );
      return {
        ...prev,
        open_courses: nextOpenCourses,
        classes: mat.classes,
        placements: mat.placements,
      };
    });
  };

  const handleSyncAndNextStep = () => {
    mutateArrangement((prev) => {
      const mat = materializeClassesFromOpenCourses(
        prev.open_courses,
        prev.classes,
        prev.placements,
        seedRef.current.expectedStudentsByUnit
      );
      return {
        ...prev,
        classes: mat.classes,
        placements: mat.placements,
      };
    });
    setActiveStep(2);
  };

  const handleUpdateClasses = (nextClasses: ArrangementClassItem[]) => {
    mutateArrangement((prev) => ({
      ...prev,
      classes: nextClasses,
    }));
  };

  const handlePlaceClass = (placement: ArrangementPlacement) => {
    mutateArrangement((prev) => ({
      ...prev,
      placements: [
        ...prev.placements.filter((p) => p.class_id !== placement.class_id),
        placement,
      ],
    }));
  };

  const handleRemovePlacement = (classId: string) => {
    mutateArrangement((prev) => ({
      ...prev,
      placements: prev.placements.filter((p) => p.class_id !== classId),
    }));
  };

  const handleCreateNewArrangement = () => {
    const cleanName = newArrangementName.trim();
    if (!cleanName) return;

    const cleanTerm = formatTermMmmYy(normalizeTermCode(selectedTermOption.dateCode));
    const nowIso = new Date().toISOString();
    const initialMat = materializeClassesFromOpenCourses(
      seedRef.current.openCourses,
      [],
      [],
      seedRef.current.expectedStudentsByUnit
    );
    const created: ClassArrangementRecord = {
      id: `local_${cleanTerm}_${Date.now()}`,
      term_code: cleanTerm,
      term_label: cleanTerm,
      arrangement_name: cleanName,
      status: 'draft',
      open_courses: seedRef.current.openCourses,
      classes: initialMat.classes,
      placements: initialMat.placements,
      created_by: auth.user?.email || null,
      created_by_email: auth.user?.email || null,
      source: 'local',
      created_at: nowIso,
      updated_at: nowIso,
    };

    setArrangements((prev) => [created, ...prev]);
    setActiveArrangement(created);
    setNewArrangementName('');
    setIsCreatingNew(false);
    setActiveStep(1);
    persistArrangement(created, `Đã tạo phương án "${cleanName}"`);
  };

  const handleDeleteCurrentArrangement = async () => {
    if (!activeArrangement || arrangements.length <= 1) return;
    const targetId = activeArrangement.id;
    await deleteClassArrangement(targetId);
    const remaining = arrangements.filter((a) => a.id !== targetId);
    skipNextAutoSaveRef.current = true;
    setArrangements(remaining);
    setActiveArrangement(remaining[0] || null);
  };

  const handleToggleConfirmStatus = async () => {
    if (!activeArrangement) return;
    const nextStatus = activeArrangement.status === 'confirmed' ? 'draft' : 'confirmed';
    const updated: ClassArrangementRecord = {
      ...activeArrangement,
      status: nextStatus,
      updated_at: new Date().toISOString(),
    };
    skipNextAutoSaveRef.current = true;
    setActiveArrangement(updated);
    await persistArrangement(
      updated,
      nextStatus === 'confirmed'
        ? 'Đã xác nhận phương án xếp lớp'
        : 'Đã mở lại trạng thái Bản nháp'
    );
  };

  const copySql = async () => {
    try {
      await navigator.clipboard.writeText(CLASS_ARRANGEMENT_SQL);
      setCopiedSql(true);
      setTimeout(() => setCopiedSql(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const isConfirmed = activeArrangement?.status === 'confirmed';

  return (
    <div className="space-y-4">
      {/* Header & Term / Arrangement Controls */}
      <div className="bg-surface border border-border-hairline rounded-[var(--radius-lg)] p-4 shadow-(--shadow-card) space-y-3.5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-lg font-bold tracking-tight text-ink-primary flex items-center gap-2">
                <CalendarRange className="w-5 h-5 text-brand-red" />
                <span>Class arrangement · Xếp lớp học kỳ mới</span>
              </h1>
              {activeArrangement && (
                <StatusBadge variant={isConfirmed ? 'completed' : 'warning'}>
                  {isConfirmed ? 'Đã xác nhận' : 'Bản nháp'}
                </StatusBadge>
              )}
              {saveState === 'saving' && (
                <span className="text-[11px] text-ink-muted font-medium">Đang lưu...</span>
              )}
              {saveState === 'saved' && saveMessage && (
                <span className="text-[11px] text-status-completed font-medium inline-flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {saveMessage}
                </span>
              )}
              {saveState === 'error' && saveMessage && (
                <span className="text-[11px] text-status-failed font-medium">{saveMessage}</span>
              )}
            </div>
            <p className="text-xs text-ink-secondary mt-0.5">
              Kỳ hiện tại: <strong className="font-mono">{nextTermDefault.currentTermCode}</strong> → Mặc định xếp cho kỳ kế tiếp:{' '}
              <strong className="font-mono text-brand-navy">
                {nextTermDefault.nextTermCode}
              </strong>
              . Chỉ ghi vào bảng <code className="font-mono">class_arrangement</code>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={loadSources}
              disabled={sourcesLoading}
              title="Đọc lại giảng viên, std_list và course_list từ Supabase"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${sourcesLoading ? 'animate-spin' : ''}`} />
              <span>Làm mới nguồn</span>
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsSqlModalOpen(true)}
              title="Xem câu lệnh SQL tạo bảng public.class_arrangement"
            >
              <Code className="w-3.5 h-3.5" />
              <span>SQL bảng</span>
            </Button>

            {activeArrangement && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    persistArrangement(activeArrangement, 'Đã lưu bản nháp phương án')
                  }
                  disabled={saveState === 'saving'}
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Lưu nháp</span>
                </Button>

                <Button
                  variant={isConfirmed ? 'outline' : 'navy'}
                  size="sm"
                  onClick={handleToggleConfirmStatus}
                  disabled={saveState === 'saving'}
                >
                  {isConfirmed ? (
                    <>
                      <Unlock className="w-3.5 h-3.5" />
                      <span>Mở lại nháp</span>
                    </>
                  ) : (
                    <>
                      <Lock className="w-3.5 h-3.5" />
                      <span>Xác nhận phương án</span>
                    </>
                  )}
                </Button>
              </>
            )}
          </div>
        </div>

        {/* Term Selector & Arrangement Switcher */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 pt-2.5 border-t border-border-hairline text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <label className="font-semibold text-ink-secondary">Kỳ xếp lớp:</label>
            <select
              value={selectedTermOption.dateCode}
              onChange={(e) => setSelectedTermCode(e.target.value)}
              className="h-8 px-2.5 bg-surface border border-border-hairline rounded-[var(--radius-md)] font-mono font-semibold text-ink-primary"
            >
              {termOptions.map((t) => (
                <option key={t.dateCode} value={t.dateCode}>
                  {t.dateCode}
                  {t.dateCode === nextTermDefault.nextTermCode ? ' — Kỳ kế tiếp' : ''}
                </option>
              ))}
            </select>

            <div className="h-4 w-px bg-border-hairline hidden sm:block" />

            <label className="font-semibold text-ink-secondary">Phương án:</label>
            <select
              value={activeArrangement?.id || ''}
              onChange={(e) => {
                const found = arrangements.find((a) => a.id === e.target.value);
                if (found) {
                  skipNextAutoSaveRef.current = true;
                  setActiveArrangement(found);
                }
              }}
              className="h-8 px-2.5 bg-surface border border-border-hairline rounded-[var(--radius-md)] font-medium text-ink-primary max-w-[260px]"
            >
              {arrangements.map((arr) => (
                <option key={arr.id} value={arr.id}>
                  {arr.arrangement_name} ({arr.status === 'confirmed' ? 'Đã xác nhận' : 'Nháp'})
                </option>
              ))}
            </select>

            {isCreatingNew ? (
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={newArrangementName}
                  onChange={(e) => setNewArrangementName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleCreateNewArrangement();
                  }}
                  placeholder="Tên phương án mới..."
                  className="h-8 px-2.5 bg-surface border border-border-hairline rounded-[var(--radius-md)] text-xs w-44"
                />
                <Button
                  variant="primary"
                  size="sm"
                  onClick={handleCreateNewArrangement}
                  disabled={!newArrangementName.trim()}
                >
                  Tạo
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setIsCreatingNew(false);
                    setNewArrangementName('');
                  }}
                >
                  Hủy
                </Button>
              </div>
            ) : (
              <Button variant="outline" size="sm" onClick={() => setIsCreatingNew(true)}>
                <Plus className="w-3.5 h-3.5" />
                <span>Tạo phương án mới</span>
              </Button>
            )}

            {arrangements.length > 1 && activeArrangement && !isConfirmed && (
              <Button
                variant="ghost"
                size="sm"
                onClick={handleDeleteCurrentArrangement}
                title="Xóa phương án này"
              >
                <Trash2 className="w-3.5 h-3.5 text-status-failed" />
              </Button>
            )}
          </div>

          {/* 3-Step Switcher */}
          <div className="inline-flex items-center rounded-[var(--radius-md)] border border-border-hairline bg-surface-subtle p-0.5">
            {(
              [
                { step: 1 as WorkflowStep, label: '1. Môn mở & tách lớp' },
                { step: 2 as WorkflowStep, label: '2. Giảng viên & SV lớp' },
                { step: 3 as WorkflowStep, label: '3. Ma trận Phòng × Slot' },
              ] as const
            ).map((item) => {
              const isActive = activeStep === item.step;
              return (
                <button
                  key={item.step}
                  type="button"
                  onClick={() => setActiveStep(item.step)}
                  className={`px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-semibold transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-surface text-brand-red shadow-(--shadow-card)'
                      : 'text-ink-secondary hover:text-ink-primary'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Missing table SQL guide alert */}
      {tableMissing && (
        <div className="rounded-[var(--radius-md)] border border-status-warning-border bg-status-warning-bg px-4 py-3 text-xs text-ink-primary flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-status-warning shrink-0 mt-0.5" />
            <div>
              <strong className="text-status-warning">Bảng <code className="font-mono">public.class_arrangement</code> chưa được tạo trên Supabase.</strong>{' '}
              Các thay đổi hiện đang lưu tạm trên trình duyệt (localStorage). Hãy chạy script SQL để kích hoạt đồng bộ Supabase.
            </div>
          </div>
          <Button variant="outline" size="sm" onClick={() => setIsSqlModalOpen(true)} className="shrink-0">
            <Code className="w-3.5 h-3.5" />
            <span>Mở SQL tạo bảng</span>
          </Button>
        </div>
      )}

      {/* Mandatory Data Warning: std_list class names not matching course_list */}
      {sources && (sources.stdListMismatches.length > 0 || sources.stdListWarning) && (
        <div className="rounded-[var(--radius-md)] border border-status-warning-border bg-status-warning-bg px-4 py-3 text-xs text-ink-primary space-y-2">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-status-warning shrink-0 mt-0.5" />
              <div>
                <span className="font-bold text-status-warning">
                  Cảnh báo đối chiếu <code className="font-mono">std_list</code> vs <code className="font-mono">core_class_offerings</code>:
                </span>{' '}
                {sources.stdListWarning ? (
                  <span>{sources.stdListWarning}</span>
                ) : (
                  <span>
                    Phát hiện <strong className="font-mono tabular-nums">{sources.stdListMismatches.length}</strong> tên lớp trong <code className="font-mono">std_list</code> không khớp với <code className="font-mono">core_class_offerings.class_name</code>.
                  </span>
                )}
              </div>
            </div>

            {sources.stdListMismatches.length > 0 && (
              <button
                type="button"
                onClick={() => setShowMismatchDetails((v) => !v)}
                className="inline-flex items-center gap-1 text-status-warning font-semibold hover:underline shrink-0"
              >
                <span>{showMismatchDetails ? 'Thu gọn chi tiết' : 'Xem danh sách lớp lệch'}</span>
                {showMismatchDetails ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
            )}
          </div>

          {showMismatchDetails && sources.stdListMismatches.length > 0 && (
            <div className="max-h-48 overflow-y-auto bg-surface border border-status-warning-border rounded-[var(--radius-sm)]">
              <table className="w-full text-left border-collapse text-[11px]">
                <thead className="bg-surface-subtle text-ink-secondary font-semibold border-b border-border-hairline">
                  <tr>
                    <th className="py-1.5 px-2.5">Tên lớp trong std_list</th>
                    <th className="py-1.5 px-2.5">Kỳ ghi nhận</th>
                    <th className="py-1.5 px-2.5 text-right">Số SV</th>
                    <th className="py-1.5 px-2.5">Mã SV mẫu</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-hairline">
                  {sources.stdListMismatches.map((m) => (
                    <tr key={`${m.stdListClassName}_${m.semester || ''}_${m.year || ''}`}>
                      <td className="py-1.5 px-2.5 font-mono font-semibold text-status-failed">
                        {m.stdListClassName}
                      </td>
                      <td className="py-1.5 px-2.5 text-ink-secondary font-mono">
                        {(() => {
                          const semYear = [m.semester, m.year].filter(Boolean).join(' ');
                          const formattedSem = semYear ? formatTermMmmYy(semYear) : '';
                          return [formattedSem, m.half].filter(Boolean).join(' · ') || '—';
                        })()}
                      </td>
                      <td className="py-1.5 px-2.5 text-right font-mono tabular-nums">
                        {m.studentCount}
                      </td>
                      <td className="py-1.5 px-2.5 font-mono text-ink-muted">
                        {m.sampleStudents.join(', ') || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Active Workflow Step */}
      {activeArrangement && (
        <>
          {activeStep === 1 && (
            <OpenCoursesStep
              termCode={activeArrangement.term_code}
              termLabel={activeArrangement.term_label}
              openCourses={activeArrangement.open_courses}
              closedCourses={closedCourses}
              unitProgramMap={unitProgramMap}
              courseCatalog={effectiveCourseCatalog}
              isConfirmed={isConfirmed}
              onUpdateOpenCourses={handleUpdateOpenCourses}
              onSyncClassesAndNextStep={handleSyncAndNextStep}
            />
          )}

          {activeStep === 2 && (
            <ClassRosterLecturerPanel
              classes={activeArrangement.classes}
              placements={activeArrangement.placements}
              lecturers={sources?.lecturers || []}
              students={dataset.students}
              studentMap={dataset.studentMap}
              stdListBySubject={sources?.stdListBySubject || new Map()}
              lecturerRlsWarning={sources?.lecturerRlsWarning || null}
              isConfirmed={isConfirmed}
              onUpdateClasses={handleUpdateClasses}
              onGoToMatrix={() => setActiveStep(3)}
            />
          )}

          {activeStep === 3 && (
            <ArrangementMatrix
              arrangement={activeArrangement}
              isConfirmed={isConfirmed}
              onPlaceClass={handlePlaceClass}
              onRemovePlacement={handleRemovePlacement}
            />
          )}
        </>
      )}

      {/* SQL Schema Modal */}
      <ModalShell
        isOpen={isSqlModalOpen}
        onClose={() => setIsSqlModalOpen(false)}
        title="SQL tạo bảng public.class_arrangement"
        subtitle="Chạy script này trong Supabase SQL Editor (chỉ lưu phương án xếp lớp)"
        icon={<Layers className="w-4 h-4 text-brand-red" />}
        maxWidthClass="max-w-3xl"
        headerActions={
          <Button variant="outline" size="sm" onClick={copySql}>
            {copiedSql ? <Check className="w-3.5 h-3.5 text-status-completed" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedSql ? 'Đã sao chép' : 'Sao chép SQL'}</span>
          </Button>
        }
      >
        <pre className="p-4 rounded-[var(--radius-md)] bg-ink-primary text-surface text-[11px] font-mono overflow-x-auto leading-relaxed">
          {CLASS_ARRANGEMENT_SQL}
        </pre>
      </ModalShell>
    </div>
  );
};
