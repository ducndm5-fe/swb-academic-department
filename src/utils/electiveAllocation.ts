import {
  TermSequence,
  IntakeBlock,
  StudentTranscriptProfile,
  TranscriptEntry,
  ExemptionEntry,
  SheetMapping,
  CourseInfo,
} from '../types';
import { normalizeTermToIntakeCode } from './mappingRules';
import { isOjtCourse } from './ojtRules';
import { checkCourseOfferingInTerm } from './courseOffering';
import { formatSemester } from './formatSemester';

/**
 * Computes the set of course codes already placed explicitly in activeTerms.
 * Ignores empty strings and 'ELECTIVE' placeholder slots.
 */
export function computePlacedCodes(activeTerms: TermSequence[]): Set<string> {
  const placed = new Set<string>();
  if (!activeTerms) return placed;
  for (const term of activeTerms) {
    for (const c of term.courses) {
      const clean = (c || '').trim().toUpperCase();
      if (clean && clean !== 'ELECTIVE') {
        placed.add(clean);
      }
    }
  }
  return placed;
}

/**
 * Pure function to allocate elective units taken from student's profile into vacant 'Elective' slots.
 *
 * Rules:
 * 1. candidateElectives excludes courses in fixedCoursesInBlock, OJT courses, and placedCodes (courses already explicitly placed in activeTerms).
 * 2. Pass 1: Matches candidate electives to 'Elective' slots by exact semester (subject_semester vs termName).
 * 3. Pass 2: Fills remaining vacant 'Elective' slots with remaining candidates chronologically.
 * 4. Ensures any course placed elsewhere in activeTerms is NEVER allocated to an 'Elective' slot.
 */
export function computeElectiveAllocation(
  activeTerms: TermSequence[],
  currentBlock: IntakeBlock | null,
  profile: StudentTranscriptProfile,
  isOjtActive: boolean = true
): Map<string, TranscriptEntry> {
  if (!currentBlock || !activeTerms || activeTerms.length === 0) {
    return new Map<string, TranscriptEntry>();
  }

  // 1. Identify courses already explicitly placed in activeTerms
  const placedCodes = computePlacedCodes(activeTerms);

  // 2. Identify fixed core/major course codes in currentBlock
  const fixedCoursesInBlock = new Set<string>();
  currentBlock.terms.forEach((term) => {
    term.courses.forEach((c) => {
      const clean = c.trim().toUpperCase();
      if (clean !== 'ELECTIVE') {
        if (!isOjtActive && isOjtCourse(clean)) {
          return;
        }
        fixedCoursesInBlock.add(clean);
      }
    });
  });

  const allocation = new Map<string, TranscriptEntry>();
  const usedElectives = new Set<string>();

  // 3. Collect candidate electives:
  // Must NOT be in fixedCoursesInBlock, must NOT be in placedCodes, must NOT be OJT
  const candidateElectives: TranscriptEntry[] = [];
  const seenCodes = new Set<string>();

  (profile.electiveUnitsTaken || []).forEach((e) => {
    const code = e.unit_code.toUpperCase();
    if (
      !fixedCoursesInBlock.has(code) &&
      !placedCodes.has(code) &&
      !seenCodes.has(code) &&
      !isOjtCourse(code)
    ) {
      candidateElectives.push(e);
      seenCodes.add(code);
    }
  });

  (profile.transcripts || []).forEach((t) => {
    const code = t.unit_code.toUpperCase();
    const cat = (t.category || '').toUpperCase();
    const s = (t.status || '').toLowerCase();
    const isEligibleStatus = s === 'pass' || s === 'transfer' || s === 'studying';
    if (
      isEligibleStatus &&
      cat !== 'GC' &&
      !code.startsWith('GC') &&
      !code.startsWith('VOV') &&
      !fixedCoursesInBlock.has(code) &&
      !placedCodes.has(code) &&
      !seenCodes.has(code) &&
      !isOjtCourse(code)
    ) {
      candidateElectives.push(t);
      seenCodes.add(code);
    }
  });

  // Pass 1: Match by exact semester
  activeTerms.forEach((term, tIdx) => {
    term.courses.forEach((courseCode, cIdx) => {
      if (courseCode.trim().toLowerCase() === 'elective') {
        const slotKey = `${tIdx}-${cIdx}`;
        const termNormalized = normalizeTermToIntakeCode(term.termName);

        const matchedByTerm = candidateElectives.find((e) => {
          const eCode = e.unit_code.toUpperCase();
          if (usedElectives.has(eCode) || placedCodes.has(eCode)) return false;
          const eSemNorm = normalizeTermToIntakeCode(e.subject_semester);
          return eSemNorm && termNormalized && eSemNorm.toLowerCase() === termNormalized.toLowerCase();
        });

        if (matchedByTerm) {
          allocation.set(slotKey, matchedByTerm);
          usedElectives.add(matchedByTerm.unit_code.toUpperCase());
        }
      }
    });
  });

  // Pass 2: Fill remaining elective slots with remaining candidate electives chronologically
  activeTerms.forEach((term, tIdx) => {
    term.courses.forEach((courseCode, cIdx) => {
      if (courseCode.trim().toLowerCase() === 'elective') {
        const slotKey = `${tIdx}-${cIdx}`;
        if (!allocation.has(slotKey)) {
          const nextAvailable = candidateElectives.find((e) => {
            const eCode = e.unit_code.toUpperCase();
            return !usedElectives.has(eCode) && !placedCodes.has(eCode);
          });
          if (nextAvailable) {
            allocation.set(slotKey, nextAvailable);
            usedElectives.add(nextAvailable.unit_code.toUpperCase());
          }
        }
      }
    });
  });

  return allocation;
}

/**
 * Pure function to allocate XM exemptions to remaining vacant 'Elective' slots.
 */
export function computeXmAllocation(
  activeTerms: TermSequence[],
  currentBlock: IntakeBlock | null,
  profile: StudentTranscriptProfile,
  electiveAllocation: Map<string, TranscriptEntry>
): Map<string, ExemptionEntry> {
  if (
    !currentBlock ||
    !activeTerms ||
    activeTerms.length === 0 ||
    !profile.xmExemptions ||
    profile.xmExemptions.length === 0
  ) {
    return new Map<string, ExemptionEntry>();
  }

  const placedCodes = computePlacedCodes(activeTerms);
  const allocation = new Map<string, ExemptionEntry>();
  const usedXmIndices = new Set<number>();

  // Pass 1: Try to match XM by recorded semester and year (e.g. Fall 2024 -> Sep-24)
  activeTerms.forEach((term, tIdx) => {
    term.courses.forEach((courseCode, cIdx) => {
      if (courseCode.trim().toLowerCase() === 'elective') {
        const slotKey = `${tIdx}-${cIdx}`;
        if (electiveAllocation.has(slotKey)) return;

        const termNormalized = normalizeTermToIntakeCode(term.termName);

        const matchedXmIdx = profile.xmExemptions.findIndex((xm, idx) => {
          if (usedXmIndices.has(idx)) return false;
          if (placedCodes.has(xm.subject_code.trim().toUpperCase())) return false;
          if (!xm.semester || !xm.year) return false;
          const xmTermStr = `${xm.semester}${xm.year}`;
          const xmNorm = normalizeTermToIntakeCode(xmTermStr);
          return xmNorm && termNormalized && xmNorm.toLowerCase() === termNormalized.toLowerCase();
        });

        if (matchedXmIdx >= 0) {
          allocation.set(slotKey, profile.xmExemptions[matchedXmIdx]);
          usedXmIndices.add(matchedXmIdx);
        }
      }
    });
  });

  // Pass 2: Fill remaining elective slots with remaining XM exemptions chronologically
  activeTerms.forEach((term, tIdx) => {
    term.courses.forEach((courseCode, cIdx) => {
      if (courseCode.trim().toLowerCase() === 'elective') {
        const slotKey = `${tIdx}-${cIdx}`;
        if (!electiveAllocation.has(slotKey) && !allocation.has(slotKey)) {
          const nextXmIdx = profile.xmExemptions.findIndex((xm, idx) => {
            if (usedXmIndices.has(idx)) return false;
            if (placedCodes.has(xm.subject_code.trim().toUpperCase())) return false;
            return true;
          });
          if (nextXmIdx >= 0) {
            allocation.set(slotKey, profile.xmExemptions[nextXmIdx]);
            usedXmIndices.add(nextXmIdx);
          }
        }
      }
    });
  });

  return allocation;
}

/**
 * Combined occupied elective slots for Minor evaluation (so Minor doesn't overwrite XM exemptions).
 */
export function computeCombinedOccupiedElectives(
  electiveAllocation: Map<string, TranscriptEntry>,
  xmAllocation: Map<string, ExemptionEntry>
): Map<string, any> {
  const map = new Map<string, any>(electiveAllocation);
  xmAllocation.forEach((xm, key) => {
    map.set(key, {
      unit_code: xm.subject_code,
      unit_name: xm.subject_name || 'Miễn Elective (XM)',
      category: 'ELECTIVE',
      credit_points: xm.number_credit,
      status: 'Pass',
    });
  });
  return map;
}

/**
 * Materializes dynamic Elective allocations (taken electives, XM exemptions, and Minor courses)
 * into explicit course codes inside activeTerms, leaving genuinely vacant slots as 'Elective'.
 * Pure function; never mutates the input array.
 */
export function materializeAllocation(
  activeTerms: TermSequence[],
  electiveAllocation?: Map<string, TranscriptEntry>,
  xmAllocation?: Map<string, ExemptionEntry>,
  minorAssignments?: Map<string, { courseCode: string }>
): TermSequence[] {
  if (!activeTerms) return [];
  return activeTerms.map((term, tIdx) => ({
    ...term,
    courses: term.courses.map((courseCode, cIdx) => {
      if ((courseCode || '').trim().toLowerCase() !== 'elective') {
        return courseCode;
      }
      const slotKey = `${tIdx}-${cIdx}`;
      const alloc = electiveAllocation?.get(slotKey);
      if (alloc && alloc.unit_code && alloc.unit_code.trim()) {
        return alloc.unit_code.trim().toUpperCase();
      }
      const xm = xmAllocation?.get(slotKey);
      if (xm && xm.subject_code && xm.subject_code.trim()) {
        return xm.subject_code.trim().toUpperCase();
      }
      const minor = minorAssignments?.get(slotKey);
      if (minor && minor.courseCode && minor.courseCode.trim()) {
        return minor.courseCode.trim().toUpperCase();
      }
      return 'Elective';
    }),
  }));
}

export interface DropParams {
  activeTerms: TermSequence[];
  draggedCourse: {
    courseCode: string;
    sourceTermIdx: number;
    sourceCourseIdx: number;
    isElective?: boolean;
  };
  targetTermIdx: number;
  targetCourseIdx?: number;
  electiveAllocation?: Map<string, TranscriptEntry>;
  xmAllocation?: Map<string, ExemptionEntry>;
  minorAssignments?: Map<string, { courseCode: string }>;
  sequenceSheets?: Map<string, SheetMapping>;
  sheetMapping?: SheetMapping | null;
  openCourses?: Set<string>;
  courseCatalog?: Map<string, CourseInfo>;
}

export interface DropResult {
  success: boolean;
  newTerms?: TermSequence[];
  alert?: {
    courseCode: string;
    courseName: string;
    termName: string;
    termIndex: number;
    offeredTerms: string[];
    reason?: string;
  };
  successMsg?: string;
}

/**
 * Pure function to execute a drag & drop operation on activeTerms.
 * Materializes allocated elective slots before reading source/target slots,
 * supports dragging empty 'Elective' slots with swap & offering checks,
 * prevents duplicate courses, preserves total course count, and always returns
 * an alert reason on failure.
 */
export function performDrop(params: DropParams): DropResult {
  const {
    activeTerms,
    draggedCourse,
    targetTermIdx,
    targetCourseIdx,
    electiveAllocation,
    xmAllocation,
    minorAssignments,
    sequenceSheets,
    sheetMapping,
    openCourses,
    courseCatalog,
  } = params;

  if (!draggedCourse || !activeTerms || activeTerms.length === 0) {
    return {
      success: false,
      alert: {
        courseCode: (draggedCourse?.courseCode || 'ELECTIVE').trim().toUpperCase() || 'ELECTIVE',
        courseName: draggedCourse?.courseCode || 'Môn học',
        termName: '',
        termIndex: 0,
        offeredTerms: [],
        reason: 'Không có đủ dữ liệu lộ trình hoặc thẻ môn học để thực hiện kéo-thả.',
      },
    };
  }

  // Normalize allocated Elective/XM/Minor slots before inspecting source or target
  const workingTerms = materializeAllocation(
    activeTerms,
    electiveAllocation,
    xmAllocation,
    minorAssignments
  );

  const { courseCode, sourceTermIdx, sourceCourseIdx } = draggedCourse;
  const cleanDragged = (courseCode || '').trim().toUpperCase();

  const sourceTermRef = workingTerms[sourceTermIdx];
  const targetTermRef = workingTerms[targetTermIdx];

  if (!sourceTermRef || !targetTermRef) {
    return {
      success: false,
      alert: {
        courseCode: cleanDragged || 'ELECTIVE',
        courseName: cleanDragged === 'ELECTIVE' ? 'Ô Elective trống' : (courseCatalog?.get(cleanDragged)?.name || cleanDragged || 'Môn học'),
        termName: targetTermRef?.termName || sourceTermRef?.termName || '',
        termIndex: targetTermRef?.termIndex ?? sourceTermRef?.termIndex ?? 0,
        offeredTerms: [],
        reason: 'Không tìm thấy học kỳ nguồn hoặc học kỳ đích.',
      },
    };
  }

  if (
    sourceCourseIdx < 0 ||
    sourceCourseIdx >= sourceTermRef.courses.length ||
    (targetCourseIdx !== undefined && (targetCourseIdx < 0 || targetCourseIdx >= targetTermRef.courses.length))
  ) {
    return {
      success: false,
      alert: {
        courseCode: cleanDragged || 'ELECTIVE',
        courseName: cleanDragged === 'ELECTIVE' ? 'Ô Elective trống' : (courseCatalog?.get(cleanDragged)?.name || cleanDragged || 'Môn học'),
        termName: targetTermRef.termName,
        termIndex: targetTermRef.termIndex,
        offeredTerms: [],
        reason: 'Vị trí ô môn học nguồn hoặc đích không hợp lệ.',
      },
    };
  }

  if (!cleanDragged) {
    return {
      success: false,
      alert: {
        courseCode: 'ELECTIVE',
        courseName: 'Môn học không xác định',
        termName: targetTermRef.termName,
        termIndex: targetTermRef.termIndex,
        offeredTerms: [],
        reason: 'Không xác định được mã môn học đang kéo.',
      },
    };
  }

  const isDraggingEmptyElective = cleanDragged === 'ELECTIVE';

  // Dropping into the exact same position in the same term
  if (sourceTermIdx === targetTermIdx && targetCourseIdx === sourceCourseIdx) {
    const cInfo = courseCatalog?.get(cleanDragged);
    return {
      success: false,
      alert: {
        courseCode: cleanDragged,
        courseName: isDraggingEmptyElective ? 'Ô Elective trống' : (cInfo?.name || cleanDragged),
        termName: targetTermRef.termName,
        termIndex: targetTermRef.termIndex,
        offeredTerms: [],
        reason: `${isDraggingEmptyElective ? 'Ô Elective trống' : `Môn ${cleanDragged}`} đang nằm ở đúng vị trí này trong Kỳ ${targetTermRef.termIndex} (${formatSemester(targetTermRef.termName)}).`,
      },
    };
  }

  // Dropping onto the container of the same term without targeting another slot
  if (sourceTermIdx === targetTermIdx && targetCourseIdx === undefined) {
    const cInfo = courseCatalog?.get(cleanDragged);
    return {
      success: false,
      alert: {
        courseCode: cleanDragged,
        courseName: isDraggingEmptyElective ? 'Ô Elective trống' : (cInfo?.name || cleanDragged),
        termName: targetTermRef.termName,
        termIndex: targetTermRef.termIndex,
        offeredTerms: [],
        reason: `Ô đang nằm trong Kỳ ${targetTermRef.termIndex} (${formatSemester(targetTermRef.termName)}). Vui lòng kéo sang kỳ khác hoặc thả trực tiếp lên một ô cụ thể để hoán đổi.`,
      },
    };
  }

  // Clone materialized terms
  const newTerms: TermSequence[] = workingTerms.map((t) => ({
    ...t,
    courses: [...t.courses],
  }));

  const sourceTerm = newTerms[sourceTermIdx];
  const targetTermObj = newTerms[targetTermIdx];

  // Branch A: Dragging an EMPTY 'Elective' placeholder slot
  if (isDraggingEmptyElective) {
    if (sourceTermIdx === targetTermIdx) {
      // targetCourseIdx is guaranteed defined & !== sourceCourseIdx here
      const targetSlotCode = targetTermObj.courses[targetCourseIdx!];
      const otherClean = (targetSlotCode || '').trim().toUpperCase();
      if (!otherClean || otherClean === 'ELECTIVE') {
        return {
          success: false,
          alert: {
            courseCode: 'ELECTIVE',
            courseName: 'Ô Elective trống',
            termName: targetTermRef.termName,
            termIndex: targetTermRef.termIndex,
            offeredTerms: [],
            reason: 'Cả vị trí nguồn và vị trí đích đều là ô Elective trống, không có thay đổi nào.',
          },
        };
      }
      // Swap within same term: target course <-> empty Elective
      targetTermObj.courses[targetCourseIdx!] = 'Elective';
      sourceTerm.courses[sourceCourseIdx] = targetSlotCode;

      return {
        success: true,
        newTerms,
        successMsg: `Đã hoán đổi ô Elective trống với môn ${otherClean} trong Kỳ ${targetTermRef.termIndex} (${formatSemester(targetTermRef.termName)})`,
      };
    }

    // Moving empty 'Elective' across different terms
    if (targetCourseIdx !== undefined) {
      const targetSlotCode = targetTermObj.courses[targetCourseIdx];
      const otherClean = (targetSlotCode || '').trim().toUpperCase();

      if (!otherClean || otherClean === 'ELECTIVE') {
        return {
          success: false,
          alert: {
            courseCode: 'ELECTIVE',
            courseName: 'Ô Elective trống',
            termName: targetTermRef.termName,
            termIndex: targetTermRef.termIndex,
            offeredTerms: [],
            reason: 'Cả vị trí nguồn và vị trí đích đều là ô Elective trống, không cần hoán đổi.',
          },
        };
      }

      // Verify target course can be offered in sourceTerm
      const otherCheck = checkCourseOfferingInTerm(
        otherClean,
        sourceTerm.termName,
        sequenceSheets,
        sheetMapping,
        openCourses
      );

      if (!otherCheck.isOffered) {
        const otherInfo = courseCatalog?.get(otherClean);
        return {
          success: false,
          alert: {
            courseCode: otherClean,
            courseName: otherInfo?.name || otherClean,
            termName: sourceTerm.termName,
            termIndex: sourceTerm.termIndex,
            offeredTerms: otherCheck.offeredTerms,
            reason: `Không thể hoán đổi ô Elective trống: Môn ${otherClean} không được mở ở Kỳ ${sourceTerm.termIndex} (${formatSemester(sourceTerm.termName)}).`,
          },
        };
      }

      // Swap target course into sourceTerm and empty Elective into targetTerm
      targetTermObj.courses[targetCourseIdx] = 'Elective';
      sourceTerm.courses[sourceCourseIdx] = targetSlotCode;

      return {
        success: true,
        newTerms,
        successMsg: `Đã hoán đổi ô Elective trống (Kỳ ${sourceTerm.termIndex}) với môn ${otherClean} (Kỳ ${targetTermObj.termIndex})`,
      };
    } else {
      // Dropped empty 'Elective' onto another term column container -> move the empty slot to target term
      sourceTerm.courses.splice(sourceCourseIdx, 1);
      targetTermObj.courses.push('Elective');

      return {
        success: true,
        newTerms,
        successMsg: `Đã chuyển ô Elective trống sang Kỳ ${targetTermRef.termIndex} (${formatSemester(targetTermRef.termName)})`,
      };
    }
  }

  // Branch B: Dragging a concrete course (Core, Major, OJT, or materialized Elective/XM/Minor)
  // 1. Duplicate Prevention across workingTerms (other than source slot)
  let existingLocation: { termIndex: number; termName: string } | null = null;

  for (let t = 0; t < workingTerms.length; t++) {
    const term = workingTerms[t];
    for (let c = 0; c < term.courses.length; c++) {
      if (t === sourceTermIdx && c === sourceCourseIdx) continue;

      const slotCode = (term.courses[c] || '').trim().toUpperCase();
      if (slotCode === cleanDragged) {
        existingLocation = { termIndex: term.termIndex, termName: term.termName };
        break;
      }
    }
    if (existingLocation) break;
  }

  if (existingLocation) {
    const cInfo = courseCatalog?.get(cleanDragged);
    return {
      success: false,
      alert: {
        courseCode: cleanDragged,
        courseName: cInfo?.name || cleanDragged,
        termName: targetTermRef.termName,
        termIndex: targetTermRef.termIndex,
        offeredTerms: [],
        reason: `Môn học ${cleanDragged} đã tồn tại trong lộ trình ở Kỳ ${existingLocation.termIndex} (${formatSemester(existingLocation.termName)}). Không thể xếp trùng môn vào lộ trình.`,
      },
    };
  }

  if (sourceTermIdx === targetTermIdx) {
    // Reorder by 1-to-1 swap within the same term (preserves other slots' positions)
    const targetSlotCode = targetTermObj.courses[targetCourseIdx!];
    targetTermObj.courses[targetCourseIdx!] = cleanDragged;
    sourceTerm.courses[sourceCourseIdx] = targetSlotCode;
  } else {
    // 2. Verify offering of dragged course in target term
    const offeringCheck = checkCourseOfferingInTerm(
      cleanDragged,
      targetTermRef.termName,
      sequenceSheets,
      sheetMapping,
      openCourses
    );

    if (!offeringCheck.isOffered) {
      const cInfo = courseCatalog?.get(cleanDragged);
      return {
        success: false,
        alert: {
          courseCode: cleanDragged,
          courseName: cInfo?.name || cleanDragged,
          termName: targetTermRef.termName,
          termIndex: targetTermRef.termIndex,
          offeredTerms: offeringCheck.offeredTerms,
          reason: offeringCheck.reason,
        },
      };
    }

    // Moving between different terms
    if (targetCourseIdx !== undefined) {
      const targetSlotCode = targetTermObj.courses[targetCourseIdx];
      const isTargetEmptyElective = !targetSlotCode || targetSlotCode.trim().toLowerCase() === 'elective';

      if (isTargetEmptyElective) {
        // Swap with empty Elective slot (1-to-1 replacement)
        targetTermObj.courses[targetCourseIdx] = cleanDragged;
        sourceTerm.courses[sourceCourseIdx] = 'Elective';
      } else {
        // Dropped on another course (fixed or materialized Elective/XM/Minor): Check swap offering
        const otherClean = targetSlotCode.trim().toUpperCase();
        const otherCheck = checkCourseOfferingInTerm(
          otherClean,
          sourceTerm.termName,
          sequenceSheets,
          sheetMapping,
          openCourses
        );

        if (!otherCheck.isOffered) {
          const otherInfo = courseCatalog?.get(otherClean);
          return {
            success: false,
            alert: {
              courseCode: otherClean,
              courseName: otherInfo?.name || otherClean,
              termName: sourceTerm.termName,
              termIndex: sourceTerm.termIndex,
              offeredTerms: otherCheck.offeredTerms,
              reason: `Không thể hoán đổi: Môn ${otherClean} không được mở ở Kỳ ${sourceTerm.termIndex} (${formatSemester(sourceTerm.termName)}).`,
            },
          };
        }

        // Swap both courses
        targetTermObj.courses[targetCourseIdx] = cleanDragged;
        sourceTerm.courses[sourceCourseIdx] = targetSlotCode;
      }
    } else {
      // Dropped on term column container
      const firstElectiveIdx = targetTermObj.courses.findIndex((c) => c.trim().toLowerCase() === 'elective');
      if (firstElectiveIdx >= 0) {
        targetTermObj.courses[firstElectiveIdx] = cleanDragged;
        sourceTerm.courses[sourceCourseIdx] = 'Elective';
      } else {
        // Move course without creating extra slots so total course count remains invariant
        sourceTerm.courses.splice(sourceCourseIdx, 1);
        targetTermObj.courses.push(cleanDragged);
      }
    }
  }

  const cInfo = courseCatalog?.get(cleanDragged);
  return {
    success: true,
    newTerms,
    successMsg: `Đã chuyển môn ${cleanDragged}${cInfo ? ` (${cInfo.name})` : ''} sang Kỳ ${targetTermRef.termIndex} (${formatSemester(targetTermRef.termName)})`,
  };
}
