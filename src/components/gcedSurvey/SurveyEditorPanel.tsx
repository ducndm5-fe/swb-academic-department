import React, { useMemo, useState } from 'react';
import {
  AcademicTermConfig,
  QuestionType,
  StudentFeedbackTemplate,
  Survey,
  SurveyLecturer,
  SurveyQuestion,
  SurveyType,
} from '../../types/gcedSurvey';
import {
  createDefaultClassroomObservationQuestions,
  createDefaultStudentFeedbackQuestions,
  DEFAULT_OBSERVATION_CLASSES,
  formatLecturerTeacherOption,
  generateRandomAccessCode,
} from '../../utils/gcedSurvey/questionTemplates';
import {
  compareSurveyLecturers,
  isGcMajor,
  normalizeNameKey,
} from '../../utils/gcedSurvey/dbSync';
import {
  formatSeasonOptionMmm,
  formatSurveyTerm,
  HALF_OPTIONS,
  SEASON_OPTIONS,
} from '../../utils/gcedSurvey/termFormat';
import { Button, ModalShell } from '../ui';
import {
  ArrowLeft,
  Save,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  RefreshCw,
  AlertCircle,
  AlertTriangle,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';

interface SurveyEditorPanelProps {
  existingSurvey?: Survey;
  initialType?: SurveyType;
  initialTemplate?: StudentFeedbackTemplate;
  lecturersPool: SurveyLecturer[];
  currentTerm: AcademicTermConfig;
  isSaving?: boolean;
  onSave: (survey: Survey, isNew: boolean) => Promise<void>;
  onCancel: () => void;
}

const OBSERVATION_GROUPS = [
  'A. Lesson content',
  'B. Teaching methodology',
  'C. Classroom management',
  'D. Assessment & Feedback',
];

function toDatetimeLocal(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export const SurveyEditorPanel: React.FC<SurveyEditorPanelProps> = ({
  existingSurvey,
  initialType = 'student_feedback',
  initialTemplate = 'gced_standard',
  lecturersPool,
  currentTerm,
  isSaving = false,
  onSave,
  onCancel,
}) => {
  const surveyType: SurveyType = existingSurvey?.type || initialType;

  const [template, setTemplate] = useState<StudentFeedbackTemplate>(
    existingSurvey?.template || initialTemplate
  );
  const [semester, setSemester] = useState<string>(
    existingSurvey?.semester || currentTerm.season || 'Fall'
  );
  const [year, setYear] = useState<number>(
    typeof existingSurvey?.year === 'number' ? existingSurvey.year : currentTerm.year || 2026
  );
  const [half, setHalf] = useState<string>(
    existingSurvey?.half !== undefined ? existingSurvey.half : currentTerm.half
  );

  const [classId, setClassId] = useState(() => {
    if (existingSurvey) return existingSurvey.classId;
    if (surveyType === 'classroom_observation') return 'OBS';
    return initialTemplate === 'vovinam' ? 'VOV' : '';
  });

  const [title, setTitle] = useState(() => {
    if (existingSurvey) return existingSurvey.title;
    if (surveyType === 'classroom_observation') return 'Classroom Observation Evaluation';
    return initialTemplate === 'vovinam' ? 'Vovinam Program Student Feedback' : '';
  });

  const [description, setDescription] = useState(() => {
    if (existingSurvey) return existingSurvey.description;
    if (surveyType === 'classroom_observation') {
      return 'Structured lesson observation and teaching evaluation for GCED classes.';
    }
    return initialTemplate === 'vovinam'
      ? 'Student learning experience & teaching performance feedback for Vovinam classes.'
      : '';
  });

  const [badge, setBadge] = useState(() => {
    if (existingSurvey) return existingSurvey.badge || '';
    if (surveyType === 'classroom_observation') return 'Observation';
    return initialTemplate === 'vovinam' ? 'Vovinam' : formatSurveyTerm(semester, year, half);
  });

  const [accessCode, setAccessCode] = useState(() => {
    if (existingSurvey) return existingSurvey.accessCode;
    if (surveyType === 'classroom_observation') return 'obs2026';
    return initialTemplate === 'vovinam' ? 'vov2026' : generateRandomAccessCode('gc');
  });

  const [isActive, setIsActive] = useState(existingSurvey?.isActive ?? true);
  const [openFrom, setOpenFrom] = useState(toDatetimeLocal(existingSurvey?.openFrom));
  const [openUntil, setOpenUntil] = useState(toDatetimeLocal(existingSurvey?.openUntil));

  const [assignedLecturers, setAssignedLecturers] = useState<string[]>(() => {
    if (existingSurvey) return existingSurvey.lecturers;
    return [];
  });

  const [moduleQuestions, setModuleQuestions] = useState<SurveyQuestion[]>(() => {
    if (existingSurvey) return existingSurvey.moduleQuestions.map((q) => ({ ...q }));
    if (surveyType === 'classroom_observation') {
      return createDefaultClassroomObservationQuestions();
    }
    return createDefaultStudentFeedbackQuestions(initialTemplate).moduleQuestions;
  });

  const [lecturerQuestions, setLecturerQuestions] = useState<SurveyQuestion[]>(() => {
    if (existingSurvey) return existingSurvey.lecturerQuestions.map((q) => ({ ...q }));
    if (surveyType === 'classroom_observation') return [];
    return createDefaultStudentFeedbackQuestions(initialTemplate).lecturerQuestions;
  });

  const [observationTeacherOptions, setObservationTeacherOptions] = useState<string[]>(() => {
    if (existingSurvey?.observationTeacherOptions) {
      return existingSurvey.observationTeacherOptions;
    }
    return lecturersPool.map((l) => formatLecturerTeacherOption(l.name, l.email));
  });

  const [observationClassOptions, setObservationClassOptions] = useState<string[]>(() =>
    existingSurvey?.observationClassOptions || [...DEFAULT_OBSERVATION_CLASSES]
  );
  const [newTeacherOption, setNewTeacherOption] = useState('');
  const [newClassOption, setNewClassOption] = useState('');
  const [lecturerSearch, setLecturerSearch] = useState('');
  const [questionSectionTab, setQuestionSectionTab] = useState<'module' | 'lecturer'>('module');
  const [error, setError] = useState<string | null>(null);
  const [confirmLoadAction, setConfirmLoadAction] = useState<
    | null
    | { kind: 'student_template'; targetTemplate: StudentFeedbackTemplate }
    | { kind: 'observation_reset' }
  >(null);

  const sortedLecturersPool = useMemo(
    () => [...lecturersPool].sort(compareSurveyLecturers),
    [lecturersPool]
  );

  const filteredLecturersPool = useMemo(() => {
    const raw = lecturerSearch.trim().toLowerCase();
    if (!raw) return sortedLecturersPool;
    const norm = normalizeNameKey(raw);
    return sortedLecturersPool.filter(
      (lec) =>
        lec.name.toLowerCase().includes(raw) ||
        (norm && normalizeNameKey(lec.name).includes(norm)) ||
        (lec.localUser || '').toLowerCase().includes(raw) ||
        (lec.email || '').toLowerCase().includes(raw) ||
        (lec.major || '').toLowerCase().includes(raw)
    );
  }, [sortedLecturersPool, lecturerSearch]);

  const applyStudentTemplate = (targetTemplate: StudentFeedbackTemplate) => {
    const seeded = createDefaultStudentFeedbackQuestions(targetTemplate);
    setTemplate(targetTemplate);
    setModuleQuestions(seeded.moduleQuestions);
    setLecturerQuestions(seeded.lecturerQuestions);
    if (targetTemplate === 'vovinam') {
      if (!classId.trim()) setClassId('VOV');
      if (!title.trim()) setTitle('Vovinam Program Student Feedback');
    }
  };

  const requestLoadStudentTemplate = (targetTemplate: StudentFeedbackTemplate) => {
    if (moduleQuestions.length > 0 || lecturerQuestions.length > 0) {
      setConfirmLoadAction({ kind: 'student_template', targetTemplate });
    } else {
      applyStudentTemplate(targetTemplate);
    }
  };

  const applyObservationReset = () => {
    setModuleQuestions(createDefaultClassroomObservationQuestions());
    setObservationTeacherOptions(
      lecturersPool.map((l) => formatLecturerTeacherOption(l.name, l.email))
    );
    setObservationClassOptions([...DEFAULT_OBSERVATION_CLASSES]);
  };

  const toggleLecturer = (lecId: string) => {
    setAssignedLecturers((prev) =>
      prev.includes(lecId) ? prev.filter((id) => id !== lecId) : [...prev, lecId]
    );
  };

  const addQuestion = (
    target: 'module' | 'lecturer',
    type: QuestionType,
    presetCategory?: string
  ) => {
    const newQ: SurveyQuestion = {
      id: `q-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      type,
      label:
        type === 'likert'
          ? 'New Likert rating statement'
          : type === 'multiple_choice'
          ? 'New multiple choice question'
          : 'New open-ended feedback prompt',
      category: presetCategory || (type === 'likert' ? 'Evaluation' : 'Feedback'),
      required: type !== 'text',
      scale: type === 'likert' ? 5 : undefined,
      options: type === 'multiple_choice' ? ['Option A', 'Option B', 'Option C'] : undefined,
    };
    if (target === 'module') setModuleQuestions((prev) => [...prev, newQ]);
    else setLecturerQuestions((prev) => [...prev, newQ]);
  };

  const updateQuestion = (
    target: 'module' | 'lecturer',
    idx: number,
    patch: Partial<SurveyQuestion>
  ) => {
    const updater = (list: SurveyQuestion[]) =>
      list.map((q, i) => (i === idx ? { ...q, ...patch } : q));
    if (target === 'module') setModuleQuestions(updater);
    else setLecturerQuestions(updater);
  };

  const removeQuestion = (target: 'module' | 'lecturer', idx: number) => {
    const updater = (list: SurveyQuestion[]) => list.filter((_, i) => i !== idx);
    if (target === 'module') setModuleQuestions(updater);
    else setLecturerQuestions(updater);
  };

  const moveQuestion = (target: 'module' | 'lecturer', idx: number, direction: -1 | 1) => {
    const updater = (list: SurveyQuestion[]) => {
      const nextIdx = idx + direction;
      if (nextIdx < 0 || nextIdx >= list.length) return list;
      const copy = [...list];
      const [item] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, item);
      return copy;
    };
    if (target === 'module') setModuleQuestions(updater);
    else setLecturerQuestions(updater);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!classId.trim() || !title.trim()) {
      setError('Class Code / Identifier and Survey Title are required.');
      return;
    }
    if (!accessCode.trim()) {
      setError('Access Code cannot be empty.');
      return;
    }
    if (openFrom && openUntil && new Date(openFrom) >= new Date(openUntil)) {
      setError('Closing time must be later than opening time.');
      return;
    }

    const now = new Date().toISOString();
    const isNew = !existingSurvey;
    const surveyPayload: Survey = {
      id: existingSurvey?.id || `survey-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      type: surveyType,
      template: surveyType === 'student_feedback' ? template : undefined,
      classId: classId.trim(),
      title: title.trim(),
      description: description.trim(),
      badge: badge.trim() || undefined,
      accessCode: accessCode.trim(),
      isActive,
      openFrom: openFrom ? new Date(openFrom).toISOString() : undefined,
      openUntil: openUntil ? new Date(openUntil).toISOString() : undefined,
      semester: semester.trim() || currentTerm.season,
      year: Number.isFinite(year) ? year : currentTerm.year,
      half,
      lecturers: surveyType === 'student_feedback' ? assignedLecturers : [],
      moduleQuestions,
      lecturerQuestions: surveyType === 'student_feedback' ? lecturerQuestions : [],
      observationTeacherOptions:
        surveyType === 'classroom_observation' ? observationTeacherOptions : undefined,
      observationClassOptions:
        surveyType === 'classroom_observation' ? observationClassOptions : undefined,
      accessCodeMode: existingSurvey?.accessCodeMode || 'shared',
      oneTimeCodes: existingSurvey?.oneTimeCodes || [],
      createdAt: existingSurvey?.createdAt || now,
      updatedAt: now,
    };

    try {
      await onSave(surveyPayload, isNew);
    } catch (err: any) {
      setError(err?.message || 'Failed to save survey.');
    }
  };

  const activeList = questionSectionTab === 'module' ? moduleQuestions : lecturerQuestions;
  const observationNotesIndex = moduleQuestions.findIndex(
    (q) => q.category === 'Observation Notes' || q.id === 'obsNotes'
  );
  const observationNotesQuestion =
    observationNotesIndex >= 0 ? moduleQuestions[observationNotesIndex] : null;

  const handleSyncTeachersFromPool = () => {
    const merged = new Set(observationTeacherOptions);
    lecturersPool.forEach((l) => merged.add(formatLecturerTeacherOption(l.name, l.email)));
    setObservationTeacherOptions(Array.from(merged));
  };

  return (
    <form onSubmit={handleSave} className="space-y-6 pb-8">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-border-hairline">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-secondary hover:text-ink-primary whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Surveys</span>
          </button>

          <span className="text-xs font-semibold text-brand-navy">
            · {surveyType === 'classroom_observation' ? 'Classroom Observation' : 'Student Feedback'}
          </span>

          <span className="text-xs font-mono font-semibold text-ink-muted tabular-nums">
            · {formatSurveyTerm(semester, year, half)}
          </span>
        </div>

        <Button type="submit" variant="primary" size="md" disabled={isSaving}>
          <Save className="w-4 h-4" />
          <span>{isSaving ? 'Saving…' : existingSurvey ? 'Save Changes' : 'Create Survey'}</span>
        </Button>
      </div>

      {error && (
        <div className="p-3.5 rounded-[var(--radius-md)] bg-status-failed-bg border border-status-failed-border text-status-failed flex items-center gap-2 text-xs font-medium">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Details & Schedule */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-surface rounded-[var(--radius-lg)] border border-border-hairline p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-ink-primary">
              {surveyType === 'classroom_observation'
                ? 'Observation Form Details'
                : 'Course & Cohort Information'}
            </h2>

            {surveyType === 'student_feedback' && (
              <div className="flex items-center gap-2">
                <select
                  value={template}
                  onChange={(e) =>
                    requestLoadStudentTemplate(e.target.value as StudentFeedbackTemplate)
                  }
                  className="px-2.5 py-1.5 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline text-xs font-semibold text-ink-primary"
                >
                  <option value="gced_standard">GCED Standard</option>
                  <option value="vovinam">VOV (Vovinam)</option>
                </select>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => requestLoadStudentTemplate(template)}
                >
                  Load template
                </Button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1.5">
                {surveyType === 'classroom_observation' ? 'Form Code *' : 'Class Code *'}
              </label>
              <input
                type="text"
                value={classId}
                onChange={(e) => setClassId(e.target.value)}
                placeholder={surveyType === 'classroom_observation' ? 'e.g. OBS' : 'e.g. EGC3.1'}
                className="w-full px-3 py-2 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline text-sm font-semibold focus:outline-none focus:bg-surface focus:border-brand-navy"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-ink-secondary mb-1.5">
                Survey Title *
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Global Citizenship Education 3.1"
                className="w-full px-3 py-2 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline text-sm focus:outline-none focus:bg-surface focus:border-brand-navy"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-ink-secondary mb-1.5">
              Description
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Brief overview shown on survey card..."
              className="w-full px-3 py-2 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline text-sm focus:outline-none focus:bg-surface focus:border-brand-navy resize-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-border-hairline">
            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1.5">
                Term (Mmm-YY) *
              </label>
              <select
                value={semester}
                onChange={(e) => setSemester(e.target.value)}
                className="w-full px-3 py-2 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline text-xs font-semibold text-ink-primary font-mono"
              >
                {SEASON_OPTIONS.map((s) => (
                  <option key={s} value={s}>
                    {formatSeasonOptionMmm(s, year)} ({s})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1.5">
                Year *
              </label>
              <input
                type="number"
                min={2020}
                max={2040}
                value={year}
                onChange={(e) => {
                  const parsed = Number(e.target.value);
                  if (!Number.isNaN(parsed)) setYear(parsed);
                }}
                className="w-full px-3 py-2 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline text-xs font-semibold text-ink-primary font-mono tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1.5">
                Half (GC only)
              </label>
              <select
                value={half}
                onChange={(e) => setHalf(e.target.value)}
                className="w-full px-3 py-2 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline text-xs font-semibold text-ink-primary"
              >
                {HALF_OPTIONS.map((h) => (
                  <option key={h || 'none'} value={h}>
                    {h || 'No Half'}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1.5">
                Cohort Label
              </label>
              <input
                type="text"
                value={badge}
                onChange={(e) => setBadge(e.target.value)}
                placeholder="e.g. Sep-26 Half 2"
                className="w-full px-3 py-2 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1.5">
                Access Code *
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={accessCode}
                  onChange={(e) => setAccessCode(e.target.value)}
                  className="flex-1 px-3 py-2 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline text-sm font-mono"
                />
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setAccessCode(generateRandomAccessCode(classId || 'gc'))}
                  title="Generate random access code"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </Button>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column */}
        <div className="lg:col-span-5 bg-surface rounded-[var(--radius-lg)] border border-border-hairline p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-ink-primary">Availability &amp; Schedule</h2>
              <p className="text-xs text-ink-muted mt-0.5">Control when this survey is active.</p>
            </div>
            <button
              type="button"
              onClick={() => setIsActive(!isActive)}
              className={`px-3 py-1.5 rounded-[var(--radius-md)] text-xs font-bold transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-status-completed text-white'
                  : 'bg-surface-subtle text-ink-secondary border border-border-hairline'
              }`}
            >
              {isActive ? 'Active' : 'Paused'}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1">
                Open From
              </label>
              <input
                type="datetime-local"
                value={openFrom}
                onChange={(e) => setOpenFrom(e.target.value)}
                className="w-full px-2.5 py-2 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline text-xs font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1">
                Open Until
              </label>
              <input
                type="datetime-local"
                value={openUntil}
                onChange={(e) => setOpenUntil(e.target.value)}
                className="w-full px-2.5 py-2 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline text-xs font-mono tabular-nums"
              />
            </div>
          </div>

          {surveyType === 'student_feedback' ? (
            <div className="pt-3 border-t border-border-hairline space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-ink-primary">
                  Assigned Lecturers ({assignedLecturers.length})
                </span>
                <span className="text-[11px] text-ink-muted">GC major prioritized</span>
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={lecturerSearch}
                  onChange={(e) => setLecturerSearch(e.target.value)}
                  placeholder="Type name, account, or email to filter..."
                  className="w-full h-9 pl-8 pr-8 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline text-xs text-ink-primary focus:outline-none focus:bg-surface focus:border-brand-navy"
                />
                {lecturerSearch && (
                  <button
                    type="button"
                    onClick={() => setLecturerSearch('')}
                    aria-label="Clear lecturer search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-ink-muted hover:text-ink-primary"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="max-h-60 overflow-y-auto space-y-1.5 pr-1">
                {filteredLecturersPool.length === 0 ? (
                  <p className="text-xs text-ink-muted text-center py-4">
                    No lecturers match &ldquo;{lecturerSearch}&rdquo;.
                  </p>
                ) : (
                  filteredLecturersPool.map((lec) => {
                    const selected = assignedLecturers.includes(lec.id);
                    const gc = isGcMajor(lec.major, lec.department);
                    return (
                      <label
                        key={lec.id}
                        className={`w-full px-3 py-2 rounded-[var(--radius-md)] border text-xs flex items-center justify-between gap-2.5 cursor-pointer select-none transition-colors ${
                          selected
                            ? 'bg-brand-navy/5 border-brand-navy text-brand-navy font-semibold'
                            : 'bg-surface border-border-hairline text-ink-secondary hover:bg-surface-subtle font-medium'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={selected}
                            onChange={() => toggleLecturer(lec.id)}
                            className="w-4 h-4 rounded-[3px] border-border-hairline text-brand-navy focus:ring-brand-navy/30 cursor-pointer shrink-0"
                          />
                          <span className="truncate">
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
                        </span>
                        <span className="flex items-center gap-1.5 text-[10px] font-mono text-ink-muted shrink-0">
                          {gc && (
                            <span className="font-bold text-brand-navy">GC</span>
                          )}
                          {lec.localUser && <span>{lec.localUser}</span>}
                        </span>
                      </label>
                    );
                  })
                )}
              </div>
              {filteredLecturersPool.some((l) => l.isFallback) && (
                <p className="text-[10.5px] text-ink-muted">
                  <span className="text-amber-600 font-bold">(*)</span> Fallback name (listed below <code className="font-mono">core_people</code> records)
                </p>
              )}
            </div>
          ) : (
            <div className="pt-3 border-t border-border-hairline space-y-2.5 text-xs text-ink-secondary">
              <div className="font-bold text-ink-primary">Observer Single-Teacher Mode</div>
              <p className="leading-relaxed">
                Observers pick one teacher and one class session at the start of the form.
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  if (moduleQuestions.length > 0) {
                    setConfirmLoadAction({ kind: 'observation_reset' });
                  } else {
                    applyObservationReset();
                  }
                }}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset default observation questions</span>
              </Button>
            </div>
          )}
        </div>
      </div>

      {/* Question Editor */}
      {surveyType === 'student_feedback' ? (
        <div className="bg-surface rounded-[var(--radius-lg)] border border-border-hairline overflow-hidden">
          <div className="px-5 py-3.5 border-b border-border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-surface-subtle rounded-[var(--radius-md)] self-start">
              <button
                type="button"
                onClick={() => setQuestionSectionTab('module')}
                className={`px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-bold transition-colors whitespace-nowrap ${
                  questionSectionTab === 'module'
                    ? 'bg-surface text-ink-primary shadow-(--shadow-card)'
                    : 'text-ink-secondary hover:text-ink-primary'
                }`}
              >
                Module Questions ({moduleQuestions.length})
              </button>
              <button
                type="button"
                onClick={() => setQuestionSectionTab('lecturer')}
                className={`px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-bold transition-colors whitespace-nowrap ${
                  questionSectionTab === 'lecturer'
                    ? 'bg-surface text-ink-primary shadow-(--shadow-card)'
                    : 'text-ink-secondary hover:text-ink-primary'
                }`}
              >
                Lecturer Criteria ({lecturerQuestions.length})
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => addQuestion(questionSectionTab, 'likert')}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Likert</span>
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => addQuestion(questionSectionTab, 'multiple_choice')}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Choice</span>
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => addQuestion(questionSectionTab, 'text')}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Text</span>
              </Button>
            </div>
          </div>

          <div className="divide-y divide-border-hairline">
            {activeList.length === 0 ? (
              <div className="p-8 text-center text-xs text-ink-muted">
                No questions in this section yet.
              </div>
            ) : (
              activeList.map((q, idx) => (
                <div key={q.id} className="p-4 sm:px-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-ink-muted tabular-nums">
                      <span className="text-ink-primary font-bold">Q{idx + 1}</span>
                      <span aria-hidden="true">·</span>
                      <span className="capitalize">{q.type.replace('_', ' ')}</span>
                      {q.isDifficultyScale && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-status-warning">Difficulty scale</span>
                        </>
                      )}
                      {q.isSatisfactionScale && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-brand-navy">Satisfaction scale</span>
                        </>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      {q.type === 'likert' && (
                        <select
                          value={q.scale || 5}
                          onChange={(e) =>
                            updateQuestion(questionSectionTab, idx, {
                              scale: Number(e.target.value) as 5 | 7,
                            })
                          }
                          className="px-2 py-1 rounded-[var(--radius-sm)] border border-border-hairline bg-surface-subtle text-xs font-semibold"
                        >
                          <option value={5}>1–5 Scale</option>
                          <option value={7}>1–7 Scale</option>
                        </select>
                      )}

                      <label className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary cursor-pointer">
                        <input
                          type="checkbox"
                          checked={q.required}
                          onChange={(e) =>
                            updateQuestion(questionSectionTab, idx, {
                              required: e.target.checked,
                            })
                          }
                          className="rounded border-border-hairline text-brand-navy"
                        />
                        <span>Required</span>
                      </label>

                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveQuestion(questionSectionTab, idx, -1)}
                        className="p-1.5 rounded-[var(--radius-sm)] border border-border-hairline text-ink-muted hover:text-ink-primary disabled:opacity-30"
                        title="Move up"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === activeList.length - 1}
                        onClick={() => moveQuestion(questionSectionTab, idx, 1)}
                        className="p-1.5 rounded-[var(--radius-sm)] border border-border-hairline text-ink-muted hover:text-ink-primary disabled:opacity-30"
                        title="Move down"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeQuestion(questionSectionTab, idx)}
                        className="p-1.5 rounded-[var(--radius-sm)] border border-status-failed-border text-status-failed hover:bg-status-failed-bg"
                        title="Delete question"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-2">
                      <input
                        type="text"
                        value={q.label}
                        onChange={(e) =>
                          updateQuestion(questionSectionTab, idx, { label: e.target.value })
                        }
                        placeholder="Question prompt..."
                        className="w-full px-3 py-2 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline text-sm font-medium focus:outline-none focus:bg-surface focus:border-brand-navy"
                      />
                    </div>
                    <div>
                      <input
                        type="text"
                        value={q.category || ''}
                        onChange={(e) =>
                          updateQuestion(questionSectionTab, idx, { category: e.target.value })
                        }
                        placeholder="Category..."
                        className="w-full px-3 py-2 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline text-xs focus:outline-none focus:bg-surface focus:border-brand-navy"
                      />
                    </div>
                  </div>

                  {q.type === 'multiple_choice' && (
                    <div>
                      <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                        Options (comma separated)
                      </label>
                      <input
                        type="text"
                        value={(q.options || []).join(', ')}
                        onChange={(e) =>
                          updateQuestion(questionSectionTab, idx, {
                            options: e.target.value
                              .split(',')
                              .map((s) => s.trim())
                              .filter(Boolean),
                          })
                        }
                        className="w-full px-3 py-2 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline text-xs"
                      />
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-surface rounded-[var(--radius-lg)] border border-border-hairline p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-ink-primary">Teacher&apos;s Name Options</h3>
                  <p className="text-xs text-ink-muted">Dropdown choices for observers.</p>
                </div>
                <Button variant="outline" size="sm" onClick={handleSyncTeachersFromPool}>
                  Sync from Pool
                </Button>
              </div>
              <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                {observationTeacherOptions.map((opt, idx) => (
                  <div key={`${opt}-${idx}`} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={opt}
                      onChange={(e) =>
                        setObservationTeacherOptions((prev) =>
                          prev.map((item, i) => (i === idx ? e.target.value : item))
                        )
                      }
                      className="flex-1 px-3 py-1.5 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline text-xs"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setObservationTeacherOptions((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="p-1.5 rounded-[var(--radius-sm)] border border-status-failed-border text-status-failed hover:bg-status-failed-bg"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
              <div className="flex gap-2 pt-2 border-t border-border-hairline">
                <input
                  type="text"
                  value={newTeacherOption}
                  onChange={(e) => setNewTeacherOption(e.target.value)}
                  placeholder="Add teacher (e.g. Ms. Nguyen A (a@fe.edu.vn))"
                  className="flex-1 px-3 py-2 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline text-xs"
                />
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    if (newTeacherOption.trim()) {
                      setObservationTeacherOptions((prev) => [...prev, newTeacherOption.trim()]);
                      setNewTeacherOption('');
                    }
                  }}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </Button>
              </div>
            </div>

            <div className="bg-surface rounded-[var(--radius-lg)] border border-border-hairline p-5 space-y-3">
              <div>
                <h3 className="text-sm font-bold text-ink-primary">Class Name Options</h3>
                <p className="text-xs text-ink-muted">Selectable classes during observation.</p>
              </div>
              <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                {observationClassOptions.map((opt, idx) => (
                  <div key={`${opt}-${idx}`} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={opt}
                      onChange={(e) =>
                        setObservationClassOptions((prev) =>
                          prev.map((item, i) => (i === idx ? e.target.value : item))
                        )
                      }
                      className="flex-1 px-3 py-1.5 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline text-xs"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setObservationClassOptions((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="p-1.5 rounded-[var(--radius-sm)] border border-status-failed-border text-status-failed hover:bg-status-failed-bg"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
              <div className="flex gap-2 pt-2 border-t border-border-hairline">
                <input
                  type="text"
                  value={newClassOption}
                  onChange={(e) => setNewClassOption(e.target.value)}
                  placeholder="Add class (e.g. EGC3.2)"
                  className="flex-1 px-3 py-2 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline text-xs"
                />
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    if (newClassOption.trim()) {
                      setObservationClassOptions((prev) => [...prev, newClassOption.trim()]);
                      setNewClassOption('');
                    }
                  }}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </Button>
              </div>
            </div>
          </div>

          <div className="bg-surface rounded-[var(--radius-lg)] border border-border-hairline divide-y divide-border-hairline">
            {OBSERVATION_GROUPS.map((group) => {
              const groupItems = moduleQuestions
                .map((q, idx) => ({ q, idx }))
                .filter(({ q }) => q.category === group && q.type !== 'text');
              return (
                <div key={group} className="p-4 sm:px-5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-bold text-brand-navy uppercase tracking-wider">
                      {group} ({groupItems.length})
                    </h4>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => addQuestion('module', 'likert', group)}
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Criterion</span>
                    </Button>
                  </div>
                  {groupItems.map(({ q, idx }) => (
                    <div key={q.id} className="flex flex-col sm:flex-row sm:items-center gap-2">
                      <input
                        type="text"
                        value={q.label}
                        onChange={(e) =>
                          updateQuestion('module', idx, { label: e.target.value })
                        }
                        className="flex-1 px-3 py-1.5 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline text-xs sm:text-sm"
                      />
                      <div className="flex items-center gap-2 shrink-0">
                        <label className="inline-flex items-center gap-1.5 text-xs text-ink-secondary cursor-pointer">
                          <input
                            type="checkbox"
                            checked={q.required}
                            onChange={(e) =>
                              updateQuestion('module', idx, { required: e.target.checked })
                            }
                          />
                          <span>Required</span>
                        </label>
                        <button
                          type="button"
                          onClick={() => removeQuestion('module', idx)}
                          className="p-1.5 rounded-[var(--radius-sm)] border border-status-failed-border text-status-failed hover:bg-status-failed-bg"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>

          {observationNotesQuestion && (
            <div className="bg-surface rounded-[var(--radius-lg)] border border-border-hairline p-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-ink-secondary mb-1">
                  Observation Notes Label
                </label>
                <input
                  type="text"
                  value={observationNotesQuestion.label}
                  onChange={(e) =>
                    updateQuestion('module', observationNotesIndex, { label: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink-secondary mb-1">
                  Placeholder Hint
                </label>
                <input
                  type="text"
                  value={observationNotesQuestion.placeholder || ''}
                  onChange={(e) =>
                    updateQuestion('module', observationNotesIndex, {
                      placeholder: e.target.value,
                    })
                  }
                  className="w-full px-3 py-2 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline text-xs"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Template Overwrite Confirm */}
      <ModalShell
        isOpen={Boolean(confirmLoadAction)}
        onClose={() => setConfirmLoadAction(null)}
        title="Replace existing questions?"
        subtitle="Loading a default template will replace the current questions in this editor."
        icon={<AlertTriangle className="w-4 h-4 text-status-warning" />}
        maxWidthClass="max-w-sm"
      >
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" size="sm" onClick={() => setConfirmLoadAction(null)}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              if (confirmLoadAction?.kind === 'student_template') {
                applyStudentTemplate(confirmLoadAction.targetTemplate);
              } else if (confirmLoadAction?.kind === 'observation_reset') {
                applyObservationReset();
              }
              setConfirmLoadAction(null);
            }}
          >
            Load Template
          </Button>
        </div>
      </ModalShell>
    </form>
  );
};
