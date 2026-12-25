import React, { useEffect, useState } from 'react';
import {
  AcademicTermConfig,
  DetectedTermClass,
  Survey,
  SurveyLecturer,
  SurveySubmission,
  TermDetectionReport,
} from '../../types/gcedSurvey';
import { getSurveyStatus } from '../../utils/gcedSurvey/questionTemplates';
import {
  buildTermKey,
  formatSeasonOptionMmm,
  formatSemesterYearToMmmYy,
  formatSurveyTerm,
  formatTermConfigLabel,
  HALF_OPTIONS,
  matchesAcademicTerm,
  parseTermKey,
  SEASON_OPTIONS,
} from '../../utils/gcedSurvey/termFormat';
import { DbTermOption, detectTermClassesFromDatabase } from '../../utils/gcedSurvey/dbSync';
import { syncDetectedTermClasses } from '../../services/gcedSurveyService';
import { Button, EmptyState, ModalShell, SectionCard, StatCard, StatusBadge } from '../ui';
import {
  ClipboardList,
  Users,
  MessageSquareText,
  Clock,
  Plus,
  GripVertical,
  ArrowRight,
  Download,
  CalendarRange,
  Sparkles,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Database,
  Trash2,
} from 'lucide-react';

export type GcedAdminSubTab =
  | 'dashboard'
  | 'surveys'
  | 'assign'
  | 'report'
  | 'codes'
  | 'responses';

interface SurveyDashboardTabProps {
  surveys: Survey[];
  lecturers: SurveyLecturer[];
  termLecturerCount?: number;
  submissions: SurveySubmission[];
  currentTerm: AcademicTermConfig;
  availableTerms: DbTermOption[];
  onNavigate: (tab: GcedAdminSubTab) => void;
  onCreateSurvey: () => void;
  onInspectSurvey: (survey: Survey) => void;
  onUpdateCurrentTerm: (patch: Partial<AcademicTermConfig>) => Promise<void>;
  onExportDatabaseJson: () => Promise<void>;
  onReloadState: () => Promise<void>;
  onDeleteSurvey: (surveyId: string) => Promise<void>;
}

export const SurveyDashboardTab: React.FC<SurveyDashboardTabProps> = ({
  surveys,
  lecturers,
  termLecturerCount,
  submissions,
  currentTerm,
  availableTerms,
  onNavigate,
  onCreateSurvey,
  onInspectSurvey,
  onUpdateCurrentTerm,
  onExportDatabaseJson,
  onReloadState,
  onDeleteSurvey,
}) => {
  const [deleteTarget, setDeleteTarget] = useState<Survey | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const now = new Date();
  const activeSurveys = surveys.filter((s) => getSurveyStatus(s, now) === 'active');

  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const sevenDaysAhead = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

  const responsesToday = submissions.filter(
    (sub) => new Date(sub.submittedAt) >= startOfToday
  ).length;
  const responsesWeek = submissions.filter(
    (sub) => new Date(sub.submittedAt) >= sevenDaysAgo
  ).length;

  const expiringSoon = surveys.filter((s) => {
    if (!s.isActive || !s.openUntil) return false;
    const until = new Date(s.openUntil);
    return !Number.isNaN(until.getTime()) && until >= now && until <= sevenDaysAhead;
  });

  // DB Auto-Sync State (strictly keyed by semester + year -> Mmm-YY; Half is ignored for DB detection)
  const defaultTermKey = buildTermKey(currentTerm.season, currentTerm.year, '');
  const [syncTermKey, setSyncTermKey] = useState<string>(defaultTermKey);
  const [includeVov, setIncludeVov] = useState<boolean>(true);
  const [syncObservation, setSyncObservation] = useState<boolean>(true);
  const [isDetecting, setIsDetecting] = useState<boolean>(false);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [detectionReport, setDetectionReport] = useState<TermDetectionReport | null>(null);
  const [syncMessage, setSyncMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    // Keep default term key aligned if availableTerms loads and syncTermKey is not set
    if (!syncTermKey && availableTerms.length > 0) {
      setSyncTermKey(availableTerms[0].key);
    }
  }, [availableTerms, syncTermKey]);

  const termOptionsList: DbTermOption[] = React.useMemo(() => {
    const map = new Map<string, DbTermOption>();
    for (const opt of availableTerms) {
      const pureKey = buildTermKey(opt.semester, opt.year, '');
      if (!map.has(pureKey)) {
        map.set(pureKey, {
          ...opt,
          key: pureKey,
          half: '',
          label: formatSemesterYearToMmmYy(opt.semester, opt.year),
        });
      }
    }
    const currKey = buildTermKey(currentTerm.season, currentTerm.year, '');
    if (!map.has(currKey)) {
      map.set(currKey, {
        key: currKey,
        semester: currentTerm.season,
        year: currentTerm.year,
        half: '',
        label: formatSemesterYearToMmmYy(currentTerm.season, currentTerm.year),
        sortOrder: currentTerm.year * 100,
        source: 'survey',
      });
    }
    return Array.from(map.values()).sort((a, b) => b.sortOrder - a.sortOrder);
  }, [availableTerms, currentTerm]);

  const handleDetectFromDb = async () => {
    const parsed = parseTermKey(syncTermKey) || {
      semester: currentTerm.season,
      year: currentTerm.year,
      half: '',
    };
    setIsDetecting(true);
    setSyncMessage(null);
    try {
      const report = await detectTermClassesFromDatabase({
        semester: parsed.semester,
        year: parsed.year,
        existingSurveyLecturers: lecturers,
        existingSurveys: surveys,
        includeVov,
      });
      setDetectionReport(report);
    } catch (err: any) {
      setSyncMessage({
        type: 'error',
        text: err?.message || 'Unable to scan sched_list / core_class_offerings from Supabase.',
      });
    } finally {
      setIsDetecting(false);
    }
  };

  const toggleClassSelected = (classId: string) => {
    setDetectionReport((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        classes: prev.classes.map((c) =>
          c.classId === classId ? { ...c, selected: !c.selected } : c
        ),
      };
    });
  };

  const handleSyncSelected = async () => {
    if (!detectionReport) return;
    const selected = detectionReport.classes.filter((c) => c.selected);
    if (selected.length === 0) return;

    setIsSyncing(true);
    setSyncMessage(null);
    try {
      const result = await syncDetectedTermClasses({
        selectedClasses: selected,
        existingSurveys: surveys,
        existingLecturers: lecturers,
        fallbackTerm: currentTerm,
        syncObservationOptions: syncObservation,
      });
      await onReloadState();
      setSyncMessage({
        type: 'success',
        text: `Synced ${detectionReport.formattedTerm}: ${result.createdCount} new surveys created, ${result.updatedCount} surveys updated, ${result.syncedLecturersCount} lecturers matched & synced.`,
      });
      // Re-run detection preview to reflect updated status
      const refreshed = await detectTermClassesFromDatabase({
        semester: detectionReport.semester,
        year: detectionReport.year,
        existingSurveyLecturers: lecturers,
        existingSurveys: surveys,
        includeVov,
      });
      setDetectionReport(refreshed);
    } catch (err: any) {
      setSyncMessage({
        type: 'error',
        text: err?.message || 'Sync failed.',
      });
    } finally {
      setIsSyncing(false);
    }
  };

  const formattedCurrentTerm = formatTermConfigLabel(currentTerm);
  const currentTermDataLabel = formatSemesterYearToMmmYy(currentTerm.season, currentTerm.year);
  const currentTermSurveysCount = surveys.filter((s) =>
    matchesAcademicTerm(s, currentTerm)
  ).length;
  const selectedSyncCount =
    detectionReport?.classes.filter((c) => c.selected).length || 0;

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          label="Active Surveys"
          value={activeSurveys.length}
          sublabel={`of ${surveys.length} total`}
          accent="studying"
          icon={<ClipboardList className="w-4 h-4 text-brand-navy" />}
        />
        <StatCard
          label="Recorded Responses"
          value={submissions.length}
          sublabel={`${responsesToday} today · ${responsesWeek} this week`}
          accent="completed"
          icon={<MessageSquareText className="w-4 h-4 text-status-completed" />}
        />
        <StatCard
          label="Expiring Within 7 Days"
          value={expiringSoon.length}
          sublabel={expiringSoon.length === 0 ? 'All schedules clear' : 'Closing soon'}
          accent={expiringSoon.length > 0 ? 'warning' : 'neutral'}
          icon={<Clock className="w-4 h-4 text-status-warning" />}
        />
        <StatCard
          label="Term Lecturers"
          value={termLecturerCount ?? lecturers.length}
          sublabel={`Teaching in ${currentTermDataLabel} (sched_list)`}
          icon={<Users className="w-4 h-4 text-brand-navy" />}
        />
      </div>

      {/* Auto-Detect & Sync from Supabase (sched_list + core_class_offerings + core_people) */}
      <SectionCard padding="none" className="overflow-hidden">
        <div className="px-5 py-4 border-b border-border-hairline flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-[var(--radius-md)] bg-brand-navy/10 text-brand-navy flex items-center justify-center shrink-0 mt-0.5">
              <Database className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-ink-primary">
                Auto-Detect EGC / GCS / VOV Classes &amp; Assign Lecturers
              </h2>
              <p className="text-xs text-ink-secondary mt-0.5 leading-relaxed">
                Quét trực tiếp bảng <code className="font-mono text-ink-primary">sched_list</code>,{' '}
                <code className="font-mono text-ink-primary">core_class_offerings</code> và{' '}
                <code className="font-mono text-ink-primary">core_people</code> theo kỳ <span className="font-mono font-semibold text-brand-navy">Mmm-YY</span> để tự động match full name giảng viên và gán vào survey của lớp.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <select
              value={syncTermKey}
              onChange={(e) => {
                setSyncTermKey(e.target.value);
                setDetectionReport(null);
                setSyncMessage(null);
              }}
              aria-label="Select term to scan from database"
              className="h-9 px-3 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline text-xs font-bold font-mono text-ink-primary focus:outline-none focus:border-brand-navy"
            >
              {termOptionsList.map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.label}
                </option>
              ))}
            </select>

            <Button
              variant="primary"
              size="md"
              onClick={handleDetectFromDb}
              disabled={isDetecting}
            >
              <Sparkles className="w-4 h-4" />
              <span>{isDetecting ? 'Scanning DB…' : 'Detect Classes & Match Lecturers'}</span>
            </Button>
          </div>
        </div>

        <div className="px-5 py-2.5 bg-surface-subtle/50 border-b border-border-hairline flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-ink-secondary">
          <label className="inline-flex items-center gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeVov}
              onChange={(e) => setIncludeVov(e.target.checked)}
              className="rounded border-border-hairline text-brand-navy"
            />
            <span>Include VOV classes (VOV*)</span>
          </label>

          <label className="inline-flex items-center gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={syncObservation}
              onChange={(e) => setSyncObservation(e.target.checked)}
              className="rounded border-border-hairline text-brand-navy"
            />
            <span>Also update Classroom Observation teacher/class dropdowns for this term</span>
          </label>
        </div>

        {syncMessage && (
          <div className="px-5 py-3 border-b border-border-hairline">
            <div
              className={`px-3.5 py-2.5 rounded-[var(--radius-md)] border text-xs font-medium flex items-center gap-2 ${
                syncMessage.type === 'success'
                  ? 'bg-status-completed-bg border-status-completed-border text-status-completed'
                  : 'bg-status-failed-bg border-status-failed-border text-status-failed'
              }`}
            >
              {syncMessage.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              )}
              <span>{syncMessage.text}</span>
            </div>
          </div>
        )}

        {detectionReport ? (
          <div>
            <div className="px-5 py-3 bg-surface-subtle/70 border-b border-border-hairline flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-ink-secondary tabular-nums flex flex-wrap items-center gap-2">
                <span className="font-bold text-brand-navy font-mono">
                  {detectionReport.formattedTerm}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-ink-primary">
                  {detectionReport.classes.length} classes detected
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono">{detectionReport.totalSchedRowsScanned} sched_list rows</span>
                {detectionReport.unmatchedUsers.length > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-status-warning font-semibold">
                      {detectionReport.unmatchedUsers.length} username not in lecturer table:{' '}
                      {detectionReport.unmatchedUsers.join(', ')}
                    </span>
                  </>
                )}
              </div>

              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setDetectionReport((prev) =>
                      prev
                        ? {
                            ...prev,
                            classes: prev.classes.map((c) => ({ ...c, selected: true })),
                          }
                        : prev
                    )
                  }
                >
                  Select all
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  disabled={selectedSyncCount === 0 || isSyncing}
                  onClick={handleSyncSelected}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                  <span>
                    {isSyncing
                      ? 'Syncing…'
                      : `Sync ${selectedSyncCount} Selected & Auto-Assign`}
                  </span>
                </Button>
              </div>
            </div>

            {detectionReport.classes.length === 0 ? (
              <div className="px-5 py-8 text-center text-xs text-ink-muted">
                No classes starting with EGC, GCS{includeVov ? ', or VOV' : ''} found for{' '}
                <span className="font-mono font-semibold text-ink-primary">
                  {detectionReport.formattedTerm}
                </span>{' '}
                in <code className="font-mono">sched_list</code> /{' '}
                <code className="font-mono">core_class_offerings</code>.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-border-hairline bg-surface-subtle/40 text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                      <th className="py-2.5 pl-5 pr-2 w-10">Sync</th>
                      <th className="py-2.5 px-3">Class</th>
                      <th className="py-2.5 px-3">Term</th>
                      <th className="py-2.5 px-3">Template</th>
                      <th className="py-2.5 px-3 text-right">Sessions</th>
                      <th className="py-2.5 px-3">Matched Lecturers (from Sched. List)</th>
                      <th className="py-2.5 pl-3 pr-5 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-hairline">
                    {detectionReport.classes.map((cls: DetectedTermClass) => (
                      <tr key={cls.classId} className="hover:bg-surface-subtle/50 transition-colors">
                        <td className="py-2.5 pl-5 pr-2">
                          <input
                            type="checkbox"
                            checked={cls.selected}
                            onChange={() => toggleClassSelected(cls.classId)}
                            className="rounded border-border-hairline text-brand-navy"
                          />
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-bold text-ink-primary">{cls.classId}</div>
                          <div className="text-[11px] text-ink-muted truncate max-w-[200px]">
                            {cls.subjectName}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 font-mono font-semibold text-brand-navy whitespace-nowrap">
                          {formatSemesterYearToMmmYy(cls.semester, cls.year)}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <StatusBadge
                            variant={cls.template === 'vovinam' ? 'warning' : 'studying'}
                          >
                            {cls.template === 'vovinam' ? 'VOV' : 'GCED'}
                          </StatusBadge>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-ink-secondary">
                          {cls.sessionCount}
                        </td>
                        <td className="py-2.5 px-3">
                          {cls.lecturers.length === 0 ? (
                            <span className="text-ink-muted italic">No lecturer in sched_list</span>
                          ) : (
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                              {cls.lecturers.map((l, idx) => {
                                const isFallback =
                                  l.matchSource === 'known_fallback' ||
                                  l.matchSource === 'special_mapping';
                                return (
                                  <span
                                    key={l.localUser}
                                    className="inline-flex items-center gap-1 text-ink-primary font-medium"
                                    title={`Account: ${l.localUser}${l.email ? ` · ${l.email}` : ''} (${l.matchSource})`}
                                  >
                                    {idx > 0 && <span className="text-ink-muted">·</span>}
                                    <span>
                                      {l.fullName}
                                      {isFallback && (
                                        <span className="ml-0.5 text-amber-600 font-bold">(*)</span>
                                      )}
                                    </span>
                                    <span className="text-[10px] font-mono text-ink-muted tabular-nums">
                                      ({l.localUser}, {l.sessionCount}s)
                                    </span>
                                  </span>
                                );
                              })}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 pl-3 pr-5 text-right whitespace-nowrap">
                          <StatusBadge
                            variant={
                              cls.syncStatus === 'synced'
                                ? 'completed'
                                : cls.syncStatus === 'update'
                                ? 'warning'
                                : 'studying'
                            }
                          >
                            {cls.syncStatus === 'synced'
                              ? 'In sync'
                              : cls.syncStatus === 'update'
                              ? 'Update lecturers'
                              : 'New survey'}
                          </StatusBadge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : (
          <div className="px-5 py-3.5 text-xs text-ink-muted flex flex-wrap items-center justify-between gap-2">
            <span>
              Choose an intake term (<span className="font-mono font-semibold text-ink-secondary">{currentTermDataLabel}</span>) and click <strong className="text-ink-secondary">Detect Classes &amp; Match Lecturers</strong> to preview classes and instructors from Supabase.
            </span>
          </div>
        )}
      </SectionCard>

      {/* Split Workspace: Cohort Surveys Table (7) + Active Portal Term & Submissions (5) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Cohort Surveys Overview */}
        <SectionCard padding="none" className="lg:col-span-7 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-border-hairline flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-ink-primary">Cohort Surveys Overview</h2>
              <p className="text-xs text-ink-muted mt-0.5 tabular-nums">
                Showing {Math.min(surveys.length, 12)} of {surveys.length} surveys
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button variant="primary" size="sm" onClick={onCreateSurvey}>
                <Plus className="w-3.5 h-3.5" />
                <span>New Survey</span>
              </Button>
              <Button variant="outline" size="sm" onClick={() => onNavigate('assign')}>
                <GripVertical className="w-3.5 h-3.5 text-brand-navy" />
                <span>Assign Board</span>
              </Button>
              <button
                type="button"
                onClick={() => onNavigate('surveys')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-brand-navy hover:underline ml-1"
              >
                <span>Manage All</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {surveys.length === 0 ? (
            <EmptyState
              className="border-0 shadow-none rounded-none"
              icon={<ClipboardList className="w-5 h-5" />}
              title="No surveys created yet"
              description="Use Auto-Detect above to pull EGC, GCS, or VOV classes from Supabase, or create a survey manually."
              action={
                <Button variant="primary" size="sm" onClick={onCreateSurvey}>
                  Create First Survey
                </Button>
              }
            />
          ) : (
            <div className="overflow-x-auto max-h-[480px] overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-surface-subtle border-b border-border-hairline text-[11px] font-bold uppercase tracking-wider text-ink-muted z-10">
                  <tr>
                    <th className="py-2.5 pl-5 pr-3">Class &amp; Survey</th>
                    <th className="py-2.5 px-3">Term</th>
                    <th className="py-2.5 px-3">Scope / Code</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 pl-3 pr-5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-hairline">
                  {surveys.slice(0, 12).map((survey) => {
                    const status = getSurveyStatus(survey, now);
                    const isObs = (survey.type || 'student_feedback') === 'classroom_observation';
                    const termText = formatSurveyTerm(survey.semester, survey.year, survey.half);
                    return (
                      <tr key={survey.id} className="hover:bg-surface-subtle/50 transition-colors">
                        <td className="py-2.5 pl-5 pr-3 min-w-[180px]">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-ink-primary">{survey.classId}</span>
                            <StatusBadge variant={isObs ? 'neutral' : 'studying'}>
                              {isObs ? 'Obs' : survey.template === 'vovinam' ? 'VOV' : 'Student'}
                            </StatusBadge>
                          </div>
                          <div className="text-[11px] text-ink-muted truncate max-w-[230px] mt-0.5">
                            {survey.title}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 font-mono font-semibold text-brand-navy whitespace-nowrap">
                          {termText || '—'}
                        </td>
                        <td className="py-2.5 px-3 tabular-nums">
                          <div className="text-ink-secondary">
                            {isObs ? 'Observer Rubric' : `${survey.lecturers.length} instructors`}
                          </div>
                          <div className="text-[11px] text-ink-muted font-mono">
                            {survey.accessCode}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <StatusBadge
                            variant={
                              status === 'active'
                                ? 'completed'
                                : status === 'scheduled'
                                ? 'warning'
                                : 'neutral'
                            }
                          >
                            {status}
                          </StatusBadge>
                        </td>
                        <td className="py-2.5 pl-3 pr-5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <Button variant="outline" size="sm" onClick={() => onInspectSurvey(survey)}>
                              Edit
                            </Button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(survey)}
                              className="p-1.5 rounded-[var(--radius-md)] border border-status-failed-border bg-surface hover:bg-status-failed-bg text-status-failed transition-colors cursor-pointer"
                              title={`Delete ${survey.classId}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>

        {/* Right: Active Portal Term Config + Recent Submissions */}
        <div className="lg:col-span-5 space-y-5">
          <SectionCard padding="none" className="overflow-hidden">
            <div className="px-5 py-3.5 border-b border-border-hairline flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline flex items-center justify-center shrink-0">
                  <CalendarRange className="w-4 h-4 text-brand-navy" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-ink-primary">Active Portal Term</h2>
                  <p className="text-[11px] text-ink-muted">
                    Half applies only to student-view GC display labels.
                  </p>
                </div>
              </div>

              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-secondary cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={currentTerm.showInTitle}
                  onChange={(e) => void onUpdateCurrentTerm({ showInTitle: e.target.checked })}
                  className="rounded border-border-hairline text-brand-navy"
                />
                <span>Show in title</span>
              </label>
            </div>

            <div className="p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted mb-1">
                  Term (Mmm-YY)
                </label>
                <select
                  value={currentTerm.season}
                  onChange={(e) => void onUpdateCurrentTerm({ season: e.target.value })}
                  className="w-full h-9 px-2.5 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline text-xs font-bold font-mono text-ink-primary"
                >
                  {SEASON_OPTIONS.map((season) => (
                    <option key={season} value={season}>
                      {formatSeasonOptionMmm(season, currentTerm.year)} ({season})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted mb-1">
                  Academic Year
                </label>
                <input
                  type="number"
                  min={2020}
                  max={2040}
                  value={currentTerm.year}
                  onChange={(e) => {
                    const parsed = Number(e.target.value);
                    if (!Number.isNaN(parsed)) void onUpdateCurrentTerm({ year: parsed });
                  }}
                  className="w-full h-9 px-2.5 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline text-xs font-bold font-mono tabular-nums text-ink-primary"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted mb-1">
                  Display Half (GC)
                </label>
                <select
                  value={currentTerm.half}
                  onChange={(e) => void onUpdateCurrentTerm({ half: e.target.value })}
                  className="w-full h-9 px-2.5 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline text-xs font-bold text-ink-primary"
                >
                  {HALF_OPTIONS.map((h) => (
                    <option key={h || 'none'} value={h}>
                      {h || 'No Half'}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="px-4 py-2.5 bg-surface-subtle/60 border-t border-border-hairline flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-ink-muted">Data Term:</span>
                <span className="font-mono font-bold text-brand-navy">
                  {currentTermDataLabel}
                </span>
                {currentTerm.half && (
                  <span className="text-ink-muted">
                    · Label:{' '}
                    <span className="font-mono font-semibold text-ink-primary">
                      {formattedCurrentTerm}
                    </span>
                  </span>
                )}
              </div>
              <span className="text-ink-muted font-mono tabular-nums">
                {currentTermSurveysCount} {currentTermSurveysCount === 1 ? 'survey' : 'surveys'}
              </span>
            </div>
          </SectionCard>

          <SectionCard padding="none" className="overflow-hidden">
            <div className="px-5 py-3.5 border-b border-border-hairline flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-ink-primary">Recent Submissions</h2>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => void onExportDatabaseJson()}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-ink-secondary hover:text-ink-primary"
                  title="Export full survey database backup JSON"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>JSON</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('responses')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-brand-navy hover:underline"
                >
                  <span>View All</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {submissions.length === 0 ? (
              <div className="p-6 text-center space-y-1.5">
                <p className="text-sm font-semibold text-ink-secondary">
                  No submissions recorded yet
                </p>
                <p className="text-xs text-ink-muted leading-relaxed">
                  Completed submissions saved to Supabase appear here for review and CSV export.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-border-hairline">
                {submissions.slice(0, 6).map((sub) => (
                  <div
                    key={`${sub.confirmationCode}-${sub.submittedAt}`}
                    className="px-5 py-2.5 flex items-center justify-between gap-3 hover:bg-surface-subtle/50 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs font-bold text-ink-primary">
                        <span className="font-mono tabular-nums">{sub.confirmationCode}</span>
                        <span className="text-ink-muted" aria-hidden="true">·</span>
                        <span>{sub.classId}</span>
                        <span className="text-ink-muted" aria-hidden="true">·</span>
                        <span className="font-mono text-brand-navy">
                          {formatSurveyTerm(sub.semester, sub.year, sub.half)}
                        </span>
                      </div>
                      <div className="text-[11px] text-ink-muted mt-0.5 tabular-nums font-mono">
                        {new Date(sub.submittedAt).toLocaleString()}
                      </div>
                    </div>
                    <StatusBadge variant="completed">Saved</StatusBadge>
                  </div>
                ))}
              </div>
            )}
          </SectionCard>
        </div>
      </div>

      {/* Delete Confirmation Modal */}
      <ModalShell
        isOpen={Boolean(deleteTarget)}
        onClose={() => {
          if (!isDeleting) setDeleteTarget(null);
        }}
        title={deleteTarget ? `Delete ${deleteTarget.classId}?` : 'Delete Survey'}
        subtitle="Existing submissions remain safely stored in Responses."
        icon={<AlertTriangle className="w-4 h-4 text-status-failed" />}
        maxWidthClass="max-w-sm"
      >
        <div className="flex justify-end gap-2 pt-2">
          <Button
            variant="outline"
            size="sm"
            disabled={isDeleting}
            onClick={() => setDeleteTarget(null)}
          >
            Cancel
          </Button>
          <Button
            variant="danger"
            size="sm"
            disabled={isDeleting}
            onClick={async () => {
              if (!deleteTarget) return;
              setIsDeleting(true);
              try {
                await onDeleteSurvey(deleteTarget.id);
                setDeleteTarget(null);
              } finally {
                setIsDeleting(false);
              }
            }}
          >
            {isDeleting ? 'Deleting…' : 'Delete Survey'}
          </Button>
        </div>
      </ModalShell>
    </div>
  );
};
