/**
 * Prerequisite (Requisite) Evaluation Engine
 * Swinburne Vietnam (Da Nang)
 * 
 * Rules:
 * 1. "Studying (hoặc Enrolled / In Progress) được giả định là sẽ Pass khi đánh giá điều kiện tiên quyết (ghi chú rõ trên UI)"
 * 2. "Áp dụng cho cả 2 loại điều kiện:
 *     - Điều kiện môn học (UNIT): môn đang Studying được tính như đã Pass
 *     - Điều kiện tín chỉ (CPS): cộng thêm CPS của các môn đang Studying (effectiveCPS = earnedCPS + studyingCPS)
 * 3. "Không thay đổi số CPS thực tế hiển thị trên hồ sơ sinh viên (earnedCPS và studyingCPS giữ riêng)"
 * 4. Supports (P) UNIT, (P) UNIT1 OR UNIT2, (P) xx cps, (P) xx cps AND UNIT, (Concurrent-Req) UNIT, AND/OR
 */

import { EligibilityEvaluation, PrerequisiteCriterion } from '../types';

export interface PrerequisiteContext {
  student?: {
    course_intake?: string;
    major_intake?: string;
    curriculum?: string;
    student_code?: string;
  } | null;
  sheetCode?: string | null;
}

export function evaluatePrerequisites(
  unitCode: string,
  rawRequisiteStr: string | undefined | null,
  completedUnits: Set<string>,
  studyingUnits: Set<string>,
  failedUnits: Set<string>,
  earnedCPS: number,
  courseCatalog?: Map<string, { name: string }>,
  studyingCPS: number = 0,
  context?: PrerequisiteContext
): EligibilityEvaluation {
  const code = unitCode.toUpperCase();
  const rawReq = (rawRequisiteStr || '').trim();

  const alreadyPassed = completedUnits.has(code);
  const isStudying = studyingUnits.has(code);
  const hasFailedBefore = failedUnits.has(code);

  // If student already passed or is studying, they are either done or in-flight
  if (!rawReq || rawReq.toLowerCase() === 'none' || rawReq.toLowerCase() === 'no') {
    return {
      rawRequisites: rawReq || 'None',
      isEligible: true,
      alreadyPassed,
      isStudying,
      hasFailedBefore,
      criteria: [
        {
          type: 'OTHER',
          label: 'Môn học không yêu cầu điều kiện tiên quyết',
          requiredValue: 'None',
          currentValue: 'Thỏa mãn',
          isSatisfied: true,
        },
      ],
      summaryMessage: alreadyPassed
        ? 'Đã hoàn thành môn học'
        : isStudying
        ? 'Đang theo học kỳ này'
        : 'Đủ điều kiện đăng ký (Không có tiên quyết)',
    };
  }

  // Parse condition clauses
  // Example strings:
  // - "(P) 50 cps"
  // - "(P) 100 cps AND COS10009"
  // - "(P) COS10009 OR COS10005 OR COS10026"
  // - "(P) COS20007 AND 150 cps"
  // - "(Concurrent-Req) COS10009"
  // - "(P) MDA10018 OR JOU10007 AND MDA10001 AND (Concurrent-Req) COM10007 OR PUB20002 OR PUB10001"

  const criteria: PrerequisiteCriterion[] = [];
  let isOverallEligible = true;

  // Extract concurrent reqs if present
  // Matches "(Concurrent-Req) UNIT1 OR UNIT2..." up to next clause boundary or string end
  const concurrentRegex = /\(Concurrent-Req\)\s+([A-Za-z0-9\sORor]+?)(?=(?:\s+AND\s+|\s*\(P\)|\s*\(Concurrent-Req\)|\s*$))/gi;
  let concurrentMatch: RegExpExecArray | null;

  while ((concurrentMatch = concurrentRegex.exec(rawReq)) !== null) {
    const concurrentClause = concurrentMatch[1].trim();
    if (!concurrentClause) continue;

    // parse units inside concurrent clause
    const cUnits = concurrentClause.split(/\s+(?:OR|or)\s+/).map((u) => u.trim().toUpperCase());
    
    // Check satisfaction: Pass or Studying (assumed Pass)
    const isConcurrentSatisfied = cUnits.some(
      (u) => completedUnits.has(u) || studyingUnits.has(u)
    );
    const anyPassed = cUnits.some((u) => completedUnits.has(u));
    const anyStudying = cUnits.some((u) => studyingUnits.has(u));

    const unitLabels = cUnits
      .map((u) => `${u}${courseCatalog?.get(u) ? ` (${courseCatalog.get(u)?.name})` : ''}`)
      .join(' HOẶC ');

    const currentValue = anyPassed
      ? 'Đã đạt (Pass/Transfer)'
      : anyStudying
      ? 'Đang học (Studying - tính như Pass)'
      : 'Chưa đăng ký / Chưa học';

    const statusNote = anyPassed
      ? 'Đã hoàn thành trước đó'
      : anyStudying
      ? 'Đang học (Studying - tính như Pass)'
      : 'Có thể học cùng kỳ hoặc đã đạt trước đó';

    criteria.push({
      type: 'CONCURRENT',
      label: `Học đồng thời hoặc tiên quyết (Concurrent-Req): ${unitLabels}`,
      requiredValue: cUnits.join(' / '),
      currentValue,
      isSatisfied: isConcurrentSatisfied,
      statusNote,
    });

    if (!isConcurrentSatisfied) isOverallEligible = false;
  }

  // Remove concurrent clauses from working text for (P) evaluation
  let workingText = rawReq
    .replace(/\(Concurrent-Req\)\s+[A-Za-z0-9\sORor]+?(?=(?:\s+AND\s+|\s*\(P\)|\s*\(Concurrent-Req\)|\s*$))/gi, '')
    .trim();

  // Clean all (P) prefixes across working text
  workingText = workingText.replace(/\(P\)\s*/gi, '').trim();

  // Clean dangling AND at ends or duplicate ANDs
  workingText = workingText
    .replace(/^(?:\s*AND\s*)+/i, '')
    .replace(/(?:\s*AND\s*)+$/i, '')
    .replace(/\s+AND\s+AND\s+/gi, ' AND ')
    .trim();

  if (workingText) {
    // Split by major AND clauses
    // E.g. "100 cps AND COS10009" -> ["100 cps", "COS10009"]
    // E.g. "COS20007 AND 150 cps" -> ["COS20007", "150 cps"]
    // E.g. "COS10009 OR COS10005 OR COS10026" -> ["COS10009 OR COS10005 OR COS10026"]
    const andClauses = workingText.split(/\s+AND\s+/i);

    for (const clause of andClauses) {
      let trimmedClause = clause.trim().replace(/^\(|\)$/g, '').trim();
      if (!trimmedClause) continue;

      // Check if this clause is a CPS requirement (e.g. "100 cps", "50 cps", "137.5 cps")
      const cpsMatch = trimmedClause.match(/^(\d+(?:\.\d+)?)\s*cps$/i);
      if (cpsMatch) {
        const requiredCPS = parseFloat(cpsMatch[1]);
        // NEW RULE: Effective CPS includes studying CPS (assumed Pass)
        const effectiveCPS = earnedCPS + (studyingCPS || 0);
        const satisfied = effectiveCPS >= requiredCPS;
        const reachedWithoutStudying = earnedCPS >= requiredCPS;

        let currentValue = `${earnedCPS} CPS`;
        let statusNote = '';

        if (satisfied) {
          if (reachedWithoutStudying) {
            currentValue = `${earnedCPS} CPS (Pass/Transfer)`;
            statusNote = `Đã đạt (${earnedCPS}/${requiredCPS} CPS)`;
          } else {
            currentValue = `${effectiveCPS} CPS (${earnedCPS} Pass + ${studyingCPS} Studying)`;
            statusNote = `Đã đạt (${effectiveCPS}/${requiredCPS} CPS – bao gồm môn đang Studying giả định Pass)`;
          }
        } else {
          const remaining = (requiredCPS - effectiveCPS).toFixed(1);
          if (studyingCPS > 0) {
            currentValue = `${effectiveCPS} CPS (${earnedCPS} Pass + ${studyingCPS} Studying)`;
            statusNote = `Còn thiếu ${remaining} CPS (đã tính cả môn đang Studying)`;
          } else {
            currentValue = `${earnedCPS} CPS`;
            statusNote = `Còn thiếu ${remaining} CPS`;
          }
        }

        criteria.push({
          type: 'CPS',
          label: `Tích lũy tối thiểu ${requiredCPS} CPS (Core + Major + Elective)`,
          requiredValue: `${requiredCPS} CPS`,
          currentValue,
          isSatisfied: satisfied,
          statusNote,
        });
        if (!satisfied) isOverallEligible = false;
        continue;
      }

      // Check if clause is a composite with OR, e.g. "BUS30031 OR 200 cps", "COS10009 OR COS10005 OR COS10026"
      if (trimmedClause.includes(' OR ') || trimmedClause.includes(' or ')) {
        const orParts = trimmedClause
          .split(/\s+OR\s+/i)
          .map((p) => p.trim().replace(/^\(|\)$/g, '').trim());
        let orSatisfied = false;
        let satisfiedByPass = false;
        let satisfiedByStudying = false;
        const subLabels: string[] = [];

        for (const part of orParts) {
          const partCpsMatch = part.match(/^(\d+(?:\.\d+)?)\s*cps$/i);
          if (partCpsMatch) {
            const reqCPS = parseFloat(partCpsMatch[1]);
            const effectiveCPS = earnedCPS + (studyingCPS || 0);
            const sat = effectiveCPS >= reqCPS;
            const reachedWithoutStudying = earnedCPS >= reqCPS;
            const note = sat
              ? (reachedWithoutStudying
                  ? `Đạt (${earnedCPS}/${reqCPS} CPS)`
                  : `Đạt (${effectiveCPS}/${reqCPS} CPS – bao gồm Studying)`)
              : (studyingCPS > 0
                  ? `Chưa đạt (${effectiveCPS}/${reqCPS} CPS – đã tính Studying)`
                  : `Chưa đạt (${earnedCPS}/${reqCPS} CPS)`);

            subLabels.push(`${reqCPS} CPS [${note}]`);
            if (sat) {
              orSatisfied = true;
              if (reachedWithoutStudying) {
                satisfiedByPass = true;
              } else {
                satisfiedByStudying = true;
              }
            }
          } else {
            const uCode = part.toUpperCase().replace(/^\(P\)\s*/i, '').replace(/^\(|\)$/g, '').trim();
            const isPassed = completedUnits.has(uCode);
            const isStudyingUnit = studyingUnits.has(uCode);
            // CRITICAL RULE: Studying counts as Pass for prerequisites
            const sat = isPassed || isStudyingUnit;
            const cName = courseCatalog?.get(uCode)?.name;
            const statusStr = isPassed
              ? 'Pass'
              : isStudyingUnit
              ? 'Đang học (Studying - tính như Pass)'
              : 'Chưa học';
            subLabels.push(`${uCode}${cName ? ` (${cName})` : ''} [${statusStr}]`);
            if (sat) {
              orSatisfied = true;
              if (isPassed) {
                satisfiedByPass = true;
              } else if (isStudyingUnit) {
                satisfiedByStudying = true;
              }
            }
          }
        }

        const currentValue = satisfiedByPass
          ? 'Đã đạt ít nhất một điều kiện (Pass)'
          : satisfiedByStudying
          ? 'Đang học (Studying - tính như Pass)'
          : 'Chưa thỏa mãn';

        const statusNote = satisfiedByPass
          ? 'Hoàn thành'
          : satisfiedByStudying
          ? 'Đang học (Studying - tính như Pass)'
          : 'Cần đạt ít nhất một trong các yêu cầu trên';

        criteria.push({
          type: 'UNIT',
          label: `Điều kiện một trong các môn (OR): ${subLabels.join('  HOẶC  ')}`,
          requiredValue: orParts.join(' HOẶC '),
          currentValue,
          isSatisfied: orSatisfied,
          statusNote,
        });

        if (!orSatisfied) isOverallEligible = false;
        continue;
      }

      // Check if clause is a degree/program requisite (e.g. "Bachelor of Media and Communication (Vietnam)")
      if (
        /Bachelor\s+of\s+Media\s+and\s+Communication/i.test(trimmedClause) ||
        /Media\s+and\s+Communication/i.test(trimmedClause)
      ) {
        const isMcmn =
          context?.sheetCode === 'MCMN-SM' ||
          context?.sheetCode === 'MCMN-PR' ||
          Boolean(context?.student?.course_intake && /Media\s+and\s+Communication/i.test(context.student.course_intake)) ||
          Boolean(context?.student?.major_intake && /Public\s+Relations|Social\s+Media/i.test(context.student.major_intake));

        const sat = isMcmn;
        criteria.push({
          type: 'OTHER',
          label: 'Ngành học yêu cầu: Bachelor of Media and Communication (Vietnam)',
          requiredValue: 'Bachelor of Media and Communication (Vietnam)',
          currentValue: sat
            ? 'Đạt (Sinh viên ngành Media and Communication)'
            : 'Chưa đạt (Yêu cầu sinh viên ngành MCMN-SM hoặc MCMN-PR)',
          isSatisfied: sat,
          statusNote: sat
            ? 'Thỏa điều kiện chuyên ngành Media & Communication'
            : 'Chỉ dành cho SV ngành MCMN-SM / MCMN-PR',
        });
        if (!sat) isOverallEligible = false;
        continue;
      }

      // Single unit requirement (e.g. "COS20007")
      const singleUnit = trimmedClause.toUpperCase().replace(/^\(P\)\s*/i, '').replace(/^\(|\)$/g, '').trim();
      const isPassed = completedUnits.has(singleUnit);
      const isStudyingUnit = studyingUnits.has(singleUnit);
      // CRITICAL RULE: Studying counts as Pass for prerequisites
      const sat = isPassed || isStudyingUnit;
      const cName = courseCatalog?.get(singleUnit)?.name;

      criteria.push({
        type: 'UNIT',
        label: `Môn tiên quyết: ${singleUnit}${cName ? ` (${cName})` : ''}`,
        requiredValue: singleUnit,
        currentValue: isPassed
          ? 'Đã đạt (Pass/Transfer)'
          : isStudyingUnit
          ? 'Đang học (Studying - tính như Pass)'
          : 'Chưa học',
        isSatisfied: sat,
        statusNote: isPassed
          ? 'Hoàn thành'
          : isStudyingUnit
          ? 'Đang học (Studying - tính như Pass)'
          : 'Chưa hoàn thành tiên quyết',
      });

      if (!sat) isOverallEligible = false;
    }
  }

  // Summary message computation
  let summaryMessage = '';
  if (alreadyPassed) {
    summaryMessage = 'Đã hoàn thành môn học';
  } else if (isStudying) {
    summaryMessage = 'Đang theo học kỳ này';
  } else if (isOverallEligible) {
    const hasStudyingPrereq = criteria.some(
      (c) =>
        c.isSatisfied &&
        (String(c.currentValue || '').includes('Studying') ||
          String(c.statusNote || '').includes('Studying') ||
          String(c.statusNote || '').includes('giả định Pass'))
    );
    summaryMessage = hasStudyingPrereq
      ? 'Đủ điều kiện đăng ký (Có môn/CPS tiên quyết đang học - tính như Pass)'
      : 'Đủ điều kiện đăng ký môn này';
  } else {
    summaryMessage = 'Chưa đủ điều kiện (Thiếu môn tiên quyết hoặc chưa đủ CPS)';
  }

  return {
    rawRequisites: rawReq,
    isEligible: isOverallEligible,
    alreadyPassed,
    isStudying,
    hasFailedBefore,
    criteria,
    summaryMessage,
    earnedCPS,
    studyingCPS,
    effectiveCPS: earnedCPS + (studyingCPS || 0),
  };
}
