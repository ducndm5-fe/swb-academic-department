import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  GripVertical,
  RotateCcw,
  Search,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { Student } from '../../types';
import {
  ArrangementClassItem,
  ArrangementLecturer,
  ArrangementPlacement,
} from '../../types/classArrangement';
import { Button, StatusBadge } from '../ui';
import { findLecturerOverlaps } from '../../utils/classArrangement/conflictChecker';
import { formatSlotRangeLabel, formatTermMmmYy, getWeekdayLabel } from '../../utils/classArrangement/slotRules';

interface ClassRosterLecturerPanelProps {
  classes: ArrangementClassItem[];
  placements: ArrangementPlacement[];
  lecturers: ArrangementLecturer[];
  students: Student[];
  studentMap: Map<string, Student>;
  stdListBySubject: Map<string, string[]>;
  lecturerRlsWarning: string | null;
  isConfirmed: boolean;
  onUpdateClasses: (next: ArrangementClassItem[]) => void;
  onGoToMatrix: () => void;
}

export const ClassRosterLecturerPanel: React.FC<ClassRosterLecturerPanelProps> = ({
  classes,
  placements,
  lecturers,
  students,
  studentMap,
  stdListBySubject,
  lecturerRlsWarning,
  isConfirmed,
  onUpdateClasses,
  onGoToMatrix,
}) => {
  const [selectedClassId, setSelectedClassId] = useState<string>(classes[0]?.id || '');
  const [classSearch, setClassSearch] = useState('');
  const [lecturerSearch, setLecturerSearch] = useState('');
  const [comboboxQuery, setComboboxQuery] = useState('');
  const [comboboxOpen, setComboboxOpen] = useState(false);
  const [dragOverClassId, setDragOverClassId] = useState<string | null>(null);
  const [draggingLecturerKey, setDraggingLecturerKey] = useState<string | null>(null);

  // Student roster states
  const [rosterSearch, setRosterSearch] = useState('');
  const [rosterFilter, setRosterFilter] = useState<'ALL' | 'SELECTED' | 'UNSELECTED'>('ALL');
  const [addIdsInput, setAddIdsInput] = useState('');
  const [addFeedback, setAddFeedback] = useState<string | null>(null);
  const lastClickedIndexRef = useRef<number | null>(null);

  const activeClass = useMemo(
    () => classes.find((c) => c.id === selectedClassId) || classes[0] || null,
    [classes, selectedClassId]
  );

  const placementsByClassId = useMemo(() => {
    const map = new Map<string, ArrangementPlacement>();
    for (const p of placements) {
      map.set(p.class_id, p);
    }
    return map;
  }, [placements]);

  const lecturerOverlaps = useMemo(
    () => findLecturerOverlaps(classes, placements),
    [classes, placements]
  );

  const lecturerByKey = useMemo(() => {
    const map = new Map<string, ArrangementLecturer>();
    for (const lec of lecturers) {
      map.set(lec.lecturer_key.toLowerCase(), lec);
    }
    return map;
  }, [lecturers]);

  const filteredClasses = useMemo(() => {
    const q = classSearch.trim().toLowerCase();
    if (!q) return classes;
    return classes.filter(
      (c) =>
        c.class_name.toLowerCase().includes(q) ||
        c.unit_code.toLowerCase().includes(q) ||
        c.unit_name.toLowerCase().includes(q) ||
        (c.lecturer_key || '').toLowerCase().includes(q)
    );
  }, [classes, classSearch]);

  const filteredDragLecturers = useMemo(() => {
    const q = lecturerSearch.trim().toLowerCase();
    if (!q) return lecturers;
    return lecturers.filter(
      (l) =>
        l.full_name.toLowerCase().includes(q) ||
        l.lecturer_key.toLowerCase().includes(q) ||
        l.email_fpt.toLowerCase().includes(q)
    );
  }, [lecturers, lecturerSearch]);

  const filteredComboboxLecturers = useMemo(() => {
    const q = comboboxQuery.trim().toLowerCase();
    if (!q) return lecturers.slice(0, 40);
    return lecturers
      .filter(
        (l) =>
          l.full_name.toLowerCase().includes(q) ||
          l.lecturer_key.toLowerCase().includes(q) ||
          l.email_fpt.toLowerCase().includes(q)
      )
      .slice(0, 40);
  }, [lecturers, comboboxQuery]);

  const assignLecturer = (classId: string, lecturer: ArrangementLecturer | null) => {
    if (isConfirmed) return;
    onUpdateClasses(
      classes.map((c) =>
        c.id === classId
          ? {
              ...c,
              lecturer_key: lecturer ? lecturer.lecturer_key : null,
              lecturer_name: lecturer ? lecturer.full_name : null,
            }
          : c
      )
    );
  };

  // Universe of student IDs shown for active class = union(expected_student_ids, student_ids)
  const rosterRows = useMemo(() => {
    if (!activeClass) return [];
    const selectedSet = new Set(activeClass.student_ids.map((s) => s.toUpperCase()));
    const expectedSet = new Set(activeClass.expected_student_ids.map((s) => s.toUpperCase()));
    const allIdsSet = new Set<string>([...expectedSet, ...selectedSet]);

    const q = rosterSearch.trim().toLowerCase();
    const list = Array.from(allIdsSet)
      .map((code) => {
        const st = studentMap.get(code);
        return {
          studentCode: code,
          fullName: st?.full_name || 'Chưa có trong core_students',
          major: st?.major_intake || st?.course_intake || '—',
          intake: formatTermMmmYy(st?.intake_course || st?.intake),
          status: st?.status || '—',
          isSelected: selectedSet.has(code),
          isExpected: expectedSet.has(code),
        };
      })
      .filter((row) => {
        if (rosterFilter === 'SELECTED' && !row.isSelected) return false;
        if (rosterFilter === 'UNSELECTED' && row.isSelected) return false;
        if (!q) return true;
        return (
          row.studentCode.toLowerCase().includes(q) ||
          row.fullName.toLowerCase().includes(q) ||
          row.major.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.isSelected !== b.isSelected) return a.isSelected ? -1 : 1;
        return a.studentCode.localeCompare(b.studentCode);
      });

    return list;
  }, [activeClass, studentMap, rosterSearch, rosterFilter]);

  // Autocomplete candidate students to add by ID/name
  const addCandidateStudents = useMemo(() => {
    const q = addIdsInput.trim().toLowerCase();
    if (!q || q.includes(',') || q.includes(' ') || q.includes('\n')) return [];
    const currentSet = new Set((activeClass?.student_ids || []).map((s) => s.toUpperCase()));
    return students
      .filter(
        (s) =>
          !currentSet.has(s.student_code.toUpperCase()) &&
          (s.student_code.toLowerCase().includes(q) || s.full_name.toLowerCase().includes(q))
      )
      .slice(0, 6);
  }, [addIdsInput, students, activeClass]);

  const updateActiveStudentIds = (nextIds: string[]) => {
    if (!activeClass || isConfirmed) return;
    const deduped = Array.from(
      new Set(nextIds.map((id) => id.trim().toUpperCase()).filter(Boolean))
    );
    onUpdateClasses(
      classes.map((c) => (c.id === activeClass.id ? { ...c, student_ids: deduped } : c))
    );
  };

  const handleToggleStudentRow = (
    studentCode: string,
    index: number,
    event: React.MouseEvent | React.ChangeEvent
  ) => {
    if (!activeClass || isConfirmed) return;
    const shiftHeld = 'shiftKey' in event ? Boolean(event.shiftKey) : false;
    const currentSet = new Set(activeClass.student_ids.map((s) => s.toUpperCase()));
    const targetWillSelect = !currentSet.has(studentCode);

    if (shiftHeld && lastClickedIndexRef.current !== null) {
      const start = Math.min(lastClickedIndexRef.current, index);
      const end = Math.max(lastClickedIndexRef.current, index);
      for (let i = start; i <= end; i++) {
        const row = rosterRows[i];
        if (!row) continue;
        if (targetWillSelect) currentSet.add(row.studentCode);
        else currentSet.delete(row.studentCode);
      }
    } else {
      if (targetWillSelect) currentSet.add(studentCode);
      else currentSet.delete(studentCode);
    }

    lastClickedIndexRef.current = index;
    updateActiveStudentIds(Array.from(currentSet));
  };

  const handleSelectAllVisible = () => {
    if (!activeClass || isConfirmed) return;
    const next = new Set(activeClass.student_ids.map((s) => s.toUpperCase()));
    for (const r of rosterRows) {
      next.add(r.studentCode);
    }
    updateActiveStudentIds(Array.from(next));
  };

  const handleDeselectAllVisible = () => {
    if (!activeClass || isConfirmed) return;
    const visibleSet = new Set(rosterRows.map((r) => r.studentCode));
    const remaining = activeClass.student_ids.filter(
      (id) => !visibleSet.has(id.toUpperCase())
    );
    updateActiveStudentIds(remaining);
  };

  const handleClearAllSelection = () => {
    if (!activeClass || isConfirmed) return;
    updateActiveStudentIds([]);
  };

  const handleResetToExpected = () => {
    if (!activeClass || isConfirmed) return;
    updateActiveStudentIds([...activeClass.expected_student_ids]);
  };

  const handleLoadFromStdList = () => {
    if (!activeClass || isConfirmed) return;
    const fromStdList = stdListBySubject.get(activeClass.unit_code.toUpperCase()) || [];
    if (fromStdList.length === 0) return;
    updateActiveStudentIds([...activeClass.student_ids, ...fromStdList]);
    setAddFeedback(`Đã gộp ${fromStdList.length} sinh viên đang ghi danh ${activeClass.unit_code} từ core_class_enrollments.`);
    setTimeout(() => setAddFeedback(null), 3500);
  };

  const handleAddStudentIdsFromInput = (explicitCode?: string) => {
    if (!activeClass || isConfirmed) return;
    const raw = explicitCode ?? addIdsInput;
    const parsed = raw
      .split(/[\s,;\n\r\t]+/)
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);

    if (parsed.length === 0) return;

    const currentSet = new Set(activeClass.student_ids.map((s) => s.toUpperCase()));
    let addedCount = 0;
    let unfoundCount = 0;
    for (const id of parsed) {
      if (!currentSet.has(id)) {
        currentSet.add(id);
        addedCount++;
      }
      if (!studentMap.has(id)) {
        unfoundCount++;
      }
    }

    updateActiveStudentIds(Array.from(currentSet));
    setAddIdsInput('');
    setAddFeedback(
      unfoundCount > 0
        ? `Đã thêm ${addedCount} mã SV (${unfoundCount} mã chưa có trong core_students).`
        : `Đã thêm ${addedCount} sinh viên vào lớp ${activeClass.class_name}.`
    );
    setTimeout(() => setAddFeedback(null), 3500);
  };

  if (classes.length === 0) {
    return (
      <div className="bg-surface border border-border-hairline rounded-[var(--radius-lg)] p-8 text-center text-sm text-ink-muted">
        Chưa có lớp nào được tạo. Vui lòng chọn môn mở ở Bước 1 trước.
      </div>
    );
  }

  const assignedLec = activeClass?.lecturer_key
    ? lecturerByKey.get(activeClass.lecturer_key.toLowerCase())
    : null;
  const stdListForActiveUnit = activeClass
    ? stdListBySubject.get(activeClass.unit_code.toUpperCase()) || []
    : [];

  return (
    <div className="space-y-4">
      {lecturerRlsWarning && (
        <div className="rounded-[var(--radius-md)] border border-status-warning-border bg-status-warning-bg px-4 py-2.5 text-xs text-status-warning flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{lecturerRlsWarning}</span>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* LEFT COLUMN: Draggable Lecturers + Classes List */}
        <div className="xl:col-span-5 space-y-3">
          {/* Draggable Lecturer Strip */}
          <div className="bg-surface border border-border-hairline rounded-[var(--radius-lg)] p-3.5 shadow-(--shadow-card) space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-bold text-ink-primary flex items-center gap-1.5">
                <UserCheck className="w-4 h-4 text-brand-navy" />
                <span>Giảng viên (Kéo thả vào lớp bên dưới)</span>
              </div>
              <span className="text-[11px] font-mono tabular-nums text-ink-muted">
                {lecturers.length} GV
              </span>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={lecturerSearch}
                onChange={(e) => setLecturerSearch(e.target.value)}
                placeholder="Tìm tên hoặc mã GV (vd: nguyenvana)..."
                className="w-full h-8 pl-8 pr-3 text-xs bg-surface border border-border-hairline rounded-[var(--radius-md)] text-ink-primary placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-brand-red/25"
              />
            </div>

            <div className="max-h-36 overflow-y-auto flex flex-wrap gap-1.5 pt-0.5">
              {filteredDragLecturers.length === 0 ? (
                <span className="text-xs text-ink-muted py-2">Không tìm thấy giảng viên phù hợp.</span>
              ) : (
                filteredDragLecturers.map((lec) => (
                  <div
                    key={lec.lecturer_key}
                    draggable={!isConfirmed}
                    onDragStart={(e) => {
                      e.dataTransfer.setData('application/x-lecturer-key', lec.lecturer_key);
                      e.dataTransfer.effectAllowed = 'copy';
                      setDraggingLecturerKey(lec.lecturer_key);
                    }}
                    onDragEnd={() => {
                      setDraggingLecturerKey(null);
                      setDragOverClassId(null);
                    }}
                    title={`${lec.full_name} (${lec.email_fpt}) — Kéo thả vào lớp để gán`}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[var(--radius-sm)] border text-xs transition-colors ${
                      draggingLecturerKey === lec.lecturer_key
                        ? 'border-brand-navy bg-status-studying-bg text-brand-navy'
                        : 'border-border-hairline bg-surface-subtle/60 hover:bg-surface-subtle text-ink-primary'
                    } ${isConfirmed ? 'opacity-60' : 'cursor-grab active:cursor-grabbing'}`}
                  >
                    <GripVertical className="w-3 h-3 text-ink-muted shrink-0" />
                    <span className="font-mono font-semibold text-brand-navy">
                      {lec.lecturer_key}
                    </span>
                    <span className="text-ink-secondary truncate max-w-[140px]">
                      {lec.full_name}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Classes List */}
          <div className="bg-surface border border-border-hairline rounded-[var(--radius-lg)] shadow-(--shadow-card) overflow-hidden">
            <div className="p-3 border-b border-border-hairline flex items-center justify-between gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={classSearch}
                  onChange={(e) => setClassSearch(e.target.value)}
                  placeholder="Lọc lớp học, môn học..."
                  className="w-full h-8 pl-8 pr-3 text-xs bg-surface border border-border-hairline rounded-[var(--radius-md)] text-ink-primary placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-brand-red/25"
                />
              </div>
              <Button variant="primary" size="sm" onClick={onGoToMatrix}>
                <span>Ma trận</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Button>
            </div>

            <div className="max-h-[470px] overflow-y-auto divide-y divide-border-hairline">
              {filteredClasses.map((cls) => {
                const isSelected = activeClass?.id === cls.id;
                const isDragOver = dragOverClassId === cls.id;
                const placed = placementsByClassId.get(cls.id);
                const overlapWarnings = lecturerOverlaps.get(cls.id) || [];

                return (
                  <div
                    key={cls.id}
                    onClick={() => setSelectedClassId(cls.id)}
                    onDragOver={(e) => {
                      if (isConfirmed) return;
                      if (e.dataTransfer.types.includes('application/x-lecturer-key') || draggingLecturerKey) {
                        e.preventDefault();
                        setDragOverClassId(cls.id);
                      }
                    }}
                    onDragLeave={() => {
                      if (dragOverClassId === cls.id) setDragOverClassId(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragOverClassId(null);
                      if (isConfirmed) return;
                      const lecKey =
                        e.dataTransfer.getData('application/x-lecturer-key') || draggingLecturerKey;
                      if (!lecKey) return;
                      const lecObj = lecturerByKey.get(lecKey.toLowerCase());
                      if (lecObj) {
                        assignLecturer(cls.id, lecObj);
                        setSelectedClassId(cls.id);
                      }
                    }}
                    className={`p-3 cursor-pointer transition-colors ${
                      isDragOver
                        ? 'bg-status-studying-bg ring-2 ring-inset ring-brand-navy'
                        : isSelected
                        ? 'bg-brand-red-light/55'
                        : 'hover:bg-surface-subtle/60'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-xs text-ink-primary">
                            {cls.class_name}
                          </span>
                          <span className="text-[11px] font-semibold text-ink-muted">
                            {cls.program || '—'}
                          </span>
                          {placed && (
                            <span className="text-[11px] font-mono text-status-completed font-semibold">
                              {getWeekdayLabel(placed.weekday)} · {placed.room} · {formatSlotRangeLabel(placed.slot_ids)}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-ink-secondary truncate mt-0.5">
                          {cls.unit_name}
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="font-mono tabular-nums text-xs font-bold text-ink-primary">
                          {cls.student_ids.length} SV
                        </div>
                        {cls.expected_student_ids.length > 0 && (
                          <div className="font-mono tabular-nums text-[10px] text-ink-muted">
                            /{cls.expected_student_ids.length} dự kiến
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px]">
                      {cls.lecturer_key ? (
                        <span className="inline-flex items-center gap-1.5 text-brand-navy font-medium">
                          <span className="font-mono font-bold">{cls.lecturer_key}</span>
                          {cls.lecturer_name && <span className="text-ink-secondary">({cls.lecturer_name})</span>}
                        </span>
                      ) : (
                        <span className="text-status-warning font-medium">
                          Đang tìm giảng viên
                        </span>
                      )}

                      {overlapWarnings.length > 0 && (
                        <span
                          className="inline-flex items-center gap-1 text-status-warning font-semibold"
                          title={overlapWarnings.join('\n')}
                        >
                          <AlertTriangle className="w-3 h-3" />
                          <span>Trùng lịch GV</span>
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: Class Lecturer Combobox + Student Roster Confirmation */}
        {activeClass && (
          <div className="xl:col-span-7 bg-surface border border-border-hairline rounded-[var(--radius-lg)] shadow-(--shadow-card) p-4 space-y-4">
            {/* Class Header & Combobox */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-border-hairline">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-base font-bold font-mono text-ink-primary">
                    {activeClass.class_name}
                  </h3>
                  <StatusBadge
                    variant={
                      activeClass.program === 'CS'
                        ? 'studying'
                        : activeClass.program === 'BUS'
                        ? 'completed'
                        : activeClass.program === 'VOV'
                        ? 'exempt'
                        : activeClass.program
                        ? 'elective'
                        : 'failed'
                    }
                  >
                    {activeClass.program === 'MN-MMDESV'
                      ? 'Minor Design'
                      : activeClass.program || 'Chưa rõ'}
                  </StatusBadge>
                </div>
                <p className="text-xs text-ink-secondary mt-0.5">{activeClass.unit_name}</p>
              </div>

              {/* Searchable Lecturer Combobox */}
              <div className="relative min-w-[280px]">
                <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                  Giảng viên phụ trách (lưu prefix email_fpt)
                </label>
                <div className="flex items-center gap-1.5">
                  <div className="relative flex-1">
                    <input
                      type="text"
                      disabled={isConfirmed}
                      value={
                        comboboxOpen
                          ? comboboxQuery
                          : activeClass.lecturer_key
                          ? `${activeClass.lecturer_key}${
                              assignedLec?.full_name || activeClass.lecturer_name
                                ? ` — ${assignedLec?.full_name || activeClass.lecturer_name}`
                                : ''
                            }`
                          : ''
                      }
                      placeholder="Đang tìm giảng viên (gõ để chọn)..."
                      onFocus={() => {
                        if (isConfirmed) return;
                        setComboboxQuery('');
                        setComboboxOpen(true);
                      }}
                      onChange={(e) => {
                        setComboboxQuery(e.target.value);
                        setComboboxOpen(true);
                      }}
                      className="w-full h-9 px-3 text-xs bg-surface border border-border-hairline rounded-[var(--radius-md)] text-ink-primary placeholder:text-status-warning/90 focus:outline-none focus:ring-2 focus:ring-brand-red/25"
                    />
                    {comboboxOpen && (
                      <div
                        className="absolute z-30 left-0 right-0 mt-1 max-h-56 overflow-y-auto bg-surface border border-border-hairline rounded-[var(--radius-md)] shadow-(--shadow-elevated) divide-y divide-border-hairline"
                        onMouseLeave={() => setComboboxOpen(false)}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            assignLecturer(activeClass.id, null);
                            setComboboxOpen(false);
                          }}
                          className="w-full text-left px-3 py-2 text-xs text-status-warning hover:bg-surface-subtle font-medium"
                        >
                          Để trống (Đang tìm giảng viên)
                        </button>
                        {filteredComboboxLecturers.map((lec) => (
                          <button
                            key={lec.lecturer_key}
                            type="button"
                            onClick={() => {
                              assignLecturer(activeClass.id, lec);
                              setComboboxOpen(false);
                            }}
                            className="w-full text-left px-3 py-2 text-xs hover:bg-surface-subtle flex items-center justify-between gap-2"
                          >
                            <span className="font-medium text-ink-primary truncate">
                              {lec.full_name}
                            </span>
                            <span className="font-mono text-[11px] text-brand-navy shrink-0">
                              {lec.lecturer_key}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  {activeClass.lecturer_key && !isConfirmed && (
                    <button
                      type="button"
                      onClick={() => assignLecturer(activeClass.id, null)}
                      title="Bỏ chọn giảng viên (Đang tìm giảng viên)"
                      className="h-9 w-9 rounded-[var(--radius-md)] border border-border-hairline hover:bg-surface-subtle flex items-center justify-center text-ink-muted hover:text-status-failed shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Lecturer soft overlap notice */}
            {(lecturerOverlaps.get(activeClass.id) || []).length > 0 && (
              <div className="rounded-[var(--radius-md)] border border-status-warning-border bg-status-warning-bg px-3 py-2 text-xs text-status-warning space-y-0.5">
                {(lecturerOverlaps.get(activeClass.id) || []).map((msg, i) => (
                  <div key={i} className="flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>{msg}</span>
                  </div>
                ))}
              </div>
            )}

            {/* Student Confirmation Controls */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3 text-xs">
                  <span className="font-bold text-ink-primary flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-brand-red" />
                    <span>Xác nhận sinh viên trong lớp</span>
                  </span>
                  <span className="font-mono tabular-nums text-ink-secondary">
                    Đã chọn: <strong className="text-ink-primary">{activeClass.student_ids.length}</strong> SV
                    {activeClass.expected_student_ids.length > 0 && (
                      <> · Dự kiến: <strong>{activeClass.expected_student_ids.length}</strong></>
                    )}
                  </span>
                </div>

                {!isConfirmed && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button variant="outline" size="sm" onClick={handleSelectAllVisible}>
                      Chọn tất cả
                    </Button>
                    <Button variant="outline" size="sm" onClick={handleDeselectAllVisible}>
                      Bỏ chọn tất cả
                    </Button>
                    <Button variant="outline" size="sm" onClick={handleClearAllSelection}>
                      <Trash2 className="w-3.5 h-3.5 text-status-failed" />
                      <span>Xóa hết lựa chọn</span>
                    </Button>
                    {activeClass.expected_student_ids.length > 0 && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={handleResetToExpected}
                        title="Khôi phục danh sách sinh viên dự kiến"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Khôi phục dự kiến</span>
                      </Button>
                    )}
                    {stdListForActiveUnit.length > 0 && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={handleLoadFromStdList}
                        title="Gộp thêm sinh viên đang học môn này từ core_class_enrollments (chỉ đọc)"
                      >
                        <span>+ Từ DS ghi danh ({stdListForActiveUnit.length})</span>
                      </Button>
                    )}
                  </div>
                )}
              </div>

              {/* Add Students by ID Input + Quick Search */}
              {!isConfirmed && (
                <div className="relative space-y-1.5">
                  <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <UserPlus className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={addIdsInput}
                        onChange={(e) => setAddIdsInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddStudentIdsFromInput();
                          }
                        }}
                        placeholder="Thêm SV theo mã (gõ 1 mã hoặc dán nhiều mã cách nhau dấu phẩy/dòng, Enter để thêm)..."
                        className="w-full h-9 pl-8 pr-3 text-xs bg-surface border border-border-hairline rounded-[var(--radius-md)] text-ink-primary placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-brand-red/25"
                      />
                    </div>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => handleAddStudentIdsFromInput()}
                      disabled={!addIdsInput.trim()}
                    >
                      Thêm SV
                    </Button>
                  </div>

                  {addCandidateStudents.length > 0 && (
                    <div className="absolute z-20 left-0 right-24 bg-surface border border-border-hairline rounded-[var(--radius-md)] shadow-(--shadow-elevated) divide-y divide-border-hairline">
                      {addCandidateStudents.map((st) => (
                        <button
                          key={st.student_code}
                          type="button"
                          onClick={() => handleAddStudentIdsFromInput(st.student_code)}
                          className="w-full text-left px-3 py-2 text-xs hover:bg-surface-subtle flex items-center justify-between gap-2"
                        >
                          <span>
                            <strong className="font-mono text-ink-primary mr-2">
                              {st.student_code}
                            </strong>
                            <span className="text-ink-secondary">{st.full_name}</span>
                          </span>
                          <span className="text-[11px] text-ink-muted font-mono">
                            {st.major_intake || formatTermMmmYy(st.intake_course || st.intake)}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  {addFeedback && (
                    <div className="text-[11px] font-medium text-status-completed">
                      {addFeedback}
                    </div>
                  )}
                </div>
              )}

              {/* Roster Search & Status Filter */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="relative flex-1 max-w-xs">
                  <Search className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={rosterSearch}
                    onChange={(e) => setRosterSearch(e.target.value)}
                    placeholder="Lọc sinh viên trong danh sách..."
                    className="w-full h-8 pl-8 pr-3 text-xs bg-surface border border-border-hairline rounded-[var(--radius-md)] text-ink-primary placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-brand-red/25"
                  />
                </div>

                <div className="flex items-center gap-2 text-[11px] text-ink-muted">
                  <span className="hidden md:inline">Mẹo: Giữ Shift + Click để chọn nhiều dòng</span>
                  <div className="inline-flex items-center rounded-[var(--radius-md)] border border-border-hairline bg-surface-subtle p-0.5 text-xs">
                    {(['ALL', 'SELECTED', 'UNSELECTED'] as const).map((mode) => {
                      const labels = {
                        ALL: 'Tất cả',
                        SELECTED: 'Đã chọn',
                        UNSELECTED: 'Bỏ chọn',
                      };
                      return (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => setRosterFilter(mode)}
                          className={`px-2 py-0.5 rounded-[var(--radius-sm)] font-medium transition-colors ${
                            rosterFilter === mode
                              ? 'bg-surface text-ink-primary shadow-(--shadow-card)'
                              : 'text-ink-secondary hover:text-ink-primary'
                          }`}
                        >
                          {labels[mode]}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Roster Table */}
              <div className="border border-border-hairline rounded-[var(--radius-md)] overflow-hidden">
                <div className="max-h-[360px] overflow-y-auto">
                  {rosterRows.length === 0 ? (
                    <div className="p-6 text-center text-xs text-ink-muted">
                      Chưa có sinh viên nào trong danh sách lớp này. Hãy dùng ô "Thêm SV theo mã" phía trên để thêm sinh viên.
                    </div>
                  ) : (
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="sticky top-0 bg-surface-subtle border-b border-border-hairline z-10 text-ink-secondary font-semibold">
                        <tr>
                          <th className="py-2 px-3 w-10 text-center">Chọn</th>
                          <th className="py-2 px-3">Mã SV</th>
                          <th className="py-2 px-3">Họ và tên</th>
                          <th className="py-2 px-3">Intake / Ngành</th>
                          <th className="py-2 px-3">Nguồn</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-hairline">
                        {rosterRows.map((row, idx) => (
                          <tr
                            key={row.studentCode}
                            onClick={(e) => handleToggleStudentRow(row.studentCode, idx, e)}
                            className={`cursor-pointer select-none transition-colors ${
                              row.isSelected
                                ? 'bg-surface hover:bg-surface-subtle/60'
                                : 'bg-surface-subtle/40 text-ink-muted hover:bg-surface-subtle'
                            }`}
                          >
                            <td className="py-2 px-3 text-center">
                              <span
                                className={`w-4 h-4 rounded border inline-flex items-center justify-center transition-colors ${
                                  row.isSelected
                                    ? 'bg-brand-red border-brand-red text-white'
                                    : 'bg-surface border-border-hairline text-transparent'
                                }`}
                              >
                                <Check className="w-3 h-3 stroke-[2.5]" />
                              </span>
                            </td>
                            <td className="py-2 px-3 font-mono font-semibold text-ink-primary whitespace-nowrap">
                              {row.studentCode}
                            </td>
                            <td className="py-2 px-3 font-medium truncate max-w-[200px]">
                              {row.fullName}
                            </td>
                            <td className="py-2 px-3 text-[11px] text-ink-secondary truncate max-w-[180px]">
                              {row.intake} · {row.major}
                            </td>
                            <td className="py-2 px-3 text-[11px] whitespace-nowrap">
                              {row.isExpected ? (
                                <span className="text-ink-muted">Dự kiến</span>
                              ) : (
                                <span className="text-brand-navy font-medium">Thêm thủ công</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
