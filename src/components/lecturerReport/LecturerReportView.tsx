/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  CheckCircle2,
  AlertCircle,
  Info,
  X,
  FileUp,
  Calculator,
  FolderKanban,
  Clock,
  MinusCircle,
} from 'lucide-react';
import { useAuth } from '../AuthGate';
import { PageHeaderBanner } from '../PageHeaderBanner';
import { FilterBar } from './FilterBar';
import { TeachingHoursDocument } from './TeachingHoursDocument';
import { ReportManagement } from './ReportManagement';
import { CodManagement } from './CodManagement';
import { DeductManagement } from './DeductManagement';
import { AddSessionModal, ManualSessionInput } from './AddSessionModal';
import { UnsavedChangesModal } from './UnsavedChangesModal';
import { CodReconciliationBanner } from './CodReconciliationBanner';
import { ComparisonPanel } from './ComparisonPanel';
import {
  CalculationResult,
  CodReconciliationResult,
  FilterSettings,
  LecturerRecord,
  NoteStore,
  OvertimeStore,
  ScheduleRecord,
  TeachingAdjustment,
  TeachingDeduction,
  TeachingReportRecord,
  TeachingSession,
} from '../../types/lecturerReport';
import { DEFAULT_FILTER_SETTINGS } from '../../utils/lecturerReport/constants';
import {
  calculateTeachingHours,
  getCrossFilterOptions,
  buildSnapshotCalculationResult,
} from '../../utils/lecturerReport/calculator';
import {
  computeUnsavedChangesSummary,
  reconcileReportCodWithPrevious,
} from '../../utils/lecturerReport/reconciliation';
import {
  fetchLecturersFromSupabase,
  fetchSchedulesFromSupabase,
  fetchManualSessionsFromSupabase,
  createManualSession,
  updateManualSession,
  softDeleteManualSession,
  fetchReports,
  fetchTeachingAdjustments,
  fetchTeachingDeductions,
  saveTeachingAdjustments,
  makeAdjustmentKey,
  makeDeductionKey,
  saveTeachingReport,
  loadReportDetails,
  deleteTeachingReport,
  updateReportStatus,
  upsertSingleTeachingAdjustment,
  deleteTeachingAdjustment,
  upsertSingleTeachingDeduction,
  deleteTeachingDeduction,
  acceptReportUpdate,
} from '../../services/lecturerReportService';
import {
  exportReportExcel,
  importReportExcel,
  compareReportWithDatabase,
  ImportedReportData,
} from '../../utils/lecturerReport/reportExportImport';
import {
  toISODateString,
  formatDisplayDateVN,
  formatLocalDateToISO,
} from '../../utils/lecturerReport/dateUtils';

type LecturerReportSubTab = 'calculator' | 'reports' | 'cod' | 'deduct';

interface ToastState {
  message: string;
  type: 'success' | 'error' | 'info';
}

export const LecturerReportView: React.FC = () => {
  const { user: authUser } = useAuth();

  // Internal sub-tab state
  const [activeTab, setActiveTab] = useState<LecturerReportSubTab>('calculator');

  // Filter and Data Options
  const [filter, setFilter] = useState<FilterSettings>(DEFAULT_FILTER_SETTINGS);

  // Database Data States
  const [schedules, setSchedules] = useState<ScheduleRecord[]>([]);
  const [lecturers, setLecturers] = useState<LecturerRecord[]>([]);
  const [dataSourceLabel, setDataSourceLabel] = useState<string>('Đang tải từ Supabase...');
  const [isLoadingData, setIsLoadingData] = useState<boolean>(true);

  // Editable Stores & Saved Baselines (for unsaved changes detection)
  const [overtimeStore, setOvertimeStore] = useState<OvertimeStore>({});
  const [noteStore, setNoteStore] = useState<NoteStore>({});
  const [baselineOvertimeStore, setBaselineOvertimeStore] = useState<OvertimeStore>({});
  const [baselineNoteStore, setBaselineNoteStore] = useState<NoteStore>({});
  const [manualSessions, setManualSessions] = useState<TeachingSession[]>([]);
  const [excludedStore, setExcludedStore] = useState<Record<string, boolean>>({});
  const skipNextManualLoadRef = useRef<boolean>(false);

  // Reports Management State
  const [reports, setReports] = useState<TeachingReportRecord[]>([]);
  const [isLoadingReports, setIsLoadingReports] = useState<boolean>(false);
  const [isSavingReport, setIsSavingReport] = useState<boolean>(false);
  const [editingReportId, setEditingReportId] = useState<string | null>(null);
  const [savedFinalSnapshot, setSavedFinalSnapshot] = useState<{
    report: TeachingReportRecord;
    sessions: TeachingSession[];
  } | null>(null);

  // Report Initialization Flow State: Only show document & actions once generated
  const [isReportGenerated, setIsReportGenerated] = useState<boolean>(false);

  // COD Reconciliation state after generating a report for a date range
  const [reconciliationResult, setReconciliationResult] = useState<CodReconciliationResult | null>(null);

  // Unsaved Changes Guard Modal state
  const [pendingGuardAction, setPendingGuardAction] = useState<{
    label: string;
    run: () => void | Promise<void>;
  } | null>(null);
  const [isSavingPendingGuard, setIsSavingPendingGuard] = useState<boolean>(false);

  // Direct .xlsx exported report import
  const reportImportInputRef = useRef<HTMLInputElement | null>(null);
  const [importedReport, setImportedReport] = useState<ImportedReportData | null>(null);

  // Global Adjustments State
  const [adjustments, setAdjustments] = useState<TeachingAdjustment[]>([]);
  const adjustmentsMap = useMemo(() => {
    const map = new Map<string, TeachingAdjustment>();
    for (const adj of adjustments) {
      const k = makeAdjustmentKey(adj.lecturer_local_user, adj.session_date, adj.class_name);
      map.set(k, adj);
    }
    return map;
  }, [adjustments]);

  // Global Deductions State
  const [deductions, setDeductions] = useState<TeachingDeduction[]>([]);
  const [isLoadingDeductions, setIsLoadingDeductions] = useState<boolean>(false);
  const deductionsMap = useMemo(() => {
    const map = new Map<string, TeachingDeduction>();
    for (const ded of deductions) {
      const k = makeDeductionKey(ded.lecturer_local_user, ded.session_date, ded.class_name);
      map.set(k, ded);
    }
    return map;
  }, [deductions]);

  // Modals
  const [isAddSessionModalOpen, setIsAddSessionModalOpen] = useState<boolean>(false);
  const [addSessionDefaultLecturer, setAddSessionDefaultLecturer] = useState<string>('');
  const [editingManualSession, setEditingManualSession] = useState<TeachingSession | null>(null);

  // Toast Notifications
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((message: string, type: 'success' | 'error' | 'info' = 'success') => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    setToast({ message, type });
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
    }, 4500);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // Fetch / refresh global adjustments
  const refreshAdjustments = useCallback(async () => {
    try {
      const adjs = await fetchTeachingAdjustments();
      setAdjustments(adjs);
    } catch (e) {
      console.warn('Error refreshing adjustments:', e);
    }
  }, []);

  // Fetch / refresh global deductions
  const refreshDeductions = useCallback(async () => {
    setIsLoadingDeductions(true);
    try {
      const deds = await fetchTeachingDeductions();
      setDeductions(deds);
    } catch (e) {
      console.warn('Error refreshing deductions:', e);
    } finally {
      setIsLoadingDeductions(false);
    }
  }, []);

  // Initial Data Load (Lecturers, Reports, Adjustments, Deductions)
  useEffect(() => {
    async function initData() {
      setIsLoadingData(true);
      try {
        const [lecs, reps, adjs, deds] = await Promise.all([
          fetchLecturersFromSupabase(),
          fetchReports(),
          fetchTeachingAdjustments(),
          fetchTeachingDeductions(),
        ]);

        setLecturers(lecs);
        setReports(reps);
        setAdjustments(adjs);
        setDeductions(deds);
      } catch (err) {
        console.error('Lecturer report initialization error:', err);
      } finally {
        setIsLoadingData(false);
      }
    }

    void initData();
  }, []);

  // Fetch Schedules & Active Manual Sessions from Supabase strictly by Date Range
  const loadSchedules = useCallback(
    async (fromOverride?: string, toOverride?: string) => {
      const targetFrom = fromOverride ?? filter.fromDate;
      const targetTo = toOverride ?? filter.toDate;
      setIsLoadingData(true);
      try {
        const [schedRes, manualRes] = await Promise.all([
          fetchSchedulesFromSupabase(targetFrom, targetTo),
          fetchManualSessionsFromSupabase(targetFrom, targetTo),
        ]);
        setSchedules(schedRes.schedules);
        setDataSourceLabel(schedRes.source);

        if (skipNextManualLoadRef.current) {
          skipNextManualLoadRef.current = false;
        } else if (!manualRes.error) {
          setManualSessions(manualRes.sessions);
        } else {
          console.warn('Could not load teaching_manual_sessions:', manualRes.error);
        }
      } catch (e) {
        console.warn('Error loading schedules:', e);
        setDataSourceLabel('Lỗi kết nối Supabase');
      } finally {
        setIsLoadingData(false);
      }
    },
    [filter.fromDate, filter.toDate]
  );

  useEffect(() => {
    void loadSchedules();
  }, [loadSchedules]);

  // Refresh reports list
  const refreshReportsList = useCallback(async () => {
    setIsLoadingReports(true);
    try {
      const reps = await fetchReports();
      setReports(reps);
    } catch (e) {
      console.warn('Error refreshing reports:', e);
    } finally {
      setIsLoadingReports(false);
    }
  }, []);

  // Compute 2-way cross-filter options for selectors
  const cross = useMemo(() => {
    return getCrossFilterOptions(
      schedules,
      lecturers,
      filter.selectedClasses || [],
      filter.selectedLecturers || [],
      manualSessions
    );
  }, [schedules, lecturers, filter.selectedClasses, filter.selectedLecturers, manualSessions]);

  // Main Calculation Result
  const calculationResult: CalculationResult = useMemo(() => {
    if (savedFinalSnapshot && savedFinalSnapshot.report.status === 'final') {
      return buildSnapshotCalculationResult(
        savedFinalSnapshot.report,
        savedFinalSnapshot.sessions,
        lecturers
      );
    }
    return calculateTeachingHours(
      schedules,
      lecturers,
      filter,
      overtimeStore,
      manualSessions,
      noteStore,
      adjustmentsMap,
      excludedStore,
      deductionsMap
    );
  }, [
    savedFinalSnapshot,
    schedules,
    lecturers,
    filter,
    overtimeStore,
    manualSessions,
    noteStore,
    adjustmentsMap,
    excludedStore,
    deductionsMap,
  ]);

  // Compute unsaved changes summary
  const unsavedSummary = useMemo(() => {
    const activeSessions = calculationResult.lecturers.flatMap((l) => l.sessions);
    return computeUnsavedChangesSummary({
      sessions: activeSessions,
      overtimeStore,
      noteStore,
      baselineOvertimeStore,
      baselineNoteStore,
    });
  }, [
    calculationResult,
    overtimeStore,
    noteStore,
    baselineOvertimeStore,
    baselineNoteStore,
  ]);

  // Warn user on browser refresh/tab close if unsaved changes exist
  useEffect(() => {
    if (unsavedSummary.rowCount === 0) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [unsavedSummary.rowCount]);

  // Handlers for Session Editing
  const handleUpdateOvertime = useCallback((sessionKey: string, hours: number) => {
    setOvertimeStore((prev) => ({
      ...prev,
      [sessionKey]: hours,
    }));
  }, []);

  const handleUpdateNote = useCallback((sessionKey: string, note: string) => {
    setNoteStore((prev) => ({
      ...prev,
      [sessionKey]: note,
    }));
  }, []);

  const handleDeleteSession = useCallback(
    (sessionKey: string) => {
      setManualSessions((prev) => prev.filter((s) => s.id !== sessionKey));
      setOvertimeStore((prev) => {
        const copy = { ...prev };
        delete copy[sessionKey];
        return copy;
      });
      setNoteStore((prev) => {
        const copy = { ...prev };
        delete copy[sessionKey];
        return copy;
      });
      showToast('Đã xóa ca dạy khỏi biên bản', 'info');
    },
    [showToast]
  );

  const handleExcludeSession = useCallback(
    async (session: TeachingSession, note?: string) => {
      const cleanUser = session.lecturerUser.toLowerCase().trim().split('@')[0];
      const dateIso =
        session.parsedDate instanceof Date && !isNaN(session.parsedDate.getTime())
          ? formatLocalDateToISO(session.parsedDate)
          : toISODateString(session.dateFormatted);
      const altKey = `${cleanUser}_${dateIso}_${session.className}`;
      const dedKey = makeDeductionKey(cleanUser, dateIso, session.className);
      const reason = (note || session.note || 'Ẩn khỏi biên bản').trim();

      setExcludedStore((prev) => ({
        ...prev,
        [session.id]: true,
        [altKey]: true,
        [dedKey]: true,
      }));

      try {
        const dedPayload: TeachingDeduction = {
          lecturer_local_user: cleanUser,
          lecturer_full_name: session.lecturerUser,
          session_date: dateIso,
          class_name: session.className,
          official_hours: session.officialHours,
          note: reason,
          updated_by: authUser?.id,
          updated_by_email: authUser?.email,
        };
        await upsertSingleTeachingDeduction(dedPayload, authUser?.email, authUser?.id);
        await Promise.all([refreshDeductions(), refreshReportsList()]);
      } catch (e) {
        console.warn('Error saving teaching deduction:', e);
      }

      showToast(
        `Đã ẩn ca dạy ${session.className} (${session.dateFormatted}) và lưu vào Deduct Report. Giờ chính thức đã được cập nhật.`,
        'info'
      );
    },
    [authUser, refreshDeductions, refreshReportsList, showToast]
  );

  const handleRestoreSession = useCallback(
    async (session: TeachingSession) => {
      const cleanUser = session.lecturerUser.toLowerCase().trim().split('@')[0];
      const dateIso =
        session.parsedDate instanceof Date && !isNaN(session.parsedDate.getTime())
          ? formatLocalDateToISO(session.parsedDate)
          : toISODateString(session.dateFormatted);
      const altKey = `${cleanUser}_${dateIso}_${session.className}`;
      const dedKey = makeDeductionKey(cleanUser, dateIso, session.className);

      setExcludedStore((prev) => ({
        ...prev,
        [session.id]: false,
        [altKey]: false,
        [dedKey]: false,
      }));

      try {
        await deleteTeachingDeduction(undefined, cleanUser, dateIso, session.className);
        await Promise.all([refreshDeductions(), refreshReportsList()]);
      } catch (e) {
        console.warn('Error restoring teaching deduction:', e);
      }

      showToast(
        `Đã khôi phục ca dạy ${session.className} (${session.dateFormatted}) vào biên bản.`,
        'success'
      );
    },
    [refreshDeductions, refreshReportsList, showToast]
  );

  const handleRestoreAllForLecturer = useCallback(
    async (lecturerUser: string) => {
      const cleanUser = lecturerUser.toLowerCase().trim().split('@')[0];
      setExcludedStore((prev) => {
        const copy = { ...prev };
        for (const key of Object.keys(copy)) {
          if (
            key.toLowerCase().startsWith(cleanUser + '_') ||
            key.toLowerCase().startsWith(cleanUser + '::')
          ) {
            copy[key] = false;
          }
        }
        return copy;
      });

      try {
        const lecturerDeds = deductions.filter(
          (d) => d.lecturer_local_user.toLowerCase().trim() === cleanUser
        );
        for (const d of lecturerDeds) {
          await deleteTeachingDeduction(d.id, d.lecturer_local_user, d.session_date, d.class_name);
        }
        await Promise.all([refreshDeductions(), refreshReportsList()]);
      } catch (e) {
        console.warn('Error restoring all deductions for lecturer:', e);
      }

      showToast(`Đã khôi phục toàn bộ ca dạy của giảng viên ${lecturerUser}!`, 'success');
    },
    [deductions, refreshDeductions, refreshReportsList, showToast]
  );

  const handleDeleteManualSession = useCallback(
    async (session: TeachingSession, deleteGlobal?: boolean) => {
      if (session.manualSessionId) {
        const delRes = await softDeleteManualSession(session.manualSessionId);
        if (!delRes.success) {
          showToast(
            `Không thể xóa ca thủ công trên Supabase: ${delRes.error || 'Lỗi không xác định'}`,
            'error'
          );
          return;
        }
      }

      setManualSessions((prev) => prev.filter((s) => s.id !== session.id));
      setOvertimeStore((prev) => {
        const copy = { ...prev };
        delete copy[session.id];
        return copy;
      });
      setNoteStore((prev) => {
        const copy = { ...prev };
        delete copy[session.id];
        return copy;
      });
      setBaselineOvertimeStore((prev) => {
        const copy = { ...prev };
        delete copy[session.id];
        return copy;
      });
      setBaselineNoteStore((prev) => {
        const copy = { ...prev };
        delete copy[session.id];
        return copy;
      });

      if (deleteGlobal) {
        try {
          const isoDate =
            session.parsedDate instanceof Date && !isNaN(session.parsedDate.getTime())
              ? formatLocalDateToISO(session.parsedDate)
              : toISODateString(session.dateFormatted);
          await deleteTeachingAdjustment(undefined, session.lecturerUser, isoDate, session.className);
          await Promise.all([refreshAdjustments(), refreshReportsList()]);
          showToast(`Đã xóa mềm ca COD và gỡ điều chỉnh hệ thống của ${session.className}`, 'info');
          return;
        } catch (e) {
          console.warn('Error deleting global adjustment:', e);
        }
      }

      showToast(`Đã xóa mềm ca tăng tiết COD (${session.className}) trên Supabase`, 'info');
    },
    [showToast, refreshAdjustments, refreshReportsList]
  );

  // Add or Edit Manual COD Session directly in Supabase
  const handleSaveManualSession = useCallback(
    async (input: ManualSessionInput): Promise<{ success: boolean; error?: string }> => {
      const isDateInActiveRange =
        (!filter.fromDate || input.session_date >= filter.fromDate) &&
        (!filter.toDate || input.session_date <= filter.toDate);

      if (input.manualSessionId) {
        const res = await updateManualSession(input.manualSessionId, {
          lecturer_local_user: input.lecturer_local_user,
          session_date: input.session_date,
          class_name: input.class_name,
          slots: input.slots,
          overtime_hours: input.overtime_hours,
          note: input.note,
        });

        if (!res.success || !res.session) {
          return { success: false, error: res.error || 'Không thể cập nhật ca thủ công' };
        }

        const updatedSession = res.session;
        setManualSessions((prev) => {
          const withoutTarget = prev.filter(
            (s) => s.id !== updatedSession.id && s.manualSessionId !== input.manualSessionId
          );
          return isDateInActiveRange ? [...withoutTarget, updatedSession] : withoutTarget;
        });

        const keysToClear = [updatedSession.id, input.localSessionId].filter(Boolean) as string[];
        setOvertimeStore((prev) => {
          const copy = { ...prev };
          keysToClear.forEach((k) => delete copy[k]);
          return copy;
        });
        setNoteStore((prev) => {
          const copy = { ...prev };
          keysToClear.forEach((k) => delete copy[k]);
          return copy;
        });
        setBaselineOvertimeStore((prev) => {
          const copy = { ...prev };
          keysToClear.forEach((k) => delete copy[k]);
          return copy;
        });
        setBaselineNoteStore((prev) => {
          const copy = { ...prev };
          keysToClear.forEach((k) => delete copy[k]);
          return copy;
        });

        showToast(
          isDateInActiveRange
            ? `Đã cập nhật ca COD (${input.overtime_hours}h) cho lớp ${input.class_name} trên Supabase`
            : `Đã cập nhật ca COD sang ngày ${formatDisplayDateVN(input.session_date)} trên Supabase`
        );
        return { success: true };
      }

      const res = await createManualSession({
        lecturer_local_user: input.lecturer_local_user,
        session_date: input.session_date,
        class_name: input.class_name,
        slots: input.slots,
        overtime_hours: input.overtime_hours,
        note: input.note,
      });

      if (!res.success || !res.session) {
        return { success: false, error: res.error || 'Không thể lưu ca thủ công lên Supabase' };
      }

      const createdSession = res.session;
      setManualSessions((prev) => {
        const filtered = input.localSessionId
          ? prev.filter((s) => s.id !== input.localSessionId)
          : prev;
        return isDateInActiveRange ? [...filtered, createdSession] : filtered;
      });

      if (input.localSessionId) {
        const oldKey = input.localSessionId;
        setOvertimeStore((prev) => {
          const copy = { ...prev };
          delete copy[oldKey];
          return copy;
        });
        setNoteStore((prev) => {
          const copy = { ...prev };
          delete copy[oldKey];
          return copy;
        });
        setBaselineOvertimeStore((prev) => {
          const copy = { ...prev };
          delete copy[oldKey];
          return copy;
        });
        setBaselineNoteStore((prev) => {
          const copy = { ...prev };
          delete copy[oldKey];
          return copy;
        });
      }

      showToast(
        isDateInActiveRange
          ? `Đã lưu ca tăng tiết COD (${input.overtime_hours}h) cho lớp ${input.class_name} lên Supabase`
          : `Đã lưu ca COD ngày ${formatDisplayDateVN(input.session_date)} lên Supabase (nằm ngoài khoảng lọc hiện tại)`,
        isDateInActiveRange ? 'success' : 'info'
      );
      return { success: true };
    },
    [filter.fromDate, filter.toDate, showToast]
  );

  // Inline blur persistence for persisted manual COD sessions
  const handlePersistManualSessionInline = useCallback(
    async (session: TeachingSession, overtimeHours: number, note: string) => {
      if (!session.manualSessionId) return;
      const cleanNote = note.trim();
      const origOt = Number(session.overtimeHours) || 0;
      const origNote = (session.note || '').trim();
      if (Math.abs(overtimeHours - origOt) <= 0.001 && cleanNote === origNote) {
        return;
      }

      const res = await updateManualSession(session.manualSessionId, {
        overtime_hours: Math.max(0, overtimeHours),
        note: cleanNote,
      });

      if (res.success && res.session) {
        const updated = res.session;
        setManualSessions((prev) =>
          prev.map((m) => (m.manualSessionId === session.manualSessionId ? updated : m))
        );
        setOvertimeStore((prev) => {
          const copy = { ...prev };
          delete copy[session.id];
          return copy;
        });
        setNoteStore((prev) => {
          const copy = { ...prev };
          delete copy[session.id];
          return copy;
        });
        setBaselineOvertimeStore((prev) => {
          const copy = { ...prev };
          delete copy[session.id];
          return copy;
        });
        setBaselineNoteStore((prev) => {
          const copy = { ...prev };
          delete copy[session.id];
          return copy;
        });
        showToast(`Đã lưu thay đổi ca thủ công (${overtimeHours}h) lên Supabase`, 'success');
      } else {
        showToast(`Lỗi lưu ca thủ công: ${res.error || 'Không xác định'}`, 'error');
      }
    },
    [showToast]
  );

  // Save Report Handler
  const handleSaveReport = async (): Promise<boolean> => {
    if (!filter.reportName.trim()) {
      showToast('Vui lòng nhập Tên biên bản báo cáo trước khi lưu', 'error');
      return false;
    }
    if (!filter.fromDate || !filter.toDate) {
      showToast('Vui lòng chọn khoảng thời gian (Từ ngày – Đến ngày)', 'error');
      return false;
    }

    setIsSavingReport(true);
    try {
      const allReportSessions: TeachingSession[] = [];
      calculationResult.lecturers.forEach((l) => {
        (l.allSessions || l.sessions).forEach((s) => {
          allReportSessions.push({
            ...s,
            overtimeHours: overtimeStore[s.id] ?? s.overtimeHours,
            note: noteStore[s.id] ?? s.note ?? '',
            isExcluded: Boolean(s.isExcluded),
          });
        });
      });

      let derivedYear = filter.year;
      if (!derivedYear) {
        const foundSched = schedules.find((s) => s.year);
        derivedYear = foundSched?.year
          ? Number(foundSched.year)
          : filter.fromDate
            ? new Date(filter.fromDate).getFullYear()
            : 2026;
      }

      let derivedSemester = filter.semester;
      if (!derivedSemester) {
        const foundSched = schedules.find((s) => s.semester);
        if (foundSched?.semester) {
          derivedSemester = foundSched.semester;
        } else {
          const m = filter.fromDate ? new Date(filter.fromDate).getMonth() + 1 : 10;
          derivedSemester = m <= 4 ? 'Spring' : m <= 8 ? 'Summer' : 'Fall';
        }
      }

      let derivedHalf = filter.half;
      if (!derivedHalf) {
        const foundSched = schedules.find((s) => s.half);
        derivedHalf = foundSched?.half || 'Không chia Half';
      }

      const reportPayload = {
        name: filter.reportName.trim(),
        from_date: filter.fromDate,
        to_date: filter.toDate,
        semester: derivedSemester,
        year: derivedYear,
        half: derivedHalf,
        filters: {
          ...filter,
          semester: derivedSemester,
          year: derivedYear,
          half: derivedHalf,
        },
        signatures: {
          academicOfficer: filter.academicOfficer,
          facultyHead: filter.facultyHead,
          facultyHeads: filter.facultyHeads || [],
          headOfAcademic: filter.headOfAcademic,
          documentDate: filter.documentDate,
          showAcademicOfficer: filter.showAcademicOfficer ?? true,
          showFacultyHead: filter.showFacultyHead ?? false,
          showHeadOfAcademic: filter.showHeadOfAcademic ?? true,
        },
        status: 'draft' as const,
      };

      const res = await saveTeachingReport(
        reportPayload,
        allReportSessions,
        editingReportId || undefined
      );

      if (res.success && res.isCloud) {
        showToast('Đã lưu biên bản thành công vào cơ sở dữ liệu Supabase!', 'success');
        setBaselineOvertimeStore({ ...overtimeStore });
        setBaselineNoteStore({ ...noteStore });
        void refreshReportsList();
        void refreshAdjustments();
        setEditingReportId(res.reportId);
        return true;
      } else {
        showToast(`Lưu Supabase thất bại: ${res.error || 'Không thể lưu lên Cloud'}`, 'error');
        return false;
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Không xác định';
      showToast(`Lỗi khi lưu báo cáo: ${msg}`, 'error');
      return false;
    } finally {
      setIsSavingReport(false);
    }
  };

  // Load Report for Editing
  const handleEditReport = async (reportId: string) => {
    setIsLoadingData(true);
    try {
      const details = await loadReportDetails(reportId);
      if (!details) {
        showToast('Không tìm thấy dữ liệu chi tiết của báo cáo này', 'error');
        return;
      }

      let parsedFacultyHeads = details.report.signatures?.facultyHeads;
      if (!parsedFacultyHeads || !Array.isArray(parsedFacultyHeads) || parsedFacultyHeads.length === 0) {
        if (details.report.signatures?.facultyHead) {
          parsedFacultyHeads = [
            {
              name: details.report.signatures.facultyHead,
              showSignature: details.report.signatures.showFacultyHead ?? false,
            },
          ];
        } else {
          parsedFacultyHeads = [];
        }
      }

      if (details.report.from_date !== filter.fromDate || details.report.to_date !== filter.toDate) {
        skipNextManualLoadRef.current = true;
      }

      setFilter({
        reportName: details.report.name,
        semester: details.report.semester || undefined,
        year: details.report.year || undefined,
        half: details.report.half || undefined,
        fromDate: details.report.from_date,
        toDate: details.report.to_date,
        selectedClasses: details.report.filters?.selectedClasses || [],
        selectedLecturers: details.report.filters?.selectedLecturers || [],
        academicOfficer: details.report.signatures?.academicOfficer || filter.academicOfficer,
        facultyHead: details.report.signatures?.facultyHead || filter.facultyHead,
        facultyHeads: parsedFacultyHeads,
        headOfAcademic: details.report.signatures?.headOfAcademic || filter.headOfAcademic,
        documentDate: details.report.signatures?.documentDate || filter.documentDate,
        showAcademicOfficer:
          details.report.signatures?.showAcademicOfficer !== undefined
            ? details.report.signatures.showAcademicOfficer
            : true,
        showFacultyHead:
          details.report.signatures?.showFacultyHead !== undefined
            ? details.report.signatures.showFacultyHead
            : false,
        showHeadOfAcademic:
          details.report.signatures?.showHeadOfAcademic !== undefined
            ? details.report.signatures.showHeadOfAcademic
            : true,
      });

      setOvertimeStore(details.overtimeStore);
      setNoteStore(details.noteStore);
      setBaselineOvertimeStore({ ...details.overtimeStore });
      setBaselineNoteStore({ ...details.noteStore });
      setManualSessions(details.manualSessions);
      setExcludedStore(details.excludedStore || {});
      setEditingReportId(reportId);
      setReconciliationResult(null);

      if (details.report.status === 'final') {
        setSavedFinalSnapshot({
          report: details.report,
          sessions: details.sessions,
        });
      } else {
        setSavedFinalSnapshot(null);
      }

      setIsReportGenerated(true);
      setActiveTab('calculator');
      showToast(`Đã nạp báo cáo "${details.report.name}" vào trình chỉnh sửa`, 'info');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Không xác định';
      showToast(`Lỗi khi tải báo cáo: ${msg}`, 'error');
    } finally {
      setIsLoadingData(false);
    }
  };

  const handleViewReport = (reportId: string) => {
    void handleEditReport(reportId);
  };

  const handleDeleteReport = async (reportId: string) => {
    const ok = await deleteTeachingReport(reportId);
    if (ok) {
      showToast('Đã xóa biên bản báo cáo', 'info');
      void refreshReportsList();
      if (editingReportId === reportId) {
        setEditingReportId(null);
      }
    } else {
      showToast('Không thể xóa báo cáo này', 'error');
    }
  };

  const handleToggleReportStatus = async (reportId: string, currentStatus: 'draft' | 'final') => {
    const nextStatus = currentStatus === 'draft' ? 'final' : 'draft';
    const res = await updateReportStatus(reportId, nextStatus);
    if (res.success) {
      showToast(
        nextStatus === 'final'
          ? 'Đã chốt biên bản báo cáo (Chính thức) trên Cloud'
          : 'Đã chuyển biên bản về trạng thái Bản nháp (Draft)',
        'info'
      );
      void refreshReportsList();
    } else {
      showToast(`Cập nhật trạng thái thất bại: ${res.error || 'Lỗi không xác định'}`, 'error');
    }
  };

  const handleDuplicateReport = async (rep: TeachingReportRecord) => {
    const details = await loadReportDetails(rep.id);
    if (details) {
      const clonedPayload = {
        name: `Bản sao - ${rep.name}`,
        from_date: rep.from_date,
        to_date: rep.to_date,
        semester: rep.semester || undefined,
        year: rep.year || undefined,
        half: rep.half || undefined,
        filters: rep.filters,
        signatures: {
          academicOfficer: rep.signatures?.academicOfficer || '',
          facultyHead: rep.signatures?.facultyHead || '',
          facultyHeads:
            rep.signatures?.facultyHeads ||
            (rep.signatures?.facultyHead
              ? [{ name: rep.signatures.facultyHead, showSignature: rep.signatures.showFacultyHead ?? false }]
              : []),
          headOfAcademic: rep.signatures?.headOfAcademic || '',
          documentDate: rep.signatures?.documentDate || '',
          showAcademicOfficer: rep.signatures?.showAcademicOfficer ?? true,
          showFacultyHead: rep.signatures?.showFacultyHead ?? false,
          showHeadOfAcademic: rep.signatures?.showHeadOfAcademic ?? true,
        },
        status: 'draft' as const,
      };

      const res = await saveTeachingReport(clonedPayload, details.sessions);
      if (res.success && res.isCloud) {
        showToast('Đã nhân bản báo cáo thành công lên Cloud', 'success');
        void refreshReportsList();
      } else {
        showToast(`Nhân bản thất bại: ${res.error || 'Lỗi Supabase'}`, 'error');
      }
    }
  };

  // Unsaved-changes confirmation guard wrapper
  const runWithUnsavedGuard = useCallback(
    (actionLabel: string, actionFn: () => void | Promise<void>) => {
      if (unsavedSummary.rowCount > 0) {
        setPendingGuardAction({ label: actionLabel, run: actionFn });
        return;
      }
      void actionFn();
    },
    [unsavedSummary.rowCount]
  );

  const handleSavePendingAndContinue = useCallback(async () => {
    if (!pendingGuardAction) return;
    setIsSavingPendingGuard(true);
    try {
      if (isReportGenerated && filter.reportName.trim() && !savedFinalSnapshot) {
        const ok = await handleSaveReport();
        if (!ok) {
          setIsSavingPendingGuard(false);
          return;
        }
      } else {
        const activeSessions = calculationResult.lecturers.flatMap((l) => l.sessions);
        const adjsToSave: TeachingAdjustment[] = [];
        for (const s of activeSessions) {
          if (s.isManual) continue;
          const hasOt =
            overtimeStore[s.id] !== undefined && overtimeStore[s.id] !== baselineOvertimeStore[s.id];
          const hasNote =
            noteStore[s.id] !== undefined && (noteStore[s.id] || '') !== (baselineNoteStore[s.id] || '');
          if (!hasOt && !hasNote) continue;

          const cleanUser = s.lecturerUser.toLowerCase().trim().split('@')[0];
          const isoDate =
            s.parsedDate instanceof Date && !isNaN(s.parsedDate.getTime())
              ? formatLocalDateToISO(s.parsedDate)
              : toISODateString(s.dateFormatted);
          adjsToSave.push({
            lecturer_local_user: cleanUser,
            session_date: isoDate,
            class_name: s.className.trim(),
            overtime_hours: Math.max(0, Number(overtimeStore[s.id] ?? s.overtimeHours) || 0),
            note: (noteStore[s.id] ?? s.note ?? '').trim() || null,
            updated_by: authUser?.id || null,
            updated_by_email: authUser?.email || null,
            updated_at: new Date().toISOString(),
          });
        }

        if (adjsToSave.length > 0) {
          const adjRes = await saveTeachingAdjustments(adjsToSave);
          if (!adjRes.success) {
            showToast(`Lưu thay đổi thất bại: ${adjRes.error || 'Lỗi Supabase'}`, 'error');
            setIsSavingPendingGuard(false);
            return;
          }
          await refreshAdjustments();
        }

        for (const s of activeSessions) {
          if (!s.isManual) continue;
          const hasOt =
            overtimeStore[s.id] !== undefined && overtimeStore[s.id] !== baselineOvertimeStore[s.id];
          const hasNote =
            noteStore[s.id] !== undefined && (noteStore[s.id] || '') !== (baselineNoteStore[s.id] || '');
          const otVal = Math.max(0, Number(overtimeStore[s.id] ?? s.overtimeHours) || 0);
          const noteVal = (noteStore[s.id] ?? s.note ?? '').trim();

          if (s.manualSessionId && (hasOt || hasNote)) {
            const upRes = await updateManualSession(s.manualSessionId, {
              overtime_hours: otVal,
              note: noteVal,
            });
            if (!upRes.success) {
              showToast(`Lưu ca thủ công thất bại: ${upRes.error || 'Lỗi Supabase'}`, 'error');
              setIsSavingPendingGuard(false);
              return;
            }
          } else if (!s.manualSessionId && !s.id.startsWith('manual_rep_')) {
            const isoDate =
              s.parsedDate instanceof Date && !isNaN(s.parsedDate.getTime())
                ? formatLocalDateToISO(s.parsedDate)
                : toISODateString(s.dateFormatted);
            const crRes = await createManualSession({
              lecturer_local_user: s.lecturerUser,
              session_date: isoDate,
              class_name: s.className,
              slots: s.slots,
              overtime_hours: otVal,
              note: noteVal,
            });
            if (!crRes.success) {
              showToast(`Lưu ca thủ công thất bại: ${crRes.error || 'Lỗi Supabase'}`, 'error');
              setIsSavingPendingGuard(false);
              return;
            }
          }
        }

        setBaselineOvertimeStore({ ...overtimeStore });
        setBaselineNoteStore({ ...noteStore });
        showToast('Đã lưu các thay đổi COD / ghi chú lên Supabase!', 'success');
      }

      const nextAction = pendingGuardAction.run;
      setPendingGuardAction(null);
      await nextAction();
    } finally {
      setIsSavingPendingGuard(false);
    }
  }, [
    pendingGuardAction,
    isReportGenerated,
    filter.reportName,
    savedFinalSnapshot,
    calculationResult,
    overtimeStore,
    noteStore,
    baselineOvertimeStore,
    baselineNoteStore,
    authUser,
    refreshAdjustments,
    showToast,
  ]);

  const executeNewReport = useCallback(async () => {
    setEditingReportId(null);
    setSavedFinalSnapshot(null);
    setIsReportGenerated(false);
    setImportedReport(null);
    setReconciliationResult(null);
    setFilter({
      ...DEFAULT_FILTER_SETTINGS,
      reportName: `Báo cáo giờ dạy ${formatDisplayDateVN(DEFAULT_FILTER_SETTINGS.fromDate)} – ${formatDisplayDateVN(DEFAULT_FILTER_SETTINGS.toDate)} (Mới)`,
    });
    setOvertimeStore({});
    setNoteStore({});
    setBaselineOvertimeStore({});
    setBaselineNoteStore({});
    setExcludedStore({});
    setActiveTab('calculator');
    await Promise.all([
      loadSchedules(DEFAULT_FILTER_SETTINGS.fromDate, DEFAULT_FILTER_SETTINGS.toDate),
      refreshAdjustments(),
    ]);
    showToast('Đã khởi tạo biểu mẫu biên bản tính giờ mới (đã nạp đầy đủ ca thủ công)', 'info');
  }, [loadSchedules, refreshAdjustments, showToast]);

  const handleNewReport = useCallback(() => {
    runWithUnsavedGuard('Tạo báo cáo mới', executeNewReport);
  }, [runWithUnsavedGuard, executeNewReport]);

  const handleRequestDateRangeChange = useCallback(
    (nextFromDate: string, nextToDate: string) => {
      if (nextFromDate === filter.fromDate && nextToDate === filter.toDate) return;
      runWithUnsavedGuard('Đổi khoảng ngày thống kê', () => {
        setReconciliationResult(null);
        setFilter((prev) => ({
          ...prev,
          fromDate: nextFromDate,
          toDate: nextToDate,
        }));
      });
    },
    [filter.fromDate, filter.toDate, runWithUnsavedGuard]
  );

  const handleGuardedRefresh = useCallback(() => {
    runWithUnsavedGuard('Làm mới dữ liệu từ Supabase', () => loadSchedules());
  }, [runWithUnsavedGuard, loadSchedules]);

  const handleRecalculateFinalReport = useCallback(() => {
    setSavedFinalSnapshot(null);
    showToast('Đã tính lại toàn bộ số liệu báo cáo theo lịch và điều chỉnh COD mới nhất.', 'info');
  }, [showToast]);

  const handleGenerateReport = useCallback(async () => {
    if (!filter.reportName.trim()) {
      showToast('Vui lòng nhập Tên biên bản báo cáo *', 'error');
      return;
    }
    if (!filter.fromDate || !filter.toDate) {
      showToast('Vui lòng chọn khoảng thời gian (Từ ngày – Đến ngày) *', 'error');
      return;
    }
    setIsReportGenerated(true);
    setReconciliationResult(null);

    const matchingReports = reports
      .filter(
        (r) =>
          r.from_date === filter.fromDate &&
          r.to_date === filter.toDate &&
          r.id !== editingReportId
      )
      .sort((a, b) => {
        const ta = new Date(a.updated_at || a.created_at || 0).getTime();
        const tb = new Date(b.updated_at || b.created_at || 0).getTime();
        return tb - ta;
      });

    if (matchingReports.length > 0) {
      const prevRep = matchingReports[0];
      try {
        const prevDetails = await loadReportDetails(prevRep.id);
        if (prevDetails) {
          const currentCalc =
            savedFinalSnapshot && savedFinalSnapshot.report.status === 'final'
              ? buildSnapshotCalculationResult(
                  savedFinalSnapshot.report,
                  savedFinalSnapshot.sessions,
                  lecturers
                )
              : calculateTeachingHours(
                  schedules,
                  lecturers,
                  filter,
                  overtimeStore,
                  manualSessions,
                  noteStore,
                  adjustmentsMap,
                  excludedStore,
                  deductionsMap
                );
          const currentSessions = currentCalc.lecturers.flatMap((l) => l.sessions);
          const recon = reconcileReportCodWithPrevious(
            currentSessions,
            prevDetails.sessions,
            prevRep
          );
          setReconciliationResult(recon);
          if (!recon.isMatch) {
            showToast(
              `Cảnh báo đối chiếu COD: Tổng hiện tại (${recon.currentTotalCod}h) khác báo cáo "${prevRep.name}" (${recon.previousTotalCod}h)`,
              'error'
            );
            return;
          }
        }
      } catch (e) {
        console.warn('Could not reconcile COD with previous report:', e);
      }
    }

    showToast('Đã tính toán và hiển thị biên bản giờ dạy chi tiết!', 'success');
  }, [
    filter,
    reports,
    editingReportId,
    savedFinalSnapshot,
    schedules,
    lecturers,
    overtimeStore,
    manualSessions,
    noteStore,
    adjustmentsMap,
    excludedStore,
    deductionsMap,
    showToast,
  ]);

  const handleResetReportToForm = useCallback(() => {
    setIsReportGenerated(false);
    setReconciliationResult(null);
    showToast('Đã chuyển về biểu mẫu bộ lọc khởi tạo', 'info');
  }, [showToast]);

  // Global COD Adjustments Handlers
  const handleSaveAdjustment = useCallback(
    async (adj: TeachingAdjustment): Promise<{ success: boolean; error?: string }> => {
      try {
        const res = await upsertSingleTeachingAdjustment({
          ...adj,
          updated_by: authUser?.id,
          updated_by_email: authUser?.email,
        });
        if (res.success) {
          showToast(`Đã lưu giờ COD cho GV ${adj.lecturer_local_user} (${adj.overtime_hours}h)`);
          await Promise.all([refreshAdjustments(), refreshReportsList()]);
          return { success: true };
        } else {
          showToast(`Lỗi khi lưu giờ COD: ${res.error}`, 'error');
          return { success: false, error: res.error };
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Không thể lưu';
        showToast(`Lỗi: ${msg}`, 'error');
        return { success: false, error: msg };
      }
    },
    [authUser, showToast, refreshAdjustments, refreshReportsList]
  );

  const handleDeleteAdjustment = useCallback(
    async (
      id?: string,
      lecturerUser?: string,
      sessionDate?: string,
      className?: string
    ): Promise<{ success: boolean; error?: string }> => {
      try {
        const res = await deleteTeachingAdjustment(id, lecturerUser, sessionDate, className);
        if (res.success) {
          showToast('Đã xóa điều chỉnh COD thành công', 'info');
          await Promise.all([refreshAdjustments(), refreshReportsList()]);
          return { success: true };
        } else {
          showToast(`Lỗi khi xóa: ${res.error}`, 'error');
          return { success: false, error: res.error };
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Không thể xóa';
        showToast(`Lỗi: ${msg}`, 'error');
        return { success: false, error: msg };
      }
    },
    [showToast, refreshAdjustments, refreshReportsList]
  );

  // Global Deductions Handlers
  const handleSaveDeduction = useCallback(
    async (ded: TeachingDeduction): Promise<{ success: boolean; error?: string }> => {
      try {
        const res = await upsertSingleTeachingDeduction({
          ...ded,
          updated_by: authUser?.id,
          updated_by_email: authUser?.email,
        });
        if (res.success) {
          showToast(`Đã lưu trừ giờ cho GV ${ded.lecturer_local_user} (-${ded.official_hours}h)`);
          await Promise.all([refreshDeductions(), refreshReportsList()]);
          return { success: true };
        } else {
          showToast(`Lỗi khi lưu ca trừ giờ: ${res.error}`, 'error');
          return { success: false, error: res.error };
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Không thể lưu';
        showToast(`Lỗi: ${msg}`, 'error');
        return { success: false, error: msg };
      }
    },
    [authUser, showToast, refreshDeductions, refreshReportsList]
  );

  const handleDeleteDeduction = useCallback(
    async (
      id?: string,
      lecturerUser?: string,
      sessionDate?: string,
      className?: string
    ): Promise<{ success: boolean; error?: string }> => {
      try {
        const res = await deleteTeachingDeduction(id, lecturerUser, sessionDate, className);
        if (res.success) {
          if (lecturerUser && sessionDate && className) {
            const cleanUser = lecturerUser.toLowerCase().trim().split('@')[0];
            const dateIso = toISODateString(sessionDate);
            const altKey = `${cleanUser}_${dateIso}_${className}`;
            const dedKey = makeDeductionKey(cleanUser, dateIso, className);
            setExcludedStore((prev) => ({
              ...prev,
              [altKey]: false,
              [dedKey]: false,
            }));
          }
          showToast('Đã khôi phục ca dạy trở lại tính giờ chính thức', 'success');
          await Promise.all([refreshDeductions(), refreshReportsList()]);
          return { success: true };
        } else {
          showToast(`Lỗi khi khôi phục: ${res.error}`, 'error');
          return { success: false, error: res.error };
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Không thể khôi phục';
        showToast(`Lỗi: ${msg}`, 'error');
        return { success: false, error: msg };
      }
    },
    [showToast, refreshDeductions, refreshReportsList]
  );

  const handleAcceptReportUpdate = useCallback(
    async (reportId: string) => {
      try {
        const res = await acceptReportUpdate(reportId);
        if (res.success) {
          showToast('Đã đồng bộ giờ COD và ghi chú mới nhất vào biên bản!', 'success');
          await refreshReportsList();
          if (editingReportId === reportId) {
            await handleEditReport(reportId);
          }
        } else {
          showToast(`Lỗi cập nhật: ${res.error}`, 'error');
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Không thể cập nhật';
        showToast(`Lỗi: ${msg}`, 'error');
      }
    },
    [editingReportId, showToast, refreshReportsList]
  );

  // Print & PDF
  const handlePrint = () => {
    window.print();
  };

  const handleSavePDF = () => {
    window.print();
  };

  const handleExportExcel = () => {
    if (calculationResult.lecturers.length === 0) {
      showToast('Chưa có dữ liệu giờ dạy để xuất. Vui lòng tạo báo cáo trước.', 'error');
      return;
    }
    const fileName = exportReportExcel(
      calculationResult,
      filter,
      overtimeStore,
      noteStore,
      dataSourceLabel
    );
    showToast(`Đã xuất file ${fileName}`);
  };

  // Re-import a report exported earlier (.xlsx)
  const handleImportReport = async (file: File) => {
    const imp = await importReportExcel(file);
    if (!imp.success) {
      showToast(imp.error || 'Không thể nhập file báo cáo', 'error');
      return;
    }
    if (imp.filter.fromDate !== filter.fromDate || imp.filter.toDate !== filter.toDate) {
      skipNextManualLoadRef.current = true;
    }
    setFilter((prev) => ({ ...prev, ...imp.filter }));
    setOvertimeStore(imp.overtimeStore);
    setNoteStore(imp.noteStore);
    setBaselineOvertimeStore({ ...imp.overtimeStore });
    setBaselineNoteStore({ ...imp.noteStore });
    setManualSessions(imp.manualSessions);
    setExcludedStore({});
    setSavedFinalSnapshot(null);
    setEditingReportId(null);
    setReconciliationResult(null);
    setImportedReport(imp);
    setIsReportGenerated(true);
    setActiveTab('calculator');
    const warn = imp.warnings.length ? ` (${imp.warnings.length} cảnh báo)` : '';
    showToast(
      `Đã nhập "${file.name}": ${imp.importedLecturers.length} giảng viên${warn}`,
      imp.warnings.length ? 'info' : 'success'
    );
  };

  const handleImportInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      void handleImportReport(file);
    }
  };

  // Official hours of the imported report vs. current Supabase schedules
  const reportComparison = useMemo(() => {
    if (!importedReport || isLoadingData) return null;
    return compareReportWithDatabase(
      importedReport.importedLecturers,
      schedules,
      lecturers,
      filter,
      {
        excludedStore,
        deductionsMap,
      }
    );
  }, [importedReport, isLoadingData, schedules, lecturers, filter, excludedStore, deductionsMap]);

  return (
    <div className="space-y-5 lecturer-report-workspace">
      <PageHeaderBanner
        section="Lecturer & QA"
        tab="Lecturer report"
        tone="indigo"
        className="no-print"
        title="Báo cáo giờ giảng & đối soát chấm công"
        meta={reports.length > 0 ? `${reports.length} báo cáo đã lưu` : undefined}
        description="Tính giờ giảng, quản lý COD/deduct, nhập xuất báo cáo Excel và xem trước bản in A4 chuẩn hóa."
      />

      {/* Sub-navigation bar & direct .xlsx report import */}
      <div className="bg-surface border border-border-hairline rounded-[var(--radius-lg)] px-3.5 py-2.5 shadow-(--shadow-card) flex flex-wrap items-center justify-between gap-3 no-print">
        <div
          className="inline-flex flex-wrap items-center gap-1 bg-surface-subtle/80 p-1 rounded-[var(--radius-md)] border border-border-hairline/70"
          role="tablist"
          aria-label="Lecturer report sections"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'calculator'}
            onClick={() => setActiveTab('calculator')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
              activeTab === 'calculator'
                ? 'bg-brand-red text-white shadow-xs'
                : 'text-ink-secondary hover:bg-surface hover:text-ink-primary'
            }`}
          >
            <Calculator className="w-3.5 h-3.5" />
            <span>Timekeeping</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'reports'}
            onClick={() => setActiveTab('reports')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
              activeTab === 'reports'
                ? 'bg-brand-red text-white shadow-xs'
                : 'text-ink-secondary hover:bg-surface hover:text-ink-primary'
            }`}
          >
            <FolderKanban className="w-3.5 h-3.5" />
            <span>Reports</span>
            {reports.length > 0 && (
              <span
                className={`px-1.5 py-0.5 rounded-sm text-[10px] font-mono tabular-nums leading-none ${
                  activeTab === 'reports'
                    ? 'bg-white/20 text-white'
                    : 'bg-surface text-ink-muted border border-border-hairline'
                }`}
              >
                {reports.length}
              </span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'cod'}
            onClick={() => setActiveTab('cod')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
              activeTab === 'cod'
                ? 'bg-brand-red text-white shadow-xs'
                : 'text-ink-secondary hover:bg-surface hover:text-ink-primary'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span>COD</span>
            {adjustments.length > 0 && (
              <span
                className={`px-1.5 py-0.5 rounded-sm text-[10px] font-mono tabular-nums leading-none ${
                  activeTab === 'cod'
                    ? 'bg-white/20 text-white'
                    : 'bg-status-warning-bg text-status-warning border border-status-warning-border'
                }`}
              >
                {adjustments.length}
              </span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'deduct'}
            onClick={() => setActiveTab('deduct')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
              activeTab === 'deduct'
                ? 'bg-brand-red text-white shadow-xs'
                : 'text-ink-secondary hover:bg-surface hover:text-ink-primary'
            }`}
          >
            <MinusCircle className="w-3.5 h-3.5" />
            <span>Deduct</span>
            {deductions.length > 0 && (
              <span
                className={`px-1.5 py-0.5 rounded-sm text-[10px] font-mono tabular-nums leading-none ${
                  activeTab === 'deduct'
                    ? 'bg-white/20 text-white'
                    : 'bg-status-failed-bg text-status-failed border border-status-failed-border'
                }`}
              >
                {deductions.length}
              </span>
            )}
          </button>
        </div>

        <div className="flex items-center gap-2">
          <input
            ref={reportImportInputRef}
            type="file"
            accept=".xlsx,.xls"
            onChange={handleImportInputChange}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => reportImportInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-navy bg-status-studying-bg hover:bg-sky-100 px-3 py-2 rounded-[var(--radius-md)] border border-status-studying-border transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title="Nhập lại file .xlsx báo cáo giờ dạy đã xuất để chỉnh sửa hoặc đối chiếu Supabase"
          >
            <FileUp className="w-3.5 h-3.5" />
            <span>Import .xlsx</span>
          </button>
        </div>
      </div>

      {/* Toast Notification */}
      {toast && (
        <div className="fixed top-6 right-6 z-50 animate-fadeIn no-print">
          <div
            className={`px-4 py-3 rounded-xl shadow-lg border flex items-center gap-3 text-xs font-semibold ${
              toast.type === 'success'
                ? 'bg-emerald-900 text-white border-emerald-700'
                : toast.type === 'error'
                  ? 'bg-rose-900 text-white border-rose-700'
                  : 'bg-slate-900 text-white border-slate-700'
            }`}
          >
            {toast.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : toast.type === 'error' ? (
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            ) : (
              <Info className="w-4 h-4 text-blue-400 shrink-0" />
            )}
            <span>{toast.message}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="text-white/60 hover:text-white ml-2 cursor-pointer"
              aria-label="Đóng thông báo"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* TAB 1: CHẤM CÔNG */}
      {activeTab === 'calculator' && (
        <div className="space-y-5">
          {editingReportId && (
            <div className="bg-status-studying-bg border border-status-studying-border rounded-[var(--radius-lg)] px-4 py-2.5 flex items-center justify-between gap-3 text-xs text-brand-navy shadow-(--shadow-card) no-print">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-2 h-2 rounded-full bg-brand-navy shrink-0" />
                <span className="truncate">
                  Đang chỉnh sửa: <strong className="font-bold">{filter.reportName}</strong>{' '}
                  <span className="font-mono text-[11px] text-ink-secondary">
                    ({editingReportId.substring(0, 12)})
                  </span>
                </span>
              </div>
              <button
                type="button"
                onClick={handleNewReport}
                className="px-2.5 py-1 rounded-[var(--radius-sm)] bg-surface border border-status-studying-border text-brand-navy hover:bg-sky-100 font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                New Report
              </button>
            </div>
          )}

          <FilterBar
            filter={filter}
            setFilter={setFilter}
            schedules={schedules}
            manualSessions={manualSessions}
            lecturers={lecturers}
            isLoadingData={isLoadingData}
            dataSourceLabel={dataSourceLabel}
            onRefreshData={handleGuardedRefresh}
            onRequestDateRangeChange={handleRequestDateRangeChange}
            onOpenAddSession={() => {
              setEditingManualSession(null);
              setAddSessionDefaultLecturer('');
              setIsAddSessionModalOpen(true);
            }}
            isReportGenerated={isReportGenerated}
            onGenerateReport={handleGenerateReport}
            onResetReport={handleResetReportToForm}
          />

          {isReportGenerated && reconciliationResult && (
            <CodReconciliationBanner
              reconciliation={reconciliationResult}
              onClose={() => setReconciliationResult(null)}
            />
          )}

          {importedReport && isReportGenerated && (
            <ComparisonPanel
              comparison={reportComparison}
              onClose={() => setImportedReport(null)}
            />
          )}

          {isReportGenerated &&
            (isLoadingData ? (
              <div className="bg-surface rounded-[var(--radius-lg)] border border-border-hairline p-12 text-center space-y-3 shadow-(--shadow-card) no-print">
                <div className="w-8 h-8 border-3 border-brand-red border-t-transparent rounded-full animate-spin mx-auto" />
                <div className="text-xs font-semibold text-ink-secondary">
                  Đang tải và tính toán dữ liệu giờ dạy từ Supabase...
                </div>
              </div>
            ) : (
              <TeachingHoursDocument
                result={calculationResult}
                filter={filter}
                overtimeStore={overtimeStore}
                noteStore={noteStore}
                onUpdateOvertime={handleUpdateOvertime}
                onUpdateNote={handleUpdateNote}
                onDeleteSession={handleDeleteSession}
                onExcludeSession={handleExcludeSession}
                onRestoreSession={handleRestoreSession}
                onRestoreAllForLecturer={handleRestoreAllForLecturer}
                onDeleteManualSession={handleDeleteManualSession}
                onEditManualSession={(session) => {
                  setEditingManualSession(session);
                  setAddSessionDefaultLecturer(session.lecturerUser);
                  setIsAddSessionModalOpen(true);
                }}
                onPersistManualSessionInline={handlePersistManualSessionInline}
                onOpenAddSessionForLecturer={(localUser) => {
                  setEditingManualSession(null);
                  setAddSessionDefaultLecturer(localUser);
                  setIsAddSessionModalOpen(true);
                }}
                onPrint={handlePrint}
                onSavePDF={handleSavePDF}
                onExportExcel={handleExportExcel}
                onSaveReport={handleSaveReport}
                isSaving={isSavingReport}
                isFinalReport={Boolean(
                  savedFinalSnapshot && savedFinalSnapshot.report.status === 'final'
                )}
                onRecalculate={handleRecalculateFinalReport}
                unsavedChangesCount={unsavedSummary.rowCount}
              />
            ))}
        </div>
      )}

      {/* TAB 2: QUẢN TRỊ BÁO CÁO */}
      {activeTab === 'reports' && (
        <ReportManagement
          reports={reports}
          isLoading={isLoadingReports}
          onRefresh={refreshReportsList}
          onEditReport={handleEditReport}
          onViewReport={handleViewReport}
          onDeleteReport={handleDeleteReport}
          onToggleStatus={handleToggleReportStatus}
          onDuplicateReport={handleDuplicateReport}
          onNewReport={handleNewReport}
          onAcceptReportUpdate={handleAcceptReportUpdate}
        />
      )}

      {/* TAB 3: COD REPORT */}
      {activeTab === 'cod' && (
        <CodManagement
          adjustments={adjustments}
          lecturers={lecturers}
          classes={cross.allClasses}
          isLoading={isLoadingData}
          onRefresh={refreshAdjustments}
          onSaveAdjustment={handleSaveAdjustment}
          onDeleteAdjustment={handleDeleteAdjustment}
          currentUserEmail={authUser?.email}
        />
      )}

      {/* TAB 4: DEDUCT REPORT */}
      {activeTab === 'deduct' && (
        <DeductManagement
          deductions={deductions}
          lecturers={lecturers}
          classes={cross.allClasses}
          isLoading={isLoadingDeductions}
          onRefresh={refreshDeductions}
          onSaveDeduction={handleSaveDeduction}
          onDeleteDeduction={handleDeleteDeduction}
          currentUserEmail={authUser?.email}
        />
      )}

      {/* Add / Edit Manual COD Session Modal */}
      <AddSessionModal
        isOpen={isAddSessionModalOpen}
        onClose={() => {
          setIsAddSessionModalOpen(false);
          setEditingManualSession(null);
        }}
        availableLecturers={cross.allLecturers}
        availableClasses={cross.allClasses}
        defaultLecturer={addSessionDefaultLecturer}
        filterFromDate={filter.fromDate}
        filterToDate={filter.toDate}
        editingSession={editingManualSession}
        onSaveManualSession={handleSaveManualSession}
        adjustmentsMap={adjustmentsMap}
      />

      {/* Unsaved Changes Confirmation Modal */}
      <UnsavedChangesModal
        isOpen={Boolean(pendingGuardAction)}
        actionLabel={pendingGuardAction?.label || ''}
        summary={unsavedSummary}
        isSaving={isSavingPendingGuard}
        onSaveAndContinue={handleSavePendingAndContinue}
        onCancel={() => setPendingGuardAction(null)}
      />
    </div>
  );
};
