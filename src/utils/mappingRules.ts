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
export function normalizeTermToIntakeCode(termStr?: string | null): string | null {
  if (!termStr) return null;
  const raw = termStr.trim();

  // Format with "Intake Sep-24" or "Intake Fall2025"
  const intakePrefixMatch = raw.match(/^Intake\s+(.+)$/i);
  if (intakePrefixMatch) {
    return normalizeTermToIntakeCode(intakePrefixMatch[1]);
  }

  // Already standard format: e.g. Sep-24, Jan-25, May-25, Sep-2024
  const directMatch = raw.match(/^(Jan|May|Sep)[\s-]*(\d{4}|\d{2})$/i);
  if (directMatch) {
    const month = directMatch[1].charAt(0).toUpperCase() + directMatch[1].slice(1).toLowerCase();
    const yr = directMatch[2].length === 4 ? directMatch[2].slice(2) : directMatch[2];
    return `${month}-${yr}`;
  }

  // Formats like Fall2024, Spring2025, Summer2026, Fall 2024, Fall-2025
  const seasonMatch = raw.match(/^(Fall|Spring|Summer)[\s-]*(\d{4}|\d{2})$/i);
  if (seasonMatch) {
    const season = seasonMatch[1].toLowerCase();
    const yearFull = seasonMatch[2].length === 4 ? seasonMatch[2].slice(2) : seasonMatch[2];
    let month = 'Sep';
    if (season === 'spring') month = 'Jan';
    if (season === 'summer') month = 'May';
    if (season === 'fall') month = 'Sep';
    return `${month}-${yearFull}`;
  }

  // Formats like 2024-09-01, 2025-01-01, 2026-05-01
  const dateMatch = raw.match(/^(\d{4})[-/](01|05|09)/);
  if (dateMatch) {
    const yearShort = dateMatch[1].slice(2);
    const mNum = dateMatch[2];
    const month = mNum === '01' ? 'Jan' : mNum === '05' ? 'May' : 'Sep';
    return `${month}-${yearShort}`;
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
 * 1. Takes student.intake_course (e.g. Fall2025, Spring2026, Sep-25...)
 * 2. Normalizes into canonical intake code via normalizeTermToIntakeCode
 * 3. If that code exists in sheetMapping.intakes of student's major -> returns it
 * 4. If not found in mapping (e.g. student enrolled Fall2023 / Sep-23) ->
 *    fallbacks to the oldest available intake in the sheet (e.g. Sep-24).
 */
export function resolveDefaultIntakeCode(
  student: { intake_course?: string | null; intake?: string | null } | null | undefined,
  sheetMapping: { intakes?: Record<string, any> } | null | undefined
): string | null {
  if (!sheetMapping || !sheetMapping.intakes) return null;
  const availableCodes = Object.keys(sheetMapping.intakes);
  if (availableCodes.length === 0) return null;

  // 1 & 2: Get raw student intake and normalize
  const rawIntake = student?.intake_course || student?.intake || '';
  const normalized = normalizeTermToIntakeCode(rawIntake);

  // 3: If normalized code exists in sheetMapping.intakes -> use it
  if (normalized && sheetMapping.intakes[normalized]) {
    return normalized;
  }

  // 4: Fallback to the oldest available intake in the sheet
  const sorted = [...availableCodes].sort((a, b) => {
    return getIntakeChronologicalOrder(a) - getIntakeChronologicalOrder(b);
  });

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
