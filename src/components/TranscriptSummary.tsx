import React from 'react';
import { CheckCircle2, RotateCw, XCircle, Award } from 'lucide-react';
import { StudentTranscriptProfile } from '../types';

interface TranscriptSummaryProps {
  profile: StudentTranscriptProfile;
}

export const TranscriptSummary: React.FC<TranscriptSummaryProps> = ({ profile }) => {
  const earnedCpsDisplay = Number.isInteger(profile.totalEarnedCPS)
    ? String(profile.totalEarnedCPS)
    : profile.totalEarnedCPS.toFixed(1);

  const studyingCpsDisplay = Number.isInteger(profile.totalStudyingCPS)
    ? String(profile.totalStudyingCPS)
    : profile.totalStudyingCPS.toFixed(1);

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
      {/* 1. Completed Units (CORE, MAJOR, ELECTIVE only) */}
      <div className="bg-surface p-4 rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card)">
        <div className="flex items-center justify-between text-xs text-ink-secondary mb-1.5">
          <span className="font-semibold">Completed Units</span>
          <CheckCircle2 className="w-4 h-4 text-status-completed" />
        </div>
        <div className="flex items-baseline gap-2">
          <span className="text-2xl font-bold text-ink-primary font-mono tabular-nums tracking-tight">
            {profile.completedCount}
          </span>
          <span className="text-xs font-semibold text-status-completed">
            passed (Pass / Transfer)
          </span>
        </div>
        <div className="text-[11px] text-ink-muted mt-1.5 flex flex-col gap-0.5">
          <span className="font-medium text-ink-secondary">
            Core + Major + Elective only (excl. GC/VOV)
          </span>
          {profile.completedGcCount > 0 && (
            <span>(+ {profile.completedGcCount} GC/VOV completed · 0 CPS)</span>
          )}
          {profile.exemptionCount > 0 && (
            <span>Includes {profile.exemptionCount} academic exemptions</span>
          )}
        </div>
      </div>

      {/* 2. Enrolled This Term (Studying + GC/VOV) */}
      <div className="bg-surface p-4 rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card)">
        <div className="flex items-center justify-between text-xs text-ink-secondary mb-1.5">
          <span className="font-semibold">Enrolled This Term</span>
          <RotateCw className="w-4 h-4 text-status-studying" />
        </div>
        <div className="flex flex-wrap items-baseline gap-1.5">
          <span className="text-2xl font-bold text-ink-primary font-mono tabular-nums tracking-tight">
            {profile.studyingCount}
          </span>
          <span className="text-xs font-semibold text-status-studying">units (Studying)</span>
          <span className="text-xs font-semibold text-ink-muted">+</span>
          <span className="text-lg font-bold text-ink-secondary font-mono tabular-nums">
            {profile.studyingGcCount}
          </span>
          <span className="text-xs font-semibold text-ink-secondary">GC/VOV units</span>
        </div>
        <p className="text-[11px] text-status-studying font-medium mt-1.5">
          *Enrolled academic units count towards prerequisites · GC/VOV = 0 CPS
        </p>
      </div>

      {/* 3. Failed / Need to Retake */}
      <div className="bg-surface p-4 rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card)">
        <div className="flex items-center justify-between text-xs text-ink-secondary mb-1.5">
          <span className="font-semibold">Pending Retakes</span>
          <XCircle className="w-4 h-4 text-status-failed" />
        </div>
        <div className="flex items-baseline gap-2">
          <span className="text-2xl font-bold text-ink-primary font-mono tabular-nums tracking-tight">
            {profile.failedCount}
          </span>
          <span className="text-xs font-semibold text-status-failed">failed units (Fail)</span>
        </div>
        <p className="text-[11px] text-ink-muted mt-1.5">
          {profile.failedCount > 0
            ? `${profile.failedCount} academic units need to be retaken`
            : 'No pending failed academic units'}
          {profile.failedGcCount > 0 ? ` (+ ${profile.failedGcCount} GC/VOV failed)` : ''}
        </p>
      </div>

      {/* 4. Total Earned CPS */}
      <div className="bg-surface p-4 rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card)">
        <div className="flex items-center justify-between text-xs text-ink-secondary mb-1.5">
          <span className="font-semibold">Total Earned CPS</span>
          <Award className="w-4 h-4 text-status-elective" />
        </div>
        <div className="flex flex-wrap items-baseline gap-1.5">
          <span className="text-2xl font-bold text-ink-primary font-mono tabular-nums tracking-tight">
            {earnedCpsDisplay}
          </span>
          <span className="text-xs font-semibold text-status-elective">/ 300 Standard CPS</span>
          {profile.totalStudyingCPS > 0 && (
            <span className="text-[11px] font-semibold text-status-studying bg-status-studying-bg px-1.5 py-0.5 rounded-[var(--radius-sm)] border border-status-studying-border font-mono tabular-nums">
              + {studyingCpsDisplay} CPS studying
            </span>
          )}
        </div>
        <div className="text-[11px] text-ink-muted mt-1.5 flex flex-col gap-0.5">
          <span className="font-medium text-ink-secondary">
            Counted from completed Core, Major, and Elective
          </span>
          <span>GC / VOV carries 0 credit points and is excluded from academic counts</span>
        </div>
      </div>
    </div>
  );
};
