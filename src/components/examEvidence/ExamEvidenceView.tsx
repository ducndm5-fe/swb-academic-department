import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardPaste,
  Copy,
  Database,
  Download,
  Eye,
  FileText,
  FolderCheck,
  ImagePlus,
  Loader2,
  Mail,
  Paperclip,
  RefreshCw,
  Save,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAuth } from '../AuthGate';
import {
  ExamEvidenceEmailItem,
  ExamEvidenceRecord,
  ExamEvidenceScreenshot,
} from '../../types/examEvidence';
import { ExamScheduleRecord, ExamScheduleTermOption } from '../../types/examSchedule';
import {
  deleteExamEvidenceRecord,
  downloadEmailEvidenceItem,
  exportExamEvidenceSummaryCsv,
  fetchExamEvidenceBundle,
  fetchExamEvidenceTerms,
  saveExamEvidenceRecord,
} from '../../services/examEvidenceService';
import {
  compressImageBlobToScreenshot,
  looksLikeEmlText,
  parseEmailFileToEvidenceItem,
  parseEmlText,
} from '../../utils/examEvidence/emlParser';
import { formatDateVN } from '../../utils/examDocuments/helpers';
import { Button, EmptyState, ErrorCard, ModalShell, SectionCard, StatCard } from '../ui';

const EXAM_EVIDENCES_SQL = `-- Schema & RLS for public.exam_evidences
-- Stores Outlook .eml/.msg email proofs and pasted/uploaded screenshots per scheduled exam.

CREATE TABLE IF NOT EXISTS public.exam_evidences (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    exam_schedule_id TEXT NOT NULL UNIQUE,
    semester TEXT NOT NULL,
    year INTEGER NOT NULL,
    term_code TEXT NOT NULL,
    subject_code TEXT NOT NULL,
    subject_name TEXT NOT NULL,
    class_name TEXT NOT NULL,
    exam_title TEXT NOT NULL,
    eml_items JSONB NOT NULL DEFAULT '[]'::jsonb,
    screenshots JSONB NOT NULL DEFAULT '[]'::jsonb,
    notes TEXT NOT NULL DEFAULT '',
    updated_by_email TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_exam_evidences_term
    ON public.exam_evidences (semester, year);

CREATE INDEX IF NOT EXISTS idx_exam_evidences_term_code
    ON public.exam_evidences (term_code);

CREATE INDEX IF NOT EXISTS idx_exam_evidences_class
    ON public.exam_evidences (class_name);

CREATE OR REPLACE FUNCTION public.update_exam_evidences_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = timezone('utc'::text, now());
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_exam_evidences_updated_at ON public.exam_evidences;
CREATE TRIGGER trg_exam_evidences_updated_at
    BEFORE UPDATE ON public.exam_evidences
    FOR EACH ROW
    EXECUTE FUNCTION public.update_exam_evidences_updated_at();

ALTER TABLE public.exam_evidences ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow read exam_evidences" ON public.exam_evidences;
CREATE POLICY "Allow read exam_evidences"
    ON public.exam_evidences FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Allow insert exam_evidences" ON public.exam_evidences;
CREATE POLICY "Allow insert exam_evidences"
    ON public.exam_evidences FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "Allow update exam_evidences" ON public.exam_evidences;
CREATE POLICY "Allow update exam_evidences"
    ON public.exam_evidences FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow delete exam_evidences" ON public.exam_evidences;
CREATE POLICY "Allow delete exam_evidences"
    ON public.exam_evidences FOR DELETE TO anon, authenticated USING (true);`;

function buildEmptyEvidenceRecord(
  schedule: ExamScheduleRecord,
  term: ExamScheduleTermOption
): ExamEvidenceRecord {
  return {
    examScheduleId: schedule.id,
    semester: schedule.semester || term.semester,
    year: schedule.year || term.year,
    termCode: schedule.termCode || term.termCode,
    subjectCode: schedule.subjectCode,
    subjectName: schedule.subjectName,
    className: schedule.className,
    examTitle: schedule.examTitle,
    emlItems: [],
    screenshots: [],
    notes: '',
    isDirty: false,
  };
}

function hasAnyEvidence(record?: ExamEvidenceRecord | null): boolean {
  if (!record) return false;
  return (
    record.emlItems.length > 0 ||
    record.screenshots.length > 0 ||
    Boolean(record.notes && record.notes.trim())
  );
}

export const ExamEvidenceView: React.FC = () => {
  const auth = useAuth();

  const [terms, setTerms] = useState<ExamScheduleTermOption[]>([]);
  const [selectedTermKey, setSelectedTermKey] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [examSchedulesTableMissing, setExamSchedulesTableMissing] = useState<boolean>(false);
  const [examEvidencesTableMissing, setExamEvidencesTableMissing] = useState<boolean>(false);

  const [schedules, setSchedules] = useState<ExamScheduleRecord[]>([]);
  const [evidencesByScheduleId, setEvidencesByScheduleId] = useState<
    Record<string, ExamEvidenceRecord>
  >({});

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [evidenceFilter, setEvidenceFilter] = useState<'all' | 'has_evidence' | 'missing'>('all');

  const [savingIds, setSavingIds] = useState<Set<string>>(new Set());
  const [isSavingAll, setIsSavingAll] = useState<boolean>(false);
  const [rowNotices, setRowNotices] = useState<Record<string, string>>({});
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [dragOverScheduleId, setDragOverScheduleId] = useState<string | null>(null);

  // Modals
  const [isSqlModalOpen, setIsSqlModalOpen] = useState<boolean>(false);
  const [sqlCopied, setSqlCopied] = useState<boolean>(false);
  const [previewEmail, setPreviewEmail] = useState<ExamEvidenceEmailItem | null>(null);
  const [previewScreenshot, setPreviewScreenshot] = useState<ExamEvidenceScreenshot | null>(null);
  const [pasteModalSchedule, setPasteModalSchedule] = useState<ExamScheduleRecord | null>(null);
  const [pasteRawText, setPasteRawText] = useState<string>('');
  const [pasteFileName, setPasteFileName] = useState<string>('');
  const [pendingDeleteSchedule, setPendingDeleteSchedule] = useState<ExamScheduleRecord | null>(null);

  // File input refs per row
  const emlInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const imgInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const selectedTerm = useMemo(
    () => terms.find((t) => t.key === selectedTermKey) ?? terms[0] ?? null,
    [terms, selectedTermKey]
  );

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((curr) => (curr === msg ? null : curr));
    }, 3200);
  }, []);

  const loadTerms = useCallback(async () => {
    try {
      const list = await fetchExamEvidenceTerms();
      setTerms(list);
      setSelectedTermKey((prev) => {
        if (prev && list.some((t) => t.key === prev)) return prev;
        return list[0]?.key || '';
      });
      if (list.length === 0) {
        setIsLoading(false);
      }
    } catch (err: any) {
      setLoadError(err?.message || 'Không thể tải danh sách kỳ học.');
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTerms();
  }, [loadTerms]);

  const loadTermBundle = useCallback(async (term: ExamScheduleTermOption | null) => {
    if (!term) return;
    setIsLoading(true);
    setLoadError(null);
    setRowErrors({});
    setRowNotices({});
    try {
      const bundle = await fetchExamEvidenceBundle(term);
      setSchedules(bundle.schedules);
      setEvidencesByScheduleId(bundle.evidencesByScheduleId);
      setExamSchedulesTableMissing(bundle.examSchedulesTableMissing);
      setExamEvidencesTableMissing(bundle.examEvidencesTableMissing);
    } catch (err: any) {
      setLoadError(err?.message || 'Không thể tải dữ liệu Exam Schedule & Evidence.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedTerm) {
      loadTermBundle(selectedTerm);
    }
  }, [selectedTerm, loadTermBundle]);

  const updateRowEvidence = useCallback(
    (
      schedule: ExamScheduleRecord,
      updater: (current: ExamEvidenceRecord) => ExamEvidenceRecord
    ) => {
      if (!selectedTerm) return;
      setEvidencesByScheduleId((prev) => {
        const current = prev[schedule.id] || buildEmptyEvidenceRecord(schedule, selectedTerm);
        const updated = updater(current);
        return {
          ...prev,
          [schedule.id]: {
            ...updated,
            isDirty: true,
          },
        };
      });
      setRowErrors((prev) => {
        if (!prev[schedule.id]) return prev;
        const copy = { ...prev };
        delete copy[schedule.id];
        return copy;
      });
      setRowNotices((prev) => {
        if (!prev[schedule.id]) return prev;
        const copy = { ...prev };
        delete copy[schedule.id];
        return copy;
      });
    },
    [selectedTerm]
  );

  const handleFilesAddedToRow = useCallback(
    async (schedule: ExamScheduleRecord, fileList: FileList | File[]) => {
      const files = Array.from(fileList);
      if (files.length === 0) return;

      const addedEmails: ExamEvidenceEmailItem[] = [];
      const addedScreenshots: ExamEvidenceScreenshot[] = [];
      const unsupported: string[] = [];

      for (const file of files) {
        const lower = file.name.toLowerCase();
        if (lower.endsWith('.eml') || lower.endsWith('.msg') || file.type === 'message/rfc822') {
          try {
            const parsed = await parseEmailFileToEvidenceItem(file);
            addedEmails.push(parsed);
          } catch {
            unsupported.push(file.name);
          }
        } else if (file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp)$/i.test(lower)) {
          try {
            const shot = await compressImageBlobToScreenshot(file, file.name);
            addedScreenshots.push(shot);
          } catch {
            unsupported.push(file.name);
          }
        } else {
          unsupported.push(file.name);
        }
      }

      if (addedEmails.length > 0 || addedScreenshots.length > 0) {
        updateRowEvidence(schedule, (curr) => ({
          ...curr,
          emlItems: [...curr.emlItems, ...addedEmails],
          screenshots: [...curr.screenshots, ...addedScreenshots],
        }));
      }

      if (unsupported.length > 0) {
        setRowErrors((prev) => ({
          ...prev,
          [schedule.id]: `Định dạng chưa hỗ trợ: ${unsupported.join(', ')}. Vui lòng dùng .eml, .msg hoặc ảnh (PNG/JPG).`,
        }));
      }
    },
    [updateRowEvidence]
  );

  const handlePasteIntoRow = useCallback(
    async (schedule: ExamScheduleRecord, e: React.ClipboardEvent<HTMLDivElement>) => {
      const dt = e.clipboardData;
      if (!dt) return;

      const handledFiles: File[] = [];
      if (dt.files && dt.files.length > 0) {
        handledFiles.push(...Array.from(dt.files));
      }

      const imageBlobs: { blob: Blob; name: string }[] = [];
      if (dt.items && dt.items.length > 0) {
        for (let i = 0; i < dt.items.length; i++) {
          const item = dt.items[i];
          if (item.kind === 'file' && item.type.startsWith('image/')) {
            const blob = item.getAsFile();
            if (blob && !handledFiles.some((f) => f.size === blob.size && f.type === blob.type)) {
              imageBlobs.push({
                blob,
                name: `${schedule.subjectCode}_${schedule.className}_paste_${Date.now()}.png`,
              });
            }
          }
        }
      }

      if (handledFiles.length > 0 || imageBlobs.length > 0) {
        e.preventDefault();
        if (handledFiles.length > 0) {
          await handleFilesAddedToRow(schedule, handledFiles);
        }
        if (imageBlobs.length > 0) {
          const shots: ExamEvidenceScreenshot[] = [];
          for (const item of imageBlobs) {
            shots.push(await compressImageBlobToScreenshot(item.blob, item.name));
          }
          updateRowEvidence(schedule, (curr) => ({
            ...curr,
            screenshots: [...curr.screenshots, ...shots],
          }));
        }
        return;
      }

      const pastedText = dt.getData('text/plain') || '';
      if (pastedText.trim()) {
        e.preventDefault();
        if (looksLikeEmlText(pastedText)) {
          const item = parseEmlText(
            pastedText,
            `${schedule.subjectCode}_${schedule.className}_${Date.now()}.eml`,
            'pasted_eml'
          );
          updateRowEvidence(schedule, (curr) => ({
            ...curr,
            emlItems: [...curr.emlItems, item],
          }));
          setRowNotices((prev) => ({
            ...prev,
            [schedule.id]: `Đã nhận nội dung email "${item.subject}". Bấm Save để lưu vào DB.`,
          }));
        } else {
          // Open Paste EML modal prefilled so user can inspect or add as email proof
          setPasteModalSchedule(schedule);
          setPasteRawText(pastedText);
          setPasteFileName(`${schedule.subjectCode}_${schedule.className}_mail.eml`);
        }
      }
    },
    [handleFilesAddedToRow, updateRowEvidence]
  );

  const handleConfirmPasteEmlModal = useCallback(() => {
    if (!pasteModalSchedule) return;
    const raw = pasteRawText.trim();
    if (!raw) return;

    const cleanName = (pasteFileName.trim() || `${pasteModalSchedule.subjectCode}_${pasteModalSchedule.className}.eml`)
      .replace(/\s+/g, '_');
    const finalName = cleanName.toLowerCase().endsWith('.eml') ? cleanName : `${cleanName}.eml`;
    const parsed = parseEmlText(raw, finalName, 'pasted_eml');

    updateRowEvidence(pasteModalSchedule, (curr) => ({
      ...curr,
      emlItems: [...curr.emlItems, parsed],
    }));

    setPasteModalSchedule(null);
    setPasteRawText('');
    setPasteFileName('');
  }, [pasteFileName, pasteModalSchedule, pasteRawText, updateRowEvidence]);

  const handleSaveRow = useCallback(
    async (schedule: ExamScheduleRecord) => {
      if (!selectedTerm) return;
      const record =
        evidencesByScheduleId[schedule.id] || buildEmptyEvidenceRecord(schedule, selectedTerm);

      setSavingIds((prev) => new Set(prev).add(schedule.id));
      setRowErrors((prev) => {
        const copy = { ...prev };
        delete copy[schedule.id];
        return copy;
      });

      const res = await saveExamEvidenceRecord(record, auth.user?.email);

      setSavingIds((prev) => {
        const next = new Set(prev);
        next.delete(schedule.id);
        return next;
      });

      if (!res.success || !res.savedRecord) {
        if (res.tableMissing) {
          setExamEvidencesTableMissing(true);
          setIsSqlModalOpen(true);
        }
        setRowErrors((prev) => ({
          ...prev,
          [schedule.id]: res.error || 'Không thể lưu evidence.',
        }));
        return;
      }

      setEvidencesByScheduleId((prev) => ({
        ...prev,
        [schedule.id]: res.savedRecord!,
      }));
      showToast(`Đã lưu evidence cho ${schedule.subjectCode} (${schedule.className})`);
    },
    [auth.user?.email, evidencesByScheduleId, selectedTerm, showToast]
  );

  const dirtySchedules = useMemo(
    () => schedules.filter((s) => evidencesByScheduleId[s.id]?.isDirty),
    [schedules, evidencesByScheduleId]
  );

  const handleSaveAllDirty = useCallback(async () => {
    if (dirtySchedules.length === 0) return;
    setIsSavingAll(true);
    let savedCount = 0;
    let failedCount = 0;

    for (const sched of dirtySchedules) {
      const rec = evidencesByScheduleId[sched.id];
      if (!rec) continue;
      const res = await saveExamEvidenceRecord(rec, auth.user?.email);
      if (res.success && res.savedRecord) {
        savedCount++;
        setEvidencesByScheduleId((prev) => ({
          ...prev,
          [sched.id]: res.savedRecord!,
        }));
      } else {
        failedCount++;
        if (res.tableMissing) {
          setExamEvidencesTableMissing(true);
          setIsSqlModalOpen(true);
        }
        setRowErrors((prev) => ({
          ...prev,
          [sched.id]: res.error || 'Lỗi lưu dữ liệu.',
        }));
      }
    }

    setIsSavingAll(false);
    if (savedCount > 0) {
      showToast(
        failedCount === 0
          ? `Đã lưu tất cả ${savedCount} dòng thay đổi.`
          : `Đã lưu ${savedCount} dòng (${failedCount} dòng lỗi).`
      );
    }
  }, [auth.user?.email, dirtySchedules, evidencesByScheduleId, showToast]);

  const handleConfirmDeleteEvidence = useCallback(async () => {
    if (!pendingDeleteSchedule || !selectedTerm) return;
    const sched = pendingDeleteSchedule;
    setPendingDeleteSchedule(null);

    setSavingIds((prev) => new Set(prev).add(sched.id));
    const res = await deleteExamEvidenceRecord(sched.id, selectedTerm.semester, selectedTerm.year);
    setSavingIds((prev) => {
      const next = new Set(prev);
      next.delete(sched.id);
      return next;
    });

    if (!res.success) {
      setRowErrors((prev) => ({
        ...prev,
        [sched.id]: res.error || 'Không thể xóa evidence.',
      }));
      return;
    }

    setEvidencesByScheduleId((prev) => {
      const copy = { ...prev };
      delete copy[sched.id];
      return copy;
    });
    showToast(`Đã xóa evidence của ${sched.subjectCode} (${sched.className})`);
  }, [pendingDeleteSchedule, selectedTerm, showToast]);

  const filteredSchedules = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return schedules.filter((s) => {
      const ev = evidencesByScheduleId[s.id];
      const hasEv = hasAnyEvidence(ev);
      if (evidenceFilter === 'has_evidence' && !hasEv) return false;
      if (evidenceFilter === 'missing' && hasEv) return false;
      if (!q) return true;
      const haystack = [
        s.subjectCode,
        s.subjectName,
        s.className,
        s.examTitle,
        s.proctor1,
        s.proctor2,
        s.academicOfficerName,
        s.examRoom,
        ev?.notes || '',
        ...(ev?.emlItems || []).map((e) => `${e.subject} ${e.from} ${e.fileName}`),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [schedules, evidencesByScheduleId, searchQuery, evidenceFilter]);

  const stats = useMemo(() => {
    let withEvidence = 0;
    let totalEmails = 0;
    let totalScreenshots = 0;
    for (const s of schedules) {
      const ev = evidencesByScheduleId[s.id];
      if (hasAnyEvidence(ev)) withEvidence++;
      totalEmails += ev?.emlItems.length || 0;
      totalScreenshots += ev?.screenshots.length || 0;
    }
    return {
      totalExams: schedules.length,
      withEvidence,
      missingEvidence: Math.max(0, schedules.length - withEvidence),
      dirtyCount: dirtySchedules.length,
      totalEmails,
      totalScreenshots,
    };
  }, [schedules, evidencesByScheduleId, dirtySchedules.length]);

  const handleCopySql = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(EXAM_EVIDENCES_SQL);
      setSqlCopied(true);
      window.setTimeout(() => setSqlCopied(false), 2000);
    } catch {
      // ignore clipboard restrictions
    }
  }, []);

  return (
    <div className="space-y-5">
      {/* Header & Term Controls */}
      <SectionCard padding="md">
        <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-[var(--radius-md)] bg-brand-navy/10 text-brand-navy border border-brand-navy/20 flex items-center justify-center shrink-0">
              <FolderCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-bold text-ink-primary tracking-tight">
                  Exam Evidence & QA Archive
                </h1>
                {selectedTerm && (
                  <span className="text-xs font-mono font-semibold text-brand-navy bg-brand-navy/8 border border-brand-navy/15 px-2 py-0.5 rounded-[var(--radius-sm)]">
                    {selectedTerm.termCode}
                  </span>
                )}
              </div>
              <p className="text-xs text-ink-secondary mt-0.5">
                Lưu trữ minh chứng thi theo kỳ từ Exam Schedule — hỗ trợ tải lên / kéo thả / dán
                trực tiếp email Outlook (.eml, .msg) và ảnh chụp màn hình (Ctrl+V).
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Term Mmm-YY Filter */}
            <div className="flex items-center gap-2 bg-surface-subtle border border-border-hairline rounded-[var(--radius-md)] px-2.5 py-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Term
              </span>
              <select
                aria-label="Chọn kỳ học Mmm-YY"
                value={selectedTerm?.key || ''}
                onChange={(e) => setSelectedTermKey(e.target.value)}
                disabled={terms.length === 0 || isLoading}
                className="bg-transparent text-xs font-semibold text-ink-primary focus:outline-none cursor-pointer pr-1"
              >
                {terms.length === 0 ? (
                  <option value="">No terms</option>
                ) : (
                  terms.map((t) => (
                    <option key={t.key} value={t.key}>
                      {t.termCode}
                    </option>
                  ))
                )}
              </select>
            </div>

            <Button
              variant="outline"
              size="md"
              onClick={() => loadTermBundle(selectedTerm)}
              disabled={isLoading || !selectedTerm}
              title="Đồng bộ lại dữ liệu từ Supabase"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Sync</span>
            </Button>

            <Button
              variant="outline"
              size="md"
              onClick={() =>
                selectedTerm &&
                exportExamEvidenceSummaryCsv(
                  filteredSchedules,
                  evidencesByScheduleId,
                  selectedTerm.termCode
                )
              }
              disabled={filteredSchedules.length === 0}
              title="Xuất danh sách tổng hợp ra CSV"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </Button>

            <Button
              variant={examEvidencesTableMissing ? 'primary' : 'outline'}
              size="md"
              onClick={() => setIsSqlModalOpen(true)}
              title="Xem SQL Schema để tạo bảng exam_evidences trên Supabase"
            >
              <Database className="w-3.5 h-3.5" />
              <span>SQL Schema</span>
            </Button>

            {stats.dirtyCount > 0 && (
              <Button
                variant="primary"
                size="md"
                loading={isSavingAll}
                onClick={handleSaveAllDirty}
              >
                {isSavingAll ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                <span>Save All ({stats.dirtyCount})</span>
              </Button>
            )}
          </div>
        </div>

        {/* Search & Filter Toolbar */}
        <div className="mt-4 pt-3.5 border-t border-border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm mã môn, tên môn, lớp, exam title, giám thị, tiêu đề mail..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-surface-subtle border border-border-hairline rounded-[var(--radius-md)] text-ink-primary placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-brand-navy/25 focus:border-brand-navy"
            />
          </div>

          <div className="flex items-center gap-1.5 bg-surface-subtle p-1 rounded-[var(--radius-md)] border border-border-hairline self-start sm:self-auto">
            {(
              [
                { id: 'all', label: `Tất cả (${stats.totalExams})` },
                { id: 'has_evidence', label: `Đã có minh chứng (${stats.withEvidence})` },
                { id: 'missing', label: `Chưa có (${stats.missingEvidence})` },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setEvidenceFilter(opt.id)}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-[var(--radius-sm)] transition-colors cursor-pointer ${
                  evidenceFilter === opt.id
                    ? 'bg-surface text-ink-primary shadow-(--shadow-card)'
                    : 'text-ink-secondary hover:text-ink-primary'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </SectionCard>

      {/* Toast Notification */}
      {toastMessage && (
        <div className="flex items-center justify-between gap-2 px-4 py-2.5 rounded-[var(--radius-md)] bg-status-completed-bg border border-status-completed-border text-status-completed text-xs font-medium">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{toastMessage}</span>
          </div>
        </div>
      )}

      {/* Missing Table Warning */}
      {(examSchedulesTableMissing || examEvidencesTableMissing) && (
        <div className="rounded-[var(--radius-md)] border border-amber-300 bg-amber-50/90 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-900">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold">
                {examEvidencesTableMissing
                  ? 'Bảng public.exam_evidences chưa được tạo trên Supabase'
                  : 'Bảng public.exam_schedules chưa được tạo trên Supabase'}
              </div>
              <p className="text-amber-800 mt-0.5">
                Hiện tại dữ liệu đang lưu tạm trên trình duyệt. Hãy chạy câu lệnh SQL để đồng bộ vĩnh
                viễn lên database Supabase.
              </p>
            </div>
          </div>
          <Button variant="outline" size="sm" onClick={() => setIsSqlModalOpen(true)}>
            <Database className="w-3.5 h-3.5" />
            <span>Mở SQL Schema</span>
          </Button>
        </div>
      )}

      {loadError && <ErrorCard title="Lỗi tải dữ liệu" message={loadError} />}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <StatCard
          label="Scheduled Exams"
          value={stats.totalExams}
          sublabel={selectedTerm ? `Kỳ ${selectedTerm.termCode}` : '—'}
          icon={<FileText className="w-4 h-4" />}
        />
        <StatCard
          label="With Evidence"
          value={stats.withEvidence}
          sublabel={`${stats.totalEmails} mail · ${stats.totalScreenshots} ảnh`}
          accent="completed"
          icon={<CheckCircle2 className="w-4 h-4" />}
        />
        <StatCard
          label="Missing Evidence"
          value={stats.missingEvidence}
          sublabel="Cần bổ sung"
          accent={stats.missingEvidence > 0 ? 'warning' : 'neutral'}
          icon={<AlertTriangle className="w-4 h-4" />}
        />
        <StatCard
          label="Unsaved Changes"
          value={stats.dirtyCount}
          sublabel={stats.dirtyCount > 0 ? 'Chờ bấm Save' : 'Đã đồng bộ'}
          accent={stats.dirtyCount > 0 ? 'studying' : 'neutral'}
          icon={<Save className="w-4 h-4" />}
        />
      </div>

      {/* Main Table */}
      {isLoading ? (
        <SectionCard padding="lg">
          <div className="flex items-center justify-center gap-2.5 py-10 text-xs font-medium text-ink-secondary">
            <Loader2 className="w-4 h-4 animate-spin text-brand-navy" />
            <span>Đang tải danh sách kỳ thi và minh chứng cho kỳ {selectedTerm?.termCode || '…'}</span>
          </div>
        </SectionCard>
      ) : schedules.length === 0 ? (
        <EmptyState
          icon={<FolderCheck className="w-6 h-6 text-ink-muted" />}
          title={`Chưa có kỳ thi nào được tạo trong kỳ ${selectedTerm?.termCode || ''}`}
          description="Danh sách này tự động lấy từ tab Exam Schedule. Vui lòng sang Exam & Attendance → Exam Schedule để tạo lịch thi cho kỳ này trước."
        />
      ) : filteredSchedules.length === 0 ? (
        <EmptyState
          icon={<Search className="w-6 h-6 text-ink-muted" />}
          title="Không tìm thấy kỳ thi phù hợp"
          description="Thử thay đổi từ khóa tìm kiếm hoặc bộ lọc trạng thái minh chứng."
        />
      ) : (
        <SectionCard padding="none" className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[1120px]">
              <thead>
                <tr className="border-b border-border-hairline bg-surface-subtle/80 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  <th className="py-3 px-3.5 w-12 text-center">No.</th>
                  <th className="py-3 px-3.5 w-[200px]">Subject &amp; Class</th>
                  <th className="py-3 px-3.5 w-[210px]">Exam Schedule</th>
                  <th className="py-3 px-3.5 w-[210px]">Proctors &amp; Officer</th>
                  <th className="py-3 px-3.5 min-w-[380px]">
                    Outlook Mail (.eml / .msg) &amp; Screenshots
                  </th>
                  <th className="py-3 px-3.5 w-[135px] text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-hairline text-xs">
                {filteredSchedules.map((sched, index) => {
                  const ev =
                    evidencesByScheduleId[sched.id] ||
                    (selectedTerm ? buildEmptyEvidenceRecord(sched, selectedTerm) : undefined);
                  const isDirty = Boolean(ev?.isDirty);
                  const isSaving = savingIds.has(sched.id);
                  const hasEv = hasAnyEvidence(ev);
                  const isDragOver = dragOverScheduleId === sched.id;
                  const rowErr = rowErrors[sched.id];
                  const rowNotice = rowNotices[sched.id];

                  return (
                    <tr
                      key={sched.id}
                      className={`align-top transition-colors ${
                        isDirty ? 'bg-amber-50/35' : 'hover:bg-surface-subtle/40'
                      }`}
                    >
                      {/* No. */}
                      <td className="py-3.5 px-3.5 text-center font-mono tabular-nums text-ink-muted font-semibold">
                        {index + 1}
                      </td>

                      {/* Subject & Class */}
                      <td className="py-3.5 px-3.5">
                        <div className="font-mono font-bold text-brand-navy text-[12px]">
                          {sched.subjectCode}
                        </div>
                        <div className="font-medium text-ink-primary mt-0.5 leading-snug">
                          {sched.subjectName}
                        </div>
                        <div className="text-[11px] text-ink-secondary mt-1 font-mono">
                          Class: <span className="font-semibold text-ink-primary">{sched.className}</span>
                        </div>
                      </td>

                      {/* Exam Schedule */}
                      <td className="py-3.5 px-3.5">
                        <div className="font-bold text-ink-primary uppercase tracking-wide">
                          {sched.examTitle}
                        </div>
                        <div className="mt-1 space-y-0.5 text-[11px] text-ink-secondary tabular-nums">
                          <div>
                            {sched.examDate ? formatDateVN(sched.examDate) : 'Chưa gán ngày'}
                            <span className="mx-1 text-ink-muted">·</span>
                            <span>{sched.examSlot || '—'}</span>
                          </div>
                          <div>
                            Room:{' '}
                            <span className="font-semibold text-ink-primary">
                              {sched.examRoom || '—'}
                            </span>
                          </div>
                        </div>
                      </td>

                      {/* Proctors & Officer */}
                      <td className="py-3.5 px-3.5 text-[11px] text-ink-secondary space-y-1">
                        <div>
                          <span className="text-ink-muted">P1:</span>{' '}
                          <span className="font-medium text-ink-primary">
                            {sched.proctor1 || '—'}
                          </span>
                        </div>
                        <div>
                          <span className="text-ink-muted">P2:</span>{' '}
                          <span className="font-medium text-ink-primary">
                            {sched.proctor2 || '—'}
                          </span>
                        </div>
                        <div>
                          <span className="text-ink-muted">Officer:</span>{' '}
                          <span className="font-medium text-ink-primary">
                            {sched.academicOfficerName || '—'}
                          </span>
                        </div>
                      </td>

                      {/* Evidence Cell: Outlook .eml / .msg + Screenshots + Direct Paste */}
                      <td className="py-3.5 px-3.5">
                        <div
                          onDragOver={(e) => {
                            e.preventDefault();
                            if (dragOverScheduleId !== sched.id) {
                              setDragOverScheduleId(sched.id);
                            }
                          }}
                          onDragLeave={() => {
                            if (dragOverScheduleId === sched.id) {
                              setDragOverScheduleId(null);
                            }
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            setDragOverScheduleId(null);
                            if (e.dataTransfer.files?.length) {
                              handleFilesAddedToRow(sched, e.dataTransfer.files);
                            }
                          }}
                          className={`rounded-[var(--radius-md)] border p-2.5 transition-colors space-y-2.5 ${
                            isDragOver
                              ? 'border-brand-navy bg-brand-navy/5'
                              : 'border-border-hairline bg-surface-subtle/45'
                          }`}
                        >
                          {/* Action Buttons + Direct Ctrl+V Paste Target */}
                          <div className="flex flex-wrap items-center gap-1.5">
                            <input
                              ref={(el) => {
                                emlInputRefs.current[sched.id] = el;
                              }}
                              type="file"
                              accept=".eml,.msg,message/rfc822"
                              multiple
                              className="hidden"
                              onChange={(e) => {
                                if (e.target.files?.length) {
                                  handleFilesAddedToRow(sched, e.target.files);
                                  e.target.value = '';
                                }
                              }}
                            />
                            <input
                              ref={(el) => {
                                imgInputRefs.current[sched.id] = el;
                              }}
                              type="file"
                              accept="image/*"
                              multiple
                              className="hidden"
                              onChange={(e) => {
                                if (e.target.files?.length) {
                                  handleFilesAddedToRow(sched, e.target.files);
                                  e.target.value = '';
                                }
                              }}
                            />

                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => emlInputRefs.current[sched.id]?.click()}
                              title="Tải file Outlook .eml hoặc .msg từ máy"
                            >
                              <Upload className="w-3 h-3 text-brand-navy" />
                              <span>Upload .eml/.msg</span>
                            </Button>

                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setPasteModalSchedule(sched);
                                setPasteRawText('');
                                setPasteFileName(`${sched.subjectCode}_${sched.className}_mail.eml`);
                              }}
                              title="Dán nội dung nguồn email .eml"
                            >
                              <Mail className="w-3 h-3 text-ink-secondary" />
                              <span>Paste .eml</span>
                            </Button>

                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => imgInputRefs.current[sched.id]?.click()}
                              title="Chọn ảnh chụp màn hình từ máy"
                            >
                              <ImagePlus className="w-3 h-3 text-emerald-700" />
                              <span>Upload Ảnh</span>
                            </Button>

                            {/* Direct Paste Box for Ctrl+V screenshots or .eml */}
                            <div
                              tabIndex={0}
                              role="textbox"
                              aria-label={`Dán screenshot hoặc email vào ${sched.subjectCode} ${sched.className}`}
                              onPaste={(e) => handlePasteIntoRow(sched, e)}
                              className="flex-1 min-w-[180px] px-2.5 py-1 rounded-[var(--radius-sm)] border border-dashed border-slate-300 bg-surface text-[11px] text-ink-muted hover:border-brand-navy/60 focus:border-brand-navy focus:ring-2 focus:ring-brand-navy/20 focus:outline-none flex items-center gap-1.5 cursor-text select-none"
                              title="Click vào ô này rồi bấm Ctrl+V (hoặc Cmd+V) để dán ảnh screenshot / nội dung .eml / file từ clipboard"
                            >
                              <ClipboardPaste className="w-3 h-3 shrink-0 text-brand-navy" />
                              <span className="truncate">Click &amp; Ctrl+V (ảnh / .eml)</span>
                            </div>
                          </div>

                          {/* Attached Outlook Mail Items (clean Outlook Item style) */}
                          {ev && ev.emlItems.length > 0 && (
                            <div className="space-y-1.5">
                              {ev.emlItems.map((mail) => (
                                <div
                                  key={mail.id}
                                  className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[var(--radius-sm)] bg-surface border border-border-hairline shadow-2xs"
                                >
                                  <button
                                    type="button"
                                    onClick={() => setPreviewEmail(mail)}
                                    className="flex items-center gap-2 min-w-0 text-left flex-1 cursor-pointer group"
                                    title="Xem nội dung email"
                                  >
                                    <Mail className="w-4 h-4 text-slate-500 shrink-0 group-hover:text-brand-navy" />
                                    <div className="min-w-0 flex-1">
                                      <div className="font-medium text-ink-primary truncate group-hover:text-brand-navy">
                                        {mail.subject || mail.fileName}
                                      </div>
                                      <div className="text-[10px] text-ink-muted truncate">
                                        {mail.fileType === 'msg' ? 'Outlook Item (.msg)' : 'Outlook Email (.eml)'}
                                        {mail.from ? ` · ${mail.from}` : ''}
                                        {mail.date ? ` · ${mail.date}` : ''}
                                      </div>
                                    </div>
                                  </button>

                                  <div className="flex items-center gap-1 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => setPreviewEmail(mail)}
                                      className="p-1 rounded hover:bg-surface-subtle text-ink-muted hover:text-ink-primary cursor-pointer"
                                      title="Xem trước nội dung"
                                    >
                                      <Eye className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => downloadEmailEvidenceItem(mail)}
                                      className="p-1 rounded hover:bg-surface-subtle text-ink-muted hover:text-brand-navy cursor-pointer"
                                      title="Tải file email về máy"
                                    >
                                      <Download className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateRowEvidence(sched, (curr) => ({
                                          ...curr,
                                          emlItems: curr.emlItems.filter((x) => x.id !== mail.id),
                                        }))
                                      }
                                      className="p-1 rounded hover:bg-rose-50 text-ink-muted hover:text-status-failed cursor-pointer"
                                      title="Gỡ email này"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}

                          {/* Attached Screenshots */}
                          {ev && ev.screenshots.length > 0 && (
                            <div className="flex flex-wrap gap-2">
                              {ev.screenshots.map((shot) => (
                                <div
                                  key={shot.id}
                                  className="relative group rounded-[var(--radius-sm)] border border-border-hairline bg-surface overflow-hidden"
                                >
                                  <button
                                    type="button"
                                    onClick={() => setPreviewScreenshot(shot)}
                                    className="block cursor-pointer"
                                    title={`Xem ảnh ${shot.fileName}`}
                                  >
                                    <img
                                      src={shot.dataUrl}
                                      alt={shot.fileName}
                                      className="h-14 w-22 object-cover block"
                                    />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateRowEvidence(sched, (curr) => ({
                                        ...curr,
                                        screenshots: curr.screenshots.filter((x) => x.id !== shot.id),
                                      }))
                                    }
                                    className="absolute top-1 right-1 p-0.5 rounded bg-slate-900/70 text-white opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                                    title="Xóa ảnh này"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}

                          {/* Notes input */}
                          <input
                            type="text"
                            value={ev?.notes || ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              updateRowEvidence(sched, (curr) => ({
                                ...curr,
                                notes: val,
                              }));
                            }}
                            placeholder="Ghi chú thêm cho QA (tuỳ chọn)..."
                            className="w-full px-2.5 py-1 text-[11px] bg-surface border border-border-hairline rounded-[var(--radius-sm)] text-ink-primary placeholder:text-ink-muted focus:outline-none focus:ring-1 focus:ring-brand-navy/35"
                          />

                          {rowNotice && (
                            <div className="text-[11px] text-brand-navy font-medium">
                              {rowNotice}
                            </div>
                          )}
                          {rowErr && (
                            <div className="text-[11px] text-status-failed font-medium">
                              {rowErr}
                            </div>
                          )}
                        </div>
                      </td>

                      {/* Actions */}
                      <td className="py-3.5 px-3.5 text-right">
                        <div className="flex flex-col items-end gap-1.5">
                          <Button
                            variant={isDirty ? 'primary' : 'outline'}
                            size="sm"
                            loading={isSaving}
                            onClick={() => handleSaveRow(sched)}
                            className="w-full justify-center"
                          >
                            {isSaving ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Save className="w-3.5 h-3.5" />
                            )}
                            <span>{isDirty ? 'Save*' : 'Save'}</span>
                          </Button>

                          {hasEv && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setPendingDeleteSchedule(sched)}
                              className="w-full justify-center text-ink-muted hover:text-status-failed"
                              title="Xóa toàn bộ minh chứng của buổi thi này"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Clear</span>
                            </Button>
                          )}

                          <div className="text-[10px] text-ink-muted text-right leading-tight mt-0.5 tabular-nums">
                            {isDirty ? (
                              <span className="text-amber-700 font-semibold">Chưa lưu DB</span>
                            ) : ev?.updatedAt ? (
                              <span className="text-status-completed font-medium">
                                Đã lưu ·{' '}
                                {new Date(ev.updatedAt).toLocaleDateString('vi-VN')}
                              </span>
                            ) : (
                              <span>Chưa có dữ liệu</span>
                            )}
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}

      {/* Paste Raw .eml Modal */}
      <ModalShell
        isOpen={Boolean(pasteModalSchedule)}
        onClose={() => setPasteModalSchedule(null)}
        title="Paste Outlook Email (.eml)"
        subtitle={
          pasteModalSchedule
            ? `${pasteModalSchedule.subjectCode} · ${pasteModalSchedule.className} · ${pasteModalSchedule.examTitle}`
            : undefined
        }
        icon={<Mail className="w-4 h-4" />}
        maxWidthClass="max-w-2xl"
        footer={
          <>
            <Button variant="outline" size="md" onClick={() => setPasteModalSchedule(null)}>
              Hủy
            </Button>
            <Button
              variant="primary"
              size="md"
              disabled={!pasteRawText.trim()}
              onClick={handleConfirmPasteEmlModal}
            >
              <Paperclip className="w-3.5 h-3.5" />
              <span>Đính kèm Email</span>
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-ink-primary mb-1">
              Tên file tham chiếu (.eml)
            </label>
            <input
              type="text"
              value={pasteFileName}
              onChange={(e) => setPasteFileName(e.target.value)}
              placeholder="vd: MDA30022_Reschedule_Approval.eml"
              className="w-full px-3 py-2 text-xs bg-surface-subtle border border-border-hairline rounded-[var(--radius-md)] text-ink-primary focus:outline-none focus:ring-2 focus:ring-brand-navy/25"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink-primary mb-1">
              Nội dung raw .eml hoặc nội dung email Outlook
            </label>
            <textarea
              rows={11}
              value={pasteRawText}
              onChange={(e) => setPasteRawText(e.target.value)}
              placeholder="Dán toàn bộ source file .eml (From / Subject / Date / Body...) vào đây..."
              className="w-full px-3 py-2 text-xs font-mono bg-surface-subtle border border-border-hairline rounded-[var(--radius-md)] text-ink-primary focus:outline-none focus:ring-2 focus:ring-brand-navy/25"
            />
          </div>
        </div>
      </ModalShell>

      {/* Email Preview Modal */}
      <ModalShell
        isOpen={Boolean(previewEmail)}
        onClose={() => setPreviewEmail(null)}
        title={previewEmail?.subject || previewEmail?.fileName || 'Email Preview'}
        subtitle={
          previewEmail
            ? `${previewEmail.fileName}${previewEmail.date ? ` · ${previewEmail.date}` : ''}`
            : undefined
        }
        icon={<Mail className="w-4 h-4" />}
        maxWidthClass="max-w-3xl"
        headerActions={
          previewEmail && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => downloadEmailEvidenceItem(previewEmail)}
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download</span>
            </Button>
          )
        }
      >
        {previewEmail && (
          <div className="space-y-3 text-xs">
            <div className="rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline p-3 space-y-1">
              <div>
                <span className="font-semibold text-ink-muted">Subject:</span>{' '}
                <span className="font-semibold text-ink-primary">{previewEmail.subject}</span>
              </div>
              {previewEmail.from && (
                <div>
                  <span className="font-semibold text-ink-muted">From:</span>{' '}
                  <span className="text-ink-primary">{previewEmail.from}</span>
                </div>
              )}
              {previewEmail.to && (
                <div>
                  <span className="font-semibold text-ink-muted">To:</span>{' '}
                  <span className="text-ink-primary">{previewEmail.to}</span>
                </div>
              )}
              {previewEmail.date && (
                <div>
                  <span className="font-semibold text-ink-muted">Date:</span>{' '}
                  <span className="text-ink-primary">{previewEmail.date}</span>
                </div>
              )}
            </div>

            <div className="rounded-[var(--radius-md)] border border-border-hairline bg-surface p-3.5 whitespace-pre-wrap leading-relaxed text-ink-primary max-h-[420px] overflow-y-auto">
              {previewEmail.bodyPreview || '(Không có nội dung text xem trước — bấm Download để mở nguyên bản trong Outlook.)'}
            </div>
          </div>
        )}
      </ModalShell>

      {/* Screenshot Lightbox Modal */}
      <ModalShell
        isOpen={Boolean(previewScreenshot)}
        onClose={() => setPreviewScreenshot(null)}
        title={previewScreenshot?.fileName || 'Screenshot'}
        subtitle={
          previewScreenshot?.addedAt
            ? `Added ${new Date(previewScreenshot.addedAt).toLocaleString('vi-VN')}`
            : undefined
        }
        icon={<ImagePlus className="w-4 h-4" />}
        maxWidthClass="max-w-4xl"
      >
        {previewScreenshot && (
          <div className="flex justify-center bg-slate-950/5 rounded-[var(--radius-md)] p-2">
            <img
              src={previewScreenshot.dataUrl}
              alt={previewScreenshot.fileName}
              className="max-h-[72vh] w-auto rounded-[var(--radius-sm)] object-contain"
            />
          </div>
        )}
      </ModalShell>

      {/* Delete Confirmation Modal */}
      <ModalShell
        isOpen={Boolean(pendingDeleteSchedule)}
        onClose={() => setPendingDeleteSchedule(null)}
        title="Xác nhận xóa minh chứng"
        subtitle={
          pendingDeleteSchedule
            ? `${pendingDeleteSchedule.subjectCode} · ${pendingDeleteSchedule.className} · ${pendingDeleteSchedule.examTitle}`
            : undefined
        }
        icon={<Trash2 className="w-4 h-4 text-status-failed" />}
        maxWidthClass="max-w-md"
        footer={
          <>
            <Button variant="outline" size="md" onClick={() => setPendingDeleteSchedule(null)}>
              Hủy
            </Button>
            <Button variant="danger" size="md" onClick={handleConfirmDeleteEvidence}>
              <Trash2 className="w-3.5 h-3.5" />
              <span>Xóa minh chứng</span>
            </Button>
          </>
        }
      >
        <p className="text-xs text-ink-secondary leading-relaxed">
          Toàn bộ file email (.eml / .msg), ảnh chụp màn hình và ghi chú của buổi thi này sẽ bị
          xóa khỏi cơ sở dữ liệu.
        </p>
      </ModalShell>

      {/* SQL Schema Modal */}
      <ModalShell
        isOpen={isSqlModalOpen}
        onClose={() => setIsSqlModalOpen(false)}
        title="Supabase SQL Schema — exam_evidences"
        subtitle="Chạy đoạn SQL này trong Supabase SQL Editor để lưu xuất nhập Exam Evidence"
        icon={<Database className="w-4 h-4" />}
        maxWidthClass="max-w-3xl"
        headerActions={
          <Button variant="outline" size="sm" onClick={handleCopySql}>
            {sqlCopied ? (
              <>
                <Check className="w-3.5 h-3.5 text-status-completed" />
                <span>Đã copy</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Copy SQL</span>
              </>
            )}
          </Button>
        }
      >
        <pre className="text-[11px] leading-relaxed font-mono bg-slate-900 text-slate-100 p-4 rounded-[var(--radius-md)] overflow-x-auto">
          {EXAM_EVIDENCES_SQL}
        </pre>
      </ModalShell>
    </div>
  );
};
