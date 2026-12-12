import React, { useState } from 'react';
import { CheckCircle, Info, Phone, Mail, Copy, Check } from 'lucide-react';
import { Student, StudentTranscriptProfile } from '../types';
import { isTargetStatus, getMajorDisplayName, getStatusLabel } from '../utils/mappingRules';
import { formatSemester } from '../utils/formatSemester';
import { StatusBadge, StatusVariant } from './ui';

interface StudentProfileCardProps {
  student: Student;
  profile: StudentTranscriptProfile;
  sheetCode: string | null;
  intakeCode: string | null;
  ruleMatched?: string;
}

export const StudentProfileCard: React.FC<StudentProfileCardProps> = ({
  student,
  profile,
  sheetCode,
  intakeCode,
  ruleMatched,
}) => {
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const isTarget = isTargetStatus(student.status);

  const handleCopy = (fieldKey: string, value: string) => {
    if (!value) return;
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedField(fieldKey);
    window.setTimeout(() => {
      setCopiedField((prev) => (prev === fieldKey ? null : prev));
    }, 1500);
  };

  const studentPhone = student.phone_student?.trim() || '';
  const schoolEmail = student.email?.trim() || '';
  const personalEmail = student.personal_email?.trim() || '';
  const primaryEmail = schoolEmail || personalEmail;
  const secondaryPersonalEmail =
    schoolEmail && personalEmail && schoolEmail.toLowerCase() !== personalEmail.toLowerCase()
      ? personalEmail
      : '';

  const getStatusVariant = (status: string): StatusVariant => {
    const s = status.toLowerCase();
    if (s.includes('intake course')) return 'completed';
    if (s.includes('waiting') || s.includes('graduation')) return 'warning';
    if (s.includes('defer')) return 'studying';
    if (s.includes('graduated')) return 'elective';
    return 'neutral';
  };

  const initials = student.full_name
    ? student.full_name
        .split(' ')
        .slice(-2)
        .map((w) => w[0])
        .join('')
    : 'SV';

  return (
    <section className="bg-surface rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card) p-5 sm:p-6">
      {/* Row 1: Identity Header & Cohort Status */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <div className="w-12 h-12 rounded-[var(--radius-md)] bg-brand-red text-white flex items-center justify-center font-bold text-base tracking-tight shrink-0">
            {initials}
          </div>

          <div className="min-w-0 space-y-1">
            <h1 className="text-lg sm:text-xl font-bold text-ink-primary tracking-tight truncate">
              {student.full_name}
            </h1>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-ink-secondary font-mono tabular-nums">
              <span className="font-semibold text-ink-primary">{student.student_code}</span>
              {student.student_code_au && (
                <>
                  <span aria-hidden="true" className="text-ink-muted">·</span>
                  <span>AU {student.student_code_au}</span>
                </>
              )}
              {student.student_login && (
                <>
                  <span aria-hidden="true" className="text-ink-muted">·</span>
                  <span>{student.student_login}</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-col lg:items-end gap-1.5 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge
              variant={getStatusVariant(student.status)}
              icon={
                isTarget ? (
                  <CheckCircle className="w-3.5 h-3.5" />
                ) : (
                  <Info className="w-3.5 h-3.5" />
                )
              }
            >
              {getStatusLabel(student.status)}
            </StatusBadge>

            <StatusBadge variant={isTarget ? 'completed' : 'neutral'}>
              {isTarget ? 'Target Group' : 'Other Group'}
            </StatusBadge>
          </div>

          <div className="text-xs text-ink-secondary flex flex-wrap items-center gap-x-2">
            <span>
              Intake:{' '}
              <strong className="font-mono tabular-nums text-ink-primary">
                {formatSemester(student.intake_course || student.intake) || 'Unassigned'}
              </strong>
            </span>
            {intakeCode && isTarget && (
              <>
                <span aria-hidden="true" className="text-ink-muted">·</span>
                <span>
                  Block:{' '}
                  <strong className="font-mono tabular-nums text-ink-primary">
                    {formatSemester(intakeCode)}
                  </strong>
                </span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Row 2: Structured 4-Column Information Grid */}
      <div className="mt-5 pt-4 border-t border-border-hairline grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-4">
        {/* Column 1: Academic Program */}
        <div className="min-w-0 space-y-1">
          <p className="text-[11px] font-medium text-ink-muted">Chương trình &amp; Chuyên ngành</p>
          <p className="text-xs font-semibold text-ink-primary leading-snug">
            {student.course_intake || student.curriculum || 'Unassigned Major'}
          </p>
          {student.major_intake && (
            <p className="text-xs font-medium text-brand-red leading-snug">
              Major: {student.major_intake}
            </p>
          )}
        </div>

        {/* Column 2: Personal Details */}
        <div className="min-w-0 space-y-1">
          <p className="text-[11px] font-medium text-ink-muted">Thông tin cá nhân</p>
          <p className="text-xs text-ink-primary leading-snug">
            <span>{student.gender || 'Chưa rõ giới tính'}</span>
            {student.dob && (
              <>
                <span aria-hidden="true" className="text-ink-muted mx-1.5">·</span>
                <span className="font-mono tabular-nums text-ink-secondary">{student.dob}</span>
              </>
            )}
          </p>
          {student.scholarship && (
            <p className="text-xs font-semibold text-status-warning leading-snug">
              Scholarship {student.scholarship}
            </p>
          )}
        </div>

        {/* Column 3: Contact Info (Phone & Email) */}
        <div className="min-w-0 space-y-1">
          <p className="text-[11px] font-medium text-ink-muted">Liên hệ sinh viên</p>
          <div className="space-y-1 text-xs">
            <div className="flex items-center gap-1.5 min-w-0">
              <Phone className="w-3.5 h-3.5 text-ink-muted shrink-0" />
              {studentPhone ? (
                <button
                  type="button"
                  onClick={() => handleCopy('phone', studentPhone)}
                  title="Nhấp để sao chép SĐT sinh viên"
                  className="inline-flex items-center gap-1.5 font-mono tabular-nums text-ink-primary hover:text-brand-red transition-colors cursor-pointer min-w-0"
                >
                  <span className="truncate">{studentPhone}</span>
                  {copiedField === 'phone' ? (
                    <Check className="w-3 h-3 text-status-completed shrink-0" />
                  ) : (
                    <Copy className="w-3 h-3 text-ink-muted opacity-60 shrink-0" />
                  )}
                </button>
              ) : (
                <span className="text-ink-muted">Chưa có SĐT</span>
              )}
            </div>

            <div className="flex items-center gap-1.5 min-w-0">
              <Mail className="w-3.5 h-3.5 text-ink-muted shrink-0" />
              {primaryEmail ? (
                <button
                  type="button"
                  onClick={() => handleCopy('email', primaryEmail)}
                  title={`Nhấp để sao chép: ${primaryEmail}`}
                  className="inline-flex items-center gap-1.5 font-mono text-ink-primary hover:text-brand-red transition-colors cursor-pointer min-w-0 max-w-full"
                >
                  <span className="truncate">{primaryEmail}</span>
                  {copiedField === 'email' ? (
                    <Check className="w-3 h-3 text-status-completed shrink-0" />
                  ) : (
                    <Copy className="w-3 h-3 text-ink-muted opacity-60 shrink-0" />
                  )}
                </button>
              ) : (
                <span className="text-ink-muted">Chưa có email</span>
              )}
            </div>

            {secondaryPersonalEmail && (
              <div className="flex items-center gap-1.5 min-w-0 pl-5">
                <button
                  type="button"
                  onClick={() => handleCopy('personal_email', secondaryPersonalEmail)}
                  title={`Email cá nhân — nhấp để sao chép: ${secondaryPersonalEmail}`}
                  className="inline-flex items-center gap-1.5 text-ink-secondary hover:text-brand-red transition-colors cursor-pointer min-w-0 max-w-full"
                >
                  <span className="font-mono truncate">{secondaryPersonalEmail}</span>
                  {copiedField === 'personal_email' ? (
                    <Check className="w-3 h-3 text-status-completed shrink-0" />
                  ) : (
                    <Copy className="w-3 h-3 text-ink-muted opacity-60 shrink-0" />
                  )}
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Column 4: Credits & Enrolment */}
        <div className="min-w-0 space-y-1">
          <p className="text-[11px] font-medium text-ink-muted">Tín chỉ &amp; Đăng ký hiện tại</p>
          <p
            className="text-xs font-medium text-ink-primary leading-snug"
            title="Earned CPS includes completed Core, Major, Elective (GC/VOV = 0 CPS)"
          >
            <span className="text-status-elective font-mono tabular-nums font-bold">
              {profile.totalEarnedCPS.toFixed(1)}
            </span>
            <span className="text-ink-secondary font-mono tabular-nums"> / 300 CPS</span>
            {profile.totalStudyingCPS > 0 && (
              <span className="text-ink-muted font-mono tabular-nums">
                {' '}
                (+{profile.totalStudyingCPS.toFixed(1)} studying)
              </span>
            )}
          </p>
          <p
            className="text-xs text-ink-secondary leading-snug"
            title="Current enrolled subjects: Academic Studying + GC/VOV"
          >
            <span>Đang học: </span>
            <span className="font-mono tabular-nums font-semibold text-status-studying">
              {profile.studyingCount}
            </span>
            <span> môn</span>
            <span aria-hidden="true" className="text-ink-muted mx-1.5">·</span>
            <span className="font-mono tabular-nums font-semibold text-status-studying">
              {profile.studyingGcCount}
            </span>
            <span> GC/VOV</span>
            {profile.exemptionCount > 0 && (
              <>
                <span aria-hidden="true" className="text-ink-muted mx-1.5">·</span>
                <span
                  className="font-medium text-status-exempt font-mono tabular-nums"
                  title={`Exempted ${profile.exemptionCount} units totaling +${profile.totalExemptionCPS} CPS`}
                >
                  Miễn {profile.exemptionCount} (+{profile.totalExemptionCPS})
                </span>
              </>
            )}
          </p>
        </div>
      </div>

      {/* Row 3: Applied Sequence Sheet Footer */}
      <div className="mt-4 pt-3 border-t border-border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
          {isTarget ? (
            <>
              <span className="text-ink-muted font-medium">Applied Sequence Sheet:</span>
              {sheetCode ? (
                <span className="font-mono font-semibold text-ink-primary">
                  {sheetCode} · {getMajorDisplayName(sheetCode)}
                </span>
              ) : (
                <StatusBadge variant="warning">Major / Sequence Sheet not determined</StatusBadge>
              )}
              {ruleMatched && <span className="text-ink-secondary">({ruleMatched})</span>}
            </>
          ) : (
            <span className="text-ink-secondary">
              9-term pathway is not applicable for this cohort ({getStatusLabel(student.status)}).
            </span>
          )}
        </div>

        <div className="shrink-0">
          {isTarget ? (
            <span className="text-status-completed font-medium">
              ✓ Target Group Student: Full 9-term degree pathway matrix displayed.
            </span>
          ) : (
            <span className="text-ink-secondary">
              ℹ Non-Target Group Student: Basic student info and transcript view only.
            </span>
          )}
        </div>
      </div>
    </section>
  );
};
