import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DatasetState } from '../../types';
import {
  AppliedChangeRecord,
  CandidateSlotEvaluation,
  LecturerInfo,
  RescheduleCourseInfo,
  RescheduleRequest,
  RescheduleStudent,
  RescheduleSyncResult,
  ScheduleSession,
  SyncState,
  TermOption,
} from '../../types/reschedule';
import {
  DEFAULT_SIGNER_NAME,
  EMPTY_REQUEST,
} from '../../utils/reschedule/constants';
import {
  buildStudentDirectoryFromDataset,
  getRescheduleTermsFromMain,
  syncRescheduleTermData,
} from '../../utils/reschedule/scheduleLoader';
import {
  findAvailableSlots,
  getEffectiveRoomDefinitions,
  resolveTargetStudents,
} from '../../utils/reschedule/rescheduleAlgorithm';
import { analyzeStudentEnrollmentData } from '../../utils/reschedule/conflictChecker';
import {
  addDaysLocal,
  getSlotTimeRange,
  normalizeIdentifier,
} from '../../utils/reschedule/dateUtils';
import { formatTermOptionMmmYy } from '../../utils/examDocuments/helpers';
import { useAuth } from '../AuthGate';
import { RescheduleRequestForm } from './RescheduleRequestForm';
import { SmartSuggestions } from './SmartSuggestions';
import { ConflictMatrix } from './ConflictMatrix';
import { AnnouncementComposer } from './AnnouncementComposer';
import { Button, ErrorCard, SectionCard } from '../ui';
import { PageHeaderBanner } from '../PageHeaderBanner';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Grid3X3,
  Mail,
  RefreshCw,
} from 'lucide-react';

type RescheduleSubTab = 'reschedule' | 'matrix' | 'announcement';

const UI_STORAGE_KEY_SIGNER = 'swb_reschedule_ui_email_sig_v2';

interface RescheduleViewProps {
  dataset: DatasetState;
}

export const RescheduleView: React.FC<RescheduleViewProps> = ({
  dataset,
}) => {
  const auth = useAuth();
  const [activeTab, setActiveTab] = useState<RescheduleSubTab>('reschedule');

  // Shared term & schedule state (loaded from single Supabase client + main dataset)
  const [sessions, setSessions] = useState<ScheduleSession[]>([]);
  const [courses, setCourses] = useState<RescheduleCourseInfo[]>([]);
  const [students, setStudents] = useState<RescheduleStudent[]>([]);
  const [lecturers, setLecturers] = useState<LecturerInfo[]>([]);
  const [lecturerRlsWarning, setLecturerRlsWarning] = useState<string | null>(null);
  const [stdListRlsWarning, setStdListRlsWarning] = useState<string | null>(null);

  const [availableTerms, setAvailableTerms] = useState<TermOption[]>([]);
  const [selectedTermKey, setSelectedTermKey] = useState<string>('');
  const [syncState, setSyncState] = useState<SyncState>('idle');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncResult, setSyncResult] = useState<RescheduleSyncResult | null>(null);

  const [signerName, setSignerName] = useState<string>(() => {
    try {
      return localStorage.getItem(UI_STORAGE_KEY_SIGNER) || '';
    } catch {
      return '';
    }
  });

  const [request, setRequest] = useState<RescheduleRequest>(EMPTY_REQUEST);
  const [selectedCandidate, setSelectedCandidate] =
    useState<CandidateSlotEvaluation | null>(null);
  const [appliedChanges, setAppliedChanges] = useState<AppliedChangeRecord[]>([]);
  const [applyFeedback, setApplyFeedback] = useState<string | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const datasetRef = useRef<DatasetState>(dataset);
  datasetRef.current = dataset;

  useEffect(() => {
    try {
      localStorage.setItem(UI_STORAGE_KEY_SIGNER, signerName);
    } catch {
      // ignore storage errors
    }
  }, [signerName]);

  // Always derive student directory directly from main app's dataset (single source of truth)
  const studentDirectory = useMemo(
    () => buildStudentDirectoryFromDataset(dataset).directory,
    [dataset]
  );

  const seedInitialRequestFromSessions = useCallback(
    (loadedSessions: ScheduleSession[]) => {
      if (loadedSessions.length === 0) {
        setRequest(EMPTY_REQUEST);
        return;
      }
      const first = loadedSessions.find((s) => Boolean(s.date)) || loadedSessions[0];
      const nextDay = first.date ? addDaysLocal(first.date, 1) : '';
      const rawLen = first.slotIds.length;
      setRequest({
        id: `req-${Date.now()}`,
        targetType: 'class',
        className: first.className,
        selectedStudentIds: [],
        originalSessionId: first.id,
        courseCode: first.courseCode,
        courseName: first.courseName,
        originalDate: first.date,
        originalSlotIds: first.slotIds,
        originalRoom: first.room,
        targetDate: nextDay,
        slotDuration: rawLen > 0 ? Math.min(rawLen, 4) : 2,
        shiftPreference: 'all',
        preferredRoom: 'auto',
        reason: '',
        requestedBy: auth.user?.email || DEFAULT_SIGNER_NAME,
        lecturerName: first.lecturer,
        newLecturerName: first.lecturer,
      });
    },
    [auth.user?.email]
  );

  const runSync = useCallback(
    async (termToLoad: TermOption | null, forceRefresh = false) => {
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
        setSyncResult(result);
        setSessions(result.sessions);
        setCourses(result.courses);
        setStudents(result.students);
        setLecturers(result.lecturers);
        setLecturerRlsWarning(result.lecturerRlsWarning);
        setStdListRlsWarning(result.stdListRlsWarning);
        setSyncState('success');
        setSelectedCandidate(null);
        seedInitialRequestFromSessions(result.sessions);
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          setSyncState('aborted');
          return;
        }
        setSyncState('error');
        setSyncError(
          err instanceof Error ? err.message : 'Lỗi không xác định khi đồng bộ dữ liệu lịch học.'
        );
      }
    },
    [seedInitialRequestFromSessions]
  );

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
          err instanceof Error ? err.message : 'Không thể tải danh sách học kỳ từ Supabase.'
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

  const handleSyncNow = async () => {
    const terms = await getRescheduleTermsFromMain(true).catch(() => availableTerms);
    setAvailableTerms(terms);
    const term =
      selectedTermKey && selectedTermKey !== 'ALL'
        ? terms.find((t) => t.key === selectedTermKey) ?? null
        : null;
    runSync(term, true);
  };

  // Derived data
  const effectiveRooms = useMemo(
    () => getEffectiveRoomDefinitions(sessions),
    [sessions]
  );

  const availableClasses = useMemo(() => {
    const fromSessions = sessions.map((s) => s.className).filter(Boolean);
    const fromCourses = courses.map((c) => c.className).filter(Boolean);
    return Array.from(new Set([...fromSessions, ...fromCourses])).sort();
  }, [sessions, courses]);

  const studentDiagnostics = useMemo(
    () => analyzeStudentEnrollmentData(students),
    [students]
  );

  const targetStudents = useMemo(
    () => resolveTargetStudents(request, students, true),
    [request, students]
  );

  const candidates = useMemo(
    () => findAvailableSlots(request, sessions, students, courses, effectiveRooms),
    [request, sessions, students, courses, effectiveRooms]
  );

  const handleApplyChange = (candidate: CandidateSlotEvaluation) => {
    setSelectedCandidate(candidate);

    const nowIso = new Date().toISOString();
    const newLecturer = (request.newLecturerName ?? '').trim() || request.lecturerName;

    const record: AppliedChangeRecord = {
      id: `chg-${Date.now()}`,
      approvedAt: nowIso,
      approvedDate: nowIso.slice(0, 10),
      appliedBy: (
        request.requestedBy ||
        signerName ||
        auth.user?.email ||
        DEFAULT_SIGNER_NAME
      ).trim(),
      mode: 'local',
      className: request.className,
      courseCode: request.courseCode,
      courseName: request.courseName,
      targetType: request.targetType,
      affectedStudentCount: targetStudents.length,
      oldDate: request.originalDate,
      oldSlotIds: request.originalSlotIds,
      oldTimeRange: getSlotTimeRange(request.originalSlotIds),
      oldRoom: request.originalRoom,
      oldLecturer: request.lecturerName,
      newDate: candidate.date,
      newSlotIds: candidate.slotIds,
      newTimeRange: candidate.timeRange,
      newRoom: candidate.room,
      newLecturer,
      reason: request.reason,
      sessionId: request.originalSessionId,
    };

    if (request.originalSessionId && request.targetType === 'class') {
      setSessions((prev) =>
        prev.map((sess) => {
          if (sess.id !== request.originalSessionId) return sess;
          return {
            ...sess,
            date: candidate.date,
            slotIds: candidate.slotIds,
            room: candidate.room,
            lecturer: newLecturer || sess.lecturer,
            updatedAt: nowIso,
          };
        })
      );
    }

    setAppliedChanges((prev) => [record, ...prev]);
    setApplyFeedback(
      `Đã áp dụng cục bộ cho lớp ${request.className}: ${candidate.slotLabel} · Phòng ${candidate.room}. Bộ kiểm tra xung đột đã cập nhật theo lịch mới.`
    );
  };

  const handleSelectAndCompose = (candidate: CandidateSlotEvaluation) => {
    setSelectedCandidate(candidate);
    setActiveTab('announcement');
  };

  const handleSelectMatrixSlot = (slotId: number, roomName: string) => {
    const duration = Math.min(Math.max(request.slotDuration || 2, 1), 4);
    const start = Math.min(slotId, 10 - duration + 1);
    const slotIds = Array.from({ length: duration }, (_, i) => start + i);

    const match = candidates.find(
      (c) =>
        normalizeIdentifier(c.room) === normalizeIdentifier(roomName) &&
        c.slotIds.length === slotIds.length &&
        c.slotIds.every((id, idx) => id === slotIds[idx])
    );

    if (match) {
      setSelectedCandidate(match);
      setActiveTab('announcement');
    } else {
      setRequest((prev) => ({
        ...prev,
        preferredRoom: roomName,
      }));
      setActiveTab('reschedule');
    }
  };

  return (
    <div className="space-y-5">
      <PageHeaderBanner
        section="Curriculum & Planning"
        tab="Reschedule"
        tone="emerald"
        title="Đề xuất đổi lịch & kiểm tra xung đột"
        meta={
          syncResult
            ? `${syncResult.counts.sched_list} buổi · ${syncResult.counts.std_list} lượt SV`
            : undefined
        }
        description="Tìm khung giờ & phòng trống không trùng lịch sinh viên/giảng viên, tra cứu ma trận phòng và soạn thông báo."
      />

      {/* Unified Workspace Toolbar */}
      <SectionCard padding="sm">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          {/* Sub-navigation Tabs */}
          <div className="flex items-center gap-1 p-1 bg-surface-subtle border border-border-hairline rounded-[var(--radius-md)] overflow-x-auto">
            <button
              type="button"
              onClick={() => setActiveTab('reschedule')}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                activeTab === 'reschedule'
                  ? 'bg-brand-red text-white shadow-(--shadow-card)'
                  : 'text-ink-secondary hover:text-ink-primary'
              }`}
            >
              <CalendarClock className="w-3.5 h-3.5 shrink-0" />
              <span>Đề xuất đổi lịch</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('matrix')}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                activeTab === 'matrix'
                  ? 'bg-brand-red text-white shadow-(--shadow-card)'
                  : 'text-ink-secondary hover:text-ink-primary'
              }`}
            >
              <Grid3X3 className="w-3.5 h-3.5 shrink-0" />
              <span>Ma trận phòng ({effectiveRooms.length} × 10)</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('announcement')}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                activeTab === 'announcement'
                  ? 'bg-brand-red text-white shadow-(--shadow-card)'
                  : 'text-ink-secondary hover:text-ink-primary'
              }`}
            >
              <Mail className="w-3.5 h-3.5 shrink-0" />
              <span>Soạn Email</span>
            </button>
          </div>

          {/* Term Filter & Shared DB Sync Controls */}
          <div className="flex flex-wrap items-center gap-2">
            {syncResult && (
              <span className="text-[11px] font-mono tabular-nums text-ink-muted hidden sm:inline mr-1">
                {syncResult.counts.sched_list} buổi · {syncResult.counts.std_list} lượt SV · {studentDirectory.length} hồ sơ chung
              </span>
            )}

            <select
              aria-label="Chọn học kỳ đồng bộ lịch"
              value={selectedTermKey}
              onChange={(e) => handleTermChange(e.target.value)}
              disabled={syncState === 'loading'}
              className="px-3 py-1.5 text-xs font-semibold border border-border-hairline rounded-[var(--radius-md)] bg-surface text-ink-primary outline-none focus:border-brand-navy"
            >
              <option value="ALL">Tất cả học kỳ</option>
              {availableTerms.map((t) => (
                <option key={t.key} value={t.key}>
                  {formatTermOptionMmmYy(t)}
                </option>
              ))}
            </select>

            <Button
              variant="outline"
              size="sm"
              onClick={handleSyncNow}
              disabled={syncState === 'loading'}
              className="whitespace-nowrap"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${syncState === 'loading' ? 'animate-spin' : ''}`}
              />
              <span>{syncState === 'loading' ? 'Đang đồng bộ…' : 'Đồng bộ lịch'}</span>
            </Button>
          </div>
        </div>
      </SectionCard>

      {/* Sync Error & RLS Warnings */}
      {syncState === 'error' && syncError && (
        <ErrorCard
          title="Lỗi đồng bộ dữ liệu lịch học từ Supabase"
          message={syncError}
          action={
            <Button variant="navy" size="sm" onClick={handleSyncNow} className="whitespace-nowrap">
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Thử lại</span>
            </Button>
          }
        />
      )}

      {(lecturerRlsWarning || stdListRlsWarning) && (
        <div className="p-3.5 rounded-[var(--radius-md)] border border-status-warning-border bg-status-warning-bg text-xs text-ink-primary space-y-1">
          {lecturerRlsWarning && (
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-status-warning shrink-0 mt-0.5" />
              <span>{lecturerRlsWarning}</span>
            </div>
          )}
          {stdListRlsWarning && (
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-status-warning shrink-0 mt-0.5" />
              <span>{stdListRlsWarning}</span>
            </div>
          )}
        </div>
      )}

      {applyFeedback && (
        <div className="p-3.5 rounded-[var(--radius-md)] border border-status-completed-border bg-status-completed-bg text-xs text-ink-primary flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-status-completed shrink-0 mt-0.5" />
            <div>
              <div className="font-bold text-status-completed">Đã cập nhật lịch làm việc cục bộ</div>
              <div className="text-ink-secondary mt-0.5">{applyFeedback}</div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button variant="outline" size="sm" onClick={() => setApplyFeedback(null)}>
              Ẩn
            </Button>
            <Button variant="primary" size="sm" onClick={() => setActiveTab('announcement')}>
              Mở soạn Email
            </Button>
          </div>
        </div>
      )}

      {/* Sub-Views */}
      {activeTab === 'reschedule' && (
        <div className="space-y-5">
          <RescheduleRequestForm
            request={request}
            setRequest={setRequest}
            sessions={sessions}
            students={students}
            lecturers={lecturers}
            availableClasses={availableClasses}
            rooms={effectiveRooms}
            isSyncing={syncState === 'loading'}
          />

          <SmartSuggestions
            candidates={candidates}
            request={request}
            totalStudentsChecked={targetStudents.length}
            studentDiagnostics={studentDiagnostics}
            roomCount={effectiveRooms.length}
            onSelectAndCompose={handleSelectAndCompose}
            onApplyChange={handleApplyChange}
            selectedCandidate={selectedCandidate}
            onViewMatrix={() => setActiveTab('matrix')}
          />
        </div>
      )}

      {activeTab === 'matrix' && (
        <ConflictMatrix
          request={request}
          sessions={sessions}
          students={students}
          courses={courses}
          rooms={effectiveRooms}
          onSelectMatrixSlot={handleSelectMatrixSlot}
        />
      )}

      {activeTab === 'announcement' && (
        <AnnouncementComposer
          request={request}
          approvedCandidate={selectedCandidate}
          sessions={sessions}
          students={students}
          studentDirectory={studentDirectory}
          lecturers={lecturers}
          lecturerRlsWarning={lecturerRlsWarning}
          signerName={signerName}
          onChangeSignerName={setSignerName}
          appliedChanges={appliedChanges}
        />
      )}
    </div>
  );
};
