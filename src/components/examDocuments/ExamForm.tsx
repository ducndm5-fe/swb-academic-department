import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  FileText,
  Sparkles,
  Building,
  Calendar,
  Clock,
  BookOpen,
  UserCheck,
  CheckCircle2,
  Trash2,
  AlertTriangle,
  ChevronDown,
  Check,
  Search,
  Layers,
  Zap,
} from 'lucide-react';
import { ExamFormData, ExamStudent } from '../../types/examDocuments';
import {
  LecturerInfo,
  RescheduleCourseInfo,
  RescheduleStudent,
  ScheduleSession,
} from '../../types/reschedule';
import {
  ACADEMIC_SIGNER_OPTIONS,
  EXAM_SLOT_LIST,
  RECOMMENDED_ROOMS,
  FUNCTIONAL_ROOMS,
  SAMPLE_STUDENTS_RAW,
} from '../../utils/examDocuments/constants';
import {
  formatDateVN,
  normalizeDateToISO,
  isDateMatch,
  mapSwinSlotToExamSlot,
  formatSlotIdsToExamSlot,
  normalizeRoomName,
  formatExamStudentList,
  resolveAcademicSigner,
} from '../../utils/examDocuments/helpers';
import { normalizeIdentifier } from '../../utils/reschedule/dateUtils';
import { Button, ModalShell } from '../ui';

interface ExamFormProps {
  formData: ExamFormData;
  setFormData: React.Dispatch<React.SetStateAction<ExamFormData>>;
  students: ExamStudent[];
  onGenerate: () => void;
  courses: RescheduleCourseInfo[];
  sessions: ScheduleSession[];
  allStudents: RescheduleStudent[];
  lecturers: LecturerInfo[];
  selectedTermLabel: string;
  isSyncing: boolean;
}

export const ExamForm: React.FC<ExamFormProps> = ({
  formData,
  setFormData,
  students,
  onGenerate,
  courses,
  sessions,
  allStudents,
  lecturers,
  selectedTermLabel,
  isSyncing,
}) => {
  const [copiedSampleSuccess, setCopiedSampleSuccess] = useState(false);
  const [showSlotDropdown, setShowSlotDropdown] = useState(false);
  const [showRoomDropdown, setShowRoomDropdown] = useState(false);
  const [pendingFunctionalRoom, setPendingFunctionalRoom] = useState<string | null>(null);

  // Class selection state
  const [showClassDropdown, setShowClassDropdown] = useState(false);
  const [classSearchQuery, setClassSearchQuery] = useState('');
  const [autoMapNotification, setAutoMapNotification] = useState<string | null>(null);

  const slotDropdownRef = useRef<HTMLDivElement>(null);
  const roomDropdownRef = useRef<HTMLDivElement>(null);
  const classDropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdowns when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (slotDropdownRef.current && !slotDropdownRef.current.contains(e.target as Node)) {
        setShowSlotDropdown(false);
      }
      if (roomDropdownRef.current && !roomDropdownRef.current.contains(e.target as Node)) {
        setShowRoomDropdown(false);
      }
      if (classDropdownRef.current && !classDropdownRef.current.contains(e.target as Node)) {
        setShowClassDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleChange = (field: keyof ExamFormData, value: string | boolean) => {
    setFormData((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  // Filtered classes from shared `course_list`
  const filteredCourses = useMemo(() => {
    if (!classSearchQuery.trim()) return courses;
    const q = classSearchQuery.toLowerCase();
    return courses.filter(
      (c) =>
        c.className.toLowerCase().includes(q) ||
        c.subjectCode.toLowerCase().includes(q) ||
        c.subjectName.toLowerCase().includes(q) ||
        (c.lecturers && c.lecturers.toLowerCase().includes(q))
    );
  }, [courses, classSearchQuery]);

  // Sessions for the currently selected class from shared `sched_list`
  const classSchedules = useMemo(() => {
    if (!formData.selectedClass) return [];
    const targetNorm = normalizeIdentifier(formData.selectedClass);
    return sessions.filter((s) => normalizeIdentifier(s.className) === targetNorm);
  }, [formData.selectedClass, sessions]);

  // Unique lecturer names for datalist suggestions
  const lecturerNames = useMemo(() => {
    return Array.from(
      new Set(lecturers.map((l) => l.fullName.trim()).filter(Boolean))
    ).sort();
  }, [lecturers]);

  // Execute Auto-Mapping when user selects a class or picks a session
  const applyAutoMappingForClass = (
    targetClassName: string,
    targetDateISO?: string,
    explicitSession?: ScheduleSession
  ) => {
    const targetNorm = normalizeIdentifier(targetClassName);
    const matchedCourse = courses.find((c) => normalizeIdentifier(c.className) === targetNorm);

    // 1. Filter enrolled students of this class from shared `std_list` (prefer active students)
    const matchingClassStudents = allStudents.filter(
      (s) => normalizeIdentifier(s.className) === targetNorm
    );
    const activeClassStudents = matchingClassStudents.filter((s) => s.isActive !== false);
    const classStudents = (activeClassStudents.length > 0 ? activeClassStudents : matchingClassStudents)
      .slice()
      .sort((a, b) => a.studentId.localeCompare(b.studentId));
    const formattedStudentString = formatExamStudentList(classStudents);

    // 2. Format course name [CourseCode - CourseName]
    const fullCourseName = matchedCourse
      ? `${matchedCourse.subjectCode} - ${matchedCourse.subjectName}`
      : explicitSession
      ? `${explicitSession.courseCode} - ${explicitSession.courseName}`
      : targetClassName;

    // 3. Find matching schedule session
    const effectiveDateISO = targetDateISO || formData.examDate;
    let matchedSession = explicitSession;

    if (!matchedSession && sessions.length > 0) {
      const classSessions = sessions.filter(
        (s) => normalizeIdentifier(s.className) === targetNorm
      );

      matchedSession = classSessions.find((s) => isDateMatch(s.date, effectiveDateISO));

      if (!matchedSession && classSessions.length > 0) {
        matchedSession = classSessions.find((s) => s.isExam) || classSessions[0];
      }
    }

    const newProctor1 =
      matchedSession?.lecturer?.trim() ||
      matchedCourse?.lecturers ||
      formData.proctor1Name ||
      'Trần Văn An';
    const newProctor2 =
      matchedSession?.lecturer2?.trim() || formData.proctor2Name || '';
    const newRoom = matchedSession?.room
      ? normalizeRoomName(matchedSession.room)
      : formData.examRoom || 'CANBERRA';
    const newSlot =
      matchedSession && matchedSession.slotIds.length > 0
        ? formatSlotIdsToExamSlot(matchedSession.slotIds)
        : matchedSession?.rawSlot
        ? mapSwinSlotToExamSlot(matchedSession.rawSlot)
        : matchedCourse?.slot
        ? mapSwinSlotToExamSlot(matchedCourse.slot)
        : formData.examSlot;
    const newExamDate = matchedSession?.date
      ? normalizeDateToISO(matchedSession.date) || effectiveDateISO
      : effectiveDateISO;

    setFormData((prev) => ({
      ...prev,
      selectedClass: targetClassName,
      courseName: fullCourseName,
      examDate: newExamDate,
      proctor1Name: newProctor1,
      proctor2Name: newProctor2,
      examRoom: newRoom,
      examSlot: newSlot,
      studentListRaw: formattedStudentString || prev.studentListRaw,
    }));

    const mappedParts = [
      `Course: ${fullCourseName}`,
      `Proctor 1: ${newProctor1}`,
      matchedSession?.lecturer2 ? `Proctor 2: ${newProctor2}` : null,
      `Room: ${newRoom}`,
      `Slot: ${newSlot}`,
      `${classStudents.length} Students`,
    ].filter(Boolean);

    setAutoMapNotification(
      `Auto-mapped data for class ${targetClassName} (${mappedParts.join(' · ')})`
    );
    setTimeout(() => setAutoMapNotification(null), 5000);
  };

  // When date changes, check if it matches a session of the selected class
  const handleDateChange = (newDateISO: string) => {
    handleChange('examDate', newDateISO);

    if (formData.selectedClass && sessions.length > 0) {
      const targetNorm = normalizeIdentifier(formData.selectedClass);
      const matchedSession = sessions.find(
        (s) => normalizeIdentifier(s.className) === targetNorm && isDateMatch(s.date, newDateISO)
      );

      if (matchedSession) {
        const newProctor1 = matchedSession.lecturer?.trim() || formData.proctor1Name;
        const newProctor2 = matchedSession.lecturer2?.trim() || formData.proctor2Name;
        const newRoom = matchedSession.room
          ? normalizeRoomName(matchedSession.room)
          : formData.examRoom;
        const newSlot =
          matchedSession.slotIds.length > 0
            ? formatSlotIdsToExamSlot(matchedSession.slotIds)
            : matchedSession.rawSlot
            ? mapSwinSlotToExamSlot(matchedSession.rawSlot)
            : formData.examSlot;

        setFormData((prev) => ({
          ...prev,
          examDate: newDateISO,
          proctor1Name: newProctor1,
          proctor2Name: newProctor2,
          examRoom: newRoom,
          examSlot: newSlot,
        }));

        setAutoMapNotification(
          `Matched session on ${formatDateVN(newDateISO)}: Room ${newRoom} · ${newSlot} · Proctor 1: ${newProctor1}`
        );
        setTimeout(() => setAutoMapNotification(null), 4000);
      }
    }
  };

  const parseSelectedSlotIds = (slotStr: string): number[] => {
    const matches = [...slotStr.matchAll(/Slot\s*(\d+)/gi)].map((m) => Number.parseInt(m[1], 10));
    if (matches.length === 1) return [matches[0]];
    if (matches.length >= 2) {
      const min = Math.min(...matches);
      const max = Math.max(...matches);
      const res: number[] = [];
      for (let i = min; i <= max; i++) res.push(i);
      return res;
    }
    return [1, 2];
  };

  const selectedSlotIds = parseSelectedSlotIds(formData.examSlot);

  const handleToggleSlot = (slotId: number) => {
    const current = parseSelectedSlotIds(formData.examSlot);
    let next: number[] = [];

    if (current.includes(slotId)) {
      if (current.length === 1) return;

      if (slotId === Math.min(...current) || slotId === Math.max(...current)) {
        next = current.filter((id) => id !== slotId);
      } else {
        next = [slotId];
      }
    } else {
      const min = Math.min(...current);
      const max = Math.max(...current);

      if (slotId === min - 1 && max - slotId + 1 <= 3) {
        next = [slotId, ...current].sort((a, b) => a - b);
      } else if (slotId === max + 1 && slotId - min + 1 <= 3) {
        next = [...current, slotId].sort((a, b) => a - b);
      } else if (current.length === 1 && Math.abs(slotId - current[0]) <= 2) {
        const start = Math.min(slotId, current[0]);
        const end = Math.max(slotId, current[0]);
        next = [];
        for (let i = start; i <= end; i++) next.push(i);
      } else {
        next = [slotId];
      }
    }

    handleChange('examSlot', formatSlotIdsToExamSlot(next));
  };

  const handleApplyPresetSlots = (ids: number[]) => {
    handleChange('examSlot', formatSlotIdsToExamSlot(ids));
    setShowSlotDropdown(false);
  };

  const handleSelectRoom = (roomName: string) => {
    if (FUNCTIONAL_ROOMS.includes(roomName)) {
      setPendingFunctionalRoom(roomName);
      setShowRoomDropdown(false);
    } else {
      handleChange('examRoom', roomName);
      setShowRoomDropdown(false);
    }
  };

  const handleConfirmFunctionalRoom = () => {
    if (pendingFunctionalRoom) {
      handleChange('examRoom', pendingFunctionalRoom);
      setPendingFunctionalRoom(null);
    }
  };

  const handleCancelFunctionalRoom = () => {
    setPendingFunctionalRoom(null);
    setShowRoomDropdown(true);
  };

  const handlePreloadSample = () => {
    setFormData((prev) => ({
      ...prev,
      studentListRaw: SAMPLE_STUDENTS_RAW,
    }));
    setCopiedSampleSuccess(true);
    setTimeout(() => setCopiedSampleSuccess(false), 2500);
  };

  const handleClearStudents = () => {
    setFormData((prev) => ({
      ...prev,
      studentListRaw: '',
    }));
  };

  const isCurrentRoomFunctional = FUNCTIONAL_ROOMS.includes(formData.examRoom);

  return (
    <div className="bg-surface rounded-[var(--radius-lg)] shadow-(--shadow-card) border border-border-hairline p-5 sm:p-6 no-print relative">
      {/* Confirmation Modal for Functional Rooms */}
      <ModalShell
        isOpen={Boolean(pendingFunctionalRoom)}
        onClose={handleCancelFunctionalRoom}
        title="Room Selection Notice"
        subtitle={
          pendingFunctionalRoom
            ? `Selected room: ${pendingFunctionalRoom}`
            : undefined
        }
        icon={<AlertTriangle className="w-4 h-4 text-status-warning" />}
        maxWidthClass="max-w-md"
        footer={
          <>
            <Button variant="outline" size="md" onClick={handleCancelFunctionalRoom}>
              Select Another Room
            </Button>
            <Button variant="primary" size="md" onClick={handleConfirmFunctionalRoom}>
              <Check className="w-4 h-4" />
              <span>Keep This Room</span>
            </Button>
          </>
        }
      >
        <div className="p-3.5 bg-status-warning-bg border border-status-warning-border rounded-[var(--radius-md)] text-xs text-ink-secondary leading-relaxed">
          This is a general multi-purpose room commonly used for extracurricular activities. Are you sure you want to select <strong className="text-ink-primary">{pendingFunctionalRoom}</strong> for the examination?
        </div>
      </ModalShell>

      {/* Auto-Mapping Panel from Shared Pathway Supabase Data */}
      <div className="p-4 sm:p-5 bg-gradient-to-r from-[#EEF3FA]/70 via-surface to-surface-subtle/60 border border-[#C8D8ED] rounded-[var(--radius-lg)]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#C8D8ED]/60">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 bg-brand-navy text-white rounded-[var(--radius-sm)] shadow-xs">
              <Zap className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-xs sm:text-sm font-bold text-ink-primary uppercase tracking-wide">
                Automated Data Mapping from Shared Database
              </h2>
              <p className="text-[11px] text-ink-secondary">
                Select Class + Exam Date to auto-fill Course Name, Proctors 1 &amp; 2, Exam Room, Slot, and enrolled Student List.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs shrink-0">
            {isSyncing ? (
              <span className="text-[11px] font-semibold text-status-studying bg-status-studying-bg border border-status-studying-border px-2.5 py-1 rounded-full">
                Loading term data…
              </span>
            ) : (
              <span className="text-[11px] font-semibold text-status-completed bg-status-completed-bg border border-status-completed-border px-2.5 py-1 rounded-full flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-status-completed" />
                <span>
                  {courses.length} classes · {selectedTermLabel}
                </span>
              </span>
            )}
          </div>
        </div>

        {/* Class Selection Dropdown */}
        <div className="mt-4 relative" ref={classDropdownRef}>
          <label className="block text-xs font-semibold text-brand-navy uppercase tracking-wider mb-1.5 flex items-center justify-between">
            <span>1. Select Class from course_list ({selectedTermLabel}):</span>
            {formData.selectedClass && (
              <span className="text-[11px] text-status-completed font-semibold normal-case">
                Selected: <strong>{formData.selectedClass}</strong>
              </span>
            )}
          </label>

          <div className="relative">
            <button
              type="button"
              onClick={() => setShowClassDropdown((prev) => !prev)}
              className={`w-full pl-9 pr-8 py-2.5 text-left border rounded-[var(--radius-md)] bg-surface hover:border-brand-navy/40 focus:ring-2 focus:ring-brand-navy/20 outline-none font-semibold text-sm shadow-xs transition-colors flex items-center justify-between cursor-pointer ${
                formData.selectedClass
                  ? 'border-[#C8D8ED] text-brand-navy bg-[#EEF3FA]/30'
                  : 'border-border-hairline text-ink-primary'
              }`}
            >
              <span className="truncate">
                {formData.selectedClass ? (
                  <span className="flex items-center gap-2">
                    <span className="bg-brand-navy text-white px-2 py-0.5 rounded-md text-xs font-mono font-semibold">
                      {formData.selectedClass}
                    </span>
                    <span className="font-semibold text-ink-primary truncate">
                      {formData.courseName || 'Selected Class'}
                    </span>
                  </span>
                ) : (
                  <span className="text-ink-muted font-normal">
                    -- Click here to search and select class (e.g., COS10009_L01, MKT10007_L01...) --
                  </span>
                )}
              </span>
              <ChevronDown className="w-4 h-4 text-ink-secondary shrink-0" />
            </button>
            <Layers className="w-4 h-4 text-brand-navy absolute left-3 top-3 pointer-events-none" />
          </div>

          {showClassDropdown && (
            <div className="absolute left-0 right-0 top-full mt-1.5 z-40 bg-surface border border-border-hairline rounded-[var(--radius-lg)] shadow-(--shadow-overlay) p-3 space-y-2 max-h-80 flex flex-col">
              <div className="relative">
                <Search className="w-4 h-4 text-ink-muted absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={classSearchQuery}
                  onChange={(e) => setClassSearchQuery(e.target.value)}
                  placeholder="Type class code (COS10009), course title, or lecturer..."
                  className="w-full pl-9 pr-8 py-1.5 text-xs border border-border-hairline rounded-[var(--radius-md)] focus:ring-2 focus:ring-brand-navy/20 outline-none font-medium"
                  autoFocus
                />
                {classSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setClassSearchQuery('')}
                    className="absolute right-2.5 top-2 text-ink-muted hover:text-ink-primary text-xs font-bold"
                  >
                    ✕
                  </button>
                )}
              </div>

              <div className="flex-1 overflow-y-auto space-y-1 pr-1">
                {filteredCourses.length > 0 ? (
                  filteredCourses.map((c) => {
                    const isSelected = formData.selectedClass === c.className;
                    return (
                      <div
                        key={c.id || c.className}
                        onClick={() => {
                          applyAutoMappingForClass(c.className);
                          setShowClassDropdown(false);
                        }}
                        className={`p-2 rounded-[var(--radius-md)] text-xs cursor-pointer transition-colors flex items-center justify-between ${
                          isSelected
                            ? 'bg-brand-navy text-white font-semibold'
                            : 'hover:bg-surface-subtle text-ink-primary border border-transparent'
                        }`}
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span
                              className={`px-1.5 py-0.5 rounded-md font-mono font-semibold text-[11px] ${
                                isSelected ? 'bg-white text-brand-navy' : 'bg-surface-subtle text-ink-primary'
                              }`}
                            >
                              {c.className}
                            </span>
                            <span className="font-semibold">{c.subjectName}</span>
                          </div>
                          <div
                            className={`text-[10px] mt-0.5 ${
                              isSelected ? 'text-white/80' : 'text-ink-secondary'
                            }`}
                          >
                            Course code: {c.subjectCode}{' '}
                            {c.lecturers ? `· Lecturer: ${c.lecturers}` : ''}{' '}
                            {c.numberOfStudent != null ? `· ${c.numberOfStudent} Students` : ''}
                          </div>
                        </div>
                        {isSelected && <Check className="w-4 h-4 shrink-0 ml-2" />}
                      </div>
                    );
                  })
                ) : (
                  <div className="py-6 text-center text-xs text-ink-secondary">
                    {courses.length === 0 ? (
                      <p>No classes loaded for the selected term yet.</p>
                    ) : (
                      <p>No classes found matching &ldquo;{classSearchQuery}&rdquo;</p>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Quick select session from shared sched_list */}
        {formData.selectedClass && classSchedules.length > 0 && (
          <div className="mt-3.5 pt-3 border-t border-[#C8D8ED]/50">
            <div className="text-[11px] font-semibold text-ink-primary uppercase tracking-wide mb-1.5 flex items-center justify-between flex-wrap gap-1">
              <span className="flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-brand-navy" />
                <span>2. Quick select exam session from schedule of {formData.selectedClass}:</span>
              </span>
              <span className="text-[10px] text-ink-secondary font-normal">
                (Click a session to auto-map Date, Slot, Room, and Proctors)
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 max-h-56 overflow-y-auto pr-1">
              {classSchedules.map((session) => {
                const sessionDateISO = normalizeDateToISO(session.date);
                const isSelectedSession = sessionDateISO === formData.examDate;

                return (
                  <button
                    key={session.id}
                    type="button"
                    onClick={() => {
                      applyAutoMappingForClass(formData.selectedClass!, sessionDateISO, session);
                    }}
                    className={`p-2.5 rounded-[var(--radius-md)] text-left transition-colors border text-xs cursor-pointer ${
                      isSelectedSession
                        ? 'bg-brand-navy text-white border-brand-navy shadow-xs'
                        : session.isExam
                        ? 'bg-status-warning-bg/60 hover:bg-status-warning-bg text-ink-primary border-status-warning-border'
                        : 'bg-surface hover:bg-surface-subtle text-ink-primary border-border-hairline'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-bold truncate">
                        {session.isExam ? `★ ${session.sessionTitle}` : session.sessionTitle}
                      </span>
                      <span
                        className={`text-[11px] font-mono font-semibold shrink-0 ${
                          isSelectedSession ? 'text-white/90' : 'text-brand-navy'
                        }`}
                      >
                        {formatDateVN(session.date)}
                      </span>
                    </div>
                    <div
                      className={`text-[10px] truncate mt-1 ${
                        isSelectedSession ? 'text-white/80' : 'text-ink-secondary'
                      }`}
                    >
                      {session.slotIds.length > 0
                        ? formatSlotIdsToExamSlot(session.slotIds)
                        : session.rawSlot || 'Slot'}
                    </div>
                    <div
                      className={`text-[10px] flex items-center justify-between mt-1 pt-1 border-t ${
                        isSelectedSession
                          ? 'border-white/20 text-white/80'
                          : 'border-border-hairline text-ink-secondary'
                      }`}
                    >
                      <span>
                        Room: <strong>{session.room || 'CANBERRA'}</strong>
                      </span>
                      <span className="truncate ml-2">
                        {session.lecturer || 'Unassigned'}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {autoMapNotification && (
          <div className="mt-3 p-3 bg-status-completed-bg border border-status-completed-border rounded-[var(--radius-md)] text-xs text-status-completed font-medium flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-status-completed shrink-0" />
            <span className="flex-1">{autoMapNotification}</span>
          </div>
        )}
      </div>

      {/* Main Form Fields */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onGenerate();
        }}
        className="mt-6 space-y-6"
      >
        <datalist id="exam-lecturers-datalist">
          {lecturerNames.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>

        {/* Row 1: Exam Title, Exam Date, Exam Slot */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div>
            <label className="block text-xs font-semibold text-ink-primary uppercase tracking-wider mb-1.5">
              Exam / Assessment Title <span className="text-brand-red">*</span>
            </label>
            <input
              type="text"
              required
              value={formData.examName}
              onChange={(e) => handleChange('examName', e.target.value)}
              placeholder="e.g. PROGRESS TEST 2"
              className="w-full h-10 px-3.5 text-sm border border-border-hairline rounded-[var(--radius-md)] bg-surface text-ink-primary placeholder:text-ink-muted focus:border-brand-navy focus:ring-2 focus:ring-brand-navy/20 outline-none transition-colors font-medium"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-ink-primary uppercase tracking-wider mb-1.5 flex items-center justify-between">
              <span>
                Exam Date <span className="text-brand-red">*</span>
              </span>
              {formData.selectedClass && (
                <span className="text-[10px] text-brand-navy font-semibold lowercase">
                  (auto-mapped from schedule)
                </span>
              )}
            </label>
            <div className="relative">
              <input
                type="date"
                required
                value={formData.examDate}
                onChange={(e) => handleDateChange(e.target.value)}
                className="w-full h-10 pl-10 pr-3 text-sm border border-border-hairline rounded-[var(--radius-md)] bg-surface text-ink-primary focus:border-brand-navy focus:ring-2 focus:ring-brand-navy/20 outline-none transition-colors font-medium"
              />
              <Calendar className="w-4 h-4 text-ink-muted absolute left-3.5 top-3 pointer-events-none" />
            </div>
          </div>

          {/* Exam Slot */}
          <div ref={slotDropdownRef} className="relative">
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-semibold text-ink-primary uppercase tracking-wider">
                Exam Slot <span className="text-brand-red">*</span>
              </label>
              <span className="text-[11px] text-brand-navy font-semibold">
                {selectedSlotIds.length} contiguous slots
              </span>
            </div>

            <button
              type="button"
              onClick={() => {
                setShowSlotDropdown((prev) => !prev);
                setShowRoomDropdown(false);
              }}
              className="w-full h-10 pl-10 pr-8 text-sm text-left border border-border-hairline rounded-[var(--radius-md)] bg-surface hover:border-brand-navy/40 focus:ring-2 focus:ring-brand-navy/20 outline-none font-semibold text-ink-primary flex items-center justify-between shadow-xs transition-colors cursor-pointer"
            >
              <span className="truncate">{formData.examSlot}</span>
              <ChevronDown className="w-4 h-4 text-ink-secondary transition-transform duration-200" />
            </button>
            <Clock className="w-4 h-4 text-ink-muted absolute left-3.5 top-9 pointer-events-none" />

            {showSlotDropdown && (
              <div className="absolute left-0 right-0 top-full mt-1.5 z-40 bg-surface border border-border-hairline rounded-[var(--radius-lg)] shadow-(--shadow-overlay) p-3.5 space-y-2.5">
                <div className="flex items-center justify-between pb-2 border-b border-border-hairline text-xs">
                  <span className="font-semibold text-ink-primary">
                    Select up to 3 contiguous slots:
                  </span>
                  <span className="text-[10px] text-ink-secondary italic">(Check the boxes)</span>
                </div>

                <div className="max-h-60 overflow-y-auto space-y-1 pr-1">
                  {EXAM_SLOT_LIST.map((slot) => {
                    const isSelected = selectedSlotIds.includes(slot.id);
                    return (
                      <div
                        key={slot.id}
                        onClick={() => handleToggleSlot(slot.id)}
                        className={`flex items-center justify-between px-3 py-1.5 rounded-[var(--radius-md)] text-xs cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-[#EEF3FA] border border-[#C8D8ED] text-brand-navy font-semibold'
                            : 'hover:bg-surface-subtle text-ink-primary border border-transparent'
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => {}}
                            className="w-4 h-4 text-brand-navy rounded border-border-hairline focus:ring-brand-navy cursor-pointer"
                          />
                          <span className="font-semibold">{slot.name}</span>
                        </div>
                        <span className="text-[11px] font-mono text-ink-secondary">
                          {slot.timeRange}
                        </span>
                      </div>
                    );
                  })}
                </div>

                <div className="pt-2 border-t border-border-hairline">
                  <div className="text-[10px] uppercase font-bold text-ink-muted tracking-wider mb-1.5">
                    Standard 2-slot presets:
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleApplyPresetSlots([1, 2])}
                      className="text-[11px] px-2.5 py-1 bg-surface-subtle hover:bg-border-hairline rounded-[var(--radius-sm)] text-ink-primary font-medium cursor-pointer transition-colors"
                    >
                      Slot 1 - 2 (08:00 - 10:00)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleApplyPresetSlots([3, 4])}
                      className="text-[11px] px-2.5 py-1 bg-surface-subtle hover:bg-border-hairline rounded-[var(--radius-sm)] text-ink-primary font-medium cursor-pointer transition-colors"
                    >
                      Slot 3 - 4 (10:00 - 12:00)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleApplyPresetSlots([5, 6])}
                      className="text-[11px] px-2.5 py-1 bg-surface-subtle hover:bg-border-hairline rounded-[var(--radius-sm)] text-ink-primary font-medium cursor-pointer transition-colors"
                    >
                      Slot 5 - 6 (13:00 - 15:00)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleApplyPresetSlots([7, 8])}
                      className="text-[11px] px-2.5 py-1 bg-surface-subtle hover:bg-border-hairline rounded-[var(--radius-sm)] text-ink-primary font-medium cursor-pointer transition-colors"
                    >
                      Slot 7 - 8 (15:00 - 17:00)
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Row 2: Exam Room & Course Title */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div ref={roomDropdownRef} className="relative">
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-semibold text-ink-primary uppercase tracking-wider">
                Exam Room <span className="text-brand-red">*</span>
              </label>
              {isCurrentRoomFunctional ? (
                <span className="text-[10px] font-semibold text-status-warning bg-status-warning-bg px-2 py-0.5 rounded-full border border-status-warning-border flex items-center gap-1">
                  <AlertTriangle className="w-3 h-3 text-status-warning" />
                  General functional room
                </span>
              ) : (
                <span className="text-[10px] font-semibold text-status-completed bg-status-completed-bg px-2 py-0.5 rounded-full border border-status-completed-border flex items-center gap-1">
                  <Check className="w-3 h-3 text-status-completed" />
                  Standard exam room
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setShowRoomDropdown((prev) => !prev);
                setShowSlotDropdown(false);
              }}
              className={`w-full h-10 pl-10 pr-8 text-sm text-left border rounded-[var(--radius-md)] bg-surface hover:border-brand-navy/40 focus:ring-2 focus:ring-brand-navy/20 outline-none font-bold text-ink-primary flex items-center justify-between shadow-xs transition-colors cursor-pointer ${
                isCurrentRoomFunctional
                  ? 'border-status-warning-border bg-status-warning-bg/30'
                  : 'border-border-hairline'
              }`}
            >
              <span className="tracking-wide text-brand-navy font-bold">{formData.examRoom}</span>
              <ChevronDown className="w-4 h-4 text-ink-secondary transition-transform duration-200" />
            </button>
            <Building className="w-4 h-4 text-ink-muted absolute left-3.5 top-9 pointer-events-none" />

            {showRoomDropdown && (
              <div className="absolute left-0 right-0 top-full mt-1.5 z-40 bg-surface border border-border-hairline rounded-[var(--radius-lg)] shadow-(--shadow-overlay) overflow-hidden">
                <div className="p-3 border-b border-border-hairline bg-surface-subtle/60">
                  <div className="px-1 py-1 text-[11px] font-bold text-status-completed uppercase tracking-wider flex items-center justify-between">
                    <span>Standard Exam Rooms (Recommended)</span>
                    <span className="text-[10px] bg-status-completed-bg text-status-completed font-semibold px-2 py-0.5 rounded-full">
                      Recommend
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 mt-1.5">
                    {RECOMMENDED_ROOMS.map((room) => {
                      const isSelected = formData.examRoom === room;
                      return (
                        <button
                          key={room}
                          type="button"
                          onClick={() => handleSelectRoom(room)}
                          className={`flex items-center justify-between px-3 py-2 rounded-[var(--radius-md)] text-xs font-semibold transition-colors cursor-pointer text-left ${
                            isSelected
                              ? 'bg-status-completed text-white shadow-xs'
                              : 'bg-surface hover:bg-status-completed-bg text-status-completed border border-status-completed-border'
                          }`}
                        >
                          <span>{room}</span>
                          {isSelected && <Check className="w-3.5 h-3.5" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="p-3 bg-surface">
                  <div className="px-1 py-1 text-[11px] font-bold text-status-warning uppercase tracking-wider flex items-center justify-between">
                    <span className="flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3 text-status-warning" />
                      General Multi-Purpose Rooms (Notice)
                    </span>
                    <span className="text-[10px] bg-status-warning-bg text-status-warning font-semibold px-2 py-0.5 rounded-full">
                      After-hours
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 mt-1.5">
                    {FUNCTIONAL_ROOMS.map((room) => {
                      const isSelected = formData.examRoom === room;
                      return (
                        <button
                          key={room}
                          type="button"
                          onClick={() => handleSelectRoom(room)}
                          className={`flex items-center justify-between px-3 py-2 rounded-[var(--radius-md)] text-xs font-semibold transition-colors cursor-pointer text-left ${
                            isSelected
                              ? 'bg-status-warning text-white shadow-xs'
                              : 'bg-surface hover:bg-status-warning-bg text-status-warning border border-status-warning-border'
                          }`}
                        >
                          <span className="truncate">{room}</span>
                          {isSelected && <Check className="w-3.5 h-3.5" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-ink-primary uppercase tracking-wider mb-1.5 flex items-center justify-between">
              <span>
                Course Title <span className="text-brand-red">*</span>
              </span>
              {formData.selectedClass && (
                <span className="text-[10px] text-status-completed font-semibold">
                  Auto-filled by class
                </span>
              )}
            </label>
            <div className="relative">
              <input
                type="text"
                required
                value={formData.courseName}
                onChange={(e) => handleChange('courseName', e.target.value)}
                placeholder="e.g. COS10009 - Introduction to Programming"
                className="w-full h-10 pl-10 pr-3.5 text-sm border border-border-hairline rounded-[var(--radius-md)] bg-surface text-ink-primary placeholder:text-ink-muted focus:border-brand-navy focus:ring-2 focus:ring-brand-navy/20 outline-none transition-colors font-medium"
              />
              <BookOpen className="w-4 h-4 text-ink-muted absolute left-3.5 top-3 pointer-events-none" />
            </div>
            <p className="text-[11px] text-ink-secondary mt-1">
              Standard format:{' '}
              <code className="bg-surface-subtle text-ink-primary px-1 py-0.5 rounded font-mono">
                [Course Code - Course Name]
              </code>
            </p>
          </div>
        </div>

        {/* Row 3: Proctors & Academic Department Representative */}
        <div className="p-4 sm:p-5 bg-surface-subtle/50 border border-border-hairline rounded-[var(--radius-lg)] space-y-4">
          <div className="text-xs font-bold text-ink-primary uppercase tracking-wider flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-brand-navy" />
              <span>Proctor &amp; Academic Department Information</span>
            </div>
            {lecturers.length > 0 && (
              <span className="text-[11px] font-semibold text-brand-navy bg-[#EEF3FA] px-2.5 py-0.5 rounded-full border border-[#C8D8ED]">
                Synced {lecturers.length} lecturers from shared database
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-3">
              <label className="block text-xs font-semibold text-ink-primary mb-1">
                Proctor 1 Full Name
              </label>
              <input
                type="text"
                list="exam-lecturers-datalist"
                value={formData.proctor1Name}
                onChange={(e) => handleChange('proctor1Name', e.target.value)}
                placeholder="Main Lecturer"
                className="w-full h-10 px-3.5 text-sm border border-border-hairline rounded-[var(--radius-md)] bg-surface text-ink-primary focus:border-brand-navy focus:ring-2 focus:ring-brand-navy/20 outline-none transition-colors font-medium"
              />
              <div className="mt-2 flex items-center justify-between text-xs">
                <span className="text-[11px] text-ink-secondary">Signature format:</span>
                <span className="text-[10px] text-brand-navy font-semibold bg-[#EEF3FA] px-2 py-0.5 rounded-full">
                  Pre-printed name
                </span>
              </div>
              <div className="mt-1 h-9 bg-surface border border-border-hairline rounded-[var(--radius-md)] flex items-center justify-center px-2">
                <span className="text-brand-navy font-semibold text-xs truncate">
                  Pre-printed: {formData.proctor1Name || 'Giám thị 1'}
                </span>
              </div>
            </div>

            <div className="lg:col-span-3">
              <label className="block text-xs font-semibold text-ink-primary mb-1">
                Proctor 2 Full Name
              </label>
              <input
                type="text"
                list="exam-lecturers-datalist"
                value={formData.proctor2Name}
                onChange={(e) => handleChange('proctor2Name', e.target.value)}
                placeholder="Co-Lecturer or Proctor"
                className="w-full h-10 px-3.5 text-sm border border-border-hairline rounded-[var(--radius-md)] bg-surface text-ink-primary focus:border-brand-navy focus:ring-2 focus:ring-brand-navy/20 outline-none transition-colors font-medium"
              />
              <div className="mt-2 flex items-center justify-between text-xs">
                <span className="text-[11px] text-ink-secondary">Signature format:</span>
                <span className="text-[10px] text-brand-navy font-semibold bg-[#EEF3FA] px-2 py-0.5 rounded-full">
                  Pre-printed name
                </span>
              </div>
              <div className="mt-1 h-9 bg-surface border border-border-hairline rounded-[var(--radius-md)] flex items-center justify-center px-2">
                <span className="text-brand-navy font-semibold text-xs truncate">
                  Pre-printed: {formData.proctor2Name || 'Giám thị 2'}
                </span>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-semibold text-ink-primary">
                  Academic Head / Department Representative
                </label>
                <span className="text-[10px] text-brand-navy font-semibold bg-[#EEF3FA] px-2 py-0.5 rounded-full">
                  Select 1 of 3 options
                </span>
              </div>
              <div className="grid grid-cols-1 gap-1.5" role="radiogroup" aria-label="Academic Head or Department Representative">
                {ACADEMIC_SIGNER_OPTIONS.map((opt, idx) => {
                  const activeSigner = resolveAcademicSigner(formData);
                  const isSelected = activeSigner.id === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      onClick={() =>
                        setFormData((prev) => ({
                          ...prev,
                          academicRepRole: opt.id,
                          academicRepName: opt.name,
                        }))
                      }
                      className={`w-full px-3 py-2 rounded-[var(--radius-md)] border text-left transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                        isSelected
                          ? 'bg-[#EEF3FA] border-brand-navy text-brand-navy shadow-xs'
                          : 'bg-surface border-border-hairline text-ink-primary hover:bg-surface-subtle'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                            isSelected
                              ? 'border-brand-navy bg-brand-navy text-white'
                              : 'border-slate-300 bg-surface'
                          }`}
                        >
                          {isSelected && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                        </span>
                        <div className="min-w-0">
                          <div className="text-[11px] text-ink-secondary font-medium leading-tight">
                            Option {idx + 1}: {opt.roleTitle}
                          </div>
                          <div className="text-xs font-bold text-ink-primary truncate">
                            {opt.name}
                          </div>
                        </div>
                      </div>
                      {opt.isFixed && (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-[var(--radius-sm)] bg-surface border border-border-hairline text-ink-secondary shrink-0">
                          Fixed
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Row 4: Student List Textarea */}
        <div>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2">
            <div>
              <label className="block text-xs font-semibold text-ink-primary uppercase tracking-wider flex items-center gap-1.5 flex-wrap">
                <span>
                  Paste Student List <span className="text-brand-red">*</span>
                </span>
                {formData.selectedClass && (
                  <span className="text-[11px] text-status-completed font-semibold bg-status-completed-bg px-2 py-0.5 rounded-full border border-status-completed-border">
                    Auto-loaded from std_list ({formData.selectedClass})
                  </span>
                )}
              </label>
              <p className="text-[11px] text-ink-secondary">
                Format:{' '}
                <code className="bg-surface-subtle text-ink-primary px-1 py-0.5 rounded font-mono">
                  StudentID | Full Name
                </code>{' '}
                (one student per line, manual editing or paste allowed)
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs bg-[#EEF3FA] text-brand-navy font-semibold px-2.5 py-1 rounded-[var(--radius-sm)] border border-[#C8D8ED]">
                Detected: {students.length} students
              </span>
              <button
                type="button"
                onClick={handlePreloadSample}
                className="text-xs font-medium text-ink-primary bg-surface-subtle hover:bg-border-hairline border border-border-hairline px-2.5 py-1 rounded-[var(--radius-sm)] flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-status-warning" />
                <span>Load Sample (22 Students)</span>
              </button>
              {formData.studentListRaw && (
                <button
                  type="button"
                  onClick={handleClearStudents}
                  className="text-xs font-medium text-status-failed hover:bg-status-failed-bg border border-status-failed-border px-2.5 py-1 rounded-[var(--radius-sm)] flex items-center gap-1 transition-colors cursor-pointer"
                  title="Clear student list"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear</span>
                </button>
              )}
            </div>
          </div>

          <textarea
            required
            rows={7}
            value={formData.studentListRaw}
            onChange={(e) => handleChange('studentListRaw', e.target.value)}
            placeholder={`Paste student list here or select a Class above to auto-fill. Example:\nSWD00435 | Bạch Thị Trà My\nSWD00457 | Nguyễn Ngọc Tú Quỳnh\nSWD00460 | Nguyễn Thị Ngọc Hà`}
            className="w-full p-3.5 font-mono text-xs border border-border-hairline rounded-[var(--radius-md)] bg-surface text-ink-primary focus:border-brand-navy focus:ring-2 focus:ring-brand-navy/20 outline-none leading-relaxed"
          />

          {copiedSampleSuccess && (
            <p className="text-xs text-status-completed font-medium mt-1.5 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" />
              Successfully loaded 22 sample students!
            </p>
          )}
        </div>

        {/* Row 5: Incident Report toggle & Generate */}
        <div className="pt-3 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-t border-border-hairline">
          <label className="flex items-center gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={formData.includeIncidentReport}
              onChange={(e) => handleChange('includeIncidentReport', e.target.checked)}
              className="w-4 h-4 text-brand-navy rounded border-border-hairline focus:ring-brand-navy cursor-pointer"
            />
            <span className="text-xs font-semibold text-ink-primary">
              Include Document 6: Exam Incident Report (07.15-BM)
            </span>
          </label>

          <Button type="submit" variant="navy" size="lg">
            <FileText className="w-4 h-4" />
            <span>Generate Exam Documents</span>
          </Button>
        </div>
      </form>
    </div>
  );
};
