import { EnglishCertType, EnglishQualificationRecord } from '../../services/englishQualService';

export type QualEvalStatus = 'MET' | 'CONDITIONAL' | 'NOT_MET' | 'MISSING' | 'EXEMPT';

export type StudentEnglishPolicy =
  | 'EXEMPT'
  | 'INTAKE_COURSE'
  | 'PRE_UNI_OR_B2'
  | 'OTHER';

/**
 * Classify a student's English requirement policy from their current Status SV.
 * - SUT Completed and Waiting for graduation / Graduation => EXEMPT (no binding condition)
 * - Intake course => must meet standard; below threshold => "Cần update mức đạt"
 * - Intake Pre.Uni (GC) / Waiting for B2 => missing or below threshold => "Cần bổ sung"
 */
export function classifyStudentEnglishPolicy(status?: string | null): StudentEnglishPolicy {
  const s = String(status || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  if (!s) return 'OTHER';
  if (
    s.includes('sut completed and waiting for graduation') ||
    s.includes('waiting for graduation') ||
    s === 'graduation' ||
    s === 'graduated' ||
    s.startsWith('graduation ')
  ) {
    return 'EXEMPT';
  }
  if (s.includes('intake course')) {
    return 'INTAKE_COURSE';
  }
  if (
    s.includes('waiting for b2') ||
    s.includes('intake pre.uni') ||
    s.includes('pre.uni (gc)') ||
    s.includes('pre-uni')
  ) {
    return 'PRE_UNI_OR_B2';
  }
  return 'OTHER';
}

export interface CertTypeMeta {
  key: EnglishCertType;
  label: string;
  shortLabel: string;
  requirementText: string;
  inputHint: string;
  /** Date cutoff (YYYY-MM-DD): test_date must be strictly AFTER this date */
  minTestDateAfter?: string;
  minTestDateLabel?: string;
  /** Suggested overall options for level-based certificates */
  levelPresets?: string[];
  color: string;
  softBg: string;
  borderColor: string;
  textColor: string;
  defaultValidYears?: number;
}

export const ENGLISH_CERT_TYPES: CertTypeMeta[] = [
  {
    key: 'IELTS',
    label: 'IELTS (Academic)',
    shortLabel: 'IELTS',
    requirementText: '5.5 overall (no band requirement)',
    inputHint: 'Ví dụ: 5.5, 6.0, 6.5 (thang 0–9)',
    color: '#1D4ED8',
    softBg: '#EFF6FF',
    borderColor: '#BFDBFE',
    textColor: '#1E40AF',
    defaultValidYears: 2,
  },
  {
    key: 'TOEFL_IBT',
    label: 'TOEFL iBT',
    shortLabel: 'TOEFL iBT',
    requirementText: '46 overall (no band requirement)',
    inputHint: 'Ví dụ: 46, 65, 80 (thang 0–120)',
    color: '#0369A1',
    softBg: '#F0F9FF',
    borderColor: '#BAE6FD',
    textColor: '#075985',
    defaultValidYears: 2,
  },
  {
    key: 'TOEFL',
    label: 'TOEFL (ITP / PBT)',
    shortLabel: 'TOEFL',
    requirementText: '500 overall',
    inputHint: 'Ví dụ: 500, 520, 550 (thang 310–677)',
    color: '#0F766E',
    softBg: '#F0FDFA',
    borderColor: '#99F6E4',
    textColor: '#115E59',
    defaultValidYears: 2,
  },
  {
    key: 'APTIS',
    label: 'Aptis',
    shortLabel: 'Aptis',
    requirementText: 'B2 (Test must be taken after 31/3/2023)',
    inputHint: 'Chọn hoặc nhập CEFR: B1, B2, C, C1, C2',
    minTestDateAfter: '2023-03-31',
    minTestDateLabel: '31/03/2023',
    levelPresets: ['A1', 'A2', 'B1', 'B2', 'C', 'C1', 'C2'],
    color: '#7C3AED',
    softBg: '#F5F3FF',
    borderColor: '#DDD6FE',
    textColor: '#6D28D9',
  },
  {
    key: 'PEIC',
    label: 'PEIC',
    shortLabel: 'PEIC',
    requirementText: 'Level 3 (Test must be taken after 5/1/2024)',
    inputHint: 'Chọn hoặc nhập: Level 1, Level 2, Level 3, Level 4, Level 5',
    minTestDateAfter: '2024-01-05',
    minTestDateLabel: '05/01/2024',
    levelPresets: ['Level 1', 'Level 2', 'Level 3', 'Level 4', 'Level 5'],
    color: '#B45309',
    softBg: '#FFFBEB',
    borderColor: '#FDE68A',
    textColor: '#92400E',
  },
  {
    key: 'PTE',
    label: 'PTE (Academic)',
    shortLabel: 'PTE',
    requirementText: '59 (Test must be taken after 30/8/2024)',
    inputHint: 'Ví dụ: 59, 65, 70 (thang 10–90)',
    minTestDateAfter: '2024-08-30',
    minTestDateLabel: '30/08/2024',
    color: '#0E7490',
    softBg: '#ECFEFF',
    borderColor: '#A5F3FC',
    textColor: '#155E75',
    defaultValidYears: 2,
  },
  {
    key: 'VSTEP',
    label: 'VSTEP',
    shortLabel: 'VSTEP',
    requirementText: 'Level 4 (B2)',
    inputHint: 'Chọn bậc (Level 3–5 / B1–C1) hoặc điểm thang 10 (≥ 6.0 = B2)',
    levelPresets: ['Level 3 (B1)', 'Level 4 (B2)', 'Level 5 (C1)'],
    color: '#BE185D',
    softBg: '#FDF2F8',
    borderColor: '#FBCFE8',
    textColor: '#9D174D',
    defaultValidYears: 2,
  },
  {
    key: 'OTHER',
    label: 'Khác (Other)',
    shortLabel: 'Khác',
    requirementText: 'Cần kiểm tra thủ công theo quy định hiện hành',
    inputHint: 'Nhập điểm hoặc bậc trình độ ghi trên chứng chỉ',
    color: '#475569',
    softBg: '#F1F5F9',
    borderColor: '#CBD5E1',
    textColor: '#334155',
  },
];

export const ENGLISH_CERT_MAP: Record<EnglishCertType, CertTypeMeta> = ENGLISH_CERT_TYPES.reduce(
  (acc, item) => {
    acc[item.key] = item;
    return acc;
  },
  {} as Record<EnglishCertType, CertTypeMeta>
);

export const QUAL_STATUS_META: Record<
  QualEvalStatus,
  { label: string; shortLabel: string; color: string; bg: string; border: string }
> = {
  MET: {
    label: 'Đạt chuẩn',
    shortLabel: 'Đạt chuẩn',
    color: '#047857',
    bg: '#ECFDF5',
    border: '#A7F3D0',
  },
  CONDITIONAL: {
    label: 'Cần kiểm tra',
    shortLabel: 'Cần kiểm tra',
    color: '#B45309',
    bg: '#FFFBEB',
    border: '#FDE68A',
  },
  NOT_MET: {
    label: 'Chưa đạt',
    shortLabel: 'Chưa đạt',
    color: '#BE123C',
    bg: '#FFF1F2',
    border: '#FECDD3',
  },
  MISSING: {
    label: 'Chưa nhập',
    shortLabel: 'Chưa nhập',
    color: '#64748B',
    bg: '#F1F5F9',
    border: '#E2E8F0',
  },
  EXEMPT: {
    label: 'Không ràng ĐK',
    shortLabel: 'Miễn ràng ĐK',
    color: '#0F766E',
    bg: '#F0FDFA',
    border: '#99F6E4',
  },
};

export interface QualEvaluationResult {
  status: QualEvalStatus;
  policy: StudentEnglishPolicy;
  actionNote: string | null;
  scorePass: boolean | null;
  datePass: boolean | null;
  expiryPass: boolean | null;
  reasons: string[];
  summary: string;
}

function parseNumericScore(raw?: string | null): number | null {
  if (!raw) return null;
  const cleaned = String(raw).trim().replace(',', '.');
  const match = cleaned.match(/-?\d+(\.\d+)?/);
  if (!match) return null;
  const num = Number(match[0]);
  return Number.isFinite(num) ? num : null;
}

/**
 * Compare CEFR levels: A1(1), A2(2), B1(3), B2(4), C/C1(5), C2(6)
 */
function parseCefrRank(raw?: string | null): number | null {
  if (!raw) return null;
  const u = String(raw).trim().toUpperCase();
  if (/\bC2\b/.test(u)) return 6;
  if (/\bC1\b/.test(u)) return 5;
  if (/\bB2\b/.test(u)) return 4;
  if (/\bB1\b/.test(u)) return 3;
  if (/\bA2\b/.test(u)) return 2;
  if (/\bA1\b/.test(u)) return 1;
  if (u === 'C' || /\bLEVEL\s*C\b/.test(u) || /^C\s*\(/.test(u)) return 5;
  if (u === 'B') return 3;
  if (u === 'A') return 1;
  return null;
}

function parsePeicLevel(raw?: string | null): number | null {
  if (!raw) return null;
  const u = String(raw).trim().toUpperCase();
  const lvlMatch = u.match(/(?:LEVEL|LVL|L)\s*(\d)/);
  if (lvlMatch) return Number(lvlMatch[1]);
  if (/^[1-5]$/.test(u)) return Number(u);
  const cefr = parseCefrRank(u);
  if (cefr !== null) {
    // CEFR B2 (4) ~ PEIC Level 3
    if (cefr >= 6) return 5;
    if (cefr === 5) return 4;
    if (cefr === 4) return 3;
    if (cefr === 3) return 2;
    return 1;
  }
  return null;
}

function parseVstepLevel(raw?: string | null): number | null {
  if (!raw) return null;
  const u = String(raw).trim().toUpperCase();
  const lvlMatch = u.match(/(?:LEVEL|BẬC|BAC|LVL|L)\s*(\d)/);
  if (lvlMatch) return Number(lvlMatch[1]);
  const cefr = parseCefrRank(u);
  if (cefr !== null) return cefr; // B2=4, C1=5, B1=3
  const num = parseNumericScore(u);
  if (num !== null) {
    // If user typed 3/4/5/6 as exact integer with no decimals? Wait: on VSTEP 10-point scale, 6.0-8.0 is B2 (Level 4), >=8.5 is C1 (Level 5), 4.0-5.5 is B1 (Level 3)
    if (num >= 8.5) return 5;
    if (num >= 6.0) return 4;
    if (num >= 4.0) return 3;
    return 2;
  }
  return null;
}

export function formatDateVn(iso?: string | null): string {
  if (!iso) return '—';
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return String(iso);
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export function addYearsIso(iso: string, years: number): string | null {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const y = Number(m[1]) + years;
  return `${y}-${m[2]}-${m[3]}`;
}

/**
 * Evaluate a student's English qualification strictly against the standard table image.
 * Optional referenceCommencementDate (YYYY-MM-DD) checks certificate validity until major start date.
 * Optional studentStatus applies status-specific rules:
 * - SUT Completed and Waiting for graduation / Graduation: EXEMPT (không ràng điều kiện)
 * - Intake course: below threshold => "Cần update mức đạt"
 * - Intake Pre.Uni (GC) / Waiting for B2: missing or below threshold => "Cần bổ sung"
 */
export function evaluateEnglishQualification(
  record: EnglishQualificationRecord | null | undefined,
  referenceCommencementDate?: string | null,
  studentStatus?: string | null
): QualEvaluationResult {
  const policy = classifyStudentEnglishPolicy(studentStatus);

  if (policy === 'EXEMPT') {
    return {
      status: 'EXEMPT',
      policy,
      actionNote: null,
      scorePass: null,
      datePass: null,
      expiryPass: null,
      reasons: ['Không cần điều kiện ràng (SUT Completed and Waiting for graduation / Graduation).'],
      summary: 'Không ràng điều kiện',
    };
  }

  if (!record) {
    if (policy === 'PRE_UNI_OR_B2') {
      return {
        status: 'MISSING',
        policy,
        actionNote: 'Cần bổ sung',
        scorePass: null,
        datePass: null,
        expiryPass: null,
        reasons: ['SV Intake Pre.Uni (GC) / Waiting for B2 chưa có điểm — cần bổ sung để đủ điều kiện vào chuyên ngành.'],
        summary: 'Cần bổ sung',
      };
    }
    if (policy === 'INTAKE_COURSE') {
      return {
        status: 'MISSING',
        policy,
        actionNote: 'Cần bổ sung',
        scorePass: null,
        datePass: null,
        expiryPass: null,
        reasons: ['SV Intake course bắt buộc phải đạt chuẩn tiếng Anh — chưa có thông tin bằng.'],
        summary: 'Cần bổ sung',
      };
    }
    return {
      status: 'MISSING',
      policy,
      actionNote: null,
      scorePass: null,
      datePass: null,
      expiryPass: null,
      reasons: ['Chưa nhập thông tin chứng chỉ tiếng Anh.'],
      summary: 'Chưa nhập',
    };
  }

  const meta = ENGLISH_CERT_MAP[record.certificate_type] ?? ENGLISH_CERT_MAP.OTHER;
  const reasons: string[] = [];
  let scorePass: boolean | null = null;
  let datePass: boolean | null = null;
  let expiryPass: boolean | null = null;

  const overallStr = String(record.overall || '').trim();

  // 1. Score / Level evaluation
  switch (record.certificate_type) {
    case 'IELTS': {
      const score = parseNumericScore(overallStr);
      if (score === null) {
        scorePass = null;
        reasons.push('Chưa nhập điểm Overall IELTS (yêu cầu ≥ 5.5).');
      } else if (score >= 5.5) {
        scorePass = true;
      } else {
        scorePass = false;
        reasons.push(`IELTS Overall ${score} chưa đạt (yêu cầu ≥ 5.5).`);
      }
      break;
    }
    case 'TOEFL_IBT': {
      const score = parseNumericScore(overallStr);
      if (score === null) {
        scorePass = null;
        reasons.push('Chưa nhập điểm Overall TOEFL iBT (yêu cầu ≥ 46).');
      } else if (score >= 46) {
        scorePass = true;
      } else {
        scorePass = false;
        reasons.push(`TOEFL iBT Overall ${score} chưa đạt (yêu cầu ≥ 46).`);
      }
      break;
    }
    case 'TOEFL': {
      const score = parseNumericScore(overallStr);
      if (score === null) {
        scorePass = null;
        reasons.push('Chưa nhập điểm TOEFL (yêu cầu ≥ 500).');
      } else if (score >= 500) {
        scorePass = true;
      } else {
        scorePass = false;
        reasons.push(`TOEFL ${score} chưa đạt (yêu cầu ≥ 500).`);
      }
      break;
    }
    case 'APTIS': {
      const rank = parseCefrRank(overallStr);
      if (rank === null) {
        scorePass = null;
        reasons.push('Chưa nhập bậc trình độ Aptis (yêu cầu ≥ B2).');
      } else if (rank >= 4) {
        scorePass = true;
      } else {
        scorePass = false;
        reasons.push(`Aptis "${overallStr}" chưa đạt (yêu cầu ≥ B2).`);
      }
      break;
    }
    case 'PEIC': {
      const lvl = parsePeicLevel(overallStr);
      if (lvl === null) {
        scorePass = null;
        reasons.push('Chưa nhập cấp độ PEIC (yêu cầu ≥ Level 3).');
      } else if (lvl >= 3) {
        scorePass = true;
      } else {
        scorePass = false;
        reasons.push(`PEIC "${overallStr}" chưa đạt (yêu cầu ≥ Level 3).`);
      }
      break;
    }
    case 'PTE': {
      const score = parseNumericScore(overallStr);
      if (score === null) {
        scorePass = null;
        reasons.push('Chưa nhập điểm PTE Overall (yêu cầu ≥ 59).');
      } else if (score >= 59) {
        scorePass = true;
      } else {
        scorePass = false;
        reasons.push(`PTE Overall ${score} chưa đạt (yêu cầu ≥ 59).`);
      }
      break;
    }
    case 'VSTEP': {
      const lvl = parseVstepLevel(overallStr);
      if (lvl === null) {
        scorePass = null;
        reasons.push('Chưa nhập bậc/điểm VSTEP (yêu cầu Level 4 / B2 hoặc ≥ 6.0).');
      } else if (lvl >= 4) {
        scorePass = true;
      } else {
        scorePass = false;
        reasons.push(`VSTEP "${overallStr}" chưa đạt (yêu cầu Level 4 / B2).`);
      }
      break;
    }
    default: {
      scorePass = null;
      reasons.push('Chứng chỉ khác — cần phòng Đào tạo kiểm tra quy đổi thủ công.');
    }
  }

  // 2. Mandatory Test Date cutoff check ("must be taken AFTER ...")
  if (meta.minTestDateAfter) {
    if (!record.test_date) {
      datePass = null;
      reasons.push(
        `Thiếu ngày thi — ${meta.shortLabel} bắt buộc thi sau ngày ${meta.minTestDateLabel}.`
      );
    } else if (record.test_date > meta.minTestDateAfter) {
      datePass = true;
    } else {
      datePass = false;
      reasons.push(
        `Ngày thi ${formatDateVn(record.test_date)} không hợp lệ (${meta.shortLabel} phải thi sau ${meta.minTestDateLabel}).`
      );
    }
  } else {
    datePass = true;
  }

  // 3. Certificate validity check until major commencement date
  const compareDate =
    record.major_commencement_date || referenceCommencementDate || null;
  if (record.expiry_date && compareDate) {
    if (record.expiry_date >= compareDate) {
      expiryPass = true;
    } else {
      expiryPass = false;
      reasons.push(
        `Hết hạn ${formatDateVn(record.expiry_date)} trước ngày vào chuyên ngành ${formatDateVn(compareDate)}.`
      );
    }
  } else if (record.expiry_date && !compareDate) {
    const todayIso = new Date().toISOString().slice(0, 10);
    if (record.expiry_date >= todayIso) {
      expiryPass = true;
    } else {
      expiryPass = false;
      reasons.push(`Chứng chỉ đã hết hạn ngày ${formatDateVn(record.expiry_date)}.`);
    }
  } else {
    expiryPass = null;
  }

  // Determine overall status with student status policy notes
  const notMetActionNote =
    policy === 'INTAKE_COURSE'
      ? 'Cần update mức đạt'
      : policy === 'PRE_UNI_OR_B2'
        ? 'Cần bổ sung'
        : null;

  if (scorePass === false || datePass === false) {
    return {
      status: 'NOT_MET',
      policy,
      actionNote: notMetActionNote,
      scorePass,
      datePass,
      expiryPass,
      reasons,
      summary: notMetActionNote || reasons[0] || 'Chưa đạt chuẩn',
    };
  }

  if (expiryPass === false) {
    return {
      status: 'NOT_MET',
      policy,
      actionNote: notMetActionNote,
      scorePass,
      datePass,
      expiryPass,
      reasons,
      summary: notMetActionNote || reasons[0] || 'Hết hạn chứng chỉ',
    };
  }

  if (
    scorePass === null ||
    (meta.minTestDateAfter && datePass === null) ||
    record.certificate_type === 'OTHER'
  ) {
    const conditionalNote =
      policy === 'INTAKE_COURSE'
        ? 'Cần kiểm tra / update'
        : policy === 'PRE_UNI_OR_B2'
          ? 'Cần bổ sung'
          : null;
    return {
      status: 'CONDITIONAL',
      policy,
      actionNote: conditionalNote,
      scorePass,
      datePass,
      expiryPass,
      reasons: reasons.length > 0 ? reasons : ['Cần kiểm tra bổ sung thông tin chứng chỉ.'],
      summary: conditionalNote || reasons[0] || 'Cần kiểm tra',
    };
  }

  return {
    status: 'MET',
    policy,
    actionNote: null,
    scorePass: true,
    datePass: true,
    expiryPass,
    reasons: [`Đạt chuẩn ${meta.shortLabel} (${meta.requirementText}).`],
    summary: `Đạt chuẩn ${meta.shortLabel}`,
  };
}

export function normalizeCertTypeInput(raw: string): EnglishCertType | null {
  const u = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[_-]+/g, ' ');
  if (!u) return null;
  if (u.includes('IELTS')) return 'IELTS';
  if (u.includes('IBT')) return 'TOEFL_IBT';
  if (u.includes('TOEFL')) return 'TOEFL';
  if (u.includes('APTIS')) return 'APTIS';
  if (u.includes('PEIC') || u.includes('PEARSON TEST OF ENGLISH GENERAL')) return 'PEIC';
  if (u.includes('PTE')) return 'PTE';
  if (u.includes('VSTEP')) return 'VSTEP';
  if (u.includes('OTHER') || u.includes('KHAC') || u.includes('KHÁC')) return 'OTHER';
  return 'OTHER';
}
