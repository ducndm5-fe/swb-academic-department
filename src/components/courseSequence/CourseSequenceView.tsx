import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Layers,
  Award,
  Upload,
  Download,
  RefreshCw,
  Database,
  Loader2,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import {
  CourseInfo,
  DatasetState,
  MinorUnitRow,
  RecognizedMinorDefinition,
  SheetMapping,
} from '../../types';
import { PageHeaderBanner } from '../PageHeaderBanner';
import { Button, ModalShell } from '../ui';
import { SubjectListTab } from './SubjectListTab';
import { MajorSequenceTab } from './MajorSequenceTab';
import { MinorTab } from './MinorTab';
import {
  ParsedCourseSequenceWorkbook,
  exportCourseSequenceWorkbookToExcel,
  loadBundledSampleCourseSequence,
  loadMinorUnitsFromSupabase,
  loadSequenceMappingFromSupabase,
  loadSubjectListFromSupabase,
  parseCourseSequenceExcelFile,
  syncAllSequenceSheetsToSupabase,
  syncMinorUnitsToSupabase,
  syncSubjectListToSupabase,
} from '../../services/courseSequenceService';
import { setRuntimeMinorsCatalog, syncMinorCoursesIntoCatalog } from '../../utils/minorRules';

type SubTabKey = 'subjects' | 'majors' | 'minor';

interface CourseSequenceViewProps {
  dataset: DatasetState;
  onUpdateDataset: (patch: {
    courseCatalog?: Map<string, CourseInfo>;
    sequenceSheets?: Map<string, SheetMapping>;
    minorRows?: MinorUnitRow[];
    minorsCatalog?: RecognizedMinorDefinition[];
  }) => void;
}

export const CourseSequenceView: React.FC<CourseSequenceViewProps> = ({
  dataset,
  onUpdateDataset,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<SubTabKey>('subjects');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [hasMinorTable, setHasMinorTable] = useState(true);
  const [hasLevelColumn, setHasLevelColumn] = useState(true);
  const [dbCounts, setDbCounts] = useState<{
    subjects: number;
    sequenceRows: number;
    minorRows: number;
  } | null>(null);

  const [toast, setToast] = useState<{
    message: string;
    type: 'success' | 'error' | 'info';
  } | null>(null);

  // Import preview modal
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importPreview, setImportPreview] = useState<{
    sourceLabel: string;
    parsed: ParsedCourseSequenceWorkbook;
  } | null>(null);
  const [importOptions, setImportOptions] = useState({
    subjects: true,
    majors: true,
    minor: true,
    mode: 'upsert' as 'upsert' | 'replace',
  });
  const [isImporting, setIsImporting] = useState(false);
  const [isLoadingSample, setIsLoadingSample] = useState(false);

  const notify = useCallback((message: string, type: 'success' | 'error' | 'info' = 'info') => {
    setToast({ message, type });
    window.setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 4500);
  }, []);

  const refreshFromSupabase = useCallback(async (showSuccessToast = false) => {
    setIsRefreshing(true);
    try {
      const [subjRes, seqRes, minorRes] = await Promise.all([
        loadSubjectListFromSupabase(),
        loadSequenceMappingFromSupabase(),
        loadMinorUnitsFromSupabase(),
      ]);

      setHasLevelColumn(subjRes.hasLevelColumn);
      setHasMinorTable(!minorRes.missingTable);
      setDbCounts({
        subjects: subjRes.catalog.size,
        sequenceRows: seqRes.rowCount,
        minorRows: minorRes.rows.length,
      });

      const patch: Parameters<CourseSequenceViewProps['onUpdateDataset']>[0] = {};
      if (!subjRes.missingTable && !subjRes.error && subjRes.catalog.size > 0) {
        patch.courseCatalog = new Map(subjRes.catalog);
      }
      if (!seqRes.missingTable && !seqRes.error && seqRes.sheets.size > 0) {
        patch.sequenceSheets = new Map(seqRes.sheets);
      }
      if (!minorRes.missingTable && !minorRes.error && minorRes.rows.length > 0) {
        const minorsCatalog = setRuntimeMinorsCatalog(minorRes.rows);
        patch.minorRows = minorRes.rows;
        patch.minorsCatalog = minorsCatalog;
        if (patch.courseCatalog) {
          syncMinorCoursesIntoCatalog(patch.courseCatalog, minorRes.rows);
        }
      }

      if (Object.keys(patch).length > 0) {
        onUpdateDataset(patch);
      }

      const errors = [subjRes.error, seqRes.error, minorRes.error].filter(Boolean);
      if (errors.length > 0) {
        notify(`Lỗi tải từ Supabase: ${errors.join(' · ')}`, 'error');
      } else if (showSuccessToast) {
        notify(
          `Đã đồng bộ từ Supabase: ${subjRes.catalog.size} môn · ${seqRes.sheets.size} chuyên ngành · ${minorRes.rows.length} dòng Minor.`,
          'success'
        );
      }
    } finally {
      setIsRefreshing(false);
    }
  }, [notify, onUpdateDataset]);

  useEffect(() => {
    void refreshFromSupabase(false);
    // Only inspect DB schema/counts once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = await parseCourseSequenceExcelFile(file);
      setImportOptions({
        subjects: parsed.courseCatalog.size > 0,
        majors: parsed.sequenceSheets.size > 0,
        minor: parsed.minorRows.length > 0,
        mode: 'upsert',
      });
      setImportPreview({ sourceLabel: file.name, parsed });
    } catch (err: any) {
      notify(`Không thể đọc file Excel: ${err?.message || String(err)}`, 'error');
    }
  };

  const handleLoadSamplePreview = async () => {
    setIsLoadingSample(true);
    try {
      const parsed = await loadBundledSampleCourseSequence();
      setImportOptions({
        subjects: parsed.courseCatalog.size > 0,
        majors: parsed.sequenceSheets.size > 0,
        minor: parsed.minorRows.length > 0,
        mode: 'upsert',
      });
      setImportPreview({
        sourceLabel: 'assets/sample/course_sequence_mapping.xlsx',
        parsed,
      });
    } catch (err: any) {
      notify(err?.message || 'Không thể tải file Excel mẫu.', 'error');
    } finally {
      setIsLoadingSample(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!importPreview) return;
    const { parsed } = importPreview;
    setIsImporting(true);
    const messages: string[] = [];
    const errors: string[] = [];

    try {
      if (importOptions.subjects && parsed.courseCatalog.size > 0) {
        const res = await syncSubjectListToSupabase(
          Array.from(parsed.courseCatalog.values()),
          importOptions.mode
        );
        if (res.success) messages.push(`Subject List: ${res.count} môn`);
        else errors.push(`Subject List: ${res.error}`);
      }

      if (importOptions.majors && parsed.sequenceSheets.size > 0) {
        const res = await syncAllSequenceSheetsToSupabase(parsed.sequenceSheets);
        if (res.success) {
          messages.push(`Sequence: ${parsed.sequenceSheets.size} chuyên ngành (${res.rowCount} dòng)`);
        } else {
          errors.push(`Sequence: ${res.error}`);
        }
      }

      if (importOptions.minor && parsed.minorRows.length > 0) {
        const res = await syncMinorUnitsToSupabase(parsed.minorRows, importOptions.mode);
        if (res.success) messages.push(`Minor: ${res.count} dòng`);
        else errors.push(`Minor: ${res.error}`);
      }

      setImportPreview(null);

      if (errors.length > 0) {
        notify(`Import có lỗi — ${errors.join(' | ')}`, 'error');
      } else if (messages.length > 0) {
        notify(`Đã đồng bộ lên Supabase: ${messages.join(' · ')}.`, 'success');
      }

      await refreshFromSupabase(false);
    } finally {
      setIsImporting(false);
    }
  };

  const handleCatalogChange = useCallback(
    (nextCatalog: Map<string, CourseInfo>) => {
      onUpdateDataset({ courseCatalog: nextCatalog });
      setDbCounts((prev) => (prev ? { ...prev, subjects: nextCatalog.size } : prev));
    },
    [onUpdateDataset]
  );

  const handleSheetsChange = useCallback(
    (nextSheets: Map<string, SheetMapping>) => {
      onUpdateDataset({ sequenceSheets: nextSheets });
    },
    [onUpdateDataset]
  );

  const handleMinorRowsChange = useCallback(
    (nextRows: MinorUnitRow[]) => {
      const nextMinorsCatalog = setRuntimeMinorsCatalog(nextRows);
      const nextCatalog = new Map(dataset.courseCatalog);
      syncMinorCoursesIntoCatalog(nextCatalog, nextRows);
      onUpdateDataset({
        minorRows: nextRows,
        minorsCatalog: nextMinorsCatalog,
        courseCatalog: nextCatalog,
      });
      setDbCounts((prev) => (prev ? { ...prev, minorRows: nextRows.length } : prev));
    },
    [dataset.courseCatalog, onUpdateDataset]
  );

  const minorRows = dataset.minorRows || [];
  const totalMinorPrograms = dataset.minorsCatalog?.length || 0;

  return (
    <div className="space-y-5">
      <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx,.xls"
        className="hidden"
        onChange={handleFileChange}
      />

      <PageHeaderBanner
        section="Curriculum & Planning"
        tab="Course sequence"
        tone="emerald"
        title="Course Sequence"
        meta={
          dbCounts
            ? `DB: ${dbCounts.subjects} môn · ${dbCounts.sequenceRows} dòng lộ trình · ${dbCounts.minorRows} dòng Minor`
            : `${dataset.courseCatalog.size} môn · ${dataset.sequenceSheets.size} chuyên ngành · ${totalMinorPrograms} Minor`
        }
        description="Quản lý tập trung Subject List, lộ trình 3 ngành / 7 chuyên ngành và Minor trực tiếp trên Supabase — hỗ trợ xuất nhập hai chiều qua file Excel."
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void refreshFromSupabase(true)}
              disabled={isRefreshing}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>Tải lại DB</span>
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={handleLoadSamplePreview}
              disabled={isLoadingSample}
              title="Đọc file course_sequence_mapping.xlsx có sẵn trong thư mục assets để đồng bộ lần đầu lên Supabase"
            >
              {isLoadingSample ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Database className="w-3.5 h-3.5" />
              )}
              <span>Nạp từ file gốc</span>
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Import Excel</span>
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() =>
                exportCourseSequenceWorkbookToExcel(
                  dataset.courseCatalog,
                  dataset.sequenceSheets,
                  minorRows
                )
              }
            >
              <Download className="w-3.5 h-3.5" />
              <span>Xuất workbook</span>
            </Button>
          </>
        }
      />

      {/* Toast notification */}
      {toast && (
        <div
          className={`flex items-center gap-2 px-4 py-2.5 rounded-[var(--radius-md)] border text-xs sm:text-[13px] ${
            toast.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : toast.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-brand-red'
              : 'bg-sky-50 border-sky-200 text-sky-900'
          }`}
        >
          {toast.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{toast.message}</span>
        </div>
      )}

      {/* 3 Sub-tabs */}
      <div className="flex items-center gap-1 p-1 bg-surface-subtle border border-border-hairline rounded-[var(--radius-lg)] w-fit">
        <button
          type="button"
          onClick={() => setActiveSubTab('subjects')}
          className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-[13px] font-medium rounded-[var(--radius-md)] transition-colors whitespace-nowrap shrink-0 ${
            activeSubTab === 'subjects'
              ? 'bg-surface text-emerald-800 shadow-2xs font-semibold'
              : 'text-ink-secondary hover:text-ink-primary'
          }`}
        >
          <BookOpen className="w-4 h-4 shrink-0" />
          <span>Subject List</span>
          <span className="font-mono tabular-nums text-[11px] text-ink-muted">
            {dataset.courseCatalog.size}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('majors')}
          className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-[13px] font-medium rounded-[var(--radius-md)] transition-colors whitespace-nowrap shrink-0 ${
            activeSubTab === 'majors'
              ? 'bg-surface text-emerald-800 shadow-2xs font-semibold'
              : 'text-ink-secondary hover:text-ink-primary'
          }`}
        >
          <Layers className="w-4 h-4 shrink-0" />
          <span>Sequence by major</span>
          <span className="font-mono tabular-nums text-[11px] text-ink-muted">
            {dataset.sequenceSheets.size}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('minor')}
          className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-[13px] font-medium rounded-[var(--radius-md)] transition-colors whitespace-nowrap shrink-0 ${
            activeSubTab === 'minor'
              ? 'bg-surface text-emerald-800 shadow-2xs font-semibold'
              : 'text-ink-secondary hover:text-ink-primary'
          }`}
        >
          <Award className="w-4 h-4 shrink-0" />
          <span>Minor</span>
          <span className="font-mono tabular-nums text-[11px] text-ink-muted">
            {totalMinorPrograms}
          </span>
        </button>
      </div>

      {/* Sub-tab Content */}
      {activeSubTab === 'subjects' && (
        <SubjectListTab
          courseCatalog={dataset.courseCatalog}
          onCatalogChange={handleCatalogChange}
          onNotify={notify}
          hasLevelColumn={hasLevelColumn}
        />
      )}

      {activeSubTab === 'majors' && (
        <MajorSequenceTab
          sequenceSheets={dataset.sequenceSheets}
          courseCatalog={dataset.courseCatalog}
          onSheetsChange={handleSheetsChange}
          onNotify={notify}
        />
      )}

      {activeSubTab === 'minor' && (
        <MinorTab
          minorRows={minorRows}
          courseCatalog={dataset.courseCatalog}
          sequenceSheets={dataset.sequenceSheets}
          currentTermInfo={dataset.currentTermInfo}
          onMinorRowsChange={handleMinorRowsChange}
          onNotify={notify}
          hasMinorTable={hasMinorTable}
        />
      )}

      {/* Import Preview Modal */}
      <ModalShell
        isOpen={Boolean(importPreview)}
        onClose={() => !isImporting && setImportPreview(null)}
        title="Xem trước & Đồng bộ lên Supabase"
        subtitle={importPreview ? `Nguồn: ${importPreview.sourceLabel}` : ''}
        maxWidthClass="max-w-lg"
      >
        {importPreview && (
          <div className="space-y-4">
            <div className="text-xs text-ink-secondary space-y-1.5">
              <div className="font-medium text-ink-primary">Chọn dữ liệu cần ghi vào Supabase:</div>

              <label className="flex items-center justify-between gap-3 px-3 py-2 rounded-[var(--radius-md)] border border-border-hairline cursor-pointer hover:bg-surface-subtle/60">
                <span className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={importOptions.subjects}
                    disabled={importPreview.parsed.courseCatalog.size === 0}
                    onChange={(e) => setImportOptions((p) => ({ ...p, subjects: e.target.checked }))}
                    className="accent-emerald-600"
                  />
                  <span className="font-medium text-ink-primary">Subject List (subject_list)</span>
                </span>
                <span className="font-mono tabular-nums text-ink-muted">
                  {importPreview.parsed.courseCatalog.size} môn
                </span>
              </label>

              <label className="flex items-center justify-between gap-3 px-3 py-2 rounded-[var(--radius-md)] border border-border-hairline cursor-pointer hover:bg-surface-subtle/60">
                <span className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={importOptions.majors}
                    disabled={importPreview.parsed.sequenceSheets.size === 0}
                    onChange={(e) => setImportOptions((p) => ({ ...p, majors: e.target.checked }))}
                    className="accent-emerald-600"
                  />
                  <span className="font-medium text-ink-primary">Sequence by major (sequence_mapping)</span>
                </span>
                <span className="font-mono tabular-nums text-ink-muted">
                  {importPreview.parsed.sequenceSheets.size} sheets
                </span>
              </label>

              <label className="flex items-center justify-between gap-3 px-3 py-2 rounded-[var(--radius-md)] border border-border-hairline cursor-pointer hover:bg-surface-subtle/60">
                <span className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={importOptions.minor}
                    disabled={importPreview.parsed.minorRows.length === 0}
                    onChange={(e) => setImportOptions((p) => ({ ...p, minor: e.target.checked }))}
                    className="accent-emerald-600"
                  />
                  <span className="font-medium text-ink-primary">Minor (minor_units)</span>
                </span>
                <span className="font-mono tabular-nums text-ink-muted">
                  {importPreview.parsed.minorRows.length} dòng
                </span>
              </label>
            </div>

            {importPreview.parsed.warnings.length > 0 && (
              <div className="px-3 py-2 rounded-[var(--radius-md)] bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
                {importPreview.parsed.warnings.map((w, i) => (
                  <div key={i}>• {w}</div>
                ))}
              </div>
            )}

            <div className="space-y-1.5 text-xs">
              <div className="font-medium text-ink-primary">Chế độ đồng bộ (áp dụng cho Subject List & Minor):</div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setImportOptions((p) => ({ ...p, mode: 'upsert' }))}
                  className={`p-2.5 text-left rounded-[var(--radius-md)] border transition-colors ${
                    importOptions.mode === 'upsert'
                      ? 'border-emerald-600 bg-emerald-50/60 text-emerald-900'
                      : 'border-border-hairline bg-surface text-ink-secondary hover:bg-surface-subtle'
                  }`}
                >
                  <div className="font-semibold">Upsert (An toàn)</div>
                  <div className="text-[11px] opacity-80 mt-0.5">Thêm mới & cập nhật mã trùng, giữ dữ liệu cũ</div>
                </button>
                <button
                  type="button"
                  onClick={() => setImportOptions((p) => ({ ...p, mode: 'replace' }))}
                  className={`p-2.5 text-left rounded-[var(--radius-md)] border transition-colors ${
                    importOptions.mode === 'replace'
                      ? 'border-amber-600 bg-amber-50/60 text-amber-900'
                      : 'border-border-hairline bg-surface text-ink-secondary hover:bg-surface-subtle'
                  }`}
                >
                  <div className="font-semibold">Replace (Ghi đè)</div>
                  <div className="text-[11px] opacity-80 mt-0.5">Khớp 100% theo file, xóa dòng không còn trong file</div>
                </button>
              </div>
              <p className="text-[11px] text-ink-muted">
                Lưu ý: các sheet chuyên ngành được chọn sẽ ghi đè sạch theo từng sheet_code để tránh dòng term cũ bị dư.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-border-hairline">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setImportPreview(null)}
                disabled={isImporting}
              >
                Hủy
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={handleConfirmImport}
                disabled={
                  isImporting ||
                  (!importOptions.subjects && !importOptions.majors && !importOptions.minor)
                }
              >
                {isImporting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Đồng bộ lên Supabase</span>
              </Button>
            </div>
          </div>
        )}
      </ModalShell>
    </div>
  );
};
