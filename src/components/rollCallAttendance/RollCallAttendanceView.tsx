import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardPaste,
  Clock,
  Copy,
  Database,
  Download,
  Eye,
  FileText,
  ImagePlus,
  Loader2,
  Mail,
  MapPin,
  Paperclip,
  RefreshCw,
  Save,
  Search,
  Trash2,
  Upload,
  User,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '../AuthGate';
import { ExamEvidenceEmailItem, ExamEvidenceScreenshot } from '../../types/examEvidence';
import { ExamScheduleTermOption } from '../../types/examSchedule';
import {
  RollCallClassRow,
  RollCallEvidenceRecord,
  RollCallSessionDay,
} from '../../types/rollCallAttendance';
import { downloadEmailEvidenceItem } from '../../services/examEvidenceService';
import {
  deleteRollCallEvidenceRecord,
  exportRollCallEvidenceSummaryCsv,
  fetchRollCallTermBundle,
  fetchRollCallTerms,
  saveRollCallEvidenceRecord,
} from '../../services/rollCallAttendanceService';
import {
  compressImageBlobToScreenshot,
  looksLikeEmlText,
  parseEmailFileToEvidenceItem,
  parseEmlText,
} from '../../utils/examEvidence/emlParser';
import { Button, EmptyState, ErrorCard, ModalShell, SectionCard, StatCard } from '../ui';

const ROLL_CALL_EVIDENCES_SQL = `-- Clean schema & RLS for public.roll_call_evidences
-- Lưu bằng chứng email (.eml/.msg) và screenshot xin điểm danh hộ theo từng ngày học của mỗi lớp & kỳ.

DROP TABLE IF EXISTS public.roll_call_evidences CASCADE;

CREATE TABLE public.roll_call_evidences (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    evidence_key TEXT NOT NULL UNIQUE,
    class_term_key TEXT NOT NULL,
    semester TEXT NOT NULL,
    year INTEGER NOT NULL,
    term_code TEXT NOT NULL,
    subject_code TEXT NOT NULL,
    subject_name TEXT NOT NULL,
    class_name TEXT NOT NULL,
    session_date TEXT NOT NULL,
    slot_label TEXT NOT NULL DEFAULT '',
    slot_count INTEGER NOT NULL DEFAULT 1,
    room TEXT NOT NULL DEFAULT '',
    lecturers TEXT NOT NULL DEFAULT '',
    attendance_status_at_save TEXT NOT NULL DEFAULT '',
    eml_items JSONB NOT NULL DEFAULT '[]'::jsonb,
    screenshots JSONB NOT NULL DEFAULT '[]'::jsonb,
    notes TEXT NOT NULL DEFAULT '',
    updated_by_email TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX idx_roll_call_evidences_term ON public.roll_call_evidences (semester, year);
CREATE INDEX idx_roll_call_evidences_term_code ON public.roll_call_evidences (term_code);
CREATE INDEX idx_roll_call_evidences_class_term_key ON public.roll_call_evidences (class_term_key);
CREATE INDEX idx_roll_call_evidences_class_date ON public.roll_call_evidences (class_name, session_date);

CREATE OR REPLACE FUNCTION public.update_roll_call_evidences_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = timezone('utc'::text, now());
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_roll_call_evidences_updated_at ON public.roll_call_evidences;
CREATE TRIGGER trg_roll_call_evidences_updated_at
    BEFORE UPDATE ON public.roll_call_evidences
    FOR EACH ROW
    EXECUTE FUNCTION public.update_roll_call_evidences_updated_at();

ALTER TABLE public.roll_call_evidences ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow read roll_call_evidences"
    ON public.roll_call_evidences FOR SELECT TO anon, authenticated USING (true);

CREATE POLICY "Allow insert roll_call_evidences"
    ON public.roll_call_evidences FOR INSERT TO anon, authenticated WITH CHECK (true);

CREATE POLICY "Allow update roll_call_evidences"
    ON public.roll_call_evidences FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Allow delete roll_call_evidences"
    ON public.roll_call_evidences FOR DELETE TO anon, authenticated USING (true);`;

function buildEmptyEvidenceRecord(
  row: RollCallClassRow,
  day: RollCallSessionDay
): RollCallEvidenceRecord {
  return {
    evidenceKey: day.evidenceKey,
    classTermKey: row.classTermKey,
    semester: row.semester,
    year: row.year,
    termCode: row.termCode,
    subjectCode: row.subjectCode,
    subjectName: row.subjectName,
    className: row.className,
    sessionDate: day.date,
    slotLabel: day.slotLabel,
    slotCount: day.slotCount,
    room: day.roomDisplay || '',
    lecturers: day.lecturerDisplay,
    attendanceStatusAtSave: day.attendanceStatusLabel,
    emlItems: [],
    screenshots: [],
    notes: '',
    isDirty: false,
  };
}

function hasAnyEvidence(record?: RollCallEvidenceRecord | null): boolean {
  if (!record) return false;
  return (
    record.emlItems.length > 0 ||
    record.screenshots.length > 0 ||
    Boolean(record.notes && record.notes.trim())
  );
}

export const RollCallAttendanceView: React.FC = () => {
  const auth = useAuth();

  const [terms, setTerms] = useState<ExamScheduleTermOption[]>([]);
  const [selectedTermKey, setSelectedTermKey] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [rollCallTableMissing, setRollCallTableMissing] = useState<boolean>(false);

  const [rows, setRows] = useState<RollCallClassRow[]>([]);
  const [evidencesByKey, setEvidencesByKey] = useState<Record<string, RollCallEvidenceRecord>>({});
  const [rawAttendanceCount, setRawAttendanceCount] = useState<number>(0);

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'proxy_evidence'>('all');
  const [expandedRowKeys, setExpandedRowKeys] = useState<Set<string>>(new Set());
  const [openUploadDayKeys, setOpenUploadDayKeys] = useState<Set<string>>(new Set());

  const [savingKeys, setSavingKeys] = useState<Set<string>>(new Set());
  const [isSavingAll, setIsSavingAll] = useState<boolean>(false);
  const [dayNotices, setDayNotices] = useState<Record<string, string>>({});
  const [dayErrors, setDayErrors] = useState<Record<string, string>>({});
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [dragOverKey, setDragOverKey] = useState<string | null>(null);

  // Modals
  const [isSqlModalOpen, setIsSqlModalOpen] = useState<boolean>(false);
  const [sqlCopied, setSqlCopied] = useState<boolean>(false);
  const [previewEmail, setPreviewEmail] = useState<ExamEvidenceEmailItem | null>(null);
  const [previewScreenshot, setPreviewScreenshot] = useState<ExamEvidenceScreenshot | null>(null);
  const [pasteModalTarget, setPasteModalTarget] = useState<{
    row: RollCallClassRow;
    day: RollCallSessionDay;
  } | null>(null);
  const [pasteRawText, setPasteRawText] = useState<string>('');
  const [pasteFileName, setPasteFileName] = useState<string>('');
  const [pendingDeleteTarget, setPendingDeleteTarget] = useState<{
    row: RollCallClassRow;
    day: RollCallSessionDay;
  } | null>(null);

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
      const list = await fetchRollCallTerms();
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
    setDayErrors({});
    setDayNotices({});
    setExpandedRowKeys(new Set());
    setOpenUploadDayKeys(new Set());
    try {
      const bundle = await fetchRollCallTermBundle(term);
      setRows(bundle.rows);
      setEvidencesByKey(bundle.evidencesByKey);
      setRollCallTableMissing(bundle.rollCallTableMissing);
      setRawAttendanceCount(bundle.rawAttendanceCount);
    } catch (err: any) {
      setLoadError(err?.message || 'Không thể tải dữ liệu Roll Call Attendance.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedTerm) {
      loadTermBundle(selectedTerm);
    }
  }, [selectedTerm, loadTermBundle]);

  const toggleExpandRow = useCallback((classTermKey: string) => {
    setExpandedRowKeys((prev) => {
      const next = new Set(prev);
      if (next.has(classTermKey)) next.delete(classTermKey);
      else next.add(classTermKey);
      return next;
    });
  }, []);

  const toggleDayUploadPanel = useCallback((evidenceKey: string) => {
    setOpenUploadDayKeys((prev) => {
      const next = new Set(prev);
      if (next.has(evidenceKey)) next.delete(evidenceKey);
      else next.add(evidenceKey);
      return next;
    });
  }, []);

  const updateDayEvidence = useCallback(
    (
      row: RollCallClassRow,
      day: RollCallSessionDay,
      updater: (current: RollCallEvidenceRecord) => RollCallEvidenceRecord
    ) => {
      setEvidencesByKey((prev) => {
        const current = prev[day.evidenceKey] || buildEmptyEvidenceRecord(row, day);
        const updated = updater(current);
        return {
          ...prev,
          [day.evidenceKey]: {
            ...updated,
            isDirty: true,
          },
        };
      });
      setDayErrors((prev) => {
        if (!prev[day.evidenceKey]) return prev;
        const copy = { ...prev };
        delete copy[day.evidenceKey];
        return copy;
      });
      setDayNotices((prev) => {
        if (!prev[day.evidenceKey]) return prev;
        const copy = { ...prev };
        delete copy[day.evidenceKey];
        return copy;
      });
    },
    []
  );

  const handleFilesAddedToDay = useCallback(
    async (row: RollCallClassRow, day: RollCallSessionDay, fileList: FileList | File[]) => {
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
        updateDayEvidence(row, day, (curr) => ({
          ...curr,
          emlItems: [...curr.emlItems, ...addedEmails],
          screenshots: [...curr.screenshots, ...addedScreenshots],
        }));
      }

      if (unsupported.length > 0) {
        setDayErrors((prev) => ({
          ...prev,
          [day.evidenceKey]: `Định dạng chưa hỗ trợ: ${unsupported.join(', ')}. Vui lòng dùng .eml, .msg hoặc ảnh (PNG/JPG).`,
        }));
      }
    },
    [updateDayEvidence]
  );

  const handlePasteIntoDay = useCallback(
    async (
      row: RollCallClassRow,
      day: RollCallSessionDay,
      e: React.ClipboardEvent<HTMLDivElement>
    ) => {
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
                name: `${row.subjectCode}_${row.className}_${day.date}_paste_${Date.now()}.png`,
              });
            }
          }
        }
      }

      if (handledFiles.length > 0 || imageBlobs.length > 0) {
        e.preventDefault();
        if (handledFiles.length > 0) {
          await handleFilesAddedToDay(row, day, handledFiles);
        }
        if (imageBlobs.length > 0) {
          const shots: ExamEvidenceScreenshot[] = [];
          for (const item of imageBlobs) {
            shots.push(await compressImageBlobToScreenshot(item.blob, item.name));
          }
          updateDayEvidence(row, day, (curr) => ({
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
            `${row.subjectCode}_${row.className}_${day.date}.eml`,
            'pasted_eml'
          );
          updateDayEvidence(row, day, (curr) => ({
            ...curr,
            emlItems: [...curr.emlItems, item],
          }));
          setDayNotices((prev) => ({
            ...prev,
            [day.evidenceKey]: `Đã nhận nội dung email "${item.subject}". Bấm Save để lưu vào DB.`,
          }));
        } else {
          setPasteModalTarget({ row, day });
          setPasteRawText(pastedText);
          setPasteFileName(`${row.subjectCode}_${row.className}_${day.date}.eml`);
        }
      }
    },
    [handleFilesAddedToDay, updateDayEvidence]
  );

  const handleConfirmPasteEmlModal = useCallback(() => {
    if (!pasteModalTarget) return;
    const raw = pasteRawText.trim();
    if (!raw) return;

    const { row, day } = pasteModalTarget;
    const cleanName = (
      pasteFileName.trim() || `${row.subjectCode}_${row.className}_${day.date}.eml`
    ).replace(/\s+/g, '_');
    const finalName = cleanName.toLowerCase().endsWith('.eml') ? cleanName : `${cleanName}.eml`;
    const parsed = parseEmlText(raw, finalName, 'pasted_eml');

    updateDayEvidence(row, day, (curr) => ({
      ...curr,
      emlItems: [...curr.emlItems, parsed],
    }));

    setPasteModalTarget(null);
    setPasteRawText('');
    setPasteFileName('');
  }, [pasteFileName, pasteModalTarget, pasteRawText, updateDayEvidence]);

  const handleSaveDay = useCallback(
    async (row: RollCallClassRow, day: RollCallSessionDay) => {
      const record = evidencesByKey[day.evidenceKey] || buildEmptyEvidenceRecord(row, day);

      setSavingKeys((prev) => new Set(prev).add(day.evidenceKey));
      setDayErrors((prev) => {
        const copy = { ...prev };
        delete copy[day.evidenceKey];
        return copy;
      });

      const res = await saveRollCallEvidenceRecord(record, day, auth.user?.email);

      setSavingKeys((prev) => {
        const next = new Set(prev);
        next.delete(day.evidenceKey);
        return next;
      });

      if (!res.success || !res.savedRecord) {
        if (res.tableMissing) {
          setRollCallTableMissing(true);
          setIsSqlModalOpen(true);
        }
        setDayErrors((prev) => ({
          ...prev,
          [day.evidenceKey]: res.error || 'Không thể lưu evidence.',
        }));
        return;
      }

      setEvidencesByKey((prev) => ({
        ...prev,
        [day.evidenceKey]: res.savedRecord!,
      }));
      showToast(
        `Đã lưu minh chứng điểm danh hộ cho ${row.className} · ngày ${day.dateDisplay}`
      );
    },
    [auth.user?.email, evidencesByKey, showToast]
  );

  // Find all dirty day entries across rows
  const dirtyEntries = useMemo(() => {
    const list: { row: RollCallClassRow; day: RollCallSessionDay; record: RollCallEvidenceRecord }[] =
      [];
    for (const row of rows) {
      for (const day of row.sessionDays) {
        const rec = evidencesByKey[day.evidenceKey];
        if (rec?.isDirty) {
          list.push({ row, day, record: rec });
        }
      }
    }
    return list;
  }, [rows, evidencesByKey]);

  const handleSaveAllDirty = useCallback(async () => {
    if (dirtyEntries.length === 0) return;
    setIsSavingAll(true);
    let savedCount = 0;
    let failedCount = 0;

    for (const item of dirtyEntries) {
      const res = await saveRollCallEvidenceRecord(item.record, item.day, auth.user?.email);
      if (res.success && res.savedRecord) {
        savedCount++;
        setEvidencesByKey((prev) => ({
          ...prev,
          [item.day.evidenceKey]: res.savedRecord!,
        }));
      } else {
        failedCount++;
        if (res.tableMissing) {
          setRollCallTableMissing(true);
          setIsSqlModalOpen(true);
        }
        setDayErrors((prev) => ({
          ...prev,
          [item.day.evidenceKey]: res.error || 'Lỗi lưu dữ liệu.',
        }));
      }
    }

    setIsSavingAll(false);
    if (savedCount > 0) {
      showToast(
        failedCount === 0
          ? `Đã lưu tất cả ${savedCount} minh chứng thay đổi.`
          : `Đã lưu ${savedCount} minh chứng (${failedCount} lỗi).`
      );
    }
  }, [auth.user?.email, dirtyEntries, showToast]);

  const handleConfirmDeleteEvidence = useCallback(async () => {
    if (!pendingDeleteTarget) return;
    const { row, day } = pendingDeleteTarget;
    setPendingDeleteTarget(null);

    setSavingKeys((prev) => new Set(prev).add(day.evidenceKey));
    const res = await deleteRollCallEvidenceRecord(day.evidenceKey, row.semester, row.year);
    setSavingKeys((prev) => {
      const next = new Set(prev);
      next.delete(day.evidenceKey);
      return next;
    });

    if (!res.success) {
      setDayErrors((prev) => ({
        ...prev,
        [day.evidenceKey]: res.error || 'Không thể xóa evidence.',
      }));
      return;
    }

    setEvidencesByKey((prev) => {
      const copy = { ...prev };
      delete copy[day.evidenceKey];
      return copy;
    });
    showToast(`Đã xóa minh chứng ngày ${day.dateDisplay} (${row.className})`);
  }, [pendingDeleteTarget, showToast]);

  const classEvidenceCountMap = useMemo(() => {
    const counts = new Map<string, { savedCount: number; dirtyCount: number }>();
    for (const ev of Object.values(evidencesByKey)) {
      if (!hasAnyEvidence(ev) && !ev.isDirty) continue;
      const entry = counts.get(ev.classTermKey) || { savedCount: 0, dirtyCount: 0 };
      if (hasAnyEvidence(ev)) entry.savedCount++;
      if (ev.isDirty) entry.dirtyCount++;
      counts.set(ev.classTermKey, entry);
    }
    return counts;
  }, [evidencesByKey]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rows.filter((row) => {
      const evStats = classEvidenceCountMap.get(row.classTermKey);
      const hasEv = Boolean(evStats && (evStats.savedCount > 0 || evStats.dirtyCount > 0));

      if (statusFilter === 'proxy_evidence' && !hasEv) return false;

      if (!q) return true;
      const dayEvTexts = row.sessionDays
        .map((d) => {
          const ev = evidencesByKey[d.evidenceKey];
          return [
            d.dateDisplay,
            d.lecturerDisplay,
            d.sessionTitles.join(' '),
            ev?.notes || '',
            ...(ev?.emlItems || []).map((e) => `${e.subject} ${e.from} ${e.fileName}`),
          ].join(' ');
        })
        .join(' ');

      const haystack = [
        row.subjectCode,
        row.subjectName,
        row.className,
        ...row.courseLecturers,
        dayEvTexts,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [rows, evidencesByKey, classEvidenceCountMap, searchQuery, statusFilter]);

  const stats = useMemo(() => {
    let totalDays = 0;
    let totalUncountedPastDays = 0;
    let totalUncountedPastSlots = 0;
    let daysWithEvidence = 0;
    let totalEmails = 0;
    let totalScreenshots = 0;

    for (const r of rows) {
      totalDays += r.sessionDays.length;
      totalUncountedPastDays += r.uncountedPastDaysCount;
      totalUncountedPastSlots += r.uncountedPastSlotsCount;
      for (const d of r.sessionDays) {
        const ev = evidencesByKey[d.evidenceKey];
        if (hasAnyEvidence(ev)) daysWithEvidence++;
        totalEmails += ev?.emlItems.length || 0;
        totalScreenshots += ev?.screenshots.length || 0;
      }
    }

    const classesWithEvidenceCount = Array.from(classEvidenceCountMap.values()).filter(
      (v) => v.savedCount > 0
    ).length;

    return {
      totalClasses: rows.length,
      totalDays,
      totalUncountedPastDays,
      totalUncountedPastSlots,
      daysWithEvidence,
      classesWithEvidenceCount,
      dirtyCount: dirtyEntries.length,
      totalEmails,
      totalScreenshots,
    };
  }, [rows, evidencesByKey, classEvidenceCountMap, dirtyEntries.length]);

  const handleCopySql = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(ROLL_CALL_EVIDENCES_SQL);
      setSqlCopied(true);
      window.setTimeout(() => setSqlCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  }, []);

  return (
    <div className="space-y-5">
      {/* Header & Term Controls */}
      <SectionCard padding="md">
        <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-[var(--radius-md)] bg-brand-navy/10 text-brand-navy border border-brand-navy/20 flex items-center justify-center shrink-0">
              <UserCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-bold text-ink-primary tracking-tight">
                  Roll Call Attendance &amp; Evidence
                </h1>
                {selectedTerm && (
                  <span className="text-xs font-mono font-semibold text-brand-navy bg-brand-navy/8 border border-brand-navy/15 px-2 py-0.5 rounded-[var(--radius-sm)]">
                    {selectedTerm.termCode}
                  </span>
                )}
              </div>
              <p className="text-xs text-ink-secondary mt-0.5">
                Liệt kê toàn bộ ngày học theo từng môn/lớp kèm giảng viên đứng lớp — lưu trữ email
                Outlook (.eml / .msg) hoặc screenshot xin điểm danh hộ để tra cứu lâu dài kể cả sau
                khi đã đồng bộ điểm danh.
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
                exportRollCallEvidenceSummaryCsv(
                  filteredRows,
                  evidencesByKey,
                  selectedTerm.termCode,
                  statusFilter === 'proxy_evidence'
                )
              }
              disabled={filteredRows.length === 0}
              title="Xuất danh sách tổng hợp ra CSV"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </Button>

            <Button
              variant={rollCallTableMissing ? 'primary' : 'outline'}
              size="md"
              onClick={() => setIsSqlModalOpen(true)}
              title="Xem SQL Schema để tạo bảng roll_call_evidences trên Supabase"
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
              placeholder="Tìm mã môn, tên môn, lớp, giảng viên, ngày học, tiêu đề email..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-surface-subtle border border-border-hairline rounded-[var(--radius-md)] text-ink-primary placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-brand-navy/25 focus:border-brand-navy"
            />
          </div>

          <div className="flex items-center gap-1 bg-surface-subtle p-1 rounded-[var(--radius-md)] border border-border-hairline self-start sm:self-auto">
            {(
              [
                { id: 'all', label: `Tất cả (${stats.totalClasses})` },
                { id: 'proxy_evidence', label: `Điểm danh hộ (${stats.classesWithEvidenceCount})` },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setStatusFilter(opt.id)}
                className={`px-3 py-1 text-[11px] font-semibold rounded-[var(--radius-sm)] transition-colors cursor-pointer ${
                  statusFilter === opt.id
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
        <div className="flex items-center gap-2 px-4 py-2.5 rounded-[var(--radius-md)] bg-status-completed-bg border border-status-completed-border text-status-completed text-xs font-medium">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Missing / Outdated Table Warning */}
      {rollCallTableMissing && (
        <div className="rounded-[var(--radius-md)] border border-amber-300 bg-amber-50/90 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-900">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold">
                Bảng public.roll_call_evidences chưa được tạo hoặc cần cập nhật schema trên Supabase
              </div>
              <p className="text-amber-800 mt-0.5">
                Mở <strong>SQL Schema</strong> và chạy lại đoạn SQL tạo bảng mới để lưu trữ minh
                chứng điểm danh hộ lên Supabase.
              </p>
            </div>
          </div>
          <Button variant="outline" size="sm" onClick={() => setIsSqlModalOpen(true)}>
            <Database className="w-3.5 h-3.5" />
            <span>Mở SQL Schema</span>
          </Button>
        </div>
      )}

      {/* Info if attendance table has 0 rows for selected term */}
      {!isLoading && rows.length > 0 && rawAttendanceCount === 0 && (
        <div className="rounded-[var(--radius-md)] border border-sky-200 bg-sky-50/75 px-4 py-2.5 flex items-center gap-2.5 text-xs text-sky-900">
          <AlertTriangle className="w-4 h-4 text-sky-600 shrink-0" />
          <span>
            Kỳ <strong>{selectedTerm?.termCode}</strong> chưa có dữ liệu điểm danh trong bảng{' '}
            <code className="font-mono">attendance</code> — danh sách buổi học đang hiển thị toàn bộ
            lịch từ <code className="font-mono">sched_list</code> kèm giảng viên đứng lớp.
          </span>
        </div>
      )}

      {loadError && <ErrorCard title="Lỗi tải dữ liệu" message={loadError} />}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <StatCard
          label="Classes in Term"
          value={stats.totalClasses}
          sublabel={selectedTerm ? `Kỳ ${selectedTerm.termCode}` : '—'}
          icon={<FileText className="w-4 h-4" />}
        />
        <StatCard
          label="Total Study Days"
          value={stats.totalDays}
          sublabel={
            stats.totalUncountedPastDays > 0
              ? `${stats.totalUncountedPastDays} ngày (${stats.totalUncountedPastSlots} slots) chưa điểm danh`
              : 'Đã điểm danh đủ đến nay'
          }
          accent={stats.totalUncountedPastDays > 0 ? 'warning' : 'neutral'}
          icon={<Calendar className="w-4 h-4" />}
        />
        <StatCard
          label="Điểm danh hộ"
          value={stats.daysWithEvidence}
          sublabel={`${stats.totalEmails} mail · ${stats.totalScreenshots} ảnh`}
          accent="completed"
          icon={<CheckCircle2 className="w-4 h-4" />}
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
            <span>
              Đang tải toàn bộ lịch học (sched_list) &amp; trạng thái điểm danh (attendance) cho kỳ{' '}
              {selectedTerm?.termCode || '…'}
            </span>
          </div>
        </SectionCard>
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<UserCheck className="w-6 h-6 text-ink-muted" />}
          title={`Không có dữ liệu môn học trong kỳ ${selectedTerm?.termCode || ''}`}
          description="Thử chọn kỳ học khác hoặc kiểm tra dữ liệu bảng course_list / sched_list trên Supabase."
        />
      ) : filteredRows.length === 0 ? (
        <EmptyState
          icon={<Search className="w-6 h-6 text-ink-muted" />}
          title="Không tìm thấy lớp phù hợp"
          description={
            statusFilter === 'proxy_evidence'
              ? 'Chưa có lớp nào được đính kèm minh chứng điểm danh hộ trong kỳ này.'
              : 'Thử thay đổi từ khóa tìm kiếm.'
          }
        />
      ) : (
        <SectionCard padding="none" className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[820px]">
              <thead>
                <tr className="border-b border-border-hairline bg-surface-subtle/80 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  <th className="py-3 px-3 w-20 text-center">No.</th>
                  <th className="py-3 px-3.5 w-[150px]">Subject code</th>
                  <th className="py-3 px-3.5 min-w-[260px]">Subject name</th>
                  <th className="py-3 px-3.5 w-[270px]">Class name</th>
                  <th className="py-3 px-3.5 w-[200px] text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-hairline text-xs">
                {filteredRows.map((row, index) => {
                  const isExpanded = expandedRowKeys.has(row.classTermKey);
                  const evStats = classEvidenceCountMap.get(row.classTermKey);

                  return (
                    <React.Fragment key={row.classTermKey}>
                      <tr
                        onClick={() => toggleExpandRow(row.classTermKey)}
                        className={`align-top transition-colors cursor-pointer ${
                          evStats?.dirtyCount
                            ? 'bg-amber-50/35 hover:bg-amber-50/60'
                            : 'hover:bg-surface-subtle/50'
                        }`}
                      >
                        {/* Expand Arrow + No. */}
                        <td className="py-3.5 px-3 text-center">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleExpandRow(row.classTermKey);
                              }}
                              aria-expanded={isExpanded}
                              title={
                                isExpanded
                                  ? 'Thu gọn danh sách buổi học'
                                  : `Xem ${row.sessionDays.length} buổi học`
                              }
                              className="p-1 rounded-[var(--radius-sm)] text-ink-secondary hover:text-ink-primary hover:bg-surface-subtle transition-colors cursor-pointer"
                            >
                              {isExpanded ? (
                                <ChevronDown className="w-4 h-4 text-brand-navy" />
                              ) : (
                                <ChevronRight className="w-4 h-4" />
                              )}
                            </button>
                            <span className="font-mono tabular-nums text-ink-muted font-semibold min-w-[20px] text-center">
                              {index + 1}
                            </span>
                          </div>
                        </td>

                        {/* Subject code */}
                        <td className="py-3.5 px-3.5">
                          <div className="font-mono font-bold text-brand-navy text-[12px]">
                            {row.subjectCode}
                          </div>
                          {row.half && row.half !== 'Không chia Half' && (
                            <div className="text-[10px] text-ink-muted mt-0.5">{row.half}</div>
                          )}
                        </td>

                        {/* Subject name */}
                        <td className="py-3.5 px-3.5">
                          <div className="font-medium text-ink-primary leading-snug">
                            {row.subjectName}
                          </div>
                          {row.courseLecturers.length > 0 && (
                            <div className="text-[11px] text-ink-muted mt-1">
                              GV: {row.courseLecturers.join(', ')}
                            </div>
                          )}
                        </td>

                        {/* Class name + Summary */}
                        <td className="py-3.5 px-3.5">
                          <div className="font-mono font-bold text-ink-primary">
                            {row.className}
                          </div>
                          <div className="mt-1 text-[11px] leading-snug space-y-0.5">
                            {row.uncountedPastDaysCount > 0 ? (
                              <div className="font-semibold text-status-warning">
                                Có {row.uncountedPastDaysCount} ngày ({row.uncountedPastSlotsCount}{' '}
                                {row.uncountedPastSlotsCount > 1 ? 'slots' : 'slot'}) chưa điểm danh
                              </div>
                            ) : (
                              <div className="font-medium text-status-completed">
                                {row.sessionDays.length} ngày học · Đã điểm danh đủ
                              </div>
                            )}
                            <div className="text-[10px] text-ink-muted font-mono tabular-nums">
                              {row.countedSessions}/{row.totalSchedSessions} buổi đã điểm danh
                            </div>
                            {evStats && evStats.savedCount > 0 && (
                              <div className="text-[10px] text-status-completed font-semibold">
                                Đã lưu {evStats.savedCount} minh chứng điểm danh hộ
                              </div>
                            )}
                            {evStats && evStats.dirtyCount > 0 && (
                              <div className="text-[10px] text-amber-700 font-semibold">
                                {evStats.dirtyCount} thay đổi chưa lưu DB
                              </div>
                            )}
                          </div>
                        </td>

                        {/* Actions */}
                        <td className="py-3.5 px-3.5 text-right">
                          <Button
                            variant={isExpanded ? 'navy' : 'outline'}
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleExpandRow(row.classTermKey);
                            }}
                          >
                            {isExpanded ? (
                              <>
                                <ChevronDown className="w-3.5 h-3.5" />
                                <span>Thu gọn</span>
                              </>
                            ) : (
                              <>
                                <ChevronRight className="w-3.5 h-3.5" />
                                <span>Xem ({row.sessionDays.length} ngày)</span>
                              </>
                            )}
                          </Button>
                        </td>
                      </tr>

                      {/* Expanded Sub-table: Danh sách buổi học */}
                      {isExpanded && (
                        <tr className="bg-surface-subtle/65">
                          <td colSpan={5} className="px-6 py-4 border-t border-border-hairline">
                            <div className="space-y-2.5">
                              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                <div className="font-semibold text-ink-primary flex items-center gap-2">
                                  <Calendar className="w-3.5 h-3.5 text-brand-red" />
                                  <span>
                                    Danh sách buổi học — {row.subjectCode} ({row.subjectName}) ·{' '}
                                    {row.className}
                                  </span>
                                </div>
                                <span className="text-[11px] text-ink-muted font-mono tabular-nums">
                                  Tổng {row.sessionDays.length} ngày học ({row.countedSessions}/
                                  {row.totalSchedSessions} buổi đã điểm danh
                                  {row.uncountedPastDaysCount > 0
                                    ? ` · ${row.uncountedPastDaysCount} ngày (${row.uncountedPastSlotsCount} slots) chưa điểm danh`
                                    : ''}
                                  )
                                </span>
                              </div>

                              {row.sessionDays.length === 0 ? (
                                <div className="bg-surface rounded-[var(--radius-md)] border border-border-hairline px-4 py-3 text-xs text-ink-muted">
                                  Chưa có lịch buổi học nào trong bảng sched_list / attendance cho
                                  lớp này.
                                </div>
                              ) : (
                                <div className="bg-surface rounded-[var(--radius-md)] border border-border-hairline overflow-x-auto">
                                  <table className="w-full text-[11px] text-left border-collapse">
                                    <thead className="bg-surface-subtle/80 border-b border-border-hairline text-ink-secondary font-semibold">
                                      <tr>
                                        <th className="py-2.5 px-3 w-12 text-center">STT</th>
                                        <th className="py-2.5 px-3 whitespace-nowrap">Ngày học</th>
                                        <th className="py-2.5 px-3 whitespace-nowrap">Slot</th>
                                        <th className="py-2.5 px-3 whitespace-nowrap">Phòng</th>
                                        <th className="py-2.5 px-3 min-w-[170px]">
                                          Giảng viên đứng lớp
                                        </th>
                                        <th className="py-2.5 px-3 min-w-[190px]">
                                          Nội dung buổi học
                                        </th>
                                        <th className="py-2.5 px-3 whitespace-nowrap">
                                          Trạng thái điểm danh
                                        </th>
                                        <th className="py-2.5 px-3 w-[170px] text-right whitespace-nowrap">
                                          Điểm danh hộ
                                        </th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border-hairline/70">
                                      {row.sessionDays.map((day, dIdx) => {
                                        const ev =
                                          evidencesByKey[day.evidenceKey] ||
                                          buildEmptyEvidenceRecord(row, day);
                                        const isDirty = Boolean(ev.isDirty);
                                        const hasEv = hasAnyEvidence(ev);
                                        const isUploadOpen =
                                          openUploadDayKeys.has(day.evidenceKey) || isDirty;
                                        const isSaving = savingKeys.has(day.evidenceKey);
                                        const isDragOver = dragOverKey === day.evidenceKey;
                                        const totalAttachments =
                                          ev.emlItems.length + ev.screenshots.length;
                                        const dayErr = dayErrors[day.evidenceKey];
                                        const dayNotice = dayNotices[day.evidenceKey];

                                        const statusClass =
                                          day.attendanceState === 'taken'
                                            ? 'text-status-completed font-semibold'
                                            : day.attendanceState === 'uncounted'
                                            ? 'text-amber-700 font-semibold'
                                            : day.attendanceState === 'future'
                                            ? 'text-sky-700 font-medium'
                                            : 'text-ink-muted font-medium';

                                        return (
                                          <React.Fragment key={day.evidenceKey}>
                                            <tr
                                              className={`align-top transition-colors ${
                                                isUploadOpen
                                                  ? 'bg-brand-navy/3'
                                                  : hasEv
                                                  ? 'bg-emerald-50/25 hover:bg-emerald-50/45'
                                                  : 'hover:bg-surface-subtle/40'
                                              }`}
                                            >
                                              <td className="py-2.5 px-3 text-center font-mono tabular-nums text-ink-muted">
                                                {dIdx + 1}
                                              </td>
                                              <td className="py-2.5 px-3 font-mono tabular-nums font-semibold text-ink-primary whitespace-nowrap">
                                                {day.dayOfWeek ? `${day.dayOfWeek}, ` : ''}
                                                {day.dateDisplay}
                                              </td>
                                              <td className="py-2.5 px-3 whitespace-nowrap">
                                                <span className="inline-flex items-center gap-1 font-mono font-semibold text-ink-primary">
                                                  <Clock className="w-3 h-3 text-ink-muted shrink-0" />
                                                  <span>{day.slotLabel}</span>
                                                </span>
                                              </td>
                                              <td className="py-2.5 px-3 font-mono text-ink-secondary whitespace-nowrap">
                                                {day.roomDisplay ? (
                                                  <span className="inline-flex items-center gap-1">
                                                    <MapPin className="w-3 h-3 text-ink-muted shrink-0" />
                                                    <span>{day.roomDisplay}</span>
                                                  </span>
                                                ) : (
                                                  '—'
                                                )}
                                              </td>
                                              <td className="py-2.5 px-3 text-ink-primary font-medium">
                                                <span className="inline-flex items-center gap-1">
                                                  <User className="w-3 h-3 text-brand-navy shrink-0" />
                                                  <span>{day.lecturerDisplay}</span>
                                                </span>
                                              </td>
                                              <td className="py-2.5 px-3 text-ink-secondary">
                                                <div>{day.sessionTitleDisplay}</div>
                                                {day.sessionTitles.length > 1 && (
                                                  <div
                                                    className="text-[10px] text-ink-muted mt-0.5"
                                                    title={day.sessionTitles.join(' | ')}
                                                  >
                                                    +{day.sessionTitles.length - 1} buổi cùng ngày
                                                  </div>
                                                )}
                                              </td>
                                              <td className="py-2.5 px-3 whitespace-nowrap">
                                                <span className={statusClass}>
                                                  {day.attendanceStatusLabel}
                                                </span>
                                                {day.attendanceNote && (
                                                  <div className="text-[10px] text-ink-muted mt-0.5">
                                                    {day.attendanceNote}
                                                  </div>
                                                )}
                                              </td>
                                              <td className="py-2.5 px-3 text-right whitespace-nowrap">
                                                <Button
                                                  variant={isUploadOpen ? 'navy' : 'outline'}
                                                  size="sm"
                                                  onClick={() =>
                                                    toggleDayUploadPanel(day.evidenceKey)
                                                  }
                                                  className={
                                                    hasEv && !isUploadOpen
                                                      ? 'border-status-completed-border text-status-completed bg-status-completed-bg/60'
                                                      : ''
                                                  }
                                                >
                                                  <Mail className="w-3 h-3" />
                                                  <span>
                                                    {totalAttachments > 0
                                                      ? `Điểm danh hộ (${totalAttachments})`
                                                      : hasEv
                                                      ? 'Điểm danh hộ (Note)'
                                                      : 'Điểm danh hộ'}
                                                  </span>
                                                  {isUploadOpen ? (
                                                    <ChevronDown className="w-3 h-3" />
                                                  ) : (
                                                    <ChevronRight className="w-3 h-3" />
                                                  )}
                                                </Button>
                                              </td>
                                            </tr>

                                            {/* Inline Upload Space per Day */}
                                            {isUploadOpen && (
                                              <tr className="bg-surface-subtle/35">
                                                <td
                                                  colSpan={8}
                                                  className="px-4 py-3 border-t border-dashed border-border-hairline"
                                                >
                                                  <div
                                                    onDragOver={(e) => {
                                                      e.preventDefault();
                                                      if (dragOverKey !== day.evidenceKey) {
                                                        setDragOverKey(day.evidenceKey);
                                                      }
                                                    }}
                                                    onDragLeave={() => {
                                                      if (dragOverKey === day.evidenceKey) {
                                                        setDragOverKey(null);
                                                      }
                                                    }}
                                                    onDrop={(e) => {
                                                      e.preventDefault();
                                                      setDragOverKey(null);
                                                      if (e.dataTransfer.files?.length) {
                                                        handleFilesAddedToDay(
                                                          row,
                                                          day,
                                                          e.dataTransfer.files
                                                        );
                                                      }
                                                    }}
                                                    className={`rounded-[var(--radius-md)] border p-3 transition-colors space-y-2.5 bg-surface ${
                                                      isDragOver
                                                        ? 'border-brand-navy bg-brand-navy/5'
                                                        : 'border-border-hairline'
                                                    }`}
                                                  >
                                                    <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                                                      <div className="flex-1 space-y-2">
                                                        {/* Controls Row */}
                                                        <div className="flex flex-wrap items-center gap-1.5">
                                                          <input
                                                            ref={(el) => {
                                                              emlInputRefs.current[
                                                                day.evidenceKey
                                                              ] = el;
                                                            }}
                                                            type="file"
                                                            accept=".eml,.msg,message/rfc822"
                                                            multiple
                                                            className="hidden"
                                                            onChange={(e) => {
                                                              if (e.target.files?.length) {
                                                                handleFilesAddedToDay(
                                                                  row,
                                                                  day,
                                                                  e.target.files
                                                                );
                                                                e.target.value = '';
                                                              }
                                                            }}
                                                          />
                                                          <input
                                                            ref={(el) => {
                                                              imgInputRefs.current[
                                                                day.evidenceKey
                                                              ] = el;
                                                            }}
                                                            type="file"
                                                            accept="image/*"
                                                            multiple
                                                            className="hidden"
                                                            onChange={(e) => {
                                                              if (e.target.files?.length) {
                                                                handleFilesAddedToDay(
                                                                  row,
                                                                  day,
                                                                  e.target.files
                                                                );
                                                                e.target.value = '';
                                                              }
                                                            }}
                                                          />

                                                          <Button
                                                            variant="outline"
                                                            size="sm"
                                                            onClick={() =>
                                                              emlInputRefs.current[
                                                                day.evidenceKey
                                                              ]?.click()
                                                            }
                                                            title="Tải file Outlook .eml hoặc .msg từ máy"
                                                          >
                                                            <Upload className="w-3 h-3 text-brand-navy" />
                                                            <span>Upload .eml/.msg</span>
                                                          </Button>

                                                          <Button
                                                            variant="outline"
                                                            size="sm"
                                                            onClick={() => {
                                                              setPasteModalTarget({ row, day });
                                                              setPasteRawText('');
                                                              setPasteFileName(
                                                                `${row.subjectCode}_${row.className}_${day.date}.eml`
                                                              );
                                                            }}
                                                            title="Dán nội dung nguồn email .eml"
                                                          >
                                                            <Mail className="w-3 h-3 text-ink-secondary" />
                                                            <span>Paste .eml</span>
                                                          </Button>

                                                          <Button
                                                            variant="outline"
                                                            size="sm"
                                                            onClick={() =>
                                                              imgInputRefs.current[
                                                                day.evidenceKey
                                                              ]?.click()
                                                            }
                                                            title="Chọn ảnh chụp màn hình từ máy"
                                                          >
                                                            <ImagePlus className="w-3 h-3 text-emerald-700" />
                                                            <span>Upload Ảnh</span>
                                                          </Button>

                                                          <div
                                                            tabIndex={0}
                                                            role="textbox"
                                                            aria-label={`Dán screenshot hoặc email cho ngày ${day.dateDisplay}`}
                                                            onPaste={(e) =>
                                                              handlePasteIntoDay(row, day, e)
                                                            }
                                                            className="flex-1 min-w-[210px] px-2.5 py-1.5 rounded-[var(--radius-sm)] border border-dashed border-slate-300 bg-surface-subtle/50 text-[11px] text-ink-muted hover:border-brand-navy/60 focus:border-brand-navy focus:ring-2 focus:ring-brand-navy/20 focus:outline-none flex items-center gap-1.5 cursor-text select-none"
                                                            title="Click vào ô này rồi bấm Ctrl+V (hoặc Cmd+V) để dán ảnh screenshot / nội dung .eml / file từ clipboard"
                                                          >
                                                            <ClipboardPaste className="w-3.5 h-3.5 shrink-0 text-brand-navy" />
                                                            <span className="truncate">
                                                              Click &amp; Ctrl+V (ảnh / .eml)
                                                            </span>
                                                          </div>
                                                        </div>

                                                        {/* Attached Outlook Mail Items */}
                                                        {ev.emlItems.length > 0 && (
                                                          <div className="space-y-1.5">
                                                            {ev.emlItems.map((mail) => (
                                                              <div
                                                                key={mail.id}
                                                                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[var(--radius-sm)] bg-surface-subtle/60 border border-border-hairline"
                                                              >
                                                                <button
                                                                  type="button"
                                                                  onClick={() =>
                                                                    setPreviewEmail(mail)
                                                                  }
                                                                  className="flex items-center gap-2 min-w-0 text-left flex-1 cursor-pointer group"
                                                                  title="Xem nội dung email"
                                                                >
                                                                  <Mail className="w-4 h-4 text-slate-500 shrink-0 group-hover:text-brand-navy" />
                                                                  <div className="min-w-0 flex-1">
                                                                    <div className="font-medium text-ink-primary truncate group-hover:text-brand-navy">
                                                                      {mail.subject ||
                                                                        mail.fileName}
                                                                    </div>
                                                                    <div className="text-[10px] text-ink-muted truncate">
                                                                      {mail.fileType === 'msg'
                                                                        ? 'Outlook Item (.msg)'
                                                                        : 'Outlook Email (.eml)'}
                                                                      {mail.from
                                                                        ? ` · ${mail.from}`
                                                                        : ''}
                                                                      {mail.date
                                                                        ? ` · ${mail.date}`
                                                                        : ''}
                                                                    </div>
                                                                  </div>
                                                                </button>

                                                                <div className="flex items-center gap-1 shrink-0">
                                                                  <button
                                                                    type="button"
                                                                    onClick={() =>
                                                                      setPreviewEmail(mail)
                                                                    }
                                                                    className="p-1 rounded hover:bg-surface text-ink-muted hover:text-ink-primary cursor-pointer"
                                                                    title="Xem trước nội dung"
                                                                  >
                                                                    <Eye className="w-3.5 h-3.5" />
                                                                  </button>
                                                                  <button
                                                                    type="button"
                                                                    onClick={() =>
                                                                      downloadEmailEvidenceItem(mail)
                                                                    }
                                                                    className="p-1 rounded hover:bg-surface text-ink-muted hover:text-brand-navy cursor-pointer"
                                                                    title="Tải file email về máy"
                                                                  >
                                                                    <Download className="w-3.5 h-3.5" />
                                                                  </button>
                                                                  <button
                                                                    type="button"
                                                                    onClick={() =>
                                                                      updateDayEvidence(
                                                                        row,
                                                                        day,
                                                                        (curr) => ({
                                                                          ...curr,
                                                                          emlItems:
                                                                            curr.emlItems.filter(
                                                                              (x) =>
                                                                                x.id !== mail.id
                                                                            ),
                                                                        })
                                                                      )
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
                                                        {ev.screenshots.length > 0 && (
                                                          <div className="flex flex-wrap gap-2">
                                                            {ev.screenshots.map((shot) => (
                                                              <div
                                                                key={shot.id}
                                                                className="relative group rounded-[var(--radius-sm)] border border-border-hairline bg-surface overflow-hidden"
                                                              >
                                                                <button
                                                                  type="button"
                                                                  onClick={() =>
                                                                    setPreviewScreenshot(shot)
                                                                  }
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
                                                                    updateDayEvidence(
                                                                      row,
                                                                      day,
                                                                      (curr) => ({
                                                                        ...curr,
                                                                        screenshots:
                                                                          curr.screenshots.filter(
                                                                            (x) => x.id !== shot.id
                                                                          ),
                                                                      })
                                                                    )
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
                                                          value={ev.notes || ''}
                                                          onChange={(e) => {
                                                            const val = e.target.value;
                                                            updateDayEvidence(row, day, (curr) => ({
                                                              ...curr,
                                                              notes: val,
                                                            }));
                                                          }}
                                                          placeholder="Ghi chú ngày xin điểm danh hộ / lý do (tuỳ chọn)..."
                                                          className="w-full px-2.5 py-1.5 text-[11px] bg-surface border border-border-hairline rounded-[var(--radius-sm)] text-ink-primary placeholder:text-ink-muted focus:outline-none focus:ring-1 focus:ring-brand-navy/35"
                                                        />

                                                        {dayNotice && (
                                                          <div className="text-[11px] text-brand-navy font-medium">
                                                            {dayNotice}
                                                          </div>
                                                        )}
                                                        {dayErr && (
                                                          <div className="text-[11px] text-status-failed font-medium">
                                                            {dayErr}
                                                          </div>
                                                        )}
                                                      </div>

                                                      {/* Save / Clear controls for this day */}
                                                      <div className="flex lg:flex-col items-center lg:items-end justify-end gap-1.5 shrink-0 lg:w-[125px]">
                                                        <Button
                                                          variant={isDirty ? 'primary' : 'outline'}
                                                          size="sm"
                                                          loading={isSaving}
                                                          onClick={() => handleSaveDay(row, day)}
                                                          className="lg:w-full justify-center"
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
                                                            onClick={() =>
                                                              setPendingDeleteTarget({ row, day })
                                                            }
                                                            className="lg:w-full justify-center text-ink-muted hover:text-status-failed"
                                                            title="Xóa toàn bộ minh chứng của ngày này"
                                                          >
                                                            <Trash2 className="w-3.5 h-3.5" />
                                                            <span>Clear</span>
                                                          </Button>
                                                        )}

                                                        <div className="text-[10px] text-ink-muted text-right leading-tight tabular-nums">
                                                          {isDirty ? (
                                                            <span className="text-amber-700 font-semibold">
                                                              Chưa lưu DB
                                                            </span>
                                                          ) : ev.updatedAt ? (
                                                            <span className="text-status-completed font-medium">
                                                              Đã lưu ·{' '}
                                                              {new Date(
                                                                ev.updatedAt
                                                              ).toLocaleDateString('vi-VN')}
                                                            </span>
                                                          ) : (
                                                            <span>Chưa có dữ liệu</span>
                                                          )}
                                                        </div>
                                                      </div>
                                                    </div>
                                                  </div>
                                                </td>
                                              </tr>
                                            )}
                                          </React.Fragment>
                                        );
                                      })}
                                    </tbody>
                                  </table>
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}

      {/* Paste Raw .eml Modal */}
      <ModalShell
        isOpen={Boolean(pasteModalTarget)}
        onClose={() => setPasteModalTarget(null)}
        title="Paste Outlook Email (.eml)"
        subtitle={
          pasteModalTarget
            ? `${pasteModalTarget.row.subjectCode} · ${pasteModalTarget.row.className} · ${pasteModalTarget.day.dateDisplay} (${pasteModalTarget.day.slotLabel})`
            : undefined
        }
        icon={<Mail className="w-4 h-4" />}
        maxWidthClass="max-w-2xl"
        footer={
          <>
            <Button variant="outline" size="md" onClick={() => setPasteModalTarget(null)}>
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
              placeholder="vd: EGC-2_EGC2.2_Xin_Diem_Danh_Ho.eml"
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
              {previewEmail.bodyPreview ||
                '(Không có nội dung text xem trước — bấm Download để mở nguyên bản trong Outlook.)'}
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
        isOpen={Boolean(pendingDeleteTarget)}
        onClose={() => setPendingDeleteTarget(null)}
        title="Xác nhận xóa minh chứng điểm danh hộ"
        subtitle={
          pendingDeleteTarget
            ? `${pendingDeleteTarget.row.subjectCode} · ${pendingDeleteTarget.row.className} · ${pendingDeleteTarget.day.dateDisplay}`
            : undefined
        }
        icon={<Trash2 className="w-4 h-4 text-status-failed" />}
        maxWidthClass="max-w-md"
        footer={
          <>
            <Button variant="outline" size="md" onClick={() => setPendingDeleteTarget(null)}>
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
          Toàn bộ file email (.eml / .msg), ảnh chụp màn hình và ghi chú xin điểm danh hộ của ngày{' '}
          <strong>{pendingDeleteTarget?.day.dateDisplay}</strong> sẽ bị xóa khỏi cơ sở dữ liệu.
        </p>
      </ModalShell>

      {/* SQL Schema Modal */}
      <ModalShell
        isOpen={isSqlModalOpen}
        onClose={() => setIsSqlModalOpen(false)}
        title="Supabase SQL Schema — roll_call_evidences"
        subtitle="Chạy đoạn SQL này trong Supabase SQL Editor để build lại bảng roll_call_evidences chuẩn"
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
          {ROLL_CALL_EVIDENCES_SQL}
        </pre>
      </ModalShell>
    </div>
  );
};
