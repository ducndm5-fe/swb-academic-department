import React, { useMemo, useState } from 'react';
import { AlertTriangle, ClipboardPaste, Upload } from 'lucide-react';
import { CanvasAccessStatus, ParsedExcelPasteResult } from '../../types/canvasAccess';
import { parseExcelPasteText } from '../../services/canvasAccessService';
import { Button, ModalShell } from '../ui';

interface CanvasPasteImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultSemester: string;
  onConfirmImport: (
    parsed: ParsedExcelPasteResult,
    skipEmptyPlaceholderStaff: boolean
  ) => Promise<void>;
  isSubmitting: boolean;
}

export const CanvasPasteImportModal: React.FC<CanvasPasteImportModalProps> = ({
  isOpen,
  onClose,
  defaultSemester,
  onConfirmImport,
  isSubmitting,
}) => {
  const [rawText, setRawText] = useState('');
  const [tickMapsTo, setTickMapsTo] = useState<CanvasAccessStatus>('convenor');
  const [skipPlaceholders, setSkipPlaceholders] = useState(true);

  const parsed = useMemo(() => {
    if (!rawText.trim()) return null;
    return parseExcelPasteText(rawText, tickMapsTo, defaultSemester || undefined);
  }, [rawText, tickMapsTo, defaultSemester]);

  const handleImport = async () => {
    if (!parsed || parsed.rows.length === 0) return;
    await onConfirmImport(parsed, skipPlaceholders);
    setRawText('');
    onClose();
  };

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      title="Paste từ Excel / Google Sheets"
      subtitle="Hỗ trợ copy nguyên bảng gồm dòng handle, email @fe.edu.vn, @swin.edu.au và các dòng môn"
      icon={<ClipboardPaste className="w-4 h-4" />}
      maxWidthClass="max-w-4xl"
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-ink-primary mb-1">
              Giá trị &quot;tick&quot; / &quot;x&quot; / &quot;✓&quot; sẽ map thành:
            </label>
            <div className="inline-flex items-center gap-1 p-1 bg-surface-subtle rounded-[var(--radius-md)] border border-border-hairline">
              <button
                type="button"
                onClick={() => setTickMapsTo('convenor')}
                className={`px-3 py-1 rounded-[var(--radius-sm)] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  tickMapsTo === 'convenor'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-ink-secondary hover:text-ink-primary'
                }`}
              >
                Convenor
              </button>
              <button
                type="button"
                onClick={() => setTickMapsTo('ta')}
                className={`px-3 py-1 rounded-[var(--radius-sm)] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  tickMapsTo === 'ta'
                    ? 'bg-amber-500 text-white shadow-xs'
                    : 'text-ink-secondary hover:text-ink-primary'
                }`}
              >
                TA
              </button>
            </div>
            <p className="text-[11px] text-ink-muted mt-1">
              Ô ghi rõ <code className="font-mono">convenor</code> hoặc <code className="font-mono">ta</code> luôn được nhận diện đúng.
            </p>
          </div>

          <div className="flex items-start md:items-center md:justify-end">
            <label className="inline-flex items-center gap-2 text-xs text-ink-secondary cursor-pointer select-none">
              <input
                type="checkbox"
                checked={skipPlaceholders}
                onChange={(e) => setSkipPlaceholders(e.target.checked)}
                className="accent-brand-navy"
              />
              <span>Tự bỏ qua cột mẫu trống (vd: gv_a, gvb)</span>
            </label>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-ink-primary mb-1">
            Dán dữ liệu bảng (TSV — Ctrl/Cmd + V trực tiếp từ Excel)
          </label>
          <textarea
            rows={7}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder={`Semester\tMajor\tSubj_code\tSubj_name\tLink_canvas\tducndm5\thadtt61\n\t\t\t\t\tducndm5@fe.edu.vn\thadtt61@fe.edu.vn\n\t\t\t\t\tdangminhducnguyen@swin.edu.au\tthuhado@swin.edu.au\nSep-26\tMCMN\tMDA10008\tGlobal Media Industries\thttps://swinburne.instructure.com/courses/77917\ttick\ttick`}
            className="w-full px-3 py-2.5 rounded-[var(--radius-md)] border border-border-hairline bg-surface font-mono text-[11px] text-ink-primary focus:outline-none focus:ring-2 focus:ring-brand-navy/20 resize-y"
          />
        </div>

        {parsed && (
          <div className="space-y-3 border-t border-border-hairline pt-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-secondary">
              <span>
                Phát hiện <strong className="font-mono tabular-nums text-ink-primary">{parsed.rows.length}</strong> dòng môn
              </span>
              <span aria-hidden="true">·</span>
              <span>
                <strong className="font-mono tabular-nums text-ink-primary">{parsed.staffColumns.length}</strong> cột nhân sự
              </span>
              {parsed.detectedSemesters.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    Học kỳ: <strong className="font-mono text-ink-primary">{parsed.detectedSemesters.join(', ')}</strong>
                  </span>
                </>
              )}
            </div>

            {parsed.warnings.length > 0 && (
              <div className="rounded-[var(--radius-md)] border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 space-y-1">
                {parsed.warnings.map((w, i) => (
                  <div key={i} className="flex items-start gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600" />
                    <span>{w}</span>
                  </div>
                ))}
              </div>
            )}

            {parsed.staffColumns.length > 0 && (
              <div className="text-[11px] text-ink-secondary">
                <span className="font-semibold text-ink-primary">Cột nhân sự: </span>
                {parsed.staffColumns.map((s) => (
                  <span key={s.handle} className="inline-block mr-2 font-mono">
                    {s.handle}
                    {s.email_swin ? ` (${s.email_swin})` : ''}
                  </span>
                ))}
              </div>
            )}

            {parsed.rows.length > 0 && (
              <div className="max-h-52 overflow-auto border border-border-hairline rounded-[var(--radius-md)]">
                <table className="w-full text-[11px] border-collapse">
                  <thead className="sticky top-0 bg-surface-subtle border-b border-border-hairline text-ink-secondary">
                    <tr>
                      <th className="text-left px-2.5 py-1.5 font-semibold">Semester</th>
                      <th className="text-left px-2.5 py-1.5 font-semibold">Major</th>
                      <th className="text-left px-2.5 py-1.5 font-semibold">Code</th>
                      <th className="text-left px-2.5 py-1.5 font-semibold">Subject name</th>
                      <th className="text-left px-2.5 py-1.5 font-semibold">Canvas</th>
                      <th className="text-left px-2.5 py-1.5 font-semibold">Access ticks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-hairline/70">
                    {parsed.rows.slice(0, 12).map((r, i) => {
                      const ticks = Object.entries(r.accessByHandle);
                      return (
                        <tr key={`${r.semester}-${r.subj_code}-${i}`}>
                          <td className="px-2.5 py-1.5 font-mono whitespace-nowrap">{r.semester}</td>
                          <td className="px-2.5 py-1.5 whitespace-nowrap">{r.major || '—'}</td>
                          <td className="px-2.5 py-1.5 font-mono font-semibold whitespace-nowrap">{r.subj_code}</td>
                          <td className="px-2.5 py-1.5 truncate max-w-[240px]">{r.subj_name}</td>
                          <td className="px-2.5 py-1.5 font-mono truncate max-w-[160px] text-ink-muted">
                            {r.link_canvas || '—'}
                          </td>
                          <td className="px-2.5 py-1.5 font-mono text-ink-secondary">
                            {ticks.length > 0
                              ? ticks.map(([h, st]) => `${h}:${st === 'convenor' ? 'C' : 'TA'}`).join(', ')
                              : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {parsed.rows.length > 12 && (
                  <div className="px-2.5 py-1.5 text-[11px] text-ink-muted border-t border-border-hairline bg-surface-subtle/50">
                    …và {parsed.rows.length - 12} dòng khác
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-border-hairline">
          <Button variant="outline" size="sm" onClick={onClose} disabled={isSubmitting}>
            Hủy
          </Button>
          <Button
            variant="navy"
            size="sm"
            onClick={handleImport}
            disabled={!parsed || parsed.rows.length === 0 || isSubmitting}
            loading={isSubmitting}
          >
            <Upload className="w-3.5 h-3.5" />
            <span>
              Import {parsed && parsed.rows.length > 0 ? `${parsed.rows.length} dòng` : 'dữ liệu'}
            </span>
          </Button>
        </div>
      </div>
    </ModalShell>
  );
};
