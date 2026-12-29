import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  FileText,
  GraduationCap,
  Info,
  Layers,
  Printer,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import { DatasetState, Student, StudentTranscriptProfile } from '../../types';
import { mapMajorToSheet, resolveDefaultIntakeCode } from '../../utils/mappingRules';
import {
  AcademicCategory,
  NormalizedAttemptStatus,
  buildPerformanceReport,
} from '../../utils/performanceReport';
import { PageHeaderBanner } from '../PageHeaderBanner';
import { StudentProfileCard } from '../StudentProfileCard';
import { StudentSearch } from '../StudentSearch';
import { Button, EmptyState, StatusBadge, StatusVariant } from '../ui';

interface PerformanceReportViewProps {
  dataset: DatasetState;
  selectedStudent: Student | null;
  studentProfile: StudentTranscriptProfile | null;
  selectedIntakeCode?: string | null;
  onSelectStudent: (student: Student) => void;
  onSelectCourse: (courseCode: string) => void;
}

function getAttemptStatusVariant(status: NormalizedAttemptStatus): StatusVariant {
  switch (status) {
    case 'Pass':
    case 'Transfer':
      return 'completed';
    case 'Exempt':
      return 'exempt';
    case 'Studying':
      return 'studying';
    case 'Fail':
      return 'failed';
    default:
      return 'neutral';
  }
}

function getCategoryBadgeClass(category: AcademicCategory): string {
  switch (category) {
    case 'Core':
      return 'bg-sky-50 text-sky-700 border-sky-200/80';
    case 'Major':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200/80';
    case 'OJT':
      return 'bg-amber-50 text-amber-700 border-amber-200/80';
    default:
      return 'bg-violet-50 text-violet-700 border-violet-200/80';
  }
}

export const PerformanceReportView: React.FC<PerformanceReportViewProps> = ({
  dataset,
  selectedStudent,
  studentProfile,
  selectedIntakeCode,
  onSelectStudent,
  onSelectCourse,
}) => {
  const [chosenTerm, setChosenTerm] = useState<string>('');
  const [copiedMode, setCopiedMode] = useState<'full' | 'compact' | null>(null);

  // Reset selected term whenever student changes so it auto-picks the student's default term
  useEffect(() => {
    setChosenTerm('');
  }, [selectedStudent?.student_code]);

  const sheetResult = useMemo(() => {
    if (!selectedStudent) return { sheetCode: null as string | null, ruleMatched: '' };
    return mapMajorToSheet(
      selectedStudent.course_intake,
      selectedStudent.major_intake,
      selectedStudent.curriculum
    );
  }, [selectedStudent]);

  const resolvedIntakeCode = useMemo(() => {
    if (!selectedStudent) return null;
    if (selectedIntakeCode) return selectedIntakeCode;
    const mapping = sheetResult.sheetCode ? dataset.sequenceSheets.get(sheetResult.sheetCode) : null;
    return resolveDefaultIntakeCode(selectedStudent, mapping) || selectedStudent.intake_course || null;
  }, [selectedStudent, selectedIntakeCode, sheetResult.sheetCode, dataset.sequenceSheets]);

  const report = useMemo(() => {
    if (!selectedStudent || !studentProfile) return null;
    return buildPerformanceReport({
      student: selectedStudent,
      transcripts: studentProfile.transcripts,
      exemptions: studentProfile.exemptions,
      courseCatalog: dataset.courseCatalog,
      sequenceSheets: dataset.sequenceSheets,
      selectedTermCode: chosenTerm || undefined,
    });
  }, [
    selectedStudent,
    studentProfile,
    dataset.courseCatalog,
    dataset.sequenceSheets,
    chosenTerm,
  ]);

  const handleCopy = async (mode: 'full' | 'compact') => {
    if (!report) return;
    const text = mode === 'full' ? report.narrativePlainText : report.narrativeCompactText;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMode(mode);
      window.setTimeout(() => {
        setCopiedMode((prev) => (prev === mode ? null : prev));
      }, 2000);
    } catch {
      // Fallback for restricted clipboard environments
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      try {
        document.execCommand('copy');
        setCopiedMode(mode);
        window.setTimeout(() => {
          setCopiedMode((prev) => (prev === mode ? null : prev));
        }, 2000);
      } finally {
        document.body.removeChild(textarea);
      }
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const cumDecided = report?.cumulativeOutcomes.decidedAttempts ?? 0;
  const cumPassPct =
    cumDecided > 0 && report
      ? Math.round((report.cumulativeOutcomes.passedAttempts / cumDecided) * 100)
      : 0;
  const cumFailPct =
    cumDecided > 0 && report
      ? Math.round((report.cumulativeOutcomes.failedAttempts / cumDecided) * 100)
      : 0;

  return (
    <div className="space-y-5">
      <PageHeaderBanner
        section="Portal & Students"
        tab="Performance report"
        tone="navy"
        title="Performance report"
        meta={report ? `${report.studentCodeVn} · Excl. VOV & GC` : 'Academic Narrative Report'}
        description="Formal English academic performance narrative by selected term, including enrolment load history, Core/Major/Elective progress, pass/fail record, and cumulative 10-point GPA (VOV & GC excluded)."
        actions={
          report ? (
            <div className="flex items-center gap-2 flex-wrap no-print">
              <Button
                variant="outline"
                size="md"
                onClick={() => handleCopy('full')}
                className="bg-surface hover:bg-surface-subtle"
              >
                {copiedMode === 'full' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-status-completed" />
                    <span className="text-status-completed">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy report</span>
                  </>
                )}
              </Button>
              <Button variant="secondary" size="md" onClick={handlePrint}>
                <Printer className="w-3.5 h-3.5" />
                <span>Print report</span>
              </Button>
            </div>
          ) : undefined
        }
      />

      {/* Student search bar */}
      <div className="no-print">
        <StudentSearch
          students={dataset.students}
          selectedStudent={selectedStudent}
          onSelectStudent={onSelectStudent}
        />
      </div>

      {!selectedStudent || !studentProfile || !report ? (
        <EmptyState
          icon={<GraduationCap className="w-6 h-6 text-ink-muted" />}
          title="Select a student to view Performance report"
          description="Search by student name or ID (e.g., SWD00227) above to generate a detailed academic performance report."
        />
      ) : (
        <div className="space-y-5">
          {/* Student info dashboard card */}
          <StudentProfileCard
            student={selectedStudent}
            profile={studentProfile}
            sheetCode={sheetResult.sheetCode}
            intakeCode={resolvedIntakeCode}
            ruleMatched={sheetResult.ruleMatched}
          />

          {/* Term Selector Bar */}
          <div className="bg-surface border border-border-hairline rounded-[var(--radius-lg)] shadow-(--shadow-card) px-4 py-3 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-[var(--radius-md)] bg-[#eef4ff] text-[#002D72] flex items-center justify-center shrink-0">
                <Calendar className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-ink-primary">Reporting term</p>
                <p className="text-[11px] text-ink-muted truncate">
                  Enrolment history, pass/fail ratios, credit progress, and cumulative GPA recalculate for the selected term (VOV &amp; GC excluded)
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <label htmlFor="perf-term-select" className="text-xs font-semibold text-ink-secondary whitespace-nowrap">
                Term:
              </label>
              <select
                id="perf-term-select"
                value={report.selectedTermCode}
                onChange={(e) => setChosenTerm(e.target.value)}
                disabled={report.selectableTerms.length === 0}
                className="h-9 px-3 pr-8 rounded-[var(--radius-md)] border border-border-hairline bg-surface-subtle/60 hover:bg-surface-subtle focus:bg-surface text-xs font-semibold font-mono text-ink-primary focus:outline-none focus:ring-2 focus:ring-[#002D72]/20 focus:border-[#002D72] disabled:opacity-50"
              >
                {report.selectableTerms.length === 0 ? (
                  <option value="">No academic terms</option>
                ) : (
                  report.allTerms.map((t) => {
                    const orderTag =
                      t.termNumberFromIntake !== null && t.termNumberFromIntake > 0
                        ? ` · Term ${t.termNumberFromIntake}`
                        : '';
                    const studyingTag = t.studyingCount > 0 ? ' (Studying)' : '';
                    return (
                      <option key={t.termCode} value={t.termCode}>
                        {t.termCode}
                        {orderTag}
                        {studyingTag}
                      </option>
                    );
                  })
                )}
              </select>
            </div>
          </div>

          {/* 5-Card Academic KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3.5">
            {/* KPI 1: Cumulative GPA /10 */}
            <div className="bg-surface p-4 rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card)">
              <div className="flex items-center justify-between text-xs text-ink-secondary mb-1.5">
                <span className="font-semibold">Cumulative GPA (/10)</span>
                <Award className="w-4 h-4 text-[#002D72]" />
              </div>
              <div className="flex items-baseline gap-1.5">
                <span className="text-2xl font-bold text-[#002D72] font-mono tabular-nums tracking-tight">
                  {report.gpa.weightedGpa10 !== null ? report.gpa.weightedGpa10.toFixed(2) : '—'}
                </span>
                <span className="text-xs font-semibold text-ink-muted">/ 10</span>
              </div>
              <p className="text-[11px] text-ink-muted mt-1.5 leading-snug">
                {report.gpa.gradedAttemptsCount > 0
                  ? `${report.gpa.gradedAttemptsCount}/${report.gpa.totalAttemptsConsidered} counted (${report.gpa.excludedFromGpaCount} excl.) · Avg ${report.gpa.simpleGpa10?.toFixed(2)}`
                  : 'No eligible marks (Fail / Pass > 0)'}
              </p>
            </div>

            {/* KPI 2: Selected Term & Term Number */}
            <div className="bg-surface p-4 rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card)">
              <div className="flex items-center justify-between text-xs text-ink-secondary mb-1.5">
                <span className="font-semibold">Selected Term</span>
                <Calendar className="w-4 h-4 text-status-studying" />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-bold text-ink-primary font-mono tabular-nums tracking-tight">
                  {report.selectedTermCode || '—'}
                </span>
                {report.selectedTermNumberFromIntake !== null && report.selectedTermNumberFromIntake > 0 && (
                  <span className="text-xs font-semibold text-status-studying">
                    Term {report.selectedTermNumberFromIntake}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-ink-muted mt-1.5 leading-snug">
                Intake:{' '}
                <strong className="font-mono text-ink-secondary">{report.intakeCode}</strong>
                {report.selectedTerm
                  ? ` · ${report.selectedTerm.courseCount} ${report.selectedTerm.courseCount === 1 ? 'subject' : 'subjects'}`
                  : ''}
              </p>
            </div>

            {/* KPI 3: Total Courses Studied */}
            <div className="bg-surface p-4 rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card)">
              <div className="flex items-center justify-between text-xs text-ink-secondary mb-1.5">
                <span className="font-semibold">Subjects Attempted</span>
                <Layers className="w-4 h-4 text-status-elective" />
              </div>
              <div className="flex items-baseline gap-1.5">
                <span className="text-2xl font-bold text-ink-primary font-mono tabular-nums tracking-tight">
                  {report.studiedCounts.total}
                </span>
                <span className="text-xs font-semibold text-ink-muted">
                  ({report.credits.earnedCPS}/{report.credits.standardTotalCPS} CPS)
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-ink-secondary mt-1.5 font-mono tabular-nums">
                <span>Core {report.studiedCounts.core}</span>
                <span className="text-ink-muted">·</span>
                <span>Major {report.studiedCounts.major}</span>
                <span className="text-ink-muted">·</span>
                <span>Elect {report.studiedCounts.elective}</span>
                {report.studiedCounts.ojt > 0 && (
                  <>
                    <span className="text-ink-muted">·</span>
                    <span>OJT {report.studiedCounts.ojt}</span>
                  </>
                )}
              </div>
            </div>

            {/* KPI 4: Cumulative Pass / Fail Ratio (incl. selected term) */}
            <div className="bg-surface p-4 rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card)">
              <div className="flex items-center justify-between text-xs text-ink-secondary mb-1.5">
                <span className="font-semibold">Pass / Fail (incl. term)</span>
                <TrendingUp className="w-4 h-4 text-status-completed" />
              </div>
              <div className="flex items-baseline gap-2 font-mono tabular-nums">
                <span className="text-2xl font-bold text-status-completed tracking-tight">
                  {report.cumulativeOutcomes.passedAttempts}
                </span>
                <span className="text-xs font-semibold text-ink-muted">/ {cumDecided}</span>
                <span className="text-xs font-semibold text-status-failed ml-auto">
                  Fail {report.cumulativeOutcomes.failedAttempts}/{cumDecided}
                </span>
              </div>
              <div className="mt-2 h-1.5 w-full rounded-full bg-surface-subtle overflow-hidden flex">
                {cumDecided > 0 ? (
                  <>
                    <div
                      className="h-full bg-status-completed transition-all"
                      style={{ width: `${cumPassPct}%` }}
                    />
                    <div
                      className="h-full bg-status-failed transition-all"
                      style={{ width: `${cumFailPct}%` }}
                    />
                  </>
                ) : null}
              </div>
            </div>

            {/* KPI 5: Term Load Histogram (incl. selected term) */}
            <div className="bg-surface p-4 rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card)">
              <div className="flex items-center justify-between text-xs text-ink-secondary mb-1.5">
                <span className="font-semibold">
                  Term Load ({report.termLoadUpToSelected.totalTerms} terms)
                </span>
                <BookOpen className="w-4 h-4 text-brand-red" />
              </div>
              <div className="flex flex-wrap gap-1.5 text-center mt-1">
                {report.termLoadUpToSelected.buckets.map((bucket) => (
                  <div
                    key={bucket.size}
                    className="flex-1 min-w-[46px] rounded-[var(--radius-sm)] bg-surface-subtle py-1 px-1"
                  >
                    <div className="text-base font-bold font-mono tabular-nums text-ink-primary leading-tight">
                      {bucket.count}
                    </div>
                    <div className="text-[10px] font-medium text-ink-muted whitespace-nowrap">
                      {bucket.size} {bucket.size === 1 ? 'subj' : 'subjs'}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Main Formal English Narrative Report Card */}
          <section className="bg-surface border border-border-hairline rounded-[var(--radius-xl)] shadow-(--shadow-card) overflow-hidden">
            <div className="px-5 py-4 sm:px-6 border-b border-border-hairline bg-gradient-to-r from-[#eef4ff]/70 via-surface to-surface flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-[var(--radius-md)] bg-[#002D72] text-white flex items-center justify-center shrink-0">
                  <FileText className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-ink-primary tracking-tight">
                    Academic Performance Narrative
                  </h2>
                  <p className="text-xs text-ink-muted">
                    Auto-generated formal English summary from degree-level transcript records (excluding VOV &amp; GC)
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 no-print">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handleCopy('compact')}
                  title="Copy as a single continuous paragraph"
                >
                  {copiedMode === 'compact' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-status-completed" />
                      <span className="text-status-completed">Copied 1 para</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy 1 paragraph</span>
                    </>
                  )}
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => handleCopy('full')}
                  className="bg-[#002D72] hover:bg-[#00205a] text-white"
                >
                  {copiedMode === 'full' ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy report</span>
                    </>
                  )}
                </Button>
              </div>
            </div>

            <div className="p-5 sm:p-7">
              <div className="border-l-4 border-[#002D72] pl-5 sm:pl-6 space-y-4 text-[14px] sm:text-[15px] leading-[1.8] text-ink-primary">
                {/* 1. Identity */}
                <p>
                  Student <strong className="font-bold text-ink-primary">{report.fullName}</strong>{' '}
                  (Swinburne Vietnam ID:{' '}
                  <span className="font-mono font-bold text-[#002D72] bg-[#eef4ff] px-1.5 py-0.5 rounded-[var(--radius-sm)]">
                    {report.studentCodeVn}
                  </span>
                  ; Swinburne Australia ID:{' '}
                  <span className="font-mono font-semibold text-ink-primary bg-surface-subtle px-1.5 py-0.5 rounded-[var(--radius-sm)] border border-border-hairline">
                    {report.studentCodeAu}
                  </span>
                  ; email:{' '}
                  <span className="font-mono text-[13.5px] font-medium text-[#002D72]">
                    {report.swinEmail}
                  </span>
                  ) is enrolled in the{' '}
                  <strong className="font-semibold">
                    {selectedStudent.course_intake || report.majorLabel}
                  </strong>
                  {selectedStudent.major_intake ? (
                    <>
                      , majoring in{' '}
                      <strong className="font-semibold">{selectedStudent.major_intake}</strong>
                    </>
                  ) : null}{' '}
                  program with a course intake of{' '}
                  <span className="font-mono font-bold text-ink-primary bg-surface-subtle px-1.5 py-0.5 rounded-[var(--radius-sm)] border border-border-hairline">
                    {report.intakeCode}
                  </span>{' '}
                  <span className="text-ink-secondary text-[13.5px]">
                    (current cohort status: {selectedStudent.status || 'Active'}).
                  </span>
                </p>

                {/* 2. Cumulative term load (including selected term) */}
                {report.termsUpToSelected.length > 0 ? (
                  <p>
                    Up to{' '}
                    <span className="font-mono font-semibold">{report.selectedTermCode}</span>,
                    across <strong>{report.termsUpToSelected.length}</strong> academic{' '}
                    {report.termsUpToSelected.length === 1 ? 'term' : 'terms'} (excluding VOV and GC
                    subjects), the student took an average of{' '}
                    <strong className="font-mono tabular-nums">
                      {(
                        report.termLoadUpToSelected.totalAttempts / report.termsUpToSelected.length
                      ).toFixed(1)}
                    </strong>{' '}
                    subjects per term, including{' '}
                    {report.termLoadUpToSelected.buckets.map((bucket, idx, arr) => {
                      const isLast = idx === arr.length - 1;
                      const isSecondLast = idx === arr.length - 2;
                      return (
                        <React.Fragment key={bucket.size}>
                          <strong
                            className={`font-mono tabular-nums ${
                              bucket.size >= 4 ? 'text-amber-700' : 'text-ink-primary'
                            }`}
                          >
                            {bucket.count}
                          </strong>{' '}
                          {bucket.count === 1 ? 'term' : 'terms'} with{' '}
                          <strong className="font-mono tabular-nums">{bucket.size}</strong>{' '}
                          {bucket.size === 1 ? 'subject' : 'subjects'}
                          {bucket.terms.length > 0 && (
                            <span className="text-ink-secondary text-[13px]">
                              {' '}
                              ({bucket.terms.join(', ')})
                            </span>
                          )}
                          {arr.length === 2 && idx === 0 && ' and '}
                          {arr.length >= 3 && !isLast && (isSecondLast ? ', and ' : ', ')}
                        </React.Fragment>
                      );
                    })}
                    .
                  </p>
                ) : (
                  <p className="text-ink-secondary">
                    No degree-level academic terms have been recorded for this student yet
                    (excluding VOV and GC subjects).
                  </p>
                )}

                {/* 3. Total courses studied & credit progress */}
                <p>
                  As of{' '}
                  <span className="font-mono font-semibold">
                    {report.selectedTermCode || 'the current term'}
                  </span>
                  , the student has attempted a total of{' '}
                  <strong className="font-mono tabular-nums text-ink-primary">
                    {report.studiedCounts.total}
                  </strong>{' '}
                  unique academic {report.studiedCounts.total === 1 ? 'subject' : 'subjects'}{' '}
                  (excluding VOV and GC), comprising{' '}
                  <span className="font-mono font-bold text-sky-700 bg-sky-50 px-1.5 py-0.5 rounded-[var(--radius-sm)] border border-sky-200/70">
                    {report.studiedCounts.core} Core
                  </span>{' '}
                  <span className="text-ink-secondary text-[13px]">
                    ({report.passedCounts.core} passed, {report.studyingCounts.core} studying,{' '}
                    {report.failedCounts.core} failed)
                  </span>
                  ,{' '}
                  <span className="font-mono font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded-[var(--radius-sm)] border border-emerald-200/70">
                    {report.studiedCounts.major} Major
                  </span>{' '}
                  <span className="text-ink-secondary text-[13px]">
                    ({report.passedCounts.major} passed, {report.studyingCounts.major} studying,{' '}
                    {report.failedCounts.major} failed)
                  </span>
                  {report.studiedCounts.ojt > 0 ? ', ' : ', and '}
                  <span className="font-mono font-bold text-violet-700 bg-violet-50 px-1.5 py-0.5 rounded-[var(--radius-sm)] border border-violet-200/70">
                    {report.studiedCounts.elective} Elective
                  </span>{' '}
                  <span className="text-ink-secondary text-[13px]">
                    ({report.passedCounts.elective} passed, {report.studyingCounts.elective}{' '}
                    studying, {report.failedCounts.elective} failed)
                  </span>
                  {report.studiedCounts.ojt > 0 && (
                    <>
                      , and{' '}
                      <span className="font-mono font-bold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded-[var(--radius-sm)] border border-amber-200/70">
                        {report.studiedCounts.ojt} OJT
                      </span>{' '}
                      <span className="text-ink-secondary text-[13px]">
                        ({report.passedCounts.ojt} passed, {report.studyingCounts.ojt} studying,{' '}
                        {report.failedCounts.ojt} failed)
                      </span>
                    </>
                  )}
                  . In terms of credit progress, the student has earned{' '}
                  <strong className="font-mono tabular-nums text-ink-primary">
                    {report.credits.earnedCPS} / {report.credits.standardTotalCPS} CPS
                  </strong>{' '}
                  <span className="text-ink-secondary text-[13px]">
                    ({report.credits.completionPct}% of standard degree requirements
                    {report.credits.studyingCPS > 0
                      ? `, with an additional ${report.credits.studyingCPS} CPS currently in progress`
                      : ''}
                    ).
                  </span>
                </p>

                {/* 4. Selected term courses */}
                {report.selectedTerm && (
                  <p>
                    In{' '}
                    <span className="font-mono font-bold text-[#002D72] bg-[#eef4ff] px-1.5 py-0.5 rounded-[var(--radius-sm)]">
                      {report.selectedTerm.termCode}
                    </span>{' '}
                    (
                    {report.selectedTermNumberFromIntake !== null &&
                    report.selectedTermNumberFromIntake > 0 ? (
                      <>
                        the{' '}
                        <strong className="text-ink-primary">
                          {report.selectedTermNumberFromIntake}
                          {(() => {
                            const n = report.selectedTermNumberFromIntake;
                            const m100 = n % 100;
                            if (m100 >= 11 && m100 <= 13) return 'th';
                            return n % 10 === 1 ? 'st' : n % 10 === 2 ? 'nd' : n % 10 === 3 ? 'rd' : 'th';
                          })()}{' '}
                          term
                        </strong>{' '}
                        since the <span className="font-mono font-semibold">{report.intakeCode}</span>{' '}
                        course intake
                      </>
                    ) : report.selectedTermNumberFromIntake !== null &&
                      report.selectedTermNumberFromIntake <= 0 ? (
                      <>
                        a term preceding the{' '}
                        <span className="font-mono font-semibold">{report.intakeCode}</span> course
                        intake
                      </>
                    ) : (
                      'order relative to course intake unavailable'
                    )}
                    ), the student {report.selectedTermActionVerb}{' '}
                    <strong className="font-mono tabular-nums">
                      {report.selectedTerm.courseCount}
                    </strong>{' '}
                    academic {report.selectedTerm.courseCount === 1 ? 'subject' : 'subjects'}:{' '}
                    {report.selectedTerm.attempts.map((a, idx, arr) => {
                      const isLast = idx === arr.length - 1;
                      const isSecondLast = idx === arr.length - 2;
                      const statusDetail =
                        a.status === 'Studying'
                          ? 'currently studying'
                          : a.markNumeric !== null
                          ? `${a.status}, mark ${a.markDisplay}/10`
                          : a.status;
                      return (
                        <React.Fragment key={`${a.unitCode}-${idx}`}>
                          <button
                            type="button"
                            onClick={() => onSelectCourse(a.unitCode)}
                            className="inline font-semibold text-ink-primary hover:text-[#002D72] underline decoration-dotted underline-offset-4 transition-colors text-left"
                            title="Click to view subject details & prerequisites"
                          >
                            <span className="font-mono text-[#002D72]">{a.unitCode}</span> -{' '}
                            <span>{a.unitName}</span>
                          </button>{' '}
                          <span className="text-ink-secondary text-[13px]">
                            ({a.category}, {a.cps} CPS, {statusDetail})
                          </span>
                          {arr.length === 2 && idx === 0 && ' and '}
                          {arr.length >= 3 && !isLast && (isSecondLast ? ', and ' : ', ')}
                        </React.Fragment>
                      );
                    })}
                    .
                  </p>
                )}

                {/* 5. Cumulative pass / fail summary (up to & including selected term) */}
                {report.termsUpToSelected.length > 0 && cumDecided > 0 ? (
                  <p>
                    Up to{' '}
                    <span className="font-mono font-semibold">{report.selectedTermCode}</span>{' '}
                    (across <strong>{report.termsUpToSelected.length}</strong> academic{' '}
                    {report.termsUpToSelected.length === 1 ? 'term' : 'terms'}), the student
                    achieved{' '}
                    <span className="inline-flex items-center gap-1 font-mono font-bold text-status-completed bg-status-completed-bg px-1.5 py-0.5 rounded-[var(--radius-sm)] border border-status-completed-border">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {report.cumulativeOutcomes.passedAttempts}/{cumDecided}
                    </span>{' '}
                    passed attempts ({report.cumulativeOutcomes.passRatePct}%) and{' '}
                    <span className="inline-flex items-center gap-1 font-mono font-bold text-status-failed bg-status-failed-bg px-1.5 py-0.5 rounded-[var(--radius-sm)] border border-status-failed-border">
                      <XCircle className="w-3.5 h-3.5" />
                      {report.cumulativeOutcomes.failedAttempts}/{cumDecided}
                    </span>{' '}
                    failed attempts ({report.cumulativeOutcomes.failRatePct}%)
                    {report.cumulativeOutcomes.studyingAttempts > 0 ? (
                      <span className="text-ink-secondary text-[13.5px]">
                        , with {report.cumulativeOutcomes.studyingAttempts}{' '}
                        {report.cumulativeOutcomes.studyingAttempts === 1 ? 'subject' : 'subjects'}{' '}
                        currently in progress ({report.cumulativeOutcomes.totalAttempts} total
                        attempts)
                      </span>
                    ) : null}
                    .
                    {report.cumulativeOutcomes.uniqueTotal !==
                      report.cumulativeOutcomes.totalAttempts && (
                      <span className="text-ink-secondary text-[13.5px]">
                        {' '}
                        On a unique-subject basis, the student has cleared{' '}
                        {report.cumulativeOutcomes.uniquePassed}/
                        {report.cumulativeOutcomes.uniqueTotal} subjects, with{' '}
                        {report.cumulativeOutcomes.uniqueFailed}/
                        {report.cumulativeOutcomes.uniqueTotal} still unpassed.
                      </span>
                    )}
                    {report.cumulativeOutcomes.failedUnits.length > 0 ? (
                      <span className="text-ink-secondary text-[13.5px]">
                        {' '}
                        Failed{' '}
                        {report.cumulativeOutcomes.failedUnits.length === 1 ? 'subject' : 'subjects'}
                        :{' '}
                        {report.cumulativeOutcomes.failedUnits.map((u, idx, arr) => (
                          <React.Fragment key={`${u.unitCode}-${u.termCode}-${idx}`}>
                            <button
                              type="button"
                              onClick={() => onSelectCourse(u.unitCode)}
                              className="inline font-mono font-semibold text-status-failed hover:underline"
                            >
                              {u.unitCode}
                            </button>{' '}
                            - {u.unitName} ({u.termCode}, mark {u.markDisplay})
                            {arr.length === 2 && idx === 0 && ' and '}
                            {arr.length >= 3 &&
                              idx < arr.length - 1 &&
                              (idx === arr.length - 2 ? ', and ' : ', ')}
                          </React.Fragment>
                        ))}
                        .
                      </span>
                    ) : (
                      <span className="text-ink-secondary text-[13.5px]">
                        {' '}
                        The student has recorded no failed academic subjects.
                      </span>
                    )}
                  </p>
                ) : (
                  <p className="text-ink-secondary">
                    No completed pass/fail outcomes are recorded yet up to{' '}
                    {report.selectedTermCode || 'the current term'} (excluding VOV and GC subjects).
                  </p>
                )}

                {/* 6. Cumulative GPA on 10-point scale (Fail + Pass mark > 0 only) */}
                {report.gpa.weightedGpa10 !== null ? (
                  <p>
                    The cumulative credit-weighted GPA through the end of{' '}
                    <span className="font-mono font-semibold">
                      {report.selectedTermCode || 'the current term'}
                    </span>{' '}
                    is{' '}
                    <span className="font-mono font-bold text-[#002D72] bg-[#eef4ff] px-2 py-0.5 rounded-[var(--radius-sm)] border border-[#c8dafc]">
                      {report.gpa.weightedGpa10.toFixed(2)} / 10
                    </span>{' '}
                    <span className="text-ink-secondary text-[13.5px]">
                      across {report.gpa.gradedAttemptsCount} graded academic{' '}
                      {report.gpa.gradedAttemptsCount === 1 ? 'subject' : 'subjects'} (
                      {report.gpa.totalGradedCredits} CPS graded
                      {report.gpa.simpleGpa10 !== null &&
                      Math.abs(report.gpa.simpleGpa10 - report.gpa.weightedGpa10) >= 0.005
                        ? `; unweighted average ${report.gpa.simpleGpa10.toFixed(2)}/10`
                        : ''}
                      {report.gpa.passedOnlyWeightedGpa10 !== null &&
                      report.cumulativeOutcomes.failedAttempts > 0
                        ? `; passed-subjects-only GPA ${report.gpa.passedOnlyWeightedGpa10.toFixed(2)}/10`
                        : ''}
                      {report.gpa.highestMark && report.gpa.lowestMark
                        ? `; highest mark ${report.gpa.highestMark.mark.toFixed(2)} (${report.gpa.highestMark.unitCode}), lowest mark ${report.gpa.lowestMark.mark.toFixed(2)} (${report.gpa.lowestMark.unitCode})`
                        : ''}
                      ).{' '}
                      <strong className="text-ink-primary font-semibold">Note:</strong> GPA is
                      calculated only from <strong>Failed</strong> subjects and{' '}
                      <strong>Passed</strong> subjects with a non-zero mark (&gt; 0).{' '}
                      <strong className="font-mono tabular-nums text-ink-primary">
                        {report.gpa.excludedFromGpaCount}/{report.gpa.totalAttemptsConsidered}
                      </strong>{' '}
                      academic{' '}
                      {report.gpa.totalAttemptsConsidered === 1 ? 'subject' : 'subjects'} attempted
                      so far{' '}
                      {report.gpa.excludedFromGpaCount === 1 ? 'is' : 'are'} not counted in GPA
                      {(() => {
                        const reasons: string[] = [];
                        if (report.gpa.excludedZeroPassCount > 0) {
                          reasons.push(`${report.gpa.excludedZeroPassCount} Pass with mark 0`);
                        }
                        if (report.gpa.excludedOtherStatusCount > 0) {
                          reasons.push(
                            `${report.gpa.excludedOtherStatusCount} Transfer/Exempt/other`
                          );
                        }
                        if (report.gpa.excludedNonNumericCount > 0) {
                          reasons.push(
                            `${report.gpa.excludedNonNumericCount} non-numeric/no mark`
                          );
                        }
                        if (report.gpa.excludedStudyingCount > 0) {
                          reasons.push(`${report.gpa.excludedStudyingCount} currently studying`);
                        }
                        return reasons.length > 0 ? ` (${reasons.join(', ')})` : '';
                      })()}
                      . All VOV and GC subjects are strictly excluded.
                    </span>
                  </p>
                ) : (
                  <p className="text-ink-secondary">
                    No eligible Failed subjects or Passed subjects with a non-zero mark (&gt; 0) are
                    currently available to compute a cumulative GPA on the 10-point scale (
                    <strong className="font-mono tabular-nums text-ink-primary">
                      {report.gpa.excludedFromGpaCount}/{report.gpa.totalAttemptsConsidered}
                    </strong>{' '}
                    academic subjects attempted so far are not counted in GPA; VOV and GC subjects
                    are excluded).
                  </p>
                )}
              </div>

              {/* Exclusion note footer */}
              <div className="mt-6 pt-3.5 border-t border-border-hairline flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11.5px] text-ink-muted">
                <span className="inline-flex items-center gap-1.5 text-ink-secondary font-medium">
                  <Info className="w-3.5 h-3.5 text-[#002D72]" />
                  Scope &amp; exclusions:
                </span>
                <span>Excluded {report.excludedGcVovCount} VOV/GC records</span>
                {report.excludedPlaceholderCount > 0 && (
                  <span>· Ignored {report.excludedPlaceholderCount} unenrolled placeholder rows</span>
                )}
                {report.excludedNoTermCount > 0 && (
                  <span>· {report.excludedNoTermCount} rows missing term</span>
                )}
                <span>
                  · GPA rule: Fail + Pass (mark &gt; 0) only ({report.gpa.excludedFromGpaCount}/
                  {report.gpa.totalAttemptsConsidered} not counted)
                </span>
                {report.academicExemptionCount > 0 && (
                  <span>· {report.academicExemptionCount} academic exemptions tracked separately</span>
                )}
                {report.overallWeightedGpa10 !== null &&
                  report.selectedTermCode !== report.defaultTermCode && (
                    <span className="text-[#002D72] font-medium">
                      · Full transcript GPA: {report.overallWeightedGpa10.toFixed(2)}/10
                    </span>
                  )}
              </div>
            </div>
          </section>

          {/* Supporting Term-by-Term Breakdown Table */}
          {report.allTerms.length > 0 && (
            <section className="bg-surface border border-border-hairline rounded-[var(--radius-lg)] shadow-(--shadow-card) overflow-hidden">
              <div className="px-5 py-3.5 sm:px-6 border-b border-border-hairline bg-surface-subtle/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-ink-primary tracking-tight">
                    Term-by-Term Academic Breakdown (excl. VOV &amp; GC)
                  </h2>
                  <p className="text-[11.5px] text-ink-muted">
                    Click a term row to switch the reporting term · Click a unit code to view prerequisites
                  </p>
                </div>
                <span className="text-xs font-mono tabular-nums font-semibold text-ink-secondary">
                  {report.allTerms.length} terms · {report.overallStudiedCounts.total} unique units
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-border-hairline bg-surface-subtle/40 text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                      <th className="py-2.5 px-4 whitespace-nowrap">Term #</th>
                      <th className="py-2.5 px-4 whitespace-nowrap">Semester</th>
                      <th className="py-2.5 px-3 text-center whitespace-nowrap">Units</th>
                      <th className="py-2.5 px-4">Enrolled Units</th>
                      <th className="py-2.5 px-3 text-center whitespace-nowrap">Outcome</th>
                      <th className="py-2.5 px-4 text-right whitespace-nowrap">Term GPA (/10)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-hairline">
                    {report.allTerms.map((term) => {
                      const isFutureRelative =
                        report.selectedTerm && term.termOrder > report.selectedTerm.termOrder;
                      return (
                        <tr
                          key={term.termCode}
                          onClick={() => setChosenTerm(term.termCode)}
                          className={`cursor-pointer transition-colors ${
                            term.isSelected
                              ? 'bg-[#eef4ff]/80 hover:bg-[#e5eeff]'
                              : isFutureRelative
                              ? 'bg-surface-subtle/20 opacity-75 hover:opacity-100 hover:bg-surface-subtle/60'
                              : 'hover:bg-surface-subtle/60'
                          }`}
                        >
                          <td className="py-3 px-4 font-mono tabular-nums whitespace-nowrap align-top">
                            {term.termNumberFromIntake !== null && term.termNumberFromIntake > 0 ? (
                              <span
                                className={`font-semibold ${
                                  term.isSelected ? 'text-[#002D72]' : 'text-ink-secondary'
                                }`}
                              >
                                Term {term.termNumberFromIntake}
                              </span>
                            ) : (
                              <span className="text-ink-muted">—</span>
                            )}
                          </td>

                          <td className="py-3 px-4 font-mono font-bold whitespace-nowrap align-top">
                            <div className="flex items-center gap-1.5">
                              <span className={term.isSelected ? 'text-[#002D72]' : 'text-ink-primary'}>
                                {term.termCode}
                              </span>
                              {term.isSelected && (
                                <span className="text-[10px] font-sans font-semibold px-1.5 py-0.5 rounded-[var(--radius-sm)] bg-[#002D72] text-white">
                                  Selected
                                </span>
                              )}
                            </div>
                          </td>

                          <td className="py-3 px-3 text-center font-mono tabular-nums font-bold text-ink-primary align-top">
                            {term.courseCount}
                          </td>

                          <td className="py-3 px-4 align-top">
                            <div className="flex flex-col gap-1.5">
                              {term.attempts.map((a, idx) => (
                                <div
                                  key={`${term.termCode}-${a.unitCode}-${idx}`}
                                  className="flex flex-wrap items-center gap-x-2 gap-y-1"
                                >
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onSelectCourse(a.unitCode);
                                    }}
                                    className="font-mono font-bold text-[#002D72] hover:underline"
                                  >
                                    {a.unitCode}
                                  </button>
                                  <span className="text-ink-primary">{a.unitName}</span>
                                  <span
                                    className={`text-[10px] font-semibold px-1.5 py-0.2 rounded-[var(--radius-sm)] border ${getCategoryBadgeClass(
                                      a.category
                                    )}`}
                                  >
                                    {a.category}
                                  </span>
                                  <StatusBadge variant={getAttemptStatusVariant(a.status)}>
                                    {a.status}
                                    {a.markNumeric !== null ? ` · ${a.markDisplay}` : ''}
                                  </StatusBadge>
                                </div>
                              ))}
                            </div>
                          </td>

                          <td className="py-3 px-3 text-center whitespace-nowrap align-top font-mono tabular-nums">
                            <div className="flex flex-col items-center gap-0.5">
                              {term.passedCount > 0 && (
                                <span className="text-status-completed font-semibold">
                                  {term.passedCount} pass
                                </span>
                              )}
                              {term.failedCount > 0 && (
                                <span className="text-status-failed font-semibold">
                                  {term.failedCount} fail
                                </span>
                              )}
                              {term.studyingCount > 0 && (
                                <span className="text-status-studying font-semibold">
                                  {term.studyingCount} studying
                                </span>
                              )}
                              {term.passedCount === 0 &&
                                term.failedCount === 0 &&
                                term.studyingCount === 0 && (
                                  <span className="text-ink-muted">—</span>
                                )}
                            </div>
                          </td>

                          <td className="py-3 px-4 text-right font-mono tabular-nums font-bold whitespace-nowrap align-top">
                            {term.termGpa10 !== null ? (
                              <span className={term.isSelected ? 'text-[#002D72]' : 'text-ink-primary'}>
                                {term.termGpa10.toFixed(2)}
                              </span>
                            ) : (
                              <span className="text-ink-muted font-normal">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
};
