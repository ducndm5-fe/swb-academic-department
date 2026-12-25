import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  ChevronLeft,
  ChevronRight,
  Eraser,
  ListFilter,
  Loader2,
  Maximize2,
  QrCode,
  Search,
  Trash2,
  Users,
  AlertCircle,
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
import { Button, EmptyState, ModalShell, SectionCard, StatusBadge } from '../ui';
import {
  SmartStudentFilterPanel,
  StatusMultiFilterBar,
} from './SmartStudentFilterPanel';
import {
  IndexedStudent,
  buildStatusOptions,
  getStudentStatusVariant,
  indexStudentsForPool,
  matchesTextTokens,
  normalizeStatusKey,
  resolveSmartPasteInput,
} from './studentPoolUtils';

interface QrPoolViewProps {
  datasetStudents?: Student[];
}

type InputMode = 'smart' | 'ids' | 'class';

interface QrStudentItem {
  id: string;
  studentId: string;
  fullName?: string;
  className?: string;
  status?: string;
  intake?: string;
  major?: string;
  dataUrl?: string;
}

const SIZE_LEVELS: Array<{
  value: number;
  bitmapPx: number;
  label: string;
  maxWidthClass: string;
}> = [
  { value: 150, bitmapPx: 240, label: '150px', maxWidthClass: 'max-w-[116px]' },
  { value: 200, bitmapPx: 300, label: '200px', maxWidthClass: 'max-w-[140px]' },
  { value: 250, bitmapPx: 360, label: '250px', maxWidthClass: 'max-w-[164px]' },
  { value: 300, bitmapPx: 420, label: '300px', maxWidthClass: 'max-w-[188px]' },
  { value: 350, bitmapPx: 500, label: '350px', maxWidthClass: 'max-w-[212px]' },
  { value: 400, bitmapPx: 580, label: '400px', maxWidthClass: 'max-w-full' },
];

export const QrPoolView: React.FC<QrPoolViewProps> = ({ datasetStudents = [] }) => {
  // Strictly in-memory session state — cleared automatically on refresh or Clear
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
  const [isLoadingStudents, setIsLoadingStudents] = useState<boolean>(false);
  const [classError, setClassError] = useState<string | null>(null);

  // Displayed QR items (ephemeral)
  const [items, setItems] = useState<QrStudentItem[]>([]);
  const [sourceLabel, setSourceLabel] = useState<string>('');
  const [isGenerating, setIsGenerating] = useState<boolean>(false);

  // Display & result filter controls
  const [sizeStepIndex, setSizeStepIndex] = useState<number>(2); // default 250px
  const [showStudentName, setShowStudentName] = useState<boolean>(true);
  const [showStudentStatus, setShowStudentStatus] = useState<boolean>(true);
  const [showIndex, setShowIndex] = useState<boolean>(true);
  const [gridSearch, setGridSearch] = useState<string>('');
  const [gridStatusFilter, setGridStatusFilter] = useState<Set<string>>(new Set());

  // Zoom preview modal
  const [zoomIndex, setZoomIndex] = useState<number | null>(null);
  const [zoomDataUrl, setZoomDataUrl] = useState<string>('');

  const generationTokenRef = useRef<number>(0);

  const activeSizeConfig = SIZE_LEVELS[sizeStepIndex] || SIZE_LEVELS[2];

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

  // Lookup map from already-loaded academic dataset to enrich pasted Student IDs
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

  const parsedPreviewIds = useMemo(
    () => filteredPasteTargets.map((t) => t.studentId),
    [filteredPasteTargets]
  );

  // Generate QR data URLs in-browser for current items whenever items list or bitmap resolution changes
  const renderQrBitmaps = useCallback(async (targetItems: QrStudentItem[], bitmapPx: number) => {
    const token = ++generationTokenRef.current;
    if (targetItems.length === 0) {
      setIsGenerating(false);
      return;
    }

    setIsGenerating(true);
    try {
      const results = await Promise.all(
        targetItems.map(async (item) => {
          try {
            const url = await QRCode.toDataURL(item.studentId, {
              width: bitmapPx,
              margin: 2,
              errorCorrectionLevel: 'M',
              color: {
                dark: '#0f172a',
                light: '#ffffff',
              },
            });
            return { ...item, dataUrl: url };
          } catch {
            return { ...item, dataUrl: undefined };
          }
        })
      );

      if (generationTokenRef.current === token) {
        setItems(results);
      }
    } finally {
      if (generationTokenRef.current === token) {
        setIsGenerating(false);
      }
    }
  }, []);

  // Re-generate sharper bitmaps if resolution slider moves while items are on screen
  const prevBitmapPxRef = useRef<number>(activeSizeConfig.bitmapPx);
  useEffect(() => {
    if (prevBitmapPxRef.current === activeSizeConfig.bitmapPx) return;
    prevBitmapPxRef.current = activeSizeConfig.bitmapPx;
    if (items.length > 0) {
      void renderQrBitmaps(items, activeSizeConfig.bitmapPx);
    }
  }, [activeSizeConfig.bitmapPx, items, renderQrBitmaps]);

  // Load available terms from normalized `terms` table (with fallback to `course_list`)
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

  // Keep selectedClassName in sync if search narrows list
  useEffect(() => {
    if (
      filteredClasses.length > 0 &&
      !filteredClasses.some((c) => c.className === selectedClassName)
    ) {
      setSelectedClassName(filteredClasses[0].className);
    }
  }, [filteredClasses, selectedClassName]);

  const handleGenerateFromSmart = (selected: IndexedStudent[]) => {
    if (selected.length === 0) return;
    const nextItems: QrStudentItem[] = selected.map((item, idx) => ({
      id: `${item.studentId}-${idx}`,
      studentId: item.studentId,
      fullName: item.student.full_name || undefined,
      status: item.student.status || undefined,
      intake: item.intakeValue || undefined,
      major: item.majorValue || undefined,
    }));
    setGridSearch('');
    setGridStatusFilter(new Set());
    setZoomIndex(null);
    setSourceLabel(`Tìm & lọc thông minh · ${nextItems.length} SV`);
    setItems(nextItems);
    void renderQrBitmaps(nextItems, activeSizeConfig.bitmapPx);
  };

  const handleGenerateFromIds = () => {
    if (filteredPasteTargets.length === 0) return;
    const nextItems: QrStudentItem[] = filteredPasteTargets.map((target, idx) => ({
      id: `${target.studentId}-${idx}`,
      studentId: target.studentId,
      fullName: target.fullName,
      status: target.status,
      intake: target.intake,
      major: target.major,
    }));
    setGridSearch('');
    setGridStatusFilter(new Set());
    setZoomIndex(null);
    setSourceLabel(`Danh sách dán tay · ${nextItems.length} mã`);
    setItems(nextItems);
    void renderQrBitmaps(nextItems, activeSizeConfig.bitmapPx);
  };

  const handleLoadClassStudents = async () => {
    const selectedTerm = terms.find((t) => t.key === selectedTermKey);
    if (!selectedTerm || !selectedClassName) return;

    setIsLoadingStudents(true);
    setClassError(null);
    try {
      const nextItems: QrStudentItem[] = await loadCoreClassStudents(
        selectedTerm,
        selectedClassName,
        deduplicate,
        studentLookup
      );

      if (nextItems.length === 0) {
        setClassError(
          `Không tìm thấy sinh viên nào của lớp "${selectedClassName}" (${selectedTerm.label}).`
        );
        return;
      }

      setGridSearch('');
      setGridStatusFilter(new Set());
      setZoomIndex(null);
      setSourceLabel(`Lớp ${selectedClassName} · ${selectedTerm.label}`);
      setItems(nextItems);
      void renderQrBitmaps(nextItems, activeSizeConfig.bitmapPx);
    } catch (err: any) {
      setClassError(err?.message || 'Không thể tải danh sách sinh viên của lớp này.');
    } finally {
      setIsLoadingStudents(false);
    }
  };

  const handleClearScreen = () => {
    generationTokenRef.current += 1;
    setItems([]);
    setSourceLabel('');
    setGridSearch('');
    setGridStatusFilter(new Set());
    setZoomIndex(null);
    setClassError(null);
    setIsGenerating(false);
  };

  const handleClearAll = () => {
    handleClearScreen();
    setRawIdsText('');
    setPasteStatusFilter(new Set());
    setSmartSelectedIds(new Set());
  };

  const gridStatusOptions = useMemo(
    () => buildStatusOptions(items),
    [items]
  );

  const filteredItems = useMemo(() => {
    const qNorm = removeVietnameseAccents(gridSearch);
    return items.filter((item) => {
      if (
        gridStatusFilter.size > 0 &&
        !gridStatusFilter.has(normalizeStatusKey(item.status))
      ) {
        return false;
      }
      if (!qNorm) return true;
      const hay = removeVietnameseAccents(
        [item.studentId, item.fullName || '', item.status || '', item.className || ''].join(' ')
      );
      return matchesTextTokens(hay, qNorm);
    });
  }, [items, gridSearch, gridStatusFilter]);

  const zoomedItem = zoomIndex !== null ? filteredItems[zoomIndex] ?? null : null;

  // Render crisp high-resolution QR code inside zoom preview modal
  useEffect(() => {
    if (!zoomedItem) {
      setZoomDataUrl('');
      return;
    }
    let cancelled = false;
    void QRCode.toDataURL(zoomedItem.studentId, {
      width: 520,
      margin: 2,
      errorCorrectionLevel: 'H',
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    }).then((url) => {
      if (!cancelled) setZoomDataUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, [zoomedItem]);

  // Arrow key navigation when zoom modal is open
  useEffect(() => {
    if (zoomIndex === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') {
        setZoomIndex((prev) =>
          prev === null ? null : Math.min(prev + 1, filteredItems.length - 1)
        );
      } else if (e.key === 'ArrowLeft') {
        setZoomIndex((prev) => (prev === null ? null : Math.max(prev - 1, 0)));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [zoomIndex, filteredItems.length]);

  const selectedTermObj = terms.find((t) => t.key === selectedTermKey);
  const selectedClassObj = classes.find((c) => c.className === selectedClassName);

  return (
    <div className="space-y-5">
      {/* Header Card */}
      <SectionCard padding="sm" className="px-4 py-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-[var(--radius-md)] bg-cyan-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <QrCode className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-medium text-ink-muted">Material support</div>
              <h1 className="text-lg font-extrabold text-ink-primary tracking-tight leading-tight">
                QR pool
              </h1>
              <p className="text-xs text-ink-secondary mt-0.5">
                Hiển thị trực tiếp mã QR check-in/check-out theo 5 cột từ Student ID ngay trên trình duyệt — không cần cookie, không tải file, tự xóa khi refresh trang.
              </p>
            </div>
          </div>

          {items.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              onClick={handleClearScreen}
              className="shrink-0"
            >
              <Eraser className="w-3.5 h-3.5" />
              Xóa màn hình
            </Button>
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
              onClick={() => {
                setMode('smart');
                setClassError(null);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-semibold transition-colors whitespace-nowrap ${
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
              onClick={() => {
                setMode('ids');
                setClassError(null);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-semibold transition-colors whitespace-nowrap ${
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
              onClick={() => {
                setMode('class');
                setClassError(null);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-semibold transition-colors whitespace-nowrap ${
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
              onChange={(e) => setDeduplicate(e.target.checked)}
              className="w-4 h-4 rounded accent-cyan-600 cursor-pointer"
            />
            Loại bỏ mã trùng lặp
          </label>
        </div>

        {mode === 'smart' ? (
          <SmartStudentFilterPanel
            indexedStudents={indexedStudents}
            isLoadingStudents={isLoadingFallbackStudents}
            selectedIds={smartSelectedIds}
            onChangeSelectedIds={setSmartSelectedIds}
            disabled={isGenerating}
            primaryActionLabel="Tạo QR"
            onApplySelection={handleGenerateFromSmart}
          />
        ) : mode === 'ids' ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="qr-student-ids-input"
                className="text-xs font-semibold text-ink-primary"
              >
                Dán danh sách mã SV, login, mã Úc hoặc họ tên sinh viên (không dấu đều nhận diện được)
              </label>
              <span className="text-xs font-mono tabular-nums text-ink-muted">
                {parsedPreviewIds.length} mã
                {pasteResolution.duplicateDropped > 0
                  ? ` (đã lọc ${pasteResolution.duplicateDropped} trùng)`
                  : ''}
              </span>
            </div>

            <textarea
              id="qr-student-ids-input"
              value={rawIdsText}
              onChange={(e) => {
                setRawIdsText(e.target.value);
                setPasteStatusFilter(new Set());
              }}
              rows={5}
              placeholder={'SWD00124\nNguyễn Văn An\ntran minh duc\n104224477'}
              className="w-full rounded-[var(--radius-md)] border border-border-hairline bg-surface-subtle/40 px-3 py-2.5 text-sm font-mono text-ink-primary placeholder:text-ink-muted/70 focus:outline-none focus:ring-2 focus:ring-cyan-500/35 focus:border-cyan-500 transition-colors resize-y"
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
                      Mã ngoài hồ sơ (vẫn tạo QR): <strong className="text-amber-700 tabular-nums">{pasteResolution.unmatchedRaw}</strong>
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

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleGenerateFromIds}
                disabled={parsedPreviewIds.length === 0 || isGenerating}
                className="inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-[var(--radius-md)] bg-cyan-600 text-white hover:bg-cyan-700 border border-transparent shadow-(--shadow-card) transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500/40 focus-visible:ring-offset-1 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isGenerating ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <QrCode className="w-4 h-4" />
                )}
                Tạo QR ({parsedPreviewIds.length})
              </button>

              {(rawIdsText.length > 0 || items.length > 0) && (
                <Button
                  variant="ghost"
                  size="md"
                  onClick={handleClearAll}
                >
                  <Trash2 className="w-4 h-4" />
                  Xóa tất cả
                </Button>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-3 space-y-1.5">
                <label
                  htmlFor="qr-term-select"
                  className="block text-xs font-semibold text-ink-primary"
                >
                  Kỳ học
                </label>
                <select
                  id="qr-term-select"
                  value={selectedTermKey}
                  onChange={(e) => setSelectedTermKey(e.target.value)}
                  disabled={isLoadingTerms || terms.length === 0}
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
                  htmlFor="qr-class-search"
                  className="block text-xs font-semibold text-ink-primary"
                >
                  Lọc nhanh lớp / môn
                </label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="qr-class-search"
                    type="text"
                    value={classSearch}
                    onChange={(e) => setClassSearch(e.target.value)}
                    placeholder="Ví dụ: BUS, COS10009…"
                    className="w-full h-9 rounded-[var(--radius-md)] border border-border-hairline bg-surface pl-8 pr-3 text-sm text-ink-primary placeholder:text-ink-muted/70 focus:outline-none focus:ring-2 focus:ring-cyan-500/35 focus:border-cyan-500"
                  />
                </div>
              </div>

              <div className="md:col-span-5 space-y-1.5">
                <label
                  htmlFor="qr-class-select"
                  className="block text-xs font-semibold text-ink-primary"
                >
                  Lớp học ({filteredClasses.length})
                </label>
                <select
                  id="qr-class-select"
                  value={selectedClassName}
                  onChange={(e) => setSelectedClassName(e.target.value)}
                  disabled={isLoadingClasses || filteredClasses.length === 0}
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

            {selectedClassObj && selectedClassObj.subjectName && (
              <p className="text-xs text-ink-muted">
                Môn học:{' '}
                <span className="font-medium text-ink-secondary">
                  {selectedClassObj.subjectCode ? `${selectedClassObj.subjectCode} — ` : ''}
                  {selectedClassObj.subjectName}
                </span>
                {selectedTermObj ? ` (${selectedTermObj.label})` : ''}
              </p>
            )}

            {classError && (
              <div className="flex items-start gap-2 rounded-[var(--radius-md)] border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{classError}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleLoadClassStudents}
                disabled={!selectedTermKey || !selectedClassName || isLoadingStudents || isGenerating}
                className="inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-[var(--radius-md)] bg-cyan-600 text-white hover:bg-cyan-700 border border-transparent shadow-(--shadow-card) transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500/40 focus-visible:ring-offset-1 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isLoadingStudents ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Users className="w-4 h-4" />
                )}
                Hiển thị QR lớp
              </button>
            </div>
          </div>
        )}
      </SectionCard>

      {/* Toolbar & 5-Column QR Grid */}
      {items.length > 0 ? (
        <SectionCard padding="md" className="space-y-4">
          <div className="space-y-3 pb-3 border-b border-border-hairline">
            <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <div className="text-sm font-bold text-ink-primary tabular-nums">
                  {filteredItems.length}
                  {gridSearch.trim() || gridStatusFilter.size > 0
                    ? ` / ${items.length}`
                    : ''}{' '}
                  mã QR
                </div>
                {sourceLabel && (
                  <span className="text-xs text-ink-muted">{sourceLabel}</span>
                )}
                {isGenerating && (
                  <span className="inline-flex items-center gap-1.5 text-xs text-cyan-700 font-medium">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Đang tạo QR…
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {/* Search inside rendered QR grid */}
                <div className="relative w-full sm:w-56">
                  <Search className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={gridSearch}
                    onChange={(e) => setGridSearch(e.target.value)}
                    placeholder="Tìm tên (không dấu) / mã SV…"
                    aria-label="Tìm kiếm trong danh sách QR"
                    className="w-full h-8 rounded-[var(--radius-md)] border border-border-hairline bg-surface-subtle/50 pl-8 pr-2.5 text-xs text-ink-primary placeholder:text-ink-muted/75 focus:outline-none focus:ring-2 focus:ring-cyan-500/35 focus:border-cyan-500"
                  />
                </div>

                {/* QR size slider */}
                <div className="flex items-center gap-2 text-xs text-ink-secondary">
                  <label htmlFor="qr-size-slider" className="font-medium whitespace-nowrap">
                    Cỡ QR:
                  </label>
                  <input
                    id="qr-size-slider"
                    type="range"
                    min={0}
                    max={SIZE_LEVELS.length - 1}
                    step={1}
                    value={sizeStepIndex}
                    onChange={(e) => setSizeStepIndex(Number(e.target.value))}
                    className="w-24 accent-cyan-600 cursor-pointer"
                  />
                  <span className="font-mono tabular-nums text-[11px] text-ink-muted w-10 text-right">
                    {activeSizeConfig.label}
                  </span>
                </div>

                <label className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary cursor-pointer select-none whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={showStudentName}
                    onChange={(e) => setShowStudentName(e.target.checked)}
                    className="w-3.5 h-3.5 rounded accent-cyan-600 cursor-pointer"
                  />
                  Hiện tên SV
                </label>

                <label className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary cursor-pointer select-none whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={showStudentStatus}
                    onChange={(e) => setShowStudentStatus(e.target.checked)}
                    className="w-3.5 h-3.5 rounded accent-cyan-600 cursor-pointer"
                  />
                  Hiện status
                </label>

                <label className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary cursor-pointer select-none whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={showIndex}
                    onChange={(e) => setShowIndex(e.target.checked)}
                    className="w-3.5 h-3.5 rounded accent-cyan-600 cursor-pointer"
                  />
                  Hiện STT
                </label>
              </div>
            </div>

            {gridStatusOptions.length > 0 && (
              <StatusMultiFilterBar
                options={gridStatusOptions}
                selectedStatuses={gridStatusFilter}
                onToggleStatus={(key) => {
                  setZoomIndex(null);
                  setGridStatusFilter((prev) => {
                    const next = new Set(prev);
                    if (next.has(key)) next.delete(key);
                    else next.add(key);
                    return next;
                  });
                }}
                onClearStatuses={() => {
                  setZoomIndex(null);
                  setGridStatusFilter(new Set());
                }}
                compact
              />
            )}
          </div>

          {filteredItems.length === 0 ? (
            <div className="py-10 text-center text-sm text-ink-muted">
              Không có mã QR nào khớp với bộ lọc hiện tại.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5">
              {filteredItems.map((item, idx) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setZoomIndex(idx)}
                  title={`Phóng to QR của ${item.studentId}`}
                  className="group relative flex flex-col items-center rounded-[var(--radius-lg)] border border-border-hairline bg-surface p-3 text-center hover:border-cyan-400 hover:shadow-sm transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500/40"
                >
                  <div className="w-full flex items-center justify-between min-h-[18px] mb-1.5">
                    <span className="text-[11px] font-mono tabular-nums text-ink-muted">
                      {showIndex ? `#${idx + 1}` : ''}
                    </span>
                    <Maximize2 className="w-3.5 h-3.5 text-ink-muted/60 group-hover:text-cyan-600 transition-colors" />
                  </div>

                  <div
                    className={`w-full ${activeSizeConfig.maxWidthClass} aspect-square flex items-center justify-center rounded-[var(--radius-md)] bg-white border border-slate-100 p-1.5 mx-auto transition-all`}
                  >
                    {item.dataUrl ? (
                      <img
                        src={item.dataUrl}
                        alt={`QR ${item.studentId}`}
                        className="w-full h-full object-contain block"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-ink-muted/40">
                        <Loader2 className="w-5 h-5 animate-spin" />
                      </div>
                    )}
                  </div>

                  <div className="mt-2.5 w-full min-w-0 space-y-1">
                    <div className="text-sm font-bold font-mono tracking-tight text-ink-primary truncate">
                      {item.studentId}
                    </div>
                    {showStudentName && item.fullName && (
                      <div
                        className="text-[11px] text-ink-secondary truncate"
                        title={item.fullName}
                      >
                        {item.fullName}
                      </div>
                    )}
                    {showStudentStatus && item.status && (
                      <div className="flex justify-center pt-0.5">
                        <StatusBadge
                          variant={getStudentStatusVariant(item.status)}
                          className="max-w-full truncate text-[10px] px-1.5"
                          title={item.status}
                        >
                          <span className="truncate max-w-[140px] block">{item.status}</span>
                        </StatusBadge>
                      </div>
                    )}
                  </div>
                </button>
              ))}
            </div>
          )}
        </SectionCard>
      ) : (
        <EmptyState
          icon={<QrCode className="w-6 h-6 text-cyan-600" />}
          title="Chưa có mã QR nào trên màn hình"
          description="Tìm theo tên/status sinh viên, dán danh sách mã/tên, hoặc chọn theo lớp phía trên để hiển thị mã QR trực tiếp theo 5 cột."
        />
      )}

      {/* Zoom Preview Modal for rapid desk scanning */}
      <ModalShell
        isOpen={zoomedItem !== null}
        onClose={() => setZoomIndex(null)}
        title={zoomedItem ? zoomedItem.studentId : ''}
        subtitle={
          zoomedItem
            ? [
                zoomedItem.fullName,
                zoomedItem.className ? `Lớp ${zoomedItem.className}` : '',
                zoomIndex !== null ? `STT ${zoomIndex + 1} / ${filteredItems.length}` : '',
              ]
                .filter(Boolean)
                .join(' · ')
            : ''
        }
        icon={<QrCode className="w-4 h-4 text-cyan-700" />}
        maxWidthClass="max-w-md"
        footer={
          <div className="w-full flex items-center justify-between gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={zoomIndex === null || zoomIndex <= 0}
              onClick={() => setZoomIndex((prev) => (prev === null ? null : Math.max(prev - 1, 0)))}
            >
              <ChevronLeft className="w-4 h-4" />
              Trước
            </Button>
            <span className="text-xs font-mono tabular-nums text-ink-muted">
              {zoomIndex !== null ? `${zoomIndex + 1} / ${filteredItems.length}` : ''}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={zoomIndex === null || zoomIndex >= filteredItems.length - 1}
              onClick={() =>
                setZoomIndex((prev) =>
                  prev === null ? null : Math.min(prev + 1, filteredItems.length - 1)
                )
              }
            >
              Sau
              <ChevronRight className="w-4 h-4" />
            </Button>
          </div>
        }
      >
        {zoomedItem && (
          <div className="flex flex-col items-center text-center py-2">
            <div className="w-72 h-72 max-w-full aspect-square rounded-[var(--radius-lg)] bg-white border border-border-hairline p-3 flex items-center justify-center shadow-xs">
              {zoomDataUrl ? (
                <img
                  src={zoomDataUrl}
                  alt={`QR ${zoomedItem.studentId}`}
                  className="w-full h-full object-contain block"
                />
              ) : (
                <Loader2 className="w-7 h-7 animate-spin text-cyan-600" />
              )}
            </div>
            <div className="mt-4 text-2xl font-extrabold font-mono tracking-tight text-ink-primary">
              {zoomedItem.studentId}
            </div>
            {zoomedItem.fullName && (
              <div className="mt-1 text-sm font-medium text-ink-secondary">
                {zoomedItem.fullName}
              </div>
            )}
            {zoomedItem.status && (
              <div className="mt-2">
                <StatusBadge variant={getStudentStatusVariant(zoomedItem.status)}>
                  {zoomedItem.status}
                </StatusBadge>
              </div>
            )}
            <p className="mt-3 text-[11px] text-ink-muted">
              Dùng phím mũi tên ← / → để chuyển nhanh giữa các sinh viên
            </p>
          </div>
        )}
      </ModalShell>
    </div>
  );
};
