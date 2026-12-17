import React, { useMemo, useState } from 'react';
import {
  AcademicTermConfig,
  Survey,
  SurveySubmission,
} from '../../types/gcedSurvey';
import {
  formatSeasonOptionMmm,
  formatSemesterYearToMmmYy,
  formatSurveyTerm,
  HALF_OPTIONS,
  matchesTermFilter,
  SEASON_OPTIONS,
} from '../../utils/gcedSurvey/termFormat';
import {
  exportSubmissionsToCsv,
  GCED_SURVEY_SCHEMA_SQL,
} from '../../services/gcedSurveyService';
import { Button, EmptyState, ModalShell, SectionCard, StatusBadge } from '../ui';
import {
  Download,
  Upload,
  Search,
  Trash2,
  Eye,
  Copy,
  Check,
  Database,
  AlertCircle,
  CheckCircle2,
  FileCode2,
  MessageSquareText,
} from 'lucide-react';

interface ResponsesAndDbTabProps {
  surveys: Survey[];
  submissions: SurveySubmission[];
  currentTerm: AcademicTermConfig;
  onDeleteSubmission: (submission: SurveySubmission) => Promise<void>;
  onClearSubmissions: () => Promise<void>;
  onExportDatabaseJson: () => Promise<void>;
  onImportDatabaseJson: (
    jsonText: string
  ) => Promise<{ importedLecturers: number; importedSurveys: number; importedSubmissions: number }>;
}

export const ResponsesAndDbTab: React.FC<ResponsesAndDbTabProps> = ({
  surveys,
  submissions,
  currentTerm,
  onDeleteSubmission,
  onClearSubmissions,
  onExportDatabaseJson,
  onImportDatabaseJson,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<'responses' | 'database'>('responses');
  const [classFilter, setClassFilter] = useState<string>('all');
  const [semesterFilter, setSemesterFilter] = useState<string>('all');
  const [yearFilter, setYearFilter] = useState<string>('all');
  const [halfFilter, setHalfFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [selectedSubmission, setSelectedSubmission] = useState<SurveySubmission | null>(null);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [deletingRowKey, setDeletingRowKey] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [importStatus, setImportStatus] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const surveysById = useMemo(() => new Map(surveys.map((s) => [s.id, s])), [surveys]);

  const availableYears = useMemo(() => {
    const set = new Set<number>([currentTerm.year]);
    surveys.forEach((s) => {
      if (typeof s.year === 'number' && !Number.isNaN(s.year)) set.add(s.year);
    });
    submissions.forEach((sub) => {
      if (typeof sub.year === 'number' && !Number.isNaN(sub.year)) set.add(sub.year);
    });
    return Array.from(set).sort((a, b) => b - a);
  }, [surveys, submissions, currentTerm.year]);

  const resolveSubmissionTerm = (sub: SurveySubmission) => {
    const linked = sub.surveyId ? surveysById.get(sub.surveyId) : undefined;
    return {
      semester: sub.semester || linked?.semester || currentTerm.season,
      year: typeof sub.year === 'number' ? sub.year : linked?.year ?? currentTerm.year,
      half: sub.half !== undefined ? sub.half : linked?.half ?? currentTerm.half,
    };
  };

  const filteredSubmissions = submissions.filter((sub) => {
    if (classFilter !== 'all' && sub.classId !== classFilter) return false;
    if (
      !matchesTermFilter(
        resolveSubmissionTerm(sub),
        { semester: semesterFilter, year: yearFilter, half: halfFilter },
        currentTerm
      )
    ) {
      return false;
    }
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      sub.confirmationCode.toLowerCase().includes(q) ||
      sub.classId.toLowerCase().includes(q) ||
      (sub.surveyTitle || '').toLowerCase().includes(q) ||
      (sub.observationMetadata?.teacherName || '').toLowerCase().includes(q)
    );
  });

  const isFilteredToCurrentTerm =
    semesterFilter === currentTerm.season &&
    yearFilter === String(currentTerm.year);

  const handleDownloadCsv = () => {
    const csv = exportSubmissionsToCsv(filteredSubmissions, surveysById);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gced-survey-responses-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsProcessing(true);
    setImportStatus(null);
    try {
      const text = await file.text();
      const res = await onImportDatabaseJson(text);
      setImportStatus({
        type: 'success',
        message: `Imported ${res.importedSurveys} surveys, ${res.importedLecturers} lecturers, ${res.importedSubmissions} submissions.`,
      });
    } catch (err: any) {
      setImportStatus({
        type: 'error',
        message: err?.message || 'Import failed.',
      });
    } finally {
      setIsProcessing(false);
      e.target.value = '';
    }
  };

  const handleCopySql = () => {
    navigator.clipboard.writeText(GCED_SURVEY_SCHEMA_SQL);
    setCopiedSql(true);
    setTimeout(() => setCopiedSql(false), 1800);
  };

  const handleDeleteRow = async (sub: SurveySubmission, rowKey: string) => {
    if (deletingRowKey) return;
    setDeletingRowKey(rowKey);
    setDeleteError(null);
    try {
      await onDeleteSubmission(sub);
      if (
        selectedSubmission &&
        (sub.id
          ? selectedSubmission.id === sub.id
          : selectedSubmission.confirmationCode === sub.confirmationCode &&
            selectedSubmission.submittedAt === sub.submittedAt)
      ) {
        setSelectedSubmission(null);
      }
    } catch (err: any) {
      setDeleteError(err?.message || `Không thể xóa phiếu ${sub.confirmationCode}.`);
    } finally {
      setDeletingRowKey(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="inline-flex items-center gap-1 p-1 bg-surface-subtle rounded-[var(--radius-md)] border border-border-hairline">
        <button
          type="button"
          onClick={() => setActiveSubTab('responses')}
          className={`px-3.5 py-1.5 rounded-[var(--radius-sm)] text-xs font-bold transition-colors whitespace-nowrap ${
            activeSubTab === 'responses'
              ? 'bg-surface text-ink-primary shadow-(--shadow-card)'
              : 'text-ink-secondary hover:text-ink-primary'
          }`}
        >
          Responses Log ({submissions.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveSubTab('database')}
          className={`px-3.5 py-1.5 rounded-[var(--radius-sm)] text-xs font-bold transition-colors whitespace-nowrap ${
            activeSubTab === 'database'
              ? 'bg-surface text-ink-primary shadow-(--shadow-card)'
              : 'text-ink-secondary hover:text-ink-primary'
          }`}
        >
          Backup JSON &amp; SQL Schema
        </button>
      </div>

      {activeSubTab === 'responses' ? (
        <div className="space-y-4">
          <SectionCard padding="sm" className="space-y-3">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1">
                <div className="relative flex-1 max-w-sm">
                  <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search code (FB-4821), class, teacher..."
                    className="w-full h-9 pl-9 pr-3 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline text-xs focus:outline-none focus:bg-surface focus:border-brand-navy"
                  />
                </div>

                <select
                  value={classFilter}
                  onChange={(e) => setClassFilter(e.target.value)}
                  className="h-9 px-3 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline text-xs font-semibold text-ink-primary"
                >
                  <option value="all">All Classes</option>
                  {Array.from(new Set(surveys.map((s) => s.classId))).map((cid) => (
                    <option key={cid} value={cid}>
                      {cid}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  variant="primary"
                  size="sm"
                  disabled={filteredSubmissions.length === 0}
                  onClick={handleDownloadCsv}
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export CSV</span>
                </Button>

                {submissions.length > 0 && !showClearConfirm && (
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => setShowClearConfirm(true)}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear All</span>
                  </Button>
                )}

                {showClearConfirm && (
                  <div className="flex items-center gap-1.5">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setShowClearConfirm(false)}
                    >
                      Cancel
                    </Button>
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={() => {
                        void onClearSubmissions();
                        setShowClearConfirm(false);
                      }}
                    >
                      Confirm Clear
                    </Button>
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-2.5 border-t border-border-hairline">
              <select
                value={semesterFilter}
                onChange={(e) => setSemesterFilter(e.target.value)}
                className="h-9 px-2.5 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline text-xs font-semibold font-mono text-ink-primary"
              >
                <option value="all">All Terms</option>
                {SEASON_OPTIONS.map((season) => (
                  <option key={season} value={season}>
                    {formatSeasonOptionMmm(
                      season,
                      yearFilter !== 'all' ? Number(yearFilter) : undefined
                    )}{' '}
                    ({season})
                  </option>
                ))}
              </select>

              <select
                value={yearFilter}
                onChange={(e) => setYearFilter(e.target.value)}
                className="h-9 px-2.5 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline text-xs font-semibold font-mono tabular-nums text-ink-primary"
              >
                <option value="all">All Years</option>
                {availableYears.map((yr) => (
                  <option key={yr} value={String(yr)}>
                    {yr}
                  </option>
                ))}
              </select>

              <select
                value={halfFilter}
                onChange={(e) => setHalfFilter(e.target.value)}
                className="h-9 px-2.5 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline text-xs font-semibold text-ink-primary"
              >
                <option value="all">All Halves</option>
                {HALF_OPTIONS.map((h) => (
                  <option key={h || '__none__'} value={h || '__none__'}>
                    {h || 'No Half'}
                  </option>
                ))}
              </select>

              <Button
                variant={isFilteredToCurrentTerm ? 'primary' : 'outline'}
                size="sm"
                onClick={() => {
                  if (isFilteredToCurrentTerm) {
                    setSemesterFilter('all');
                    setYearFilter('all');
                    setHalfFilter('all');
                  } else {
                    setSemesterFilter(currentTerm.season);
                    setYearFilter(String(currentTerm.year));
                    setHalfFilter('all');
                  }
                }}
              >
                {isFilteredToCurrentTerm
                  ? `Active: ${formatSemesterYearToMmmYy(currentTerm.season, currentTerm.year)}`
                  : 'Current Term'}
              </Button>

              <span className="text-xs text-ink-muted font-mono tabular-nums ml-auto">
                Showing {filteredSubmissions.length} of {submissions.length}
              </span>
            </div>
          </SectionCard>

          {deleteError && (
            <div className="p-3 rounded-[var(--radius-md)] border border-status-failed-border bg-status-failed-bg text-status-failed text-xs font-medium flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{deleteError}</span>
            </div>
          )}

          {filteredSubmissions.length === 0 ? (
            <EmptyState
              icon={<MessageSquareText className="w-5 h-5" />}
              title="No Submissions Found"
              description="Survey responses saved to Supabase appear here for review, inspection, and CSV export."
            />
          ) : (
            <SectionCard padding="none" className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-border-hairline bg-surface-subtle/60 text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                      <th className="py-3 pl-5 pr-4">Code</th>
                      <th className="py-3 px-4">Class</th>
                      <th className="py-3 px-4">Term</th>
                      <th className="py-3 px-4">Type</th>
                      <th className="py-3 px-4">Submitted At</th>
                      <th className="py-3 pl-4 pr-5 text-right">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-hairline">
                    {filteredSubmissions.map((sub) => {
                      const isObs = sub.surveyType === 'classroom_observation';
                      const resolvedTerm = resolveSubmissionTerm(sub);
                      const termText = formatSurveyTerm(
                        resolvedTerm.semester,
                        resolvedTerm.year,
                        resolvedTerm.half
                      );
                      const rowKey = sub.id || `${sub.confirmationCode}-${sub.submittedAt}`;
                      const isDeletingRow = deletingRowKey === rowKey;
                      return (
                        <tr
                          key={rowKey}
                          className="hover:bg-surface-subtle/50 transition-colors"
                        >
                          <td className="py-2.5 pl-5 pr-4 font-mono font-bold text-ink-primary tabular-nums">
                            {sub.confirmationCode}
                          </td>
                          <td className="py-2.5 px-4 font-semibold text-ink-primary">
                            {sub.classId}
                          </td>
                          <td className="py-2.5 px-4 font-mono font-semibold text-brand-navy whitespace-nowrap">
                            {termText || '—'}
                          </td>
                          <td className="py-2.5 px-4">
                            <StatusBadge variant={isObs ? 'neutral' : 'studying'}>
                              {isObs ? 'Observation' : 'Student'}
                            </StatusBadge>
                          </td>
                          <td className="py-2.5 px-4 text-ink-muted font-mono tabular-nums">
                            {new Date(sub.submittedAt).toLocaleString()}
                          </td>
                          <td className="py-2.5 pl-4 pr-5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => setSelectedSubmission(sub)}
                              >
                                <Eye className="w-3.5 h-3.5 text-brand-navy" />
                                <span>Inspect</span>
                              </Button>

                              <button
                                type="button"
                                disabled={Boolean(deletingRowKey)}
                                onClick={() => void handleDeleteRow(sub, rowKey)}
                                className="p-1.5 rounded-[var(--radius-md)] border border-status-failed-border bg-surface hover:bg-status-failed-bg text-status-failed transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                                title={`Delete response ${sub.confirmationCode}`}
                                aria-label={`Delete response ${sub.confirmationCode}`}
                              >
                                <Trash2
                                  className={`w-3.5 h-3.5 ${isDeletingRow ? 'animate-pulse' : ''}`}
                                />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </SectionCard>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <SectionCard padding="md" className="lg:col-span-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-[var(--radius-md)] bg-brand-navy/10 text-brand-navy flex items-center justify-center shrink-0">
                <Database className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-ink-primary">Database Export &amp; Import</h3>
                <p className="text-xs text-ink-muted mt-1 leading-relaxed">
                  Export or restore lecturers, survey forms, term configuration, and submissions via JSON.
                </p>
              </div>
            </div>

            {importStatus && (
              <div
                className={`p-3 rounded-[var(--radius-md)] border text-xs font-medium flex items-center gap-2 ${
                  importStatus.type === 'success'
                    ? 'bg-status-completed-bg border-status-completed-border text-status-completed'
                    : 'bg-status-failed-bg border-status-failed-border text-status-failed'
                }`}
              >
                {importStatus.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0" />
                )}
                <span>{importStatus.message}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                variant="primary"
                size="md"
                disabled={isProcessing}
                onClick={() => void onExportDatabaseJson()}
              >
                <Download className="w-4 h-4" />
                <span>Export JSON</span>
              </Button>

              <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-[var(--radius-md)] border border-border-hairline bg-surface hover:bg-surface-subtle text-xs font-semibold text-ink-primary cursor-pointer transition-colors">
                <Upload className="w-4 h-4 text-ink-secondary" />
                <span>Import JSON</span>
                <input
                  type="file"
                  accept="application/json,.json"
                  onChange={(e) => void handleImportFile(e)}
                  className="hidden"
                />
              </label>
            </div>
          </SectionCard>

          <SectionCard padding="md" className="lg:col-span-7 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <div className="w-9 h-9 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline text-brand-navy flex items-center justify-center shrink-0">
                  <FileCode2 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-ink-primary">
                    Supabase Schema &amp; SQL Cleanup (<code className="font-mono">gced_survey_*</code>)
                  </h3>
                  <p className="text-xs text-ink-muted mt-0.5">
                    Includes tables and the SQL query to clear/update old <code className="font-mono">Half 2</code> display labels in Supabase.
                  </p>
                </div>
              </div>

              <Button variant="outline" size="sm" onClick={handleCopySql}>
                {copiedSql ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-status-completed" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy SQL</span>
                  </>
                )}
              </Button>
            </div>

            <pre className="p-3.5 rounded-[var(--radius-md)] bg-slate-900 text-slate-100 text-[11px] font-mono overflow-auto max-h-72 leading-relaxed">
              <code>{GCED_SURVEY_SCHEMA_SQL}</code>
            </pre>
          </SectionCard>
        </div>
      )}

      {/* Submission Inspector Modal */}
      <ModalShell
        isOpen={Boolean(selectedSubmission)}
        onClose={() => setSelectedSubmission(null)}
        title={
          selectedSubmission
            ? `${selectedSubmission.confirmationCode} · ${selectedSubmission.classId}`
            : ''
        }
        subtitle={
          selectedSubmission
            ? (() => {
                const rt = resolveSubmissionTerm(selectedSubmission);
                return `${formatSurveyTerm(rt.semester, rt.year, rt.half)} · ${new Date(
                  selectedSubmission.submittedAt
                ).toLocaleString()}`;
              })()
            : undefined
        }
        maxWidthClass="max-w-2xl"
      >
        {selectedSubmission && (
          <div className="space-y-4 text-xs">
            {selectedSubmission.observationMetadata && (
              <div className="bg-surface-subtle rounded-[var(--radius-md)] border border-border-hairline divide-y divide-border-hairline">
                <div className="px-3.5 py-2 flex justify-between gap-4">
                  <span className="font-semibold text-ink-secondary">Teacher&apos;s Name</span>
                  <span className="font-bold text-ink-primary">
                    {selectedSubmission.observationMetadata.teacherName}
                  </span>
                </div>
                <div className="px-3.5 py-2 flex justify-between gap-4">
                  <span className="font-semibold text-ink-secondary">Class Name</span>
                  <span className="font-bold text-ink-primary">
                    {selectedSubmission.observationMetadata.className}
                  </span>
                </div>
              </div>
            )}

            <div>
              <h4 className="font-bold text-ink-primary mb-1.5">
                {selectedSubmission.surveyType === 'classroom_observation'
                  ? 'Observation Criteria & Notes'
                  : 'Module Evaluation Answers'}
              </h4>
              <div className="bg-surface-subtle rounded-[var(--radius-md)] border border-border-hairline divide-y divide-border-hairline">
                {Object.entries(
                  selectedSubmission.moduleAnswers || selectedSubmission.moduleFeedback || {}
                ).map(([key, val]) => (
                  <div key={key} className="px-3.5 py-2 flex items-start justify-between gap-4">
                    <span className="font-semibold text-ink-secondary">{key}</span>
                    <span className="text-ink-primary font-mono text-right tabular-nums">
                      {val === null || val === '' ? '—' : String(val)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {Object.keys(selectedSubmission.lecturerFeedback || {}).length > 0 && (
              <div className="space-y-2.5">
                <h4 className="font-bold text-ink-primary">Instructor Evaluations</h4>
                {Object.entries(selectedSubmission.lecturerFeedback || {}).map(
                  ([lecName, scores]) => (
                    <div
                      key={lecName}
                      className="p-3.5 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline space-y-2"
                    >
                      <div className="font-bold text-ink-primary">{lecName}</div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {Object.entries(scores || {}).map(([k, v]) => (
                          <div
                            key={k}
                            className="text-[11px] text-ink-secondary flex justify-between gap-2 bg-surface px-2.5 py-1.5 rounded-[var(--radius-sm)] border border-border-hairline"
                          >
                            <span className="truncate">{k}</span>
                            <span className="font-bold font-mono text-ink-primary tabular-nums">
                              {v === null || v === '' ? '—' : String(v)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )
                )}
              </div>
            )}
          </div>
        )}
      </ModalShell>
    </div>
  );
};
