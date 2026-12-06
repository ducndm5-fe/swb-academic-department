import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Ban,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Lock,
  Minus,
  Plus,
  Search,
} from 'lucide-react';
import { CourseInfo, ClosedCourseRecord } from '../../types';
import {
  ArrangementProgram,
  OpenCourseItem,
  UnitProgramLookup,
} from '../../types/classArrangement';
import { Button, StatusBadge } from '../ui';
import { formatTermMmmYy, getSlotSpanRule } from '../../utils/classArrangement/slotRules';

interface OpenCoursesStepProps {
  termCode: string;
  termLabel: string;
  openCourses: OpenCourseItem[];
  closedCourses: ClosedCourseRecord[];
  unitProgramMap: Map<string, UnitProgramLookup>;
  courseCatalog: Map<string, CourseInfo>;
  isConfirmed: boolean;
  onUpdateOpenCourses: (next: OpenCourseItem[]) => void;
  onSyncClassesAndNextStep: () => void;
}

export const OpenCoursesStep: React.FC<OpenCoursesStepProps> = ({
  termCode,
  termLabel,
  openCourses,
  closedCourses,
  unitProgramMap,
  courseCatalog,
  isConfirmed,
  onUpdateOpenCourses,
  onSyncClassesAndNextStep,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [programFilter, setProgramFilter] = useState<
    'ALL' | ArrangementProgram | 'ADDED' | 'UNMAPPED'
  >('ALL');
  const [showClosedDetails, setShowClosedDetails] = useState(false);
  const [addSequenceCode, setAddSequenceCode] = useState('');

  const closedSet = useMemo(
    () => new Set(closedCourses.map((c) => c.unit_code.trim().toUpperCase())),
    [closedCourses]
  );

  // Additional courses in sequence_mapping / MN-MMDESV / VOV / added_courses not yet in openCourses (and not closed)
  const addableSequenceUnits = useMemo(() => {
    const existing = new Set(openCourses.map((c) => c.unit_code.toUpperCase()));
    const list: Array<{ code: string; name: string; lookup: UnitProgramLookup }> = [];
    for (const [code, lookup] of unitProgramMap.entries()) {
      if (existing.has(code) || closedSet.has(code)) continue;
      const cat = courseCatalog.get(code);
      list.push({
        code,
        name: cat?.name || code,
        lookup,
      });
    }
    return list.sort((a, b) => a.code.localeCompare(b.code));
  }, [unitProgramMap, openCourses, closedSet, courseCatalog]);

  const filteredCourses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return openCourses.filter((item) => {
      if (programFilter === 'UNMAPPED') {
        if (item.in_sequence_mapping) return false;
      } else if (programFilter === 'ADDED') {
        if (!item.is_added && item.source_tag !== 'added') return false;
      } else if (programFilter !== 'ALL') {
        if (item.program !== programFilter) return false;
      }
      if (!q) return true;
      return (
        item.unit_code.toLowerCase().includes(q) ||
        item.unit_name.toLowerCase().includes(q) ||
        (item.sheet_codes || []).some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [openCourses, searchQuery, programFilter]);

  const stats = useMemo(() => {
    const activeOpen = openCourses.filter((c) => c.is_open && c.in_sequence_mapping);
    const totalClasses = activeOpen.reduce((sum, c) => sum + Math.max(1, c.class_count), 0);
    const unmappedCount = openCourses.filter((c) => !c.in_sequence_mapping).length;
    return {
      totalCandidates: openCourses.length,
      openCoursesCount: activeOpen.length,
      totalClasses,
      unmappedCount,
    };
  }, [openCourses]);

  const toggleCourseOpen = (unitCode: string) => {
    if (isConfirmed) return;
    onUpdateOpenCourses(
      openCourses.map((c) => {
        if (c.unit_code !== unitCode || !c.in_sequence_mapping) return c;
        const nextOpen = !c.is_open;
        return {
          ...c,
          is_open: nextOpen,
          class_count: nextOpen ? Math.max(1, c.class_count) : c.class_count,
        };
      })
    );
  };

  const changeClassCount = (unitCode: string, delta: number) => {
    if (isConfirmed) return;
    onUpdateOpenCourses(
      openCourses.map((c) => {
        if (c.unit_code !== unitCode || !c.in_sequence_mapping) return c;
        const nextCount = Math.max(1, Math.min(12, c.class_count + delta));
        return {
          ...c,
          is_open: true,
          class_count: nextCount,
        };
      })
    );
  };

  const changeProgramChoice = (unitCode: string, program: ArrangementProgram) => {
    if (isConfirmed) return;
    onUpdateOpenCourses(
      openCourses.map((c) => {
        if (c.unit_code !== unitCode) return c;
        return { ...c, program };
      })
    );
  };

  const handleAddSequenceCourse = () => {
    if (isConfirmed || !addSequenceCode) return;
    const target = addableSequenceUnits.find((u) => u.code === addSequenceCode);
    if (!target) return;

    const newItem: OpenCourseItem = {
      unit_code: target.code,
      unit_name: target.name,
      program: target.lookup.primaryProgram,
      available_programs: target.lookup.programs,
      sheet_codes: target.lookup.sheetCodes,
      in_sequence_mapping: true,
      is_added: target.lookup.sourceTag === 'added',
      source_tag: target.lookup.sourceTag,
      is_open: true,
      class_count: 1,
      expected_students: 0,
      retake_students: 0,
      elective_students: 0,
    };

    onUpdateOpenCourses([newItem, ...openCourses]);
    setAddSequenceCode('');
  };

  return (
    <div className="space-y-4">
      {/* Closed courses exclusion & unmapped warnings */}
      {(closedCourses.length > 0 || stats.unmappedCount > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {closedCourses.length > 0 && (
            <div className="rounded-[var(--radius-md)] border border-border-hairline bg-surface px-4 py-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-ink-primary font-semibold">
                  <Ban className="w-4 h-4 text-status-warning shrink-0" />
                  <span>
                    Đã tự động loại <span className="font-mono tabular-nums">{closedCourses.length}</span> môn đang đóng ở kỳ <strong className="font-mono">{formatTermMmmYy(termCode || termLabel)}</strong> theo bảng <code className="font-mono">closed_courses</code>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowClosedDetails((v) => !v)}
                  className="inline-flex items-center gap-1 text-ink-secondary hover:text-ink-primary font-medium shrink-0"
                >
                  <span>{showClosedDetails ? 'Ẩn' : 'Xem mã môn'}</span>
                  {showClosedDetails ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>
              </div>
              {showClosedDetails && (
                <div className="mt-2 pt-2 border-t border-border-hairline flex flex-wrap gap-1.5">
                  {closedCourses.map((cc) => (
                    <span
                      key={cc.unit_code}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[var(--radius-sm)] bg-surface-subtle border border-border-hairline font-mono text-[11px] text-ink-secondary"
                      title={cc.unit_name || cc.unit_code}
                    >
                      {cc.unit_code}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {stats.unmappedCount > 0 && (
            <div className="rounded-[var(--radius-md)] border border-status-failed-border bg-status-failed-bg px-4 py-3 text-xs text-status-failed flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="leading-relaxed">
                <span className="font-semibold">
                  Có <span className="font-mono tabular-nums">{stats.unmappedCount}</span> môn chưa có mapping ngành/nhóm môn.
                </span>{' '}
                Hệ thống khóa tạo lớp đối với các môn này vì khung slot (CS: 4 slot; BUS/MCMN/Minor Design: 3 slot; VOV: 2 slot) phải được xác định từ <code className="font-mono">sequence_mapping</code> hoặc khai báo ngành hợp lệ.
              </div>
            </div>
          )}
        </div>
      )}

      {/* Summary & Action Toolbar */}
      <div className="bg-surface border border-border-hairline rounded-[var(--radius-lg)] p-4 shadow-(--shadow-card) space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <div>
              <span className="text-ink-muted">Môn dự kiến: </span>
              <span className="font-bold font-mono tabular-nums text-ink-primary">{stats.totalCandidates}</span>
            </div>
            <div className="h-3.5 w-px bg-border-hairline" />
            <div>
              <span className="text-ink-muted">Môn mở xếp lớp: </span>
              <span className="font-bold font-mono tabular-nums text-status-completed">{stats.openCoursesCount}</span>
            </div>
            <div className="h-3.5 w-px bg-border-hairline" />
            <div>
              <span className="text-ink-muted">Tổng số lớp dự kiến mở: </span>
              <span className="font-bold font-mono tabular-nums text-brand-navy">{stats.totalClasses}</span>
            </div>
          </div>

          <Button
            variant="primary"
            size="md"
            onClick={onSyncClassesAndNextStep}
            disabled={stats.openCoursesCount === 0}
          >
            <span>Xác nhận môn &amp; sang Bước 2 ({stats.totalClasses} lớp)</span>
            <ArrowRight className="w-4 h-4" />
          </Button>
        </div>

        {/* Search, Filter & Add Sequence Course */}
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-2.5 pt-2 border-t border-border-hairline">
          <div className="flex flex-wrap items-center gap-2 flex-1">
            <div className="relative flex-1 min-w-[200px] max-w-xs">
              <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm mã môn, tên môn..."
                className="w-full h-9 pl-8 pr-3 text-xs bg-surface border border-border-hairline rounded-[var(--radius-md)] text-ink-primary placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-brand-red/25 focus:border-brand-red"
              />
            </div>

            <div className="inline-flex flex-wrap items-center rounded-[var(--radius-md)] border border-border-hairline bg-surface-subtle p-0.5 text-xs gap-0.5">
              {(
                ['ALL', 'CS', 'BUS', 'MCMN', 'MN-MMDESV', 'VOV', 'ADDED', 'UNMAPPED'] as const
              ).map((key) => {
                const labelMap: Record<typeof key, string> = {
                  ALL: 'Tất cả',
                  CS: 'CS (4 slot)',
                  BUS: 'BUS (3 slot)',
                  MCMN: 'MCMN (3 slot)',
                  'MN-MMDESV': 'Minor Design (3 slot)',
                  VOV: 'VOV (2 slot)',
                  ADDED: 'Môn Added',
                  UNMAPPED: 'Chưa mapping',
                };
                const isActive = programFilter === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setProgramFilter(key)}
                    className={`px-2.5 py-1 rounded-[var(--radius-sm)] font-medium transition-colors whitespace-nowrap ${
                      isActive
                        ? 'bg-surface text-ink-primary shadow-(--shadow-card)'
                        : 'text-ink-secondary hover:text-ink-primary'
                    }`}
                  >
                    {labelMap[key]}
                  </button>
                );
              })}
            </div>
          </div>

          {!isConfirmed && addableSequenceUnits.length > 0 && (
            <div className="flex items-center gap-2">
              <select
                value={addSequenceCode}
                onChange={(e) => setAddSequenceCode(e.target.value)}
                className="h-9 px-2.5 text-xs bg-surface border border-border-hairline rounded-[var(--radius-md)] text-ink-primary max-w-[280px]"
                aria-label="Thêm môn từ danh mục đã mapping"
              >
                <option value="">+ Thêm môn từ sequence / Design / VOV / Added...</option>
                {addableSequenceUnits.map((u) => (
                  <option key={u.code} value={u.code}>
                    {u.code} — {u.name} ({u.lookup.programs.join('/')})
                  </option>
                ))}
              </select>
              <Button
                variant="outline"
                size="sm"
                onClick={handleAddSequenceCourse}
                disabled={!addSequenceCode}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Thêm môn</span>
              </Button>
            </div>
          )}
        </div>
      </div>

      {/* Courses Table */}
      <div className="bg-surface border border-border-hairline rounded-[var(--radius-lg)] shadow-(--shadow-card) overflow-hidden">
        {filteredCourses.length === 0 ? (
          <div className="p-8 text-center text-sm text-ink-muted">
            <BookOpen className="w-6 h-6 mx-auto mb-2 text-ink-muted/70" />
            Không có môn học nào khớp bộ lọc hiện tại.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-border-hairline bg-surface-subtle/70 text-ink-secondary font-semibold">
                  <th className="py-2.5 px-3 w-11 text-center">Mở</th>
                  <th className="py-2.5 px-3">Mã môn</th>
                  <th className="py-2.5 px-3">Tên môn học</th>
                  <th className="py-2.5 px-3">Ngành (sequence_mapping)</th>
                  <th className="py-2.5 px-3">Quy tắc slot</th>
                  <th className="py-2.5 px-3 text-right">SV dự kiến</th>
                  <th className="py-2.5 px-3 text-center w-36">Số lớp mở</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-hairline">
                {filteredCourses.map((course) => {
                  const slotRule = getSlotSpanRule(course.program);
                  const isLockedUnmapped = !course.in_sequence_mapping;
                  const multiProgram = (course.available_programs?.length || 0) > 1;

                  return (
                    <tr
                      key={course.unit_code}
                      className={`transition-colors ${
                        isLockedUnmapped
                          ? 'bg-status-failed-bg/35'
                          : course.is_open
                          ? 'hover:bg-surface-subtle/50'
                          : 'bg-surface-subtle/30 opacity-70'
                      }`}
                    >
                      <td className="py-2.5 px-3 text-center">
                        {isLockedUnmapped ? (
                          <span
                            title="Chưa có trong sequence_mapping — không thể mở lớp"
                            className="inline-flex items-center justify-center w-5 h-5 rounded text-status-failed"
                          >
                            <Lock className="w-3.5 h-3.5" />
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={isConfirmed}
                            onClick={() => toggleCourseOpen(course.unit_code)}
                            aria-label={`Chọn mở môn ${course.unit_code}`}
                            className={`w-5 h-5 rounded border inline-flex items-center justify-center transition-colors ${
                              course.is_open
                                ? 'bg-brand-red border-brand-red text-white'
                                : 'bg-surface border-border-hairline text-transparent hover:border-ink-muted'
                            } disabled:opacity-50`}
                          >
                            <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                          </button>
                        )}
                      </td>

                      <td className="py-2.5 px-3 font-mono font-bold text-ink-primary whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span>{course.unit_code}</span>
                          {course.is_added && (
                            <span className="font-sans text-[10px] font-semibold px-1.5 py-0.5 rounded bg-status-elective-bg text-status-elective border border-status-elective-border">
                              Added
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 text-ink-primary max-w-[280px]">
                        <div className="font-medium truncate" title={course.unit_name}>
                          {course.unit_name}
                        </div>
                        {course.sheet_codes && course.sheet_codes.length > 0 && (
                          <div className="text-[11px] text-ink-muted font-mono truncate">
                            {course.sheet_codes.join(', ')}
                          </div>
                        )}
                      </td>

                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {isLockedUnmapped ? (
                          <StatusBadge variant="failed">Chưa mapping</StatusBadge>
                        ) : multiProgram && !isConfirmed ? (
                          <select
                            value={course.program || ''}
                            onChange={(e) =>
                              changeProgramChoice(
                                course.unit_code,
                                e.target.value as ArrangementProgram
                              )
                            }
                            className="h-7 px-2 text-xs font-semibold rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-ink-primary"
                            title="Môn thuộc nhiều nhóm ngành/chương trình"
                          >
                            {course.available_programs!.map((p) => (
                              <option key={p} value={p}>
                                {p === 'MN-MMDESV' ? 'Minor Design' : p}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <StatusBadge
                            variant={
                              course.program === 'CS'
                                ? 'studying'
                                : course.program === 'BUS'
                                ? 'completed'
                                : course.program === 'VOV'
                                ? 'exempt'
                                : 'elective'
                            }
                          >
                            {course.program === 'MN-MMDESV' ? 'Minor Design' : course.program}
                          </StatusBadge>
                        )}
                      </td>

                      <td className="py-2.5 px-3 text-ink-secondary whitespace-nowrap font-mono text-[11px]">
                        {slotRule.windowsLabel}
                      </td>

                      <td className="py-2.5 px-3 text-right whitespace-nowrap font-mono tabular-nums">
                        <span className="font-semibold text-ink-primary">
                          {course.expected_students ?? 0}
                        </span>
                        {(course.retake_students ?? 0) > 0 && (
                          <span className="text-[11px] text-status-failed ml-1.5">
                            ({course.retake_students} học lại)
                          </span>
                        )}
                        {(course.elective_students ?? 0) > 0 &&
                          (course.program === 'MN-MMDESV' ||
                            course.is_added ||
                            course.source_tag === 'added' ||
                            course.source_tag === 'minor_design') && (
                            <span className="text-[11px] text-status-studying ml-1.5">
                              ({course.elective_students} elective)
                            </span>
                          )}
                      </td>

                      <td className="py-2.5 px-3">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            disabled={isConfirmed || isLockedUnmapped || !course.is_open || course.class_count <= 1}
                            onClick={() => changeClassCount(course.unit_code, -1)}
                            className="w-7 h-7 rounded-[var(--radius-sm)] border border-border-hairline bg-surface hover:bg-surface-subtle flex items-center justify-center text-ink-secondary disabled:opacity-40"
                            aria-label={`Giảm số lớp ${course.unit_code}`}
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="w-7 text-center font-mono font-bold tabular-nums text-ink-primary">
                            {course.is_open && !isLockedUnmapped ? course.class_count : 0}
                          </span>
                          <button
                            type="button"
                            disabled={isConfirmed || isLockedUnmapped}
                            onClick={() => changeClassCount(course.unit_code, 1)}
                            className="w-7 h-7 rounded-[var(--radius-sm)] border border-border-hairline bg-surface hover:bg-surface-subtle flex items-center justify-center text-ink-secondary disabled:opacity-40"
                            aria-label={`Tăng số lớp ${course.unit_code}`}
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
