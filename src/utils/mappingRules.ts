/**
 * Mapping rules for Majors, Intakes, and Student Statuses.
 * Swinburne Vietnam (Da Nang) Academic Affairs.
 * 
 * Staff can easily review or adjust major-to-sheet rules in this file.
 */

export interface SheetMatchResult {
  sheetCode: string | null;
  ruleMatched: string;
  isFallback: boolean;
}

/**
 * Maps student course_intake + major_intake (and optional curriculum from Std. inf)
 * to one of the 7 sequence sheets:
 * - CS-AI: Computer Science - Artificial Intelligence
 * - CS-SD: Computer Science - Software Development
 * - MCMN-SM: Media & Communication - Social Media
 * - MCMN-PR: Media & Communication - Public Relations
 * - BUS-MKT: Business - Marketing
 * - BUS-IB: Business - International Business
 * - BUS-BA: Business - Business Analytics / Administration
 */
export function mapMajorToSheet(
  courseIntake?: string | null,
  majorIntake?: string | null,
  curriculum?: string | null
): SheetMatchResult {
  const course = (courseIntake || '').toLowerCase().trim();
  const major = (majorIntake || '').toLowerCase().trim();
  const curr = (curriculum || '').toLowerCase().trim();

  // 1. COMPUTER SCIENCE (CS)
  if (
    course.includes('computer science') ||
    course.includes('ba-cs') ||
    course.includes('ba/cs') ||
    curr.includes('cs')
  ) {
    if (
      major.includes('ai') ||
      major.includes('artificial intelligence') ||
      curr.includes('ai') ||
      major.includes('data science') ||
      curr.includes('ds')
    ) {
      return { sheetCode: 'CS-AI', ruleMatched: 'Computer Science -> AI (Trí tuệ nhân tạo)', isFallback: false };
    }
    if (
      major.includes('sd') ||
      major.includes('software development') ||
      major.includes('software') ||
      curr.includes('sd')
    ) {
      return { sheetCode: 'CS-SD', ruleMatched: 'Computer Science -> SD (Phát triển phần mềm)', isFallback: false };
    }
    // Default CS fallback
    return { sheetCode: 'CS-SD', ruleMatched: 'Computer Science -> SD (Mặc định cho CS)', isFallback: true };
  }

  // 2. MEDIA & COMMUNICATION (MCMN)
  if (
    course.includes('media') ||
    course.includes('mcmn') ||
    course.includes('communication') ||
    curr.includes('mcmn')
  ) {
    if (
      major.includes('pr') ||
      major.includes('public relations') ||
      major.includes('advertising') ||
      curr.includes('pr')
    ) {
      return { sheetCode: 'MCMN-PR', ruleMatched: 'Media & Communication -> PR (Quan hệ công chúng)', isFallback: false };
    }
    if (
      major.includes('sm') ||
      major.includes('social media') ||
      curr.includes('sm')
    ) {
      return { sheetCode: 'MCMN-SM', ruleMatched: 'Media & Communication -> SM (Truyền thông mạng xã hội)', isFallback: false };
    }
    // Default Media fallback
    return { sheetCode: 'MCMN-SM', ruleMatched: 'Media & Communication -> SM (Mặc định cho Media)', isFallback: true };
  }

  // 3. BUSINESS (BUS)
  if (
    course.includes('business') ||
    course.includes('bus') ||
    curr.includes('bus')
  ) {
    if (
      major.includes('mkt') ||
      major.includes('marketing') ||
      curr.includes('mkt')
    ) {
      return { sheetCode: 'BUS-MKT', ruleMatched: 'Business -> MKT (Marketing)', isFallback: false };
    }
    if (
      major.includes('ib') ||
      major.includes('international') ||
      major.includes('international business') ||
      curr.includes('ib')
    ) {
      return { sheetCode: 'BUS-IB', ruleMatched: 'Business -> IB (Kinh doanh quốc tế)', isFallback: false };
    }
    if (
      major.includes('ba') ||
      major.includes('analytics') ||
      major.includes('business administration') ||
      major.includes('administration') ||
      curr.includes('ba')
    ) {
      return { sheetCode: 'BUS-BA', ruleMatched: 'Business -> BA (Quản trị kinh doanh / Phân tích)', isFallback: false };
    }
    // Default Business fallback
    return { sheetCode: 'BUS-BA', ruleMatched: 'Business -> BA (Mặc định cho Business)', isFallback: true };
  }

  // 4. STANDALONE MAJOR IDENTIFICATION (when course field is empty)
  if (major.includes('artificial') || major === 'ai') {
    return { sheetCode: 'CS-AI', ruleMatched: 'Chuyên ngành AI', isFallback: false };
  }
  if (major.includes('software') || major === 'sd') {
    return { sheetCode: 'CS-SD', ruleMatched: 'Chuyên ngành SD', isFallback: false };
  }
  if (major.includes('social media')) {
    return { sheetCode: 'MCMN-SM', ruleMatched: 'Chuyên ngành Social Media', isFallback: false };
  }
  if (major.includes('pr') || major.includes('public relations') || major.includes('advertising')) {
    return { sheetCode: 'MCMN-PR', ruleMatched: 'Chuyên ngành PR', isFallback: false };
  }
  if (major.includes('marketing')) {
    return { sheetCode: 'BUS-MKT', ruleMatched: 'Chuyên ngành Marketing', isFallback: false };
  }
  if (major.includes('international business')) {
    return { sheetCode: 'BUS-IB', ruleMatched: 'Chuyên ngành International Business', isFallback: false };
  }
  if (major.includes('business administration') || major.includes('analytics')) {
    return { sheetCode: 'BUS-BA', ruleMatched: 'Chuyên ngành Quản trị kinh doanh', isFallback: false };
  }

  // Could not determine
  return { sheetCode: null, ruleMatched: 'Chưa xác định được ngành / sheet lộ trình', isFallback: false };
}

/**
 * Standardize student intake term into the canonical code (e.g. 'Sep-24', 'Jan-25', 'May-25')
 * Examples:
 * - Fall2024 -> Sep-24
 * - Spring2025 -> Jan-25
 * - Summer2026 -> May-26
 * - Sep-24 -> Sep-24
 * - 2024-09 -> Sep-24
 */
function isPlaceholderIntake(raw?: string | null): boolean {
  if (!raw) return true;
  const s = raw.trim().toLowerCase();
  return !s || ['--', '—', '-', 'n/a', 'na', 'null', 'none', 'tbd', 'tba', 'unassigned', 'unknown'].includes(s);
}

function monthNumToIntakePrefix(monthNum: number): 'Jan' | 'May' | 'Sep' | null {
  if (monthNum >= 1 && monthNum <= 4) return 'Jan';
  if (monthNum >= 5 && monthNum <= 8) return 'May';
  if (monthNum >= 9 && monthNum <= 12) return 'Sep';
  return null;
}

export function normalizeTermToIntakeCode(termStr?: string | null): string | null {
  if (!termStr || isPlaceholderIntake(termStr)) return null;
  let raw = termStr.trim();

  // Strip leading "Intake" label (e.g. "Intake Sep-24", "Intake_Fall2024", "Intake: May 25")
  raw = raw.replace(/^intake[\s:_-]+/i, '').trim();

  // Strip trailing annotations like "(Half 1)", "(Batch 1)", "- GC", etc.
  raw = raw.replace(/\s*\([^)]*\)\s*$/g, '').trim();
  raw = raw.replace(/\s+-\s+[a-z][a-z\s]*$/i, '').trim();

  if (isPlaceholderIntake(raw)) return null;

  // Token helper mapping month/season aliases -> Jan | May | Sep
  const tokenToPrefix = (tok: string): 'Jan' | 'May' | 'Sep' | null => {
    const t = tok.toLowerCase();
    if (['jan', 'january', 'feb', 'february', 'mar', 'march', 'apr', 'april', 'spring', 'sp'].includes(t)) return 'Jan';
    if (['may', 'jun', 'june', 'jul', 'july', 'summer', 'su'].includes(t)) return 'May';
    if (['sep', 'sept', 'september', 'aug', 'august', 'oct', 'october', 'nov', 'november', 'dec', 'december', 'fall', 'fa', 'autumn'].includes(t)) return 'Sep';
    return null;
  };

  const monthRegex =
    '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|spring|summer|fall|autumn|sp|su|fa)';

  // 1. Term-first: "Sep-24", "Sept 2024", "Fall2024", "FA24", "Fall_2025", "Jan/25"
  const termFirstMatch = raw.match(new RegExp(`^${monthRegex}[\\s\\-_./]*(\\d{4}|\\d{2})$`, 'i'));
  if (termFirstMatch) {
    const prefix = tokenToPrefix(termFirstMatch[1]);
    const yr = termFirstMatch[2].length === 4 ? termFirstMatch[2].slice(2) : termFirstMatch[2].padStart(2, '0');
    if (prefix) return `${prefix}-${yr}`;
  }

  // 2. Year-first: "2024 Fall", "2024-Sep", "24_Fall", "2025 Spring"
  const yearFirstMatch = raw.match(new RegExp(`^(\\d{4}|\\d{2})[\\s\\-_./]*${monthRegex}$`, 'i'));
  if (yearFirstMatch) {
    const prefix = tokenToPrefix(yearFirstMatch[2]);
    const yr = yearFirstMatch[1].length === 4 ? yearFirstMatch[1].slice(2) : yearFirstMatch[1].padStart(2, '0');
    if (prefix) return `${prefix}-${yr}`;
  }

  // 3. Date formats: YYYY-MM(-DD) or YYYY/MM(/DD)
  const isoDateMatch = raw.match(/^(\d{4})[-/](\d{1,2})(?:[-/]\d{1,2})?(?:[T ].*)?$/);
  if (isoDateMatch) {
    const yr = isoDateMatch[1].slice(2);
    const prefix = monthNumToIntakePrefix(parseInt(isoDateMatch[2], 10));
    if (prefix) return `${prefix}-${yr}`;
  }

  // 4. Date formats: DD/MM/YYYY or MM/YYYY
  const dmyMatch = raw.match(/^(?:\d{1,2}[-/])?(\d{1,2})[-/](\d{4})$/);
  if (dmyMatch) {
    const prefix = monthNumToIntakePrefix(parseInt(dmyMatch[1], 10));
    const yr = dmyMatch[2].slice(2);
    if (prefix) return `${prefix}-${yr}`;
  }

  return null;
}

/**
 * Converts an intake code (e.g. Sep-24, Jan-25, May-25, Sep-25) into a chronological integer
 * to allow accurate sorting from oldest to newest.
 * Formula: Year * 12 + Month (e.g. Sep-24 -> 2024 * 12 + 9 = 24297)
 */
export function getIntakeChronologicalOrder(code?: string | null): number {
  if (!code) return 0;
  const normalized = normalizeTermToIntakeCode(code) || code.trim();
  const match = normalized.match(/^(Jan|May|Sep)-(\d{2})$/i);
  if (match) {
    const monthStr = match[1].toLowerCase();
    const month = monthStr === 'jan' ? 1 : monthStr === 'may' ? 5 : 9;
    const year = 2000 + parseInt(match[2], 10);
    return year * 12 + month;
  }
  const yearMatch = normalized.match(/(\d{4}|\d{2})/);
  if (yearMatch) {
    let y = parseInt(yearMatch[1], 10);
    if (y < 100) y += 2000;
    return y * 12;
  }
  return 0;
}

/**
 * Resolves the appropriate default Intake Code for a student:
 * 1. Tries student.intake_course first, then falls back to student.intake if empty/placeholder/unparseable
 * 2. Normalizes into canonical intake code via normalizeTermToIntakeCode
 * 3. Matches sheetMapping.intakes keys directly, case-insensitively, or via normalized key
 * 4. If still not found in mapping (e.g. older/newer cohort outside mapping range),
 *    picks the closest chronological intake available (preferring the closest <= target).
 */
export function resolveDefaultIntakeCode(
  student: { intake_course?: string | null; intake?: string | null } | null | undefined,
  sheetMapping: { intakes?: Record<string, any> } | null | undefined
): string | null {
  if (!sheetMapping || !sheetMapping.intakes) return null;
  const availableCodes = Object.keys(sheetMapping.intakes);
  if (availableCodes.length === 0) return null;

  // Build normalized lookup map for case/format-insensitive matching
  const normalizedKeyMap = new Map<string, string>();
  for (const key of availableCodes) {
    normalizedKeyMap.set(key.trim().toLowerCase(), key);
    const normKey = normalizeTermToIntakeCode(key);
    if (normKey) {
      normalizedKeyMap.set(normKey.toLowerCase(), key);
    }
  }

  // 1 & 2: Try intake_course first, then intake
  const candidates = [student?.intake_course, student?.intake].filter(
    (v): v is string => Boolean(v && !isPlaceholderIntake(v))
  );

  let normalized: string | null = null;
  for (const raw of candidates) {
    // Check direct / case-insensitive match first
    const directKey = normalizedKeyMap.get(raw.trim().toLowerCase());
    if (directKey) return directKey;

    const norm = normalizeTermToIntakeCode(raw);
    if (norm) {
      if (!normalized) normalized = norm;
      if (sheetMapping.intakes[norm]) return norm;
      const mappedKey = normalizedKeyMap.get(norm.toLowerCase());
      if (mappedKey) return mappedKey;
    }
  }

  const sorted = [...availableCodes].sort((a, b) => {
    return getIntakeChronologicalOrder(a) - getIntakeChronologicalOrder(b);
  });

  // 4: If we parsed a valid intake order, choose the closest chronological block available
  if (normalized) {
    const targetOrder = getIntakeChronologicalOrder(normalized);
    if (targetOrder > 0) {
      const earlierOrEqual = sorted.filter((c) => {
        const o = getIntakeChronologicalOrder(c);
        return o > 0 && o <= targetOrder;
      });
      if (earlierOrEqual.length > 0) {
        return earlierOrEqual[earlierOrEqual.length - 1];
      }
      return sorted[0] || availableCodes[0];
    }
  }

  return sorted[0] || availableCodes[0];
}

/**
 * Map status DB mới sang label UI cũ (Waiting for conditions)
 */
export const STATUS_LABELS: Record<string, string> = {
  'SUT Completed and Waiting for graduation': 'Waiting for conditions',
  // các status khác giữ nguyên
};

export function getStatusLabel(status: string | undefined | null): string {
  if (!status) return '';
  const trimmed = status.trim();
  const lower = trimmed.toLowerCase();
  if (
    lower === 'sut completed and waiting for graduation' ||
    lower === 'waiting for graduation' ||
    lower.includes('sut completed and waiting for graduation') ||
    lower.includes('waiting for graduation')
  ) {
    return 'Waiting for conditions';
  }
  if (STATUS_LABELS[trimmed]) {
    return STATUS_LABELS[trimmed];
  }
  return status;
}

/**
 * Checks if student status belongs to the TARGET group (eligible for full 9-term matrix)
 * Target statuses:
 * - INTAKE COURSE
 * - DEFER
 * - Waiting for B2
 * - Waiting for conditions / SUT Completed and Waiting for graduation
 * (case-insensitive, substring allowed)
 */
export function isTargetStatus(status?: string | null): boolean {
  if (!status) return false;
  const s = status.toLowerCase();
  const targetKeywords = [
    'intake course',
    'defer',
    'waiting for b2',
    'waiting for conditions',
    'sut completed and waiting for graduation',
    'waiting for graduation',
  ];
  return targetKeywords.some((keyword) => s.includes(keyword));
}

/**
 * Checks if student status is 'Waiting for conditions' or 'SUT Completed and Waiting for graduation'
 */
export function isWaitingForConditions(status?: string | null): boolean {
  if (!status) return false;
  const s = status.toLowerCase();
  return (
    s.includes('waiting for condition') ||
    s.includes('sut completed and waiting for graduation') ||
    s.includes('waiting for graduation')
  );
}

/**
 * Returns human-readable major full title in Vietnamese / English
 */
export function getMajorDisplayName(sheetCode: string): string {
  switch (sheetCode) {
    case 'CS-AI':
      return 'Computer Science – Artificial Intelligence (CS-AI)';
    case 'CS-SD':
      return 'Computer Science – Software Development (CS-SD)';
    case 'MCMN-PR':
      return 'Media & Communication – Public Relations (MCMN-PR)';
    case 'MCMN-SM':
      return 'Media & Communication – Social Media (MCMN-SM)';
    case 'BUS-IB':
      return 'Business – International Business (BUS-IB)';
    case 'BUS-MKT':
      return 'Business – Marketing (BUS-MKT)';
    case 'BUS-BA':
      return 'Business – Business Analytics / Administration (BUS-BA)';
    default:
      return sheetCode;
  }
}
