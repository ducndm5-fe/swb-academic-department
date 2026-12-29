import React, { useMemo, useState } from 'react';
import {
  AcademicTermConfig,
  StudentFeedbackTemplate,
  Survey,
  SurveyLecturer,
  SurveySubmission,
  SurveyType,
} from '../../types/gcedSurvey';
import {
  createDefaultStudentFeedbackQuestions,
  generateRandomAccessCode,
  getSurveyStatus,
} from '../../utils/gcedSurvey/questionTemplates';
import {
  formatSeasonOptionMmm,
  formatSemesterYearToMmmYy,
  formatSurveyTerm,
  HALF_OPTIONS,
  matchesTermFilter,
  normalizeSeasonName,
  SEASON_OPTIONS,
} from '../../utils/gcedSurvey/termFormat';
import { SurveyEditorPanel } from './SurveyEditorPanel';
import { NewSurveyTypeModal } from './NewSurveyTypeModal';
import { Button, EmptyState, ModalShell, SectionCard, StatusBadge } from '../ui';
import {
  Plus,
  Search,
  Pencil,
  Copy,
  Check,
  Trash2,
  AlertTriangle,
  ClipboardList,
  Eye,
} from 'lucide-react';

interface SurveysManageTabProps {
  surveys: Survey[];
  lecturers: SurveyLecturer[];
  submissions: SurveySubmission[];
  currentTerm: AcademicTermConfig;
  initialEditSurvey?: Survey | null;
  onClearInitialEdit?: () => void;
  initialCreating?: boolean;
  onResetInitialCreating?: () => void;
  onSaveSurvey: (survey: Survey, isNew: boolean) => Promise<void>;
  onDeleteSurvey: (surveyId: string) => Promise<void>;
}

export const SurveysManageTab: React.FC<SurveysManageTabProps> = ({
  surveys,
  lecturers,
  submissions,
  currentTerm,
  initialEditSurvey,
  onClearInitialEdit,
  initialCreating = false,
  onResetInitialCreating,
  onSaveSurvey,
  onDeleteSurvey,
}) => {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | SurveyType>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [semesterFilter, setSemesterFilter] = useState<string>('all');
  const [yearFilter, setYearFilter] = useState<string>('all');
  const [halfFilter, setHalfFilter] = useState<string>('all');
  const [copiedCodeId, setCopiedCodeId] = useState<string | null>(null);

  const [editingSurvey, setEditingSurvey] = useState<Survey | null>(initialEditSurvey || null);
  const [showTypeModal, setShowTypeModal] = useState(initialCreating);
  const [creatingSelection, setCreatingSelection] = useState<{
    type: SurveyType;
    template?: StudentFeedbackTemplate;
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Survey | null>(null);
  const [structureViewSurvey, setStructureViewSurvey] = useState<Survey | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  React.useEffect(() => {
    if (initialEditSurvey) setEditingSurvey(initialEditSurvey);
  }, [initialEditSurvey]);

  React.useEffect(() => {
    if (initialCreating) setShowTypeModal(true);
  }, [initialCreating]);

  const lecturerIds = new Set(lecturers.map((l) => l.id));
  const lecturerMap = new Map(lecturers.map((l) => [l.id, l]));

  const availableYears = useMemo(() => {
    const set = new Set<number>([currentTerm.year]);
    surveys.forEach((s) => {
      if (typeof s.year === 'number' && !Number.isNaN(s.year)) set.add(s.year);
    });
    return Array.from(set).sort((a, b) => b - a);
  }, [surveys, currentTerm.year]);

  const responseCountBySurveyId = useMemo(() => {
    const counts = new Map<string, number>();
    const surveyIds = new Set(surveys.map((s) => s.id));
    for (const sub of submissions) {
      if (sub.surveyId && surveyIds.has(sub.surveyId)) {
        counts.set(sub.surveyId, (counts.get(sub.surveyId) || 0) + 1);
        continue;
      }
      if (!sub.surveyId) {
        const subClass = (sub.classId || '').trim().toUpperCase();
        const subSem = normalizeSeasonName(sub.semester).toLowerCase();
        const subType = sub.surveyType || 'student_feedback';
        const matched = surveys.find((s) => {
          if ((s.type || 'student_feedback') !== subType) return false;
          if (s.classId.trim().toUpperCase() !== subClass) return false;
          if (subSem && normalizeSeasonName(s.semester).toLowerCase() !== subSem) return false;
          if (
            typeof sub.year === 'number' &&
            typeof s.year === 'number' &&
            sub.year !== s.year
          ) {
            return false;
          }
          return true;
        });
        if (matched) {
          counts.set(matched.id, (counts.get(matched.id) || 0) + 1);
        }
      }
    }
    return counts;
  }, [surveys, submissions]);

  if (creatingSelection || editingSurvey) {
    return (
      <SurveyEditorPanel
        existingSurvey={editingSurvey || undefined}
        initialType={creatingSelection?.type}
        initialTemplate={creatingSelection?.template}
        lecturersPool={lecturers}
        currentTerm={currentTerm}
        isSaving={isSaving}
        onCancel={() => {
          setCreatingSelection(null);
          setEditingSurvey(null);
          onClearInitialEdit?.();
          onResetInitialCreating?.();
        }}
        onSave={async (survey, isNew) => {
          setIsSaving(true);
          try {
            await onSaveSurvey(survey, isNew);
            setCreatingSelection(null);
            setEditingSurvey(null);
            onClearInitialEdit?.();
            onResetInitialCreating?.();
          } finally {
            setIsSaving(false);
          }
        }}
      />
    );
  }

  const filtered = surveys.filter((s) => {
    const surveyType = s.type || 'student_feedback';
    if (typeFilter !== 'all' && surveyType !== typeFilter) return false;

    const status = getSurveyStatus(s);
    if (statusFilter === 'active' && status !== 'active') return false;
    if (statusFilter === 'inactive' && status === 'active') return false;

    if (
      !matchesTermFilter(
        s,
        { semester: semesterFilter, year: yearFilter, half: halfFilter },
        currentTerm
      )
    ) {
      return false;
    }

    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      s.classId.toLowerCase().includes(q) ||
      s.title.toLowerCase().includes(q) ||
      s.description.toLowerCase().includes(q)
    );
  });

  const isFilteredToCurrentTerm =
    semesterFilter === currentTerm.season &&
    yearFilter === String(currentTerm.year);

  const handleDuplicate = async (survey: Survey) => {
    const now = new Date().toISOString();
    const copy: Survey = {
      ...survey,
      id: `survey-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      classId: `${survey.classId}-COPY`,
      title: `${survey.title} (Copy)`,
      accessCode: generateRandomAccessCode(survey.classId),
      isActive: false,
      createdAt: now,
      updatedAt: now,
    };
    await onSaveSurvey(copy, true);
  };

  const handleCopyCode = (id: string, code: string) => {
    navigator.clipboard.writeText(code);
    setCopiedCodeId(id);
    setTimeout(() => setCopiedCodeId(null), 1600);
  };

  return (
    <div className="space-y-4">
      {/* Filters Toolbar */}
      <SectionCard padding="sm" className="space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 flex-1">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by class code or title..."
                className="w-full h-9 pl-9 pr-3 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline text-xs focus:outline-none focus:bg-surface focus:border-brand-navy"
              />
            </div>

            <div className="inline-flex items-center gap-1 p-1 bg-surface-subtle border border-border-hairline rounded-[var(--radius-md)]">
              {(
                [
                  { id: 'all', label: 'All Types' },
                  { id: 'student_feedback', label: 'Student' },
                  { id: 'classroom_observation', label: 'Observation' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setTypeFilter(f.id)}
                  className={`px-2.5 py-1 rounded-[var(--radius-sm)] text-xs font-semibold transition-colors whitespace-nowrap ${
                    typeFilter === f.id
                      ? 'bg-surface text-ink-primary shadow-(--shadow-card)'
                      : 'text-ink-secondary hover:text-ink-primary'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="inline-flex items-center gap-1 p-1 bg-surface-subtle border border-border-hairline rounded-[var(--radius-md)]">
              {(['all', 'active', 'inactive'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setStatusFilter(f)}
                  className={`px-2.5 py-1 rounded-[var(--radius-sm)] text-xs font-semibold capitalize transition-colors whitespace-nowrap ${
                    statusFilter === f
                      ? 'bg-surface text-ink-primary shadow-(--shadow-card)'
                      : 'text-ink-secondary hover:text-ink-primary'
                  }`}
                >
                  {f === 'inactive' ? 'Paused / Scheduled' : f}
                </button>
              ))}
            </div>
          </div>

          <Button variant="primary" size="md" onClick={() => setShowTypeModal(true)}>
            <Plus className="w-4 h-4" />
            <span>New Survey</span>
          </Button>
        </div>

        {/* Term Filter Row (Mmm-YY + Half) */}
        <div className="flex flex-wrap items-center gap-2.5 pt-2.5 border-t border-border-hairline">
          <select
            value={semesterFilter}
            onChange={(e) => setSemesterFilter(e.target.value)}
            className="h-9 px-3 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline text-xs font-semibold font-mono text-ink-primary"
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
            className="h-9 px-3 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline text-xs font-semibold font-mono tabular-nums text-ink-primary"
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
            className="h-9 px-3 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline text-xs font-semibold text-ink-primary"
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
              ? `Showing ${formatSemesterYearToMmmYy(currentTerm.season, currentTerm.year)}`
              : `Current Term (${formatSemesterYearToMmmYy(currentTerm.season, currentTerm.year)})`}
          </Button>

          <span className="text-xs text-ink-muted font-mono tabular-nums ml-auto">
            {filtered.length} of {surveys.length} surveys
          </span>
        </div>
      </SectionCard>

      {/* Surveys Directory Table */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={<ClipboardList className="w-5 h-5" />}
          title="No matching surveys found"
          description="Try clearing the search or term filters, or auto-detect classes from Supabase in Overview & DB Sync."
          action={
            <Button variant="primary" size="sm" onClick={() => setShowTypeModal(true)}>
              Create Survey
            </Button>
          }
        />
      ) : (
        <SectionCard padding="none" className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-border-hairline bg-surface-subtle/60 text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                  <th className="py-3 pl-5 pr-3">Class &amp; Title</th>
                  <th className="py-3 px-3">Type</th>
                  <th className="py-3 px-3">Term</th>
                  <th className="py-3 px-3">Scope &amp; Questions</th>
                  <th className="py-3 px-3">Access Code</th>
                  <th className="py-3 px-3">Progress</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 pl-3 pr-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-hairline">
                {filtered.map((survey) => {
                  const surveyType = survey.type || 'student_feedback';
                  const status = getSurveyStatus(survey);
                  const assignedCount = survey.lecturers.filter((id) => lecturerIds.has(id)).length;
                  const termFormatted = formatSurveyTerm(survey.semester, survey.year, survey.half);
                  const responseCount = responseCountBySurveyId.get(survey.id) || 0;

                  return (
                    <tr key={survey.id} className="hover:bg-surface-subtle/50 transition-colors">
                      <td className="py-3 pl-5 pr-3 min-w-[210px]">
                        <div className="font-bold text-ink-primary">{survey.classId}</div>
                        <div className="text-[11px] text-ink-secondary truncate max-w-[260px] mt-0.5">
                          {survey.title}
                        </div>
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap">
                        <StatusBadge
                          variant={surveyType === 'classroom_observation' ? 'neutral' : 'studying'}
                        >
                          {surveyType === 'classroom_observation'
                            ? 'Observation'
                            : survey.template === 'vovinam'
                            ? 'Student · VOV'
                            : 'Student'}
                        </StatusBadge>
                      </td>

                      <td className="py-3 px-3 font-mono font-semibold text-brand-navy whitespace-nowrap">
                        {termFormatted || '—'}
                      </td>

                      <td className="py-3 px-3 tabular-nums whitespace-nowrap text-ink-secondary">
                        {surveyType === 'student_feedback' ? (
                          <div>
                            <div className="font-semibold text-ink-primary">
                              {assignedCount} {assignedCount === 1 ? 'instructor' : 'instructors'}
                            </div>
                            <div className="text-[11px] text-ink-muted">
                              {survey.moduleQuestions.length}M / {survey.lecturerQuestions.length}L Qs
                            </div>
                          </div>
                        ) : (
                          <div>
                            <div className="font-semibold text-ink-primary">
                              {(survey.observationTeacherOptions || []).length} teachers
                            </div>
                            <div className="text-[11px] text-ink-muted">
                              {survey.moduleQuestions.length} criteria
                            </div>
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <span className="font-mono font-bold text-ink-primary tabular-nums">
                            {survey.accessCode}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopyCode(survey.id, survey.accessCode)}
                            className="p-1 rounded-[var(--radius-sm)] text-ink-muted hover:text-ink-primary hover:bg-surface-subtle transition-colors"
                            title="Copy access code"
                          >
                            {copiedCodeId === survey.id ? (
                              <Check className="w-3.5 h-3.5 text-status-completed" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </td>

                      <td className="py-3 px-3 tabular-nums whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`font-mono font-bold ${
                              responseCount > 0 ? 'text-status-completed' : 'text-ink-muted'
                            }`}
                          >
                            {responseCount}
                          </span>
                          <span className="text-ink-secondary">
                            {responseCount === 1 ? 'response' : 'responses'}
                          </span>
                        </div>
                        {survey.accessCodeMode === 'one_time' &&
                          (survey.oneTimeCodes || []).length > 0 && (
                            <div className="text-[11px] text-ink-muted font-mono">
                              {(survey.oneTimeCodes || []).filter((c) => c.used).length}/
                              {(survey.oneTimeCodes || []).length} codes
                            </div>
                          )}
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() =>
                            void onSaveSurvey({ ...survey, isActive: !survey.isActive }, false)
                          }
                          title={`Click to ${survey.isActive ? 'disable' : 'enable'} (${status})`}
                          className={`px-2.5 py-1 rounded-[var(--radius-sm)] text-[11px] font-bold border transition-colors whitespace-nowrap ${
                            survey.isActive
                              ? 'border-status-completed-border bg-status-completed-bg text-status-completed hover:opacity-90'
                              : 'border-border-hairline bg-surface-subtle text-ink-secondary hover:text-ink-primary'
                          }`}
                        >
                          {survey.isActive ? 'Enabled' : 'Disabled'}
                        </button>
                      </td>

                      <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setStructureViewSurvey(survey)}
                          >
                            <Eye className="w-3.5 h-3.5 text-brand-navy" />
                            <span>Structure</span>
                          </Button>

                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setEditingSurvey(survey)}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </Button>

                          <button
                            type="button"
                            onClick={() => void handleDuplicate(survey)}
                            className="p-1.5 rounded-[var(--radius-md)] border border-border-hairline bg-surface hover:bg-surface-subtle text-ink-secondary transition-colors"
                            title="Duplicate survey"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => setDeleteTarget(survey)}
                            className="p-1.5 rounded-[var(--radius-md)] border border-status-failed-border bg-surface hover:bg-status-failed-bg text-status-failed transition-colors"
                            title="Delete survey"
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
        </SectionCard>
      )}

      {/* New Survey Type Selection Modal */}
      <NewSurveyTypeModal
        isOpen={showTypeModal}
        onClose={() => {
          setShowTypeModal(false);
          onResetInitialCreating?.();
        }}
        onConfirm={(type, template) => {
          setShowTypeModal(false);
          setCreatingSelection({ type, template });
        }}
      />

      {/* Read-only Form Structure Inspection Modal (Admin Only) */}
      <ModalShell
        isOpen={Boolean(structureViewSurvey)}
        onClose={() => setStructureViewSurvey(null)}
        title={
          structureViewSurvey
            ? `${structureViewSurvey.classId} · ${structureViewSurvey.title}`
            : ''
        }
        subtitle={
          structureViewSurvey
            ? formatSurveyTerm(
                structureViewSurvey.semester,
                structureViewSurvey.year,
                structureViewSurvey.half
              )
            : undefined
        }
        maxWidthClass="max-w-2xl"
      >
        {structureViewSurvey && (
          <div className="space-y-4 text-xs">
            {(structureViewSurvey.type || 'student_feedback') === 'student_feedback' && (
              <div>
                <div className="font-bold text-ink-primary mb-1.5">
                  Assigned Instructors ({structureViewSurvey.lecturers.length})
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {structureViewSurvey.lecturers.length === 0 ? (
                    <span className="text-ink-muted">No instructors assigned yet.</span>
                  ) : (
                    structureViewSurvey.lecturers.map((lid) => {
                      const lec = lecturerMap.get(lid);
                      return (
                        <StatusBadge key={lid} variant="studying">
                          {lec?.name || lid}
                          {lec?.isFallback ? ' (*)' : ''}
                        </StatusBadge>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            <div>
              <div className="font-bold text-ink-primary mb-1.5">
                Module / Observation Questions ({structureViewSurvey.moduleQuestions.length})
              </div>
              <ol className="space-y-1.5 list-decimal pl-4 text-ink-secondary">
                {(structureViewSurvey.moduleQuestions.length > 0
                  ? structureViewSurvey.moduleQuestions
                  : createDefaultStudentFeedbackQuestions(
                      structureViewSurvey.template || 'gced_standard'
                    ).moduleQuestions
                ).map((q) => (
                  <li key={q.id}>
                    <span className="font-medium text-ink-primary">{q.label}</span>{' '}
                    <span className="text-ink-muted">({q.type})</span>
                  </li>
                ))}
              </ol>
            </div>

            {structureViewSurvey.lecturerQuestions.length > 0 && (
              <div>
                <div className="font-bold text-ink-primary mb-1.5">
                  Lecturer Criteria ({structureViewSurvey.lecturerQuestions.length})
                </div>
                <ol className="space-y-1.5 list-decimal pl-4 text-ink-secondary">
                  {structureViewSurvey.lecturerQuestions.map((q) => (
                    <li key={q.id}>
                      <span className="font-medium text-ink-primary">{q.label}</span>
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </div>
        )}
      </ModalShell>

      {/* Delete Confirmation Modal */}
      <ModalShell
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title={deleteTarget ? `Delete ${deleteTarget.classId}?` : 'Delete Survey'}
        subtitle="Existing submissions remain safely stored in Responses."
        icon={<AlertTriangle className="w-4 h-4 text-status-failed" />}
        maxWidthClass="max-w-sm"
      >
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" size="sm" onClick={() => setDeleteTarget(null)}>
            Cancel
          </Button>
          <Button
            variant="danger"
            size="sm"
            onClick={() => {
              if (deleteTarget) void onDeleteSurvey(deleteTarget.id);
              setDeleteTarget(null);
            }}
          >
            Delete Survey
          </Button>
        </div>
      </ModalShell>
    </div>
  );
};
