import React, { useEffect, useMemo, useState } from 'react';
import {
  AppliedChangeRecord,
  CandidateSlotEvaluation,
  LecturerInfo,
  RescheduleRequest,
  RescheduleStudent,
  ScheduleSession,
  StudentDirectoryEntry,
} from '../../types/reschedule';
import { buildAnnouncementEmail } from '../../utils/reschedule/emailBuilder';
import { exportAppliedChangesToExcel } from '../../utils/reschedule/exportUtils';
import { isStudentActiveStatus } from '../../utils/reschedule/conflictChecker';
import { normalizeIdentifier } from '../../utils/reschedule/dateUtils';
import {
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  List,
  Mail,
  Search,
  Table2,
  Users,
} from 'lucide-react';
import { Button, SectionCard } from '../ui';

interface AnnouncementComposerProps {
  request: RescheduleRequest;
  approvedCandidate: CandidateSlotEvaluation | null;
  sessions: ScheduleSession[];
  students: RescheduleStudent[];
  studentDirectory: StudentDirectoryEntry[];
  lecturers: LecturerInfo[];
  lecturerRlsWarning: string | null;
  signerName: string;
  onChangeSignerName: (name: string) => void;
  appliedChanges: AppliedChangeRecord[];
}

export const AnnouncementComposer: React.FC<AnnouncementComposerProps> = ({
  request,
  approvedCandidate,
  sessions,
  students,
  studentDirectory,
  lecturers,
  lecturerRlsWarning,
  signerName,
  onChangeSignerName,
  appliedChanges,
}) => {
  const [selectedSessionId, setSelectedSessionId] = useState<string>('');
  const [reasonDraft, setReasonDraft] = useState<string>(request.reason || '');
  const [newLecturerDraft, setNewLecturerDraft] = useState<string>(
    request.newLecturerName || request.lecturerName || ''
  );
  const [excludedStudentIds, setExcludedStudentIds] = useState<Set<string>>(new Set());
  const [selectedDirectoryIds, setSelectedDirectoryIds] = useState<Set<string>>(new Set());
  const [studentSearch, setStudentSearch] = useState('');
  const [copiedPart, setCopiedPart] = useState<'none' | 'subject' | 'body' | 'all' | 'emails'>(
    'none'
  );
  const [scheduleFormat, setScheduleFormat] = useState<'table' | 'bullet'>('table');

  useEffect(() => {
    setSelectedSessionId('');
  }, [request.id, request.originalSessionId, request.className, request.originalDate]);

  useEffect(() => {
    setReasonDraft(request.reason || '');
  }, [request.reason]);

  useEffect(() => {
    setNewLecturerDraft(request.newLecturerName ?? request.lecturerName ?? '');
  }, [request.newLecturerName, request.lecturerName]);

  const activeSession = useMemo(() => {
    if (selectedSessionId) {
      const found = sessions.find((s) => s.id === selectedSessionId);
      if (found) return found;
    }
    return null;
  }, [sessions, selectedSessionId]);

  const matchingAppliedOriginal = useMemo(() => {
    if (!activeSession) return null;
    return (
      [...appliedChanges]
        .reverse()
        .find((c) => c.sessionId && c.sessionId === activeSession.id) || null
    );
  }, [activeSession, appliedChanges]);

  const effectiveClassName = activeSession?.className || request.className;
  const effectiveCourseCode = activeSession?.courseCode || request.courseCode;
  const effectiveCourseName = activeSession?.courseName || request.courseName;
  const effectiveOldDate = activeSession
    ? matchingAppliedOriginal?.oldDate || activeSession.date
    : request.originalDate;
  const effectiveOldSlotIds = activeSession
    ? matchingAppliedOriginal?.oldSlotIds && matchingAppliedOriginal.oldSlotIds.length > 0
      ? matchingAppliedOriginal.oldSlotIds
      : activeSession.slotIds
    : request.originalSlotIds;
  const effectiveOldRoom = activeSession
    ? matchingAppliedOriginal?.oldRoom || activeSession.room
    : request.originalRoom;
  const effectiveOldLecturer = activeSession
    ? matchingAppliedOriginal?.oldLecturer || activeSession.lecturer
    : request.lecturerName;

  const matchedLecturerInfo = useMemo(() => {
    const target = normalizeIdentifier(effectiveOldLecturer);
    if (!target || lecturers.length === 0) return null;
    return (
      lecturers.find(
        (l) =>
          normalizeIdentifier(l.fullName) === target ||
          normalizeIdentifier(l.localUser) === target
      ) || null
    );
  }, [effectiveOldLecturer, lecturers]);

  const displayOldLecturer = useMemo(() => {
    if (!effectiveOldLecturer) return '';
    if (matchedLecturerInfo?.title && !effectiveOldLecturer.includes(matchedLecturerInfo.title)) {
      return `${matchedLecturerInfo.title} ${matchedLecturerInfo.fullName || effectiveOldLecturer}`.trim();
    }
    return matchedLecturerInfo?.fullName || effectiveOldLecturer;
  }, [effectiveOldLecturer, matchedLecturerInfo]);

  const classStudents = useMemo(() => {
    const normClass = normalizeIdentifier(effectiveClassName);
    if (!normClass) return [];
    const base = students.filter((st) => {
      if (normalizeIdentifier(st.className) !== normClass) return false;
      const active =
        st.isActive !== undefined ? st.isActive : isStudentActiveStatus(st.status);
      return active;
    });
    if (
      request.targetType === 'individual_students' &&
      request.selectedStudentIds.length > 0 &&
      normalizeIdentifier(request.className) === normClass
    ) {
      const selectedSet = new Set(request.selectedStudentIds.map((id) => normalizeIdentifier(id)));
      return base.filter((s) => selectedSet.has(normalizeIdentifier(s.studentId)));
    }
    return base;
  }, [students, effectiveClassName, request]);

  const includedClassStudents = useMemo(
    () => classStudents.filter((s) => !excludedStudentIds.has(s.studentId)),
    [classStudents, excludedStudentIds]
  );

  // Fallback to shared Pathway dataset student directory when std_list has 0 rows
  const usingDirectoryFallback = classStudents.length === 0 && studentDirectory.length > 0;

  const filteredDirectoryStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    return studentDirectory.filter((entry) => {
      if (!entry.isActive || !entry.email) return false;
      if (!q) return true;
      return (
        entry.studentId.toLowerCase().includes(q) ||
        entry.fullName.toLowerCase().includes(q) ||
        entry.email.toLowerCase().includes(q)
      );
    });
  }, [studentDirectory, studentSearch]);

  const includedDirectoryStudents = useMemo(
    () => studentDirectory.filter((s) => selectedDirectoryIds.has(s.id) && Boolean(s.email)),
    [studentDirectory, selectedDirectoryIds]
  );

  const recipientEmails = useMemo(() => {
    const rawEmails = usingDirectoryFallback
      ? includedDirectoryStudents.map((s) => s.email)
      : includedClassStudents.map((s) => s.email || '');
    return Array.from(
      new Set(rawEmails.map((e) => e.trim()).filter((e) => e.length > 0))
    );
  }, [usingDirectoryFallback, includedDirectoryStudents, includedClassStudents]);

  const toggleRecipient = (studentId: string) => {
    setExcludedStudentIds((prev) => {
      const next = new Set(prev);
      if (next.has(studentId)) next.delete(studentId);
      else next.add(studentId);
      return next;
    });
  };

  const toggleDirectoryStudent = (id: string) => {
    setSelectedDirectoryIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const lecturerEmailCc =
    matchedLecturerInfo?.email || matchedLecturerInfo?.emailFpt || '';

  const emailOutput = useMemo(() => {
    return buildAnnouncementEmail({
      courseCode: effectiveCourseCode,
      courseName: effectiveCourseName,
      className: effectiveClassName,
      oldDate: effectiveOldDate,
      oldSlotIds: effectiveOldSlotIds,
      oldRoom: effectiveOldRoom,
      oldLecturer: displayOldLecturer,
      newDate: approvedCandidate ? approvedCandidate.date : request.targetDate,
      newSlotIds: approvedCandidate ? approvedCandidate.slotIds : [],
      newRoom: approvedCandidate ? approvedCandidate.room : '',
      newLecturer: newLecturerDraft,
      reason: reasonDraft,
      signerName,
      recipientEmails,
    });
  }, [
    effectiveCourseCode,
    effectiveCourseName,
    effectiveClassName,
    effectiveOldDate,
    effectiveOldSlotIds,
    effectiveOldRoom,
    displayOldLecturer,
    approvedCandidate,
    request.targetDate,
    newLecturerDraft,
    reasonDraft,
    signerName,
    recipientEmails,
  ]);

  const handleCopyEmails = async () => {
    if (recipientEmails.length === 0) return;
    try {
      await navigator.clipboard.writeText(recipientEmails.join(', '));
      setCopiedPart('emails');
      setTimeout(() => setCopiedPart('none'), 2000);
    } catch {
      // ignore
    }
  };

  const handleCopy = async (kind: 'subject' | 'body' | 'all') => {
    if (!emailOutput.canExport) return;
    try {
      if (kind === 'body' && typeof ClipboardItem !== 'undefined' && navigator.clipboard.write) {
        const htmlContent =
          scheduleFormat === 'table'
            ? emailOutput.htmlTableBody
            : emailOutput.htmlBulletBody;
        const item = new ClipboardItem({
          'text/html': new Blob([htmlContent], { type: 'text/html' }),
          'text/plain': new Blob([emailOutput.body], { type: 'text/plain' }),
        });
        await navigator.clipboard.write([item]);
      } else {
        const text =
          kind === 'subject'
            ? emailOutput.subject
            : kind === 'body'
            ? emailOutput.body
            : `Subject: ${emailOutput.subject}\n\n${emailOutput.body}`;
        await navigator.clipboard.writeText(text);
      }
      setCopiedPart(kind);
      setTimeout(() => setCopiedPart('none'), 2000);
    } catch {
      try {
        await navigator.clipboard.writeText(
          kind === 'subject' ? emailOutput.subject : emailOutput.body
        );
        setCopiedPart(kind);
        setTimeout(() => setCopiedPart('none'), 2000);
      } catch {
        // ignore
      }
    }
  };

  return (
    <div className="space-y-6">
      <SectionCard padding="none">
        <div className="px-5 py-4 border-b border-border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
              Announcement
            </div>
            <h2 className="text-base font-bold text-ink-primary mt-0.5">
              Soạn Email Thông Báo Đổi Lịch Học (English)
            </h2>
            <p className="text-xs text-ink-secondary mt-0.5">
              Tự động điền thông tin lớp, buổi học cũ/mới và danh sách email sinh viên từ hồ sơ dùng chung.
            </p>
          </div>
          {appliedChanges.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => exportAppliedChangesToExcel(appliedChanges)}
              className="whitespace-nowrap self-start sm:self-auto"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Xuất CSV đính kèm ({appliedChanges.length})</span>
            </Button>
          )}
        </div>

        <div className="p-5 space-y-6">
          {lecturerRlsWarning && (
            <div className="p-3 rounded-[var(--radius-md)] border border-status-warning-border bg-status-warning-bg text-xs text-ink-primary flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-status-warning shrink-0 mt-0.5" />
              <div>
                <span className="font-bold text-status-warning">Thông tin giảng viên chưa đầy đủ: </span>
                <span className="text-ink-secondary">
                  {lecturerRlsWarning} Email thông báo vẫn sử dụng tên giảng viên từ <code className="font-mono">sched_list</code>.
                </span>
              </div>
            </div>
          )}

          {!emailOutput.canExport && (
            <div className="p-3.5 rounded-[var(--radius-md)] border border-status-warning-border bg-status-warning-bg text-xs text-ink-primary flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-status-warning shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-status-warning">
                  Chưa thể xuất email — lịch mới chưa chốt
                </div>
                <ul className="list-disc pl-4 space-y-0.5 mt-1 text-ink-secondary">
                  {emailOutput.blockReasons.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
                <p className="mt-1 text-ink-secondary">
                  Vui lòng chọn một phương án khả dụng ở tab <strong>Đề xuất đổi lịch</strong> hoặc <strong>Ma trận phòng</strong>.
                </p>
              </div>
            </div>
          )}

          {/* Selection & Email Metadata Controls */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-2 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="ann-session-select"
                    className="block text-xs font-semibold text-ink-primary mb-1.5"
                  >
                    Buổi học áp dụng (từ <span className="font-mono">sched_list</span>)
                  </label>
                  <select
                    id="ann-session-select"
                    value={selectedSessionId}
                    onChange={(e) => {
                      setSelectedSessionId(e.target.value);
                      setExcludedStudentIds(new Set());
                    }}
                    className="w-full px-3 py-2 text-[13px] border border-border-hairline rounded-[var(--radius-md)] bg-surface font-medium"
                  >
                    <option value="">-- Theo yêu cầu đổi lịch hiện tại --</option>
                    {sessions.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.className} ({s.courseCode}) · {s.date} · {s.room || 'To be confirmed'}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="ann-signer-input"
                    className="block text-xs font-semibold text-ink-primary mb-1.5"
                  >
                    Chữ ký cuối thư (tùy chọn)
                  </label>
                  <input
                    id="ann-signer-input"
                    type="text"
                    value={signerName}
                    onChange={(e) => onChangeSignerName(e.target.value)}
                    placeholder="Để trống = chỉ ghi Best regards,"
                    className="w-full px-3 py-2 text-[13px] border border-border-hairline rounded-[var(--radius-md)] bg-surface"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="ann-new-lecturer"
                    className="block text-xs font-semibold text-ink-primary mb-1.5"
                  >
                    Giảng viên buổi mới (để giống cũ sẽ ghi &quot;Unchanged&quot;)
                  </label>
                  <input
                    id="ann-new-lecturer"
                    type="text"
                    value={newLecturerDraft}
                    onChange={(e) => setNewLecturerDraft(e.target.value)}
                    placeholder="Để trống hoặc giữ nguyên = Unchanged"
                    className="w-full px-3 py-2 text-[13px] border border-border-hairline rounded-[var(--radius-md)] bg-surface"
                  />
                  {lecturerEmailCc && (
                    <p className="text-[11px] text-ink-muted mt-1 font-mono">
                      Email GV: {lecturerEmailCc}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="ann-reason-input"
                    className="block text-xs font-semibold text-ink-primary mb-1.5"
                  >
                    Lý do đổi lịch (tùy chọn — bỏ trống sẽ ẩn)
                  </label>
                  <input
                    id="ann-reason-input"
                    type="text"
                    value={reasonDraft}
                    onChange={(e) => setReasonDraft(e.target.value)}
                    placeholder="VD: Lecturer conference attendance..."
                    className="w-full px-3 py-2 text-[13px] border border-border-hairline rounded-[var(--radius-md)] bg-surface"
                  />
                </div>
              </div>

              {/* Previous vs New Comparison Table */}
              <div className="overflow-x-auto">
                <table className="w-full border-collapse border border-border-hairline text-[13px]">
                  <thead>
                    <tr className="bg-surface-subtle text-ink-primary font-semibold">
                      <th className="border border-border-hairline px-3 py-2 text-left w-32">
                        Mục / Field
                      </th>
                      <th className="border border-border-hairline px-3 py-2 text-left">
                        Previous Schedule
                      </th>
                      <th className="border border-border-hairline px-3 py-2 text-left">
                        Updated Schedule
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="border border-border-hairline px-3 py-2 font-semibold bg-surface-subtle/40">
                        Date
                      </td>
                      <td className="border border-border-hairline px-3 py-2">
                        {emailOutput.oldDateFormatted}
                      </td>
                      <td className="border border-border-hairline px-3 py-2 font-semibold text-brand-navy">
                        {emailOutput.newDateFormatted}
                      </td>
                    </tr>
                    <tr>
                      <td className="border border-border-hairline px-3 py-2 font-semibold bg-surface-subtle/40">
                        Time (24h)
                      </td>
                      <td className="border border-border-hairline px-3 py-2 font-mono tabular-nums">
                        {emailOutput.oldTimeFormatted}
                      </td>
                      <td className="border border-border-hairline px-3 py-2 font-mono tabular-nums font-semibold text-brand-navy">
                        {emailOutput.newTimeFormatted}
                      </td>
                    </tr>
                    <tr>
                      <td className="border border-border-hairline px-3 py-2 font-semibold bg-surface-subtle/40">
                        Room
                      </td>
                      <td className="border border-border-hairline px-3 py-2 font-mono">
                        {emailOutput.oldRoomFormatted}
                      </td>
                      <td className="border border-border-hairline px-3 py-2 font-mono font-semibold text-brand-navy">
                        {emailOutput.newRoomFormatted}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* Recipient List & Student's Email List */}
            <div className="p-4 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[13px] font-bold text-ink-primary">
                  <Users className="w-4 h-4 text-brand-navy" />
                  <span>Sinh viên nhận thông báo</span>
                </div>
                <span className="text-xs font-mono tabular-nums font-semibold text-brand-navy">
                  {usingDirectoryFallback
                    ? `${includedDirectoryStudents.length} đã chọn`
                    : `${includedClassStudents.length}/${classStudents.length}`}
                </span>
              </div>

              {classStudents.length === 0 && studentDirectory.length === 0 ? (
                <p className="text-xs text-ink-muted">
                  Chưa có danh sách sinh viên cho lớp {effectiveClassName || 'đã chọn'}.
                </p>
              ) : usingDirectoryFallback ? (
                <>
                  <p className="text-[11px] text-ink-muted leading-snug">
                    Đang hiển thị danh bạ email từ hồ sơ sinh viên hệ thống ({filteredDirectoryStudents.length} SV có email).
                  </p>

                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={studentSearch}
                      onChange={(e) => setStudentSearch(e.target.value)}
                      placeholder="Tìm MSSV, tên hoặc email..."
                      className="w-full pl-8 pr-3 py-1.5 text-xs border border-border-hairline rounded-[var(--radius-sm)] bg-surface"
                    />
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setSelectedDirectoryIds((prev) => {
                          const next = new Set(prev);
                          filteredDirectoryStudents.forEach((s) => next.add(s.id));
                          return next;
                        })
                      }
                    >
                      Chọn tất cả ({filteredDirectoryStudents.length})
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setSelectedDirectoryIds(new Set())}
                    >
                      Bỏ chọn hết
                    </Button>
                  </div>

                  <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
                    {filteredDirectoryStudents.slice(0, 120).map((st) => {
                      const included = selectedDirectoryIds.has(st.id);
                      return (
                        <label
                          key={st.id}
                          className="flex items-start gap-2 px-2.5 py-1.5 rounded-[var(--radius-sm)] bg-surface border border-border-hairline text-xs cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={included}
                            onChange={() => toggleDirectoryStudent(st.id)}
                            className="w-3.5 h-3.5 rounded mt-0.5 shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="font-mono font-semibold text-brand-navy shrink-0">
                                {st.studentId || '—'}
                              </span>
                              <span className="truncate text-ink-primary font-medium">
                                {st.fullName}
                              </span>
                            </div>
                            <div className="text-[11px] font-mono text-ink-muted truncate">
                              {st.email}
                            </div>
                          </div>
                        </label>
                      );
                    })}
                    {filteredDirectoryStudents.length > 120 && (
                      <p className="text-[11px] text-ink-muted text-center py-1">
                        Đang hiện 120/{filteredDirectoryStudents.length} SV — nhập từ khóa để thu hẹp.
                      </p>
                    )}
                  </div>
                </>
              ) : (
                <>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setExcludedStudentIds(new Set())}
                    >
                      Chọn tất cả
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setExcludedStudentIds(
                          new Set(classStudents.map((s) => s.studentId))
                        )
                      }
                    >
                      Bỏ chọn hết
                    </Button>
                  </div>

                  <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
                    {classStudents.map((st) => {
                      const included = !excludedStudentIds.has(st.studentId);
                      return (
                        <label
                          key={st.studentId}
                          className="flex items-start gap-2 px-2.5 py-1.5 rounded-[var(--radius-sm)] bg-surface border border-border-hairline text-xs cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={included}
                            onChange={() => toggleRecipient(st.studentId)}
                            className="w-3.5 h-3.5 rounded mt-0.5 shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="font-mono font-semibold text-brand-navy shrink-0">
                                {st.studentId}
                              </span>
                              <span className="truncate text-ink-primary font-medium">
                                {st.fullName}
                              </span>
                            </div>
                            <div className="text-[11px] font-mono text-ink-muted truncate">
                              {st.email || st.personalEmail || 'Chưa có email trong hồ sơ SV'}
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </>
              )}

              {/* Student's Email List */}
              <div className="pt-2 border-t border-border-hairline space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-ink-primary">
                    Student&apos;s email ({recipientEmails.length})
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={recipientEmails.length === 0}
                    onClick={handleCopyEmails}
                  >
                    {copiedPart === 'emails' ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-status-completed" />
                        <span>Đã chép email</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Chép danh sách</span>
                      </>
                    )}
                  </Button>
                </div>

                {recipientEmails.length === 0 ? (
                  <p className="text-[11px] text-ink-muted">
                    Chưa có email sinh viên nào được chọn.
                  </p>
                ) : (
                  <div className="max-h-28 overflow-y-auto p-2.5 rounded-[var(--radius-sm)] bg-surface border border-border-hairline text-[11px] font-mono text-ink-secondary break-all space-y-1">
                    {recipientEmails.map((em) => (
                      <div key={em} className="truncate">
                        {em}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Email Preview & Actions */}
          <div className="rounded-[var(--radius-md)] border border-border-hairline bg-surface overflow-hidden">
            <div className="px-4 py-3 bg-surface-subtle border-b border-border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-ink-muted">
                  Subject
                </div>
                <div className="text-[13px] font-bold text-ink-primary truncate">
                  {emailOutput.subject}
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap shrink-0">
                <div className="flex items-center gap-1 p-0.5 bg-surface border border-border-hairline rounded-[var(--radius-sm)]">
                  <button
                    type="button"
                    onClick={() => setScheduleFormat('table')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[var(--radius-sm)] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      scheduleFormat === 'table'
                        ? 'bg-brand-navy text-white'
                        : 'text-ink-secondary hover:text-ink-primary'
                    }`}
                  >
                    <Table2 className="w-3.5 h-3.5" />
                    <span>Bảng</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setScheduleFormat('bullet')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[var(--radius-sm)] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      scheduleFormat === 'bullet'
                        ? 'bg-brand-navy text-white'
                        : 'text-ink-secondary hover:text-ink-primary'
                    }`}
                  >
                    <List className="w-3.5 h-3.5" />
                    <span>Bullet</span>
                  </button>
                </div>

                <Button
                  variant="outline"
                  size="sm"
                  disabled={!emailOutput.canExport}
                  onClick={() => handleCopy('subject')}
                  className="whitespace-nowrap"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>{copiedPart === 'subject' ? 'Đã chép Subject' : 'Chép Subject'}</span>
                </Button>

                <Button
                  variant="navy"
                  size="sm"
                  disabled={!emailOutput.canExport}
                  onClick={() => handleCopy('body')}
                  className="whitespace-nowrap"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>
                    {copiedPart === 'body'
                      ? 'Đã chép Email'
                      : scheduleFormat === 'table'
                      ? 'Sao chép (kèm bảng)'
                      : 'Sao chép nội dung'}
                  </span>
                </Button>

                {emailOutput.canExport ? (
                  <a
                    href={emailOutput.mailtoUrl}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-sm)] text-[11px] font-semibold bg-brand-red hover:bg-brand-red-hover text-white whitespace-nowrap shrink-0 transition-colors"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>Mở trình mail</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                ) : (
                  <Button variant="primary" size="sm" disabled className="whitespace-nowrap">
                    <Mail className="w-3.5 h-3.5" />
                    <span>Mở trình mail</span>
                  </Button>
                )}
              </div>
            </div>

            <div className="p-5 text-sm leading-relaxed text-ink-primary font-sans space-y-3.5">
              <p>Dear students,</p>
              <p>
                The Academic Department would like to inform you of an adjustment to the class
                schedule for <span className="font-semibold">{emailOutput.courseDisplay}</span>.
                Please refer to the previous and updated schedules below for your information.
              </p>
              <div>
                <div>
                  <span className="font-semibold">Course:</span> {emailOutput.courseDisplay}
                </div>
                <div>
                  <span className="font-semibold">Class:</span>{' '}
                  {effectiveClassName.trim() || 'To be confirmed'}
                </div>
              </div>

              {scheduleFormat === 'table' ? (
                <div className="overflow-x-auto py-1">
                  <table className="w-full max-w-[640px] border-collapse border border-border-hairline text-[13px]">
                    <thead>
                      <tr className="bg-surface-subtle text-brand-navy font-bold">
                        <th className="border border-border-hairline px-3 py-2 text-left w-28">
                          Details
                        </th>
                        <th className="border border-border-hairline px-3 py-2 text-left">
                          Previous Schedule
                        </th>
                        <th className="border border-border-hairline px-3 py-2 text-left">
                          Updated Schedule
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td className="border border-border-hairline px-3 py-2 font-semibold">
                          Date
                        </td>
                        <td className="border border-border-hairline px-3 py-2">
                          {emailOutput.oldDateFormatted}
                        </td>
                        <td className="border border-border-hairline px-3 py-2 font-semibold text-brand-navy">
                          {emailOutput.newDateFormatted}
                        </td>
                      </tr>
                      <tr>
                        <td className="border border-border-hairline px-3 py-2 font-semibold">
                          Time
                        </td>
                        <td className="border border-border-hairline px-3 py-2 font-mono tabular-nums">
                          {emailOutput.oldTimeFormatted}
                        </td>
                        <td className="border border-border-hairline px-3 py-2 font-mono tabular-nums font-semibold text-brand-navy">
                          {emailOutput.newTimeFormatted}
                        </td>
                      </tr>
                      <tr>
                        <td className="border border-border-hairline px-3 py-2 font-semibold">
                          Room
                        </td>
                        <td className="border border-border-hairline px-3 py-2 font-mono">
                          {emailOutput.oldRoomFormatted}
                        </td>
                        <td className="border border-border-hairline px-3 py-2 font-mono font-semibold text-brand-navy">
                          {emailOutput.newRoomFormatted}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="space-y-3">
                  <div>
                    <div className="font-semibold mb-1">Previous Schedule:</div>
                    <ul className="list-disc pl-6 space-y-0.5">
                      <li>
                        <span className="font-semibold">Date:</span> {emailOutput.oldDateFormatted}
                      </li>
                      <li>
                        <span className="font-semibold">Time:</span> {emailOutput.oldTimeFormatted}
                      </li>
                      <li>
                        <span className="font-semibold">Room:</span> {emailOutput.oldRoomFormatted}
                      </li>
                    </ul>
                  </div>
                  <div>
                    <div className="font-semibold mb-1">Updated Schedule:</div>
                    <ul className="list-disc pl-6 space-y-0.5">
                      <li>
                        <span className="font-semibold">Date:</span> {emailOutput.newDateFormatted}
                      </li>
                      <li>
                        <span className="font-semibold">Time:</span> {emailOutput.newTimeFormatted}
                      </li>
                      <li>
                        <span className="font-semibold">Room:</span> {emailOutput.newRoomFormatted}
                      </li>
                    </ul>
                  </div>
                </div>
              )}

              {reasonDraft.trim() && (
                <p>
                  <span className="font-semibold">Reason:</span> {reasonDraft.trim()}
                </p>
              )}

              <p>
                Students are kindly requested to review the updated schedule carefully and ensure
                that they follow the revised class arrangements. Please make the necessary
                arrangements in advance and attend the class at the designated time and location.
              </p>
              <p>
                Should you require any further clarification regarding this schedule update, please
                contact the Academic Department for assistance.
              </p>
              <div>
                <div>Best regards,</div>
                {signerName.trim() && <div>{signerName.trim()}</div>}
              </div>
            </div>
          </div>
        </div>
      </SectionCard>
    </div>
  );
};
