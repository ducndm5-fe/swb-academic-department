import React, { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { AlertCircle, Loader2, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';

// Use locally bundled pdf.js worker (no external CDN required)
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorkerUrl;

interface PdfCanvasPreviewProps {
  blob: Blob;
}

const ZOOM_LEVELS = [0.75, 1, 1.25, 1.5, 1.75, 2];
const DEFAULT_ZOOM_INDEX = 2; // 1.25x for crisp transcript reading

export const PdfCanvasPreview: React.FC<PdfCanvasPreviewProps> = ({ blob }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState<number>(0);
  const [zoomIndex, setZoomIndex] = useState<number>(DEFAULT_ZOOM_INDEX);
  const [isLoadingDoc, setIsLoadingDoc] = useState<boolean>(true);
  const [isRendering, setIsRendering] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const scale = ZOOM_LEVELS[zoomIndex] || 1.25;

  // Load PDF document from in-memory Blob
  useEffect(() => {
    let cancelled = false;
    let loadingTask: pdfjsLib.PDFDocumentLoadingTask | null = null;

    const load = async () => {
      setIsLoadingDoc(true);
      setError(null);
      setNumPages(0);
      setPdfDoc(null);
      try {
        const buffer = await blob.arrayBuffer();
        if (cancelled) return;
        loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
        const doc = await loadingTask.promise;
        if (cancelled) {
          void loadingTask.destroy().catch(() => {});
          return;
        }
        setPdfDoc(doc);
        setNumPages(doc.numPages);
      } catch (err: any) {
        if (!cancelled) {
          setError(
            err?.message
              ? `Không thể hiển thị trước file PDF (${String(err.message).slice(0, 80)}).`
              : 'Không thể hiển thị trước file PDF này.'
          );
        }
      } finally {
        if (!cancelled) setIsLoadingDoc(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
      if (loadingTask) {
        void loadingTask.destroy().catch(() => {});
      }
    };
  }, [blob]);

  // Render all pages sequentially onto HiDPI canvases inside containerRef
  useEffect(() => {
    if (!pdfDoc || !containerRef.current) return;
    let cancelled = false;
    const renderTasks: Array<{ cancel: () => void }> = [];

    const renderPages = async () => {
      const container = containerRef.current;
      if (!container) return;

      setIsRendering(true);
      container.replaceChildren();

      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      try {
        for (let pageNumber = 1; pageNumber <= pdfDoc.numPages; pageNumber++) {
          if (cancelled) return;
          const page = await pdfDoc.getPage(pageNumber);
          if (cancelled) return;

          const viewport = page.getViewport({ scale });
          const wrapper = document.createElement('div');
          wrapper.className = 'flex flex-col items-center gap-1.5';

          const canvas = document.createElement('canvas');
          canvas.width = Math.floor(viewport.width * dpr);
          canvas.height = Math.floor(viewport.height * dpr);
          canvas.className =
            'bg-white shadow-md rounded-[var(--radius-sm)] border border-slate-200 max-w-none block';
          canvas.style.width = `${Math.floor(viewport.width)}px`;
          canvas.style.height = `${Math.floor(viewport.height)}px`;

          const ctx = canvas.getContext('2d');
          if (!ctx) continue;
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

          wrapper.appendChild(canvas);

          if (pdfDoc.numPages > 1) {
            const pageLabel = document.createElement('span');
            pageLabel.className = 'text-[11px] font-mono tabular-nums text-ink-muted';
            pageLabel.textContent = `Trang ${pageNumber} / ${pdfDoc.numPages}`;
            wrapper.appendChild(pageLabel);
          }

          container.appendChild(wrapper);

          const task = page.render({
            canvasContext: ctx,
            viewport,
            canvas,
          });
          renderTasks.push(task);
          await task.promise;
        }
      } catch (err: any) {
        if (!cancelled && err?.name !== 'RenderingCancelledException') {
          setError('Có lỗi khi vẽ trang PDF. Bạn vẫn có thể tải file PDF về máy để xem.');
        }
      } finally {
        if (!cancelled) setIsRendering(false);
      }
    };

    void renderPages();
    return () => {
      cancelled = true;
      for (const task of renderTasks) {
        try {
          task.cancel();
        } catch {
          // Ignore already completed render tasks
        }
      }
    };
  }, [pdfDoc, scale]);

  return (
    <div className="flex flex-col h-[75vh] bg-slate-100">
      {/* Compact Viewer Toolbar */}
      <div className="flex items-center justify-between gap-2 px-4 py-2 bg-surface border-b border-border-hairline shrink-0">
        <div className="flex items-center gap-2 text-xs text-ink-secondary font-medium tabular-nums">
          {numPages > 0 ? (
            <span>{numPages} trang</span>
          ) : isLoadingDoc ? (
            <span>Đang đọc PDF…</span>
          ) : (
            <span>Xem trước PDF</span>
          )}
          {isRendering && (
            <span className="inline-flex items-center gap-1 text-cyan-700">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Đang hiển thị…
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={zoomIndex <= 0 || isLoadingDoc}
            onClick={() => setZoomIndex((prev) => Math.max(prev - 1, 0))}
            title="Thu nhỏ"
            aria-label="Thu nhỏ PDF"
            className="p-1.5 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-ink-secondary hover:text-ink-primary hover:bg-surface-subtle disabled:opacity-40 transition-colors cursor-pointer"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="text-[11px] font-mono tabular-nums text-ink-primary w-12 text-center">
            {Math.round(scale * 100)}%
          </span>
          <button
            type="button"
            disabled={zoomIndex >= ZOOM_LEVELS.length - 1 || isLoadingDoc}
            onClick={() => setZoomIndex((prev) => Math.min(prev + 1, ZOOM_LEVELS.length - 1))}
            title="Phóng to"
            aria-label="Phóng to PDF"
            className="p-1.5 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-ink-secondary hover:text-ink-primary hover:bg-surface-subtle disabled:opacity-40 transition-colors cursor-pointer"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          {zoomIndex !== DEFAULT_ZOOM_INDEX && (
            <button
              type="button"
              onClick={() => setZoomIndex(DEFAULT_ZOOM_INDEX)}
              title="Đặt lại tỷ lệ"
              aria-label="Đặt lại tỷ lệ PDF"
              className="p-1.5 rounded-[var(--radius-sm)] border border-border-hairline bg-surface text-ink-secondary hover:text-ink-primary hover:bg-surface-subtle transition-colors cursor-pointer ml-1"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Canvas Container */}
      <div className="flex-1 overflow-auto p-4 sm:p-5">
        {isLoadingDoc ? (
          <div className="h-full flex flex-col items-center justify-center gap-2 text-sm text-ink-muted">
            <Loader2 className="w-6 h-6 animate-spin text-cyan-600" />
            <span>Đang mở bảng điểm PDF…</span>
          </div>
        ) : error ? (
          <div className="h-full flex flex-col items-center justify-center gap-2 text-center px-6">
            <AlertCircle className="w-7 h-7 text-rose-600" />
            <p className="text-sm font-medium text-ink-primary">{error}</p>
            <p className="text-xs text-ink-muted">
              Bạn hãy bấm nút &ldquo;Tải PDF&rdquo; bên dưới để mở trực tiếp trên máy.
            </p>
          </div>
        ) : (
          <div ref={containerRef} className="flex flex-col items-center gap-5 min-w-fit mx-auto" />
        )}
      </div>
    </div>
  );
};
