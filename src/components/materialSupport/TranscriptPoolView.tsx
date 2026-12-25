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
import {
  CoreClassOption,
  CoreTermOption,
  loadCoreClassesByTerm,
  loadCoreClassStudents,
  loadCoreStudents,
  loadCoreTerms,
} from '../../services/coreAcademicService';
import { removeVietnameseAccents } from '../../utils/vietnamese';
import { useAuth } from '../AuthGate';
import { Button, EmptyState, ModalShell, SectionCard, StatusBadge } from '../ui';
import { PdfCanvasPreview } from './PdfCanvasPreview';
import {
  SmartStudentFilterPanel,
  StatusMultiFilterBar,
} from './SmartStudentFilterPanel';
import {
  PoolStudentTarget,
  buildStatusOptions,
  getStudentStatusVariant,
  indexStudentsForPool,
  matchesTextTokens,
  normalizeStatusKey,
  resolveSmartPasteInput,
} from './studentPoolUtils';

interface TranscriptPoolViewProps {
  datasetStudents?: Student[];
}

type InputMode = 'smart' | 'ids' | 'class';
type FetchStatus = 'pending' | 'loading' | 'success' | 'error';

interface TranscriptResultRow {
  studentId: string;
  fullName?: string;
  className?: string;
  studentStatus?: string;
  login?: string;
  status: FetchStatus;
  error?: string;
  sizeBytes?: number;
  blob?: Blob;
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
  const [mode, setMode] = useState<InputMode>('smart');

  // Fallback student list if datasetStudents isn't loaded yet
  const [fallbackStudents, setFallbackStudents] = useState<Student[]>([]);
  const [isLoadingFallbackStudents, setIsLoadingFallbackStudents] = useState<boolean>(false);

  // Mode 1: Smart filter & selection by name / ID / status / intake / major
  const [smartSelectedIds, setSmartSelectedIds] = useState<Set<string>>(new Set());

  // Mode 2: Smart pasted ID / name list
  const [rawIdsText, setRawIdsText] = useState<string>('');
  const [deduplicate, setDeduplicate] = useState<boolean>(true);
  const [pasteStatusFilter, setPasteStatusFilter] = useState<Set<string>>(new Set());

  // Mode 3: By Class (reads terms / core_class_offerings / core_courses / std_list)
  const [terms, setTerms] = useState<CoreTermOption[]>([]);
  const [isLoadingTerms, setIsLoadingTerms] = useState<boolean>(false);
  const [selectedTermKey, setSelectedTermKey] = useState<string>('');
  const [classes, setClasses] = useState<CoreClassOption[]>([]);
  const [isLoadingClasses, setIsLoadingClasses] = useState<boolean>(false);
  const [classSearch, setClassSearch] = useState<string>('');
  const [selectedClassName, setSelectedClassName] = useState<string>('');
  const [isLoadingClassStudents, setIsLoadingClassStudents] = useState<boolean>(false);
  const [loadedClassStudents, setLoadedClassStudents] = useState<PoolStudentTarget[]>([]);
  const [classStudentSearch, setClassStudentSearch] = useState<string>('');
  const [classStatusFilter, setClassStatusFilter] = useState<Set<string>>(new Set());
  const [classError, setClassError] = useState<string | null>(null);

  // Temporary swin360 PHPSESSID cookie (never stored in localStorage or DB)
  const [cookiesInput, setCookiesInput] = useState<string>('');
  const [showCookie, setShowCookie] = useState<boolean>(false);

  // Batch download state & result filters
  const [rows, setRows] = useState<TranscriptResultRow[]>([]);
  const [resultSearch, setResultSearch] = useState<string>('');
  const [resultFetchFilter, setResultFetchFilter] = useState<'all' | FetchStatus>('all');
  const [resultStudentStatusFilter, setResultStudentStatusFilter] = useState<Set<string>>(
    new Set()
  );
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [isZipping, setIsZipping] = useState<boolean>(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerNotice, setBannerNotice] = useState<string | null>(null);
  const [copiedFailed, setCopiedFailed] = useState<boolean>(false);

  // Preview PDF modal
  const [previewRow, setPreviewRow] = useState<TranscriptResultRow | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const cancelRequestedRef = useRef<boolean>(false);

  useEffect(() => {
    if (datasetStudents.length > 0 || fallbackStudents.length > 0) return;
    let cancelled = false;
    setIsLoadingFallbackStudents(true);
    void loadCoreStudents()
      .then(({ students }) => {
        if (!cancelled && students.length > 0) {
          setFallbackStudents(students);
        }
      })
      .catch(() => {
        // Ignore if unavailable
      })
      .finally(() => {
        if (!cancelled) setIsLoadingFallbackStudents(false);
      });
    return () => {
      cancelled = true;
    };
  }, [datasetStudents.length, fallbackStudents.length]);

  const effectiveStudents =
    datasetStudents.length > 0 ? datasetStudents : fallbackStudents;

  const indexedStudents = useMemo(
    () => indexStudentsForPool(effectiveStudents),
    [effectiveStudents]
  );

  // Lookup student names & statuses from already-loaded academic dataset
  const studentLookup = useMemo(() => {
    const map = new Map<string, Student>();
    for (const item of indexedStudents) {
      map.set(item.studentId, item.student);
    }
    return map;
  }, [indexedStudents]);

  const pasteResolution = useMemo(
    () => resolveSmartPasteInput(rawIdsText, indexedStudents, deduplicate),
    [rawIdsText, indexedStudents, deduplicate]
  );

  const pasteStatusOptions = useMemo(
    () => buildStatusOptions(pasteResolution.targets),
    [pasteResolution.targets]
  );

  const filteredPasteTargets = useMemo(() => {
    if (pasteStatusFilter.size === 0) return pasteResolution.targets;
    return pasteResolution.targets.filter((t) =>
      pasteStatusFilter.has(normalizeStatusKey(t.status))
    );
  }, [pasteResolution.targets, pasteStatusFilter]);

  const classStatusOptions = useMemo(
    () => buildStatusOptions(loadedClassStudents),
    [loadedClassStudents]
  );

  const filteredClassStudents = useMemo(() => {
    const qNorm = removeVietnameseAccents(classStudentSearch);
    return loadedClassStudents.filter((st) => {
      if (
        classStatusFilter.size > 0 &&
        !classStatusFilter.has(normalizeStatusKey(st.status))
      ) {
        return false;
      }
      if (!qNorm) return true;
      const hay = removeVietnameseAccents(
        [st.studentId, st.fullName || '', st.status || ''].join(' ')
      );
      return matchesTextTokens(hay, qNorm);
    });
  }, [loadedClassStudents, classStudentSearch, classStatusFilter]);

  const smartSelectedTargets = useMemo<PoolStudentTarget[]>(() => {
    if (smartSelectedIds.size === 0) return [];
    return indexedStudents
      .filter((item) => smartSelectedIds.has(item.studentId))
      .map((item) => ({
        studentId: item.studentId,
        fullName: item.student.full_name || undefined,
        status: item.student.status || undefined,
        intake: item.intakeValue || undefined,
        major: item.majorValue || undefined,
        login: item.student.student_login || undefined,
      }));
  }, [indexedStudents, smartSelectedIds]);

  const phpSessIdPreview = useMemo(
    () => extractPhpSessIdPreview(cookiesInput),
    [cookiesInput]
  );

  // Load terms from course_list when user switches to "Theo lớp"
  // Load terms from normalized `terms` table (with fallback to `course_list`)
  useEffect(() => {
    if (mode !== 'class' || terms.length > 0) return;

    let cancelled = false;
    const loadTerms = async () => {
      setIsLoadingTerms(true);
      setClassError(null);
      try {
        const { terms: loaded } = await loadCoreTerms({ onlyWithOfferings: true });
        if (cancelled) return;
        setTerms(loaded);
        if (loaded.length > 0) {
          setSelectedTermKey((prev) => prev || loaded[0].key);
        }
      } catch (err: any) {
        if (!cancelled) {
          setClassError(err?.message || 'Không thể tải danh sách kỳ học.');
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

  // Load classes from `core_class_offerings` + `core_courses` (with fallback to `course_list`)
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
        const { classes: loaded } = await loadCoreClassesByTerm(selectedTerm);
        if (cancelled) return;
        setClasses(loaded);
        if (loaded.length > 0) {
          setSelectedClassName(loaded[0].className);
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
    setClassStudentSearch('');
    setClassStatusFilter(new Set());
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
      const list = await loadCoreClassStudents(
        selectedTerm,
        selectedClassName,
        deduplicate,
        studentLookup
      );

      if (list.length === 0) {
        setClassError(
          `Không tìm thấy sinh viên nào của lớp "${selectedClassName}" (${selectedTerm.label}).`
        );
        return;
      }

      setLoadedClassStudents(
        list.map((st) => ({
          studentId: st.studentId,
          fullName: st.fullName,
          className: st.className,
          status: st.studentStatus || st.status,
        }))
      );
      setClassStudentSearch('');
      setClassStatusFilter(new Set());
    } catch (err: any) {
      setClassError(err?.message || 'Không thể tải danh sách sinh viên của lớp này.');
    } finally {
      setIsLoadingClassStudents(false);
    }
  };

  const buildTargetList = (): PoolStudentTarget[] => {
    if (mode === 'smart') return smartSelectedTargets;
    if (mode === 'class') return filteredClassStudents;
    return filteredPasteTargets;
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
          ? loadedClassStudents.length > 0
            ? 'Bộ lọc hiện tại không khớp sinh viên nào trong lớp.'
            : 'Hãy bấm "Lấy DS sinh viên" để tải danh sách lớp trước khi tải transcript.'
          : mode === 'smart'
          ? 'Hãy chọn ít nhất 1 sinh viên trong danh sách lọc trước khi tải transcript.'
          : 'Chưa có mã hoặc tên sinh viên nào khớp!'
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
      studentStatus: t.status,
      login: t.login,
      status: 'pending',
    }));

    setRows(initialRows);
    setResultSearch('');
    setResultFetchFilter('all');
    setResultStudentStatusFilter(new Set());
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
    setResultSearch('');
    setResultFetchFilter('all');
    setResultStudentStatusFilter(new Set());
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

  const resultStudentStatusOptions = useMemo(
    () => buildStatusOptions(rows.map((r) => ({ status: r.studentStatus }))),
    [rows]
  );

  const filteredRows = useMemo(() => {
    const qNorm = removeVietnameseAccents(resultSearch);
    return rows.filter((row) => {
      if (resultFetchFilter !== 'all' && row.status !== resultFetchFilter) {
        return false;
      }
      if (
        resultStudentStatusFilter.size > 0 &&
        !resultStudentStatusFilter.has(normalizeStatusKey(row.studentStatus))
      ) {
        return false;
      }
      if (!qNorm) return true;
      const hay = removeVietnameseAccents(
        [
          row.studentId,
          row.fullName || '',
          row.login || '',
          row.studentStatus || '',
          row.error || '',
        ].join(' ')
      );
      return matchesTextTokens(hay, qNorm);
    });
  }, [rows, resultSearch, resultFetchFilter, resultStudentStatusFilter]);

  const hasResultFilters =
    resultSearch.trim().length > 0 ||
    resultFetchFilter !== 'all' ||
    resultStudentStatusFilter.size > 0;

  const filteredSuccessCount = useMemo(
    () => filteredRows.filter((r) => r.status === 'success' && r.blob).length,
    [filteredRows]
  );

  const targetCount =
    mode === 'smart'
      ? smartSelectedTargets.length
      : mode === 'class'
      ? filteredClassStudents.length
      : filteredPasteTargets.length;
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
            className="inline-flex flex-wrap p-1 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline gap-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'smart'}
              disabled={isRunning}
              onClick={() => {
                setMode('smart');
                setClassError(null);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-60 ${
                mode === 'smart'
                  ? 'bg-surface text-cyan-800 shadow-2xs border border-border-hairline'
                  : 'text-ink-secondary hover:text-ink-primary'
              }`}
            >
              <Search className="w-3.5 h-3.5" />
              Tìm theo tên &amp; lọc
            </button>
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
              Dán mã / Tên SV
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
        {mode === 'smart' ? (
          <SmartStudentFilterPanel
            indexedStudents={indexedStudents}
            isLoadingStudents={isLoadingFallbackStudents}
            selectedIds={smartSelectedIds}
            onChangeSelectedIds={setSmartSelectedIds}
            disabled={isRunning}
          />
        ) : mode === 'ids' ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="transcript-student-ids-input"
                className="text-xs font-semibold text-ink-primary"
              >
                Dán danh sách mã SV, login, mã Úc hoặc họ tên sinh viên (không dấu đều nhận diện được)
              </label>
              <span className="text-xs font-mono tabular-nums text-ink-muted">
                {filteredPasteTargets.length} mã
                {pasteResolution.duplicateDropped > 0
                  ? ` (đã lọc ${pasteResolution.duplicateDropped} trùng)`
                  : ''}
              </span>
            </div>

            <textarea
              id="transcript-student-ids-input"
              value={rawIdsText}
              disabled={isRunning}
              onChange={(e) => {
                setRawIdsText(e.target.value);
                setPasteStatusFilter(new Set());
              }}
              rows={5}
              placeholder={'SWD00124\nNguyễn Văn An\ntran minh duc\n104224477'}
              className="w-full rounded-[var(--radius-md)] border border-border-hairline bg-surface-subtle/40 px-3 py-2.5 text-sm font-mono text-ink-primary placeholder:text-ink-muted/70 focus:outline-none focus:ring-2 focus:ring-cyan-500/35 focus:border-cyan-500 transition-colors resize-y disabled:opacity-60"
            />

            {pasteResolution.rawCount > 0 && (
              <div className="space-y-2.5 rounded-[var(--radius-md)] border border-border-hairline bg-surface-subtle/40 p-3">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-ink-secondary">
                  <span>
                    Khớp theo mã/login: <strong className="text-ink-primary tabular-nums">{pasteResolution.matchedById}</strong>
                  </span>
                  {pasteResolution.matchedByName > 0 && (
                    <span>
                      Khớp theo tên: <strong className="text-emerald-700 tabular-nums">{pasteResolution.matchedByName}</strong>
                    </span>
                  )}
                  {pasteResolution.unmatchedRaw > 0 && (
                    <span>
                      Mã ngoài hồ sơ: <strong className="text-amber-700 tabular-nums">{pasteResolution.unmatchedRaw}</strong>
                    </span>
                  )}
                  {pasteResolution.unmatchedNames.length > 0 && (
                    <span className="text-rose-700">
                      Không tìm thấy tên: {pasteResolution.unmatchedNames.slice(0, 3).join(', ')}
                      {pasteResolution.unmatchedNames.length > 3
                        ? ` (+${pasteResolution.unmatchedNames.length - 3})`
                        : ''}
                    </span>
                  )}
                </div>

                {pasteStatusOptions.length > 1 && (
                  <StatusMultiFilterBar
                    options={pasteStatusOptions}
                    selectedStatuses={pasteStatusFilter}
                    disabled={isRunning}
                    onToggleStatus={(key) => {
                      setPasteStatusFilter((prev) => {
                        const next = new Set(prev);
                        if (next.has(key)) next.delete(key);
                        else next.add(key);
                        return next;
                      });
                    }}
                    onClearStatuses={() => setPasteStatusFilter(new Set())}
                    compact
                  />
                )}
              </div>
            )}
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

            {loadedClassStudents.length > 0 && (
              <div className="space-y-2.5 rounded-[var(--radius-md)] border border-border-hairline bg-surface-subtle/40 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-ink-primary tabular-nums">
                    Lọc trước khi tải: {filteredClassStudents.length} / {loadedClassStudents.length} SV
                  </span>
                  <div className="relative w-full sm:w-60">
                    <Search className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={classStudentSearch}
                      disabled={isRunning}
                      onChange={(e) => setClassStudentSearch(e.target.value)}
                      placeholder="Lọc tên (không dấu) / mã SV…"
                      className="w-full h-8 rounded-[var(--radius-md)] border border-border-hairline bg-surface pl-8 pr-2.5 text-xs text-ink-primary placeholder:text-ink-muted/75 focus:outline-none focus:ring-2 focus:ring-cyan-500/35 focus:border-cyan-500 disabled:opacity-60"
                    />
                  </div>
                </div>

                {classStatusOptions.length > 0 && (
                  <StatusMultiFilterBar
                    options={classStatusOptions}
                    selectedStatuses={classStatusFilter}
                    disabled={isRunning}
                    onToggleStatus={(key) => {
                      setClassStatusFilter((prev) => {
                        const next = new Set(prev);
                        if (next.has(key)) next.delete(key);
                        else next.add(key);
                        return next;
                      });
                    }}
                    onClearStatuses={() => setClassStatusFilter(new Set())}
                    compact
                  />
                )}
              </div>
            )}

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
              disabled={isZipping || (hasResultFilters && filteredSuccessCount === 0)}
              onClick={() =>
                void packageAndDownloadZip(hasResultFilters ? filteredRows : rows)
              }
            >
              {isZipping ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FileArchive className="w-4 h-4" />
              )}
              {hasResultFilters
                ? `Tải ZIP đang lọc (${filteredSuccessCount})`
                : `Tải ZIP (${stats.success})`}
            </Button>
          )}

          {(rawIdsText.length > 0 ||
            cookiesInput.length > 0 ||
            rows.length > 0 ||
            smartSelectedIds.size > 0) &&
            !isRunning && (
              <Button
                variant="ghost"
                size="md"
                onClick={() => {
                  handleClearResults();
                  setRawIdsText('');
                  setPasteStatusFilter(new Set());
                  setSmartSelectedIds(new Set());
                  setCookiesInput('');
                  setLoadedClassStudents([]);
                  setClassStudentSearch('');
                  setClassStatusFilter(new Set());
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

            {/* Smart Results Filters */}
            <div className="pt-2 space-y-2.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative w-full sm:w-64">
                  <Search className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={resultSearch}
                    onChange={(e) => setResultSearch(e.target.value)}
                    placeholder="Tìm mã SV, tên (không dấu), login…"
                    aria-label="Tìm trong kết quả tải"
                    className="w-full h-8 rounded-[var(--radius-md)] border border-border-hairline bg-surface pl-8 pr-2.5 text-xs text-ink-primary placeholder:text-ink-muted/75 focus:outline-none focus:ring-2 focus:ring-cyan-500/35 focus:border-cyan-500"
                  />
                </div>

                <select
                  value={resultFetchFilter}
                  onChange={(e) => setResultFetchFilter(e.target.value as 'all' | FetchStatus)}
                  aria-label="Lọc theo kết quả tải PDF"
                  className="h-8 rounded-[var(--radius-md)] border border-border-hairline bg-surface px-2.5 text-xs text-ink-primary focus:outline-none focus:ring-2 focus:ring-cyan-500/35 focus:border-cyan-500"
                >
                  <option value="all">Tất cả kết quả ({stats.total})</option>
                  <option value="success">Thành công ({stats.success})</option>
                  <option value="error">Lỗi ({stats.error})</option>
                  <option value="pending">Đang chờ</option>
                </select>

                {hasResultFilters && (
                  <span className="text-xs text-cyan-700 font-semibold tabular-nums">
                    Đang hiển thị {filteredRows.length} / {rows.length} dòng
                  </span>
                )}
              </div>

              {resultStudentStatusOptions.length > 0 && (
                <StatusMultiFilterBar
                  options={resultStudentStatusOptions}
                  selectedStatuses={resultStudentStatusFilter}
                  label="Lọc theo status SV"
                  onToggleStatus={(key) => {
                    setResultStudentStatusFilter((prev) => {
                      const next = new Set(prev);
                      if (next.has(key)) next.delete(key);
                      else next.add(key);
                      return next;
                    });
                  }}
                  onClearStatuses={() => setResultStudentStatusFilter(new Set())}
                  compact
                />
              )}
            </div>
          </div>

          <div className="overflow-x-auto -mx-4 px-4">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-border-hairline text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                  <th className="py-2 pr-3 w-12">STT</th>
                  <th className="py-2 pr-3 w-28">Student ID</th>
                  <th className="py-2 pr-3">Họ tên</th>
                  <th className="py-2 pr-3">Status SV</th>
                  <th className="py-2 pr-3 w-36">Login (swin360)</th>
                  <th className="py-2 pr-3 w-48">Kết quả tải</th>
                  <th className="py-2 pr-3 w-24 text-right">Dung lượng</th>
                  <th className="py-2 pl-3 w-36 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-hairline/70">
                {filteredRows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-ink-muted">
                      Không có dòng nào khớp với bộ lọc hiện tại.
                    </td>
                  </tr>
                ) : (
                  filteredRows.map((row, idx) => (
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
                      <td className="py-2.5 pr-3">
                        {row.studentStatus ? (
                          <StatusBadge variant={getStudentStatusVariant(row.studentStatus)}>
                            {row.studentStatus}
                          </StatusBadge>
                        ) : (
                          <span className="text-ink-muted/60">—</span>
                        )}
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
                  ))
                )}
              </tbody>
            </table>
          </div>
        </SectionCard>
      ) : (
        <EmptyState
          icon={<FileText className="w-6 h-6 text-cyan-600" />}
          title="Chưa có transcript nào được tải"
          description="Tìm theo tên/status sinh viên, dán danh sách mã/tên, hoặc chọn theo lớp phía trên rồi bấm Tải Transcript."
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
