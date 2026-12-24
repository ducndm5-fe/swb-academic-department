import React, { useEffect, useMemo, useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  Download,
  Eraser,
  Eye,
  EyeOff,
  FileArchive,
  FileStack,
  FileText,
  KeyRound,
  ListFilter,
  Loader2,
  Search,
  Square,
  Trash2,
  Users,
  XCircle,
} from 'lucide-react';
import { Student } from '../../types';
import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import {
  formatSemesterYearToMmmYy,
  getTermSortOrder,
  normalizeSeasonName,
} from '../../utils/gcedSurvey/termFormat';
import { useAuth } from '../AuthGate';
import { Button, EmptyState, ModalShell, SectionCard, StatusBadge } from '../ui';
import { PdfCanvasPreview } from './PdfCanvasPreview';

interface TranscriptPoolViewProps {
  datasetStudents?: Student[];
}

type InputMode = 'ids' | 'class';
type FetchStatus = 'pending' | 'loading' | 'success' | 'error';

interface TranscriptResultRow {
  studentId: string;
  fullName?: string;
  className?: string;
  login?: string;
  status: FetchStatus;
  error?: string;
  sizeBytes?: number;
  blob?: Blob;
}

interface TermOption {
  key: string;
  semester: string;
  year: number;
  label: string;
  sortOrder: number;
}

interface ClassOption {
  className: string;
  subjectCode: string;
  subjectName: string;
  expectedCount: number;
}

const PAGE_SIZE = 1000;

async function fetchAllRows<T>(
  buildQuery: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: any }>
): Promise<T[]> {
  const all: T[] = [];
  let from = 0;
  while (true) {
    const to = from + PAGE_SIZE - 1;
    const { data, error } = await buildQuery(from, to);
    if (error) throw error;
    const batch = data || [];
    all.push(...batch);
    if (batch.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
    if (from > 20000) break;
  }
  return all;
}

function parseStudentIds(raw: string, deduplicate: boolean): string[] {
  const tokens = raw
    .split(/[\r\n,;\t ]+/)
    .map((t) => t.trim().toUpperCase())
    .filter(Boolean);

  if (!deduplicate) return tokens;
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const token of tokens) {
    if (!seen.has(token)) {
      seen.add(token);
      unique.push(token);
    }
  }
  return unique;
}

function extractPhpSessIdPreview(raw: string): string | null {
  const cleaned = raw.replace(/[\r\n]+/g, ';').trim();
  if (!cleaned) return null;
  if (!cleaned.includes('=')) {
    return cleaned.length >= 6 ? cleaned : null;
  }
  for (const part of cleaned.split(';')) {
    const trimmed = part.trim();
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const value = trimmed.slice(eqIdx + 1).trim();
    if (key === 'PHPSESSID' && value.length >= 6) {
      return value;
    }
  }
  return null;
}

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const TranscriptPoolView: React.FC<TranscriptPoolViewProps> = ({
  datasetStudents = [],
}) => {
  const auth = useAuth();

  // Strictly in-memory session state — cleared automatically on refresh
  const [mode, setMode] = useState<InputMode>('ids');

  // Mode 1: Student ID list
  const [rawIdsText, setRawIdsText] = useState<string>('');
  const [deduplicate, setDeduplicate] = useState<boolean>(true);

  // Mode 2: By Class (Supabase read-only)
  const [terms, setTerms] = useState<TermOption[]>([]);
  const [isLoadingTerms, setIsLoadingTerms] = useState<boolean>(false);
  const [selectedTermKey, setSelectedTermKey] = useState<string>('');
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [isLoadingClasses, setIsLoadingClasses] = useState<boolean>(false);
  const [classSearch, setClassSearch] = useState<string>('');
  const [selectedClassName, setSelectedClassName] = useState<string>('');
  const [isLoadingClassStudents, setIsLoadingClassStudents] = useState<boolean>(false);
  const [loadedClassStudents, setLoadedClassStudents] = useState<
    Array<{ studentId: string; fullName?: string; className?: string }>
  >([]);
  const [classError, setClassError] = useState<string | null>(null);

  // Temporary swin360 PHPSESSID cookie (never stored in localStorage or DB)
  const [cookiesInput, setCookiesInput] = useState<string>('');
  const [showCookie, setShowCookie] = useState<boolean>(false);

  // Batch download state
  const [rows, setRows] = useState<TranscriptResultRow[]>([]);
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [isZipping, setIsZipping] = useState<boolean>(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerNotice, setBannerNotice] = useState<string | null>(null);
  const [copiedFailed, setCopiedFailed] = useState<boolean>(false);

  // Preview PDF modal
  const [previewRow, setPreviewRow] = useState<TranscriptResultRow | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const cancelRequestedRef = useRef<boolean>(false);

  // Lookup student names from already-loaded academic dataset
  const studentLookup = useMemo(() => {
    const map = new Map<string, Student>();
    for (const std of datasetStudents) {
      const code = (std.student_code || '').trim().toUpperCase();
      if (code && !map.has(code)) {
        map.set(code, std);
      }
    }
    return map;
  }, [datasetStudents]);

  const parsedPreviewIds = useMemo(
    () => parseStudentIds(rawIdsText, deduplicate),
    [rawIdsText, deduplicate]
  );

  const totalRawTokens = useMemo(
    () => parseStudentIds(rawIdsText, false).length,
    [rawIdsText]
  );

  const phpSessIdPreview = useMemo(
    () => extractPhpSessIdPreview(cookiesInput),
    [cookiesInput]
  );

  // Load terms from course_list when user switches to "Theo lớp"
  useEffect(() => {
    if (mode !== 'class' || terms.length > 0) return;
    if (!isSupabaseConfigured()) {
      setClassError('Chưa cấu hình kết nối Supabase.');
      return;
    }

    let cancelled = false;
    const loadTerms = async () => {
      setIsLoadingTerms(true);
      setClassError(null);
      try {
        const termRows = await fetchAllRows<{ semester: string | null; year: number | null }>(
          (from, to) =>
            supabase
              .from('course_list')
              .select('semester, year')
              .order('year', { ascending: false })
              .range(from, to)
        );

        if (cancelled) return;
        const map = new Map<string, TermOption>();
        for (const row of termRows) {
          const sem = normalizeSeasonName(row.semester);
          const yr = Number(row.year);
          if (!sem || !Number.isFinite(yr) || yr <= 0) continue;
          const key = `${sem}|${yr}`;
          if (!map.has(key)) {
            map.set(key, {
              key,
              semester: sem,
              year: yr,
              label: formatSemesterYearToMmmYy(sem, yr) || `${sem} ${yr}`,
              sortOrder: getTermSortOrder(sem, yr, ''),
            });
          }
        }

        const sorted = Array.from(map.values()).sort((a, b) => b.sortOrder - a.sortOrder);
        setTerms(sorted);
        if (sorted.length > 0) {
          setSelectedTermKey((prev) => prev || sorted[0].key);
        }
      } catch (err: any) {
        if (!cancelled) {
          setClassError(err?.message || 'Không thể tải danh sách kỳ học từ course_list.');
        }
      } finally {
        if (!cancelled) setIsLoadingTerms(false);
      }
    };

    void loadTerms();
    return () => {
      cancelled = true;
    };
  }, [mode, terms.length]);

  // Load classes when term changes
  useEffect(() => {
    if (mode !== 'class' || !selectedTermKey) return;
    const selectedTerm = terms.find((t) => t.key === selectedTermKey);
    if (!selectedTerm) return;

    let cancelled = false;
    const loadClasses = async () => {
      setIsLoadingClasses(true);
      setClassError(null);
      setClasses([]);
      setSelectedClassName('');
      setLoadedClassStudents([]);
      try {
        const classRows = await fetchAllRows<{
          class_name: string | null;
          subject_code: string | null;
          subject_name: string | null;
          number_of_student: number | string | null;
        }>((from, to) =>
          supabase
            .from('course_list')
            .select('class_name, subject_code, subject_name, number_of_student')
            .ilike('semester', selectedTerm.semester)
            .eq('year', selectedTerm.year)
            .order('class_name', { ascending: true })
            .range(from, to)
        );

        if (cancelled) return;
        const map = new Map<string, ClassOption>();
        for (const row of classRows) {
          const className = String(row.class_name || '').trim();
          if (!className) continue;
          const key = className.toUpperCase();
          if (!map.has(key)) {
            const countNum = Number.parseInt(String(row.number_of_student ?? ''), 10);
            map.set(key, {
              className,
              subjectCode: String(row.subject_code || '').trim(),
              subjectName: String(row.subject_name || '').trim(),
              expectedCount: Number.isFinite(countNum) ? countNum : 0,
            });
          }
        }

        const sorted = Array.from(map.values()).sort((a, b) =>
          a.className.localeCompare(b.className)
        );
        setClasses(sorted);
        if (sorted.length > 0) {
          setSelectedClassName(sorted[0].className);
        }
      } catch (err: any) {
        if (!cancelled) {
          setClassError(err?.message || 'Không thể tải danh sách lớp của kỳ này.');
        }
      } finally {
        if (!cancelled) setIsLoadingClasses(false);
      }
    };

    void loadClasses();
    return () => {
      cancelled = true;
    };
  }, [mode, selectedTermKey, terms]);

  const filteredClasses = useMemo(() => {
    const q = classSearch.trim().toLowerCase();
    if (!q) return classes;
    return classes.filter(
      (c) =>
        c.className.toLowerCase().includes(q) ||
        c.subjectCode.toLowerCase().includes(q) ||
        c.subjectName.toLowerCase().includes(q)
    );
  }, [classes, classSearch]);

  useEffect(() => {
    if (
      filteredClasses.length > 0 &&
      !filteredClasses.some((c) => c.className === selectedClassName)
    ) {
      setSelectedClassName(filteredClasses[0].className);
    }
  }, [filteredClasses, selectedClassName]);

  // Reset loaded class students when user picks a different class
  useEffect(() => {
    setLoadedClassStudents([]);
  }, [selectedClassName]);

  // Cleanup any in-flight request on unmount
  useEffect(() => {
    return () => {
      cancelRequestedRef.current = true;
      abortControllerRef.current?.abort();
    };
  }, []);

  const handleLoadClassList = async () => {
    const selectedTerm = terms.find((t) => t.key === selectedTermKey);
    if (!selectedTerm || !selectedClassName) return;

    setIsLoadingClassStudents(true);
    setClassError(null);
    try {
      const stdRows = await fetchAllRows<{
        id: number | string;
        class: string | null;
        std_id_vn: string | null;
        name: string | null;
      }>((from, to) =>
        supabase
          .from('std_list')
          .select('id, class, std_id_vn, name')
          .ilike('semester', selectedTerm.semester)
          .eq('year', selectedTerm.year)
          .ilike('class', selectedClassName)
          .order('std_id_vn', { ascending: true })
          .range(from, to)
      );

      const seen = new Set<string>();
      const list: Array<{ studentId: string; fullName?: string; className?: string }> = [];
      for (const row of stdRows) {
        const studentId = String(row.std_id_vn || '').trim().toUpperCase();
        if (!studentId) continue;
        if (deduplicate && seen.has(studentId)) continue;
        seen.add(studentId);
        const matched = studentLookup.get(studentId);
        list.push({
          studentId,
          fullName: String(row.name || '').trim() || matched?.full_name || undefined,
          className: String(row.class || selectedClassName).trim(),
        });
      }

      if (list.length === 0) {
        setClassError(
          `Không tìm thấy sinh viên nào của lớp "${selectedClassName}" (${selectedTerm.label}) trong bảng std_list.`
        );
        return;
      }

      setLoadedClassStudents(list);
    } catch (err: any) {
      setClassError(err?.message || 'Không thể tải danh sách sinh viên từ std_list.');
    } finally {
      setIsLoadingClassStudents(false);
    }
  };

  const buildTargetList = (): Array<{
    studentId: string;
    fullName?: string;
    className?: string;
  }> => {
    if (mode === 'class') {
      return loadedClassStudents;
    }
    return parsedPreviewIds.map((studentId) => {
      const matched = studentLookup.get(studentId);
      return {
        studentId,
        fullName: matched?.full_name || undefined,
      };
    });
  };

  const packageAndDownloadZip = async (resultRows: TranscriptResultRow[]) => {
    const validRows = resultRows.filter((r) => r.status === 'success' && r.blob);
    if (validRows.length === 0) {
      setBannerNotice('Không có file PDF nào thành công để đóng gói ZIP.');
      return;
    }

    setIsZipping(true);
    try {
      const zip = new JSZip();
      for (const row of validRows) {
        if (row.blob) {
          zip.file(`${row.studentId}.pdf`, row.blob);
        }
      }
      const zipBlob = await zip.generateAsync({
        type: 'blob',
        compression: 'DEFLATE',
        compressionOptions: { level: 6 },
      });
      const zipName =
        mode === 'class' && selectedClassName
          ? `transcripts_${selectedClassName.replace(/[^A-Za-z0-9_-]/g, '_')}.zip`
          : 'student_transcripts.zip';
      triggerBlobDownload(zipBlob, zipName);
      setBannerNotice(`Đã đóng gói ${validRows.length} file PDF vào ${zipName}.`);
    } catch (err: any) {
      setBannerError(err?.message || 'Không thể nén file ZIP.');
    } finally {
      setIsZipping(false);
    }
  };

  const handleStartDownload = async () => {
    setBannerError(null);
    setBannerNotice(null);
    setCopiedFailed(false);

    const targets = buildTargetList();
    if (targets.length === 0) {
      setBannerError(
        mode === 'class'
          ? 'Hãy bấm "Lấy DS sinh viên" để tải danh sách lớp trước khi tải transcript.'
          : 'Chưa có mã sinh viên nào!'
      );
      return;
    }

    if (!phpSessIdPreview) {
      setBannerError('Thiếu PHPSESSID! Vui lòng dán cookie phiên làm việc từ swin360.swin.edu.vn.');
      return;
    }

    const accessToken = auth.session?.access_token;
    if (!accessToken) {
      setBannerError('Cần đăng nhập tài khoản để sử dụng tính năng tải transcript.');
      return;
    }

    const initialRows: TranscriptResultRow[] = targets.map((t) => ({
      studentId: t.studentId,
      fullName: t.fullName,
      className: t.className,
      status: 'pending',
    }));

    setRows(initialRows);
    setPreviewRow(null);
    setIsRunning(true);
    cancelRequestedRef.current = false;

    const workingRows = initialRows.map((r) => ({ ...r }));
    let authFailed = false;

    try {
      for (let i = 0; i < workingRows.length; i++) {
        if (cancelRequestedRef.current) {
          for (let j = i; j < workingRows.length; j++) {
            if (workingRows[j].status === 'pending') {
              workingRows[j] = {
                ...workingRows[j],
                status: 'error',
                error: 'Đã dừng',
              };
            }
          }
          setRows([...workingRows]);
          break;
        }

        const current = workingRows[i];
        workingRows[i] = { ...current, status: 'loading', error: undefined };
        setRows([...workingRows]);

        const controller = new AbortController();
        abortControllerRef.current = controller;

        try {
          const response = await fetch('/api/transcript-pool/fetch', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${accessToken}`,
            },
            body: JSON.stringify({
              studentId: current.studentId,
              cookies: cookiesInput.trim(),
            }),
            signal: controller.signal,
          });

          if (!response.ok) {
            let errMsg = `HTTP ${response.status}`;
            try {
              const errJson = (await response.json()) as { error?: string };
              if (errJson?.error) errMsg = errJson.error;
            } catch {
              // Keep HTTP status fallback
            }

            workingRows[i] = {
              ...workingRows[i],
              status: 'error',
              error: errMsg,
            };
            setRows([...workingRows]);

            // Stop immediately if session cookie expired so we don't spam invalid requests
            if (response.status === 401) {
              authFailed = true;
              setBannerError(errMsg);
              for (let j = i + 1; j < workingRows.length; j++) {
                workingRows[j] = {
                  ...workingRows[j],
                  status: 'error',
                  error: 'Đã dừng do cookie/phiên hết hạn',
                };
              }
              setRows([...workingRows]);
              break;
            }
            continue;
          }

          const pdfBlob = await response.blob();
          const loginHeader = response.headers.get('X-Student-Login') || undefined;
          workingRows[i] = {
            ...workingRows[i],
            status: 'success',
            login: loginHeader,
            sizeBytes: pdfBlob.size,
            blob: pdfBlob,
          };
          setRows([...workingRows]);
        } catch (err: any) {
          if (err?.name === 'AbortError') {
            workingRows[i] = {
              ...workingRows[i],
              status: 'error',
              error: 'Đã dừng',
            };
            for (let j = i + 1; j < workingRows.length; j++) {
              if (workingRows[j].status === 'pending') {
                workingRows[j] = {
                  ...workingRows[j],
                  status: 'error',
                  error: 'Đã dừng',
                };
              }
            }
            setRows([...workingRows]);
            break;
          }

          workingRows[i] = {
            ...workingRows[i],
            status: 'error',
            error: err?.message ? String(err.message).slice(0, 60) : 'Lỗi kết nối',
          };
          setRows([...workingRows]);
        } finally {
          abortControllerRef.current = null;
        }
      }
    } finally {
      setIsRunning(false);
    }

    const successCount = workingRows.filter((r) => r.status === 'success' && r.blob).length;
    if (successCount > 0) {
      const prefix = cancelRequestedRef.current || authFailed ? 'Đã tải được' : 'Đã tải xong';
      setBannerNotice(
        `${prefix} ${successCount}/${workingRows.length} file PDF. Bạn có thể xem trước từng file hoặc bấm "Tải ZIP" để tải về.`
      );
    }
  };

  const handleStop = () => {
    cancelRequestedRef.current = true;
    abortControllerRef.current?.abort();
  };

  const handleClearResults = () => {
    if (isRunning) handleStop();
    setRows([]);
    setPreviewRow(null);
    setBannerError(null);
    setBannerNotice(null);
    setCopiedFailed(false);
  };

  const handleCopyFailedIds = async () => {
    const failedIds = rows.filter((r) => r.status === 'error').map((r) => r.studentId);
    if (failedIds.length === 0) return;
    try {
      await navigator.clipboard.writeText(failedIds.join('\n'));
      setCopiedFailed(true);
      window.setTimeout(() => setCopiedFailed(false), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const stats = useMemo(() => {
    const total = rows.length;
    const success = rows.filter((r) => r.status === 'success').length;
    const error = rows.filter((r) => r.status === 'error').length;
    const done = success + error;
    const percent = total > 0 ? Math.round((done / total) * 100) : 0;
    return { total, success, error, done, percent };
  }, [rows]);

  const targetCount = mode === 'class' ? loadedClassStudents.length : parsedPreviewIds.length;
  const selectedTermObj = terms.find((t) => t.key === selectedTermKey);
  const selectedClassObj = classes.find((c) => c.className === selectedClassName);

  return (
    <div className="space-y-5">
      {/* Header Card */}
      <SectionCard padding="sm" className="px-4 py-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-[var(--radius-md)] bg-cyan-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <FileStack className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-medium text-ink-muted">Material support</div>
              <h1 className="text-lg font-extrabold text-ink-primary tracking-tight leading-tight">
                Transcript pool
              </h1>
              <p className="text-xs text-ink-secondary mt-0.5">
                Lấy hàng loạt bảng điểm PDF từ <span className="font-mono text-ink-primary">swin360.swin.edu.vn</span> để xem trực tiếp, tải lẻ hoặc bấm nén ZIP khi cần. Cookie chỉ dùng tạm trong phiên này, không lưu lại.
              </p>
            </div>
          </div>

          {rows.length > 0 && (
            <div className="flex items-center gap-2 shrink-0">
              {stats.success > 0 && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={isZipping || isRunning}
                  onClick={() => void packageAndDownloadZip(rows)}
                >
                  {isZipping ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <FileArchive className="w-3.5 h-3.5" />
                  )}
                  Tải ZIP ({stats.success})
                </Button>
              )}
              <Button variant="outline" size="sm" onClick={handleClearResults}>
                <Eraser className="w-3.5 h-3.5" />
                Xóa kết quả
              </Button>
            </div>
          )}
        </div>
      </SectionCard>

      {/* Input Panel */}
      <SectionCard padding="md" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-hairline pb-3">
          {/* Segmented Mode Switch */}
          <div
            role="tablist"
            aria-label="Nguồn danh sách sinh viên"
            className="inline-flex p-1 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'ids'}
              disabled={isRunning}
              onClick={() => {
                setMode('ids');
                setClassError(null);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-60 ${
                mode === 'ids'
                  ? 'bg-surface text-cyan-800 shadow-2xs border border-border-hairline'
                  : 'text-ink-secondary hover:text-ink-primary'
              }`}
            >
              <ListFilter className="w-3.5 h-3.5" />
              Danh sách Student ID
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'class'}
              disabled={isRunning}
              onClick={() => {
                setMode('class');
                setClassError(null);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-60 ${
                mode === 'class'
                  ? 'bg-surface text-cyan-800 shadow-2xs border border-border-hairline'
                  : 'text-ink-secondary hover:text-ink-primary'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              Theo lớp
            </button>
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-medium text-ink-secondary cursor-pointer select-none">
            <input
              type="checkbox"
              checked={deduplicate}
              disabled={isRunning}
              onChange={(e) => setDeduplicate(e.target.checked)}
              className="w-4 h-4 rounded accent-cyan-600 cursor-pointer"
            />
            Loại bỏ mã trùng lặp
          </label>
        </div>

        {/* Source Input */}
        {mode === 'ids' ? (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="transcript-student-ids-input"
                className="text-xs font-semibold text-ink-primary"
              >
                Dán danh sách mã sinh viên (mỗi dòng 1 mã, hoặc copy cột từ Excel)
              </label>
              <span className="text-xs font-mono tabular-nums text-ink-muted">
                {parsedPreviewIds.length} mã
                {deduplicate && totalRawTokens > parsedPreviewIds.length
                  ? ` (đã lọc ${totalRawTokens - parsedPreviewIds.length} trùng)`
                  : ''}
              </span>
            </div>

            <textarea
              id="transcript-student-ids-input"
              value={rawIdsText}
              disabled={isRunning}
              onChange={(e) => setRawIdsText(e.target.value)}
              rows={5}
              placeholder={'SWD00124\nSWD00129\nSWD00207\nSWD00435'}
              className="w-full rounded-[var(--radius-md)] border border-border-hairline bg-surface-subtle/40 px-3 py-2.5 text-sm font-mono text-ink-primary placeholder:text-ink-muted/70 focus:outline-none focus:ring-2 focus:ring-cyan-500/35 focus:border-cyan-500 transition-colors resize-y disabled:opacity-60"
            />
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-3 space-y-1.5">
                <label
                  htmlFor="transcript-term-select"
                  className="block text-xs font-semibold text-ink-primary"
                >
                  Kỳ học
                </label>
                <select
                  id="transcript-term-select"
                  value={selectedTermKey}
                  onChange={(e) => setSelectedTermKey(e.target.value)}
                  disabled={isLoadingTerms || terms.length === 0 || isRunning}
                  className="w-full h-9 rounded-[var(--radius-md)] border border-border-hairline bg-surface px-3 text-sm text-ink-primary focus:outline-none focus:ring-2 focus:ring-cyan-500/35 focus:border-cyan-500 disabled:opacity-60"
                >
                  {isLoadingTerms ? (
                    <option value="">Đang tải kỳ học…</option>
                  ) : terms.length === 0 ? (
                    <option value="">Không có dữ liệu kỳ</option>
                  ) : (
                    terms.map((term) => (
                      <option key={term.key} value={term.key}>
                        {term.label}
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div className="md:col-span-4 space-y-1.5">
                <label
                  htmlFor="transcript-class-search"
                  className="block text-xs font-semibold text-ink-primary"
                >
                  Lọc nhanh lớp / môn
                </label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="transcript-class-search"
                    type="text"
                    value={classSearch}
                    disabled={isRunning}
                    onChange={(e) => setClassSearch(e.target.value)}
                    placeholder="Ví dụ: BUS, COS10009…"
                    className="w-full h-9 rounded-[var(--radius-md)] border border-border-hairline bg-surface pl-8 pr-3 text-sm text-ink-primary placeholder:text-ink-muted/70 focus:outline-none focus:ring-2 focus:ring-cyan-500/35 focus:border-cyan-500 disabled:opacity-60"
                  />
                </div>
              </div>

              <div className="md:col-span-5 space-y-1.5">
                <label
                  htmlFor="transcript-class-select"
                  className="block text-xs font-semibold text-ink-primary"
                >
                  Lớp học ({filteredClasses.length})
                </label>
                <select
                  id="transcript-class-select"
                  value={selectedClassName}
                  onChange={(e) => setSelectedClassName(e.target.value)}
                  disabled={isLoadingClasses || filteredClasses.length === 0 || isRunning}
                  className="w-full h-9 rounded-[var(--radius-md)] border border-border-hairline bg-surface px-3 text-sm text-ink-primary focus:outline-none focus:ring-2 focus:ring-cyan-500/35 focus:border-cyan-500 disabled:opacity-60"
                >
                  {isLoadingClasses ? (
                    <option value="">Đang tải danh sách lớp…</option>
                  ) : filteredClasses.length === 0 ? (
                    <option value="">Không tìm thấy lớp phù hợp</option>
                  ) : (
                    filteredClasses.map((cls) => (
                      <option key={cls.className} value={cls.className}>
                        {cls.className}
                        {cls.subjectCode ? ` · ${cls.subjectCode}` : ''}
                        {cls.expectedCount > 0 ? ` (${cls.expectedCount} SV)` : ''}
                      </option>
                    ))
                  )}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-ink-muted">
                {selectedClassObj?.subjectName ? (
                  <>
                    Môn học:{' '}
                    <span className="font-medium text-ink-secondary">
                      {selectedClassObj.subjectCode ? `${selectedClassObj.subjectCode} — ` : ''}
                      {selectedClassObj.subjectName}
                    </span>
                    {selectedTermObj ? ` (${selectedTermObj.label})` : ''}
                  </>
                ) : (
                  'Chọn kỳ học và lớp rồi bấm lấy danh sách sinh viên.'
                )}
              </div>

              <Button
                variant="outline"
                size="sm"
                onClick={handleLoadClassList}
                disabled={
                  !selectedTermKey ||
                  !selectedClassName ||
                  isLoadingClassStudents ||
                  isRunning
                }
              >
                {isLoadingClassStudents ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Users className="w-3.5 h-3.5" />
                )}
                {loadedClassStudents.length > 0
                  ? `Đã nạp ${loadedClassStudents.length} SV`
                  : 'Lấy DS sinh viên'}
              </Button>
            </div>

            {classError && (
              <div className="flex items-start gap-2 rounded-[var(--radius-md)] border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{classError}</span>
              </div>
            )}
          </div>
        )}

        {/* Cookies Input */}
        <div className="pt-3 border-t border-border-hairline space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="transcript-cookies-input"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-primary"
            >
              <KeyRound className="w-3.5 h-3.5 text-cyan-600" />
              Cookies swin360 (<span className="font-mono">PHPSESSID</span>)
            </label>
            {cookiesInput.trim() && (
              <span
                className={`text-[11px] font-medium ${
                  phpSessIdPreview ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {phpSessIdPreview
                  ? `Đã nhận PHPSESSID (${phpSessIdPreview.slice(0, 8)}…)`
                  : 'Chưa nhận diện được PHPSESSID'}
              </span>
            )}
          </div>

          <div className="relative">
            <input
              id="transcript-cookies-input"
              type={showCookie ? 'text' : 'password'}
              value={cookiesInput}
              disabled={isRunning}
              onChange={(e) => setCookiesInput(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              placeholder="PHPSESSID=xxxxxxxx... (hoặc dán nguyên chuỗi cookie từ DevTools)"
              className="w-full h-10 rounded-[var(--radius-md)] border border-border-hairline bg-surface-subtle/40 pl-3 pr-10 text-sm font-mono text-ink-primary placeholder:text-ink-muted/70 focus:outline-none focus:ring-2 focus:ring-cyan-500/35 focus:border-cyan-500 transition-colors disabled:opacity-60"
            />
            <button
              type="button"
              onClick={() => setShowCookie((prev) => !prev)}
              aria-label={showCookie ? 'Ẩn cookie' : 'Hiện cookie'}
              title={showCookie ? 'Ẩn cookie' : 'Hiện cookie'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded text-ink-muted hover:text-ink-primary transition-colors"
            >
              {showCookie ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>

          <p className="text-[11px] text-ink-muted">
            Mở <span className="font-mono">swin360.swin.edu.vn</span> → F12 → Application / Network → copy giá trị <span className="font-mono">PHPSESSID</span>. Giá trị chỉ giữ tạm trên RAM trình duyệt và tự mất khi refresh.
          </p>
        </div>

        {/* Alerts */}
        {bannerError && (
          <div className="flex items-start gap-2 rounded-[var(--radius-md)] border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{bannerError}</span>
          </div>
        )}
        {bannerNotice && (
          <div className="flex items-start gap-2 rounded-[var(--radius-md)] border border-cyan-200 bg-cyan-50 px-3 py-2 text-xs text-cyan-900">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-cyan-600" />
            <span>{bannerNotice}</span>
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          {!isRunning ? (
            <button
              type="button"
              onClick={() => void handleStartDownload()}
              disabled={targetCount === 0 || !phpSessIdPreview || isZipping}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-[var(--radius-md)] bg-cyan-600 text-white hover:bg-cyan-700 border border-transparent shadow-(--shadow-card) transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500/40 focus-visible:ring-offset-1 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Download className="w-4 h-4" />
              Tải Transcript ({targetCount})
            </button>
          ) : (
            <Button variant="danger" size="md" onClick={handleStop}>
              <Square className="w-3.5 h-3.5 fill-current" />
              Dừng tải
            </Button>
          )}

          {stats.success > 0 && !isRunning && (
            <Button
              variant="outline"
              size="md"
              disabled={isZipping}
              onClick={() => void packageAndDownloadZip(rows)}
            >
              {isZipping ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FileArchive className="w-4 h-4" />
              )}
              Tải ZIP ({stats.success})
            </Button>
          )}

          {(rawIdsText.length > 0 || cookiesInput.length > 0 || rows.length > 0) && !isRunning && (
            <Button
              variant="ghost"
              size="md"
              onClick={() => {
                handleClearResults();
                setRawIdsText('');
                setCookiesInput('');
                setLoadedClassStudents([]);
              }}
            >
              <Trash2 className="w-4 h-4" />
              Xóa tất cả
            </Button>
          )}
        </div>
      </SectionCard>

      {/* Progress & Results Table */}
      {rows.length > 0 ? (
        <SectionCard padding="md" className="space-y-4">
          <div className="space-y-2.5 pb-3 border-b border-border-hairline">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-3 text-xs font-semibold">
                <span className="text-ink-primary tabular-nums">
                  Tiến độ: {stats.done}/{stats.total} ({stats.percent}%)
                </span>
                <span className="text-emerald-700 tabular-nums">
                  Thành công: {stats.success}
                </span>
                {stats.error > 0 && (
                  <span className="text-rose-700 tabular-nums">
                    Lỗi: {stats.error}
                  </span>
                )}
                {isZipping && (
                  <span className="inline-flex items-center gap-1.5 text-cyan-700">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Đang nén ZIP…
                  </span>
                )}
              </div>

              {stats.error > 0 && !isRunning && (
                <Button variant="outline" size="sm" onClick={() => void handleCopyFailedIds()}>
                  <Copy className="w-3.5 h-3.5" />
                  {copiedFailed ? 'Đã sao chép!' : `Sao chép ${stats.error} mã lỗi`}
                </Button>
              )}
            </div>

            <progress
              value={stats.done}
              max={stats.total}
              className="w-full h-2 rounded-full overflow-hidden accent-cyan-600 bg-surface-subtle"
              aria-label="Tiến độ tải transcript"
            />
          </div>

          <div className="overflow-x-auto -mx-4 px-4">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-border-hairline text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                  <th className="py-2 pr-3 w-12">STT</th>
                  <th className="py-2 pr-3 w-28">Student ID</th>
                  <th className="py-2 pr-3">Họ tên</th>
                  <th className="py-2 pr-3 w-40">Login (swin360)</th>
                  <th className="py-2 pr-3 w-52">Trạng thái</th>
                  <th className="py-2 pr-3 w-24 text-right">Dung lượng</th>
                  <th className="py-2 pl-3 w-40 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-hairline/70">
                {rows.map((row, idx) => (
                  <tr
                    key={`${row.studentId}-${idx}`}
                    className="hover:bg-surface-subtle/50 transition-colors"
                  >
                    <td className="py-2.5 pr-3 font-mono tabular-nums text-ink-muted">
                      {idx + 1}
                    </td>
                    <td className="py-2.5 pr-3 font-mono font-bold text-ink-primary whitespace-nowrap">
                      {row.studentId}
                    </td>
                    <td className="py-2.5 pr-3 text-ink-secondary">
                      {row.fullName || '—'}
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-ink-muted">
                      {row.login || '—'}
                    </td>
                    <td className="py-2.5 pr-3">
                      {row.status === 'pending' && (
                        <StatusBadge variant="neutral">Đang chờ</StatusBadge>
                      )}
                      {row.status === 'loading' && (
                        <span className="inline-flex items-center gap-1.5 text-cyan-700 font-medium">
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          Đang tải PDF…
                        </span>
                      )}
                      {row.status === 'success' && (
                        <StatusBadge
                          variant="completed"
                          icon={<CheckCircle2 className="w-3 h-3" />}
                        >
                          Thành công
                        </StatusBadge>
                      )}
                      {row.status === 'error' && (
                        <span className="inline-flex items-center gap-1.5 text-rose-700 font-medium">
                          <XCircle className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate max-w-[180px]" title={row.error}>
                            {row.error || 'Lỗi'}
                          </span>
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-ink-muted whitespace-nowrap">
                      {formatBytes(row.sizeBytes)}
                    </td>
                    <td className="py-2.5 pl-3 text-right whitespace-nowrap">
                      {row.status === 'success' && row.blob ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setPreviewRow(row)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-[11px] font-semibold text-ink-secondary hover:text-cyan-700 hover:border-cyan-300 transition-colors cursor-pointer"
                          >
                            <Eye className="w-3 h-3" />
                            Xem
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              row.blob && triggerBlobDownload(row.blob, `${row.studentId}.pdf`)
                            }
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-[11px] font-semibold text-ink-secondary hover:text-cyan-700 hover:border-cyan-300 transition-colors cursor-pointer"
                          >
                            <Download className="w-3 h-3" />
                            PDF
                          </button>
                        </div>
                      ) : (
                        <span className="text-ink-muted/60">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      ) : (
        <EmptyState
          icon={<FileText className="w-6 h-6 text-cyan-600" />}
          title="Chưa có transcript nào được tải"
          description="Dán danh sách Student ID (hoặc chọn theo lớp), nhập PHPSESSID của swin360 rồi bấm Tải Transcript."
        />
      )}

      {/* PDF Preview Modal */}
      <ModalShell
        isOpen={previewRow !== null}
        onClose={() => setPreviewRow(null)}
        title={previewRow ? `${previewRow.studentId}.pdf` : ''}
        subtitle={
          previewRow
            ? [
                previewRow.fullName,
                previewRow.login ? `Login: ${previewRow.login}` : '',
                formatBytes(previewRow.sizeBytes),
              ]
                .filter(Boolean)
                .join(' · ')
            : ''
        }
        icon={<FileText className="w-4 h-4 text-cyan-700" />}
        maxWidthClass="max-w-5xl"
        bodyClassName="p-0 flex-1 overflow-hidden bg-slate-100"
        footer={
          previewRow?.blob ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                previewRow.blob &&
                triggerBlobDownload(previewRow.blob, `${previewRow.studentId}.pdf`)
              }
            >
              <Download className="w-3.5 h-3.5" />
              Tải {previewRow.studentId}.pdf
            </Button>
          ) : undefined
        }
      >
        {previewRow?.blob ? (
          <PdfCanvasPreview blob={previewRow.blob} />
        ) : (
          <div className="h-[60vh] flex items-center justify-center text-sm text-ink-muted">
            <Loader2 className="w-5 h-5 animate-spin mr-2 text-cyan-600" />
            Đang mở PDF…
          </div>
        )}
      </ModalShell>
    </div>
  );
};
