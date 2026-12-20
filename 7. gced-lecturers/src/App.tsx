/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { GcedAuthGate, useGcedAuth } from './components/gcedLecturer/GcedAuthGate';
import { GcedSidebar } from './components/gcedLecturer/GcedSidebar';
import { GcedHeader } from './components/gcedLecturer/GcedHeader';
import { GcedOverviewView, ClassReportProgressSummary } from './components/gcedLecturer/GcedOverviewView';
import { ScheduleCalendarView } from './components/gcedLecturer/ScheduleCalendarView';
import { StudentWeeklyReportView } from './components/gcedLecturer/StudentWeeklyReportView';
import { ClassWeeklyReportView } from './components/gcedLecturer/ClassWeeklyReportView';
import { LecturerAttendanceView } from './components/gcedLecturer/LecturerAttendanceView';
import { TutoringBookingView } from './components/gcedLecturer/TutoringBookingView';
import { CodBookingView } from './components/gcedLecturer/CodBookingView';
import { TeachingHoursConfirmView } from './components/gcedLecturer/TeachingHoursConfirmView';
import { ProjectLogisticsView } from './components/gcedLecturer/ProjectLogisticsView';
import { SqlSetupModal } from './components/gcedLecturer/SqlSetupModal';
import {
  CodBookingRecord,
  GcedClassInfo,
  GcedLecturerProfile,
  GcedScheduleItem,
  GcedTermOption,
  LogisticsRequestRecord,
  PersonalTeachingReportSummary,
  PortalTabId,
  TableSyncState,
  TutoringBookingRecord,
} from './types/gcedPortal';
import {
  fetchCodBookings,
  fetchLogisticsRequests,
  fetchStudentWeeklyReports,
  fetchTutoringBookings,
  loadActiveEgcLecturerHandles,
  loadGcedLecturers,
  loadGcedTerms,
  loadLecturerClassesData,
  loadPersonalTeachingReports,
  probeGcedTables,
  resolveLecturerByEmail,
} from './services/gcedPortalService';
import {
  getPayrollCycleRange,
  getTodayIso,
  isDateInRange,
  MIN_COD_TUTORING_HOURS,
  MIN_FEEDBACK_CHARS,
  normalizeHandle,
} from './utils/gcedPortalHelpers';

const INITIAL_TABLE_STATE: TableSyncState = {
  studentWeeklyReports: true,
  classWeeklyReports: true,
  tutoringBookings: true,
  codBookings: true,
  logisticsRequests: true,
};

const PortalWorkspace: React.FC = () => {
  const { user, signOut } = useGcedAuth();
  const userEmail = user?.email || '';

  const [activeTab, setActiveTab] = useState<PortalTabId>('overview');
  const [focusedClassName, setFocusedClassName] = useState<string | undefined>(undefined);
  const [focusedWeekNumber, setFocusedWeekNumber] = useState<number | undefined>(undefined);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [showSqlModal, setShowSqlModal] = useState(false);

  // Core metadata
  const [allLecturers, setAllLecturers] = useState<GcedLecturerProfile[]>([]);
  const [previewLecturerHandle, setPreviewLecturerHandle] = useState<string | null>(null);
  const [availablePreviewLecturers, setAvailablePreviewLecturers] = useState<GcedLecturerProfile[]>([]);
  const [terms, setTerms] = useState<GcedTermOption[]>([
    { termCode: 'Sep-26', semester: 'Fall', year: 2026, termOrder: 2026 * 12 + 9, classCount: 0 },
  ]);
  const [selectedTermCode, setSelectedTermCode] = useState<string>('Sep-26');
  const [isBootstrapping, setIsBootstrapping] = useState<boolean>(true);
  const [isLoadingTermData, setIsLoadingTermData] = useState<boolean>(false);

  // Term-scoped data tailored to active lecturer
  const [classes, setClasses] = useState<GcedClassInfo[]>([]);
  const [allTermSessions, setAllTermSessions] = useState<GcedScheduleItem[]>([]);
  const [classReportProgress, setClassReportProgress] = useState<Record<string, ClassReportProgressSummary>>({});
  const [tutoringBookings, setTutoringBookings] = useState<TutoringBookingRecord[]>([]);
  const [codBookings, setCodBookings] = useState<CodBookingRecord[]>([]);
  // Cross-term bookings for accurate 16th->15th payroll calculation and conflict checks
  const [allTutoringBookings, setAllTutoringBookings] = useState<TutoringBookingRecord[]>([]);
  const [allCodBookings, setAllCodBookings] = useState<CodBookingRecord[]>([]);
  const [logisticsRequests, setLogisticsRequests] = useState<LogisticsRequestRecord[]>([]);
  const [teachingReports, setTeachingReports] = useState<PersonalTeachingReportSummary[]>([]);
  const [tableState, setTableState] = useState<TableSyncState>(INITIAL_TABLE_STATE);

  // Active payroll cycle pivoting on the 16th (e.g., 20 Nov & 13 Dec -> 16/11 - 15/12)
  const payrollCycle = useMemo(() => getPayrollCycleRange(), []);

  // Bootstrap lecturers, terms, and table availability once
  useEffect(() => {
    let active = true;
    const init = async () => {
      setIsBootstrapping(true);
      try {
        const [lecs, fetchedTerms, probed] = await Promise.all([
          loadGcedLecturers(),
          loadGcedTerms(),
          probeGcedTables(),
        ]);
        if (!active) return;
        setAllLecturers(lecs);
        setTableState(probed);

        if (fetchedTerms.length > 0) {
          setTerms(fetchedTerms);
          const firstWithEgc = fetchedTerms.find((t) => (t.classCount || 0) > 0);
          setSelectedTermCode((firstWithEgc || fetchedTerms[0]).termCode);
        }
      } finally {
        if (active) setIsBootstrapping(false);
      }
    };
    init();
    return () => {
      active = false;
    };
  }, []);

  const selectedTerm = useMemo(
    () => terms.find((t) => t.termCode === selectedTermCode) || terms[0],
    [terms, selectedTermCode]
  );

  // Resolve active lecturer: signed-in user by default, or preview selection for unmatched accounts
  const activeLecturer: GcedLecturerProfile = useMemo(() => {
    if (previewLecturerHandle) {
      const found =
        availablePreviewLecturers.find((l) => l.localUser === previewLecturerHandle) ||
        allLecturers.find((l) => l.localUser === previewLecturerHandle);
      if (found) return found;
    }
    return resolveLecturerByEmail(allLecturers, userEmail || 'lecturer@fpt.edu.vn');
  }, [allLecturers, availablePreviewLecturers, previewLecturerHandle, userEmail]);

  const activeLecturerAliases = useMemo(
    () =>
      Array.from(
        new Set(
          [
            activeLecturer.localUser,
            activeLecturer.displayHandle,
            ...(activeLecturer.aliases || []),
          ]
            .map(normalizeHandle)
            .filter(Boolean)
        )
      ),
    [activeLecturer]
  );

  const reloadBookingsAndLogistics = useCallback(async () => {
    if (!selectedTerm || activeLecturerAliases.length === 0) return;
    const [allTutRes, allCodRes, logRes] = await Promise.all([
      fetchTutoringBookings(activeLecturerAliases),
      fetchCodBookings(activeLecturerAliases),
      fetchLogisticsRequests(activeLecturerAliases, selectedTerm.termCode),
    ]);
    setAllTutoringBookings(allTutRes.rows);
    setAllCodBookings(allCodRes.rows);
    setTutoringBookings(allTutRes.rows.filter((r) => r.term_code === selectedTerm.termCode));
    setCodBookings(allCodRes.rows.filter((r) => r.term_code === selectedTerm.termCode));
    setLogisticsRequests(logRes.rows);
    setTableState((prev) => ({
      ...prev,
      tutoringBookings: !allTutRes.tableMissing,
      codBookings: !allCodRes.tableMissing,
      logisticsRequests: !logRes.tableMissing,
    }));
  }, [selectedTerm, activeLecturerAliases]);

  const loadAllTermData = useCallback(async () => {
    if (isBootstrapping || !selectedTerm || activeLecturerAliases.length === 0) return;
    setIsLoadingTermData(true);
    try {
      const [classRes, allTutRes, allCodRes, logRes, repRes] = await Promise.all([
        loadLecturerClassesData(selectedTerm, activeLecturer, allLecturers),
        fetchTutoringBookings(activeLecturerAliases),
        fetchCodBookings(activeLecturerAliases),
        fetchLogisticsRequests(activeLecturerAliases, selectedTerm.termCode),
        loadPersonalTeachingReports(selectedTerm, activeLecturer),
      ]);

      setClasses(classRes.classes);
      setAllTermSessions(classRes.allTermSessions);
      setAllTutoringBookings(allTutRes.rows);
      setAllCodBookings(allCodRes.rows);
      setTutoringBookings(allTutRes.rows.filter((r) => r.term_code === selectedTerm.termCode));
      setCodBookings(allCodRes.rows.filter((r) => r.term_code === selectedTerm.termCode));
      setLogisticsRequests(logRes.rows);
      setTeachingReports(repRes);

      setTableState((prev) => ({
        ...prev,
        tutoringBookings: !allTutRes.tableMissing,
        codBookings: !allCodRes.tableMissing,
        logisticsRequests: !logRes.tableMissing,
      }));

      // Compute report completion summary per class for the Overview table
      const todayIso = getTodayIso();
      const aliasSet = new Set(activeLecturerAliases);
      const progressEntries = await Promise.all(
        classRes.classes.map(async (cls): Promise<[string, ClassReportProgressSummary] | null> => {
          if (cls.weeks.length === 0 || cls.students.length === 0) return null;
          const { rows } = await fetchStudentWeeklyReports(selectedTerm.termCode, cls.className);
          const total = cls.students.length;
          const validCount = (wNum: number) => {
            let done = 0;
            for (const st of cls.students) {
              const found = rows.find(
                (r) =>
                  r.week_number === wNum &&
                  r.student_key === st.studentKey &&
                  aliasSet.has(normalizeHandle(r.lecturer_user)) &&
                  (r.comment || '').trim().length >= MIN_FEEDBACK_CHARS
              );
              if (found) done++;
            }
            return done;
          };

          const curWeek =
            cls.weeks.find((w) => w.startDate && w.endDate && todayIso >= w.startDate && todayIso <= w.endDate) ||
            cls.weeks[0];

          // Check if any prior week before current week is still incomplete
          for (const w of cls.weeks) {
            if (w.weekNumber >= curWeek.weekNumber) break;
            const d = validCount(w.weekNumber);
            if (d < total) {
              return [
                cls.className,
                {
                  weekNumber: w.weekNumber,
                  weekLabel: w.label,
                  done: d,
                  total,
                  isOverduePrior: true,
                  allComplete: false,
                },
              ];
            }
          }

          const curDone = validCount(curWeek.weekNumber);
          return [
            cls.className,
            {
              weekNumber: curWeek.weekNumber,
              weekLabel: curWeek.label,
              done: curDone,
              total,
              isOverduePrior: false,
              allComplete: curDone >= total,
            },
          ];
        })
      );
      const progMap: Record<string, ClassReportProgressSummary> = {};
      for (const entry of progressEntries) {
        if (entry) progMap[entry[0]] = entry[1];
      }
      setClassReportProgress(progMap);

      // If no classes matched for the signed-in account, load available EGC/GCS lecturers for previewing
      if (classRes.classes.length === 0 || previewLecturerHandle) {
        const activeHandles = await loadActiveEgcLecturerHandles(selectedTerm, allLecturers);
        setAvailablePreviewLecturers(activeHandles);
      }
    } finally {
      setIsLoadingTermData(false);
    }
  }, [isBootstrapping, selectedTerm, activeLecturer, activeLecturerAliases, previewLecturerHandle, allLecturers]);

  useEffect(() => {
    loadAllTermData();
  }, [loadAllTermData]);

  const handleRecheckTables = useCallback(async () => {
    const probed = await probeGcedTables();
    setTableState(probed);
    await reloadBookingsAndLogistics();
  }, [reloadBookingsAndLogistics]);

  const markTableMissing = useCallback((key: keyof TableSyncState) => {
    setTableState((prev) => (prev[key] ? { ...prev, [key]: false } : prev));
  }, []);

  // Hours calculations strictly within the payroll cycle (16th previous month -> 15th current month)
  const tutoringBookingHours = useMemo(
    () =>
      allTutoringBookings
        .filter(
          (b) =>
            (b.status === 'pending_approval' || b.status === 'approved') &&
            isDateInRange(b.booking_date, payrollCycle.start, payrollCycle.end)
        )
        .reduce((sum, b) => sum + (Number(b.total_hours) || 0), 0),
    [allTutoringBookings, payrollCycle]
  );

  const codBookingHours = useMemo(
    () =>
      allCodBookings
        .filter(
          (b) =>
            (b.status === 'pending_approval' || b.status === 'approved') &&
            isDateInRange(b.booking_date, payrollCycle.start, payrollCycle.end)
        )
        .reduce((sum, b) => sum + (Number(b.total_hours) || 0), 0),
    [allCodBookings, payrollCycle]
  );

  const reportCodOvertimeHours = useMemo(
    () =>
      teachingReports.reduce((sum, r) => {
        const inCycleSessions = r.sessions.filter(
          (s) => !s.isExcluded && isDateInRange(s.date, payrollCycle.start, payrollCycle.end)
        );
        return sum + inCycleSessions.reduce((sSum, s) => sSum + (Number(s.overtimeHours) || 0), 0);
      }, 0),
    [teachingReports, payrollCycle]
  );

  const effectiveCodHours = Math.max(codBookingHours, reportCodOvertimeHours);
  const combinedCodTutoringHours = effectiveCodHours + tutoringBookingHours;
  const unlockedTeachingHours = combinedCodTutoringHours >= MIN_COD_TUTORING_HOURS;

  const pendingBookingsCount = useMemo(
    () =>
      tutoringBookings.filter((b) => b.status === 'pending_approval').length +
      codBookings.filter((b) => b.status === 'pending_approval').length +
      logisticsRequests.filter((r) => r.status === 'pending_approval').length,
    [tutoringBookings, codBookings, logisticsRequests]
  );

  const handleNavigate = (tab: PortalTabId, className?: string, weekNumber?: number) => {
    if (className) setFocusedClassName(className);
    setFocusedWeekNumber(weekNumber);
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectPreviewLecturer = (localUser: string) => {
    setPreviewLecturerHandle(localUser);
    setFocusedClassName(undefined);
    setFocusedWeekNumber(undefined);
  };

  const isLoading = isBootstrapping || isLoadingTermData;

  return (
    <div className="min-h-screen bg-app-bg flex">
      <GcedSidebar
        activeTab={activeTab}
        onSelectTab={(tab) => handleNavigate(tab)}
        lecturer={activeLecturer}
        userEmail={userEmail}
        onSignOut={signOut}
        isMobileOpen={isMobileMenuOpen}
        onCloseMobile={() => setIsMobileMenuOpen(false)}
        pendingCount={pendingBookingsCount}
        unlockedTeachingHours={unlockedTeachingHours}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <GcedHeader
          activeTab={activeTab}
          terms={terms}
          selectedTermCode={selectedTermCode}
          onChangeTerm={(tc) => {
            setSelectedTermCode(tc);
            setFocusedClassName(undefined);
          }}
          onRefresh={loadAllTermData}
          isLoading={isLoading}
          onOpenMobileMenu={() => setIsMobileMenuOpen(true)}
        />

        {/* Full-bleed spacious workspace */}
        <main className="flex-1 w-full max-w-none px-4 sm:px-6 lg:px-7 py-5">
          {activeTab === 'overview' && (
            <GcedOverviewView
              lecturer={activeLecturer}
              term={selectedTerm}
              classes={classes}
              classReportProgress={classReportProgress}
              combinedCodTutoringHours={combinedCodTutoringHours}
              tutoringHours={tutoringBookingHours}
              codHours={effectiveCodHours}
              payrollCycle={payrollCycle}
              pendingBookingsCount={pendingBookingsCount}
              onNavigate={handleNavigate}
              availablePreviewLecturers={availablePreviewLecturers}
              isPreviewMode={Boolean(previewLecturerHandle)}
              onSelectPreviewLecturer={handleSelectPreviewLecturer}
              isLoading={isLoading}
            />
          )}

          {activeTab === 'schedule' && (
            <ScheduleCalendarView
              term={selectedTerm}
              classes={classes}
              tutoringBookings={allTutoringBookings}
              isLoading={isLoading}
            />
          )}

          {activeTab === 'student-report' && (
            <StudentWeeklyReportView
              term={selectedTerm}
              lecturer={activeLecturer}
              allLecturers={allLecturers}
              userEmail={userEmail}
              classes={classes}
              initialClassName={focusedClassName}
              initialWeekNumber={focusedWeekNumber}
              onTableMissing={() => markTableMissing('studentWeeklyReports')}
              onOpenSqlModal={() => setShowSqlModal(true)}
            />
          )}

          {activeTab === 'class-report' && (
            <ClassWeeklyReportView
              term={selectedTerm}
              lecturer={activeLecturer}
              allLecturers={allLecturers}
              userEmail={userEmail}
              classes={classes}
              initialClassName={focusedClassName}
              onTableMissing={() => markTableMissing('classWeeklyReports')}
              onOpenSqlModal={() => setShowSqlModal(true)}
            />
          )}

          {activeTab === 'attendance' && (
            <LecturerAttendanceView
              term={selectedTerm}
              classes={classes}
              initialClassName={focusedClassName}
            />
          )}

          {activeTab === 'tutoring' && (
            <TutoringBookingView
              term={selectedTerm}
              lecturer={activeLecturer}
              classes={classes}
              allTermSessions={allTermSessions}
              bookings={tutoringBookings}
              allTutoringBookings={allTutoringBookings}
              allCodBookings={allCodBookings}
              onReloadBookings={reloadBookingsAndLogistics}
              tableMissing={!tableState.tutoringBookings}
              onTableMissing={() => markTableMissing('tutoringBookings')}
              onOpenSqlModal={() => setShowSqlModal(true)}
              userEmail={userEmail}
            />
          )}

          {activeTab === 'cod' && (
            <CodBookingView
              term={selectedTerm}
              lecturer={activeLecturer}
              classes={classes}
              bookings={codBookings}
              allTutoringBookings={allTutoringBookings}
              allCodBookings={allCodBookings}
              onReloadBookings={reloadBookingsAndLogistics}
              tableMissing={!tableState.codBookings}
              onTableMissing={() => markTableMissing('codBookings')}
              onOpenSqlModal={() => setShowSqlModal(true)}
              userEmail={userEmail}
            />
          )}

          {activeTab === 'teaching-hours' && (
            <TeachingHoursConfirmView
              term={selectedTerm}
              lecturer={activeLecturer}
              userEmail={userEmail}
              payrollCycle={payrollCycle}
              reports={teachingReports}
              allTutoringBookings={allTutoringBookings}
              allCodBookings={allCodBookings}
              isLoading={isLoading}
              onRefresh={loadAllTermData}
              onNavigate={handleNavigate}
            />
          )}

          {activeTab === 'logistics' && (
            <ProjectLogisticsView
              term={selectedTerm}
              lecturer={activeLecturer}
              classes={classes}
              requests={logisticsRequests}
              onReloadRequests={reloadBookingsAndLogistics}
              tableMissing={!tableState.logisticsRequests}
              onTableMissing={() => markTableMissing('logisticsRequests')}
              onOpenSqlModal={() => setShowSqlModal(true)}
              userEmail={userEmail}
            />
          )}
        </main>
      </div>

      <SqlSetupModal
        isOpen={showSqlModal}
        onClose={() => setShowSqlModal(false)}
        tableState={tableState}
        onRecheck={handleRecheckTables}
      />
    </div>
  );
};

export default function App() {
  return (
    <GcedAuthGate>
      <PortalWorkspace />
    </GcedAuthGate>
  );
}
