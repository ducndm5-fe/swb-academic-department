import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, ChevronDown, FileText, Search, Users } from 'lucide-react';
import {
  GcedClassSummary,
  GcedClassWeeklyReport,
  GcedLecturerProfile,
  GcedStudentRosterItem,
  GcedStudentWeeklyReport,
} from '../../types/gcedAdmin';
import { Button, EmptyState, SectionCard, StatusBadge } from '../ui';
import type { StatusVariant } from '../ui';

const STUDENT_RATING_META: Record<
  GcedStudentWeeklyReport['rating'],
  { label: string; variant: StatusVariant }
> = {
  '': { label: 'Chưa xếp loại', variant: 'neutral' },
  excelling: { label: 'Xuất sắc', variant: 'completed' },
  on_track: { label: 'Đúng tiến độ', variant: 'studying' },
  needs_support: { label: 'Cần hỗ trợ', variant: 'warning' },
  at_risk: { label: 'Nguy cơ (At-risk)', variant: 'failed' },
};

const CLASS_STATUS_META: Record<
  GcedClassWeeklyReport['overall_status'],
  { label: string; variant: StatusVariant }
> = {
  '': { label: 'Chưa đánh giá', variant: 'neutral' },
  great: { label: 'Rất tốt', variant: 'completed' },
  good: { label: 'Ổn định', variant: 'studying' },
  needs_attention: { label: 'Cần lưu ý', variant: 'warning' },
  critical: { label: 'Nghiêm trọng', variant: 'failed' },
};

function normKey(v?: string | null): string {
  return String(v || '').trim().toUpperCase().replace(/\s+/g, '');
}

interface StudentDisplayRow {
  rowKey: string;
  hasReport: boolean;
  className: string;
  weekNumber: number | null;
  studentName: string;
  studentCode: string;
  rating: GcedStudentWeeklyReport['rating'] | 'missing';
  comment: string;
  lecturerLabel: string;
  lecturerHandles: string[];
}

interface ClassDisplayRow {
  rowKey: string;
  hasReport: boolean;
  className: string;
  subjectName: string;
  studentCount: number;
  weekNumber: number | null;
  overallStatus: GcedClassWeeklyReport['overall_status'] | 'missing';
  comment: string;
  lecturerLabel: string;
  lecturerHandles: string[];
}

interface GcedReportsAuditTabProps {
  studentReports: GcedStudentWeeklyReport[];
  classReports: GcedClassWeeklyReport[];
  classes: GcedClassSummary[];
  studentRoster: GcedStudentRosterItem[];
  lecturers: GcedLecturerProfile[];
}

const STUDENT_PAGE_SIZE = 100;

export const GcedReportsAuditTab: React.FC<GcedReportsAuditTabProps> = ({
  studentReports,
  classReports,
  classes,
  studentRoster,
  lecturers,
}) => {
  const [subMode, setSubMode] = useState<'student' | 'class'>('student');
  const [classFilter, setClassFilter] = useState('');
  const [weekFilter, setWeekFilter] = useState('');
  const [lecturerFilter, setLecturerFilter] = useState('');
  const [ratingFilter, setRatingFilter] = useState('');
  const [search, setSearch] = useState('');
  const [visibleStudentLimit, setVisibleStudentLimit] = useState(STUDENT_PAGE_SIZE);

  useEffect(() => {
    setVisibleStudentLimit(STUDENT_PAGE_SIZE);
  }, [subMode, classFilter, weekFilter, lecturerFilter, ratingFilter, search]);

  const lecturerNameMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const l of lecturers) m.set(l.localUser, l.fullName);
    return m;
  }, [lecturers]);

  const classMap = useMemo(() => {
    const m = new Map<string, GcedClassSummary>();
    for (const c of classes) m.set(normKey(c.className), c);
    return m;
  }, [classes]);

  const formatLecturerNames = (handles: string[]) => {
    if (!handles || handles.length === 0) return 'Chưa phân công';
    return handles.map((h) => lecturerNameMap.get(h) || h).join(', ');
  };

  // All filter options derived from BOTH rosters and submitted reports
  const classOptions = useMemo(() => {
    const set = new Set<string>();
    for (const c of classes) if (c.className) set.add(c.className);
    for (const r of studentReports) if (r.class_name) set.add(r.class_name);
    for (const r of classReports) if (r.class_name) set.add(r.class_name);
    return Array.from(set).sort();
  }, [classes, studentReports, classReports]);

  const weekOptions = useMemo(() => {
    const set = new Set<number>();
    const list = subMode === 'student' ? studentReports : classReports;
    for (const r of list) if (typeof r.week_number === 'number') set.add(r.week_number);
    return Array.from(set).sort((a, b) => b - a);
  }, [subMode, studentReports, classReports]);

  const lecturerOptions = useMemo(() => {
    const set = new Set<string>();
    for (const c of classes) {
      for (const h of c.lecturerHandles) if (h) set.add(h);
    }
    const list = subMode === 'student' ? studentReports : classReports;
    for (const r of list) if (r.lecturer_user) set.add(r.lecturer_user);
    return Array.from(set)
      .map((u) => ({ user: u, name: lecturerNameMap.get(u) || u }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [classes, subMode, studentReports, classReports, lecturerNameMap]);

  // Build merged Student rows: always display active EGC/GCS students + all submitted reports
  const allStudentRows = useMemo<StudentDisplayRow[]>(() => {
    const reportsByKey = new Map<string, GcedStudentWeeklyReport[]>();
    for (const r of studentReports) {
      if (weekFilter && String(r.week_number) !== weekFilter) continue;
      const key = `${normKey(r.class_name)}::${normKey(r.student_code || r.student_key)}`;
      const arr = reportsByKey.get(key) || [];
      arr.push(r);
      reportsByKey.set(key, arr);
    }

    const consumedReportIds = new Set<string>();
    const rows: StudentDisplayRow[] = [];

    for (const st of studentRoster) {
      const lookupKeys = Array.from(
        new Set([
          `${normKey(st.className)}::${normKey(st.studentCode)}`,
          `${normKey(st.className)}::${normKey(st.studentKey)}`,
          st.studentLogin ? `${normKey(st.className)}::${normKey(st.studentLogin)}` : '',
        ])
      ).filter(Boolean);

      const matchedMap = new Map<string, GcedStudentWeeklyReport>();
      for (const k of lookupKeys) {
        for (const rep of reportsByKey.get(k) || []) {
          matchedMap.set(rep.id, rep);
        }
      }

      const matched = Array.from(matchedMap.values()).sort(
        (a, b) => (b.week_number || 0) - (a.week_number || 0)
      );

      if (matched.length > 0) {
        for (const rep of matched) {
          consumedReportIds.add(rep.id);
          rows.push({
            rowKey: `rep:${rep.id}`,
            hasReport: true,
            className: st.className,
            weekNumber: rep.week_number,
            studentName: rep.student_name || st.studentName,
            studentCode: rep.student_code || st.studentCode,
            rating: rep.rating,
            comment: rep.comment || '',
            lecturerLabel:
              rep.lecturer_name || lecturerNameMap.get(rep.lecturer_user) || rep.lecturer_user,
            lecturerHandles: [rep.lecturer_user],
          });
        }
      } else {
        rows.push({
          rowKey: `roster:${st.className}::${st.studentKey}`,
          hasReport: false,
          className: st.className,
          weekNumber: weekFilter ? Number(weekFilter) : null,
          studentName: st.studentName,
          studentCode: st.studentCode,
          rating: 'missing',
          comment: '',
          lecturerLabel: formatLecturerNames(st.lecturerHandles),
          lecturerHandles: st.lecturerHandles,
        });
      }
    }

    // Include any submitted reports whose student isn't in current roster
    for (const rep of studentReports) {
      if (weekFilter && String(rep.week_number) !== weekFilter) continue;
      if (consumedReportIds.has(rep.id)) continue;
      rows.push({
        rowKey: `rep:${rep.id}`,
        hasReport: true,
        className: rep.class_name,
        weekNumber: rep.week_number,
        studentName: rep.student_name || rep.student_key,
        studentCode: rep.student_code || rep.student_key,
        rating: rep.rating,
        comment: rep.comment || '',
        lecturerLabel:
          rep.lecturer_name || lecturerNameMap.get(rep.lecturer_user) || rep.lecturer_user,
        lecturerHandles: [rep.lecturer_user],
      });
    }

    return rows.sort((a, b) => {
      if (a.hasReport !== b.hasReport) return a.hasReport ? -1 : 1;
      if ((b.weekNumber || 0) !== (a.weekNumber || 0)) return (b.weekNumber || 0) - (a.weekNumber || 0);
      const clsCmp = a.className.localeCompare(b.className);
      if (clsCmp !== 0) return clsCmp;
      return a.studentName.localeCompare(b.studentName);
    });
  }, [studentRoster, studentReports, weekFilter, lecturerNameMap]);

  // Build merged Class rows: always display every active EGC/GCS class + all submitted reports
  const allClassRows = useMemo<ClassDisplayRow[]>(() => {
    const reportsByClass = new Map<string, GcedClassWeeklyReport[]>();
    for (const r of classReports) {
      if (weekFilter && String(r.week_number) !== weekFilter) continue;
      const key = normKey(r.class_name);
      const arr = reportsByClass.get(key) || [];
      arr.push(r);
      reportsByClass.set(key, arr);
    }

    const consumedReportIds = new Set<string>();
    const rows: ClassDisplayRow[] = [];

    for (const cls of classes) {
      const matched = (reportsByClass.get(normKey(cls.className)) || []).sort(
        (a, b) => (b.week_number || 0) - (a.week_number || 0)
      );
      if (matched.length > 0) {
        for (const rep of matched) {
          consumedReportIds.add(rep.id);
          rows.push({
            rowKey: `crep:${rep.id}`,
            hasReport: true,
            className: cls.className,
            subjectName: cls.subjectName,
            studentCount: cls.studentCount,
            weekNumber: rep.week_number,
            overallStatus: rep.overall_status,
            comment: rep.comment || '',
            lecturerLabel:
              rep.lecturer_name || lecturerNameMap.get(rep.lecturer_user) || rep.lecturer_user,
            lecturerHandles: [rep.lecturer_user],
          });
        }
      } else {
        rows.push({
          rowKey: `croster:${cls.className}`,
          hasReport: false,
          className: cls.className,
          subjectName: cls.subjectName,
          studentCount: cls.studentCount,
          weekNumber: weekFilter ? Number(weekFilter) : null,
          overallStatus: 'missing',
          comment: '',
          lecturerLabel: formatLecturerNames(cls.lecturerHandles),
          lecturerHandles: cls.lecturerHandles,
        });
      }
    }

    for (const rep of classReports) {
      if (weekFilter && String(rep.week_number) !== weekFilter) continue;
      if (consumedReportIds.has(rep.id)) continue;
      const clsMeta = classMap.get(normKey(rep.class_name));
      rows.push({
        rowKey: `crep:${rep.id}`,
        hasReport: true,
        className: rep.class_name,
        subjectName: clsMeta?.subjectName || rep.class_name,
        studentCount: clsMeta?.studentCount || 0,
        weekNumber: rep.week_number,
        overallStatus: rep.overall_status,
        comment: rep.comment || '',
        lecturerLabel:
          rep.lecturer_name || lecturerNameMap.get(rep.lecturer_user) || rep.lecturer_user,
        lecturerHandles: [rep.lecturer_user],
      });
    }

    return rows.sort((a, b) => {
      if (a.hasReport !== b.hasReport) return a.hasReport ? -1 : 1;
      if ((b.weekNumber || 0) !== (a.weekNumber || 0)) return (b.weekNumber || 0) - (a.weekNumber || 0);
      return a.className.localeCompare(b.className);
    });
  }, [classes, classReports, weekFilter, lecturerNameMap, classMap]);

  const filteredStudentRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allStudentRows.filter((r) => {
      if (classFilter && r.className !== classFilter) return false;
      if (lecturerFilter && !r.lecturerHandles.includes(lecturerFilter)) return false;
      if (ratingFilter === 'missing' && r.hasReport) return false;
      if (ratingFilter === 'submitted' && !r.hasReport) return false;
      if (ratingFilter === 'risk') {
        if (r.rating !== 'at_risk' && r.rating !== 'needs_support') return false;
      } else if (ratingFilter === 'good') {
        if (r.rating !== 'excelling' && r.rating !== 'on_track') return false;
      }
      if (!q) return true;
      return [r.studentName, r.studentCode, r.className, r.comment, r.lecturerLabel]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [allStudentRows, classFilter, lecturerFilter, ratingFilter, search]);

  const filteredClassRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allClassRows.filter((r) => {
      if (classFilter && r.className !== classFilter) return false;
      if (lecturerFilter && !r.lecturerHandles.includes(lecturerFilter)) return false;
      if (ratingFilter === 'missing' && r.hasReport) return false;
      if (ratingFilter === 'submitted' && !r.hasReport) return false;
      if (ratingFilter === 'risk') {
        if (r.overallStatus !== 'critical' && r.overallStatus !== 'needs_attention') return false;
      } else if (ratingFilter === 'good') {
        if (r.overallStatus !== 'great' && r.overallStatus !== 'good') return false;
      }
      if (!q) return true;
      return [r.className, r.subjectName, r.comment, r.lecturerLabel]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [allClassRows, classFilter, lecturerFilter, ratingFilter, search]);

  const summaryCounts = useMemo(() => {
    if (subMode === 'student') {
      const submitted = filteredStudentRows.filter((r) => r.hasReport).length;
      const missing = filteredStudentRows.length - submitted;
      return { submitted, missing, total: filteredStudentRows.length };
    }
    const submitted = filteredClassRows.filter((r) => r.hasReport).length;
    const missing = filteredClassRows.length - submitted;
    return { submitted, missing, total: filteredClassRows.length };
  }, [subMode, filteredStudentRows, filteredClassRows]);

  const resetFilters = () => {
    setClassFilter('');
    setWeekFilter('');
    setLecturerFilter('');
    setRatingFilter('');
    setSearch('');
  };

  const shownStudentRows = filteredStudentRows.slice(0, visibleStudentLimit);
  const remainingStudents = Math.max(0, filteredStudentRows.length - shownStudentRows.length);

  return (
    <div className="space-y-4">
      <SectionCard padding="none" className="overflow-hidden">
        {/* Controls */}
        <div className="p-4 border-b border-border-hairline space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="inline-flex items-center rounded-[var(--radius-md)] border border-border-hairline bg-surface-subtle p-1">
              <button
                type="button"
                onClick={() => {
                  setSubMode('student');
                  setRatingFilter('');
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  subMode === 'student'
                    ? 'bg-surface text-brand-navy shadow-sm'
                    : 'text-ink-secondary hover:text-ink-primary'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>
                  Báo cáo sinh viên ({studentRoster.length} SV · {studentReports.length} ghi)
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSubMode('class');
                  setRatingFilter('');
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  subMode === 'class'
                    ? 'bg-surface text-brand-navy shadow-sm'
                    : 'text-ink-secondary hover:text-ink-primary'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>
                  Báo cáo lớp ({classes.length} lớp · {classReports.length} ghi)
                </span>
              </button>
            </div>

            <div className="flex items-center gap-3 text-[11px] font-mono tabular-nums text-ink-secondary">
              <span>
                Đã báo cáo:{' '}
                <strong className="text-emerald-700">{summaryCounts.submitted}</strong>
              </span>
              <span>·</span>
              <span>
                Chưa báo cáo:{' '}
                <strong className="text-ink-primary">{summaryCounts.missing}</strong>
              </span>
              {(classFilter || weekFilter || lecturerFilter || ratingFilter || search) && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="font-sans text-xs font-semibold text-brand-red hover:underline cursor-pointer"
                >
                  Xóa bộ lọc
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
            <div className="relative lg:col-span-2">
              <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={
                  subMode === 'student'
                    ? 'Tìm tên SV, MSSV, lớp, nhận xét...'
                    : 'Tìm lớp, môn học, giảng viên, nội dung...'
                }
                className="w-full h-8 pl-8 pr-3 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-xs text-ink-primary placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-brand-navy/20"
              />
            </div>

            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="h-8 px-2.5 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-xs text-ink-primary"
            >
              <option value="">Tất cả lớp ({classOptions.length})</option>
              {classOptions.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              value={weekFilter}
              onChange={(e) => setWeekFilter(e.target.value)}
              className="h-8 px-2.5 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-xs text-ink-primary"
            >
              <option value="">Tất cả tuần ({weekOptions.length})</option>
              {weekOptions.map((w) => (
                <option key={w} value={String(w)}>
                  Week {w}
                </option>
              ))}
            </select>

            <div className="flex gap-2">
              <select
                value={lecturerFilter}
                onChange={(e) => setLecturerFilter(e.target.value)}
                className="flex-1 min-w-0 h-8 px-2 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-xs text-ink-primary"
              >
                <option value="">Tất cả GV</option>
                {lecturerOptions.map((l) => (
                  <option key={l.user} value={l.user}>
                    {l.name}
                  </option>
                ))}
              </select>

              <select
                value={ratingFilter}
                onChange={(e) => setRatingFilter(e.target.value)}
                className="w-36 shrink-0 h-8 px-2 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-xs text-ink-primary"
              >
                <option value="">Mức độ</option>
                <option value="submitted">Đã báo cáo</option>
                <option value="missing">Chưa báo cáo</option>
                <option value="risk">Cần lưu ý / At-risk</option>
                <option value="good">Ổn định / Tốt</option>
              </select>
            </div>
          </div>
        </div>

        {/* Table Content */}
        {subMode === 'student' ? (
          filteredStudentRows.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<FileText className="w-5 h-5" />}
                title="Không có sinh viên khớp bộ lọc"
                description="Thử xóa bộ lọc tìm kiếm hoặc đổi học kỳ để xem toàn bộ danh sách sinh viên EGC/GCS."
                className="shadow-none border-dashed"
              />
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[860px] table-fixed text-left border-collapse">
                  <thead>
                    <tr className="bg-surface-subtle border-b border-border-hairline text-[10.5px] font-bold uppercase tracking-wider text-ink-muted">
                      <th className="py-2.5 px-4 w-[130px] whitespace-nowrap">Tuần / Lớp</th>
                      <th className="py-2.5 px-3 w-[200px] whitespace-nowrap">Sinh viên</th>
                      <th className="py-2.5 px-3 w-[140px] whitespace-nowrap">Đánh giá</th>
                      <th className="py-2.5 px-3">Nhận xét giảng viên</th>
                      <th className="py-2.5 px-4 w-[160px]">Giảng viên phụ trách</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-hairline text-xs">
                    {shownStudentRows.map((r) => {
                      const meta =
                        r.rating === 'missing'
                          ? { label: 'Chưa báo cáo', variant: 'neutral' as StatusVariant }
                          : STUDENT_RATING_META[r.rating] || STUDENT_RATING_META[''];
                      const isRisk = r.rating === 'at_risk' || r.rating === 'needs_support';
                      return (
                        <tr
                          key={r.rowKey}
                          className={`hover:bg-surface-subtle/60 transition-colors ${
                            isRisk ? 'bg-rose-50/25' : ''
                          }`}
                        >
                          <td className="py-3 px-4 align-top whitespace-nowrap">
                            <div className="font-mono font-bold text-ink-primary">
                              {r.weekNumber ? `Week ${r.weekNumber}` : '—'}
                            </div>
                            <div className="text-[11px] font-mono text-ink-muted">
                              {r.className}
                            </div>
                          </td>
                          <td className="py-3 px-3 align-top">
                            <div className="font-semibold text-ink-primary">{r.studentName}</div>
                            <div className="text-[11px] font-mono text-ink-muted">
                              {r.studentCode}
                            </div>
                          </td>
                          <td className="py-3 px-3 align-top whitespace-nowrap">
                            <StatusBadge variant={meta.variant}>{meta.label}</StatusBadge>
                          </td>
                          <td className="py-3 px-3 align-top">
                            {r.hasReport && r.comment ? (
                              <div className="text-ink-primary whitespace-pre-wrap break-words leading-relaxed">
                                {r.comment}
                              </div>
                            ) : (
                              <span className="text-ink-muted">—</span>
                            )}
                          </td>
                          <td className="py-3 px-4 align-top whitespace-normal break-words">
                            <div className="font-medium text-ink-primary leading-snug">
                              {r.lecturerLabel}
                            </div>
                            {r.lecturerHandles.length === 1 && (
                              <div className="text-[10.5px] font-mono text-ink-muted mt-0.5 break-all">
                                {r.lecturerHandles[0]}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {remainingStudents > 0 && (
                <div className="px-4 py-3 border-t border-border-hairline bg-surface-subtle/40 flex items-center justify-between gap-3">
                  <span className="text-xs text-ink-muted font-mono tabular-nums">
                    Đang hiển thị {shownStudentRows.length} / {filteredStudentRows.length} dòng
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setVisibleStudentLimit((n) => n + STUDENT_PAGE_SIZE)}
                  >
                    <ChevronDown className="w-3.5 h-3.5" />
                    <span>
                      Xem thêm {Math.min(STUDENT_PAGE_SIZE, remainingStudents)} sinh viên
                    </span>
                  </Button>
                </div>
              )}
            </>
          )
        ) : filteredClassRows.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<BookOpen className="w-5 h-5" />}
              title="Không có lớp khớp bộ lọc"
              description="Thử xóa bộ lọc tìm kiếm hoặc đổi học kỳ để xem toàn bộ lớp EGC/GCS."
              className="shadow-none border-dashed"
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] table-fixed text-left border-collapse">
              <thead>
                <tr className="bg-surface-subtle border-b border-border-hairline text-[10.5px] font-bold uppercase tracking-wider text-ink-muted">
                  <th className="py-2.5 px-4 w-[130px] whitespace-nowrap">Tuần / Lớp</th>
                  <th className="py-2.5 px-3 w-[190px] whitespace-nowrap">Môn học & Sĩ số</th>
                  <th className="py-2.5 px-3 w-[135px] whitespace-nowrap">Tình trạng lớp</th>
                  <th className="py-2.5 px-3">Nội dung báo cáo</th>
                  <th className="py-2.5 px-4 w-[160px]">Giảng viên phụ trách</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-hairline text-xs">
                {filteredClassRows.map((r) => {
                  const meta =
                    r.overallStatus === 'missing'
                      ? { label: 'Chưa báo cáo', variant: 'neutral' as StatusVariant }
                      : CLASS_STATUS_META[r.overallStatus] || CLASS_STATUS_META[''];
                  const isRisk =
                    r.overallStatus === 'critical' || r.overallStatus === 'needs_attention';
                  return (
                    <tr
                      key={r.rowKey}
                      className={`hover:bg-surface-subtle/60 transition-colors ${
                        isRisk ? 'bg-amber-50/25' : ''
                      }`}
                    >
                      <td className="py-3 px-4 align-top whitespace-nowrap">
                        <div className="font-mono font-bold text-ink-primary">
                          {r.weekNumber ? `Week ${r.weekNumber}` : '—'}
                        </div>
                        <div className="text-[11px] font-mono text-ink-muted">{r.className}</div>
                      </td>
                      <td className="py-3 px-3 align-top">
                        <div className="font-semibold text-ink-primary truncate max-w-[240px]">
                          {r.subjectName}
                        </div>
                        <div className="text-[11px] font-mono text-ink-muted">
                          {r.studentCount} SV
                        </div>
                      </td>
                      <td className="py-3 px-3 align-top whitespace-nowrap">
                        <StatusBadge variant={meta.variant}>{meta.label}</StatusBadge>
                      </td>
                      <td className="py-3 px-3 align-top">
                        {r.hasReport && r.comment ? (
                          <div className="text-ink-primary whitespace-pre-wrap break-words leading-relaxed">
                            {r.comment}
                          </div>
                        ) : (
                          <span className="text-ink-muted">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4 align-top whitespace-normal break-words">
                        <div className="font-medium text-ink-primary leading-snug">
                          {r.lecturerLabel}
                        </div>
                        {r.lecturerHandles.length === 1 && (
                          <div className="text-[10.5px] font-mono text-ink-muted mt-0.5 break-all">
                            {r.lecturerHandles[0]}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>
    </div>
  );
};
