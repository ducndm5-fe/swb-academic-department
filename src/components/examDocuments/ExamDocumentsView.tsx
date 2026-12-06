import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  FileCheck2,
  Printer,
  RefreshCw,
  RotateCcw,
  Server,
} from 'lucide-react';
import { DatasetState } from '../../types';
import { ExamFormData } from '../../types/examDocuments';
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
}

export const ExamDocumentsView: React.FC<ExamDocumentsViewProps> = ({
  dataset,
  onOpenSupabaseHub,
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

  const handleTermChange = (nextKey: string) => {
    setSelectedTermKey(nextKey);
    const term =
      nextKey && nextKey !== 'ALL'
        ? availableTerms.find((t) => t.key === nextKey) ?? null
        : null;
    runSync(term, false);
  };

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
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-[15px] font-bold text-ink-primary tracking-tight">
                  Exam Documents
                </h1>
                {saveIndicator && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-status-completed bg-status-completed-bg border border-status-completed-border px-2 py-0.5 rounded-full font-semibold">
                    <Check className="w-3 h-3" />
                    <span>Saved</span>
                  </span>
                )}
              </div>
              <p className="text-xs text-ink-secondary truncate">
                Official A4 exam attendance, check-in, handover, and incident kit · Shared Pathway Supabase data
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Select term for Exam Documents"
              value={selectedTermKey}
              onChange={(e) => handleTermChange(e.target.value)}
              disabled={syncState === 'loading'}
              className="px-3 py-1.5 text-xs font-semibold border border-border-hairline rounded-[var(--radius-md)] bg-surface text-ink-primary outline-none focus:border-brand-navy"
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
              className="whitespace-nowrap"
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
                className="whitespace-nowrap"
              >
                <Server className="w-3.5 h-3.5" />
                <span>Supabase hub</span>
              </Button>
            )}

            {hasGenerated && (
              <Button
                variant="navy"
                size="sm"
                onClick={() => printAllDocuments()}
                className="whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print All Documents</span>
              </Button>
            )}

            <Button
              variant="ghost"
              size="sm"
              onClick={() => setIsResetConfirmOpen(true)}
              title="Reset form data to defaults"
              className="whitespace-nowrap"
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
        title="Reset form data to defaults?"
        subtitle="All current exam details, class, room selection, and student list will be restored to default values."
        icon={<RotateCcw className="w-4 h-4 text-status-warning" />}
        maxWidthClass="max-w-md"
        footer={
          <>
            <Button variant="outline" size="md" onClick={() => setIsResetConfirmOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" size="md" onClick={confirmReset}>
              Reset to Default
            </Button>
          </>
        }
      >
        <p className="text-xs text-ink-secondary leading-relaxed">
          This only resets the local form inputs in Exam Documents. Your shared Supabase records will not be changed.
        </p>
      </ModalShell>
    </div>
  );
};
