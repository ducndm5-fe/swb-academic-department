import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  FileCheck2,
  RefreshCw,
  RotateCcw,
  Server,
} from 'lucide-react';
import { DatasetState } from '../../types';
import { ExamFormData } from '../../types/examDocuments';
import { ExamDocumentsHandoff } from '../../types/examSchedule';
import {
  LecturerInfo,
  RescheduleCourseInfo,
  RescheduleStudent,
  ScheduleSession,
  SyncState,
  TermOption,
} from '../../types/reschedule';
import { INITIAL_FORM_DATA } from '../../utils/examDocuments/constants';
import {
  formatTermOptionMmmYy,
  parseStudentList,
  printAllDocuments,
  resolveAcademicSigner,
} from '../../utils/examDocuments/helpers';
import {
  getRescheduleTermsFromMain,
  syncRescheduleTermData,
} from '../../utils/reschedule/scheduleLoader';
import { ExamForm } from './ExamForm';
import { DocumentViewer } from './DocumentViewer';
import { Button, ErrorCard, ModalShell, SectionCard } from '../ui';

const LOCAL_STORAGE_KEY = 'swb_exam_docs_form_v2';

interface ExamDocumentsViewProps {
  dataset: DatasetState;
  onOpenSupabaseHub?: () => void;
  pendingPrefill?: ExamDocumentsHandoff | null;
  onClearPrefill?: () => void;
}

export const ExamDocumentsView: React.FC<ExamDocumentsViewProps> = ({
  dataset,
  onOpenSupabaseHub,
  pendingPrefill,
  onClearPrefill,
}) => {
  const [formData, setFormData] = useState<ExamFormData>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        const signer = resolveAcademicSigner({
          academicRepRole: parsed.academicRepRole,
          academicRepName: parsed.academicRepName,
        });
        return {
          ...INITIAL_FORM_DATA,
          ...parsed,
          academicRepRole: signer.id,
          academicRepName: signer.name,
        };
      }
    } catch (e) {
      console.warn('Could not read exam form data from localStorage', e);
    }
    return INITIAL_FORM_DATA;
  });

  const [hasGenerated, setHasGenerated] = useState<boolean>(true);
  const [saveIndicator, setSaveIndicator] = useState<boolean>(false);
  const [isResetConfirmOpen, setIsResetConfirmOpen] = useState<boolean>(false);

  // Shared Supabase term data (cached across Smart reschedule & Exam documents via scheduleLoader)
  const [availableTerms, setAvailableTerms] = useState<TermOption[]>([]);
  const [selectedTermKey, setSelectedTermKey] = useState<string>('');
  const [syncState, setSyncState] = useState<SyncState>('idle');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [courses, setCourses] = useState<RescheduleCourseInfo[]>([]);
  const [sessions, setSessions] = useState<ScheduleSession[]>([]);
  const [allStudents, setAllStudents] = useState<RescheduleStudent[]>([]);
  const [lecturers, setLecturers] = useState<LecturerInfo[]>([]);

  const abortControllerRef = useRef<AbortController | null>(null);
  const datasetRef = useRef<DatasetState>(dataset);
  datasetRef.current = dataset;

  const runSync = useCallback(async (termToLoad: TermOption | null, forceRefresh = false) => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setSyncState('loading');
    setSyncError(null);

    try {
      const result = await syncRescheduleTermData(termToLoad, datasetRef.current, {
        signal: controller.signal,
        forceRefresh,
      });
      setCourses(result.courses);
      setSessions(result.sessions);
      setAllStudents(result.students);
      setLecturers(result.lecturers);
      setSyncState('success');
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setSyncState('aborted');
        return;
      }
      setSyncState('error');
      setSyncError(
        err instanceof Error ? err.message : 'Unable to load term data from shared Supabase source.'
      );
    }
  }, []);

  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const terms = await getRescheduleTermsFromMain(false);
        if (!active) return;
        setAvailableTerms(terms);
        const defaultTerm = terms[0] ?? null;
        setSelectedTermKey(defaultTerm ? defaultTerm.key : 'ALL');
        await runSync(defaultTerm, false);
      } catch (err: unknown) {
        if (!active) return;
        setSyncState('error');
        setSyncError(
          err instanceof Error ? err.message : 'Unable to load available terms from course_list.'
        );
      }
    };
    init();
    return () => {
      active = false;
      abortControllerRef.current?.abort();
    };
  }, [runSync]);

  const lastAppliedHandoffIdRef = useRef<number | null>(null);

  const handleTermChange = useCallback(
    (nextKey: string) => {
      setSelectedTermKey(nextKey);
      const term =
        nextKey && nextKey !== 'ALL'
          ? availableTerms.find((t) => t.key === nextKey) ?? null
          : null;
      runSync(term, false);
    },
    [availableTerms, runSync]
  );

  useEffect(() => {
    if (!pendingPrefill) return;
    if (lastAppliedHandoffIdRef.current === pendingPrefill.handoffId) return;
    lastAppliedHandoffIdRef.current = pendingPrefill.handoffId;

    setFormData((prev) => ({
      ...prev,
      selectedClass: pendingPrefill.className,
      courseName: pendingPrefill.courseName || prev.courseName,
      examName: pendingPrefill.examName || prev.examName,
      examDate: pendingPrefill.examDate || prev.examDate,
      examSlot: pendingPrefill.examSlot || prev.examSlot,
      examRoom: pendingPrefill.examRoom || 'CANBERRA',
      proctor1Name: pendingPrefill.proctor1Name,
      proctor2Name: pendingPrefill.proctor2Name,
      academicRepRole: pendingPrefill.academicRepRole,
      academicRepName: pendingPrefill.academicRepName,
      studentListRaw: pendingPrefill.studentListRaw || prev.studentListRaw,
    }));
    setHasGenerated(true);

    if (availableTerms.length > 0) {
      const targetSem = pendingPrefill.semester.trim().toLowerCase();
      const matchedTerm = availableTerms.find(
        (t) => t.semester.trim().toLowerCase() === targetSem && t.year === pendingPrefill.year
      );
      if (matchedTerm && matchedTerm.key !== selectedTermKey) {
        handleTermChange(matchedTerm.key);
      }
    }

    onClearPrefill?.();
  }, [pendingPrefill, availableTerms, selectedTermKey, handleTermChange, onClearPrefill]);

  const handleRefreshSync = async () => {
    const terms = await getRescheduleTermsFromMain(true).catch(() => availableTerms);
    setAvailableTerms(terms);
    const term =
      selectedTermKey && selectedTermKey !== 'ALL'
        ? terms.find((t) => t.key === selectedTermKey) ?? null
        : null;
    runSync(term, true);
  };

  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(formData));
      setSaveIndicator(true);
      const timer = setTimeout(() => setSaveIndicator(false), 1800);
      return () => clearTimeout(timer);
    } catch (e) {
      console.warn('Could not save exam form data to localStorage', e);
    }
  }, [formData]);

  const students = useMemo(() => {
    return parseStudentList(formData.studentListRaw);
  }, [formData.studentListRaw]);

  const selectedTermLabel = useMemo(() => {
    if (!selectedTermKey || selectedTermKey === 'ALL') return 'All terms';
    const match = availableTerms.find((t) => t.key === selectedTermKey);
    return match ? formatTermOptionMmmYy(match) : selectedTermKey;
  }, [availableTerms, selectedTermKey]);

  const handleGenerate = () => {
    setHasGenerated(true);
    setTimeout(() => {
      const section = document.getElementById('generated-documents-section');
      if (section) {
        section.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 100);
  };

  const confirmReset = () => {
    setFormData(INITIAL_FORM_DATA);
    try {
      localStorage.removeItem(LOCAL_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
    setIsResetConfirmOpen(false);
  };

  return (
    <div className="space-y-5">
      {/* Shared Workspace Toolbar (no-print) */}
      <SectionCard padding="sm" className="no-print">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-[var(--radius-md)] bg-brand-red-light text-brand-red flex items-center justify-center shrink-0">
              <FileCheck2 className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="text-[15px] font-bold text-ink-primary tracking-tight">
                  Exam Documents
                </h1>
                {saveIndicator && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-status-completed font-semibold">
                    <Check className="w-3 h-3" />
                    <span>Saved</span>
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5 text-xs text-ink-secondary truncate tabular-nums">
                <span>6 A4 templates</span>
                <span aria-hidden="true">·</span>
                <span>{selectedTermLabel}</span>
                <span aria-hidden="true">·</span>
                <span>{courses.length} classes</span>
                <span aria-hidden="true">·</span>
                <span>{students.length} students</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <select
              aria-label="Select term for Exam Documents"
              value={selectedTermKey}
              onChange={(e) => handleTermChange(e.target.value)}
              disabled={syncState === 'loading'}
              className="h-8 px-2.5 text-xs font-semibold border border-border-hairline rounded-[var(--radius-sm)] bg-surface text-ink-primary outline-none focus:border-brand-navy"
            >
              <option value="ALL">All terms</option>
              {availableTerms.map((t) => (
                <option key={t.key} value={t.key}>
                  {formatTermOptionMmmYy(t)}
                </option>
              ))}
            </select>

            <Button
              variant="outline"
              size="sm"
              onClick={handleRefreshSync}
              disabled={syncState === 'loading'}
              className="whitespace-nowrap shrink-0 h-8"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${syncState === 'loading' ? 'animate-spin' : ''}`}
              />
              <span>{syncState === 'loading' ? 'Syncing…' : 'Sync'}</span>
            </Button>

            {onOpenSupabaseHub && (
              <Button
                variant="outline"
                size="sm"
                onClick={onOpenSupabaseHub}
                className="whitespace-nowrap shrink-0 h-8"
              >
                <Server className="w-3.5 h-3.5" />
                <span>Data Hub</span>
              </Button>
            )}

            <Button
              variant="ghost"
              size="sm"
              onClick={() => setIsResetConfirmOpen(true)}
              title="Reset form data to defaults"
              className="whitespace-nowrap shrink-0 h-8"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </Button>
          </div>
        </div>
      </SectionCard>

      {syncError && (
        <div className="no-print">
          <ErrorCard message={syncError} />
        </div>
      )}

      <ExamForm
        formData={formData}
        setFormData={setFormData}
        students={students}
        onGenerate={handleGenerate}
        courses={courses}
        sessions={sessions}
        allStudents={allStudents}
        lecturers={lecturers}
        selectedTermLabel={selectedTermLabel}
        isSyncing={syncState === 'loading'}
      />

      {hasGenerated && <DocumentViewer formData={formData} students={students} />}

      {/* Reset Confirmation Modal */}
      <ModalShell
        isOpen={isResetConfirmOpen}
        onClose={() => setIsResetConfirmOpen(false)}
        title="Reset form to defaults?"
        subtitle="Current exam inputs, room selection, and roster will be restored to defaults."
        icon={<RotateCcw className="w-4 h-4 text-status-warning" />}
        maxWidthClass="max-w-md"
        footer={
          <>
            <Button variant="outline" size="md" onClick={() => setIsResetConfirmOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" size="md" onClick={confirmReset}>
              Reset
            </Button>
          </>
        }
      >
        <p className="text-xs text-ink-secondary leading-relaxed">
          This only resets the local form inputs in Exam Documents. Shared Supabase records are untouched.
        </p>
      </ModalShell>
    </div>
  );
};
