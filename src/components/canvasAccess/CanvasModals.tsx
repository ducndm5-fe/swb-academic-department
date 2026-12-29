import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  CopyCheck,
  ExternalLink,
  Mail,
  Plus,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  CanvasAccessBundle,
  CanvasCourseRow,
  CanvasReconciledRow,
  CanvasStaffMember,
} from '../../types/canvasAccess';
import {
  STANDARD_CANVAS_MAJORS,
  extractCanvasCourseId,
  generateAccessRequestText,
  inferMajorFromSubjectCode,
  isValidCanvasUrl,
  normalizeHandle,
} from '../../services/canvasAccessService';
import { Button, ModalShell } from '../ui';

// ----------------------------------------------------------------------------
// 1. Add / Edit Course Modal
// ----------------------------------------------------------------------------
interface CanvasCourseModalProps {
  isOpen: boolean;
  onClose: () => void;
  initial: Partial<CanvasCourseRow> | null;
  defaultSemester: string;
  availableTerms: string[];
  availableMajors: string[];
  onSave: (data: {
    id?: string;
    semester: string;
    major: string;
    subj_code: string;
    subj_name: string;
    link_canvas: string;
    note?: string;
  }) => Promise<boolean>;
  isSubmitting: boolean;
}

export const CanvasCourseModal: React.FC<CanvasCourseModalProps> = ({
  isOpen,
  onClose,
  initial,
  defaultSemester,
  availableTerms,
  availableMajors,
  onSave,
  isSubmitting,
}) => {
  const [semester, setSemester] = useState(defaultSemester || 'Jan-27');
  const [major, setMajor] = useState('');
  const [subjCode, setSubjCode] = useState('');
  const [subjName, setSubjName] = useState('');
  const [linkCanvas, setLinkCanvas] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setSemester(initial?.semester || defaultSemester || availableTerms[0] || 'Jan-27');
    setMajor(initial?.major || '');
    setSubjCode(initial?.subj_code || '');
    setSubjName(initial?.subj_name || '');
    setLinkCanvas(initial?.link_canvas || '');
    setNote(initial?.note || '');
    setError(null);
  }, [isOpen, initial, defaultSemester, availableTerms]);

  const majorOptions = Array.from(
    new Set([
      ...STANDARD_CANVAS_MAJORS,
      ...availableMajors.map((m) => m.trim().toUpperCase()).filter(Boolean),
      ...(major.trim() ? [major.trim().toUpperCase()] : []),
    ])
  ).sort();

  const extractedId = extractCanvasCourseId(linkCanvas);
  const urlValid = isValidCanvasUrl(linkCanvas);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!semester.trim() || !subjCode.trim()) {
      setError('Học kỳ và Mã môn không được để trống.');
      return;
    }
    if (!urlValid) {
      setError('Link Canvas phải bắt đầu bằng http:// hoặc https://');
      return;
    }
    setError(null);
    const ok = await onSave({
      id: initial?.id,
      semester: semester.trim(),
      major: major.trim().toUpperCase() || inferMajorFromSubjectCode(subjCode),
      subj_code: subjCode.trim().toUpperCase(),
      subj_name: subjName.trim(),
      link_canvas: linkCanvas.trim(),
      note: note.trim(),
    });
    if (ok) onClose();
  };

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      title={initial?.id ? `Chỉnh sửa môn ${initial.subj_code}` : 'Thêm môn vào Canvas Access'}
      subtitle="Điền thông tin học kỳ, mã môn và link Canvas LMS"
      maxWidthClass="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
        {error && (
          <div className="rounded-[var(--radius-md)] border border-status-failed-border bg-status-failed-bg text-status-failed px-3 py-2 font-medium">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block font-semibold text-ink-primary mb-1">Semester *</label>
            <input
              list="canvas-term-suggestions"
              value={semester}
              onChange={(e) => setSemester(e.target.value)}
              placeholder="Jan-27"
              className="w-full h-9 px-2.5 rounded-[var(--radius-sm)] border border-border-hairline bg-surface font-mono focus:outline-none focus:ring-2 focus:ring-brand-navy/20"
            />
            <datalist id="canvas-term-suggestions">
              {availableTerms.map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
          </div>
          <div>
            <label className="block font-semibold text-ink-primary mb-1">Major</label>
            <select
              value={major}
              onChange={(e) => setMajor(e.target.value)}
              className="w-full h-9 px-2.5 rounded-[var(--radius-sm)] border border-border-hairline bg-surface font-semibold text-ink-primary focus:outline-none focus:ring-2 focus:ring-brand-navy/20 cursor-pointer"
            >
              <option value="">— Chọn ngành —</option>
              {majorOptions.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold text-ink-primary mb-1">Subj code *</label>
            <input
              value={subjCode}
              onChange={(e) => {
                const v = e.target.value.toUpperCase();
                setSubjCode(v);
                if (!major) setMajor(inferMajorFromSubjectCode(v));
              }}
              placeholder="MKT10009"
              className="w-full h-9 px-2.5 rounded-[var(--radius-sm)] border border-border-hairline bg-surface font-mono font-semibold focus:outline-none focus:ring-2 focus:ring-brand-navy/20"
            />
          </div>
        </div>

        <div>
          <label className="block font-semibold text-ink-primary mb-1">Subject name</label>
          <input
            value={subjName}
            onChange={(e) => setSubjName(e.target.value)}
            placeholder="Marketing and the Consumer Experience"
            className="w-full h-9 px-2.5 rounded-[var(--radius-sm)] border border-border-hairline bg-surface focus:outline-none focus:ring-2 focus:ring-brand-navy/20"
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="font-semibold text-ink-primary">Link Canvas</label>
            {extractedId && (
              <a
                href={linkCanvas}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-mono text-brand-navy hover:underline"
              >
                ID #{extractedId}
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
          <input
            value={linkCanvas}
            onChange={(e) => setLinkCanvas(e.target.value)}
            placeholder="https://swinburne.instructure.com/courses/79253"
            className={`w-full h-9 px-2.5 rounded-[var(--radius-sm)] border bg-surface font-mono text-[11.5px] focus:outline-none focus:ring-2 ${
              urlValid
                ? 'border-border-hairline focus:ring-brand-navy/20'
                : 'border-brand-red focus:ring-brand-red/20'
            }`}
          />
        </div>

        <div>
          <label className="block font-semibold text-ink-primary mb-1">Ghi chú (tuỳ chọn)</label>
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Ví dụ: Đang chờ Melbourne cấp quyền Convenor…"
            className="w-full h-9 px-2.5 rounded-[var(--radius-sm)] border border-border-hairline bg-surface focus:outline-none focus:ring-2 focus:ring-brand-navy/20"
          />
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-border-hairline">
          <Button variant="outline" size="sm" type="button" onClick={onClose} disabled={isSubmitting}>
            Hủy
          </Button>
          <Button variant="navy" size="sm" type="submit" loading={isSubmitting}>
            {initial?.id ? 'Lưu thay đổi' : 'Thêm môn'}
          </Button>
        </div>
      </form>
    </ModalShell>
  );
};

// ----------------------------------------------------------------------------
// 2. Manage Staff Columns Modal
// ----------------------------------------------------------------------------
interface CanvasStaffModalProps {
  isOpen: boolean;
  onClose: () => void;
  staff: CanvasStaffMember[];
  availableLecturers: CanvasAccessBundle['availableLecturers'];
  onSaveStaff: (input: Omit<CanvasStaffMember, 'id'> & { id?: string }) => Promise<boolean>;
  onDeleteStaff: (handle: string) => Promise<void>;
  isSubmitting: boolean;
}

export const CanvasStaffModal: React.FC<CanvasStaffModalProps> = ({
  isOpen,
  onClose,
  staff,
  availableLecturers,
  onSaveStaff,
  onDeleteStaff,
  isSubmitting,
}) => {
  const [handle, setHandle] = useState('');
  const [fullName, setFullName] = useState('');
  const [emailFe, setEmailFe] = useState('');
  const [emailSwin, setEmailSwin] = useState('');
  const [copiedEmail, setCopiedEmail] = useState<string | null>(null);
  const [confirmDeleteHandle, setConfirmDeleteHandle] = useState<string | null>(null);

  const handlePickSuggestion = (selectedHandle: string) => {
    setHandle(selectedHandle);
    const match = availableLecturers.find((l) => l.handle === normalizeHandle(selectedHandle));
    if (match) {
      setFullName(match.fullName);
      setEmailFe(match.emailFe);
      setEmailSwin(match.emailSwin);
    } else if (!emailFe && selectedHandle) {
      setEmailFe(`${normalizeHandle(selectedHandle)}@fe.edu.vn`);
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = normalizeHandle(handle);
    if (!clean) return;
    const ok = await onSaveStaff({
      handle: clean,
      full_name: fullName.trim() || null,
      email_fe: emailFe.trim() || `${clean}@fe.edu.vn`,
      email_swin: emailSwin.trim() || null,
      display_order: staff.length + 1,
    });
    if (ok) {
      setHandle('');
      setFullName('');
      setEmailFe('');
      setEmailSwin('');
    }
  };

  const copyText = async (txt: string) => {
    try {
      await navigator.clipboard.writeText(txt);
      setCopiedEmail(txt);
      window.setTimeout(() => setCopiedEmail(null), 1600);
    } catch {
      // ignore
    }
  };

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      title="Quản lý cột nhân sự (Staff / Lecturers)"
      subtitle="Thêm, sửa email @fe.edu.vn / @swin.edu.au hoặc xóa cột khỏi bảng Matrix"
      icon={<Users className="w-4 h-4" />}
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-4 text-xs">
        {/* Add Staff Form */}
        <form
          onSubmit={handleAdd}
          className="rounded-[var(--radius-md)] border border-border-hairline bg-surface-subtle/60 p-3.5 space-y-3"
        >
          <div className="flex items-center gap-1.5 font-semibold text-ink-primary">
            <UserPlus className="w-3.5 h-3.5 text-brand-navy" />
            <span>Thêm / cập nhật nhân sự</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] text-ink-secondary mb-1">Handle / Account *</label>
              <input
                list="canvas-lecturer-suggestions"
                value={handle}
                onChange={(e) => handlePickSuggestion(e.target.value)}
                placeholder="ducndm5"
                className="w-full h-8 px-2.5 rounded-[var(--radius-sm)] border border-border-hairline bg-surface font-mono focus:outline-none focus:ring-2 focus:ring-brand-navy/20"
              />
              <datalist id="canvas-lecturer-suggestions">
                {availableLecturers.map((l) => (
                  <option key={l.handle} value={l.handle}>
                    {l.fullName}
                  </option>
                ))}
              </datalist>
            </div>
            <div>
              <label className="block text-[11px] text-ink-secondary mb-1">Họ tên (tuỳ chọn)</label>
              <input
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Nguyen Dang Minh Duc"
                className="w-full h-8 px-2.5 rounded-[var(--radius-sm)] border border-border-hairline bg-surface focus:outline-none focus:ring-2 focus:ring-brand-navy/20"
              />
            </div>
            <div>
              <label className="block text-[11px] text-ink-secondary mb-1">Email FE (@fe.edu.vn)</label>
              <input
                value={emailFe}
                onChange={(e) => setEmailFe(e.target.value)}
                placeholder="ducndm5@fe.edu.vn"
                className="w-full h-8 px-2.5 rounded-[var(--radius-sm)] border border-border-hairline bg-surface font-mono text-[11px] focus:outline-none focus:ring-2 focus:ring-brand-navy/20"
              />
            </div>
            <div>
              <label className="block text-[11px] text-ink-secondary mb-1">Email Swin (@swin.edu.au)</label>
              <input
                value={emailSwin}
                onChange={(e) => setEmailSwin(e.target.value)}
                placeholder="name@swin.edu.au"
                className="w-full h-8 px-2.5 rounded-[var(--radius-sm)] border border-border-hairline bg-surface font-mono text-[11px] focus:outline-none focus:ring-2 focus:ring-brand-navy/20"
              />
            </div>
          </div>
          <div className="flex justify-end">
            <Button variant="navy" size="sm" type="submit" disabled={!handle.trim() || isSubmitting}>
              <Plus className="w-3.5 h-3.5" />
              <span>Lưu nhân sự</span>
            </Button>
          </div>
        </form>

        {/* Current Staff List */}
        <div className="border border-border-hairline rounded-[var(--radius-md)] divide-y divide-border-hairline max-h-72 overflow-y-auto">
          {staff.length === 0 ? (
            <div className="p-4 text-center text-ink-muted">Chưa có cột nhân sự nào.</div>
          ) : (
            staff.map((st) => (
              <div
                key={st.handle}
                className="px-3 py-2.5 flex items-center justify-between gap-3 hover:bg-surface-subtle/50"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-ink-primary">{st.handle}</span>
                    {st.full_name && st.full_name !== st.handle && (
                      <span className="text-ink-secondary truncate">{st.full_name}</span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] font-mono text-ink-muted mt-0.5">
                    {st.email_fe && (
                      <button
                        type="button"
                        onClick={() => copyText(st.email_fe!)}
                        className="hover:text-brand-navy inline-flex items-center gap-1 cursor-pointer"
                        title="Click để copy email FE"
                      >
                        {st.email_fe}
                        {copiedEmail === st.email_fe ? (
                          <Check className="w-3 h-3 text-emerald-600" />
                        ) : null}
                      </button>
                    )}
                    {st.email_swin && (
                      <button
                        type="button"
                        onClick={() => copyText(st.email_swin!)}
                        className="hover:text-brand-navy inline-flex items-center gap-1 cursor-pointer"
                        title="Click để copy email Swinburne"
                      >
                        {st.email_swin}
                        {copiedEmail === st.email_swin ? (
                          <Check className="w-3 h-3 text-emerald-600" />
                        ) : null}
                      </button>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {confirmDeleteHandle === st.handle ? (
                    <>
                      <Button
                        variant="danger"
                        size="sm"
                        disabled={isSubmitting}
                        onClick={async () => {
                          await onDeleteStaff(st.handle);
                          setConfirmDeleteHandle(null);
                        }}
                      >
                        Xóa
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setConfirmDeleteHandle(null)}
                      >
                        Hủy
                      </Button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteHandle(st.handle)}
                      title={`Xóa cột ${st.handle}`}
                      className="p-1.5 rounded-[var(--radius-sm)] text-ink-muted hover:text-brand-red hover:bg-status-failed-bg transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </ModalShell>
  );
};

// ----------------------------------------------------------------------------
// 3. Request Email Generator Modal
// ----------------------------------------------------------------------------
interface CanvasEmailRequestModalProps {
  isOpen: boolean;
  onClose: () => void;
  rows: CanvasReconciledRow[];
  staff: CanvasStaffMember[];
}

export const CanvasEmailRequestModal: React.FC<CanvasEmailRequestModalProps> = ({
  isOpen,
  onClose,
  rows,
  staff,
}) => {
  const [mode, setMode] = useState<'missing_link' | 'no_convenor' | 'lecturer_missing' | 'staff_missing'>('missing_link');
  const [staffHandle, setStaffHandle] = useState(staff[0]?.handle || '');
  const [copied, setCopied] = useState(false);

  const activeStaff = staffHandle || staff[0]?.handle || '';
  const generatedText = generateAccessRequestText(rows, staff, mode, activeStaff);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(generatedText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      title="Soạn email xin cấp quyền Canvas"
      subtitle="Tự động tổng hợp danh sách theo bộ lọc học kỳ hiện tại để gửi IT / Melbourne"
      icon={<Mail className="w-4 h-4" />}
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-4 text-xs">
        <div className="flex flex-wrap items-center gap-1.5 p-1 bg-surface-subtle rounded-[var(--radius-md)] border border-border-hairline">
          {[
            { id: 'missing_link' as const, label: 'Môn thiếu link' },
            { id: 'no_convenor' as const, label: 'Môn chưa có Convenor' },
            { id: 'lecturer_missing' as const, label: 'GV dạy chưa có quyền' },
            { id: 'staff_missing' as const, label: 'Theo 1 nhân sự' },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setMode(opt.id)}
              className={`px-2.5 py-1.5 rounded-[var(--radius-sm)] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                mode === opt.id
                  ? 'bg-surface text-brand-navy shadow-xs border border-border-hairline/80'
                  : 'text-ink-secondary hover:text-ink-primary'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {mode === 'staff_missing' && (
          <div className="flex items-center gap-2">
            <label className="font-semibold text-ink-primary shrink-0">Chọn nhân sự:</label>
            <select
              value={activeStaff}
              onChange={(e) => setStaffHandle(e.target.value)}
              className="h-8 px-2.5 rounded-[var(--radius-sm)] border border-border-hairline bg-surface font-mono text-xs"
            >
              {staff.map((s) => (
                <option key={s.handle} value={s.handle}>
                  {s.handle} {s.email_swin ? `(${s.email_swin})` : ''}
                </option>
              ))}
            </select>
          </div>
        )}

        <textarea
          readOnly
          rows={12}
          value={generatedText}
          className="w-full p-3 rounded-[var(--radius-md)] border border-border-hairline bg-surface-subtle/50 font-mono text-[11.5px] leading-relaxed text-ink-primary focus:outline-none select-all"
        />

        <div className="flex items-center justify-end gap-2">
          <Button variant="outline" size="sm" onClick={onClose}>
            Đóng
          </Button>
          <Button variant="navy" size="sm" onClick={handleCopy}>
            {copied ? <CopyCheck className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Đã copy nội dung' : 'Copy nội dung email'}</span>
          </Button>
        </div>
      </div>
    </ModalShell>
  );
};
