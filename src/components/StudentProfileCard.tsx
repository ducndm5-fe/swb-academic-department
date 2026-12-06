import React from 'react';
import { CheckCircle, Sparkles, Info } from 'lucide-react';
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
  const isTarget = isTargetStatus(student.status);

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
    <section className="bg-surface rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card) p-4 sm:p-5">
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
        {/* Left: Avatar & Basic Information */}
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="w-12 h-12 rounded-[var(--radius-lg)] bg-brand-red text-white flex items-center justify-center font-bold text-base tracking-tight shrink-0">
            {initials}
          </div>

          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg sm:text-xl font-bold text-ink-primary tracking-tight">
                {student.full_name}
              </h1>
              <span className="font-mono text-xs font-semibold px-2 py-0.5 bg-surface-subtle text-ink-primary rounded-[var(--radius-sm)] border border-border-hairline">
                {student.student_code}
              </span>
              {student.student_code_au && (
                <span className="font-mono text-xs text-ink-secondary">
                  AU: {student.student_code_au}
                </span>
              )}
            </div>

            {/* Unboxed Metadata row */}
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-secondary">
              <span className="font-mono text-ink-primary">{student.student_login}</span>
              <span aria-hidden="true" className="text-ink-muted">·</span>
              <span>{student.gender || 'Unspecified Gender'}</span>
              {student.dob && (
                <>
                  <span aria-hidden="true" className="text-ink-muted">·</span>
                  <span>
                    DOB: <span className="font-mono">{student.dob}</span>
                  </span>
                </>
              )}
              {student.scholarship && (
                <>
                  <span aria-hidden="true" className="text-ink-muted">·</span>
                  <span className="font-semibold text-status-warning">
                    Scholarship {student.scholarship}
                  </span>
                </>
              )}
            </div>

            {/* Academic program & compact credit/enrolment readouts */}
            <div className="pt-0.5 text-xs text-ink-secondary flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="font-semibold text-ink-primary">
                {student.course_intake || student.curriculum || 'Unassigned Major'}
              </span>
              {student.major_intake && (
                <>
                  <span aria-hidden="true" className="text-ink-muted">/</span>
                  <span className="text-brand-red font-semibold">Major: {student.major_intake}</span>
                </>
              )}
              <span aria-hidden="true" className="text-ink-muted">·</span>
              <span
                className="font-medium text-status-elective"
                title="Earned CPS includes completed Core, Major, Elective (GC/VOV = 0 CPS)"
              >
                CPS:{' '}
                <span className="font-mono tabular-nums font-bold">
                  {profile.totalEarnedCPS.toFixed(1)}
                </span>{' '}
                / 300 Standard
                {profile.totalStudyingCPS > 0 ? ` (+${profile.totalStudyingCPS.toFixed(1)} studying)` : ''}
              </span>
              <span aria-hidden="true" className="text-ink-muted">·</span>
              <span
                className="font-medium text-status-studying"
                title="Current enrolled subjects: Academic Studying + GC/VOV"
              >
                Enrolled:{' '}
                <span className="font-mono tabular-nums font-semibold">
                  {profile.studyingCount}
                </span>{' '}
                units +{' '}
                <span className="font-mono tabular-nums font-semibold">
                  {profile.studyingGcCount}
                </span>{' '}
                GC/VOV
              </span>
              {profile.exemptionCount > 0 && (
                <>
                  <span aria-hidden="true" className="text-ink-muted">·</span>
                  <StatusBadge
                    variant="exempt"
                    icon={<Sparkles className="w-3 h-3" />}
                    mono
                    title={`Exempted ${profile.exemptionCount} units totaling +${profile.totalExemptionCPS} CPS`}
                  >
                    Exempted: {profile.exemptionCount} (+{profile.totalExemptionCPS} CPS)
                  </StatusBadge>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Right: Status badge & Intake metadata */}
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

          <p className="text-[11px] text-ink-muted">
            Intake Term:{' '}
            <strong className="text-ink-primary font-mono">
              {formatSemester(student.intake_course || student.intake) || 'Unassigned'}
            </strong>
            {intakeCode && isTarget && (
              <span>
                {' '}
                · Sequence Block:{' '}
                <strong className="font-mono text-ink-primary">{formatSemester(intakeCode)}</strong>
              </span>
            )}
          </p>
        </div>
      </div>

      {/* Target status vs Non-target status strip */}
      <div className="mt-4 pt-3 border-t border-border-hairline flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          {isTarget ? (
            <>
              <span className="text-ink-muted font-medium">Applied Sequence Sheet:</span>
              {sheetCode ? (
                <span className="font-mono font-semibold text-ink-primary bg-surface-subtle px-2 py-0.5 rounded-[var(--radius-sm)] border border-border-hairline">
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

        <div>
          {isTarget ? (
            <span className="text-status-completed font-medium flex items-center gap-1">
              ✓ Target Group Student: Full 9-term degree pathway matrix displayed.
            </span>
          ) : (
            <span className="text-ink-secondary flex items-center gap-1">
              ℹ Non-Target Group Student: Basic student info and transcript view only.
            </span>
          )}
        </div>
      </div>
    </section>
  );
};
