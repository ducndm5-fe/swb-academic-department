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
        title="Multi-purpose room notice"
        subtitle={
          pendingFunctionalRoom
            ? `Selected room: ${pendingFunctionalRoom}`
            : undefined
        }
        icon={<AlertTriangle className="w-4 h-4 text-status-warning" />}
        maxWidthClass="max-w-md"
        footer={
          <>
            <Button variant="outline" size="md" onClick={handleCancelFunctionalRoom} className="whitespace-nowrap shrink-0">
              Change Room
            </Button>
            <Button variant="primary" size="md" onClick={handleConfirmFunctionalRoom} className="whitespace-nowrap shrink-0">
              <Check className="w-4 h-4" />
              <span>Keep Room</span>
            </Button>
          </>
        }
      >
        <div className="p-3.5 bg-status-warning-bg border border-status-warning-border rounded-[var(--radius-md)] text-xs text-ink-secondary leading-relaxed">
          This is a general multi-purpose room often used for extracurricular activities. Confirm using <strong className="text-ink-primary">{pendingFunctionalRoom}</strong> for this exam?
        </div>
      </ModalShell>

      {/* Section 1: Smart Class & Schedule Auto-Fill */}
      <div className="pb-5 border-b border-border-hairline">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline text-brand-navy flex items-center justify-center shrink-0">
              <Zap className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-ink-primary tracking-tight">
                Class &amp; Schedule Mapping
              </h2>
              <p className="text-xs text-ink-secondary truncate">
                Pick a class and session to auto-fill title, room, slot, proctors, and roster.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs shrink-0 tabular-nums">
            {isSyncing ? (
              <span className="text-xs font-medium text-status-studying">
                Syncing {selectedTermLabel}…
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary">
                <CheckCircle2 className="w-3.5 h-3.5 text-status-completed" />
                <span>{courses.length} classes</span>
                <span aria-hidden="true">·</span>
                <span>{selectedTermLabel}</span>
              </span>
            )}
          </div>
        </div>

        {/* Class Selection Combobox */}
        <div className="relative" ref={classDropdownRef}>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-xs font-semibold text-ink-primary">
              Class ({selectedTermLabel})
            </label>
            {formData.selectedClass && (
              <span className="text-xs text-status-completed font-medium">
                Active: <strong className="font-mono">{formData.selectedClass}</strong>
              </span>
            )}
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={() => setShowClassDropdown((prev) => !prev)}
              className={`w-full h-10 pl-9 pr-8 text-left border rounded-[var(--radius-md)] bg-surface hover:border-brand-navy/40 focus:ring-2 focus:ring-brand-navy/20 outline-none text-sm transition-colors flex items-center justify-between cursor-pointer ${
                formData.selectedClass
                  ? 'border-brand-navy/35 bg-surface-subtle/40 text-ink-primary'
                  : 'border-border-hairline text-ink-primary'
              }`}
            >
              <span className="truncate">
                {formData.selectedClass ? (
                  <span className="flex items-center gap-2">
                    <span className="font-mono font-bold text-brand-navy text-xs">
                      {formData.selectedClass}
                    </span>
                    <span aria-hidden="true" className="text-ink-muted">·</span>
                    <span className="font-medium text-ink-primary truncate">
                      {formData.courseName || 'Selected Class'}
                    </span>
                  </span>
                ) : (
                  <span className="text-ink-muted font-normal">
                    Search &amp; select class (e.g., COS10009_L01, MKT10007_L01)…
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
                  placeholder="Filter by class code, course title, or lecturer…"
                  className="w-full pl-9 pr-8 py-1.5 text-xs border border-border-hairline rounded-[var(--radius-md)] focus:ring-2 focus:ring-brand-navy/20 outline-none font-medium"
                  autoFocus
                />
                {classSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setClassSearchQuery('')}
                    className="absolute right-2.5 top-1.5 text-ink-muted hover:text-ink-primary text-xs font-bold px-1"
                    aria-label="Clear search"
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
                        className={`px-3 py-2 rounded-[var(--radius-md)] text-xs cursor-pointer transition-colors flex items-center justify-between ${
                          isSelected
                            ? 'bg-brand-navy text-white font-semibold'
                            : 'hover:bg-surface-subtle text-ink-primary'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className={`font-mono font-bold text-[11px] shrink-0 ${
                                isSelected ? 'text-white' : 'text-brand-navy'
                              }`}
                            >
                              {c.className}
                            </span>
                            <span className="font-semibold truncate">{c.subjectName}</span>
                          </div>
                          <div
                            className={`text-[11px] mt-0.5 tabular-nums truncate ${
                              isSelected ? 'text-white/80' : 'text-ink-secondary'
                            }`}
                          >
                            {c.subjectCode}
                            {c.lecturers ? ` · ${c.lecturers}` : ''}
                            {c.numberOfStudent != null ? ` · ${c.numberOfStudent} students` : ''}
                          </div>
                        </div>
                        {isSelected && <Check className="w-4 h-4 shrink-0 ml-2" />}
                      </div>
                    );
                  })
                ) : (
                  <div className="py-6 text-center text-xs text-ink-secondary">
                    {courses.length === 0 ? (
                      <p>No classes loaded for the selected term.</p>
                    ) : (
                      <p>No classes matching &ldquo;{classSearchQuery}&rdquo;</p>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Quick select session from shared sched_list */}
        {formData.selectedClass && classSchedules.length > 0 && (
          <div className="mt-4 pt-3.5 border-t border-border-hairline/70">
            <div className="text-xs font-semibold text-ink-primary mb-2 flex items-center justify-between flex-wrap gap-2">
              <span className="flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-brand-navy" />
                <span>Sessions for {formData.selectedClass}</span>
              </span>
              <span className="text-[11px] text-ink-muted font-normal">
                Click any session to sync Date, Slot, Room &amp; Proctors
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 max-h-48 overflow-y-auto pr-1">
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
                    className={`px-3 py-2 rounded-[var(--radius-md)] text-left transition-colors border text-xs cursor-pointer ${
                      isSelectedSession
                        ? 'bg-brand-navy text-white border-brand-navy shadow-xs'
                        : session.isExam
                        ? 'bg-status-warning-bg/70 hover:bg-status-warning-bg text-ink-primary border-status-warning-border'
                        : 'bg-surface hover:bg-surface-subtle text-ink-primary border-border-hairline'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold truncate">
                        {session.isExam ? `Exam · ${session.sessionTitle}` : session.sessionTitle}
                      </span>
                      <span
                        className={`text-[11px] font-mono tabular-nums font-semibold shrink-0 ${
                          isSelectedSession ? 'text-white/90' : 'text-brand-navy'
                        }`}
                      >
                        {formatDateVN(session.date)}
                      </span>
                    </div>
                    <div
                      className={`text-[11px] truncate mt-1 tabular-nums ${
                        isSelectedSession ? 'text-white/80' : 'text-ink-secondary'
                      }`}
                    >
                      {session.slotIds.length > 0
                        ? formatSlotIdsToExamSlot(session.slotIds)
                        : session.rawSlot || 'Slot'}
                      {' · '}
                      {session.room || 'CANBERRA'}
                    </div>
                    <div
                      className={`text-[11px] truncate mt-0.5 ${
                        isSelectedSession ? 'text-white/75' : 'text-ink-muted'
                      }`}
                    >
                      {session.lecturer || 'Unassigned'}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {autoMapNotification && (
          <div className="mt-3 px-3 py-2 bg-status-completed-bg border border-status-completed-border rounded-[var(--radius-md)] text-xs text-status-completed font-medium flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-status-completed shrink-0" />
            <span className="flex-1 truncate">{autoMapNotification}</span>
          </div>
        )}
      </div>

      {/* Main Form Fields */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onGenerate();
        }}
        className="mt-5 space-y-5"
      >
        <datalist id="exam-lecturers-datalist">
          {lecturerNames.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>

        {/* Row 1: Exam Title, Exam Date, Exam Slot */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-ink-primary mb-1.5">
              Exam Title <span className="text-brand-red">*</span>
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
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-semibold text-ink-primary">
                Exam Date <span className="text-brand-red">*</span>
              </label>
              {formData.selectedClass && (
                <span className="text-[11px] text-brand-navy font-medium">
                  Auto-synced
                </span>
              )}
            </div>
            <div className="relative">
              <input
                type="date"
                required
                value={formData.examDate}
                onChange={(e) => handleDateChange(e.target.value)}
                className="w-full h-10 pl-10 pr-3 text-sm font-mono tabular-nums border border-border-hairline rounded-[var(--radius-md)] bg-surface text-ink-primary focus:border-brand-navy focus:ring-2 focus:ring-brand-navy/20 outline-none transition-colors font-medium"
              />
              <Calendar className="w-4 h-4 text-ink-muted absolute left-3.5 top-3 pointer-events-none" />
            </div>
          </div>

          {/* Exam Slot */}
          <div ref={slotDropdownRef} className="relative">
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-semibold text-ink-primary">
                Exam Slot <span className="text-brand-red">*</span>
              </label>
              <span className="text-[11px] text-ink-secondary font-mono tabular-nums">
                {selectedSlotIds.length} slots
              </span>
            </div>

            <button
              type="button"
              onClick={() => {
                setShowSlotDropdown((prev) => !prev);
                setShowRoomDropdown(false);
              }}
              className="w-full h-10 pl-10 pr-8 text-sm text-left border border-border-hairline rounded-[var(--radius-md)] bg-surface hover:border-brand-navy/40 focus:ring-2 focus:ring-brand-navy/20 outline-none font-semibold text-ink-primary flex items-center justify-between transition-colors cursor-pointer"
            >
              <span className="truncate font-mono text-xs">{formData.examSlot}</span>
              <ChevronDown className="w-4 h-4 text-ink-secondary shrink-0" />
            </button>
            <Clock className="w-4 h-4 text-ink-muted absolute left-3.5 top-9 pointer-events-none" />

            {showSlotDropdown && (
              <div className="absolute left-0 right-0 top-full mt-1.5 z-40 bg-surface border border-border-hairline rounded-[var(--radius-lg)] shadow-(--shadow-overlay) p-3.5 space-y-2.5">
                <div className="flex items-center justify-between pb-2 border-b border-border-hairline text-xs">
                  <span className="font-semibold text-ink-primary">
                    Contiguous slots (max 3)
                  </span>
                  <span className="text-[11px] text-ink-muted">Click to toggle</span>
                </div>

                <div className="max-h-56 overflow-y-auto space-y-1 pr-1">
                  {EXAM_SLOT_LIST.map((slot) => {
                    const isSelected = selectedSlotIds.includes(slot.id);
                    return (
                      <div
                        key={slot.id}
                        onClick={() => handleToggleSlot(slot.id)}
                        className={`flex items-center justify-between px-3 py-1.5 rounded-[var(--radius-md)] text-xs cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-surface-subtle border border-brand-navy/35 text-brand-navy font-semibold'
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
                        <span className="text-[11px] font-mono tabular-nums text-ink-secondary">
                          {slot.timeRange}
                        </span>
                      </div>
                    );
                  })}
                </div>

                <div className="pt-2 border-t border-border-hairline">
                  <div className="text-[11px] font-semibold text-ink-muted mb-1.5">
                    Quick presets
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleApplyPresetSlots([1, 2])}
                      className="text-[11px] font-mono tabular-nums px-2.5 py-1.5 bg-surface-subtle hover:bg-border-hairline rounded-[var(--radius-sm)] text-ink-primary font-medium cursor-pointer transition-colors whitespace-nowrap"
                    >
                      S1–2 · 08:00–10:00
                    </button>
                    <button
                      type="button"
                      onClick={() => handleApplyPresetSlots([3, 4])}
                      className="text-[11px] font-mono tabular-nums px-2.5 py-1.5 bg-surface-subtle hover:bg-border-hairline rounded-[var(--radius-sm)] text-ink-primary font-medium cursor-pointer transition-colors whitespace-nowrap"
                    >
                      S3–4 · 10:00–12:00
                    </button>
                    <button
                      type="button"
                      onClick={() => handleApplyPresetSlots([5, 6])}
                      className="text-[11px] font-mono tabular-nums px-2.5 py-1.5 bg-surface-subtle hover:bg-border-hairline rounded-[var(--radius-sm)] text-ink-primary font-medium cursor-pointer transition-colors whitespace-nowrap"
                    >
                      S5–6 · 13:00–15:00
                    </button>
                    <button
                      type="button"
                      onClick={() => handleApplyPresetSlots([7, 8])}
                      className="text-[11px] font-mono tabular-nums px-2.5 py-1.5 bg-surface-subtle hover:bg-border-hairline rounded-[var(--radius-sm)] text-ink-primary font-medium cursor-pointer transition-colors whitespace-nowrap"
                    >
                      S7–8 · 15:00–17:00
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Row 2: Exam Room & Course Title */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div ref={roomDropdownRef} className="relative">
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-semibold text-ink-primary">
                Exam Room <span className="text-brand-red">*</span>
              </label>
              {isCurrentRoomFunctional ? (
                <span className="text-[11px] font-medium text-status-warning flex items-center gap-1">
                  <AlertTriangle className="w-3 h-3" />
                  Multi-purpose room
                </span>
              ) : (
                <span className="text-[11px] font-medium text-status-completed flex items-center gap-1">
                  <Check className="w-3 h-3" />
                  Standard room
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setShowRoomDropdown((prev) => !prev);
                setShowSlotDropdown(false);
              }}
              className={`w-full h-10 pl-10 pr-8 text-sm text-left border rounded-[var(--radius-md)] bg-surface hover:border-brand-navy/40 focus:ring-2 focus:ring-brand-navy/20 outline-none font-bold flex items-center justify-between transition-colors cursor-pointer ${
                isCurrentRoomFunctional
                  ? 'border-status-warning-border bg-status-warning-bg/25'
                  : 'border-border-hairline'
              }`}
            >
              <span className="tracking-wide text-brand-navy font-bold">{formData.examRoom}</span>
              <ChevronDown className="w-4 h-4 text-ink-secondary shrink-0" />
            </button>
            <Building className="w-4 h-4 text-ink-muted absolute left-3.5 top-9 pointer-events-none" />

            {showRoomDropdown && (
              <div className="absolute left-0 right-0 top-full mt-1.5 z-40 bg-surface border border-border-hairline rounded-[var(--radius-lg)] shadow-(--shadow-overlay) overflow-hidden">
                <div className="p-3 border-b border-border-hairline bg-surface-subtle/50">
                  <div className="px-1 pb-1.5 text-[11px] font-semibold text-status-completed flex items-center justify-between">
                    <span>Standard Exam Rooms</span>
                    <span className="text-ink-muted font-normal">Recommended</span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {RECOMMENDED_ROOMS.map((room) => {
                      const isSelected = formData.examRoom === room;
                      return (
                        <button
                          key={room}
                          type="button"
                          onClick={() => handleSelectRoom(room)}
                          className={`flex items-center justify-between px-3 py-2 rounded-[var(--radius-md)] text-xs font-semibold transition-colors cursor-pointer text-left ${
                            isSelected
                              ? 'bg-status-completed text-white'
                              : 'bg-surface hover:bg-status-completed-bg text-ink-primary border border-border-hairline'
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
                  <div className="px-1 pb-1.5 text-[11px] font-semibold text-status-warning flex items-center justify-between">
                    <span className="flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3" />
                      Multi-Purpose Rooms
                    </span>
                    <span className="text-ink-muted font-normal">After-hours</span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {FUNCTIONAL_ROOMS.map((room) => {
                      const isSelected = formData.examRoom === room;
                      return (
                        <button
                          key={room}
                          type="button"
                          onClick={() => handleSelectRoom(room)}
                          className={`flex items-center justify-between px-3 py-2 rounded-[var(--radius-md)] text-xs font-semibold transition-colors cursor-pointer text-left ${
                            isSelected
                              ? 'bg-status-warning text-white'
                              : 'bg-surface hover:bg-status-warning-bg text-ink-primary border border-border-hairline'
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
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-semibold text-ink-primary">
                Course Title <span className="text-brand-red">*</span>
              </label>
              <span className="text-[11px] text-ink-muted">
                {formData.selectedClass ? 'Auto-filled · [Code - Name]' : 'Format: [Code - Name]'}
              </span>
            </div>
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
          </div>
        </div>

        {/* Row 3: Proctors & Academic Signer (left) + Student Roster (right) */}
        <div className="pt-5 border-t border-border-hairline grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Left Column: Proctors & Signer */}
          <div className="lg:col-span-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-ink-primary">
                <UserCheck className="w-4 h-4 text-brand-navy" />
                <span>Proctors &amp; Signer</span>
              </div>
              {lecturers.length > 0 && (
                <span className="text-[11px] text-ink-secondary tabular-nums">
                  {lecturers.length} lecturers synced
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-ink-primary mb-1.5">
                  Proctor 1
                </label>
                <input
                  type="text"
                  list="exam-lecturers-datalist"
                  value={formData.proctor1Name}
                  onChange={(e) => handleChange('proctor1Name', e.target.value)}
                  placeholder="Main Lecturer"
                  className="w-full h-10 px-3.5 text-sm border border-border-hairline rounded-[var(--radius-md)] bg-surface text-ink-primary focus:border-brand-navy focus:ring-2 focus:ring-brand-navy/20 outline-none transition-colors font-medium"
                />
                <p className="mt-1 text-[11px] text-ink-muted truncate">
                  A4 print: <span className="text-brand-navy font-medium">{formData.proctor1Name || 'Giám thị 1'}</span>
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink-primary mb-1.5">
                  Proctor 2
                </label>
                <input
                  type="text"
                  list="exam-lecturers-datalist"
                  value={formData.proctor2Name}
                  onChange={(e) => handleChange('proctor2Name', e.target.value)}
                  placeholder="Co-Lecturer or Proctor"
                  className="w-full h-10 px-3.5 text-sm border border-border-hairline rounded-[var(--radius-md)] bg-surface text-ink-primary focus:border-brand-navy focus:ring-2 focus:ring-brand-navy/20 outline-none transition-colors font-medium"
                />
                <p className="mt-1 text-[11px] text-ink-muted truncate">
                  A4 print: <span className="text-brand-navy font-medium">{formData.proctor2Name || 'Giám thị 2'}</span>
                </p>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-semibold text-ink-primary">
                  Department Signer
                </label>
                <span className="text-[11px] text-ink-muted">
                  Printed on A4 footer
                </span>
              </div>
              <div className="grid grid-cols-1 gap-1.5" role="radiogroup" aria-label="Academic Head or Department Representative">
                {ACADEMIC_SIGNER_OPTIONS.map((opt) => {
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
                          ? 'bg-surface-subtle border-brand-navy text-brand-navy'
                          : 'bg-surface border-border-hairline text-ink-primary hover:bg-surface-subtle/60'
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
                          <div className="text-[11px] text-ink-secondary font-medium leading-tight truncate">
                            {opt.roleTitle}
                          </div>
                          <div className="text-xs font-bold text-ink-primary truncate">
                            {opt.name}
                          </div>
                        </div>
                      </div>
                      {opt.isFixed && (
                        <span className="text-[11px] text-ink-muted shrink-0">
                          Fixed
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right Column: Student Roster */}
          <div className="lg:col-span-6 flex flex-col">
            <div className="flex items-center justify-between gap-2 mb-1.5 flex-wrap">
              <div className="flex items-center gap-2 min-w-0">
                <label className="text-xs font-bold text-ink-primary">
                  Student Roster <span className="text-brand-red">*</span>
                </label>
                <span className="text-xs font-mono tabular-nums text-brand-navy font-semibold">
                  {students.length} students
                </span>
                {formData.selectedClass && (
                  <span className="text-[11px] text-status-completed truncate">
                    · {formData.selectedClass}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handlePreloadSample}
                  className="whitespace-nowrap shrink-0"
                  title="Load 22 sample students"
                >
                  <Sparkles className="w-3.5 h-3.5 text-status-warning" />
                  <span>Sample</span>
                </Button>
                {formData.studentListRaw && (
                  <Button
                    type="button"
                    variant="danger"
                    size="sm"
                    onClick={handleClearStudents}
                    className="whitespace-nowrap shrink-0"
                    title="Clear student list"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear</span>
                  </Button>
                )}
              </div>
            </div>

            <textarea
              required
              rows={10}
              value={formData.studentListRaw}
              onChange={(e) => handleChange('studentListRaw', e.target.value)}
              placeholder={`Paste student list (StudentID | Full Name, one per line) or select a class above:\nSWD00435 | Bạch Thị Trà My\nSWD00457 | Nguyễn Ngọc Tú Quỳnh\nSWD00460 | Nguyễn Thị Ngọc Hà`}
              className="w-full flex-1 min-h-[210px] p-3.5 font-mono text-xs border border-border-hairline rounded-[var(--radius-md)] bg-surface text-ink-primary focus:border-brand-navy focus:ring-2 focus:ring-brand-navy/20 outline-none leading-relaxed resize-y"
            />

            <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-ink-muted">
              <span>
                Format: <code className="font-mono text-ink-secondary">StudentID | Full Name</code>
              </span>
              {copiedSampleSuccess && (
                <span className="text-status-completed font-medium flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Loaded 22 students
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Row 5: Incident Report toggle & Preview Action */}
        <div className="pt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-border-hairline">
          <label className="flex items-center gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={formData.includeIncidentReport}
              onChange={(e) => handleChange('includeIncidentReport', e.target.checked)}
              className="w-4 h-4 text-brand-navy rounded border-border-hairline focus:ring-brand-navy cursor-pointer"
            />
            <span className="text-xs font-semibold text-ink-primary">
              Include Incident Report (07.15-BM)
            </span>
          </label>

          <div className="flex items-center justify-between sm:justify-end gap-4">
            <span className="hidden md:inline text-xs text-ink-secondary font-mono tabular-nums">
              {formatDateVN(formData.examDate)} · {formData.examRoom} · {students.length} students
            </span>
            <Button type="submit" variant="navy" size="md" className="whitespace-nowrap shrink-0">
              <FileText className="w-4 h-4" />
              <span>Preview Docs</span>
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
};
