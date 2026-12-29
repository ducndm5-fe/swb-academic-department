import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AcademicTermConfig,
  GcedSurveyDatabaseState,
  Survey,
  SurveyLecturer,
} from '../../types/gcedSurvey';
import {
  clearAllSurveySubmissions,
  deleteSurveyForm,
  deleteSurveySubmission,
  exportGcedDatabaseJson,
  importGcedDatabaseJson,
  loadGcedSurveyState,
  updateCurrentTermConfig,
  upsertSurveyForm,
} from '../../services/gcedSurveyService';
import {
  compareSurveyLecturers,
  DbTermOption,
  fetchAllDbLecturersForPool,
  fetchAvailableSurveyTerms,
  fetchTermSchedLecturers,
} from '../../utils/gcedSurvey/dbSync';
import { DEFAULT_TERM_CONFIG, formatTermConfigLabel } from '../../utils/gcedSurvey/termFormat';
import { SurveyDashboardTab, GcedAdminSubTab } from './SurveyDashboardTab';
import { SurveysManageTab } from './SurveysManageTab';
import { AssignLecturersTab } from './AssignLecturersTab';
import { SurveyLecturerReportTab } from './SurveyLecturerReportTab';
import { AccessCodesTab } from './AccessCodesTab';
import { ResponsesAndDbTab } from './ResponsesAndDbTab';
import { Button, ErrorCard, SectionCard } from '../ui';
import {
  LayoutDashboard,
  ClipboardList,
  GripVertical,
  BarChart3,
  KeyRound,
  MessageSquareText,
  RefreshCw,
} from 'lucide-react';

export const GcedSurveyView: React.FC = () => {
  const [activeSubTab, setActiveSubTab] = useState<GcedAdminSubTab>('dashboard');
  const [state, setState] = useState<GcedSurveyDatabaseState>({
    lecturers: [],
    surveys: [],
    submissions: [],
    programTitle: 'Learning Experience Survey',
    programSubtitle: 'Global Citizenship Education & Vovinam Program',
    currentTerm: DEFAULT_TERM_CONFIG,
  });
  const [dbLecturers, setDbLecturers] = useState<SurveyLecturer[]>([]);
  const [schedTermLecturers, setSchedTermLecturers] = useState<SurveyLecturer[]>([]);
  const [schedSessionCounts, setSchedSessionCounts] = useState<Record<string, number>>({});
  const [schedClassesById, setSchedClassesById] = useState<Record<string, string[]>>({});
  const [availableTerms, setAvailableTerms] = useState<DbTermOption[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [editTargetSurvey, setEditTargetSurvey] = useState<Survey | null>(null);
  const [startCreatingSurvey, setStartCreatingSurvey] = useState<boolean>(false);

  const hydrate = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [dbState, poolFromLecturerTable] = await Promise.all([
        loadGcedSurveyState(),
        fetchAllDbLecturersForPool(),
      ]);
      const [terms, termSched] = await Promise.all([
        fetchAvailableSurveyTerms(dbState.surveys),
        fetchTermSchedLecturers({
          semester: dbState.currentTerm.season,
          year: dbState.currentTerm.year,
          existingSurveyLecturers: dbState.lecturers,
        }),
      ]);
      setState(dbState);
      setDbLecturers(poolFromLecturerTable);
      setSchedTermLecturers(termSched.lecturers);
      setSchedSessionCounts(termSched.sessionCountsById);
      setSchedClassesById(termSched.classesById);
      setAvailableTerms(terms);
    } catch (err: any) {
      setError(err?.message || 'Không thể tải dữ liệu GCED & VOV Survey từ Supabase.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  // Unified lecturer pool sorted with GC major first, then A->Z
  const resolvedPool = useMemo(() => {
    const byId = new Map<string, SurveyLecturer>();
    for (const l of state.lecturers) byId.set(l.id, l);
    for (const l of dbLecturers) byId.set(l.id, l);
    for (const l of schedTermLecturers) byId.set(l.id, l);
    return Array.from(byId.values()).sort(compareSurveyLecturers);
  }, [state.lecturers, dbLecturers, schedTermLecturers]);

  const handleUpdateCurrentTerm = async (patch: Partial<AcademicTermConfig>) => {
    const nextTerm = await updateCurrentTermConfig(state, patch);
    setState((prev) => ({ ...prev, currentTerm: nextTerm }));
    if (patch.season !== undefined || patch.year !== undefined) {
      try {
        const termSched = await fetchTermSchedLecturers({
          semester: nextTerm.season,
          year: nextTerm.year,
          existingSurveyLecturers: resolvedPool,
        });
        setSchedTermLecturers(termSched.lecturers);
        setSchedSessionCounts(termSched.sessionCountsById);
        setSchedClassesById(termSched.classesById);
      } catch (err) {
        console.warn('Could not refresh term sched_list lecturers:', err);
      }
    }
  };

  const handleSaveSurvey = async (survey: Survey) => {
    const saved = await upsertSurveyForm(survey, state.currentTerm, resolvedPool);
    setState((prev) => {
      const exists = prev.surveys.some((s) => s.id === saved.id);
      return {
        ...prev,
        surveys: exists
          ? prev.surveys.map((s) => (s.id === saved.id ? saved : s))
          : [saved, ...prev.surveys],
      };
    });
  };

  const handleDeleteSurvey = async (surveyId: string) => {
    await deleteSurveyForm(surveyId);
    setState((prev) => ({
      ...prev,
      surveys: prev.surveys.filter((s) => s.id !== surveyId),
    }));
  };

  const handleAssignLecturer = async (surveyId: string, lecturer: SurveyLecturer) => {
    const targetSurvey = state.surveys.find((s) => s.id === surveyId);
    if (!targetSurvey) return;
    if (targetSurvey.lecturers.includes(lecturer.id)) return;
    const updatedSurvey: Survey = {
      ...targetSurvey,
      lecturers: [...targetSurvey.lecturers, lecturer.id],
      updatedAt: new Date().toISOString(),
    };
    const mergedLookup = resolvedPool.some((l) => l.id === lecturer.id)
      ? resolvedPool
      : [...resolvedPool, lecturer];
    await upsertSurveyForm(updatedSurvey, state.currentTerm, mergedLookup);
    setState((prev) => ({
      ...prev,
      lecturers: prev.lecturers.some((l) => l.id === lecturer.id)
        ? prev.lecturers
        : [...prev.lecturers, lecturer],
      surveys: prev.surveys.map((s) => (s.id === surveyId ? updatedSurvey : s)),
    }));
  };

  const handleRemoveLecturer = async (surveyId: string, lecturerId: string) => {
    const targetSurvey = state.surveys.find((s) => s.id === surveyId);
    if (!targetSurvey) return;
    const updatedSurvey: Survey = {
      ...targetSurvey,
      lecturers: targetSurvey.lecturers.filter((id) => id !== lecturerId),
      updatedAt: new Date().toISOString(),
    };
    await upsertSurveyForm(updatedSurvey, state.currentTerm, resolvedPool);
    setState((prev) => ({
      ...prev,
      surveys: prev.surveys.map((s) => (s.id === surveyId ? updatedSurvey : s)),
    }));
  };

  const handleReorderLecturers = async (surveyId: string, orderedIds: string[]) => {
    const targetSurvey = state.surveys.find((s) => s.id === surveyId);
    if (!targetSurvey) return;
    const updatedSurvey: Survey = {
      ...targetSurvey,
      lecturers: orderedIds,
      updatedAt: new Date().toISOString(),
    };
    await upsertSurveyForm(updatedSurvey, state.currentTerm, resolvedPool);
    setState((prev) => ({
      ...prev,
      surveys: prev.surveys.map((s) => (s.id === surveyId ? updatedSurvey : s)),
    }));
  };

  const handleExportJson = async () => {
    const json = await exportGcedDatabaseJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gced-survey-export-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const subTabs: {
    id: GcedAdminSubTab;
    label: string;
    count?: number;
    icon: React.ReactNode;
  }[] = [
    {
      id: 'dashboard',
      label: 'Overview & DB Sync',
      icon: <LayoutDashboard className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'surveys',
      label: 'Surveys',
      count: state.surveys.length,
      icon: <ClipboardList className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'assign',
      label: 'Assign Lecturers',
      icon: <GripVertical className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'report',
      label: 'Lecturer Report',
      icon: <BarChart3 className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'codes',
      label: 'Access Codes',
      icon: <KeyRound className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'responses',
      label: 'Responses & DB',
      count: state.submissions.length,
      icon: <MessageSquareText className="w-3.5 h-3.5 shrink-0" />,
    },
  ];

  return (
    <div className="space-y-5">
      {/* Unified Workspace Header & Sub-Navigation (matches portal tabs) */}
      <SectionCard padding="sm" className="no-print print:hidden space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-1">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted font-medium">
              <span>Global Citizenship Education &amp; Vovinam</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono font-bold text-brand-navy">
                {formatTermConfigLabel(state.currentTerm)}
              </span>
            </div>
            <h1 className="text-lg font-extrabold text-ink-primary tracking-tight mt-0.5">
              GCED &amp; VOV Survey Admin Console
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button variant="outline" size="sm" onClick={() => void hydrate()} disabled={isLoading}>
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>{isLoading ? 'Refreshing…' : 'Refresh DB'}</span>
            </Button>
          </div>
        </div>

        <div
          className="flex flex-wrap items-center gap-1 bg-surface-subtle/80 p-1 rounded-[var(--radius-md)] border border-border-hairline/70"
          role="tablist"
          aria-label="GCED & VOV survey sections"
        >
          {subTabs.map((t) => {
            const isActive = activeSubTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveSubTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-brand-red text-white shadow-xs'
                    : 'text-ink-secondary hover:bg-surface hover:text-ink-primary'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
                {typeof t.count === 'number' && t.count > 0 && (
                  <span
                    className={`px-1.5 py-0.5 rounded-sm text-[10px] font-mono tabular-nums leading-none ${
                      isActive
                        ? 'bg-white/20 text-white'
                        : 'bg-surface text-ink-muted border border-border-hairline'
                    }`}
                  >
                    {t.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </SectionCard>

      {error && (
        <ErrorCard
          title="Survey Database Error"
          message={error}
          action={
            <Button variant="outline" size="sm" onClick={() => void hydrate()}>
              Retry
            </Button>
          }
        />
      )}

      {isLoading && state.surveys.length === 0 ? (
        <div className="space-y-4" aria-busy="true" aria-label="Loading GCED and VOV survey workspace">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="bg-surface rounded-[var(--radius-lg)] border border-border-hairline p-4 h-22 shadow-(--shadow-card) space-y-2.5"
              >
                <div className="h-3 bg-surface-subtle rounded w-24 animate-pulse" />
                <div className="h-6 bg-surface-subtle rounded w-16 animate-pulse" />
              </div>
            ))}
          </div>
          <div className="bg-surface rounded-[var(--radius-lg)] border border-border-hairline p-5 shadow-(--shadow-card) space-y-3">
            <div className="h-5 bg-surface-subtle rounded w-64 animate-pulse" />
            <div className="h-10 bg-surface-subtle rounded animate-pulse" />
            <div className="h-10 bg-surface-subtle rounded animate-pulse" />
            <div className="h-10 bg-surface-subtle rounded animate-pulse" />
          </div>
        </div>
      ) : (
        <>
          {activeSubTab === 'dashboard' && (
            <SurveyDashboardTab
              surveys={state.surveys}
              lecturers={resolvedPool}
              termLecturerCount={schedTermLecturers.length}
              submissions={state.submissions}
              currentTerm={state.currentTerm}
              availableTerms={availableTerms}
              onNavigate={(tab) => setActiveSubTab(tab)}
              onCreateSurvey={() => {
                setEditTargetSurvey(null);
                setStartCreatingSurvey(true);
                setActiveSubTab('surveys');
              }}
              onInspectSurvey={(survey) => {
                setEditTargetSurvey(survey);
                setStartCreatingSurvey(false);
                setActiveSubTab('surveys');
              }}
              onUpdateCurrentTerm={handleUpdateCurrentTerm}
              onExportDatabaseJson={handleExportJson}
              onReloadState={hydrate}
              onDeleteSurvey={handleDeleteSurvey}
            />
          )}

          {activeSubTab === 'surveys' && (
            <SurveysManageTab
              surveys={state.surveys}
              lecturers={resolvedPool}
              submissions={state.submissions}
              currentTerm={state.currentTerm}
              initialEditSurvey={editTargetSurvey}
              onClearInitialEdit={() => setEditTargetSurvey(null)}
              initialCreating={startCreatingSurvey}
              onResetInitialCreating={() => setStartCreatingSurvey(false)}
              onSaveSurvey={async (survey) => {
                await handleSaveSurvey(survey);
              }}
              onDeleteSurvey={handleDeleteSurvey}
            />
          )}

          {activeSubTab === 'assign' && (
            <AssignLecturersTab
              lecturers={resolvedPool}
              surveys={state.surveys}
              currentTerm={state.currentTerm}
              initialTermLecturers={schedTermLecturers}
              initialSessionCounts={schedSessionCounts}
              initialClassesById={schedClassesById}
              onAssignLecturer={handleAssignLecturer}
              onRemoveLecturer={handleRemoveLecturer}
              onReorderLecturers={handleReorderLecturers}
            />
          )}

          {activeSubTab === 'report' && (
            <SurveyLecturerReportTab
              lecturersPool={resolvedPool}
              surveys={state.surveys}
              submissions={state.submissions}
              currentTerm={state.currentTerm}
              initialTermSchedLecturers={schedTermLecturers}
            />
          )}

          {activeSubTab === 'codes' && (
            <AccessCodesTab
              surveys={state.surveys}
              currentTerm={state.currentTerm}
              onSaveSurvey={handleSaveSurvey}
            />
          )}

          {activeSubTab === 'responses' && (
            <ResponsesAndDbTab
              surveys={state.surveys}
              submissions={state.submissions}
              currentTerm={state.currentTerm}
              onDeleteSubmission={async (submission) => {
                await deleteSurveySubmission(submission);
                setState((prev) => ({
                  ...prev,
                  submissions: prev.submissions.filter((s) =>
                    submission.id
                      ? s.id !== submission.id
                      : !(
                          s.confirmationCode === submission.confirmationCode &&
                          s.submittedAt === submission.submittedAt
                        )
                  ),
                }));
              }}
              onClearSubmissions={async () => {
                await clearAllSurveySubmissions();
                setState((prev) => ({ ...prev, submissions: [] }));
              }}
              onExportDatabaseJson={handleExportJson}
              onImportDatabaseJson={async (jsonText) => {
                const res = await importGcedDatabaseJson(jsonText);
                await hydrate();
                return res;
              }}
            />
          )}
        </>
      )}
    </div>
  );
};
