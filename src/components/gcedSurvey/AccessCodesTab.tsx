import React, { useMemo, useState } from 'react';
import { AcademicTermConfig, OneTimeCode, Survey } from '../../types/gcedSurvey';
import { generateRandomAccessCode, getSurveyStatus } from '../../utils/gcedSurvey/questionTemplates';
import {
  formatSeasonOptionMmm,
  formatSurveyTerm,
  HALF_OPTIONS,
  matchesTermFilter,
  SEASON_OPTIONS,
} from '../../utils/gcedSurvey/termFormat';
import { Button, EmptyState, SectionCard, StatusBadge } from '../ui';
import { Copy, Check, RefreshCw, KeyRound, Plus } from 'lucide-react';

interface AccessCodesTabProps {
  surveys: Survey[];
  currentTerm: AcademicTermConfig;
  onSaveSurvey: (survey: Survey) => Promise<void>;
}

export const AccessCodesTab: React.FC<AccessCodesTabProps> = ({
  surveys,
  currentTerm,
  onSaveSurvey,
}) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editingValues, setEditingValues] = useState<Record<string, string>>({});
  const [batchCount, setBatchCount] = useState(10);
  const [semesterFilter, setSemesterFilter] = useState<string>('all');
  const [yearFilter, setYearFilter] = useState<string>('all');
  const [halfFilter, setHalfFilter] = useState<string>('all');

  const availableYears = useMemo(() => {
    const set = new Set<number>([currentTerm.year]);
    surveys.forEach((s) => {
      if (typeof s.year === 'number' && !Number.isNaN(s.year)) set.add(s.year);
    });
    return Array.from(set).sort((a, b) => b - a);
  }, [surveys, currentTerm.year]);

  const filteredSurveys = useMemo(
    () =>
      surveys.filter((s) =>
        matchesTermFilter(
          s,
          { semester: semesterFilter, year: yearFilter, half: halfFilter },
          currentTerm
        )
      ),
    [surveys, semesterFilter, yearFilter, halfFilter, currentTerm]
  );

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleGenerateOneTimeCodes = async (survey: Survey, count: number) => {
    const existing = survey.oneTimeCodes || [];
    const existingSet = new Set(existing.map((c) => c.code.toLowerCase()));
    const created: OneTimeCode[] = [];
    const prefix = survey.classId.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 3) || 'gc';

    while (created.length < count) {
      const candidate = `${prefix}-${Math.random().toString(36).slice(2, 6)}`;
      if (!existingSet.has(candidate)) {
        existingSet.add(candidate);
        created.push({ code: candidate, used: false });
      }
    }

    await onSaveSurvey({
      ...survey,
      accessCodeMode: 'one_time',
      oneTimeCodes: [...created, ...existing],
    });
  };

  return (
    <div className="space-y-4">
      <SectionCard padding="sm" className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-ink-primary">Cohort Access Codes</h2>
          <p className="text-xs text-ink-muted mt-0.5">
            Manage shared access codes or generate single-use batches per class survey.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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
        </div>
      </SectionCard>

      {filteredSurveys.length === 0 ? (
        <EmptyState
          icon={<KeyRound className="w-5 h-5" />}
          title="No surveys match this term"
          description="Select All Terms or create/sync class surveys first to manage access codes."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {filteredSurveys.map((survey) => {
            const mode = survey.accessCodeMode || 'shared';
            const oneTimeCodes = survey.oneTimeCodes || [];
            const unusedCodes = oneTimeCodes.filter((c) => !c.used);
            const status = getSurveyStatus(survey);
            const termLabel = formatSurveyTerm(survey.semester, survey.year, survey.half);
            const draftVal =
              editingValues[survey.id] !== undefined
                ? editingValues[survey.id]
                : survey.accessCode;

            return (
              <SectionCard key={survey.id} padding="none" className="overflow-hidden">
                <div className="px-5 py-3.5 border-b border-border-hairline flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-extrabold text-ink-primary">{survey.classId}</span>
                    <span className="text-ink-muted" aria-hidden="true">·</span>
                    <span className="font-semibold text-ink-secondary">{survey.title}</span>
                    {termLabel && (
                      <>
                        <span className="text-ink-muted" aria-hidden="true">·</span>
                        <span className="font-mono text-xs font-bold text-brand-navy">
                          {termLabel}
                        </span>
                      </>
                    )}
                    <StatusBadge variant={status === 'active' ? 'completed' : 'neutral'}>
                      {status}
                    </StatusBadge>
                  </div>

                  <div className="inline-flex items-center gap-1 p-1 bg-surface-subtle border border-border-hairline rounded-[var(--radius-md)] self-start">
                    <button
                      type="button"
                      onClick={() => void onSaveSurvey({ ...survey, accessCodeMode: 'shared' })}
                      className={`px-3 py-1 rounded-[var(--radius-sm)] text-xs font-semibold transition-colors whitespace-nowrap ${
                        mode === 'shared'
                          ? 'bg-surface text-ink-primary shadow-(--shadow-card)'
                          : 'text-ink-secondary hover:text-ink-primary'
                      }`}
                    >
                      Shared Code
                    </button>
                    <button
                      type="button"
                      onClick={() => void onSaveSurvey({ ...survey, accessCodeMode: 'one_time' })}
                      className={`px-3 py-1 rounded-[var(--radius-sm)] text-xs font-semibold transition-colors whitespace-nowrap ${
                        mode === 'one_time'
                          ? 'bg-surface text-ink-primary shadow-(--shadow-card)'
                          : 'text-ink-secondary hover:text-ink-primary'
                      }`}
                    >
                      One-Time Codes
                    </button>
                  </div>
                </div>

                <div className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center gap-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-ink-secondary min-w-[165px]">
                    <KeyRound className="w-4 h-4 text-brand-navy" />
                    <span>{mode === 'one_time' ? 'Master Fallback Code:' : 'Shared Access Code:'}</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 flex-1">
                    <input
                      type="text"
                      value={draftVal}
                      onChange={(e) =>
                        setEditingValues((prev) => ({
                          ...prev,
                          [survey.id]: e.target.value,
                        }))
                      }
                      onBlur={() => {
                        const val = editingValues[survey.id];
                        if (val !== undefined && val.trim() && val.trim() !== survey.accessCode) {
                          void onSaveSurvey({ ...survey, accessCode: val.trim() });
                        }
                      }}
                      className="h-9 px-3 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline font-mono text-sm font-bold text-ink-primary w-44 focus:outline-none focus:bg-surface focus:border-brand-navy"
                    />

                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleCopy(survey.id, survey.accessCode)}
                    >
                      {copiedId === survey.id ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-status-completed" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy</span>
                        </>
                      )}
                    </Button>

                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        const next = generateRandomAccessCode(survey.classId);
                        setEditingValues((prev) => ({ ...prev, [survey.id]: next }));
                        void onSaveSurvey({ ...survey, accessCode: next });
                      }}
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Regenerate</span>
                    </Button>
                  </div>
                </div>

                {mode === 'one_time' && (
                  <div className="px-5 py-3.5 bg-surface-subtle/50 border-t border-border-hairline space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs text-ink-secondary font-mono tabular-nums">
                        <span className="font-bold text-ink-primary">{unusedCodes.length} unused</span>{' '}
                        · {oneTimeCodes.length - unusedCodes.length} redeemed · {oneTimeCodes.length}{' '}
                        total
                      </div>

                      <div className="flex items-center gap-2">
                        <select
                          value={batchCount}
                          onChange={(e) => setBatchCount(Number(e.target.value))}
                          className="h-8 px-2.5 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-xs font-semibold"
                        >
                          <option value={5}>5 codes</option>
                          <option value={10}>10 codes</option>
                          <option value={25}>25 codes</option>
                          <option value={50}>50 codes</option>
                        </select>

                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() => void handleGenerateOneTimeCodes(survey, batchCount)}
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Generate Batch</span>
                        </Button>

                        {unusedCodes.length > 0 && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              handleCopy(
                                `batch-${survey.id}`,
                                unusedCodes.map((c) => c.code).join('\n')
                              )
                            }
                          >
                            {copiedId === `batch-${survey.id}` ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-status-completed" />
                                <span>Copied Unused</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                <span>Copy Unused</span>
                              </>
                            )}
                          </Button>
                        )}
                      </div>
                    </div>

                    {oneTimeCodes.length > 0 && (
                      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 max-h-32 overflow-y-auto">
                        {oneTimeCodes.map((c) => (
                          <div
                            key={c.code}
                            className={`px-2 py-1 rounded-[var(--radius-sm)] border font-mono text-xs text-center tabular-nums ${
                              c.used
                                ? 'bg-surface-subtle border-border-hairline text-ink-muted line-through'
                                : 'bg-surface border-border-hairline text-ink-primary font-bold'
                            }`}
                          >
                            {c.code}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </SectionCard>
            );
          })}
        </div>
      )}
    </div>
  );
};
