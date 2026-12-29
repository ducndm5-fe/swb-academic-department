import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  CheckCircle2,
  RotateCw,
  MinusCircle,
  AlertCircle,
  HelpCircle,
  Calendar,
  Layers,
  Sparkles,
  ArrowRight,
  Filter,
  Eye,
  Briefcase,
  X,
  Info,
  Zap,
  Clock,
  GripVertical,
  RotateCcw,
} from 'lucide-react';
import { checkCourseOfferingInTerm } from '../utils/courseOffering';
import {
  computePlacedCodes,
  computeElectiveAllocation,
  computeXmAllocation,
  computeCombinedOccupiedElectives,
  materializeAllocation,
  performDrop,
} from '../utils/electiveAllocation';
import {
  StudentTranscriptProfile,
  SheetMapping,
  IntakeBlock,
  TermSequence,
  CourseInfo,
  TranscriptEntry,
  CurrentTermInfo,
  ExemptionEntry,
  DatasetState,
} from '../types';
import { getMajorDisplayName, normalizeTermToIntakeCode, resolveDefaultIntakeCode } from '../utils/mappingRules';
import { formatSemester } from '../utils/formatSemester';
import { isOjtCourse, evaluateStudentOjtStatus } from '../utils/ojtRules';
import {
  getRuntimeMinorsCatalog,
  getMinorDefinition,
  evaluateMinorEligibility,
  MinorSlotAssignment,
  OverloadCandidate,
  RebalancedSlot,
} from '../utils/minorRules';
import {
  generatePathwayReport,
  calculateTermsDifference,
  termToOrder,
  orderToTerm,
  PathwayGridCell,
} from '../utils/pathwayReport';

interface PathwayMatrixProps {
  profile: StudentTranscriptProfile;
  sheetMapping: SheetMapping | null;
  sheetCode: string | null;
  selectedIntakeCode: string | null;
  courseCatalog: Map<string, CourseInfo>;
  onSelectCourse: (courseCode: string, slotSemester?: string, isElectiveSlot?: boolean) => void;
  onIntakeChange?: (newIntakeCode: string) => void;
  isOjtEnabled?: boolean;
  onToggleOjt?: (enabled?: boolean) => void;
  sequenceSheets?: Map<string, SheetMapping>;
  latestIntakeOrder?: number;
  currentTermInfo?: CurrentTermInfo;
  dataset?: Partial<DatasetState>;
  allTranscripts?: TranscriptEntry[];
  hideExemptions?: boolean;
  onToggleHideExemptions?: (enabled?: boolean) => void;
  allowDragDrop?: boolean;
  customTerms?: TermSequence[] | null;
  onCustomTermsChange?: (terms: TermSequence[] | null) => void;
}

/**
 * Derives effective terms based on OJT toggle:
 * When OJT is disabled: replace OJT course (25 cps) with 2 Elective slots (12.5 cps each)
 */
export function deriveEffectiveTerms(
  block: IntakeBlock | null,
  isOjtActive: boolean
): TermSequence[] {
  if (!block) return [];
  if (isOjtActive) return block.terms;

  let ojtReplaced = false;
  const newTerms = block.terms.map((term) => {
    const newCourses: string[] = [];
    term.courses.forEach((c) => {
      const clean = c.trim().toUpperCase();
      if (isOjtCourse(clean)) {
        newCourses.push('Elective', 'Elective');
        ojtReplaced = true;
      } else {
        newCourses.push(c);
      }
    });
    return {
      ...term,
      courses: newCourses,
    };
  });

  if (!ojtReplaced && newTerms.length > 0) {
    const targetTermIdx = newTerms.length >= 6 ? 5 : newTerms.length - 1;
    newTerms[targetTermIdx] = {
      ...newTerms[targetTermIdx],
      courses: [...newTerms[targetTermIdx].courses, 'Elective', 'Elective'],
    };
  }

  return newTerms;
}

export const PathwayMatrix: React.FC<PathwayMatrixProps> = ({
  profile,
  sheetMapping,
  sheetCode,
  selectedIntakeCode,
  courseCatalog,
  onSelectCourse,
  onIntakeChange,
  isOjtEnabled,
  onToggleOjt,
  sequenceSheets,
  latestIntakeOrder,
  currentTermInfo,
  dataset,
  allTranscripts,
  hideExemptions: propHideExemptions,
  onToggleHideExemptions,
  allowDragDrop = true,
  customTerms: propCustomTerms,
  onCustomTermsChange,
}) => {
  const [matrixViewMode, setMatrixViewMode] = useState<'intake-matrix' | 'actual-grid'>('intake-matrix');
  const [filterHighlight, setFilterHighlight] = useState<'all' | 'not-started' | 'studying' | 'completed'>('all');
  const [internalOjtOverrides, setInternalOjtOverrides] = useState<Record<string, boolean>>({});
  const [internalHideExemptions, setInternalHideExemptions] = useState<boolean>(false);

  // Drag and drop state for 9-semester matrix
  const [internalCustomTerms, setInternalCustomTerms] = useState<TermSequence[] | null>(
    propCustomTerms ?? null
  );
  const customTerms = propCustomTerms !== undefined ? propCustomTerms : internalCustomTerms;
  const updateCustomTerms = (next: TermSequence[] | null) => {
    if (propCustomTerms === undefined) {
      setInternalCustomTerms(next);
    }
    onCustomTermsChange?.(next);
  };

  const [draggedCourse, setDraggedCourse] = useState<{
    courseCode: string;
    sourceTermIdx: number;
    sourceCourseIdx: number;
    isElective: boolean;
  } | null>(null);
  const [dragOverTermIdx, setDragOverTermIdx] = useState<number | null>(null);
  const [dropAlert, setDropAlert] = useState<{
    isOpen: boolean;
    courseCode: string;
    courseName: string;
    termName: string;
    termIndex: number;
    offeredTerms: string[];
    reason?: string;
  } | null>(null);
  const [dropSuccessMsg, setDropSuccessMsg] = useState<string | null>(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState<boolean>(false);

  useEffect(() => {
    if (!dropSuccessMsg) return;
    const timer = setTimeout(() => {
      setDropSuccessMsg(null);
    }, 3500);
    return () => clearTimeout(timer);
  }, [dropSuccessMsg]);

  const hideExemptions =
    propHideExemptions !== undefined ? propHideExemptions : internalHideExemptions;

  const handleToggleHideExemptions = (val?: boolean) => {
    const nextVal = val !== undefined ? val : !hideExemptions;
    if (onToggleHideExemptions) {
      onToggleHideExemptions(nextVal);
    } else {
      setInternalHideExemptions(nextVal);
    }
  };

  // Minor selection & alert states
  const [selectedMinor, setSelectedMinor] = useState<string>('NONE');
  const [acceptedOverloads, setAcceptedOverloads] = useState<Map<string, number>>(new Map());
  const [minorAlert, setMinorAlert] = useState<{
    isOpen: boolean;
    minorCode: string;
    minorName: string;
    reason: string;
    details: string[];
    overloadCandidates?: OverloadCandidate[];
  } | null>(null);
  const [minorSuccessMsg, setMinorSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!dropAlert?.isOpen && !minorAlert?.isOpen && !confirmResetOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (dropAlert?.isOpen) setDropAlert(null);
        if (minorAlert?.isOpen) setMinorAlert(null);
        if (confirmResetOpen) setConfirmResetOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [dropAlert?.isOpen, minorAlert?.isOpen, confirmResetOpen]);

  const studentCode = profile.student.student_code.toUpperCase();
  const isOjtActive =
    isOjtEnabled !== undefined
      ? isOjtEnabled
      : internalOjtOverrides[studentCode] !== undefined
      ? internalOjtOverrides[studentCode]
      : true;

  // Reset minor, overloads, and customTerms when student, intake, major, OJT, or exemptions change
  const resetSignature = useMemo(() => {
    const xmCount = profile.xmExemptions?.length || 0;
    const realExKeys = Array.from(profile.realExemptions?.keys() || []).sort().join(',');
    return `${studentCode}::${selectedIntakeCode || ''}::${sheetCode || ''}::${sheetMapping?.sheetCode || ''}::${isOjtActive ? '1' : '0'}::${xmCount}::${realExKeys}`;
  }, [studentCode, selectedIntakeCode, sheetCode, sheetMapping, isOjtActive, profile.xmExemptions, profile.realExemptions]);

  const prevResetSignatureRef = useRef<string>(resetSignature);
  useEffect(() => {
    if (prevResetSignatureRef.current !== resetSignature) {
      prevResetSignatureRef.current = resetSignature;
      if (propCustomTerms === undefined) {
        setInternalCustomTerms(null);
      }
      setDraggedCourse(null);
      setDragOverTermIdx(null);
      setDropAlert(null);
    }
  }, [resetSignature]);

  useEffect(() => {
    setSelectedMinor('NONE');
    setAcceptedOverloads(new Map());
    setMinorAlert(null);
    setMinorSuccessMsg(null);
  }, [profile.student.student_code]);

  // Comprehensive dataset context for single student actual & projected pathway
  const effectiveDataset = useMemo<Partial<DatasetState>>(() => {
    const stdCode = (profile.student.student_code || '').trim().toUpperCase();
    const loginKey = (profile.student.student_login || '').trim().toLowerCase();

    // Ensure student's transcripts are present in transcriptsByStudent
    const tMap = new Map<string, TranscriptEntry[]>(dataset?.transcriptsByStudent || []);
    if (profile.transcripts && profile.transcripts.length > 0) {
      tMap.set(stdCode, profile.transcripts);
      if (loginKey) tMap.set(loginKey, profile.transcripts);
    }

    // Ensure student's exemptions are present in exemptionsByStudent
    const eMap = new Map<string, ExemptionEntry[]>(dataset?.exemptionsByStudent || []);
    if (profile.exemptions && profile.exemptions.length > 0) {
      eMap.set(stdCode, profile.exemptions);
      if (loginKey) eMap.set(loginKey, profile.exemptions);
    }

    return {
      ...(dataset || {}),
      allTranscripts: dataset?.allTranscripts || allTranscripts || profile.transcripts,
      transcripts: profile.transcripts,
      transcriptsByStudent: tMap,
      exemptionsByStudent: eMap,
      sequenceSheets: sequenceSheets || dataset?.sequenceSheets,
      courseCatalog: courseCatalog || dataset?.courseCatalog,
      exemptions: dataset?.exemptions || profile.exemptions || [],
      currentTermInfo: currentTermInfo || dataset?.currentTermInfo,
      students: dataset?.students && dataset.students.length > 0 ? dataset.students : [profile.student],
    };
  }, [allTranscripts, dataset, profile, sequenceSheets, courseCatalog, currentTermInfo]);

  const effectiveStudent = useMemo(() => {
    if (!profile?.student) return null;
    if (!selectedIntakeCode) return profile.student;
    return {
      ...profile.student,
      intake_course: selectedIntakeCode,
    };
  }, [profile?.student, selectedIntakeCode]);

  // Single-student pathway report containing actual transcripts & adaptively projected terms
  // Pass undefined for overrideCurrentTerm so it derives the active transcript term (e.g. Sep-26)
  // consistently with StudentListView, instead of forcing the class-planning term selector (e.g. Jan-27).
  const singleStudentReport = useMemo(() => {
    if (!effectiveStudent) return null;
    const stdCode = (effectiveStudent.student_code || '').trim().toUpperCase();
    const ojtOverride = { [stdCode]: isOjtActive };
    return generatePathwayReport(
      [effectiveStudent],
      effectiveDataset,
      undefined,
      ojtOverride
    );
  }, [effectiveStudent, effectiveDataset, isOjtActive]);

  // Derived continuous terms and grid data for the actual & projected pathway grid
  const actualGridData = useMemo(() => {
    if (!singleStudentReport || singleStudentReport.gridRows.length === 0) return null;
    const gridRow = singleStudentReport.gridRows[0];
    const summary = gridRow.summary;

    const intakeStr = summary.intake;
    let startOrder = termToOrder(intakeStr);

    let maxOrder = startOrder;
    if (summary.planDone) maxOrder = Math.max(maxOrder, termToOrder(summary.planDone));
    if (summary.projectedGrad) maxOrder = Math.max(maxOrder, termToOrder(summary.projectedGrad));
    if (singleStudentReport.currentTerm) maxOrder = Math.max(maxOrder, termToOrder(singleStudentReport.currentTerm));

    // Also check any terms in gridRow.termsMap
    gridRow.termsMap.forEach((_, t) => {
      if (t !== 'Không có lịch') {
        const o = termToOrder(t);
        if (o > 0) {
          if (startOrder <= 0 || o < startOrder) startOrder = o;
          maxOrder = Math.max(maxOrder, o);
        }
      }
    });

    // Ensure at least 9 terms are displayed from intake
    if (startOrder > 0) {
      maxOrder = Math.max(maxOrder, startOrder + 8);
    }

    const continuousTerms: string[] = [];
    if (startOrder > 0 && maxOrder >= startOrder) {
      for (let ord = startOrder; ord <= maxOrder; ord++) {
        continuousTerms.push(orderToTerm(ord));
      }
    } else {
      continuousTerms.push(...singleStudentReport.gridTerms.filter((t) => t !== 'Không có lịch'));
    }

    const unassignedCells = gridRow.termsMap.get('Không có lịch') || [];

    return {
      gridRow,
      summary,
      continuousTerms,
      unassignedCells,
    };
  }, [singleStudentReport]);

  // Available intake blocks in this sheet
  const availableIntakes = useMemo(() => {
    if (!sheetMapping) return [];
    return Object.keys(sheetMapping.intakes);
  }, [sheetMapping]);

  // Current intake block being viewed
  const currentBlock: IntakeBlock | null = useMemo(() => {
    if (!sheetMapping || availableIntakes.length === 0) return null;
    if (selectedIntakeCode) {
      if (sheetMapping.intakes[selectedIntakeCode]) {
        return sheetMapping.intakes[selectedIntakeCode];
      }
      const normSelected = normalizeTermToIntakeCode(selectedIntakeCode);
      if (normSelected && sheetMapping.intakes[normSelected]) {
        return sheetMapping.intakes[normSelected];
      }
      const matchedKey = availableIntakes.find(
        (k) =>
          k.trim().toLowerCase() === selectedIntakeCode.trim().toLowerCase() ||
          (normSelected && (normalizeTermToIntakeCode(k) || '').toLowerCase() === normSelected.toLowerCase())
      );
      if (matchedKey) return sheetMapping.intakes[matchedKey];
    }
    // Fallback: resolve matching default intake from student's intake_course according to rule
    const resolvedDefault = resolveDefaultIntakeCode(profile.student, sheetMapping);
    if (resolvedDefault && sheetMapping.intakes[resolvedDefault]) {
      return sheetMapping.intakes[resolvedDefault];
    }
    return sheetMapping.intakes[availableIntakes[0]];
  }, [sheetMapping, selectedIntakeCode, availableIntakes, profile.student]);

  // Identify fixed core/major course codes in this block to avoid placing them in elective slots
  const fixedCoursesInBlock = useMemo(() => {
    const set = new Set<string>();
    if (!currentBlock) return set;
    currentBlock.terms.forEach((term) => {
      term.courses.forEach((c) => {
        const clean = c.trim().toUpperCase();
        if (clean.toLowerCase() !== 'elective') {
          // If OJT is disabled, OJT course is not treated as a mandatory fixed course
          if (!isOjtActive && isOjtCourse(clean)) {
            return;
          }
          set.add(clean);
        }
      });
    });
    return set;
  }, [currentBlock, isOjtActive]);

  // Derive effective terms based on OJT toggle
  const effectiveTerms = useMemo(() => {
    return deriveEffectiveTerms(currentBlock, isOjtActive);
  }, [currentBlock, isOjtActive]);

  // Active terms reflecting user drag & drop adjustments if customized
  const activeTerms = useMemo(() => {
    return customTerms || effectiveTerms;
  }, [customTerms, effectiveTerms]);

  // Dynamic total courses count in pathway based on OJT toggle:
  const totalPathwayCourses = useMemo(() => {
    if (!activeTerms || activeTerms.length === 0) {
      return isOjtActive ? 23 : 24;
    }
    const count = activeTerms.reduce((acc, term) => acc + term.courses.length, 0);
    return count > 0 ? count : (isOjtActive ? 23 : 24);
  }, [activeTerms, isOjtActive]);

  // Handler for Drag and Drop across terms with allocation materialization, offering, and duplicate verification
  const handleDrop = (targetTermIdx: number, targetCourseIdx?: number) => {
    if (!draggedCourse) {
      setDropAlert({
        isOpen: true,
        courseCode: 'ELECTIVE',
        courseName: 'Thao tác kéo-thả',
        termName: activeTerms[targetTermIdx]?.termName || '',
        termIndex: activeTerms[targetTermIdx]?.termIndex || targetTermIdx + 1,
        offeredTerms: [],
        reason: 'Không tìm thấy môn học đang được kéo. Vui lòng thử kéo lại thẻ môn học.',
      });
      setDragOverTermIdx(null);
      return;
    }

    const minorMapForMaterialize = isMinorFullyCommitted ? minorAssignedSlots : undefined;
    const baseTerms =
      customTerms !== null
        ? customTerms
        : materializeAllocation(activeTerms, electiveAllocation, xmAllocation, minorMapForMaterialize);

    const result = performDrop({
      activeTerms: baseTerms,
      draggedCourse,
      targetTermIdx,
      targetCourseIdx,
      electiveAllocation,
      xmAllocation,
      minorAssignments: minorMapForMaterialize,
      sequenceSheets,
      sheetMapping,
      openCourses: dataset?.openCourses,
      courseCatalog,
    });

    if (!result.success) {
      setDropAlert({
        isOpen: true,
        ...(result.alert || {
          courseCode: draggedCourse.courseCode || 'ELECTIVE',
          courseName: draggedCourse.courseCode || 'Elective',
          termName: activeTerms[targetTermIdx]?.termName || '',
          termIndex: activeTerms[targetTermIdx]?.termIndex || targetTermIdx + 1,
          offeredTerms: [],
          reason: 'Không thể thực hiện thao tác kéo-thả tại vị trí này.',
        }),
      });
      setDraggedCourse(null);
      setDragOverTermIdx(null);
      return;
    }

    if (result.newTerms) {
      updateCustomTerms(result.newTerms);
    }

    if (result.successMsg) {
      setDropSuccessMsg(result.successMsg);
    }

    setDraggedCourse(null);
    setDragOverTermIdx(null);
  };

  // Comprehensive OJT evaluation for this student
  const ojtStatus = useMemo(() => {
    return evaluateStudentOjtStatus(profile, sheetCode, fixedCoursesInBlock);
  }, [profile, sheetCode, fixedCoursesInBlock]);

  // Total exemptions count for this student (real course exemptions + XM elective exemptions)
  const totalExemptionsCount = useMemo(() => {
    const seen = new Set<string>();
    if (profile.realExemptions) {
      profile.realExemptions.forEach((_, code) => seen.add(code.toUpperCase()));
    }
    profile.transcripts.forEach((t) => {
      const s = (t.status || '').trim().toLowerCase();
      if (s === 'exemption' || s === 'exempt') {
        seen.add(t.unit_code.toUpperCase());
      }
    });
    return seen.size + (profile.xmExemptions?.length || 0);
  }, [profile.realExemptions, profile.xmExemptions, profile.transcripts]);

  // Set of course codes already placed explicitly in active terms (not 'Elective')
  const placedCodes = useMemo(() => {
    return computePlacedCodes(activeTerms);
  }, [activeTerms]);

  // Map elective slots to student's taken electives using pure function
  const electiveAllocation = useMemo(() => {
    return computeElectiveAllocation(activeTerms, currentBlock, profile, isOjtActive);
  }, [activeTerms, currentBlock, profile, isOjtActive]);

  // Map remaining free elective slots to student's XM exemptions using pure function
  const xmAllocation = useMemo(() => {
    return computeXmAllocation(activeTerms, currentBlock, profile, electiveAllocation);
  }, [activeTerms, currentBlock, profile, electiveAllocation]);

  // Combined occupied elective slots for Minor evaluation (so Minor doesn't overwrite XM exemptions)
  const combinedOccupiedElectives = useMemo(() => {
    return computeCombinedOccupiedElectives(electiveAllocation, xmAllocation);
  }, [electiveAllocation, xmAllocation]);

  const currentRefTermStr = currentTermInfo ? currentTermInfo.seasonYear : 'Fall2026';

  const availableMinors = useMemo(() => {
    return dataset?.minorsCatalog && dataset.minorsCatalog.length > 0
      ? dataset.minorsCatalog
      : getRuntimeMinorsCatalog();
  }, [dataset?.minorsCatalog]);

  // Minor evaluation & assignment to free elective slots + overloads
  const minorEvaluation = useMemo(() => {
    if (selectedMinor === 'NONE') return null;
    return evaluateMinorEligibility(
      profile.student,
      profile,
      selectedMinor,
      activeTerms,
      combinedOccupiedElectives,
      courseCatalog,
      sequenceSheets || new Map(),
      latestIntakeOrder || 24321,
      currentRefTermStr,
      acceptedOverloads,
      availableMinors
    );
  }, [
    selectedMinor,
    profile,
    activeTerms,
    combinedOccupiedElectives,
    courseCatalog,
    sequenceSheets,
    latestIntakeOrder,
    currentRefTermStr,
    acceptedOverloads,
    availableMinors,
  ]);

  // ALL-OR-NOTHING PRINCIPLE:
  // Under no circumstances do we render a partial minor set on the matrix.
  // The matrix will ONLY render minor courses, overload cards, and rebalanced slots
  // if minorEvaluation is fully successful (all remaining courses have confirmed places).
  const isMinorFullyCommitted = Boolean(minorEvaluation && minorEvaluation.success);

  const minorAssignedSlots = useMemo(() => {
    if (!isMinorFullyCommitted || !minorEvaluation) return new Map<string, MinorSlotAssignment>();
    return minorEvaluation.assignedSlots;
  }, [isMinorFullyCommitted, minorEvaluation]);

  const minorOverloadSlots = useMemo(() => {
    if (!isMinorFullyCommitted || !minorEvaluation) return new Map<string, MinorSlotAssignment>();
    return minorEvaluation.overloadAssignedSlots;
  }, [isMinorFullyCommitted, minorEvaluation]);

  const rebalancedSlotKeys = useMemo(() => {
    if (!isMinorFullyCommitted || !minorEvaluation) return new Set<string>();
    return new Set(minorEvaluation.rebalancedSlots.map((r) => r.slotKey));
  }, [isMinorFullyCommitted, minorEvaluation]);

  const overloadsByTerm = useMemo(() => {
    const map = new Map<number, MinorSlotAssignment[]>();
    if (isMinorFullyCommitted && minorEvaluation) {
      for (const assignment of minorEvaluation.overloadAssignedSlots.values()) {
        if (!map.has(assignment.termIndex)) {
          map.set(assignment.termIndex, []);
        }
        map.get(assignment.termIndex)!.push(assignment);
      }
    }
    return map;
  }, [isMinorFullyCommitted, minorEvaluation]);

  // Handler for Minor selection from dropdown
  const handleSelectMinor = (newMinorCode: string) => {
    if (newMinorCode === 'NONE') {
      setSelectedMinor('NONE');
      setAcceptedOverloads(new Map());
      setMinorAlert(null);
      setMinorSuccessMsg(null);
      return;
    }

    setSelectedMinor(newMinorCode);
    setAcceptedOverloads(new Map());

    const evalResult = evaluateMinorEligibility(
      profile.student,
      profile,
      newMinorCode,
      activeTerms,
      combinedOccupiedElectives,
      courseCatalog,
      sequenceSheets || new Map(),
      latestIntakeOrder || 24321,
      currentRefTermStr,
      undefined,
      availableMinors
    );

    if (evalResult.success) {
      setMinorAlert(null);
      if (evalResult.allAlreadyCompletedOrStudying) {
        setMinorSuccessMsg(
          `Sinh viên đã hoàn thành hoặc đang học toàn bộ các môn trong minor ${evalResult.minorName}.`
        );
      } else {
        const assignedTerms = Array.from(
          new Set(Array.from(evalResult.assignedSlots.values()).map((s) => s.termName))
        );
        setMinorSuccessMsg(
          `Đã áp dụng thành công trọn bộ ${evalResult.assignedSlots.size} môn của minor ${evalResult.minorName} vào các kỳ: ${assignedTerms.join(', ')}.`
        );
      }
    } else {
      // All-or-nothing: Never show success message for incomplete assignments
      setMinorSuccessMsg(null);

      setMinorAlert({
        isOpen: true,
        minorCode: newMinorCode,
        minorName: evalResult.minorName,
        reason: evalResult.reason || `Chưa thể xếp đủ các môn cho minor ${newMinorCode}`,
        details: evalResult.details,
        overloadCandidates: evalResult.overloadCandidates,
      });
    }
  };

  const handleAcceptOverload = (courseCode: string, termIndex: number) => {
    setAcceptedOverloads((prev) => {
      const next = new Map(prev);
      next.set(courseCode, termIndex);
      return next;
    });

    setMinorAlert((prev) => {
      if (!prev) return null;
      const remainingCandidates = (prev.overloadCandidates || []).filter(
        (c) => c.courseCode !== courseCode
      );
      if (remainingCandidates.length === 0) {
        return null;
      }
      return {
        ...prev,
        overloadCandidates: remainingCandidates,
      };
    });
  };

  const handleAcceptAllOverloads = (candidates: OverloadCandidate[]) => {
    setAcceptedOverloads((prev) => {
      const next = new Map(prev);
      candidates.forEach((c) => next.set(c.courseCode, c.termIndex));
      return next;
    });
    setMinorAlert(null);
  };

  // Handler for OJT Toggle
  const handleToggleOjt = () => {
    const nextOjtActive = !isOjtActive;
    if (onToggleOjt) {
      onToggleOjt(nextOjtActive);
    } else {
      setInternalOjtOverrides((prev) => ({
        ...prev,
        [studentCode]: nextOjtActive,
      }));
    }
  };

  if (!sheetMapping || !currentBlock) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center">
        <AlertCircle className="w-8 h-8 text-amber-500 mx-auto mb-2" />
        <h3 className="text-base font-semibold text-slate-900">
          Chưa xác định được lộ trình khung ngành
        </h3>
        <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
          Sinh viên chưa được phân ngành hoặc ngành học không khớp với 7 sheet lộ trình có sẵn (CS-AI, CS-SD, MCMN-PR, MCMN-SM, BUS-BA, BUS-IB, BUS-MKT). Bạn vẫn có thể xem bảng điểm đầy đủ ở tab &ldquo;Bảng điểm sinh viên&rdquo;.
        </p>
      </div>
    );
  }

  // Helper to determine status of a course card in the matrix
  const getCourseStatus = (code: string, slotKey?: string) => {
    const isElective = code.toLowerCase() === 'elective';

    // 1. If slot is allocated to a taken elective from transcript
    if (isElective && slotKey && electiveAllocation.has(slotKey)) {
      const allocated = electiveAllocation.get(slotKey)!;
      const cleanAllocCode = allocated.unit_code.toUpperCase();
      const sLower = (allocated.status || '').trim().toLowerCase();

      const isCompleted =
        profile.completedUnits.has(cleanAllocCode) ||
        sLower === 'pass' ||
        sLower === 'transfer' ||
        sLower === 'passed' ||
        sLower === 'exempt' ||
        sLower === 'exemption';
      const isStudying =
        profile.studyingUnits.has(cleanAllocCode) ||
        sLower === 'studying' ||
        sLower === 'enrolled';
      const hasFailed =
        (profile.failedUnits.has(cleanAllocCode) || sLower === 'fail' || sLower === 'failed') && !isCompleted;

      let status = 'Not started';
      if (isCompleted) status = 'Completed';
      else if (isStudying) status = 'Studying';
      else if (hasFailed) status = 'Failed';

      const allocAttempts = profile.unitHistoryMap.get(cleanAllocCode);
      const effectiveMark =
        allocated.mark && allocated.mark !== '--'
          ? allocated.mark
          : allocAttempts?.[allocAttempts.length - 1]?.mark;

      const realExempt = profile.realExemptions?.get(cleanAllocCode);
      const isExempt = sLower === 'exempt' || sLower === 'exemption' || Boolean(realExempt);

      return {
        displayCode: allocated.unit_code,
        displayName:
          allocated.unit_name ||
          courseCatalog.get(cleanAllocCode)?.name ||
          'Môn tự chọn (Elective)',
        status, // 'Completed' | 'Studying' | 'Failed' | 'Not started'
        rawStatus: isExempt ? 'Exemption' : allocated.status,
        isElective: true,
        isMinor: false,
        isExemption: isExempt,
        isXM: false,
        exemptionData: realExempt,
        minorCode: undefined,
        actualCode: allocated.unit_code,
        mark: effectiveMark,
        subjectType: 'Elective' as const,
      };
    }

    // 1b. If slot is allocated to an XM exemption
    if (isElective && slotKey && xmAllocation.has(slotKey)) {
      const xm = xmAllocation.get(slotKey)!;
      return {
        displayCode: xm.subject_code,
        displayName: xm.subject_name || 'Miễn môn tự chọn (Elective)',
        status: 'Completed',
        rawStatus: 'Exemption',
        isElective: true,
        isMinor: false,
        isExemption: true,
        isXM: true,
        exemptionData: xm,
        minorCode: undefined,
        actualCode: xm.subject_code,
        mark: undefined,
        cps: xm.number_credit || 12.5,
        subjectType: 'Elective' as const,
      };
    }

    // 2. If slot is assigned to a Minor course (either before or after materialization)
    if (slotKey && minorAssignedSlots.has(slotKey)) {
      const assigned = minorAssignedSlots.get(slotKey)!;
      const cleanMinorCode = assigned.courseCode.toUpperCase();
      const catalogCourse = courseCatalog.get(cleanMinorCode);

      return {
        displayCode: cleanMinorCode,
        displayName:
          catalogCourse?.name ||
          assigned.courseName ||
          cleanMinorCode,
        status: 'Not started',
        rawStatus: 'Minor',
        isElective: true,
        isMinor: true,
        isPlannedPrereqPending: assigned.isPlannedPrereqPending,
        minorCode: assigned.minorCode,
        actualCode: cleanMinorCode,
        mark: undefined,
        cps: assigned.cps,
        subjectType: 'Elective' as const,
      };
    }

    // 3. Regular unassigned elective slot
    if (isElective) {
      return {
        displayCode: 'Elective',
        displayName: 'Môn tự chọn (Elective)',
        status: 'Not started',
        isElective: true,
        isMinor: false,
        minorCode: undefined,
        actualCode: null,
        subjectType: 'Elective' as const,
      };
    }

    const cleanCode = code.trim().toUpperCase();

    // 3b. Materialized XM exemption slot (e.g. 'XM001')
    const xmMatch = cleanCode.startsWith('XM')
      ? profile.xmExemptions?.find((x) => x.subject_code.trim().toUpperCase() === cleanCode)
      : undefined;
    if (xmMatch || cleanCode.startsWith('XM')) {
      return {
        displayCode: xmMatch?.subject_code || cleanCode,
        displayName: xmMatch?.subject_name || 'Miễn môn tự chọn (Elective)',
        status: 'Completed',
        rawStatus: 'Exemption',
        isElective: true,
        isMinor: false,
        isExemption: true,
        isXM: true,
        exemptionData: xmMatch,
        minorCode: undefined,
        actualCode: xmMatch?.subject_code || cleanCode,
        mark: undefined,
        cps: xmMatch?.number_credit || 12.5,
        subjectType: 'Elective' as const,
      };
    }

    const isOjt = isOjtCourse(cleanCode);
    const isCompleted = profile.completedUnits.has(cleanCode);
    const isStudying = profile.studyingUnits.has(cleanCode);
    const hasFailed = profile.failedUnits.has(cleanCode) && !isCompleted;
    const realExempt = profile.realExemptions?.get(cleanCode);
    const transcriptEntries = profile.unitHistoryMap.get(cleanCode);
    const latestAttempt = transcriptEntries?.[transcriptEntries.length - 1];
    const sClean = (latestAttempt?.status || '').trim().toLowerCase();
    const isExemptFromTranscript = sClean === 'exemption' || sClean === 'exempt';
    const isExemption = Boolean(realExempt) || isExemptFromTranscript;
    const catalogCourse = courseCatalog.get(cleanCode);
    const electiveTakenEntry = (profile.electiveUnitsTaken || []).find(
      (e) => e.unit_code.trim().toUpperCase() === cleanCode
    );
    const isMaterializedElective = !isOjt && !fixedCoursesInBlock.has(cleanCode);

    let status = 'Not started';
    if (isCompleted) status = 'Completed';
    else if (isStudying) status = 'Studying';
    else if (hasFailed) status = 'Failed';

    let subjectType: 'Core' | 'Major' | 'OJT' | 'Elective' = 'Major';
    if (isOjt) {
      subjectType = 'OJT';
    } else if (isMaterializedElective) {
      subjectType = 'Elective';
    } else if (catalogCourse?.type?.toLowerCase().includes('core')) {
      subjectType = 'Core';
    } else {
      subjectType = 'Major';
    }

    return {
      displayCode: cleanCode,
      displayName:
        realExempt?.subject_name ||
        electiveTakenEntry?.unit_name ||
        catalogCourse?.name ||
        latestAttempt?.unit_name ||
        (isOjt ? 'Thực tập doanh nghiệp (OJT)' : isMaterializedElective ? 'Môn tự chọn (Elective)' : 'Đang cập nhật tên môn'),
      status,
      rawStatus: isExemption ? 'Exemption' : (latestAttempt?.status || 'Not started'),
      isElective: isMaterializedElective,
      isMinor: false,
      isOjt,
      isExemption,
      isXM: false,
      exemptionData: realExempt,
      actualCode: cleanCode,
      mark: latestAttempt?.mark || electiveTakenEntry?.mark,
      subjectType,
    };
  };

  return (
    <div className="bg-surface rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card) overflow-hidden">
      {/* Header bar of Matrix: Sheet title, Intake selector, Filter buttons */}
      <div className="p-4 sm:p-5 border-b border-border-hairline bg-surface-subtle/50 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-bold text-ink-primary tracking-tight">
              9 semesters pathway matrix
            </h2>
            <span className="font-mono text-xs font-semibold px-2 py-0.5 bg-brand-red-light text-brand-red rounded-[var(--radius-sm)] border border-brand-red/20">
              {sheetMapping.sheetCode}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-ink-secondary mt-1.5">
            <span>
              {getMajorDisplayName(sheetMapping.sheetCode)} · Lộ trình:{' '}
              <strong className="text-ink-primary font-mono tabular-nums">{totalPathwayCourses} môn</strong>
            </span>
            <span aria-hidden="true" className="text-ink-muted">·</span>
            <span className="text-status-completed font-medium">
              Đã hoàn thành:{' '}
              <strong className="font-mono tabular-nums font-bold">{profile.completedCount} môn</strong>{' '}
              <span className="text-[11px] text-ink-muted">(chỉ Core/Major/Elective)</span>
            </span>
            <span aria-hidden="true" className="text-ink-muted">·</span>
            <span className="text-status-studying font-medium">
              Đang học kỳ này:{' '}
              <strong className="font-mono tabular-nums font-bold">
                {profile.studyingCount} môn (Studying) + {profile.studyingGcCount} môn GC/VOV
              </strong>
            </span>
            <span aria-hidden="true" className="text-ink-muted">·</span>
            <span className="text-status-elective font-medium">
              CPS tích lũy:{' '}
              <strong className="font-mono tabular-nums font-bold">
                {profile.totalEarnedCPS.toFixed(1)} / 300 CPS chuẩn
                {profile.totalStudyingCPS > 0 ? ` + ${profile.totalStudyingCPS.toFixed(1)} CPS studying` : ''}
              </strong>
            </span>
          </div>
        </div>

        {/* Right side controls: Intake block selector & Highlight filter */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Intake Block Selector */}
          <div className="flex items-center gap-1.5 bg-surface px-2.5 py-1.5 rounded-[var(--radius-md)] border border-border-hairline text-xs">
            <Calendar className="w-3.5 h-3.5 text-ink-muted" />
            <label htmlFor="intake-block-select" className="text-ink-secondary font-medium">
              Khung Intake:
            </label>
            <select
              id="intake-block-select"
              value={currentBlock.intakeCode}
              onChange={(e) => onIntakeChange?.(e.target.value)}
              className="font-mono font-semibold text-ink-primary bg-transparent border-0 focus:ring-0 focus:outline-none cursor-pointer pr-3"
            >
              {availableIntakes.map((intake) => (
                <option key={intake} value={intake}>
                  Intake {formatSemester(intake)}
                </option>
              ))}
            </select>
          </div>

          {/* Reset custom drag-and-drop pathway button with inline confirmation */}
          {customTerms !== null && (
            confirmResetOpen ? (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[var(--radius-md)] bg-status-failed-bg border border-status-failed-border text-xs animate-fadeIn">
                <span className="text-status-failed font-semibold">Khôi phục gốc?</span>
                <button
                  type="button"
                  onClick={() => {
                    updateCustomTerms(null);
                    setConfirmResetOpen(false);
                    setDropSuccessMsg('Đã khôi phục lộ trình 9 kỳ gốc');
                  }}
                  className="px-2 py-0.5 rounded-[var(--radius-sm)] bg-brand-red text-white font-semibold hover:bg-brand-red-hover transition-colors"
                >
                  Xác nhận
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmResetOpen(false)}
                  className="px-2 py-0.5 rounded-[var(--radius-sm)] bg-surface text-ink-secondary border border-border-hairline hover:text-ink-primary transition-colors"
                >
                  Hủy
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmResetOpen(true)}
                className="px-3 py-1.5 rounded-[var(--radius-md)] text-xs font-semibold bg-status-failed-bg hover:bg-rose-100 text-status-failed border border-status-failed-border transition-colors cursor-pointer flex items-center gap-1.5"
                title="Khôi phục lại lộ trình 9 kỳ chuẩn ban đầu (sẽ xóa các thao tác kéo-thả hiện tại)"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Khôi phục lộ trình gốc</span>
              </button>
            )
          )}

          {/* Toggle Hide/Show Exemptions */}
          <button
            type="button"
            onClick={() => handleToggleHideExemptions(!hideExemptions)}
            className={`px-3 py-1.5 rounded-[var(--radius-md)] text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 border ${
              hideExemptions
                ? 'bg-status-exempt text-white border-status-exempt hover:bg-teal-800'
                : 'bg-surface text-status-exempt border-status-exempt-border hover:bg-status-exempt-bg'
            }`}
            title={
              hideExemptions
                ? 'Nhấn để hiện lại các môn được miễn giảm'
                : 'Nhấn để ẩn toàn bộ môn miễn giảm khỏi ma trận 9 kỳ, chỉ xem môn cần học'
            }
          >
            <span>{hideExemptions ? 'Show Exemptions (Hiện miễn giảm)' : 'Hide Exemptions (Ẩn miễn giảm)'}</span>
            {totalExemptionsCount > 0 && (
              <span
                className={`px-1.5 py-0.5 rounded-[var(--radius-sm)] text-[11px] font-mono tabular-nums font-bold leading-none ${
                  hideExemptions ? 'bg-teal-900 text-teal-50' : 'bg-status-exempt-bg text-status-exempt'
                }`}
              >
                {hideExemptions ? `-${totalExemptionsCount}` : `${totalExemptionsCount}`}
              </span>
            )}
          </button>

          {/* Controls: Filter Highlight + OJT Toggle */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Highlight filter buttons */}
            <div className="flex items-center gap-1 p-1 bg-surface-subtle border border-border-hairline rounded-[var(--radius-md)] text-xs">
              <button
                type="button"
                onClick={() => setFilterHighlight('all')}
                className={`px-2.5 py-1 rounded-[var(--radius-sm)] transition-colors whitespace-nowrap cursor-pointer ${
                  filterHighlight === 'all'
                    ? 'bg-surface text-ink-primary font-semibold shadow-(--shadow-card)'
                    : 'text-ink-secondary hover:text-ink-primary'
                }`}
              >
                Tất cả
              </button>
              <button
                type="button"
                onClick={() => setFilterHighlight('not-started')}
                className={`px-2.5 py-1 rounded-[var(--radius-sm)] transition-colors whitespace-nowrap cursor-pointer ${
                  filterHighlight === 'not-started'
                    ? 'bg-surface text-ink-primary font-semibold shadow-(--shadow-card)'
                    : 'text-ink-secondary hover:text-ink-primary'
                }`}
              >
                Chưa học
              </button>
              <button
                type="button"
                onClick={() => setFilterHighlight('studying')}
                className={`px-2.5 py-1 rounded-[var(--radius-sm)] transition-colors whitespace-nowrap cursor-pointer ${
                  filterHighlight === 'studying'
                    ? 'bg-surface text-ink-primary font-semibold shadow-(--shadow-card)'
                    : 'text-ink-secondary hover:text-ink-primary'
                }`}
              >
                Đang học
              </button>
            </div>

            {/* OJT Toggle Button */}
            <button
              type="button"
              onClick={handleToggleOjt}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-md)] text-xs font-semibold transition-colors border cursor-pointer ${
                isOjtActive
                  ? 'bg-status-warning-bg text-status-warning border-status-warning-border hover:bg-amber-100/70'
                  : 'bg-status-elective-bg text-status-elective border-status-elective-border hover:bg-purple-100/70'
              }`}
              title={
                isOjtActive
                  ? 'OJT on (25 cps). Click → 2 electives.'
                  : 'OJT đang TẮT: Đã thay OJT bằng 2 môn Elective (12.5 cps) trên ma trận. Bấm để bật lại OJT'
              }
            >
              <Briefcase className="w-3.5 h-3.5 shrink-0" />
              <span>
                OJT: <strong className="font-bold">{isOjtActive ? 'Bật' : 'Tắt'}</strong>
              </span>
              <span
                className={`text-[11px] px-1.5 py-0.5 rounded-[var(--radius-sm)] font-mono font-bold leading-none ${
                  isOjtActive ? 'bg-amber-200/70 text-amber-900' : 'bg-purple-200/70 text-purple-900'
                }`}
              >
                {isOjtActive ? '25 cps' : '2 Elective'}
              </span>
              {ojtStatus.hasPassedOjt && !isOjtActive && (
                <span title="SV đã hoàn thành OJT" className="inline-flex shrink-0">
                  <AlertCircle className="w-3.5 h-3.5 text-status-warning" />
                </span>
              )}
            </button>

            {/* Current term baseline from file */}
            <div
              className="flex items-center gap-1.5 bg-surface px-2.5 py-1.5 rounded-[var(--radius-md)] border border-border-hairline text-xs"
              title="Kỳ hiện tại trích xuất từ tên file Tổng hợp lớp. Chỉ các kỳ sau kỳ này mới được phép xếp kế hoạch và học vượt tải."
            >
              <Clock className="w-3.5 h-3.5 text-ink-muted shrink-0" />
              <span className="text-ink-secondary font-medium whitespace-nowrap">Current term:</span>
              <span className="font-mono font-bold text-ink-primary">
                {currentTermInfo ? formatSemester(currentTermInfo.seasonYear) : formatSemester('Fall2026')}
              </span>
            </div>

            {/* Minor Dropdown Control */}
            <div className="flex items-center gap-1.5 bg-surface px-2.5 py-1.5 rounded-[var(--radius-md)] border border-border-hairline text-xs">
              <Layers className="w-3.5 h-3.5 text-status-ne shrink-0" />
              <label htmlFor="minor-dropdown" className="text-ink-secondary font-medium whitespace-nowrap">
                Minor:
              </label>
              <select
                id="minor-dropdown"
                value={selectedMinor}
                onChange={(e) => handleSelectMinor(e.target.value)}
                className="font-bold text-ink-primary bg-transparent border-0 focus:ring-0 focus:outline-none cursor-pointer pr-3"
              >
                <option value="NONE">Tự do</option>
                {availableMinors.map((minor) => (
                  <option key={minor.code} value={minor.code}>
                    {minor.label}
                  </option>
                ))}
              </select>
              {selectedMinor !== 'NONE' && (
                isMinorFullyCommitted ? (
                  <span className="text-[11px] px-1.5 py-0.5 rounded-[var(--radius-sm)] font-semibold bg-status-completed-bg text-status-completed border border-status-completed-border shrink-0 leading-none">
                    Đã áp dụng
                  </span>
                ) : (
                  <span className="text-[11px] px-1.5 py-0.5 rounded-[var(--radius-sm)] font-semibold bg-status-warning-bg text-status-warning border border-status-warning-border shrink-0 leading-none">
                    Chờ duyệt {minorEvaluation && minorEvaluation.overloadCandidates.length > 0 ? `(${minorEvaluation.overloadCandidates.length} OL)` : ''}
                  </span>
                )
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Drag & Drop Success Message Toast / Banner */}
      {dropSuccessMsg && (
        <div
          role="status"
          className="mx-5 my-2.5 p-3 rounded-[var(--radius-md)] bg-status-completed-bg border border-status-completed-border text-xs text-status-completed flex items-center justify-between animate-fadeIn"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span className="font-semibold">{dropSuccessMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setDropSuccessMsg(null)}
            aria-label="Đóng thông báo"
            className="text-status-completed hover:opacity-75 p-1 cursor-pointer rounded-[var(--radius-sm)]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Minor Assignment Banner */}
      {selectedMinor !== 'NONE' && minorEvaluation && (
        <div
          className={`mx-5 my-2.5 p-3.5 rounded-[var(--radius-md)] text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-fadeIn border ${
            minorEvaluation.success
              ? 'bg-status-completed-bg border-status-completed-border text-ink-primary'
              : 'bg-status-warning-bg border-status-warning-border text-ink-primary'
          }`}
        >
          <div className="flex items-start sm:items-center gap-2.5">
            {minorEvaluation.success ? (
              <CheckCircle2 className="w-4 h-4 text-status-completed shrink-0 mt-0.5 sm:mt-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-status-warning shrink-0 mt-0.5 sm:mt-0" />
            )}
            <div>
              <p className="font-semibold text-xs">
                <span>Minor <span className="font-mono">{selectedMinor}</span> ({minorEvaluation.minorName}):</span>{' '}
                {minorEvaluation.success ? (
                  <span className="text-status-completed">
                    Đã áp dụng thành công trọn bộ {minorEvaluation.assignedSlots.size + minorEvaluation.overloadAssignedSlots.size} môn lên ma trận 9 kỳ.
                    {minorEvaluation.overloadAssignedSlots.size > 0 && (
                      <span className="ml-1 text-status-warning font-medium">
                        (Gồm {minorEvaluation.assignedSlots.size} môn theo slot tự chọn và {minorEvaluation.overloadAssignedSlots.size} môn học vượt tải).
                      </span>
                    )}
                  </span>
                ) : (
                  <span className="text-status-warning">
                    Chưa áp dụng lên ma trận (Nguyên tắc All-or-Nothing).{' '}
                    {minorEvaluation.overloadCandidates.length > 0 ? (
                      <span>
                        Cần duyệt học vượt tải (Overload) cho <strong>{minorEvaluation.overloadCandidates.length}</strong> môn để áp dụng trọn bộ Minor lên ma trận.
                      </span>
                    ) : (
                      <span>{minorEvaluation.reason || 'Chưa đủ điều kiện hoàn thành trọn bộ minor.'}</span>
                    )}
                  </span>
                )}
              </p>
              {minorEvaluation.success && minorEvaluation.rebalancedSlots.length > 0 && (
                <p className="text-[11px] text-ink-secondary mt-0.5">
                  Đã tự động cân bằng trừ {minorEvaluation.rebalancedSlots.length} ô Elective ở các kỳ:{' '}
                  <strong className="text-ink-primary font-mono">
                    {minorEvaluation.rebalancedSlots.map((r) => formatSemester(r.termName)).join(', ')}
                  </strong>{' '}
                  để bù cho môn vượt tải.
                </p>
              )}
              {minorEvaluation.success && minorEvaluation.noRebalanceSlotAvailable && (
                <p className="text-[11px] text-status-warning mt-0.5 font-medium">
                  Lưu ý: Overload không còn slot elective trống để bù trừ.
                </p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {minorEvaluation.overloadCandidates.length > 0 && (
              <button
                type="button"
                onClick={() => handleAcceptAllOverloads(minorEvaluation.overloadCandidates)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-[var(--radius-md)] font-semibold text-xs transition-colors cursor-pointer"
              >
                <Zap className="w-3.5 h-3.5" />
                <span>Accept all overloads ({minorEvaluation.overloadCandidates.length})</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => handleSelectMinor('NONE')}
              className="text-ink-secondary hover:text-ink-primary font-medium underline text-xs whitespace-nowrap cursor-pointer"
            >
              Hủy gán minor
            </button>
          </div>
        </div>
      )}

      {/* Overload Action Box when there are candidate courses */}
      {selectedMinor !== 'NONE' && minorEvaluation && minorEvaluation.overloadCandidates.length > 0 && (
        <div className="mx-5 my-2.5 p-4 bg-status-warning-bg border border-status-warning-border rounded-[var(--radius-lg)] text-xs text-ink-primary space-y-3 animate-fadeIn">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-status-warning-border/70 pb-2.5">
            <div className="flex items-center gap-2">
              <Zap className="w-4 h-4 text-status-warning shrink-0" />
              <h4 className="font-bold text-ink-primary text-xs sm:text-sm">
                Đề xuất học vượt tải (Overload) – Minor {minorEvaluation.minorName}
              </h4>
              <span className="px-2 py-0.5 rounded-[var(--radius-sm)] bg-amber-200/80 text-amber-900 font-mono font-bold text-[11px]">
                {minorEvaluation.overloadCandidates.length} môn cần duyệt
              </span>
            </div>
            {minorEvaluation.overloadCandidates.length > 1 && (
              <button
                type="button"
                onClick={() => handleAcceptAllOverloads(minorEvaluation.overloadCandidates)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-[var(--radius-md)] font-semibold text-xs transition-colors cursor-pointer shrink-0"
              >
                <Zap className="w-3.5 h-3.5" />
                <span>Accept all overload ({minorEvaluation.overloadCandidates.length})</span>
              </button>
            )}
          </div>

          <p className="text-xs text-ink-secondary leading-relaxed">
            Các môn dưới đây đã đủ điều kiện tiên quyết và có kế hoạch tổ chức, nhưng các slot tự chọn ở kỳ đó đã bị chiếm hoặc không đủ slot. Bạn có thể bấm <strong className="text-ink-primary">&ldquo;Accept Overload&rdquo;</strong> để xếp môn vượt tải vào kỳ đó (thêm môn thứ 4 trong kỳ). Hệ thống sẽ tự động cân bằng trừ 1 ô Elective trống ở các kỳ khác theo đúng quy chế.
          </p>

          <div className="space-y-2">
            {minorEvaluation.overloadCandidates.map((cand) => (
              <div
                key={cand.courseCode}
                className="p-3 bg-surface rounded-[var(--radius-md)] border border-status-warning-border flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-(--shadow-card)"
              >
                <div className="flex items-start gap-2.5">
                  <span className="font-mono font-bold text-xs text-status-warning bg-status-warning-bg px-2 py-1 rounded-[var(--radius-sm)] border border-status-warning-border shrink-0">
                    {cand.courseCode}
                  </span>
                  <div>
                    <p className="font-bold text-ink-primary text-xs">
                      {cand.courseName} <span className="text-ink-muted font-mono font-normal">({cand.cps} cps)</span>
                    </p>
                    <p className="text-ink-secondary text-[11px] mt-0.5">
                      Môn <strong className="font-mono text-ink-primary">{cand.courseCode}</strong> được tổ chức ở kỳ <strong className="text-status-warning font-mono font-semibold">{formatSemester(cand.termName)}</strong> nhưng các slot tự chọn ở kỳ này đã bị chiếm hoặc không đủ slot.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleAcceptOverload(cand.courseCode, cand.termIndex)}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-[var(--radius-md)] font-semibold text-xs transition-colors cursor-pointer shrink-0 self-end sm:self-center"
                >
                  <Zap className="w-3.5 h-3.5" />
                  <span>Accept Overload</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Light Warning when student passed OJT but user toggled OJT OFF */}
      {ojtStatus.hasPassedOjt && !isOjtActive && (
        <div className="mx-5 my-2.5 p-3 bg-status-warning-bg border border-status-warning-border rounded-[var(--radius-md)] text-xs text-ink-primary flex items-start sm:items-center justify-between gap-3 animate-fadeIn">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-status-warning shrink-0" />
            <span>
              <strong>Lưu ý:</strong> Sinh viên <strong>{profile.student.full_name}</strong> (<span className="font-mono">{profile.student.student_code}</span>) đã hoàn thành OJT (<strong className="font-mono">{ojtStatus.ojtCodeUsed || ojtStatus.expectedOjtCode}</strong> · 25 CPS). Ma trận hiện đang hiển thị 2 ô Elective thay thế theo tùy chọn của bạn.
            </span>
          </div>
          <button
            type="button"
            onClick={handleToggleOjt}
            className="text-status-warning font-bold underline hover:opacity-80 text-xs whitespace-nowrap cursor-pointer shrink-0"
          >
            Bật lại OJT
          </button>
        </div>
      )}

      {/* Drop Alert Modal for Offering or Duplicate Violation */}
      {dropAlert && dropAlert.isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Cảnh báo thao tác kéo thả"
          onClick={() => setDropAlert(null)}
          className="fixed inset-0 z-60 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4 animate-fadeIn"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-surface rounded-[var(--radius-xl)] max-w-md w-full shadow-(--shadow-overlay) border border-border-hairline overflow-hidden animate-scaleUp"
          >
            <div className="p-4 sm:p-5 border-b border-status-failed-border bg-status-failed-bg flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="p-2 rounded-[var(--radius-md)] bg-surface text-status-failed border border-status-failed-border shrink-0">
                  <AlertCircle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-ink-primary">
                    {dropAlert.courseCode === 'ELECTIVE'
                      ? 'Không thể chuyển ô Elective trống'
                      : `Không thể chuyển môn ${dropAlert.courseCode}`}
                  </h3>
                  <p className="text-xs text-status-failed font-medium mt-0.5">
                    Kỳ {dropAlert.termIndex} (<span className="font-mono">{formatSemester(dropAlert.termName)}</span>)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDropAlert(null)}
                aria-label="Đóng hộp thoại"
                className="p-1.5 rounded-[var(--radius-md)] text-ink-muted hover:text-ink-primary hover:bg-surface/70 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <p className="text-xs text-ink-secondary leading-relaxed font-medium">
                {dropAlert.reason || `Môn ${dropAlert.courseCode} không thể xếp vào Kỳ ${dropAlert.termIndex}.`}
              </p>
              {dropAlert.offeredTerms && dropAlert.offeredTerms.length > 0 && (
                <div className="p-3 bg-surface-subtle rounded-[var(--radius-md)] border border-border-hairline text-xs text-ink-secondary space-y-1.5">
                  <span className="font-semibold text-ink-primary block">Các kỳ được mở theo lộ trình chuẩn:</span>
                  <div className="flex flex-wrap gap-1.5">
                    {dropAlert.offeredTerms.map((t) => (
                      <span
                        key={t}
                        className="px-2 py-0.5 bg-surface border border-border-hairline rounded-[var(--radius-sm)] text-ink-primary font-mono text-[11px] font-semibold"
                      >
                        {formatSemester(t)}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <div className="px-5 py-3.5 bg-surface-subtle/60 border-t border-border-hairline flex justify-end">
              <button
                type="button"
                onClick={() => setDropAlert(null)}
                className="px-4 py-1.5 rounded-[var(--radius-md)] text-xs font-semibold bg-ink-primary text-white hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Đã hiểu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Minor Alert / Overload Modal */}
      {minorAlert && minorAlert.isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={minorAlert.minorName}
          onClick={() => setMinorAlert(null)}
          className="fixed inset-0 z-60 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4 animate-fadeIn"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-surface rounded-[var(--radius-xl)] max-w-xl w-full shadow-(--shadow-overlay) border border-border-hairline overflow-hidden animate-scaleUp"
          >
            {/* Header */}
            <div
              className={`p-4 sm:p-5 border-b flex items-start justify-between gap-3 ${
                minorAlert.overloadCandidates && minorAlert.overloadCandidates.length > 0
                  ? 'bg-status-warning-bg border-status-warning-border'
                  : 'bg-status-failed-bg border-status-failed-border'
              }`}
            >
              <div className="flex items-start gap-3">
                <div
                  className={`p-2 rounded-[var(--radius-md)] bg-surface border shrink-0 ${
                    minorAlert.overloadCandidates && minorAlert.overloadCandidates.length > 0
                      ? 'border-status-warning-border text-status-warning'
                      : 'border-status-failed-border text-status-failed'
                  }`}
                >
                  {minorAlert.overloadCandidates && minorAlert.overloadCandidates.length > 0 ? (
                    <Zap className="w-5 h-5" />
                  ) : (
                    <AlertCircle className="w-5 h-5" />
                  )}
                </div>
                <div>
                  <h3 className="text-base font-bold text-ink-primary">
                    {minorAlert.overloadCandidates && minorAlert.overloadCandidates.length > 0
                      ? `Đề xuất học vượt tải – ${minorAlert.minorName}`
                      : `Không thể xếp đủ các môn cho ${minorAlert.minorName}`}
                  </h3>
                  <p
                    className={`text-xs font-mono mt-0.5 font-semibold ${
                      minorAlert.overloadCandidates && minorAlert.overloadCandidates.length > 0
                        ? 'text-status-warning'
                        : 'text-status-failed'
                    }`}
                  >
                    Mã: {minorAlert.minorCode}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMinorAlert(null)}
                aria-label="Đóng hộp thoại"
                className="p-1.5 rounded-[var(--radius-md)] text-ink-muted hover:text-ink-primary hover:bg-surface/70 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="p-5 space-y-4 max-h-[65vh] overflow-y-auto">
              <div>
                <h4 className="text-xs font-bold text-ink-secondary uppercase tracking-wider mb-1">
                  Trạng thái xếp môn:
                </h4>
                <p className="text-sm text-ink-primary font-medium">
                  {minorAlert.reason}
                </p>
              </div>

              {/* Overload Candidates List with Accept Overload button */}
              {minorAlert.overloadCandidates && minorAlert.overloadCandidates.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-bold text-status-warning uppercase tracking-wider flex items-center gap-1.5">
                    <Zap className="w-3.5 h-3.5" />
                    <span>Môn đủ điều kiện nhưng thiếu slot tự chọn:</span>
                  </h4>
                  <div className="space-y-2">
                    {minorAlert.overloadCandidates.map((cand) => (
                      <div
                        key={cand.courseCode}
                        className="p-3 bg-status-warning-bg border border-status-warning-border rounded-[var(--radius-md)] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-ink-primary bg-surface px-1.5 py-0.5 rounded-[var(--radius-sm)] border border-status-warning-border">
                              {cand.courseCode}
                            </span>
                            <span className="font-semibold text-ink-primary">{cand.courseName}</span>
                          </div>
                          <p className="text-ink-secondary text-[11px] mt-1">
                            Môn <strong className="font-mono">{cand.courseCode}</strong> được tổ chức ở kỳ <strong className="text-status-warning font-mono">{formatSemester(cand.termName)}</strong> nhưng các slot tự chọn ở kỳ này đã bị chiếm hoặc không đủ slot.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleAcceptOverload(cand.courseCode, cand.termIndex)}
                          className="inline-flex items-center justify-center gap-1 px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-[var(--radius-md)] font-semibold text-xs transition-colors cursor-pointer shrink-0"
                        >
                          <Zap className="w-3.5 h-3.5" />
                          <span>Accept Overload</span>
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Failure Details (prerequisites, offering) */}
              {minorAlert.details && minorAlert.details.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-bold text-ink-muted uppercase tracking-wider">
                    Chi tiết phân tích lộ trình:
                  </h4>
                  <div className="space-y-1.5">
                    {minorAlert.details.map((detail, idx) => (
                      <div
                        key={idx}
                        className="p-2.5 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline text-xs text-ink-primary flex items-start gap-2"
                      >
                        <span className="w-1.5 h-1.5 rounded-full bg-ink-muted shrink-0 mt-1.5" />
                        <span className="leading-relaxed text-xs">{detail}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="p-3 bg-status-warning-bg rounded-[var(--radius-md)] border border-status-warning-border text-xs text-ink-primary flex items-start gap-2">
                <Info className="w-4 h-4 text-status-warning shrink-0 mt-0.5" />
                <span>
                  Quy tắc: Khi Accept Overload, môn minor sẽ được xếp như môn thứ 4 trong kỳ đó, và 1 ô Elective trống ở các kỳ khác sẽ tự động được xóa để cân bằng tổng số môn.
                </span>
              </div>
            </div>

            {/* Footer */}
            <div className="px-5 py-3.5 bg-surface-subtle/60 border-t border-border-hairline flex flex-wrap items-center justify-end gap-2">
              {minorAlert.overloadCandidates && minorAlert.overloadCandidates.length > 1 && (
                <button
                  type="button"
                  onClick={() => handleAcceptAllOverloads(minorAlert.overloadCandidates!)}
                  className="px-3 py-1.5 rounded-[var(--radius-md)] text-xs font-semibold bg-amber-600 text-white hover:bg-amber-700 transition-colors cursor-pointer flex items-center gap-1"
                >
                  <Zap className="w-3.5 h-3.5" />
                  <span>Accept all overload</span>
                </button>
              )}
              {isOjtActive && (
                <button
                  type="button"
                  onClick={() => {
                    const minorToRetry = minorAlert.minorCode;
                    setMinorAlert(null);
                    handleToggleOjt();
                    setTimeout(() => {
                      handleSelectMinor(minorToRetry);
                    }, 50);
                  }}
                  className="px-3 py-1.5 rounded-[var(--radius-md)] text-xs font-semibold bg-status-elective-bg text-status-elective border border-status-elective-border hover:bg-purple-100 transition-colors cursor-pointer"
                >
                  Thử Tắt OJT (+2 slot Elective)
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  handleSelectMinor('NONE');
                  setMinorAlert(null);
                }}
                className="px-3 py-1.5 rounded-[var(--radius-md)] text-xs font-semibold text-status-failed hover:bg-status-failed-bg transition-colors cursor-pointer"
              >
                Hủy gán minor
              </button>
              <button
                type="button"
                onClick={() => setMinorAlert(null)}
                className="px-4 py-1.5 rounded-[var(--radius-md)] text-xs font-semibold bg-ink-primary text-white hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Đã hiểu / Xem trên ma trận
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Legend & Help Bar */}
      <div className="px-5 py-3 bg-surface border-b border-border-hairline flex flex-col gap-2.5 text-xs text-ink-secondary">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <span className="text-ink-muted font-medium">Trạng thái môn:</span>
            <span className="inline-flex items-center gap-1 text-status-completed font-medium">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Đã hoàn thành</span>
            </span>
            <span className="inline-flex items-center gap-1 text-status-exempt font-medium">
              <span className="w-3.5 h-3.5 rounded-[var(--radius-sm)] border border-status-exempt-border bg-status-exempt-bg flex items-center justify-center text-[11px] font-bold">✓</span>
              <span>Miễn môn (Exemption / XM)</span>
            </span>
            <span className="inline-flex items-center gap-1 text-status-studying font-medium">
              <RotateCw className="w-3.5 h-3.5" />
              <span>Đang học</span>
            </span>
            <span className="inline-flex items-center gap-1 text-ink-secondary">
              <span className="w-3.5 h-3.5 rounded-[var(--radius-sm)] border border-border-hairline bg-surface-subtle inline-block" />
              <span>Chưa học</span>
            </span>
            <span className="inline-flex items-center gap-1 text-status-ne font-medium">
              <span className="px-1 rounded-[var(--radius-sm)] border border-status-ne-border bg-status-ne-bg text-[11px] font-bold leading-tight">M</span>
              <span>M (Môn Minor)</span>
            </span>
            <span className="inline-flex items-center gap-1 text-status-warning font-medium">
              <span className="px-1 rounded-[var(--radius-sm)] border border-status-warning-border bg-status-warning-bg text-[11px] font-bold leading-tight">OL</span>
              <span>OL (Học vượt tải / Overload)</span>
            </span>
            {profile.failedCount > 0 && (
              <span className="inline-flex items-center gap-1 text-status-failed font-medium">
                <AlertCircle className="w-3.5 h-3.5" />
                <span>Từng rớt (Fail)</span>
              </span>
            )}
          </div>

          <div className="text-[11px] text-ink-muted">
            Click vào mã môn để xem chi tiết &amp; điều kiện tiên quyết · Kéo thả card để điều chỉnh kỳ học
          </div>
        </div>

        {/* Secondary section: Subject Types & Matrix View Mode Switch */}
        <div className="pt-2.5 border-t border-border-hairline flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <span className="text-ink-muted font-medium">Phân loại môn:</span>
            <span className="inline-flex items-center gap-1.5">
              <span className="text-[11px] font-semibold text-status-studying bg-status-studying-bg px-1.5 py-0.5 rounded-[var(--radius-sm)] border border-status-studying-border leading-none">
                Core
              </span>
              <span className="text-ink-primary font-medium">Môn cốt lõi cơ sở</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="text-[11px] font-semibold text-status-completed bg-status-completed-bg px-1.5 py-0.5 rounded-[var(--radius-sm)] border border-status-completed-border leading-none">
                Major
              </span>
              <span className="text-ink-primary font-medium">Môn chuyên ngành</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="text-[11px] font-semibold text-status-warning bg-status-warning-bg px-1.5 py-0.5 rounded-[var(--radius-sm)] border border-status-warning-border leading-none">
                OJT
              </span>
              <span className="text-ink-primary font-medium">Thực tập doanh nghiệp (25 CPS)</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="text-[11px] font-semibold text-status-elective bg-status-elective-bg px-1.5 py-0.5 rounded-[var(--radius-sm)] border border-status-elective-border leading-none">
                Elect
              </span>
              <span className="text-ink-primary font-medium">Môn tự chọn</span>
            </span>
          </div>

          {/* Switch Matrix View Mode */}
          <div className="flex items-center gap-1 bg-surface-subtle p-1 rounded-[var(--radius-md)] border border-border-hairline">
            <button
              type="button"
              onClick={() => setMatrixViewMode('intake-matrix')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-semibold transition-colors cursor-pointer ${
                matrixViewMode === 'intake-matrix'
                  ? 'bg-surface text-ink-primary shadow-(--shadow-card)'
                  : 'text-ink-secondary hover:text-ink-primary'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Khung chuẩn 9 kỳ</span>
            </button>
            <button
              type="button"
              onClick={() => setMatrixViewMode('actual-grid')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-semibold transition-colors cursor-pointer ${
                matrixViewMode === 'actual-grid'
                  ? 'bg-brand-red text-white shadow-(--shadow-card)'
                  : 'text-ink-secondary hover:text-ink-primary'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>Lộ trình thực tế &amp; dự kiến</span>
            </button>
          </div>
        </div>
      </div>

      {/* Banner when Exemptions are Hidden */}
      {hideExemptions && (
        <div className="px-5 py-2.5 bg-status-exempt-bg border-b border-status-exempt-border flex flex-wrap items-center justify-between gap-2 text-xs text-status-exempt">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              Chế độ <strong>Ẩn miễn giảm</strong> đang bật: Đã ẩn toàn bộ <strong>{totalExemptionsCount} môn miễn</strong> khỏi ma trận 9 kỳ, chỉ hiển thị các môn sinh viên còn cần phải học.
            </span>
          </div>
          <button
            type="button"
            onClick={() => handleToggleHideExemptions(false)}
            className="text-xs font-bold underline hover:opacity-80 cursor-pointer"
          >
            Hiện lại môn miễn giảm
          </button>
        </div>
      )}

      {/* Main Matrix Content: Mode A (Khung chuẩn 9 kỳ) vs Mode B (Lộ trình thực tế & dự kiến) */}
      {matrixViewMode === 'intake-matrix' ? (
        /* Horizontal Scrollable 9-Term Sequence Grid */
        <div className="overflow-x-auto p-4 sm:p-5">
        <div className="min-w-[1260px] 2xl:min-w-0 grid grid-cols-9 gap-3">
          {activeTerms.map((term, tIdx) => {
            // Pre-evaluate course slots for this term
            const evaluatedSlots = term.courses
              .map((courseCode, cIdx) => {
                const slotKey = `${tIdx}-${cIdx}`;
                if (rebalancedSlotKeys.has(slotKey)) {
                  return null;
                }
                const info = getCourseStatus(courseCode, slotKey);
                return { courseCode, cIdx, slotKey, info };
              })
              .filter((item): item is NonNullable<typeof item> => item !== null);

            // Filter out exemptions when hideExemptions is active
            const displayedSlots = hideExemptions
              ? evaluatedSlots.filter((item) => !item.info.isExemption)
              : evaluatedSlots;

            const hiddenExemptionsCount = evaluatedSlots.length - displayedSlots.length;
            const overloadCoursesInTerm = overloadsByTerm.get(tIdx) || [];
            const totalTermCount = displayedSlots.length + overloadCoursesInTerm.length;
            const hasOverloadInTerm = overloadCoursesInTerm.length > 0;
            const rebalancedCountInTerm = term.courses.length - evaluatedSlots.length;

            return (
              <div
                key={tIdx}
                onDragOver={(e) => {
                  if (allowDragDrop) {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    if (dragOverTermIdx !== tIdx) setDragOverTermIdx(tIdx);
                  }
                }}
                onDragLeave={(e) => {
                  if (allowDragDrop && e.currentTarget === e.target) {
                    setDragOverTermIdx(null);
                  }
                }}
                onDrop={(e) => {
                  if (allowDragDrop) {
                    e.preventDefault();
                    handleDrop(tIdx);
                  }
                }}
                className={`rounded-[var(--radius-lg)] p-2.5 border flex flex-col transition-colors ${
                  dragOverTermIdx === tIdx
                    ? 'bg-status-studying-bg/60 border-dashed border-status-studying ring-2 ring-status-studying/25'
                    : 'bg-surface-subtle/60 border-border-hairline'
                }`}
              >
                {/* Term Header */}
                <div className="sticky top-0 z-10 pb-2 mb-2.5 border-b border-border-hairline text-center">
                  <span className="text-xs font-bold text-ink-primary block">
                    Kỳ {term.termIndex}
                  </span>
                  <span className="font-mono text-[11px] text-ink-secondary font-medium block">
                    {formatSemester(term.termName)}
                  </span>
                  <div className="flex flex-wrap items-center justify-center gap-1 mt-1">
                    <span className="text-[11px] text-ink-muted font-mono tabular-nums">
                      ({totalTermCount} môn{hideExemptions ? ' cần học' : ''})
                    </span>
                    {hideExemptions && hiddenExemptionsCount > 0 && (
                      <span
                        className="text-[11px] font-semibold px-1.5 py-0.5 rounded-[var(--radius-sm)] bg-status-exempt-bg text-status-exempt border border-status-exempt-border leading-none"
                        title={`Đã ẩn ${hiddenExemptionsCount} môn miễn giảm khỏi kỳ này`}
                      >
                        -{hiddenExemptionsCount} miễn
                      </span>
                    )}
                    {hasOverloadInTerm && (
                      <span
                        className="text-[11px] font-bold px-1.5 py-0.5 rounded-[var(--radius-sm)] bg-status-warning-bg text-status-warning border border-status-warning-border leading-none"
                        title={`Có ${overloadCoursesInTerm.length} môn học vượt tải (Overload)`}
                      >
                        +{overloadCoursesInTerm.length} OL
                      </span>
                    )}
                    {rebalancedCountInTerm > 0 && (
                      <span
                        className="text-[11px] font-semibold px-1.5 py-0.5 rounded-[var(--radius-sm)] bg-surface-subtle text-ink-secondary border border-border-hairline leading-none"
                        title={`Đã tự động bù trừ -${rebalancedCountInTerm} slot Elective trống`}
                      >
                        -{rebalancedCountInTerm} slot
                      </span>
                    )}
                  </div>
                </div>

                {/* Course Slots in this Term */}
                <div className="space-y-2 flex-1">
                  {displayedSlots.length === 0 && overloadCoursesInTerm.length === 0 ? (
                    hiddenExemptionsCount > 0 ? (
                      <div className="py-7 px-2 text-center rounded-[var(--radius-md)] border border-dashed border-status-exempt-border bg-status-exempt-bg/60 flex flex-col items-center justify-center h-36 my-auto">
                        <div className="w-8 h-8 rounded-full bg-surface text-status-exempt border border-status-exempt-border flex items-center justify-center mb-1.5">
                          <CheckCircle2 className="w-4 h-4" />
                        </div>
                        <span className="text-xs font-bold text-status-exempt">Miễn toàn bộ kỳ</span>
                        <span className="text-[11px] text-status-exempt/90 mt-0.5">
                          Đã miễn {hiddenExemptionsCount} môn · Không cần học
                        </span>
                      </div>
                    ) : (
                      <div className="py-8 flex flex-col items-center justify-center text-ink-muted">
                        <span className="font-mono text-xs block text-center">—</span>
                        <span className="text-[11px] mt-1">Không có môn</span>
                      </div>
                    )
                  ) : (
                    displayedSlots.map(({ courseCode, cIdx, slotKey, info }) => {
                      const catalogInfo = info.actualCode ? courseCatalog.get(info.actualCode) : null;

                      let isDimmed = false;
                      if (filterHighlight === 'not-started' && info.status !== 'Not started') {
                        isDimmed = true;
                      } else if (filterHighlight === 'studying' && info.status !== 'Studying') {
                        isDimmed = true;
                      } else if (filterHighlight === 'completed' && info.status !== 'Completed') {
                        isDimmed = true;
                      }

                      const isBeingDragged =
                        draggedCourse?.sourceTermIdx === tIdx && draggedCourse?.sourceCourseIdx === cIdx;

                      // Semantic card styling based on status
                      let cardBg = 'bg-surface border-border-hairline text-ink-primary hover:border-slate-300';
                      let statusBadge = (
                        <span className="text-[11px] font-medium text-ink-muted flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-slate-300 shrink-0" />
                          <span>Chưa học</span>
                        </span>
                      );

                      if (info.isMinor) {
                        cardBg = 'bg-status-ne-bg/60 border-status-ne-border text-ink-primary hover:border-indigo-400';
                        statusBadge = info.isPlannedPrereqPending ? (
                          <span
                            className="text-[11px] font-semibold text-status-warning flex items-center gap-1"
                            title="Chờ hoàn thành môn tiên quyết ở các kỳ trước trên lộ trình"
                          >
                            <Clock className="w-3 h-3 shrink-0" />
                            <span>Chờ tiên quyết</span>
                          </span>
                        ) : (
                          <span className="text-[11px] font-semibold text-status-ne flex items-center gap-1">
                            <Sparkles className="w-3 h-3 shrink-0" />
                            <span>Minor</span>
                          </span>
                        );
                      } else if (info.isExemption) {
                        cardBg = 'bg-status-exempt-bg/70 border-status-exempt-border text-ink-primary hover:border-teal-400';
                        statusBadge = (
                          <span
                            className="text-[11px] font-semibold text-status-exempt flex items-center gap-1"
                            title={`Miễn môn: ${info.exemptionData?.note || 'Đã công nhận miễn môn'}`}
                          >
                            <CheckCircle2 className="w-3 h-3 shrink-0" />
                            <span>Exempted</span>
                          </span>
                        );
                      } else if (info.status === 'Completed') {
                        cardBg = 'bg-status-completed-bg/70 border-status-completed-border text-ink-primary hover:border-emerald-400';
                        const hasMark = info.mark && String(info.mark).trim() !== '' && String(info.mark).trim() !== '--';
                        statusBadge = (
                          <span className="text-[11px] font-semibold text-status-completed flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3 shrink-0" />
                            <span>Pass{hasMark ? ` (${info.mark})` : ''}</span>
                          </span>
                        );
                      } else if (info.status === 'Studying') {
                        cardBg = 'bg-status-studying-bg/80 border-status-studying-border text-ink-primary hover:border-sky-400';
                        statusBadge = (
                          <span className="text-[11px] font-semibold text-status-studying flex items-center gap-1">
                            <RotateCw className="w-3 h-3 shrink-0" />
                            <span>Studying</span>
                          </span>
                        );
                      } else if (info.status === 'Failed') {
                        cardBg = 'bg-status-failed-bg border-status-failed-border text-ink-primary hover:border-rose-400';
                        const hasMark = info.mark && String(info.mark).trim() !== '' && String(info.mark).trim() !== '--';
                        statusBadge = (
                          <span className="text-[11px] font-semibold text-status-failed flex items-center gap-1">
                            <AlertCircle className="w-3 h-3 shrink-0" />
                            <span>Fail{hasMark ? ` (${info.mark})` : ''}</span>
                          </span>
                        );
                      } else if (courseCode.toLowerCase() === 'elective' && !info.actualCode) {
                        cardBg = 'bg-surface border-dashed border-purple-300 text-ink-primary hover:border-purple-400';
                      }

                      const isCardDraggable = allowDragDrop;

                      return (
                        <button
                          key={cIdx}
                          type="button"
                          draggable={isCardDraggable}
                          onDragStart={(e) => {
                            if (!allowDragDrop) return;
                            const dragCode = info.actualCode || courseCode;
                            setDraggedCourse({
                              courseCode: dragCode,
                              sourceTermIdx: tIdx,
                              sourceCourseIdx: cIdx,
                              isElective: info.isElective || courseCode.toLowerCase() === 'elective',
                            });
                            e.dataTransfer.setData('text/plain', dragCode);
                            e.dataTransfer.effectAllowed = 'move';
                          }}
                          onDragEnd={() => {
                            setDraggedCourse(null);
                            setDragOverTermIdx(null);
                          }}
                          onDragOver={(e) => {
                            if (allowDragDrop) {
                              e.preventDefault();
                              e.stopPropagation();
                              e.dataTransfer.dropEffect = 'move';
                              if (dragOverTermIdx !== tIdx) setDragOverTermIdx(tIdx);
                            }
                          }}
                          onDrop={(e) => {
                            if (allowDragDrop) {
                              e.preventDefault();
                              e.stopPropagation();
                              handleDrop(tIdx, cIdx);
                            }
                          }}
                          onClick={() => {
                            if (info.actualCode) {
                              onSelectCourse(info.actualCode, term.termName, info.isElective);
                            } else {
                              onSelectCourse('Elective', term.termName, true);
                            }
                          }}
                          className={`w-full text-left p-2.5 rounded-[var(--radius-md)] border shadow-(--shadow-card) transition-all relative group ${cardBg} ${
                            isBeingDragged
                              ? 'opacity-45 scale-[0.98]'
                              : isDimmed
                              ? 'opacity-30'
                              : 'opacity-100 hover:shadow-(--shadow-elevated)'
                          } ${isCardDraggable ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'}`}
                        >
                          {/* Course Code & Indicators */}
                          <div className="flex items-center justify-between gap-1 mb-1">
                            <div className="flex items-center gap-1 min-w-0">
                              {isCardDraggable && (
                                <GripVertical
                                  className="w-3.5 h-3.5 text-ink-muted/50 group-hover:text-ink-secondary shrink-0 -ml-1 transition-colors"
                                  aria-hidden="true"
                                />
                              )}
                              <span className="font-mono text-xs font-bold tracking-tight truncate">
                                {info.displayCode}
                              </span>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              {info.subjectType === 'Core' && (
                                <span className="text-[11px] font-semibold text-status-studying bg-status-studying-bg px-1.5 py-0.5 rounded-[var(--radius-sm)] border border-status-studying-border leading-none">
                                  Core
                                </span>
                              )}
                              {info.subjectType === 'Major' && (
                                <span className="text-[11px] font-semibold text-status-completed bg-status-completed-bg px-1.5 py-0.5 rounded-[var(--radius-sm)] border border-status-completed-border leading-none">
                                  Major
                                </span>
                              )}
                              {info.subjectType === 'OJT' && (
                                <span className="text-[11px] font-semibold text-status-warning bg-status-warning-bg px-1.5 py-0.5 rounded-[var(--radius-sm)] border border-status-warning-border leading-none">
                                  OJT
                                </span>
                              )}
                              {info.subjectType === 'Elective' && (
                                <span className="text-[11px] font-semibold text-status-elective bg-status-elective-bg px-1.5 py-0.5 rounded-[var(--radius-sm)] border border-status-elective-border leading-none">
                                  Elect
                                </span>
                              )}
                              {info.isMinor && (
                                <span className="text-[11px] font-semibold text-status-ne bg-status-ne-bg px-1.5 py-0.5 rounded-[var(--radius-sm)] border border-status-ne-border leading-none">
                                  Minor
                                </span>
                              )}
                            </div>
                          </div>

                          {info.isMinor ? (
                            <div className="mb-1">
                              <span
                                className={`text-[11px] font-medium px-1.5 py-0.5 rounded-[var(--radius-sm)] border flex items-center gap-1 ${
                                  info.isPlannedPrereqPending
                                    ? 'text-status-warning bg-status-warning-bg border-status-warning-border'
                                    : 'text-status-ne bg-status-ne-bg border-status-ne-border'
                                }`}
                              >
                                <Sparkles className="w-3 h-3 shrink-0" />
                                <span className="truncate font-mono">
                                  {info.minorCode} · {info.isPlannedPrereqPending ? 'Theo lộ trình' : 'Kế hoạch'}
                                </span>
                              </span>
                            </div>
                          ) : null}

                          {/* Course Name */}
                          {info.displayCode !== 'Elective' && info.actualCode ? (
                            <p
                              className="text-[11px] text-ink-secondary line-clamp-2 leading-snug font-medium"
                              title={info.displayName}
                            >
                              {info.displayName}
                            </p>
                          ) : (
                            !info.isMinor && (
                              <p className="text-[11px] text-ink-muted italic leading-snug">
                                Ô tự chọn trống
                              </p>
                            )
                          )}

                          {/* Bottom Row: Status badge & CPS */}
                          <div className="mt-2 pt-1.5 border-t border-border-hairline/70 flex items-center justify-between gap-1 text-[11px]">
                            {statusBadge}
                            <span className="font-mono tabular-nums text-ink-muted font-semibold shrink-0">
                              {info.isOjt ? '25 cps' : (catalogInfo ? `${catalogInfo.cps} cps` : (info.cps ? `${info.cps} cps` : '12.5 cps'))}
                            </span>
                          </div>
                        </button>
                      );
                    }))}

                  {/* Overload Courses Assigned to this Term */}
                  {overloadCoursesInTerm.map((assignment) => {
                    const cleanMinorCode = assignment.courseCode.toUpperCase();
                    const catalogCourse = courseCatalog.get(cleanMinorCode);
                    const cps = assignment.cps || catalogCourse?.cps || 12.5;

                    let isDimmed = false;
                    if (filterHighlight === 'studying' || filterHighlight === 'completed') {
                      isDimmed = true;
                    }

                    return (
                      <button
                        key={assignment.slotKey}
                        type="button"
                        onClick={() => onSelectCourse(cleanMinorCode, term.termName, true)}
                        className={`w-full text-left p-2.5 rounded-[var(--radius-md)] border shadow-(--shadow-card) transition-all cursor-pointer relative group bg-status-warning-bg/80 border-status-warning-border text-ink-primary hover:border-amber-400 ${
                          isDimmed ? 'opacity-30' : 'opacity-100 hover:shadow-(--shadow-elevated)'
                        }`}
                      >
                        {/* Course Code & Badges */}
                        <div className="flex items-center justify-between gap-1 mb-1">
                          <span className="font-mono text-xs font-bold tracking-tight text-status-warning">
                            {cleanMinorCode}
                          </span>
                          <div className="flex items-center gap-1 shrink-0">
                            <span className="text-[11px] font-bold text-status-warning bg-amber-100 px-1.5 py-0.5 rounded-[var(--radius-sm)] border border-status-warning-border leading-none">
                              OL
                            </span>
                            <span className="text-[11px] font-semibold text-status-ne bg-status-ne-bg px-1.5 py-0.5 rounded-[var(--radius-sm)] border border-status-ne-border leading-none">
                              Minor
                            </span>
                          </div>
                        </div>

                        <div className="mb-1">
                          <span className="text-[11px] font-medium text-status-warning bg-surface/80 px-1.5 py-0.5 rounded-[var(--radius-sm)] border border-status-warning-border flex items-center gap-1">
                            <Zap className="w-3 h-3 shrink-0" />
                            <span className="truncate font-mono">{assignment.minorCode} · Vượt tải {formatSemester(term.termName)}</span>
                          </span>
                        </div>

                        <p
                          className="text-[11px] text-ink-secondary line-clamp-2 leading-snug font-medium"
                          title={assignment.courseName}
                        >
                          {assignment.courseName}
                        </p>

                        {/* Bottom Row */}
                        <div className="mt-2 pt-1.5 border-t border-status-warning-border/70 flex items-center justify-between text-[11px]">
                          {assignment.isPlannedPrereqPending ? (
                            <span className="font-medium text-status-warning flex items-center gap-1">
                              <Clock className="w-3 h-3 shrink-0" />
                              <span>Chờ tiên quyết</span>
                            </span>
                          ) : (
                            <span className="font-semibold text-status-warning flex items-center gap-1">
                              <Zap className="w-3 h-3 shrink-0" />
                              <span>Kế hoạch (OL)</span>
                            </span>
                          )}
                          <span className="font-mono tabular-nums text-status-warning font-bold">
                            {cps} cps
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      ) : (
        /* Actual Transcript & Projected Pathway Grid */
        <div className="p-4 sm:p-5 space-y-4">
          {!actualGridData ? (
            <div className="p-8 text-center text-ink-muted text-sm">
              Không có dữ liệu lộ trình thực tế cho sinh viên này.
            </div>
          ) : (
            <>
              {/* Student Academic Progression Summary Banner */}
              {(() => {
                const summary = actualGridData.summary;
                const badgeStyle = {
                  'Hoàn thành': { bg: 'bg-status-completed-bg text-status-completed border-status-completed-border', dot: 'bg-emerald-500' },
                  'Đúng tiến độ': { bg: 'bg-status-completed-bg text-status-completed border-status-completed-border', dot: 'bg-emerald-500' },
                  'Có nguy cơ': { bg: 'bg-status-warning-bg text-status-warning border-status-warning-border', dot: 'bg-amber-500' },
                  'Trễ hạn': { bg: 'bg-status-failed-bg text-status-failed border-status-failed-border', dot: 'bg-rose-500' },
                }[summary.status] || { bg: 'bg-surface-subtle text-ink-secondary border-border-hairline', dot: 'bg-slate-400' };

                let slotColor = 'text-ink-primary';
                if (summary.currentSlot > 9) {
                  slotColor = 'text-status-failed font-extrabold';
                } else if (summary.currentSlot === 9) {
                  if (summary.hasCoursesAfterCurrentTerm) {
                    slotColor = 'text-status-warning font-bold';
                  } else {
                    slotColor = 'text-status-completed font-bold';
                  }
                }

                return (
                  <div className="bg-surface-subtle/70 rounded-[var(--radius-lg)] p-3.5 border border-border-hairline space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="font-bold text-ink-primary text-sm">{profile.student.full_name}</span>
                        <span className="font-mono text-ink-secondary font-semibold">({profile.student.student_code})</span>
                        <span className="text-border-hairline" aria-hidden="true">|</span>
                        <span className="text-ink-secondary">
                          Chuyên ngành: <strong className="text-ink-primary">{getMajorDisplayName(summary.major || profile.student.major_intake)}</strong>
                        </span>
                        <span className="text-border-hairline" aria-hidden="true">|</span>
                        <span className="text-ink-secondary">
                          Intake: <strong className="text-ink-primary font-mono">{summary.intake}</strong>
                        </span>
                        <span className="text-border-hairline" aria-hidden="true">|</span>
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-[var(--radius-sm)] font-semibold border text-xs ${badgeStyle.bg}`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${badgeStyle.dot}`} />
                          <span>{summary.status}</span>
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5 text-xs text-ink-secondary">
                        <div>
                          Kỳ hiện tại: <strong className="text-ink-primary font-mono">{summary.currentTerm}</strong> (
                          <span className={slotColor}>
                            {summary.currentSlot > 0 ? `Kỳ thứ ${summary.currentSlot}` : '—'}
                          </span>
                          {summary.currentSlot > 9 && <span className="text-status-failed font-bold ml-1">· Vượt 9 kỳ</span>})
                        </div>
                        <span className="text-border-hairline" aria-hidden="true">|</span>
                        <div>
                          Hạn chuẩn 9 kỳ (Plan done): <strong className="text-ink-primary font-mono">{summary.planDone}</strong>
                        </div>
                        <span className="text-border-hairline" aria-hidden="true">|</span>
                        <div>
                          Dự kiến TN:{' '}
                          <strong className={`font-mono font-bold ${summary.delayTerms > 0 ? 'text-status-failed' : 'text-status-completed'}`}>
                            {summary.projectedGrad}
                          </strong>
                          {summary.delayTerms > 0 && <span className="text-status-failed ml-1 font-bold">(Trễ {summary.delayTerms} kỳ)</span>}
                        </div>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-border-hairline flex flex-wrap items-center justify-between gap-3 text-[11px] text-ink-muted">
                      <div className="flex flex-wrap items-center gap-4">
                        <span>
                          Core còn thiếu: <strong className={summary.missingCore.length > 0 ? 'text-status-failed font-mono' : 'text-ink-primary font-mono'}>{summary.missingCoreStr}</strong>
                        </span>
                        <span>
                          Major còn thiếu: <strong className={summary.missingMajor.length > 0 ? 'text-status-failed font-mono' : 'text-ink-primary font-mono'}>{summary.missingMajorStr}</strong>
                        </span>
                        <span>
                          Elective còn thiếu: <strong className={summary.missingElectiveCount > 0 ? 'text-status-warning font-mono' : 'text-ink-primary font-mono'}>{summary.missingElectiveStr}</strong>
                        </span>
                        <span>
                          Lộ trình: <strong className="text-ink-primary">{summary.ojtLabel}</strong>
                        </span>
                      </div>
                      <div className="text-ink-muted italic">
                        Thể hiện lịch sử học tập thực tế từ bảng điểm và xếp lịch tự động theo mapping từ kỳ hiện tại +1.
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Pathway Grid Legend Header */}
              <div className="flex flex-wrap items-center justify-between gap-4 text-xs bg-surface-subtle/70 p-2.5 rounded-[var(--radius-md)] border border-border-hairline">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-ink-muted font-medium">Nhóm môn:</span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-status-studying bg-status-studying-bg px-1.5 py-0.5 rounded-[var(--radius-sm)] border border-status-studying-border leading-none">
                      Core
                    </span>
                    <span className="text-ink-primary font-medium">Môn cốt lõi cơ sở</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-status-completed bg-status-completed-bg px-1.5 py-0.5 rounded-[var(--radius-sm)] border border-status-completed-border leading-none">
                      Major
                    </span>
                    <span className="text-ink-primary font-medium">Môn chuyên ngành</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-status-warning bg-status-warning-bg px-1.5 py-0.5 rounded-[var(--radius-sm)] border border-status-warning-border leading-none">
                      OJT
                    </span>
                    <span className="text-ink-primary font-medium">Thực tập doanh nghiệp (25 cps)</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-status-elective bg-status-elective-bg px-1.5 py-0.5 rounded-[var(--radius-sm)] border border-status-elective-border leading-none">
                      Elect
                    </span>
                    <span className="text-ink-primary font-medium">Môn tự chọn</span>
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-ink-muted font-medium">Trạng thái:</span>
                  <span className="inline-flex items-center gap-1.5 text-status-completed font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Pass</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-status-exempt font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Pass lại</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-status-studying font-medium">
                    <RotateCw className="w-3.5 h-3.5" />
                    <span>Đang học</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-status-failed font-medium">
                    <AlertCircle className="w-3.5 h-3.5" />
                    <span>Fail</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-ink-secondary font-medium">
                    <span className="w-1.5 h-1.5 rounded-full bg-slate-300" />
                    <span>Chưa học / Chưa ĐK</span>
                  </span>
                </div>
              </div>

              {/* Dynamic Horizontal Scrollable Pathway Grid */}
              <div className="overflow-x-auto pb-2">
                <div className="flex gap-3 min-w-max">
                  {actualGridData.continuousTerms.map((term) => {
                    const rawCells = actualGridData.gridRow.termsMap.get(term) || [];
                    const cells = hideExemptions
                      ? rawCells.filter((c) => {
                          const clean = c.courseCode.toUpperCase();
                          const isExempt =
                            c.mark === 'Exempt' ||
                            profile.realExemptions?.has(clean) ||
                            clean.startsWith('XM');
                          return !isExempt;
                        })
                      : rawCells;
                    const termDiff = calculateTermsDifference(actualGridData.summary.intake, term);
                    const termSlot = termDiff + 1;
                    const isCurrent = term === singleStudentReport?.currentTerm;
                    const isExceeded = termSlot > 9;
                    const isPlanDone = term === actualGridData.summary.planDone;
                    const isProjectedGrad = term === actualGridData.summary.projectedGrad;
                    const isFuture = termToOrder(term) > termToOrder(singleStudentReport?.currentTerm);

                    return (
                      <div
                        key={term}
                        className={`w-[168px] sm:w-[176px] shrink-0 rounded-[var(--radius-lg)] p-2.5 border flex flex-col transition-colors ${
                          isCurrent
                            ? 'bg-status-studying-bg/50 border-status-studying-border ring-1 ring-status-studying/25'
                            : isExceeded
                            ? 'bg-status-failed-bg/35 border-status-failed-border'
                            : 'bg-surface-subtle/60 border-border-hairline'
                        }`}
                      >
                        {/* Term Header */}
                        <div
                          className={`sticky top-0 z-10 pb-2 mb-2.5 border-b text-center ${
                            isCurrent ? 'border-status-studying-border' : isExceeded ? 'border-status-failed-border' : 'border-border-hairline'
                          }`}
                        >
                          <div className="flex items-center justify-center gap-1">
                            <span className={`text-xs font-bold ${isExceeded ? 'text-status-failed' : 'text-ink-primary'}`}>
                              Kỳ {termSlot}
                            </span>
                            {isExceeded && (
                              <span
                                className="text-[11px] font-bold px-1.5 py-0.5 rounded-[var(--radius-sm)] bg-status-failed-bg text-status-failed border border-status-failed-border leading-none"
                                title="Kỳ học vượt quá thời hạn chuẩn 9 kỳ"
                              >
                                &gt;9 kỳ
                              </span>
                            )}
                          </div>
                          <span className="font-mono text-[11px] text-ink-secondary font-medium block mt-0.5">
                            {formatSemester(term)}
                          </span>
                          <div className="flex flex-wrap items-center justify-center gap-1 mt-0.5">
                            <span className="text-[11px] text-ink-muted font-mono tabular-nums">
                              ({cells.length} môn)
                            </span>
                            {isCurrent && (
                              <span className="text-[11px] font-semibold text-status-studying lowercase tracking-normal">
                                (hiện tại)
                              </span>
                            )}
                            {isPlanDone && !isCurrent && (
                              <span className="text-[11px] font-medium text-ink-muted">
                                (hạn 9 kỳ)
                              </span>
                            )}
                            {isProjectedGrad && (
                              <span className="text-[11px] font-semibold text-status-completed">
                                (dự kiến TN)
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Courses in this Term */}
                        <div className="space-y-2 flex-1">
                          {cells.length === 0 ? (
                            <div className="py-8 flex flex-col items-center justify-center text-ink-muted">
                              <span className="font-mono text-xs block text-center">—</span>
                              <span className="text-[11px] mt-1">Không có môn</span>
                            </div>
                          ) : (
                            cells.map((cell, cIdx) => {
                              const cleanCode = cell.courseCode.toUpperCase();
                              const catalogInfo = courseCatalog.get(cleanCode);
                              const isElective = cell.group === 'Elective' || cleanCode === 'ELECTIVE';
                              const isOjt = cell.group === 'OJT' || cleanCode.startsWith('OJT');
                              const cps = isOjt ? '25 cps' : (catalogInfo?.cps ? `${catalogInfo.cps} cps` : '12.5 cps');

                              const displayName =
                                cell.courseName ||
                                catalogInfo?.name ||
                                (isElective ? 'Môn tự chọn (Elective)' : (isOjt ? 'Thực tập doanh nghiệp (OJT)' : cleanCode));

                              const hasMark =
                                !isFuture &&
                                !!cell.mark &&
                                String(cell.mark).trim() !== '' &&
                                String(cell.mark).trim() !== '--' &&
                                String(cell.mark).trim() !== '—' &&
                                cell.status !== 'Chưa học' &&
                                cell.status !== 'Chưa ĐK' &&
                                cell.status !== 'Không có lịch';

                              let isDimmed = false;
                              if (filterHighlight === 'completed' && cell.status !== 'Pass' && cell.status !== 'Pass lại') {
                                isDimmed = true;
                              } else if (filterHighlight === 'studying' && cell.status !== 'Studying') {
                                isDimmed = true;
                              } else if (
                                filterHighlight === 'not-started' &&
                                cell.status !== 'Chưa học' &&
                                cell.status !== 'Chưa ĐK' &&
                                cell.status !== 'Không có lịch'
                              ) {
                                isDimmed = true;
                              }

                              let cardBg = 'bg-surface border-border-hairline text-ink-primary hover:border-slate-300';
                              let statusBadge = (
                                <span className="text-[11px] font-medium text-ink-muted flex items-center gap-1">
                                  <span className="w-1.5 h-1.5 rounded-full bg-slate-300 shrink-0" />
                                  <span>Chưa học</span>
                                </span>
                              );

                              if (cell.status === 'Pass') {
                                cardBg = 'bg-status-completed-bg/70 border-status-completed-border text-ink-primary hover:border-emerald-400';
                                statusBadge = (
                                  <span className="text-[11px] font-semibold text-status-completed flex items-center gap-1">
                                    <CheckCircle2 className="w-3 h-3 shrink-0" />
                                    <span>Pass{hasMark ? ` (${cell.mark})` : ''}</span>
                                  </span>
                                );
                              } else if (cell.status === 'Pass lại') {
                                cardBg = 'bg-status-exempt-bg/70 border-status-exempt-border text-ink-primary hover:border-teal-400';
                                statusBadge = (
                                  <span className="text-[11px] font-semibold text-status-exempt flex items-center gap-1">
                                    <CheckCircle2 className="w-3 h-3 shrink-0" />
                                    <span>Pass lại{hasMark ? ` (${cell.mark})` : ''}</span>
                                  </span>
                                );
                              } else if (cell.status === 'Studying') {
                                cardBg = 'bg-status-studying-bg/80 border-status-studying-border text-ink-primary hover:border-sky-400';
                                statusBadge = (
                                  <span className="text-[11px] font-semibold text-status-studying flex items-center gap-1">
                                    <RotateCw className="w-3 h-3 shrink-0" />
                                    <span>Studying</span>
                                  </span>
                                );
                              } else if (cell.status === 'Fail') {
                                cardBg = 'bg-status-failed-bg border-status-failed-border text-ink-primary hover:border-rose-400';
                                statusBadge = (
                                  <span className="text-[11px] font-semibold text-status-failed flex items-center gap-1">
                                    <AlertCircle className="w-3 h-3 shrink-0" />
                                    <span>Fail{hasMark ? ` (${cell.mark})` : ''}</span>
                                  </span>
                                );
                              } else if (cell.status === 'Không có lịch') {
                                cardBg = 'bg-status-failed-bg/80 border-status-failed-border border-dashed text-ink-primary hover:border-rose-400';
                                statusBadge = (
                                  <span className="text-[11px] font-semibold text-status-failed flex items-center gap-1">
                                    <AlertCircle className="w-3 h-3 shrink-0" />
                                    <span>Không có lịch</span>
                                  </span>
                                );
                              } else if (cell.status === 'Chưa ĐK') {
                                cardBg = 'bg-surface border-dashed border-slate-300 text-ink-secondary hover:border-slate-400';
                                statusBadge = (
                                  <span className="text-[11px] font-medium text-ink-muted flex items-center gap-1">
                                    <span className="w-1.5 h-1.5 rounded-full bg-slate-300 shrink-0" />
                                    <span>Chưa ĐK</span>
                                  </span>
                                );
                              } else if (isElective && cleanCode === 'ELECTIVE') {
                                cardBg = 'bg-surface border-dashed border-purple-300 text-ink-primary hover:border-purple-400';
                                statusBadge = (
                                  <span className="text-[11px] font-medium text-status-elective flex items-center gap-1">
                                    <span className="w-1.5 h-1.5 rounded-full bg-purple-400 shrink-0" />
                                    <span>Chưa học</span>
                                  </span>
                                );
                              }

                              const tooltip = `${cell.courseCode} - ${displayName}\nNhóm môn: ${cell.group}\nTrạng thái: ${cell.status}${
                                cell.customTag ? `\nLưu ý: ${cell.customTag}` : ''
                              }${hasMark ? `\nĐiểm: ${cell.mark}` : ''}\nKỳ thực tế: ${
                                cell.actualTerm || (cell.status.includes('Chưa') ? 'Chưa đăng ký' : '—')
                              }\nKỳ mapping: ${cell.mappingTerm || '—'}${
                                cell.isOutOfSequence ? '\n(Học lệch kỳ so với mapping)' : ''
                              }`;

                              return (
                                <button
                                  key={cIdx}
                                  type="button"
                                  onClick={() => onSelectCourse(cell.courseCode, term, isElective)}
                                  title={tooltip}
                                  className={`w-full text-left p-2.5 rounded-[var(--radius-md)] border shadow-(--shadow-card) transition-all cursor-pointer relative group ${cardBg} ${
                                    isDimmed ? 'opacity-30' : 'opacity-100 hover:shadow-(--shadow-elevated)'
                                  }`}
                                >
                                  {/* Course Code & Indicators */}
                                  <div className="flex items-center justify-between gap-1 mb-1">
                                    <span className="font-mono text-xs font-bold tracking-tight truncate">
                                      {cell.courseCode}
                                    </span>
                                    <div className="flex items-center gap-1 shrink-0">
                                      {cell.group === 'Core' && (
                                        <span className="text-[11px] font-semibold text-status-studying bg-status-studying-bg px-1.5 py-0.5 rounded-[var(--radius-sm)] border border-status-studying-border leading-none">
                                          Core
                                        </span>
                                      )}
                                      {cell.group === 'Major' && (
                                        <span className="text-[11px] font-semibold text-status-completed bg-status-completed-bg px-1.5 py-0.5 rounded-[var(--radius-sm)] border border-status-completed-border leading-none">
                                          Major
                                        </span>
                                      )}
                                      {cell.group === 'OJT' && (
                                        <span className="text-[11px] font-semibold text-status-warning bg-status-warning-bg px-1.5 py-0.5 rounded-[var(--radius-sm)] border border-status-warning-border leading-none">
                                          OJT
                                        </span>
                                      )}
                                      {cell.group === 'Elective' && (
                                        <span className="text-[11px] font-semibold text-status-elective bg-status-elective-bg px-1.5 py-0.5 rounded-[var(--radius-sm)] border border-status-elective-border leading-none">
                                          Elect
                                        </span>
                                      )}
                                      {cell.isOutOfSequence && (
                                        <span
                                          className="text-[11px] font-bold text-status-warning bg-status-warning-bg px-1 py-0.5 rounded-[var(--radius-sm)] border border-status-warning-border leading-none"
                                          title={`Học lệch kỳ so với mapping chuẩn (${cell.mappingTerm || 'kỳ khác'})`}
                                        >
                                          *
                                        </span>
                                      )}
                                    </div>
                                  </div>

                                  {/* Course Name */}
                                  {cleanCode !== 'ELECTIVE' ? (
                                    <p
                                      className="text-[11px] text-ink-secondary line-clamp-2 leading-snug font-medium"
                                      title={displayName}
                                    >
                                      {displayName}
                                    </p>
                                  ) : (
                                    <p className="text-[11px] text-ink-muted italic line-clamp-2 leading-snug">
                                      Môn tự chọn (Elective)
                                    </p>
                                  )}

                                  {/* Bottom Row: Status badge & CPS */}
                                  <div className="mt-2 pt-1.5 border-t border-border-hairline/70 flex items-center justify-between gap-1 text-[11px]">
                                    {statusBadge}
                                    <span className="font-mono tabular-nums text-ink-muted font-semibold shrink-0">
                                      {cps}
                                    </span>
                                  </div>
                                </button>
                              );
                            })
                          )}
                        </div>
                      </div>
                    );
                  })}

                  {/* Unassigned / No schedule column if applicable */}
                  {actualGridData.unassignedCells.length > 0 && (
                    <div className="w-[168px] sm:w-[176px] shrink-0 rounded-[var(--radius-lg)] p-2.5 border border-status-failed-border bg-status-failed-bg/40 flex flex-col">
                      <div className="pb-2 mb-2.5 border-b border-status-failed-border text-center">
                        <span className="text-xs font-bold text-status-failed block">
                          Không có lịch
                        </span>
                        <span className="text-[11px] text-status-failed font-mono font-medium block">
                          ({actualGridData.unassignedCells.length} môn)
                        </span>
                      </div>
                      <div className="space-y-2 flex-1">
                        {actualGridData.unassignedCells.map((cell, cIdx) => {
                          const cleanCode = cell.courseCode.toUpperCase();
                          const catalogInfo = courseCatalog.get(cleanCode);
                          const displayName = cell.courseName || catalogInfo?.name || cleanCode;
                          const isOjt = cell.group === 'OJT' || cleanCode.startsWith('OJT');
                          const cps = isOjt ? '25 cps' : (catalogInfo?.cps ? `${catalogInfo.cps} cps` : '12.5 cps');

                          return (
                            <button
                              key={cIdx}
                              type="button"
                              onClick={() => onSelectCourse(cell.courseCode, undefined, cell.group === 'Elective')}
                              className="w-full text-left p-2.5 rounded-[var(--radius-md)] border border-dashed border-status-failed-border bg-surface text-ink-primary shadow-(--shadow-card) hover:border-rose-400 transition-colors cursor-pointer relative group"
                              title={`${cell.courseCode} - ${displayName}\nKhông có lịch mở môn phù hợp`}
                            >
                              <div className="flex items-center justify-between gap-1 mb-1">
                                <span className="font-mono text-xs font-bold tracking-tight text-status-failed">
                                  {cell.courseCode}
                                </span>
                                {cell.group === 'Core' && (
                                  <span className="text-[11px] font-semibold text-status-studying bg-status-studying-bg px-1.5 py-0.5 rounded-[var(--radius-sm)] border border-status-studying-border leading-none">
                                    Core
                                  </span>
                                )}
                                {cell.group === 'Major' && (
                                  <span className="text-[11px] font-semibold text-status-completed bg-status-completed-bg px-1.5 py-0.5 rounded-[var(--radius-sm)] border border-status-completed-border leading-none">
                                    Major
                                  </span>
                                )}
                                {cell.group === 'OJT' && (
                                  <span className="text-[11px] font-semibold text-status-warning bg-status-warning-bg px-1.5 py-0.5 rounded-[var(--radius-sm)] border border-status-warning-border leading-none">
                                    OJT
                                  </span>
                                )}
                                {cell.group === 'Elective' && (
                                  <span className="text-[11px] font-semibold text-status-elective bg-status-elective-bg px-1.5 py-0.5 rounded-[var(--radius-sm)] border border-status-elective-border leading-none">
                                    Elect
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-ink-secondary line-clamp-2 leading-snug font-medium" title={displayName}>
                                {displayName}
                              </p>
                              <div className="mt-2 pt-1.5 border-t border-status-failed-border/60 flex items-center justify-between text-[11px]">
                                <span className="font-semibold text-status-failed flex items-center gap-1">
                                  <AlertCircle className="w-3 h-3 shrink-0" />
                                  <span>Không có lịch</span>
                                </span>
                                <span className="font-mono tabular-nums text-ink-muted font-semibold shrink-0">
                                  {cps}
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* Footer Info of Matrix */}
      <div className="p-4 bg-surface-subtle/60 border-t border-border-hairline flex flex-wrap items-center justify-between gap-3 text-xs text-ink-secondary">
        <div className="flex items-center gap-2">
          <span>Quy tắc:</span>
          <strong className="text-ink-primary">
            {matrixViewMode === 'intake-matrix'
              ? 'Môn đang học (Studying) được coi như sẽ Pass khi đánh giá điều kiện tiên quyết.'
              : 'Lộ trình thực tế (bảng điểm) & dự kiến (xếp tự động theo sequence mapping từ kỳ hiện tại +1).'}
          </strong>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          {matrixViewMode === 'actual-grid' && actualGridData && (
            <div className="flex items-center gap-1.5">
              <span className="text-ink-muted">Số kỳ hiển thị:</span>
              <span className="font-semibold px-2 py-0.5 rounded-[var(--radius-sm)] text-[11px] bg-status-studying-bg text-status-studying border border-status-studying-border font-mono tabular-nums">
                {actualGridData.continuousTerms.length} kỳ (Kỳ 1 – Kỳ {actualGridData.continuousTerms.length})
              </span>
            </div>
          )}
          {matrixViewMode === 'intake-matrix' && selectedMinor !== 'NONE' && (
            <div className="flex items-center gap-1.5">
              <span className="text-ink-muted">Minor:</span>
              <span className="font-semibold px-2 py-0.5 rounded-[var(--radius-sm)] text-[11px] bg-status-ne-bg text-status-ne border border-status-ne-border">
                {getMinorDefinition(selectedMinor, availableMinors)?.name || selectedMinor}
                {minorAssignedSlots.size > 0 ? ` (${minorAssignedSlots.size} môn đã gán)` : ''}
              </span>
            </div>
          )}
          <div className="flex items-center gap-1.5">
            <span className="text-ink-muted">Lộ trình:</span>
            <span
              className={`font-semibold px-2 py-0.5 rounded-[var(--radius-sm)] text-[11px] border ${
                isOjtActive
                  ? 'bg-status-warning-bg text-status-warning border-status-warning-border'
                  : 'bg-status-elective-bg text-status-elective border-status-elective-border'
              }`}
            >
              {isOjtActive ? 'OJT thực tập (25 CPS)' : 'Thay bằng 2 môn Elective (2 × 12.5 CPS)'}
            </span>
          </div>
          <div>
            <span>CPS tích lũy:</span>{' '}
            <strong className="text-ink-primary font-mono tabular-nums">
              {profile.totalEarnedCPS.toFixed(1)} / 300 CPS chuẩn
              {profile.totalStudyingCPS > 0 ? ` + ${profile.totalStudyingCPS.toFixed(1)} CPS studying` : ''}
            </strong>
            <span className="text-ink-muted ml-1">(Chỉ tính Core + Major + Elective · GC/VOV = 0 CPS)</span>
          </div>
        </div>
      </div>
    </div>
  );
};
