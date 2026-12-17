import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AcademicTermConfig,
  Survey,
  SurveyLecturer,
  SurveyQuestion,
  SurveySubmission,
} from '../../types/gcedSurvey';
import {
  fetchTermSchedLecturers,
  isGcMajor,
  normalizeLocalUser,
  normalizeNameKey,
} from '../../utils/gcedSurvey/dbSync';
import {
  createDefaultClassroomObservationQuestions,
  LECTURER_CRITERIA,
  PROGRAM_INFO,
} from '../../utils/gcedSurvey/questionTemplates';
import {
  formatSeasonOptionMmm,
  formatSemesterYearToMmmYy,
  formatSurveyTerm,
  HALF_OPTIONS,
  matchesTermFilter,
  SEASON_OPTIONS,
} from '../../utils/gcedSurvey/termFormat';
import { Button, EmptyState, SectionCard } from '../ui';
import {
  FileDown,
  Users,
  ClipboardCheck,
  MessageSquareQuote,
  BarChart3,
  AlertCircle,
  Search,
  X,
  ChevronDown,
  Check,
} from 'lucide-react';

interface SurveyLecturerReportTabProps {
  lecturersPool: SurveyLecturer[];
  surveys: Survey[];
  submissions: SurveySubmission[];
  currentTerm: AcademicTermConfig;
  initialTermSchedLecturers?: SurveyLecturer[];
}

const KNOWN_QUESTION_META: Record<string, { label: string; category: string }> = {
  respectsStudents: { label: LECTURER_CRITERIA[0].text, category: LECTURER_CRITERIA[0].short },
  engagingActivities: { label: LECTURER_CRITERIA[1].text, category: LECTURER_CRITERIA[1].short },
  timelyFeedback: { label: LECTURER_CRITERIA[2].text, category: LECTURER_CRITERIA[2].short },
  effectiveStrategy: { label: LECTURER_CRITERIA[3].text, category: LECTURER_CRITERIA[3].short },
  enthusiastic: { label: LECTURER_CRITERIA[4].text, category: LECTURER_CRITERIA[4].short },
  vovEthicalStandards: {
    label: "Teachers demonstrate high ethical standards - Regarding the teacher's professionalism & punctuality",
    category: 'Professionalism & Ethics',
  },
  vovTeachingSkills: {
    label: 'Teaching skills of teacher - teachers use a variety of appropriate methods and materials',
    category: 'Teaching Skills',
  },
  vovInstructionSupport: {
    label: 'Instruction and support from the teacher - guidance & answering questions',
    category: 'Instruction & Support',
  },
  vovClassroomCulture: {
    label: 'Classroom culture - positive learning environment & diversity',
    category: 'Classroom Culture',
  },
};

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

function extractNameWithoutEmail(raw: string): string {
  return raw.replace(/\([^)]*\)/g, '').trim();
}

function extractEmailFromParentheses(raw: string): string | null {
  const match = raw.match(/\(([^)]+@[^)]+)\)/);
  return match ? match[1].trim().toLowerCase() : null;
}

function matchesObservedTeacher(lecturer: SurveyLecturer, observedTeacher: string): boolean {
  const obsRaw = observedTeacher.trim();
  if (!obsRaw) return false;
  const obsEmail = extractEmailFromParentheses(obsRaw);
  if (obsEmail && lecturer.email && obsEmail === lecturer.email.trim().toLowerCase()) {
    return true;
  }
  const normLecName = normalizeText(lecturer.name);
  const normObsName = normalizeText(extractNameWithoutEmail(obsRaw));
  if (!normLecName || !normObsName) return false;
  if (normLecName === normObsName) return true;
  return normObsName.includes(normLecName) || normLecName.includes(normObsName);
}

function formatScore(val: number | null): string {
  return val === null ? '—' : val.toFixed(2);
}

function formatDateShort(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

interface CriterionAggregate {
  id: string;
  label: string;
  category: string;
  sum: number;
  count: number;
  avg: number;
}

interface ClassBreakdownRow {
  classId: string;
  surveyTitle: string;
  templateLabel: string;
  responses: number;
  sum: number;
  count: number;
  avg: number | null;
}

interface ObservationSessionRow {
  confirmationCode: string;
  submittedAt: string;
  className: string;
  surveyTitle: string;
  avg: number | null;
  notes: string;
}

interface QualitativeNote {
  source: 'Student' | 'Observation';
  classId: string;
  submittedAt: string;
  text: string;
}

interface LecturerReportStats {
  lecturer: SurveyLecturer;
  studentResponseCount: number;
  studentAvg: number | null;
  observationCount: number;
  observationAvg: number | null;
  combinedAvg: number | null;
  classesTaught: string[];
  classBreakdown: ClassBreakdownRow[];
  studentCriteria: CriterionAggregate[];
  observationDomains: { domain: string; avg: number; count: number }[];
  observationCriteria: CriterionAggregate[];
  observationSessions: ObservationSessionRow[];
  qualitativeNotes: QualitativeNote[];
}

function computeLecturerReport(
  lecturer: SurveyLecturer,
  submissions: SurveySubmission[],
  surveysById: Map<string, Survey>,
  classFilter: string
): LecturerReportStats {
  const defaultObsQuestions = createDefaultClassroomObservationQuestions();
  const obsQuestionLookup = new Map<string, SurveyQuestion>(
    defaultObsQuestions.map((q) => [q.id, q])
  );

  let studentResponseCount = 0;
  let studentScoreSum = 0;
  let studentScoreCount = 0;
  let observationCount = 0;
  let observationScoreSum = 0;
  let observationScoreCount = 0;

  const classMap = new Map<string, ClassBreakdownRow>();
  const studentCritMap = new Map<string, CriterionAggregate>();
  const obsCritMap = new Map<string, CriterionAggregate>();
  const obsDomainMap = new Map<string, { sum: number; count: number }>();
  const observationSessions: ObservationSessionRow[] = [];
  const qualitativeNotes: QualitativeNote[] = [];
  const classesSet = new Set<string>();
  const normLecturerName = normalizeText(lecturer.name);

  for (const sub of submissions) {
    const survey = sub.surveyId ? surveysById.get(sub.surveyId) : undefined;
    const isObs = (sub.surveyType || 'student_feedback') === 'classroom_observation';

    if (isObs) {
      const obsMeta = sub.observationMetadata;
      const teacherName = obsMeta?.teacherName || String(sub.moduleAnswers?.teacherName || '');
      if (!matchesObservedTeacher(lecturer, teacherName)) continue;

      const observedClass = obsMeta?.className || String(sub.moduleAnswers?.className || sub.classId);
      if (classFilter !== 'all' && observedClass !== classFilter && sub.classId !== classFilter) {
        continue;
      }

      observationCount++;
      classesSet.add(observedClass);

      const surveyQuestions = survey?.moduleQuestions || defaultObsQuestions;
      const qMap = new Map<string, SurveyQuestion>(obsQuestionLookup);
      surveyQuestions.forEach((q) => qMap.set(q.id, q));

      const rawAnswers: Record<string, number | string | null | undefined> = {
        ...(sub.moduleFeedback || {}),
        ...(sub.moduleAnswers || {}),
      };

      let sessionSum = 0;
      let sessionCount = 0;

      for (const [key, val] of Object.entries(rawAnswers)) {
        if (
          key === 'teacherName' ||
          key === 'className' ||
          key === 'improvementSuggestions' ||
          key === 'preferredActivities'
        ) {
          continue;
        }
        if (typeof val === 'number' && Number.isFinite(val) && val >= 1 && val <= 7) {
          const qDef = qMap.get(key);
          if (qDef && qDef.type !== 'likert') continue;

          const label = qDef?.label || key;
          const category = qDef?.category || 'General Observation';
          sessionSum += val;
          sessionCount++;
          observationScoreSum += val;
          observationScoreCount++;

          const existingCrit = obsCritMap.get(key) || {
            id: key,
            label,
            category,
            sum: 0,
            count: 0,
            avg: 0,
          };
          existingCrit.sum += val;
          existingCrit.count += 1;
          existingCrit.avg = existingCrit.sum / existingCrit.count;
          obsCritMap.set(key, existingCrit);

          const dom = obsDomainMap.get(category) || { sum: 0, count: 0 };
          dom.sum += val;
          dom.count += 1;
          obsDomainMap.set(category, dom);
        }
      }

      const notes =
        obsMeta?.notes?.trim() ||
        String(rawAnswers.obsNotes || rawAnswers.improvementSuggestions || '').trim();
      if (notes) {
        qualitativeNotes.push({
          source: 'Observation',
          classId: observedClass,
          submittedAt: sub.submittedAt,
          text: notes,
        });
      }

      observationSessions.push({
        confirmationCode: sub.confirmationCode,
        submittedAt: sub.submittedAt,
        className: observedClass,
        surveyTitle: sub.surveyTitle || survey?.title || 'Classroom Observation',
        avg: sessionCount > 0 ? sessionSum / sessionCount : null,
        notes,
      });
      continue;
    }

    if (classFilter !== 'all' && sub.classId !== classFilter) continue;

    let rawRecord: Record<string, number | string | null | undefined> | undefined =
      sub.lecturerAnswers?.[lecturer.id];

    if (!rawRecord && sub.lecturerFeedback) {
      if (sub.lecturerFeedback[lecturer.name]) {
        rawRecord = sub.lecturerFeedback[lecturer.name];
      } else {
        const matchedEntry = Object.entries(sub.lecturerFeedback).find(
          ([k]) => normalizeText(k) === normLecturerName
        );
        if (matchedEntry) rawRecord = matchedEntry[1];
      }
    }

    if (!rawRecord) continue;

    studentResponseCount++;
    classesSet.add(sub.classId);

    const lecturerQuestions = survey?.lecturerQuestions || [];
    const qLookup = new Map<string, SurveyQuestion>(lecturerQuestions.map((q) => [q.id, q]));

    const classKey = `${sub.classId}::${sub.surveyTitle || survey?.title || sub.classId}`;
    const classRow = classMap.get(classKey) || {
      classId: sub.classId,
      surveyTitle: sub.surveyTitle || survey?.title || sub.classId,
      templateLabel: sub.surveyTemplate === 'vovinam' ? 'Vovinam Program' : 'GCED Standard',
      responses: 0,
      sum: 0,
      count: 0,
      avg: null,
    };
    classRow.responses += 1;

    for (const [key, val] of Object.entries(rawRecord)) {
      if (typeof val === 'number' && Number.isFinite(val) && val >= 1 && val <= 7) {
        const qDef = qLookup.get(key);
        const fallbackMeta = KNOWN_QUESTION_META[key];
        const label = qDef?.label || fallbackMeta?.label || key;
        const category = qDef?.category || fallbackMeta?.category || 'Teaching Criteria';

        studentScoreSum += val;
        studentScoreCount++;
        classRow.sum += val;
        classRow.count += 1;

        const existingCrit = studentCritMap.get(key) || {
          id: key,
          label,
          category,
          sum: 0,
          count: 0,
          avg: 0,
        };
        existingCrit.sum += val;
        existingCrit.count += 1;
        existingCrit.avg = existingCrit.sum / existingCrit.count;
        studentCritMap.set(key, existingCrit);
      } else if (typeof val === 'string' && val.trim()) {
        qualitativeNotes.push({
          source: 'Student',
          classId: sub.classId,
          submittedAt: sub.submittedAt,
          text: val.trim(),
        });
      }
    }

    classRow.avg = classRow.count > 0 ? classRow.sum / classRow.count : null;
    classMap.set(classKey, classRow);
  }

  const studentAvg = studentScoreCount > 0 ? studentScoreSum / studentScoreCount : null;
  const observationAvg =
    observationScoreCount > 0 ? observationScoreSum / observationScoreCount : null;
  const totalCombinedCount = studentScoreCount + observationScoreCount;
  const combinedAvg =
    totalCombinedCount > 0 ? (studentScoreSum + observationScoreSum) / totalCombinedCount : null;

  const observationDomains = Array.from(obsDomainMap.entries()).map(([domain, data]) => ({
    domain,
    avg: data.sum / data.count,
    count: data.count,
  }));

  qualitativeNotes.sort(
    (a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime()
  );
  observationSessions.sort(
    (a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime()
  );

  return {
    lecturer,
    studentResponseCount,
    studentAvg,
    observationCount,
    observationAvg,
    combinedAvg,
    classesTaught: Array.from(classesSet).sort(),
    classBreakdown: Array.from(classMap.values()).sort((a, b) =>
      a.classId.localeCompare(b.classId)
    ),
    studentCriteria: Array.from(studentCritMap.values()),
    observationDomains,
    observationCriteria: Array.from(obsCritMap.values()),
    observationSessions,
    qualitativeNotes,
  };
}

interface LecturerPickerOption {
  report: LecturerReportStats;
  isGc: boolean;
  inTermSched: boolean;
}

interface LecturerSearchComboboxProps {
  options: LecturerPickerOption[];
  selectedId: string;
  onSelect: (lecturerId: string) => void;
  isLoadingTermSched?: boolean;
}

const LecturerSearchCombobox: React.FC<LecturerSearchComboboxProps> = ({
  options,
  selectedId,
  onSelect,
  isLoadingTermSched = false,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.report.lecturer.id === selectedId) || options[0],
    [options, selectedId]
  );

  const selectedDisplayLabel = selectedOption
    ? `${selectedOption.report.lecturer.name} (${
        selectedOption.report.studentResponseCount + selectedOption.report.observationCount
      } records)`
    : 'Select lecturer...';

  const filtered = useMemo(() => {
    const raw = query.trim().toLowerCase();
    if (!raw) return options;
    const normQuery = normalizeText(raw);
    const normKeyQuery = normalizeNameKey(raw);
    return options.filter(({ report, isGc, inTermSched }) => {
      const lec = report.lecturer;
      const haystacks = [
        lec.name,
        lec.localUser || '',
        lec.email || '',
        lec.major || '',
        lec.department || '',
        report.classesTaught.join(' '),
        isGc ? 'gc' : '',
        inTermSched ? 'sched' : '',
      ];
      return haystacks.some((item) => {
        const lower = item.toLowerCase();
        if (lower.includes(raw)) return true;
        if (normQuery && normalizeText(item).includes(normQuery)) return true;
        if (normKeyQuery && normalizeNameKey(item).includes(normKeyQuery)) return true;
        return false;
      });
    });
  }, [options, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, options.length]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
        setQuery('');
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const pickOption = (lecturerId: string) => {
    onSelect(lecturerId);
    setIsOpen(false);
    setQuery('');
  };

  return (
    <div ref={containerRef} className="relative min-w-[260px] sm:w-80">
      <div className="relative flex items-center">
        <Search
          className="w-3.5 h-3.5 text-ink-muted absolute left-3 pointer-events-none"
          aria-hidden="true"
        />
        <input
          type="text"
          value={isOpen ? query : selectedDisplayLabel}
          onFocus={() => {
            setIsOpen(true);
            setQuery('');
          }}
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
              pickOption(filtered[activeIndex].report.lecturer.id);
            } else if (e.key === 'Escape') {
              setIsOpen(false);
              setQuery('');
            }
          }}
          placeholder={`Search lecturer... (${selectedDisplayLabel})`}
          aria-label="Search and select lecturer"
          aria-expanded={isOpen}
          className="w-full h-9 pl-8 pr-13 rounded-[var(--radius-md)] border border-border-hairline bg-surface-subtle text-xs font-semibold text-ink-primary placeholder:font-normal placeholder:text-ink-muted focus:outline-none focus:bg-surface focus:border-brand-navy transition-colors"
        />

        {isOpen && query && (
          <button
            type="button"
            tabIndex={-1}
            onClick={() => {
              setQuery('');
              setIsOpen(true);
            }}
            aria-label="Clear lecturer search"
            className="absolute right-6 p-1 text-ink-muted hover:text-ink-primary cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}

        <button
          type="button"
          tabIndex={-1}
          onClick={() => {
            if (isOpen) {
              setIsOpen(false);
              setQuery('');
            } else {
              setIsOpen(true);
              setQuery('');
            }
          }}
          aria-label="Toggle lecturer dropdown"
          className="absolute right-1.5 p-1 text-ink-muted hover:text-ink-primary cursor-pointer"
        >
          <ChevronDown
            className={`w-3.5 h-3.5 transition-transform duration-150 ${isOpen ? 'rotate-180' : ''}`}
          />
        </button>
      </div>

      {isOpen && (
        <div className="absolute left-0 right-0 top-full mt-1 z-30 max-h-72 overflow-y-auto rounded-[var(--radius-md)] border border-border-hairline bg-surface shadow-lg divide-y divide-border-hairline">
          {isLoadingTermSched && (
            <div className="px-3 py-1.5 text-[11px] text-ink-muted bg-surface-subtle/70">
              Syncing term Sched. list priority…
            </div>
          )}

          {filtered.length === 0 ? (
            <div className="px-3 py-3 text-xs text-ink-muted text-center">
              No lecturers match &ldquo;{query}&rdquo;
            </div>
          ) : (
            filtered.map((opt, idx) => {
              const { report, isGc, inTermSched } = opt;
              const lec = report.lecturer;
              const totalRecords = report.studentResponseCount + report.observationCount;
              const isSelected = lec.id === selectedId;
              const isHighlighted = idx === activeIndex;
              const metaParts = [
                isGc ? 'Major GC' : lec.major || lec.department || '',
                inTermSched ? 'Sched. list' : '',
                lec.localUser || '',
              ].filter(Boolean);

              return (
                <button
                  key={lec.id}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    pickOption(lec.id);
                  }}
                  onMouseEnter={() => setActiveIndex(idx)}
                  className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2.5 transition-colors cursor-pointer ${
                    isHighlighted
                      ? 'bg-brand-navy/8 text-brand-navy'
                      : isSelected
                      ? 'bg-surface-subtle/80 text-ink-primary'
                      : 'text-ink-primary hover:bg-surface-subtle'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      {isSelected && (
                        <Check className="w-3.5 h-3.5 text-brand-red shrink-0" aria-hidden="true" />
                      )}
                      <span className={`truncate ${isSelected ? 'font-bold' : 'font-semibold'}`}>
                        {lec.name}
                      </span>
                    </div>
                    {metaParts.length > 0 && (
                      <div className="text-[11px] text-ink-muted truncate mt-0.5">
                        {metaParts.join(' · ')}
                      </div>
                    )}
                  </div>

                  <span className="font-mono tabular-nums text-[11px] text-ink-secondary shrink-0">
                    {totalRecords} {totalRecords === 1 ? 'rec' : 'recs'}
                  </span>
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};

export const SurveyLecturerReportTab: React.FC<SurveyLecturerReportTabProps> = ({
  lecturersPool,
  surveys,
  submissions,
  currentTerm,
  initialTermSchedLecturers = [],
}) => {
  const [viewMode, setViewMode] = useState<'individual' | 'overview'>('individual');
  const [selectedLecturerId, setSelectedLecturerId] = useState<string>('');
  const [classFilter, setClassFilter] = useState<string>('all');
  const [semesterFilter, setSemesterFilter] = useState<string>(currentTerm.season || 'Fall');
  const [yearFilter, setYearFilter] = useState<string>(String(currentTerm.year || 2026));
  const [halfFilter, setHalfFilter] = useState<string>('all');
  const [termSchedLecturers, setTermSchedLecturers] = useState<SurveyLecturer[]>(
    initialTermSchedLecturers
  );
  const [isLoadingTermSched, setIsLoadingTermSched] = useState<boolean>(false);

  const isFilteredToCurrentTerm =
    semesterFilter === currentTerm.season && yearFilter === String(currentTerm.year);

  useEffect(() => {
    if (isFilteredToCurrentTerm && initialTermSchedLecturers.length > 0) {
      setTermSchedLecturers(initialTermSchedLecturers);
      setIsLoadingTermSched(false);
      return;
    }

    let cancelled = false;
    setIsLoadingTermSched(true);

    void fetchTermSchedLecturers({
      semester: semesterFilter,
      year: yearFilter,
      existingSurveyLecturers: lecturersPool,
    })
      .then((res) => {
        if (!cancelled) {
          setTermSchedLecturers(res.lecturers);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          console.warn('Could not load term sched_list lecturers for report:', err);
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoadingTermSched(false);
      });

    return () => {
      cancelled = true;
    };
  }, [semesterFilter, yearFilter, isFilteredToCurrentTerm, initialTermSchedLecturers, lecturersPool]);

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

  const termFilteredSubmissions = useMemo(
    () =>
      submissions.filter((sub) => {
        const linkedSurvey = sub.surveyId ? surveysById.get(sub.surveyId) : undefined;
        const termEntity = {
          semester: sub.semester || linkedSurvey?.semester || currentTerm.season,
          year: typeof sub.year === 'number' ? sub.year : linkedSurvey?.year ?? currentTerm.year,
          half: sub.half !== undefined ? sub.half : linkedSurvey?.half ?? currentTerm.half,
        };
        return matchesTermFilter(
          termEntity,
          { semester: semesterFilter, year: yearFilter, half: halfFilter },
          currentTerm
        );
      }),
    [submissions, surveysById, semesterFilter, yearFilter, halfFilter, currentTerm]
  );

  const schedLookupSets = useMemo(() => {
    const ids = new Set<string>();
    const handles = new Set<string>();
    const emails = new Set<string>();
    const names = new Set<string>();
    for (const lec of termSchedLecturers) {
      ids.add(lec.id);
      const h = normalizeLocalUser(lec.localUser);
      if (h) handles.add(h);
      if (lec.email) emails.add(lec.email.trim().toLowerCase());
      const n = normalizeNameKey(lec.name);
      if (n) names.add(n);
    }
    return { ids, handles, emails, names };
  }, [termSchedLecturers]);

  const isInTermSchedList = (lec: SurveyLecturer): boolean => {
    if (schedLookupSets.ids.has(lec.id)) return true;
    const h = normalizeLocalUser(lec.localUser);
    if (h && schedLookupSets.handles.has(h)) return true;
    if (lec.email && schedLookupSets.emails.has(lec.email.trim().toLowerCase())) return true;
    const n = normalizeNameKey(lec.name);
    if (n && schedLookupSets.names.has(n)) return true;
    return false;
  };

  const allLecturers = useMemo(() => {
    const byId = new Map<string, SurveyLecturer>();
    for (const lec of lecturersPool) {
      byId.set(lec.id, lec);
    }
    for (const lec of termSchedLecturers) {
      const existing = byId.get(lec.id);
      if (existing) {
        byId.set(lec.id, {
          ...existing,
          major: existing.major || lec.major,
          localUser: existing.localUser || lec.localUser,
          email: existing.email || lec.email,
        });
      } else {
        byId.set(lec.id, lec);
      }
    }

    const list: SurveyLecturer[] = Array.from(byId.values());
    for (const sub of termFilteredSubmissions) {
      if ((sub.surveyType || 'student_feedback') !== 'classroom_observation') continue;
      const rawTeacher =
        sub.observationMetadata?.teacherName || String(sub.moduleAnswers?.teacherName || '');
      if (!rawTeacher.trim()) continue;
      if (!list.some((l) => matchesObservedTeacher(l, rawTeacher))) {
        list.push({
          id: `obs-only-${normalizeText(rawTeacher)}`,
          name: extractNameWithoutEmail(rawTeacher) || rawTeacher.trim(),
          email: extractEmailFromParentheses(rawTeacher) || undefined,
          department: 'Observed Instructor',
          avatarColor: '#002D72',
        });
      }
    }

    const getPriorityTier = (lec: SurveyLecturer): number => {
      const gc = isGcMajor(lec.major, lec.department);
      const inSched = isInTermSchedList(lec);
      if (gc && inSched) return 0;
      if (gc) return 1;
      if (inSched) return 2;
      return 3;
    };

    return list.sort((a, b) => {
      const tierDiff = getPriorityTier(a) - getPriorityTier(b);
      if (tierDiff !== 0) return tierDiff;
      return a.name.localeCompare(b.name, 'vi');
    });
  }, [lecturersPool, termSchedLecturers, termFilteredSubmissions, schedLookupSets]);

  const allReports = useMemo(
    () =>
      allLecturers.map((lec) =>
        computeLecturerReport(lec, termFilteredSubmissions, surveysById, classFilter)
      ),
    [allLecturers, termFilteredSubmissions, surveysById, classFilter]
  );

  const lecturerPickerOptions: LecturerPickerOption[] = useMemo(
    () =>
      allReports.map((report) => ({
        report,
        isGc: isGcMajor(report.lecturer.major, report.lecturer.department),
        inTermSched: isInTermSchedList(report.lecturer),
      })),
    [allReports, schedLookupSets]
  );

  const activeLecturerId = useMemo(() => {
    if (selectedLecturerId && allLecturers.some((l) => l.id === selectedLecturerId)) {
      return selectedLecturerId;
    }
    return allLecturers[0]?.id || '';
  }, [selectedLecturerId, allLecturers]);

  const activeReport = useMemo(
    () => allReports.find((r) => r.lecturer.id === activeLecturerId) || allReports[0],
    [allReports, activeLecturerId]
  );

  const availableClasses = useMemo(() => {
    const set = new Set<string>();
    surveys.forEach((s) => {
      if (
        s.classId &&
        matchesTermFilter(
          s,
          { semester: semesterFilter, year: yearFilter, half: halfFilter },
          currentTerm
        )
      ) {
        set.add(s.classId);
      }
    });
    termFilteredSubmissions.forEach((sub) => {
      if (sub.classId) set.add(sub.classId);
      if (sub.observationMetadata?.className) set.add(sub.observationMetadata.className);
    });
    return Array.from(set).sort();
  }, [surveys, termFilteredSubmissions, semesterFilter, yearFilter, halfFilter, currentTerm]);

  const isAllTermsSelected =
    semesterFilter === 'all' && yearFilter === 'all' && halfFilter === 'all';

  const termLabel = useMemo(() => {
    if (isAllTermsSelected) return 'All Academic Terms';
    if (semesterFilter !== 'all' && yearFilter !== 'all') {
      return formatSurveyTerm(
        semesterFilter,
        Number(yearFilter),
        halfFilter === 'all' || halfFilter === '__none__' ? '' : halfFilter
      );
    }
    const parts = [
      semesterFilter === 'all' ? 'All Terms' : formatSeasonOptionMmm(semesterFilter),
      yearFilter === 'all' ? 'All Years' : yearFilter,
      halfFilter === 'all' ? 'All Halves' : halfFilter === '__none__' ? '' : halfFilter,
    ].filter(Boolean);
    return parts.join(' ');
  }, [isAllTermsSelected, semesterFilter, yearFilter, halfFilter]);

  const generatedDate = new Date().toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  const handleExportPdf = () => {
    const previousTitle = document.title;
    const safeName =
      viewMode === 'overview'
        ? 'All-Lecturers-Summary'
        : (activeReport?.lecturer.name || 'Lecturer').replace(/[^a-zA-Z0-9_-]+/g, '-');
    document.title = `GCED-Lecturer-Report-${safeName}-${new Date().toISOString().slice(0, 10)}`;
    window.print();
    setTimeout(() => {
      document.title = previousTitle;
    }, 300);
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <SectionCard padding="sm" className="space-y-3 no-print print:hidden">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center gap-1 p-1 bg-surface-subtle border border-border-hairline rounded-[var(--radius-md)]">
              <button
                type="button"
                onClick={() => setViewMode('individual')}
                className={`px-3 py-1 rounded-[var(--radius-sm)] text-xs font-bold transition-colors whitespace-nowrap ${
                  viewMode === 'individual'
                    ? 'bg-surface text-ink-primary shadow-(--shadow-card)'
                    : 'text-ink-secondary hover:text-ink-primary'
                }`}
              >
                Lecturer Dossier
              </button>
              <button
                type="button"
                onClick={() => setViewMode('overview')}
                className={`px-3 py-1 rounded-[var(--radius-sm)] text-xs font-bold transition-colors whitespace-nowrap ${
                  viewMode === 'overview'
                    ? 'bg-surface text-ink-primary shadow-(--shadow-card)'
                    : 'text-ink-secondary hover:text-ink-primary'
                }`}
              >
                All Lecturers Summary
              </button>
            </div>

            {viewMode === 'individual' && allReports.length > 0 && (
              <LecturerSearchCombobox
                options={lecturerPickerOptions}
                selectedId={activeLecturerId}
                onSelect={setSelectedLecturerId}
                isLoadingTermSched={isLoadingTermSched}
              />
            )}

            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="h-9 px-3 rounded-[var(--radius-md)] border border-border-hairline bg-surface-subtle text-xs font-semibold text-ink-primary"
            >
              <option value="all">All Classes</option>
              {availableClasses.map((cid) => (
                <option key={cid} value={cid}>
                  {cid}
                </option>
              ))}
            </select>
          </div>

          <Button
            variant="primary"
            size="md"
            onClick={handleExportPdf}
            disabled={allReports.length === 0}
          >
            <FileDown className="w-4 h-4" />
            <span>Export PDF</span>
          </Button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2.5 border-t border-border-hairline">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={semesterFilter}
              onChange={(e) => setSemesterFilter(e.target.value)}
              className="h-9 px-2.5 rounded-[var(--radius-md)] border border-border-hairline bg-surface-subtle text-xs font-semibold font-mono text-ink-primary"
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
              className="h-9 px-2.5 rounded-[var(--radius-md)] border border-border-hairline bg-surface-subtle text-xs font-semibold font-mono tabular-nums text-ink-primary"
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
              className="h-9 px-2.5 rounded-[var(--radius-md)] border border-border-hairline bg-surface-subtle text-xs font-semibold text-ink-primary"
            >
              <option value="all">All Halves</option>
              {HALF_OPTIONS.map((h) => (
                <option key={h || '__none__'} value={h || '__none__'}>
                  {h || 'No Half'}
                </option>
              ))}
            </select>

            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                if (isAllTermsSelected) {
                  setSemesterFilter(currentTerm.season);
                  setYearFilter(String(currentTerm.year));
                  setHalfFilter('all');
                } else {
                  setSemesterFilter('all');
                  setYearFilter('all');
                  setHalfFilter('all');
                }
              }}
            >
              {isAllTermsSelected
                ? `Use ${formatSemesterYearToMmmYy(currentTerm.season, currentTerm.year)}`
                : 'Show All Terms'}
            </Button>
          </div>

          <span className="text-xs text-ink-muted font-mono tabular-nums">
            {termFilteredSubmissions.length}{' '}
            {termFilteredSubmissions.length === 1 ? 'submission' : 'submissions'} matched
          </span>
        </div>
      </SectionCard>

      {/* Report Document */}
      {allReports.length === 0 ? (
        <EmptyState
          icon={<AlertCircle className="w-5 h-5" />}
          title="No Lecturers Found"
          description="Sync classes from the database in Overview & DB Sync or record observation feedback."
        />
      ) : (
        <SectionCard
          padding="lg"
          className="sm:p-8 space-y-7 print:border-0 print:rounded-none print:p-0 print:shadow-none"
        >
          <header className="pb-5 border-b border-border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <img
                src="/logo-sut.png"
                alt="Swinburne Vietnam"
                className="h-11 w-auto object-contain"
              />
              <div>
                <p className="text-xs font-bold text-brand-navy">
                  Global Citizenship Education Program
                </p>
                <p className="text-xs text-ink-muted mt-0.5">
                  {PROGRAM_INFO.institution} · {PROGRAM_INFO.campus}
                </p>
              </div>
            </div>

            <div className="sm:text-right">
              <h2 className="text-lg font-extrabold text-ink-primary tracking-tight">
                {viewMode === 'overview'
                  ? 'Faculty Evaluation Summary Report'
                  : 'Lecturer Teaching & Observation Report'}
              </h2>
              <div className="mt-1 flex flex-wrap sm:justify-end items-center gap-2 text-xs text-ink-muted tabular-nums">
                {termLabel && (
                  <>
                    <span className="font-mono font-bold text-brand-navy">{termLabel}</span>
                    <span aria-hidden="true">·</span>
                  </>
                )}
                <span>Scope: {classFilter === 'all' ? 'All Classes' : classFilter}</span>
                <span aria-hidden="true">·</span>
                <span>Generated {generatedDate}</span>
              </div>
            </div>
          </header>

          {viewMode === 'overview' ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-border-hairline text-[11px] font-bold text-ink-muted uppercase tracking-wider">
                    <th className="py-2.5 pr-4">Lecturer</th>
                    <th className="py-2.5 px-3">Classes</th>
                    <th className="py-2.5 px-3 text-right">Student Feedback</th>
                    <th className="py-2.5 px-3 text-right">Observation</th>
                    <th className="py-2.5 px-3 text-right">Combined Mean</th>
                    <th className="py-2.5 pl-3 text-right no-print print:hidden">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-hairline text-xs">
                  {allReports.map((rep) => (
                    <tr key={rep.lecturer.id} className="hover:bg-surface-subtle/60">
                      <td className="py-3 pr-4">
                        <div className="font-bold text-ink-primary">{rep.lecturer.name}</div>
                        <div className="text-[11px] text-ink-muted">
                          {rep.lecturer.department || 'Global Citizenship Education'}
                          {rep.lecturer.email ? ` · ${rep.lecturer.email}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-ink-secondary">
                        {rep.classesTaught.length > 0 ? rep.classesTaught.join(', ') : '—'}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        <span className="font-bold text-ink-primary">
                          {formatScore(rep.studentAvg)}
                        </span>
                        <span className="text-ink-muted"> / 5.00 ({rep.studentResponseCount})</span>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        <span className="font-bold text-brand-navy">
                          {formatScore(rep.observationAvg)}
                        </span>
                        <span className="text-ink-muted"> / 5.00 ({rep.observationCount})</span>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        <span className="font-extrabold text-status-completed">
                          {formatScore(rep.combinedAvg)}
                        </span>
                        <span className="text-ink-muted"> / 5.00</span>
                      </td>
                      <td className="py-3 pl-3 text-right no-print print:hidden">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setSelectedLecturerId(rep.lecturer.id);
                            setViewMode('individual');
                          }}
                        >
                          View Dossier
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : activeReport ? (
            <div className="space-y-6">
              <div>
                <h3 className="text-xl font-extrabold text-ink-primary tracking-tight">
                  {activeReport.lecturer.name}
                </h3>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-secondary">
                  <span>
                    {activeReport.lecturer.department || 'Global Citizenship Education'}
                  </span>
                  {activeReport.lecturer.email && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{activeReport.lecturer.email}</span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span>
                    Classes:{' '}
                    {activeReport.classesTaught.length > 0
                      ? activeReport.classesTaught.join(', ')
                      : 'No recorded classes'}
                  </span>
                </div>
              </div>

              <section className="grid grid-cols-2 lg:grid-cols-4 border border-border-hairline rounded-[var(--radius-md)] divide-y lg:divide-y-0 lg:divide-x divide-border-hairline">
                <div className="p-4">
                  <div className="text-[11px] font-semibold text-ink-muted">
                    Combined Teaching Score
                  </div>
                  <div className="mt-1 text-2xl font-extrabold text-ink-primary font-mono tabular-nums">
                    {formatScore(activeReport.combinedAvg)}
                    <span className="text-xs font-normal text-ink-muted"> / 5.00</span>
                  </div>
                </div>
                <div className="p-4">
                  <div className="text-[11px] font-semibold text-ink-muted">
                    Student Feedback Avg
                  </div>
                  <div className="mt-1 text-2xl font-extrabold text-brand-navy font-mono tabular-nums">
                    {formatScore(activeReport.studentAvg)}
                    <span className="text-xs font-normal text-ink-muted"> / 5.00</span>
                  </div>
                  <div className="text-[11px] text-ink-muted tabular-nums">
                    {activeReport.studentResponseCount} evaluations
                  </div>
                </div>
                <div className="p-4">
                  <div className="text-[11px] font-semibold text-ink-muted">
                    Classroom Observation Avg
                  </div>
                  <div className="mt-1 text-2xl font-extrabold text-status-completed font-mono tabular-nums">
                    {formatScore(activeReport.observationAvg)}
                    <span className="text-xs font-normal text-ink-muted"> / 5.00</span>
                  </div>
                  <div className="text-[11px] text-ink-muted tabular-nums">
                    {activeReport.observationCount} sessions
                  </div>
                </div>
                <div className="p-4">
                  <div className="text-[11px] font-semibold text-ink-muted">
                    Classes &amp; Comments
                  </div>
                  <div className="mt-1 text-2xl font-extrabold text-ink-primary font-mono tabular-nums">
                    {activeReport.classesTaught.length}
                  </div>
                  <div className="text-[11px] text-ink-muted tabular-nums">
                    {activeReport.qualitativeNotes.length} written remarks
                  </div>
                </div>
              </section>

              {/* Section 1: By Class */}
              <section className="space-y-3 pt-2 border-t border-border-hairline">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Users className="w-4 h-4 text-brand-navy" />
                    <h4 className="text-sm font-bold text-ink-primary">
                      01. Student Feedback Breakdown by Class
                    </h4>
                  </div>
                  <span className="text-xs text-ink-muted font-mono tabular-nums">
                    {activeReport.studentResponseCount} responses
                  </span>
                </div>

                {activeReport.classBreakdown.length === 0 ? (
                  <p className="text-xs text-ink-muted py-2">
                    No student feedback recorded under the current filter.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-border-hairline text-[11px] font-bold text-ink-muted uppercase tracking-wider">
                          <th className="py-2 pr-4">Class</th>
                          <th className="py-2 px-3">Survey / Module</th>
                          <th className="py-2 px-3">Program</th>
                          <th className="py-2 px-3 text-right">Responses</th>
                          <th className="py-2 px-3 text-right">Mean (/ 5.00)</th>
                          <th className="py-2 pl-3 w-36">Bar</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-hairline">
                        {activeReport.classBreakdown.map((row) => {
                          const pct =
                            row.avg !== null ? Math.min(100, Math.max(0, (row.avg / 5) * 100)) : 0;
                          return (
                            <tr key={`${row.classId}-${row.surveyTitle}`}>
                              <td className="py-2.5 pr-4 font-bold text-ink-primary whitespace-nowrap">
                                {row.classId}
                              </td>
                              <td className="py-2.5 px-3 text-ink-secondary">{row.surveyTitle}</td>
                              <td className="py-2.5 px-3 text-ink-muted whitespace-nowrap">
                                {row.templateLabel}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                                {row.responses}
                              </td>
                              <td className="py-2.5 px-3 text-right font-bold font-mono text-brand-navy tabular-nums">
                                {formatScore(row.avg)}
                              </td>
                              <td className="py-2.5 pl-3">
                                <div className="w-full h-2 rounded-full bg-surface-subtle overflow-hidden">
                                  <div
                                    className="h-full rounded-full bg-brand-navy"
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {/* Section 2: Teaching Criteria */}
              {activeReport.studentCriteria.length > 0 && (
                <section className="space-y-3 pt-3 border-t border-border-hairline">
                  <div className="flex items-center gap-2">
                    <BarChart3 className="w-4 h-4 text-brand-navy" />
                    <h4 className="text-sm font-bold text-ink-primary">
                      02. Teaching Performance Criteria
                    </h4>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-border-hairline text-[11px] font-bold text-ink-muted uppercase tracking-wider">
                          <th className="py-2 pr-4">Criterion</th>
                          <th className="py-2 px-3 text-right">n</th>
                          <th className="py-2 px-3 text-right">Mean (/ 5.00)</th>
                          <th className="py-2 pl-3 w-40">Bar</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-hairline">
                        {activeReport.studentCriteria.map((crit) => {
                          const pct = Math.min(100, Math.max(0, (crit.avg / 5) * 100));
                          return (
                            <tr key={crit.id}>
                              <td className="py-2.5 pr-4">
                                <div className="font-semibold text-ink-primary">{crit.label}</div>
                                <div className="text-[11px] text-ink-muted">{crit.category}</div>
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums text-ink-secondary">
                                {crit.count}
                              </td>
                              <td className="py-2.5 px-3 text-right font-bold font-mono text-ink-primary tabular-nums">
                                {crit.avg.toFixed(2)}
                              </td>
                              <td className="py-2.5 pl-3">
                                <div className="w-full h-2 rounded-full bg-surface-subtle overflow-hidden">
                                  <div
                                    className="h-full rounded-full bg-status-completed"
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              {/* Section 3: Classroom Observation */}
              <section className="space-y-3 pt-3 border-t border-border-hairline">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ClipboardCheck className="w-4 h-4 text-brand-navy" />
                    <h4 className="text-sm font-bold text-ink-primary">
                      03. Classroom Observation Evaluation
                    </h4>
                  </div>
                  <span className="text-xs text-ink-muted font-mono tabular-nums">
                    {activeReport.observationCount} sessions
                  </span>
                </div>

                {activeReport.observationCount === 0 ? (
                  <p className="text-xs text-ink-muted py-1">
                    No classroom observation evaluations recorded under the current filter.
                  </p>
                ) : (
                  <div className="space-y-4">
                    {activeReport.observationDomains.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        {activeReport.observationDomains.map((dom) => (
                          <div
                            key={dom.domain}
                            className="p-3 rounded-[var(--radius-md)] border border-border-hairline bg-surface-subtle/50"
                          >
                            <div className="text-[11px] font-semibold text-ink-secondary line-clamp-1">
                              {dom.domain}
                            </div>
                            <div className="mt-1 text-lg font-extrabold font-mono text-ink-primary tabular-nums">
                              {dom.avg.toFixed(2)}
                              <span className="text-xs font-normal text-ink-muted"> / 5.00</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-border-hairline text-[11px] font-bold text-ink-muted uppercase tracking-wider">
                            <th className="py-2 pr-4">Date</th>
                            <th className="py-2 px-3">Class</th>
                            <th className="py-2 px-3 text-right">Session Avg</th>
                            <th className="py-2 pl-3">Observer Summary</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border-hairline">
                          {activeReport.observationSessions.map((sess) => (
                            <tr key={sess.confirmationCode}>
                              <td className="py-2 pr-4 text-ink-muted whitespace-nowrap font-mono tabular-nums">
                                {formatDateShort(sess.submittedAt)}
                              </td>
                              <td className="py-2 px-3 font-bold text-ink-primary whitespace-nowrap">
                                {sess.className}
                              </td>
                              <td className="py-2 px-3 text-right font-bold font-mono text-status-completed tabular-nums whitespace-nowrap">
                                {formatScore(sess.avg)} / 5.00
                              </td>
                              <td className="py-2 pl-3 text-ink-secondary">
                                {sess.notes || 'No written notes recorded.'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </section>

              {/* Section 4: Qualitative Notes */}
              <section className="space-y-3 pt-3 border-t border-border-hairline">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <MessageSquareQuote className="w-4 h-4 text-brand-navy" />
                    <h4 className="text-sm font-bold text-ink-primary">
                      04. Qualitative Student Comments &amp; Observer Remarks
                    </h4>
                  </div>
                  <span className="text-xs text-ink-muted font-mono tabular-nums">
                    {activeReport.qualitativeNotes.length} entries
                  </span>
                </div>

                {activeReport.qualitativeNotes.length === 0 ? (
                  <p className="text-xs text-ink-muted py-1">No written comments recorded.</p>
                ) : (
                  <div className="divide-y divide-border-hairline border-t border-b border-border-hairline">
                    {activeReport.qualitativeNotes.map((note, idx) => (
                      <div key={idx} className="py-3 space-y-1">
                        <div className="flex items-center gap-2 text-[11px] text-ink-muted tabular-nums">
                          <span className="font-bold text-ink-primary">{note.source} Feedback</span>
                          <span aria-hidden="true">·</span>
                          <span>{note.classId}</span>
                          <span aria-hidden="true">·</span>
                          <span>{formatDateShort(note.submittedAt)}</span>
                        </div>
                        <p className="text-xs text-ink-secondary leading-relaxed">
                          &ldquo;{note.text}&rdquo;
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          ) : null}
        </SectionCard>
      )}
    </div>
  );
};
