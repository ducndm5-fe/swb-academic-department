import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Copy,
  Database,
  Download,
  FileText,
  ImagePlus,
  Loader2,
  Mail,
  Paperclip,
  RefreshCw,
  Save,
  Search,
  Trash2,
  UserCheck,
  UserPlus,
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
  getReadableEmailPlainText,
  looksLikeEmlText,
  parseEmailFileToEvidenceItem,
  parseEmlText,
} from '../../utils/examEvidence/emlParser';
import { Button, EmptyState, ErrorCard, ModalShell, SectionCard, StatCard } from '../ui';
import {
  ClassDetailPanel,
  computeClassAttendanceStats,
  hasAnyRollCallEvidence,
} from './ClassDetailPanel';

const ROLL_CALL_MARKUP_MIGRATION_SQL = `-- Migration nhanh (giữ nguyên toàn bộ dữ liệu cũ trên Supabase):
ALTER TABLE public.roll_call_evidences
ADD COLUMN IF NOT EXISTS is_student_markup BOOLEAN NOT NULL DEFAULT false;`;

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
    is_student_markup BOOLEAN NOT NULL DEFAULT false,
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
    isStudentMarkup: false,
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
  const [statusFilter, setStatusFilter] = useState<'all' | 'missing' | 'proxy_evidence' | 'markup'>(
    'all'
  );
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
  const [migrationCopied, setMigrationCopied] = useState<boolean>(false);
  const [previewEmail, setPreviewEmail] = useState<ExamEvidenceEmailItem | null>(null);
  const [emailPreviewMode, setEmailPreviewMode] = useState<'plain' | 'raw'>('plain');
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

  const classStatsMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof computeClassAttendanceStats>>();
    for (const r of rows) {
      map.set(r.classTermKey, computeClassAttendanceStats(r, evidencesByKey));
    }
    return map;
  }, [rows, evidencesByKey]);

  const classEvidenceCountMap = useMemo(() => {
    const counts = new Map<
      string,
      { savedCount: number; proxySavedCount: number; markupSavedCount: number; dirtyCount: number }
    >();
    for (const ev of Object.values(evidencesByKey)) {
      if (!hasAnyEvidence(ev) && !ev.isDirty) continue;
      const entry = counts.get(ev.classTermKey) || {
        savedCount: 0,
        proxySavedCount: 0,
        markupSavedCount: 0,
        dirtyCount: 0,
      };
      if (hasAnyEvidence(ev)) {
        entry.savedCount++;
        if (ev.isStudentMarkup) entry.markupSavedCount++;
        else entry.proxySavedCount++;
      }
      if (ev.isDirty) entry.dirtyCount++;
      counts.set(ev.classTermKey, entry);
    }
    return counts;
  }, [evidencesByKey]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rows.filter((row) => {
      const evStats = classEvidenceCountMap.get(row.classTermKey);
      const cs = classStatsMap.get(row.classTermKey);
      const hasProxyEv = Boolean(
        (evStats && evStats.proxySavedCount > 0) || (cs && cs.proxyDays > 0)
      );
      const hasMarkupEv = Boolean(
        (evStats && evStats.markupSavedCount > 0) || (cs && cs.markupDays > 0)
      );

      if (statusFilter === 'proxy_evidence' && !hasProxyEv) return false;
      if (statusFilter === 'markup' && !hasMarkupEv) return false;
      if (statusFilter === 'missing' && row.uncountedPastDaysCount === 0) return false;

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
  }, [rows, evidencesByKey, classEvidenceCountMap, classStatsMap, searchQuery, statusFilter]);

  const expandAllRows = useCallback(() => {
    setExpandedRowKeys(new Set(filteredRows.map((r) => r.classTermKey)));
  }, [filteredRows]);

  const collapseAllRows = useCallback(() => {
    setExpandedRowKeys(new Set());
  }, []);

  const areAllFilteredExpanded =
    filteredRows.length > 0 && filteredRows.every((r) => expandedRowKeys.has(r.classTermKey));
  const areAnyExpanded = expandedRowKeys.size > 0;

  const stats = useMemo(() => {
    let totalDays = 0;
    let totalSlots = 0;
    let totalUncountedPastDays = 0;
    let totalUncountedPastSlots = 0;
    let classesWithMissingCount = 0;
    let daysWithEvidence = 0;
    let proxySlots = 0;
    let markupDays = 0;
    let markupSlots = 0;
    let markupEmails = 0;
    let markupScreenshots = 0;
    let totalEmails = 0;
    let totalScreenshots = 0;

    for (const r of rows) {
      const cs = classStatsMap.get(r.classTermKey);
      if (cs) {
        totalDays += cs.totalDays;
        totalSlots += cs.totalSlots;
        totalUncountedPastDays += cs.uncountedDays;
        totalUncountedPastSlots += cs.uncountedSlots;
        if (cs.uncountedDays > 0) classesWithMissingCount++;
        daysWithEvidence += cs.proxyDays;
        proxySlots += cs.proxySlots;
        markupDays += cs.markupDays;
        markupSlots += cs.markupSlots;
        markupEmails += cs.markupEmails;
        markupScreenshots += cs.markupScreenshots;
        totalEmails += cs.proxyEmails;
        totalScreenshots += cs.proxyScreenshots;
      }
    }

    const classesWithEvidenceCount = Array.from(classEvidenceCountMap.values()).filter(
      (v) => v.proxySavedCount > 0
    ).length;
    const classesWithMarkupCount = Array.from(classEvidenceCountMap.values()).filter(
      (v) => v.markupSavedCount > 0
    ).length;

    const proxySlotPct =
      totalSlots > 0 ? Math.round((proxySlots / totalSlots) * 1000) / 10 : 0;

    return {
      totalClasses: rows.length,
      classesWithMissingCount,
      totalDays,
      totalSlots,
      totalUncountedPastDays,
      totalUncountedPastSlots,
      daysWithEvidence,
      proxySlots,
      proxySlotPct,
      markupDays,
      markupSlots,
      markupEmails,
      markupScreenshots,
      classesWithEvidenceCount,
      classesWithMarkupCount,
      dirtyCount: dirtyEntries.length,
      totalEmails,
      totalScreenshots,
    };
  }, [rows, classStatsMap, classEvidenceCountMap, dirtyEntries.length]);

  const handleCopySql = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(ROLL_CALL_EVIDENCES_SQL);
      setSqlCopied(true);
      window.setTimeout(() => setSqlCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  }, []);

  const handleCopyMigrationSql = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(ROLL_CALL_MARKUP_MIGRATION_SQL);
      setMigrationCopied(true);
      window.setTimeout(() => setMigrationCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  }, []);

  return (
    <div className="space-y-5">
      {/* Header & Term Controls */}
      <SectionCard padding="md">
        <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-[var(--radius-md)] bg-brand-navy/8 text-brand-navy border border-brand-navy/15 flex items-center justify-center shrink-0">
              <UserCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-baseline gap-2">
                <h1 className="text-lg font-bold text-ink-primary tracking-tight">
                  Roll Call Attendance &amp; Evidence
                </h1>
                {selectedTerm && (
                  <span className="text-xs font-mono font-semibold text-brand-navy">
                    · {selectedTerm.termCode}
                  </span>
                )}
              </div>
              <p className="text-xs text-ink-secondary mt-0.5 leading-relaxed max-w-3xl">
                Theo dõi lịch học, tiến độ điểm danh theo từng lớp và lưu trữ minh chứng xin điểm
                danh hộ (email Outlook <span className="font-mono">.eml / .msg</span> hoặc ảnh chụp
                màn hình).
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {/* Term Selector */}
            <div className="flex items-center gap-2 bg-surface-subtle border border-border-hairline rounded-[var(--radius-md)] px-3 py-1.5 h-9">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted whitespace-nowrap">
                Term
              </span>
              <select
                aria-label="Chọn kỳ học Mmm-YY"
                value={selectedTerm?.key || ''}
                onChange={(e) => setSelectedTermKey(e.target.value)}
                disabled={terms.length === 0 || isLoading}
                className="bg-transparent text-xs font-bold font-mono text-ink-primary focus:outline-none cursor-pointer pr-1"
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
              className="whitespace-nowrap shrink-0 h-9"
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
              className="whitespace-nowrap shrink-0 h-9"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </Button>

            <Button
              variant={rollCallTableMissing ? 'primary' : 'outline'}
              size="md"
              onClick={() => setIsSqlModalOpen(true)}
              title="Xem SQL Schema để tạo bảng roll_call_evidences trên Supabase"
              className="whitespace-nowrap shrink-0 h-9"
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
                className="whitespace-nowrap shrink-0 h-9"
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

        {/* Search, Filter & Expand/Collapse Toolbar */}
        <div className="mt-4 pt-3.5 border-t border-border-hairline flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-lg">
            <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm mã môn, tên môn, lớp, giảng viên, ngày học, tiêu đề email..."
              className="w-full pl-8 pr-3 py-2 text-xs bg-surface-subtle/70 border border-border-hairline rounded-[var(--radius-md)] text-ink-primary placeholder:text-ink-muted focus:bg-surface focus:outline-none focus:ring-2 focus:ring-brand-navy/20 focus:border-brand-navy transition-colors"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Status Filter Segmented Control */}
            <div
              className="inline-flex items-center gap-0.5 bg-surface-subtle p-1 rounded-[var(--radius-md)] border border-border-hairline"
              role="group"
              aria-label="Lọc trạng thái lớp học"
            >
              {(
                [
                  { id: 'all', label: `Tất cả (${stats.totalClasses})` },
                  { id: 'missing', label: `Chưa ĐD (${stats.classesWithMissingCount})` },
                  { id: 'proxy_evidence', label: `ĐD hộ (${stats.classesWithEvidenceCount})` },
                  { id: 'markup', label: `Mark-up (${stats.classesWithMarkupCount})` },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setStatusFilter(opt.id)}
                  className={`px-3 py-1 text-[11px] font-semibold rounded-[var(--radius-sm)] transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-navy/30 ${
                    statusFilter === opt.id
                      ? 'bg-surface text-ink-primary shadow-(--shadow-card)'
                      : 'text-ink-secondary hover:text-ink-primary'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="h-5 w-px bg-border-hairline hidden sm:block" aria-hidden="true" />

            {/* Expand All / Collapse All Buttons */}
            <div className="inline-flex items-center gap-1.5">
              <button
                type="button"
                onClick={expandAllRows}
                disabled={filteredRows.length === 0 || areAllFilteredExpanded || isLoading}
                title="Mở rộng toàn bộ danh sách lớp đang hiển thị"
                className="inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-[var(--radius-md)] border border-border-hairline bg-surface text-[11px] font-semibold text-ink-secondary hover:text-ink-primary hover:bg-surface-subtle disabled:opacity-45 disabled:pointer-events-none transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-red/35"
              >
                <ChevronsUpDown className="w-3.5 h-3.5 shrink-0" />
                <span>Expand all</span>
              </button>
              <button
                type="button"
                onClick={collapseAllRows}
                disabled={!areAnyExpanded || isLoading}
                title="Thu gọn toàn bộ danh sách lớp"
                className="inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-[var(--radius-md)] border border-border-hairline bg-surface text-[11px] font-semibold text-ink-secondary hover:text-ink-primary hover:bg-surface-subtle disabled:opacity-45 disabled:pointer-events-none transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-red/35"
              >
                <ChevronsDownUp className="w-3.5 h-3.5 shrink-0" />
                <span>Collapse all</span>
              </button>
            </div>
          </div>
        </div>

        {/* Color Legend for Evidence Types */}
        <div className="mt-3 pt-2.5 border-t border-border-hairline/70 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[11px] text-ink-secondary">
          <span className="font-semibold text-ink-muted uppercase tracking-wider text-[10px]">
            Chú thích màu minh chứng:
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-[3px] bg-emerald-200 border border-emerald-400 shrink-0" />
            <span>
              <strong className="font-semibold text-emerald-900">Xanh lá — Điểm danh hộ cả lớp</strong>{' '}
              (tính vào thống kê ĐD hộ của lớp / GV)
            </span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-[3px] bg-sky-200 border border-sky-400 shrink-0" />
            <span>
              <strong className="font-semibold text-sky-900">Xanh dương nhạt — Student mark-up</strong>{' '}
              (chỉ sửa điểm danh cho SV cụ thể, không tính là quên ĐD cả lớp)
            </span>
          </span>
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
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3.5">
        <StatCard
          label="Classes in Term"
          value={stats.totalClasses}
          sublabel={selectedTerm ? `Kỳ ${selectedTerm.termCode}` : '—'}
          icon={<FileText className="w-4 h-4" />}
        />
        <StatCard
          label="Study Days & Slots"
          value={stats.totalDays}
          sublabel={
            stats.totalUncountedPastDays > 0
              ? `${stats.totalSlots} slots · ${stats.totalUncountedPastDays} ngày thiếu`
              : `${stats.totalSlots} slots · Đủ đến nay`
          }
          accent={stats.totalUncountedPastDays > 0 ? 'warning' : 'neutral'}
          icon={<Calendar className="w-4 h-4" />}
        />
        <StatCard
          label="Điểm danh hộ"
          value={stats.daysWithEvidence}
          sublabel={`${stats.proxySlots} slots (${Number.isInteger(stats.proxySlotPct) ? `${stats.proxySlotPct}%` : `${stats.proxySlotPct.toFixed(1)}%`}) · ${stats.totalEmails} mail · ${stats.totalScreenshots} ảnh`}
          accent="completed"
          icon={<CheckCircle2 className="w-4 h-4" />}
        />
        <StatCard
          label="Student mark-up"
          value={stats.markupDays}
          sublabel={`${stats.markupSlots} slots · ${stats.markupEmails} mail · ${stats.markupScreenshots} ảnh`}
          accent="studying"
          icon={<UserPlus className="w-4 h-4" />}
        />
        <StatCard
          label="Unsaved Changes"
          value={stats.dirtyCount}
          sublabel={stats.dirtyCount > 0 ? 'Chờ bấm Save' : 'Đã đồng bộ'}
          accent={stats.dirtyCount > 0 ? 'warning' : 'neutral'}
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
          description="Thử chọn kỳ học khác hoặc kiểm tra dữ liệu bảng core_class_offerings / sched_list trên Supabase."
        />
      ) : filteredRows.length === 0 ? (
        <EmptyState
          icon={<Search className="w-6 h-6 text-ink-muted" />}
          title="Không tìm thấy lớp phù hợp"
          description={
            statusFilter === 'proxy_evidence'
              ? 'Chưa có lớp nào được đính kèm minh chứng điểm danh hộ cả lớp trong kỳ này.'
              : statusFilter === 'markup'
              ? 'Chưa có lớp nào có minh chứng Student mark-up trong kỳ này.'
              : statusFilter === 'missing'
              ? 'Tất cả các lớp trong kỳ đã được điểm danh đầy đủ đến hiện tại.'
              : 'Thử thay đổi từ khóa tìm kiếm.'
          }
          action={
            (searchQuery || statusFilter !== 'all') && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setSearchQuery('');
                  setStatusFilter('all');
                }}
              >
                Hiển thị tất cả lớp
              </Button>
            )
          }
        />
      ) : (
        <SectionCard padding="none" className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[920px]">
              <thead>
                <tr className="border-b border-border-hairline bg-surface-subtle/80 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  <th className="py-3 px-3.5 w-20 text-center">No.</th>
                  <th className="py-3 px-3.5 w-[135px]">Subject code</th>
                  <th className="py-3 px-3.5 min-w-[230px]">Subject &amp; Lecturers</th>
                  <th className="py-3 px-3.5 w-[140px]">Class</th>
                  <th className="py-3 px-3.5 w-[235px]">Tiến độ điểm danh</th>
                  <th className="py-3 px-3.5 w-[155px] text-right">Điểm danh hộ</th>
                  <th className="py-3 px-3.5 w-[150px] text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-hairline text-xs">
                {filteredRows.map((row, index) => {
                  const isExpanded = expandedRowKeys.has(row.classTermKey);
                  const evStats = classEvidenceCountMap.get(row.classTermKey);
                  const cs =
                    classStatsMap.get(row.classTermKey) ||
                    computeClassAttendanceStats(row, evidencesByKey);

                  return (
                    <React.Fragment key={row.classTermKey}>
                      <tr
                        onClick={() => toggleExpandRow(row.classTermKey)}
                        className={`align-middle transition-colors cursor-pointer ${
                          isExpanded
                            ? 'bg-brand-navy/[0.03]'
                            : evStats?.dirtyCount
                            ? 'bg-amber-50/40 hover:bg-amber-50/65'
                            : 'hover:bg-surface-subtle/55'
                        }`}
                      >
                        {/* Expand Arrow + No. */}
                        <td className="py-3.5 px-3.5 text-center">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleExpandRow(row.classTermKey);
                              }}
                              aria-expanded={isExpanded}
                              title={
                                isExpanded
                                  ? 'Thu gọn chi tiết lớp học'
                                  : `Xem thống kê & ${row.sessionDays.length} ngày học`
                              }
                              className="p-1 rounded-[var(--radius-sm)] text-ink-secondary hover:text-ink-primary hover:bg-surface transition-colors cursor-pointer"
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
                          <div className="font-mono font-bold text-brand-navy text-[12.5px]">
                            {row.subjectCode}
                          </div>
                          {row.half && row.half !== 'Không chia Half' && (
                            <div className="text-[10.5px] text-ink-muted mt-0.5">{row.half}</div>
                          )}
                        </td>

                        {/* Subject name & Lecturers */}
                        <td className="py-3.5 px-3.5">
                          <div className="font-semibold text-ink-primary leading-snug">
                            {row.subjectName}
                          </div>
                          {row.courseLecturers.length > 0 && (
                            <div
                              className="text-[11px] text-ink-muted mt-0.5 truncate max-w-[320px]"
                              title={row.courseLecturers.join(', ')}
                            >
                              GV: {row.courseLecturers.join(', ')}
                            </div>
                          )}
                        </td>

                        {/* Class name */}
                        <td className="py-3.5 px-3.5">
                          <div className="font-mono font-bold text-ink-primary">
                            {row.className}
                          </div>
                          <div className="text-[11px] text-ink-muted font-mono tabular-nums mt-0.5">
                            {cs.totalDays} ngày · {cs.totalSlots} slots
                          </div>
                        </td>

                        {/* Attendance Progress */}
                        <td className="py-3.5 px-3.5">
                          <div className="space-y-1.5 max-w-[220px]">
                            <div className="flex items-center justify-between gap-2 text-[11px]">
                              <span
                                className={`font-semibold ${
                                  cs.uncountedDays > 0
                                    ? 'text-status-warning'
                                    : 'text-status-completed'
                                }`}
                              >
                                {cs.uncountedDays > 0
                                  ? `Thiếu ${cs.uncountedDays} ngày (${cs.uncountedSlots} slots)`
                                  : 'Đủ đến hiện tại'}
                              </span>
                              <span className="font-mono tabular-nums text-ink-secondary font-semibold">
                                {Number.isInteger(cs.takenSlotPct)
                                  ? `${cs.takenSlotPct}%`
                                  : `${cs.takenSlotPct.toFixed(1)}%`}
                              </span>
                            </div>

                            <div className="w-full h-1.5 rounded-full bg-surface-subtle overflow-hidden flex">
                              {cs.takenSlotPct > 0 && (
                                <div
                                  style={{ width: `${cs.takenSlotPct}%` }}
                                  className="h-full bg-emerald-600"
                                />
                              )}
                              {cs.uncountedSlotPct > 0 && (
                                <div
                                  style={{ width: `${cs.uncountedSlotPct}%` }}
                                  className="h-full bg-amber-500"
                                />
                              )}
                              {cs.futureSlotPct > 0 && (
                                <div
                                  style={{ width: `${cs.futureSlotPct}%` }}
                                  className="h-full bg-sky-300"
                                />
                              )}
                            </div>

                            <div className="text-[10.5px] text-ink-muted font-mono tabular-nums">
                              {cs.takenSlots}/{cs.totalSlots} slots đã điểm danh
                            </div>
                          </div>
                        </td>

                        {/* Proxy Roll Call Summary */}
                        <td className="py-3.5 px-3.5 text-right">
                          {cs.proxyDays > 0 ? (
                            <div className="space-y-0.5">
                              <div className="font-mono tabular-nums font-bold text-status-completed text-[12px]">
                                {cs.proxyDays} ngày ·{' '}
                                {Number.isInteger(cs.proxySlotPct)
                                  ? `${cs.proxySlotPct}%`
                                  : `${cs.proxySlotPct.toFixed(1)}%`}
                              </div>
                              <div className="text-[10.5px] text-ink-muted font-mono tabular-nums">
                                {cs.proxySlots} slots ({cs.proxyEmails}m · {cs.proxyScreenshots}a)
                              </div>
                            </div>
                          ) : cs.markupDays === 0 ? (
                            <span className="text-[11px] text-ink-muted font-mono">—</span>
                          ) : null}
                          {cs.markupDays > 0 && (
                            <div className="text-[10.5px] font-semibold text-sky-700 font-mono tabular-nums mt-0.5">
                              {cs.markupDays} mark-up SV ({cs.markupSlots} slots)
                            </div>
                          )}
                          {evStats && evStats.dirtyCount > 0 && (
                            <div className="text-[10px] text-status-warning font-semibold mt-0.5">
                              {evStats.dirtyCount} chưa lưu DB
                            </div>
                          )}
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
                            className="whitespace-nowrap shrink-0"
                          >
                            {isExpanded ? (
                              <>
                                <ChevronDown className="w-3.5 h-3.5" />
                                <span>Thu gọn</span>
                              </>
                            ) : (
                              <>
                                <ChevronRight className="w-3.5 h-3.5" />
                                <span>Chi tiết ({cs.totalDays})</span>
                              </>
                            )}
                          </Button>
                        </td>
                      </tr>

                      {/* Expanded Split View: Stats (left) + Session Days List (right) */}
                      {isExpanded && (
                        <tr>
                          <td colSpan={7} className="p-0">
                            <ClassDetailPanel
                              row={row}
                              evidencesByKey={evidencesByKey}
                              openUploadDayKeys={openUploadDayKeys}
                              savingKeys={savingKeys}
                              dragOverKey={dragOverKey}
                              dayErrors={dayErrors}
                              dayNotices={dayNotices}
                              emlInputRefs={emlInputRefs}
                              imgInputRefs={imgInputRefs}
                              buildEmptyEvidenceRecord={buildEmptyEvidenceRecord}
                              onToggleDayUploadPanel={toggleDayUploadPanel}
                              onSetDragOverKey={setDragOverKey}
                              onFilesAddedToDay={handleFilesAddedToDay}
                              onPasteIntoDay={handlePasteIntoDay}
                              onUpdateDayEvidence={updateDayEvidence}
                              onOpenPasteModal={(targetRow, targetDay) => {
                                setPasteModalTarget({ row: targetRow, day: targetDay });
                                setPasteRawText('');
                                setPasteFileName(
                                  `${targetRow.subjectCode}_${targetRow.className}_${targetDay.date}.eml`
                                );
                              }}
                              onSaveDay={handleSaveDay}
                              onRequestDeleteDay={(targetRow, targetDay) =>
                                setPendingDeleteTarget({ row: targetRow, day: targetDay })
                              }
                              onPreviewEmail={(mail) => {
                                setEmailPreviewMode('plain');
                                setPreviewEmail(mail);
                              }}
                              onPreviewScreenshot={setPreviewScreenshot}
                            />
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
        title={previewEmail?.fileName || previewEmail?.subject || 'Email Preview'}
        subtitle={
          previewEmail
            ? `${previewEmail.subject && previewEmail.subject !== previewEmail.fileName ? `Subject: ${previewEmail.subject}` : ''}${previewEmail.subject && previewEmail.subject !== previewEmail.fileName && previewEmail.date ? ' · ' : ''}${previewEmail.date || ''}` || undefined
            : undefined
        }
        icon={<Mail className="w-4 h-4" />}
        maxWidthClass="max-w-3xl"
        headerActions={
          previewEmail && (
            <div className="flex items-center gap-1.5">
              {previewEmail.fileType !== 'msg' &&
                previewEmail.rawContent &&
                !previewEmail.rawContent.startsWith('data:') && (
                  <div className="inline-flex items-center bg-surface-subtle p-0.5 rounded-[var(--radius-sm)] border border-border-hairline">
                    <button
                      type="button"
                      onClick={() => setEmailPreviewMode('plain')}
                      className={`px-2 py-1 text-[11px] font-semibold rounded-[4px] transition-colors cursor-pointer ${
                        emailPreviewMode === 'plain'
                          ? 'bg-surface text-ink-primary shadow-(--shadow-card)'
                          : 'text-ink-secondary hover:text-ink-primary'
                      }`}
                    >
                      Plain text
                    </button>
                    <button
                      type="button"
                      onClick={() => setEmailPreviewMode('raw')}
                      className={`px-2 py-1 text-[11px] font-semibold rounded-[4px] transition-colors cursor-pointer ${
                        emailPreviewMode === 'raw'
                          ? 'bg-surface text-ink-primary shadow-(--shadow-card)'
                          : 'text-ink-secondary hover:text-ink-primary'
                      }`}
                    >
                      Raw .eml
                    </button>
                  </div>
                )}
              <Button
                variant="outline"
                size="sm"
                onClick={() => downloadEmailEvidenceItem(previewEmail)}
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download</span>
              </Button>
            </div>
          )
        }
      >
        {previewEmail && (() => {
          const plainText = getReadableEmailPlainText(previewEmail);
          return (
            <div className="space-y-3 text-xs">
              <div className="rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline p-3 space-y-1">
                <div>
                  <span className="font-semibold text-ink-muted">File:</span>{' '}
                  <span className="font-mono font-semibold text-brand-navy">
                    {previewEmail.fileName}
                  </span>
                </div>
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

              {emailPreviewMode === 'raw' &&
              previewEmail.rawContent &&
              !previewEmail.rawContent.startsWith('data:') ? (
                <pre className="rounded-[var(--radius-md)] border border-border-hairline bg-slate-900 text-slate-100 p-3.5 text-[11px] font-mono whitespace-pre-wrap break-words leading-relaxed max-h-[460px] overflow-y-auto">
                  {previewEmail.rawContent}
                </pre>
              ) : (
                <div className="rounded-[var(--radius-md)] border border-border-hairline bg-surface p-4 whitespace-pre-wrap break-words leading-relaxed text-ink-primary max-h-[460px] overflow-y-auto font-sans">
                  {plainText ||
                    '(Không có nội dung plain text xem trước — thử chuyển sang Raw .eml hoặc bấm Download để mở trong Outlook.)'}
                </div>
              )}
            </div>
          );
        })()}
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
        subtitle="Chạy Migration nhanh nếu bảng đã có dữ liệu cũ, hoặc chạy Full Schema nếu tạo bảng mới"
        icon={<Database className="w-4 h-4" />}
        maxWidthClass="max-w-3xl"
        headerActions={
          <Button variant="outline" size="sm" onClick={handleCopySql}>
            {sqlCopied ? (
              <>
                <Check className="w-3.5 h-3.5 text-status-completed" />
                <span>Đã copy Full SQL</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Copy Full SQL</span>
              </>
            )}
          </Button>
        }
      >
        <div className="space-y-4">
          <div className="rounded-[var(--radius-md)] border border-sky-300 bg-sky-50/70 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-bold text-sky-900">
                1. Thêm cột Student mark-up (Khuyên dùng — không mất dữ liệu cũ)
              </div>
              <Button variant="outline" size="sm" onClick={handleCopyMigrationSql}>
                {migrationCopied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-status-completed" />
                    <span>Đã copy</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Migration</span>
                  </>
                )}
              </Button>
            </div>
            <pre className="text-[11px] leading-relaxed font-mono bg-slate-900 text-slate-100 p-3 rounded-[var(--radius-sm)] overflow-x-auto">
              {ROLL_CALL_MARKUP_MIGRATION_SQL}
            </pre>
          </div>

          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-ink-secondary">
              2. Full Schema (chỉ chạy khi tạo mới bảng — có lệnh DROP TABLE)
            </div>
            <pre className="text-[11px] leading-relaxed font-mono bg-slate-900 text-slate-100 p-4 rounded-[var(--radius-md)] overflow-x-auto">
              {ROLL_CALL_EVIDENCES_SQL}
            </pre>
          </div>
        </div>
      </ModalShell>
    </div>
  );
};
