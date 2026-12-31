import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AuthGate, useAuth } from './components/AuthGate';
import { Sidebar } from './components/Sidebar';
import { TAB_TO_PATH, pathToTab } from './navigation/routes';
import { LandingView } from './components/LandingView';
import { StudentSearch } from './components/StudentSearch';
import { StudentProfileCard } from './components/StudentProfileCard';
import { TranscriptSummary } from './components/TranscriptSummary';
import { TranscriptTable } from './components/TranscriptTable';
import { PathwayMatrix } from './components/PathwayMatrix';
import { StudentListView } from './components/StudentListView';
import { CourseCatalogView } from './components/CourseCatalogView';
import { CourseSequenceView } from './components/courseSequence/CourseSequenceView';
import { FailedStudentsView } from './components/FailedStudentsView';
import { CoursePlanningView } from './components/CoursePlanningView';
import { NEPlanView } from './components/NEPlanView';
import { PerformanceReportView } from './components/performanceReport/PerformanceReportView';
import { RescheduleView } from './components/reschedule/RescheduleView';
import { ClassArrangementView } from './components/classArrangement/ClassArrangementView';
import { ExamDocumentsView } from './components/examDocuments/ExamDocumentsView';
import { ExamScheduleView } from './components/examSchedule/ExamScheduleView';
import { ExamEvidenceView } from './components/examEvidence/ExamEvidenceView';
import { RollCallAttendanceView } from './components/rollCallAttendance/RollCallAttendanceView';
import { StudentDecisionView } from './components/lecturerQa/StudentDecisionView';
import { LecturerReportView } from './components/lecturerReport/LecturerReportView';
import { AttendanceReviewView } from './components/AttendanceReviewView';
import { VovManagementView } from './components/VovManagementView';
import { GcedSurveyView } from './components/gcedSurvey/GcedSurveyView';
import { GcedLecturersAdminView } from './components/gcedLecturers/GcedLecturersAdminView';
import { CanvasAccessView } from './components/canvasAccess/CanvasAccessView';
import { StatisticsDashboardView } from './components/statistics/StatisticsDashboardView';
import { HighSchoolView } from './components/highSchool/HighSchoolView';
import { FeReportView } from './components/feReport/FeReportView';
import { EnglishQualView } from './components/englishQual/EnglishQualView';
import { AssignmentsView } from './components/assignments/AssignmentsView';
import { QrPoolView } from './components/materialSupport/QrPoolView';
import { TranscriptPoolView } from './components/materialSupport/TranscriptPoolView';
import { StudentInformationView } from './components/materialSupport/StudentInformationView';
import { LecturerInformationView } from './components/materialSupport/LecturerInformationView';
import { DataSyncHubView } from './components/dataSync/DataSyncHubView';
import { AdminView } from './components/admin/AdminView';
import { PermissionsProvider, usePermissions } from './context/PermissionsContext';
import { ExamDocumentsHandoff } from './types/examSchedule';
import { AcademicRulesHelpModal } from './components/AcademicRulesHelpModal';
import { CourseDetailDrawer } from './components/CourseDetailDrawer';
import { FileUploadSection } from './components/FileUploadSection';
import { SupabaseDataHub } from './components/SupabaseDataHub';
import {
  Student,
  DatasetState,
  ActiveTab,
  StudentTranscriptProfile,
  SheetMapping,
  CourseInfo,
} from './types';
import {
  invalidateAvailableTermsCache,
  loadDatasetFromSupabase,
  TermKey,
} from './utils/supabaseLoader';
import { invalidateRescheduleCache } from './utils/reschedule/scheduleLoader';
import { invalidateAttendanceReviewCache } from './utils/attendanceReview';
import { buildStudentTranscriptProfile } from './utils/studentProfile';
import {
  mapMajorToSheet,
  resolveDefaultIntakeCode,
  isTargetStatus,
  getStatusLabel,
} from './utils/mappingRules';
import { parseSemToOrder } from './utils/failedCourses';
import { ModalShell, EmptyState, Button } from './components/ui';
import { PlaceholderTabView } from './components/PlaceholderTabView';
import {
  AlertCircle,
  Database,
  GraduationCap,
  ListChecks,
  Lock,
  LogOut,
} from 'lucide-react';

function AcademicAppContent() {
  const auth = useAuth();
  const {
    isPermissionsLoaded,
    isSuspended,
    canAccessTab,
    firstAllowedTab,
  } = usePermissions();

  // App dataset state
  const [dataset, setDataset] = useState<DatasetState>({
    isLoaded: false,
    isLoading: true,
    isDefaultLoaded: false,
    errorMessages: [],
    loadedSheets: [],
    studentCount: 0,
    transcriptCount: 0,
    courseCount: 0,
    students: [],
    studentMap: new Map(),
    studentLoginMap: new Map(),
    transcriptsByStudent: new Map(),
    courseCatalog: new Map(),
    sequenceSheets: new Map(),
    allTranscripts: [],
    openCourses: new Set<string>(),
    preTermFails: [],
    exemptions: [],
    exemptionsByStudent: new Map(),
    minorRows: [],
    minorsCatalog: [],
  });

  // Active navigation view synchronized with React Router URL
  const location = useLocation();
  const navigate = useNavigate();
  const matchedTab = pathToTab(location.pathname);
  const activeView: ActiveTab = matchedTab ?? 'landing';

  useEffect(() => {
    if (matchedTab === null) {
      navigate(TAB_TO_PATH.landing, { replace: true });
    }
  }, [matchedTab, navigate]);

  const goToTab = useCallback(
    (tab: ActiveTab) => {
      navigate(TAB_TO_PATH[tab]);
    },
    [navigate]
  );

  const [hasVisitedCourseSequence, setHasVisitedCourseSequence] = useState<boolean>(false);
  const [hasVisitedReschedule, setHasVisitedReschedule] = useState<boolean>(false);
  const [hasVisitedClassArrangement, setHasVisitedClassArrangement] = useState<boolean>(false);
  const [hasVisitedExamSchedule, setHasVisitedExamSchedule] = useState<boolean>(false);
  const [hasVisitedExamEvidence, setHasVisitedExamEvidence] = useState<boolean>(false);
  const [hasVisitedRollCallAttendance, setHasVisitedRollCallAttendance] = useState<boolean>(false);
  const [hasVisitedStudentDecision, setHasVisitedStudentDecision] = useState<boolean>(false);
  const [hasVisitedExamDocuments, setHasVisitedExamDocuments] = useState<boolean>(false);
  const [hasVisitedLecturerReport, setHasVisitedLecturerReport] = useState<boolean>(false);
  const [hasVisitedAttendanceReview, setHasVisitedAttendanceReview] = useState<boolean>(false);
  const [hasVisitedVovManagement, setHasVisitedVovManagement] = useState<boolean>(false);
  const [hasVisitedGcedSurvey, setHasVisitedGcedSurvey] = useState<boolean>(false);
  const [hasVisitedGcedLecturers, setHasVisitedGcedLecturers] = useState<boolean>(false);
  const [hasVisitedStatisticsDashboard, setHasVisitedStatisticsDashboard] = useState<boolean>(false);
  const [hasVisitedHighSchool, setHasVisitedHighSchool] = useState<boolean>(false);
  const [hasVisitedFeReport, setHasVisitedFeReport] = useState<boolean>(false);
  const [hasVisitedEnglishQual, setHasVisitedEnglishQual] = useState<boolean>(false);
  const [hasVisitedAssignments, setHasVisitedAssignments] = useState<boolean>(false);
  const [hasVisitedCanvasAccess, setHasVisitedCanvasAccess] = useState<boolean>(false);
  const [hasVisitedTranscriptPool, setHasVisitedTranscriptPool] = useState<boolean>(false);
  const [hasVisitedQrPool, setHasVisitedQrPool] = useState<boolean>(false);
  const [hasVisitedStudentInformation, setHasVisitedStudentInformation] = useState<boolean>(false);
  const [hasVisitedLecturerInformation, setHasVisitedLecturerInformation] = useState<boolean>(false);
  const [hasVisitedDataSync, setHasVisitedDataSync] = useState<boolean>(false);
  const [hasVisitedAdmin, setHasVisitedAdmin] = useState<boolean>(false);
  const [pendingExamPrefill, setPendingExamPrefill] = useState<ExamDocumentsHandoff | null>(null);

  useEffect(() => {
    if (activeView === 'course_sequence') {
      setHasVisitedCourseSequence(true);
    } else if (activeView === 'reschedule') {
      setHasVisitedReschedule(true);
    } else if (activeView === 'class_arrangement') {
      setHasVisitedClassArrangement(true);
    } else if (activeView === 'exam_schedule') {
      setHasVisitedExamSchedule(true);
    } else if (activeView === 'exam_evidence') {
      setHasVisitedExamEvidence(true);
    } else if (activeView === 'roll_call_attendance') {
      setHasVisitedRollCallAttendance(true);
    } else if (activeView === 'student_decision') {
      setHasVisitedStudentDecision(true);
    } else if (activeView === 'exam_documents') {
      setHasVisitedExamDocuments(true);
    } else if (activeView === 'lecturer_report') {
      setHasVisitedLecturerReport(true);
    } else if (activeView === 'attendance_review') {
      setHasVisitedAttendanceReview(true);
    } else if (activeView === 'vov_management') {
      setHasVisitedVovManagement(true);
    } else if (activeView === 'gced_survey') {
      setHasVisitedGcedSurvey(true);
    } else if (activeView === 'gced_lecturers') {
      setHasVisitedGcedLecturers(true);
    } else if (activeView === 'statistics_dashboard') {
      setHasVisitedStatisticsDashboard(true);
    } else if (activeView === 'high_school') {
      setHasVisitedHighSchool(true);
    } else if (activeView === 'fe_report') {
      setHasVisitedFeReport(true);
    } else if (activeView === 'english_qualification') {
      setHasVisitedEnglishQual(true);
    } else if (activeView === 'assignments') {
      setHasVisitedAssignments(true);
    } else if (activeView === 'canvas_access') {
      setHasVisitedCanvasAccess(true);
    } else if (activeView === 'transcript_pool') {
      setHasVisitedTranscriptPool(true);
    } else if (activeView === 'qr_pool') {
      setHasVisitedQrPool(true);
    } else if (activeView === 'student_information') {
      setHasVisitedStudentInformation(true);
    } else if (activeView === 'lecturer_information') {
      setHasVisitedLecturerInformation(true);
    } else if (activeView === 'data_sync') {
      setHasVisitedDataSync(true);
    } else if (activeView === 'admin') {
      setHasVisitedAdmin(true);
    }
  }, [activeView]);

  const handleCreateExamDocumentsFromSchedule = useCallback(
    (handoff: ExamDocumentsHandoff) => {
      setPendingExamPrefill(handoff);
      setHasVisitedExamDocuments(true);
      goToTab('exam_documents');
    },
    [goToTab]
  );

  // Selected student
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);

  // Intake code override for pathway
  const [selectedIntakeCode, setSelectedIntakeCode] = useState<string | null>(null);

  // OJT toggle state
  const [isOjtEnabled, setIsOjtEnabled] = useState<boolean>(true);

  // Selected course for detail drawer
  const [selectedCourseCode, setSelectedCourseCode] = useState<string | null>(null);
  const [selectedSlotSemester, setSelectedSlotSemester] = useState<string | undefined>(undefined);
  const [isElectiveSlot, setIsElectiveSlot] = useState<boolean>(false);

  // Modals state
  const [isHelpOpen, setIsHelpOpen] = useState<boolean>(false);
  const [isUploadOpen, setIsUploadOpen] = useState<boolean>(false);
  const [isSupabaseHubOpen, setIsSupabaseHubOpen] = useState<boolean>(false);

  // Initial load from Supabase / sample dataset
  const fetchAcademicData = async (targetTerm?: TermKey) => {
    setDataset((prev) => ({ ...prev, isLoading: true }));
    invalidateAvailableTermsCache();
    invalidateRescheduleCache();
    invalidateAttendanceReviewCache();
    try {
      const data = await loadDatasetFromSupabase(targetTerm);
      setDataset(data);

      // Auto-select first student if available and none selected
      if (data.students.length > 0) {
        setSelectedStudent((current) => {
          if (current) {
            const reMatched = data.studentMap.get(current.student_code.toUpperCase());
            return reMatched || data.students[0];
          }
          return data.students[0];
        });
      }
    } catch (err: any) {
      console.error('Data loading error:', err);
      setDataset((prev) => ({
        ...prev,
        isLoading: false,
        errorMessages: [err.message || 'Supabase connection error'],
      }));
    }
  };

  useEffect(() => {
    fetchAcademicData();
  }, []);

  // Compute student transcript profile for the selected student
  const studentProfile: StudentTranscriptProfile | null = useMemo(() => {
    if (!selectedStudent) return null;
    const codeKey = selectedStudent.student_code.toUpperCase();
    const loginKey = (selectedStudent.student_login || '').toLowerCase();
    const stdTranscripts = dataset.transcriptsByStudent.get(codeKey) ||
      (loginKey ? dataset.transcriptsByStudent.get(loginKey) : undefined) ||
      [];
    const stdExemptions = dataset.exemptionsByStudent.get(codeKey) ||
      (loginKey ? dataset.exemptionsByStudent.get(loginKey) : undefined) ||
      [];
    return buildStudentTranscriptProfile(
      selectedStudent,
      stdTranscripts,
      stdExemptions,
      dataset.courseCatalog
    );
  }, [selectedStudent, dataset.transcriptsByStudent, dataset.exemptionsByStudent, dataset.courseCatalog]);

  // Compute sheet mapping for student (only for target group)
  const sheetResult = useMemo(() => {
    if (!selectedStudent) return { sheetCode: null, ruleMatched: '', isFallback: false };
    if (!isTargetStatus(selectedStudent.status)) {
      return { sheetCode: null, ruleMatched: 'Non-target group - Degree sequence sheet not applicable', isFallback: false };
    }
    return mapMajorToSheet(
      selectedStudent.course_intake,
      selectedStudent.major_intake,
      selectedStudent.curriculum
    );
  }, [selectedStudent]);

  const activeSheetMapping: SheetMapping | null = useMemo(() => {
    if (!sheetResult.sheetCode) return null;
    return dataset.sequenceSheets.get(sheetResult.sheetCode) || null;
  }, [sheetResult.sheetCode, dataset.sequenceSheets]);

  // Track previous student/sheet/intake signature to auto-select matching intake when context changes
  const prevStudentCodeRef = useRef<string | null>(null);

  // Auto-sync selectedIntakeCode when a student is selected, their intake updates, or activeSheetMapping resolves
  useEffect(() => {
    if (!selectedStudent) {
      prevStudentCodeRef.current = null;
      setSelectedIntakeCode(null);
      return;
    }

    if (!isTargetStatus(selectedStudent.status)) {
      prevStudentCodeRef.current = selectedStudent.student_code;
      setSelectedIntakeCode(null);
      return;
    }

    const contextKey = `${selectedStudent.student_code}::${activeSheetMapping?.sheetCode || ''}::${selectedStudent.intake_course || ''}::${selectedStudent.intake || ''}`;
    const isContextChanged = prevStudentCodeRef.current !== contextKey;
    const isSelectedInvalidForSheet = Boolean(
      activeSheetMapping?.intakes &&
      selectedIntakeCode &&
      !activeSheetMapping.intakes[selectedIntakeCode]
    );

    if (isContextChanged || selectedIntakeCode === null || isSelectedInvalidForSheet) {
      prevStudentCodeRef.current = contextKey;
      const defaultIntake = resolveDefaultIntakeCode(selectedStudent, activeSheetMapping);
      setSelectedIntakeCode(defaultIntake);
    }
  }, [selectedStudent, activeSheetMapping, selectedIntakeCode]);

  // Handler when selecting/changing student: resolves intake code immediately
  const handleSelectStudent = (student: Student | null) => {
    setSelectedStudent(student);
    if (!student) {
      prevStudentCodeRef.current = null;
      setSelectedIntakeCode(null);
      return;
    }
    if (!isTargetStatus(student.status)) {
      setSelectedIntakeCode(null);
      prevStudentCodeRef.current = student.student_code;
      return;
    }
    const sheetRes = mapMajorToSheet(student.course_intake, student.major_intake, student.curriculum);
    const sheet = sheetRes.sheetCode ? dataset.sequenceSheets.get(sheetRes.sheetCode) || null : null;
    const defaultIntake = resolveDefaultIntakeCode(student, sheet);
    setSelectedIntakeCode(defaultIntake);
    prevStudentCodeRef.current = `${student.student_code}::${sheet?.sheetCode || ''}::${student.intake_course || ''}::${student.intake || ''}`;
  };

  // Handler for course selection
  const handleSelectCourse = (courseCode: string, slotSemester?: string, isElective = false) => {
    setSelectedCourseCode(courseCode);
    setSelectedSlotSemester(slotSemester);
    setIsElectiveSlot(isElective);
  };

  const isStandaloneView =
    activeView === 'landing' ||
    activeView === 'course_sequence' ||
    activeView === 'statistics_dashboard' ||
    activeView === 'high_school' ||
    activeView === 'fe_report' ||
    activeView === 'english_qualification' ||
    activeView === 'assignments' ||
    activeView === 'canvas_access' ||
    activeView === 'exam_schedule' ||
    activeView === 'lecturer_report' ||
    activeView === 'gced_survey' ||
    activeView === 'gced_lecturers' ||
    activeView === 'placement_check' ||
    activeView === 'exam_evidence' ||
    activeView === 'roll_call_attendance' ||
    activeView === 'student_decision' ||
    activeView === 'transcript_pool' ||
    activeView === 'qr_pool' ||
    activeView === 'student_information' ||
    activeView === 'lecturer_information' ||
    activeView === 'data_sync' ||
    activeView === 'admin';

  const isRouteDenied = isPermissionsLoaded && !canAccessTab(activeView);

  return (
    <div className="relative isolate min-h-screen bg-app-bg">
      <div
        aria-hidden="true"
        className="fixed inset-0 -z-50 pointer-events-none select-none overflow-hidden opacity-0"
      >
        <img
          src="/assets/aistudio/image_64182d9d.png"
          alt=""
          aria-hidden="true"
          draggable={false}
          tabIndex={-1}
          referrerPolicy="no-referrer"
          className="w-full h-full object-contain"
        />
      </div>
      <div className="relative z-10 min-h-screen flex flex-col lg:flex-row bg-app-bg text-ink-primary font-sans">
      {/* Light Slide Sidebar Navigation */}
      <Sidebar
        studentCount={dataset.studentCount}
        transcriptCount={dataset.transcriptCount}
        isLoaded={dataset.isLoaded}
        onOpenUpload={() => setIsUploadOpen(true)}
        onOpenHelp={() => setIsHelpOpen(true)}
        onOpenSupabaseHub={() => setIsSupabaseHubOpen(true)}
      />

      {/* Right Workspace Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Main Content Area */}
        <main className="flex-1 max-w-[1720px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-5">
        {isRouteDenied ? (
          <div className="max-w-lg mx-auto my-14 bg-surface border border-border-hairline rounded-[var(--radius-lg)] p-8 text-center space-y-4">
            <div className="w-12 h-12 rounded-[var(--radius-md)] bg-rose-50 text-rose-700 flex items-center justify-center mx-auto">
              <Lock className="w-5 h-5" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-lg font-bold text-ink-primary">
                {isSuspended ? 'Tài khoản đang tạm khóa' : 'Bạn không có quyền truy cập mục này'}
              </h2>
              <p className="text-xs text-ink-secondary leading-relaxed">
                {isSuspended
                  ? 'Tài khoản của bạn hiện đang bị tạm khóa trên hệ thống. Vui lòng liên hệ ducndm5@fpt.edu.vn để được mở lại.'
                  : 'Tài khoản của bạn chưa được cấp quyền mở danh mục hoặc tab con này. Vui lòng liên hệ ducndm5@fpt.edu.vn nếu cần cấp thêm quyền.'}
              </p>
              {auth.user?.email && (
                <p className="text-[11px] font-mono text-ink-muted pt-1">{auth.user.email}</p>
              )}
            </div>
            <div className="flex items-center justify-center gap-2 pt-1">
              {!isSuspended && firstAllowedTab && (
                <Button variant="primary" size="md" onClick={() => goToTab(firstAllowedTab)}>
                  Về mục được phép truy cập
                </Button>
              )}
              <Button
                variant="secondary"
                size="md"
                onClick={() => void auth.signOut()}
              >
                <span className="inline-flex items-center gap-1.5">
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Đăng xuất</span>
                </span>
              </Button>
            </div>
          </div>
        ) : (
        <>
        {activeView === 'landing' && <LandingView />}
        {(hasVisitedCourseSequence || activeView === 'course_sequence') && (
          <div
            className={activeView === 'course_sequence' ? 'block' : 'hidden'}
            aria-hidden={activeView !== 'course_sequence'}
          >
            <CourseSequenceView
              dataset={dataset}
              onUpdateDataset={(patch) => {
                setDataset((prev) => ({
                  ...prev,
                  ...(patch.courseCatalog
                    ? { courseCatalog: patch.courseCatalog, courseCount: patch.courseCatalog.size }
                    : {}),
                  ...(patch.sequenceSheets ? { sequenceSheets: patch.sequenceSheets } : {}),
                  ...(patch.minorRows ? { minorRows: patch.minorRows } : {}),
                  ...(patch.minorsCatalog ? { minorsCatalog: patch.minorsCatalog } : {}),
                }));
              }}
            />
          </div>
        )}
        {(hasVisitedStatisticsDashboard || activeView === 'statistics_dashboard') && (
          <div
            className={activeView === 'statistics_dashboard' ? 'block' : 'hidden'}
            aria-hidden={activeView !== 'statistics_dashboard'}
          >
            <StatisticsDashboardView
              datasetStudents={dataset.students}
              isDatasetLoading={dataset.isLoading}
            />
          </div>
        )}
        {(hasVisitedHighSchool || activeView === 'high_school') && (
          <div
            className={activeView === 'high_school' ? 'block' : 'hidden'}
            aria-hidden={activeView !== 'high_school'}
          >
            <HighSchoolView
              datasetStudents={dataset.students}
              isDatasetLoading={dataset.isLoading}
            />
          </div>
        )}
        {(hasVisitedFeReport || activeView === 'fe_report') && (
          <div
            className={activeView === 'fe_report' ? 'block' : 'hidden'}
            aria-hidden={activeView !== 'fe_report'}
          >
            <FeReportView
              datasetStudents={dataset.students}
              isDatasetLoading={dataset.isLoading}
            />
          </div>
        )}
        {(hasVisitedEnglishQual || activeView === 'english_qualification') && (
          <div
            className={activeView === 'english_qualification' ? 'block' : 'hidden'}
            aria-hidden={activeView !== 'english_qualification'}
          >
            <EnglishQualView
              datasetStudents={dataset.students}
              isDatasetLoading={dataset.isLoading}
            />
          </div>
        )}
        {(hasVisitedAssignments || activeView === 'assignments') && (
          <div
            className={activeView === 'assignments' ? 'block' : 'hidden'}
            aria-hidden={activeView !== 'assignments'}
          >
            <AssignmentsView />
          </div>
        )}
        {(hasVisitedCanvasAccess || activeView === 'canvas_access') && (
          <div
            className={activeView === 'canvas_access' ? 'block' : 'hidden'}
            aria-hidden={activeView !== 'canvas_access'}
          >
            <CanvasAccessView />
          </div>
        )}
        {(hasVisitedExamSchedule || activeView === 'exam_schedule') && (
          <div
            className={activeView === 'exam_schedule' ? 'block' : 'hidden'}
            aria-hidden={activeView !== 'exam_schedule'}
          >
            <ExamScheduleView
              onCreateExamDocuments={handleCreateExamDocumentsFromSchedule}
            />
          </div>
        )}
        {(hasVisitedLecturerReport || activeView === 'lecturer_report') && (
          <div
            className={activeView === 'lecturer_report' ? 'block' : 'hidden'}
            aria-hidden={activeView !== 'lecturer_report'}
          >
            <LecturerReportView />
          </div>
        )}
        {(hasVisitedGcedSurvey || activeView === 'gced_survey') && (
          <div
            className={activeView === 'gced_survey' ? 'block' : 'hidden'}
            aria-hidden={activeView !== 'gced_survey'}
          >
            <GcedSurveyView />
          </div>
        )}
        {(hasVisitedGcedLecturers || activeView === 'gced_lecturers') && (
          <div
            className={activeView === 'gced_lecturers' ? 'block' : 'hidden'}
            aria-hidden={activeView !== 'gced_lecturers'}
          >
            <GcedLecturersAdminView />
          </div>
        )}
        {activeView === 'placement_check' && (
          <PlaceholderTabView
            sectionLabel="GCED & VOV"
            title="Placement check"
            description="This workspace is reserved for upcoming GCED & VOV placement verification tools."
            icon={<ListChecks className="w-5 h-5" />}
          />
        )}
        {(hasVisitedExamEvidence || activeView === 'exam_evidence') && (
          <div
            className={activeView === 'exam_evidence' ? 'block' : 'hidden'}
            aria-hidden={activeView !== 'exam_evidence'}
          >
            <ExamEvidenceView />
          </div>
        )}
        {(hasVisitedRollCallAttendance || activeView === 'roll_call_attendance') && (
          <div
            className={activeView === 'roll_call_attendance' ? 'block' : 'hidden'}
            aria-hidden={activeView !== 'roll_call_attendance'}
          >
            <RollCallAttendanceView />
          </div>
        )}
        {(hasVisitedStudentDecision || activeView === 'student_decision') && (
          <div
            className={activeView === 'student_decision' ? 'block' : 'hidden'}
            aria-hidden={activeView !== 'student_decision'}
          >
            <StudentDecisionView />
          </div>
        )}
        {(hasVisitedTranscriptPool || activeView === 'transcript_pool') && (
          <div
            className={activeView === 'transcript_pool' ? 'block' : 'hidden'}
            aria-hidden={activeView !== 'transcript_pool'}
          >
            <TranscriptPoolView datasetStudents={dataset.students} />
          </div>
        )}
        {(hasVisitedQrPool || activeView === 'qr_pool') && (
          <div
            className={activeView === 'qr_pool' ? 'block' : 'hidden'}
            aria-hidden={activeView !== 'qr_pool'}
          >
            <QrPoolView datasetStudents={dataset.students} />
          </div>
        )}
        {(hasVisitedStudentInformation || activeView === 'student_information') && (
          <div
            className={activeView === 'student_information' ? 'block' : 'hidden'}
            aria-hidden={activeView !== 'student_information'}
          >
            <StudentInformationView datasetStudents={dataset.students} />
          </div>
        )}
        {(hasVisitedLecturerInformation || activeView === 'lecturer_information') && (
          <div
            className={activeView === 'lecturer_information' ? 'block' : 'hidden'}
            aria-hidden={activeView !== 'lecturer_information'}
          >
            <LecturerInformationView />
          </div>
        )}
        {(hasVisitedDataSync || activeView === 'data_sync') && (
          <div
            className={activeView === 'data_sync' ? 'block' : 'hidden'}
            aria-hidden={activeView !== 'data_sync'}
          >
            <DataSyncHubView onReloadDataset={() => void fetchAcademicData()} />
          </div>
        )}
        {(hasVisitedAdmin || activeView === 'admin') && (
          <div
            className={activeView === 'admin' ? 'block' : 'hidden'}
            aria-hidden={activeView !== 'admin'}
          >
            <AdminView />
          </div>
        )}
        {!isStandaloneView && dataset.isLoading ? (
          <div className="space-y-5" aria-busy="true" aria-label="Loading academic dataset">
            <div className="flex items-center justify-between px-4 py-2.5 bg-surface border border-border-hairline rounded-[var(--radius-md)] shadow-(--shadow-card)">
              <div className="flex items-center gap-2.5 text-xs font-medium text-ink-secondary">
                <span className="w-3.5 h-3.5 rounded-full border-2 border-border-hairline border-t-brand-red animate-spin" />
                <span>Synchronizing academic data from Supabase…</span>
              </div>
              <span className="text-[11px] font-mono text-ink-muted hidden sm:inline">
                core_students · core_transcripts · sequence_mapping · core_class_offerings
              </span>
            </div>

            {/* Skeleton Search & Profile */}
            <div className="bg-surface border border-border-hairline rounded-[var(--radius-lg)] p-4 shadow-(--shadow-card) space-y-3">
              <div className="h-9 bg-surface-subtle rounded-[var(--radius-md)] w-full animate-pulse" />
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
                <div className="h-14 bg-surface-subtle rounded-[var(--radius-md)] animate-pulse" />
                <div className="h-14 bg-surface-subtle rounded-[var(--radius-md)] animate-pulse" />
                <div className="h-14 bg-surface-subtle rounded-[var(--radius-md)] animate-pulse" />
              </div>
            </div>

            {/* Skeleton 4 KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
              {[0, 1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className="bg-surface border border-border-hairline rounded-[var(--radius-lg)] p-4 h-22 shadow-(--shadow-card) space-y-2.5"
                >
                  <div className="h-3 bg-surface-subtle rounded w-24 animate-pulse" />
                  <div className="h-6 bg-surface-subtle rounded w-16 animate-pulse" />
                </div>
              ))}
            </div>

            {/* Skeleton 9-Term Matrix Preview */}
            <div className="bg-surface border border-border-hairline rounded-[var(--radius-lg)] p-4 shadow-(--shadow-card)">
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
                {[0, 1, 2, 3, 4, 5].map((col) => (
                  <div key={col} className="space-y-2.5">
                    <div className="h-8 bg-surface-subtle rounded-[var(--radius-sm)] animate-pulse" />
                    <div className="h-20 bg-surface-subtle/70 rounded-[var(--radius-md)] animate-pulse" />
                    <div className="h-20 bg-surface-subtle/70 rounded-[var(--radius-md)] animate-pulse" />
                    <div className="h-20 bg-surface-subtle/70 rounded-[var(--radius-md)] animate-pulse" />
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : !dataset.isLoading ? (
          <div className={isStandaloneView ? 'hidden' : 'space-y-6'}>
            {/* TAB 1: 9-Term Pathway Matrix */}
            {activeView === 'pathway' && (
              <div className="space-y-5">
                {/* Search & Student Profile Card */}
                <div className="space-y-4">
                  <StudentSearch
                    students={dataset.students}
                    selectedStudent={selectedStudent}
                    onSelectStudent={handleSelectStudent}
                  />

                  {selectedStudent && studentProfile && (
                    <>
                      <StudentProfileCard
                        student={selectedStudent}
                        profile={studentProfile}
                        sheetCode={sheetResult.sheetCode}
                        intakeCode={selectedIntakeCode || selectedStudent.intake_course}
                        ruleMatched={sheetResult.ruleMatched}
                      />

                      {/* 4-Box Academic Metrics Summary */}
                      <TranscriptSummary profile={studentProfile} />
                    </>
                  )}
                </div>

                {/* 9-Term Pathway Matrix (Only for Target Group) */}
                {selectedStudent && studentProfile ? (
                  isTargetStatus(selectedStudent.status) ? (
                    <PathwayMatrix
                      profile={studentProfile}
                      sheetMapping={activeSheetMapping}
                      sheetCode={sheetResult.sheetCode}
                      selectedIntakeCode={selectedIntakeCode}
                      courseCatalog={dataset.courseCatalog}
                      onSelectCourse={handleSelectCourse}
                      onIntakeChange={(newIntake) => setSelectedIntakeCode(newIntake)}
                      isOjtEnabled={isOjtEnabled}
                      onToggleOjt={(val) => setIsOjtEnabled(val !== undefined ? val : !isOjtEnabled)}
                      sequenceSheets={dataset.sequenceSheets}
                      currentTermInfo={dataset.currentTermInfo}
                      dataset={dataset}
                      allTranscripts={dataset.allTranscripts}
                    />
                  ) : (
                    <EmptyState
                      icon={<AlertCircle className="w-5 h-5 text-status-warning" />}
                      title={`Student outside Target Group (${getStatusLabel(selectedStudent.status)})`}
                      description="Outside target cohort. No 9-term matrix. View transcript only."
                      action={
                        <Button variant="primary" size="md" onClick={() => goToTab('transcript')}>
                          View Academic Transcript
                        </Button>
                      }
                    />
                  )
                ) : (
                  <EmptyState
                    icon={<GraduationCap className="w-6 h-6 text-ink-muted" />}
                    title="No student selected"
                    description="Search name/ID to view pathway."
                  />
                )}
              </div>
            )}

            {/* TAB: Student list (Target group) */}
            {activeView === 'student_list' && (
              <StudentListView
                dataset={dataset}
                onSelectCourse={handleSelectCourse}
                onSelectStudent={handleSelectStudent}
                initialSelectedStudent={selectedStudent}
              />
            )}

            {/* TAB: Performance report (Narrative Report excl. GC/VOV) */}
            {activeView === 'performance_report' && (
              <PerformanceReportView
                dataset={dataset}
                selectedStudent={selectedStudent}
                studentProfile={studentProfile}
                selectedIntakeCode={selectedIntakeCode}
                onSelectStudent={handleSelectStudent}
                onSelectCourse={handleSelectCourse}
              />
            )}

            {/* TAB: NE Plan (New Enrolment / Credit Transfer Pathway Planner) */}
            {activeView === 'ne_plan' && (
              <NEPlanView
                dataset={dataset}
                onSelectCourse={handleSelectCourse}
              />
            )}

            {/* TAB 2: Academic transcript */}
            {activeView === 'transcript' && (
              <div className="space-y-5">
                <StudentSearch
                  students={dataset.students}
                  selectedStudent={selectedStudent}
                  onSelectStudent={handleSelectStudent}
                />

                {selectedStudent && studentProfile ? (
                  <div className="space-y-4">
                    <StudentProfileCard
                      student={selectedStudent}
                      profile={studentProfile}
                      sheetCode={sheetResult.sheetCode}
                      intakeCode={selectedIntakeCode || selectedStudent.intake_course}
                      ruleMatched={sheetResult.ruleMatched}
                    />

                    <TranscriptSummary profile={studentProfile} />

                    <TranscriptTable
                      transcripts={studentProfile.transcripts}
                      exemptions={studentProfile.exemptions}
                      onSelectCourse={handleSelectCourse}
                    />
                  </div>
                ) : (
                  <EmptyState
                    icon={<GraduationCap className="w-6 h-6 text-ink-muted" />}
                    title="Select a student to view transcript"
                    description="Type student ID or name into the search bar above."
                  />
                )}
              </div>
            )}

            {/* TAB 3: Course Catalog & Prerequisites */}
            {activeView === 'catalog' && (
              <CourseCatalogView
                courseCatalog={dataset.courseCatalog}
                onSelectCourse={handleSelectCourse}
                selectedStudent={selectedStudent}
                studentProfile={studentProfile}
                currentSheetMapping={activeSheetMapping}
                currentIntakeCode={selectedIntakeCode || selectedStudent?.intake_course}
                isOjtEnabled={isOjtEnabled}
                students={dataset.students}
                transcriptsByStudent={dataset.transcriptsByStudent}
                exemptionsByStudent={dataset.exemptionsByStudent}
                sequenceSheets={dataset.sequenceSheets}
                currentTermInfo={dataset.currentTermInfo}
                minorsCatalog={dataset.minorsCatalog}
                minorRows={dataset.minorRows}
                onSelectStudent={(student: Student) => {
                  handleSelectStudent(student);
                  goToTab('pathway');
                }}
              />
            )}

            {/* TAB 4: Failed Students */}
            {activeView === 'failed' && (
              <FailedStudentsView
                dataset={dataset}
                onSelectStudent={(student: Student) => {
                  handleSelectStudent(student);
                  goToTab('pathway');
                }}
                onSelectCourse={handleSelectCourse}
                onSwitchToPathway={() => goToTab('pathway')}
              />
            )}

            {/* TAB 5: Course Planning */}
            {activeView === 'planning' && (
              <CoursePlanningView
                dataset={dataset}
                onSelectStudent={(student: Student) => {
                  handleSelectStudent(student);
                  goToTab('pathway');
                }}
                onSelectCourse={handleSelectCourse}
                onUpdateCourseCatalog={(updatedCatalog) => {
                  setDataset((prev) => ({
                    ...prev,
                    courseCatalog: updatedCatalog,
                    courseCount: updatedCatalog.size,
                  }));
                }}
              />
            )}
            {/* TAB 6: Smart Reschedule (lazy-mounted on first visit, then kept alive across tab switches) */}
            {(hasVisitedReschedule || activeView === 'reschedule') && (
              <div
                className={activeView === 'reschedule' ? 'block' : 'hidden'}
                aria-hidden={activeView !== 'reschedule'}
              >
                <RescheduleView
                  dataset={dataset}
                />
              </div>
            )}

            {/* TAB 7: Class Arrangement (Next-term class & timetable arrangement) */}
            {(hasVisitedClassArrangement || activeView === 'class_arrangement') && (
              <div
                className={activeView === 'class_arrangement' ? 'block' : 'hidden'}
                aria-hidden={activeView !== 'class_arrangement'}
              >
                <ClassArrangementView dataset={dataset} />
              </div>
            )}

            {/* TAB 8: Exam Documents (Official A4 exam document kit using shared Supabase data) */}
            {(hasVisitedExamDocuments || activeView === 'exam_documents') && (
              <div
                className={activeView === 'exam_documents' ? 'block' : 'hidden'}
                aria-hidden={activeView !== 'exam_documents'}
              >
                <ExamDocumentsView
                  dataset={dataset}
                  onOpenSupabaseHub={() => setIsSupabaseHubOpen(true)}
                  pendingPrefill={pendingExamPrefill}
                  onClearPrefill={() => setPendingExamPrefill(null)}
                />
              </div>
            )}

            {/* TAB 9: Attendance Review */}
            {(hasVisitedAttendanceReview || activeView === 'attendance_review') && (
              <div
                className={activeView === 'attendance_review' ? 'block' : 'hidden'}
                aria-hidden={activeView !== 'attendance_review'}
              >
                <AttendanceReviewView
                  dataset={dataset}
                  onSelectStudent={(student: Student) => {
                    handleSelectStudent(student);
                    goToTab('pathway');
                  }}
                />
              </div>
            )}

            {/* TAB 10: VOV Management */}
            {(hasVisitedVovManagement || activeView === 'vov_management') && (
              <div
                className={activeView === 'vov_management' ? 'block' : 'hidden'}
                aria-hidden={activeView !== 'vov_management'}
              >
                <VovManagementView
                  dataset={dataset}
                  onSelectStudent={(student: Student) => {
                    handleSelectStudent(student);
                    goToTab('pathway');
                  }}
                />
              </div>
            )}
          </div>
        ) : null}
        </>
        )}
      </main>

      {/* Course Detail Drawer */}
      {selectedCourseCode && studentProfile && (
        <CourseDetailDrawer
          courseCode={selectedCourseCode}
          slotSemester={selectedSlotSemester}
          isElectiveSlot={isElectiveSlot}
          profile={studentProfile}
          courseCatalog={dataset.courseCatalog}
          sequenceSheets={dataset.sequenceSheets}
          students={dataset.students}
          sheetCode={sheetResult.sheetCode}
          minorsCatalog={dataset.minorsCatalog}
          isOjtEnabled={isOjtEnabled}
          onToggleOjt={(val) => setIsOjtEnabled(val !== undefined ? val : !isOjtEnabled)}
          onClose={() => {
            setSelectedCourseCode(null);
            setSelectedSlotSemester(undefined);
            setIsElectiveSlot(false);
          }}
          onNavigateToCourse={(newCode) => setSelectedCourseCode(newCode)}
        />
      )}

      {/* Academic Rules Help Modal */}
      <AcademicRulesHelpModal
        isOpen={isHelpOpen}
        onClose={() => setIsHelpOpen(false)}
      />

      {/* Supabase Live Diagnostic & Data Hub */}
      <SupabaseDataHub
        isOpen={isSupabaseHubOpen}
        onClose={() => setIsSupabaseHubOpen(false)}
        onReloadDataset={() => fetchAcademicData()}
      />

      {/* File Upload / Data Source Modal */}
      <ModalShell
        isOpen={isUploadOpen}
        onClose={() => setIsUploadOpen(false)}
        title="Data Source & Backup Upload"
        subtitle="Sync Supabase or load Excel"
        icon={<Database className="w-4 h-4" />}
        maxWidthClass="max-w-3xl"
      >
        <FileUploadSection
          dataset={dataset}
          onDatasetLoaded={(newDataset) => {
            setDataset(newDataset);
            setIsUploadOpen(false);
          }}
          isExpanded={true}
          setIsExpanded={() => {}}
          onReloadFromSupabase={async (term) => {
            await fetchAcademicData(term);
            setIsUploadOpen(false);
          }}
        />
      </ModalShell>

      {/* Footer */}
      <footer className="border-t border-border-hairline bg-surface py-3 px-4 text-xs text-ink-muted no-print">
        <div className="max-w-[1720px] w-full mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-ink-primary">Swinburne Vietnam (Danang)</span>
            <span aria-hidden="true">·</span>
            <span>Academic Department</span>
            <span aria-hidden="true" className="hidden sm:inline">·</span>
            <span className="hidden sm:inline">Developed by Nguyen Dang Minh Duc (MBA)</span>
          </div>
        </div>
      </footer>
      </div>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <AuthGate>
      <PermissionsProvider>
        <AcademicAppContent />
      </PermissionsProvider>
    </AuthGate>
  );
}
