/**
 * Prerequisite (Requisite) Evaluation Engine
 * Swinburne Vietnam (Da Nang)
 *
 * Rules:
 * 1. "Studying (hoặc Enrolled / In Progress) được giả định là sẽ Pass khi đánh giá điều kiện tiên quyết (ghi chú rõ trên UI)"
 * 2. Applies to:
 *    - (P) UNIT / AND / OR / nested parentheses / degree text
 *    - (P) N cps (cumulative CORE+MAJOR+ELECTIVE)
 *    - (P) N cps Level-1 | Level-2 | Level-3 | Level-4 (academic units at that level)
 *    - (Concurrent-Req) UNIT / OR / AND (Passed or currently Studying)
 *    - (E) Exclusion (blocks if student has Passed or is Studying excluded unit)
 *    - (A) Anti-requisite (blocks if student has Passed or is Studying anti-requisite unit)
 *    - (AK) Assumed Knowledge (advisory only; NEVER blocks enrollment)
 */

import { EligibilityEvaluation, PrerequisiteCriterion } from '../types';
import { inferCourseLevel } from './courseLevel';
import { OJT_CODE_SET } from './ojtRules';
import { isGCOrVOVCourse } from './studentProfile';

export type RequisiteTag = 'P' | 'CONCURRENT' | 'E' | 'A' | 'AK';

export type RequisiteAstNode =
  | { kind: 'AND'; children: RequisiteAstNode[] }
  | { kind: 'OR'; children: RequisiteAstNode[] }
  | { kind: 'CPS'; requiredCPS: number; level?: number }
  | { kind: 'UNIT'; code: string }
  | { kind: 'TEXT'; text: string };

export interface ParsedRequisiteClause {
  tag: RequisiteTag;
  rawTag: string;
  body: string;
  ast?: RequisiteAstNode;
}

export interface PrerequisiteCatalogEntry {
  name: string;
  cps?: number;
  level?: number;
  type?: string;
}

export interface PrerequisiteContext {
  student?: {
    course_intake?: string;
    major_intake?: string;
    curriculum?: string;
    student_code?: string;
  } | null;
  sheetCode?: string | null;
  levelEarnedCPS?: Record<number, number>;
  levelStudyingCPS?: Record<number, number>;
}

/**
 * Computes academic CPS grouped by unit level (1-4) from a set of unit codes.
 * Excludes GC/VOV and XM exemptions (XM credits do not belong to a specific unit level).
 */
export function computeLevelCPSFromUnits(
  units: Set<string>,
  courseCatalog?: Map<string, PrerequisiteCatalogEntry>
): Record<number, number> {
  const result: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
  for (const rawUnit of units) {
    const u = rawUnit.trim().toUpperCase();
    if (!u || u.startsWith('XM')) continue;
    const cat = courseCatalog?.get(u);
    if (isGCOrVOVCourse(u, cat?.type, cat?.name)) continue;

    const lvl = cat?.level ?? inferCourseLevel(u);
    if (!lvl || lvl < 1 || lvl > 4) continue;

    const cps =
      typeof cat?.cps === 'number' && !Number.isNaN(cat.cps) && cat.cps > 0
        ? cat.cps
        : OJT_CODE_SET.has(u)
        ? 25
        : 12.5;
    result[lvl] = (result[lvl] || 0) + cps;
  }
  return result;
}

function normalizeTag(rawTagContent: string): RequisiteTag {
  const lower = rawTagContent.trim().toLowerCase();
  if (lower === 'concurrent-req') return 'CONCURRENT';
  if (lower === 'e') return 'E';
  if (lower === 'a') return 'A';
  if (lower === 'ak') return 'AK';
  return 'P';
}

function cleanClauseBoundary(text: string): string {
  return text
    .trim()
    .replace(/^(?:AND|OR)\b\s*/g, '')
    .replace(/\s*\b(?:AND|OR)$/g, '')
    .trim();
}

function classifyAtom(rawAtom: string): RequisiteAstNode | null {
  const s = rawAtom.trim();
  if (!s) return null;

  // Level-based CPS: e.g. "50 cps Level-1", "37.5 cps Level 2", "50 cps Level-3"
  const levelCpsMatch =
    s.match(/^(\d+(?:\.\d+)?)\s*cps\s+level[- ]?([1-4])$/i) ||
    s.match(/^level[- ]?([1-4])\s+(\d+(?:\.\d+)?)\s*cps$/i);
  if (levelCpsMatch) {
    const isLevelFirst = /^level/i.test(s);
    const requiredCPS = parseFloat(isLevelFirst ? levelCpsMatch[2] : levelCpsMatch[1]);
    const level = parseInt(isLevelFirst ? levelCpsMatch[1] : levelCpsMatch[2], 10);
    return { kind: 'CPS', requiredCPS, level };
  }

  // Cumulative CPS: e.g. "50 cps", "137.5 cps"
  const cpsMatch = s.match(/^(\d+(?:\.\d+)?)\s*cps$/i);
  if (cpsMatch) {
    return { kind: 'CPS', requiredCPS: parseFloat(cpsMatch[1]) };
  }

  // Unit code: e.g. COS10009, MDA10018, PUB20002, VOV101
  if (/^[A-Z]{2,6}\d{3,5}$/i.test(s)) {
    return { kind: 'UNIT', code: s.toUpperCase() };
  }

  return { kind: 'TEXT', text: s };
}

type ExprToken =
  | { type: 'LPAREN' }
  | { type: 'RPAREN' }
  | { type: 'AND' }
  | { type: 'OR' }
  | { type: 'WORD'; value: string };

function tokenizeExpression(input: string): ExprToken[] {
  const rawTokens: string[] = [];
  let current = '';

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === '(' || ch === ')') {
      if (current.trim()) {
        rawTokens.push(...current.trim().split(/\s+/));
      }
      current = '';
      rawTokens.push(ch);
    } else if (/\s/.test(ch)) {
      if (current.trim()) {
        rawTokens.push(current.trim());
        current = '';
      }
    } else {
      current += ch;
    }
  }
  if (current.trim()) {
    rawTokens.push(current.trim());
  }

  const looksLikeExprOperand = (tok: string | undefined): boolean => {
    if (!tok) return false;
    return (
      tok === '(' ||
      tok === ')' ||
      /^[A-Z]{2,6}\d{3,5}$/i.test(tok) ||
      /^\d+(?:\.\d+)?$/.test(tok) ||
      /^cps$/i.test(tok) ||
      /^level[- ]?[1-4]$/i.test(tok)
    );
  };

  return rawTokens.map((tok, idx) => {
    if (tok === '(') return { type: 'LPAREN' };
    if (tok === ')') return { type: 'RPAREN' };
    if (tok === 'AND') return { type: 'AND' };
    if (tok === 'OR') return { type: 'OR' };
    // Support lowercase `or` only when flanked by code/cps/paren tokens so prose like "or" in titles is untouched
    if (
      tok.toLowerCase() === 'or' &&
      looksLikeExprOperand(rawTokens[idx - 1]) &&
      looksLikeExprOperand(rawTokens[idx + 1])
    ) {
      return { type: 'OR' };
    }
    return { type: 'WORD', value: tok };
  });
}

/**
 * Parses a boolean requisite expression (without prefix tag) into an AST.
 * Precedence follows Swinburne Subj. List conventions:
 *   Parentheses (...) > OR > AND
 * so `COS10005 OR COS10026 AND COS20007` parses as `(COS10005 OR COS10026) AND COS20007`,
 * while explicit parentheses like `(50 cps OR MDA10018 OR JOU10007) AND MDA10001` are preserved.
 */
export function parseRequisiteExpression(expressionStr: string): RequisiteAstNode | null {
  const trimmed = cleanClauseBoundary(expressionStr);
  if (!trimmed) return null;

  const tokens = tokenizeExpression(trimmed);
  if (tokens.length === 0) return null;

  let pos = 0;

  const peek = (): ExprToken | undefined => tokens[pos];
  const consume = (): ExprToken | undefined => tokens[pos++];

  const parseAnd = (): RequisiteAstNode | null => {
    const first = parseOr();
    if (!first) return null;

    const children: RequisiteAstNode[] = [first];
    while (peek()?.type === 'AND') {
      consume();
      const next = parseOr();
      if (next) {
        children.push(next);
      }
    }
    return children.length === 1 ? children[0] : { kind: 'AND', children };
  };

  const parseOr = (): RequisiteAstNode | null => {
    const first = parsePrimary();
    if (!first) return null;

    const children: RequisiteAstNode[] = [first];
    while (peek()?.type === 'OR') {
      consume();
      const next = parsePrimary();
      if (next) {
        children.push(next);
      }
    }
    return children.length === 1 ? children[0] : { kind: 'OR', children };
  };

  const parsePrimary = (): RequisiteAstNode | null => {
    const next = peek();
    if (!next) return null;

    if (next.type === 'LPAREN') {
      consume();
      const inner = parseAnd();
      if (peek()?.type === 'RPAREN') {
        consume();
      }
      return inner;
    }

    // Collect words (and balanced inline parentheticals like "(Vietnam)" after words)
    const parts: string[] = [];
    let inlineParenDepth = 0;

    while (pos < tokens.length) {
      const t = tokens[pos];
      if (t.type === 'LPAREN') {
        inlineParenDepth++;
        parts.push('(');
        pos++;
      } else if (t.type === 'RPAREN') {
        if (inlineParenDepth > 0) {
          inlineParenDepth--;
          parts.push(')');
          pos++;
        } else {
          // Closing paren belongs to enclosing group
          break;
        }
      } else if ((t.type === 'AND' || t.type === 'OR') && inlineParenDepth === 0) {
        break;
      } else if (t.type === 'WORD') {
        parts.push(t.value);
        pos++;
      } else {
        // AND/OR inside inline text parenthetical
        parts.push(t.type);
        pos++;
      }
    }

    const rawAtom = parts.join(' ').replace(/\(\s+/g, '(').replace(/\s+\)/g, ')');
    return classifyAtom(rawAtom);
  };

  return parseAnd();
}

/**
 * Splits a multi-clause requisite string into ordered tagged clauses:
 * Supports `(P)`, `(Concurrent-Req)`, `(E)`, `(A)`, `(AK)` on a single line,
 * with or without explicit `AND` separators between tag clauses.
 */
export function parseRequisiteClauses(
  rawRequisiteStr: string | undefined | null
): ParsedRequisiteClause[] {
  const raw = (rawRequisiteStr || '').trim();
  if (
    !raw ||
    raw.toLowerCase() === 'none' ||
    raw.toLowerCase() === 'no' ||
    raw.toUpperCase() === '#N/A'
  ) {
    return [];
  }

  const tagRegex = /\((Concurrent-Req|AK|P|E|A)\)/gi;
  const matches: { tag: RequisiteTag; rawTag: string; index: number; endIndex: number }[] = [];
  let m: RegExpExecArray | null;

  while ((m = tagRegex.exec(raw)) !== null) {
    matches.push({
      tag: normalizeTag(m[1]),
      rawTag: m[0],
      index: m.index,
      endIndex: m.index + m[0].length,
    });
  }

  // Backward compatibility for untagged requisite strings (e.g. "COS10009" or "50 cps")
  if (matches.length === 0) {
    const body = cleanClauseBoundary(raw);
    if (!body) return [];
    const ast = parseRequisiteExpression(body) || undefined;
    return [{ tag: 'P', rawTag: '(P)', body, ast }];
  }

  const clauses: ParsedRequisiteClause[] = [];

  // Any leading text before the first tag marker defaults to (P)
  if (matches[0].index > 0) {
    const leadingBody = cleanClauseBoundary(raw.slice(0, matches[0].index));
    if (leadingBody) {
      clauses.push({
        tag: 'P',
        rawTag: '(P)',
        body: leadingBody,
        ast: parseRequisiteExpression(leadingBody) || undefined,
      });
    }
  }

  for (let i = 0; i < matches.length; i++) {
    const current = matches[i];
    const nextIndex = i + 1 < matches.length ? matches[i + 1].index : raw.length;
    const rawBody = raw.slice(current.endIndex, nextIndex);
    const body = cleanClauseBoundary(rawBody);
    if (!body) continue;

    clauses.push({
      tag: current.tag,
      rawTag: current.rawTag,
      body,
      ast: current.tag === 'AK' ? undefined : parseRequisiteExpression(body) || undefined,
    });
  }

  return clauses;
}

function collectAstUnits(node: RequisiteAstNode | undefined): string[] {
  if (!node) return [];
  if (node.kind === 'UNIT') return [node.code];
  if (node.kind === 'AND' || node.kind === 'OR') {
    const out: string[] = [];
    for (const child of node.children) {
      for (const u of collectAstUnits(child)) {
        if (!out.includes(u)) out.push(u);
      }
    }
    return out;
  }
  return [];
}

function formatAstExpression(node: RequisiteAstNode): string {
  switch (node.kind) {
    case 'UNIT':
      return node.code;
    case 'CPS':
      return node.level ? `${node.requiredCPS} cps Level-${node.level}` : `${node.requiredCPS} cps`;
    case 'TEXT':
      return node.text;
    case 'OR':
      return node.children.map((c) => (c.kind === 'AND' ? `(${formatAstExpression(c)})` : formatAstExpression(c))).join(' OR ');
    case 'AND':
      return node.children.map((c) => (c.kind === 'OR' ? `(${formatAstExpression(c)})` : formatAstExpression(c))).join(' AND ');
  }
}

function formatUnitWithName(
  code: string,
  courseCatalog?: Map<string, PrerequisiteCatalogEntry>
): string {
  const name = courseCatalog?.get(code)?.name;
  return name ? `${code} (${name})` : code;
}

interface NodeEvalResult {
  satisfied: boolean;
  satisfiedByPass: boolean;
  satisfiedByStudying: boolean;
  summaryText: string;
  currentValue: string;
  statusNote: string;
  criterionType: PrerequisiteCriterion['type'];
  level?: number;
}

export function evaluatePrerequisites(
  unitCode: string,
  rawRequisiteStr: string | undefined | null,
  completedUnits: Set<string>,
  studyingUnits: Set<string>,
  failedUnits: Set<string>,
  earnedCPS: number,
  courseCatalog?: Map<string, PrerequisiteCatalogEntry>,
  studyingCPS: number = 0,
  context?: PrerequisiteContext
): EligibilityEvaluation {
  const code = unitCode.toUpperCase();
  const rawReq = (rawRequisiteStr || '').trim();

  const alreadyPassed = completedUnits.has(code);
  const isStudying = studyingUnits.has(code);
  const hasFailedBefore = failedUnits.has(code);

  const levelEarnedCPS: Record<number, number> = context?.levelEarnedCPS
    ? { 1: 0, 2: 0, 3: 0, 4: 0, ...context.levelEarnedCPS }
    : computeLevelCPSFromUnits(completedUnits, courseCatalog);
  const levelStudyingCPS: Record<number, number> = context?.levelStudyingCPS
    ? { 1: 0, 2: 0, 3: 0, 4: 0, ...context.levelStudyingCPS }
    : computeLevelCPSFromUnits(studyingUnits, courseCatalog);

  const clauses = parseRequisiteClauses(rawReq);

  if (clauses.length === 0) {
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
      earnedCPS,
      studyingCPS,
      effectiveCPS: earnedCPS + (studyingCPS || 0),
      levelEarnedCPS,
      levelStudyingCPS,
      assumedKnowledgeNotes: [],
    };
  }

  const criteria: PrerequisiteCriterion[] = [];
  const assumedKnowledgeNotes: string[] = [];
  let isOverallEligible = true;

  // Evaluates a (P) AST node recursively
  const evalPrerequisiteNode = (node: RequisiteAstNode): NodeEvalResult => {
    if (node.kind === 'CPS') {
      if (node.level) {
        const lvl = node.level;
        const earnedLvl = levelEarnedCPS[lvl] || 0;
        const studyingLvl = levelStudyingCPS[lvl] || 0;
        const effectiveLvl = earnedLvl + studyingLvl;
        const satisfied = effectiveLvl >= node.requiredCPS;
        const reachedWithoutStudying = earnedLvl >= node.requiredCPS;

        let currentValue = `${earnedLvl} CPS Level-${lvl}`;
        let statusNote = '';

        if (satisfied) {
          if (reachedWithoutStudying) {
            currentValue = `${earnedLvl} CPS Level-${lvl} (Pass/Transfer)`;
            statusNote = `Đạt (${earnedLvl}/${node.requiredCPS} CPS Level-${lvl})`;
          } else {
            currentValue = `${effectiveLvl} CPS Level-${lvl} (${earnedLvl} Pass + ${studyingLvl} Studying)`;
            statusNote = `Đạt (${effectiveLvl}/${node.requiredCPS} CPS Level-${lvl} – gồm Studying giả định Pass)`;
          }
        } else {
          currentValue =
            studyingLvl > 0
              ? `${effectiveLvl} CPS Level-${lvl} (${earnedLvl} Pass + ${studyingLvl} Studying)`
              : `${earnedLvl} CPS Level-${lvl}`;
          statusNote = `Chưa đủ ${node.requiredCPS} cps Level-${lvl} (hiện ${effectiveLvl})`;
        }

        return {
          satisfied,
          satisfiedByPass: reachedWithoutStudying,
          satisfiedByStudying: satisfied && !reachedWithoutStudying,
          summaryText: `${node.requiredCPS} cps Level-${lvl} [${statusNote}]`,
          currentValue,
          statusNote,
          criterionType: 'LEVEL_CPS',
          level: lvl,
        };
      }

      const effectiveCPS = earnedCPS + (studyingCPS || 0);
      const satisfied = effectiveCPS >= node.requiredCPS;
      const reachedWithoutStudying = earnedCPS >= node.requiredCPS;

      let currentValue = `${earnedCPS} CPS`;
      let statusNote = '';

      if (satisfied) {
        if (reachedWithoutStudying) {
          currentValue = `${earnedCPS} CPS (Pass/Transfer)`;
          statusNote = `Đã đạt (${earnedCPS}/${node.requiredCPS} CPS)`;
        } else {
          currentValue = `${effectiveCPS} CPS (${earnedCPS} Pass + ${studyingCPS} Studying)`;
          statusNote = `Đã đạt (${effectiveCPS}/${node.requiredCPS} CPS – bao gồm môn đang Studying giả định Pass)`;
        }
      } else {
        const remaining = (node.requiredCPS - effectiveCPS).toFixed(1);
        if (studyingCPS > 0) {
          currentValue = `${effectiveCPS} CPS (${earnedCPS} Pass + ${studyingCPS} Studying)`;
          statusNote = `Chưa đủ ${node.requiredCPS} cps (hiện ${effectiveCPS}, thiếu ${remaining} CPS)`;
        } else {
          currentValue = `${earnedCPS} CPS`;
          statusNote = `Chưa đủ ${node.requiredCPS} cps (hiện ${earnedCPS}, thiếu ${remaining} CPS)`;
        }
      }

      return {
        satisfied,
        satisfiedByPass: reachedWithoutStudying,
        satisfiedByStudying: satisfied && !reachedWithoutStudying,
        summaryText: `${node.requiredCPS} CPS [${statusNote}]`,
        currentValue,
        statusNote,
        criterionType: 'CPS',
      };
    }

    if (node.kind === 'UNIT') {
      const uCode = node.code.toUpperCase();
      const isPassed = completedUnits.has(uCode);
      const isStudyingUnit = studyingUnits.has(uCode);
      const satisfied = isPassed || isStudyingUnit;
      const statusStr = isPassed
        ? 'Pass'
        : isStudyingUnit
        ? 'Đang học (Studying - tính như Pass)'
        : 'Chưa học';

      return {
        satisfied,
        satisfiedByPass: isPassed,
        satisfiedByStudying: !isPassed && isStudyingUnit,
        summaryText: `${formatUnitWithName(uCode, courseCatalog)} [${statusStr}]`,
        currentValue: isPassed
          ? 'Đã đạt (Pass/Transfer)'
          : isStudyingUnit
          ? 'Đang học (Studying - tính như Pass)'
          : 'Chưa học',
        statusNote: isPassed
          ? 'Hoàn thành'
          : isStudyingUnit
          ? 'Đang học (Studying - tính như Pass)'
          : `Chưa hoàn thành tiên quyết ${uCode}`,
        criterionType: 'UNIT',
      };
    }

    if (node.kind === 'TEXT') {
      if (
        /Bachelor\s+of\s+Media\s+and\s+Communication/i.test(node.text) ||
        /Media\s+and\s+Communication/i.test(node.text)
      ) {
        const isMcmn =
          context?.sheetCode === 'MCMN-SM' ||
          context?.sheetCode === 'MCMN-PR' ||
          Boolean(
            context?.student?.course_intake &&
              /Media\s+and\s+Communication/i.test(context.student.course_intake)
          ) ||
          Boolean(
            context?.student?.major_intake &&
              /Public\s+Relations|Social\s+Media/i.test(context.student.major_intake)
          );

        return {
          satisfied: isMcmn,
          satisfiedByPass: isMcmn,
          satisfiedByStudying: false,
          summaryText: `${node.text} [${isMcmn ? 'Đạt' : 'Chưa đạt'}]`,
          currentValue: isMcmn
            ? 'Đạt (Sinh viên ngành Media and Communication)'
            : 'Chưa đạt (Yêu cầu sinh viên ngành MCMN-SM hoặc MCMN-PR)',
          statusNote: isMcmn
            ? 'Thỏa điều kiện chuyên ngành Media & Communication'
            : 'Chỉ dành cho SV ngành MCMN-SM / MCMN-PR',
          criterionType: 'OTHER',
        };
      }

      return {
        satisfied: true,
        satisfiedByPass: true,
        satisfiedByStudying: false,
        summaryText: node.text,
        currentValue: 'Điều kiện mô tả',
        statusNote: node.text,
        criterionType: 'OTHER',
      };
    }

    if (node.kind === 'OR') {
      const childResults = node.children.map(evalPrerequisiteNode);
      const satisfied = childResults.some((r) => r.satisfied);
      const satisfiedByPass = childResults.some((r) => r.satisfiedByPass);
      const satisfiedByStudying = !satisfiedByPass && childResults.some((r) => r.satisfiedByStudying);

      return {
        satisfied,
        satisfiedByPass,
        satisfiedByStudying,
        summaryText: childResults.map((r) => r.summaryText).join('  HOẶC  '),
        currentValue: satisfiedByPass
          ? 'Đã đạt ít nhất một điều kiện (Pass)'
          : satisfiedByStudying
          ? 'Đang học (Studying - tính như Pass)'
          : 'Chưa thỏa mãn',
        statusNote: satisfiedByPass
          ? 'Hoàn thành'
          : satisfiedByStudying
          ? 'Đang học (Studying - tính như Pass)'
          : 'Cần đạt ít nhất một trong các yêu cầu trên',
        criterionType: 'UNIT',
      };
    }

    // Nested AND inside an OR branch
    const childResults = node.children.map(evalPrerequisiteNode);
    const satisfied = childResults.every((r) => r.satisfied);
    const satisfiedByPass = satisfied && childResults.every((r) => r.satisfiedByPass);
    const satisfiedByStudying = satisfied && !satisfiedByPass;

    return {
      satisfied,
      satisfiedByPass,
      satisfiedByStudying,
      summaryText: `(${childResults.map((r) => r.summaryText).join('  VÀ  ')})`,
      currentValue: satisfiedByPass
        ? 'Đã đạt toàn bộ nhánh'
        : satisfiedByStudying
        ? 'Đạt (có môn Studying - tính như Pass)'
        : 'Chưa đạt nhánh điều kiện',
      statusNote: satisfied ? 'Hoàn thành' : 'Cần đạt tất cả điều kiện trong nhánh',
      criterionType: 'UNIT',
    };
  };

  // Evaluates blocking logic for (E) Exclusion and (A) Anti-requisite
  const evalBlockingNode = (
    node: RequisiteAstNode
  ): { isBlocked: boolean; blockedUnits: string[] } => {
    if (node.kind === 'UNIT') {
      const u = node.code.toUpperCase();
      const taken = completedUnits.has(u) || studyingUnits.has(u);
      return {
        isBlocked: taken,
        blockedUnits: taken ? [u] : [],
      };
    }
    if (node.kind === 'OR') {
      const childResults = node.children.map(evalBlockingNode);
      const blockedUnits = Array.from(
        new Set(childResults.flatMap((c) => (c.isBlocked ? c.blockedUnits : [])))
      );
      return {
        isBlocked: childResults.some((c) => c.isBlocked),
        blockedUnits,
      };
    }
    if (node.kind === 'AND') {
      const childResults = node.children.map(evalBlockingNode);
      const allBlocked = childResults.length > 0 && childResults.every((c) => c.isBlocked);
      return {
        isBlocked: allBlocked,
        blockedUnits: allBlocked
          ? Array.from(new Set(childResults.flatMap((c) => c.blockedUnits)))
          : [],
      };
    }
    return { isBlocked: false, blockedUnits: [] };
  };

  // Process each parsed clause in order
  for (const clause of clauses) {
    if (clause.tag === 'AK') {
      assumedKnowledgeNotes.push(clause.body);
      criteria.push({
        type: 'ASSUMED_KNOWLEDGE',
        label: `Kiến thức nền khuyến nghị (Assumed Knowledge): ${clause.body}`,
        requiredValue: clause.body,
        currentValue: 'Không chặn đăng ký (Ghi chú tư vấn)',
        isSatisfied: true,
        statusNote: 'Kiến thức nền khuyến nghị — không chặn enrol',
      });
      continue;
    }

    if (clause.tag === 'E' || clause.tag === 'A') {
      const isAntiReq = clause.tag === 'A';
      const ast = clause.ast;
      const referencedUnits = collectAstUnits(ast);
      const blockCheck = ast
        ? evalBlockingNode(ast)
        : { isBlocked: false, blockedUnits: [] as string[] };
      const isSatisfied = !blockCheck.isBlocked;

      const unitSummary =
        referencedUnits.length > 0
          ? referencedUnits.map((u) => formatUnitWithName(u, courseCatalog)).join(' / ')
          : clause.body;

      const blockedDescriptions = blockCheck.blockedUnits.map((u) => {
        const statusTag = completedUnits.has(u) ? 'Đã Pass' : 'Đang Studying';
        return `${u} (${statusTag})`;
      });

      const blockedCodesStr = blockCheck.blockedUnits.join(', ');
      const label = isAntiReq
        ? `Anti-requisite (Không được học nếu đã có): ${unitSummary}`
        : `Môn loại trừ (Exclusion): ${unitSummary}`;

      const statusNote = isSatisfied
        ? isAntiReq
          ? 'Không vướng anti-requisite'
          : 'Không vướng môn loại trừ (Exclusion)'
        : isAntiReq
        ? `Vướng anti-requisite: ${blockedCodesStr}`
        : `Vướng môn loại trừ (Exclusion): ${blockedCodesStr}`;

      const currentValue = isSatisfied
        ? `Không vướng (Chưa học ${referencedUnits.join(' / ') || clause.body})`
        : blockedDescriptions.join(', ');

      criteria.push({
        type: isAntiReq ? 'ANTIREQ' : 'EXCLUSION',
        label,
        requiredValue: referencedUnits.length > 0 ? `Chưa có ${referencedUnits.join(' / ')}` : clause.body,
        currentValue,
        isSatisfied,
        statusNote,
        blockedUnits: blockCheck.blockedUnits,
      });

      if (!isSatisfied) {
        isOverallEligible = false;
      }
      continue;
    }

    if (clause.tag === 'CONCURRENT') {
      const ast = clause.ast;
      const topConcurrentNodes: RequisiteAstNode[] =
        ast && ast.kind === 'AND' ? ast.children : ast ? [ast] : [];

      for (const cNode of topConcurrentNodes) {
        const cUnits = collectAstUnits(cNode);
        if (cUnits.length === 0) continue;

        const evalRes = evalPrerequisiteNode(cNode);
        const unitLabels = cUnits
          .map((u) => formatUnitWithName(u, courseCatalog))
          .join(' HOẶC ');

        const anyPassed = cUnits.some((u) => completedUnits.has(u));
        const anyStudying = cUnits.some((u) => studyingUnits.has(u));

        criteria.push({
          type: 'CONCURRENT',
          label: `Học đồng thời hoặc tiên quyết (Concurrent-Req): ${unitLabels}`,
          requiredValue: cUnits.join(' / '),
          currentValue: anyPassed
            ? 'Đã đạt (Pass/Transfer)'
            : anyStudying
            ? 'Đang học (Studying - tính như Pass)'
            : 'Chưa đăng ký / Chưa học',
          isSatisfied: evalRes.satisfied,
          statusNote: anyPassed
            ? 'Đã hoàn thành trước đó'
            : anyStudying
            ? 'Đang học (Studying - tính như Pass)'
            : 'Có thể học cùng kỳ hoặc đã đạt trước đó',
        });

        if (!evalRes.satisfied) {
          isOverallEligible = false;
        }
      }
      continue;
    }

    // (P) Prerequisite clause
    const ast = clause.ast;
    if (!ast) continue;

    const topNodes: RequisiteAstNode[] = ast.kind === 'AND' ? ast.children : [ast];

    for (const pNode of topNodes) {
      if (pNode.kind === 'CPS') {
        const res = evalPrerequisiteNode(pNode);
        const label = pNode.level
          ? `Tích lũy tối thiểu ${pNode.requiredCPS} CPS môn Level-${pNode.level}`
          : `Tích lũy tối thiểu ${pNode.requiredCPS} CPS (Core + Major + Elective)`;

        criteria.push({
          type: pNode.level ? 'LEVEL_CPS' : 'CPS',
          label,
          requiredValue: pNode.level
            ? `${pNode.requiredCPS} CPS Level-${pNode.level}`
            : `${pNode.requiredCPS} CPS`,
          currentValue: res.currentValue,
          isSatisfied: res.satisfied,
          statusNote: res.statusNote,
          level: pNode.level,
        });
        if (!res.satisfied) isOverallEligible = false;
      } else if (pNode.kind === 'UNIT') {
        const res = evalPrerequisiteNode(pNode);
        criteria.push({
          type: 'UNIT',
          label: `Môn tiên quyết: ${formatUnitWithName(pNode.code, courseCatalog)}`,
          requiredValue: pNode.code,
          currentValue: res.currentValue,
          isSatisfied: res.satisfied,
          statusNote: res.statusNote,
        });
        if (!res.satisfied) isOverallEligible = false;
      } else if (pNode.kind === 'OR') {
        const res = evalPrerequisiteNode(pNode);
        criteria.push({
          type: 'UNIT',
          label: `Điều kiện một trong các yêu cầu (OR): ${res.summaryText}`,
          requiredValue: formatAstExpression(pNode),
          currentValue: res.currentValue,
          isSatisfied: res.satisfied,
          statusNote: res.statusNote,
        });
        if (!res.satisfied) isOverallEligible = false;
      } else if (pNode.kind === 'TEXT') {
        const res = evalPrerequisiteNode(pNode);
        const isMcmn =
          /Bachelor\s+of\s+Media\s+and\s+Communication/i.test(pNode.text) ||
          /Media\s+and\s+Communication/i.test(pNode.text);
        criteria.push({
          type: 'OTHER',
          label: isMcmn
            ? 'Ngành học yêu cầu: Bachelor of Media and Communication (Vietnam)'
            : `Điều kiện khác: ${pNode.text}`,
          requiredValue: pNode.text,
          currentValue: res.currentValue,
          isSatisfied: res.satisfied,
          statusNote: res.statusNote,
        });
        if (!res.satisfied) isOverallEligible = false;
      }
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
        c.type !== 'ASSUMED_KNOWLEDGE' &&
        (String(c.currentValue || '').includes('Studying') ||
          String(c.statusNote || '').includes('Studying') ||
          String(c.statusNote || '').includes('giả định Pass'))
    );
    summaryMessage = hasStudyingPrereq
      ? 'Đủ điều kiện đăng ký (Có môn/CPS tiên quyết đang học - tính như Pass)'
      : 'Đủ điều kiện đăng ký môn này';
  } else {
    const failedReasons = criteria
      .filter((c) => !c.isSatisfied)
      .map((c) => c.statusNote || c.label)
      .filter(Boolean);
    summaryMessage =
      failedReasons.length > 0
        ? `Chưa đủ điều kiện: ${failedReasons.slice(0, 2).join('; ')}`
        : 'Chưa đủ điều kiện (Thiếu môn tiên quyết hoặc chưa đủ CPS)';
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
    levelEarnedCPS,
    levelStudyingCPS,
    assumedKnowledgeNotes,
  };
}
