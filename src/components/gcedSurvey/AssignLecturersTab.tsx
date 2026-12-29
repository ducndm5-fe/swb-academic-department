import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AcademicTermConfig,
  Survey,
  SurveyLecturer,
} from '../../types/gcedSurvey';
import {
  compareSurveyLecturers,
  fetchTermSchedLecturers,
  isGcMajor,
  normalizeNameKey,
} from '../../utils/gcedSurvey/dbSync';
import {
  formatSeasonOptionMmm,
  formatSemesterYearToMmmYy,
  formatSurveyTerm,
  HALF_OPTIONS,
  matchesTermFilter,
  SEASON_OPTIONS,
} from '../../utils/gcedSurvey/termFormat';
import { Button, EmptyState, SectionCard, StatusBadge } from '../ui';
import {
  GripVertical,
  Search,
  X,
  Plus,
  Users,
  CheckCircle2,
  ArrowUp,
  ArrowDown,
  RefreshCw,
  ChevronDown,
} from 'lucide-react';

interface AssignLecturersTabProps {
  lecturers: SurveyLecturer[];
  surveys: Survey[];
  currentTerm: AcademicTermConfig;
  initialTermLecturers: SurveyLecturer[];
  initialSessionCounts: Record<string, number>;
  initialClassesById: Record<string, string[]>;
  onAssignLecturer: (surveyId: string, lecturer: SurveyLecturer) => Promise<void>;
  onRemoveLecturer: (surveyId: string, lecturerId: string) => Promise<void>;
  onReorderLecturers: (surveyId: string, orderedIds: string[]) => Promise<void>;
}

interface QuickAssignComboboxProps {
  options: SurveyLecturer[];
  onAssign: (lecturer: SurveyLecturer) => Promise<void>;
}

const QuickAssignCombobox: React.FC<QuickAssignComboboxProps> = ({
  options,
  onAssign,
}) => {
  const [query, setQuery] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isAssigning, setIsAssigning] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const filtered = useMemo(() => {
    const raw = query.trim().toLowerCase();
    if (!raw) return options;
    const norm = normalizeNameKey(raw);
    return options.filter(
      (opt) =>
        opt.name.toLowerCase().includes(raw) ||
        (norm && normalizeNameKey(opt.name).includes(norm)) ||
        (opt.localUser || '').toLowerCase().includes(raw) ||
        (opt.email || '').toLowerCase().includes(raw) ||
        (opt.major || '').toLowerCase().includes(raw)
    );
  }, [options, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, options.length]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const pickOption = async (lec: SurveyLecturer) => {
    if (isAssigning) return;
    setIsAssigning(true);
    try {
      await onAssign(lec);
      setQuery('');
      setIsOpen(false);
    } finally {
      setIsAssigning(false);
    }
  };

  return (
    <div ref={containerRef} className="relative flex-1">
      <div className="relative flex items-center">
        <input
          type="text"
          value={query}
          disabled={isAssigning}
          onFocus={() => setIsOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!isOpen) setIsOpen(true);
          }}
          onKeyDown={(e) => {
            if (!isOpen && (e.key === 'ArrowDown' || e.key === 'Enter')) {
              setIsOpen(true);
              return;
            }
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setActiveIndex((prev) => (filtered.length > 0 ? (prev + 1) % filtered.length : 0));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActiveIndex((prev) =>
                filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0
              );
            } else if (e.key === 'Enter' && isOpen && filtered[activeIndex]) {
              e.preventDefault();
              void pickOption(filtered[activeIndex]);
            } else if (e.key === 'Escape') {
              setIsOpen(false);
            }
          }}
          placeholder="Type name or account to assign..."
          aria-label="Quick assign instructor"
          aria-expanded={isOpen}
          className="w-full h-8 pl-2.5 pr-12 text-xs font-medium text-ink-primary placeholder:text-ink-muted bg-surface border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:border-brand-navy"
        />

        {query && (
          <button
            type="button"
            tabIndex={-1}
            onClick={() => {
              setQuery('');
              setIsOpen(true);
            }}
            aria-label="Clear search"
            className="absolute right-6 p-1 text-ink-muted hover:text-ink-primary"
          >
            <X className="w-3 h-3" />
          </button>
        )}

        <button
          type="button"
          tabIndex={-1}
          onClick={() => setIsOpen((prev) => !prev)}
          aria-label="Toggle instructor list"
          className="absolute right-1.5 p-1 text-ink-muted hover:text-ink-primary"
        >
          <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
        </button>
      </div>

      {isOpen && (
        <div className="absolute left-0 right-0 top-full mt-1 z-30 max-h-56 overflow-y-auto rounded-[var(--radius-md)] border border-border-hairline bg-surface shadow-lg divide-y divide-border-hairline">
          {filtered.length === 0 ? (
            <div className="px-3 py-2.5 text-xs text-ink-muted text-center">
              No matching instructors
            </div>
          ) : (
            filtered.map((opt, idx) => {
              const gc = isGcMajor(opt.major, opt.department);
              const isHighlighted = idx === activeIndex;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    void pickOption(opt);
                  }}
                  onMouseEnter={() => setActiveIndex(idx)}
                  className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                    isHighlighted
                      ? 'bg-brand-navy/8 text-brand-navy font-semibold'
                      : 'text-ink-primary hover:bg-surface-subtle'
                  }`}
                >
                  <span className="truncate">
                    {opt.name}
                    {opt.isFallback && (
                      <span
                        className="ml-0.5 text-amber-600 font-bold"
                        title="Fallback name (not from core_people)"
                      >
                        (*)
                      </span>
                    )}
                  </span>
                  <span className="flex items-center gap-1.5 text-[10px] font-mono text-ink-muted shrink-0">
                    {gc && <span className="font-bold text-brand-navy">GC</span>}
                    {opt.localUser && <span>{opt.localUser}</span>}
                  </span>
                </button>
              );
            })
          )}
          {filtered.some((opt) => opt.isFallback) && (
            <div className="px-3 py-1.5 bg-surface-subtle/60 text-[10px] text-ink-muted">
              <span className="text-amber-600 font-bold">(*)</span> Fallback name (not from <code className="font-mono">core_people</code>)
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const AssignLecturersTab: React.FC<AssignLecturersTabProps> = ({
  lecturers,
  surveys,
  currentTerm,
  initialTermLecturers,
  initialSessionCounts,
  initialClassesById,
  onAssignLecturer,
  onRemoveLecturer,
  onReorderLecturers,
}) => {
  const [poolSearch, setPoolSearch] = useState('');
  const [semesterFilter, setSemesterFilter] = useState<string>(currentTerm.season);
  const [yearFilter, setYearFilter] = useState<string>(String(currentTerm.year));
  const [halfFilter, setHalfFilter] = useState<string>('all');

  const [termLecturers, setTermLecturers] = useState<SurveyLecturer[]>(initialTermLecturers);
  const [sessionCountsById, setSessionCountsById] =
    useState<Record<string, number>>(initialSessionCounts);
  const [classesById, setClassesById] = useState<Record<string, string[]>>(initialClassesById);
  const [isLoadingPool, setIsLoadingPool] = useState<boolean>(false);

  const [draggedLecturer, setDraggedLecturer] = useState<SurveyLecturer | null>(null);
  const [dragOverSurveyId, setDragOverSurveyId] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 2400);
  };

  const isFilteredToCurrentTerm =
    semesterFilter === currentTerm.season &&
    yearFilter === String(currentTerm.year);

  // Sync preloaded current-term lecturers from parent hydration
  useEffect(() => {
    if (isFilteredToCurrentTerm) {
      setTermLecturers(initialTermLecturers);
      setSessionCountsById(initialSessionCounts);
      setClassesById(initialClassesById);
    }
  }, [
    isFilteredToCurrentTerm,
    initialTermLecturers,
    initialSessionCounts,
    initialClassesById,
  ]);

  // Fetch unique lecturers from sched_list whenever the user changes term/year filter
  useEffect(() => {
    if (isFilteredToCurrentTerm && initialTermLecturers.length > 0) {
      return;
    }

    let cancelled = false;
    setIsLoadingPool(true);

    void fetchTermSchedLecturers({
      semester: semesterFilter,
      year: yearFilter,
      existingSurveyLecturers: lecturers,
    })
      .then((res) => {
        if (cancelled) return;
        setTermLecturers(res.lecturers);
        setSessionCountsById(res.sessionCountsById);
        setClassesById(res.classesById);
      })
      .catch((err) => {
        if (!cancelled) {
          console.warn('Could not load term lecturers from sched_list:', err);
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoadingPool(false);
      });

    return () => {
      cancelled = true;
    };
  }, [semesterFilter, yearFilter, isFilteredToCurrentTerm, initialTermLecturers.length, lecturers]);

  // Sort GC major lecturers first, then alphabetically A->Z
  const poolList = useMemo(
    () => [...termLecturers].sort(compareSurveyLecturers),
    [termLecturers]
  );

  // Merge termLecturers with resolved DB/survey lecturers so assigned cards always show full names
  const lecturerMap = useMemo(() => {
    const map = new Map<string, SurveyLecturer>();
    for (const l of lecturers) map.set(l.id, l);
    for (const l of poolList) map.set(l.id, l);
    return map;
  }, [lecturers, poolList]);

  const filteredPool = poolList.filter((l) => {
    const raw = poolSearch.trim().toLowerCase();
    if (!raw) return true;
    const norm = normalizeNameKey(raw);
    const classes = (classesById[l.id] || []).join(' ').toLowerCase();
    return (
      l.name.toLowerCase().includes(raw) ||
      (norm && normalizeNameKey(l.name).includes(norm)) ||
      (l.email || '').toLowerCase().includes(raw) ||
      (l.localUser || '').toLowerCase().includes(raw) ||
      (l.major || '').toLowerCase().includes(raw) ||
      classes.includes(raw)
    );
  });

  const availableYears = useMemo(() => {
    const set = new Set<number>([currentTerm.year]);
    surveys.forEach((s) => {
      if (typeof s.year === 'number' && !Number.isNaN(s.year)) set.add(s.year);
    });
    return Array.from(set).sort((a, b) => b - a);
  }, [surveys, currentTerm.year]);

  const studentFeedbackSurveys = useMemo(
    () =>
      surveys.filter(
        (s) =>
          (s.type || 'student_feedback') === 'student_feedback' &&
          matchesTermFilter(
            s,
            { semester: semesterFilter, year: yearFilter, half: halfFilter },
            currentTerm
          )
      ),
    [surveys, semesterFilter, yearFilter, halfFilter, currentTerm]
  );

  const poolTermLabel = useMemo(() => {
    if (semesterFilter !== 'all' && yearFilter !== 'all') {
      return formatSemesterYearToMmmYy(semesterFilter, Number(yearFilter));
    }
    if (semesterFilter !== 'all') {
      return formatSeasonOptionMmm(semesterFilter);
    }
    if (yearFilter !== 'all') {
      return yearFilter;
    }
    return 'All Terms';
  }, [semesterFilter, yearFilter]);

  const handleMove = async (survey: Survey, idx: number, direction: -1 | 1) => {
    const nextIdx = idx + direction;
    if (nextIdx < 0 || nextIdx >= survey.lecturers.length) return;
    const copy = [...survey.lecturers];
    const [item] = copy.splice(idx, 1);
    copy.splice(nextIdx, 0, item);
    await onReorderLecturers(survey.id, copy);
  };

  return (
    <div className="space-y-4">
      {/* Header & Term Filter */}
      <SectionCard padding="sm" className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-ink-primary">
            Assign Lecturers to Class Surveys
          </h2>
          <p className="text-xs text-ink-muted mt-0.5">
            Unique instructors teaching in the selected term from{' '}
            <code className="font-mono text-ink-secondary">sched_list</code> (<span className="font-semibold text-brand-navy">GC</span> major prioritized first).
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
        </div>
      </SectionCard>

      {toastMessage && (
        <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-md)] bg-status-completed-bg border border-status-completed-border text-status-completed text-xs font-semibold">
          <CheckCircle2 className="w-3.5 h-3.5" />
          <span>{toastMessage}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT: Unique Sched. List Lecturers (GC major first, then A->Z) */}
        <SectionCard padding="none" className="lg:col-span-4 overflow-hidden lg:sticky lg:top-5">
          <div className="px-4 py-3 border-b border-border-hairline flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-ink-primary">
              <Users className="w-4 h-4 text-brand-navy" />
              <span>Instructors ({filteredPool.length})</span>
            </div>

            <div className="flex items-center gap-1.5 text-[11px] font-mono text-ink-muted">
              {isLoadingPool && <RefreshCw className="w-3 h-3 animate-spin text-brand-navy" />}
              <span className="font-semibold text-brand-navy">{poolTermLabel}</span>
            </div>
          </div>

          <div className="px-4 py-3 border-b border-border-hairline bg-surface-subtle/40">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={poolSearch}
                onChange={(e) => setPoolSearch(e.target.value)}
                placeholder="Search name, account, class..."
                className="w-full h-9 pl-8 pr-8 rounded-[var(--radius-md)] bg-surface border border-border-hairline text-xs focus:outline-none focus:border-brand-navy"
              />
              {poolSearch && (
                <button
                  type="button"
                  onClick={() => setPoolSearch('')}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-ink-muted hover:text-ink-primary"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="divide-y divide-border-hairline max-h-[58vh] overflow-y-auto">
            {isLoadingPool ? (
              <div className="p-4 space-y-2.5">
                {[0, 1, 2, 3, 4].map((idx) => (
                  <div key={idx} className="h-9 rounded bg-surface-subtle animate-pulse" />
                ))}
              </div>
            ) : filteredPool.length === 0 ? (
              <p className="text-xs text-ink-muted text-center py-8 px-4">
                No instructors found in <code className="font-mono">sched_list</code> for {poolTermLabel}.
              </p>
            ) : (
              filteredPool.map((lec) => {
                const count = studentFeedbackSurveys.filter((s) =>
                  s.lecturers.includes(lec.id)
                ).length;
                const sessions = sessionCountsById[lec.id] || 0;
                const taughtClasses = classesById[lec.id] || [];
                const gc = isGcMajor(lec.major, lec.department);
                return (
                  <div
                    key={lec.id}
                    draggable
                    onDragStart={() => setDraggedLecturer(lec)}
                    onDragEnd={() => {
                      setDraggedLecturer(null);
                      setDragOverSurveyId(null);
                    }}
                    title={
                      taughtClasses.length > 0
                        ? `Classes in ${poolTermLabel}: ${taughtClasses.join(', ')}`
                        : undefined
                    }
                    className="px-4 py-2.5 bg-surface hover:bg-surface-subtle/60 flex items-center justify-between gap-2.5 cursor-grab active:cursor-grabbing select-none transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <GripVertical className="w-3.5 h-3.5 text-ink-muted shrink-0" />
                      <div
                        className="w-7 h-7 rounded-[var(--radius-sm)] text-white text-xs font-bold flex items-center justify-center shrink-0"
                        style={{ backgroundColor: lec.avatarColor || '#002D72' }}
                      >
                        {lec.name.charAt(0)}
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-ink-primary truncate">
                          {lec.name}
                          {lec.isFallback && (
                            <span
                              className="ml-0.5 text-amber-600 font-bold"
                              title="Fallback name (not from core_people)"
                            >
                              (*)
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-ink-muted tabular-nums truncate">
                          {gc && (
                            <>
                              <span className="font-mono font-bold text-brand-navy">GC</span>
                              <span> · </span>
                            </>
                          )}
                          {lec.localUser ? <span className="font-mono">{lec.localUser}</span> : null}
                          {sessions > 0 ? `${lec.localUser ? ' · ' : ''}${sessions}s` : ''}
                          {(lec.localUser || sessions > 0) ? ' · ' : ''}
                          {count === 0
                            ? 'Unassigned'
                            : `${count} ${count === 1 ? 'survey' : 'surveys'}`}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
          {filteredPool.some((l) => l.isFallback) && (
            <div className="px-4 py-2 border-t border-border-hairline bg-surface-subtle/50 text-[10.5px] text-ink-muted">
              <span className="text-amber-600 font-bold">(*)</span> Fallback name (listed below <code className="font-mono">core_people</code> records)
            </div>
          )}
        </SectionCard>

        {/* RIGHT: Survey Cards */}
        <div className="lg:col-span-8 grid grid-cols-1 md:grid-cols-2 gap-4">
          {studentFeedbackSurveys.length === 0 ? (
            <div className="md:col-span-2">
              <EmptyState
                icon={<Users className="w-5 h-5" />}
                title="No Student Feedback surveys match"
                description="Adjust the term filters above or auto-detect classes in Overview & DB Sync."
              />
            </div>
          ) : (
            studentFeedbackSurveys.map((survey) => {
              const assignedLecturers = survey.lecturers
                .map((id) => lecturerMap.get(id))
                .filter((l): l is SurveyLecturer => Boolean(l));
              const unassignedOptions = poolList.filter(
                (l) => !survey.lecturers.includes(l.id)
              );
              const isDropActive = dragOverSurveyId === survey.id;
              const termLabel = formatSurveyTerm(survey.semester, survey.year, survey.half);

              return (
                <div
                  key={survey.id}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOverSurveyId(survey.id);
                  }}
                  onDragLeave={() => {
                    if (dragOverSurveyId === survey.id) setDragOverSurveyId(null);
                  }}
                  onDrop={async (e) => {
                    e.preventDefault();
                    setDragOverSurveyId(null);
                    if (draggedLecturer) {
                      await onAssignLecturer(survey.id, draggedLecturer);
                      showToast(`Assigned ${draggedLecturer.name} to ${survey.classId}`);
                      setDraggedLecturer(null);
                    }
                  }}
                  className={`relative rounded-[var(--radius-lg)] border shadow-(--shadow-card) flex flex-col justify-between transition-all focus-within:z-20 ${
                    isDropActive
                      ? 'border-brand-navy bg-brand-navy/5 ring-2 ring-brand-navy/20'
                      : 'border-border-hairline bg-surface'
                  }`}
                >
                  <div>
                    <div className="px-4 py-3 border-b border-border-hairline rounded-t-[var(--radius-lg)] flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-sm">
                          <span className="font-extrabold text-ink-primary">
                            {survey.classId}
                          </span>
                          <span className="text-ink-muted" aria-hidden="true">·</span>
                          <span className="font-mono text-xs font-semibold text-brand-navy">
                            {termLabel}
                          </span>
                        </div>
                        <div className="text-xs text-ink-secondary truncate mt-0.5">
                          {survey.title}
                        </div>
                      </div>

                      <StatusBadge variant={survey.isActive ? 'completed' : 'neutral'}>
                        {survey.isActive ? 'Active' : 'Paused'}
                      </StatusBadge>
                    </div>

                    {assignedLecturers.length === 0 ? (
                      <div className="p-6 text-center text-xs text-ink-muted">
                        Drag an instructor here or type below to assign
                      </div>
                    ) : (
                      <div className="divide-y divide-border-hairline">
                        {assignedLecturers.map((lec, idx) => (
                          <div
                            key={lec.id}
                            className="px-4 py-2.5 flex items-center justify-between gap-2 hover:bg-surface-subtle/40 transition-colors"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="text-[11px] font-mono font-bold text-ink-muted w-4 shrink-0 tabular-nums">
                                {idx + 1}.
                              </span>
                              <div
                                className="w-6 h-6 rounded-[var(--radius-sm)] text-white text-[11px] font-bold flex items-center justify-center shrink-0"
                                style={{ backgroundColor: lec.avatarColor || '#002D72' }}
                              >
                                {lec.name.charAt(0)}
                              </div>
                              <span className="text-xs font-semibold text-ink-primary truncate">
                                {lec.name}
                                {lec.isFallback && (
                                  <span
                                    className="ml-0.5 text-amber-600 font-bold"
                                    title="Fallback name (not from core_people)"
                                  >
                                    (*)
                                  </span>
                                )}
                              </span>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => void handleMove(survey, idx, -1)}
                                className="p-1 rounded text-ink-muted hover:text-ink-primary disabled:opacity-25"
                                title="Move up"
                              >
                                <ArrowUp className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === assignedLecturers.length - 1}
                                onClick={() => void handleMove(survey, idx, 1)}
                                className="p-1 rounded text-ink-muted hover:text-ink-primary disabled:opacity-25"
                                title="Move down"
                              >
                                <ArrowDown className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void onRemoveLecturer(survey.id, lec.id)}
                                className="p-1 rounded text-ink-muted hover:text-status-failed"
                                title={`Remove ${lec.name}`}
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {unassignedOptions.length > 0 && (
                    <div className="px-4 py-2.5 border-t border-border-hairline rounded-b-[var(--radius-lg)] bg-surface-subtle/40 flex items-center gap-2">
                      <Plus className="w-3.5 h-3.5 text-ink-muted shrink-0" />
                      <QuickAssignCombobox
                        options={unassignedOptions}
                        onAssign={async (selected) => {
                          await onAssignLecturer(survey.id, selected);
                          showToast(`Assigned ${selected.name} to ${survey.classId}`);
                        }}
                      />
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
